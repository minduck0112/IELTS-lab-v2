"use client";

import { useState } from "react";
import Link from "next/link";
import { useRouter, useSearchParams } from "next/navigation";
import {
  ArrowRight,
  BookOpenCheck,
  CheckCircle2,
  History,
  Loader2,
  Monitor,
  PenLine,
  PlayCircle,
  TriangleAlert,
  X,
} from "lucide-react";
import { Button } from "@/components/ui/button";
import { Logo } from "@/components/logo";
import { SiteHeader } from "@/components/site-header";
import { extractDocument } from "@/lib/parser/document";
import { getTestQuestions, parseReadingDocument } from "@/lib/parser/parse-reading";
import type { ParsedTest } from "@/lib/types";
import { useExamStore } from "@/features/reading/store/exam-store";
import { formatDuration } from "@/lib/utils";
import { Dropzone } from "./dropzone";
import { MultiFilePanel, type MultiFileMode } from "./multi-file-panel";
import { ParsePreview } from "./parse-preview";
import styles from "./upload.module.css";

type Phase = "idle" | "parsing" | "preview" | "multi";

const STEPS = [
  {
    title: "Upload a Word or PDF test",
    description:
      "Add a .doc, .docx or .pdf file. Multi-column layouts are put in reading order, and scanned pages are read with OCR.",
  },
  {
    title: "Check the test structure",
    description:
      "Review the passages, question counts and answer keys we detect, or combine several files into one test.",
  },
  {
    title: "Practise and get your score",
    description:
      "Work in a timed split screen with highlighting and notes. Answers are marked from your key, or you can self-review.",
  },
];

function Breadcrumb({ current }: { current?: string }) {
  return (
    <nav className={styles.breadcrumb} aria-label="Breadcrumb">
      <ol>
        <li>
          <Link href="/">Home</Link>
        </li>
        <li>
          {current ? (
            <Link href="/practice" scroll={false}>
              Practice
            </Link>
          ) : (
            <span aria-current="page">Practice</span>
          )}
        </li>
        {current && (
          <li>
            <span aria-current="page">{current}</span>
          </li>
        )}
      </ol>
    </nav>
  );
}

export function UploadScreen() {
  const router = useRouter();
  const searchParams = useSearchParams();
  const isReadingView = searchParams.get("skill") === "reading";

  const hydrated = useExamStore((state) => state.hydrated);
  const currentTest = useExamStore((state) => state.test);
  const submittedAt = useExamStore((state) => state.submittedAt);
  const currentScore = useExamStore((state) => state.score);
  const durationSeconds = useExamStore((state) => state.durationSeconds);
  const selectedPassageIds = useExamStore((state) => state.selectedPassageIds);
  const beginTest = useExamStore((state) => state.beginTest);
  const currentTotal = currentTest
    ? getTestQuestions(currentTest, selectedPassageIds).length
    : 0;

  const [mobileNoticeDismissed, setMobileNoticeDismissed] = useState(false);
  const [phase, setPhase] = useState<Phase>("idle");
  const [parseProgress, setParseProgress] = useState<{
    current: number;
    total: number;
    fileName: string;
    stage: "parsing" | "ocr";
  } | null>(null);
  const [uploadedTests, setUploadedTests] = useState<ParsedTest[]>([]);
  const [selectedMergeIds, setSelectedMergeIds] = useState<string[]>([]);
  const [multiMode, setMultiMode] = useState<MultiFileMode>("merge");
  const [inspectingTest, setInspectingTest] = useState<ParsedTest | null>(null);
  const [selectedIds, setSelectedIds] = useState<string[]>([]);
  const [error, setError] = useState<string | null>(null);
  const [fileErrors, setFileErrors] = useState<Array<{ fileName: string; message: string }>>([]);

  const openReading = () => {
    router.push("/practice?skill=reading", { scroll: false });
  };

  const handleFiles = async (files: File[], append = false) => {
    if (!files.length) return;
    setError(null);
    if (!append) {
      setFileErrors([]);
    }
    setPhase("parsing");

    const baseTests = append ? [...uploadedTests] : [];
    const baseMergeIds = append ? [...selectedMergeIds] : [];
    const batchErrors: Array<{ fileName: string; message: string }> = append ? [...fileErrors] : [];

    for (let index = 0; index < files.length; index += 1) {
      const file = files[index]!;
      setParseProgress({
        current: index + 1,
        total: files.length,
        fileName: file.name,
        stage: "parsing",
      });

      try {
        const document = await extractDocument(file, {
          onStageChange: (nextStage) =>
            setParseProgress((prev) => (prev ? { ...prev, stage: nextStage } : prev)),
        });
        const test = parseReadingDocument({ ...document, fileName: file.name });
        baseTests.push(test);
        baseMergeIds.push(test.id);
      } catch (cause) {
        const message =
          cause instanceof Error ? cause.message : "Unable to read file. Please try again.";
        batchErrors.push({ fileName: file.name, message });
      }
    }

    setParseProgress(null);
    setUploadedTests(baseTests);
    setSelectedMergeIds(baseMergeIds);
    setFileErrors(batchErrors);

    if (baseTests.length === 0) {
      setInspectingTest(null);
      setSelectedIds([]);
      setError(
        batchErrors.length === 1
          ? batchErrors[0]!.message
          : batchErrors.map((e) => `${e.fileName}: ${e.message}`).join(" · "),
      );
      setPhase("idle");
      return;
    }

    if (baseTests.length === 1) {
      const only = baseTests[0]!;
      setInspectingTest(only);
      setSelectedIds(only.passages.map((passage) => passage.id));
      setPhase("preview");
      if (batchErrors.length > 0) {
        setError(batchErrors.map((e) => `${e.fileName}: ${e.message}`).join(" · "));
      }
      return;
    }

    setInspectingTest(null);
    setPhase("multi");
  };

  const reset = () => {
    setPhase("idle");
    setUploadedTests([]);
    setSelectedMergeIds([]);
    setInspectingTest(null);
    setSelectedIds([]);
    setError(null);
    setFileErrors([]);
    setParseProgress(null);
  };

  const togglePassage = (passageId: string) => {
    setSelectedIds((current) =>
      current.includes(passageId)
        ? current.filter((id) => id !== passageId)
        : [...current, passageId],
    );
  };

  const startInspecting = () => {
    if (!inspectingTest || !selectedIds.length) return;
    beginTest(inspectingTest, selectedIds);
    router.push("/exam");
  };

  const handleToggleMerge = (testId: string) => {
    setSelectedMergeIds((current) =>
      current.includes(testId) ? current.filter((id) => id !== testId) : [...current, testId],
    );
  };

  const handleMoveTest = (testId: string, direction: "up" | "down") => {
    setUploadedTests((current) => {
      const index = current.findIndex((item) => item.id === testId);
      if (index < 0) return current;
      const targetIndex = direction === "up" ? index - 1 : index + 1;
      if (targetIndex < 0 || targetIndex >= current.length) return current;
      const copy = [...current];
      const [moved] = copy.splice(index, 1);
      copy.splice(targetIndex, 0, moved!);
      return copy;
    });
  };

  const handleRemoveTest = (testId: string) => {
    const nextTests = uploadedTests.filter((item) => item.id !== testId);
    const nextMergeIds = selectedMergeIds.filter((id) => id !== testId);
    setUploadedTests(nextTests);
    setSelectedMergeIds(nextMergeIds);

    if (nextTests.length === 0) {
      reset();
      return;
    }
    if (nextTests.length === 1) {
      const only = nextTests[0]!;
      setInspectingTest(only);
      setSelectedIds(only.passages.map((p) => p.id));
      setPhase("preview");
    }
  };

  const handleInspectTest = (test: ParsedTest) => {
    setInspectingTest(test);
    setSelectedIds(test.passages.map((p) => p.id));
    setPhase("preview");
  };

  const handleStartSingle = (test: ParsedTest) => {
    if (test.passages.length > 3) {
      handleInspectTest(test);
      return;
    }
    beginTest(
      test,
      test.passages.map((p) => p.id),
    );
    router.push("/exam");
  };

  const handleStartMerged = (merged: ParsedTest) => {
    beginTest(
      merged,
      merged.passages.map((p) => p.id),
    );
    router.push("/exam");
  };

  const hasActiveExam = hydrated && currentTest && !submittedAt;

  return (
    <div className={styles.pageRoot}>
      <SiteHeader active="practice" />

      <main className={styles.main}>
        <section className={styles.practiceSection}>
          <div className="page-shell">
            {!mobileNoticeDismissed && (
              <div className={styles.mobileNotice} role="note">
                <Monitor size={20} aria-hidden="true" />
                <p>
                  <strong>Practice works best on a computer.</strong> The timed exam uses a
                  split screen for passages and questions, so a larger screen is easier to read
                  and answer on.
                </p>
                <button
                  type="button"
                  className={styles.mobileNoticeClose}
                  onClick={() => setMobileNoticeDismissed(true)}
                  aria-label="Dismiss notice"
                >
                  <X size={18} />
                </button>
              </div>
            )}
            {!isReadingView ? (
              <div className={styles.skillsView}>
                <Breadcrumb />

                <div className={styles.pageIntro}>
                  <h1>Practice for your IELTS test</h1>
                  <p className={styles.practiceLede}>
                    Upload your own test papers and practise in a timed, computer-based exam
                    screen with automatic scoring.
                  </p>
                  <nav className={styles.jumpNav} aria-label="Jump to section">
                    <span>Jump to section</span>
                    <a href="#skills">Choose a skill</a>
                    <a href="#how-it-works">How it works</a>
                  </nav>
                </div>

                {hasActiveExam && (
                  <div className={styles.resumeBanner}>
                    <div className={styles.resumeIcon}>
                      <PlayCircle size={20} />
                    </div>
                    <div className={styles.resumeInfo}>
                      <strong>Reading test in progress</strong>
                      <span>
                        {currentTest.fileName} · {formatDuration(durationSeconds)}
                      </span>
                    </div>
                    <Button variant="brand" size="sm" onClick={() => router.push("/exam")}>
                      Resume Reading
                    </Button>
                  </div>
                )}

                {hydrated && currentTest && submittedAt && (
                  <div className={styles.submittedBanner}>
                    <div className={styles.submittedIcon}>
                      <CheckCircle2 size={19} />
                    </div>
                    <div>
                      <strong>
                        Latest Reading test submitted: {currentScore}/{currentTotal}
                      </strong>
                      <span>Review your answers or open attempt history.</span>
                    </div>
                    <div className={styles.submittedActions}>
                      <button type="button" onClick={() => router.push("/review")}>
                        Review
                      </button>
                      <button type="button" onClick={() => router.push("/history")}>
                        <History size={14} />
                        History
                      </button>
                    </div>
                  </div>
                )}

                <div className={styles.skillGrid} id="skills">
                  <article className={styles.skillCard}>
                    <div className={styles.skillCardHead}>
                      <span className={styles.skillIcon}>
                        <BookOpenCheck size={24} strokeWidth={1.9} />
                      </span>
                      <div>
                        <h2>Reading</h2>
                        <p className={styles.skillMeta}>Academic and General Training</p>
                      </div>
                    </div>
                    <ul className={styles.skillList}>
                      <li>Upload any .doc, .docx or .pdf reading test</li>
                      <li>Passages, questions and answer keys detected for you</li>
                      <li>Timed split-screen exam with highlighting and notes</li>
                      <li>Automatic scoring and answer review</li>
                    </ul>
                    <Button
                      variant="brand"
                      size="lg"
                      className={styles.skillCta}
                      onClick={openReading}
                      iconRight={<ArrowRight size={17} strokeWidth={2.2} />}
                    >
                      Start Reading practice
                    </Button>
                  </article>

                  <article className={`${styles.skillCard} ${styles.skillCardDisabled}`}>
                    <div className={styles.skillCardHead}>
                      <span className={`${styles.skillIcon} ${styles.skillIconMuted}`}>
                        <PenLine size={24} strokeWidth={1.9} />
                      </span>
                      <div>
                        <h2>Writing</h2>
                        <p className={styles.skillMeta}>Task 1 and Task 2</p>
                      </div>
                      <span className={styles.comingSoonLabel}>Coming soon</span>
                    </div>
                    <ul className={styles.skillList}>
                      <li>Timed writing workspace with a live word counter</li>
                      <li>Upload your own prompts</li>
                      <li>Structured self-review checklist</li>
                    </ul>
                    <p className={styles.skillNote}>Available in a future update.</p>
                  </article>
                </div>
              </div>
            ) : (
              <div className={styles.readingView}>
                <Breadcrumb current="Reading" />

                <div className={styles.heroLayout}>
                  <div className={styles.heroCopy}>
                    <h1>IELTS Reading practice</h1>
                    <p className={styles.lede}>
                      Upload your Word or PDF reading test and practise on a computer-based exam
                      screen. We detect the passages, questions and answer keys for you, including
                      multi-column layouts and scanned PDFs.
                    </p>

                    <ul className={styles.heroPoints}>
                      <li>
                        <CheckCircle2 size={18} />
                        Works with Word, PDF and scanned pages
                      </li>
                      <li>
                        <CheckCircle2 size={18} />
                        Automatic scoring when an answer key is found
                      </li>
                      <li>
                        <CheckCircle2 size={18} />
                        Saved privately on your device
                      </li>
                    </ul>
                  </div>

                  <div className={styles.heroPanelWrap}>
                    <div className={styles.uploadPanel} id="upload-panel">
                      <div className={styles.panelTop}>
                        <h2>Upload your test</h2>
                        <p>.doc, .docx or .pdf</p>
                      </div>

                      {hasActiveExam && (
                        <div className={styles.resumeCard}>
                          <div className={styles.resumeIcon}>
                            <PlayCircle size={20} />
                          </div>
                          <div className={styles.resumeInfo}>
                            <strong>Test in progress</strong>
                            <span>
                              {currentTest.fileName} · {formatDuration(durationSeconds)}
                            </span>
                          </div>
                          <Button variant="brand" size="sm" onClick={() => router.push("/exam")}>
                            Resume
                          </Button>
                        </div>
                      )}

                      {hydrated && currentTest && submittedAt && (
                        <div className={styles.submittedCard}>
                          <div className={styles.submittedIcon}>
                            <CheckCircle2 size={19} />
                          </div>
                          <div>
                            <strong>
                              Latest test submitted: {currentScore}/{currentTotal}
                            </strong>
                            <span>Review your answers or open attempt history.</span>
                          </div>
                          <div className={styles.submittedActions}>
                            <button type="button" onClick={() => router.push("/review")}>
                              Review
                            </button>
                            <button type="button" onClick={() => router.push("/history")}>
                              <History size={14} />
                              History
                            </button>
                          </div>
                        </div>
                      )}

                      {phase === "parsing" && (
                        <div className={styles.parsing}>
                          <div className={styles.parsingIcon}>
                            <Loader2 size={26} className={styles.spin} />
                          </div>
                          <strong>
                            {parseProgress?.stage === "ocr"
                              ? `Running text recognition (OCR)${parseProgress.total > 1 ? ` (${parseProgress.current}/${parseProgress.total})` : ""}...`
                              : `Reading test structure${parseProgress && parseProgress.total > 1 ? ` (${parseProgress.current}/${parseProgress.total})` : ""}...`}
                          </strong>
                          <span>
                            {parseProgress?.fileName ? `${parseProgress.fileName} · ` : ""}
                            {parseProgress?.stage === "ocr"
                              ? "Extracting passages, questions, and answer keys from scanned pages."
                              : "Detecting passages, question groups, and answer keys."}
                          </span>
                          <div className={styles.parsingBar}>
                            <span />
                          </div>
                        </div>
                      )}

                      {phase === "idle" && (
                        <>
                          <Dropzone
                            onFiles={(files) => void handleFiles(files, false)}
                            disabled={!hydrated}
                          />
                          {error && (
                            <div className={styles.error} role="alert">
                              <TriangleAlert size={17} />
                              <span>{error}</span>
                            </div>
                          )}
                        </>
                      )}

                      {phase === "preview" && inspectingTest && (
                        <>
                          {error && (
                            <div className={styles.error} role="alert">
                              <TriangleAlert size={17} />
                              <span>{error}</span>
                            </div>
                          )}
                          <ParsePreview
                            test={inspectingTest}
                            selectedIds={selectedIds}
                            onToggle={togglePassage}
                            onStart={startInspecting}
                            onReset={reset}
                            onAddFiles={(files) => void handleFiles(files, true)}
                            onBackToList={
                              uploadedTests.length >= 2 ? () => setPhase("multi") : undefined
                            }
                            listCount={uploadedTests.length}
                          />
                        </>
                      )}

                      {phase === "multi" && uploadedTests.length >= 2 && (
                        <MultiFilePanel
                          tests={uploadedTests}
                          selectedMergeIds={selectedMergeIds}
                          mode={multiMode}
                          fileErrors={fileErrors}
                          onDismissErrors={() => setFileErrors([])}
                          onModeChange={setMultiMode}
                          onToggleMerge={handleToggleMerge}
                          onMoveTest={handleMoveTest}
                          onRemoveTest={handleRemoveTest}
                          onAddFiles={(files) => void handleFiles(files, true)}
                          onInspectTest={handleInspectTest}
                          onStartSingle={handleStartSingle}
                          onStartMerged={handleStartMerged}
                          onResetAll={reset}
                        />
                      )}
                    </div>
                  </div>
                </div>
              </div>
            )}
          </div>
        </section>

        <section className={styles.howSection} id="how-it-works">
          <div className="page-shell">
            <h2>How it works</h2>
            <p className={styles.howIntro}>
              No installation or account needed. Everything runs in your browser, including OCR
              for scanned PDFs.
            </p>

            <ol className={styles.steps}>
              {STEPS.map((step, index) => (
                <li key={step.title} className={styles.step}>
                  <span className={styles.stepNumber} aria-hidden="true">
                    {index + 1}
                  </span>
                  <h3>{step.title}</h3>
                  <p>{step.description}</p>
                </li>
              ))}
            </ol>

            <Link className={styles.howLink} href="/practice?skill=reading">
              Open the Reading uploader
              <ArrowRight size={16} />
            </Link>
          </div>
        </section>
      </main>

      <footer className={styles.footer}>
        <div className={`page-shell ${styles.footerInner}`}>
          <div className={styles.footerTop}>
            <Logo />
            <nav className={styles.footerLinks} aria-label="Footer navigation">
              <Link href="/practice">Practice</Link>
              <Link href="/history">History</Link>
              <Link href="/practice#how-it-works">How it works</Link>
            </nav>
          </div>
          <p className={styles.footerNote}>
            IELTS Lab is an independent, private practice tool with no ads. It is not affiliated
            with or endorsed by the IELTS partners. IELTS is a registered trade mark of its
            owners.
          </p>
        </div>
      </footer>
    </div>
  );
}

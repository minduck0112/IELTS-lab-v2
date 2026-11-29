"use client";

import { useState } from "react";
import Link from "next/link";
import { useRouter, useSearchParams } from "next/navigation";
import {
  ArrowLeft,
  ArrowRight,
  BookOpenCheck,
  CheckCircle2,
  Highlighter,
  History,
  Loader2,
  PenLine,
  PlayCircle,
  TriangleAlert,
  UploadCloud,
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
    number: "01",
    icon: UploadCloud,
    title: "Upload Word or PDF",
    description:
      "Supports .doc, .docx, and .pdf files with automatic column ordering and OCR for scanned pages.",
  },
  {
    number: "02",
    icon: BookOpenCheck,
    title: "Review test structure",
    description:
      "Inspect detected passages, question counts, and answer keys, or combine multiple files into one test.",
  },
  {
    number: "03",
    icon: Highlighter,
    title: "Practice & score",
    description:
      "Timed split view with highlighting and notes. Auto-grades with keys or switches to self-review.",
  },
];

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

  const backToSkills = () => {
    router.push("/practice", { scroll: false });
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
            {!isReadingView ? (
              <div className={styles.skillsView}>
                <div className={styles.practiceHeader}>
                  <div>
                    <p className={styles.eyebrow}>Practice skills</p>
                    <h1>Choose a skill to practice</h1>
                    <p className={styles.practiceLede}>
                      Select a module below to upload your test materials and begin a timed session.
                    </p>
                  </div>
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

                <div className={styles.skillGrid}>
                  <button
                    type="button"
                    className={styles.skillCard}
                    onClick={openReading}
                  >
                    <div className={styles.skillCardTop}>
                      <span className={styles.skillIcon}>
                        <BookOpenCheck size={24} strokeWidth={1.9} />
                      </span>
                      <span className={styles.skillMeta}>Academic &amp; General Training</span>
                    </div>
                    <div className={styles.skillBody}>
                      <h2>Reading</h2>
                      <p>
                        Upload any .doc, .docx, or .pdf reading test. Automatically detects
                        passages, questions, and answer keys for a timed split-screen exam.
                      </p>
                    </div>
                    <div className={styles.skillFooter}>
                      <span>Upload &amp; start Reading</span>
                      <ArrowRight size={17} strokeWidth={2.2} />
                    </div>
                  </button>

                  <div
                    className={`${styles.skillCard} ${styles.skillCardDisabled}`}
                    aria-disabled="true"
                  >
                    <div className={styles.skillCardTop}>
                      <span className={`${styles.skillIcon} ${styles.skillIconMuted}`}>
                        <PenLine size={24} strokeWidth={1.9} />
                      </span>
                      <span className={styles.comingSoonLabel}>Coming soon</span>
                    </div>
                    <div className={styles.skillBody}>
                      <h2>Writing</h2>
                      <p>
                        Timed Task 1 and Task 2 practice workspace with live word counter, prompt
                        upload, and structured self-review is currently in development.
                      </p>
                    </div>
                    <div className={`${styles.skillFooter} ${styles.skillFooterMuted}`}>
                      <span>Available in a future update</span>
                    </div>
                  </div>
                </div>
              </div>
            ) : (
              <div className={styles.readingView}>
                <div className={styles.readingTopBar}>
                  <button type="button" className={styles.backToSkills} onClick={backToSkills}>
                    <ArrowLeft size={15} />
                    <span>Back to skills</span>
                  </button>
                </div>

                <div className={styles.heroLayout}>
                  <div className={styles.heroCopy}>
                    <p className={styles.eyebrow}>IELTS Reading · Computer-based practice</p>
                    <h1>
                      Practice IELTS Reading{" "}
                      <span className={styles.heroAccent}>like test day.</span>
                    </h1>
                    <p className={styles.lede}>
                      Upload your Word or PDF reading test. IELTS Lab detects passages, questions,
                      and answer keys—including multi-column layouts and scanned PDFs—and turns
                      them into a timed computer-based exam.
                    </p>

                    <ul className={styles.heroPoints}>
                      <li>
                        <CheckCircle2 size={16} />
                        Word, PDF &amp; OCR scan
                      </li>
                      <li>
                        <CheckCircle2 size={16} />
                        Automatic scoring
                      </li>
                      <li>
                        <CheckCircle2 size={16} />
                        Saved privately on your device
                      </li>
                    </ul>
                  </div>

                  <div className={styles.heroPanelWrap}>
                    <div className={styles.uploadPanel} id="upload-panel">
                      <div className={styles.panelTop}>
                        <div>
                          <span className={styles.panelKicker}>Test builder</span>
                          <h2>Create a test from Word or PDF</h2>
                        </div>
                        <span className={styles.panelFormat}>Word · PDF</span>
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
            <div className={styles.howHeader}>
              <div>
                <p className={styles.sectionKicker}>How it works</p>
                <h2>Three steps to start practicing</h2>
              </div>
              <div className={styles.howHeaderRight}>
                <p>
                  No installation or account required. Works with text documents and scanned PDFs
                  directly in your browser.
                </p>
                <Link className={styles.howLink} href="/practice?skill=reading">
                  Open Reading uploader
                  <ArrowRight size={15} />
                </Link>
              </div>
            </div>

            <div className={styles.steps}>
              {STEPS.map((step) => {
                const Icon = step.icon;
                return (
                  <article key={step.number} className={styles.step}>
                    <div className={styles.stepTop}>
                      <span className={styles.stepNumber}>{step.number}.</span>
                      <div className={styles.stepIcon} aria-hidden="true">
                        <Icon size={18} />
                      </div>
                    </div>
                    <h3>{step.title}</h3>
                    <p>{step.description}</p>
                  </article>
                );
              })}
            </div>
          </div>
        </section>
      </main>

      <footer className={styles.footer}>
        <div className={`page-shell ${styles.footerInner}`}>
          <div className={styles.footerBrand}>
            <Logo inverted />
            <span className={styles.footerNote}>
              Private browser-based IELTS practice · No ads
            </span>
          </div>
          <nav className={styles.footerLinks} aria-label="Footer navigation">
            <Link href="/practice">Practice</Link>
            <Link href="/history">History</Link>
            <Link href="/practice#how-it-works">How it works</Link>
          </nav>
        </div>
      </footer>
    </div>
  );
}

"use client";

import { useEffect, useMemo, useState } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import {
  ArrowLeft,
  ArrowRight,
  CheckCircle2,
  ClipboardCheck,
  Clock3,
  History,
  ListFilter,
  Loader2,
  MessageSquareText,
  Sparkles,
} from "lucide-react";
import { SiteHeader } from "@/components/site-header";
import { Button } from "@/components/ui/button";
import type { Question, SelfGrade } from "@/lib/types";
import { QUESTION_TYPE_LABELS } from "@/lib/constants";
import { computeResult, getQuestionStatus } from "@/lib/scoring";
import { formatDateTime, formatDuration, percent } from "@/lib/utils";
import { useExamStore } from "@/features/reading/store/exam-store";
import { saveCurrentAttempt } from "@/features/reading/history/save-attempt";
import { updateAttemptReview } from "@/features/reading/history/db";
import { ReviewQuestionCard } from "./review-question-card";
import styles from "./review.module.css";

type Filter = "all" | "correct" | "incorrect" | "unanswered" | "ungraded";

const FILTERS: Array<{ value: Filter; label: string }> = [
  { value: "all", label: "All" },
  { value: "correct", label: "Correct" },
  { value: "incorrect", label: "Incorrect" },
  { value: "unanswered", label: "Unanswered" },
  { value: "ungraded", label: "Ungraded" },
];

export function ReviewScreen() {
  const router = useRouter();
  const hydrated = useExamStore((state) => state.hydrated);
  const test = useExamStore((state) => state.test);
  const selectedPassageIds = useExamStore((state) => state.selectedPassageIds);
  const answers = useExamStore((state) => state.answers);
  const review = useExamStore((state) => state.review);
  const autoGraded = useExamStore((state) => state.autoGraded);
  const score = useExamStore((state) => state.score);
  const submittedAt = useExamStore((state) => state.submittedAt);
  const durationSeconds = useExamStore((state) => state.durationSeconds);
  const timeSpentSeconds = useExamStore((state) => state.timeSpentSeconds);
  const attemptId = useExamStore((state) => state.attemptId);
  const setSelfGrade = useExamStore((state) => state.setSelfGrade);
  const setExplanation = useExamStore((state) => state.setExplanation);

  const [filter, setFilter] = useState<Filter>("all");

  const selectedPassages = useMemo(
    () => test?.passages.filter((passage) => selectedPassageIds.includes(passage.id)) ?? [],
    [test, selectedPassageIds],
  );

  const questions = useMemo(
    () => selectedPassages.flatMap((passage) => passage.groups.flatMap((group) => group.questions)),
    [selectedPassages],
  );

  const result = useMemo(() => {
    if (!test) return null;
    return computeResult(test, selectedPassageIds, answers, review, autoGraded);
  }, [test, selectedPassageIds, answers, review, autoGraded]);

  const counts = useMemo(() => {
    const base: Record<Filter, number> = {
      all: questions.length,
      correct: 0,
      incorrect: 0,
      unanswered: 0,
      ungraded: 0,
    };
    questions.forEach((question) => {
      const status = getQuestionStatus(question, answers[question.number], review, autoGraded);
      base[status] += 1;
    });
    return base;
  }, [questions, answers, review, autoGraded]);

  useEffect(() => {
    if (!hydrated || !attemptId || !submittedAt) return;
    saveCurrentAttempt(useExamStore.getState()).catch(() => undefined);
  }, [hydrated, attemptId, submittedAt]);

  useEffect(() => {
    if (!hydrated || !attemptId || !submittedAt) return;
    let flushed = false;
    const flush = () => {
      if (flushed) return;
      flushed = true;
      updateAttemptReview(attemptId, review, score).catch(() => undefined);
    };
    const timer = window.setTimeout(flush, 250);
    window.addEventListener("pagehide", flush);
    return () => {
      window.clearTimeout(timer);
      window.removeEventListener("pagehide", flush);
      flush();
    };
  }, [hydrated, attemptId, submittedAt, review, score]);

  const filteredPassages = selectedPassages
    .map((passage) => ({
      ...passage,
      groups: passage.groups
        .map((group) => ({
          ...group,
          questions: group.questions.filter((question) => {
            if (filter === "all") return true;
            return (
              getQuestionStatus(question, answers[question.number], review, autoGraded) === filter
            );
          }),
        }))
        .filter((group) => group.questions.length > 0),
    }))
    .filter((passage) => passage.groups.length > 0);

  if (!hydrated) {
    return (
      <div className={styles.reviewLoading}>
        <Loader2 size={24} className={styles.spin} />
        Loading results...
      </div>
    );
  }

  if (!test || !submittedAt || !result) {
    return (
      <>
        <SiteHeader />
        <main className={styles.reviewEmpty}>
          <div className={styles.emptyIcon}>
            <ClipboardCheck size={30} />
          </div>
          <h1>No test attempt to review</h1>
          <p>Complete a Reading test first, and your results will appear here.</p>
          <Button
            variant="brand"
            size="lg"
            onClick={() => router.push("/practice?skill=reading")}
            iconLeft={<ArrowLeft size={16} />}
          >
            Go to Practice
          </Button>
        </main>
      </>
    );
  }

  const total = result.total;
  const scorePercent = percent(score, total);
  const gradedCount = counts.correct + counts.incorrect;
  const allGraded = autoGraded || gradedCount === total;
  const ringColor = autoGraded ? "var(--green)" : allGraded ? "var(--green)" : "var(--amber)";

  return (
    <>
      <SiteHeader />
      <main className={styles.reviewPage}>
        <div className="page-shell">
          <div className={styles.topActions}>
            <nav className={styles.breadcrumb} aria-label="Breadcrumb">
              <ol>
                <li>
                  <Link href="/">Home</Link>
                </li>
                <li>
                  <Link href="/practice">Practice</Link>
                </li>
                <li>
                  <span aria-current="page">Results</span>
                </li>
              </ol>
            </nav>
            <div className={styles.topActionRight}>
              <Button
                variant="outline"
                className={styles.historyButton}
                iconLeft={<History size={16} />}
                onClick={() => router.push("/history")}
              >
                History
              </Button>
            </div>
          </div>

          <section className={styles.summary}>
            <div className={styles.summaryMain}>
              <span className={styles.summaryKicker}>
                {autoGraded ? "Auto-graded" : "Self-graded"}
              </span>
              <h1>Reading Test Results</h1>
              <p className={styles.fileName}>{test.fileName}</p>
              <div className={styles.summaryMeta}>
                <span>
                  <Clock3 size={14} />
                  Submitted {formatDateTime(submittedAt)}
                </span>
                <span>
                  <Sparkles size={14} />
                  {selectedPassages.length}{" "}
                  {selectedPassages.length === 1 ? "passage" : "passages"}
                </span>
                <span>
                  <ClipboardCheck size={14} />
                  {formatDuration(timeSpentSeconds)} / {formatDuration(durationSeconds)}
                </span>
              </div>

              <div className={`${styles.modeNote} ${autoGraded ? "" : styles.modeNoteSelf}`}>
                {autoGraded ? (
                  <>
                    <CheckCircle2 size={16} />
                    <span>
                      Scored automatically using the answer key in your file. You can also add study
                      notes for each question below.
                    </span>
                  </>
                ) : (
                  <>
                    <MessageSquareText size={16} />
                    <span>
                      This file did not contain a complete answer key. Mark each answer below to
                      update your score ({gradedCount}/{total} graded).
                    </span>
                  </>
                )}
              </div>
            </div>

            <div className={styles.scorePanel}>
              <div
                className={styles.scoreRing}
                style={{
                  background: `conic-gradient(${ringColor} ${scorePercent * 3.6}deg, var(--hairline) 0deg)`,
                }}
              >
                <div>
                  <strong>{score}</strong>
                  <span>/{total}</span>
                </div>
              </div>
              <div className={styles.scoreText}>
                <strong>{scorePercent}%</strong>
                <span>{autoGraded ? "accuracy" : "graded score"}</span>
              </div>
              <div className={styles.scoreStats}>
                <div>
                  <strong>{counts.correct}</strong>
                  <span>Correct</span>
                </div>
                <div>
                  <strong>{counts.incorrect}</strong>
                  <span>Incorrect</span>
                </div>
                <div>
                  <strong>{counts.unanswered}</strong>
                  <span>Blank</span>
                </div>
                {!autoGraded && (
                  <div>
                    <strong>{counts.ungraded}</strong>
                    <span>Ungraded</span>
                  </div>
                )}
              </div>
            </div>
          </section>

          <div className={styles.filterBar}>
            <div className={styles.filterLabel}>
              <ListFilter size={15} />
              Filter questions
            </div>
            <div className={styles.filterTabs} role="tablist" aria-label="Filter questions">
              {FILTERS.filter((item) => item.value !== "ungraded" || !autoGraded).map((item) => (
                <button
                  key={item.value}
                  role="tab"
                  aria-selected={filter === item.value}
                  className={filter === item.value ? styles.filterActive : undefined}
                  onClick={() => setFilter(item.value)}
                >
                  {item.label}
                  <span>{counts[item.value]}</span>
                </button>
              ))}
            </div>
            <span className={styles.filterHint}>
              {filter === "all"
                ? `${questions.length} ${questions.length === 1 ? "question" : "questions"}`
                : `${counts[filter]} ${counts[filter] === 1 ? "question" : "questions"}`}
            </span>
          </div>

          <div className={styles.reviewList}>
            {filteredPassages.length === 0 ? (
              <div className={styles.noResults}>
                <ClipboardCheck size={26} />
                <strong>No questions in this filter</strong>
                <span>Choose another filter tab to inspect more questions.</span>
              </div>
            ) : (
              filteredPassages.map((passage) => (
                <section key={passage.id} className={styles.passageBlock}>
                  <div className={styles.passageBlockHead}>
                    <span>Reading Passage {passage.number}</span>
                    <strong>{passage.title}</strong>
                  </div>
                  {passage.groups.map((group) => (
                    <div key={group.id} className={styles.groupBlock}>
                      <div className={styles.groupHead}>
                        <div>
                          <span>
                            Questions {group.rangeStart}–{group.rangeEnd}
                          </span>
                          <em>{QUESTION_TYPE_LABELS[group.type]}</em>
                        </div>
                        {group.instructions && <p>{group.instructions}</p>}
                      </div>
                      <div className={styles.reviewCards}>
                        {group.questions.map((question: Question) => (
                          <ReviewQuestionCard
                            key={question.id}
                            question={question}
                            answer={answers[question.number]}
                            review={review}
                            autoGraded={autoGraded}
                            onGrade={(grade: SelfGrade) =>
                              setSelfGrade(question.number, grade)
                            }
                            onExplanation={(text) => setExplanation(question.number, text)}
                          />
                        ))}
                      </div>
                    </div>
                  ))}
                </section>
              ))
            )}
          </div>

          <div className={styles.bottomActions}>
            <div>
              <strong>
                {autoGraded
                  ? "This test was scored automatically."
                  : allGraded
                    ? "You have graded every question."
                    : `${total - gradedCount} ${total - gradedCount === 1 ? "question" : "questions"} remaining to grade.`}
              </strong>
              <span>Your notes and scores are saved automatically in Attempt History.</span>
            </div>
            <Button
              variant="brand"
              size="lg"
              onClick={() => router.push("/practice?skill=reading")}
              iconRight={<ArrowRight size={16} />}
            >
              Start new test
            </Button>
          </div>
        </div>
      </main>
    </>
  );
}

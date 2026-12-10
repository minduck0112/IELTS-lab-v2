"use client";

import { useEffect, useMemo, useState } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import {
  AlertTriangle,
  ArrowRight,
  BarChart3,
  BookOpen,
  CalendarClock,
  CheckCircle2,
  Clock3,
  Eye,
  FileText,
  History,
  Loader2,
  Trash2,
} from "lucide-react";
import { SiteHeader } from "@/components/site-header";
import { Button } from "@/components/ui/button";
import { Modal } from "@/components/ui/modal";
import type { AttemptRecord } from "@/lib/types";
import { getTestQuestions } from "@/lib/parser/parse-reading";
import { formatDateTime, formatDuration, percent } from "@/lib/utils";
import { clearAttempts, deleteAttempt, getAttempts } from "@/features/reading/history/db";
import { ReviewQuestionCard } from "@/features/reading/components/review/review-question-card";
import styles from "./history.module.css";

function scorePercent(attempt: AttemptRecord) {
  return percent(attempt.score, attempt.totalQuestions);
}

export function HistoryScreen() {
  const router = useRouter();
  const [attempts, setAttempts] = useState<AttemptRecord[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [selected, setSelected] = useState<AttemptRecord | null>(null);
  const [deleteTarget, setDeleteTarget] = useState<AttemptRecord | null>(null);
  const [clearOpen, setClearOpen] = useState(false);
  const [busy, setBusy] = useState(false);

  useEffect(() => {
    let cancelled = false;
    getAttempts()
      .then((records) => {
        if (!cancelled) setAttempts(records);
      })
      .catch(() => {
        if (!cancelled) setError("Unable to load attempt history in this browser.");
      })
      .finally(() => {
        if (!cancelled) setLoading(false);
      });
    return () => {
      cancelled = true;
    };
  }, []);

  const stats = useMemo(() => {
    if (!attempts.length) return null;
    const totalPercent = attempts.reduce((sum, attempt) => sum + scorePercent(attempt), 0);
    const best = Math.max(...attempts.map(scorePercent));
    const totalSeconds = attempts.reduce((sum, attempt) => sum + attempt.timeSpentSeconds, 0);
    return {
      count: attempts.length,
      average: Math.round(totalPercent / attempts.length),
      best,
      totalSeconds,
    };
  }, [attempts]);

  const selectedQuestions = selected
    ? getTestQuestions(selected.test, selected.selectedPassageIds)
    : [];

  const confirmDelete = async () => {
    if (!deleteTarget) return;
    setBusy(true);
    try {
      await deleteAttempt(deleteTarget.id);
      setAttempts((current) => current.filter((attempt) => attempt.id !== deleteTarget.id));
      if (selected?.id === deleteTarget.id) setSelected(null);
      setDeleteTarget(null);
    } catch {
      setError("Unable to delete this attempt. Please try again.");
    } finally {
      setBusy(false);
    }
  };

  const confirmClear = async () => {
    setBusy(true);
    try {
      await clearAttempts();
      setAttempts([]);
      setSelected(null);
      setClearOpen(false);
    } catch {
      setError("Unable to clear attempt history. Please try again.");
    } finally {
      setBusy(false);
    }
  };

  return (
    <>
      <SiteHeader active="history" />
      <main className={styles.historyPage}>
        <div className="page-shell">
          <nav className={styles.breadcrumb} aria-label="Breadcrumb">
            <ol>
              <li>
                <Link href="/">Home</Link>
              </li>
              <li>
                <span aria-current="page">History</span>
              </li>
            </ol>
          </nav>

          <div className={styles.pageHead}>
            <div className={styles.pageIntro}>
              <h1>Attempt History</h1>
              <p>
                Every test attempt is saved privately on this device. No account is required and no
                personal data is sent to external servers.
              </p>
            </div>
            {attempts.length > 0 && (
              <div className={styles.headActions}>
                <Button
                  variant="outline"
                  className={styles.clearAllButton}
                  iconLeft={<Trash2 size={16} />}
                  onClick={() => setClearOpen(true)}
                >
                  Clear all
                </Button>
              </div>
            )}
          </div>

          {loading && (
            <div className={styles.loading}>
              <Loader2 size={22} className={styles.spin} />
              Loading history...
            </div>
          )}

          {!loading && error && (
            <div className={styles.error}>
              <AlertTriangle size={17} />
              {error}
            </div>
          )}

          {!loading && !attempts.length && (
            <div className={styles.empty}>
              <div className={styles.emptyIcon}>
                <History size={30} />
              </div>
              <h2>No attempts yet</h2>
              <p>Once you submit a Reading test, your score and answers will appear here.</p>
              <Button
                variant="brand"
                size="lg"
                onClick={() => router.push("/practice?skill=reading")}
                iconRight={<ArrowRight size={16} />}
              >
                Start your first test
              </Button>
            </div>
          )}

          {!loading && attempts.length > 0 && stats && (
            <>
              <div className={styles.stats}>
                <div className={styles.statCard}>
                  <div className={styles.statIcon}>
                    <BookOpen size={18} />
                  </div>
                  <div>
                    <span>Tests completed</span>
                    <strong>{stats.count}</strong>
                  </div>
                </div>
                <div className={styles.statCard}>
                  <div className={styles.statIcon}>
                    <BarChart3 size={18} />
                  </div>
                  <div>
                    <span>Average score</span>
                    <strong>{stats.average}%</strong>
                  </div>
                </div>
                <div className={styles.statCard}>
                  <div className={styles.statIcon}>
                    <CheckCircle2 size={18} />
                  </div>
                  <div>
                    <span>Best score</span>
                    <strong>{stats.best}%</strong>
                  </div>
                </div>
                <div className={styles.statCard}>
                  <div className={styles.statIcon}>
                    <Clock3 size={18} />
                  </div>
                  <div>
                    <span>Total time</span>
                    <strong>{formatDuration(stats.totalSeconds)}</strong>
                  </div>
                </div>
              </div>

              <div className={styles.tableCard}>
                <div className={styles.tableHead}>
                  <span>Test</span>
                  <span>Submitted</span>
                  <span>Passages</span>
                  <span>Score</span>
                  <span>Time</span>
                  <span>Grading</span>
                  <span />
                </div>
                <div className={styles.rows}>
                  {attempts.map((attempt) => {
                    const pct = scorePercent(attempt);
                    return (
                      <div
                        key={attempt.id}
                        className={styles.row}
                        onClick={() => setSelected(attempt)}
                        role="button"
                        tabIndex={0}
                        onKeyDown={(event) => {
                          if (event.key === "Enter" || event.key === " ") {
                            event.preventDefault();
                            setSelected(attempt);
                          }
                        }}
                      >
                        <div className={styles.fileCell}>
                          <span className={styles.fileIcon}>
                            <FileText size={16} />
                          </span>
                          <span>
                            <strong>{attempt.fileName}</strong>
                            <small>
                              {attempt.totalQuestions}{" "}
                              {attempt.totalQuestions === 1 ? "question" : "questions"}
                            </small>
                          </span>
                        </div>
                        <span className={styles.dateCell}>
                          <CalendarClock size={13} />
                          {formatDateTime(attempt.submittedAt)}
                        </span>
                        <span>{attempt.passageCount}</span>
                        <span className={styles.scoreCell}>
                          <strong>{attempt.score}</strong>/{attempt.totalQuestions}
                          <em>{pct}%</em>
                        </span>
                        <span>{formatDuration(attempt.timeSpentSeconds)}</span>
                        <span className={attempt.autoGraded ? styles.modeAuto : styles.modeSelf}>
                          {attempt.autoGraded ? "Auto-graded" : "Self-graded"}
                        </span>
                        <div className={styles.rowActions}>
                          <button
                            onClick={(event) => {
                              event.stopPropagation();
                              setSelected(attempt);
                            }}
                            title="View details"
                            aria-label="View details"
                          >
                            <Eye size={15} />
                          </button>
                          <button
                            onClick={(event) => {
                              event.stopPropagation();
                              setDeleteTarget(attempt);
                            }}
                            title="Delete attempt"
                            aria-label="Delete attempt"
                            className={styles.deleteButton}
                          >
                            <Trash2 size={15} />
                          </button>
                        </div>
                      </div>
                    );
                  })}
                </div>
              </div>
            </>
          )}
        </div>
      </main>

      <Modal
        open={Boolean(selected)}
        title={selected?.fileName ?? "Attempt details"}
        description={
          selected
            ? `${formatDateTime(selected.submittedAt)} · ${selected.passageCount} ${selected.passageCount === 1 ? "passage" : "passages"} · ${formatDuration(selected.timeSpentSeconds)}`
            : undefined
        }
        onClose={() => setSelected(null)}
        size="lg"
        footer={
          <>
            {selected && (
              <Button
                variant="ghost"
                onClick={() => {
                  setDeleteTarget(selected);
                  setSelected(null);
                }}
                iconLeft={<Trash2 size={15} />}
              >
                Delete attempt
              </Button>
            )}
            <Button variant="secondary" onClick={() => setSelected(null)}>
              Close
            </Button>
          </>
        }
      >
        {selected && (
          <div className={styles.detail}>
            <div className={styles.detailSummary}>
              <div>
                <span>Score</span>
                <strong>
                  {selected.score}/{selected.totalQuestions}
                </strong>
              </div>
              <div>
                <span>Accuracy</span>
                <strong>{scorePercent(selected)}%</strong>
              </div>
              <div>
                <span>Answered</span>
                <strong>
                  {selected.answeredCount}/{selected.totalQuestions}
                </strong>
              </div>
              <div>
                <span>Mode</span>
                <strong>{selected.autoGraded ? "Auto-graded" : "Self-graded"}</strong>
              </div>
            </div>

            {!selected.autoGraded && (
              <div className={styles.detailNote}>
                <AlertTriangle size={15} />
                This test was self-graded. Scores update whenever you revise self-grades in
                Review mode.
              </div>
            )}

            <div className={styles.detailList}>
              {selectedQuestions.map((question) => (
                <ReviewQuestionCard
                  key={question.id}
                  question={question}
                  answer={selected.answers[question.number]}
                  review={selected.review}
                  autoGraded={selected.autoGraded}
                  readOnly
                />
              ))}
            </div>
          </div>
        )}
      </Modal>

      <Modal
        open={Boolean(deleteTarget)}
        title="Delete this attempt?"
        description="This action cannot be undone."
        onClose={() => setDeleteTarget(null)}
        size="sm"
        footer={
          <>
            <Button variant="secondary" onClick={() => setDeleteTarget(null)} disabled={busy}>
              Cancel
            </Button>
            <Button
              variant="danger"
              onClick={() => void confirmDelete()}
              loading={busy}
              iconLeft={<Trash2 size={15} />}
            >
              Delete
            </Button>
          </>
        }
      >
        <p className={styles.confirmText}>
          {deleteTarget?.fileName} · {deleteTarget ? formatDateTime(deleteTarget.submittedAt) : ""}
        </p>
      </Modal>

      <Modal
        open={clearOpen}
        title="Clear all attempt history?"
        description="All attempts, scores, and notes saved on this device will be permanently removed."
        onClose={() => setClearOpen(false)}
        size="sm"
        footer={
          <>
            <Button variant="secondary" onClick={() => setClearOpen(false)} disabled={busy}>
              Cancel
            </Button>
            <Button
              variant="danger"
              onClick={() => void confirmClear()}
              loading={busy}
              iconLeft={<Trash2 size={15} />}
            >
              Clear all
            </Button>
          </>
        }
      >
        <div className={styles.confirmText}>
          <AlertTriangle size={16} />
          This cannot be recovered once deleted.
        </div>
      </Modal>
    </>
  );
}

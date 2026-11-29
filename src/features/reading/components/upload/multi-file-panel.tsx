"use client";

import { useMemo, useRef } from "react";
import {
  AlertTriangle,
  ArrowDown,
  ArrowRight,
  ArrowUp,
  BookOpen,
  Check,
  CheckCircle2,
  ChevronDown,
  Clock3,
  FilePlus2,
  Files,
  Layers,
  ListChecks,
  ListFilter,
  Play,
  ShieldQuestion,
  Trash2,
  X,
} from "lucide-react";
import type { ParsedTest } from "@/lib/types";
import { PASSAGE_MINUTES } from "@/lib/constants";
import { mergeParsedTests } from "@/lib/parser/parse-reading";
import { cn, formatDuration } from "@/lib/utils";
import { Button } from "@/components/ui/button";
import styles from "./upload.module.css";

export type MultiFileMode = "merge" | "list";

interface MultiFilePanelProps {
  tests: ParsedTest[];
  selectedMergeIds: string[];
  mode: MultiFileMode;
  fileErrors: Array<{ fileName: string; message: string }>;
  onDismissErrors: () => void;
  onModeChange: (mode: MultiFileMode) => void;
  onToggleMerge: (testId: string) => void;
  onMoveTest: (testId: string, direction: "up" | "down") => void;
  onRemoveTest: (testId: string) => void;
  onAddFiles: (files: File[]) => void;
  onInspectTest: (test: ParsedTest) => void;
  onStartSingle: (test: ParsedTest) => void;
  onStartMerged: (merged: ParsedTest) => void;
  onResetAll: () => void;
}

function answerBadgeText(test: ParsedTest) {
  if (test.completeAnswerKey) return "Full key";
  if (test.answerKeyFound) return "Partial key";
  return "No key";
}

export function MultiFilePanel({
  tests,
  selectedMergeIds,
  mode,
  fileErrors,
  onDismissErrors,
  onModeChange,
  onToggleMerge,
  onMoveTest,
  onRemoveTest,
  onAddFiles,
  onInspectTest,
  onStartSingle,
  onStartMerged,
  onResetAll,
}: MultiFilePanelProps) {
  const addInputRef = useRef<HTMLInputElement>(null);
  const selectedSet = new Set(selectedMergeIds);

  const selectedTestsForMerge = useMemo(
    () => tests.filter((test) => selectedSet.has(test.id)),
    [tests, selectedMergeIds], // eslint-disable-line react-hooks/exhaustive-deps
  );

  const mergedTest = useMemo(() => {
    if (!selectedTestsForMerge.length) return null;
    return mergeParsedTests(selectedTestsForMerge);
  }, [selectedTestsForMerge]);

  const mergedDuration = (mergedTest?.passages.length ?? 0) * PASSAGE_MINUTES * 60;

  return (
    <div className={styles.preview}>
      <div className={styles.fileBar}>
        <div className={styles.fileIcon}>
          <Files size={20} />
        </div>
        <div className={styles.fileInfo}>
          <strong>{tests.length} files loaded</strong>
          <span>Merge into one test or pick a single file</span>
        </div>
        <div className={styles.fileBarActions}>
          <input
            ref={addInputRef}
            type="file"
            multiple
            accept=".doc,.docx,.pdf,application/msword,application/vnd.openxmlformats-officedocument.wordprocessingml.document,application/pdf"
            hidden
            onChange={(event) => {
              const files = Array.from(event.target.files ?? []);
              if (files.length) onAddFiles(files);
              event.target.value = "";
            }}
          />
          <button
            className={styles.addMoreButton}
            onClick={() => addInputRef.current?.click()}
            type="button"
          >
            <FilePlus2 size={14} />
            Add files
          </button>
          <button className={styles.changeFile} onClick={onResetAll} type="button">
            <Trash2 size={13} />
            Clear all
          </button>
        </div>
      </div>

      {fileErrors.length > 0 && (
        <div className={styles.warnings} role="alert">
          <div className={styles.warningHeader}>
            <div className={styles.warningTitle}>
              <AlertTriangle size={15} />
              Some files could not be read
            </div>
            <button
              type="button"
              className={styles.dismissWarn}
              onClick={onDismissErrors}
              aria-label="Dismiss error alert"
            >
              <X size={14} />
            </button>
          </div>
          <ul>
            {fileErrors.map((err) => (
              <li key={`${err.fileName}-${err.message}`}>
                <strong>{err.fileName}:</strong> {err.message}
              </li>
            ))}
          </ul>
        </div>
      )}

      <div className={styles.modeTabs} role="tablist" aria-label="Multi-file handling mode">
        <button
          type="button"
          role="tab"
          aria-selected={mode === "merge"}
          className={cn(styles.modeTab, mode === "merge" && styles.modeTabActive)}
          onClick={() => onModeChange("merge")}
        >
          <Layers size={15} />
          Merge into 1 test
        </button>
        <button
          type="button"
          role="tab"
          aria-selected={mode === "list"}
          className={cn(styles.modeTab, mode === "list" && styles.modeTabActive)}
          onClick={() => onModeChange("list")}
        >
          <ListFilter size={15} />
          Pick 1 test
        </button>
      </div>

      {mode === "merge" ? (
        <>
          <div className={styles.sectionHead}>
            <div>
              <h3>Arrange test order</h3>
              <p>
                Select files to combine and order Part 1, Part 2, etc. Overlapping question numbers
                are renumbered automatically.
              </p>
            </div>
            <span className={styles.selectionCount}>
              {selectedTestsForMerge.length}/{tests.length} files
            </span>
          </div>

          <div className={styles.multiList}>
            {tests.map((test, index) => {
              const checked = selectedSet.has(test.id);
              const partLabel = test.passages.map((p) => p.title).filter(Boolean).join(" · ");
              return (
                <div
                  key={test.id}
                  className={cn(styles.multiRow, checked && styles.multiRowActive)}
                >
                  <button
                    type="button"
                    className={cn(styles.checkbox, checked && styles.checkboxOn)}
                    onClick={() => onToggleMerge(test.id)}
                    aria-pressed={checked}
                    aria-label={`Select ${test.fileName} to merge`}
                  >
                    {checked && <Check size={13} strokeWidth={3} />}
                  </button>

                  <div className={styles.multiInfo}>
                    <strong>{test.fileName}</strong>
                    <span>
                      {test.passages.length} {test.passages.length === 1 ? "passage" : "passages"} ·{" "}
                      {test.totalQuestions} questions · {answerBadgeText(test)}
                    </span>
                    {partLabel && <small>{partLabel}</small>}
                  </div>

                  <div className={styles.multiRowActions}>
                    <button
                      type="button"
                      className={styles.iconAction}
                      onClick={() => onMoveTest(test.id, "up")}
                      disabled={index === 0}
                      title="Move up"
                      aria-label={`Move ${test.fileName} up`}
                    >
                      <ArrowUp size={14} />
                    </button>
                    <button
                      type="button"
                      className={styles.iconAction}
                      onClick={() => onMoveTest(test.id, "down")}
                      disabled={index === tests.length - 1}
                      title="Move down"
                      aria-label={`Move ${test.fileName} down`}
                    >
                      <ArrowDown size={14} />
                    </button>
                    <button
                      type="button"
                      className={styles.iconActionDanger}
                      onClick={() => onRemoveTest(test.id)}
                      title="Remove file"
                      aria-label={`Remove ${test.fileName}`}
                    >
                      <X size={14} />
                    </button>
                  </div>
                </div>
              );
            })}
          </div>

          {mergedTest && (
            <>
              <div className={styles.stats}>
                <div className={styles.stat}>
                  <BookOpen size={17} />
                  <span>
                    <strong>{mergedTest.passages.length}</strong>
                    Passages
                  </span>
                </div>
                <div className={styles.stat}>
                  <ListChecks size={17} />
                  <span>
                    <strong>{mergedTest.totalQuestions}</strong>
                    Total Qs
                  </span>
                </div>
                <div className={styles.stat}>
                  <Clock3 size={17} />
                  <span>
                    <strong>{mergedTest.passages.length * PASSAGE_MINUTES}</strong>
                    Minutes
                  </span>
                </div>
                <div
                  className={cn(
                    styles.stat,
                    mergedTest.completeAnswerKey ? styles.statGood : styles.statWarn,
                  )}
                >
                  {mergedTest.completeAnswerKey ? (
                    <CheckCircle2 size={17} />
                  ) : (
                    <ShieldQuestion size={17} />
                  )}
                  <span>
                    <strong>
                      {mergedTest.completeAnswerKey
                        ? "Full"
                        : mergedTest.answerKeyFound
                          ? "Partial"
                          : "None"}
                    </strong>
                    Answer key
                  </span>
                </div>
              </div>

              <details className={styles.details} open>
                <summary>
                  <ChevronDown size={15} />
                  Merged part sequence
                </summary>
                <div className={styles.groupList}>
                  {mergedTest.passages.map((passage) => {
                    const qs = passage.groups.flatMap((g) => g.questions);
                    const start = qs[0]?.number ?? 1;
                    const end = qs[qs.length - 1]?.number ?? start;
                    return (
                      <div key={passage.id} className={styles.groupRow}>
                        <span>Part {passage.number}</span>
                        <strong>{passage.title}</strong>
                        <span>
                          Q{start}–{end}
                        </span>
                      </div>
                    );
                  })}
                </div>
              </details>
            </>
          )}

          <div className={styles.previewFooter}>
            <div className={styles.durationBox}>
              <span>Merged duration</span>
              <strong>{formatDuration(mergedDuration)}</strong>
              <small>
                {mergedTest?.passages.length ?? 0}{" "}
                {mergedTest?.passages.length === 1 ? "passage" : "passages"} × {PASSAGE_MINUTES} min
              </small>
            </div>
            <div className={styles.footerActions}>
              {mergedTest && mergedTest.passages.length > 3 && (
                <Button
                  variant="secondary"
                  onClick={() => onInspectTest(mergedTest)}
                  type="button"
                >
                  Select passages
                </Button>
              )}
              <Button
                variant="brand"
                size="lg"
                onClick={() => mergedTest && onStartMerged(mergedTest)}
                disabled={!mergedTest || mergedTest.totalQuestions === 0}
                iconRight={<ArrowRight size={17} />}
              >
                Start merged test
              </Button>
            </div>
          </div>
        </>
      ) : (
        <>
          <div className={styles.sectionHead}>
            <div>
              <h3>Uploaded tests</h3>
              <p>Start a test immediately or open Details to inspect its structure.</p>
            </div>
            <span className={styles.selectionCount}>{tests.length} tests</span>
          </div>

          <div className={styles.multiList}>
            {tests.map((test, index) => {
              const titles = test.passages.map((p) => p.title).filter(Boolean).join(" · ");
              return (
                <div key={test.id} className={styles.singleTestCard}>
                  <span className={styles.passageNumber}>{index + 1}</span>
                  <div className={styles.multiInfo}>
                    <strong>{test.fileName}</strong>
                    <span>
                      {test.passages.length} {test.passages.length === 1 ? "passage" : "passages"} ·{" "}
                      {test.totalQuestions} Qs · {test.passages.length * PASSAGE_MINUTES} min ·{" "}
                      {answerBadgeText(test)}
                    </span>
                    {titles && <small>{titles}</small>}
                  </div>
                  <div className={styles.singleTestActions}>
                    <button
                      type="button"
                      className={styles.inspectBtn}
                      onClick={() => onInspectTest(test)}
                    >
                      Details
                    </button>
                    <Button
                      variant="brand"
                      size="sm"
                      onClick={() => onStartSingle(test)}
                      iconLeft={<Play size={13} />}
                    >
                      Start
                    </Button>
                    <button
                      type="button"
                      className={styles.iconActionDanger}
                      onClick={() => onRemoveTest(test.id)}
                      title="Remove from list"
                      aria-label={`Remove ${test.fileName}`}
                    >
                      <X size={14} />
                    </button>
                  </div>
                </div>
              );
            })}
          </div>
        </>
      )}
    </div>
  );
}

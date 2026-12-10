"use client";

import { useMemo, useRef, useState } from "react";
import {
  AlertTriangle,
  ArrowRight,
  Check,
  CheckCircle2,
  ChevronDown,
  Clock3,
  FilePlus2,
  FileText,
  KeyRound,
  Lightbulb,
  Loader2,
  Search,
  ShieldQuestion,
  Trash2,
  X,
} from "lucide-react";
import { Modal } from "@/components/ui/modal";
import { Button } from "@/components/ui/button";
import { MAX_PASSAGES_PER_TEST, PASSAGE_MINUTES, QUESTION_TYPE_LABELS } from "@/lib/constants";
import { getPassageQuestions } from "@/lib/parser/parse-reading";
import type { ParsedTest, Passage, Question } from "@/lib/types";
import { cn } from "@/lib/utils";
import styles from "./reading-picker.module.css";

export interface PickerEntry {
  key: string;
  test: ParsedTest;
  passage: Passage;
  questions: Question[];
  keyed: number;
  explained: number;
}

export function entryKey(testId: string, passageId: string) {
  return `${testId}::${passageId}`;
}

export function buildPickerEntries(tests: ParsedTest[]): PickerEntry[] {
  return tests.flatMap((test) =>
    test.passages.map((passage) => {
      const questions = getPassageQuestions(passage);
      return {
        key: entryKey(test.id, passage.id),
        test,
        passage,
        questions,
        keyed: questions.filter((question) => question.answer?.length).length,
        explained: questions.filter((question) => question.officialExplanation?.trim()).length,
      };
    }),
  );
}

type KeyStatus = "full" | "partial" | "none";

function keyStatus(keyed: number, total: number): KeyStatus {
  if (total > 0 && keyed === total) return "full";
  if (keyed > 0) return "partial";
  return "none";
}

const KEY_LABEL: Record<KeyStatus, string> = {
  full: "Full answer key",
  partial: "Partial answer key",
  none: "No answer key",
};

interface ReadingPickerModalProps {
  open: boolean;
  tests: ParsedTest[];
  selection: string[];
  onSelectionChange: (keys: string[]) => void;
  onClose: () => void;
  onStart: () => void;
  onAddFiles: (files: File[]) => void;
  onRemoveTest: (testId: string) => void;
  onClearAll: () => void;
  busyLabel?: string | null;
}

export function ReadingPickerModal({
  open,
  tests,
  selection,
  onSelectionChange,
  onClose,
  onStart,
  onAddFiles,
  onRemoveTest,
  onClearAll,
  busyLabel,
}: ReadingPickerModalProps) {
  const addInputRef = useRef<HTMLInputElement>(null);
  const [query, setQuery] = useState("");
  const [expanded, setExpanded] = useState<Set<string>>(() => new Set());

  const entries = useMemo(() => buildPickerEntries(tests), [tests]);
  const byKey = useMemo(() => new Map(entries.map((entry) => [entry.key, entry])), [entries]);
  const selectedSet = useMemo(() => new Set(selection), [selection]);
  const atLimit = selection.length >= MAX_PASSAGES_PER_TEST;

  const normalizedQuery = query.trim().toLowerCase();
  const visibleEntries = useMemo(() => {
    if (!normalizedQuery) return entries;
    return entries.filter(
      (entry) =>
        entry.passage.title.toLowerCase().includes(normalizedQuery) ||
        entry.test.fileName.toLowerCase().includes(normalizedQuery),
    );
  }, [entries, normalizedQuery]);

  const selectedEntries = selection
    .map((key) => byKey.get(key))
    .filter((entry): entry is PickerEntry => Boolean(entry));
  const selectedQuestions = selectedEntries.reduce((sum, entry) => sum + entry.questions.length, 0);
  const selectedKeyed = selectedEntries.reduce((sum, entry) => sum + entry.keyed, 0);
  const selectionKey = keyStatus(selectedKeyed, selectedQuestions);

  const toggle = (entry: PickerEntry) => {
    if (selectedSet.has(entry.key)) {
      onSelectionChange(selection.filter((key) => key !== entry.key));
      return;
    }
    if (atLimit) return;
    onSelectionChange([...selection, entry.key]);
  };

  const selectMany = (candidates: PickerEntry[]) => {
    const next = [...selection];
    for (const candidate of candidates) {
      if (next.length >= MAX_PASSAGES_PER_TEST) break;
      if (!next.includes(candidate.key)) next.push(candidate.key);
    }
    onSelectionChange(next);
  };

  const toggleExpanded = (key: string) => {
    setExpanded((current) => {
      const next = new Set(current);
      if (next.has(key)) next.delete(key);
      else next.add(key);
      return next;
    });
  };

  const groupedByFile = tests
    .map((test) => ({
      test,
      entries: visibleEntries.filter((entry) => entry.test.id === test.id),
    }))
    .filter((group) => group.entries.length > 0 || !normalizedQuery);

  const description =
    entries.length === 1
      ? "1 reading found. Check what we detected, then start your test."
      : `${entries.length} readings found in ${tests.length} ${tests.length === 1 ? "file" : "files"}. Pick up to ${MAX_PASSAGES_PER_TEST} — they are combined into one timed test.`;

  return (
    <Modal
      open={open}
      title="Choose your readings"
      description={description}
      onClose={onClose}
      size="xl"
      footer={
        <div className={styles.footerBar}>
          <div className={styles.summary} aria-live="polite">
            <div className={styles.summaryItem}>
              <strong>
                {selection.length}/{MAX_PASSAGES_PER_TEST}
              </strong>
              <span>readings</span>
            </div>
            <div className={styles.summaryItem}>
              <strong>{selectedQuestions}</strong>
              <span>questions</span>
            </div>
            <div className={styles.summaryItem}>
              <Clock3 size={15} aria-hidden="true" />
              <strong>{selection.length * PASSAGE_MINUTES}</strong>
              <span>min</span>
            </div>
            {selection.length > 0 && (
              <span className={cn(styles.badge, styles[`key_${selectionKey}`])}>
                {selectionKey === "full" ? (
                  <CheckCircle2 size={13} />
                ) : (
                  <ShieldQuestion size={13} />
                )}
                {KEY_LABEL[selectionKey]}
              </span>
            )}
          </div>

          <div className={styles.footerActions}>
            <Button variant="secondary" onClick={onClose} type="button">
              Close
            </Button>
            <Button
              variant="brand"
              size="lg"
              onClick={onStart}
              disabled={selection.length === 0 || selectedQuestions === 0}
              iconRight={<ArrowRight size={17} />}
              type="button"
            >
              Start test
            </Button>
          </div>
        </div>
      }
    >
      <div className={styles.toolbar}>
        <label className={styles.search}>
          <Search size={15} aria-hidden="true" />
          <input
            type="search"
            value={query}
            onChange={(event) => setQuery(event.target.value)}
            placeholder="Search readings or files"
            aria-label="Search readings or files"
          />
        </label>

        <div className={styles.toolbarActions}>
          <button
            type="button"
            className={styles.toolButton}
            onClick={() => selectMany(visibleEntries)}
            disabled={atLimit || visibleEntries.length === 0}
          >
            <Check size={14} />
            Select first {MAX_PASSAGES_PER_TEST}
          </button>
          <button
            type="button"
            className={styles.toolButton}
            onClick={() => onSelectionChange([])}
            disabled={selection.length === 0}
          >
            <X size={14} />
            Deselect all
          </button>
          <span className={styles.toolDivider} aria-hidden="true" />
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
            type="button"
            className={styles.toolButton}
            onClick={() => addInputRef.current?.click()}
            disabled={Boolean(busyLabel)}
          >
            <FilePlus2 size={14} />
            Add files
          </button>
          <button type="button" className={styles.toolButtonDanger} onClick={onClearAll}>
            <Trash2 size={14} />
            Remove all files
          </button>
        </div>
      </div>

      {busyLabel && (
        <div className={styles.busy} role="status">
          <Loader2 size={16} className={styles.spin} />
          {busyLabel}
        </div>
      )}

      {atLimit && (
        <p className={styles.limitNote} role="status">
          You have picked the maximum of {MAX_PASSAGES_PER_TEST} readings. Deselect one to choose
          a different reading.
        </p>
      )}

      {groupedByFile.length === 0 && (
        <div className={styles.noResults}>No readings match “{query}”.</div>
      )}

      <div className={styles.fileGroups}>
        {groupedByFile.map(({ test, entries: fileEntries }) => {
          const allQuestions = test.passages.reduce(
            (sum, passage) => sum + getPassageQuestions(passage).length,
            0,
          );
          const status: KeyStatus = test.completeAnswerKey
            ? "full"
            : test.answerKeyFound
              ? "partial"
              : "none";

          return (
            <section key={test.id} className={styles.fileGroup} aria-label={test.fileName}>
              <header className={styles.fileHead}>
                <span className={styles.fileIcon}>
                  <FileText size={18} />
                </span>
                <div className={styles.fileTitle}>
                  <strong title={test.fileName}>{test.fileName}</strong>
                  <span>
                    {test.fileType.toUpperCase()} · {test.passages.length}{" "}
                    {test.passages.length === 1 ? "reading" : "readings"} · {allQuestions} questions
                  </span>
                </div>
                <span className={cn(styles.badge, styles[`key_${status}`])}>
                  {KEY_LABEL[status]}
                </span>
                <button
                  type="button"
                  className={styles.linkButton}
                  onClick={() => selectMany(fileEntries)}
                  disabled={atLimit || fileEntries.length === 0}
                >
                  Select this file
                </button>
                <button
                  type="button"
                  className={styles.iconButton}
                  onClick={() => onRemoveTest(test.id)}
                  aria-label={`Remove ${test.fileName}`}
                  title="Remove file"
                >
                  <X size={15} />
                </button>
              </header>

              {test.warnings.length > 0 && (
                <details className={styles.notes}>
                  <summary>
                    <AlertTriangle size={14} />
                    {test.warnings.length} parsing {test.warnings.length === 1 ? "note" : "notes"}
                  </summary>
                  <ul>
                    {test.warnings.map((warning) => (
                      <li key={warning}>{warning}</li>
                    ))}
                  </ul>
                </details>
              )}

              <ul className={styles.rows}>
                {fileEntries.map((entry) => {
                  const isSelected = selectedSet.has(entry.key);
                  const order = selection.indexOf(entry.key) + 1;
                  const disabled = !isSelected && atLimit;
                  const isOpen = expanded.has(entry.key);
                  const rowStatus = keyStatus(entry.keyed, entry.questions.length);
                  const types = Array.from(
                    new Set(entry.passage.groups.map((group) => group.type)),
                  );

                  return (
                    <li
                      key={entry.key}
                      className={cn(
                        styles.row,
                        isSelected && styles.rowSelected,
                        disabled && styles.rowDisabled,
                      )}
                    >
                      <div className={styles.rowMain}>
                        <button
                          type="button"
                          role="checkbox"
                          aria-checked={isSelected}
                          aria-disabled={disabled}
                          className={cn(styles.check, isSelected && styles.checkOn)}
                          onClick={() => toggle(entry)}
                          title={
                            disabled
                              ? `Maximum ${MAX_PASSAGES_PER_TEST} readings — deselect one first`
                              : undefined
                          }
                          aria-label={`${isSelected ? "Deselect" : "Select"} ${entry.passage.title || `Reading ${entry.passage.number}`}`}
                        >
                          {isSelected ? <span>{order}</span> : null}
                        </button>

                        <button
                          type="button"
                          className={styles.rowTitle}
                          onClick={() => toggle(entry)}
                          disabled={disabled}
                        >
                          <strong>
                            {entry.passage.title || `Reading Passage ${entry.passage.number}`}
                          </strong>
                          <span>
                            Passage {entry.passage.number} ·{" "}
                            {entry.passage.wordCount.toLocaleString("en-US")} words
                          </span>
                        </button>

                        <div className={styles.metrics}>
                          <span className={styles.metric}>
                            <strong>{entry.questions.length}</strong>
                            {entry.questions.length === 1 ? "question" : "questions"}
                          </span>
                          <span className={cn(styles.badge, styles[`key_${rowStatus}`])}>
                            <KeyRound size={12} />
                            {entry.keyed}/{entry.questions.length} answers
                          </span>
                          <span
                            className={cn(
                              styles.badge,
                              entry.explained > 0 ? styles.key_full : styles.key_none,
                            )}
                          >
                            <Lightbulb size={12} />
                            {entry.explained}/{entry.questions.length} explained
                          </span>
                        </div>

                        <button
                          type="button"
                          className={cn(styles.expand, isOpen && styles.expandOpen)}
                          onClick={() => toggleExpanded(entry.key)}
                          aria-expanded={isOpen}
                          aria-label={`${isOpen ? "Hide" : "Show"} details for ${entry.passage.title || `Reading ${entry.passage.number}`}`}
                        >
                          Details
                          <ChevronDown size={15} />
                        </button>
                      </div>

                      {types.length > 0 && (
                        <div className={styles.types}>
                          {types.slice(0, 4).map((type) => (
                            <span key={type}>{QUESTION_TYPE_LABELS[type]}</span>
                          ))}
                          {types.length > 4 && <span>+{types.length - 4} more</span>}
                        </div>
                      )}

                      {isOpen && <EntryDetails entry={entry} />}
                    </li>
                  );
                })}
              </ul>
            </section>
          );
        })}
      </div>

      {selection.length > 0 && selectionKey !== "full" && (
        <div className={styles.keyNote}>
          <KeyRound size={16} />
          <span>
            {selectionKey === "partial"
              ? "Only some answers were detected. Questions without a key can be self-graded after you submit."
              : "No answer key detected for these readings. After submitting, you can self-grade each question in Review."}
          </span>
        </div>
      )}
    </Modal>
  );
}

function EntryDetails({ entry }: { entry: PickerEntry }) {
  const hasExplanations = entry.explained > 0;
  return (
    <div className={styles.details}>
      <div className={styles.detailGroups}>
        {entry.passage.groups.map((group) => (
          <div key={group.id} className={styles.detailGroup}>
            <strong>{QUESTION_TYPE_LABELS[group.type]}</strong>
            <span>
              Q{group.rangeStart}–{group.rangeEnd} · {group.questions.length}
            </span>
          </div>
        ))}
      </div>

      <table className={styles.answerTable}>
        <thead>
          <tr>
            <th scope="col">Q</th>
            <th scope="col">Answer</th>
            {hasExplanations && <th scope="col">Explanation</th>}
          </tr>
        </thead>
        <tbody>
          {entry.questions.map((question) => (
            <tr key={question.id}>
              <td>{question.number}</td>
              <td>
                {question.answer?.length ? (
                  question.answer.join(" / ")
                ) : (
                  <span className={styles.missing}>—</span>
                )}
              </td>
              {hasExplanations && (
                <td className={styles.explanation}>
                  {question.officialExplanation?.trim() || <span className={styles.missing}>—</span>}
                </td>
              )}
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}

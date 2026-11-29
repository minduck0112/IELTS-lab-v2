"use client";

import { useMemo, useRef } from "react";
import {
  AlertTriangle,
  ArrowLeft,
  ArrowRight,
  BookOpen,
  Check,
  CheckCircle2,
  ChevronDown,
  Clock3,
  FilePlus2,
  FileText,
  KeyRound,
  ListChecks,
  RefreshCw,
  ShieldQuestion,
} from "lucide-react";
import type { ParsedTest, QuestionType } from "@/lib/types";
import { PASSAGE_MINUTES, QUESTION_TYPE_LABELS } from "@/lib/constants";
import { getTestQuestions } from "@/lib/parser/parse-reading";
import { cn, formatDuration } from "@/lib/utils";
import { Button } from "@/components/ui/button";
import styles from "./upload.module.css";

const EN_TYPE_OVERRIDES: Partial<Record<QuestionType, string>> = {
  multiple_choice: "Multiple choice",
  multiple_choice_multi: "Multiple selection",
};

interface ParsePreviewProps {
  test: ParsedTest;
  selectedIds: string[];
  onToggle: (passageId: string) => void;
  onStart: () => void;
  onReset: () => void;
  onAddFiles?: (files: File[]) => void;
  onBackToList?: () => void;
  listCount?: number;
}

export function ParsePreview({
  test,
  selectedIds,
  onToggle,
  onStart,
  onReset,
  onAddFiles,
  onBackToList,
  listCount,
}: ParsePreviewProps) {
  const addInputRef = useRef<HTMLInputElement>(null);
  const selected = new Set(selectedIds);
  const questions = useMemo(() => getTestQuestions(test, selectedIds), [test, selectedIds]);
  const duration = selectedIds.length * PASSAGE_MINUTES * 60;
  const needsSelection = test.passages.length > 3;

  return (
    <div className={styles.preview}>
      {onBackToList && (
        <button className={styles.backToList} onClick={onBackToList} type="button">
          <ArrowLeft size={14} />
          Back to file list ({listCount ?? 0} files)
        </button>
      )}

      <div className={styles.fileBar}>
        <div className={styles.fileIcon}>
          <FileText size={20} />
        </div>
        <div className={styles.fileInfo}>
          <strong>{test.fileName}</strong>
          <span>{test.fileType.toUpperCase()} · Ready</span>
        </div>
        <div className={styles.fileBarActions}>
          {onAddFiles && (
            <>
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
                title="Add files to merge or pick from a list"
              >
                <FilePlus2 size={14} />
                Add files
              </button>
            </>
          )}
          <button className={styles.changeFile} onClick={onReset} type="button">
            <RefreshCw size={14} />
            Change file
          </button>
        </div>
      </div>

      <div className={styles.stats}>
        <div className={styles.stat}>
          <BookOpen size={17} />
          <span>
            <strong>{test.passages.length}</strong>
            Passages
          </span>
        </div>
        <div className={styles.stat}>
          <ListChecks size={17} />
          <span>
            <strong>{questions.length}</strong>
            Questions
          </span>
        </div>
        <div className={styles.stat}>
          <Clock3 size={17} />
          <span>
            <strong>{selectedIds.length * PASSAGE_MINUTES}</strong>
            Minutes
          </span>
        </div>
        <div className={cn(styles.stat, test.completeAnswerKey ? styles.statGood : styles.statWarn)}>
          {test.completeAnswerKey ? <CheckCircle2 size={17} /> : <ShieldQuestion size={17} />}
          <span>
            <strong>{test.completeAnswerKey ? "Full" : test.answerKeyFound ? "Partial" : "None"}</strong>
            Answer key
          </span>
        </div>
      </div>

      <div className={styles.sectionHead}>
        <div>
          <h3>{needsSelection ? "Select passages to practice" : "Test structure"}</h3>
          <p>
            {needsSelection
              ? `This file contains ${test.passages.length} passages. Uncheck any passages to skip; duration updates automatically.`
              : "All detected passages in this file will be included in the test."}
          </p>
        </div>
        {needsSelection && (
          <span className={styles.selectionCount}>
            {selectedIds.length}/{test.passages.length} selected
          </span>
        )}
      </div>

      <div className={styles.passageList}>
        {test.passages.map((passage) => {
          const passageQuestions = passage.groups.flatMap((group) => group.questions);
          const isSelected = selected.has(passage.id);
          return (
            <label
              key={passage.id}
              className={cn(
                styles.passageRow,
                isSelected && styles.passageRowActive,
                !needsSelection && styles.passageRowStatic,
              )}
            >
              {needsSelection && (
                <span className={cn(styles.checkbox, isSelected && styles.checkboxOn)}>
                  {isSelected && <Check size={13} strokeWidth={3} />}
                  <input
                    type="checkbox"
                    checked={isSelected}
                    onChange={() => onToggle(passage.id)}
                  />
                </span>
              )}
              <span className={styles.passageNumber}>{passage.number}</span>
              <span className={styles.passageInfo}>
                <strong>{passage.title || `Reading Passage ${passage.number}`}</strong>
                <span>
                  {passage.wordCount.toLocaleString("en-US")} words · {passageQuestions.length}{" "}
                  {passageQuestions.length === 1 ? "question" : "questions"}
                </span>
              </span>
              {!needsSelection && <CheckCircle2 size={18} className={styles.selectedIcon} />}
            </label>
          );
        })}
      </div>

      <details className={styles.details}>
        <summary>
          <ChevronDown size={15} />
          View question type breakdown
        </summary>
        <div className={styles.groupList}>
          {test.passages.map((passage) =>
            passage.groups.map((group) => (
              <div key={group.id} className={styles.groupRow}>
                <span>Passage {passage.number}</span>
                <strong>
                  {EN_TYPE_OVERRIDES[group.type] ?? QUESTION_TYPE_LABELS[group.type]} · Q
                  {group.rangeStart}–{group.rangeEnd}
                </strong>
                <span>{group.questions.length} Qs</span>
              </div>
            )),
          )}
        </div>
      </details>

      {test.warnings.length > 0 && (
        <div className={styles.warnings}>
          <div className={styles.warningTitle}>
            <AlertTriangle size={16} />
            Parsing notes
          </div>
          <ul>
            {test.warnings.map((warning) => (
              <li key={warning}>{warning}</li>
            ))}
          </ul>
        </div>
      )}

      <div className={styles.previewFooter}>
        <div className={styles.durationBox}>
          <span>Test duration</span>
          <strong>{formatDuration(duration)}</strong>
          <small>
            {selectedIds.length} {selectedIds.length === 1 ? "passage" : "passages"} ×{" "}
            {PASSAGE_MINUTES} min
          </small>
        </div>
        <div className={styles.footerActions}>
          <Button variant="secondary" onClick={onReset} type="button">
            Choose another
          </Button>
          <Button
            variant="brand"
            size="lg"
            onClick={onStart}
            disabled={selectedIds.length === 0 || questions.length === 0}
            iconRight={<ArrowRight size={17} />}
          >
            Start test
          </Button>
        </div>
      </div>

      {!test.completeAnswerKey && (
        <div className={styles.reviewNote}>
          <KeyRound size={16} />
          <span>
            {test.answerKeyFound
              ? "Only a partial answer key was detected. Unmatched questions can be self-checked after submission."
              : "No answer key detected. After submitting, you can self-grade each question in Review mode."}
          </span>
        </div>
      )}
    </div>
  );
}

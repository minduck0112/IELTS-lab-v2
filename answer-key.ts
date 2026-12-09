import type { AnswerMode, Question, QuestionOption, QuestionType } from "@/lib/types";
import { canonicalSpace, compactLines } from "./normalize";

export interface AnswerKeyEntry {
  raw: string;
  explanation?: string;
}

export interface AnswerKeyResult {
  entries: Map<number, AnswerKeyEntry>;
  found: boolean;
  /** Values from a key whose list numbering restarted (every line printed as "1."). */
  positional?: string[];
}

const STRONG_KEY_HEADING =
  /^(?:answer\s*keys?|answers?|keys?|detailed\s+explanations?|đáp\s*án|hướng\s*dẫn\s*chấm|lời\s*giải|explanation)s?\s*(?:\(?\s*\d{1,3}\s*[-–—]\s*\d{1,3}\s*\)?)?\s*[:：\-–—]?\s*$/i;

const QUESTION_ENTRY = /^(?:Question|Câu(?:\s*hỏi)?)\s+(\d{1,3})\s*[:：]\s*(.+)$/i;

const COMPACT_SINGLE_ANSWER =
  /^(\d{1,3})\s*[.)]?\s*(TRUE|FALSE|NOT\s+GIVEN|YES|NO|NG|[A-Z]|[ivx]{1,6})\s*$/i;

const ANSWER_HEADING_WITH_VALUES = /^(?:answer\s*key|answers?|key|đáp\s*án)\s*[:：\-–—]\s*\S/i;

const ENTRY_START = /^(\d{1,3})\s*(?:[.)\-:]\s*(?![\d,])|[.)\-:]?\s+)(.+)$/;
const NUMBER_ONLY = /^(\d{1,3})\s*[.)\-:]?\s*$/;

const ANSWER_TOKEN =
  /^(?:(?:TRUE|FALSE|NOT\s+GIVEN|YES|NO|NG|Y|N|T|F|[A-Z]|x?(?:ix|iv|v?i{0,3}))\b|\|)/i;

const VIETNAMESE_CHARS =
  /[ăâđêôơưàáảãạằắẳẵặầấẩẫậèéẻẽẹềếểễệìíỉĩịòóỏõọồốổỗộờớởỡợùúủũụừứửữựỳýỷỹỵ]/i;

const COMPLETION_BLANK_RE = /(_{2,}|\.{3,}|…)/;

const ANSWER_MARKER = /^(?:đáp\s*án|answer|answers|correct\s+answer|kết\s+luận)\s*[:：]\s*(.+)$/i;

function numberedStartsInLine(line: string) {
  const numbers: number[] = [];
  const regex = /(?:^|(?<=\s))(\d{1,3})\s*[.)](?=\s|$)/g;
  let match: RegExpExecArray | null;
  while ((match = regex.exec(line)) !== null) {
    const value = Number.parseInt(match[1]!, 10);
    if (value >= 1 && value <= 200) numbers.push(value);
  }
  return numbers;
}

function rangeSignature(line: string) {
  const match = line.match(/^Questions?\s+(\d{1,3})(?:\s*[-–—]\s*(\d{1,3}))?/i);
  if (!match) return null;
  return `${match[1]}-${match[2] ?? match[1]}`;
}

function looksLikeKeyRegionLines(keyLines: string[]) {
  const meaningful = keyLines.slice(0, 12);
  let score = 0;
  meaningful.forEach((line) => {
    if (ANSWER_MARKER.test(line)) score += 2;
    else if (/^(?:đáp\s*án|answer|explanation|giải\s*thích|vị\s*trí|kỹ\s*năng)/i.test(line)) score += 1;
    else if (/^(?:TRUE|FALSE|NOT\s+GIVEN|YES|NO|[A-Z]|[ivx]{1,6})\b/.test(line)) score += 1;
    else if (/^\d{1,3}\s*[.)]\s*(?:NOT\s+GIVEN|TRUE|FALSE|YES|NO|NG|[A-Z]\b|[ivx]{1,6}\b)/i.test(line)) {
      score += 1;
    }
  });
  return score;
}

interface KeyCandidate {
  index: number;
  priority: number; // lower = stronger signal
  rest: string;
  includeCandidateLine?: boolean;
}

function collectKeyCandidates(lines: string[]) {
  const candidates: KeyCandidate[] = [];
  const seenNumbers = new Set<number>();
  const seenRanges = new Set<string>();

  lines.forEach((line, index) => {
    if (STRONG_KEY_HEADING.test(line) && index > 0) {
      candidates.push({ index, priority: 0, rest: "" });
    } else if (ANSWER_HEADING_WITH_VALUES.test(line) && index > 0 && numberedStartsInLine(line).length >= 2) {
      candidates.push({ index, priority: 0, rest: "" });
    }

    const range = rangeSignature(line);
    if (range) {
      if (seenRanges.has(range) && index > 0) {
        candidates.push({ index, priority: 1, rest: "" });
      } else {
        seenRanges.add(range);
      }
    }

    const numbers = numberedStartsInLine(line);
    if (numbers.length) {
      const repeated = numbers.find((number) => seenNumbers.has(number));
      if (repeated !== undefined) {
        const following = lines.slice(index + 1, index + 5);
        if (following.some((next) => ANSWER_MARKER.test(next))) {
          candidates.push({ index, priority: 2, rest: "", includeCandidateLine: true });
        }
      }
      numbers.forEach((number) => seenNumbers.add(number));
    }
  });

  return candidates.sort((a, b) => a.priority - b.priority || a.index - b.index);
}

export function splitAnswerKey(text: string) {
  const lines = compactLines(text);
  const candidates = collectKeyCandidates(lines);

  // Earliest plausible key start wins: a key can be introduced by a repeated group
  // heading, a repeated question number, or an explicit "Answer key" heading.
  const ordered = [...candidates].sort((a, b) => a.index - b.index);

  for (const candidate of ordered) {
    const sliceStart = candidate.includeCandidateLine ? candidate.index : candidate.index + 1;
    const keyLines = [
      ...(candidate.rest ? [candidate.rest] : []),
      ...lines.slice(sliceStart),
    ];
    const parsed = parseAnswerKey(keyLines.join("\n"));
    const strongHeading = candidate.priority === 0;
    if (parsed.entries.size >= 2 || (strongHeading && parsed.found)) {
      // Keep a minimum quality bar for structural (non-heading) cuts.
      if (!strongHeading && looksLikeKeyRegionLines(keyLines) < 2) continue;
      return {
        bodyText: lines.slice(0, candidate.index).join("\n"),
        keyText: keyLines.join("\n"),
        found: true,
      };
    }
  }

  // Last resort: a trailing single-answer key such as "Answers: B".
  const trailing = [...lines].reverse().findIndex((line) => STRONG_KEY_HEADING.test(line));
  if (trailing >= 0) {
    const index = lines.length - 1 - trailing;
    const keyLines = lines.slice(index + 1);
    if (parseAnswerKey(keyLines.join("\n")).found) {
      return {
        bodyText: lines.slice(0, index).join("\n"),
        keyText: keyLines.join("\n"),
        found: true,
      };
    }
  }

  return { bodyText: text, keyText: "", found: false };
}

function splitExplanation(rest: string) {
  const normalized = rest
    .replace(/^answer\s*[:：]\s*/i, "")
    .replace(/^đáp\s*án\s*[:：]\s*/i, "")
    .trim();

  const explicit = normalized.match(/^(.*?)\s+(?:explanation|giải\s*thích)\s*[:：]\s*(.+)$/i);
  if (explicit) {
    return {
      answer: explicit[1]!.trim(),
      explanation: explicit[2]!.trim(),
    };
  }

  const dashed = normalized.match(/^(.*?)\s+[–—]\s+(.+)$/);
  if (dashed) {
    return { answer: dashed[1]!.trim(), explanation: dashed[2]!.trim() };
  }

  const parenthetical = normalized.match(
    /^(.*?)\s+\(((?:paragraph|section|because|giải\s*thích)\b.+)\)$/i,
  );
  if (parenthetical) {
    return {
      answer: parenthetical[1]!.trim(),
      explanation: parenthetical[2]!.trim(),
    };
  }

  return { answer: normalized };
}

function cleanBilingualAnswer(value: string, hasVietnameseContext: boolean) {
  const cleaned = canonicalSpace(value).replace(/\.$/, "").trim();
  const slashParts = cleaned.split(/\s+\/\s+/);
  if (slashParts.length === 2) {
    const left = slashParts[0]!.trim();
    const right = slashParts[1]!.trim();
    const leftAscii = /^[\x20-\x7E]+$/.test(left);
    const rightIsVietnamese = VIETNAMESE_CHARS.test(right);
    const rightIsEnglishCode =
      /^(?:TRUE|FALSE|NOT\s+GIVEN|YES|NO|NG|[A-Z]{1,3}|[ivx]{1,6})$/i.test(right);
    const leftIsEnglishCode =
      /^(?:TRUE|FALSE|NOT\s+GIVEN|YES|NO|NG|[A-Z]{1,3}|[ivx]{1,6})$/i.test(left);
    if (leftAscii && !rightIsEnglishCode && (leftIsEnglishCode || rightIsVietnamese || hasVietnameseContext)) {
      return left;
    }
  }
  return cleaned;
}

function looksLikeQuestionPrompt(rest: string) {
  if (COMPLETION_BLANK_RE.test(rest)) return true;
  if (/\?\s*(?:\/|$)/.test(rest)) return true;
  const words = rest.split(/\s+/).filter(Boolean);
  if (/\s+\/\s+/.test(rest) && words.length >= 6) return true;
  if (words.length >= 8 && !/\b(?:explanation|giải\s*thích)\b/i.test(rest) && !/[–—]/.test(rest)) {
    return true;
  }
  return false;
}

function looksLikeAnswer(value: string) {
  const first = value.split(/[\/,;]|\s+or\s+/i)[0]?.trim() ?? "";
  return ANSWER_TOKEN.test(first) || /^[A-Za-zÀ-ỹ0-9][\wÀ-ỹ'’\- ]{0,60}$/.test(first);
}

function splitCompactPairs(line: string) {
  const matches = Array.from(
    line.matchAll(
      /(?:^|\s)(\d{1,3})\s*[.)]?\s*((?:NOT\s+GIVEN|TRUE|FALSE|YES|NO|NG|x(?:ix|iv|v?i{0,3})|ix|iv|v?i{1,3}|v|[A-Z]))(?=\s+\d{1,3}\s*[.)]?\s|$)/gi,
    ),
  );
  if (matches.length < 2) return [];
  return matches.map((match) => ({
    number: Number.parseInt(match[1]!, 10),
    raw: match[2]!,
  }));
}

export function parseAnswerKey(keyText: string): AnswerKeyResult {
  const entries = new Map<number, AnswerKeyEntry>();
  if (!keyText.trim()) return { entries, found: false };

  const hasVietnameseContext =
    VIETNAMESE_CHARS.test(keyText) ||
    /(?:đáp\s*án|kỹ\s*năng|vị\s*trí|dấu\s*hiệu|giải\s*thích|kết\s*luận)/i.test(keyText);

  const lines = compactLines(keyText);
  let currentNumber: number | null = null;
  let currentExplanation: string[] = [];

  // Some keys lost their list numbering and print every entry as "1.". Keep the run in
  // order so it can still be mapped positionally onto the questions.
  const positional: string[] = [];
  let positionalNumber: number | null = null;
  const noteKeyValue = (number: number, raw: string) => {
    if (number === positionalNumber) {
      positional.push(raw);
    } else {
      positionalNumber = number;
      positional.length = 0;
      positional.push(raw);
    }
  };

  // Entries coming from explicit "Đáp án: X" / "Answer: X" markers always win over
  // numbered prose lines that merely look answer-ish.
  const markerEntries = new Map<number, AnswerKeyEntry>();

  const flushExplanation = () => {
    if (currentNumber !== null && currentExplanation.length) {
      const target = markerEntries.get(currentNumber) ?? entries.get(currentNumber);
      if (target) {
        target.explanation = [target.explanation, ...currentExplanation].filter(Boolean).join("\n");
      }
    }
    currentExplanation = [];
  };

  lines.forEach((line, lineIndex) => {
    if (STRONG_KEY_HEADING.test(line)) return;

    // Detailed explanation blocks label entries as "Question 27: B" instead of "27. B".
    const questionEntry = line.match(QUESTION_ENTRY);
    if (questionEntry) {
      flushExplanation();
      const number = Number.parseInt(questionEntry[1]!, 10);
      currentNumber = number;
      const rest = questionEntry[2]!.trim();
      if (!entries.has(number) && !markerEntries.has(number) && looksLikeAnswer(rest)) {
        const parsed = splitExplanation(rest);
        entries.set(number, {
          raw: cleanBilingualAnswer(parsed.answer, hasVietnameseContext),
          explanation: parsed.explanation,
        });
      }
      return;
    }

    if (/^Questions?\s+\d+/i.test(line)) {
      flushExplanation();
      currentNumber = null;
      return;
    }

    const compact = splitCompactPairs(line);
    if (compact.length >= 2) {
      flushExplanation();
      compact.forEach(({ number, raw }) => {
        entries.set(number, { raw: canonicalSpace(raw) });
        noteKeyValue(number, canonicalSpace(raw));
      });
      currentNumber = null;
      return;
    }

    // A single line can hold a range: "25-26. B, D".
    const combined = line.match(/^(\d{1,3})\s*[-–—]\s*(\d{1,3})\s*[.):]?\s*(.+)$/);
    if (combined) {
      const start = Number.parseInt(combined[1]!, 10);
      const end = Number.parseInt(combined[2]!, 10);
      const values = combined[3]!
        .split(/\s*[,;]\s*/)
        .map((value) => value.trim())
        .filter(Boolean);
      if (values.length > 1 && values.length === end - start + 1) {
        flushExplanation();
        values.forEach((value, offset) => {
          if (looksLikeAnswer(value)) {
            entries.set(start + offset, { raw: canonicalSpace(value) });
          }
        });
        currentNumber = null;
        return;
      }
    }

    const compactSingle = line.match(COMPACT_SINGLE_ANSWER);
    if (compactSingle) {
      flushExplanation();
      const value = canonicalSpace(compactSingle[2]!);
      const number = Number.parseInt(compactSingle[1]!, 10);
      entries.set(number, { raw: value });
      noteKeyValue(number, value);
      currentNumber = null;
      return;
    }

    // Inline answer inside a detailed explanation block: "Đáp án: flower / hoa" or "Kết luận: FALSE."
    const inlineAnswer = line.match(ANSWER_MARKER);
    if (inlineAnswer && currentNumber !== null) {
      const answerVal = cleanBilingualAnswer(inlineAnswer[1]!, hasVietnameseContext);
      // A detailed later key must not overwrite an already-matched simple answer.
      if (answerVal && looksLikeAnswer(answerVal) && !entries.has(currentNumber) && !markerEntries.has(currentNumber)) {
        markerEntries.set(currentNumber, { raw: answerVal });
      }
      return;
    }

    const explanation = line.match(/^(?:explanation|giải\s*thích)\s*[:：]\s*(.+)$/i);
    if (explanation && currentNumber !== null) {
      currentExplanation.push(line);
      return;
    }

    const numberOnly = line.match(NUMBER_ONLY);
    if (numberOnly) {
      flushExplanation();
      currentNumber = Number.parseInt(numberOnly[1]!, 10);
      return;
    }

    const entry = line.match(ENTRY_START);
    if (entry) {
      const number = Number.parseInt(entry[1]!, 10);
      const existing = entries.get(number);
      // A numbered line immediately followed by "Đáp án:" / "Answer:" is the question
      // statement reprinted above its answer, not the answer itself.
      const followedByAnswerMarker = lines
        .slice(lineIndex + 1, lineIndex + 4)
        .some((next) => ANSWER_MARKER.test(next));
      const isQuestionHeader = followedByAnswerMarker || looksLikeQuestionPrompt(entry[2]!);

      if (isQuestionHeader) {
        flushExplanation();
        currentNumber = number;
        return;
      }

      if (looksLikeAnswer(entry[2]!)) {
        flushExplanation();
        const parsed = splitExplanation(entry[2]!);
        const cleanedRaw = cleanBilingualAnswer(parsed.answer, hasVietnameseContext);
        noteKeyValue(number, cleanedRaw);
        if (!existing) {
          entries.set(number, {
            raw: cleanedRaw,
            explanation: parsed.explanation,
          });
        } else if (parsed.explanation) {
          existing.explanation = [existing.explanation, parsed.explanation]
            .filter(Boolean)
            .join("\n");
        }
        currentNumber = number;
        return;
      }
    }

    if (currentNumber !== null) {
      if (/^Câu\s*hỏi\s*[:：]/i.test(line)) {
        return;
      }
      currentExplanation.push(line);
    }
  });

  flushExplanation();

  markerEntries.forEach((entry, number) => {
    const existing = entries.get(number);
    entries.set(number, {
      raw: entry.raw,
      explanation: [existing?.explanation, entry.explanation].filter(Boolean).join("\n") || undefined,
    });
  });

  return {
    entries,
    found: entries.size > 0,
    positional: positional.length > 1 ? positional : undefined,
  };
}

function splitAlternatives(value: string) {
  return value
    .split(/\s*[\/;]\s*|\s+or\s+/i)
    .map((part) => part.trim())
    .filter(Boolean);
}

function expandOptional(value: string) {
  const match = value.match(/^(.*?)\(([^)]+)\)(.*)$/);
  if (!match) return [value];
  const without = `${match[1]}${match[3]}`.replace(/\s+/g, " ").trim();
  const withPart = `${match[1]}${match[2]}${match[3]}`.replace(/\s+/g, " ").trim();
  return Array.from(new Set([withPart, without]));
}

function normalizeTfng(value: string) {
  const upper = value.toUpperCase().replace(/[.]/g, "").trim();
  if (/^(T|TRUE)$/.test(upper)) return "TRUE";
  if (/^(F|FALSE)$/.test(upper)) return "FALSE";
  if (/^(NG|NOT\s*GIVEN)$/.test(upper)) return "NOT GIVEN";
  return upper;
}

function normalizeYnng(value: string) {
  const upper = value.toUpperCase().replace(/[.]/g, "").trim();
  if (/^(Y|YES)$/.test(upper)) return "YES";
  if (/^(N|NO)$/.test(upper)) return "NO";
  if (/^(NG|NOT\s*GIVEN)$/.test(upper)) return "NOT GIVEN";
  return upper;
}

function extractLetters(value: string) {
  const cleaned = value
    .replace(/^(?:option|letter|paragraph|section|heading|box|choice)\s+/i, "")
    .trim();
  const uppercaseMatches = Array.from(cleaned.matchAll(/(?<![A-Za-z])[A-Z](?![A-Za-z])/g)).map(
    (match) => match[0],
  );
  if (uppercaseMatches.length) return uppercaseMatches;

  if (/^[a-z](?:\s*(?:[,/&;]|\band\b|\bor\b)\s*[a-z])*$/i.test(cleaned)) {
    return Array.from(cleaned.toUpperCase().matchAll(/\b[A-Z]\b/g)).map((match) => match[0]);
  }
  return [];
}

function extractRoman(value: string) {
  const tokens = value
    .toLowerCase()
    .match(/\b(?:x{1,2}(?:ix|iv|v?i{0,3})|ix|iv|v?i{1,3}|v)\b/g);
  return tokens ?? [];
}

function matchOption(value: string, options: QuestionOption[] | undefined) {
  if (!options?.length) return null;
  const compact = value
    .replace(/^(?:option|letter|answer|heading|box)\s+/i, "")
    .replace(/[\s.()\-]/g, "")
    .toUpperCase();
  if (!compact || compact.length > 24) return null;

  const direct = options.find(
    (option) => option.value.replace(/[\s.()\-]/g, "").toUpperCase() === compact,
  );
  if (direct) return direct.value;

  const lowered = value.toLowerCase().replace(/[.,;:!?"“”]/g, " ");
  const byText = options.find(
    (option) => option.text.length >= 4 && lowered.includes(option.text.toLowerCase()),
  );
  return byText?.value ?? null;
}

export function normalizeAnswer(
  raw: string,
  type: QuestionType,
  options?: QuestionOption[],
): { answer: string[]; mode: AnswerMode } {
  const cleaned = raw
    .replace(/^answer\s*[:：]\s*/i, "")
    .replace(/^đáp\s*án\s*[:：]\s*/i, "")
    .replace(/^["'“”]+|["'“”]+$/g, "")
    // OCR occasionally turns a capital I into a pipe in answer keys.
    .replace(/^\|$/, "I")
    .replace(/\s*\.$/, "")
    .trim();

  const optionMatch = matchOption(cleaned, options);
  if (optionMatch) return { answer: [optionMatch], mode: "single" };

  if (type === "true_false_not_given") {
    const alternatives = splitAlternatives(cleaned).map(normalizeTfng);
    return { answer: alternatives, mode: alternatives.length > 1 ? "any" : "single" };
  }

  if (type === "yes_no_not_given") {
    const alternatives = splitAlternatives(cleaned).map(normalizeYnng);
    return { answer: alternatives, mode: alternatives.length > 1 ? "any" : "single" };
  }

  if (type === "multiple_choice" || type === "multiple_choice_multi") {
    const letters = extractLetters(cleaned);
    if (letters.length) {
      return {
        answer: Array.from(new Set(letters)),
        mode: type === "multiple_choice_multi" || letters.length > 1 ? "all" : "single",
      };
    }
  }

  if (type === "matching_headings") {
    const roman = extractRoman(cleaned);
    if (roman.length) return { answer: [roman[0]!], mode: "single" };
    const letters = extractLetters(cleaned);
    if (letters.length) return { answer: [letters[0]!], mode: "single" };
  }

  if (
    type === "matching_information" ||
    type === "matching_features" ||
    type === "matching_sentence_endings"
  ) {
    const letters = extractLetters(cleaned);
    if (letters.length) return { answer: [letters[0]!], mode: "single" };
    const roman = extractRoman(cleaned);
    if (roman.length) return { answer: [roman[0]!], mode: "single" };
  }

  const alternatives = splitAlternatives(cleaned)
    .flatMap(expandOptional)
    .map((part) => part.trim())
    .filter(Boolean);

  return {
    answer: alternatives,
    mode: alternatives.length > 1 ? "any" : "single",
  };
}

export function applyAnswerKey(
  questions: Question[],
  entries: Map<number, AnswerKeyEntry>,
  positional?: string[],
): { found: boolean; complete: boolean; missing: number[] } {
  let found = false;

  const apply = (question: Question, entry: AnswerKeyEntry) => {
    const normalized = normalizeAnswer(entry.raw, question.type, question.options);
    if (!normalized.answer.length) return;
    question.answer = normalized.answer;
    question.answerMode = normalized.mode;
    if (entry.explanation) question.officialExplanation = entry.explanation;
    found = true;
  };

  questions.forEach((question) => {
    const entry = entries.get(question.number);
    if (!entry) return;
    apply(question, entry);
  });

  // A key that restarted its numbering on every line still lists values in question order.
  if (positional && positional.length === questions.length) {
    [...questions]
      .sort((a, b) => a.number - b.number)
      .forEach((question, index) => {
        if (question.answer?.length) return;
        const raw = positional[index];
        if (raw) apply(question, { raw });
      });
  }

  // Positional fallback: some files number the key 1..N while the paper labels the
  // questions 15..27 (or vice versa). Only used when nothing at all matched.
  if (!found && entries.size > 0 && entries.size === questions.length) {
    const ordered = [...entries.entries()]
      .sort((a, b) => a[0] - b[0])
      .map(([, entry]) => entry);
    const sortedQuestions = [...questions].sort((a, b) => a.number - b.number);
    sortedQuestions.forEach((question, index) => {
      const entry = ordered[index];
      if (entry) apply(question, entry);
    });
  }

  const missing = questions.filter((question) => !question.answer?.length).map((question) => question.number);
  return { found, complete: missing.length === 0, missing };
}

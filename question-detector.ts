import type {
  AnswerMode,
  Question,
  QuestionGroup,
  QuestionOption,
  QuestionType,
} from "@/lib/types";
import { canonicalSpace, stripQuestionNumber } from "./normalize";

interface Chunk {
  lines: string[];
  rangeStart?: number;
  rangeEnd?: number;
}

export interface QuestionDetection {
  groups: QuestionGroup[];
  warnings: string[];
}

interface ParsedBlock {
  number: number;
  lines: string[];
}

const GROUP_MARKER =
  /^Questions?\s+(\d{1,3})(?:\s*(?:[-–—]|to|and)\s*(\d{1,3}))?\s*[:.\-–—]?\s*(.*)$/i;
const PASSAGE_BASED_RUBRIC = /\bwhich\s+(?:is|are)\s+based\s+on\s+(?:reading\s+)?passage\b/i;
const NUMBER_START = /^(\d{1,3})\s*[.)](?:\s+|$)(.*)$/;
const NUMBER_SPACE_START = /^(\d{1,3})\s+(.+)$/;
const NUMBER_PAREN_START = /^\((\d{1,3})\)\s*(.*)$/;
const OPTION_DELIMITED = /^\(?([A-Z]|[ivx]{1,6})\)?\s*[.)]\s+(.+)$/i;
const BARE_OPTION_LINE = /^([A-Z])\s+(\S.*)$/;
const ROMAN_OPTION = /^(x{0,2}(?:ix|iv|v?i{0,3}))[.)]\s+(.+)$/i;
const INITIALS_OPTION = /^([A-Z]{2,3})\s+([A-ZÀ-Ỹ][a-zà-ỹ'’.-]*(?:\s+[A-ZÀ-Ỹ][a-zà-ỹ'’.-]*)+)$/;
const IGNORED_INITIALS = new Set([
  "NB",
  "USA",
  "UK",
  "EU",
  "UN",
  "IT",
  "TV",
  "GPS",
  "DNA",
  "PHD",
  "AM",
  "PM",
]);

const PROSE_NUMBER_UNITS =
  /^(?:percent|%|million|billion|thousand|hundred|years?|months?|weeks?|days?|hours?|minutes?|seconds?|centuries|decades|km|kg|cm|mm|mg|degrees?|people|species|times|items|students|researchers|studies|pages)\b/i;

const COMPLETION_BLANK = /(_{2,}|\.{3,}|…|\[\[BLANK\]\])/;
const INSTRUCTION_LINE_HINT =
  /^(?:Complete\b|Choose\b|Write\b|Use\b|Match\b|Answer\b|Do the following\b|Look at\b|Label\b|Select\b|Which\b|Using\b|In boxes\b|In answer boxes\b|NB\b|TRUE\b|FALSE\b|NOT GIVEN\b|YES\b|NO\b|List of\b)|(?:on your answer sheet\.?|from the passage(?: for each answer)?\.?)$/i;

const FIXED_TFNG: QuestionOption[] = [
  { value: "TRUE", label: "TRUE", text: "TRUE" },
  { value: "FALSE", label: "FALSE", text: "FALSE" },
  { value: "NOT GIVEN", label: "NOT GIVEN", text: "NOT GIVEN" },
];

const FIXED_YNNG: QuestionOption[] = [
  { value: "YES", label: "YES", text: "YES" },
  { value: "NO", label: "NO", text: "NO" },
  { value: "NOT GIVEN", label: "NOT GIVEN", text: "NOT GIVEN" },
];

const OPTION_LETTERS = "ABCDEFGHIJKLMNOP";

function toLines(text: string) {
  return text
    .split("\n")
    .map((line) => line.trim())
    .filter(Boolean);
}

function splitChunks(text: string) {
  const lines = toLines(text);
  const markerIndexes: number[] = [];

  lines.forEach((line, index) => {
    if (!GROUP_MARKER.test(line)) return;
    const combined = `${line} ${lines[index + 1] ?? ""}`;
    if (PASSAGE_BASED_RUBRIC.test(combined)) return;
    markerIndexes.push(index);
  });

  if (!markerIndexes.length) {
    return [{ lines }] satisfies Chunk[];
  }

  return markerIndexes.map((markerIndex, index) => {
    const match = lines[markerIndex].match(GROUP_MARKER);
    const nextIndex = markerIndexes[index + 1] ?? lines.length;
    const rest = (match?.[3] ?? "").trim();
    const chunkLines = lines.slice(markerIndex + 1, nextIndex);
    if (rest && !/^Questions?\s+\d+/i.test(rest)) chunkLines.unshift(rest);
    return {
      lines: chunkLines,
      rangeStart: match?.[1] ? Number.parseInt(match[1], 10) : undefined,
      rangeEnd: match?.[2] ? Number.parseInt(match[2], 10) : undefined,
    };
  });
}

function isRomanToken(raw: string) {
  const lower = raw.toLowerCase();
  if (!/^(?:x{1,2}(?:ix|iv|v?i{0,3})|ix|iv|v?i{1,3}|v)$/.test(lower)) return false;
  if (raw === lower) return true;
  // Single uppercase I, V, X are usually paragraph/option letters unless multi-char Roman.
  return lower.length > 1;
}

function parseOptionLine(line: string): QuestionOption | null {
  const delimited = line.match(OPTION_DELIMITED);
  if (delimited) {
    const rawValue = delimited[1];
    const value = isRomanToken(rawValue) ? rawValue.toLowerCase() : rawValue.toUpperCase();
    return { value, label: value, text: canonicalSpace(delimited[2]) };
  }

  const roman = line.match(ROMAN_OPTION);
  if (roman && roman[1] && isRomanToken(roman[1])) {
    const value = roman[1].toLowerCase();
    return { value, label: value, text: canonicalSpace(roman[2]) };
  }

  return null;
}

function parseInitialsOptionLine(line: string): QuestionOption | null {
  const match = line.match(INITIALS_OPTION);
  if (!match) return null;
  const value = match[1]!;
  if (IGNORED_INITIALS.has(value)) return null;
  return { value, label: value, text: canonicalSpace(match[2]!) };
}

interface LetterToken {
  letter: string;
  letterIndex: number;
  textStart: number;
}

function findLetterTokens(text: string) {
  const tokens: LetterToken[] = [];
  // A single capital letter used as a standalone list marker: "A text", "A. text", "(A) text".
  const regex = /(?:^|[\s("“])\(?([A-J])\)?(?:[.)])?(?=\s)/g;
  let match: RegExpExecArray | null;
  while ((match = regex.exec(text)) !== null) {
    const letter = match[1]!;
    const letterIndex = match.index + match[0].indexOf(letter, match[0].startsWith("(") ? 1 : 0);
    tokens.push({ letter, letterIndex, textStart: match.index + match[0].length });
  }
  return tokens;
}

function buildConsecutiveRuns(tokens: LetterToken[], requireStartAtA = true) {
  const runs: LetterToken[][] = [];
  for (let i = 0; i < tokens.length; i += 1) {
    if (requireStartAtA && tokens[i]!.letter !== "A") continue;
    const startLetterIndex = OPTION_LETTERS.indexOf(tokens[i]!.letter);
    if (startLetterIndex < 0) continue;
    const run = [tokens[i]!];
    let cursor = i + 1;
    while (run.length < OPTION_LETTERS.length - startLetterIndex) {
      const expected = OPTION_LETTERS[startLetterIndex + run.length]!;
      let found = -1;
      for (let j = cursor; j < tokens.length; j += 1) {
        if (tokens[j]!.letter === expected) {
          found = j;
          break;
        }
      }
      if (found < 0) break;
      run.push(tokens[found]!);
      cursor = found + 1;
    }
    if (run.length >= 2) runs.push(run);
  }
  return runs;
}

/** Splits a line that holds several lettered options on one physical line. */
function splitInlineOptionRuns(line: string): string[] {
  const tokens = findLetterTokens(line);
  if (!tokens.length) return [line];
  const runs = buildConsecutiveRuns(tokens, false);
  if (!runs.length) return [line];
  const longest = runs.reduce((best, run) => (run.length > best.length ? run : best), runs[0]!);
  if (longest.length < 2) return [line];

  const first = longest[0]!;
  const segments: string[] = [];
  const prefix = line.slice(0, first.letterIndex).trim();
  if (prefix) segments.push(prefix);
  longest.forEach((token, index) => {
    const end = index + 1 < longest.length ? longest[index + 1]!.letterIndex : line.length;
    const chunk = line.slice(token.letterIndex, end).trim();
    if (chunk) segments.push(chunk);
  });
  return segments;
}

function parseBareSequentialOptionLines(lines: string[]) {
  const expanded = lines.flatMap((line) => splitInlineOptionRuns(line));

  for (let start = 0; start < expanded.length; start += 1) {
    const firstMatch = expanded[start]!.match(BARE_OPTION_LINE);
    if (!firstMatch || firstMatch[1] !== "A") continue;
    if (INSTRUCTION_LINE_HINT.test(expanded[start]!)) continue;

    const options: QuestionOption[] = [
      { value: "A", label: "A", text: canonicalSpace(firstMatch[2]) },
    ];
    let end = start + 1;

    while (end < expanded.length) {
      const nextLetter = OPTION_LETTERS[options.length]!;
      const line = expanded[end]!;
      const delimited = line.match(OPTION_DELIMITED);
      const bare = line.match(BARE_OPTION_LINE);
      const letter = delimited?.[1] ?? bare?.[1];
      const text = delimited?.[2] ?? bare?.[2];
      if (letter && text && letter.toUpperCase() === nextLetter && text.trim().length >= 1) {
        options.push({
          value: nextLetter,
          label: nextLetter,
          text: canonicalSpace(text),
        });
        end += 1;
        continue;
      }
      if (/^(?:NB\b|Choose\b|Select\b|Write\b|Match\b|Complete\b|List of\b|Questions?\s+\d)/i.test(line)) {
        break;
      }
      break;
    }

    if (options.length >= 2) {
      return {
        options,
        remaining: [...expanded.slice(0, start), ...expanded.slice(end)],
      };
    }
  }

  return null;
}

function parseInitialsOptions(lines: string[]) {
  const options: QuestionOption[] = [];
  const remaining: string[] = [];
  lines.forEach((line) => {
    const option = parseInitialsOptionLine(line);
    if (option && !options.some((item) => item.value === option.value)) {
      options.push(option);
      return;
    }
    remaining.push(line);
  });
  if (options.length >= 2) return { options, remaining };
  return null;
}

function parseOptionList(lines: string[]) {
  const options: QuestionOption[] = [];
  const remaining: string[] = [];
  let inOptions = false;

  lines.forEach((line) => {
    const option = parseOptionLine(line);
    if (option) {
      options.push(option);
      inOptions = true;
      return;
    }
    if (
      inOptions &&
      options.length > 0 &&
      !INSTRUCTION_LINE_HINT.test(line) &&
      !/^(?:NB\b|Choose\b|Select\b|Write\b|Match\b|Complete\b|List of\b)/i.test(line)
    ) {
      const prev = options[options.length - 1]!;
      prev.text = canonicalSpace(`${prev.text} ${line}`);
      return;
    }
    inOptions = false;
    remaining.push(line);
  });

  if (options.length >= 2) {
    return { options, remaining };
  }

  const bare = parseBareSequentialOptionLines(lines);
  if (bare) return bare;

  const initials = parseInitialsOptions(lines);
  if (initials) return initials;

  return { options: [], remaining: lines };
}

function extractBareSequentialInlineOptions(text: string) {
  const tokens = findLetterTokens(text);
  if (!tokens.length) return null;
  const runs = buildConsecutiveRuns(tokens)
    .filter((run) => run.length >= 2)
    .sort((a, b) => b.length - a.length);

  for (const run of runs) {
    const before = text.slice(0, run[0]!.letterIndex).trim();
    const options: QuestionOption[] = run.map((token, index) => {
      const end = index + 1 < run.length ? run[index + 1]!.letterIndex : text.length;
      return {
        value: token.letter,
        label: token.letter,
        text: canonicalSpace(text.slice(token.textStart, end)),
      };
    });

    const valid = options.every((opt) => opt.text.length >= 2 && opt.text.length <= 260);
    if (!valid) continue;

    const looksLikeStem = /(?:[:.?]|\b(?:that|is|are|because|below|following|answer|letter|option)s?)\s*$/i.test(
      before,
    );
    if (options.length >= 3 || (looksLikeStem && options.length >= 2)) {
      return { prompt: before, options };
    }
  }

  return null;
}

function extractDelimitedInlineOptions(text: string) {
  const first = text.search(/(?:^|\s)\(?[A-Z][.)]\s+/);
  if (first < 0) return null;
  const before = text.slice(0, first).trim();
  const optionText = text.slice(first);
  const matches = Array.from(
    optionText.matchAll(/(?:^|\s)\(?([A-Z])[.)]\s+(.+?)(?=\s+\(?[A-Z][.)]\s+|$)/g),
  );

  if (matches.length >= 2) {
    const options = matches.map((match) => ({
      value: match[1]!.toUpperCase(),
      label: match[1]!.toUpperCase(),
      text: canonicalSpace(match[2]!),
    }));
    const sequential = options.every(
      (option, index) => option.value === OPTION_LETTERS[index],
    );
    if (sequential && options.length >= 2) {
      return { prompt: before, options };
    }
  }

  return null;
}

function extractInlineOptions(text: string) {
  return extractDelimitedInlineOptions(text) ?? extractBareSequentialInlineOptions(text);
}

function detectQuestionType(instruction: string, prompt: string, options: QuestionOption[]): QuestionType {
  const text = `${instruction}\n${prompt}`;
  const upper = instruction.toUpperCase();

  const mentionsTfng =
    (/\bTRUE\b/.test(upper) && /\bFALSE\b/.test(upper) && /NOT\s*GIVEN/.test(upper)) ||
    /(?:^|\W)TRUE\s*[/,]\s*FALSE\b/i.test(instruction) ||
    /\bT\s*\/\s*F\s*\/\s*NG\b/i.test(instruction);
  if (mentionsTfng) return "true_false_not_given";

  const mentionsYnng =
    (/\bYES\b/.test(upper) && /\bNO\b/.test(upper) && /NOT\s*GIVEN/.test(upper)) ||
    /(?:^|\W)YES\s*[/,]\s*NO\b/i.test(instruction) ||
    /\bY\s*\/\s*N\s*\/\s*NG\b/i.test(instruction);
  if (mentionsYnng) return "yes_no_not_given";

  if (
    /(?:choose|which|select)\s+(?:two|three|four)\s+(?:letters?|answers?|options?|statements?|reasons?|causes?|factors?|features?|of\s+the\s+following)/i.test(
      text,
    ) ||
    /\bselect\s+(?:two|three|four)\b/i.test(text)
  ) {
    return "multiple_choice_multi";
  }
  if (/correct\s+ending|sentence\s+endings|match\s+each\s+sentence\s+ending/i.test(text)) {
    return "matching_sentence_endings";
  }
  if (/list of headings|match(?:ing)?\s+headings|choose\s+the\s+correct\s+heading|correct\s+heading/i.test(text)) {
    return "matching_headings";
  }
  if (/which\s+paragraph|which\s+section|matching\s+information|contains\s+the\s+following\s+information/i.test(text)) {
    return "matching_information";
  }
  if (/match\s+each|match\s+the|matching\s+features|which\s+person|which\s+feature|which\s+country|which\s+company/i.test(text)) {
    return "matching_features";
  }
  if (/complete\s+the\s+summary|summary\s+completion/i.test(text)) {
    return "summary_completion";
  }
  if (/complete\s+the\s+notes|notes\s+completion|complete\s+the\s+notes/i.test(text)) {
    return "notes_completion";
  }
  if (/complete\s+the\s+table|table\s+completion/i.test(text)) {
    return "table_completion";
  }
  if (/label\s+the\s+diagram|diagram\s+labelling|diagram\s+labeling/i.test(text)) {
    return "diagram_labelling";
  }
  if (/complete\s+(?:the\s+)?sentences?|complete\s+the\s+gaps?|complete\s+each\s+sentence|sentence\s+completion/i.test(text)) {
    return "sentence_completion";
  }
  if (/answer\s+the\s+questions|short\s+answer/i.test(text)) {
    return "short_answer";
  }
  if (/choose\s+(?:the\s+)?(?:correct\s+)?(?:letter|answer)|choose\s+one\s+letter|only\s+one\s+letter|A,\s*B,\s*C\s+or\s+D/i.test(text)) {
    return "multiple_choice";
  }

  if (options.length >= 2) {
    const roman = options.every((option) => /^[ivx]+$/.test(option.value));
    if (roman) return "matching_headings";
    const initials = options.every((option) => /^[A-Z]{2,3}$/.test(option.value));
    if (initials) return "matching_features";
    return "multiple_choice";
  }
  if (/^(?:TRUE|FALSE|NOT GIVEN|YES|NO)$/i.test(prompt)) {
    return prompt.toUpperCase().startsWith("Y") ? "yes_no_not_given" : "true_false_not_given";
  }
  if (COMPLETION_BLANK.test(prompt)) return "sentence_completion";
  return "short_answer";
}

function detectSelectCount(instruction: string) {
  if (/choose\s+two|which\s+two|select\s+two/i.test(instruction)) return 2;
  if (/choose\s+three|which\s+three|select\s+three/i.test(instruction)) return 3;
  if (/choose\s+four|which\s+four|select\s+four/i.test(instruction)) return 4;
  return 1;
}

function parseQuestionStart(
  line: string,
  options?: { allowSpaced?: boolean; expectedRange?: [number, number] },
) {
  const standard = line.match(NUMBER_START);
  if (standard) return { number: Number.parseInt(standard[1]!, 10), rest: standard[2]! };
  const paren = line.match(NUMBER_PAREN_START);
  if (paren) return { number: Number.parseInt(paren[1]!, 10), rest: paren[2]! };

  const spaced = line.match(NUMBER_SPACE_START);
  if (spaced) {
    const number = Number.parseInt(spaced[1]!, 10);
    const rest = spaced[2]!.trim();
    if (number >= 1 && number <= 200) {
      if (options?.expectedRange) {
        const [min, max] = options.expectedRange;
        if (number < min || number > max) return null;
      }
      const startsWithBlank = /^(?:_{2,}|\.{2,}|…|\[\[BLANK\]\])/.test(rest);
      if (startsWithBlank) {
        return { number, rest };
      }
      if (options?.allowSpaced !== false && !PROSE_NUMBER_UNITS.test(rest)) {
        return { number, rest };
      }
    }
  }
  return null;
}

const OPTIONISH_PREFIX =
  /^(?:[A-Z]{2,3}\s+[A-Z]|(?:list\s+of|name|names|people|features|options|paragraph|section|researchers|scientists|experts|headings?|statements?)\b)/i;

/** Moves a trailing "PJ Paul Jepson" style label onto its own line. */
function splitTrailingOptionLabel(segment: string): string[] {
  const match = segment.match(
    /^(.*\S)\s+([A-Z]{2,3})\s+([A-ZÀ-Ỹ][a-zà-ỹ'’.-]+(?:\s+[A-ZÀ-Ỹ][a-zà-ỹ'’.-]+)+)$/,
  );
  if (!match) return [segment];
  return [match[1]!.trim(), `${match[2]} ${match[3]}`];
}

/**
 * Splits lines that cram several question stems (or an option label plus a question) together.
 * Only splits when numbers form a plausible sequence inside the declared range, which keeps prose
 * numbers such as "40 per cent" or "in 1997" intact.
 */
function expandInlineQuestionLines(lines: string[], expectedRange?: [number, number]) {
  const regex = /(?:^|(?<=\s))(\d{1,3})\s*[.)]?\s+(?=[A-ZÀ-Ỹ(“"'[_])/g;
  const output: string[] = [];

  for (const line of lines) {
    const matches: Array<{ number: number; index: number }> = [];
    let match: RegExpExecArray | null;
    regex.lastIndex = 0;
    while ((match = regex.exec(line)) !== null) {
      const number = Number.parseInt(match[1]!, 10);
      if (number < 1 || number > 200) continue;
      if (expectedRange && (number < expectedRange[0] || number > expectedRange[1])) continue;
      matches.push({ number, index: match.index });
    }

    if (matches.length >= 2) {
      const first = matches[0]!;
      const prefix = line.slice(0, first.index).trim();
      const segments: string[] = prefix ? [prefix] : [];
      matches.forEach((item, index) => {
        const end = index + 1 < matches.length ? matches[index + 1]!.index : line.length;
        const segment = line.slice(item.index, end).trim();
        segments.push(...splitTrailingOptionLabel(segment));
      });
      output.push(...segments.filter(Boolean));
      continue;
    }

    if (matches.length === 1) {
      const only = matches[0]!;
      const prefix = line.slice(0, only.index).trim();
      const suffix = line.slice(only.index).trim();
      const shouldSplit =
        prefix.length > 0 &&
        prefix.length <= 70 &&
        !/[.!?]$/.test(prefix) &&
        (OPTIONISH_PREFIX.test(prefix) || /^[A-Z]{2,3}\b/.test(prefix));
      if (shouldSplit) {
        output.push(prefix, suffix);
        continue;
      }
    }

    output.push(line);
  }

  return output;
}

function reconcileBlockNumbers(blocks: ParsedBlock[], range?: [number, number]) {
  if (!range || !blocks.length) return blocks;
  const [start, end] = range;
  if (start > end) return blocks;
  const expectedCount = end - start + 1;
  const inRange = blocks.filter((block) => block.number >= start && block.number <= end);

  if (inRange.length === blocks.length) {
    return blocks;
  }

  // Some PDFs label questions 1, 2, 3… under "Questions 15–21". Renumber from the declared range.
  if (blocks.length === expectedCount) {
    return blocks.map((block, index) => ({ ...block, number: start + index }));
  }

  if (inRange.length) return inRange;

  if (blocks.length <= expectedCount) {
    return blocks.map((block, index) => ({ ...block, number: start + index }));
  }

  return inRange;
}

function buildBlocks(
  expanded: string[],
  hasPunctuated: boolean,
  expectedRange?: [number, number],
) {
  const blocks: ParsedBlock[] = [];
  let current: ParsedBlock | null = null;

  expanded.forEach((line) => {
    const start = parseQuestionStart(line, {
      allowSpaced: !hasPunctuated,
      expectedRange,
    });
    if (start) {
      if (current) blocks.push(current);
      current = { number: start.number, lines: start.rest ? [start.rest] : [] };
      return;
    }
    if (current) current.lines.push(line);
  });

  if (current) blocks.push(current);
  return reconcileBlockNumbers(blocks, expectedRange);
}

interface InlineBlankMarker {
  number: number;
  start: number;
  end: number;
}

function findInlineBlankMarkers(
  text: string,
  expectedRange?: [number, number],
  allowBareFallback = false,
): InlineBlankMarker[] {
  const byNumber = new Map<number, InlineBlankMarker>();

  const register = (num: number, start: number, end: number) => {
    if (num < 1 || num > 200) return;
    if (expectedRange && (num < expectedRange[0] || num > expectedRange[1])) return;
    const existing = byNumber.get(num);
    if (!existing || start < existing.start) {
      byNumber.set(num, { number: num, start, end });
    }
  };

  // Format 1: 7 ______, (7) ______, 7. ______, 7 ......, 7 …
  const numThenBlank = /(?:^|(?<=[\s([{"'“‘]))\(?(\d{1,3})\)?\s*[.)]?\s*(?:_{2,}|\.{2,}|…+|\[\s*\]|\[\[BLANK\]\])/g;
  let match: RegExpExecArray | null;
  while ((match = numThenBlank.exec(text)) !== null) {
    register(Number.parseInt(match[1]!, 10), match.index, match.index + match[0].length);
  }

  // Format 2: ______ (7), ...... (7)
  const blankThenNum = /(?:_{2,}|\.{2,}|…+)\s*\((\d{1,3})\)/g;
  while ((match = blankThenNum.exec(text)) !== null) {
    register(Number.parseInt(match[1]!, 10), match.index, match.index + match[0].length);
  }

  // Format 3: (7) or [7] when expectedRange confirms it's a question gap
  if (expectedRange) {
    const bracketNum = /(?:^|(?<=[\s"“‘]))[\[(]\s*(\d{1,3})\s*[\])](?=\s|$|[.,;:!?])/g;
    while ((match = bracketNum.exec(text)) !== null) {
      register(Number.parseInt(match[1]!, 10), match.index, match.index + match[0].length);
    }

    // Format 4: PDF vector-drawn blank lines leave bare numbers in sequence inside [min, max]
    const [min, max] = expectedRange;
    const expectedCount = max - min + 1;
    if (allowBareFallback && expectedCount > 1 && expectedCount <= 20 && byNumber.size < expectedCount) {
      const sortedKnown = Array.from(byNumber.values()).sort((a, b) => a.start - b.start);
      let cursor = 0;

      for (let num = min; num <= max; num += 1) {
        const known = byNumber.get(num);
        if (known) {
          cursor = Math.max(cursor, known.end);
          continue;
        }
        const nextKnown = sortedKnown.find((item) => item.number > num);
        const upperBound = nextKnown ? nextKnown.start : text.length;
        if (cursor >= upperBound) continue;

        const slice = text.slice(cursor, upperBound);
        const bareRegex = new RegExp(`(?<![\\d.,\\-–—])\\b(${num})\\b(?![\\d%]|[.,]\\d|[-–—]\\d)`, "g");
        const bareMatch = bareRegex.exec(slice);
        if (bareMatch) {
          const absStart = cursor + bareMatch.index;
          const absEnd = absStart + bareMatch[0].length;
          register(num, absStart, absEnd);
          cursor = absEnd;
        }
      }
    }
  }

  return Array.from(byNumber.values()).sort((a, b) => a.start - b.start);
}

function formatSentenceContextForMarker(
  text: string,
  markers: InlineBlankMarker[],
  target: InlineBlankMarker,
): string {
  // Find sentence/note boundaries around target
  let start = 0;
  for (let i = target.start - 1; i >= 0; i -= 1) {
    const ch = text[i];
    if (ch === "\n" || ch === "•" || ch === "▪") {
      start = i + 1;
      break;
    }
    if ((ch === "." || ch === "!" || ch === "?") && /\s/.test(text[i + 1] ?? " ")) {
      // Avoid splitting abbreviations like "e.g." or numbers like "10."
      const beforeDot = text.slice(Math.max(0, i - 3), i);
      if (!/\b(?:e\.g|i\.e|Dr|Mr|Ms|St|\d+)$/i.test(beforeDot)) {
        start = i + 1;
        break;
      }
    }
  }

  let end = text.length;
  for (let i = target.end; i < text.length; i += 1) {
    const ch = text[i];
    if (ch === "\n" || ch === "•" || ch === "▪") {
      end = i;
      break;
    }
    if ((ch === "." || ch === "!" || ch === "?") && (i + 1 >= text.length || /\s/.test(text[i + 1]!))) {
      end = i + 1;
      break;
    }
  }

  const sliceMarkers = markers.filter((m) => m.start >= start && m.end <= end);
  let rebuilt = "";
  let pos = start;
  for (const m of sliceMarkers) {
    rebuilt += text.slice(pos, m.start);
    rebuilt += m.number === target.number ? "[[BLANK]]" : `(${m.number}) —`;
    pos = m.end;
  }
  rebuilt += text.slice(pos, end);

  return canonicalSpace(rebuilt.replace(/^[-–—:;\s•▪]+/, ""));
}

function extractInlineCompletionBlocks(
  lines: string[],
  expectedRange?: [number, number],
  allowBareFallback = false,
): ParsedBlock[] {
  // Keep bullet breaks as \n while joining wrapped prose lines with spaces.
  const joinedParts: string[] = [];
  lines.forEach((line, index) => {
    const isBullet = /^[•▪◦\-*]\s+/.test(line);
    if (index === 0) {
      joinedParts.push(line);
      return;
    }
    const prev = lines[index - 1]!;
    const prevEndedSentence = /[.!?:]$/.test(prev);
    joinedParts.push(isBullet || prevEndedSentence ? `\n${line}` : ` ${line}`);
  });

  const normalized = joinedParts.join("").replace(/[ \t]+/g, " ").trim();
  const markers = findInlineBlankMarkers(normalized, expectedRange, allowBareFallback);
  if (!markers.length) return [];

  return markers.map((marker) => ({
    number: marker.number,
    lines: [formatSentenceContextForMarker(normalized, markers, marker)],
  }));
}

function lineHasInlineBlank(line: string, expectedRange?: [number, number]) {
  return findInlineBlankMarkers(line, expectedRange, false).length > 0;
}

function inferPlaceholder(type: QuestionType, instruction: string) {
  if (
    ![
      "sentence_completion",
      "summary_completion",
      "notes_completion",
      "table_completion",
      "diagram_labelling",
      "short_answer",
    ].includes(type)
  ) {
    return undefined;
  }
  const match = instruction.match(/NO MORE THAN\s+([A-Z]+(?:\s+AND\/OR\s+[A-Z]+)?)\s+(WORDS?|NUMBERS?)/i);
  if (match) return `NO MORE THAN ${match[1]} ${match[2]}`.toUpperCase();
  if (/ONE WORD AND\/OR A NUMBER/i.test(instruction)) return "ONE WORD AND/OR A NUMBER";
  if (/ONE WORD ONLY/i.test(instruction)) return "ONE WORD ONLY";
  if (/TWO WORDS/i.test(instruction)) return "NO MORE THAN TWO WORDS";
  if (type === "short_answer") return "Short answer";
  return "Fill in the blank";
}

function normalizePrompt(lines: string[], number: number) {
  let prompt = canonicalSpace(lines.join(" "));
  prompt = stripQuestionNumber(prompt);
  prompt = prompt.replace(/\s+Answer\s*[:：].*$/i, "").trim();
  prompt = prompt.replace(/^[-–—:;\s]+/, "").replace(/[-–—:;\s]+$/, "");
  prompt = prompt.replace(/^(?:\[\[BLANK\]\]\s*)+/, "").trim();
  return prompt || `Question ${number}`;
}

function formatRangeList(numbers: number[]) {
  return numbers.length <= 6
    ? numbers.join(", ")
    : `${numbers.slice(0, 6).join(", ")}…`;
}

function collectSharedOptions(lines: string[]) {
  const shared: QuestionOption[] = [];
  const remaining: string[] = [];
  const sharedLines = new Set<string>();

  lines.forEach((line) => {
    const option = parseInitialsOptionLine(line);
    if (option && !shared.some((item) => item.value === option.value)) {
      shared.push(option);
      sharedLines.add(line);
      return;
    }
    remaining.push(line);
  });

  if (shared.length < 2) return { options: [] as QuestionOption[], remaining: lines, sharedLines: new Set<string>() };
  return { options: shared, remaining, sharedLines };
}

function parseChunk(
  chunk: Chunk,
  passageNumber: number,
  groupIndex: number,
): { group: QuestionGroup; warnings: string[] } | null {
  const expectedRange: [number, number] | undefined =
    chunk.rangeStart !== undefined && chunk.rangeEnd !== undefined
      ? [chunk.rangeStart, chunk.rangeEnd]
      : undefined;

  // Split "28. Moon phases ... 29. ..." packing before looking for option lists, so a
  // line like "TB Tony Brown 29. Expectations ..." becomes two clean lines.
  const preExpanded = expandInlineQuestionLines(chunk.lines, expectedRange);
  const shared = collectSharedOptions(preExpanded);
  const expandedLines = shared.remaining.length ? shared.remaining : preExpanded;
  if (!expandedLines.length) return null;

  const hasPunctuated = expandedLines.some(
    (line) => NUMBER_START.test(line) || NUMBER_PAREN_START.test(line),
  );

  let firstQuestionIndex = expandedLines.findIndex((line) =>
    Boolean(parseQuestionStart(line, { allowSpaced: !hasPunctuated, expectedRange })),
  );

  // Fallback for vector-line blanks where the blanks were drawn as lines and only bare
  // expected numbers remain in the text.
  if (firstQuestionIndex < 0 && expectedRange) {
    firstQuestionIndex = expandedLines.findIndex((line, idx) => {
      const numberedItem = /\b\d{1,3}\s*[.)]\s+[A-ZÀ-Ỹ]/.test(line);
      if (!numberedItem && INSTRUCTION_LINE_HINT.test(line)) return false;
      const tail = expandedLines.slice(idx).join(" ");
      return findInlineBlankMarkers(tail, expectedRange, true).length > 0;
    });
  }

  const hasQuestionStart = firstQuestionIndex >= 0;
  if (!hasQuestionStart && !expectedRange) return null;
  // No numbered lines but a declared range: keep every line as preamble so the
  // instruction (and its options) can be used to rebuild the questions below.
  if (!hasQuestionStart) firstQuestionIndex = expandedLines.length;

  // If the first inline blank appeared mid-paragraph on a subsequent line (or skipped earlier expected numbers),
  // pull leading non-instruction prose lines after the last instruction line into questionLines.
  const firstStart = hasQuestionStart
    ? parseQuestionStart(expandedLines[firstQuestionIndex]!, {
        allowSpaced: !hasPunctuated,
        expectedRange,
      })
    : null;
  const skippedEarlierExpected =
    Boolean(expectedRange && firstStart && firstStart.number > expectedRange[0]);
  if (
    hasQuestionStart &&
    (!firstStart ||
      skippedEarlierExpected ||
      lineHasInlineBlank(expandedLines[firstQuestionIndex]!, expectedRange))
  ) {
    let lastInstructionIdx = -1;
    for (let i = 0; i < firstQuestionIndex; i += 1) {
      if (INSTRUCTION_LINE_HINT.test(expandedLines[i]!)) {
        lastInstructionIdx = i;
      }
    }
    if (lastInstructionIdx >= 0 && lastInstructionIdx + 1 < firstQuestionIndex) {
      const candidateLead = expandedLines.slice(lastInstructionIdx + 1, firstQuestionIndex);
      const hasOptions = parseOptionList(candidateLead).options.length >= 2;
      if (!hasOptions) {
        firstQuestionIndex = lastInstructionIdx + 1;
      }
    }
  }

  const preamble = expandedLines.slice(0, firstQuestionIndex);
  const optionList = parseOptionList(preamble);
  let instruction = optionList.remaining.join(" ").trim();
  let groupOptions = optionList.options;

  if (groupOptions.length === 0 && instruction) {
    const inlinePreamble = extractInlineOptions(instruction);
    if (inlinePreamble) {
      instruction = inlinePreamble.prompt;
      groupOptions = inlinePreamble.options;
    }
  }

  if (shared.options.length) {
    groupOptions = groupOptions.length ? groupOptions : shared.options;
  }

  let blocks = buildBlocks(expandedLines.slice(firstQuestionIndex), hasPunctuated, expectedRange);
  const questionLines = expandedLines.slice(firstQuestionIndex);

  const expectedCount = expectedRange ? expectedRange[1] - expectedRange[0] + 1 : 0;
  const allowBareFallback = expectedCount > 1 && blocks.length < expectedCount;
  const completionInstruction =
    /complete|summary|no more than|one word|two words|fill in|notes|table/i.test(instruction);
  const shouldTryInlineCompletion =
    blocks.length === 0 ||
    allowBareFallback ||
    (completionInstruction && questionLines.some((line) => lineHasInlineBlank(line, expectedRange))) ||
    questionLines.some((line) => findInlineBlankMarkers(line, expectedRange, false).length >= 2);

  if (shouldTryInlineCompletion) {
    const inlineBlocks = extractInlineCompletionBlocks(
      questionLines,
      expectedRange,
      allowBareFallback,
    ).filter((block) => {
      if (chunk.rangeStart !== undefined && block.number < chunk.rangeStart) return false;
      if (chunk.rangeEnd !== undefined && block.number > chunk.rangeEnd) return false;
      return true;
    });
    // Inline completion keeps the blank context ([[BLANK]]) that line-based blocks lose,
    // so prefer it whenever it covers at least as many questions.
    const inlineCarriesContext = inlineBlocks.some((block) =>
      block.lines.some((line) => line.includes("[[BLANK]]")),
    );
    if (
      inlineBlocks.length > blocks.length ||
      (inlineCarriesContext &&
        completionInstruction &&
        inlineBlocks.length >= blocks.length)
    ) {
      blocks = inlineBlocks;
    }
  }

  let synthesized = false;
  if (!blocks.length) {
    // "Choose TWO letters" and diagram-label groups list a number range but no numbered
    // lines, so rebuild one question per declared number from the group instruction.
    if (!expectedRange) return null;
    const fallbackPrompt = instruction.trim() || "Answer the question.";
    blocks = [];
    for (let number = expectedRange[0]; number <= expectedRange[1]; number += 1) {
      blocks.push({ number, lines: [fallbackPrompt] });
    }
    synthesized = true;
  }

  const firstBlock = blocks[0]!;
  const firstPrompt = normalizePrompt(firstBlock.lines, firstBlock.number);
  const groupType = detectQuestionType(instruction, firstPrompt, groupOptions);

  // Matching/sentence-ending tasks often print their shared option list (A-H) after the
  // last question instead of before the first one. Hoist it to the group in that case.
  if (
    groupOptions.length === 0 &&
    (groupType === "matching_sentence_endings" ||
      groupType === "matching_headings" ||
      groupType === "matching_features")
  ) {
    const lastBlock = blocks[blocks.length - 1]!;
    const trailingOptions = parseOptionList(lastBlock.lines);
    if (trailingOptions.options.length >= 2) {
      groupOptions = trailingOptions.options;
      lastBlock.lines = trailingOptions.remaining;
    }
  }

  const groupId = `p${passageNumber}-g${groupIndex}`;
  const selectCount = detectSelectCount(instruction);
  const placeholder = inferPlaceholder(groupType, instruction);
  const questions: Question[] = [];
  const warnings: string[] = [];

  blocks.forEach((block, index) => {
    const blockOptionList = parseOptionList(block.lines);
    const promptLines = blockOptionList.remaining;
    let options = blockOptionList.options;
    let prompt = normalizePrompt(promptLines, block.number);
    let type = groupType;

    // Synthesized groups come from a single instruction ("Choose TWO letters"), where each
    // declared number is its own single-answer question rather than one multi-select item.
    if (synthesized && type === "multiple_choice_multi") type = "multiple_choice";

    const inline = extractInlineOptions(prompt);
    if (inline && options.length === 0) {
      prompt = inline.prompt;
      options = inline.options;
    }

    if (options.length >= 2) {
      const roman = options.every((option) => /^[ivx]+$/.test(option.value));
      if (roman) {
        type = groupType === "matching_information" ? "matching_information" : "matching_headings";
      } else if (
        groupType === "short_answer" ||
        groupType === "sentence_completion" ||
        groupType === "summary_completion"
      ) {
        type = "multiple_choice";
      }
    }

    if (type === "matching_headings" && options.length === 0 && groupOptions.length) {
      options = groupOptions;
    }
    if (
      ["matching_features", "matching_information", "matching_sentence_endings"].includes(type) &&
      options.length === 0 &&
      groupOptions.length
    ) {
      options = groupOptions;
    }
    if (
      (type === "multiple_choice" || type === "multiple_choice_multi") &&
      options.length === 0 &&
      groupOptions.length
    ) {
      options = groupOptions;
    }
    if (type === "true_false_not_given") options = FIXED_TFNG;
    if (type === "yes_no_not_given") options = FIXED_YNNG;

    if ((type === "multiple_choice" || type === "multiple_choice_multi") && options.length < 2) {
      type = "short_answer";
    }

    const answerMode: AnswerMode =
      type === "multiple_choice_multi" || (!synthesized && options.length > 0 && selectCount > 1)
        ? "all"
        : "single";

    questions.push({
      id: `p${passageNumber}-q${block.number}-${index}`,
      number: block.number,
      type,
      prompt,
      options,
      placeholder: inferPlaceholder(type, instruction) ?? placeholder,
      selectCount: type === "multiple_choice_multi" ? Math.max(2, selectCount) : undefined,
      answerMode,
      groupId,
    });
  });

  if (!questions.length) return null;

  const rangeStart = chunk.rangeStart ?? questions[0]!.number;
  const rangeEnd = chunk.rangeEnd ?? questions[questions.length - 1]!.number;

  if (chunk.rangeEnd !== undefined && chunk.rangeStart !== undefined) {
    const detected = new Set(questions.map((question) => question.number));
    const missing: number[] = [];
    for (let number = chunk.rangeStart; number <= chunk.rangeEnd; number += 1) {
      if (!detected.has(number)) missing.push(number);
    }
    if (missing.length) {
      warnings.push(
        `Questions ${rangeStart}–${rangeEnd}: ${missing.length} question${
          missing.length === 1 ? "" : "s"
        } could not be detected (${formatRangeList(missing)}).`,
      );
    }
  }

  const group: QuestionGroup = {
    id: groupId,
    type: groupType,
    instructions: instruction,
    rangeStart,
    rangeEnd,
    options: groupOptions,
    questions,
  };

  return { group, warnings };
}

export function detectQuestions(text: string, passageNumber: number): QuestionDetection {
  const chunks = splitChunks(text);
  const groups: QuestionGroup[] = [];
  const warnings: string[] = [];

  chunks.forEach((chunk, index) => {
    const parsed = parseChunk(chunk, passageNumber, index + 1);
    if (!parsed) return;
    warnings.push(...parsed.warnings);
    groups.push(parsed.group);
  });

  if (!groups.length) {
    warnings.push(`No questions were detected for Passage ${passageNumber}.`);
  }

  const seen = new Set<number>();
  groups.flatMap((group) => group.questions).forEach((question) => {
    if (seen.has(question.number)) {
      warnings.push(`Duplicate question number ${question.number} detected. Check the source file.`);
    }
    seen.add(question.number);
  });

  return { groups, warnings };
}

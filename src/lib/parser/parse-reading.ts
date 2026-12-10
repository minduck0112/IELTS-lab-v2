import type { ParsedTest, Passage, Question, QuestionGroup } from "@/lib/types";
import { countWords, uid } from "@/lib/utils";
import type { ExtractedDocument } from "./docx";
import { applyAnswerKey, parseAnswerKey, splitAnswerKey } from "./answer-key";
import { compactLines, formatPassageHtml } from "./normalize";
import { detectPassages, parsePassageHeading } from "./passage-detector";
import { detectQuestions } from "./question-detector";

export interface ParseReadingOptions extends ExtractedDocument {
  fileName: string;
}

function collectQuestions(groups: QuestionGroup[]) {
  return groups.flatMap((group) => group.questions);
}

export function parseReadingDocument(options: ParseReadingOptions): ParsedTest {
  const text = stripPreviewVersionTail(options.text);
  const blocks = splitRepeatedPassageBlocks(text);
  if (blocks.length <= 1) return parseReadingBlock({ ...options, text });

  const parsed: ParsedTest[] = [];
  let firstError: unknown;
  for (const block of blocks) {
    try {
      parsed.push(parseReadingBlock({ ...options, text: block }));
    } catch (error) {
      firstError ??= error;
    }
  }

  if (!parsed.length) throw firstError;
  if (parsed.length === 1) return parsed[0]!;
  return { ...mergeParsedTests(parsed), fileName: options.fileName };
}

/**
 * These compilations append " - Preview version" cheat-sheets that hold answers and
 * Vietnamese notes but no real question text. Drop that tail so it cannot leak into the
 * last passage's answer key.
 */
function stripPreviewVersionTail(text: string) {
  const lines = text.split("\n");
  const index = lines.findIndex((line) =>
    /^\s*(?:IELTS\s+)?(?:READING\s+)?PASSAGE\s+\d+\s*[-–—]\s*Preview\s+version/i.test(line),
  );
  return index < 0 ? text : lines.slice(0, index).join("\n");
}

/**
 * Files sometimes bundle several complete tests that reuse the same passage number.
 * Splitting at each heading keeps every copy instead of deduplicating them by number.
 */
function splitRepeatedPassageBlocks(text: string): string[] {
  const lines = compactLines(text);
  const headings: Array<{ index: number; number: number }> = [];

  lines.forEach((line, index) => {
    const heading = parsePassageHeading(line);
    if (heading) headings.push({ index, number: heading.number });
  });

  const hasRepeatedNumber =
    headings.length > 1 &&
    new Set(headings.map((heading) => heading.number)).size < headings.length;
  if (!hasRepeatedNumber) return [text];

  return headings.map((heading, index) => {
    const start = index === 0 ? 0 : heading.index;
    const end = headings[index + 1]?.index ?? lines.length;
    return lines.slice(start, end).join("\n");
  });
}

function parseReadingBlock(options: ParseReadingOptions): ParsedTest {
  const { text, fileName, fileType } = options;
  const warnings = new Set<string>();

  if (options.warning) warnings.add(options.warning);

  const answerKeyParts = splitAnswerKey(text);
  const passageDetection = detectPassages(answerKeyParts.bodyText);
  passageDetection.warnings.forEach((warning) => warnings.add(warning));

  const answerKey = parseAnswerKey(answerKeyParts.keyText);
  if (answerKeyParts.found && !answerKey.found) {
    warnings.add("An answer key section was found, but no answers could be parsed.");
  }

  const passages: Passage[] = passageDetection.passages.map((draft) => {
    const questionDetection = detectQuestions(draft.questionText, draft.number);
    questionDetection.warnings.forEach((warning) => warnings.add(warning));

    return {
      id: `passage-${draft.number}`,
      number: draft.number,
      title: draft.title,
      html: formatPassageHtml(draft.title, draft.bodyText),
      text: draft.bodyText,
      wordCount: countWords(draft.bodyText),
      groups: questionDetection.groups,
    };
  });

  const allQuestions = passages.flatMap((passage) => collectQuestions(passage.groups));

  if (!allQuestions.length) {
    throw new Error(
      "No questions could be detected. Make sure questions are numbered (1., 2., ...) with clear Passage headings.",
    );
  }

  const answerResult = applyAnswerKey(allQuestions, answerKey.entries, answerKey.positional);

  if (answerResult.found && !answerResult.complete) {
    const missing = answerResult.missing;
    const listed = missing.length <= 8 ? missing.join(", ") : `${missing.slice(0, 8).join(", ")}…`;
    warnings.add(
      `Found answers for ${allQuestions.length - missing.length}/${allQuestions.length} questions. Missing answer${
        missing.length === 1 ? "" : "s"
      } for question${missing.length === 1 ? "" : "s"} ${listed}. The test will switch to self-grading mode for those.`,
    );
  }

  if (!answerResult.found) {
    warnings.add("No answer key was found in this file. After submitting, you can self-grade each question.");
  }

  const emptyPassages = passages.filter((passage) => collectQuestions(passage.groups).length === 0);
  emptyPassages.forEach((passage) => {
    warnings.add(`Passage ${passage.number} has no detected questions and was skipped.`);
  });

  const usablePassages = passages.filter((passage) => collectQuestions(passage.groups).length > 0);
  if (!usablePassages.length) {
    throw new Error("No passage contains valid questions.");
  }

  const totalQuestions = usablePassages.flatMap((passage) => collectQuestions(passage.groups)).length;

  return {
    id: uid("test"),
    fileName,
    fileType,
    passages: usablePassages,
    totalQuestions,
    answerKeyFound: answerResult.found,
    completeAnswerKey: answerResult.complete,
    warnings: Array.from(warnings),
    parsedAt: Date.now(),
  };
}

export function getTestQuestions(test: ParsedTest, selectedPassageIds: string[]): Question[] {
  const selected = new Set(selectedPassageIds);
  return test.passages
    .filter((passage) => selected.has(passage.id))
    .flatMap((passage) => collectQuestions(passage.groups))
    .sort((a, b) => a.number - b.number);
}

export function getPassageQuestions(passage: Passage): Question[] {
  return collectQuestions(passage.groups).sort((a, b) => a.number - b.number);
}

function stripExtension(fileName: string) {
  return fileName.replace(/\.[^.]+$/, "").trim() || fileName;
}

function isGenericPassageTitle(title: string) {
  return !title.trim() || /^(?:reading\s+)?passage\s+\d+$/i.test(title.trim());
}

export function mergeParsedTests(
  tests: ParsedTest[],
  options: { renumberSingle?: boolean } = {},
): ParsedTest {
  if (tests.length === 0) {
    throw new Error("At least 1 test is required to merge.");
  }
  if (tests.length === 1 && !options.renumberSingle) {
    return tests[0]!;
  }

  let passageCounter = 0;
  let nextQuestionNumber = 1;
  const mergedPassages: Passage[] = [];
  const mergedWarnings = new Set<string>();

  tests.forEach((sourceTest) => {
    sourceTest.warnings.forEach((warning) => {
      mergedWarnings.add(`[${sourceTest.fileName}] ${warning}`);
    });

    sourceTest.passages.forEach((passage) => {
      passageCounter += 1;
      const newPassageId = `passage-${passageCounter}`;

      const newGroups: QuestionGroup[] = passage.groups.map((group, groupIndex) => {
        const newGroupId = `${newPassageId}-group-${groupIndex + 1}`;
        const orderedQuestions = [...group.questions].sort((a, b) => a.number - b.number);
        const newQuestions: Question[] = orderedQuestions.map((question) => {
          const assignedNumber = nextQuestionNumber;
          nextQuestionNumber += 1;
          return {
            ...question,
            id: `${newPassageId}-q-${assignedNumber}`,
            number: assignedNumber,
            groupId: newGroupId,
            options: question.options.map((opt) => ({ ...opt })),
            answer: question.answer ? [...question.answer] : undefined,
          };
        });

        const rangeStart = newQuestions[0]?.number ?? group.rangeStart;
        const rangeEnd = newQuestions[newQuestions.length - 1]?.number ?? group.rangeEnd;

        return {
          ...group,
          id: newGroupId,
          rangeStart,
          rangeEnd,
          options: group.options.map((opt) => ({ ...opt })),
          questions: newQuestions,
        };
      });

      const resolvedTitle = isGenericPassageTitle(passage.title)
        ? stripExtension(sourceTest.fileName)
        : passage.title;

      mergedPassages.push({
        ...passage,
        id: newPassageId,
        number: passageCounter,
        title: resolvedTitle,
        groups: newGroups,
      });
    });
  });

  if (mergedPassages.length > 3) {
    mergedWarnings.add(
      `Merged test contains ${mergedPassages.length} passages. You can select which passages to practice before starting.`,
    );
  }

  const totalQuestions = mergedPassages.flatMap((passage) => collectQuestions(passage.groups)).length;
  const firstBase = stripExtension(tests[0]!.fileName);
  const mergedFileName =
    tests.length === 1
      ? firstBase
      : tests.length === 2
        ? `${firstBase} + ${stripExtension(tests[1]!.fileName)}`
        : `Merged ${tests.length} tests (${firstBase} + ${tests.length - 1} more)`;

  return {
    id: uid("test"),
    fileName: mergedFileName,
    fileType: tests[0]!.fileType,
    passages: mergedPassages,
    totalQuestions,
    answerKeyFound: tests.some((test) => test.answerKeyFound),
    completeAnswerKey: tests.every((test) => test.completeAnswerKey),
    warnings: Array.from(mergedWarnings),
    parsedAt: Date.now(),
  };
}

export interface PassageSelection {
  test: ParsedTest;
  passageId: string;
}

/**
 * Builds one practice test from hand-picked passages, in the order given. The passages may
 * come from different uploaded files. Questions are always renumbered from 1 so a single
 * passage taken from the middle of a file still starts at Question 1.
 */
export function composeTestFromPassages(selections: PassageSelection[]): ParsedTest {
  if (selections.length === 0) {
    throw new Error("Select at least 1 passage.");
  }

  const pieces: ParsedTest[] = selections.map(({ test, passageId }) => {
    const passage = test.passages.find((item) => item.id === passageId);
    if (!passage) {
      throw new Error(`Passage ${passageId} was not found in ${test.fileName}.`);
    }
    const questions = getPassageQuestions(passage);
    const keyed = questions.filter((question) => question.answer?.length).length;
    return {
      ...test,
      id: uid("piece"),
      passages: [passage],
      totalQuestions: questions.length,
      answerKeyFound: keyed > 0,
      completeAnswerKey: questions.length > 0 && keyed === questions.length,
    };
  });

  const merged = mergeParsedTests(pieces, { renumberSingle: true });

  const bases = Array.from(new Set(selections.map(({ test }) => stripExtension(test.fileName))));
  const fileName =
    bases.length === 1
      ? bases[0]!
      : bases.length === 2
        ? `${bases[0]} + ${bases[1]}`
        : `${bases[0]} + ${bases.length - 1} more`;

  return { ...merged, fileName };
}

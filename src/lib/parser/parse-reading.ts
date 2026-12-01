import type { ParsedTest, Passage, Question, QuestionGroup } from "@/lib/types";
import { countWords, uid } from "@/lib/utils";
import type { ExtractedDocument } from "./docx";
import { applyAnswerKey, parseAnswerKey, splitAnswerKey } from "./answer-key";
import { formatPassageHtml } from "./normalize";
import { detectPassages } from "./passage-detector";
import { detectQuestions } from "./question-detector";

export interface ParseReadingOptions extends ExtractedDocument {
  fileName: string;
}

function collectQuestions(groups: QuestionGroup[]) {
  return groups.flatMap((group) => group.questions);
}

export function parseReadingDocument(options: ParseReadingOptions): ParsedTest {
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

  const answerResult = applyAnswerKey(allQuestions, answerKey.entries);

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

export function mergeParsedTests(tests: ParsedTest[]): ParsedTest {
  if (tests.length === 0) {
    throw new Error("At least 1 test is required to merge.");
  }
  if (tests.length === 1) {
    return tests[0]!;
  }

  let passageCounter = 0;
  let maxQuestionNumber = 0;
  const mergedPassages: Passage[] = [];
  const mergedWarnings = new Set<string>();

  tests.forEach((sourceTest) => {
    const sourceNumbers = sourceTest.passages
      .flatMap((passage) => collectQuestions(passage.groups))
      .map((question) => question.number);
    const minSourceNumber = sourceNumbers.length ? Math.min(...sourceNumbers) : 1;
    const needsRenumber = minSourceNumber <= maxQuestionNumber;
    let nextQuestionNumber = maxQuestionNumber + 1;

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
          const assignedNumber = needsRenumber ? nextQuestionNumber : question.number;
          if (needsRenumber) {
            nextQuestionNumber += 1;
          }
          maxQuestionNumber = Math.max(maxQuestionNumber, assignedNumber);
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
  const secondBase = stripExtension(tests[1]!.fileName);
  const mergedFileName =
    tests.length === 2
      ? `${firstBase} + ${secondBase}`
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

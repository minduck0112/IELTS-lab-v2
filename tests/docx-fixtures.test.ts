import { readFile } from "node:fs/promises";
import { describe, expect, it } from "vitest";
import { extractDocxNumberedText } from "@/lib/parser/docx-numbering";
import { normalizeDocumentText } from "@/lib/parser/normalize";
import { parseReadingDocument } from "@/lib/parser/parse-reading";
import type { ParsedTest, Question } from "@/lib/types";

const FIXTURES = {
  "passage1.docx": { passages: 21, questions: 273, explanations: 273 },
  "passage2.docx": { passages: 14, questions: 182, explanations: 180 },
  "passage3.docx": { passages: 26, questions: 363, explanations: 360 },
} as const;

async function parseFixture(name: string): Promise<ParsedTest> {
  const buffer = await readFile(`tests/fixtures/${name}`);
  const arrayBuffer = buffer.buffer.slice(buffer.byteOffset, buffer.byteOffset + buffer.byteLength);
  const text = normalizeDocumentText(await extractDocxNumberedText(arrayBuffer));
  return parseReadingDocument({ text, html: "", fileType: "docx", fileName: name });
}

function allQuestions(test: ParsedTest): Question[] {
  return test.passages.flatMap((passage) => passage.groups.flatMap((group) => group.questions));
}

const parsed = new Map<string, ParsedTest>();
for (const name of Object.keys(FIXTURES)) {
  parsed.set(name, await parseFixture(name));
}

describe.each(Object.entries(FIXTURES))("%s", (name, expected) => {
  const test = parsed.get(name)!;
  const questions = allQuestions(test);

  it("recovers every passage, question, answer and explanation", () => {
    expect(test.passages).toHaveLength(expected.passages);
    expect(questions).toHaveLength(expected.questions);
    expect(questions.map((question) => question.number)).toEqual(
      Array.from({ length: expected.questions }, (_, index) => index + 1),
    );
    expect(questions.every((question) => question.answer?.length)).toBe(true);
    expect(questions.filter((question) => question.officialExplanation)).toHaveLength(
      expected.explanations,
    );
    expect(questions.every((question) => question.prompt.trim().length > 0)).toBe(true);
    expect(test.answerKeyFound).toBe(true);
    expect(test.completeAnswerKey).toBe(true);
  });

  it("keeps appended preview cheat-sheets out of the passages", () => {
    expect(test.passages.some((passage) => /preview\s+version/i.test(passage.title))).toBe(false);
  });
});

describe("tricky source formats", () => {
  it("recovers diagram labels and multi-letter questions from the answer key", () => {
    const answers = allQuestions(parsed.get("passage2.docx")!).flatMap(
      (question) => question.answer ?? [],
    );
    expect(answers).toEqual(expect.arrayContaining(["chain", "gear", "motor", "waxed"]));
  });

  it("maps range answer-key lines and a restarted key by position", () => {
    const p3Answers = allQuestions(parsed.get("passage3.docx")!).flatMap(
      (question) => question.answer ?? [],
    );
    expect(p3Answers).toContain("412");
  });

  it("treats an OCR pipe as the letter I", () => {
    const p3Questions = allQuestions(parsed.get("passage3.docx")!);
    expect(p3Questions.some((question) => question.answer?.includes("I"))).toBe(true);
  });
});

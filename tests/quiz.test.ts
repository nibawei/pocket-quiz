import { describe, expect, it } from "vitest";
import type { Mistake, Question, QuizState } from "../src/types";
import { createMistake, isCorrect, toProgress } from "../src/lib/quiz";

const choiceQuestion: Question = {
  type: "choice",
  stem: "1+1 等于多少？",
  options: ["A. 1", "B. 2", "C. 3", "D. 4"],
  answer: "B",
  explain: "基础算术"
};

describe("isCorrect", () => {
  it("compares the first answer letter for choice questions", () => {
    expect(isCorrect(choiceQuestion, "B")).toBe(true);
    expect(isCorrect(choiceQuestion, "b")).toBe(true);
    expect(isCorrect({ ...choiceQuestion, answer: " B. 2" }, "b")).toBe(true);
    expect(isCorrect(choiceQuestion, "A")).toBe(false);
    expect(isCorrect(choiceQuestion, null)).toBe(false);
  });

  it("accepts equivalent truth-value spellings for judge questions", () => {
    const judge = (answer: string): Question => ({
      type: "judge",
      stem: "判断题",
      options: [],
      answer,
      explain: ""
    });

    expect(isCorrect(judge("对"), "对")).toBe(true);
    expect(isCorrect(judge("正确"), "对")).toBe(true);
    expect(isCorrect(judge("√"), "对")).toBe(true);
    expect(isCorrect(judge("true"), "对")).toBe(true);
    expect(isCorrect(judge("错"), "错")).toBe(true);
    expect(isCorrect(judge("×"), "错")).toBe(true);
    expect(isCorrect(judge("false"), "错")).toBe(true);
    expect(isCorrect(judge("对"), "错")).toBe(false);
  });

  it("does not auto-grade essay or fill questions", () => {
    expect(isCorrect({ ...choiceQuestion, type: "essay" }, "B")).toBe(false);
    expect(isCorrect({ ...choiceQuestion, type: "fill" }, "B")).toBe(false);
  });
});

describe("toProgress", () => {
  it("keeps the same localStorage payload fields as the original page", () => {
    const quiz: QuizState = {
      bankId: "bank-1",
      name: "第一章",
      list: [choiceQuestion],
      idx: 0,
      correct: 1,
      wrong: 2,
      picked: "B",
      revealed: true,
      isCorrect: true,
      added: true,
      answers: ["B"]
    };

    expect(toProgress(quiz)).toMatchObject({
      bankId: "bank-1",
      name: "第一章",
      idx: 0,
      correct: 1,
      wrong: 2,
      picked: "B",
      revealed: true,
      isCorrect: true,
      added: true,
      answers: ["B"]
    });
  });
});

describe("createMistake", () => {
  it("builds the original mistake payload and continues the subject numbering", () => {
    const existingWords: Mistake[] = [
      {
        id: "old-1",
        images: [],
        ocrText: "旧题",
        subject: "数学",
        tags: [],
        difficulty: 1,
        createdAt: 1,
        stage: 0,
        prof: 0,
        nextReviewAt: 1,
        answerImage: "",
        reviewLogs: [],
        mastered: false,
        examDate: null,
        note: "",
        code: "数学 002",
        updatedAt: 1
      }
    ];

    const mistake = createMistake(
      { ...choiceQuestion, stem: " 1+1 等于多少？ ", answer: " B ", explain: " 基础算术 " },
      "第一章",
      existingWords,
      ["数学"],
      123456
    );

    expect(mistake).toMatchObject({
      subject: "数学",
      ocrText: "1+1 等于多少？\nA. 1\nB. 2\nC. 3\nD. 4",
      code: "数学 003",
      note: "答案：B\n解析：基础算术",
      createdAt: 123456,
      updatedAt: 123456,
      nextReviewAt: 123456,
      source: "随身小测网页版 · 第一章",
      images: [],
      tags: ["第一章"],
      practiceTopic: "第一章",
      tagsSource: "topic",
      reviewLogs: [],
      difficulty: 1,
      stage: 0,
      prof: 0,
      answerImage: "",
      mastered: false,
      examDate: null
    });
    expect(mistake.id).toBeTruthy();
  });

  it("uses the first subject, or 未分类 when there is none", () => {
    const withSubject = createMistake(choiceQuestion, "题库", [], ["物理"], 10);
    expect(withSubject.subject).toBe("物理");
    expect(withSubject.code).toBe("物理 001");

    const withoutSubject = createMistake(choiceQuestion, "", [], [], 10);
    expect(withoutSubject.subject).toBe("未分类");
    expect(withoutSubject.code).toBe("未分类 001");
    expect(withoutSubject.source).toBe("随身小测网页版");
  });
});

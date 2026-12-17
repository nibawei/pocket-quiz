import { describe, expect, it } from "vitest";
import type { Mistake, PracticeItem, PracticeSourceState, Question } from "../src/types";
import { applyPracticeAwards, defaultSourceState, resetSourceState } from "../src/lib/mistakePractice";
import { addOrRelearnMistake } from "../src/lib/quiz";
import { parseTargetedPractice } from "../src/lib/ai";

const question: Question = {
  id: "question-stable",
  type: "choice",
  stem: "1 + 1 等于多少？",
  options: ["A. 1", "B. 2"],
  answer: "B",
  explain: "基础算术"
};

function mistake(id: string, mastered = false): Mistake {
  return {
    id,
    questionId: id,
    images: [],
    ocrText: id + " 的题干",
    subject: "数学",
    tags: [],
    difficulty: 1,
    createdAt: 1,
    stage: 0,
    prof: 0,
    nextReviewAt: 1,
    answerImage: "",
    reviewLogs: [],
    mastered,
    examDate: null,
    note: "答案：B",
    code: "数学 001",
    updatedAt: 1
  };
}

function item(allocations: PracticeItem["allocations"]): PracticeItem {
  return {
    id: "generated-one",
    question,
    title: "错题练习",
    sources: allocations.map((allocation) => ({
      id: allocation.sourceId,
      questionId: allocation.sourceId,
      stem: allocation.sourceId,
      subject: "数学",
      mastered: false
    })),
    allocations
  };
}

describe("mistake practice scoring", () => {
  it("awards each source independently and caps exactly at 100", () => {
    const sourceA = { ...defaultSourceState("a", "a", false, 1), score: 85 };
    const sourceB = { ...defaultSourceState("b", "b", false, 1), score: 20 };
    const result = applyPracticeAwards(
      item([
        { sourceId: "a", points: 30, cycle: 1 },
        { sourceId: "b", points: 20, cycle: 1 }
      ]),
      [sourceA, sourceB],
      new Set(["a", "b"]),
      2
    );

    expect(result.awards).toEqual([
      { sourceId: "a", points: 15, scoreAfter: 100, mastered: true },
      { sourceId: "b", points: 20, scoreAfter: 40, mastered: false }
    ]);
  });

  it("does not score mastered sources or reuse points in a new cycle", () => {
    const mastered = defaultSourceState("a", "a", false, 1);
    mastered.score = 100;
    mastered.mastered = true;
    const result = applyPracticeAwards(
      item([{ sourceId: "a", points: 30, cycle: 1 }]),
      [mastered],
      new Set(["a"]),
      2
    );
    expect(result.awards).toEqual([]);
    expect(result.skippedReasons[0]).toContain("只作复习");

    const source = defaultSourceState("a", "a", false, 1);
    const afterReset = resetSourceState(source, "a", "a", "add-once", false, 3);
    expect(afterReset).toMatchObject({ score: 0, mastered: false, cycle: 2 });
    expect(resetSourceState(afterReset, "a", "a", "add-once", false, 4)).toBe(afterReset);

    const stale = applyPracticeAwards(
      item([
        { sourceId: "a", points: 20, cycle: 1 },
        { sourceId: "a", points: 20, cycle: 2 }
      ]),
      [afterReset],
      new Set(["a"]),
      5
    );
    expect(stale.awards).toEqual([{ sourceId: "a", points: 20, scoreAfter: 20, mastered: false }]);
    expect(stale.skippedReasons[0]).toContain("旧周期");
  });

  it("does not award a deleted or missing source", () => {
    const source: PracticeSourceState = {
      ...defaultSourceState("a", "a", false, 1),
      deleted: true
    };
    const result = applyPracticeAwards(
      item([{ sourceId: "a", points: 20, cycle: 1 }]),
      [source],
      new Set(["a"]),
      2
    );
    expect(result.awards).toEqual([]);
    expect(result.skippedReasons[0]).toContain("已删除");
  });
});

describe("stable mistake identity and re-add", () => {
  it("reuses the question ID and resets mastery whenever the same question is added", () => {
    const current = { ...mistake("question-stable", true), practiceScore: 100 };
    const result = addOrRelearnMistake(question, "题库", [current], ["数学"], 99);
    expect(result.resetExisting).toBe(true);
    expect(result.mistake.id).toBe("question-stable");
    expect(result.mistake.questionId).toBe("question-stable");
    expect(result.mistakes).toHaveLength(1);
    expect(result.mistake.mastered).toBe(false);
    expect(result.mistake.practiceScore).toBe(0);
  });
});

describe("targeted AI practice validation", () => {
  const sources = [mistake("source-a"), mistake("source-b")];

  it("keeps the exact source set and accepts points above the advisory 30", () => {
    const content = JSON.stringify({
      items: [
        {
          key: "slot-1",
          sourceIds: ["source-a", "source-b"],
          points: [
            { sourceId: "source-a", points: 45 },
            { sourceId: "source-b", points: 20 }
          ],
          question: {
            type: "judge",
            stem: "新的判断题",
            options: [],
            answer: "对",
            explain: "解析"
          }
        }
      ]
    });
    const result = parseTargetedPractice(
      content,
      [{ key: "slot-1", sourceIds: ["source-a", "source-b"] }],
      sources
    );
    expect(result).toHaveLength(1);
    expect(result[0].sources.map((source) => source.id)).toEqual(["source-a", "source-b"]);
    expect(result[0].allocations.map((allocation) => allocation.points)).toEqual([45, 20]);
    expect(result[0].question.id).toBeTruthy();
  });

  it("rejects missing, swapped or invented source IDs", () => {
    const content = JSON.stringify({
      items: [
        {
          key: "slot-1",
          sourceIds: ["source-a"],
          points: [{ sourceId: "source-a", points: 20 }],
          question: { type: "judge", stem: "题", options: [], answer: "对", explain: "" }
        }
      ]
    });
    expect(() =>
      parseTargetedPractice(
        content,
        [{ key: "slot-1", sourceIds: ["source-a", "source-b"] }],
        sources
      )
    ).toThrow("改动了");
  });
});

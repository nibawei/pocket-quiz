import { describe, expect, it } from "vitest";
import type { Mistake } from "../src/types";
import { parseMistakeTags, buildMistakeTagsPrompt } from "../src/lib/ai";
import {
  ensureMistakeTags,
  inferPracticeTopic,
  normalizeMistakeTags,
  parseManualMistakeTags,
  replaceMistakeTags
} from "../src/lib/mistakeTags";

function mistake(overrides: Partial<Mistake> = {}): Mistake {
  return {
    id: "question-1",
    questionId: "question-1",
    images: [],
    ocrText: "已知函数 $f(x)=x^3$，求导数。",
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
    note: "答案：$3x^2$",
    code: "数学 001",
    updatedAt: 1,
    source: "随身小测网页版 · 导数综合练习",
    ...overrides
  };
}

describe("mistake tag normalization", () => {
  it("cleans, deduplicates and limits tags", () => {
    expect(normalizeMistakeTags([" #函数 ", "导数", "函数", 42])).toEqual(["函数", "导数"]);
    expect(parseManualMistakeTags("函数，导数; 极值\n函数")).toEqual(["函数", "导数", "极值"]);
  });

  it("uses the practice topic when no classification exists", () => {
    const tagged = ensureMistakeTags(mistake(), 10);
    expect(inferPracticeTopic("随身小测网页版 · 导数综合练习")).toBe("导数综合练习");
    expect(tagged).toMatchObject({
      practiceTopic: "导数综合练习",
      tags: ["导数综合练习"],
      tagsSource: "topic"
    });
  });

  it("retains existing manual or AI tags", () => {
    const existing = ensureMistakeTags(mistake({ tags: ["函数"], tagsSource: "manual" }), 10);
    expect(existing.tags).toEqual(["函数"]);
    expect(existing.tagsSource).toBe("manual");

    const ai = replaceMistakeTags(existing, ["函数", "导数", "函数"], "ai", 20);
    expect(ai).toMatchObject({ tags: ["函数", "导数"], tagsSource: "ai", tagsUpdatedAt: 20 });
  });
});

describe("AI tag classification", () => {
  it("parses up to five unique labels and removes hash prefixes", () => {
    expect(
      parseMistakeTags(
        '```json\n{"tags":["#函数","导数","函数","单调性","极值","切线","最值"]}\n```'
      )
    ).toEqual(["函数", "导数", "单调性", "极值", "切线"]);
  });

  it("rejects a response without usable tags", () => {
    expect(() => parseMistakeTags('{"tags":["#",""]}')).toThrow("没有返回");
    expect(() => parseMistakeTags('{"other":[]}')).toThrow("没有返回");
  });

  it("includes the fallback topic and existing analysis in the prompt", () => {
    const prompt = buildMistakeTagsPrompt(
      mistake({
        practiceTopic: "导数综合练习",
        tags: ["导数综合练习"],
        aiAnalysis: "本题考查导数的几何意义。"
      })
    );
    expect(prompt).toContain("导数综合练习");
    expect(prompt).toContain("本题考查导数的几何意义");
    expect(prompt).toContain("函数");
  });
});

import { describe, expect, it } from "vitest";
import { looksLikeJsonImport, normalizeQ, parseJsonQuestions, parseText } from "../src/lib/parser";

describe("parseText", () => {
  it("parses a numbered, typed multiple-choice question with options on one line", () => {
    const questions = parseText(
      [
        "1.[选择题] 1+1 等于多少？",
        "A.1  B.2  C.3  D.4",
        "答案：B",
        "解析：基础算术",
        "",
        "2.[判断题] 1+1=2 是否正确？",
        "答案：对",
        "",
        "3.[解答题] 解方程 2x+3=7",
        "答案：x=2",
        "解析：移项得 2x=4"
      ].join("\n")
    );

    expect(questions).toHaveLength(3);
    expect(questions[0]).toEqual({
      type: "choice",
      stem: "1+1 等于多少？",
      options: ["A. 1", "B. 2", "C. 3", "D. 4"],
      answer: "B",
      explain: "基础算术"
    });
    expect(questions[1]).toEqual({
      type: "judge",
      stem: "1+1=2 是否正确？",
      options: [],
      answer: "对",
      explain: ""
    });
    expect(questions[2]).toEqual({
      type: "essay",
      stem: "解方程 2x+3=7",
      options: [],
      answer: "x=2",
      explain: "移项得 2x=4"
    });
  });

  it("infers question types when the tag is omitted", () => {
    const questions = parseText(
      [
        "1. 下列哪个是质数？",
        "A.4",
        "B.5",
        "C.6",
        "D.8",
        "答案：B",
        "",
        "2. 1+1=2",
        "答案：对",
        "",
        "3. 解方程 x+1=2",
        "答案：x=1"
      ].join("\n")
    );

    expect(questions.map((question) => question.type)).toEqual(["choice", "judge", "essay"]);
    expect(questions[0].options).toEqual(["A. 4", "B. 5", "C. 6", "D. 8"]);
    expect(questions[1].answer).toBe("对");
    expect(questions[2].answer).toBe("x=1");
  });

  it("supports fill-in-the-blank tags and bracketed tags without numbers", () => {
    const questions = parseText(
      [
        "[单选题] 水的化学式是？",
        "A.H2O  B.CO2",
        "答案：A",
        "",
        "[填空题] 2 的平方等于多少？",
        "答案：4",
        "",
        "[计算题] 1 加 2",
        "答案：3"
      ].join("\n")
    );

    expect(questions.map((question) => question.type)).toEqual(["choice", "fill", "essay"]);
    expect(questions[0].stem).toBe("水的化学式是？");
    expect(questions[1].stem).toBe("2 的平方等于多少？");
    expect(questions[2].stem).toBe("1 加 2");
  });

  it("deduplicates options and keeps at most four of them", () => {
    const [question] = parseText(
      [
        "1. 选择",
        "A.1",
        "B.2",
        "A.1",
        "C.3",
        "D.4",
        "E.5",
        "答案：A"
      ].join("\n")
    );

    expect(question.options).toEqual(["A. 1", "B. 2", "C. 3", "D. 4"]);
  });

  it("returns an empty list when no text is provided", () => {
    expect(parseText("\n\n")).toEqual([]);
  });
});

describe("looksLikeJsonImport", () => {
  it("recognizes JSON-looking object and array starts", () => {
    expect(looksLikeJsonImport('{"questions": [')).toBe(true);
    expect(looksLikeJsonImport('[{"type": "choice"')).toBe(true);
    expect(looksLikeJsonImport("[")).toBe(false);
  });

  it("does not claim ordinary bracket-type text questions", () => {
    expect(looksLikeJsonImport("[选择题] 方括号开头的普通题目")).toBe(false);
    expect(looksLikeJsonImport("{x | x > 0} 是什么集合？")).toBe(false);
  });
});

describe("parseJsonQuestions", () => {
  it("parses an object with title and questions and drops invalid items", () => {
    const result = parseJsonQuestions(
      JSON.stringify({
        title: "  文本 JSON 题库  ",
        questions: [
          { type: "choice", stem: "JSON 题干", options: ["A.1", "B.2"], answer: "b" },
          { type: "judge", stem: "JSON 判断", answer: "对" },
          { stem: "" }
        ]
      }),
      "我的题库"
    );

    expect(result.title).toBe("文本 JSON 题库");
    expect(result.questions).toHaveLength(2);
    expect(result.questions[0]).toMatchObject({ type: "choice", answer: "b", options: ["A.1", "B.2"] });
    expect(result.questions[1]).toMatchObject({ type: "judge", stem: "JSON 判断" });
  });

  it("preserves LaTeX source and escaped backslashes from JSON", () => {
    const formula = String.raw`求 $\frac{1}{2}$ 的值`;
    const result = parseJsonQuestions(
      JSON.stringify({
        questions: [
          {
            type: "choice",
            stem: formula,
            options: [String.raw`A.$\frac{1}{2}$`, String.raw`B.$\frac{2}{3}$`],
            answer: "A",
            explain: String.raw`$\frac{1}{2}$`
          }
        ]
      }),
      "我的题库"
    );
    expect(result.questions[0].stem).toBe(formula);
    expect(result.questions[0].options).toEqual([String.raw`A.$\frac{1}{2}$`, String.raw`B.$\frac{2}{3}$`]);
    expect(result.questions[0].explain).toBe(String.raw`$\frac{1}{2}$`);
  });

  it("supports top-level arrays and falls back when no title is present", () => {
    const result = parseJsonQuestions(
      JSON.stringify([{ type: "essay", stem: "简答题", answer: "参考" }]),
      "我的题库"
    );
    expect(result.title).toBe("我的题库");
    expect(result.questions).toHaveLength(1);
    expect(result.questions[0].type).toBe("essay");
  });

  it("returns an empty list for valid JSON without questions and throws for invalid shapes", () => {
    expect(parseJsonQuestions(JSON.stringify({ title: "空题库" }), "fallback")).toEqual({
      title: "空题库",
      questions: []
    });
    expect(() => parseJsonQuestions("{not json", "fallback")).toThrow();
    expect(() => parseJsonQuestions(JSON.stringify({ questions: {} }), "fallback")).toThrow(
      "questions 必须是数组"
    );
  });
});

describe("normalizeQ", () => {
  it("normalizes JSON question types, options and notes", () => {
    expect(
      normalizeQ({
        type: "SELECT",
        stem: " 题干 ",
        options: ["A.1", "B.2", "C.3", "D.4", "E.5"],
        answer: " B ",
        note: "解析内容"
      })
    ).toEqual({
      type: "choice",
      stem: "题干",
      options: ["A.1", "B.2", "C.3", "D.4"],
      answer: "B",
      explain: "解析内容"
    });

    expect(normalizeQ({ type: "judge", stem: "判断", answer: "对" })).toEqual({
      type: "judge",
      stem: "判断",
      options: [],
      answer: "对",
      explain: ""
    });
  });

  it("falls back to essay and rejects items without a stem", () => {
    expect(normalizeQ({ stem: "简答", answer: "答案" })?.type).toBe("essay");
    expect(normalizeQ({ stem: "" })).toBeNull();
    expect(normalizeQ(null)).toBeNull();
    expect(normalizeQ("not-an-object")).toBeNull();
  });
});

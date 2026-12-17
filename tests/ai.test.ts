import { afterEach, describe, expect, it, vi } from "vitest";
import type { AISettings, Mistake, Question } from "../src/types";

vi.mock("../src/lib/aiSecrets", () => ({
  loadApiKey: vi.fn(async () => "stored-key")
}));

import {
  AI_PROVIDER_PRESETS,
  AIRequestError,
  analyzeMistakeWithTags,
  buildAnalysisPrompt,
  buildChatEndpoint,
  buildGeneratePrompt,
  buildHintPrompt,
  buildPracticePrompt,
  buildTargetedPracticePrompt,
  classifyMistakeTagsBatch,
  generateQuestions,
  isAISettingsComplete,
  parseGeneratedQuestions,
  parseMistakeInsight,
  parseMistakeTagsBatch,
  requestCompletion,
  validateAIBaseUrl
} from "../src/lib/ai";

const settings: AISettings = {
  baseUrl: "https://api.example.com/v1",
  model: "test-model",
  autoAnalyzeMistakes: true
};

const messages = [{ role: "user" as const, content: "hello" }];

function makeMistake(index: number): Mistake {
  return {
    id: "m" + index,
    images: [],
    ocrText: "题目" + index,
    subject: "数学",
    tags: [],
    difficulty: 1,
    createdAt: index,
    stage: 0,
    prof: 0,
    nextReviewAt: index,
    answerImage: "",
    reviewLogs: [],
    mastered: false,
    examDate: null,
    note: "答案：B\n解析：测试解析",
    code: "数学 00" + index,
    updatedAt: index
  };
}

function jsonResponse(payload: unknown, status = 200): Response {
  return new Response(JSON.stringify(payload), {
    status,
    headers: { "Content-Type": "application/json" }
  });
}

function validQuestion(): Question {
  return {
    type: "choice",
    stem: "1+1 等于多少？",
    options: ["A. 1", "B. 2"],
    answer: "b",
    explain: "基础算术"
  };
}

afterEach(() => {
  vi.useRealTimers();
  vi.unstubAllGlobals();
});

describe("AI endpoint and configuration validation", () => {
  it("validates Base URLs and security constraints", () => {
    expect(validateAIBaseUrl("")).toContain("请填写");
    expect(validateAIBaseUrl("http://")).not.toBeNull();
    expect(validateAIBaseUrl("http://api.example.com/v1")).toContain("HTTPS");
    expect(validateAIBaseUrl("http://localhost:11434/v1")).toBeNull();
    expect(validateAIBaseUrl("http://127.0.0.1:8000/v1")).toBeNull();
    expect(validateAIBaseUrl("https://user:pass@api.example.com/v1")).toContain("用户名或密码");
    expect(validateAIBaseUrl("https://api.example.com/v1?x=1")).toContain("查询参数");
    expect(validateAIBaseUrl("https://api.example.com/v1")).toBeNull();
  });

  it("builds chat completion endpoints from base or full endpoint URLs", () => {
    expect(buildChatEndpoint("https://api.example.com/v1")).toBe("https://api.example.com/v1/chat/completions");
    expect(buildChatEndpoint("https://api.example.com/v1/")).toBe("https://api.example.com/v1/chat/completions");
    expect(buildChatEndpoint("https://api.example.com/v1/chat/completions")).toBe(
      "https://api.example.com/v1/chat/completions"
    );
  });

  it("checks model and base URL completeness", () => {
    expect(isAISettingsComplete(settings)).toBe(true);
    expect(isAISettingsComplete({ ...settings, baseUrl: "" })).toBe(false);
    expect(isAISettingsComplete({ ...settings, model: "" })).toBe(false);
    expect(isAISettingsComplete({ ...settings, baseUrl: "http://api.example.com/v1" })).toBe(false);
  });

  it("ships valid OpenAI-compatible provider presets", () => {
    expect(AI_PROVIDER_PRESETS.map((preset) => preset.name)).toEqual([
      "DeepSeek",
      "通义千问",
      "Kimi",
      "智谱 GLM",
      "OpenAI"
    ]);
    AI_PROVIDER_PRESETS.forEach((preset) => {
      expect(validateAIBaseUrl(preset.baseUrl)).toBeNull();
      expect(preset.model).not.toBe("");
    });
  });
});

describe("AI request client", () => {
  it("sends an OpenAI-compatible request with the API key in the Authorization header", async () => {
    const fetchMock = vi.fn(async (_input: RequestInfo | URL, _init?: RequestInit) =>
      jsonResponse({ choices: [{ message: { content: "hello from model" } }] })
    );
    vi.stubGlobal("fetch", fetchMock);

    const content = await requestCompletion(settings, messages, "sk-test");
    expect(content).toBe("hello from model");
    expect(fetchMock).toHaveBeenCalledTimes(1);

    const [url, init] = fetchMock.mock.calls[0];
    expect(url).toBe("https://api.example.com/v1/chat/completions");
    expect(init?.headers).toMatchObject({
      "Content-Type": "application/json",
      Authorization: "Bearer sk-test"
    });
    expect(init?.credentials).toBe("omit");
    expect(init?.redirect).toBe("error");
    expect(init?.referrerPolicy).toBe("no-referrer");
    expect(JSON.parse(String(init?.body))).toEqual({
      model: "test-model",
      messages,
      stream: false
    });
  });

  it("maps HTTP errors and redacts the API key from provider details", async () => {
    vi.stubGlobal(
      "fetch",
      vi.fn(async () =>
        jsonResponse({ error: { message: "Incorrect API key: sk-secret" } }, 401)
      )
    );
    await expect(requestCompletion(settings, messages, "sk-secret")).rejects.toMatchObject({
      code: "auth"
    });
    await expect(requestCompletion(settings, messages, "sk-secret")).rejects.not.toThrow("sk-secret");

    vi.stubGlobal(
      "fetch",
      vi.fn(async () =>
        jsonResponse({ error: { message: "bad request for sk-secret" } }, 400)
      )
    );
    await expect(requestCompletion(settings, messages, "sk-secret")).rejects.toMatchObject({
      code: "provider",
      message: expect.stringContaining("[redacted]")
    });
  });

  it("maps not-found and rate-limit statuses", async () => {
    for (const [status, code] of [
      [404, "not-found"],
      [429, "rate-limit"]
    ] as const) {
      vi.stubGlobal("fetch", vi.fn(async () => jsonResponse({}, status)));
      await expect(requestCompletion(settings, messages, "sk-test")).rejects.toMatchObject({ code });
    }
  });

  it("turns common provider error codes into actionable diagnostics", async () => {
    vi.stubGlobal(
      "fetch",
      vi.fn(async () => jsonResponse({ error: { message: "1113 insufficient balance" } }, 402))
    );
    await expect(requestCompletion(settings, messages, "sk-test")).rejects.toMatchObject({
      code: "quota",
      message: expect.stringContaining("余额不足")
    });

    vi.stubGlobal(
      "fetch",
      vi.fn(async () => jsonResponse({ error: { message: "1003 token expired" } }, 400))
    );
    await expect(requestCompletion(settings, messages, "sk-test")).rejects.toMatchObject({
      code: "auth",
      message: expect.stringContaining("1003")
    });

    vi.stubGlobal(
      "fetch",
      vi.fn(async () => jsonResponse({ error: { message: "1211 model does not exist" } }, 400))
    );
    await expect(requestCompletion(settings, messages, "sk-test")).rejects.toMatchObject({
      code: "not-found",
      message: expect.stringContaining("模型名称")
    });
  });

  it("maps network failures to a CORS-aware error", async () => {
    vi.stubGlobal("fetch", vi.fn(async () => Promise.reject(new TypeError("Failed to fetch"))));
    await expect(requestCompletion(settings, messages, "sk-test")).rejects.toMatchObject({
      code: "network"
    });
  });

  it("rejects with the caller abort error when externally cancelled", async () => {
    vi.stubGlobal(
      "fetch",
      vi.fn((_input: RequestInfo | URL, init?: RequestInit) =>
        new Promise<Response>((_resolve, reject) => {
          init?.signal?.addEventListener("abort", () =>
            reject(new DOMException("Aborted", "AbortError"))
          );
        })
      )
    );
    const controller = new AbortController();
    const pending = requestCompletion(settings, messages, "sk-test", { signal: controller.signal });
    controller.abort();
    await expect(pending).rejects.toMatchObject({ name: "AbortError" });
  });

  it("turns a timeout into a friendly error", async () => {
    vi.useFakeTimers();
    vi.stubGlobal(
      "fetch",
      vi.fn((_input: RequestInfo | URL, init?: RequestInit) =>
        new Promise<Response>((_resolve, reject) => {
          init?.signal?.addEventListener("abort", () =>
            reject(new DOMException("Aborted", "AbortError"))
          );
        })
      )
    );
    const pending = requestCompletion(settings, messages, "sk-test", { timeoutMs: 50 });
    const expectation = expect(pending).rejects.toMatchObject({ code: "timeout" });
    await vi.advanceTimersByTimeAsync(50);
    await expectation;
  });

  it("uses the stored key for question generation and parses the result", async () => {
    const fetchMock = vi.fn(async (_input: RequestInfo | URL, _init?: RequestInit) =>
      jsonResponse({
        choices: [
          {
            message: {
              content: JSON.stringify({ title: "AI 题库", questions: [validQuestion()] })
            }
          }
        ]
      })
    );
    vi.stubGlobal("fetch", fetchMock);

    const result = await generateQuestions(settings, {
      topic: "算术",
      count: 2,
      types: ["choice"],
      difficulty: "easy",
      instructions: ""
    });

    expect(result.title).toBe("AI 题库");
    expect(result.questions).toHaveLength(1);
    expect(result.questions[0].answer).toBe("B");
    expect(result.warning).toContain("1 道");
    const [, init] = fetchMock.mock.calls[0];
    expect(init?.headers).toMatchObject({ Authorization: "Bearer stored-key" });
  });

  it("merges mistake analysis and tag classification into one request", async () => {
    const fetchMock = vi.fn(async (_input: RequestInfo | URL, _init?: RequestInit) =>
      jsonResponse({
        choices: [
          {
            message: {
              content: JSON.stringify({
                analysis: "考查知识点：导数\n正确思路：求导后代入\n易错点：符号\n复习建议：复算",
                tags: ["#导数", "切线"]
              })
            }
          }
        ]
      })
    );
    vi.stubGlobal("fetch", fetchMock);

    const result = await analyzeMistakeWithTags(settings, makeMistake(1), "A");

    expect(fetchMock).toHaveBeenCalledTimes(1);
    expect(result.tags).toEqual(["导数", "切线"]);
    expect(result.analysis).toContain("正确思路");
    const [, init] = fetchMock.mock.calls[0];
    const body = JSON.parse(String(init?.body));
    expect(body.messages[1].content).toContain("不要盲从已有答案");
    expect(body.messages[1].content).toContain('"analysis"');
    expect(body.messages[1].content).toContain('"tags"');
  });

  it("classifies multiple mistakes with one batch request", async () => {
    const mistakes = [1, 2, 3, 4, 5, 6].map(makeMistake);
    const fetchMock = vi.fn(async (_input: RequestInfo | URL, _init?: RequestInit) =>
      jsonResponse({
        choices: [
          {
            message: {
              content: JSON.stringify({
                items: [
                  { id: "m1", tags: ["函数"] },
                  { id: "m2", tags: ["导数"] },
                  { id: "m3", tags: ["极限"] }
                ]
              })
            }
          }
        ]
      })
    );
    vi.stubGlobal("fetch", fetchMock);

    const result = await classifyMistakeTagsBatch(settings, mistakes);

    expect(fetchMock).toHaveBeenCalledTimes(1);
    expect(result.get("m1")).toEqual(["函数"]);
    expect(result.get("m3")).toEqual(["极限"]);
    const [, init] = fetchMock.mock.calls[0];
    const prompt = JSON.parse(String(init?.body)).messages[1].content as string;
    expect(prompt).toContain("ID：m1");
    expect(prompt).toContain("ID：m2");
    expect(prompt).toContain("ID：m3");
    expect(prompt).toContain("ID：m5");
    expect(prompt).not.toContain("ID：m6");
  });
});

describe("AI question validation", () => {
  it("parses JSON wrapped in code fences and normalizes answers and types", () => {
    const result = parseGeneratedQuestions(
      "这里是结果：\n```json\n" +
        JSON.stringify({
          title: "题库",
          questions: [
            { type: "选择题", stem: "题干", options: ["A. 1", "B. 2"], answer: "b" },
            { type: "判断题", stem: "判断", options: ["A. 1"], answer: "true" }
          ]
        }) +
        "\n```",
      2,
      ["choice", "judge"],
      "fallback"
    );

    expect(result.warning).toBeUndefined();
    expect(result.questions[0]).toMatchObject({ type: "choice", answer: "B" });
    expect(result.questions[1]).toMatchObject({ type: "judge", answer: "对", options: [] });
  });

  it("drops invalid questions and warns when fewer than requested survive", () => {
    const result = parseGeneratedQuestions(
      JSON.stringify({
        questions: [
          { type: "choice", stem: "bad options", options: ["A. 1"], answer: "A" },
          { type: "choice", stem: "bad answer", options: ["A. 1", "B. 2"], answer: "E" },
          { type: "essay", stem: "empty essay", answer: "" },
          { type: "fill", stem: "unsupported", answer: "x" },
          { type: "judge", stem: "valid judge", answer: "错" }
        ]
      }),
      3,
      ["choice", "judge", "essay"],
      "fallback"
    );

    expect(result.title).toBe("fallback");
    expect(result.questions).toHaveLength(1);
    expect(result.questions[0].stem).toBe("valid judge");
    expect(result.warning).toContain("1 道");
  });

  it("accepts a direct array and trims to the requested count", () => {
    const result = parseGeneratedQuestions(
      JSON.stringify([validQuestion(), { ...validQuestion(), stem: "第二题" }]),
      1,
      ["choice"],
      "fallback"
    );
    expect(result.questions).toHaveLength(1);
    expect(result.questions[0].stem).toBe("1+1 等于多少？");
  });

  it("normalizes choice labels and keeps the answer aligned with its option text", () => {
    const result = parseGeneratedQuestions(
      JSON.stringify({
        questions: [
          {
            type: "choice",
            stem: "打乱编号的选择题",
            options: ["C. 3", "A. 1", "B. 2"],
            answer: "B",
            explain: "第二项"
          },
          {
            type: "choice",
            stem: "无编号的选择题",
            options: ["1", "2"],
            answer: "B",
            explain: "第二项"
          }
        ]
      }),
      2,
      ["choice"],
      "fallback"
    );

    expect(result.questions[0].options).toEqual(["A. 1", "B. 2", "C. 3"]);
    expect(result.questions[0].answer).toBe("B");
    expect(result.questions[1].options).toEqual(["A. 1", "B. 2"]);
    expect(result.questions[1].answer).toBe("B");
  });

  it("accepts AI-generated fill-in-the-blank questions when requested", () => {
    const result = parseGeneratedQuestions(
      JSON.stringify({
        questions: [
          {
            type: "fill",
            stem: "水的化学式是___。",
            options: [],
            answer: "H₂O",
            explain: "水由两个氢原子和一个氧原子组成。"
          }
        ]
      }),
      1,
      ["fill"],
      "fallback"
    );
    expect(result.questions[0]).toMatchObject({
      type: "fill",
      options: [],
      answer: "H₂O"
    });
  });

  it("rejects choices whose labels, answers, or option text are inconsistent", () => {
    const result = parseGeneratedQuestions(
      JSON.stringify({
        questions: [
          { type: "choice", stem: "重复选项", options: ["A. 1", "B. 1"], answer: "A" },
          { type: "choice", stem: "缺号选项", options: ["A. 1", "C. 3"], answer: "A" },
          { type: "choice", stem: "答案越界", options: ["A. 1", "B. 2"], answer: "C" },
          { type: "choice", stem: "有效题", options: ["A. 1", "B. 2"], answer: "A" }
        ]
      }),
      4,
      ["choice"],
      "fallback"
    );

    expect(result.questions).toHaveLength(1);
    expect(result.questions[0].stem).toBe("有效题");
    expect(result.warning).toContain("1 道");
  });

  it("throws a parse error for invalid JSON or no valid questions", () => {
    expect(() => parseGeneratedQuestions("not json", 1, ["choice"], "fallback")).toThrow(AIRequestError);
    expect(() =>
      parseGeneratedQuestions(
        JSON.stringify({ questions: [{ type: "choice", stem: "q", options: ["A. 1"], answer: "A" }] }),
        1,
        ["choice"],
        "fallback"
      )
    ).toThrow(AIRequestError);
  });

  it("repairs common model JSON issues instead of forcing another request", () => {
    const content =
      '{"title":"题库","questions":[{"type":"fill","stem":"水的化学式是____","options":[],"answer":"H₂O","explain":"第一行\n第二行",},]}';
    const result = parseGeneratedQuestions(content, 1, ["fill"], "fallback");
    expect(result.questions[0].explain).toBe("第一行\n第二行");
  });

  it("deduplicates equivalent stems and drops placeholder answers", () => {
    const result = parseGeneratedQuestions(
      JSON.stringify({
        questions: [
          validQuestion(),
          { ...validQuestion(), stem: "1 + 1 等于多少?" },
          { type: "essay", stem: "简述定义", options: [], answer: "略", explain: "略" }
        ]
      }),
      3,
      ["choice", "essay"],
      "fallback"
    );
    expect(result.questions).toHaveLength(1);
    expect(result.warning).toContain("1 道");
  });

  it("rejects unusable analysis payloads and accepts plain-text fallbacks", () => {
    expect(parseMistakeInsight("考查知识点：函数\n正确思路：代入")).toEqual({
      analysis: "考查知识点：函数\n正确思路：代入",
      tags: []
    });
    expect(() => parseMistakeInsight('{"tags":["函数"]}')).toThrow(AIRequestError);
  });

  it("only keeps batch tags for requested mistake IDs", () => {
    const mistakes = [makeMistake(1), makeMistake(2)];
    const result = parseMistakeTagsBatch(
      JSON.stringify({
        items: [
          { id: "m1", tags: ["#函数", "函数", "导数"] },
          { id: "m1", tags: ["重复"] },
          { id: "unknown", tags: ["不应接收"] },
          { id: "m2", tags: [] }
        ]
      }),
      mistakes
    );
    expect(Array.from(result.entries())).toEqual([["m1", ["函数", "导数"]]]);
  });
});

describe("AI prompt builders", () => {
  it("includes generation parameters and the JSON contract", () => {
    const prompt = buildGeneratePrompt({
      topic: "二次函数",
      count: 3,
      types: ["choice", "judge"],
      difficulty: "hard",
      instructions: "侧重基础概念"
    });
    expect(prompt).toContain("二次函数");
    expect(prompt).toContain("题量：3");
    expect(prompt).toContain("恰好包含 3 道");
    expect(prompt).toContain("选择题、判断题");
    expect(prompt).toContain("困难");
    expect(prompt).toContain("侧重基础概念");
    expect(prompt).toContain("每题先独立求解");
    expect(prompt).toContain("至少覆盖每种允许题型");
    expect(prompt).toContain('"questions"');
    expect(prompt).toContain("函数 $f(x)=x^2+1$，则 $f(2)$ 等于多少？");
    expect(prompt).toContain('"explain":"$f(2)=2^2+1=5$"');
    const example = JSON.parse(prompt.split("\n").pop() || "");
    expect(example.questions[0].options[0]).toBe(String.raw`A.$\frac{1}{2}$`);
  });

  it("supports subject, fill questions, exam difficulty, and a 30-question limit", () => {
    const prompt = buildGeneratePrompt({
      subject: "高等数学",
      topic: "函数与极限",
      count: 50,
      types: ["fill"],
      difficulty: "exam",
      instructions: ""
    });
    expect(prompt).toContain("学科：高等数学");
    expect(prompt).toContain("主题/知识点：函数与极限");
    expect(prompt).toContain("题量：30");
    expect(prompt).toContain("允许题型：填空题");
    expect(prompt).toContain("期末/考研难度");
    expect(prompt).toContain("恰好包含 30 道");
    expect(prompt).toContain("fill：options 为空数组");
    const example = JSON.parse(prompt.split("\n").pop() || "");
    expect(example.questions[0].type).toBe("fill");
    expect(example.questions[0].options).toEqual([]);
  });

  it("uses a parseable, type-matched JSON example for every requested question type", () => {
    for (const type of ["choice", "judge", "essay", "fill"] as const) {
      const prompt = buildGeneratePrompt({
        topic: "测试主题",
        count: 1,
        types: [type],
        difficulty: "medium",
        instructions: ""
      });
      const example = JSON.parse(prompt.split("\n").pop() || "");
      expect(example.questions[0].type).toBe(type);
    }
  });

  it("shows a valid targeted-practice JSON example instead of a type union placeholder", () => {
    const prompt = buildTargetedPracticePrompt(
      [{ key: "slot-1", sourceIds: ["m1"] }],
      [makeMistake(1)]
    );
    const exampleLine = prompt.split("\n").find((line) => line.startsWith('{"items"'));
    const example = JSON.parse(exampleLine || "");
    expect(example.items[0].question.type).toBe("choice");
    expect(example.items[0].question.options).toHaveLength(2);
  });

  it("separates the answer from the explanation for mistake analysis", () => {
    const prompt = buildAnalysisPrompt(makeMistake(1), "A");
    expect(prompt).toContain("正确答案：B");
    expect(prompt).toContain("已有解析：测试解析");
    expect(prompt).toContain("用户作答（如有）：A");
    expect(prompt).toContain("不要盲从已有答案");
    expect(prompt).toContain("易错点");
  });

  it("passes the previous hint when asking for a new hint", () => {
    const prompt = buildHintPrompt({ ...validQuestion(), answer: "B" }, "先看题目条件");
    expect(prompt).toContain("先看题目条件");
    expect(prompt).toContain("不要直接给出答案或选项字母");
    expect(prompt).toContain("正确答案（仅供校验，绝对不要直接透露）：B");
  });

  it("uses at most the 20 most recently updated mistakes for targeted practice", () => {
    const mistakes = Array.from({ length: 21 }, (_, index) => makeMistake(index));
    const prompt = buildPracticePrompt(mistakes);
    expect(prompt).toContain("题目20");
    expect(prompt).toContain("题目1");
    expect(prompt).not.toContain("题目0");
    expect(prompt).not.toContain("题目0\n");
    expect(prompt).toContain("生成 5 道");
    expect(prompt).toContain('"questions"');
    expect(prompt).toContain('"options"');
    expect(prompt).toContain('"answer"');
    expect(prompt).toContain('"explain"');
    expect(prompt).toContain("独立判断和验算");
    expect(prompt).toContain("输出前逐题自检");
  });
});

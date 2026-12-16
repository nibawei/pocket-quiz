import type { Mistake, Progress, Question, QuizState } from "../types";
import { uid } from "./utils";

const EBB_DAYS = [0, 1, 2, 4, 7, 15];

export function isCorrect(q: Question, picked: string | null): boolean {
  if (!picked) return false;
  const answer = String(q.answer || "").trim();
  if (q.type === "choice") {
    const match = answer.match(/[A-Da-d]/);
    return !!match && match[0].toUpperCase() === String(picked).toUpperCase();
  }
  if (q.type === "judge") {
    const yes = /^(对|正确|是|√|T|true|yes)$/i.test(answer);
    const no = /^(错|错误|否|×|F|false|no)$/i.test(answer);
    return (yes && picked === "对") || (no && picked === "错");
  }
  return false;
}

export function toProgress(state: QuizState): Progress {
  return {
    bankId: state.bankId,
    name: state.name,
    idx: state.idx,
    correct: state.correct,
    wrong: state.wrong,
    picked: state.picked,
    revealed: state.revealed,
    isCorrect: state.isCorrect,
    added: state.added,
    answers: state.answers || [],
    savedAt: Date.now()
  };
}

export function createMistake(
  question: Question,
  bankName: string,
  existing: Mistake[],
  subjects: string[],
  now = Date.now()
): Mistake {
  const subject = (subjects && subjects[0]) || "未分类";
  const maxNumber = existing.reduce((max, item) => {
    if ((item.subject || "未分类") !== subject || !item.code) return max;
    const value = parseInt(String(item.code).split(/\s+/).pop() || "", 10);
    return !Number.isNaN(value) && value > max ? value : max;
  }, 0);

  const stem = (question.stem || "").trim();
  let options = "";
  if (question.type === "choice" && question.options && question.options.length) {
    options = "\n" + question.options.map((option) => String(option).trim()).join("\n");
  }
  const note = [
    question.answer ? "答案：" + question.answer.trim() : "",
    question.explain ? "解析：" + question.explain.trim() : ""
  ]
    .filter(Boolean)
    .join("\n");

  return {
    id: uid(),
    images: [],
    ocrText: stem + options,
    subject,
    tags: [],
    difficulty: 1,
    createdAt: now,
    stage: 0,
    prof: 0,
    nextReviewAt: now + EBB_DAYS[0] * 864e5,
    answerImage: "",
    reviewLogs: [],
    mastered: false,
    examDate: null,
    note,
    code: subject + " " + String(maxNumber + 1).padStart(3, "0"),
    updatedAt: now,
    source: "随身小测网页版" + (bankName ? " · " + bankName : "")
  };
}

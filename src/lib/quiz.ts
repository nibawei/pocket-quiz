import type { Mistake, Progress, Question, QuizState } from "../types";
import { ensureMistakeIdentity, ensureQuestionId } from "./questionIdentity";
import { ensureMistakeTags } from "./mistakeTags";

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
  const identifiedQuestion = ensureQuestionId(question);
  const subject = (subjects && subjects[0]) || "未分类";
  const practiceTopic = bankName.trim() || "错题练习";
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
    id: identifiedQuestion.id!,
    questionId: identifiedQuestion.id!,
    images: [],
    ocrText: stem + options,
    subject,
    tags: [practiceTopic],
    practiceTopic,
    tagsSource: "topic",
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

export interface AddMistakeResult {
  mistakes: Mistake[];
  mistake: Mistake;
  resetExisting: boolean;
}

/**
 * Adding the same question always resolves to its existing mistake identity.
 * A new add operation clears mastery and practice score, while question content
 * and the stable IDs are retained.
 */
export function addOrRelearnMistake(
  question: Question,
  bankName: string,
  existing: Mistake[],
  subjects: string[],
  now = Date.now()
): AddMistakeResult {
  const identifiedQuestion = ensureQuestionId(question);
  const index = existing.findIndex((item) => {
    const identified = ensureMistakeIdentity(item);
    return identified.questionId === identifiedQuestion.id || identified.id === identifiedQuestion.id;
  });

  if (index >= 0) {
    const current = ensureMistakeTags(ensureMistakeIdentity(existing[index]), now);
    const practiceTopic = bankName.trim() || current.practiceTopic || "错题练习";
    const updated: Mistake = {
      ...current,
      ocrText: buildMistakeText(identifiedQuestion),
      note: buildMistakeNote(identifiedQuestion),
      updatedAt: now,
      mastered: false,
      practiceScore: 0,
      practiceTopic,
      tags: current.tagsSource === "topic" ? [practiceTopic] : current.tags,
      tagsUpdatedAt: current.tagsSource === "topic" ? now : current.tagsUpdatedAt
    };
    return {
      mistakes: existing.map((item, itemIndex) => (itemIndex === index ? updated : item)),
      mistake: updated,
      resetExisting: true
    };
  }

  const normalizedExisting = existing.map((item) => ensureMistakeTags(ensureMistakeIdentity(item), now));
  const mistake = createMistake(identifiedQuestion, bankName, normalizedExisting, subjects, now);
  return {
    mistakes: [...normalizedExisting, mistake],
    mistake,
    resetExisting: false
  };
}

function buildMistakeText(question: Question): string {
  const stem = (question.stem || "").trim();
  if (question.type !== "choice" || !question.options?.length) return stem;
  return stem + "\n" + question.options.map((option) => String(option).trim()).join("\n");
}

function buildMistakeNote(question: Question): string {
  return [
    question.answer ? "答案：" + question.answer.trim() : "",
    question.explain ? "解析：" + question.explain.trim() : ""
  ]
    .filter(Boolean)
    .join("\n");
}

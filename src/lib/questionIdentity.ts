import type { Bank, Mistake, Question } from "../types";
import { uid } from "./utils";

export function ensureQuestionId(question: Question): Question {
  const id = typeof question.id === "string" && question.id.trim() ? question.id.trim() : uid();
  return question.id === id ? question : { ...question, id };
}

export function ensureQuestionIds(questions: Question[]): Question[] {
  let changed = false;
  const next = questions.map((question) => {
    const identified = ensureQuestionId(question);
    if (identified !== question) changed = true;
    return identified;
  });
  return changed ? next : questions;
}

export function ensureBankQuestionIds(banks: Bank[]): Bank[] {
  let changed = false;
  const next = banks.map((bank) => {
    const questions = ensureQuestionIds(bank.questions || []);
    if (questions === bank.questions) return bank;
    changed = true;
    return { ...bank, questions };
  });
  return changed ? next : banks;
}

export function ensureMistakeIdentity(mistake: Mistake): Mistake {
  const questionId =
    typeof mistake.questionId === "string" && mistake.questionId.trim() ? mistake.questionId.trim() : mistake.id;
  return mistake.questionId === questionId ? mistake : { ...mistake, questionId };
}

export function ensureMistakeIdentities(mistakes: Mistake[]): Mistake[] {
  let changed = false;
  const next = mistakes.map((mistake) => {
    const identified = ensureMistakeIdentity(mistake);
    if (identified !== mistake) changed = true;
    return identified;
  });
  return changed ? next : mistakes;
}

export function copyQuestionAsNew(question: Question): Question {
  return { ...question, id: uid(), options: question.options.slice() };
}

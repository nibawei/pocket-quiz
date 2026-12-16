export type QuestionType = "choice" | "judge" | "essay" | "fill";

export interface Question {
  type: QuestionType;
  stem: string;
  options: string[];
  answer: string;
  explain: string;
}

export interface Bank {
  id: string;
  name: string;
  createdAt: number;
  questions: Question[];
}

export interface Mistake {
  id: string;
  images: unknown[];
  ocrText: string;
  subject: string;
  tags: unknown[];
  difficulty: number;
  createdAt: number;
  stage: number;
  prof: number;
  nextReviewAt: number;
  answerImage: string;
  reviewLogs: unknown[];
  mastered: boolean;
  examDate: string | null;
  note: string;
  code: string;
  updatedAt: number;
  source?: string;
  aiAnalysis?: string;
  aiAnalysisAt?: number;
}

export interface AISettings {
  baseUrl: string;
  model: string;
  autoAnalyzeMistakes: boolean;
}

export interface QuizState {
  bankId: string;
  name: string;
  list: Question[];
  idx: number;
  correct: number;
  wrong: number;
  picked: string | null;
  revealed: boolean;
  isCorrect: boolean;
  added: boolean;
  answers: unknown[];
}

export interface Progress {
  bankId: string;
  name: string;
  idx: number;
  correct: number;
  wrong: number;
  picked: string | null;
  revealed: boolean;
  isCorrect: boolean;
  added: boolean;
  answers: unknown[];
  savedAt: number;
}

export interface ImportDraft {
  questions: Question[];
  title: string;
}

export type Tab = "home" | "mistakes" | "format" | "ai";
export type Theme = "light" | "dark";

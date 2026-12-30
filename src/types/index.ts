export type ExamId =
  | "YDS"
  | "YOKDIL"
  | "IELTS"
  | "TOEFL"
  | "YKS_DIL"
  | "GENERAL";
;
//dil eklemek istersekk de:almanca ekle 
export type Language = "tr" | "en";
//ingilizce seviyesi
export type EnglishLevel = "A1" | "A2" | "B1" | "B2" | "C1";

export type YokdilField = "SCIENCE" | "HEALTH" | "SOCIAL";

export type EnglishSkill =
  | "READING"
  | "LISTENING"
  | "SPEAKING"
  | "WRITING";

export type SubscriptionPlan = "free" | "premium";

export type LearningModule =
  | "VOCABULARY"
  | "READING"
  | "GRAMMAR"
  | "LISTENING"
  | "WRITING"
  | "PRACTICE"
  | "PLACEMENT_TEST";

export interface User {
  id: string;
  name: string;
  email: string;
  selectedExam: ExamId;
  language: Language;
  level: EnglishLevel;
  selectedModules: ExamId[];
  yokdilFields: YokdilField[];
  selectedSkills: EnglishSkill[];
  subscriptionPlan: SubscriptionPlan;
  unlockedModules: ExamId[];
}

export interface VocabularyWord {
  id: string;
  examId: ExamId;
  word: string;
  meaning: string;
  example: string;
  exampleMeaning: string;
  pronunciation?: string;
  level: string;
  yokdilField?: YokdilField;
  yokdilFields?: YokdilField[];
}

export interface ReadingPassage {
  id: string;
  examId: ExamId;
  title: string;
  content: string;
  level: string;
  questions: PracticeQuestion[];
  yokdilField?: YokdilField;
  skill?: EnglishSkill;
}

export interface ListeningTask {
  id: string;
  examId: ExamId;
  title: string;
  description?: string;
  content?: string;
  audioUrl: string;
  transcript?: string;
  level: string;
  questions: PracticeQuestion[];
  yokdilField?: YokdilField;
  skill?: EnglishSkill;
}

export interface WritingTask {
  id: string;
  examId: ExamId;
  title: string;
  description: string;
  level: string;
  instructions: string[];
  yokdilField?: YokdilField;
  skill?: EnglishSkill;
}

export interface PracticeQuestion {
  id: string;
  examId: ExamId;
  question: string;
  options: string[];
  correctAnswer: number;
  explanation: string;
  yokdilField?: YokdilField;
  skill?: EnglishSkill;
  passageTitle?: string;
  passageContent?: string;
}

export interface DailyReview {
  userId: string;
  examId: ExamId;
  wordIds: string[];
  completedWordIds: string[];
  date: string;
}

export interface ProgressSummary {
  totalWordsLearned: number;
  totalWordsReviewed: number;
  correctAnswers: number;
  wrongAnswers: number;
  studyMinutes: number;
  todayWordsReviewed: number;
  dailyGoal: number;
}

export interface ActivityAnswer {
  questionId: string;
  selectedAnswer: number;
  correctAnswer?: number;
  isCorrect: boolean;
}

export interface ActivityAttemptInput {
  module: LearningModule;
  examId: ExamId;
  activityId: string;
  activityTitle?: string;
  sourceType?: "PUBLISHED" | "AI_GENERATED";
  answers?: ActivityAnswer[];
  score?: number;
  totalQuestions?: number;
  correctAnswers?: number;
  wrongAnswers?: number;
  durationSeconds?: number;
  completed?: boolean;
}

export interface ActivityAttempt extends ActivityAttemptInput {
  id: string;
  createdAt?: unknown;
}

export interface WritingSubmissionInput {
  taskId: string;
  taskTitle: string;
  examId: ExamId;
  answer: string;
  feedback?: string;
  score?: number;
  status?: "SUBMITTED" | "FEEDBACK_RECEIVED";
}

export interface WritingSubmission extends WritingSubmissionInput {
  id: string;
  createdAt?: unknown;
  updatedAt?: unknown;
}

export interface ModuleProgressInput {
  module: LearningModule;
  examId: ExamId;
  activityId: string;
  completed?: boolean;
  score?: number;
  totalQuestions?: number;
  correctAnswers?: number;
  lastPosition?: number;
}

export interface ModuleProgress extends ModuleProgressInput {
  updatedAt?: unknown;
  completedAt?: unknown;
}

export interface PlacementTestResultInput {
  examId: ExamId;
  placementLevel: string;
  score: number;
  totalQuestions: number;
  correctAnswers: number;
  answers?: ActivityAnswer[];
}

export interface PlacementTestResult extends PlacementTestResultInput {
  id: string;
  createdAt?: unknown;
}
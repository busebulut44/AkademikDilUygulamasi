

import {
  ExamId,
  YokdilField,
  VocabularyWord,
  ReadingPassage,
  WritingTask,
  PracticeQuestion,
  ProgressSummary,
  DailyReview,
} from "../../types";

// --------------------------------------------------
// COMMON TYPES
// --------------------------------------------------

export type LearningModule =
  | "VOCABULARY"
  | "READING"
  | "GRAMMAR"
  | "LISTENING"
  | "WRITING"
  | "PRACTICE"
  | "PLACEMENT_TEST";

export type ContentSource =
  | "PUBLISHED"
  | "AI_GENERATED";

export interface AnswerMetadata {
  examId: ExamId;
  module: string;
  activityId?: string;
  activityTitle?: string;
  sourceType?: ContentSource;
}

export interface VocabularyProgressSummary {
  totalWords: number;
  learnedCount: number;
  reviewCount: number;
  learnedWordIds: string[];
  reviewWordIds: string[];
}

// --------------------------------------------------
// LISTENING
// --------------------------------------------------

export interface ListeningExercise {
  id: string;
  examId: ExamId;
  title: string;
  level: string;
  audioUrl: string;
  transcript?: string;
  questions: PracticeQuestion[];
}

export interface ListeningProgress {
  examId: ExamId;
  exerciseId: string;
  exerciseIndex: number;
  questionIndex: number;
  correctAnswers: number;
  wrongAnswers: number;
  completed: boolean;
  selectedAnswer?: number | null;
  submitted?: boolean;
}

export interface ListeningSessionInput
  extends ActivitySessionInput {
  module: "LISTENING";
}

// --------------------------------------------------
// WRITING
// --------------------------------------------------

export type WritingSubmissionStatus =
  | "SUBMITTED"
  | "EVALUATED";

export interface WritingSubmissionInput {
  examId: ExamId;
  taskId: string;
  taskTitle: string;
  answer: string;
  level?: string;
  feedback?: string;
  score?: number;
  status: WritingSubmissionStatus;
}

export interface WritingSubmission
  extends WritingSubmissionInput {
  id: string;
  createdAt?: unknown;
  updatedAt?: unknown;
}

// --------------------------------------------------
// WRITING DRAFTS
// --------------------------------------------------

export interface WritingDraftInput {
  examId: ExamId;
  taskId: string;
  taskTitle: string;
  answer: string;
  level?: string;
}

export interface WritingDraft
  extends WritingDraftInput {
  id: string;
  createdAt?: unknown;
  updatedAt?: unknown;
}

// --------------------------------------------------
// ACTIVITY / TEST HISTORY
// --------------------------------------------------

export interface ActivitySessionInput {
  examId: ExamId;
  module: string;
  activityId: string;
  activityTitle: string;
  totalQuestions: number;
  correctAnswers: number;
  wrongAnswers: number;
  score: number;
  sourceType?: ContentSource;
}

export interface ActivitySession
  extends ActivitySessionInput {
  id: string;
  createdAt?: unknown;
}

export interface PracticeSessionQuestionInput
  extends PracticeQuestion {
  selectedAnswer: number;
  isCorrect: boolean;
  order: number;
}

export interface PracticeSessionQuestion
  extends PracticeSessionQuestionInput {
  id: string;
}

export interface PracticeSessionInput {
  session: ActivitySessionInput;
  questions: PracticeSessionQuestionInput[];
}

// --------------------------------------------------
// LEARNING SERVICE
// --------------------------------------------------

export interface LearningService {
  // VOCABULARY

  getVocabulary(
    examId: ExamId,
    yokdilField?: YokdilField
  ): Promise<VocabularyWord[]>;

  getVocabularyProgress(
    userId: string,
    examId: ExamId,
    wordIds: string[],
    yokdilField?: YokdilField
  ): Promise<VocabularyProgressSummary>;

  getDailyReview(
    userId: string,
    examId: ExamId,
    yokdilField?: YokdilField
  ): Promise<DailyReview>;

  markWordReviewed(
    userId: string,
    wordId: string,
    knewIt: boolean,
    examId?: ExamId
  ): Promise<void>;

  // VOCABULARY REVIEW VIEW COUNTER

  /**
   * Kelimenin anlamı tekrar listesinde görüntülendiğinde
   * görüntüleme sayısını Firebase üzerinde artırır.
   *
   * Bu işlem kelimenin LEARNED / REVIEW durumunu değiştirmez.
   */
  recordVocabularyReviewView(
    userId: string,
    wordId: string,
    examId: ExamId
  ): Promise<number>;

  /**
   * Kullanıcının ilgili sınav için toplam tekrar anlamı
   * görüntüleme sayısını getirir.
   */
  getVocabularyReviewViewCount(
    userId: string,
    examId: ExamId
  ): Promise<number>;

  // READING

  getReading(
    examId: ExamId
  ): Promise<ReadingPassage[]>;

  // LISTENING

  getListening(
    examId: ExamId
  ): Promise<ListeningExercise[]>;

  getListeningProgress(
    userId: string,
    examId: ExamId
  ): Promise<ListeningProgress | null>;

  saveListeningProgress(
    userId: string,
    progress: ListeningProgress
  ): Promise<void>;

  // WRITING TASKS

  getWriting(
    examId: ExamId
  ): Promise<WritingTask[]>;

  // WRITING SUBMISSIONS

  saveWritingSubmission(
    userId: string,
    submission: WritingSubmissionInput
  ): Promise<string>;

  getWritingSubmissions(
    userId: string,
    examId: ExamId
  ): Promise<WritingSubmission[]>;

  // WRITING DRAFTS

  saveWritingDraft(
    userId: string,
    draft: WritingDraftInput
  ): Promise<void>;

  getWritingDrafts(
    userId: string,
    examId: ExamId
  ): Promise<WritingDraft[]>;

  deleteWritingDraft(
    userId: string,
    examId: ExamId,
    taskId: string
  ): Promise<void>;

  // QUESTIONS

  getQuestions(
    examId: ExamId
  ): Promise<PracticeQuestion[]>;

  getModuleQuestions(
    examId: ExamId,
    module: string
  ): Promise<PracticeQuestion[]>;

  // ANSWERS

  saveAnswer(
    userId: string,
    questionId: string,
    selectedAnswer: number,
    isCorrect: boolean,
    metadata?: AnswerMetadata
  ): Promise<void>;

  // ACTIVITY HISTORY

  saveActivitySession(
    userId: string,
    session: ActivitySessionInput
  ): Promise<string>;

  getActivityHistory(
    userId: string,
    examId: ExamId,
    module?: string
  ): Promise<ActivitySession[]>;

  savePracticeSession(
    userId: string,
    session: ActivitySessionInput,
    questions: PracticeSessionQuestionInput[]
  ): Promise<string>;

  getPracticeSessionQuestions(
    userId: string,
    sessionId: string
  ): Promise<PracticeSessionQuestion[]>;

  deleteActivitySession(
    userId: string,
    sessionId: string
  ): Promise<void>;

  // GENERAL PROGRESS

  getProgress(
    userId: string
  ): Promise<ProgressSummary>;
}
 

import type { ExamId, YokdilField } from "./index";

/**
 * AkademikDil ortak içerik modeli.
 * Bütün öğrenme modülleri bu veri standardını kullanır.
 */

export type ContentModule =
  | "VOCABULARY"
  | "GRAMMAR"
  | "READING"
  | "LISTENING"
  | "WRITING"
  | "PRACTICE";

export type ContentLevel =
  | "A1"
  | "A2"
  | "B1"
  | "B2"
  | "C1"
  | "C2"
  | "UNKNOWN";

export type ContentStatus =
  | "DRAFT"
  | "PENDING_REVIEW"
  | "APPROVED"
  | "PUBLISHED"
  | "REJECTED"
  | "ARCHIVED";

export type ContentSourceType =
  | "PDF"
  | "DOCUMENT"
  | "AUDIO"
  | "MANUAL"
  | "AI_GENERATED"
  | "IMPORTED";

export type ContentLanguage = "tr" | "en" | "mixed";

export interface ContentQuestion {
  id: string;
  question: string;
  options: string[];
  correctAnswer: number;
  explanation: string;
  questionType?: string;
  difficulty?: ContentLevel;
  skill?: ContentModule;
  sourcePage?: number;
}

export interface VocabularyContent {
  word: string;
  meaning: string;
  example: string;
  exampleMeaning: string;
  pronunciation?: string;
  level: ContentLevel;
  partOfSpeech?: string;
  synonyms?: string[];
  antonyms?: string[];
  unit?: string;
  questions?: ContentQuestion[];
}

export interface ReadingContent {
  passage: string;
  title: string;
  paragraphs?: string[];
  wordCount?: number;
  estimatedMinutes?: number;
  vocabulary?: VocabularyContent[];
  questions: ContentQuestion[];
}

export interface ListeningContent {
  title: string;
  transcript?: string;
  audioUrl?: string;
  audioStoragePath?: string;
  durationSeconds?: number;
  questions: ContentQuestion[];
  vocabulary?: VocabularyContent[];
}

export interface WritingContent {
  title: string;
  description: string;
  instructions: string[];
  prompt?: string;
  sampleAnswer?: string;
  evaluationCriteria?: string[];
  level: ContentLevel;
}

export interface GrammarContent {
  topic: string;
  explanation: string;
  summary?: string;
  examples: {
    english: string;
    turkish: string;
    note?: string;
  }[];
  questions: ContentQuestion[];
}

export interface PracticeContent {
  title: string;
  description?: string;
  questions: ContentQuestion[];
  durationMinutes?: number;
  examSection?: string;
}

export type ModuleContent =
  | VocabularyContent[]
  | ReadingContent
  | ListeningContent
  | WritingContent
  | GrammarContent
  | PracticeContent;

export interface ContentAIAnalysis {
  analyzed: boolean;
  model?: string;
  confidence?: number;
  suggestedModule?: ContentModule;
  suggestedExam?: ExamId | null;
  suggestedLevel?: ContentLevel;
  suggestedYokdilField?: YokdilField | null;
  detectedModules: ContentModule[];
  warnings: string[];
  analyzedAt?: number;
}

export interface ContentSource {
  type: ContentSourceType;
  fileName?: string;
  fileSize?: number;
  mimeType?: string;
  originalFileName?: string;
  pageCount?: number;
  sourceId?: string;
}

export interface ContentReview {
  reviewedBy?: string;
  reviewedAt?: number;
  rejectionReason?: string;
  adminNotes?: string;
  changesMade?: boolean;
}

export interface ContentItem<T = ModuleContent> {
  id: string;

  title: string;
  description?: string;

  module: ContentModule;
  examId: ExamId | null;
  level: ContentLevel;
  yokdilField: YokdilField | null;
  language: ContentLanguage;

  content: T;

  status: ContentStatus;
  source: ContentSource;
  aiAnalysis: ContentAIAnalysis;
  review: ContentReview;

  tags: string[];
  unit?: string;

  createdBy: string;
  createdAt: number;
  updatedAt: number;
  publishedAt?: number;

  version: number;
  isActive: boolean;
}

export interface ContentLibraryFilters {
  module?: ContentModule;
  examId?: ExamId;
  level?: ContentLevel;
  status?: ContentStatus;
  yokdilField?: YokdilField;
  searchText?: string;
}

export interface ContentApprovalInput {
  contentId: string;
  reviewedBy: string;
  module: ContentModule;
  examId: ExamId | null;
  level: ContentLevel;
  yokdilField: YokdilField | null;
  adminNotes?: string;
}

export interface ContentPublishInput {
  contentId: string;
  publishedBy: string;
}

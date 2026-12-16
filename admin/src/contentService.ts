
import {
  collection,
  doc,
  setDoc,
  getDocs,
  getDoc,
  query,
  where,
  updateDoc,
  deleteDoc,
} from "firebase/firestore";

import { db } from "./firebase";

export type AdminContentStatus =
  | "PENDING_REVIEW"
  | "APPROVED"
  | "PUBLISHED"
  | "REJECTED"
  | "ARCHIVED";

export interface AdminContentItem {
  id: string;
  fileName: string;
  data: Record<string, any>;
  createdAt: string;
  status: AdminContentStatus;
}

const CONTENT_COLLECTION = "contentItems";

const MODULES = [
  "VOCABULARY",
  "GRAMMAR",
  "READING",
  "LISTENING",
  "WRITING",
  "PRACTICE",
] as const;

const LEVELS = ["A1", "A2", "B1", "B2", "C1", "C2", "UNKNOWN"];

const EXAMS = [
  "YDS",
  "YOKDIL",
  "IELTS",
  "TOEFL",
  "YKS_DIL",
  "GENERAL",
];

function isRecord(value: unknown): value is Record<string, any> {
  return (
    typeof value === "object" &&
    value !== null &&
    !Array.isArray(value)
  );
}

function normalizeModule(value: unknown): string | null {
  if (typeof value !== "string") return null;

  const normalized = value.trim().toUpperCase();

  return MODULES.includes(
    normalized as (typeof MODULES)[number]
  )
    ? normalized
    : null;
}

function foldLabel(value: string): string {
  return value
    .trim()
    .toLocaleUpperCase("tr-TR")
    .replace(/İ/g, "I")
    .replace(/Ş/g, "S")
    .replace(/Ğ/g, "G")
    .replace(/Ü/g, "U")
    .replace(/Ö/g, "O")
    .replace(/Ç/g, "C")
    .replace(/[^A-Z0-9]/g, "");
}

function normalizeLevel(value: unknown): string {
  if (typeof value !== "string") return "UNKNOWN";

  const normalized = value.trim().toUpperCase();

  if (LEVELS.includes(normalized)) return normalized;

  const singleLevel = normalized.match(/\b(A1|A2|B1|B2|C1|C2)\b/);
  const hasRange = /[-/]/.test(normalized);

  if (singleLevel && !hasRange) return singleLevel[1];

  const aliases: Record<string, string> = {
    BEGINNER: "A1",
    ELEMENTARY: "A2",
    PREINTERMEDIATE: "A2",
    INTERMEDIATE: "B1",
    UPPERINTERMEDIATE: "B2",
    ADVANCED: "C1",
    PROFICIENCY: "C2",
  };

  return aliases[foldLabel(value)] ?? "UNKNOWN";
}

function normalizeExam(value: unknown): string | null {
  if (typeof value !== "string") return null;

  const compact = foldLabel(value);

  if (!compact) return null;
  if (compact === "YDS") return "YDS";
  if (compact.startsWith("YOKDIL")) return "YOKDIL";
  if (compact === "IELTS" || compact.startsWith("IELTS")) return "IELTS";
  if (compact === "TOEFL" || compact.startsWith("TOEFL")) return "TOEFL";
  if (compact === "YKSDIL" || compact === "YKSDILI") return "YKS_DIL";
  if (
    compact === "GENERAL" ||
    compact === "GENERALENGLISH" ||
    compact === "GENELINGILIZCE"
  ) {
    return "GENERAL";
  }

  return EXAMS.includes(compact) ? compact : null;
}

function normalizeYokdilField(value: unknown): string | null {
  if (typeof value !== "string") return null;

  const compact = foldLabel(value);

  if (
    compact === "SCIENCE" ||
    compact === "FEN" ||
    compact === "FENBILIMLERI" ||
    compact === "SCIENCES"
  ) {
    return "SCIENCE";
  }

  if (
    compact === "HEALTH" ||
    compact === "SAGLIK" ||
    compact === "SAGLIKBILIMLERI" ||
    compact === "MEDICAL" ||
    compact === "TIP"
  ) {
    return "HEALTH";
  }

  if (
    compact === "SOCIAL" ||
    compact === "SOSYAL" ||
    compact === "SOSYALBILIMLER"
  ) {
    return "SOCIAL";
  }

  return null;
}

function normalizeConfidence(value: unknown): number | null {
  if (typeof value !== "number" || !Number.isFinite(value)) {
    return null;
  }

  const normalized = value > 1 ? value / 100 : value;

  return Math.max(0, Math.min(1, normalized));
}

function normalizeStringArray(value: unknown): string[] {
  if (!Array.isArray(value)) return [];

  return value
    .filter((item): item is string => typeof item === "string")
    .map((item) => item.trim())
    .filter(Boolean);
}

function normalizeContentArray(value: unknown): any[] {
  if (Array.isArray(value)) return value;

  if (isRecord(value)) return [value];

  if (typeof value === "string" && value.trim()) {
    return [{ text: value.trim() }];
  }

  return [];
}

function firstText(
  item: Record<string, any>,
  keys: string[]
): string {
  for (const key of keys) {
    const value = item[key];

    if (typeof value === "string" && value.trim()) {
      return value.trim();
    }
  }

  return "";
}

function normalizeVocabularyItem(
  value: unknown
): Record<string, any> {
  if (!isRecord(value)) {
    return {
      word: String(value ?? ""),
      turkishMeaning: "",
      englishMeaning: "",
      englishDefinition: "",
      meaning: "",
      synonyms: [],
      collocations: [],
      examples: [],
      level: "",
      sourcePage: null,
    };
  }

  const word = firstText(value, [
    "word",
    "term",
    "english",
    "vocabulary",
    "expression",
  ]);

  const turkishMeaning = firstText(value, [
    "turkishMeaning",
    "meaningTr",
    "meaning_tr",
    "translation",
    "turkish",
    "trMeaning",
    "meaning",
  ]);

  const englishMeaning = firstText(value, [
    "englishMeaning",
    "englishDefinition",
    "definitionEn",
    "meaningEn",
    "definition",
    "meaning_en",
  ]);

  const sourcePage =
    typeof value.sourcePage === "number"
      ? value.sourcePage
      : typeof value.page === "number"
        ? value.page
        : typeof value.pageNumber === "number"
          ? value.pageNumber
          : null;

  return {
    ...value,
    word,
    turkishMeaning,
    englishMeaning,
    englishDefinition: englishMeaning,
    meaning: turkishMeaning,

    synonyms: normalizeStringArray(value.synonyms),
    collocations: normalizeStringArray(value.collocations),
    examples: normalizeContentArray(value.examples),

    level:
      typeof value.level === "string"
        ? value.level.trim().toUpperCase()
        : "",

    sourcePage,
  };
}

function getTimestamp(value: any): number {
  if (typeof value === "number") return value;

  if (value && typeof value.toMillis === "function") {
    return value.toMillis();
  }

  if (value instanceof Date) {
    return value.getTime();
  }

  return Date.now();
}

function toAdminItem(
  id: string,
  raw: Record<string, any>
): AdminContentItem {
  const timestamp = getTimestamp(raw.createdAt);

  const content = isRecord(raw.content)
    ? raw.content
    : {};

  const validStatuses: AdminContentStatus[] = [
    "PENDING_REVIEW",
    "APPROVED",
    "PUBLISHED",
    "REJECTED",
    "ARCHIVED",
  ];

  const status = validStatuses.includes(raw.status)
    ? raw.status
    : "PENDING_REVIEW";

  return {
    id,
    fileName:
      typeof raw.source?.fileName === "string"
        ? raw.source.fileName
        : "Dosya adı yok",
    data: content,
    createdAt: new Date(timestamp).toLocaleString("tr-TR"),
    status,
  };
}

export async function saveAnalyzedPdf(
  fileName: string,
  data: Record<string, any>,
  createdBy: string
): Promise<AdminContentItem> {
  if (!fileName.trim()) {
    throw new Error("PDF dosya adı bulunamadı.");
  }

  if (!createdBy.trim()) {
    throw new Error("Yönetici bilgisi bulunamadı.");
  }

  if (!isRecord(data)) {
    throw new Error("AI analiz sonucu geçerli bir içerik nesnesi değil.");
  }

  const classification = isRecord(data.classification)
    ? data.classification
    : {};

 const isVocabularyOnly =
  (
    typeof data.documentType === "string"
      ? data.documentType.trim().toUpperCase()
      : ""
  ) === "VOCABULARY_LIST" || (
      normalizeModule(classification.module) === "VOCABULARY" &&
      Array.isArray(data.vocabulary) &&
      data.vocabulary.length > 0 &&
      data.analysisMode === "VOCABULARY"
    );

  const normalizedVocabulary = normalizeContentArray(
    data.vocabulary
  )
    .map(normalizeVocabularyItem)
    .filter((item) => item.word.trim().length > 0);

  if (isVocabularyOnly && normalizedVocabulary.length === 0) {
    throw new Error(
      "PDF dosyasında kaydedilebilecek kelime bulunamadı."
    );
  }

  const primaryModule = isVocabularyOnly
    ? "VOCABULARY"
    : normalizeModule(classification.module);

  const detectedModules = isVocabularyOnly
    ? ["VOCABULARY"]
    : [
        ...new Set(
          normalizeStringArray(data.detectedModules)
            .map(normalizeModule)
            .filter((item): item is string => item !== null)
        ),
      ];

  if (
    primaryModule &&
    !detectedModules.includes(primaryModule)
  ) {
    detectedModules.unshift(primaryModule);
  }

  const module =
    primaryModule ?? detectedModules[0] ?? "UNKNOWN";

  const level = normalizeLevel(classification.level);
  const examId = normalizeExam(classification.examId);

  const yokdilField =
    examId === "YOKDIL"
      ? normalizeYokdilField(classification.yokdilField)
      : null;

  const confidence = normalizeConfidence(
    classification.confidence
  );

  const needsAdminConfirmation =
    classification.needsAdminConfirmation === true ||
    !primaryModule ||
    !examId ||
    level === "UNKNOWN" ||
    confidence === null ||
    confidence < 0.7 ||
    (examId === "YOKDIL" && !yokdilField);

  const normalizedData: Record<string, any> = {
    ...data,

    title:
      typeof data.title === "string" && data.title.trim()
        ? data.title.trim()
        : fileName,

    summary:
      typeof data.summary === "string"
        ? data.summary
        : "",

    documentType: isVocabularyOnly
      ? "VOCABULARY_LIST"
      : data.documentType,

    classification: {
      ...classification,
      examId,
      module,
      level,
      yokdilField,
      confidence,
      needsAdminConfirmation,
    },

    detectedModules,

    vocabulary: normalizedVocabulary,

    reading: isVocabularyOnly
      ? []
      : normalizeContentArray(data.reading),

    listening: isVocabularyOnly
      ? []
      : normalizeContentArray(data.listening),

    writing: isVocabularyOnly
      ? []
      : normalizeContentArray(data.writing),

    writingTasks: isVocabularyOnly
      ? []
      : normalizeContentArray(data.writingTasks),

    questions: isVocabularyOnly
      ? []
      : normalizeContentArray(data.questions),

    grammarTopics: isVocabularyOnly
      ? []
      : normalizeContentArray(data.grammarTopics),

    translationTasks: isVocabularyOnly
      ? []
      : normalizeContentArray(data.translationTasks),

    warnings: normalizeStringArray(data.warnings),

    extraction: isRecord(data.extraction)
      ? data.extraction
      : {
          completed: false,
          isPartial: true,
          notes: "Çıkarım kapsamı belirtilmedi.",
        },
  };

  if (isVocabularyOnly) {
    normalizedData.detectedModules = ["VOCABULARY"];
    normalizedData.classification.module = "VOCABULARY";
    normalizedData.analysisMode = "VOCABULARY";
  }

  const now = Date.now();

  const contentRef = doc(collection(db, CONTENT_COLLECTION));

  const item = {
    id: contentRef.id,

    title: normalizedData.title,
    description: normalizedData.summary,

    module,
    detectedModules: normalizedData.detectedModules,

    examId,
    level,
    yokdilField,

    language: "mixed",

    content: normalizedData,

    status: "PENDING_REVIEW" as AdminContentStatus,

    source: {
      type: "PDF",
      fileName,
      originalFileName: fileName,
    },

    aiAnalysis: {
      analyzed: true,
      analysisMode: isVocabularyOnly
        ? "VOCABULARY"
        : "GENERAL",
      confidence,
      suggestedModule: module,
      suggestedExam: examId,
      suggestedLevel: level,
      suggestedYokdilField: yokdilField,
      detectedModules: normalizedData.detectedModules,
      needsAdminConfirmation,
      warnings: normalizedData.warnings,
      analyzedAt: now,
    },

    review: {
      reviewedBy: null,
      reviewedAt: null,
      adminNotes: "",
    },

    tags: [],
    createdBy,
    createdAt: now,
    updatedAt: now,
    version: 1,
    isActive: false,
  };

  await setDoc(contentRef, item);

  return toAdminItem(contentRef.id, item);
}

export async function getAdminContentByStatus(
  status: AdminContentStatus
): Promise<AdminContentItem[]> {
  const contentQuery = query(
    collection(db, CONTENT_COLLECTION),
    where("status", "==", status)
  );

  const snapshot = await getDocs(contentQuery);

  return snapshot.docs
    .map((item) => toAdminItem(item.id, item.data()))
    .sort((a, b) => {
      const aTime = new Date(a.createdAt).getTime();
      const bTime = new Date(b.createdAt).getTime();

      return bTime - aTime;
    });
}

export async function getPublishedContent(
  module?: string
): Promise<AdminContentItem[]> {
  const contentQuery = query(
    collection(db, CONTENT_COLLECTION),
    where("status", "==", "PUBLISHED"),
    where("isActive", "==", true)
  );

  const snapshot = await getDocs(contentQuery);

  let items = snapshot.docs.map((item) =>
    toAdminItem(item.id, item.data())
  );

  if (module) {
    const normalized = normalizeModule(module);

    if (!normalized) return [];

    items = items.filter((item) => {
      const itemModules = normalizeStringArray(
        item.data.detectedModules
      );

      const primaryModule = normalizeModule(
        item.data.classification?.module
      );

      return (
        primaryModule === normalized ||
        itemModules.includes(normalized)
      );
    });
  }

  return items;
}

export async function updateAdminClassification(
  contentId: string,
  input: {
    examId: string;
    module: string;
    level: string;
    yokdilField?: string | null;
  }
): Promise<void> {
  if (!contentId.trim()) {
    throw new Error("İçerik kimliği bulunamadı.");
  }

  const module = normalizeModule(input.module);
  const examId = normalizeExam(input.examId);
  const level = normalizeLevel(input.level);
  const yokdilField =
    examId === "YOKDIL"
      ? normalizeYokdilField(input.yokdilField)
      : null;

  if (!module || !examId || level === "UNKNOWN") {
    throw new Error(
      "Sınav, modül ve CEFR seviyesi birlikte seçilmelidir."
    );
  }

  if (examId === "YOKDIL" && !yokdilField) {
    throw new Error("YÖKDİL içeriği için alan seçilmelidir.");
  }

  const contentRef = doc(db, CONTENT_COLLECTION, contentId);
  const snapshot = await getDoc(contentRef);

  if (!snapshot.exists()) {
    throw new Error("Sınıflandırılacak içerik bulunamadı.");
  }

  const item = snapshot.data();
  const content = isRecord(item.content) ? { ...item.content } : {};
  const classification = isRecord(content.classification)
    ? { ...content.classification }
    : {};

  const needsAdminConfirmation = false;

  classification.examId = examId;
  classification.module = module;
  classification.level = level;
  classification.yokdilField = yokdilField;
  classification.needsAdminConfirmation = needsAdminConfirmation;

  const detectedModules = Array.isArray(content.detectedModules)
    ? content.detectedModules.filter(
        (value: unknown): value is string => typeof value === "string"
      )
    : [];

  if (!detectedModules.includes(module)) {
    detectedModules.unshift(module);
  }

  content.classification = classification;
  content.detectedModules = detectedModules;

  await updateDoc(contentRef, {
    module,
    examId,
    level,
    yokdilField,
    detectedModules,
    content,
    "aiAnalysis.suggestedModule": module,
    "aiAnalysis.suggestedExam": examId,
    "aiAnalysis.suggestedLevel": level,
    "aiAnalysis.suggestedYokdilField": yokdilField,
    "aiAnalysis.needsAdminConfirmation": needsAdminConfirmation,
    updatedAt: Date.now(),
  });
}

export async function approveAdminContent(
  contentId: string,
  reviewedBy: string
): Promise<void> {
  if (!contentId.trim() || !reviewedBy.trim()) {
    throw new Error("Onay işlemi için içerik ve yönetici bilgisi gerekli.");
  }

  await updateDoc(doc(db, CONTENT_COLLECTION, contentId), {
    status: "APPROVED",
    "review.reviewedBy": reviewedBy,
    "review.reviewedAt": Date.now(),
    "review.adminNotes": "",
    updatedAt: Date.now(),
    isActive: false,
  });
}

export async function publishAdminContent(
  contentId: string
): Promise<void> {
  if (!contentId.trim()) {
    throw new Error("Yayınlanacak içerik kimliği bulunamadı.");
  }

  const contentRef = doc(db, CONTENT_COLLECTION, contentId);
  const snapshot = await getDoc(contentRef);

  if (!snapshot.exists()) {
    throw new Error("Yayınlanacak içerik Firebase'de bulunamadı.");
  }

  const item = snapshot.data();

  if (item.status !== "APPROVED") {
    throw new Error(
      "İçerik önce yönetici tarafından onaylanmalıdır."
    );
  }

  if (
    !normalizeModule(item.module) ||
    !normalizeExam(item.examId) ||
    normalizeLevel(item.level) === "UNKNOWN"
  ) {
    throw new Error(
      "İçeriğin modül, sınav ve seviye bilgileri kontrol edilmeden yayınlanamaz."
    );
  }

  if (
    item.module === "VOCABULARY" &&
    (
      !Array.isArray(item.content?.vocabulary) ||
      item.content.vocabulary.length === 0
    )
  ) {
    throw new Error(
      "Kelime listesinde yayınlanacak kelime bulunamadı."
    );
  }

  const now = Date.now();

  await updateDoc(contentRef, {
    status: "PUBLISHED",
    publishedAt: now,
    isActive: true,
    updatedAt: now,
  });
}

export async function rejectAdminContent(
  contentId: string,
  reviewedBy: string
): Promise<void> {
  await updateDoc(doc(db, CONTENT_COLLECTION, contentId), {
    status: "REJECTED",
    "review.reviewedBy": reviewedBy,
    "review.reviewedAt": Date.now(),
    "review.rejectionReason": "Yönetici tarafından reddedildi.",
    isActive: false,
    updatedAt: Date.now(),
  });
}

export async function archiveAdminContent(
  contentId: string
): Promise<void> {
  await updateDoc(doc(db, CONTENT_COLLECTION, contentId), {
    status: "ARCHIVED",
    isActive: false,
    updatedAt: Date.now(),
  });
}

export async function restoreAdminContent(
  contentId: string
): Promise<void> {
  await updateDoc(doc(db, CONTENT_COLLECTION, contentId), {
    status: "APPROVED",
    isActive: false,
    updatedAt: Date.now(),
  });
}

export async function deleteAdminContent(
  contentId: string
): Promise<void> {
  await deleteDoc(doc(db, CONTENT_COLLECTION, contentId));
}

export async function saveListeningContent(
  audioUrl: string,
  storagePath: string,
  fileName: string,
  createdBy: string
): Promise<AdminContentItem> {
  if (!audioUrl.trim() || !storagePath.trim()) {
    throw new Error("Ses dosyasının Firebase adresi bulunamadı.");
  }

  if (!fileName.trim() || !createdBy.trim()) {
    throw new Error("Dosya adı veya yönetici bilgisi eksik.");
  }

  const now = Date.now();
  const contentRef = doc(collection(db, CONTENT_COLLECTION));

  const transcript =
    "Many people find it difficult to balance their work and personal lives. " +
    "Sarah used to work late every evening. She often felt tired and had little time for her family. " +
    "Last month, she decided to make some changes. She now finishes work at five o'clock and goes for a walk every day. " +
    "She also avoids checking work emails at night. After these changes, Sarah feels healthier and more relaxed. " +
    "She believes that taking breaks can improve both happiness and productivity.";

  const questions = [
    {
      id: "b1-listening-q1",
      question: "Why did Sarah decide to change her routine?",
      options: [
        "She wanted to earn more money.",
        "She felt tired and had little time for her family.",
        "She wanted to change her job.",
        "She wanted to travel."
      ],
      correctAnswer: 1,
      explanation: "Sarah felt tired and had little time for her family."
    },
    {
      id: "b1-listening-q2",
      question: "What does Sarah do after work?",
      options: [
        "She checks her emails.",
        "She watches television.",
        "She goes for a walk.",
        "She studies at the office."
      ],
      correctAnswer: 2,
      explanation: "She finishes work at five and goes for a walk."
    },
    {
      id: "b1-listening-q3",
      question: "What does Sarah believe about taking breaks?",
      options: [
        "They reduce productivity.",
        "They are a waste of time.",
        "They improve happiness and productivity.",
        "They make people tired."
      ],
      correctAnswer: 2,
      explanation: "She believes breaks improve happiness and productivity."
    }
  ];

  const item = {
    id: contentRef.id,
    title: "A Healthy Work-Life Balance",
    description: "B1 level English listening exercise.",
    module: "LISTENING",
    detectedModules: ["LISTENING"],
    examId: "GENERAL",
    level: "B1",
    yokdilField: null,
    language: "en",
    content: {
      title: "A Healthy Work-Life Balance",
      summary: "A B1 listening exercise about work-life balance.",
      listening: [
        {
          id: "b1-work-life-balance",
          title: "A Healthy Work-Life Balance",
          audioUrl,
          transcript,
          questions
        }
      ]
    },
    status: "PENDING_REVIEW" as AdminContentStatus,
    source: {
      type: "AUDIO",
      fileName,
      originalFileName: fileName,
      storagePath
    },
    aiAnalysis: {
      analyzed: false,
      confidence: 1,
      suggestedModule: "LISTENING",
      suggestedExam: "GENERAL",
      suggestedLevel: "B1",
      needsAdminConfirmation: false,
      analyzedAt: now
    },
    review: {
      reviewedBy: null,
      reviewedAt: null,
      adminNotes: ""
    },
    tags: ["B1", "LISTENING", "WORK-LIFE-BALANCE"],
    createdBy,
    createdAt: now,
    updatedAt: now,
    version: 1,
    isActive: false
  };

  await setDoc(contentRef, item);

  return toAdminItem(contentRef.id, item);
}
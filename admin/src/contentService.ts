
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

export interface AdminClassification {
  examId: string;
  module: string;
  level: string;
  yokdilField: string | null;
  confirmed: boolean;
  confirmedBy: string;
  confirmedAt: number;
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
  return typeof value === "object" && value !== null && !Array.isArray(value);
}

function normalizeModule(value: unknown): string | null {
  if (typeof value !== "string") return null;

  const normalized = value.trim().toUpperCase();

  return MODULES.includes(normalized as (typeof MODULES)[number])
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

  const match = normalized.match(
    /(?:^|[^A-Z0-9])(A1|A2|B1|B2|C1|C2)(?:$|[^A-Z0-9])/
  );

  if (match) return match[1];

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

function resolveLevel(...values: unknown[]): string {
  for (const value of values) {
    const level = normalizeLevel(value);
    if (level !== "UNKNOWN") return level;
  }

  return "UNKNOWN";
}

function normalizeExam(value: unknown): string | null {
  if (typeof value !== "string") return null;

  const compact = foldLabel(value);

  if (!compact) return null;
  if (compact === "YDS") return "YDS";
  if (compact.startsWith("YOKDIL")) return "YOKDIL";
  if (compact.startsWith("IELTS")) return "IELTS";
  if (compact.startsWith("TOEFL")) return "TOEFL";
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

function normalizeVocabularyItem(value: unknown): Record<string, any> {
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
    level: resolveLevel(value.level),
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
  const content = isRecord(raw.content) ? raw.content : {};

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
    data: {
      ...content,

      // Admin ekranı hem AI önerisini hem admin kararını okuyabilir.
      examId: raw.examId ?? content.examId ?? null,
      module: raw.module ?? content.module ?? null,
      level: raw.level ?? content.level ?? "UNKNOWN",
      yokdilField: raw.yokdilField ?? content.yokdilField ?? null,

      aiAnalysis: raw.aiAnalysis ?? null,
      adminClassification: raw.adminClassification ?? null,
    },
    createdAt: new Date(timestamp).toLocaleString("tr-TR"),
    status,
  };
}

export async function saveAnalyzedPdf(
  fileName: string,
  data: Record<string, any>,
  createdBy: string,
  analysisMode: "GENERAL" | "VOCABULARY" = "GENERAL"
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
    analysisMode === "VOCABULARY" ||
    (
      typeof data.documentType === "string" &&
      data.documentType.trim().toUpperCase() === "VOCABULARY_LIST"
    );

  const normalizedVocabulary = normalizeContentArray(data.vocabulary)
    .map(normalizeVocabularyItem)
    .filter((item) => item.word.trim().length > 0);

  if (isVocabularyOnly && normalizedVocabulary.length === 0) {
    throw new Error("PDF dosyasında kaydedilebilecek kelime bulunamadı.");
  }

  const primaryModule = isVocabularyOnly
    ? "VOCABULARY"
    : normalizeModule(classification.module ?? data.module);

  const detectedModules = isVocabularyOnly
    ? ["VOCABULARY"]
    : [
        ...new Set(
          normalizeStringArray(data.detectedModules)
            .map(normalizeModule)
            .filter((item): item is string => item !== null)
        ),
      ];

  if (primaryModule && !detectedModules.includes(primaryModule)) {
    detectedModules.unshift(primaryModule);
  }

  const module = primaryModule ?? detectedModules[0] ?? "UNKNOWN";

  const level = resolveLevel(
    classification.level,
    data.level,
    data.cefrLevel,
    data.suggestedLevel,
    data.detectedLevel,
    normalizedVocabulary.find((item) => item.level !== "UNKNOWN")?.level
  );

  const examId = normalizeExam(
    classification.examId ?? data.examId ?? data.exam
  );

  const yokdilField =
    examId === "YOKDIL"
      ? normalizeYokdilField(
          classification.yokdilField ?? data.yokdilField
        )
      : null;

  const confidence = normalizeConfidence(classification.confidence);

  const needsAdminConfirmation =
    classification.needsAdminConfirmation === true ||
    !primaryModule ||
    !examId ||
    level === "UNKNOWN" ||
    confidence === null ||
    confidence < 0.7 ||
    (examId === "YOKDIL" && !yokdilField);

  const normalizedClassification = {
    ...classification,
    examId,
    module,
    level,
    yokdilField,
    confidence,
    needsAdminConfirmation,
  };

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
    level,
    examId,
    module,
    yokdilField,
    documentType: isVocabularyOnly
      ? "VOCABULARY_LIST"
      : data.documentType,
    classification: normalizedClassification,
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

    // Bunlar başlangıçta AI önerisidir.
    // Admin kaydettiğinde son sınıflandırma alanları güncellenir.
    module,
    detectedModules: normalizedData.detectedModules,
    examId,
    level,
    yokdilField,

    language: "mixed",
    content: normalizedData,

    // Admin henüz son sınıflandırmayı onaylamadı.
    adminClassification: null,

    status: "PENDING_REVIEW" as AdminContentStatus,

    source: {
      type: "PDF",
      fileName,
      originalFileName: fileName,
    },

    // AI önerileri burada korunur.
    aiAnalysis: {
      analyzed: true,
      analysisMode: isVocabularyOnly ? "VOCABULARY" : "GENERAL",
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
      const itemModules = normalizeStringArray(item.data.detectedModules);
      const primaryModule = normalizeModule(item.data.module);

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
    confirmedBy?: string;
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
      "Sınav, modül ve CEFR seviyesi ayrı ayrı seçilmelidir."
    );
  }

  if (examId === "YOKDIL" && !yokdilField) {
    throw new Error(
      "YÖKDİL içeriği için Fen, Sağlık veya Sosyal alanı seçilmelidir."
    );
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

  // Adminin kararı, AI önerisinden ayrı saklanır.
  const confirmedAt = Date.now();

  const adminClassification: AdminClassification = {
    examId,
    module,
    level,
    yokdilField,
    confirmed: true,
    confirmedBy: input.confirmedBy?.trim() || "admin",
    confirmedAt,
  };

  classification.examId = examId;
  classification.module = module;
  classification.level = level;
  classification.yokdilField = yokdilField;
  classification.needsAdminConfirmation = false;

  content.level = level;
  content.examId = examId;
  content.module = module;
  content.yokdilField = yokdilField;
  content.classification = classification;

  // Tek modülün içeriğini bu sınıflandırmaya bağla.
  // Farklı sınavlar için ayrı contentItems oluşturulur.
  const detectedModules = [module];
  content.detectedModules = detectedModules;

  await updateDoc(contentRef, {
    module,
    examId,
    level,
    yokdilField,
    detectedModules,
    content,
    adminClassification,

    // aiAnalysis.suggested... alanlarına dokunmuyoruz.
    updatedAt: confirmedAt,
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
    throw new Error("İçerik önce yönetici tarafından onaylanmalıdır.");
  }

  const adminClassification = item.adminClassification;

  if (
    !isRecord(adminClassification) ||
    adminClassification.confirmed !== true
  ) {
    throw new Error(
      "İçerik yayınlanmadan önce yönetici sınav, modül ve seviyeyi kaydetmelidir."
    );
  }

  const module = normalizeModule(adminClassification.module);
  const examId = normalizeExam(adminClassification.examId);
  const level = normalizeLevel(adminClassification.level);

  const yokdilField =
    examId === "YOKDIL"
      ? normalizeYokdilField(adminClassification.yokdilField)
      : null;

  if (!module || !examId || level === "UNKNOWN") {
    throw new Error(
      "Yöneticinin seçtiği sınav, modül ve seviye bilgileri geçersiz."
    );
  }

  if (examId === "YOKDIL" && !yokdilField) {
    throw new Error(
      "YÖKDİL içeriği yayınlanmadan önce Fen, Sağlık veya Sosyal alanı seçilmelidir."
    );
  }

  if (
    module === "VOCABULARY" &&
    (
      !Array.isArray(item.content?.vocabulary) ||
      item.content.vocabulary.length === 0
    )
  ) {
    throw new Error("Kelime listesinde yayınlanacak kelime bulunamadı.");
  }

  const now = Date.now();

  await updateDoc(contentRef, {
    // Yayın anında adminin onayladığı sınıflandırma esas alınır.
    module,
    examId,
    level,
    yokdilField,
    detectedModules: [module],

    "content.module": module,
    "content.examId": examId,
    "content.level": level,
    "content.yokdilField": yokdilField,
    "content.detectedModules": [module],
    "content.classification.module": module,
    "content.classification.examId": examId,
    "content.classification.level": level,
    "content.classification.yokdilField": yokdilField,
    "content.classification.needsAdminConfirmation": false,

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

/**
 * Ses dosyasını Firebase'e kaydeder.
 * Burada örnek/demonstrasyon transcript veya soru üretilmez.
 * İçerik yönetici tarafından gerçek metin ve sorularla tamamlanmalıdır.
 */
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

  const title = fileName.replace(/\.[^/.]+$/, "");

  const item = {
    id: contentRef.id,
    title,
    description: "Yönetici tarafından sınıflandırılmayı bekleyen dinleme içeriği.",
    module: "LISTENING",
    detectedModules: ["LISTENING"],
    examId: "GENERAL",
    level: "UNKNOWN",
    yokdilField: null,
    language: "en",

    content: {
      title,
      summary: "",
      level: "UNKNOWN",
      examId: "GENERAL",
      module: "LISTENING",
      classification: {
        level: "UNKNOWN",
        examId: "GENERAL",
        module: "LISTENING",
        yokdilField: null,
        needsAdminConfirmation: true,
      },
      listening: [
        {
          id: contentRef.id,
          title,
          audioUrl,
          transcript: "",
          questions: [],
        },
      ],
    },

    adminClassification: null,

    status: "PENDING_REVIEW" as AdminContentStatus,

    source: {
      type: "AUDIO",
      fileName,
      originalFileName: fileName,
      storagePath,
    },

    aiAnalysis: {
      analyzed: false,
      confidence: null,
      suggestedModule: "LISTENING",
      suggestedExam: null,
      suggestedLevel: null,
      suggestedYokdilField: null,
      needsAdminConfirmation: true,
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


import { auth } from "../config/firebase";

const AI_SERVER_URL =
  "http://192.168.1.105:5001/akademikdiluygulamasi/us-central1";

type AIResponse<T = any> = {
  success: boolean;
  message?: string;
  data?: T;
};

export interface WritingEvaluation {
  score: number;
  overallFeedback: string;
  criteria: {
    grammar: { score: number; feedback: string };
    vocabulary: { score: number; feedback: string };
    sentenceStructure: { score: number; feedback: string };
    taskAchievement: { score: number; feedback: string };
    coherence: { score: number; feedback: string };
  };
  strengths: string[];
  improvements: string[];
  grammarErrors: {
    original: string;
    correction: string;
    explanation: string;
  }[];
  vocabularySuggestions: {
    original: string;
    suggestion: string;
    explanation: string;
  }[];
  correctedSentences: {
    original: string;
    corrected: string;
    explanation: string;
  }[];
}

async function readServerResponse<T = any>(
  response: Response
): Promise<AIResponse<T>> {
  const responseText = await response.text();

  let result: AIResponse<T>;

  try {
    result = JSON.parse(responseText);
  } catch {
    throw new Error(
      `Sunucu geçerli JSON yanıtı vermedi. HTTP: ${response.status}`
    );
  }

  if (!response.ok) {
    throw new Error(
      result?.message || `Sunucu hatası. HTTP: ${response.status}`
    );
  }

  return result;
}

async function getStudentAuthHeaders() {
  const currentUser = auth.currentUser;

  if (!currentUser) {
    throw new Error(
      "Bu işlemi gerçekleştirmek için önce giriş yapmalısın."
    );
  }

  const token = await currentUser.getIdToken();

  return {
    "Content-Type": "application/json",
    Authorization: `Bearer ${token}`,
  };
}

function asScore(value: unknown): number {
  const numeric = Number(value);
  if (!Number.isFinite(numeric)) return 0;
  return Math.max(0, Math.min(100, Math.round(numeric)));
}

function asStringList(value: unknown): string[] {
  return Array.isArray(value)
    ? value.filter((item): item is string => typeof item === "string")
    : [];
}

function criterionFrom(
  value: unknown
): { score: number; feedback: string } {
  if (typeof value === "number") {
    return { score: asScore(value), feedback: "" };
  }

  if (value && typeof value === "object") {
    const record = value as Record<string, unknown>;
    return {
      score: asScore(record.score),
      feedback: typeof record.feedback === "string" ? record.feedback : "",
    };
  }

  return { score: 0, feedback: "" };
}

function correctionList(value: unknown): WritingEvaluation["correctedSentences"] {
  if (!Array.isArray(value)) return [];

  return value.flatMap((item) => {
    if (!item || typeof item !== "object") return [];

    const record = item as Record<string, unknown>;
    const original = typeof record.original === "string" ? record.original : "";
    const corrected =
      (typeof record.corrected === "string" && record.corrected) ||
      (typeof record.correction === "string" && record.correction) ||
      "";
    const explanation =
      typeof record.explanation === "string" ? record.explanation : "";

    if (!original && !corrected) return [];

    return [{ original, corrected, explanation }];
  });
}

function normalizeWritingEvaluation(
  raw: Record<string, unknown>
): WritingEvaluation {
  const criteria =
    raw.criteria && typeof raw.criteria === "object"
      ? (raw.criteria as Record<string, unknown>)
      : {};

  const corrections = correctionList(
    raw.correctedSentences ?? raw.corrections
  );

  return {
    score: asScore(raw.score),
    overallFeedback:
      typeof raw.overallFeedback === "string" ? raw.overallFeedback : "",
    criteria: {
      grammar: criterionFrom(criteria.grammar ?? criteria.grammaticalAccuracy),
      vocabulary: criterionFrom(criteria.vocabulary ?? criteria.lexicalResource),
      sentenceStructure: criterionFrom(
        criteria.sentenceStructure ?? criteria.grammaticalAccuracy
      ),
      taskAchievement: criterionFrom(criteria.taskAchievement),
      coherence: criterionFrom(criteria.coherence ?? criteria.coherenceCohesion),
    },
    strengths: asStringList(raw.strengths),
    improvements: asStringList(raw.improvements),
    grammarErrors: Array.isArray(raw.grammarErrors)
      ? raw.grammarErrors.flatMap((item) => {
          if (!item || typeof item !== "object") return [];
          const record = item as Record<string, unknown>;
          const original =
            typeof record.original === "string" ? record.original : "";
          const correction =
            typeof record.correction === "string" ? record.correction : "";
          const explanation =
            typeof record.explanation === "string" ? record.explanation : "";
          if (!original && !correction) return [];
          return [{ original, correction, explanation }];
        })
      : [],
    vocabularySuggestions: Array.isArray(raw.vocabularySuggestions)
      ? raw.vocabularySuggestions.flatMap((item) => {
          if (!item || typeof item !== "object") return [];
          const record = item as Record<string, unknown>;
          const original =
            typeof record.original === "string" ? record.original : "";
          const suggestion =
            typeof record.suggestion === "string" ? record.suggestion : "";
          const explanation =
            typeof record.explanation === "string" ? record.explanation : "";
          if (!original && !suggestion) return [];
          return [{ original, suggestion, explanation }];
        })
      : [],
    correctedSentences: corrections,
  };
}

async function postAuthenticated<T = any>(
  endpoint: string,
  params: Record<string, unknown>
): Promise<T> {
  const headers = await getStudentAuthHeaders();

  const response = await fetch(`${AI_SERVER_URL}/${endpoint}`, {
    method: "POST",
    headers,
    body: JSON.stringify(params),
  });

  const result = await readServerResponse<T>(response);

  if (!result.success || result.data === undefined || result.data === null) {
    throw new Error(
      result.message || "Yapay zekâ işlemi tamamlanamadı."
    );
  }

  return result.data;
}

export const aiService = {
  async healthCheck() {
    try {
      const response = await fetch(`${AI_SERVER_URL}/healthCheck`);
      return await readServerResponse(response);
    } catch (error) {
      console.error("AI Server Error:", error);
      throw new Error(
        error instanceof Error
          ? error.message
          : "AI sunucusuna bağlanılamadı."
      );
    }
  },

  async generateLearningContent(params: {
    exam: string;
    level: string;
    module: string;
    topic: string;
    task: string;
  }) {
    try {
      if (
        !params.exam?.trim() ||
        !params.level?.trim() ||
        !params.module?.trim() ||
        !params.topic?.trim() ||
        !params.task?.trim()
      ) {
        throw new Error(
          "Sınav, seviye, modül, konu ve görev bilgileri gereklidir."
        );
      }

      return await postAuthenticated(
        "generateLearningContent",
        params
      );
    } catch (error) {
      console.error("AI Content Generation Error:", error);
      throw new Error(
        error instanceof Error
          ? error.message
          : "Yapay zekâ içeriği oluşturulamadı."
      );
    }
  },

  async generateReadingTest(params: {
    passage: string;
    level: string;
    exam?: string;
    questionCount?: number; //sayı sınırlama buraya koyabilersinn
  }) {
    try {
      if (!params.passage?.trim()) {
        throw new Error("Test oluşturmak için okuma metni gerekli.");
      }

      if (!params.level?.trim()) {
        throw new Error("Öğrenci seviyesi gerekli.");
      }

      return await postAuthenticated(
        "generateReadingTest",
        params
      );
    } catch (error) {
      console.error("Reading Test Generation Error:", error);
      throw new Error(
        error instanceof Error
          ? error.message
          : "Reading testi oluşturulamadı."
      );
    }
  },

  async generateReadingVocabulary(params: {
    passage: string;
    level: string;
  }) {
    try {
      if (!params.passage?.trim()) {
        throw new Error(
          "Kelime listesi oluşturmak için okuma metni gerekli."
        );
      }

      if (!params.level?.trim()) {
        throw new Error("Öğrenci seviyesi gerekli.");
      }

      return await postAuthenticated(
        "generateReadingVocabulary",
        params
      );
    } catch (error) {
      console.error("Reading Vocabulary Generation Error:", error);
      throw new Error(
        error instanceof Error
          ? error.message
          : "Önemli kelimeler çıkarılamadı."
      );
    }
  },

  async generateWritingEvaluation(params: {
    exam: string;
    level: string;
    taskTitle: string;
    taskPrompt: string;
    instructions?: string;
    answer: string;
    language?: "tr" | "en";
  }): Promise<WritingEvaluation> {
    try {
      if (
        !params.exam?.trim() ||
        !params.level?.trim() ||
        !params.taskTitle?.trim() ||
        !params.answer?.trim()
      ) {
        throw new Error(
          "Sınav, seviye, görev başlığı ve öğrencinin yazdığı cevap gereklidir."
        );
      }

      if (params.answer.trim().length < 10) {
        throw new Error(
          "Değerlendirme için cevabın en az 10 karakter olması gerekir."
        );
      }

      const raw = await postAuthenticated<Record<string, unknown>>(
        "generateWritingEvaluation",
        {
          ...params,
          answer: params.answer.trim(),
          language: params.language === "en" ? "en" : "tr",
        }
      );

      return normalizeWritingEvaluation(raw);
    } catch (error) {
      console.error("Writing Evaluation Error:", error);
      throw new Error(
        error instanceof Error
          ? error.message
          : "Writing değerlendirmesi yapılamadı."
      );
    }
  },
};

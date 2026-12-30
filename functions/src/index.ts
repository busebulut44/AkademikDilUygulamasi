
import { onRequest } from "firebase-functions/v2/https";
import { defineSecret } from "firebase-functions/params";
import * as logger from "firebase-functions/logger";

import {
  getApp,
  getApps,
  initializeApp,
} from "firebase-admin/app";

import {
  getAuth,
  type DecodedIdToken,
} from "firebase-admin/auth";

import { GoogleGenAI } from "@google/genai";

// ======================================================
// FIREBASE ADMIN
// ======================================================

const adminApp =
  getApps().length > 0 ? getApp() : initializeApp();

const adminAuth = getAuth(adminApp);

// ======================================================
// GEMINI
// ======================================================

const geminiApiKey = defineSecret("GEMINI_API_KEY");

const AI_MODELS = [
  "gemini-3.5-flash-lite",
  "gemini-3.1-flash-lite",
];

// ======================================================
// YARDIMCI FONKSİYONLAR
// ======================================================

function isObject(value: unknown): value is Record<string, any> {
  return (
    typeof value === "object" &&
    value !== null &&
    !Array.isArray(value)
  );
}

function asArray(value: unknown): any[] {
  return Array.isArray(value) ? value : [];
}

function asText(value: unknown): string {
  return typeof value === "string" ? value.trim() : "";
}

function addWarning(warnings: string[], message: string) {
  if (!warnings.includes(message)) {
    warnings.push(message);
  }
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

function canonicalExam(value: unknown): string | null {
  const compact = foldLabel(asText(value));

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

  return null;
}

function canonicalLevel(value: unknown): string {
  const raw = asText(value).toUpperCase();

  const levels = [
    "A1",
    "A2",
    "B1",
    "B2",
    "C1",
    "C2",
    "UNKNOWN",
  ];

  if (levels.includes(raw)) return raw;

  const match = raw.match(/\b(A1|A2|B1|B2|C1|C2)\b/);

  if (match && !/[-/]/.test(raw)) {
    return match[1];
  }

  const aliases: Record<string, string> = {
    BEGINNER: "A1",
    ELEMENTARY: "A2",
    PREINTERMEDIATE: "A2",
    INTERMEDIATE: "B1",
    UPPERINTERMEDIATE: "B2",
    ADVANCED: "C1",
    PROFICIENCY: "C2",
  };

  return aliases[foldLabel(raw)] ?? "UNKNOWN";
}

function canonicalYokdilField(value: unknown): string | null {
  const compact = foldLabel(asText(value));

  if (
    compact === "SCIENCE" ||
    compact === "FEN" ||
    compact === "FENBILIMLERI"
  ) {
    return "SCIENCE";
  }

  if (
    compact === "HEALTH" ||
    compact === "SAGLIK" ||
    compact === "SAGLIKBILIMLERI" ||
    compact === "MEDICAL"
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

function normalizeExamIds(value: unknown): string[] {
  const values = Array.isArray(value) ? value : [];

  const normalized = values
    .map((item) => canonicalExam(item))
    .filter((item): item is string => item !== null);

  return [...new Set(normalized)];
}

function normalizeConfidence(value: unknown): number {
  const numeric = Number(value);

  if (!Number.isFinite(numeric)) return 0;

  return Math.max(0, Math.min(1, numeric));
}

// ======================================================
// KELİME SINIFLANDIRMASI
// Her kelimenin sınav uygunluğu ayrı değerlendirilir.
// ======================================================

function normalizeVocabularyClassification(item: any) {
  const examIds = normalizeExamIds(item.examIds);

  const level = canonicalLevel(item.level);

  const yokdilField = examIds.includes("YOKDIL")
    ? canonicalYokdilField(item.yokdilField)
    : null;

  const confidence = normalizeConfidence(
    item.classificationConfidence
  );

  const classificationReason = asText(
    item.classificationReason
  );

  const needsAdminConfirmation =
    item.needsAdminConfirmation === true ||
    examIds.length === 0 ||
    confidence < 0.7 ||
    level === "UNKNOWN" ||
    (
      examIds.includes("YOKDIL") &&
      yokdilField === null
    );

  return {
    examIds,
    level,
    yokdilField,
    classificationConfidence: confidence,
    classificationReason,
    needsAdminConfirmation,
  };
}

// ======================================================
// VOCABULARY NORMALIZATION
// ======================================================

function normalizeVocabulary(items: any[]): any[] {
  const uniqueItems = new Map<string, any>();

  for (const item of items) {
    if (typeof item === "string" && item.trim()) {
      const word = item.trim();
      const key = word.toLocaleLowerCase("en");

      if (!uniqueItems.has(key)) {
        uniqueItems.set(key, {
          word,
          meaning: null,
          turkishMeaning: null,
          englishMeaning: null,
          synonyms: [],
          collocations: [],
          examples: [],
          level: "UNKNOWN",
          sourcePage: null,
          examIds: [],
          yokdilField: null,
          classificationConfidence: 0,
          classificationReason: "",
          needsAdminConfirmation: true,
        });
      }

      continue;
    }

    if (!isObject(item)) continue;

    const word =
      asText(item.word) ||
      asText(item.term) ||
      asText(item.expression);

    if (!word) continue;

    const key = word.toLocaleLowerCase("en").trim();

    const turkishMeaning =
      asText(item.turkishMeaning) ||
      asText(item.meaningTr) ||
      asText(item.meaning);

    const englishMeaning =
      asText(item.englishMeaning) ||
      asText(item.definition) ||
      asText(item.englishDefinition);

    const classification =
      normalizeVocabularyClassification(item);

    const normalized = {
      ...item,
      word,

      meaning: turkishMeaning || null,
      turkishMeaning: turkishMeaning || null,
      englishMeaning: englishMeaning || null,

      synonyms: asArray(item.synonyms).filter(
        (value) => typeof value === "string"
      ),

      collocations: asArray(item.collocations).filter(
        (value) => typeof value === "string"
      ),

      examples: asArray(item.examples).filter(
        (value) =>
          typeof value === "string" || isObject(value)
      ),

      ...classification,

      sourcePage:
        typeof item.sourcePage === "number"
          ? item.sourcePage
          : typeof item.page === "number"
            ? item.page
            : null,
    };

    const existing = uniqueItems.get(key);

    if (!existing) {
      uniqueItems.set(key, normalized);
      continue;
    }

    existing.meaning ||= normalized.meaning;
    existing.turkishMeaning ||= normalized.turkishMeaning;
    existing.englishMeaning ||= normalized.englishMeaning;

    if (
      existing.level === "UNKNOWN" &&
      normalized.level !== "UNKNOWN"
    ) {
      existing.level = normalized.level;
    }

    existing.sourcePage ??= normalized.sourcePage;

    existing.synonyms = Array.from(
      new Set([
        ...existing.synonyms,
        ...normalized.synonyms,
      ])
    );

    existing.collocations = Array.from(
      new Set([
        ...existing.collocations,
        ...normalized.collocations,
      ])
    );

    const exampleKeys = new Set(
      existing.examples.map((value: any) => JSON.stringify(value))
    );

    for (const example of normalized.examples) {
      const exampleKey = JSON.stringify(example);

      if (!exampleKeys.has(exampleKey)) {
        existing.examples.push(example);
        exampleKeys.add(exampleKey);
      }
    }

    // Yinelenen kelimelerde sınav önerilerini birleştir.
    existing.examIds = [
      ...new Set([
        ...existing.examIds,
        ...normalized.examIds,
      ]),
    ];

    if (!existing.yokdilField && normalized.yokdilField) {
      existing.yokdilField = normalized.yokdilField;
    }

    existing.classificationConfidence = Math.max(
      existing.classificationConfidence,
      normalized.classificationConfidence
    );

    existing.classificationReason ||= normalized.classificationReason;

    existing.needsAdminConfirmation =
      existing.needsAdminConfirmation ||
      normalized.needsAdminConfirmation ||
      existing.examIds.length === 0 ||
      existing.classificationConfidence < 0.7 ||
      (
        existing.examIds.includes("YOKDIL") &&
        !existing.yokdilField
      );
  }

  return Array.from(uniqueItems.values());
}

// ======================================================
// GENEL YARDIMCILAR
// ======================================================

function stableStringify(value: any): string {
  if (Array.isArray(value)) {
    return `[${value.map(stableStringify).join(",")}]`;
  }

  if (isObject(value)) {
    const entries = Object.keys(value)
      .filter(
        (key) =>
          key !== "sourcePage" &&
          key !== "page"
      )
      .sort()
      .map(
        (key) =>
          `${JSON.stringify(key)}:${stableStringify(value[key])}`
      );

    return `{${entries.join(",")}}`;
  }

  return JSON.stringify(value);
}

function deduplicateRecords(
  items: any[],
  identityFields: string[]
): any[] {
  const seen = new Set<string>();
  const result: any[] = [];

  for (const item of items) {
    if (!isObject(item)) continue;

    let identity = "";

    for (const field of identityFields) {
      const value = item[field];

      if (
        typeof value === "string" &&
        value.trim().length > 0
      ) {
        identity += `|${field}:${value
          .trim()
          .toLocaleLowerCase("en")}`;
      }
    }

    if (!identity) {
      identity = stableStringify(item);
    }

    if (seen.has(identity)) continue;

    seen.add(identity);
    result.push(item);
  }

  return result;
}

function parseModelJson(content: string): any {
  const cleaned = content
    .trim()
    .replace(/^```json\s*/i, "")
    .replace(/^```\s*/i, "")
    .replace(/```$/i, "")
    .trim();

  try {
    return JSON.parse(cleaned);
  } catch {
    const start = cleaned.indexOf("{");
    const end = cleaned.lastIndexOf("}");

    if (start >= 0 && end > start) {
      return JSON.parse(cleaned.slice(start, end + 1));
    }

    throw new Error(
      "PDF analiz sonucu geçerli JSON formatında değil."
    );
  }
}

// ======================================================
// PDF GENEL SINIFLANDIRMA
// ======================================================

function normalizeClassification(classification: any) {
  const supportedModules = [
    "VOCABULARY",
    "GRAMMAR",
    "READING",
    "LISTENING",
    "WRITING",
    "PRACTICE",
  ];

  const result = isObject(classification)
    ? { ...classification }
    : {};

  const module = asText(result.module).toUpperCase();

  result.module = supportedModules.includes(module)
    ? module
    : null;

  result.examId = canonicalExam(result.examId);
  result.level = canonicalLevel(result.level);

  if (
    typeof result.confidence !== "number" ||
    !Number.isFinite(result.confidence)
  ) {
    result.confidence = 0;
  } else {
    result.confidence = Math.max(
      0,
      Math.min(1, result.confidence)
    );
  }

  result.yokdilField =
    result.examId === "YOKDIL"
      ? canonicalYokdilField(result.yokdilField)
      : null;

  if (
    !result.module ||
    !result.examId ||
    result.level === "UNKNOWN" ||
    result.needsAdminConfirmation === true
  ) {
    result.needsAdminConfirmation = true;
  } else {
    result.needsAdminConfirmation = false;
  }

  result.reason = asText(result.reason);

  return result;
}

// ======================================================
// ORTAK GEMINI JSON ÜRETİMİ
// ======================================================

async function generateGeminiJson(
  prompt: string,
  temperature: number = 0.5
): Promise<any> {
  const apiKey = geminiApiKey.value();

  if (!apiKey) {
    throw new Error("GEMINI_API_KEY bulunamadı.");
  }

  const ai = new GoogleGenAI({ apiKey });

  let lastError: unknown;

  for (const model of AI_MODELS) {
    try {
      //Reading önemli kelimeleri oluşturma
      const result = await ai.models.generateContent({
        model,
        contents: prompt,
        config: {
          responseMimeType: "application/json",
          temperature,
          maxOutputTokens: 8192,
        },
      });

      if (!result.text) {
        throw new Error("Gemini boş yanıt döndürdü.");
      }

      return parseModelJson(result.text);
    } catch (error) {
      lastError = error;

      const message =
        error instanceof Error
          ? error.message
          : String(error);

      logger.error(`${model} üretim hatası:`, error);

      const unavailable =
        message.includes("503") ||
        message.includes("UNAVAILABLE") ||
        message.toLowerCase().includes("high demand");

      if (!unavailable) {
        throw error;
      }

      logger.warn(
        `${model} yoğun. Yedek model denenecek.`
      );
    }
  }

  throw lastError ?? new Error("Gemini yanıt veremedi.");
}

// ======================================================
// ÖĞRENCİ OTURUM KONTROLÜ
// ======================================================

async function verifyStudentRequest(
  request: any
): Promise<DecodedIdToken> {
  const authorization = request.get("Authorization");

  if (!authorization?.startsWith("Bearer ")) {
    throw new Error("UNAUTHENTICATED");
  }

  const token = authorization.substring(7);

  return adminAuth.verifyIdToken(token, true);
}

// ======================================================
// 1. PDF ANALİZİ
// Yalnızca admin kullanıcıları çalıştırabilir.
// GENERAL ve VOCABULARY modları desteklenir.
// ======================================================

export const analyzeLearningPdf = onRequest(
  {
    secrets: [geminiApiKey],
    cors: true,
    timeoutSeconds: 300,
    memory: "1GiB",
  },
  async (request, response) => {
    if (request.method !== "POST") {
      response.status(405).json({
        success: false,
        message: "Yalnızca POST istekleri kabul edilir.",
      });
      return;
    }

    const authorization = request.get("Authorization");

    if (!authorization?.startsWith("Bearer ")) {
      response.status(401).json({
        success: false,
        message: "Giriş yapmanız gerekiyor.",
      });
      return;
    }

    let decodedToken: DecodedIdToken;

    try {
      decodedToken = await adminAuth.verifyIdToken(
        authorization.substring(7),
        true
      );
    } catch (authError) {
      logger.warn(
        "PDF analizinde token doğrulanamadı.",
        authError
      );

      response.status(401).json({
        success: false,
        message: "Oturum geçersiz veya süresi dolmuş.",
      });
      return;
    }

    if (decodedToken.admin !== true) {
      response.status(403).json({
        success: false,
        message: "Bu işlem için yönetici yetkisi gerekiyor.",
      });
      return;
    }

    try {
      const {
        pdfBase64,
        fileName,
        analysisMode: requestedAnalysisMode,
      } = request.body ?? {};

      const analysisMode =
        typeof requestedAnalysisMode === "string"
          ? requestedAnalysisMode.trim().toUpperCase()
          : "GENERAL";

      if (!["GENERAL", "VOCABULARY"].includes(analysisMode)) {
        response.status(400).json({
          success: false,
          message: "Geçersiz PDF analiz modu.",
        });
        return;
      }

      const isVocabularyOnly =
        analysisMode === "VOCABULARY";

      if (
        !pdfBase64 ||
        typeof pdfBase64 !== "string"
      ) {
        response.status(400).json({
          success: false,
          message: "PDF dosyası gönderilmedi.",
        });
        return;
      }

      if (pdfBase64.length > 10 * 1024 * 1024) {
        response.status(413).json({
          success: false,
          message:
            "PDF yükleme sınırı aşıldı. Dosyayı küçültüp tekrar deneyin.",
        });
        return;
      }

      const cleanBase64 = pdfBase64
        .replace(/^data:application\/pdf;base64,/, "")
        .replace(/\s/g, "");

      if (!cleanBase64) {
        response.status(400).json({
          success: false,
          message: "PDF içeriği boş.",
        });
        return;
      }

      const apiKey = geminiApiKey.value();

      if (!apiKey) {
        throw new Error("GEMINI_API_KEY bulunamadı.");
      }

      const safeFileName =
        typeof fileName === "string" && fileName.trim()
          ? fileName.trim()
          : "uploaded-document.pdf";

      logger.info("Akademik PDF analizi başladı.", {
        fileName: safeFileName,
        adminUid: decodedToken.uid,
        analysisMode,
      });

      const ai = new GoogleGenAI({ apiKey });

      // ==================================================
      // VOCABULARY PROMPT
      // ==================================================

      const vocabularyPrompt = `
Sen AkademikDilUygulamasi platformunun PDF kelime listesi çıkarma ve akademik kelime sınıflandırma uzmanısın.

GÖREVİN:
Yüklenen PDF'den yalnızca gerçekten bulunan İngilizce kelimeleri ve ifadeleri çıkar.
Her kelimeyi birbirinden bağımsız olarak sınav uygunluğu açısından değerlendir.

BU İŞLEM SADECE VOCABULARY MODUDUR.

KESİN KURALLAR:

1. Yalnızca PDF'de açıkça bulunan kelime ve ifadeleri çıkar.
2. PDF'de bulunmayan kelime ekleme.
3. Kaynakta olmayan Türkçe anlam uydurma.
4. Kaynakta olmayan İngilizce açıklama uydurma.
5. Kaynakta olmayan örnek cümle, eş anlamlı veya collocation üretme.
6. Türkçe anlam kaynakta yoksa turkishMeaning ve meaning null olsun.
7. İngilizce açıklama kaynakta yoksa englishMeaning null olsun.
8. Her kelimenin sayfa numarasını mümkünse sourcePage alanına yaz.
9. Aynı kelimeyi tekrar ekleme.
10. Kelime ve ifadeleri atlamamaya çalış.
11. PDF'de Reading metni, soru, Grammar veya başka içerik olsa bile bunları çıkarma.
12. Sadece kelime listesi içeriğini döndür.
13. Sınav türü, seviye veya alan PDF'de açıkça belirtilmiyorsa belge sınıflandırmasında tahmin etme.
14. Genel İngilizce kelimeleri otomatik olarak YDS veya YÖKDİL kabul etme.
15. Sınıflandırma öneridir; son karar yöneticiye aittir.

KELİME BAZLI SINAV SINIFLANDIRMASI:

Her kelime için examIds alanını ayrı ayrı değerlendir.

Desteklenen sınavlar:
- YDS
- YOKDIL
- IELTS
- TOEFL
- YKS_DIL
- GENERAL

Bir kelime birden fazla sınav için uygun olabilir.

Sınıflandırmayı yalnızca kelimenin kendisine bakarak yapma.
Mümkün olduğunda PDF'deki:
- bölüm başlığını,
- konu bağlamını,
- İngilizce tanımını,
- örnek cümlesini,
- kelime listesinin genel amacını,
- kelimenin akademik veya günlük kullanımını
birlikte değerlendir.

SINAV UYGUNLUĞU:

YDS:
Akademik okuma, kelime bilgisi, soyut kavramlar ve sınav dilinde karşılaşılabilecek kelimeleri değerlendir.

YOKDIL:
Akademik metinlerde kullanılan kelimeleri değerlendir.
Kelimenin akademik olması tek başına belirli bir YÖKDİL alanı için yeterli kanıt değildir.

IELTS:
Akademik veya genel IELTS bağlamında kullanılabilecek kelimeleri değerlendir.
Kelimenin bağlamını dikkate al.

TOEFL:
Akademik okuma, üniversite dili ve akademik kelime kullanımını dikkate al.

YKS_DIL:
İngilizce dil sınavı bağlamında kullanılabilecek kelimeleri değerlendir.

GENERAL:
Yalnızca genel İngilizce kullanımına gerçekten uygun kelimeleri bu sınava ekle.
Her kelimeye otomatik olarak GENERAL ekleme.

YÖKDİL ALAN SINIFLANDIRMASI:

yokdilField yalnızca YOKDIL examIds içinde bulunuyorsa değerlendirilebilir.

Desteklenen alanlar:
- SCIENCE
- HEALTH
- SOCIAL

SCIENCE:
Fen bilimleri, fizik, kimya, biyoloji, mühendislik, teknoloji ve doğa bilimleri bağlamı.

HEALTH:
Tıp, sağlık, hastalıklar, insan vücudu, sağlık hizmetleri ve biyomedikal bağlam.

SOCIAL:
Sosyoloji, psikoloji, ekonomi, tarih, eğitim, siyaset, hukuk ve sosyal bilimler bağlamı.

ÖNEMLİ:
- Sadece kelimenin anlamına bakarak alan uydurma.
- Kelime birden fazla alanda kullanılabiliyorsa bağlama göre karar ver.
- Bağlam yeterli değilse yokdilField null olsun.
- YOKDIL sınavına uygun ama alanı belirsiz kelimede YOKDIL eklenebilir; yokdilField null kalabilir.
- Alanı belirsiz kelime yönetici onayına gönderilmelidir.

SEVİYE:

Her kelimenin CEFR seviyesini ayrı değerlendir:
A1, A2, B1, B2, C1, C2, UNKNOWN.

Kelimenin kullanım sıklığını, soyutluk düzeyini, akademik niteliğini ve anlamını dikkate al.
Kanıt yoksa UNKNOWN kullan.

GÜVEN VE YÖNETİCİ ONAYI:

Her kelimede:
- classificationConfidence: 0 ile 1 arasında sayı.
- classificationReason: sınıflandırmanın kısa gerekçesi.
- needsAdminConfirmation: true veya false.

Aşağıdaki durumlardan biri varsa needsAdminConfirmation true olmalıdır:
- examIds boşsa.
- classificationConfidence 0.7 değerinden düşükse.
- level UNKNOWN ise.
- YOKDIL seçildiği halde yokdilField belirlenememişse.
- Kelimenin bağlamı yetersizse.

Sınıflandırma konusunda emin değilsen examIds alanını boş dizi bırak.
Sınav veya alan uydurma.
Yönetici onayı gerektiren kelimeleri gizleme veya silme.

DOSYA:
${safeFileName}

BELGE TÜRÜ:
documentType kesinlikle VOCABULARY_LIST olmalıdır.

SINIFLANDIRMA:
Modül kesinlikle VOCABULARY olmalıdır.
detectedModules kesinlikle yalnızca ["VOCABULARY"] olmalıdır.

KELİME KAYDI ŞEMASI:

{
  "word": "",
  "meaning": null,
  "turkishMeaning": null,
  "englishMeaning": null,
  "synonyms": [],
  "collocations": [],
  "examples": [],
  "level": "UNKNOWN",
  "sourcePage": null,
  "examIds": [],
  "yokdilField": null,
  "classificationConfidence": 0,
  "classificationReason": "",
  "needsAdminConfirmation": true
}

Alan açıklamaları:

- word: PDF'de bulunan İngilizce kelime veya ifade.
- meaning: Kaynakta bulunan Türkçe karşılık.
- turkishMeaning: Kaynakta bulunan Türkçe karşılık.
- englishMeaning: Kaynakta bulunan İngilizce tanım veya açıklama.
- synonyms: Kaynakta açıkça verilen eş anlamlılar.
- collocations: Kaynakta açıkça verilen kelime birliktelikleri.
- examples: Kaynakta açıkça verilen örnekler.
- level: Kelimenin CEFR seviyesi.
- sourcePage: Kelimenin bulunduğu sayfa numarası.
- examIds: Bu kelimenin uygun olduğu sınavların listesi.
- yokdilField: YÖKDİL alanı veya null.
- classificationConfidence: Kelime sınıflandırmasının güven değeri.
- classificationReason: Sınıflandırma gerekçesi.
- needsAdminConfirmation: Yönetici incelemesi gerekip gerekmediği.

YANIT YALNIZCA GEÇERLİ JSON OLSUN.
Markdown veya kod bloğu kullanma.

JSON ŞEMASI:

{
  "title": "",
  "summary": "",
  "documentType": "VOCABULARY_LIST",
  "classification": {
    "examId": null,
    "module": "VOCABULARY",
    "level": "UNKNOWN",
    "yokdilField": null,
    "confidence": 0,
    "needsAdminConfirmation": true,
    "reason": ""
  },
  "detectedModules": ["VOCABULARY"],
  "vocabulary": [],
  "reading": [],
  "listening": [],
  "writing": [],
  "writingTasks": [],
  "translationTasks": [],
  "questions": [],
  "grammarTopics": [],
  "extraction": {
    "completed": false,
    "isPartial": true,
    "notes": ""
  },
  "warnings": []
}

JSON kuralları:
- vocabulary dışında kalan bütün içerik listeleri boş dizi olmalıdır.
- Kelime çıkarılamadıysa vocabulary boş dizi olsun.
- Bulunmayan anlamları null bırak.
- Sayısal alanlara metin yazma.
- examIds yalnızca desteklenen sınav kodlarını içersin.
- yokdilField yalnızca SCIENCE, HEALTH, SOCIAL veya null olsun.
- JSON dışında açıklama yazma.
`;

      // ==================================================
      // GENERAL PDF PROMPT
      // ==================================================

      const generalPrompt = `
Sen AkademikDilUygulamasi platformunun PDF içerik analiz uzmanısın.

GÖREVİN:
Yalnızca PDF'de gerçekten bulunan kaynak eğitim içeriklerini çıkarmaktır.
Yeni eğitim içeriği yazma.
Kaynakta olmayan kelime, metin, soru, cevap, çeviri veya örnek üretme.

DOSYA:
${safeFileName}

BELGE TÜRÜ:
Aşağıdaki değerlerden yalnızca birini seç:
VOCABULARY_LIST
READING_BOOK
QUESTION_BANK
GRAMMAR_BOOK
LISTENING_MATERIAL
WRITING_MATERIAL
TRANSLATION_MATERIAL
MIXED_MATERIAL
OTHER

Belgenin başlığını, içindekiler bölümünü, sayfa düzenini ve gerçek içeriğini incele.

Bir belgede "Reading Collection" veya "reading passages" ifadesinin geçmesi,
tek başına Reading metni bulunduğu anlamına gelmez.

SINIFLANDIRMA:

Sınavlar:
YDS, YOKDIL, IELTS, TOEFL, YKS_DIL, GENERAL.

Modüller:
VOCABULARY, GRAMMAR, READING, LISTENING, WRITING, PRACTICE.

CEFR:
A1, A2, B1, B2, C1, C2, UNKNOWN.

Kurallar:
1. Kaynakta açık kanıt yoksa examId null olsun.
2. Genel İngilizceyi otomatik olarak YDS veya YÖKDİL sayma.
3. YÖKDİL alanını yalnızca kanıt varsa belirle.
4. Seviye belirsizse UNKNOWN kullan.
5. detectedModules yalnızca gerçekten bulunan içerikleri içersin.
6. Başka bir kaynağa atıf yapılması Reading kanıtı değildir.
7. Emin değilsen needsAdminConfirmation true olsun.
8. confidence 0 ile 1 arasında sayı olsun.
9. Sınıflandırma öneridir; son karar yöneticiye aittir.

VOCABULARY:

PDF'deki kelimeleri ve ifadeleri ayrı kayıtlar olarak çıkar.

Her kelimeyi ayrıca sınav uygunluğu açısından sınıflandır.
Bir kelime birden fazla sınava uygun olabilir.

Desteklenen examIds:
YDS, YOKDIL, IELTS, TOEFL, YKS_DIL, GENERAL.

Sınıflandırmada kelimenin anlamını, bağlamını, bölüm başlığını, örnek cümlesini ve belgenin amacını dikkate al.

YDS:
Akademik okuma, kelime bilgisi ve sınav dilini dikkate al.

YOKDIL:
Akademik metinlerdeki kelimeleri dikkate al.

IELTS:
Akademik ve genel İngilizce kullanımını dikkate al.

TOEFL:
Akademik ve üniversite İngilizcesini dikkate al.

YKS_DIL:
İngilizce dil sınavı bağlamını dikkate al.

GENERAL:
Genel İngilizce kullanımına gerçekten uygun kelimeleri ekle.
Her kelimeye otomatik olarak GENERAL ekleme.

YÖKDİL alanları:
SCIENCE, HEALTH, SOCIAL.

Alanı yalnızca PDF bağlamı destekliyorsa belirle.
Kanıt yoksa yokdilField null olsun.
YOKDIL seçildiği halde alan belirlenememişse needsAdminConfirmation true olsun.

Her kelime için şu alanları üret:

{
  "word": "",
  "meaning": null,
  "turkishMeaning": null,
  "englishMeaning": null,
  "synonyms": [],
  "collocations": [],
  "examples": [],
  "level": "UNKNOWN",
  "sourcePage": null,
  "examIds": [],
  "yokdilField": null,
  "classificationConfidence": 0,
  "classificationReason": "",
  "needsAdminConfirmation": true
}

Kurallar:
- Türkçe anlam ile İngilizce açıklamayı karıştırma.
- Türkçe karşılık yoksa meaning ve turkishMeaning null olsun.
- İngilizce açıklama yoksa englishMeaning null olsun.
- Kaynakta olmayan synonyms, collocations ve examples üretme.
- Aynı kelimeyi tekrar tekrar ekleme.
- Kelimeleri atlama.
- Her kelimenin sayfa numarasını mümkünse belirt.
- Sınıflandırma güveni 0 ile 1 arasında olmalı.
- Güven 0.7 altındaysa yönetici onayı iste.
- Seviye UNKNOWN ise yönetici onayı iste.
- Sınav uygunluğu konusunda emin değilsen examIds boş olsun.
- Sınav veya alan uydurma.

READING:

Yalnızca PDF'de gerçekten bulunan tam okuma metinlerini çıkar.
Her metni ayrı kayıt yap.
Başlık, tam metin, sourcePage ve varsa kaynakta bulunan soruları koru.
Metni özetleme veya yeniden yazma.
Bir Reading metni yerine başka kaynağa atıf koyma.
PDF'de Reading yoksa reading boş dizi olsun.

SORU BANKASI:

Yalnızca PDF'de gerçekten bulunan soruları çıkar.

Alanlar:
question, questionType, options, correctAnswer, explanation, sourcePage.

Soru türleri:
CLOZE_TEST, SENTENCE_COMPLETION, TRANSLATION, PARAGRAPH,
READING_COMPREHENSION, LISTENING, GRAMMAR, VOCABULARY, OTHER.

Cevap anahtarı yoksa correctAnswer null olsun.
Cevabı tahmin etme.
Kaynakta olmayan açıklama veya seçenek üretme.

ÇEVİRİ:

Yalnızca PDF'de bulunan çeviri görevlerini çıkar.
Alanlar:
sourceText, targetTranslation, direction, sourcePage.

direction yalnızca EN_TR veya TR_EN olsun.
Kaynakta özgün çeviri cevabı yoksa targetTranslation null olsun.
Kendin çeviri yapıp kaynak cevabı gibi gösterme.

WRITING:

Yalnızca PDF'de gerçekten bulunan yazma görevlerini çıkar.
Alanlar:
prompt, taskType, minWords, maxWords, wordLimit, sourcePage.
Kelime sınırı yoksa null olsun.

LISTENING VE GRAMMAR:

Yalnızca kaynakta bulunan transcript, dinleme sorusu,
dilbilgisi konusu, açıklama ve alıştırmaları çıkar.
Bulunmayan içerik oluşturma.

YÖNETİCİ PANELİ VE ÖĞRENCİ AYRIMI:

Bu işlem yalnızca kaynak PDF içeriğini çıkarır.
Öğrenci adına Reading testi oluşturma.
Öğrenci için otomatik önemli kelime listesi oluşturma.
Kaynakta olmayan Reading soruları üretme.
Öğrencinin isteğine bağlı AI etkinliklerini burada oluşturma.
Bu işlem öğrenciye ait etkinlikleri yönetici paneline kaydetmez.

Öğrenci Reading testi ve önemli kelime üretimi,
yalnızca Expo Go uygulamasında öğrencinin ilgili butona basmasıyla
ayrı bir AI işlemi olarak yapılacaktır.

SAYFA VE TAMLIK:

- PDF'nin tüm sayfalarını incelemeye çalış.
- Her kaydı mümkünse sourcePage ile ilişkilendir.
- Okunamayan veya çıkarılamayan bölümleri warnings içinde belirt.
- Tekrarlanan kayıtları önle.
- extraction.completed yalnızca çıkarımın tamamlandığından eminsen true olsun.
- Emin değilsen isPartial true olsun.
- Belge içinde bulunmayan modüller hata değildir.
- Kullanılmayan içerik listelerini boş dizi döndür.
- İçerik türlerinin yokluğu için uyarı oluşturma.

YANIT YALNIZCA GEÇERLİ JSON OLSUN.
Markdown veya kod bloğu kullanma.

JSON ŞEMASI:

{
  "title": "",
  "summary": "",
  "documentType": "OTHER",
  "classification": {
    "examId": null,
    "module": null,
    "level": "UNKNOWN",
    "yokdilField": null,
    "confidence": 0,
    "needsAdminConfirmation": true,
    "reason": ""
  },
  "detectedModules": [],
  "vocabulary": [],
  "reading": [],
  "listening": [],
  "writing": [],
  "writingTasks": [],
  "translationTasks": [],
  "questions": [],
  "grammarTopics": [],
  "extraction": {
    "completed": false,
    "isPartial": true,
    "notes": ""
  },
  "warnings": []
}

JSON kuralları:
- Kullanılmayan listeler boş dizi olsun.
- Bulunmayan metinler null veya boş dizi olsun.
- Sayısal alanlara metin yazma.
- JSON dışında açıklama yazma.
`;

      const prompt = isVocabularyOnly
        ? vocabularyPrompt
        : generalPrompt;

      const pdfPart = {
        inlineData: {
          mimeType: "application/pdf",
          data: cleanBase64,
        },
      };

      let result: any = null;
      let selectedModel = "";

      for (const model of AI_MODELS) {
        try {
          logger.info(`PDF analiz modeli deneniyor: ${model}`);

          result = await ai.models.generateContent({
            model,
            contents: [
              {
                role: "user",
                parts: [
                  { text: prompt },
                  pdfPart,
                ],
              },
            ],
            config: {
              responseMimeType: "application/json",
              temperature: 0.1,
              maxOutputTokens: isVocabularyOnly
                ? 32768
                : 16384,
            },
          });

          selectedModel = model;
          break;
        } catch (modelError) {
          const message =
            modelError instanceof Error
              ? modelError.message
              : String(modelError);

          logger.error(
            `${model} PDF analiz hatası:`,
            modelError
          );

          const unavailable =
            message.includes("503") ||
            message.includes("UNAVAILABLE") ||
            message.toLowerCase().includes("high demand");

          if (!unavailable) {
            throw modelError;
          }

          logger.warn(
            `${model} yoğun. Yedek modele geçiliyor.`
          );
        }
      }

      if (!result) {
        throw new Error(
          "Gemini modellerinin ikisi de PDF analizine yanıt veremiyor."
        );
      }

      const content = result.text;

      if (!content) {
        throw new Error(
          "Gemini PDF analizi için boş yanıt döndürdü."
        );
      }

      let data: any;

      try {
        data = parseModelJson(content);
      } catch {
        throw new Error(
          "PDF analiz sonucu geçerli JSON formatında değil."
        );
      }

      if (!isObject(data)) {
        throw new Error(
          "PDF analiz sonucu beklenen JSON nesnesi değil."
        );
      }

      const arrayFields = [
        "detectedModules",
        "vocabulary",
        "reading",
        "listening",
        "writing",
        "writingTasks",
        "translationTasks",
        "questions",
        "grammarTopics",
        "warnings",
      ];

      for (const field of arrayFields) {
        if (!Array.isArray(data[field])) {
          data[field] = [];
        }
      }

      data.title = asText(data.title) || safeFileName;
      data.summary = asText(data.summary);

      const supportedDocumentTypes = [
        "VOCABULARY_LIST",
        "READING_BOOK",
        "QUESTION_BANK",
        "GRAMMAR_BOOK",
        "LISTENING_MATERIAL",
        "WRITING_MATERIAL",
        "TRANSLATION_MATERIAL",
        "MIXED_MATERIAL",
        "OTHER",
      ];

      const documentType = asText(
        data.documentType
      ).toUpperCase();

      data.documentType =
        supportedDocumentTypes.includes(documentType)
          ? documentType
          : "OTHER";

      data.warnings = data.warnings.filter(
        (item: unknown) => typeof item === "string"
      );

      if (!isObject(data.extraction)) {
        data.extraction = {
          completed: false,
          isPartial: true,
          notes: "Çıkarım kapsamı AI tarafından belirtilmedi.",
        };
      }

      const modelSaysCompleted =
        data.extraction.completed === true;

      const modelSaysPartial =
        data.extraction.isPartial === true;

      data.extraction.isPartial =
        modelSaysPartial || !modelSaysCompleted;

      data.extraction.completed =
        modelSaysCompleted &&
        !data.extraction.isPartial;

      data.extraction.notes =
        asText(data.extraction.notes);

      // ==================================================
      // VOCABULARY NORMALIZATION
      // ==================================================

      data.vocabulary = normalizeVocabulary(
        data.vocabulary
      );

      // ==================================================
      // VOCABULARY MODE
      // ==================================================

      if (isVocabularyOnly) {
        if (data.vocabulary.length === 0) {
          response.status(422).json({
            success: false,
            message:
              "PDF içerisinden kelime listesi çıkarılamadı. Dosyanın metin içeren bir kelime listesi PDF'i olduğundan emin olun.",
          });
          return;
        }

        data.documentType = "VOCABULARY_LIST";
        data.detectedModules = ["VOCABULARY"];

        data.reading = [];
        data.listening = [];
        data.writing = [];
        data.writingTasks = [];
        data.translationTasks = [];
        data.questions = [];
        data.grammarTopics = [];

        const vocabularyClassification =
          normalizeClassification(data.classification);

        vocabularyClassification.module = "VOCABULARY";

        vocabularyClassification.needsAdminConfirmation =
          !vocabularyClassification.examId ||
          vocabularyClassification.level === "UNKNOWN" ||
          vocabularyClassification.confidence < 0.7;

        vocabularyClassification.reason =
          asText(vocabularyClassification.reason) ||
          "PDF yalnızca kelime listesi olarak analiz edildi.";

        data.classification = vocabularyClassification;

        const wordsNeedingReview = data.vocabulary.filter(
          (item: any) => item.needsAdminConfirmation
        ).length;

        addWarning(
          data.warnings,
          "Bu PDF yalnızca Vocabulary modunda analiz edildi. Kelime kayıtları dışındaki içerikler alınmadı."
        );

        if (wordsNeedingReview > 0) {
          addWarning(
            data.warnings,
            `${wordsNeedingReview} kelimenin sınav, seviye veya YÖKDİL alan sınıflandırması yönetici onayı gerektiriyor.`
          );
        }

        logger.info("Vocabulary PDF analizi tamamlandı.", {
          selectedModel,
          fileName: safeFileName,
          vocabularyCount: data.vocabulary.length,
          wordsNeedingReview,
          examId: vocabularyClassification.examId,
          level: vocabularyClassification.level,
          extractionCompleted: data.extraction.completed,
          extractionIsPartial: data.extraction.isPartial,
        });

        response.status(200).json({
          success: true,
          fileName: safeFileName,
          selectedModel,
          analysisMode: "VOCABULARY",
          data: {
            ...data,
            classification: vocabularyClassification,
            detectedModules: ["VOCABULARY"],
            documentType: "VOCABULARY_LIST",
            reading: [],
            listening: [],
            writing: [],
            writingTasks: [],
            translationTasks: [],
            questions: [],
            grammarTopics: [],
          },
        });

        return;
      }

      // ==================================================
      // GENERAL MODE
      // ==================================================

      data.reading = deduplicateRecords(
        data.reading,
        ["title", "text", "content", "passage"]
      );

      data.listening = deduplicateRecords(
        data.listening,
        ["title", "transcript", "text", "content"]
      );

      data.writing = deduplicateRecords(
        data.writing,
        ["prompt", "title", "taskType"]
      );

      data.writingTasks = deduplicateRecords(
        data.writingTasks,
        ["prompt", "title", "taskType"]
      );

      data.translationTasks = deduplicateRecords(
        data.translationTasks,
        ["sourceText", "direction"]
      );

      data.questions = deduplicateRecords(
        data.questions,
        ["question", "questionText", "prompt", "text"]
      );

      data.grammarTopics = deduplicateRecords(
        data.grammarTopics,
        ["topic", "title", "name", "content"]
      );

      const detectedModules = new Set<string>();

      if (data.vocabulary.length > 0) {
        detectedModules.add("VOCABULARY");
      }

      if (data.reading.length > 0) {
        detectedModules.add("READING");
      }

      if (data.listening.length > 0) {
        detectedModules.add("LISTENING");
      }

      if (
        data.writing.length > 0 ||
        data.writingTasks.length > 0
      ) {
        detectedModules.add("WRITING");
      }

      if (
        data.translationTasks.length > 0 ||
        data.questions.length > 0
      ) {
        detectedModules.add("PRACTICE");
      }

      if (data.grammarTopics.length > 0) {
        detectedModules.add("GRAMMAR");
      }

      data.detectedModules = Array.from(detectedModules);

      const modulePriority = [
        "VOCABULARY",
        "READING",
        "GRAMMAR",
        "LISTENING",
        "WRITING",
        "PRACTICE",
      ];

      const classification = normalizeClassification(
        data.classification
      );

      const detectedPrimaryModule = modulePriority.find(
        (module) => detectedModules.has(module)
      );

      if (
        !classification.module ||
        !detectedModules.has(classification.module)
      ) {
        classification.module =
          detectedPrimaryModule ?? null;

        classification.needsAdminConfirmation = true;
      }

      if (!classification.examId) {
        classification.needsAdminConfirmation = true;

        addWarning(
          data.warnings,
          "PDF'de kesin bir sınav türü belirlenemedi. Yönetici sınav türünü seçmelidir."
        );
      }

      if (
        data.extraction.isPartial ||
        !data.extraction.completed
      ) {
        addWarning(
          data.warnings,
          "PDF içeriğinin tamamının çıkarıldığı doğrulanamadı. Kaynak belgeyle karşılaştırarak kontrol edin."
        );
      }

      if (classification.needsAdminConfirmation) {
        addWarning(
          data.warnings,
          "Sınav, modül veya seviye sınıflandırması yönetici tarafından kontrol edilmelidir."
        );
      }

      const wordsNeedingReview = data.vocabulary.filter(
        (item: any) => item.needsAdminConfirmation
      ).length;

      if (wordsNeedingReview > 0) {
        addWarning(
          data.warnings,
          `${wordsNeedingReview} kelimenin sınav, seviye veya YÖKDİL alan sınıflandırması yönetici incelemesi gerektiriyor.`
        );
      }

      logger.info("PDF analizi tamamlandı.", {
        selectedModel,
        documentType: data.documentType,
        examId: classification.examId,
        module: classification.module,
        detectedModules: data.detectedModules,
        vocabularyCount: data.vocabulary.length,
        wordsNeedingReview,
        readingCount: data.reading.length,
        questionCount: data.questions.length,
        translationCount: data.translationTasks.length,
        writingCount:
          data.writing.length + data.writingTasks.length,
        warningCount: data.warnings.length,
        extractionCompleted: data.extraction.completed,
        extractionIsPartial: data.extraction.isPartial,
      });

      response.status(200).json({
        success: true,
        fileName: safeFileName,
        selectedModel,
        analysisMode: "GENERAL",
        data: {
          ...data,
          classification,
        },
      });
    } catch (error) {
      const errorMessage =
        error instanceof Error
          ? error.message
          : String(error);

      logger.error("PDF analiz hatası:", error);

      let userMessage =
        "PDF analiz edilirken bir hata meydana geldi.";

      if (
        errorMessage.includes("API_KEY") ||
        errorMessage.includes("API key") ||
        errorMessage.includes("401")
      ) {
        userMessage =
          "Gemini API anahtarı geçersiz veya bulunamadı.";
      } else if (
        errorMessage.includes("429") ||
        errorMessage.toLowerCase().includes("quota") ||
        errorMessage.includes("RESOURCE_EXHAUSTED")
      ) {
        userMessage = "Gemini kullanım kotası dolmuş.";
      } else if (
        errorMessage.includes("503") ||
        errorMessage.includes("UNAVAILABLE") ||
        errorMessage.toLowerCase().includes("high demand")
      ) {
        userMessage =
          "Gemini modelleri şu anda yoğun. Daha sonra tekrar deneyin.";
      }

      response.status(500).json({
        success: false,
        message: userMessage,
      });
    }
  }
);

// ======================================================
// 2. HEALTH CHECK
// ======================================================

export const healthCheck = onRequest(
  {
    cors: true,
  },
  async (_request, response) => {
    response.status(200).json({
      success: true,
      message: "AkademikDilUygulamasi AI sunucusu hazır.",
      timestamp: new Date().toISOString(),
    });
  }
);

// ======================================================
// 3. GRAMMAR / ÖĞRENME İÇERİĞİ
// Firebase oturumu zorunludur.
// ======================================================


export const generateLearningContent = onRequest( //Öğrenme içeriği oluşturur.
  {
    secrets: [geminiApiKey],
    cors: true,
    timeoutSeconds: 180,
    memory: "512MiB",
  },
  async (request, response) => {
    if (request.method !== "POST") {
      response.status(405).json({
        success: false,
        message: "Yalnızca POST istekleri kabul edilir.",
      });
      return;
    }

    try {
      await verifyStudentRequest(request);//Kullanıcı kimliğini doğrular.

      const { exam, level, module, topic, task } =
        request.body ?? {};

      if (
        typeof exam !== "string" ||
        typeof level !== "string" ||
        typeof module !== "string" ||
        typeof topic !== "string" ||
        typeof task !== "string" ||
        !exam.trim() ||
        !level.trim() ||
        !module.trim() ||
        !topic.trim() ||
        !task.trim()
      ) {
        response.status(400).json({
          success: false,
          message:
            "Sınav, seviye, modül, konu ve görev alanları zorunludur.",
        });
        return;
      }

      const normalizedTask = task.trim().toLocaleLowerCase("tr");

      const isSummary =
        normalizedTask.includes("summary") ||
        normalizedTask.includes("özet") ||
        normalizedTask.includes("konu anlat");

      const isPractice =
        normalizedTask.includes("practice") ||
        normalizedTask.includes("alıştırma") ||
        normalizedTask.includes("pratik");

      const isExam =
        normalizedTask.includes("exam") ||
        normalizedTask.includes("sınav") ||
        normalizedTask.includes("test");

      const isGrammar =
        module.toLocaleLowerCase("tr").includes("grammar") ||
        module.toLocaleLowerCase("tr").includes("gramer") ||
        module.toLocaleLowerCase("tr").includes("dilbilgisi");

      const taskInstructions = isSummary
        ? `
GÖREV: KONU ANLATIMI

- Konuyu Türkçe ve ayrıntılı şekilde açıkla.
- Konunun ne olduğunu ve hangi durumlarda kullanıldığını anlat.
- Temel dilbilgisi kurallarını açıkla.
- Olumlu, olumsuz ve soru cümlelerinin yapılarını göster.
- Cümle kalıplarını açıkça yaz.
- Sık yapılan hataları ve doğru kullanımlarını açıkla.
- En az 5 farklı İngilizce örnek ve Türkçe çevirisini ver.
- Örnekler birbirinin tekrarı olmasın.
- Sorular alanını boş dizi olarak döndür.
`
        : `
GÖREV: ${isExam ? "SINAV" : isPractice ? "ALIŞTIRMA" : task}

- Konuyla doğrudan ilgili 10 soru hazırla.
- Her soruda 5 seçenek bulunmalı: A, B, C, D ve E.
- Her sorunun yalnızca bir doğru cevabı olmalı.
- correctAnswer yalnızca A, B, C, D veya E olmalı.
- Her sorunun Türkçe açıklamasını yaz.
- Sorular kolaydan zora doğru ilerlemeli.
- Sorular birbirinin tekrarı olmamalı.
- Konu dışı soru hazırlama.
- Açıklama alanında doğru cevabın neden doğru olduğunu anlat.
`;

      const prompt = `
Sen AkademikDilUygulamasi uygulamasının deneyimli İngilizce eğitim uzmanısın.

ÖĞRENCİ BİLGİLERİ:
Sınav: ${exam}
Seviye: ${level}
Modül: ${module}
Konu: ${topic}
Görev: ${task}

GENEL KURALLAR:

1. İçeriği öğrencinin seviyesine uygun hazırla.
2. Türkçe açıklamalar açık, öğretici ve anlaşılır olsun.
3. İngilizce örneklerde dilbilgisi hatası bulunmasın.
4. YDS ve YÖKDİL için akademik İngilizce ve sınav tarzını dikkate al.
5. IELTS ve TOEFL için ilgili sınavın dil kullanımına dikkat et.
6. Genel İngilizce için doğal kullanıma öncelik ver.
7. Konu dışına çıkma.
8. Bilgi uydurma.
9. JSON alanlarının isimlerini değiştirme.

${isGrammar ? `
GRAMMAR MODÜLÜNE ÖZEL KURALLAR:

- Dilbilgisi kurallarını doğru ve tutarlı açıkla.
- Yapıların cümle içindeki kullanımını göster.
- Gerekliyse zaman, yardımcı fiil, özne ve fiil ilişkisini açıkla.
- Benzer yapılar arasındaki farkları belirt.
- Örneklerde hedef dilbilgisi konusunu gerçekten kullan.
` : ""}

${taskInstructions}

YALNIZCA AŞAĞIDAKİ JSON YAPISINDA CEVAP VER:

{
  "title": "Konu başlığı",
  "explanation": "Türkçe konu anlatımı",
  "examples": [
    {
      "english": "English example",
      "turkish": "Türkçe çevirisi"
    }
  ],
  "questions": [
    {
      "question": "Soru metni",
      "options": [
        "A) Birinci seçenek",
        "B) İkinci seçenek",
        "C) Üçüncü seçenek",
        "D) Dördüncü seçenek",
        "E) Beşinci seçenek"
      ],
      "correctAnswer": "A",
      "explanation": "Türkçe açıklama"
    }
  ],
  "studyAdvice": [
    "Çalışma önerisi"
  ]
}

${isSummary ? `
ÖNEMLİ: Bu bir konu anlatımı görevidir.
examples alanında en az 5 örnek bulunmalıdır.
questions alanı boş dizi olmalıdır.
` : `
ÖNEMLİ: Bu bir soru çözme görevidir.
questions alanında 10 soru bulunmalıdır.
Her soruda 5 seçenek bulunmalıdır.
`}

JSON dışında hiçbir açıklama veya Markdown yazma.
`;

      const raw = await generateGeminiJson(prompt, 0.3);

      if (!isObject(raw)) {
        throw new Error(
          "Gemini geçerli bir öğrenme içeriği döndürmedi."
        );
      }

      const title =
        asText(raw.title) || topic.trim();

      const explanation =
        asText(raw.explanation) ||
        asText(raw.summary) ||
        asText(raw.content) ||
        asText(raw.lesson);

      const examples = asArray(raw.examples)
        .filter(isObject)
        .map((item) => ({
          english:
            asText(item.english) ||
            asText(item.sentence) ||
            asText(item.example) ||
            asText(item.text),
          turkish:
            asText(item.turkish) ||
            asText(item.translation) ||
            asText(item.turkishMeaning),
        }))
        .filter((item) => item.english.length > 0);

      const questions = isSummary
        ? []
        : asArray(raw.questions)
            .filter(isObject)
            .map((item) => {
              const rawOptions = item.options;

              let options: string[] = [];

              if (Array.isArray(rawOptions)) {
                options = rawOptions
                  .map((option) => asText(option))
                  .filter(Boolean);
              } else if (isObject(rawOptions)) {
                options = ["A", "B", "C", "D", "E"]
                  .map((key) => {
                    const value = asText(rawOptions[key]);
                    return value ? `${key}) ${value}` : "";
                  })
                  .filter(Boolean);
              }

              const answerText =
                asText(item.correctAnswer) ||
                asText(item.answer);

              const answerMatch =
                answerText.match(/\b([A-E])\b/i);

              return {
                question:
                  asText(item.question) ||
                  asText(item.text),
                options,
                correctAnswer: answerMatch
                  ? answerMatch[1].toUpperCase()
                  : answerText.toUpperCase(),
                explanation:
                  asText(item.explanation) ||
                  asText(item.turkishExplanation),
              };
            })
            .filter((item) => item.question.length > 0);

      const studyAdvice = Array.isArray(raw.studyAdvice)
        ? raw.studyAdvice
            .map((item) => asText(item))
            .filter(Boolean)
        : typeof raw.studyAdvice === "string"
          ? [raw.studyAdvice.trim()].filter(Boolean)
          : [];

      if (!explanation.trim()) {
        throw new Error(
          "Gemini konu anlatımı oluşturdu ancak açıklama alanı boş."
        );
      }

      if (isSummary && examples.length < 5) {
        logger.warn(
          "Grammar summary returned fewer than five examples.",
          { topic, exampleCount: examples.length }
        );
      }

      if (!isSummary && questions.length === 0) {
        throw new Error(
          "Gemini soru oluşturamadı."
        );
      }

      const data = {
        title,
        explanation,
        examples,
        questions,
        studyAdvice,
      };

      response.status(200).json({
        success: true,
        data,
      });
    } catch (error) {
      logger.error(
        "Learning content generation error:",
        error
      );

      const message =
        error instanceof Error ? error.message : "";

      if (message === "UNAUTHENTICATED") {
        response.status(401).json({
          success: false,
          message:
            "İçerik oluşturmak için giriş yapmalısınız.",
        });
        return;
      }

      response.status(500).json({
        success: false,
        message:
          "Öğrenme içeriği oluşturulamadı. Lütfen tekrar deneyin.",
      });
    }
  }
);


// ======================================================
// 4. READING TESTİ
// Yalnızca öğrencinin açık isteğiyle çalışır.
// Firestore'a kaydetmez.
// ======================================================

export const generateReadingTest = onRequest(
  {
    secrets: [geminiApiKey],
    cors: true,
    timeoutSeconds: 180,
    memory: "512MiB",
  },
  async (request, response) => {
    if (request.method !== "POST") {
      response.status(405).json({
        success: false,
        message: "Yalnızca POST istekleri kabul edilir.",
      });
      return;
    }

    try {
      await verifyStudentRequest(request);

      const {
        passage,
        level,
        exam,
        questionCount,
      } = request.body ?? {};

      if (
        typeof passage !== "string" ||
        !passage.trim() ||
        typeof level !== "string" ||
        !level.trim()
      ) {
        response.status(400).json({
          success: false,
          message:
            "Reading metni ve öğrenci seviyesi gereklidir.",
        });
        return;
      }

      if (passage.length > 30000) {
        response.status(413).json({
          success: false,
          message: "Reading metni çok uzun.",
        });
        return;
      }
    //reading soru sayısı değiştirme
      const count =
        Number.isInteger(questionCount) &&
        questionCount >= 1 &&
        questionCount <= 15
          ? questionCount
          : 5;

      const prompt = `
Sen akademik İngilizce Reading sınavı hazırlama uzmanısın.

Öğrenci uygulamada açıkça test oluşturma isteğinde bulundu.

Seviye: ${level}
Sınav: ${asText(exam) || "GENERAL"}
Soru sayısı: ${count}

KAYNAK METİN:

"""
${passage}
"""

KESİN KURALLAR:

1. Sorular yalnızca verilen metne dayanmalı.
2. Metinde olmayan bilgi hakkında soru sorma.
3. Metindeki anlamı değiştirme.
4. Sorular öğrencinin seviyesine uygun olmalı.
5. Her soru için dört seçenek hazırla.
6. Her soruda tek doğru cevap olmalı.
7. correctAnswer yalnızca A, B, C veya D olmalı.
8. Her sorunun Türkçe açıklamasını yaz.
9. Metin yetersizse uydurma soru oluşturma.
10. Bu işlem yalnızca öğrencinin isteğiyle yapılır.
11. Sonuçları yönetici paneline kaydetme.
12. Sonuçları Firestore'a kaydetme.

Yalnızca JSON döndür:

{
  "title": "Reading Test",
  "questions": [
    {
      "question": "",
      "options": {
        "A": "",
        "B": "",
        "C": "",
        "D": ""
      },
      "correctAnswer": "A",
      "explanation": ""
    }
  ]
}

JSON dışında açıklama yazma.
`;

      const data = await generateGeminiJson(prompt, 0.3);

      if (!isObject(data) || !Array.isArray(data.questions)) {
        throw new Error(
          "Reading testi geçerli biçimde oluşturulamadı."
        );
      }

      response.status(200).json({
        success: true,
        data,
      });
    } catch (error) {
      logger.error(
        "Reading test generation error:",
        error
      );

      const message =
        error instanceof Error ? error.message : "";

      response.status(
        message === "UNAUTHENTICATED" ? 401 : 500
      ).json({
        success: false,
        message:
          message === "UNAUTHENTICATED"
            ? "Reading testi oluşturmak için giriş yapmalısınız."
            : "Reading testi oluşturulamadı. Lütfen tekrar deneyin.",
      });
    }
  }
);

// ======================================================
// 5. READING ÖNEMLİ KELİMELERİ
// Yalnızca öğrencinin açık isteğiyle çalışır.
// Firestore'a kaydetmez.
// ======================================================

export const generateReadingVocabulary = onRequest(
  {
    secrets: [geminiApiKey],
    cors: true,
    timeoutSeconds: 180,
    memory: "512MiB",
  },
  async (request, response) => {
    if (request.method !== "POST") {
      response.status(405).json({
        success: false,
        message: "Yalnızca POST istekleri kabul edilir.",
      });
      return;
    }

    try {
      await verifyStudentRequest(request);

      const {
        passage,
        level,
      } = request.body ?? {};

      if (
        typeof passage !== "string" ||
        !passage.trim() ||
        typeof level !== "string" ||
        !level.trim()
      ) {
        response.status(400).json({
          success: false,
          message:
            "Reading metni ve öğrenci seviyesi gereklidir.",
        });
        return;
      }

      if (passage.length > 30000) {
        response.status(413).json({
          success: false,
          message: "Reading metni çok uzun.",
        });
        return;
      }

      const prompt = `
Sen İngilizce kelime öğretimi uzmanısın.

Öğrenci önemli kelimeleri görmeyi açıkça istedi.

Seviye: ${level}

KAYNAK READING METNİ:

"""
${passage}
"""

KURALLAR:

1. Yalnızca bu metinde geçen kelimeleri seç.
2. Metinde bulunmayan kelime ekleme.
3. Öğrencinin seviyesine uygun önemli kelimelere öncelik ver.
4. Türkçe anlam ve İngilizce açıklamayı ayrı alanlarda ver.
5. Kelimenin metindeki anlamını esas al.
6. Kaynakta bulunmayan örnek, eş anlamlı veya kalıp uydurma.
7. Tekrarlanan kelimeleri çıkar.
8. Sonuç yalnızca öğrencinin isteği içindir.
9. Yönetici paneline veya Firestore'a kaydetme.

Yalnızca JSON döndür:

{
  "title": "Önemli Kelimeler",
  "vocabulary": [
    {
      "word": "",
      "turkishMeaning": "",
      "englishMeaning": "",
      "level": "${level}",
      "sourceText": ""
    }
  ]
}

JSON dışında açıklama yazma.
`;

      const data = await generateGeminiJson(prompt, 0.3);

      if (!isObject(data) || !Array.isArray(data.vocabulary)) {
        throw new Error(
          "Reading kelime listesi oluşturulamadı."
        );
      }

      const sourceWords = new Set(
        passage
          .toLocaleLowerCase("en")
          .replace(/[’]/g, "'")
          .match(/[a-z]+(?:['-][a-z]+)*/g) ?? []
      );

      const seen = new Set<string>();

      data.vocabulary = data.vocabulary.filter((item: any) => {
        if (!isObject(item)) return false;

        const word = asText(item.word)
          .toLocaleLowerCase("en")
          .replace(/[’]/g, "'");

        if (
          !word ||
          !sourceWords.has(word) ||
          seen.has(word)
        ) {
          return false;
        }

        seen.add(word);
        return true;
      });

      response.status(200).json({
        success: true,
        data,
      });
    } catch (error) {
      logger.error(
        "Reading vocabulary generation error:",
        error
      );

      const message =
        error instanceof Error ? error.message : "";

      response.status(
        message === "UNAUTHENTICATED" ? 401 : 500
      ).json({
        success: false,
        message:
          message === "UNAUTHENTICATED"
            ? "Önemli kelimeleri görmek için giriş yapmalısınız."
            : "Önemli kelimeler oluşturulamadı. Lütfen tekrar deneyin.",
      });
    }
  }
);

// ======================================================
// 6. WRITING DEĞERLENDİRME
// Yalnızca giriş yapmış öğrencinin açık isteğiyle çalışır.
// Firestore'a doğrudan yazmaz; sonucu mobil uygulama kaydeder.
// ======================================================

export const generateWritingEvaluation = onRequest(
  {
    secrets: [geminiApiKey],
    cors: true,
    timeoutSeconds: 180,
    memory: "512MiB",
  },
  async (request, response) => {
    if (request.method !== "POST") {
      response.status(405).json({
        success: false,
        message: "Yalnızca POST istekleri kabul edilir.",
      });
      return;
    }

    try {
      await verifyStudentRequest(request);

      const {
        exam,
        level,
        taskTitle,
        taskPrompt,
        answer,
        language,
      } = request.body ?? {};

      if (
        typeof exam !== "string" ||
        !exam.trim() ||
        typeof level !== "string" ||
        !level.trim() ||
        typeof taskTitle !== "string" ||
        !taskTitle.trim() ||
        typeof answer !== "string" ||
        !answer.trim()
      ) {
        response.status(400).json({
          success: false,
          message:
            "Sınav, seviye, görev başlığı ve öğrenci cevabı zorunludur.",
        });
        return;
      }

      if (answer.length > 20000) {
        response.status(413).json({
          success: false,
          message:
            "Yazı çok uzun. Lütfen daha kısa bir metin gönderin.",
        });
        return;
      }

      const feedbackLanguage =
        language === "en" ? "English" : "Türkçe";

      const prompt = `
Sen AkademikDilUygulamasi için çalışan deneyimli bir akademik İngilizce yazma eğitmenisin.

ÖĞRENCİ BİLGİLERİ:
Sınav: ${exam}
Seviye: ${level}
Görev başlığı: ${taskTitle}
Görev yönergesi: ${asText(taskPrompt) || "Belirtilmedi"}
Geri bildirim dili: ${feedbackLanguage}

ÖĞRENCİ METNİ:
"""
${answer}
"""

DEĞERLENDİRME KURALLARI:

1. Öğrencinin yazdığı metni gerçekten değerlendir.
2. Öğrencinin yapmadığı hataları uydurma.
3. IELTS için resmi IELTS puanı verdiğini iddia etme.
4. Tüm sınavlarda 0-100 arasında eğitim amaçlı puan üret.
5. Dört ölçütü ayrı ayrı değerlendir:
   - taskAchievement: Görevi karşılama ve içerik.
   - coherenceCohesion: Tutarlılık, paragraf düzeni ve bağlaçlar.
   - lexicalResource: Kelime seçimi ve kelime çeşitliliği.
   - grammaticalAccuracy: Dilbilgisi, cümle yapısı ve yazım doğruluğu.
6. Somut hataları göster. Yanlış ifadeyi, doğrusunu ve nedenini açıkla.
7. Metin çok kısaysa bunu belirt ve puanlamada temkinli ol.
8. Öğrencinin fikirlerini koruyarak geliştirilmiş örnek metin hazırla.
9. Öğrenci yerine yeni fikir veya kişisel bilgi uydurma.
10. Geri bildirim ${feedbackLanguage} dilinde olsun.

YALNIZCA GEÇERLİ JSON DÖNDÜR:

{
  "score": 0,
  "criteria": {
    "taskAchievement": 0,
    "coherenceCohesion": 0,
    "lexicalResource": 0,
    "grammaticalAccuracy": 0
  },
  "overallFeedback": "",
  "strengths": [],
  "improvements": [],
  "corrections": [
    {
      "original": "",
      "corrected": "",
      "explanation": ""
    }
  ],
  "improvedAnswer": "",
  "wordCount": 0
}

JSON dışında açıklama yazma.
`;

      const raw = await generateGeminiJson(prompt, 0.2);

      if (!isObject(raw) || !isObject(raw.criteria)) {
        throw new Error(
          "Gemini geçerli Writing değerlendirmesi döndürmedi."
        );
      }

      const clampScore = (value: unknown): number => {
        const numeric = Number(value);

        return Number.isFinite(numeric)
          ? Math.max(0, Math.min(100, Math.round(numeric)))
          : 0;
      };

      const safeArray = (value: unknown): string[] =>
        asArray(value)
          .filter(
            (item): item is string =>
              typeof item === "string"
          )
          .map((item) => item.trim())
          .filter(Boolean);

      const corrections = asArray(raw.corrections)
        .filter(isObject)
        .map((item) => ({
          original: asText(item.original),
          corrected: asText(item.corrected),
          explanation: asText(item.explanation),
        }))
        .filter(
          (item) => item.original || item.corrected
        );

      const wordCount = answer
        .trim()
        .split(/\s+/)

        .filter(Boolean).length;

      const data = {
        score: clampScore(raw.score),

        criteria: {
          taskAchievement: clampScore(
            raw.criteria.taskAchievement
          ),
          coherenceCohesion: clampScore(
            raw.criteria.coherenceCohesion
          ),
          lexicalResource: clampScore(
            raw.criteria.lexicalResource
          ),
          grammaticalAccuracy: clampScore(
            raw.criteria.grammaticalAccuracy
          ),
        },

        overallFeedback: asText(raw.overallFeedback),
        strengths: safeArray(raw.strengths),
        improvements: safeArray(raw.improvements),
        corrections,
        improvedAnswer: asText(raw.improvedAnswer),
        wordCount,
      };

      response.status(200).json({
        success: true,
        data,
      });
    } catch (error) {
      logger.error(
        "Writing evaluation error:",
        error
      );

      const message =
        error instanceof Error ? error.message : "";

      response.status(
        message === "UNAUTHENTICATED" ? 401 : 500
      ).json({
        success: false,
        message:
          message === "UNAUTHENTICATED"
            ? "Writing değerlendirmesi için giriş yapmalısınız."
            : "Writing değerlendirmesi yapılamadı. Lütfen tekrar deneyin.",
      });
    }
  }
);

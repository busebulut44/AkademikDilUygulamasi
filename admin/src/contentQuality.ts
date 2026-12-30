
export type ContentQualitySeverity = "ERROR" | "WARNING" | "INFO";

export interface ContentQualityIssue {
  code: string;
  severity: ContentQualitySeverity;
  title: string;
  description: string;
  location?: string;
}

export type ContentQualityStatus =
  | "INCOMPLETE"
  | "REVIEW_REQUIRED"
  | "READY_FOR_REVIEW";

export interface ContentQualityReport {
  score: number;
  errors: number;
  warnings: number;
  classificationConfidence: number | null;
  status: ContentQualityStatus;
  issues: ContentQualityIssue[];
}

type AnyRecord = Record<string, unknown>;

type DocumentType =
  | "VOCABULARY_LIST"
  | "READING_BOOK"
  | "QUESTION_BANK"
  | "GRAMMAR_BOOK"
  | "LISTENING_MATERIAL"
  | "WRITING_MATERIAL"
  | "TRANSLATION_MATERIAL"
  | "MIXED_MATERIAL"
  | "OTHER"
  | "UNKNOWN";

const isRecord = (value: unknown): value is AnyRecord =>
  typeof value === "object" &&
  value !== null &&
  !Array.isArray(value);

const hasText = (value: unknown): value is string =>
  typeof value === "string" && value.trim().length > 0;

const asArray = (value: unknown): unknown[] =>
  Array.isArray(value) ? value : [];

const firstText = (...values: unknown[]): string => {
  for (const value of values) {
    if (hasText(value)) return value.trim();
  }
  return "";
};

const normalizeConfidence = (value: unknown): number | null => {
  if (typeof value !== "number" || !Number.isFinite(value)) {
    return null;
  }

  const percentage =
    value >= 0 && value <= 1 ? value * 100 : value;

  return Math.max(0, Math.min(100, percentage));
};

const normalizeDocumentType = (value: unknown): DocumentType => {
  if (!hasText(value)) return "UNKNOWN";

  const normalized = value
    .trim()
    .toUpperCase()
    .replace(/[\s-]+/g, "_");

  const supported: DocumentType[] = [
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

  return supported.includes(normalized as DocumentType)
    ? (normalized as DocumentType)
    : "UNKNOWN";
};

const addIssue = (
  issues: ContentQualityIssue[],
  code: string,
  severity: ContentQualitySeverity,
  title: string,
  description: string,
  location?: string
): void => {
  const duplicate = issues.some(
    (issue) =>
      issue.code === code &&
      issue.location === location
  );

  if (duplicate) return;

  issues.push({
    code,
    severity,
    title,
    description,
    location,
  });
};

const hasClassificationIssue = (
  issues: ContentQualityIssue[]
): boolean => {
  const classificationCodes = [
    "CLASSIFICATION_MODULE_MISSING",
    "CLASSIFICATION_LEVEL_MISSING",
    "CLASSIFICATION_EXAM_MISSING",
    "LOW_CLASSIFICATION_CONFIDENCE",
  ];

  return issues.some((issue) =>
    classificationCodes.includes(issue.code)
  );
};

function inspectQuestion(
  value: unknown,
  location: string,
  issues: ContentQualityIssue[]
): void {
  if (!isRecord(value)) {
    addIssue(
      issues,
      "INVALID_QUESTION",
      "WARNING",
      "Soru kaydı okunamadı",
      "Soru beklenen veri yapısında değil.",
      location
    );
    return;
  }

  const questionText =
    value.question ??
    value.text ??
    value.prompt ??
    value.statement;

  if (!hasText(questionText)) {
    addIssue(
      issues,
      "QUESTION_TEXT_MISSING",
      "WARNING",
      "Soru metni eksik",
      "Sorunun metin alanı boş.",
      location
    );
  }

  const options = asArray(
    value.options ?? value.choices ?? value.answers
  );

  if (options.length > 0) {
    const validOptions = options.filter((option) => {
      if (typeof option === "string") {
        return option.trim().length > 0;
      }

      if (isRecord(option)) {
        return hasText(option.text) || hasText(option.label);
      }

      return false;
    });

    if (validOptions.length < 2) {
      addIssue(
        issues,
        "QUESTION_OPTIONS_INCOMPLETE",
        "WARNING",
        "Soru seçenekleri eksik",
        "Çoktan seçmeli soruda en az iki dolu seçenek bulunmalı.",
        location
      );
    }
  }

  const answer =
    value.correctAnswer ??
    value.correct_answer ??
    value.answer ??
    value.answerKey ??
    value.correctOption;

  if (
    answer === undefined ||
    answer === null ||
    (typeof answer === "string" && !answer.trim())
  ) {
    addIssue(
      issues,
      "QUESTION_ANSWER_MISSING",
      "WARNING",
      "Cevap anahtarı bulunamadı",
      "Cevap anahtarı yönetici tarafından kontrol edilmeli.",
      location
    );
  }

  if (
    value.explanation !== undefined &&
    !hasText(value.explanation)
  ) {
    addIssue(
      issues,
      "QUESTION_EXPLANATION_EMPTY",
      "INFO",
      "Soru açıklaması boş",
      "Sorunun çözüm açıklaması eklenebilir.",
      location
    );
  }
}

function inspectVocabulary(
  entries: unknown[],
  issues: ContentQualityIssue[]
): void {
  entries.forEach((entry, index) => {
    const location = `Kelime ${index + 1}`;

    if (!isRecord(entry)) {
      addIssue(
        issues,
        "INVALID_VOCABULARY",
        "WARNING",
        "Kelime kaydı okunamadı",
        "Kelime beklenen nesne yapısında değil.",
        location
      );
      return;
    }

    const word = firstText(
      entry.word,
      entry.term,
      entry.english
    );

    const turkishMeaning = firstText(
      entry.turkishMeaning,
      entry.meaningTr,
      entry.meaning_tr,
      entry.translation,
      entry.turkish,
      entry.trMeaning,
      entry.meaning
    );

    if (!word) {
      addIssue(
        issues,
        "VOCABULARY_WORD_MISSING",
        "WARNING",
        "Kelime eksik",
        "Kelimenin İngilizce karşılığı bulunamadı.",
        location
      );
    }

    if (!turkishMeaning) {
      addIssue(
        issues,
        "VOCABULARY_MEANING_MISSING",
        "WARNING",
        "Türkçe anlam eksik",
        "Kelimenin Türkçe anlamı kontrol edilmeli.",
        location
      );
    }
  });
}

function inspectReading(
  entries: unknown[],
  issues: ContentQualityIssue[]
): void {
  entries.forEach((entry, index) => {
    const location = `Reading ${index + 1}`;

    if (!isRecord(entry)) {
      addIssue(
        issues,
        "INVALID_READING",
        "WARNING",
        "Reading kaydı okunamadı",
        "Okuma parçası beklenen nesne yapısında değil.",
        location
      );
      return;
    }

    const passage =
      entry.text ??
      entry.passage ??
      entry.content ??
      entry.readingText ??
      entry.body;

    if (!hasText(passage)) {
      addIssue(
        issues,
        "READING_TEXT_MISSING",
        "WARNING",
        "Okuma metni eksik",
        "Reading kaydında metin bulunamadı.",
        location
      );
    }

    asArray(entry.questions).forEach((question, questionIndex) => {
      inspectQuestion(
        question,
        `${location} / Soru ${questionIndex + 1}`,
        issues
      );
    });

    asArray(entry.vocabulary).forEach((word, wordIndex) => {
      if (!isRecord(word)) return;

      const wordText = firstText(
        word.word,
        word.term,
        word.english
      );

      const meaning = firstText(
        word.turkishMeaning,
        word.meaningTr,
        word.meaning_tr,
        word.translation,
        word.turkish,
        word.trMeaning,
        word.meaning
      );

      if (!wordText || !meaning) {
        addIssue(
          issues,
          "READING_VOCABULARY_INCOMPLETE",
          "WARNING",
          "Reading kelime bilgisi eksik",
          "Okuma parçasına bağlı kelime veya Türkçe anlam kontrol edilmeli.",
          `${location} / Kelime ${wordIndex + 1}`
        );
      }
    });
  });
}

function inspectListening(
  entries: unknown[],
  issues: ContentQualityIssue[]
): void {
  entries.forEach((entry, index) => {
    const location = `Listening ${index + 1}`;

    if (!isRecord(entry)) {
      addIssue(
        issues,
        "INVALID_LISTENING",
        "WARNING",
        "Listening kaydı okunamadı",
        "Dinleme kaydı beklenen veri yapısında değil.",
        location
      );
      return;
    }

    const source =
      entry.audioUrl ??
      entry.audioBase64 ??
      entry.transcript ??
      entry.text;

    if (!hasText(source)) {
      addIssue(
        issues,
        "LISTENING_SOURCE_MISSING",
        "WARNING",
        "Listening kaynağı eksik",
        "Dinleme kaydında ses bağlantısı veya metin dökümü bulunamadı.",
        location
      );
    }
  });
}

function inspectWriting(
  entries: unknown[],
  issues: ContentQualityIssue[]
): void {
  entries.forEach((entry, index) => {
    const location = `Writing ${index + 1}`;

    if (!isRecord(entry)) {
      addIssue(
        issues,
        "INVALID_WRITING",
        "WARNING",
        "Writing kaydı okunamadı",
        "Yazma görevi beklenen veri yapısında değil.",
        location
      );
      return;
    }

    const taskText =
      entry.prompt ??
      entry.description ??
      entry.instructions ??
      entry.task;

    const validTask =
      hasText(taskText) ||
      (Array.isArray(taskText) && taskText.some(hasText));

    if (!validTask) {
      addIssue(
        issues,
        "WRITING_TASK_MISSING",
        "WARNING",
        "Writing görevi eksik",
        "Yazma görevinin açıklaması veya yönergesi bulunamadı.",
        location
      );
    }
  });
}

function inspectTranslations(
  entries: unknown[],
  issues: ContentQualityIssue[]
): void {
  entries.forEach((entry, index) => {
    const location = `Çeviri ${index + 1}`;

    if (!isRecord(entry)) {
      addIssue(
        issues,
        "INVALID_TRANSLATION",
        "WARNING",
        "Çeviri kaydı okunamadı",
        "Çeviri görevi beklenen veri yapısında değil.",
        location
      );
      return;
    }

    const sourceText =
      entry.sourceText ??
      entry.originalText ??
      entry.text ??
      entry.question;

    if (!hasText(sourceText)) {
      addIssue(
        issues,
        "TRANSLATION_SOURCE_MISSING",
        "WARNING",
        "Çeviri metni eksik",
        "Çeviri görevinin kaynak cümlesi veya paragrafı bulunamadı.",
        location
      );
    }
  });
}

function inspectGrammar(
  entries: unknown[],
  issues: ContentQualityIssue[]
): void {
  entries.forEach((entry, index) => {
    const location = `Grammar ${index + 1}`;

    if (typeof entry === "string") {
      if (!entry.trim()) {
        addIssue(
          issues,
          "GRAMMAR_TOPIC_EMPTY",
          "WARNING",
          "Grammar konusu boş",
          "Dilbilgisi konusu adı eksik.",
          location
        );
      }
      return;
    }

    if (isRecord(entry) && !hasText(entry.title ?? entry.topic)) {
      addIssue(
        issues,
        "GRAMMAR_TOPIC_TITLE_MISSING",
        "WARNING",
        "Grammar konusu başlıksız",
        "Dilbilgisi konusu için başlık bulunamadı.",
        location
      );
    }
  });
}

function isDuplicateClassificationWarning(
  warning: string
): boolean {
  const text = warning.toLocaleLowerCase("tr");

  return (
    text.includes("sınav türü") ||
    text.includes("sınav/modül/seviye") ||
    text.includes("sınav, modül") ||
    text.includes("yönetici tarafından kontrol") ||
    text.includes("yönetici onayı") ||
    text.includes("sınıflandırma")
  );
}

export function analyzeContentQuality(
  input: unknown
): ContentQualityReport {
  const data: AnyRecord = isRecord(input) ? input : {};

  const classification = isRecord(data.classification)
    ? data.classification
    : {};

  const extraction = isRecord(data.extraction)
    ? data.extraction
    : {};

  const documentType = normalizeDocumentType(
    data.documentType ?? extraction.documentType
  );

  const issues: ContentQualityIssue[] = [];

  const module = classification.module;
  const level = classification.level;
  const examId = classification.examId;

  const confidence = normalizeConfidence(
    classification.confidence
  );

  const needsAdminConfirmation =
    classification.needsAdminConfirmation === true;

  if (!hasText(data.title)) {
    addIssue(
      issues,
      "TITLE_MISSING",
      "ERROR",
      "İçerik başlığı eksik",
      "İçeriğin tanımlanabilmesi için başlık gerekli."
    );
  }

  if (!hasText(module)) {
    addIssue(
      issues,
      "CLASSIFICATION_MODULE_MISSING",
      "WARNING",
      "Modül belirlenmemiş",
      "İçeriğin Vocabulary, Grammar, Reading, Listening, Writing veya Practice modülü yönetici tarafından seçilmeli."
    );
  }

  if (!hasText(level) || level.toUpperCase() === "UNKNOWN") {
    addIssue(
      issues,
      "CLASSIFICATION_LEVEL_MISSING",
      "WARNING",
      "Seviye belirsiz",
      "CEFR seviyesi yönetici tarafından doğrulanmalı."
    );
  }

  if (!hasText(examId)) {
    addIssue(
      issues,
      "CLASSIFICATION_EXAM_MISSING",
      "WARNING",
      "Sınav türü belirlenmemiş",
      "İçeriğin YDS, YÖKDİL, IELTS, TOEFL, YKS-DİL veya Genel İngilizce kapsamı yönetici tarafından seçilmeli."
    );
  }

  if (confidence === null || confidence < 70) {
    addIssue(
      issues,
      "LOW_CLASSIFICATION_CONFIDENCE",
      "WARNING",
      "Sınıflandırma güveni düşük",
      confidence === null
        ? "AI sınıflandırma güveni bulunamadı."
        : `AI sınıflandırma güveni %${Math.round(confidence)}. Yönetici kontrolü gerekli.`
    );
  }

  if (
    needsAdminConfirmation &&
    !hasClassificationIssue(issues)
  ) {
    addIssue(
      issues,
      "ADMIN_CONFIRMATION_REQUIRED",
      "WARNING",
      "Yönetici onayı gerekli",
      "AI, sınıflandırmanın yönetici tarafından doğrulanmasını öneriyor."
    );
  }

  const vocabulary = asArray(data.vocabulary);
  const reading = asArray(data.reading);
  const questions = asArray(data.questions);
  const listening = asArray(data.listening);

  const writing = [
    ...asArray(data.writing),
    ...asArray(data.writingTasks),
  ];

  const translations = asArray(data.translationTasks);
  const grammarTopics = asArray(data.grammarTopics);

  const moduleName = hasText(module)
    ? module.trim().toUpperCase()
    : "";

  const isMixed = documentType === "MIXED_MATERIAL";

  const checkVocabulary =
    documentType === "VOCABULARY_LIST" ||
    isMixed ||
    moduleName === "VOCABULARY" ||
    vocabulary.length > 0;

  const checkReading =
    documentType === "READING_BOOK" ||
    isMixed ||
    moduleName === "READING" ||
    reading.length > 0;

  const checkQuestions =
    documentType === "QUESTION_BANK" ||
    isMixed ||
    questions.length > 0;

  const checkListening =
    documentType === "LISTENING_MATERIAL" ||
    isMixed ||
    moduleName === "LISTENING" ||
    listening.length > 0;

  const checkWriting =
    documentType === "WRITING_MATERIAL" ||
    isMixed ||
    moduleName === "WRITING" ||
    writing.length > 0;

  const checkTranslations =
    documentType === "TRANSLATION_MATERIAL" ||
    isMixed ||
    translations.length > 0;

  const checkGrammar =
    documentType === "GRAMMAR_BOOK" ||
    isMixed ||
    moduleName === "GRAMMAR" ||
    grammarTopics.length > 0;

  if (checkVocabulary) {
    inspectVocabulary(vocabulary, issues);
  }

  if (checkReading) {
    inspectReading(reading, issues);
  }

  if (checkQuestions) {
    questions.forEach((question, index) => {
      inspectQuestion(
        question,
        `Soru ${index + 1}`,
        issues
      );
    });
  }

  if (checkListening) {
    inspectListening(listening, issues);
  }

  if (checkWriting) {
    inspectWriting(writing, issues);
  }

  if (checkTranslations) {
    inspectTranslations(translations, issues);
  }

  if (checkGrammar) {
    inspectGrammar(grammarTopics, issues);
  }

  asArray(data.warnings).forEach((warning, index) => {
    if (!hasText(warning)) return;

    if (isDuplicateClassificationWarning(warning)) {
      return;
    }

    addIssue(
      issues,
      "AI_EXTRACTION_WARNING",
      "WARNING",
      "AI analiz uyarısı",
      warning,
      `AI uyarısı ${index + 1}`
    );
  });

  const errors = issues.filter(
    (issue) => issue.severity === "ERROR"
  ).length;

  const warnings = issues.filter(
    (issue) => issue.severity === "WARNING"
  ).length;

  const score = Math.max(
    0,
    Math.min(100, 100 - errors * 20 - warnings * 5)
  );

  const status: ContentQualityStatus =
    errors > 0
      ? "INCOMPLETE"
      : warnings > 0
        ? "REVIEW_REQUIRED"
        : "READY_FOR_REVIEW";

  const classificationNeedsReview =
    needsAdminConfirmation ||
    !hasText(module) ||
    !hasText(level) ||
    level.toUpperCase() === "UNKNOWN" ||
    !hasText(examId) ||
    confidence === null ||
    confidence < 70;

  return {
    score,
    errors,
    warnings,
    classificationConfidence: classificationNeedsReview
      ? null
      : confidence,
    status,
    issues,
  };
}

import {
  addDoc,
  collection,
  doc,
  getDoc,
  getDocs,
  query,
  where,
  serverTimestamp,
  Timestamp,
  runTransaction,
  setDoc,
  deleteDoc,
} from "firebase/firestore";

import { db } from "../config/firebase";

import type {
  LearningService,
  AnswerMetadata,
  ListeningExercise,
  ListeningProgress,
  WritingSubmissionInput,
  WritingSubmission,
  WritingDraftInput,
  WritingDraft,
  ActivitySessionInput,
  ActivitySession,
  VocabularyProgressSummary,
  PracticeSessionQuestionInput,
  PracticeSessionQuestion,
} from "./interfaces/LearningService";

import type {
  ExamId,
  YokdilField,
  VocabularyWord,
  ReadingPassage,
  WritingTask,
  PracticeQuestion,
  ProgressSummary,
  DailyReview,
} from "../types";

type DataRecord = {
  [key: string]: any;
  id?: string;
};

export class FirebaseLearningService implements LearningService {
  // --------------------------------------------------
  // DATA HELPERS
  // --------------------------------------------------

  private toRecord(value: unknown): DataRecord {
    if (
      typeof value === "object" &&
      value !== null &&
      !Array.isArray(value)
    ) {
      return value as DataRecord;
    }

    return {};
  }

  private getContent(item: DataRecord): DataRecord {
    return this.toRecord(item.content);
  }

  private getArray(value: unknown): DataRecord[] {
    if (!Array.isArray(value)) {
      return [];
    }

    return value
      .filter(
        (entry) =>
          typeof entry === "object" &&
          entry !== null &&
          !Array.isArray(entry)
      )
      .map((entry) => this.toRecord(entry));
  }

  private canonicalExam(value: unknown): string {
    const compact = String(value ?? "")
      .trim()
      .toLocaleUpperCase("tr-TR")
      .replace(/İ/g, "I")
      .replace(/Ş/g, "S")
      .replace(/Ğ/g, "G")
      .replace(/Ü/g, "U")
      .replace(/Ö/g, "O")
      .replace(/Ç/g, "C")
      .replace(/[^A-Z0-9]/g, "");

    if (!compact) return "";
    if (compact === "YDS") return "YDS";
    if (compact.startsWith("YOKDIL")) return "YOKDIL";
    if (compact === "IELTS" || compact.startsWith("IELTS")) return "IELTS";
    if (compact === "TOEFL" || compact.startsWith("TOEFL")) return "TOEFL";

    if (
      compact === "YKSDIL" ||
      compact === "YKSDILI" ||
      compact === "YKSFOREIGNLANGUAGE"
    ) {
      return "YKS_DIL";
    }

    if (
      compact === "GENERAL" ||
      compact === "GENERALENGLISH" ||
      compact === "GENELINGILIZCE"
    ) {
      return "GENERAL";
    }

    return "";
  }

  private normalizeYokdilField(value: unknown): YokdilField | undefined {
    const normalized = String(value ?? "")
      .trim()
      .toLocaleUpperCase("tr-TR")
      .replace(/İ/g, "I")
      .replace(/Ş/g, "S")
      .replace(/Ğ/g, "G")
      .replace(/Ü/g, "U")
      .replace(/Ö/g, "O")
      .replace(/Ç/g, "C")
      .replace(/[^A-Z]/g, "");

    if (
      normalized === "SCIENCE" ||
      normalized === "FEN" ||
      normalized === "FENBILIMLERI"
    ) {
      return "SCIENCE";
    }

    if (
      normalized === "HEALTH" ||
      normalized === "SAGLIK" ||
      normalized === "SAGLIKBILIMLERI"
    ) {
      return "HEALTH";
    }

    if (
      normalized === "SOCIAL" ||
      normalized === "SOSYAL" ||
      normalized === "SOSYALBILIMLER"
    ) {
      return "SOCIAL";
    }

    return undefined;
  }

  private getYokdilFields(
    ...sources: unknown[]
  ): YokdilField[] {
    const fields = new Set<YokdilField>();

    for (const source of sources) {
      if (Array.isArray(source)) {
        source.forEach((value) => {
          const field = this.normalizeYokdilField(value);
          if (field) fields.add(field);
        });

        continue;
      }

      const field = this.normalizeYokdilField(source);

      if (field) {
        fields.add(field);
      }
    }

    return Array.from(fields);
  }

  private matchesYokdilField(
    item: DataRecord,
    selectedField?: YokdilField
  ): boolean {
    if (!selectedField) {
      return true;
    }

    const content = this.getContent(item);
    const classification = this.toRecord(content.classification);
    const itemClassification = this.toRecord(item.classification);

    const fields = this.getYokdilFields(
      item.yokdilField,
      item.yokdilFields,
      content.yokdilField,
      content.yokdilFields,
      classification.yokdilField,
      classification.yokdilFields,
      itemClassification.yokdilField,
      itemClassification.yokdilFields
    );

    return fields.includes(selectedField);
  }

  private matchesVocabularyField(
    word: DataRecord,
    selectedField?: YokdilField
  ): boolean {
    if (!selectedField) {
      return true;
    }

    const fields = this.getYokdilFields(
      word.yokdilField,
      word.yokdilFields,
      word.field,
      word.fields
    );

    return fields.includes(selectedField);
  }

  private matchesExam(
    item: DataRecord,
    examId: ExamId
  ): boolean {
    const content = this.getContent(item);
    const classification = this.toRecord(content.classification);

    const itemExam = this.canonicalExam(
      item.examId ||
      content.examId ||
      classification.examId ||
      ""
    );

    if (itemExam === "GENERAL") {
      return true;
    }

    if (!itemExam) {
      return false;
    }

    return itemExam === examId;
  }

  private hasModule(
    item: DataRecord,
    module: string
  ): boolean {
    const normalizedModule = module.trim().toUpperCase();

    const content = this.getContent(item);
    const classification = this.toRecord(content.classification);
    const itemClassification = this.toRecord(item.classification);

    const primaryModules = [
      item.module,
      content.module,
      classification.module,
      itemClassification.module,
    ];

    if (
      primaryModules.some(
        (value) =>
          String(value || "").trim().toUpperCase() === normalizedModule
      )
    ) {
      return true;
    }

    const detectedModules = [
      ...(Array.isArray(item.detectedModules)
        ? item.detectedModules
        : []),
      ...(Array.isArray(content.detectedModules)
        ? content.detectedModules
        : []),
    ];

    return detectedModules.some(
      (value: unknown) =>
        typeof value === "string" &&
        value.trim().toUpperCase() === normalizedModule
    );
  }

  private addContentMetadata(
    entry: DataRecord,
    item: DataRecord,
    index: number,
    prefix: string
  ): DataRecord {
    const content = this.getContent(item);
    const classification = this.toRecord(content.classification);
    const itemClassification = this.toRecord(item.classification);

    const yokdilFields = this.getYokdilFields(
      entry.yokdilField,
      entry.yokdilFields,
      item.yokdilField,
      item.yokdilFields,
      content.yokdilField,
      content.yokdilFields,
      classification.yokdilField,
      classification.yokdilFields,
      itemClassification.yokdilField,
      itemClassification.yokdilFields
    );

    return {
      ...entry,

      id: String(entry.id || `${item.id}_${prefix}_${index}`),

      examId:
        this.canonicalExam(entry.examId) ||
        this.canonicalExam(item.examId) ||
        this.canonicalExam(content.examId) ||
        this.canonicalExam(classification.examId) ||
        this.canonicalExam(itemClassification.examId) ||
        undefined,

      level:
        entry.level ||
        item.level ||
        content.level ||
        classification.level ||
        itemClassification.level ||
        "UNKNOWN",

      yokdilField:
        this.normalizeYokdilField(entry.yokdilField) ||
        this.normalizeYokdilField(item.yokdilField) ||
        this.normalizeYokdilField(content.yokdilField) ||
        this.normalizeYokdilField(classification.yokdilField) ||
        this.normalizeYokdilField(itemClassification.yokdilField) ||
        yokdilFields[0] ||
        undefined,

      yokdilFields:
        yokdilFields.length > 0 ? yokdilFields : undefined,

      source:
        entry.source ||
        item.source ||
        undefined,

      createdAt:
        entry.createdAt ||
        item.createdAt ||
        undefined,
    };
  }

  private textValue(value: unknown): string {
    return typeof value === "string" ? value.trim() : "";
  }

  private vocabularyEntries(value: unknown): DataRecord[] {
    if (Array.isArray(value)) {
      return value.flatMap((entry) => {
        if (typeof entry === "string" && entry.trim()) {
          return [{ word: entry.trim() }];
        }

        const record = this.toRecord(entry);

        return Object.keys(record).length > 0 ? [record] : [];
      });
    }

    const record = this.toRecord(value);

    if (this.textValue(record.word) || this.textValue(record.term)) {
      return [record];
    }

    return [];
  }

  private toVocabularyWord(
    entry: DataRecord
  ): VocabularyWord | null {
    const word = this.textValue(
      entry.word || entry.term || entry.expression
    );

    if (!word) return null;

    const meaning =
      this.textValue(entry.turkishMeaning) ||
      this.textValue(entry.meaning) ||
      this.textValue(entry.englishMeaning) ||
      this.textValue(entry.definition);

    let example = this.textValue(entry.example);
    let exampleMeaning = this.textValue(entry.exampleMeaning);

    const examples = Array.isArray(entry.examples)
      ? entry.examples
      : [];

    if (!example && examples.length > 0) {
      const first = examples[0];

      if (typeof first === "string") {
        example = first.trim();
      } else {
        const exampleRecord = this.toRecord(first);

        example =
          this.textValue(exampleRecord.sentence) ||
          this.textValue(exampleRecord.english) ||
          this.textValue(exampleRecord.example) ||
          this.textValue(exampleRecord.text);

        exampleMeaning =
          this.textValue(exampleRecord.turkishMeaning) ||
          this.textValue(exampleRecord.meaning) ||
          this.textValue(exampleRecord.translation) ||
          this.textValue(exampleRecord.turkish);
      }
    }

    const examId = this.canonicalExam(entry.examId);

    const yokdilFields = this.getYokdilFields(
      entry.yokdilField,
      entry.yokdilFields,
      entry.field,
      entry.fields
    );

    return {
      id: String(entry.id || "").replace(/\//g, "_"),

      examId: (
        examId === "YDS" ||
        examId === "YOKDIL" ||
        examId === "IELTS" ||
        examId === "TOEFL" ||
        examId === "YKS_DIL" ||
        examId === "GENERAL"
          ? examId
          : "GENERAL"
      ) as ExamId,

      word,
      meaning,
      example,
      exampleMeaning,

      pronunciation:
        this.textValue(entry.pronunciation) || undefined,

      level:
        this.textValue(entry.level) || "UNKNOWN",

      yokdilField:
        this.normalizeYokdilField(entry.yokdilField) ||
        yokdilFields[0] ||
        undefined,

      yokdilFields:
        yokdilFields.length > 0 ? yokdilFields : undefined,
    };
  }

  private optionList(value: unknown): string[] {
    if (Array.isArray(value)) {
      return value
        .map((option) => {
          if (typeof option === "string") return option.trim();

          const record = this.toRecord(option);

          return (
            this.textValue(record.text) ||
            this.textValue(record.option) ||
            this.textValue(record.value) ||
            this.textValue(record.answer)
          );
        })
        .filter(Boolean);
    }

    const record = this.toRecord(value);

    return ["A", "B", "C", "D", "E"]
      .map((key) => this.textValue(record[key]))
      .filter(Boolean);
  }

  private answerIndex(
    answer: unknown,
    options: string[]
  ): number {
    if (typeof answer === "number" && Number.isInteger(answer)) {
      if (answer >= 0 && answer < options.length) return answer;
      if (answer >= 1 && answer <= options.length) return answer - 1;
    }

    if (typeof answer === "string") {
      const normalized = answer.trim();
      const letter = normalized.match(/^([A-E])(?:[).:\s-]|$)/i);

      if (letter) {
        const index = letter[1].toUpperCase().charCodeAt(0) - 65;
        if (index >= 0 && index < options.length) return index;
      }

      if (/^\d+$/.test(normalized)) {
        const numeric = Number(normalized);

        if (numeric >= 1 && numeric <= options.length) return numeric - 1;
        if (numeric >= 0 && numeric < options.length) return numeric;
      }

      const optionIndex = options.findIndex(
        (option) => option.toLowerCase() === normalized.toLowerCase()
      );

      if (optionIndex >= 0) return optionIndex;
    }

    return -1;
  }

  private toPracticeQuestion(
    entry: DataRecord,
    item: DataRecord,
    index: number,
    prefix: string
  ): PracticeQuestion | null {
    const withMeta = this.addContentMetadata(
      entry,
      item,
      index,
      prefix
    );

    const question =
      this.textValue(withMeta.question) ||
      this.textValue(withMeta.questionText) ||
      this.textValue(withMeta.prompt) ||
      this.textValue(withMeta.text);

    const options = this.optionList(
      withMeta.options ?? withMeta.choices ?? withMeta.answers
    );

    const correctAnswer = this.answerIndex(
      withMeta.correctAnswer ??
      withMeta.answer ??
      withMeta.correctOption ??
      withMeta.answerKey,
      options
    );

    if (!question || options.length < 2 || correctAnswer < 0) {
      return null;
    }

    const examId = this.canonicalExam(withMeta.examId);

    return {
      id: String(
        withMeta.id || `${item.id}_${prefix}_${index}`
      ).replace(/\//g, "_"),

      examId: (
        examId === "YDS" ||
        examId === "YOKDIL" ||
        examId === "IELTS" ||
        examId === "TOEFL" ||
        examId === "YKS_DIL" ||
        examId === "GENERAL"
          ? examId
          : "GENERAL"
      ) as ExamId,

      question,
      options,
      correctAnswer,

      explanation:
        this.textValue(withMeta.explanation) ||
        this.textValue(withMeta.answerExplanation),

      yokdilField:
        this.normalizeYokdilField(withMeta.yokdilField) ||
        undefined,

      skill: withMeta.skill || undefined,
      passageTitle:
        this.textValue(withMeta.passageTitle) || undefined,
      passageContent:
        this.textValue(withMeta.passageContent) || undefined,
    };
  }

  /**
   * Aynı cevabın aynı görev için sabit bir belge kimliği üretmesini sağlar.
   * İki ayrı hash kullanılarak çakışma ihtimali azaltılır.
   */
  private createWritingSubmissionId(
    examId: ExamId,
    taskId: string,
    answer: string
  ): string {
    const normalized = [
      examId,
      taskId.trim(),
      answer.trim().replace(/\s+/g, " "),
    ].join("::");

    let hash1 = 2166136261;
    let hash2 = 5381;

    for (let index = 0; index < normalized.length; index += 1) {
      const code = normalized.charCodeAt(index);

      hash1 = Math.imul(hash1 ^ code, 16777619);
      hash2 = Math.imul(hash2, 33) ^ code;
    }

    const first = (hash1 >>> 0).toString(16).padStart(8, "0");
    const second = (hash2 >>> 0).toString(16).padStart(8, "0");

    return `writing_${first}${second}`;
  }

  /**
   * Taslak belge kimliği kullanıcı, sınav ve görev için sabittir.
   */
  private createWritingDraftId(
    examId: ExamId,
    taskId: string
  ): string {
    return `${encodeURIComponent(String(examId))}__${encodeURIComponent(
      taskId.trim()
    )}`;
  }

  /**
   * Öğrenci yalnızca yayınlanmış ve aktif içerikleri görür.
   * Firebase tek içerik kaynağıdır.
   */
  private async getPublishedItems(): Promise<DataRecord[]> {
    const contentQuery = query(
      collection(db, "contentItems"),
      where("status", "==", "PUBLISHED"),
      where("isActive", "==", true)
    );

    const snapshot = await getDocs(contentQuery);

    return snapshot.docs.map((item): DataRecord => ({
      id: item.id,
      ...item.data(),
    }));
  }

  private toDate(value: any): Date | null {
    if (!value) {
      return null;
    }

    if (value instanceof Date) {
      return value;
    }

    if (typeof value.toDate === "function") {
      return value.toDate();
    }

    const date = new Date(value);

    return Number.isNaN(date.getTime()) ? null : date;
  }

  private getReviewIntervalDays(
    consecutiveReviewCount: number
  ): number {
    const intervals = [1, 3, 7, 14];

    const index = Math.min(
      Math.max(consecutiveReviewCount - 1, 0),
      intervals.length - 1
    );

    return intervals[index];
  }

  private isReviewDue(progress: DataRecord): boolean {
    const status = String(
      progress.status ??
      (progress.knewIt === true ? "LEARNED" : "REVIEW")
    ).toUpperCase();

    const nextReviewAt = this.toDate(progress.nextReviewAt);

    if (!nextReviewAt) {
      return status === "REVIEW";
    }

    return nextReviewAt.getTime() <= Date.now();
  }

  private getToday(): string {
    const now = new Date();

    const year = now.getFullYear();
    const month = String(now.getMonth() + 1).padStart(2, "0");
    const day = String(now.getDate()).padStart(2, "0");

    return `${year}-${month}-${day}`;
  }

  // --------------------------------------------------
  // VOCABULARY
  // --------------------------------------------------

  async getVocabulary(
    examId: ExamId,
    yokdilField?: YokdilField
  ): Promise<VocabularyWord[]> {
    try {
      const publishedItems = await this.getPublishedItems();

      const allWords: DataRecord[] = [];

      for (const item of publishedItems) {
        if (
          !this.matchesExam(item, examId) ||
          !this.hasModule(item, "VOCABULARY")
        ) {
          continue;
        }

        if (
          examId === "YOKDIL" &&
          yokdilField &&
          !this.matchesYokdilField(item, yokdilField)
        ) {
          const content = this.getContent(item);

          const itemFields = this.getYokdilFields(
            item.yokdilField,
            item.yokdilFields,
            content.yokdilField,
            content.yokdilFields
          );

          if (itemFields.length > 0) {
            continue;
          }
        }

        const content = this.getContent(item);

        const words = [
          ...this.vocabularyEntries(content.vocabulary),
          ...this.vocabularyEntries(content.words),
          ...this.vocabularyEntries(content.wordList),
          ...this.vocabularyEntries(content.vocabularyList),
        ];

        if (
          words.length === 0 &&
          (
            this.textValue(content.word) ||
            this.textValue(content.term)
          )
        ) {
          words.push(content);
        }

        words.forEach((word, index) => {
          allWords.push(
            this.addContentMetadata(
              word,
              item,
              index,
              "word"
            )
          );
        });
      }

      const uniqueWords = new Map<string, DataRecord>();

      for (const word of allWords) {
        const normalizedWord = String(
          word.word || word.term || ""
        )
          .trim()
          .toLocaleLowerCase("en");

        if (!normalizedWord) {
          continue;
        }

        const normalizedMeaning = String(
          word.turkishMeaning ||
          word.meaning ||
          ""
        )
          .trim()
          .toLocaleLowerCase("tr");

        const key = `${normalizedWord}::${normalizedMeaning}`;

        if (!uniqueWords.has(key)) {
          uniqueWords.set(key, word);
        }
      }

      return Array.from(uniqueWords.values()).flatMap((word) => {
        if (
          examId === "YOKDIL" &&
          yokdilField &&
          !this.matchesVocabularyField(word, yokdilField)
        ) {
          return [];
        }

        const normalized = this.toVocabularyWord(word);

        return normalized ? [normalized] : [];
      });
    } catch (error) {
      console.error("Vocabulary loading error:", error);

      throw new Error(
        "Kelime listesi Firebase üzerinden yüklenemedi."
      );
    }
  }


  // --------------------------------------------------
  // VOCABULARY PROGRESS
  // --------------------------------------------------

  async getVocabularyProgress(
    userId: string,
    examId: ExamId,
    wordIds: string[],
    _yokdilField?: YokdilField
  ): Promise<VocabularyProgressSummary> {
    if (!userId) {
      throw new Error("Kullanıcı girişi gerekli.");
    }

    try {
      const snapshot = await getDocs(
        collection(db, "users", userId, "wordProgress")
      );

      const validWordIds = new Set(wordIds);
      const learnedWordIds: string[] = [];
      const reviewWordIds: string[] = [];

      snapshot.docs.forEach((item) => {
        if (!validWordIds.has(item.id)) {
          return;
        }

        const data = item.data();

        if (
          data.examId &&
          this.canonicalExam(data.examId) !== examId
        ) {
          return;
        }

        const status = String(
          data.status ??
          (data.knewIt === true ? "LEARNED" : "REVIEW")
        ).toUpperCase();

        // Tekrar Et olarak işaretlenen kelimeler
        // tekrar tarihi beklenmeden listede gösterilir.
        if (status === "REVIEW") {
          reviewWordIds.push(item.id);
          return;
        }

        // Öğrenilmiş kelimelerin tekrar zamanı geldiyse
        // tekrar listesine alınır.
        if (status === "LEARNED") {
          if (this.isReviewDue(data)) {
            reviewWordIds.push(item.id);
          } else {
            learnedWordIds.push(item.id);
          }
        }
      });

      return {
        totalWords: wordIds.length,
        learnedCount: learnedWordIds.length,
        reviewCount: reviewWordIds.length,
        learnedWordIds,
        reviewWordIds,
      };
    } catch (error) {
      console.error("Vocabulary progress error:", error);

      throw new Error(
        "Kelime ilerlemesi Firebase üzerinden yüklenemedi."
      );
    }
  }

  // --------------------------------------------------
  // WORD PROGRESS AND HISTORY
  // --------------------------------------------------

  async markWordReviewed(
    userId: string,
    wordId: string,
    knewIt: boolean,
    examId?: ExamId
  ): Promise<void> {
    if (!userId || !wordId) {
      throw new Error("Kullanıcı veya kelime bilgisi eksik.");
    }

    try {
      const progressRef = doc(
        db,
        "users",
        userId,
        "wordProgress",
        wordId
      );

      const historyCollection = collection(
        db,
        "users",
        userId,
        "wordProgress",
        wordId,
        "history"
      );

      const historyRef = doc(historyCollection);
      const today = this.getToday();

      await runTransaction(db, async (transaction) => {
        const previousSnapshot = await transaction.get(progressRef);

        const previousData = previousSnapshot.exists()
          ? previousSnapshot.data()
          : {};

        const previousReviewCount = Math.max(
          0,
          Number(previousData.reviewCount ?? 0)
        );

        const previousConsecutiveCount = Math.max(
          0,
          Number(previousData.consecutiveReviewCount ?? 0)
        );

        const status = knewIt ? "LEARNED" : "REVIEW";

        let consecutiveReviewCount = 0;
        let nextReviewAt: Timestamp;

        if (knewIt) {
          consecutiveReviewCount = previousConsecutiveCount + 1;

          const intervalDays = this.getReviewIntervalDays(
            consecutiveReviewCount
          );

          const nextDate = new Date();
          nextDate.setDate(nextDate.getDate() + intervalDays);

          nextReviewAt = Timestamp.fromDate(nextDate);
        } else {
          consecutiveReviewCount = 0;

          // Tekrar Et seçildiğinde kelime hemen tekrar listesine girer.
          nextReviewAt = Timestamp.fromDate(
            new Date(Date.now() - 1000)
          );
        }

        const reviewCount = previousReviewCount + 1;

        transaction.set(
          progressRef,
          {
            wordId,
            status,
            knewIt,

            ...(examId ? { examId } : {}),

            reviewCount,
            consecutiveReviewCount,

            lastReviewedAt: serverTimestamp(),
            lastReviewedDate: today,

            reviewedAt: serverTimestamp(),
            nextReviewAt,

            updatedAt: serverTimestamp(),
          },
          { merge: true }
        );

        transaction.set(historyRef, {
          wordId,
          status,
          knewIt,

          ...(examId ? { examId } : {}),

          reviewNumber: reviewCount,
          consecutiveReviewCount,

          nextReviewAt,

          reviewedAt: serverTimestamp(),
          reviewedDate: today,
        });
      });
    } catch (error) {
      console.error("Word progress saving error:", error);

      throw new Error(
        "Kelime ilerlemesi ve tekrar geçmişi kaydedilemedi."
      );
    }
  }

  // --------------------------------------------------
  // VOCABULARY REVIEW VIEW COUNTER
  // --------------------------------------------------

  /**
   * Tekrar listesindeki bir kelimenin anlamı açıldığında
   * görüntüleme sayısını Firebase üzerinde artırır.
   *
   * Öğrenildi / tekrar et durumuna dokunmaz.
   * Mevcut reviewCount alanını değiştirmez.
   */
  async recordVocabularyReviewView(
    userId: string,
    wordId: string,
    examId: ExamId
  ): Promise<number> {
    if (!userId || !wordId || !examId) {
      throw new Error(
        "Kullanıcı, kelime veya sınav bilgisi eksik."
      );
    }

    try {
      const safeWordId = encodeURIComponent(wordId);
      const safeExamId = encodeURIComponent(String(examId));

      // Kelimeye ve sınava özel görüntüleme kaydı.
      const viewRef = doc(
        db,
        "users",
        userId,
        "vocabularyReviewViews",
        `${safeExamId}__${safeWordId}`
      );

      // Sınava ait toplam görüntüleme sayacı.
      const statsRef = doc(
        db,
        "users",
        userId,
        "vocabularyReviewStats",
        String(examId)
      );

      const newTotal = await runTransaction(
        db,
        async (transaction) => {
          // Transaction içindeki bütün okumalar yazmalardan önce yapılır.
          const [viewSnapshot, statsSnapshot] =
            await Promise.all([
              transaction.get(viewRef),
              transaction.get(statsRef),
            ]);

          const previousWordCount = viewSnapshot.exists()
            ? Math.max(
                0,
                Number(viewSnapshot.data().viewCount) || 0
              )
            : 0;

          const previousTotal = statsSnapshot.exists()
            ? Math.max(
                0,
                Number(
                  statsSnapshot.data().totalReviewViews
                ) || 0
              )
            : 0;

          const nextWordCount = previousWordCount + 1;
          const nextTotal = previousTotal + 1;

          transaction.set(
            viewRef,
            {
              wordId,
              examId,
              viewCount: nextWordCount,
              lastViewedAt: serverTimestamp(),
              updatedAt: serverTimestamp(),
            },
            { merge: true }
          );

          transaction.set(
            statsRef,
            {
              examId,
              totalReviewViews: nextTotal,
              updatedAt: serverTimestamp(),
            },
            { merge: true }
          );

          return nextTotal;
        }
      );

      return newTotal;
    } catch (error) {
      console.error(
        "Vocabulary review view recording error:",
        error
      );

      throw new Error(
        "Kelime tekrar görüntülemesi Firebase'e kaydedilemedi."
      );
    }
  }

  /**
   * Kullanıcının ilgili sınav için toplam tekrar anlamı
   * görüntüleme sayısını getirir.
   */
  async getVocabularyReviewViewCount(
    userId: string,
    examId: ExamId
  ): Promise<number> {
    if (!userId || !examId) {
      throw new Error(
        "Kullanıcı veya sınav bilgisi eksik."
      );
    }

    try {
      const statsRef = doc(
        db,
        "users",
        userId,
        "vocabularyReviewStats",
        String(examId)
      );

      const snapshot = await getDoc(statsRef);

      if (!snapshot.exists()) {
        return 0;
      }

      const total = Number(
        snapshot.data().totalReviewViews ?? 0
      );

      return Number.isFinite(total)
        ? Math.max(0, total)
        : 0;
    } catch (error) {
      console.error(
        "Vocabulary review view count loading error:",
        error
      );

      throw new Error(
        "Kelime tekrar görüntüleme sayısı Firebase üzerinden yüklenemedi."
      );
    }
  }

  // --------------------------------------------------
  // DAILY REVIEW
  // --------------------------------------------------

  async getDailyReview(
    userId: string,
    examId: ExamId,
    yokdilField?: YokdilField
  ): Promise<DailyReview> {
    if (!userId) {
      throw new Error("Kullanıcı girişi gerekli.");
    }

    try {
      const [words, progressSnapshot] = await Promise.all([
        this.getVocabulary(examId, yokdilField),

        getDocs(
          collection(db, "users", userId, "wordProgress")
        ),
      ]);

      const today = this.getToday();

      const progressMap = new Map<string, DataRecord>();

      progressSnapshot.docs.forEach((item) => {
        progressMap.set(item.id, item.data());
      });

      const wordIds: string[] = [];
      const completedWordIds: string[] = [];

      for (const word of words) {
        const wordId = String(word.id ?? "").trim();

        if (!wordId) {
          continue;
        }

        const progress = progressMap.get(wordId);

        if (!progress) {
          continue;
        }

        if (
          progress.examId &&
          this.canonicalExam(progress.examId) !== examId
        ) {
          continue;
        }

        const lastReviewedDate = String(
          progress.lastReviewedDate ?? ""
        );

        const lastReviewedAt = this.toDate(
          progress.lastReviewedAt
        );

        // Eski kayıtlar için tarih kontrolü.
        const legacyDate = lastReviewedAt
          ? [
              lastReviewedAt.getFullYear(),
              String(lastReviewedAt.getMonth() + 1).padStart(2, "0"),
              String(lastReviewedAt.getDate()).padStart(2, "0"),
            ].join("-")
          : "";

        const completedToday =
          lastReviewedDate === today ||
          (!lastReviewedDate && legacyDate === today);

        if (completedToday) {
          completedWordIds.push(wordId);
        }

        const status = String(
          progress.status ??
          (progress.knewIt === true ? "LEARNED" : "REVIEW")
        ).toUpperCase();

        const needsReview =
          status === "REVIEW" ||
          (
            status === "LEARNED" &&
            this.isReviewDue(progress)
          );

        if (needsReview) {
          wordIds.push(wordId);
        }
      }

      return {
        userId,
        examId,
        wordIds,
        completedWordIds,
        date: today,
      };
    } catch (error) {
      console.error("Daily review loading error:", error);

      throw new Error(
        "Günlük tekrar listesi Firebase üzerinden yüklenemedi."
      );
    }
  }

  // --------------------------------------------------
  // READING
  // --------------------------------------------------

  async getReading(
    examId: ExamId
  ): Promise<ReadingPassage[]> {
    try {
      const items = await this.getPublishedItems();

      const passages: DataRecord[] = [];

      for (const item of items) {
        if (
          !this.matchesExam(item, examId) ||
          !this.hasModule(item, "READING")
        ) {
          continue;
        }

        const content = this.getContent(item);
        const readingItems = this.getArray(content.reading);

        if (
          readingItems.length === 0 &&
          (
            this.textValue(content.passage) ||
            this.textValue(content.content) ||
            this.textValue(content.text)
          )
        ) {
          readingItems.push(content);
        }

        readingItems.forEach((reading, index) => {
          let passageText =
            reading.content ||
            reading.passage ||
            reading.text ||
            reading.readingText ||
            reading.body ||
            "";

          if (!passageText && Array.isArray(reading.paragraphs)) {
            passageText = reading.paragraphs
              .map((paragraph: unknown) =>
                typeof paragraph === "string"
                  ? paragraph
                  : this.toRecord(paragraph).text || ""
              )
              .filter(Boolean)
              .join("\n\n");
          }

          if (
            typeof passageText !== "string" ||
            !passageText.trim()
          ) {
            console.warn(
              "Reading kaydında metin bulunamadı:",
              item.id,
              index
            );

            return;
          }

          passages.push(
            this.addContentMetadata(
              {
                ...reading,

                title:
                  reading.title ||
                  item.title ||
                  content.title ||
                  "Reading Passage",

                content: passageText.trim(),

                questions: this.getArray(reading.questions).flatMap(
                  (question, questionIndex) => {
                    const normalized = this.toPracticeQuestion(
                      question,
                      item,
                      index * 100 + questionIndex,
                      "reading_question"
                    );

                    return normalized ? [normalized] : [];
                  }
                ),
              },
              item,
              index,
              "reading"
            )
          );
        });
      }

      return passages as unknown as ReadingPassage[];
    } catch (error) {
      console.error("Reading loading error:", error);

      throw new Error(
        "Okuma metinleri Firebase üzerinden yüklenemedi."
      );
    }
  }

  // --------------------------------------------------
  // LISTENING
  // --------------------------------------------------

  async getListening(
    examId: ExamId
  ): Promise<ListeningExercise[]> {
    try {
      const items = await this.getPublishedItems();

      const exercises: DataRecord[] = [];

      for (const item of items) {
        if (
          !this.matchesExam(item, examId) ||
          !this.hasModule(item, "LISTENING")
        ) {
          continue;
        }

        const content = this.getContent(item);

        const listeningItems = [
          ...this.getArray(content.listening),
          ...this.getArray(content.listeningExercises),
          ...this.getArray(content.audioExercises),
        ];

        listeningItems.forEach((exercise, index) => {
          const audioUrl =
            exercise.audioUrl ||
            exercise.audioURL ||
            exercise.audio ||
            exercise.audioFileUrl ||
            "";

          if (
            typeof audioUrl !== "string" ||
            !audioUrl.trim()
          ) {
            console.warn(
              "Listening kaydında ses URL bulunamadı:",
              item.id,
              index
            );

            return;
          }

          const questions = this.getArray(
            exercise.questions
          ).flatMap((question, questionIndex) => {
            const normalized = this.toPracticeQuestion(
              question,
              item,
              index * 100 + questionIndex,
              "listening_question"
            );

            return normalized ? [normalized] : [];
          });

          exercises.push(
            this.addContentMetadata(
              {
                ...exercise,

                title:
                  exercise.title ||
                  item.title ||
                  content.title ||
                  "Listening Exercise",

                audioUrl,

                transcript:
                  exercise.transcript ||
                  exercise.audioTranscript ||
                  "",

                questions,
              },
              item,
              index,
              "listening"
            )
          );
        });
      }

      return exercises as unknown as ListeningExercise[];
    } catch (error) {
      console.error("Listening loading error:", error);

      throw new Error(
        "Listening içerikleri Firebase üzerinden yüklenemedi."
      );
    }
  }

  // --------------------------------------------------
  // LISTENING PROGRESS
  // --------------------------------------------------

  async getListeningProgress(
    userId: string,
    examId: ExamId
  ): Promise<ListeningProgress | null> {
    if (!userId) {
      throw new Error("Kullanıcı girişi gerekli.");
    }

    try {
      const progressRef = doc(
        db,
        "users",
        userId,
        "listeningProgress",
        examId
      );

      const snapshot = await getDoc(progressRef);

      if (!snapshot.exists()) {
        return null;
      }

      const data = snapshot.data();

      return {
        examId,

        exerciseId: String(data.exerciseId || ""),

        exerciseIndex: Math.max(
          0,
          Number(data.exerciseIndex) || 0
        ),

        questionIndex: Math.max(
          0,
          Number(data.questionIndex) || 0
        ),

        correctAnswers: Math.max(
          0,
          Number(data.correctAnswers) || 0
        ),

        wrongAnswers: Math.max(
          0,
          Number(data.wrongAnswers) || 0
        ),

        completed: data.completed === true,

        selectedAnswer:
          typeof data.selectedAnswer === "number"
            ? data.selectedAnswer
            : null,

        submitted: data.submitted === true,
      };
    } catch (error) {
      console.error("Listening progress loading error:", error);

      throw new Error(
        "Listening ilerlemesi Firebase üzerinden yüklenemedi."
      );
    }
  }

  async saveListeningProgress(
    userId: string,
    progress: ListeningProgress
  ): Promise<void> {
    if (!userId) {
      throw new Error("Kullanıcı girişi gerekli.");
    }

    try {
      const progressRef = doc(
        db,
        "users",
        userId,
        "listeningProgress",
        progress.examId
      );

      await setDoc(
        progressRef,
        {
          ...progress,
          updatedAt: serverTimestamp(),
        },
        { merge: true }
      );
    } catch (error) {
      console.error("Listening progress saving error:", error);

      throw new Error(
        "Listening ilerlemesi Firebase'e kaydedilemedi."
      );
    }
  }

  // --------------------------------------------------
  // WRITING TASKS
  // --------------------------------------------------

  async getWriting(
    examId: ExamId
  ): Promise<WritingTask[]> {
    try {
      const items = await this.getPublishedItems();

      const tasks: DataRecord[] = [];
      const seen = new Set<string>();

      for (const item of items) {
        if (
          !this.matchesExam(item, examId) ||
          !this.hasModule(item, "WRITING")
        ) {
          continue;
        }

        const content = this.getContent(item);

        const writingItems = [
          ...this.getArray(content.writing),
          ...this.getArray(content.writingTasks),
        ];

        if (
          writingItems.length === 0 &&
          (
            this.textValue(content.prompt) ||
            this.textValue(content.description)
          )
        ) {
          writingItems.push(content);
        }

        writingItems.forEach((writing, index) => {
          const instructions = Array.isArray(writing.instructions)
            ? writing.instructions
                .map((instruction: unknown) => {
                  if (typeof instruction === "string") {
                    return instruction.trim();
                  }

                  const record = this.toRecord(instruction);

                  return (
                    this.textValue(record.text) ||
                    this.textValue(record.instruction)
                  );
                })
                .filter(Boolean)
            : [
                this.textValue(writing.instruction),
                this.textValue(writing.prompt),
              ].filter(Boolean);

          const task = this.addContentMetadata(
            {
              ...writing,

              title:
                this.textValue(writing.title) ||
                this.textValue(writing.taskType) ||
                this.textValue(item.title) ||
                "Writing Task",

              description:
                this.textValue(writing.description) ||
                this.textValue(writing.prompt) ||
                this.textValue(writing.instruction),

              instructions,

              level:
                this.textValue(writing.level) ||
                this.textValue(item.level) ||
                "UNKNOWN",
            },
            item,
            index,
            "writing"
          );

          const identity = String(
            task.id ||
            task.title ||
            `${item.id}_${index}`
          );

          if (seen.has(identity)) {
            return;
          }

          seen.add(identity);
          tasks.push(task);
        });
      }

      return tasks as unknown as WritingTask[];
    } catch (error) {
      console.error("Writing loading error:", error);

      throw new Error(
        "Writing içerikleri Firebase üzerinden yüklenemedi."
      );
    }
  }

  // --------------------------------------------------
  // SAVE WRITING SUBMISSION
  // --------------------------------------------------

  async saveWritingSubmission(
    userId: string,
    submission: WritingSubmissionInput
  ): Promise<string> {
    if (!userId) {
      throw new Error("Kullanıcı girişi gerekli.");
    }

    const answer = submission.answer.trim();

    if (
      !submission.taskId ||
      !answer
    ) {
      throw new Error(
        "Writing görevi veya öğrenci cevabı eksik."
      );
    }

    try {
      const submissionId = this.createWritingSubmissionId(
        submission.examId,
        submission.taskId,
        answer
      );

      const submissionRef = doc(
        db,
        "users",
        userId,
        "writingSubmissions",
        submissionId
      );

      await runTransaction(db, async (transaction) => {
        const existingSnapshot = await transaction.get(submissionRef);

        const existingData = existingSnapshot.exists()
          ? existingSnapshot.data()
          : null;

        const existingStatus = String(
          existingData?.status || ""
        ).toUpperCase();

        const incomingStatus = submission.status;

        // Aynı cevap daha önce değerlendirilmişse
        // tekrar gönderilmesi mevcut değerlendirmeyi silmez.
        const alreadyEvaluated =
          existingSnapshot.exists() &&
          existingStatus === "EVALUATED";

        const finalStatus = alreadyEvaluated
          ? "EVALUATED"
          : incomingStatus;

        const preserveEvaluation = alreadyEvaluated;

        transaction.set(
          submissionRef,
          {
            examId: submission.examId,
            taskId: submission.taskId,
            taskTitle: submission.taskTitle,

            answer,

            level: submission.level || "",

            feedback: preserveEvaluation
              ? existingData?.feedback || ""
              : submission.feedback || "",

            score: preserveEvaluation
              ? existingData?.score ?? null
              : typeof submission.score === "number"
                ? submission.score
                : null,

            status: finalStatus,

            // İlk oluşturulma tarihini koru.
            ...(existingSnapshot.exists()
              ? {}
              : { createdAt: serverTimestamp() }),

            updatedAt: serverTimestamp(),
          },
          { merge: true }
        );
      });

      return submissionId;
    } catch (error) {
      console.error("Writing submission saving error:", error);

      throw new Error(
        "Writing cevabı Firebase'e kaydedilemedi."
      );
    }
  }

  // --------------------------------------------------
  // GET WRITING SUBMISSIONS
  // --------------------------------------------------

  async getWritingSubmissions(
    userId: string,
    examId: ExamId
  ): Promise<WritingSubmission[]> {
    if (!userId) {
      throw new Error("Kullanıcı girişi gerekli.");
    }

    try {
      const snapshot = await getDocs(
        collection(
          db,
          "users",
          userId,
          "writingSubmissions"
        )
      );

      const submissions: DataRecord[] = snapshot.docs.map(
        (item): DataRecord => ({
          id: item.id,
          ...item.data(),
        })
      );

      const filteredSubmissions = submissions.filter(
        (item) => item.examId === examId
      );

      filteredSubmissions.sort((a, b) => {
        const dateA = this.toDate(a.createdAt)?.getTime() ?? 0;
        const dateB = this.toDate(b.createdAt)?.getTime() ?? 0;

        return dateB - dateA;
      });

      return filteredSubmissions as unknown as WritingSubmission[];
    } catch (error) {
      console.error("Writing submission loading error:", error);

      throw new Error(
        "Writing geçmişi Firebase üzerinden yüklenemedi."
      );
    }
  }

  // --------------------------------------------------
  // SAVE WRITING DRAFT
  // --------------------------------------------------

  async saveWritingDraft(
    userId: string,
    draft: WritingDraftInput
  ): Promise<void> {
    if (!userId) {
      throw new Error("Kullanıcı girişi gerekli.");
    }

    if (!draft.taskId || !draft.examId) {
      throw new Error("Writing taslağı için görev veya sınav bilgisi eksik.");
    }

    try {
      const draftId = this.createWritingDraftId(
        draft.examId,
        draft.taskId
      );

      const draftRef = doc(
        db,
        "users",
        userId,
        "writingDrafts",
        draftId
      );

      const answer = draft.answer ?? "";

      await runTransaction(db, async (transaction) => {
        const existingSnapshot = await transaction.get(draftRef);

        transaction.set(
          draftRef,
          {
            examId: draft.examId,
            taskId: draft.taskId,
            taskTitle: draft.taskTitle,
            answer,
            level: draft.level || "",

            // Taslağın ilk oluşturulma tarihini değiştirme.
            ...(existingSnapshot.exists()
              ? {}
              : { createdAt: serverTimestamp() }),

            updatedAt: serverTimestamp(),
          },
          { merge: true }
        );
      });
    } catch (error) {
      console.error("Writing draft saving error:", error);

      throw new Error(
        "Writing taslağı Firebase'e kaydedilemedi."
      );
    }
  }

  // --------------------------------------------------
  // GET WRITING DRAFTS
  // --------------------------------------------------

   // --------------------------------------------------
  // GET WRITING DRAFTS
  // --------------------------------------------------

  async getWritingDrafts(
    userId: string,
    examId: ExamId
  ): Promise<WritingDraft[]> {
    if (!userId) {
      throw new Error("Kullanıcı girişi gerekli.");
    }

    try {
      const snapshot = await getDocs(
        collection(
          db,
          "users",
          userId,
          "writingDrafts"
        )
      );

      const drafts: WritingDraft[] = [];

      snapshot.docs.forEach((documentSnapshot) => {
        const data = documentSnapshot.data();

        const savedExamId = String(data.examId ?? "");
        const savedTaskId = String(data.taskId ?? "");

        // Sınav veya görev bilgisi eksik kayıtları kullanma.
        if (!savedTaskId || savedExamId !== examId) {
          return;
        }

        const draft: WritingDraft = {
          id: documentSnapshot.id,
          examId: savedExamId as ExamId,
          taskId: savedTaskId,
          taskTitle: String(data.taskTitle ?? ""),
          answer: String(data.answer ?? ""),
          level: String(data.level ?? ""),
          createdAt: data.createdAt,
          updatedAt: data.updatedAt,
        };

        drafts.push(draft);
      });

      drafts.sort((a, b) => {
        const dateA = this.toDate(a.updatedAt)?.getTime() ?? 0;
        const dateB = this.toDate(b.updatedAt)?.getTime() ?? 0;

        return dateB - dateA;
      });

      return drafts;
    } catch (error) {
      console.error("Writing drafts loading error:", error);

      throw new Error(
        "Writing taslakları Firebase üzerinden yüklenemedi."
      );
    }
  }

  // --------------------------------------------------
  // DELETE WRITING DRAFT
  // --------------------------------------------------

  async deleteWritingDraft(
    userId: string,
    examId: ExamId,
    taskId: string
  ): Promise<void> {
    if (!userId) {
      throw new Error("Kullanıcı girişi gerekli.");
    }

    if (!taskId) {
      throw new Error("Silinecek Writing görevi belirtilmedi.");
    }

    try {
      const draftId = this.createWritingDraftId(
        examId,
        taskId
      );

      const draftRef = doc(
        db,
        "users",
        userId,
        "writingDrafts",
        draftId
      );

      await deleteDoc(draftRef);
    } catch (error) {
      console.error("Writing draft deletion error:", error);

      throw new Error(
        "Writing taslağı Firebase üzerinden silinemedi."
      );
    }
  }

  // --------------------------------------------------
  // MODULE QUESTIONS
  // --------------------------------------------------

  async getModuleQuestions(
    examId: ExamId,
    module: string
  ): Promise<PracticeQuestion[]> {
    const normalizedModule = module.trim().toUpperCase();

    try {
      const items = await this.getPublishedItems();

      const questions: DataRecord[] = [];
      const seen = new Set<string>();

      const addQuestion = (
        question: DataRecord,
        item: DataRecord,
        index: number,
        prefix: string
      ) => {
        const normalized = this.toPracticeQuestion(
          question,
          item,
          index,
          prefix
        );

        if (!normalized) return;

        const identity = String(
          normalized.id || normalized.question
        );

        if (seen.has(identity)) {
          return;
        }

        seen.add(identity);

        questions.push(normalized as unknown as DataRecord);
      };

      for (const item of items) {
        const content = this.getContent(item);

        const documentType = String(
          content.documentType || ""
        ).toUpperCase();

        const matchesPracticeBank =
          normalizedModule === "PRACTICE" &&
          documentType === "QUESTION_BANK";

        if (
          !this.matchesExam(item, examId) ||
          (
            !this.hasModule(item, normalizedModule) &&
            !matchesPracticeBank
          )
        ) {
          continue;
        }

        this.getArray(content.questions).forEach(
          (question, index) => {
            addQuestion(
              question,
              item,
              index,
              `${normalizedModule.toLowerCase()}_question`
            );
          }
        );

        if (normalizedModule === "READING") {
          this.getArray(content.reading).forEach(
            (reading, readingIndex) => {
              this.getArray(reading.questions).forEach(
                (question, questionIndex) => {
                  addQuestion(
                    {
                      ...question,
                      passageTitle:
                        reading.title ||
                        item.title ||
                        content.title ||
                        "",
                      passageContent:
                        reading.content ||
                        reading.passage ||
                        reading.text ||
                        reading.readingText ||
                        reading.body ||
                        "",
                    },
                    item,
                    readingIndex * 100 + questionIndex,
                    "reading_question"
                  );
                }
              );
            }
          );
        }

        if (normalizedModule === "LISTENING") {
          const listeningItems = [
            ...this.getArray(content.listening),
            ...this.getArray(content.listeningExercises),
            ...this.getArray(content.audioExercises),
          ];

          listeningItems.forEach((exercise, exerciseIndex) => {
            this.getArray(exercise.questions).forEach(
              (question, questionIndex) => {
                addQuestion(
                  question,
                  item,
                  exerciseIndex * 100 + questionIndex,
                  "listening_question"
                );
              }
            );
          });
        }
      }

      return questions as unknown as PracticeQuestion[];
    } catch (error) {
      console.error("Module questions loading error:", error);

      throw new Error(
        `${normalizedModuleLabel(module)} soruları Firebase üzerinden yüklenemedi.`
      );
    }
  }

  // --------------------------------------------------
  // PRACTICE QUESTIONS
  // --------------------------------------------------

  async getQuestions(
    examId: ExamId
  ): Promise<PracticeQuestion[]> {
    return this.getModuleQuestions(examId, "PRACTICE");
  }

  // --------------------------------------------------
  // SAVE ACTIVITY SESSION
  // --------------------------------------------------

  async saveActivitySession(
    userId: string,
    session: ActivitySessionInput
  ): Promise<string> {
    if (!userId) {
      throw new Error("Kullanıcı girişi gerekli.");
    }

    if (!session.module || !session.activityId) {
      throw new Error(
        "Etkinlik modülü veya etkinlik bilgisi eksik."
      );
    }

    try {
      const activityCollection = collection(
        db,
        "users",
        userId,
        "activitySessions"
      );

      const normalizedModule = session.module.toUpperCase();

      const activityData = {
        ...session,

        module: normalizedModule,

        totalQuestions: Math.max(
          0,
          Number(session.totalQuestions) || 0
        ),

        correctAnswers: Math.max(
          0,
          Number(session.correctAnswers) || 0
        ),

        wrongAnswers: Math.max(
          0,
          Number(session.wrongAnswers) || 0
        ),

        score: Math.max(
          0,
          Number(session.score) || 0
        ),

        createdAt: serverTimestamp(),
      };

      if (normalizedModule === "LISTENING") {
        const safeActivityId = session.activityId.replace(
          /[^a-zA-Z0-9_-]/g,
          "_"
        );

        const activityRef = doc(
          activityCollection,
          `LISTENING_${session.examId}_${safeActivityId}`
        );

        await setDoc(
          activityRef,
          activityData,
          { merge: true }
        );

        return activityRef.id;
      }

      const reference = await addDoc(
        activityCollection,
        activityData
      );

      return reference.id;
    } catch (error) {
      console.error("Activity session saving error:", error);

      throw new Error(
        "Etkinlik sonucu Firebase'e kaydedilemedi."
      );
    }
  }

  // --------------------------------------------------
  // ACTIVITY HISTORY
  // --------------------------------------------------

  async getActivityHistory(
    userId: string,
    examId: ExamId,
    module?: string
  ): Promise<ActivitySession[]> {
    if (!userId) {
      throw new Error("Kullanıcı girişi gerekli.");
    }

    try {
      const snapshot = await getDocs(
        collection(
          db,
          "users",
          userId,
          "activitySessions"
        )
      );

      const sessions: DataRecord[] = snapshot.docs.map(
        (item): DataRecord => ({
          id: item.id,
          ...item.data(),
        })
      );

      const filteredSessions = sessions.filter((item) => {
        if (item.examId !== examId) {
          return false;
        }

        if (
          module &&
          String(item.module || "").toUpperCase() !==
            module.toUpperCase()
        ) {
          return false;
        }

        return true;
      });

      filteredSessions.sort((a, b) => {
        const dateA = this.toDate(a.createdAt)?.getTime() ?? 0;
        const dateB = this.toDate(b.createdAt)?.getTime() ?? 0;

        return dateB - dateA;
      });

      return filteredSessions as unknown as ActivitySession[];
    } catch (error) {
      console.error("Activity history loading error:", error);

      throw new Error(
        "Etkinlik geçmişi Firebase üzerinden yüklenemedi."
      );
    }
  }

  // --------------------------------------------------
  // PRACTICE SESSION QUESTIONS
  // --------------------------------------------------

  async savePracticeSession(
    userId: string,
    session: ActivitySessionInput,
    questions: PracticeSessionQuestionInput[]
  ): Promise<string> {
    if (!userId) {
      throw new Error("Kullanıcı girişi gerekli.");
    }

    if (!session.module || !session.activityId) {
      throw new Error(
        "Test modülü veya etkinlik bilgisi eksik."
      );
    }

    if (!Array.isArray(questions) || questions.length === 0) {
      throw new Error(
        "Kaydedilecek test sorusu bulunamadı."
      );
    }

    try {
      const activityCollection = collection(
        db,
        "users",
        userId,
        "activitySessions"
      );

      const sessionRef = doc(activityCollection);

      const normalizedModule = session.module.toUpperCase();

      const activityData = {
        ...session,
        module: normalizedModule,
        totalQuestions: questions.length,
        correctAnswers: Math.max(
          0,
          Number(session.correctAnswers) || 0
        ),
        wrongAnswers: Math.max(
          0,
          Number(session.wrongAnswers) || 0
        ),
        score: Math.max(
          0,
          Number(session.score) || 0
        ),
        sourceType: session.sourceType || "PUBLISHED",
        createdAt: serverTimestamp(),
      };

      await setDoc(sessionRef, activityData);

      try {
        const questionsCollection = collection(
          db,
          "users",
          userId,
          "activitySessions",
          sessionRef.id,
          "questions"
        );

        await Promise.all(
          questions.map((question, index) => {
            const questionRef = doc(questionsCollection);

            const questionData = {
              questionId: question.id,
              examId: question.examId,
              question: question.question,
              options: question.options,
              correctAnswer: question.correctAnswer,
              explanation: question.explanation || "",
              yokdilField: question.yokdilField || null,
              skill: question.skill || null,
              passageTitle: question.passageTitle || null,
              passageContent: question.passageContent || null,
              selectedAnswer: question.selectedAnswer,
              isCorrect: question.isCorrect,
              order: index,
              createdAt: serverTimestamp(),
            };

            return setDoc(questionRef, questionData);
          })
        );
      } catch (questionError) {
        const questionsCollection = collection(
          db,
          "users",
          userId,
          "activitySessions",
          sessionRef.id,
          "questions"
        );

        const savedQuestions = await getDocs(
          questionsCollection
        );

        await Promise.all(
          savedQuestions.docs.map((item) =>
            deleteDoc(item.ref)
          )
        );

        await deleteDoc(sessionRef);

        throw questionError;
      }

      return sessionRef.id;
    } catch (error) {
      console.error(
        "Practice session saving error:",
        error
      );

      throw new Error(
        "Test sonucu ve soruları Firebase'e kaydedilemedi."
      );
    }
  }

  async getPracticeSessionQuestions(
    userId: string,
    sessionId: string
  ): Promise<PracticeSessionQuestion[]> {
    if (!userId || !sessionId) {
      throw new Error(
        "Kullanıcı veya test geçmişi bilgisi eksik."
      );
    }

    try {
      const questionsCollection = collection(
        db,
        "users",
        userId,
        "activitySessions",
        sessionId,
        "questions"
      );

      const snapshot = await getDocs(
        questionsCollection
      );

      const questions: PracticeSessionQuestion[] =
        snapshot.docs.map((item) => {
          const data = item.data();

          return {
            id: String(data.questionId || item.id),
            examId: data.examId as ExamId,
            question: String(data.question || ""),
            options: Array.isArray(data.options)
              ? data.options
              : [],
            correctAnswer: Number(data.correctAnswer),
            explanation: String(data.explanation || ""),
            yokdilField:
              data.yokdilField || undefined,
            skill: data.skill || undefined,
            passageTitle:
              data.passageTitle || undefined,
            passageContent:
              data.passageContent || undefined,
            selectedAnswer: Number(data.selectedAnswer),
            isCorrect: data.isCorrect === true,
            order: Number(data.order) || 0,
          };
        });

      questions.sort(
        (a, b) => a.order - b.order
      );

      return questions;
    } catch (error) {
      console.error(
        "Practice session questions loading error:",
        error
      );

      throw new Error(
        "Test soruları Firebase üzerinden yüklenemedi."
      );
    }
  }

  async deleteActivitySession(
    userId: string,
    sessionId: string
  ): Promise<void> {
    if (!userId || !sessionId) {
      throw new Error(
        "Kullanıcı veya silinecek test bilgisi eksik."
      );
    }

    try {
      const questionsCollection = collection(
        db,
        "users",
        userId,
        "activitySessions",
        sessionId,
        "questions"
      );

      const questionsSnapshot = await getDocs(
        questionsCollection
      );

      await Promise.all(
        questionsSnapshot.docs.map((item) =>
          deleteDoc(item.ref)
        )
      );

      const sessionRef = doc(
        db,
        "users",
        userId,
        "activitySessions",
        sessionId
      );

      await deleteDoc(sessionRef);
    } catch (error) {
      console.error(
        "Activity session deletion error:",
        error
      );

      throw new Error(
        "Test geçmişi Firebase üzerinden silinemedi."
      );
    }
  }

  // --------------------------------------------------
  // GENERAL PROGRESS
  // --------------------------------------------------

  async getProgress(
    userId: string
  ): Promise<ProgressSummary> {
    if (!userId) {
      throw new Error("Kullanıcı girişi gerekli.");
    }

    try {
      const [
        answersSnapshot,
        wordProgressSnapshot,
        activitySnapshot,
      ] = await Promise.all([
        getDocs(
          collection(db, "users", userId, "answers")
        ),

        getDocs(
          collection(db, "users", userId, "wordProgress")
        ),

        getDocs(
          collection(db, "users", userId, "activitySessions")
        ),
      ]);

      const answers = answersSnapshot.docs.map(
        (item) => item.data()
      );

      const wordProgress = wordProgressSnapshot.docs.map(
        (item) => item.data()
      );

      const activities = activitySnapshot.docs.map(
        (item) => item.data()
      );

      const totalWordsLearned = wordProgress.filter((item) => {
        const status = String(
          item.status ??
          (item.knewIt === true ? "LEARNED" : "REVIEW")
        ).toUpperCase();

        return status === "LEARNED";
      }).length;

      const totalWordsReviewed = wordProgress.reduce(
        (total, item) =>
          total +
          Math.max(0, Number(item.reviewCount ?? 1)),
        0
      );

      const today = this.getToday();

      const todayWordsReviewed = wordProgress.filter(
        (item) => item.lastReviewedDate === today
      ).length;

      const dailyGoal = 20; //öğrenilcek kelime sayısı

      const studyMinutes = activities.reduce(
        (total, item) =>
          total +
          Math.max(
            0,
            Number(
              item.studyMinutes ??
              item.durationMinutes ??
              0
            )
          ),
        0
      );

      return {
        totalWordsLearned,
        totalWordsReviewed,

        correctAnswers: answers.filter(
          (item) => item.isCorrect === true
        ).length,

        wrongAnswers: answers.filter(
          (item) => item.isCorrect === false
        ).length,

        studyMinutes,
        todayWordsReviewed,
        dailyGoal,
      };
    } catch (error) {
      console.error("Progress loading error:", error);

      throw new Error(
        "Öğrenme ilerlemesi Firebase üzerinden yüklenemedi."
      );
    }
  }

  // --------------------------------------------------
  // SAVE ANSWER
  // --------------------------------------------------

  async saveAnswer(
    userId: string,
    questionId: string,
    selectedAnswer: number,
    isCorrect: boolean,
    metadata?: AnswerMetadata
  ): Promise<void> {
    if (!userId || !questionId) {
      throw new Error(
        "Kullanıcı veya soru bilgisi eksik."
      );
    }

    try {
      await addDoc(
        collection(
          db,
          "users",
          userId,
          "answers"
        ),
        {
          questionId,
          selectedAnswer,
          isCorrect,

          ...(metadata ?? {}),

          createdAt: serverTimestamp(),
        }
      );
    } catch (error) {
      console.error("Answer saving error:", error);

      throw new Error(
        "Cevap Firebase'e kaydedilemedi."
      );
    }
  }
}

function normalizedModuleLabel(module: string): string {
  return String(module || "Modül").toUpperCase();
}
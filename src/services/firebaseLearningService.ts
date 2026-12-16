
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
} from "firebase/firestore";

import { db } from "../config/firebase";

import type {
  LearningService,
  AnswerMetadata,
  ListeningExercise,
  ListeningProgress,
  WritingSubmissionInput,
  WritingSubmission,
  ActivitySessionInput,
  ActivitySession,
} from "./interfaces/LearningService";

import type {
  ExamId,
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

  private matchesExam(
    item: DataRecord,
    examId: ExamId
  ): boolean {
    const content = this.getContent(item);
    const classification = this.toRecord(
      content.classification
    );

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

    const classification = this.toRecord(
      content.classification
    );

    const itemClassification = this.toRecord(
      item.classification
    );

    const primaryModules = [
      item.module,
      content.module,
      classification.module,
      itemClassification.module,
    ];

    if (
      primaryModules.some(
        (value) =>
          String(value || "").trim().toUpperCase() ===
          normalizedModule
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

    const classification = this.toRecord(
      content.classification
    );

    const itemClassification = this.toRecord(
      item.classification
    );

    return {
      ...entry,

      id: String(
        entry.id ||
        `${item.id}_${prefix}_${index}`
      ),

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
        entry.yokdilField ||
        item.yokdilField ||
        content.yokdilField ||
        classification.yokdilField ||
        itemClassification.yokdilField ||
        undefined,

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
      pronunciation: this.textValue(entry.pronunciation) || undefined,
      level: this.textValue(entry.level) || "UNKNOWN",
      yokdilField: entry.yokdilField || undefined,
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
      id: String(withMeta.id || `${item.id}_${prefix}_${index}`).replace(
        /\//g,
        "_"
      ),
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
      yokdilField: withMeta.yokdilField || undefined,
    };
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

    return Number.isNaN(date.getTime())
      ? null
      : date;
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

  /**
   * Tekrar zamanı gelmiş mi kontrol eder.
   * nextReviewAt bulunmuyorsa kelime tekrar listesine alınır.
   */
  private isReviewDue(progress: DataRecord): boolean {
    const status = String(
      progress.status ??
      (progress.knewIt === true ? "LEARNED" : "REVIEW")
    ).toUpperCase();

    const nextReviewAt = this.toDate(
      progress.nextReviewAt
    );

    if (!nextReviewAt) {
      return status === "REVIEW";
    }

    return nextReviewAt.getTime() <= Date.now();
  }

  /**
   * Cihazın yerel tarihini YYYY-MM-DD olarak döndürür.
   * UTC kaynaklı gün kayması engellenir.
   */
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
    examId: ExamId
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

        const key =
          `${normalizedWord}::${normalizedMeaning}`;

        if (!uniqueWords.has(key)) {
          uniqueWords.set(key, word);
        }
      }

      return Array.from(uniqueWords.values()).flatMap((word) => {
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
    wordIds: string[]
  ) {
    if (!userId) {
      throw new Error("Kullanıcı girişi gerekli.");
    }

    try {
      const snapshot = await getDocs(
        collection(
          db,
          "users",
          userId,
          "wordProgress"
        )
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
          data.examId !== examId
        ) {
          return;
        }

        const status = String(
          data.status ??
          (data.knewIt === true ? "LEARNED" : "REVIEW")
        ).toUpperCase();

        if (status === "LEARNED" && !this.isReviewDue(data)) {
          learnedWordIds.push(item.id);
          return;
        }

        if (
          (status === "REVIEW" || status === "LEARNED") &&
          this.isReviewDue(data)
        ) {
          reviewWordIds.push(item.id);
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
      console.error(
        "Vocabulary progress error:",
        error
      );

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
      throw new Error(
        "Kullanıcı veya kelime bilgisi eksik."
      );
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

      await runTransaction(
        db,
        async (transaction) => {
          const previousSnapshot =
            await transaction.get(progressRef);

          const previousData =
            previousSnapshot.exists()
              ? previousSnapshot.data()
              : {};

          const previousReviewCount = Number(
            previousData.reviewCount ?? 0
          );

          const previousConsecutiveCount = Number(
            previousData.consecutiveReviewCount ?? 0
          );

          const status = knewIt
            ? "LEARNED"
            : "REVIEW";

          let consecutiveReviewCount = 0;

          let nextReviewAt: Timestamp | null = null;

          if (knewIt) {
            consecutiveReviewCount =
              previousConsecutiveCount + 1;

            const intervalDays =
              this.getReviewIntervalDays(
                consecutiveReviewCount
              );

            const nextDate = new Date();
            nextDate.setDate(
              nextDate.getDate() + intervalDays
            );

            nextReviewAt = Timestamp.fromDate(nextDate);
          } else {
            consecutiveReviewCount = 0;
            // Bilinmeyen kelime aynı gün tekrar listesinde kalır.
            nextReviewAt = Timestamp.fromDate(
              new Date(Date.now() - 1000)
            );
          }

          const reviewCount =
            previousReviewCount + 1;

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
            {
              merge: true,
            }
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
        }
      );
    } catch (error) {
      console.error(
        "Word progress saving error:",
        error
      );

      throw new Error(
        "Kelime ilerlemesi ve tekrar geçmişi kaydedilemedi."
      );
    }
  }

  // --------------------------------------------------
  // DAILY REVIEW
  // --------------------------------------------------

  async getDailyReview(
    userId: string,
    examId: ExamId
  ): Promise<DailyReview> {
    if (!userId) {
      throw new Error("Kullanıcı girişi gerekli.");
    }

    try {
      const [words, progressSnapshot] = await Promise.all([
        this.getVocabulary(examId),
        getDocs(
          collection(
            db,
            "users",
            userId,
            "wordProgress"
          )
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
          progress.examId !== examId
        ) {
          continue;
        }

        const status = String(
          progress.status ??
          (progress.knewIt === true ? "LEARNED" : "REVIEW")
        ).toUpperCase();

        const completedToday =
          progress.lastReviewedDate === today;

        if (completedToday) {
          completedWordIds.push(wordId);
        }

        if (
          completedToday ||
          (
            (status === "REVIEW" || status === "LEARNED") &&
            this.isReviewDue(progress)
          )
        ) {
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
      console.error(
        "Daily review loading error:",
        error
      );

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

        const readingItems = this.getArray(
          content.reading
        );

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

          if (
            !passageText &&
            Array.isArray(reading.paragraphs)
          ) {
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
      console.error(
        "Reading loading error:",
        error
      );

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
      console.error(
        "Listening loading error:",
        error
      );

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
      console.error(
        "Listening progress loading error:",
        error
      );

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
        {
          merge: true,
        }
      );
    } catch (error) {
      console.error(
        "Listening progress saving error:",
        error
      );

      throw new Error(
        "Listening ilerlemesi Firebase'e kaydedilemedi."
      );
    }
  }

  // --------------------------------------------------
  // WRITING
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
      console.error(
        "Writing loading error:",
        error
      );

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

    if (
      !submission.taskId ||
      !submission.answer ||
      !submission.answer.trim()
    ) {
      throw new Error(
        "Writing görevi veya öğrenci cevabı eksik."
      );
    }

    try {
      const reference = await addDoc(
        collection(
          db,
          "users",
          userId,
          "writingSubmissions"
        ),
        {
          examId: submission.examId,
          taskId: submission.taskId,
          taskTitle: submission.taskTitle,

          answer: submission.answer.trim(),

          feedback: submission.feedback || "",

          score:
            typeof submission.score === "number"
              ? submission.score
              : null,

          status: submission.status,

          createdAt: serverTimestamp(),
          updatedAt: serverTimestamp(),
        }
      );

      return reference.id;
    } catch (error) {
      console.error(
        "Writing submission saving error:",
        error
      );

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

      const submissions: DataRecord[] =
        snapshot.docs.map((item): DataRecord => ({
          id: item.id,
          ...item.data(),
        }));

      const filteredSubmissions =
        submissions.filter(
          (item) => item.examId === examId
        );

      filteredSubmissions.sort(
        (a, b) => {
          const dateA =
            this.toDate(a.createdAt)?.getTime() ?? 0;

          const dateB =
            this.toDate(b.createdAt)?.getTime() ?? 0;

          return dateB - dateA;
        }
      );

      return filteredSubmissions as unknown as WritingSubmission[];
    } catch (error) {
      console.error(
        "Writing submission loading error:",
        error
      );

      throw new Error(
        "Writing geçmişi Firebase üzerinden yüklenemedi."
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
          normalized.id ||
          normalized.question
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
              this.getArray(
                reading.questions
              ).forEach(
                (question, questionIndex) => {
                  addQuestion(
                    question,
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

          listeningItems.forEach(
            (exercise, exerciseIndex) => {
              this.getArray(
                exercise.questions
              ).forEach(
                (question, questionIndex) => {
                  addQuestion(
                    question,
                    item,
                    exerciseIndex * 100 + questionIndex,
                    "listening_question"
                  );
                }
              );
            }
          );
        }
      }

      return questions as unknown as PracticeQuestion[];
    } catch (error) {
      console.error(
        "Module questions loading error:",
        error
      );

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
    return this.getModuleQuestions(
      examId,
      "PRACTICE"
    );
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

      const normalizedModule =
        session.module.toUpperCase();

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

      /*
       * Listening tamamlanma kaydı sabit belge kimliğiyle yazılır.
       * Aynı etkinlik tekrar gönderilirse yeni geçmiş kaydı açılmaz.
       */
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
          {
            merge: true,
          }
        );

        return activityRef.id;
      }

      const reference = await addDoc(
        activityCollection,
        activityData
      );

      return reference.id;
    } catch (error) {
      console.error(
        "Activity session saving error:",
        error
      );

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

      const sessions: DataRecord[] =
        snapshot.docs.map((item): DataRecord => ({
          id: item.id,
          ...item.data(),
        }));

      const filteredSessions = sessions.filter(
        (item) => {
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
        }
      );

      filteredSessions.sort(
        (a, b) => {
          const dateA =
            this.toDate(a.createdAt)?.getTime() ?? 0;

          const dateB =
            this.toDate(b.createdAt)?.getTime() ?? 0;

          return dateB - dateA;
        }
      );

      return filteredSessions as unknown as ActivitySession[];
    } catch (error) {
      console.error(
        "Activity history loading error:",
        error
      );

      throw new Error(
        "Etkinlik geçmişi Firebase üzerinden yüklenemedi."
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
          collection(
            db,
            "users",
            userId,
            "answers"
          )
        ),

        getDocs(
          collection(
            db,
            "users",
            userId,
            "wordProgress"
          )
        ),

        getDocs(
          collection(
            db,
            "users",
            userId,
            "activitySessions"
          )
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

      const totalWordsLearned =
        wordProgress.filter((item) => {
          const status = String(
            item.status ??
            (item.knewIt === true ? "LEARNED" : "REVIEW")
          ).toUpperCase();

          return status === "LEARNED";
        }).length;

      const totalWordsReviewed =
        wordProgress.reduce(
          (total, item) =>
            total +
            Math.max(
              0,
              Number(item.reviewCount ?? 1)
            ),
          0
        );

      const today = this.getToday();

      const todayWordsReviewed =
        wordProgress.filter(
          (item) => item.lastReviewedDate === today
        ).length;

      const dailyGoal = 20;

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
      console.error(
        "Progress loading error:",
        error
      );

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
      console.error(
        "Answer saving error:",
        error
      );

      throw new Error(
        "Cevap Firebase'e kaydedilemedi."
      );
    }
  }
}

function normalizedModuleLabel(
  module: string
): string {
  return String(module || "Modül").toUpperCase();
}

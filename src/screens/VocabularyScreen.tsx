import React, { useEffect, useRef, useState } from "react";
import {
  View,
  Text,
  Pressable,
  ScrollView,
  StyleSheet,
  ActivityIndicator,
  Alert,
} from "react-native";

import { learningService } from "../services";
import type {
  ExamId,
  Language,
  VocabularyWord,
  YokdilField,
} from "../types";

type Props = {
  userId: string;
  examId: ExamId;
  language: Language;
  onBack: () => void;
};

type QueueMode = "all" | "review" | "daily";
type FieldFilter = YokdilField | "ALL";

const DAILY_GOAL = 20; // kelime sayısı

const YOKDIL_FIELDS: {
  value: YokdilField;
  tr: string;
  en: string;
}[] = [
  { value: "SCIENCE", tr: "Fen Bilimleri", en: "Science" },
  { value: "HEALTH", tr: "Sağlık Bilimleri", en: "Health Sciences" },
  { value: "SOCIAL", tr: "Sosyal Bilimler", en: "Social Sciences" },
];

export default function VocabularyScreen({
  userId,
  examId,
  language,
  onBack,
}: Props) {
  const tr = language === "tr";
  const isYokdil = examId === "YOKDIL";

  const [words, setWords] = useState<VocabularyWord[]>([]);
  const [queue, setQueue] = useState<VocabularyWord[]>([]);
  const [currentIndex, setCurrentIndex] = useState(0);

  const [learnedWordIds, setLearnedWordIds] = useState<string[]>([]);
  const [reviewWordIds, setReviewWordIds] = useState<string[]>([]);

  const [dailyCompletedWordIds, setDailyCompletedWordIds] = useState<string[]>([]);
  const [dailyQueueWordIds, setDailyQueueWordIds] = useState<string[]>([]);

  const [queueMode, setQueueMode] = useState<QueueMode>("all");
  const [selectedField, setSelectedField] = useState<FieldFilter>("ALL");

  const [showMeaning, setShowMeaning] = useState(false);
  const [showReviewList, setShowReviewList] = useState(false);

  const [reviewViewCount, setReviewViewCount] = useState(0);

  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState("");

  // Aynı kelimenin aynı açılma işleminde birden fazla
  // kez sayılmasını engeller.
  const reviewViewRecordedRef = useRef(false);

  // --------------------------------------------------
  // FIREBASE VERİLERİNİ YÜKLE
  // --------------------------------------------------

  useEffect(() => {
    let active = true;

    const loadWords = async () => {
      try {
        setLoading(true);
        setError("");

        const allVocabulary =
          await learningService.getVocabulary(examId);

        const vocabulary =
          isYokdil && selectedField !== "ALL"
            ? allVocabulary.filter(
                (word) => word.yokdilField === selectedField
              )
            : allVocabulary;

        const wordIds = vocabulary.map((word) => word.id);
        const wordIdSet = new Set(wordIds);

        const [
          progress,
          dailyReview,
          savedReviewViewCount,
        ] = await Promise.all([
          learningService.getVocabularyProgress(
            userId,
            examId,
            wordIds
          ),
          learningService.getDailyReview(userId, examId),
          learningService.getVocabularyReviewViewCount(
            userId,
            examId
          ),
        ]);

        if (!active) return;
       //Sadece mevcut sınav ve filtrede bulunan kelimelerin ilerlemesi dikkate alınır
        const learnedIds = progress.learnedWordIds.filter(
          (id) => wordIdSet.has(id)
        );

        const reviewIds = progress.reviewWordIds.filter(
          (id) => wordIdSet.has(id)
        );

        const completedToday = dailyReview.completedWordIds.filter(
          (id) => wordIdSet.has(id)
        );

        setWords(vocabulary);
        setLearnedWordIds(learnedIds);
        setReviewWordIds(reviewIds);
        setDailyCompletedWordIds(completedToday);
        setReviewViewCount(savedReviewViewCount);

        const completedSet = new Set(completedToday);

        const vocabularyById = new Map(
          vocabulary.map((word) => [word.id, word])
        );

        const preferredDailyIds = dailyReview.wordIds.filter(
          (id) =>
            vocabularyById.has(id) &&
            !completedSet.has(id)
        );

        const remainingIds = vocabulary
          .filter(
            (word) =>
              !completedSet.has(word.id) &&
              !preferredDailyIds.includes(word.id)
          )
          .map((word) => word.id);

        const dailyIds = [
          ...preferredDailyIds,
          ...remainingIds,
        ].slice(
          0,
          Math.max(DAILY_GOAL - completedToday.length, 0)
        );

        setDailyQueueWordIds(dailyIds);

        const learnedSet = new Set(learnedIds);
        const reviewSet = new Set(reviewIds);

        const orderedWords = [
          ...vocabulary.filter(
            (word) =>
              !learnedSet.has(word.id) &&
              reviewSet.has(word.id)
          ),
          ...vocabulary.filter(
            (word) =>
              !learnedSet.has(word.id) &&
              !reviewSet.has(word.id)
          ),
        ];

        setQueue(orderedWords);
        setCurrentIndex(0);
        setQueueMode("all");
        setShowMeaning(false);
        setShowReviewList(false);
        reviewViewRecordedRef.current = false;
      } catch (err) {
        console.error("Vocabulary loading error:", err);

        if (active) {
          setError(
            tr
              ? "Kelimeler veya ilerleme bilgileri yüklenemedi. Lütfen tekrar dene."
              : "Vocabulary or progress could not be loaded. Please try again."
          );
        }
      } finally {
        if (active) {
          setLoading(false);
        }
      }
    };

    loadWords();

    return () => {
      active = false;
    };
  }, [userId, examId, tr, selectedField, isYokdil]);

  // --------------------------------------------------
  // HESAPLAMALAR
  // --------------------------------------------------

  const currentWord = queue[currentIndex];

  const totalWords = words.length;
  const learnedCount = learnedWordIds.length;
  const reviewCount = reviewWordIds.length;

  const dailyCompletedCount = Math.min(
    dailyCompletedWordIds.length,
    DAILY_GOAL
  );
  //Öğrenci bugün 12 kelime tamamladıysa geriye 8 kelime kalır.günlük hedef
  const dailyRemainingCount = Math.max(
    DAILY_GOAL - dailyCompletedCount,
    0
  );

  const progressPercentage =
    totalWords > 0
      ? Math.min((learnedCount / totalWords) * 100, 100)
      : 0;

  // Tekrar listesinde gösterilecek kelimeler.
  const reviewWords = words.filter((word) =>
    reviewWordIds.includes(word.id)
  );

  // --------------------------------------------------
  // ANLAMI GÖSTER VE TEKRAR GÖRÜNTÜLEMESİNİ KAYDET
  // --------------------------------------------------

  const handleRevealMeaning = async () => {
    if (!currentWord || showMeaning) return;

    // Anlamı ekranda göster.
    setShowMeaning(true);

    // Yalnızca tekrar listesinden açılan kartlar sayılır.
    // Normal öğrenme ve günlük tekrar sayılmaz.
    if (queueMode !== "review") return;

    // Aynı açılma işleminde çift kayıt oluşmasını engelle.
    if (reviewViewRecordedRef.current) return;

    // Firebase isteği başlamadan önce kilitle.
    reviewViewRecordedRef.current = true;

    try {
      const newTotal =
        await learningService.recordVocabularyReviewView(
          userId,
          currentWord.id,
          examId
        );

      setReviewViewCount(newTotal);
    } catch (err) {
      console.error(
        "Vocabulary review view recording error:",
        err
      );

      // Kayıt başarısızsa kullanıcı tekrar deneyebilsin.
      reviewViewRecordedRef.current = false;
      setShowMeaning(false);

      Alert.alert(
        tr ? "Kayıt Hatası" : "Saving Error",
        tr
          ? "Kelime görüntülemesi Firebase'e kaydedilemedi. Lütfen anlamı tekrar aç."
          : "The word view could not be saved to Firebase. Please reveal the meaning again."
      );
    }
  };

  // --------------------------------------------------
  // GÜNLÜK TEKRAR
  // --------------------------------------------------

  const startDailyReview = () => {
    const completedSet = new Set(dailyCompletedWordIds);

    const vocabularyById = new Map(
      words.map((word) => [word.id, word])
    );

    const dailyWords = dailyQueueWordIds
      .filter((id) => !completedSet.has(id))
      .map((id) => vocabularyById.get(id))
      .filter((word): word is VocabularyWord => Boolean(word))
      .slice(0, dailyRemainingCount);

    setQueue(dailyWords);
    setCurrentIndex(0);
    setQueueMode("daily");
    setShowMeaning(false);
    setShowReviewList(false);
    reviewViewRecordedRef.current = false;
  };

  // --------------------------------------------------
  // NORMAL KELİME ÖĞRENME
  // --------------------------------------------------

  const startLearning = () => {
    const learnedSet = new Set(learnedWordIds);
    const reviewSet = new Set(reviewWordIds);

    const nextQueue = [
      ...words.filter(
        (word) =>
          !learnedSet.has(word.id) &&
          reviewSet.has(word.id)
      ),
      ...words.filter(
        (word) =>
          !learnedSet.has(word.id) &&
          !reviewSet.has(word.id)
      ),
    ];

    setQueue(nextQueue);
    setCurrentIndex(0);
    setQueueMode("all");
    setShowMeaning(false);
    setShowReviewList(false);
    reviewViewRecordedRef.current = false;
  };

  // --------------------------------------------------
  // TEKRAR LİSTESİNİ AÇ
  // --------------------------------------------------

  const openReviewList = () => {
    setShowReviewList(true);
    setShowMeaning(false);
    reviewViewRecordedRef.current = false;
  };

  // --------------------------------------------------
  // TEKRAR LİSTESİNDEN KELİME SEÇ
  // --------------------------------------------------

  const startReviewWord = (wordId: string) => {
    const currentReviewWords = words.filter((word) =>
      reviewWordIds.includes(word.id)
    );

    const selectedIndex = currentReviewWords.findIndex(
      (word) => word.id === wordId
    );

    if (selectedIndex === -1) return;

    setQueue(currentReviewWords);
    setCurrentIndex(selectedIndex);
    setQueueMode("review");
    setShowMeaning(false);
    setShowReviewList(false);

    // Yeni kelime açıldığında yeni görüntüleme hakkı.
    reviewViewRecordedRef.current = false;
  };

  // --------------------------------------------------
  // TEKRAR KARTINDAN LİSTEYE DÖN
  // --------------------------------------------------

  const backToReviewList = () => {
    setShowReviewList(true);
    setShowMeaning(false);
    reviewViewRecordedRef.current = false;
  };


  // - Kelime öğrenilenlerden çıkarılır.- Tekrar listesine eklenir.
  //Böylece aynı kelime hem öğrenilmiş hem tekrar edilecek olarak sayılmaz.


  const handleReview = async (knewIt: boolean) => {
    if (!currentWord || saving) return;

    const wordId = currentWord.id;

    try {
      setSaving(true);

      await learningService.markWordReviewed(
        userId,
        wordId,
        knewIt,
        examId
      );

      if (knewIt) {
        // Öğrenildi olarak işaretlenen kelime
        // tekrar listesinden çıkarılır.
        setLearnedWordIds((previous) =>
          previous.includes(wordId)
            ? previous
            : [...previous, wordId]
        );

        setReviewWordIds((previous) =>
          previous.filter((id) => id !== wordId)
        );
      } else {
        // Tekrar et seçilirse öğrenilenlerden çıkarılır
        // ve tekrar listesine eklenir.
        setLearnedWordIds((previous) =>
          previous.filter((id) => id !== wordId)
        );

        setReviewWordIds((previous) =>
          previous.includes(wordId)
            ? previous
            : [...previous, wordId]
        );
      }

      // Günlük tekrar tamamlanma bilgisi.
      if (!dailyCompletedWordIds.includes(wordId)) {
        setDailyCompletedWordIds((previous) =>
          previous.includes(wordId)
            ? previous
            : [...previous, wordId]
        );

        setDailyQueueWordIds((previous) =>
          previous.filter((id) => id !== wordId)
        );
      }

      setShowMeaning(false);
      reviewViewRecordedRef.current = false;

      setCurrentIndex((previous) => previous + 1);
    } catch (err) {
      console.error("Vocabulary progress saving error:", err);

      Alert.alert(
        tr ? "Hata" : "Error",
        tr
          ? "Kelime ilerlemen Firebase'e kaydedilemedi. Lütfen tekrar dene."
          : "Your vocabulary progress could not be saved. Please try again."
      );
    } finally {
      setSaving(false);
    }
  };

  // --------------------------------------------------
  // YÖKDİL ALAN FİLTRESİ
  // --------------------------------------------------

  const changeField = (field: FieldFilter) => {
    if (field === selectedField) return;

    setSelectedField(field);
    setQueue([]);
    setCurrentIndex(0);
    setShowMeaning(false);
    setShowReviewList(false);
    reviewViewRecordedRef.current = false;
  };

  // --------------------------------------------------
  // YÜKLENİYOR
  // --------------------------------------------------

  if (loading) {
    return (
      <View style={styles.center}>
        <ActivityIndicator size="large" color="#79A5FF" />

        <Text style={styles.loadingText}>
          {tr
            ? "Kelimeler ve ilerlemen yükleniyor..."
            : "Loading vocabulary and progress..."}
        </Text>
      </View>
    );
  }

  // --------------------------------------------------
  // HATA
  // --------------------------------------------------

  if (error) {
    return (
      <View style={styles.center}>
        <Text style={styles.message}>{error}</Text>

        <Pressable style={styles.button} onPress={onBack}>
          <Text style={styles.buttonText}>
            {tr ? "Geri Dön" : "Go Back"}
          </Text>
        </Pressable>
      </View>
    );
  }

  // --------------------------------------------------
  // KELİME BULUNAMADI
  // --------------------------------------------------

  if (words.length === 0) {
    return (
      <View style={styles.center}>
        <Text style={styles.emptyIcon}>📚</Text>

        <Text style={styles.emptyTitle}>
          {tr ? "Henüz kelime yok" : "No vocabulary yet"}
        </Text>

        <Text style={styles.emptyDescription}>
          {isYokdil && selectedField !== "ALL"
            ? tr
              ? "Bu alan için henüz yayımlanmış kelime bulunmuyor. Başka bir alan seçebilir veya tüm kelimeleri görüntüleyebilirsin."
              : "There are no published words for this field yet. Select another field or view all words."
            : tr
              ? "Bu modül için henüz yayımlanmış kelime eklenmemiş."
              : "There are no published words for this module yet."}
        </Text>

        {isYokdil && (
          <Pressable
            style={styles.button}
            onPress={() => changeField("ALL")}
          >
            <Text style={styles.buttonText}>
              {tr ? "Tüm Alanları Göster" : "Show All Fields"}
            </Text>
          </Pressable>
        )}

        <Pressable style={styles.backButton} onPress={onBack}>
          <Text style={styles.backText}>
            {tr ? "Geri Dön" : "Go Back"}
          </Text>
        </Pressable>
      </View>
    );
  }

  // --------------------------------------------------
  // AYRI TEKRAR LİSTESİ EKRANI
  // --------------------------------------------------

  if (showReviewList) {
    return (
      <View style={styles.container}>
        <ScrollView
          contentContainerStyle={styles.content}
          showsVerticalScrollIndicator={false}
        >
          <Pressable
            onPress={() => setShowReviewList(false)}
            style={styles.backButton}
          >
            <Text style={styles.backText}>
              ‹ {tr ? "Kelime Ekranına Dön" : "Back to Vocabulary"}
            </Text>
          </Pressable>

          <Text style={styles.brand}>ACADEMIC ENGLISH</Text>

          <Text style={styles.title}>
            {tr ? "Tekrar Listem" : "My Review List"}
          </Text>

          <Text style={styles.subtitle}>
            {tr
              ? "Tekrar etmek için işaretlediğin kelimeler burada bulunur."
              : "Words you marked for review are listed here."}
          </Text>

          <View style={styles.reviewListHeader}>
            <View>
              <Text style={styles.reviewListHeaderTitle}>
                {tr ? "Tekrar edilecek kelimeler" : "Words to review"}
              </Text>

              <Text style={styles.reviewListHeaderSubtitle}>
                {tr
                  ? "Çalışmak istediğin kelimeyi seç."
                  : "Select a word to study."}
              </Text>
            </View>

            <Text style={styles.reviewListCount}>
              {reviewWords.length}
            </Text>
          </View>

          {reviewWords.length === 0 ? (
            <View style={styles.wordCard}>
              <Text style={styles.emptyIcon}>🎉</Text>

              <Text style={styles.emptyTitle}>
                {tr
                  ? "Tekrar listen boş"
                  : "Your review list is empty"}
              </Text>

              <Text style={styles.emptyDescription}>
                {tr
                  ? "Bir kelimenin anlamını gördükten sonra Tekrar Et seçeneğine basarsan burada görünecek."
                  : "When you select Review Again after viewing a word's meaning, it will appear here."}
              </Text>
            </View>
          ) : (
            reviewWords.map((word, index) => (
              <Pressable
                key={word.id}
                style={styles.reviewWordItem}
                onPress={() => startReviewWord(word.id)}
              >
                <View style={styles.reviewWordNumber}>
                  <Text style={styles.reviewWordNumberText}>
                    {index + 1}
                  </Text>
                </View>

                <View style={styles.reviewWordInfo}>
                  <Text style={styles.reviewWordTitle}>
                    {word.word}
                  </Text>

                  <Text style={styles.reviewWordMeaning}>
                    {word.meaning}
                  </Text>

                  {word.pronunciation ? (
                    <Text style={styles.reviewWordPronunciation}>
                      {word.pronunciation}
                    </Text>
                  ) : null}
                </View>

                <Text style={styles.reviewWordArrow}>›</Text>
              </Pressable>
            ))
          )}

          <Pressable
            style={styles.backToLearningButton}
            onPress={() => {
              setShowReviewList(false);
              startLearning();
            }}
          >
            <Text style={styles.buttonText}>
              {tr ? "Kelime Öğrenmeye Dön" : "Back to Learning"}
            </Text>
          </Pressable>

          <Pressable
            style={styles.backButton}
            onPress={onBack}
          >
            <Text style={styles.backText}>
              {tr ? "Ana Sayfaya Dön" : "Back to Home"}
            </Text>
          </Pressable>
        </ScrollView>
      </View>
    );
  }

  // --------------------------------------------------
  // ÇALIŞMA TAMAMLANDI
  // --------------------------------------------------

  if (!currentWord || currentIndex >= queue.length) {
    return (
      <View style={styles.center}>
        <Text style={styles.emptyIcon}>
          {queueMode === "daily" ? "🎯" : "🎉"}
        </Text>

        <Text style={styles.emptyTitle}>
          {queueMode === "daily"
            ? dailyCompletedCount >= DAILY_GOAL
              ? tr
                ? "Günlük hedef tamamlandı!"
                : "Daily goal completed!"
              : tr
                ? "Günlük tekrar tamamlandı!"
                : "Daily review completed!"
            : queueMode === "review"
              ? tr
                ? "Tekrar çalışması tamamlandı!"
                : "Review session completed!"
              : tr
                ? "Harika iş çıkardın!"
                : "Great job!"}
        </Text>

        <Text style={styles.emptyDescription}>
          {tr
            ? "Kelime ilerlemen kaydedildi."
            : "Your vocabulary progress has been saved."}
        </Text>

        <View style={styles.summaryCard}>
          <View style={styles.summaryRow}>
            <Text style={styles.summaryLabel}>
              {tr ? "Toplam kelime" : "Total words"}
            </Text>

            <Text style={styles.summaryValue}>
              {totalWords}
            </Text>
          </View>

          <View style={styles.summaryRow}>
            <Text style={styles.summaryLabel}>
              {tr ? "Öğrenilen" : "Learned"}
            </Text>

            <Text style={styles.summaryValue}>
              {learnedCount}
            </Text>
          </View>

          <View style={styles.summaryRow}>
            <Text style={styles.summaryLabel}>
              {tr ? "Tekrar edilecek" : "To review"}
            </Text>

            <Text style={styles.summaryValue}>
              {reviewCount}
            </Text>
          </View>

          <View style={styles.summaryRow}>
            <Text style={styles.summaryLabel}>
              {tr ? "Tekrar edildi" : "Times reviewed"}
            </Text>

            <Text style={styles.summaryValue}>
              {reviewViewCount}
            </Text>
          </View>

          <View style={styles.summaryRow}>
            <Text style={styles.summaryLabel}>
              {tr ? "Günlük tekrar" : "Daily review"}
            </Text>

            <Text style={styles.summaryValue}>
              {dailyCompletedCount}/{DAILY_GOAL}
            </Text>
          </View>
        </View>

        {dailyRemainingCount > 0 && (
          <Pressable
            style={styles.dailyButton}
            onPress={startDailyReview}
          >
            <Text style={styles.buttonText}>
              {tr
                ? `Günlük Tekrara Devam Et (${dailyCompletedCount}/${DAILY_GOAL})`
                : `Continue Daily Review (${dailyCompletedCount}/${DAILY_GOAL})`}
            </Text>
          </Pressable>
        )}

        {reviewCount > 0 && (
          <Pressable
            style={styles.reviewListButton}
            onPress={openReviewList}
          >
            <Text style={styles.buttonText}>
              {tr
                ? `Tekrar Listesini Aç (${reviewCount})`
                : `Open Review List (${reviewCount})`}
            </Text>
          </Pressable>
        )}

        {learnedCount < totalWords && (
          <Pressable style={styles.button} onPress={startLearning}>
            <Text style={styles.buttonText}>
              {tr ? "Öğrenmeye Devam Et" : "Continue Learning"}
            </Text>
          </Pressable>
        )}

        <Pressable style={styles.completionBackButton} onPress={onBack}>
          <Text style={styles.backText}>
            {tr ? "Ana Sayfaya Dön" : "Back to Home"}
          </Text>
        </Pressable>
      </View>
    );
  }

  // --------------------------------------------------
  // ANA KELİME ÇALIŞMA EKRANI
  // --------------------------------------------------

  return (
    <View style={styles.container}>
      <ScrollView
        contentContainerStyle={styles.content}
        showsVerticalScrollIndicator={false}
      >
        <Pressable onPress={onBack} style={styles.backButton}>
          <Text style={styles.backText}>
            ‹ {tr ? "Geri Dön" : "Go Back"}
          </Text>
        </Pressable>

        <Text style={styles.brand}>ACADEMIC ENGLISH</Text>

        <Text style={styles.title}>
          {tr ? "Kelime Öğren" : "Vocabulary"}
        </Text>

        <Text style={styles.subtitle}>
          {tr
            ? "Kelimeleri öğren, tekrar et ve ilerlemeni takip et."
            : "Learn words, review them and track your progress."}
        </Text>

        {isYokdil && (
          <View style={styles.fieldCard}>
            <Text style={styles.fieldTitle}>
              {tr ? "YÖKDİL Alan Seçimi" : "YÖKDİL Field Selection"}
            </Text>

            <Text style={styles.fieldSubtitle}>
              {tr
                ? "Çalışmak istediğin kelime alanını seç."
                : "Select the vocabulary field you want to study."}
            </Text>

            <View style={styles.fieldOptions}>
              <Pressable
                style={[
                  styles.fieldButton,
                  selectedField === "ALL" && styles.selectedFieldButton,
                ]}
                onPress={() => changeField("ALL")}
              >
                <Text
                  style={[
                    styles.fieldButtonText,
                    selectedField === "ALL" && styles.selectedFieldText,
                  ]}
                >
                  {tr ? "Tümü" : "All"}
                </Text>
              </Pressable>

              {YOKDIL_FIELDS.map((field) => (
                <Pressable
                  key={field.value}
                  style={[
                    styles.fieldButton,
                    selectedField === field.value &&
                      styles.selectedFieldButton,
                  ]}
                  onPress={() => changeField(field.value)}
                >
                  <Text
                    style={[
                      styles.fieldButtonText,
                      selectedField === field.value &&
                        styles.selectedFieldText,
                    ]}
                  >
                    {tr ? field.tr : field.en}
                  </Text>
                </Pressable>
              ))}
            </View>
          </View>
        )}

        <View style={styles.statsContainer}>
          <View style={styles.statCard}>
            <Text style={styles.statNumber}>
              {totalWords}
            </Text>

            <Text style={styles.statLabel}>
              {tr ? "Toplam" : "Total"}
            </Text>
          </View>

          <View style={styles.statCard}>
            <Text style={styles.statNumber}>
              {learnedCount}
            </Text>

            <Text style={styles.statLabel}>
              {tr ? "Öğrenildi" : "Learned"}
            </Text>
          </View>

          <View style={styles.statCard}>
            <Text style={styles.statNumber}>
              {reviewCount}
            </Text>

            <Text style={styles.statLabel}>
              {tr ? "Tekrar" : "Review"}
            </Text>
          </View>

          <View style={styles.statCard}>
            <Text style={styles.statNumber}>
              {reviewViewCount}
            </Text>

            <Text style={styles.statLabel}>
              {tr ? "Tekrar edildi" : "Reviewed"}
            </Text>
          </View>
        </View>

        <View style={styles.progressInfo}>
          <Text style={styles.progressText}>
            {tr
              ? "Genel öğrenme ilerlemesi"
              : "Overall learning progress"}
          </Text>

          <Text style={styles.progressText}>
            %{Math.round(progressPercentage)}
          </Text>
        </View>

        <View style={styles.progressTrack}>
          <View
            style={[
              styles.progressFill,
              { width: `${progressPercentage}%` },
            ]}
          />
        </View>

        <View style={styles.dailyCard}>
          <View style={styles.dailyHeader}>
            <View>
              <Text style={styles.dailyTitle}>
                {tr ? "Günlük Tekrar" : "Daily Review"}
              </Text>

              <Text style={styles.dailySubtitle}>
                {tr
                  ? "Her gün 20 farklı kelime"
                  : "20 different words every day"}
              </Text>
            </View>

            <Text style={styles.dailyCount}>
              {dailyCompletedCount}/{DAILY_GOAL}
            </Text>
          </View>

          <View style={styles.dailyTrack}>
            <View
              style={[
                styles.dailyFill,
                {
                  width: `${
                    (dailyCompletedCount / DAILY_GOAL) * 100
                  }%`,
                },
              ]}
            />
          </View>

          <Pressable
            style={[
              styles.dailyButton,
              dailyRemainingCount === 0 && styles.completedDailyButton,
            ]}
            onPress={startDailyReview}
            disabled={dailyRemainingCount === 0 || saving}
          >
            <Text style={styles.buttonText}>
              {dailyRemainingCount === 0
                ? tr
                  ? "Bugünkü hedef tamamlandı ✓"
                  : "Today's goal completed ✓"
                : tr
                  ? "Günlük Tekrara Başla"
                  : "Start Daily Review"}
            </Text>
          </Pressable>
        </View>

        <View style={styles.sessionInfo}>
          <Text style={styles.sessionText}>
            {queueMode === "review"
              ? tr
                ? "Tekrar Listesi"
                : "Review List"
              : queueMode === "daily"
                ? tr
                  ? "Günlük Tekrar"
                  : "Daily Review"
                : tr
                  ? "Kelime Öğrenme"
                  : "Vocabulary Learning"}
          </Text>

          <Text style={styles.sessionText}>
            {currentIndex + 1} / {queue.length}
          </Text>
        </View>

        <View style={styles.sessionTrack}>
          <View
            style={[
              styles.sessionFill,
              {
                width: `${
                  queue.length > 0
                    ? (currentIndex / queue.length) * 100
                    : 0
                }%`,
              },
            ]}
          />
        </View>

        <View style={styles.wordCard}>
          <Text style={styles.wordLabel}>
            {tr ? "KELİME" : "WORD"}
          </Text>

          <Text style={styles.word}>
            {currentWord.word}
          </Text>

          {currentWord.pronunciation ? (
            <Text style={styles.pronunciation}>
              {currentWord.pronunciation}
            </Text>
          ) : null}

          <View style={styles.divider} />

          {showMeaning ? (
            <>
              <Text style={styles.meaningLabel}>
                {tr ? "ANLAMI" : "MEANING"}
              </Text>

              <Text style={styles.meaning}>
                {currentWord.meaning}
              </Text>

              {currentWord.example ? (
                <>
                  <Text style={styles.exampleLabel}>
                    {tr ? "ÖRNEK CÜMLE" : "EXAMPLE"}
                  </Text>

                  <Text style={styles.example}>
                    {currentWord.example}
                  </Text>
                </>
              ) : null}

              {currentWord.exampleMeaning ? (
                <Text style={styles.exampleMeaning}>
                  {currentWord.exampleMeaning}
                </Text>
              ) : null}
            </>
          ) : (
            <Pressable
              style={styles.revealButton}
              onPress={handleRevealMeaning}
            >
              <Text style={styles.revealButtonText}>
                {tr ? "Anlamı Göster" : "Show Meaning"}
              </Text>
            </Pressable>
          )}
        </View>

        {showMeaning && (
          <View style={styles.actions}>
            <Pressable
              style={[
                styles.againButton,
                saving && styles.disabledButton,
              ]}
              disabled={saving}
              onPress={() => handleReview(false)}
            >
              <Text style={styles.actionText}>
                {tr ? "Tekrar Et" : "Review Again"}
              </Text>
            </Pressable>

            <Pressable
              style={[
                styles.learnedButton,
                saving && styles.disabledButton,
              ]}
              disabled={saving}
              onPress={() => handleReview(true)}
            >
              <Text style={styles.actionText}>
                {tr ? "Öğrendim ✓" : "I Learned It ✓"}
              </Text>
            </Pressable>
          </View>
        )}

        {saving && (
          <ActivityIndicator
            color="#79A5FF"
            style={{ marginTop: 18 }}
          />
        )}

        {/* Tekrar çalışırken listeye geri dön */}
        {queueMode === "review" && (
          <Pressable
            style={styles.reviewShortcut}
            onPress={backToReviewList}
            disabled={saving}
          >
            <Text style={styles.reviewShortcutText}>
              {tr
                ? `‹ Tekrar listesine dön (${reviewCount})`
                : `‹ Back to review list (${reviewCount})`}
            </Text>
          </Pressable>
        )}

        {/* Normal çalışırken tekrar listesine git */}
        {reviewCount > 0 && queueMode !== "review" && (
          <Pressable
            style={styles.reviewShortcut}
            onPress={openReviewList}
            disabled={saving}
          >
            <Text style={styles.reviewShortcutText}>
              {tr
                ? `Tekrar listesine git (${reviewCount})`
                : `Go to review list (${reviewCount})`}
            </Text>
          </Pressable>
        )}
      </ScrollView>
    </View>
  );
}

// --------------------------------------------------
// STİLLER
// --------------------------------------------------

const styles = StyleSheet.create({
  container: {
    flex: 1,
    backgroundColor: "#101D3A",
  },
  content: {
    padding: 23,
    paddingBottom: 45,
  },
  center: {
    flex: 1,
    backgroundColor: "#101D3A",
    justifyContent: "center",
    alignItems: "center",
    padding: 25,
  },
  loadingText: {
    color: "#FFFFFF",
    marginTop: 15,
    textAlign: "center",
  },
  message: {
    color: "#FFFFFF",
    textAlign: "center",
    marginBottom: 20,
  },
  brand: {//academic english yazısı
    color: "#91A9E8",
    fontSize: 12,
    fontWeight: "bold",
    letterSpacing: 2,
    marginTop: 25,
    marginBottom: 15,
  },
  title: {//kelime öğren yazısı
    color: "#FFFFFF",
    fontSize: 29,
    fontWeight: "bold",
  },
  subtitle: {//kelime öğren yazısı altındaki yazı
    color: "#B8C4DC",
    fontSize: 14,
    marginTop: 9,
    marginBottom: 22,
  },
  backButton: {
    alignSelf: "flex-start",
    paddingVertical: 8,
  },
  completionBackButton: {
    alignSelf: "center",
    paddingVertical: 8,
    marginTop: 24,
  },
  backText: {//geri dön yazısı
    color: "#79A5FF",
    fontSize: 15,
    fontWeight: "600",
  },
  fieldCard: {//yökdil alan seçiğmi kutucuğu
    backgroundColor: "#1B2B50",
    borderRadius: 15,
    padding: 16,
    marginBottom: 20,
  },
  fieldTitle: {//yökdil alan seçiğmi metni
    color: "#FFFFFF",
    fontSize: 16,
    fontWeight: "bold",
  },
  fieldSubtitle: {
    color: "#AAB9D5",
    fontSize: 12,
    marginTop: 6,
    marginBottom: 14,
  },
  fieldOptions: {
    flexDirection: "row",
    flexWrap: "wrap",//Yere sığmayan seçenekleri alt satıra geçirir.
    gap: 8,//Seçenekler arasında 8 birim boşluk bırakır.tümü-fenbilimleri..
  },
  fieldButton: {//Vocabulary ekranındaki alan seçeneği butonlarının tasarımını belirler:
    backgroundColor: "#263F75",
    borderWidth: 1,
    borderColor: "#405782",
    borderRadius: 10,
    paddingVertical: 10,
    paddingHorizontal: 13,
  },
  selectedFieldButton: {//Vocabulary ekranındaki seçili alan
    backgroundColor: "#287B69",
    borderColor: "#55B99E",
  },
  fieldButtonText: {//Vocabulary ekranındaki alan seçeneği butonlarının yazıları
    color: "#C3CCE0",
    fontSize: 12,
    fontWeight: "600",
  },
  selectedFieldText: {
    color: "#FFFFFF",
  },
  statsContainer: {//Vocabulary ekranındaki istatistik alanlarının dizilişini
    flexDirection: "row",
    flexWrap: "wrap",
    gap: 10,
    marginBottom: 22,
  },
  statCard: { //Vocabulary ekranındaki istatistik alanları kartı
    flex: 1,
    minWidth: "21%",
    backgroundColor: "#1B2B50",
    borderRadius: 13,
    paddingVertical: 15,
    alignItems: "center",
  },
  statNumber: { //Vocabulary ekranındaki istatistik alanları kartı içindeki sayılar
    color: "#FFFFFF",
    fontSize: 23,
    fontWeight: "bold",
  },
  statLabel: { //Vocabulary ekranındaki istatistik alanları kartı yazıları
    color: "#AAB9D5",
    fontSize: 11,
    marginTop: 5,
    textAlign: "center",
  },
  progressInfo: {
    flexDirection: "row",
    justifyContent: "space-between",
    marginBottom: 10,
  },
  progressText: {//genel öğrenme ilerlemesi 
    color: "#C3CCE0",
    fontSize: 12,
  },
  progressTrack: {
    height: 8,
    backgroundColor: "#30446D",
    borderRadius: 10,
    overflow: "hidden",
    marginBottom: 22,
  },
  progressFill: {
    height: "100%",
    backgroundColor: "#287B69",
    borderRadius: 10,
  },
  dailyCard: {
    backgroundColor: "#1B2B50",
    borderRadius: 15,
    padding: 17,
    marginBottom: 23,
  },
  dailyHeader: {
    flexDirection: "row",
    justifyContent: "space-between",
    alignItems: "center",
    marginBottom: 13,
  },
  dailyTitle: {
    color: "#FFFFFF",
    fontSize: 17,
    fontWeight: "bold",
  },
  dailySubtitle: {
    color: "#AAB9D5",
    fontSize: 12,
    marginTop: 5,
  },
  dailyCount: {//günlük tekrar yanındaki sayı
    color: "#79A5FF",
    fontSize: 23,
    fontWeight: "bold",
  },
  dailyTrack: {//günlük tekrar altındaki ilerleme çizgisi
    height: 8,
    backgroundColor: "#30446D",
    borderRadius: 10,
    overflow: "hidden",
    marginBottom: 14,
  },
  dailyFill: {
    height: "100%",
    backgroundColor: "#287B69",
    borderRadius: 10,
  },
  dailyButton: {
    backgroundColor: "#287B69",
    padding: 14,
    borderRadius: 11,
    alignItems: "center",
    marginTop: 4,
  },
  completedDailyButton: {
    backgroundColor: "#40516D",
  },
  sessionInfo: {
    flexDirection: "row",
    justifyContent: "space-between",
    marginBottom: 9,
  },
  sessionText: {//kelime öğrenme yazısı
    color: "#C3CCE0",
    fontSize: 13,
    fontWeight: "600",
  },
  sessionTrack: {//kelime öğrenme ilerleme çizgisi
    height: 6,
    backgroundColor: "#30446D",
    borderRadius: 10,
    overflow: "hidden",
    marginBottom: 23,
  },
  sessionFill: {
    height: "100%",
    backgroundColor: "#79A5FF",
    borderRadius: 10,
  },
  wordCard: {
    backgroundColor: "#1B2B50",
    borderRadius: 20,
    padding: 23,
    minHeight: 290,
  },
  wordLabel: {
    color: "#91A9E8",
    fontSize: 11,
    fontWeight: "bold",
    letterSpacing: 2,
  },
  word: {
    color: "#FFFFFF",
    fontSize: 32,
    fontWeight: "bold",
    marginTop: 17,
  },
  pronunciation: {
    color: "#bbd5aa",
    fontSize: 14,
    marginTop: 8,
  },
  divider: {//en altta Ekranda bölümleri birbirinden ayıran yatay çizgi
    height: 1,
    backgroundColor: "#34466B",
    marginVertical: 23,
  },
  meaningLabel: {
    color: "#91A9E8",
    fontSize: 11,
    fontWeight: "bold",
    letterSpacing: 2,
  },
  meaning: {
    color: "#FFFFFF",
    fontSize: 21,
    fontWeight: "600",
    marginTop: 9,
  },
  exampleLabel: {
    color: "#91A9E8",
    fontSize: 11,
    fontWeight: "bold",
    marginTop: 23,
    letterSpacing: 1,
  },
  example: {//örnek cümle yazısı
    color: "#FFFFFF",
    fontSize: 15,
    lineHeight: 23,
    marginTop: 9,
  },
  exampleMeaning: {
    color: "#AAB9D5",
    fontSize: 13,
    lineHeight: 21,
    marginTop: 7,
  },
  revealButton: {//anlamı göster yazısı
    backgroundColor: "#263F75",
    borderRadius: 12,
    padding: 16,
    alignItems: "center",
  },
  revealButtonText: {
    color: "#FFFFFF",
    fontWeight: "bold",
  },
  actions: {
    flexDirection: "row",
    gap: 12,
    marginTop: 18,
  },
  againButton: {
    flex: 1,
    backgroundColor: "#8A5270",
    borderRadius: 12,
    padding: 16,
    alignItems: "center",
  },
  learnedButton: {
    flex: 1,
    backgroundColor: "#287B69",
    borderRadius: 12,
    padding: 16,
    alignItems: "center",
  },
  disabledButton: {
    opacity: 0.5,
  },
  actionText: {
    color: "#FFFFFF",
    fontSize: 13,
    fontWeight: "bold",
    textAlign: "center",
  },
  reviewShortcut: {//tekrar listesine git butonu
    marginTop: 20,
    padding: 14,
    borderRadius: 12,
    backgroundColor: "#263F75",
    alignItems: "center",
  },
  reviewShortcutText: {
    color: "#FFFFFF",
    fontWeight: "600",
    fontSize: 13,
  },
  summaryCard: {
    width: "100%",
    backgroundColor: "#1B2B50",
    borderRadius: 15,
    padding: 18,
    marginVertical: 20,
  },
  summaryRow: {
    flexDirection: "row",
    justifyContent: "space-between",
    paddingVertical: 8,
  },
  summaryLabel: {//Vocabulary ekranındaki özet bilgisinin başlık/yazı görünümü
    color: "#B8C4DC",
    fontSize: 14,
  },
  summaryValue: {//Vocabulary ekranındaki özet bilgisinin sayıları
    color: "#FFFFFF",
    fontSize: 15,
    fontWeight: "bold",
  },
  emptyIcon: {
    fontSize: 55,
    marginBottom: 18,
    textAlign: "center",
  },
  emptyTitle: {
    color: "#FFFFFF",
    fontSize: 23,
    fontWeight: "bold",
    textAlign: "center",
  },
  emptyDescription: {
    color: "#B8C4DC",
    textAlign: "center",
    lineHeight: 22,
    marginTop: 12,
    marginBottom: 22,
  },
  button: {//Vocabulary ekranındaki ana butonun tasarımı
    backgroundColor: "#668FF0",
    paddingHorizontal: 25,
    paddingVertical: 15,
    borderRadius: 12,
    marginTop: 10,
  },
  reviewListButton: {
    backgroundColor: "#287B69",
    paddingHorizontal: 25,
    paddingVertical: 15,
    borderRadius: 12,
    marginTop: 10,
    width: "100%",
    alignItems: "center",
  },
  buttonText: {
    color: "#FFFFFF",
    fontWeight: "bold",
    textAlign: "center",
  },

  // Tekrar listesi ekranı
  reviewListHeader: {
    backgroundColor: "#1B2B50",
    borderRadius: 15,
    padding: 17,
    marginBottom: 15,
    flexDirection: "row",
    justifyContent: "space-between",
    alignItems: "center",
  },
  reviewListHeaderTitle: {
    color: "#FFFFFF",
    fontSize: 16,
    fontWeight: "bold",
  },
  reviewListHeaderSubtitle: {
    color: "#AAB9D5",
    fontSize: 12,
    marginTop: 5,
  },
  reviewListCount: {
    color: "#79A5FF",
    fontSize: 25,
    fontWeight: "bold",
  },
  reviewWordItem: {
    backgroundColor: "#1B2B50",
    borderRadius: 13,
    padding: 16,
    marginBottom: 11,
    flexDirection: "row",
    alignItems: "center",
    borderWidth: 1,
    borderColor: "#34466B",
  },
  reviewWordNumber: {
    width: 34,
    height: 34,
    borderRadius: 17,
    backgroundColor: "#263F75",
    justifyContent: "center",
    alignItems: "center",
    marginRight: 12,
  },
  reviewWordNumberText: {
    color: "#FFFFFF",
    fontWeight: "bold",
    fontSize: 13,
  },
  reviewWordInfo: {
    flex: 1,
  },
  reviewWordTitle: {
    color: "#FFFFFF",
    fontSize: 17,
    fontWeight: "bold",
  },
  reviewWordMeaning: {
    color: "#AAB9D5",
    fontSize: 13,
    marginTop: 6,
  },
  reviewWordPronunciation: {
    color: "#91A9E8",
    fontSize: 12,
    marginTop: 5,
  },
  reviewWordArrow: {
    color: "#79A5FF",
    fontSize: 27,
    marginLeft: 12,
  },
  backToLearningButton: {
    backgroundColor: "#668FF0",
    padding: 15,
    borderRadius: 12,
    alignItems: "center",
    marginTop: 12,
  },
});
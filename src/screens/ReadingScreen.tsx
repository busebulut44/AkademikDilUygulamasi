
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

import type {
  ExamId,
  Language,
  ReadingPassage,
  PracticeQuestion,
} from "../types";

import { learningService } from "../services";
import { aiService } from "../services/aiService";

type Props = {
  userId: string;
  examId: ExamId;
  language: Language;
  onBack: () => void;
};

type AiVocabularyItem = {
  word: string;
  meaning: string;
  englishMeaning?: string;
  example?: string;
};

function getQuestionAnswerIndex(
  answer: unknown,
  options: string[]
): number {
  if (typeof answer === "number") {
    return Number.isInteger(answer) &&
      answer >= 0 &&
      answer < options.length
      ? answer
      : -1;
  }

  if (typeof answer === "string") {
    const normalized = answer.trim();

    const letterMatch = normalized.match(/^([A-E])$/i);

    if (letterMatch) {
      const index =
        letterMatch[1].toUpperCase().charCodeAt(0) - 65;

      return index < options.length ? index : -1;
    }

    const numericAnswer = Number(normalized);

    if (
      normalized !== "" &&
      Number.isInteger(numericAnswer) &&
      numericAnswer >= 0 &&
      numericAnswer < options.length
    ) {
      return numericAnswer;
    }

    const optionIndex = options.findIndex(
      (option) =>
        option.trim().toLowerCase() === normalized.toLowerCase()
    );

    if (optionIndex >= 0) return optionIndex;
  }

  return -1;
}

function extractArray(value: any): any[] {
  if (Array.isArray(value)) return value;

  const candidates = [
    value?.questions,
    value?.vocabulary,
    value?.words,
    value?.data,
    value?.data?.questions,
    value?.data?.vocabulary,
    value?.data?.words,
    value?.result?.questions,
    value?.result?.vocabulary,
    value?.result?.words,
    value?.result?.data,
  ];

  for (const candidate of candidates) {
    if (Array.isArray(candidate)) return candidate;
  }

  return [];
}

function normalizeQuestionOptions(value: any): string[] {
  if (Array.isArray(value)) {
    return value
      .map((option) => {
        if (typeof option === "object" && option !== null) {
          return String(
            option.text ??
              option.option ??
              option.value ??
              option.answer ??
              ""
          );
        }

        return String(option ?? "");
      })
      .filter((option) => option.trim().length > 0);
  }

  if (typeof value === "object" && value !== null) {
    return ["A", "B", "C", "D", "E"]
      .filter(
        (key) =>
          value[key] !== undefined &&
          value[key] !== null
      )
      .map((key) => {
        const option = value[key];

        if (typeof option === "object" && option !== null) {
          return String(
            option.text ??
              option.option ??
              option.value ??
              option.answer ??
              ""
          );
        }

        return String(option);
      })
      .filter((option) => option.trim().length > 0);
  }

  return [];
}

export default function ReadingScreen({
  userId,
  examId,
  language,
  onBack,
}: Props) {
  const tr = language === "tr";

  const [passages, setPassages] = useState<ReadingPassage[]>([]);
  const [currentIndex, setCurrentIndex] = useState(0);
  const [questionIndex, setQuestionIndex] = useState(0);
  const [selectedAnswer, setSelectedAnswer] = useState<number | null>(null);
  const [submitted, setSubmitted] = useState(false);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");

  // Öğrencinin açık isteğiyle oluşturulan geçici AI içerikleri.
  // Bu içerikler yönetici paneline kaydedilmez.
  const [aiQuestions, setAiQuestions] = useState<PracticeQuestion[]>([]);
  const [aiVocabulary, setAiVocabulary] = useState<AiVocabularyItem[]>([]);

  const [aiTestLoading, setAiTestLoading] = useState(false);
  const [aiVocabularyLoading, setAiVocabularyLoading] = useState(false);
  const publishedStats = useRef({ correct: 0, wrong: 0 });

  useEffect(() => {
    let active = true;

    async function loadReading() {
      try {
        setLoading(true);
        setError("");

        const data = await learningService.getReading(examId);

        if (active) {
          publishedStats.current = { correct: 0, wrong: 0 };
          setPassages(data);
          setCurrentIndex(0);
          setQuestionIndex(0);
          setSelectedAnswer(null);
          setSubmitted(false);
          setAiQuestions([]);
          setAiVocabulary([]);
        }
      } catch (err) {
        console.error("Reading loading error:", err);

        if (active) {
          setError(
            tr
              ? "Okuma içerikleri yüklenemedi."
              : "Reading content could not be loaded."
          );
        }
      } finally {
        if (active) setLoading(false);
      }
    }

    loadReading();

    return () => {
      active = false;
    };
  }, [examId, tr]);

  const currentPassage = passages[currentIndex];

  // AI testi varsa onu, yoksa yönetici tarafından yayımlanan soruları göster.
  const isAiGeneratedTest = aiQuestions.length > 0;

  const questions = isAiGeneratedTest
    ? aiQuestions
    : currentPassage?.questions ?? [];

  const currentQuestion: PracticeQuestion | undefined =
    questions[questionIndex];

  const isCorrect =
    submitted &&
    currentQuestion !== undefined &&
    selectedAnswer === currentQuestion.correctAnswer;

  // Öğrenci butona bastığında AI testi oluşturulur.
  async function handleGenerateAiTest() {
    if (!currentPassage || aiTestLoading) return;

    try {
      setAiTestLoading(true);

      const result = await aiService.generateReadingTest({
        passage: currentPassage.content,
        level: currentPassage.level,
        //questionCount: 10, soru sayısı sınırla
      });

      const rawQuestions = extractArray(result);

      if (rawQuestions.length === 0) {
        throw new Error(
          tr
            ? "AI geçerli bir soru listesi oluşturamadı."
            : "AI could not generate a valid question list."
        );
      }

      const generatedQuestions: PracticeQuestion[] = rawQuestions
        .map((item: any, index: number) => {
          const options = normalizeQuestionOptions(item?.options);

          const answerValue =
            item?.correctAnswer ??
            item?.correct_answer ??
            item?.answer ??
            item?.correctOption ??
            item?.correct_option;

          const correctAnswer = getQuestionAnswerIndex(
            answerValue,
            options
          );

          const questionText =
            item?.question ??
            item?.questionText ??
            item?.text;

          if (
            !questionText ||
            options.length < 2 ||
            correctAnswer < 0
          ) {
            return null;
          }

          return {
            id: `ai-reading-${currentIndex}-${Date.now()}-${index}`,
            question: String(questionText),
            options,
            correctAnswer,
            explanation: String(
              item?.explanation ??
                item?.answerExplanation ??
                item?.answer_explanation ??
                item?.reason ??
                ""
            ),
          } as PracticeQuestion;
        })
        .filter(
          (question): question is PracticeQuestion =>
            question !== null
        );

      if (generatedQuestions.length === 0) {
        throw new Error(
          tr
            ? "AI soruları oluşturdu ancak seçenekler veya doğru cevaplar geçerli değil. Sunucu yanıtını kontrol et."
            : "AI returned questions, but their options or correct answers are invalid. Check the server response."
        );
      }

      setAiQuestions(generatedQuestions);
      setQuestionIndex(0);
      setSelectedAnswer(null);
      setSubmitted(false);

      Alert.alert(
        tr ? "Test hazır!" : "Test ready!",
        tr
          ? `${generatedQuestions.length} soru oluşturuldu. Başarılar!`
          : `${generatedQuestions.length} questions generated. Good luck!`
      );
    } catch (err: any) {
      console.error("AI reading test error:", err);

      Alert.alert(
        tr ? "Test oluşturulamadı" : "Could not generate test",
        err?.message ||
          (tr
            ? "AI test oluştururken bir hata oluştu."
            : "An error occurred while generating the AI test.")
      );
    } finally {
      setAiTestLoading(false);
    }
  }

  // Öğrenci butona bastığında metindeki önemli kelimeler çıkarılır.
  async function handleGenerateAiVocabulary() {
    if (!currentPassage || aiVocabularyLoading) return;

    try {
      setAiVocabularyLoading(true);

      const result = await aiService.generateReadingVocabulary({
        passage: currentPassage.content,
        level: currentPassage.level,
      });

      const rawWords = extractArray(result);

      if (rawWords.length === 0) {
        throw new Error(
          tr
            ? "AI önemli kelime listesi oluşturamadı."
            : "AI could not generate a vocabulary list."
        );
      }

      const generatedWords: AiVocabularyItem[] = rawWords
        .map((item: any) => {
          if (typeof item === "string") {
            return {
              word: item,
              meaning: "",
            };
          }

          const word =
            item?.word ??
            item?.english ??
            item?.term ??
            item?.vocabulary ??
            item?.englishWord;

          const meaning =
            item?.turkishMeaning ??
            item?.turkish_meaning ??
            item?.meaning ??
            item?.translation ??
            item?.turkish ??
            item?.definition ??
            "";

          const englishMeaning =
            item?.englishMeaning ??
            item?.english_meaning ??
            item?.definitionEnglish;

          const example =
            item?.example ??
            item?.sourceText ??
            item?.source_text ??
            item?.context ??
            "";

          if (!word) return null;

          return {
            word: String(word),
            meaning: String(meaning),
            englishMeaning: englishMeaning
              ? String(englishMeaning)
              : undefined,
            example: example ? String(example) : undefined,
          };
        })
        .filter(
          (item): item is AiVocabularyItem => item !== null
        );

      if (generatedWords.length === 0) {
        throw new Error(
          tr
            ? "AI geçerli kelime bilgisi döndürmedi."
            : "AI did not return valid vocabulary data."
        );
      }

      setAiVocabulary(generatedWords);
    } catch (err: any) {
      console.error("AI reading vocabulary error:", err);

      Alert.alert(
        tr
          ? "Kelime listesi oluşturulamadı"
          : "Could not generate vocabulary",
        err?.message ||
          (tr
            ? "Önemli kelimeler çıkarılırken bir hata oluştu."
            : "An error occurred while extracting important words.")
      );
    } finally {
      setAiVocabularyLoading(false);
    }
  }

  async function handleSubmit() {
    if (!currentQuestion || selectedAnswer === null || submitted) return;

    const correct = selectedAnswer === currentQuestion.correctAnswer;

    // Öğrencinin isteğiyle oluşturulan AI testleri kaydedilmez.
    if (isAiGeneratedTest) {
      setSubmitted(true);
      return;
    }

    // Yalnızca yönetici tarafından yayımlanan soruların cevapları kaydedilir.
    try {
      if (correct) {
        publishedStats.current.correct += 1;
      } else {
        publishedStats.current.wrong += 1;
      }

      await learningService.saveAnswer(
        userId,
        currentQuestion.id,
        selectedAnswer,
        correct,
        {
          examId,
          module: "READING",
          activityId: currentPassage?.id || `${examId}_READING`,
          activityTitle: currentPassage?.title || "Reading",
          sourceType: "PUBLISHED",
        }
      );

      setSubmitted(true);
    } catch (err) {
      console.error("Reading answer save error:", err);

      Alert.alert(
        tr ? "Hata" : "Error",
        tr
          ? "Cevabınız kaydedilemedi. Tekrar deneyin."
          : "Your answer could not be saved. Please try again."
      );
    }
  }

  function resetCurrentActivity() {
    setQuestionIndex(0);
    setSelectedAnswer(null);
    setSubmitted(false);
    setAiQuestions([]);
    setAiVocabulary([]);
  }

  async function handleNextQuestion() {
    if (!currentPassage) return;

    if (questionIndex < questions.length - 1) {
      setQuestionIndex((previous) => previous + 1);
      setSelectedAnswer(null);
      setSubmitted(false);
      return;
    }

    if (currentIndex < passages.length - 1) {
      setCurrentIndex((previous) => previous + 1);
      resetCurrentActivity();
      return;
    }

    const total = publishedStats.current.correct + publishedStats.current.wrong;

    if (!isAiGeneratedTest && total > 0) {
      try {
        await learningService.saveActivitySession(userId, {
          examId,
          module: "READING",
          activityId: `${examId}_READING`,
          activityTitle: tr ? "Okuma çalışması" : "Reading practice",
          totalQuestions: total,
          correctAnswers: publishedStats.current.correct,
          wrongAnswers: publishedStats.current.wrong,
          score: Math.round((publishedStats.current.correct / total) * 100),
          sourceType: "PUBLISHED",
        });
      } catch (err) {
        console.error("Reading session saving error:", err);
      }
    }

    setCurrentIndex(passages.length);
  }

  function handleRestart() {
    publishedStats.current = { correct: 0, wrong: 0 };
    setCurrentIndex(0);
    resetCurrentActivity();
  }

  if (loading) {
    return (
      <View style={styles.center}>
        <ActivityIndicator size="large" color="#60A5FA" />
        <Text style={styles.loadingText}>
          {tr
            ? "Okuma içerikleri yükleniyor..."
            : "Loading reading content..."}
        </Text>
      </View>
    );
  }

  if (error) {
    return (
      <View style={styles.center}>
        <Text style={styles.errorText}>{error}</Text>

        <Pressable style={styles.primaryButton} onPress={onBack}>
          <Text style={styles.buttonText}>
            {tr ? "Geri Dön" : "Go Back"}
          </Text>
        </Pressable>
      </View>
    );
  }

  if (passages.length === 0) {
    return (
      <View style={styles.container}>
        <Pressable onPress={onBack} style={styles.backButton}>
          <Text style={styles.backText}>
            ‹ {tr ? "Geri" : "Back"}
          </Text>
        </Pressable>

        <View style={styles.center}>
          <Text style={styles.emptyIcon}>📖</Text>

          <Text style={styles.emptyTitle}>
            {tr ? "Henüz okuma içeriği yok" : "No reading content yet"}
          </Text>

          <Text style={styles.emptyDescription}>
            {tr
              ? "Yönetici tarafından okuma metinleri yüklendiğinde burada görünecek."
              : "Reading passages will appear here when uploaded by the administrator."}
          </Text>
        </View>
      </View>
    );
  }

  if (currentIndex >= passages.length) {
    return (
      <View style={styles.container}>
        <View style={styles.center}>
          <Text style={styles.emptyIcon}>🎉</Text>

          <Text style={styles.emptyTitle}>
            {tr
              ? "Okuma çalışması tamamlandı!"
              : "Reading practice completed!"}
          </Text>

          <Text style={styles.emptyDescription}>
            {tr
              ? "Tüm metinleri ve soruları tamamladın."
              : "You completed all passages and questions."}
          </Text>

          <Pressable style={styles.primaryButton} onPress={handleRestart}>
            <Text style={styles.buttonText}>
              {tr ? "Yeniden Başla" : "Start Again"}
            </Text>
          </Pressable>

          <Pressable style={styles.secondaryButton} onPress={onBack}>
            <Text style={styles.secondaryButtonText}>
              {tr ? "Ana Sayfaya Dön" : "Back to Home"}
            </Text>
          </Pressable>
        </View>
      </View>
    );
  }

  return (
    <View style={styles.container}>
      <ScrollView
        contentContainerStyle={styles.scrollContent}
        showsVerticalScrollIndicator={false}
      >
        <Pressable onPress={onBack} style={styles.backButton}>
          <Text style={styles.backText}>
            ‹ {tr ? "Geri" : "Back"}
          </Text>
        </Pressable>

        <View style={styles.header}>
          <Text style={styles.eyebrow}>
            {tr ? "OKUMA ALANI" : "READING AREA"}
          </Text>

          <Text style={styles.title}>
            {tr ? "Okuma ve Paragraf" : "Reading Practice"}
          </Text>

          <Text style={styles.subtitle}>
            {tr
              ? "Metni oku, soruları cevapla ve kendini geliştir."
              : "Read the passage, answer the questions and improve."}
          </Text>
        </View>

        <View style={styles.progressCard}>
          <View style={styles.progressTop}>
            <Text style={styles.progressLabel}>
              {tr ? "Metin" : "Passage"} {currentIndex + 1} / {passages.length}
            </Text>

            <Text style={styles.progressLabel}>
              {questions.length > 0
                ? `${tr ? "Soru" : "Question"} ${questionIndex + 1} / ${questions.length}`
                : tr
                  ? "Sorusu yok"
                  : "No questions"}
            </Text>
          </View>

          <View style={styles.progressTrack}>
            <View
              style={[
                styles.progressFill,
                {
                  width: `${
                    ((currentIndex + 1) / passages.length) * 100
                  }%`,
                },
              ]}
            />
          </View>
        </View>

        <View style={styles.passageCard}>
          <Text style={styles.sectionLabel}>
            {tr ? "OKUMA METNİ" : "READING PASSAGE"}
          </Text>

          <Text style={styles.passageTitle}>
            {currentPassage.title}
          </Text>

          <Text style={styles.levelText}>
            {tr ? "Seviye:" : "Level:"} {currentPassage.level}
          </Text>

          <View style={styles.passageDivider} />

          <Text style={styles.passageContent}>
            {currentPassage.content}
          </Text>

          {/* AI işlemleri sadece öğrencinin butona basmasıyla çalışır. */}
          <View style={styles.aiButtonsContainer}>
            <Pressable
              style={[
                styles.aiButton,
                aiTestLoading && styles.disabledButton,
              ]}
              disabled={aiTestLoading}
              onPress={handleGenerateAiTest}
            >
              {aiTestLoading ? (
                <ActivityIndicator color="#FFFFFF" />
              ) : (
                <Text style={styles.buttonText}>
                  {tr ? "📝 Test Oluştur" : "📝 Generate Test"}
                </Text>
              )}
            </Pressable>

            <Pressable
              style={[
                styles.aiButton,
                aiVocabularyLoading && styles.disabledButton,
              ]}
              disabled={aiVocabularyLoading}
              onPress={handleGenerateAiVocabulary}
            >
              {aiVocabularyLoading ? (
                <ActivityIndicator color="#FFFFFF" />
              ) : (
                <Text style={styles.buttonText}>
                  {tr
                    ? "📚 Önemli Kelimeleri Göster"
                    : "📚 Show Important Words"}
                </Text>
              )}
            </Pressable>
          </View>
        </View>

        {aiVocabulary.length > 0 && (
          <View style={styles.aiVocabularyCard}>
            <Text style={styles.aiVocabularyTitle}>
              {tr ? "📚 Önemli Kelimeler" : "📚 Important Vocabulary"}
            </Text>

            {aiVocabulary.map((item, index) => (
              <View
                key={`${item.word}-${index}`}
                style={styles.aiWordItem}
              >
                <Text style={styles.aiWord}>{item.word}</Text>

                {item.meaning ? (
                  <Text style={styles.aiWordMeaning}>
                    {item.meaning}
                  </Text>
                ) : null}

                {item.englishMeaning ? (
                  <Text style={styles.aiWordEnglishMeaning}>
                    {item.englishMeaning}
                  </Text>
                ) : null}

                {item.example ? (
                  <Text style={styles.aiWordExample}>
                    {item.example}
                  </Text>
                ) : null}
              </View>
            ))}
          </View>
        )}

        {isAiGeneratedTest && (
          <View style={styles.aiNotice}>
            <Text style={styles.aiNoticeText}>
              {tr
                ? "Bu test senin isteğinle yapay zekâ tarafından oluşturuldu. Sonuçların yönetici paneline kaydedilmez."
                : "This test was generated by AI at your request. Your results are not saved to the admin panel."}
            </Text>
          </View>
        )}

        {questions.length > 0 && currentQuestion ? (
          <View style={styles.questionCard}>
            <Text style={styles.sectionLabel}>
              {tr ? "ANLAMA SORUSU" : "COMPREHENSION QUESTION"}
            </Text>

            <Text style={styles.questionText}>
              {currentQuestion.question}
            </Text>

            {currentQuestion.options.map((option, index) => {
              const isSelected = selectedAnswer === index;
              const isAnswer = currentQuestion.correctAnswer === index;

              let optionStyle = styles.option;
              let optionTextStyle = styles.optionText;

              if (submitted && isAnswer) {
                optionStyle = styles.correctOption;
                optionTextStyle = styles.correctOptionText;
              } else if (submitted && isSelected && !isAnswer) {
                optionStyle = styles.wrongOption;
                optionTextStyle = styles.wrongOptionText;
              } else if (isSelected) {
                optionStyle = styles.selectedOption;
                optionTextStyle = styles.selectedOptionText;
              }

              return (
                <Pressable
                  key={`${currentQuestion.id}-${index}`}
                  style={optionStyle}
                  disabled={submitted}
                  onPress={() => setSelectedAnswer(index)}
                >
                  <View style={styles.optionRow}>
                    <View style={styles.optionLetter}>
                      <Text style={styles.optionLetterText}>
                        {String.fromCharCode(65 + index)}
                      </Text>
                    </View>

                    <Text style={optionTextStyle}>{option}</Text>
                  </View>
                </Pressable>
              );
            })}

            {submitted && (
              <View
                style={[
                  styles.feedbackBox,
                  isCorrect
                    ? styles.correctFeedback
                    : styles.wrongFeedback,
                ]}
              >
                <Text style={styles.feedbackTitle}>
                  {isCorrect
                    ? tr
                      ? "Doğru cevap!"
                      : "Correct answer!"
                    : tr
                      ? "Yanlış cevap"
                      : "Incorrect answer"}
                </Text>

                <Text style={styles.feedbackText}>
                  {currentQuestion.explanation}
                </Text>
              </View>
            )}

            {!submitted ? (
              <Pressable
                style={[
                  styles.primaryButton,
                  selectedAnswer === null && styles.disabledButton,
                ]}
                disabled={selectedAnswer === null}
                onPress={handleSubmit}
              >
                <Text style={styles.buttonText}>
                  {tr ? "Cevabı Kontrol Et" : "Check Answer"}
                </Text>
              </Pressable>
            ) : (
              <Pressable
                style={styles.primaryButton}
                onPress={handleNextQuestion}
              >
                <Text style={styles.buttonText}>
                  {questionIndex < questions.length - 1
                    ? tr
                      ? "Sonraki Soru"
                      : "Next Question"
                    : currentIndex < passages.length - 1
                      ? tr
                        ? "Sonraki Metin"
                        : "Next Passage"
                      : tr
                        ? "Çalışmayı Bitir"
                        : "Finish Practice"}
                </Text>
              </Pressable>
            )}
          </View>
        ) : (
          <View style={styles.questionCard}>
            <Text style={styles.emptyDescription}>
              {tr
                ? "Bu metin için henüz soru eklenmemiş. İstersen yukarıdaki Test Oluştur butonuyla kendin için AI testi hazırlayabilirsin."
                : "No questions have been added for this passage yet. You can generate your own AI test using the button above."}
            </Text>

            <Pressable
              style={styles.primaryButton}
              onPress={handleNextQuestion}
            >
              <Text style={styles.buttonText}>
                {currentIndex < passages.length - 1
                  ? tr
                    ? "Sonraki Metin"
                    : "Next Passage"
                  : tr
                    ? "Çalışmayı Bitir"
                    : "Finish Practice"}
              </Text>
            </Pressable>
          </View>
        )}
      </ScrollView>
    </View>
  );
}

const styles = StyleSheet.create({
  container: {
    flex: 1,
    backgroundColor: "#081426",
  },
  scrollContent: {// Kaydırılabilir içerik alanının kenar ve alt boşluklarını ayarlar.
    padding: 20,
    paddingBottom: 40,
  },
  center: {
    flex: 1,
    backgroundColor: "#081426",
    justifyContent: "center",
    alignItems: "center",
    padding: 28,
  },
  backButton: {
    alignSelf: "flex-start",
    paddingVertical: 10,
    paddingRight: 16,
    marginBottom: 18,
  },
  backText: {
    color: "#93C5FD",
    fontSize: 16,
    fontWeight: "600",
  },
  header: {
    marginBottom: 22,
  },
  eyebrow: {//okuma alanı yazısı
    color: "#60A5FA",
    fontSize: 11,
    fontWeight: "800",
    letterSpacing: 2,
    marginBottom: 8,
  },
  title: {//okuma ve paragraf yazısı
    color: "#FFFFFF",
    fontSize: 27,
    fontWeight: "800",
    marginBottom: 8,
  },
  subtitle: {//okuma ve paragraf yazısının altındaki yazı
    color: "#9CAFC7",
    fontSize: 14,
    lineHeight: 21,
  },
  progressCard: {//okuma ve paragraf yazısının altındaki kutucuk
    backgroundColor: "#12233B",
    padding: 16,
    borderRadius: 16,
    marginBottom: 18,
  },
  progressTop: {//okuma ve paragraf yazısının altındaki kutucuk
    flexDirection: "row",
    justifyContent: "space-between",
    marginBottom: 12,
  },
  progressLabel: {//metin 1/1 yazısı
    color: "#C7D7EA",
    fontSize: 12,
    fontWeight: "600",
  },
  progressTrack: {// İlerleme çubuğunun yüksekliğini, arka plan rengini ve köşe yuvarlaklığını ayarlar
    height: 7,
    backgroundColor: "#263B57",
    borderRadius: 10,
    overflow: "hidden",
  },
  progressFill: {// İlerleme çubuğunun iç rengi
    height: 7,
    backgroundColor: "#3B82F6",
    borderRadius: 10,
  },
  passageCard: {//okuma metninin olduğu kutucuk
    backgroundColor: "#12233B",
    padding: 20,
    borderRadius: 18,
    marginBottom: 18,
  },
  sectionLabel: {//okuma metni yazısı
    color: "#60A5FA",
    fontSize: 11,
    fontWeight: "800",
    letterSpacing: 1.4,
    marginBottom: 12,
  },
  passageTitle: {//metin yazısı
    color: "#FFFFFF",
    fontSize: 21,
    fontWeight: "800",
    marginBottom: 8,
  },
  levelText: {
    color: "#8EA5C1",
    fontSize: 12,
  },
  passageDivider: {//metinde başlıkla okuma metnini ayıran çizgi
    height: 1,
    backgroundColor: "#2B405D",
    marginVertical: 17,
  },
  passageContent: { //reading metni yazısı
    color: "#E0EAF6",
    fontSize: 16,
    lineHeight: 27,
  },
  aiButtonsContainer: {
    marginTop: 20,
    gap: 10,
  },
  aiButton: {
    backgroundColor: "#2563EB",
    paddingVertical: 14,
    paddingHorizontal: 12,
    borderRadius: 12,
    alignItems: "center",
    justifyContent: "center",
    minHeight: 48,
  },
  aiVocabularyCard: {//önemli kelimeler kartı
    backgroundColor: "#12233B",
    padding: 20,
    borderRadius: 18,
    marginBottom: 18,
  },
  aiVocabularyTitle: {
    color: "#FFFFFF",
    fontSize: 17,
    fontWeight: "800",
    marginBottom: 14,
  },
  aiWordItem: {
    borderBottomWidth: 1,
    borderBottomColor: "#2B405D",
    paddingVertical: 12,
  },
  aiWord: {
    color: "#93C5FD",
    fontSize: 15,
    fontWeight: "800",
    marginBottom: 4,
  },
  aiWordMeaning: {
    color: "#E0EAF6",
    fontSize: 14,
    lineHeight: 21,
  },
  aiWordEnglishMeaning: {
    color: "#93C5FD",
    fontSize: 13,
    lineHeight: 20,
    marginTop: 4,
  },
  aiWordExample: {
    color: "#9CAFC7",
    fontSize: 12,
    fontStyle: "italic",
    lineHeight: 19,
    marginTop: 5,
  },
  aiNotice: {
    backgroundColor: "#173B67",
    borderRadius: 12,
    padding: 13,
    marginBottom: 18,
  },
  aiNoticeText: {
    color: "#DBEAFE",
    fontSize: 12,
    lineHeight: 19,
  },
  questionCard: {
    backgroundColor: "#12233B",
    padding: 20,
    borderRadius: 18,
    marginBottom: 20,
  },
  questionText: {
    color: "#FFFFFF",
    fontSize: 17,
    fontWeight: "700",
    lineHeight: 25,
    marginBottom: 18,
  },
  option: {
    backgroundColor: "#1A2D47",
    borderWidth: 1,
    borderColor: "#304763",
    borderRadius: 12,
    padding: 13,
    marginBottom: 10,
  },
  selectedOption: {
    backgroundColor: "#173B67",
    borderWidth: 1,
    borderColor: "#60A5FA",
    borderRadius: 12,
    padding: 13,
    marginBottom: 10,
  },
  correctOption: {
    backgroundColor: "#123D35",
    borderWidth: 1,
    borderColor: "#34D399",
    borderRadius: 12,
    padding: 13,
    marginBottom: 10,
  },
  wrongOption: {
    backgroundColor: "#49252D",
    borderWidth: 1,
    borderColor: "#F87171",
    borderRadius: 12,
    padding: 13,
    marginBottom: 10,
  },
  optionRow: {
    flexDirection: "row",
    alignItems: "center",
  },
  optionLetter: {
    width: 29,
    height: 29,
    borderRadius: 9,
    backgroundColor: "#304763",
    justifyContent: "center",
    alignItems: "center",
    marginRight: 12,
  },
  optionLetterText: {
    color: "#FFFFFF",
    fontSize: 12,
    fontWeight: "800",
  },
  optionText: {
    color: "#DCE8F6",
    fontSize: 14,
    flex: 1,
    lineHeight: 21,
  },
  selectedOptionText: {
    color: "#FFFFFF",
    fontSize: 14,
    flex: 1,
    lineHeight: 21,
  },
  correctOptionText: {
    color: "#A7F3D0",
    fontSize: 14,
    flex: 1,
    lineHeight: 21,
  },
  wrongOptionText: {
    color: "#FECACA",
    fontSize: 14,
    flex: 1,
    lineHeight: 21,
  },
  feedbackBox: {
    padding: 15,
    borderRadius: 12,
    marginTop: 8,
    marginBottom: 16,
  },
  correctFeedback: {
    backgroundColor: "#123D35",
  },
  wrongFeedback: {
    backgroundColor: "#49252D",
  },
  feedbackTitle: {
    color: "#FFFFFF",
    fontSize: 14,
    fontWeight: "800",
    marginBottom: 6,
  },
  feedbackText: {
    color: "#DCE8F6",
    fontSize: 13,
    lineHeight: 21,
  },
  primaryButton: {//çalışmayı bitir butonu
    backgroundColor: "#2563EB",
    paddingVertical: 15,
    borderRadius: 12,
    alignItems: "center",
    marginTop: 10,
    width: "100%",
  },
  disabledButton: {
    opacity: 0.45,
  },
  buttonText: {
    color: "#FFFFFF",
    fontSize: 15,
    fontWeight: "800",
  },
  secondaryButton: {
    paddingVertical: 14,
    marginTop: 10,
  },
  secondaryButtonText: {//test ürettikten sonra anasayfaya dön yazısı
    color: "#93C5FD",
    fontSize: 14,
    fontWeight: "700",
  },
  loadingText: {
    color: "#C7D7EA",
    marginTop: 14,
    fontSize: 14,
  },
  errorText: {
    color: "#FCA5A5",
    fontSize: 15,
    textAlign: "center",
    marginBottom: 15,
  },
  emptyIcon: {//// Kelime veya içerik bulunmadığında gösterilen boş ekran ikonunun ve başlığının görünümünü ayarlar.
    fontSize: 48,
    marginBottom: 18,
  },
  emptyTitle: {
    color: "#FFFFFF",
    fontSize: 21,
    fontWeight: "800",
    textAlign: "center",
    marginBottom: 10,
  },
  emptyDescription: {//çalışmayı bitir yazsının üstündeki yazı
    color: "#9CAFC7",
    fontSize: 14,
    lineHeight: 22,
    textAlign: "center",
    marginBottom: 15,
  },
});

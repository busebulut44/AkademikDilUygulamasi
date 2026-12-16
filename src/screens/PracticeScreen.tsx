
import React, { useEffect, useState } from "react";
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
  PracticeQuestion,
} from "../types";

import { learningService } from "../services";

type Props = {
  userId: string;
  examId: ExamId;
  language: Language;
  onBack: () => void;
};

export default function PracticeScreen({
  userId,
  examId,
  language,
  onBack,
}: Props) {
  const tr = language === "tr";

  const [questions, setQuestions] = useState<PracticeQuestion[]>([]);
  const [index, setIndex] = useState(0);
  const [selected, setSelected] = useState<number | null>(null);
  const [submitted, setSubmitted] = useState(false);
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);

  const [correctCount, setCorrectCount] = useState(0);
  const [wrongCount, setWrongCount] = useState(0);

  useEffect(() => {
    let active = true;

    async function loadQuestions() {
      try {
        const data = await learningService.getQuestions(examId);

        if (active) {
          setQuestions(data);
          setIndex(0);
          setCorrectCount(0);
          setWrongCount(0);
        }
      } catch (error) {
        console.error("Practice loading error:", error);

        Alert.alert(
          tr ? "Hata" : "Error",
          tr
            ? "Sorular Firebase üzerinden yüklenemedi."
            : "Could not load questions from Firebase."
        );
      } finally {
        if (active) setLoading(false);
      }
    }

    loadQuestions();

    return () => {
      active = false;
    };
  }, [examId, tr]);

  async function submitAnswer() {
    if (
      selected === null ||
      submitted ||
      saving ||
      !questions[index]
    ) {
      return;
    }

    const question = questions[index];
    const correct = selected === question.correctAnswer;

    setSaving(true);

    try {
      await learningService.saveAnswer(
        userId,
        question.id,
        selected,
        correct,
        {
          examId,
          module: "PRACTICE",
          activityId: `${examId}_PRACTICE`,
          activityTitle: "Practice Test",
          sourceType: "PUBLISHED",
        }
      );

      if (correct) {
        setCorrectCount((value) => value + 1);
      } else {
        setWrongCount((value) => value + 1);
      }

      setSubmitted(true);
    } catch (error) {
      console.error("Practice answer saving error:", error);

      Alert.alert(
        tr ? "Kayıt Hatası" : "Saving Error",
        tr
          ? "Cevabın Firebase'e kaydedilemedi. İnternet bağlantını kontrol edip tekrar dene."
          : "Your answer could not be saved. Check your connection and try again."
      );
    } finally {
      setSaving(false);
    }
  }

  async function nextQuestion() {
    if (saving) return;

    if (index < questions.length - 1) {
      setIndex((value) => value + 1);
      setSelected(null);
      setSubmitted(false);
      return;
    }

    const percentage =
      questions.length > 0
        ? Math.round((correctCount / questions.length) * 100)
        : 0;

    setSaving(true);

    try {
      await learningService.saveActivitySession(userId, {
        examId,
        module: "PRACTICE",
        activityId: `${examId}_PRACTICE`,
        activityTitle: tr ? "Alıştırma sınavı" : "Practice test",
        totalQuestions: questions.length,
        correctAnswers: correctCount,
        wrongAnswers: wrongCount,
        score: percentage,
        sourceType: "PUBLISHED",
      });
    } catch (error) {
      console.error("Practice session saving error:", error);

      Alert.alert(
        tr ? "Kayıt Hatası" : "Saving Error",
        tr
          ? "Test sonucun etkinlik geçmişine kaydedilemedi. Cevapların yine de saklandı."
          : "The test result could not be added to your activity history. Your answers are still saved."
      );
    } finally {
      setSaving(false);
    }

    setIndex(questions.length);
  }

  if (loading) {
    return (
      <View style={styles.center}>
        <ActivityIndicator size="large" color="#60A5FA" />
        <Text style={styles.description}>
          {tr ? "Sorular yükleniyor..." : "Loading questions..."}
        </Text>
      </View>
    );
  }

  if (!userId) {
    return (
      <View style={styles.center}>
        <Text style={styles.title}>
          {tr ? "Giriş gerekli" : "Login required"}
        </Text>
        <Text style={styles.description}>
          {tr
            ? "İlerlemeni kaydetmek için giriş yapmalısın."
            : "You must sign in to save your progress."}
        </Text>
        <Pressable style={styles.button} onPress={onBack}>
          <Text style={styles.buttonText}>
            {tr ? "Geri Dön" : "Go Back"}
          </Text>
        </Pressable>
      </View>
    );
  }

  if (questions.length === 0 || index >= questions.length) {
    const completed = questions.length > 0;
    const percentage = completed
      ? Math.round((correctCount / questions.length) * 100)
      : 0;

    return (
      <ScrollView
        style={styles.container}
        contentContainerStyle={styles.centerContent}
      >
        <Text style={styles.icon}>
          {completed ? "🏆" : "📚"}
        </Text>

        <Text style={styles.title}>
          {completed
            ? tr
              ? "Test tamamlandı!"
              : "Practice completed!"
            : tr
              ? "Henüz soru yok"
              : "No questions yet"}
        </Text>

        {completed && (
          <>
            <Text style={styles.score}>
              %{percentage}
            </Text>

            <Text style={styles.description}>
              {tr ? "Başarı oranı" : "Success rate"}
            </Text>

            <View style={styles.resultCard}>
              <View style={styles.resultRow}>
                <Text style={styles.resultLabel}>
                  {tr ? "Toplam soru" : "Total questions"}
                </Text>
                <Text style={styles.resultValue}>
                  {questions.length}
                </Text>
              </View>

              <View style={styles.resultRow}>
                <Text style={styles.resultLabel}>
                  {tr ? "Doğru cevap" : "Correct answers"}
                </Text>
                <Text style={styles.correctValue}>
                  {correctCount}
                </Text>
              </View>

              <View style={styles.resultRow}>
                <Text style={styles.resultLabel}>
                  {tr ? "Yanlış cevap" : "Wrong answers"}
                </Text>
                <Text style={styles.wrongValue}>
                  {wrongCount}
                </Text>
              </View>
            </View>

            <Text style={styles.description}>
              {tr
                ? "Cevapların Firebase öğrenci hesabına kaydedildi."
                : "Your answers have been saved to your Firebase student account."}
            </Text>
          </>
        )}

        <Pressable style={styles.button} onPress={onBack}>
          <Text style={styles.buttonText}>
            {tr ? "Geri Dön" : "Go Back"}
          </Text>
        </Pressable>
      </ScrollView>
    );
  }

  const question = questions[index];
  const isCorrect = selected === question.correctAnswer;

  return (
    <ScrollView
      style={styles.container}
      contentContainerStyle={styles.content}
    >
      <Pressable onPress={onBack}>
        <Text style={styles.back}>
          ‹ {tr ? "Geri" : "Back"}
        </Text>
      </Pressable>

      <Text style={styles.eyebrow}>
        PRACTICE AREA
      </Text>

      <Text style={styles.title}>
        {tr ? "Soru Çözme" : "Practice"}
      </Text>

      <Text style={styles.description}>
        {tr
          ? "Soruları çöz, cevaplarını kontrol et ve ilerlemeni takip et."
          : "Solve questions, check your answers and track your progress."}
      </Text>

      <View style={styles.progressCard}>
        <View style={styles.progressRow}>
          <Text style={styles.progressText}>
            {tr ? "Soru" : "Question"}{" "}
            {index + 1}/{questions.length}
          </Text>

          <Text style={styles.progressText}>
            {tr ? "Doğru:" : "Correct:"} {correctCount}
          </Text>
        </View>

        <View style={styles.track}>
          <View
            style={[
              styles.fill,
              {
                width: `${
                  ((index + 1) / questions.length) * 100
                }%`,
              },
            ]}
          />
        </View>
      </View>

      <View style={styles.card}>
        <Text style={styles.label}>
          {tr ? "SORU" : "QUESTION"} {index + 1}
        </Text>

        <Text style={styles.question}>
          {question.question}
        </Text>

        {question.options.map((option, i) => {
          const correct =
            submitted && i === question.correctAnswer;

          const wrong =
            submitted && selected === i && !isCorrect;

          return (
            <Pressable
              key={`${question.id}_${i}`}
              disabled={submitted || saving}
              onPress={() => setSelected(i)}
              style={[
                styles.option,
                selected === i &&
                  !submitted &&
                  styles.selected,
                correct && styles.correct,
                wrong && styles.wrong,
              ]}
            >
              <Text style={styles.optionText}>
                {String.fromCharCode(65 + i)}. {option}
              </Text>
            </Pressable>
          );
        })}

        {submitted && (
          <View style={styles.explanation}>
            <Text style={styles.explanationTitle}>
              {isCorrect
                ? tr
                  ? "Doğru cevap!"
                  : "Correct answer!"
                : tr
                  ? "Yanlış cevap"
                  : "Incorrect answer"}
            </Text>

            <Text style={styles.description}>
              {question.explanation}
            </Text>
          </View>
        )}

        <Pressable
          style={[
            styles.button,
            (selected === null || saving) &&
              !submitted &&
              styles.disabled,
          ]}
          disabled={
            (!submitted && selected === null) || saving
          }
          onPress={submitted ? nextQuestion : submitAnswer}
        >
          {saving ? (
            <ActivityIndicator color="#FFFFFF" />
          ) : (
            <Text style={styles.buttonText}>
              {submitted
                ? index < questions.length - 1
                  ? tr
                    ? "Sonraki Soru"
                    : "Next Question"
                  : tr
                    ? "Sonuçları Gör"
                    : "See Results"
                : tr
                  ? "Cevabı Kontrol Et"
                  : "Check Answer"}
            </Text>
          )}
        </Pressable>
      </View>
    </ScrollView>
  );
}

const styles = StyleSheet.create({
  container: {
    flex: 1,
    backgroundColor: "#081426",
  },
  content: {
    padding: 20,
    paddingBottom: 40,
  },
  center: {
    flex: 1,
    backgroundColor: "#081426",
    justifyContent: "center",
    alignItems: "center",
    padding: 25,
  },
  centerContent: {
    flexGrow: 1,
    justifyContent: "center",
    alignItems: "center",
    padding: 25,
  },
  icon: {
    fontSize: 48,
    marginBottom: 15,
  },
  back: {
    color: "#93C5FD",
    fontSize: 16,
    marginBottom: 22,
  },
  eyebrow: {
    color: "#60A5FA",
    fontSize: 11,
    fontWeight: "800",
    letterSpacing: 2,
  },
  title: {
    color: "#FFFFFF",
    fontSize: 25,
    fontWeight: "800",
    marginVertical: 10,
    textAlign: "center",
  },
  score: {
    color: "#60A5FA",
    fontSize: 48,
    fontWeight: "900",
    marginTop: 15,
  },
  description: {
    color: "#9CAFC7",
    fontSize: 14,
    lineHeight: 22,
    textAlign: "center",
  },
  progressCard: {
    backgroundColor: "#12233B",
    padding: 16,
    borderRadius: 15,
    marginTop: 20,
  },
  progressRow: {
    flexDirection: "row",
    justifyContent: "space-between",
    marginBottom: 12,
  },
  progressText: {
    color: "#C7D7EA",
    fontSize: 12,
    fontWeight: "700",
  },
  track: {
    height: 7,
    backgroundColor: "#263B57",
    borderRadius: 10,
    overflow: "hidden",
  },
  fill: {
    height: 7,
    backgroundColor: "#3B82F6",
    borderRadius: 10,
  },
  card: {
    backgroundColor: "#12233B",
    padding: 19,
    borderRadius: 17,
    marginTop: 18,
  },
  label: {
    color: "#60A5FA",
    fontSize: 11,
    fontWeight: "800",
    marginBottom: 12,
  },
  question: {
    color: "#FFFFFF",
    fontSize: 18,
    fontWeight: "700",
    lineHeight: 27,
    marginBottom: 17,
  },
  option: {
    backgroundColor: "#1A2D47",
    borderWidth: 1,
    borderColor: "#304763",
    borderRadius: 11,
    padding: 14,
    marginBottom: 10,
  },
  selected: {
    backgroundColor: "#173B67",
    borderColor: "#60A5FA",
  },
  correct: {
    backgroundColor: "#123D35",
    borderColor: "#34D399",
  },
  wrong: {
    backgroundColor: "#49252D",
    borderColor: "#F87171",
  },
  optionText: {
    color: "#E0EAF6",
    fontSize: 14,
    lineHeight: 21,
  },
  explanation: {
    backgroundColor: "#1A2D47",
    padding: 14,
    borderRadius: 11,
    marginTop: 8,
  },
  explanationTitle: {
    color: "#FFFFFF",
    fontWeight: "800",
    marginBottom: 7,
  },
  resultCard: {
    width: "100%",
    backgroundColor: "#12233B",
    padding: 18,
    borderRadius: 15,
    marginVertical: 20,
  },
  resultRow: {
    flexDirection: "row",
    justifyContent: "space-between",
    paddingVertical: 10,
  },
  resultLabel: {
    color: "#C7D7EA",
    fontSize: 14,
  },
  resultValue: {
    color: "#FFFFFF",
    fontWeight: "800",
  },
  correctValue: {
    color: "#34D399",
    fontWeight: "800",
  },
  wrongValue: {
    color: "#F87171",
    fontWeight: "800",
  },
  button: {
    backgroundColor: "#2563EB",
    borderRadius: 11,
    padding: 15,
    alignItems: "center",
    marginTop: 17,
  },
  disabled: {
    opacity: 0.4,
  },
  buttonText: {
    color: "#FFFFFF",
    fontWeight: "800",
  },
});

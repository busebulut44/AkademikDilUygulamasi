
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
import type { ExamId, Language } from "../types";

export type ListeningExercise = {
  id: string;
  examId: ExamId;
  title: string;
  level: string;
  audioUrl: string;
  transcript?: string;
  questions: {
    id: string;
    question: string;
    options: string[];
    correctAnswer: number;
    explanation: string;
  }[];
};

export type ListeningProgress = {
  examId: ExamId;
  exerciseId: string;
  exerciseIndex: number;
  questionIndex: number;
  correctAnswers: number;
  wrongAnswers: number;
  completed: boolean;
};

export type ListeningSessionInput = {
  examId: ExamId;
  module: "LISTENING";
  activityId: string;
  activityTitle: string;
  totalQuestions: number;
  correctAnswers: number;
  wrongAnswers: number;
  score: number;
  sourceType: "PUBLISHED";
};

type Props = {
  userId: string;
  examId: ExamId;
  language: Language;
  exercises: ListeningExercise[];
  onBack: () => void;
  onPlayAudio: (audioUrl: string) => void;

  onSaveAnswer?: (
    questionId: string,
    selectedAnswer: number,
    isCorrect: boolean
  ) => Promise<void>;

  onLoadProgress?: (
    userId: string,
    examId: ExamId
  ) => Promise<ListeningProgress | null>;

  onSaveProgress?: (
    userId: string,
    progress: ListeningProgress
  ) => Promise<void>;

  onSaveSession?: (
    userId: string,
    session: ListeningSessionInput
  ) => Promise<void>;
};

export default function ListeningScreen({
  userId,
  examId,
  language,
  exercises,
  onBack,
  onPlayAudio,
  onSaveAnswer,
  onLoadProgress,
  onSaveProgress,
  onSaveSession,
}: Props) {
  const tr = language === "tr";

  const [exerciseIndex, setExerciseIndex] = useState(0);
  const [questionIndex, setQuestionIndex] = useState(0);
  const [selected, setSelected] = useState<number | null>(null);
  const [submitted, setSubmitted] = useState(false);

  const [correctAnswers, setCorrectAnswers] = useState(0);
  const [wrongAnswers, setWrongAnswers] = useState(0);

  const [loadingProgress, setLoadingProgress] = useState(true);
  const [completed, setCompleted] = useState(false);
  const [saving, setSaving] = useState(false);
  const [loadError, setLoadError] = useState("");

  // Callback referanslarını güncel tutuyoruz.
  // Böylece App tarafındaki inline callback'ler ekranın
  // ilerleme yükleme effect'ini sürekli yeniden başlatmaz.
  const callbacksRef = useRef({
    onLoadProgress,
    onSaveProgress,
    onSaveAnswer,
    onSaveSession,
  });

  callbacksRef.current = {
    onLoadProgress,
    onSaveProgress,
    onSaveAnswer,
    onSaveSession,
  };

  const exercise = exercises[exerciseIndex];
  const question = exercise?.questions[questionIndex];

  const totalQuestions = exercises.reduce(
    (total, item) => total + item.questions.length,
    0
  );

  // Firebase'den son ilerlemeyi yükle.
  useEffect(() => {
    let cancelled = false;

    async function loadProgress() {
      if (!userId || exercises.length === 0) {
        setLoadingProgress(false);
        return;
      }

      setLoadingProgress(true);
      setLoadError("");

      try {
        const saved = await callbacksRef.current.onLoadProgress?.(
          userId,
          examId
        );

        if (cancelled) return;

        if (saved) {
          // Egzersiz sırası değişmiş olsa bile ID üzerinden bul.
          const savedExerciseIndex = exercises.findIndex(
            (item) => item.id === saved.exerciseId
          );

          const restoredExerciseIndex =
            savedExerciseIndex >= 0
              ? savedExerciseIndex
              : Math.min(
                  Math.max(saved.exerciseIndex, 0),
                  exercises.length - 1
                );

          const restoredExercise = exercises[restoredExerciseIndex];

          const restoredQuestionIndex = Math.min(
            Math.max(saved.questionIndex, 0),
            Math.max(restoredExercise.questions.length - 1, 0)
          );

          setExerciseIndex(restoredExerciseIndex);
          setQuestionIndex(restoredQuestionIndex);
          setCorrectAnswers(saved.correctAnswers ?? 0);
          setWrongAnswers(saved.wrongAnswers ?? 0);
          setCompleted(saved.completed === true);
        } else {
          setExerciseIndex(0);
          setQuestionIndex(0);
          setCorrectAnswers(0);
          setWrongAnswers(0);
          setCompleted(false);
        }
      } catch (error) {
        console.error("Listening progress load error:", error);

        if (!cancelled) {
          setLoadError(
            tr
              ? "İlerleme bilgisi yüklenemedi."
              : "Progress could not be loaded."
          );
        }
      } finally {
        if (!cancelled) {
          setLoadingProgress(false);
        }
      }
    }

    loadProgress();

    return () => {
      cancelled = true;
    };
  }, [userId, examId, exercises, tr]);

  async function persistProgress(
    nextExerciseIndex: number,
    nextQuestionIndex: number,
    nextCorrectAnswers: number,
    nextWrongAnswers: number,
    isCompleted: boolean
  ) {
    const targetExercise =
      exercises[
        Math.min(
          Math.max(nextExerciseIndex, 0),
          Math.max(exercises.length - 1, 0)
        )
      ];

    if (!targetExercise) return;

    const progress: ListeningProgress = {
      examId,
      exerciseId: targetExercise.id,
      exerciseIndex: nextExerciseIndex,
      questionIndex: nextQuestionIndex,
      correctAnswers: nextCorrectAnswers,
      wrongAnswers: nextWrongAnswers,
      completed: isCompleted,
    };

    await callbacksRef.current.onSaveProgress?.(userId, progress);
  }

  async function checkAnswer() {
    if (!question || selected === null || submitted || saving) return;

    const isCorrect = selected === question.correctAnswer;

    const nextCorrectAnswers =
      correctAnswers + (isCorrect ? 1 : 0);

    const nextWrongAnswers =
      wrongAnswers + (isCorrect ? 0 : 1);

    setSaving(true);

    try {
      // Önce cevap kaydı.
      await callbacksRef.current.onSaveAnswer?.(
        question.id,
        selected,
        isCorrect
      );

      // Ardından son soru ve cevap durumu kaydı.
      await persistProgress(
        exerciseIndex,
        questionIndex,
        nextCorrectAnswers,
        nextWrongAnswers,
        false
      );

      setCorrectAnswers(nextCorrectAnswers);
      setWrongAnswers(nextWrongAnswers);
      setSubmitted(true);
    } catch (error) {
      console.error("Listening answer save error:", error);

      Alert.alert(
        tr ? "Kayıt Hatası" : "Save Error",
        tr
          ? "Cevabın kaydedilemedi. Lütfen tekrar dene."
          : "Your answer could not be saved. Please try again."
      );
    } finally {
      setSaving(false);
    }
  }

  async function next() {
    if (!exercise || saving) return;

    const isLastQuestion =
      questionIndex >= exercise.questions.length - 1;

    const isLastExercise =
      exerciseIndex >= exercises.length - 1;

    setSaving(true);

    try {
      // Sonraki soruya geç.
      if (!isLastQuestion) {
        const nextQuestionIndex = questionIndex + 1;

        await persistProgress(
          exerciseIndex,
          nextQuestionIndex,
          correctAnswers,
          wrongAnswers,
          false
        );

        setQuestionIndex(nextQuestionIndex);
        setSelected(null);
        setSubmitted(false);
        return;
      }

      // Sonraki egzersize geç.
      if (!isLastExercise) {
        const nextExerciseIndex = exerciseIndex + 1;

        await persistProgress(
          nextExerciseIndex,
          0,
          correctAnswers,
          wrongAnswers,
          false
        );

        setExerciseIndex(nextExerciseIndex);
        setQuestionIndex(0);
        setSelected(null);
        setSubmitted(false);
        return;
      }

      // Tüm çalışma tamamlandı.
      const score =
        totalQuestions > 0
          ? Math.round((correctAnswers / totalQuestions) * 100)
          : 0;

      const session: ListeningSessionInput = {
        examId,
        module: "LISTENING",
        activityId: "listening-practice",
        activityTitle: tr ? "Dinleme Çalışması" : "Listening Practice",
        totalQuestions,
        correctAnswers,
        wrongAnswers,
        score,
        sourceType: "PUBLISHED",
      };

      // Önce tamamlanan çalışmayı etkinlik geçmişine ekle.
      await callbacksRef.current.onSaveSession?.(userId, session);

      // Ardından tamamlandı bilgisini kalıcı kaydet.
      await persistProgress(
        exerciseIndex,
        questionIndex,
        correctAnswers,
        wrongAnswers,
        true
      );

      setCompleted(true);
    } catch (error) {
      console.error("Listening progress save error:", error);

      Alert.alert(
        tr ? "Kayıt Hatası" : "Save Error",
        tr
          ? "İlerlemen kaydedilemedi. Tekrar deneyebilirsin."
          : "Your progress could not be saved. Please try again."
      );
    } finally {
      setSaving(false);
    }
  }

  async function restart() {
    if (saving || exercises.length === 0) return;

    setSaving(true);

    try {
      const firstExercise = exercises[0];

      await persistProgress(
        0,
        0,
        0,
        0,
        false
      );

      setExerciseIndex(0);
      setQuestionIndex(0);
      setCorrectAnswers(0);
      setWrongAnswers(0);
      setSelected(null);
      setSubmitted(false);
      setCompleted(false);
    } catch (error) {
      console.error("Listening restart error:", error);

      Alert.alert(
        tr ? "Kayıt Hatası" : "Save Error",
        tr
          ? "Yeni çalışma başlatılamadı."
          : "A new session could not be started."
      );
    } finally {
      setSaving(false);
    }
  }

  if (loadingProgress) {
    return (
      <View style={styles.center}>
        <ActivityIndicator size="large" color="#60A5FA" />
        <Text style={styles.description}>
          {tr ? "İlerlemen yükleniyor..." : "Loading your progress..."}
        </Text>
      </View>
    );
  }

  if (exercises.length === 0) {
    return (
      <View style={styles.center}>
        <Text style={styles.icon}>🎧</Text>

        <Text style={styles.title}>
          {tr ? "Dinleme içeriği bulunamadı" : "No listening content"}
        </Text>

        <Text style={styles.description}>
          {tr
            ? "Yönetici ses dosyalarını yüklediğinde burada görünecek."
            : "Uploaded audio exercises will appear here."}
        </Text>

        <Pressable style={styles.button} onPress={onBack}>
          <Text style={styles.buttonText}>
            {tr ? "Geri Dön" : "Go Back"}
          </Text>
        </Pressable>
      </View>
    );
  }

  if (completed) {
    const score =
      totalQuestions > 0
        ? Math.round((correctAnswers / totalQuestions) * 100)
        : 0;

    return (
      <View style={styles.center}>
        <Text style={styles.icon}>🏆</Text>

        <Text style={styles.title}>
          {tr ? "Çalışma Tamamlandı!" : "Practice Completed!"}
        </Text>

        <Text style={styles.description}>
          {tr
            ? "Dinleme çalışmanı başarıyla tamamladın."
            : "You have successfully completed the listening practice."}
        </Text>

        <View style={styles.resultCard}>
          <Text style={styles.resultScore}>%{score}</Text>

          <Text style={styles.resultText}>
            {tr ? "Başarı Oranı" : "Success Rate"}
          </Text>

          <Text style={styles.resultText}>
            {tr ? "Doğru:" : "Correct:"} {correctAnswers}
          </Text>

          <Text style={styles.resultText}>
            {tr ? "Yanlış:" : "Incorrect:"} {wrongAnswers}
          </Text>

          <Text style={styles.resultText}>
            {tr ? "Toplam soru:" : "Total questions:"} {totalQuestions}
          </Text>
        </View>

        <Pressable
          style={styles.button}
          onPress={restart}
          disabled={saving}
        >
          <Text style={styles.buttonText}>
            {saving
              ? tr
                ? "Kaydediliyor..."
                : "Saving..."
              : tr
                ? "Yeniden Başla"
                : "Start Again"}
          </Text>
        </Pressable>

        <Pressable
          style={styles.secondaryButton}
          onPress={onBack}
        >
          <Text style={styles.buttonText}>
            {tr ? "Geri Dön" : "Go Back"}
          </Text>
        </Pressable>
      </View>
    );
  }

  if (!exercise) {
    return (
      <View style={styles.center}>
        <Text style={styles.title}>
          {tr ? "Egzersiz bulunamadı" : "Exercise not found"}
        </Text>

        <Pressable style={styles.button} onPress={onBack}>
          <Text style={styles.buttonText}>
            {tr ? "Geri Dön" : "Go Back"}
          </Text>
        </Pressable>
      </View>
    );
  }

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

      <Text style={styles.title}>
        {tr ? "Dinleme Çalışması" : "Listening Practice"}
      </Text>

      <Text style={styles.description}>
        {tr
          ? "Ses kaydını dinle ve soruları cevapla."
          : "Listen to the audio and answer the questions."}
      </Text>

      {!!loadError && (
        <Text style={styles.errorText}>{loadError}</Text>
      )}

      <View style={styles.progressCard}>
        <Text style={styles.progressText}>
          {tr ? "Egzersiz:" : "Exercise:"} {exerciseIndex + 1}/
          {exercises.length}
        </Text>

        <Text style={styles.progressText}>
          {tr ? "Soru:" : "Question:"}{" "}
          {exercise.questions.length > 0 ? questionIndex + 1 : 0}/
          {exercise.questions.length}
        </Text>

        <Text style={styles.progressText}>
          {tr ? "Doğru:" : "Correct:"} {correctAnswers}
          {"  "}
          {tr ? "Yanlış:" : "Incorrect:"} {wrongAnswers}
        </Text>
      </View>

      <View style={styles.card}>
        <Text style={styles.label}>
          {tr ? "DİNLEME METNİ" : "LISTENING EXERCISE"}
        </Text>

        <Text style={styles.exerciseTitle}>
          {exercise.title}
        </Text>

        <Text style={styles.level}>
          {tr ? "Seviye:" : "Level:"} {exercise.level}
        </Text>

        <Pressable
          style={styles.audioButton}
          onPress={() => onPlayAudio(exercise.audioUrl)}
        >
          <Text style={styles.audioButtonText}>
            ▶ {tr ? "Sesi Dinle" : "Play Audio"}
          </Text>
        </Pressable>

        <Text style={styles.hint}>
          {tr
            ? "İstersen kaydı tekrar dinleyebilirsin."
            : "You can listen to the recording again."}
        </Text>
      </View>

      {question ? (
        <View style={styles.card}>
          <Text style={styles.label}>
            {tr ? "DİNLEME SORUSU" : "LISTENING QUESTION"}
          </Text>

          <Text style={styles.question}>
            {question.question}
          </Text>

          {question.options.map((option, index) => {
            const correct =
              submitted && index === question.correctAnswer;

            const wrong =
              submitted &&
              selected === index &&
              index !== question.correctAnswer;

            return (
              <Pressable
                key={question.id + index}
                disabled={submitted || saving}
                onPress={() => setSelected(index)}
                style={[
                  styles.option,
                  selected === index &&
                    !submitted &&
                    styles.selected,
                  correct && styles.correct,
                  wrong && styles.wrong,
                ]}
              >
                <Text style={styles.optionText}>
                  {String.fromCharCode(65 + index)}. {option}
                </Text>
              </Pressable>
            );
          })}

          {submitted && (
            <View style={styles.feedback}>
              <Text style={styles.feedbackTitle}>
                {selected === question.correctAnswer
                  ? tr
                    ? "Doğru cevap!"
                    : "Correct!"
                  : tr
                    ? "Yanlış cevap"
                    : "Incorrect"}
              </Text>

              <Text style={styles.description}>
                {question.explanation}
              </Text>
            </View>
          )}

          <Pressable
            style={[
              styles.button,
              (selected === null && !submitted) || saving
                ? styles.disabled
                : null,
            ]}
            disabled={
              (selected === null && !submitted) || saving
            }
            onPress={submitted ? next : checkAnswer}
          >
            {saving ? (
              <ActivityIndicator color="#FFFFFF" />
            ) : (
              <Text style={styles.buttonText}>
                {submitted
                  ? questionIndex === exercise.questions.length - 1 &&
                    exerciseIndex === exercises.length - 1
                    ? tr
                      ? "Çalışmayı Tamamla"
                      : "Finish Practice"
                    : tr
                      ? "Sonraki Soru"
                      : "Next Question"
                  : tr
                    ? "Cevabı Kontrol Et"
                    : "Check Answer"}
              </Text>
            )}
          </Pressable>
        </View>
      ) : (
        <View style={styles.card}>
          <Text style={styles.description}>
            {tr
              ? "Bu ses kaydı için henüz soru eklenmemiş."
              : "No questions have been added for this audio yet."}
          </Text>

          <Pressable
            style={styles.button}
            disabled={saving}
            onPress={next}
          >
            <Text style={styles.buttonText}>
              {tr ? "Sonraki Egzersiz" : "Next Exercise"}
            </Text>
          </Pressable>
        </View>
      )}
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
  center: { //firestoredan içerik gelirken yükleniyo kısmı
    flex: 1,
    backgroundColor: "#081426",
    justifyContent: "center",
    alignItems: "center",
    padding: 25,
  },
  icon: {//yükleniyo ikonu
    fontSize: 48,
    marginBottom: 15,
  },
  back: {//geri tuşu
    color: "#93C5FD",
    fontSize: 16,
    marginBottom: 22,
  },
  title: {//dinleme çalışması yazısı
    color: "#FFFFFF",
    fontSize: 25,
    fontWeight: "800",
    marginVertical: 10,
    textAlign: "center",
  },
  description: {//dinleme çalışmasının altındaki yazı
    color: "#9CAFC7",
    fontSize: 14,
    lineHeight: 22,
    textAlign: "center",
  },
  card: {//2.ve 3.kutu tasarımları
    backgroundColor: "#12233B",
    padding: 19,
    borderRadius: 17,
    marginTop: 20,
  },
  progressCard: { //1.kutu tasarımı
    backgroundColor: "#12233B",
    padding: 14,
    borderRadius: 12,
    marginTop: 18,
  },
  progressText: { //egzersiz,soru yazıları ilk kutu içindeki
    color: "#BFDBFE",
    fontSize: 13,
    marginVertical: 3,
    fontWeight: "600",
  },
  label: {//dinleme metni
    color: "#60A5FA",
    fontSize: 11,
    fontWeight: "800",
    marginBottom: 12,
  },
  exerciseTitle: {//sses kaydı yazısı
    color: "#FFFFFF",
    fontSize: 19,
    fontWeight: "800",
  },
  level: {
    color: "#9CAFC7",
    marginTop: 7,
    fontSize: 12,
  },
  audioButton: {
    backgroundColor: "#2563EB",
    borderRadius: 13,
    padding: 18,
    alignItems: "center",
    marginTop: 20,
  },
  audioButtonText: {
    color: "#FFFFFF",
    fontWeight: "800",
    fontSize: 16,
  },
  hint: {//istersen kaydı tekrsr dinle yazısı
    color: "#9CAFC7",
    fontSize: 12,
    marginTop: 12,
    textAlign: "center",
  },
  question: {
    color: "#FFFFFF",
    fontSize: 17,
    fontWeight: "700",
    marginBottom: 15,
  },
  option: {
    backgroundColor: "#1A2D47",
    borderColor: "#304763",
    borderWidth: 1,
    borderRadius: 11,
    padding: 14,
    marginBottom: 10,
  },
  selected: {
    borderColor: "#60A5FA",
    backgroundColor: "#173B67",
  },
  correct: {
    borderColor: "#34D399",
    backgroundColor: "#123D35",
  },
  wrong: {
    borderColor: "#F87171",
    backgroundColor: "#49252D",
  },
  optionText: {
    color: "#E0EAF6",
    fontSize: 14,
  },
  feedback: {
    padding: 13,
    backgroundColor: "#1A2D47",
    borderRadius: 11,
    marginTop: 10,
  },
  feedbackTitle: {
    color: "#FFFFFF",
    fontWeight: "800",
    marginBottom: 6,
  },
  button: {//yeniden başla butonu
    backgroundColor: "#2563EB",
    borderRadius: 11,
    padding: 15,
    alignItems: "center",
    marginTop: 16,
  },
  secondaryButton: {//geri dön butonu
    backgroundColor: "#304763",
    borderRadius: 11,
    padding: 15,
    alignItems: "center",
    marginTop: 12,
    width: "100%",
  },
  disabled: {
    opacity: 0.4,
  },
  buttonText: {
    color: "#FFFFFF",
    fontWeight: "800",
  },
  resultCard: {
    width: "100%",
    backgroundColor: "#12233B",
    borderRadius: 16,
    padding: 20,
    marginTop: 20,
    alignItems: "center",
    gap: 8,
  },
  resultScore: {
    color: "#34D399",
    fontSize: 38,
    fontWeight: "900",
  },
  resultText: {
    color: "#DCE8F7",
    fontSize: 14,
  },
  errorText: {
    color: "#FCA5A5",
    marginTop: 12,
  },
});

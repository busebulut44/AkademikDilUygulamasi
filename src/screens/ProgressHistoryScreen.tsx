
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

import type { ExamId, Language } from "../types";
import { learningService } from "../services";

type Props = {
  userId: string;
  examId: ExamId;
  language: Language;
  onBack: () => void;
};

type HistoryItem = {
  id?: string;
  sessionId?: string;
  examId?: ExamId;
  module?: string;
  activityTitle?: string;
  totalQuestions?: number;
  correctAnswers?: number;
  wrongAnswers?: number;
  score?: number;
  createdAt?: any;
};

type HistoryQuestion = {
  id?: string;
  question?: string;
  options?: string[];
  correctAnswer?: number;
  selectedAnswer?: number;
  isCorrect?: boolean;
  explanation?: string;
  order?: number;
};

export default function ProgressHistoryScreen({
  userId,
  examId,
  language,
  onBack,
}: Props) {
  const tr = language === "tr";

  const [history, setHistory] = useState<HistoryItem[]>([]);
  const [questions, setQuestions] = useState<HistoryQuestion[]>([]);
  const [selectedSession, setSelectedSession] = useState<HistoryItem | null>(
    null
  );
  const [loading, setLoading] = useState(true);
  const [detailLoading, setDetailLoading] = useState(false);

  const t = (english: string, turkish: string) =>
    tr ? turkish : english;

  useEffect(() => {
    let cancelled = false;

    const loadHistory = async () => {
      setLoading(true);

      try {
        const result = await learningService.getActivityHistory(
          userId,
          examId
        );

        if (!cancelled) {
          setHistory(Array.isArray(result) ? result : []);
        }
      } catch (error: any) {
        console.error("Progress history loading error:", error);

        if (!cancelled) {
          Alert.alert(
            t("Loading Error", "Yükleme Hatası"),
            error?.message ||
              t(
                "Your progress history could not be loaded.",
                "İlerleme geçmişin yüklenemedi."
              )
          );
        }
      } finally {
        if (!cancelled) {
          setLoading(false);
        }
      }
    };

    if (userId) {
      loadHistory();
    } else {
      setHistory([]);
      setLoading(false);
    }

    return () => {
      cancelled = true;
    };
  }, [userId, examId]);

  const openSession = async (session: HistoryItem) => {
    const sessionId = session.id || session.sessionId;

    if (!sessionId) {
      Alert.alert(
        t("Session Error", "Test Hatası"),
        t(
          "The session ID could not be found.",
          "Test kaydının kimliği bulunamadı."
        )
      );
      return;
    }

    setSelectedSession(session);
    setQuestions([]);
    setDetailLoading(true);

    try {
      const result = await learningService.getPracticeSessionQuestions(
        userId,
        sessionId
      );

      setQuestions(Array.isArray(result) ? result : []);
    } catch (error: any) {
      console.error("Practice session detail error:", error);

      Alert.alert(
        t("Loading Error", "Yükleme Hatası"),
        error?.message ||
          t(
            "Test questions could not be loaded.",
            "Test soruları yüklenemedi."
          )
      );
    } finally {
      setDetailLoading(false);
    }
  };

  const confirmDeleteSession = (session: HistoryItem) => {
    const sessionId = session.id || session.sessionId;

    if (!sessionId) {
      Alert.alert(
        t("Session Error", "Test Hatası"),
        t(
          "The session ID could not be found.",
          "Test kaydının kimliği bulunamadı."
        )
      );
      return;
    }

    Alert.alert(
      t("Delete activity?", "Çalışma silinsin mi?"),
      t(
        "This activity and its saved questions will be permanently deleted.",
        "Bu çalışma ve kayıtlı soruları kalıcı olarak silinecek."
      ),
      [
        {
          text: t("Cancel", "Vazgeç"),
          style: "cancel",
        },
        {
          text: t("Delete", "Sil"),
          style: "destructive",
          onPress: async () => {
            try {
              await learningService.deleteActivitySession(
                userId,
                sessionId
              );

              setHistory((current) =>
                current.filter(
                  (item) => (item.id || item.sessionId) !== sessionId
                )
              );
            } catch (error: any) {
              console.error("Activity deletion error:", error);

              Alert.alert(
                t("Delete Error", "Silme Hatası"),
                error?.message ||
                  t(
                    "The activity could not be deleted.",
                    "Çalışma silinemedi."
                  )
              );
            }
          },
        },
      ]
    );
  };

  const formatDate = (value: any) => {
    if (!value) return "-";

    let date: Date;

    if (typeof value?.toDate === "function") {
      date = value.toDate();
    } else if (typeof value?.seconds === "number") {
      date = new Date(value.seconds * 1000);
    } else {
      date = new Date(value);
    }

    if (Number.isNaN(date.getTime())) return "-";

    return date.toLocaleString(tr ? "tr-TR" : "en-US", {
      day: "2-digit",
      month: "short",
      year: "numeric",
      hour: "2-digit",
      minute: "2-digit",
    });
  };

  const moduleName = (module?: string) => {
    const names: Record<string, string> = {
      GRAMMAR: t("Grammar", "Dilbilgisi"),
      PRACTICE: t("Practice", "Alıştırma"),
      READING: t("Reading", "Okuma"),
      LISTENING: t("Listening", "Dinleme"),
      VOCABULARY: t("Vocabulary", "Kelime Bilgisi"),
      WRITING: t("Writing", "Yazma"),
    };

    return module ? names[module.toUpperCase()] || module : "-";
  };

  const renderHistoryList = () => (
    <>
      {loading ? (
        <View style={styles.center}>
          <ActivityIndicator size="large" color="#79A5FF" />
          <Text style={styles.mutedText}>
            {t("Loading history...", "Geçmiş yükleniyor...")}
          </Text>
        </View>
      ) : history.length === 0 ? (
        <View style={styles.emptyCard}>
          <Text style={styles.emptyTitle}>
            {t("No progress history yet", "Henüz ilerleme geçmişin yok")}
          </Text>
          <Text style={styles.mutedText}>
            {t(
              "Completed tests will appear here.",
              "Tamamladığın testler burada görünecek."
            )}
          </Text>
        </View>
      ) : (
        history.map((item, index) => (
          <View
            key={item.id || item.sessionId || `${item.module}-${index}`}
            style={styles.historyCard}
          >
            <View style={styles.cardTopRow}>
              <Pressable
                style={styles.historyMain}
                onPress={() => openSession(item)}
              >
                <View style={{ flex: 1 }}>
                  <Text style={styles.moduleText}>
                    {moduleName(item.module)}
                  </Text>
                  <Text style={styles.activityTitle}>
                    {item.activityTitle ||
                      t("Completed activity", "Tamamlanan çalışma")}
                  </Text>
                </View>

                <View style={styles.scoreBadge}>
                  <Text style={styles.scoreText}>
                    {Math.round(item.score ?? 0)}%
                  </Text>
                </View>
              </Pressable>

              <Pressable
                style={styles.deleteButton}
                onPress={() => confirmDeleteSession(item)}
              >
                <Text style={styles.deleteButtonText}>
                  {t("Delete", "Sil")}
                </Text>
              </Pressable>
            </View>

            <Pressable onPress={() => openSession(item)}>
              <View style={styles.statsRow}>
                <Text style={styles.statText}>
                  {t("Questions", "Soru")}: {item.totalQuestions ?? 0}
                </Text>
                <Text style={styles.correctText}>
                  {t("Correct", "Doğru")}: {item.correctAnswers ?? 0}
                </Text>
                <Text style={styles.wrongText}>
                  {t("Wrong", "Yanlış")}: {item.wrongAnswers ?? 0}
                </Text>
              </View>

              <Text style={styles.dateText}>
                {formatDate(item.createdAt)}
              </Text>

              <Text style={styles.openText}>
                {t("View questions", "Soruları incele")} ›
              </Text>
            </Pressable>
          </View>
        ))
      )}
    </>
  );

  const renderSessionDetail = () => (
    <>
      <Pressable
        style={styles.backToList}
        onPress={() => {
          setSelectedSession(null);
          setQuestions([]);
        }}
      >
        <Text style={styles.backToListText}>
          ‹ {t("Back to history", "Geçmişe dön")}
        </Text>
      </Pressable>

      <View style={styles.detailSummary}>
        <Text style={styles.detailTitle}>
          {selectedSession?.activityTitle ||
            t("Test Details", "Test Detayları")}
        </Text>

        <Text style={styles.detailScore}>
          {Math.round(selectedSession?.score ?? 0)}%
        </Text>

        <Text style={styles.mutedText}>
          {t("Correct", "Doğru")}: {selectedSession?.correctAnswers ?? 0}
          {"   "}
          {t("Wrong", "Yanlış")}: {selectedSession?.wrongAnswers ?? 0}
        </Text>
      </View>

      {detailLoading ? (
        <View style={styles.center}>
          <ActivityIndicator size="large" color="#79A5FF" />
          <Text style={styles.mutedText}>
            {t("Loading questions...", "Sorular yükleniyor...")}
          </Text>
        </View>
      ) : questions.length === 0 ? (
        <View style={styles.emptyCard}>
          <Text style={styles.mutedText}>
            {t(
              "No saved questions were found for this activity.",
              "Bu çalışma için kayıtlı soru bulunamadı."
            )}
          </Text>
        </View>
      ) : (
        questions.map((item, index) => {
          const options = Array.isArray(item.options) ? item.options : [];

          return (
            <View
              key={item.id || index}
              style={styles.questionCard}
            >
              <Text style={styles.questionNumber}>
                {t("Question", "Soru")} {index + 1}
              </Text>

              <Text style={styles.questionText}>
                {item.question || "-"}
              </Text>

              {options.map((option, optionIndex) => {
                const isCorrect = optionIndex === item.correctAnswer;
                const isSelected = optionIndex === item.selectedAnswer;

                return (
                  <View
                    key={optionIndex}
                    style={[
                      styles.option,
                      isCorrect && styles.correctOption,
                      isSelected && !isCorrect && styles.wrongOption,
                    ]}
                  >
                    <Text style={styles.optionText}>
                      {String.fromCharCode(65 + optionIndex)}. {option}
                    </Text>

                    {isCorrect && (
                      <Text style={styles.optionStatus}>
                        {t("Correct answer", "Doğru cevap")}
                      </Text>
                    )}

                    {isSelected && !isCorrect && (
                      <Text style={styles.optionStatus}>
                        {t("Your answer", "Senin cevabın")}
                      </Text>
                    )}
                  </View>
                );
              })}

              <Text
                style={[
                  styles.answerResult,
                  item.isCorrect ? styles.correctText : styles.wrongText,
                ]}
              >
                {item.isCorrect
                  ? t("You answered correctly", "Doğru cevapladın")
                  : t("Your answer was incorrect", "Yanlış cevapladın")}
              </Text>

              {!!item.explanation && (
                <View style={styles.explanationBox}>
                  <Text style={styles.explanationTitle}>
                    {t("Explanation", "Açıklama")}
                  </Text>
                  <Text style={styles.explanationText}>
                    {item.explanation}
                  </Text>
                </View>
              )}
            </View>
          );
        })
      )}
    </>
  );

  return (
    <View style={styles.container}>
      <ScrollView
        contentContainerStyle={styles.content}
        showsVerticalScrollIndicator={false}
      >
        <View style={styles.header}>
          <Pressable onPress={onBack} style={styles.headerBack}>
            <Text style={styles.headerBackText}>‹</Text>
          </Pressable>

          <View style={{ flex: 1 }}>
            <Text style={styles.title}>
              {t("My Progress History", "İlerleme Geçmişim")}
            </Text>
            <Text style={styles.subtitle}>
              {t(
                "Review your completed learning activities.",
                "Tamamladığın çalışmaları ve testleri incele."
              )}
            </Text>
          </View>
        </View>

        {selectedSession ? renderSessionDetail() : renderHistoryList()}
      </ScrollView>
    </View>
  );
}

const styles = StyleSheet.create({
  container: {
    flex: 1,
    backgroundColor: "#101D3A",
  },
  content: {
    padding: 20,
    paddingBottom: 40,
  },
  header: {
    flexDirection: "row",
    alignItems: "center",
    marginBottom: 24,
  },
  headerBack: {//geri tuşu
    width: 42,
    height: 42,
    borderRadius: 13,
    backgroundColor: "#1B2B50",
    alignItems: "center",
    justifyContent: "center",
    marginRight: 12,
  },
  headerBackText: {//geri oku
    color: "#FFFFFF",
    fontSize: 30,
    lineHeight: 34,
  },
  title: {//ilerleme geçmişim yazısı
    color: "#FFFFFF",
    fontSize: 21,
    fontWeight: "bold",
  },
  subtitle: {//tamamladığın çalışmaları ve testleri incele yazısı
    color: "#AAB8D2",
    fontSize: 12,
    marginTop: 5,
  },
  center: {
    alignItems: "center",
    justifyContent: "center",
    padding: 35,
  },
  mutedText: {
    color: "#AAB8D2",
    fontSize: 13,
    marginTop: 8,
    lineHeight: 20,
  },
  //henüz gösterilecek ilerleme kaydı 
  // olmadığında çıkan boş durum kartının tasarımı
  emptyCard: {
    backgroundColor: "#1B2B50",
    borderRadius: 16,
    padding: 22,
    alignItems: "center",
    marginTop: 10,
  },
  emptyTitle: {
    color: "#FFFFFF",
    fontSize: 16,
    fontWeight: "bold",
    textAlign: "center",
  },
  historyCard: {//kartın tasarımı
    backgroundColor: "#1B2B50",
    borderRadius: 16,
    padding: 17,
    marginBottom: 13,
    borderWidth: 1,
    borderColor: "#30446D",
  },
  cardTopRow: {//Kartın üst satırındaki öğeleri yan yana dizer
    flexDirection: "row",
    alignItems: "center",
  },
  historyMain: {//Geçmiş kartının ana içerik alanını düzenler.
    flex: 1,
    flexDirection: "row",
    alignItems: "center",
  },
  deleteButton: {
    backgroundColor: "#482B3B",
    borderRadius: 9,
    paddingHorizontal: 12,
    paddingVertical: 8,
    marginLeft: 10,
    borderWidth: 1,
    borderColor: "#754052",
  },
  deleteButtonText: {
    color: "#FF9AA5",
    fontSize: 12,
    fontWeight: "bold",
  },
  moduleText: {//kartın en üstündeki alıştırma yazısı
    color: "#79A5FF",
    fontSize: 11,
    fontWeight: "bold",
    textTransform: "uppercase",
    marginBottom: 5,
  },
  activityTitle: {//reading translation-b1 yazısı
    color: "#FFFFFF",
    fontSize: 15,
    fontWeight: "bold",
  },
  scoreBadge: {//yüzde skoru tasarımı
    backgroundColor: "#263B68",
    borderRadius: 12,
    paddingHorizontal: 12,
    paddingVertical: 8,
    marginLeft: 10,
  },
  scoreText: {//yüzde skoru yazısı
    color: "#FFFFFF",
    fontSize: 16,
    fontWeight: "bold",
  },
  statsRow: {//İstatistiklerin yerleşimi
    flexDirection: "row",
    flexWrap: "wrap",
    gap: 13,
    marginTop: 15,
  },
  statText: {//İstatistik yazıları
    color: "#C4CEE2",
    fontSize: 12,
  },
  correctText: {
    color: "#70D6A0",
    fontSize: 12,
    fontWeight: "600",
  },
  wrongText: {
    color: "#FF8C8C",
    fontSize: 12,
    fontWeight: "600",
  },
  dateText: {
    color: "#8292B3",
    fontSize: 11,
    marginTop: 13,
  },
  openText: {//soruları incele yazısı
    color: "#79A5FF",
    fontSize: 13,
    fontWeight: "bold",
    marginTop: 13,
    textAlign: "right",
  },
  backToList: {
    alignSelf: "flex-start",
    paddingVertical: 10,
    marginBottom: 12,
  },
  backToListText: {
    color: "#79A5FF",
    fontSize: 14,
    fontWeight: "600",
  },
  detailSummary: {//detaya girince en üstteki kutucuk
    backgroundColor: "#1B2B50",
    borderRadius: 16,
    padding: 18,
    marginBottom: 18,
    alignItems: "center",
  },
  detailTitle: {
    color: "#FFFFFF",
    fontSize: 17,
    fontWeight: "bold",
    textAlign: "center",
  },
  detailScore: {
    color: "#79A5FF",
    fontSize: 32,
    fontWeight: "bold",
    marginVertical: 8,
  },
  questionCard: {//soru kartı
    backgroundColor: "#1B2B50",
    borderRadius: 16,
    padding: 16,
    marginBottom: 15,
    borderWidth: 1,
    borderColor: "#30446D",
  },
  questionNumber: {
    color: "#79A5FF",
    fontSize: 12,
    fontWeight: "bold",
    marginBottom: 10,
  },
  questionText: {
    color: "#FFFFFF",
    fontSize: 15,
    lineHeight: 23,
    fontWeight: "600",
    marginBottom: 14,
  },
  option: {
    backgroundColor: "#142342",
    borderRadius: 10,
    padding: 12,
    marginBottom: 8,
    borderWidth: 1,
    borderColor: "#30446D",
  },
  correctOption: {
    borderColor: "#47B881",
    backgroundColor: "#183B3A",
  },
  wrongOption: {
    borderColor: "#D96B75",
    backgroundColor: "#402B3B",
  },
  optionText: {
    color: "#E7ECF6",
    fontSize: 13,
    lineHeight: 19,
  },
  optionStatus: {
    color: "#FFFFFF",
    fontSize: 10,
    fontWeight: "bold",
    marginTop: 5,
  },
  answerResult: {
    fontSize: 12,
    fontWeight: "bold",
    marginTop: 8,
  },
  explanationBox: {//açıklama kutu tasarımı
    backgroundColor: "#142342",
    borderRadius: 10,
    padding: 12,
    marginTop: 13,
  },
  explanationTitle: {
    color: "#79A5FF",
    fontSize: 12,
    fontWeight: "bold",
    marginBottom: 6,
  },
  explanationText: {
    color: "#C4CEE2",
    fontSize: 12,
    lineHeight: 19,
  },
});

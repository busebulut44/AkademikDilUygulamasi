
import React, { useEffect, useMemo, useState } from "react";
import {
  View,
  Text,
  TextInput,
  Pressable,
  ScrollView,
  StyleSheet,
  ActivityIndicator,
  Alert,
} from "react-native";

import type { ExamId, Language, WritingTask } from "../types";
import { learningService } from "../services";
import { aiService, type WritingEvaluation } from "../services/aiService";

type Props = {
  userId: string;
  examId: ExamId;
  language: Language;
  onBack: () => void;
};

type WritingHistoryItem = {
  id: string;
  taskId: string;
  taskTitle: string;
  answer: string;
  feedback?: string;
  score?: number | null;
  status?: string;
  createdAt?: unknown;
};

function getDateLabel(value: unknown): string {
  if (!value) return "";

  try {
    let date: Date;

    if (
      typeof value === "object" &&
      value !== null &&
      "toDate" in value &&
      typeof (value as { toDate?: unknown }).toDate === "function"
    ) {
      date = (value as { toDate: () => Date }).toDate();
    } else if (
      typeof value === "object" &&
      value !== null &&
      "seconds" in value
    ) {
      date = new Date(
        Number((value as { seconds: number }).seconds) * 1000
      );
    } else {
      date = new Date(value as string | number);
    }

    if (Number.isNaN(date.getTime())) return "";

    return date.toLocaleString("tr-TR");
  } catch {
    return "";
  }
}

export default function WritingScreen({
  userId,
  examId,
  language,
  onBack,
}: Props) {
  const tr = language === "tr";

  const [tasks, setTasks] = useState<WritingTask[]>([]);
  const [index, setIndex] = useState(0);
  const [drafts, setDrafts] = useState<Record<string, string>>({});
  const [history, setHistory] = useState<WritingHistoryItem[]>([]);
  const [evaluation, setEvaluation] =
    useState<WritingEvaluation | null>(null);

  const [loading, setLoading] = useState(true);
  const [historyLoading, setHistoryLoading] = useState(false);
  const [saving, setSaving] = useState(false);

  useEffect(() => {
    let active = true;

    async function loadTasks() {
      setLoading(true);

      try {
        const data = await learningService.getWriting(examId);

        if (active) {
          setTasks(data);
          setIndex(0);
          setDrafts({});
          setEvaluation(null);
        }
      } catch (error) {
        console.error("Writing tasks loading error:", error);

        if (active) {
          Alert.alert(
            tr ? "Hata" : "Error",
            tr
              ? "Yazma görevleri yüklenemedi."
              : "Could not load writing tasks."
          );
        }
      } finally {
        if (active) setLoading(false);
      }
    }

    loadTasks();

    return () => {
      active = false;
    };
  }, [examId, tr]);

  const loadHistory = async () => {
    setHistoryLoading(true);

    try {
      const data = await learningService.getWritingSubmissions(
        userId,
        examId
      );

      setHistory(data as WritingHistoryItem[]);
    } catch (error) {
      console.error("Writing history loading error:", error);

      Alert.alert(
        tr ? "Geçmiş yüklenemedi" : "History could not be loaded",
        tr
          ? "Önceki cevaplar Firebase üzerinden alınamadı."
          : "Previous submissions could not be loaded from Firebase."
      );
    } finally {
      setHistoryLoading(false);
    }
  };

  useEffect(() => {
    loadHistory();
  }, [userId, examId]);

  const task = tasks[index];

  const taskKey = task
    ? String((task as WritingTask & { id?: string }).id ?? index)
    : "";

  const answer = taskKey ? drafts[taskKey] ?? "" : "";

  const wordCount = useMemo(() => {
    const trimmed = answer.trim();
    return trimmed ? trimmed.split(/\s+/).length : 0;
  }, [answer]);

  const taskHistory = useMemo(() => {
    if (!task) return [];

    return history.filter((item) => item.taskId === taskKey);
  }, [history, task, taskKey]);

  function updateAnswer(value: string) {
    setDrafts((previous) => ({
      ...previous,
      [taskKey]: value,
    }));

    setEvaluation(null);
  }

  function getTaskInstructions(): string {
    return (task?.instructions ?? []).join("\n");
  }

  async function evaluateAndSave() {
    if (!task || !answer.trim()) {
      Alert.alert(
        tr ? "Cevap gerekli" : "Answer required",
        tr
          ? "Değerlendirme için önce cevabını yazmalısın."
          : "Please write your answer before requesting an evaluation."
      );
      return;
    }

    if (answer.trim().length < 10) {
      Alert.alert(
        tr ? "Cevap çok kısa" : "Answer too short",
        tr
          ? "Değerlendirme için en az 10 karakter yazmalısın."
          : "Your answer must contain at least 10 characters."
      );
      return;
    }

    setSaving(true);
    setEvaluation(null);

    let result: WritingEvaluation | null = null;
    let evaluationError: unknown = null;

    try {
      result = await aiService.generateWritingEvaluation({
        exam: examId,
        level: task.level?.trim() || "UNKNOWN",
        taskTitle: task.title,
        taskPrompt: task.description,
        instructions: getTaskInstructions(),
        answer: answer.trim(),
        language,
      });
    } catch (error) {
      evaluationError = error;
      console.error("Writing AI evaluation error:", error);
    }

    try {
      await learningService.saveWritingSubmission(userId, {
        examId,
        taskId: taskKey,
        taskTitle: task.title,
        answer: answer.trim(),
        feedback: result ? JSON.stringify(result) : undefined,
        score: result ? result.score : undefined,
        status: result ? "EVALUATED" : "SUBMITTED",
      });

      await loadHistory();

      if (result) {
        setEvaluation(result);

        Alert.alert(
          tr ? "Değerlendirme tamamlandı" : "Evaluation completed",
          tr
            ? "Cevabın Firebase'e kaydedildi ve Gemini tarafından değerlendirildi."
            : "Your answer was saved to Firebase and evaluated by Gemini."
        );
      } else {
        Alert.alert(
          tr ? "Cevap kaydedildi" : "Answer saved",
          tr
            ? "Cevabın Firebase'e kaydedildi ancak Gemini değerlendirmesi tamamlanamadı. Daha sonra tekrar deneyebilirsin."
            : "Your answer was saved to Firebase, but Gemini evaluation failed. You can try again later."
        );

        if (evaluationError) {
          console.error(
            "Evaluation failed; submission saved:",
            evaluationError
          );
        }
      }
    } catch (error) {
      console.error("Writing submission save error:", error);

      Alert.alert(
        tr ? "Kayıt hatası" : "Save error",
        tr
          ? "Cevabın Firebase'e kaydedilemedi. İnternet bağlantını kontrol edip tekrar dene."
          : "Your answer could not be saved to Firebase. Check your connection and try again."
      );
    } finally {
      setSaving(false);
    }
  }

  function nextTask() {
    if (index < tasks.length - 1) {
      setIndex((previous) => previous + 1);
      setEvaluation(null);
    } else {
      Alert.alert(
        tr ? "Tamamlandı" : "Completed",
        tr
          ? "Görevlerin sonuna geldin. Cevapların kayıtlı taslaklarında duruyor."
          : "You reached the end of the tasks. Your answers remain in their saved drafts."
      );
    }
  }

  function previousTask() {
    if (index > 0) {
      setIndex((previous) => previous - 1);
      setEvaluation(null);
    }
  }

  function showHistoryItem(item: WritingHistoryItem) {
    let parsedFeedback: WritingEvaluation | null = null;

    if (item.feedback) {
      try {
        parsedFeedback = JSON.parse(item.feedback);
      } catch {
        parsedFeedback = null;
      }
    }

    Alert.alert(
      item.taskTitle,
      [
        `${tr ? "Tarih" : "Date"}: ${getDateLabel(item.createdAt)}`,
        `${tr ? "Durum" : "Status"}: ${
          item.status === "EVALUATED"
            ? tr
              ? "Değerlendirildi"
              : "Evaluated"
            : tr
              ? "Gönderildi"
              : "Submitted"
        }`,
        item.score != null
          ? `${tr ? "Puan" : "Score"}: ${item.score}`
          : "",
        "",
        item.answer,
        "",
        parsedFeedback?.overallFeedback ?? "",
      ]
        .filter(Boolean)
        .join("\n")
    );
  }

  if (loading) {
    return (
      <View style={styles.center}>
        <ActivityIndicator color="#60A5FA" size="large" />
        <Text style={styles.description}>
          {tr ? "Görevler yükleniyor..." : "Loading tasks..."}
        </Text>
      </View>
    );
  }

  if (!task) {
    return (
      <View style={styles.center}>
        <Text style={styles.icon}>✍️</Text>

        <Text style={styles.title}>
          {tr ? "Henüz yazma görevi yok" : "No writing tasks yet"}
        </Text>

        <Text style={styles.description}>
          {tr
            ? "Yönetici yazma görevlerini yüklediğinde burada görünecek."
            : "Writing tasks will appear here when uploaded by the administrator."}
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
      keyboardShouldPersistTaps="handled"
    >
      <Pressable onPress={onBack}>
        <Text style={styles.back}>‹ {tr ? "Geri" : "Back"}</Text>
      </Pressable>

      <Text style={styles.eyebrow}>WRITING AREA</Text>

      <Text style={styles.title}>
        {tr ? "Yazma Çalışması" : "Writing Practice"}
      </Text>

      <Text style={styles.description}>
        {tr
          ? "Görevi oku, düşüncelerini İngilizce olarak yaz. Cevabın kaydedilir ve Gemini tarafından değerlendirilir."
          : "Read the task and express your ideas in English. Your answer is saved and evaluated by Gemini."}
      </Text>

      <View style={styles.card}>
        <Text style={styles.label}>
          {tr ? "GÖREV" : "WRITING TASK"} · {index + 1}/{tasks.length}
        </Text>

        <Text style={styles.taskTitle}>{task.title}</Text>

        <Text style={styles.level}>
          {tr ? "Seviye:" : "Level:"} {task.level}
        </Text>

        <Text style={styles.taskDescription}>
          {task.description}
        </Text>

        {(task.instructions ?? []).map((instruction, i) => (
          <View key={i} style={styles.instructionRow}>
            <Text style={styles.bullet}>•</Text>
            <Text style={styles.instruction}>{instruction}</Text>
          </View>
        ))}
      </View>

      <View style={styles.card}>
        <Text style={styles.label}>
          {tr ? "CEVABIN" : "YOUR RESPONSE"}
        </Text>

        <TextInput
          style={styles.input}
          multiline
          textAlignVertical="top"
          value={answer}
          onChangeText={updateAnswer}
          placeholder={
            tr
              ? "İngilizce cevabını buraya yaz..."
              : "Write your answer here..."
          }
          placeholderTextColor="#7186A3"
          editable={!saving}
        />

        <Text style={styles.wordCount}>
          {wordCount} {tr ? "kelime" : "words"}
        </Text>

        <Pressable
          style={[
            styles.button,
            (!answer.trim() || saving) && styles.disabled,
          ]}
          disabled={!answer.trim() || saving}
          onPress={evaluateAndSave}
        >
          {saving ? (
            <ActivityIndicator color="#FFFFFF" />
          ) : (
            <Text style={styles.buttonText}>
              {tr
                ? "Gemini ile Değerlendir ve Kaydet"
                : "Evaluate with Gemini and Save"}
            </Text>
          )}
        </Pressable>

        <Text style={styles.saveInfo}>
          {tr
            ? "Cevabın görev değiştirsen de taslak olarak korunur. Değerlendirme isteğinde Firebase'e kaydedilir."
            : "Your draft is preserved when switching tasks. It is saved to Firebase when you request an evaluation."}
        </Text>
      </View>

      {evaluation && (
        <View style={styles.card}>
          <Text style={styles.label}>
            {tr ? "GEMINI DEĞERLENDİRMESİ" : "GEMINI EVALUATION"}
          </Text>

          <Text style={styles.score}>
            {evaluation.score}/100
          </Text>

          <Text style={styles.taskDescription}>
            {evaluation.overallFeedback}
          </Text>

          <Text style={styles.sectionTitle}>
            {tr ? "Değerlendirme kriterleri" : "Evaluation criteria"}
          </Text>

          {Object.entries(evaluation.criteria).map(([key, item]) => {
            const labels: Record<string, string> = {
              grammar: tr ? "Dil bilgisi" : "Grammar",
              vocabulary: tr ? "Kelime kullanımı" : "Vocabulary",
              sentenceStructure: tr
                ? "Cümle yapısı"
                : "Sentence structure",
              taskAchievement: tr
                ? "Görevi karşılama"
                : "Task achievement",
              coherence: tr
                ? "Tutarlılık ve bütünlük"
                : "Coherence",
            };

            return (
              <View key={key} style={styles.feedbackItem}>
                <View style={styles.feedbackHeader}>
                  <Text style={styles.feedbackTitle}>
                    {labels[key] ?? key}
                  </Text>
                  <Text style={styles.feedbackScore}>
                    {item.score}/100
                  </Text>
                </View>

                <Text style={styles.feedbackText}>
                  {item.feedback}
                </Text>
              </View>
            );
          })}

          {!!evaluation.strengths?.length && (
            <>
              <Text style={styles.sectionTitle}>
                {tr ? "Güçlü yönlerin" : "Your strengths"}
              </Text>

              {evaluation.strengths.map((item, i) => (
                <Text key={i} style={styles.feedbackText}>
                  • {item}
                </Text>
              ))}
            </>
          )}

          {!!evaluation.improvements?.length && (
            <>
              <Text style={styles.sectionTitle}>
                {tr ? "Geliştirilmesi gerekenler" : "Areas to improve"}
              </Text>

              {evaluation.improvements.map((item, i) => (
                <Text key={i} style={styles.feedbackText}>
                  • {item}
                </Text>
              ))}
            </>
          )}

          {!!evaluation.grammarErrors?.length && (
            <>
              <Text style={styles.sectionTitle}>
                {tr ? "Dil bilgisi hataları" : "Grammar corrections"}
              </Text>

              {evaluation.grammarErrors.map((item, i) => (
                <View key={i} style={styles.feedbackItem}>
                  <Text style={styles.errorText}>
                    {item.original}
                  </Text>
                  <Text style={styles.correctText}>
                    {item.correction}
                  </Text>
                  <Text style={styles.feedbackText}>
                    {item.explanation}
                  </Text>
                </View>
              ))}
            </>
          )}

          {!!evaluation.vocabularySuggestions?.length && (
            <>
              <Text style={styles.sectionTitle}>
                {tr ? "Kelime önerileri" : "Vocabulary suggestions"}
              </Text>

              {evaluation.vocabularySuggestions.map((item, i) => (
                <View key={i} style={styles.feedbackItem}>
                  <Text style={styles.errorText}>
                    {item.original}
                  </Text>
                  <Text style={styles.correctText}>
                    {item.suggestion}
                  </Text>
                  <Text style={styles.feedbackText}>
                    {item.explanation}
                  </Text>
                </View>
              ))}
            </>
          )}

          {!!evaluation.correctedSentences?.length && (
            <>
              <Text style={styles.sectionTitle}>
                {tr ? "Düzeltilmiş cümleler" : "Corrected sentences"}
              </Text>

              {evaluation.correctedSentences.map((item, i) => (
                <View key={i} style={styles.feedbackItem}>
                  <Text style={styles.errorText}>
                    {item.original}
                  </Text>
                  <Text style={styles.correctText}>
                    {item.corrected}
                  </Text>
                  <Text style={styles.feedbackText}>
                    {item.explanation}
                  </Text>
                </View>
              ))}
            </>
          )}
        </View>
      )}

      <View style={styles.card}>
        <View style={styles.historyHeader}>
          <Text style={styles.label}>
            {tr ? "ÖNCEKİ CEVAPLARIN" : "PREVIOUS SUBMISSIONS"}
          </Text>

          <Pressable onPress={loadHistory} disabled={historyLoading}>
            <Text style={styles.refreshText}>
              {tr ? "Yenile" : "Refresh"}
            </Text>
          </Pressable>
        </View>

        {historyLoading ? (
          <ActivityIndicator color="#60A5FA" />
        ) : taskHistory.length === 0 ? (
          <Text style={styles.historyEmpty}>
            {tr
              ? "Bu görev için henüz kayıtlı cevabın yok."
              : "You have no saved answers for this task yet."}
          </Text>
        ) : (
          taskHistory.map((item) => (
            <Pressable
              key={item.id}
              style={styles.historyItem}
              onPress={() => showHistoryItem(item)}
            >
              <View style={styles.historyHeader}>
                <Text style={styles.historyTitle}>
                  {item.status === "EVALUATED"
                    ? tr
                      ? "Değerlendirildi"
                      : "Evaluated"
                    : tr
                      ? "Gönderildi"
                      : "Submitted"}
                </Text>

                {item.score != null && (
                  <Text style={styles.historyScore}>
                    {item.score}/100
                  </Text>
                )}
              </View>

              <Text style={styles.historyDate}>
                {getDateLabel(item.createdAt)}
              </Text>

              <Text style={styles.historyAnswer} numberOfLines={3}>
                {item.answer}
              </Text>

              <Text style={styles.historyOpen}>
                {tr ? "Cevabı görüntüle ›" : "View answer ›"}
              </Text>
            </Pressable>
          ))
        )}
      </View>

      <View style={styles.navigationRow}>
        <Pressable
          style={[
            styles.secondaryButton,
            index === 0 && styles.disabled,
          ]}
          onPress={previousTask}
          disabled={index === 0}
        >
          <Text style={styles.secondaryText}>
            {tr ? "Önceki Görev" : "Previous Task"}
          </Text>
        </Pressable>

        <Pressable
          style={styles.secondaryButton}
          onPress={nextTask}
        >
          <Text style={styles.secondaryText}>
            {tr ? "Sonraki Görev" : "Next Task"}
          </Text>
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
  },
  description: {
    color: "#9CAFC7",
    fontSize: 14,
    lineHeight: 22,
    marginBottom: 10,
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
  taskTitle: {
    color: "#FFFFFF",
    fontSize: 20,
    fontWeight: "800",
  },
  level: {
    color: "#9CAFC7",
    fontSize: 12,
    marginTop: 7,
  },
  taskDescription: {
    color: "#E0EAF6",
    fontSize: 15,
    lineHeight: 24,
    marginTop: 16,
  },
  instructionRow: {
    flexDirection: "row",
    marginTop: 10,
  },
  bullet: {
    color: "#60A5FA",
    marginRight: 9,
    fontSize: 18,
  },
  instruction: {
    color: "#C7D7EA",
    flex: 1,
    lineHeight: 22,
    fontSize: 14,
  },
  input: {
    minHeight: 220,
    backgroundColor: "#0B1A2E",
    borderWidth: 1,
    borderColor: "#304763",
    borderRadius: 12,
    padding: 14,
    color: "#FFFFFF",
    fontSize: 15,
    lineHeight: 23,
  },
  wordCount: {
    color: "#8EA5C1",
    textAlign: "right",
    fontSize: 12,
    marginTop: 10,
  },
  button: {
    backgroundColor: "#2563EB",
    borderRadius: 11,
    padding: 15,
    alignItems: "center",
    justifyContent: "center",
    marginTop: 16,
    minHeight: 48,
  },
  disabled: {
    opacity: 0.4,
  },
  buttonText: {
    color: "#FFFFFF",
    fontWeight: "800",
    textAlign: "center",
  },
  saveInfo: {
    color: "#8EA5C1",
    fontSize: 12,
    lineHeight: 19,
    marginTop: 12,
  },
  score: {
    color: "#60A5FA",
    fontSize: 34,
    fontWeight: "900",
    marginBottom: 8,
  },
  sectionTitle: {
    color: "#93C5FD",
    fontSize: 14,
    fontWeight: "800",
    marginTop: 20,
    marginBottom: 10,
  },
  feedbackItem: {
    backgroundColor: "#0B1A2E",
    borderRadius: 10,
    padding: 12,
    marginTop: 9,
  },
  feedbackHeader: {
    flexDirection: "row",
    justifyContent: "space-between",
    alignItems: "center",
  },
  feedbackTitle: {
    color: "#FFFFFF",
    fontWeight: "700",
    flex: 1,
  },
  feedbackScore: {
    color: "#60A5FA",
    fontWeight: "800",
  },
  feedbackText: {
    color: "#C7D7EA",
    fontSize: 13,
    lineHeight: 20,
    marginTop: 7,
  },
  errorText: {
    color: "#FCA5A5",
    fontSize: 13,
    lineHeight: 20,
  },
  correctText: {
    color: "#86EFAC",
    fontSize: 13,
    lineHeight: 20,
    marginTop: 5,
  },
  historyHeader: {
    flexDirection: "row",
    justifyContent: "space-between",
    alignItems: "center",
  },
  refreshText: {
    color: "#93C5FD",
    fontSize: 12,
    fontWeight: "700",
  },
  historyEmpty: {
    color: "#8EA5C1",
    fontSize: 13,
    lineHeight: 20,
  },
  historyItem: {
    backgroundColor: "#0B1A2E",
    borderRadius: 10,
    padding: 13,
    marginTop: 10,
  },
  historyTitle: {
    color: "#FFFFFF",
    fontSize: 13,
    fontWeight: "800",
  },
  historyScore: {
    color: "#86EFAC",
    fontWeight: "800",
  },
  historyDate: {
    color: "#7186A3",
    fontSize: 11,
    marginTop: 6,
  },
  historyAnswer: {
    color: "#C7D7EA",
    fontSize: 13,
    lineHeight: 19,
    marginTop: 9,
  },
  historyOpen: {
    color: "#60A5FA",
    fontSize: 12,
    fontWeight: "700",
    marginTop: 9,
  },
  navigationRow: {
    flexDirection: "row",
    gap: 10,
    marginTop: 18,
  },
  secondaryButton: {
    flex: 1,
    borderWidth: 1,
    borderColor: "#3B82F6",
    borderRadius: 11,
    padding: 15,
    alignItems: "center",
    justifyContent: "center",
  },
  secondaryText: {
    color: "#93C5FD",
    fontWeight: "800",
    textAlign: "center",
  },
});

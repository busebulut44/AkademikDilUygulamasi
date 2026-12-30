import React, { useCallback, useEffect, useMemo, useRef, useState } from "react";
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
  examId?: ExamId;
  taskId: string;
  taskTitle: string;
  answer: string;
  feedback?: string;
  score?: number | null;
  status?: string;
  createdAt?: unknown;
};

type WritingTaskItem = WritingTask & {
  id?: string;
  level?: string;
  instructions?: string[];
};

type WritingDraftItem = {
  id: string;
  examId: ExamId;
  taskId: string;
  taskTitle: string;
  answer: string;
  level?: string;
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

function normalizeAnswer(value: string): string {
  return value
    .trim()
    .replace(/\s+/g, " ")
    .toLocaleLowerCase("en");
}

function parseEvaluation(
  feedback?: string
): WritingEvaluation | null {
  if (!feedback) return null;

  try {
    return JSON.parse(feedback) as WritingEvaluation;
  } catch {
    return null;
  }
}

export default function WritingScreen({
  userId,
  examId,
  language,
  onBack,
}: Props) {
  const tr = language === "tr";

  const [tasks, setTasks] = useState<WritingTaskItem[]>([]);
  const [index, setIndex] = useState(0);

  const [drafts, setDrafts] = useState<Record<string, string>>({});
  const [history, setHistory] = useState<WritingHistoryItem[]>([]);

  const [evaluation, setEvaluation] =
    useState<WritingEvaluation | null>(null);

  const [loading, setLoading] = useState(true);
  const [historyLoading, setHistoryLoading] = useState(false);
  const [saving, setSaving] = useState(false);

  const draftTimer = useRef<ReturnType<typeof setTimeout> | null>(null);

  const task = tasks[index] ?? null;

  const taskKey = task
    ? String(task.id || `writing-${index}`)
    : "";

  const answer = task ? drafts[taskKey] ?? "" : "";

  const wordCount = useMemo(() => {
    const trimmed = answer.trim();
    return trimmed ? trimmed.split(/\s+/).length : 0;
  }, [answer]);

  const taskHistory = useMemo(() => {
    if (!task) return [];

    return history.filter(
      (item) => item.taskId === taskKey
    );
  }, [history, taskKey, task]);

  const getTaskInstructions = useCallback((): string => {
    return (task?.instructions ?? []).join("\n");
  }, [task]);

  // --------------------------------------------------
  // FIREBASE HISTORY
  // --------------------------------------------------

  const loadHistory = useCallback(async () => {
    if (!userId) return;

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
  }, [userId, examId, tr]);

  // --------------------------------------------------
  // FIREBASE DRAFTS
  // --------------------------------------------------

  const saveDraft = useCallback(
    async (selectedTask: WritingTaskItem, value: string) => {
      if (!userId) {
        throw new Error("Kullanıcı girişi gerekli.");
      }

      const selectedTaskIndex = tasks.indexOf(selectedTask);
      const selectedTaskId = String(
        selectedTask.id ||
          (selectedTaskIndex >= 0
            ? `writing-${selectedTaskIndex}`
            : "")
      );

      if (!selectedTaskId) {
        throw new Error("Writing görev kimliği bulunamadı.");
      }

      const cleanAnswer = value;

      if (!cleanAnswer.trim()) {
        await learningService.deleteWritingDraft(
          userId,
          examId,
          selectedTaskId
        );

        return;
      }

      await learningService.saveWritingDraft(userId, {
        examId,
        taskId: selectedTaskId,
        taskTitle: selectedTask.title,
        answer: cleanAnswer,
        level: selectedTask.level || "UNKNOWN",
      });
    },
    [userId, examId, tasks]
  );

  const saveCurrentDraft = useCallback(async () => {
    if (!task) return;

    if (draftTimer.current) {
      clearTimeout(draftTimer.current);
      draftTimer.current = null;
    }

    try {
      await saveDraft(task, answer);
    } catch (error) {
      console.error("Writing draft saving error:", error);

      Alert.alert(
        tr ? "Taslak kaydedilemedi" : "Draft could not be saved",
        tr
          ? "Taslağın Firebase'e kaydedilemedi. İnternet bağlantını kontrol et."
          : "Your draft could not be saved to Firebase. Check your internet connection."
      );

      throw error;
    }
  }, [task, answer, saveDraft, tr]);

  // --------------------------------------------------
  // LOAD TASKS, DRAFTS AND HISTORY
  // --------------------------------------------------

  useEffect(() => {
    let active = true;

    async function loadScreenData() {
      setLoading(true);

      try {
        const [taskData, draftData, historyData] = await Promise.all([
          learningService.getWriting(examId),
          learningService.getWritingDrafts(userId, examId),
          learningService.getWritingSubmissions(userId, examId),
        ]);

        if (!active) return;

        const loadedTasks = taskData as WritingTaskItem[];
        const loadedDrafts = draftData as WritingDraftItem[];

        const draftMap: Record<string, string> = {};

        loadedDrafts.forEach((draft) => {
          draftMap[draft.taskId] = draft.answer;
        });

        setTasks(loadedTasks);
        setDrafts(draftMap);
        setHistory(historyData as WritingHistoryItem[]);

        // Her açılışta ilk Writing görevinden başla.
        setIndex(0);
        setEvaluation(null);
      } catch (error) {
        console.error("Writing screen loading error:", error);

        if (active) {
          Alert.alert(
            tr ? "Yükleme hatası" : "Loading error",
            tr
              ? "Writing görevleri, taslaklar veya geçmiş Firebase üzerinden yüklenemedi."
              : "Writing tasks, drafts or history could not be loaded from Firebase."
          );

          setTasks([]);
          setDrafts({});
          setHistory([]);
        }
      } finally {
        if (active) {
          setLoading(false);
        }
      }
    }

    loadScreenData();

    return () => {
      active = false;

      if (draftTimer.current) {
        clearTimeout(draftTimer.current);
        draftTimer.current = null;
      }
    };
  }, [userId, examId, tr]);

  // --------------------------------------------------
  // AUTOMATIC DRAFT SAVE
  // --------------------------------------------------

  useEffect(() => {
    if (!task || loading || !userId) return;

    if (draftTimer.current) {
      clearTimeout(draftTimer.current);
    }

    draftTimer.current = setTimeout(async () => {
      try {
        await saveDraft(task, answer);
      } catch (error) {
        console.error("Automatic writing draft save error:", error);
      }
    }, 700);

    return () => {
      if (draftTimer.current) {
        clearTimeout(draftTimer.current);
        draftTimer.current = null;
      }
    };
  }, [answer, task, loading, userId, saveDraft]);

  // --------------------------------------------------
  // UPDATE ANSWER
  // --------------------------------------------------

  function updateAnswer(value: string) {
    if (!task || saving) return;

    setDrafts((previous) => ({
      ...previous,
      [taskKey]: value,
    }));

    setEvaluation(null);
  }

  // --------------------------------------------------
  // DUPLICATE SUBMISSION CHECK
  // --------------------------------------------------

  function findDuplicateSubmission(
    selectedTaskId: string,
    submittedAnswer: string
  ): WritingHistoryItem | undefined {
    const normalized = normalizeAnswer(submittedAnswer);

    return history.find(
      (item) =>
        item.taskId === selectedTaskId &&
        normalizeAnswer(item.answer) === normalized
    );
  }

  // --------------------------------------------------
  // EVALUATE AND SAVE
  // --------------------------------------------------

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

    const cleanAnswer = answer.trim();

    const duplicate = findDuplicateSubmission(
      taskKey,
      cleanAnswer
    );

    if (duplicate) {
      const previousEvaluation = parseEvaluation(
        duplicate.feedback
      );

      if (
        duplicate.status === "EVALUATED" &&
        previousEvaluation
      ) {
        setEvaluation(previousEvaluation);
      }

      Alert.alert(
        tr ? "Cevap zaten gönderilmiş" : "Answer already submitted",
        duplicate.status === "EVALUATED"
          ? tr
            ? "Bu cevabı daha önce gönderdin ve değerlendirildi. Aynı cevap tekrar gönderilemez."
            : "You have already submitted and received an evaluation for this answer. The same answer cannot be submitted again."
          : tr
            ? "Bu cevap daha önce kaydedilmiş. Aynı cevabı tekrar göndermek yerine yeni bir cevap yazabilirsin."
            : "This answer has already been saved. Write a new answer instead of submitting the same one again."
      );

      return;
    }

    setSaving(true);
    setEvaluation(null);

    let result: WritingEvaluation | null = null;
    let evaluationError: unknown = null;

    try {
      // Önce taslağı Firebase'e kaydet.
      await saveDraft(task, cleanAnswer);

      // Ardından Gemini değerlendirmesini başlat.
      try {
        result = await aiService.generateWritingEvaluation({
          exam: examId,
          level: task.level?.trim() || "B1",
          taskTitle: task.title,
          taskPrompt: task.description,
          instructions: getTaskInstructions(),
          answer: cleanAnswer,
          language,
        });
      } catch (error) {
        evaluationError = error;
        console.error("Writing AI evaluation error:", error);
      }

      // Gemini başarısız olsa da cevap Firebase'e kaydedilir.
      const submissionId =
        await learningService.saveWritingSubmission(userId, {
          examId,
          taskId: taskKey,
          taskTitle: task.title,
          answer: cleanAnswer,
          level: task.level || "UNKNOWN",
          feedback: result ? JSON.stringify(result) : undefined,
          score: result ? result.score : undefined,
          status: result ? "EVALUATED" : "SUBMITTED",
        });

      if (result) {
        setEvaluation(result);
      }

      // Taslak artık gönderilmiş cevap olduğundan silinir.
      await learningService.deleteWritingDraft(
        userId,
        examId,
        taskKey
      );

      setDrafts((previous) => ({
        ...previous,
        [taskKey]: "",
      }));

      await loadHistory();

      if (result) {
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
            ? "Cevabın Firebase'e kaydedildi ancak Gemini değerlendirmesi tamamlanamadı."
            : "Your answer was saved to Firebase, but Gemini evaluation could not be completed."
        );

        if (evaluationError) {
          console.error(
            "Evaluation failed; submission saved:",
            evaluationError
          );
        }
      }

      console.log("Writing submission saved:", submissionId);
    } catch (error) {
      console.error("Writing submission saving error:", error);

      Alert.alert(
        tr ? "Kayıt hatası" : "Save error",
        tr
          ? "Cevabın Firebase'e kaydedilemedi. İnternet bağlantını kontrol edip tekrar dene."
          : "Your answer could not be saved to Firebase. Check your internet connection and try again."
      );
    } finally {
      setSaving(false);
    }
  }

  // --------------------------------------------------
  // TASK NAVIGATION
  // --------------------------------------------------

  async function changeTask(nextIndex: number) {
    if (saving || nextIndex < 0 || nextIndex >= tasks.length) {
      return;
    }

    try {
      await saveCurrentDraft();

      setIndex(nextIndex);
      setEvaluation(null);
    } catch {
      Alert.alert(
        tr ? "Görev değiştirilemedi" : "Task could not be changed",
        tr
          ? "Önce mevcut cevabının taslağı Firebase'e kaydedilmelidir."
          : "Your current answer must be saved to Firebase before changing tasks."
      );
    }
  }

  async function nextTask() {
    if (index >= tasks.length - 1) {
      Alert.alert(
        tr ? "Tamamlandı" : "Completed",
        tr
          ? "Son Writing görevine ulaştın."
          : "You have reached the last Writing task."
      );

      return;
    }

    await changeTask(index + 1);
  }

  async function previousTask() {
    if (index <= 0) return;

    await changeTask(index - 1);
  }

  async function handleBack() {
    try {
      await saveCurrentDraft();
      onBack();
    } catch {
      Alert.alert(
        tr ? "Taslak kaydedilemedi" : "Draft could not be saved",
        tr
          ? "Geri dönmeden önce internet bağlantını kontrol et."
          : "Check your internet connection before leaving this screen."
      );
    }
  }

  // --------------------------------------------------
  // HISTORY DETAIL
  // --------------------------------------------------

  function showHistoryItem(item: WritingHistoryItem) {
    const parsedFeedback = parseEvaluation(item.feedback);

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

  // --------------------------------------------------
  // LOADING
  // --------------------------------------------------

  if (loading) {
    return (
      <View style={styles.center}>
        <ActivityIndicator color="#60A5FA" size="large" />

        <Text style={styles.description}>
          {tr
            ? "Writing görevleri ve taslakların yükleniyor..."
            : "Loading Writing tasks and drafts..."}
        </Text>
      </View>
    );
  }

  // --------------------------------------------------
  // EMPTY STATE
  // --------------------------------------------------

  if (tasks.length === 0 || !task) {
    return (
      <View style={styles.emptyContainer}>
        <Pressable onPress={onBack}>
          <Text style={styles.back}>
            ‹ {tr ? "Geri" : "Back"}
          </Text>
        </Pressable>

        <Text style={styles.title}>
          {tr ? "Yazma Çalışması" : "Writing Practice"}
        </Text>

        <Text style={styles.emptyTitle}>
          {tr
            ? "Henüz yayınlanmış Writing görevi yok."
            : "There are no published Writing tasks yet."}
        </Text>

        <Text style={styles.description}>
          {tr
            ? "Writing görevleri yönetici panelinden Firebase'e eklenip yayınlandığında burada görünecek."
            : "Writing tasks will appear here after they are added to Firebase and published from the admin panel."}
        </Text>
      </View>
    );
  }

  // --------------------------------------------------
  // MAIN SCREEN
  // --------------------------------------------------

  return (
    <ScrollView
      style={styles.container}
      contentContainerStyle={styles.content}
      keyboardShouldPersistTaps="handled"
    >
      <Pressable onPress={handleBack}>
        <Text style={styles.back}>
          ‹ {tr ? "Geri" : "Back"}
        </Text>
      </Pressable>

      <Text style={styles.title}>
        {tr ? "Yazma Çalışması" : "Writing Practice"}
      </Text>

    <Text style={styles.description}>
  {tr
    ? "Konuyu dikkatlice inceleyin ve düşüncelerinizi İngilizce olarak yazılı bir şekilde ifade edin."
    : "Review the topic carefully and express your ideas in written English."}
</Text>

      {/* TASK CARD */}

      <View style={styles.card}>
        <Text style={styles.label}>
          {`${tr ? "GÖREV" : "WRITING TASK"} · ${index + 1}/${tasks.length}`}
        </Text>

        <Text style={styles.taskTitle}>
          {task.title}
        </Text>

        <Text style={styles.level}>
          {tr ? "Seviye:" : "Level:"} {task.level || "UNKNOWN"}
        </Text>

        <Text style={styles.taskDescription}>
          {task.description}
        </Text>

        {(task.instructions ?? []).map((instruction, i) => (
          <View key={`${taskKey}-instruction-${i}`} style={styles.instructionRow}>
            <Text style={styles.bullet}>•</Text>

            <Text style={styles.instruction}>
              {instruction}
            </Text>
          </View>
        ))}
      </View>

      {/* ANSWER CARD */}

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
          onBlur={() => {
            void saveCurrentDraft().catch(() => undefined);
          }}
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
          ? "Cevabı Gönder ve Analiz Et"
          : "Submit and Analyze Response"}
         </Text>
          )}
        </Pressable>

      </View>

      {/* GEMINI EVALUATION */}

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

          {Object.entries(evaluation.criteria ?? {}).map(([key, item]) => {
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
                <Text key={`strength-${i}`} style={styles.feedbackText}>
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
                <Text key={`improvement-${i}`} style={styles.feedbackText}>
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
                <View key={`grammar-${i}`} style={styles.feedbackItem}>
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
                <View key={`vocabulary-${i}`} style={styles.feedbackItem}>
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
                <View key={`corrected-${i}`} style={styles.feedbackItem}>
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

      {/* SUBMISSION HISTORY */}

      <View style={styles.card}>
        <View style={styles.historyHeader}>
          <Text style={styles.label}>
            {tr ? "ÖNCEKİ CEVAPLARIN" : "PREVIOUS SUBMISSIONS"}
          </Text>

          <Pressable
            onPress={loadHistory}
            disabled={historyLoading}
          >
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

              <Text
                style={styles.historyAnswer}
                numberOfLines={3}
              >
                {item.answer}
              </Text>

              <Text style={styles.historyOpen}>
                {tr ? "Cevabı görüntüle ›" : "View answer ›"}
              </Text>
            </Pressable>
          ))
        )}
      </View>

      {/* TASK NAVIGATION */}

      <View style={styles.navigationRow}>
        <Pressable
          style={[
            styles.secondaryButton,
            (index === 0 || saving) && styles.disabled,
          ]}
          onPress={previousTask}
          disabled={index === 0 || saving}
        >
          <Text style={styles.secondaryText}>
            {tr ? "Önceki Görev" : "Previous Task"}
          </Text>
        </Pressable>

        <Pressable
          style={[
            styles.secondaryButton,
            saving && styles.disabled,
          ]}
          onPress={nextTask}
          disabled={saving}
        >
          <Text style={styles.secondaryText}>
            {tr ? "Sonraki Görev" : "Next Task"}
          </Text>
        </Pressable>
      </View>
    </ScrollView>
  );
}

// --------------------------------------------------
// STYLES
// --------------------------------------------------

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
  emptyContainer: {
    flex: 1,
    backgroundColor: "#081426",
    padding: 20,
    justifyContent: "center",
  },
  back: {
    color: "#93C5FD",
    fontSize: 16,
    marginBottom: 22,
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
  emptyTitle: {
    color: "#FFFFFF",
    fontSize: 18,
    fontWeight: "800",
    marginTop: 20,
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
  input: {  //yazma alanının yüksekliğini artırmak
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
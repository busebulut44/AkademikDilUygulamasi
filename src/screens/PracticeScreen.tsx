import React, { useState } from "react";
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
  YokdilField,
  EnglishLevel,
} from "../types";

import type {
  PracticeSessionQuestionInput,
} from "../services/interfaces/LearningService";

import { learningService } from "../services";
import { aiService } from "../services/aiService";

type Props = {
  userId: string;
  examId: ExamId;
  language: Language;
  userLevel: EnglishLevel;
  yokdilFields: YokdilField[];
  onBack: () => void;
};

type PracticeModule =
  | "VOCABULARY"
  | "GRAMMAR"
  | "READING"
  | "LISTENING";
//speaking eklemek isterseenn
type QuestionSource = "AI_GENERATED" | "PUBLISHED";
type QuestionCount = 10 | 20 | 30 | 40; //soru sayısı

const MODULES: PracticeModule[] = [
  "VOCABULARY",
  "GRAMMAR",
  "READING",
  "LISTENING",
];

const YDS_QUESTION_TYPES = [
  "Vocabulary",
  "Grammar",
  "Cloze Test",
  "Sentence Completion",
  "Translation",
  "Paragraph Completion",
  "Irrelevant Sentence",
  "Reading Comprehension",
  "Restatement",
];

const IELTS_QUESTION_TYPES = [
  "Vocabulary",
  "Grammar",
  "Reading - Multiple Choice",
  "Reading - True / False / Not Given",
  "Reading - Matching Headings",
  "Reading - Sentence Completion",
  "Listening - Multiple Choice",
  "Listening - Form Completion",
  "Listening - Matching",
];

const TOEFL_QUESTION_TYPES = [
  "Vocabulary",
  "Grammar",
  "Reading - Multiple Choice",
  "Reading - Vocabulary in Context",
  "Reading - Insert Text",
  "Reading - Sentence Simplification",
  "Reading - Reading Comprehension",
  "Listening - Main Idea",
  "Listening - Detail",
  "Listening - Inference",
  "Listening - Function", //sınava speaking ekleme
];

function getQuestionTypes(examId: ExamId): string[] {
  if (examId === "IELTS") return IELTS_QUESTION_TYPES;
  if (examId === "TOEFL") return TOEFL_QUESTION_TYPES;
  return YDS_QUESTION_TYPES;
}

function getModuleLabel(
  module: PracticeModule,
  tr: boolean
): string {
  const labels: Record<PracticeModule, [string, string]> = {
    VOCABULARY: ["Kelime", "Vocabulary"],
    GRAMMAR: ["Dil Bilgisi", "Grammar"],
    READING: ["Okuma", "Reading"],
    LISTENING: ["Dinleme", "Listening"],
    //buraya da ekle speaking
  };

  return tr ? labels[module][0] : labels[module][1];
}

function getFieldLabel(
  field: YokdilField,
  tr: boolean
): string {
  const labels: Record<YokdilField, [string, string]> = {
    SCIENCE: ["Fen Bilimleri", "Science"],
    HEALTH: ["Sağlık Bilimleri", "Health"],
    SOCIAL: ["Sosyal Bilimler", "Social Sciences"],
  };

  return tr ? labels[field][0] : labels[field][1];
}

function getRecord(value: unknown): Record<string, unknown> | null {
  if (
    typeof value === "object" &&
    value !== null &&
    !Array.isArray(value)
  ) {
    return value as Record<string, unknown>;
  }

  return null;
}

function getText(value: unknown): string {
  if (typeof value === "string") return value.trim();
  if (typeof value === "number") return String(value);
  return "";
}

function normalizeCorrectAnswer(
  value: unknown,
  options: string[]
): number {
  if (typeof value === "number" && Number.isInteger(value)) {
    if (value >= 0 && value < options.length) return value;

    if (value >= 1 && value <= options.length) {
      return value - 1;
    }
  }

  if (typeof value === "string") {
    const answer = value.trim();

    const letterMatch = answer.match(/^([A-E])(?:[.)])?$/i);

    if (letterMatch) {
      const index =
        letterMatch[1].toUpperCase().charCodeAt(0) - 65;

      if (index >= 0 && index < options.length) {
        return index;
      }
    }

    const optionIndex = options.findIndex(
      (option) =>
        option.trim().toLowerCase() === answer.toLowerCase()
    );

    if (optionIndex >= 0) return optionIndex;
  }

  return -1;
}

function extractGeneratedQuestions(
  response: unknown,
  examId: ExamId,
  questionCount: QuestionCount,
  yokdilFields: YokdilField[] = []
): PracticeQuestion[] {
  const root = getRecord(response);

  if (!root) return [];

  const rawQuestions: unknown[] = [];

  if (Array.isArray(root.questions)) {
    rawQuestions.push(...root.questions);
  }

  if (Array.isArray(root.reading)) {
    for (const readingItem of root.reading) {
      const reading = getRecord(readingItem);

      if (reading && Array.isArray(reading.questions)) {
        const passageTitle =
          getText(reading.passageTitle) ||
          getText(reading.title);

        const passageContent =
          getText(reading.passageContent) ||
          getText(reading.passage) ||
          getText(reading.content) ||
          getText(reading.text);

        for (const question of reading.questions) {
          const questionData = getRecord(question);

          if (!questionData) {
            rawQuestions.push(question);
            continue;
          }

          rawQuestions.push({
            ...questionData,
            _passageTitle:
              getText(questionData.passageTitle) ||
              passageTitle,
            _passageContent:
              getText(questionData.passageContent) ||
              passageContent,
          });
        }
      }
    }
  }

  return rawQuestions
    .map((item, index): PracticeQuestion | null => {
      const questionData = getRecord(item);

      if (!questionData) return null;

      const questionText = getText(
        questionData.question ?? questionData.text
      );

      const rawOptions = questionData.options;

      if (!questionText || !Array.isArray(rawOptions)) {
        return null;
      }

      const options = rawOptions
        .map((option) => {
          if (typeof option === "string") return option.trim();

          const optionData = getRecord(option);

          if (optionData) {
            return getText(
              optionData.text ??
              optionData.value ??
              optionData.option
            );
          }

          return "";
        })
        .filter(Boolean);

      if (options.length < 2) return null;

      const correctAnswer = normalizeCorrectAnswer(
        questionData.correctAnswer ??
        questionData.answer ??
        questionData.correctOption,
        options
      );

      if (correctAnswer < 0) return null;

      const explanation =
        getText(questionData.explanation) ||
        getText(questionData.feedback) ||
        "";

      const rawField = getText(
        questionData.yokdilField ?? questionData.field
      ).toUpperCase();

      let questionField: YokdilField | undefined;

      if (examId === "YOKDIL") {
        if (
          rawField === "SCIENCE" ||
          rawField === "HEALTH" ||
          rawField === "SOCIAL"
        ) {
          questionField = rawField;
        } else if (yokdilFields.length === 1) {
          questionField = yokdilFields[0];
        }

        if (
          !questionField ||
          !yokdilFields.includes(questionField)
        ) {
          return null;
        }
      }

      const passageTitle =
        getText(questionData.passageTitle) ||
        getText(questionData._passageTitle);

      const passageContent =
        getText(questionData.passageContent) ||
        getText(questionData._passageContent);

      return {
        id:
          getText(questionData.id) ||
          `AI_${examId}_${Date.now()}_${index}`,
        examId,
        question: questionText,
        options,
        correctAnswer,
        explanation,
        ...(questionField ? { yokdilField: questionField } : {}),
        ...(passageTitle ? { passageTitle } : {}),
        ...(passageContent ? { passageContent } : {}),
      };
    })
    .filter(
      (question): question is PracticeQuestion =>
        question !== null
    )
    .slice(0, questionCount);
}

export default function PracticeScreen({
  userId,
  examId,
  language,
  userLevel,
  yokdilFields,
  onBack,
}: Props) {
  const tr = language === "tr";

  // Seviye artık Profil ekranından geliyor.
  const level = userLevel;

  const [module, setModule] =
    useState<PracticeModule>("VOCABULARY");

  const [questionCount, setQuestionCount] =
    useState<QuestionCount>(10); //ssoru sayısı oluşturma
  const questionTypes = getQuestionTypes(examId);

  const [questionType, setQuestionType] = useState(
    questionTypes[0]
  );

  const [questions, setQuestions] = useState<PracticeQuestion[]>([]);
  const [source, setSource] = useState<QuestionSource>(
    "AI_GENERATED"
  );

  const [index, setIndex] = useState(0);
  const [selected, setSelected] = useState<number | null>(null);
  const [submitted, setSubmitted] = useState(false);

  const [loading, setLoading] = useState(false);
  const [saving, setSaving] = useState(false);

  const [correctCount, setCorrectCount] = useState(0);
  const [wrongCount, setWrongCount] = useState(0);

  const [answeredQuestions, setAnsweredQuestions] = useState<
    PracticeSessionQuestionInput[]
  >([]);

  const [testStarted, setTestStarted] = useState(false);

  const activityId =
    `${examId}_PRACTICE_${module}_${questionType.replace(
      /[^a-zA-Z0-9]/g,
      "_"
    )}_${level}_${questionCount}_${examId === "YOKDIL" ? yokdilFields.join("_") || "NONE" : "ALL"}`;

  function showError(title: string, message: string) {
    Alert.alert(title, message);
  }
//Farklı skill'lerde AI soru üretimini yapan fonksiyon:
  async function startAiPractice() {
    if (!userId) {
      showError(
        tr ? "Giriş gerekli" : "Login required",
        tr
          ? "İlerlemeni kaydetmek için giriş yapmalısın."
          : "You must sign in to save your progress."
      );
      return;
    }

    if (examId === "YOKDIL" && yokdilFields.length === 0) {
      showError(
        tr ? "YÖKDİL alanı seçilmedi" : "No YÖKDİL field selected",
        tr
          ? "Alıştırma hazırlamak için önce Ana Sayfa bölümünden en az bir YÖKDİL alanı seçmelisin."
          : "You must select at least one YÖKDİL field from the Home screen before preparing practice."
      );
      return;
    }

    setLoading(true);

    try {
      const fieldText =
        examId === "YOKDIL"
          ? `YÖKDİL fields: ${yokdilFields
              .map((field) => getFieldLabel(field, false))
              .join(", ")}.`
          : "";

      const fieldInstructions =
        examId === "YOKDIL"
          ? [
              "Every generated question must include a yokdilField property.",
              "The yokdilField property must be exactly one of the selected fields.",
              `Allowed yokdilField values: ${yokdilFields.join(", ")}.`,
              "Assign each question to the correct field based on its subject.",
              "Do not generate questions belonging to unselected fields.",
              "Do not omit the yokdilField property.",
            ].join(" ")
          : "";

      const topic =
        `${getModuleLabel(module, false)} - ${questionType}`;

      const task = [
        "Generate an English exam practice test.",
        `Exam: ${examId}.`,
        `Level: ${level}.`,
        `Module: ${module}.`,
        `Question type: ${questionType}.`,
        fieldText,
        fieldInstructions,
        `Generate exactly ${questionCount} questions.`,
        "Every question must have multiple-choice options.",
        "Use five options labelled A, B, C, D and E whenever appropriate.",
        "Return correctAnswer as a zero-based numeric option index.",
        "Include a clear explanation for every question.",
        "Questions must match the selected exam format and CEFR level.",
        "Do not generate unrelated question types.",
        "For reading questions, provide the passage and its questions in the response.",
        "Return the questions in the questions array.",
        "Do not return fewer questions than requested.",
      ]
        .filter(Boolean)
        .join(" ");

      const response = await aiService.generateLearningContent({
        exam: examId,
        level,
        module: "PRACTICE",
        topic,
        task,
      });

      const generated = extractGeneratedQuestions(
        response,
        examId,
        questionCount,
        examId === "YOKDIL" ? yokdilFields : []
      );

      if (generated.length === 0) {
        showError(
          tr ? "Soru oluşturulamadı" : "Could not generate questions",
          tr
            ? "AI yanıtında seçili alanlarına uygun kullanılabilir soru bulunamadı. Tekrar deneyebilirsin."
            : "The AI response did not contain usable questions for your selected fields. Please try again."
        );
        return;
      }

      if (generated.length < questionCount) {
        showError(
          tr ? "Eksik soru üretildi" : "Incomplete question set",
          tr
            ? `İstenen ${questionCount} soru yerine ${generated.length} kullanılabilir soru üretildi. Bu sorularla devam edebilirsin.`
            : `${generated.length} usable questions were returned instead of ${questionCount}. You can continue with these questions.`
        );
      }

      setQuestions(generated);
      setSource("AI_GENERATED");
      setIndex(0);
      setSelected(null);
      setSubmitted(false);
      setCorrectCount(0);
      setWrongCount(0);
      setAnsweredQuestions([]);
      setTestStarted(true);
    } catch (error) {
      console.error("AI practice generation error:", error);

      showError(
        tr ? "AI Hatası" : "AI Error",
        tr
          ? "Alıştırma soruları oluşturulamadı. Bağlantını kontrol edip tekrar dene."
          : "Could not generate practice questions. Check your connection and try again."
      );
    } finally {
      setLoading(false);
    }
  }

  async function startPublishedPractice() {
    if (!userId) {
      showError(
        tr ? "Giriş gerekli" : "Login required",
        tr
          ? "İlerlemeni kaydetmek için giriş yapmalısın."
          : "You must sign in to save your progress."
      );
      return;
    }

    if (examId === "YOKDIL" && yokdilFields.length === 0) {
      showError(
        tr ? "YÖKDİL alanı seçilmedi" : "No YÖKDİL field selected",
        tr
          ? "Soru bankasına erişmek için önce Ana Sayfa bölümünden en az bir YÖKDİL alanı seçmelisin."
          : "You must select at least one YÖKDİL field from the Home screen before accessing the question bank."
      );
      return;
    }

    setLoading(true);

    try {
      const data = await learningService.getQuestions(examId);

      const matchingQuestions =
        examId === "YOKDIL"
          ? data.filter(
              (question) =>
                question.yokdilField !== undefined &&
                yokdilFields.includes(question.yokdilField)
            )
          : data;

      const selectedQuestions = matchingQuestions.slice(
        0,
        questionCount
      );

      if (selectedQuestions.length === 0) {
        showError(
          tr ? "Henüz soru yok" : "No questions yet",
          tr
            ? "Seçtiğin sınav ve alan için yayınlanmış Firebase sorusu bulunamadı."
            : "There are no published Firebase questions for the selected exam and field."
        );
        return;
      }

      if (selectedQuestions.length < questionCount) {
        showError(
          tr ? "Bilgi" : "Notice",
          tr
            ? `${questionCount} soru istedin ancak Firebase'de ${selectedQuestions.length} yayınlanmış soru bulundu. Mevcut sorularla devam edilecek.`
            : `You requested ${questionCount} questions, but only ${selectedQuestions.length} published Firebase questions were found in Firebase. Continuing with the available questions.`
        );
      }

      setQuestions(selectedQuestions);
      setSource("PUBLISHED");
      setIndex(0);
      setSelected(null);
      setSubmitted(false);
      setCorrectCount(0);
      setWrongCount(0);
      setAnsweredQuestions([]);
      setTestStarted(true);
    } catch (error) {
      console.error("Practice loading error:", error);

      showError(
        tr ? "Yükleme Hatası" : "Loading Error",
        tr
          ? "Sorular Firebase üzerinden yüklenemedi."
          : "Could not load questions from Firebase."
      );
    } finally {
      setLoading(false);
    }
  }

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
          activityId,
          activityTitle: `${module} - ${questionType} - ${level}`,
          sourceType: source,
        }
      );

      setAnsweredQuestions((previous) => [
        ...previous,
        {
          ...question,
          selectedAnswer: selected,
          isCorrect: correct,
          order: index,
        },
      ]);

      if (correct) {
        setCorrectCount((value) => value + 1);
      } else {
        setWrongCount((value) => value + 1);
      }

      setSubmitted(true);
    } catch (error) {
      console.error("Practice answer saving error:", error);

      showError(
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
//puan hesaplama
    const percentage =
      questions.length > 0
        ? Math.round((correctCount / questions.length) * 100)
        : 0;

    setSaving(true);

    try {
      await learningService.savePracticeSession(
        userId,
        {
          examId,
          module: "PRACTICE",
          activityId,
          activityTitle: `${module} - ${questionType} - ${level}`,
          totalQuestions: questions.length,
          correctAnswers: correctCount,
          wrongAnswers: wrongCount,
          score: percentage,
          sourceType: source,
        },
        answeredQuestions
      );
    } catch (error) {
      console.error("Practice session saving error:", error);

      showError(
        tr ? "Kayıt Hatası" : "Saving Error",
        tr
          ? "Test sonucun ve soruların geçmişe kaydedilemedi. Cevapların yine de saklandı."
          : "Your test result and questions could not be saved to history. Your answers are still saved."
      );
    } finally {
      setSaving(false);
    }

    setIndex(questions.length);
  }

  function resetPractice() {
    setQuestions([]);
    setIndex(0);
    setSelected(null);
    setSubmitted(false);
    setCorrectCount(0);
    setWrongCount(0);
    setAnsweredQuestions([]);
    setTestStarted(false);
  }

  function renderChoice(
    label: string,
    selectedValue: string,
    currentValue: string,
    onPress: () => void
  ) {
    const active = selectedValue === currentValue;

    return (
      <Pressable
        key={currentValue}
        onPress={onPress}
        style={[
          styles.choice,
          active && styles.choiceActive,
        ]}
      >
        <Text
          style={[
            styles.choiceText,
            active && styles.choiceTextActive,
          ]}
        >
          {label}
        </Text>
      </Pressable>
    );
  }

  if (loading) {
    return (
      <View style={styles.center}>
        <ActivityIndicator size="large" color="#60A5FA" />
        <Text style={styles.description}>
          {tr
            ? "Alıştırma hazırlanıyor..."
            : "Preparing practice..."}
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

  if (!testStarted) {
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
          {tr ? "Alıştırma Hazırlama" : "Practice Setup"}
        </Text>

        <Text style={styles.description}>
          {tr
            ? "Sınavına, profil seviyene ve seçtiğin soru türüne uygun alıştırmanı hazırla."
            : "Prepare a practice test based on your exam, profile level and selected question type."}
        </Text>

        <View style={styles.card}>
          <Text style={styles.sectionTitle}>
            {tr ? "Sınav" : "Exam"}
          </Text>

          <Text style={styles.examName}>{examId}</Text>

          <Text style={styles.sectionTitle}>
            {tr ? "Profil Seviyen" : "Your Profile Level"}
          </Text>

          <View style={styles.wrap}>
            <View style={[styles.choice, styles.choiceActive]}>
              <Text style={[styles.choiceText, styles.choiceTextActive]}>
                {level}
              </Text>
            </View>
          </View>

          {examId === "YOKDIL" && (
            <>
              <Text style={styles.sectionTitle}>
                {tr ? "Seçili YÖKDİL alanı" : "Selected YÖKDİL field"}
              </Text>

              <View style={styles.wrap}>
                {yokdilFields.length > 0 ? (
                  yokdilFields.map((field) => (
                    <View
                      key={field}
                      style={[styles.choice, styles.choiceActive]}
                    >
                      <Text
                        style={[
                          styles.choiceText,
                          styles.choiceTextActive,
                        ]}
                      >
                        {getFieldLabel(field, tr)}
                      </Text>
                    </View>
                  ))
                ) : (
                  <View style={[styles.choice, styles.choiceActive]}>
                    <Text
                      style={[
                        styles.choiceText,
                        styles.choiceTextActive,
                      ]}
                    >
                      {tr
                        ? "Henüz alan seçilmedi"
                        : "No field selected yet"}
                    </Text>
                  </View>
                )}
              </View>
            </>
          )}

          <Text style={styles.sectionTitle}>
            {tr ? "Modül" : "Module"}
          </Text>

          <View style={styles.wrap}>
            {MODULES.map((item) =>
              renderChoice(
                getModuleLabel(item, tr),
                module,
                item,
                () => {
                  setModule(item);
                  const types = getQuestionTypes(examId);

                  if (
                    item === "VOCABULARY" ||
                    item === "GRAMMAR"
                  ) {
                    setQuestionType(
                      item === "VOCABULARY"
                        ? "Vocabulary"
                        : "Grammar"
                    );
                  } else {
                    const matchingType = types.find((type) =>
                      type.toLowerCase().startsWith(
                        item === "READING" ? "reading" : "listening"
                      )
                    );

                    setQuestionType(matchingType || types[0]);
                  }
                }
              )
            )}
          </View>

          <Text style={styles.sectionTitle}>
            {tr ? "Soru türü" : "Question type"}
          </Text>

          <View style={styles.wrap}>
            {questionTypes
              .filter((type) => {
                const lower = type.toLowerCase();

                if (
                  module === "VOCABULARY" ||
                  module === "GRAMMAR"
                ) {
                  return (
                    lower === "vocabulary" ||
                    lower === "grammar"
                  );
                }

                if (module === "READING") {
                  return lower.startsWith("reading") ||
                    (!lower.startsWith("listening") &&
                      examId !== "IELTS" &&
                      examId !== "TOEFL");
                }

                if (module === "LISTENING") {
                  return lower.startsWith("listening");
                }

                return true;
              })
              .map((item) =>
                renderChoice(
                  item,
                  questionType,
                  item,
                  () => setQuestionType(item)
                )
              )}
          </View>

          <Text style={styles.sectionTitle}>
            {tr ? "Soru sayısı" : "Question count"}
          </Text>

          <View style={styles.wrap}>
            {([10, 20, 30, 40] as QuestionCount[]).map(
              (count) =>
                renderChoice(
                  `${count} ${tr ? "Soru" : "Questions"}`,
                  String(questionCount),
                  String(count),
                  () => setQuestionCount(count)
                )
            )}
          </View>

          <View style={styles.infoCard}>
            <Text style={styles.infoTitle}>
              {tr ? "Alıştırma özeti" : "Practice summary"}
            </Text>

            <Text style={styles.infoValue}>
              {questionCount}
            </Text>

            <Text style={styles.description}>
              {examId} · {level} · {getModuleLabel(module, tr)}
            </Text>

            <Text style={styles.description}>
              {questionType}
            </Text>
          </View>

          <Pressable
            style={styles.button}
            onPress={startAiPractice}
          >
            <Text style={styles.buttonText}>
              {tr
                ? "Kişiselleştirilmiş Soru Seti Hazırla"
                : "Create a Personalized Question Set"}
            </Text>
          </Pressable>

          <Pressable
            style={styles.secondaryButton}
            onPress={startPublishedPractice}
          >
            <Text style={styles.secondaryButtonText}>
              {tr
                ? "Soru Bankasına Eriş"
                : "Access the Question Bank"}
            </Text>
          </Pressable>
        </View>
      </ScrollView>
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
                ? "Cevapların ve test sonucun Firebase hesabına kaydedildi."
                : "Your answers and test result have been saved to Firebase."}
            </Text>
          </>
        )}

        <Pressable
          style={styles.button}
          onPress={resetPractice}
        >
          <Text style={styles.buttonText}>
            {tr ? "Yeni Alıştırma" : "New Practice"}
          </Text>
        </Pressable>

        <Pressable
          style={styles.secondaryButton}
          onPress={onBack}
        >
          <Text style={styles.secondaryButtonText}>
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
        {source === "AI_GENERATED"
          ? "AI PRACTICE"
          : "PUBLISHED PRACTICE"}
      </Text>

      <Text style={styles.title}>
        {tr ? "Soru Çözme" : "Practice"}
      </Text>

      <Text style={styles.description}>
        {examId} · {level} · {questionType}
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

        {question.passageTitle ? (
          <Text style={styles.question}>
            {question.passageTitle}
          </Text>
        ) : null}

        {question.passageContent ? (
          <Text style={styles.description}>
            {question.passageContent}
          </Text>
        ) : null}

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
              {question.explanation ||
                (tr
                  ? "Bu soru için açıklama bulunmuyor."
                  : "No explanation is available for this question.")}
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
  content: {//pratik ekranındaki en arka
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
  icon: { //🎯 emojisi
    fontSize: 48,
    marginBottom: 15,
  },
  back: { //geri tuşu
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
  title: {//alıştırma hazırlama başlığı
    color: "#FFFFFF",
    fontSize: 25,
    fontWeight: "800",
    marginVertical: 10,
    textAlign: "center",
  },
  score: {//test sonucundaki puanın görünümü
    color: "#60A5FA",
    fontSize: 48,
    fontWeight: "900",
    marginTop: 15,
  },
  description: {//alıştırma yazısı altındaki yazı
    color: "#9CAFC7",
    fontSize: 14,
    lineHeight: 22,
    textAlign: "center",
  },
  card: {//en arkadaki kutucuk tasarımı 
    backgroundColor: "#12233B",
    padding: 19,
    borderRadius: 17,
    marginTop: 18,
  },
  sectionTitle: {//bölüm başlıklarının görünümünü
    color: "#FFFFFF",
    fontSize: 15,
    fontWeight: "800",
    marginTop: 22,
    marginBottom: 11,
  },
  examName: {
    color: "#60A5FA",
    fontSize: 19,
    fontWeight: "900",
  },
  levelDisplay: {
    backgroundColor: "#173B67",
    borderWidth: 1,
    borderColor: "#60A5FA",
    borderRadius: 12,
    padding: 15,
    alignItems: "center",
  },
  levelDisplayText: {
    color: "#FFFFFF",
    fontSize: 25,
    fontWeight: "900",
  },
  levelDisplayDescription: {
    color: "#C7D7EA",
    fontSize: 12,
    marginTop: 5,
    textAlign: "center",
  },
  wrap: {
    flexDirection: "row",
    flexWrap: "wrap",
    gap: 8,
  },
  choice: {
    backgroundColor: "#1A2D47",
    borderWidth: 1,
    borderColor: "#304763",
    borderRadius: 10,
    paddingVertical: 10,
    paddingHorizontal: 13,
    marginBottom: 3,
  },
  choiceActive: {
    backgroundColor: "#173B67",
    borderColor: "#60A5FA",
  },
  choiceText: {
    color: "#C7D7EA",
    fontSize: 13,
    fontWeight: "600",
  },
  choiceTextActive: {
    color: "#FFFFFF",
    fontWeight: "800",
  },
  infoCard: {//alıştırma özeti kutucuğu 
    backgroundColor: "#1A2D47",
    borderRadius: 12,
    padding: 15,
    marginTop: 23,
    alignItems: "center",
  },
  infoTitle: {//alıştırma özeti
    color: "#C7D7EA",
    fontSize: 13,
    fontWeight: "700",
  },
  infoValue: {//soru yazısı tasarımı
    color: "#60A5FA",
    fontSize: 32,
    fontWeight: "900",
    marginVertical: 5,
  },
  progressCard: {//İlerleme kartı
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
  track: {//ilerleme çubuğunun arka planı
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
  option: { //seçenek büyütme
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
  button: {//kişiselleştirmiş soru seti hazırla butonu
    backgroundColor: "#2563EB",
    borderRadius: 11,
    padding: 15,
    alignItems: "center",
    marginTop: 17,
  },
  secondaryButton: {//soru bankasına eriş butonu
    backgroundColor: "#1A2D47",
    borderWidth: 1,
    borderColor: "#304763",
    borderRadius: 11,
    padding: 15,
    alignItems: "center",
    marginTop: 12,
  },
  secondaryButtonText: {
    color: "#C7D7EA",
    fontWeight: "800",
    textAlign: "center",
  },
  disabled: {
    opacity: 0.4,
  },
  buttonText: {//kişiselleştirmiş soru seti hazırla yazısı
    color: "#FFFFFF",
    fontWeight: "800",
    textAlign: "center",
  },
});
import React, { useState } from "react";
import {
  View,
  Text,
  Pressable,
  ScrollView,
  ActivityIndicator,
  Alert,
} from "react-native";

import type {
  ExamId,
  Language,
  YokdilField,
  EnglishLevel,
} from "../types";

import { aiService } from "../services/aiService";
import { auth } from "../config/firebase";
import { learningService } from "../services";
import type { PracticeSessionQuestionInput } from "../services/interfaces/LearningService";

type Props = {
  examId: ExamId;
  language: Language;
  userLevel?: EnglishLevel;
  yokdilFields?: YokdilField[];
  onBack: () => void;
};

type Question = {
  question: string;
  options?: unknown[];
  correctAnswer: unknown;
  explanation: string;
  type?: string;
};

type LearningResult = {
  title?: string;
  explanation?: string;
  examples?: { english: string; turkish: string }[];
  questions?: Question[];
  studyAdvice?: string;
};

type GrammarTopicGroup = {
  category: string;
  topics: string[];
};

const grammarTopicGroups: GrammarTopicGroup[] = [
  {
    category: "TENSES – ALL 12 TENSES",
    topics: [
      "Simple Present Tense",
      "Present Continuous Tense",
      "Present Perfect Tense",
      "Present Perfect Continuous Tense",
      "Simple Past Tense",
      "Past Continuous Tense",
      "Past Perfect Tense",
      "Past Perfect Continuous Tense",
      "Simple Future Tense",
      "Future Continuous Tense",
      "Future Perfect Tense",
      "Future Perfect Continuous Tense",
    ],
  },
  {
    category: "FUTURE FORMS",
    topics: [
      "Be Going To",
      "Present Continuous for Future",
      "Simple Present for Future",
      "Future in the Past",
      "Future Forms Comparison",
    ],
  },
  {
    category: "VERBS AND VERB STRUCTURES",
    topics: [
      "Modal Verbs",
      "Modal Verbs in the Past",
      "Passive Voice",
      "Active Voice",
      "Causative (Have / Get Something Done)",
      "Gerunds and Infinitives",
      "Bare Infinitive",
      "Participles",
      "Phrasal Verbs",
      "Used to / Be Used to / Get Used to",
      "Verb Patterns",
    ],
  },
  {
    category: "CONDITIONALS",
    topics: [
      "Zero Conditional",
      "First Conditional",
      "Second Conditional",
      "Third Conditional",
      "Mixed Conditionals",
      "Unless / Provided That / As Long As",
      "Wish and If Only",
    ],
  },
  {
    category: "CLAUSES",
    topics: [
      "Relative Clauses",
      "Defining Relative Clauses",
      "Non-Defining Relative Clauses",
      "Reduced Relative Clauses",
      "Noun Clauses",
      "Adjective Clauses",
      "Adverbial Clauses",
      "Time Clauses",
      "Purpose Clauses",
      "Result Clauses",
      "Concession Clauses",
    ],
  },
  {
    category: "SENTENCE STRUCTURE",
    topics: [
      "Reported Speech",
      "Question Tags",
      "Subject-Verb Agreement",
      "Inversion",
      "Cleft Sentences",
      "Parallel Structure",
      "Sentence Connectors",
      "Sentence Transformation",
      "Word Order",
    ],
  },
  {
    category: "NOUNS AND DETERMINERS",
    topics: [
      "Countable and Uncountable Nouns",
      "Singular and Plural Nouns",
      "Possessive Forms",
      "Articles (A / An / The)",
      "Demonstratives",
      "Determiners",
      "Quantifiers",
      "Pronouns",
      "Possessive Pronouns",
      "Reflexive Pronouns",
    ],
  },
  {
    category: "ADJECTIVES AND ADVERBS",
    topics: [
      "Adjectives",
      "Adverbs",
      "Adjective Order",
      "Adverbs of Frequency",
      "Comparatives",
      "Superlatives",
      "As ... As Structures",
      "Too and Enough",
      "So and Such",
      "Participle Adjectives (-ed / -ing)",
    ],
  },
  {
    category: "PREPOSITIONS AND CONJUNCTIONS",
    topics: [
      "Prepositions of Time",
      "Prepositions of Place",
      "Prepositions of Movement",
      "Prepositions After Adjectives",
      "Prepositions After Verbs",
      "Conjunctions",
      "Coordinating Conjunctions",
      "Subordinating Conjunctions",
      "Although / Despite / In Spite Of",
      "Because / Because Of",
      "Linking Words",
    ],
  },
  {
    category: "ADVANCED GRAMMAR",
    topics: [
      "Advanced Passive Structures",
      "Perfect Infinitives",
      "Perfect Participles",
      "Participle Clauses",
      "Ellipsis and Substitution",
      "Inversion After Negative Adverbials",
      "Advanced Modal Structures",
      "Nominalisation",
      "Complex Sentence Structures",
    ],
  },
];

const examNames: Record<ExamId, string> = {
  YDS: "YDS",
  YOKDIL: "YÖKDİL",
  IELTS: "IELTS",
  TOEFL: "TOEFL",
  YKS_DIL: "YKS-DİL",
  GENERAL: "Genel İngilizce",
};

const colors = {
  background: "#101D3A",
  card: "#1B2B50",
  cardLight: "#263B68",
  border: "#30446D",
  borderLight: "#49649A",
  primary: "#668FF0",
  accent: "#79A5FF",
  text: "#FFFFFF",
  muted: "#B8C4DC",
  success: "#77D6A7",
  danger: "#FF9DAA",
};

export default function GrammarScreen({
  examId,
  language,
  userLevel,
  yokdilFields = [],
  onBack,
}: Props) {
  const tr = language === "tr";

  const [topic, setTopic] = useState("");
  const [topicOpen, setTopicOpen] = useState(false);

  // Varsayılan seviye yok. Kayıtlı seviye yoksa null olur.
  const level = userLevel ?? null;

  const [loading, setLoading] = useState(false);
  const [savingResult, setSavingResult] = useState(false);
  const [result, setResult] = useState<LearningResult | null>(null);

  const [mode, setMode] = useState<
    "summary" | "practice" | "exam"
  >("summary");

  const [answers, setAnswers] = useState<Record<number, string>>({});
  const [submitted, setSubmitted] = useState(false);

  const styles = {
    text: { color: colors.text },
    muted: { color: colors.muted },
    card: {
      backgroundColor: colors.card,
      borderWidth: 1,
      borderColor: colors.border,
      borderRadius: 16,
      padding: 16, //kutuları büyütme seçili sınav yazılı altındaki kutular
      marginTop: 14,
    },
    button: { //konu özeti ve altındaki butonlar
      backgroundColor: colors.primary,
      padding: 15,
      borderRadius: 12,
      alignItems: "center" as const,
      marginTop: 12,
    },
    
  };

  const generate = async (
    selectedMode: "summary" | "practice" | "exam"
  ) => {
    if (!topic.trim()) {
      Alert.alert(
        tr ? "Konu gerekli" : "Topic required",
        tr
          ? "Önce listeden bir Grammar konusu seç."
          : "Choose a Grammar topic from the list first."
      );
      return;
    }

    // Seviye seçilmemişse veya geçersizse işlem durdurulur.
    if (!level) {
      Alert.alert(
        tr ? "Seviye gerekli" : "Level required",
        tr
          ? "Lütfen önce Profil bölümünden İngilizce seviyeni seç."
          : "Please select your English level from the Profile section first."
      );
      return;
    }

    setMode(selectedMode);
    setLoading(true);
    setResult(null);
    setAnswers({});
    setSubmitted(false);

    let task = "";

    if (selectedMode === "summary") {
      task = `
Sadece KONU ANLATIMI hazırla.
${topic} konusunu ${level} seviyesine uygun Türkçe anlat.
Konu özeti, temel kurallar, olumlu-olumsuz-soru yapıları,
sık yapılan hatalar ve en az 5 İngilizce-Türkçe örnek ver.
Örnekler seçilen konuyla doğrudan ilgili olsun.
questions alanını boş dizi yap.
Yanıtı JSON biçiminde, title, explanation, examples, questions ve studyAdvice alanlarıyla ver.
`;
    } else if (selectedMode === "practice") {
      task = `
Öğrencinin kendini sınayacağı 10 soruluk Grammar testi hazırla.
Konu: ${topic}. Seviye: ${level}.
Sorular farklı zorluklarda ve birbirinden farklı olsun.
Her soru için tam 5 seçenek, tek doğru cevap ve Türkçe açıklama ver.
correctAnswer alanında doğru seçeneğin harfini (A, B, C, D veya E) kullan.
Konu anlatımını kısa tut, asıl amaç test olsun.
Yanıtı JSON biçiminde, title, explanation, examples, questions ve studyAdvice alanlarıyla ver.
`;
    } else {
      const examInstructions: Record<ExamId, string> = {
        YDS: "YDS tarzında cümle tamamlama, cloze test, çeviri, anlam bütünlüğü ve dilbilgisi odaklı sorular üret.",
        YOKDIL: `YÖKDİL tarzında akademik dilbilgisi soruları üret. Seçili alanlar: ${
          yokdilFields.length > 0
            ? yokdilFields.join(", ")
            : "Genel akademik içerik"
        }. Seçili alanlarla uyumlu akademik kelime ve cümleler kullan. Cloze test, cümle tamamlama ve çeviri türlerini kullan.`,
        YKS_DIL: "YKS-DİL sınav yaklaşımına uygun dilbilgisi, cümle tamamlama, cloze test ve çeviri soruları üret.",
        IELTS: "IELTS'te dilbilgisi ayrı bir bölüm değildir. IELTS Writing ve Reading bağlamında akademik dilbilgisi, cümle dönüştürme, hata fark etme ve doğru dil kullanımına yönelik alıştırmalar üret.",
        TOEFL: "TOEFL'da bağımsız Grammar bölümü yoktur. Akademik Reading ve Writing bağlamında dilbilgisi, cümle yapısı, bağlaçlar ve doğru akademik ifade kullanımını ölçen alıştırmalar üret.",
        GENERAL: "Genel İngilizce seviyesine uygun boşluk doldurma, cümle tamamlama, doğru seçeneği bulma ve çeviri soruları üret.",
      };

      task = `
${examInstructions[examId]}
Konu: ${topic}. Seviye: ${level}.
Tam 10 soru hazırla. Sorular birbirini tekrar etmesin.
Her soruda 5 seçenek, tek doğru cevap ve ayrıntılı Türkçe açıklama olsun.
correctAnswer alanında doğru seçeneğin harfini (A, B, C, D veya E) kullan.
Soru türünü soru metninde açıkça belirt.
Yanıtı JSON biçiminde, title, explanation, examples, questions ve studyAdvice alanlarıyla ver.
`;
    }

    if (examId === "YOKDIL" && yokdilFields.length > 0) {
      task += `\nÖğrencinin seçtiği YÖKDİL alanları: ${yokdilFields.join(", ")}. Bu alanların akademik terminolojisini kullan.`;
    }

    try {
      const data = await aiService.generateLearningContent({
        exam: examId,
        level,
        module: "Grammar",
        topic,
        task,
      });

      if (!data || typeof data !== "object") {
        throw new Error(
          tr
            ? "Yapay zekâ geçerli bir içerik döndürmedi. Lütfen tekrar dene."
            : "AI returned invalid content. Please try again."
        );
      }

      setResult(data as LearningResult);
    } catch (error: unknown) {
      const message =
        error instanceof Error
          ? error.message
          : tr
            ? "Lütfen tekrar dene."
            : "Please try again.";

      Alert.alert(
        tr ? "İçerik oluşturulamadı" : "Content generation failed",
        message
      );
    } finally {
      setLoading(false);
    }
  };

  const normalizeAnswer = (value: unknown): string =>
    String(value ?? "")
      .trim()
      .toUpperCase()
      .replace(/^[A-E][).:\s-]*/, "")
      .replace(/\s+/g, " ");

  const getCorrectAnswerIndex = (
    question: Question
  ): number | null => {
    const options = Array.isArray(question.options)
      ? question.options
      : [];

    const correct = question.correctAnswer;

    if (correct === undefined || correct === null) {
      return null;
    }

    const letterMatch = String(correct)
      .trim()
      .match(/^([A-E])(?:[).:\s-]|$)/i);

    if (letterMatch) {
      const index =
        letterMatch[1].toUpperCase().charCodeAt(0) - 65;

      return index < options.length ? index : null;
    }

    if (
      typeof correct === "number" &&
      Number.isInteger(correct)
    ) {
      return correct >= 0 && correct < options.length
        ? correct
        : null;
    }

    const correctText = normalizeAnswer(correct);

    const matchingIndex = options.findIndex(
      (option) =>
        normalizeAnswer(option) === correctText
    );

    return matchingIndex >= 0 ? matchingIndex : null;
  };

  const isCorrect = (
    question: Question,
    selectedValue: unknown
  ): boolean => {
    const selected = String(selectedValue ?? "").trim();

    if (!selected) {
      return false;
    }

    const options = Array.isArray(question.options)
      ? question.options
      : [];

    const selectedIndex = options.findIndex(
      (option) => String(option ?? "").trim() === selected
    );

    const correctIndex = getCorrectAnswerIndex(question);

    if (correctIndex !== null) {
      return selectedIndex >= 0 && selectedIndex === correctIndex;
    }

    return normalizeAnswer(selected) ===
      normalizeAnswer(question.correctAnswer);
  };

  const questions: Question[] = Array.isArray(result?.questions)
    ? result.questions.filter(
        (question): question is Question =>
          !!question &&
          typeof question === "object" &&
          typeof question.question === "string"
      )
    : [];

  const score = questions.reduce(
    (total, question, index) =>
      total +
      (answers[index] && isCorrect(question, answers[index]) ? 1 : 0),
    0
  );

  const answeredCount = Object.values(answers).filter(
    (answer) => answer.trim().length > 0
  ).length;

  const handleSubmit = async () => {
    if (answeredCount < questions.length) {
      Alert.alert(
        tr ? "Eksik cevap" : "Missing answers",
        tr
          ? "Lütfen tüm soruları cevapla."
          : "Please answer all questions."
      );
      return;
    }

    if (mode === "summary" || questions.length === 0) {
      setSubmitted(true);
      return;
    }

    const userId = auth.currentUser?.uid;

    if (!userId) {
      Alert.alert(
        tr ? "Oturum bulunamadı" : "User session not found",
        tr
          ? "Test sonucu kaydedilemedi. Lütfen tekrar giriş yap."
          : "The test result could not be saved. Please sign in again."
      );
      setSubmitted(true);
      return;
    }

    setSavingResult(true);

    try {
      const savedQuestions: PracticeSessionQuestionInput[] =
        questions.map((question, index) => {
          const options = Array.isArray(question.options)
            ? question.options.map((option) => String(option ?? ""))
            : [];

          const correctAnswerIndex =
            getCorrectAnswerIndex(question);

          if (correctAnswerIndex === null) {
            throw new Error(
              tr
                ? `${index + 1}. sorunun doğru cevabı belirlenemedi.`
                : `The correct answer for question ${index + 1} could not be determined.`
            );
          }

          const selectedAnswerIndex = options.findIndex(
            (option) => option === answers[index]
          );

          if (selectedAnswerIndex < 0) {
            throw new Error(
              tr
                ? `${index + 1}. sorunun seçilen cevabı bulunamadı.`
                : `The selected answer for question ${index + 1} could not be found.`
            );
          }

          return {
            id: `grammar_${examId}_${index + 1}`,
            examId,
            question: question.question,
            options,
            correctAnswer: correctAnswerIndex,
            explanation: String(question.explanation ?? ""),
            selectedAnswer: selectedAnswerIndex,
            isCorrect: selectedAnswerIndex === correctAnswerIndex,
            order: index,
          } as PracticeSessionQuestionInput;
        });

      const safeTopic = topic
        .trim()
        .replace(/[^a-zA-Z0-9_-]+/g, "_");

      await learningService.savePracticeSession(
        userId,
        {
          examId,
          module: "GRAMMAR",
          activityId: `GRAMMAR_${safeTopic}_${mode}`,
          activityTitle: `${topic} - ${
            mode === "practice"
              ? "Kendimi denemek"
              : "Sınav formatı"
          }`,
          totalQuestions: questions.length,
          correctAnswers: score,
          wrongAnswers: questions.length - score,
          score: Math.round(
            (score / questions.length) * 100
          ),
          sourceType: "AI_GENERATED",
        },
        savedQuestions
      );
    } catch (error: unknown) {
      const message =
        error instanceof Error
          ? error.message
          : tr
            ? "Test sonucu kaydedilemedi."
            : "The test result could not be saved.";

      Alert.alert(
        tr ? "Kayıt hatası" : "Save error",
        message
      );
    } finally {
      setSavingResult(false);
      setSubmitted(true);
    }
  };

  return (
    <ScrollView
      style={{ flex: 1, backgroundColor: colors.background }}
      contentContainerStyle={{ padding: 22, paddingBottom: 45 }}
      keyboardShouldPersistTaps="handled"
    >

      <Pressable onPress={onBack} style={{ marginBottom: 25 }}> 
        <Text style={{ color: colors.accent, fontSize: 16 }}>
          ‹ {tr ? "Geri" : "Back"}
        </Text>
      </Pressable>

      <Text
        style={{
          color: colors.accent,
          fontSize: 12,
          letterSpacing: 2,
          fontWeight: "700",
        }}
      >
        ACADEMIC ENGLISH
      </Text>

      <Text
        style={{
          ...styles.text,
          fontSize: 30,
          fontWeight: "bold",
          marginTop: 12,
        }}
      >
        Grammar
      </Text>

      <Text style={{ ...styles.muted, lineHeight: 22, marginTop: 8 }}>
        {tr
          ? "Konuyu öğren, kendini dene ve seçtiğin sınava uygun sorular çöz."
          : "Learn the topic, test yourself and practice with exam-style questions."}
      </Text>

            <View
        style={[
          styles.card,
          {
            padding: 12,
            marginTop: 10,
          },
        ]}
      >
        <Text style={{ ...styles.text, fontWeight: "bold" }}>
          {tr ? "Seçili sınav" : "Selected exam"}
        </Text>

        <Text style={{ ...styles.muted, marginTop: 5 }}>
          {examNames[examId]}
        </Text>
      </View>



      <View style={styles.card}>
        <Text
          style={{
            ...styles.text,
            fontWeight: "bold",
            marginTop: 20,
            marginBottom: 9,
          }}
        >
          {tr ? "Grammar konusu seç" : "Choose a Grammar topic"}
        </Text>

        <Pressable
          onPress={() => setTopicOpen((previous) => !previous)}
          style={{
            backgroundColor: colors.background,
            borderWidth: 1,
            borderColor: colors.primary,
            borderRadius: 10,
            padding: 14,  //konu listesi aç kutusu 
            flexDirection: "row",
            justifyContent: "space-between",
            alignItems: "center",
          }}
        >
          <Text
            style={{
              color: topic ? colors.text : "#8292B3",
              flex: 1,
              marginRight: 10,
            }}
          >
            {topic || (tr ? "Konu listesini aç" : "Open topic list")}
          </Text>

          <Text style={{ color: colors.accent, fontSize: 16 }}> 
            {topicOpen ? "⌃" : "⌄"}
          </Text>
        </Pressable>

        {topicOpen && (
          <View
            style={{
              marginTop: 10,
              backgroundColor: colors.background,
              borderRadius: 10,
              borderWidth: 1, //Kenarlık kalınlığı
              borderColor: colors.border,
              overflow: "hidden",
            }}
          >
            <ScrollView
              nestedScrollEnabled
              style={{ maxHeight: 390 }}
              keyboardShouldPersistTaps="handled"
            >
              {grammarTopicGroups.map((group) => (
                <View key={group.category}>
                  <View
                    style={{
                      backgroundColor: colors.cardLight,
                      padding: 16, //tenses-all 12 tenses kutusu
                      borderBottomWidth: 1,
                      borderBottomColor: colors.borderLight,
                    }}
                  >
                    <Text
                      style={{
                        color: colors.accent,
                        fontWeight: "bold",
                        fontSize: 12, //tenses-all 12 tenses yazısı
                        letterSpacing: 0.5,
                      }}
                    >
                      {group.category}
                    </Text>
                  </View>

                  {group.topics.map((item) => (
                    <Pressable
                      key={item}
                      onPress={() => {
                        setTopic(item);
                        setTopicOpen(false);
                        setResult(null);
                        setAnswers({});
                        setSubmitted(false);
                      }}
                      style={{
                        padding: 13, //açılan menüdeki grammer konuları
                        borderBottomWidth: 1,
                        borderBottomColor: colors.cardLight,
                        backgroundColor:
                          topic === item ? "#354F82" : "transparent",
                        flexDirection: "row",
                        alignItems: "center",
                        justifyContent: "space-between",
                      }}
                    >
                      <Text
                        style={{
                          color: colors.text,
                          flex: 1,
                          marginRight: 8,
                        }}
                      >
                        {item}
                      </Text>

                      {topic === item && (
                        <Text style={{ color: colors.success }}>✓</Text>
                      )}
                    </Pressable>
                  ))}
                </View>
              ))}
            </ScrollView>
          </View>
        )}
      </View>

      <Pressable
        style={[styles.button, loading && { opacity: 0.6 }]}
        disabled={loading}
        onPress={() => generate("summary")}
      >
        <Text style={{ ...styles.text, fontWeight: "bold" }}>
          {tr ? "▤  Konu özeti ve anlatımı" : "▤  Topic summary"}
        </Text>
      </Pressable>

      <Pressable
        style={[
          styles.button,
          { backgroundColor: colors.cardLight },
          loading && { opacity: 0.6 },
        ]}
        disabled={loading}
        onPress={() => generate("practice")}
      >
        <Text style={{ ...styles.text, fontWeight: "bold" }}>
          {tr ? "◎  Kendimi denemek istiyorum" : "◎  Test myself"}
        </Text>
      </Pressable>

      <Pressable
        style={[
          styles.button,
          { backgroundColor: colors.cardLight },
          loading && { opacity: 0.6 },
        ]}
        disabled={loading}
        onPress={() => generate("exam")}
      >
        <Text style={{ ...styles.text, fontWeight: "bold" }}>
          {tr
            ? "▧  Sınav formatında test oluştur"
            : "▧  Create an exam-style test"}
        </Text>
      </Pressable>

      {loading && (
        <View style={{ alignItems: "center", marginTop: 25 }}>
          <ActivityIndicator size="large" color={colors.accent} />
          <Text style={{ ...styles.muted, marginTop: 10 }}>
            {tr
              ? "Yapay zekâ içeriği hazırlıyor..."
              : "AI is preparing your content..."}
          </Text>
        </View>
      )}

      {result && (
        <View style={{ ...styles.card, marginTop: 25 }}>
          <Text
            style={{
              ...styles.text,
              fontSize: 21,
              fontWeight: "bold",
            }}
          >
            {result.title || (tr ? "Öğrenme içeriği" : "Learning content")}
          </Text>

          {!!result.explanation && (
            <Text
              style={{
                ...styles.muted,
                lineHeight: 24,
                marginTop: 14,
              }}
            >
              {result.explanation}
            </Text>
          )}

          {!!result.examples?.length && (
            <View style={{ marginTop: 18 }}>
              <Text
                style={{
                  ...styles.text,
                  fontWeight: "bold",
                  fontSize: 17,
                }}
              >
                {tr ? "Örnekler" : "Examples"}
              </Text>

              {result.examples.map((example, index) => (
                <View
                  key={index}
                  style={{
                    marginTop: 12,
                    padding: 12,
                    backgroundColor: colors.background,
                    borderRadius: 10,
                  }}
                >
                  <Text style={styles.text}>
                    {String(example?.english ?? "")}
                  </Text>

                  <Text style={{ ...styles.muted, marginTop: 5 }}>
                    {String(example?.turkish ?? "")}
                  </Text>
                </View>
              ))}
            </View>
          )}

          {!!questions.length && (
            <View style={{ marginTop: 20 }}>
              <Text
                style={{
                  ...styles.text,
                  fontSize: 18,
                  fontWeight: "bold",
                }}
              >
                {mode === "summary"
                  ? tr
                    ? "Sorular"
                    : "Questions"
                  : "Test"}
              </Text>

              {questions.map((question, index) => {
                const options = Array.isArray(question.options)
                  ? question.options
                  : [];

                return (
                  <View
                    key={index}
                    style={{
                      borderTopWidth: 1,
                      borderTopColor: colors.border,
                      paddingTop: 16,
                      marginTop: 16,
                    }}
                  >
                    <Text
                      style={{
                        ...styles.text,
                        fontWeight: "bold",
                        lineHeight: 23,
                      }}
                    >
                      {index + 1}. {String(question.question ?? "")}
                    </Text>

                    {options.map((option, optionIndex) => {
                      const optionText = String(option ?? "");
                      const selected = answers[index] === optionText;
                      const correct =
                        submitted && isCorrect(question, optionText);
                      const wrong =
                        submitted &&
                        selected &&
                        !isCorrect(question, optionText);

                      return (
                        <Pressable
                          key={optionIndex}
                          disabled={submitted}
                          onPress={() =>
                            setAnswers((previous) => ({
                              ...previous,
                              [index]: optionText,
                            }))
                          }
                          style={{
                            padding: 12,
                            borderRadius: 9,
                            marginTop: 8,
                            backgroundColor: correct
                              ? "#245B48"
                              : wrong
                                ? "#713C4A"
                                : selected
                                  ? "#354F82" //henüz testi bitirmeden seçtiği cevabın mavi arka plan rengi
                                  : colors.cardLight,
                            borderWidth: selected || correct ? 1 : 0,
                            borderColor: colors.accent,
                          }}
                        >
                          <Text style={styles.text}>{optionText}</Text>
                        </Pressable>
                      );
                    })}

                    {submitted && (
                      <View style={{ marginTop: 10 }}>
                        <Text
                          style={{
                            color: isCorrect(
                              question,
                              answers[index] || ""
                            )
                              ? colors.success
                              : colors.danger,
                            fontWeight: "bold",
                          }}
                        >
                          {isCorrect(question, answers[index] || "")
                            ? tr
                              ? "Doğru!"
                              : "Correct!"
                            : `${tr ? "Doğru cevap:" : "Correct answer:"} ${String(question.correctAnswer ?? "Belirtilmemiş")}`}
                        </Text>

                        <Text
                          style={{
                            ...styles.muted,
                            lineHeight: 21,
                            marginTop: 5,
                          }}
                        >
                          {String(question.explanation ?? "")}
                        </Text>
                      </View>
                    )}
                  </View>
                );
              })}

              {!submitted && (
                <>
                  <Text
                    style={{
                      ...styles.muted,
                      marginTop: 15,
                      textAlign: "center",
                    }}
                  >
                    {tr
                      ? `Cevaplanan soru: ${answeredCount} / ${questions.length}`
                      : `Answered: ${answeredCount} / ${questions.length}`}
                  </Text>

                  <Pressable
                    style={[
                      styles.button,
                      (answeredCount < questions.length ||
                        savingResult) && {
                        opacity: 0.55,
                      },
                    ]}
                    disabled={savingResult}
                    onPress={handleSubmit}
                  >
                    {savingResult ? (
                      <ActivityIndicator color={colors.text} />
                    ) : (
                      <Text style={{ ...styles.text, fontWeight: "bold" }}>
                        {tr
                          ? "Testi bitir ve cevapları kontrol et"
                          : "Submit and check answers"}
                      </Text>
                    )}
                  </Pressable>
                </>
              )}

              {submitted && (
                <View
                  style={{
                    marginTop: 18,
                    padding: 16,
                    backgroundColor: colors.background,
                    borderRadius: 12,
                    alignItems: "center",
                  }}
                >
                  <Text style={{ color: colors.accent, fontSize: 13 }}>
                    {tr ? "TEST SONUCUN" : "YOUR TEST RESULT"}
                  </Text>

                  <Text
                    style={{
                      ...styles.text,
                      fontSize: 26,
                      fontWeight: "bold",
                      marginTop: 7,
                    }}
                  >
                    {score} / {questions.length}
                  </Text>

                  <Text style={{ ...styles.muted, marginTop: 5 }}>
                    {tr
                      ? `${Math.round((score / questions.length) * 100)}% başarı`
                      : `${Math.round((score / questions.length) * 100)}% score`}
                  </Text>

                  <Pressable
                    style={[styles.button, { width: "100%" }]}
                    onPress={() => generate(mode)}
                  >
                    <Text style={{ ...styles.text, fontWeight: "bold" }}>
                      {tr ? "Yeni test oluştur" : "Create another test"}
                    </Text>
                  </Pressable>
                </View>
              )}
            </View>
          )}

          {!!result.studyAdvice && (
            <Text
              style={{
                ...styles.muted,
                lineHeight: 22,
                marginTop: 20,
              }}
            >
              {tr ? "Çalışma önerisi: " : "Study advice: "}
              {result.studyAdvice}
            </Text>
          )}
        </View>
      )}
    </ScrollView>
  );
}
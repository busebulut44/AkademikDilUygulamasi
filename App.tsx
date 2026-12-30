import React, { useEffect, useRef, useState } from "react";
import { onAuthStateChanged } from "firebase/auth";
import { doc, updateDoc } from "firebase/firestore";

import { authService, moduleService, learningService } from "./src/services";
import { auth, db } from "./src/config/firebase";
import ProgressHistoryScreen from "./src/screens/ProgressHistoryScreen";
import ModulesScreen from "./src/screens/ModulesScreen";
import VocabularyScreen from "./src/screens/VocabularyScreen";
import ReadingScreen from "./src/screens/ReadingScreen";
import ListeningScreen from "./src/screens/ListeningScreen";
import WritingScreen from "./src/screens/WritingScreen";
import PracticeScreen from "./src/screens/PracticeScreen";
import GrammarScreen from "./src/screens/GrammarScreen";

import type {
  ExamId,
  Language,
  ProgressSummary,
  YokdilField,
  DailyReview,
  EnglishLevel,
} from "./src/types";

import type {
  ListeningProgress,
  ListeningSessionInput,
} from "./src/screens/ListeningScreen";

import {
  View,
  Text,
  TextInput,
  Pressable,
  ScrollView,
  SafeAreaView,
  StyleSheet,
  KeyboardAvoidingView,
  Platform,
  Alert,
  Linking,
  ActivityIndicator,
} from "react-native";

import { StatusBar } from "expo-status-bar";

type Screen = //Uygulamada hangi ekranın açık olduğunu belirleyen bir TypeScript türü.
  | "welcome"
  | "login"
  | "register"
  | "forgot"
  | "home"
  | "modules"
  | "vocabulary"
  | "grammar"
  | "reading"
  | "listening"
  | "writing"
  | "practice"
  | "profile"
  | "progressHistory";

type InputFieldProps = {
  label: string;
  placeholder: string;
  value: string;
  onChangeText: (value: string) => void;
  secure?: boolean;
  keyboardType?: "default" | "email-address";
  showPassword?: boolean;
  onTogglePassword?: () => void;
  language: Language;
};

type LearningCard = {
  icon: string;
  title: string;
  desc: string;
  target?: Screen;
  disabled?: boolean;
};

const exams: { id: ExamId; label: string }[] = [
  { id: "YDS", label: "YDS" },
  { id: "YOKDIL", label: "YÖKDİL" },
  { id: "IELTS", label: "IELTS" },
  { id: "TOEFL", label: "TOEFL" },
  { id: "YKS_DIL", label: "YKS-DİL" },
  { id: "GENERAL", label: "General English" },
];

const yokdilFields: {
  id: YokdilField;
  label: string;
  englishLabel: string;
}[] = [
  {
    id: "SCIENCE",
    label: "Fen Bilimleri",
    englishLabel: "Science",
  },
  {
    id: "HEALTH",
    label: "Sağlık Bilimleri",
    englishLabel: "Health Sciences",
  },
  {
    id: "SOCIAL",
    label: "Sosyal Bilimler",
    englishLabel: "Social Sciences",
  },
];
//level
const availableLevels: EnglishLevel[] = [
  "A1",
  "A2",
  "B1",
  "B2",
  "C1",
];

type AppIconName =
  | "puzzle"
  | "dictionary"
  | "book"
  | "headphones"
  | "pencil"
  | "target"
  | "chat"
  | "home"
  | "profile";

function AppIcon({
  name,
  size = 28,
}: {
  name: AppIconName | string;
  size?: number;
}) {
  const blue = "#79A5FF";
  const stroke = Math.max(2, size * 0.075);

  if (name === "profile") {
    return (
      <View style={{ width: size, height: size, alignItems: "center", justifyContent: "center" }}>
        <View style={{ width: size * 0.29, height: size * 0.29, borderRadius: size, backgroundColor: blue, marginBottom: size * 0.07 }} />
        <View style={{ width: size * 0.72, height: size * 0.40, borderTopLeftRadius: size * 0.42, borderTopRightRadius: size * 0.42, borderBottomLeftRadius: size * 0.12, borderBottomRightRadius: size * 0.12, backgroundColor: blue }} />
      </View>
    );
  }

  if (name === "puzzle") {
    return (
      <View style={{ width: size, height: size, alignItems: "center", justifyContent: "center" }}>
        <View style={{ width: size * 0.62, height: size * 0.62, borderWidth: stroke, borderColor: blue, borderRadius: size * 0.12 }} />
        <View style={{ position: "absolute", top: size * 0.02, left: size * 0.40, width: size * 0.22, height: size * 0.22, borderRadius: size, backgroundColor: blue }} />
        <View style={{ position: "absolute", right: size * 0.02, top: size * 0.40, width: size * 0.22, height: size * 0.22, borderRadius: size, backgroundColor: blue }} />
        <View style={{ position: "absolute", bottom: size * 0.02, left: size * 0.40, width: size * 0.22, height: size * 0.22, borderRadius: size, backgroundColor: blue }} />
      </View>
    );
  }

  if (name === "headphones") {
    return (
      <View style={{ width: size, height: size, alignItems: "center", justifyContent: "center" }}>
        <View style={{ position: "absolute", top: size * 0.12, width: size * 0.70, height: size * 0.62, borderTopWidth: stroke, borderLeftWidth: stroke, borderRightWidth: stroke, borderColor: blue, borderTopLeftRadius: size * 0.42, borderTopRightRadius: size * 0.42 }} />
        <View style={{ position: "absolute", left: size * 0.09, top: size * 0.48, width: size * 0.20, height: size * 0.34, borderRadius: size * 0.08, backgroundColor: blue }} />
        <View style={{ position: "absolute", right: size * 0.09, top: size * 0.48, width: size * 0.20, height: size * 0.34, borderRadius: size * 0.08, backgroundColor: blue }} />
      </View>
    );
  }

  if (name === "book") {
    return (
      <View style={{ width: size, height: size, flexDirection: "row", alignItems: "center", justifyContent: "center" }}>
        <View style={{ width: size * 0.39, height: size * 0.67, borderWidth: stroke, borderColor: blue, borderTopLeftRadius: size * 0.10, borderBottomLeftRadius: size * 0.10, borderTopRightRadius: size * 0.04, borderBottomRightRadius: size * 0.04 }} />
        <View style={{ width: size * 0.39, height: size * 0.67, borderWidth: stroke, borderColor: blue, borderTopLeftRadius: size * 0.04, borderBottomLeftRadius: size * 0.04, borderTopRightRadius: size * 0.10, borderBottomRightRadius: size * 0.10 }} />
      </View>
    );
  }

  if (name === "dictionary") {
    return (
      <View style={{ width: size * 0.70, height: size * 0.78, borderWidth: stroke, borderColor: blue, borderRadius: size * 0.08, justifyContent: "space-evenly", paddingLeft: size * 0.16, paddingRight: size * 0.08 }}>
        <View style={{ position: "absolute", left: size * 0.13, top: 0, bottom: 0, width: stroke, backgroundColor: blue }} />
        <View style={{ height: stroke, backgroundColor: blue, width: "78%" }} />
        <View style={{ height: stroke, backgroundColor: blue, width: "65%" }} />
        <View style={{ height: stroke, backgroundColor: blue, width: "78%" }} />
      </View>
    );
  }

  if (name === "target") {
    return (
      <View style={{ width: size * 0.76, height: size * 0.76, borderRadius: size, borderWidth: stroke, borderColor: blue, alignItems: "center", justifyContent: "center" }}>
        <View style={{ width: size * 0.43, height: size * 0.43, borderRadius: size, borderWidth: stroke, borderColor: blue, alignItems: "center", justifyContent: "center" }}>
          <View style={{ width: size * 0.14, height: size * 0.14, borderRadius: size, backgroundColor: blue }} />
        </View>
      </View>
    );
  }

  if (name === "chat") {
    return (
      <View style={{ width: size * 0.78, height: size * 0.58, borderWidth: stroke, borderColor: blue, borderRadius: size * 0.15, justifyContent: "center", alignItems: "center" }}>
        <View style={{ width: size * 0.42, height: stroke, backgroundColor: blue, marginVertical: size * 0.035 }} />
        <View style={{ width: size * 0.30, height: stroke, backgroundColor: blue, marginVertical: size * 0.035 }} />
      </View>
    );
  }

  if (name === "pencil") {
    return <Text style={{ color: blue, fontSize: size * 0.95, fontWeight: "600" }}>✎</Text>;
  }

  return <Text style={{ color: blue, fontSize: size * 0.95, fontWeight: "600" }}>⌂</Text>;
}

function InputField({
  label,
  placeholder,
  value,
  onChangeText,
  secure = false,
  keyboardType = "default",
  showPassword = false,
  onTogglePassword,
  language,
}: InputFieldProps) {
  return (
    <View style={styles.inputGroup}>
      <Text style={styles.inputLabel}>{label}</Text>

      <View style={styles.inputWrapper}>
        <TextInput
          style={styles.input}
          placeholder={placeholder}
          placeholderTextColor="#8292B3"
          value={value}
          onChangeText={onChangeText}
          secureTextEntry={secure && !showPassword}
          keyboardType={keyboardType}
          autoCapitalize={
            keyboardType === "email-address" ? "none" : "sentences"
          }
          autoCorrect={false}
          blurOnSubmit={false}
          returnKeyType="next"
        />

        {secure && (
          <Pressable onPress={onTogglePassword} hitSlop={8}>
            <Text style={styles.showPassword}>
              {language === "tr"
                ? showPassword
                  ? "GİZLE"
                  : "GÖSTER"
                : showPassword
                  ? "HIDE"
                  : "SHOW"}
            </Text>
          </Pressable>
        )}
      </View>
    </View>
  );
}

export default function App() {
  const [screen, setScreen] = useState<Screen>("welcome");

  const [name, setName] = useState("");
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [confirmPassword, setConfirmPassword] = useState("");

  const [showPassword, setShowPassword] = useState(false);
  const [userId, setUserId] = useState("");
  const [language, setLanguage] = useState<Language>("tr");
  const [authChecking, setAuthChecking] = useState(true);

// Kullanıcının giriş öncesinde seçtiği dili korur.
const preferredLanguageRef = useRef<Language | null>(null);
  const t = (english: string, turkish: string) =>
    language === "tr" ? turkish : english;

  const [selectedExam, setSelectedExam] = useState<ExamId>("YDS");
  const [selectedModules, setSelectedModules] = useState<ExamId[]>(["YDS"]);

  const [selectedYokdilFields, setSelectedYokdilFields] = useState<
    YokdilField[]
  >([]);

  const [userLevel, setUserLevel] = useState<EnglishLevel>("A1");
  const [levelSaving, setLevelSaving] = useState(false);

  const [activeTab, setActiveTab] = useState("Home");

  const [listeningExercises, setListeningExercises] =
    useState<Awaited<ReturnType<typeof learningService.getListening>>>([]);

  const [listeningLoading, setListeningLoading] = useState(false);

  const [progressSummary, setProgressSummary] =
    useState<ProgressSummary | null>(null);

  const [dailyReview, setDailyReview] = useState<DailyReview | null>(null);
  const [dailyReviewLoading, setDailyReviewLoading] = useState(false);

  // --------------------------------------------------
  // FIREBASE OTOMATİK OTURUM KONTROLÜ
  // --------------------------------------------------

  useEffect(() => {
    let cancelled = false;

    const unsubscribe = onAuthStateChanged(auth, async (firebaseUser) => {
      if (cancelled) return;

      if (!firebaseUser) {
        setUserId("");
        setName("");
        setEmail("");
        setPassword("");
        setConfirmPassword("");
        setShowPassword(false);
        setUserLevel("A1");
        setSelectedExam("YDS");
        setSelectedModules(["YDS"]);
        setSelectedYokdilFields([]);
        setListeningExercises([]);
        setProgressSummary(null);
        setDailyReview(null);
        setActiveTab("Home");
        setScreen("welcome");
        setAuthChecking(false);
        return;
      }

      try {
        const user = await authService.getCurrentUser();

        if (cancelled) return;

        if (!user) {
          setUserId("");
          setScreen("welcome");
          return;
        }

        setUserId(user.id);
        setName(user.name || "");
        setEmail(user.email || firebaseUser.email || "");

        setSelectedExam(user.selectedExam || "YDS");

        setSelectedModules(
          user.selectedModules?.length
            ? user.selectedModules
            : [user.selectedExam || "YDS"]
        );

        setSelectedYokdilFields(
          Array.isArray(user.yokdilFields) ? user.yokdilFields : []
        );

        setUserLevel(
          availableLevels.includes(user.level as EnglishLevel)
            ? (user.level as EnglishLevel)
            : "A1"
        );

        setLanguage(
          preferredLanguageRef.current ??
          (user.language === "en" ? "en" : "tr")
        );

        setPassword("");
        setConfirmPassword("");
        setShowPassword(false);
        setActiveTab("Home");
        setScreen("home");
      } catch (error) {
        console.error("Automatic session loading error:", error);

        if (!cancelled) {
          Alert.alert(
            "Oturum Hatası",
            "Kullanıcı bilgileri yüklenemedi. İnternet bağlantını kontrol edip tekrar dene."
          );
        }
      } finally {
        if (!cancelled) {
          setAuthChecking(false);
        }
      }
    });

    return () => {
      cancelled = true;
      unsubscribe();
    };
  }, []);

  // --------------------------------------------------
  // FIRESTORE KULLANICI TERCİHLERİ
  // --------------------------------------------------

  const saveUserPreference = async (
    field: "language" | "yokdilFields",
    value: Language | YokdilField[]
  ) => {
    if (!userId) return;

    try {
      await updateDoc(doc(db, "users", userId), {
        [field]: value,
        updatedAt: new Date(),
      });
    } catch (error) {
      console.error(`${field} preference save error:`, error);

      Alert.alert(
        t("Save Error", "Kayıt Hatası"),
        t(
          "Your preference could not be saved.",
          "Tercihin Firebase'e kaydedilemedi."
        )
      );
    }
  };

  const handleLanguageChange = (nextLanguage: Language) => {
    const previousLanguage = language;

    // Seçilen dili geçici olarak da koru.
    preferredLanguageRef.current = nextLanguage;

    setLanguage(nextLanguage);

    // Kullanıcı giriş yapmışsa tercihi Firebase'e kaydet.
    if (userId) {
      saveUserPreference("language", nextLanguage).catch(() => {
        setLanguage(previousLanguage);
        preferredLanguageRef.current = previousLanguage;
      });
    }
  };

  // --------------------------------------------------
  // SINAVA GÖRE ÖĞRENME MODÜLLERİ
  // --------------------------------------------------

  const getLearningCards = (): LearningCard[] => {
    const grammar: LearningCard = {
      icon: "puzzle",
      title: t("Grammar", "Dilbilgisi"),
      desc: t(
        "Learn grammar and solve exam-style questions.",
        "Dilbilgisi öğren ve sınav formatında sorular çöz."
      ),
      target: "grammar",
    };

    const vocabulary: LearningCard = {
      icon: "dictionary",
      title: t("Vocabulary", "Kelime Bilgisi"),
      desc: t(
        "Expand your academic vocabulary.",
        "Akademik kelime dağarcığını geliştir."
      ),
      target: "vocabulary",
    };

    const reading: LearningCard = {
      icon: "book",
      title: t("Reading", "Okuma"),
      desc: t(
        "Improve reading and comprehension skills.",
        "Okuma ve okuduğunu anlama becerilerini geliştir."
      ),
      target: "reading",
    };

    const listening: LearningCard = {
      icon: "headphones",
      title: t("Listening", "Dinleme"),
      desc: t(
        "Practice listening comprehension.",
        "Dinlediğini anlama pratiği yap."
      ),
      target: "listening",
    };

    const writing: LearningCard = {
      icon: "pencil",
      title: t("Writing", "Yazma"),
      desc: t(
        "Practice academic writing.",
        "Akademik yazma pratiği yap."
      ),
      target: "writing",
    };

    const practice: LearningCard = {
      icon: "target",
      title: t("Practice", "Alıştırma"),
      desc: t(
        "Solve exam-style questions.",
        "Sınav formatında sorular çöz."
      ),
      target: "practice",
    };

    const speaking: LearningCard = {
      icon: "chat",
      title: t("Speaking", "Konuşma"),
      desc: t(
        "Speaking module will be available in a future update.",
        "Konuşma modülü sonraki geliştirme aşamasında açılacak."
      ),
      disabled: true,
    };

    switch (selectedExam) {
      case "YDS":
      case "YOKDIL":
        return [reading, grammar, vocabulary, practice];

      case "IELTS":
      case "TOEFL":
        return [
          reading,
          listening,
          writing,
          speaking,
          grammar,
          vocabulary,
        ];

      case "YKS_DIL":
        return [reading, grammar, vocabulary, practice];

      case "GENERAL":
      default:
        return [
          reading,
          listening,
          writing,
          speaking,
          grammar,
          vocabulary,
          practice,
        ];
    }
  };

  // --------------------------------------------------
  // YÖKDİL ALAN SEÇİMİ - FIRESTORE KAYITLI
  // --------------------------------------------------

  const toggleYokdilField = (field: YokdilField) => {
    const nextFields = selectedYokdilFields.includes(field)
      ? selectedYokdilFields.filter((item) => item !== field)
      : [...selectedYokdilFields, field];

    setSelectedYokdilFields(nextFields);

    if (userId) {
      saveUserPreference("yokdilFields", nextFields);
    }
  };

  // --------------------------------------------------
  // LISTENING CONTENT
  // --------------------------------------------------

  useEffect(() => {
    if (screen !== "listening" || !userId) return;

    let cancelled = false;

    const loadListening = async () => {
      setListeningLoading(true);

      try {
        const data = await learningService.getListening(selectedExam);

        if (!cancelled) {
          setListeningExercises(data);
        }
      } catch (error: any) {
        if (!cancelled) {
          setListeningExercises([]);

          Alert.alert(
            t("Listening Error", "Dinleme Hatası"),
            error?.message ||
              t(
                "Listening content could not be loaded.",
                "Dinleme içerikleri yüklenemedi."
              )
          );
        }
      } finally {
        if (!cancelled) {
          setListeningLoading(false);
        }
      }
    };

    loadListening();

    return () => {
      cancelled = true;
    };
  }, [screen, selectedExam, userId]);

 // --------------------------------------------------
// HOME PROGRESS + DAILY REVIEW
// --------------------------------------------------

useEffect(() => {
  if (screen !== "home" || !userId) return;

  let cancelled = false;

  const loadHomeData = async () => {
    setDailyReviewLoading(true);

    try {
      const progress = await learningService.getProgress(userId);

      if (!cancelled) {
        setProgressSummary(progress);
      }

      let reviewData: DailyReview;

      if (
        selectedExam === "YOKDIL" &&
        selectedYokdilFields.length > 0
      ) {
        const fieldReviews = await Promise.all(
          selectedYokdilFields.map((field) =>
            learningService.getDailyReview(userId, selectedExam, field)
          )
        );

        const allWordIds = Array.from(
          new Set(fieldReviews.flatMap((item) => item.wordIds))
        );

        const allCompletedWordIds = Array.from(
          new Set(fieldReviews.flatMap((item) => item.completedWordIds))
        );

        reviewData = {
          userId,
          examId: selectedExam,
          wordIds: allWordIds,
          completedWordIds: allCompletedWordIds,
          date:
            fieldReviews[0]?.date ||
            new Date().toISOString().slice(0, 10),
        };
      } else {
        reviewData = await learningService.getDailyReview(
          userId,
          selectedExam
        );
      }

      if (!cancelled) {
        setDailyReview(reviewData);
      }
    } catch (error) {
      console.error("Home data loading error:", error);

      if (!cancelled) {
        setDailyReview(null);
      }
    } finally {
      if (!cancelled) {
        setDailyReviewLoading(false);
      }
    }
  };

  loadHomeData();

  return () => {
    cancelled = true;
  };
}, [screen, userId, selectedExam, selectedYokdilFields]);

  // --------------------------------------------------
  // AUTH - LOGIN
  // --------------------------------------------------

  const handleLogin = async () => {
    if (!email.trim() || !password) {
      Alert.alert(
        t("Missing information", "Eksik bilgi"),
        t(
          "Please enter your email and password.",
          "Lütfen e-posta adresini ve şifreni gir."
        )
      );
      return;
    }

    try {
      const selectedLanguage = preferredLanguageRef.current ?? language;

      const user = await authService.login(email.trim(), password);

      // Giriş öncesinde seçilen dili Firebase'e kaydet.
      try {
        await updateDoc(doc(db, "users", user.id), {
          language: selectedLanguage,
          updatedAt: new Date(),
        });
      } catch (error) {
        console.error("Language preference save error:", error);
      }

      preferredLanguageRef.current = selectedLanguage;

      setUserId(user.id);
      setName(user.name || "");
      setEmail(user.email || email.trim());

      setSelectedExam(user.selectedExam || "YDS");

      setSelectedModules(
        user.selectedModules?.length
          ? user.selectedModules
          : [user.selectedExam || "YDS"]
      );

      setSelectedYokdilFields(
        Array.isArray(user.yokdilFields) ? user.yokdilFields : []
      );

      setUserLevel(
        availableLevels.includes(user.level as EnglishLevel)
          ? (user.level as EnglishLevel)
          : "A1"
      );

      setLanguage(selectedLanguage);

      setPassword("");
      setConfirmPassword("");
      setShowPassword(false);
      setActiveTab("Home");
      setScreen("home");
    } catch (error: any) {
      let message = t(
        "Login failed. Please try again.",
        "Giriş başarısız. Lütfen tekrar dene."
      );

      switch (error?.code) {
        case "auth/invalid-email":
          message = t(
            "Please enter a valid email address.",
            "Geçerli bir e-posta adresi gir."
          );
          break;

        case "auth/user-not-found":
        case "auth/wrong-password":
        case "auth/invalid-credential":
          message = t(
            "Incorrect email or password.",
            "E-posta veya şifre hatalı."
          );
          break;

        case "auth/too-many-requests":
          message = t(
            "Too many attempts. Please try again later.",
            "Çok fazla deneme yapıldı. Daha sonra tekrar dene."
          );
          break;

        case "auth/network-request-failed":
          message = t(
            "Network error. Please check your internet connection.",
            "Bağlantı hatası. İnternetini kontrol et."
          );
          break;
      }

      Alert.alert(t("Login Error", "Giriş Hatası"), message);
    }
  };

  // --------------------------------------------------
  // AUTH - REGISTER
  // --------------------------------------------------

  const handleRegister = async () => {
    if (!name.trim() || !email.trim() || !password || !confirmPassword) {
      Alert.alert(
        t("Missing information", "Eksik bilgi"),
        t("Please fill in all fields.", "Lütfen tüm alanları doldur.")
      );
      return;
    }

    if (password.length < 6) {
      Alert.alert(
        t("Invalid password", "Geçersiz şifre"),
        t(
          "Password must be at least 6 characters.",
          "Şifre en az 6 karakter olmalıdır."
        )
      );
      return;
    }

    if (password !== confirmPassword) {
      Alert.alert(
        t("Password mismatch", "Şifreler eşleşmiyor"),
        t(
          "Your passwords do not match.",
          "Şifrelerin birbiriyle aynı değil."
        )
      );
      return;
    }

    try {
      const selectedLanguage =
        preferredLanguageRef.current ?? language;

      const user = await authService.register(
        name.trim(),
        email.trim(),
        password
      );

      await updateDoc(doc(db, "users", user.id), {
        language: selectedLanguage,
        updatedAt: new Date(),
      });

      preferredLanguageRef.current = selectedLanguage;
      setUserId(user.id);
      setName(user.name || name.trim());
      setEmail(user.email || email.trim());

      setSelectedExam(user.selectedExam || "YDS");

      setSelectedModules(
        user.selectedModules?.length
          ? user.selectedModules
          : [user.selectedExam || "YDS"]
      );

      setSelectedYokdilFields(
        Array.isArray(user.yokdilFields) ? user.yokdilFields : []
      );

      setUserLevel(
        availableLevels.includes(user.level as EnglishLevel)
          ? (user.level as EnglishLevel)
          : "A1"
      );

      setLanguage(selectedLanguage);

      setPassword("");
      setConfirmPassword("");
      setShowPassword(false);
      setActiveTab("Home");
      setScreen("home");

      Alert.alert(
        t("Success", "Başarılı"),
        t(
          "Your account has been created successfully.",
          "Hesabın başarıyla oluşturuldu."
        )
      );
    } catch (error: any) {
      let message = t(
        "Registration failed. Please try again.",
        "Kayıt başarısız. Lütfen tekrar dene."
      );

      switch (error?.code) {
        case "auth/email-already-in-use":
          message = t(
            "This email address is already registered.",
            "Bu e-posta adresi zaten kayıtlı."
          );
          break;

        case "auth/invalid-email":
          message = t(
            "Please enter a valid email address.",
            "Geçerli bir e-posta adresi gir."
          );
          break;

        case "auth/weak-password":
          message = t(
            "Your password is too weak. Use at least 6 characters.",
            "Şifren çok zayıf. En az 6 karakter kullan."
          );
          break;

        case "auth/network-request-failed":
          message = t(
            "Network error. Please check your internet connection.",
            "Bağlantı hatası. İnternetini kontrol et."
          );
          break;
      }

      Alert.alert(t("Registration Error", "Kayıt Hatası"), message);
    }
  };

  // --------------------------------------------------
  // FORGOT PASSWORD
  // --------------------------------------------------

  const handleForgot = async () => {
    if (!email.trim()) {
      Alert.alert(
        t("Email required", "E-posta gerekli"),
        t(
          "Please enter your email address.",
          "Lütfen e-posta adresini gir."
        )
      );
      return;
    }

    try {
      await authService.resetPassword(email.trim());

      Alert.alert(
        t("Password Recovery", "Şifre Kurtarma"),
        t(
          "If an account exists for this email, a password reset link has been sent.",
          "Bu e-posta ile kayıtlı bir hesap varsa şifre sıfırlama bağlantısı gönderildi."
        )
      );
    } catch (error: any) {
      let message = t(
        "Password reset failed. Please try again.",
        "Şifre sıfırlama başarısız. Lütfen tekrar dene."
      );

      switch (error?.code) {
        case "auth/invalid-email":
          message = t(
            "Please enter a valid email address.",
            "Geçerli bir e-posta adresi gir."
          );
          break;

        case "auth/user-not-found":
          message = t(
            "No account was found with this email address.",
            "Bu e-posta adresiyle kayıtlı hesap bulunamadı."
          );
          break;

        case "auth/network-request-failed":
          message = t(
            "Network error. Please check your internet connection.",
            "Bağlantı hatası. İnternetini kontrol et."
          );
          break;
      }

      Alert.alert(
        t("Password Recovery Error", "Şifre Kurtarma Hatası"),
        message
      );
    }
  };

  // --------------------------------------------------
  // LOGOUT
  // --------------------------------------------------

  const handleLogout = async () => {
    try {
      await authService.logout();

      // onAuthStateChanged oturumu kapatınca ekranı da welcome yapar.
      setUserId("");
      setName("");
      setEmail("");
      setPassword("");
      setConfirmPassword("");
      setShowPassword(false);
      setUserLevel("A1");
      setActiveTab("Home");
      setSelectedExam("YDS");
      setSelectedModules(["YDS"]);
      setSelectedYokdilFields([]);
      setListeningExercises([]);
      setListeningLoading(false);
      setProgressSummary(null);
      setDailyReview(null);
      setDailyReviewLoading(false);
      setScreen("welcome");
    } catch {
      Alert.alert(
        t("Logout Error", "Çıkış Hatası"),
        t(
          "Could not log out. Please try again.",
          "Çıkış yapılamadı. Lütfen tekrar dene."
        )
      );
    }
  };

  // --------------------------------------------------
  // PROFİL - SEVİYE KAYDETME
  // --------------------------------------------------

  const handleSaveUserLevel = async () => {
    if (!userId) {
      Alert.alert(
        t("Session Error", "Oturum Hatası"),
        t("User session not found.", "Kullanıcı oturumu bulunamadı.")
      );
      return;
    }

    try {
      setLevelSaving(true);

      await authService.updateUserLevel(userId, userLevel);

      Alert.alert(
        t("Success", "Başarılı"),
        t(
          `Your English level has been updated to ${userLevel}.`,
          `İngilizce seviyen ${userLevel} olarak güncellendi.`
        )
      );
    } catch (error: any) {
      Alert.alert(
        t("Save Error", "Kayıt Hatası"),
        error?.message ||
          t(
            "Your English level could not be saved.",
            "İngilizce seviyen kaydedilemedi."
          )
      );
    } finally {
      setLevelSaving(false);
    }
  };

  // --------------------------------------------------
  // NAVIGATION
  // --------------------------------------------------

  const openLearningScreen = (target: Screen) => {
    setScreen(target);

    setActiveTab(
      target === "practice"
        ? "Practice"
        : target === "home"
          ? "Home"
          : "Learn"
    );
  };

  const goToTab = (tab: string) => {
    setActiveTab(tab);

    if (tab === "Home") {
      setScreen("home");
    } else if (tab === "Learn") {
      setScreen("vocabulary");
    } else if (tab === "Practice") {
      setScreen("practice");
    } else if (tab === "Profile") {
      setScreen("profile");
    }
  };

  const handleModulesChange = (modules: ExamId[]) => {
    setSelectedModules(modules);

    if (modules.length > 0) {
      setSelectedExam(modules[0]);
    }
  };

  // --------------------------------------------------
  // FIREBASE MODULE INTEGRATION
  // --------------------------------------------------

  const handleSaveModules = async () => {
    try {
      if (!userId) {
        throw new Error("Kullanıcı oturumu bulunamadı.");
      }

      if (selectedModules.length === 0) {
        Alert.alert(
          t("Module required", "Sınav gerekli"),
          t(
            "Please select at least one exam.",
            "Lütfen en az bir sınav seç."
          )
        );
        return;
      }

      await moduleService.saveSelectedModules(userId, selectedModules);

      setSelectedExam(selectedModules[0]);
      setScreen("home");

      Alert.alert(
        t("Success", "Başarılı"),
        t(
          "Your exam selections have been saved.",
          "Sınav seçimlerin başarıyla kaydedildi."
        )
      );
    } catch (error: any) {
      Alert.alert(
        t("Save Error", "Kayıt Hatası"),
        error?.message ||
          t(
            "Your exam selections could not be saved.",
            "Sınav seçimlerin kaydedilemedi."
          )
      );
    }
  };

  const handleSelectExam = async (examId: ExamId) => {
    if (!selectedModules.includes(examId)) {
      return;
    }

    const previousExam = selectedExam;

    setSelectedExam(examId);

    try {
      await moduleService.setActiveExam(userId, examId);
    } catch (error: any) {
      setSelectedExam(previousExam);

      Alert.alert(
        t("Save Error", "Kayıt Hatası"),
        error?.message ||
          t(
            "Your active exam could not be saved.",
            "Aktif sınav seçimin kaydedilemedi."
          )
      );
    }
  };

  // --------------------------------------------------
  // LISTENING FIREBASE INTEGRATION
  // --------------------------------------------------

  const handleListeningSaveAnswer = async (
    questionId: string,
    selectedAnswer: number,
    isCorrect: boolean
  ) => {
    if (!userId) {
      throw new Error("Kullanıcı oturumu bulunamadı.");
    }

    const exercise = listeningExercises.find((item) =>
      item.questions.some((question) => question.id === questionId)
    );

    await learningService.saveAnswer(
      userId,
      questionId,
      selectedAnswer,
      isCorrect,
      {
        examId: selectedExam,
        module: "LISTENING",
        activityId: exercise?.id,
        activityTitle: exercise?.title || "Listening Practice",
        sourceType: "PUBLISHED",
      }
    );
  };

  const handleListeningLoadProgress = async (
    currentUserId: string,
    examId: ExamId
  ): Promise<ListeningProgress | null> => {
    if (!currentUserId) {
      throw new Error("Kullanıcı oturumu bulunamadı.");
    }

    return learningService.getListeningProgress(currentUserId, examId);
  };

  const handleListeningSaveProgress = async (
    currentUserId: string,
    progress: ListeningProgress
  ): Promise<void> => {
    if (!currentUserId) {
      throw new Error("Kullanıcı oturumu bulunamadı.");
    }

    await learningService.saveListeningProgress(currentUserId, progress);
  };

  const handleListeningSaveSession = async (
    currentUserId: string,
    session: ListeningSessionInput
  ): Promise<void> => {
    if (!currentUserId) {
      throw new Error("Kullanıcı oturumu bulunamadı.");
    }

    await learningService.saveActivitySession(currentUserId, {
      examId: session.examId,
      module: session.module,
      activityId: session.activityId,
      activityTitle: session.activityTitle,
      totalQuestions: session.totalQuestions,
      correctAnswers: session.correctAnswers,
      wrongAnswers: session.wrongAnswers,
      score: session.score,
      sourceType: session.sourceType,
    });
  };

  // --------------------------------------------------
  // REUSABLE COMPONENTS
  // --------------------------------------------------

  const PrimaryButton = ({
    title,
    onPress,
  }: {
    title: string;
    onPress: () => void;
  }) => (
    <Pressable
      style={({ pressed }) => [
        styles.primaryButton,
        pressed && styles.pressed,
      ]}
      onPress={onPress}
    >
      <Text style={styles.primaryButtonText}>{title}</Text>
    </Pressable>
  );

  const SecondaryButton = ({
    title,
    onPress,
  }: {
    title: string;
    onPress: () => void;
  }) => (
    <Pressable
      style={({ pressed }) => [
        styles.secondaryButton,
        pressed && styles.pressed,
      ]}
      onPress={onPress}
    >
      <Text style={styles.secondaryButtonText}>{title}</Text>
    </Pressable>
  );

  const Logo = () => (
    <View style={styles.logoContainer}>
      <View style={styles.logoIcon}>
        <Text style={styles.logoIconText}>A+</Text>
      </View>
      <Text style={styles.logoText}>ACADEMIC ENGLISH</Text>
    </View>
  );

  // --------------------------------------------------
  // WELCOME
  // --------------------------------------------------

  const renderWelcome = () => (
    <ScrollView
      contentContainerStyle={styles.welcomeContent}
      showsVerticalScrollIndicator={false}
    >
      <View style={styles.topBar}>
        <Text style={styles.brand}>ACADEMIC ENGLISH</Text>

        <View style={styles.levelBadge}>
          <Text style={styles.levelText}>A1 – C1</Text>
        </View>
      </View>

      <View style={styles.languagePicker}>
        <Pressable
          onPress={() => handleLanguageChange("tr")}
          style={[
            styles.languageButton,
            language === "tr" && styles.languageButtonActive,
          ]}
        >
          <Text
            style={[
              styles.languageButtonText,
              language === "tr" && styles.languageButtonTextActive,
            ]}
          >
            Türkçe
          </Text>
        </Pressable>

        <Pressable
          onPress={() => handleLanguageChange("en")}
          style={[
            styles.languageButton,
            language === "en" && styles.languageButtonActive,
          ]}
        >
          <Text
            style={[
              styles.languageButtonText,
              language === "en" && styles.languageButtonTextActive,
            ]}
          >
            English
          </Text>
        </Pressable>
      </View>

      <View style={styles.welcomeHero}>
        <Text style={styles.eyebrow}>
          {t(
            "WELCOME TO YOUR LEARNING JOURNEY",
            "ÖĞRENME YOLCULUĞUNA HOŞ GELDİN"
          )}
        </Text>

        <Text style={styles.welcomeTitle}>
          {t("Improve Your English,", "İngilizceni Geliştir,")}
        </Text>

        <Text style={styles.welcomeBlue}>
          {t("Build Your Future.", "Geleceğini İnşa Et.")}
        </Text>

        <Text style={styles.welcomeDescription}>
          {t(
            "Develop your English skills with personalized lessons, interactive exercises and smart learning tools.",
            "Kişiselleştirilmiş dersler, etkileşimli alıştırmalar ve akıllı öğrenme araçlarıyla İngilizceni geliştir."
          )}
        </Text>

        <View style={styles.successCircle}>
          <Text style={styles.successGrade}>A+</Text>
          <Text style={styles.successCaption}>
            {t("YOUR SUCCESS", "BAŞARIN")}
          </Text>
        </View>
      </View>

      <Text style={styles.sectionTitle}>
        {t("Explore Your Skills", "Becerilerini Keşfet")}
      </Text>

      <View style={styles.skillCard}>
        <Text style={styles.skillIcon}>🔤</Text>
        <Text style={styles.skillTitle}>
          {t("Vocabulary", "Kelime Bilgisi")}
        </Text>
        <Text style={styles.skillDescription}>
          {t("Learn new words every day.", "Her gün yeni kelimeler öğren.")}
        </Text>
      </View>

      <View style={styles.skillCard}>
        <Text style={styles.skillIcon}>🖊️</Text>
        <Text style={styles.skillTitle}>{t("Writing", "Yazma")}</Text>
        <Text style={styles.skillDescription}>
          {t("Improve your writing skills.", "Yazma becerilerini geliştir.")}
        </Text>
      </View>

      <View style={styles.skillCard}>
        <Text style={styles.skillIcon}>📖</Text>
        <Text style={styles.skillTitle}>{t("Reading", "Okuma")}</Text>
        <Text style={styles.skillDescription}>
          {t(
            "Practice reading and comprehension.",
            "Okuma ve anlama pratiği yap."
          )}
        </Text>
      </View>

      <View style={styles.welcomeButtons}>
        <PrimaryButton
          title={t("Log In", "Giriş Yap")}
          onPress={() => setScreen("login")}
        />

        <SecondaryButton
          title={t("Create Account", "Hesap Oluştur")}
          onPress={() => setScreen("register")}
        />
      </View>

      <Text style={styles.footer}>
        {t("Learn today. Succeed tomorrow.", "Bugün öğren. Yarın başar.")}
      </Text>
    </ScrollView>
  );

  // --------------------------------------------------
  // LOGIN
  // --------------------------------------------------

  const renderLogin = () => (
    <KeyboardAvoidingView
      style={styles.authWrapper}
      behavior={Platform.OS === "ios" ? "padding" : undefined}
    >
      <ScrollView
        contentContainerStyle={styles.authContent}
        keyboardShouldPersistTaps="always"
        keyboardDismissMode="none"
        showsVerticalScrollIndicator={false}
      >
        <Pressable
          onPress={() => setScreen("welcome")}
          style={styles.backButton}
        >
          <Text style={styles.backText}>{t("‹ Back", "‹ Geri")}</Text>
        </Pressable>

        <Logo />

        <Text style={styles.authTitle}>
          {t("Welcome Back!", "Tekrar Hoş Geldin!")}
        </Text>

        <Text style={styles.authDescription}>
          {t(
            "Continue your English learning journey.",
            "İngilizce öğrenme yolculuğuna devam et."
          )}
        </Text>

        <View style={styles.form}>
          <InputField
            language={language}
            label={t("Email Address", "E-posta Adresi")}
            placeholder={t("Enter your email", "E-posta adresini gir")}
            value={email}
            onChangeText={setEmail}
            keyboardType="email-address"
          />

          <InputField
            language={language}
            label={t("Password", "Şifre")}
            placeholder={t("Enter your password", "Şifreni gir")}
            value={password}
            onChangeText={setPassword}
            secure
            showPassword={showPassword}
            onTogglePassword={() =>
              setShowPassword((value) => !value)
            }
          />

          <Pressable
            style={styles.forgotLink}
            onPress={() => setScreen("forgot")}
          >
            <Text style={styles.forgotText}>
              {t("Forgot Password?", "Şifremi Unuttum?")}
            </Text>
          </Pressable>

          <PrimaryButton
            title={t("Log In", "Giriş Yap")}
            onPress={handleLogin}
          />
        </View>

        <View style={styles.authFooter}>
          <Text style={styles.footerQuestion}>
            {t("Don't have an account?", "Hesabın yok mu?")}
          </Text>

          <Pressable onPress={() => setScreen("register")}>
            <Text style={styles.footerLink}>
              {t("Create Account", "Hesap Oluştur")}
            </Text>
          </Pressable>
        </View>
      </ScrollView>
    </KeyboardAvoidingView>
  );

  // --------------------------------------------------
  // REGISTER
  // --------------------------------------------------

  const renderRegister = () => (
    <KeyboardAvoidingView
      style={styles.authWrapper}
      behavior={Platform.OS === "ios" ? "padding" : undefined}
    >
      <ScrollView
        contentContainerStyle={styles.authContent}
        keyboardShouldPersistTaps="always"
        keyboardDismissMode="none"
        showsVerticalScrollIndicator={false}
      >
        <Pressable
          onPress={() => setScreen("welcome")}
          style={styles.backButton}
        >
          <Text style={styles.backText}>{t("‹ Back", "‹ Geri")}</Text>
        </Pressable>

        <Logo />

        <Text style={styles.authTitle}>
          {t("Create Account", "Hesap Oluştur")}
        </Text>

        <Text style={styles.authDescription}>
          {t(
            "Start building your academic English skills.",
            "Akademik İngilizce becerilerini geliştirmeye başla."
          )}
        </Text>

        <View style={styles.form}>
          <InputField
            language={language}
            label={t("Full Name", "Ad Soyad")}
            placeholder={t("Enter your full name", "Adını ve soyadını gir")}
            value={name}
            onChangeText={setName}
          />

          <InputField
            language={language}
            label={t("Email Address", "E-posta Adresi")}
            placeholder={t("Enter your email", "E-posta adresini gir")}
            value={email}
            onChangeText={setEmail}
            keyboardType="email-address"
          />

          <InputField
            language={language}
            label={t("Password", "Şifre")}
            placeholder={t("Minimum 6 characters", "En az 6 karakter")}
            value={password}
            onChangeText={setPassword}
            secure
            showPassword={showPassword}
            onTogglePassword={() =>
              setShowPassword((value) => !value)
            }
          />

          <InputField
            language={language}
            label={t("Confirm Password", "Şifreyi Onayla")}
            placeholder={t(
              "Enter your password again",
              "Şifreni tekrar gir"
            )}
            value={confirmPassword}
            onChangeText={setConfirmPassword}
            secure
            showPassword={showPassword}
            onTogglePassword={() =>
              setShowPassword((value) => !value)
            }
          />

          <PrimaryButton
            title={t("Create Account", "Hesap Oluştur")}
            onPress={handleRegister}
          />
        </View>

        <View style={styles.authFooter}>
          <Text style={styles.footerQuestion}>
            {t("Already have an account?", "Zaten hesabın var mı?")}
          </Text>

          <Pressable onPress={() => setScreen("login")}>
            <Text style={styles.footerLink}>
              {t("Log In", "Giriş Yap")}
            </Text>
          </Pressable>
        </View>
      </ScrollView>
    </KeyboardAvoidingView>
  );

  // --------------------------------------------------
  // FORGOT PASSWORD
  // --------------------------------------------------

  const renderForgot = () => (
    <ScrollView
      contentContainerStyle={styles.authContent}
      keyboardShouldPersistTaps="always"
      keyboardDismissMode="none"
    >
      <Pressable
        onPress={() => setScreen("login")}
        style={styles.backButton}
      >
        <Text style={styles.backText}>
          {t("‹ Back to Login", "‹ Girişe Dön")}
        </Text>
      </Pressable>

      <Logo />

      <Text style={styles.authTitle}>
        {t("Forgot Password?", "Şifremi Unuttum?")}
      </Text>

      <Text style={styles.authDescription}>
        {t(
          "Enter your email address. We will help you recover your account.",
          "E-posta adresini gir. Hesabını kurtarmana yardımcı olacağız."
        )}
      </Text>

      <View style={styles.form}>
        <InputField
          language={language}
          label={t("Email Address", "E-posta Adresi")}
          placeholder={t("Enter your email", "E-posta adresini gir")}
          value={email}
          onChangeText={setEmail}
          keyboardType="email-address"
        />

        <PrimaryButton
          title={t("Reset Password", "Şifreyi Sıfırla")}
          onPress={handleForgot}
        />
      </View>
    </ScrollView>
  );

  // --------------------------------------------------
  // YÖKDİL FIELD SELECTOR
  // --------------------------------------------------

  const renderYokdilFieldSelector = () => {
    if (selectedExam !== "YOKDIL") return null;

    return (
      <View style={styles.yokdilCard}>
        <Text style={styles.yokdilTitle}>
          {t("Choose Your YÖKDİL Field", "YÖKDİL Alanını Seç")}
        </Text>

        <Text style={styles.yokdilDescription}>
          {t(
            "Select one or more fields for your YÖKDİL preparation.",
            "YÖKDİL çalışmalarında kullanacağın bir veya daha fazla alanı seç."
          )}
        </Text>

        <View style={styles.yokdilOptions}>
          {yokdilFields.map((field) => {
            const selected = selectedYokdilFields.includes(field.id);

            return (
              <Pressable
                key={field.id}
                onPress={() => toggleYokdilField(field.id)}
                style={[
                  styles.yokdilOption,
                  selected && styles.yokdilOptionSelected,
                ]}
              >
                <View style={styles.yokdilOptionTextContainer}>
                  <Text
                    style={[
                      styles.yokdilOptionTitle,
                      selected && styles.yokdilOptionTitleSelected,
                    ]}
                  >
                    {language === "tr"
                      ? field.label
                      : field.englishLabel}
                  </Text>
                </View>

                <View
                  style={[
                    styles.yokdilCheck,
                    selected && styles.yokdilCheckSelected,
                  ]}
                >
                  {selected && <Text style={styles.yokdilCheckText}>✓</Text>}
                </View>
              </Pressable>
            );
          })}
        </View>

        {selectedYokdilFields.length === 0 && (
          <Text style={styles.yokdilHint}>
            {t(
              "You have not selected a field yet.",
              "Henüz bir alan seçmedin."
            )}
          </Text>
        )}
      </View>
    );
  };

  // --------------------------------------------------
  // PROFILE
  // --------------------------------------------------

  const renderProfile = () => (
    <View style={styles.profileContainer}>
      <ScrollView
        contentContainerStyle={styles.profileContent}
        showsVerticalScrollIndicator={false}
      >
        <View style={styles.profileHeader}>
          <Pressable
            onPress={() => {
              setActiveTab("Home");
              setScreen("home");
            }}
            style={styles.profileBackButton}
          >
            <Text style={styles.profileBackText}>‹</Text>
          </Pressable>

          <View style={styles.profileHeaderText}>
            <Text style={styles.profilePageTitle}>
              {t("My Profile", "Profilim")}
            </Text>
            <Text style={styles.profilePageSubtitle}>
              {t(
                "Manage your learning preferences.",
                "Öğrenme tercihlerini yönet."
              )}
            </Text>
          </View>
        </View>

        <View style={styles.profileIdentityCard}>
          <View style={styles.profileAvatar}>
            <AppIcon name="profile" size={43} />
          </View>

          <View style={styles.profileIdentityInfo}>
            <Text style={styles.profileName}>
              {name || t("Student", "Öğrenci")}
            </Text>
            <Text style={styles.profileEmail}>{email}</Text>
          </View>
        </View>

        <View style={styles.profileSection}>
          <Text style={styles.profileSectionTitle}>
            {t("English Level", "İngilizce Seviyen")}
          </Text>

          <Text style={styles.profileSectionDescription}>
            {t(
              "Choose your current English level. Practice activities will be prepared according to this level.",
              "Mevcut İngilizce seviyeni seç. Alıştırmalar bu seviyeye göre hazırlanacak."
            )}
          </Text>

          <View style={styles.profileLevelGrid}>
            {availableLevels.map((level) => {
              const selected = userLevel === level;

              return (
                <Pressable
                  key={level}
                  onPress={() => setUserLevel(level)}
                  style={[
                    styles.profileLevelOption,
                    selected && styles.profileLevelOptionSelected,
                  ]}
                >
                  <Text
                    style={[
                      styles.profileLevelText,
                      selected && styles.profileLevelTextSelected,
                    ]}
                  >
                    {level}
                  </Text>

                  {selected && (
                    <Text style={styles.profileLevelCheck}>✓</Text>
                  )}
                </Pressable>
              );
            })}
          </View>

          <View style={styles.profileLevelInfo}>
            <Text style={styles.profileLevelInfoTitle}>
              {t("Selected Level", "Seçili Seviye")}
            </Text>

            <Text style={styles.profileLevelValue}>
              {userLevel}
            </Text>

            <Text style={styles.profileLevelInfoText}>
              {userLevel === "A1" && t("Beginner", "Başlangıç seviyesi")}
              {userLevel === "A2" && t("Elementary", "Temel seviye")}
              {userLevel === "B1" && t("Intermediate", "Orta seviye")}
              {userLevel === "B2" && t("Upper Intermediate", "Orta-üst seviye")}
              {userLevel === "C1" && t("Advanced", "İleri seviye")}
            </Text>
          </View>

          <Pressable
            style={[
              styles.profileSaveButton,
              levelSaving && styles.profileSaveButtonDisabled,
            ]}
            onPress={handleSaveUserLevel}
            disabled={levelSaving}
          >
            {levelSaving ? (
              <ActivityIndicator color="#FFFFFF" />
            ) : (
              <Text style={styles.profileSaveButtonText}>
                {t("Save Level", "Seviyeyi Kaydet")}
              </Text>
            )}
          </Pressable>
        </View>

        <View style={styles.profileSection}>
          <Text style={styles.profileSectionTitle}>
            {t("Learning Preferences", "Öğrenme Tercihleri")}
          </Text>

          <View style={styles.profileInfoRow}>
            <Text style={styles.profileInfoLabel}>
              {t("Active Exam", "Aktif Sınav")}
            </Text>
            <Text style={styles.profileInfoValue}>
              {exams.find((exam) => exam.id === selectedExam)?.label ||
                selectedExam}
            </Text>
          </View>

          {selectedExam === "YOKDIL" && (
            <View style={styles.profileInfoRow}>
              <Text style={styles.profileInfoLabel}>
                {t("YÖKDİL Fields", "YÖKDİL Alanları")}
              </Text>
              <Text style={styles.profileInfoValue}>
                {selectedYokdilFields.length > 0
                  ? selectedYokdilFields
                      .map(
                        (field) =>
                          yokdilFields.find((item) => item.id === field)
                            ?.label || field
                      )
                      .join(", ")
                  : t("Not selected", "Seçilmedi")}
              </Text>
            </View>
          )}

          <View style={styles.profileInfoRow}>
            <Text style={styles.profileInfoLabel}>
              {t("App Language", "Uygulama Dili")}
            </Text>
            <Text style={styles.profileInfoValue}>
              {language === "tr" ? "Türkçe" : "English"}
            </Text>
          </View>
        </View>

        <Pressable
          style={styles.profileHistoryButton}
          onPress={() => setScreen("progressHistory")}
        >
          <View style={styles.profileHistoryIcon}>
            <Text style={styles.profileHistoryIconText}>↗</Text>
          </View>

          <View style={styles.profileHistoryTextContainer}>
            <Text style={styles.profileHistoryTitle}>
              {t("My Progress History", "İlerleme Geçmişim")}
            </Text>

            <Text style={styles.profileHistoryDescription}>
              {t(
                "Review your completed practice sessions and results.",
                "Tamamladığın testleri ve sonuçlarını görüntüle."
              )}
            </Text>
          </View>

          <Text style={styles.profileHistoryArrow}>›</Text>
        </Pressable>

        <Pressable
          style={styles.profileLogoutButton}
          onPress={handleLogout}
        >
          <Text style={styles.profileLogoutText}>
            {t("Log Out", "Çıkış Yap")}
          </Text>
        </Pressable>
      </ScrollView>
    </View>
  );

  // --------------------------------------------------
  // HOME
  // --------------------------------------------------

  const renderHome = () => {
    const learningCards = getLearningCards();

    const totalDailyWords = dailyReview?.wordIds.length ?? 0;
    const completedDailyWords = dailyReview?.completedWordIds.length ?? 0;
    const remainingDailyWords = Math.max(
      0,
      totalDailyWords - completedDailyWords
    );

    return (
      <View style={styles.homeContainer}>
        <ScrollView
          contentContainerStyle={styles.homeContent}
          showsVerticalScrollIndicator={false}
        >
          <View style={styles.homeHeader}>
            <View>
              <Text style={styles.brand}>ACADEMIC ENGLISH</Text>

              <Text style={styles.greeting}>
                {t("Hello", "Merhaba")},{" "}
                {name || t("Student", "Öğrenci")}
              </Text>
            </View>

            <Pressable
              style={styles.profileButton}
              onPress={() => {
                setActiveTab("Profile");
                setScreen("profile");
              }}
            >
              <AppIcon name="profile" size={27} />
            </Pressable>
          </View>

          <View style={styles.homeHero}>
            <Text style={styles.eyebrow}>
              {t("YOUR LEARNING JOURNEY", "ÖĞRENME YOLCULUĞUN")}
            </Text>

            <Text style={styles.homeHeroTitle}>
              {t("Keep Learning.", "Öğrenmeye Devam Et.")}
            </Text>

            <Text style={styles.welcomeBlue}>
              {t("Keep Growing.", "Gelişmeye Devam Et.")}
            </Text>

            <Text style={styles.welcomeDescription}>
              {t(
                "Every word brings you one step closer to success.",
                "Her kelime seni başarıya bir adım daha yaklaştırır."
              )}
            </Text>

            <View style={styles.homeLevelBadge}>
              <Text style={styles.homeLevelBadgeText}>
                {t("Your level:", "Seviyen:")} {userLevel}
              </Text>
            </View>
          </View>

          <View style={styles.progressCard}>
            <Text style={styles.skillTitle}>
              {t("Your progress", "İlerlemen")}
            </Text>

            <Text style={styles.progressLine}>
              {t("Words learned today", "Bugün öğrenilen kelime")}:{" "}
              {progressSummary?.todayWordsReviewed ?? 0}/
              {progressSummary?.dailyGoal ?? 20}
            </Text>

            <Text style={styles.progressLine}>
              {t("Learned words", "Öğrenilen kelime")}:{" "}
              {progressSummary?.totalWordsLearned ?? 0}
            </Text>

            <Text style={styles.progressLine}>
              {t("Correct / wrong answers", "Doğru / yanlış cevap")}:{" "}
              {progressSummary?.correctAnswers ?? 0} /{" "}
              {progressSummary?.wrongAnswers ?? 0}
            </Text>
          </View>

          <View style={styles.sectionHeadingRow}>
            <Text style={styles.sectionTitle}>
              {t("Choose Your Exam", "Sınavını Seç")}
            </Text>

            <Pressable onPress={() => setScreen("modules")}>
              <Text style={styles.editModules}>
                {t("Edit", "Düzenle")}
              </Text>
            </Pressable>
          </View>

          <View style={styles.examGrid}>
            {exams
              .filter((exam) => selectedModules.includes(exam.id))
              .map((exam) => (
                <Pressable
                  key={exam.id}
                  onPress={() => handleSelectExam(exam.id)}
                  style={[
                    styles.examCard,
                    selectedExam === exam.id && styles.examSelected,
                  ]}
                >
                  <Text
                    style={[
                      styles.examText,
                      selectedExam === exam.id && styles.examTextSelected,
                    ]}
                  >
                    {exam.id === "GENERAL"
                      ? t("General English", "Genel İngilizce")
                      : exam.label}
                  </Text>

                  {selectedExam === exam.id && (
                    <Text style={styles.examCheck}>✓</Text>
                  )}
                </Pressable>
              ))}
          </View>

          {renderYokdilFieldSelector()}

          <View style={styles.sectionHeadingRow}>
            <Text style={styles.sectionTitle}>
              {t("Learning Modules", "Öğrenme Modülleri")}
            </Text>
          </View>

          <Text style={styles.moduleInfo}>
            {t("Selected exam:", "Seçili sınav:")}{" "}
            <Text style={styles.moduleInfoStrong}>
              {exams.find((exam) => exam.id === selectedExam)?.label ||
                selectedExam}
            </Text>
          </Text>

          {learningCards.map((item) => (
            <Pressable
              key={item.title}
              style={[
                styles.homeSkillCard,
                item.disabled && styles.homeSkillCardDisabled,
              ]}
              disabled={item.disabled}
              onPress={() => {
                if (item.target) {
                  openLearningScreen(item.target);
                }
              }}
            >
              <View style={styles.homeSkillIcon}>
                <AppIcon name={item.icon} size={29} />
              </View>

              <View style={{ flex: 1 }}>
                <Text style={styles.skillTitle}>{item.title}</Text>
                <Text style={styles.skillDescription}>{item.desc}</Text>

                {item.disabled && (
                  <Text style={styles.comingSoon}>
                    {t("Coming soon", "Yakında")}
                  </Text>
                )}
              </View>

              {!item.disabled && (
                <Text style={styles.cardArrow}>›</Text>
              )}
            </Pressable>
          ))}
        </ScrollView>

        <View style={styles.bottomBar}>
          {[
            { name: "Home", label: t("Home", "Ana Sayfa"), icon: "home" },
            { name: "Learn", label: t("Learn", "Öğren"), icon: "book" },
            { name: "Practice", label: t("Practice", "Pratik"), icon: "target" },
            { name: "Profile", label: t("Profile", "Profil"), icon: "profile" },
          ].map((tab) => (
            <Pressable
              key={tab.name}
              style={styles.tabItem}
              onPress={() => goToTab(tab.name)}
            >
              <View style={styles.tabIcon}>
                <AppIcon name={tab.icon} size={23} />
              </View>

              <Text
                style={[
                  styles.tabText,
                  activeTab === tab.name && styles.tabActive,
                ]}
              >
                {tab.label}
              </Text>
            </Pressable>
          ))}
        </View>
      </View>
    );
  };

  // --------------------------------------------------
  // SCREEN RENDERING
  // --------------------------------------------------

  const renderCurrentScreen = () => {
    if (screen === "welcome") return renderWelcome();
    if (screen === "login") return renderLogin();
    if (screen === "register") return renderRegister();
    if (screen === "forgot") return renderForgot();
    if (screen === "home") return renderHome();
    if (screen === "profile") return renderProfile();

    if (screen === "progressHistory") {
      return (
        <ProgressHistoryScreen
          userId={userId}
          examId={selectedExam}
          language={language}
          onBack={() => setScreen("profile")}
        />
      );
    }

    if (screen === "modules") {
      return (
        <ModulesScreen
          selectedModules={selectedModules}
          language={language}
          onChange={handleModulesChange}
          onBack={() => setScreen("home")}
          onContinue={handleSaveModules}
        />
      );
    }

    if (screen === "grammar") {
      return (
        <GrammarScreen
          examId={selectedExam}
          language={language}
          userLevel={userLevel}
          yokdilFields={selectedYokdilFields}
          onBack={() => setScreen("home")}
        />
      );
    }

    if (screen === "vocabulary") {
      return (
        <VocabularyScreen
          userId={userId}
          examId={selectedExam}
          language={language}
          onBack={() => setScreen("home")}
        />
      );
    }

    if (screen === "reading") {
      return (
        <ReadingScreen
          userId={userId}
          examId={selectedExam}
          language={language}
          onBack={() => setScreen("home")}
        />
      );
    }

    if (screen === "listening") {
      return (
        <ListeningScreen
          userId={userId}
          examId={selectedExam}
          language={language}
          exercises={listeningExercises}
          onBack={() => setScreen("home")}
          onPlayAudio={(audioUrl) => {
            Linking.openURL(audioUrl).catch(() => {
              Alert.alert(
                t("Audio Error", "Ses Hatası"),
                t(
                  "The audio link could not be opened.",
                  "Ses bağlantısı açılamadı."
                )
              );
            });
          }}
          onSaveAnswer={handleListeningSaveAnswer}
          onLoadProgress={handleListeningLoadProgress}
          onSaveProgress={handleListeningSaveProgress}
          onSaveSession={handleListeningSaveSession}
        />
      );
    }

    if (screen === "writing") {
      return (
        <WritingScreen
          userId={userId}
          examId={selectedExam}
          language={language}
          onBack={() => setScreen("home")}
        />
      );
    }

    if (screen === "practice") {
      return (
        <PracticeScreen
          userId={userId}
          examId={selectedExam}
          language={language}
          userLevel={userLevel}
          yokdilFields={selectedYokdilFields}
          onBack={() => setScreen("home")}
        />
      );
    }

    return renderHome();
  };

  return (
    <SafeAreaView style={styles.container}>
      <StatusBar style="light" />

      {authChecking ? (
        <View style={styles.loadingContainer}>
          <ActivityIndicator size="large" color="#79A5FF" />
          <Text style={styles.loadingText}>
            {t("Loading your account...", "Hesabın yükleniyor...")}
          </Text>
        </View>
      ) : (
        renderCurrentScreen()
      )}
    </SafeAreaView>
  );
}

// --------------------------------------------------
// STYLES
// --------------------------------------------------

const styles = StyleSheet.create({
  container: {
    flex: 1,
    backgroundColor: "#101D3A",
  },

  loadingContainer: {
    flex: 1,
    justifyContent: "center",
    alignItems: "center",
  },

  loadingText: {
    color: "#FFFFFF",
    marginTop: 15,
    fontSize: 14,
  },

  welcomeContent: {
    paddingHorizontal: 24,
    paddingTop: 25,
    paddingBottom: 35,
  },

  topBar: {
    flexDirection: "row",
    justifyContent: "space-between",
    alignItems: "center",
    marginBottom: 85,
  },

  brand: {
    color: "#FFFFFF",
    fontSize: 17,
    fontWeight: "bold",
    letterSpacing: 1,
  },
//giriş sayfasındaki a1-c1 yazısı
  levelBadge: {
    backgroundColor: "#263B68",
    borderRadius: 20,
    paddingHorizontal: 14,
    paddingVertical: 8,
  },

  levelText: {
    color: "#FFFFFF",
    fontWeight: "bold",
  },
//dil seçeneği arkası
  languagePicker: {
    flexDirection: "row",
    alignSelf: "flex-end",
    backgroundColor: "#1B2B50",
    borderRadius: 12,
    padding: 4,
    marginTop: -65,
    marginBottom: 35,
    borderWidth: 1,
    borderColor: "#30446D",
  },

  languageButton: {
    paddingVertical: 9,
    paddingHorizontal: 14,
    borderRadius: 9,
  },

  languageButtonActive: {
    backgroundColor: "#668FF0",
  },

  languageButtonText: {
    color: "#B8C4DC",
    fontSize: 12,
    fontWeight: "600",
  },

  languageButtonTextActive: {
    color: "#FFFFFF",
  },
//becerilerini keşfet yazısıyla aplus yazısı arasındaki uzaklık giriş sayfasındaki
  welcomeHero: {
    marginBottom: 25,
  },

  eyebrow: {
    color: "#91A9E8",
    fontSize: 11,
    fontWeight: "bold",
    letterSpacing: 3,
    marginBottom: 28,
  },
//ingilizceni geliştir yazısı en yukardakii
  welcomeTitle: {
    color: "#FFFFFF",
    fontSize: 32,
    fontWeight: "bold",
    lineHeight: 42,
  },
//geleceğini inşa et yazısı
  welcomeBlue: {
    color: "#79A5FF",
    fontSize: 32,
    fontWeight: "bold",
    lineHeight: 42,
  },

  welcomeDescription: {
    color: "#C3CCE0",
    fontSize: 15,
    lineHeight: 25,
    marginTop: 20,
  },
//aplus logosuyla giirşteki küçük yazı arasındaki boşluk
  successCircle: {
    width: 135, //aplus logosu baştaki boyutlarıyla burdan oyna
    height: 135,
    borderRadius: 85,
    borderWidth: 3,
    borderColor: "#79A5FF",
    backgroundColor: "#263F75",
    alignSelf: "center",
    justifyContent: "center",
    alignItems: "center",
    marginTop: 25,
  },

  successGrade: {
    color: "#FFFFFF",
    fontSize: 55,
    fontWeight: "bold",
  },

  successCaption: {
    color: "#AFC5F8",
    fontSize: 11,
    letterSpacing: 2,
    fontWeight: "bold",
  },

  sectionTitle: {
    color: "#FFFFFF",
    fontSize: 23,
    fontWeight: "bold",
    marginBottom: 20,
    marginTop: 10,
  },
//giriş sayfasındaki modüllerin cssi
  skillCard: {
    backgroundColor: "#1B2B50",
    borderWidth: 1,
    borderColor: "#30446D",
    borderRadius: 22,
    padding: 23,
    marginBottom: 17,
    minHeight: 10,
    justifyContent: "center",
  },

  skillIcon: {
    fontSize: 30,
    marginBottom: 2,
    color: "#79A5FF",
  },

  skillTitle: {
    color: "#FFFFFF",
    fontSize: 19,
    fontWeight: "bold",
    marginBottom: 7,
  },

  skillDescription: {
    color: "#B8C4DC",
    fontSize: 14,
  },

  welcomeButtons: {
    marginTop: 25,
  },
//giriş yap butonu
  primaryButton: {
    backgroundColor: "#668FF0",
    paddingVertical: 19,
    borderRadius: 15,
    alignItems: "center",
    marginBottom: 15,//aralarındaki boşluk
  },

  primaryButtonText: {
    color: "#FFFFFF",
    fontSize: 17,
    fontWeight: "bold",
  },
//hesap oluştur butonu
  secondaryButton: {
    borderWidth: 2,
    borderColor: "#668FF0",
    paddingVertical: 18,
    borderRadius: 15,
    alignItems: "center",
  },

  secondaryButtonText: {
    color: "#FFFFFF",
    fontSize: 17,
    fontWeight: "bold",
  },

  pressed: {
    opacity: 0.75,
  },

  footer: {
    color: "#8292B3",
    textAlign: "center",
    marginTop: 30,
    fontSize: 13,
  },
//authWrapper: Stilin adıdır. Genellikle giriş ve kayıt ekranındaki ana kapsayıcıya verilir.
//flex: 1: Bulunduğu alanda kullanılabilir boşluğun tamamını kaplamasını sağlar.
  authWrapper: {
    flex: 1,
  },

  authContent: {
    flexGrow: 1,
    paddingHorizontal: 27,
    paddingTop: 25,
    paddingBottom: 45,
    justifyContent: "center",
  },

  backButton: {
    marginBottom: 35,
     marginTop: -50,   // Yukarı taşır
     marginLeft: -10, // Sola taşır
    alignSelf: "flex-start",
  },

  backText: {
    color: "#79A5FF",
    fontSize: 16,
    fontWeight: "600",
  },
//giriş yap sayfasında academic englishle tekrar hoşgeldin yazısı arasındaki boşluk
  logoContainer: {
    alignItems: "center",
    marginBottom: 30,
  },

  logoIcon: {
    width: 75,
    height: 75,
    borderRadius: 23,
    backgroundColor: "#263F75",
    borderWidth: 2,
    borderColor: "#79A5FF",
    justifyContent: "center",
    alignItems: "center",
    marginBottom: 15,
  },

  logoIconText: {
    color: "#ffffff",
    fontSize: 30,
    fontWeight: "bold",
  },

  logoText: {
    color: "#FFFFFF",
    fontWeight: "bold",
    letterSpacing: 2,
    fontSize: 16,
  },
//giriş yaparkenki tekrar hoşgeldin yazısı
  authTitle: {
    color: "#ffffff",
    fontSize: 30,
    fontWeight: "bold",
    marginBottom: 10,
  },

  authDescription: {
    color: "#AEBBD5",
    fontSize: 14,
    lineHeight: 23,
    marginBottom: 35,
  },

  form: {
    width: "100%",
  },

  inputGroup: {
    marginBottom: 22,
  },

  inputLabel: {
    color: "#FFFFFF",
    fontSize: 14,
    fontWeight: "600",
    marginBottom: 10,
  },

  inputWrapper: {
    flexDirection: "row",
    alignItems: "center",
    backgroundColor: "#1B2B50",
    borderWidth: 1,
    borderColor: "#30446D",
    borderRadius: 13,
    paddingHorizontal: 15,
  },

  input: {
    flex: 1,
    color: "#FFFFFF",
    paddingVertical: 17,
    fontSize: 15,
  },

  showPassword: {
    color: "#79A5FF",
    fontSize: 11,
    fontWeight: "bold",
    paddingLeft: 10,
  },

  forgotLink: {
    alignSelf: "flex-end",
    marginBottom: 25,
  },

  forgotText: {
    color: "#79A5FF",
    fontWeight: "600",
    fontSize: 13,
  },

  authFooter: {
    flexDirection: "row",
    justifyContent: "center",
    marginTop: 30,
    flexWrap: "wrap",
  },

  footerQuestion: {
    color: "#B8C4DC",
    fontSize: 14,
  },

  footerLink: {
    color: "#79A5FF",
    fontWeight: "bold",
    fontSize: 14,
  },

  homeContainer: {
    flex: 1,
  },

  homeContent: {
    paddingHorizontal: 23,
    paddingTop: 25,
    paddingBottom: 35,
  },

  homeHeader: {
    flexDirection: "row",
    justifyContent: "space-between",
    alignItems: "center",
    marginBottom: 40,
  },

  greeting: {
    color: "#AFC5F8",
    fontSize: 14,
    marginTop: 8,
  },

  profileButton: {
    width: 46,
    height: 46,
    borderRadius: 14,
    backgroundColor: "#172747",
    justifyContent: "center",
    alignItems: "center",
    borderWidth: 1,
    borderColor: "#79A5FF",
  },

  profileIcon: {
    fontSize: 18,
    color: "#79A5FF",
    fontWeight: "700",
  },

  homeHero: {
    backgroundColor: "#1B2B50",
    padding: 22,
    borderRadius: 22,
    marginBottom: 30,
    borderWidth: 1,
    borderColor: "#30446D",
  },

  homeLevelBadge: {
    alignSelf: "flex-start",
    backgroundColor: "#263F75",
    borderWidth: 1,
    borderColor: "#668FF0",
    borderRadius: 20,
    paddingHorizontal: 13,
    paddingVertical: 8,
    marginTop: 18,
  },

  homeLevelBadgeText: {
    color: "#FFFFFF",
    fontWeight: "bold",
    fontSize: 12,
  },
//ilerlemen durumu:kelimeleri gösteriyo cnm
  progressCard: {
    backgroundColor: "#1B2B50",
    borderRadius: 16,
    padding: 16,
    marginBottom: 22,
    borderWidth: 1,
    borderColor: "#30446D",
  },

  progressLine: {
    color: "#D5DEF2",
    fontSize: 14,
    marginTop: 8,
  },

  homeHeroTitle: {
    color: "#FFFFFF",
    fontSize: 29,
    fontWeight: "bold",
  },

  sectionHeadingRow: {
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "space-between",
  },
//düzenle yazısı
  editModules: {
    color: "#79A5FF",
    fontWeight: "bold",
    marginBottom: 14,
  },

  examGrid: {
    flexDirection: "row",
    flexWrap: "wrap",
    gap: 12,
    marginBottom: 10,
  },
//anasayfadaki seçilen sınav kartları
  examCard: {
    width: "47%",
    minHeight: 60,
    borderRadius: 13,
    borderWidth: 1,
    borderColor: "#30446D",
    backgroundColor: "#1B2B50",
    justifyContent: "center",
    alignItems: "center",
    padding: 10,
  },

  examSelected: {
    backgroundColor: "#263F75",
    borderColor: "#79A5FF",
  },

  examText: {
    color: "#C3CCE0",
    fontWeight: "bold",
    fontSize: 13,
  },

  examTextSelected: {
    color: "#FFFFFF",
  },

  examCheck: {
    color: "#79A5FF",
    marginTop: 4,
  },
//en alttaki öğrenme modülleri
  homeSkillCard: {
    backgroundColor: "#1B2B50",
    borderWidth: 1,
    borderColor: "#30446D",
    borderRadius: 17,
    padding: 17,
    marginBottom: 13,
    flexDirection: "row",
    alignItems: "center",
    gap: 14,
  },

  homeSkillCardDisabled: {
    opacity: 0.65,
  },

  homeSkillIcon: {
    width: 44,
    height: 44,
    overflow: "hidden",
    borderRadius: 12,
    borderWidth: 1,
    borderColor: "#30446D",
    backgroundColor: "#172747",
    alignItems: "center",
    justifyContent: "center",
  },

  cardArrow: {
    color: "#79A5FF",
    fontSize: 30,
  },

  comingSoon: {
    color: "#79A5FF",
    fontSize: 12,
    fontWeight: "bold",
    marginTop: 7,
  },

  moduleInfo: {
    color: "#AFC5F8",
    fontSize: 13,
    marginTop: -10,
    marginBottom: 17,
  },

  moduleInfoStrong: {
    color: "#FFFFFF",
    fontWeight: "bold",
  },
//Yökdil alanını seç
  yokdilCard: {
    backgroundColor: "#1B2B50",
    borderWidth: 1,
    borderColor: "#668FF0",
    borderRadius: 17,
    padding: 17,
    marginBottom: 27,
  },

  yokdilTitle: {
    color: "#FFFFFF",
    fontSize: 18,
    fontWeight: "bold",
    marginBottom: 8,
  },

  yokdilDescription: {
    color: "#B8C4DC",
    fontSize: 13,
    lineHeight: 20,
    marginBottom: 15,
  },

  yokdilOptions: {
    gap: 10,
  },

  yokdilOption: {
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "space-between",
    backgroundColor: "#172747",
    borderWidth: 1,
    borderColor: "#30446D",
    borderRadius: 12,
    padding: 13,
  },

  yokdilOptionSelected: {
    borderColor: "#79A5FF",
    backgroundColor: "#263F75",
  },

  yokdilOptionTextContainer: {
    flex: 1,
  },

  yokdilOptionTitle: {
    color: "#D5DEF2",
    fontSize: 14,
    fontWeight: "600",
  },

  yokdilOptionTitleSelected: {
    color: "#FFFFFF",
  },
//alan seçili tik kutusu 
  yokdilCheck: {
    width: 23,
    height: 23,
    borderRadius: 7,
    borderWidth: 1,
    borderColor: "#8292B3",
    alignItems: "center",
    justifyContent: "center",
    marginLeft: 10,
  },

  yokdilCheckSelected: {
    backgroundColor: "#668FF0",
    borderColor: "#668FF0",
  },

  yokdilCheckText: {
    color: "#FFFFFF",
    fontWeight: "bold",
  },
//hiçbir alan seçilmediğinde henüz alan seçmedi yazısıdır
  yokdilHint: {
    color: "#91A9E8",
    fontSize: 12,
    marginTop: 12,
  },

  logoutButton: {
    borderWidth: 1,
    borderColor: "#668FF0",
    borderRadius: 13,
    padding: 15,
    alignItems: "center",
    marginTop: 25,
  },

  logoutText: {
    color: "#FFFFFF",
    fontWeight: "bold",
  },
//Alt menü
  bottomBar: {
    flexDirection: "row",
    justifyContent: "space-around",
    backgroundColor: "#172747",
    borderTopWidth: 1,
    borderTopColor: "#30446D",
    paddingVertical: 12,
    paddingBottom: Platform.OS === "ios" ? 22 : 12,
  },

  tabItem: {
    alignItems: "center",
    gap: 5,
    minWidth: 65,
  },

  tabIcon: {
    minWidth: 30,
    height: 27,
    alignItems: "center",
    justifyContent: "center",
  },

  tabText: {
    color: "#8292B3",
    fontSize: 11,
  },
// Aktif sekmenin yazı rengini mavi, yazı tipini kalın yapar.alt menüdekii
  tabActive: {
    color: "#79A5FF",
    fontWeight: "bold",
  },

  // --------------------------------------------------
  // PROFILE DESIGN
  // --------------------------------------------------

  profileContainer: {
    flex: 1,
    backgroundColor: "#101D3A",
  },

  profileContent: {
    paddingHorizontal: 23,
    paddingTop: 25,
    paddingBottom: 45,
  },
//profil ekranıyla ingilizce seviyesi arasındaki uzaklık
  profileHeader: {
    flexDirection: "row",
    alignItems: "center",
    marginBottom: 28,
  },

  profileBackButton: {
    width: 43,
    height: 43,
    borderRadius: 14,
    backgroundColor: "#1B2B50",
    borderWidth: 1,
    borderColor: "#30446D",
    alignItems: "center",
    justifyContent: "center",
    marginRight: 14,
  },
//profil geri butonu içindeki ok
  profileBackText: {
    color: "#ffffff",
    fontSize: 30,
    lineHeight: 34,
  },

  profileHeaderText: {
    flex: 1,
  },

  profilePageTitle: {
    color: "#FFFFFF",
    fontSize: 25,
    fontWeight: "bold",
  },
//profilim yazısının altındaki yazı 
  profilePageSubtitle: {
    color: "#AEBBD5",
    fontSize: 12,
    marginTop: 5,
  },
//profilim kısmındaki en üstteki kutu
  profileIdentityCard: {
    backgroundColor: "#1B2B50",
    borderWidth: 1,
    borderColor: "#30446D",
    borderRadius: 20,
    padding: 19,
    flexDirection: "row",
    alignItems: "center",
    marginBottom: 24,
  },

  profileAvatar: {
    width: 65,
    height: 65,
    borderRadius: 18,
    backgroundColor: "#172747",
    borderWidth: 1.5,
    borderColor: "#79A5FF",
    alignItems: "center",
    justifyContent: "center",
    marginRight: 16,
  },

  profileAvatarText: {
    color: "#79A5FF",
    fontSize: 30,
    fontWeight: "700",
    textAlign: "center",
  },

  profileIdentityInfo: {
    flex: 1,
  },

  profileName: {
    color: "#FFFFFF",
    fontSize: 18,
    fontWeight: "bold",
  },

  profileEmail: {
    color: "#AEBBD5",
    fontSize: 12,
    marginTop: 6,
  },
//Profil ekranındaki bir bölümün dış görünümünü belirler.
//Örneğin İngilizce seviye seçimi veya öğrenme tercihleri alanının arka planını, kenarlığını ve iç boşluklarını ayarlar.
  profileSection: {
    backgroundColor: "#1B2B50",
    borderWidth: 1,
    borderColor: "#30446D",
    borderRadius: 20,
    padding: 19,
    marginBottom: 20,
  },
//ingilizce seviyen yazısı
  profileSectionTitle: {
    color: "#FFFFFF",
    fontSize: 19,
    fontWeight: "bold",
    marginBottom: 9,
  },
//profildeki ingilizce seviyen altındaki yazı 
  profileSectionDescription: {
    color: "#B8C4DC",
    fontSize: 13,
    lineHeight: 20,
    marginBottom: 19,
  },
//profil ekranındaki İngilizce seviye kutularının (A1, A2, B1, B2, C1) nasıl yan yana ve alt alta dizileceğini belirler.
  profileLevelGrid: {
    flexDirection: "row",
    flexWrap: "wrap", //Kutuların bulunduğu alana sığmadığı zaman bir alt satıra geçmesini sağlar.
    gap: 10,
  },
//Profil ekranındaki seviye seçim kutuları
  profileLevelOption: {
    width: "30%",
    minHeight: 65,
    backgroundColor: "#172747",
    borderWidth: 1,
    borderColor: "#30446D",
    borderRadius: 13,
    alignItems: "center",
    justifyContent: "center",
    position: "relative",
  },
//seçili seviyenin en dışını kaplayan ksım
  profileLevelOptionSelected: {
    backgroundColor: "#263F75",
    borderColor: "#79A5FF",
    borderWidth: 2,
  },
//profildeki ingilizce seviyeleri
  profileLevelText: {
    color: "#B8C4DC",
    fontSize: 18,
    fontWeight: "bold",
  },
//profildeki seçili ingilizce seivyesi
  profileLevelTextSelected: {
    color: "#FFFFFF",
  },
//ingilizce seviyesi seçili ya onun üstünde minik bi tik işareti var işte o
  profileLevelCheck: {
    color: "#79A5FF",
    fontSize: 11,
    fontWeight: "bold",
    position: "absolute",
    top: 5,
    right: 8,
  },

  profileLevelInfo: {
    backgroundColor: "#172747",
    borderRadius: 12,
    padding: 14,
    marginTop: 17,
  },
//profilimdeki seçili seviye
  profileLevelInfoTitle: {
    color: "#ffffff",
    fontSize: 14,
    fontWeight: "bold",
  },
//profilimde seçili seivyedeki altta yazan seviye mesela b1:orta seviyedeki orta seviye yazısı
  profileLevelInfoText: {
    color: "#ffffff",
    fontSize: 12,
    marginTop: 5,
  },
  //profilde seçii seviye mesela b1
  profileLevelValue: {
    color: "#ffffff",
    fontSize: 24,
    fontWeight: "bold",
    marginTop: 5,
  },

  profileSaveButton: {
    backgroundColor: "#668FF0",
    borderRadius: 13,
    minHeight: 50,
    alignItems: "center",
    justifyContent: "center",
    marginTop: 17,
  },

  profileSaveButtonDisabled: {
    opacity: 0.6,
  },

  profileSaveButtonText: {
    color: "#FFFFFF",
    fontSize: 15,
    fontWeight: "bold",
  },
//profilde aktif sınav altında çizgi yökdil alanları var ya o çizgi kısmı 
  profileInfoRow: {
    flexDirection: "row",
    justifyContent: "space-between",
    alignItems: "flex-start",
    paddingVertical: 13,
    borderBottomWidth: 1,
    borderBottomColor: "#30446D",
    gap: 15,
  },
 //profil sayfasındaki öğrenme tercihleri kısmındaki aktif sınav yazısı
  profileInfoLabel: {
    color: "#ffffff",
    fontSize: 13,
    flex: 1,
  },
//profil sayfasındaki öğrenme tercihleri kısmındaki aktif sınav yökdil alanı karşısndaki yazılar
  profileInfoValue: {
    color: "#FFFFFF",
    fontSize: 13,
    fontWeight: "600",
    flex: 1,
    textAlign: "right",
  },

  profileHistoryButton: {
    backgroundColor: "#1B2B50",
    borderWidth: 1,
    borderColor: "#30446D",
    borderRadius: 16,
    padding: 16,
    flexDirection: "row",
    alignItems: "center",
    marginTop: 0,
    marginBottom: 18,
  },

  profileHistoryIcon: {
    width: 42,
    height: 42,
    borderRadius: 12,
    backgroundColor: "#263B68",
    alignItems: "center",
    justifyContent: "center",
    marginRight: 13,
  },

  profileHistoryIconText: {
    color: "#79A5FF",
    fontSize: 23,
    fontWeight: "700",
  },

  profileHistoryTextContainer: {
    flex: 1,
  },

  profileHistoryTitle: {
    color: "#FFFFFF",
    fontSize: 15,
    fontWeight: "700",
  },

  profileHistoryDescription: {
    color: "#B8C4DC",
    fontSize: 12,
    lineHeight: 18,
    marginTop: 4,
  },

  profileHistoryArrow: {
    color: "#79A5FF",
    fontSize: 27,
    marginLeft: 8,
  },

  profileLogoutButton: {
    borderWidth: 1,
    borderColor: "#668FF0",
    borderRadius: 14,
    paddingVertical: 16,
    alignItems: "center",
    marginTop: 5,
  },

  profileLogoutText: {
    color: "#FFFFFF",
    fontSize: 15,
    fontWeight: "bold",
  },
});
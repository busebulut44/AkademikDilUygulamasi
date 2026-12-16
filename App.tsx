
import React, { useEffect, useState } from "react";
import { authService, moduleService, learningService } from "./src/services";

import ModulesScreen from "./src/screens/ModulesScreen";
import VocabularyScreen from "./src/screens/VocabularyScreen";
import ReadingScreen from "./src/screens/ReadingScreen";
import ListeningScreen from "./src/screens/ListeningScreen";
import WritingScreen from "./src/screens/WritingScreen";
import PracticeScreen from "./src/screens/PracticeScreen";
import GrammarScreen from "./src/screens/GrammarScreen";

import type { ExamId, Language, ProgressSummary } from "./src/types";
import type { ActivitySession } from "./src/services/interfaces/LearningService";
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
} from "react-native";

import { StatusBar } from "expo-status-bar";

type Screen =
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
  | "practice";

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

const exams: { id: ExamId; label: string }[] = [
  { id: "YDS", label: "YDS" },
  { id: "YOKDIL", label: "YÖKDİL" },
  { id: "IELTS", label: "IELTS" },
  { id: "TOEFL", label: "TOEFL" },
  { id: "YKS_DIL", label: "YKS-DİL" },
  { id: "GENERAL", label: "General English" },
];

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

  const t = (english: string, turkish: string) =>
    language === "tr" ? turkish : english;

  const [selectedExam, setSelectedExam] = useState<ExamId>("YDS");
  const [selectedModules, setSelectedModules] = useState<ExamId[]>(["YDS"]);

  const [activeTab, setActiveTab] = useState("Home");

  const [listeningExercises, setListeningExercises] =
    useState<Awaited<ReturnType<typeof learningService.getListening>>>([]);
  const [listeningLoading, setListeningLoading] = useState(false);
  const [progressSummary, setProgressSummary] =
    useState<ProgressSummary | null>(null);
  const [recentActivities, setRecentActivities] = useState<ActivitySession[]>(
    []
  );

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
        if (!cancelled) setListeningLoading(false);
      }
    };

    loadListening();

    return () => {
      cancelled = true;
    };
  }, [screen, selectedExam, userId]);

  useEffect(() => {
    if (screen !== "home" || !userId) return;

    let cancelled = false;

    const loadProgress = async () => {
      try {
        const [progress, history] = await Promise.all([
          learningService.getProgress(userId),
          learningService.getActivityHistory(userId, selectedExam),
        ]);

        if (!cancelled) {
          setProgressSummary(progress);
          setRecentActivities(history.slice(0, 5));
        }
      } catch (error) {
        console.error("Progress loading error:", error);
      }
    };

    loadProgress();

    return () => {
      cancelled = true;
    };
  }, [screen, userId, selectedExam]);

  // --------------------------------------------------
  // AUTH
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
      const user = await authService.login(email.trim(), password);

      setUserId(user.id);
      setName(user.name || "");
      setEmail(user.email || email.trim());

      setSelectedExam(user.selectedExam || "YDS");

      setSelectedModules(
        user.selectedModules?.length
          ? user.selectedModules
          : [user.selectedExam || "YDS"]
      );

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
          "Girdiğin şifreler birbiriyle aynı değil."
        )
      );
      return;
    }

    try {
      const user = await authService.register(
        name.trim(),
        email.trim(),
        password
      );

      setUserId(user.id);
      setName(user.name || name.trim());
      setEmail(user.email || email.trim());

      setSelectedExam(user.selectedExam || "YDS");

      setSelectedModules(
        user.selectedModules?.length
          ? user.selectedModules
          : [user.selectedExam || "YDS"]
      );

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

      Alert.alert(t("Password Recovery Error", "Şifre Kurtarma Hatası"), message);
    }
  };

  const handleLogout = async () => {
    try {
      await authService.logout();

      setUserId("");
      setPassword("");
      setConfirmPassword("");
      setShowPassword(false);
      setActiveTab("Home");
      setSelectedExam("YDS");
      setSelectedModules(["YDS"]);
      setListeningExercises([]);
      setProgressSummary(null);
      setRecentActivities([]);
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
      Alert.alert(
        t("Profile", "Profil"),
        t(
          "Profile screen will be developed in the next stage.",
          "Profil ekranı sonraki aşamada hazırlanacak."
        )
      );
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
          t("Module required", "Modül gerekli"),
          t(
            "Please select at least one module.",
            "Lütfen en az bir modül seç."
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
          "Your modules have been saved.",
          "Modül seçimlerin başarıyla kaydedildi."
        )
      );
    } catch (error: any) {
      Alert.alert(
        t("Save Error", "Kayıt Hatası"),
        error?.message ||
          t(
            "Your modules could not be saved.",
            "Modüllerin kaydedilemedi."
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
            "Your active module could not be saved.",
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

  // Son dinleme ilerlemesini Firestore'dan getir.
  const handleListeningLoadProgress = async (
    currentUserId: string,
    examId: ExamId
  ): Promise<ListeningProgress | null> => {
    if (!currentUserId) {
      throw new Error("Kullanıcı oturumu bulunamadı.");
    }

    return learningService.getListeningProgress(
      currentUserId,
      examId
    );
  };

  // Son egzersiz ve soru konumunu Firestore'a kaydet.
  const handleListeningSaveProgress = async (
    currentUserId: string,
    progress: ListeningProgress
  ): Promise<void> => {
    if (!currentUserId) {
      throw new Error("Kullanıcı oturumu bulunamadı.");
    }

    await learningService.saveListeningProgress(
      currentUserId,
      progress
    );
  };

  // Tamamlanan dinleme çalışmasını etkinlik geçmişine ekle.
  const handleListeningSaveSession = async (
    currentUserId: string,
    session: ListeningSessionInput
  ): Promise<void> => {
    if (!currentUserId) {
      throw new Error("Kullanıcı oturumu bulunamadı.");
    }

    await learningService.saveActivitySession(
      currentUserId,
      {
        examId: session.examId,
        module: session.module,
        activityId: session.activityId,
        activityTitle: session.activityTitle,
        totalQuestions: session.totalQuestions,
        correctAnswers: session.correctAnswers,
        wrongAnswers: session.wrongAnswers,
        score: session.score,
        sourceType: session.sourceType,
      }
    );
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
          <Text style={styles.levelText}>A1 – C2</Text>
        </View>
      </View>

      <View style={styles.languagePicker}>
        <Pressable
          onPress={() => setLanguage("tr")}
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
          onPress={() => setLanguage("en")}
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
        <Text style={styles.skillIcon}>📚</Text>
        <Text style={styles.skillTitle}>
          {t("Vocabulary", "Kelime Bilgisi")}
        </Text>
        <Text style={styles.skillDescription}>
          {t("Learn new words every day.", "Her gün yeni kelimeler öğren.")}
        </Text>
      </View>

      <View style={styles.skillCard}>
        <Text style={styles.skillIcon}>✍️</Text>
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
          <Text style={styles.backText}>
            {t("‹ Back", "‹ Geri")}
          </Text>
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
          <Text style={styles.backText}>
            {t("‹ Back", "‹ Geri")}
          </Text>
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
  // HOME
  // --------------------------------------------------

  const renderHome = () => (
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
              {name || t("Student", "Öğrenci")} 👋
            </Text>
          </View>

          <Pressable
            style={styles.profileButton}
            onPress={() =>
              Alert.alert(
                t("Profile", "Profil"),
                t(
                  "Profile screen coming soon.",
                  "Profil ekranı sonraki aşamada hazırlanacak."
                )
              )
            }
          >
            <Text style={styles.profileIcon}>👤</Text>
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

        <Text style={styles.sectionTitle}>
          {t("Recent activity", "Son etkinlikler")}
        </Text>

        {recentActivities.length === 0 ? (
          <Text style={styles.skillDescription}>
            {t(
              "Completed reading, listening, writing and practice work will appear here.",
              "Tamamlanan okuma, dinleme, yazma ve alıştırma çalışmaları burada görünecek."
            )}
          </Text>
        ) : (
          recentActivities.map((activity) => (
            <View key={activity.id} style={styles.activityRow}>
              <Text style={styles.skillTitle}>
                {activity.activityTitle || activity.module}
              </Text>
              <Text style={styles.skillDescription}>
                {activity.module} · {activity.correctAnswers}/
                {activity.totalQuestions} · %{activity.score}
              </Text>
            </View>
          ))
        )}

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

        <Text style={styles.sectionTitle}>
          {t("Explore Your Skills", "Becerilerini Keşfet")}
        </Text>

        {[
          {
            icon: "🧩",
            title: t("Grammar", "Dilbilgisi"),
            desc: t(
              "Learn grammar and solve exam-style questions.",
              "Dilbilgisi öğren ve sınav formatında sorular çöz."
            ),
            target: "grammar" as Screen,
          },
          {
            icon: "📚",
            title: t("Vocabulary", "Kelime Bilgisi"),
            desc: t(
              "Expand your academic vocabulary.",
              "Akademik kelime dağarcığını geliştir."
            ),
            target: "vocabulary" as Screen,
          },
          {
            icon: "📖",
            title: t("Reading", "Okuma"),
            desc: t(
              "Improve comprehension skills.",
              "Okuduğunu anlama becerini geliştir."
            ),
            target: "reading" as Screen,
          },
          {
            icon: "🎧",
            title: t("Listening", "Dinleme"),
            desc: t(
              "Practice listening comprehension.",
              "Dinlediğini anlama pratiği yap."
            ),
            target: "listening" as Screen,
          },
          {
            icon: "✍️",
            title: t("Writing", "Yazma"),
            desc: t(
              "Practice academic writing.",
              "Akademik yazma pratiği yap."
            ),
            target: "writing" as Screen,
          },
          {
            icon: "🎯",
            title: t("Practice", "Alıştırma"),
            desc: t(
              "Solve exam questions.",
              "Sınav soruları çöz."
            ),
            target: "practice" as Screen,
          },
        ].map((item) => (
          <Pressable
            key={item.title}
            style={styles.homeSkillCard}
            onPress={() => openLearningScreen(item.target)}
          >
            <Text style={styles.homeSkillIcon}>{item.icon}</Text>

            <View style={{ flex: 1 }}>
              <Text style={styles.skillTitle}>{item.title}</Text>
              <Text style={styles.skillDescription}>{item.desc}</Text>
            </View>

            <Text style={styles.cardArrow}>›</Text>
          </Pressable>
        ))}

        <Pressable
          style={styles.logoutButton}
          onPress={handleLogout}
        >
          <Text style={styles.logoutText}>
            {t("Log Out", "Çıkış Yap")}
          </Text>
        </Pressable>
      </ScrollView>

      <View style={styles.bottomBar}>
        {[
          { name: "Home", label: t("Home", "Ana Sayfa"), icon: "⌂" },
          { name: "Learn", label: t("Learn", "Öğren"), icon: "📚" },
          { name: "Practice", label: t("Practice", "Pratik"), icon: "✍️" },
          { name: "Profile", label: t("Profile", "Profil"), icon: "👤" },
        ].map((tab) => (
          <Pressable
            key={tab.name}
            style={styles.tabItem}
            onPress={() => goToTab(tab.name)}
          >
            <Text
              style={[
                styles.tabIcon,
                activeTab === tab.name && styles.tabActive,
              ]}
            >
              {tab.icon}
            </Text>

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

  // --------------------------------------------------
  // SCREEN RENDERING
  // --------------------------------------------------

  const renderCurrentScreen = () => {
    if (screen === "welcome") return renderWelcome();
    if (screen === "login") return renderLogin();
    if (screen === "register") return renderRegister();
    if (screen === "forgot") return renderForgot();
    if (screen === "home") return renderHome();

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
          onBack={() => setScreen("home")}
        />
      );
    }

    return renderHome();
  };

  return (
    <SafeAreaView style={styles.container}>
      <StatusBar style="light" />
      {renderCurrentScreen()}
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
  welcomeHero: {
    marginBottom: 55,
  },
  eyebrow: {
    color: "#91A9E8",
    fontSize: 11,
    fontWeight: "bold",
    letterSpacing: 3,
    marginBottom: 28,
  },
  welcomeTitle: {
    color: "#FFFFFF",
    fontSize: 32,
    fontWeight: "bold",
    lineHeight: 42,
  },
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
  successCircle: {
    width: 165,
    height: 165,
    borderRadius: 85,
    borderWidth: 3,
    borderColor: "#79A5FF",
    backgroundColor: "#263F75",
    alignSelf: "center",
    justifyContent: "center",
    alignItems: "center",
    marginTop: 55,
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
  skillCard: {
    backgroundColor: "#1B2B50",
    borderWidth: 1,
    borderColor: "#30446D",
    borderRadius: 22,
    padding: 23,
    marginBottom: 17,
    minHeight: 145,
    justifyContent: "center",
  },
  skillIcon: {
    fontSize: 29,
    marginBottom: 12,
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
  primaryButton: {
    backgroundColor: "#668FF0",
    paddingVertical: 19,
    borderRadius: 15,
    alignItems: "center",
    marginBottom: 15,
  },
  primaryButtonText: {
    color: "#FFFFFF",
    fontSize: 17,
    fontWeight: "bold",
  },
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
    alignSelf: "flex-start",
  },
  backText: {
    color: "#79A5FF",
    fontSize: 16,
    fontWeight: "600",
  },
  logoContainer: {
    alignItems: "center",
    marginBottom: 40,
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
    color: "#FFFFFF",
    fontSize: 30,
    fontWeight: "bold",
  },
  logoText: {
    color: "#FFFFFF",
    fontWeight: "bold",
    letterSpacing: 2,
    fontSize: 16,
  },
  authTitle: {
    color: "#FFFFFF",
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
    width: 48,
    height: 48,
    borderRadius: 25,
    backgroundColor: "#263F75",
    justifyContent: "center",
    alignItems: "center",
  },
  profileIcon: {
    fontSize: 23,
  },
  homeHero: {
    backgroundColor: "#1B2B50",
    padding: 22,
    borderRadius: 22,
    marginBottom: 30,
    borderWidth: 1,
    borderColor: "#30446D",
  },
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
  activityRow: {
    backgroundColor: "#1B2B50",
    borderRadius: 14,
    padding: 14,
    marginBottom: 10,
    borderWidth: 1,
    borderColor: "#30446D",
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
  editModules: {
    color: "#79A5FF",
    fontWeight: "bold",
    marginBottom: 15,
  },
  examGrid: {
    flexDirection: "row",
    flexWrap: "wrap",
    gap: 12,
    marginBottom: 30,
  },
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
  homeSkillIcon: {
    fontSize: 29,
  },
  cardArrow: {
    color: "#79A5FF",
    fontSize: 30,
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
    fontSize: 20,
    color: "#8292B3",
  },
  tabText: {
    color: "#8292B3",
    fontSize: 11,
  },
  tabActive: {
    color: "#79A5FF",
    fontWeight: "bold",
  },
});

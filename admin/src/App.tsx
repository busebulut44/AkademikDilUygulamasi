import { useEffect, useMemo, useState, type FormEvent } from "react";
import {
  onAuthStateChanged,
  signInWithEmailAndPassword,
  getIdTokenResult,
  signOut,
  type User,
} from "firebase/auth";

import { auth } from "./firebase";
import { supabase } from "./supabase";

import {
  saveAnalyzedPdf,
  saveListeningContent,
  getAdminContentByStatus,
  approveAdminContent,
  publishAdminContent,
  rejectAdminContent,
  archiveAdminContent,
  restoreAdminContent,
  deleteAdminContent,
  updateAdminClassification,
  type AdminContentItem,
} from "./contentService";

import {
  analyzeContentQuality,
  type ContentQualityIssue,
} from "./contentQuality";

import "./App.css";

type Section =
  | "overview"
  | "upload"
  | "analysis"
  | "approvals"
  | "library";

type ContentItem = AdminContentItem;
type DataRecord = Record<string, any>;
type PdfAnalysisMode = "GENERAL" | "VOCABULARY";

const AI_SERVER_URL =
  "http://127.0.0.1:5001/akademikdiluygulamasi/us-central1";

const EXAMS = [
  { value: "YDS", label: "YDS" },
  { value: "YOKDIL", label: "YÖKDİL" },
  { value: "IELTS", label: "IELTS" },
  { value: "TOEFL", label: "TOEFL" },
  { value: "YKS_DIL", label: "YKS-DİL" },
  { value: "GENERAL", label: "Genel İngilizce" },
];

const MODULES = [
  { value: "VOCABULARY", label: "Vocabulary" },
  { value: "GRAMMAR", label: "Grammar" },
  { value: "READING", label: "Reading" },
  { value: "LISTENING", label: "Listening" },
  { value: "WRITING", label: "Writing" },
  { value: "PRACTICE", label: "Practice" },
];

const LEVELS = ["A1", "A2", "B1", "B2", "C1", "C2"];

const styles: Record<string, React.CSSProperties> = {
  page: {
    padding: "28px",
    maxWidth: "1250px",
    margin: "0 auto",
  },
  panel: {
    background: "#fff",
    border: "1px solid #e8e8ef",
    borderRadius: "16px",
    padding: "24px",
    marginTop: "22px",
  },
  button: {
    border: 0,
    borderRadius: "10px",
    padding: "12px 18px",
    background: "#6654d9",
    color: "#fff",
    fontWeight: 700,
    cursor: "pointer",
  },
  secondary: {
    border: "1px solid #dedbea",
    borderRadius: "10px",
    padding: "11px 16px",
    background: "#fff",
    color: "#403b58",
    cursor: "pointer",
    fontWeight: 600,
  },
  danger: {
    border: "1px solid #f0caca",
    borderRadius: "10px",
    padding: "11px 16px",
    background: "#fff",
    color: "#b42318",
    cursor: "pointer",
    fontWeight: 600,
  },
  input: {
    width: "100%",
    boxSizing: "border-box",
    padding: "12px",
    border: "1px solid #dedbea",
    borderRadius: "9px",
    marginTop: "8px",
  },
  muted: {
    color: "#77758a",
    lineHeight: 1.7,
  },
  filter: {
    minWidth: "160px",
    padding: "11px",
    border: "1px solid #dedbea",
    borderRadius: "9px",
    background: "#fff",
  },
};

function isRecord(value: unknown): value is DataRecord {
  return typeof value === "object" && value !== null && !Array.isArray(value);
}

function toItems(value: unknown): DataRecord[] {
  if (Array.isArray(value)) {
    return value.filter(isRecord);
  }

  if (isRecord(value)) return [value];

  return [];
}

function displayValue(value: unknown): string {
  if (typeof value === "string" || typeof value === "number") {
    return String(value);
  }

  if (typeof value === "boolean") {
    return value ? "Evet" : "Hayır";
  }

  if (isRecord(value)) {
    return String(
      value.text ??
        value.word ??
        value.term ??
        value.name ??
        value.value ??
        value.meaning ??
        "—"
    );
  }

  return "—";
}

function getFirst(
  item: DataRecord,
  keys: string[],
  fallback = "—"
): string {
  for (const key of keys) {
    const value = item[key];

    if (value !== undefined && value !== null && value !== "") {
      return displayValue(value);
    }
  }

  return fallback;
}

function getList(value: unknown): string[] {
  if (!Array.isArray(value)) return [];

  return value
    .map(displayValue)
    .filter((item) => item !== "—" && item.trim() !== "");
}

function getTurkishMeaning(word: DataRecord): string {
  return getFirst(word, [
    "turkishMeaning",
    "meaningTr",
    "meaning_tr",
    "translation",
    "turkish",
    "trMeaning",
    "meaning",
  ]);
}

function getEnglishDefinition(word: DataRecord): string {
  return getFirst(word, [
    "englishDefinition",
    "englishMeaning",
    "definitionEn",
    "meaningEn",
    "meaning_en",
    "definition",
  ]);
}

function getStatusLabel(status: string): string {
  switch (status) {
    case "PENDING_REVIEW":
      return "Onay bekliyor";
    case "APPROVED":
      return "Onaylandı";
    case "PUBLISHED":
      return "Yayında";
    case "ARCHIVED":
      return "Arşivlendi";
    case "REJECTED":
      return "Reddedildi";
    default:
      return status;
  }
}

function getExamLabel(value: unknown): string {
  return EXAMS.find((item) => item.value === value)?.label ??
    (typeof value === "string" && value ? value : "Belirtilmedi");
}

function getModuleLabel(value: unknown): string {
  return MODULES.find((item) => item.value === value)?.label ??
    (typeof value === "string" && value ? value : "Belirtilmedi");
}

function getAiClassification(item: ContentItem): DataRecord {
  const data = item.data || {};
  const ai = isRecord(data.aiAnalysis) ? data.aiAnalysis : {};

  return {
    examId: ai.suggestedExam ?? null,
    module: ai.suggestedModule ?? null,
    level: ai.suggestedLevel ?? "UNKNOWN",
    yokdilField: ai.suggestedYokdilField ?? null,
    confidence: ai.confidence ?? null,
    needsAdminConfirmation: ai.needsAdminConfirmation ?? true,
  };
}

function getAdminClassification(item: ContentItem): DataRecord | null {
  const value = item.data?.adminClassification;

  if (!isRecord(value) || value.confirmed !== true) {
    return null;
  }

  return value;
}

function getEffectiveClassification(item: ContentItem): DataRecord {
  const admin = getAdminClassification(item);

  if (admin) return admin;

  return getAiClassification(item);
}

function matchesFilters(
  item: ContentItem,
  filters: {
    exam: string;
    module: string;
    level: string;
  }
): boolean {
  const classification = getEffectiveClassification(item);

  if (
    filters.exam &&
    classification.examId !== filters.exam
  ) {
    return false;
  }

  if (
    filters.module &&
    classification.module !== filters.module
  ) {
    return false;
  }

  if (
    filters.level &&
    classification.level !== filters.level
  ) {
    return false;
  }

  return true;
}

function DetailSection({
  title,
  count,
  description,
  children,
}: {
  title: string;
  count?: number;
  description?: string;
  children: React.ReactNode;
}) {
  return (
    <section className="detail-section">
      <div className="detail-section-heading">
        <div>
          <h3>{title}</h3>
          {description && <p>{description}</p>}
        </div>

        {count !== undefined && (
          <span className="section-count">{count}</span>
        )}
      </div>

      {children}
    </section>
  );
}

function EmptyContent({ children }: { children: React.ReactNode }) {
  return <div className="empty-content">{children}</div>;
}

function ClassificationBadges({ item }: { item: ContentItem }) {
  const classification = getEffectiveClassification(item);
  const admin = getAdminClassification(item);
  const ai = getAiClassification(item);

  return (
    <div style={{ marginTop: 12 }}>
      <div
        style={{
          display: "flex",
          gap: 7,
          flexWrap: "wrap",
          alignItems: "center",
        }}
      >
        <span className="mini-tag">
          {getExamLabel(classification.examId)}
        </span>
        <span className="mini-tag">
          {getModuleLabel(classification.module)}
        </span>
        <span className="mini-tag">
          {classification.level || "Seviye belirsiz"}
        </span>

        {admin ? (
          <span className="mini-tag">Yönetici onayladı</span>
        ) : (
          <span className="mini-tag">AI önerisi · Onay bekliyor</span>
        )}
      </div>

      {!admin && (
        <p className="muted-line" style={{ marginTop: 7 }}>
          AI önerisi: {getExamLabel(ai.examId)} ·{" "}
          {getModuleLabel(ai.module)} · {ai.level || "Belirsiz"}
        </p>
      )}
    </div>
  );
}

function App() {
  const [user, setUser] = useState<User | null>(null);
  const [checking, setChecking] = useState(true);
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState("");
  const [denied, setDenied] = useState(false);

  const [section, setSection] = useState<Section>("overview");

  const [selectedFile, setSelectedFile] = useState<File | null>(null);
  const [analyzing, setAnalyzing] = useState(false);
  const [analysisError, setAnalysisError] = useState("");

  const [selectedVocabularyFile, setSelectedVocabularyFile] =
    useState<File | null>(null);
  const [vocabularyAnalyzing, setVocabularyAnalyzing] = useState(false);
  const [vocabularyAnalysisError, setVocabularyAnalysisError] =
    useState("");

  const [analysisResult, setAnalysisResult] =
    useState<ContentItem | null>(null);

  const [selectedListeningFile, setSelectedListeningFile] =
    useState<File | null>(null);
  const [listeningUploading, setListeningUploading] = useState(false);
  const [listeningError, setListeningError] = useState("");
  const [listeningSuccess, setListeningSuccess] = useState("");

  const [pendingItems, setPendingItems] = useState<ContentItem[]>([]);
  const [libraryItems, setLibraryItems] = useState<ContentItem[]>([]);
  const [archivedItems, setArchivedItems] = useState<ContentItem[]>([]);

  const [contentLoading, setContentLoading] = useState(false);
  const [contentError, setContentError] = useState("");
  const [classificationSaving, setClassificationSaving] = useState(false);

  const [classificationDraft, setClassificationDraft] = useState({
    itemId: "",
    examId: "",
    module: "",
    level: "",
    yokdilField: "",
  });

  const [filters, setFilters] = useState({
    exam: "",
    module: "",
    level: "",
  });

  useEffect(() => {
    const unsubscribe = onAuthStateChanged(auth, async (currentUser) => {
      if (!currentUser) {
        setUser(null);
        setPendingItems([]);
        setLibraryItems([]);
        setArchivedItems([]);
        setAnalysisResult(null);
        setChecking(false);
        return;
      }

      try {
        const token = await getIdTokenResult(currentUser, true);

        if (token.claims.admin === true) {
          setUser(currentUser);
          setDenied(false);
        } else {
          setUser(null);
          setDenied(true);
          await signOut(auth);
        }
      } catch {
        setUser(null);
        setError(
          "Yönetici yetkisi doğrulanamadı. Lütfen tekrar giriş yapın."
        );
        await signOut(auth);
      } finally {
        setChecking(false);
      }
    });

    return unsubscribe;
  }, []);

  useEffect(() => {
    if (!user) return;

    let cancelled = false;

    const loadContent = async () => {
      setContentLoading(true);
      setContentError("");

      try {
        const [pending, approved, published, archived] =
          await Promise.all([
            getAdminContentByStatus("PENDING_REVIEW"),
            getAdminContentByStatus("APPROVED"),
            getAdminContentByStatus("PUBLISHED"),
            getAdminContentByStatus("ARCHIVED"),
          ]);

        if (cancelled) return;

        setPendingItems(pending);

        setLibraryItems(
          [...approved, ...published].sort(
            (a, b) => b.id.localeCompare(a.id)
          )
        );

        setArchivedItems(archived);
      } catch (err: unknown) {
        if (cancelled) return;

        setContentError(
          `Firestore içerikleri yüklenemedi: ${
            err instanceof Error
              ? err.message
              : "Bilinmeyen hata"
          }`
        );
      } finally {
        if (!cancelled) setContentLoading(false);
      }
    };

    void loadContent();

    return () => {
      cancelled = true;
    };
  }, [user]);

  const filteredPendingItems = useMemo(
    () => pendingItems.filter((item) => matchesFilters(item, filters)),
    [pendingItems, filters]
  );

  const filteredLibraryItems = useMemo(
    () => libraryItems.filter((item) => matchesFilters(item, filters)),
    [libraryItems, filters]
  );

  const filteredArchivedItems = useMemo(
    () => archivedItems.filter((item) => matchesFilters(item, filters)),
    [archivedItems, filters]
  );

  const handleLogin = async (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    setError("");
    setDenied(false);
    setLoading(true);

    try {
      await signInWithEmailAndPassword(
        auth,
        email.trim(),
        password
      );
    } catch (err: unknown) {
      const message = err instanceof Error ? err.message : "";

      if (message.includes("invalid-credential")) {
        setError("E-posta veya şifre hatalı.");
      } else if (message.includes("too-many-requests")) {
        setError(
          "Çok fazla deneme yapıldı. Bir süre sonra tekrar deneyin."
        );
      } else {
        setError(
          "Giriş yapılamadı. Bilgilerinizi kontrol edip tekrar deneyin."
        );
      }
    } finally {
      setLoading(false);
    }
  };

  const handleLogout = async () => {
    await signOut(auth);
    setUser(null);
    setPassword("");
    setError("");
    setContentError("");
  };

  const fileToBase64 = (file: File): Promise<string> =>
    new Promise((resolve, reject) => {
      const reader = new FileReader();

      reader.onload = () => {
        if (typeof reader.result !== "string") {
          reject(new Error("Dosya okunamadı."));
          return;
        }

        resolve(reader.result);
      };

      reader.onerror = () =>
        reject(new Error("PDF dosyası okunamadı."));

      reader.readAsDataURL(file);
    });

  const handleFileChange = (file?: File) => {
    setAnalysisError("");
    setAnalysisResult(null);

    if (!file) {
      setSelectedFile(null);
      return;
    }

    if (
      file.type !== "application/pdf" &&
      !file.name.toLowerCase().endsWith(".pdf")
    ) {
      setAnalysisError("Lütfen yalnızca PDF dosyası seç.");
      setSelectedFile(null);
      return;
    }

    if (file.size > 7 * 1024 * 1024) {
      setAnalysisError("PDF boyutu en fazla 7 MB olabilir.");
      setSelectedFile(null);
      return;
    }

    setSelectedFile(file);
  };

  const handleVocabularyFileChange = (file?: File) => {
    setVocabularyAnalysisError("");
    setAnalysisResult(null);

    if (!file) {
      setSelectedVocabularyFile(null);
      return;
    }

    if (
      file.type !== "application/pdf" &&
      !file.name.toLowerCase().endsWith(".pdf")
    ) {
      setVocabularyAnalysisError("Lütfen yalnızca PDF dosyası seç.");
      setSelectedVocabularyFile(null);
      return;
    }

    if (file.size > 7 * 1024 * 1024) {
      setVocabularyAnalysisError(
        "Kelime PDF dosyası en fazla 7 MB olabilir."
      );
      setSelectedVocabularyFile(null);
      return;
    }

    setSelectedVocabularyFile(file);
  };

  const analyzePdf = async (
    file: File,
    analysisMode: PdfAnalysisMode
  ) => {
    if (!user) return;

    const isVocabularyMode = analysisMode === "VOCABULARY";

    if (isVocabularyMode) {
      setVocabularyAnalyzing(true);
      setVocabularyAnalysisError("");
    } else {
      setAnalyzing(true);
      setAnalysisError("");
    }

    setAnalysisResult(null);
    setContentError("");

    try {
      const idToken = await user.getIdToken(true);
      const pdfBase64 = await fileToBase64(file);

      const response = await fetch(
        `${AI_SERVER_URL}/analyzeLearningPdf`,
        {
          method: "POST",
          headers: {
            "Content-Type": "application/json",
            Authorization: `Bearer ${idToken}`,
          },
          body: JSON.stringify({
            pdfBase64,
            fileName: file.name,
            analysisMode,
          }),
        }
      );

      const result = await response.json();

      if (!response.ok || !result.success) {
        throw new Error(
          result.message ||
            `PDF analiz isteği başarısız: ${response.status}`
        );
      }

      if (!isRecord(result.data)) {
        throw new Error(
          "AI sunucusu geçerli bir içerik verisi döndürmedi."
        );
      }

      if (isVocabularyMode) {
        const vocabulary = Array.isArray(result.data.vocabulary)
          ? result.data.vocabulary
          : [];

        if (vocabulary.length === 0) {
          throw new Error(
            "Bu PDF dosyasından kelime kaydı çıkarılamadı."
          );
        }
      }

      const savedItem = await saveAnalyzedPdf(
        file.name,
        result.data,
        user.email || user.uid,
        analysisMode
      );

      setAnalysisResult(savedItem);

      setPendingItems((previous) => [
        savedItem,
        ...previous.filter((item) => item.id !== savedItem.id),
      ]);

      if (isVocabularyMode) {
        setSelectedVocabularyFile(null);
      } else {
        setSelectedFile(null);
      }

      setSection("analysis");
    } catch (err: unknown) {
      const message =
        err instanceof Error ? err.message : "PDF analiz edilemedi.";

      const friendlyMessage = message.includes("Failed to fetch")
        ? "AI sunucusuna ulaşılamadı. Firebase Functions Emulator çalışıyor mu kontrol et."
        : message;

      if (isVocabularyMode) {
        setVocabularyAnalysisError(friendlyMessage);
      } else {
        setAnalysisError(friendlyMessage);
      }
    } finally {
      if (isVocabularyMode) {
        setVocabularyAnalyzing(false);
      } else {
        setAnalyzing(false);
      }
    }
  };

  const handleAnalyzePdf = async () => {
    if (selectedFile) {
      await analyzePdf(selectedFile, "GENERAL");
    }
  };

  const handleAnalyzeVocabularyPdf = async () => {
    if (selectedVocabularyFile) {
      await analyzePdf(selectedVocabularyFile, "VOCABULARY");
    }
  };

  const handleListeningFileChange = (file?: File) => {
    setListeningError("");
    setListeningSuccess("");

    if (!file) {
      setSelectedListeningFile(null);
      return;
    }

    const name = file.name.toLowerCase();

    if (!name.endsWith(".wav") && !name.endsWith(".mp3")) {
      setListeningError("Lütfen WAV veya MP3 ses dosyası seçin.");
      setSelectedListeningFile(null);
      return;
    }

    if (file.size > 10 * 1024 * 1024) {
      setListeningError("Ses dosyası en fazla 10 MB olabilir.");
      setSelectedListeningFile(null);
      return;
    }

    setSelectedListeningFile(file);
  };

  const handleUploadListening = async () => {
    if (!user || !selectedListeningFile) return;

    setListeningUploading(true);
    setListeningError("");
    setListeningSuccess("");

    try {
      const safeName = selectedListeningFile.name.replace(
        /[^a-zA-Z0-9._-]/g,
        "_"
      );

      const storagePath =
        `listening/${user.uid}/${Date.now()}_${safeName}`;

      const isMp3 = selectedListeningFile.name
        .toLowerCase()
        .endsWith(".mp3");

      const { data, error } = await supabase.storage
        .from("listening-audio")
        .upload(storagePath, selectedListeningFile, {
          contentType: isMp3 ? "audio/mpeg" : "audio/wav",
          upsert: false,
        });

      if (error) {
        throw new Error(`Supabase ses yükleme hatası: ${error.message}`);
      }

      const { data: publicData } = supabase.storage
        .from("listening-audio")
        .getPublicUrl(data.path);

      const savedItem = await saveListeningContent(
        publicData.publicUrl,
        storagePath,
        selectedListeningFile.name,
        user.email || user.uid
      );

      setPendingItems((previous) => [
        savedItem,
        ...previous.filter((item) => item.id !== savedItem.id),
      ]);

      setSelectedListeningFile(null);
      setListeningSuccess(
        "Listening içeriği yüklendi ve onay kuyruğuna eklendi."
      );
    } catch (err: unknown) {
      setListeningError(
        err instanceof Error
          ? err.message
          : "Listening yüklemesi başarısız."
      );
    } finally {
      setListeningUploading(false);
    }
  };

  const replaceItemInLists = (updatedItem: ContentItem) => {
    const replace = (items: ContentItem[]) =>
      items.map((item) =>
        item.id === updatedItem.id ? updatedItem : item
      );

    setPendingItems(replace);
    setLibraryItems(replace);
    setArchivedItems(replace);
    setAnalysisResult((current) =>
      current?.id === updatedItem.id ? updatedItem : current
    );
  };

  const approveItem = async (item: ContentItem) => {
    if (!user) return;

    setContentError("");

    try {
      await approveAdminContent(
        item.id,
        user.email || user.uid
      );

      const updatedItem: ContentItem = {
        ...item,
        status: "APPROVED",
      };

      setPendingItems((previous) =>
        previous.filter((entry) => entry.id !== item.id)
      );

      setLibraryItems((previous) => [
        updatedItem,
        ...previous.filter((entry) => entry.id !== item.id),
      ]);

      setAnalysisResult(updatedItem);
      setSection("library");
    } catch (err: unknown) {
      setContentError(
        `İçerik onaylanamadı: ${
          err instanceof Error ? err.message : "Bilinmeyen hata"
        }`
      );
    }
  };

  const rejectItem = async (item: ContentItem) => {
    if (!user) return;

    setContentError("");

    try {
      await rejectAdminContent(item.id, user.email || user.uid);

      setPendingItems((previous) =>
        previous.filter((entry) => entry.id !== item.id)
      );

      if (analysisResult?.id === item.id) {
        setAnalysisResult(null);
      }
    } catch (err: unknown) {
      setContentError(
        `İçerik reddedilemedi: ${
          err instanceof Error ? err.message : "Bilinmeyen hata"
        }`
      );
    }
  };

  const publishItem = async (item: ContentItem) => {
    setContentError("");

    try {
      await publishAdminContent(item.id);

      const updatedItem: ContentItem = {
        ...item,
        status: "PUBLISHED",
      };

      setLibraryItems((previous) => [
        updatedItem,
        ...previous.filter((entry) => entry.id !== item.id),
      ]);

      setAnalysisResult((current) =>
        current?.id === item.id ? updatedItem : current
      );
    } catch (err: unknown) {
      setContentError(
        `İçerik yayımlanamadı: ${
          err instanceof Error ? err.message : "Bilinmeyen hata"
        }`
      );
    }
  };

  const archiveItem = async (item: ContentItem) => {
    const confirmed = window.confirm(
      `"${item.data.title || item.fileName}" içeriğini arşivlemek istiyor musun? Öğrencilerin erişimi kapatılacak.`
    );

    if (!confirmed) return;

    setContentError("");

    try {
      await archiveAdminContent(item.id);

      const updatedItem: ContentItem = {
        ...item,
        status: "ARCHIVED",
      };

      setLibraryItems((previous) =>
        previous.filter((entry) => entry.id !== item.id)
      );

      setPendingItems((previous) =>
        previous.filter((entry) => entry.id !== item.id)
      );

      setArchivedItems((previous) => [
        updatedItem,
        ...previous.filter((entry) => entry.id !== item.id),
      ]);

      setAnalysisResult((current) =>
        current?.id === item.id ? updatedItem : current
      );
    } catch (err: unknown) {
      setContentError(
        `İçerik arşivlenemedi: ${
          err instanceof Error ? err.message : "Bilinmeyen hata"
        }`
      );
    }
  };

  const restoreItem = async (item: ContentItem) => {
    setContentError("");

    try {
      await restoreAdminContent(item.id);

      const updatedItem: ContentItem = {
        ...item,
        status: "APPROVED",
      };

      setArchivedItems((previous) =>
        previous.filter((entry) => entry.id !== item.id)
      );

      setLibraryItems((previous) => [
        updatedItem,
        ...previous.filter((entry) => entry.id !== item.id),
      ]);

      setAnalysisResult((current) =>
        current?.id === item.id ? updatedItem : current
      );
    } catch (err: unknown) {
      setContentError(
        `İçerik geri yüklenemedi: ${
          err instanceof Error ? err.message : "Bilinmeyen hata"
        }`
      );
    }
  };

  const deleteItem = async (item: ContentItem) => {
    const confirmed = window.confirm(
      `"${item.data.title || item.fileName}" içeriğini kalıcı olarak silmek istediğine emin misin? Bu işlem geri alınamaz.`
    );

    if (!confirmed) return;

    setContentError("");

    try {
      await deleteAdminContent(item.id);

      setPendingItems((previous) =>
        previous.filter((entry) => entry.id !== item.id)
      );

      setLibraryItems((previous) =>
        previous.filter((entry) => entry.id !== item.id)
      );

      setArchivedItems((previous) =>
        previous.filter((entry) => entry.id !== item.id)
      );

      if (analysisResult?.id === item.id) {
        setAnalysisResult(null);
      }
    } catch (err: unknown) {
      setContentError(
        `İçerik silinemedi: ${
          err instanceof Error ? err.message : "Bilinmeyen hata"
        }`
      );
    }
  };

  useEffect(() => {
    if (!analysisResult) return;

    const admin = getAdminClassification(analysisResult);
    const ai = getAiClassification(analysisResult);
    const initial = admin ?? ai;

    setClassificationDraft({
      itemId: analysisResult.id,
      examId: String(initial.examId || ""),
      module: String(initial.module || ""),
      level: String(initial.level || "UNKNOWN"),
      yokdilField: String(initial.yokdilField || ""),
    });
  }, [analysisResult]);

  const saveClassification = async (item: ContentItem) => {
    if (classificationDraft.itemId !== item.id) return;

    setClassificationSaving(true);
    setContentError("");

    try {
      await updateAdminClassification(item.id, {
        examId: classificationDraft.examId,
        module: classificationDraft.module,
        level: classificationDraft.level,
        yokdilField: classificationDraft.yokdilField || null,
        confirmedBy: user?.email || user?.uid || "admin",
      });

      const updatedAdminClassification = {
        examId: classificationDraft.examId,
        module: classificationDraft.module,
        level: classificationDraft.level,
        yokdilField:
          classificationDraft.examId === "YOKDIL"
            ? classificationDraft.yokdilField
            : null,
        confirmed: true,
        confirmedBy: user?.email || user?.uid || "admin",
        confirmedAt: Date.now(),
      };

      const nextData = {
        ...item.data,
        examId: classificationDraft.examId,
        module: classificationDraft.module,
        level: classificationDraft.level,
        yokdilField: updatedAdminClassification.yokdilField,
        detectedModules: [classificationDraft.module],
        adminClassification: updatedAdminClassification,
        classification: {
          ...(item.data.classification || {}),
          examId: classificationDraft.examId,
          module: classificationDraft.module,
          level: classificationDraft.level,
          yokdilField: updatedAdminClassification.yokdilField,
          needsAdminConfirmation: false,
        },
      };

      const updatedItem: ContentItem = {
        ...item,
        data: nextData,
      };

      replaceItemInLists(updatedItem);
    } catch (err: unknown) {
      setContentError(
        err instanceof Error
          ? err.message
          : "Sınıflandırma kaydedilemedi."
      );
    } finally {
      setClassificationSaving(false);
    }
  };

  const openSection = (next: Section) => {
    setSection(next);

    if (next === "analysis" && !analysisResult) {
      const firstItem =
        pendingItems[0] ||
        libraryItems[0] ||
        archivedItems[0] ||
        null;

      if (firstItem) setAnalysisResult(firstItem);
    }
  };

  const renderItemDetails = (item: ContentItem) => {
    const data = item.data || {};
    const classification = data.classification || {};
    const aiClassification = getAiClassification(item);
    const adminClassification = getAdminClassification(item);
    const qualityReport = analyzeContentQuality(data);

    const vocabulary = toItems(data.vocabulary);
    const readingItems = toItems(data.reading);
    const questions = toItems(data.questions);
    const translationTasks = toItems(
      data.translationTasks ?? data.translations
    );
    const writingTasks = toItems(
      data.writingTasks ?? data.writing
    );

    const detectedModules = getList(data.detectedModules);

    return (
      <div className="analysis-result">
        <div className="result-heading">
          <div>
            <span className="eyebrow">İÇERİK İNCELEME RAPORU</span>
            <h2>{data.title || item.fileName}</h2>
            <p>
              {data.summary ||
                "PDF dosyasından çıkarılan içeriklerin yönetici incelemesi."}
            </p>
          </div>

          <span className={`status-badge status-${item.status.toLowerCase()}`}>
            {getStatusLabel(item.status)}
          </span>
        </div>

        <div className="result-meta">
          <span>Dosya: {item.fileName}</span>
          <span>Durum: {getStatusLabel(item.status)}</span>
        </div>

        <div className="quality-card">
          <div className="quality-top">
            <div>
              <span className="eyebrow">OTOMATİK KONTROL</span>
              <h3>İçerik kalite değerlendirmesi</h3>
              <p>
                Yapısal kontroller yapılmıştır. Akademik doğruluk ve
                cevap anahtarları yönetici tarafından incelenmelidir.
              </p>
            </div>

            <div className="quality-score">
              <strong>{qualityReport.score}</strong>
              <span>/ 100</span>
              <small>Kalite puanı</small>
            </div>
          </div>

          <div className="quality-stats">
            <div>
              <strong>{qualityReport.errors}</strong>
              <span>Hata</span>
            </div>
            <div>
              <strong>{qualityReport.warnings}</strong>
              <span>Uyarı</span>
            </div>
            <div>
              <strong>
                {qualityReport.classificationConfidence === null
                  ? "—"
                  : `%${Math.round(qualityReport.classificationConfidence)}`}
              </strong>
              <span>Sınıflandırma güveni</span>
            </div>
          </div>

          {qualityReport.issues.length > 0 ? (
            <div className="quality-issues">
              <h4>Kontrol bulguları</h4>

              {qualityReport.issues.map(
                (issue: ContentQualityIssue, index: number) => (
                  <div
                    className={`quality-issue ${
                      issue.severity === "ERROR"
                        ? "issue-error"
                        : "issue-warning"
                    }`}
                    key={`${issue.code}-${index}`}
                  >
                    <strong>{issue.title}</strong>
                    <p>
                      {issue.description}
                      {issue.location ? ` · ${issue.location}` : ""}
                    </p>
                  </div>
                )
              )}
            </div>
          ) : (
            <p className="quality-clean">
              Otomatik yapısal kontrolde eksik veya uyarı bulunmadı.
              Yayımlamadan önce içerikleri ve cevapları yine de incele.
            </p>
          )}
        </div>

        <DetailSection
          title="Kelimeler"
          count={vocabulary.length}
          description="Akademik kelimeler, Türkçe anlamları ve İngilizce açıklamaları."
        >
          {vocabulary.length === 0 ? (
            <EmptyContent>PDF içerisinden kelime kaydı çıkarılmadı.</EmptyContent>
          ) : (
            <div className="vocabulary-list">
              {vocabulary.map((word, index) => (
                <article className="vocabulary-card" key={index}>
                  <div className="vocabulary-title">
                    <h4>{getFirst(word, ["word", "term", "english"])}</h4>
                    {word.level && (
                      <span className="mini-tag">{word.level}</span>
                    )}
                  </div>

                  <div className="vocabulary-meanings">
                    <div className="content-field">
                      <strong>Türkçe anlamı</strong>
                      <p>{getTurkishMeaning(word)}</p>
                    </div>

                    <div className="content-field">
                      <strong>İngilizce açıklaması</strong>
                      <p>{getEnglishDefinition(word)}</p>
                    </div>
                  </div>

                  {getList(word.synonyms).length > 0 && (
                    <div className="content-field">
                      <strong>Eş anlamlılar</strong>
                      <div className="inline-tags">
                        {getList(word.synonyms).map((value, i) => (
                          <span key={i}>{value}</span>
                        ))}
                      </div>
                    </div>
                  )}

                  {getList(word.collocations).length > 0 && (
                    <div className="content-field">
                      <strong>Collocation’lar</strong>
                      <div className="inline-tags">
                        {getList(word.collocations).map((value, i) => (
                          <span key={i}>{value}</span>
                        ))}
                      </div>
                    </div>
                  )}

                  {getList(word.examples).length > 0 && (
                    <div className="content-field">
                      <strong>Örnek kullanımlar</strong>
                      {getList(word.examples).map((example, i) => (
                        <p className="example-line" key={i}>{example}</p>
                      ))}
                    </div>
                  )}
                </article>
              ))}
            </div>
          )}
        </DetailSection>

        <DetailSection
          title="Reading"
          count={readingItems.length}
          description="Okuma parçalarının metinleri ve ilgili soruları."
        >
          {readingItems.length === 0 ? (
            <EmptyContent>PDF içerisinden okuma metni çıkarılmadı.</EmptyContent>
          ) : (
            <div className="reading-list">
              {readingItems.map((reading, index) => {
                const readingQuestions = toItems(reading.questions);

                return (
                  <article className="reading-card" key={index}>
                    <span className="eyebrow">OKUMA PARÇASI {index + 1}</span>
                    <h4>
                      {getFirst(
                        reading,
                        ["title", "heading", "topic"],
                        `Okuma metni ${index + 1}`
                      )}
                    </h4>

                    {reading.summary && (
                      <p className="reading-summary">
                        {displayValue(reading.summary)}
                      </p>
                    )}

                    <div className="reading-text">
                      {getFirst(
                        reading,
                        ["text", "passage", "content", "fullText", "paragraph"],
                        "Bu kayıt için tam metin bulunamadı."
                      )}
                    </div>

                    {readingQuestions.map((question, qIndex) => (
                      <div className="embedded-question" key={qIndex}>
                        <strong>
                          {qIndex + 1}.{" "}
                          {getFirst(question, ["question", "text", "prompt"])}
                        </strong>
                        {getList(question.options).length > 0 && (
                          <ul>
                            {getList(question.options).map((option, i) => (
                              <li key={i}>{option}</li>
                            ))}
                          </ul>
                        )}
                        <p>
                          Cevap:{" "}
                          {getFirst(
                            question,
                            ["correctAnswer", "answer", "correct_answer"]
                          )}
                        </p>
                      </div>
                    ))}
                  </article>
                );
              })}
            </div>
          )}
        </DetailSection>

        <DetailSection
          title="Soru bankası"
          count={questions.length}
          description="Sorular, seçenekler, cevap anahtarları ve açıklamalar."
        >
          {questions.length === 0 ? (
            <EmptyContent>PDF içerisinden bağımsız soru kaydı çıkarılmadı.</EmptyContent>
          ) : (
            <div className="question-list">
              {questions.map((question, index) => (
                <article className="question-card" key={index}>
                  <div className="question-card-top">
                    <span className="mini-tag">
                      {getFirst(question, ["type", "questionType", "category"], "Soru")}
                    </span>
                    <span className="question-number">Soru {index + 1}</span>
                  </div>

                  <h4>
                    {getFirst(
                      question,
                      ["question", "text", "prompt", "questionText"],
                      "Soru metni bulunamadı."
                    )}
                  </h4>

                  {getList(question.options).length > 0 ? (
                    <ol className="option-list" type="A">
                      {getList(question.options).map((option, i) => (
                        <li key={i}>{option}</li>
                      ))}
                    </ol>
                  ) : (
                    <p className="missing-info">Seçenek çıkarılmadı.</p>
                  )}

                  <div className="answer-box">
                    <strong>Doğru cevap</strong>
                    <p>
                      {getFirst(
                        question,
                        ["correctAnswer", "answer", "correct_answer"]
                      )}
                    </p>
                  </div>

                  <div className="explanation-box">
                    <strong>Çözüm açıklaması</strong>
                    <p>
                      {getFirst(
                        question,
                        ["explanation", "solution", "answerExplanation"]
                      )}
                    </p>
                  </div>
                </article>
              ))}
            </div>
          )}
        </DetailSection>

        <DetailSection
          title="Çeviri çalışmaları"
          count={translationTasks.length}
          description="Kaynak cümle veya paragraf ile orijinal çeviri."
        >
          {translationTasks.length === 0 ? (
            <EmptyContent>PDF içerisinden çeviri görevi çıkarılmadı.</EmptyContent>
          ) : (
            <div className="translation-list">
              {translationTasks.map((task, index) => (
                <article className="translation-card" key={index}>
                  <span className="eyebrow">ÇEVİRİ GÖREVİ {index + 1}</span>
                  <div className="translation-column">
                    <strong>Kaynak metin</strong>
                    <p>
                      {getFirst(
                        task,
                        ["sourceText", "originalText", "text", "source"]
                      )}
                    </p>
                  </div>
                  <div className="translation-column translation-answer">
                    <strong>Orijinal çeviri</strong>
                    <p>
                      {getFirst(
                        task,
                        [
                          "originalTranslation",
                          "translation",
                          "translatedText",
                          "answer",
                          "turkishTranslation",
                        ]
                      )}
                    </p>
                  </div>
                </article>
              ))}
            </div>
          )}
        </DetailSection>

        <DetailSection
          title="Writing görevleri"
          count={writingTasks.length}
          description="Yazma görevlerinin yönergeleri ve kelime sınırları."
        >
          {writingTasks.length === 0 ? (
            <EmptyContent>PDF içerisinden Writing görevi çıkarılmadı.</EmptyContent>
          ) : (
            <div className="writing-list">
              {writingTasks.map((task, index) => (
                <article className="writing-card" key={index}>
                  <span className="eyebrow">WRITING GÖREVİ {index + 1}</span>
                  <h4>
                    {getFirst(task, ["title", "taskType", "type"], "Yazma görevi")}
                  </h4>
                  <div className="content-field">
                    <strong>Görev yönergesi</strong>
                    <p>
                      {getFirst(
                        task,
                        ["prompt", "instruction", "task", "description"]
                      )}
                    </p>
                  </div>
                  <div className="word-limit-row">
                    <div>
                      <span>Minimum kelime</span>
                      <strong>
                        {getFirst(task, ["minWords", "minimumWords", "wordLimitMin"])}
                      </strong>
                    </div>
                    <div>
                      <span>Maksimum kelime</span>
                      <strong>
                        {getFirst(task, ["maxWords", "maximumWords", "wordLimitMax"])}
                      </strong>
                    </div>
                  </div>
                </article>
              ))}
            </div>
          )}
        </DetailSection>

        <DetailSection
          title="Sınıflandırma"
          description="AI önerisi ve yönetici tarafından onaylanan sınıflandırma ayrı saklanır."
        >
          <div className="classification-grid">
            <div className="classification-item">
              <span>AI sınav önerisi</span>
              <strong>{getExamLabel(aiClassification.examId)}</strong>
            </div>
            <div className="classification-item">
              <span>AI modül önerisi</span>
              <strong>{getModuleLabel(aiClassification.module)}</strong>
            </div>
            <div className="classification-item">
              <span>AI seviye önerisi</span>
              <strong>{aiClassification.level || "Belirsiz"}</strong>
            </div>
            <div className="classification-item">
              <span>AI güven oranı</span>
              <strong>
                {typeof aiClassification.confidence === "number"
                  ? `%${Math.round(
                      aiClassification.confidence > 1
                        ? aiClassification.confidence
                        : aiClassification.confidence * 100
                    )}`
                  : "Belirtilmedi"}
              </strong>
            </div>
          </div>

          <div className="classification-warning" style={{ marginTop: 12 }}>
            {adminClassification
              ? `Yönetici sınıflandırması onaylandı. Onaylayan: ${adminClassification.confirmedBy || "Yönetici"}`
              : "Henüz yönetici sınıflandırması kaydedilmedi. İçeriği yayımlamak için aşağıdaki alanları doldurup kaydet."}
          </div>

          <div className="classification-grid" style={{ marginTop: 16 }}>
            <label className="classification-item">
              <span>Yönetici sınav seçimi</span>
              <select
                value={
                  classificationDraft.itemId === item.id
                    ? classificationDraft.examId
                    : String(classification.examId || "")
                }
                onChange={(event) =>
                  setClassificationDraft((current) => ({
                    ...current,
                    itemId: item.id,
                    examId: event.target.value,
                  }))
                }
              >
                <option value="">Sınav seç</option>
                {EXAMS.map((exam) => (
                  <option key={exam.value} value={exam.value}>
                    {exam.label}
                  </option>
                ))}
              </select>
            </label>

            <label className="classification-item">
              <span>Yönetici modül seçimi</span>
              <select
                value={
                  classificationDraft.itemId === item.id
                    ? classificationDraft.module
                    : String(classification.module || "")
                }
                onChange={(event) =>
                  setClassificationDraft((current) => ({
                    ...current,
                    itemId: item.id,
                    module: event.target.value,
                  }))
                }
              >
                <option value="">Modül seç</option>
                {MODULES.map((module) => (
                  <option key={module.value} value={module.value}>
                    {module.label}
                  </option>
                ))}
              </select>
            </label>

            <label className="classification-item">
              <span>Yönetici seviye seçimi</span>
              <select
                value={
                  classificationDraft.itemId === item.id
                    ? classificationDraft.level
                    : String(classification.level || "UNKNOWN")
                }
                onChange={(event) =>
                  setClassificationDraft((current) => ({
                    ...current,
                    itemId: item.id,
                    level: event.target.value,
                  }))
                }
              >
                <option value="UNKNOWN">Belirsiz</option>
                {LEVELS.map((level) => (
                  <option key={level} value={level}>
                    {level}
                  </option>
                ))}
              </select>
            </label>

            <label className="classification-item">
              <span>YÖKDİL alanı</span>
              <select
                value={
                  classificationDraft.itemId === item.id
                    ? classificationDraft.yokdilField
                    : String(classification.yokdilField || "")
                }
                onChange={(event) =>
                  setClassificationDraft((current) => ({
                    ...current,
                    itemId: item.id,
                    yokdilField: event.target.value,
                  }))
                }
              >
                <option value="">Alan seç</option>
                <option value="SCIENCE">Fen</option>
                <option value="HEALTH">Sağlık</option>
                <option value="SOCIAL">Sosyal</option>
              </select>
            </label>
          </div>

          <button
            type="button"
            style={{ ...styles.button, marginTop: 14 }}
            disabled={classificationSaving}
            onClick={() => void saveClassification(item)}
          >
            {classificationSaving
              ? "Kaydediliyor..."
              : "Yönetici sınıflandırmasını kaydet"}
          </button>

          {detectedModules.length > 0 && (
            <div className="content-field" style={{ marginTop: 15 }}>
              <strong>AI tarafından tespit edilen modüller</strong>
              <div className="inline-tags">
                {detectedModules.map((module, index) => (
                  <span key={index}>{module}</span>
                ))}
              </div>
            </div>
          )}
        </DetailSection>

        {getList(data.warnings).length > 0 && (
          <div className="ai-warning-panel">
            <h3>AI analiz uyarıları</h3>
            <ul>
              {getList(data.warnings).map((warning, index) => (
                <li key={index}>{warning}</li>
              ))}
            </ul>
          </div>
        )}

        <div className="result-actions">
          {item.status === "PENDING_REVIEW" && (
            <>
              <button
                style={styles.button}
                onClick={() => void approveItem(item)}
              >
                İçeriği onayla
              </button>
              <button
                style={styles.danger}
                onClick={() => void rejectItem(item)}
              >
                Reddet
              </button>
            </>
          )}

          {item.status === "APPROVED" && (
            <button
              style={styles.button}
              onClick={() => void publishItem(item)}
            >
              Öğrencilere yayımla
            </button>
          )}

          {(item.status === "APPROVED" ||
            item.status === "PUBLISHED") && (
            <button
              style={styles.secondary}
              onClick={() => void archiveItem(item)}
            >
              Arşivle
            </button>
          )}

          {item.status === "ARCHIVED" && (
            <button
              style={styles.button}
              onClick={() => void restoreItem(item)}
            >
              Arşivden geri yükle
            </button>
          )}

          <button
            style={styles.danger}
            onClick={() => void deleteItem(item)}
          >
            Kalıcı olarak sil
          </button>
        </div>
      </div>
    );
  };

  const renderFilters = () => (
    <div
      style={{
        ...styles.panel,
        display: "flex",
        flexWrap: "wrap",
        gap: 12,
        alignItems: "end",
      }}
    >
      <label style={{ flex: "1 1 170px" }}>
        <span>Sınava göre filtrele</span>
        <select
          style={styles.filter}
          value={filters.exam}
          onChange={(event) =>
            setFilters((current) => ({
              ...current,
              exam: event.target.value,
            }))
          }
        >
          <option value="">Tüm sınavlar</option>
          {EXAMS.map((exam) => (
            <option key={exam.value} value={exam.value}>
              {exam.label}
            </option>
          ))}
        </select>
      </label>

      <label style={{ flex: "1 1 170px" }}>
        <span>Modüle göre filtrele</span>
        <select
          style={styles.filter}
          value={filters.module}
          onChange={(event) =>
            setFilters((current) => ({
              ...current,
              module: event.target.value,
            }))
          }
        >
          <option value="">Tüm modüller</option>
          {MODULES.map((module) => (
            <option key={module.value} value={module.value}>
              {module.label}
            </option>
          ))}
        </select>
      </label>

      <label style={{ flex: "1 1 140px" }}>
        <span>Seviyeye göre filtrele</span>
        <select
          style={styles.filter}
          value={filters.level}
          onChange={(event) =>
            setFilters((current) => ({
              ...current,
              level: event.target.value,
            }))
          }
        >
          <option value="">Tüm seviyeler</option>
          {LEVELS.map((level) => (
            <option key={level} value={level}>
              {level}
            </option>
          ))}
          <option value="UNKNOWN">Belirsiz</option>
        </select>
      </label>

      <button
        style={styles.secondary}
        onClick={() =>
          setFilters({ exam: "", module: "", level: "" })
        }
      >
        Filtreleri temizle
      </button>
    </div>
  );

  const renderContentCard = (
    item: ContentItem,
    mode: "pending" | "library" | "archive"
  ) => {
    const report = analyzeContentQuality(item.data);

    return (
      <div className="content-list-card" key={item.id}>
        <div className="content-list-top">
          <div>
            <span className="eyebrow">
              {mode === "pending"
                ? "İNCELEME BEKLİYOR"
                : mode === "archive"
                  ? "ARŞİVLENMİŞ İÇERİK"
                  : "İÇERİK KAYDI"}
            </span>
            <h3>{item.data.title || item.fileName}</h3>
            <p>{item.fileName}</p>
          </div>

          <span className={`status-badge status-${item.status.toLowerCase()}`}>
            {getStatusLabel(item.status)}
          </span>
        </div>

        <p className="content-list-summary">
          {item.data.summary || "Özet bulunamadı."}
        </p>

        <ClassificationBadges item={item} />

        {mode === "pending" && (
          <div className="review-stats">
            <span>
              Kalite puanı: <strong>{report.score}/100</strong>
            </span>
            <span>
              Hata: <strong>{report.errors}</strong>
            </span>
            <span>
              Uyarı: <strong>{report.warnings}</strong>
            </span>
          </div>
        )}

        <div className="content-list-actions">
          <button
            style={styles.secondary}
            onClick={() => {
              setAnalysisResult(item);
              setSection("analysis");
            }}
          >
            Ayrıntılı incele
          </button>

          {mode === "pending" && (
            <>
              <button
                style={styles.button}
                onClick={() => void approveItem(item)}
              >
                Onayla
              </button>
              <button
                style={styles.danger}
                onClick={() => void rejectItem(item)}
              >
                Reddet
              </button>
            </>
          )}

          {mode === "library" && item.status === "APPROVED" && (
            <button
              style={styles.button}
              onClick={() => void publishItem(item)}
            >
              Öğrencilere yayımla
            </button>
          )}

          {mode === "library" && (
            <button
              style={styles.secondary}
              onClick={() => void archiveItem(item)}
            >
              Arşivle
            </button>
          )}

          {mode === "archive" && (
            <button
              style={styles.button}
              onClick={() => void restoreItem(item)}
            >
              Geri yükle
            </button>
          )}

          <button
            style={styles.danger}
            onClick={() => void deleteItem(item)}
          >
            {mode === "pending" ? "Kalıcı sil" : "Sil"}
          </button>
        </div>
      </div>
    );
  };

  if (checking) {
    return (
      <main className="loading-screen">
        <div className="loading-logo">AD</div>
        <div className="loader" />
        <p>Yönetici paneli hazırlanıyor...</p>
      </main>
    );
  }

  if (!user) {
    return (
      <main className="login-page">
        <div className="login-decoration decoration-one" />
        <div className="login-decoration decoration-two" />

        <section className="login-card">
          <div className="brand">
            <div className="brand-logo">AD</div>
            <div>
              <div className="brand-name">Akademik Dil</div>
              <div className="brand-caption">YÖNETİM SİSTEMİ</div>
            </div>
          </div>

          <div className="login-heading">
            <span className="eyebrow">YÖNETİCİ GİRİŞİ</span>
            <h1>Tekrar hoş geldin.</h1>
            <p>
              Akademik içeriklerini incelemek, düzenlemek ve
              yayımlamak için yönetici hesabınla giriş yap.
            </p>
          </div>

          <form onSubmit={handleLogin} className="login-form">
            <label htmlFor="email">E-posta adresi</label>
            <input
              id="email"
              type="email"
              placeholder="yonetici@ornek.com"
              value={email}
              onChange={(event) => setEmail(event.target.value)}
              autoComplete="username"
              required
            />

            <label htmlFor="password">Şifre</label>
            <input
              id="password"
              type="password"
              placeholder="Şifrenizi girin"
              value={password}
              onChange={(event) => setPassword(event.target.value)}
              autoComplete="current-password"
              required
            />

            {error && <div className="alert error-alert">{error}</div>}

            {denied && (
              <div className="alert error-alert">
                Bu hesapta yönetici yetkisi bulunmuyor.
              </div>
            )}

            <button className="login-button" type="submit" disabled={loading}>
              {loading ? "Giriş yapılıyor..." : "Yönetici olarak giriş yap"}
              {!loading && <span>→</span>}
            </button>
          </form>

          <div className="login-footer">
            <span className="secure-dot" />
            Güvenli yönetici erişimi
          </div>
        </section>

        <footer className="page-footer">
          © {new Date().getFullYear()} Akademik Dil · Yönetim Paneli
        </footer>
      </main>
    );
  }

  const navItems: {
    id: Section;
    icon: string;
    label: string;
  }[] = [
    { id: "overview", icon: "▦", label: "Genel Bakış" },
    { id: "upload", icon: "⇧", label: "PDF İçerik Yükleme" },
    { id: "analysis", icon: "✧", label: "PDF Analiz Sonuçları" },
    { id: "approvals", icon: "✓", label: "Onay Bekleyenler" },
    { id: "library", icon: "▤", label: "İçerik Kütüphanesi" },
  ];

  const pageTitles: Record<Section, string> = {
    overview: "Genel Bakış",
    upload: "PDF İçerik Yükleme",
    analysis: "PDF Analiz Sonuçları",
    approvals: "Onay Bekleyenler",
    library: "İçerik Kütüphanesi",
  };

  return (
    <main className="dashboard">
      <aside className="sidebar">
        <div className="brand sidebar-brand">
          <div className="brand-logo">AD</div>
          <div>
            <div className="brand-name">Akademik Dil</div>
            <div className="brand-caption">YÖNETİM PANELİ</div>
          </div>
        </div>

        <div className="sidebar-label">ÇALIŞMA ALANI</div>

        {navItems.map((item) => (
          <button
            key={item.id}
            className={`sidebar-item ${section === item.id ? "active" : ""}`}
            onClick={() => openSection(item.id)}
          >
            <span>{item.icon}</span>
            {item.label}

            {item.id === "approvals" && pendingItems.length > 0 && (
              <small>{pendingItems.length}</small>
            )}
          </button>
        ))}

        <div className="sidebar-bottom">
          <div className="admin-avatar">
            {(user.email?.[0] || "Y").toUpperCase()}
          </div>

          <div className="admin-info">
            <strong>Yönetici</strong>
            <span>{user.email}</span>
          </div>

          <button
            className="logout-button"
            onClick={handleLogout}
            title="Çıkış yap"
          >
            ↪
          </button>
        </div>
      </aside>

      <section className="dashboard-main">
        <header className="topbar">
          <div>
            <span className="breadcrumb">
              Yönetim / {pageTitles[section]}
            </span>
            <h1>{pageTitles[section]}</h1>
          </div>

          <div className="topbar-right">
            <span className="admin-status">
              <span className="secure-dot" />
              Yönetici oturumu açık
            </span>
          </div>
        </header>

        {contentError && (
          <div
            className="alert error-alert"
            style={{ margin: "20px 28px 0" }}
          >
            {contentError}
          </div>
        )}

        {contentLoading && (
          <div className="content-loading">
            <div className="loader small-loader" />
            Firestore içerikleri yükleniyor...
          </div>
        )}

        {section === "overview" && (
          <div style={styles.page}>
            <div className="welcome-banner">
              <div>
                <span className="eyebrow light-eyebrow">
                  AKADEMİK DİL YÖNETİMİ
                </span>
                <h2>Akademik içeriklerini yönet.</h2>
                <p>
                  PDF kaynaklarını yükle, AI tarafından çıkarılan
                  eğitim materyallerini incele ve onayladıklarını
                  öğrencilere yayımla.
                </p>
              </div>
              <div className="banner-symbol">✦</div>
            </div>

            <div className="section-heading">
              <div>
                <h2>İçerik yönetimi</h2>
                <p>PDF kaynaklarından akademik öğrenme materyali oluştur.</p>
              </div>
            </div>

            <div className="dashboard-cards">
              <button
                className="dashboard-card"
                onClick={() => openSection("upload")}
              >
                <div className="card-icon purple">⇧</div>
                <span className="card-tag">İÇERİK EKLEME</span>
                <h3>PDF yükleme</h3>
                <p>Akademik PDF kaynağını seç ve içerik analizini başlat.</p>
                <strong>PDF yüklemeye git →</strong>
              </button>

              <button
                className="dashboard-card"
                onClick={() => openSection("analysis")}
              >
                <div className="card-icon blue">✧</div>
                <span className="card-tag">AI ANALİZİ</span>
                <h3>Analiz sonuçları</h3>
                <p>Kelimeleri, Reading metinlerini, soruları ve çevirileri incele.</p>
                <strong>Analizleri görüntüle →</strong>
              </button>

              <button
                className="dashboard-card"
                onClick={() => openSection("approvals")}
              >
                <div className="card-icon green">✓</div>
                <span className="card-tag">YÖNETİCİ ONAYI</span>
                <h3>İçerik onayı</h3>
                <p>AI tarafından çıkarılan materyalleri kontrol et ve onayla.</p>
                <strong>{pendingItems.length} bekleyen içerik →</strong>
              </button>
            </div>

            <div className="summary-panel">
              <h3>Yönetim özeti</h3>
              <div className="summary-grid">
                <div>
                  <strong>{pendingItems.length}</strong>
                  <span>Onay bekleyen</span>
                </div>
                <div>
                  <strong>{libraryItems.length}</strong>
                  <span>Kütüphanedeki içerik</span>
                </div>
                <div>
                  <strong>{archivedItems.length}</strong>
                  <span>Arşivlenmiş içerik</span>
                </div>
                <div>
                  <strong>
                    {pendingItems.length + libraryItems.length + archivedItems.length}
                  </strong>
                  <span>Toplam kayıt</span>
                </div>
              </div>
            </div>
          </div>
        )}

        {section === "upload" && (
          <div style={styles.page}>
            <div className="upload-layout">
              <div className="upload-intro">
                <span className="eyebrow">KAYNAK YÖNETİMİ</span>
                <h2>Akademik PDF kaynağı yükle</h2>
                <p>
                  Genel akademik PDF dosyaları Gemini tarafından analiz edilir.
                  Kelime listeleri için ayrı yükleme alanını kullanabilirsin.
                  Çıkarılan içerikler yönetici incelemesine sunulur.
                </p>
              </div>

              <div className="upload-card">
                <div className="upload-icon">↑</div>
                <h3>Genel akademik PDF</h3>
                <p>
                  Reading, soru bankası, çeviri, Writing ve diğer akademik
                  içerikleri içeren PDF dosyalarını seç. Sınır 7 MB.
                </p>

                <label className="file-picker" htmlFor="pdf-file">
                  <span>Bilgisayardan PDF seç</span>
                  <input
                    id="pdf-file"
                    type="file"
                    accept=".pdf,application/pdf"
                    onChange={(event) =>
                      handleFileChange(event.target.files?.[0])
                    }
                  />
                </label>

                {selectedFile && (
                  <div className="selected-file">
                    <div className="file-symbol">PDF</div>
                    <div>
                      <strong>{selectedFile.name}</strong>
                      <span>
                        {(selectedFile.size / 1024 / 1024).toFixed(2)} MB
                      </span>
                    </div>
                  </div>
                )}

                {analysisError && (
                  <div className="alert error-alert">{analysisError}</div>
                )}

                <button
                  className="primary-action upload-submit"
                  disabled={!selectedFile || analyzing || vocabularyAnalyzing}
                  onClick={() => void handleAnalyzePdf()}
                >
                  {analyzing ? "Analiz devam ediyor..." : "Genel PDF analizini başlat"}
                </button>

                {analyzing && (
                  <div className="analysis-progress-card">
                    <div className="progress-spinner" />
                    <div>
                      <strong>Genel PDF analiz ediliyor</strong>
                      <p>
                        Gemini belgedeki akademik içerikleri inceliyor.
                        İşlem tamamlanana kadar bu sayfayı kapatma.
                      </p>
                    </div>
                  </div>
                )}
              </div>

              <div className="upload-card">
                <div className="upload-icon">Aa</div>
                <h3>Yalnızca kelime listesi PDF</h3>
                <p>
                  Bu alan İngilizce kelime listeleri içindir. AI yalnızca
                  PDF'deki kelime kayıtlarını çıkarır.
                </p>

                <label
                  className="file-picker"
                  htmlFor="vocabulary-pdf-file"
                >
                  <span>Kelime PDF dosyası seç</span>
                  <input
                    id="vocabulary-pdf-file"
                    type="file"
                    accept=".pdf,application/pdf"
                    onChange={(event) =>
                      handleVocabularyFileChange(event.target.files?.[0])
                    }
                  />
                </label>

                {selectedVocabularyFile && (
                  <div className="selected-file">
                    <div className="file-symbol">PDF</div>
                    <div>
                      <strong>{selectedVocabularyFile.name}</strong>
                      <span>
                        {(selectedVocabularyFile.size / 1024 / 1024).toFixed(2)} MB
                      </span>
                    </div>
                  </div>
                )}

                {vocabularyAnalysisError && (
                  <div className="alert error-alert">
                    {vocabularyAnalysisError}
                  </div>
                )}

                <button
                  className="primary-action upload-submit"
                  disabled={
                    !selectedVocabularyFile ||
                    vocabularyAnalyzing ||
                    analyzing
                  }
                  onClick={() => void handleAnalyzeVocabularyPdf()}
                >
                  {vocabularyAnalyzing
                    ? "Kelime listesi analiz ediliyor..."
                    : "Kelime PDF analizini başlat"}
                </button>

                {vocabularyAnalyzing && (
                  <div className="analysis-progress-card">
                    <div className="progress-spinner" />
                    <div>
                      <strong>Kelime listesi çıkarılıyor</strong>
                      <p>
                        Gemini yalnızca PDF içindeki kelime kayıtlarını analiz ediyor.
                      </p>
                    </div>
                  </div>
                )}

                <div className="content-field" style={{ marginTop: 16 }}>
                  <strong>Çıkarılacak alanlar</strong>
                  <div className="inline-tags">
                    <span>İngilizce kelime</span>
                    <span>Türkçe anlam</span>
                    <span>İngilizce açıklama</span>
                    <span>Eş anlamlılar</span>
                    <span>Collocation</span>
                    <span>Örnek cümle</span>
                    <span>Seviye</span>
                    <span>Kaynak sayfa</span>
                  </div>
                </div>
              </div>

              <div className="upload-card">
                <div className="upload-icon">♫</div>
                <h3>Listening ses dosyası yükle</h3>
                <p>
                  WAV veya MP3 dosyasını Supabase Storage'a yükleyin.
                  İçerik önce yönetici onayına gönderilir.
                </p>

                <label className="file-picker" htmlFor="listening-file">
                  <span>Bilgisayardan WAV / MP3 seç</span>
                  <input
                    id="listening-file"
                    type="file"
                    accept=".wav,.mp3,audio/wav,audio/x-wav,audio/mpeg,audio/mp3"
                    onChange={(event) =>
                      handleListeningFileChange(event.target.files?.[0])
                    }
                  />
                </label>

                {selectedListeningFile && (
                  <div className="selected-file">
                    <div className="file-symbol">
                      {selectedListeningFile.name.toLowerCase().endsWith(".mp3")
                        ? "MP3"
                        : "WAV"}
                    </div>
                    <div>
                      <strong>{selectedListeningFile.name}</strong>
                      <span>
                        {(selectedListeningFile.size / 1024 / 1024).toFixed(2)} MB
                      </span>
                    </div>
                  </div>
                )}

                {listeningError && (
                  <div className="alert error-alert">{listeningError}</div>
                )}

                {listeningSuccess && (
                  <div className="alert success-alert">{listeningSuccess}</div>
                )}

                <button
                  className="primary-action upload-submit"
                  disabled={!selectedListeningFile || listeningUploading}
                  onClick={() => void handleUploadListening()}
                >
                  {listeningUploading
                    ? "Ses dosyası yükleniyor..."
                    : "Listening içeriğini yükle"}
                </button>
              </div>

              <div className="upload-process">
                <h3>Analizden sonra neler incelenecek?</h3>
                <div className="process-grid">
                  <div><span>01</span> Kelimeler</div>
                  <div><span>02</span> Reading metinleri</div>
                  <div><span>03</span> Soru bankası</div>
                  <div><span>04</span> Çeviri çalışmaları</div>
                  <div><span>05</span> Writing görevleri</div>
                  <div><span>06</span> Sınıflandırma</div>
                </div>
                <p>
                  AI çıktıları doğrudan yayımlanmaz. Önce yönetici incelemesine kaydedilir.
                </p>
              </div>
            </div>
          </div>
        )}

        {section === "analysis" && (
          <div style={styles.page}>
            <div className="page-intro">
              <span className="eyebrow">AI İÇERİK İNCELEMESİ</span>
              <h2>PDF analiz sonuçları</h2>
              <p>
                Belgeden çıkarılan kelimeleri, okuma metinlerini, soruları,
                çevirileri ve yazma görevlerini inceleyin.
              </p>
            </div>

            {analysisResult ? (
              renderItemDetails(analysisResult)
            ) : (
              <div className="empty-state">
                <div className="empty-state-icon">✧</div>
                <h3>Henüz analiz sonucu yok</h3>
                <p>
                  İncelemek için önce bir PDF kaynağı yükleyip analiz işlemini başlat.
                </p>
                <button
                  className="primary-action"
                  onClick={() => openSection("upload")}
                >
                  PDF yükle
                </button>
              </div>
            )}
          </div>
        )}

        {section === "approvals" && (
          <div style={styles.page}>
            <div className="page-intro">
              <span className="eyebrow">YÖNETİCİ İNCELEMESİ</span>
              <h2>Onay bekleyen içerikler</h2>
              <p>
                AI tarafından çıkarılan içerikleri incele. Uygun bulduklarını
                onaylayarak içerik kütüphanesine aktar.
              </p>
            </div>

            {renderFilters()}

            <p style={styles.muted}>
              Filtreye uyan {filteredPendingItems.length} içerik bulundu.
            </p>

            {filteredPendingItems.length === 0 ? (
              <div className="empty-state">
                <div className="empty-state-icon">✓</div>
                <h3>Bekleyen içerik bulunmuyor</h3>
                <p>
                  Seçili filtrelerle eşleşen içerik yok veya henüz yeni PDF analizi yapılmadı.
                </p>
              </div>
            ) : (
              filteredPendingItems.map((item) =>
                renderContentCard(item, "pending")
              )
            )}
          </div>
        )}

        {section === "library" && (
          <div style={styles.page}>
            <div className="page-intro">
              <span className="eyebrow">İÇERİK YÖNETİMİ</span>
              <h2>İçerik kütüphanesi</h2>
              <p>
                Onaylanan ve yayımlanan akademik içerikleri buradan yönetebilirsin.
              </p>
            </div>

            {renderFilters()}

            <p style={styles.muted}>
              Filtreye uyan {filteredLibraryItems.length} aktif kütüphane kaydı.
            </p>

            {filteredLibraryItems.length === 0 ? (
              <div className="empty-state compact-empty">
                Seçili filtrelerle eşleşen onaylanmış içerik bulunmuyor.
              </div>
            ) : (
              filteredLibraryItems.map((item) =>
                renderContentCard(item, "library")
              )
            )}

            <div className="archive-section">
              <div className="page-intro">
                <span className="eyebrow">PASİF İÇERİKLER</span>
                <h2>Arşivlenmiş içerikler</h2>
                <p>
                  Arşivlenen içerikler öğrencilerin erişimine kapalıdır.
                </p>
              </div>

              <p style={styles.muted}>
                Filtreye uyan {filteredArchivedItems.length} arşiv kaydı.
              </p>

              {filteredArchivedItems.length === 0 ? (
                <div className="empty-state compact-empty">
                  Seçili filtrelerle eşleşen arşivlenmiş içerik bulunmuyor.
                </div>
              ) : (
                filteredArchivedItems.map((item) =>
                  renderContentCard(item, "archive")
                )
              )}
            </div>
          </div>
        )}

        <footer className="dashboard-footer">
          <span>Akademik Dil Yönetim Sistemi</span>
          <span>Güvenli yönetici alanı</span>
        </footer>
      </section>
    </main>
  );
}

export default App;
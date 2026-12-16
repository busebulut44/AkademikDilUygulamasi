
import { useEffect, useState, type FormEvent } from "react";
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

const styles: Record<string, React.CSSProperties> = {
  page: { padding: "28px", maxWidth: "1250px", margin: "0 auto" },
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
  muted: { color: "#77758a", lineHeight: 1.7 },
  tag: {
    display: "inline-flex",
    alignItems: "center",
    background: "#f0edff",
    color: "#6654d9",
    borderRadius: "20px",
    padding: "6px 11px",
    fontSize: "12px",
    fontWeight: 600,
    margin: "4px",
  },
};

function toItems(value: unknown): DataRecord[] {
  if (Array.isArray(value)) {
    return value.filter(
      (item): item is DataRecord =>
        typeof item === "object" && item !== null
    );
  }

  if (typeof value === "object" && value !== null) {
    return [value as DataRecord];
  }

  return [];
}

function displayValue(value: unknown): string {
  if (typeof value === "string" || typeof value === "number") {
    return String(value);
  }

  if (typeof value === "boolean") {
    return value ? "Evet" : "Hayır";
  }

  if (value && typeof value === "object") {
    const item = value as DataRecord;
    return String(
      item.text ??
        item.word ??
        item.term ??
        item.name ??
        item.value ??
        item.meaning ??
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

    if (
      value !== undefined &&
      value !== null &&
      value !== ""
    ) {
      return displayValue(value);
    }
  }

  return fallback;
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

function getList(value: unknown): string[] {
  if (!Array.isArray(value)) return [];

  return value
    .map((item) => displayValue(item))
    .filter((item) => item !== "—" && item.trim() !== "");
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

function App() {
  const [user, setUser] = useState<User | null>(null);
  const [checking, setChecking] = useState(true);
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState("");
  const [denied, setDenied] = useState(false);

  const [section, setSection] = useState<Section>("overview");

  // GENEL PDF
  const [selectedFile, setSelectedFile] = useState<File | null>(null);
  const [analyzing, setAnalyzing] = useState(false);
  const [analysisError, setAnalysisError] = useState("");

  // YALNIZCA KELİME PDF
  const [selectedVocabularyFile, setSelectedVocabularyFile] =
    useState<File | null>(null);
  const [vocabularyAnalyzing, setVocabularyAnalyzing] = useState(false);
  const [vocabularyAnalysisError, setVocabularyAnalysisError] =
    useState("");

  // ORTAK ANALİZ SONUCU
  const [analysisResult, setAnalysisResult] =
    useState<ContentItem | null>(null);

  // LISTENING
  const [selectedListeningFile, setSelectedListeningFile] =
    useState<File | null>(null);
  const [listeningUploading, setListeningUploading] = useState(false);
  const [listeningError, setListeningError] = useState("");
  const [listeningSuccess, setListeningSuccess] = useState("");

  // FIRESTORE İÇERİKLERİ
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

  // YÖNETİCİ OTURUMU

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

  // FIRESTORE İÇERİKLERİ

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

        const message =
          err instanceof Error
            ? err.message
            : "İçerikler yüklenirken bir hata oluştu.";

        setContentError(
          `Firestore içerikleri yüklenemedi: ${message}`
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

  // GİRİŞ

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
      const message =
        err instanceof Error ? err.message : "";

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

  // PDF DOSYA OKUMA

  const fileToBase64 = (file: File): Promise<string> =>
    new Promise((resolve, reject) => {
      const reader = new FileReader();

      reader.onload = () => {
        const result = reader.result;

        if (typeof result !== "string") {
          reject(new Error("Dosya okunamadı."));
          return;
        }

        resolve(result);
      };

      reader.onerror = () =>
        reject(new Error("PDF dosyası okunamadı."));

      reader.readAsDataURL(file);
    });

  // GENEL PDF SEÇİMİ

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
      setAnalysisError(
        "Bu yükleme sürümünde PDF boyutu en fazla 7 MB olabilir."
      );
      setSelectedFile(null);
      return;
    }

    setSelectedFile(file);
  };

  // KELİME PDF SEÇİMİ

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
      setVocabularyAnalysisError(
        "Lütfen yalnızca PDF dosyası seç."
      );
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

  // ORTAK GEMINI PDF ANALİZİ
  // GENERAL ve VOCABULARY modları ayrı gönderilir.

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

      if (!result.data || typeof result.data !== "object") {
        throw new Error(
          "AI sunucusu geçerli bir içerik verisi döndürmedi."
        );
      }

      // Kelime modunda boş kelime listesi kabul edilmez.
      if (isVocabularyMode) {
        const vocabulary = Array.isArray(result.data.vocabulary)
          ? result.data.vocabulary
          : [];

        if (vocabulary.length === 0) {
          throw new Error(
            "Bu PDF dosyasından kelime kaydı çıkarılamadı. PDF'nin kelime listesi içerdiğini kontrol et."
          );
        }
      }

      // Her iki analiz de mevcut Firestore kayıt ve onay sistemini kullanır.
      const savedItem = await saveAnalyzedPdf(
        file.name,
        result.data,
        user.email || user.uid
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
        err instanceof Error
          ? err.message
          : "PDF analiz edilemedi.";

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
    if (!selectedFile) return;
    await analyzePdf(selectedFile, "GENERAL");
  };

  const handleAnalyzeVocabularyPdf = async () => {
    if (!selectedVocabularyFile) return;
    await analyzePdf(selectedVocabularyFile, "VOCABULARY");
  };

  // LISTENING WAV / MP3 YÜKLEME

  const handleListeningFileChange = (file?: File) => {
    setListeningError("");
    setListeningSuccess("");

    if (!file) {
      setSelectedListeningFile(null);
      return;
    }

    const fileName = file.name.toLowerCase();
    const isWav = fileName.endsWith(".wav");
    const isMp3 = fileName.endsWith(".mp3");

    if (!isWav && !isMp3) {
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

      const audioContentType = isMp3
        ? "audio/mpeg"
        : "audio/wav";

      const { data, error } = await supabase.storage
        .from("listening-audio")
        .upload(storagePath, selectedListeningFile, {
          contentType: audioContentType,
          upsert: false,
        });

      if (error) {
        throw new Error(
          `Supabase ses yükleme hatası: ${error.message}`
        );
      }

      const { data: publicData } = supabase.storage
        .from("listening-audio")
        .getPublicUrl(data.path);

      const audioUrl = publicData.publicUrl;

      const savedItem = await saveListeningContent(
        audioUrl,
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

  // ONAYLAMA

  const approveItem = async (item: ContentItem) => {
    if (!user) return;

    setContentError("");

    try {
      await approveAdminContent(
        item.id,
        user.email || user.uid
      );

      const approvedItem: ContentItem = {
        ...item,
        status: "APPROVED",
      };

      setPendingItems((previous) =>
        previous.filter((entry) => entry.id !== item.id)
      );

      setLibraryItems((previous) => [
        approvedItem,
        ...previous.filter((entry) => entry.id !== item.id),
      ]);

      setAnalysisResult(approvedItem);
      setSection("library");
    } catch (err: unknown) {
      const message =
        err instanceof Error ? err.message : "Bilinmeyen hata";

      setContentError(`İçerik onaylanamadı: ${message}`);
    }
  };

  // REDDETME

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
      const message =
        err instanceof Error ? err.message : "Bilinmeyen hata";

      setContentError(`İçerik reddedilemedi: ${message}`);
    }
  };

  // YAYIMLAMA

  const publishItem = async (item: ContentItem) => {
    setContentError("");

    try {
      await publishAdminContent(item.id);

      const publishedItem: ContentItem = {
        ...item,
        status: "PUBLISHED",
      };

      setLibraryItems((previous) => [
        publishedItem,
        ...previous.filter((entry) => entry.id !== item.id),
      ]);

      if (analysisResult?.id === item.id) {
        setAnalysisResult(publishedItem);
      }
    } catch (err: unknown) {
      const message =
        err instanceof Error ? err.message : "Bilinmeyen hata";

      setContentError(`İçerik yayımlanamadı: ${message}`);
    }
  };

  // ARŞİVLEME

  const archiveItem = async (item: ContentItem) => {
    const confirmed = window.confirm(
      `"${item.data.title || item.fileName}" içeriğini arşivlemek istiyor musun? Öğrencilerin erişimi kapatılacak.`
    );

    if (!confirmed) return;

    setContentError("");

    try {
      await archiveAdminContent(item.id);

      const archivedItem: ContentItem = {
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
        archivedItem,
        ...previous.filter((entry) => entry.id !== item.id),
      ]);

      if (analysisResult?.id === item.id) {
        setAnalysisResult(archivedItem);
      }
    } catch (err: unknown) {
      const message =
        err instanceof Error ? err.message : "Bilinmeyen hata";

      setContentError(`İçerik arşivlenemedi: ${message}`);
    }
  };

  // ARŞİVDEN GERİ YÜKLEME

  const restoreItem = async (item: ContentItem) => {
    setContentError("");

    try {
      await restoreAdminContent(item.id);

      const restoredItem: ContentItem = {
        ...item,
        status: "APPROVED",
      };

      setArchivedItems((previous) =>
        previous.filter((entry) => entry.id !== item.id)
      );

      setLibraryItems((previous) => [
        restoredItem,
        ...previous.filter((entry) => entry.id !== item.id),
      ]);

      if (analysisResult?.id === item.id) {
        setAnalysisResult(restoredItem);
      }
    } catch (err: unknown) {
      const message =
        err instanceof Error ? err.message : "Bilinmeyen hata";

      setContentError(`İçerik geri yüklenemedi: ${message}`);
    }
  };

  // KALICI SİLME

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
      const message =
        err instanceof Error ? err.message : "Bilinmeyen hata";

      setContentError(`İçerik silinemedi: ${message}`);
    }
  };

  useEffect(() => {
    if (!analysisResult) return;

    const classification = (analysisResult.data?.classification ||
      {}) as DataRecord;

    setClassificationDraft({
      itemId: analysisResult.id,
      examId: String(classification.examId || ""),
      module: String(classification.module || ""),
      level: String(classification.level || "UNKNOWN"),
      yokdilField: String(classification.yokdilField || ""),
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
      });

      const nextData = {
        ...item.data,
        detectedModules: Array.from(
          new Set([
            classificationDraft.module,
            ...(Array.isArray(item.data.detectedModules)
              ? item.data.detectedModules
              : []),
          ])
        ),
        classification: {
          ...(item.data.classification || {}),
          examId: classificationDraft.examId,
          module: classificationDraft.module,
          level: classificationDraft.level,
          yokdilField:
            classificationDraft.examId === "YOKDIL"
              ? classificationDraft.yokdilField
              : null,
          needsAdminConfirmation: false,
        },
      };

      const updatedItem: ContentItem = {
        ...item,
        data: nextData,
      };

      const replaceItem = (entries: ContentItem[]) =>
        entries.map((entry) =>
          entry.id === item.id ? updatedItem : entry
        );

      setAnalysisResult(updatedItem);
      setPendingItems(replaceItem);
      setLibraryItems(replaceItem);
      setArchivedItems(replaceItem);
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

  // SAYFA GEÇİŞLERİ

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

  // İÇERİK DETAY EKRANI

  const renderItemDetails = (item: ContentItem) => {
    const data = (item.data || {}) as DataRecord;
    const classification = (data.classification || {}) as DataRecord;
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
            <span className="eyebrow">PDF İÇERİK RAPORU</span>
            <h2>{data.title || item.fileName}</h2>
            <p>
              {data.summary ||
                "PDF dosyasından çıkarılan içeriklerin yönetici incelemesi."}
            </p>
          </div>

          <span className={`status-badge status-${item.status.toLowerCase()}`}>
            {item.status === "PENDING_REVIEW"
              ? "Onay bekliyor"
              : item.status === "APPROVED"
                ? "Onaylandı"
                : item.status === "PUBLISHED"
                  ? "Yayında"
                  : item.status === "ARCHIVED"
                    ? "Arşivlendi"
                    : item.status}
          </span>
        </div>

        <div className="result-meta">
          <span>Dosya: {item.fileName}</span>
          <span>Durum: {item.status}</span>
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
                  : `%${Math.round(
                      qualityReport.classificationConfidence
                    )}`}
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
          description="Akademik kelimeler, Türkçe anlamları, İngilizce açıklamaları, eş anlamlıları ve kullanımları."
        >
          {vocabulary.length === 0 ? (
            <EmptyContent>
              PDF içerisinden kelime kaydı çıkarılmadı.
            </EmptyContent>
          ) : (
            <div className="vocabulary-list">
              {vocabulary.map((word, index) => {
                const synonyms = getList(word.synonyms);
                const collocations = getList(word.collocations);
                const examples = getList(word.examples);

                const turkishMeaning = getTurkishMeaning(word);
                const englishDefinition = getEnglishDefinition(word);

                return (
                  <article className="vocabulary-card" key={index}>
                    <div className="vocabulary-title">
                      <div>
                        <h4>
                          {getFirst(word, ["word", "term", "english"])}
                        </h4>
                      </div>

                      {word.level && (
                        <span className="mini-tag">{word.level}</span>
                      )}
                    </div>

                    <div className="vocabulary-meanings">
                      <div className="content-field">
                        <strong>Türkçe anlamı</strong>
                        <p>
                          {turkishMeaning !== "—"
                            ? turkishMeaning
                            : "Türkçe anlam çıkarılmadı."}
                        </p>
                      </div>

                      <div className="content-field">
                        <strong>İngilizce açıklaması</strong>
                        <p>
                          {englishDefinition !== "—"
                            ? englishDefinition
                            : "İngilizce açıklama çıkarılmadı."}
                        </p>
                      </div>
                    </div>

                    {synonyms.length > 0 && (
                      <div className="content-field">
                        <strong>Eş anlamlılar</strong>
                        <div className="inline-tags">
                          {synonyms.map((value, i) => (
                            <span key={i}>{value}</span>
                          ))}
                        </div>
                      </div>
                    )}

                    {collocations.length > 0 && (
                      <div className="content-field">
                        <strong>Collocation’lar</strong>
                        <div className="inline-tags">
                          {collocations.map((value, i) => (
                            <span key={i}>{value}</span>
                          ))}
                        </div>
                      </div>
                    )}

                    {examples.length > 0 && (
                      <div className="content-field">
                        <strong>Örnek kullanımlar</strong>
                        {examples.map((example, i) => (
                          <p className="example-line" key={i}>
                            {example}
                          </p>
                        ))}
                      </div>
                    )}
                  </article>
                );
              })}
            </div>
          )}
        </DetailSection>

        <DetailSection
          title="Reading"
          count={readingItems.length}
          description="Okuma parçalarının tam metni, kaynak sayfası ve ilgili soruları."
        >
          {readingItems.length === 0 ? (
            <EmptyContent>
              PDF içerisinden okuma metni çıkarılmadı.
            </EmptyContent>
          ) : (
            <div className="reading-list">
              {readingItems.map((reading, index) => {
                const readingQuestions = toItems(reading.questions);

                return (
                  <article className="reading-card" key={index}>
                    <div className="reading-card-heading">
                      <div>
                        <span className="eyebrow">
                          OKUMA PARÇASI {index + 1}
                        </span>
                        <h4>
                          {getFirst(
                            reading,
                            ["title", "heading", "topic"],
                            `Okuma metni ${index + 1}`
                          )}
                        </h4>
                      </div>

                      <span className="mini-tag">
                        Kaynak sayfa:{" "}
                        {getFirst(
                          reading,
                          ["sourcePage", "page", "pageNumber", "source_page"]
                        )}
                      </span>
                    </div>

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

                    {readingQuestions.length > 0 && (
                      <div className="reading-questions">
                        <h5>Bu metne ait sorular</h5>

                        {readingQuestions.map((question, qIndex) => (
                          <div className="embedded-question" key={qIndex}>
                            <strong>
                              {qIndex + 1}.{" "}
                              {getFirst(
                                question,
                                ["question", "text", "prompt"],
                                "Soru metni bulunamadı."
                              )}
                            </strong>

                            {getList(question.options).length > 0 && (
                              <ul>
                                {getList(question.options).map(
                                  (option, optionIndex) => (
                                    <li key={optionIndex}>{option}</li>
                                  )
                                )}
                              </ul>
                            )}

                            <p>
                              Cevap:{" "}
                              {getFirst(
                                question,
                                ["correctAnswer", "answer", "correct_answer"],
                                "Cevap anahtarı PDF'de bulunamadı."
                              )}
                            </p>

                            {question.explanation && (
                              <p className="muted-line">
                                Açıklama: {displayValue(question.explanation)}
                              </p>
                            )}
                          </div>
                        ))}
                      </div>
                    )}
                  </article>
                );
              })}
            </div>
          )}
        </DetailSection>

        <DetailSection
          title="Soru bankası"
          count={questions.length}
          description="Sınav formatındaki sorular, seçenekler, cevap anahtarları ve açıklamalar."
        >
          {questions.length === 0 ? (
            <EmptyContent>
              PDF içerisinden bağımsız soru kaydı çıkarılmadı.
            </EmptyContent>
          ) : (
            <div className="question-list">
              {questions.map((question, index) => (
                <article className="question-card" key={index}>
                  <div className="question-card-top">
                    <span className="mini-tag">
                      {getFirst(
                        question,
                        ["type", "questionType", "category"],
                        "Soru"
                      )}
                    </span>
                    <span className="question-number">
                      Soru {index + 1}
                    </span>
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
                      {getList(question.options).map((option, optionIndex) => (
                        <li key={optionIndex}>{option}</li>
                      ))}
                    </ol>
                  ) : (
                    <p className="missing-info">
                      Bu soru için seçenek çıkarılmadı.
                    </p>
                  )}

                  <div className="answer-box">
                    <strong>Doğru cevap</strong>
                    <p>
                      {getFirst(
                        question,
                        ["correctAnswer", "answer", "correct_answer"],
                        "Cevap anahtarı PDF'de bulunamadı."
                      )}
                    </p>
                  </div>

                  <div className="explanation-box">
                    <strong>Çözüm açıklaması</strong>
                    <p>
                      {getFirst(
                        question,
                        ["explanation", "solution", "answerExplanation"],
                        "Bu soru için açıklama çıkarılmadı."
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
          description="Kaynak cümle veya paragraf ile PDF'de yer alan orijinal çeviri."
        >
          {translationTasks.length === 0 ? (
            <EmptyContent>
              PDF içerisinden çeviri görevi çıkarılmadı.
            </EmptyContent>
          ) : (
            <div className="translation-list">
              {translationTasks.map((task, index) => (
                <article className="translation-card" key={index}>
                  <span className="eyebrow">
                    ÇEVİRİ GÖREVİ {index + 1}
                  </span>

                  <div className="translation-column">
                    <strong>Kaynak metin</strong>
                    <p>
                      {getFirst(
                        task,
                        ["sourceText", "originalText", "text", "source"],
                        "Kaynak metin bulunamadı."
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
                        ],
                        "PDF'de orijinal çeviri bulunamadı."
                      )}
                    </p>
                  </div>

                  {task.direction && (
                    <span className="mini-tag">
                      Yön: {displayValue(task.direction)}
                    </span>
                  )}
                </article>
              ))}
            </div>
          )}
        </DetailSection>

        <DetailSection
          title="Writing görevleri"
          count={writingTasks.length}
          description="Yazma görevlerinin yönergeleri, beklenen içerik ve kelime sınırları."
        >
          {writingTasks.length === 0 ? (
            <EmptyContent>
              PDF içerisinden Writing görevi çıkarılmadı.
            </EmptyContent>
          ) : (
            <div className="writing-list">
              {writingTasks.map((task, index) => (
                <article className="writing-card" key={index}>
                  <span className="eyebrow">
                    WRITING GÖREVİ {index + 1}
                  </span>

                  <h4>
                    {getFirst(
                      task,
                      ["title", "taskType", "type"],
                      "Yazma görevi"
                    )}
                  </h4>

                  <div className="content-field">
                    <strong>Görev yönergesi</strong>
                    <p>
                      {getFirst(
                        task,
                        ["prompt", "instruction", "task", "description"],
                        "Görev yönergesi bulunamadı."
                      )}
                    </p>
                  </div>

                  <div className="word-limit-row">
                    <div>
                      <span>Minimum kelime</span>
                      <strong>
                        {getFirst(
                          task,
                          ["minWords", "minimumWords", "wordLimitMin"]
                        )}
                      </strong>
                    </div>

                    <div>
                      <span>Maksimum kelime</span>
                      <strong>
                        {getFirst(
                          task,
                          ["maxWords", "maximumWords", "wordLimitMax"]
                        )}
                      </strong>
                    </div>
                  </div>
                </article>
              ))}
            </div>
          )}
        </DetailSection>

        <DetailSection
          title="İçerik sınıflandırması"
          description="AI tarafından önerilen sınıflandırmayı yönetici olarak kontrol et."
        >
          <div className="classification-grid">
            <label className="classification-item">
              <span>Sınav</span>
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
                <option value="">Seç</option>
                <option value="YDS">YDS</option>
                <option value="YOKDIL">YÖKDİL</option>
                <option value="IELTS">IELTS</option>
                <option value="TOEFL">TOEFL</option>
                <option value="YKS_DIL">YKS-DİL</option>
                <option value="GENERAL">Genel İngilizce</option>
              </select>
            </label>

            <label className="classification-item">
              <span>Modül</span>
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
                <option value="">Seç</option>
                <option value="VOCABULARY">Vocabulary</option>
                <option value="GRAMMAR">Grammar</option>
                <option value="READING">Reading</option>
                <option value="LISTENING">Listening</option>
                <option value="WRITING">Writing</option>
                <option value="PRACTICE">Practice</option>
              </select>
            </label>

            <label className="classification-item">
              <span>Seviye</span>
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
                <option value="A1">A1</option>
                <option value="A2">A2</option>
                <option value="B1">B1</option>
                <option value="B2">B2</option>
                <option value="C1">C1</option>
                <option value="C2">C2</option>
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
                <option value="">Seç</option>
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
              : "Sınav ve seviyeyi kaydet"}
          </button>

          {detectedModules.length > 0 && (
            <div className="content-field">
              <strong>AI tarafından tespit edilen modüller</strong>
              <div className="inline-tags">
                {detectedModules.map((module, index) => (
                  <span key={index}>{module}</span>
                ))}
              </div>
            </div>
          )}

          {classification.needsAdminConfirmation && (
            <div className="classification-warning">
              Sınıflandırma AI tarafından kesinleştirilemedi. Sınav,
              modül, seviye ve YÖKDİL alanını onaylamadan önce kontrol et.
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

  // YÜKLENİYOR

  if (checking) {
    return (
      <main className="loading-screen">
        <div className="loading-logo">AD</div>
        <div className="loader" />
        <p>Yönetici paneli hazırlanıyor...</p>
      </main>
    );
  }

  // GİRİŞ EKRANI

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

            {error && (
              <div className="alert error-alert">{error}</div>
            )}

            {denied && (
              <div className="alert error-alert">
                Bu hesapta yönetici yetkisi bulunmuyor.
              </div>
            )}

            <button
              className="login-button"
              type="submit"
              disabled={loading}
            >
              {loading
                ? "Giriş yapılıyor..."
                : "Yönetici olarak giriş yap"}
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

  // MENÜLER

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

  // ANA PANEL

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
            className={`sidebar-item ${
              section === item.id ? "active" : ""
            }`}
            onClick={() => openSection(item.id)}
          >
            <span>{item.icon}</span>
            {item.label}

            {item.id === "approvals" &&
              pendingItems.length > 0 && (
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

        {/* GENEL BAKIŞ */}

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
                <p>
                  Akademik PDF kaynağını seç ve içerik analizini başlat.
                </p>
                <strong>PDF yüklemeye git →</strong>
              </button>

              <button
                className="dashboard-card"
                onClick={() => openSection("analysis")}
              >
                <div className="card-icon blue">✧</div>
                <span className="card-tag">AI ANALİZİ</span>
                <h3>Analiz sonuçları</h3>
                <p>
                  Kelimeleri, reading metinlerini, soruları ve çevirileri incele.
                </p>
                <strong>Analizleri görüntüle →</strong>
              </button>

              <button
                className="dashboard-card"
                onClick={() => openSection("approvals")}
              >
                <div className="card-icon green">✓</div>
                <span className="card-tag">YÖNETİCİ ONAYI</span>
                <h3>İçerik onayı</h3>
                <p>
                  AI tarafından çıkarılan materyalleri kontrol et ve onayla.
                </p>
                <strong>
                  {pendingItems.length} bekleyen içerik →
                </strong>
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
                    {pendingItems.length +
                      libraryItems.length +
                      archivedItems.length}
                  </strong>
                  <span>Toplam kayıt</span>
                </div>
              </div>
            </div>
          </div>
        )}

        {/* PDF YÜKLEME */}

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

              {/* GENEL PDF YÜKLEME */}

              <div className="upload-card">
                <div className="upload-icon">↑</div>
                <h3>Genel akademik PDF</h3>
                <p>
                  Reading, soru bankası, çeviri, Writing ve diğer
                  akademik içerikleri içeren PDF dosyalarını seç.
                  Yalnızca PDF kabul edilir; sınır 7 MB.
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
                  <div className="alert error-alert">
                    {analysisError}
                  </div>
                )}

                <button
                  className="primary-action upload-submit"
                  disabled={!selectedFile || analyzing || vocabularyAnalyzing}
                  onClick={() => void handleAnalyzePdf()}
                >
                  {analyzing
                    ? "Analiz devam ediyor..."
                    : "Genel PDF analizini başlat"}
                </button>

                {analyzing && (
                  <div className="analysis-progress-card">
                    <div className="progress-spinner" />
                    <div>
                      <strong>Genel PDF analiz ediliyor</strong>
                      <p>
                        Gemini belgedeki akademik içerikleri inceliyor.
                        Dosya boyutuna göre birkaç dakika sürebilir.
                        İşlem tamamlanana kadar bu sayfayı kapatma.
                      </p>
                    </div>
                  </div>
                )}
              </div>

              {/* SADECE KELİME PDF YÜKLEME */}

              <div className="upload-card">
                <div className="upload-icon">Aa</div>
                <h3>Yalnızca kelime listesi PDF</h3>
                <p>
                  Bu alanı İngilizce kelime listeleri için kullan.
                  AI yalnızca PDF'deki kelime kayıtlarını çıkarmak üzere
                  çalıştırılır. Reading, soru veya başka modül içeriği
                  oluşturulması istenmez.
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
                        Gemini yalnızca PDF içindeki kelime kayıtlarını
                        analiz ediyor. İşlem tamamlanana kadar sayfayı kapatma.
                      </p>
                    </div>
                  </div>
                )}

                <div className="content-field" style={{ marginTop: "16px" }}>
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

              {/* LISTENING YÜKLEME */}

              <div className="upload-card">
                <div className="upload-icon">♫</div>
                <h3>Listening ses dosyası yükle</h3>
                <p>
                  B1 Listening WAV veya MP3 dosyasını Supabase Storage'a yükleyin.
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
                  <div className="alert error-alert">
                    {listeningError}
                  </div>
                )}

                {listeningSuccess && (
                  <div className="alert success-alert">
                    {listeningSuccess}
                  </div>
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
                  AI çıktıları doğrudan yayımlanmaz. Önce yönetici
                  incelemesine kaydedilir.
                </p>
              </div>
            </div>
          </div>
        )}

        {/* ANALİZ SONUÇLARI */}

        {section === "analysis" && (
          <div style={styles.page}>
            <div className="page-intro">
              <span className="eyebrow">AI İÇERİK İNCELEMESİ</span>
              <h2>PDF analiz sonuçları</h2>
              <p>
                Belgeden çıkarılan kelimeleri, okuma metinlerini,
                soruları, çevirileri ve yazma görevlerini inceleyin.
                İçerikler yönetici onayından sonra yayımlanır.
              </p>
            </div>

            {analysisResult ? (
              renderItemDetails(analysisResult)
            ) : (
              <div className="empty-state">
                <div className="empty-state-icon">✧</div>
                <h3>Henüz analiz sonucu yok</h3>
                <p>
                  İncelemek için önce bir PDF kaynağı yükleyip analiz
                  işlemini başlatmalısın.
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

        {/* ONAY BEKLEYENLER */}

        {section === "approvals" && (
          <div style={styles.page}>
            <div className="page-intro">
              <span className="eyebrow">YÖNETİCİ İNCELEMESİ</span>
              <h2>Onay bekleyen içerikler</h2>
              <p>
                AI tarafından çıkarılan içerikleri incele. Uygun
                bulduklarını onaylayarak içerik kütüphanesine aktar.
              </p>
            </div>

            {pendingItems.length === 0 && (
              <div className="empty-state">
                <div className="empty-state-icon">✓</div>
                <h3>Bekleyen içerik bulunmuyor</h3>
                <p>Yeni PDF analizleri burada listelenecek.</p>
              </div>
            )}

            {pendingItems.map((item) => {
              const report = analyzeContentQuality(item.data);

              return (
                <div className="content-list-card" key={item.id}>
                  <div className="content-list-top">
                    <div>
                      <span className="eyebrow">İNCELEME BEKLİYOR</span>
                      <h3>{item.data.title || item.fileName}</h3>
                      <p>{item.fileName}</p>
                    </div>

                    <span className="status-badge status-pending_review">
                      Onay bekliyor
                    </span>
                  </div>

                  <p className="content-list-summary">
                    {item.data.summary || "Özet bulunamadı."}
                  </p>

                  <div className="review-stats">
                    <span>Kalite puanı: <strong>{report.score}/100</strong></span>
                    <span>Hata: <strong>{report.errors}</strong></span>
                    <span>Uyarı: <strong>{report.warnings}</strong></span>
                  </div>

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

                    <button
                      style={styles.danger}
                      onClick={() => void deleteItem(item)}
                    >
                      Kalıcı sil
                    </button>
                  </div>
                </div>
              );
            })}
          </div>
        )}

        {/* KÜTÜPHANE VE ARŞİV */}

        {section === "library" && (
          <div style={styles.page}>
            <div className="page-intro">
              <span className="eyebrow">İÇERİK YÖNETİMİ</span>
              <h2>İçerik kütüphanesi</h2>
              <p>
                Onaylanan ve yayımlanan akademik içerikleri buradan
                yönetebilirsin.
              </p>
            </div>

            {libraryItems.length === 0 && (
              <div className="empty-state compact-empty">
                Henüz onaylanmış içerik bulunmuyor.
              </div>
            )}

            {libraryItems.map((item) => (
              <div className="content-list-card" key={item.id}>
                <div className="content-list-top">
                  <div>
                    <h3>{item.data.title || item.fileName}</h3>
                    <p>{item.fileName}</p>
                  </div>

                  <span
                    className={`status-badge status-${item.status.toLowerCase()}`}
                  >
                    {item.status === "PUBLISHED" ? "Yayında" : "Onaylandı"}
                  </span>
                </div>

                <p className="content-list-summary">
                  {item.data.summary || "Özet bulunamadı."}
                </p>

                <div className="content-list-actions">
                  <button
                    style={styles.secondary}
                    onClick={() => {
                      setAnalysisResult(item);
                      setSection("analysis");
                    }}
                  >
                    İçeriği incele
                  </button>

                  {item.status === "APPROVED" && (
                    <button
                      style={styles.button}
                      onClick={() => void publishItem(item)}
                    >
                      Öğrencilere yayımla
                    </button>
                  )}

                  <button
                    style={styles.secondary}
                    onClick={() => void archiveItem(item)}
                  >
                    Arşivle
                  </button>

                  <button
                    style={styles.danger}
                    onClick={() => void deleteItem(item)}
                  >
                    Sil
                  </button>
                </div>
              </div>
            ))}

            <div className="archive-section">
              <div className="page-intro">
                <span className="eyebrow">PASİF İÇERİKLER</span>
                <h2>Arşivlenmiş içerikler</h2>
                <p>
                  Arşivlenen içerikler öğrencilerin erişimine kapalıdır.
                </p>
              </div>

              {archivedItems.length === 0 && (
                <div className="empty-state compact-empty">
                  Henüz arşivlenmiş içerik bulunmuyor.
                </div>
              )}

              {archivedItems.map((item) => (
                <div className="content-list-card archived-card" key={item.id}>
                  <div className="content-list-top">
                    <div>
                      <h3>{item.data.title || item.fileName}</h3>
                      <p>{item.fileName}</p>
                    </div>

                    <span className="status-badge status-archived">
                      Arşivlendi
                    </span>
                  </div>

                  <div className="content-list-actions">
                    <button
                      style={styles.secondary}
                      onClick={() => {
                        setAnalysisResult(item);
                        setSection("analysis");
                      }}
                    >
                      İçeriği incele
                    </button>

                    <button
                      style={styles.button}
                      onClick={() => void restoreItem(item)}
                    >
                      Geri yükle
                    </button>

                    <button
                      style={styles.danger}
                      onClick={() => void deleteItem(item)}
                    >
                      Kalıcı sil
                    </button>
                  </div>
                </div>
              ))}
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

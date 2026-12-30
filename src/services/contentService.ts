
import {
  collection,
  doc,
  setDoc,
  getDoc,
  getDocs,
  query,
  where,
  updateDoc,
} from "firebase/firestore";

import { db } from "../config/firebase";

import type {
  ContentItem,
  ContentLibraryFilters,
} from "../types/content";

const CONTENT_COLLECTION = "contentItems";

function getTimestamp(value: any): number {
  if (typeof value === "number") return value;

  if (value && typeof value.toMillis === "function") {
    return value.toMillis();
  }

  if (value instanceof Date) {
    return value.getTime();
  }

  if (typeof value === "string") {
    const parsed = Date.parse(value);
    return Number.isNaN(parsed) ? 0 : parsed;
  }

  return 0;
}

function toContentItem(
  id: string,
  data: Record<string, any>
): ContentItem {
  return {
    ...data,
    id,
  } as ContentItem;
}


// İÇERİK OLUŞTUR
//createContentItem fonksiyonu, admin panelinden oluşturulan
//eğitim içeriğini Firestore veritabanına kaydetmek için kullanılır.
export async function createContentItem(
  input: Omit<
    ContentItem,
    "id" | "createdAt" | "updatedAt"
  >
): Promise<ContentItem> {
  const contentRef = doc(
    collection(db, CONTENT_COLLECTION)
  );

  const now = Date.now();

  const newItem = {
    ...input,
    id: contentRef.id,
    createdAt: now,
    updatedAt: now,
  };

  await setDoc(contentRef, newItem);

  return newItem as ContentItem;
}

// ------------------------------------------------------
// TEK İÇERİK GETİR
// ------------------------------------------------------

export async function getContentItem(
  contentId: string
): Promise<ContentItem | null> {
  if (!contentId.trim()) {
    throw new Error("İçerik kimliği boş olamaz.");
  }

  const contentRef = doc(
    db,
    CONTENT_COLLECTION,
    contentId
  );

  const snapshot = await getDoc(contentRef);

  if (!snapshot.exists()) {
    return null;
  }

  return toContentItem(
    snapshot.id,
    snapshot.data()
  );
}

// ------------------------------------------------------
// İÇERİKLERİ FİLTRELE VE GETİR
// ------------------------------------------------------

export async function getContentItems(
  filters: ContentLibraryFilters = {}
): Promise<ContentItem[]> {
  const conditions: any[] = [];

  if (filters.status) {
    conditions.push(
      where("status", "==", filters.status)
    );
  }

  if (filters.module) {
    conditions.push(
      where("module", "==", filters.module)
    );
  }

  if (filters.examId) {
    conditions.push(
      where("examId", "==", filters.examId)
    );
  }

  if (filters.level) {
    conditions.push(
      where("level", "==", filters.level)
    );
  }

  if (filters.yokdilField) {
    conditions.push(
      where("yokdilField", "==", filters.yokdilField)
    );
  }

  const contentQuery = query(
    collection(db, CONTENT_COLLECTION),
    ...conditions
  );

  const snapshot = await getDocs(contentQuery);

  let items = snapshot.docs.map((document) =>
    toContentItem(
      document.id,
      document.data()
    )
  );

  if (filters.searchText?.trim()) {
    const searchText = filters.searchText
      .trim()
      .toLocaleLowerCase("tr-TR");

    items = items.filter((item) => {
      const title = String(item.title ?? "")
        .toLocaleLowerCase("tr-TR");

      const description = String(
        item.description ?? ""
      ).toLocaleLowerCase("tr-TR");

      return (
        title.includes(searchText) ||
        description.includes(searchText)
      );
    });
  }

  return items.sort(
    (a, b) =>
      getTimestamp(b.createdAt) -
      getTimestamp(a.createdAt)
  );
}

// ------------------------------------------------------
// İÇERİK GÜNCELLE:Mevcut içeriğin bilgilerini güncelliyor.
// ------------------------------------------------------

export async function updateContentItem(
  contentId: string,
  changes: Partial<
    Omit<ContentItem, "id" | "createdAt">
  >
): Promise<void> {
  if (!contentId.trim()) {
    throw new Error("İçerik kimliği boş olamaz.");
  }

  const contentRef = doc(
    db,
    CONTENT_COLLECTION,
    contentId
  );

  const snapshot = await getDoc(contentRef);

  if (!snapshot.exists()) {
    throw new Error(
      "Güncellenecek içerik Firebase'de bulunamadı."
    );
  }

  await updateDoc(contentRef, {
    ...changes,
    updatedAt: Date.now(),
  });
}

// ------------------------------------------------------
// İÇERİĞİ ONAYLA
// ------------------------------------------------------

export async function approveContentItem(
  contentId: string,
  reviewedBy: string,
  adminNotes = ""
): Promise<void> {
  if (!contentId.trim() || !reviewedBy.trim()) {
    throw new Error(
      "Onay işlemi için içerik ve yönetici bilgisi gerekli."
    );
  }

  const contentRef = doc(
    db,
    CONTENT_COLLECTION,
    contentId
  );

  const snapshot = await getDoc(contentRef);

  if (!snapshot.exists()) {
    throw new Error(
      "Onaylanacak içerik Firebase'de bulunamadı."
    );
  }

  const item = snapshot.data();

  if (
    item.status === "PUBLISHED" ||
    item.status === "ARCHIVED"
  ) {
    throw new Error(
      "Yayımlanmış veya arşivlenmiş içerik bu işlemle onaylanamaz."
    );
  }

  const now = Date.now();

  await updateDoc(contentRef, {
    status: "APPROVED",
    "review.reviewedBy": reviewedBy,
    "review.reviewedAt": now,
    "review.adminNotes": adminNotes,
    updatedAt: now,
    isActive: false,
  });
}

// ------------------------------------------------------
// İÇERİĞİ YAYINLA
// ------------------------------------------------------

export async function publishContentItem(
  contentId: string
): Promise<void> {
  if (!contentId.trim()) {
    throw new Error(
      "Yayınlanacak içerik kimliği bulunamadı."
    );
  }

  const contentRef = doc(
    db,
    CONTENT_COLLECTION,
    contentId
  );

  const snapshot = await getDoc(contentRef);

  if (!snapshot.exists()) {
    throw new Error(
      "Yayınlanacak içerik Firebase'de bulunamadı."
    );
  }

  const item = snapshot.data();

  if (item.status !== "APPROVED") {
    throw new Error(
      "İçerik yayınlanmadan önce yönetici tarafından onaylanmalıdır."
    );
  }

  const now = Date.now();

  await updateDoc(contentRef, {
    status: "PUBLISHED",
    publishedAt: now,
    isActive: true,
    updatedAt: now,
  });
}

// ------------------------------------------------------
// İÇERİĞİ REDDET
// ------------------------------------------------------

export async function rejectContentItem(
  contentId: string,
  reviewedBy: string,
  rejectionReason: string
): Promise<void> {
  if (!contentId.trim() || !reviewedBy.trim()) {
    throw new Error(
      "Reddetme işlemi için içerik ve yönetici bilgisi gerekli."
    );
  }

  if (!rejectionReason.trim()) {
    throw new Error(
      "İçerik reddedilirken gerekçe belirtilmelidir."
    );
  }

  const contentRef = doc(
    db,
    CONTENT_COLLECTION,
    contentId
  );

  const snapshot = await getDoc(contentRef);

  if (!snapshot.exists()) {
    throw new Error(
      "Reddedilecek içerik Firebase'de bulunamadı."
    );
  }

  const now = Date.now();

  await updateDoc(contentRef, {
    status: "REJECTED",
    "review.reviewedBy": reviewedBy,
    "review.reviewedAt": now,
    "review.rejectionReason": rejectionReason,
    isActive: false,
    updatedAt: now,
  });
}

// ------------------------------------------------------
// Bu fonksiyon Firestore'dan yalnızca yayınlanmış ve aktif eğitim içeriklerini getirir.
// Böylece öğrenciler onaylanmamış veya yayınlanmamış içerikleri göremez
// ------------------------------------------------------

export async function getPublishedContent(
  module?: string
): Promise<ContentItem[]> {
  const conditions = [
    where("status", "==", "PUBLISHED"),
    where("isActive", "==", true),
  ];

  if (module) {
    conditions.push(
      where("module", "==", module) as any
    );
  }

  const contentQuery = query(
    collection(db, CONTENT_COLLECTION),
    ...conditions
  );

  const snapshot = await getDocs(contentQuery);

  return snapshot.docs
    .map((document) =>
      toContentItem(
        document.id,
        document.data()
      )
    )
    .sort(
      (a, b) =>
        getTimestamp(b.createdAt) -
        getTimestamp(a.createdAt)
    );
}

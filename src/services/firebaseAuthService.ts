
import {
  createUserWithEmailAndPassword,
  signInWithEmailAndPassword,
  signOut,
  updateProfile,
  sendPasswordResetEmail,
} from "firebase/auth";

import {
  doc,
  getDoc,
  setDoc,
  updateDoc,
} from "firebase/firestore";

import { auth, db } from "../config/firebase";
import type { User } from "../types";
import type { AuthService } from "./interfaces/AuthService";

type EnglishLevel = "A1" | "A2" | "B1" | "B2" | "C1";

const defaultUserFields = {
  selectedExam: "YDS" as const,
  language: "tr" as const,
  level: "A1" as EnglishLevel,
  selectedModules: ["GENERAL"] as User["selectedModules"],
  yokdilFields: [] as User["yokdilFields"],
  selectedSkills: [] as User["selectedSkills"],
  subscriptionPlan: "free" as const,
  unlockedModules: ["GENERAL"] as User["unlockedModules"],
};

function normalizeLevel(value: unknown): EnglishLevel {
  const normalized = String(value ?? "")
    .trim()
    .toUpperCase();

  if (
    normalized === "A1" ||
    normalized === "A2" ||
    normalized === "B1" ||
    normalized === "B2" ||
    normalized === "C1"
  ) {
    return normalized;
  }

  if (normalized === "BEGINNER") {
    return "A1";
  }

  return "A1";
}

function normalizeUser(
  data: Partial<User>,
  fallback: { id: string; name: string; email: string }
): User {
  return {
    ...defaultUserFields,
    ...data,

    id: fallback.id,
    name: data.name || fallback.name,
    email: data.email || fallback.email,

    level: normalizeLevel(data.level),

    selectedModules:
      data.selectedModules ?? defaultUserFields.selectedModules,

    yokdilFields:
      data.yokdilFields ?? defaultUserFields.yokdilFields,

    selectedSkills:
      data.selectedSkills ?? defaultUserFields.selectedSkills,

    unlockedModules:
      data.unlockedModules ?? defaultUserFields.unlockedModules,
  };
}

export class FirebaseAuthService implements AuthService {
  async register(
    name: string,
    email: string,
    password: string
  ): Promise<User> {
    //“Bu kod, kullanıcının e-posta ve şifresini Firebase Authentication'a
    //göndererek yeni bir hesap oluşturur. Başarılı olursa kullanıcının kimlik bilgilerini döndürür.
    const result = await createUserWithEmailAndPassword(
      auth,
      email,
      password
    );

    await updateProfile(result.user, {
      displayName: name,
    });

    const userData: User = {
      id: result.user.uid,
      name,
      email,
      ...defaultUserFields,
    };

    await setDoc(
      doc(db, "users", result.user.uid),
      userData
    );

    return userData;
  }

  async login(
    email: string,
    password: string
  ): Promise<User> {
    const result = await signInWithEmailAndPassword(
      auth,
      email,
      password
    );

    const userRef = doc(db, "users", result.user.uid);
    const userSnapshot = await getDoc(userRef);

    const storedData = userSnapshot.exists()
      ? (userSnapshot.data() as Partial<User>)
      : {};

    const userData = normalizeUser(storedData, {
      id: result.user.uid,
      name: result.user.displayName ?? "",
      email: result.user.email ?? email,
    });

    await setDoc(userRef, userData, {
      merge: true,
    });

    return userData;
  }

  async logout(): Promise<void> {
    await signOut(auth);
  }

  async getCurrentUser(): Promise<User | null> {
    const currentUser = auth.currentUser;

    if (!currentUser) {
      return null;
    }

    const userRef = doc(db, "users", currentUser.uid);
    const userSnapshot = await getDoc(userRef);

    const storedData = userSnapshot.exists()
      ? (userSnapshot.data() as Partial<User>)
      : {};

    const userData = normalizeUser(storedData, {
      id: currentUser.uid,
      name: currentUser.displayName ?? "",
      email: currentUser.email ?? "",
    });

    await setDoc(userRef, userData, {
      merge: true,
    });

    return userData;
  }

  async resetPassword(email: string): Promise<void> {
    await sendPasswordResetEmail(auth, email);
  }

  async updateUserLevel(
    userId: string,
    level: User["level"]
  ): Promise<void> {
    if (!auth.currentUser || auth.currentUser.uid !== userId) {
      throw new Error(
        "Kullanıcı seviyesi yalnızca oturum açmış kullanıcının profili için güncellenebilir."
      );
    }

    const normalizedLevel = normalizeLevel(level);
    const userRef = doc(db, "users", userId);

    const userSnapshot = await getDoc(userRef);

    if (!userSnapshot.exists()) {
      throw new Error("Kullanıcı profili Firebase'de bulunamadı.");
    }

    await updateDoc(userRef, {
      level: normalizedLevel,
    });
  }
}
 
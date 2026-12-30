import { doc, setDoc } from "firebase/firestore";
import { db } from "../config/firebase";
import type { ExamId } from "../types";
import type { ModuleService } from "./interfaces/ModuleService";

export class FirebaseModuleService implements ModuleService {
  async saveSelectedModules(
    userId: string,
    modules: ExamId[]
  ): Promise<void> {
    if (!userId) {
      throw new Error("Kullanıcı oturumu bulunamadı.");
    }

    if (!modules || modules.length === 0) {
      throw new Error("En az bir modül seçmelisin.");
    }

    const uniqueModules = Array.from(new Set(modules));

    await setDoc(
      doc(db, "users", userId),
      {
        selectedModules: uniqueModules,
        selectedExam: uniqueModules[0],
      },
      { merge: true }
    );
  }

  async setActiveExam(
    userId: string,
    examId: ExamId
  ): Promise<void> {
    if (!userId) {
      throw new Error("Kullanıcı oturumu bulunamadı.");
    }

    await setDoc(
      doc(db, "users", userId),
      { selectedExam: examId },
      { merge: true }
    );
  }
}
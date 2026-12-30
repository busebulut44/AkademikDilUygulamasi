
import { ExamId } from "../types";

export interface Exam {
  id: ExamId;
  name: string;
  description: string;
}

export const EXAMS: Exam[] = [
  {
    id: "YDS",
    name: "YDS",
    description: "Yabancı Dil Bilgisi Seviye Tespit Sınavı",
  },
  {
    id: "YOKDIL",
    name: "YÖKDİL",
    description: "Yükseköğretim Kurumları Yabancı Dil Sınavı",
  },
  {
    id: "IELTS",
    name: "IELTS",
    description: "International English Language Testing System",
  },
  {
    id: "TOEFL",
    name: "TOEFL",
    description: "Test of English as a Foreign Language",
  },
  {
    id: "YKS_DIL",
    name: "YKS-DİL",
    description: "Yükseköğretim Kurumları Sınavı Dil",
  },
  {
    id: "GENERAL",
    name: "General Academic English",
    description: "General Academic English Learning",
  },
];


import type { ExamId, EnglishSkill } from "../types";

export interface ExamModuleConfig {
  skills: EnglishSkill[];
  sections: string[];
  yokdilFields: boolean;
}

export const EXAM_CONFIG: Record<ExamId, ExamModuleConfig> = {
  GENERAL: {
    skills: ["READING", "LISTENING", "SPEAKING", "WRITING"],
    sections: ["VOCABULARY", "GRAMMAR", "READING", "LISTENING", "SPEAKING", "WRITING"],
    yokdilFields: false,
  },

  YDS: {
    skills: ["READING"],
    sections: ["VOCABULARY", "GRAMMAR", "CLOZE_TEST", "SENTENCE_COMPLETION", "TRANSLATION", "PARAGRAPH", "EXAM_PRACTICE"],
    yokdilFields: false,
  },

  YOKDIL: {
    skills: ["READING"],
    sections: ["VOCABULARY", "GRAMMAR", "CLOZE_TEST", "SENTENCE_COMPLETION", "TRANSLATION", "PARAGRAPH", "EXAM_PRACTICE"],
    yokdilFields: true,
  },

  IELTS: {
    skills: ["READING", "LISTENING", "SPEAKING", "WRITING"],
    sections: ["VOCABULARY", "GRAMMAR", "READING", "LISTENING", "SPEAKING", "WRITING", "MOCK_EXAM"],
    yokdilFields: false,
  },

  TOEFL: {
    skills: ["READING", "LISTENING", "SPEAKING", "WRITING"],
    sections: ["VOCABULARY", "GRAMMAR", "READING", "LISTENING", "SPEAKING", "WRITING", "MOCK_EXAM"],
    yokdilFields: false,
  },

  YKS_DIL: {
    skills: ["READING"],
    sections: ["VOCABULARY", "GRAMMAR", "CLOZE_TEST", "TRANSLATION", "PARAGRAPH", "SENTENCE_COMPLETION", "EXAM_PRACTICE"],
    yokdilFields: false,
  },
};

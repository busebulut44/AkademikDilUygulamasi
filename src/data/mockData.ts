
import {
  ExamId,
  VocabularyWord,
  ReadingPassage,
  WritingTask,
  PracticeQuestion,
} from "../types";

export const mockVocabulary: VocabularyWord[] = [
  {
    id: "yds-001",
    examId: "YDS",
    word: "Abandon",
    meaning: "Terk etmek, bırakmak",
    example: "They had to abandon the project.",
    exampleMeaning: "Projeyi terk etmek zorunda kaldılar.",
    pronunciation: "əˈbændən",
    level: "B1",
  },
  {
    id: "yokdil-001",
    examId: "YOKDIL",
    word: "Hypothesis",
    meaning: "Hipotez, varsayım",
    example: "The hypothesis was supported by evidence.",
    exampleMeaning: "Hipotez kanıtlarla desteklendi.",
    level: "B2",
  },
  {
    id: "ielts-001",
    examId: "IELTS",
    word: "Significant",
    meaning: "Önemli, kayda değer",
    example: "There was a significant improvement.",
    exampleMeaning: "Kayda değer bir gelişme oldu.",
    level: "B2",
  },
  {
    id: "toefl-001",
    examId: "TOEFL",
    word: "Evaluate",
    meaning: "Değerlendirmek",
    example: "Researchers evaluate the results.",
    exampleMeaning: "Araştırmacılar sonuçları değerlendirir.",
    level: "B2",
  },
  {
    id: "yks-001",
    examId: "YKS_DIL",
    word: "Although",
    meaning: "Rağmen, -e karşın",
    example: "Although it was raining, we went out.",
    exampleMeaning: "Yağmur yağmasına rağmen dışarı çıktık.",
    level: "B1",
  },
  {
    id: "general-001",
    examId: "GENERAL",
    word: "Analyze",
    meaning: "Analiz etmek, incelemek",
    example: "Students analyze academic texts.",
    exampleMeaning: "Öğrenciler akademik metinleri inceler.",
    level: "B1",
  },
];

export const mockReading: ReadingPassage[] = [
  {
    id: "reading-yds-001",
    examId: "YDS",
    title: "The Importance of Education",
    content:
      "Education plays an important role in personal and social development. It helps individuals develop critical thinking skills and understand the world around them.",
    level: "B1",
    questions: [],
  },
  {
    id: "reading-yokdil-001",
    examId: "YOKDIL",
    title: "Scientific Research",
    content:
      "Scientific research contributes to the development of knowledge. Researchers collect data, test hypotheses and evaluate their findings.",
    level: "B2",
    questions: [],
  },
  {
    id: "reading-ielts-001",
    examId: "IELTS",
    title: "Urban Development",
    content:
      "Urban development has changed the way people live. Modern cities offer opportunities but also face environmental challenges.",
    level: "B2",
    questions: [],
  },
  {
    id: "reading-toefl-001",
    examId: "TOEFL",
    title: "Climate Change",
    content:
      "Climate change affects ecosystems across the world. Scientists study temperature changes and their effects on biodiversity.",
    level: "B2",
    questions: [],
  },
  {
    id: "reading-yks-001",
    examId: "YKS_DIL",
    title: "Learning Languages",
    content:
      "Learning a foreign language improves communication skills and allows people to explore different cultures.",
    level: "B1",
    questions: [],
  },
  {
    id: "reading-general-001",
    examId: "GENERAL",
    title: "Academic Life",
    content:
      "Academic life requires curiosity, discipline and continuous learning. Students develop their knowledge through reading and research.",
    level: "B1",
    questions: [],
  },
];

export const mockWriting: WritingTask[] = [
  {
    id: "writing-yds-001",
    examId: "YDS",
    title: "Academic Paragraph",
    description: "Write a paragraph about the importance of education.",
    level: "B1",
    instructions: [
      "Write at least 80 words.",
      "Use academic vocabulary.",
      "Give at least one example.",
    ],
  },
  {
    id: "writing-yokdil-001",
    examId: "YOKDIL",
    title: "Scientific Research",
    description: "Explain why scientific research is important.",
    level: "B2",
    instructions: [
      "Write at least 100 words.",
      "Use formal language.",
      "Support your ideas with examples.",
    ],
  },
  {
    id: "writing-ielts-001",
    examId: "IELTS",
    title: "Technology and Society",
    description: "Discuss the effects of technology on society.",
    level: "B2",
    instructions: [
      "Write an introduction.",
      "Explain both positive and negative effects.",
      "Write a conclusion.",
    ],
  },
  {
    id: "writing-toefl-001",
    examId: "TOEFL",
    title: "Education and Technology",
    description: "Explain how technology changes education.",
    level: "B2",
    instructions: [
      "State your opinion.",
      "Give supporting reasons.",
      "Use clear examples.",
    ],
  },
  {
    id: "writing-yks-001",
    examId: "YKS_DIL",
    title: "Sentence Practice",
    description: "Write five sentences about learning English.",
    level: "B1",
    instructions: [
      "Use different tenses.",
      "Use linking words.",
      "Check your grammar.",
    ],
  },
  {
    id: "writing-general-001",
    examId: "GENERAL",
    title: "My Learning Goals",
    description: "Write about your academic English learning goals.",
    level: "B1",
    instructions: [
      "Write at least 80 words.",
      "Explain your goals.",
      "Describe how you will achieve them.",
    ],
  },
];

export const mockQuestions: PracticeQuestion[] = [
  {
    id: "question-yds-001",
    examId: "YDS",
    question: "The research findings were ____ important.",
    options: ["highly", "hardly", "rarely", "nearly"],
    correctAnswer: 0,
    explanation: "'Highly important' means very important.",
  },
  {
    id: "question-yokdil-001",
    examId: "YOKDIL",
    question: "The study aims to ____ the effects of pollution.",
    options: ["investigate", "ignore", "prevent", "refuse"],
    correctAnswer: 0,
    explanation: "'Investigate' means to examine or study.",
  },
  {
    id: "question-ielts-001",
    examId: "IELTS",
    question: "Choose the closest meaning of 'significant'.",
    options: ["Minor", "Important", "Unusual", "Temporary"],
    correctAnswer: 1,
    explanation: "'Significant' means important or noticeable.",
  },
  {
    id: "question-toefl-001",
    examId: "TOEFL",
    question: "Scientists ____ data before reaching a conclusion.",
    options: ["analyze", "forget", "avoid", "remove"],
    correctAnswer: 0,
    explanation: "Scientists analyze data to understand results.",
  },
  {
    id: "question-yks-001",
    examId: "YKS_DIL",
    question: "____ it was late, she continued studying.",
    options: ["Because", "Although", "Unless", "Therefore"],
    correctAnswer: 1,
    explanation: "'Although' expresses contrast.",
  },
  {
    id: "question-general-001",
    examId: "GENERAL",
    question: "What is the meaning of 'develop'?",
    options: ["Geliştirmek", "Kaybetmek", "Reddetmek", "Unutmak"],
    correctAnswer: 0,
    explanation: "'Develop' means to grow or improve.",
  },
];

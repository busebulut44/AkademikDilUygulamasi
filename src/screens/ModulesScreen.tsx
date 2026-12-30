
import React from "react";
import {
  View,
  Text,
  Pressable,
  ScrollView,
  StyleSheet,
} from "react-native";
import type { ExamId, Language } from "../types";

type Props = {
  selectedModules: ExamId[];
  language: Language;
  onChange: (modules: ExamId[]) => void;
  onBack: () => void;
  onContinue: () => void;
};

const modules: {
  id: ExamId;
  title: { tr: string; en: string };
  description: { tr: string; en: string };
  icon: string;
}[] = [
  {
    id: "GENERAL",
    title: { tr: "Genel İngilizce", en: "General English" },
    description: {
      tr: "Günlük konuşma, kelime ve gramer",
      en: "Daily conversation, vocabulary and grammar",
    },
    icon: "🌍",
  },
  {
    id: "YDS",
    title: { tr: "YDS", en: "YDS" },
    description: {
      tr: "Akademik kelime, okuma ve çeviri",
      en: "Academic vocabulary, reading and translation",
    },
    icon: "📚",
  },
  {
    id: "YOKDIL",
    title: { tr: "YÖKDİL", en: "YÖKDİL" },
    description: {
      tr: "Fen, Sağlık ve Sosyal Bilimler",
      en: "Science, Health and Social Sciences",
    },
    icon: "🎓",
  },
  {
    id: "IELTS",
    title: { tr: "IELTS", en: "IELTS" },
    description: {
      tr: "Okuma, dinleme, konuşma ve yazma",
      en: "Reading, Listening, Speaking and Writing",
    },
    icon: "🌐",
  },
  {
    id: "TOEFL",
    title: { tr: "TOEFL", en: "TOEFL" },
    description: {
      tr: "Akademik İngilizce ve uluslararası sınav",
      en: "Academic English and international exams",
    },
    icon: "📝",
  },
  {
    id: "YKS_DIL",
    title: { tr: "YKS-DİL", en: "YKS-DİL" },
    description: {
      tr: "Üniversite yabancı dil sınavına hazırlık",
      en: "University entrance language preparation",
    },
    icon: "🏆",
  },
  

];

export default function ModulesScreen({
  selectedModules,
  language,
  onChange,
  onBack,
  onContinue,
}: Props) {
  const isTr = language === "tr";

  const toggleModule = (id: ExamId) => {
    if (selectedModules.includes(id)) {
      if (selectedModules.length <= 1) return;

      onChange(selectedModules.filter(item => item !== id));
    } else {
      onChange([...selectedModules, id]);
    }
  };

  return (
    <View style={styles.container}>
      <ScrollView
        contentContainerStyle={styles.content}
        showsVerticalScrollIndicator={false}
        keyboardShouldPersistTaps="handled"
      >
        <Pressable onPress={onBack} style={styles.backButton}>
          <Text style={styles.backText}>
            {isTr ? "‹  Ana Sayfaya Dön" : "‹  Back to Home"}
          </Text>
        </Pressable>

        <Text style={styles.brand}>ACADEMIC ENGLISH</Text>

        <Text style={styles.title}>
          {isTr ? "Öğrenme Modüllerini Seç" : "Choose Your Modules"}
        </Text>

        <Text style={styles.description}>
          {isTr
            ? "Çalışmak istediğin eğitim programlarını seçebilirsin. Birden fazla modül seçebilir ve tercihlerini daha sonra değiştirebilirsin."
            : "Select the learning programs you want to study. You can choose more than one and change your preferences later."}
        </Text>

        <View style={styles.selectedInfo}>
          <Text style={styles.selectedInfoText}>
            {selectedModules.length}{" "}
            {isTr ? "modül seçildi" : "module(s) selected"}
          </Text>
        </View>

        {modules.map(module => {
          const selected = selectedModules.includes(module.id);

          return (
            <Pressable
              key={module.id}
              onPress={() => toggleModule(module.id)}
              style={[
                styles.moduleCard,
                selected && styles.moduleCardSelected,
              ]}
            >
              <Text style={styles.moduleIcon}>{module.icon}</Text>

              <View style={styles.moduleTextContainer}>
                <Text style={styles.moduleTitle}>
                  {module.title[language]}
                </Text>

                <Text style={styles.moduleDescription}>
                  {module.description[language]}
                </Text>
              </View>

              <View
                style={[
                  styles.checkbox,
                  selected && styles.checkboxSelected,
                ]}
              >
                {selected && (
                  <Text style={styles.checkmark}>✓</Text>
                )}
              </View>
            </Pressable>
          );
        })}

        <Pressable
          style={styles.continueButton}
          onPress={onContinue}
        >
          <Text style={styles.continueButtonText}>
            {isTr ? "Devam Et" : "Continue"}
          </Text>
        </Pressable>

        <Text style={styles.footer}>
          {isTr
            ? "Senin öğrenme yolculuğun, senin seçimin."
            : "Your learning journey, your choice."}
        </Text>
      </ScrollView>
    </View>
  );
}

const styles = StyleSheet.create({
  container: {
    flex: 1,
    backgroundColor: "#101D3A",
  },
  content: {
    paddingHorizontal: 23,
    paddingTop: 25,
    paddingBottom: 40,
  },
  backButton: {
    marginBottom: 30,
    alignSelf: "flex-start",
  },
  backText: {
    color: "#79A5FF",
    fontSize: 16,
    fontWeight: "600",
  },
  brand: {
    color: "#91A9E8",
    fontSize: 13,
    fontWeight: "bold",
    letterSpacing: 2,
    marginBottom: 18,
  },
  title: {
    color: "#FFFFFF",
    fontSize: 29,
    fontWeight: "bold",
    marginBottom: 12,
  },
  description: {
    color: "#C3CCE0",
    fontSize: 14,
    lineHeight: 23,
    marginBottom: 22,
  },
  selectedInfo: {
    backgroundColor: "#263F75",
    borderRadius: 12,
    padding: 13,
    marginBottom: 18,
  },
  selectedInfoText: {
    color: "#FFFFFF",
    fontWeight: "600",
  },
  moduleCard: {
    flexDirection: "row",
    alignItems: "center",
    backgroundColor: "#1B2B50",
    borderWidth: 1,
    borderColor: "#30446D",
    borderRadius: 16,
    padding: 16,
    marginBottom: 13,
  },
  moduleCardSelected: {
    borderColor: "#79A5FF",
    backgroundColor: "#263F75",
  },
  moduleIcon: {
    fontSize: 29,
    marginRight: 14,
  },
  moduleTextContainer: {
    flex: 1,
  },
  moduleTitle: {
    color: "#FFFFFF",
    fontSize: 16,
    fontWeight: "bold",
    marginBottom: 5,
  },
  moduleDescription: {
    color: "#B8C4DC",
    fontSize: 12,
    lineHeight: 18,
  },
  checkbox: {
    width: 24,
    height: 24,
    borderRadius: 7,
    borderWidth: 1.5,
    borderColor: "#8292B3",
    alignItems: "center",
    justifyContent: "center",
    marginLeft: 8,
  },
  checkboxSelected: {
    backgroundColor: "#668FF0",
    borderColor: "#668FF0",
  },
  checkmark: {
    color: "#FFFFFF",
    fontWeight: "bold",
  },
  continueButton: {
    backgroundColor: "#668FF0",
    paddingVertical: 18,
    borderRadius: 14,
    alignItems: "center",
    marginTop: 15,
  },
  continueButtonText: {
    color: "#FFFFFF",
    fontSize: 16,
    fontWeight: "bold",
  },
  footer: {
    color: "#8292B3",
    textAlign: "center",
    marginTop: 25,
    fontSize: 12,
  },
});

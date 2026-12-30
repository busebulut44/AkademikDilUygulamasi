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
  name: string;
  language: Language;
  selectedModules: ExamId[];
  onOpenModules: () => void;
  onOpenLearning: (section: string) => void;
  onLogout: () => void;
};

const moduleNames: Record<ExamId, string> = {
  GENERAL: "General English",
  YDS: "YDS",
  YOKDIL: "YÖKDİL",
  IELTS: "IELTS",
  TOEFL: "TOEFL",
  YKS_DIL: "YKS-DİL",
};

const sections = [
  { id: "vocabulary", icon: "📚", tr: "Kelime", en: "Vocabulary" },
  { id: "reading", icon: "📖", tr: "Okuma", en: "Reading" },
  { id: "listening", icon: "🎧", tr: "Dinleme", en: "Listening" },
  { id: "writing", icon: "✍️", tr: "Yazma", en: "Writing" },
  { id: "practice", icon: "🎯", tr: "Test", en: "Practice" },
];

export default function HomeScreen({
  name,
  language,
  selectedModules,
  onOpenModules,
  onOpenLearning,
  onLogout,
}: Props) {
  const tr = language === "tr";

  return (
    <View style={styles.container}>
      <ScrollView
        contentContainerStyle={styles.content}
        showsVerticalScrollIndicator={false}
      >
        <View style={styles.header}>
          <View>
            <Text style={styles.brand}>ACADEMIC ENGLISH</Text>
            <Text style={styles.greeting}>
              {tr ? "Merhaba," : "Hello,"} {name}
            </Text>
            <Text style={styles.subtitle}>
              {tr
                ? "Bugün öğrenmeye hazır mısın?"
                : "Ready to learn today?"}
            </Text>
          </View>

          <Pressable style={styles.logout} onPress={onLogout}>
            <Text style={styles.logoutText}>
              {tr ? "Çıkış" : "Logout"}
            </Text>
          </Pressable>
        </View>

        <View style={styles.sectionHeader}>
          <Text style={styles.sectionTitle}>
            {tr ? "Öğrenme Alanları" : "Learning Areas"}
          </Text>
        </View>

        <View style={styles.sectionGrid}>
          {sections.map(section => (
            <Pressable
              key={section.id}
              style={styles.sectionCard}
              onPress={() => onOpenLearning(section.id)}
            >
              <Text style={styles.sectionIcon}>{section.icon}</Text>
              <Text style={styles.sectionName}>
                {tr ? section.tr : section.en}
              </Text>
              <Text style={styles.sectionArrow}>›</Text>
            </Pressable>
          ))}
        </View>

        <View style={styles.sectionHeader}>
          <Text style={styles.sectionTitle}>
            {tr ? "Modüllerim" : "My Modules"}
          </Text>

          <Pressable onPress={onOpenModules}>
            <Text style={styles.manageText}>
              {tr ? "Düzenle" : "Manage"}
            </Text>
          </Pressable>
        </View>

        {selectedModules.map(module => (
          <View key={module} style={styles.moduleItem}>
            <View style={styles.moduleDot} />
            <Text style={styles.moduleName}>
              {moduleNames[module]}
            </Text>
            <Text style={styles.moduleArrow}>›</Text>
          </View>
        ))}
      </ScrollView>
    </View>
  );
}

const styles = StyleSheet.create({
  container: { flex: 1, backgroundColor: "#101D3A" },
  content: { padding: 22, paddingBottom: 40 },
  header: {
    flexDirection: "row",
    justifyContent: "space-between",
    alignItems: "center",
    marginBottom: 28,
  },
  brand: {
    color: "#91A9E8",
    fontSize: 101,
    letterSpacing: 2,
    fontWeight: "bold",
    marginBottom: 10,
  },
  greeting: { color: "#FFFFFF", fontSize: 25, fontWeight: "bold" },
  subtitle: { color: "#B8C4DC", fontSize: 13, marginTop: 6 },
  logout: {
    backgroundColor: "#263F75",
    padding: 11,
    borderRadius: 10,
  },
  logoutText: { color: "#FFFFFF", fontSize: 12 },
  sectionHeader: {
    flexDirection: "row",
    justifyContent: "space-between",
    alignItems: "center",
    marginBottom: 15,
  },
  sectionTitle: { color: "#FFFFFF", fontSize: 19, fontWeight: "bold" },
  sectionGrid: {
    flexDirection: "row",
    flexWrap: "wrap",
    justifyContent: "space-between",
    marginBottom: 28,
  },
  sectionCard: {
    width: "48%",
    backgroundColor: "#1B2B50",
    borderRadius: 15,
    padding: 17,
    marginBottom: 12,
    minHeight: 105,
  },
  sectionIcon: { fontSize: 26, marginBottom: 12 },
  sectionName: { color: "#FFFFFF", fontWeight: "bold", fontSize: 14 },
  sectionArrow: {
    color: "#79A5FF",
    fontSize: 23,
    position: "absolute",
    right: 13,
    bottom: 10,
  },
  manageText: { color: "#79A5FF", fontWeight: "bold" },
  moduleItem: {
    flexDirection: "row",
    alignItems: "center",
    backgroundColor: "#1B2B50",
    padding: 16,
    borderRadius: 12,
    marginBottom: 9,
  },
  moduleDot: {
    width: 9,
    height: 9,
    borderRadius: 5,
    backgroundColor: "#79A5FF",
    marginRight: 12,
  },
  moduleName: { color: "#FFFFFF", flex: 1, fontWeight: "600" },
  moduleArrow: { color: "#79A5FF", fontSize: 22 },
});

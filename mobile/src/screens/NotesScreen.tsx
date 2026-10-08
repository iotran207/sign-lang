// Ghi chú: những thông tin đáng nhớ AI tự tóm tắt từ các câu người dùng đã nói ở màn Camera.
// Chỉ để xem — không có ô nhập. Nhấn giữ một ghi chú để chặn AI dùng nó hoặc xoá.
import { useCallback, useEffect, useState } from "react";
import { Alert, Pressable, ScrollView, StyleSheet, Text, View } from "react-native";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import { Icon } from "../components/Icon";
import { deleteMemory, listMemories, updateMemory } from "../db";
import { t } from "../lib/i18n";
import type { Memory } from "../memory/retrieve";
import { colors, radius } from "../theme";

const CATEGORY_ORDER = ["health", "event", "person", "preference", "other"];

export function NotesScreen() {
  const insets = useSafeAreaInsets();
  const [notes, setNotes] = useState<Memory[]>([]);

  const refresh = useCallback(() => listMemories().then(setNotes), []);
  useEffect(() => {
    refresh();
  }, [refresh]);

  function openActions(note: Memory) {
    Alert.alert(note.text, undefined, [
      {
        text: note.consent === "never" ? t("allowUse") : t("neverUse"),
        onPress: async () => {
          await updateMemory(note.id, { consent: note.consent === "never" ? "ask" : "never" });
          refresh();
        },
      },
      {
        text: t("deleteModel"),
        style: "destructive",
        onPress: async () => {
          await deleteMemory(note.id);
          refresh();
        },
      },
      { text: t("cancel"), style: "cancel" },
    ]);
  }

  const groups = CATEGORY_ORDER.map((cat) => ({ cat, items: notes.filter((n) => (CATEGORY_ORDER.includes(n.category) ? n.category : "other") === cat) })).filter(
    (g) => g.items.length,
  );

  return (
    <ScrollView style={styles.root} contentContainerStyle={[styles.scroll, { paddingTop: insets.top + 8 }]}>
      <Text style={styles.title}>{t("tabNotes")}</Text>
      <Text style={styles.subtitle}>{t("notesHint")}</Text>

      {groups.length === 0 && (
        <View style={styles.empty}>
          <Icon name="brain" size={40} color={colors.muted} strokeWidth={1.4} />
          <Text style={styles.emptyText}>{t("noMemories")}</Text>
        </View>
      )}

      {groups.map(({ cat, items }) => (
        <View key={cat} style={{ marginTop: 18 }}>
          <Text style={styles.group}>{t(`cat_${cat}`)}</Text>
          <View style={styles.paper}>
            {items.map((n, i) => (
              <Pressable
                key={n.id}
                onLongPress={() => openActions(n)}
                delayLongPress={350}
                style={({ pressed }) => [styles.note, i > 0 && styles.noteDivider, pressed && { opacity: 0.6 }]}
              >
                <Text style={styles.bullet}>•</Text>
                <View style={{ flex: 1 }}>
                  <Text style={[styles.noteText, n.consent === "never" && styles.blocked]}>{n.text}</Text>
                  <Text style={styles.noteMeta}>
                    {n.eventDate ?? new Date(n.createdAt).toISOString().slice(0, 10)}
                    {n.consent === "never" ? ` · ${t("blocked")}` : ""}
                  </Text>
                </View>
              </Pressable>
            ))}
          </View>
        </View>
      ))}
    </ScrollView>
  );
}

const styles = StyleSheet.create({
  root: { flex: 1, backgroundColor: colors.bg },
  scroll: { padding: 16, paddingBottom: 40 },
  title: { color: colors.text, fontSize: 22, fontWeight: "700" },
  subtitle: { color: colors.muted, fontSize: 14, lineHeight: 20, marginTop: 4 },
  empty: { alignItems: "center", gap: 12, marginTop: 80, paddingHorizontal: 24 },
  emptyText: { color: colors.muted, textAlign: "center", lineHeight: 21 },
  group: { color: colors.accent, fontSize: 13, fontWeight: "700", textTransform: "uppercase", letterSpacing: 0.5, marginBottom: 8 },
  paper: { backgroundColor: colors.surface, borderRadius: radius.md, borderWidth: 1, borderColor: colors.line, paddingHorizontal: 14 },
  note: { flexDirection: "row", gap: 10, paddingVertical: 12 },
  noteDivider: { borderTopWidth: 1, borderTopColor: colors.line },
  bullet: { color: colors.accent, fontSize: 18, lineHeight: 22 },
  noteText: { color: colors.text, fontSize: 16, lineHeight: 22 },
  blocked: { color: colors.muted, textDecorationLine: "line-through" },
  noteMeta: { color: colors.muted, fontSize: 12, marginTop: 2 },
});

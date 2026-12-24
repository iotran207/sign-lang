// Ghi chú: những thông tin đáng nhớ AI tự tóm tắt từ các câu người dùng đã nói ở màn Camera.
// Chỉ để xem — không có ô nhập. Chạm một ghi chú để chặn AI dùng nó hoặc xoá.
import { useCallback, useEffect, useState } from "react";
import { Alert, Pressable, ScrollView, Text, View } from "react-native";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import { Backdrop } from "../components/Backdrop";
import { Icon } from "../components/Icon";
import { Card, IconButton, SectionTitle } from "../components/ui";
import { deleteMemory, listMemories, updateMemory } from "../db";
import { t } from "../lib/i18n";
import type { Memory } from "../memory/retrieve";
import { themed, useTheme } from "../theme";

const CATEGORY_ORDER = ["health", "event", "person", "preference", "other"];

export function NotesScreen({ onClose }: { onClose: () => void }) {
  const styles = useStyles();
  const c = useTheme();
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
    <View style={[styles.root, { paddingTop: insets.top + 12 }]}>
      <Backdrop />
      <View style={styles.header}>
        <Text style={styles.title}>{t("notesTitle")}</Text>
        <IconButton icon="close" label={t("done")} onPress={onClose} />
      </View>
      <ScrollView contentContainerStyle={[styles.scroll, { paddingBottom: insets.bottom + 24 }]}>
        {groups.length === 0 ? (
          <View style={styles.empty}>
            <Icon name="brain" size={44} color={c.muted} strokeWidth={1.4} />
            <Text style={styles.emptyText}>{t("noMemories")}</Text>
          </View>
        ) : (
          <Text style={styles.subtitle}>{t("notesHint")}</Text>
        )}

        {groups.map(({ cat, items }) => (
          <View key={cat}>
            <SectionTitle>{t(`cat_${cat}`)}</SectionTitle>
            <Card style={styles.paper}>
              {items.map((n, i) => (
                <Pressable
                  key={n.id}
                  onPress={() => openActions(n)}
                  accessibilityRole="button"
                  style={({ pressed }) => [styles.note, i > 0 && styles.noteDivider, pressed && { opacity: 0.6 }]}
                >
                  <Text style={[styles.noteText, n.consent === "never" && styles.blocked]}>{n.text}</Text>
                  <Text style={styles.noteMeta}>
                    {n.eventDate ?? new Date(n.createdAt).toISOString().slice(0, 10)}
                    {n.consent === "never" ? ` · ${t("blocked")}` : ""}
                  </Text>
                </Pressable>
              ))}
            </Card>
          </View>
        ))}
      </ScrollView>
    </View>
  );
}

const useStyles = themed((c) => ({
  root: { flex: 1 },
  header: { flexDirection: "row", alignItems: "center", justifyContent: "space-between", paddingHorizontal: 20, paddingBottom: 8 },
  scroll: { paddingHorizontal: 20 },
  title: { color: c.text, fontSize: 30, fontWeight: "700" },
  subtitle: { color: c.muted, fontSize: 15, lineHeight: 21 },
  empty: { alignItems: "center", gap: 14, marginTop: 80, paddingHorizontal: 16 },
  emptyText: { color: c.muted, fontSize: 16, textAlign: "center", lineHeight: 24 },
  paper: { paddingVertical: 2 },
  note: { paddingVertical: 14 },
  noteDivider: { borderTopWidth: 1, borderTopColor: c.line },
  noteText: { color: c.text, fontSize: 17, lineHeight: 24 },
  blocked: { color: c.muted, textDecorationLine: "line-through" },
  noteMeta: { color: c.muted, fontSize: 13, marginTop: 3 },
}));

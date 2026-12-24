// Hộp thoại hỏi người dùng có cho AI dùng ghi chú cũ không — hiện TRƯỚC khi gửi bất cứ thông tin nào.
import { Pressable, ScrollView, Text, View } from "react-native";
import type { AssistantPhase } from "../ai/useAssistant";
import { t } from "../lib/i18n";
import { radius, themed, useTheme } from "../theme";
import { Icon } from "./Icon";
import { Button, Dialog } from "./ui";

export function ConsentModal({
  phase,
  onToggle,
  onNever,
  onConfirm,
  onClose,
}: {
  phase: AssistantPhase;
  onToggle: (id: number) => void;
  onNever: (id: number) => void;
  onConfirm: (use: boolean) => void;
  onClose: () => void;
}) {
  const styles = useStyles();
  const c = useTheme();
  if (phase.kind !== "consent") return null;
  return (
    <Dialog title={t("consentTitle")} onClose={onClose}>
      <Text style={styles.body}>{t("consentBody")}</Text>
      <ScrollView style={{ flexGrow: 0 }} contentContainerStyle={{ gap: 10 }}>
        {phase.candidates.map((memory) => {
          const on = phase.selected.has(memory.id);
          return (
            <View key={memory.id} style={styles.row}>
              <Pressable style={styles.main} onPress={() => onToggle(memory.id)} accessibilityRole="checkbox" accessibilityState={{ checked: on }}>
                <View style={[styles.checkbox, on && styles.checkboxOn]}>{on && <Icon name="check" size={14} color={c.accentText} strokeWidth={3} />}</View>
                <View style={{ flex: 1 }}>
                  <Text style={styles.text}>{memory.text}</Text>
                  <Text style={styles.meta}>
                    {t(`cat_${memory.category}`)}
                    {memory.eventDate ? ` · ${memory.eventDate}` : ""}
                  </Text>
                </View>
              </Pressable>
              <Pressable onPress={() => onNever(memory.id)} hitSlop={12} accessibilityRole="button">
                <Text style={styles.never}>{t("neverUse")}</Text>
              </Pressable>
            </View>
          );
        })}
      </ScrollView>
      <View style={styles.actions}>
        <Button kind="secondary" label={t("dontUse")} onPress={() => onConfirm(false)} style={{ flex: 1 }} />
        <Button label={t("useSelected")} onPress={() => onConfirm(true)} disabled={phase.selected.size === 0} style={{ flex: 1.3 }} />
      </View>
    </Dialog>
  );
}

const useStyles = themed((c) => ({
  body: { color: c.muted, fontSize: 15, lineHeight: 21 },
  row: { backgroundColor: c.fill, borderRadius: radius.md, padding: 14, gap: 8 },
  main: { flexDirection: "row", gap: 12, alignItems: "flex-start" },
  checkbox: { width: 24, height: 24, borderRadius: 12, borderWidth: 2, borderColor: c.muted, alignItems: "center", justifyContent: "center" },
  checkboxOn: { backgroundColor: c.accent, borderColor: c.accent },
  text: { color: c.text, fontSize: 16, fontWeight: "600" },
  meta: { color: c.muted, fontSize: 13, marginTop: 2 },
  never: { color: c.danger, fontSize: 13, fontWeight: "600", alignSelf: "flex-end" },
  actions: { flexDirection: "row", gap: 10 },
}));

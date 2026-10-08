// Hộp thoại hỏi người dùng có cho AI dùng ghi chú cũ không — hiện TRƯỚC khi gửi bất cứ thông tin nào.
import { Modal, Pressable, StyleSheet, Text, View } from "react-native";
import type { AssistantPhase } from "../ai/useAssistant";
import { t } from "../lib/i18n";
import { colors, radius } from "../theme";
import { Icon } from "./Icon";
import { Button } from "./ui";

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
  const visible = phase.kind === "consent";
  return (
    <Modal visible={visible} transparent animationType="fade" onRequestClose={onClose}>
      <View style={styles.backdrop}>
        <View style={styles.dialog}>
          <Text style={styles.title}>{t("consentTitle")}</Text>
          <Text style={styles.body}>{t("consentBody")}</Text>
          {visible &&
            phase.candidates.map(({ memory }) => {
              const on = phase.selected.has(memory.id);
              return (
                <View key={memory.id} style={styles.row}>
                  <Pressable
                    style={styles.main}
                    onPress={() => onToggle(memory.id)}
                    accessibilityRole="checkbox"
                    accessibilityState={{ checked: on }}
                  >
                    <View style={[styles.checkbox, on && styles.checkboxOn]}>
                      {on && <Icon name="check" size={14} color={colors.accentText} strokeWidth={3} />}
                    </View>
                    <View style={{ flex: 1 }}>
                      <Text style={styles.text}>{memory.text}</Text>
                      <Text style={styles.meta}>
                        {t(`cat_${memory.category}`)}
                        {memory.eventDate ? ` · ${memory.eventDate}` : ""}
                      </Text>
                    </View>
                  </Pressable>
                  <Pressable onPress={() => onNever(memory.id)} hitSlop={6}>
                    <Text style={styles.never}>{t("neverUse")}</Text>
                  </Pressable>
                </View>
              );
            })}
          <View style={styles.actions}>
            <Button kind="secondary" label={t("dontUse")} onPress={() => onConfirm(false)} style={{ flex: 1 }} />
            <Button
              label={t("useSelected")}
              onPress={() => onConfirm(true)}
              disabled={visible && phase.selected.size === 0}
              style={{ flex: 1 }}
            />
          </View>
        </View>
      </View>
    </Modal>
  );
}

const styles = StyleSheet.create({
  backdrop: { flex: 1, backgroundColor: "rgba(0,0,0,0.65)", justifyContent: "center", padding: 20 },
  dialog: { backgroundColor: colors.surface, borderRadius: radius.lg, padding: 20, gap: 12, borderWidth: 1, borderColor: colors.line },
  title: { color: colors.text, fontSize: 20, fontWeight: "700" },
  body: { color: colors.muted, fontSize: 14, lineHeight: 20 },
  row: { backgroundColor: colors.surface2, borderRadius: radius.md, padding: 12, gap: 8 },
  main: { flexDirection: "row", gap: 12, alignItems: "flex-start" },
  checkbox: { width: 22, height: 22, borderRadius: 6, borderWidth: 2, borderColor: colors.muted, alignItems: "center", justifyContent: "center", marginTop: 1 },
  checkboxOn: { backgroundColor: colors.accent, borderColor: colors.accent },
  text: { color: colors.text, fontSize: 15, fontWeight: "600" },
  meta: { color: colors.muted, fontSize: 12, marginTop: 2 },
  never: { color: colors.danger, fontSize: 12, alignSelf: "flex-end" },
  actions: { flexDirection: "row", gap: 10, marginTop: 4 },
});

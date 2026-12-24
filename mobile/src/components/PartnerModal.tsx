// Chiều ngược lại của cuộc trò chuyện: người đối diện gõ (hoặc nói qua micro của bàn phím) → chữ lớn + ký hiệu đánh vần.
// Câu trả lời được lưu vào lịch sử để AI hiểu ngữ cảnh khi viết câu tiếp theo.
import { useState } from "react";
import { KeyboardAvoidingView, Modal, ScrollView, StyleSheet, Text, TextInput, View } from "react-native";
import { addMessage } from "../db";
import { t } from "../lib/i18n";
import { colors, radius } from "../theme";
import { FingerSpell } from "./FingerSpell";
import { Button } from "./ui";

export function PartnerModal({ onClose }: { onClose: () => void }) {
  const [draft, setDraft] = useState("");
  const [shown, setShown] = useState<string | null>(null);

  function show() {
    const clean = draft.trim();
    if (!clean) return;
    setShown(clean);
    addMessage("partner", clean, null).catch((err) => console.warn("Không lưu được câu trả lời:", err));
  }

  return (
    <Modal visible transparent animationType="fade" onRequestClose={onClose}>
      <KeyboardAvoidingView behavior="padding" style={styles.backdrop}>
        <View style={styles.dialog}>
          <Text style={styles.title}>{t("partnerTitle")}</Text>
          {shown === null ? (
            <>
              <Text style={styles.muted}>{t("partnerHint")}</Text>
              <TextInput
                value={draft}
                onChangeText={setDraft}
                placeholder={t("partnerPlaceholder")}
                placeholderTextColor={colors.muted}
                accessibilityLabel={t("partnerTitle")}
                style={styles.input}
                maxLength={300}
                multiline
                autoFocus
              />
            </>
          ) : (
            <ScrollView style={styles.scroll} contentContainerStyle={styles.result}>
              <Text style={styles.sentence}>{shown}</Text>
              <FingerSpell text={shown} />
            </ScrollView>
          )}
          <View style={styles.actions}>
            {shown === null ? (
              <>
                <Button kind="secondary" label={t("cancel")} onPress={onClose} style={{ flex: 1 }} />
                <Button label={t("partnerShow")} disabled={!draft.trim()} onPress={show} style={{ flex: 1 }} />
              </>
            ) : (
              <>
                <Button
                  kind="secondary"
                  label={t("partnerAgain")}
                  onPress={() => {
                    setDraft("");
                    setShown(null);
                  }}
                  style={{ flex: 1 }}
                />
                <Button label={t("done")} icon="check" onPress={onClose} style={{ flex: 1 }} />
              </>
            )}
          </View>
        </View>
      </KeyboardAvoidingView>
    </Modal>
  );
}

const styles = StyleSheet.create({
  backdrop: { flex: 1, backgroundColor: "rgba(0,0,0,0.75)", justifyContent: "center", padding: 20 },
  dialog: { backgroundColor: colors.surface, borderRadius: radius.lg, padding: 20, gap: 12, maxHeight: "90%" },
  title: { color: colors.text, fontSize: 20, fontWeight: "700" },
  muted: { color: colors.muted, fontSize: 13, lineHeight: 19 },
  input: {
    backgroundColor: colors.surface2,
    color: colors.text,
    borderRadius: radius.sm,
    paddingHorizontal: 14,
    paddingVertical: 12,
    fontSize: 18,
    minHeight: 90,
    textAlignVertical: "top",
  },
  scroll: { flexGrow: 0 },
  result: { gap: 16 },
  sentence: { color: colors.text, fontSize: 30, lineHeight: 40, fontWeight: "700", textAlign: "center" },
  actions: { flexDirection: "row", gap: 10 },
});

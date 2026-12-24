// Chiều ngược lại của cuộc trò chuyện: người đối diện gõ (hoặc nói qua micro của bàn phím) → chữ lớn + ký hiệu đánh vần.
// Câu trả lời được lưu vào lịch sử để AI hiểu ngữ cảnh khi viết câu tiếp theo.
import { useState } from "react";
import { ScrollView, Text, TextInput, View } from "react-native";
import { addMessage } from "../db";
import { t } from "../lib/i18n";
import { radius, themed, useTheme } from "../theme";
import { FingerSpell } from "./FingerSpell";
import { Button, Dialog } from "./ui";

export function PartnerModal({ onClose }: { onClose: () => void }) {
  const styles = useStyles();
  const c = useTheme();
  const [draft, setDraft] = useState("");
  const [shown, setShown] = useState<string | null>(null);

  function show() {
    const clean = draft.trim();
    if (!clean) return;
    setShown(clean);
    addMessage("partner", clean, null).catch((err) => console.warn("Không lưu được câu trả lời:", err));
  }

  return (
    <Dialog title={t("partnerTitle")} onClose={onClose}>
      {shown === null ? (
        <>
          <Text style={styles.muted}>{t("partnerHint")}</Text>
          <TextInput
            value={draft}
            onChangeText={setDraft}
            placeholder={t("partnerPlaceholder")}
            placeholderTextColor={c.muted}
            accessibilityLabel={t("partnerTitle")}
            style={styles.input}
            maxLength={300}
            multiline
            autoFocus
          />
          <View style={styles.actions}>
            <Button kind="secondary" label={t("cancel")} onPress={onClose} style={{ flex: 1 }} />
            <Button label={t("partnerShow")} disabled={!draft.trim()} onPress={show} style={{ flex: 1.4 }} />
          </View>
        </>
      ) : (
        <>
          <ScrollView style={styles.scroll} contentContainerStyle={styles.result}>
            <Text style={styles.sentence}>{shown}</Text>
            <FingerSpell text={shown} />
          </ScrollView>
          <View style={styles.actions}>
            <Button
              kind="secondary"
              label={t("partnerAgain")}
              onPress={() => {
                setDraft("");
                setShown(null);
              }}
              style={{ flex: 1 }}
            />
            <Button label={t("done")} onPress={onClose} style={{ flex: 1 }} />
          </View>
        </>
      )}
    </Dialog>
  );
}

const useStyles = themed((c) => ({
  muted: { color: c.muted, fontSize: 15, lineHeight: 21 },
  input: {
    backgroundColor: c.fill,
    color: c.text,
    borderRadius: radius.md,
    paddingHorizontal: 16,
    paddingVertical: 14,
    fontSize: 18,
    minHeight: 96,
    textAlignVertical: "top",
  },
  scroll: { flexGrow: 0 },
  result: { gap: 16 },
  sentence: { color: c.text, fontSize: 30, lineHeight: 40, fontWeight: "700", textAlign: "center" },
  actions: { flexDirection: "row", gap: 10 },
}));

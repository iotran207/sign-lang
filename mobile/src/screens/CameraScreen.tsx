// Màn hình camera: đánh vần vài từ khoá bằng ký hiệu tay → bấm "AI nói giúp" → AI tự dùng hội thoại
// và ghi chú cũ để viết thành câu mượt → bấm đọc to. Hạ tay để tách từ, nên không cần nút dấu cách.
import { useCallback, useRef, useState } from "react";
import { ActivityIndicator, Pressable, StyleSheet, Text, View } from "react-native";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import { useAssistant } from "../ai/useAssistant";
import { ConsentModal } from "../components/ConsentModal";
import { Icon } from "../components/Icon";
import { Button, HoldChip, IconButton } from "../components/ui";
import { WordGapTracker, appendSign, endWord } from "../lib/hold";
import { t } from "../lib/i18n";
import { useModel } from "../state/models";
import { colors, radius } from "../theme";
import { HandCamera, type Facing } from "../vision/HandCamera";
import { useSignRecognizer } from "../vision/useSignRecognizer";

export function CameraScreen() {
  const insets = useSafeAreaInsets();
  const { classifier } = useModel();
  const [facing, setFacing] = useState<Facing>("user");
  const [text, setText] = useState("");
  const ai = useAssistant();
  const { phase } = ai;

  const { pred, progress, onFeatures } = useSignRecognizer(classifier, (display) => setText((prev) => appendSign(prev, display)));

  const gap = useRef(new WordGapTracker());
  const handleFeatures = useCallback(
    (features: Float64Array | null, info: { detectMs: number }) => {
      if (gap.current.update(features !== null, Date.now())) setText(endWord);
      onFeatures(features, info);
    },
    [onFeatures],
  );

  const backspace = () => setText((s) => [...s.trimEnd()].slice(0, -1).join(""));

  return (
    <View style={styles.root}>
      <HandCamera active facing={facing} onFeatures={handleFeatures} style={StyleSheet.absoluteFill} />

      <View style={[styles.topbar, { paddingTop: insets.top + 10 }]}>
        <View style={styles.brand}>
          <View style={styles.logo}>
            <Icon name="hand" size={20} color={colors.accentText} strokeWidth={2} />
          </View>
          <Text style={styles.brandText}>Signa</Text>
        </View>
        <IconButton
          icon="flip"
          label={t("flip")}
          onPress={() => setFacing((f) => (f === "user" ? "environment" : "user"))}
          color={colors.text}
          size={42}
          style={styles.round}
        />
      </View>

      <View style={[styles.chip, { top: insets.top + 66 }]}>
        <HoldChip text={pred ? pred.display : "–"} confidence={pred?.confidence} progress={progress} />
      </View>

      <View style={styles.bottomStack}>
        {ai.toast && (
          <View style={styles.toast}>
            <Icon name="brain" size={16} color={colors.accent} />
            <Text style={styles.toastText} numberOfLines={2}>
              {ai.toast}
            </Text>
          </View>
        )}

        {phase.kind !== "idle" && phase.kind !== "consent" ? (
          <View style={styles.card}>
            <Text style={styles.draftEcho} numberOfLines={1}>
              “{phase.draft}”
            </Text>

            {phase.kind === "loading" && (
              <View style={styles.loadingRow}>
                <ActivityIndicator color={colors.accent} />
                <Text style={styles.muted}>{t("smoothing")}</Text>
              </View>
            )}

            {phase.kind === "error" && <Text style={[styles.muted, { color: colors.danger }]}>{phase.message}</Text>}

            {phase.kind === "suggestion" && (
              <>
                <Text style={styles.sentence}>{phase.sentence}</Text>
                {phase.used.length > 0 && (
                  <View style={styles.memories}>
                    <Text style={styles.muted}>{t("usedMemories")}</Text>
                    {phase.used.map((m) => (
                      <Pressable
                        key={m.id}
                        style={styles.memoryChip}
                        onPress={() => ai.exclude(m.id)}
                        accessibilityRole="button"
                        accessibilityLabel={`${t("excludeMemory")}: ${m.text}`}
                      >
                        <Text style={styles.memoryText} numberOfLines={1}>
                          {m.text}
                        </Text>
                        <Icon name="close" size={14} color={colors.muted} />
                      </Pressable>
                    ))}
                  </View>
                )}
              </>
            )}

            <View style={styles.actions}>
              {phase.kind === "suggestion" && (
                <Button
                  label={t("speak")}
                  icon="speak"
                  style={{ flex: 1 }}
                  onPress={() => {
                    ai.speakAndSave(phase.sentence, phase.draft);
                    setText("");
                  }}
                />
              )}
              {phase.kind !== "loading" && <IconButton icon="retry" label={t("retry")} onPress={ai.retry} color={colors.text} size={46} style={styles.round} />}
              <IconButton icon="close" label={t("cancel")} onPress={ai.cancel} color={colors.text} size={46} style={styles.round} />
            </View>
          </View>
        ) : (
          <>
            <View style={[styles.card, styles.draftRow]}>
              <Text style={[styles.draft, !text.trim() && styles.placeholder]} numberOfLines={3}>
                {text.trim() ? text : t("draftHint")}
              </Text>
              {!!text && (
                <Pressable
                  onPress={backspace}
                  onLongPress={() => setText("")}
                  hitSlop={8}
                  accessibilityRole="button"
                  accessibilityLabel={t("backspace")}
                  accessibilityHint={t("clear")}
                  style={({ pressed }) => [styles.backspace, pressed && { opacity: 0.6 }]}
                >
                  <Icon name="back" color={colors.text} />
                </Pressable>
              )}
            </View>
            <Button label={t("smooth")} icon="sparkle" disabled={!text.trim()} onPress={() => ai.start(text)} style={styles.mainButton} />
          </>
        )}
      </View>

      <ConsentModal phase={phase} onToggle={ai.toggle} onNever={ai.neverUse} onConfirm={ai.confirm} onClose={ai.cancel} />
    </View>
  );
}

const styles = StyleSheet.create({
  root: { flex: 1, backgroundColor: colors.bg },
  topbar: {
    position: "absolute",
    top: 0,
    left: 0,
    right: 0,
    flexDirection: "row",
    alignItems: "center",
    paddingHorizontal: 16,
    paddingBottom: 12,
  },
  brand: { flexDirection: "row", alignItems: "center", gap: 8, marginRight: "auto" },
  logo: { width: 32, height: 32, borderRadius: 10, backgroundColor: colors.accent, alignItems: "center", justifyContent: "center" },
  brandText: { color: colors.text, fontSize: 18, fontWeight: "700" },
  round: { borderRadius: 23, backgroundColor: colors.glass, borderWidth: 1, borderColor: colors.line },
  chip: { position: "absolute", right: 16 },
  bottomStack: { position: "absolute", left: 12, right: 12, bottom: 16, gap: 10 },
  toast: { flexDirection: "row", alignItems: "center", gap: 8, padding: 10, borderRadius: radius.md, backgroundColor: colors.glassStrong },
  toastText: { color: colors.text, fontSize: 13, flex: 1 },
  card: {
    padding: 16,
    gap: 10,
    borderRadius: radius.lg,
    backgroundColor: colors.glassStrong,
    borderWidth: 1,
    borderColor: colors.line,
  },
  draftRow: { flexDirection: "row", alignItems: "center", minHeight: 64, paddingVertical: 12 },
  draft: { flex: 1, color: colors.text, fontSize: 20, fontWeight: "700", letterSpacing: 1.5 },
  placeholder: { color: colors.muted, fontSize: 15, fontWeight: "400", letterSpacing: 0 },
  backspace: { width: 44, height: 44, alignItems: "center", justifyContent: "center" },
  mainButton: { height: 56 },
  draftEcho: { color: colors.muted, fontSize: 13, letterSpacing: 1 },
  loadingRow: { flexDirection: "row", alignItems: "center", gap: 10, paddingVertical: 6 },
  sentence: { color: colors.text, fontSize: 22, fontWeight: "600", lineHeight: 30 },
  muted: { color: colors.muted, fontSize: 13 },
  memories: { flexDirection: "row", flexWrap: "wrap", alignItems: "center", gap: 6 },
  memoryChip: {
    flexDirection: "row",
    alignItems: "center",
    gap: 6,
    maxWidth: "100%",
    paddingLeft: 10,
    paddingRight: 8,
    paddingVertical: 5,
    borderRadius: radius.pill,
    backgroundColor: "rgba(255,214,10,0.12)",
    borderWidth: 1,
    borderColor: "rgba(255,214,10,0.35)",
  },
  memoryText: { color: colors.text, fontSize: 13, flexShrink: 1 },
  actions: { flexDirection: "row", alignItems: "center", gap: 10, marginTop: 4 },
});

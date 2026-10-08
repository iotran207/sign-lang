// Màn hình camera: đánh vần vài từ khoá bằng ký hiệu tay → bấm "Hoàn thiện câu" → AI tự dùng hội thoại
// và ghi chú cũ để viết thành câu mượt → bấm đọc to. Hạ tay để tách từ, nên không cần nút dấu cách.
import { useCallback, useRef, useState } from "react";
import { ActivityIndicator, Modal, Pressable, StyleSheet, Text, TextInput, View } from "react-native";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import { useAssistant } from "../ai/useAssistant";
import { ConsentModal } from "../components/ConsentModal";
import { Icon } from "../components/Icon";
import { Button, HoldChip, IconButton } from "../components/ui";
import { SwipeDetector, WordGapTracker, appendSign, endWord } from "../lib/hold";
import { t } from "../lib/i18n";
import { useModel } from "../state/models";
import { useSettings } from "../state/settings";
import { colors, radius } from "../theme";
import { HandCamera, type Facing, type FrameInfo } from "../vision/HandCamera";
import { useSignRecognizer } from "../vision/useSignRecognizer";

const dropLastChar = (s: string) => [...s.trimEnd()].slice(0, -1).join("");

export function CameraScreen() {
  const insets = useSafeAreaInsets();
  const { classifier } = useModel();
  const [facing, setFacing] = useState<Facing>("user");
  const [text, setText] = useState("");
  const ai = useAssistant();
  const { phase } = ai;

  const { pred, progress, onFeatures } = useSignRecognizer(classifier, (display) => setText((prev) => appendSign(prev, display)));

  const gap = useRef(new WordGapTracker());
  const swipe = useRef(new SwipeDetector());
  const [deletedFlash, setDeletedFlash] = useState(false);
  const flashTimer = useRef<ReturnType<typeof setTimeout> | undefined>(undefined);
  const handleFeatures = useCallback(
    (features: Float64Array | null, info: FrameInfo) => {
      const now = Date.now();
      // Vuốt tay sang trái = xoá một ký tự; tay ra khỏi khung ngay sau đó không tính là hạ tay để cách từ.
      const swiped = swipe.current.update(info.wrist, now);
      if (swiped) {
        if (__DEV__) console.log("Vuốt xoá:", swiped);
        setText(dropLastChar);
        gap.current.skipNext(now);
        setDeletedFlash(true);
        clearTimeout(flashTimer.current);
        flashTimer.current = setTimeout(() => setDeletedFlash(false), 800);
      }
      if (gap.current.update(features !== null, now)) setText(endWord);
      onFeatures(features, info);
    },
    [onFeatures],
  );

  const backspace = () => setText(dropLastChar);

  // Ngữ cảnh (đang ở đâu, nói với ai) — lưu trong Cài đặt, gửi kèm cho AI ở mỗi lần "Hoàn thiện câu".
  const { settings, update } = useSettings();

  // Vỗ tay 2 lần = bấm "Hoàn thiện câu" (chỉ khi đang soạn và đã có chữ). Dùng ref vì callback gọi từ luồng âm thanh.
  const latest = useRef({ text, phase, start: ai.start });
  latest.current = { text, phase, start: ai.start };
  const handleClap = useCallback(() => {
    const { text: draft, phase: p, start } = latest.current;
    if (__DEV__) console.log("Vỗ tay 2 lần, nháp:", JSON.stringify(draft));
    if (draft.trim() && (p.kind === "idle" || p.kind === "error")) start(draft);
  }, []);
  const [editingContext, setEditingContext] = useState(false);
  const [contextDraft, setContextDraft] = useState("");
  const openContext = () => {
    setContextDraft(settings.context);
    setEditingContext(true);
  };
  const saveContext = (value: string) => {
    update({ context: value.trim().replace(/\s+/g, " ") });
    setEditingContext(false);
  };

  return (
    <View style={styles.root}>
      <HandCamera
        active
        facing={facing}
        onFeatures={handleFeatures}
        onClap={settings.clapToComplete ? handleClap : undefined}
        style={StyleSheet.absoluteFill}
      />

      <View style={[styles.topbar, { paddingTop: insets.top + 10 }]}>
        <View style={styles.brand}>
          <View style={styles.logo}>
            <Icon name="hand" size={20} color={colors.accentText} strokeWidth={2} />
          </View>
          <Text style={styles.brandText}>HandSpeak</Text>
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

      <Pressable
        onPress={openContext}
        accessibilityRole="button"
        accessibilityLabel={t("context")}
        style={({ pressed }) => [styles.contextPill, { top: insets.top + 66 }, !!settings.context && styles.contextPillOn, pressed && { opacity: 0.7 }]}
      >
        <Icon name="pin" size={16} color={settings.context ? colors.accent : colors.text} />
        <Text style={styles.contextText} numberOfLines={1}>
          {settings.context || t("addContext")}
        </Text>
      </Pressable>

      <Modal visible={editingContext} transparent animationType="fade" onRequestClose={() => setEditingContext(false)}>
        <View style={styles.backdrop}>
          <View style={styles.dialog}>
            <Text style={styles.dialogTitle}>{t("context")}</Text>
            <Text style={styles.muted}>{t("contextHint")}</Text>
            <TextInput
              value={contextDraft}
              onChangeText={setContextDraft}
              placeholder={t("contextPlaceholder")}
              placeholderTextColor={colors.muted}
              style={styles.input}
              maxLength={120}
              autoFocus
            />
            <View style={styles.presets}>
              {t("contextPresets")
                .split("|")
                .map((p) => (
                  <Pressable key={p} onPress={() => setContextDraft(p)} style={[styles.preset, contextDraft === p && styles.presetOn]}>
                    <Text style={styles.presetText}>{p}</Text>
                  </Pressable>
                ))}
            </View>
            <View style={styles.actions}>
              <Button kind="secondary" label={t("contextClear")} onPress={() => saveContext("")} style={{ flex: 1 }} />
              <Button label={t("done")} icon="check" onPress={() => saveContext(contextDraft)} style={{ flex: 1 }} />
            </View>
          </View>
        </View>
      </Modal>

      <View style={styles.bottomStack}>
        {deletedFlash && (
          <View style={[styles.toast, styles.deletedToast]}>
            <Icon name="back" size={16} color={colors.accent} />
            <Text style={styles.toastText}>{t("swipeDeleted")}</Text>
          </View>
        )}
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
  deletedToast: { alignSelf: "center", paddingHorizontal: 14 },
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
  contextPill: {
    position: "absolute",
    left: 16,
    maxWidth: "55%",
    flexDirection: "row",
    alignItems: "center",
    gap: 6,
    paddingHorizontal: 12,
    paddingVertical: 8,
    borderRadius: radius.pill,
    backgroundColor: colors.glass,
    borderWidth: 1,
    borderColor: colors.line,
  },
  contextPillOn: { borderColor: "rgba(255,214,10,0.5)", backgroundColor: "rgba(255,214,10,0.14)" },
  contextText: { color: colors.text, fontSize: 13, fontWeight: "600", flexShrink: 1 },
  backdrop: { flex: 1, backgroundColor: "rgba(0,0,0,0.65)", justifyContent: "center", padding: 20 },
  dialog: { backgroundColor: colors.surface, borderRadius: radius.lg, padding: 20, gap: 12 },
  dialogTitle: { color: colors.text, fontSize: 20, fontWeight: "700" },
  input: { backgroundColor: colors.surface2, color: colors.text, borderRadius: radius.sm, paddingHorizontal: 14, paddingVertical: 12, fontSize: 16 },
  presets: { flexDirection: "row", flexWrap: "wrap", gap: 8 },
  preset: { paddingHorizontal: 12, paddingVertical: 7, borderRadius: radius.pill, backgroundColor: colors.surface2, borderWidth: 1, borderColor: colors.line },
  presetOn: { borderColor: colors.accent },
  presetText: { color: colors.text, fontSize: 13 },
});

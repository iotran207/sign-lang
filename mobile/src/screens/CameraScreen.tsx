// Màn hình camera: đánh vần vài từ khoá bằng ký hiệu tay → bấm "Hoàn thiện câu" → AI tự dùng hội thoại
// và ghi chú cũ để viết thành câu mượt → bấm đọc to. Hạ tay để tách từ, nên không cần nút dấu cách.
import { useCallback, useRef, useState } from "react";
import { ActivityIndicator, Modal, Pressable, StyleSheet, Text, TextInput, View } from "react-native";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import { useAssistant } from "../ai/useAssistant";
import { ConsentModal } from "../components/ConsentModal";
import { Icon } from "../components/Icon";
import { Button, HoldChip, IconButton, Segmented } from "../components/ui";
import { WordGapTracker, appendSign, endWord } from "../lib/hold";
import { suggest, type Suggestions } from "../lib/motion";
import { t } from "../lib/i18n";
import { useModel } from "../state/models";
import { motionEncoder, useMotionVocabulary } from "../state/motions";
import { useSettings } from "../state/settings";
import { colors, radius } from "../theme";
import { HandCamera, type Facing, type FrameInfo } from "../vision/HandCamera";
import { useMotionClips } from "../vision/useMotionClips";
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
  const handleFeatures = useCallback(
    (features: Float64Array | null, info: FrameInfo) => {
      const now = Date.now();
      if (gap.current.update(features !== null, now)) setText(endWord);
      onFeatures(features, info);
    },
    [onFeatures],
  );

  // Chế độ động tác: giơ tay ra dấu rồi hạ tay → từ VSL có sẵn hoặc ký hiệu đã dạy trong Studio.
  // Chắc thì tự điền, chưa chắc thì chờ chọn; các gợi ý luôn hiện để chạm vào sửa.
  const [mode, setMode] = useState<"letters" | "motion">("letters");
  const isMotion = mode === "motion";
  const vocabulary = useMotionVocabulary(isMotion);
  const [guess, setGuess] = useState<(Suggestions & { before: string; chosen: string | null }) | null>(null);
  const motion = useMotionClips((features) => {
    // Bỏ qua khi AI đang viết/hiện câu: lúc đó tay giơ lên thường là để bấm nút.
    if (!vocabulary || (phase.kind !== "idle" && phase.kind !== "error")) return;
    const found = suggest(motionEncoder, vocabulary.matcher, vocabulary.display, features);
    if (!found) return;
    const chosen = found.autoFill ? found.options[0] : null;
    setGuess({ ...found, before: text, chosen });
    if (chosen) setText(appendSign(text, chosen));
  });
  // Chạm một gợi ý: thay từ vừa điền, hoặc thêm vào nếu câu nháp đã bị sửa sau đó.
  const pick = (word: string) => {
    if (!guess || word === guess.chosen) return;
    const untouched = text === (guess.chosen ? appendSign(guess.before, guess.chosen) : guess.before);
    const before = untouched ? guess.before : text;
    setText(appendSign(before, word));
    setGuess({ ...guess, before, chosen: word });
  };
  const changeMode = (next: "letters" | "motion") => {
    setMode(next);
    setGuess(null);
    motion.reset();
  };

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
        onFeatures={isMotion ? undefined : handleFeatures}
        onBodyFrame={isMotion ? motion.onBodyFrame : undefined}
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
        {isMotion ? (
          <HoldChip
            text={guess ? (guess.chosen ?? "?") : "–"}
            progress={motion.status === "recording" ? 0.5 : guess?.chosen ? 1 : 0}
          />
        ) : (
          <HoldChip text={pred ? pred.display : "–"} confidence={pred?.confidence} progress={progress} />
        )}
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
                    setGuess(null);
                  }}
                />
              )}
              {phase.kind !== "loading" && <IconButton icon="retry" label={t("retry")} onPress={ai.retry} color={colors.text} size={46} style={styles.round} />}
              <IconButton icon="close" label={t("cancel")} onPress={ai.cancel} color={colors.text} size={46} style={styles.round} />
            </View>
          </View>
        ) : (
          <>
            <Segmented
              value={mode}
              onChange={changeMode}
              options={[
                { value: "letters", label: t("modeLetters") },
                { value: "motion", label: t("modeMotion") },
              ]}
            />
            {isMotion && guess && (
              <View style={styles.guesses}>
                <Text style={styles.guessLabel}>{t(guess.chosen ? "motionFix" : "motionAsk")}</Text>
                {guess.options.map((word) => (
                  <Pressable
                    key={word}
                    onPress={() => pick(word)}
                    accessibilityRole="button"
                    accessibilityState={{ selected: word === guess.chosen }}
                    style={({ pressed }) => [styles.guess, word === guess.chosen && styles.guessOn, pressed && { opacity: 0.7 }]}
                  >
                    <Text style={[styles.guessText, word === guess.chosen && { color: colors.accentText }]}>{word}</Text>
                  </Pressable>
                ))}
              </View>
            )}
            <View style={[styles.card, styles.draftRow]}>
              <Text style={[styles.draft, !text.trim() && styles.placeholder]} numberOfLines={3}>
                {text.trim() ? text : t(isMotion ? "motionDraftHint" : "draftHint")}
              </Text>
              {!!text && (
                <Pressable
                  onPress={backspace}
                  onLongPress={() => {
                    setText("");
                    setGuess(null);
                  }}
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
  guesses: { flexDirection: "row", flexWrap: "wrap", alignItems: "center", gap: 8 },
  guessLabel: { color: colors.text, fontSize: 13, fontWeight: "600" },
  guess: {
    minHeight: 44,
    justifyContent: "center",
    paddingHorizontal: 16,
    borderRadius: radius.pill,
    backgroundColor: colors.glassStrong,
    borderWidth: 1,
    borderColor: colors.line,
  },
  guessOn: { backgroundColor: colors.accent, borderColor: colors.accent },
  guessText: { color: colors.text, fontSize: 16, fontWeight: "600" },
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

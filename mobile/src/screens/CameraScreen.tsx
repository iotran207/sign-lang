// Màn chính: đánh vần vài từ khoá bằng ký hiệu tay → AI viết thành câu mượt → linh vật đọc to. Hạ tay để tách từ,
// nên không cần nút dấu cách. Chạm linh vật thì bảng kính bên dưới đổi thành khung chat với trợ lý.
import { useCallback, useEffect, useRef, useState } from "react";
import { ActivityIndicator, Keyboard, KeyboardAvoidingView, Pressable, StyleSheet, Text, TextInput, View } from "react-native";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import { MAX_CONTEXT, type ChatBubble } from "../ai/settingsChat";
import { useAssistant } from "../ai/useAssistant";
import { ChatPanel } from "../components/ChatPanel";
import { ConsentModal } from "../components/ConsentModal";
import { Glass, GlassButton } from "../components/Glass";
import { Icon } from "../components/Icon";
import { Mascot, type Mood } from "../components/Mascot";
import { PartnerModal } from "../components/PartnerModal";
import { useBottomSpace } from "../components/TabBar";
import { Button, Dialog, HoldChip, IconButton } from "../components/ui";
import { WordGapTracker, appendSign, endWord } from "../lib/hold";
import { t } from "../lib/i18n";
import { useModel } from "../state/models";
import { useSettings } from "../state/settings";
import { ForceScheme, radius, themed, useTheme } from "../theme";
import { HandCamera, type Facing, type FrameInfo } from "../vision/HandCamera";
import { useSignRecognizer } from "../vision/useSignRecognizer";

// Phiên dịch tự động: hạ tay chừng này là hết câu; sau đó hiện câu một nhịp để kịp bấm huỷ rồi mới nói.
const SENTENCE_GAP_MS = 2_500;
const SPEAK_DELAY_MS = 1_200;

const dropLastChar = (s: string) => [...s.trimEnd()].slice(0, -1).join("");

function useKeyboardShown() {
  const [shown, setShown] = useState(false);
  useEffect(() => {
    const subs = [Keyboard.addListener("keyboardDidShow", () => setShown(true)), Keyboard.addListener("keyboardDidHide", () => setShown(false))];
    return () => subs.forEach((s) => s.remove());
  }, []);
  return shown;
}

export function CameraScreen() {
  const insets = useSafeAreaInsets();
  const styles = useStyles();
  const c = useTheme();
  const { classifier } = useModel();
  const [facing, setFacing] = useState<Facing>("user");
  const [text, setText] = useState("");
  const [partnerOpen, setPartnerOpen] = useState(false);
  const [chatting, setChatting] = useState(false);
  const [bubbles, setBubbles] = useState<ChatBubble[]>([]);
  const [chatMood, setChatMood] = useState<Mood>("idle");
  // Đang chat hoặc chờ người đối diện trả lời: camera vẫn chạy (khỏi mở lại) nhưng bỏ qua ký hiệu và nhả micro cho bàn phím.
  const paused = chatting || partnerOpen;
  const ai = useAssistant();
  const { phase } = ai;

  const { pred, progress, onFeatures } = useSignRecognizer(classifier, (display) => setText((prev) => appendSign(prev, display)));

  const gap = useRef(new WordGapTracker());
  const sentenceGap = useRef(new WordGapTracker(SENTENCE_GAP_MS));
  const [sentenceEnded, setSentenceEnded] = useState(false);
  const handleFeatures = useCallback(
    (features: Float64Array | null, info: FrameInfo) => {
      if (paused) return onFeatures(null, info);
      const now = Date.now();
      if (gap.current.update(features !== null, now)) setText(endWord);
      if (sentenceGap.current.update(features !== null, now)) setSentenceEnded(true);
      else if (features) setSentenceEnded(false);
      onFeatures(features, info);
    },
    [onFeatures, paused],
  );

  // Ngữ cảnh (đang ở đâu, nói với ai) — lưu trong cài đặt, gửi kèm cho AI ở mỗi lần "Hoàn thiện câu".
  const { settings, update } = useSettings();

  // Phiên dịch: hết câu thì tự viết câu (đang bận thì chờ xong câu trước), có câu thì tự nói.
  const { start, speakAndSave } = ai;
  useEffect(() => {
    if (!settings.interpreter || paused || !sentenceEnded || !text.trim() || (phase.kind !== "idle" && phase.kind !== "error")) return;
    setSentenceEnded(false);
    setText(""); // xoá ngay để ký hiệu tiếp theo vào câu mới
    start(text);
  }, [settings.interpreter, paused, sentenceEnded, text, phase.kind, start]);
  useEffect(() => {
    if (!settings.interpreter || phase.kind !== "suggestion") return;
    const timer = setTimeout(() => speakAndSave(phase.sentence, phase.draft), SPEAK_DELAY_MS);
    return () => clearTimeout(timer);
  }, [settings.interpreter, phase, speakAndSave]);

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

  const mood: Mood = ai.speaking
    ? "speaking"
    : chatting
      ? chatMood
      : phase.kind === "loading"
        ? "thinking"
        : phase.kind === "suggestion"
          ? "happy"
          : pred
            ? "listening"
            : "idle";

  const toggleChat = () => {
    ai.cancel(); // không để câu viết dở tự đọc lên trong lúc chat
    setChatMood("idle");
    setChatting((v) => !v);
  };

  const keyboard = useKeyboardShown();
  const bottomSpace = useBottomSpace();

  return (
    <View style={styles.root}>
      <HandCamera
        active
        facing={facing}
        onFeatures={handleFeatures}
        onClap={settings.clapToComplete && !paused ? handleClap : undefined}
        style={StyleSheet.absoluteFill}
      />

      <ForceScheme value="dark">
        <View style={[styles.topbar, { top: insets.top + 8 }]} pointerEvents="box-none">
          <GlassButton label={t("context")} onPress={openContext} style={{ flexShrink: 1 }}>
            <Icon name="pin" size={17} />
            <TopText>{settings.context || t("context")}</TopText>
          </GlassButton>
          <GlassButton label={t("chipInterpreter")} on={settings.interpreter} onPress={() => update({ interpreter: !settings.interpreter })}>
            <Icon name="speak" size={17} />
            <TopText>{t("interpreterShort")}</TopText>
          </GlassButton>
          <View style={{ flex: 1 }} pointerEvents="none" />
          <GlassButton label={t("flip")} onPress={() => setFacing((f) => (f === "user" ? "environment" : "user"))}>
            <Icon name="flip" size={20} />
          </GlassButton>
        </View>
      </ForceScheme>

      <KeyboardAvoidingView behavior="padding" style={[StyleSheet.absoluteFill, styles.bottom, { paddingTop: insets.top + 60 }]} pointerEvents="box-none">
        <View style={styles.perch} pointerEvents="box-none">
          <Pressable onPress={toggleChat} accessibilityRole="button" accessibilityLabel={t("tabAssistant")}>
            <Mascot size={keyboard ? 84 : 148} mood={mood} fps={30} />
          </Pressable>
          <ForceScheme value="dark">
            {!chatting && (
              <View style={styles.perchSide} pointerEvents="box-none">
                {pred ? (
                  <HoldChip text={pred.display} confidence={pred.confidence} progress={progress} />
                ) : (
                  <GlassButton label={t("askMascot")} onPress={toggleChat}>
                    <TopText>{t("askMascot")}</TopText>
                  </GlassButton>
                )}
              </View>
            )}
          </ForceScheme>
        </View>

        <Glass style={[styles.panel, { marginBottom: keyboard ? 8 : bottomSpace }]}>
          {ai.toast && !chatting && (
            <View style={styles.toast}>
              <Icon name="brain" size={16} color={c.accent} />
              <Text style={styles.toastText} numberOfLines={2}>
                {ai.toast}
              </Text>
            </View>
          )}

          {chatting ? (
            <ChatPanel bubbles={bubbles} setBubbles={setBubbles} onMood={setChatMood} onClose={toggleChat} />
          ) : phase.kind === "idle" || phase.kind === "consent" ? (
            <>
              <View style={styles.draftRow}>
                <Text style={[styles.draft, !text.trim() && styles.placeholder]} numberOfLines={3}>
                  {text.trim() ? text : t(settings.interpreter ? "interpreterHint" : "draftHint")}
                </Text>
                {!!text && (
                  <Pressable
                    onPress={() => setText(dropLastChar)}
                    onLongPress={() => setText("")}
                    accessibilityRole="button"
                    accessibilityLabel={t("backspace")}
                    accessibilityHint={t("clear")}
                    style={({ pressed }) => [styles.backspace, pressed && { opacity: 0.6 }]}
                  >
                    <Icon name="back" />
                  </Pressable>
                )}
              </View>
              <View style={styles.actions}>
                <Button kind="secondary" label={t("partnerReply")} icon="chat" onPress={() => setPartnerOpen(true)} style={settings.interpreter && { flex: 1 }} />
                {!settings.interpreter && <Button label={t("smooth")} disabled={!text.trim()} onPress={() => ai.start(text)} style={{ flex: 1 }} />}
              </View>
            </>
          ) : (
            <>
              <Text style={styles.draftEcho} numberOfLines={1}>
                “{phase.draft}”
              </Text>
              {phase.kind === "loading" && (
                <View style={styles.loadingRow}>
                  <ActivityIndicator color={c.accent} />
                  <Text style={styles.muted}>{t("smoothing")}</Text>
                </View>
              )}
              {phase.kind === "error" && <Text style={[styles.muted, { color: c.danger }]}>{phase.message}</Text>}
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
                          <Icon name="close" size={14} color={c.muted} />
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
                      if (!settings.interpreter) setText("");
                    }}
                  />
                )}
                {phase.kind === "error" && <Button label={t("retry")} icon="retry" onPress={ai.retry} style={{ flex: 1 }} />}
                {phase.kind === "suggestion" && <IconButton icon="retry" label={t("retry")} onPress={ai.retry} size={50} />}
                <IconButton icon="close" label={t("cancel")} onPress={ai.cancel} size={50} />
              </View>
            </>
          )}
        </Glass>
      </KeyboardAvoidingView>

      <Dialog visible={editingContext} title={t("context")} onClose={() => setEditingContext(false)}>
        <Text style={styles.muted}>{t("contextHint")}</Text>
        <TextInput
          value={contextDraft}
          onChangeText={setContextDraft}
          placeholder={t("contextPlaceholder")}
          placeholderTextColor={c.muted}
          accessibilityLabel={t("context")}
          style={styles.input}
          maxLength={MAX_CONTEXT}
          autoFocus
        />
        <View style={styles.presets}>
          {t("contextPresets")
            .split("|")
            .map((p) => (
              <Pressable
                key={p}
                onPress={() => setContextDraft(p)}
                accessibilityRole="button"
                accessibilityState={{ selected: contextDraft === p }}
                style={[styles.preset, contextDraft === p && { backgroundColor: c.accent }]}
              >
                <Text style={[styles.presetText, contextDraft === p && { color: c.accentText }]}>{p}</Text>
              </Pressable>
            ))}
        </View>
        <View style={styles.actions}>
          <Button kind="secondary" label={t("contextClear")} onPress={() => saveContext("")} style={{ flex: 1 }} />
          <Button label={t("done")} onPress={() => saveContext(contextDraft)} style={{ flex: 1 }} />
        </View>
      </Dialog>

      {partnerOpen && <PartnerModal onClose={() => setPartnerOpen(false)} />}
      <ConsentModal phase={phase} onToggle={ai.toggle} onNever={ai.neverUse} onConfirm={ai.confirm} onClose={ai.cancel} />
    </View>
  );
}

function TopText({ children }: { children: string }) {
  const c = useTheme();
  return (
    <Text style={{ color: c.text, fontSize: 15, fontWeight: "600", flexShrink: 1 }} numberOfLines={1}>
      {children}
    </Text>
  );
}

const useStyles = themed((c) => ({
  root: { flex: 1, backgroundColor: "#000" },
  topbar: { position: "absolute", left: 14, right: 14, flexDirection: "row", gap: 8, zIndex: 1 },
  bottom: { justifyContent: "flex-end", paddingHorizontal: 12 },
  // Linh vật ngồi lên mép bảng kính
  perch: { flexDirection: "row", alignItems: "flex-end", justifyContent: "space-between", paddingHorizontal: 6, marginBottom: -14, zIndex: 1 },
  perchSide: { paddingBottom: 26 },
  panel: { flexShrink: 1, borderRadius: radius.lg, padding: 16, gap: 12 },
  toast: { flexDirection: "row", alignItems: "center", gap: 8 },
  toastText: { color: c.text, fontSize: 14, flex: 1 },
  draftRow: { flexDirection: "row", alignItems: "center", minHeight: 48 },
  draft: { flex: 1, color: c.text, fontSize: 24, fontWeight: "700", letterSpacing: 1.5 },
  placeholder: { color: c.muted, fontSize: 17, lineHeight: 24, fontWeight: "400", letterSpacing: 0 },
  backspace: { width: 48, height: 48, alignItems: "center", justifyContent: "center" },
  draftEcho: { color: c.muted, fontSize: 14, letterSpacing: 1 },
  loadingRow: { flexDirection: "row", alignItems: "center", gap: 10, paddingVertical: 6 },
  sentence: { color: c.text, fontSize: 24, fontWeight: "700", lineHeight: 32 },
  muted: { color: c.muted, fontSize: 15, lineHeight: 21 },
  memories: { flexDirection: "row", flexWrap: "wrap", alignItems: "center", gap: 6 },
  memoryChip: { flexDirection: "row", alignItems: "center", gap: 6, maxWidth: "100%", paddingHorizontal: 12, paddingVertical: 7, borderRadius: radius.pill, backgroundColor: c.fill },
  memoryText: { color: c.text, fontSize: 14, flexShrink: 1 },
  actions: { flexDirection: "row", alignItems: "center", gap: 10 },
  input: { backgroundColor: c.fill, color: c.text, borderRadius: radius.md, paddingHorizontal: 16, paddingVertical: 14, fontSize: 17 },
  presets: { flexDirection: "row", flexWrap: "wrap", gap: 8 },
  preset: { paddingHorizontal: 14, paddingVertical: 9, borderRadius: radius.pill, backgroundColor: c.fill },
  presetText: { color: c.text, fontSize: 14, fontWeight: "500" },
}));

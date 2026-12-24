// Màn chính: linh vật đứng trước biển và nói thay người dùng. Cảnh và mặt kính của các nút do Scene vẽ; ở đây chỉ đặt
// chữ, biểu tượng và vùng chạm đúng lên các mặt kính đó. Đánh vần vài từ khoá bằng ký hiệu tay →
// AI viết thành câu mượt → linh vật đọc to. Mọi nội dung hiện ở một chỗ duy nhất: dòng chữ lớn trên mảng tường nắng.
import { useCallback, useEffect, useRef, useState, type ReactNode } from "react";
import { Animated, Keyboard, Pressable, StyleSheet, Text, TextInput, View, useWindowDimensions, type GestureResponderEvent } from "react-native";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import { useAssistant } from "../ai/useAssistant";
import { useChat } from "../ai/useChat";
import { ConsentModal } from "../components/ConsentModal";
import { GlassButton } from "../components/Glass";
import { Icon, type IconName } from "../components/Icon";
import { PartnerModal } from "../components/PartnerModal";
import { SettingsSheet } from "../components/SettingsSheet";
import { LINE, fitText } from "../lib/fitText";
import { WordGapTracker, appendSign, endWord } from "../lib/hold";
import { t } from "../lib/i18n";
import { PHOTO_HEIGHT, PHOTO_WIDTH } from "../scene/photo";
import { Scene, type Mood, type Pane, type Rect, type SceneHandle } from "../scene/Scene";
import { useModel } from "../state/models";
import { useSettings } from "../state/settings";
import { ForceScheme, themed, useScheme, useTheme } from "../theme";
import { HandCamera, type Facing, type FrameInfo } from "../vision/HandCamera";
import { useSignRecognizer } from "../vision/useSignRecognizer";

// Phần ảnh nền luôn được giữ lại khi cắt theo màn hình, 0 = mép trái, 1 = mép phải
const FOCUS = 0.35;

// Màu kính [đỏ, lục, lam, độ đậm]: kính sáng cho nút phụ, kính sẫm cho nút chính, kính trong cho khung camera.
const GLASS = {
  light: { soft: [0.97, 1, 0.99, 0.34], card: [0.97, 1, 0.99, 0.48], main: [0.02, 0.13, 0.16, 0.66], clear: [1, 1, 1, 0.05] },
  dark: { soft: [0.05, 0.16, 0.19, 0.3], card: [0.02, 0.09, 0.12, 0.5], main: [0.93, 0.98, 0.98, 0.8], clear: [1, 1, 1, 0.04] },
};
const ROUND = 60;
const GAP = 10;
const SIDE = 18;
const CARD_PAD = 18;

type Control = {
  id: string;
  label: string;
  onPress: () => void;
  icon?: IconName;
  text?: string;
  main?: boolean; // kính sẫm
  wide?: boolean; // giãn hết phần còn lại của hàng
  hint?: string;
  onLongPress?: () => void;
  on?: boolean; // là công tắc
  disabled?: boolean;
  input?: boolean;
};

// Phiên dịch tự động: hạ tay chừng này là hết câu; sau đó hiện câu một nhịp để kịp bấm huỷ rồi mới nói.
const SENTENCE_GAP_MS = 2_500;
const SPEAK_DELAY_MS = 1_200;

const dropLastChar = (s: string) => [...s.trimEnd()].slice(0, -1).join("");

function useKeyboardHeight() {
  const [height, setHeight] = useState(0);
  useEffect(() => {
    const subs = [
      Keyboard.addListener("keyboardDidShow", (e) => setHeight(e.endCoordinates.height)),
      Keyboard.addListener("keyboardDidHide", () => setHeight(0)),
    ];
    return () => subs.forEach((s) => s.remove());
  }, []);
  return height;
}

export function CameraScreen({ onOpenStudio }: { onOpenStudio: () => void }) {
  const insets = useSafeAreaInsets();
  const styles = useStyles();
  const c = useTheme();
  const { classifier } = useModel();
  const [facing, setFacing] = useState<Facing>("user");
  const [text, setText] = useState("");
  const [partnerOpen, setPartnerOpen] = useState(false);
  const [chatting, setChatting] = useState(false);
  const [message, setMessage] = useState("");
  const [settingsOpen, setSettingsOpen] = useState(false);
  const [spoken, setSpoken] = useState("");
  const chat = useChat();
  // Đang chat hoặc chờ người đối diện trả lời: camera vẫn chạy (khỏi mở lại) nhưng bỏ qua ký hiệu và nhả micro cho bàn phím.
  const paused = chatting || partnerOpen || settingsOpen;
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

  const { settings, update } = useSettings();

  // Phiên dịch: hết câu thì tự viết câu (đang bận thì chờ xong câu trước), có câu thì tự nói.
  const { start } = ai;
  const say = useCallback(
    (sentence: string, draft: string) => {
      setSpoken(sentence); // giữ câu trên tường trong lúc linh vật đang nói
      ai.speakAndSave(sentence, draft);
    },
    [ai.speakAndSave],
  );
  useEffect(() => {
    if (!settings.interpreter || paused || !sentenceEnded || !text.trim() || (phase.kind !== "idle" && phase.kind !== "error")) return;
    setSentenceEnded(false);
    setText(""); // xoá ngay để ký hiệu tiếp theo vào câu mới
    start(text);
  }, [settings.interpreter, paused, sentenceEnded, text, phase.kind, start]);
  useEffect(() => {
    if (!settings.interpreter || phase.kind !== "suggestion") return;
    const timer = setTimeout(() => say(phase.sentence, phase.draft), SPEAK_DELAY_MS);
    return () => clearTimeout(timer);
  }, [settings.interpreter, phase, say]);

  // Vỗ tay 2 lần = bấm "Hoàn thiện câu" (chỉ khi đang soạn và đã có chữ). Dùng ref vì callback gọi từ luồng âm thanh.
  const latest = useRef({ text, phase, start: ai.start });
  latest.current = { text, phase, start: ai.start };
  const handleClap = useCallback(() => {
    const { text: draft, phase: p, start } = latest.current;
    if (__DEV__) console.log("Vỗ tay 2 lần, nháp:", JSON.stringify(draft));
    if (draft.trim() && (p.kind === "idle" || p.kind === "error")) start(draft);
  }, []);
  const mood: Mood = ai.speaking
    ? "speaking"
    : chatting
      ? chat.mood
      : phase.kind === "loading"
        ? "thinking"
        : phase.kind === "suggestion"
          ? "happy"
          : pred
            ? "listening"
            : "idle";

  const toggleChat = () => {
    ai.cancel(); // không để câu viết dở tự đọc lên trong lúc nhắn tin
    setMessage("");
    setChatting((v) => !v);
  };
  // ---------- Dòng chữ lớn ----------
  const writing = phase.kind === "loading";
  const headline = chatting
    ? chat.busy
      ? t("mascotThinking")
      : (chat.reply ?? t("mascotHello"))
    : phase.kind === "suggestion"
      ? phase.sentence
      : phase.kind === "error"
        ? phase.message
        : writing
          ? phase.draft
          : ai.speaking
            ? spoken
            : text.trim() || t(settings.interpreter ? "interpreterHint" : "draftHint");
  const isHint = !chatting && !ai.speaking && phase.kind === "idle" && !text.trim();

  // ---------- Bố cục: camera trên, thẻ câu nói ở giữa, linh vật và hàng nút dưới ----------
  const { width, height } = useWindowDimensions();
  const keyboard = useKeyboardHeight();
  const scale = Math.max(width / PHOTO_WIDTH, height / PHOTO_HEIGHT);
  const lift = keyboard * 0.78; // bàn phím mở thì cả cảnh trượt lên
  const top = insets.top + 10;
  const rowTop = height - (keyboard ? keyboard + 10 : Math.max(insets.bottom, 14) + 10) - ROUND;
  const cameraBox: Rect = { x: SIDE, y: top, w: width - SIDE * 2, h: Math.round(height * 0.37) };
  // Linh vật đứng lệch phải, quay về phía câu chữ; chân nằm sau thanh kính nên được kính bẻ cong
  const mascot = keyboard ? Math.min(width * 0.5, height * 0.24) : Math.min(width * 0.74, height * 0.35);
  const petLeft = width * 0.7 - mascot / 2;
  const feet = rowTop + ROUND * (keyboard ? 0.1 : 0.42);
  const cardTop = chatting ? top + 62 : cameraBox.y + cameraBox.h + 20;
  const extras = (writing ? 30 : 0) + (phase.kind === "suggestion" ? phase.used.length * 44 : 0);
  const cardRoom = Math.max(70, (keyboard ? rowTop - mascot * 0.62 : Math.min(cardTop + height * 0.24, rowTop - 90)) - cardTop - CARD_PAD * 2 - extras);
  const fontSize = fitText(headline, width - (SIDE - 6 + CARD_PAD) * 2, cardRoom, Math.min(28, width / 13.4));
  const [cardHeight, setCardHeight] = useState(90); // đo từ chữ thật, để mặt kính co giãn theo

  // ---------- Hàng nút dưới ----------
  function sendMessage() {
    chat.send(message);
    setMessage("");
  }
  const close: Control = { id: "left", icon: "close", label: t("cancel"), onPress: ai.cancel };
  const row: Control[] = chatting
    ? [
        { id: "left", icon: "close", label: t("closeChat"), onPress: toggleChat },
        { id: "main", label: t("mascotPlaceholder"), wide: true, input: true, onPress: () => {} },
        { id: "right", icon: "send", label: t("send"), main: true, onPress: sendMessage, disabled: !message.trim() || chat.busy },
      ]
    : writing
      ? [{ id: "main", text: t("cancel"), label: t("cancel"), wide: true, onPress: ai.cancel }]
      : phase.kind === "error"
        ? [close, { id: "main", icon: "retry", text: t("retry"), label: t("retry"), wide: true, main: true, onPress: ai.retry }]
        : phase.kind === "suggestion"
          ? [
              close,
              {
                id: "main",
                icon: "speak",
                text: t("speak"),
                label: t("speak"),
                wide: true,
                main: true,
                onPress: () => {
                  say(phase.sentence, phase.draft);
                  if (!settings.interpreter) setText("");
                },
              },
              { id: "right", icon: "retry", label: t("retry"), onPress: ai.retry },
            ]
          : [
              { id: "left", icon: "keyboard", label: t("askMascot"), onPress: toggleChat },
              text.trim() && !settings.interpreter
                ? { id: "main", text: t("smooth"), label: t("smooth"), wide: true, main: true, onPress: () => ai.start(text) }
                : {
                    id: "main",
                    text: t(settings.interpreter ? "interpreterOn" : "interpreterTurnOn"),
                    label: t("chipInterpreter"),
                    wide: true,
                    main: settings.interpreter,
                    on: settings.interpreter,
                    onPress: () => update({ interpreter: !settings.interpreter }),
                  },
              text.trim()
                ? { id: "right", icon: "back", label: t("backspace"), hint: t("clear"), onPress: () => setText(dropLastChar), onLongPress: () => setText("") }
                : { id: "right", icon: "chat", label: t("partnerReply"), onPress: () => setPartnerOpen(true) },
            ];
  const wide = width - SIDE * 2 - (row.length - 1) * (ROUND + GAP);
  const places: Record<string, Rect> = {};
  let x = SIDE;
  for (const b of row) {
    places[b.id] = { x, y: rowTop, w: b.wide ? wide : ROUND, h: ROUND };
    x += places[b.id].w + GAP;
  }
  if (chatting) places.settings = { x: SIDE, y: top, w: 50, h: 50 };
  const settingsButton: Control = { id: "settings", icon: "tune", label: t("settingsTitle"), onPress: () => setSettingsOpen(true) };

  // ---------- Mặt kính gửi cho Scene ----------
  const night = useScheme() === "dark";
  const tints = GLASS[night ? "dark" : "light"];
  const card: Rect = { x: SIDE - 6, y: cardTop, w: width - SIDE * 2 + 12, h: cardHeight };
  const glass: Pane[] = [
    ...(chatting ? [] : [{ id: "camera", x: cameraBox.x - 6, y: cameraBox.y - 6, w: cameraBox.w + 12, h: cameraBox.h + 12, r: 34, tint: tints.clear }]),
    { id: "card", ...card, r: 30, tint: tints.card },
    ...[...row, ...(chatting ? [settingsButton] : [])].map((b) => ({ id: b.id, ...places[b.id], r: 30, tint: b.main ? tints.main : tints.soft })),
  ];
  const scene = useRef<SceneHandle>(null);
  const [drawn, setDrawn] = useState(false); // Scene đã vẽ được kính; chưa thì nút tự tô nền đặc
  const press = (id: string, on: boolean) => (e: GestureResponderEvent) => scene.current?.press(id, on, e.nativeEvent.pageX, e.nativeEvent.pageY);

  const control = (b: Control) => {
    const box = places[b.id];
    const fg = b.main ? c.accentText : c.text;
    const plain = !drawn && { backgroundColor: b.main ? c.accent : c.button };
    const place = { position: "absolute" as const, left: box.x, top: box.y, width: box.w, height: box.h, borderRadius: box.h / 2 };
    if (b.input) {
      return (
        <TextInput
          key={b.id}
          value={message}
          onChangeText={setMessage}
          onSubmitEditing={sendMessage}
          placeholder={b.label}
          placeholderTextColor={c.muted}
          accessibilityLabel={b.label}
          returnKeyType="send"
          maxLength={300}
          autoFocus
          style={[place, styles.input, plain]}
        />
      );
    }
    return (
      <Pressable
        key={b.id}
        onPress={b.onPress}
        onLongPress={b.onLongPress}
        onPressIn={press(b.id, true)}
        onPressOut={press(b.id, false)}
        disabled={b.disabled}
        accessibilityRole={b.on === undefined ? "button" : "switch"}
        accessibilityState={{ disabled: !!b.disabled, ...(b.on === undefined ? null : { checked: b.on }) }}
        accessibilityLabel={b.label}
        accessibilityHint={b.hint}
        style={[place, styles.control, plain]}
      >
        <Appear key={`${b.icon}${b.text}`} style={[styles.face, b.disabled && { opacity: 0.5 }]}>
          {b.on && <View style={styles.live} />}
          {b.icon && <Icon name={b.icon} size={box.h * 0.42} color={fg} />}
          {b.text && (
            <Text style={[styles.mainText, { color: fg }]} numberOfLines={1} adjustsFontSizeToFit>
              {b.text}
            </Text>
          )}
        </Appear>
      </Pressable>
    );
  };

  return (
    <View style={styles.root}>
      <Scene
        ref={scene}
        onReady={setDrawn}
        view={{
          mood,
          photo: { x: (width - PHOTO_WIDTH * scale) * FOCUS, y: 0, w: PHOTO_WIDTH * scale, h: PHOTO_HEIGHT * scale },
          lift,
          night: night ? 1 : 0,
          pet: { x: petLeft, y: feet - mascot * 0.88, size: mascot, shown: true, turn: -0.32 },
          glass,
        }}
      />

      <Pressable
        onPress={toggleChat}
        accessibilityRole="button"
        accessibilityLabel={t("askMascot")}
        style={{ position: "absolute", left: petLeft + mascot * 0.1, top: feet - mascot * 0.86, width: mascot * 0.8, height: rowTop - feet + mascot * 0.86 }}
      />

      <View
        style={[styles.card, { top: card.y, left: card.x, width: card.w }, !drawn && { backgroundColor: c.surface }]}
        onLayout={(e) => setCardHeight(Math.round(e.nativeEvent.layout.height))}
        pointerEvents="box-none"
      >
        <Appear key={headline === text.trim() ? "letters" : headline} rise>
          <Text
            style={[styles.headline, { fontSize, lineHeight: fontSize * LINE }, (isHint || writing) && styles.quiet, headline === text.trim() && styles.letters]}
            accessibilityLiveRegion="polite"
          >
            {headline}
          </Text>
        </Appear>
        {writing && <Text style={styles.small}>{t("smoothing")}</Text>}
        {ai.toast && isHint && <Text style={styles.small}>{ai.toast}</Text>}
        {phase.kind === "suggestion" &&
          phase.used.map((m) => (
            <Pressable key={m.id} onPress={() => ai.exclude(m.id)} style={styles.used} accessibilityRole="button" accessibilityLabel={`${t("excludeMemory")}: ${m.text}`}>
              <Text style={[styles.small, { flexShrink: 1 }]} numberOfLines={1}>
                {t("usedMemories")} {m.text}
              </Text>
              <Icon name="close" size={14} />
            </Pressable>
          ))}
      </View>

      <View
        style={[
          styles.camera,
          { top: cameraBox.y, left: chatting ? width * 2 : cameraBox.x, width: cameraBox.w, height: cameraBox.h }, // nhắn tin: vẫn chạy ngoài màn hình
        ]}
      >
        <HandCamera
          active
          facing={facing}
          onFeatures={handleFeatures}
          onClap={settings.clapToComplete && !paused ? handleClap : undefined}
          style={StyleSheet.absoluteFill}
        />
        <ForceScheme value="dark">
          <View style={styles.cameraTop} pointerEvents="box-none">
            <GlassButton label={t("teachSigns")} onPress={onOpenStudio} style={styles.cameraButton}>
              <Icon name="sign" size={21} />
            </GlassButton>
            <GlassButton label={t("flip")} onPress={() => setFacing((f) => (f === "user" ? "environment" : "user"))} style={styles.cameraButton}>
              <Icon name="flip" size={21} />
            </GlassButton>
          </View>
        </ForceScheme>
        {pred && (
          <View style={styles.seen} pointerEvents="none">
            <Text style={styles.seenText} numberOfLines={2}>
              {pred.display}
            </Text>
            <View style={styles.track}>
              <View style={[styles.bar, { width: `${Math.round(progress * 100)}%` }]} />
            </View>
          </View>
        )}
      </View>

      {row.map(control)}
      {chatting && control(settingsButton)}

      {partnerOpen && <PartnerModal onClose={() => setPartnerOpen(false)} />}
      {settingsOpen && <SettingsSheet onClose={() => setSettingsOpen(false)} />}
      <ConsentModal phase={phase} onToggle={ai.toggle} onNever={ai.neverUse} onConfirm={ai.confirm} onClose={ai.cancel} />
    </View>
  );
}

// Nội dung mới hiện dần (đổi key để chạy lại), khớp nhịp với mặt kính đang chảy.
function Appear({ children, style, rise }: { children: ReactNode; style?: object | (object | false | undefined)[]; rise?: boolean }) {
  const value = useRef(new Animated.Value(0)).current;
  useEffect(() => {
    Animated.timing(value, { toValue: 1, duration: rise ? 320 : 220, useNativeDriver: true }).start();
  }, [rise, value]);
  const from = rise ? { translateY: value.interpolate({ inputRange: [0, 1], outputRange: [10, 0] }) } : { scale: value.interpolate({ inputRange: [0, 1], outputRange: [0.8, 1] }) };
  return <Animated.View style={[style, { opacity: value, transform: [from] }]}>{children}</Animated.View>;
}

const useStyles = themed((c) => ({
  root: { flex: 1, backgroundColor: c.bg, overflow: "hidden" },
  card: { position: "absolute", padding: CARD_PAD, borderRadius: 30 },
  headline: { color: c.text, fontSize: 28, fontWeight: "800" },
  quiet: { opacity: 0.8 },
  letters: { letterSpacing: 2 },
  small: { color: c.text, fontSize: 16, marginTop: 8 },
  used: { flexDirection: "row", alignItems: "center", gap: 8, minHeight: 44 },
  camera: { position: "absolute", borderRadius: 28, overflow: "hidden", backgroundColor: "#0b2a30" },
  cameraTop: { position: "absolute", top: 12, left: 12, right: 12, flexDirection: "row", justifyContent: "space-between" },
  cameraButton: { height: 48, width: 48, borderRadius: 24 },
  seen: { position: "absolute", left: 18, right: 18, bottom: 16 },
  seenText: { color: "#fff", fontSize: 46, fontWeight: "800", textShadowColor: "rgba(0,0,0,0.55)", textShadowRadius: 10, textShadowOffset: { width: 0, height: 1 } },
  track: { height: 5, borderRadius: 3, backgroundColor: "rgba(255,255,255,0.35)", overflow: "hidden" },
  bar: { height: 5, borderRadius: 3, backgroundColor: "#fff" },
  control: { overflow: "hidden" },
  face: { flex: 1, flexDirection: "row", alignItems: "center", justifyContent: "center", gap: 10, paddingHorizontal: 6 },
  mainText: { fontSize: 19, fontWeight: "800", flexShrink: 1 },
  live: { width: 10, height: 10, borderRadius: 5, backgroundColor: "#7fd694" },
  input: { paddingHorizontal: 22, color: c.text, fontSize: 17 },
}));

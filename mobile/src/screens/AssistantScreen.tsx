// Trợ lý: nhắn cho linh vật để đổi mọi cài đặt. Hàng gợi ý bấm nhanh đổi trực tiếp nên vẫn chạy khi mất mạng.
import { useRef, useState, type ComponentRef } from "react";
import { Alert, KeyboardAvoidingView, Pressable, ScrollView, StyleSheet, Text, TextInput, View } from "react-native";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import { askSettings, type ChatBubble, type SettingsAction } from "../ai/settingsChat";
import { assistantErrorText } from "../ai/useAssistant";
import { Mascot, type Mood } from "../components/Mascot";
import { IconButton, PickerModal } from "../components/ui";
import { clearMemories, clearMessages } from "../db";
import { STRINGS, UI_LANGUAGES, t } from "../lib/i18n";
import { clearSpeechCache, speak } from "../lib/speak";
import { TARGET_LANGUAGES, findLanguage } from "../lib/translate";
import { useSettings, type Settings } from "../state/settings";
import { colors, radius } from "../theme";

const TOGGLES = [
  ["interpreter", "chipInterpreter"],
  ["clapToComplete", "chipClap"],
  ["autoMemory", "chipMemory"],
  ["askMemory", "chipAsk"],
] as const;

// Dòng xác nhận do app tự viết từ thay đổi thật, không dựa vào lời AI.
function describe(changes: Partial<Settings>): string[] {
  const lines: string[] = [];
  if (changes.uiLang) lines.push(`${t("uiLanguage")}: ${STRINGS[changes.uiLang].name}`);
  if (changes.aiLang) lines.push(`${t("aiLanguage")}: ${findLanguage(changes.aiLang).name}`);
  if (changes.context !== undefined) lines.push(changes.context ? `${t("context")}: ${changes.context}` : t("contextClear"));
  for (const [key, label] of TOGGLES) if (changes[key] !== undefined) lines.push(`${t(label)}: ${t(changes[key] ? "on" : "off")}`);
  return lines.map((l) => `✓ ${l}`);
}

export function AssistantScreen() {
  const insets = useSafeAreaInsets();
  const { settings, update, apiKey } = useSettings();
  const [bubbles, setBubbles] = useState<ChatBubble[]>([]);
  const [draft, setDraft] = useState("");
  const [mood, setMood] = useState<Mood>("idle");
  const [picker, setPicker] = useState<"ui" | "ai" | null>(null);
  const list = useRef<ComponentRef<typeof ScrollView>>(null);
  const turn = useRef(0);
  const [busy, setBusy] = useState(false); // đang chờ AI; gợi ý bấm nhanh vẫn dùng được

  const say = (text: string) => setBubbles((prev) => [...prev, { from: "mascot", text }]);

  function apply(changes: Partial<Settings>, reply = "") {
    update(changes); // đổi ngôn ngữ trước để dòng xác nhận hiện đúng ngôn ngữ mới
    if (changes.uiLang) setTimeout(() => finish(changes, reply), 0);
    else finish(changes, reply);
  }

  function finish(changes: Partial<Settings>, reply: string) {
    const done = describe(changes);
    say([reply || (done.length ? t("mascotDone") : t("mascotUnsure")), ...done].join("\n"));
    setMood(done.length ? "happy" : "idle");
  }

  function confirmClear(action: SettingsAction) {
    Alert.alert(t(action === "clearHistory" ? "clearHistory" : "clearMemories"), t("confirmBody"), [
      { text: t("cancel"), style: "cancel" },
      {
        text: t("ok"),
        style: "destructive",
        onPress: async () => {
          if (action === "clearHistory") {
            await clearMessages();
            clearSpeechCache();
          } else {
            await clearMemories();
          }
          say(t("mascotCleared"));
          setMood("happy");
        },
      },
    ]);
  }

  async function send() {
    const text = draft.trim();
    if (!text || busy) return;
    setDraft("");
    setBubbles((prev) => [...prev, { from: "me", text }]);
    setMood("thinking");
    setBusy(true);
    try {
      const { reply, changes, action } = await askSettings({ apiKey }, settings, bubbles, text);
      apply(changes, reply || (action ? t(action) : ""));
      if (action) confirmClear(action);
    } catch (err) {
      console.warn("Trợ lý lỗi:", err);
      say(t("mascotOffline", { error: assistantErrorText(err) }));
      setMood("idle");
    } finally {
      setBusy(false);
    }
  }

  async function read(text: string) {
    const id = ++turn.current;
    setMood("speaking");
    await speak(text.replace(/✓ /g, ""), findLanguage(settings.uiLang));
    if (id === turn.current) setMood((m) => (m === "speaking" ? "idle" : m));
  }

  const chip = (key: string, label: string, onPress: () => void, checked?: boolean) => (
    <Pressable
      key={key}
      onPress={onPress}
      accessibilityRole={checked === undefined ? "button" : "switch"}
      accessibilityState={checked === undefined ? undefined : { checked }}
      style={({ pressed }) => [styles.chip, checked && styles.chipOn, pressed && { opacity: 0.6 }]}
    >
      <Text style={styles.chipText}>{label}</Text>
    </Pressable>
  );

  return (
    <KeyboardAvoidingView behavior="padding" style={[styles.root, { paddingTop: insets.top + 8 }]}>
      <View style={styles.stage}>
        <Mascot mood={(mood === "idle" || mood === "happy") && draft ? "listening" : mood} size={210} />
      </View>

      <ScrollView
        ref={list}
        style={styles.list}
        contentContainerStyle={styles.listContent}
        keyboardShouldPersistTaps="handled"
        onContentSizeChange={() => bubbles.length && list.current?.scrollToEnd({ animated: true })}
      >
        <Text style={styles.note}>{t("privacyNote")}</Text>
        <Text style={styles.note}>{t("mascotCredit")}</Text>
        {[{ from: "mascot", text: t("mascotHello") } as ChatBubble, ...bubbles].map((b, i) =>
          b.from === "me" ? (
            <View key={i} style={[styles.bubble, styles.mine]}>
              <Text style={[styles.bubbleText, { color: colors.accentText }]}>{b.text}</Text>
            </View>
          ) : (
            <Pressable key={i} onPress={() => read(b.text)} disabled={busy} accessibilityRole="button" accessibilityHint={t("tapToHear")} style={styles.bubble}>
              <Text style={styles.bubbleText}>{b.text}</Text>
            </Pressable>
          ),
        )}
        {busy && <Text style={styles.note}>{t("mascotThinking")}</Text>}
      </ScrollView>

      <ScrollView horizontal showsHorizontalScrollIndicator={false} style={styles.chips} contentContainerStyle={styles.chipsContent} keyboardShouldPersistTaps="handled">
        {chip("ai", `${t("aiLanguage")}: ${findLanguage(settings.aiLang).name}`, () => setPicker("ai"))}
        {TOGGLES.map(([key, label]) => chip(key, `${t(label)}: ${t(settings[key] ? "on" : "off")}`, () => apply({ [key]: !settings[key] }), settings[key]))}
        {chip("ui", `${t("uiLanguage")}: ${STRINGS[settings.uiLang].name}`, () => setPicker("ui"))}
        {chip("history", t("clearHistory"), () => confirmClear("clearHistory"))}
        {chip("memories", t("clearMemories"), () => confirmClear("clearMemories"))}
      </ScrollView>

      <View style={styles.inputRow}>
        <TextInput
          value={draft}
          onChangeText={setDraft}
          onSubmitEditing={send}
          placeholder={t("mascotPlaceholder")}
          placeholderTextColor={colors.muted}
          accessibilityLabel={t("mascotPlaceholder")}
          returnKeyType="send"
          maxLength={300}
          style={styles.input}
        />
        <IconButton icon="send" label={t("send")} onPress={send} disabled={!draft.trim() || busy} color={colors.accentText} size={46} style={styles.send} />
      </View>

      <PickerModal
        visible={picker === "ui"}
        title={t("uiLanguage")}
        options={UI_LANGUAGES.map((code) => ({ value: code, label: STRINGS[code].name }))}
        value={settings.uiLang}
        onSelect={(v) => apply({ uiLang: v })}
        onClose={() => setPicker(null)}
      />
      <PickerModal
        visible={picker === "ai"}
        title={t("aiLanguage")}
        options={TARGET_LANGUAGES.map((l) => ({ value: l.code, label: l.name }))}
        value={settings.aiLang}
        onSelect={(v) => apply({ aiLang: v })}
        onClose={() => setPicker(null)}
      />
    </KeyboardAvoidingView>
  );
}

const styles = StyleSheet.create({
  root: { flex: 1, backgroundColor: colors.bg },
  stage: { alignItems: "center", paddingVertical: 8 },
  list: { flex: 1 },
  listContent: { paddingHorizontal: 16, paddingBottom: 12, gap: 10 },
  note: { color: colors.muted, fontSize: 12, lineHeight: 18 },
  bubble: {
    alignSelf: "flex-start",
    maxWidth: "85%",
    paddingHorizontal: 14,
    paddingVertical: 10,
    borderRadius: radius.md,
    backgroundColor: colors.partner,
  },
  mine: { alignSelf: "flex-end", backgroundColor: colors.accent },
  bubbleText: { color: colors.text, fontSize: 16, lineHeight: 23 },
  chips: { flexGrow: 0 },
  chipsContent: { paddingHorizontal: 16, paddingVertical: 8, gap: 8 },
  chip: {
    minHeight: 40,
    justifyContent: "center",
    paddingHorizontal: 14,
    borderRadius: radius.pill,
    borderWidth: 1,
    borderColor: colors.line,
    backgroundColor: colors.surface2,
  },
  chipOn: { borderColor: colors.accent },
  chipText: { color: colors.text, fontSize: 14, fontWeight: "600" },
  inputRow: { flexDirection: "row", alignItems: "center", gap: 10, paddingHorizontal: 16, paddingBottom: 12 },
  input: { flex: 1, height: 46, backgroundColor: colors.surface2, color: colors.text, borderRadius: radius.pill, paddingHorizontal: 18, fontSize: 16 },
  send: { backgroundColor: colors.accent, borderRadius: 23 },
});

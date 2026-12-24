// Phần chat trong bảng kính: nhắn cho linh vật để đổi mọi cài đặt. Hàng gợi ý đổi trực tiếp nên vẫn chạy khi mất mạng.
import { useRef, useState, type ComponentRef, type Dispatch, type SetStateAction } from "react";
import { Alert, Modal, Pressable, ScrollView, Text, TextInput, View } from "react-native";
import { askSettings, type ChatBubble, type SettingsAction } from "../ai/settingsChat";
import { assistantErrorText } from "../ai/useAssistant";
import { clearMemories, clearMessages } from "../db";
import { STRINGS, UI_LANGUAGES, t } from "../lib/i18n";
import { clearSpeechCache, speak } from "../lib/speak";
import { TARGET_LANGUAGES, findLanguage } from "../lib/translate";
import { NotesScreen } from "../screens/NotesScreen";
import { useSettings, type Settings } from "../state/settings";
import { radius, themed, useTheme } from "../theme";
import type { Mood } from "./Mascot";
import { IconButton, PickerModal } from "./ui";

const TOGGLES = [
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
  for (const [key, label] of [["interpreter", "chipInterpreter"], ...TOGGLES] as const) {
    if (changes[key] !== undefined) lines.push(`${t(label)}: ${t(changes[key] ? "on" : "off")}`);
  }
  return lines.map((l) => `✓ ${l}`);
}

export function ChatPanel({
  bubbles,
  setBubbles,
  onMood,
  onClose,
}: {
  bubbles: ChatBubble[];
  setBubbles: Dispatch<SetStateAction<ChatBubble[]>>;
  onMood: Dispatch<SetStateAction<Mood>>;
  onClose: () => void;
}) {
  const styles = useStyles();
  const c = useTheme();
  const { settings, update, apiKey } = useSettings();
  const [draft, setDraft] = useState("");
  const [busy, setBusy] = useState(false); // đang chờ AI; gợi ý bấm nhanh vẫn dùng được
  const [picker, setPicker] = useState<"ui" | "ai" | null>(null);
  const [notes, setNotes] = useState(false);
  const list = useRef<ComponentRef<typeof ScrollView>>(null);
  const turn = useRef(0);

  const say = (text: string) => setBubbles((prev) => [...prev, { from: "mascot", text }]);

  function apply(changes: Partial<Settings>, reply = "") {
    update(changes); // đổi ngôn ngữ trước để dòng xác nhận hiện đúng ngôn ngữ mới
    if (changes.uiLang) setTimeout(() => finish(changes, reply), 0);
    else finish(changes, reply);
  }

  function finish(changes: Partial<Settings>, reply: string) {
    const done = describe(changes);
    say([reply || (done.length ? t("mascotDone") : t("mascotUnsure")), ...done].join("\n"));
    onMood(done.length ? "happy" : "idle");
  }

  function confirmClear(action: SettingsAction) {
    Alert.alert(t(action), t("confirmBody"), [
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
          onMood("happy");
        },
      },
    ]);
  }

  async function send() {
    const text = draft.trim();
    if (!text || busy) return;
    setDraft("");
    setBubbles((prev) => [...prev, { from: "me", text }]);
    onMood("thinking");
    setBusy(true);
    try {
      const { reply, changes, action } = await askSettings({ apiKey }, settings, bubbles, text);
      apply(changes, reply || (action ? t(action) : ""));
      if (action) confirmClear(action);
    } catch (err) {
      console.warn("Trợ lý lỗi:", err);
      say(t("mascotOffline", { error: assistantErrorText(err) }));
      onMood("idle");
    } finally {
      setBusy(false);
    }
  }

  async function read(text: string) {
    const id = ++turn.current;
    onMood("speaking");
    await speak(text.replace(/✓ /g, ""), findLanguage(settings.uiLang));
    if (id === turn.current) onMood((m) => (m === "speaking" ? "idle" : m));
  }

  const chip = (key: string, label: string, onPress: () => void, checked?: boolean) => (
    <Pressable
      key={key}
      onPress={onPress}
      accessibilityRole={checked === undefined ? "button" : "switch"}
      accessibilityState={checked === undefined ? undefined : { checked }}
      hitSlop={{ top: 4, bottom: 4 }}
      style={({ pressed }) => [styles.chip, pressed && { opacity: 0.6 }]}
    >
      <Text style={styles.chipText}>{label}</Text>
    </Pressable>
  );

  return (
    <>
      <View style={styles.header}>
        <Text style={styles.title}>{t("tabAssistant")}</Text>
        <IconButton icon="close" label={t("closeChat")} onPress={onClose} size={36} />
      </View>

      <ScrollView
        ref={list}
        style={styles.list}
        contentContainerStyle={styles.listContent}
        keyboardShouldPersistTaps="handled"
        onContentSizeChange={() => bubbles.length && list.current?.scrollToEnd({ animated: true })}
      >
        {[{ from: "mascot", text: t("mascotHello") } as ChatBubble, ...bubbles].map((b, i) =>
          b.from === "me" ? (
            <View key={i} style={[styles.bubble, styles.mine]}>
              <Text style={[styles.bubbleText, { color: c.accentText }]}>{b.text}</Text>
            </View>
          ) : (
            <Pressable key={i} onPress={() => read(b.text)} disabled={busy} accessibilityRole="button" accessibilityHint={t("tapToHear")} style={styles.bubble}>
              <Text style={styles.bubbleText}>{b.text}</Text>
            </Pressable>
          ),
        )}
        {busy && <Text style={styles.note}>{t("mascotThinking")}</Text>}
        {!bubbles.length && (
          <>
            <Text style={styles.note}>{t("privacyNote")}</Text>
            <Text style={styles.note}>{t("mascotCredit")}</Text>
          </>
        )}
      </ScrollView>

      <ScrollView horizontal showsHorizontalScrollIndicator={false} style={styles.chips} contentContainerStyle={styles.chipsContent} keyboardShouldPersistTaps="handled">
        {chip("notes", t("notesTitle"), () => setNotes(true))}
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
          placeholderTextColor={c.muted}
          accessibilityLabel={t("mascotPlaceholder")}
          returnKeyType="send"
          maxLength={300}
          style={styles.input}
        />
        <IconButton icon="send" label={t("send")} onPress={send} disabled={!draft.trim() || busy} color={c.accentText} size={48} style={{ backgroundColor: c.accent }} />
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
      <Modal visible={notes} animationType="slide" onRequestClose={() => setNotes(false)}>
        <NotesScreen onClose={() => setNotes(false)} />
      </Modal>
    </>
  );
}

const useStyles = themed((c) => ({
  header: { flexDirection: "row", alignItems: "center", justifyContent: "space-between" },
  title: { color: c.text, fontSize: 19, fontWeight: "700" },
  list: { flexShrink: 1, maxHeight: 320, marginTop: 10 },
  listContent: { gap: 10, paddingBottom: 4 },
  note: { color: c.muted, fontSize: 13, lineHeight: 19 },
  bubble: { alignSelf: "flex-start", maxWidth: "88%", paddingHorizontal: 14, paddingVertical: 10, borderRadius: radius.md, backgroundColor: c.fill },
  mine: { alignSelf: "flex-end", backgroundColor: c.accent },
  bubbleText: { color: c.text, fontSize: 16, lineHeight: 23 },
  chips: { flexGrow: 0, flexShrink: 0, marginHorizontal: -16 },
  chipsContent: { paddingHorizontal: 16, paddingVertical: 12, gap: 8 },
  chip: { minHeight: 38, justifyContent: "center", paddingHorizontal: 14, borderRadius: radius.pill, backgroundColor: c.fill },
  chipText: { color: c.text, fontSize: 14, fontWeight: "600" },
  inputRow: { flexDirection: "row", alignItems: "center", gap: 10 },
  input: { flex: 1, height: 48, backgroundColor: c.fill, color: c.text, borderRadius: 24, paddingHorizontal: 18, fontSize: 16 },
}));

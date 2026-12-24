// Nhắn tin với linh vật để đổi cài đặt. App tự kiểm tra và áp dụng thay đổi; xoá dữ liệu luôn hỏi lại.
import { useCallback, useState } from "react";
import { Alert } from "react-native";
import type { Mood } from "../scene/Scene";
import { clearMemories, clearMessages } from "../db";
import { STRINGS, t } from "../lib/i18n";
import { clearSpeechCache } from "../lib/speak";
import { findLanguage } from "../lib/translate";
import { useSettings, type Settings } from "../state/settings";
import { askSettings, type ChatBubble, type SettingsAction } from "./settingsChat";
import { assistantErrorText } from "./useAssistant";

export const TOGGLES = [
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

export function confirmClear(action: SettingsAction, onDone?: () => void) {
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
        onDone?.();
      },
    },
  ]);
}

export function useChat() {
  const { settings, update, apiKey } = useSettings();
  const [bubbles, setBubbles] = useState<ChatBubble[]>([]);
  const [busy, setBusy] = useState(false);
  const [mood, setMood] = useState<Mood>("idle");

  const say = useCallback((text: string, next: Mood) => {
    setBubbles((prev) => [...prev, { from: "mascot", text }]);
    setMood(next);
  }, []);

  const send = useCallback(
    async (message: string) => {
      const text = message.trim();
      if (!text || busy) return;
      setBubbles((prev) => [...prev, { from: "me", text }]);
      setMood("thinking");
      setBusy(true);
      try {
        const { reply, changes, action } = await askSettings({ apiKey }, settings, bubbles, text);
        update(changes);
        const finish = () => {
          const done = describe(changes);
          say([reply || (action ? t(action) : t(done.length ? "mascotDone" : "mascotUnsure")), ...done].join("\n"), done.length ? "happy" : "idle");
        };
        if (changes.uiLang) setTimeout(finish, 0); // đợi đổi ngôn ngữ xong để dòng xác nhận hiện đúng tiếng mới
        else finish();
        if (action) confirmClear(action, () => say(t("mascotCleared"), "happy"));
      } catch (err) {
        console.warn("Trợ lý lỗi:", err);
        say(t("mascotOffline", { error: assistantErrorText(err) }), "idle");
      } finally {
        setBusy(false);
      }
    },
    [apiKey, bubbles, busy, say, settings, update],
  );

  const last = bubbles[bubbles.length - 1];
  return { send, busy, mood, reply: last?.from === "mascot" ? last.text : null };
}

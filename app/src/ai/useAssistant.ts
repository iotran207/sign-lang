// Luồng trợ thủ AI: người dùng chỉ đánh vần vài từ khoá → chọn ghi chú cũ liên quan (trên máy) → OpenAI
// tự phân tích và viết câu hoàn chỉnh → người dùng bấm đọc thì đọc to, lưu lịch sử và tóm tắt thành ghi chú.
// Ghi chú bị chặn không bao giờ được gửi; người dùng có thể bỏ từng ghi chú khỏi câu trả lời hoặc bật
// "hỏi trước khi dùng ghi chú" ở màn Trợ lý.
import { useCallback, useEffect, useRef, useState } from "react";
import { addMemories, addMessage, listMemories, listMessages, updateMemory } from "../db";
import { t } from "../lib/i18n";
import { speak } from "../lib/speak";
import { findLanguage } from "../lib/translate";
import { pickMemories, type Memory } from "../memory/retrieve";
import { useSettings } from "../state/settings";
import { AIError, extractMemories, smoothSentence } from "./openai";

// Chỉ gửi vài tin của cuộc trò chuyện đang diễn ra: tin cũ hơn đã nằm trong ghi chú (nếu đáng nhớ), gửi kèm thì
// AI hay lặp lại chủ đề cũ vào câu mới.
const RECENT_FOR_AI = 4;
const RECENT_WINDOW_MS = 10 * 60_000;
const RECENT_FOR_RETRIEVAL = 3;

export type AssistantPhase =
  | { kind: "idle" }
  | { kind: "consent"; draft: string; candidates: Memory[]; selected: Set<number> }
  | { kind: "loading"; draft: string }
  | { kind: "suggestion"; draft: string; sentence: string; used: Memory[]; allowed: Memory[] }
  | { kind: "error"; draft: string; message: string; allowed: Memory[] };

export function assistantErrorText(err: unknown) {
  const msg = err instanceof AIError ? err.message : "";
  if (msg === "missingKey") return t("errMissingKey");
  if (msg === "badKey") return t("errBadKey");
  if (msg === "timeout") return t("errTimeout");
  return t("errNetwork");
}

// onSpoken: gọi khi người dùng chốt đọc một câu (để gửi cho các máy trong phòng)
export function useAssistant(onSpoken?: (sentence: string) => void) {
  const spoken = useRef(onSpoken);
  spoken.current = onSpoken;
  const { settings, apiKey } = useSettings();
  const [phase, setPhase] = useState<AssistantPhase>({ kind: "idle" });
  const [toast, setToast] = useState<string | null>(null);
  const [speaking, setSpeaking] = useState(false);
  const speakCount = useRef(0);
  const runCount = useRef(0);
  const language = findLanguage(settings.aiLang);

  useEffect(() => {
    if (!toast) return;
    const timer = setTimeout(() => setToast(null), 3500);
    return () => clearTimeout(timer);
  }, [toast]);

  const run = useCallback(
    async (draft: string, allowed: Memory[]) => {
      const id = ++runCount.current;
      setPhase({ kind: "loading", draft });
      try {
        const since = Date.now() - RECENT_WINDOW_MS;
        const recent = (await listMessages(RECENT_FOR_AI)).filter((m) => m.createdAt >= since);
        const result = await smoothSentence({ apiKey }, { draft, recent, memories: allowed, language: language.name, context: settings.context, interpreter: settings.interpreter });
        if (id !== runCount.current) return; // đã bấm huỷ hoặc có câu mới
        setPhase({
          kind: "suggestion",
          draft,
          sentence: result.sentence,
          used: allowed.filter((m) => result.usedMemoryIds.includes(m.id)),
          allowed,
        });
      } catch (err) {
        if (id !== runCount.current) return;
        console.warn("AI lỗi:", err);
        setPhase({ kind: "error", draft, message: assistantErrorText(err), allowed });
      }
    },
    [apiKey, language.name, settings.context, settings.interpreter],
  );

  // Bắt đầu: chọn ghi chú liên quan; chỉ hỏi trước khi gửi nếu người dùng bật tuỳ chọn đó.
  const start = useCallback(
    async (draft: string) => {
      const clean = draft.trim();
      if (!clean) return;
      // Phiên dịch tự nói ra ngay với người lạ → không đưa ghi chú riêng tư (sức khoẻ…) cho AI.
      if (settings.interpreter) return run(clean, []);
      const since = Date.now() - RECENT_WINDOW_MS;
      const recent = (await listMessages(RECENT_FOR_RETRIEVAL)).filter((m) => m.createdAt >= since).map((m) => m.text);
      const candidates = pickMemories([clean, settings.context, ...recent].join(" "), await listMemories());
      if (settings.askMemory && candidates.length) {
        setPhase({ kind: "consent", draft: clean, candidates, selected: new Set(candidates.map((m) => m.id)) });
      } else {
        run(clean, candidates);
      }
    },
    [run, settings.askMemory, settings.context, settings.interpreter],
  );

  // Bỏ một ghi chú khỏi câu trả lời hiện tại rồi viết lại.
  const exclude = useCallback(
    (id: number) => {
      if (phase.kind === "suggestion") run(phase.draft, phase.allowed.filter((m) => m.id !== id));
    },
    [phase, run],
  );

  const toggle = useCallback((id: number) => {
    setPhase((p) => {
      if (p.kind !== "consent") return p;
      const selected = new Set(p.selected);
      if (selected.has(id)) selected.delete(id);
      else selected.add(id);
      return { ...p, selected };
    });
  }, []);

  const neverUse = useCallback(async (id: number) => {
    await updateMemory(id, { consent: "never" });
    setPhase((p) => {
      if (p.kind !== "consent") return p;
      const candidates = p.candidates.filter((m) => m.id !== id);
      const selected = new Set(p.selected);
      selected.delete(id);
      return { ...p, candidates, selected };
    });
  }, []);

  const confirm = useCallback(
    (use: boolean) => {
      if (phase.kind !== "consent") return;
      const allowed = use ? phase.candidates.filter((m) => phase.selected.has(m.id)) : [];
      run(phase.draft, allowed);
    },
    [phase, run],
  );

  const retry = useCallback(() => {
    if (phase.kind === "suggestion" || phase.kind === "error") run(phase.draft, phase.allowed);
  }, [phase, run]);

  const cancel = useCallback(() => {
    runCount.current++;
    setPhase({ kind: "idle" });
  }, []);

  // Đọc to, lưu câu vào lịch sử; AI tóm tắt thông tin đáng nhớ thành ghi chú (chạy nền).
  const speakAndSave = useCallback(
    async (sentence: string, draft: string | null) => {
      const clean = sentence.trim();
      if (!clean) return;
      const turn = ++speakCount.current;
      setSpeaking(true);
      spoken.current?.(clean);
      speak(clean, language).then((heard) => {
        if (turn === speakCount.current) setSpeaking(false); // câu mới đã ngắt câu này thì vẫn đang nói
        if (!heard) setToast(t("noVoice", { language: language.name }));
      });
      setPhase({ kind: "idle" });
      const msg = await addMessage("me", clean, draft);
      if (!settings.autoMemory || !apiKey) return;
      try {
        const items = await extractMemories({ apiKey, background: true }, msg.text, msg.role);
        if (!items.length) return;
        await addMemories(items);
        setToast(t("remembered", { text: items.map((m) => m.text).join("; ") }));
      } catch (err) {
        console.warn("Không tóm tắt được ghi chú:", err);
      }
    },
    [apiKey, language, settings.autoMemory],
  );

  return { phase, toast, speaking, start, toggle, neverUse, confirm, retry, cancel, exclude, speakAndSave };
}

// Cài đặt của người dùng, lưu trên máy (kv). Toàn bộ Settings được gửi cho AI khi nhắn với linh vật,
// nên không để key hay dữ liệu nhạy cảm ở đây (key: xem keys.ts).
import { createContext, useCallback, useContext, useMemo, useState, type ReactNode } from "react";
import { kvGet, kvSet } from "../db";
import { pickLanguage, setLanguage } from "../lib/i18n";
import { TARGET_LANGUAGES } from "../lib/translate";
import { keys } from "./keys";

export type Settings = {
  uiLang: string;
  aiLang: string; // AI viết câu bằng ngôn ngữ nào
  autoMemory: boolean;
  askMemory: boolean; // hỏi trước khi gửi ghi chú cũ cho AI (mặc định: AI tự dùng)
  clapToComplete: boolean; // vỗ tay 2 lần = bấm "Hoàn thiện câu"
  interpreter: boolean; // phiên dịch tự động: hạ tay là linh vật tự nói hộ, không cần bấm nút
  context: string; // ngữ cảnh hiện tại người dùng tự nhập (vd "bệnh viện, khám bệnh"), rỗng = không có
};

type Ctx = {
  settings: Settings;
  update: (patch: Partial<Settings>) => void;
  apiKey: string;
  refreshKeys: () => void;
};

const SettingsContext = createContext<Ctx | null>(null);

function load(): Settings {
  const uiLang = setLanguage(pickLanguage(kvGet("uiLang"), navigator.languages));
  const valid = (code: string | null) => (code && TARGET_LANGUAGES.some((l) => l.code === code) ? code : null);
  return {
    uiLang,
    aiLang: valid(kvGet("aiLang")) ?? (valid(uiLang) ?? "vi"),
    autoMemory: kvGet("autoMemory") !== "0",
    askMemory: kvGet("askMemory") === "1",
    clapToComplete: kvGet("clapToComplete") !== "0",
    interpreter: kvGet("interpreter") === "1",
    context: kvGet("context") ?? "",
  };
}

export function SettingsProvider({ children }: { children: ReactNode }) {
  const [settings, setSettings] = useState<Settings>(load);

  const update = useCallback((patch: Partial<Settings>) => {
    setSettings((prev) => {
      const next = { ...prev, ...patch };
      if (patch.uiLang) next.uiLang = setLanguage(patch.uiLang);
      for (const [k, v] of Object.entries(patch)) kvSet(k, typeof v === "boolean" ? (v ? "1" : "0") : String(v));
      return next;
    });
  }, []);

  const [apiKey, setApiKey] = useState(() => keys().deepseek);
  const refreshKeys = useCallback(() => setApiKey(keys().deepseek), []);
  const value = useMemo(() => ({ settings, update, apiKey, refreshKeys }), [settings, update, apiKey, refreshKeys]);
  return <SettingsContext.Provider value={value}>{children}</SettingsContext.Provider>;
}

export function useSettings() {
  const ctx = useContext(SettingsContext);
  if (!ctx) throw new Error("useSettings phải nằm trong SettingsProvider");
  return ctx;
}

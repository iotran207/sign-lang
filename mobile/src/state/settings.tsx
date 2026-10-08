// Cài đặt của người dùng: lưu trong SQLite (kv). DeepSeek API key được nhúng lúc build
// từ biến môi trường EXPO_PUBLIC_DEEPSEEK_API_KEY (file mobile/.env.local, không commit).
import { getLocales } from "expo-localization";
import { createContext, useCallback, useContext, useMemo, useState, type ReactNode } from "react";
import { kvGet, kvSet } from "../db";
import { pickLanguage, setLanguage } from "../lib/i18n";
import { SOURCE_LANGUAGES, TARGET_LANGUAGES } from "../lib/translate";

const API_KEY = process.env.EXPO_PUBLIC_DEEPSEEK_API_KEY ?? "";

export type Settings = {
  uiLang: string;
  srcLang: string; // ngôn ngữ chữ đánh vần (en | vi)
  dstLang: string; // dịch sang (màn Camera)
  aiLang: string; // AI viết câu bằng ngôn ngữ nào
  autoMemory: boolean;
};

type Ctx = {
  settings: Settings;
  update: (patch: Partial<Settings>) => void;
  apiKey: string;
};

const SettingsContext = createContext<Ctx | null>(null);

function load(): Settings {
  const device = getLocales().map((l) => l.languageTag);
  const uiLang = setLanguage(pickLanguage(kvGet("uiLang"), device));
  const src = kvGet("srcLang");
  const valid = (code: string | null) => (code && TARGET_LANGUAGES.some((l) => l.code === code) ? code : null);
  return {
    uiLang,
    srcLang: src && SOURCE_LANGUAGES.includes(src) ? src : "en",
    dstLang: valid(kvGet("dstLang")) ?? (uiLang !== "en" ? uiLang : "vi"),
    aiLang: valid(kvGet("aiLang")) ?? (valid(uiLang) ?? "vi"),
    autoMemory: kvGet("autoMemory") !== "0",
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

  const value = useMemo(() => ({ settings, update, apiKey: API_KEY }), [settings, update]);
  return <SettingsContext.Provider value={value}>{children}</SettingsContext.Provider>;
}

export function useSettings() {
  const ctx = useContext(SettingsContext);
  if (!ctx) throw new Error("useSettings phải nằm trong SettingsProvider");
  return ctx;
}

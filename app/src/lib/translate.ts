// Dịch văn bản bằng MyMemory API (miễn phí, không cần key, ~5.000 ký tự/ngày mỗi IP).
// Muốn đổi sang dịch vụ khác: chỉ cần thay hàm requestTranslation.

const API_URL = "https://api.mymemory.translated.net/get";

// Ngôn ngữ đích có thể chọn; code là mã ISO 639-1, speech là mã giọng đọc.
export type Language = { code: string; name: string; speech: string; api?: string };

export const TARGET_LANGUAGES: Language[] = [
  { code: "vi", name: "Tiếng Việt", speech: "vi-VN" },
  { code: "en", name: "English", speech: "en-US" },
  { code: "zh", name: "中文", speech: "zh-CN", api: "zh-CN" },
  { code: "ja", name: "日本語", speech: "ja-JP" },
  { code: "ko", name: "한국어", speech: "ko-KR" },
  { code: "fr", name: "Français", speech: "fr-FR" },
  { code: "es", name: "Español", speech: "es-ES" },
  { code: "de", name: "Deutsch", speech: "de-DE" },
  { code: "ru", name: "Русский", speech: "ru-RU" },
  { code: "th", name: "ไทย", speech: "th-TH" },
  { code: "id", name: "Bahasa Indonesia", speech: "id-ID" },
];

// Ngôn ngữ của chữ đánh vần: ASL thường là tiếng Anh, hoặc tiếng Việt không dấu.
export const SOURCE_LANGUAGES = ["en", "vi"];

export function findLanguage(code: string): Language {
  return TARGET_LANGUAGES.find((l) => l.code === code) || TARGET_LANGUAGES[0];
}

type FetchFn = (url: string, init?: { signal?: AbortSignal }) => Promise<{ ok: boolean; status?: number; json(): Promise<any> }>;

async function requestTranslation(text: string, from: string, to: string, signal: AbortSignal, fetchFn: FetchFn): Promise<string> {
  const pair = `${findLanguage(from).api || from}|${findLanguage(to).api || to}`;
  const url = `${API_URL}?q=${encodeURIComponent(text)}&langpair=${encodeURIComponent(pair)}`;
  const res = await fetchFn(url, { signal });
  if (!res.ok) throw new Error(`HTTP ${res.status}`);
  const data = await res.json();
  if (Number(data.responseStatus) !== 200 || !data.responseData?.translatedText) {
    throw new Error(data.responseDetails || "dịch thất bại");
  }
  return data.responseData.translatedText;
}

export class Translator {
  fetchFn: FetchFn;
  cache = new Map<string, string>();
  controller: AbortController | null = null;

  constructor(fetchFn: FetchFn = (url, init) => fetch(url, init)) {
    this.fetchFn = fetchFn;
  }

  // Huỷ yêu cầu đang chạy (nếu có) rồi dịch; trả về chuỗi đã dịch.
  async translate(text: string, from: string, to: string): Promise<string> {
    const clean = text.trim();
    if (!clean || from === to) return clean;
    const key = `${from}|${to}|${clean.toLowerCase()}`;
    const cached = this.cache.get(key);
    if (cached !== undefined) return cached;
    this.controller?.abort();
    this.controller = new AbortController();
    const result = await requestTranslation(clean.toLowerCase(), from, to, this.controller.signal, this.fetchFn);
    this.cache.set(key, result);
    return result;
  }
}

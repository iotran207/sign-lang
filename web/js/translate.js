// Dịch văn bản bằng MyMemory API (miễn phí, không cần key, ~5.000 ký tự/ngày mỗi IP).
// Muốn đổi sang dịch vụ khác: chỉ cần thay hàm requestTranslation.

const API_URL = "https://api.mymemory.translated.net/get";

// Ngôn ngữ đích có thể chọn; code là mã ISO 639-1, speech là mã giọng đọc.
export const TARGET_LANGUAGES = [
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

export function findLanguage(code) {
  return TARGET_LANGUAGES.find((l) => l.code === code) || TARGET_LANGUAGES[0];
}

async function requestTranslation(text, from, to, signal, fetchFn) {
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
  constructor(fetchFn = (...args) => fetch(...args)) {
    this.fetchFn = fetchFn;
    this.cache = new Map();
    this.controller = null;
  }

  // Huỷ yêu cầu đang chạy (nếu có) rồi dịch; trả về chuỗi đã dịch.
  async translate(text, from, to) {
    const clean = text.trim();
    if (!clean || from === to) return clean;
    const key = `${from}|${to}|${clean.toLowerCase()}`;
    if (this.cache.has(key)) return this.cache.get(key);
    this.controller?.abort();
    this.controller = new AbortController();
    const result = await requestTranslation(clean.toLowerCase(), from, to, this.controller.signal, this.fetchFn);
    this.cache.set(key, result);
    return result;
  }
}

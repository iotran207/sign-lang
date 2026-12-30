// Đọc to một câu: giọng ElevenLabs nếu có key, còn không (hoặc lỗi/mạng chậm) thì dùng giọng có sẵn của máy.
// Âm thanh đã tải được giữ trên máy, nên câu từng đọc phát lại được cả khi mất mạng và không tốn thêm credit.
import { TextToSpeech } from "@capacitor-community/text-to-speech";
import { Capacitor } from "@capacitor/core";
import { clearAudio, getAudio, putAudio } from "../db";
import { keys } from "../state/keys";
import type { Language } from "./translate";

// Eleven v4 đọc diễn cảm nhất nhưng chậm: câu ngắn khoảng 1,6 giây, câu dài 3,7 giây. eleven_v4_turbo nhanh gần gấp đôi,
// eleven_flash_v2_5 chỉ 0,3 giây (đo 30/12/2026).
const MODEL_ID = "eleven_v4";
export const FETCH_TIMEOUT_MS = 8_000;
export const START_TIMEOUT_MS = 3_000;
const PITCH = 1.25;

async function elevenLabs(text: string, language: Language): Promise<Blob> {
  const { elevenLabs: apiKey, voice } = keys();
  const key = [voice, MODEL_ID, language.code, text].join("|");
  const cached = await getAudio(key);
  if (cached) return cached;
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), FETCH_TIMEOUT_MS);
  try {
    const res = await fetch(`https://api.elevenlabs.io/v1/text-to-speech/${encodeURIComponent(voice)}?output_format=mp3_44100_64`, {
      method: "POST",
      headers: { "Content-Type": "application/json", "xi-api-key": apiKey },
      body: JSON.stringify({ text, model_id: MODEL_ID, language_code: language.code, voice_settings: { stability: 0.5, similarity_boost: 0.75 } }),
      signal: controller.signal,
    });
    if (!res.ok) throw new Error(`ElevenLabs HTTP ${res.status}`);
    const audio = new Blob([await res.arrayBuffer()], { type: "audio/mpeg" });
    await putAudio(key, audio).catch((err) => console.warn("Không lưu được âm thanh:", err));
    return audio;
  } finally {
    clearTimeout(timer);
  }
}

let run = 0;
let stopCurrent: (() => void) | null = null;

export function stopSpeaking() {
  run++;
  stopCurrent?.();
  stopCurrent = null;
}

function play(audio: Blob): Promise<void> {
  return new Promise((resolve, reject) => {
    const url = URL.createObjectURL(audio);
    const player = new Audio(url);
    let done = false;
    const finish = (settle: () => void) => {
      if (done) return;
      done = true;
      clearTimeout(timer);
      player.pause();
      URL.revokeObjectURL(url);
      settle();
    };
    const fail = () => finish(() => reject(new Error("không phát được âm thanh")));
    // File hỏng thì có máy không bao giờ báo lỗi → hết giờ thì chuyển sang giọng của máy.
    const timer = setTimeout(fail, START_TIMEOUT_MS);
    player.onplaying = () => clearTimeout(timer);
    player.onended = () => finish(resolve);
    player.onerror = fail;
    stopCurrent = () => finish(resolve);
    player.play().catch(fail);
  });
}

// Giọng của máy. Trả về false nếu máy không có giọng cho ngôn ngữ này: đọc bằng giọng nước khác thì không ai hiểu.
async function deviceSpeak(text: string, language: Language): Promise<boolean> {
  if (Capacitor.isNativePlatform()) {
    if (!(await TextToSpeech.isLanguageSupported({ lang: language.speech })).supported) return false;
    stopCurrent = () => void TextToSpeech.stop();
    await TextToSpeech.speak({ text, lang: language.speech, pitch: PITCH }).catch(() => {}); // bị ngắt cũng báo lỗi
    return true;
  }
  const voice = (await voices()).find((v) => v.lang.toLowerCase().startsWith(language.code));
  if (!voice) return false;
  return new Promise((resolve) => {
    const u = new SpeechSynthesisUtterance(text);
    u.voice = voice;
    u.lang = voice.lang;
    u.pitch = PITCH;
    u.onend = u.onerror = () => resolve(true);
    stopCurrent = () => {
      speechSynthesis.cancel();
      resolve(true);
    };
    speechSynthesis.speak(u);
  });
}

// Lần gọi đầu trình duyệt thường trả về danh sách rỗng rồi mới báo có giọng.
async function voices(): Promise<SpeechSynthesisVoice[]> {
  if (typeof speechSynthesis === "undefined") return [];
  const now = speechSynthesis.getVoices();
  if (now.length) return now;
  await new Promise((r) => {
    speechSynthesis.addEventListener("voiceschanged", r, { once: true });
    setTimeout(r, 500);
  });
  return speechSynthesis.getVoices();
}

// Xong khi đọc hết câu hoặc bị câu khác/stopSpeaking ngắt; false nếu máy không đọc được ngôn ngữ này.
// Không bao giờ báo lỗi ra ngoài.
export async function speak(text: string, language: Language): Promise<boolean> {
  stopSpeaking();
  const id = run;
  const { elevenLabs: apiKey, voice } = keys();
  if (apiKey && voice) {
    try {
      const audio = await elevenLabs(text, language);
      if (id !== run) return true;
      await play(audio);
      return true;
    } catch (err) {
      console.warn("Dùng giọng của máy vì ElevenLabs lỗi:", err);
      if (id !== run) return true;
    }
  }
  return deviceSpeak(text, language).catch((err) => {
    console.warn("Giọng của máy lỗi:", err);
    return false;
  });
}

// Âm thanh đệm chứa lời người dùng đã nói → phải xoá cùng lịch sử.
export async function clearSpeechCache() {
  stopSpeaking();
  await clearAudio();
}

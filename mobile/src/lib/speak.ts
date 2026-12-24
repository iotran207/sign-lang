// Đọc to một câu: giọng ElevenLabs nếu có key, còn không (hoặc lỗi/mạng chậm) thì dùng giọng có sẵn của máy.
// Âm thanh đã tải được giữ trong bộ nhớ đệm, nên câu từng đọc phát lại được cả khi mất mạng và không tốn thêm credit.
import { createAudioPlayer, setAudioModeAsync } from "expo-audio";
import { Directory, File, Paths } from "expo-file-system";
import * as Speech from "expo-speech";
import type { Language } from "./translate";

const API_KEY = process.env.EXPO_PUBLIC_ELEVENLABS_API_KEY ?? "";
const VOICE_ID = process.env.EXPO_PUBLIC_ELEVENLABS_VOICE_ID ?? "";
const MODEL_ID = "eleven_flash_v2_5"; // nhanh và hỗ trợ tiếng Việt
export const FETCH_TIMEOUT_MS = 4_000;
export const START_TIMEOUT_MS = 3_000;

const cacheDir = () => new Directory(Paths.cache, "tts");

// Băm 53 bit (cyrb53) để đặt tên file theo nội dung câu.
function hash(s: string): string {
  let a = 0xdeadbeef;
  let b = 0x41c6ce57;
  for (let i = 0; i < s.length; i++) {
    const c = s.charCodeAt(i);
    a = Math.imul(a ^ c, 2654435761);
    b = Math.imul(b ^ c, 1597334677);
  }
  a = Math.imul(a ^ (a >>> 16), 2246822507) ^ Math.imul(b ^ (b >>> 13), 3266489909);
  b = Math.imul(b ^ (b >>> 16), 2246822507) ^ Math.imul(a ^ (a >>> 13), 3266489909);
  return (4294967296 * (2097151 & b) + (a >>> 0)).toString(36);
}

async function elevenLabsFile(text: string, language: Language): Promise<string> {
  const dir = cacheDir();
  const file = new File(dir, `${hash([VOICE_ID, MODEL_ID, language.code, text].join("|"))}.mp3`);
  if (file.exists) return file.uri;
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), FETCH_TIMEOUT_MS);
  try {
    const res = await fetch(`https://api.elevenlabs.io/v1/text-to-speech/${encodeURIComponent(VOICE_ID)}?output_format=mp3_44100_64`, {
      method: "POST",
      headers: { "Content-Type": "application/json", "xi-api-key": API_KEY },
      body: JSON.stringify({ text, model_id: MODEL_ID, language_code: language.code, voice_settings: { stability: 0.4 } }),
      signal: controller.signal,
    });
    if (!res.ok) throw new Error(`ElevenLabs HTTP ${res.status}`);
    const audio = await res.arrayBuffer();
    dir.create({ idempotent: true, intermediates: true });
    try {
      await file.write(new Uint8Array(audio));
    } catch (err) {
      if (file.exists) file.delete(); // không để lại file dở dang trong bộ nhớ đệm
      throw err;
    }
    return file.uri;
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

function playFile(uri: string): Promise<void> {
  return new Promise((resolve, reject) => {
    const player = createAudioPlayer(uri);
    let done = false;
    const finish = (settle: () => void) => {
      if (done) return;
      done = true;
      clearTimeout(timer);
      sub.remove();
      player.remove();
      settle();
    };
    // File hỏng thì trình phát không bao giờ bắt đầu → chuyển sang giọng của máy.
    const timer = setTimeout(() => finish(() => reject(new Error("không phát được âm thanh"))), START_TIMEOUT_MS);
    const sub = player.addListener("playbackStatusUpdate", (s) => {
      if (s.playing) clearTimeout(timer);
      if (s.didJustFinish) finish(resolve);
    });
    stopCurrent = () => finish(resolve);
    player.play();
  });
}

function deviceSpeak(text: string, language: Language): Promise<void> {
  return new Promise((resolve) => {
    stopCurrent = () => {
      Speech.stop();
      resolve();
    };
    Speech.speak(text, { language: language.speech, pitch: 1.25, onDone: () => resolve(), onStopped: () => resolve(), onError: () => resolve() });
  });
}

// Xong khi đọc hết câu hoặc bị câu khác/stopSpeaking ngắt. Không bao giờ báo lỗi ra ngoài.
export async function speak(text: string, language: Language): Promise<void> {
  stopSpeaking();
  const id = run;
  if (API_KEY && VOICE_ID) {
    try {
      const uri = await elevenLabsFile(text, language);
      if (id !== run) return;
      await setAudioModeAsync({ playsInSilentMode: true });
      if (id !== run) return;
      return await playFile(uri);
    } catch (err) {
      console.warn("Dùng giọng của máy vì ElevenLabs lỗi:", err);
      if (id !== run) return;
    }
  }
  await deviceSpeak(text, language);
}

// Âm thanh đệm chứa lời người dùng đã nói → phải xoá cùng lịch sử.
export function clearSpeechCache() {
  stopSpeaking();
  const dir = cacheDir();
  if (dir.exists) dir.delete();
}

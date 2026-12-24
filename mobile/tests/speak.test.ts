import { beforeEach, expect, test, vi } from "vitest";

const h = vi.hoisted(() => {
  process.env.EXPO_PUBLIC_ELEVENLABS_API_KEY = "k";
  process.env.EXPO_PUBLIC_ELEVENLABS_VOICE_ID = "v";
  return { files: new Set<string>(), device: [] as string[], played: [] as string[], broken: false };
});

vi.mock("expo-speech", () => ({
  stop: () => {},
  speak: (text: string, o: { onDone: () => void }) => {
    h.device.push(text);
    o.onDone();
  },
}));
vi.mock("expo-file-system", () => {
  class File {
    uri: string;
    constructor(_dir: unknown, name: string) {
      this.uri = name;
    }
    get exists() {
      return h.files.has(this.uri);
    }
    async write() {
      h.files.add(this.uri);
    }
    delete() {
      h.files.delete(this.uri);
    }
  }
  class Directory {
    exists = true;
    create() {}
    delete() {
      h.files.clear();
    }
  }
  return { File, Directory, Paths: { cache: "" } };
});
vi.mock("expo-audio", () => ({
  setAudioModeAsync: async () => {},
  createAudioPlayer: (uri: string) => {
    let listener: (s: object) => void = () => {};
    return {
      addListener: (_: string, fn: typeof listener) => {
        listener = fn;
        return { remove: () => {} };
      },
      play: () => {
        if (h.broken) return;
        h.played.push(uri);
        queueMicrotask(() => listener({ playing: false, didJustFinish: true }));
      },
      remove: () => {},
    };
  },
}));

import { FETCH_TIMEOUT_MS, START_TIMEOUT_MS, clearSpeechCache, speak } from "../src/lib/speak";
import { findLanguage } from "../src/lib/translate";

const vi_ = findLanguage("vi");
const ok = () => vi.fn(async () => ({ ok: true, status: 200, arrayBuffer: async () => new ArrayBuffer(4) }));

beforeEach(() => {
  h.files.clear();
  h.device.length = h.played.length = 0;
  h.broken = false;
  vi.useRealTimers();
});

test("câu đã đọc phát lại từ bộ nhớ đệm; xoá lịch sử thì xoá luôn âm thanh", async () => {
  const f = ok();
  vi.stubGlobal("fetch", f);
  await speak("Xin chào", vi_);
  await speak("Xin chào", vi_);
  expect(f).toHaveBeenCalledTimes(1);
  expect(h.played).toHaveLength(2);
  expect(h.device).toEqual([]);
  clearSpeechCache();
  expect(h.files.size).toBe(0);
});

test("ElevenLabs lỗi thì dùng giọng của máy", async () => {
  vi.stubGlobal("fetch", vi.fn(async () => ({ ok: false, status: 401 })));
  await speak("Xin chào", vi_);
  expect(h.device).toEqual(["Xin chào"]);
});

test("mạng quá chậm thì dùng giọng của máy", async () => {
  vi.useFakeTimers();
  vi.stubGlobal("fetch", (_: string, o: RequestInit) => new Promise((_r, reject) => o.signal!.addEventListener("abort", () => reject(new Error("abort")))));
  const p = speak("Xin chào", vi_);
  await vi.advanceTimersByTimeAsync(FETCH_TIMEOUT_MS);
  await p;
  expect(h.device).toEqual(["Xin chào"]);
});

test("file không phát được thì dùng giọng của máy", async () => {
  vi.useFakeTimers();
  h.broken = true;
  vi.stubGlobal("fetch", ok());
  const p = speak("Xin chào", vi_);
  await vi.advanceTimersByTimeAsync(START_TIMEOUT_MS);
  await p;
  expect(h.device).toEqual(["Xin chào"]);
});

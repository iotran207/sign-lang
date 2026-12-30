import { beforeEach, expect, test, vi } from "vitest";
import { getAudio } from "../src/db";
import { FETCH_TIMEOUT_MS, START_TIMEOUT_MS, clearSpeechCache, speak } from "../src/lib/speak";
import { findLanguage } from "../src/lib/translate";

const h = { device: [] as string[], played: 0, broken: false, voices: [{ lang: "vi-VN" }] };

class FakeAudio {
  onended = () => {};
  onplaying = () => {};
  pause() {}
  async play() {
    if (h.broken) return; // không bao giờ bắt đầu
    h.played++;
    queueMicrotask(() => this.onended());
  }
}
vi.stubGlobal("Audio", FakeAudio);
vi.stubGlobal("SpeechSynthesisUtterance", class { onend = () => {}; constructor(public text: string) {} });
vi.stubGlobal("speechSynthesis", {
  getVoices: () => h.voices,
  cancel: () => {},
  addEventListener: () => {},
  speak: (u: { text: string; onend: () => void }) => {
    h.device.push(u.text);
    u.onend();
  },
});

const vi_ = findLanguage("vi");
const key = "v|eleven_flash_v2_5|vi|Xin chào";
const ok = () => vi.fn(async () => ({ ok: true, status: 200, arrayBuffer: async () => new ArrayBuffer(4) }));

beforeEach(async () => {
  vi.useRealTimers();
  await clearSpeechCache();
  Object.assign(h, { device: [], played: 0, broken: false, voices: [{ lang: "vi-VN" }] });
});

test("câu đã đọc phát lại từ máy; xoá lịch sử thì xoá luôn âm thanh", async () => {
  const f = ok();
  vi.stubGlobal("fetch", f);
  expect(await speak("Xin chào", vi_)).toBe(true);
  await speak("Xin chào", vi_);
  expect(f).toHaveBeenCalledTimes(1);
  expect(h.played).toBe(2);
  expect(h.device).toEqual([]);
  expect(await getAudio(key)).not.toBeNull();
  await clearSpeechCache();
  expect(await getAudio(key)).toBeNull();
});

test("ElevenLabs lỗi thì dùng giọng của máy", async () => {
  vi.stubGlobal("fetch", vi.fn(async () => ({ ok: false, status: 401 })));
  expect(await speak("Xin chào", vi_)).toBe(true);
  expect(h.device).toEqual(["Xin chào"]);
});

test("máy không có giọng tiếng Việt thì báo lại, không đọc bằng giọng nước khác", async () => {
  vi.stubGlobal("fetch", vi.fn(async () => ({ ok: false, status: 401 })));
  h.voices = [{ lang: "en-US" }];
  expect(await speak("Xin chào", vi_)).toBe(false);
  expect(h.device).toEqual([]);
});

const fakeTimeouts = () => vi.useFakeTimers({ toFake: ["setTimeout", "clearTimeout"], shouldAdvanceTime: true });

test("mạng quá chậm thì dùng giọng của máy", async () => {
  fakeTimeouts();
  vi.stubGlobal("fetch", (_: string, o: RequestInit) => new Promise((_r, reject) => o.signal!.addEventListener("abort", () => reject(new Error("abort")))));
  const p = speak("Xin chào", vi_);
  await vi.waitFor(() => expect(vi.getTimerCount()).toBeGreaterThan(0));
  await vi.advanceTimersByTimeAsync(FETCH_TIMEOUT_MS);
  await p;
  expect(h.device).toEqual(["Xin chào"]);
});

test("file không phát được thì dùng giọng của máy", async () => {
  fakeTimeouts();
  h.broken = true;
  vi.stubGlobal("fetch", ok());
  const p = speak("Xin chào", vi_);
  await vi.waitFor(async () => expect(await getAudio(key)).not.toBeNull());
  await vi.advanceTimersByTimeAsync(START_TIMEOUT_MS + 100);
  await p;
  expect(h.device).toEqual(["Xin chào"]);
});

import { expect, test } from "vitest";
import { TARGET_LANGUAGES, Translator, findLanguage } from "../src/lib/translate";

function fakeFetch(responses: unknown[]) {
  const calls: string[] = [];
  const fn = async (url: string) => {
    calls.push(url);
    const body = responses.shift();
    if (body instanceof Error) throw body;
    return { ok: true, json: async () => body };
  };
  return { fn, calls };
}
const ok = (text: string) => ({ responseStatus: 200, responseData: { translatedText: text } });

test("gọi đúng URL, chữ thường, có cache", async () => {
  const { fn, calls } = fakeFetch([ok("xin chào")]);
  const tr = new Translator(fn);
  expect(await tr.translate("HELLO ", "en", "vi")).toBe("xin chào");
  expect(await tr.translate("hello", "en", "vi")).toBe("xin chào");
  expect(calls).toHaveLength(1);
  const url = new URL(calls[0]);
  expect(url.origin + url.pathname).toBe("https://api.mymemory.translated.net/get");
  expect(url.searchParams.get("q")).toBe("hello");
  expect(url.searchParams.get("langpair")).toBe("en|vi");
});

test("mã ngôn ngữ riêng cho API (tiếng Trung)", async () => {
  const { fn, calls } = fakeFetch([ok("你好")]);
  await new Translator(fn).translate("hello", "en", "zh");
  expect(new URL(calls[0]).searchParams.get("langpair")).toBe("en|zh-CN");
});

test("nguồn = đích hoặc rỗng: không gọi API", async () => {
  const { fn, calls } = fakeFetch([]);
  const tr = new Translator(fn);
  expect(await tr.translate("HELLO", "en", "en")).toBe("HELLO");
  expect(await tr.translate("   ", "en", "vi")).toBe("");
  expect(calls).toHaveLength(0);
});

test("lỗi API và lỗi mạng đều ném ra", async () => {
  const { fn } = fakeFetch([{ responseStatus: 429, responseDetails: "QUOTA EXCEEDED" }, new Error("offline")]);
  const tr = new Translator(fn);
  await expect(tr.translate("hello", "en", "vi")).rejects.toThrow(/QUOTA/);
  await expect(tr.translate("hello", "en", "fr")).rejects.toThrow(/offline/);
});

test("danh sách ngôn ngữ hợp lệ", () => {
  expect(new Set(TARGET_LANGUAGES.map((l) => l.code)).size).toBe(TARGET_LANGUAGES.length);
  expect(findLanguage("xx").code).toBe("vi");
});

// Kiểm tra web/js/translate.js với fetch giả. Chạy: node web/tests/translate.test.mjs
import assert from "node:assert/strict";
import { Translator, TARGET_LANGUAGES, findLanguage } from "../js/translate.js";

function fakeFetch(responses) {
  const calls = [];
  const fn = async (url) => {
    calls.push(url);
    const body = responses.shift();
    if (body instanceof Error) throw body;
    return { ok: true, json: async () => body };
  };
  return { fn, calls };
}

const ok = (text) => ({ responseStatus: 200, responseData: { translatedText: text } });

// Gọi đúng URL, chữ thường, cache kết quả
{
  const { fn, calls } = fakeFetch([ok("xin chào")]);
  const tr = new Translator(fn);
  assert.equal(await tr.translate("HELLO ", "en", "vi"), "xin chào");
  assert.equal(await tr.translate("hello", "en", "vi"), "xin chào");
  assert.equal(calls.length, 1);
  const url = new URL(calls[0]);
  assert.equal(url.origin + url.pathname, "https://api.mymemory.translated.net/get");
  assert.equal(url.searchParams.get("q"), "hello");
  assert.equal(url.searchParams.get("langpair"), "en|vi");
}

// Mã ngôn ngữ riêng cho API (tiếng Trung)
{
  const { fn, calls } = fakeFetch([ok("你好")]);
  await new Translator(fn).translate("hello", "en", "zh");
  assert.equal(new URL(calls[0]).searchParams.get("langpair"), "en|zh-CN");
}

// Nguồn = đích hoặc rỗng: không gọi API
{
  const { fn, calls } = fakeFetch([]);
  const tr = new Translator(fn);
  assert.equal(await tr.translate("HELLO", "en", "en"), "HELLO");
  assert.equal(await tr.translate("   ", "en", "vi"), "");
  assert.equal(calls.length, 0);
}

// Lỗi từ API (hết hạn mức) và lỗi mạng đều ném ra
{
  const { fn } = fakeFetch([{ responseStatus: 429, responseDetails: "QUOTA EXCEEDED" }, new Error("offline")]);
  const tr = new Translator(fn);
  await assert.rejects(tr.translate("hello", "en", "vi"), /QUOTA/);
  await assert.rejects(tr.translate("hello", "en", "fr"), /offline/);
}

// Danh sách ngôn ngữ hợp lệ
assert.equal(new Set(TARGET_LANGUAGES.map((l) => l.code)).size, TARGET_LANGUAGES.length);
assert.equal(findLanguage("xx").code, "vi");

console.log("OK: translate");

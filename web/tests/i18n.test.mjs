// Mọi ngôn ngữ giao diện phải có đủ chuỗi. Chạy: node web/tests/i18n.test.mjs
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { STRINGS, pickLanguage } from "../js/i18n.js";

const keys = Object.keys(STRINGS.en).sort();
for (const [lang, table] of Object.entries(STRINGS)) {
  assert.deepEqual(Object.keys(table).sort(), keys, `thiếu/thừa chuỗi ở "${lang}"`);
  for (const [k, v] of Object.entries(table)) assert.ok(v.trim(), `chuỗi rỗng ${lang}.${k}`);
}

// Mọi khoá dùng trong index.html đều tồn tại
const html = readFileSync(new URL("../index.html", import.meta.url), "utf8");
for (const [, key] of html.matchAll(/data-i18n(?:-title)?="([^"]+)"/g)) {
  assert.ok(key in STRINGS.en, `index.html dùng khoá không tồn tại: ${key}`);
}

assert.equal(pickLanguage(null, ["ja-JP", "en"]), "ja");
assert.equal(pickLanguage("fr", ["ja-JP"]), "fr");
assert.equal(pickLanguage("xx", ["de-DE"]), "en");

console.log(`OK: i18n (${Object.keys(STRINGS).length} ngôn ngữ, ${keys.length} chuỗi)`);

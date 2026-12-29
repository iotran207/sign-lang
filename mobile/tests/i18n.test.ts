// Mọi ngôn ngữ giao diện phải có đủ chuỗi, và mọi khoá t("…") dùng trong code đều tồn tại.
import { readFileSync, readdirSync, statSync } from "node:fs";
import { join } from "node:path";
import { fileURLToPath } from "node:url";
import { expect, test } from "vitest";
import { APP_STRINGS } from "../src/lib/appStrings";
import { STRINGS, pickLanguage, setLanguage, t } from "../src/lib/i18n";

test("mọi ngôn ngữ có đủ chuỗi camera", () => {
  const keys = Object.keys(STRINGS.en).sort();
  for (const [lang, table] of Object.entries(STRINGS)) {
    expect(Object.keys(table).sort(), lang).toEqual(keys);
    for (const [k, v] of Object.entries(table)) expect(v.trim(), `${lang}.${k}`).not.toBe("");
  }
});

test("chuỗi màn hình mới: vi và en khớp khoá", () => {
  expect(Object.keys(APP_STRINGS.vi).sort()).toEqual(Object.keys(APP_STRINGS.en).sort());
});

test("mọi khoá dùng trong code đều tồn tại", () => {
  const files: string[] = [];
  const walk = (dir: string) => {
    for (const name of readdirSync(dir)) {
      const p = join(dir, name);
      if (statSync(p).isDirectory()) walk(p);
      else if (/\.tsx?$/.test(name)) files.push(p);
    }
  };
  walk(fileURLToPath(new URL("../src", import.meta.url)));
  files.push(fileURLToPath(new URL("../App.tsx", import.meta.url)));
  expect(files.length).toBeGreaterThan(5);
  const known = new Set([...Object.keys(STRINGS.en), ...Object.keys(APP_STRINGS.en)]);
  for (const f of files) {
    for (const [, key] of readFileSync(f, "utf8").matchAll(/\bt\("([a-zA-Z_]+)"/g)) {
      expect(known.has(key), `${f} dùng khoá không tồn tại: ${key}`).toBe(true);
    }
  }
});

test("chọn ngôn ngữ và thay biến", () => {
  expect(pickLanguage(null, ["ja-JP", "en"])).toBe("ja");
  expect(pickLanguage("fr", ["ja-JP"])).toBe("fr");
  expect(pickLanguage("xx", ["de-DE"])).toBe("en");
  setLanguage("vi");
  expect(t("sampleCount", { n: 5 })).toBe("5 mẫu");
  setLanguage("ja");
  expect(t("teachSigns")).toBe("Teach signs"); // chưa dịch → tiếng Anh
  expect(t("start")).toBe("カメラを起動");
});

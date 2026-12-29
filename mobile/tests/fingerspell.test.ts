import { existsSync, readFileSync } from "node:fs";
import { fileURLToPath } from "node:url";
import { expect, test } from "vitest";
import { toLetters } from "../src/lib/fingerspell";

test("bỏ dấu và tách từ", () => {
  expect(toLetters("Đau chân?").join("")).toBe("DAU CHAN");
  expect(toLetters("ありがとう")).toEqual([]);
});

test("mỗi chữ trỏ đúng tệp ảnh của nó, và tệp có thật", () => {
  const root = new URL("../", import.meta.url);
  const entries = [...readFileSync(fileURLToPath(new URL("src/lib/signPhotos.ts", root)), "utf8").matchAll(/^ {2}([A-Z]): require\("\.\.\/\.\.\/(assets\/signs\/(\w)\.jpg)"\)/gm)];
  expect(entries).toHaveLength(21);
  for (const [, letter, path, file] of entries) {
    expect(file.toUpperCase()).toBe(letter);
    expect(existsSync(fileURLToPath(new URL(path, root))), path).toBe(true);
  }
});

import { existsSync } from "node:fs";
import { fileURLToPath } from "node:url";
import { expect, test } from "vitest";
import { toLetters } from "../src/lib/fingerspell";
import { PHOTO_LETTERS, signPhoto } from "../src/lib/signPhotos";

test("bỏ dấu và tách từ", () => {
  expect(toLetters("Đau chân?").join("")).toBe("DAU CHAN");
  expect(toLetters("ありがとう")).toEqual([]);
});

test("chữ nào có ảnh thì tệp ảnh có thật, chữ khác không có ảnh", () => {
  expect(PHOTO_LETTERS).toHaveLength(21);
  for (const letter of PHOTO_LETTERS) expect(existsSync(fileURLToPath(new URL(`../public/${signPhoto(letter)}`, import.meta.url))), letter).toBe(true);
  for (const letter of ["E", " ", ""]) expect(signPhoto(letter)).toBeNull();
});

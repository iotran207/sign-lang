import { expect, test } from "vitest";
import { letterPose, toLetters } from "../src/lib/fingerspell";

test("bỏ dấu và tách từ", () => {
  expect(toLetters("Đau chân?").join("")).toBe("DAU CHAN");
  expect(toLetters("ありがとう")).toEqual([]);
});

test("đủ hình cho 26 chữ, không có hình cho số và dấu cách", () => {
  for (const l of "ABCDEFGHIJKLMNOPQRSTUVWXYZ") expect(letterPose(l), l).toHaveLength(63);
  expect(letterPose("5")).toBeNull();
  expect(letterPose(" ")).toBeNull();
});

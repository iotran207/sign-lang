import { expect, test } from "vitest";
import { findKeys, keys } from "../src/state/keys";

test("nhận ra khoá trong cả đoạn tin nhắn", () => {
  const openai = `sk-proj-${"aB3_-".repeat(10)}`;
  const elevenLabs = `sk_${"0f".repeat(24)}`;
  expect(findKeys(`openai: ${openai}\neleven: ${elevenLabs} nhé`)).toEqual({ openai, elevenLabs });
  expect(findKeys("xin chào sk-ngan")).toEqual({ openai: undefined, elevenLabs: undefined });
});

test("có sẵn giọng đọc khi chưa chọn", () => {
  expect(keys().voice).not.toBe("");
});

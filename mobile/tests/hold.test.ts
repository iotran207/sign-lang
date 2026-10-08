import { expect, test } from "vitest";
import { HoldTracker, WordGapTracker, appendSign, endWord, makeSignLabel } from "../src/lib/hold";

test("chỉ chốt sau khi giữ đủ lâu, mỗi lần giữ một lần", () => {
  const h = new HoldTracker(600, 0.8);
  const a = { label: "A", confidence: 0.9 };
  expect(h.update(a, 0).commit).toBeNull();
  expect(h.update(a, 300).progress).toBeCloseTo(0.5);
  expect(h.update(a, 600).commit).toBe("A");
  expect(h.update(a, 900).commit).toBeNull();
  expect(h.update(null, 950).progress).toBe(0);
  h.update(a, 1000);
  expect(h.update(a, 1600).commit).toBe("A");
});

test("độ tin cậy thấp không chốt", () => {
  const h = new HoldTracker(600, 0.8);
  h.update({ label: "B", confidence: 0.5 }, 0);
  expect(h.update({ label: "B", confidence: 0.5 }, 1000).commit).toBeNull();
});

test("nhãn cho ký hiệu riêng, kể cả câu dài", () => {
  expect(makeSignLabel("xin chào", [])).toBe("XIN_CHAO");
  expect(makeSignLabel("Tôi cần gặp bác sĩ, làm ơn!", [])).toBe("TOI_CAN_GAP_BAC_SI_LAM_ON");
  expect(makeSignLabel("xin chào", ["XIN_CHAO"])).toBe("XIN_CHAO_2");
  expect(makeSignLabel("a", ["A"])).toBe("A_1");
  expect(makeSignLabel("你好", [])).toBe("SIGN");
  expect(makeSignLabel("你好", ["SIGN"])).toBe("SIGN_2");
  expect(makeSignLabel("x".repeat(100), []).length).toBeLessThanOrEqual(40);
});

test("chữ cái nối liền, từ thì cách nhau", () => {
  expect(appendSign("HEL", "L")).toBe("HELL");
  expect(appendSign("HI", "xin chào")).toBe("HI xin chào ");
  expect(appendSign("", "cảm ơn")).toBe("cảm ơn ");
  expect(appendSign("xin chào ", "bạn")).toBe("xin chào bạn ");
});

test("hạ tay đủ lâu thì tách từ đúng một lần", () => {
  const g = new WordGapTracker(900);
  expect(g.update(false, 0)).toBe(false); // chưa từng thấy tay
  g.update(true, 1000);
  expect(g.update(false, 1500)).toBe(false);
  expect(g.update(false, 1900)).toBe(true);
  expect(g.update(false, 3000)).toBe(false);
  g.update(true, 4000);
  expect(g.update(false, 5000)).toBe(true);
});

test("endWord chỉ thêm một dấu cách", () => {
  expect(endWord("")).toBe("");
  expect(endWord("DAU")).toBe("DAU ");
  expect(endWord("DAU ")).toBe("DAU ");
});

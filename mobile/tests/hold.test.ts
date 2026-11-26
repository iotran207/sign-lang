import { expect, test } from "vitest";
import { HoldTracker, PredictionSmoother, WordGapTracker, appendSign, endWord, makeSignLabel } from "../src/lib/hold";

test("chỉ chốt sau khi giữ đủ lâu, mỗi lần giữ một lần", () => {
  const h = new HoldTracker(600, 0.8);
  const a = { label: "A", confidence: 0.9 };
  expect(h.update(a, 0).commit).toBeNull();
  expect(h.update(a, 300).progress).toBeCloseTo(0.5);
  expect(h.update(a, 600).commit).toBe("A");
  expect(h.update(a, 900).commit).toBeNull();
  expect(h.update(null, 1200).progress).toBe(0); // hạ tay lâu hơn vùng đệm
  h.update(a, 1300);
  expect(h.update(a, 1900).commit).toBe("A");
});

test("lệch chữ / mất tay thoáng qua không làm mất tiến độ", () => {
  const h = new HoldTracker(450, 0.75, 200);
  const a = { label: "A", confidence: 0.9 };
  h.update(a, 0);
  h.update(a, 200);
  // 1 khung hình nhận nhầm thành B, 1 khung hình mất tay
  expect(h.update({ label: "B", confidence: 0.9 }, 230).progress).toBeCloseTo(200 / 450);
  expect(h.update(null, 260).commit).toBeNull();
  expect(h.update(a, 300).progress).toBeCloseTo(300 / 450);
  expect(h.update(a, 450).commit).toBe("A");
  // B giữ lâu hơn vùng đệm thì mới đổi
  h.update({ label: "B", confidence: 0.9 }, 500);
  expect(h.update({ label: "B", confidence: 0.9 }, 700).progress).toBe(0);
  expect(h.update({ label: "B", confidence: 0.9 }, 1150).commit).toBe("B");
});

test("làm mượt: một khung hình nhiễu không đổi chữ, chữ mới phải vượt hẳn mới đổi", () => {
  const s = new PredictionSmoother(120, 0.15);
  const A = [0.9, 0.1];
  const B = [0.1, 0.9];
  for (let t = 0; t <= 300; t += 33) s.update(A, t);
  expect(s.update(B, 333)!.index).toBe(0); // 1 khung hình nhiễu
  expect(s.update(A, 366)!.index).toBe(0);
  // ngang nhau → giữ chữ cũ (vùng đệm)
  for (let t = 400; t <= 1000; t += 33) s.update([0.48, 0.52], t);
  expect(s.update([0.48, 0.52], 1033)!.index).toBe(0);
  // B rõ ràng trong ~0,3 s → đổi
  let r = s.update(B, 1066)!;
  for (let t = 1100; t <= 1400; t += 33) r = s.update(B, t)!;
  expect(r.index).toBe(1);
  expect(r.confidence).toBeGreaterThan(0.8);
  expect(s.update(null, 1433)).toBeNull();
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

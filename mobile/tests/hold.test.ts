import { expect, test } from "vitest";
import { HoldTracker, PredictionSmoother, SwipeDetector, WordGapTracker, appendSign, endWord, makeSignLabel } from "../src/lib/hold";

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

test("vuốt ngang nhanh (cả hai chiều) thì xoá đúng một lần; đi chậm hay đi dọc thì không", () => {
  const s = new SwipeDetector(0.25, 600, 700);
  const run = (from: number, to: number, ms: number, t0: number, dy = 0, dropEvery = 0) => {
    const fired: string[] = [];
    let i = 0;
    for (let t = 0; t <= ms; t += 33, i++) {
      const k = t / ms;
      // dropEvery: giả lập MediaPipe mất tay vài khung hình khi vẩy nhanh
      const point = dropEvery && i % dropEvery !== 0 ? null : { x: from + (to - from) * k, y: 0.5 + dy * k };
      const r = s.update(point, t0 + t);
      if (r) fired.push(r);
    }
    return fired;
  };
  expect(run(0.8, 0.3, 300, 0)).toEqual(["left"]);
  expect(run(0.2, 0.8, 300, 1000)).toEqual(["right"]);
  expect(run(0.2, 0.8, 300, 2000, 0, 3)).toEqual(["right"]); // mất tay 2/3 số khung hình vẫn nhận
  expect(run(0.8, 0.3, 2000, 3000)).toEqual([]); // đưa tay chậm
  expect(run(0.6, 0.3, 300, 6000, 0.5)).toEqual([]); // chủ yếu đi dọc
});

test("vừa vuốt xoá xong tay ra khỏi khung thì không chèn dấu cách", () => {
  const g = new WordGapTracker(900);
  g.update(true, 0);
  g.skipNext(100);
  g.update(true, 200);
  expect(g.update(false, 1200)).toBe(false);
  // lần hạ tay sau đó vẫn tách từ bình thường
  g.update(true, 3000);
  expect(g.update(false, 4000)).toBe(true);
});

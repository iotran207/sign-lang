import { readFileSync } from "node:fs";
import { expect, test } from "vitest";
import { clipFeatures, type BodyFrame, type Point } from "../src/lib/bodyFeatures";
import { BodyEncoder, END_MS, MAX_MOTION_MS, MotionMatcher, MotionSegmenter, suggest } from "../src/lib/motion";

const encoder = new BodyEncoder(JSON.parse(readFileSync(new URL("../src/assets/vsl_model.json", import.meta.url), "utf8")));
const ASPECT = 9 / 16;
const STEP = 66; // ~15 hình/giây

// Người giả: tay phải ở (x, y) tính theo bề rộng vai từ giữa hai vai; tay trái buông.
function frame(t: number, x: number, y: number, shift = 0): BodyFrame {
  const w = 0.35;
  const at = (px: number, py: number): Point => [0.5 + shift + px * w, 0.35 + py * w * ASPECT];
  const wrist = at(x, y);
  const hand = Array.from({ length: 21 }, (_, i): Point => [wrist[0] + (i % 5) * 0.01, wrist[1] - i * 0.003]);
  return { t, body: [at(0, -0.7), at(0.5, 0), at(-0.5, 0), at(0.6, 0.8), at(-0.6, 0.8), at(0.6, 1.7), wrist], hands: [null, hand] };
}

const DOWN: Point = [-0.6, 1.7];
// Buông tay → đi qua các điểm trên đường đi → buông tay
function perform(seg: MotionSegmenter, path: (k: number) => Point, start = 0, ms = 1200, shift = 0) {
  const clips: BodyFrame[][] = [];
  const total = 400 + ms + 600;
  for (let t = 0; t <= total; t += STEP) {
    const k = (t - 400) / ms;
    const [x, y] = k >= 0 && k <= 1 ? path(k) : DOWN;
    const done = seg.update(frame(start + t, x, y, shift), start + t, ASPECT);
    if (done) clips.push(done);
  }
  return clips;
}

const forehead = (k: number): Point => [-0.2 - 0.3 * k, -0.8];
const belly = (k: number): Point => [-0.4 + 0.8 * k, 1.0];

test("giơ tay rồi hạ tay cho đúng một đoạn, lần nào cũng vậy", () => {
  const seg = new MotionSegmenter();
  expect(perform(seg, forehead).length).toBe(1);
  expect(perform(seg, belly, 10_000).length).toBe(1);
  expect(seg.recording).toBe(false);
});

test("không cắt khi tay buông, cử động thoáng qua, hoặc giơ quá lâu", () => {
  expect(perform(new MotionSegmenter(), () => DOWN)).toEqual([]);
  expect(perform(new MotionSegmenter(), forehead, 0, 150)).toEqual([]);
  expect(perform(new MotionSegmenter(), forehead, 0, 3 * MAX_MOTION_MS)).toEqual([]);
});

test("mất dấu người thoáng qua không làm đứt đoạn; mất hẳn thì kết thúc", () => {
  const seg = new MotionSegmenter();
  let t = 0;
  for (; t < 600; t += STEP) seg.update(frame(t, -0.3, -0.8), t, ASPECT);
  expect(seg.update(null, t + END_MS / 2, ASPECT)).toBeNull();
  expect(seg.recording).toBe(true);
  expect(seg.update(null, t + END_MS * 2, ASPECT)?.length).toBeGreaterThan(5);
});

test("cùng hình bàn tay, khác vị trí trên người → phân biệt được, dù đứng lệch chỗ", () => {
  const features = (path: (k: number) => Point, shift = 0, ms = 1200) =>
    clipFeatures(perform(new MotionSegmenter(), path, 0, ms, shift)[0], ASPECT);
  const matcher = new MotionMatcher(encoder, [
    { label: "TRAN", embedding: encoder.embed(features(forehead)) },
    { label: "BUNG", embedding: encoder.embed(features(belly)) },
  ]);
  expect(matcher.match(features(forehead, 0.1, 1500))?.label).toBe("TRAN");
  expect(matcher.match(features(belly, -0.1, 900))?.label).toBe("BUNG");
});

// Chất lượng từ chối trên dữ liệu thật đo bằng `train_body.py --eval`; ở đây chỉ kiểm tra logic, bằng bộ mã hoá
// tí hon giữ nguyên đầu vào 2 số và có một từ nền ở hướng [1, 0].
test("giống từ nền hơn ký hiệu đã dạy thì từ chối; chưa dạy gì thì không nhận gì", () => {
  const b64 = (v: number[]) => btoa(String.fromCharCode(...new Uint8Array(Int8Array.from(v).buffer)));
  const tiny = new BodyEncoder({
    id: "test",
    body_feature_version: 1,
    clip: 5,
    mean: [0, 0],
    scale: [1, 1],
    layers: [{ in: 2, out: 2, weights_int8: b64([1, 0, 0, 1]), scale: [1, 1], bias: [0, 0] }],
    background_int8: b64([127, 0]),
  });
  const matcher = new MotionMatcher(tiny, [{ label: "MOI", embedding: [0, 1] }]);
  expect(matcher.match([0.2, 1])?.label).toBe("MOI");
  expect(matcher.match([1, 0.2])).toBeNull();
  expect(new MotionMatcher(tiny, []).match([0, 1])).toBeNull();
});

test("gợi ý: ký hiệu tự dạy đứng trước, từ có sẵn chỉ tự điền khi bỏ xa từ thứ hai, không lặp từ", () => {
  const b64 = (v: number[]) => btoa(String.fromCharCode(...new Uint8Array(Int8Array.from(v).buffer)));
  const identity = b64([1, 0, 0, 1]);
  const model = new BodyEncoder({
    id: "test",
    body_feature_version: 1,
    clip: 10,
    mean: [0, 0],
    scale: [1, 1],
    layers: [{ in: 2, out: 2, weights_int8: identity, scale: [1, 1], bias: [0, 0] }],
    background_int8: b64([127, 0]),
    words: ["chào", "đi"],
    output: { in: 2, out: 2, weights_int8: identity, scale: [1, 1], bias: [0, 0] },
  });
  const none = new MotionMatcher(model, []);
  expect(suggest(model, none, {}, [9.5, 1])).toMatchObject({ options: ["chào", "đi"], autoFill: true });
  expect(suggest(model, none, {}, [8, 1])).toMatchObject({ options: ["chào", "đi"], autoFill: false });
  const taught = new MotionMatcher(model, [{ label: "DI", embedding: [0, 1] }]);
  expect(suggest(model, taught, { DI: "cảm ơn" }, [1, 1.2])).toMatchObject({ options: ["cảm ơn", "đi", "chào"], autoFill: true });
  expect(suggest(model, taught, { DI: "đi" }, [1, 1.2])?.options).toEqual(["đi", "chào"]);
});

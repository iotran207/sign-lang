// Bản TypeScript của training/body_features.py — phải cho ra đúng cùng kết quả (tests/bodyParity.test.ts).
// Biến một động tác (tay giơ lên → hạ xuống) thành vector cố định gồm khung xương thân, hai bàn tay và chuyển động.
export const BODY_FEATURE_VERSION = 1;
// Chỉ số trong 33 điểm của MediaPipe Pose: mũi, vai T/P, khuỷu T/P, cổ tay T/P
export const BODY_POINTS = [0, 11, 12, 13, 14, 15, 16];
export const T = 16;
export const ACTIVE_Y = 1.3;
export const MIN_FRAMES = 4;
const POSE_DIM = 10;
const HAND_DIM = 40;
const FRAME_DIM = POSE_DIM + 2 * HAND_DIM;
export const NUM_BODY_FEATURES = T * FRAME_DIM;

export type Point = [number, number];
export type BodyFrame = {
  t: number; // ms
  body: Point[]; // 7 điểm theo BODY_POINTS
  hands: [Point[] | null, Point[] | null]; // bàn tay ở cổ tay trái / phải của khung xương
};

const median = (values: number[]) => {
  const s = [...values].sort((a, b) => a - b);
  const m = s.length >> 1;
  return s.length % 2 ? s[m] : (s[m - 1] + s[m]) / 2;
};

// Gắn các bàn tay dò được vào cổ tay gần nhất của khung xương (đáng tin hơn nhãn Left/Right của MediaPipe).
export function assignHands(body: Point[], detected: Point[][], aspect: number): BodyFrame["hands"] {
  const dist = (h: Point[], w: Point) => Math.hypot((h[0][0] - w[0]) * aspect, h[0][1] - w[1]);
  const [l, r] = [body[5], body[6]];
  if (detected.length === 0) return [null, null];
  const [a, b] = detected;
  if (!b) return dist(a, r) < dist(a, l) ? [null, a] : [a, null];
  return dist(a, r) + dist(b, l) < dist(a, l) + dist(b, r) ? [b, a] : [a, b];
}

// Có tay nào đang giơ lên không (cổ tay cao hơn ACTIVE_Y lần bề rộng vai, tính từ vai xuống).
export function handsRaised(body: Point[], aspect: number): boolean {
  const width = Math.hypot((body[1][0] - body[2][0]) * aspect, body[1][1] - body[2][1]);
  if (!(width > 1e-6)) return false;
  const shoulderY = (body[1][1] + body[2][1]) / 2;
  return (Math.min(body[5][1], body[6][1]) - shoulderY) / width < ACTIVE_Y;
}

// Nội suy tuyến tính tại các thời điểm grid; ngoài khoảng thì giữ giá trị biên (như np.interp).
function sample(at: number[], rows: number[][], grid: number[]): number[][] {
  let i = 0;
  return grid.map((g) => {
    while (i < at.length - 2 && at[i + 1] <= g) i++;
    const j = Math.min(i + 1, at.length - 1);
    const span = at[j] - at[i];
    const k = span > 0 ? Math.min(Math.max((g - at[i]) / span, 0), 1) : 0;
    return rows[i].map((v, c) => v + k * (rows[j][c] - v));
  });
}

export function clipFeatures(frames: BodyFrame[], aspect: number): Float64Array {
  const width = median(frames.map(({ body: b }) => Math.hypot((b[1][0] - b[2][0]) * aspect, b[1][1] - b[2][1])));
  if (!(width > 1e-6)) throw new Error("không thấy hai vai");
  // mũi, khuỷu T/P, cổ tay T/P so với giữa hai vai, đơn vị = bề rộng vai
  const pose = frames.map(({ body: b }) => {
    const cx = (b[1][0] + b[2][0]) / 2;
    const cy = (b[1][1] + b[2][1]) / 2;
    return [0, 3, 4, 5, 6].flatMap((p) => [((b[p][0] - cx) * aspect) / width, (b[p][1] - cy) / width]);
  });
  const raised = pose.map((p) => Math.min(p[7], p[9]) < ACTIVE_Y);
  const first = raised.indexOf(true);
  const last = raised.lastIndexOf(true);
  if (first < 0 || last - first + 1 < MIN_FRAMES) throw new Error("đoạn quá ngắn hoặc tay chưa giơ lên");

  const part = frames.slice(first, last + 1);
  const times = part.map((f) => f.t);
  const step = (times[times.length - 1] - times[0]) / (T - 1);
  const grid = Array.from({ length: T }, (_, i) => times[0] + i * step);
  const poseT = sample(times, pose.slice(first, last + 1), grid);
  const out = new Float64Array(NUM_BODY_FEATURES);
  poseT.forEach((row, i) => out.set(row, i * FRAME_DIM));

  for (const side of [0, 1] as const) {
    const seen = part.filter((f) => f.hands[side]);
    if (!seen.length) continue;
    const local = seen.map((f) => {
      const h = f.hands[side]!;
      return h.map(([x, y]) => [(x - h[0][0]) * aspect, y - h[0][1]]);
    });
    const size = median(local.map((h) => Math.hypot(h[9][0], h[9][1])));
    if (!(size > 1e-6)) continue;
    const shape = sample(
      seen.map((f) => f.t),
      local.map((h) => h.slice(1).flatMap(([x, y]) => [x / size, y / size])),
      grid,
    );
    shape.forEach((row, i) => {
      if (poseT[i][7 + 2 * side] < ACTIVE_Y) out.set(row, i * FRAME_DIM + POSE_DIM + side * HAND_DIM);
    });
  }
  return out;
}

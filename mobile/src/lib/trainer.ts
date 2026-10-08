// Huấn luyện MLP ngay trên điện thoại (không cần server, không cần TensorFlow).
// Kiến trúc và định dạng xuất giống training/train.py (StandardScaler → ReLU → softmax),
// nên model cá nhân chạy được bằng chính SignClassifier.
import type { ModelJson } from "./classifier";
import { FEATURE_VERSION, NUM_FEATURES, NUM_LANDMARKS } from "./features";

export type TrainOptions = {
  hidden: number; // số nơ-ron lớp ẩn
  epochs: number;
  learningRate: number;
  batchSize: number;
  augment: number; // số bản sao augment cho mỗi mẫu train
  valSplit: number;
  patience: number; // dừng sớm nếu val loss không giảm sau ngần này epoch
  seed: number;
};

export const DEFAULT_TRAIN_OPTIONS: TrainOptions = {
  hidden: 64,
  epochs: 60,
  learningRate: 0.003,
  batchSize: 32,
  augment: 2,
  valSplit: 0.2,
  patience: 8,
  seed: 42,
};

export type EpochStats = { epoch: number; loss: number; valLoss: number; valAcc: number };

export type Confusion = { actual: string; predicted: string; count: number };

export type TrainResult = {
  model: ModelJson;
  history: EpochStats[];
  valAcc: number;
  confusions: Confusion[];
  numTrain: number;
  numVal: number;
};

type Hooks = {
  onEpoch?: (stats: EpochStats) => void;
  shouldStop?: () => boolean;
  // Nhường luồng cho giao diện sau mỗi epoch (React Native không có Web Worker)
  yieldFn?: () => Promise<void>;
};

export function mulberry32(seed: number) {
  let a = seed >>> 0;
  return () => {
    a = (a + 0x6d2b79f5) >>> 0;
    let t = a;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

function gaussian(rand: () => number) {
  const u = Math.max(rand(), 1e-12);
  return Math.sqrt(-2 * Math.log(u)) * Math.cos(2 * Math.PI * rand());
}

// Giống augment() trong train.py: xoay nhẹ quanh cổ tay, thêm nhiễu, chuẩn hoá lại.
export function augmentSample(x: ArrayLike<number>, rand: () => number): Float64Array {
  const out = new Float64Array(NUM_FEATURES);
  const angle = (rand() * 2 - 1) * (Math.PI / 12);
  const cos = Math.cos(angle);
  const sin = Math.sin(angle);
  for (let i = 0; i < NUM_LANDMARKS; i++) {
    const px = x[i * 3];
    const py = x[i * 3 + 1];
    out[i * 3] = cos * px - sin * py + gaussian(rand) * 0.015;
    out[i * 3 + 1] = sin * px + cos * py + gaussian(rand) * 0.015;
    out[i * 3 + 2] = x[i * 3 + 2] + gaussian(rand) * 0.015;
  }
  const w = [out[0], out[1], out[2]];
  let scale = 0;
  for (let i = 0; i < NUM_FEATURES; i++) {
    out[i] -= w[i % 3];
    scale = Math.max(scale, Math.abs(out[i]));
  }
  if (scale > 1e-9) for (let i = 0; i < NUM_FEATURES; i++) out[i] /= scale;
  return out;
}

// Chia train/val theo từng nhãn để nhãn nào cũng có mặt ở cả hai tập.
function stratifiedSplit(y: number[], valSplit: number, rand: () => number) {
  const byClass = new Map<number, number[]>();
  y.forEach((c, i) => {
    if (!byClass.has(c)) byClass.set(c, []);
    byClass.get(c)!.push(i);
  });
  const train: number[] = [];
  const val: number[] = [];
  for (const idx of byClass.values()) {
    shuffle(idx, rand);
    const nVal = idx.length >= 5 ? Math.max(1, Math.round(idx.length * valSplit)) : 0;
    val.push(...idx.slice(0, nVal));
    train.push(...idx.slice(nVal));
  }
  return { train, val };
}

function shuffle<T>(arr: T[], rand: () => number) {
  for (let i = arr.length - 1; i > 0; i--) {
    const j = Math.floor(rand() * (i + 1));
    [arr[i], arr[j]] = [arr[j], arr[i]];
  }
  return arr;
}

// Mạng 2 lớp: D → H (ReLU) → C (softmax). Trọng số lưu dạng mảng phẳng [in * out].
class Net {
  D: number;
  H: number;
  C: number;
  W1: Float64Array;
  b1: Float64Array;
  W2: Float64Array;
  b2: Float64Array;

  constructor(D: number, H: number, C: number, rand: () => number) {
    this.D = D;
    this.H = H;
    this.C = C;
    // Khởi tạo He cho ReLU, Glorot cho lớp ra
    this.W1 = Float64Array.from({ length: D * H }, () => gaussian(rand) * Math.sqrt(2 / D));
    this.b1 = new Float64Array(H);
    this.W2 = Float64Array.from({ length: H * C }, () => gaussian(rand) * Math.sqrt(2 / (H + C)));
    this.b2 = new Float64Array(C);
  }

  params() {
    return [this.W1, this.b1, this.W2, this.b2];
  }

  clone() {
    return this.params().map((p) => p.slice());
  }

  restore(saved: Float64Array[]) {
    this.params().forEach((p, i) => p.set(saved[i]));
  }

  // Trả về xác suất (C) và lưu lớp ẩn vào h (H).
  forward(x: ArrayLike<number>, h: Float64Array, p: Float64Array) {
    const { D, H, C, W1, b1, W2, b2 } = this;
    for (let j = 0; j < H; j++) h[j] = b1[j];
    for (let i = 0; i < D; i++) {
      const xi = x[i];
      if (xi === 0) continue;
      const off = i * H;
      for (let j = 0; j < H; j++) h[j] += xi * W1[off + j];
    }
    for (let j = 0; j < H; j++) if (h[j] < 0) h[j] = 0;
    for (let k = 0; k < C; k++) p[k] = b2[k];
    for (let j = 0; j < H; j++) {
      const hj = h[j];
      if (hj === 0) continue;
      const off = j * C;
      for (let k = 0; k < C; k++) p[k] += hj * W2[off + k];
    }
    let max = -Infinity;
    for (let k = 0; k < C; k++) max = Math.max(max, p[k]);
    let sum = 0;
    for (let k = 0; k < C; k++) sum += p[k] = Math.exp(p[k] - max);
    for (let k = 0; k < C; k++) p[k] /= sum;
  }
}

class Adam {
  lr: number;
  t = 0;
  m: Float64Array[];
  v: Float64Array[];

  constructor(params: Float64Array[], lr: number) {
    this.lr = lr;
    this.m = params.map((p) => new Float64Array(p.length));
    this.v = params.map((p) => new Float64Array(p.length));
  }

  step(params: Float64Array[], grads: Float64Array[]) {
    this.t++;
    const b1 = 0.9;
    const b2 = 0.999;
    const c1 = 1 - b1 ** this.t;
    const c2 = 1 - b2 ** this.t;
    params.forEach((p, n) => {
      const g = grads[n];
      const m = this.m[n];
      const v = this.v[n];
      for (let i = 0; i < p.length; i++) {
        m[i] = b1 * m[i] + (1 - b1) * g[i];
        v[i] = b2 * v[i] + (1 - b2) * g[i] * g[i];
        p[i] -= (this.lr * (m[i] / c1)) / (Math.sqrt(v[i] / c2) + 1e-8);
      }
    });
  }
}

const L2 = 1e-4;

export async function trainModel(
  samples: { label: string; features: ArrayLike<number> }[],
  display: Record<string, string> = {},
  options: Partial<TrainOptions> = {},
  hooks: Hooks = {},
): Promise<TrainResult> {
  const opt = { ...DEFAULT_TRAIN_OPTIONS, ...options };
  const labels = [...new Set(samples.map((s) => s.label))].sort();
  if (labels.length < 2) throw new Error("Cần ít nhất 2 ký hiệu để huấn luyện");
  const classOf = new Map(labels.map((l, i) => [l, i]));
  const rand = mulberry32(opt.seed);
  const yAll = samples.map((s) => classOf.get(s.label)!);
  const { train, val } = stratifiedSplit(yAll, opt.valSplit, rand);

  // Tập train sau augment
  const X: Float64Array[] = [];
  const Y: number[] = [];
  for (const i of train) {
    X.push(Float64Array.from(samples[i].features));
    Y.push(yAll[i]);
    for (let c = 0; c < opt.augment; c++) {
      X.push(augmentSample(samples[i].features, rand));
      Y.push(yAll[i]);
    }
  }
  const Xv = val.map((i) => Float64Array.from(samples[i].features));
  const Yv = val.map((i) => yAll[i]);

  // StandardScaler
  const D = NUM_FEATURES;
  const mean = new Float64Array(D);
  const scale = new Float64Array(D);
  for (const x of X) for (let i = 0; i < D; i++) mean[i] += x[i] / X.length;
  for (const x of X) for (let i = 0; i < D; i++) scale[i] += (x[i] - mean[i]) ** 2 / X.length;
  for (let i = 0; i < D; i++) scale[i] = Math.sqrt(scale[i]) || 1;
  const standardize = (x: Float64Array) => x.map((v, i) => (v - mean[i]) / scale[i]);
  const Xs = X.map(standardize);
  const Xvs = Xv.map(standardize);

  const C = labels.length;
  const H = opt.hidden;
  const net = new Net(D, H, C, rand);
  const adam = new Adam(net.params(), opt.learningRate);
  const grads = net.params().map((p) => new Float64Array(p.length));
  const h = new Float64Array(H);
  const p = new Float64Array(C);
  const dh = new Float64Array(H);
  const order = Xs.map((_, i) => i);

  const evaluate = (xs: Float64Array[], ys: number[]) => {
    let loss = 0;
    let correct = 0;
    const preds: number[] = [];
    xs.forEach((x, n) => {
      net.forward(x, h, p);
      loss -= Math.log(Math.max(p[ys[n]], 1e-12));
      let best = 0;
      for (let k = 1; k < C; k++) if (p[k] > p[best]) best = k;
      preds.push(best);
      if (best === ys[n]) correct++;
    });
    return { loss: loss / Math.max(xs.length, 1), acc: correct / Math.max(xs.length, 1), preds };
  };

  const history: EpochStats[] = [];
  let best = { valLoss: Infinity, weights: net.clone() };
  let sinceBest = 0;

  for (let epoch = 1; epoch <= opt.epochs; epoch++) {
    if (hooks.shouldStop?.()) break;
    shuffle(order, rand);
    let epochLoss = 0;
    for (let start = 0; start < order.length; start += opt.batchSize) {
      const batch = order.slice(start, start + opt.batchSize);
      grads.forEach((g) => g.fill(0));
      const [gW1, gb1, gW2, gb2] = grads;
      for (const n of batch) {
        const x = Xs[n];
        net.forward(x, h, p);
        epochLoss -= Math.log(Math.max(p[Y[n]], 1e-12));
        p[Y[n]] -= 1; // dL/dlogits = p - onehot
        dh.fill(0);
        for (let j = 0; j < H; j++) {
          const hj = h[j];
          const off = j * C;
          for (let k = 0; k < C; k++) {
            if (hj !== 0) gW2[off + k] += hj * p[k];
            dh[j] += net.W2[off + k] * p[k];
          }
        }
        for (let k = 0; k < C; k++) gb2[k] += p[k];
        for (let j = 0; j < H; j++) if (h[j] <= 0) dh[j] = 0;
        for (let i = 0; i < D; i++) {
          const xi = x[i];
          if (xi === 0) continue;
          const off = i * H;
          for (let j = 0; j < H; j++) gW1[off + j] += xi * dh[j];
        }
        for (let j = 0; j < H; j++) gb1[j] += dh[j];
      }
      const inv = 1 / batch.length;
      grads.forEach((g) => {
        for (let i = 0; i < g.length; i++) g[i] *= inv;
      });
      for (let i = 0; i < gW1.length; i++) gW1[i] += L2 * net.W1[i];
      for (let i = 0; i < gW2.length; i++) gW2[i] += L2 * net.W2[i];
      adam.step(net.params(), grads);
    }

    // Không có tập val (quá ít mẫu) thì theo dõi chính loss train
    const v = Xvs.length ? evaluate(Xvs, Yv) : evaluate(Xs, Y);
    const stats = { epoch, loss: epochLoss / order.length, valLoss: v.loss, valAcc: v.acc };
    history.push(stats);
    hooks.onEpoch?.(stats);
    if (v.loss < best.valLoss - 1e-4) {
      best = { valLoss: v.loss, weights: net.clone() };
      sinceBest = 0;
    } else if (++sinceBest >= opt.patience) {
      break;
    }
    if (hooks.yieldFn) await hooks.yieldFn();
  }

  net.restore(best.weights);
  const final = Xvs.length ? evaluate(Xvs, Yv) : evaluate(Xs, Y);
  const confusionCounts = new Map<string, number>();
  (Xvs.length ? Yv : Y).forEach((actual, n) => {
    const predicted = final.preds[n];
    if (actual === predicted) return;
    const key = `${labels[actual]}\u0000${labels[predicted]}`;
    confusionCounts.set(key, (confusionCounts.get(key) ?? 0) + 1);
  });
  const confusions = [...confusionCounts]
    .map(([key, count]) => {
      const [actual, predicted] = key.split("\u0000");
      return { actual, predicted, count };
    })
    .sort((a, b) => b.count - a.count)
    .slice(0, 5);

  const round = (v: number) => Math.round(v * 1e6) / 1e6;
  const toMatrix = (flat: Float64Array, rows: number, cols: number) =>
    Array.from({ length: rows }, (_, r) => Array.from(flat.subarray(r * cols, (r + 1) * cols), round));

  const usedDisplay = Object.fromEntries(labels.filter((l) => display[l]).map((l) => [l, display[l]]));
  const model: ModelJson = {
    feature_version: FEATURE_VERSION,
    labels,
    mean: Array.from(mean, round),
    scale: Array.from(scale, round),
    hidden_activation: "relu",
    output_activation: "softmax",
    layers: [
      { weights: toMatrix(net.W1, D, H), bias: Array.from(net.b1, round) },
      { weights: toMatrix(net.W2, H, C), bias: Array.from(net.b2, round) },
    ],
    display: usedDisplay,
  };
  return { model, history, valAcc: final.acc, confusions, numTrain: X.length, numVal: Xv.length };
}

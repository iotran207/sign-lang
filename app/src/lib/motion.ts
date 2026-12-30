// Nhận diện ký hiệu ĐỘNG (dùng cả thân người): cắt đoạn → mạng train sẵn (training/train_vsl.py) → vài gợi ý.
// Mạng nhận sẵn các từ VSL ở lớp cuối; lớp ẩn là "dấu vân tay" để so với ký hiệu người dùng tự dạy
// (dạy ký hiệu mới chỉ là lưu vài mẫu, không phải train lại).
import { BODY_FEATURE_VERSION, handsRaised, type BodyFrame } from "./bodyFeatures";

export type EncoderJson = {
  id: string;
  body_feature_version: number;
  clip: number;
  mean: number[];
  scale: number[];
  background_int8: string; // dấu vân tay của các từ nền, mỗi từ một hàng
  layers: LayerJson[];
  // Các từ nhận sẵn và lớp phân loại của chúng
  words?: string[];
  output?: LayerJson;
};

type LayerJson = { in: number; out: number; weights_int8: string; scale: number[]; bias: number[] };
type Layer = { out: number; w: Int8Array; scale: number[]; bias: number[] };

function normalize(v: Float64Array): Float64Array {
  let sum = 0;
  for (const x of v) sum += x * x;
  const n = Math.max(Math.sqrt(sum), 1e-9);
  return v.map((x) => x / n);
}

const decodeInt8 = (b64: string) => Int8Array.from(atob(b64), (c) => c.charCodeAt(0));

const dot = (a: ArrayLike<number>, b: ArrayLike<number>) => {
  let sum = 0;
  for (let i = 0; i < a.length; i++) sum += a[i] * b[i];
  return sum;
};

const unpack = (l: LayerJson): Layer => ({ out: l.out, w: decodeInt8(l.weights_int8), scale: l.scale, bias: l.bias });

function dense(h: Float64Array, { out, w, scale, bias }: Layer): Float64Array {
  const next = new Float64Array(out);
  for (let i = 0; i < h.length; i++) {
    const hi = h[i];
    if (hi === 0) continue;
    const off = i * out;
    for (let j = 0; j < out; j++) next[j] += hi * w[off + j];
  }
  return next.map((v, j) => v * scale[j] + bias[j]);
}

export class BodyEncoder {
  private background: Float64Array[];
  private layers: Layer[];
  private output: Layer | null;

  readonly words: string[];
  readonly id: string;

  constructor(private model: EncoderJson) {
    if (model.body_feature_version !== BODY_FEATURE_VERSION) throw new Error("bộ mã hoá động tác khác phiên bản đặc trưng");
    this.id = model.id;
    this.layers = model.layers.map(unpack);
    this.words = model.words ?? [];
    this.output = model.output ? unpack(model.output) : null;
    const size = this.layers[this.layers.length - 1].out;
    const back = decodeInt8(model.background_int8);
    this.background = Array.from({ length: back.length / size }, (_, i) =>
      normalize(Float64Array.from(back.subarray(i * size, (i + 1) * size))),
    );
  }

  private hidden(features: ArrayLike<number>): Float64Array {
    const { mean, scale, clip } = this.model;
    let h = Float64Array.from(features, (v, i) => Math.min(Math.max((v - mean[i]) / scale[i], -clip), clip));
    for (const layer of this.layers) h = dense(h, layer).map((v) => Math.max(v, 0));
    return h;
  }

  // Trả về "dấu vân tay" dài 1 của động tác.
  embed(features: ArrayLike<number>): Float64Array {
    return normalize(this.hidden(features));
  }

  // Xác suất từng từ trong words (rỗng nếu model không có từ sẵn).
  wordProbs(features: ArrayLike<number>): Float64Array {
    if (!this.output) return new Float64Array(0);
    const z = dense(this.hidden(features), this.output);
    const max = z.reduce((m, v) => Math.max(m, v), -Infinity);
    const e = z.map((v) => Math.exp(v - max));
    const sum = e.reduce((m, v) => m + v, 0);
    return e.map((v) => v / sum);
  }

  // Độ giống với từ nền gần nhất: động tác đã dạy phải giống hơn mức này mới được nhận.
  backgroundSimilarity(embedding: ArrayLike<number>): number {
    return Math.max(...this.background.map((b) => dot(b, embedding)));
  }
}

export type MotionMatch = { label: string; similarity: number };

export class MotionMatcher {
  private prototypes: { label: string; v: Float64Array }[];

  constructor(
    private encoder: BodyEncoder,
    samples: { label: string; embedding: ArrayLike<number> }[],
  ) {
    const sums = new Map<string, Float64Array>();
    for (const s of samples) {
      const sum = sums.get(s.label) ?? new Float64Array(s.embedding.length);
      for (let i = 0; i < sum.length; i++) sum[i] += s.embedding[i];
      sums.set(s.label, sum);
    }
    this.prototypes = [...sums].map(([label, v]) => ({ label, v: normalize(v) }));
  }

  // Ký hiệu đã dạy giống nhất, hoặc null nếu động tác giống một từ nền hơn (tức là chưa được dạy).
  match(features: ArrayLike<number>): MotionMatch | null {
    const e = this.encoder.embed(features);
    let best: MotionMatch | null = null;
    for (const { label, v } of this.prototypes) {
      const similarity = dot(v, e);
      if (!best || similarity > best.similarity) best = { label, similarity };
    }
    return best && best.similarity > this.encoder.backgroundSimilarity(e) ? best : null;
  }
}

// ---------- Gợi ý ----------
export const MAX_SUGGESTIONS = 3;
// Tự điền chỉ khi từ đứng đầu bỏ xa từ thứ hai ngần này (ln p1/p2), còn lại thì hỏi. Không dùng ngưỡng xác suất:
// với động tác chưa học, mạng vẫn hay cho > 90% (số liệu: training/REPORT_VSL.md).
export const AUTO_FILL_MARGIN = 8;

export type Suggestions = { options: string[]; autoFill: boolean };

// Gộp ký hiệu tự dạy với từ có sẵn thành vài lựa chọn, chắc nhất đứng đầu.
// Ký hiệu tự dạy chỉ được nhận khi giống hơn mọi từ nền, nên khi đã nhận thì ưu tiên hơn từ có sẵn.
export function suggest(
  encoder: BodyEncoder,
  features: ArrayLike<number>,
  taught?: { matcher: MotionMatcher; display: Record<string, string> },
): Suggestions | null {
  const probs = encoder.wordProbs(features);
  const best = Array.from(probs.keys())
    .sort((a, b) => probs[b] - probs[a])
    .slice(0, MAX_SUGGESTIONS);
  const own = taught?.matcher.match(features);
  const mine = own && taught?.display[own.label];
  const words = best.map((i) => encoder.words[i]);
  const options = [...new Set(mine ? [mine, ...words] : words)].slice(0, MAX_SUGGESTIONS);
  if (!options.length) return null;
  return { options, autoFill: !!mine || Math.log(probs[best[0]] / probs[best[1]]) >= AUTO_FILL_MARGIN };
}

// ---------- Cắt đoạn ----------
export const END_MS = 350; // tay hạ xuống lâu hơn mức này thì kết thúc động tác
export const MIN_MOTION_MS = 300;
export const MAX_MOTION_MS = 8000; // giơ tay lâu hơn thế thì không phải một ký hiệu → bỏ, chờ hạ tay

// Tự cắt luồng khung hình thành từng động tác: bắt đầu khi giơ tay, kết thúc khi hạ tay — không cần bấm nút.
export class MotionSegmenter {
  private frames: BodyFrame[] = [];
  private lastRaised = 0;
  private tooLong = false;

  get recording() {
    return this.frames.length > 0 && !this.tooLong;
  }

  reset() {
    this.frames = [];
    this.tooLong = false;
  }

  // frame = null: không thấy người. Trả về cả đoạn đúng một lần, khi động tác vừa xong.
  update(frame: BodyFrame | null, now: number, aspect: number): BodyFrame[] | null {
    const raised = !!frame && handsRaised(frame.body, aspect);
    if (raised) {
      this.lastRaised = now;
      this.frames.push(frame);
      if (now - this.frames[0].t > MAX_MOTION_MS) {
        this.tooLong = true;
        this.frames = [frame]; // giữ một khung để biết tay vẫn đang giơ, không tích thêm bộ nhớ
      }
      return null;
    }
    if (!this.frames.length || now - this.lastRaised < END_MS) return null;
    const done = this.frames;
    const ok = !this.tooLong && this.lastRaised - done[0].t >= MIN_MOTION_MS;
    this.reset();
    return ok ? done : null;
  }
}

// Làm mượt dự đoán theo thời gian để tay hơi lệch không làm chữ nhảy:
// 1) trung bình trượt (EMA) xác suất qua vài khung hình gần nhất, tính theo ms nên không phụ thuộc tốc độ máy;
// 2) có "vùng đệm": chữ đang hiện chỉ bị thay khi chữ khác vượt hẳn nó một khoảng SWITCH_MARGIN.
export const SMOOTH_TAU_MS = 120;
export const SWITCH_MARGIN = 0.15;

export class PredictionSmoother {
  private probs: number[] | null = null;
  private last = 0;
  private current = -1;

  constructor(
    private tauMs = SMOOTH_TAU_MS,
    private margin = SWITCH_MARGIN,
  ) {}

  // probs: xác suất của khung hình này (null = không thấy tay → xoá lịch sử).
  // Trả về chỉ số nhãn đang hiện và độ tin cậy đã làm mượt của nó.
  update(probs: number[] | null, now: number): { index: number; confidence: number } | null {
    if (!probs) {
      this.probs = null;
      this.current = -1;
      return null;
    }
    if (!this.probs || this.probs.length !== probs.length) {
      this.probs = probs.slice();
    } else {
      const alpha = 1 - Math.exp(-Math.max(now - this.last, 0) / this.tauMs);
      for (let i = 0; i < probs.length; i++) this.probs[i] += alpha * (probs[i] - this.probs[i]);
    }
    this.last = now;
    let best = 0;
    for (let i = 1; i < this.probs.length; i++) if (this.probs[i] > this.probs[best]) best = i;
    if (this.current < 0 || this.current >= this.probs.length || this.probs[best] > this.probs[this.current] + this.margin) {
      this.current = best;
    }
    return { index: this.current, confidence: this.probs[this.current] };
  }
}

// Vuốt tay nhanh từ phải sang trái (theo hình người dùng thấy trên màn hình) = xoá một ký tự.
// x, y: vị trí cổ tay trên màn hình, 0..1 theo chiều rộng/cao khung hình (đã tính lật gương camera trước).
// Phải đi đủ xa (SWIPE_MIN_DIST bề ngang) trong thời gian ngắn và chủ yếu theo chiều ngang,
// để đưa tay vào khung chậm rãi hay đổi chữ không bị nhầm thành vuốt.
// Nhận cả hai chiều (trái→phải và phải→trái) vì mỗi người hình dung "vuốt" một kiểu.
// Vẩy nhanh thì hình nhoè, MediaPipe hay mất tay vài khung hình — chỉ bỏ điểm theo thời gian,
// không xoá quãng đường đã đi khi mất tay thoáng qua.
export const SWIPE_MIN_DIST = 0.25;
export const SWIPE_MAX_MS = 600;
export const SWIPE_COOLDOWN_MS = 700;

export type SwipeDirection = "left" | "right";

export class SwipeDetector {
  private points: { x: number; y: number; t: number }[] = [];
  private lastFire = -Infinity;

  constructor(
    private minDist = SWIPE_MIN_DIST,
    private maxMs = SWIPE_MAX_MS,
    private cooldownMs = SWIPE_COOLDOWN_MS,
  ) {}

  // Trả về chiều vuốt đúng một lần cho mỗi cú vuốt ngang, còn lại null.
  update(point: { x: number; y: number } | null, now: number): SwipeDirection | null {
    while (this.points.length && now - this.points[0].t > this.maxMs) this.points.shift();
    if (!point) return null;
    this.points.push({ ...point, t: now });
    if (now - this.lastFire < this.cooldownMs) return null;
    for (const p of this.points) {
      const dx = point.x - p.x;
      if (Math.abs(dx) >= this.minDist && Math.abs(point.y - p.y) <= Math.abs(dx) * 0.6) {
        this.lastFire = now;
        this.points = [];
        return dx < 0 ? "left" : "right";
      }
    }
    return null;
  }
}

// Chỉ chốt ký hiệu khi nó được giữ ổn định đủ lâu với độ tin cậy cao.
// Mỗi lần giữ chỉ chốt một lần; muốn gõ chữ lặp (LL) thì hạ tay rồi giơ lại.
// Lệch nhãn/mất tay thoáng qua (< GRACE_MS) không làm mất tiến độ đang giữ.
export const MIN_CONFIDENCE = 0.75;
export const HOLD_MS = 450;
export const GRACE_MS = 200;

export class HoldTracker {
  private label: string | null = null;
  private since = 0;
  private lastMatch = 0;
  private committed = false;

  constructor(
    private holdMs = HOLD_MS,
    private minConfidence = MIN_CONFIDENCE,
    private graceMs = GRACE_MS,
  ) {}

  // Trả về tiến độ 0..1 và nhãn vừa được chốt (nếu có) ở khung hình này.
  update(pred: { label: string; confidence: number } | null, now: number): { progress: number; commit: string | null } {
    const label = pred && pred.confidence >= this.minConfidence ? pred.label : null;
    if (label === this.label) {
      this.lastMatch = now;
    } else if (this.label !== null && now - this.lastMatch < this.graceMs) {
      // Nhiễu thoáng qua: giữ nguyên chữ đang giữ, tạm dừng tiến độ.
      return { progress: Math.min((this.lastMatch - this.since) / this.holdMs, 1), commit: null };
    } else {
      this.label = label;
      this.since = now;
      this.lastMatch = now;
      this.committed = false;
    }
    const progress = label ? Math.min((now - this.since) / this.holdMs, 1) : 0;
    if (progress >= 1 && !this.committed) {
      this.committed = true;
      return { progress, commit: label };
    }
    return { progress, commit: null };
  }
}

export const MAX_SIGN_TEXT = 120;
const MAX_LABEL = 40;

// Tạo nhãn nội bộ (không dấu, IN_HOA, nối bằng _) cho ký hiệu riêng từ chữ hiển thị — có thể là
// cả câu dài. Nhãn không trùng chữ cái gốc A–Z hay nhãn đã có; chữ không phải Latin thì dùng SIGN_n.
export function makeSignLabel(display: string, existing: Iterable<string>): string {
  const taken = new Set(existing);
  const base =
    display
      .toLowerCase()
      .normalize("NFD")
      .replace(/[̀-ͯ]/g, "")
      .replace(/đ/g, "d")
      .replace(/[^a-z0-9]+/g, "_")
      .replace(/^_+|_+$/g, "")
      .toUpperCase()
      .slice(0, MAX_LABEL)
      .replace(/_+$/, "") || "SIGN";
  let label = base.length === 1 ? `${base}_1` : base; // tránh trùng chữ cái gốc
  for (let n = 2; taken.has(label); n++) label = `${base}_${n}`;
  return label;
}

// Thêm ký hiệu vừa chốt vào văn bản: chữ cái nối liền, ký hiệu dạng từ thì cách bằng dấu cách.
export function appendSign(text: string, display: string): string {
  if ([...display].length <= 1) return text + display;
  const sep = text && !text.endsWith(" ") ? " " : "";
  return `${text}${sep}${display} `;
}

// Hạ tay (không thấy bàn tay) một lúc sau khi đã đánh vần → tự thêm dấu cách để tách từ,
// nên không cần nút dấu cách. Chỉ thêm một lần cho mỗi lần hạ tay.
export const WORD_GAP_MS = 900;

export class WordGapTracker {
  private lastSeen = 0;
  private fired = true;

  constructor(private gapMs = WORD_GAP_MS) {}

  private skipUntil = 0;

  // Vừa vuốt xoá xong thì tay thường ra khỏi khung — đừng coi đó là hạ tay để chèn dấu cách.
  skipNext(now: number, forMs = 1500) {
    this.skipUntil = now + forMs;
  }

  // Trả về true đúng một lần khi tay biến mất đủ lâu kể từ lần cuối nhìn thấy.
  update(handVisible: boolean, now: number): boolean {
    if (handVisible) {
      this.lastSeen = now;
      this.fired = false;
      return false;
    }
    if (this.fired || now - this.lastSeen < this.gapMs) return false;
    this.fired = true;
    return this.lastSeen >= this.skipUntil;
  }
}

// Thêm dấu cách cuối câu nháp nếu cần (không thêm vào chuỗi rỗng hoặc đã có dấu cách).
export function endWord(text: string): string {
  return text && !text.endsWith(" ") ? `${text} ` : text;
}

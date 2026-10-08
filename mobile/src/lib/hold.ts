// Chỉ chốt ký hiệu khi nó được giữ ổn định đủ lâu với độ tin cậy cao.
// Mỗi lần giữ chỉ chốt một lần; muốn gõ chữ lặp (LL) thì hạ tay rồi giơ lại.
export const MIN_CONFIDENCE = 0.8;
export const HOLD_MS = 600;

export class HoldTracker {
  private label: string | null = null;
  private since = 0;
  private committed = false;

  constructor(
    private holdMs = HOLD_MS,
    private minConfidence = MIN_CONFIDENCE,
  ) {}

  // Trả về tiến độ 0..1 và nhãn vừa được chốt (nếu có) ở khung hình này.
  update(pred: { label: string; confidence: number } | null, now: number): { progress: number; commit: string | null } {
    const label = pred && pred.confidence >= this.minConfidence ? pred.label : null;
    if (label !== this.label) {
      this.label = label;
      this.since = now;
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

  // Trả về true đúng một lần khi tay biến mất đủ lâu kể từ lần cuối nhìn thấy.
  update(handVisible: boolean, now: number): boolean {
    if (handVisible) {
      this.lastSeen = now;
      this.fired = false;
      return false;
    }
    if (this.fired || now - this.lastSeen < this.gapMs) return false;
    this.fired = true;
    return true;
  }
}

// Thêm dấu cách cuối câu nháp nếu cần (không thêm vào chuỗi rỗng hoặc đã có dấu cách).
export function endWord(text: string): string {
  return text && !text.endsWith(" ") ? `${text} ` : text;
}

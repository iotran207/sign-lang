// Nhận tiếng vỗ tay 2 lần từ micro (chạy trên máy, âm thanh không được ghi lại hay gửi đi đâu).
// WebView chỉ gửi về độ lớn (đỉnh, RMS) của từng khối âm thanh ~20 ms; logic nằm ở đây để viết test được.
// Tiếng vỗ tay: bật lên đột ngột, to hơn hẳn tiếng nền, rồi tắt nhanh (< ~120 ms).
// Tiếng nói/nhạc kéo dài nên bị loại. Hai tiếng vỗ cách nhau 150–800 ms = "vỗ 2 lần".

export type AudioBlock = { peak: number; rms: number };

export const CLAP_MIN_PEAK = 0.2; // biên độ tối thiểu (0..1)
export const CLAP_OVER_NOISE = 6; // phải to gấp ngần này lần tiếng nền
export const CLAP_DECAY_MS = 120; // sau ngần này phải tắt bớt, nếu không thì là tiếng kéo dài
export const DOUBLE_MIN_MS = 150;
export const DOUBLE_MAX_MS = 800;
export const CLAP_COOLDOWN_MS = 1500;

export class ClapDetector {
  private noise = 0.01; // RMS tiếng nền, cập nhật chậm khi yên tĩnh
  private prevRms = 0;
  private candidate: { t: number; rms: number } | null = null;
  private lastClap = -Infinity;
  private lastFire = -Infinity;

  // t: thời điểm khối (ms). Trả về true đúng một lần khi nghe đủ 2 tiếng vỗ liên tiếp.
  update(block: AudioBlock, t: number): boolean {
    let fired = false;

    // Xác nhận/loại ứng viên: sau CLAP_DECAY_MS mà vẫn còn to thì là tiếng kéo dài.
    if (this.candidate) {
      const age = t - this.candidate.t;
      if (age > 40 && block.rms > this.candidate.rms * 0.5) {
        this.candidate = null; // không tắt nhanh → không phải vỗ tay
      } else if (age >= CLAP_DECAY_MS) {
        const clapAt = this.candidate.t;
        this.candidate = null;
        const gap = clapAt - this.lastClap;
        if (gap >= DOUBLE_MIN_MS && gap <= DOUBLE_MAX_MS && clapAt - this.lastFire > CLAP_COOLDOWN_MS) {
          this.lastFire = clapAt;
          this.lastClap = -Infinity;
          fired = true;
        } else {
          this.lastClap = clapAt;
        }
      }
    }

    const loud =
      block.peak >= CLAP_MIN_PEAK &&
      block.rms >= this.noise * CLAP_OVER_NOISE &&
      block.rms >= this.prevRms * 2; // bật lên đột ngột
    if (loud && !this.candidate) this.candidate = { t, rms: block.rms };

    // Tiếng nền: học nhanh từ khối yên tĩnh, rất chậm từ khối ồn (môi trường ồn dần lên), bỏ qua chính tiếng vỗ.
    if (!loud && !this.candidate) {
      const rate = block.rms < this.noise * 3 ? 0.05 : 0.005;
      this.noise += rate * (Math.max(block.rms, 0.002) - this.noise);
    }
    this.prevRms = block.rms;
    return fired;
  }
}

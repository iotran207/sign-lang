// Văn bản → hình bàn tay đánh vần ASL, lấy từ chính các mẫu landmark đi kèm app.
import baseSamplesJson from "../assets/base_samples.json";
import { foldVietnamese } from "../memory/retrieve";

const SAMPLES = baseSamplesJson.samples as Record<string, number[][]>;

// Bỏ dấu, viết hoa; giữ dấu cách để tách từ. "Đau chân" → ["D","A","U"," ","C","H","A","N"].
export function toLetters(text: string): string[] {
  return [...foldVietnamese(text).toUpperCase()];
}

const poses = new Map<string, number[]>();

// 63 số (21 điểm x, y, z) của mẫu gần mọi mẫu khác nhất (medoid) nên không dính mẫu lạ; null nếu không phải A–Z.
// J và Z vốn có chuyển động, ở đây chỉ là một khung hình tĩnh.
export function letterPose(letter: string): number[] | null {
  const samples = SAMPLES[letter];
  if (!samples?.length) return null;
  let pose = poses.get(letter);
  if (!pose) {
    let best = Infinity;
    for (const a of samples) {
      let total = 0;
      for (const b of samples) total += Math.sqrt(a.reduce((s, v, i) => s + (v - b[i]) ** 2, 0));
      if (total < best) {
        best = total;
        pose = a;
      }
    }
    poses.set(letter, pose!);
  }
  return pose!;
}

// Từ linh vật ký được (mascot/export_signs.py). Tệp nặng khoảng 600 KB nên chỉ tải khi cần xem ký hiệu.
import type { Clip } from "../scene/signer";

type SignsJson = { fps: number; unit: number; signs: Record<string, string> };
const JOINTS = 22; // khuỷu và 21 điểm bàn tay
const FACE: Record<string, Clip["face"]> = { "xin lỗi": "sad", "ốm đau": "sad", "đau bụng": "sad", "mệt mỏi": "sad", "từ chối": "sad", "giận dữ": "sad", chào: "happy", "vui mừng": "happy" };

let loading: Promise<SignsJson> | null = null;
export const loadSigns = (): Promise<SignsJson> =>
  (loading ??= import("../assets/signs.json").then((m) => m.default as SignsJson)).catch((err) => {
    loading = null; // lần sau thử tải lại
    throw err;
  });

export function clipOf(data: SignsJson, word: string): Clip | null {
  const b64 = data.signs[word];
  if (!b64) return null;
  const bytes = Uint8Array.from(atob(b64), (c) => c.charCodeAt(0));
  const n = new Int16Array(bytes.buffer);
  const frames = Array.from({ length: n.length / (2 * JOINTS * 3) }, (_, f) =>
    [0, 1].map((side) => Array.from({ length: JOINTS }, (_, j) => [0, 1, 2].map((c) => n[((f * 2 + side) * JOINTS + j) * 3 + c] * data.unit))),
  );
  return { frames, fps: data.fps, face: FACE[word] ?? "" };
}

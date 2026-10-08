// Bản TypeScript của training/features.py — phải cho ra đúng cùng kết quả.
export const FEATURE_VERSION = 1;
export const NUM_LANDMARKS = 21;
export const NUM_FEATURES = NUM_LANDMARKS * 3;

export type Landmark = { x: number; y: number; z: number };

// landmarks: mảng 21 phần tử {x, y, z} do MediaPipe trả về.
export function normalizeLandmarks(landmarks: Landmark[], aspectRatio = 1, isLeft = false): Float64Array {
  if (landmarks.length !== NUM_LANDMARKS) throw new Error("cần đúng 21 landmark");
  const pts = landmarks.map((p) => [p.x * aspectRatio, p.y, p.z]);
  if (!pts.flat().every(Number.isFinite)) throw new Error("landmark chứa giá trị không hợp lệ");
  const [wx, wy, wz] = pts[0];
  const out = new Float64Array(NUM_FEATURES);
  let scale = 0;
  pts.forEach(([x, y, z], i) => {
    out[i * 3] = isLeft ? -(x - wx) : x - wx;
    out[i * 3 + 1] = y - wy;
    out[i * 3 + 2] = z - wz;
  });
  for (const v of out) scale = Math.max(scale, Math.abs(v));
  if (scale < 1e-9) throw new Error("bàn tay quá nhỏ hoặc các điểm trùng nhau");
  return out.map((v) => v / scale);
}

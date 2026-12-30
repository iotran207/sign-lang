// Đặt bộ nhận diện bàn tay (MediaPipe) vào public/vision để app chạy được khi không có mạng.
// Phần mã lấy từ gói npm đã cài; model tải một lần từ Google rồi kiểm tra đúng tệp.
import { createHash } from "node:crypto";
import { copyFileSync, existsSync, mkdirSync, readFileSync, writeFileSync } from "node:fs";

const MODEL_URL = "https://storage.googleapis.com/mediapipe-models/hand_landmarker/hand_landmarker/float16/1/hand_landmarker.task";
const SHA256 = "fbc2a30080c3c557093b5ddfc334698132eb341044ccee322ccf8bcf3607cde1";
const root = new URL("../", import.meta.url);
const out = new URL("public/vision/", root);
const sha = (data) => createHash("sha256").update(data).digest("hex");

mkdirSync(out, { recursive: true });
for (const f of ["vision_wasm_module_internal.js", "vision_wasm_module_internal.wasm"])
  copyFileSync(new URL("node_modules/@mediapipe/tasks-vision/wasm/" + f, root), new URL(f, out));

const model = new URL("hand_landmarker.task", out);
if (!existsSync(model) || sha(readFileSync(model)) !== SHA256) {
  const res = await fetch(MODEL_URL);
  if (!res.ok) throw new Error("Không tải được model bàn tay: HTTP " + res.status);
  const data = Buffer.from(await res.arrayBuffer());
  if (sha(data) !== SHA256) throw new Error("Model bàn tay tải về không đúng tệp mong đợi");
  writeFileSync(model, data);
}

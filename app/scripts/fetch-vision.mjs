// Đặt bộ nhận diện bàn tay và khung xương thân (MediaPipe) vào public/vision để app chạy được khi không có mạng.
// Phần mã lấy từ gói npm đã cài; model tải một lần từ Google rồi kiểm tra đúng tệp.
import { createHash } from "node:crypto";
import { copyFileSync, existsSync, mkdirSync, readFileSync, writeFileSync } from "node:fs";

const MODELS = {
  hand_landmarker: "fbc2a30080c3c557093b5ddfc334698132eb341044ccee322ccf8bcf3607cde1",
  pose_landmarker_lite: "59929e1d1ee95287735ddd833b19cf4ac46d29bc7afddbbf6753c459690d574a", // chỉ dùng ở chế độ Động tác
};
const root = new URL("../", import.meta.url);
const out = new URL("public/vision/", root);
const sha = (data) => createHash("sha256").update(data).digest("hex");

mkdirSync(out, { recursive: true });
for (const f of ["vision_wasm_module_internal.js", "vision_wasm_module_internal.wasm"])
  copyFileSync(new URL("node_modules/@mediapipe/tasks-vision/wasm/" + f, root), new URL(f, out));

for (const [name, sha256] of Object.entries(MODELS)) {
  const file = new URL(`${name}.task`, out);
  if (existsSync(file) && sha(readFileSync(file)) === sha256) continue;
  const res = await fetch(`https://storage.googleapis.com/mediapipe-models/${name.replace("_lite", "")}/${name}/float16/1/${name}.task`);
  if (!res.ok) throw new Error(`Không tải được model ${name}: HTTP ${res.status}`);
  const data = Buffer.from(await res.arrayBuffer());
  if (sha(data) !== sha256) throw new Error(`Model ${name} tải về không đúng tệp mong đợi`);
  writeFileSync(file, data);
}

// Luồng riêng chạy MediaPipe Hand Landmarker, để nhận tay không làm giật giao diện. Mọi tệp nằm sẵn trong app,
// hình ảnh không rời máy.
import { HandLandmarker } from "@mediapipe/tasks-vision";

export type Hand = { points: [number, number, number][]; left: boolean };
export type Reply = { type: "ready" } | { type: "error"; message: string } | { type: "hand"; hand: Hand | null; ms: number };

let landmarker: HandLandmarker | null = null;
const reply = (msg: Reply) => self.postMessage(msg);

async function load(base: string) {
  const files = { wasmLoaderPath: `${base}vision_wasm_module_internal.js`, wasmBinaryPath: `${base}vision_wasm_module_internal.wasm` };
  const make = (delegate: "GPU" | "CPU") =>
    HandLandmarker.createFromOptions(files, {
      baseOptions: { modelAssetPath: `${base}hand_landmarker.task`, delegate },
      runningMode: "VIDEO",
      numHands: 1,
    });
  landmarker = await make("GPU").catch(() => make("CPU"));
}

self.onmessage = (e: MessageEvent<{ base: string } | { frame: ImageBitmap; at: number }>) => {
  if ("base" in e.data) {
    load(e.data.base).then(
      () => reply({ type: "ready" }),
      (err) => reply({ type: "error", message: String(err?.message ?? err) }),
    );
    return;
  }
  const { frame, at } = e.data;
  const t0 = performance.now();
  let hand: Hand | null = null;
  try {
    const result = landmarker!.detectForVideo(frame, at);
    const points = result.landmarks[0];
    if (points) hand = { points: points.map((p) => [p.x, p.y, p.z]), left: result.handedness[0][0].categoryName === "Left" };
  } catch (err) {
    console.warn("Nhận tay lỗi ở một khung hình:", err);
  } finally {
    frame.close();
  }
  reply({ type: "hand", hand, ms: performance.now() - t0 });
};

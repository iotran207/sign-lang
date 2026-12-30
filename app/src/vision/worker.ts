// Luồng riêng chạy MediaPipe, để nhận tay không làm giật giao diện. Mọi tệp nằm sẵn trong app, hình ảnh không rời máy.
// Hai chế độ: chữ cái (một bàn tay) và động tác (khung xương thân trên + hai bàn tay, tải thêm Pose Landmarker).
import { HandLandmarker, PoseLandmarker } from "@mediapipe/tasks-vision";
import { BODY_POINTS, type Point } from "../lib/bodyFeatures";

export type Hand = { points: [number, number, number][]; left: boolean };
export type Ask = { base: string } | { body: boolean } | { frame: ImageBitmap; at: number };
export type Reply =
  | { type: "ready" }
  | { type: "error"; message: string }
  | { type: "bodyReady" }
  | { type: "bodyError"; message: string }
  | { type: "hand"; hand: Hand | null; ms: number }
  | { type: "body"; body: Point[] | null; hands: Point[][]; at: number };

let base = "";
let landmarker: HandLandmarker | null = null;
let pose: PoseLandmarker | null = null;
let bodyMode = false;
const reply = (msg: Reply) => self.postMessage(msg);
// Tệp nạp WASM chỉ chạy một lần cho mỗi địa chỉ, nên mỗi lần tạo bộ nhận diện (kể cả lùi từ GPU về CPU) cần địa chỉ riêng;
// nếu không MediaPipe báo "ModuleFactory not set".
let loads = 0;
const files = () => ({ wasmLoaderPath: `${base}vision_wasm_module_internal.js?${++loads}`, wasmBinaryPath: `${base}vision_wasm_module_internal.wasm` });
const gpuOrCpu = <T>(make: (delegate: "GPU" | "CPU") => Promise<T>) => make("GPU").catch(() => make("CPU"));

async function load() {
  landmarker = await gpuOrCpu((delegate) =>
    HandLandmarker.createFromOptions(files(), {
      baseOptions: { modelAssetPath: `${base}hand_landmarker.task`, delegate },
      runningMode: "VIDEO",
      numHands: 1,
    }),
  );
}

async function setBody(on: boolean) {
  pose ??= on
    ? await gpuOrCpu((delegate) =>
        PoseLandmarker.createFromOptions(files(), {
          baseOptions: { modelAssetPath: `${base}pose_landmarker_lite.task`, delegate },
          runningMode: "VIDEO",
          numPoses: 1,
        }),
      )
    : null;
  await landmarker!.setOptions({ numHands: on ? 2 : 1 });
  bodyMode = on;
}

const xy = (p: { x: number; y: number }): Point => [p.x, p.y];

function look(frame: ImageBitmap, at: number): Reply {
  const t0 = performance.now();
  const none: Reply = bodyMode ? { type: "body", body: null, hands: [], at } : { type: "hand", hand: null, ms: 0 };
  try {
    const result = landmarker!.detectForVideo(frame, at);
    if (bodyMode) {
      const found = pose!.detectForVideo(frame, at).landmarks[0];
      return { type: "body", body: found ? BODY_POINTS.map((i) => xy(found[i])) : null, hands: result.landmarks.map((h) => h.map(xy)), at };
    }
    const points = result.landmarks[0];
    const hand: Hand | null = points ? { points: points.map((p) => [p.x, p.y, p.z]), left: result.handedness[0][0].categoryName === "Left" } : null;
    return { type: "hand", hand, ms: performance.now() - t0 };
  } catch (err) {
    console.warn("Nhận tay lỗi ở một khung hình:", err);
    return none;
  } finally {
    frame.close();
  }
}

const message = (err: unknown) => String((err as Error)?.message ?? err);
// Đổi chế độ và tải model chạy lần lượt, để bấm qua lại nhanh cũng dừng ở đúng chế độ cuối.
let queue: Promise<void> = Promise.resolve();

self.onmessage = (e: MessageEvent<Ask>) => {
  const msg = e.data;
  if ("frame" in msg) return reply(look(msg.frame, msg.at));
  if ("base" in msg) {
    base = msg.base;
    queue = load().then(
      () => reply({ type: "ready" }),
      (err) => reply({ type: "error", message: message(err) }),
    );
    return;
  }
  queue = queue.then(() => setBody(msg.body)).then(
    () => {
      if (msg.body) reply({ type: "bodyReady" });
    },
    (err) => reply({ type: "bodyError", message: message(err) }),
  );
};

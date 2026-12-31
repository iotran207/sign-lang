// Mở camera, đưa từng khung hình sang luồng nhận tay (worker.ts) rồi chuẩn hoá 21 điểm thành 63 đặc trưng.
// Có truyền onBody thì chuyển sang chế độ động tác: khung xương thân trên + hai bàn tay.
import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { assignHands, type BodyFrame } from "../lib/bodyFeatures";
import { ClapDetector } from "../lib/clap";
import { handPainter, type DrawHand, type Seen } from "./drawHand";
import { normalizeLandmarks } from "../lib/features";
import type { Ask, Reply } from "./worker";

export type Facing = "user" | "environment";
export type FrameInfo = { detectMs: number };
// ask: chưa được phép dùng camera · error: không mở được camera · broken: không tải được bộ nhận tay
// none: máy không có camera thứ hai
export type CameraStatus = "loading" | "on" | "ask" | "error" | "broken" | "none";

// Bộ nhận tay chạy ở một luồng riêng, tải một lần rồi dùng lại. Facecam cần hai bộ: bộ nhận tay nhớ vị trí tay của
// khung hình trước, trộn hình hai camera vào một bộ thì nó theo dõi nhầm.
class Tracker {
  worker: Worker | null = null;
  ready: Promise<void> | null = null;
  onSeen: ((msg: Extract<Reply, { type: "hand" | "body" }>) => void) | null = null;
  onBodyState: ((ok: boolean) => void) | null = null;

  ask = (msg: Ask, transfer: Transferable[] = []) => this.worker?.postMessage(msg, transfer);

  load(): Promise<void> {
    return (this.ready ??= new Promise<void>((resolve, reject) => {
      const worker = (this.worker = new Worker(new URL("./worker.ts", import.meta.url), { type: "module" }));
      worker.onmessage = (e: MessageEvent<Reply>) => {
        const msg = e.data;
        if (msg.type === "ready") resolve();
        else if (msg.type === "error") reject(new Error(msg.message));
        else if (msg.type === "bodyReady") this.onBodyState?.(true);
        else if (msg.type === "bodyError") {
          console.warn("Không tải được bộ nhận khung xương:", msg.message);
          this.onBodyState?.(false);
        } else this.onSeen?.(msg);
      };
      worker.onerror = (e) => reject(new Error(e.message));
      this.ask({ base: new URL("vision/", document.baseURI).href });
    }).catch((err) => {
      this.ready = null; // lần sau thử tải lại
      this.worker?.terminate();
      throw err;
    }));
  }
}
const TRACKERS = { main: new Tracker(), second: new Tracker() };

const VIDEO = { width: { ideal: 1280 }, height: { ideal: 720 } };
const cameraId = (stream: MediaStream) => stream.getVideoTracks()[0]?.getSettings().deviceId;
const wait = (ms: number) => new Promise((r) => setTimeout(r, ms));

// Mở camera theo hướng cần. Có avoid (camera đang dùng) thì phải là camera khác; máy chỉ có một camera → null.
async function openCamera(facing: Facing, avoid?: string): Promise<MediaStream | null> {
  const open = (video: MediaTrackConstraints) => navigator.mediaDevices.getUserMedia({ video: { ...VIDEO, ...video }, audio: false });
  if (avoid === undefined) return open({ facingMode: facing });
  const exact = await open({ facingMode: { exact: facing } }).catch((err) => {
    if (err.name === "OverconstrainedError") return null; // máy tính: webcam không ghi trước hay sau
    throw err;
  });
  if (exact && cameraId(exact) !== avoid) return exact;
  exact?.getTracks().forEach((track) => track.stop());
  const other = (await navigator.mediaDevices.enumerateDevices()).find((d) => d.kind === "videoinput" && d.deviceId && d.deviceId !== avoid);
  return other ? open({ deviceId: { exact: other.deviceId } }) : null;
}

type Options = {
  facing: Facing;
  enabled?: boolean; // tắt thì nhả camera
  // Có truyền thì đây là camera thứ hai của facecam: hàm trả về mã camera chính, để không mở trùng.
  other?: () => string | undefined;
  // Gọi mỗi khung hình: đặc trưng 63 số, hoặc null nếu không thấy tay
  onFeatures: (features: Float64Array | null, info: FrameInfo) => void;
  // Có truyền thì nhận động tác thay cho chữ cái. frame = null: không thấy người. t tính bằng ms.
  onBody?: (frame: BodyFrame | null, t: number, aspect: number) => void;
  // Có truyền thì bật micro để nghe "vỗ tay 2 lần" (âm thanh không được ghi lại hay gửi đi)
  onClap?: () => void;
};

export function useHandCamera({ facing, enabled = true, other, onFeatures, onBody, onClap }: Options) {
  const tracker = other ? TRACKERS.second : TRACKERS.main;
  const cameraIdRef = useRef<string | undefined>(undefined);
  const [video, setVideo] = useState<HTMLVideoElement | null>(null);
  const [status, setStatus] = useState<CameraStatus>("loading");
  const [muted, setMuted] = useState(false);
  const [attempt, setAttempt] = useState(0);
  const latest = useRef({ onFeatures, onBody, onClap, other });
  latest.current = { onFeatures, onBody, onClap, other };
  const seen = useRef<Seen | null>(null);
  const drawHand: DrawHand = useMemo(() => handPainter(seen, video), [video]);

  useEffect(() => {
    if (!video || !enabled) return;
    let stop = false;
    let stream: MediaStream | null = null;
    let raf = 0;
    let busy = false;
    let lastTime = -1;

    function loop() {
      if (stop) return;
      raf = requestAnimationFrame(loop);
      if (busy || !video!.videoWidth || video!.currentTime === lastTime) return;
      lastTime = video!.currentTime;
      busy = true;
      createImageBitmap(video!).then(
        (frame) => (stop ? frame.close() : tracker.ask({ frame, at: performance.now() }, [frame])),
        () => (busy = false),
      );
    }

    async function open() {
      setStatus("loading");
      try {
        if (!navigator.mediaDevices) throw new Error("trang không có quyền dùng camera (cần https)");
        const avoid = latest.current.other && (latest.current.other() ?? "");
        // Camera vừa được bên kia nhả ra thì máy cần một lúc mới cho mở lại
        for (let tries = 0; ; tries++) {
          try {
            stream = await openCamera(facing, avoid);
            break;
          } catch (err) {
            if (stop || tries === 2 || !["NotReadableError", "AbortError"].includes((err as Error).name)) throw err;
            await wait(400);
          }
        }
        if (!stream) return void (stop || setStatus("none"));
      } catch (err) {
        if (stop) return;
        console.warn("Camera lỗi:", err);
        setStatus((err as Error).name === "NotAllowedError" ? "ask" : "error");
        return;
      }
      if (stop) return stream.getTracks().forEach((track) => track.stop());
      cameraIdRef.current = cameraId(stream);
      // Rút webcam ra hoặc app khác giành camera. Mở camera kia của facecam mà máy không kham nổi thì hình bị ngắt (mute).
      const track = stream.getVideoTracks()[0];
      track.addEventListener("ended", () => !stop && setStatus("error"));
      track.addEventListener("mute", () => !stop && setMuted(true));
      track.addEventListener("unmute", () => !stop && setMuted(false));
      video!.srcObject = stream;
      await video!.play().catch(() => {});
      try {
        await tracker.load();
      } catch (err) {
        console.warn("Không tải được bộ nhận tay:", err);
        if (!stop) setStatus("broken");
        return;
      }
      if (stop) return;
      setStatus("on"); // chỉ mời ra ký hiệu khi đã thật sự nhìn được tay
      tracker.onSeen = (msg) => {
        busy = false;
        const aspect = video!.videoWidth / video!.videoHeight;
        if (msg.type === "body") {
          const { body, hands, at } = msg;
          seen.current = body || hands.length ? { body, hands } : null;
          latest.current.onBody?.(body && { t: at, body, hands: assignHands(body, hands, aspect) }, at, aspect);
          return;
        }
        const found = msg.hand;
        seen.current = found && { body: null, hands: [found.points] };
        let features: Float64Array | null = null;
        if (found) {
          try {
            features = normalizeLandmarks(found.points.map(([x, y, z]) => ({ x, y, z })), aspect, found.left);
          } catch {
            features = null;
          }
        }
        latest.current.onFeatures(features, { detectMs: msg.ms });
      };
      loop();
    }
    open();

    return () => {
      stop = true;
      cancelAnimationFrame(raf);
      stream?.getTracks().forEach((track) => track.stop());
      video.srcObject = null;
      seen.current = null;
      tracker.onSeen = null;
      setMuted(false);
      latest.current.onFeatures(null, { detectMs: 0 });
    };
  }, [video, facing, attempt, enabled, tracker]);

  // Bật/tắt chế độ động tác; lần đầu phải tải thêm bộ nhận khung xương.
  const wantsBody = !!onBody;
  const [body, setBody] = useState<"loading" | "on" | "broken">("loading");
  useEffect(() => {
    if (status !== "on" || !wantsBody) return;
    setBody("loading");
    tracker.onBodyState = (ok) => setBody(ok ? "on" : "broken");
    tracker.ask({ body: true });
    return () => {
      tracker.onBodyState = null;
      tracker.ask({ body: false });
    };
  }, [status, wantsBody, tracker]);

  useClap(!!onClap && status === "on", latest);
  const retry = useCallback(() => setAttempt((n) => n + 1), []);
  const currentCamera = useCallback(() => cameraIdRef.current, []);
  return { videoRef: setVideo, video, status, muted, body, retry, drawHand, currentCamera };
}

// Micro cho cử chỉ "vỗ tay 2 lần": chỉ tính độ lớn (đỉnh, RMS) từng khối ~20 ms, không ghi âm.
function useClap(on: boolean, latest: React.RefObject<{ onClap?: () => void }>) {
  useEffect(() => {
    if (!on) return;
    let stop = false;
    let stream: MediaStream | null = null;
    let ctx: AudioContext | null = null;
    const wake = () => ctx?.resume().catch(() => {}); // trình duyệt chỉ cho chạy âm thanh sau lần chạm đầu tiên
    navigator.mediaDevices.getUserMedia({ audio: { echoCancellation: false, noiseSuppression: false, autoGainControl: false } }).then(
      (s) => {
        if (stop) return s.getTracks().forEach((track) => track.stop());
        stream = s;
        ctx = new AudioContext();
        wake();
        window.addEventListener("pointerdown", wake);
        const detector = new ClapDetector();
        const node = ctx.createScriptProcessor(1024, 1, 1);
        const blockMs = (1024 / ctx.sampleRate) * 1000;
        let at = 0;
        node.onaudioprocess = (ev) => {
          const d = ev.inputBuffer.getChannelData(0);
          let peak = 0;
          let sum = 0;
          for (const v of d) {
            peak = Math.max(peak, Math.abs(v));
            sum += v * v;
          }
          at += blockMs;
          if (detector.update({ peak, rms: Math.sqrt(sum / d.length) }, at)) latest.current.onClap?.();
        };
        ctx.createMediaStreamSource(s).connect(node);
        node.connect(ctx.destination); // Chrome chỉ chạy onaudioprocess khi nút được nối ra (đầu ra là im lặng)
      },
      (err) => console.warn("Không mở được micro để nghe vỗ tay:", err),
    );
    return () => {
      stop = true;
      window.removeEventListener("pointerdown", wake);
      stream?.getTracks().forEach((track) => track.stop());
      ctx?.close().catch(() => {});
    };
  }, [on, latest]);
}

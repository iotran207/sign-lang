// Mở camera, đưa từng khung hình sang luồng nhận tay (worker.ts) rồi chuẩn hoá 21 điểm thành 63 đặc trưng.
import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { ClapDetector } from "../lib/clap";
import { handPainter, type DrawHand } from "./drawHand";
import { normalizeLandmarks } from "../lib/features";
import type { Hand, Reply } from "./worker";

export type Facing = "user" | "environment";
export type FrameInfo = { detectMs: number };
// ask: chưa được phép dùng camera · error: không mở được camera · broken: không tải được bộ nhận tay
export type CameraStatus = "loading" | "on" | "ask" | "error" | "broken";

// Bộ nhận tay tải một lần, dùng chung cho mọi màn hình.
let worker: Worker | null = null;
let ready: Promise<void> | null = null;
let onHand: ((hand: Hand | null, ms: number) => void) | null = null;

export function loadTracker(): Promise<void> {
  return (ready ??= new Promise<void>((resolve, reject) => {
    worker = new Worker(new URL("./worker.ts", import.meta.url), { type: "module" });
    worker.onmessage = (e: MessageEvent<Reply>) => {
      const msg = e.data;
      if (msg.type === "ready") resolve();
      else if (msg.type === "error") reject(new Error(msg.message));
      else onHand?.(msg.hand, msg.ms);
    };
    worker.onerror = (e) => reject(new Error(e.message));
    worker.postMessage({ base: new URL("vision/", document.baseURI).href });
  }).catch((err) => {
    ready = null; // lần sau thử tải lại
    worker?.terminate();
    throw err;
  }));
}

type Options = {
  facing: Facing;
  // Gọi mỗi khung hình: đặc trưng 63 số, hoặc null nếu không thấy tay
  onFeatures: (features: Float64Array | null, info: FrameInfo) => void;
  // Có truyền thì bật micro để nghe "vỗ tay 2 lần" (âm thanh không được ghi lại hay gửi đi)
  onClap?: () => void;
};

export function useHandCamera({ facing, onFeatures, onClap }: Options) {
  const [video, setVideo] = useState<HTMLVideoElement | null>(null);
  const [status, setStatus] = useState<CameraStatus>("loading");
  const [attempt, setAttempt] = useState(0);
  const latest = useRef({ onFeatures, onClap });
  latest.current = { onFeatures, onClap };
  const hand = useRef<Hand | null>(null);
  const drawHand: DrawHand = useMemo(() => handPainter(hand, video), [video]);

  useEffect(() => {
    if (!video) return;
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
        (frame) => (stop ? frame.close() : worker!.postMessage({ frame, at: performance.now() }, [frame])),
        () => (busy = false),
      );
    }

    async function open() {
      setStatus("loading");
      try {
        if (!navigator.mediaDevices) throw new Error("trang không có quyền dùng camera (cần https)");
        stream = await navigator.mediaDevices.getUserMedia({ video: { width: { ideal: 1280 }, height: { ideal: 720 }, facingMode: facing }, audio: false });
      } catch (err) {
        if (stop) return;
        console.warn("Camera lỗi:", err);
        setStatus((err as Error).name === "NotAllowedError" ? "ask" : "error");
        return;
      }
      if (stop) return stream.getTracks().forEach((track) => track.stop());
      // Rút webcam ra hoặc app khác giành camera
      stream.getVideoTracks()[0].addEventListener("ended", () => !stop && setStatus("error"));
      video!.srcObject = stream;
      await video!.play().catch(() => {});
      try {
        await loadTracker();
      } catch (err) {
        console.warn("Không tải được bộ nhận tay:", err);
        if (!stop) setStatus("broken");
        return;
      }
      if (stop) return;
      setStatus("on"); // chỉ mời ra ký hiệu khi đã thật sự nhìn được tay
      onHand = (found, ms) => {
        busy = false;
        hand.current = found;
        let features: Float64Array | null = null;
        if (found) {
          try {
            features = normalizeLandmarks(found.points.map(([x, y, z]) => ({ x, y, z })), video!.videoWidth / video!.videoHeight, found.left);
          } catch {
            features = null;
          }
        }
        latest.current.onFeatures(features, { detectMs: ms });
      };
      loop();
    }
    open();

    return () => {
      stop = true;
      cancelAnimationFrame(raf);
      stream?.getTracks().forEach((track) => track.stop());
      video.srcObject = null;
      hand.current = null;
      onHand = null;
      latest.current.onFeatures(null, { detectMs: 0 });
    };
  }, [video, facing, attempt]);

  useClap(!!onClap && status === "on", latest);
  const retry = useCallback(() => setAttempt((n) => n + 1), []);
  return { videoRef: setVideo, video, status, retry, drawHand };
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

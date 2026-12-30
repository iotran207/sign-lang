// Nối useHandCamera (chế độ động tác) với bộ cắt đoạn: mỗi lần giơ tay → hạ tay gọi onClip một lần.
import { useCallback, useRef, useState } from "react";
import { clipFeatures, type BodyFrame } from "../lib/bodyFeatures";
import { MotionSegmenter } from "../lib/motion";

export type BodyStatus = "none" | "ready" | "recording"; // không thấy người / thấy người, tay buông / đang ra dấu

export function useMotionClips(onClip: (features: Float64Array) => void) {
  const [status, setStatus] = useState<BodyStatus>("none");
  const [missed, setMissed] = useState(false); // vừa ký xong nhưng thấy được quá ít khung hình (ký nhanh hoặc máy chậm)
  const segmenter = useRef(new MotionSegmenter());
  const onClipRef = useRef(onClip);
  onClipRef.current = onClip;

  const onBodyFrame = useCallback((frame: BodyFrame | null, t: number, aspect: number) => {
    const clip = segmenter.current.update(frame, t, aspect);
    setStatus(segmenter.current.recording ? "recording" : frame ? "ready" : "none");
    if (!clip) return;
    let features: Float64Array;
    try {
      features = clipFeatures(clip, aspect);
    } catch {
      setMissed(true);
      return;
    }
    setMissed(false);
    onClipRef.current(features);
  }, []);

  const reset = useCallback(() => {
    segmenter.current.reset();
    setStatus("none");
    setMissed(false);
  }, []);

  return { status, missed, onBodyFrame, reset };
}

// Model động tác (995 từ ký hiệu Việt Nam, training/train_vsl.py). Nặng gần 1 MB nên chỉ tải khi bật chế độ Động tác.
import { useEffect, useState } from "react";
import { BodyEncoder, type EncoderJson } from "../lib/motion";

let loading: Promise<BodyEncoder> | null = null;
const load = () =>
  (loading ??= import("../assets/vsl_model.json").then((m) => new BodyEncoder(m.default as EncoderJson))).catch((err) => {
    loading = null; // lần sau thử tải lại
    throw err;
  });

export function useMotionModel(enabled: boolean): BodyEncoder | null {
  const [model, setModel] = useState<BodyEncoder | null>(null);
  useEffect(() => {
    if (enabled) load().then(setModel, (err) => console.warn("Không tải được model động tác:", err));
  }, [enabled]);
  return model;
}

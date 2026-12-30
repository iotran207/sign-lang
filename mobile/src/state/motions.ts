// Model động tác đi kèm app (từ VSL có sẵn) và bộ so khớp dựng từ các động tác người dùng đã dạy.
import { useEffect, useState } from "react";
import modelJson from "../assets/vsl_model.json";
import { listMotions, motionEmbeddings } from "../db";
import { BodyEncoder, MotionMatcher, type EncoderJson } from "../lib/motion";

export const motionEncoder = new BodyEncoder(modelJson as EncoderJson);

export type MotionVocabulary = { matcher: MotionMatcher; display: Record<string, string> };

// Tải khi bật (enabled); null = chưa tải xong hoặc đang tắt.
export function useMotionVocabulary(enabled: boolean): MotionVocabulary | null {
  const [vocabulary, setVocabulary] = useState<MotionVocabulary | null>(null);
  useEffect(() => {
    if (!enabled) return;
    let alive = true;
    Promise.all([listMotions(), motionEmbeddings(motionEncoder)])
      .then(([motions, samples]) => {
        if (!alive) return;
        setVocabulary({
          matcher: new MotionMatcher(motionEncoder, samples),
          display: Object.fromEntries(motions.map((m) => [m.label, m.display])),
        });
      })
      .catch((err) => console.warn("Không tải được động tác đã dạy", err));
    return () => {
      alive = false;
      setVocabulary(null);
    };
  }, [enabled]);
  return vocabulary;
}

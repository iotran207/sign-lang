// Nối HandCamera với model: phân loại từng khung hình, theo dõi "giữ yên để chốt".
import { useCallback, useRef, useState } from "react";
import type { Prediction, SignClassifier } from "../lib/classifier";
import { HoldTracker, PredictionSmoother } from "../lib/hold";
import type { FrameInfo } from "./useHandCamera";

export type RecognizerState = { pred: Prediction | null; progress: number; detectMs: number };

export function useSignRecognizer(classifier: SignClassifier, onCommit?: (display: string, label: string) => void) {
  const [state, setState] = useState<RecognizerState>({ pred: null, progress: 0, detectMs: 0 });
  const hold = useRef(new HoldTracker());
  const smoother = useRef(new PredictionSmoother());
  const onCommitRef = useRef(onCommit);
  onCommitRef.current = onCommit;
  const lastFeatures = useRef<Float64Array | null>(null);

  const onFeatures = useCallback(
    (features: Float64Array | null, info: FrameInfo) => {
      lastFeatures.current = features;
      const now = Date.now();
      // Làm mượt qua vài khung hình rồi mới quyết định chữ, để tay hơi lệch không làm chữ nhảy.
      const probs = features ? classifier.predictProba(features) : null;
      const smoothed = smoother.current.update(probs, now);
      const pred: Prediction | null =
        smoothed && probs
          ? {
              label: classifier.labels[smoothed.index],
              display: classifier.displayOf(classifier.labels[smoothed.index]),
              confidence: smoothed.confidence,
              probs,
            }
          : null;
      const { progress, commit } = hold.current.update(pred, now);
      if (commit && pred) onCommitRef.current?.(classifier.displayOf(commit), commit);
      setState((prev) => {
        // Bớt render: chỉ cập nhật khi có thay đổi đáng kể
        if (
          prev.pred?.label === pred?.label &&
          Math.abs((prev.pred?.confidence ?? 0) - (pred?.confidence ?? 0)) < 0.02 &&
          Math.abs(prev.progress - progress) < 0.04 &&
          !commit
        ) {
          return prev;
        }
        return { pred, progress, detectMs: info.detectMs };
      });
    },
    [classifier],
  );

  return { ...state, onFeatures, lastFeatures };
}

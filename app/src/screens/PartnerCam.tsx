// Facecam: ô camera thứ hai nhìn người đối diện. Họ ký, app viết thành câu, hiện ngay trên ô và lưu vào cuộc nói chuyện.
// Máy không mở được hai camera cùng lúc thì hai bên đổi lượt (turns): bên nào tới lượt thì camera bên đó bật.
import { useCallback, useEffect, useRef, useState } from "react";
import { smoothSentence } from "../ai/openai";
import { addMessage, listMessages } from "../db";
import { handsRaised, type BodyFrame } from "../lib/bodyFeatures";
import { WordGapTracker, appendSign, endWord } from "../lib/hold";
import { t } from "../lib/i18n";
import { suggest } from "../lib/motion";
import { findLanguage } from "../lib/translate";
import { useModel } from "../state/models";
import { Icon } from "../ui/Icon";
import { useMotionModel } from "../state/motions";
import { useSettings } from "../state/settings";
import { useHandCamera, type CameraStatus, type Facing, type FrameInfo } from "../vision/useHandCamera";
import { useMotionClips } from "../vision/useMotionClips";
import { useSignRecognizer } from "../vision/useSignRecognizer";

const SENTENCE_GAP_MS = 2_500;

type Props = {
  facing: Facing;
  motionMode: boolean;
  enabled: boolean; // tới lượt người đối diện (hoặc cả hai camera cùng mở)
  turns: boolean;
  paused: boolean;
  other: () => string | undefined;
  onStatus: (status: CameraStatus, muted: boolean) => void;
  onSentence: () => void; // họ vừa nói xong một câu
  onTap: () => void;
  onClose: () => void;
};

export function PartnerCam({ facing, motionMode, enabled, turns, paused, other, onStatus, onSentence, onTap, onClose }: Props) {
  const { classifier } = useModel();
  const { settings, apiKey } = useSettings();
  const motionModel = useMotionModel(motionMode);
  const [text, setText] = useState("");
  const [sentence, setSentence] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const draft = useRef("");
  draft.current = text;
  const guesses = useRef<string[][]>([]); // từng từ kèm các khả năng khác, để AI chọn từ hợp nghĩa
  const add = (word: string) => {
    setSentence(null);
    setText((prev) => appendSign(prev, word));
  };

  const { pred, progress, onFeatures } = useSignRecognizer(classifier, add);
  const motion = useMotionClips((features) => {
    const found = !paused && motionModel && suggest(motionModel, features);
    if (!found) return;
    guesses.current.push(found.autoFill ? found.options.slice(0, 1) : found.options);
    add(found.options[0]); // không ai ngồi chọn gợi ý giúp họ: hiện từ giống nhất, lúc viết câu AI chọn lại
  });

  // Hạ tay đủ lâu là hết câu
  const wordGap = useRef(new WordGapTracker());
  const sentenceGap = useRef(new WordGapTracker(SENTENCE_GAP_MS));
  const finish = useRef(() => {});
  finish.current = async () => {
    const words = draft.current.trim();
    if (!words || busy) return;
    const options = guesses.current.splice(0);
    setText("");
    setBusy(true);
    let line = words;
    try {
      const recent = (await listMessages(4)).filter((m) => m.createdAt >= Date.now() - 600_000);
      line = (await smoothSentence({ apiKey }, { draft: words, guesses: options.length ? options : undefined, recent, memories: [], language: findLanguage(settings.aiLang).name, context: settings.context })).sentence;
    } catch (err) {
      console.warn("Không viết được câu của người đối diện, giữ nguyên từ:", err);
    }
    setSentence(line);
    setBusy(false);
    addMessage("partner", line, words).catch((err) => console.warn("Không lưu được câu:", err));
    onSentence();
  };
  const handleFeatures = useCallback(
    (features: Float64Array | null, info: FrameInfo) => {
      if (paused || motionMode) return onFeatures(null, info);
      const now = Date.now();
      if (wordGap.current.update(features !== null, now)) setText(endWord);
      if (sentenceGap.current.update(features !== null, now)) finish.current();
      onFeatures(features, info);
    },
    [onFeatures, paused, motionMode],
  );
  const { onBodyFrame } = motion;
  const handleBody = useCallback(
    (frame: BodyFrame | null, at: number, aspect: number) => {
      onBodyFrame(paused ? null : frame, at, aspect);
      if (sentenceGap.current.update(!paused && !!frame && handsRaised(frame.body, aspect), at)) finish.current();
    },
    [onBodyFrame, paused],
  );

  const camera = useHandCamera({ facing, enabled, other, onFeatures: handleFeatures, onBody: motionMode ? handleBody : undefined });
  const report = useRef(onStatus);
  report.current = onStatus;
  useEffect(() => report.current(enabled ? camera.status : "loading", enabled && camera.muted), [enabled, camera.status, camera.muted]);

  const ghost = pred && progress > 0 && progress < 1 ? pred.display : "";
  const line = !enabled
    ? (sentence ?? t("duoTapTheirs"))
    : busy
      ? t("smoothing")
      : text + ghost || (sentence ?? t(camera.status === "ask" ? "cameraAsk" : camera.status !== "on" ? "loading" : motionMode && motion.missed ? "duoMissed" : "duoWatching"));
  return (
    <div className={turns && enabled ? "duo wide" : "duo"}>
      <video ref={camera.videoRef} className={facing === "user" ? "mirror" : ""} playsInline muted autoPlay hidden={!enabled} />
      <button className="duo-line" onClick={onTap} disabled={!turns}>
        <small>{t("partner")}</small>
        <span aria-live="polite">{line}</span>
      </button>
      <button className="duo-close" aria-label={t("duoOff")} onClick={onClose}>
        <Icon name="close" size={20} />
      </button>
    </div>
  );
}

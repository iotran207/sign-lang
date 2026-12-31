// Linh vật ký lại một câu. Từ chưa có ký hiệu thì linh vật nghỉ, bên cạnh đánh vần từ đó bằng ảnh bàn tay.
import { useCallback, useEffect, useRef, useState } from "react";
import { toLetters } from "../lib/fingerspell";
import { toPieces, type Piece } from "../lib/gloss";
import { t } from "../lib/i18n";
import { signPhoto } from "../lib/signPhotos";
import { clipOf, loadSigns } from "../lib/signs";
import { createSigner, type Clip, type Signer } from "../scene/signer";
import { FingerSpell } from "./FingerSpell";
import { Icon } from "./Icon";
import { useMedia } from "./hooks";

const LETTER_MS = 650;
const SLOW = 0.6;

type Step = Piece & { clip?: Clip };

export function SignPlayer({ text }: { text: string }) {
  const canvas = useRef<HTMLCanvasElement>(null);
  const signer = useRef<Signer | null>(null);
  const reduced = useMedia("(prefers-reduced-motion: reduce)");
  const [steps, setSteps] = useState<Step[] | null>(null);
  const [now, setNow] = useState(-1); // đang ở từ thứ mấy, -1 là chưa chạy hoặc đã xong
  const [letter, setLetter] = useState("");
  const [slow, setSlow] = useState(false);
  const [broken, setBroken] = useState(false);
  const run = useRef(0);

  useEffect(() => {
    try {
      signer.current = createSigner(canvas.current!, reduced);
    } catch (err) {
      console.warn("Máy không vẽ được linh vật, chỉ đánh vần:", err);
      setBroken(true);
    }
    return () => {
      run.current++;
      signer.current?.destroy();
      signer.current = null;
    };
  }, [reduced]);

  useEffect(() => {
    let live = true;
    loadSigns().then(
      (data) => live && setSteps(toPieces(text, Object.keys(data.signs)).map((p) => ({ ...p, clip: (p.sign && clipOf(data, p.sign)) || undefined }))),
      (err) => {
        console.warn("Không tải được ký hiệu của linh vật:", err);
        if (live) setBroken(true);
      },
    );
    return () => {
      live = false;
    };
  }, [text]);

  const play = useCallback(
    async (rate: number) => {
      if (!steps) return;
      const mine = ++run.current;
      const wait = (ms: number) => new Promise((r) => setTimeout(r, ms));
      setLetter("");
      for (let i = 0; i < steps.length && mine === run.current; ) {
        if (steps[i].clip) {
          // Các từ liền nhau ký nối tiếp, không hạ tay giữa chừng
          let end = i;
          while (steps[end]?.clip) end++;
          const start = i;
          await new Promise<void>((done) => signer.current?.sign(steps.slice(start, end).map((s) => s.clip!), { onWord: (k) => mine === run.current && setNow(start + k), onDone: done }, rate));
          i = end;
        } else {
          setNow(i);
          signer.current?.rest();
          for (const l of toLetters(steps[i].text)) {
            if (mine !== run.current) return;
            setLetter(l);
            await wait((l === " " ? LETTER_MS / 2 : LETTER_MS) / rate);
          }
          if (mine === run.current) setLetter("");
          i++;
        }
      }
      if (mine === run.current) setNow(-1);
    },
    [steps],
  );
  useEffect(() => {
    void play(slow ? SLOW : 1);
  }, [play, slow]);

  if (broken) return <FingerSpell text={text} />;
  const photo = letter && signPhoto(letter);
  return (
    <div className="signer">
      <div className="signer-stage">
        <canvas ref={canvas} role="img" aria-label={t("signerLabel")} />
        {letter && letter !== " " && (
          <div className={photo ? "spell-stage photo" : "spell-stage"}>
            {photo && <img src={photo} alt="" />}
            <b>{letter}</b>
          </div>
        )}
      </div>
      <p className="signer-words">
        {steps?.map((s, i) => (
          <span key={i} className={s.clip ? "has" : ""} aria-current={i === now}>
            {s.text}
          </span>
        ))}
      </p>
      <div className="actions">
        <button className="button small" onClick={() => void play(slow ? SLOW : 1)}>
          <Icon name="retry" size={18} />
          {t("replaySigns")}
        </button>
        <button className="button small" aria-pressed={slow} onClick={() => setSlow((v) => !v)}>
          {t("signSlow")}
        </button>
      </div>
      <p className="muted small">{t(steps?.some((s) => s.clip) ? "signerNote" : "signerNone")}</p>
    </div>
  );
}

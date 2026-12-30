// Đánh vần một câu bằng ảnh chụp bàn tay ASL, chạy lần lượt từng chữ. Chữ gốc luôn hiện kèm bên dưới.
import { useEffect, useMemo, useState } from "react";
import { toLetters } from "../lib/fingerspell";
import { t } from "../lib/i18n";
import { signPhoto } from "../lib/signPhotos";
import { Icon } from "./Icon";

const LETTER_MS = 900;
const SPACE_MS = 450;

export function FingerSpell({ text }: { text: string }) {
  const letters = useMemo(() => toLetters(text), [text]);
  const [index, setIndex] = useState(0);
  useEffect(() => setIndex(0), [letters]);
  useEffect(() => {
    if (index >= letters.length - 1) return;
    const timer = setTimeout(() => setIndex((i) => i + 1), letters[index] === " " ? SPACE_MS : LETTER_MS);
    return () => clearTimeout(timer);
  }, [index, letters]);

  // Chữ không phải Latin (Nhật, Thái…) thì không đánh vần được, chỉ hiện chữ.
  if (!letters.length) return null;
  const letter = letters[Math.min(index, letters.length - 1)];
  const photo = signPhoto(letter);
  return (
    <div className="spell">
      <div className={photo ? "spell-stage photo" : "spell-stage"}>
        {photo && <img src={photo} alt="" />}
        <b>{letter}</b>
      </div>
      <p className="spell-letters">
        {letters.map((l, i) => (i === index ? <b key={i}>{l}</b> : l))}
      </p>
      <button className="button small" onClick={() => setIndex(0)}>
        <Icon name="retry" size={18} />
        {t("replaySigns")}
      </button>
    </div>
  );
}

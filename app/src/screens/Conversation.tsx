// Chiều ngược lại của cuộc trò chuyện: người đối diện gõ (hoặc nói qua micro của bàn phím) → chữ lớn, xem được bằng ký hiệu.
// Máy tính: cột bên phải. Điện thoại: hộp thoại "Họ trả lời". Câu trả lời lưu vào lịch sử để AI hiểu ngữ cảnh.
import { useEffect, useRef, useState } from "react";
import { addMessage, listMessages, type Message } from "../db";
import { t } from "../lib/i18n";
import { Dialog } from "../ui/Dialog";
import { FingerSpell } from "../ui/FingerSpell";
import { Icon } from "../ui/Icon";
import { useLive } from "../ui/hooks";
import { useRoom } from "../state/room";

const recent = () => listMessages(60);
const save = (text: string) => addMessage("partner", text, null).catch((err) => console.warn("Không lưu được câu trả lời:", err));

export function Conversation() {
  const room = useRoom();
  const messages = useLive<Message[]>(recent, []);
  const [draft, setDraft] = useState("");
  const [signing, setSigning] = useState<string | null>(null);
  const end = useRef<HTMLDivElement>(null);
  useEffect(() => {
    end.current?.scrollIntoView({ block: "end" });
  }, [messages]);

  function send() {
    const clean = draft.trim();
    if (!clean) return;
    // Trong phòng, ô này là để chính người cầm máy nhắn cho mọi người; ngoài phòng thì người đối diện gõ vào.
    if (room.inRoom) {
      room.say(clean);
      addMessage("me", clean, null).catch((err) => console.warn("Không lưu được lời nhắn:", err));
    } else save(clean);
    setDraft("");
  }

  return (
    <aside className="talkback">
      <h2>{t("conversation")}</h2>
      <div className="messages" aria-live="polite">
        {messages.length === 0 && <p className="muted">{t("conversationEmpty")}</p>}
        {messages.map((m) =>
          m.role === "me" ? (
            <p key={m.id} className="said me">
              {m.text}
            </p>
          ) : (
            <button key={m.id} className="said" title={t("showSigns")} onClick={() => setSigning(m.text)}>
              {m.from && <small>{m.from}</small>}
              {m.text}
              <Icon name="sign" size={18} />
            </button>
          ),
        )}
        <div ref={end} />
      </div>
      <form
        className="reply"
        onSubmit={(e) => {
          e.preventDefault();
          send();
        }}
      >
        <textarea
          value={draft}
          rows={2}
          maxLength={300}
          placeholder={t(room.inRoom ? "roomPlaceholder" : "partnerPlaceholder")}
          aria-label={t(room.inRoom ? "roomPlaceholder" : "partnerTitle")}
          onChange={(e) => setDraft(e.target.value)}
          onKeyDown={(e) => {
            if (e.key !== "Enter" || e.shiftKey || e.nativeEvent.isComposing) return;
            e.preventDefault();
            send();
          }}
        />
        <button className="round strong" aria-label={t("send")} disabled={!draft.trim()}>
          <Icon name="arrowUp" />
        </button>
      </form>
      {signing && (
        <Dialog title={t("partnerTitle")} onClose={() => setSigning(null)}>
          <Shown text={signing} />
        </Dialog>
      )}
    </aside>
  );
}

const Shown = ({ text }: { text: string }) => (
  <>
    <p className="shown">{text}</p>
    <FingerSpell text={text} />
  </>
);

export function PartnerSheet({ onClose }: { onClose: () => void }) {
  const [draft, setDraft] = useState("");
  const [shown, setShown] = useState<string | null>(null);

  function show() {
    const clean = draft.trim();
    if (!clean) return;
    setShown(clean);
    save(clean);
  }

  return (
    <Dialog title={t("partnerTitle")} onClose={onClose}>
      {shown === null ? (
        <>
          <p className="muted">{t("partnerHint")}</p>
          <textarea value={draft} rows={3} maxLength={300} autoFocus placeholder={t("partnerPlaceholder")} aria-label={t("partnerTitle")} onChange={(e) => setDraft(e.target.value)} />
          <div className="actions">
            <button className="button primary" disabled={!draft.trim()} onClick={show}>
              {t("partnerShow")}
            </button>
          </div>
        </>
      ) : (
        <>
          <Shown text={shown} />
          <div className="actions">
            <button
              className="button"
              onClick={() => {
                setDraft("");
                setShown(null);
              }}
            >
              {t("partnerAgain")}
            </button>
            <button className="button primary" onClick={onClose}>
              {t("done")}
            </button>
          </div>
        </>
      )}
    </Dialog>
  );
}

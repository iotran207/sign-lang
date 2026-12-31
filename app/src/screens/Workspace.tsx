// Hộp thoại Workspace: bật kết nối với các máy ở gần, xem ai đang ở trong phòng, đồng ý cho máy mới vào.
import QRCode from "qrcode";
import { useEffect, useState } from "react";
import { t } from "../lib/i18n";
import { CODE_LENGTH, cleanCode } from "../room/network";
import { MAX_NAME } from "../room/room";
import { useRoom } from "../state/room";
import { Dialog } from "../ui/Dialog";

const STATUS = { off: "roomOff", searching: "roomSearching", waiting: "roomWaiting", host: "roomHost", guest: "roomGuest", refused: "roomRefused", offline: "roomOffline" };

export function Workspace({ onClose }: { onClose: () => void }) {
  const room = useRoom();
  // Quét mã QR thì mở trang kèm #phong=MÃ: điền sẵn mã, người dùng chỉ cần bấm vào
  const [code, setCode] = useState(() => cleanCode(location.hash.match(/^#phong=(\w+)/)?.[1] ?? ""));
  useEffect(() => history.replaceState(null, "", location.pathname + location.search), []);
  const [qr, setQr] = useState("");
  const [typing, setTyping] = useState(!!code); // có mã phòng để gõ
  const on = room.status !== "off";
  const ready = !!room.name.trim();
  useEffect(() => {
    // Đang chạy thử trên máy mình thì địa chỉ này máy khác không mở được, chỉ đưa mã để gõ
    if (!room.code || /^(localhost|127\.)/.test(location.hostname)) return setQr("");
    const url = new URL(location.href);
    url.hash = `phong=${room.code}`;
    QRCode.toDataURL(url.href, { margin: 1, width: 360 }).then(setQr, () => setQr(""));
  }, [room.code]);

  return (
    <Dialog title={t("room")} onClose={onClose}>
      {on ? (
        <>
          <p className="room-status" aria-live="polite">
            {t(STATUS[room.status], { n: Math.max(0, room.members.length - 1) })}
          </p>
          {room.members.length > 1 && (
            <div className="chips">
              {room.members.map((m) => (
                <span key={m.id} className="chip member">
                  {m.name}
                </span>
              ))}
            </div>
          )}
          {room.requests.map((m) => (
            <div key={m.id} className="ask-in">
              <p>{t("roomAsks", { name: m.name })}</p>
              <div className="actions">
                <button className="button" onClick={() => room.answer(m.id, false)}>
                  {t("roomNo")}
                </button>
                <button className="button primary" onClick={() => room.answer(m.id, true)}>
                  {t("roomYes")}
                </button>
              </div>
            </div>
          ))}
          {room.code && (
            <details className="room-code">
              <summary>{t("roomInvite")}</summary>
              {qr && <img src={qr} alt={t("roomQr")} />}
              <p className="shown">{room.code}</p>
              <p className="muted small">{t(qr ? "roomCodeHint" : "roomCodeType")}</p>
            </details>
          )}
          <button className="button" onClick={room.close}>
            {t("roomLeave")}
          </button>
        </>
      ) : (
        <>
          <p className="muted">{t("roomHint")}</p>
          <input value={room.name} maxLength={MAX_NAME} placeholder={t("roomNamePlaceholder")} aria-label={t("roomName")} autoFocus={!room.name} onChange={(e) => room.setName(e.target.value)} />
          {typing ? (
            <form
              className="reply"
              onSubmit={(e) => {
                e.preventDefault();
                if (ready && code.length === CODE_LENGTH) room.open(code);
              }}
            >
              <input value={code} placeholder={t("roomCodePlaceholder")} aria-label={t("roomCode")} autoCapitalize="characters" autoComplete="off" autoFocus={!!room.name} onChange={(e) => setCode(cleanCode(e.target.value))} />
              <button className="button small primary" disabled={!ready || code.length !== CODE_LENGTH}>
                {t("roomJoin")}
              </button>
            </form>
          ) : (
            <>
              <button className="button primary" disabled={!ready} onClick={() => room.open()}>
                {t("roomNearby")}
              </button>
              <button className="link" onClick={() => setTyping(true)}>
                {t("roomHaveCode")}
              </button>
            </>
          )}
          <p className="muted small">{t("roomPrivacy")}</p>
        </>
      )}
    </Dialog>
  );
}

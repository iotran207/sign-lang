// Màn chính "Phụ đề": camera phủ kín, câu nói hiện to như phụ đề phim trên tấm kính. Đánh vần vài từ khoá bằng tay →
// AI viết thành câu → đọc to. Mọi nội dung (lời nhắc, chữ đang ghép, câu, lỗi, lời linh vật) hiện ở một chỗ: tấm phụ đề.
import { useCallback, useEffect, useLayoutEffect, useRef, useState, type CSSProperties } from "react";
import { useAssistant } from "../ai/useAssistant";
import { useChat } from "../ai/useChat";
import { kvGet, kvSet } from "../db";
import { handsRaised, type BodyFrame } from "../lib/bodyFeatures";
import { fitText } from "../lib/fitText";
import { WordGapTracker, appendSign, endWord } from "../lib/hold";
import { t } from "../lib/i18n";
import { suggest, type Suggestions } from "../lib/motion";
import type { Mood } from "../scene/engine";
import { useModel } from "../state/models";
import { useMotionModel } from "../state/motions";
import { keys } from "../state/keys";
import { useSettings } from "../state/settings";
import { useRoom } from "../state/room";
import { Dialog } from "../ui/Dialog";
import { Icon, type IconName } from "../ui/Icon";
import { Scene } from "../ui/Scene";
import { useWide } from "../ui/hooks";
import { useHandCamera, type CameraStatus, type Facing, type FrameInfo } from "../vision/useHandCamera";
import { useMotionClips } from "../vision/useMotionClips";
import { useSignRecognizer } from "../vision/useSignRecognizer";
import { Consent } from "./Consent";
import { Conversation, PartnerSheet } from "./Conversation";
import { KeyBox } from "./KeyBox";
import { Menu } from "./Menu";
import { PartnerCam } from "./PartnerCam";
import { Tools, type Tool } from "./Tools";
import { Workspace } from "./Workspace";

// Tự nói hộ: hạ tay chừng này là hết câu; sau đó hiện câu một nhịp để kịp bấm huỷ rồi mới nói.
const SENTENCE_GAP_MS = 2_500;
const SPEAK_DELAY_MS = 1_200;

const dropLastChar = (s: string) => [...s.trimEnd()].slice(0, -1).join("");

type Mode = "letters" | "motion"; // đánh vần từng chữ / ký cả từ bằng tay, cánh tay và thân người
const MODES: [Mode, string][] = [["letters", "modeLetters"], ["motion", "modeMotion"]];

type Main = { label: string; icon?: IconName; onPress: () => void; strong?: boolean };

export function TalkScreen() {
  const { classifier } = useModel();
  const { settings, update } = useSettings();
  const wide = useWide();
  const [facing, setFacing] = useState<Facing>("user");
  const [text, setText] = useState("");
  const [open, setOpen] = useState<"menu" | "settings" | "keys" | "partner" | "room" | null>(() => (location.hash.startsWith("#phong=") ? "room" : null));
  const [chatting, setChatting] = useState(false);
  const [message, setMessage] = useState("");
  const [spoken, setSpoken] = useState("");
  const [drawn, setDrawn] = useState(false); // cảnh 3D đã vẽ được kính; chưa thì các nút tự tô nền đặc
  const chat = useChat();
  const nearby = useRoom();
  const ai = useAssistant(nearby.say);
  const { phase } = ai;
  // Đang nhắn tin hoặc mở hộp thoại: camera vẫn chạy (khỏi mở lại) nhưng bỏ qua ký hiệu và nhả micro cho bàn phím.
  // Facecam: both = hai camera cùng mở; turns = máy chỉ mở được một camera một lúc nên hai bên đổi lượt.
  const [duo, setDuo] = useState<"off" | "both" | "turns">("off");
  const [turn, setTurn] = useState<"me" | "partner">("me");
  const [duoNote, setDuoNote] = useState<string | null>(null);
  const theirTurn = duo === "turns" && turn === "partner";
  const away = chatting || open !== null;
  const paused = away || theirTurn;
  const [mode, setMode] = useState<Mode>(() => (kvGet("signMode") === "motion" ? "motion" : "letters"));
  const motionMode = mode === "motion";
  const motionModel = useMotionModel(motionMode);

  const { pred, progress, onFeatures } = useSignRecognizer(classifier, (display) => setText((prev) => appendSign(prev, display)));
  const gap = useRef(new WordGapTracker());
  const sentenceGap = useRef(new WordGapTracker(SENTENCE_GAP_MS));
  const [sentenceEnded, setSentenceEnded] = useState(false);
  const handleFeatures = useCallback(
    (features: Float64Array | null, info: FrameInfo) => {
      if (paused || motionMode) return onFeatures(null, info);
      const now = Date.now();
      if (gap.current.update(features !== null, now)) setText(endWord);
      if (sentenceGap.current.update(features !== null, now)) setSentenceEnded(true);
      else if (features) setSentenceEnded(false);
      onFeatures(features, info);
    },
    [onFeatures, paused, motionMode],
  );

  // Chế độ động tác: giơ tay ký một từ rồi hạ tay. Chắc thì tự điền, chưa chắc thì đưa gợi ý để chạm chọn.
  const [guess, setGuess] = useState<(Suggestions & { before: string; chosen: string | null }) | null>(null);
  const motion = useMotionClips((features) => {
    const found = paused || !motionModel ? null : suggest(motionModel, features);
    if (!found) return;
    const chosen = found.autoFill ? found.options[0] : null;
    setGuess({ ...found, before: text, chosen });
    if (chosen) setText(appendSign(text, chosen));
  });
  const { onBodyFrame } = motion;
  const handleBody = useCallback(
    (frame: BodyFrame | null, at: number, aspect: number) => {
      onBodyFrame(paused ? null : frame, at, aspect);
      const raised = !paused && !!frame && handsRaised(frame.body, aspect);
      if (sentenceGap.current.update(raised, at)) setSentenceEnded(true);
      else if (raised) setSentenceEnded(false);
    },
    [onBodyFrame, paused],
  );
  // Chạm một gợi ý: thay từ vừa điền, hoặc thêm vào nếu câu nháp đã bị sửa sau đó.
  const pick = (word: string) => {
    if (!guess || word === guess.chosen) return;
    const untouched = text === (guess.chosen ? appendSign(guess.before, guess.chosen) : guess.before);
    const before = untouched ? guess.before : text;
    setText(appendSign(before, word));
    setGuess({ ...guess, before, chosen: word });
  };
  const changeMode = (next: Mode) => {
    kvSet("signMode", next);
    setMode(next);
    setGuess(null);
    motion.reset();
  };
  const unsure = !!guess && !guess.chosen;

  // Tự nói hộ: hết câu thì tự viết câu (đang bận thì chờ xong câu trước), có câu thì tự nói.
  const { start, speakAndSave } = ai;
  const say = useCallback(
    (sentence: string, draft: string) => {
      setSpoken(sentence); // giữ câu trên màn hình trong lúc đang nói
      speakAndSave(sentence, draft);
    },
    [speakAndSave],
  );
  useEffect(() => {
    if (!settings.interpreter || paused || !sentenceEnded || unsure || !text.trim() || (phase.kind !== "idle" && phase.kind !== "error")) return;
    setSentenceEnded(false);
    setText(""); // xoá ngay để ký hiệu tiếp theo vào câu mới
    setGuess(null);
    start(text);
  }, [settings.interpreter, paused, sentenceEnded, unsure, text, phase.kind, start]);
  useEffect(() => {
    if (!settings.interpreter || phase.kind !== "suggestion") return;
    const timer = setTimeout(() => say(phase.sentence, phase.draft), SPEAK_DELAY_MS);
    return () => clearTimeout(timer);
  }, [settings.interpreter, phase, say]);

  // Vỗ tay 2 lần = bấm "Nói giúp mình" (chỉ khi đang soạn và đã có chữ)
  const clap = () => {
    if (text.trim() && (phase.kind === "idle" || phase.kind === "error")) start(text);
  };
  const camera = useHandCamera({ facing, enabled: !theirTurn, onFeatures: handleFeatures, onBody: motionMode ? handleBody : undefined, onClap: settings.clapToComplete && !paused ? clap : undefined });
  const blocked = camera.status === "ask" || camera.status === "error" || camera.status === "broken";

  // ---------- Facecam ----------
  const takeTurns = () => {
    setDuo("turns");
    setTurn("me");
    setDuoNote("duoTurns");
    camera.retry(); // camera chính có thể đã bị máy ngắt khi mở camera kia
  };
  const watchPartner = (status: CameraStatus, muted: boolean) => {
    if (duo !== "both") return;
    if (status === "none") {
      setDuo("off");
      setDuoNote("duoOneCamera");
    } else if (status === "error" || muted) takeTurns();
  };
  useEffect(() => {
    if (duo === "both" && (camera.muted || camera.status === "error")) takeTurns();
  }, [duo, camera.muted, camera.status]);
  // Mình nói xong thì tới lượt họ
  const wasSpeaking = useRef(false);
  useEffect(() => {
    if (wasSpeaking.current && !ai.speaking && duo === "turns") setTurn("partner");
    wasSpeaking.current = ai.speaking;
  }, [ai.speaking, duo]);
  useEffect(() => {
    if (!duoNote) return;
    const timer = setTimeout(() => setDuoNote(null), 6_000);
    return () => clearTimeout(timer);
  }, [duoNote]);

  const mood: Mood = ai.speaking
    ? "speaking"
    : chatting
      ? chat.mood
      : phase.kind === "loading"
        ? "thinking"
        : phase.kind === "suggestion"
          ? "happy"
          : pred || motion.status === "recording"
            ? "listening"
            : "idle";

  const motionNote = theirTurn
    ? null
    : camera.body === "broken"
      ? "modelError"
      : camera.status !== "on" || camera.body === "loading" || !motionModel
        ? "motionLoading"
        : motion.status === "recording"
          ? "motionLooking"
          : motion.status === "none"
            ? "motionNoBody"
            : motion.missed
              ? "motionMissed"
              : null;

  // ---------- Phụ đề ----------
  const composing = !chatting && phase.kind === "idle" && !ai.speaking;
  const draft = text.trim();
  const asking = composing && !draft && !theirTurn ? nearby.requests[0] : undefined; // máy khác đang xin vào phòng
  // Chữ đang giữ hiện ngay cuối câu và đầy màu dần; đầy là chốt, lúc đó nó đã nằm trong text.
  const ghost = composing && !blocked && pred && progress > 0 && progress < 1 ? pred.display : null;
  const line = chatting
    ? chat.busy
      ? t("mascotThinking")
      : (chat.reply ?? t("mascotHello"))
    : phase.kind === "suggestion"
      ? phase.sentence
      : phase.kind === "error"
        ? phase.message
        : phase.kind === "loading"
          ? phase.draft
          : ai.speaking
            ? spoken
            : asking
              ? t("roomAsks", { name: asking.name })
              : theirTurn
              ? t("duoTheirTurn")
              : blocked
              ? t(camera.status === "ask" ? "cameraAsk" : camera.status === "broken" ? "modelError" : "cameraError")
              : draft || (ghost ? "" : camera.status === "loading" ? t("loading") : t(motionMode ? "motionHint" : settings.interpreter ? "interpreterHint" : "draftHint"));
  const quiet = phase.kind === "loading" || (composing && theirTurn) || (composing && !draft && !ghost && !asking);

  const stage = useRef<HTMLElement>(null);
  const caption = useRef<HTMLDivElement>(null);
  const [room, setRoom] = useState({ width: 320, height: 200, max: 34 });
  useLayoutEffect(() => {
    const fit = () => {
      const w = caption.current!.clientWidth - 48;
      const h = stage.current!.clientHeight;
      setRoom((r) => (r.width === w && r.height === h * 0.36 ? r : { width: w, height: h * 0.36, max: Math.min(64, Math.max(26, w / 9.5)) }));
    };
    const watch = new ResizeObserver(fit);
    watch.observe(stage.current!);
    fit();
    return () => watch.disconnect();
  }, []);
  const fontSize = fitText(line + (ghost ?? ""), room.width, room.height, quiet || chatting || blocked ? Math.min(room.max, 34) : room.max);

  // ---------- Nút ----------
  const toggleChat = () => {
    ai.cancel(); // không để câu viết dở tự đọc lên trong lúc nhắn tin
    setMessage("");
    setChatting((v) => !v);
  };
  const speakNow = () => {
    if (phase.kind !== "suggestion") return;
    say(phase.sentence, phase.draft);
    if (!settings.interpreter) setText("");
    setGuess(null);
  };
  const busy = phase.kind === "loading" || phase.kind === "suggestion" || phase.kind === "error";
  // Nút chính chỉ hiện khi có việc để làm; lúc rảnh, chỗ đó là nút chọn cách ký.
  const main: Main | null =
    phase.kind === "loading"
      ? { label: t("cancel"), onPress: ai.cancel }
      : phase.kind === "error"
        ? phase.message === t("errMissingKey") || phase.message === t("errBadKey")
          ? { label: t("keysAdd"), onPress: () => setOpen("keys"), strong: true }
          : { label: t("retry"), icon: "retry", onPress: ai.retry, strong: true }
        : phase.kind === "suggestion"
          ? { label: t("speak"), icon: "speak", onPress: speakNow, strong: true }
          : asking
            ? { label: t("roomYes"), onPress: () => nearby.answer(asking.id, true), strong: true }
            : theirTurn
              ? { label: t("duoBack"), onPress: () => setTurn("me") }
              : blocked
                ? { label: t("cameraRetry"), icon: "retry", onPress: camera.retry, strong: true }
                : draft && !settings.interpreter
                  ? { label: t("smooth"), onPress: () => start(text), strong: true }
                  : null;
  const erasing = composing && !!draft && !asking && !theirTurn;

  const toggleDuo = () => {
    setDuo(duo === "off" ? "both" : "off");
    setTurn("me");
    setDuoNote(null);
  };
  const others = nearby.members.length - 1;
  const roomState = nearby.inRoom ? t("roomWith", { n: others }) : t(nearby.status === "off" ? "off" : "on");
  const then = (act: () => void) => () => (setOpen(null), act());
  const tools: Tool[] = [
    { icon: "camera", label: t("flip"), state: t(facing === "user" ? "cameraFront" : "cameraBack"), onPress: then(() => setFacing((f) => (f === "user" ? "environment" : "user"))) },
    { icon: "duo", label: "Facecam", state: t("duoState"), on: duo !== "off", onPress: then(toggleDuo) },
    { icon: "nearby", label: t("room"), state: roomState, on: nearby.status !== "off", onPress: () => setOpen("room") },
    { icon: "auto", label: t("chipInterpreter"), state: t(settings.interpreter ? "on" : "off"), on: settings.interpreter, onPress: then(() => update({ interpreter: !settings.interpreter })) },
    { icon: "settings", label: t("settingsTitle"), onPress: () => setOpen("settings") },
  ];
  // Đang bật thứ gì chạy ngầm thì nhắc bằng một dòng nhỏ ở trên cùng
  const request = !asking && nearby.requests[0]; // đang viết dở thì không chen vào tấm phụ đề
  const running = request ? t("roomAsks", { name: request.name }) : [settings.interpreter && t("interpreterOn"), nearby.inRoom && t("roomWith", { n: others })].filter(Boolean).join(" · ");

  // Phím tắt trên máy tính; đang gõ chữ hoặc đang mở hộp thoại thì nhường phím cho chỗ đó.
  const press = useRef((_: KeyboardEvent) => {});
  press.current = (e) => {
    if (e.repeat && e.key !== "Backspace") return;
    if ((e.target as Element).closest("input, textarea, button, select, dialog") || document.querySelector("dialog[open]")) return;
    if (e.key === "Enter" && main?.strong) main.onPress();
    else if (e.key === "Backspace" && composing) setText(dropLastChar);
    else if (e.key === "Escape" && busy) ai.cancel();
    else return;
    e.preventDefault();
  };
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => press.current(e);
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, []);

  const signing = !wide && composing && (motion.status === "recording" || !!pred); // trên điện thoại thì né ra cho khỏi che tay
  const petSize = Math.round(Math.min(room.width * 0.48, room.height * 0.8, 320) * (signing ? 0.6 : 1));
  return (
    <div className={drawn ? "talk" : "talk plain"}>
      <main className="stage" ref={stage} style={{ "--pet": `${petSize}px` } as CSSProperties}>
        <video ref={camera.videoRef} className={facing === "user" ? "feed mirror" : "feed"} playsInline muted autoPlay hidden={blocked || theirTurn} />
        <Scene stage={stage} video={camera.video} mood={mood} mirror={facing === "user"} petSize={petSize} drawHand={camera.drawHand} onDrawn={setDrawn} />

        {running && (
          <button className={request ? "running urgent" : "running"} onClick={() => setOpen(request || nearby.inRoom ? "room" : "menu")}>
            {running}
          </button>
        )}
        {duo !== "off" && (
          <PartnerCam
            facing={facing === "user" ? "environment" : "user"}
            motionMode={motionMode}
            enabled={duo === "both" || theirTurn}
            turns={duo === "turns"}
            paused={away}
            other={camera.currentCamera}
            onStatus={watchPartner}
            onSentence={() => duo === "turns" && setTurn("me")}
            onTap={() => setTurn(theirTurn ? "me" : "partner")}
            onClose={toggleDuo}
          />
        )}
        <div className="bottom">
          <button id="pet" className="pet" aria-label={t(chatting ? "closeChat" : "askMascot")} onClick={toggleChat}>
            {!drawn && <img src="./mascot.png" alt="" />}
          </button>
          {nearby.incoming && (
            <button className="incoming" aria-live="polite" onClick={() => (nearby.dismiss(), !wide && setOpen("partner"))}>
              <small>{nearby.incoming.from}</small>
              {nearby.incoming.text}
            </button>
          )}
          <div id="g-caption" data-glass="card" className="caption" ref={caption}>
            <p className={quiet ? "line quiet" : "line"} style={{ fontSize }} aria-live="polite">
              {line}
              {ghost && (
                <span className="ghost" style={{ "--done": `${Math.round(progress * 100)}%` } as CSSProperties}>
                  {draft && [...ghost].length > 1 ? ` ${ghost}` : ghost}
                </span>
              )}
            </p>
            {phase.kind === "loading" && <p className="note">{t("smoothing")}</p>}
            {camera.status === "ask" && !chatting && <p className="note">{t("cameraAskHint")}</p>}
            {motionMode && composing && !blocked && motionNote && <p className="note">{t(motionNote)}</p>}
            {motionMode && composing && guess && (
              <div className="guesses">
                <span>{t(guess.chosen ? "motionFix" : "motionAsk")}</span>
                {guess.options.map((word) => (
                  <button key={word} className="chip" aria-pressed={word === guess.chosen} onClick={() => pick(word)}>
                    {word}
                  </button>
                ))}
              </div>
            )}
            {duoNote && composing && <p className="note">{t(duoNote)}</p>}
            {ai.toast && composing && <p className="note">{ai.toast}</p>}
            {phase.kind === "suggestion" &&
              phase.used.map((m) => (
                <button key={m.id} className="used" onClick={() => ai.exclude(m.id)} aria-label={`${t("excludeMemory")}: ${m.text}`}>
                  <span>
                    {t("usedMemories")} {m.text}
                  </span>
                  <Icon name="close" size={18} />
                </button>
              ))}
          </div>

          {chatting ? (
            <form
              className="row"
              onSubmit={(e) => {
                e.preventDefault();
                chat.send(message);
                setMessage("");
              }}
            >
              <button id="g-left" type="button" data-glass="soft" className="round big" aria-label={t("closeChat")} onClick={toggleChat}>
                <Icon name="close" />
              </button>
              <input id="g-main" data-glass="card" value={message} onChange={(e) => setMessage(e.target.value)} placeholder={t("mascotPlaceholder")} aria-label={t("mascotPlaceholder")} maxLength={300} enterKeyHint="send" autoFocus />
              <button id="g-right" data-glass="main" className="round big" aria-label={t("send")} disabled={!message.trim() || chat.busy}>
                <Icon name="arrowUp" />
              </button>
            </form>
          ) : (
            <div className="row">
              {(busy && phase.kind !== "loading") || asking ? (
                <button id="g-left" data-glass="soft" className="round big" aria-label={t(asking ? "roomNo" : "cancel")} onClick={() => (asking ? nearby.answer(asking.id, false) : ai.cancel())}>
                  <Icon name="close" />
                </button>
              ) : (
                phase.kind !== "loading" && (
                  <button id="g-left" data-glass="soft" className="round big" aria-label={t("menu")} onClick={() => setOpen("menu")}>
                    <Icon name="menu" />
                  </button>
                )
              )}
              {main ? (
                <button id="g-main" data-glass={main.strong ? "main" : "soft"} className={main.strong ? "pill strong" : "pill"} onClick={main.onPress}>
                  {main.icon && <Icon name={main.icon} />}
                  {main.label}
                </button>
              ) : (
                <div id="g-main" data-glass="soft" className="modes" role="radiogroup" aria-label={t("mode")}>
                  {MODES.map(([value, label]) => (
                    <button key={value} role="radio" aria-checked={mode === value} onClick={() => changeMode(value)}>
                      {t(label)}
                    </button>
                  ))}
                </div>
              )}
              {phase.kind === "suggestion" && (
                <button id="g-right" data-glass="soft" className="round big" aria-label={t("retry")} onClick={ai.retry}>
                  <Icon name="retry" />
                </button>
              )}
              {erasing && <EraseButton onErase={() => setText(dropLastChar)} onClear={() => (setText(""), setGuess(null))} />}
              {!erasing && !asking && !busy && !wide && (
                <button id="g-right" data-glass="soft" className="round big" aria-label={t(nearby.inRoom ? "conversation" : "partnerReply")} onClick={() => setOpen("partner")}>
                  <Icon name="chat" />
                </button>
              )}
            </div>
          )}
        </div>
      </main>

      {wide && <Conversation />}
      {open === "partner" &&
        (nearby.inRoom ? (
          <Dialog title={t("conversation")} onClose={() => setOpen(null)}>
            <Conversation />
          </Dialog>
        ) : (
          <PartnerSheet onClose={() => setOpen(null)} />
        ))}
      {open === "room" && <Workspace onClose={() => setOpen(null)} />}
      {open === "menu" && <Tools tools={tools} onClose={() => setOpen(null)} />}
      {open === "keys" && (
        <Dialog
          title={t("keysTitle")}
          onClose={() => {
            setOpen(null);
            if (keys().openai) ai.retry(); // vừa dán khoá xong thì viết luôn câu đang dở
          }}
        >
          <KeyBox />
        </Dialog>
      )}
      {open === "settings" && <Menu onClose={() => setOpen(null)} />}
      <Consent phase={phase} onToggle={ai.toggle} onNever={ai.neverUse} onConfirm={ai.confirm} onClose={ai.cancel} />
    </div>
  );
}

const LONG_PRESS_MS = 550;

// Bấm: xoá một chữ. Giữ: xoá hết.
function EraseButton({ onErase, onClear }: { onErase: () => void; onClear: () => void }) {
  const timer = useRef(0);
  const cleared = useRef(false);
  const stop = () => clearTimeout(timer.current);
  useEffect(() => stop, []);
  return (
    <button
      id="g-right"
      data-glass="soft"
      className="round big"
      aria-label={t("backspace")}
      title={`${t("backspace")} (${t("clear")})`}
      onPointerDown={() => {
        cleared.current = false;
        timer.current = window.setTimeout(() => {
          cleared.current = true;
          onClear();
        }, LONG_PRESS_MS);
      }}
      onPointerUp={stop}
      onPointerLeave={stop}
      onContextMenu={(e) => e.preventDefault()}
      onClick={() => !cleared.current && onErase()}
    >
      <Icon name="backspace" />
    </button>
  );
}

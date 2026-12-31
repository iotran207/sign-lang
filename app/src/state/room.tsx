// Phòng trò chuyện giữa các máy ở gần (Workspace). Bật rồi thì lần mở app sau tự nối lại.
import { createContext, useCallback, useContext, useEffect, useMemo, useRef, useState, type ReactNode } from "react";
import { addMessage, kvGet, kvSet } from "../db";
import { codeFor, publicAddress, randomCode } from "../room/network";
import { Room, cleanName, peerMaker, type RoomState } from "../room/room";

const PEER = import.meta.env.VITE_PEER_SERVER ? { ...urlParts(import.meta.env.VITE_PEER_SERVER) } : {}; // trống = máy chủ công cộng của PeerJS
function urlParts(text: string) {
  const u = new URL(text);
  return { host: u.hostname, port: Number(u.port) || (u.protocol === "https:" ? 443 : 80), path: u.pathname, secure: u.protocol === "https:" };
}

export type Incoming = { id: number; from: string; text: string };
type Ctx = RoomState & {
  name: string;
  setName: (name: string) => void;
  open: (code?: string) => void; // không có mã: phòng của mạng Wi-Fi đang dùng
  close: () => void;
  say: (text: string) => void;
  answer: (id: string, ok: boolean) => void;
  inRoom: boolean;
  incoming: Incoming | null; // lời vừa nhận, hiện một lúc rồi tắt
  dismiss: () => void;
};
const RoomContext = createContext<Ctx | null>(null);

export function RoomProvider({ children }: { children: ReactNode }) {
  const [state, setState] = useState<RoomState>({ status: "off", code: "", members: [], requests: [] });
  const [name, setNameState] = useState(() => kvGet("roomName") ?? "");
  const [incoming, setIncoming] = useState<Incoming | null>(null);
  const count = useRef(0);
  const attempt = useRef(0);
  const room = useMemo(
    () =>
      new Room({
        makePeer: peerMaker(PEER),
        onState: setState,
        onMessage: (from, text) => {
          setIncoming({ id: ++count.current, from, text });
          addMessage("partner", text, null, from).catch((err) => console.warn("Không lưu được lời nhắn:", err));
        },
        store: { get: (k) => kvGet(`room.${k}`), set: (k, v) => kvSet(`room.${k}`, v) },
      }),
    [],
  );

  const setName = useCallback((value: string) => {
    setNameState(value);
    kvSet("roomName", cleanName(value) || null);
  }, []);
  const open = useCallback(
    async (code?: string) => {
      const mine = ++attempt.current;
      kvSet("roomOn", code ?? "wifi");
      setState((s) => ({ ...s, status: "searching" }));
      let target = code;
      if (!target) {
        const address = await publicAddress().catch(() => null);
        target = address ? await codeFor(address) : (kvGet("roomSpare") ?? randomCode());
        if (!address) kvSet("roomSpare", target); // không dò được mạng: dùng mã riêng, máy khác phải gõ mã
      }
      if (mine === attempt.current) room.start(target, cleanName(kvGet("roomName")) || "?");
    },
    [room],
  );
  const close = useCallback(() => {
    attempt.current++;
    kvSet("roomOn", null);
    room.stop();
  }, [room]);

  useEffect(() => {
    const saved = kvGet("roomOn");
    if (saved) void open(saved === "wifi" ? undefined : saved);
    return () => {
      attempt.current++;
      room.stop();
    };
  }, [open, room]);
  useEffect(() => {
    if (!incoming) return;
    const timer = setTimeout(() => setIncoming(null), 9_000);
    return () => clearTimeout(timer);
  }, [incoming]);

  const inRoom = state.status === "guest" || (state.status === "host" && state.members.length > 1);
  const value = useMemo<Ctx>(
    () => ({ ...state, name, setName, open, close, say: (text) => room.say(text), answer: (id, ok) => room.answer(id, ok), inRoom, incoming, dismiss: () => setIncoming(null) }),
    [state, name, setName, open, close, room, inRoom, incoming],
  );
  return <RoomContext.Provider value={value}>{children}</RoomContext.Provider>;
}

export function useRoom() {
  const ctx = useContext(RoomContext);
  if (!ctx) throw new Error("useRoom phải nằm trong RoomProvider");
  return ctx;
}

// Một phòng trò chuyện giữa các máy ở gần. Máy vào trước giữ phòng (chủ phòng), máy sau nối tới nó; chủ phòng chuyển lời
// giữa các máy. Lời nhắn đi thẳng giữa các máy qua WebRTC (đã mã hoá); máy chủ PeerJS chỉ giúp các máy tìm thấy nhau.
// Máy lạ phải được chủ phòng đồng ý. Đồng ý rồi thì máy đó giữ một "thẻ", lần sau tự vào.
import type { DataConnection, Peer, PeerOptions } from "peerjs";

export type Member = { id: string; name: string };
export type RoomStatus = "off" | "searching" | "waiting" | "host" | "guest" | "refused" | "offline";
export type RoomState = { status: RoomStatus; code: string; members: Member[]; requests: Member[] };

type Packet =
  | { t: "hello"; host: string } // chủ phòng xưng danh
  | { t: "join"; name: string; pass?: string }
  | { t: "welcome"; pass: string }
  | { t: "members"; list: Member[] }
  | { t: "say"; text: string; from?: string }
  | { t: "refused" };

export type MakePeer = (id: string | null) => Promise<Peer>;
type Options = {
  makePeer: MakePeer;
  onState: (state: RoomState) => void;
  onMessage: (from: string, text: string) => void;
  store: { get: (key: string) => string | null; set: (key: string, value: string) => void };
  retryMs?: number;
};

export const MAX_TEXT = 300;
export const MAX_NAME = 24;
const MAX_GUESTS = 12;
const MAX_REQUESTS = 5;
const MIN_GAP_MS = 150; // tin dồn dập hơn thế thì bỏ
const JOIN_TIMEOUT_MS = 8_000;

const line = (v: unknown, max: number) => (typeof v === "string" ? v.replace(/\s+/g, " ").trim().slice(0, max) : "");
export const cleanName = (v: unknown) => line(v, MAX_NAME);
const roomId = (code: string) => `handspeak-phong-${code}`;

export const peerMaker = (options: PeerOptions): MakePeer => async (id) => {
  const { Peer } = await import("peerjs");
  return id === null ? new Peer(options) : new Peer(id, options);
};

type Guest = { conn: DataConnection; member: Member; inside: boolean; lastAt: number };

export class Room {
  private state: RoomState = { status: "off", code: "", members: [], requests: [] };
  private peer: Peer | null = null;
  private guests = new Map<DataConnection, Guest>();
  private host: DataConnection | null = null;
  private run = 0; // tăng mỗi lần bắt đầu lại, để việc cũ còn dở tự bỏ
  private name = "";
  private timer: ReturnType<typeof setTimeout> | undefined;

  constructor(private options: Options) {}

  start(code: string, name: string) {
    this.stop();
    this.name = cleanName(name);
    this.set({ status: "searching", code });
    void this.open(this.run);
  }

  stop() {
    this.run++;
    clearTimeout(this.timer);
    this.close();
    this.set({ status: "off", code: "", members: [], requests: [] });
  }

  say(text: string) {
    const clean = line(text, MAX_TEXT);
    if (!clean) return;
    if (this.state.status === "guest") this.host?.send({ t: "say", text: clean } satisfies Packet);
    else if (this.state.status === "host") this.tell({ t: "say", text: clean, from: this.name });
  }

  answer(id: string, ok: boolean) {
    const guest = [...this.guests.values()].find((g) => g.member.id === id && !g.inside);
    if (!guest) return;
    if (ok) this.admit(guest, crypto.randomUUID());
    else {
      guest.conn.send({ t: "refused" } satisfies Packet);
      this.guests.delete(guest.conn);
      setTimeout(() => guest.conn.close(), 500); // để lời từ chối kịp tới nơi
    }
    this.refresh();
  }

  private set(patch: Partial<RoomState>) {
    this.state = { ...this.state, ...patch };
    this.options.onState(this.state);
  }

  private close() {
    this.peer?.destroy();
    this.peer = this.host = null;
    this.guests.clear();
  }

  private again(run: number, status: RoomStatus = "searching") {
    if (run !== this.run) return;
    this.run++;
    this.close();
    this.set({ status, members: [], requests: [] });
    const next = this.run;
    const wait = this.options.retryMs ?? (status === "offline" ? 5_000 : 700);
    clearTimeout(this.timer);
    // Lệch nhau ngẫu nhiên để khi chủ phòng rời đi, các máy còn lại không cùng giành phòng
    this.timer = setTimeout(() => void this.open(next), wait * (1 + Math.random()));
  }

  // Thử giữ phòng; đã có người giữ thì xin vào.
  private async open(run: number) {
    const peer = await this.options.makePeer(roomId(this.state.code)).catch(() => null);
    if (run !== this.run) return peer?.destroy();
    if (!peer) return this.again(run, "offline");
    this.peer = peer;
    peer.on("open", () => run === this.run && (this.set({ status: "host" }), this.refresh()));
    peer.on("connection", (conn) => run === this.run && this.greet(conn));
    peer.on("disconnected", () => run === this.run && !peer.destroyed && peer.reconnect());
    peer.on("error", (err) => {
      if (run !== this.run) return;
      if (err.type === "unavailable-id") {
        peer.destroy();
        void this.join(run);
      } else if (this.state.status !== "host" || peer.destroyed) this.again(run, "offline");
    });
  }

  // ---------- Khách ----------
  private async join(run: number) {
    const peer = await this.options.makePeer(null).catch(() => null);
    if (run !== this.run) return peer?.destroy();
    if (!peer) return this.again(run, "offline");
    this.peer = peer;
    clearTimeout(this.timer);
    this.timer = setTimeout(() => this.again(run), JOIN_TIMEOUT_MS); // chủ phòng vừa tắt máy thì không ai trả lời
    peer.on("error", (err) => run === this.run && this.state.status !== "guest" && this.again(run, err.type === "peer-unavailable" ? "searching" : "offline"));
    peer.on("open", () => {
      if (run !== this.run) return;
      const conn = (this.host = peer.connect(roomId(this.state.code), { reliable: true }));
      let hostId = "";
      conn.on("close", () => run === this.run && this.state.status !== "refused" && this.again(run));
      conn.on("data", (raw) => {
        if (run !== this.run) return;
        const msg = raw as Packet;
        if (msg?.t === "hello") {
          hostId = line(msg.host, 64);
          clearTimeout(this.timer);
          this.set({ status: "waiting" });
          conn.send({ t: "join", name: this.name, pass: this.options.store.get(`pass.${hostId}`) ?? undefined } satisfies Packet);
        } else if (msg?.t === "welcome") {
          this.options.store.set(`pass.${hostId}`, line(msg.pass, 64));
          this.set({ status: "guest" });
        } else if (msg?.t === "members" && Array.isArray(msg.list)) {
          this.set({ members: msg.list.slice(0, MAX_GUESTS + 1).map((m) => ({ id: line(m?.id, 64), name: cleanName(m?.name) })) });
        } else if (msg?.t === "say") this.hear(msg.from, msg.text);
        else if (msg?.t === "refused") {
          this.set({ status: "refused" });
          this.run++;
          this.close();
        }
      });
    });
  }

  // ---------- Chủ phòng ----------
  private me() {
    const id = this.options.store.get("id") ?? crypto.randomUUID();
    this.options.store.set("id", id);
    return id;
  }

  private passes = (): string[] => JSON.parse(this.options.store.get("passes") ?? "[]");

  private greet(conn: DataConnection) {
    if (this.guests.size >= MAX_GUESTS + MAX_REQUESTS) return conn.close();
    conn.on("open", () => conn.send({ t: "hello", host: this.me() } satisfies Packet));
    conn.on("close", () => this.guests.delete(conn) && this.refresh());
    conn.on("data", (raw) => {
      const msg = raw as Packet;
      const guest = this.guests.get(conn);
      if (msg?.t === "join" && !guest) {
        const waiting = [...this.guests.values()].filter((g) => !g.inside).length;
        const known = !!msg.pass && this.passes().includes(msg.pass);
        if (!known && waiting >= MAX_REQUESTS) return conn.close();
        const next: Guest = { conn, member: { id: crypto.randomUUID(), name: cleanName(msg.name) || "?" }, inside: false, lastAt: 0 };
        this.guests.set(conn, next);
        if (known) this.admit(next, msg.pass!);
        this.refresh();
      } else if (msg?.t === "say" && guest?.inside) {
        const now = Date.now();
        const text = line(msg.text, MAX_TEXT);
        if (!text || now - guest.lastAt < MIN_GAP_MS) return;
        guest.lastAt = now;
        this.hear(guest.member.name, text);
        this.tell({ t: "say", text, from: guest.member.name }, conn); // tên do chủ phòng ghi, khách không tự nhận tên người khác được
      }
    });
  }

  private admit(guest: Guest, pass: string) {
    guest.inside = true;
    this.options.store.set("passes", JSON.stringify([...new Set([pass, ...this.passes()])].slice(0, 50)));
    guest.conn.send({ t: "welcome", pass } satisfies Packet);
  }

  private tell(packet: Packet, except?: DataConnection) {
    for (const g of this.guests.values()) if (g.inside && g.conn !== except) g.conn.send(packet);
  }

  private refresh() {
    if (this.state.status !== "host") return;
    const all = [...this.guests.values()];
    const members = [{ id: "host", name: this.name }, ...all.filter((g) => g.inside).map((g) => g.member)];
    this.set({ members, requests: all.filter((g) => !g.inside).map((g) => g.member) });
    this.tell({ t: "members", list: members });
  }

  private hear(from: unknown, text: unknown) {
    const clean = line(text, MAX_TEXT);
    if (clean) this.options.onMessage(cleanName(from) || "?", clean);
  }
}

// Phòng trò chuyện, chạy trên mạng giả: đủ các bước giữ phòng, xin vào, đồng ý, từ chối, chuyển lời, chủ phòng rời đi.
import { beforeEach, expect, test, vi } from "vitest";
import { cleanCode, codeFor } from "../src/room/network";
import { MAX_TEXT, Room, type RoomState } from "../src/room/room";

type Fn = (...a: any[]) => void;
class Hub {
  handlers = new Map<string, Fn[]>();
  on(e: string, f: Fn) {
    this.handlers.set(e, [...(this.handlers.get(e) ?? []), f]);
  }
  emit(e: string, ...a: any[]) {
    for (const f of this.handlers.get(e) ?? []) f(...a);
  }
}
const net = new Map<string, FakePeer>();
class FakeConn extends Hub {
  other!: FakeConn;
  shut = false;
  send(data: unknown) {
    const copy = structuredClone(data);
    queueMicrotask(() => !this.shut && this.other.emit("data", copy));
  }
  close() {
    if (this.shut) return;
    this.shut = this.other.shut = true;
    queueMicrotask(() => (this.emit("close"), this.other.emit("close")));
  }
}
class FakePeer extends Hub {
  destroyed = false;
  conns: FakeConn[] = [];
  constructor(public id: string | null) {
    super();
    setTimeout(() => {
      if (id && net.has(id)) return this.emit("error", { type: "unavailable-id" });
      if (id) net.set(id, this);
      this.emit("open");
    });
  }
  connect(id: string) {
    const a = new FakeConn();
    const b = new FakeConn();
    a.other = b;
    b.other = a;
    this.conns.push(a);
    queueMicrotask(() => {
      const host = net.get(id);
      if (!host) return this.emit("error", { type: "peer-unavailable" });
      host.conns.push(b);
      host.emit("connection", b);
      queueMicrotask(() => (b.emit("open"), a.emit("open")));
    });
    return a;
  }
  reconnect() {}
  destroy() {
    if (this.destroyed) return;
    this.destroyed = true;
    if (this.id && net.get(this.id) === this) net.delete(this.id);
    this.conns.forEach((c) => c.close());
  }
}

function device(name: string) {
  const kv = new Map<string, string>();
  const heard: string[] = [];
  const d = { state: {} as RoomState, heard, kv, room: null as unknown as Room, go: () => d.room.start("ABC234", name) };
  d.room = new Room({
    makePeer: async (id) => new FakePeer(id) as any,
    onState: (s) => (d.state = s),
    onMessage: (from, text) => heard.push(`${from}: ${text}`),
    store: { get: (k) => kv.get(k) ?? null, set: (k, v) => void kv.set(k, v) },
    retryMs: 5,
  });
  return d;
}
const until = (f: () => boolean) => vi.waitFor(() => expect(f()).toBe(true), { interval: 2 });
beforeEach(() => net.clear());

async function pair() {
  const an = device("An");
  const binh = device("Bình");
  an.go();
  await until(() => an.state.status === "host");
  binh.go();
  await until(() => an.state.requests.length === 1);
  return { an, binh };
}

test("máy lạ phải được đồng ý mới nghe và nói được", async () => {
  const { an, binh } = await pair();
  expect(binh.state.status).toBe("waiting");
  an.room.say("bí mật");
  binh.room.say("cho vào với");
  await new Promise((r) => setTimeout(r, 10));
  expect([an.heard, binh.heard]).toEqual([[], []]);
  an.room.answer(an.state.requests[0].id, true);
  await until(() => binh.state.status === "guest" && binh.state.members.length === 2);
  an.room.say("chào Bình");
  binh.room.say("chào An");
  await until(() => an.heard.length === 1 && binh.heard.length === 1);
  expect([an.heard[0], binh.heard[0]]).toEqual(["Bình: chào An", "An: chào Bình"]);
});

test("máy đã được đồng ý thì lần sau tự vào", async () => {
  const { an, binh } = await pair();
  an.room.answer(an.state.requests[0].id, true);
  await until(() => binh.state.status === "guest");
  binh.room.stop();
  await until(() => an.state.members.length === 1);
  binh.go();
  await until(() => binh.state.status === "guest");
  expect(an.state.requests).toEqual([]);
});

test("bị từ chối thì dừng, không xin lại liên tục", async () => {
  const { an, binh } = await pair();
  an.room.answer(an.state.requests[0].id, false);
  await until(() => binh.state.status === "refused");
  await new Promise((r) => setTimeout(r, 30));
  expect(an.state.requests).toEqual([]);
  expect(binh.state.status).toBe("refused");
});

test("ba máy: chủ phòng chuyển lời, khách không mạo tên được, lời quá dài bị cắt", async () => {
  const { an, binh } = await pair();
  an.room.answer(an.state.requests[0].id, true);
  const chi = device("Chi");
  chi.go();
  await until(() => an.state.requests.length === 1);
  an.room.answer(an.state.requests[0].id, true);
  await until(() => chi.state.members.length === 3);
  (binh.room as any).host.send({ t: "say", from: "An", text: "x".repeat(MAX_TEXT + 50) });
  await until(() => chi.heard.length === 1);
  expect(chi.heard[0]).toBe(`Bình: ${"x".repeat(MAX_TEXT)}`);
  expect(binh.heard).toEqual([]);
});

test("chủ phòng rời đi thì máy còn lại giữ phòng", async () => {
  const { an, binh } = await pair();
  an.room.answer(an.state.requests[0].id, true);
  await until(() => binh.state.status === "guest");
  an.room.stop();
  await until(() => binh.state.status === "host");
});

test("cùng mạng ra cùng mã; mã gõ tay được làm sạch", async () => {
  expect(await codeFor("203.0.113.7")).toBe(await codeFor("203.0.113.7"));
  expect(await codeFor("203.0.113.7")).not.toBe(await codeFor("203.0.113.8"));
  expect(cleanCode(" abc-2 34xyz")).toBe("ABC234");
});

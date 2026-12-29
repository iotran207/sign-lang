// Toàn bộ dữ liệu nằm trong SQLite trên máy: mẫu huấn luyện, model cá nhân, lịch sử trò chuyện, trí nhớ.
import * as SQLite from "expo-sqlite";
import type { ExtractedMemory } from "./ai/deepseek";
import type { ModelJson } from "./lib/classifier";
import type { BodyEncoder } from "./lib/motion";
import type { Memory } from "./memory/retrieve";

const db = SQLite.openDatabaseSync("signa.db"); // giữ tên file cũ (trước khi đổi tên app thành HandSpeak) để không mất dữ liệu

db.execSync(`
  PRAGMA journal_mode = WAL;
  CREATE TABLE IF NOT EXISTS kv (key TEXT PRIMARY KEY NOT NULL, value TEXT NOT NULL);
  CREATE TABLE IF NOT EXISTS signs (label TEXT PRIMARY KEY NOT NULL, display TEXT NOT NULL, created_at INTEGER NOT NULL);
  CREATE TABLE IF NOT EXISTS samples (id INTEGER PRIMARY KEY AUTOINCREMENT, label TEXT NOT NULL, features TEXT NOT NULL, created_at INTEGER NOT NULL);
  CREATE INDEX IF NOT EXISTS samples_label ON samples (label);
  CREATE TABLE IF NOT EXISTS motions (label TEXT PRIMARY KEY NOT NULL, display TEXT NOT NULL, created_at INTEGER NOT NULL);
  CREATE TABLE IF NOT EXISTS motion_samples (
    id INTEGER PRIMARY KEY AUTOINCREMENT, label TEXT NOT NULL, features TEXT NOT NULL,
    embedding TEXT NOT NULL, encoder TEXT NOT NULL, created_at INTEGER NOT NULL
  );
  CREATE TABLE IF NOT EXISTS models (id INTEGER PRIMARY KEY AUTOINCREMENT, name TEXT NOT NULL, json TEXT NOT NULL, accuracy REAL, created_at INTEGER NOT NULL);
  CREATE TABLE IF NOT EXISTS messages (id INTEGER PRIMARY KEY AUTOINCREMENT, role TEXT NOT NULL, text TEXT NOT NULL, draft TEXT, created_at INTEGER NOT NULL);
  CREATE TABLE IF NOT EXISTS memories (
    id INTEGER PRIMARY KEY AUTOINCREMENT, text TEXT NOT NULL, category TEXT NOT NULL, event_date TEXT,
    tags TEXT NOT NULL, consent TEXT NOT NULL DEFAULT 'ask', source_message_id INTEGER, created_at INTEGER NOT NULL
  );
`);

// ---------- Cài đặt (key-value) ----------
export function kvGet(key: string): string | null {
  return db.getFirstSync<{ value: string }>("SELECT value FROM kv WHERE key = ?", key)?.value ?? null;
}

export function kvSet(key: string, value: string | null) {
  if (value === null) db.runSync("DELETE FROM kv WHERE key = ?", key);
  else db.runSync("INSERT OR REPLACE INTO kv (key, value) VALUES (?, ?)", key, value);
}

// ---------- Ký hiệu & mẫu ----------
export type Sign = { label: string; display: string; createdAt: number };

export async function listSigns(): Promise<Sign[]> {
  const rows = await db.getAllAsync<{ label: string; display: string; created_at: number }>(
    "SELECT * FROM signs ORDER BY created_at",
  );
  return rows.map((r) => ({ label: r.label, display: r.display, createdAt: r.created_at }));
}

export async function addSign(label: string, display: string) {
  await db.runAsync("INSERT INTO signs (label, display, created_at) VALUES (?, ?, ?)", label, display, Date.now());
}

export async function deleteSign(label: string) {
  await db.withTransactionAsync(async () => {
    await db.runAsync("DELETE FROM samples WHERE label = ?", label);
    await db.runAsync("DELETE FROM signs WHERE label = ?", label);
  });
}

export async function sampleCounts(): Promise<Record<string, number>> {
  const rows = await db.getAllAsync<{ label: string; n: number }>("SELECT label, COUNT(*) AS n FROM samples GROUP BY label");
  return Object.fromEntries(rows.map((r) => [r.label, r.n]));
}

export async function addSamples(label: string, features: number[][]) {
  if (!features.length) return;
  const now = Date.now();
  await db.withTransactionAsync(async () => {
    for (const f of features) {
      await db.runAsync("INSERT INTO samples (label, features, created_at) VALUES (?, ?, ?)", label, JSON.stringify(f), now);
    }
  });
}

export async function deleteSamples(label: string) {
  await db.runAsync("DELETE FROM samples WHERE label = ?", label);
}

export async function allSamples(): Promise<{ label: string; features: number[] }[]> {
  const rows = await db.getAllAsync<{ label: string; features: string }>("SELECT label, features FROM samples");
  return rows.map((r) => ({ label: r.label, features: JSON.parse(r.features) }));
}

// ---------- Ký hiệu động (thân + hai tay) ----------
// Bảng riêng, vì ký hiệu tĩnh ở trên được đưa vào huấn luyện MLP còn ký hiệu động thì so mẫu trực tiếp.
export type Motion = { label: string; display: string; samples: number };

export async function listMotions(): Promise<Motion[]> {
  return db.getAllAsync<Motion>(
    "SELECT m.label, m.display, COUNT(s.id) AS samples FROM motions m LEFT JOIN motion_samples s ON s.label = m.label GROUP BY m.label ORDER BY m.created_at",
  );
}

export async function addMotion(label: string, display: string) {
  await db.runAsync("INSERT INTO motions (label, display, created_at) VALUES (?, ?, ?)", label, display, Date.now());
}

export async function deleteMotion(label: string) {
  await db.withTransactionAsync(async () => {
    await db.runAsync("DELETE FROM motion_samples WHERE label = ?", label);
    await db.runAsync("DELETE FROM motions WHERE label = ?", label);
  });
}

const toJson = (v: ArrayLike<number>, digits: number) => JSON.stringify(Array.from(v, (x) => Number(x.toFixed(digits))));

export async function addMotionSample(label: string, features: ArrayLike<number>, encoder: BodyEncoder) {
  await db.runAsync(
    "INSERT INTO motion_samples (label, features, embedding, encoder, created_at) VALUES (?, ?, ?, ?, ?)",
    label,
    toJson(features, 4),
    toJson(encoder.embed(features), 6),
    encoder.id,
    Date.now(),
  );
}

export async function deleteLastMotionSample(label: string) {
  await db.runAsync("DELETE FROM motion_samples WHERE id = (SELECT MAX(id) FROM motion_samples WHERE label = ?)", label);
}

// Mẫu lưu bằng bộ mã hoá cũ (trước khi cập nhật app) được mã hoá lại một lần từ đặc trưng gốc.
export async function motionEmbeddings(encoder: BodyEncoder): Promise<{ label: string; embedding: number[] }[]> {
  const stale = await db.getAllAsync<{ id: number; features: string }>(
    "SELECT id, features FROM motion_samples WHERE encoder != ?",
    encoder.id,
  );
  for (const r of stale) {
    const embedding = toJson(encoder.embed(JSON.parse(r.features)), 6);
    await db.runAsync("UPDATE motion_samples SET embedding = ?, encoder = ? WHERE id = ?", embedding, encoder.id, r.id);
  }
  const rows = await db.getAllAsync<{ label: string; embedding: string }>("SELECT label, embedding FROM motion_samples");
  return rows.map((r) => ({ label: r.label, embedding: JSON.parse(r.embedding) }));
}

// ---------- Model cá nhân ----------
export type SavedModel = { id: number; name: string; accuracy: number | null; createdAt: number; labels: string[] };

export async function listModels(): Promise<SavedModel[]> {
  const rows = await db.getAllAsync<{ id: number; name: string; json: string; accuracy: number | null; created_at: number }>(
    "SELECT * FROM models ORDER BY created_at DESC",
  );
  return rows.map((r) => ({
    id: r.id,
    name: r.name,
    accuracy: r.accuracy,
    createdAt: r.created_at,
    labels: (JSON.parse(r.json) as ModelJson).labels,
  }));
}

export async function getModel(id: number): Promise<ModelJson | null> {
  const row = await db.getFirstAsync<{ json: string }>("SELECT json FROM models WHERE id = ?", id);
  return row ? (JSON.parse(row.json) as ModelJson) : null;
}

export async function saveModel(name: string, model: ModelJson, accuracy: number | null): Promise<number> {
  const res = await db.runAsync(
    "INSERT INTO models (name, json, accuracy, created_at) VALUES (?, ?, ?, ?)",
    name,
    JSON.stringify(model),
    accuracy,
    Date.now(),
  );
  return res.lastInsertRowId;
}

export async function deleteModel(id: number) {
  await db.runAsync("DELETE FROM models WHERE id = ?", id);
}

// ---------- Trò chuyện ----------
export type Message = { id: number; role: "me" | "partner"; text: string; draft: string | null; createdAt: number };

export async function listMessages(limit = 200): Promise<Message[]> {
  const rows = await db.getAllAsync<{ id: number; role: "me" | "partner"; text: string; draft: string | null; created_at: number }>(
    "SELECT * FROM (SELECT * FROM messages ORDER BY id DESC LIMIT ?) ORDER BY id",
    limit,
  );
  return rows.map((r) => ({ id: r.id, role: r.role, text: r.text, draft: r.draft, createdAt: r.created_at }));
}

export async function addMessage(role: "me" | "partner", text: string, draft: string | null): Promise<Message> {
  const createdAt = Date.now();
  const res = await db.runAsync(
    "INSERT INTO messages (role, text, draft, created_at) VALUES (?, ?, ?, ?)",
    role,
    text,
    draft,
    createdAt,
  );
  return { id: res.lastInsertRowId, role, text, draft, createdAt };
}

export async function clearMessages() {
  await db.runAsync("DELETE FROM messages");
}

// ---------- Trí nhớ ----------
type MemoryRow = {
  id: number;
  text: string;
  category: string;
  event_date: string | null;
  tags: string;
  consent: "ask" | "never";
  created_at: number;
};

const toMemory = (r: MemoryRow): Memory => ({
  id: r.id,
  text: r.text,
  category: r.category,
  eventDate: r.event_date,
  tags: JSON.parse(r.tags),
  consent: r.consent,
  createdAt: r.created_at,
});

export async function listMemories(): Promise<Memory[]> {
  const rows = await db.getAllAsync<MemoryRow>("SELECT * FROM memories ORDER BY COALESCE(event_date, '') DESC, created_at DESC");
  return rows.map(toMemory);
}

export async function addMemories(items: ExtractedMemory[], sourceMessageId: number): Promise<Memory[]> {
  const out: Memory[] = [];
  const createdAt = Date.now();
  for (const m of items) {
    const res = await db.runAsync(
      "INSERT INTO memories (text, category, event_date, tags, source_message_id, created_at) VALUES (?, ?, ?, ?, ?, ?)",
      m.text,
      m.category,
      m.eventDate,
      JSON.stringify(m.tags),
      sourceMessageId,
      createdAt,
    );
    out.push({ id: res.lastInsertRowId, ...m, consent: "ask", createdAt });
  }
  return out;
}

export async function updateMemory(id: number, patch: { text?: string; consent?: "ask" | "never" }) {
  if (patch.text !== undefined) await db.runAsync("UPDATE memories SET text = ? WHERE id = ?", patch.text, id);
  if (patch.consent !== undefined) await db.runAsync("UPDATE memories SET consent = ? WHERE id = ?", patch.consent, id);
}

export async function deleteMemory(id: number) {
  await db.runAsync("DELETE FROM memories WHERE id = ?", id);
}

export async function clearMemories() {
  await db.runAsync("DELETE FROM memories");
}

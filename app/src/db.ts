// Toàn bộ dữ liệu nằm trên máy (IndexedDB): mẫu huấn luyện, model cá nhân, lịch sử trò chuyện, trí nhớ, âm thanh đã tải.
import { Dexie, type Table } from "dexie";
import type { ExtractedMemory } from "./ai/openai";
import type { ModelJson } from "./lib/classifier";
import type { Memory } from "./memory/retrieve";

export type Sign = { label: string; display: string; createdAt: number };
export type Sample = { id: number; label: string; features: number[]; createdAt: number };
type ModelRow = { id: number; name: string; json: ModelJson; accuracy: number | null; createdAt: number };
export type SavedModel = Omit<ModelRow, "json"> & { labels: string[] };
export type Message = { id: number; role: "me" | "partner"; text: string; draft: string | null; createdAt: number; from?: string }; // from: tên máy gửi, khi nói qua phòng

const db = new Dexie("handspeak") as Dexie & {
  signs: Table<Sign, string>;
  samples: Table<Sample, number, Omit<Sample, "id">>;
  models: Table<ModelRow, number, Omit<ModelRow, "id">>;
  messages: Table<Message, number, Omit<Message, "id">>;
  memories: Table<Memory, number, Omit<Memory, "id">>;
  audio: Table<{ key: string; data: Blob }, string>;
};
db.version(1).stores({ signs: "label, createdAt", samples: "++id, label", models: "++id, createdAt", messages: "++id", memories: "++id", audio: "key" });

// Xin hệ thống đừng tự xoá dữ liệu khi máy sắp đầy.
export const keepData = () => navigator.storage?.persist?.().catch(() => false);

// ---------- Cài đặt (key-value) ----------
export const kvGet = (key: string): string | null => localStorage.getItem(`hs.${key}`);
export function kvSet(key: string, value: string | null) {
  if (value === null) localStorage.removeItem(`hs.${key}`);
  else localStorage.setItem(`hs.${key}`, value);
}

// ---------- Ký hiệu & mẫu ----------
export const listSigns = (): Promise<Sign[]> => db.signs.orderBy("createdAt").toArray();

export async function addSign(label: string, display: string) {
  await db.signs.add({ label, display, createdAt: Date.now() });
}

export async function deleteSign(label: string) {
  await db.transaction("rw", db.signs, db.samples, async () => {
    await db.samples.where("label").equals(label).delete();
    await db.signs.delete(label);
  });
}

export async function sampleCounts(): Promise<Record<string, number>> {
  const counts: Record<string, number> = {};
  await db.samples.orderBy("label").eachKey((label) => {
    counts[label as string] = (counts[label as string] ?? 0) + 1;
  });
  return counts;
}

export async function addSamples(label: string, features: number[][]) {
  const createdAt = Date.now();
  await db.samples.bulkAdd(features.map((f) => ({ label, features: f, createdAt })));
}

export async function deleteSamples(label: string) {
  await db.samples.where("label").equals(label).delete();
}

export async function allSamples(): Promise<{ label: string; features: number[] }[]> {
  return (await db.samples.toArray()).map(({ label, features }) => ({ label, features }));
}

// ---------- Model cá nhân ----------
export async function listModels(): Promise<SavedModel[]> {
  return (await db.models.orderBy("createdAt").reverse().toArray()).map(({ json, ...m }) => ({ ...m, labels: json.labels }));
}

export const getModel = async (id: number): Promise<ModelJson | null> => (await db.models.get(id))?.json ?? null;

export const saveModel = (name: string, json: ModelJson, accuracy: number | null): Promise<number> =>
  db.models.add({ name, json, accuracy, createdAt: Date.now() });

export async function deleteModel(id: number) {
  await db.models.delete(id);
}

// ---------- Trò chuyện ----------
export async function listMessages(limit = 200): Promise<Message[]> {
  return (await db.messages.orderBy("id").reverse().limit(limit).toArray()).reverse();
}

export async function addMessage(role: "me" | "partner", text: string, draft: string | null, from?: string): Promise<Message> {
  const message = { role, text, draft, createdAt: Date.now(), ...(from && { from }) };
  return { ...message, id: await db.messages.add(message) };
}

export async function clearMessages() {
  await db.messages.clear();
}

// ---------- Trí nhớ ----------
export async function listMemories(): Promise<Memory[]> {
  const rows = await db.memories.toArray();
  return rows.sort((a, b) => (b.eventDate ?? "").localeCompare(a.eventDate ?? "") || b.createdAt - a.createdAt);
}

export async function addMemories(items: ExtractedMemory[]): Promise<Memory[]> {
  const rows = items.map((m) => ({ ...m, consent: "ask" as const, createdAt: Date.now() }));
  const ids = await db.memories.bulkAdd(rows, { allKeys: true });
  return rows.map((row, i) => ({ ...row, id: ids[i] }));
}

export async function updateMemory(id: number, patch: { text?: string; consent?: "ask" | "never" }) {
  await db.memories.update(id, patch);
}

export async function deleteMemory(id: number) {
  await db.memories.delete(id);
}

export async function clearMemories() {
  await db.memories.clear();
}

// ---------- Âm thanh đã tải ----------
export const getAudio = async (key: string): Promise<Blob | null> => (await db.audio.get(key))?.data ?? null;
export async function putAudio(key: string, data: Blob) {
  await db.audio.put({ key, data });
}
export const clearAudio = () => db.audio.clear();

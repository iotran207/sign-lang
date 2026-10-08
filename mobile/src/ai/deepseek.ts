// Gọi thẳng DeepSeek API từ điện thoại (không qua server riêng). API key do người dùng nhập,
// chỉ lưu trên máy. Chỉ gửi chữ — không bao giờ gửi hình ảnh camera.
import type { Memory } from "../memory/retrieve";

export const DEEPSEEK_URL = "https://api.deepseek.com/chat/completions";
export const DEFAULT_MODEL = "deepseek-flash";
const TIMEOUT_MS = 20_000;

type ChatMessage = { role: "system" | "user" | "assistant"; content: string };
type FetchLike = (url: string, init: { method: string; headers: Record<string, string>; body: string; signal?: AbortSignal }) => Promise<{
  ok: boolean;
  status: number;
  json(): Promise<any>;
  text(): Promise<string>;
}>;

export type DeepSeekConfig = { apiKey: string; model?: string; fetchFn?: FetchLike };

export class DeepSeekError extends Error {
  constructor(
    message: string,
    public status?: number,
  ) {
    super(message);
  }
}

// Gửi yêu cầu và trả về object JSON do model sinh ra.
export async function chatJSON<T>(config: DeepSeekConfig, messages: ChatMessage[], maxTokens = 400): Promise<T> {
  if (!config.apiKey) throw new DeepSeekError("missingKey");
  const fetchFn: FetchLike = config.fetchFn ?? ((url, init) => fetch(url, init));
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), TIMEOUT_MS);
  try {
    const res = await fetchFn(DEEPSEEK_URL, {
      method: "POST",
      headers: { "Content-Type": "application/json", Authorization: `Bearer ${config.apiKey}` },
      body: JSON.stringify({
        model: config.model || DEFAULT_MODEL,
        messages,
        response_format: { type: "json_object" },
        thinking: { type: "disabled" }, // tắt chế độ suy nghĩ để trả lời nhanh
        temperature: 0.3,
        max_tokens: maxTokens,
        stream: false,
      }),
      signal: controller.signal,
    });
    if (!res.ok) {
      const detail = await res.text().catch(() => "");
      throw new DeepSeekError(res.status === 401 ? "badKey" : `HTTP ${res.status} ${detail.slice(0, 200)}`, res.status);
    }
    const data = await res.json();
    const content: string | undefined = data?.choices?.[0]?.message?.content;
    if (!content?.trim()) throw new DeepSeekError("emptyResponse");
    return parseJSON<T>(content);
  } catch (err: any) {
    if (err?.name === "AbortError") throw new DeepSeekError("timeout");
    throw err;
  } finally {
    clearTimeout(timer);
  }
}

// Model đôi khi bọc JSON trong ```json … ``` — bóc ra trước khi parse.
export function parseJSON<T>(content: string): T {
  const fenced = content.match(/```(?:json)?\s*([\s\S]*?)```/);
  const raw = (fenced ? fenced[1] : content).trim();
  const start = raw.indexOf("{");
  const end = raw.lastIndexOf("}");
  if (start < 0 || end < start) throw new DeepSeekError("badJson");
  return JSON.parse(raw.slice(start, end + 1)) as T;
}

export function formatDate(d: Date): string {
  const p = (n: number) => String(n).padStart(2, "0");
  return `${d.getFullYear()}-${p(d.getMonth() + 1)}-${p(d.getDate())}`;
}

// ---------- Làm mượt câu ----------

export type ChatTurn = { role: "me" | "partner"; text: string; createdAt: number };

export type SmoothInput = {
  draft: string; // câu đánh vần thô, vd "DAU XUONG"
  recent: ChatTurn[]; // vài tin nhắn gần nhất (cũ → mới)
  memories: Memory[]; // ghi chú gửi kèm (không gồm mục người dùng đã chặn)
  language: string; // tên ngôn ngữ đầu ra, vd "Tiếng Việt"
  now?: Date;
};

export type SmoothResult = { sentence: string; usedMemoryIds: number[] };

export function buildSmoothMessages(input: SmoothInput): ChatMessage[] {
  const now = input.now ?? new Date();
  const system = [
    "Bạn là trợ thủ giao tiếp cho người khiếm thính/khiếm thanh dùng ngôn ngữ ký hiệu.",
    "Người dùng chỉ đánh vần VÀI TỪ KHOÁ bằng ký hiệu tay: thường không dấu, thiếu ngữ pháp, có thể sai một hai chữ cái",
    "do camera nhận nhầm (hay gặp: H↔K, U↔R↔V, M↔N, X↔Z, E↔S). Hãy đoán từ người dùng định nói.",
    "Nhiệm vụ: dựa vào từ khoá, hội thoại gần đây và ghi chú về người dùng, viết thành MỘT câu nói tự nhiên, lịch sự,",
    "ngôi thứ nhất (\"tôi\"), ngắn gọn, đúng ý, để đọc to cho người đối diện.",
    "Quy tắc:",
    "- Không bịa thêm thông tin. Chỉ dùng: từ khoá, các câu trong hội thoại gần đây và GHI CHÚ VỀ NGƯỜI DÙNG.",
    "- Chỉ dùng một ghi chú khi nó thật sự liên quan tới từ khoá và giúp người đối diện hiểu rõ hơn (vd bác sĩ cần biết bệnh sử);",
    "  khi dùng thì lồng ghép ngắn gọn, nói rõ thời gian tương đối (vd \"2 ngày trước\"). Ghi chú không liên quan thì bỏ qua.",
    `- Trả lời bằng ${input.language}.`,
    'Chỉ trả về JSON dạng: {"sentence": "...", "used_memory_ids": [số id đã dùng]}',
  ].join("\n");

  const lines = [`Hôm nay: ${formatDate(now)}`];
  if (input.recent.length) {
    lines.push("Hội thoại gần đây (cũ → mới):");
    for (const t of input.recent) lines.push(`- ${t.role === "me" ? "Người dùng" : "Người đối diện"}: ${t.text}`);
  }
  if (input.memories.length) {
    lines.push("Ghi chú về người dùng (chỉ dùng nếu liên quan):");
    for (const m of input.memories) lines.push(`- [id ${m.id}]${m.eventDate ? ` (${m.eventDate})` : ""} ${m.text}`);
  }
  lines.push(`Từ khoá đánh vần: "${input.draft.trim()}"`);
  return [
    { role: "system", content: system },
    { role: "user", content: lines.join("\n") },
  ];
}

export async function smoothSentence(config: DeepSeekConfig, input: SmoothInput): Promise<SmoothResult> {
  const out = await chatJSON<{ sentence?: unknown; used_memory_ids?: unknown }>(config, buildSmoothMessages(input), 300);
  const sentence = typeof out.sentence === "string" ? out.sentence.trim() : "";
  if (!sentence) throw new DeepSeekError("emptyResponse");
  const allowed = new Set(input.memories.map((m) => m.id));
  const used = Array.isArray(out.used_memory_ids) ? out.used_memory_ids.map(Number).filter((id) => allowed.has(id)) : [];
  return { sentence, usedMemoryIds: used };
}

// ---------- Trích xuất trí nhớ ----------

export type ExtractedMemory = { text: string; category: string; eventDate: string | null; tags: string[] };

const CATEGORIES = ["health", "event", "person", "preference", "other"];

export function buildExtractMessages(text: string, role: "me" | "partner", now = new Date()): ChatMessage[] {
  const system = [
    "Bạn trích xuất các sự thật/sự kiện ĐÁNG NHỚ LÂU về người dùng từ một tin nhắn, để sau này giúp họ giao tiếp.",
    "Chỉ lấy thông tin cụ thể, có ích về sau: sức khoẻ, tai nạn, bệnh, thuốc, dị ứng, sự kiện quan trọng, người thân, sở thích, nơi ở/làm việc.",
    "Bỏ qua câu chào hỏi, câu hỏi chung chung, cảm xúc thoáng qua. Không có gì đáng nhớ thì trả về danh sách rỗng.",
    "Với mỗi mục:",
    '- "text": câu ngắn ngôi thứ ba về người dùng, tiếng Việt (vd "Bị tai nạn xe máy, đau chân trái").',
    `- "category": một trong ${CATEGORIES.join(", ")}.`,
    '- "event_date": ngày xảy ra dạng YYYY-MM-DD, tự quy đổi từ "hôm qua", "2 ngày trước"… theo ngày hôm nay; không rõ thì null.',
    '- "tags": 5–12 từ khoá tiếng Việt, gồm cả từ liên quan mà sau này người dùng có thể nhắc tới (vd tai nạn → "tai nạn", "chấn thương", "xương", "đau", "gãy", "bác sĩ", "bệnh viện").',
    'Chỉ trả về JSON dạng: {"memories": [{"text": "...", "category": "...", "event_date": null, "tags": ["..."]}]}',
  ].join("\n");
  const who = role === "me" ? "Người dùng nói" : "Người đối diện nói với người dùng";
  return [
    { role: "system", content: system },
    { role: "user", content: `Hôm nay: ${formatDate(now)}\n${who}: "${text.trim()}"` },
  ];
}

export async function extractMemories(
  config: DeepSeekConfig,
  text: string,
  role: "me" | "partner",
  now = new Date(),
): Promise<ExtractedMemory[]> {
  const out = await chatJSON<{ memories?: unknown }>(config, buildExtractMessages(text, role, now), 500);
  if (!Array.isArray(out.memories)) return [];
  return out.memories
    .filter((m: any) => m && typeof m.text === "string" && m.text.trim())
    .map((m: any) => ({
      text: m.text.trim(),
      category: CATEGORIES.includes(m.category) ? m.category : "other",
      eventDate: typeof m.event_date === "string" && /^\d{4}-\d{2}-\d{2}$/.test(m.event_date) ? m.event_date : null,
      tags: Array.isArray(m.tags) ? m.tags.filter((t: unknown) => typeof t === "string" && t.trim()).map((t: string) => t.trim()).slice(0, 15) : [],
    }));
}

// Gọi thẳng OpenAI API từ máy người dùng (không qua server riêng). API key do người dùng nhập, chỉ lưu trên máy.
// Chỉ gửi chữ — không bao giờ gửi hình ảnh camera.
import type { Memory } from "../memory/retrieve";

export const OPENAI_URL = "https://api.openai.com/v1/responses";
// Đo 24 bộ từ khoá không dấu ngày 31/12/2026: Sol bản ultrafast viết xong trong 0,85 giây và đúng ý cả 24; gpt-6-luna nhanh
// tương đương nhưng sai nghĩa ("MAT VI" → "Mát vị"). Ultrafast chỉ chạy ở /v1/responses, không chạy ở /v1/chat/completions.
export const DEFAULT_MODEL = "gpt-6.2-sol";
const TIMEOUT_MS = 20_000;
// Bản đầu chưa xong sau 2,5 giây (hiếm), hoặc bị từ chối, thì gửi thêm một bản "fast"; lấy bản về trước, huỷ bản kia.
export const HEDGE_DELAYS_MS = [2_500];

type ChatMessage = { role: "system" | "user" | "assistant"; content: string };
type FetchLike = (url: string, init: { method: string; headers: Record<string, string>; body: string; signal?: AbortSignal }) => Promise<{
  ok: boolean;
  status: number;
  json(): Promise<any>;
  text(): Promise<string>;
}>;

// background: việc chạy nền, không ai chờ → dùng giá thường, không gửi dự phòng.
export type AIConfig = { apiKey: string; background?: boolean; model?: string; fetchFn?: FetchLike; hedgeDelaysMs?: number[]; timeoutMs?: number };

export class AIError extends Error {
  constructor(
    message: string,
    public status?: number,
  ) {
    super(message);
  }
}

// Lỗi do phía mình (key sai, request sai) — gửi lại cũng vô ích nên báo ngay. 429/5xx/lỗi mạng thì còn thử bản khác.
// Riêng tài khoản không được dùng ultrafast (lỗi nhắc tới service_tier) thì thử lại bằng bản "fast".
function isFatal(err: unknown) {
  return !(err instanceof AIError && err.message.includes("service_tier")) && err instanceof AIError && err.status !== undefined && err.status < 500 && err.status !== 429;
}

// Gửi yêu cầu (kèm các bản dự phòng) và trả về object JSON do model sinh ra.
export async function chatJSON<T>(config: AIConfig, messages: ChatMessage[], maxTokens = 800): Promise<T> {
  if (!config.apiKey) throw new AIError("missingKey");
  const fetchFn: FetchLike = config.fetchFn ?? ((url, init) => fetch(url, init));
  const hedges = config.background ? [] : (config.hedgeDelaysMs ?? HEDGE_DELAYS_MS);
  const request = (tier: string) => ({
    method: "POST",
    headers: { "Content-Type": "application/json", Authorization: `Bearer ${config.apiKey}` },
    body: JSON.stringify({
      model: config.model || DEFAULT_MODEL,
      input: messages,
      text: { format: { type: "json_object" } },
      reasoning: { effort: "low" }, // mức thấp nhất model này nhận
      max_output_tokens: maxTokens, // tính cả phần suy nghĩ, nên để dư
      service_tier: tier,
      store: false, // không lưu hội thoại trên máy chủ OpenAI
    }),
  });

  const attempt = async (signal: AbortSignal, tier: string): Promise<T> => {
    const res = await fetchFn(OPENAI_URL, { ...request(tier), signal });
    if (!res.ok) {
      const detail = await res.text().catch(() => "");
      throw new AIError(res.status === 401 ? "badKey" : `HTTP ${res.status} ${detail.slice(0, 200)}`, res.status);
    }
    const data = await res.json();
    const message = data?.output?.find((o: any) => o.type === "message");
    const content: string | undefined = message?.content?.find((c: any) => c.type === "output_text")?.text;
    if (!content?.trim()) throw new AIError("emptyResponse");
    return parseJSON<T>(content);
  };

  return new Promise<T>((resolve, reject) => {
    const controllers: AbortController[] = [];
    const timers: ReturnType<typeof setTimeout>[] = [];
    let pending = 0;
    let launched = 0;
    let done = false;
    let lastError: unknown;

    const finish = (fn: () => void) => {
      if (done) return;
      done = true;
      timers.forEach(clearTimeout);
      controllers.forEach((c) => c.abort());
      fn();
    };

    const launch = () => {
      if (done || launched > hedges.length) return;
      launched++;
      pending++;
      const controller = new AbortController();
      controllers.push(controller);
      attempt(controller.signal, config.background ? "default" : launched === 1 ? "ultrafast" : "fast").then(
        (value) => finish(() => resolve(value)),
        (err) => {
          pending--;
          if (done) return;
          lastError = err;
          if (isFatal(err)) return finish(() => reject(err));
          // Bản này hỏng sớm → gửi ngay bản dự phòng kế tiếp thay vì đợi tới mốc.
          if (launched <= hedges.length) launch();
          else if (pending === 0) finish(() => reject(lastError));
        },
      );
    };

    launch();
    hedges.forEach((ms) => timers.push(setTimeout(launch, ms)));
    // Có nơi báo huỷ fetch bằng lỗi riêng (không phải AbortError), nên tự đánh dấu hết giờ ở đây.
    timers.push(setTimeout(() => finish(() => reject(new AIError("timeout"))), config.timeoutMs ?? TIMEOUT_MS));
  });
}

// Model đôi khi bọc JSON trong ```json … ``` — bóc ra trước khi parse.
export function parseJSON<T>(content: string): T {
  const fenced = content.match(/```(?:json)?\s*([\s\S]*?)```/);
  const raw = (fenced ? fenced[1] : content).trim();
  const start = raw.indexOf("{");
  const end = raw.lastIndexOf("}");
  if (start < 0 || end < start) throw new AIError("badJson");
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
  context?: string; // ngữ cảnh người dùng tự nhập, vd "bệnh viện, khám bệnh"
  guesses?: string[][]; // mỗi phần tử là một từ camera nhận chưa chắc: các khả năng, giống nhất đứng đầu
  interpreter?: boolean; // linh vật nói hộ ở ngôi thứ ba ("Bạn này muốn…")
  now?: Date;
};

export type SmoothResult = { sentence: string; usedMemoryIds: number[] };

export function buildSmoothMessages(input: SmoothInput): ChatMessage[] {
  const now = input.now ?? new Date();
  const system = [
    "Bạn là trợ thủ giao tiếp cho người khiếm thính/khiếm thanh dùng ngôn ngữ ký hiệu.",
    "Người dùng đánh vần VÀI TỪ KHOÁ bằng ký hiệu tay: không dấu, thiếu ngữ pháp, có thể là tiếng Việt, tiếng Anh",
    "hoặc từ viết tắt (vd CEO = giám đốc, WC = nhà vệ sinh, OK), đôi khi sai một chữ cái do camera nhận nhầm",
    "(hay gặp: H↔K, U↔R↔V, M↔N, X↔Z, E↔S).",
    "Nhiệm vụ: biến TỪ KHOÁ thành câu nói để đọc to cho người đối diện. Làm theo 2 bước:",
    "Bước 1 — needs_memory: tự hỏi \"người đối diện có CẦN biết chuyện cũ trong ghi chú để hiểu/giúp người dùng không?\"",
    "  true khi từ khoá nói về chính chuyện trong ghi chú, hoặc là triệu chứng/chấn thương/khám bệnh/lấy thuốc mà ghi chú",
    "  là bệnh sử, tai nạn, dị ứng có thể liên quan (vd đau đầu, chóng mặt sau tai nạn — bác sĩ cần biết).",
    "  false với chào hỏi, giới thiệu, cảm ơn, xin lỗi, ăn uống, đi lại, hỏi đường, nhu cầu thường ngày, hoặc ghi chú không",
    "  dính dáng. Không chắc → false. Ngữ cảnh là khám bệnh/bệnh viện/nhà thuốc thì ghi chú sức khoẻ thường cần.",
    "Bước 2 — sentence:",
    "  - Viết lại đúng ý từ khoá, tối giản: thêm dấu, sửa chữ nhận nhầm, dịch tiếng Anh/viết tắt, ghép thành câu ngắn",
    "    ngôi \"tôi\". Từ khoá đã là cụm hoàn chỉnh thì giữ nguyên, KHÔNG thêm thắt (XIN CHAO → \"Xin chào.\",",
    "    CAM ON → \"Cảm ơn.\", CEO WELCOME → \"Xin chào giám đốc.\", DI CHO → \"Tôi muốn đi chợ.\"). Không bịa thêm ý.",
    "  - needs_memory = true: thêm ngắn gọn chuyện trong ghi chú, kèm thời gian tương đối tính từ hôm nay",
    "    (vd \"Tôi bị chóng mặt, 2 ngày trước tôi bị tai nạn xe.\"). needs_memory = false: tuyệt đối không nhắc ghi chú.",
    "  - Hội thoại gần đây chỉ để hiểu ngữ cảnh (vd trả lời câu hỏi của người đối diện); không lặp lại ý cũ.",
    "  - Từ đọc được cả tiếng Việt lẫn tiếng Anh → ưu tiên tiếng Việt (MET → \"mệt\", không phải \"meet\"); chỉ đọc tiếng Anh",
    "    khi tiếng Việt vô nghĩa hoặc cả cụm rõ là tiếng Anh (CEO WELCOME).",
    "  - NGỮ CẢNH người dùng nhập (nếu có) cho biết họ đang ở đâu/nói với ai: dùng để hiểu từ khoá mơ hồ (DAU ở bệnh",
    "    viện → \"đau\", khi hỏi đường → \"đâu\"; CHO ở quán ăn → \"cho tôi\", ở chợ → \"chợ\") và chọn cách xưng hô, mức lịch sự",
    "    hợp hoàn cảnh (nói với sếp, bác sĩ, thầy cô → lễ phép; ở nhà → thân mật). Không tự nhắc lại ngữ cảnh trong câu.",
    ...(input.interpreter
      ? [
          "  - CHẾ ĐỘ PHIÊN DỊCH (thay cho ngôi \"tôi\" ở trên): bạn là linh vật dễ thương đứng cạnh, nói hộ người dùng với người đối diện.",
          "    Gọi người dùng là \"bạn này\" (ngôn ngữ khác thì dùng cách nói tương đương, không đoán giới tính), giọng gần gũi, lễ phép,",
          "    một câu ngắn (CA PHE SUA DA → \"Dạ, bạn này muốn order cà phê sữa đá ạ.\", BAO NHIEU → \"Dạ, bạn này hỏi hết bao nhiêu tiền ạ?\",",
          "    CAM ON → \"Dạ, bạn này cảm ơn ạ!\"). Vẫn không bịa thêm món, số lượng hay ý mới.",
        ]
      : []),
    ...(input.guesses?.some((g) => g.length > 1)
      ? [
          "  - Từ khoá do camera nhận từ ký hiệu. Mỗi chỗ [a | b | c] là MỘT từ chưa chắc, khả năng cao đứng trước: chọn từ làm cả câu",
          "    hợp nghĩa và hợp ngữ cảnh nhất, bỏ các từ kia. Không từ nào hợp thì dùng từ đứng đầu.",
        ]
      : []),
    `  - Trả lời bằng ${input.language}.`,
    'Chỉ trả về JSON theo đúng thứ tự: {"needs_memory": true/false, "used_memory_ids": [id đã dùng], "sentence": "..."}',
  ].join("\n");

  const lines = [`Hôm nay: ${formatDate(now)}`];
  if (input.context?.trim()) lines.push(`Ngữ cảnh hiện tại (người dùng tự nhập): ${input.context.trim()}`);
  if (input.recent.length) {
    lines.push("Hội thoại vài phút gần đây (cũ → mới), chỉ để hiểu ngữ cảnh:");
    for (const t of input.recent) lines.push(`- ${t.role === "me" ? "Người dùng" : "Người đối diện"}: ${t.text}`);
  }
  if (input.memories.length) {
    lines.push("Ghi chú về người dùng (chỉ dùng khi needs_memory = true):");
    for (const m of input.memories) {
      const when = m.eventDate ? `xảy ra ${m.eventDate}` : `ghi lại ${formatDate(new Date(m.createdAt))}`;
      lines.push(`- [id ${m.id}] (${when}) ${m.text}`);
    }
  }
  const words = input.guesses?.map((g) => (g.length > 1 ? `[${g.join(" | ")}]` : g[0])).join(" ") ?? input.draft.trim();
  lines.push(`Từ khoá đánh vần: "${words}"`);
  return [
    { role: "system", content: system },
    { role: "user", content: lines.join("\n") },
  ];
}

export async function smoothSentence(config: AIConfig, input: SmoothInput): Promise<SmoothResult> {
  const out = await chatJSON<{ needs_memory?: unknown; sentence?: unknown; used_memory_ids?: unknown }>(config, buildSmoothMessages(input));
  const sentence = typeof out.sentence === "string" ? out.sentence.trim() : "";
  if (!sentence) throw new AIError("emptyResponse");
  const allowed = new Set(input.memories.map((m) => m.id));
  // AI đã tự kết luận không cần ghi chú thì không gắn nhãn "đã dùng ghi chú" dù nó lỡ liệt kê id.
  const used =
    out.needs_memory !== false && Array.isArray(out.used_memory_ids) ? out.used_memory_ids.map(Number).filter((id) => allowed.has(id)) : [];
  return { sentence, usedMemoryIds: used };
}

// ---------- Trích xuất trí nhớ ----------

export type ExtractedMemory = { text: string; category: string; eventDate: string | null; tags: string[] };

const CATEGORIES = ["health", "event", "person", "preference", "other"];

export function buildExtractMessages(text: string, role: "me" | "partner", now = new Date()): ChatMessage[] {
  const system = [
    "Bạn trích xuất các sự thật/sự kiện ĐÁNG NHỚ LÂU về người dùng từ một tin nhắn, để sau này giúp họ giao tiếp.",
    "Chỉ lấy thông tin cụ thể, có ích về sau: sức khoẻ, tai nạn, bệnh, thuốc, dị ứng, sự kiện quan trọng, người thân, sở thích, nơi ở/làm việc.",
    "Bỏ qua câu chào hỏi, câu hỏi chung chung, cảm xúc thoáng qua, và nhu cầu/ý định tức thời (vd \"tôi cần gặp bác sĩ\",",
    "\"tôi muốn uống nước\", \"cho tôi đi vệ sinh\") — chúng không còn đúng sau vài phút. Không có gì đáng nhớ thì trả về danh sách rỗng.",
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
  config: AIConfig,
  text: string,
  role: "me" | "partner",
  now = new Date(),
): Promise<ExtractedMemory[]> {
  const out = await chatJSON<{ memories?: unknown }>(config, buildExtractMessages(text, role, now), 1_500);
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

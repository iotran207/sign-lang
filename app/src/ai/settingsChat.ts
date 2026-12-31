// Đổi cài đặt bằng cách nhắn cho linh vật: AI hiểu câu nói, còn app tự kiểm tra và áp dụng.
// AI chỉ được đề nghị xoá dữ liệu; màn hình luôn hỏi lại người dùng trước khi xoá.
import { UI_LANGUAGES } from "../lib/i18n";
import { TARGET_LANGUAGES } from "../lib/translate";
import type { Settings } from "../state/settings";
import { chatJSON, type AIConfig } from "./openai";

export const MAX_CONTEXT = 120;
const HISTORY_FOR_AI = 6;

export type ChatBubble = { from: "me" | "mascot"; text: string };
export type SettingsAction = "clearHistory" | "clearMemories";
export type SettingsReply = { reply: string; changes: Partial<Settings>; action: SettingsAction | null };

const AI_LANGUAGES = TARGET_LANGUAGES.map((l) => l.code);

// Chỉ giữ khoá quen thuộc, đúng kiểu và thật sự khác giá trị hiện tại.
export function cleanChanges(raw: unknown, current: Settings): Partial<Settings> {
  if (!raw || typeof raw !== "object") return {};
  const r = raw as Record<string, unknown>;
  const out: Partial<Settings> = {};
  if (typeof r.uiLang === "string" && UI_LANGUAGES.includes(r.uiLang)) out.uiLang = r.uiLang;
  if (typeof r.aiLang === "string" && AI_LANGUAGES.includes(r.aiLang)) out.aiLang = r.aiLang;
  if (typeof r.context === "string") out.context = r.context.trim().replace(/\s+/g, " ").slice(0, MAX_CONTEXT);
  for (const key of ["autoMemory", "askMemory", "clapToComplete", "interpreter"] as const) {
    const v = r[key];
    if (typeof v === "boolean") out[key] = v;
  }
  for (const key of Object.keys(out) as (keyof Settings)[]) if (out[key] === current[key]) delete out[key];
  return out;
}

export function buildSettingsMessages(settings: Settings, history: ChatBubble[], text: string) {
  const system = [
    "Bạn là linh vật trợ lý của HandSpeak, app giúp người khiếm thính/khiếm thanh giao tiếp bằng ký hiệu tay.",
    "Nhiệm vụ: hiểu tin nhắn (có thể không dấu, sai chính tả) rồi đổi cài đặt, hoặc trả lời ngắn gọn về cách dùng app.",
    "Các cài đặt được phép đổi:",
    `- uiLang: ngôn ngữ giao diện, một trong ${UI_LANGUAGES.join(", ")}.`,
    `- aiLang: ngôn ngữ của câu AI viết và đọc to, một trong ${AI_LANGUAGES.join(", ")}.`,
    "- autoMemory (true/false): tự ghi nhớ thông tin quan trọng từ hội thoại.",
    "- askMemory (true/false): hỏi trước khi AI dùng ghi chú cũ.",
    "- clapToComplete (true/false): vỗ tay 2 lần để hoàn thiện câu.",
    "- interpreter (true/false): chế độ phiên dịch, linh vật tự nói hộ với người đối diện (vd lúc mua cà phê) mỗi khi hạ tay.",
    '- context: người dùng đang ở đâu, nói với ai (vd "bệnh viện, khám bệnh"); chuỗi rỗng = xoá ngữ cảnh.',
    "Cách dùng app: màn Trò chuyện để đánh vần từ khoá bằng tay, hạ tay để cách từ, bấm “Nói giúp mình” rồi “Đọc to”;",
    "nút bong bóng chat bên phải để người đối diện gõ hoặc đọc câu trả lời; bật “Tự nói hộ” để khỏi bấm; “Ghi chú AI nhớ” trong Cài đặt; nút Menu góc dưới bên trái có đổi camera, Facecam (dịch cả hai bên), Workspace (nối các máy ở gần), Tự nói hộ và Cài đặt.",
    'Muốn xoá lịch sử câu đã nói → action "clearHistory"; xoá toàn bộ ghi chú → "clearMemories". App sẽ tự hỏi xác nhận,',
    "nên đừng nói là đã xoá. Còn lại action là null.",
    "changes chỉ gồm mục người dùng yêu cầu đổi; không rõ ý thì để {} và hỏi lại. Việc ngoài khả năng thì nói thật là chưa làm được.",
    "reply: thân thiện, 1–2 câu, cùng ngôn ngữ với tin nhắn của người dùng, không dùng Markdown.",
    'Chỉ trả về JSON: {"changes": {...}, "action": null, "reply": "..."}',
  ].join("\n");
  return [
    { role: "system" as const, content: system },
    ...history.slice(-HISTORY_FOR_AI).map((b) => ({ role: b.from === "me" ? ("user" as const) : ("assistant" as const), content: b.text })),
    { role: "user" as const, content: `Cài đặt hiện tại: ${JSON.stringify(settings)}\nTin nhắn: ${text.trim()}` },
  ];
}

export async function askSettings(config: AIConfig, settings: Settings, history: ChatBubble[], text: string): Promise<SettingsReply> {
  const out = await chatJSON<{ reply?: unknown; changes?: unknown; action?: unknown }>(config, buildSettingsMessages(settings, history, text));
  return {
    reply: typeof out.reply === "string" ? out.reply.trim() : "",
    changes: cleanChanges(out.changes, settings),
    action: out.action === "clearHistory" || out.action === "clearMemories" ? out.action : null,
  };
}

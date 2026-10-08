// Tìm trí nhớ liên quan ngay trên máy (không gọi mạng) để hỏi người dùng có muốn dùng không.
// Câu đánh vần thường không dấu ("DAU XUONG") nên mọi so khớp đều làm trên chữ đã bỏ dấu.

export type Memory = {
  id: number;
  text: string;
  category: string;
  eventDate: string | null; // YYYY-MM-DD
  tags: string[];
  consent: "ask" | "never";
  createdAt: number;
};

export function foldVietnamese(s: string): string {
  return s
    .toLowerCase()
    .normalize("NFD")
    .replace(/[̀-ͯ]/g, "")
    .replace(/đ/g, "d")
    .replace(/[^a-z0-9\s]/g, " ")
    .replace(/\s+/g, " ")
    .trim();
}

const STOP_WORDS = new Set(
  "toi ban la va cua co khong the nay do thi mot nhung cac duoc da dang se roi voi cho o tai i a the hom nay qua nhe minh em anh chi".split(" "),
);

function words(s: string): string[] {
  return foldVietnamese(s)
    .split(" ")
    .filter((w) => w.length > 1 && !STOP_WORDS.has(w));
}

const DAY_MS = 86_400_000;
const HALF_LIFE_DAYS = 30;

export type ScoredMemory = { memory: Memory; score: number; matched: string[] };

// query: câu nháp + tình huống + vài tin nhắn gần nhất.
export function retrieveMemories(query: string, memories: Memory[], now = Date.now(), limit = 3): ScoredMemory[] {
  const folded = ` ${foldVietnamese(query)} `;
  const queryWords = new Set(words(query));
  if (!queryWords.size) return [];
  const scored: ScoredMemory[] = [];
  for (const memory of memories) {
    if (memory.consent === "never") continue;
    const matched = new Set<string>();
    let score = 0;
    for (const tag of memory.tags) {
      const ft = foldVietnamese(tag);
      if (!ft) continue;
      if (ft.includes(" ") ? folded.includes(` ${ft} `) : queryWords.has(ft)) {
        // Tag nhiều từ khớp nguyên cụm thì đáng tin hơn
        score += ft.includes(" ") ? 2 : 1;
        matched.add(ft);
      }
    }
    // Từ trong nội dung ghi chú: bỏ từ 2 chữ cái ("di", "bi", "xe"…) vì khớp nhầm quá nhiều; tag đã lo phần chính.
    for (const w of words(memory.text)) {
      if (w.length > 2 && queryWords.has(w) && !matched.has(w)) {
        score += 0.5;
        matched.add(w);
      }
    }
    if (!score) continue;
    const when = memory.eventDate ? Date.parse(memory.eventDate) : memory.createdAt;
    const ageDays = Math.max(0, (now - (Number.isFinite(when) ? when : memory.createdAt)) / DAY_MS);
    score *= 0.5 ** (ageDays / HALF_LIFE_DAYS);
    scored.push({ memory, score, matched: [...matched] });
  }
  return scored.sort((a, b) => b.score - a.score).slice(0, limit);
}

// Chọn ghi chú ứng viên gửi kèm cho AI: các mục khớp từ khoá trước, rồi bù bằng vài mục mới nhất để AI tự suy
// luận cả khi từ khoá không khớp tag nào (vd "chóng mặt" ↔ tai nạn hôm trước). AI tự quyết có cần dùng hay không
// (trường needs_memory), nên chỉ gửi ít mục. Bỏ các mục bị chặn.
export function pickMemories(query: string, memories: Memory[], now = Date.now(), limit = 4): Memory[] {
  const picked = retrieveMemories(query, memories, now, limit).map((s) => s.memory);
  const recent = memories.filter((m) => m.consent !== "never").sort((a, b) => b.createdAt - a.createdAt);
  for (const m of recent) {
    if (picked.length >= limit) break;
    if (!picked.some((p) => p.id === m.id)) picked.push(m);
  }
  return picked;
}

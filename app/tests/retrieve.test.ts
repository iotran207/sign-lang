import { expect, test } from "vitest";
import { type Memory, foldVietnamese, pickMemories, retrieveMemories } from "../src/memory/retrieve";

const DAY = 86_400_000;
const now = Date.parse("2026-10-07T10:00:00");
const mem = (id: number, text: string, tags: string[], daysAgo: number, consent: Memory["consent"] = "ask"): Memory => ({
  id,
  text,
  category: "health",
  eventDate: null,
  tags,
  consent,
  createdAt: now - daysAgo * DAY,
});

const memories = [
  mem(1, "Bị tai nạn xe máy", ["tai nạn", "chấn thương", "xương", "đau", "bác sĩ"], 2),
  { ...mem(2, "Thích ăn phở", ["phở", "ăn sáng", "món ăn"], 1), category: "preference" },
  mem(3, "Gãy tay năm ngoái", ["gãy", "xương", "tay"], 300),
  mem(4, "Dị ứng penicillin", ["dị ứng", "thuốc", "bác sĩ"], 5, "never"),
];

test("bỏ dấu tiếng Việt", () => {
  expect(foldVietnamese("Đau XƯƠNG, bác sĩ!")).toBe("dau xuong bac si");
});

test("câu đánh vần không dấu tìm được tai nạn, mới hơn xếp trước", () => {
  const out = retrieveMemories("DAU XUONG", memories, now);
  expect(out.map((s) => s.memory.id)).toEqual([1, 3]);
  expect(out[0].matched).toContain("xuong");
});

test("tag nhiều từ khớp nguyên cụm", () => {
  expect(retrieveMemories("hom nay toi muon an sang", memories, now)[0].memory.id).toBe(2);
});

test("bỏ qua mục người dùng đã cấm và câu không liên quan", () => {
  expect(retrieveMemories("bac si oi", memories, now).map((s) => s.memory.id)).not.toContain(4);
  expect(retrieveMemories("xin chao", memories, now)).toEqual([]);
});

test("pickMemories: mục khớp trước, bù vài mục mới nhất làm ứng viên, bỏ mục bị chặn", () => {
  expect(pickMemories("DAU XUONG", memories, now).map((m) => m.id)).toEqual([1, 3, 2]);
  // không khớp gì → vẫn gửi vài ghi chú mới nhất để AI tự quyết (needs_memory)
  expect(pickMemories("CHONG MAT", memories, now).map((m) => m.id)).toEqual([2, 1, 3]);
  expect(pickMemories("XIN CHAO", memories, now, 1).map((m) => m.id)).toEqual([2]);
});

import { foldVietnamese } from "../memory/retrieve";

// Bỏ dấu, viết hoa; giữ dấu cách để tách từ. "Đau chân" → ["D","A","U"," ","C","H","A","N"].
export function toLetters(text: string): string[] {
  return [...foldVietnamese(text).toUpperCase()];
}

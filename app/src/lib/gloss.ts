// Tách câu người ta gõ thành các đoạn linh vật ký được và các đoạn chưa có ký hiệu.
import { foldVietnamese } from "../memory/retrieve";

export type Piece = { text: string; sign?: string }; // không có sign: từ này phải đánh vần

// Cách nói khác của từ đã có ký hiệu. Chỉ thêm khi thật sự cùng nghĩa.
const SAME: Record<string, string> = {
  "xin chào": "chào",
  "cô": "cô giáo",
  "ốm": "ốm đau",
  "bị ốm": "ốm đau",
  "bệnh": "ốm đau",
  "mệt": "mệt mỏi",
  "vui": "vui mừng",
  "mừng": "vui mừng",
  "tức giận": "giận dữ",
  "giận": "giận dữ",
  "ba mẹ": "bố mẹ",
  "cha mẹ": "bố mẹ",
  "quyển sách": "sách",
  "cây bút": "bút",
  "ngủ": "giấc ngủ",
  "thức ăn": "đồ ăn",
  "nước uống": "đồ uống",
  "đắt": "đắt đỏ",
  "phục vụ bàn": "bồi bàn",
};
// Từ đệm và từ xưng hô: đánh vần ra chỉ thêm rối, câu đầy đủ đã hiện bằng chữ ở trên
const SKIP = new Set("em tôi mình tớ bạn ạ à ơi nhé nha nhỉ dạ vâng thì là mà rất quá lắm bị được đã đang sẽ của và với cho ở nào này kia đó thế vậy rồi hả hở".split(" "));

const words = (text: string) => text.normalize("NFC").toLowerCase().match(/[\p{L}\p{N}]+/gu) ?? [];

export function toPieces(text: string, known: Iterable<string>): Piece[] {
  const plain = foldVietnamese(text) === text.normalize("NFC"); // gõ không dấu thì so không dấu
  const key = (s: string) => (plain ? foldVietnamese(s) : s);
  const table = new Map<string, string>();
  const signs = new Set(known);
  for (const [say, sign] of Object.entries(SAME)) if (signs.has(sign)) table.set(key(say), sign);
  for (const sign of signs) table.set(key(words(sign).join(" ")), sign);
  const longest = Math.max(1, ...[...table.keys()].map((k) => k.split(" ").length));
  const skip = plain ? new Set([...SKIP].map(foldVietnamese)) : SKIP;

  const out: Piece[] = [];
  const list = words(text);
  for (let i = 0; i < list.length; ) {
    let n = Math.min(longest, list.length - i);
    while (n && !table.has(list.slice(i, i + n).join(" "))) n--;
    if (n) {
      const said = list.slice(i, i + n).join(" ");
      const sign = table.get(said);
      if (out[out.length - 1]?.sign !== sign) out.push({ text: said, sign }); // "Chào bạn! Bạn…" chỉ ký "bạn" một lần
    } else if (!skip.has(list[i])) {
      const last = out[out.length - 1];
      if (last && !last.sign) last.text += ` ${list[i]}`;
      else out.push({ text: list[i] });
    }
    i += n || 1;
  }
  return out;
}

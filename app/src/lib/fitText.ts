// Cỡ chữ lớn nhất để cả câu vừa khung, không bao giờ cắt bớt: người đối diện phải đọc được trọn câu.
const CHAR = 0.57; // bề rộng trung bình của một ký tự Plus Jakarta Sans đậm so với cỡ chữ
const MIN = 14;
export const LINE = 1.2;

export function fitText(text: string, width: number, height: number, max: number): number {
  for (let size = Math.floor(max); size > MIN; size--) {
    const perLine = Math.max(1, Math.floor(width / (size * CHAR)));
    const lines = text.split("\n").reduce((n, line) => n + countLines(line, perLine), 0);
    if (lines * size * LINE <= height) return size;
  }
  return MIN;
}

function countLines(line: string, perLine: number): number {
  let lines = 1;
  let used = 0;
  for (const word of line.split(" ")) {
    const need = used ? used + 1 + word.length : word.length;
    if (need <= perLine) used = need;
    else {
      lines += used ? Math.ceil(word.length / perLine) : Math.ceil(word.length / perLine) - 1;
      used = word.length % perLine || perLine;
    }
  }
  return lines;
}

// Chữ trên kính phải đọc được với mọi hình camera: thử hai trường hợp xấu nhất, camera đen kịt và trắng xoá.
import { expect, test, vi } from "vitest";
vi.mock("../src/scene/engine", () => ({ createScene: () => {} }));
import { TINTS } from "../src/ui/Scene";

const INK = [0x0b, 0x2a, 0x30].map((v) => v / 255);
const PALE = [0xed, 0xf8, 0xf9].map((v) => v / 255);
const lum = (c: number[]) => c.map((v) => (v <= 0.04045 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4)).reduce((s, v, i) => s + v * [0.2126, 0.7152, 0.0722][i], 0);
const contrast = (a: number[], b: number[]) => {
  const [hi, lo] = [lum(a), lum(b)].sort((x, y) => y - x);
  return (hi + 0.05) / (lo + 0.05);
};

test("chữ trên kính đạt tương phản 4,5:1", () => {
  for (const [scheme, tints] of Object.entries(TINTS)) {
    for (const [kind, [r, g, b, alpha]] of Object.entries(tints)) {
      const text = scheme === "light" || kind === "main" ? INK : PALE; // nút chính luôn chữ đậm trên nền san hô
      for (const camera of [0, 1]) {
        const back = [r, g, b].map((v) => v * alpha + camera * (1 - alpha));
        expect(contrast(text, back), `${scheme}.${kind}, camera ${camera ? "trắng" : "đen"}`).toBeGreaterThanOrEqual(4.5);
      }
    }
  }
});

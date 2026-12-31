import { expect, test } from "vitest";
import signs from "../src/assets/signs.json";
import { toPieces } from "../src/lib/gloss";
import { clipOf } from "../src/lib/signs";

const known = Object.keys(signs.signs);
const show = (text: string) => toPieces(text, known).map((p) => p.sign ?? `(${p.text})`);

test("tìm từ ký được, ưu tiên cụm dài, bỏ từ đệm", () => {
  expect(show("Dạ, em chào cô giáo ạ!")).toEqual(["chào", "cô giáo"]);
  expect(show("Em xin lỗi cô, em bị đau bụng")).toEqual(["xin lỗi", "cô giáo", "đau bụng"]);
  expect(show("Chào bạn! Bạn đi ăn uống nhé")).toEqual(["chào", "bạn", "đi", "ăn uống"]);
  expect(show("Bạn có mệt không?")).toEqual(["bạn", "(có)", "mệt mỏi", "(không)"]);
});

test("gõ không dấu vẫn nhận ra; có dấu thì không nhầm sang từ khác", () => {
  expect(show("xin loi dau bung")).toEqual(["xin lỗi", "đau bụng"]);
  expect(show("Bụt hiện lên")).toEqual(["(bụt hiện lên)"]);
});

test("mọi từ đều giải nén được, tay không văng ra ngoài khung", () => {
  expect(known.length).toBeGreaterThan(50);
  for (const word of known) {
    const { frames } = clipOf(signs, word)!;
    expect(frames.length, word).toBeGreaterThan(5);
    for (const arms of frames) for (const arm of arms) for (const p of arm) for (const v of p) expect(Math.abs(v), word).toBeLessThan(2.3);
  }
});

import { expect, test } from "vitest";
import { fitText } from "../src/lib/fitText";

test("câu ngắn giữ cỡ lớn nhất, câu dài nhỏ dần", () => {
  expect(fitText("Xin chào", 270, 200, 34)).toBe(34);
  const long = "Dạ, bạn này bị chóng mặt và đau đầu từ sáng, hai ngày trước bạn ấy có bị tai nạn xe nên muốn nhờ bác sĩ khám giúp ạ.";
  const size = fitText(long, 220, 120, 34);
  expect(size).toBeLessThan(20);
  expect(size).toBeGreaterThanOrEqual(14);
  expect(fitText(long, 270, 220, 34)).toBeGreaterThan(size);
});

test("tính cả dòng xuống hàng và từ dài hơn một dòng", () => {
  expect(fitText("a\nb\nc\nd", 270, 100, 34)).toBeLessThan(22);
  expect(fitText("W".repeat(60), 200, 120, 34)).toBeLessThan(34);
});

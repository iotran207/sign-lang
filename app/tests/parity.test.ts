// JS phải cho ra đúng kết quả như Python (training/features.py + model sklearn).
import { readFileSync } from "node:fs";
import { expect, test } from "vitest";
import { SignClassifier } from "../src/lib/classifier";
import { normalizeLandmarks } from "../src/lib/features";

const model = JSON.parse(readFileSync(new URL("../src/assets/model.json", import.meta.url), "utf8"));
const cases = JSON.parse(readFileSync(new URL("parity_fixture.json", import.meta.url), "utf8"));

test("đặc trưng và xác suất khớp Python", () => {
  const clf = new SignClassifier(model);
  let maxErr = 0;
  for (const c of cases) {
    const lms = c.points.map(([x, y, z]: number[]) => ({ x, y, z }));
    const feats = normalizeLandmarks(lms, c.aspect, c.is_left);
    c.features.forEach((v: number, i: number) => (maxErr = Math.max(maxErr, Math.abs(v - feats[i]))));
    const probs = clf.predictProba(feats);
    c.probs.forEach((v: number, i: number) => (maxErr = Math.max(maxErr, Math.abs(v - probs[i]))));
  }
  expect(maxErr).toBeLessThan(1e-5);
});

test("nhãn có chữ hiển thị riêng", () => {
  const clf = new SignClassifier({ ...model, display: { A: "xin chào" } });
  expect(clf.displayOf("A")).toBe("xin chào");
  expect(clf.displayOf("B")).toBe("B");
});

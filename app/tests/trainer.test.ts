import { readFileSync } from "node:fs";
import { expect, test } from "vitest";
import { SignClassifier } from "../src/lib/classifier";
import { augmentSample, mulberry32, trainModel } from "../src/lib/trainer";

const base = JSON.parse(readFileSync(new URL("../src/assets/base_samples.json", import.meta.url), "utf8"));

test("augment giữ cổ tay ở gốc và giá trị trong [-1, 1]", () => {
  const out = augmentSample(base.samples.A[0], mulberry32(1));
  expect(Array.from(out.slice(0, 3)).every((v) => Math.abs(v) < 1e-12)).toBe(true);
  expect(Math.max(...Array.from(out, Math.abs))).toBeCloseTo(1);
});

test("train trên mẫu gốc + ký hiệu riêng, model chạy được bằng SignClassifier", async () => {
  const samples: { label: string; features: number[] }[] = [];
  for (const label of ["A", "B", "L", "V", "Y"]) for (const f of base.samples[label]) samples.push({ label, features: f });
  // Ký hiệu riêng: bàn tay "A" xoay 90 độ
  const rand = mulberry32(3);
  for (const f of base.samples.A.slice(0, 40) as number[][]) {
    const rotated = f.map((_, i) => (i % 3 === 0 ? -f[i + 1] : i % 3 === 1 ? f[i - 1] : f[i]));
    samples.push({ label: "XIN_CHAO", features: Array.from(augmentSample(rotated, rand)) });
  }
  const epochs: number[] = [];
  const result = await trainModel(samples, { XIN_CHAO: "xin chào" }, { epochs: 40 }, { onEpoch: (s) => epochs.push(s.epoch) });
  expect(epochs.length).toBeGreaterThan(3);
  expect(result.valAcc).toBeGreaterThan(0.9);
  expect(result.model.labels).toEqual(["A", "B", "L", "V", "XIN_CHAO", "Y"]);

  const clf = new SignClassifier(result.model);
  expect(clf.predict(base.samples.L[0]).label).toBe("L");
  expect(clf.displayOf("XIN_CHAO")).toBe("xin chào");
}, 60_000);

test("cần ít nhất 2 ký hiệu", async () => {
  await expect(trainModel([{ label: "A", features: base.samples.A[0] }])).rejects.toThrow();
});

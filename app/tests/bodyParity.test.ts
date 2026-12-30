// bodyFeatures.ts và BodyEncoder phải cho ra đúng kết quả như training/body_features.py + train_body.py.
import { readFileSync } from "node:fs";
import { expect, test } from "vitest";
import { NUM_BODY_FEATURES, assignHands, clipFeatures, type Point } from "../src/lib/bodyFeatures";
import { BodyEncoder } from "../src/lib/motion";

const load = (path: string) => JSON.parse(readFileSync(new URL(path, import.meta.url), "utf8"));
const encoder = new BodyEncoder(load("../src/assets/vsl_model.json"));
type Case = { aspect: number; times: number[]; body: Point[][]; detected: Point[][][]; features: number[]; embedding: number[]; background: number; probs: number[] };

test("đặc trưng, dấu vân tay và từ nền khớp Python", () => {
  const maxDiff = (a: ArrayLike<number>, b: number[]) => b.reduce((m, v, i) => Math.max(m, Math.abs(v - a[i])), 0);
  for (const c of load("body_fixture.json") as Case[]) {
    const frames = c.times.map((t, i) => ({ t, body: c.body[i], hands: assignHands(c.body[i], c.detected[i], c.aspect) }));
    const features = clipFeatures(frames, c.aspect);
    expect(features.length).toBe(NUM_BODY_FEATURES);
    expect(maxDiff(features, c.features)).toBeLessThan(1e-6);
    const embedding = encoder.embed(features);
    expect(maxDiff(embedding, c.embedding)).toBeLessThan(1e-6);
    expect(maxDiff(encoder.wordProbs(features), c.probs)).toBeLessThan(1e-6);
    expect(encoder.backgroundSimilarity(embedding)).toBeCloseTo(c.background, 6);
  }
});

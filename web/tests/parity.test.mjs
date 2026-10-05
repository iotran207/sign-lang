// Kiểm tra web/js khớp với Python. Chạy: node web/tests/parity.test.mjs
import { readFileSync } from "node:fs";
import { normalizeLandmarks } from "../js/features.js";
import { SignClassifier } from "../js/classifier.js";

const here = new URL(".", import.meta.url);
const model = JSON.parse(readFileSync(new URL("../model/model.json", here)));
const cases = JSON.parse(readFileSync(new URL("parity_fixture.json", here)));
const clf = new SignClassifier(model);
const TOL = 1e-5;
let maxErr = 0;

for (const c of cases) {
  const lms = c.points.map(([x, y, z]) => ({ x, y, z }));
  const feats = normalizeLandmarks(lms, c.aspect, c.is_left);
  c.features.forEach((v, i) => (maxErr = Math.max(maxErr, Math.abs(v - feats[i]))));
  const probs = clf.predictProba(feats);
  c.probs.forEach((v, i) => (maxErr = Math.max(maxErr, Math.abs(v - probs[i]))));
}

if (maxErr > TOL) {
  console.error(`LỖI: JS lệch Python ${maxErr.toExponential(2)} (> ${TOL})`);
  process.exit(1);
}
console.log(`OK: ${cases.length} trường hợp, sai lệch lớn nhất ${maxErr.toExponential(2)}`);

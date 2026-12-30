// Lấy ngẫu nhiên N mẫu/nhãn từ CSV landmark (63 cột f0..f62 + label, đã chuẩn hoá như features.py)
// → public/model/base_samples.json. Studio dùng các mẫu này để train model cá nhân
// gồm cả chữ cái gốc lẫn ký hiệu riêng của người dùng, ngay trên điện thoại.
//
//   node scripts/make-base-samples.mjs ../data/demo_landmarks.csv [số mẫu mỗi nhãn = 60]
import { readFileSync, writeFileSync } from "node:fs";

const [csvPath, perLabelArg] = process.argv.slice(2);
if (!csvPath) {
  console.error("Cách dùng: node scripts/make-base-samples.mjs <file.csv> [số mẫu mỗi nhãn]");
  process.exit(1);
}
const perLabel = Number(perLabelArg || 60);
const NUM_FEATURES = 63;

const byLabel = new Map();
for (const line of readFileSync(csvPath, "utf8").trim().split(/\r?\n/).slice(1)) {
  const cols = line.split(",");
  if (cols.length !== NUM_FEATURES + 1) continue;
  const feats = cols.slice(0, NUM_FEATURES).map(Number);
  if (!feats.every(Number.isFinite)) continue;
  const label = cols[NUM_FEATURES].trim();
  if (!byLabel.has(label)) byLabel.set(label, []);
  byLabel.get(label).push(feats.map((v) => Math.round(v * 1e4) / 1e4));
}

// Xáo trộn có seed để lần chạy nào cũng ra cùng kết quả
let seed = 42;
const rand = () => ((seed = (seed * 1664525 + 1013904223) >>> 0) / 2 ** 32);
const samples = {};
for (const label of [...byLabel.keys()].sort()) {
  const rows = byLabel.get(label);
  for (let i = rows.length - 1; i > 0; i--) {
    const j = Math.floor(rand() * (i + 1));
    [rows[i], rows[j]] = [rows[j], rows[i]];
  }
  samples[label] = rows.slice(0, perLabel);
}

const out = new URL("../public/model/base_samples.json", import.meta.url);
writeFileSync(out, JSON.stringify({ feature_version: 1, samples }));
console.log(`Đã ghi ${Object.keys(samples).length} nhãn × ≤${perLabel} mẫu → ${out.pathname}`);

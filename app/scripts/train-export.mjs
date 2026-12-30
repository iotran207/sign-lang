// Train model trên máy tính từ file mẫu xuất ở Studio ("Xuất mẫu sang máy tính"), dùng đúng trainer.ts
// của app nên model ra cùng định dạng — chép file kết quả về điện thoại rồi bấm "Nhập model".
// Gộp sẵn mẫu chữ cái gốc A–Z (src/assets/base_samples.json) như tuỳ chọn mặc định trong Studio.
//
//   node --experimental-transform-types scripts/train-export.mjs <handspeak-samples.json> [model-ra.json]
//   (hoặc: npm run train-export -- <handspeak-samples.json>)
import { readFileSync, writeFileSync } from "node:fs";
import { register } from "node:module";
import { dirname, join } from "node:path";

// src/ import không kèm đuôi file (kiểu Metro/TS) → tự thêm ".ts" khi Node không tìm thấy.
register(
  "data:text/javascript," +
    encodeURIComponent(`
    export async function resolve(specifier, context, next) {
      try { return await next(specifier, context); }
      catch (err) {
        if (specifier.startsWith(".") && !/\\.[cm]?[jt]s$/.test(specifier)) return next(specifier + ".ts", context);
        throw err;
      }
    }`),
);

const { trainModel } = await import("../src/lib/trainer.ts");
const { FEATURE_VERSION } = await import("../src/lib/features.ts");

const [inPath, outArg] = process.argv.slice(2);
if (!inPath) {
  console.error("Cách dùng: node --experimental-transform-types scripts/train-export.mjs <handspeak-samples.json> [model-ra.json]");
  process.exit(1);
}
const exported = JSON.parse(readFileSync(inPath, "utf8"));
if (!["handspeak-samples", "signa-samples"].includes(exported.format) || exported.feature_version !== FEATURE_VERSION) {
  console.error(`File không phải mẫu xuất từ Studio (hoặc khác phiên bản đặc trưng ${FEATURE_VERSION}).`);
  process.exit(1);
}
const base = JSON.parse(readFileSync(new URL("../src/assets/base_samples.json", import.meta.url), "utf8")).samples;

const data = [];
for (const [label, rows] of Object.entries(base)) for (const features of rows) data.push({ label, features });
for (const [label, rows] of Object.entries(exported.samples)) for (const features of rows) data.push({ label, features });
const display = Object.fromEntries(exported.signs.map((s) => [s.label, s.display]));

const nameOf = (l) => display[l] ?? l;
console.log("Mẫu của bạn:", Object.entries(exported.samples).map(([l, r]) => `${nameOf(l)} ${r.length}`).join(", "));
console.log(`Tổng ${data.length} mẫu, ${new Set(data.map((d) => d.label)).size} ký hiệu\n`);

// Máy tính mạnh hơn điện thoại → model to hơn, augment và epoch nhiều hơn, dừng sớm khi val loss chững lại.
const t0 = performance.now();
const res = await trainModel(data, display, { hidden: 128, epochs: 300, augment: 6, patience: 25, learningRate: 0.003 }, {
  onEpoch: (s) => {
    if (s.epoch % 10 === 0) console.log(`epoch ${s.epoch}  loss ${s.loss.toFixed(3)}  val loss ${s.valLoss.toFixed(3)}  val acc ${(s.valAcc * 100).toFixed(1)}%`);
  },
});
console.log(`\nXong sau ${((performance.now() - t0) / 1000).toFixed(1)}s — độ chính xác tập kiểm tra: ${(res.valAcc * 100).toFixed(1)}%`);

// Độ chính xác riêng từng ký hiệu của người dùng (quan trọng hơn con số tổng vì A–Z chiếm phần lớn mẫu).
const mine = Object.keys(exported.samples);
for (const l of mine) {
  const wrong = res.confusions.filter((c) => c.actual === l);
  console.log(`  ${nameOf(l)}: ${wrong.length ? wrong.map((c) => `nhầm thành ${nameOf(c.predicted)} ×${c.count}`).join(", ") : "không nhầm"}`);
}
const into = res.confusions.filter((c) => mine.includes(c.predicted) && !mine.includes(c.actual));
if (into.length) console.log("  Chữ cái bị nhận nhầm thành ký hiệu của bạn:", into.map((c) => `${c.actual}→${nameOf(c.predicted)} ×${c.count}`).join(", "));

const outPath = outArg ?? join(dirname(inPath), `handspeak-model-${Date.now()}.json`);
writeFileSync(outPath, JSON.stringify(res.model));
console.log(`\nĐã ghi model: ${outPath}\nChép file này về điện thoại → Studio → Thử & dùng → Nhập model.`);

import { expect, test } from "vitest";
import { ClapDetector, type AudioBlock } from "../src/lib/clap";

const BLOCK = 21; // ms mỗi khối (1024 mẫu @ 48 kHz)
const quiet: AudioBlock = { peak: 0.02, rms: 0.008 };
const clap: AudioBlock[] = [
  { peak: 0.9, rms: 0.3 },
  { peak: 0.3, rms: 0.08 },
  { peak: 0.05, rms: 0.015 },
];

// Ghép chuỗi khối rồi đưa qua detector, trả về các thời điểm "vỗ 2 lần".
function run(blocks: AudioBlock[], d = new ClapDetector()) {
  const fired: number[] = [];
  blocks.forEach((b, i) => d.update(b, i * BLOCK) && fired.push(i * BLOCK));
  return fired;
}
const silence = (ms: number) => Array<AudioBlock>(Math.round(ms / BLOCK)).fill(quiet);

test("vỗ 2 lần cách ~350 ms thì kích hoạt đúng một lần", () => {
  expect(run([...silence(1000), ...clap, ...silence(300), ...clap, ...silence(1000)])).toHaveLength(1);
});

test("vỗ 1 lần, hay 2 lần cách quá xa thì không", () => {
  expect(run([...silence(1000), ...clap, ...silence(2000)])).toHaveLength(0);
  expect(run([...silence(1000), ...clap, ...silence(1500), ...clap, ...silence(1000)])).toHaveLength(0);
});

test("tiếng nói/tiếng kéo dài không bị tính là vỗ tay", () => {
  const word = Array<AudioBlock>(12).fill({ peak: 0.5, rms: 0.2 }); // ~250 ms to đều
  expect(run([...silence(1000), ...word, ...silence(200), ...word, ...silence(1000)])).toHaveLength(0);
});

test("vỗ liên tục 4 lần chỉ kích hoạt một lần (có thời gian chờ)", () => {
  const four = [...clap, ...silence(300), ...clap, ...silence(300), ...clap, ...silence(300), ...clap];
  expect(run([...silence(1000), ...four, ...silence(1000)])).toHaveLength(1);
});

// Chạy MLP đã train (bằng scikit-learn qua training/train.py, hoặc ngay trên máy bằng trainer.ts).
import { FEATURE_VERSION } from "./features";

export type ModelLayer = { weights: number[][]; bias: number[] };

export type ModelJson = {
  feature_version: number;
  labels: string[];
  mean: number[];
  scale: number[];
  hidden_activation?: string;
  output_activation: string;
  layers: ModelLayer[];
  // Chữ hiển thị cho nhãn (vd XIN_CHAO → "xin chào"); nhãn không có thì hiển thị chính nó.
  display?: Record<string, string>;
};

export type Prediction = { label: string; display: string; confidence: number; probs: number[] };

export class SignClassifier {
  labels: string[];
  display: Record<string, string>;
  private mean: number[];
  private scale: number[];
  private layers: ModelLayer[];
  private outputActivation: string;

  constructor(model: ModelJson) {
    if (model.feature_version !== FEATURE_VERSION) {
      throw new Error(`model dùng đặc trưng phiên bản ${model.feature_version}, app cần ${FEATURE_VERSION}`);
    }
    this.labels = model.labels;
    this.display = model.display ?? {};
    this.mean = model.mean;
    this.scale = model.scale;
    this.layers = model.layers;
    this.outputActivation = model.output_activation;
  }

  displayOf(label: string): string {
    return this.display[label] ?? label;
  }

  // Trả về mảng xác suất, cùng thứ tự với this.labels.
  predictProba(features: ArrayLike<number>): number[] {
    let h = Array.from(features, (v, i) => (v - this.mean[i]) / this.scale[i]);
    this.layers.forEach(({ weights, bias }, li) => {
      const next = bias.slice();
      for (let i = 0; i < h.length; i++) {
        const row = weights[i];
        const hi = h[i];
        if (hi === 0) continue;
        for (let j = 0; j < next.length; j++) next[j] += hi * row[j];
      }
      h = li < this.layers.length - 1 ? next.map((v) => Math.max(v, 0)) : next;
    });
    if (this.outputActivation === "logistic") {
      const p = 1 / (1 + Math.exp(-h[0]));
      return [1 - p, p];
    }
    const max = Math.max(...h);
    const exps = h.map((v) => Math.exp(v - max));
    const sum = exps.reduce((a, b) => a + b, 0);
    return exps.map((v) => v / sum);
  }

  predict(features: ArrayLike<number>): Prediction {
    const probs = this.predictProba(features);
    let best = 0;
    for (let i = 1; i < probs.length; i++) if (probs[i] > probs[best]) best = i;
    const label = this.labels[best];
    return { label, display: this.displayOf(label), confidence: probs[best], probs };
  }
}

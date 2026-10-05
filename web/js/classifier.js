// Chạy MLP đã train bằng scikit-learn (xuất ra model.json bởi training/train.py).
import { FEATURE_VERSION } from "./features.js";

export class SignClassifier {
  constructor(model) {
    if (model.feature_version !== FEATURE_VERSION) {
      throw new Error(`model.json dùng đặc trưng phiên bản ${model.feature_version}, web cần ${FEATURE_VERSION}`);
    }
    this.labels = model.labels;
    this.mean = model.mean;
    this.scale = model.scale;
    this.layers = model.layers;
    this.outputActivation = model.output_activation;
  }

  static async load(url) {
    const res = await fetch(url);
    if (!res.ok) throw new Error(`Không tải được ${url} (${res.status})`);
    return new SignClassifier(await res.json());
  }

  // Trả về mảng xác suất, cùng thứ tự với this.labels.
  predictProba(features) {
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

  predict(features) {
    const probs = this.predictProba(features);
    let best = 0;
    for (let i = 1; i < probs.length; i++) if (probs[i] > probs[best]) best = i;
    return { label: this.labels[best], confidence: probs[best], probs };
  }
}

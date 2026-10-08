"""Sinh mobile/tests/parity_fixture.json để kiểm tra TypeScript cho kết quả giống Python.

    python training/tests/make_parity_fixture.py
"""

import json
import sys
from pathlib import Path

import numpy as np

ROOT = Path(__file__).resolve().parents[2]
sys.path.insert(0, str(ROOT / "training"))
from features import normalize_landmarks  # noqa: E402


def predict_proba(model, feats):
    h = (feats - np.array(model["mean"])) / np.array(model["scale"])
    layers = model["layers"]
    for i, layer in enumerate(layers):
        h = h @ np.array(layer["weights"]) + np.array(layer["bias"])
        if i < len(layers) - 1:
            h = np.maximum(h, 0)
    if model["output_activation"] == "logistic":
        p = 1 / (1 + np.exp(-h))
        return np.concatenate([1 - p, p])
    e = np.exp(h - h.max())
    return e / e.sum()


def main():
    model = json.loads((ROOT / "mobile/src/assets/model.json").read_text())
    rng = np.random.default_rng(7)
    cases = []
    for i in range(10):
        points = rng.uniform(0.2, 0.8, size=(21, 3))
        aspect = [1.0, 4 / 3, 16 / 9][i % 3]
        is_left = bool(i % 2)
        feats = normalize_landmarks(points, aspect, is_left)
        cases.append({
            "points": points.tolist(),
            "aspect": aspect,
            "is_left": is_left,
            "features": feats.tolist(),
            "probs": predict_proba(model, feats).tolist(),
        })
    out = ROOT / "mobile/tests/parity_fixture.json"
    out.write_text(json.dumps(cases))
    print(f"Đã ghi {len(cases)} trường hợp → {out}")


if __name__ == "__main__":
    main()

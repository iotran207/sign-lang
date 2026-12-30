"""Sinh mobile/tests/body_fixture.json để kiểm tra bodyFeatures.ts và BodyEncoder khớp Python.

    python training/tests/make_body_fixture.py      # chạy lại sau mỗi lần xuất vsl_model.json
"""

import json
import sys
from pathlib import Path

import numpy as np

ROOT = Path(__file__).resolve().parents[2]
sys.path.insert(0, str(ROOT / "training"))
from body_features import assign_hands, clip_features  # noqa: E402
from train_body import JsonEncoder  # noqa: E402


def synthetic_clip(rng, n):
    """Người giả: tay buông → giơ lên làm động tác → buông, thỉnh thoảng mất dấu bàn tay."""
    lift = np.clip(np.sin(np.linspace(-0.4, np.pi + 0.4, n)) * 1.6, 0, 1)[:, None]
    body = np.tile([[0.5, 0.2], [0.62, 0.4], [0.38, 0.4], [0.66, 0.6], [0.34, 0.6], [0.66, 0.8], [0.34, 0.8]], (n, 1, 1))
    body[:, 5] += lift * [-0.12, -0.35]
    body[:, 6] += lift * rng.uniform(-0.45, 0, 2) * [0.2, 1]
    body += rng.normal(0, 0.004, body.shape)
    detected = []
    for f in range(n):
        hands = [body[f, w] + np.vstack([[0, 0], rng.uniform(-0.06, 0.06, (20, 2))]) for w in (5, 6)]
        hands = [h for h in hands if rng.random() > 0.25]
        detected.append([h.round(5) for h in rng.permutation(np.array(hands))] if hands else [])
    return body.round(5), detected, np.cumsum(rng.uniform(25, 110, n)).round(1)


def main():
    rng = np.random.default_rng(11)
    encoder = JsonEncoder(ROOT / "mobile/src/assets/vsl_model.json")
    cases = []
    for i, n in enumerate((8, 15, 30, 31, 48)):
        aspect = [9 / 16, 3 / 4, 16 / 9][i % 3]
        body, detected, times = synthetic_clip(rng, n)
        hands = np.stack([assign_hands(body[f, 5:], detected[f], aspect) for f in range(n)])
        feats = clip_features(body, hands, times, aspect)
        cases.append({"aspect": aspect, "times": times.tolist(), "body": body.tolist(),
                      "detected": [[h.tolist() for h in d] for d in detected],
                      "features": feats.round(8).tolist(), "embedding": encoder.embed(feats).round(8).tolist(),
                      "background": float((encoder.background @ encoder.embed(feats)).max()),
                      "probs": encoder.predict_proba(feats).round(8).tolist()})
    out = ROOT / "mobile/tests/body_fixture.json"
    out.write_text(json.dumps(cases))
    print(f"Đã ghi {len(cases)} trường hợp → {out}")


if __name__ == "__main__":
    main()

"""Tạo mobile/src/assets/base_samples.json: mẫu landmark THẬT cho từng chữ A–Z.

Studio dùng các mẫu này cùng mẫu người dùng tự quay để train model cá nhân ngay trên máy.
Lấy đều từ mọi nguồn (đã lọc hướng tay như train.py) để không lệch về một người/camera.

    python training/make_base_samples.py --data data/sources/*.csv
"""

import argparse
import json
import sys
from pathlib import Path

import numpy as np

sys.path.insert(0, str(Path(__file__).resolve().parent))
from features import FEATURE_VERSION  # noqa: E402
from train import load_csv, orientation_ok  # noqa: E402


def main():
    parser = argparse.ArgumentParser(description=__doc__, formatter_class=argparse.RawDescriptionHelpFormatter)
    parser.add_argument("--data", nargs="+", required=True)
    parser.add_argument("--output", default="mobile/src/assets/base_samples.json")
    parser.add_argument("--per-label", type=int, default=60)
    parser.add_argument("--seed", type=int, default=42)
    args = parser.parse_args()

    X, y, src = load_csv(args.data, with_source=True)
    keep = orientation_ok(X, y)
    X, y, src = X[keep], y[keep], src[keep]
    rng = np.random.default_rng(args.seed)

    samples = {}
    for label in sorted(set(y)):
        # Chia đều cho các nguồn có chữ này; nguồn nào thiếu thì nguồn khác bù.
        pools = [rng.permutation(np.flatnonzero((y == label) & (src == s))) for s in sorted(set(src))]
        pools = [p for p in pools if len(p)]
        picked = []
        while len(picked) < args.per_label and any(len(p) for p in pools):
            for i, p in enumerate(pools):
                if len(p) and len(picked) < args.per_label:
                    picked.append(p[0])
                    pools[i] = p[1:]
        samples[label] = [[round(float(v), 4) + 0.0 for v in X[i]] for i in picked]
        counts = {str(s): int((src[picked] == s).sum()) for s in sorted(set(src))}
        print(f"{label}: {len(picked)} mẫu {counts}")

    out = Path(args.output)
    out.write_text(json.dumps({"feature_version": FEATURE_VERSION, "samples": samples}, separators=(",", ":")))
    print(f"Đã ghi → {out} ({out.stat().st_size / 1024:.0f} KB)")


if __name__ == "__main__":
    main()

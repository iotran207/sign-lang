"""Train MLP nhận diện ký hiệu từ CSV đặc trưng và xuất model cho app.

    python training/train.py --data data/landmarks.csv --output mobile/src/assets/model.json

Có thể truyền nhiều file CSV cho --data (ví dụ dữ liệu Kaggle + dữ liệu tự thu).
"""

import argparse
import json
import sys
import time
from pathlib import Path

import numpy as np
from sklearn.metrics import classification_report, confusion_matrix
from sklearn.model_selection import train_test_split
from sklearn.neural_network import MLPClassifier
from sklearn.preprocessing import StandardScaler

sys.path.insert(0, str(Path(__file__).resolve().parent))
from features import FEATURE_VERSION, NUM_FEATURES, NUM_LANDMARKS  # noqa: E402


def load_csv(paths):
    xs, ys = [], []
    for path in paths:
        data = np.genfromtxt(path, delimiter=",", dtype=str, skip_header=1)
        data = data.reshape(-1, NUM_FEATURES + 1)
        xs.append(data[:, :NUM_FEATURES].astype(np.float64))
        ys.append(data[:, NUM_FEATURES])
    return np.concatenate(xs), np.concatenate(ys)


def augment(X, y, copies, rng):
    """Xoay nhẹ quanh cổ tay và thêm nhiễu, rồi chuẩn hoá lại như features.py."""
    out_x, out_y = [X], [y]
    for _ in range(copies):
        pts = X.reshape(-1, NUM_LANDMARKS, 3).copy()
        angle = rng.uniform(-np.pi / 12, np.pi / 12, size=len(pts))
        cos, sin = np.cos(angle)[:, None], np.sin(angle)[:, None]
        px, py = pts[:, :, 0].copy(), pts[:, :, 1].copy()
        pts[:, :, 0] = cos * px - sin * py
        pts[:, :, 1] = sin * px + cos * py
        pts += rng.normal(0, 0.015, size=pts.shape)
        pts -= pts[:, :1]
        pts /= np.abs(pts).reshape(len(pts), -1).max(axis=1)[:, None, None]
        out_x.append(pts.reshape(-1, NUM_FEATURES))
        out_y.append(y)
    return np.concatenate(out_x), np.concatenate(out_y)


def export_model(scaler, clf, path):
    model = {
        "feature_version": FEATURE_VERSION,
        "labels": [str(c) for c in clf.classes_],
        "mean": scaler.mean_.round(6).tolist(),
        "scale": scaler.scale_.round(6).tolist(),
        "hidden_activation": clf.activation,
        "output_activation": clf.out_activation_,
        "layers": [
            {"weights": w.round(6).tolist(), "bias": b.round(6).tolist()}
            for w, b in zip(clf.coefs_, clf.intercepts_)
        ],
    }
    path.parent.mkdir(parents=True, exist_ok=True)
    path.write_text(json.dumps(model, separators=(",", ":")))
    print(f"Đã xuất model → {path} ({path.stat().st_size / 1024:.0f} KB)")


def main():
    parser = argparse.ArgumentParser(description=__doc__, formatter_class=argparse.RawDescriptionHelpFormatter)
    parser.add_argument("--data", nargs="+", default=["data/landmarks.csv"])
    parser.add_argument("--output", default="mobile/src/assets/model.json")
    parser.add_argument("--augment", type=int, default=2, help="số bản sao augment cho mỗi mẫu train")
    parser.add_argument("--hidden", type=int, nargs="+", default=[128, 64])
    parser.add_argument("--seed", type=int, default=42)
    args = parser.parse_args()

    X, y = load_csv(args.data)
    print(f"Đọc {len(X)} mẫu, {len(set(y))} nhãn: {' '.join(sorted(set(y)))}")

    X_train, X_test, y_train, y_test = train_test_split(
        X, y, test_size=0.2, stratify=y, random_state=args.seed
    )
    X_train, y_train = augment(X_train, y_train, args.augment, np.random.default_rng(args.seed))

    scaler = StandardScaler().fit(X_train)
    clf = MLPClassifier(
        hidden_layer_sizes=tuple(args.hidden),
        activation="relu",
        alpha=1e-4,
        early_stopping=True,
        max_iter=300,
        random_state=args.seed,
    )
    start = time.time()
    clf.fit(scaler.transform(X_train), y_train)
    print(f"Train xong sau {time.time() - start:.1f}s, {clf.n_iter_} epoch")

    y_pred = clf.predict(scaler.transform(X_test))
    print(f"\nĐộ chính xác trên tập test: {(y_pred == y_test).mean():.2%}\n")
    print(classification_report(y_test, y_pred, digits=3))
    print("Ma trận nhầm lẫn (hàng = thật, cột = dự đoán):")
    print("   " + " ".join(f"{c:>3}" for c in clf.classes_))
    for label, row in zip(clf.classes_, confusion_matrix(y_test, y_pred, labels=clf.classes_)):
        print(f"{label:>3}" + " ".join(f"{v:>3}" for v in row))

    export_model(scaler, clf, Path(args.output))


if __name__ == "__main__":
    main()

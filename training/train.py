"""Train MLP nhận diện ký hiệu từ CSV đặc trưng và xuất model cho app.

    python training/train.py --data data/landmarks.csv --output mobile/src/assets/model.json

Có thể truyền nhiều file CSV cho --data (ví dụ dữ liệu Kaggle + dữ liệu tự thu). Mỗi file
được coi là một "nguồn": ngoài split ngẫu nhiên, script còn đánh giá theo nguồn (train trên
các nguồn khác, test trên nguồn bị giữ lại) để ước lượng độ chính xác với người/camera lạ.

Thử nhiều kiến trúc và so với model đang dùng:

    python training/train.py --data data/sources/*.csv --try-hidden 256,128 128,64 \\
        --compare mobile/src/assets/model.json

Model xuất ra được train trên toàn bộ dữ liệu với kiến trúc tốt nhất.
"""

import argparse
import csv
import json
import sys
import time
from pathlib import Path

import numpy as np
from sklearn.metrics import classification_report, confusion_matrix, precision_recall_fscore_support
from sklearn.model_selection import train_test_split
from sklearn.neural_network import MLPClassifier
from sklearn.preprocessing import StandardScaler

sys.path.insert(0, str(Path(__file__).resolve().parent))
from features import FEATURE_VERSION, NUM_FEATURES, NUM_LANDMARKS  # noqa: E402

# Các nhóm chữ hay bị nhầm với nhau, được báo riêng.
CONFUSION_GROUPS = [("H", "K"), ("U", "R", "V"), ("M", "N"), ("X", "Z")]

# Góc hợp lệ (độ) của vector cổ tay → khớp gốc ngón giữa so với phương thẳng đứng hướng lên,
# lấy trị tuyệt đối nên không phụ thuộc tay trái/phải. Phần lớn chữ ASL ra dấu với tay dựng
# đứng; G, H chĩa ngang; P chĩa chéo xuống; Q chĩa xuống. Một số bộ dữ liệu công khai đã bị
# xoay/lật ngẫu nhiên từ trước, làm K nằm ngang trông giống hệt H — các mẫu đó bị loại.
ORIENTATION_RANGES = {"G": (35, 115), "H": (35, 115), "P": (45, 135), "Q": (75, 180),
                      "C": (0, 55), "O": (0, 55), "J": (0, 60), "Z": (0, 60)}
DEFAULT_RANGE = (0, 45)


def load_csv(paths, with_source=False):
    xs, ys, srcs = [], [], []
    for path in paths:
        data = np.genfromtxt(path, delimiter=",", dtype=str, skip_header=1)
        data = data.reshape(-1, NUM_FEATURES + 1)
        xs.append(data[:, :NUM_FEATURES].astype(np.float64))
        ys.append(data[:, NUM_FEATURES])
        srcs.append(np.full(len(data), Path(path).stem))
    X, y = np.concatenate(xs), np.concatenate(ys)
    return (X, y, np.concatenate(srcs)) if with_source else (X, y)


def hand_angle(X):
    pts = X.reshape(-1, NUM_LANDMARKS, 3)
    v = pts[:, 9, :2] - pts[:, 0, :2]
    return np.abs(np.degrees(np.arctan2(v[:, 0], -v[:, 1])))


def orientation_ok(X, y):
    """Mặt nạ các mẫu có hướng bàn tay hợp lý với chữ của nó (xem ORIENTATION_RANGES)."""
    angle = hand_angle(X)
    lo = np.array([ORIENTATION_RANGES.get(label, DEFAULT_RANGE)[0] for label in y])
    hi = np.array([ORIENTATION_RANGES.get(label, DEFAULT_RANGE)[1] for label in y])
    return (angle >= lo) & (angle <= hi)


def renormalize(pts):
    """Đưa cổ tay về gốc và chia giá trị tuyệt đối lớn nhất — như features.py."""
    pts = pts - pts[:, :1]
    return pts / np.abs(pts).reshape(len(pts), -1).max(axis=1)[:, None, None]


def mirror(X):
    """Lật gương quanh cổ tay (đảo trục x) rồi chuẩn hoá lại.

    Camera trước/sau và nhãn handedness của MediaPipe có thể sai, nên một bàn tay phải
    đôi khi tới model dưới dạng tay trái (và ngược lại). Train với cả bản lật gương giúp
    model không phụ thuộc vào việc đó.
    """
    pts = X.reshape(-1, NUM_LANDMARKS, 3).copy()
    pts[:, :, 0] *= -1
    return renormalize(pts).reshape(-1, NUM_FEATURES)


def augment(X, y, copies, rng, flip=True):
    """Thêm bản lật gương, rồi xoay nhẹ, co giãn, rung z và nhiễu; chuẩn hoá lại như features.py."""
    if flip:
        X, y = np.concatenate([X, mirror(X)]), np.concatenate([y, y])
    out_x, out_y = [X], [y]
    for _ in range(copies):
        pts = X.reshape(-1, NUM_LANDMARKS, 3).copy()
        n = len(pts)
        angle = rng.uniform(-np.pi / 12, np.pi / 12, size=n)
        cos, sin = np.cos(angle)[:, None], np.sin(angle)[:, None]
        px, py = pts[:, :, 0].copy(), pts[:, :, 1].copy()
        pts[:, :, 0] = cos * px - sin * py
        pts[:, :, 1] = sin * px + cos * py
        # Co giãn khác nhau theo x/y (tỉ lệ khung hình, góc nhìn) và theo z (độ sâu MediaPipe kém ổn định).
        pts[:, :, 0] *= rng.uniform(0.85, 1.15, size=(n, 1))
        pts[:, :, 1] *= rng.uniform(0.85, 1.15, size=(n, 1))
        pts[:, :, 2] *= rng.uniform(0.6, 1.4, size=(n, 1))
        pts += rng.normal(0, 0.015, size=pts.shape)
        out_x.append(renormalize(pts).reshape(-1, NUM_FEATURES))
        out_y.append(y)
    return np.concatenate(out_x), np.concatenate(out_y)


def fit(X, y, hidden, copies, seed):
    X, y = augment(X, y, copies, np.random.default_rng(seed))
    scaler = StandardScaler().fit(X)
    clf = MLPClassifier(
        hidden_layer_sizes=tuple(hidden),
        activation="relu",
        alpha=1e-4,
        early_stopping=True,
        max_iter=300,
        random_state=seed,
    )
    clf.fit(scaler.transform(X), y)
    return scaler, clf


class JsonModel:
    """Chạy model đã xuất (model.json) bằng numpy, giống SignClassifier trong app."""

    def __init__(self, path):
        m = json.loads(Path(path).read_text())
        self.classes_ = np.array(m["labels"])
        self.mean, self.scale = np.array(m["mean"]), np.array(m["scale"])
        self.layers = [(np.array(layer["weights"]), np.array(layer["bias"])) for layer in m["layers"]]

    def predict(self, X):
        h = (X - self.mean) / self.scale
        for i, (w, b) in enumerate(self.layers):
            h = h @ w + b
            if i < len(self.layers) - 1:
                h = np.maximum(h, 0)
        return self.classes_[h.argmax(axis=1)]


class Pipeline:
    def __init__(self, scaler, clf):
        self.scaler, self.clf, self.classes_ = scaler, clf, clf.classes_

    def predict(self, X):
        return self.clf.predict(self.scaler.transform(X))


def group_errors(y_true, y_pred):
    """Số lần nhầm trong từng nhóm chữ dễ lẫn, ví dụ {'H↔K': '3/120'}."""
    out = {}
    for group in CONFUSION_GROUPS:
        mask = np.isin(y_true, group)
        if not mask.any():
            continue
        wrong = (np.isin(y_pred[mask], group) & (y_pred[mask] != y_true[mask])).sum()
        out["↔".join(group)] = f"{wrong}/{mask.sum()}"
    return out


def evaluate(model, X, y):
    pred = model.predict(X)
    pred_m = model.predict(mirror(X))
    return {
        "acc": float((pred == y).mean()),
        "acc_mirrored": float((pred_m == y).mean()),
        "groups": group_errors(y, pred),
        "pred": pred,
    }


def fmt(r):
    groups = ", ".join(f"{k} {v}" for k, v in r["groups"].items())
    return f"{r['acc']:.2%} (lật gương {r['acc_mirrored']:.2%}) | nhầm trong nhóm: {groups}"


def print_report(classes, y_true, y_pred):
    print(classification_report(y_true, y_pred, digits=3, zero_division=0))
    print("Ma trận nhầm lẫn (hàng = thật, cột = dự đoán):")
    print("   " + " ".join(f"{c:>3}" for c in classes))
    for label, row in zip(classes, confusion_matrix(y_true, y_pred, labels=classes)):
        print(f"{label:>3}" + " ".join(f"{v:>3}" for v in row))


def letter_rows(split, y_true, y_pred):
    """Kết quả từng ký tự: split, label, precision, recall, f1, số mẫu, chữ hay bị đoán nhầm thành."""
    labels = sorted(set(y_true))
    scores = zip(labels, *precision_recall_fscore_support(y_true, y_pred, labels=labels, zero_division=0))
    rows = []
    for label, p, r, f1, n in scores:
        wrong = y_pred[(y_true == label) & (y_pred != label)]
        names, counts = np.unique(wrong, return_counts=True)
        worst = f"{names[counts.argmax()]} ({counts.max()})" if len(wrong) else ""
        rows.append([split, label, f"{p:.4f}", f"{r:.4f}", f"{f1:.4f}", int(n), worst])
    return rows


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
    parser.add_argument("--try-hidden", nargs="+", default=None, metavar="256,128",
                        help="thử nhiều kiến trúc, chọn cái tốt nhất (thay cho --hidden)")
    parser.add_argument("--compare", default=None, help="model.json cũ để so sánh trên cùng tập test")
    parser.add_argument("--report-csv", default=None, help="ghi kết quả từng ký tự (kiến trúc được chọn) ra file CSV")
    parser.add_argument("--no-orientation-filter", action="store_true",
                        help="giữ cả các mẫu có hướng tay bất thường (xem ORIENTATION_RANGES)")
    parser.add_argument("--seed", type=int, default=42)
    args = parser.parse_args()

    X, y, src = load_csv(args.data, with_source=True)
    if not args.no_orientation_filter:
        keep = orientation_ok(X, y)
        for s in sorted(set(src)):
            m = src == s
            print(f"Lọc hướng tay: nguồn {s} giữ {keep[m].sum()}/{m.sum()} mẫu")
        X, y, src = X[keep], y[keep], src[keep]
    sources = sorted(set(src))
    print(f"Đọc {len(X)} mẫu, {len(set(y))} nhãn: {' '.join(sorted(set(y)))}")
    for s in sources:
        print(f"  nguồn {s}: {(src == s).sum()} mẫu, {len(set(y[src == s]))} nhãn")

    candidates = [[int(v) for v in h.split(",")] for h in args.try_hidden] if args.try_hidden else [args.hidden]
    old = JsonModel(args.compare) if args.compare else None

    idx_train, idx_test = train_test_split(
        np.arange(len(X)), test_size=0.2, stratify=[f"{a}|{b}" for a, b in zip(src, y)], random_state=args.seed
    )
    X_test, y_test = X[idx_test], y[idx_test]

    print("\n== Split ngẫu nhiên 80/20 ==")
    if old is not None:
        print(f"  model cũ: {fmt(evaluate(old, X_test, y_test))}")
    results = {}
    for hidden in candidates:
        start = time.time()
        model = Pipeline(*fit(X[idx_train], y[idx_train], hidden, args.augment, args.seed))
        r = evaluate(model, X_test, y_test)
        results[tuple(hidden)] = {"random": r, "model": model}
        print(f"  {hidden}: {fmt(r)}  ({time.time() - start:.0f}s, {model.clf.n_iter_} epoch)")
        for s in sources:
            m = src[idx_test] == s
            print(f"      trong đó nguồn {s}: {(r['pred'][m] == y_test[m]).mean():.2%}")

    if len(sources) > 1:
        print("\n== Split theo nguồn (train trên nguồn khác, test trên nguồn giữ lại) ==")
        for s in sources:
            held = src == s
            labels = sorted(set(y[~held]) & set(y[held]))
            test = held & np.isin(y, labels)
            print(f"  giữ lại {s} ({test.sum()} mẫu, {len(labels)} nhãn):")
            if old is not None:
                print(f"    model cũ: {fmt(evaluate(old, X[test], y[test]))}  (model cũ có thể đã thấy nguồn này)")
            for hidden in candidates:
                model = Pipeline(*fit(X[~held], y[~held], hidden, args.augment, args.seed))
                r = evaluate(model, X[test], y[test])
                results[tuple(hidden)].setdefault("by_source", []).append(r["acc"])
                results[tuple(hidden)].setdefault("rows", []).extend(letter_rows(f"giu_lai_{s}", y[test], r["pred"]))
                print(f"    {hidden}: {fmt(r)}")

    def score(h):
        r = results[h]
        return r["random"]["acc"] + r["random"]["acc_mirrored"] + sum(r.get("by_source", []))

    best = max(results, key=score)
    print(f"\nKiến trúc chọn: {list(best)}")
    print(f"\nChi tiết split ngẫu nhiên với {list(best)}:\n")
    print_report(results[best]["model"].classes_, y_test, results[best]["random"]["pred"])

    if args.report_csv:
        rows = letter_rows("ngau_nhien", y_test, results[best]["random"]["pred"]) + results[best].get("rows", [])
        with open(args.report_csv, "w", newline="", encoding="utf-8") as f:
            csv.writer(f).writerows([["split", "label", "precision", "recall", "f1", "samples", "most_confused_with"], *rows])
        print(f"Đã ghi kết quả từng ký tự → {args.report_csv}")

    print("\nTrain model cuối trên toàn bộ dữ liệu ...")
    scaler, clf = fit(X, y, list(best), args.augment, args.seed)
    export_model(scaler, clf, Path(args.output))


if __name__ == "__main__":
    main()

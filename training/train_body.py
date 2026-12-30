"""Train bộ mã hoá động tác (khung xương thân + hai tay + chuyển động) trên ký hiệu Ấn Độ.

Đây là bản đầu tiên, giờ để so sánh và dùng chung hàm. Model trong app do train_vsl.py xuất.

    python training/train_body.py --eval     # đánh giá với người ký lạ / từ lạ (~1 phút, 4 nhân)
    python training/train_body.py            # train trên toàn bộ dữ liệu và xuất data/body/body_encoder.json

Dữ liệu: keypoints của INCLUDE (ngôn ngữ ký hiệu Ấn Độ, 262 từ, 11 người ký, 4.284 video), giấy phép
CC BY 4.0, do SRTH-INCLUDE trích bằng đúng MediaPipe Pose + Hand mà app dùng. Tự tải về data/body/.

App KHÔNG dùng 262 từ Ấn Độ đó. Mạng được train để phân loại chúng, rồi bỏ lớp cuối: đầu ra lớp ẩn
là "dấu vân tay" 128 số của một động tác. 262 từ chỉ còn làm nền so sánh: động tác giống một từ nền hơn
mọi ký hiệu đã dạy thì bị từ chối. Người dùng làm mẫu vài lần cho ký hiệu của mình (VSL hay
bất kỳ), app lấy trung bình dấu vân tay và nhận diện bằng cách tìm cái gần nhất (app/src/lib/motion.ts).
"""

import argparse
import base64
import csv
import hashlib
import json
import os
import sys
import urllib.request
import warnings
from multiprocessing import Pool
from pathlib import Path

if "--eval" in sys.argv:  # mỗi tiến trình một luồng, chạy song song nhiều fold
    os.environ["OMP_NUM_THREADS"] = os.environ["OPENBLAS_NUM_THREADS"] = "1"

import numpy as np
from sklearn.exceptions import ConvergenceWarning
from sklearn.neural_network import MLPClassifier
from sklearn.preprocessing import StandardScaler

sys.path.insert(0, str(Path(__file__).resolve().parent))
from body_features import (  # noqa: E402
    BODY_FEATURE_VERSION, FRAME_DIM, L_WRIST, NUM_BODY_FEATURES, POSE_DIM, HAND_DIM, T, assign_hands, clip_features, mirror_clip,
)

ROOT = Path(__file__).resolve().parent.parent
DATA_URL = "https://raw.githubusercontent.com/nimratbahia/SRTH-INCLUDE/017025324888838bdd3c49f451c2c77d484a9c51/data/"
DATA_FILES = ("kp_cache.npz", "signer_index_final.csv")
ASPECT = 16 / 9  # video INCLUDE là 1920×1080
BODY_IDX = [0, 7, 8, 9, 10, 11, 12]  # vị trí của BODY_POINTS trong 13 điểm thân của kp_cache
HIDDEN = (256, 128)
CLIP = 5.0  # chặn giá trị sau chuẩn hoá, để một khớp dò sai không lấn át cả vector
VIEWS = 6  # bản gốc, bản lật gương, và 4 bản augment
# Mỗi nhóm người ký được giữ lại làm test một lần (11 người, chia cho số video tương đối đều)
SIGNER_FOLDS = ([6], [0], [2, 3, 4], [1, 5, 7, 8, 9, 10])


def load_data(folder):
    folder.mkdir(parents=True, exist_ok=True)
    for name in DATA_FILES:
        if not (folder / name).exists():
            print(f"Đang tải {DATA_URL}{name} ...")
            urllib.request.urlretrieve(DATA_URL + name, folder / name)
    z = np.load(folder / "kp_cache.npz", allow_pickle=False)
    with (folder / "signer_index_final.csv").open() as f:
        meta = {r["key"]: r for r in csv.DictReader(f)}
    rows = [meta[k] for k in z["keys"]]
    xy = z["X"][..., :2].astype(np.float64)
    xy[z["X"][..., 2] == 0] = np.nan
    return xy, np.array([r["word"] for r in rows]), np.array([int(r["signer"]) for r in rows])


def to_clip(xy):
    """(64, 55, 2) của kp_cache → body (64, 7, 2) và hands (64, 2, 21, 2) như app thu được."""
    body = xy[:, BODY_IDX].copy()
    frames = np.arange(len(xy))
    for v in body.reshape(len(xy), -1).T:
        ok = np.isfinite(v)
        v[:] = np.interp(frames, frames[ok], v[ok])
    hands = np.stack([
        assign_hands(body[f, L_WRIST:], [h for h in (xy[f, 13:34], xy[f, 34:55]) if np.isfinite(h[0, 0])], ASPECT)
        for f in frames
    ])
    return body, hands


def augment_clip(body, hands, rng, aspect=ASPECT):
    """Nghiêng máy, co giãn, tay dài/ngắn khác nhau, nhanh/chậm không đều, mất dấu tay vài khung hình."""
    a = rng.uniform(-0.17, 0.17)
    m = np.array([[np.cos(a), -np.sin(a)], [np.sin(a), np.cos(a)]]) @ np.diag(rng.uniform(0.88, 1.12, 2))
    unit = np.array([aspect, 1.0])
    body, hands = (((v - 0.5) * unit @ m.T) / unit + 0.5 for v in (body, hands))
    body = body + rng.normal(0, 0.003, body.shape)
    body[:, 3:] += rng.normal(0, 0.008, (1, 4, 2))
    hands = hands + rng.normal(0, 0.0015, hands.shape)
    n = len(body)
    times = np.cumsum(np.interp(np.arange(n), np.linspace(0, n - 1, 5), rng.uniform(0.6, 1.4, 5)))
    for side in range(2):
        if rng.random() < 0.5:
            start = rng.integers(0, n - 4)
            hands[start : start + rng.integers(2, 12), side] = np.nan
    return body, hands, times


def make_views(body, hands, times, rng, aspect=ASPECT):
    """Các bản đặc trưng của một clip: VIEWS bản để train, cộng một bản chỉ giữ 1/3 số khung hình (~8 hình/giây, máy chậm)."""
    out = []
    for v in range(VIEWS):
        b, h, t = (body, hands, times) if v % 2 == 0 else (*mirror_clip(body, hands), times)
        if v >= 2:
            b, h, t = augment_clip(b, h, rng, aspect)
        out.append(clip_features(b, h, t, aspect))
    try:
        slow = clip_features(body[::3], hands[::3], times[::3], aspect)
    except ValueError:
        slow = np.zeros(NUM_BODY_FEATURES)  # quá ít khung hình để nhận → tính là sai
    out.append(slow)
    return np.array(out, dtype=np.float32)


def clip_views(args):
    xy, seed = args
    return make_views(*to_clip(xy), np.arange(len(xy), dtype=float), np.random.default_rng(seed))


def fit(F, words, hidden=HIDDEN, cols=slice(None), extra=None):
    """extra: (X, y) mẫu train thêm, đã là vector đặc trưng (vd góc quay khác)."""
    X = F[:, :VIEWS][:, :, cols]
    X, y = X.reshape(-1, X.shape[-1]), np.repeat(words, VIEWS)
    if extra is not None:
        X, y = np.concatenate([X, extra[0]]), np.concatenate([y, extra[1]])
    scaler = StandardScaler().fit(X)
    clf = MLPClassifier(hidden, alpha=1e-2, batch_size=256, max_iter=14, random_state=0)
    with warnings.catch_warnings():
        warnings.simplefilter("ignore", ConvergenceWarning)  # dừng sớm có chủ đích để không học thuộc
        clf.fit(np.clip(scaler.transform(X), -CLIP, CLIP), y)
    return scaler, clf


def unit(v):
    return v / np.maximum(np.linalg.norm(v, axis=-1, keepdims=True), 1e-9)


def embed(scaler, clf, X):
    h = np.clip((X - scaler.mean_) / scaler.scale_, -CLIP, CLIP)
    for w, b in zip(clf.coefs_[:-1], clf.intercepts_[:-1]):
        h = np.maximum(h @ w + b, 0)
    return unit(h)


def background(E, words):
    """Dấu vân tay trung bình của từng từ INCLUDE, làm nền để từ chối động tác chưa dạy."""
    return unit(np.stack([E[words == w].mean(axis=0) for w in np.unique(words)]))


# ---------------- Đánh giá ----------------

def column_sets():
    grid = np.arange(NUM_BODY_FEATURES).reshape(T, FRAME_DIM)
    mid = T // 2
    return {
        "1 tay, 1 khung hình (cách của app cũ)": grid[mid, POSE_DIM + HAND_DIM :],
        "2 tay, 1 khung hình": grid[mid, POSE_DIM:],
        "2 tay + thân, 1 khung hình": grid[mid],
        "chỉ thân, có chuyển động": grid[:, :POSE_DIM].ravel(),
        "2 tay, có chuyển động": grid[:, POSE_DIM:].ravel(),
        "2 tay + thân, có chuyển động": grid.ravel(),
    }


def eval_words(args):
    """Nhận đúng từ trong 262 từ, người ký chưa từng thấy."""
    name, fold = args
    F, words, signers = DATA
    cols, test = column_sets()[name], np.isin(signers, SIGNER_FOLDS[fold])
    scaler, clf = fit(F[~test], words[~test], (256,), cols)
    top = lambda v: np.argsort(-clf.predict_proba(np.clip(scaler.transform(F[test, v][:, cols]), -CLIP, CLIP)), axis=1)[:, :5]
    p, slow = clf.classes_[top(0)], clf.classes_[top(VIEWS)]
    y = words[test]
    return name, np.array([(p[:, 0] == y).sum(), (p == y[:, None]).any(1).sum(), (slow[:, 0] == y).sum(), test.sum()])


def eval_few_shot(fold):
    """Dạy từ MỚI cho người ký MỚI: cả từ lẫn người đều không có trong dữ liệu train bộ mã hoá.

    20 ký hiệu, k mẫu mỗi ký hiệu, của chính người đó (quay liền nhau) hoặc của một người khác.
    Mỗi dòng trả về: (nguồn mẫu, k, cách, nhận đúng, nhận đúng và không bị từ chối, nhận bừa khi
    ký hiệu đó CHƯA được dạy). Từ chối: động tác giống một từ nền hơn mọi ký hiệu đã dạy.
    """
    F, words, signers = DATA
    rng = np.random.default_rng(fold)
    names = np.unique(words)
    new_word = np.isin(words, names[np.random.default_rng(0).permutation(len(names)) % 4 == fold])
    new_signer = np.isin(signers, SIGNER_FOLDS[fold])
    keep = ~new_word & ~new_signer
    scaler, clf = fit(F[keep], words[keep])
    z = np.clip((F - scaler.mean_) / scaler.scale_, -CLIP, CLIP)
    old = z.reshape(*F.shape[:2], T, FRAME_DIM)[:, :, T // 2, POSE_DIM + HAND_DIM :]
    ways = {"1 tay, 1 khung hình": unit(old), "đặc trưng mới, không mã hoá": unit(z), "bộ mã hoá": embed(scaler, clf, F)}
    back = {n: background(E[keep, 0], words[keep]) for n, E in ways.items()}
    rows = []
    for signer in np.unique(signers[new_signer]):
        mine = np.flatnonzero(new_word & (signers == signer))
        for source in ("chính mình", "người khác"):
            for k in (1, 2, 3):
                taught = {}
                for w in np.unique(words[mine]):
                    takes = rng.permutation(mine[words[mine] == w])
                    if source == "chính mình":
                        if len(takes) > k:
                            taught[w] = takes[:k], takes[k:]
                        continue
                    other = np.flatnonzero((words == w) & (signers != signer))
                    if len(other):
                        other = other[signers[other] == rng.choice(np.unique(signers[other]))]
                        taught[w] = other[:k], takes
                if len(taught) < 20:
                    continue
                vocab = list(taught)
                for name, E in ways.items():
                    protos = np.stack([unit(E[taught[w][0], 0].mean(axis=0)) for w in vocab])
                    for wi, w in enumerate(vocab):
                        for q in taught[w][1]:
                            others = rng.permutation([i for i in range(len(vocab)) if i != wi])[:19]
                            for view, tag in ((0, ""), (VIEWS, " · máy chậm")):
                                if tag and name != "bộ mã hoá":
                                    continue
                                sim = protos @ E[q, view]
                                best, floor = sim[others].max(), (back[name] @ E[q, view]).max()
                                hit = sim[wi] > best
                                rows.append((source, k, name + tag, hit, hit and sim[wi] > floor, best > floor))
    return rows


def init(data):
    global DATA
    DATA = data


def evaluate(F, words, signers):
    with Pool(4, init, ((F, words, signers),)) as pool:
        few = pool.map_async(eval_few_shot, range(len(SIGNER_FOLDS)), chunksize=1)
        jobs = [(n, f) for n in column_sets() for f in range(len(SIGNER_FOLDS))]
        full = pool.map(eval_words, jobs, chunksize=1)
        few = few.get()
    print(f"\n== {len(set(words))} từ, người ký lạ ==\n{'':42}đúng ngay  trong 5   máy chậm (~8 hình/giây)")
    for name in column_sets():
        r = sum(v for n, v in full if n == name)
        print(f"{name:42}{r[0] / r[3]:8.1%} {r[1] / r[3]:8.1%} {r[2] / r[3]:8.1%}")
    rows = [r for fold in few for r in fold]
    print("\n== Dạy từ mới cho người mới, 20 ký hiệu ==\n(đúng / đúng và không bị từ chối / nhận bừa động tác chưa dạy)")
    for source in ("chính mình", "người khác"):
        for name in dict.fromkeys(r[2] for r in rows):
            for k in (1, 2, 3):
                r = np.array([x[3:] for x in rows if x[:3] == (source, k, name)], dtype=float)
                hit, accepted, false = r.mean(axis=0)
                print(f"mẫu của {source}, k={k}  {name:30}{hit:7.1%} {accepted:7.1%} {false:7.1%}   n={len(r)}")


# ---------------- Xuất ----------------

def quantize(w):
    """int8, mỗi cột (nơ-ron đích) một hệ số → file nhỏ gấp ~8 lần so với ghi số thập phân."""
    scale = np.abs(w).max(axis=0) / 127
    scale[scale == 0] = 1
    return np.round(w / scale).astype(np.int8), np.array([float(f"{s:.6g}") for s in scale])


def pack_layer(w, b):
    q, s = quantize(w)
    return {"in": w.shape[0], "out": w.shape[1], "weights_int8": base64.b64encode(q.tobytes()).decode(),
            "scale": s.tolist(), "bias": b.astype(float).round(5).tolist()}


def unpack_layer(v):
    w = np.frombuffer(base64.b64decode(v["weights_int8"]), np.int8).reshape(v["in"], v["out"]) * np.array(v["scale"])
    return w, np.array(v["bias"])


def export(scaler, clf, back, path, words=None):
    layers = [pack_layer(w, b) for w, b in zip(clf.coefs_, clf.intercepts_)]
    output = layers.pop()
    # id đổi khi model đổi → app biết phải mã hoá lại các mẫu người dùng đã lưu
    model_id = hashlib.sha256("".join(v["weights_int8"] for v in layers).encode()).hexdigest()[:12]
    model = {"id": model_id, "body_feature_version": BODY_FEATURE_VERSION, "clip": CLIP,
             "mean": scaler.mean_.round(5).tolist(), "scale": scaler.scale_.round(5).tolist(), "layers": layers,
             "background_int8": base64.b64encode(np.round(back * 127).astype(np.int8).tobytes()).decode()}
    if words:  # có tên từ → giữ cả lớp cuối để app nhận sẵn các từ này
        model |= {"words": words, "output": output}
    path.parent.mkdir(parents=True, exist_ok=True)
    path.write_text(json.dumps(model, ensure_ascii=False, separators=(",", ":")), encoding="utf-8")
    print(f"Đã xuất → {path} ({path.stat().st_size / 1024:.0f} KB)")


class JsonEncoder:
    """Chạy model đã xuất bằng numpy, giống BodyEncoder trong app."""

    def __init__(self, path):
        m = json.loads(Path(path).read_text(encoding="utf-8"))
        self.mean, self.scale, self.clip = np.array(m["mean"]), np.array(m["scale"]), m["clip"]
        self.layers = [unpack_layer(v) for v in m["layers"]]
        self.words = m.get("words")
        self.output = unpack_layer(m["output"]) if self.words else None
        back = np.frombuffer(base64.b64decode(m["background_int8"]), np.int8).reshape(-1, self.layers[-1][0].shape[1])
        self.background = unit(back.astype(float))

    def hidden(self, X):
        h = np.clip((X - self.mean) / self.scale, -self.clip, self.clip)
        for w, b in self.layers:
            h = np.maximum(h @ w + b, 0)
        return h

    def embed(self, X):
        return unit(self.hidden(X))

    def predict_proba(self, X):
        z = self.hidden(X) @ self.output[0] + self.output[1]
        e = np.exp(z - z.max(axis=-1, keepdims=True))
        return e / e.sum(axis=-1, keepdims=True)


def main():
    parser = argparse.ArgumentParser(description=__doc__, formatter_class=argparse.RawDescriptionHelpFormatter)
    parser.add_argument("--data", type=Path, default=ROOT / "data/body")
    parser.add_argument("--output", type=Path, default=ROOT / "data/body/body_encoder.json")
    parser.add_argument("--eval", action="store_true", help="chỉ đánh giá, không xuất model")
    args = parser.parse_args()

    xy, words, signers = load_data(args.data)
    print(f"{len(xy)} clip, {len(set(words))} từ, {len(set(signers))} người ký")
    with Pool() as pool:
        F = np.stack(pool.map(clip_views, zip(xy, range(len(xy))), chunksize=64))
    if args.eval:
        evaluate(F, words, signers)
        return
    scaler, clf = fit(F, words)
    export(scaler, clf, background(embed(scaler, clf, F[:, 0]), words), args.output)
    same = (embed(scaler, clf, F[:200, 0]) * JsonEncoder(args.output).embed(F[:200, 0])).sum(axis=1)
    print(f"Độ giống giữa bản gốc và bản nén int8: thấp nhất {same.min():.4f}")


if __name__ == "__main__":
    main()

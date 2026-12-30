"""Train model động tác trên từ vựng ngôn ngữ ký hiệu Việt Nam (Multi-VSL) và xuất cho app.

    python training/train_vsl.py --eval     # đánh giá với người ký lạ
    python training/train_vsl.py            # train trên toàn bộ dữ liệu, xuất app/src/assets/vsl_model.json

Dữ liệu tự tải về data/vsl/ (87.179 file, 3,9 GB; Hugging Face giới hạn ~10 file/giây nên mất vài giờ):
- khung xương DWPose ba góc quay (chính diện, trái, phải) của Multi-VSL (Dinh và cộng sự, WACV 2025), do Tri1 trích và đăng;
- bảng số → tên từ ở repo fossbk/AAGCN-VSL-Detection.
CHÚ Ý: cả hai nguồn KHÔNG có giấy phép rõ ràng. Xem training/REPORT_VSL.md trước khi phát hành.

Một mạng làm hai việc: lớp cuối nhận sẵn các từ dưới đây, còn lớp ẩn 128 số là "dấu vân tay" để nhận
ký hiệu người dùng tự dạy (app/src/lib/motion.ts).
"""

import argparse
import csv
import json
import re
import threading
import time
import urllib.parse
import urllib.request
from collections import Counter
from concurrent.futures import ThreadPoolExecutor
from multiprocessing import Pool
from pathlib import Path

import numpy as np

import train_body as tb

SKELETON_REPO = "https://huggingface.co/datasets/Tri1/Multi-VSL-front-skeleton/resolve/35288a82100ae44ffdf56cf5bd834cf75cbdcda2/"
SKELETON_LIST = "https://huggingface.co/api/datasets/Tri1/Multi-VSL-front-skeleton/revision/35288a82100ae44ffdf56cf5bd834cf75cbdcda2"
GLOSS_URL = "https://raw.githubusercontent.com/fossbk/AAGCN-VSL-Detection/fbce776834fffd1e84f60aa3b407c1bd0f49d76d/1_1000_label.csv"
ROOT = Path(__file__).resolve().parent.parent
MIN_CLIPS = 20  # bỏ các từ quá ít mẫu (lắc đầu, gật gù, hắt hơi: gần như không giơ tay)
# Vị trí của BODY_POINTS (mũi, vai T/P, khuỷu T/P, cổ tay T/P) trong 18 điểm thân kiểu OpenPose
OPENPOSE_BODY = [0, 5, 2, 6, 3, 7, 4]
LEFT_HAND, RIGHT_HAND = slice(86, 107), slice(107, 128)
NAME = re.compile(r"signer(\d+)_(center|left|right)_ord\d+_(\d+)\.npz$")
FOLDS = 4
AUTO_FILL_MARGIN = 8  # giống AUTO_FILL_MARGIN trong app/src/lib/motion.ts


def download(folder):
    folder.mkdir(parents=True, exist_ok=True)
    listing = json.loads(urllib.request.urlopen(SKELETON_LIST).read())
    todo = [f for f in (x["rfilename"] for x in listing["siblings"]) if f.endswith(".npz") and not (folder / Path(f).name).exists()]
    lock, slot = threading.Lock(), [time.time()]

    def fetch(name):
        for _ in range(8):
            with lock:  # 3.000 file mỗi 5 phút
                slot[0] = at = max(slot[0] + 0.105, time.time())
            time.sleep(max(0, at - time.time()))
            try:
                data = urllib.request.urlopen(SKELETON_REPO + urllib.parse.quote(name), timeout=40).read()
                (folder / Path(name).name).write_bytes(data)
                return
            except OSError:
                time.sleep(15)
        raise RuntimeError(f"không tải được {name}")

    if todo:
        print(f"Đang tải {len(todo)} file khung xương ...", flush=True)
        with ThreadPoolExecutor(24) as pool:
            list(pool.map(fetch, todo))


def clean_name(name):
    """'cũng vậy/cũng thế' → 'cũng vậy', 'họ (2 người) (đại từ)' → 'họ'."""
    return re.sub(r"\s+", " ", re.sub(r"\s*\([^)]*\)", "", name).split("/")[0]).strip()


def load_names(folder):
    """Số trong tên file → tên từ.

    Tác giả đánh số lệch nhau giữa các đợt cắt video (cut_video.py trong repo Etdihatthoc/VN_SIGN): đoạn
    401–700 dùng thẳng id, các đoạn khác là id − 1. Đã kiểm chứng bằng 72 video từ điển: 69 video trỏ đúng.
    """
    path = folder / "glosses.csv"
    if not path.exists():
        urllib.request.urlretrieve(GLOSS_URL, path)
    names = {}
    with path.open(encoding="utf-8-sig") as f:
        for row in csv.DictReader(f):
            i = int(row["id_label_in_documents"])
            names[i if 400 < i < 700 else i - 1] = clean_name(row["name"])
    return names


def clip_views(path):
    z = np.load(path, allow_pickle=False)
    xy, (width, height), fps = z["all_xy"].astype(float), z["frame_size"], max(float(z["fps"]), 1)
    frames = np.arange(len(xy))
    body = np.ascontiguousarray(xy[:, OPENPOSE_BODY])
    for v in body.reshape(len(xy), -1).T:
        ok = np.isfinite(v)
        if ok.sum() < 4:
            return None
        v[:] = np.interp(frames, frames[ok], v[ok])
    hands = np.stack([xy[:, LEFT_HAND], xy[:, RIGHT_HAND]], axis=1)
    hands[~np.isfinite(hands).all(axis=(2, 3))] = np.nan
    rng, times = np.random.default_rng(sum(path.name.encode())), frames * 1000 / fps
    try:
        if NAME.search(path.name)[2] != "center":  # góc nghiêng: chỉ bản gốc và bản lật gương cho nhẹ
            pair = (body, hands), tb.mirror_clip(body, hands)
            return np.array([tb.clip_features(b, h, times, width / height) for b, h in pair], dtype=np.float32)
        return tb.make_views(body, hands, times, rng, width / height)
    except ValueError:
        return None


def load_data(folder):
    """Hai phần: góc chính diện và góc nghiêng, mỗi phần gồm (đặc trưng, từ, người ký)."""
    names, parts, known = load_names(folder), [], None
    for cache, front in ((folder / "features.npz", True), (folder / "features_side.npz", False)):
        if not cache.exists():
            download(folder / "skeleton")
            paths = sorted(p for p in (folder / "skeleton").glob("*.npz") if (NAME.search(p.name)[2] == "center") == front)
            with Pool() as pool:
                views = pool.map(clip_views, paths, chunksize=64)
            ids = [NAME.search(p.name).groups() for p, v in zip(paths, views) if v is not None]
            np.savez(cache, F=np.stack([v for v in views if v is not None]),
                     signer=[int(i[0]) for i in ids], label=[int(i[2]) for i in ids])
        z = np.load(cache, allow_pickle=False)
        words = np.array([names.get(int(i), "") for i in z["label"]])
        if front:
            known = [w for w, n in Counter(words).items() if w and n >= MIN_CLIPS]
        keep = np.isin(words, known)
        parts.append((z["F"][keep], words[keep], z["signer"][keep]))
    return parts


def fit(front, side, keep_front, keep_side):
    (F, words, _), (G, side_words, _) = front, side
    X = G[keep_side]
    return tb.fit(F[keep_front], words[keep_front], extra=(X.reshape(-1, X.shape[-1]), np.repeat(side_words[keep_side], X.shape[1])))


def is_sure(p):
    """Từ đứng đầu bỏ xa từ thứ hai → app tự điền, không cần hỏi."""
    top = np.sort(p, axis=1)[:, -2:]
    return np.log(top[:, 1] / np.maximum(top[:, 0], 1e-300)) >= AUTO_FILL_MARGIN


def evaluate(front, side):
    (F, words, signers), (G, side_words, side_signers) = front, side
    predict = lambda m, X: m[1].predict_proba(np.clip((X - m[0].mean_) / m[0].scale_, -tb.CLIP, tb.CLIP))
    rows = []
    for fold in range(FOLDS):
        test, side_test = signers % FOLDS == fold, side_signers % FOLDS == fold
        model = fit(front, side, ~test, ~side_test)
        for name, X, y in (("chính diện", F[test, 0], words[test]), ("máy chậm (1/3 số hình)", F[test, tb.VIEWS], words[test]),
                           ("đứng nghiêng", G[side_test, 0], side_words[side_test])):
            p = predict(model, X)
            hit = model[1].classes_[np.argsort(-p, axis=1)[:, :5]] == y[:, None]
            sure = is_sure(p)
            rows.append((name, np.array([len(hit), hit[:, 0].sum(), hit[:, :3].sum(), hit.sum(), sure.sum(), hit[sure, 0].sum()])))
        print(f"  xong lượt {fold + 1}/{FOLDS}", flush=True)
    print(f"\n== {len(set(words))} từ, người ký lạ ==")
    for name in dict.fromkeys(n for n, _ in rows):
        n, a, b, c, sure, right = sum(v for k, v in rows if k == name)
        print(f"{name:24} đúng ngay {a / n:.1%} · trong 3: {b / n:.1%} · trong 5: {c / n:.1%} · "
              f"tự điền {sure / n:.0%} số lần, đúng {right / sure:.1%}")

    new_words = np.unique(words)[::10]  # 1/10 số từ để thử "chưa học" và "dạy từ mới"
    test, new = signers % FOLDS == 0, np.isin(words, new_words)
    scaler, clf = fit(front, side, ~test & ~new, (side_signers % FOLDS != 0) & ~np.isin(side_words, new_words))
    print(f"\nTừ CHƯA học mà app vẫn tự điền (sai): {is_sure(predict((scaler, clf), F[test & new, 0])).mean():.1%}")
    query, support = tb.embed(scaler, clf, F[test & new, 0]), tb.embed(scaler, clf, F[~test & new, 0])
    rng = np.random.default_rng(0)
    print(f"\n== Dạy từ mới: chọn trong {len(new_words)} từ, mẫu của người khác ==")
    for k in (1, 3, 10):
        protos = [support[rng.permutation(np.flatnonzero(words[~test & new] == w))[:k]].mean(axis=0) for w in new_words]
        print(f"mẫu từ {k:2} người: {(new_words[(query @ tb.unit(np.stack(protos)).T).argmax(axis=1)] == words[test & new]).mean():.1%}")


def main():
    parser = argparse.ArgumentParser(description=__doc__, formatter_class=argparse.RawDescriptionHelpFormatter)
    parser.add_argument("--data", type=Path, default=ROOT / "data/vsl")
    parser.add_argument("--output", type=Path, default=ROOT / "app/src/assets/vsl_model.json")
    parser.add_argument("--eval", action="store_true", help="chỉ đánh giá, không xuất model")
    args = parser.parse_args()
    front, side = load_data(args.data)
    F, words, signers = front
    print(f"{len(F)} clip chính diện, {len(side[0])} clip nghiêng, {len(set(words))} từ, {len(set(signers))} người ký", flush=True)
    if args.eval:
        evaluate(front, side)
        return
    scaler, clf = fit(front, side, slice(None), slice(None))
    tb.export(scaler, clf, tb.background(tb.embed(scaler, clf, F[:, 0]), words), args.output, clf.classes_.tolist())
    X = F[:: max(1, len(F) // 500), 0]
    a = clf.classes_[clf.predict_proba(np.clip((X - scaler.mean_) / scaler.scale_, -tb.CLIP, tb.CLIP)).argmax(axis=1)]
    b = clf.classes_[tb.JsonEncoder(args.output).predict_proba(X).argmax(axis=1)]
    print(f"Bản nén int8 cho cùng kết quả ở {(a == b).mean():.1%} số clip")


if __name__ == "__main__":
    main()

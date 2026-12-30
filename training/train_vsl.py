"""Train model động tác trên từ vựng ngôn ngữ ký hiệu Việt Nam (Multi-VSL) và xuất cho app.

    python training/train_vsl.py --eval     # đánh giá với người ký lạ
    python training/train_vsl.py            # train trên toàn bộ dữ liệu, xuất mobile/src/assets/vsl_model.json

Dữ liệu tự tải về data/vsl/ (28.406 file, 1,3 GB; Hugging Face giới hạn ~10 file/giây nên mất ~50 phút):
- khung xương DWPose góc chính diện của Multi-VSL (Dinh và cộng sự, WACV 2025), do Tri1 trích và đăng;
- bảng số → tên từ ở repo fossbk/AAGCN-VSL-Detection.
CHÚ Ý: cả hai nguồn KHÔNG có giấy phép rõ ràng. Xem training/REPORT_VSL.md trước khi phát hành.

Một mạng làm hai việc: lớp cuối nhận sẵn các từ dưới đây, còn lớp ẩn 128 số là "dấu vân tay" để nhận
ký hiệu người dùng tự dạy (mobile/src/lib/motion.ts).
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
NAME = re.compile(r"signer(\d+)_center_ord\d+_(\d+)\.npz$")
FOLDS = 4
AUTO_FILL_MARGIN = 8  # giống AUTO_FILL_MARGIN trong mobile/src/lib/motion.ts


def download(folder):
    folder.mkdir(parents=True, exist_ok=True)
    listing = json.loads(urllib.request.urlopen(SKELETON_LIST).read())
    todo = [f for f in (x["rfilename"] for x in listing["siblings"]) if f.startswith("data/") and not (folder / Path(f).name).exists()]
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
    rng = np.random.default_rng(sum(path.name.encode()))
    try:
        return tb.make_views(body, hands, frames * 1000 / fps, rng, width / height)
    except ValueError:
        return None


def load_data(folder):
    cache = folder / "features.npz"
    if not cache.exists():
        download(folder / "skeleton")
        paths = sorted((folder / "skeleton").glob("*.npz"))
        with Pool() as pool:
            views = pool.map(clip_views, paths, chunksize=64)
        ids = [NAME.search(p.name).groups() for p, v in zip(paths, views) if v is not None]
        np.savez(cache, F=np.stack([v for v in views if v is not None]),
                 signer=[int(s) for s, _ in ids], label=[int(w) for _, w in ids])
    z = np.load(cache, allow_pickle=False)
    names = load_names(folder)
    words = np.array([names.get(int(i), "") for i in z["label"]])
    count = Counter(words)
    keep = np.array([w != "" and count[w] >= MIN_CLIPS for w in words])
    return z["F"][keep], words[keep], z["signer"][keep]


def is_sure(p):
    """Từ đứng đầu bỏ xa từ thứ hai → app tự điền, không cần hỏi."""
    top = np.sort(p, axis=1)[:, -2:]
    return np.log(top[:, 1] / np.maximum(top[:, 0], 1e-300)) >= AUTO_FILL_MARGIN


def evaluate(F, words, signers):
    rows, new = [], np.isin(words, np.unique(words)[::10])  # 1/10 số từ để thử "dạy từ mới"
    for fold in range(FOLDS):
        test = signers % FOLDS == fold
        scaler, clf = tb.fit(F[~test], words[~test])
        for view in (0, tb.VIEWS):
            p = clf.predict_proba(np.clip((F[test, view] - scaler.mean_) / scaler.scale_, -tb.CLIP, tb.CLIP))
            hit = clf.classes_[np.argsort(-p, axis=1)[:, :5]] == words[test][:, None]
            sure = is_sure(p)
            rows.append((view, len(hit), hit[:, 0].sum(), hit[:, :3].sum(), hit.sum(), sure.sum(), hit[sure, 0].sum()))
        print(f"  xong lượt {fold + 1}/{FOLDS}", flush=True)
    print(f"\n== {len(set(words))} từ, người ký lạ ==")
    for view, name in ((0, "bình thường"), (tb.VIEWS, "máy chậm (1/3 số hình)")):
        n, a, b, c, sure, right = np.sum([r[1:] for r in rows if r[0] == view], axis=0)
        print(f"{name:24} đúng ngay {a / n:.1%} · trong 3: {b / n:.1%} · trong 5: {c / n:.1%} · "
              f"tự điền {sure / n:.0%} số lần, đúng {right / sure:.1%}")

    test = signers % FOLDS == 0
    scaler, clf = tb.fit(F[~test & ~new], words[~test & ~new])
    p = clf.predict_proba(np.clip((F[test & new, 0] - scaler.mean_) / scaler.scale_, -tb.CLIP, tb.CLIP))
    print(f"Từ CHƯA học mà app vẫn tự điền (sai): {is_sure(p).mean():.1%}")
    query, support = tb.embed(scaler, clf, F[test & new, 0]), tb.embed(scaler, clf, F[~test & new, 0])
    vocab, rng = np.unique(words[new]), np.random.default_rng(0)
    print(f"\n== Dạy từ mới: chọn trong {len(vocab)} từ, mẫu của người khác ==")
    for k in (1, 3, 10):
        protos = [support[rng.permutation(np.flatnonzero(words[~test & new] == w))[:k]].mean(axis=0) for w in vocab]
        print(f"mẫu từ {k:2} người: {(vocab[(query @ tb.unit(np.stack(protos)).T).argmax(axis=1)] == words[test & new]).mean():.1%}")


def main():
    parser = argparse.ArgumentParser(description=__doc__, formatter_class=argparse.RawDescriptionHelpFormatter)
    parser.add_argument("--data", type=Path, default=ROOT / "data/vsl")
    parser.add_argument("--output", type=Path, default=ROOT / "mobile/src/assets/vsl_model.json")
    parser.add_argument("--eval", action="store_true", help="chỉ đánh giá, không xuất model")
    args = parser.parse_args()
    F, words, signers = load_data(args.data)
    print(f"{len(F)} clip, {len(set(words))} từ, {len(set(signers))} người ký", flush=True)
    if args.eval:
        evaluate(F, words, signers)
        return
    scaler, clf = tb.fit(F, words)
    tb.export(scaler, clf, tb.background(tb.embed(scaler, clf, F[:, 0]), words), args.output, clf.classes_.tolist())
    X = F[:: max(1, len(F) // 500), 0]
    a = clf.classes_[clf.predict_proba(np.clip((X - scaler.mean_) / scaler.scale_, -tb.CLIP, tb.CLIP)).argmax(axis=1)]
    b = clf.classes_[tb.JsonEncoder(args.output).predict_proba(X).argmax(axis=1)]
    print(f"Bản nén int8 cho cùng kết quả ở {(a == b).mean():.1%} số clip")


if __name__ == "__main__":
    main()

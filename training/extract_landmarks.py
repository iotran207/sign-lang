"""Trích landmark bàn tay từ thư mục ảnh và lưu thành CSV đặc trưng.

Cấu trúc đầu vào: <thư mục>/<nhãn>/*.jpg  (ví dụ asl_alphabet_train/A/A1.jpg)

    python training/extract_landmarks.py --input asl_alphabet_train --output data/landmarks.csv

Thư mục có tên trong --skip (mặc định: nothing, space, del) bị bỏ qua.
Ảnh không thấy bàn tay sẽ bị bỏ qua và được đếm trong thống kê cuối.
"""

import argparse
import csv
import random
import sys
import urllib.request
from collections import Counter
from concurrent.futures import ProcessPoolExecutor
from pathlib import Path

import mediapipe as mp
import numpy as np
from PIL import Image, ImageOps
from mediapipe.tasks.python import BaseOptions
from mediapipe.tasks.python import vision

sys.path.insert(0, str(Path(__file__).resolve().parent))
from features import NUM_FEATURES, normalize_landmarks  # noqa: E402

MODEL_URL = (
    "https://storage.googleapis.com/mediapipe-models/hand_landmarker/"
    "hand_landmarker/float16/1/hand_landmarker.task"
)
MODEL_PATH = Path(__file__).resolve().parent / "hand_landmarker.task"
IMAGE_EXTS = {".jpg", ".jpeg", ".png", ".bmp", ".webp"}
MAX_SIDE = 1280  # ảnh lớn hơn được thu nhỏ trước khi dò tay (giữ nguyên tỉ lệ khung hình)


def ensure_model():
    if not MODEL_PATH.exists():
        print(f"Đang tải {MODEL_URL} ...")
        urllib.request.urlretrieve(MODEL_URL, MODEL_PATH)
    return MODEL_PATH


def create_landmarker():
    options = vision.HandLandmarkerOptions(
        base_options=BaseOptions(model_asset_path=str(ensure_model())),
        running_mode=vision.RunningMode.IMAGE,
        num_hands=1,
        min_hand_detection_confidence=0.3,
    )
    return vision.HandLandmarker.create_from_options(options)


def load_image(path):
    with Image.open(path) as im:
        im = ImageOps.exif_transpose(im).convert("RGB")
        if max(im.size) > MAX_SIDE:
            im.thumbnail((MAX_SIDE, MAX_SIDE))
        return mp.Image(image_format=mp.ImageFormat.SRGB, data=np.ascontiguousarray(np.asarray(im)))


def features_from_image(landmarker, path):
    image = load_image(path)
    result = landmarker.detect(image)
    if not result.hand_landmarks:
        return None
    points = [(p.x, p.y, p.z) for p in result.hand_landmarks[0]]
    is_left = result.handedness[0][0].category_name == "Left"
    return normalize_landmarks(points, image.width / image.height, is_left)


def extract_class(args):
    """Trích đặc trưng cho một thư mục nhãn; chạy trong tiến trình con."""
    class_dir, images = args
    rows, skipped = [], 0
    with create_landmarker() as landmarker:
        for path in images:
            try:
                feats = features_from_image(landmarker, path)
            except (ValueError, RuntimeError):
                feats = None
            if feats is None:
                skipped += 1
                continue
            rows.append([f"{v:.6f}" for v in feats] + [class_dir.name])
    return class_dir.name, rows, skipped


def main():
    parser = argparse.ArgumentParser(description=__doc__, formatter_class=argparse.RawDescriptionHelpFormatter)
    parser.add_argument("--input", required=True, help="thư mục chứa các thư mục con theo nhãn")
    parser.add_argument("--output", default="data/landmarks.csv")
    parser.add_argument("--skip", nargs="*", default=["nothing", "space", "del"])
    parser.add_argument("--max-per-class", type=int, default=0, help="0 = lấy tất cả")
    parser.add_argument("--recursive", action="store_true", help="tìm ảnh cả trong thư mục con của mỗi nhãn")
    parser.add_argument("--seed", type=int, default=0, help="lấy ngẫu nhiên khi giới hạn số ảnh (thay vì lấy N ảnh đầu)")
    parser.add_argument("--workers", type=int, default=1, help="số tiến trình chạy song song")
    args = parser.parse_args()

    root = Path(args.input)
    class_dirs = sorted(d for d in root.iterdir() if d.is_dir() and not d.name.startswith(".") and d.name not in args.skip)
    if not class_dirs:
        sys.exit(f"Không tìm thấy thư mục nhãn nào trong {root}")

    jobs = []
    for class_dir in class_dirs:
        files = class_dir.rglob("*") if args.recursive else class_dir.iterdir()
        images = sorted(p for p in files if p.suffix.lower() in IMAGE_EXTS)
        if args.max_per_class and len(images) > args.max_per_class:
            if args.seed:
                images = sorted(random.Random(args.seed).sample(images, args.max_per_class))
            else:
                images = images[: args.max_per_class]
        jobs.append((class_dir, images))

    ensure_model()
    out = Path(args.output)
    out.parent.mkdir(parents=True, exist_ok=True)
    kept, skipped = Counter(), Counter()
    with out.open("w", newline="") as f, ProcessPoolExecutor(max(1, args.workers)) as pool:
        writer = csv.writer(f)
        writer.writerow([f"f{i}" for i in range(NUM_FEATURES)] + ["label"])
        for name, rows, n_skipped in pool.map(extract_class, jobs):
            writer.writerows(rows)
            kept[name] += len(rows)
            skipped[name] += n_skipped
            print(f"{name}: {kept[name]} mẫu, bỏ {skipped[name]} ảnh không thấy tay", flush=True)

    print(f"Xong: {sum(kept.values())} mẫu, bỏ {sum(skipped.values())} ảnh → {out}")


if __name__ == "__main__":
    main()

"""Trích landmark bàn tay từ thư mục ảnh và lưu thành CSV đặc trưng.

Cấu trúc đầu vào: <thư mục>/<nhãn>/*.jpg  (ví dụ asl_alphabet_train/A/A1.jpg)

    python training/extract_landmarks.py --input asl_alphabet_train --output data/landmarks.csv

Thư mục có tên trong --skip (mặc định: nothing, space, del) bị bỏ qua.
Ảnh không thấy bàn tay sẽ bị bỏ qua và được đếm trong thống kê cuối.
"""

import argparse
import csv
import sys
import urllib.request
from collections import Counter
from pathlib import Path

import mediapipe as mp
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


def features_from_image(landmarker, path):
    image = mp.Image.create_from_file(str(path))
    result = landmarker.detect(image)
    if not result.hand_landmarks:
        return None
    points = [(p.x, p.y, p.z) for p in result.hand_landmarks[0]]
    is_left = result.handedness[0][0].category_name == "Left"
    return normalize_landmarks(points, image.width / image.height, is_left)


def main():
    parser = argparse.ArgumentParser(description=__doc__, formatter_class=argparse.RawDescriptionHelpFormatter)
    parser.add_argument("--input", required=True, help="thư mục chứa các thư mục con theo nhãn")
    parser.add_argument("--output", default="data/landmarks.csv")
    parser.add_argument("--skip", nargs="*", default=["nothing", "space", "del"])
    parser.add_argument("--max-per-class", type=int, default=0, help="0 = lấy tất cả")
    args = parser.parse_args()

    root = Path(args.input)
    class_dirs = sorted(d for d in root.iterdir() if d.is_dir() and d.name not in args.skip)
    if not class_dirs:
        sys.exit(f"Không tìm thấy thư mục nhãn nào trong {root}")

    out = Path(args.output)
    out.parent.mkdir(parents=True, exist_ok=True)
    kept, skipped = Counter(), Counter()
    with create_landmarker() as landmarker, out.open("w", newline="") as f:
        writer = csv.writer(f)
        writer.writerow([f"f{i}" for i in range(NUM_FEATURES)] + ["label"])
        for class_dir in class_dirs:
            images = sorted(p for p in class_dir.iterdir() if p.suffix.lower() in IMAGE_EXTS)
            if args.max_per_class:
                images = images[: args.max_per_class]
            for path in images:
                try:
                    feats = features_from_image(landmarker, path)
                except ValueError:
                    feats = None
                if feats is None:
                    skipped[class_dir.name] += 1
                    continue
                writer.writerow([f"{v:.6f}" for v in feats] + [class_dir.name])
                kept[class_dir.name] += 1
            print(f"{class_dir.name}: {kept[class_dir.name]} mẫu, bỏ {skipped[class_dir.name]} ảnh không thấy tay")

    print(f"Xong: {sum(kept.values())} mẫu, bỏ {sum(skipped.values())} ảnh → {out}")


if __name__ == "__main__":
    main()

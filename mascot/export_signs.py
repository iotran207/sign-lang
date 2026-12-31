"""Đóng gói chuyển động ký của linh vật cho app: app/src/assets/signs.json.

    python mascot/export_signs.py "chào=chao.mp4" "xin lỗi=xin-loi.mp4" …

Các bước: trích chuyển động từ video (extract_motion.py) → gắn vào dáng linh vật (retarget.html) → tách hai tay cho khỏi
xuyên nhau (contact.py) → cho model nhận diện đọc lại. Từ nào không lọt vào 3 từ giống nhất thì bỏ, thà thiếu còn hơn ký sai.
"""
import base64
import json
import os
import subprocess
import sys
from multiprocessing import Pool
from pathlib import Path

import numpy as np
from scipy.ndimage import gaussian_filter1d

ROOT = Path(__file__).resolve().parent
sys.path.insert(0, str(ROOT.parent / "training"))
import contact  # noqa: E402
import train_body as tb  # noqa: E402
from body_features import clip_features  # noqa: E402
from export_app import LIFT, SCALE, SHOULDER  # noqa: E402

BUILD, OUT = ROOT / "build", ROOT.parent / "app/src/assets/signs.json"
KEEP_RANK, STEP, UNIT = 3, 2, 1 / 4000  # 30 → 15 hình/giây; số nguyên 16 bit → đơn vị của app
UPPER_LEN, FORE_LEN = 0.68, 0.64  # độ dài cánh tay, cẳng tay
EDGE = 2.0  # ngón tay không ra khỏi khung hình
REACH = 1.42  # tay linh vật ngắn: vươn xa hơn thì kéo cả bàn tay lại, kẻo cánh tay bị kéo giãn
RAISED = -0.72  # cổ tay cao hơn mức này (đơn vị lúc nặn) là đang ký; bỏ đoạn giơ lên, hạ xuống ở hai đầu


def person(p):
    """Toạ độ linh vật → toạ độ người ký (ngược với map() trong retarget.html), để model đọc lại."""
    y = np.interp(p[..., 1], [-1.65, -0.72, -0.3, -0.02, 0.2, 0.6, 1.1, 1.75], [-2, -1.05, -0.55, 0, 0.35, 0.72, 1.1, 1.7])
    u = np.clip((y - 0.05) / 0.4, 0, 1)
    high, ax = u * u * (3 - 2 * u), np.abs(p[..., 0])
    face = np.where(ax < 0.75, ax * 0.33 / 0.75, 0.33 + (ax - 0.75) / 1.05)
    return np.stack([np.sign(p[..., 0]) * (ax / 1.3 * (1 - high) + face * high), -y], -1)


def rank(model, hands, elbows, body, word):
    b = np.zeros((len(hands), 7, 2))
    b[:, 0], b[:, 1], b[:, 2] = [0, -0.72], [0.5, 0], [-0.5, 0]
    b[:, 3:5], b[:, 5:7] = person(elbows), person(hands[:, :, 0])
    h = b[:, 5:7][:, :, None] + (hands[..., :2] - hands[:, :, :1, :2]) * [1, -1] / 1.02
    idle = body[:, 5:7, 1] > 1.2
    for s in (0, 1):
        b[idle[:, s], 5 + s] = [0.62 * (1 - 2 * s), 1.6]
    h[idle] = np.nan
    q = model.predict_proba(clip_features(b, h, np.arange(len(b)) * 33.0, 1)[None])[0]
    return int((q > q[list(model.words).index(word)]).sum()) + 1


def fit_arm(hand, elbow, shoulder):
    """Kéo bàn tay (sửa tại chỗ) vào trong tầm với, rồi đặt lại khuỷu theo độ dài xương cố định, vẫn chĩa về phía khuỷu cũ."""
    far = hand[:, 0] - shoulder
    length = np.linalg.norm(far, axis=1, keepdims=True)
    hand -= (far * np.clip(1 - REACH / length, 0, None))[:, None]
    over = np.clip(np.abs(hand[..., 0]).max(1) - EDGE, 0, None)
    hand[..., 0] -= (np.sign(hand[:, 0, 0]) * over)[:, None]

    way = hand[:, 0] - shoulder
    d = np.linalg.norm(way, axis=1, keepdims=True)
    way /= d
    stretch = np.maximum(1, d / (UPPER_LEN + FORE_LEN - 0.02))
    upper, fore = UPPER_LEN * stretch, FORE_LEN * stretch
    along = np.clip((upper**2 - fore**2 + d**2) / (2 * d), -upper, upper)
    pole = elbow - shoulder
    pole -= way * (pole * way).sum(1, keepdims=True)
    pole /= np.linalg.norm(pole, axis=1, keepdims=True) + 1e-9
    new = shoulder + way * along + pole * np.sqrt(np.maximum(upper**2 - along**2, 0))
    # Khuỷu lọt vào trong thân thì đẩy ngang ra
    inside = (new[:, 0] / 0.98) ** 2 + ((new[:, 1] + 0.5) / 0.95) ** 2 + (new[:, 2] / 0.94) ** 2
    push = np.where(inside < 1, 1 / np.sqrt(np.maximum(inside, 0.2)), 1)
    new[:, [0, 2]] *= push[:, None]
    return gaussian_filter1d(new, 1.5, axis=0)


def one(args):
    word, hands, elbows, body, labels, model = args
    contact.resolve(hands, body, labels, auto=True)
    for side, s in enumerate((1, -1)):
        elbows[:, side] = fit_arm(hands[:, side], elbows[:, side], SHOULDER * [s, 1, 1])
    mine = np.array([l == word for l in labels])
    hands, elbows, body = hands[mine], elbows[mine], body[mine]
    # Buông tay giữa chừng lâu hơn 1/3 giây là video có nhiều đoạn: giữ đoạn nào model đọc đúng nhất
    up = np.flatnonzero((hands[:, :, 0, 1] > RAISED).any(1))
    if not len(up) or word not in model.words:
        return word, 999, None
    runs = [q for q in np.split(up, np.flatnonzero(np.diff(up) > 10) + 1) if len(q) >= 12] or [up]
    options = [(rank(model, hands[c], elbows[c], body[c], word), -(c.stop - c.start), c) for c in (slice(max(0, q[0] - 6), q[-1] + 7) for q in runs)]
    if len(runs) > 1:
        options.append((rank(model, hands, elbows, body, word), 0, slice(None)))
    place, _, chosen = min(options, key=lambda o: o[:2])
    hands, elbows = hands[chosen], elbows[chosen]
    up = np.flatnonzero((hands[:, :, 0, 1] > RAISED).any(1))
    cut = slice(max(0, up[0] - 1), up[-1] + 2)
    both = np.concatenate([elbows[:, :, None], hands], 2)[cut][::STEP]  # [khung, bên, khuỷu + 21 điểm, xyz]
    if len(runs) > 1:
        print(f"{word}: {len(runs)} đoạn, giữ {'cả video' if chosen == slice(None) else 'một đoạn'} (hạng {place})", flush=True)
    return word, place, both[:, ::-1]  # bên 0 của app là x < 0


def main():
    if len(sys.argv) > 1:
        subprocess.run([sys.executable, str(ROOT / "extract_motion.py"), *sys.argv[1:]], check=True)
    subprocess.run(["node", str(ROOT / "render.mjs"), "joints"], env={**os.environ, "PAGE": "retarget.html"}, check=True)
    joints, motion = json.loads((BUILD / "joints.json").read_text()), json.loads((BUILD / "motion.json").read_text(encoding="utf-8"))
    labels, body = motion["label"], np.array(motion["body"])
    hands, elbows = np.array([j["P"] for j in joints]), np.array([j["E"] for j in joints])
    model = tb.JsonEncoder(str(ROOT.parent / "app/src/assets/vsl_model.json"))
    jobs = []
    for word in dict.fromkeys(l for l in labels if l):
        at = [i for i, l in enumerate(labels) if l == word]
        a, z = max(0, at[0] - 6), min(len(labels), at[-1] + 7)
        jobs.append((word, hands[a:z], elbows[a:z], body[a:z], [l if l == word else "" for l in labels[a:z]], model))
    with Pool() as pool:
        done = pool.map(one, jobs, chunksize=1)
    signs = {}
    for word, place, frames in sorted(done, key=lambda d: d[0]):
        if place <= KEEP_RANK:
            data = np.round((frames * SCALE + [0, LIFT, 0]) / UNIT).astype("<i2")
            signs[word] = base64.b64encode(data.tobytes()).decode()
    OUT.write_text(json.dumps({"fps": 30 / STEP, "unit": UNIT, "signs": signs}, ensure_ascii=False, separators=(",", ":")), encoding="utf-8")
    print(f"giữ {len(signs)}/{len(done)} từ, {OUT.stat().st_size // 1024} KB → {OUT}")
    print("bỏ:", ", ".join(f"{w} (hạng {p})" for w, p, _ in done if p > KEEP_RANK))


if __name__ == "__main__":
    main()

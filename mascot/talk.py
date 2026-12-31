"""Ghép tiếng vào video ký: xếp từng câu vào đúng lúc ký, tính độ mở miệng theo độ to của tiếng.

    python mascot/talk.py ten=giong.mp3:cau.json [ten2=…]

cau.json: [[bắt đầu, kết thúc, "câu"], …] tính bằng giây trong file tiếng. AT là khung hình bắt đầu ký của từng câu;
muốn đặt khác thì thêm hai số vào mỗi câu: khung hiện chữ, khung bắt đầu nói. build/frames.json (nếu có) là thứ tự khung hình.
Ghi build/talk.json (cho scene.html) và build/<tên>.wav (đã xếp đúng chỗ).
"""
import json
import subprocess
import sys
import wave
from pathlib import Path

import numpy as np

BUILD = Path(__file__).resolve().parent / "build"
FPS, RATE = 30, 44100
AT, SAY = [0, 149, 218], [24, 153, 224]  # khung bắt đầu hiện chữ và khung bắt đầu nói (câu mẫu)
TAIL = 24


def main():
    total = len(json.loads((BUILD / "motion.json").read_text(encoding="utf-8"))["label"])
    order = BUILD / "frames.json"
    frames = json.loads(order.read_text()) if order.exists() else list(range(total))
    total = len(frames)
    out = {}
    for arg in sys.argv[1:]:
        name, files = arg.split("=", 1)
        sound, segments = files.rsplit(":", 1)
        raw = subprocess.run(["ffmpeg", "-v", "error", "-i", sound, "-ac", "1", "-ar", str(RATE), "-f", "f32le", "-"], capture_output=True, check=True).stdout
        voice, track = np.frombuffer(raw, "f4"), np.zeros((total + TAIL) * RATE // FPS, "f4")
        text = [""] * total
        lines = json.loads(Path(segments).read_text(encoding="utf-8"))
        at = [q[3] if len(q) > 3 else AT[k] for k, q in enumerate(lines)]
        for k, (a, b, words, *place) in enumerate(lines):
            piece = voice[int(max(0, a - 0.05) * RATE) : int((b + 0.18) * RATE)].copy()
            fade = int(0.03 * RATE)
            piece[:fade] *= np.linspace(0, 1, fade)
            piece[-fade:] *= np.linspace(1, 0, fade)
            start = (place[1] if place else SAY[k]) * RATE // FPS
            track[start : start + len(piece)] += piece[: len(track) - start]
            for i in range(at[k], at[k + 1] if k + 1 < len(at) else total):
                text[i] = words
        step = RATE // FPS
        loud = np.sqrt((track[: total * step].reshape(total, step) ** 2).mean(1))
        loud = np.convolve(loud, [0.2, 0.6, 0.2], "same")
        out[name] = {"open": np.clip(loud / np.percentile(loud[loud > 0.01], 85), 0, 1).round(3).tolist(), "text": text, "frames": frames}
        with wave.open(str(BUILD / f"{name}.wav"), "wb") as w:
            w.setparams((1, 2, RATE, 0, "NONE", ""))
            w.writeframes((np.clip(track, -1, 1) * 32767).astype("<i2").tobytes())
    (BUILD / "talk.json").write_text(json.dumps(out, ensure_ascii=False), encoding="utf-8")


if __name__ == "__main__":
    main()

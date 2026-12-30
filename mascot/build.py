"""Dựng video linh vật từ build/motion.json (chưa có thì dùng câu mẫu).

    python mascot/build.py              # cả video, vài phút → mascot/build/linh-vat.mp4
    python mascot/build.py --preview    # chỉ vài khung hình → mascot/build/f/*.jpg
"""
import json
import os
import shutil
import subprocess
import sys
from pathlib import Path

ROOT = Path(__file__).resolve().parent
BUILD = ROOT / "build"
WORKERS = 4


def node(page, *args):
    return subprocess.Popen(["node", str(ROOT / "render.mjs"), *args], env={**os.environ, "PAGE": page})


def wait(*procs):
    if any([p.wait() for p in procs]):
        sys.exit("Dựng hình bị lỗi, xem thông báo ở trên")


def python(script, *args):
    subprocess.run([sys.executable, "-X", "utf8", str(ROOT / script), *args], check=True)


def main():
    BUILD.mkdir(exist_ok=True)
    if not (BUILD / "motion.json").exists():
        shutil.copy(ROOT / "sample_motion.json", BUILD / "motion.json")
    total = len(json.loads((BUILD / "motion.json").read_text(encoding="utf-8"))["label"])
    for folder in ("f", "m"):
        shutil.rmtree(BUILD / folder, ignore_errors=True)
    wait(node("retarget.html", "joints"))
    python("contact.py")
    python("check_signs.py")
    if "--preview" in sys.argv:
        frames = ",".join(str(round(total * k / 8)) for k in range(1, 8))
        python("sculpt.py", frames)
        wait(node("scene.html", "test", frames))
        return
    python("sculpt.py")
    wait(*(node("scene.html", f"{k}/{WORKERS}") for k in range(WORKERS)))
    out = BUILD / "linh-vat.mp4"
    subprocess.run(["ffmpeg", "-v", "error", "-y", "-framerate", "25.5", "-i", str(BUILD / "f/%04d.jpg"), "-vf", "tpad=stop_mode=clone:stop_duration=0.7,fps=30",
                    "-c:v", "libx264", "-crf", "18", "-pix_fmt", "yuv420p", "-movflags", "+faststart", str(out)], check=True)
    shutil.rmtree(BUILD / "m")
    print("Xong →", out)


if __name__ == "__main__":
    main()

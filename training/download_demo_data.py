"""Tải bộ landmark ASL A–Z công khai (~8.300 mẫu) để train model demo.

Nguồn: https://github.com/lmohammedaariff/Real-Time-ASL-Alphabet-Recognition-Using-Normalized-Hand-Landmarks
(giấy phép MIT). Đặc trưng đã được chuẩn hoá theo cổ tay và chia giá trị tuyệt đối
lớn nhất — cùng định dạng 63 số f0..f62 + label với data/landmarks.csv của dự án này.

Bộ landmark này được trích từ dataset ảnh trên Hugging Face không ghi rõ giấy phép,
nên chỉ dùng để demo. Trước khi dùng thương mại, hãy train lại bằng dữ liệu có
giấy phép rõ ràng hoặc dữ liệu tự thu (xem README).

    python training/download_demo_data.py
"""

import urllib.request
from pathlib import Path

URL = (
    "https://raw.githubusercontent.com/lmohammedaariff/"
    "Real-Time-ASL-Alphabet-Recognition-Using-Normalized-Hand-Landmarks/"
    "4ca1f4fc6cce74fef8c7281fad70ae40e393200b/landmarks.csv"
)
OUTPUT = Path("data/demo_landmarks.csv")

if __name__ == "__main__":
    OUTPUT.parent.mkdir(parents=True, exist_ok=True)
    urllib.request.urlretrieve(URL, OUTPUT)
    print(f"Đã tải {sum(1 for _ in OUTPUT.open()) - 1} mẫu → {OUTPUT}")

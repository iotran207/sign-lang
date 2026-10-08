"""Chuẩn hoá 21 điểm landmark của bàn tay thành vector đặc trưng 63 số.

Đây là nguồn chuẩn duy nhất cho đặc trưng. Bản TypeScript ở mobile/src/lib/features.ts
phải cho ra đúng cùng kết quả (kiểm tra bằng mobile/tests/parity.test.ts).

Các bước:
1. Nhân x với tỉ lệ khung hình (rộng / cao) để x, y cùng đơn vị.
2. Lấy cổ tay (điểm 0) làm gốc toạ độ.
3. Nếu là tay trái thì lật trục x, để tay trái trông giống tay phải.
4. Chia cho giá trị tuyệt đối lớn nhất để không phụ thuộc khoảng cách tới camera.
"""

import numpy as np

FEATURE_VERSION = 1
NUM_LANDMARKS = 21
NUM_FEATURES = NUM_LANDMARKS * 3


def normalize_landmarks(points, aspect_ratio=1.0, is_left=False):
    """points: mảng (21, 3) toạ độ x, y, z do MediaPipe trả về (x, y trong [0, 1])."""
    pts = np.asarray(points, dtype=np.float64).reshape(NUM_LANDMARKS, 3).copy()
    if not np.all(np.isfinite(pts)):
        raise ValueError("landmark chứa giá trị không hợp lệ")
    pts[:, 0] *= aspect_ratio
    pts -= pts[0]
    if is_left:
        pts[:, 0] *= -1
    scale = np.abs(pts).max()
    if scale < 1e-9:
        raise ValueError("bàn tay quá nhỏ hoặc các điểm trùng nhau")
    return (pts / scale).reshape(-1)

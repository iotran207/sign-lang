"""Đặc trưng cho ký hiệu ĐỘNG dùng cả thân người: khung xương trên + hai bàn tay + chuyển động.

features.py (63 số) chỉ mô tả hình một bàn tay ở một khung hình, nên không biết tay đang ở trán hay
ở ngực, khuỷu gập ra sao, tay đi hướng nào. File này biến cả một đoạn (tay giơ lên → hạ xuống)
thành một vector cố định. Bản TypeScript ở mobile/src/lib/bodyFeatures.ts phải cho ra đúng cùng
kết quả (kiểm tra bằng mobile/tests/bodyParity.test.ts).

Đầu vào mỗi khung hình (toạ độ x, y chuẩn hoá của MediaPipe, ảnh không lật gương):
- body: 7 điểm của Pose Landmarker, thứ tự BODY_POINTS;
- hands: [tay bên cổ tay trái, tay bên cổ tay phải], mỗi tay 21 điểm hoặc NaN nếu không thấy.

Các bước:
1. Nhân x với tỉ lệ khung hình; gốc toạ độ = giữa hai vai (từng khung hình), đơn vị = bề rộng vai
   (trung vị cả đoạn) → không phụ thuộc chỗ đứng và khoảng cách tới camera.
2. Cắt lấy phần tay đang giơ (cổ tay cao hơn ACTIVE_Y).
3. Tay bị mất dấu vài khung hình (nhoè khi chuyển động) thì nội suy theo thời gian.
4. Lấy đều T thời điểm; mỗi thời điểm gồm mũi, khuỷu, cổ tay và hình hai bàn tay (gốc là cổ tay,
   chia cho cỡ bàn tay). Tay đang buông thì phần hình bàn tay bằng 0.
"""

import numpy as np

BODY_FEATURE_VERSION = 1
# Chỉ số trong 33 điểm của MediaPipe Pose: mũi, vai T/P, khuỷu T/P, cổ tay T/P
BODY_POINTS = (0, 11, 12, 13, 14, 15, 16)
NOSE, L_SHOULDER, R_SHOULDER, L_ELBOW, R_ELBOW, L_WRIST, R_WRIST = range(7)
T = 16
ACTIVE_Y = 1.3  # cổ tay cao hơn mức này (tính từ vai xuống, đơn vị bề rộng vai) = đang ra dấu
MIN_FRAMES = 4
POSE_DIM = 10  # mũi, 2 khuỷu, 2 cổ tay × (x, y)
HAND_DIM = 40  # 20 điểm (trừ cổ tay) × (x, y)
FRAME_DIM = POSE_DIM + 2 * HAND_DIM
NUM_BODY_FEATURES = T * FRAME_DIM


def clip_features(body, hands, times, aspect_ratio=1.0):
    """body: (n, 7, 2), hands: (n, 2, 21, 2) có NaN, times: (n,) tăng dần → vector NUM_BODY_FEATURES số."""
    body = np.array(body, dtype=np.float64)
    hands = np.array(hands, dtype=np.float64)
    times = np.asarray(times, dtype=np.float64)
    body[..., 0] *= aspect_ratio
    hands[..., 0] *= aspect_ratio

    width = np.median(np.hypot(*(body[:, L_SHOULDER] - body[:, R_SHOULDER]).T))
    if not width > 1e-6:
        raise ValueError("không thấy hai vai")
    center = (body[:, L_SHOULDER] + body[:, R_SHOULDER]) / 2
    pose = (body - center[:, None]) / width

    wrists = pose[:, [L_WRIST, R_WRIST]]
    active = np.flatnonzero(wrists[..., 1].min(axis=1) < ACTIVE_Y)
    if len(active) == 0 or active[-1] - active[0] + 1 < MIN_FRAMES:
        raise ValueError("đoạn quá ngắn hoặc tay chưa giơ lên")
    part = slice(active[0], active[-1] + 1)
    pose, hands, times = pose[part], hands[part], times[part]
    grid = np.linspace(times[0], times[-1], T)

    def sample(at, values):
        return np.stack([np.interp(grid, at, v) for v in values.reshape(len(at), -1).T], axis=1)

    pose_t = sample(times, pose[:, [NOSE, L_ELBOW, R_ELBOW, L_WRIST, R_WRIST]])
    out = np.zeros((T, FRAME_DIM))
    out[:, :POSE_DIM] = pose_t
    for side in range(2):
        seen = np.isfinite(hands[:, side, 0, 0])
        if not seen.any():
            continue
        h = hands[seen, side]
        h = h - h[:, :1]
        size = np.median(np.hypot(h[:, 9, 0], h[:, 9, 1]))
        if not size > 1e-6:
            continue
        shape = sample(times[seen], h[:, 1:] / size)
        raised = pose_t[:, 7 + 2 * side] < ACTIVE_Y  # y của cổ tay cùng bên
        start = POSE_DIM + side * HAND_DIM
        out[:, start : start + HAND_DIM] = shape * raised[:, None]
    return out.reshape(-1)


def mirror_clip(body, hands):
    """Người thuận tay kia làm cùng ký hiệu: lật trục x và đổi chỗ bên trái ↔ phải."""
    body, hands = np.array(body), np.array(hands)
    body[..., 0] = 1 - body[..., 0]
    hands[..., 0] = 1 - hands[..., 0]
    return body[:, [NOSE, R_SHOULDER, L_SHOULDER, R_ELBOW, L_ELBOW, R_WRIST, L_WRIST]], hands[:, ::-1]


def assign_hands(wrists, detected, aspect_ratio=1.0):
    """Gắn các bàn tay dò được vào cổ tay gần nhất của khung xương.

    Đáng tin hơn nhãn Left/Right của MediaPipe (hay sai khi lật gương hoặc hai tay chạm nhau).
    wrists: (2, 2); detected: danh sách ≤ 2 mảng (21, 2). Trả về mảng (2, 21, 2), NaN = không thấy.
    """
    out = np.full((2, 21, 2), np.nan)
    unit = np.array([aspect_ratio, 1.0])
    d = [[np.hypot(*((np.asarray(h)[0] - w) * unit)) for w in np.asarray(wrists)] for h in detected[:2]]
    if len(d) == 1:
        out[int(d[0][1] < d[0][0])] = detected[0]
    elif len(d) == 2:
        swap = d[0][1] + d[1][0] < d[0][0] + d[1][1]
        out[int(swap)], out[1 - int(swap)] = detected[0], detected[1]
    return out

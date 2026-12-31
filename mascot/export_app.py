"""Xuất linh vật thành một khối 3D có khớp để app vẽ trực tiếp: app/src/scene/mascotModel.ts.

    python mascot/export_app.py

Khác với video (mỗi khung hình nặn riêng), ở đây chỉ nặn một dáng: hai tay dang vừa phải, lòng bàn tay hướng ra trước.
Mỗi đỉnh bám tối đa bốn xương: thân, đầu, cánh tay, cẳng tay, bàn tay và 15 đốt ngón mỗi bên (app/src/scene/mascot.js xoay xương).
"""
import base64
import json
import os
import subprocess
from pathlib import Path

import fast_simplification
import numpy as np
from scipy.spatial import cKDTree

import sculpt

ROOT = Path(__file__).resolve().parent
OUT = ROOT.parent / "app/src/scene/mascotModel.ts"
SPREAD = np.radians(48)  # góc cánh tay so với phương thẳng đứng
SCALE, LIFT = 1.05, -0.29  # đưa về khung hình của app
HAND_TRIANGLES = 2600
SHOULDER, UPPER, FORE = np.array([0.56, -0.02, 0.05]), 0.62, 0.55
UNIT = 1 / 12000

smooth = lambda a, b, x: (lambda t: t * t * (3 - 2 * t))(np.clip((x - a) / (b - a), 0, 1))


def pose():
    """Khớp của hai tay, theo đúng dạng joints.json: tay 0 ở phía x > 0."""
    down, out, palm = np.array([np.sin(SPREAD), -np.cos(SPREAD), 0]), np.array([np.cos(SPREAD), np.sin(SPREAD), 0]), np.array([0, 0, 1.0])
    elbow, wrist = SHOULDER + UPPER * down, SHOULDER + (UPPER + FORE) * down
    P = [wrist, *(wrist + a * down + b * out + c * palm for a, b, c in ((0.08, 0.10, 0.05), (0.16, 0.18, 0.07), (0.23, 0.235, 0.07), (0.29, 0.27, 0.07)))]
    for side, length, reach in ((0.095, 0.30, 0.31), (0.032, 0.32, 0.345), (-0.032, 0.31, 0.32), (-0.092, 0.285, 0.26)):
        tilt = side * 1.5
        for k in (0, 0.45, 0.74, 1):
            P.append(wrist + down * (length + reach * k) + out * (side + tilt * reach * k) + palm * (0.06 * k * k))
    P = np.array(P)
    flip = np.array([-1, 1, 1])
    return {"S": [SHOULDER, SHOULDER * flip], "E": [elbow, elbow * flip], "P": [P, P * flip]}


def read_bin(path):
    raw = path.read_bytes()
    nv, ni = np.frombuffer(raw, "u4", 2)
    f = np.frombuffer(raw, "f4", nv * 12, 8)
    cut = lambda start, width: f[nv * start : nv * (start + width)].reshape(nv, width)
    return {"pos": cut(0, 3), "nor": cut(3, 3), "col": cut(6, 3), "kind": cut(9, 1)[:, 0], "aw": cut(10, 1)[:, 0], "dw": cut(11, 1)[:, 0]}, np.frombuffer(raw, "u4", ni, 8 + nv * 48).reshape(-1, 3)


def thin(mesh, faces, target):
    """Giảm lưới rồi lấy lại pháp tuyến, màu và loại vải từ đỉnh gần nhất của lưới gốc."""
    _, first, same = np.unique(mesh["pos"].round(5), axis=0, return_index=True, return_inverse=True)  # gộp đỉnh trùng để lưới không rách
    mesh, faces = {k: v[first] for k, v in mesh.items()}, same.reshape(-1)[faces]
    faces = faces[(faces[:, 0] != faces[:, 1]) & (faces[:, 1] != faces[:, 2]) & (faces[:, 0] != faces[:, 2])]
    if len(faces) <= target:
        return mesh, faces
    pos, tri = fast_simplification.simplify(mesh["pos"].astype("f4"), faces.astype("i4"), target_count=target)
    used, tri = np.unique(tri, return_inverse=True)
    pos, tri = pos[used], tri.reshape(-1, 3)
    near = cKDTree(mesh["pos"]).query(pos)[1]
    return {**{k: v[near] for k, v in mesh.items()}, "pos": pos}, tri


# Thứ tự xương: 0 thân, 1 đầu; mỗi bên 18 xương (bên 0 = x < 0): cánh tay, cẳng tay, bàn tay, rồi 15 đốt ngón (cái → út)
FINGERS = [[1, 2, 3, 4], [5, 6, 7, 8], [9, 10, 11, 12], [13, 14, 15, 16], [17, 18, 19, 20]]
SIDE_BONES = 18


def to_segment(p, a, b):
    d = b - a
    t = np.clip((p - a) @ d / (d @ d), 0, 1)
    return np.linalg.norm(p - a - t[:, None] * d, axis=1)


def weights(m):
    """Mỗi đỉnh: 4 xương và 4 trọng số. Đầu theo chiều cao, tay theo quãng đường từ vai, ngón theo đốt gần nhất."""
    p, down = m["pos"], np.array([np.sin(SPREAD), -np.cos(SPREAD), 0])
    mirror = p * np.where(p[:, :1] < 0, [[-1, 1, 1]], [[1, 1, 1]])
    local = mirror - SHOULDER
    along = local @ down
    off = np.linalg.norm(local - along[:, None] * down, axis=1)
    thick = np.interp(along, [0, 0.45, UPPER + FORE], [0.36, 0.31, 0.24])  # bề dày tay áo; xa hơn là thân áo, phải đứng yên
    is_hand = m["kind"] == 4
    arm = np.where(is_hand, 1, 1 - smooth(thick, thick + 0.12, off))
    up = arm * smooth(-0.1, 0.42, along)
    fore = up * smooth(UPPER - 0.17, UPPER + 0.17, along)
    hand = fore * smooth(UPPER + FORE - 0.09, UPPER + FORE + 0.05, along)
    head = smooth(0.0, 0.24, p[:, 1]) * (1 - np.clip(up * 4, 0, 1))
    if "stick" in m:  # mặt bám hẳn vào đầu, túi bám hẳn vào thân
        head = m["stick"]
        up = fore = hand = np.zeros(len(p))
    # Chia phần bàn tay cho lòng bàn tay và 15 đốt ngón: đốt nào gần da hơn thì nặng hơn, chỗ khớp tự pha
    J = pose()["P"][0]
    palm = np.min([to_segment(mirror, J[0], J[k]) - r for k, r in ((1, 0.072), (5, 0.075), (9, 0.075), (13, 0.075), (17, 0.075))], 0)
    gap = [palm]
    for f, radii in zip(FINGERS, sculpt.RF):
        gap += [to_segment(mirror, J[f[k]], J[f[k + 1]]) - radii[k] for k in range(3)]
    gap = np.stack(gap, 1)
    part = np.exp(-(gap - gap.min(1, keepdims=True)) / 0.012)
    part /= part.sum(1, keepdims=True)
    table = np.concatenate([(1 - head - up)[:, None], head[:, None], np.stack([up - fore, fore - hand], 1), hand[:, None] * part], 1)
    bones = np.arange(2 + SIDE_BONES)[None] + np.where((p[:, :1] >= 0) & (np.arange(2 + SIDE_BONES) >= 2), SIDE_BONES, 0)
    top = np.argsort(-table, axis=1)[:, :4]
    w = np.take_along_axis(table, top, 1)
    w = np.round(w / w.sum(1, keepdims=True) * 255)
    w[:, 0] += 255 - w.sum(1)
    return np.take_along_axis(bones, top, 1).astype("u1"), w.astype("u1")


def figure():
    """Nặn từng món (da, áo thun, quần, giày, mũ…) thành khối riêng, nên mép vải gọn chứ không loang vào nhau."""
    from skimage.measure import marching_cubes
    from scipy.ndimage import map_coordinates

    G, Y, SB, B, smin, smax, h = sculpt.G, sculpt.Y, sculpt.SB, sculpt.B, sculpt.smin, sculpt.smax, sculpt.H
    down = np.array([np.sin(SPREAD), -np.cos(SPREAD), 0])
    local = np.stack([np.abs(G[..., 0]), Y, G[..., 2]], -1) - SHOULDER
    along = local @ down
    off = np.sqrt(np.maximum((local * local).sum(-1) - along**2, 0))
    long = np.clip(along, 0, UPPER + FORE)
    dist = lambda radii: np.sqrt(off**2 + (along - long) ** 2) - np.interp(long, [0, 0.5, UPPER + FORE], radii)
    skin = smin(B, dist([0.25, 0.17, 0.14]), 0.14)
    ring = lambda d, t, r: np.sqrt(d * d + t * t) - r
    sleeve = dist([0.33, 0.275, 0.27])
    shirt = smin(smax(SB - 0.05, Y - 0.07, 0.03), smax(sleeve, along - 0.43, 0.03), 0.2)
    shirt = smax(shirt, -0.86 - Y, 0.04)
    shirt = np.minimum(shirt, np.minimum(ring(SB - 0.045, Y - 0.06, 0.034), ring(sleeve + 0.004, along - 0.42, 0.022)))
    shorts = np.minimum(sculpt.SHORT, sculpt.band(B, -1.47, 0.04, 0.034))
    cloths = [  # khối, màu, loại vải, số tam giác
        (skin, sculpt.SKIN, 0, 6000), (shirt, None, 5, 5200), (shorts, sculpt.NAVY, 3, 3400), (np.minimum(sculpt.SHOE, sculpt.SOCK), sculpt.WHITE, 0, 1800),
        (sculpt.SOLE, sculpt.SOLEC, 0, 900), (sculpt.STRAP, sculpt.LEA, 0, 900), (np.minimum(sculpt.BEANIE, sculpt.BRIM), sculpt.RUST, 2, 4200), (sculpt.POM, sculpt.WHITE, 1, 1200),
    ]
    union = np.min([c[0] for c in cloths], 0)
    look = lambda field, x: map_coordinates(field, ((x - sculpt.LO) / h).T, order=1, mode="nearest")
    for solid, dye, kind, target in cloths:
        _, pos, nor, tri = sculpt.out(solid, sculpt.LO, h)
        tri = tri[(look(union, pos)[tri] > (-0.025 if dye is sculpt.SKIN else -0.07)).any(1)]  # bỏ phần khuất bên trong; da dưới áo bỏ sớm hơn kẻo lòi ra khi giơ tay
        shade = 1.0
        for reach, w in ((0.06, 0.3), (0.16, 0.4), (0.34, 0.35)):
            shade = shade - w * np.clip(1 - look(union, pos + nor * reach) / reach, 0, 1)
        shade = np.clip(shade, 0.25, 1)[:, None] ** np.array([0.9, 1.05, 1.15])
        # Áo chỉ giữ bóng khuất, còn màu do shaders.ts tô: đổi áo khỏi phải nặn lại
        col = shade * 0.5 if dye is None else shade * sculpt.lin(dye)
        a = look(along.astype("f4"), pos)
        m = {"pos": pos, "nor": nor, "col": col, "kind": np.full(len(pos), kind), "aw": smooth(-0.03, 0.03, look(SB - 0.05 - sleeve, pos)) * (a > -0.05), "dw": np.clip(a, 0, 2)}
        yield m, tri, target


def main():
    (ROOT / "build").mkdir(exist_ok=True)
    sculpt.J = [pose()]
    sculpt.front()
    sculpt.run(0)
    whole, faces = read_bin(ROOT / "build/m/0000.bin")
    reach = (np.abs(whole["pos"]) * [1, 0, 0] + whole["pos"] * [0, 1, 1] - SHOULDER) @ [np.sin(SPREAD), -np.cos(SPREAD), 0]
    used, tri = np.unique(faces[(whole["kind"][faces[:, 0]] == 4) & (reach[faces] > UPPER + FORE - 0.03).any(1)], return_inverse=True)
    hands = {k: v[used] for k, v in whole.items()}
    glove = np.where(hands["pos"][:, :1] < 0, sculpt.lin((244, 216, 148)), sculpt.lin(sculpt.SKIN))
    hands["col"] = hands["col"] / glove * sculpt.lin(sculpt.SKIN)  # tay trần cùng màu da
    meshes = []
    for m, tri, target in [*figure(), (hands, tri.reshape(-1, 3), 2 * HAND_TRIANGLES)]:
        m, tri = thin(m, tri, target)
        meshes.append(("hand" if tri is not None and m["kind"][0] == 4 else "plush", m, tri))
    if not (ROOT / "build/motion.json").exists():
        (ROOT / "build/motion.json").write_bytes((ROOT / "sample_motion.json").read_bytes())
    subprocess.run(["node", str(ROOT / "render.mjs"), "parts"], env={**os.environ, "PAGE": "scene.html"}, check=True)
    for q in json.loads((ROOT / "build/parts.json").read_text(encoding="utf-8")):
        pos, tri = np.array(q["pos"], "f4").reshape(-1, 3), np.array(q["idx"]).reshape(-1, 3)
        n = len(pos)
        m = {"pos": pos, "nor": np.array(q["nor"], "f4").reshape(-1, 3), "col": np.tile(np.array(q["color"], "f4"), (n, 1)), "kind": np.full(n, 1.0 if q["part"] == "bag" else 0.0),
             "aw": np.zeros(n), "dw": np.full(n, 9.0)}
        keep = {"face": 1200, "bag": max(160, len(tri) // 3)}.get(q["part"], 500)
        if len(tri) > keep:
            m, tri = thin(m, tri, keep)
        if q["part"] in ("face", "bag"):
            m["stick"] = np.full(len(m["pos"]), float(q["part"] == "face"))
        meshes.append((q["part"] if q["part"] in ("eye", "mouth") else "plush", m, tri))

    order = ["hand", "plush", "eye", "mouth"]  # bàn tay đứng riêng để vẽ thêm viền cho dễ đọc ngón
    meshes.sort(key=lambda x: order.index(x[0]))
    parts, first, base, index = [], 0, 0, []
    for name, m, tri in meshes:
        center = ((m["pos"].min(0) + m["pos"].max(0)) / 2 * SCALE + [0, LIFT, 0]).round(3).tolist()
        if parts and name == "plush" and parts[-1][0] == "plush":
            parts[-1][2] += tri.size
        else:
            parts.append([name, first, tri.size, *(center if name in ("eye", "mouth") else [0, 0, 0])])
        index.append(tri + base)
        first += tri.size
        base += len(m["pos"])
    join = lambda key: np.concatenate([m[key] for _, m, _ in meshes])
    assert base < 65536, base
    b64 = lambda a: base64.b64encode(a.tobytes()).decode()
    byte = lambda a: np.clip(np.round(a * 255), 0, 255).astype("u1")
    skins = [weights(m) if name in ("hand", "plush") else (np.zeros((len(m["pos"]), 4), "u1"), np.tile(np.array([255, 0, 0, 0], "u1"), (len(m["pos"]), 1))) for name, m, _ in meshes]
    rest = pose()
    points = np.round((np.concatenate([[rest["S"][0], rest["E"][0]], rest["P"][0]]) * SCALE + [0, LIFT, 0]), 4).tolist()
    data = {
        "position": np.round((join("pos") * SCALE + [0, LIFT, 0]) / UNIT).astype("<i2"),
        "normal": np.round(join("nor") * 127).astype("i1"),
        "color": byte(np.sqrt(join("col"))),
        "bone": np.concatenate([b for b, _ in skins]),
        "weight": np.concatenate([w for _, w in skins]),
        "cloth": np.stack([join("kind").astype("u1") * 40, byte(join("aw")), byte(join("dw") / 2)], 1).astype("u1"),
        "index": np.concatenate(index).astype("<u2"),
    }
    lines = [
        "// Sinh bằng mascot/export_app.py, không sửa tay. Linh vật vải do dự án tự làm.",
        "export const MASCOT_MODEL = {",
        f"  scale: {UNIT}, // số nguyên 16 bit → đơn vị của mô hình",
        f"  rest: {{ scale: {SCALE}, lift: {LIFT}, spread: {SPREAD:.4f} }}, // dáng lúc nặn",
        f"  // Khớp lúc nặn, bên x > 0: vai, khuỷu, rồi 21 điểm bàn tay như MediaPipe",
        f"  points: {json.dumps(points)} as number[][],",
        "  // [phần, chỉ số đầu, số chỉ số, tâm x, y, z]",
        f"  parts: {json.dumps(parts)} as [string, number, number, number, number, number][],",
        *(f'  {k}: "{b64(v)}",' for k, v in data.items()),
        "};",
    ]
    OUT.write_text("\n".join(lines) + "\n", encoding="utf-8")
    print(f"{base} đỉnh, {first // 3} tam giác, {OUT.stat().st_size // 1024} KB → {OUT}")


if __name__ == "__main__":
    main()

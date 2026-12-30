// Vẽ khớp tay (và khung xương thân ở chế độ động tác) khớp với hình camera, để người dùng biết app đang nhìn thấy mình.
import type { RefObject } from "react";
import type { Point } from "../lib/bodyFeatures";

type Target = OffscreenCanvas | HTMLCanvasElement;
// Các điểm theo toạ độ 0..1 của hình camera
export type Seen = { body: Point[] | null; hands: ArrayLike<number>[][] };
// Trả về false nếu bàn tay chưa đổi kể từ lần vẽ trước
export type DrawHand = (target: Target, w: number, h: number, mirror: boolean) => boolean;

// Vai–vai, vai–khuỷu–cổ tay hai bên, theo thứ tự của BODY_POINTS
const BODY_BONES = [[5, 3, 1, 2, 4, 6]];
const BONES = [[0, 1, 2, 3, 4], [0, 5, 6, 7, 8], [5, 9, 10, 11, 12], [9, 13, 14, 15, 16], [13, 17, 18, 19, 20], [0, 17]];

export function handPainter(seen: RefObject<Seen | null>, video: HTMLVideoElement | null): DrawHand {
  let shown: Seen | null | undefined;
  return (target, w, h, mirror) => {
    if (seen.current === shown && target.width === w && target.height === h) return false;
    shown = seen.current;
    target.width = w; // đặt lại cỡ cũng xoá sạch hình cũ
    target.height = h;
    if (!shown || !video?.videoWidth) return true;
    const g = target.getContext("2d") as CanvasRenderingContext2D;
    const { videoWidth: vw, videoHeight: vh } = video;
    const k = Math.max(w / vw, h / vh); // khớp với cách hình phủ kín khung
    const unit = Math.max(w, h) / 720;
    g.lineCap = g.lineJoin = "round";
    const draw = (points: ArrayLike<number>[], bones: number[][], size: number) => {
      const at = points.map((p) => [w / 2 + (mirror ? 0.5 - p[0] : p[0] - 0.5) * vw * k, h / 2 + (p[1] - 0.5) * vh * k]);
      g.lineWidth = 2.4 * unit * size;
      g.strokeStyle = "rgba(255,255,255,0.7)";
      for (const bone of bones) {
        g.beginPath();
        for (const i of bone) g.lineTo(at[i][0], at[i][1]);
        g.stroke();
      }
      g.fillStyle = "#ff7d8c";
      for (const i of new Set(bones.flat())) {
        g.beginPath();
        g.arc(at[i][0], at[i][1], 3.4 * unit * size, 0, 7);
        g.fill();
      }
    };
    if (shown.body) draw(shown.body, BODY_BONES, 1.5);
    for (const hand of shown.hands) draw(hand, BONES, 1);
    return true;
  };
}

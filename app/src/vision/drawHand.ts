// Vẽ 21 khớp tay khớp với hình camera, để người dùng biết app đang nhìn thấy tay.
import type { RefObject } from "react";
import type { Hand } from "./worker";

type Target = OffscreenCanvas | HTMLCanvasElement;
// Trả về false nếu bàn tay chưa đổi kể từ lần vẽ trước
export type DrawHand = (target: Target, w: number, h: number, mirror: boolean) => boolean;

const BONES = [[0, 1, 2, 3, 4], [0, 5, 6, 7, 8], [5, 9, 10, 11, 12], [9, 13, 14, 15, 16], [13, 17, 18, 19, 20], [0, 17]];

export function handPainter(hand: RefObject<Hand | null>, video: HTMLVideoElement | null): DrawHand {
  let shown: Hand | null | undefined;
  return (target, w, h, mirror) => {
    if (hand.current === shown && target.width === w && target.height === h) return false;
    shown = hand.current;
    target.width = w; // đặt lại cỡ cũng xoá sạch hình cũ
    target.height = h;
    if (!shown || !video?.videoWidth) return true;
    const g = target.getContext("2d") as CanvasRenderingContext2D;
    const { videoWidth: vw, videoHeight: vh } = video;
    const k = Math.max(w / vw, h / vh); // khớp với cách hình phủ kín khung
    const at = shown.points.map(([x, y]) => [w / 2 + (mirror ? 0.5 - x : x - 0.5) * vw * k, h / 2 + (y - 0.5) * vh * k]);
    const unit = Math.max(w, h) / 720;
    g.lineWidth = 2.4 * unit;
    g.lineCap = g.lineJoin = "round";
    g.strokeStyle = "rgba(255,255,255,0.7)";
    for (const bone of BONES) {
      g.beginPath();
      for (const i of bone) g.lineTo(at[i][0], at[i][1]);
      g.stroke();
    }
    g.fillStyle = "#ff7d8c";
    for (const [x, y] of at) {
      g.beginPath();
      g.arc(x, y, 3.4 * unit, 0, 7);
      g.fill();
    }
    return true;
  };
}

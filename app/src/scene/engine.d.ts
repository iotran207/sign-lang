export type Mood = "idle" | "listening" | "thinking" | "speaking" | "happy";
export type Rect = { x: number; y: number; w: number; h: number };
// Một mặt kính: r = bán kính bo, tint = [đỏ, lục, lam, độ đậm] từ 0 tới 1
export type Pane = Rect & { id: string; r: number; tint: number[] };
export type SceneView = {
  mood: Mood;
  mirror: boolean;
  night: number; // 1 = nền tối
  reduced: boolean;
  pet: { x: number; y: number; size: number; shown: boolean; turn: number }; // turn: quay mặt sang bên (radian)
  glass: Pane[];
};
export type SceneEngine = { set(view: SceneView): void; press(id: string, on: boolean, x: number, y: number): void; destroy(): void };
// drawHand: vẽ khớp tay lên canvas cỡ w × h; trả về false nếu không có gì mới
// onState(false): máy không vẽ được, giao diện tự tô nền đặc
export function createScene(canvas: HTMLCanvasElement, video: HTMLVideoElement, photoUrl: string, drawHand: (target: OffscreenCanvas, w: number, h: number) => boolean, onState: (ok: boolean) => void): SceneEngine;

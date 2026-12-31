export type Arms = number[][][]; // [bên x < 0, bên x > 0] → khuỷu và 21 điểm bàn tay → xyz
export type Clip = { frames: Arms[]; fps: number; face?: "sad" | "happy" | "" };
export type Signer = {
  // onWord(i) khi bắt đầu từ thứ i; onDone khi ký xong hết. rate: tốc độ, 1 là bình thường
  sign(clips: Clip[], on?: { onWord?: (i: number) => void; onDone?: () => void }, rate?: number): void;
  rest(): void;
  destroy(): void;
};
export function createSigner(canvas: HTMLCanvasElement, still: boolean): Signer;

// Đặt cảnh WebGL dưới các nút: đo vị trí mọi phần tử có data-glass rồi gửi cho engine vẽ mặt kính đúng chỗ đó.
import { useEffect, useLayoutEffect, useRef, type RefObject } from "react";
import type { DrawHand } from "../vision/drawHand";
import { createScene, type Mood, type Pane, type SceneEngine, type SceneView } from "../scene/engine";
import { useDark, useMedia } from "./hooks";

// Màu kính [đỏ, lục, lam, độ đậm]. Độ đậm tính sao cho chữ đạt tương phản 4,5:1 cả khi camera quay vào chỗ đen kịt
// hoặc trắng xoá (xem tests/contrast.test.ts). Thẻ chữ đậm và mờ hơn các nút.
export const TINTS: Record<"light" | "dark", Record<string, number[]>> = {
  light: { soft: [0.97, 1, 1, 0.58], card: [0.97, 0.995, 1, 0.68], main: [1, 0.49, 0.55, 0.86] },
  dark: { soft: [0.03, 0.12, 0.15, 0.63], card: [0.02, 0.1, 0.13, 0.7], main: [1, 0.49, 0.55, 0.88] },
};

type Props = { stage: RefObject<HTMLElement | null>; video: HTMLVideoElement | null; mood: Mood; mirror: boolean; petSize: number; drawHand: DrawHand; onDrawn: (ok: boolean) => void };

export function Scene({ stage, video, mood, mirror, petSize, drawHand, onDrawn }: Props) {
  const canvas = useRef<HTMLCanvasElement>(null);
  const engine = useRef<SceneEngine | null>(null);
  const night = useDark() ? 1 : 0;
  const reduced = useMedia("(prefers-reduced-motion: reduce)");

  const state = useRef({ mirror });
  state.current = { mirror };
  const measure = useRef(() => {});
  measure.current = () => {
    const root = stage.current;
    if (!root || !engine.current) return;
    const base = root.getBoundingClientRect();
    const rect = (el: Element) => {
      const r = el.getBoundingClientRect();
      return { x: r.left - base.left, y: r.top - base.top, w: r.width, h: r.height };
    };
    const glass: Pane[] = [...root.querySelectorAll<HTMLElement>("[data-glass]")].map((el) => ({
      id: el.id,
      ...rect(el),
      r: parseFloat(getComputedStyle(el).borderRadius) || 0,
      tint: TINTS[night ? "dark" : "light"][el.dataset.glass!],
    }));
    const pet = root.querySelector("#pet");
    const at = pet ? rect(pet) : { x: 0, y: 0 };
    engine.current.set({ mood, mirror, night, reduced, glass, pet: { ...at, size: petSize, shown: !!pet, turn: -0.3 } } satisfies SceneView);
  };

  useEffect(() => {
    if (!video) return;
    try {
      engine.current = createScene(canvas.current!, video, "./sea.jpg", (target, w, h) => drawHand(target, w, h, state.current.mirror), onDrawn);
    } catch (err) {
      console.warn("Máy không vẽ được cảnh 3D, dùng hình thường:", err);
      onDrawn(false);
      return;
    }
    measure.current();
    const root = stage.current!;
    const watch = new ResizeObserver(() => measure.current());
    watch.observe(root);
    const press = (on: boolean) => (e: PointerEvent) => {
      const el = (e.target as Element).closest?.<HTMLElement>("button[data-glass]");
      const base = root.getBoundingClientRect();
      if (el) engine.current?.press(el.id, on, e.clientX - base.left, e.clientY - base.top);
    };
    const down = press(true);
    const up = press(false);
    root.addEventListener("pointerdown", down);
    for (const type of ["pointerup", "pointercancel", "pointerout"] as const) root.addEventListener(type, up);
    return () => {
      watch.disconnect();
      root.removeEventListener("pointerdown", down);
      for (const type of ["pointerup", "pointercancel", "pointerout"] as const) root.removeEventListener(type, up);
      engine.current?.destroy();
      engine.current = null;
    };
  }, [video, stage, drawHand, onDrawn]);

  useLayoutEffect(() => measure.current()); // sau mỗi lần giao diện đổi
  return <canvas ref={canvas} className="scene" aria-hidden />;
}

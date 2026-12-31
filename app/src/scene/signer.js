// Khung vẽ riêng cho linh vật ký: chỉ có linh vật, nền trong suốt. Dùng ở hộp "Họ trả lời".
import { createMascot } from "./mascot";

export function createSigner(canvas, still) {
  const gl = canvas.getContext("webgl2", { alpha: true, antialias: true, premultipliedAlpha: true });
  if (!gl) throw new Error("webgl");
  const mascot = createMascot(gl);
  mascot.setStill(still);
  mascot.setCalm(true);
  let raf = 0, last = performance.now();
  function frame(now) {
    raf = requestAnimationFrame(frame);
    const dt = Math.min(0.1, (now - last) / 1000), steps = Math.max(1, Math.ceil(dt / 0.0125));
    last = now;
    for (let i = 0; i < steps; i++) mascot.step(dt / steps, 0);
    const n = Math.round(canvas.clientWidth * Math.min(window.devicePixelRatio || 1, 2));
    if (n && canvas.width !== n) canvas.width = canvas.height = n;
    if (n) mascot.paint(n);
  }
  raf = requestAnimationFrame(frame);
  return {
    sign: mascot.sign,
    rest: mascot.rest,
    destroy() {
      cancelAnimationFrame(raf);
      gl.getExtension("WEBGL_lose_context")?.loseContext();
    },
  };
}

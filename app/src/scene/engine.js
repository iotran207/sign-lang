// Cảnh màn chính vẽ bằng WebGL2: hình camera (hoặc ảnh biển khi chưa có camera) → linh vật → mặt kính của các nút.
// - Linh vật: xem mascot.js.
// - Kính: khúc xạ đúng những gì nằm sau nó. Hai mặt kính lại gần nhau thì chảy vào nhau. Thông số lò xo lấy từ Liquid Glass UI
//   (xem shaders.ts). Chữ và biểu tượng là HTML đè lên; Scene.tsx đo vị trí các nút rồi gửi xuống đây.
import { buildProgram, createMascot, createSprings } from "./mascot";
import { COPY, GLASS as GLASS_FRAG, QUAD } from "./shaders";

export function createScene(canvas, video, photoUrl, drawHand, onState) {
  const { sin, cos, abs, max, min, PI } = Math;
  const gl = canvas.getContext("webgl2", { alpha: false, antialias: false, powerPreference: "high-performance" });
  if (!gl) throw new Error("webgl");
  canvas.addEventListener("webglcontextlost", () => onState(false));

  const copy = buildProgram(gl, QUAD, COPY), glass = buildProgram(gl, QUAD, GLASS_FRAG);
  const mascot = createMascot(gl), { follow } = createSprings();
  const quadArray = gl.createVertexArray();

  // ---------- Tấm phẳng, ảnh nền, các khung vẽ trung gian ----------
  gl.bindVertexArray(quadArray);
  gl.bindBuffer(gl.ARRAY_BUFFER, gl.createBuffer());
  gl.bufferData(gl.ARRAY_BUFFER, new Float32Array([-1, -1, 1, -1, -1, 1, 1, 1]), gl.STATIC_DRAW);
  for (const { p } of [copy, glass]) {
    const l = gl.getAttribLocation(p, "a");
    gl.enableVertexAttribArray(l);
    gl.vertexAttribPointer(l, 2, gl.FLOAT, false, 0, 0);
  }
  const texture = (filter) => {
    const t = gl.createTexture();
    gl.bindTexture(gl.TEXTURE_2D, t);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, filter);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, gl.LINEAR);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE);
    return t;
  };
  const photo = texture(gl.LINEAR_MIPMAP_LINEAR), sceneTex = texture(gl.LINEAR_MIPMAP_LINEAR), petTex = texture(gl.LINEAR);
  const sceneFb = gl.createFramebuffer(), petFb = gl.createFramebuffer(), petMsaa = gl.createFramebuffer();
  const petColor = gl.createRenderbuffer(), petDepth = gl.createRenderbuffer();
  let petSize = 0, photoReady = false;
  const image = new Image();
  image.onload = () => {
    gl.bindTexture(gl.TEXTURE_2D, photo);
    gl.pixelStorei(gl.UNPACK_FLIP_Y_WEBGL, true);
    gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, gl.RGBA, gl.UNSIGNED_BYTE, image);
    gl.generateMipmap(gl.TEXTURE_2D);
    photoReady = true;
  };
  image.src = photoUrl;

  // Hình camera: chép khung mới nhất vào một texture để kính bẻ cong được chính nó
  const live = texture(gl.LINEAR);
  let liveTime = -1;
  function grab() {
    if (!video.videoWidth || video.readyState < 2 || !video.srcObject) return false;
    if (video.currentTime !== liveTime) {
      liveTime = video.currentTime;
      gl.bindTexture(gl.TEXTURE_2D, live);
      gl.pixelStorei(gl.UNPACK_FLIP_Y_WEBGL, true);
      gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGB, gl.RGB, gl.UNSIGNED_BYTE, video);
    }
    return true;
  }

  // Khớp tay vẽ bằng canvas 2D nhỏ rồi dán lên hình camera, nên nằm dưới linh vật và cũng được kính bẻ cong
  const hand = new OffscreenCanvas(1, 1), handTex = texture(gl.LINEAR);
  function grabHand(W, H) {
    const k = min(1, 720 / max(W, H)), w = max(1, Math.round(W * k)), h = max(1, Math.round(H * k));
    if (!drawHand(hand, w, h)) return;
    gl.bindTexture(gl.TEXTURE_2D, handTex);
    gl.pixelStorei(gl.UNPACK_FLIP_Y_WEBGL, true);
    gl.pixelStorei(gl.UNPACK_PREMULTIPLY_ALPHA_WEBGL, true);
    gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, gl.RGBA, gl.UNSIGNED_BYTE, hand);
    gl.pixelStorei(gl.UNPACK_PREMULTIPLY_ALPHA_WEBGL, false);
  }

  let still = false, last = 0, first = true;

  // ---------- Mặt kính ----------
  // Lò xo theo tốc độ góc (rad/s) và tỉ số hãm; dưới 1 là có nảy.
  const GLASS = { grow: [10.8, 0.75], melt: [20, 1], move: [14, 0.75], swellX: [17, 0.42], swellY: [12, 0.34], light: [16, 0.9] };
  const spring = (s, target, [w, z], dt) => {
    s.v += (w * w * (target - s.x) - 2 * z * w * s.v) * dt;
    s.x += s.v * dt;
    return s.x;
  };
  const panes = new Map();
  let view = null; // bố cục mới nhất từ React
  const at0 = (x) => ({ x, v: 0 });
  const nearest = (x, y, skip) => {
    let best = null, far = 1e9;
    for (const [id, q] of panes) {
      if (id === skip || q.gone) continue;
      const d = Math.hypot(q.to.x - x, q.to.y - y);
      if (d < far) { far = d; best = q; }
    }
    return best;
  };
  function arrange(glassList) {
    const keep = new Set(glassList.map((g) => g.id)), fresh = !panes.size; // lần đầu thì đặt thẳng vào chỗ
    for (const g of glassList) {
      const to = { x: g.x + g.w / 2, y: g.y + g.h / 2, w: g.w / 2, h: g.h / 2 };
      let q = panes.get(g.id);
      if (!q || q.gone) {
        // Mặt kính mới tách ra như một giọt từ mặt kính gần nhất
        const from = !fresh && !still ? nearest(to.x, to.y, g.id) : null;
        const a = from && Math.hypot(from.x.x - to.x, from.y.x - to.y) < 260 ? { x: from.x.x, y: from.y.x, w: 8, h: 8 } : to;
        q = { x: at0(a.x), y: at0(a.y), w: at0(a.w), h: at0(a.h), sx: at0(0), sy: at0(0), glow: at0(0), tint: g.tint.map(at0), down: 0, tx: to.x, ty: to.y };
        panes.set(g.id, q);
      }
      Object.assign(q, { to, r: g.r, color: g.tint, gone: false });
    }
    for (const [id, q] of panes) if (!keep.has(id) && !q.gone) {
      const into = nearest(q.x.x, q.y.x, id);
      q.gone = true;
      q.to = { x: into ? into.to.x : q.to.x, y: into ? into.to.y : q.to.y, w: 4, h: 4 };
    }
  }
  function flow(dt) {
    for (const [id, q] of panes) {
      const pace = q.gone ? GLASS.melt : q.w.x < q.to.w * 0.9 ? GLASS.grow : GLASS.move;
      for (const k of ["x", "y", "w", "h"]) {
        if (still) q[k].x = q.to[k];
        else spring(q[k], q.to[k], pace, dt);
      }
      spring(q.sx, q.down, GLASS.swellX, dt);
      spring(q.sy, q.down, GLASS.swellY, dt);
      spring(q.glow, q.down, GLASS.light, dt);
      q.tint.forEach((c, i) => spring(c, q.color[i], GLASS.light, dt));
      if (q.gone && q.w.x < 7) panes.delete(id);
    }
  }

  // ---------- Vẽ ----------
  let ratio = min(window.devicePixelRatio || 1, 1.75), W = 1, H = 1;
  const BEHIND = 0.5; // ảnh phía sau kính chỉ cần nửa độ nét vì đằng nào cũng bị làm mờ
  let bw = 1, bh = 1;
  function resize() {
    W = max(1, canvas.clientWidth); // nhớ lại, đỡ phải hỏi trình duyệt ở mỗi khung hình
    H = max(1, canvas.clientHeight);
    canvas.width = Math.round(W * ratio);
    canvas.height = Math.round(H * ratio);
    bw = Math.ceil(canvas.width * BEHIND);
    bh = Math.ceil(canvas.height * BEHIND);
    gl.bindTexture(gl.TEXTURE_2D, sceneTex);
    gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA8, bw, bh, 0, gl.RGBA, gl.UNSIGNED_BYTE, null);
    gl.bindFramebuffer(gl.FRAMEBUFFER, sceneFb);
    gl.framebufferTexture2D(gl.FRAMEBUFFER, gl.COLOR_ATTACHMENT0, gl.TEXTURE_2D, sceneTex, 0);
  }
  const watch = new ResizeObserver(resize);
  watch.observe(canvas);
  resize();

  function resizePet(n) {
    petSize = n;
    gl.bindTexture(gl.TEXTURE_2D, petTex);
    gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA8, n, n, 0, gl.RGBA, gl.UNSIGNED_BYTE, null);
    gl.bindFramebuffer(gl.FRAMEBUFFER, petFb);
    gl.framebufferTexture2D(gl.FRAMEBUFFER, gl.COLOR_ATTACHMENT0, gl.TEXTURE_2D, petTex, 0);
    const samples = min(4, gl.getParameter(gl.MAX_SAMPLES));
    gl.bindFramebuffer(gl.FRAMEBUFFER, petMsaa);
    gl.bindRenderbuffer(gl.RENDERBUFFER, petColor);
    gl.renderbufferStorageMultisample(gl.RENDERBUFFER, samples, gl.RGBA8, n, n);
    gl.framebufferRenderbuffer(gl.FRAMEBUFFER, gl.COLOR_ATTACHMENT0, gl.RENDERBUFFER, petColor);
    gl.bindRenderbuffer(gl.RENDERBUFFER, petDepth);
    gl.renderbufferStorageMultisample(gl.RENDERBUFFER, samples, gl.DEPTH_COMPONENT16, n, n);
    gl.framebufferRenderbuffer(gl.FRAMEBUFFER, gl.DEPTH_ATTACHMENT, gl.RENDERBUFFER, petDepth);
  }

  function drawPet() {
    gl.bindFramebuffer(gl.FRAMEBUFFER, petMsaa);
    mascot.paint(petSize);
    gl.bindFramebuffer(gl.READ_FRAMEBUFFER, petMsaa);
    gl.bindFramebuffer(gl.DRAW_FRAMEBUFFER, petFb);
    gl.blitFramebuffer(0, 0, petSize, petSize, 0, 0, petSize, petSize, gl.COLOR_BUFFER_BIT, gl.NEAREST);
  }

  // Dán một ảnh vào khung x, y, w, h (pt, gốc ở góc trên trái)
  function paste(tex, x, y, w, h, shade, flip) {
    gl.bindTexture(gl.TEXTURE_2D, tex);
    gl.uniform4f(copy.loc("box"), ((x + w / 2) / W) * 2 - 1, 1 - ((y + h / 2) / H) * 2, (flip ? -w : w) / W, h / H);
    gl.uniform4fv(copy.loc("shade"), shade);
    gl.drawArrays(gl.TRIANGLE_STRIP, 0, 4);
  }

  function draw(dt) {
    const v = view;
    const night = follow("night", v.night, "layout", dt);
    const px = follow("petX", v.pet.x, "layout", dt), py = follow("petY", v.pet.y, "layout", dt), ps = follow("petS", v.pet.size, "layout", dt);
    const shown = max(0, min(1, follow("petA", v.pet.shown ? 1 : 0, "layout", dt)));
    const n = Math.round(max(64, v.pet.size * ratio) / 16) * 16;
    if (n !== petSize) resizePet(n);
    if (shown > 0.02) drawPet();

    gl.bindVertexArray(quadArray);
    gl.useProgram(copy.p);
    const on = grab(), iw = on ? video.videoWidth : image.naturalWidth, ih = on ? video.videoHeight : image.naturalHeight;
    const k = max(W / iw, H / ih), w = iw * k, h = ih * k; // phủ kín khung, như object-fit: cover
    if (on) grabHand(W, H);
    const everything = () => {
      gl.disable(gl.BLEND);
      paste(on ? live : photo, (W - w) / 2, (H - h) / 2, w, h, [0.015, 0.07, 0.10, (on ? 0.16 : 0.6) * night], on && v.mirror);
      gl.enable(gl.BLEND);
      if (on) paste(handTex, 0, 0, W, H, [0, 0, 0, 0]);
      if (shown > 0.02) { const s = ps * (0.6 + 0.4 * shown); paste(petTex, px + (ps - s) / 2, py + (ps - s) * 0.88, s, s, [0.015, 0.07, 0.10, 0.24 * night]); }
    };
    gl.bindFramebuffer(gl.FRAMEBUFFER, sceneFb);
    gl.viewport(0, 0, bw, bh);
    everything();
    gl.bindTexture(gl.TEXTURE_2D, sceneTex);
    gl.generateMipmap(gl.TEXTURE_2D);
    gl.bindFramebuffer(gl.FRAMEBUFFER, null);
    gl.viewport(0, 0, canvas.width, canvas.height);
    everything();
    gl.bindTexture(gl.TEXTURE_2D, sceneTex);

    // Kính: chỉ tô vùng quanh các mặt kính, tách nhóm trên/dưới cho nhẹ
    gl.useProgram(glass.p);
    gl.enable(gl.BLEND);
    gl.enable(gl.SCISSOR_TEST);
    gl.uniform4f(glass.loc("box"), 0, 0, 1, 1);
    gl.uniform2f(glass.loc("size"), W, H);
    gl.uniform1f(glass.loc("unit"), canvas.width / W);
    gl.uniform1f(glass.loc("grain"), bw / W);
    gl.uniform1f(glass.loc("night"), night);
    const all = [...panes.values()].map((q) => ({ x: q.x.x, y: q.y.x, w: max(2, q.w.x + q.sx.x * 3.5), h: max(2, q.h.x + q.sy.x * 3.5), q }));
    for (const group of [all.filter((b) => b.y < H * 0.5), all.filter((b) => b.y >= H * 0.5)]) {
      const list = group.slice(0, 6);
      if (!list.length) continue;
      const flat = (f) => list.flatMap(f);
      gl.uniform1i(glass.loc("count"), list.length);
      gl.uniform4fv(glass.loc("panes[0]"), flat((b) => [b.x, b.y, b.w, b.h]));
      gl.uniform4fv(glass.loc("tint[0]"), flat((b) => b.q.tint.map((c) => c.x)));
      gl.uniform4fv(glass.loc("touch[0]"), flat((b) => [b.q.tx, b.q.ty, max(0, b.q.glow.x) * 0.55, b.q.r]));
      const u = canvas.width / W, m = 34;
      const x0 = min(...list.map((b) => b.x - b.w)) - m, x1 = max(...list.map((b) => b.x + b.w)) + m;
      const y0 = min(...list.map((b) => b.y - b.h)) - m, y1 = max(...list.map((b) => b.y + b.h)) + m;
      gl.scissor(max(0, x0 * u), max(0, canvas.height - y1 * u), max(1, (x1 - max(0, x0)) * u), max(1, (y1 - y0) * u));
      gl.drawArrays(gl.TRIANGLE_STRIP, 0, 4);
    }
    gl.disable(gl.SCISSOR_TEST);
  }

  // Vẽ theo đúng nhịp màn hình (60, 120, 144 Hz…). Máy vẽ không kịp thì giảm độ nét của cảnh cho tới khi kịp;
  // chữ vẫn nét vì không nằm trong cảnh.
  let gaps = [], beat = 1000 / 60;
  function pace(gap) {
    if (gap > 250) return; // vừa quay lại từ nền
    gaps.push(gap);
    if (gaps.length < 90) return;
    gaps.sort((a, b) => a - b);
    beat = min(beat, max(4, gaps[9])); // nhịp nhanh nhất từng thấy ≈ một lần làm tươi của màn hình
    const usual = gaps[60];
    gaps = [];
    if (usual > beat * 1.5 && ratio > 0.8) {
      ratio = max(0.8, ratio * 0.82);
      resize();
    }
  }

  let raf = 0;
  function frame(now) {
    raf = requestAnimationFrame(frame);
    if (!view || !photoReady) return;
    pace(now - last);
    const dt = min(0.4, (now - last) / 1000), steps = Math.ceil(dt / 0.0125); // bước nhỏ để lò xo cứng vẫn ổn định
    last = now;
    for (let i = 0; i < steps; i++) { mascot.step(dt / steps, view.pet.turn); flow(dt / steps); }
    draw(min(dt, 0.05));
    if (first) { first = false; onState(true); }
  }
  raf = requestAnimationFrame(frame);

  return {
    set(next) {
      still = !!next.reduced;
      view = next;
      arrange(next.glass);
      mascot.setStill(still);
      mascot.setMood(next.mood);
    },
    press(id, on, x, y) {
      const q = panes.get(id);
      if (!q) return;
      q.down = on ? 1 : 0;
      if (on) { q.tx = x; q.ty = y; }
    },
    destroy() {
      cancelAnimationFrame(raf);
      watch.disconnect();
      gl.getExtension("WEBGL_lose_context")?.loseContext();
    },
  };
}

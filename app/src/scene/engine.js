// Cảnh màn chính vẽ bằng WebGL2: hình camera (hoặc ảnh biển khi chưa có camera) → linh vật → mặt kính của các nút.
// - Linh vật vải (nặn bằng mascot/export_app.py): đầu, vai, khuỷu, mắt, miệng đều là lò xo đuổi theo tư thế đích của
//   trạng thái, nên có đà, nảy và trễ tự nhiên.
// - Kính: khúc xạ đúng những gì nằm sau nó. Hai mặt kính lại gần nhau thì chảy vào nhau. Thông số lò xo lấy từ Liquid Glass UI
//   (xem shaders.ts). Chữ và biểu tượng là HTML đè lên; Scene.tsx đo vị trí các nút rồi gửi xuống đây.
import { MASCOT_MODEL } from "./mascotModel";
import { COPY, FRAG, GLASS as GLASS_FRAG, QUAD, VERT } from "./shaders";

export function createScene(canvas, video, photoUrl, drawHand, onState) {
  const { sin, cos, abs, max, min, PI } = Math;
  const MODEL = MASCOT_MODEL;
  const bytes = (b64) => Uint8Array.from(atob(b64), (c) => c.charCodeAt(0)).buffer;
  const gl = canvas.getContext("webgl2", { alpha: false, antialias: false, powerPreference: "high-performance" });
  if (!gl) throw new Error("webgl");
  canvas.addEventListener("webglcontextlost", () => onState(false));

  function build(vertex, fragment) {
    const p = gl.createProgram();
    for (const [type, id] of [[gl.VERTEX_SHADER, vertex], [gl.FRAGMENT_SHADER, fragment]]) {
      const sh = gl.createShader(type);
      gl.shaderSource(sh, id);
      gl.compileShader(sh);
      if (!gl.getShaderParameter(sh, gl.COMPILE_STATUS)) throw new Error(gl.getShaderInfoLog(sh));
      gl.attachShader(p, sh);
    }
    gl.linkProgram(p);
    if (!gl.getProgramParameter(p, gl.LINK_STATUS)) throw new Error(gl.getProgramInfoLog(p));
    const at = {};
    return { p, loc: (name) => at[name] || (at[name] = gl.getUniformLocation(p, name)) };
  }
  const body3d = build(VERT, FRAG), copy = build(QUAD, COPY), glass = build(QUAD, GLASS_FRAG);
  const program = body3d.p, loc = body3d.loc;
  gl.useProgram(program);
  const modelArray = gl.createVertexArray(), quadArray = gl.createVertexArray();
  gl.bindVertexArray(modelArray);

  // ---------- Lưới ----------
  const OUTFIT = 2; // áo: 1 kẻ ngang, 2 xanh rêu thêu bàn tay, 3 yếm nhung, 4 tay đỏ gạch (xem shaders.ts)
  const GROUND = -2.38, UNIT = MODEL.scale;
  const pos = Array.from(new Int16Array(bytes(MODEL.position))), nor = Array.from(new Int8Array(bytes(MODEL.normal)));
  const index = Array.from(new Uint16Array(bytes(MODEL.index)));
  const MATERIAL = { plush: 0, eye: 2, mouth: 2.2 };
  const parts = MODEL.parts.map(([kind, first, count, x, y, z]) => ({ kind, material: MATERIAL[kind], first, count, c: [x, y, z] }));
  const quad = pos.length / 3; // tấm phẳng để vẽ bóng
  for (const [x, z] of [[-2, -1.3], [2, -1.3], [2, 1.3], [-2, 1.3]]) { pos.push(x / UNIT, GROUND / UNIT, z / UNIT); nor.push(0, 127, 0); }
  const shadow = { kind: "shadow", material: 3, first: index.length, count: 6, c: [0, 0, 0] };
  index.push(quad, quad + 1, quad + 2, quad, quad + 2, quad + 3);
  const attribute = (name, data, type, normalized) => {
    gl.bindBuffer(gl.ARRAY_BUFFER, gl.createBuffer());
    gl.bufferData(gl.ARRAY_BUFFER, data, gl.STATIC_DRAW);
    const l = gl.getAttribLocation(program, name);
    gl.enableVertexAttribArray(l);
    gl.vertexAttribPointer(l, 3, type, normalized, 0, 0);
  };
  const extra = (b64) => { const a = new Uint8Array(pos.length); a.set(new Uint8Array(bytes(b64))); return a; }; // tấm bóng để số 0
  attribute("position", new Int16Array(pos), gl.SHORT, false);
  attribute("normal", new Int8Array(nor), gl.BYTE, true);
  for (const name of ["color", "joint", "cloth"]) attribute(name, extra(MODEL[name]), gl.UNSIGNED_BYTE, true);
  gl.bindBuffer(gl.ELEMENT_ARRAY_BUFFER, gl.createBuffer());
  gl.bufferData(gl.ELEMENT_ARRAY_BUFFER, new Uint16Array(index), gl.STATIC_DRAW);
  gl.uniform1f(loc("unit"), UNIT);
  gl.uniform1f(loc("outfit"), OUTFIT);
  gl.uniform1f(loc("size"), MODEL.rest.scale);
  gl.uniform1f(loc("lift"), MODEL.rest.lift);

  // ---------- Ma trận 4×4 theo cột ----------
  const mul = (a, b) => {
    const o = new Float32Array(16);
    for (let c = 0; c < 4; c++) for (let r = 0; r < 4; r++) for (let k = 0; k < 4; k++) o[c * 4 + r] += a[k * 4 + r] * b[c * 4 + k];
    return o;
  };
  const move = (x, y, z) => [1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1, 0, x, y, z, 1];
  const size = (x, y, z) => [x, 0, 0, 0, 0, y, 0, 0, 0, 0, z, 0, 0, 0, 0, 1];
  const rotX = (a) => [1, 0, 0, 0, 0, cos(a), sin(a), 0, 0, -sin(a), cos(a), 0, 0, 0, 0, 1];
  const rotY = (a) => [cos(a), 0, -sin(a), 0, 0, 1, 0, 0, sin(a), 0, cos(a), 0, 0, 0, 0, 1];
  const rotZ = (a) => [cos(a), sin(a), 0, 0, -sin(a), cos(a), 0, 0, 0, 0, 1, 0, 0, 0, 0, 1];
  // Biến đổi quanh điểm tựa p, rồi dời đi d
  const around = (p, steps, d = [0, 0, 0]) => [...steps, move(-p[0], -p[1], -p[2])].reduce(mul, move(p[0] + d[0], p[1] + d[1], p[2] + d[2]));

  const EYE = [0, 0.1, 13];
  const near = 8, far = 18, VIEW = 0.178;
  const tilt = 0.05;
  const camera = mul([1 / VIEW, 0, 0, 0, 0, 1 / VIEW, 0, 0, 0, 0, (far + near) / (near - far), -1, 0, 0, (2 * far * near) / (near - far), 0], mul(rotX(tilt), move(-EYE[0], -EYE[1], -EYE[2])));
  gl.uniformMatrix4fv(loc("camera"), false, camera);
  gl.uniform3fv(loc("eye"), EYE);
  gl.blendFunc(gl.ONE, gl.ONE_MINUS_SRC_ALPHA);
  gl.clearColor(0, 0, 0, 0);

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

  // ---------- Lò xo ----------
  // [độ cứng, độ hãm]: hãm thấp → nảy nhiều
  const SPRING = { layout: [170, 24], body: [90, 11], hand: [130, 12], face: [260, 26], mouth: [700, 42], jump: [520, 30], pom: [160, 7] };
  const springs = {};
  function follow(name, target, kind, dt) {
    const s = springs[name] || (springs[name] = { x: target, v: 0 });
    const [k, c] = SPRING[kind];
    s.v += ((target - s.x) * k - s.v * c) * dt;
    s.x += s.v * dt;
    return s.x;
  }

  // ---------- Tư thế theo trạng thái ----------
  // Tay: [dang ra, đưa ra trước, gập khuỷu lên, gập khuỷu vào trước ngực, xoay lòng bàn tay vào trong], radian; 0 = buông thẳng.
  // A = tay bên trái màn hình, B = bên phải.
  const HANG = () => [0.26, 0.08, 0, 0.25, 1.1];
  const REST = () => ({ yaw: 0, pitch: 0, roll: 0, lean: 0, y: 0, sq: 0, lookX: 0, lookY: 0, lid: 1, joy: 0, talk: 1, lip: 1, A: HANG(), B: HANG() });
  const hop = (p, phase, height) => {
    if (phase < 0.22) p.sq = -0.11 * sin((phase / 0.22) * PI * 0.5);
    else {
      const u = (phase - 0.22) / 0.78;
      p.y = 4 * u * (1 - u) * height;
      p.sq = 0.07 * (1 - u);
    }
  };
  const rand = (a, b) => a + Math.random() * (b - a);
  let act = { name: "wave", from: 0.4, to: 2.6 }; // chào ngay khi xuất hiện
  let gaze = { x: 0, y: 0, until: 0 };

  const POSES = {
    idle(p, t) {
      p.roll = 0.035 * sin(t * 1.1);
      p.yaw = 0.13 * sin(t * 0.6);
      p.lean = 0.015 * sin(t * 1.1 - 0.6);
      if (t > act.to) {
        const name = ["wave", "tilt", "hop", "peek"][Math.floor(rand(0, 4))], from = t + rand(3, 6);
        act = { name, from, to: from + (name === "hop" ? 0.7 : 2) };
      }
      if (t < act.from || t > act.to) return;
      const u = t - act.from;
      if (act.name === "wave") {
        p.B = [1.35, 0.15, 1.35 + 0.35 * sin(u * 9), 0, 0];
        p.roll = -0.1; p.lip = 1.12;
      } else if (act.name === "tilt") {
        p.roll = 0.2; p.lookX = 0.4;
      } else if (act.name === "hop") {
        hop(p, u / 0.7, 0.28);
      } else {
        p.yaw = 0.5 * sin((u / 2) * PI * 2); p.lookX = sin((u / 2) * PI * 2);
      }
    },
    // Chăm chú nhìn tay người dùng: chụm tay, mắt mở to, gật đầu
    listening(p, t) {
      p.pitch = 0.1 + 0.09 * max(0, sin(t * 2.6)) ** 3;
      p.roll = 0.07 * sin(t * 0.9);
      p.lid = 1.16; p.lookY = -0.2; p.lip = 0.9;
      p.A = [0.25, 0.55, 0, 1.25, 0.3];
      p.B = [0.25, 0.5, 0, 1.15, 0.3];
    },
    // Nghiêng đầu nhìn lên, một tay gõ gõ dưới cằm
    thinking(p, t) {
      p.roll = -0.17 + 0.03 * sin(t * 1.4);
      p.yaw = 0.2; p.pitch = -0.1;
      p.lookX = 0.8 + 0.25 * sin(t * 0.9); p.lookY = 1;
      p.lip = 0.62;
      p.B = [0.35, 0.9, 0.3, 1.5 + 0.08 * max(0, sin(t * 7)), 0.4];
    },
    // Miệng nhún theo nhịp âm tiết giả, tay và đầu diễn tả theo câu
    speaking(p, t) {
      const syll = min(1, abs(sin(t * 8.3) * 0.7 + sin(t * 13.1) * 0.45));
      const phrase = min(1, 0.35 + max(0, sin(t * 1.7) + 0.75));
      p.talk = 1 + 1.1 * syll * phrase;
      p.lip = 1 - 0.28 * syll * phrase;
      p.pitch = 0.055 * sin(t * 4.1); p.yaw = 0.2 * sin(t * 1.3); p.roll = 0.07 * sin(t * 2.1);
      p.sq = 0.018 * sin(t * 8.3); p.lean = 0.03 * sin(t * 2.1 - 0.5);
      const beat = sin(t * 1.9);
      p.A = [0.5 + 0.3 * max(0, beat), 0.45, 0.6 + 0.6 * max(0, beat) + 0.1 * sin(t * 8.3), 0.7, 0.2];
      p.B = [0.5 + 0.3 * max(0, -beat), 0.45, 0.6 + 0.6 * max(0, -beat) + 0.1 * sin(t * 8.3 + 1), 0.7, 0.2];
    },
    // Nhảy cẫng mấy cái rồi đung đưa, vẫy tay
    happy(p, t) {
      const jumping = t < 2.2;
      p.joy = 1; p.lip = 1.15; p.talk = 1.25;
      if (jumping) hop(p, (t % 0.73) / 0.73, 0.22);
      p.roll = 0.12 * sin(t * (jumping ? 4.3 : 2.6)); p.lean = 0.04 * sin(t * 2.6 - 0.6);
      p.B = [1.6, 0.15, 1.2 + 0.3 * sin(t * 10), 0, 0];
      p.A = jumping ? [1.6, 0.15, 1.2 - 0.3 * sin(t * 10), 0, 0] : HANG();
    },
  };

  // ---------- Vòng lặp ----------
  const NECK = 0.08 * MODEL.rest.scale + MODEL.rest.lift;
  let bones = [], neck = null, pom = [0, 0];
  let mood = "idle", since = 0, still = false, clock = 0, last = 0, blinkAt = 2, first = true;

  function step(dt) {
    clock += dt;
    const p = REST();
    POSES[mood](p, still ? 3 : clock - since);
    if (still) { p.y = 0; p.sq = 0; }
    else {
      p.sq += 0.012 * sin(clock * 2.1); // thở
      if (clock > gaze.until) gaze = { x: rand(-0.5, 0.5), y: rand(-0.3, 0.4), until: clock + rand(0.7, 2.4) };
      p.lookX += gaze.x; p.lookY += gaze.y;
      if (clock > blinkAt + 0.13) blinkAt = clock + (Math.random() < 0.2 ? 0.12 : rand(1.8, 4.5));
    }
    const shut = !still && clock > blinkAt;

    const y = max(-0.02, follow("y", p.y, "jump", dt)), sq = follow("sq", p.sq, "jump", dt);
    const yaw = follow("yaw", (view ? view.pet.turn : 0) + p.yaw + p.lookX * 0.1, "body", dt), pitch = follow("pitch", p.pitch - p.lookY * 0.05, "body", dt);
    const roll = follow("roll", p.roll, "body", dt), lean = follow("lean", p.lean, "body", dt);
    const lookX = follow("lookX", p.lookX, "face", dt), lookY = follow("lookY", p.lookY, "face", dt);
    const lid = max(0.07, follow("lid", shut ? 0.06 : p.lid, "mouth", dt)), joy = follow("joy", p.joy, "face", dt);
    const talk = max(0.6, follow("talk", p.talk, "mouth", dt)), lip = follow("lip", p.lip, "face", dt);
    // Quả bông trên mũ lắc trễ theo đầu
    const bob = [follow("bobX", springs.roll.v * 0.09 - springs.yaw.v * 0.03, "pom", dt), follow("bobZ", -springs.pitch.v * 0.08 + springs.y.v * 0.02, "pom", dt)];
    pom = bob.map((v) => max(-0.16, min(0.16, v)));

    const root = around([0, GROUND, 0], [size(1 - sq * 0.6, 1 + sq, 1 - sq * 0.6)], [0, y, 0]);
    const body = mul(root, around([0, GROUND, 0], [rotZ(lean), rotY(yaw * 0.45)]));
    const head = mul(body, around([0, NECK, 0], [rotZ(roll), rotY(yaw * 0.55), rotX(pitch)]));
    for (const [i, id] of ["A", "B"].entries()) {
      const s = i ? 1 : -1, [out, front, bend, fold, twist] = p[id].map((v, k) => follow(id + k, v, "hand", dt));
      const shoulder = [s * MODEL.shoulder[0], MODEL.shoulder[1], MODEL.shoulder[2]];
      const { spread } = MODEL.rest, elbow = [shoulder[0] + s * sin(spread) * MODEL.upper, shoulder[1] - cos(spread) * MODEL.upper, shoulder[2]];
      // Đưa tay từ dáng nặn (dang ra "spread") về buông thẳng, rồi ra trước, rồi dang ra
      const upper = mul(body, around(shoulder, [rotZ(s * out), rotX(-front), rotZ(-s * spread)]));
      bones[i] = upper;
      bones[i + 2] = mul(upper, around(elbow, [rotZ(s * (spread + bend)), rotY(-s * fold * 0.55), rotX(-fold), rotY(-s * twist), rotZ(-s * spread)]));
    }
    shadow.model = move(0, 0, 0);
    shadow.fade = 0.38 * (1 - min(y * 1.6, 0.7));
    neck = head;
    for (const q of parts) {
      const { kind, c } = q;
      q.curve = 0;
      if (kind === "plush") q.model = body;
      else if (kind === "eye") {
        q.curve = joy * 9;
        q.material = joy > 0.4 ? 2.2 : 2; // mắt cười thành nét, không còn đốm sáng
        q.model = mul(head, around(c, [size(1 + (1 - min(1, lid)) * 0.1 + joy * 0.3, lid * (1 - joy * 0.62), 1)], [lookX * 0.03, lookY * 0.025 + joy * 0.03, joy * 0.03]));
      } else q.model = mul(head, around(c, [size(lip, talk, 1)], [lookX * 0.02, lookY * 0.012, 0]));
    }
  }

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
    gl.viewport(0, 0, petSize, petSize);
    gl.enable(gl.DEPTH_TEST);
    gl.enable(gl.BLEND);
    gl.depthMask(true);
    gl.clear(gl.COLOR_BUFFER_BIT | gl.DEPTH_BUFFER_BIT);
    gl.useProgram(program);
    gl.bindVertexArray(modelArray);
    gl.uniformMatrix4fv(loc("head"), false, neck);
    gl.uniform2fv(loc("pom"), pom);
    bones.forEach((m, i) => gl.uniformMatrix4fv(loc(`arm[${i}]`), false, m));
    for (const q of [shadow, ...parts]) {
      gl.depthMask(q !== shadow);
      gl.uniformMatrix4fv(loc("model"), false, q.model);
      gl.uniform3fv(loc("center"), q.c);
      gl.uniform1f(loc("material"), q.material);
      gl.uniform1f(loc("curve"), q.curve || 0);
      gl.uniform1f(loc("fade"), shadow.fade);
      gl.drawElements(gl.TRIANGLES, q.count, gl.UNSIGNED_SHORT, q.first * 2);
    }
    gl.bindFramebuffer(gl.READ_FRAMEBUFFER, petMsaa);
    gl.bindFramebuffer(gl.DRAW_FRAMEBUFFER, petFb);
    gl.blitFramebuffer(0, 0, petSize, petSize, 0, 0, petSize, petSize, gl.COLOR_BUFFER_BIT, gl.NEAREST);
    gl.disable(gl.DEPTH_TEST);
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
    for (let i = 0; i < steps; i++) { step(dt / steps); flow(dt / steps); }
    draw(min(dt, 0.05));
    if (first) { first = false; onState(true); }
  }
  raf = requestAnimationFrame(frame);

  return {
    set(next) {
      still = !!next.reduced;
      view = next;
      arrange(next.glass);
      if (next.mood === mood || !POSES[next.mood]) return;
      mood = next.mood;
      since = clock;
      if (mood === "idle") act = { name: "", from: 0, to: rand(1, 3) };
      if (!still && springs.sq) springs.sq.v -= 1.4; // nhún nhẹ mỗi lần đổi trạng thái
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

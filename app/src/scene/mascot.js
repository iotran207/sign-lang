// Linh vật vải (nặn bằng mascot/export_app.py): đầu, vai, khuỷu, mắt, miệng đều là lò xo đuổi theo tư thế đích của trạng
// thái, nên có đà, nảy và trễ tự nhiên. Khi ký (sign), hai tay và mười ngón diễn lại chuyển động của người thật.
// Dùng ở cảnh camera (engine.js) và ở khung ký trong hộp trả lời (signer.js).
import { MASCOT_MODEL } from "./mascotModel";
import { FRAG, VERT } from "./shaders";

export function buildProgram(gl, vertex, fragment) {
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

// [độ cứng, độ hãm]: hãm thấp → nảy nhiều
const SPRING = { layout: [170, 24], body: [90, 11], hand: [130, 12], face: [260, 26], mouth: [700, 42], jump: [520, 30], pom: [160, 7] };
export function createSprings() {
  const springs = {};
  const follow = (name, target, kind, dt) => {
    const s = springs[name] || (springs[name] = { x: target, v: 0 });
    const [k, c] = SPRING[kind];
    s.v += ((target - s.x) * k - s.v * c) * dt;
    s.x += s.v * dt;
    return s.x;
  };
  return { springs, follow };
}

export function createMascot(gl) {
  const { sin, cos, abs, max, min, PI } = Math;
  const MODEL = MASCOT_MODEL;
  const bytes = (b64) => Uint8Array.from(atob(b64), (c) => c.charCodeAt(0)).buffer;
  const { p: program, loc } = buildProgram(gl, VERT, FRAG);
  gl.useProgram(program);
  const modelArray = gl.createVertexArray();
  gl.bindVertexArray(modelArray);

  // ---------- Lưới ----------
  const OUTFIT = 2; // áo: 1 kẻ ngang, 2 xanh rêu thêu bàn tay, 3 yếm nhung, 4 tay đỏ gạch (xem shaders.ts)
  const GROUND = -2.38, UNIT = MODEL.scale;
  const pos = Array.from(new Int16Array(bytes(MODEL.position))), nor = Array.from(new Int8Array(bytes(MODEL.normal)));
  const index = Array.from(new Uint16Array(bytes(MODEL.index)));
  const MATERIAL = { hand: 0, plush: 0, eye: 2, mouth: 2.2 };
  const parts = MODEL.parts.map(([kind, first, count, x, y, z]) => ({ kind, material: MATERIAL[kind], first, count, c: [x, y, z] }));
  const quad = pos.length / 3; // tấm phẳng để vẽ bóng
  for (const [x, z] of [[-2, -1.3], [2, -1.3], [2, 1.3], [-2, 1.3]]) { pos.push(x / UNIT, GROUND / UNIT, z / UNIT); nor.push(0, 127, 0); }
  const shadow = { kind: "shadow", material: 3, first: index.length, count: 6, c: [0, 0, 0] };
  index.push(quad, quad + 1, quad + 2, quad, quad + 2, quad + 3);
  const attribute = (name, data, type, normalized, n = 3) => {
    gl.bindBuffer(gl.ARRAY_BUFFER, gl.createBuffer());
    gl.bufferData(gl.ARRAY_BUFFER, data, gl.STATIC_DRAW);
    const l = gl.getAttribLocation(program, name);
    gl.enableVertexAttribArray(l);
    gl.vertexAttribPointer(l, n, type, normalized, 0, 0);
  };
  // Bốn đỉnh cuối là tấm bóng: màu để số 0, bám hoàn toàn vào xương 0
  const extra = (b64, n) => { const a = new Uint8Array((pos.length / 3) * n); a.set(new Uint8Array(bytes(b64))); return a; };
  const weight = extra(MODEL.weight, 4);
  for (let i = 0; i < 4; i++) weight[(quad + i) * 4] = 255;
  attribute("position", new Int16Array(pos), gl.SHORT, false);
  attribute("normal", new Int8Array(nor), gl.BYTE, true);
  for (const name of ["color", "cloth"]) attribute(name, extra(MODEL[name], 3), gl.UNSIGNED_BYTE, true);
  attribute("bone", extra(MODEL.bone, 4), gl.UNSIGNED_BYTE, false, 4);
  attribute("weight", weight, gl.UNSIGNED_BYTE, true, 4);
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

  const { springs, follow } = createSprings();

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
      if (calm) return;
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

  // ---------- Khớp tay ----------
  // Từ 23 điểm (vai, khuỷu, 21 điểm bàn tay) lúc nặn và lúc này, tính 18 xương: cánh tay, cẳng tay, bàn tay, 15 đốt ngón.
  const sub = (a, b) => [a[0] - b[0], a[1] - b[1], a[2] - b[2]], dot = (a, b) => a[0] * b[0] + a[1] * b[1] + a[2] * b[2];
  const cross = (a, b) => [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]];
  const unit3 = (a) => { const l = Math.hypot(...a) || 1e-6; return [a[0] / l, a[1] / l, a[2] / l]; };
  // Ma trận xoay 3×3 theo cột
  const mul3 = (a, b) => { const o = new Array(9).fill(0); for (let c = 0; c < 3; c++) for (let r = 0; r < 3; r++) for (let k = 0; k < 3; k++) o[c * 3 + r] += a[k * 3 + r] * b[c * 3 + k]; return o; };
  const turn3 = (m, v) => [0, 1, 2].map((r) => m[r] * v[0] + m[3 + r] * v[1] + m[6 + r] * v[2]);
  const flip3 = (m) => [m[0], m[3], m[6], m[1], m[4], m[7], m[2], m[5], m[8]];
  function spin(axis, angle) {
    const [x, y, z] = axis, c = cos(angle), s = sin(angle), t = 1 - c;
    return [t * x * x + c, t * x * y + s * z, t * x * z - s * y, t * x * y - s * z, t * y * y + c, t * y * z + s * x, t * x * z + s * y, t * y * z - s * x, t * z * z + c];
  }
  // Xoay ít nhất để hướng a thành hướng b (đều dài 1)
  function toward(a, b) {
    const axis = cross(a, b), l = Math.hypot(...axis);
    return l < 1e-5 ? spin([1, 0, 0], 0) : spin(axis.map((v) => v / l), Math.atan2(l, dot(a, b)));
  }
  const point = (m, p) => [0, 1, 2].map((r) => m[r] * p[0] + m[4 + r] * p[1] + m[8 + r] * p[2] + m[12 + r]);
  // Xương đi từ đoạn a→b sang A→B với phép xoay R; dài ngắn khác nhau thì kéo dọc theo xương
  function bone3(R, a, b, A, B) {
    const d = sub(b, a), l = Math.hypot(...d) || 1e-6, k = Math.hypot(...sub(B, A)) / l - 1, u = d.map((v) => v / l), U = turn3(R, u), o = new Float32Array(16);
    for (let c = 0; c < 3; c++) for (let r = 0; r < 3; r++) o[c * 4 + r] = R[c * 3 + r] + k * U[r] * u[c];
    for (let r = 0; r < 3; r++) o[12 + r] = A[r] - (o[r] * a[0] + o[4 + r] * a[1] + o[8 + r] * a[2]);
    o[15] = 1;
    return o;
  }
  const HAND = 2, FINGERS = [1, 5, 9, 13, 17].map((k) => k + HAND);
  const palmAxes = (q) => {
    const y = unit3(sub(q[HAND + 9], q[HAND])), z = unit3(cross(sub(q[HAND + 5], q[HAND + 17]), y));
    return [...cross(y, z), ...y, ...z];
  };
  const REST_ARM = [-1, 1].map((s) => MODEL.points.map(([x, y, z]) => [s * x, y, z]));
  const twists = [0, 0];
  function solveArm(a, A, side) {
    const [s, e, w] = a, [S, E, W] = A;
    const upper = toward(unit3(sub(e, s)), unit3(sub(E, S)));
    const palm = mul3(palmAxes(A), flip3(palmAxes(a)));
    // Cẳng tay xoắn theo một nửa bàn tay, như xương người
    const along = unit3(sub(W, E)), swing = mul3(toward(turn3(upper, unit3(sub(w, e))), along), upper), flat = (v) => unit3(sub(v, along.map((c) => c * dot(v, along))));
    const probe = palmAxes(a).slice(0, 3), from = flat(turn3(swing, probe)), to = flat(turn3(palm, probe));
    let angle = Math.atan2(dot(cross(from, to), along), dot(from, to));
    angle += Math.round((twists[side] - angle) / (2 * PI)) * 2 * PI; // không nhảy vòng khi đi qua 180°
    if (abs(angle) > 1.5 * PI) angle -= Math.sign(angle) * 2 * PI;
    twists[side] = angle;
    const out = [bone3(upper, s, e, S, E), bone3(mul3(spin(along, angle * 0.5), swing), e, w, E, W), bone3(palm, w, a[HAND + 9], W, A[HAND + 9])];
    for (const f of FINGERS) {
      let R = palm;
      for (let k = f; k < f + 3; k++) {
        R = mul3(toward(unit3(turn3(R, sub(a[k + 1], a[k]))), unit3(sub(A[k + 1], A[k]))), R);
        out.push(bone3(R, a[k], a[k + 1], A[k], A[k + 1]));
      }
    }
    return out;
  }

  // ---------- Ký hiệu ----------
  // Mỗi từ là một dãy khung hình, mỗi khung có khuỷu và 21 điểm của từng bàn tay (đơn vị của mô hình, xem mascot/export_signs.py).
  const BLEND = 0.26; // giây chuyển từ từ này sang từ kia
  let calm = false; // chỉ đứng thở, không tự vẫy tay: ở khung ký, vẫy vu vơ dễ bị hiểu là đang ký
  let queue = [], at = 0, time = 0, gapFrom = null, mix = 0, speed = 1, events = {}, shown = null;
  const live = [null, null]; // khớp của dáng thường, để vào và ra khỏi lúc ký cho êm
  const ease = (x) => { x = max(0, min(1, x)); return x * x * (3 - 2 * x); };
  const lerpArms = (a, b, k) => a.map((arm, i) => arm.map((q, j) => q.map((v, c) => v + (b[i][j][c] - v) * k)));
  function frameOf(clip, t) {
    const f = max(0, min(clip.frames.length - 1, t * clip.fps)), i = Math.floor(f), next = clip.frames[min(i + 1, clip.frames.length - 1)];
    return lerpArms(clip.frames[i], next, f - i);
  }
  function play(dt) {
    if (at < queue.length) {
      const clip = queue[at];
      mix = min(1, mix + dt / BLEND);
      time += dt * speed;
      if (gapFrom) {
        shown = lerpArms(gapFrom, clip.frames[0], ease(time / BLEND));
        if (time >= BLEND) { gapFrom = null; time = 0; events.onWord?.(at); }
      } else {
        shown = frameOf(clip, time);
        if (time * clip.fps >= clip.frames.length - 1) { gapFrom = shown; time = 0; at++; if (at >= queue.length) events.onDone?.(); }
      }
      return shown;
    }
    mix = max(0, mix - dt / 0.4);
    return mix > 0 ? shown : null;
  }
  // Thân và mặt theo tay: nghiêng về phía tay đang ký, cúi khi tay xuống thấp, đổi nét mặt theo từ
  function lean3(p, arms) {
    const up = arms.map((arm) => ease((arm[1][1] + 1.15) / 0.5)), one = (up[1] - up[0]) * mix, low = max(0, min(1, -(arms[0][1][1] + arms[1][1][1]) / 1.4)) * min(up[0], up[1]) * mix;
    const face = queue[min(at, queue.length - 1)]?.face ?? "";
    Object.assign(p, { yaw: 0.16 * one, roll: -0.05 * one + 0.02 * sin(clock * 1.7), lean: -0.03 * one, pitch: 0.05 + 0.1 * low, sq: 0, y: 0, lip: 1, talk: 1, joy: 0, lookX: 0.4 * one, lookY: -0.3 * low });
    if (face === "sad") { p.talk = -0.9; p.pitch += 0.08; p.lid = 0.8; }
    else if (face === "happy") { p.joy = 1; p.talk = 1.3; }
  }

  // ---------- Vòng lặp ----------
  const NECK = 0.08 * MODEL.rest.scale + MODEL.rest.lift;
  let bones = [], pom = [0, 0];
  let mood = "idle", since = 0, still = false, clock = 0, blinkAt = 2;

  // turn: quay mặt sang bên (radian)
  function step(dt, turn) {
    clock += dt;
    const p = REST();
    POSES[mood](p, still ? 3 : clock - since);
    const signing = play(dt); // khớp hai tay lúc đang ký, null nếu không ký
    if (signing) lean3(p, signing);
    if (still) { p.y = 0; p.sq = 0; }
    else {
      p.sq += 0.012 * sin(clock * 2.1); // thở
      if (clock > gaze.until) gaze = { x: rand(-0.5, 0.5), y: rand(-0.3, 0.4), until: clock + rand(0.7, 2.4) };
      p.lookX += gaze.x; p.lookY += gaze.y;
      if (clock > blinkAt + 0.13) blinkAt = clock + (Math.random() < 0.2 ? 0.12 : rand(1.8, 4.5));
    }
    const shut = !still && clock > blinkAt;

    const y = max(-0.02, follow("y", p.y, "jump", dt)), sq = follow("sq", p.sq, "jump", dt);
    const yaw = follow("yaw", turn * (signing ? 0 : 1) + p.yaw + p.lookX * 0.1, "body", dt), pitch = follow("pitch", p.pitch - p.lookY * 0.05, "body", dt);
    const roll = follow("roll", p.roll, "body", dt), lean = follow("lean", p.lean, "body", dt);
    const lookX = follow("lookX", p.lookX, "face", dt), lookY = follow("lookY", p.lookY, "face", dt);
    const lid = max(0.07, follow("lid", shut ? 0.06 : p.lid, "mouth", dt)), joy = follow("joy", p.joy, "face", dt);
    const talk = follow("talk", p.talk, "mouth", dt), lip = follow("lip", p.lip, "face", dt);
    // Quả bông trên mũ lắc trễ theo đầu
    const bob = [follow("bobX", springs.roll.v * 0.09 - springs.yaw.v * 0.03, "pom", dt), follow("bobZ", -springs.pitch.v * 0.08 + springs.y.v * 0.02, "pom", dt)];
    pom = bob.map((v) => max(-0.16, min(0.16, v)));

    const root = around([0, GROUND, 0], [size(1 - sq * 0.6, 1 + sq, 1 - sq * 0.6)], [0, y, 0]);
    const body = mul(root, around([0, GROUND, 0], [rotZ(lean), rotY(yaw * 0.45)]));
    const head = mul(body, around([0, NECK, 0], [rotZ(roll), rotY(yaw * 0.55), rotX(pitch)]));
    bones = [body, head];
    for (const [i, id] of ["A", "B"].entries()) {
      const s = i ? 1 : -1, [out, front, bend, fold, twist] = p[id].map((v, k) => follow(id + k, v, "hand", dt));
      const { spread } = MODEL.rest, [shoulder, elbow] = REST_ARM[i];
      // Đưa tay từ dáng nặn (dang ra "spread") về buông thẳng, rồi ra trước, rồi dang ra
      const upper = around(shoulder, [rotZ(s * out), rotX(-front), rotZ(-s * spread)]);
      const fore = mul(upper, around(elbow, [rotZ(s * (spread + bend)), rotY(-s * fold * 0.55), rotX(-fold), rotY(-s * twist), rotZ(-s * spread)]));
      const calm = REST_ARM[i].map((q, k) => (k ? point(fore, q) : q));
      live[i] = calm;
      const want = signing ? signing[i].map((q, k) => q.map((v, a) => calm[k + 1][a] + (v - calm[k + 1][a]) * mix)) : calm.slice(1);
      bones.push(...solveArm(REST_ARM[i], [shoulder, ...want], i).map((m) => mul(body, m)));
    }
    shadow.model = move(0, 0, 0);
    shadow.fade = 0.38 * (1 - min(y * 1.6, 0.7));
    for (const q of parts) {
      const { kind, c } = q;
      q.curve = 0;
      if (kind === "plush" || kind === "hand") q.model = body;
      else if (kind === "eye") {
        q.curve = joy * 9;
        q.material = joy > 0.4 ? 2.2 : 2; // mắt cười thành nét, không còn đốm sáng
        q.model = mul(head, around(c, [size(1 + (1 - min(1, lid)) * 0.1 + joy * 0.3, lid * (1 - joy * 0.62), 1)], [lookX * 0.03, lookY * 0.025 + joy * 0.03, joy * 0.03]));
      } else q.model = mul(head, around(c, [size(lip, talk, 1)], [lookX * 0.02, lookY * 0.012, 0]));
    }
  }

  // Vẽ vào khung đang dùng (vuông, size điểm ảnh, có chiều sâu)
  function paint(size) {
    gl.viewport(0, 0, size, size);
    gl.enable(gl.DEPTH_TEST);
    gl.enable(gl.BLEND);
    gl.blendFunc(gl.ONE, gl.ONE_MINUS_SRC_ALPHA);
    gl.depthMask(true);
    gl.clearColor(0, 0, 0, 0);
    gl.clear(gl.COLOR_BUFFER_BIT | gl.DEPTH_BUFFER_BIT);
    gl.useProgram(program);
    gl.bindVertexArray(modelArray);
    gl.uniform2fv(loc("pom"), pom);
    const all = new Float32Array(bones.length * 16);
    bones.forEach((m, i) => all.set(m, i * 16));
    gl.uniformMatrix4fv(loc("bones[0]"), false, all);
    for (const q of [shadow, ...parts]) {
      gl.depthMask(q !== shadow);
      gl.uniformMatrix4fv(loc("bones[0]"), false, q.model); // mắt, miệng, bóng bám hết vào xương 0
      gl.uniform3fv(loc("center"), q.c);
      gl.uniform1f(loc("material"), q.material);
      gl.uniform1f(loc("curve"), q.curve || 0);
      gl.uniform1f(loc("fade"), shadow.fade);
      gl.drawElements(gl.TRIANGLES, q.count, gl.UNSIGNED_SHORT, q.first * 2);
    }
    // Viền sẫm quanh bàn tay: vẽ lại mặt sau, phồng ra một chút
    const hand = parts.find((q) => q.kind === "hand");
    gl.enable(gl.CULL_FACE);
    gl.cullFace(gl.FRONT);
    gl.uniformMatrix4fv(loc("bones[0]"), false, hand.model);
    gl.uniform1f(loc("material"), 4);
    gl.uniform1f(loc("puff"), 0.0125);
    gl.drawElements(gl.TRIANGLES, hand.count, gl.UNSIGNED_SHORT, hand.first * 2);
    gl.uniform1f(loc("puff"), 0);
    gl.disable(gl.CULL_FACE);
    gl.disable(gl.DEPTH_TEST);
  }

  return {
    step,
    paint,
    setStill: (on) => (still = on),
    setCalm: (on) => (calm = on),
    setMood(next) {
      if (next === mood || !POSES[next]) return;
      mood = next;
      since = clock;
      if (mood === "idle") act = { name: "", from: 0, to: rand(1, 3) };
      if (!still && springs.sq) springs.sq.v -= 1.4; // nhún nhẹ mỗi lần đổi trạng thái
    },
    // clips: [{ frames, fps, face }]; onWord(i) khi bắt đầu từ thứ i, onDone khi ký xong
    sign(clips, on = {}, rate = 1) {
      gapFrom = shown && mix > 0 ? shown : live[0] ? live.map((q) => q.slice(1)) : null;
      [queue, at, time, events, speed] = [clips, 0, 0, on, rate];
      if (!gapFrom && clips.length) gapFrom = clips[0].frames[0];
    },
    rest() {
      queue = [];
      events = {};
    },
  };
}

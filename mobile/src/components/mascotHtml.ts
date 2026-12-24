// Trang HTML vẽ linh vật 3D (kỳ giông "Cute Axolotl", xem mascotModel.ts) trong WebView bằng WebGL thuần, không tải gì từ mạng.
// Mô hình gốc không có cử động: mỗi phần là một lò xo đuổi theo tư thế đích của trạng thái, nên có đà, nảy và trễ tự nhiên.
// React Native điều khiển qua window.mascot.set(mood, reduced, fps).
import { MASCOT_MODEL } from "./mascotModel";

export const MASCOT_HTML = `<!doctype html>
<html><head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width,initial-scale=1,maximum-scale=1,user-scalable=no">
<style>html, body { margin: 0; height: 100%; background: transparent; overflow: hidden; } canvas { display: block; width: 100%; height: 100%; }</style>
</head><body>
<canvas id="c"></canvas>
<script type="x-shader" id="vert">
  attribute vec3 position, normal;
  uniform mat4 model, camera;
  uniform vec3 center;
  uniform float unit, curve;
  varying vec3 vRest, vWorld, vNormal;
  void main() {
    vec3 p = position * unit;
    vRest = p;
    p.y -= curve * (p.x - center.x) * (p.x - center.x); // uốn mắt thành "^" khi cười
    vec4 w = model * vec4(p, 1.0);
    vWorld = w.xyz;
    vNormal = mat3(model) * normal;
    gl_Position = camera * w;
  }
</script>
<script type="x-shader" id="frag">
  precision highp float;
  uniform float material, fade, neck;
  uniform vec3 eye;
  varying vec3 vRest, vWorld, vNormal;
  void main() {
    if (material > 2.5) {           // bóng mềm dưới chân
      float d = length(vRest.xz / vec2(1.25, 0.8));
      gl_FragColor = vec4(0.0, 0.0, 0.0, fade * exp(-d * d * 3.0) * smoothstep(1.6, 1.0, d));
      return;
    }
    vec3 n = normalize(vNormal), v = normalize(eye - vWorld), r = reflect(-v, n);
    vec3 key = normalize(vec3(-0.45, 0.75, 0.75));
    vec3 base = material < 0.5 ? vec3(0.93, 0.90, 0.915) : material < 1.5 ? vec3(0.86, 0.13, 0.21) : vec3(0.012, 0.010, 0.014);
    float wrap = clamp(dot(n, key) * 0.6 + 0.4, 0.0, 1.0);
    float facing = clamp(dot(n, v), 0.0, 1.0);
    // Chỗ khuất dưới đầu tối dần, như trong ảnh gốc của tác giả
    float under = mix(1.0, 0.62, neck * smoothstep(-1.55, -0.95, vRest.y));
    vec3 light = mix(vec3(0.42, 0.35, 0.45), vec3(0.56, 0.58, 0.63), n.y * 0.5 + 0.5) + vec3(0.66, 0.62, 0.57) * wrap * wrap;
    vec3 col = base * light * under;
    if (material < 1.5) {
      col += base * vec3(1.0, 0.8, 0.85) * pow(1.0 - facing, 3.0) * 0.28;
      col += vec3(1.0) * pow(max(dot(r, key), 0.0), 18.0) * (material < 0.5 ? 0.05 : 0.14);
    } else if (material < 2.1) {    // mắt bóng như men
      col += vec3(1.0) * smoothstep(0.90, 0.93, dot(r, normalize(vec3(-0.40, 0.62, 0.68))));
      col += vec3(0.5) * smoothstep(0.965, 0.985, dot(r, normalize(vec3(0.42, -0.35, 0.84))));
      col += vec3(0.10, 0.11, 0.15) * pow(1.0 - facing, 2.0);
    }
    gl_FragColor = vec4(pow(min(col, 1.0), vec3(1.0 / 2.2)), 1.0);
  }
</script>
<script>
  const post = (msg) => window.ReactNativeWebView && window.ReactNativeWebView.postMessage(JSON.stringify(msg));
  try {
    const { sin, cos, abs, max, min, PI } = Math;
    const MODEL = ${JSON.stringify(MASCOT_MODEL)};
    const bytes = (b64) => Uint8Array.from(atob(b64), (c) => c.charCodeAt(0)).buffer;
    const canvas = document.getElementById("c");
    const gl = canvas.getContext("webgl", { alpha: true, premultipliedAlpha: true, antialias: true });
    if (!gl) throw new Error("webgl");
    canvas.addEventListener("webglcontextlost", () => post({ type: "error", message: "webgl" }));

    const program = gl.createProgram();
    for (const [type, id] of [[gl.VERTEX_SHADER, "vert"], [gl.FRAGMENT_SHADER, "frag"]]) {
      const sh = gl.createShader(type);
      gl.shaderSource(sh, document.getElementById(id).textContent);
      gl.compileShader(sh);
      if (!gl.getShaderParameter(sh, gl.COMPILE_STATUS)) throw new Error(gl.getShaderInfoLog(sh));
      gl.attachShader(program, sh);
    }
    gl.linkProgram(program);
    if (!gl.getProgramParameter(program, gl.LINK_STATUS)) throw new Error(gl.getProgramInfoLog(program));
    gl.useProgram(program);
    const at = {};
    const loc = (name) => at[name] || (at[name] = gl.getUniformLocation(program, name));

    // ---------- Lưới ----------
    const GROUND = -2.4, UNIT = MODEL.scale;
    const pos = Array.from(new Int16Array(bytes(MODEL.position))), nor = Array.from(new Int8Array(bytes(MODEL.normal)));
    const index = Array.from(new Uint16Array(bytes(MODEL.index)));
    const parts = MODEL.parts.map(([kind, material, first, count, x, y, z]) => ({ kind, material: kind === "mouth" ? 2.2 : material, first, count, c: [x, y, z], s: x < 0 ? -1 : 1 }));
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
    attribute("position", new Int16Array(pos), gl.SHORT, false);
    attribute("normal", new Int8Array(nor), gl.BYTE, true);
    gl.bindBuffer(gl.ELEMENT_ARRAY_BUFFER, gl.createBuffer());
    gl.bufferData(gl.ELEMENT_ARRAY_BUFFER, new Uint16Array(index), gl.STATIC_DRAW);
    gl.uniform1f(loc("unit"), UNIT);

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
    gl.enable(gl.DEPTH_TEST);
    gl.enable(gl.BLEND);
    gl.blendFunc(gl.ONE, gl.ONE_MINUS_SRC_ALPHA);
    gl.clearColor(0, 0, 0, 0);

    // ---------- Lò xo ----------
    // [độ cứng, độ hãm]: hãm thấp → nảy nhiều
    const SPRING = { body: [90, 11], hand: [130, 12], face: [260, 26], mouth: [700, 42], jump: [520, 30], gill: [160, 7] };
    const springs = {};
    function follow(name, target, kind, dt) {
      const s = springs[name] || (springs[name] = { x: target, v: 0 });
      const [k, c] = SPRING[kind];
      s.v += ((target - s.x) * k - s.v * c) * dt;
      s.x += s.v * dt;
      return s.x;
    }

    // ---------- Tư thế theo trạng thái ----------
    // Tay: [dời ra ngoài, dời lên, dời ra trước, độ dài, góc giơ]. A = tay bên trái màn hình, B = bên phải.
    const REST = () => ({
      yaw: 0, pitch: 0, roll: 0, lean: 0, y: 0, sq: 0, lookX: 0, lookY: 0, lid: 1, joy: 0, talk: 1, lip: 1,
      A: [0, 0, 0, 1, 0], B: [0, 0, 0, 1, 0],
    });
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
          p.B = [0.14, 0.1, 0.12, 2, 0.45 + 0.42 * sin(u * 11)];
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
        p.A = [-0.3, 0.02, 0.22, 1.15, 0.1];
        p.B = [-0.3, 0.02, 0.22, 1.15, 0.1];
      },
      // Nghiêng đầu nhìn lên, một tay gõ gõ dưới cằm
      thinking(p, t) {
        p.roll = -0.17 + 0.03 * sin(t * 1.4);
        p.yaw = 0.2; p.pitch = -0.1;
        p.lookX = 0.8 + 0.25 * sin(t * 0.9); p.lookY = 1;
        p.lip = 0.62;
        p.B = [-0.22, 0.1 + 0.05 * max(0, sin(t * 7)), 0.4, 1.35, 0.35];
      },
      // Miệng nhún theo nhịp âm tiết giả, tay và đầu diễn tả theo câu
      speaking(p, t) {
        const syll = min(1, abs(sin(t * 8.3) * 0.7 + sin(t * 13.1) * 0.45));
        const phrase = min(1, 0.35 + max(0, sin(t * 1.7) + 0.75));
        p.talk = 1 + 2.1 * syll * phrase;
        p.lip = 1 - 0.28 * syll * phrase;
        p.pitch = 0.055 * sin(t * 4.1); p.yaw = 0.2 * sin(t * 1.3); p.roll = 0.07 * sin(t * 2.1);
        p.sq = 0.018 * sin(t * 8.3); p.lean = 0.03 * sin(t * 2.1 - 0.5);
        const beat = sin(t * 1.9);
        p.A = [0.1, 0.03 + 0.08 * max(0, beat), 0.15, 1.6, 0.15 + 0.5 * max(0, beat) + 0.12 * sin(t * 8.3)];
        p.B = [0.1, 0.03 + 0.08 * max(0, -beat), 0.15, 1.6, 0.15 + 0.5 * max(0, -beat) + 0.12 * sin(t * 8.3 + 1)];
      },
      // Nhảy cẫng mấy cái rồi đung đưa, vẫy tay
      happy(p, t) {
        const jumping = t < 2.2;
        p.joy = 1; p.lip = 1.15; p.talk = 1.25;
        if (jumping) hop(p, (t % 0.73) / 0.73, 0.22);
        p.roll = 0.12 * sin(t * (jumping ? 4.3 : 2.6)); p.lean = 0.04 * sin(t * 2.6 - 0.6);
        p.B = [0.14, 0.1, 0.12, 2, 0.55 + 0.35 * sin(t * 10)];
        p.A = jumping ? [0.14, 0.1, 0.12, 2, 0.55 - 0.35 * sin(t * 10)] : [0, 0, 0, 1.1, 0];
      },
    };

    // ---------- Vòng lặp ----------
    let mood = "idle", since = 0, still = false, minGap = 0, clock = 0, last = 0, blinkAt = 2, first = true;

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
      const yaw = follow("yaw", p.yaw + p.lookX * 0.1, "body", dt), pitch = follow("pitch", p.pitch - p.lookY * 0.05, "body", dt);
      const roll = follow("roll", p.roll, "body", dt), lean = follow("lean", p.lean, "body", dt);
      const lookX = follow("lookX", p.lookX, "face", dt), lookY = follow("lookY", p.lookY, "face", dt);
      const lid = max(0.07, follow("lid", shut ? 0.06 : p.lid, "mouth", dt)), joy = follow("joy", p.joy, "face", dt);
      const talk = max(0.6, follow("talk", p.talk, "mouth", dt)), lip = follow("lip", p.lip, "face", dt);
      const flap = follow("flap", -springs.y.v * 0.1 - springs.pitch.v * 0.12, "gill", dt), sway = follow("sway", springs.roll.v * 0.22 + springs.yaw.v * 0.1, "gill", dt);

      const root = around([0, GROUND, 0], [size(1 - sq * 0.6, 1 + sq, 1 - sq * 0.6)], [0, y, 0]);
      const body = mul(root, around([0, GROUND, 0], [rotZ(lean), rotY(yaw * 0.35)]));
      const head = mul(body, around([0, -0.85, 0], [rotZ(roll), rotY(yaw * 0.65), rotX(pitch)]));
      shadow.model = move(0, 0, 0);
      shadow.fade = 0.38 * (1 - min(y * 1.6, 0.7));
      for (const q of parts) {
        const { kind, c, s } = q;
        q.curve = 0;
        if (kind === "body" || kind === "foot") q.model = body;
        else if (kind === "head" || kind === "dot") q.model = head;
        else if (kind === "eye") {
          q.curve = joy * 13;
          q.material = joy > 0.4 ? 2.2 : 2; // mắt cười thành nét, không còn đốm sáng
          q.model = mul(head, around(c, [size(1 + (1 - min(1, lid)) * 0.1 + joy * 0.12, lid * (1 - joy * 0.62), 1)], [lookX * 0.035, lookY * 0.03 + joy * 0.07, joy * 0.07]));
        } else if (kind === "mouth") {
          q.model = mul(head, around(c, [size(lip, talk, 1)], [lookX * 0.02, lookY * 0.012, 0]));
        } else if (kind === "gill") {
          // Mang phập phồng nhẹ, vẫy trễ theo chuyển động của đầu
          const ripple = still ? 0 : 0.045 * sin(clock * 2.3 - c[1] * 2.2);
          q.model = mul(head, around([s * 0.85, c[1] * 0.8, c[2]], [rotZ(s * (flap + ripple) + sway), rotY(s * ripple)]));
        } else {
          const id = s < 0 ? "A" : "B", [dx, dy, dz, len, ang] = p[id].map((v, i) => follow(id + i, v, "hand", dt));
          q.model = mul(body, around([c[0] - s * 0.14, c[1], c[2] - 0.05], [rotZ(s * ang), size(len, 1, 1)], [s * dx, dy, dz]));
        }
      }
    }

    let ratio = min((window.devicePixelRatio || 1) * 1.2, 2.5), frames = 0, spent = 0;
    function resize() {
      canvas.width = Math.round(window.innerWidth * ratio);
      canvas.height = Math.round(window.innerHeight * ratio);
      gl.viewport(0, 0, canvas.width, canvas.height);
    }
    window.addEventListener("resize", resize);
    resize();

    function draw() {
      gl.clear(gl.COLOR_BUFFER_BIT | gl.DEPTH_BUFFER_BIT);
      for (const q of [shadow, ...parts]) {
        gl.depthMask(q !== shadow);
        gl.uniformMatrix4fv(loc("model"), false, q.model);
        gl.uniform3fv(loc("center"), q.c);
        gl.uniform1f(loc("material"), q.material);
        gl.uniform1f(loc("curve"), q.curve || 0);
        gl.uniform1f(loc("fade"), shadow.fade);
        gl.uniform1f(loc("neck"), q.kind === "body" ? 1 : 0);
        gl.drawElements(gl.TRIANGLES, q.count, gl.UNSIGNED_SHORT, q.first * 2);
      }
    }

    function frame(now) {
      requestAnimationFrame(frame);
      if (now - last < minGap) return;
      // Máy vẽ không kịp (dưới ~22 hình/giây) → giảm độ nét, nhường GPU cho phần nhận diện tay
      spent += min(200, now - last);
      if (++frames === 45) {
        if (spent / frames > 45 && ratio > 0.8) { ratio *= 0.7; resize(); }
        frames = spent = 0;
      }
      const dt = min(0.05, (now - last) / 1000);
      last = now;
      for (let i = 0; i < 4; i++) step(dt / 4); // bước nhỏ để lò xo cứng vẫn ổn định
      draw();
      if (first) { first = false; post({ type: "ready" }); }
    }
    requestAnimationFrame(frame);

    window.mascot = {
      set(next, reduced, fps) {
        still = !!reduced;
        minGap = 1000 / fps - 4;
        if (next === mood || !POSES[next]) return;
        mood = next;
        since = clock;
        if (next === "idle") act = { name: "", from: 0, to: rand(1, 3) };
        if (!still && springs.sq) springs.sq.v -= 1.4; // nhún nhẹ mỗi lần đổi trạng thái
      },
    };
  } catch (e) {
    post({ type: "error", message: String(e && e.message || e) });
    console.error(e);
  }
</script>
</body></html>`;

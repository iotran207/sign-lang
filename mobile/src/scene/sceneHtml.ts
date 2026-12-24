// Cả cảnh màn chính vẽ trong một WebView bằng WebGL2: ảnh biển → linh vật → mặt kính của các nút. Không tải gì từ mạng.
// - Linh vật (kỳ giông "Cute Axolotl", xem mascotModel.ts): mô hình gốc không có cử động, mỗi phần là một lò xo đuổi theo
//   tư thế đích của trạng thái, nên có đà, nảy và trễ tự nhiên.
// - Kính: khúc xạ đúng những gì nằm sau nó, kể cả linh vật đang cử động. Hai mặt kính lại gần nhau thì chảy vào nhau.
//   Công thức bẻ cong ở viền, tách màu và các thông số lò xo lấy từ Liquid Glass UI (https://github.com/bilalgursen/liquid-glass),
//   MIT License, Copyright (c) 2026 Bilal Abdullah Gürşen.
// Chữ và biểu tượng do React Native vẽ đè lên. Điều khiển qua window.scene.set({...}) và window.scene.press(id, on, x, y).
import { MASCOT_MODEL } from "./mascotModel";
import { PHOTO } from "./photo";

export const SCENE_HTML = `<!doctype html>
<html><head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width,initial-scale=1,maximum-scale=1,user-scalable=no">
<style>html, body { margin: 0; height: 100%; background: #2f7f82; overflow: hidden; } canvas { display: block; width: 100%; height: 100%; }</style>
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
    vec3 light = mix(vec3(0.47, 0.35, 0.33), vec3(0.58, 0.57, 0.55), n.y * 0.5 + 0.5) + vec3(0.70, 0.63, 0.50) * wrap * wrap;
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
<script type="x-shader" id="quad">#version 300 es
  in vec2 a;
  uniform vec4 box;                 // tâm và nửa kích thước, toạ độ -1..1
  out vec2 uv;
  void main() { uv = a * 0.5 + 0.5; gl_Position = vec4(box.xy + a * box.zw, 0.0, 1.0); }
</script>
<script type="x-shader" id="copy">#version 300 es
  precision highp float;
  uniform sampler2D tex;
  uniform vec4 shade;               // màu phủ (rgb) và độ phủ
  in vec2 uv;
  out vec4 color;
  void main() { color = texture(tex, uv); color.rgb = mix(color.rgb, shade.rgb * color.a, shade.a); }
</script>
<script type="x-shader" id="glass">#version 300 es
  precision highp float;
  #define N 6
  #define GOO 15.0                  // khoảng chảy: hai nút cách nhau 10 pt thì vẫn rời
  uniform sampler2D tex;
  uniform vec2 size;                // điểm (pt)
  uniform float unit, night;        // điểm ảnh trên mỗi pt
  uniform int count;
  uniform vec4 panes[N];             // tâm, nửa kích thước
  uniform vec4 tint[N];
  uniform vec4 touch[N];            // chỗ chạm, độ sáng, bán kính bo
  out vec4 color;

  float rect(vec2 p, vec2 b, float r) { vec2 q = abs(p) - b + r; return length(max(q, 0.0)) + min(max(q.x, q.y), 0.0) - r; }
  float field(vec2 p) {
    float d = 1e3;
    for (int i = 0; i < count; i++) {
      float e = rect(p - panes[i].xy, panes[i].zw, min(touch[i].w, min(panes[i].z, panes[i].w)));
      float h = max(GOO - abs(d - e), 0.0) / GOO;
      d = min(d, e) - h * h * GOO * 0.25;   // gần nhau thì chảy vào nhau
    }
    return d;
  }
  vec3 seen(vec2 p, float lod) { return textureLod(tex, clamp(vec2(p.x / size.x, 1.0 - p.y / size.y), 0.002, 0.998), lod).rgb; }
  // Kính mờ nhẹ: gom vài mẫu quanh điểm cần xem
  vec3 frost(vec2 p, float r) {
    if (r < 0.3) return seen(p, 0.0);
    float lod = max(log2(r * unit) - 0.6, 0.0);
    vec3 sum = seen(p, lod);
    for (int i = 0; i < 6; i++) { float a = float(i) * 1.0472 + 0.4; sum += seen(p + r * vec2(cos(a), sin(a)), lod); }
    return sum / 7.0;
  }

  void main() {
    vec2 p = vec2(gl_FragCoord.x / unit, size.y - gl_FragCoord.y / unit);
    float d = field(p);
    vec2 sun = normalize(vec2(-0.55, -0.83));

    // Bóng đổ mềm, và vệt nắng xuyên qua kính hắt xuống phía khuất
    float below = field(p - vec2(3.0, 9.0));
    float dark = 0.30 * exp(-max(below, 0.0) / 9.0) * smoothstep(-1.0, 3.0, d);
    float gleam = exp(-pow((field(p + sun * 13.0) + 3.0) / 4.5, 2.0)) * smoothstep(0.0, 4.0, d) * (1.0 - night);
    vec4 outer = vec4(vec3(1.0, 0.86, 0.55) * gleam * 0.20, dark);
    float edgeAA = 0.75 / unit;
    float mask = 1.0 - smoothstep(-edgeAA, edgeAA, d);
    if (mask <= 0.0) { color = outer; return; }

    vec2 e = vec2(0.6, 0.0);
    vec2 way = normalize(vec2(field(p + e.xy) - field(p - e.xy), field(p + e.yx) - field(p - e.yx)) + 1e-6);

    // Màu, độ mờ của mặt kính gần nhất (pha dần ở chỗ hai mặt chảy vào nhau)
    vec4 stain = vec4(0.0);
    float total = 0.0, glow = 0.0, half0 = 30.0;
    for (int i = 0; i < count; i++) {
      float di = rect(p - panes[i].xy, panes[i].zw, min(touch[i].w, min(panes[i].z, panes[i].w)));
      float w = exp(-max(di + 8.0, 0.0) * 0.35);
      stain += tint[i] * w;
      half0 += (min(panes[i].z, panes[i].w) - 30.0) * w / (1.0 + w);
      total += w;
      vec2 g = (p - touch[i].xy) / 46.0;
      glow += touch[i].z * exp(-dot(g, g)) * smoothstep(4.0, -4.0, di);
    }
    stain /= max(total, 1e-4);

    // Viền dày bẻ cong ảnh phía sau vào trong; càng sát mép càng mạnh, mỗi màu lệch một ít
    float bevel = clamp(half0 * 0.72, 9.0, 24.0);
    float x = clamp(-d / bevel, 0.0, 1.0);
    float curve = 1.0 - sqrt((2.0 - x) * x);
    vec2 pull = way * curve * bevel * 2.3;
    vec2 at = p - pull;
    vec2 part = pull * 0.2;
    float soft = mix(1.7, 0.5, curve) * (1.0 + 3.5 * smoothstep(0.36, 0.48, stain.a)); // thẻ có chữ thì mờ hơn cho dễ đọc
    vec3 a = frost(at + part, soft), b = frost(at + part * 0.5, soft), c = frost(at, soft), f = frost(at - part * 0.5, soft), g = frost(at - part, soft);
    vec3 glass = vec3((a.r * 2.0 + b.r) / 3.0, (b.g + 2.0 * c.g + f.g) / 4.0, (f.b + g.b * 2.0) / 3.0);
    glass = mix(vec3(dot(glass, vec3(0.2126, 0.7152, 0.0722))), glass, 1.25);
    glass = mix(glass, stain.rgb, stain.a * mix(1.0, 0.45, curve));

    // Ánh sáng: phản chiếu mặt trên, viền sáng phía nắng và phía đối diện, bóng trong lòng kính
    float facing = dot(way, sun);
    float rim = smoothstep(2.1, 0.5, -d) * smoothstep(-0.2, 0.5, -d + 0.4);
    float lit = pow(max(facing, 0.0), 2.0) + 0.65 * pow(max(-facing, 0.0), 2.5) + 0.10;
    glass += (1.0 - glass * 0.6) * rim * lit * mix(0.95, 0.55, night);
    glass += vec3(1.0, 0.97, 0.9) * 0.16 * pow(curve, 1.4) * max(facing, 0.0);
    glass *= 1.0 - 0.20 * pow(curve, 1.2) * max(-facing, 0.0);
    float line = smoothstep(5.5, 3.2, -d) * smoothstep(1.6, 3.2, -d);
    glass *= 1.0 - 0.10 * line * (1.0 - lit);
    glass = mix(glass, vec3(1.0), min(glow, 0.6));
    color = mix(outer, vec4(clamp(glass, 0.0, 1.0), 1.0), mask);
  }
</script>
<script>
  const post = (msg) => window.ReactNativeWebView && window.ReactNativeWebView.postMessage(JSON.stringify(msg));
  try {
    const { sin, cos, abs, max, min, PI } = Math;
    const MODEL = ${JSON.stringify(MASCOT_MODEL)};
    const bytes = (b64) => Uint8Array.from(atob(b64), (c) => c.charCodeAt(0)).buffer;
    const canvas = document.getElementById("c");
    const gl = canvas.getContext("webgl2", { alpha: false, antialias: false, powerPreference: "high-performance" });
    if (!gl) throw new Error("webgl");
    canvas.addEventListener("webglcontextlost", () => post({ type: "error", message: "webgl" }));

    function build(vertex, fragment) {
      const p = gl.createProgram();
      for (const [type, id] of [[gl.VERTEX_SHADER, vertex], [gl.FRAGMENT_SHADER, fragment]]) {
        const sh = gl.createShader(type);
        gl.shaderSource(sh, document.getElementById(id).textContent.trim());
        gl.compileShader(sh);
        if (!gl.getShaderParameter(sh, gl.COMPILE_STATUS)) throw new Error(id + ": " + gl.getShaderInfoLog(sh));
        gl.attachShader(p, sh);
      }
      gl.linkProgram(p);
      if (!gl.getProgramParameter(p, gl.LINK_STATUS)) throw new Error(gl.getProgramInfoLog(p));
      const at = {};
      return { p, loc: (name) => at[name] || (at[name] = gl.getUniformLocation(p, name)) };
    }
    const body3d = build("vert", "frag"), copy = build("quad", "copy"), glass = build("quad", "glass");
    const program = body3d.p, loc = body3d.loc;
    gl.useProgram(program);
    const modelArray = gl.createVertexArray(), quadArray = gl.createVertexArray();
    gl.bindVertexArray(modelArray);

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
    image.onerror = () => post({ type: "error", message: "photo" });
    image.src = "${PHOTO}";

    // ---------- Lò xo ----------
    // [độ cứng, độ hãm]: hãm thấp → nảy nhiều
    const SPRING = { layout: [170, 24], body: [90, 11], hand: [130, 12], face: [260, 26], mouth: [700, 42], jump: [520, 30], gill: [160, 7] };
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
    let mood = "idle", since = 0, still = false, minGap = 30, clock = 0, last = 0, blinkAt = 2, first = true;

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

    // ---------- Mặt kính ----------
    // Lò xo theo tốc độ góc (rad/s) và tỉ số hãm; dưới 1 là có nảy.
    const GLASS = { grow: [10.8, 0.75], melt: [20, 1], move: [14, 0.75], swellX: [17, 0.42], swellY: [12, 0.34], light: [16, 0.9] };
    const spring = (s, target, [w, z], dt) => {
      s.v += (w * w * (target - s.x) - 2 * z * w * s.v) * dt;
      s.x += s.v * dt;
      return s.x;
    };
    const panes = new Map();
    let view = null; // bố cục mới nhất từ React Native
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
    let ratio = min(window.devicePixelRatio || 1, 1.75), frames = 0, spent = 0;
    function resize() {
      canvas.width = Math.round(window.innerWidth * ratio);
      canvas.height = Math.round(window.innerHeight * ratio);
      gl.bindTexture(gl.TEXTURE_2D, sceneTex);
      gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA8, canvas.width, canvas.height, 0, gl.RGBA, gl.UNSIGNED_BYTE, null);
      gl.bindFramebuffer(gl.FRAMEBUFFER, sceneFb);
      gl.framebufferTexture2D(gl.FRAMEBUFFER, gl.COLOR_ATTACHMENT0, gl.TEXTURE_2D, sceneTex, 0);
    }
    window.addEventListener("resize", resize);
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
      gl.bindFramebuffer(gl.READ_FRAMEBUFFER, petMsaa);
      gl.bindFramebuffer(gl.DRAW_FRAMEBUFFER, petFb);
      gl.blitFramebuffer(0, 0, petSize, petSize, 0, 0, petSize, petSize, gl.COLOR_BUFFER_BIT, gl.NEAREST);
      gl.disable(gl.DEPTH_TEST);
    }

    // Dán một ảnh vào khung x, y, w, h (pt, gốc ở góc trên trái)
    function paste(tex, x, y, w, h, shade) {
      const W = window.innerWidth, H = window.innerHeight;
      gl.bindTexture(gl.TEXTURE_2D, tex);
      gl.uniform4f(copy.loc("box"), ((x + w / 2) / W) * 2 - 1, 1 - ((y + h / 2) / H) * 2, w / W, h / H);
      gl.uniform4fv(copy.loc("shade"), shade);
      gl.drawArrays(gl.TRIANGLE_STRIP, 0, 4);
    }

    function draw(dt) {
      const W = window.innerWidth, H = window.innerHeight, v = view;
      const lift = follow("lift", v.lift, "layout", dt), night = follow("night", v.night, "layout", dt);
      const px = follow("petX", v.pet.x, "layout", dt), py = follow("petY", v.pet.y, "layout", dt), ps = follow("petS", v.pet.size, "layout", dt);
      const shown = max(0, min(1, follow("petA", v.pet.shown ? 1 : 0, "layout", dt)));
      const n = Math.round(max(64, v.pet.size * ratio) / 16) * 16;
      if (n !== petSize) resizePet(n);
      if (shown > 0.02) drawPet();

      gl.bindVertexArray(quadArray);
      gl.useProgram(copy.p);
      gl.bindFramebuffer(gl.FRAMEBUFFER, sceneFb);
      gl.viewport(0, 0, canvas.width, canvas.height);
      gl.disable(gl.BLEND);
      const dusk = [0.015, 0.07, 0.10, 0.70 * night];
      paste(photo, v.photo.x, v.photo.y - lift, v.photo.w, v.photo.h, dusk);
      gl.enable(gl.BLEND);
      if (shown > 0.02) { const s = ps * (0.6 + 0.4 * shown); paste(petTex, px + (ps - s) / 2, py + (ps - s) * 0.88, s, s, [0.015, 0.07, 0.10, 0.24 * night]); }
      gl.bindTexture(gl.TEXTURE_2D, sceneTex);
      gl.generateMipmap(gl.TEXTURE_2D);

      gl.bindFramebuffer(gl.FRAMEBUFFER, null);
      gl.disable(gl.BLEND);
      paste(sceneTex, 0, 0, W, H, [0, 0, 0, 0]);

      // Kính: chỉ tô vùng quanh các mặt kính, tách nhóm trên/dưới cho nhẹ
      gl.useProgram(glass.p);
      gl.enable(gl.BLEND);
      gl.enable(gl.SCISSOR_TEST);
      gl.uniform4f(glass.loc("box"), 0, 0, 1, 1);
      gl.uniform2f(glass.loc("size"), W, H);
      gl.uniform1f(glass.loc("unit"), canvas.width / W);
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

    function frame(now) {
      requestAnimationFrame(frame);
      // Kính đang chuyển động thì vẽ đủ nhịp; lúc yên thì 30 hình/giây, nhường GPU cho phần nhận diện tay
      const lively = [...panes.values()].some((q) => q.gone || q.down || abs(q.w.v) + abs(q.x.v) + abs(q.sx.v) * 20 > 6);
      if (now - last < (lively ? 12 : minGap) || !view || !photoReady) return;
      spent += min(200, now - last);
      if (++frames === 45) {
        // Máy vẽ không kịp (dưới ~22 hình/giây) → giảm độ nét của cảnh; chữ vẫn nét vì không nằm trong cảnh
        if (spent / frames > 45 && ratio > 0.8) { ratio *= 0.75; resize(); }
        frames = spent = 0;
      }
      const dt = min(0.05, (now - last) / 1000);
      last = now;
      for (let i = 0; i < 4; i++) { step(dt / 4); flow(dt / 4); } // bước nhỏ để lò xo cứng vẫn ổn định
      draw(dt);
      if (first) { first = false; post({ type: "ready" }); }
    }
    requestAnimationFrame(frame);

    window.scene = {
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
    };
    post({ type: "loaded" });
  } catch (e) {
    post({ type: "error", message: String(e && e.message || e) });
    console.error(e);
  }
</script>
</body></html>`;

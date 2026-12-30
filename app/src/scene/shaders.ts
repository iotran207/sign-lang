// Mã đồ hoạ (GLSL) của cảnh màn chính: linh vật, tấm phẳng, mặt kính. Dùng trong engine.js.
// Công thức bẻ cong ở viền và tách màu của kính lấy từ Liquid Glass UI (https://github.com/bilalgursen/liquid-glass),
// MIT License, Copyright (c) 2026 Bilal Abdullah Gürşen.

// Linh vật vải: đầu, cánh tay, cẳng tay xoay theo khớp, chỗ nối pha dần nhờ trọng số của từng đỉnh (joint).
export const VERT = `#version 300 es
in vec3 position, normal, color, joint, cloth; // joint: đầu, cánh tay, cẳng tay · cloth: loại vải, phần tay áo, khoảng cách tới cổ tay
uniform mat4 model, camera, head, arm[4];      // arm: cánh tay trái màn hình, phải, cẳng tay trái, phải
uniform vec3 center, eye;
uniform vec2 pom;                              // quả bông trên mũ đung đưa trễ
uniform float unit, curve;
out vec3 vRest, vWorld, vNormal, vColor, vCloth;
void main() {
  vec3 p = position * unit;
  vRest = p;
  vColor = color * color;
  vCloth = vec3(floor(cloth.x * 255.0 / 40.0 + 0.5), cloth.y, cloth.z * 2.0);
  if (vCloth.x == 1.0 && p.y > 1.2) p.xz += pom;
  p.y -= curve * (p.x - center.x) * (p.x - center.x); // uốn mắt thành "^" khi cười
  int side = p.x < 0.0 ? 0 : 1;
  mat4 m = model * (1.0 - joint.x - joint.y - joint.z) + head * joint.x + arm[side] * joint.y + arm[side + 2] * joint.z;
  vec4 w = m * vec4(p, 1.0);
  vWorld = w.xyz;
  vNormal = mat3(m) * normal;
  gl_Position = camera * w;
}`;

export const FRAG = `#version 300 es
precision highp float;
uniform float material, fade, lift, size;
uniform vec3 eye;
in vec3 vRest, vWorld, vNormal, vColor, vCloth;
out vec4 color;

float hash(vec3 p) { p = fract(p * 0.3183099 + 0.1); p *= 17.0; return fract(p.x * p.y * p.z * (p.x + p.y + p.z)); }
float noise(vec3 x) {
  vec3 i = floor(x), f = fract(x); f = f * f * (3.0 - 2.0 * f);
  return mix(mix(mix(hash(i), hash(i + vec3(1, 0, 0)), f.x), mix(hash(i + vec3(0, 1, 0)), hash(i + vec3(1, 1, 0)), f.x), f.y),
             mix(mix(hash(i + vec3(0, 0, 1)), hash(i + vec3(1, 0, 1)), f.x), mix(hash(i + vec3(0, 1, 1)), hash(i + vec3(1, 1, 1)), f.x), f.y), f.z);
}
// Hoạ tiết thổ cẩm trên áo len, mỗi ô lưới là một mũi đan (rgb, a = có hoạ tiết)
vec4 motif(vec2 q) {
  const vec4 R = vec4(0.50, 0.082, 0.035, 1.0), M = vec4(0.76, 0.40, 0.085, 1.0), T = vec4(0.12, 0.30, 0.25, 1.0), none = vec4(0.0);
  q = floor(q);
  float r = q.y, c = mod(q.x, 12.0), d = abs(c - 6.0);
  if (vCloth.y >= 0.5) {                    // cổ tay áo
    if (r == 9.0 || r == 21.0 || r == 13.0 || r == 17.0) return M;
    if (r == 11.0 || r == 19.0) return mod(r, 2.0) > 0.0 ? R : M;
    return r == 15.0 ? T : r > 13.0 && r < 17.0 ? R : none;
  }
  float y = r - 4.0;                        // yếm cổ
  if (y == 0.0 || y == 16.0) return M;
  if (y == 2.0 || y == 14.0) return mod(c, 2.0) < 1.0 ? R : none;
  if (y >= 3.0 && y <= 13.0) {
    float e = d + abs(y - 8.0);
    if (e <= 1.0 || e == 5.0) return M;
    if (e == 2.0 || e == 3.0) return R;
    if (e >= 8.0 && e <= 9.0) return T;
  }
  float t = abs(mod(c, 6.0) - 3.0), h = r - 34.0; // răng cưa, rồi gấu áo
  if (y >= 18.0 && y <= 21.0 && t <= 21.0 - y) return R;
  if (h == 0.0 || h == 6.0) return M;
  if (h >= 1.0 && h <= 5.0) { float k = t + abs(h - 3.0); if (k <= 1.0) return M; if (k == 3.0) return R; }
  return none;
}

void main() {
  if (material > 2.5) {           // bóng mềm dưới chân
    float d = length(vRest.xz / vec2(1.25, 0.8));
    color = vec4(0.0, 0.0, 0.0, fade * exp(-d * d * 3.0) * smoothstep(1.6, 1.0, d));
    return;
  }
  vec3 n = normalize(vNormal), v = normalize(eye - vWorld), p = (vRest - vec3(0.0, lift, 0.0)) / size;
  vec3 key = normalize(vec3(-0.45, 0.75, 0.75)), base = vColor;
  float kind = floor(vCloth.x + 0.5), around = atan(p.x, p.z), weave = 0.5;
  if (kind == 5.0) {              // áo len
    vec2 q = vec2(around / 6.2831853 * 240.0, (vCloth.y < 0.5 ? 0.1 - p.y : vCloth.z) / 0.0225);
    vec2 step1 = vec2(dFdx(q.x), dFdx(q.y)) * 0.25, step2 = vec2(dFdy(q.x), dFdy(q.y)) * 0.25;
    if (abs(step1.x) > 9.0 || abs(step2.x) > 9.0) step1 = step2 = vec2(0.0); // đường nối sau lưng
    vec4 yarn = (motif(q + step1 + step2) + motif(q + step1 - step2) + motif(q - step1 + step2) + motif(q - step1 - step2)) * 0.25;
    float shade = clamp(dot(base, vec3(1.0)) / 0.2272, 0.25, 1.05); // giữ bóng khuất đã tính lúc nặn
    base = base * (1.0 - yarn.a) + yarn.rgb * shade;
    vec2 f = fract(q);
    float loop = fract(q.y + abs(f.x - 0.5) * 1.1), fine = 1.0 - smoothstep(0.35, 0.9, max(fwidth(p.x), fwidth(p.y)) / 0.0225);
    weave = mix(0.45, smoothstep(0.0, 0.35, loop) * smoothstep(1.0, 0.65, loop), fine);
  } else if (kind == 3.0) weave = 0.5 + 0.35 * sin(p.x * 95.0);    // nhung tăm
  else if (kind == 2.0) weave = 0.5 + 0.4 * sin(around * 86.0);    // bo gân
  else weave = noise(p * 34.0);                                    // nỉ
  if (material < 0.5) base *= (0.84 + 0.28 * weave) * (0.95 + 0.1 * noise(p * 2.3));
  float wrap = clamp(dot(n, key) * 0.6 + 0.4, 0.0, 1.0), facing = clamp(dot(n, v), 0.0, 1.0);
  vec3 light = mix(vec3(0.44, 0.35, 0.29), vec3(0.62, 0.61, 0.58), n.y * 0.5 + 0.5) + vec3(0.92, 0.84, 0.68) * wrap * wrap;
  vec3 c = base * light + (base * 0.5 + 0.03) * pow(1.0 - facing, 3.0) * 0.45; // sợi vải bắt sáng ở rìa
  if (material > 1.5 && material < 2.1) c += vec3(0.75) * smoothstep(0.93, 0.96, dot(reflect(-v, n), normalize(vec3(-0.40, 0.62, 0.68)))); // mắt
  color = vec4(pow(min(c, 1.0), vec3(1.0 / 2.2)), 1.0);
}`;

export const QUAD = `#version 300 es
in vec2 a;
uniform vec4 box;                 // tâm và nửa kích thước, toạ độ -1..1
out vec2 uv;
void main() { uv = a * 0.5 + 0.5; gl_Position = vec4(box.xy + a * box.zw, 0.0, 1.0); }`;

export const COPY = `#version 300 es
precision highp float;
uniform sampler2D tex;
uniform vec4 shade;               // màu phủ (rgb) và độ phủ
in vec2 uv;
out vec4 color;
void main() { color = texture(tex, uv); color.rgb = mix(color.rgb, shade.rgb * color.a, shade.a); }`;

export const GLASS = `#version 300 es
precision highp float;
#define N 6
#define GOO 15.0                  // khoảng chảy: hai nút cách nhau 10 pt thì vẫn rời
uniform sampler2D tex;
uniform vec2 size;                // điểm (pt)
uniform float unit, grain, night; // điểm ảnh trên mỗi pt: của màn hình, của ảnh phía sau kính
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
  float lod = max(log2(r * grain) + 0.3, 0.0);
  return (seen(p + r * vec2(0.7, 0.3), lod) + seen(p + r * vec2(-0.3, 0.7), lod) + seen(p + r * vec2(-0.7, -0.3), lod) + seen(p + r * vec2(0.3, -0.7), lod)) * 0.25;
}

void main() {
  vec2 p = vec2(gl_FragCoord.x / unit, size.y - gl_FragCoord.y / unit);
  float d = field(p);
  if (d > 32.0) { color = vec4(0.0); return; } // ngoài tầm bóng đổ
  vec2 sun = normalize(vec2(-0.55, -0.83));

  // Bóng đổ mềm
  vec4 outer = vec4(0.0);
  if (d > -1.0) outer.a = 0.24 * exp(-max(field(p - vec2(3.0, 9.0)), 0.0) / 9.0) * smoothstep(-1.0, 3.0, d);
  float edgeAA = 0.75 / unit;
  float mask = 1.0 - smoothstep(-edgeAA, edgeAA, d);
  if (mask <= 0.0) { color = outer; return; }

  // Lòng kính phẳng, chỉ viền mới cong: không cần tìm hướng dốc ở giữa
  vec2 e = vec2(0.6, 0.0);
  vec2 way = d > -25.0 ? normalize(vec2(field(p + e.xy) - field(p - e.xy), field(p + e.yx) - field(p - e.yx)) + 1e-6) : vec2(0.0);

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
  float soft = mix(1.7, 0.5, curve) * (1.0 + 3.5 * smoothstep(0.62, 0.68, stain.a)); // thẻ có chữ thì mờ hơn cho dễ đọc
  vec3 glass = frost(at, soft);
  if (curve > 0.01) { glass.r = frost(at + part * 0.8, soft).r; glass.b = frost(at - part * 0.8, soft).b; }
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
}`;

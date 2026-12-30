// Mã đồ hoạ (GLSL) của cảnh màn chính: linh vật, tấm phẳng, mặt kính. Dùng trong engine.js.
// Công thức bẻ cong ở viền và tách màu của kính lấy từ Liquid Glass UI (https://github.com/bilalgursen/liquid-glass),
// MIT License, Copyright (c) 2026 Bilal Abdullah Gürşen.

export const VERT = `attribute vec3 position, normal;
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
}`;

export const FRAG = `precision highp float;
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

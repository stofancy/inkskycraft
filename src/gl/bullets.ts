// 敌弹：实例化 SDF 渲染（增透明角早退减少混合填充率）。
import { PLAY_H, PLAY_W } from '../types';
import type { Post } from './post';
import { Program, type GL } from './util';

export const BULLET_SHAPES = ['orb', 'rice', 'needle', 'star', 'ring', 'petal', 'big', 'crystal', 'flame', 'ember'] as const;
export type BulletShape = (typeof BULLET_SHAPES)[number];

const VS = `#version 300 es
layout(location=0) in vec4 aA;  // x, y, angle, size
layout(location=1) in vec4 aB;  // shape, r, g, b
layout(location=2) in vec4 aC;  // age, alpha, seed, speed
uniform vec2 uView;
uniform float uMotion;
out vec2 vP;
flat out vec4 vB;
flat out vec4 vC;
flat out float vTrail;
// 能叠加的两样本事：x 会弯，拖钩尾；y 会裂，中间留缝，0..1 是张开多少，负数没有。
flat out vec2 vGift;
void main() {
  float gift = aC.y - 2.0, bent = step(4.0, gift);
  vGift = vec2(gift < 0.0 ? 0.0 : bent, gift < 0.0 ? -1.0 : gift - 4.0 * bent - 1.0);
  vec2 corner = vec2(float(gl_VertexID & 1), float(gl_VertexID >> 1)) * 2.0 - 1.0;
  float hit = fract(abs(aB.x)) * sign(aB.x);
  float spawn = clamp(hit == 0.0 && aA.w > 0.0 ? aC.x / 0.14 : 1.0, 0.0, 1.0);
  float grow = mix(2.2, 1.0, spawn * spawn);
  float ext = 2.4 * grow;
  vec2 local = corner * aA.w * ext;
  float c = cos(aA.z), s = sin(aA.z);
  vec2 p = aA.xy + vec2(local.x * c - local.y * s, local.x * s + local.y * c);
  gl_Position = vec4(p.x / uView.x * 2.0 - 1.0, 1.0 - p.y / uView.y * 2.0, 0.0, 1.0);
  vP = corner * ext;
  vB = vec4(floor(abs(aB.x)), aB.yzw);
  vC = vec4(aC.x, min(aC.y, 1.0) * mix(0.25, 1.0, spawn), aC.z, hit);
  vTrail = aC.w;
  if (hit != 0.0) {
    // 敌弹复用年龄和种子槽，按飞行年龄算笔锋相位。减动态时只留静态纹理。
    int shape = int(vB.x);
    float rate = shape == 3 ? 3.2 : shape == 4 ? -2.4 : shape == 6 ? 1.6 : shape == 8 ? 13.0 : 6.0;
    float phase = aC.z * 6.2831853 + aC.x * rate * uMotion;
    vC.xz = vec2(cos(phase), sin(phase));
  }
}`;

const FS = `#version 300 es
precision highp float;
in vec2 vP;
flat in vec4 vB;
flat in vec4 vC;
flat in float vTrail;
flat in vec2 vGift;
uniform float uTime;
uniform float uIntensity;
uniform vec3 uGlare;
out vec4 o;
float sdRhombus(vec2 p, vec2 b) {
  p = abs(p);
  vec2 q = b * vec2(1.0, -1.0);
  float h = clamp(dot(b - 2.0 * p, q) / dot(q, q), -1.0, 1.0);
  float d = length(p - 0.5 * b * vec2(1.0 - h, 1.0 + h));
  return d * sign(p.x * b.y + p.y * b.x - b.x * b.y);
}
float sdStar(vec2 p, float r, float rf) {
  const vec2 k1 = vec2(0.809016994375, -0.587785252292);
  const vec2 k2 = vec2(-k1.x, k1.y);
  p.x = abs(p.x);
  p -= 2.0 * max(dot(k1, p), 0.0) * k1;
  p -= 2.0 * max(dot(k2, p), 0.0) * k2;
  p.x = abs(p.x);
  p.y -= r;
  vec2 ba = rf * vec2(-k1.y, k1.x) - vec2(0, 1);
  float h = clamp(dot(p, ba) / dot(ba, ba), 0.0, r);
  return length(p - ba * h) * sign(p.y * ba.x - p.x * ba.y);
}
void main() {
  int shape = int(vB.x + 0.5);
  vec2 p = vP;
  if (vC.w != 0.0) {
    float hit = abs(vC.w), rad = length(p);
    float px = length(dFdx(p)), aa = px * 0.65;
    float edge = clamp(1.55 * px, 0.12, 0.42);
    // 蓄势只画一枚收束的空心圈。开口朝向实际出弹方向，飞起后才亮实芯和尾迹。
    if (vTrail < 0.0) {
      float ring = hit + 0.50 + 0.52 * (-vTrail);
      float notch = max(0.0, p.x*0.46 - abs(p.y));
      float d = max(abs(rad-ring)-0.105, notch-0.035);
      float tip = length(p-vec2(ring+0.19,0.0))-0.19;
      d = min(d, tip);
      float ink = 1.0-smoothstep(edge-aa,edge+aa,d);
      if (ink < 0.01) discard;
      float light = 1.0-smoothstep(-aa,aa,d);
      vec3 line = mix(vec3(0.012,0.013,0.022),vB.yzw*0.74+vec3(0.32),light);
      float alpha = ink*(0.95+0.05*vTrail);
      o = vec4((line-uGlare)*alpha, alpha);
      return;
    }
    bool hard = vC.w < 0.0;
    vec2 phase = vC.xz;
    float speed = smoothstep(100.0, 400.0, vTrail);
    float back = max(-p.x, 0.0);
    float d, wash = 1.0;
    // 会裂的弹顺着去向留一道缝，两半越分越开。
    float slit = -1.0;
    if (vGift.y >= 0.0) {
      float gap = 0.17 + 0.46 * vGift.y * vGift.y * vGift.y;
      slit = gap - abs(p.y);
      p.y = sign(p.y) * max(0.0, abs(p.y) - gap);
    }
    // 局部 +x 为去向。轮廓和笔锋可以摆动，亮核始终是原位的判定圆。
    if (shape == 9) {
      // 卷焰的实芯沿喷射方向连成带，碎成单枚时也能看清有效范围。
      float ember=p.y-.21*vC.x*max(0.,-p.x);
      float heat=abs(ember)+.16*p.x*p.x;
      float veil=1.-smoothstep(.22,.98,heat);
      float core=1.-smoothstep(.0,.46,heat+.11*vC.z);
      float a=veil*(1.-smoothstep(.51,1.21,abs(p.x)))*.57;
      vec3 light=mix(vec3(1.29,.22,.008),vec3(2.6,1.85,.71),core);
      o=vec4((light*uIntensity-uGlare)*a,a)*vC.y;
      return;
    }
    if (shape == 0) {
      d = rad - 0.88;
    } else if (shape == 1) {
      // 柳叶收尖，叶脉留白。
      float y = p.y + (0.12 + 0.09 * phase.y) * back * back;
      d = max(length(vec2((p.x + 0.46) * 0.49, y)) - 0.66, abs(y) + 0.39 * back - 0.66);
      wash = 1.62 - 0.88 * smoothstep(0.0, 0.16, abs(y + 0.13));
    } else if (shape == 2) {
      // 梭针的双羽从针尾挑出。
      float barb = max(abs(abs(p.y) + 0.54 * (p.x + 0.74)) - 0.115, back - 1.63);
      d = min(sdRhombus(p, vec2(1.81, 0.39)), barb);
      wash = 1.22 + 0.5 * sign(p.y);
    } else if (shape == 3) {
      d = sdStar(mat2(phase.x, -phase.y, phase.y, phase.x) * p, 1.46, 0.47);
    } else if (shape == 4) {
      // 玉璧外圈分两笔回旋，中间保留实心。
      float gap = abs(dot(p, phase));
      d = max(abs(rad - 1.16) - 0.16, 0.33 - gap);
      wash = 1.65;
    } else if (shape == 5) {
      // 桃花瓣的凹口朝后，尾瓣轻摆。
      float y = p.y + (0.12 + 0.11 * phase.y) * back;
      vec2 q = vec2((p.x + 0.51) * 0.68, abs(y) - 0.39 * back);
      d = length(q) - 0.76 + 0.12 * back;
      wash = 0.64 + 0.72 * smoothstep(0.0, 0.5, abs(y));
    } else if (shape == 6) {
      // 三道卷云围珠，三倍角用多项式计算。
      vec2 q = mat2(phase.x, -phase.y, phase.y, phase.x) * p / max(rad, 0.01);
      float curl = q.x * (4.0 * q.x * q.x - 3.0);
      float crest = q.y * (3.0 - 4.0 * q.y * q.y);
      d = rad - 1.03 - 0.19 * curl;
      wash = 0.38 + 1.62 * smoothstep(-0.26, 0.20, crest + 4.0 * (rad - 1.0));
    } else if (shape == 7) {
      d = sdRhombus(p, vec2(1.14, 1.02));
      wash = 1.1 + 0.68 * sign(p.y) * sign(p.x + 0.23 * phase.y);
    } else {
      // 焰舌分叉，前缘随判定圆，不随火苗跳动。
      float y = p.y + back * (0.14 * phase.x + 0.25 * (back - 1.0));
      float tongue = max(abs(y) + 0.40 * (back - 1.74 - 0.12 * phase.y), back - 1.86);
      float flick = max(abs(abs(y) - 0.65 * back) + 0.36 * (back - 1.21 + 0.19 * phase.y * sign(y)), back - 1.42);
      d = min(rad - 0.72, max(p.x + 0.16, min(tongue, flick)));
      wash = 1.75 - 0.76 * back;
    }
    if (vTrail > 0.0 && (shape == 0 || shape == 3 || shape == 4 || shape == 6 || shape == 7)) {
      float tail = 1.52 + 0.29 * speed - back;
      d = min(d, max(abs(p.y) - 0.36 * tail, max(p.x + 0.40, -tail)));
    }
    // 会弯的弹把尾巴甩成一只钩，压过原来的直尾。
    if (vGift.x > 0.5) {
      float u = clamp((back - 0.45) / 1.35, 0.0, 1.0);
      float slope = 2.5 * u;
      float hook = abs(vP.y + 1.7 * u * u) / sqrt(1.0 + slope * slope) - mix(0.34, 0.15, u);
      d = min(max(d, -p.x - 0.95), max(hook, max(vP.x + 0.35, -vP.x - 1.8)));
    }
    float dist = min(d, rad - hit - (hard ? 0.27 : 0.0));
    float mist = max(0.0, 1.0 - 1.22 * max(dist - edge, rad - 1.54));
    if (mist < 0.04) discard;
    float cover = 1.0 - smoothstep(-aa, aa, dist - edge);
    float fill = 1.0 - smoothstep(-aa, aa, dist);
    float center = 1.0 - smoothstep(hit - aa, hit + aa, rad);
    float pearl = 1.0 - smoothstep(hit * 0.56 - aa, hit * 0.56 + aa, rad);
    vec3 pigment = vB.yzw * vB.yzw * mix(0.18 * wash, 0.46, center);
    vec3 paint = pigment + vec3(1.35, 1.23, 1.08) * pearl;
    vec3 tint = hard ? vec3(1.38, 0.62, 0.07) : vB.yzw;
    if (hard) paint = mix(tint, vec3(0.018, 0.006, 0.014), center);
    // 缝里先是墨，快裂开时透出火光。
    if (slit > -aa && vP.x > -1.1) {
      float cut = smoothstep(-aa, aa, slit) * smoothstep(1.35, 1.0, abs(vP.x));
      paint = mix(paint, mix(vec3(0.004), vec3(1.9, 0.62, 0.12), vGift.y * vGift.y), cut);
    }
    vec3 ink = mix(vec3(0.009, 0.005, 0.011), paint * uIntensity, fill);
    float halo = mist * mist * 0.14;
    // 浮点场景最终会叠上全屏闪光，预先抵消敌弹覆盖处的眩光。
    o = vec4(mix(tint * halo, ink - uGlare, cover), cover) * vC.y;
    return;
  }
  // 己方弹和演出借用原形状，保留独立的发光与入场动画。
  float age = vC.x;
  float d;
  if (shape == 0) d = length(p) - 1.0;
  else if (shape == 1) d = (length(p / vec2(1.25, 0.62)) - 1.0) * 0.62;
  else if (shape == 2) d = sdRhombus(p, vec2(1.6, 0.36));
  else if (shape == 3) { float a = age * 5.0 + vC.z * 6.28; float cs = cos(a), sn = sin(a); d = sdStar(mat2(cs, -sn, sn, cs) * p, 1.15, 0.5); }
  else if (shape == 4) d = abs(length(p) - 0.8) - 0.22;
  else if (shape == 5) { vec2 q = p; q.x += 0.35; float r = mix(0.95, 0.35, clamp((q.x + 0.9) / 1.8, 0.0, 1.0)); d = (length(vec2(q.x * 0.75, q.y)) - r); }
  else if (shape == 6) d = length(p) - 1.0;
  else if (shape == 7) d = sdRhombus(p, vec2(1.2, 0.72));
  else { vec2 q = p; q.x += 0.4; d = length(q * vec2(0.6, 1.0)) - 0.75 + 0.18 * sin(q.y * 6.0 + uTime * 20.0 + vC.z * 9.0) * clamp(-q.x, 0.0, 1.0); }

  float aa = fwidth(d) * 1.2;
  float body = smoothstep(aa, -aa, d);
  float core = smoothstep(-0.28, -0.62, d);
  float outline = smoothstep(0.42, 0.14, d) * (1.0 - body);
  float halo = exp(-max(d, 0.0) * 4.2) * (1.0 - body);
  vec3 col = vB.yzw;
  if (shape == 6) {
    float sw = sin(atan(p.y, p.x) * 3.0 + length(p) * 6.0 - uTime * 6.0) * 0.5 + 0.5;
    core = max(core * 0.7, smoothstep(-0.2, -0.9, d) * sw * 0.8);
  }
  if (shape == 4) core *= 0.4;
  float pulse = 0.85 + 0.15 * sin(uTime * 14.0 + vC.z * 40.0);
  float sp = smoothstep(160.0, 420.0, vTrail);
  float tt = clamp(-p.x / 2.3, 0.0, 1.0);
  float trail = sp * step(p.x, 0.0) * (1.0 - tt) * (1.0 - tt) * exp(-p.y * p.y / (0.28 + 0.5 * (1.0 - tt))) * (1.0 - body) * 0.55;
  vec3 emit = col * (body * 1.1 + halo * 0.6 * pulse + trail) + vec3(1.0, 0.97, 0.92) * core * 3.0;
  float alpha = clamp(body + outline * 0.78, 0.0, 1.0);
  float A = vC.y;
  if (alpha * A < 0.002 && max(emit.r, max(emit.g, emit.b)) * A < 0.004) discard;
  o = vec4(emit * uIntensity * A, alpha * A);
}`;

const FLOATS = 12;

export class BulletRenderer {
  private readonly motion = matchMedia('(prefers-reduced-motion: reduce)');
  private prog: Program;
  private vao: WebGLVertexArrayObject;
  private vbo: WebGLBuffer;
  data = new Float32Array(8192 * FLOATS);
  count = 0;
  private cap = 0;
  intensity = 1.6;

  constructor(readonly gl: GL) {
    this.prog = new Program(gl, VS, FS);
    this.vao = gl.createVertexArray()!;
    this.vbo = gl.createBuffer()!;
    gl.bindVertexArray(this.vao);
    gl.bindBuffer(gl.ARRAY_BUFFER, this.vbo);
    for (let i = 0; i < 3; i++) {
      gl.enableVertexAttribArray(i);
      gl.vertexAttribPointer(i, 4, gl.FLOAT, false, FLOATS * 4, i * 16);
      gl.vertexAttribDivisor(i, 1);
    }
    gl.bindVertexArray(null);
  }

  add(x: number, y: number, angle: number, size: number, shape: number, r: number, g: number, b: number, age: number, alpha: number, seed: number, speed = 0, radius = 0, hard = false, waiting?: number): void {
    if ((this.count + 1) * FLOATS > this.data.length) {
      const n = new Float32Array(this.data.length * 2);
      n.set(this.data);
      this.data = n;
    }
    const o = this.count++ * FLOATS, D = this.data;
    D[o] = x; D[o + 1] = y; D[o + 2] = angle; D[o + 3] = size;
    // 共用 12 个浮点的实例布局。形状的小数部分为判定比例（己方为 0），负号标记硬弹。
    D[o + 4] = radius ? (shape + radius / size) * (hard ? -1 : 1) : shape;
    D[o + 5] = r; D[o + 6] = g; D[o + 7] = b;
    D[o + 8] = age; D[o + 9] = alpha; D[o + 10] = seed;
    // 负值存尚未起飞的时间比例，与速度共用实例槽，归零那一帧仍为预警。
    D[o + 11] = waiting === undefined ? Math.max(0, speed) : -Math.max(.001, waiting);
  }

  records() { return this; }
  clear(): void {
    this.count = 0;
  }

  draw(time: number, post: Post): void {
    if (!this.count) return;
    const gl = this.gl;
    const bytes = this.count * FLOATS * 4;
    gl.bindBuffer(gl.ARRAY_BUFFER, this.vbo);
    if (bytes > this.cap) {
      this.cap = Math.max(bytes, this.cap * 2);
      gl.bufferData(gl.ARRAY_BUFFER, this.cap, gl.DYNAMIC_DRAW);
    }
    gl.bufferSubData(gl.ARRAY_BUFFER, 0, this.data, 0, this.count * FLOATS);
    const [r, g, b] = post.flashCol, glare = post.flash * 0.9;
    this.prog.use().set('uView', PLAY_W, PLAY_H).set('uTime', time).set('uIntensity', this.intensity)
      .set('uMotion', this.motion.matches ? 0 : 1).set('uGlare', r * glare, g * glare, b * glare);
    gl.bindVertexArray(this.vao);
    gl.drawArraysInstanced(gl.TRIANGLE_STRIP, 0, 4, this.count);
    gl.bindVertexArray(null);
  }
}

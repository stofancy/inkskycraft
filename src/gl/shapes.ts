// 显卡上的画笔：线段、椭圆、灯笼、旗这些小件各是一个实例，边缘在着色器里按屏幕像素算，
// 放大也不糊。用法和画布接近（移动、旋转、压透明度），提交时一次画完。
import { PLAY_H, PLAY_W } from '../types';
import { LIGHT_GLSL, NOISE_GLSL, type SceneLight } from './scene-light';
import { Program, type GL } from './util';

export type Vec = readonly [number, number];
export type Tone = readonly [number, number, number];

enum Kind { Line, Rope, Disc, Glow, Image, Quad, Arc, Flag, Lantern, Star }

const VS = `#version 300 es
layout(location=0) in vec4 aA;
layout(location=1) in vec4 aB; // 两个半径、种类、备用
layout(location=2) in vec4 aC; // 颜色
layout(location=3) in vec4 aD;
uniform vec2 uView;
uniform float uPx; // 一个屏幕像素合多少战场单位
out vec2 vP;
out vec2 vW;
flat out vec4 fA, fB, fC, fD;
void main() {
  vec2 c = vec2(float(gl_VertexID & 1), float(gl_VertexID >> 1)) * 2. - 1.;
  int k = int(aB.z + .5);
  vec2 p;
  fA = aA; fB = aB; fC = aC; fD = aD;
  vP = c;
  if (k <= 1) {
    vec2 d = aA.zw - aA.xy;
    float len = length(d), r = max(aB.x, aB.y) + uPx;
    d = len > .001 ? d / len : vec2(1., 0.);
    p = (aA.xy + aA.zw) * .5 + d * c.x * (len * .5 + r) + vec2(-d.y, d.x) * c.y * r;
    vP = p;
  } else if (k <= 3) {
    float a = max(length(aA.zw), .01);
    vec2 d = aA.zw / a, grow = 1. + uPx / vec2(a, max(aB.x, .01));
    vP = c * grow;
    p = aA.xy + d * vP.x * a + vec2(-d.y, d.x) * vP.y * aB.x;
  } else if (k == 4) {
    p = aA.xy + aA.zw * c.x + aB.xy * c.y;
  } else if (k == 5) {
    int id = gl_VertexID;
    p = id == 0 ? aA.xy : id == 1 ? aA.zw : id == 2 ? aD.zw : aD.xy;
  } else if (k == 6) {
    vP = c * (aB.x + aB.y * 4. + uPx);
    p = aA.xy + vP * vec2(1., aD.x);
  } else if (k == 7) {
    vP = c * .5 + .5;
    p = aA.xy + vP * aA.zw;
  } else {
    // 灯笼按半径归一，上下多留提环和流苏的位置。
    vP = c * 2.1;
    vec2 d = aA.zw;
    p = aA.xy + d * vP.x + vec2(-d.y, d.x) * vP.y;
  }
  vW = p;
  gl_Position = vec4(p.x / uView.x * 2. - 1., 1. - p.y / uView.y * 2., 0., 1.);
}`;

const FS = `#version 300 es
precision highp float;
in vec2 vP;
in vec2 vW;
flat in vec4 fA, fB, fC, fD;
uniform sampler2D uArt;
uniform float uPx, uTime, uAlpha;
uniform bool uEnergy;
out vec4 o;
${NOISE_GLSL}
${LIGHT_GLSL}
float inside(float d) { return clamp(.5 - d / uPx, 0., 1.); }
// 纸灯笼：竹骨、上下铜箍、流苏，火苗在里面跳，光从纸里透出来。
vec4 lantern(vec2 q, float lit, float phase, float power) {
  float t = uTime + phase * 7.3, px = uPx / max(length(fA.zw), .1);
  float jump = noise(vec2(t * 5.1, phase)) - .5, lean = noise(vec2(t * 2.3, phase + 4.)) - .5;
  vec3 hot = mix(vec3(1.95, 1.12, .30), vec3(.55, 1.95, 1.45), lit);
  vec3 mid = mix(vec3(.92, .175, .016), vec3(.02, .66, .46), lit);
  vec3 silk = mix(vec3(.30, .012, .006), vec3(.006, .105, .085), lit);
  vec2 e = q / vec2(.93, .80);
  float r = length(e);
  float body = clamp(.5 - (r - 1.) * .82 / px, 0., 1.);
  float girth = sqrt(max(1. - e.y * e.y, .02));
  float lon = asin(clamp(e.x / girth, -1., 1.));
  float rib = abs(fract(lon / .52 + .5) - .5) * .52 * girth;
  float bone = (1. - smoothstep(.014, .014 + px * 1.6, rib)) * .74;
  float hoop = abs(fract(e.y * 4.5) - .5);
  bone = max(bone, (1. - smoothstep(.03, .03 + px * 7., hoop)) * .20);
  // 火苗不是贴花，是一团会晃的亮处，边上被纸揉散。
  vec2 f = q - vec2(lean * .20 * (q.y - .35), .16 - jump * .10);
  f.x += (noise(vec2(q.y * 4. - t * 6., phase)) - .5) * .13;
  float tear = length(f * vec2(2.7 - f.y * 1.5, 1.35));
  float core = exp(-tear * tear * (8.5 - jump * 3.));
  float spread = exp(-dot(f, f) * 1.55) * (1. + .30 * jump);
  float weave = .87 + .26 * noise(q * vec2(31., 13.) + phase);
  float back = sqrt(max(1. - r * r, 0.));
  vec3 paper = silk * (.42 + .8 * back) + (mid * spread * weave * (.25 + .85 * back) + hot * core) * power;
  paper *= 1. - bone * (1. - .55 * core);
  paper *= mix(1., .16, smoothstep(.80, 1., r));
  vec3 col = paper * body;
  float a = body;
  // 铜箍在上下两头压住纸，侧面有一道高光。
  for (int i = 0; i < 2; i++) {
    float s = i == 0 ? -1. : 1.;
    vec2 b = abs(q - vec2(0., s * .79)) - vec2(.44 - .05 * s, .085);
    float d = max(b.x, b.y);
    float band = clamp(.5 - d / px, 0., 1.);
    float shine = exp(-pow((q.x + .17) / .12, 2.));
    vec3 brass = vec3(.25, .125, .035) * (.55 + 1.9 * shine) + mid * .16 * power * smoothstep(.09, -.02, s * (q.y - s * .79));
    brass = mix(brass, vec3(.012, .010, .010), smoothstep(-.045, -.005, d));
    col = mix(col, brass, band);
    a = max(a, band);
  }
  float ring = abs(length(q - vec2(0., -1.0)) - .115) - .034;
  float hook = clamp(.5 - ring / px, 0., 1.) * step(q.y, -.86);
  col = mix(col, vec3(.21, .105, .03), hook); a = max(a, hook);
  // 流苏分四股，末端越散越淡。
  float fall = (q.y - .87) / .78;
  if (fall > 0. && fall < 1.) {
    for (int i = 0; i < 4; i++) {
      float g = float(i) - 1.5;
      float x = g * (.045 + .075 * fall) + fall * fall * (lean * .4 + .09 * sin(t * 2.1 + g));
      float th = clamp(.5 - (abs(q.x - x) - .024 * (1. - fall * .7)) / px, 0., 1.) * (1. - fall * fall);
      col = mix(col, silk * 1.6 + mid * .30 * power * (1. - fall), th); a = max(a, th);
    }
  }
  return vec4(col, a);
}
void main() {
  int k = int(fB.z + .5);
  vec3 col = fC.rgb;
  float a = 1., cover = 1.;
  bool solid = true;
  if (k <= 1) {
    vec2 ba = fA.zw - fA.xy, pa = vP - fA.xy;
    float m = max(dot(ba, ba), 1e-5), h = clamp(dot(pa, ba) / m, 0., 1.);
    vec2 off = pa - ba * h;
    float r = mix(fB.x, fB.y, h);
    a = inside(length(off) - r);
    if (r < uPx * .5) a *= r / (uPx * .5);
    if (fD.x > 0. || k == 1) {
      // 圆木和绳子按截面受光，上面迎光，下面沉进墨里。
      vec2 n = vec2(-ba.y, ba.x) / sqrt(m);
      if (n.y > 0.) n = -n;
      float s = clamp(dot(off, n) / max(r, .01), -1., 1.);
      float up = .34 + .92 * smoothstep(-.95, .75, s) + .35 * exp(-pow((s - .45) * 4., 2.));
      if (k == 1) {
        float along = (h * sqrt(m) + fD.y) / max(r, .3);
        float strand = abs(fract(along * .33 + s * .42) - .5) * 2.;
        up *= mix(.46, 1.22, smoothstep(.06, .5, strand));
      } else up *= .84 + .32 * noise(vec2(h * sqrt(m) * .11 + fA.x, s * 3.));
      col *= mix(1., up, k == 1 ? 1. : fD.x);
    }
  } else if (k == 2) {
    float r = length(vP), w = fwidth(r);
    a = 1. - smoothstep(1. - w * .5 - fD.x, 1. + w * .5, r);
  } else if (k == 3) {
    float r = length(vP);
    a = pow(max(0., 1. - r), fD.x);
    cover = fD.y; solid = false;
  } else if (k == 4) {
    vec4 t = texture(uArt, mix(fD.xy, fD.zw, vP * .5 + .5), -.35);
    a = t.a; col = t.rgb * t.rgb / max(t.a * t.a, .001);
  } else if (k == 6) {
    float r = length(vP), d = abs(r - fB.x + fD.w * 5. * (noise(vP * .045 + fD.z) - .5));
    float ang = mod(atan(vP.y, vP.x) - fA.z, 6.28318);
    float in0 = fA.w >= 6.28 ? 1. : 1. - smoothstep(fA.w - .16, fA.w, ang);
    float tip = fA.w >= 6.28 ? 0. : exp(-pow((ang - fA.w + .1) * 9., 2.));
    float frag = mix(1., smoothstep(.34, .72, noise(vP * .055 + vec2(uTime * .9, fA.z * 7.))), fD.w);
    a = (exp(-d * d / (fB.y * fB.y)) + .22 * exp(-d / (fB.y * 1.5)) + tip * exp(-d * d / (fB.y * fB.y * 5.))) * in0 * frag;
    cover = fD.y; solid = false;
  } else if (k == 7) {
    // 布面从杆往外飘，越远摆幅越大。上下沿和明暗用同一条波，折子才对得上。
    float u = 1. - vP.x, h = fA.w, t = uTime;
    float wave = sin(u * 6. + t * 4.) * 10. * u, slope = cos(u * 6. + t * 4.) * 6. * u + sin(u * 6. + t * 4.);
    float y = vP.y * h - 14. - wave - 6. * u;
    float tall = 33. * (1. - u * u * .96);
    float d = max(-y, y - tall);
    a = inside(d) * inside((u - 1.) * 97.);
    float cloth = noise(vec2(u * 190., y * 2.4)) * .5 + noise(vec2(u * 30., y * .9)) * .5;
    vec3 dye = mix(vec3(.50, .040, .012), vec3(.20, .010, .006), smoothstep(-2., 5., slope));
    dye *= .78 + .42 * cloth;
    dye += vec3(.42, .12, .03) * pow(max(0., .5 - .11 * slope), 3.);
    float hem = 1. - smoothstep(1.4, 2.4, min(y, tall - y));
    dye = mix(dye, vec3(.62, .36, .11) * (.7 + .5 * cloth), hem);
    vec2 m = vec2((u - .14) * 97., y - 15.);
    float moon = 1. - smoothstep(5.2, 6.2, length(m));
    dye = mix(dye, vec3(.86, .62, .28), moon * (1. - smoothstep(4., 5., length(m - vec2(2.6, -1.)))));
    col = dye;
  } else if (k == 8) {
    vec4 l = lantern(vP, fB.x, fB.w, fD.x);
    col = l.rgb / max(l.a, .001); a = l.a;
    solid = false;
  } else if (k == 9) {
    // 一点白热的芯，四根细芒长短不一，不描边。
    float r = length(vP), tw = .8 + .4 * noise(vec2(uTime * 9., fB.w));
    vec2 q = abs(vP);
    float ray = exp(-q.y * 26.) * exp(-q.x * 2.4) + .55 * exp(-q.x * 26.) * exp(-q.y * 3.8);
    a = 1.;
    col = fC.rgb * (ray * tw * .75 + .55 * exp(-r * r * 5.) ) + vec3(1., .96, .86) * 2.6 * exp(-r * r * 62.);
    col *= 1. - smoothstep(1.5, 2., r);
    cover = 0.; solid = false;
    a = 1.;
  }
  if (solid) col *= 1. + sceneLight(vW);
  a *= fC.a * uAlpha;
  if (a < .002) discard;
  // 光效往透明通道里多记一份，执笔时整个画面褪成水墨，这部分仍留住本来的颜色。
  o = vec4(col * a, uEnergy ? fD.y * min(1., k == 3 ? a * 1.6 : a * max(col.r, max(col.g, col.b))) : a * cover);
}`;

const FLOATS = 16;
const tones = new Map<string, readonly [number, number, number, number]>();
/** 画稿用的 #rrggbb[aa] 转成线性色，与河景贴图同一口径。 */
export function tone(hex: string) {
  let v = tones.get(hex);
  if (!v) {
    const n = (i: number) => parseInt(hex.slice(i, i + 2), 16) / 255;
    v = [n(1) ** 2, n(3) ** 2, n(5) ** 2, hex.length > 7 ? n(7) : 1];
    tones.set(hex, v);
  }
  return v;
}

export class Shapes {
  alpha = 1;
  private data = new Float32Array(1024 * FLOATS);
  private count = 0;
  private bytes = 0;
  private a = 1; private b = 0; private c = 0; private d = 1; private e = 0; private f = 0;
  private readonly stack: number[] = [];
  private readonly prog: Program;
  private readonly vao: WebGLVertexArrayObject;
  private readonly vbo: WebGLBuffer;

  constructor(private readonly gl: GL, private readonly art: WebGLTexture) {
    this.prog = new Program(gl, VS, FS);
    this.vao = gl.createVertexArray()!;
    this.vbo = gl.createBuffer()!;
    gl.bindVertexArray(this.vao);
    gl.bindBuffer(gl.ARRAY_BUFFER, this.vbo);
    for (let i = 0; i < 4; i++) {
      gl.enableVertexAttribArray(i);
      gl.vertexAttribPointer(i, 4, gl.FLOAT, false, FLOATS * 4, i * 16);
      gl.vertexAttribDivisor(i, 1);
    }
    gl.bindVertexArray(null);
  }

  save() { this.stack.push(this.a, this.b, this.c, this.d, this.e, this.f, this.alpha); }
  restore() {
    const s = this.stack;
    this.alpha = s.pop()!; this.f = s.pop()!; this.e = s.pop()!; this.d = s.pop()!;
    this.c = s.pop()!; this.b = s.pop()!; this.a = s.pop()!;
  }
  translate(x: number, y: number) { this.e += this.a * x + this.c * y; this.f += this.b * x + this.d * y; }
  scale(x: number, y: number) { this.a *= x; this.b *= x; this.c *= y; this.d *= y; }
  rotate(r: number) {
    const s = Math.sin(r), k = Math.cos(r), { a, b, c, d } = this;
    this.a = a * k + c * s; this.b = b * k + d * s; this.c = c * k - a * s; this.d = d * k - b * s;
  }
  private x(x: number, y: number) { return this.a * x + this.c * y + this.e; }
  private y(x: number, y: number) { return this.b * x + this.d * y + this.f; }
  private get size() { return Math.sqrt(Math.abs(this.a * this.d - this.b * this.c)); }

  private put(kind: Kind, a0: number, a1: number, a2: number, a3: number, r0: number, r1: number, extra: number,
    col: ArrayLike<number>, alpha: number, d0 = 0, d1 = 0, d2 = 0, d3 = 0) {
    if (alpha <= .002) return;
    if ((this.count + 1) * FLOATS > this.data.length) {
      const next = new Float32Array(this.data.length * 2);
      next.set(this.data); this.data = next;
    }
    const D = this.data, o = this.count++ * FLOATS;
    D[o] = a0; D[o + 1] = a1; D[o + 2] = a2; D[o + 3] = a3;
    D[o + 4] = r0; D[o + 5] = r1; D[o + 6] = kind; D[o + 7] = extra;
    D[o + 8] = col[0]; D[o + 9] = col[1]; D[o + 10] = col[2]; D[o + 11] = alpha;
    D[o + 12] = d0; D[o + 13] = d1; D[o + 14] = d2; D[o + 15] = d3;
  }

  /** 圆头折线。round 大于零时按圆木受光，数值是明暗的强弱。 */
  line(pts: readonly Vec[], color: string, width: number, round = 0, endWidth = width) {
    const c = tone(color), k = this.size * .5, n = pts.length - 1;
    for (let i = 0; i < n; i++) {
      const p = pts[i], q = pts[i + 1];
      this.put(Kind.Line, this.x(p[0], p[1]), this.y(p[0], p[1]), this.x(q[0], q[1]), this.y(q[0], q[1]),
        (width + (endWidth - width) * i / n) * k, (width + (endWidth - width) * (i + 1) / n) * k, 0, c, c[3] * this.alpha, round);
    }
  }
  /** 绳子。绞纹沿整条绳连续，不在每一小段重新起头。 */
  rope(pts: readonly Vec[], color: string, width: number) {
    const c = tone(color), r = this.size * .5 * width;
    let run = 0;
    for (let i = 0; i + 1 < pts.length; i++) {
      const p = pts[i], q = pts[i + 1];
      const ax = this.x(p[0], p[1]), ay = this.y(p[0], p[1]), bx = this.x(q[0], q[1]), by = this.y(q[0], q[1]);
      this.put(Kind.Rope, ax, ay, bx, by, r, r, 0, c, c[3] * this.alpha, 1, run);
      run += Math.hypot(bx - ax, by - ay);
    }
  }
  private disc(kind: Kind, x: number, y: number, rx: number, ry: number, col: ArrayLike<number>, alpha: number, angle: number, d0: number, d1: number) {
    const s = Math.sin(angle), k = Math.cos(angle), n = this.size;
    this.put(kind, this.x(x, y), this.y(x, y), (this.a * k + this.c * s) * rx, (this.b * k + this.d * s) * rx, ry * n, 0, 0, col, alpha * this.alpha, d0, d1);
  }
  oval(x: number, y: number, rx: number, ry: number, color: string, angle = 0, soft = 0) {
    const c = tone(color);
    this.disc(Kind.Disc, x, y, rx, ry, c, c[3], angle, soft, 0);
  }
  /** 往外渐隐的光。cover 为 0 时只加光，为 1 时像一层淡墨盖上去。画在能量层时 cover 表示留色的多少。 */
  glow(x: number, y: number, rx: number, ry: number, col: Tone, alpha: number, cover = 0, fall = 2.4) {
    this.disc(Kind.Glow, x, y, rx, ry, col, alpha, 0, fall, cover);
  }
  image(x: number, y: number, w: number, h: number, u0: number, v0: number, u1: number, v1: number) {
    const cx = x + w * .5, cy = y + h * .5;
    this.put(Kind.Image, this.x(cx, cy), this.y(cx, cy), this.a * w * .5, this.b * w * .5, this.c * h * .5, this.d * h * .5, 0,
      [1, 1, 1], this.alpha, u0, v0, u1, v1);
  }
  quad(p: Vec, q: Vec, r: Vec, s: Vec, color: string) {
    const c = tone(color);
    this.put(Kind.Quad, this.x(p[0], p[1]), this.y(p[0], p[1]), this.x(q[0], q[1]), this.y(q[0], q[1]), 0, 0, 0, c, c[3] * this.alpha,
      this.x(r[0], r[1]), this.y(r[0], r[1]), this.x(s[0], s[1]), this.y(s[0], s[1]));
  }
  /** 细光弧，没有描边。torn 让弧线断成几截。 */
  arc(x: number, y: number, r: number, width: number, col: Tone, alpha: number, start = 0, sweep = 7, squash = 1, keep = 0, torn = 0) {
    this.put(Kind.Arc, this.x(x, y), this.y(x, y), start, sweep, r * this.size, width, 0, col, alpha * this.alpha, squash, keep, r, torn);
  }
  /** 左上角、宽高。布从右边的旗杆往左飘。 */
  flag(x: number, y: number, w: number, h: number) {
    this.put(Kind.Flag, this.x(x, y), this.y(x, y), w * this.size, h * this.size, 0, 0, 0, [1, 1, 1], this.alpha);
  }
  /** lit 从 0 的暖火到 1 的青火，power 是灯火的亮度。 */
  lantern(x: number, y: number, radius: number, lit: number, phase: number, power = 1, angle = 0) {
    const s = Math.sin(angle) * radius, k = Math.cos(angle) * radius;
    // 镜像时灯笼不翻面，只跟着转。
    const flip = this.a * this.d - this.b * this.c < 0 ? -1 : 1;
    this.put(Kind.Lantern, this.x(x, y), this.y(x, y), (this.a * k + this.c * s) * flip, (this.b * k + this.d * s) * flip, lit, 0, phase,
      [1, 1, 1], this.alpha, power);
  }
  star(x: number, y: number, r: number, col: Tone, alpha: number, phase = 0, keep = 0) {
    this.put(Kind.Star, this.x(x, y), this.y(x, y), r * this.size, 0, 0, 0, phase, col, alpha * this.alpha, 0, keep);
  }

  /** 把攒下的小件画掉。energy 为真时只加光，并让这些颜色在执笔的水墨画面里保留。 */
  flush(time: number, px: number, alpha: number, light: SceneLight, energy = false) {
    if (!this.count) return;
    const gl = this.gl, size = this.count * FLOATS * 4;
    gl.bindBuffer(gl.ARRAY_BUFFER, this.vbo);
    if (size > this.bytes) this.bytes = Math.max(size, this.bytes * 2, 32768);
    // 同一帧会提交几批，每批换一块新缓冲，显卡不必停下来等上一批画完。
    gl.bufferData(gl.ARRAY_BUFFER, this.bytes, gl.STREAM_DRAW);
    gl.bufferSubData(gl.ARRAY_BUFFER, 0, this.data, 0, this.count * FLOATS);
    this.prog.use().set('uView', PLAY_W, PLAY_H).set('uPx', px).set('uTime', time).set('uAlpha', alpha)
      .set('uEnergy', energy ? 1 : 0).tex('uArt', this.art);
    light.apply(this.prog);
    if (energy) gl.blendFunc(gl.ONE, gl.ONE);
    gl.bindVertexArray(this.vao);
    gl.drawArraysInstanced(gl.TRIANGLE_STRIP, 0, 4, this.count);
    gl.bindVertexArray(null);
    if (energy) gl.blendFunc(gl.ONE, gl.ONE_MINUS_SRC_ALPHA);
    this.count = 0;
    this.stack.length = 0;
    this.a = this.d = this.alpha = 1; this.b = this.c = this.e = this.f = 0;
  }
}

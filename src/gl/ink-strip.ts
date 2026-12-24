// 沿一条笔路铺开的光和墨：示范的金墨、玩家笔里的金线、成桥时跑过去的光、绳上的细光、火球的焰尾。
// 几何只有中心线两侧的一条带子，浓淡、飞白、流动全在着色器里按笔程算。
import { PLAY_H, PLAY_W } from '../types';
import { NOISE_GLSL } from './scene-light';
import { Program, type GL } from './util';

export enum Strip { Guide, Flow, Run, Rope, Fire }

const VS = `#version 300 es
layout(location=0) in vec4 a; // 坐标、笔程、左右
uniform vec2 uView;
out vec2 vUV;
void main() {
  vUV = a.zw;
  gl_Position = vec4(a.x / uView.x * 2. - 1., 1. - a.y / uView.y * 2., 0., 1.);
}`;

const FS = `#version 300 es
precision highp float;
in vec2 vUV;
uniform int uMode;
uniform float uTime, uLen, uWide, uHead, uAge, uAlpha, uTint, uSeed;
out vec4 o;
${NOISE_GLSL}
const vec3 LEAF = vec3(1.18, .54, .060), GOLD = vec3(1.9, .92, .16), WHITE = vec3(3.1, 2.75, 2.0), JADE = vec3(.22, 2.1, 1.5);
float line(float d, float w) { return exp(-d * d / (w * w)); }

// 金墨。细而有起收，刚写下是湿的，芯里走金，随后从淡处开始干、断、散。
vec4 guide(float u, float px) {
  float s = u / uLen, still = step(uAge, -.5);
  float passed = .30 + 1.55 * acos(clamp(1. - 2. * s, -1., 1.)) / 3.14159;
  float age = mix(max(0., uAge - passed), .34, still);
  float ahead = mix(uHead - u, uLen, still);
  if (ahead < 0.) return vec4(0.);
  float nib = smoothstep(0., 46., ahead);
  float press = mix(1.75, .82, smoothstep(0., .10, s)) * (.74 + .60 * noise(vec2(u * .021, 3.)));
  press *= mix(1., 1.5, smoothstep(.84, .95, s)) * (1. - .8 * smoothstep(.965, 1., s));
  float r = 5.2 * press * (.14 + .86 * pow(nib, .7)) * sqrt(smoothstep(-1., 34., u));
  float sway = (noise(vec2(u * .013, 9.)) - .5) * 8. * smoothstep(0., .1, s) * smoothstep(1., .9, s);
  float q = px - sway;
  float fibre = noise(vec2(u * .036, q * 1.35 + 7.)), tooth = noise(vec2(u * .42, px * .8));
  float body = 1. - smoothstep(r - .8, r + .8, abs(q) + (tooth - .5) * 1.7);
  // 干的次序跟着纸纹走：先飞白，再断成几截，最后只剩一点水印。
  float dry = age * .52 - .24 + .16 * smoothstep(.15, .5, s) * (1. - press * .5);
  float ink = body * smoothstep(dry - .13, dry + .13, fibre * .75 + tooth * .25) * (1. - smoothstep(1.0, 1.8, age));
  float bleed = exp(-pow(abs(q) / (r * 1.6 + 3. + age * 8.), 2.)) * .34 * exp(-age * 1.0) * nib * (.6 + .8 * tooth);
  float hot = exp(-age * 9.), warm = exp(-age * 1.05);
  float run = .30 + 1.5 * pow(noise(vec2(u * .023 - uTime * 3.4, uSeed)), 2.);
  // 金只走在墨骨靠下的一侧，上缘留着浓墨，浅底上才看得清是一笔。
  float vein = line(q - r * (.30 + .30 * sin(u * .046 + 1.)), .55 + .24 * r) * nib;
  vec3 light = LEAF * vein * (warm * run * 1.15 + hot) + vec3(1.7, 1.35, .75) * line(q, .5 + r * .20) * hot * nib;
  // 两股细烟从笔迹上分出去，越久离得越远。
  for (int i = 0; i < 2; i++) {
    float g = float(i) * 2. - 1.;
    float drift = q - g * (r + 1.5 + age * 17. * (.25 + noise(vec2(u * .017 + g * 4., uTime * .35))));
    float strand = line(drift, 1.0) * exp(-age * 1.7) * smoothstep(.04, .2, age) * smoothstep(.3, .62, noise(vec2(u * .03 + g * 9., 2.)));
    light += LEAF * strand * .5;
    bleed = max(bleed, strand * .30);
  }
  light += LEAF * exp(-abs(q) / (4. + 5. * hot)) * (.22 * hot + .08 * warm) * nib;
  float a = clamp(ink * .94 + bleed * (1. - ink), 0., 1.);
  return vec4(vec3(.010, .011, .012) * a + light, a);
}

// 写在玩家自己的墨里：三股金丝从笔尖沿来路往回流，离笔尖越远越干。
vec4 flow(float u, float px) {
  float d = uLen - u, near = exp(-d / 62.), far = exp(-d / 330.);
  float v = px / uWide, body = 1. - smoothstep(.5, .95, abs(v));
  float ends = smoothstep(0., 16., u) * smoothstep(-2., 7., d);
  vec3 c = vec3(0.);
  for (int i = 0; i < 3; i++) {
    float g = float(i);
    // 每股金丝自己有粗细、断续和起伏，时而并拢时而分开，不拧成一根亮缆。
    float path = (noise(vec2(u * .0105 + g * 7.3, uSeed + g)) - .5) * uWide * 1.25 + (noise(vec2(u * .06 + g, uSeed)) - .5) * 4.;
    float load = noise(vec2(u * .034 + g * 5., uSeed + 2.));
    float wide = .35 + 1.15 * load, broken = smoothstep(.26, .52, noise(vec2(u * .075, g * 9. + uSeed)) + .35 * near);
    float pulse = pow(noise(vec2(u * .026 + uTime * 4.6, g * 3.1)), 3.);
    float f = line(px - path, wide) * broken, halo = exp(-abs(px - path) / 5.);
    vec3 dye = mix(LEAF, JADE * .62, uTint * (i == 1 ? .85 : .12));
    c += dye * f * (.34 + .9 * near + 3.4 * pulse * (.25 + far)) + WHITE * f * near * near * .7;
    c += dye * halo * (.05 * near + .20 * pulse * far);
  }
  // 湿墨面上的一条反光，笔走远了就收干。
  float wet = line(px + uWide * .26 + 3. * (noise(vec2(u * .03, 1.)) - .5), 2.6) * smoothstep(.35, .7, noise(vec2(u * .06, 8.)));
  c += vec3(.42, .45, .44) * wet * exp(-d / 95.);
  // 金箔碎屑，大小不一，一明一灭。
  vec2 at = vec2(u, px) * .22, cell = floor(at), in0 = fract(at) - .5;
  float pick = hash(cell + uSeed);
  in0 -= (vec2(hash(cell + 3.), hash(cell + 9.)) - .5) * .6;
  float leaf = step(.86, pick) * (1. - smoothstep(.05, .05 + .16 * hash(cell + 5.), length(in0))) * pow(.5 + .5 * sin(uTime * 5. + pick * 90.), 3.);
  c += LEAF * leaf * (.5 + far) * 1.7;
  return vec4(c * body * ends, 1.);
}

// 光头经过之后，板缝里的金慢慢凉下去；还没到的地方只有一根将断未断的干墨金线。
vec4 run(float u, float px) {
  float d = uHead - u, n = noise(vec2(u * .05, uSeed)) - .5;
  float q = px - n * 5.;
  vec3 c = vec3(0.);
  if (d > 0.) {
    float heat = exp(-d / 58.), tail = exp(-d / 150.);
    c = WHITE * line(q, 1.1 + 2.6 * heat) * heat + GOLD * (line(q, 2.2) * tail * 1.2 + exp(-abs(q) / 9.) * heat * .75);
    for (int i = 0; i < 2; i++) {
      float g = float(i) * 2. - 1.;
      float w = g * 13. * sin(d * .045 + uTime * 9. * g) * smoothstep(0., 40., d);
      c += GOLD * line(px - w, 1.1) * tail * .8;
    }
  } else {
    float dash = smoothstep(.34, .62, noise(vec2(u * .045 - uTime * 2., 4.)));
    c = GOLD * line(q, .95) * (.22 + .75 * dash) * exp(d / 420.) + WHITE * exp(d / 13.) * line(q, 2.4) * .8;
  }
  return vec4(c, 1.);
}

vec4 rope(float u, float px) {
  float d = abs(uHead - u), strand = .55 + .45 * sin(u * .9 + px * 1.6);
  float heat = exp(-d / 20.) + .5 * exp(-d / 62.) * step(u, uHead);
  vec3 dye = mix(GOLD, JADE, uTint);
  return vec4(dye * heat * strand * line(px, 2.4) * 1.3 + dye * heat * exp(-abs(px) / 5.) * .30
    + WHITE * exp(-d / 6.) * line(px, 2.) * .6, 1.);
}

// 焰尾。头上是白热的，往后翻卷着变橙、变暗红，最后剩一缕烟。
// 末端往回 40 个单位是球心。球头是圆的，往后收成几条撕开的焰。
vec4 fire(float u, float px) {
  float d = uLen - u - 40., s = clamp(d / max(1., uLen - 40.), 0., 1.), back = max(0., d);
  vec2 p = vec2(d * .021 - uTime * 6.1, px * .052);
  float roll = fbm(p + uSeed), lick = noise(p * vec2(2.3, 2.6) + vec2(-uTime * 3., roll * 2.));
  float bend = (roll - .5) * uWide * 1.1 * smoothstep(0., .5, s);
  float r = uWide * (.475 * pow(1. - s, .62) + .035);
  float e = length(vec2(min(0., d), px + bend)) / r + (lick - .5) * (.30 + .5 * smoothstep(-10., 40., d)) + s * s * .5;
  float ball = length(vec2(d - 2., px)) / (uWide * .34);
  float flame = 1. - smoothstep(.62, 1.02, e);
  float smoke = (1. - smoothstep(.55, 1.5, e)) * smoothstep(.12, .55, s) * (1. - smoothstep(.72, 1., s));
  // 从外往里：暗红的焰边、橙、金，球心白热。
  vec3 burn = mix(vec3(1.7, .52, .030), vec3(.80, .075, .006), smoothstep(.15, .95, e * .8 + s * .7));
  burn = mix(burn, vec3(2.1, 1.05, .16), (1. - smoothstep(.10, .55, e)) * (1. - smoothstep(0., .6, s)));
  burn = mix(burn, vec3(3.0, 2.5, 1.35), 1. - smoothstep(.20, .62, ball + (lick - .5) * .3));
  float a = clamp(flame * (1. - .5 * s) + smoke * .34, 0., .97);
  float edge = 1. - smoothstep(.82, 1., abs(px) / uWide);
  vec3 c = mix(vec3(.030, .022, .022), burn, clamp(flame * 1.2, 0., 1.));
  return vec4(c * a, a * .96) * edge * (1. - smoothstep(.9, 1., s));
}

void main() {
  float u = vUV.x, px = vUV.y * uWide;
  vec4 c = uMode == 0 ? guide(u, px) : uMode == 1 ? flow(u, px) : uMode == 2 ? run(u, px) : uMode == 3 ? rope(u, px) : fire(u, px);
  c.rgb *= 1. - smoothstep(.86, 1., abs(vUV.y));
  if (uMode >= 1 && uMode <= 3) c.a = min(1., max(c.r, max(c.g, c.b)) * 1.5);
  o = c * uAlpha;
}`;

export interface StripLook {
  mode: Strip;
  wide: number;
  time: number;
  head?: number;
  /** 示范这一遍写到第几秒。小于 0 表示静止的整条。 */
  age?: number;
  alpha?: number;
  tint?: number;
  seed?: number;
}

export class InkStrips {
  private data = new Float32Array(2048);
  private bytes = 0;
  private readonly prog: Program;
  private readonly vao: WebGLVertexArrayObject;
  private readonly vbo: WebGLBuffer;

  constructor(private readonly gl: GL) {
    this.prog = new Program(gl, VS, FS);
    this.vao = gl.createVertexArray()!;
    this.vbo = gl.createBuffer()!;
    gl.bindVertexArray(this.vao);
    gl.bindBuffer(gl.ARRAY_BUFFER, this.vbo);
    gl.enableVertexAttribArray(0);
    gl.vertexAttribPointer(0, 4, gl.FLOAT, false, 16, 0);
    gl.bindVertexArray(null);
  }

  /** 画一条，返回全长。只加光的几种会在执笔的水墨画面里留住颜色。 */
  draw(pts: ArrayLike<number>, look: StripLook): number {
    const n = pts.length >> 1, gl = this.gl, alpha = look.alpha ?? 1;
    if (n < 2) return 0;
    if (n * 8 > this.data.length) this.data = new Float32Array(n * 16);
    const D = this.data, w = look.wide;
    let len = 0, nx = 0, ny = -1;
    for (let i = 0; i < n; i++) {
      const x = pts[2 * i], y = pts[2 * i + 1];
      if (i) len += Math.hypot(x - pts[2 * i - 2], y - pts[2 * i - 1]);
      // 法线取前后各两点的平均，折笔处的带子不会突然翻面。
      const a = Math.max(0, i - 2) * 2, b = Math.min(n - 1, i + 2) * 2;
      const dx = pts[b] - pts[a], dy = pts[b + 1] - pts[a + 1], d = Math.hypot(dx, dy);
      if (d > .001) { nx = -dy / d; ny = dx / d; }
      D.set([x + nx * w, y + ny * w, len, 1, x - nx * w, y - ny * w, len, -1], i * 8);
    }
    if (alpha <= .002 || len < 1) return len;
    const add = look.mode !== Strip.Guide && look.mode !== Strip.Fire;
    gl.bindBuffer(gl.ARRAY_BUFFER, this.vbo);
    this.bytes = Math.max(this.bytes, n * 32, 8192);
    gl.bufferData(gl.ARRAY_BUFFER, this.bytes, gl.STREAM_DRAW);
    gl.bufferSubData(gl.ARRAY_BUFFER, 0, D, 0, n * 8);
    this.prog.use().set('uView', PLAY_W, PLAY_H).set('uMode', look.mode).set('uTime', look.time).set('uLen', len)
      .set('uWide', w).set('uHead', look.head ?? len).set('uAge', look.age ?? 0).set('uAlpha', alpha)
      .set('uTint', look.tint ?? 0).set('uSeed', look.seed ?? 0);
    if (add) gl.blendFunc(gl.ONE, gl.ONE);
    gl.bindVertexArray(this.vao);
    gl.drawArrays(gl.TRIANGLE_STRIP, 0, n * 2);
    gl.bindVertexArray(null);
    if (add) gl.blendFunc(gl.ONE, gl.ONE_MINUS_SRC_ALPHA);
    return len;
  }
}

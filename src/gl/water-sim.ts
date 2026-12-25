// 显卡水面，只在「极致」画质下跑。高度场按波动方程一步步推，船、战机、雨点、爆炸都往里按坑或抬浪，波会自己散开、叠加、绕过石头和船。
// 坐标一律用战场像素，y 向下。网格跟着水走：画面卷过一整格才挪一行，余下的零头留给采样，所以卷动时水纹不糊也没有接缝。
import { PLAY_H, PLAY_W } from '../types';
import { GLSL_COMMON } from '../bg/header';
import { DoubleTarget, FS_TRI_VS, Program, Target, fullscreen, type GL } from './util';

/** 一片水的脾气。 */
export interface SeaLook {
  /** 波往外跑多快，像素/秒。 */
  speed: number;
  /** 平时的起伏：坡度大小、疏密（1 约为 110 像素一个长浪）、方向散开的程度（0 顺流一个方向，1 四面都有）、快慢。 */
  swell: number; dense: number; spread: number; pace: number;
  /** 画面正中静下来几成，给战机和弹幕让位。 */
  quiet?: number;
  /** 水自己往下游走多快，像素/秒，不算画面卷动。 */
  flow?: number;
  /** 水底离水面多深，越深焦散越散、折射越大。 */
  depth: number;
  /** 焦散强弱、透明程度、天光颜色（线性）。 */
  caustic: number; clear: number; sky: readonly [number, number, number];
  /** 石岸内侧的左右边线。浪撞上去会折回来。 */
  banks?: readonly [number, number];
}

/** 第二章的河。岸线和莲灯的位置由关卡着色器给，水面照着同一份算。 */
export interface RiverBed { glsl: string; lampCell: number }

/** 模拟网格边长、坡度图边长（像素），每秒推多少步，倒影图相对战场的比例。 */
const CELL = 2, FIELD_CELL = 1.5, STEP_SEC = 1 / 120, MIRROR = .75;
/** 画面外多算一圈，浪走出去再消掉，不从边上弹回来。 */
const MARGIN = 60, W = PLAY_W + 2 * MARGIN, H = PLAY_H + 2 * MARGIN;
const F = 8, MAX = 768;
const BUMP = 0, RING = 1, DROP = 2;

const PASTE_VS = `#version 300 es
layout(location=0) in vec4 aAt;   // x y 半宽 半高（环是半径和环宽）
layout(location=1) in vec4 aHow;  // 转角 种类 高度 白沫
uniform float uFrac;
out vec2 vD;
flat out vec4 vHow;
flat out vec2 vSize;
void main() {
  vec2 k = vec2(float(gl_VertexID & 1), float(gl_VertexID >> 1)) * 2. - 1.;
  vec2 ext = aHow.y == ${RING}. ? vec2(aAt.z + aAt.w * 3.) : aAt.zw;
  vec2 d = k * ext;
  float c = cos(aHow.x), s = sin(aHow.x);
  vec2 p = aAt.xy + vec2(d.x * c - d.y * s, d.x * s + d.y * c);
  gl_Position = vec4((p + vec2(${MARGIN}., ${MARGIN}. - uFrac)) / vec2(${W}., ${H}.) * 2. - 1., 0., 1.);
  vD = d; vHow = aHow; vSize = aAt.zw;
}`;

const PASTE_FS = `#version 300 es
precision highp float;
in vec2 vD;
flat in vec4 vHow;
flat in vec2 vSize;
uniform bool uSolid;
out vec4 o;
void main() {
  float w;
  if (vHow.y == ${RING}.) {
    float k = (length(vD) - vSize.x) / vSize.y;
    w = (1. - 2. * k * k) * exp(-k * k);
    o = vec4(w * vHow.z, 0., max(w, 0.) * vHow.w, 0.);
    return;
  }
  float d = dot(vD / vSize, vD / vSize);
  if (d >= 1.) discard;
  if (uSolid) { o = vec4(1.); return; }
  w = (1. - d) * (1. - d);
  // 落点先陷下去，四周抬起一圈，水量不增不减。
  float shape = vHow.y == ${DROP}. ? (4. * d - 1.) * w : w;
  o = vec4(shape * vHow.z, 0., w * vHow.w, 0.);
}`;

const STEP = `#version 300 es
precision highp float;
uniform sampler2D uSrc, uSolid;
uniform float uShift, uRate, uDamp, uFade, uFoamFade;
out vec4 o;
ivec2 size;
vec4 at(ivec2 p) { return any(lessThan(p, ivec2(0))) || any(greaterThanEqual(p, size)) ? vec4(0.) : texelFetch(uSrc, p, 0); }
void main() {
  size = textureSize(uSrc, 0);
  ivec2 p = ivec2(gl_FragCoord.xy), q = p - ivec2(0, int(uShift));
  vec4 c = at(q), sum = vec4(0.);
  if (texelFetch(uSolid, p, 0).r > .5) {
    // 石头里没有水，只把四周的高低抹平填进来，边上才不会露出一圈硬线。
    sum = at(q + ivec2(1, 0)) + at(q - ivec2(1, 0)) + at(q + ivec2(0, 1)) + at(q - ivec2(0, 1));
    o = vec4(sum.r * .25, 0., sum.b * .2, 0.);
    return;
  }
  float edge = 0.;
  for (int i = 0; i < 4; i++) {
    ivec2 d = i == 0 ? ivec2(1, 0) : i == 1 ? ivec2(-1, 0) : i == 2 ? ivec2(0, 1) : ivec2(0, -1);
    // 挨着岸和石头的一侧没有水可推，浪从那里折回来。
    float wall = step(.5, texelFetch(uSolid, clamp(p + d, ivec2(0), size - 1), 0).r);
    sum += mix(at(q + d), c, wall);
    edge += wall;
  }
  float bulge = sum.r - 4. * c.r;
  float v = mix(c.g + uRate * bulge, sum.g * .25, .035) * uDamp;
  vec2 far = min(vec2(p), vec2(size - 1 - p)) * ${CELL}.;
  v *= mix(.86, 1., smoothstep(0., ${(MARGIN * .8).toFixed(1)}, min(far.x, far.y)));
  float h = clamp((c.r + v) * uFade, -30., 30.);
  // 浪立得太陡就碎成白沫，拍在岸上也会起沫。
  float steep = max(0., abs(bulge) - .8) + edge * max(0., abs(v) - .12) * .22;
  float foam = mix(c.b, sum.b * .25, .12) * uFoamFade + steep * .05;
  o = vec4(h, clamp(v, -12., 12.), min(foam, 1.4), 0.);
}`;

// 这一帧的水面：模拟出来的浪加上平时的细波，一起求出坡度。
const FIELD = `#version 300 es
precision highp float;
in vec2 vUv;
uniform sampler2D uSim;
uniform float uDrift, uFrac, uQuiet;
uniform vec4 uSwell;     // 坡度、疏密、散开、时间
out vec4 o;
float hash(vec2 p) { vec3 a = fract(p.xyx * vec3(.1031, .103, .0973)); a += dot(a, a.yzx + 33.33); return fract((a.x + a.y) * a.z); }
float wash(vec2 p) { vec2 i = floor(p), f = fract(p); f = f * f * (3. - 2. * f);
  return mix(mix(hash(i), hash(i + vec2(1, 0)), f.x), mix(hash(i + vec2(0, 1)), hash(i + 1.), f.x), f.y); }
vec4 sim(vec2 p) { return texture(uSim, (p + vec2(${MARGIN}., ${MARGIN}. - uFrac)) / vec2(${W}., ${H}.)); }
void main() {
  vec2 p = vUv * vec2(${W}., ${H}.) - ${MARGIN}.;
  const float e = ${CELL}.;
  vec4 c = sim(p);
  vec2 g = vec2(sim(p + vec2(e, 0.)).r - sim(p - vec2(e, 0.)).r, sim(p + vec2(0., e)).r - sim(p - vec2(0., e)).r) / (2. * e) * 2.2;
  // 一层层加上去的尖顶波。前一层推着后一层的位置走，浪脊不会排成直线。
  vec2 w = vec2(p.x, p.y - uDrift), q = w;
  float k = .057 * uSwell.y, amp = 1., total = 0., turn = .7;
  vec2 slope = vec2(0.);
  float rise = 0.;
  for (int i = 0; i < 11; i++) {
    float a = 1.5708 + (fract(turn) - .5) * 6.2832 * uSwell.z;
    vec2 d = vec2(cos(a), sin(a));
    float x = dot(d, q) * k + uSwell.w * sqrt(k) * 7. + float(i) * 1.9;
    float s = exp(sin(x) - 1.), n = s * cos(x);
    slope += d * n * amp; rise += s * amp;
    q += d * n * amp * .42 / k;
    total += amp; amp *= .87; k *= 1.23; turn += .618;
  }
  // 有的地方起风，有的地方像镜子，浓淡才分得出来。
  float gust = smoothstep(.22, .78, .65 * wash(w * vec2(.0052, .0031) * (1. + uSwell.y * .4)) + .35 * wash(w * .013 + 7.));
  float mid = (p.x - 450.) / 190.;
  float level = uSwell.x * mix(.3, 1., gust) * (1. - uQuiet * exp(-mid * mid));
  g += slope / total * level * 5.;
  o = vec4(g, c.b, c.r + rise / total * 6. * level);
}`;

// 焦散：光线过了水面往哪儿偏，相邻的光线挤到一起的地方就亮。
const CAUSTIC = `#version 300 es
precision highp float;
in vec2 vUv;
uniform sampler2D uField;
uniform float uDepth;
out vec4 o;
const vec2 S = vec2(${W}., ${H}.);
vec2 g(vec2 p) { return texture(uField, p / S).xy; }
void main() {
  vec2 p = vUv * S, x = p - uDepth * g(p);
  x = p - uDepth * g(x);
  const float e = 2.4;
  vec2 dx = (g(x + vec2(e, 0.)) - g(x - vec2(e, 0.))) / (2. * e), dy = (g(x + vec2(0., e)) - g(x - vec2(0., e))) / (2. * e);
  float area = (1. + uDepth * dx.x) * (1. + uDepth * dy.y) - uDepth * uDepth * dx.y * dy.x;
  o = vec4(min(1. / max(abs(area), .14), 6.), 0., 0., 1.);
}`;

/**
 * 画水的着色器共用的取样和光照。uSeaOn 为 0 时照旧画法走。
 * 视线从画面下方斜着看过去，背向玩家的浪面映天光，朝着玩家的浪面透出水色。
 */
export const SEA_GLSL = `
uniform sampler2D uSeaField, uSeaCaustic, uSeaMirror;
uniform float uSeaOn, uSeaDrift, uSeaAhead;   // 高刷补画时水往下多流的一小段
uniform vec3 uSeaLook;   // 焦散、透明、深
uniform vec3 uSeaSky;
const vec3 SEA_EYE = vec3(0., .6402, .7682);
vec4 seaAt(vec2 p) { return texture(uSeaField, (p + ${MARGIN}. - vec2(0., uSeaAhead)) / vec2(${W}., ${H}.)); }
float seaCaustic(vec2 p) { return texture(uSeaCaustic, (p + ${MARGIN}. - vec2(0., uSeaAhead)) / vec2(${W}., ${H}.)).r; }
vec3 seaNormal(vec2 g) { return normalize(vec3(-g, 1.)); }
float seaFresnel(vec3 n, vec3 eye) { return .05 + .95 * pow(1. - clamp(dot(n, eye), 0., 1.), 2.6); }
// 灯在水面上的碎倒影。lamp 是从水面这一点指向灯的方向。
// 浪的明暗：光从左上来，迎光的坡亮，背光的坡沉下去。x 是整体浓淡，y 是浪脊上那几笔细亮线。
vec2 seaInk(vec2 g, float gain) {
  float l = dot(g, vec2(.42, .9)) * gain;
  return vec2(clamp(l * 1.5, -.42, .5), smoothstep(.17, .42, l) * (1. - smoothstep(.55, 1.1, l) * .4));
}
float seaGlint(vec3 n, vec3 eye, vec3 lamp, float tight) { return pow(max(0., dot(n, normalize(normalize(lamp) + eye))), tight); }
`;

/** 画水的着色器这一帧要用的图。on 为 0 时全是空图，免得采样单元里留着正在写的那张。 */
export interface SeaView { field: WebGLTexture; caustic: WebGLTexture; mirror: WebGLTexture; on: number; drift: number; look: SeaLook; ahead: number }
export function bindSea(p: Program, v: SeaView): void {
  const l = v.look;
  p.tex('uSeaField', v.field).tex('uSeaCaustic', v.caustic).tex('uSeaMirror', v.mirror)
    .set('uSeaOn', v.on).set('uSeaDrift', v.drift + v.ahead).set('uSeaAhead', v.ahead).set('uSeaLook', l.caustic, l.clear, l.depth).set('uSeaSky', l.sky);
}

const STILL: SeaLook = { speed: 70, swell: 0, dense: 1, spread: 1, pace: 1, depth: 0, caustic: 0, clear: 0, sky: [0, 0, 0] };

export interface SeaScene {
  look: SeaLook;
  /** 换了 id 就当成另一片水，卷动距离重新起算。 */
  id: string;
  /** 画面往下卷了多少像素。 */
  scroll: number;
  river?: { bed: RiverBed; p0: ArrayLike<number>; p1: ArrayLike<number> };
}

interface Trail { x: number; y: number; angle: number; seen: number }
interface Gpu {
  sim: DoubleTarget; solid: Target; field: Target; caustic: Target; mirror: Target;
  vao: WebGLVertexArrayObject; vbo: WebGLBuffer;
  paste: Program; step: Program; shade: Program; focus: Program;
}

export class Water {
  /** 画质降档时关掉，画面走原来的画法。 */
  enabled = true;
  /** 上一帧画面上有水。往里加扰动的地方不用自己判断，没水时直接忽略。 */
  live = false;
  private drift = 0;
  private gpu?: Gpu;
  private readonly beds = new Map<RiverBed, { bank: Program; lamps: Program }>();
  private readonly blank: WebGLTexture;
  private readonly splats = new Float32Array(MAX * F);
  private n = 0;
  /** 持续往水里压的浪，按这一帧过去的时间算力气。 */
  private readonly pushes = new Float32Array(160 * F);
  private np = 0;
  private readonly stones = new Float32Array(48 * F);
  private ns = 0;
  /** 船在上一帧和这一帧的位置，要等知道水流了多少才能写进去。 */
  private readonly wakes: number[] = [];
  private trails = new WeakMap<object, Trail>();
  private frame = 0;
  private id = '';
  private scroll = 0;
  private frac = 0;
  private wait = 0;
  private rain = 0;
  private playW = 4; private playH = 4;
  private readonly view: SeaView;

  constructor(private readonly gl: GL) {
    this.blank = gl.createTexture()!;
    gl.bindTexture(gl.TEXTURE_2D, this.blank);
    gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA8, 1, 1, 0, gl.RGBA, gl.UNSIGNED_BYTE, null);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.NEAREST);
    this.view = { field: this.blank, caustic: this.blank, mirror: this.blank, on: 0, drift: 0, look: STILL, ahead: 0 };
  }

  resize(w: number, h: number): void {
    this.playW = w; this.playH = h;
    this.gpu?.mirror.resize(w * MIRROR, h * MIRROR);
  }
  /** 换关、换场。显存留着下次用，水面抹平。 */
  reset(): void {
    this.n = this.np = this.ns = this.wakes.length = 0;
    this.live = false;
    this.id = '';
    this.trails = new WeakMap();
    if (this.gpu) this.flatten(this.gpu);
  }

  // ------------------------------------------------------------ 往水里加东西

  private write(d: Float32Array, i: number, x: number, y: number, rx: number, ry: number, angle: number, kind: number, amp: number, foam: number): void {
    const o = i * F;
    d[o] = x; d[o + 1] = y; d[o + 2] = rx; d[o + 3] = ry; d[o + 4] = angle; d[o + 5] = kind; d[o + 6] = amp; d[o + 7] = foam;
  }
  private put(x: number, y: number, rx: number, ry: number, angle: number, kind: number, amp: number, foam: number): void {
    if (this.live && this.n < MAX) this.write(this.splats, this.n++, x, y, rx, ry, angle, kind, amp, foam);
  }
  private push(x: number, y: number, rx: number, ry: number, angle: number, kind: number, amp: number, foam: number): void {
    if (this.live && this.np < 160) this.write(this.pushes, this.np++, x, y, rx, ry, angle, kind, amp, foam);
  }
  /** 一滴落下来。r 是砸出的坑多宽，deep 是坑多深。 */
  drop(x: number, y: number, r: number, deep: number, foam = 0): void { this.put(x, y, r, r, 0, DROP, deep, foam); }
  /** 走到半径 r 的浪头。每帧报一次，波峰就跟着它走，high 是每秒抬多高。 */
  ring(x: number, y: number, r: number, wide: number, high: number, foam = 0): void { this.push(x, y, r, wide, 0, RING, high, foam); }
  /** 从上往下压着水面，每秒压多深，负的是往上顶。气流、喷水、来回拍的浪都用它。 */
  press(x: number, y: number, rx: number, ry: number, angle: number, deep: number, foam = 0): void { this.push(x, y, rx, ry, angle, BUMP, -deep, foam); }
  /**
   * 浮在水上的东西，每帧报一次。它压出的坑跟着走，身后自然拖出尾波；停在流水里时上游会拱起一道浪。
   * key 用来认出上一帧的它。
   */
  hull(key: object, x: number, y: number, rx: number, ry: number, angle: number, deep: number, foam = 0): void {
    if (!this.live) return;
    let t = this.trails.get(key);
    if (!t) this.trails.set(key, t = { x, y, angle, seen: -9 });
    if (this.frame - t.seen <= 2 && Math.hypot(x - t.x, y - t.y) < 90) {
      this.wakes.push(t.x, t.y, rx, ry, t.angle, deep, 0, x, y, rx, ry, angle, -deep, foam);
    }
    t.x = x; t.y = y; t.angle = angle; t.seen = this.frame;
  }
  /** 挡浪的石头、塔基、大船。 */
  stone(x: number, y: number, rx: number, ry: number, angle = 0): void {
    if (this.live && this.ns < 48) this.write(this.stones, this.ns++, x, y, rx, ry, angle, BUMP, 1, 0);
  }

  // ------------------------------------------------------------ 每帧

  /** 两步之间补画：沿用上一步的水面，只往下多流 px 像素。 */
  hold(px: number): SeaView {
    this.view.ahead = this.view.on ? px : 0;
    return this.view;
  }

  /** 推进到这一帧并算出坡度和焦散。scene 为空表示这一帧画面上没有水。 */
  advance(scene: SeaScene | undefined, dt: number, time: number): SeaView {
    const v = this.view, gl = this.gl;
    v.ahead = 0;
    if (!scene || !this.enabled) {
      if (this.live) this.reset();
      v.on = 0; v.field = v.caustic = v.mirror = this.blank;
      return v;
    }
    const g = this.gpu ??= this.allocate(), { look } = scene, fresh = !this.live;
    if (scene.id !== this.id) { this.id = scene.id; this.scroll = scene.scroll; }
    dt = Math.max(0, Math.min(dt, .1));
    let moved = scene.scroll - this.scroll + (look.flow ?? 0) * dt;
    this.scroll = scene.scroll;
    // 直达某一段时画面会跳很远，整片水从平的开始。
    if (Math.abs(moved) > 200) { this.flatten(g); moved = 0; }
    this.frame++;
    gl.disable(gl.BLEND);
    if (dt > 0 || moved !== 0 || fresh) {
      this.drift += moved;
      this.frac += moved;
      this.wait += dt;
      const steps = Math.floor(this.wait / STEP_SEC + .001), shift = steps ? Math.floor(this.frac / CELL) : 0;
      this.wait -= steps * STEP_SEC;
      this.frac -= shift * CELL;
      this.pour(g, scene, dt, time, moved, shift * CELL);
      if (steps) {
        this.carve(g, scene, time);
        gl.disable(gl.BLEND);
        g.step.use().set('uRate', Math.min(.45, (look.speed * STEP_SEC / CELL) ** 2)).set('uDamp', Math.exp(-.55 * STEP_SEC))
          .set('uFade', Math.exp(-.35 * STEP_SEC)).set('uFoamFade', Math.exp(-1.25 * STEP_SEC)).tex('uSolid', g.solid.tex);
        for (let i = 0; i < steps; i++) {
          g.step.set('uShift', i ? 0 : shift).tex('uSrc', g.sim.read.tex);
          g.sim.write.bind();
          fullscreen(gl);
          g.sim.swap();
        }
      }
      g.shade.use().set('uDrift', this.drift).set('uFrac', this.frac).set('uSwell', look.swell, look.dense, look.spread, time * look.pace)
        .set('uQuiet', look.quiet ?? 0).tex('uSim', g.sim.read.tex);
      g.field.bind();
      fullscreen(gl);
      if (look.caustic > 0) {
        g.focus.use().set('uDepth', look.depth).tex('uField', g.field.tex);
        g.caustic.bind();
        fullscreen(gl);
      }
    }
    this.n = this.np = this.ns = this.wakes.length = 0;
    this.live = true;
    v.on = 1; v.field = g.field.tex; v.caustic = look.caustic > 0 ? g.caustic.tex : this.blank; v.mirror = this.blank; v.drift = this.drift; v.look = look;
    return v;
  }

  /** 倒影单独画在这张图上，着色时再按坡度错开着取。返回时已经清空并绑好。 */
  mirror(): Target {
    const m = this.gpu!.mirror;
    m.bind([0, 0, 0, 0]);
    this.view.mirror = m.tex;
    return m;
  }

  /** 岸和石头。 */
  private carve(g: Gpu, { river, look, scroll }: SeaScene, time: number): void {
    const gl = this.gl;
    g.solid.bind([0, 0, 0, 0]);
    gl.disable(gl.BLEND);
    if (river) {
      this.bed(river.bed).bank.use().set('uScroll', scroll).set('uTime', time).set('uP0', river.p0).set('uP1', river.p1).set('uFrac', this.frac);
      fullscreen(gl);
    } else if (look.banks) {
      const l = Math.round((look.banks[0] + MARGIN) / CELL), r = Math.round((look.banks[1] + MARGIN) / CELL);
      gl.enable(gl.SCISSOR_TEST);
      gl.clearColor(1, 1, 1, 1);
      gl.scissor(0, 0, l, g.solid.h); gl.clear(gl.COLOR_BUFFER_BIT);
      gl.scissor(r, 0, g.solid.w - r, g.solid.h); gl.clear(gl.COLOR_BUFFER_BIT);
      gl.disable(gl.SCISSOR_TEST);
    }
    if (this.ns) this.stamp(g, this.stones, this.ns, true, this.frac);
  }

  /** 把攒下的扰动写进水面。这时网格还没挪行，坐标要多减去这一帧将要挪的 late。 */
  private pour(g: Gpu, { river, scroll }: SeaScene, dt: number, time: number, moved: number, late: number): void {
    const gl = this.gl, d = this.splats, w = this.wakes, p = this.pushes;
    if (dt <= 0) return;
    for (let i = 0; i < w.length && this.n < MAX; i += 7) {
      // 成对的前一个是上一帧的坑，水已经带着它往下走了 moved。
      this.write(d, this.n++, w[i], w[i + 1] + (i / 7 % 2 ? 0 : moved), w[i + 2], w[i + 3], w[i + 4], BUMP, w[i + 5], w[i + 6] * dt);
    }
    for (let i = 0; i < this.np && this.n < MAX; i++) {
      const o = i * F;
      this.write(d, this.n++, p[o], p[o + 1], p[o + 2], p[o + 3], p[o + 4], p[o + 5], p[o + 6] * dt, p[o + 7] * dt);
    }
    // 关卡里的雨点。只管画面，不动战斗的随机数。
    if (river) for (this.rain += dt * 110 * river.p0[0]; this.rain >= 1; this.rain--) {
      if (this.n < MAX) { const r = 6 + Math.random() * 5; this.write(d, this.n++, Math.random() * PLAY_W, Math.random() * PLAY_H, r, r, 0, DROP, r * .2, 0); }
    }
    if (!this.n && !river) return;
    g.sim.read.bind();
    gl.enable(gl.BLEND);
    gl.blendFunc(gl.ONE, gl.ONE);
    if (this.n) this.stamp(g, d, this.n, false, this.frac + late);
    if (river) {
      // 莲灯轻轻一沉一浮，自己荡出小圈。
      this.bed(river.bed).lamps.use().set('uScroll', scroll).set('uTime', time).set('uP0', river.p0).set('uP1', river.p1)
        .set('uFrac', this.frac + late).set('uForce', dt * 16).set('uFirst', -1, Math.floor(scroll / river.bed.lampCell) - 1);
      gl.bindVertexArray(null);
      gl.drawArraysInstanced(gl.TRIANGLE_STRIP, 0, 4, 15 * 20);
    }
    gl.disable(gl.BLEND);
  }

  private stamp(g: Gpu, data: Float32Array, n: number, solid: boolean, frac: number): void {
    const gl = this.gl;
    g.paste.use().set('uFrac', frac).set('uSolid', solid ? 1 : 0);
    // 每次换一块新的缓冲，免得等上一批画完。
    gl.bindBuffer(gl.ARRAY_BUFFER, g.vbo);
    gl.bufferData(gl.ARRAY_BUFFER, data, gl.STREAM_DRAW, 0, n * F);
    gl.bindVertexArray(g.vao);
    gl.drawArraysInstanced(gl.TRIANGLE_STRIP, 0, 4, n);
    gl.bindVertexArray(null);
  }

  // ------------------------------------------------------------ 显存和程序

  /** 空闲时先备好，进关第一帧不卡。 */
  warm(bed: RiverBed): void {
    if (!this.enabled) return;
    this.gpu ??= this.allocate();
    this.bed(bed);
  }

  private bed(b: RiverBed) {
    let p = this.beds.get(b);
    if (p) return p;
    const head = `#version 300 es
precision highp float;
precision highp int;
uniform float uTime, uScroll, uFrac;
uniform vec4 uP0, uP1;
${GLSL_COMMON}${b.glsl}`;
    p = {
      bank: new Program(this.gl, FS_TRI_VS, head + `
in vec2 vUv;
out vec4 o;
void main() {
  vec2 p = vUv * vec2(${W}., ${H}.) - vec2(${MARGIN}., ${MARGIN}. - uFrac);
  o = vec4(step(-2., aBank(vec2(p.x, PLAY_H - p.y + uScroll))));
}`),
      lamps: new Program(this.gl, head + `
uniform vec2 uFirst;
out vec2 vD;
flat out float vAmp;
void main() {
  vec2 cell = uFirst + vec2(float(gl_InstanceID % 15), float(gl_InstanceID / 15)), pos;
  float r, k;
  vAmp = 0.; vD = vec2(0.);
  gl_Position = vec4(2., 2., 2., 1.);
  if (!lampAt(cell, pos, r, k)) return;
  vD = vec2(float(gl_VertexID & 1), float(gl_VertexID >> 1)) * 2. - 1.;
  vec2 p = vec2(pos.x, PLAY_H - (pos.y - uScroll)) + vD * 17.;
  vAmp = k * sin(uTime * 4.6 + r * 40.) * (.6 + .4 * sin(uTime * .9 + r * 17.));
  gl_Position = vec4((p + vec2(${MARGIN}., ${MARGIN}. - uFrac)) / vec2(${W}., ${H}.) * 2. - 1., 0., 1.);
}`, `#version 300 es
precision highp float;
in vec2 vD;
flat in float vAmp;
uniform float uForce;
out vec4 o;
void main() { float d = dot(vD, vD); if (d >= 1.) discard; o = vec4((1. - d) * (1. - d) * vAmp * uForce, 0., 0., 0.); }`),
    };
    this.beds.set(b, p);
    return p;
  }

  private allocate(): Gpu {
    const gl = this.gl, w = W / CELL, h = H / CELL, fw = W / FIELD_CELL, fh = H / FIELD_CELL;
    const vao = gl.createVertexArray()!, vbo = gl.createBuffer()!;
    gl.bindVertexArray(vao);
    gl.bindBuffer(gl.ARRAY_BUFFER, vbo);
    for (let i = 0; i < 2; i++) {
      gl.enableVertexAttribArray(i);
      gl.vertexAttribPointer(i, 4, gl.FLOAT, false, F * 4, i * 16);
      gl.vertexAttribDivisor(i, 1);
    }
    gl.bindVertexArray(null);
    const g: Gpu = {
      vao, vbo, sim: new DoubleTarget(gl, w, h, 'rgba16f'), solid: new Target(gl, w, h, 'rgba8', gl.NEAREST),
      field: new Target(gl, fw, fh, 'rgba16f'), caustic: new Target(gl, fw, fh, 'r16f'),
      mirror: new Target(gl, this.playW * MIRROR, this.playH * MIRROR, 'rgba16f'),
      paste: new Program(gl, PASTE_VS, PASTE_FS), step: new Program(gl, FS_TRI_VS, STEP),
      shade: new Program(gl, FS_TRI_VS, FIELD), focus: new Program(gl, FS_TRI_VS, CAUSTIC),
    };
    this.flatten(g);
    return g;
  }
  private flatten(g: Gpu): void {
    g.sim.read.bind([0, 0, 0, 0]); g.sim.write.bind([0, 0, 0, 0]);
    this.frac = this.wait = 0;
  }
}

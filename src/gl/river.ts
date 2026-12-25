// 断桥一景。山石只烘一次；桥板、绳、灯、桥工和笔里的光每帧由显卡画，处理器只提交坐标。
import { drawBankLamp, drawBrokenCable, drawFlag, drawPorter, drawRail, drawSplash, drawWindow, EMBER, TEAL, WARM, type TorsoArt } from '../art/bridge-crew';
import { bakeBridgeLandscape, bakeTorso, BREAK_TIME, deckHeight, DECK, ease, LEFT, RIGHT, unit,
  type BridgeWarning, type Retreats } from '../art/rescue-bridge';
import { clamp, lerp } from '../core/math';
import { PLAY_H, PLAY_W } from '../types';
import { BridgeBoards } from './bridge-boards';
import { InkStrips, Strip } from './ink-strip';
import { PK, type ParticleSystem } from './particles';
import { LIGHT_GLSL, NOISE_GLSL, SceneLight } from './scene-light';
import { Shapes, type Vec } from './shapes';
import { Program, type GL } from './util';

const TOP = 450, HEIGHT = 640;
const COUNT = 26;
/** 铺一遍桥的秒数，只用来推算每块板落位后凉了多久。 */
const LAY = .85;
/** 示范一遍的时长：写 1.85 秒，其余时间等墨散掉。 */
const LOOP = 3.1, WRITE = 1.55, DWELL = .30;

const VS = `#version 300 es
out vec2 vUv;
out vec2 vW;
void main() {
  vUv = vec2(float(gl_VertexID & 1), float(gl_VertexID >> 1));
  vW = vec2(vUv.x * ${PLAY_W}.0, ${TOP}.0 + vUv.y * ${HEIGHT}.0);
  gl_Position = vec4(vUv.x * 2.0 - 1.0, 1.0 - vW.y / ${PLAY_H}.0 * 2.0, 0.0, 1.0);
}`;

// 画稿以预乘色上传，这里还原成线性色。灯照亮木板和石面，倒影被水纹扯成一段段。
const FS = `#version 300 es
precision highp float;
in vec2 vUv, vW;
uniform sampler2D uRiver;
uniform float uAlpha, uTime;
out vec4 o;
${NOISE_GLSL}
${LIGHT_GLSL}
void main() {
  vec4 c = texture(uRiver, vUv, -.45);
  vec3 col = c.rgb * c.rgb / max(c.a, .001);
  col += col * sceneLight(vW) * 1.35;
  float down = vW.y - 868.;
  if (down > 0.) {
    float water = smoothstep(0., 40., down) * (1. - smoothstep(130., 205., down)) * smoothstep(150., 235., vW.x) * smoothstep(760., 665., vW.x);
    float far = .5 + down * .012;
    float wave = fbm(vec2(vW.x * .017 / far + uTime * .13, vW.y * .125 / far - uTime * .36));
    float crest = smoothstep(.56, .82, wave + .05 * sin(vW.y * .43 / far + vW.x * .02 + uTime * 1.7));
    vec3 shine = vec3(.34, .30, .21) * crest * .20;
    for (int i = 0; i < ${2}; i++) {
      float dx = vW.x + (wave - .5) * 70. - uLamp[i].x;
      shine += uLampCol[i].rgb * exp(-dx * dx / (340. * far * far)) * (.10 + .62 * crest) * .55;
    }
    float fx = vW.x + (wave - .5) * 110. - uLamp[3].x;
    shine += uLampCol[3].rgb * exp(-fx * fx / 5200.) * (.05 + .45 * crest) * .5;
    col += shine * water;
  }
  o = vec4(col, c.a) * uAlpha;
}`;

export interface GuidePath { x0: number; y0: number; x1: number; y1: number; bow: number }
/** 笔、灯、火球这一层的当帧状态。时刻按真实秒走，执笔慢放时光仍然流得动。 */
export interface BridgeInk {
  real: number;
  reduced: boolean;
  /** 两岸的灯挂没挂、有没有被笔碰到。 */
  lit: readonly [boolean, boolean];
  /** 桥板铺完后过了多久。 */
  settled: number;
  guide?: GuidePath & { quick: boolean };
  pen?: { pts: readonly number[]; ready: boolean };
  fire?: { launchX: number; launchY: number; x: number; y: number; dx: number; dy: number; flying: boolean; travelled: number; near: number; safe: boolean; held?: number };
  meet?: { x: number; y: number; covered: boolean };
}

export interface RiverFrame {
  time: number; progress: number; crossing: number; stroke: readonly number[];
  reverse: boolean; retreat: Retreats; alpha: number;
  warning?: BridgeWarning;
  ink?: BridgeInk;
}

interface Stage {
  readonly partLow: ParticleSystem;
  readonly partHigh: ParticleSystem;
  readonly scene: { bind(): void };
  readonly playPx: { h: number };
  readonly quality: 'high' | 'ultra';
}

const near = (from: number, to: number, k: number) => from + (to - from) * Math.min(1, k);
const jitter = (n: number) => (Math.random() - .5) * 2 * n;

export class River implements TorsoArt {
  private readonly program: Program;
  private readonly texture: WebGLTexture;
  private readonly shapes: Shapes;
  private readonly strips: InkStrips;
  private readonly boards: BridgeBoards;
  private readonly light = new SceneLight();
  private frame?: RiverFrame;
  private idle = true;
  private lowering?: { worker: number; until: number };
  private real = 0;
  private dt = 0;
  private readonly lit = [0, 0];
  private readonly touched = [9, 9];
  private guideAge = 0;
  private guideAlpha = 0;
  private guideKey = '';
  private last?: BridgeInk['guide'];
  private burn = 0;
  private burnAt = 0;
  private laid = 0;
  private readonly tip: [number, number] = [LEFT, DECK];

  constructor(private readonly gl: GL, private readonly stage: Stage) {
    this.program = new Program(gl, VS, FS);
    const dense = stage.playPx.h / PLAY_H, ultra = stage.quality === 'ultra';
    this.texture = this.upload(bakeBridgeLandscape(clamp(Math.ceil(dense * 3) / 2, ultra ? 2 : 1.5, ultra ? 3 : 2)));
    // 三名桥工的上身并成一张小图，烘好就不再改。
    const cell = 256, sheet = document.createElement('canvas');
    sheet.width = cell * 3; sheet.height = cell;
    const c = sheet.getContext('2d')!;
    for (let i = 0; i < 3; i++) c.drawImage(bakeTorso(i, 4), i * cell, 0);
    this.shapes = new Shapes(gl, this.upload(sheet));
    this.strips = new InkStrips(gl);
    this.boards = new BridgeBoards(gl);
  }

  private upload(canvas: HTMLCanvasElement) {
    const gl = this.gl, tex = gl.createTexture()!;
    gl.activeTexture(gl.TEXTURE0);
    gl.bindTexture(gl.TEXTURE_2D, tex);
    gl.texStorage2D(gl.TEXTURE_2D, 4, gl.RGBA8, canvas.width, canvas.height);
    gl.pixelStorei(gl.UNPACK_PREMULTIPLY_ALPHA_WEBGL, true);
    gl.texSubImage2D(gl.TEXTURE_2D, 0, 0, 0, gl.RGBA, gl.UNSIGNED_BYTE, canvas);
    gl.pixelStorei(gl.UNPACK_PREMULTIPLY_ALPHA_WEBGL, false);
    gl.generateMipmap(gl.TEXTURE_2D);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.LINEAR_MIPMAP_LINEAR);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, gl.LINEAR);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE);
    gl.bindTexture(gl.TEXTURE_2D, null);
    canvas.width = canvas.height = 1; // 画布的内存立即还掉
    return tex;
  }

  image(s: Shapes, i: number) { s.image(-32, -51, 64, 64, i / 3, 0, (i + 1) / 3, 1); }

  reset(): void {
    if (this.idle) return;
    this.idle = true;
    this.frame = undefined;
    this.lowering = undefined;
    this.lit.fill(0); this.touched.fill(9);
    this.guideAlpha = this.guideAge = this.burn = this.laid = 0;
    this.boards.free();
  }

  private get px() { return PLAY_H / this.stage.playPx.h; }

  /** 山谷、桥、灯和人。画在战斗对象之下。 */
  draw(frame: RiverFrame): void {
    const gl = this.gl, S = this.shapes, L = this.light;
    const { time, progress, crossing, stroke, reverse, retreat, alpha, warning, ink } = frame;
    const prev = this.frame, real = ink?.real ?? time;
    this.dt = this.idle ? 0 : clamp(real - this.real, 0, .05);
    this.real = real;
    this.idle = false;
    // 拦下火球当帧收起惊慌，手臂仍需从护灯姿势舒展开。
    if (prev?.warning && !warning) {
      this.lowering = { worker: prev.warning.worker, until: prev.time + clamp(prev.warning.elapsed - prev.warning.windup * .92, 0, .24) };
    }
    if (this.lowering && (warning || prev?.stroke !== stroke || time < prev!.time || time >= this.lowering.until)) this.lowering = undefined;
    this.frame = frame;
    this.readTouch(ink, progress);

    const p = unit(progress), hoist = ink ? ease(ink.settled * 1.6) : 0;
    const power = [1, 1];
    for (const i of [0, 1]) {
      const lit = this.lit[i], k = ink ? (.92 + .12 * Math.sin(real * 7.3 + i * 2) + .9 * Math.exp(-3 * this.touched[i])) : 0;
      power[i] = k;
      L.set(i, i ? lerp(RIGHT, 660, hoist) : lerp(LEFT, 240, hoist), lerp(DECK, 668, hoist), 235,
        lerp(1.25, .06, lit), lerp(.52, 1.0, lit), lerp(.10, .74, lit), k * .8);
    }
    if (p <= 0 || p >= 1) L.set(2, 0, 0, 1, 0, 0, 0);
    const fire = ink?.fire;
    this.burn = near(this.burn, fire && !fire.safe ? fire.near : 0, this.dt * (fire && !fire.safe ? 6 : 3.4));
    if (fire) this.burnAt = fire.x;
    if (fire?.flying) L.set(3, fire.launchX, fire.launchY + 26, 270, 1.5, .46, .04, .35 + .45 * fire.near);
    else L.set(3, this.burnAt, DECK, 150, 1.4, .36, .03, this.burn * .5);

    this.program.use().set('uAlpha', alpha).set('uTime', real).tex('uRiver', this.texture);
    L.apply(this.program);
    gl.bindVertexArray(null);
    gl.drawArrays(gl.TRIANGLE_STRIP, 0, 4);
    gl.bindTexture(gl.TEXTURE_2D, null);

    // 桥后面的旗、窗和断索。
    drawFlag(S);
    for (let i = 0; i < 3; i++) if (!retreat[i]) drawWindow(S, i, crossing - .74 - i * .11, time);
    const snapped = time - BREAK_TIME, hanging = ease(snapped / .15);
    drawBrokenCable(S, snapped, hanging * unit(1 - p * 4), reverse);
    drawBrokenCable(S, snapped, hanging * unit(4 - p * 4), !reverse);
    this.collapse(snapped, p);
    let tug = 0;
    if (p < .32 && stroke.length >= 4) {
      const k = 1 - ease(p / .32);
      S.save(); S.alpha *= k;
      tug = k * this.tow(stroke, real);
      S.restore();
    }
    const rails = p > 0 ? this.span(p, stroke, reverse, ink?.settled ?? crossing * 5, !!ink?.reduced) : undefined;
    this.shadow(rails);
    this.flush(alpha);
    const burn = this.boards.burn;
    burn[0] = this.burnAt; burn[1] = deckHeight(stroke, this.burnAt); burn[2] = 46; burn[3] = this.burn;
    this.boards.flush(this.stage.scene, [PLAY_W, PLAY_H], 1 / this.px, this.stage.quality === 'ultra' ? 4 : 2, real, alpha, L);

    if (rails) drawRail(S, rails.back, rails.backFeet, false);
    if (ink) for (const i of [0, 1]) drawBankLamp(S, i ? 1 : -1, real, this.lit[i], this.touched[i], hoist);
    for (let i = 2; i >= 0; i--) {
      drawPorter(S, this, i, time, crossing, stroke, retreat[i], warning?.worker === i ? warning : undefined,
        this.lowering?.worker === i ? this.lowering.until - time : 0, i === 0 ? tug : 0);
    }
    if (rails) drawRail(S, rails.front, rails.frontFeet, true);
    if (this.burn > .02) S.glow(this.burnAt, deckHeight(stroke, this.burnAt) + 4, 74, 24, EMBER, .30 * this.burn);
    this.flush(alpha);

    if (ink) this.lampGlow(ink, power, hoist, alpha);
    if (p > 0 && p < 1) this.runLight(p, stroke, reverse, alpha, !!ink?.reduced);
    if (ink && !ink.reduced) this.embers(ink, stroke);
  }

  private flush(alpha: number, energy = false) { this.shapes.flush(this.real, this.px, alpha, this.light, energy); }

  private readTouch(ink: BridgeInk | undefined, progress: number) {
    if (!ink) return;
    for (const i of [0, 1]) {
      this.touched[i] += this.dt;
      const on = ink.lit[i] || progress > 0; // 桥连上以后两盏灯一直亮着青火
      if (on && this.lit[i] < .05 && this.touched[i] > .5) {
        this.touched[i] = 0;
        if (!ink.reduced) this.burst(i ? RIGHT : LEFT, DECK, i ? 1 : -1);
      }
      this.lit[i] = near(this.lit[i], on ? 1 : 0, this.dt * (on ? 16 : 4));
      if (on && this.lit[i] < .06) this.lit[i] = .06;
    }
  }

  // 触灯：灯花沿吊绳往上窜，也往四周散一圈。
  private burst(x: number, y: number, side: number) {
    const { partHigh: hi } = this.stage;
    for (let i = 0; i < 44; i++) {
      const a = Math.random() * 6.283, v = 210 + Math.random() * 420;
      hi.emitRaw(x + Math.cos(a) * 24, y + Math.sin(a) * 24, Math.cos(a) * v, Math.sin(a) * v, .16 + Math.random() * .16, 5.5, 0,
        1.7, .3, 0, 0, .5, 2.2, 1.6, .9, .05, .7, .5, PK.Spark);
    }
    for (let i = 0; i < 26; i++) {
      hi.emitRaw(x + jitter(3), y - 30 - Math.random() * 60, jitter(60) - side * 20, -260 - Math.random() * 260, .14 + Math.random() * .16, 3, 0,
        1.5, .2, 0, 0, 1.4, 1.9, .9, .9, .05, .7, .5, PK.Spark);
    }
  }

  // 冲击从跨中传向两岸。残木先弹起、再翻面下坠，水面留下椭圆涟漪。
  private collapse(t: number, p: number) {
    if (t > 1.65 || p > .6) return;
    const S = this.shapes, opacity = 1 - ease(p / (t < 0 ? .17 : .6));
    if (t < .125) {
      const split = ease(t / .125), cord: Vec[] = [];
      S.save(); S.alpha *= opacity * (1 - split);
      for (let j = 0; j <= 24; j++) {
        const u = j / 24, x = 214 + 472 * u, y = 701 - u * (1 - u) * (108 - 223 * split);
        cord.push([x, y]);
        if (j % 3 === 1) S.line([[x, DECK - 12], [x, y]], '#573a24', 2.6, 1);
      }
      S.rope(cord, '#a08a62', 3.6);
      S.restore();
    }
    for (let i = 0; i < 15; i++) {
      const offset = i - 7, x0 = 450 + offset * 28.6;
      const age = Math.max(0, t - .017 * Math.min(Math.abs(offset - 5), Math.abs(offset + 5)));
      const life = .64 + .08 * (i % 4), u = unit(age / life);
      const x = x0 + Math.sin(2.7 * i) * u * 38, water = 942 + (i % 4) * 19;
      if (age < life) {
        const y = lerp(DECK - 20 * Math.cos(offset * .2), water, u * u) - (26 + 31 * (i % 3)) * u * (1 - u) * 3;
        this.boards.add(x, y + 4, 0, 27, 7, 42 - (i % 3) * 5, (i % 2 ? -1 : 1) * u * (2.8 + i % 4), u * (3.4 + i * 1.7 % 4) * (i % 3 ? 1 : -1),
          (i * .381 + .2) % 1, 0, 0, opacity * (1 - u * u * .55));
      } else drawSplash(S, x, water, unit((age - life) / .52), opacity);
    }
  }

  // 运笔时桥工从碰到的那盏灯下牵出一根绳，绳头追着笔走，微微坠着。
  private tow(pts: readonly number[], real: number) {
    let side = 0, origin = 0, x = 0, y = DECK;
    const cable: Vec[] = [];
    for (let i = 0; i < pts.length; i += 2) {
      const px = pts[i], py = pts[i + 1];
      if (!origin) {
        if (Math.hypot(px - LEFT, py - DECK) < 66) origin = LEFT;
        else if (Math.hypot(px - RIGHT, py - DECK) < 66) origin = RIGHT;
        else continue;
        side = origin === LEFT ? 1 : -1;
        x = origin;
        cable.push([origin - side * 21, 712], [x, y + 20]);
      }
      const other = side === 1 ? RIGHT : LEFT, landed = Math.hypot(px - other, py - DECK) < 66;
      const end = landed ? other : clamp(px, LEFT, RIGHT);
      if ((end - x) * side < 1) continue;
      const limit = Math.min(80, (end - LEFT) * .65, (RIGHT - end) * .65);
      x = end; y = DECK + clamp(py - DECK, -limit, limit);
      cable.push([x, y + 24 + 7 * Math.sin((x - LEFT) * .031) + .8 * Math.sin(real * 46 + x * .05)]);
      if (landed) break;
    }
    if (cable.length < 3) return 0;
    this.shapes.rope(cable, '#b89d6b', 3.4);
    return Math.abs(x - origin) / (RIGHT - LEFT);
  }

  /** 桥板一块接一块从墨里翻上来扣住，梁和栏杆跟在后面。坡面与桥工落脚用同一条 deckHeight。 */
  private span(p: number, pts: readonly number[], reverse: boolean, settled: number, reduced: boolean) {
    const u = (i: number) => reverse ? 1 - i / COUNT : i / COUNT;
    const X = (i: number) => lerp(LEFT, RIGHT, u(i)), Y = (i: number) => deckHeight(pts, X(i));
    const flight = p * (COUNT + 4), tip = Math.min(flight, COUNT), side = reverse ? -1 : 1;
    this.tip[0] = X(tip); this.tip[1] = Y(tip);
    const hook = reverse ? 686 : 214, back: Vec[] = [[hook + side * 6, 695]], front: Vec[] = [[hook, 704]];
    const backFeet: Vec[] = [], frontFeet: Vec[] = [];
    // 落稳那一下悬索绷直再回弹两三下，只动绳，不动脚下的板。
    const pluck = p < 1 || reduced ? 0 : 8.5 * Math.exp(-4.6 * settled) * Math.sin(settled * 31);
    for (let i = 0; i < tip; i++) {
      const a = unit((flight - i) / 3), seed = (i * .6180339 + .37) % 1;
      const x0 = X(i), y0 = Y(i), x1 = X(i + 1), y1 = Y(i + 1), long = Math.hypot(x1 - x0, y1 - y0);
      const lie = Math.atan2(y1 - y0, x1 - x0) - (reverse ? Math.PI : 0);
      const over = 1 + 2.4 * (a - 1) ** 3 + 1.4 * (a - 1) ** 2; // 冲过头一点再落回来
      const fold = side * 2.5 * (1 - over), turn = lie + fold;
      const cool = p < 1 ? Math.max(0, flight - i - 3) / (COUNT + 4) * LAY : settled + (COUNT + 1 - i) / (COUNT + 4) * LAY;
      const heat = a < 1 ? .35 + .65 * a : Math.exp(-3.4 * cool), wet = a < 1 ? 1 : Math.max(0, 1 - cool * 1.05);
      this.boards.add(x0 + Math.cos(turn) * long * .5 * side, y0 + Math.sin(turn) * long * .5 * side + 3.5, (seed - .5) * 2.4,
        long - 1.5, 7, 45 + (seed * 5.3 % 1) * 4, turn, (1 - over) * (i % 2 ? .8 : -.8), seed,
        cool > 2.4 ? 0 : heat, wet, Math.min(1, a * 5));
      if (a > .45) for (const z of [-15, 17]) {
        const grow = ease((a - .45) / .55);
        this.boards.add(x0 + (x1 - x0) * .5 * grow, y0 + (y1 - y0) * .5 * grow + 11.5, z, long * grow + .8, 8.5, 6, lie, 0, seed, 0, wet * .8, 1, true);
      }
      if (i % 2) continue;
      const raise = unit((flight - i - 1) * .33), arch = Math.sin(u(i) * Math.PI), high = (60 - 27 * arch) * raise;
      const hum = pluck * Math.sin(u(i) * Math.PI * 2 + .5), inset = (450 - x0) * .041;
      backFeet.push([x0 + inset, y0 - 9.5]); back.push([x0 + inset, y0 - 9.5 - high * .9 + hum * .8]);
      frontFeet.push([x0, y0 + 9]); front.push([x0, y0 + 9 - high * .86 + hum]);
    }
    if (p >= .95) { back.push([900 - hook - side * 6, 695]); front.push([900 - hook, 704]); }
    else if (tip > 1) { back.push([this.tip[0], this.tip[1] - 26]); front.push([this.tip[0], this.tip[1] - 14]); }
    // 每落稳一块，溅木屑和墨点。
    const landed = Math.min(COUNT, Math.floor(flight - 2));
    if (p >= 1) this.laid = COUNT;
    if (landed < this.laid) this.laid = Math.max(0, landed);
    if (!reduced) for (; this.laid < landed; this.laid++) this.chips(X(this.laid + .5), Y(this.laid + .5));
    return { back, front, backFeet, frontFeet };
  }

  private chips(x: number, y: number) {
    const { partHigh: hi, partLow: lo, quality } = this.stage, many = quality === 'ultra' ? 2 : 1;
    for (let i = 0; i < 5 * many; i++) {
      const tone = .5 + Math.random() * .7;
      lo.emitRaw(x + jitter(8), y + 8 + jitter(8), jitter(130), -70 - Math.random() * 190, .5 + Math.random() * .4, 1.3, 620,
        1.5 + Math.random() * 1.9, .9, Math.random() * 6, jitter(16), .46 * tone, .25 * tone, .11 * tone, 1, .30 * tone, .16 * tone, .07 * tone, PK.Petal);
    }
    for (let i = 0; i < 3 * many; i++) {
      lo.emitRaw(x + jitter(7), y + 12, jitter(90), 20 - Math.random() * 130, .55 + Math.random() * .4, 1.6, 420,
        1.1 + Math.random() * 1.2, .8, 0, 0, .008, .011, .012, .9, .02, .028, .028, PK.Ink);
    }
    for (let i = 0; i < 4 * many; i++) {
      hi.emitRaw(x + jitter(8), y + jitter(6), jitter(150), -60 - Math.random() * 210, .28 + Math.random() * .34, 2.4, 330,
        1.5, .3, 0, 0, 2.5, 1.45, .45, 1, 1.6, .42, .06, PK.Spark);
    }
  }

  // 桥身在下方的江雾上压一层淡影，桥才不像贴在天上。
  private shadow(rails: { frontFeet: Vec[] } | undefined) {
    if (!rails || rails.frontFeet.length < 2) return;
    const S = this.shapes;
    for (const [x, y] of rails.frontFeet) S.glow(x + 8, y + 42, 46, 24, [.02, .028, .028], .30, 1, 1.5);
  }

  private lampGlow(ink: BridgeInk, power: number[], hoist: number, alpha: number) {
    const S = this.shapes;
    for (const i of [0, 1]) {
      const lit = this.lit[i], x = i ? RIGHT : LEFT, age = this.touched[i];
      if (hoist < .5) {
        // 画面褪成水墨时，两盏灯仍留着自己的火色。
        S.glow(x, DECK, 72, 74, [.02, .02, .02], .9 * (1 - hoist * 2), 1, .9);
        S.glow(x, DECK + 2, 96, 92, lit > .5 ? TEAL : WARM, .20 * power[i] * (1 - hoist * 2), .5, 2.6);
      }
      if (age > .75 || ink.reduced) continue;
      const k = age / .75, fade = (1 - k) ** 1.6, out = 1 - (1 - k) ** 3;
      S.arc(x, DECK, 31 + 52 * out, .55 + .9 * fade, [.30, 1.7, 1.25], fade, i, 7, 1, 1, 1);
      S.arc(x, DECK, 28 + 31 * out, .7, [1.5, 1.0, .25], fade * .8, i + 2, 7, 1, 1, 1);
    }
    this.flush(alpha, true);
    for (const i of [0, 1]) {
      const age = this.touched[i];
      if (age > .7 || hoist > 0) continue;
      // 同一下火顺着吊绳和岸上的旧索往外跑。
      const x = i ? RIGHT : LEFT, m = i ? -1 : 1, X = (v: number) => i ? 900 - v : v;
      const cord: number[] = [x, DECK - 34, x, 668, X(215), 664, X(214), 700];
      for (let j = 1; j <= 12; j++) { const u = j / 12; cord.push(X(214 - 219 * u), 700 + 41 * u * (1 - u) * 2 - 12 * u * u); }
      const reach = 430 * (1 - (1 - age / .7) ** 2);
      this.strips.draw(cord, { mode: Strip.Rope, wide: 13, time: this.real, head: reach, tint: 1, alpha: alpha * (1 - (age / .7) ** 3), seed: m });
    }
  }

  // 松手后光从起笔那头跑到对岸，板跟着它翻。
  private runLight(p: number, pts: readonly number[], reverse: boolean, alpha: number, reduced: boolean) {
    const path: number[] = [], S = this.shapes, L = this.light;
    let head = 0;
    const [tx, ty] = this.tip;
    for (let i = 0; i <= 52; i++) {
      const k = reverse ? 1 - i / 52 : i / 52, x = lerp(LEFT, RIGHT, k), y = deckHeight(pts, x);
      if (i && (reverse ? x >= tx : x <= tx)) head += Math.hypot(x - path[path.length - 2], y - path[path.length - 1]);
      path.push(x, y);
    }
    const fade = Math.min(1, (1 - p) * 7);
    this.strips.draw(path, { mode: Strip.Run, wide: 34, time: this.real, head, alpha: alpha * (.35 + .65 * fade), seed: 3 });
    S.glow(tx, ty, 78, 66, WARM, .42 * fade, 1, 2.6);
    S.star(tx, ty, 38, [1.9, .98, .24], fade, 2, 1);
    this.flush(alpha, true);
    L.set(2, tx, ty, 175, 1.5, .70, .13, fade * .8);
    if (reduced) return;
    const { partHigh: hi, partLow: lo } = this.stage;
    for (let n = this.dt * 260 + Math.random(); n >= 1; n--) {
      const back = (reverse ? 1 : -1) * (90 + Math.random() * 230);
      hi.emitRaw(tx + jitter(7), ty + jitter(7), back, jitter(130) - 40, .22 + Math.random() * .36, 2.6, 160, 1.8, .3, 0, 0,
        2.8, 1.7, .55, 1, 1.5, .40, .05, PK.Spark);
      if (Math.random() < .3) lo.emitRaw(tx + jitter(9), ty + jitter(9), back * .6, jitter(160) - 60, .5, 2.2, 380, 1.5 + Math.random(), .8, 0, 0,
        .008, .011, .012, .9, .02, .028, .028, PK.Ink);
    }
  }

  // 爪下先往桥工头顶溅火星，落点的木头随后冒烟烧红。玩家看火星的去向就知道球往哪飞。
  private embers(ink: BridgeInk, pts: readonly number[]) {
    const fire = ink.fire, { partHigh: hi, partLow: lo } = this.stage;
    if (this.burn > .12) for (let n = this.dt * 34 * this.burn + Math.random(); n >= 1; n--) {
      const x = this.burnAt + jitter(38), y = deckHeight(pts, x) + jitter(8);
      hi.emitRaw(x, y, jitter(18), -40 - Math.random() * 90, .5 + Math.random() * .5, 1, -30, 1.9, .4, 0, 0, 2.6, .85, .12, 1, 1.1, .14, .02, PK.Ember);
      if (Math.random() < .4) lo.emitRaw(x, y - 4, jitter(9), -34 - Math.random() * 22, 1.0, .6, -14, 7, 17, Math.random() * 6, jitter(1), .05, .045, .045, .26, .10, .10, .10, PK.SmokeShape);
    }
    if (!fire || fire.held !== undefined) return;
    const len = Math.hypot(fire.dx, fire.dy) || 1, ux = fire.dx / len, uy = fire.dy / len;
    if (!fire.flying) {
      for (let n = this.dt * 74 + Math.random(); n >= 1; n--) {
        const v = (fire.y - fire.launchY) / (.55 + Math.random() * .25) / Math.max(.2, uy), spread = jitter(.035);
        hi.emitRaw(fire.launchX + jitter(9), fire.launchY + jitter(9), (ux - uy * spread) * v, (uy + ux * spread) * v, .5 + Math.random() * .22, .15, 0,
          2.1, .8, 0, 0, 2.8, .95, .15, .95, 1.3, .16, .02, PK.Spark);
      }
      return;
    }
    for (let n = this.dt * 150 + Math.random(); n >= 1; n--) {
      const side = jitter(20), back = 8 + Math.random() * 46;
      const x = fire.launchX - ux * back - uy * side, y = fire.launchY - uy * back + ux * side;
      hi.emitRaw(x, y, -ux * 60 - uy * side * 3 + jitter(26), -uy * 60 + ux * side * 3 + jitter(26), .35 + Math.random() * .5, 1.6, 40,
        1.9 + Math.random(), .4, 0, 0, 2.9, 1.1, .16, 1, 1.2, .13, .02, PK.Ember);
      if (Math.random() < .13) lo.emitRaw(x - ux * 60, y - uy * 60, jitter(14), -18 - Math.random() * 20, .9, .9, -18, 11, 26, Math.random() * 6, jitter(1.3),
        .045, .035, .035, .30, .10, .095, .095, PK.SmokeShape);
    }
  }

  /** 示范的一笔和爪下的火种。在敌机之上、战机和敌弹之下。 */
  front(): void {
    const f = this.frame, ink = f?.ink;
    if (!f || !ink) return;
    const S = this.shapes, fire = ink.fire;
    if (fire && !fire.flying) {
      const k = ease(fire.near * 1.6 + .2);
      S.glow(fire.launchX, fire.launchY, 90, 90, [2.1, .50, .06], .42 * k);
      S.star(fire.launchX, fire.launchY, 15 + 13 * k, [2.6, .9, .16], .75 * k, 1);
    }
    this.guide(ink, f.alpha);
    this.flush(f.alpha);
  }

  private guide(ink: BridgeInk, alpha: number) {
    const g = ink.guide, S = this.shapes;
    const key = g ? (g.quick ? 'q' : 'b') + (g.x1 > g.x0) : '';
    if (g && key !== this.guideKey) { this.guideAge = 0; this.guideKey = key; }
    if (!g && this.guideAlpha <= .01) { this.guideAlpha = 0; this.guideKey = ''; this.last = undefined; return; }
    // 玩家一落笔就让位，不等这一遍写完。
    this.guideAlpha = near(this.guideAlpha, g ? 1 : 0, this.dt * (g ? 7 : 13));
    const at = g ?? this.last;
    if (!at) return;
    this.last = at;
    const rate = at.quick ? 1.9 : 1;
    this.guideAge = (this.guideAge + this.dt * rate) % (at.quick ? LOOP - .35 : LOOP);
    const path: number[] = [], N = 60;
    let len = 0;
    for (let i = 0; i <= N; i++) {
      const u = i / N, x = lerp(at.x0, at.x1, u), y = lerp(at.y0, at.y1, u) - 4 * at.bow * u * (1 - u);
      if (i) len += Math.hypot(x - path[2 * i - 2], y - path[2 * i - 1]);
      path.push(x, y);
    }
    const t = this.guideAge, k = unit((t - DWELL) / WRITE), head = len * (.5 - .5 * Math.cos(Math.PI * k));
    const still = ink.reduced, a = alpha * this.guideAlpha;
    this.strips.draw(path, { mode: Strip.Guide, wide: 40, time: still ? 0 : this.real, head, age: still ? -1 : t, alpha: a, seed: 2 });
    if (still) return;
    let run = 0, i = 1;
    for (; i < N; i++) {
      const d = Math.hypot(path[2 * i] - path[2 * i - 2], path[2 * i + 1] - path[2 * i - 1]);
      if (run + d >= head) break;
      run += d;
    }
    const d = Math.hypot(path[2 * i] - path[2 * i - 2], path[2 * i + 1] - path[2 * i - 1]) || 1, m = unit((head - run) / d);
    const x = lerp(path[2 * i - 2], path[2 * i], m), y = lerp(path[2 * i - 1], path[2 * i + 1], m);
    const shine = Math.min(1, t * 4) * (1 - ease((t - DWELL - WRITE - .02) / .3)) * this.guideAlpha;
    S.glow(x, y, 58, 52, [1.1, .50, .10], .40 * shine);
    S.star(x, y, 22, [1.7, .85, .20], shine, 5);
    if (k <= 0 || k >= 1 || !g) return;
    const { partHigh: hi, partLow: lo } = this.stage, side = Math.sign(at.x1 - at.x0);
    for (let n = this.dt * 78 + Math.random(); n >= 1; n--) {
      const gold = .7 + Math.random() * .6;
      hi.emitRaw(x + jitter(5), y + jitter(5), side * (10 + jitter(26)), jitter(22) + 6, .6 + Math.random() * .8, 1.1, 34 + Math.random() * 30,
        1.5 + Math.random() * 1.2, .3, 0, 0, 2.3 * gold, 1.2 * gold, .32 * gold, .95, 1.1, .34, .05, PK.Dot);
      if (Math.random() < .17) lo.emitRaw(x + jitter(4), y + 3, side * 22 + jitter(20), 12 + Math.random() * 20, .55 + Math.random() * .4, .8, 210,
        1.6 + Math.random() * 1.7, 1, 0, 0, .008, .011, .012, .9, .02, .028, .028, PK.Ink);
    }
  }

  /** 走在玩家墨迹上的金光，和裹着火球的焰。墨骨由 ribbons 画完后再加，笔杆仍压在最上面。 */
  over(): void {
    const f = this.frame, ink = f?.ink;
    if (!f || !ink) return;
    const S = this.shapes, { pen, meet, fire } = ink;
    if (pen && pen.pts.length >= 4) {
      const { pts } = pen, n = pts.length;
      this.strips.draw(pts, { mode: Strip.Flow, wide: 34, time: ink.reduced ? 0 : this.real, tint: pen.ready ? 1 : 0, seed: (pts[0] * .13) % 7, alpha: f.alpha });
      const x = pts[n - 2], y = pts[n - 1];
      S.glow(x, y, 54, 50, pen.ready ? TEAL : WARM, .30, 1, 2.6);
      S.star(x, y, 17, pen.ready ? [.5, 1.7, 1.2] : [1.7, .85, .2], .8, 3, 1);
      if (!ink.reduced) for (let k = this.dt * 60 + Math.random(); k >= 1; k--) {
        const j = 2 * Math.floor(Math.max(0, n / 2 - 1 - Math.random() ** 2 * 26));
        this.stage.partHigh.emitRaw(pts[j] + jitter(9), pts[j + 1] + jitter(9), jitter(90), 60 + Math.random() * 190, .14 + Math.random() * .16, 1, 900,
          1.5, .3, 0, 0, 2.3, 1.25, .36, .9, 1.2, .35, .05, PK.Dot);
      }
    }
    // 火裹着整颗球烧，所以画在弹体之上。
    if (fire?.flying) {
      const len = Math.hypot(fire.dx, fire.dy) || 1, ux = fire.dx / len, uy = fire.dy / len;
      const tail = (fire.held === undefined ? 1 : .55) * Math.min(230, 62 + fire.travelled * .75), path: number[] = [];
      for (let i = 0; i <= 18; i++) {
        const k = 1 - i / 18, sway = ink.reduced ? 0 : Math.sin(k * 5 - this.real * 11) * 9 * k;
        path.push(fire.launchX - ux * (tail * k - 40) - uy * sway, fire.launchY - uy * (tail * k - 40) + ux * sway);
      }
      this.strips.draw(path, { mode: Strip.Fire, wide: 86, time: ink.reduced ? 0 : this.real, alpha: f.alpha, seed: 5 });
      S.glow(fire.launchX, fire.launchY, 88, 88, [1.0, .20, .012], .26);
      this.flush(f.alpha);
    }
    if (meet) {
      const c: readonly [number, number, number] = meet.covered ? [.5, 2.2, 1.6] : [2.5, 1.5, .5];
      S.glow(meet.x, meet.y, 50, 50, c, .40, 1);
      S.star(meet.x, meet.y, 30 + 4 * Math.sin(this.real * 8), c, 1, 7, 1);
    }
    if (fire?.held !== undefined) {
      const left = clamp(fire.held, 0, 1);
      S.arc(fire.launchX, fire.launchY, 45, 2.4, left > .35 ? [.4, 2.3, 1.7] : [2.6, 1.5, .4], 1, -Math.PI / 2, 6.27 * left, 1, 1);
    }
    this.flush(f.alpha, true);
  }
}

// 朱雀战机的身体。机身、翼根、飞羽、飘带各一张图，按骨架算成有厚度的网格：
// 翅膀分内外两截上下扑、前后收，整机能绕机身轴翻过来看到背面，飘带跟着一串节点甩。
// 自机、翻滚残影、墨替身、蜃影、纸替身都走 drawFighter，只换材质。
import { clamp, smoothstep } from '../core/math';
import type { FighterInk } from '../gl/fighter-mesh';
import type { Renderer } from '../gl/renderer';
import type { WeaponColor } from '../types';
import type { SpriteDef } from './types';

const ROOT = 'art/player/phoenix/';
const COLORS: Record<WeaponColor, number> = { red: 0, blue: 1, purple: 2 };
const skins = (part: string) => ['zhu', 'qing', 'zi'].map(c => `${ROOT}${part}-${c}.webp`);
const lacquer = ['#c8341f', '#1f9b8c', '#6b4e9b'];

// 图缺失时的简形，只保证认得出大形和颜色。
function leaf(c: CanvasRenderingContext2D, color: string, path: string) {
  c.fillStyle = color; c.fill(new Path2D(path));
  c.strokeStyle = '#1d1518'; c.lineWidth = 1; c.stroke(new Path2D(path));
}

/** 逻辑尺寸。灵核落在机身原点，也就是判定点。 */
const HULL = { w: 25, h: 74, y: -34.2 };
const ARM = { w: 37, h: 26, axis: .3 };
const QUILL = { w: 50, h: 23, axis: -.02 };
const SHOULDER = { x: 7.5, y: -7 };
/** 外翼接在内翼的这个位置，前面一段压在黑金肩羽下面。 */
const WRIST = 16;
const SPAN = WRIST + QUILL.w;

export const ZHUQUE_PARTS: SpriteDef[] = [
  { id: 'player_hull', w: HULL.w, h: HULL.h, image: skins('hull'),
    draw(c, f) { leaf(c, lacquer[f], 'M0 -32 L10 0 L0 32 L-10 0Z'); } },
  { id: 'player_arm', w: ARM.w, h: ARM.h, image: skins('arm'),
    draw(c, f) { leaf(c, lacquer[f], 'M-16 -10 L16 0 L8 10 L-16 6Z'); } },
  { id: 'player_quill', w: QUILL.w, h: QUILL.h, image: skins('quill'),
    draw(c, f) { leaf(c, lacquer[f], 'M-23 -9 L23 4 L-10 9Z'); } },
  { id: 'player_ribbon', w: 16, h: 97, image: skins('ribbon'),
    draw(c, f) { leaf(c, lacquer[f], 'M-4 -39 L6 -10 L0 39 L-6 -10Z'); } },
];

export interface WingPose {
  /** 内翼抬起的角度，外翼在它上面再加的角度，翼尖的弯。单位弧度，向上为正。 */
  lift: number; bend: number; curl: number;
  /** 内翼后掠，外翼再加的后掠。前伸为负。 */
  sweep: number; wrist: number;
}

/** 六条飘带，每条 TAIL_N 个节点，战场坐标。 */
export const TAILS = [
  { x: -5, y: 19, seg: 10.4, w: 16, out: -.86, phase: 0 },
  { x: 5, y: 19, seg: 10.4, w: 16, out: .86, phase: 1.9 },
  { x: -3.6, y: 24, seg: 6.6, w: 12, out: -.62, phase: 3.1 },
  { x: 3.6, y: 24, seg: 6.6, w: 12, out: .62, phase: 4.7 },
  { x: 0, y: 29, seg: 5, w: 13, out: 0, phase: 2.4 },
] as const;
export const TAIL_N = 11;

export interface FighterPose {
  x: number; y: number;
  yaw: number;
  /** 绕机身轴的转角，向右滚为正。 */
  roll: number;
  scale: number;
  /** 沿机身方向的拉长，冲刺时用。 */
  stretch: number;
  /** 左、右翼。 */
  wings: [WingPose, WingPose];
  tails: Float32Array;
  /** 双翼与尾带着火的程度。 */
  fire: number;
  /** 灵核亮度。 */
  core: number;
  time: number;
}

export interface FighterLook {
  color: WeaponColor;
  x?: number; y?: number; scale?: number; mirror?: boolean;
  alpha?: number; flash?: number;
  /** 墨剪影、水影、破碎的程度，0..1。 */
  ink?: number; water?: number; torn?: number;
  tint?: readonly [number, number, number];
}

const wing = (): WingPose => ({ lift: .1, bend: 0, curl: 0, sweep: 0, wrist: 0 });
export function newPose(x = 450, y = 1050): FighterPose {
  const tails = new Float32Array(TAILS.length * TAIL_N * 2);
  TAILS.forEach((t, i) => {
    for (let j = 0; j < TAIL_N; j++) {
      tails[(i * TAIL_N + j) * 2] = x + t.x + t.out * j * t.seg * .5;
      tails[(i * TAIL_N + j) * 2 + 1] = y + t.y + j * t.seg;
    }
  });
  return { x, y, yaw: 0, roll: 0, scale: 1, stretch: 1, wings: [wing(), wing()], tails, fire: 0, core: 1, time: 0 };
}
/** 残影和撕碎的替身要定格在那一刻的姿势。 */
export function freeze(p: FighterPose): FighterPose {
  return { ...p, wings: [{ ...p.wings[0] }, { ...p.wings[1] }], tails: p.tails.slice() };
}

const FOCAL = 250;
const LIGHT = [-.50, -.50, .707];

// 当前这架机的变换。逐架画，不会交错。
let ox = 0, oy = 0, size = 1, tall = 1, flip = 1, cy = 1, sy = 0, cr = 1, sr = 0;
let px = 0, py = 0, pz = 0;
function aim(p: FighterPose, x: number, y: number, scale: number, mirror: boolean) {
  ox = x; oy = y; size = p.scale * scale; tall = p.stretch; flip = mirror ? -1 : 1;
  cy = Math.cos(p.yaw); sy = Math.sin(p.yaw); cr = Math.cos(p.roll); sr = Math.sin(p.roll);
}
/** 机体坐标（右、尾、上）到战场坐标。离镜头近的一侧更大。 */
function place(x: number, y: number, z: number) {
  const wx = x * cr + z * sr;
  pz = z * cr - x * sr;
  const k = size * FOCAL / (FOCAL - pz);
  const lx = wx * k / Math.sqrt(tall), ly = y * k * tall;
  px = ox + flip * (lx * cy - ly * sy);
  py = oy + lx * sy + ly * cy;
}
/** 机体内一点此刻的战场坐标。飘带根部、翼尖拉线、炮口都从这里取。 */
export function fighterPoint(p: FighterPose, x: number, y: number, z = 0): [number, number] {
  aim(p, p.x, p.y, 1, false);
  place(x, y, z);
  return [px, py];
}

const JOINTS = 14;
const bone = new Float32Array(JOINTS * 5);
/** 沿翼展积分出翼骨：每个关节的位置、上反角、后掠角。 */
function skeleton(w: WingPose) {
  let x = 0, y = 0, z = 0;
  const step = SPAN / (JOINTS - 1);
  for (let i = 0; i < JOINTS; i++) {
    const d = i * step, out = smoothstep(WRIST * .35, WRIST * 1.5, d), tip = clamp((d - WRIST) / QUILL.w, 0, 1) ** 2;
    const up = w.lift + w.bend * out + w.curl * tip, back = w.sweep + w.wrist * (out + tip * .3);
    const o = i * 5;
    bone[o] = x; bone[o + 1] = y; bone[o + 2] = z; bone[o + 3] = up; bone[o + 4] = back;
    const c = Math.cos(back) * step;
    x += c * Math.cos(up); z += c * Math.sin(up); y += Math.sin(back) * step;
  }
}
let bx = 0, by = 0, bz = 0, up = 0, back = 0;
function along(d: number) {
  const f = clamp(d / SPAN * (JOINTS - 1), 0, JOINTS - 1.001), i = Math.floor(f), t = f - i, o = i * 5;
  bx = bone[o] + (bone[o + 5] - bone[o]) * t; by = bone[o + 1] + (bone[o + 6] - bone[o + 1]) * t;
  bz = bone[o + 2] + (bone[o + 7] - bone[o + 2]) * t; up = bone[o + 3] + (bone[o + 8] - bone[o + 3]) * t;
  back = bone[o + 4] + (bone[o + 9] - bone[o + 4]) * t;
  const past = d - SPAN;
  if (past > 0) { bx += past * Math.cos(back) * Math.cos(up); bz += past * Math.cos(back) * Math.sin(up); by += past * Math.sin(back); }
}
/** 翼尖在机体坐标里的位置。 */
export function wingTip(p: FighterPose, side: -1 | 1): [number, number] {
  skeleton(p.wings[side < 0 ? 0 : 1]);
  along(SPAN * .97);
  return fighterPoint(p, side * (SHOULDER.x + bx - Math.sin(back) * 10 * Math.cos(up)), SHOULDER.y + by + Math.cos(back) * 10, bz);
}

let sr1 = 1, sg1 = 1, sb1 = 1;
/** 法线 (nx,0,nz) 随机身翻转后的受光。翻到背面时压暗偏冷，正面朝光的一侧更亮。 */
function shade(nx: number, nz: number) {
  const x = flip * (nx * cr + nz * sr), z = nz * cr - nx * sr, s = z < 0 ? -1 : 1;
  const lit = Math.max(0, (x * cy * LIGHT[0] + x * sy * LIGHT[1] + z * LIGHT[2]) * s);
  const k = s < 0 ? .20 + .26 * lit : .37 + .89 * lit;
  sr1 = k * (s < 0 ? .84 : 1); sg1 = k * (s < 0 ? .92 : 1); sb1 = k * (s < 0 ? 1.16 : 1);
}

/** 朱雀整机。look 里不写的都按自机的样子画。 */
export function drawFighter(r: Renderer, p: FighterPose, look: FighterLook): void {
  const m = r.fighters, frame = COLORS[look.color];
  const x = look.x ?? p.x, y = look.y ?? p.y, mirror = !!look.mirror, scale = look.scale ?? 1;
  const [tr, tg, tb] = look.tint ?? [1, 1, 1];
  const skin: FighterInk = { flash: look.flash ?? 0, ink: look.ink ?? 0, water: look.water ?? 0, torn: look.torn ?? 0, alpha: look.alpha ?? 1 };
  // 墨影的 tint 只染边，不参与明暗。
  const flat = skin.ink > .5;
  const dot = (u: number, v: number, s: number, t: number, k = 1, burn = 0, a = 1) =>
    m.point(px, py, u, v, skin, flat ? tr : tr * sr1 * k, flat ? tg : tg * sg1 * k, flat ? tb : tb * sb1 * k, s, t, burn, a);
  aim(p, x, y, scale, mirror);

  // 飘带：节点在战场坐标里，克隆体整串平移、缩放、镜像。
  const cloth = r.atlas.get('player_ribbon'), T = p.tails, zoom = scale * (p.scale || 1);
  for (let i = 0; i < TAILS.length; i++) {
    const tail = TAILS[i];
    m.patch(cloth, frame, 2, TAIL_N - 1);
    for (let j = 0; j < TAIL_N; j++) {
      const o = (i * TAIL_N + j) * 2, a = Math.max(0, j - 1) * 2 + i * TAIL_N * 2, b = Math.min(TAIL_N - 1, j + 1) * 2 + i * TAIL_N * 2;
      let dx = T[b] - T[a], dy = T[b + 1] - T[a + 1];
      const len = Math.hypot(dx, dy) || 1; dx /= len; dy /= len;
      const v = j / (TAIL_N - 1), twist = p.time * 3.3 - j * .52 + tail.phase + p.roll;
      const turn = .5 + .5 * Math.abs(Math.cos(twist)), light = .82 + .26 * Math.cos(twist);
      const half = tail.w * .5 * turn * zoom;
      sr1 = sg1 = sb1 = light;
      for (let k = -1; k <= 1; k++) {
        px = x + flip * ((T[o] - p.x) * scale - dy * half * k);
        py = y + (T[o + 1] - p.y) * scale + dx * half * k;
        dot((k + 1) / 2, v, j * tail.seg, k * 5 + i * 17, 1, Math.min(.98, p.fire * (.55 + v * .7)), 1 - .35 * v);
      }
    }
  }

  const arm = r.atlas.get('player_arm'), quill = r.atlas.get('player_quill'), hull = r.atlas.get('player_hull');
  const drawWing = (side: number) => {
    const w = p.wings[side < 0 ? 0 : 1];
    skeleton(w);
    const stack = 1 - .38 * clamp(Math.abs(w.sweep + w.wrist) / 1.3, 0, 1);
    const strip = (sprite: typeof arm, cols: number, from: number, wide: number, high: number, axis: number, burn: number, reach = 1, depth = 1, a = 1) => {
      m.patch(sprite, frame, cols, 2);
      for (let j = 0; j <= 2; j++) for (let i = 0; i <= cols; i++) {
        const u = i / cols, v = j / 2, d = from + u * wide * reach;
        along(d);
        const c = (v - axis) * high * depth * (1 - (1 - stack) * clamp(d / WRIST, 0, 1));
        const inX = -Math.sin(back) * c;
        place(side * (SHOULDER.x + bx + inX * Math.cos(up)), SHOULDER.y + by + Math.cos(back) * c, bz + inX * Math.sin(up));
        shade(-side * Math.sin(up), Math.cos(up));
        dot(u, v, d, c + side * 40, 1, burn * (burn > 1 ? 1 : .35 + .65 * d / SPAN), a);
      }
    };
    // 着火时在飞羽外再罩一层更长的火羽，机身留给原画。
    if (p.fire > .02 && !flat) strip(quill, 7, WRIST - 3, QUILL.w, QUILL.h, QUILL.axis, 1 + p.fire, 1.24, 1.75, p.fire * .9);
    strip(quill, 7, WRIST, QUILL.w, QUILL.h, QUILL.axis, p.fire);
    strip(arm, 5, 0, ARM.w, ARM.h, ARM.axis, p.fire * .6);
  };
  // 翻身时远侧的翅膀被机身挡住，近侧的翅膀盖过机身。
  const near = Math.abs(sr) > .55 ? (sr > 0 ? -1 : 1) : 0;
  drawWing(near > 0 ? -1 : 1);
  if (!near) drawWing(-1);
  const ROWS = 9, COLS = 6;
  const shell = (z: number) => {
    m.patch(hull, frame, COLS, ROWS);
    for (let j = 0; j <= ROWS; j++) for (let i = 0; i <= COLS; i++) {
      const v = j / ROWS, u = (sr > 0) === (z > 0) ? 1 - i / COLS : i / COLS, q = u * 2 - 1;
      // 机身两头尖、胸口鼓。
      const girth = .16 + .84 * Math.sin(Math.PI * clamp(v * 1.06, 0, 1)) ** 1.3, k = clamp(q / girth, -1, 1);
      place(q * HULL.w / 2, HULL.y + v * HULL.h, z * 10.5 * girth * Math.sqrt(1 - k * k));
      shade(k * .72, z * Math.sqrt(1 - .52 * k * k));
      // 腹面没有灵核，翻过去整块背光。
      dot(u, v, q * 10, v * 60, z < 0 ? .4 - .39 * Math.exp(-((q / .8) ** 2) - ((v - .46) / .15) ** 2) : 1.04);
    }
  };
  if (cr < .96) shell(cr < 0 ? 1 : -1);
  shell(cr < 0 ? -1 : 1);
  if (near) drawWing(near);

  if (p.core > 0 && cr > 0 && !flat && !skin.torn) {
    place(0, 0, 8);
    const c = 5.2 * size, a = p.core * skin.alpha * cr;
    m.spark(px, py, c * cr, c, .30, 1.15, 1.35, a * .3);
  }
}

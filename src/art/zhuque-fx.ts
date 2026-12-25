// 朱雀技能的程序特效：替身的纸屑、炽翼的拖火、蜃影脚下的水纹、雷池落下的雷环、重炮的炮口蓄能。
import { clamp } from '../core/math';
import { makeBolt, type Bolt } from '../game/bolt';
import { PK } from '../gl/particles';
import { RS } from '../gl/ribbons';
import type { Renderer } from '../gl/renderer';
import type { WeaponColor } from '../types';
import { TAIL_N, fighterPoint, wingTip, type FighterPose } from './zhuque';

const rnd = (a: number, b: number) => a + (b - a) * Math.random();

/** 剪纸被打碎：宣纸屑翻着落，墨点溅开。 */
export function paperScraps(r: Renderer, x: number, y: number, n: number, speed: number): void {
  for (let i = 0; i < n; i++) {
    const a = rnd(0, 6.283), v = speed * rnd(.3, 1), dark = i % 3 === 0;
    r.partHigh.emitRaw(x + rnd(-14, 14), y + rnd(-10, 10), Math.cos(a) * v, Math.sin(a) * v - 30, rnd(.45, .95), 2.6, 130,
      rnd(3.5, 8), rnd(2, 4), a, rnd(-9, 9),
      dark ? .03 : .93, dark ? .028 : .86, dark ? .03 : .70, .95, dark ? .02 : .62, dark ? .02 : .52, dark ? .022 : .38, PK.Petal);
    if (i % 2) r.partLow.emitRaw(x, y, Math.cos(a) * v * 1.3, Math.sin(a) * v * 1.3, rnd(.35, .7), 4, 60,
      rnd(2, 5), 1, 0, 0, .02, .018, .02, .9, .02, .018, .02, PK.Ink);
  }
}

const tailFire = [4, 6, 7.5, 8.2, 8, 7.4, 6.4, 5.2, 3.8, 2.2, .6];
/** 炽翼：两条长尾拖着火，翼尖掉火星。 */
export function drawBlaze(r: Renderer, pose: FighterPose, color: WeaponColor, k: number, emit: boolean): void {
  if (k < .02) return;
  for (let i = 0; i < 2; i++) {
    const o = i * TAIL_N * 2, path = pose.tails.subarray(o, o + TAIL_N * 2);
    r.ribbonMid.strip(path, tailFire, RS.AuraFire, 1.15, .24, .03, .9 * k);
  }
  if (!emit) return;
  // 尾梢断下来的火舌，往后飘着熄掉。
  for (let i = 0; i < 2; i++) {
    const o = i * TAIL_N * 2 + 2 * Math.floor(rnd(5, TAIL_N)), x = pose.tails[o], y = pose.tails[o + 1];
    r.partHigh.emitRaw(x + rnd(-4, 4), y, rnd(-18, 18), rnd(120, 230), rnd(.2, .42), 1.1, 0,
      rnd(6, 11), 2, rnd(-.4, .4), rnd(-2, 2), 1.2, .26, .02, .9 * k, .5, .03, .005, PK.Flame);
  }
  for (const side of [-1, 1] as const) {
    const [x, y] = wingTip(pose, side);
    r.partHigh.emitRaw(x + rnd(-7, 3) * side, y + rnd(-3, 5), side * rnd(-20, 40), rnd(70, 210), rnd(.22, .5), 1.2, -40,
      rnd(2.2, 4.4), .5, 0, 0, 1.8, .5, .06, k, .9, .08, .01, PK.Ember);
    r.partHigh.emitRaw(x - side * rnd(6, 26), y + rnd(0, 8), rnd(-14, 14), rnd(90, 170), rnd(.16, .3), 1, 0,
      rnd(6, 10), 2, rnd(-.4, .4), rnd(-2, 2), 1.1, .2, .02, .8 * k, .5, .03, .005, PK.Flame);
  }
}

const gather = new Float32Array(18), gatherW = [0, 1.4, 2.8, 4, 4.8, 5, 4.4, 3, 1];
const JET: Record<WeaponColor, [number, number, number]> = { red: [1.5, .34, .04], blue: [.10, 1.1, 1.0], purple: [.85, .28, 1.9] };
/** 集中飞行：双翼收拢，两侧翼尖的气流往尾后合成一束细焰。 */
export function drawGather(r: Renderer, pose: FighterPose, color: WeaponColor, k: number, time: number): void {
  const c = JET[color], [ex, ey] = fighterPoint(pose, 0, 84);
  for (const side of [-1, 1] as const) {
    const [x, y] = wingTip(pose, side);
    for (let i = 0; i <= 8; i++) {
      const v = i / 8, u = 1 - v, sway = Math.sin(time * 17 - i * 1.1 + side) * 2.2 * u * v;
      // 从机尾正后方倒着画到翼尖，亮的一头在翼尖，尾后收细。
      gather[i * 2] = v * v * x + 2 * u * v * (x - side * 3) + u * u * ex + sway;
      gather[i * 2 + 1] = v * v * y + 2 * u * v * (y + 34) + u * u * ey;
    }
    r.ribbonMid.strip(gather, gatherW, RS.Trail, c[0], c[1], c[2], .75 * k);
  }
  const [sx, sy] = fighterPoint(pose, 0, 36), reach = 104 + 7 * Math.sin(time * 37);
  const [tx, ty] = fighterPoint(pose, 0, reach);
  r.ribbonMid.line(tx, ty, sx, sy, 10 * k, RS.Trail, c[0], c[1], c[2], .95 * k);
  r.ribbonMid.line(sx + (tx - sx) * .6, sy + (ty - sy) * .6, sx, sy, 4 * k, RS.Trail, 2, 1.7, 1.2, k);
}

const ring = new Float32Array(66);
function oval(x: number, y: number, rx: number, ry: number, wobble = 0, phase = 0) {
  for (let i = 0; i <= 32; i++) {
    const a = i * Math.PI / 16, k = 1 + wobble * Math.sin(a * 5 + phase);
    ring[i * 2] = x + Math.cos(a) * rx * k; ring[i * 2 + 1] = y + Math.sin(a) * ry * k;
  }
  return ring;
}

/** 蜃影停在一层看不见的水面上，身下一圈圈水纹往外走。 */
export function drawRipples(r: Renderer, x: number, y: number, time: number, alpha: number, hit: number): void {
  for (let i = 0; i < 3; i++) {
    const u = (time * .62 + i / 3) % 1, a = Math.sin(Math.PI * u) * alpha;
    r.ribbonMid.strip(oval(x, y + 16, 26 + 62 * u, 15 + 34 * u, .03, time * 3 + i), 4.5 * (1 - u * .6), RS.Surf, .16, .72, .95, .62 * a);
  }
  if (hit > 0) {
    const u = 1 - hit;
    r.ribbonMid.strip(oval(x, y, 30 + 66 * u, 26 + 58 * u, .05, time * 9), 7 * hit, RS.Glow, .5, 1.3, 1.6, hit);
  }
}

let bolts: Bolt[] = [], struck = -1;
/** 雷环从头顶砸下来：先缩着落，着地后四道电把双翼和环接上。之后翼尖偶尔再放一道。 */
export function drawThunderRing(r: Renderer, pose: FighterPose, radius: number, age: number, fade: number, time: number): void {
  const FALL = .2;
  if (age < FALL) {
    const u = age / FALL, up = (1 - u) ** 1.6;
    r.ribbonTop.strip(oval(pose.x, pose.y - 210 * up, radius * (1.12 - .12 * u), radius * (.34 + .66 * u), .035, time * 40),
      9, RS.Lightning, 1.3, .7, 2.6, .45 + .55 * u);
    r.ribbonTop.strip(ring, 26, RS.Glow, .5, .15, 1.2, .4 * u);
    return;
  }
  const settle = age - FALL, slot = Math.floor(time * 18), busy = settle < .3 || slot % 9 < 2;
  if (!busy) return;
  if (slot !== struck) {
    struck = slot;
    bolts = ([-1, 1] as const).flatMap(side => (settle < .3 ? [-.55, .5] : [rnd(-.8, .8)]).map(v => {
      const [x, y] = wingTip(pose, side), a = (side > 0 ? 0 : Math.PI) + side * v;
      return makeBolt(x, y, pose.x + Math.cos(a) * radius, pose.y + Math.sin(a) * radius, settle < .3 ? 6 : 3.4, 1);
    }));
  }
  const k = fade * (settle < .3 ? 1 : .8);
  for (const b of bolts) {
    r.thunder.path(b.trunk.pts, b.trunk.w, k, time * 11);
    for (const br of b.branches) r.thunder.path(br.pts, br.w, k * .8, time * 9, true);
  }
}

const GUN: Record<WeaponColor, [number, number, number]> = { red: [1.25, .13, .01], blue: [.05, .85, .95], purple: [.62, .16, 1.6] };
const HOT: Record<WeaponColor, [number, number, number]> = { red: [2.2, 1.35, .42], blue: [1.1, 2.0, 2.0], purple: [1.7, 1.2, 2.4] };
const arc = new Float32Array(26);
/** 双翼合拢的炮口里攒出一颗光，三道弧线往里收；出膛时喷一口火。 */
export function drawMuzzle(r: Renderer, pose: FighterPose, color: WeaponColor, charge: number, blast: number, time: number): void {
  const c = GUN[color], h = HOT[color], [x, y] = fighterPoint(pose, 0, -47);
  if (charge > 0) {
    const R = 66 * (1 - charge) + 15;
    for (let k = 0; k < 3; k++) {
      for (let i = 0; i <= 12; i++) {
        const u = i / 12, a = k * 2.094 + time * 9 + u * 1.9, d = R * (1 + .55 * u);
        arc[i * 2] = x + Math.cos(a) * d; arc[i * 2 + 1] = y + Math.sin(a) * d * .82;
      }
      r.ribbonMid.strip(arc, 4.2, RS.Trail, c[0], c[1], c[2], .9 * charge);
    }
    const s = 9 + 17 * charge + 2 * Math.sin(time * 60);
    r.fighters.spark(x, y, s * 1.5, s * 1.5, c[0], c[1], c[2], .8 * charge);
    r.fighters.spark(x, y, s * .8, s * .8, h[0], h[1], h[2], charge);
  }
  if (blast > 0) {
    const k = clamp(blast, 0, 1);
    const out = 1 - k;
    r.fighters.spark(x, y - 14 - 30 * out, 26 + 26 * out, 40 + 62 * out, c[0], c[1], c[2], k);
    r.fighters.spark(x, y - 6 - 20 * out, 15 + 8 * out, 26 + 30 * out, h[0], h[1], h[2], k);
    r.ribbonMid.line(x, y - 150 * (1 - k * .4), x, y + 14, 26 * k, RS.Trail, c[0], c[1], c[2], k);
    for (const side of [-1, 1]) r.ribbonMid.line(x + side * 74 * (1.2 - k), y + 26, x, y, 9 * k, RS.Trail, c[0], c[1], c[2], k * .9);
  }
}

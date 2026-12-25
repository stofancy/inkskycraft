// 铜羽镜和会反射的光。先用几何反射算出整条折线，画面、判定和地上的影子都用同一份结果。
import type { Renderer } from '../gl/renderer';
import type { ArenaLamp } from '../gl/arena';
import { PLUME } from '../art/bosses/sparrow';
import { PI, clamp01, mix, smooth } from './boss-kit';

export interface Pt { x: number; y: number }
/** 立在地上的一面镜子。th 是镜面在地上的走向，0 是横着，正数往右下斜。 */
export interface Mirror { x: number; y: number; th: number; r: number; half: number }
export interface Target { id: string; x: number; y: number; r: number }
export interface Ray { pts: number[]; struck: Mirror[]; end?: Target }

const norm = (x: number, y: number) => { const l = Math.hypot(x, y) || 1; return [x / l, y / l] as const; };
/** 镜面走向没有正反，收进 (-90°, 90°]。 */
export const fold = (a: number) => { a %= PI; return a > PI / 2 ? a - PI : a <= -PI / 2 ? a + PI : a; };

/** 光从 from 照到 at，要送到 to，镜面该怎么放。 */
export function aimMirror(from: Pt, at: Pt, to: Pt) {
  const [ax, ay] = norm(at.x - from.x, at.y - from.y), [bx, by] = norm(to.x - at.x, to.y - at.y);
  return fold(Math.atan2(ay + by, ax + bx));
}

/** 从 (x, y) 朝 a 射出去，遇到镜子就反射，直到打中目标或飞出战场。第一段不会打中光源自己。 */
export function trace(x: number, y: number, a: number, mirrors: readonly Mirror[], targets: readonly Target[], bounces = 5): Ray {
  const out: Ray = { pts: [x, y], struck: [] };
  let dx = Math.cos(a), dy = Math.sin(a), last: Mirror | undefined;
  for (let n = 0; n <= bounces; n++) {
    let best = Infinity, hit: Mirror | undefined, end: Target | undefined;
    for (const m of mirrors) if (m !== last) {
      const ex = m.x - x, ey = m.y - y, mx = Math.cos(m.th), my = Math.sin(m.th), cross = dx * my - dy * mx;
      const near = ex * dx + ey * dy, off = Math.abs(ex * dy - ey * dx);
      // 光与镜面的交点。几乎贴着镜面擦过去时，用离镜心最近的地方。
      let t = near, on = off < m.r;
      if (Math.abs(cross) > .12) {
        const q = (ex * my - ey * mx) / cross, s = (ex * dy - ey * dx) / cross;
        if (Math.abs(s) < m.half) { t = q; on = true; } else if (on) t = near;
      }
      if (on && t > 12 && t < best) { best = t; hit = m; end = undefined; }
    }
    if (n) for (const g of targets) {
      const ex = g.x - x, ey = g.y - y, near = ex * dx + ey * dy, off = Math.abs(ex * dy - ey * dx);
      if (near > 0 && off < g.r && near < best) { best = near; end = g; hit = undefined; }
    }
    if (!hit && !end) {
      // 没碰到东西就打在两侧城墙或者场外。
      const tx = dx > 0 ? (884 - x) / dx : dx < 0 ? (16 - x) / dx : 1e9, ty = dy > 0 ? (1260 - y) / dy : dy < 0 ? (-60 - y) / dy : 1e9;
      best = Math.max(0, Math.min(tx, ty));
    }
    x += dx * best; y += dy * best;
    out.pts.push(x, y);
    if (end) { out.end = end; break; }
    if (!hit) break;
    out.struck.push(hit);
    const mx = Math.cos(hit.th), my = Math.sin(hit.th), k = 2 * (dx * mx + dy * my);
    dx = k * mx - dx; dy = k * my - dy;
    last = hit;
  }
  return out;
}

/** 离折线多远。from 跳过头几个点。 */
export function rayDistance(pts: readonly number[], x: number, y: number) {
  let best = Infinity;
  for (let i = 2; i < pts.length; i += 2) {
    const ax = pts[i - 2], ay = pts[i - 1], ex = pts[i] - ax, ey = pts[i + 1] - ay, l = ex * ex + ey * ey;
    const u = l ? clamp01(((x - ax) * ex + (y - ay) * ey) / l) : 0;
    best = Math.min(best, Math.hypot(x - ax - ex * u, y - ay - ey * u));
  }
  return best;
}

/** 光路上的灯：光源、每个拐点、终点。 */
export function rayLamps(ray: Ray, power: number, out: ArenaLamp[]) {
  const { pts } = ray, full = smooth((power - .35) / .65);
  for (let i = 0; i < pts.length && out.length < 7; i += 2) {
    const k = i ? .35 * clamp01(power / .35) + .75 * full : .3 + .5 * full;
    out.push({ x: pts[i], y: pts[i + 1], radius: 150 + 130 * full, color: [1.1 * k, .72 * k, .28 * k] });
  }
}

/** 镜面烧到什么样，光斑落在哪儿。铜羽和断翼的镜子共用。 */
export class Glaze {
  /** 有没有光照着，1 是弱光，到 2 是烧人的光。 */
  lit = 0; want = 0;
  /** 烧红的范围和现在的温度。凉下来以后范围还在，留一圈回火的颜色。 */
  burn = 0; heat = 0;
  /** 光斑离镜心多远（像素）。 */
  x = 0; y = 0;
  /** 每帧调一次。照着的时候由战斗写 want，没人写就暗下去。 */
  step(dt: number) {
    this.lit += (this.want - this.lit) * Math.min(1, dt * (this.want > this.lit ? 14 : 5));
    this.heat += (Math.max(0, this.want - 1) - this.heat) * Math.min(1, dt * (this.want > 1 ? 5 : .75));
    this.want = 0;
  }
}

/** 一面圆铜镜。th 是镜面在地上的走向；up 是立起来的那根半轴。 */
export function drawMirror(r: Renderer, m: { x: number; y: number; ux: number; uy: number; vx: number; vy: number }, th: number, g: Glaze, t: number, seed: number, alpha: number, melt = 0) {
  // 镜面两边都磨亮，看得见的是朝着场子里的那一面。
  const det = m.ux * m.vy - m.uy * m.vx || 1, s = Math.sin(th) * (450 - m.x) + Math.cos(th) * 320 < 0 ? -1 : 1;
  const view = {
    ...m, nx: s * Math.sin(th), ny: -s * Math.cos(th), reach: 400, t, alpha, lit: g.lit, burn: g.burn, heat: Math.min(1.2, g.heat + melt), melt, seed,
    spotX: (g.x * m.vy - g.y * m.vx) / det, spotY: (g.y * m.ux - g.x * m.uy) / det,
  };
  r.relief.insert(() => r.mirrors.draw(view));
}

/** 影子那一层整体往右下挪了这么多，贴着地的东西要先减回来。 */
export const CAST = [26, 40] as const;

/** 镜面转的时候整片羽跟着歪一点，羽尖还扎在原地。 */
const LEAN = .12;

export type PlumeState = 'cast' | 'set' | 'pull' | 'fly' | 'melt' | 'gone';
/** 一片大铜羽。x、y 是镜心，插着的时候羽尖在它下方。 */
export class Plume implements Mirror {
  readonly r = 44;
  readonly half = 56;
  readonly glaze = new Glaze();
  state: PlumeState = 'cast';
  at = 0;
  x: number; y: number;
  th = 0; want = 0;
  /** 转动的速度。镜子有分量，转过去会过头再晃回来。 */
  turning = 0;
  /** 被玩家划平了，光照上来就弹回铜雀身上。照过一轮以后 spent，它下次开屏才能把镜子掀歪。 */
  flat = false; spent = false;
  /** 自己没立稳，晃平了。只在第一次试镜时用。 */
  loose = false;
  /** 羽尖指向和绕羽轴的转角，飞的时候用。 */
  dir = PI / 2; spin = 0;
  fly = 1;
  hot = 0;
  /** 被哪一束光照过、最多能热到多少、从哪只翅膀甩出来。 */
  seen = 0; cap = 0; wing = 0;
  swatted = false;
  shine = 0;
  size = 1;
  /** 插进地里那一下的余颤。 */
  shake = 0;
  goal: Pt;
  from: Pt;
  constructor(from: Pt, goal: Pt, readonly side: number, t: number) {
    this.from = { ...from }; this.goal = goal; this.x = from.x; this.y = from.y; this.at = t;
    this.dir = Math.atan2(goal.y - from.y, goal.x - from.x);
  }
  get planted() { return this.state === 'set'; }
  tip(k = 1): Pt {
    const a = mix(PI / 2 + this.th * LEAN, this.dir, this.fly);
    return { x: this.x + Math.cos(a) * PLUME.tip * k * this.size, y: this.y + Math.sin(a) * PLUME.tip * k * this.size };
  }

  /** 镜面的横轴。立在地上斜着看，转到侧面也还剩一半宽，始终认得出是一面圆镜。 */
  private across(): [number, number] {
    const turn = Math.cos(this.spin), dx = Math.cos(this.dir), dy = Math.sin(this.dir);
    const face = Math.max(.5, Math.cos(this.th)) + this.shake * .07 * Math.sin(this.th * 9);
    return [mix(face, dy * turn, this.fly), mix(.32 * Math.sin(this.th * 2), -dx * turn, this.fly)];
  }

  draw(r: Renderer, t: number) {
    if (this.state === 'gone') return;
    const info = r.atlas.get('boss-sparrow-plume'), m = r.relief, { w, h, pivot: [ox, oy] } = info, f = this.fly;
    const melt = this.state === 'melt' ? clamp01((t - this.at) / .8) : 0;
    const a = mix(PI / 2 + this.th * LEAN, this.dir, f) + this.shake * .05 * Math.sin(t * 46), dx = Math.cos(a), dy = Math.sin(a);
    const [wx, wy] = this.across(), g = this.glaze, red = clamp01(g.burn * 1.5 - .5) * g.heat + melt, lie = 1 - .62 * melt;
    const place = (u: number, v: number): [number, number, number] => {
      const lx = ((u - .5) * w - ox) * 1.12, ly = ((v - .5) * h - oy) * lie;
      // 羽面中间微微鼓。烧软以后上半截歪下来。
      const droop = melt * 46 * Math.sin(v * 5 + u * 2) * (1 - v), z = 16 * Math.cos((u - .5) * PI) + lx * Math.sin(this.th) * (1 - f) * .5;
      return [lx * wx + ly * dx + droop, lx * wy + ly * dy, z];
    };
    const y = this.y + 110 * melt, fade = 1 - smooth((melt - .55) / .45);
    m.pose(this.x, y, 0, this.size, [1 + g.lit * .08, 1, 1 - g.lit * .04], fade, this.shine * .1);
    m.grid(info, 0, 6, 16, (u, v) => {
      const p = place(u, v);
      // 只有挨着镜子的羽根被烤红，羽尖还是铜绿。
      const q = red * clamp01(1.5 - Math.hypot(p[0], p[1]) / 105) * (.7 + .3 * Math.sin(v * 23 + u * 9 + t * 6)), warm = .1 * g.lit * clamp01(1.4 - Math.hypot(p[0], p[1]) / 120);
      m.point(u, v, ...p, q * 1.1 + warm, q * .2 + warm * .6, q * .02 + warm * .15);
    });
    const s = this.size;
    drawMirror(r, { x: this.x, y, ux: 62 * wx * s, uy: 62 * wy * s, vx: dx * 68 * s * lie, vy: dy * 68 * s * lie }, mix(this.th, 0, f), g, t, this.goal.x * .013, fade, melt);
  }
  shadow(r: Renderer) {
    if (this.state === 'gone' || this.state === 'melt') return;
    const info = r.atlas.get('boss-sparrow-plume');
    if (this.state === 'cast') {
      // 影子先落在要扎的地方，越来越实。
      const k = this.size > 0 ? this.progress : 0;
      r.shadows.push(info, this.goal.x + 40, this.goal.y + PLUME.tip + 40, PI - .607, .5 + .4 * k, .3 * k + .2, 0, 0, 0, 1, 1, 1, .15 + .75 * k);
      return;
    }
    if (this.fly > .5) {
      r.shadows.push(info, this.x + 42, this.y + 60, this.dir - PI / 2, Math.max(.3, Math.abs(Math.cos(this.spin))), .9, 0, 0, 0, 1, 1, 1, .4);
      return;
    }
    // 日头在左上：影子从扎进地里的羽尖起，往右下拖出去。
    const q = this.tip(.97), lay = PLUME.tip * .46 * this.size;
    r.shadows.push(info, q.x + .57 * lay - CAST[0], q.y + .82 * lay - CAST[1], PI - .607, Math.max(.45, Math.abs(Math.cos(this.th + .6))), .55, 0, 0, 0, 1, 1, 1, .7 * (1 - this.fly * 2));
  }
  /** 掷出以后飞到几成。 */
  progress = 0;
}

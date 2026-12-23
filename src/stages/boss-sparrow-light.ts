// 铜羽镜和会反射的光。先用几何反射算出整条折线，画面、判定和地上的影子都用同一份结果。
import type { Renderer } from '../gl/renderer';
import type { ArenaLamp } from '../gl/arena';
import { RS } from '../gl/ribbons';
import { FACE, PLUME } from '../art/bosses/sparrow';
import { PI, clamp01, mix, smooth } from './boss-kit';
import type { SparrowRig } from './boss-sparrow-rig';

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

/** 画一条光。power 0～1 是蓄光时那一缕，1 是真的烧人。 */
export function drawRay(r: Renderer, ray: Ray, power: number, t: number, heat = 0) {
  const { pts } = ray, full = smooth((power - .35) / .65), weak = clamp01(power / .35);
  if (weak <= 0) return;
  const g = .92 - .3 * heat, b = .32 - .22 * heat, beat = .92 + .08 * Math.sin(t * 47);
  for (let i = 2; i < pts.length; i += 2) {
    const ax = pts[i - 2], ay = pts[i - 1], bx = pts[i], by = pts[i + 1];
    if (full > 0) {
      r.ribbonMid.line(ax, ay, bx, by, 50 * full * beat, RS.Glow, 1.1, .45 * g, .08 * b, .28 * full);
      r.ribbonTop.line(ax, ay, bx, by, 24 * full * beat, RS.Beam, 1.5, .8 * g, .3 * b, .85 * full);
    } else {
      r.ribbonMid.line(ax, ay, bx, by, 13, RS.Glow, .8, .62, .26, .2 * weak);
      r.ribbonMid.line(ax, ay, bx, by, 3 + .7 * Math.sin(t * 19), RS.Beam, .8, .62, .22, .42 * weak);
    }
    // 每个拐点一朵光，看得出是在镜面上折的。
    const s = full > 0 ? 26 * full : 11 * weak;
    r.ribbonTop.line(bx - s, by, bx + s, by, s * .9, RS.Glow, 1.5, 1.05 * g, .5 * b, full > 0 ? .8 : .5);
    r.ribbonTop.line(bx, by - s, bx, by + s, s * .5, RS.Glow, 1.5, 1.2 * g, .7 * b, full > 0 ? .6 : .4);
  }
}

/** 光路上的灯：光源、每个拐点、终点。 */
export function rayLamps(ray: Ray, power: number, out: ArenaLamp[]) {
  const { pts } = ray, full = smooth((power - .35) / .65);
  for (let i = 0; i < pts.length && out.length < 7; i += 2) {
    const k = i ? .35 * clamp01(power / .35) + .75 * full : .3 + .5 * full;
    out.push({ x: pts[i], y: pts[i + 1], radius: 150 + 130 * full, color: [1.1 * k, .72 * k, .28 * k] });
  }
}

/**
 * 镜子里的东西：铜雀的倒影和一道斜高光，都裁在椭圆镜面里。镜子转，倒影往一头滑，高光往另一头滑。
 * put 把镜面坐标（横竖都是 -1～1）放到屏幕上，rx、ry 是镜面半宽半高，lit 是有没有光照着。
 */
export function mirrorFace(r: Renderer, rig: SparrowRig, m: Pt & { th: number }, rx: number, ry: number, put: (a: number, b: number) => readonly [number, number, number], lit: number, alpha: number) {
  if (alpha <= 0) return;
  const info = r.atlas.get('boss-sparrow-reflection'), k = r.relief, both = rig.wings[0].on && rig.wings[1].on;
  // 镜像左右是反的，所以右翼没了，镜子里就只剩右翼。
  const flip = both || rig.wings[0].on ? 1 : -1, wide = Math.min(rx, ry * 1.5) * 1.55 * Math.min(1.25, rig.loom), tall = wide * .7;
  // 镜面斜着，里面的倒影还是正的，所以先把镜面自己的歪斜抵掉。
  const lean = ry > rx ? Math.sin(m.th) : 0, thin = ry > rx ? Math.cos(m.th) : 1;
  const sx = -.5 * Math.sin(m.th) * rx * thin + clampOne((rig.x - m.x) / 520) * rx * .2, sy = clampOne((rig.y - 385) / 500) * ry * .4 - ry * .05;
  const tilt = -rig.angle.x * .8, c = Math.cos(tilt), s = Math.sin(tilt), gem = Math.min(1.4, rig.gem), warm = rig.heat;
  const oval = (u: number, v: number) => { const b = v * 2 - 1; return [(u * 2 - 1) * Math.sqrt(Math.max(0, 1 - b * b)) * .97, b * .97] as const; };
  k.pose(0, 0, 0, 1, [.66 + lit * .5 + warm * .2, .6 + lit * .36, .5 + lit * .16], .86 * alpha, 0);
  k.grid(info, both ? 0 : 1, 10, 12, (u, v) => {
    const [a, b] = oval(u, v), x = a * rx * thin - sx, y = b * ry + a * rx * lean - sy, qx = (x * c + y * s) / wide * flip, qy = (y * c - x * s) / tall;
    // 冠顶的宝珠亮了，镜子里那颗也跟着亮。
    const g = rig.gem > .2 ? gem * Math.exp(-(qx * qx * 26 + (qy + .42) ** 2 * 20)) : 0;
    k.point(clamp01(.5 + qx * .5), clamp01(.5 + qy * .5), ...put(a, b), g * .8, g * .75, g * .4);
  });
  const slide = 1.05 * Math.sin(m.th) + .12 * Math.sin(rig.t * .7);
  k.pose(0, 0, 0, 1, [1, .93, .78], (.34 + .5 * Math.min(1, lit)) * alpha, 0);
  k.grid(info, 2, 10, 12, (u, v) => {
    const [a, b] = oval(u, v);
    k.point(clamp01(.5 + (a - slide * .6 + b * .42) * .42), .5, ...put(a, b));
  });
}
const clampOne = (v: number) => Math.max(-1, Math.min(1, v));

/** 影子那一层整体往右下挪了这么多，贴着地的东西要先减回来。 */
export const CAST = [26, 40] as const;

/** 镜面转的时候整片羽跟着歪一点，羽尖还扎在原地。 */
const LEAN = .12;

export type PlumeState = 'cast' | 'set' | 'pull' | 'fly' | 'melt' | 'gone';
/** 一片大铜羽。x、y 是镜心，插着的时候羽尖在它下方。 */
export class Plume implements Mirror {
  readonly r = 42;
  readonly half = 48;
  state: PlumeState = 'cast';
  at = 0;
  x: number; y: number;
  th = 0; want = 0;
  /** 转动的速度。镜子有分量，转过去会过头再晃回来。 */
  turning = 0;
  /** 玩家拨到哪一档，-1 右上斜、0 横、1 右下斜；没拨过是空。 */
  notch?: -1 | 0 | 1;
  /** 羽尖指向和绕羽轴的转角，飞的时候用。 */
  dir = PI / 2; spin = 0;
  fly = 1;
  lit = 0;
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

  draw(r: Renderer, rig: SparrowRig, t: number) {
    if (this.state === 'gone') return;
    const info = r.atlas.get('boss-sparrow-plume'), m = r.relief, { w, h, pivot: [ox, oy] } = info, f = this.fly;
    const melt = this.state === 'melt' ? clamp01((t - this.at) / .8) : 0;
    const a = mix(PI / 2 + this.th * LEAN, this.dir, f) + this.shake * .05 * Math.sin(t * 46), dx = Math.cos(a), dy = Math.sin(a);
    // 羽面的横向：插着时顺着镜面走，飞着时绕羽轴转。
    const turn = Math.cos(this.spin), wx = mix(Math.cos(this.th), dy * turn, f), wy = mix(Math.sin(this.th), -dx * turn, f);
    const hot = clamp01(this.hot) + melt, bright = this.shine, lie = 1 - .62 * melt;
    const place = (u: number, v: number): [number, number, number] => {
      const lx = ((u - .5) * w - ox) * 1.12, ly = ((v - .5) * h - oy) * lie;
      // 羽面中间微微鼓。烧软以后上半截歪下来。
      const droop = melt * 46 * Math.sin(v * 5 + u * 2) * (1 - v), z = 16 * Math.cos((u - .5) * PI) + lx * Math.sin(this.th) * (1 - f) * .5;
      return [lx * wx + ly * dx + droop, lx * wy + ly * dy, z];
    };
    m.pose(this.x, this.y + 110 * melt, 0, this.size, [1 + hot * .2, 1 - hot * .5, 1 - hot * .72], 1 - smooth((melt - .55) / .45), bright * .12, 0, this.size, bright * 1.3);
    m.grid(info, 0, 4, 12, (u, v) => {
      const q = hot * (.35 + .4 * (.5 + .5 * Math.sin(v * 9 + t * 5)));
      m.point(u, v, ...place(u, v), q * .9, q * .2, q * .02);
    });
    // 飞着的时候镜面朝哪边都有，倒影只留一点。
    mirrorFace(r, rig, this, 41, 57, (a, b) => {
      const [x, y, z] = place(FACE.u + a * FACE.ru, FACE.v + b * FACE.rv);
      return [this.x + x * this.size, this.y + 110 * melt + y * this.size, z + 2];
    }, bright, (1 - clamp01(hot * .8)) * (1 - melt) * (1 - .6 * f));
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

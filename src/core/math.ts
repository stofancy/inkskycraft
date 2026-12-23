export const TAU = Math.PI * 2;

export const clamp = (v: number, a: number, b: number) => (v < a ? a : v > b ? b : v);
export const lerp = (a: number, b: number, t: number) => a + (b - a) * t;
export const smoothstep = (a: number, b: number, v: number) => {
  const t = clamp((v - a) / (b - a), 0, 1);
  return t * t * (3 - 2 * t);
};
/** 帧率无关的指数趋近：rate 为每秒趋近速度。 */
export const approach = (cur: number, target: number, rate: number, dt: number) => target + (cur - target) * Math.exp(-rate * dt);
export const dist2 = (ax: number, ay: number, bx: number, by: number) => (ax - bx) ** 2 + (ay - by) ** 2;
export const angleTo = (ax: number, ay: number, bx: number, by: number) => Math.atan2(by - ay, bx - ax);
/** 角度差规范到 -PI..PI。 */
export const angleDiff = (a: number, b: number) => {
  let d = (b - a) % TAU;
  if (d > Math.PI) d -= TAU;
  if (d < -Math.PI) d += TAU;
  return d;
};
export const deg = (d: number) => (d * Math.PI) / 180;

export type Ease = (t: number) => number;
export const Ease = {
  linear: (t: number) => t,
  inQuad: (t: number) => t * t,
  outQuad: (t: number) => 1 - (1 - t) * (1 - t),
  inOutQuad: (t: number) => (t < 0.5 ? 2 * t * t : 1 - (-2 * t + 2) ** 2 / 2),
  inCubic: (t: number) => t * t * t,
  outCubic: (t: number) => 1 - (1 - t) ** 3,
  inOutCubic: (t: number) => (t < 0.5 ? 4 * t * t * t : 1 - (-2 * t + 2) ** 3 / 2),
  outBack: (t: number) => 1 + 2.70158 * (t - 1) ** 3 + 1.70158 * (t - 1) ** 2,
  outExpo: (t: number) => (t >= 1 ? 1 : 1 - 2 ** (-10 * t)),
  inOutSine: (t: number) => -(Math.cos(Math.PI * t) - 1) / 2,
} satisfies Record<string, Ease>;
export type EaseName = keyof typeof Ease;

/** 确定性随机数（mulberry32）。 */
export class Rng {
  private s: number;
  constructor(seed = 12345) {
    this.s = seed | 0;
  }
  next(): number {
    this.s = (this.s + 0x6d2b79f5) | 0;
    let t = Math.imul(this.s ^ (this.s >>> 15), 1 | this.s);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  }
  range(a: number, b: number): number {
    return a + (b - a) * this.next();
  }
  int(a: number, b: number): number {
    return Math.floor(this.range(a, b + 1));
  }
  pick<T>(arr: readonly T[]): T {
    return arr[Math.floor(this.next() * arr.length)];
  }
}

/** 点到线段距离平方。 */
export function segDist2(px: number, py: number, ax: number, ay: number, bx: number, by: number): number {
  const dx = bx - ax, dy = by - ay;
  const l2 = dx * dx + dy * dy;
  let t = l2 > 0 ? ((px - ax) * dx + (py - ay) * dy) / l2 : 0;
  t = clamp(t, 0, 1);
  return dist2(px, py, ax + dx * t, ay + dy * t);
}

/** 线段相交（先做 AABB 快速剔除），返回交点参数 t（在 a 段上），不相交返回 -1。 */
export function segIntersect(
  ax: number, ay: number, bx: number, by: number, cx: number, cy: number, dx: number, dy: number,
): number {
  if ((ax < bx ? bx : ax) < (cx < dx ? cx : dx) || (cx < dx ? dx : cx) < (ax < bx ? ax : bx)
    || (ay < by ? by : ay) < (cy < dy ? cy : dy) || (cy < dy ? dy : cy) < (ay < by ? ay : by)) return -1;
  const rX = bx - ax, rY = by - ay, sX = dx - cx, sY = dy - cy;
  const den = rX * sY - rY * sX;
  if (Math.abs(den) < 1e-9) return -1;
  const qx = cx - ax, qy = cy - ay;
  const t = (qx * sY - qy * sX) / den;
  if (t < 0 || t > 1) return -1;
  const u = (qx * rY - qy * rX) / den;
  return u >= 0 && u <= 1 ? t : -1;
}

/** 射线法点在多边形内。poly 为扁平数组 [x0,y0,x1,y1,...]。 */
export function pointInPoly(x: number, y: number, poly: ArrayLike<number>): boolean {
  let inside = false;
  const n = poly.length >> 1;
  for (let i = 0, j = n - 1; i < n; j = i++) {
    const xi = poly[i * 2], yi = poly[i * 2 + 1], xj = poly[j * 2], yj = poly[j * 2 + 1];
    if (yi > y !== yj > y && x < ((xj - xi) * (y - yi)) / (yj - yi) + xi) inside = !inside;
  }
  return inside;
}

export function polyArea(poly: ArrayLike<number>): number {
  let a = 0;
  const n = poly.length >> 1;
  for (let i = 0, j = n - 1; i < n; j = i++) a += poly[j * 2] * poly[i * 2 + 1] - poly[i * 2] * poly[j * 2 + 1];
  return Math.abs(a) * 0.5;
}

export interface PolyBounds { minX: number; maxX: number; minY: number; maxY: number }

export function polyBounds(poly: ArrayLike<number>): PolyBounds {
  let minX = Infinity, maxX = -Infinity, minY = Infinity, maxY = -Infinity;
  for (let i = 0; i < poly.length; i += 2) {
    const x = poly[i], y = poly[i + 1];
    if (x < minX) minX = x; if (x > maxX) maxX = x;
    if (y < minY) minY = y; if (y > maxY) maxY = y;
  }
  return { minX, maxX, minY, maxY };
}

/**
 * 从折线轨迹提取有效闭环：忽略面积小于 minArea 的起笔/拐角微小自交毛刺（不截断大闭环）；
 * 若未自交，支持尾部向前段轨迹（保留至少 6 个点构成环）磁吸闭合。
 */
export function extractLoops(pts: number[], minArea = 6000, magnetDist = 64): number[][] {
  const n = pts.length >> 1;
  const loops: number[][] = [];
  if (n < 4) return loops;
  for (let i = 0; i < n - 3; i++) {
    const ax = pts[i * 2], ay = pts[i * 2 + 1], bx = pts[i * 2 + 2], by = pts[i * 2 + 3];
    for (let j = n - 2; j >= i + 2; j--) {
      const cx = pts[j * 2], cy = pts[j * 2 + 1], dx = pts[j * 2 + 2], dy = pts[j * 2 + 3];
      const t = segIntersect(ax, ay, bx, by, cx, cy, dx, dy);
      if (t < 0) continue;
      const ix = ax + (bx - ax) * t, iy = ay + (by - ay) * t;
      const poly: number[] = [ix, iy];
      for (let k = i + 1; k <= j; k++) poly.push(pts[k * 2], pts[k * 2 + 1]);
      if (polyArea(poly) >= minArea) {
        loops.push(poly);
        i = j; // 仅在命中有效大环后跳跃，微小毛刺直接忽略不截断后续闭环
        break;
      }
    }
  }
  if (!loops.length && n >= 8 && magnetDist > 0) {
    const ex = pts[(n - 1) * 2], ey = pts[(n - 1) * 2 + 1];
    const m2 = magnetDist * magnetDist;
    let bestI = -1, bestD2 = m2;
    for (let i = 0; i <= n - 7; i++) {
      const d2 = dist2(ex, ey, pts[i * 2], pts[i * 2 + 1]);
      if (d2 < bestD2) { bestD2 = d2; bestI = i; }
    }
    if (bestI >= 0) {
      const poly = pts.slice(bestI * 2);
      const b = polyBounds(poly);
      const bw = b.maxX - b.minX, bh = b.maxY - b.minY;
      // 保留 dev 宽高比守卫（>= 0.45），避免把细长「横」「竖」误判成闭环
      if (Math.min(bw, bh) >= Math.max(bw, bh) * 0.45 && polyArea(poly) >= minArea) {
        loops.push(poly);
      }
    }
  }
  return loops;
}

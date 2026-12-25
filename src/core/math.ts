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
  reseed(seed: number): void { this.s = seed | 0; }
  next(): number {
    this.s = (this.s + 0x6d2b79f5) | 0;
    let t = Math.imul(this.s ^ (this.s >>> 15), 1 | this.s);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  }
  range(a: number, b: number): number {
    return a + (b - a) * this.next();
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

/** 线段相交，返回交点参数 t（在 a 段上），不相交返回 -1。 */
export function segIntersect(
  ax: number, ay: number, bx: number, by: number, cx: number, cy: number, dx: number, dy: number,
): number {
  // 快速包围盒剔除
  if (Math.max(ax, bx) < Math.min(cx, dx) || Math.max(cx, dx) < Math.min(ax, bx)) return -1;
  if (Math.max(ay, by) < Math.min(cy, dy) || Math.max(cy, dy) < Math.min(ay, by)) return -1;
  const rX = bx - ax, rY = by - ay, sX = dx - cx, sY = dy - cy;
  const den = rX * sY - rY * sX;
  if (Math.abs(den) < 1e-9) return -1;
  const t = ((cx - ax) * sY - (cy - ay) * sX) / den;
  const u = ((cx - ax) * rY - (cy - ay) * rX) / den;
  return t >= 0 && t <= 1 && u >= 0 && u <= 1 ? t : -1;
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

export interface PolyBounds { minX: number; minY: number; maxX: number; maxY: number }

export function polyBounds(poly: ArrayLike<number>): PolyBounds {
  let minX = 1e9, minY = 1e9, maxX = -1e9, maxY = -1e9;
  for (let i = 0; i < poly.length; i += 2) {
    const x = poly[i], y = poly[i + 1];
    if (x < minX) minX = x;
    if (x > maxX) maxX = x;
    if (y < minY) minY = y;
    if (y > maxY) maxY = y;
  }
  return { minX, minY, maxX, maxY };
}

/**
 * 从一笔折线 [x0,y0,...] 中提取全部有效闭合环（面积 >= minArea）。
 * 修复旧版小自交毛刺阻断首尾闭合兜底的问题，并支持尾部磁吸回前段轨迹形成闭合环。
 */
export function extractLoops(pts: ArrayLike<number>, minArea = 1500, closeDist = 120): number[][] {
  const n = pts.length >> 1;
  const loops: number[][] = [];
  if (n < 4) return loops;

  // 1. 检测有效自交环（忽略面积小于 minArea 的细小毛刺结）
  for (let i = 0; i < n - 3; i++) {
    const ax = pts[i * 2], ay = pts[i * 2 + 1];
    const bx = pts[(i + 1) * 2], by = pts[(i + 1) * 2 + 1];
    for (let j = i + 2; j < n - 1; j++) {
      const t = segIntersect(ax, ay, bx, by, pts[j * 2], pts[j * 2 + 1], pts[(j + 1) * 2], pts[(j + 1) * 2 + 1]);
      if (t >= 0) {
        const ix = ax + (bx - ax) * t, iy = ay + (by - ay) * t;
        const poly: number[] = [ix, iy];
        for (let k = i + 1; k <= j; k++) poly.push(pts[k * 2], pts[k * 2 + 1]);
        if (polyArea(poly) >= minArea) {
          loops.push(poly);
          i = j;
          break;
        }
      }
    }
  }

  if (!loops.length) {
    const anchor = closingPoint(pts, minArea, closeDist);
    if (anchor >= 0) {
      const poly: number[] = [];
      for (let k = anchor; k < pts.length; k++) poly.push(pts[k]);
      loops.push(poly);
    }
  }
  return loops;
}


/** 预览与收笔共用的磁吸点，返回 x 在交错数组里的下标。笔尾自己附近的短线不能抢走真环。 */
export function closingPoint(pts: ArrayLike<number>, minArea = 1500, closeDist = 120): number {
  if (pts.length < 12) return -1;
  const last = pts.length - 2, ex = pts[last], ey = pts[last + 1];
  let best = -1, distance = (closeDist * .85) ** 2;
  let area2 = 0, length = 0;
  // 以终点为原点，从后往前累加有向面积。每个候选只用再算一个三角形。
  for (let i = last - 2; i >= 0; i -= 2) {
    const dx = pts[i] - ex, dy = pts[i + 1] - ey;
    area2 += dx * (pts[i+3] - ey) - dy * (pts[i+2] - ex);
    length += Math.sqrt(dist2(pts[i], pts[i+1], pts[i+2], pts[i+3]));
    if (i > last - 10 || Math.abs(area2) < 2 * minArea) continue;
    const d = dx * dx + dy * dy;
    // 弯折斩拐一次弯，不能靠补上一条长斜线变成封印。
    if (length * length < 4 * d) continue;
    if (i === 0 && d <= closeDist * closeDist) return 0;
    if (d < distance) { best = i; distance = d; }
  }
  return best;
}

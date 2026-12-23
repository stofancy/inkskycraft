import { RS, type RibbonBatch } from './ribbons';

let widths = new Float32Array(640);
let wash = new Float32Array(640);
let path = new Float32Array(1280);

/** 同一条笔路从按下保留到墨墙消散。只算笔触，不改采样位置和命中宽度。 */
export function inkStroke(batch: RibbonBatch, pts: readonly number[], speeds: readonly number[],
  alpha: number, spread: number, wall = false, ready = false, pools?: readonly number[]) {
  const n = pts.length >> 1;
  if (!n || alpha <= 0) return;
  if (n > widths.length) {
    widths = new Float32Array(n * 2);
    wash = new Float32Array(n * 2);
    path = new Float32Array(n * 4);
  }
  const seed = (pts[0] * .79 + pts[1] * .37) % 512;
  const scale = wall ? .44 + .56 * alpha : 1;
  let pressure = 1;
  for (let i = 0; i < n; i++) {
    const j = i * 2, x = pts[j], y = pts[j+1];
    const end = !i || i === n-1;
    const before = end ? j : j-2, after = end ? j : j+2;
    const ax = x - pts[before], ay = y - pts[before+1];
    const bx = pts[after] - x, by = pts[after+1] - y;
    // 折锋处笔腹跟着毫尖略走内侧。避开反折时的尖刺，首尾始终落在指下。
    const left = Math.max(0, j-4), right = Math.min(2*n-2, j+4);
    const farL = Math.max(0, j-6), farR = Math.min(2*n-2, j+6);
    const dx = .21*(bx-ax) + .13*(pts[left]+pts[right]-2*x) + .055*(pts[farL]+pts[farR]-2*x);
    const dy = .21*(by-ay) + .13*(pts[left+1]+pts[right+1]-2*y) + .055*(pts[farL+1]+pts[farR+1]-2*y);
    const smooth = end ? 0 : Math.min(1, 6 / (Math.hypot(dx,dy) || 1));
    path[j] = x + dx*smooth; path[j+1] = y + dy*smooth;
    // 转弯时自然铺毫，行笔横过笔腹时宽、顺着笔锋时细。
    const bend = end ? 0 : 1 - (ax*bx+ay*by) / (Math.hypot(ax,ay)*Math.hypot(bx,by) || 1);
    const face = Math.abs(.45 * (ax+bx) + .89 * (ay+by)) / (Math.hypot(ax+bx,ay+by) || 1);
    const speed = speeds[i] ?? 700;
    pressure += (1 / (1 + (speed / 680) ** 2) - pressure) * .38;
    const pool = pools?.[i] ?? 0;
    widths[i] = (27 + 23 * pressure + 4 * bend + 9 * face + 7 * pool) * scale;
    wash[i] = 1.65 * widths[i] + 12 * pool;
  }
  // 纸纤维里的淡墨从墨骨一侧向外漫。路径固定，散开时只变渗透前沿。
  if (n > 1) batch.strip(path, wash, RS.InkWash, seed, spread, 0, alpha, n);
  const x = pts[0], y = pts[1];
  const dx = n > 1 ? pts[2] - x : 1, dy = n > 1 ? pts[3] - y : 0;
  const len = Math.hypot(dx, dy) || 1;
  const tx = dx / len, ty = dy / len;
  const start = pools?.[0] ?? 0;
  const size = scale * ((n > 1 ? 1 : .62) + .47 * start);
  batch.line(x - tx * 24 * size, y - ty * 24 * size, x + tx * 39 * size, y + ty * 39 * size,
    36 * size, RS.InkDrop, seed, start, 0, alpha);
  if (n < 2) return;
  if (pools) for (let i = 1; i < pools.length && i < n; i++) {
    const hold = pools[i];
    if (!hold) continue;
    const r = (6 + 34 * hold) * scale, j = 2*i;
    batch.line(pts[j]-r, pts[j+1]-r*.3, pts[j]+r, pts[j+1]+r*.3,
      r*.92, RS.InkDrop, seed+i, hold, 0, alpha);
  }
  // 墨星带着行笔惯性。点位只取决于已落笔的路径，不逐帧抽样。
  let rand = Math.floor(seed * 4096) | 1;
  for (let i = 3; i < n - 1; i += 4 + (rand & 7)) {
    rand = (Math.imul(rand, 1664525) + 1013904223) >>> 0;
    const j = i * 2, vx = path[j] - path[j - 2], vy = path[j + 1] - path[j - 1];
    const inv = 1 / (Math.hypot(vx, vy) || 1);
    const edge = ((rand >>> 8 & 1) ? 1 : -1) * widths[i] * (.76 + (rand >>> 16) / 95000);
    const cx = path[j] - vy * inv * edge, cy = path[j + 1] + vx * inv * edge;
    const r = (2 + (rand >>> 9 & 31) * .16) * scale;
    batch.line(cx - vx * inv * r, cy - vy * inv * r, cx + vx * inv * r, cy + vy * inv * r,
      r * .8, RS.InkDrop, seed + i, 0, 0, .86 * alpha);
  }
  batch.strip(path, widths, wall ? RS.InkWall : RS.Writing, seed, spread, +ready, alpha, n);
}

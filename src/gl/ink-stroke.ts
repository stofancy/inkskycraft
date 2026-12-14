import { RS, type RibbonBatch } from './ribbons';

let widths = new Float32Array(640);

/** 同一条笔路从按下保留到墨墙消散。只算笔触，不改采样位置和命中宽度。 */
export function inkStroke(batch: RibbonBatch, pts: readonly number[], speeds: readonly number[],
  alpha: number, spread: number, wall = false, ready = false) {
  const n = pts.length >> 1;
  if (!n || alpha <= 0) return;
  if (n > widths.length) widths = new Float32Array(n * 2);
  const seed = (pts[0] * .79 + pts[1] * .37) % 512;
  const scale = wall ? .44 + .56 * alpha : 1;
  let pressure = 1;
  for (let i = 0; i < n; i++) {
    // 低速时铺毫，快划时束锋。压感略滞后于速度，以免鼠标事件间隔抖成锯齿。
    const speed = speeds[i] ?? 700;
    pressure += (1 / (1 + (speed / 680) ** 2) - pressure) * .38;
    widths[i] = (28 + 17 * pressure) * scale;
  }
  const x = pts[0], y = pts[1];
  const dx = n > 1 ? pts[2] - x : 1, dy = n > 1 ? pts[3] - y : 0;
  const len = Math.hypot(dx, dy) || 1;
  const tx = dx / len, ty = dy / len;
  const size = scale * (n > 1 ? 1 : .67);
  // 斜按的笔根盖住起点截面，未移动时留一个小墨池。
  batch.line(x - tx * 24 * size, y - ty * 24 * size, x + tx * 39 * size, y + ty * 39 * size,
    36 * size, RS.InkDrop, seed, 0, 0, alpha);
  if (n < 2) return;
  // 偶尔在笔腹外留下随笔向拉长的墨星。点位只取决于已落笔的路径，不逐帧抽样。
  let rand = Math.floor(seed * 4096) | 1;
  for (let i = 3; i < n - 1; i += 5 + (rand & 7)) {
    rand = (Math.imul(rand, 1664525) + 1013904223) >>> 0;
    const j = i * 2, vx = pts[j] - pts[j - 2], vy = pts[j + 1] - pts[j - 1];
    const inv = 1 / (Math.hypot(vx, vy) || 1);
    const edge = ((rand >>> 8 & 1) ? 1 : -1) * widths[i] * (.76 + (rand >>> 16) / 95000);
    const cx = pts[j] - vy * inv * edge, cy = pts[j + 1] + vx * inv * edge;
    const r = (2 + (rand >>> 9 & 31) * .16) * scale;
    batch.line(cx - vx * inv * r, cy - vy * inv * r, cx + vx * inv * r, cy + vy * inv * r,
      r * .8, RS.InkDrop, seed + i, 0, 0, .86 * alpha);
  }
  batch.strip(pts, widths, wall ? RS.InkWall : RS.Writing, seed, spread, +ready, alpha, n);
}

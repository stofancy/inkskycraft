// 雷武器的分叉闪电：中点位移生成主干 + 细分支，逐点半宽沿路径渐细。
export interface BoltPath { pts: number[]; w: number[]; attachFrac?: number }
export interface Bolt { trunk: BoltPath; branches: BoltPath[] }

function displace(x0: number, y0: number, x1: number, y1: number, depth: number, rough: number): number[] {
  // 直接在最终大小的数组中分层填中点。仍然逐层从左到右取随机数，保持原有枝杈。
  const last = 2 << depth;
  const pts: number[] = new Array(last + 2);
  pts[0] = x0; pts[1] = y0; pts[last] = x1; pts[last + 1] = y1;
  let amp = Math.hypot(x1 - x0, y1 - y0) * rough;
  for (let step = last; step > 2; step >>= 1) {
    for (let i = 0; i < last; i += step) {
      const ax = pts[i], ay = pts[i + 1], bx = pts[i + step], by = pts[i + step + 1];
      const dx = bx - ax, dy = by - ay, l = Math.hypot(dx, dy) || 1;
      const o = (Math.random() - 0.5) * amp;
      const mid = i + (step >> 1);
      pts[mid] = (ax + bx) * 0.5 - (dy / l) * o;
      pts[mid + 1] = (ay + by) * 0.5 + (dx / l) * o;
    }
    amp *= 0.55;
  }
  return pts;
}

function taper(pts: number[], w0: number, w1: number): number[] {
  const n = pts.length >> 1, w: number[] = new Array(n);
  const denom = Math.max(1, n - 1);
  for (let i = 0; i < n; i++) {
    const t = i / denom;
    w[i] = (w0 + (w1 - w0) * t) * (0.58 + 0.65 * Math.sin(Math.PI * t)) * (0.86 + Math.random() * 0.28);
  }
  return w;
}

/** hw：主干起点半宽；branches：分支数量。分支预先记录挂接比例 attachFrac，消除每帧搜索。 */
export function makeBolt(x0: number, y0: number, x1: number, y1: number, hw: number, branches: number): Bolt {
  const len = Math.hypot(x1 - x0, y1 - y0);
  const pts = displace(x0, y0, x1, y1, len > 220 ? 4 : 3, 0.24);
  const trunk: BoltPath = { pts, w: taper(pts, hw, hw * 0.065) };
  const out: BoltPath[] = [];
  const n = pts.length >> 1;
  const last = Math.max(1, n - 1);
  for (let k = 0; k < branches && n > 6; k++) {
    const i = 2 + Math.floor(Math.random() * (n - 5));
    const px = pts[i * 2], py = pts[i * 2 + 1];
    const dx = pts[i * 2 + 2] - pts[i * 2 - 2], dy = pts[i * 2 + 3] - pts[i * 2 - 1];
    const a = Math.atan2(dy, dx) + (Math.random() < 0.5 ? -1 : 1) * (0.35 + Math.random() * 0.55);
    const bl = len * (0.08 + Math.random() * 0.16);
    const bp = displace(px, py, px + Math.cos(a) * bl, py + Math.sin(a) * bl, 3, 0.3);
    out.push({ pts: bp, w: taper(bp, hw * 0.24, hw * 0.015), attachFrac: i / last });
  }
  return { trunk, branches: out };
}

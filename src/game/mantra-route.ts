// 神兽飞行路线：直线、圆弧和蛇行首尾相接拼成，朝向连续；按时间取点。
export interface RoutePoint {
  x: number;
  y: number;
  /** 朝向：0 为屏幕上方，顺时针为正。 */
  h: number;
  t: number;
  d: number;
}

const STEP = 16; // 直线取点间距
const RAMP = 260; // 起步加速的路程

export class Route {
  readonly pts: RoutePoint[];
  constructor(x: number, y: number, h = 0) {
    this.pts = [{ x, y, h, t: 0, d: 0 }];
  }
  get end(): RoutePoint {
    return this.pts[this.pts.length - 1];
  }
  /** 当前累计用时（秒），可当作分段标记。 */
  get total(): number {
    return this.end.t;
  }
  private push(x: number, y: number, h: number, v: number): void {
    const p = this.end,
      dd = Math.hypot(x - p.x, y - p.y),
      mid = p.d + dd / 2;
    this.pts.push({ x, y, h, d: p.d + dd, t: p.t + dd / (v * Math.min(1, 0.25 + (0.75 * mid) / RAMP)) });
  }
  line(len: number, v: number): this {
    const p = this.end,
      n = Math.max(1, Math.ceil(len / STEP));
    for (let i = 1; i <= n; i++) {
      const s = (len * i) / n;
      this.push(p.x + Math.sin(p.h) * s, p.y - Math.cos(p.h) * s, p.h, v);
    }
    return this;
  }
  /** 圆弧：sweep 为正向右（顺时针）拐。 */
  arc(radius: number, sweep: number, v: number): this {
    const n = Math.max(2, Math.ceil((Math.abs(sweep) * radius) / 14)),
      dh = sweep / n,
      chord = 2 * radius * Math.sin(Math.abs(dh) / 2);
    for (let i = 0; i < n; i++) {
      const p = this.end,
        hm = p.h + dh / 2;
      this.push(p.x + Math.sin(hm) * chord, p.y - Math.cos(hm) * chord, p.h + dh, v);
    }
    return this;
  }
  /** 沿当前朝向前进 len，横向按正弦摆动 waves 个来回，首尾朝向不变。 */
  snake(len: number, amp: number, waves: number, v: number): this {
    const p0 = this.end,
      n = Math.max(2, Math.ceil(len / STEP)),
      fx = Math.sin(p0.h),
      fy = -Math.cos(p0.h);
    const ease = (u: number) => {
      const a = Math.min(1, u / 0.15),
        b = Math.min(1, (1 - u) / 0.15);
      return a * a * (3 - 2 * a) * (b * b * (3 - 2 * b));
    };
    const lat = (u: number) => amp * Math.sin(2 * Math.PI * waves * u) * ease(u);
    for (let i = 1; i <= n; i++) {
      const u = i / n,
        l = lat(u);
      this.push(
        p0.x + fx * len * u - fy * l,
        p0.y + fy * len * u + fx * l,
        i === n ? p0.h : p0.h + Math.atan2(l - lat((i - 1) / n), len / n),
        v,
      );
    }
    return this;
  }
  /** 时间 s（秒）处的位置与朝向；超出范围停在两端。 */
  at(s: number): { x: number; y: number; h: number } {
    const a = this.pts;
    if (s <= 0) return a[0];
    if (s >= this.end.t) return this.end;
    let lo = 0,
      hi = a.length - 1;
    while (hi - lo > 1) {
      const m = (lo + hi) >> 1;
      if (a[m].t <= s) lo = m;
      else hi = m;
    }
    const f = (s - a[lo].t) / (a[hi].t - a[lo].t || 1);
    return {
      x: a[lo].x + (a[hi].x - a[lo].x) * f,
      y: a[lo].y + (a[hi].y - a[lo].y) * f,
      h: a[lo].h + (a[hi].h - a[lo].h) * f,
    };
  }
}

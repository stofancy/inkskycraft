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
  /** 按距离计时的三次曲线。与上段共用出射方向，下一段继承落点的切线。 */
  bend(launch: number, x2: number, y2: number, x: number, y: number, speed: number): this {
    const p = this.end;
    const x1 = p.x+launch*Math.sin(p.h), y1=p.y-launch*Math.cos(p.h);
    const count = Math.max(6,Math.ceil((launch+Math.hypot(x1-x2,y1-y2)+Math.hypot(x2-x,y2-y))/STEP));
    for (let i=1;i<=count;i++) {
      const t=i/count, s=1-t;
      const px=s**3*p.x+3*s*s*t*x1+3*s*t*t*x2+t**3*x;
      const py=s**3*p.y+3*s*s*t*y1+3*s*t*t*y2+t**3*y;
      const dx=s*s*(x1-p.x)+2*s*t*(x2-x1)+t*t*(x-x2);
      const dy=s*s*(y1-p.y)+2*s*t*(y2-y1)+t*t*(y-y2);
      const turn=Math.atan2(dx,-dy)-this.end.h;
      this.push(px,py,this.end.h+Math.atan2(Math.sin(turn),Math.cos(turn)),speed);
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
  /** 飞行按时间找头，躯干与尾鳍则从头向后量取同一段轨迹。 */
  at(s: number): RoutePoint { return this.sample(s, 't'); }
  atDistance(d: number): RoutePoint { return this.sample(d, 'd'); }

  private sample(s: number, key: 't' | 'd'): RoutePoint {
    const a = this.pts;
    if (s <= 0) return a[0];
    if (s >= this.end[key]) return this.end;
    let lo = 0, hi = a.length - 1;
    while (hi - lo > 1) {
      const m = (lo + hi) >> 1;
      if (a[m][key] <= s) lo = m;
      else hi = m;
    }
    const p = a[lo], q = a[hi], f = (s - p[key]) / (q[key] - p[key] || 1);
    return { x:p.x+(q.x-p.x)*f, y:p.y+(q.y-p.y)*f, h:p.h+(q.h-p.h)*f,
      d:p.d+(q.d-p.d)*f, t:p.t+(q.t-p.t)*f };
  }
}

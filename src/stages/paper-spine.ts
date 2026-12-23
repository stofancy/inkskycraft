// 颈后沿历史轨迹跟随，后半身用惯性关节。甩尾时由尾部主动驱动。
import type { Enemy } from '../game/enemy';
import { clamp } from '../core/math';

interface Rig {
  spine: PaperSpine;
  bodies: Enemy[];
  tail: Enemy;
  sway: number;
  /** 盘在峰上时龙身缠住的那一圈从哪里起头。龙头俯仰转动都不牵动它。 */
  readonly coiled: { x: number; y: number } | null;
  tailDrive(): { angle:number; lag:number; k:number } | null;
}

const PI = Math.PI;
type Pt = { x: number; y: number };
/** 龙身骨架：path 是颈点走过的路，p/q 是 11 个关节本帧与上帧位置（verlet）。 */
export interface PaperSpine {
  path: Pt[];
  p: Pt[];
  q: Pt[];
  len: number[];
  fin: number;
  last: number;
  ang: number[];
  av: number[];
  /** 游动波的相位与当前幅度。 */
  beat: number;
  amp: number;
}
/** 龙身只跟龙头：前四个关节钉在龙头走过的路上（龙头偏头时头两节跟着弯），往后越来越松、带惯性；甩尾时后半身脱开路，由尾段自己发力。
 * 路记的是龙头中心，龙头原地转向不会在路上画圈。 */
const SPINE_PIN = 3;
export function paperSpine(e: Enemy, r: Rig, dt: number, reset: boolean): void {
  const s = r.spine,
    b = r.bodies,
    n = b.length,
    neck = e.anchor('neck'),
    lead = r.coiled ?? { x: e.x, y: e.y },
    reach = Math.abs(e.info.anchors.neck[1]) * e.scaleY;
  if (reset || !s.len.length) {
    s.len = b.map((p) => {
      const [ax, ay] = p.info.anchors.jointIn,
        [bx, by] = p.info.anchors.jointOut;
      return Math.hypot(bx - ax, by - ay) * p.scaleY;
    });
    // 初遇时原画上已有一道盘曲的脊线。重试中途阶段仍从画外飞入。
    const back = { x: Math.sin(e.angle), y: -Math.cos(e.angle) },
      total = reach + s.len.reduce((a, v) => a + v, 0) + 80;
    s.path = [];
    if ((e.data.startPhase??1)===1) {
      // 肩峰向右掀起，腰弓折向左下，尾锋向内回勾，给龙首留出一块空白。
      const knots=[
        [0,0,216,-143,96,-330,-134,-293],
        [-134,-293,-353,-258,-496,-37,-339,123],
        [-339,123,-218,248,-68,110,131,248],
      ];
      for(const [x0,y0,x1,y1,x2,y2,x3,y3] of knots) for(let j=0;j<108;j++) {
        const v=j/108, u=1-v;
        s.path.push({
          x:lead.x+u**3*x0+3*u*u*v*x1+3*u*v*v*x2+v**3*x3,
          y:lead.y+u**3*y0+3*u*u*v*y1+3*u*v*v*y2+v**3*y3,
        });
      }
    } else {
      for (let d=0;d<=total;d+=5) s.path.push({ x: lead.x + back.x * d, y: lead.y + back.y * d });
    }
    s.p = [];
    s.q = [];
    s.fin = 0;
    s.last = b[n - 1].angle;
  }
  const path = s.path;
  // 龙头后缩时把走过的路收回来，否则路上会叠出折返，龙身经过时来回抽动。
  const gap = (a: Pt, c: Pt) => Math.hypot(a.x - c.x, a.y - c.y);
  while (path.length > 4 && gap(lead, path[2]) < gap(path[1], path[2])) path.splice(1, 1);
  // 悬停时左右摆头，路上会堆出小折线。绕了远的一小段直接抄近。
  for (let j = 2, arc = gap(lead, path[1]); j < 20 && j < path.length - 2; j++) {
    arc += gap(path[j - 1], path[j]);
    if (arc > 64) break;
    if (gap(lead, path[j]) < arc * .8) { path.splice(1, j - 1); break; }
  }
  if (gap(lead, path[1]) > 5) path.unshift(lead);
  else path[0] = lead;
  // 第 k 个关节在路上离龙头 reach+D[k]；0 号关节就是颈点本身。
  const D = [reach];
  for (let k = 0; k < n; k++) D.push(D[k] + s.len[k]);
  const marks = [0];
  for (let i = 1; i < path.length; i++)
    marks.push(marks[i - 1] + Math.hypot(path[i].x - path[i - 1].x, path[i].y - path[i - 1].y));
  let keep = path.length;
  while (keep > 3 && marks[keep - 2] > D[n] + 80) keep--;
  path.length = marks.length = keep;
  const at = (d: number): Pt => {
    let i = 1;
    while (i < path.length - 1 && marks[i] < d) i++;
    const a = path[i - 1],
      c = path[i],
      t = (d - marks[i - 1]) / (marks[i] - marks[i - 1] || 1);
    return { x: a.x + (c.x - a.x) * t, y: a.y + (c.y - a.y) * t };
  };
  const wrap = (v: number) => Math.atan2(Math.sin(v), Math.cos(v)),
    swing = (a: Pt, c: Pt) => Math.atan2(c.x - a.x, c.y - a.y);
  const T = D.map((d, k) => (k ? at(d) : neck));
  if (dt > 0 && !reset) {
    // 横波从颈后往尾巴传，飞得越快摆得越急。悬停时靠它继续游，不会僵在原地。
    const pace = s.p.length ? Math.hypot(s.p[1].x - s.q[1].x, s.p[1].y - s.q[1].y) / dt : 0;
    s.beat += dt * (2.5 + Math.min(1000, pace) * .0042);
    s.amp += (r.sway - s.amp) * (1 - Math.exp(-dt * 3.5));
    const line = T.map((v) => ({ ...v }));
    for (let k = 1; k <= n; k++) {
      const a = line[k - 1], c = line[Math.min(n, k + 1)], l = gap(a, c) || 1;
      // 已经弯得急的地方不再叠波，避免龙节折过头。
      const b = line[k], turn = k < n ? Math.abs(wrap(swing(a, b) - swing(b, c))) : 0;
      const w = s.amp * clamp(1.25 - turn * 1.5, .15, 1) * Math.min(1, k / 4) * (.8 + .5 * k / n) * Math.sin(s.beat - k * .92);
      T[k].x -= ((c.y - a.y) / l) * w;
      T[k].y += ((c.x - a.x) / l) * w;
    }
  }
  if (!s.p.length) {
    s.p = T.map((v) => ({ ...v }));
    s.q = T.map((v) => ({ ...v }));
  }
  const P = s.p,
    Q = s.q,
    drive = r.tailDrive(),
    free = drive ? SPINE_PIN + 1 : n + 1;
  // 路径拉力：前段 1（严格跟路），尾端 0.5；甩尾段 0。
  const pull = (k: number) => (k >= free ? 0 : k <= SPINE_PIN ? 1 : 1 - (0.5 * (k - SPINE_PIN)) / (n - SPINE_PIN));
  if (drive && !s.ang.length)
    for (let j = SPINE_PIN; j < n; j++) {
      const a = swing(P[j], P[j + 1]);
      s.ang[j] = a;
      s.av[j] = dt > 0 ? clamp(wrap(a - swing(Q[j], Q[j + 1])) / dt, -5, 5) : 0;
    }
  if (!drive) {
    s.ang = [];
    s.av = [];
  }
  if (dt <= 0) {
    if (!drive)
      for (let k = 0; k <= n; k++) {
        P[k] = { ...T[k] };
        Q[k] = { ...T[k] };
      }
  } else {
    const f = dt * 60;
    for (let k = 1; k < free; k++) {
      const p = P[k],
        q = Q[k],
        damp = Math.pow(0.9, f),
        vx = (p.x - q.x) * damp,
        vy = (p.y - q.y) * damp;
      q.x = p.x;
      q.y = p.y;
      p.x += vx;
      p.y += vy;
      const a = 1 - Math.pow(1 - pull(k), f);
      p.x += (T[k].x - p.x) * a;
      p.y += (T[k].y - p.y) * a;
    }
    if (drive) {
      // 尾段按摆角算：尾段自己出力（越靠尾尖越大），相邻节互相带，撒手后靠惯性甩完再被阻尼停住。
      const j0 = SPINE_PIN,
        root = swing(T[j0 - 1], T[j0]),
        C = drive.k > 0 ? 4 : 3,
        sub = 4,
        h = dt / sub;
      for (let it = 0; it < sub; it++) {
        for (let j = j0; j < n; j++) {
          const u = (j - j0 + 1) / (n - j0),
            aim = root + drive.angle - drive.lag * u * u;
          let acc =
            drive.k * u * wrap(aim - s.ang[j]) - C * s.av[j] + 25 * wrap((j > j0 ? s.ang[j - 1] : root) - s.ang[j]);
          if (j < n - 1) acc += 25 * wrap(s.ang[j + 1] - s.ang[j]);
          s.av[j] = clamp(s.av[j] + acc * h, -5, 5);
        }
        for (let j = j0; j < n; j++) s.ang[j] += s.av[j] * h;
      }
      for (let k = free; k <= n; k++) {
        Q[k] = { ...P[k] };
        const a = s.ang[k - 1];
        P[k] = { x: P[k - 1].x + Math.sin(a) * s.len[k - 1], y: P[k - 1].y + Math.cos(a) * s.len[k - 1] };
      }
    }
  }
  P[0] = { ...T[0] };
  {
    // 龙头偏头盯人时颈点离开路，头三节跟着弯过去，脖子不拉开缝；甩尾时 3 号关节是尾段支点，不动。
    const inv = P.map((_, k) =>
        k === 0 ? 0 : k < SPINE_PIN ? [0, 0.6, 0.35][k] : k === SPINE_PIN && !drive ? 0.15 : 1 - pull(k),
      ),
      last = drive ? SPINE_PIN : n;
    for (let it = 0; it < 10; it++)
      for (let k = 1; k <= last; k++) {
        const a = P[k - 1],
          c = P[k],
          ia = inv[k - 1],
          ic = inv[k];
        if (ia + ic <= 0) continue;
        const dx = c.x - a.x,
          dy = c.y - a.y,
          d = Math.hypot(dx, dy) || 1,
          m = (d - s.len[k - 1]) / d / (ia + ic);
        a.x += dx * m * ia;
        a.y += dy * m * ia;
        c.x -= dx * m * ic;
        c.y -= dy * m * ic;
      }
  }
  // 保长同时限制竹骨的折角。沿旧路线回头或停下来衔印时，不能把脖子折回胸腔。
  // 从上一帧朝向追过去，避免目标穿过背后时左右跳边；主动甩尾仍由摆角解算。
  let axis=e.angle-PI/2;
  for (let k = 1; k <= n; k++) {
    const a=P[k-1], c=P[k];
    let aim=Math.atan2(c.y-a.y,c.x-a.x);
    if(!drive && !reset && dt>0) {
      const prev=b[k-1].angle+PI/2;
      const rate=dt*(7.6-.25*k);
      const turn=prev+clamp(wrap(aim-prev),-rate,rate);
      const bend=k===1?1.31:1.02-.023*k;
      aim=axis+clamp(wrap(turn-axis),-bend,bend);
    }
    axis=aim;
    const tx=a.x+Math.cos(aim)*s.len[k-1]-c.x;
    const ty=a.y+Math.sin(aim)*s.len[k-1]-c.y;
    c.x += tx;
    c.y += ty;
    Q[k].x += tx;
    Q[k].y += ty;
  }
  // 甩尾期间把路的后段改成当前尾巴的姿态；收招后沿这条路接着走，尾巴不会弹回旧位置。
  if (drive) {
    let i = 1;
    while (i < path.length && marks[i] < D[free - 1] - 1) i++;
    path.length = i;
    path.push({ ...P[free - 1] });
    for (let k = free; k <= n; k++) {
      const a = P[k - 1],
        c = P[k],
        steps = Math.max(1, Math.round(s.len[k - 1] / 5));
      for (let j = 1; j <= steps; j++)
        path.push({ x: a.x + ((c.x - a.x) * j) / steps, y: a.y + ((c.y - a.y) * j) / steps });
    }
    const a = P[n - 1],
      c = P[n],
      l = Math.hypot(c.x - a.x, c.y - a.y) || 1;
    for (let j = 1; j <= 16; j++) path.push({ x: c.x + ((c.x - a.x) / l) * 5 * j, y: c.y + ((c.y - a.y) / l) * 5 * j });
  }
  b.forEach((p, i) => {
    const a = P[i],
      c = P[i + 1];
    p.angle = Math.atan2(c.y - a.y, c.x - a.x) - PI / 2;
    p.x = a.x;
    p.y = a.y;
    const root = p.local(...p.info.anchors.jointIn);
    p.x += a.x - root.x;
    p.y += a.y - root.y;
  });
  // 尾鳍跟着尾节转速往反方向拖一点。
  const a9 = b[n - 1].angle,
    da = Math.atan2(Math.sin(a9 - s.last), Math.cos(a9 - s.last));
  s.last = a9;
  if (dt > 0) s.fin += (clamp((-da / dt) * 0.08, -0.8, 0.8) - s.fin) * (1 - Math.exp(-dt * 10));
  r.tail.offRot = s.fin;
}

// 敌弹池。形状/颜色/加速度/角速度/悬停/自定义更新。
import { BULLET_SHAPES, type BulletShape } from '../gl/bullets';
import { PLAY_H, PLAY_W } from '../types';
import { angleDiff } from '../core/math';

export type { BulletShape };

/** 敌弹颜色（线性 HDR）。 */
export const BULLET_COLORS = {
  cyan: [0.2, 1.0, 1.25],
  magenta: [1.35, 0.18, 0.95],
  violet: [0.75, 0.32, 1.5],
  amber: [1.45, 0.62, 0.1],
  lime: [0.55, 1.3, 0.15],
  red: [1.6, 0.15, 0.1],
  blue: [0.25, 0.45, 1.7],
  white: [1.2, 1.15, 1.1],
  gold: [1.45, 1.0, 0.3],
} as const satisfies Record<string, readonly [number, number, number]>;
export type BulletColor = keyof typeof BULLET_COLORS;

export const SHAPE_IDX: Record<BulletShape, number> = Object.fromEntries(
  BULLET_SHAPES.map((s, i) => [s, i]),
) as Record<BulletShape, number>;

const DEFAULT_SIZE: Record<BulletShape, number> = {
  orb: 7, rice: 7, needle: 8, star: 8, ring: 8, petal: 7, big: 16, crystal: 8, flame: 9, ember: 22,
};
/** 判定半径 / 视觉尺寸。 */
const HIT_FACTOR: Record<BulletShape, number> = {
  orb: 0.75, rice: 0.6, needle: 0.4, star: 0.7, ring: 0.75, petal: 0.6, big: 0.8, crystal: 0.6, flame: 0.6, ember: 0.60,
};

export interface BulletStyle {
  shape?: BulletShape;
  color?: BulletColor | readonly [number, number, number];
  /** 视觉尺寸（半径，单位），默认按形状。 */
  size?: number;
  /** 切向加速度（单位/秒²），可负。 */
  accel?: number;
  /** 速度下限 / 上限。 */
  minSpeed?: number;
  maxSpeed?: number;
  /** 角速度（弧度/秒），弯曲弹道。 */
  angVel?: number;
  /** 蓄势秒数。允许编队更新位置，起飞前空心预警、不判受击或擦弹。 */
  delay?: number;
  /** 寿命（秒），到时消失。默认无限；设了 angVel 时默认 14。 */
  life?: number;
  /** 自定义每帧更新；返回 false 则销毁。dt 已含时间缩放。 */
  update?: (b: Bullet, dt: number) => boolean | void;
  /** 同一轮灯火、磁珠或同一对镜瓣共用一个对象。回池后不保留任何同伴指针。 */
  counter?: { readonly kind: 'fox' | 'mirror' | 'drum' } | { readonly kind: 'coil' };
  /** 不能被擦弹 / 抹除（极少用）。 */
  hard?: boolean;
}

/** 弯：出膛 0.3～1.1 秒之间转向。 */
const BEND_FROM = .3, BEND_TO = 1.1;
/** 裂：飞 0.6 秒分成三发，两侧各偏 14 度。 */
const SPLIT_AT = .6, SPLIT_ANGLE = 14 * Math.PI / 180;
/** 场上到这么多发就不再裂、也不再加新的圈。 */
export const BULLET_CAP = 160;

export class Bullet {
  /** 同一个池对象再次出膛时属于另一条轨迹。 */
  flightId = 0;
  x = 0; y = 0;
  speed = 0;
  private _angle = 0;
  dx = 1;
  dy = 0;
  accel = 0;
  minSpeed = 0;
  maxSpeed = 1e9;
  angVel = 0;
  delay = 0;
  life = Infinity;
  age = 0;
  size = 7;
  radius = 5;
  shape = 0;
  r = 1; g = 1; b = 1;
  grazed = false;
  dead = false;
  hard = false;
  seed = 0;
  update: BulletStyle['update'] = undefined;
  /** 还能朝玩家偏多少弧度，满额在转向时段内匀速用完。和 update 各管各的，可以同时有。 */
  bend = 0;
  bendRate = 0;
  /** 会弯的弹偏完了也留着钩尾。 */
  get bends(): boolean { return this.bendRate > 0; }
  /** 到时裂成三发。 */
  splits = false;
  counter: BulletStyle['counter'];
  private _data: Record<string, number> | null = null;

  get warning(): boolean { return this.delay > 0 && this.age <= this.delay; }

  get angle(): number { return this._angle; }
  set angle(a: number) {
    if (a !== this._angle) {
      this._angle = a;
      this.dx = Math.cos(a);
      this.dy = Math.sin(a);
    }
  }

  /** 离裂开还有多近，0..1。不会裂的是 0。 */
  get splitting(): number { return this.splits ? Math.min(1, Math.max(0, this.age - this.delay) / SPLIT_AT) : 0; }

  /** 给着色器的样子：1 是普通弹，2 起带钩尾和裂缝，裂缝的小数是张开多少。 */
  get look(): number { return this.bends || this.splits ? 2 + (this.bends ? 4 : 0) + (this.splits ? 1 + this.splitting * .99 : 0) : 1; }

  /** 出膛时挂上能叠加的本事。 */
  empower(bend: number, splits: boolean): void {
    this.bend = bend;
    this.bendRate = bend / (BEND_TO - BEND_FROM);
    this.splits = splits;
  }

  /** 脚本可用的临时数据（惰性分配，普通子弹零开销）。 */
  get data(): Record<string, number> { return this._data ?? (this._data = {}); }
  set data(v: Record<string, number>) { this._data = v; }
  resetData(): void { this._data = null; }

  get vx(): number { return this.dx * this.speed; }
  get vy(): number { return this.dy * this.speed; }
}

export class BulletPool {
  list: Bullet[] = [];
  private free: Bullet[] = [];
  private nextFlight = 1;
  /** 会弯的弹朝这里偏。 */
  readonly aim = { x: PLAY_W / 2, y: PLAY_H };

  spawn(x: number, y: number, angle: number, speed: number, st: BulletStyle = {}): Bullet {
    const b = this.free.pop() ?? new Bullet();
    b.flightId = this.nextFlight++;
    const shape = st.shape ?? 'orb';
    b.x = x; b.y = y; b.angle = angle; b.speed = speed;
    b.accel = st.accel ?? 0; b.minSpeed = st.minSpeed ?? 0; b.maxSpeed = st.maxSpeed ?? 1e9;
    b.angVel = st.angVel ?? 0; b.delay = st.delay ?? 0; b.life = st.life ?? (st.angVel ? 14 : Infinity);
    b.age = 0; b.size = st.size ?? DEFAULT_SIZE[shape]; b.radius = b.size * HIT_FACTOR[shape];
    b.shape = SHAPE_IDX[shape];
    const c = typeof st.color === 'string' ? BULLET_COLORS[st.color] : st.color ?? BULLET_COLORS.magenta;
    b.r = c[0]; b.g = c[1]; b.b = c[2];
    b.grazed = false; b.dead = false; b.hard = !!st.hard;
    b.seed = Math.random();
    b.update = st.update;
    b.counter = st.counter;
    b.bend = b.bendRate = 0;
    b.splits = false;
    b.resetData();
    this.list.push(b);
    return b;
  }

  tick(dt: number): void {
    const L = this.list;
    let w = 0;
    for (let i = 0; i < L.length; i++) {
      const b = L[i];
      if (!b.dead) {
        b.age += dt;
        if (b.age > b.delay) {
          if (b.accel) b.speed = Math.min(b.maxSpeed, Math.max(b.minSpeed, b.speed + b.accel * dt));
          if (b.angVel) b.angle += b.angVel * dt;
          if (b.bend > 0) this.steer(b, dt);
          const step = b.speed * dt;
          b.x += b.dx * step;
          b.y += b.dy * step;
        }
        if (b.update && b.update(b, dt) === false) b.dead = true;
        if (b.splits && !b.dead && b.splitting >= 1) this.split(b);
        if (b.age > b.life) b.dead = true;
        const m = 60 + b.size;
        if (b.x < -m || b.x > PLAY_W + m || b.y < -m - 200 || b.y > PLAY_H + m) {
          if (b.age > b.delay + 0.5) b.dead = true;
        }
      }
      if (b.dead) this.free.push(b);
      else L[w++] = b;
    }
    L.length = w;
  }

  private steer(b: Bullet, dt: number): void {
    const t = b.age - b.delay;
    if (t < BEND_FROM) return;
    if (t > BEND_TO) { b.bend = 0; return; }
    const off = angleDiff(b.angle, Math.atan2(this.aim.y - b.y, this.aim.x - b.x));
    const turn = Math.min(Math.abs(off), b.bend, b.bendRate * dt);
    b.angle += Math.sign(off) * turn;
    b.bend -= turn;
  }

  /** 原来那发走中间，两边各添一发。三发都不再弯、不再裂。 */
  private split(b: Bullet): void {
    b.splits = false;
    if (this.list.length > BULLET_CAP - 2) return;
    b.bend = b.bendRate = 0;
    b.size *= .82;
    b.radius *= .82;
    for (const side of [-1, 1]) {
      const n = this.spawn(b.x, b.y, b.angle + side * SPLIT_ANGLE, b.speed, { size: b.size, color: [b.r, b.g, b.b] });
      n.shape = b.shape; n.radius = b.radius; n.life = b.life;
      n.accel = b.accel; n.minSpeed = b.minSpeed; n.maxSpeed = b.maxSpeed; n.angVel = b.angVel;
      n.age = b.age; n.delay = b.delay; n.grazed = b.grazed; n.hard = b.hard;
    }
  }

  clear(): void {
    for (let i = 0; i < this.list.length; i++) this.free.push(this.list[i]);
    this.list.length = 0;
  }
}

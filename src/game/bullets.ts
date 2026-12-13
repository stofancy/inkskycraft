// 敌弹池：O(1) 形状查表、缓存单位方向向量免每帧 cos/sin、惰性 data、O(1) 存活计数。
import { BULLET_SHAPES, type BulletShape } from '../gl/bullets';
import { PLAY_H, PLAY_W } from '../types';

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

const SHAPE_IDX: Record<BulletShape, number> = {
  orb: 0, rice: 1, needle: 2, star: 3, ring: 4, petal: 5, big: 6, crystal: 7, flame: 8,
};
const DEFAULT_SIZE: Record<BulletShape, number> = {
  orb: 7, rice: 7, needle: 8, star: 8, ring: 8, petal: 7, big: 16, crystal: 8, flame: 9,
};
const HIT_FACTOR: Record<BulletShape, number> = {
  orb: 0.75, rice: 0.6, needle: 0.4, star: 0.7, ring: 0.75, petal: 0.6, big: 0.8, crystal: 0.6, flame: 0.6,
};

export interface BulletStyle {
  /** 显式标记追踪弹；算盘干扰只移除追踪回调。 */
  homing?: boolean;
  /** 诊断用发射函数名，不改变弹体外观与运动。 */
  attack?: string;
  tracking?: boolean;
  shape?: BulletShape;
  color?: BulletColor | readonly [number, number, number];
  size?: number;
  accel?: number;
  minSpeed?: number;
  maxSpeed?: number;
  angVel?: number;
  delay?: number;
  life?: number;
  update?: (b: Bullet, dt: number) => boolean | void;
  hard?: boolean;
}

export class Bullet {
  x = 0; y = 0;
  prevX = 0; prevY = 0;
  speed = 0;
  private _angle = 0;
  dx = 1; dy = 0;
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
  tracking = false;
  homing = false;
  seed = 0;
  update: BulletStyle['update'] = undefined;
  _data: Record<string, number> | null = null;

  get angle(): number { return this._angle; }
  set angle(a: number) {
    if (a !== this._angle) {
      this._angle = a;
      this.dx = Math.cos(a);
      this.dy = Math.sin(a);
    }
  }
  setAngleSync(a: number): void {
    this._angle = a;
    this.dx = Math.cos(a);
    this.dy = Math.sin(a);
  }
  get data(): Record<string, number> { return (this._data ??= {}); }
  set data(v: Record<string, number>) { this._data = v; }

  get vx(): number { return this.dx * this.speed; }
  get vy(): number { return this.dy * this.speed; }
}

const ONE_SCALE = () => 1;

export class BulletPool {
  list: Bullet[] = [];
  suppress = false;
  aimTarget: ((x: number, y: number) => { x: number; y: number }) | null = null;
  private free: Bullet[] = [];

  /** 零分配统计当前活跃敌弹数，替代 list.filter(b => !b.dead).length。 */
  countAlive(): number {
    const L = this.list;
    let n = 0;
    for (let i = 0; i < L.length; i++) if (!L[i].dead) n++;
    return n;
  }

  spawn(x: number, y: number, angle: number, speed: number, st: BulletStyle = {}): Bullet {
    const b = this.free.pop() ?? new Bullet();
    const shape = st.shape ?? 'orb';
    b.x = b.prevX = x; b.y = b.prevY = y;
    b.setAngleSync(angle);
    b.speed = speed;
    b.accel = st.accel ?? 0; b.minSpeed = st.minSpeed ?? 0; b.maxSpeed = st.maxSpeed ?? 1e9;
    b.angVel = st.angVel ?? 0; b.delay = st.delay ?? 0; b.life = st.life ?? (st.angVel ? 14 : Infinity);
    b.age = 0; b.size = st.size ?? DEFAULT_SIZE[shape]; b.radius = b.size * HIT_FACTOR[shape];
    b.shape = SHAPE_IDX[shape] ?? BULLET_SHAPES.indexOf(shape);
    const c = typeof st.color === 'string' ? BULLET_COLORS[st.color] : st.color ?? BULLET_COLORS.magenta;
    b.r = c[0]; b.g = c[1]; b.b = c[2];
    b.grazed = false; b.dead = false; b.hard = !!st.hard;
    b.seed = Math.random();
    b.update = st.update;
    b.tracking = !!st.tracking;
    b.homing = !!st.homing;
    b._data = null;
    if (this.suppress) b.dead = true; else this.list.push(b);
    return b;
  }

  tick(dt: number, speedScale: (b: Bullet) => number = ONE_SCALE): void {
    const L = this.list;
    const hasCustomScale = speedScale !== ONE_SCALE;
    const aim = this.aimTarget;
    let w = 0;
    for (let i = 0; i < L.length; i++) {
      const b = L[i];
      if (!b.dead) {
        b.prevX = b.x; b.prevY = b.y;
        b.age += dt;
        if (b.age > b.delay) {
          if (b.tracking && aim) {
            const target = aim(b.x, b.y);
            b.angle = Math.atan2(target.y - b.y, target.x - b.x);
          }
          if (b.accel) {
            const ns = b.speed + b.accel * dt;
            b.speed = ns < b.minSpeed ? b.minSpeed : ns > b.maxSpeed ? b.maxSpeed : ns;
          }
          if (b.angVel) b.angle = b.angle + b.angVel * dt;
          const step = b.speed * dt * (hasCustomScale ? speedScale(b) : 1);
          b.x += b.dx * step;
          b.y += b.dy * step;
        }
        if (b.update && b.update(b, dt) === false) b.dead = true;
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

  clear(): void {
    for (let i = 0; i < this.list.length; i++) this.free.push(this.list[i]);
    this.list.length = 0;
  }
}

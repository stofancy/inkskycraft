import { clamp } from '../core/math';
import { PLAY_H, PLAY_W } from '../types';
import type { World } from './world';

const STEP = 1 / 60;
/** 松手后收回多推的那一点，约两次刷新就看不出来。 */
const RECOIL = .008;

/** 突进、闪避是三次方减速。由这一步走过的路推下一步，末尾正好停在落点，不会冲过头。 */
const easing = (left: number) => (left ** 3 - Math.max(0, left - STEP) ** 3) / ((left + STEP) ** 3 - left ** 3);

/**
 * 高刷屏两步之间，自机画在哪儿。平飞直接读此刻按着的方向，按下后下一次刷新就动，不用等下一步逻辑；
 * 突进、闪避、入场、风推沿这一步的走向补。只算画面偏移，逻辑坐标不变。
 */
export class FlightLead {
  x = 0;
  y = 0;
  /** 此刻的方向，执笔时笔尖也用它。 */
  readonly axis = { x: 0, y: 0 };
  private vx = 0;
  private vy = 0;
  private phase = 0;
  private ex = 0;
  private ey = 0;
  constructor(private readonly w: World) {}

  reset(): void { this.x = this.y = this.vx = this.vy = this.phase = this.ex = this.ey = 0; }

  update(phase: number, dt: number): void {
    const w = this.w, p = w.player, inp = w.input, axis = this.axis;
    if (inp.steer) inp.steer(axis);
    else { axis.x = inp.axisX; axis.y = inp.axisY; }
    if (!p.alive || p.deathbombT > 0) { this.reset(); return; }
    const vx = axis.x * p.pace * STEP, vy = axis.y * p.pace * STEP;
    // 松手或掉头时，上次多画出去的那截平滑收回；起步和加速不拖。
    this.ex = this.ex * Math.exp(-dt / RECOIL) + this.spare(this.vx, vx);
    this.ey = this.ey * Math.exp(-dt / RECOIL) + this.spare(this.vy, vy);
    this.vx = vx; this.vy = vy; this.phase = phase;
    const left = w.roll.active ? w.roll.left : w.moves.dashing?.left;
    const keep = p.entering > 0 ? 1 : left !== undefined ? easing(left) : w.forces.length ? 1 : 0;
    let px = p.x - p.flownX, py = p.y - p.flownY;
    if (Math.hypot(px, py) > 90) px = py = 0;
    this.x = clamp(p.x + (vx + px * keep) * phase + this.ex, 26, PLAY_W - 26) - p.x;
    this.y = p.entering > 0 ? py * phase : clamp(p.y + (vy + py * keep) * phase + this.ey, 50, PLAY_H - 36) - p.y;
  }

  private spare(old: number, now: number): number {
    const d = old - now;
    return d * old > 0 ? Math.sign(d) * Math.min(Math.abs(d), Math.abs(old)) * this.phase : 0;
  }
}

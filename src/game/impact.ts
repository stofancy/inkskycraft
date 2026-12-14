// 失手回看只记机心附近的判定几何，最终保留造成这次坠机的那一条轨迹。
import type { Player } from './player';

// 战报和失手回看共用同一个命中原因。碰到实体时才取部位，不能按当时的招式猜。
export const causes = {
  bullet: ['敌弹', '横划留墙，拦下敌弹', '横划可挡'],
  hard: ['硬弹', '墨墙挡不住，侧移避开', '侧移避开'],
  laser: ['光束', '在虚线变亮前飞出去', '避开虚线'],
  body: ['撞击', '拉开距离，从侧面绕过', '拉开距离'],
  jaw: ['龙口', '龙口锁定后，横移出红线', '横移出线'],
  claw: ['龙爪', '被抓住时，向圈外飞', '冲出红圈'],
  sweep: ['扫尾', '尾巴扫来前，飞入两条青线之间', '飞入青线间'],
  scales: ['龙身', '绕开红弧，或穿过青色缺口', '穿过青缝'],
} as const;

export interface ImpactPoint {
  t: number;
  x: number; y: number; r: number;
  px: number; py: number; pr: number;
  ex?: number; ey?: number; warning?: boolean;
}

export interface Impact {
  kind: 'bullet' | 'hard' | 'body' | 'laser';
  contact?: Exclude<keyof typeof causes, Impact['kind']>;
  points: ImpactPoint[];
  /** 只在有泼墨却错过自救且还可复飞时记录。暂停回看不能读取后来拾取的数量。 */
  missedRescue?: { bombs: number; minimum: number; seconds: number };
}

const INTERVAL = 1 / 20;
const WINDOW = .8;
const FRAMES = Math.round(WINDOW / INTERVAL) + 1;
const STRIDE = 7;

// 每条为 id、x、y、半径、附加圈序号或激光终点 x、终点 y、离机心距离平方。
// 预警线以负半径标记。格满时只替换最远的一条，避免密集弹群挤掉近身威胁。
class Nearby {
  private readonly data: Float64Array;
  private end = 0;
  private far = 0;

  constructor(capacity: number) { this.data = new Float64Array(capacity * STRIDE); }

  clear(): void { this.end = this.far = 0; }

  add(d2: number, id: number, x: number, y: number, r: number, extra = 0, ey = 0): void {
    if (d2 > 420 * 420) return;
    const a = this.data;
    let i = this.end;
    if (i === a.length) {
      if (d2 >= a[this.far + 6]) return;
      i = this.far;
    }
    a[i] = id; a[i+1] = x; a[i+2] = y; a[i+3] = r;
    a[i+4] = extra; a[i+5] = ey; a[i+6] = d2;
    if (i === this.end) {
      this.end += STRIDE;
      if (d2 > a[this.far + 6]) this.far = i;
    } else {
      for (let j = 0; j < this.end; j += STRIDE) {
        if (a[j+6] > a[this.far + 6]) this.far = j;
      }
    }
  }

  find(id: number, part: number | undefined, point: ImpactPoint): boolean {
    const a = this.data;
    for (let i = 0; i < this.end; i += STRIDE) {
      if (a[i] !== id || (part !== undefined && a[i+4] !== part)) continue;
      point.x = a[i+1]; point.y = a[i+2]; point.r = Math.max(0, a[i+3]);
      if (part === undefined) {
        point.ex = a[i+4]; point.ey = a[i+5]; point.warning = a[i+3] < 0;
      }
      return true;
    }
    return false;
  }
}

class Sample {
  t = -Infinity;
  px = 0; py = 0; pr = 0;
  readonly bullets = new Nearby(32);
  readonly bodies = new Nearby(12);
  readonly lasers = new Nearby(8);
}

export class ImpactHistory {
  private readonly ring = Array.from({length: FRAMES}, () => new Sample());
  private head = 0;
  private now = 0;
  private next = 0;
  frame?: Sample;
  contact?: Impact['contact'];
  private kind?: Impact['kind'];
  private id = 0;
  private x = 0; private y = 0; private r = 0;
  private px = 0; private py = 0; private pr = 0;
  private extra = 0; private ey = 0;

  reset(): void {
    this.frame = this.kind = undefined;
    this.now = this.next = this.head = 0;
    for (const s of this.ring) s.t = -Infinity;
  }

  // 仅随可操作的碰撞帧前进。暂停、选牌、决死冻结均不冲走最后一段轨迹。
  step(dt: number, p: Player): void {
    this.frame = this.kind = undefined;
    this.now += dt;
    this.px = p.x; this.py = p.y; this.pr = p.hitR;
    if (this.now + 1e-8 < this.next) return;
    // 保留跨帧余量，30 Hz 下交替隔一帧和两帧取样。
    if (!this.next || this.now - this.next >= INTERVAL) this.next = this.now;
    this.next += INTERVAL;
    const s = this.frame = this.ring[this.head];
    this.head = (this.head + 1) % FRAMES;
    s.t = this.now; s.px = p.x; s.py = p.y; s.pr = p.hitR;
    s.bullets.clear(); s.bodies.clear(); s.lasers.clear();
  }

  // 命中帧独立保存，不受采样时刻、近邻容量或弹池回收影响。
  mark(kind: Impact['kind'], id: number, x: number, y: number, r: number, extra = 0, ey = 0): void {
    this.contact = undefined;
    this.kind = kind; this.id = id;
    this.x = x; this.y = y; this.r = r;
    this.extra = extra; this.ey = ey;
  }

  finish(): Impact | undefined {
    const kind = this.kind;
    if (!kind) return;
    const last: ImpactPoint = {t:0, x:this.x, y:this.y, r:this.r, px:this.px, py:this.py, pr:this.pr};
    if (kind === 'laser') { last.ex = this.extra; last.ey = this.ey; last.warning = false; }
    const points = [last];
    for (let i = 1; i <= FRAMES; i++) {
      const s = this.ring[(this.head + FRAMES - i) % FRAMES];
      const t = s.t - this.now;
      if (t >= 0) continue;
      if (t < -WINDOW - 1e-8) break;
      const list = kind === 'laser' ? s.lasers : kind === 'body' ? s.bodies : s.bullets;
      const point = {t, x:0, y:0, r:0, px:s.px, py:s.py, pr:s.pr};
      if (!list.find(this.id, kind === 'laser' ? undefined : this.extra, point)) break;
      points.push(point);
    }
    return {kind, contact:this.contact, points:points.reverse()};
  }
}

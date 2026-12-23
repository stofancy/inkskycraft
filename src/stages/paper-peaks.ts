// 石柱林。留着能挡火，划一笔就断，飞出去砸龙。喷完一场大火全部崩掉，再从江底顶起新的一批。
import type { Enemy } from '../game/enemy';
import type { World } from '../game/world';
import type { Bullet } from '../game/bullets';
import { clamp, segDist2 } from '../core/math';

export interface Peak {
  part: Enemy;
  x: number; y: number; rx: number; ry: number;
  size: number; kind: number; seed: number;
  hp: number; maxHp: number;
  /** 纸龙盘在上面。它自己的火不会打在脚下。 */
  held: boolean;
  hitAt: number; hitX: number; hitY: number;
  brokenAt: number; push: number;
  /** 从江底顶上来的时刻。随江面漂来的没有这一段。 */
  risenAt: number;
  /** 火烧透了，到这一刻就塌。 */
  razeAt?: number;
  /** 被一笔划断甩出去，正在飞。 */
  shot?: { at: number; vx: number; vy: number; angle: number; spin: number; target?: Enemy;
    /** 纸龙抽过来的，落在这一点上。 */
    foe?: { x: number; y: number } };
}

export const PEAK_SPEED = 56;
const GROW = .7;
// 固定三条道，左、右、中轮着来。
const LANES = [225, 675, 450];
const GAP = 430;

export class PaperPeaks {
  list: Peak[] = [];
  /** 甩出去还没落地的。它们不再替人挡火。 */
  shots: Peak[] = [];
  /** 江面已经走过的路程，背景按它往下卷。 */
  travelled = 0;
  blocked = 0;
  halted = false;
  /** 江水走多快。纸龙缠住山或吸气时，整条江都跟着慢下来。 */
  want = PEAK_SPEED;
  speed = PEAK_SPEED;
  private step = 0;
  private born = 0;

  constructor(private readonly w: World) {
    for (const y of [1010, 670, 330, -80]) this.raise(y);
  }

  private raise(y: number, at?: number) {
    const { w } = this, n = this.step++;
    const x = at ?? LANES[n % LANES.length] + (w.rng.next() - .5) * 20;
    const size = 1.5 + .2 * w.rng.next();
    const part = w.spawn({ sprite: 'pd-pillar', hp: 1, invulnerable: true, noCollide: true, ground: true, hits: [[0, -52, 44], [0, 10, 44], [0, 70, 44]] }, x, y);
    part.data.decorative = true;
    part.data.contentRole = 'prop';
    part.data.paperCover = true;
    part.scaleX = part.scaleY = size;
    part.mirror = n % 2 === 1;
    const p: Peak = { part, x, y, rx: 52 * size, ry: 112 * size, size, kind: n % 3, seed: w.rng.next() * 6.28,
      hp: 30, maxHp: 30, held: false, hitAt: -Infinity, hitX: x, hitY: y, brokenAt: Infinity, push: 0, risenAt: at === undefined ? -Infinity : w.t };
    this.list.push(p);
    if (at === undefined) this.born = this.travelled - Math.max(0, y + 260);
    return p;
  }

  tick() {
    const { w } = this, dy = this.halted ? 0 : this.speed * w.dt;
    this.speed += (this.want - this.speed) * (1 - Math.exp(-w.dt * 2.4));
    this.travelled += dy;
    // 碎得多了就补得勤些，场上总有能躲的峰。
    const standing = this.list.filter(p => p.brokenAt === Infinity).length;
    if (this.travelled - this.born > (standing < 3 ? GAP * .55 : GAP) && !this.halted) this.raise(-260);
    for (const p of [...this.list]) if (p.razeAt! <= w.t && p.brokenAt === Infinity) {
      this.shatter(p);
      w.fx.burst(p.x, p.y, 30, 330, [2.1, .8, .15], .8);
    }
    this.fly();
    for (const p of this.list) {
      p.y += dy;
      p.part.x = p.x; p.part.y = p.y;
      p.hitY += dy;
    }
    this.list = this.list.filter(p => {
      const keep = p.y < 1480 && w.t - p.brokenAt < 1.6;
      if (!keep && !p.part.dead) w.remove(p.part);
      return keep;
    });
  }

  /** 纸龙挑一座还在上半屏、站得住的峰。 */
  perchable(x: number): Peak | undefined {
    return this.list.filter(p => p.brokenAt === Infinity && p.y > 200 && p.y < 600)
      .sort((a, b) => Math.abs(a.y - 430) + .25 * Math.abs(a.x - x) - Math.abs(b.y - 430) - .25 * Math.abs(b.x - x))[0];
  }

  /** 能躲火的峰：身后还留得出一架机身的位置。 */
  shelters(from: number) {
    return this.list.filter(p => p.brokenAt === Infinity && !p.held && p.y > from + 150 && p.y < 880);
  }

  /** 江面烧空以后顶起新的一批：远处一根给龙盘，近处两根给人用。避开龙头正趴着的那一侧。 */
  regrow(near: number, count = 3) {
    const { w } = this, s = near < 450 ? 1 : -1;
    [[450 + 190 * s, 340], [450 - 225 * s, 700], [450 + 190 * s, 890]].slice(0, count).forEach(([x, y], i) => {
      const p = this.raise(y, x);
      p.risenAt = w.t + .2 * i;
      w.fx.burst(x, y + 170, 26, 260, [.72, .86, .84], .8);
    });
    this.born = this.travelled;
    w.sfx('explode_s', { vol: .7 });
    w.fx.shake(.25);
  }

  /** 一笔划断，朝 a 的方向甩出去。有目标就追着它的身子飞。 */
  hurl(p: Peak, a: number, target?: Enemy) {
    const { w } = this;
    this.list = this.list.filter(k => k !== p);
    this.shots.push(p);
    p.shot = { at: w.t, vx: Math.cos(a) * 420, vy: Math.sin(a) * 420, angle: 0, spin: (Math.cos(a) < 0 ? -1 : 1) * 5.2, target };
    w.fx.burst(p.x, p.y + 90, 30, 300, [.78, .84, .74], .8);
    w.fx.impulse(Math.cos(a) * 6, Math.sin(a) * 6);
    w.sfx('boss:paper_cut', { pan: (p.x - 450) / 570 });
    w.sfx('explode_s', { vol: .7, pan: (p.x - 450) / 570 });
  }

  /** 纸龙用尾巴抽过来，直直砸向 x、y。 */
  fling(p: Peak, x: number, y: number) {
    const a = Math.atan2(y - p.y, x - p.x);
    this.hurl(p, a);
    p.shot!.foe = { x, y };
  }

  /** 从江底顶起一根来。 */
  sprout(x: number, y: number) {
    this.w.fx.burst(x, y + 170, 26, 260, [.72, .86, .84], .8);
    this.w.sfx('explode_s', { vol: .5, pan: (x - 450) / 570 });
    return this.raise(y, x);
  }

  private fly() {
    const { w } = this, dt = w.dt;
    for (const p of [...this.shots]) {
      const s = p.shot!, t = w.t - s.at, speed = s.foe ? 260 + 900 * Math.min(1, t * 1.1) : 420 + 1500 * Math.min(1, t * 1.8);
      let a = s.foe ? Math.atan2(s.foe.y - p.y, s.foe.x - p.x) : Math.atan2(s.vy, s.vx);
      if (s.target && !s.target.dead) a = Math.atan2(s.target.y - p.y, s.target.x - p.x);
      s.vx = Math.cos(a) * speed; s.vy = Math.sin(a) * speed;
      s.angle += s.spin * dt;
      p.x += s.vx * dt; p.y += s.vy * dt;
      p.part.x = p.x; p.part.y = p.y;
      if (w.frameNo % 2 === 0) w.fx.burst(p.x, p.y, 3, 90, [.78, .84, .74], .5);
      // 飞过去的一路把弹也撞碎。
      if (!s.foe) for (const b of w.bullets.list) if (!b.dead && !b.hard && Math.hypot(b.x - p.x, b.y - p.y) < 105) w.bulletToGold(b);
      if (s.foe && Math.hypot(s.foe.x - p.x, s.foe.y - p.y) < speed * dt * 1.2) { this.shatter(p); continue; }
      if (t > 1.7 || p.x < -120 || p.x > 1020 || p.y < -160 || p.y > 1360) this.shatter(p);
    }
  }

  /** 龙吼把江底的石头震起来。场上不够躲时才补。 */
  quake(from: number, near: number, least = 2) {
    const have = this.shelters(from);
    for (let n = have.length; n < least; n++) {
      const side = have.length ? (have[0].x < 450 ? 640 : 260) : near < 450 ? 250 : 650;
      const x = clamp(side + (this.w.rng.next() - .5) * 60, 150, 750), y = 720 + 80 * n;
      // 旁边已经立着一根的话往中间让，两根不叠在一起。
      const packed = this.list.some(p => p.brokenAt === Infinity && Math.abs(p.x - x) < 160 && Math.abs(p.y - y) < 330);
      const p = this.raise(y, packed ? 450 : x);
      have.push(p);
      this.w.fx.burst(p.x, p.y + 170, 26, 260, [.72, .86, .84], .8);
      this.w.sfx('explode_s', { vol: .6, pan: (p.x - 450) / 570 });
    }
  }

  /** 从江底顶上来时先冒一个尖。 */
  grown(p: Peak) { const k = clamp((this.w.t - p.risenAt) / GROW, 0, 1); return 1 - (1 - k) ** 3; }

  hold(p: Peak, hp: number, hurt: (amount: number, x: number, y: number) => void) {
    p.held = true;
    p.hp = p.maxHp = hp;
    p.part.invulnerable = p.part.data.decorative = false;
    p.part.hp = p.part.maxHp = hp;
    p.part.data.contentRole = 'part';
    p.part.data.applyDamage = (amount: number, _source: unknown, x: number, y: number) => hurt(amount, x, y);
  }

  release(p: Peak) {
    p.held = false;
    p.part.invulnerable = p.part.data.decorative = true;
    p.part.data.applyDamage = undefined;
  }

  onLine(x: number, y: number, x1: number, y1: number) {
    for (const p of this.list) {
      if (p.brokenAt !== Infinity || p.held) continue;
      if (segDist2(0, 0, (x - p.x) / p.rx, (y - p.y) / p.ry, (x1 - p.x) / p.rx, (y1 - p.y) / p.ry) < 1) return p;
    }
  }

  // 敌弹移位后执行，按这帧实际走过的线段检查，不会穿峰而过。
  block = (b: Bullet, dt: number) => {
    const p = this.onLine(b.x, b.y, b.x - b.vx * dt, b.y - b.vy * dt);
    if (!p) return;
    this.blocked++;
    this.w.fx.burst(b.x, b.y, 3, 90, [1.5, .85, .35], .25);
    return false;
  };

  wear(p: Peak, amount: number, x = p.x) {
    if (p.brokenAt !== Infinity) return false;
    const before = p.hp;
    p.hp = Math.max(0, p.hp - amount);
    if (p.held) p.part.hp = Math.max(1, p.hp);
    // 每掉三分之一就崩一层石皮，不看血条也知道还能撑多久。
    if (Math.ceil(before / p.maxHp * 3) !== Math.ceil(p.hp / p.maxHp * 3)) {
      this.w.fx.burst(p.x, p.y, 14, 190, [.62, .72, .66], .6);
      this.w.sfx('explode_s', { vol: .5, pan: (p.x - 450) / 570 });
    }
    if (p.hp > 0) return false;
    this.shatter(p, x);
    return true;
  }

  shatter(p: Peak, x = p.x) {
    if (p.brokenAt !== Infinity) return;
    const { w } = this;
    p.brokenAt = w.t;
    p.push = Math.sign(p.x - x) || 1;
    if (p.shot) { this.shots = this.shots.filter(k => k !== p); this.list.push(p); }
    if (p.held) this.release(p);
    w.remove(p.part);
    w.fx.burst(p.x, p.y, 40, 300, [.78, .84, .74], .9);
    w.fx.explosion(p.x, p.y + 24, 'l', 'ink');
    w.fx.impulse(0, 7);
  }

  crash(x: number, y: number, r: number) {
    const p = this.touch(x, y, r);
    if (p) this.shatter(p, x);
    return p;
  }

  touch(x: number, y: number, r: number) {
    for (const p of this.list) {
      if (p.brokenAt !== Infinity || p.held || p.y < 40) continue;
      if (((x - p.x) / (p.rx * .8 + r)) ** 2 + ((y - p.y) / (p.ry * .8 + r)) ** 2 < 1) return p;
    }
  }

  dispose() { for (const p of [...this.list, ...this.shots]) if (!p.part.dead) this.w.remove(p.part); }
}

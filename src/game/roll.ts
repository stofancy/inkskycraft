import { clamp, segDist2 } from '../core/math';
import { RS } from '../gl/ribbons';
import { PK } from '../gl/particles';
import type { World } from './world';

/** 翻滚使用未缩放时钟，充能逐次恢复；普通擦弹与翻滚回墨分开记账（dev 迁移）。 */
export class Roll {
  charges = 2;
  recharge = 0;
  left = 0;
  frameActive = false;
  gained = 0;
  totalInkGained = 0;
  private protectionUntil = 0;
  get protectionRemaining() { return Math.max(0, this.protectionUntil - this.w.real); }
  private traveled = 0;
  private dx = 0;
  private dy = 0;
  private seen = new Set<object>();
  private trails: { x: number; y: number; t: number; alpha: number }[] = [];
  private trailCount = 0;
  private trailClock = 0;
  private oldX = 0;
  private oldY = 0;
  constructor(readonly w: World) {}

  get maxCharges() { return this.w.progression?.has('I2') ? 3 : 2; }
  get active() { return this.left > 0; }
  get scaleX() { return this.active ? 1 - 0.85 * Math.sin((1 - this.left / 0.35) * Math.PI) : 1; }
  get flash() { return this.active ? 0.4 * Math.max(0, 1 - Math.abs(this.left - 0.175) / 0.05) : 0; }

  reset() {
    this.protectionUntil = 0;
    this.frameActive = false;
    this.charges = this.maxCharges;
    this.recharge = this.left = this.gained = this.totalInkGained = 0;
    this.trails = [];
    this.seen.clear();
  }

  cancel() {
    this.protectionUntil = 0;
    this.frameActive = false;
    this.left = 0;
    this.trails = [];
  }

  update(dt: number): void {
    if (this.charges < this.maxCharges) {
      this.recharge -= dt;
      while (this.recharge <= 1e-8 && this.charges < this.maxCharges) {
        this.charges++;
        this.recharge += 1.5;
      }
      if (this.charges === this.maxCharges) this.recharge = 0;
    }
    let tw = 0;
    for (let i = 0; i < this.trails.length; i++) {
      const t = this.trails[i];
      t.t += dt;
      if (t.t < 0.25) this.trails[tw++] = t;
    }
    this.trails.length = tw;
    this.frameActive = false;
    const p = this.w.player;
    this.oldX = p.x;
    this.oldY = p.y;
    if (!p.alive) { this.cancel(); return; }
    const inp = this.w.input;
    const wantRoll = inp.buffered ? inp.buffered('roll') : inp.pressed('roll');
    if (wantRoll && !this.active && p.entering <= 0 && !this.w.challengeState && this.charges > 0) {
      inp.consume?.('roll');
      this.protectionUntil = this.w.real + 0.5;
      p.invuln = Math.max(p.invuln, 0.5);
      this.w.audio.sfx('roll');
      this.charges--;
      if (!this.recharge) this.recharge = 1.5;
      this.left = 0.35;
      this.traveled = this.gained = this.trailClock = this.trailCount = 0;
      this.w.fx.emitHigh({ x: p.x, y: p.y, life: 0.1, size: 50, sizeEnd: 50, r: 1, g: 1, b: 1, a: 0.8, kind: PK.Ring });
      this.seen.clear();
      const x = inp.axisX, y = inp.axisY, m = Math.hypot(x, y);
      this.dx = m ? x / m : 0;
      this.dy = m ? y / m : 0;
    }
    if (!this.active) return;
    this.frameActive = true;
    const next = Math.max(0, this.left - dt);
    const travel = 120 * (1 - (next / 0.35) ** 3);
    const delta = travel - this.traveled;
    p.x = clamp(p.x + this.dx * delta, 26, 874);
    p.y = clamp(p.y + this.dy * delta, 50, 1164);
    this.traveled = travel;
    this.trailClock += dt;
    if (this.trailClock + 1e-8 >= 0.05 && this.trailCount < 4) {
      this.trailClock -= 0.05;
      this.trails.push({ x: p.x, y: p.y, t: 0, alpha: [0.7, 0.5, 0.35, 0.2][this.trailCount++] });
    }
    this.collect();
    this.left = next;
  }

  collect(): void {
    if (!this.frameActive) return;
    const p = this.w.player;
    for (const b of this.w.bullets.list) {
      if (b.dead || this.seen.has(b) || segDist2(b.x, b.y, this.oldX, this.oldY, p.x, p.y) > 28 ** 2) continue;
      this.seen.add(b);
      b.grazed = true;
      const amount = Math.max(0, Math.min(0.01, 0.1 - this.gained, 1 - p.ink));
      p.ink += amount;
      this.gained += amount;
      this.totalInkGained += amount;
      this.w.fx.emitHigh({ x: b.x, y: b.y, life: 0.16, size: 4, r: 2, g: 2, b: 2, kind: PK.Spark });
      if (this.seen.size === 1) this.w.audio.sfx('graze', { vol: 0.5 });
    }
  }

  draw(): void {
    const p = this.w.player, r = this.w.r;
    const info = r.atlas.get('player');
    const c = p.weapon === 'red' ? [1, 0.3, 0.08] : p.weapon === 'purple' ? [0.75, 0.3, 1] : [0.15, 1, 0.7];
    if (this.protectionRemaining > 0) {
      const a = 0.16 * Math.min(1, this.protectionRemaining / 0.1);
      for (const side of [-1, 1]) {
        r.player.push(info, p.x + side * 4, p.y + 3, 0, this.scaleX * 1.08, 1.05, 0, 0, 0.1, 0.15, 0.12, 0.1, a);
      }
    }
    for (const t of this.trails) {
      r.player.push(info, t.x, t.y, 0, 0.85, 1, 0, 0, 0.6, c[0], c[1], c[2], t.alpha * (1 - t.t / 0.25));
    }
    const age = 0.35 - this.left;
    const alpha = this.active ? 0.8 * Math.max(0, 1 - age / 0.2) : 0;
    if (alpha > 0) {
      for (const side of [-1, 1]) {
        r.ribbonTop.line(p.x + side * 45, p.y + 45, p.x + side * 45, p.y - 45, 1.5, RS.Glow, 1, 1, 1, alpha);
      }
    }
  }
}

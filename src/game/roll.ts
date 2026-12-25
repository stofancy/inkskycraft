import { segDist2, smoothstep } from '../core/math';
import { pickLanding } from './dodge';
import { drawFighter, freeze, type FighterPose } from '../art/zhuque';
import { PK } from '../gl/particles';
import { RS } from '../gl/ribbons';
import type { World } from './world';

const RIM = { red: [1, .22, .05], blue: [.1, .8, .62], purple: [.6, .2, 1] } as const;

/** 翻一圈多久。位移集中在前半段，后半段停稳把身子翻完。 */
const DURATION = .34;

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
  /** 翻滚途中又按了一次，翻完接着来。 */
  private again = false;
  /** 次数用完还按时，机尾的短横闪一下。 */
  private refused = 0;
  private dx = 0;
  private dy = 0;
  private seen = new Set<object>();
  private trails: { pose: FighterPose; t: number; alpha: number }[] = [];
  private trailCount = 0;
  private trailClock = 0;
  private oldX = 0;
  private oldY = 0;
  constructor(readonly w: World) {}

  readonly maxCharges = 2;
  get active() { return this.left > 0; }
  /** 翻滚进度 0..1，机体照它绕轴滚一整圈。 */
  get progress() { return this.active ? 1 - this.left / DURATION : 0; }
  /** 平飞还剩几成。闪避时战机自己飞向落点，快停稳了才交还方向键。 */
  get steer() { return this.active ? smoothstep(.88, 1, this.progress) : 1; }
  /** 滚的方向，向右为正。没有左右输入时沿用上一次的侧倾。 */
  turn = 1;
  /** 原地就安全，没有位移：收翼缩身旋一圈。 */
  get spot() { return !this.dx && !this.dy; }

  reset() {
    this.protectionUntil = 0;
    this.frameActive = false;
    this.charges = this.maxCharges;
    this.recharge = this.left = this.gained = this.totalInkGained = 0;
    this.refused = 0;
    this.again = false;
    this.trails = [];
    this.seen.clear();
  }

  cancel() {
    this.protectionUntil = 0;
    this.frameActive = false;
    this.left = this.refused = 0;
    this.again = false;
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
    this.refused = Math.max(0, this.refused - dt);
    if (this.active && inp.pressed('roll')) this.again = true;
    const wantRoll = !this.active && this.again || (inp.buffered ? inp.buffered('roll') : inp.pressed('roll'));
    if (!this.active) this.again = false;
    if (inp.pressed('roll') && !this.active && !this.charges) this.refused = .35;
    if (wantRoll && !this.active && p.entering <= 0 && !this.w.challengeState && this.charges > 0) {
      inp.consume?.('roll');
      this.protectionUntil = this.w.real + 0.5;
      p.invuln = Math.max(p.invuln, 0.5);
      this.w.audio.sfx('roll');
      this.charges--;
      if (!this.recharge) this.recharge = 1.5;
      this.left = DURATION;
      this.gained = this.trailClock = this.trailCount = 0;
      this.w.fx.emitHigh({ x: p.x, y: p.y, life: 0.1, size: 50, sizeEnd: 50, r: 1, g: 1, b: 1, a: 0.8, kind: PK.Ring });
      this.seen.clear();
      // 拖动飞行时手指可能刚停住，沿用最后拖动的方向。
      const { x, y } = inp.heading ?? { x: inp.axisX, y: inp.axisY }, m = Math.hypot(x, y);
      const to = pickLanding(this.w, m ? x / m : 0, m ? y / m : 0);
      this.dx = to.x - p.x;
      this.dy = to.y - p.y;
      this.turn = Math.sign(Math.abs(this.dx) > 8 ? this.dx : p.bank) || this.turn;
    }
    if (!this.active) return;
    this.frameActive = true;
    const next = Math.max(0, this.left - dt);
    const travel = 1 - (next / DURATION) ** 3, before = 1 - (this.left / DURATION) ** 3;
    p.x += this.dx * (travel - before);
    p.y += this.dy * (travel - before);
    this.trailClock += dt;
    if (this.trailClock + 1e-8 >= 0.05 && this.trailCount < 4) {
      this.trailClock -= 0.05;
      this.trails.push({ pose: freeze(p.rig.pose), t: 0, alpha: [0.75, 0.6, 0.45, 0.3][this.trailCount++] });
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
    if (!p.alive) return;
    const pose = p.rig.update(this.w.real);
    // 残影定格在滚过的姿势上，焦墨剪影带一圈武器色。
    const rim = p.weapon === 'red' ? RIM.red : p.weapon === 'purple' ? RIM.purple : RIM.blue;
    r.carry.still();
    for (const t of this.trails) {
      const u = t.t / 0.25;
      drawFighter(r, t.pose, { color: p.weapon, ink: 1, tint: rim, torn: u * .42, alpha: t.alpha * (this.spot ? .55 : 1) * (1 - u * u) });
    }
    r.carry.own();
    // 用掉的次数在机尾画成短横，一边恢复一边补满，全满就收起。
    const max = this.maxCharges;
    const no = this.refused / .35;
    if (this.charges < max) for (let i = 0; i < max; i++) {
      const x = p.x + (i - (max - 1) / 2) * 26 - 10, y = p.y + 70;
      const k = i < this.charges ? 1 : i === this.charges ? 1 - this.recharge / 1.5 : 0;
      r.ribbonTop.line(x - 2, y, x + 22, y, 5 + 5 * no, RS.Calligraphy, .04 + 1.5 * no, .04, .05, .85);
      if (k > 0) r.ribbonTop.line(x, y, x + 20 * k, y, 3.2, RS.Beam, rim[0] + .3, rim[1] + .3, rim[2] + .3, k === 1 ? 1 : .55);
    }
    // 还在无敌时机身两侧各留一层淡墨，翻完也看得出保护没断。
    if (this.protectionRemaining > 0 && !this.active) {
      const a = 0.3 * Math.min(1, this.protectionRemaining / 0.1);
      for (const side of [-1, 1]) drawFighter(r, pose, { color: p.weapon, x: pose.x + side * 6, y: pose.y + 4, ink: 1, tint: rim, alpha: a });
    }
  }
}

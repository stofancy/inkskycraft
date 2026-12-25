// 龙珠。平时是肚里的一团火，往嘴边走；打爆它就掉出来，两边都来抢。
import { clamp, segDist2 } from '../core/math';
import type { PaperBattle } from './paper-battle';

type State = 'home' | 'belly' | 'loose' | 'mine' | 'back' | 'given';
const SECS = [0, 10, 8.6, 7.4, 6.4], HP = [0, 52, 58, 64, 70];
/** 伸手就能接住的距离，和珠子会自己靠过来的距离。 */
const CATCH = 62, NEAR = 145;

export class PaperPearl {
  state: State = 'home';
  at = 0;
  x = 0; y = 0;
  vx = 0; vy = 0;
  hp = 1; maxHp = 1;
  /** 火走到第几节龙身，0 是颈口。 */
  s = 0;
  private tailward = 8.7;
  hitAt = -9;
  /** 一笔吹出去的落点。画到哪，珠子就飞到哪。 */
  gust?: { x: number; y: number; at: number };
  /** 云梭抛出的绳子搭上珠子。 */
  roped = false;
  private seen: readonly number[] = [];
  private from = { x: 0, y: 0 };

  constructor(private readonly o: PaperBattle) {}

  get age() { return this.o.w.t - this.at; }
  get progress() { return this.state === 'belly' ? clamp(this.age / this.secs, 0, 1) : 0; }
  private get secs() { return SECS[this.o.phase] * this.o.w.difficulty.warn; }
  private enter(s: State) { this.state = s; this.at = this.o.w.t; }

  /** 火团此刻在龙身上的位置。 */
  spot(s = this.s) {
    const p = this.o.spine.p, i = Math.min(p.length - 2, Math.floor(s)), k = s - i;
    return { x: p[i].x + (p[i + 1].x - p[i].x) * k, y: p[i].y + (p[i + 1].y - p[i].y) * k };
  }

  kindle() {
    if (this.state !== 'home') return;
    this.enter('belly');
    // 从看得见的最后一节点着，不在屏幕外面偷偷走。
    this.tailward = 8.7;
    while (this.tailward>4.5) { const q = this.spot(this.tailward); if (q.y>225 && q.y<900 && q.x>50 && q.x<850 && Math.hypot(q.x-this.o.head.x,q.y-this.o.head.y)>125) break; this.tailward -= .3; }
    this.s = this.tailward;
    this.hp = this.maxHp = HP[this.o.phase];
  }

  /** 打在发亮的那一段，或者正对着它打穿前面叠着的龙身，都算数。 */
  press(i: number, amount: number, x: number) {
    if (this.state !== 'belly' || Math.abs(i + .5 - this.s) > 1.6 && Math.abs(x - this.x) > 62) return;
    this.hp -= amount;
    this.hitAt = this.o.w.t;
    if (this.hp <= 0) this.spill(true);
  }

  /** 掉出来。打爆的会撕开龙身，断了山摔下来的是呛出来的。 */
  spill(torn: boolean) {
    const { o } = this, { w } = o, at = torn ? this.spot() : o.head.anchor('mouth');
    this.enter('loose');
    this.x = clamp(at.x, 90, 810); this.y = Math.max(270, at.y);
    this.vx = clamp((450 - this.x) * .5, -120, 120); this.vy = -60;
    this.gust = undefined;
    this.roped = false;
    this.seen = w.brush.released;
    w.player.ink = Math.max(w.player.ink, .42);
    o.head.data.paperPen = (left: boolean) => [clamp(this.x + (left ? 60 : -60), 12, 888), this.y];
    o.spilled(torn ? clamp(Math.floor(this.s), 0, 9) : -1);
  }

  recall() {
    if (this.state === 'belly') this.enter('home');
    else if (this.state === 'loose' || this.state === 'mine') this.goBack();
    this.o.head.data.paperPen = undefined;
  }

  private goBack() { this.from = { x: this.x, y: this.y }; this.enter('back'); }

  give() {
    const m = this.o.head.anchor('mouth');
    this.from = { x: this.x = m.x, y: this.y = m.y };
    this.enter('given');
    this.o.w.sfx('boss:paper_gift');
  }

  tick() {
    const { o, state } = this, { w } = o, dt = w.dt, p = w.player;
    if (state === 'belly') {
      this.s = this.tailward * (1 - this.progress);
      Object.assign(this, this.spot());
      if (this.progress >= 1) { this.enter('home'); o.roar(); }
    } else if (state === 'loose') this.drift(dt);
    else if (state === 'mine') {
      // 在机头前方转着，把火全倒给大招。
      const a = this.age * 7, r = 74 - 26 * clamp(this.age, 0, 1);
      this.x += (p.x + Math.cos(a) * r - this.x) * (1 - Math.exp(-dt * 14));
      this.y += (p.y - 46 + Math.sin(a) * r * .6 - this.y) * (1 - Math.exp(-dt * 14));
      if (!w.mantra.cast && this.age > .9) this.goBack();
    } else if (state === 'back') {
      // 掌门的红绳把它拽回龙肚子里。
      const k = clamp(this.age / .95, 0, 1), q = k * k * (3 - 2 * k), t = o.head;
      this.x = this.from.x + (t.x - this.from.x) * q + Math.sin(q * Math.PI) * 90 * Math.sign(450 - t.x || 1);
      this.y = this.from.y + (t.y - this.from.y) * q;
      if (k >= 1) { this.enter('home'); o.reclaimed(); }
    } else if (state === 'given') {
      const q = clamp(this.age / 1.5, 0, 1), k = q * q * (3 - 2 * q), a = this.age * 3;
      this.x = this.from.x + (p.x + 52 * Math.cos(a) - this.from.x) * k;
      this.y = this.from.y + (p.y - 34 + 30 * Math.sin(a) - this.from.y) * k - 90 * Math.sin(q * Math.PI);
    }
  }

  private drift(dt: number) {
    const { o } = this, { w } = o, p = w.player, ship = o.harbor.ship;
    // 慢慢往下飘，沉到江面就浮着。
    this.vy += (74 - this.vy) * (1 - Math.exp(-dt * 1.5));
    this.vx *= Math.exp(-dt * .9);
    const stroke = w.brush.released;
    if (stroke !== this.seen) {
      this.seen = stroke;
      let near = Infinity;
      for (let i = 2; i < stroke.length; i += 2)
        near = Math.min(near, segDist2(this.x, this.y, stroke[i - 2], stroke[i - 1], stroke[i], stroke[i + 1]));
      if (near < 105 ** 2) {
        w.brush.landed();
        this.gust = { x: clamp(stroke.at(-2)!, 60, 840), y: clamp(stroke.at(-1)!, 130, 1090), at: w.t };
        w.sfx('boss:paper_wind', { vol: .8, pan: (this.x - 450) / 620 });
        w.journal.event('吹珠');
      }
    }
    const g = this.gust;
    if (g) {
      const k = 1 - Math.exp(-dt * 7.5);
      this.x += (g.x - this.x) * k; this.y += (g.y - this.y) * k;
      this.vx = this.vy = 0;
      if (w.t - g.at > .55) this.gust = undefined;
    }
    const dx = p.x - this.x, dy = p.y - this.y, d = Math.hypot(dx, dy) || 1;
    if (p.alive && d < NEAR) { this.x += dx / d * 430 * dt; this.y += dy / d * 430 * dt; }
    // 云梭没被抓走，船上的人会抛绳帮着往回拉。
    this.roped = !o.harbor.captive && this.age > 1.1 && Math.hypot(ship.x - this.x, ship.y - this.y) > 40;
    if (this.roped) {
      const l = Math.hypot(ship.x - this.x, ship.y - this.y) || 1;
      this.x += (ship.x - this.x) / l * 62 * dt; this.y += (ship.y - this.y) / l * 62 * dt;
    }
    this.x += this.vx * dt; this.y += this.vy * dt;
    if (this.x < 70 || this.x > 830) { this.x = clamp(this.x, 70, 830); this.vx *= -.6; }
    if (this.y > 1080) { this.y = 1080; this.vy = -40; }
    const h = o.head, m = h.anchor('mouth');
    if (p.alive && Math.hypot(p.x - this.x, p.y - this.y) < CATCH) {
      this.enter('mine');
      h.data.paperPen = undefined;
      o.seized();
    } else if (o.drive?.kind === 'chase' && Math.min(Math.hypot(m.x - this.x, m.y - this.y), Math.hypot(h.x - this.x, h.y - this.y)) < 58) {
      this.enter('home');
      h.data.paperPen = undefined;
      o.swallowed();
    }
  }
}

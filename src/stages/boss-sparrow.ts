// 铜雀。它从关门上剥下来，把铜羽插进地里，每片羽都是一面亮铜镜，光照上去就弹开。
// 光照到铜镜上时，划一下镜子，光就弹回去烧它自己：先烧断同侧翅膀上的大铜锁，锁断了烫胸口。
import { score, shout } from './shouts';
import type { Renderer } from '../gl/renderer';
import type { ArenaLamp } from '../gl/arena';
import type { Enemy, EnemyDef } from '../game/enemy';
import type { World } from '../game/world';
import type { Co } from '../game/api';
import { PK } from '../gl/particles';
import { PLUME, WING } from '../art/bosses/sparrow';
import { Glide, PI, clamp01, mix, shareHealth, slam, smooth, sweep, touchStroke, turn, type BossActor } from './boss-kit';
import { Gate, awaken, openGate, pinned } from './boss-sparrow-gate';
import { Glaze, Plume, aimMirror, drawMirror, fold, rayDistance, rayLamps, trace, type Mirror, type Pt, type Ray, type Target } from './boss-sparrow-light';
import { SCALE, SparrowRig, wingPoint, type WingShape } from './boss-sparrow-rig';
import { Yard } from './boss-sparrow-yard';
import { BossScore } from './boss-score';

const NAMES = ['守关', '开屏', '折翼', '熔炉'];
const HP = [2000, 2900, 3000, 3700], TIME = [60, 75, 75, 85], PACE = [.25, .36, .48, .58];
const ARENA = 'art/bosses/ch1/tongque/arena.webp';
const clamp = (v: number, a: number, b: number) => Math.max(a, Math.min(b, v));

/** 折下来的翅膀，砸在地上就是一面大镜子，烧不化。 */
class Slab implements Mirror {
  on = false;
  /** 折的是哪一侧，0 左 1 右。 */
  i = 0;
  x = 0; y = 790; th = 0; want = 0; turning = 0;
  readonly r = 62; readonly half = 118;
  readonly glaze = new Glaze();
  flat = false; spent = false; loose = false;
  at = 0;
  fall = 1;
  shine = 0;
  shake = 0;
  hide = 0;
}

/** 一束光。power 到 1 才烧人。 */
interface Beam {
  power: number; want: number; a: number; id: number;
  /** 这一束对准的镜子。 */
  first?: Mirror;
  /** 镜子没被玩家动过时，光会弹向这里。开火以后镜面定住不再跟人。 */
  aim: Pt; held?: number;
  /** 正照在自己身上哪一处。刚换地方的那一下它会疼得一缩。 */
  touch?: string;
  /** 照在胸口和铜锁上的时间，need 是要照多久。 */
  chest: number; lock: number[]; need: number;
  ray?: Ray;
}
interface Scrap { x: number; y: number; vx: number; vy: number; a: number; va: number; at: number; frame: number }

export class SparrowBattle implements BossActor {
  ready = false;
  readonly rig = new SparrowRig();
  readonly gate = new Gate();
  readonly pearl = { show: 0, x: 450, y: 900, heat: .2, size: 1 };
  readonly plumes: Plume[] = [];
  readonly slab = new Slab();
  readonly yard = new Yard();
  floor = 0;
  calm = 0;
  gift?: { x: number; y: number; a: number };
  pen_?: (left: boolean) => [number, number];
  phase = 1;

  private readonly ghost = new SparrowRig();
  private readonly parts: Enemy[];
  private readonly glide = new Glide(9);
  private tx = 450; private ty = 385;
  /** 破绽剩多少秒。 */
  private open = 0;
  /** 被自己的光烫到，或绊在断翼上，正在打的招就此中断。 */
  private struck = 0;
  private scalded = false;
  private side = 1;
  private readonly beam: Beam = { power: 0, want: 0, a: PI / 2, id: 0, aim: { x: 450, y: 1000 }, chest: 0, lock: [0, 0], need: .45 };
  /** 正在用身体撞的时候，上一帧的喙、心和两翼。 */
  private trail?: Pt[][];
  private readonly lamp: ArenaLamp[] = [];
  private readonly threads: number[] = [];
  /** 正在看的这一笔、看到第几个点、已经拨过哪些镜子。 */
  private line: readonly number[]; private past?: readonly number[]; private read = 0; private drawn = 0;
  private readonly swept = new Set<Mirror>();
  /** 它有没有当着玩家的面被自己的光烫过一回。 */
  private taught = false;
  private readonly scraps: Scrap[] = [];
  private heat = 0;
  private gatherAt = -1;
  private clanged = -Infinity;

  readonly score: BossScore;

  constructor(readonly w: World, readonly e: Enemy) {
    this.score = new BossScore(w, 'boss', 'tongque');
    void w.r?.pictures?.load(ARENA);
    this.line = this.past = w.brush.released;
    this.parts = [e, ...[0, 1].map(i => {
      const p = w.attach(e, { sprite: 'boss-sparrow-wing', hp: 1, score: 0, noCollide: true }, [0, 0], { followRot: false });
      p.mirror = !i;
      p.data.contentRole = 'part';
      return p;
    })];
    for (const p of this.parts) { p.data.staged = true; p.invulnerable = true; }
    shareHealth(w, e, this.parts, p => {
      if (!this.ready) return 0;
      return this.open > 0 ? 2 : p === e ? 1 : .6;
    });
    e.data.actor = this;
    pinned(this.ghost, 0);
  }
  private get wings() { return this.rig.wings; }
  private pan(x: number) { return clamp((x - 450) / 620, -.8, .8); }

  // ---------- 每帧 ----------

  private *life(): Co { for (;;) { this.tick(this.w.dt); yield; } }
  /** 院子从进场起就在动，不等开打。 */
  private *weather(): Co { for (;;) { this.stir(); yield; } }
  private stir() { const { rig } = this; this.yard.step(this.w, rig.x, rig.y, rig.beat, rig.alive * rig.lift * rig.beatSize); }

  private tick(dt: number) {
    const { w, rig } = this;
    if (!(dt > 0)) return;
    this.open = Math.max(0, this.open - dt);
    this.stroke();
    this.settleMirrors(dt);
    this.shine(dt);
    this.stepPlumes(dt);
    this.stepSlab(dt);
    this.stepScraps(dt);
    const t = w.t, idle = this.trail ? 0 : 1;
    this.glide.to(this.tx + idle * 13 * Math.sin(t * .9), this.ty + idle * 9 * Math.sin(t * 1.7), dt);
    rig.x = this.glide.x; rig.y = this.glide.y;
    rig.roll.want = clamp(this.glide.vx * .0011, -.5, .5);
    rig.eyes = 1 + .15 * Math.sin(t * 6);
    rig.flash *= Math.exp(-dt * 7);
    rig.pearlHeat += ((this.open > 0 ? 1 : .18 + this.beam.power * .5) - rig.pearlHeat) * Math.min(1, dt * 6);
    rig.heat += (this.heat - rig.heat) * Math.min(1, dt * 1.6);
    rig.tint = [1 + rig.heat * .3, 1 - rig.heat * .2, 1 - rig.heat * .35];
    rig.update(dt);
    this.sync();
    if (this.trail) this.strike();
  }

  /** 把可打的部位摆到画面上那只铜雀身上。 */
  private sync() {
    const { rig, e } = this;
    e.x = rig.x; e.y = rig.y; e.angle = rig.angle.x; e.scaleX = e.scaleY = SCALE * rig.loom;
    e.data.shotArmor = this.open > 0 ? 1.01 : 1;
    for (const i of [0, 1]) {
      const p = this.parts[i + 1], s = rig.shape(i), root = rig.wingAt(i, 0, 0), side = i ? 1 : -1;
      // 伤害挂在本体上，位置由骨架直接给。
      p.parent = null;
      p.x = root.x; p.y = root.y; p.angle = rig.angle.x - side * s.sweep;
      p.scaleX = SCALE * rig.loom * Math.max(.3, Math.cos(s.flap)); p.scaleY = SCALE * rig.loom;
      p.invulnerable = !this.ready || !rig.wings[i].on || e.invulnerable;
    }
  }

  // ---------- 落笔 ----------

  /** 笔还没抬起来就开始认：划过哪面镜子，哪面当场转平。 */
  private stroke() {
    const { w } = this, live = w.brush.active, pts = live ? w.brush.pts : w.brush.released;
    // 中途取消的一笔不算，也别把上一笔再认一遍。
    if (!live) { if (pts === this.past && pts !== this.line) return; this.past = pts; }
    if (pts !== this.line) { this.line = pts; this.read = 0; this.drawn = 0; this.swept.clear(); }
    if (pts.length < 4 || this.read >= pts.length) return;
    const fresh = pts.slice(Math.max(0, this.read - 2));
    this.read = pts.length;
    for (let k = 2; k < fresh.length; k += 2) this.drawn += Math.hypot(fresh[k] - fresh[k - 2], fresh[k + 1] - fresh[k - 1]);
    // 只点一下不算划。
    if (this.drawn < 34) { this.read = Math.min(this.read, 2); this.drawn = 0; return; }
    // 正在飞回去的羽，一笔抽回它身上。
    for (const m of this.plumes) if (!m.swatted && (m.state === 'fly' || m.state === 'pull' && w.t - m.at > .3) && touchStroke(fresh, m.x, m.y, 80)) {
      this.sign();
      m.swatted = true; m.state = 'fly'; m.at = w.t; m.from = { x: m.x, y: m.y }; m.shine = 1;
      w.journal.event('打回飞羽');
      w.sfx('boss:bronze', { pan: this.pan(m.x) });
      w.fx.burst(m.x, m.y, 18, 380, [1.7, 1.5, .6], .45);
    }
    for (const m of this.mirrors()) {
      if (this.swept.has(m)) continue;
      const q = touchStroke(fresh, m.x, m.y + 8, m === this.slab ? 112 : 84);
      if (!q) continue;
      this.sign();
      this.swept.add(m);
      if (!m.flat) w.journal.event('划平镜子');
      m.flat = true; m.spent = m.loose = false;
      // 不管往哪边划都转平，只是起手那一下顺着笔走，转过头再晃回来。
      m.turning += (q.dx * (q.y < m.y ? 1 : -1) + q.dy * (q.x > m.x ? 1 : -1)) * 3;
      m.shine = 1; m.shake = .8;
      w.sfx('boss:bronze', { vol: .8, pan: this.pan(m.x) }); w.sfx('boss:hinge', { vol: .45, pan: this.pan(m.x) });
      w.fx.burst(m.x, m.y, 14, 300, [1.7, 1.3, .5], .4);
      w.fx.push(m.x, m.y, q.dx * 500, q.dy * 500, 70);
    }
  }
  private sign() { if (!this.swept.size) this.w.sign(this.line); }

  pen(left: boolean): [number, number] | undefined {
    if (this.pen_) return this.pen_(left);
    if (!this.ready) return;
    const { x, y } = this.w.player, { beam } = this, near = (a: Pt, b: Pt) => Math.hypot(a.x - x, a.y - y) - Math.hypot(b.x - x, b.y - y);
    let m: Pt | undefined = this.plumes.filter(n => !n.swatted && (n.state === 'fly' || n.state === 'pull')).sort(near)[0];
    // 光正照着哪一面，就从哪一面起笔。熔炉的光是扫过来的，挑它下一面要扫到的。
    if (!m && beam.want > 0) {
      const lit = beam.first ?? beam.ray?.struck.find(n => !(n as Plume).flat);
      if (lit && this.valid(lit)) m = lit;
    }
    m ??= this.mirrors().filter(n => !n.flat).sort(near)[0];
    return m && [clamp(m.x + (left ? 96 : -96), 12, 888), m.y + 8];
  }

  // ---------- 镜子和光 ----------

  private mirrors(): (Plume | Slab)[] {
    const out: (Plume | Slab)[] = this.plumes.filter(m => m.planted);
    if (this.slab.on && this.slab.fall >= 1 && !this.slab.hide) out.push(this.slab);
    return out;
  }
  private valid(m: Mirror) { return this.mirrors().includes(m as Plume); }

  /** 光从 m 弹回去该打哪儿：同侧的铜锁还挂着就打锁，否则打胸口。 */
  private answer(m: Mirror): Pt {
    const i = m.x < 450 ? 0 : 1, k = this.wings[i];
    return k.on && k.locked ? this.rig.lockAt(i) : this.rig.at(0, 0);
  }

  private settleMirrors(dt: number) {
    const { w, rig, beam } = this, src = rig.mouthAt();
    // 执笔时世界放慢，镜子照常速转，笔到哪儿镜子就跟到哪儿。
    const quick = dt * (w.brush.active ? clamp(1 / w.timeScale, 1, 4) : 1);
    for (const m of this.mirrors()) {
      const mine = m === beam.first && beam.want > 0;
      // 放平的镜子对准它自己，它挪到哪儿光都弹得回去。
      m.want = m.flat || m.loose ? aimMirror(src, m, this.answer(m))
        : mine ? beam.held ?? this.toward(aimMirror(src, m, beam.aim)) : this.slant(m);
      const force = m.loose ? 100 : 240, drag = m.loose ? 15 : 28;
      for (let left = quick; left > 0; left -= 1 / 60) {
        const h = Math.min(left, 1 / 60);
        m.turning += (fold(m.want - m.th) * force - m.turning * drag) * h;
        m.th = fold(m.th + m.turning * h);
      }
      m.shine *= Math.exp(-dt * 3); m.shake *= Math.exp(-dt * 6);
    }
    for (const m of [...this.plumes, this.slab]) m.glaze.step(dt);
  }
  /** 没人动它时歪着的角度。平时朝场子里，熔炉那一段朝外，扫过来的光斜着弹走，不会自己弹回铜雀身上。 */
  private slant(m: Mirror) {
    if (this.phase < 4) return m.x < 450 ? .85 : -.85;
    return Math.abs(m.x - 450) < 60 ? .5 : m.x < 450 ? -.85 : .85;
  }
  private toward(a: number) { return (a < 0 ? -1 : 1) * clamp(Math.abs(a), .5, 1.56); }

  private shine(dt: number) {
    const { w, rig, beam, e } = this, p = w.player;
    beam.power += clamp(beam.want - beam.power, -dt * 5, dt * (beam.want > .7 ? 6 : beam.want > .4 ? 3 : 1.2));
    for (const i of [0, 1]) rig.lockHeat[i] += (clamp01(beam.lock[i] / (beam.need + .15)) - rig.lockHeat[i]) * Math.min(1, dt * (beam.touch === 'lock' + i ? 14 : .8));
    if (beam.power <= .01) { beam.ray = beam.touch = undefined; rig.gem += (.15 - rig.gem) * Math.min(1, dt * 4); rig.mirrors *= Math.exp(-dt * 3); return; }
    const src = rig.mouthAt(), full = beam.power > .9;
    rig.gem = beam.power * 1.6; rig.mirrors = Math.max(rig.mirrors, beam.power);
    if (beam.first) {
      if (this.valid(beam.first)) beam.a = Math.atan2(beam.first.y - src.y, beam.first.x - src.x);
      else beam.a += clamp(turn(beam.a, w.aim(src.x, src.y)), -.1 * dt, .1 * dt);
    }
    const targets: Target[] = [];
    for (const i of [0, 1]) if (this.wings[i].on && this.wings[i].locked) targets.push({ id: 'lock' + i, ...rig.lockAt(i), r: 38 });
    targets.push({ id: 'chest', ...rig.at(0, 0), r: 56 });
    const ray = beam.ray = trace(src.x, src.y, beam.a, this.mirrors(), targets), { pts, end } = ray;
    // 光斑落在每面镜子的哪里，烧红就从哪里开始。
    for (const [n, m] of (ray.struck as (Plume | Slab)[]).entries()) {
      m.glaze.want = full ? 2 : 1; m.glaze.x = pts[n * 2 + 2] - m.x; m.glaze.y = pts[n * 2 + 3] - m.y;
    }
    if (end?.id === 'chest') rig.pearlHeat = Math.min(1.4, rig.pearlHeat + dt * (full ? 9 : 1.5));
    const n = pts.length, ex = pts[n - 2], ey = pts[n - 1];
    if (end && end.id !== beam.touch) this.wince(end.id, ex, ey, full);
    beam.touch = end?.id;
    if (end) this.sizzle(ex, ey, full ? 1 : .35);
    if (!full) return;
    for (const m of ray.struck as (Plume | Slab)[]) {
      if (m.flat) m.spent = true;
      if (m instanceof Plume) this.scorch(m, dt);
      else m.glaze.burn = Math.min(.5, m.glaze.burn + dt * .25);
      w.fx.burst(m.x + m.glaze.x, m.y + m.glaze.y, 2, 300, [2.2, 1.4, .5], .32);
    }
    // 镜子正被玩家拨开的那一下，扫过去的光不伤玩家自己。
    const own = (ray.struck as (Plume | Slab)[]).some(m => m.flat && Math.abs(m.turning) > 1.2);
    if (!own && p.alive && rayDistance(pts, p.x, p.y) < 13 + p.hitR) w.sweepHit(e, p.x, p.y, 13);
    // 光落在哪儿，哪儿就迸火星。
    w.fx.burst(ex, ey, end ? 3 : 2, end ? 440 : 280, [1.9, .8, .2], .42);
    if (!end) return;
    if (end.id === 'chest') {
      // 胸口烫得直抖，两翅乱扑。
      rig.pitch.v -= dt * 14; rig.head.v += (w.rng.next() - .5) * 3;
      for (const k of this.wings) k.flap.v += (w.rng.next() - .3) * 3.4;
      if ((beam.chest += dt) >= beam.need) { beam.chest = 0; this.backfire(ex, ey); }
    } else {
      const i = Number(end.id[4]), side = i ? 1 : -1;
      rig.swing[i].v += (w.rng.next() - .5) * 2.6;
      this.wings[i].flap.v += (w.rng.next() - .35) * 4.5; rig.angle.v += side * dt * 5; rig.head.v += (side * .3 + (w.rng.next() - .5)) * 1.6;
      if (w.frameNo % 8 === 0) w.sfx('hit_weak', { vol: .3, pan: this.pan(ex) });
      if ((beam.lock[i] += dt) >= beam.need + .15) this.unlock(i);
    }
  }

  /** 自己的光刚燎到身上：一缩、一声叫。 */
  private wince(id: string, x: number, y: number, full: boolean) {
    const { w, rig } = this, side = x < rig.x ? -1 : 1, k = full ? 1 : .5;
    rig.flash = Math.max(rig.flash, .05 * k); rig.angle.v -= side * 2.2 * k; rig.pitch.v -= 4 * k; rig.head.v -= side * 7 * k;
    if (id !== 'chest') this.wings[side < 0 ? 0 : 1].flap.v += 9 * k;
    w.sfx('boss:fire_burst', { vol: .35 * k, pan: this.pan(x) });
    if (!full) return;
    w.sfx('boss:cry_sparrow', { take: 1, vol: .4, pan: this.pan(x) });
    w.moves.hitstop(.05); w.fx.shake(.18);
    w.fx.burst(x, y, 22, 420, [2.4, 1, .25], .5);
  }

  /** 烧着的地方往下滴铜汁，冒青烟。 */
  private sizzle(x: number, y: number, k: number) {
    const { w } = this, r = w.rng;
    if (r.next() < .75 * k) w.fx.emitHigh({ kind: PK.Ember, x: x + (r.next() - .5) * 26, y: y + 8, vx: (r.next() - .5) * 90, vy: 20 + 60 * r.next(), life: .75, grav: 620, size: 3.2 + 3 * r.next(), sizeEnd: 1, r: 2.8, g: 1.1, b: .2, r1: 1.3, g1: .16, b1: .02 });
    if (r.next() < .8 * k) w.fx.emitHigh({ kind: PK.Spark, x, y, vx: (r.next() - .5) * 620, vy: -120 - 420 * r.next(), life: .5, drag: 1.4, grav: 900, size: 2.6, r: 3, g: 1.9, b: .6, r1: 1.6, g1: .3, b1: .04 });
    if (w.frameNo % 7 === 0) w.fx.ink(x, y - 22, 20, .22 * k, [.3, .28, .27]);
  }

  /** 一面镜子照一遍就烧红一圈，再照就熔穿。 */
  private scorch(m: Plume, dt: number) {
    const { beam, w } = this;
    if (m.seen !== beam.id) { m.seen = beam.id; m.cap += .6; }
    m.hot = Math.min(m.cap, m.hot + dt * (this.phase === 4 ? 1.5 : .72));
    m.glaze.burn = m.hot;
    if (m.hot < 1) return;
    m.state = 'melt'; m.at = w.t;
    w.sfx('boss:fire_burst', { vol: .45, pan: this.pan(m.x) });
    w.fx.burst(m.x, m.y, 40, 340, [2.4, .8, .1], .9);
    for (let i = 0; i < 16; i++) this.sizzle(m.x + (w.rng.next() - .5) * 90, m.y + (w.rng.next() - .3) * 90, 1);
    w.fx.ink(m.x, m.y + 130, 60, .6);
  }

  private hurt(k: number, label: string) {
    const h = this.e, amount = h.maxHp * k;
    this.w.journal.event(label);
    this.w.journal.hit('counter', amount);
    h.hp = Math.max(0, h.hp - amount);
  }

  /** 光弹回胸口，它被烫得往后仰。 */
  private backfire(x: number, y: number) {
    this.hurt(.11, '反光入心');
    this.stagger(2.8, x, y, 1);
    this.scalded = true;
    this.rig.pitch.v -= 4;
    for (let i = 0; i < 5; i++) this.w.fx.ink(x + (i - 2) * 26, y - 30, 40, .4, [.3, .28, .26]);
  }

  private stagger(sec: number, x: number, y: number, power: number) {
    const { w, rig, beam } = this;
    beam.want = 0; this.struck = sec; this.open = Math.max(this.open, sec); this.trail = undefined; this.scalded = false;
    rig.flash = .12; rig.head.v += (w.rng.next() < .5 ? -1 : 1) * 9; rig.angle.v += (x < rig.x ? 1 : -1) * 3; rig.pitch.v -= 6;
    slam(w, x, y, power, { dirY: -1, sound: 'boss:metal_slam', color: [2.2, 1.4, .4] });
    w.sfx('boss:cry_sparrow', { take: 1, vol: .5, pan: this.pan(x) });
  }

  /** 铜锁烧断。先断的那只翅膀整个掉下来，后断的那只垂着，炮都哑了。 */
  private unlock(i: number) {
    const q = this.rig.lockAt(i), w = this.w;
    this.hurt(.08, '烧断铜锁');
    this.wings[i].locked = false;
    this.shedLock(i);
    w.fx.burst(q.x, q.y, 40, 460, [2.6, .7, .15], .9);
    this.stagger(2.3, q.x, q.y, .9);
    if (!this.slab.on) this.drop(i);
    else { this.wings[i].flap.want = -.2; this.wings[i].open.want = .2; this.wings[i].sweep.want = -.7; }
  }

  /** 锁梁崩开，锁身翻着往下掉。 */
  shedLock(i: number) {
    const q = this.rig.lockAt(i), s = i ? 1 : -1, at = this.w.t;
    this.scraps.push({ ...q, vx: s * 90, vy: -190, a: 0, va: s * 5, at, frame: 1 }, { x: q.x, y: q.y - 20, vx: -s * 170, vy: -360, a: 0, va: -s * 11, at, frame: 2 });
  }
  private stepScraps(dt: number) {
    for (const s of this.scraps) { s.vy += 900 * dt; s.x += s.vx * dt; s.y += s.vy * dt; s.a += s.va * dt; }
    for (let i = this.scraps.length; i--;) if (this.scraps[i].y > 1330) this.scraps.splice(i, 1);
  }

  private drop(i: number, rest = false) {
    const s = this.slab, w = this.w;
    s.on = true; s.i = i; s.at = w.t; s.fall = rest ? 1 : 0; s.x = i ? 650 : 250; s.y = 790; s.th = i ? -.85 : .85; s.flat = s.spent = false; Object.assign(s.glaze, { burn: 0, heat: 0 });
    this.wings[i].on = this.wings[i].locked = false;
    if (!rest) { w.sfx('boss:hinge', { pan: this.pan(s.x) }); w.moves.hitstop(.1); }
  }

  private stepSlab(dt: number) {
    const s = this.slab, { w } = this, p = w.player;
    if (!s.on || s.fall >= 1) return;
    s.fall = Math.min(1, s.fall + dt / .8);
    if (s.fall < 1) return;
    s.shake = 1;
    slam(w, s.x, s.y + 40, .95, { sound: 'boss:metal_slam', color: [1.7, 1.3, .5] });
    w.sfx('boss:bronze', { pan: this.pan(s.x) });
    this.yard.crack(w, s.x, s.y + 50, 1.5, 16);
    // 压在底下的羽直接被砸进地里。
    for (const m of this.plumes) if (m.planted && Math.hypot(m.x - s.x, m.y - s.y) < 130) { m.state = 'melt'; m.at = w.t; }
    if (p.alive && Math.hypot(p.x - s.x, p.y - s.y - 30) < 74) w.sweepHit(this.e, p.x, p.y, 74);
  }

  // ---------- 铜羽 ----------

  /** 从翅膀上甩一片羽，扎到 goal。 */
  private cast(goal: Pt, delay = 0) {
    const side = goal.x < 450 ? -1 : 1, i = this.wings[side < 0 ? 0 : 1].on ? (side < 0 ? 0 : 1) : side < 0 ? 1 : 0;
    const m = new Plume(this.rig.wingAt(i, 160, 40), goal, side, this.w.t + delay);
    m.th = m.want = -side * .85; m.wing = i;
    this.plumes.push(m);
  }

  private stepPlumes(dt: number) {
    const { w, rig } = this, p = w.player;
    for (const m of this.plumes) {
      const age = w.t - m.at;
      if (m.state === 'cast') {
        if (age < 0) continue;
        const k = clamp01(age / .85), q = k ** 1.7;
        if (m.progress === 0) { w.sfx('boss:wingbeat', { vol: .5, pan: this.pan(m.from.x) }); m.from = rig.wingAt(m.wing, 160, 40); m.x = m.from.x; m.y = m.from.y; }
        m.progress = Math.max(k, .001);
        m.size = mix(.55, 1, smooth(k * 2));
        // 先往上甩起来，再翻着身子扎下去。
        const x = mix(m.from.x, m.goal.x, smooth(k)), y = mix(m.from.y, m.goal.y, q) - 210 * Math.sin(PI * Math.min(1, k * 1.15)) * (1 - k);
        if (k > .02) m.dir += turn(m.dir, Math.atan2(y - m.y, x - m.x)) * Math.min(1, dt * 18);
        m.x = x; m.y = y; m.spin = 13 * (1 - k) ** 1.3;
        m.fly = 1 - smooth((k - .8) / .2);
        if (k < 1) continue;
        m.state = 'set'; m.at = w.t; m.fly = 0; m.shake = 1; m.x = m.goal.x; m.y = m.goal.y;
        const fx = m.x, fy = m.y + PLUME.tip * .8;
        // 两片羽前后脚落地时，铜锣的最短间隔会吞掉后一声，换成扣合声。
        const sound = w.t - this.clanged < .33 ? 'boss:hinge' : 'boss:bronze';
        if (sound === 'boss:bronze') this.clanged = w.t;
        slam(w, fx, fy, .42, { sound, color: [1.5, 1.2, .5] });
        this.yard.crack(w, m.x, m.y + PLUME.tip * .96, .55, 5);
        if (p.alive && Math.hypot(p.x - fx, p.y - fy + 30) < 40) w.sweepHit(this.e, p.x, p.y, 40);
        // 碎铜从落点两侧迸开，正上正下都留着空。
        for (const s of [0, PI]) w.fan(fx, fy, s, this.phase > 2 ? 4 : 3, 1.5, 150, { shape: 'rice', color: 'gold', delay: .12 });
      } else if (m.state === 'pull') {
        // 羽尖一点点拔出来，先转到要飞的方向上。
        const k = clamp01(age / .62), to = rig.at(0, -10);
        m.fly = smooth((k - .15) / .6); m.dir = PI / 2 + turn(PI / 2, Math.atan2(to.y - m.y, to.x - m.x));
        m.shake = 1; m.y -= dt * 46 * k;
        if (k >= 1) { m.state = 'fly'; m.at = w.t; m.from = { x: m.x, y: m.y }; this.yard.rubble(w, m.x, m.y + PLUME.tip, 5, 150, 0, -.3); w.sfx('boss:wingbeat', { vol: .7, pan: this.pan(m.x) }); }
      } else if (m.state === 'fly') {
        const k = clamp01(age / (m.swatted ? .34 : .8)), q = m.swatted ? k : k * k, to = rig.at(m.swatted ? 0 : m.side * 60, 0), was = [m.tip(.8), { x: m.x, y: m.y }, m.tip(-.4)];
        const x = mix(m.from.x, to.x, q) + (m.swatted ? 0 : m.side * 70 * Math.sin(q * PI)), y = mix(m.from.y, to.y, q);
        m.dir += turn(m.dir, Math.atan2(y - m.y, x - m.x)) * Math.min(1, dt * 16);
        m.x = x; m.y = y; m.fly = 1; m.spin += dt * (m.swatted ? 26 : 9);
        if (!m.swatted) sweep(w, this.e, was, [m.tip(.8), { x, y }, m.tip(-.4)], 15);
        if (w.frameNo % 2 === 0) w.fx.burst(m.x, m.y, 1, 90, [1.4, 1.2, .5], .35);
        if (k < 1) continue;
        m.state = 'gone';
        if (m.swatted) {
          this.hurt(.035, '飞羽伤主'); rig.flash = .8; this.open = Math.max(this.open, .9);
          slam(w, m.x, m.y, .5, { dirY: -1, sound: 'boss:bronze', color: [2, 1.5, .5] });
        } else { w.sfx('boss:hinge', { vol: .4, pan: this.pan(m.x) }); w.fx.burst(m.x, m.y, 10, 200, [1.3, 1.1, .5], .35); }
      } else if (m.state === 'melt' && age > .85) m.state = 'gone';
    }
    for (let i = this.plumes.length; i--;) if (this.plumes[i].state === 'gone') this.plumes.splice(i, 1);
  }

  /** 收场时还要把化掉的镜子和掉下来的锁走完。 */
  tidy() {
    const dt = this.w.dt;
    this.beam.power = Math.max(0, this.beam.power - dt * 4); this.beam.ray = undefined;
    this.stepPlumes(dt); this.stepScraps(dt); this.stir();
    if (this.slab.hide && this.w.t - this.slab.hide > 1.2) this.slab.on = false;
  }

  // ---------- 招式 ----------

  /** 平滑飞到一处。 */
  private *fly(x: number, y: number, sec: number): Co {
    this.glide.cut();
    const ax = this.glide.x, ay = this.glide.y;
    for (let t = 0; t < sec;) {
      yield; t += this.w.dt;
      const k = smooth(t / sec);
      this.tx = mix(ax, x, k); this.ty = mix(ay, y, k);
    }
  }
  private pose(o: { flap?: number; sweep?: number; open?: number; fan?: number; size?: number; pitch?: number; head?: number; angle?: number; rate?: number; beat?: number }) {
    const { rig } = this;
    // 锁断了还挂着的那只翅膀没力气，跟着动一半，一直往下耷拉。
    for (const w of this.wings) {
      const k = w.locked ? 1 : .5, droop = w.locked ? 0 : 1;
      if (o.flap !== undefined) w.flap.want = o.flap * k - .1 * droop;
      if (o.sweep !== undefined) w.sweep.want = o.sweep * k - .4 * droop;
      if (o.open !== undefined) w.open.want = o.open - .35 * droop;
    }
    rig.fan.want = o.fan ?? rig.fan.want; rig.fanSize.want = o.size ?? rig.fanSize.want;
    rig.pitch.want = o.pitch ?? rig.pitch.want; rig.head.want = o.head ?? rig.head.want; rig.angle.want = o.angle ?? rig.angle.want;
    rig.beatRate = o.rate ?? rig.beatRate; rig.beatSize = o.beat ?? rig.beatSize;
  }
  private rest() { this.pose({ flap: .08, sweep: .08, open: 1, fan: .5, size: .94, pitch: 0, head: 0, angle: 0, rate: 3.4, beat: .3 }); this.rig.lift = 1; }

  private body(): Pt[][] {
    const { rig } = this, out = [[rig.at(0, 150), rig.at(0, 60), rig.at(0, -60)]];
    for (const i of [0, 1]) if (this.wings[i].on) out.push([rig.wingAt(i, 20, 0), rig.wingAt(i, 110, 10), rig.wingAt(i, 175, 20)]);
    return out;
  }
  private strike() {
    const now = this.body(), was = this.trail!;
    for (const [n, line] of now.entries()) if (was[n]) sweep(this.w, this.e, was[n], line, n ? 22 : 46);
    this.trail = now;
  }

  /** 走一招。中途被打断就转去踉跄。 */
  private *act(co: Co): Co {
    while (!this.struck) {
      const n = co.next();
      if (n.done) return;
      yield n.value;
    }
    co.return();
    yield* this.reel();
  }

  private *reel(): Co {
    const { w } = this, sec = this.struck, back = this.scalded;
    this.trail = undefined; this.beam.want = 0;
    if (back) {
      // 胸口被烫着：整个身子往上一弹，头仰过去，两翅张开。
      this.pose({ pitch: -.75, flap: .7, sweep: .75, open: 1, fan: 1, size: 1.1, rate: 13, beat: .12 });
      yield* this.fly(this.glide.x, Math.max(270, this.glide.y - 105), .28);
      yield* w.wait(.22);
    }
    this.pose({ flap: -.35, sweep: -.45, open: .7, fan: .3, size: .85, pitch: .3, angle: 0, rate: 9, beat: .1 });
    w.fork(this.fly(clamp(this.glide.x, 230, 670), clamp(this.glide.y + 110, 420, 520), .55));
    for (let t = back ? .5 : 0; t < sec; t += w.dt) {
      this.rig.head.want = .3 * Math.sin(t * 5) * (1 - t / sec);
      if (w.frameNo % 5 === 0) { const q = this.rig.at(0, 0); w.fx.burst(q.x, q.y, 2, 170, [2.2, 1, .2], .5); }
      yield;
    }
    this.struck = 0; this.scalded = false;
    this.rest();
    w.sfx('boss:wingbeat');
    yield* w.wait(.35);
  }

  /** 收翅、抬身、俯冲，喙扎进石头里拔不出来。 */
  private *dive(): Co {
    const { w, rig } = this, p = w.player, warn = w.difficulty.warn;
    this.pose({ flap: .75, sweep: .7, open: .75, fan: .3, pitch: -.25, rate: 9, beat: .06 });
    w.sfx('boss:inhale', { vol: .7, pan: this.pan(rig.x), lead: .9 * warn });
    yield* this.fly(clamp(rig.x + (rig.x - p.x) * .25, 230, 670), 325, .48 * warn);
    let goal = { x: p.x, y: p.y };
    for (let t = 0; t < .42 * warn; t += w.dt) {
      if (t < .24 * warn) goal = { x: p.x, y: p.y };
      this.tx += (goal.x - this.tx) * w.dt * .7; this.ty -= 60 * w.dt;
      rig.angle.want = clamp(Math.atan2(goal.y - rig.y, goal.x - rig.x) - PI / 2, -.95, .95);
      yield;
    }
    const a = Math.atan2(goal.y - rig.y, goal.x - rig.x), down = Math.max(.2, Math.sin(a));
    const reach = Math.max(160, Math.min(Math.hypot(goal.x - rig.x, goal.y - rig.y) + 20, (1090 - rig.y) / down)) - 150;
    const from = { x: this.glide.x, y: this.glide.y }, to = { x: from.x + Math.cos(a) * reach, y: from.y + Math.sin(a) * reach };
    this.pose({ flap: -.35, sweep: .95, open: .3, fan: .22, pitch: .15, angle: a - PI / 2 });
    w.sfx('boss:wingbeat', { pan: this.pan(from.x) }); w.sfx('boss:cry_sparrow', { take: 1, vol: .5, pan: this.pan(from.x) });
    this.trail = this.body();
    this.glide.cut();
    for (let t = 0; t < .3;) {
      yield; t += w.dt;
      const k = clamp01(t / .3) ** 1.7;
      this.tx = mix(from.x, to.x, k); this.ty = mix(from.y, to.y, k); rig.lift = 1 - k;
      w.fx.push(rig.x, rig.y, Math.cos(a) * 700, Math.sin(a) * 700, 90);
    }
    yield* w.wait(.05);
    this.trail = undefined;
    const q = rig.at(0, 145);
    slam(w, q.x, q.y, .85, { dirX: Math.cos(a) * .5, sound: 'boss:metal_slam', color: [1.6, 1.3, .6] });
    // 喙先在石板上犁出一道，再扎进去。
    const mark = this.yard.scratch(w, q.x - Math.cos(a) * 150, q.y - Math.sin(a) * 150, 46);
    mark.x1 = q.x; mark.y1 = q.y;
    this.yard.crack(w, q.x, q.y, 1.15, 16, Math.cos(a) * .5, Math.sin(a) * .5);
    rig.head.v += 7; rig.pitch.v += 5;
    w.ring(q.x, q.y, 14 + 2 * this.phase, 165, { shape: 'crystal', color: 'gold', delay: .1 }, w.rng.next());
    if (this.phase > 2) w.ring(q.x, q.y, 14, 120, { shape: 'orb', color: 'amber', delay: .22 }, w.rng.next());
    // 扎住了，翅膀撑着地往外拔。
    this.open = 1.15;
    this.pose({ flap: .2, sweep: -.1, open: 1, pitch: .25, rate: 14, beat: .22 });
    for (let t = 0; t < 1.1; t += w.dt) {
      rig.head.want = .16 * Math.sin(t * 17); this.ty = to.y - 9 * Math.max(0, Math.sin(t * 13)); yield;
    }
    w.sfx('boss:hinge', { pan: this.pan(rig.x) });
    w.fx.burst(q.x, q.y, 20, 300, [1, 1, .9], .5);
    this.rest(); this.pose({ rate: 8, beat: .5 });
    yield* this.fly(clamp(rig.x, 300, 600), 385, .75);
    this.rest();
  }

  /** 举翅、扇下来，羽刃从翼尖成排甩出，排与排之间错开半格。 */
  private *volley(beats: number): Co {
    const { w, rig } = this, p = w.player;
    yield* this.fly(clamp(mix(rig.x, p.x, .5), 260, 640), 375, .5);
    const maimed = this.wings.some(k => !k.locked);
    for (let n = 0; n < beats; n++) {
      this.pose({ flap: .85, sweep: .35, open: 1, pitch: -.12, beat: .04, fan: maimed ? .75 : .6, size: maimed ? 1.15 : .94 });
      w.sfx('boss:inhale', { vol: .35, pan: this.pan(rig.x), lead: .42 * w.difficulty.warn + .09 });
      yield* w.wait(.42 * w.difficulty.warn);
      this.pose({ flap: -.7, sweep: -.15, pitch: .14, ...maimed && { fan: 1, size: 1.45 } });
      yield* w.wait(.09);
      w.sfx('boss:wingbeat', { pan: this.pan(rig.x) }); w.fx.impulse(0, 7);
      for (let j = 0; j < 4; j++) w.fx.push(rig.x + (j - 1.5) * 130, rig.y + 110, 0, 620, 90);
      this.yard.gust(w, rig.x, rig.y + 170, 480, 330, 0, .7);
      const aim = w.aim(rig.x, rig.y);
      for (const i of [0, 1]) if (this.wings[i].locked) {
        const side = i ? 1 : -1;
        for (let j = 0; j < 6; j++) {
          const [tx, ty] = WING.tips[j], q = rig.wingAt(i, tx, ty), a = aim - side * (.26 - j * .13) + (n % 2 ? .065 : 0);
          for (let k = 0; k < Math.min(3, this.phase); k++) w.shoot(q.x, q.y, a, 235 - k * 34, { shape: 'needle', color: this.phase === 4 ? 'amber' : 'gold', size: 9, delay: .1 });
        }
      }
      // 翅膀少了一边，就用尾屏上的羽眼补。
      if (maimed) this.eyes(7, .04, n % 2 ? 1 : -1);
      yield* w.wait(this.phase > 2 ? .34 : .46);
    }
    this.rest();
    this.open = Math.max(this.open, .7);
    yield* w.wait(.7 / w.difficulty.aggression);
  }

  /** 尾屏七只羽眼挨个吐翠珠，从一头扫到另一头。 */
  private eyes(count: number, gap: number, flip = 1) {
    const { w, rig } = this, color = this.phase === 4 ? 'amber' : 'lime', pan = (x: number) => this.pan(x);
    w.fork((function* (): Co {
      for (let n = 0; n < count; n++) {
        const q = rig.eyeAt(flip > 0 ? n % 7 : 6 - n % 7);
        w.fan(q.x, q.y, w.aim(q.x, q.y) + (n % 2 ? .13 : -.13), 3, .8, 150 + (n % 3) * 18, { shape: 'orb', color, size: 8, delay: .14 });
        w.sfx('enemy_shot', { vol: .3, pan: pan(q.x) });
        yield* w.wait(gap);
      }
    })());
  }

  /** 开屏时七只羽眼顺着扇面挨个亮，再各吐一串珠子。七串之间留着六条缝，人总在一条缝里。 */
  private bloom(flip: number, length: number) {
    const { w, rig } = this, act = this;
    w.fork((function* (): Co {
      const order = [0, 1, 2, 3, 4, 5, 6].map(n => flip > 0 ? n : 6 - n);
      for (const n of order) {
        rig.eyeLit[n] = 1.3;
        const q = rig.eyeAt(n);
        w.fx.burst(q.x, q.y, 5, 130, [.7, 1.7, .8], .35);
        w.sfx('enemy_shot', { vol: .22, pan: act.pan(q.x) });
        yield* w.wait(.09);
      }
      const mid = w.aim(rig.x, rig.y - 90) + (w.rng.next() < .5 ? -.09 : .09);
      for (let k = 0; k < length + 6; k++) {
        // 被自己的光烫着，剩下的就吐不出来了。
        if (act.struck) return;
        for (const [at, n] of order.entries()) if (k >= at && k < at + length) {
          const q = rig.eyeAt(n);
          rig.eyeLit[n] = Math.max(rig.eyeLit[n], .9);
          w.shoot(q.x, q.y, mid - (n - 3) * .18, 172, { shape: 'orb', color: 'lime', size: 8, delay: .1 });
        }
        if (k % 2 === 0) w.sfx('enemy_shot', { vol: .26 });
        yield* w.wait(.1);
      }
    })());
  }

  /** 举翅一甩，把羽扎进地里。 */
  private *plant(goals: Pt[]): Co {
    const { w } = this;
    if (!goals.length) return;
    // 别和已经插着的叠在一起。
    for (const g of goals) for (const m of this.mirrors()) if (Math.hypot(m.x - g.x, m.y - g.y) < 150) g.x = m.x + (m.x < 450 ? 165 : -165);
    this.pose({ flap: .9, sweep: .55, open: 1, pitch: -.2, beat: .03 });
    w.sfx('boss:inhale', { vol: .5, lead: .45 });
    yield* this.fly(450, 375, .45);
    this.pose({ flap: -.6, sweep: -.2, pitch: .2 });
    for (const [n, g] of goals.entries()) this.cast(g, n * .22);
    yield* w.wait(1 + goals.length * .22);
    this.rest();
  }

  /** 左右各一面镜子。断翼躺在哪边，那边就不用再插。 */
  private pair(): Pt[] {
    return [{ x: 262, y: 810 }, { x: 638, y: 810 }].filter(q => !this.mirrors().some(m => Math.abs(m.x - q.x) < 120));
  }

  /** 扇一阵风，把镜子掀歪。 */
  private tip(m: Plume | Slab, s: number) {
    m.flat = m.spent = m.loose = false; m.shake = .7;
    this.w.fx.push(m.x, m.y, s * 420, 200, 80);
  }

  /**
   * 第一次开屏先拿弱光试一下。镜子没立稳，自己晃平了，光弹回来燎着它的铜锁，
   * 它疼得一缩，一翅膀把镜子拨歪。玩家照样能动能打，这时候只有它自己挨烫。
   */
  private *tryout(m: Plume | Slab): Co {
    const { w, beam, rig } = this, p = w.player, i = m.x < 450 ? 0 : 1, side = i ? 1 : -1;
    this.taught = true;
    Object.assign(beam, { first: m, id: beam.id + 1, chest: 0, lock: [0, 0], need: 9, aim: { x: p.x, y: p.y }, held: undefined, want: .34 });
    w.sfx('boss:inhale', { vol: .7, lead: 1 }); w.sfx('laser_charge', { vol: .35, lead: 1 });
    this.gatherAt = w.t;
    yield* w.wait(.85);
    // 羽尖底下的石板松了，镜子一歪。
    m.shake = 1.3; w.sfx('boss:hinge', { vol: .8, pan: this.pan(m.x) });
    this.yard.rubble(w, m.x, m.y + PLUME.tip * .9, 6, 170);
    yield* w.wait(.16);
    m.loose = true; m.turning -= side * 2;
    const got = () => !!beam.ray?.end && Math.abs(m.turning) < 1.6;
    yield* w.until(got, .9);
    if (got()) {
      beam.want = .62;
      rig.eyes = 1.8;
      for (let t = 0; t < .62; t += w.dt) {
        // 锁眼见着红透。
        if (this.wings[i].locked && this.wings[i].on) beam.lock[i] = 9 * smooth(t / .4);
        const q = beam.ray?.end;
        if (q) for (let k = 0; k < 2; k++) this.sizzle(q.x, q.y, 1);
        this.wings[i].flap.v += (w.rng.next() - .3) * 5;
        yield;
      }
    }
    // 吃痛：光断了，身子往后一弹。
    beam.want = 0; beam.power = Math.min(beam.power, .3); this.gatherAt = -1;
    const q = this.answer(m);
    rig.flash = .16; rig.pitch.v -= 8; rig.angle.v -= side * 3.5; rig.head.v -= side * 9;
    w.sfx('boss:cry_sparrow', { vol: .55, pan: this.pan(q.x) }); w.fx.shake(.25); w.moves.hitstop(.06);
    w.fx.burst(q.x, q.y, 34, 460, [2.5, .9, .2], .7);
    this.pose({ pitch: -.45, flap: .8, sweep: .5, rate: 10, beat: .1 });
    yield* this.fly(this.tx - side * 30, 335, .28);
    // 一翅膀把镜子拨歪。
    this.pose({ pitch: .1, flap: -.6, sweep: -.3 });
    w.sfx('boss:wingbeat', { pan: this.pan(m.x) }); w.sfx('boss:bronze', { vol: .7, pan: this.pan(m.x) });
    this.yard.gust(w, m.x, m.y - 40, 260, 300, side * .6);
    this.tip(m, side); m.turning += side * 9; m.shake = 1.2;
    yield* w.wait(.32);
    beam.lock = [0, 0]; beam.first = undefined;
    this.pose({ flap: -.1, sweep: .3, open: 1, fan: 1, size: 1.55, rate: 2.2, beat: .12, pitch: -.08 });
    yield* this.fly(450 + side * 20, 385, .3);
  }

  /** 尾屏展开，把光聚到冠顶，照向一面铜羽，再从镜面弹向玩家。 */
  private *ray(s: number): Co {
    const { w, beam, rig } = this, p = w.player, warn = w.difficulty.warn;
    this.pose({ flap: -.1, sweep: .3, open: 1, fan: 1, size: 1.55, rate: 2.2, beat: .12, pitch: -.08 });
    w.sfx('boss:hinge', { vol: .7 });
    yield* this.fly(450 - s * 20, 385, .6);
    const first = this.mirrors().filter(m => (m.x - 450) * s < 0)[0] ?? this.mirrors()[0];
    if (first && !this.taught) yield* this.tryout(first);
    // 上一轮已经弹过光的镜子，它拿风掀歪。玩家提前放平、还没用上的留着。
    if (first && !(first.flat && !first.spent)) this.tip(first, s);
    const g = rig.mouthAt();
    Object.assign(beam, { first, id: beam.id + 1, chest: 0, lock: [0, 0], need: .45, aim: { x: p.x, y: p.y }, held: undefined, want: .34 });
    if (!first) beam.a = w.aim(g.x, g.y);
    w.sfx('boss:inhale', { vol: .9, lead: 1.75 * warn }); w.sfx('laser_charge', { vol: .5, lead: 1.75 * warn });
    this.gatherAt = w.t;
    if (this.phase === 2) this.bloom(s, 3);
    for (let t = 0, said = false; t < 1.75 * warn; t += w.dt) {
      // 「烧成灰吧」落在开火那一刻。
      if (!said && t >= 1.75 * warn - score('que-ray').accent) { said = true; shout(w, 'que-ray'); }
      // 蓄光时弱光跟着人走，最后小半秒停住。
      if (t < 1.3 * warn) {
        const k = 1 - Math.exp(-w.dt * 5);
        beam.aim.x += (p.x - beam.aim.x) * k; beam.aim.y += (p.y - beam.aim.y) * k;
        if (!first) beam.a += turn(beam.a, w.aim(g.x, g.y)) * k;
      }
      yield;
    }
    this.gatherAt = -1;
    beam.want = 1; beam.held = first?.want;
    w.sfx('laser_fire', { vol: .9 }); w.sfx('boss:pearl', { vol: .7 });
    w.fx.shake(.35); w.fx.impulse(0, -10); rig.pitch.v -= 4;
    // 镜子定住了，它就自己横着挪，弹出来的光跟着往玩家那边扫。
    const from = this.tx, out = first ? 2 * first.th - beam.a : beam.a, need = first ? turn(out, Math.atan2(p.y - first.y, p.x - first.x)) : 0;
    const step = (need > 0 ? -1 : 1) * (80 + 14 * this.phase), hold = this.phase > 2 ? 3 : 2.8;
    for (let t = 0, shot = .5; t < hold; t += w.dt) {
      this.tx = from + step * smooth(t / hold);
      if (t > shot && this.phase === 2) { shot += 1.35; this.bloom(shot > 2.5 ? s : -s, 4); }
      else if (t > shot) { shot += .6; this.eyes(7, .05, s); }
      w.fx.shake(.05);
      yield;
    }
    beam.want = 0;
    w.sfx('boss:hinge', { vol: .5 });
    this.pose({ fan: .5, size: .95, flap: -.2, sweep: -.25, pitch: .15 });
    this.open = Math.max(this.open, 1.3);
    yield* w.wait(1.2 / w.difficulty.aggression);
    this.rest();
  }

  /** 插着的羽一片片拔出来，从玩家身后飞回翼根。 */
  private *recall(gap = .35): Co {
    const { w } = this, set = this.plumes.filter(m => m.planted);
    if (!set.length) return;
    this.pose({ flap: .5, sweep: -.35, open: .6, fan: .7, beat: .1 });
    w.sfx('boss:inhale', { vol: .8, lead: 1.02 });
    yield* this.fly(450, 370, .4);
    for (const m of set) { if (m.planted) { m.state = 'pull'; m.at = w.t; } yield* w.wait(gap * w.difficulty.warn); }
    yield* w.until(() => !this.plumes.some(m => m.state === 'pull' || m.state === 'fly'), 2.4);
    this.rest();
    this.open = Math.max(this.open, .6);
    yield* w.wait(.55 / w.difficulty.aggression);
  }

  /** 扯下自己的一只翅膀，砸到地上。 */
  private *tear(i: 0 | 1): Co {
    const { w, rig } = this, side = i ? 1 : -1;
    yield* this.fly(450, 400, .5);
    w.sfx('boss:hinge'); w.sfx('boss:cry_sparrow', { vol: .5 });
    for (let t = 0; t < 1.1; t += w.dt) {
      rig.lockHeat[i] = t / 1.1; rig.head.want = side * .55 * smooth(t * 2) + .06 * Math.sin(t * 40);
      rig.wing(.6 + .15 * Math.sin(t * 38), .5, 1, i);
      const q = rig.lockAt(i);
      if (w.frameNo % 3 === 0) w.fx.burst(q.x, q.y, 4, 320, [2.4, .5, .12], .5);
      yield;
    }
    const q = rig.lockAt(i);
    slam(w, q.x, q.y, .8, { dirX: side, dirY: 0, sound: 'boss:metal_slam', color: [2.4, .7, .2] });
    this.shedLock(i);
    this.drop(i);
    rig.angle.v += side * 5;
    this.open = 1.6;
    yield* w.wait(1.5);
    this.rest();
  }

  /** 贴地横冲。先在场边露出喙，刨两下地，再从这一头犁到那一头。 */
  private *charge(from: number): Co {
    const { w, rig, slab } = this, p = w.player, d = -from, warn = w.difficulty.warn, away = 450 + from * 760;
    this.pose({ flap: .2, sweep: .8, open: .4, fan: .25, rate: 8, beat: .2 });
    w.sfx('boss:wingbeat', { pan: this.pan(away) });
    yield* this.fly(away, 440, .7);
    rig.angle.set(-d * PI / 2); this.pose({ angle: -d * PI / 2, sweep: 1.05, open: .2, flap: .35 });
    let y = clamp(p.y, 560, 1080), dug = 0;
    this.glide.place(away, y); rig.jump(away, y); this.tx = away; this.ty = y; rig.lift = .12;
    for (let t = 0; t < 1.15 * warn; t += w.dt) {
      const k = t / (1.15 * warn);
      if (k < .72) y += clamp(clamp(p.y, 560, 1080) - y, -260 * w.dt, 260 * w.dt);
      this.tx = mix(away, 450 + from * 510, smooth(k * 3)) + from * (k > .72 ? 95 * smooth((k - .72) / .28) : 12 * Math.sin(t * 26));
      this.ty = y; rig.head.want = .1 * Math.sin(t * 24);
      if (k > .3 + dug * .22 && dug < 2) {
        dug++; this.yard.rubble(w, 450 + from * 425, y + 30, 6, 170, from * -.4); this.yard.gust(w, 450 + from * 430, y, 230, 200, d);
        w.sfx(dug > 1 ? 'boss:bronze' : 'boss:hinge', { vol: dug > 1 ? .45 : .6, pan: from * .8 });
        w.fx.push(450 + from * 430, y + 40, d * 700, -80, 110);
      }
      yield;
    }
    const start = this.tx, sec = .72 / Math.min(1.15, w.difficulty.speed);
    this.trail = this.body();
    this.pose({ flap: -.1, sweep: 1.15, open: .15 });
    w.sfx('boss:cry_sparrow', { take: 1, pan: from * .7 }); w.sfx('rush', { vol: .7, pan: from * .7 });
    const trap = slab.on && slab.fall >= 1 && Math.abs(slab.y + 30 - y) < 95;
    let last = start;
    const marks = [-46, 46].map(k => this.yard.scratch(w, clamp(start, 118, 782), y + k, 58));
    for (let t = 0; t < sec;) {
      yield; t += w.dt;
      const k = clamp01(t / sec), x = mix(start, 450 - from * 830, k * k * (1.6 - .6 * k));
      if (trap && (x + d * 130 - slab.x) * d > 0) {
        // 一头绊在自己掉下来的翅膀上。
        this.trail = undefined;
        this.tx = slab.x - d * 120; this.ty = y; slab.shake = 1.4; slab.shine = 1;
        this.hurt(.1, '绊倒断翼');
        this.pose({ angle: 0 }); rig.lift = 1;
        this.stagger(2.6, slab.x, y, 1);
        yield; return;
      }
      this.tx = x;
      for (const m of marks) m.x1 = clamp(x - d * 40, 118, 782);
      for (let j = 0; j < 2; j++) w.fx.push(x, y - 40 + j * 80, d * 1100, (j ? 1 : -1) * 260, 120);
      // 身后犁起来的碎石往两边滚。
      if (Math.abs(x - last) > 118 && x > 30 && x < 870) {
        last = x;
        if (x > 118 && x < 782) this.yard.rubble(w, x, y, 5, 230, d * .4);
        this.yard.gust(w, x, y, 260, 300, d * .6);
        for (const s of [-1, 1]) for (const v of [105, 165]) w.shoot(x, y + s * 24, s * PI / 2 + d * s * -.35, v, { shape: 'crystal', color: 'amber', size: 9, delay: .25 });
      }
      w.fx.shake(.12);
    }
    this.trail = undefined;
    // 从上面绕回来。
    this.tx = 450 - from * 300; this.ty = -260; this.glide.place(this.tx, this.ty); rig.jump(this.tx, this.ty);
    rig.angle.set(0); this.rest(); this.pose({ rate: 8, beat: .5 });
    yield* this.fly(450, 390, .75);
    this.rest(); this.open = Math.max(this.open, .8);
    yield* w.wait(.75 / w.difficulty.aggression);
  }

  /** 全身的热都从冠顶放出来，一束光从院子一头扫到另一头，再扫回来。羽和断翼背后是影子，能躲。 */
  private *furnace(from: number, passes: number): Co {
    const { w, beam, rig } = this, warn = w.difficulty.warn, lo = .42, hi = PI - .42;
    this.pose({ flap: 0, sweep: .4, open: 1, fan: 1, size: 1.65, rate: 2, beat: .1, pitch: -.1 });
    w.sfx('boss:hinge', { vol: .7 });
    yield* this.fly(450, 350, .55);
    for (const m of this.mirrors()) if (!m.flat || m.spent) this.tip(m, m.x < 450 ? -1 : 1);
    Object.assign(beam, { first: undefined, held: undefined, chest: 0, lock: [0, 0], need: .16, a: from < 0 ? lo : hi, want: .34 });
    this.gatherAt = w.t;
    w.sfx('boss:inhale', { lead: 1.7 * warn }); w.sfx('laser_charge', { vol: .6, lead: 1.7 * warn });
    // 弱光先照着要扫的路倒着走一遍，走到起点。
    for (let t = 0, said = false; t < 1.7 * warn; t += w.dt) {
      // 「全都烧起来」落在光柱亮起那一刻。
      if (!said && t >= 1.7 * warn - score('que-furnace').accent) { said = true; shout(w, 'que-furnace'); }
      const k = smooth(t / (1.45 * warn));
      beam.a = from < 0 ? mix(lo, hi, k) : mix(hi, lo, k);
      yield;
    }
    this.gatherAt = -1;
    for (let n = 0; n < passes; n++) {
      beam.id++; beam.want = 1;
      const s = n % 2 ? -from : from, a0 = s < 0 ? hi : lo, a1 = s < 0 ? lo : hi, sec = 3.3 / Math.min(1.12, w.difficulty.speed);
      w.sfx('laser_fire'); w.fx.shake(.3); rig.pitch.v -= 3;
      let hum = w.t + .8;
      for (let t = 0, shot = .5; t < sec;) {
        // 光还在扫，声音就一直接着。
        if (w.t > hum) { hum = w.t + .8; w.sfx('laser_fire', { vol: .6 }); }
        // 扫到放平的镜子上，光被它兜住，挪得慢下来，看得清是怎么烧回去的。
        t += w.dt * (beam.touch ? .3 : 1);
        beam.a = mix(a0, a1, t / sec); rig.angle.want = clamp((beam.a - PI / 2) * .22, -.3, .3);
        // 光扫过去以后，尾屏补一串火珠，逼人换掩体。
        if (t > shot) { shot += .78; this.eyes(6, .05, -s); }
        w.fx.shake(.05);
        yield;
      }
      beam.want = n + 1 < passes ? .34 : 0;
      yield* w.wait(.45 * warn);
    }
    rig.angle.want = 0;
    this.pose({ fan: .5, size: .95, flap: -.25, sweep: -.3, pitch: .2 });
    this.open = Math.max(this.open, 1.6);
    w.sfx('boss:hinge', { vol: .5 });
    yield* w.wait(1.45 / w.difficulty.aggression);
    this.rest();
  }

  // ---------- 四段 ----------

  private *fight(n: number): Co {
    const { w } = this, p = w.player;
    this.phase = n; this.struck = 0; this.trail = undefined; this.gatherAt = -1;
    this.beam.want = 0; this.e.data.action = NAMES[n - 1]; this.e.data.brushPace = PACE[n - 1];
    this.heat = [0, 0, .1, .5][n - 1];
    this.rest();
    if (n === 1) for (let k = 0; ; k++) {
      const x = clamp(p.x, 220, 680), y = clamp(p.y - 190, 620, 800);
      yield* this.act(this.plant(k % 2 ? [{ x, y }, { x: x < 450 ? x + 260 : x - 260, y: 720 }] : [{ x, y }]));
      yield* this.act(this.volley(3));
      yield* this.act(this.dive());
      if (k % 2) yield* this.act(this.recall()); else yield* this.act(this.volley(2));
    }
    if (n === 2) {
      yield* this.act(this.recall());
      for (;;) {
        yield* this.act(this.plant(this.pair()));
        yield* this.act(this.ray(this.side));
        yield* this.act(this.dive());
        yield* this.act(this.ray(this.side = -this.side));
        yield* this.act(this.volley(3));
        yield* this.act(this.ray(this.side = -this.side));
        yield* this.act(this.recall());
        this.side = -this.side;
      }
    }
    if (n === 3) {
      if (!this.slab.on) yield* this.act(this.tear(this.wings[0].locked ? 0 : 1));
      shout(w, 'que-2');
      this.side = this.slab.i ? -1 : 1;
      for (let k = 0; ; k++) {
        yield* this.act(this.charge(k % 2 ? 1 : -1));
        yield* this.act(this.plant(this.pair()));
        yield* this.act(this.ray(this.side));
        yield* this.act(this.charge(k % 2 ? -1 : 1));
        yield* this.act(this.ray(this.side = -this.side));
        yield* this.act(this.volley(3));
        yield* this.act(this.recall(.28));
      }
    }
    w.sfx('boss:cry_sparrow'); w.fx.flash(.14, [1, .7, .35]);
    for (let k = 0; ; k++) {
      const spots = [{ x: 215, y: 790 }, { x: 450, y: 830 }, { x: 685, y: 790 }];
      yield* this.act(this.plant(spots.filter(q => !this.mirrors().some(m => Math.hypot(m.x - q.x, m.y - q.y) < 130))));
      yield* this.act(this.furnace(k % 2 ? 1 : -1, 2));
      yield* this.act(this.recall(.22));
      yield* this.act(this.dive());
      yield* this.act(this.charge(p.x < 450 ? 1 : -1));
      yield* this.act(this.volley(3));
    }
  }

  loosen() {
    const { rig, w } = this;
    this.score.turn(this.e.data.phase);
    this.trail = undefined; this.beam.want = 0; this.gatherAt = -1; this.struck = 0; this.open = 0;
    rig.flash = 1; rig.pitch.v -= 8; rig.head.v += 8; rig.angle.want = 0;
    this.pose({ flap: -.4, sweep: -.4, open: .8, fan: .3, pitch: .3, beat: .1 });
    this.glide.cut(); this.tx = clamp(this.glide.x, 250, 650); this.ty = clamp(this.glide.y + 40, 370, 500);
    slam(w, rig.x, rig.y, .9, { dirY: -1, sound: 'boss:metal_slam', color: [1.9, 1.4, .5] });
    w.sfx('boss_phase');
  }

  *farewell(won: boolean): Co {
    this.ready = false; this.trail = undefined;
    for (const p of this.parts) p.invulnerable = true;
    const co = openGate(this, won);
    for (;;) { const n = co.next(); this.sync(); if (n.done) return; yield n.value; }
  }

  *play(): Co {
    const { w, e, rig } = this, start: number = e.data.startPhase ?? 1;
    e.run(this.weather());
    if (start === 1) yield* awaken(this);
    else {
      rig.y = -240;
      if (start > 2) this.drop(0, true);
    }
    this.floor = 1;
    this.glide.place(rig.x, rig.y); this.tx = rig.x; this.ty = rig.y;
    e.run(this.life());
    this.rest();
    if (start > 1) { w.sfx('boss:wingbeat'); yield* this.fly(450, 385, 1); }
    this.ready = true; e.invulnerable = false;
    for (let n = start; n <= 4; n++) {
      yield* w.phase(e, { name: '铜雀 · ' + NAMES[n - 1], hp: HP[n - 1], time: TIME[n - 1] }, () => { this.score.play(n); return this.fight(n); });
      this.beam.want = 0; this.trail = undefined; this.gatherAt = -1;
    }
  }

  // ---------- 画 ----------

  draw(r: Renderer) {
    const { w, rig, gate, beam } = this, t = w.t, m = r.relief, power = beam.power, hot = rig.heat * (1 - this.calm), dusk = clamp01(power * .8 + .2 * smooth(power * 3));
    this.lamp.length = 0;
    if (beam.ray) rayLamps(beam.ray, power, this.lamp);
    else if (hot > .3) this.lamp.push({ x: rig.x, y: rig.y, radius: 520, color: [.55 * hot, .22 * hot, .05 * hot] });
    if (this.floor > 0) r.arena = {
      image: ARENA, t, opacity: this.floor, billow: 7, fog: .1, fogColor: [.93, .95, 1], windX: 24, windY: 8, heat: .3 * hot,
      // 浅石板上光显不出来，放光时院子整个暗一档。
      ambient: [1 - .42 * dusk - .04 * hot, 1 - .45 * dusk - .13 * hot, 1 - .42 * dusk - .24 * hot],
      lamps: this.lamp, blockers: this.mirrors().map(n => ({ x: n.x, y: n.y + 24, r: n === this.slab ? 58 : 34 })),
    };
    gate.draw(r);
    if (gate.scar > 0 && gate.show > 0 && gate.open < .3) {
      const far = 1 / (1 + 2.6 * gate.away), g = this.ghost;
      g.loom = 1.6 * far; g.y = 560 - gate.away * 640 - 182 * far;
      g.alpha = .6 * gate.scar * gate.show * (1 - smooth((gate.away - .4) / .45)) * (1 - gate.open / .3);
      g.draw(r, [.07, .13, .11]);
    }
    const end = beam.ray?.end;
    if (end) m.illuminate(end.x, end.y, 130, .16 + .3 * power, 1.9, .6, .12);
    else if (this.open > 0) m.illuminate(rig.x, rig.y, 150, .5, 1.8, 1, .3);
    this.yard.draw(r, t, this.floor * (1 - .4 * power));
    for (const p of this.plumes) p.shadow(r);
    const seen = (gate.show <= 0 || gate.bare > 0) && rig.alpha > 0;
    if (seen && (gate.show <= 0 || rig.lift > 0)) rig.shadow(r);
    for (const p of this.plumes) if (p.state === 'set' || p.state === 'melt') p.draw(r, t);
    this.drawSlab(r);
    if (seen) { rig.draw(r); if (rig.lift > 0) rig.silk(r); }
    gate.patina(r);
    for (const p of this.plumes) if (p.state === 'pull' || p.state === 'fly' || p.state === 'cast' && p.progress > 0) p.draw(r, t);
    for (const s of this.scraps) {
      const info = r.atlas.get('boss-sparrow-lock'), hot = Math.max(0, 1 - (t - s.at) * .8);
      m.pose(s.x, s.y, s.a, rig.size * 1.12, [1.2, 1, .9], 1, 0);
      m.grid(info, s.frame, 1, 1, (u, v) => m.point(u, v, (u - .5) * info.w, (v - .5) * info.h, 300, hot * 1.5, hot * .3, 0));
    }
    this.threads.length = 0;
    if (this.gatherAt >= 0) rig.gather(w, this.threads, clamp01((t - this.gatherAt) / 1.6));
    if (beam.ray || this.threads.length) r.shaft.view = {
      pts: beam.ray?.pts ?? [], bends: beam.ray?.struck.map(n => n.th) ?? [], power: beam.ray ? power : 0, t, heat: hot, burning: !!end, threads: this.threads,
    };
    if (this.pearl.show > 0) {
      const q = this.pearl, size = 118 * q.size * q.show;
      m.illuminate(q.x, q.y, 260, .4 + q.heat, 1.6, 1.1, .4);
      m.pose(q.x, q.y, .16 * Math.sin(t * 1.4), 1, [1.1, 1.06, 1.02], q.show, 0);
      m.grid(r.atlas.get('pd-pearl'), 0, 1, 1, (u, v) => m.point(u, v, (u - .5) * size, (v - .5) * size, 420, .12 + .3 * q.heat, .08 + .2 * q.heat, .03));
    }
  }

  front(r: Renderer) {
    const g = this.gift;
    if (!g) return;
    r.air.push(r.atlas.get('boss-sparrow-plume'), g.x, g.y, g.a - PI / 2, .3, .3, 0, 0, 1.4, 1, 1, 1, 1);
  }

  private drawSlab(r: Renderer) {
    const s = this.slab, { rig, w } = this;
    if (!s.on) return;
    const m = r.relief, info = r.atlas.get('boss-sparrow-wing'), { w: iw, h: ih, pivot: [ox, oy] } = info, side = s.i ? 1 : -1;
    const k = smooth(s.fall), gone = s.hide ? clamp01((w.t - s.hide) / 1.1) : 0, lie: WingShape = { flap: 0, sweep: 0, open: .72, lag: 0, wave: 0 };
    const th = s.th + s.shake * .07 * Math.sin(w.t * 38), c = Math.cos(th), n = Math.sin(th), ca = Math.cos(-.45), sa = Math.sin(-.45);
    const spin = side * 2.6 * Math.sin(k * PI), cs = Math.cos(spin), ss = Math.sin(spin), root = rig.wingAt(s.i, 110, 20);
    if (s.fall >= 1) r.shadows.push(info, s.x + 14, s.y + 34, th - side * .3, side * 1.15, .8, 0, 0, 0, 1, 1, 1, .7 * (1 - gone));
    // along 沿镜面的走向，up 是立起来的方向。
    const put = (along: number, up: number): [number, number] => {
      const bx = along * Math.max(.42, c), by = along * n * .9 + up;
      return [s.x + bx * cs - by * ss, s.y + bx * ss + by * cs - 90 * Math.sin(k * PI) + 60 * gone];
    };
    const shine = Math.max(s.shine, s.glaze.lit * .35);
    m.pose(0, 0, 0, 1, [1, 1, 1], 1 - gone, shine * .2 + (1 - k) * .2, 0, 1, .3);
    m.grid(info, 0, 14, 14, (u, v) => {
      const lx = (u - .5) * iw - ox, ly = (v - .5) * ih - oy, [px, py, pz] = wingPoint(lx, ly, lie);
      let [x, y] = put(side * (px * ca - py * sa - 112) * 1.62, (px * sa + py * ca) * 1.65 - 14);
      if (k < 1) { const q = rig.wingAt(s.i, lx, ly); x = mix(q.x, x, k); y = mix(q.y, y, k); }
      m.point(u, v, x, y, pz + 60 * (1 - k), shine * .1, shine * .08, shine * .03);
    });
    // 翻过来才看得见：翅膀背面是一整块磨亮的铜镜。
    const face = smooth((s.fall - .35) / .4);
    if (face <= 0) return;
    // 镜子横躺着，长边顺着镜面的走向，转到侧面时也留着宽度。
    const cx = mix(root.x, s.x, k), cy = mix(root.y, s.y - 90 * Math.sin(k * PI) + 60 * gone, k), long = 124, tall = 62 * face;
    drawMirror(r, { x: cx, y: cy, ux: long * c, uy: long * n, vx: -n * .75 * tall, vy: tall * (.55 + .45 * c) }, s.th, s.glaze, w.t, 3.3, 1 - gone);
  }
}

export const Sparrow: EnemyDef = {
  name: '铜雀', sprite: 'boss-sparrow-body', hp: 1, score: 100000, drops: ['bomb', 'p', 'medal'], noCollide: true,
  boss: { name: '铜雀', phases: 4 },
  *ai(e, g) { yield* new SparrowBattle(g as World, e).play(); },
};

// 试旗：同一段约 45 秒的敌阵反复打，随时给敌我开关「弯、裂、炸、火」，看哪样有意思。不记分，也不写存档。
import { angleDiff, clamp } from '../core/math';
import { Scope, type Co } from '../core/tasks';
import { PK } from '../gl/particles';
import { RS } from '../gl/ribbons';
import type { Renderer } from '../gl/renderer';
import { retreat } from '../stages/retreat';
import { mountainEncounter } from '../stages/stage1';
import { skyEncounter, STAGE3_ENCOUNTERS } from '../stages/stage3';
import { BULLET_CAP, type Bullet, type BulletStyle } from './bullets';
import type { Enemy } from './enemy';
import type { FieldTraits, World } from './world';

export const FLAG_KINDS = ['bend', 'split', 'blast', 'fire'] as const;
export type FlagKind = (typeof FLAG_KINDS)[number];
export type FlagSide = 'foe' | 'own';
/** 每样 0..3 级，0 是没开。 */
export type FlagLevels = Record<FlagKind, number>;

const DEG = Math.PI / 180;
const BEND = [0, 25, 40, 55].map(a => a * DEG);
const RING = [0, 6, 8, 10];
const BLAST_RADIUS = [0, 90, 120, 150];
const BLAST_DAMAGE = 28;
const TRAIL_LIFE = [0, 1.2, 1.8, 2.4];
const TRAIL_STEP = 44;
const STROKE_LIFE = [0, 2, 3, 4];

const SEED = 1225;
/** 十八组里只有这三组既没有激光，也没有自己会拐弯的弹。走两遍凑成一轮。 */
const WAVES: ((w: World) => Co)[] = [
  w => mountainEncounter(w, 2), // 伞阵
  w => mountainEncounter(w, 18), // 铜铃
  w => {
    const drums = STAGE3_ENCOUNTERS[0];
    if (!('formation' in drums)) throw Error('战鼓阵换了位置');
    return skyEncounter(w, drums, 0);
  },
];
export const SEGMENTS = WAVES.length * 2;
const SEGMENT_TIME = 7.5;

/** 原阵一组只有六七发弹。每架敌机统一添一门副炮，隔一阵朝玩家撒三发。 */
const SIDE_GUN = { every: 1.25, spread: .3, speed: 205, style: { shape: 'rice', color: 'cyan', size: 9 } as BulletStyle };
const RING_STYLE: BulletStyle = { shape: 'orb', color: 'violet', size: 10 };
const TRAIL_STYLE: BulletStyle = { shape: 'flame', color: [1.7, .2, .03], size: 16 };

const none = (): FlagLevels => ({ bend: 0, split: 0, blast: 0, fire: 0 });

interface Segment { hits: number; foe: FlagLevels; own: FlagLevels; hidden: boolean }
interface Blind { kinds: FlagKind[]; picks: Set<FlagKind>; phase: 'fight' | 'ask' | 'shown'; right?: boolean }

export class FlagArena implements FieldTraits {
  round = 0;
  segment = 0;
  /** 每段记中弹次数，和那一段最后开着什么。 */
  now: Segment[] = [];
  last: Segment[] = [];
  /** 整场中弹数，换轮不清。 */
  totalHits = 0;
  blind: Blind | null = null;
  readonly guesses = { right: 0, all: 0 };
  readonly levels: Record<FlagSide, FlagLevels> = { foe: none(), own: none() };
  private guns = 0;
  private shots = 0;
  private strikes = 0;
  private pending: { at: number; run: () => void }[] = [];
  /** 每架带火敌机上两次留火的地方，机尾的火沿这条线拖。 */
  private trails = new Map<Enemy, { x: number; y: number; px: number; py: number }>();
  private rerun = false;

  constructor(private readonly w: World) {}

  /** 敌人眼下的本事。盲猜时按抽中的算。 */
  private foe(kind: FlagKind): number {
    return this.blind ? this.blind.phase === 'fight' && this.blind.kinds.includes(kind) ? 2 : 0 : this.levels.foe[kind];
  }
  private own(kind: FlagKind): number { return this.levels.own[kind]; }

  // ---------------------------------------------------------------- 面板

  /** 第一下开到二级，再点是三级、一级，然后关掉。 */
  toggle(side: FlagSide, kind: FlagKind): void {
    if (side === 'foe' && this.blind) return;
    const set = this.levels[side];
    set[kind] = [2, 0, 3, 1][set[kind]];
    this.note();
  }

  /** 抽一样或两样给敌人，从头打一轮。打到一半再按就是不猜了。 */
  startBlind(count: number): void {
    if (this.blind?.phase === 'fight') {
      this.blind = null;
      this.rerun = true;
      return;
    }
    const kinds = [...FLAG_KINDS];
    while (kinds.length > count) kinds.splice(Math.floor(Math.random() * kinds.length), 1);
    this.blind = { kinds, picks: new Set(), phase: 'fight' };
    this.rerun = true;
  }

  pick(kind: FlagKind): void {
    const b = this.blind;
    if (b?.phase !== 'ask') return;
    if (!b.picks.delete(kind)) {
      // 只抽一样时改选即换。
      if (b.kinds.length === 1) b.picks.clear();
      if (b.picks.size < b.kinds.length) b.picks.add(kind);
    }
  }

  /** 揭晓，再按一次接着打。 */
  reveal(): void {
    const b = this.blind;
    if (b?.phase === 'ask' && b.picks.size === b.kinds.length) {
      b.right = b.kinds.every(k => b.picks.has(k));
      b.phase = 'shown';
      this.guesses.all++;
      if (b.right) this.guesses.right++;
      for (const s of this.now) s.hidden = false;
      this.w.audio.sfx(b.right ? 'counter_success' : 'counter_fail', { vol: .5 });
    } else if (b?.phase === 'shown') this.blind = null;
  }

  private note(): void {
    const s = this.now[this.segment];
    if (!s) return;
    s.foe = this.blind ? Object.assign(none(), Object.fromEntries(this.blind.kinds.map(k => [k, 2]))) : { ...this.levels.foe };
    s.own = { ...this.levels.own };
    s.hidden = !!this.blind;
  }

  // ---------------------------------------------------------------- 一轮

  *play(): Co {
    const w = this.w;
    w.scrollSpeed(78);
    w.bg(0, .48); w.bg(1, .66); w.bg(2, .45);
    yield* w.wait(.8);
    for (;;) {
      this.begin();
      const scope = new Scope(w.root);
      for (this.segment = 0; this.segment < SEGMENTS && !this.rerun; this.segment++) {
        this.now.push({ hits: 0, foe: none(), own: none(), hidden: false });
        this.note();
        const until = w.t + SEGMENT_TIME;
        scope.run(WAVES[this.segment % WAVES.length](w));
        yield* w.until(() => this.rerun || w.t >= until);
      }
      scope.cancel();
      this.segment = Math.min(this.segment, SEGMENTS - 1);
      yield* retreat(w, .24);
      w.clearThreats(false);
      this.pending.length = 0;
      yield* w.wait(.9);
      if (this.blind && !this.rerun) {
        this.blind.phase = 'ask';
        yield* w.until(() => !this.blind || this.rerun);
      }
    }
  }

  /** 每轮从同一个随机数起头，泼墨和墨都补满。中途重开的那一轮不拿来作对照。 */
  private begin(): void {
    const w = this.w, p = w.player;
    if (!this.rerun && this.now.length === SEGMENTS) this.last = this.now;
    this.rerun = false;
    this.now = [];
    this.round++;
    this.guns = this.shots = this.strikes = 0;
    this.trails.clear();
    w.rng.reseed(SEED);
    p.ink = 1;
    p.bombs = 2;
  }

  /** 中弹只记一次，闪两秒无敌接着打。 */
  hit(): void {
    const w = this.w, p = w.player, s = this.now[this.segment];
    if (s) s.hits++;
    this.totalHits++;
    p.invuln = 2;
    w.breakChain();
    w.brush.interrupt();
    w.fx.burst(p.x, p.y, 34, 620, [2.2, 1.2, .32], .5);
    w.fx.shockwave(p.x, p.y, 130, 8, .4);
    w.fx.shake(.22);
    w.fx.flash(.3, [1, .3, .2]);
    w.audio.sfx('player_die', { vol: .5 });
  }

  // ---------------------------------------------------------------- 敌人的本事

  shot(b: Bullet): void {
    // 每三发里挑出一、二、三发会裂，不掷骰子，两轮才好比。
    b.empower(BEND[this.foe('bend')], this.shots++ % 3 < this.foe('split'));
  }

  private soldier(e: Enemy): boolean { return e.data.contentRole === 'normal' && !e.parent; }

  spawned(e: Enemy): void {
    if (this.soldier(e)) e.run(this.sideGun(e, this.guns++));
  }

  private *sideGun(e: Enemy, n: number): Co {
    const w = this.w;
    yield* w.wait(.6 + n % 5 * .17);
    for (;;) {
      if (e.x > 20 && e.x < 880 && e.y > 20 && e.y < 760) {
        const a = w.aim(e.x, e.y);
        // 三个炮口并排错开，出膛就能分清是几发、带着什么。
        for (const side of [-1, 0, 1]) {
          w.shoot(e.x - Math.sin(a) * side * 17, e.y + e.radius * .5 + Math.cos(a) * side * 17, a + side * SIDE_GUN.spread, SIDE_GUN.speed, SIDE_GUN.style);
        }
      }
      yield* w.wait(SIDE_GUN.every);
    }
  }

  killed(e: Enemy): void {
    this.trails.delete(e);
    if (!this.soldier(e)) return;
    const w = this.w, { x, y } = e;
    const count = RING[this.foe('blast')];
    if (count && w.bullets.list.length + count <= BULLET_CAP) {
      // 玩家正好在两发中间，原地就有一条缝。
      const from = w.aim(x, y) + Math.PI / count;
      for (let i = 0; i < count; i++) w.shoot(x, y, from + i * Math.PI * 2 / count, 95, RING_STYLE);
      w.fx.shockwave(x, y, 66, 6, .3);
    }
    const radius = BLAST_RADIUS[this.own('blast')];
    if (radius) this.pending.push({ at: w.t + .12, run: () => {
      const c = w.brush.colors;
      c.burst(x, y, radius, c.cast([x, y]), 0);
      for (const o of w.enemies) if (w.targetable(o) && Math.hypot(o.x - x, o.y - y) <= radius + o.radius * .5) {
        w.damage(o, BLAST_DAMAGE, o.x, o.y, true, 'red');
      }
    } });
  }

  update(): void {
    const w = this.w;
    if (this.pending.length) {
      const due = this.pending.filter(v => v.at <= w.t);
      this.pending = this.pending.filter(v => v.at > w.t);
      for (const v of due) v.run();
    }
    const level = this.foe('fire');
    if (!level) { this.trails.clear(); return; }
    for (const e of w.enemies) {
      if (e.dead || !this.soldier(e)) continue;
      const from = this.trails.get(e);
      if (!from) { this.trails.set(e, { x: e.x, y: e.y, px: e.x, py: e.y }); continue; }
      if (Math.hypot(e.x - from.x, e.y - from.y) < TRAIL_STEP) continue;
      if (from.y > 20 && w.bullets.list.length < BULLET_CAP) this.ember(from.x, from.y, TRAIL_LIFE[level]);
      from.px = from.x; from.py = from.y;
      from.x = e.x; from.y = e.y;
    }
  }

  /** 留在原地的一团火。火舌朝上，快灭时缩小，判定跟着缩。 */
  private ember(x: number, y: number, life: number): void {
    const b = this.w.bullets.spawn(x, y, Math.PI / 2, 0, { ...TRAIL_STYLE, life });
    const { size, radius } = b;
    b.update = o => {
      const k = clamp((life - o.age) / .35, .25, 1);
      o.size = size * k;
      o.radius = radius * k;
    };
  }

  // ---------------------------------------------------------------- 玩家的本事

  /** 新出膛的火羽最多能偏多少。 */
  get featherBend(): number | undefined { return BEND[this.own('bend')] || undefined; }
  /** 火羽会溅，画成叠着的两片。 */
  get twin(): boolean { return this.own('split') > 0; }

  /** 火羽朝最近、够得着的敌机偏。偏满就走直线。 */
  steer(s: { x: number; y: number; vx: number; vy: number; bend?: number; lag?: { x: number; y: number } }, dt: number): void {
    // 尾光慢半拍跟着，拐弯时看得见弧线。
    const lag = s.lag ??= { x: s.x, y: s.y }, k = dt / (.05 + dt);
    lag.x += (s.x - lag.x) * k; lag.y += (s.y - lag.y) * k;
    if (s.bend! <= .001) return;
    const a = Math.atan2(s.vy, s.vx);
    let near = Infinity, off = 0;
    for (const e of this.w.enemies) {
      if (!this.w.targetable(e)) continue;
      const o = angleDiff(a, Math.atan2(e.y - s.y, e.x - s.x)), d = (e.x - s.x) ** 2 + (e.y - s.y) ** 2;
      if (d < near && Math.abs(o) <= s.bend!) { near = d; off = o; }
    }
    const turn = Math.min(Math.abs(off), 5.5 * dt), v = Math.hypot(s.vx, s.vy);
    s.bend! -= turn;
    s.vx = Math.cos(a + Math.sign(off) * turn) * v;
    s.vy = Math.sin(a + Math.sign(off) * turn) * v;
  }

  /** 这一发火羽打中后溅不溅。 */
  shatters(): boolean { return this.strikes++ % 3 < this.own('split'); }

  /** 划过的线留着烧。 */
  stroke(pts: number[]): void {
    const life = STROKE_LIFE[this.own('fire')], c = this.w.brush.colors;
    if (life) c.field(pts, 'fire', c.cast(pts), life);
  }

  // ---------------------------------------------------------------- 画面

  /** 垫在机身下面的：带火的拖一条火尾，带炸的肚里鼓着火药，身后透出一圈发红的胀影。 */
  under(r: Renderer): void {
    if (this.foe('fire')) for (const [e, t] of this.trails) {
      if (!e.dead) r.ribbonInk.strip([t.px, t.py, t.x, t.y, e.x, e.y], e.radius * 2.2, RS.InkFire, e.id * 37 % 512, 1, 0, 1);
    }
    if (!this.foe('blast')) return;
    for (const e of this.w.enemies) {
      if (e.dead || !this.soldier(e)) continue;
      const k = 1.2 + .08 * Math.sin(e.age * 9);
      r.air.push(e.info, e.x, e.y, e.angle, e.scaleX * k * (e.mirror ? -1 : 1), e.scaleY * k, e.frame, 0, 1.6, 3.2, .3, .06, .95, e.def.deform);
    }
  }

  /** 机背上拖一根烧着的引线。 */
  over(r: Renderer): void {
    if (!this.foe('blast')) return;
    const { time, brush } = this.w;
    for (const e of this.w.enemies) {
      if (e.dead || !this.soldier(e)) continue;
      // 从机背挑出来，梢头往下耷拉。
      const side = e.id % 2 ? 1 : -1, pts: number[] = [];
      for (let i = 0; i <= 8; i++) {
        const u = i / 8;
        pts.push(e.x + side * (6 + 44 * u), e.y - e.radius * .7 - 40 * Math.sin(u * 2.3) + 3 * Math.sin(time * 8 + u * 5) * u);
      }
      r.ribbonTop.strip(pts, 5, RS.Calligraphy, .04, .02, .015, 1);
      const x = pts[16], y = pts[17], beat = 13 + 3 * Math.sin(time * 31 + e.id);
      if (r.lastFrameTime === time) continue;
      r.partHigh.emitRaw(x, y, 0, 0, .05, 0, 0, beat, beat * .6, 0, 0, 2.8, 1.5, .4, 1, 2.4, .6, .1, PK.Dot);
      if (brush.reducedMotion) continue;
      const a = Math.random() * Math.PI * 2;
      r.partHigh.emitRaw(x, y, Math.cos(a) * 90, Math.sin(a) * 90 - 30, .28, 2, 120, 2.6, .5, 0, 0, 2.6, 1.6, .5, 1, 1.6, .3, .05, PK.Spark);
    }
  }
}

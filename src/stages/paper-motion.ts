// 纸龙招式的飞行轨迹。危险判定和预告共用目标、收招时刻及龙身的实际姿势。
import type { Enemy } from '../game/enemy';
import type { World } from '../game/world';
import type { Peak } from './paper-peaks';

type Point = { x: number; y: number };
type Move = 'bite' | 'claw' | 'tail' | 'cloud' | 'wall' | 'tether' | 'perch' | 'brew' | 'roar' | 'driven';
/** 钩船期间的锁链：claw 是钩住云梭的龙爪，ship 是云梭的实时位置。 */
interface Tether {
  claw: Enemy;
  ship: Point;
  anchor: Point;
  stagger: number;
  tension: number;
}
const PI = Math.PI,
  clamp = (n: number, a = 0, b = 1) => Math.max(a, Math.min(b, n));
const mix = (a: Point, b: Point, t: number): Point => ({ x: a.x + (b.x - a.x) * t, y: a.y + (b.y - a.y) * t });
const smooth = (t: number) => {
  t = clamp(t);
  return t * t * (3 - 2 * t);
};
const wrap = (a: number) => Math.atan2(Math.sin(a), Math.cos(a));
const cubic = (a: Point, b: Point, c: Point, d: Point, t: number): Point => {
  const u = 1 - t;
  return {
    x: u * u * u * a.x + 3 * u * u * t * b.x + 3 * u * t * t * c.x + t * t * t * d.x,
    y: u * u * u * a.y + 3 * u * u * t * b.y + 3 * u * t * t * c.y + t * t * t * d.y,
  };
};
const names: Record<Move, string> = {
  bite: '龙口吞噬',
  claw: '龙爪拍山',
  tail: '龙尾横扫',
  cloud: '潜云扑食',
  wall: '游龙断路',
  tether: '锁链拉扯',
  perch: '盘柱养火',
  brew: '游云养火',
  roar: '龙火焚江',
  driven: '争珠',
};
const CHAIN_SLACK = 650;
const STAGGER_SECS = .82;
// 前两段招少、分得开。第三段起连抓、连扑，点着火以后不停手，要一边躲一边顾着肚里那团火。
const moves: Record<number, Move[]> = {
  1: ['bite', 'perch', 'tail', 'bite', 'perch'],
  2: ['bite', 'tail', 'brew', 'wall', 'bite', 'tail', 'perch'],
  3: ['tail', 'perch', 'claw', 'claw', 'brew', 'bite', 'tail', 'perch', 'cloud', 'claw'],
  // 失控了，不等肚里的火走到嘴边，张口就喷。
  4: ['roar', 'claw', 'claw', 'tail', 'brew', 'bite', 'cloud', 'claw', 'perch', 'wall', 'tail'],
};
/** 甩尾抽出去的那一下占出招时长的几成。余下的时间尾巴瘫着，靠惯性收回来。 */
const WHIP = .28;
const strikes = (m: Move) => m === 'bite' || m === 'tail' || m === 'cloud' || m === 'wall' || m === 'claw';
/** 每段的动作快慢，和红线亮给玩家看的时长。 */
const TEMPO = [1, .9, 1, 1.12, 1.26], NOTICE = [1, 1.22, 1.05, .9, .78];
/** 不由招式表决定的动作：追珠、挨了重击翻滚、一头撞进山里拔不出来。 */
export interface Drive { kind: 'chase' | 'reel' | 'stuck'; at: number; secs: number; x: number; y: number; speed: number }
/** 盘柱：飞近、绕上去、伏在峰顶养火。峰断了就摔下来，火养成了就蹬碎它飞走。 */
export interface Perch {
  peak: Peak;
  state: 'climb' | 'hold' | 'fall';
  at: number;
  from: Point; way: Point;
  a0: number; dir: number; turn: number;
  approach: number;
  /** 龙头此刻绕在柱身多高的地方，相对柱心。 */
  level: number;
}
/** 扑击在出招前三成多就到位，剩下的时间咬住、甩头、收势。 */
/** 盘稳时最上面一圈离柱心多高。 */
const TOP = -24;
const POUNCE = .37, COIL = 118;
/** 绕柱一圈的半宽与半深，每绕一圈往上爬多少。 */
const RING = 134, DEEP = 70, RISE = 150, DOWN = 3.7;

export class PaperMotion {
  move: Move = 'claw';
  age = 0;
  round = 0;
  phase = 0;
  enabled = false;
  shadow = false;
  target: Point = { x:450, y:760 };
  from: Point = { x:450, y:250 };
  launch: Point = { x:450, y:250 };
  gap = 450;
  dir = 1;
  tailSet = false;
  /** 这一下冲着哪个方向抽，从正下方量起。 */
  private mark = 0;
  private crossed = false;
  /** 抽到底了，或者撞在石柱上，尾巴不再使劲。 */
  protected limp = false;
  /** 这一招打完紧跟着还有一招。 */
  private chained = false;
  // 预告末尾才扑下。着地后可以抓住，也可能提前被笔锋截停。
  reboundAt = 0;
  private aborted?:Point;
  get plunge() {
    if(!this.enabled||this.move!=='claw'||this.aborted) return 0;
    const fall=clamp((this.age-this.wind-this.warn+.59)/.59);
    const back=this.reboundAt?smooth((this.w.t-this.reboundAt-.1)/.84):0;
    return smooth(fall**1.6)*(1-back);
  }
  protected parry() {
    this.aborted={x:this.head.x,y:this.head.y};
    this.reboundAt=this.w.t;
    this.age=this.wind+this.warn;
    this.strike=1.04;
  }
  warn = 1.15;
  wind = 1.34;
  strike = 1.4;
  rest = 1.32;
  private c1: Point | null = null;
  private r1: Point | null = null;
  private heading = PI / 2;
  private speed = 0;
  private lastGoal: Point | null = null;
  tether: Tether | null = null;
  perch: Perch | null = null;
  drive: Drive | null = null;
  /** 招式表走到第几招。被打断的强制动作不占次序。 */
  private turn = 0;
  /** 收招从龙头实际停下的地方接着飞。 */
  private endAt: Point | null = null;
  /** 换动作时不改龙头当下的速度。新旧路线的差值留作余势，在几帧里消掉。 */
  private raw: Point | null = null;
  private out: Point = { x: 0, y: 0 };
  private vel: Point = { x: 0, y: 0 };
  private off: Point = { x: 0, y: 0 };
  private offV: Point = { x: 0, y: 0 };
  private stage = '';
  private turned = false;

  /** 扑咬走到哪：coil 后缩蓄力，fly 扑出，held 咬住后的秒数。 */
  get pounce(): { coil: number; fly: number; held: number } | null {
    if (!this.enabled || this.move !== 'bite' && this.move !== 'cloud' || !this.warning && !this.active) return null;
    if (this.warning) return { coil: smooth((this.age - this.wind) / this.warn), fly: 0, held: 0 };
    const q = this.progress / POUNCE;
    return { coil: 1, fly: smooth(clamp(q)) ** 1.25, held: Math.max(0, this.progress - POUNCE) * this.strike };
  }
  /** 龙身横向游动的幅度。缠在山上和拦路时收小，别把缝隙晃没。 */
  get sway() {
    if (this.perch) return this.perch.state === 'fall' ? 34 : 13;
    if (this.tether) return 20;
    if (this.drive) return this.drive.kind === 'reel' ? 38 : 20;
    if (this.move === 'wall') return 11;
    return this.pounce?.coil ? 25 + 19 * (1 - this.pounce.fly) * this.pounce.coil : 27;
  }
  protected findPeak(): Peak | undefined { return undefined; }
  protected seize(_peak: Peak) {}
  protected carry(_dy: number) {}
  protected leap(_peak: Peak) {}
  /** 盘紧了，柱子吃上劲。 */
  protected gripped(_peak: Peak) {}
  protected get current() { return 56; }
  /** 喷完火以后喘气的那几秒。 */
  get tired() { return this.enabled && this.move === 'roar' && this.age >= this.wind + this.warn + this.strike; }
  /** 挨了重击或撞了山，缓不过来的时候。 */
  get stunned() {
    return this.tired || this.perch?.state === 'fall' || !!this.tether?.stagger || !!this.drive && this.drive.kind !== 'chase';
  }

  constructor(readonly w: World, readonly head: Enemy, readonly bodies: Enemy[], readonly tail: Enemy) {}
  get clock() { return this.w.t; }
  protected get paceMul() { return (.84 + .16 * this.w.difficulty.intelligence) * TEMPO[this.phase]; }

  /** 龙爪钩住云梭：停下当前招式，进入锁链拉扯。 */
  hook(claw: Enemy, ship: Point) {
    // 开场钩住船时，第一招断路还没起手。松钩后从它接着打。
    if (this.age < this.wind) this.turn--;
    this.move = 'tether';
    this.age = 0;
    this.shadow = false;
    this.head.data.action = names.tether;
    this.tether = { claw, ship, anchor: { x: this.head.x, y: this.head.y }, stagger: 0, tension: 0 };
  }
  /** 打疼了：龙后仰趔趄，锁链脱爪（链由调用方剪断）。 */
  recoil() {
    if (!this.tether) return;
    this.tether.stagger = STAGGER_SECS;
    this.w.fx.shockwave(this.head.x, this.head.y, 185, 8, .5);
    this.w.fx.shake(0.2);
  }
  /** 锁链断开（拖走、龙爪被拆或阶段结束）：龙回到出招循环。 */
  unhook() {
    if (!this.tether || this.tether.stagger > 0) return;
    this.tether = null;
    this.age = 99;
  }
  get active() {
    return this.enabled && this.age >= this.wind + this.warn && this.age < this.wind + this.warn + this.strike;
  }
  get warning() {
    return this.enabled && this.age >= this.wind && this.age < this.wind + this.warn;
  }
  get progress() {
    return clamp((this.age - this.wind - this.warn) / this.strike);
  }

  begin(phase: number) {
    this.phase = phase;
    this.round = this.turn = 0;
    this.enabled = true;
    this.chained = false;
    this.shadow = false;
    this.tether = null;
    this.lastGoal = null;
    this.raw = null;
    this.off = { x: 0, y: 0 }; this.offV = { x: 0, y: 0 };
    this.start();
  }

  start(forced?: Move) {
    this.age = 0;
    this.shadow = false;
    const moveset = moves[this.phase];
    this.move = forced ?? moveset[this.turn++ % moveset.length];
    this.perch = null;
    this.drive = null;
    const peak = this.move === 'perch' ? this.findPeak() : undefined;
    if (this.move === 'perch' && !peak) this.move = 'brew';
    this.dir = this.round++ % 2 ? -1 : 1;
    this.tailSet = this.limp = this.crossed = false;
    this.aborted=undefined;
    this.reboundAt=0;
    // 连招：上一招没收完就转身，下一招接着来。
    this.wind = this.chained && strikes(this.move) ? 1.08 : 1.34;
    this.chained = strikes(this.move) && strikes(moveset[this.turn % moveset.length]);
    this.rest = this.chained ? .8 : 1.32;
    this.c1 = this.r1 = this.endAt = null;
    this.from = { x: this.head.x, y: this.head.y };
    this.gap = this.round % 2 ? 330 : 590;
    const p = this.w.player;
    this.target = {x:p.x, y:p.y};
    this.warn = this.paceMul * this.w.difficulty.warn * NOTICE[this.phase] * (this.move === 'tail' ? 1.35 : 1.06);
    if (this.move==='claw') this.warn=this.paceMul*this.w.difficulty.warn*NOTICE[this.phase]*1.64;
    this.launch =
      this.move === 'cloud'
        ? { x: this.target.x >= 450 ? 65 : 835, y: 1090 }
        : this.move === 'wall'
          ? { x: -130, y: 230 }
          : this.move === 'tail'
            ? { x: 450 - this.dir * 120, y: 500 }
            : this.move === 'brew'
              ? { x: 450, y: 345 }
              : this.move === 'roar'
                ? { x: clamp(this.head.x, 330, 570), y: 405 }
              : { x: clamp(this.target.x + (this.round % 2 ? -180 : 180), 160, 740), y: 318 };

    if (this.move === 'brew') this.warn = 0;
    if (this.move === 'roar') {
      this.wind = 2.15; this.rest = 2.6;
      this.warn = 1.95 * this.w.difficulty.warn;
      this.target = { x: this.launch.x, y: 1200 };
    }
    this.strike = this.move === 'wall' ? 2.72 : this.move === 'brew' ? this.phase >= 3 ? 1.5 : Infinity : this.move === 'roar' ? 1.8 :
      this.move === 'tail' ? 1.35 : this.move === 'claw' ? 3.25 : 1.42;
    this.head.data.action = names[this.move];
    if (peak) this.climb(peak);
  }

  tick(dt: number) {
    if (!this.enabled || dt <= 0) return;
    const h = this.head, last = this.raw, { out, vel, off, offV } = this;
    if (last) { h.x += last.x - out.x; h.y += last.y - out.y; }
    this.advance(dt);
    const stage = this.move + (this.drive?.kind ?? '') + (this.tether ? '-' + (this.tether.stagger > 0) : this.perch ? this.perch.state + (this.perch.state === 'climb' && this.clock - this.perch.at >= this.perch.approach)
      : this.warning ? '1' : this.active ? '2' : this.age < this.wind ? '0' : '3');
    const raw = { x: h.x, y: h.y };
    const now = last && { x: (raw.x - last.x) / dt, y: (raw.y - last.y) / dt };
    if (last && stage !== this.stage) {
      off.x = out.x + vel.x * dt - raw.x; off.y = out.y + vel.y * dt - raw.y;
      this.turned = true;
    } else {
      // 换招那一帧路线可能跳开，隔一帧才量得出新路线自己的速度。
      if (this.turned && now) { offV.x = vel.x - now.x; offV.y = vel.y - now.y; this.turned = false; }
      const w = 11, e = Math.exp(-w * dt);
      for (const k of ['x', 'y'] as const) {
        const c = offV[k] + w * off[k];
        off[k] = (off[k] + c * dt) * e; offV[k] = (offV[k] - w * c * dt) * e;
      }
    }
    this.stage = stage;
    h.x = raw.x + off.x; h.y = raw.y + off.y;
    if (last) { vel.x = (h.x - out.x) / dt; vel.y = (h.y - out.y) / dt; }
    this.raw = raw; out.x = h.x; out.y = h.y;
  }

  private advance(dt: number) {
    const h = this.head;
    if (this.drive) { this.driven(this.drive, dt); return; }
    if (this.perch && !this.tether) { this.cling(this.perch, dt); return; }
    if (!this.tether && this.age >= this.wind + this.warn + this.strike + this.rest) this.start();
    if (!this.tether) this.age += dt * this.paceMul;
    if (this.move === 'claw' && this.age < this.wind)
      this.target = {x:this.w.player.x, y:this.w.player.y};
    const t = this.age, p = this.progress;
    let pos: Point;
    if (this.move === 'roar' && t < this.wind) { this.wreathe(t / this.wind, dt); return; }
    const tether = this.tether;
    const ahead = (n: number): Point => ({ x: h.x - Math.sin(h.angle) * n, y: h.y + Math.cos(h.angle) * n });
    if (tether) pos = this.tetherGoal(tether, dt);
    else if (this.move==='claw' && (this.warning||this.active||!!this.reboundAt)) {
      // 锁住旧机位，先提肩蓄势，再让颈腰、肩和掌沿同一条曲线扑到落点。回身走外弧。
      this.dive(dt);
      return;
    }
    else if (t < this.wind) {
      // 各段首尾方向相接：先顺着龙头朝向飞出，到起手点时已经朝着出招方向，路线不原地折返。
      this.c1 ??= ahead(260);
      const lead = this.lead(),
        c2 = {
          x: this.launch.x - lead.x * (this.move === 'tail' ? 750 : 300),
          y: this.launch.y - lead.y * (this.move === 'tail' ? 750 : 300),
        };
      pos = cubic(this.from, this.c1, c2, this.launch, smooth(t / this.wind));
    } else if (t < this.wind + this.warn) pos = this.pounce ? this.lunge(this.pounce) : this.launch;
    else if (this.active) {
      if (this.pounce) pos = this.lunge(this.pounce);
      else if (this.move === 'wall') pos = { x: -130 + 1160 * p, y: 230 + 620 * p };
      else if (this.move === 'brew') {
        // 上半屏来回游，肚里的火一路往前走。
        const a = .85 * (t - this.wind);
        pos = { x: 450 + 215 * Math.sin(a), y: 345 + 62 * Math.sin(2 * a) };
      } else pos = this.launch;
    } else {
      // 收招顺着出招方向再飞一段，绕大弯回到画面上方。
      const end = this.endAt ??= { x: h.x, y: h.y };
      this.r1 ??= ahead(260);
      pos = cubic(
        end,
        this.r1,
        { x: this.round % 2 ? 40 : 860, y: Math.max(480, end.y + 180) },
        { x: this.round % 2 ? 230 : 670, y: 340 },
        smooth((t - this.wind - this.warn - this.strike) / this.rest),
      );
    }
    if (tether) {
      // 拉扯时龙头直接缓动到锚点，盯着被钩的云梭；不走转弯半径限制，慢速移动不会在原地打转。
      const k = 1 - Math.exp(-dt * 5),
        look = Math.atan2(tether.ship.y - h.y, tether.ship.x - h.x);
      h.x += (pos.x - h.x) * k;
      h.y += (pos.y - h.y) * k;
      this.heading = wrap(this.heading + wrap(look - this.heading) * (1 - Math.exp(-dt * 4)));
      this.lastGoal = { ...pos };
      this.speed = 0;
    } else if (this.move === 'roar' && t >= this.wind) {
      // 吸气时整颗头往后拔，喷出时被火顶得向前一冲。喷完耷拉下来喘气。
      const q=t-this.wind-this.warn-this.strike, slack=smooth(q/.6);
      const inhale=smooth((t-this.wind)/this.warn);
      this.heading+=wrap(PI/2+(q>0?.34*Math.sin(this.clock*2.6):.03*Math.sin(this.clock*31)*p)-this.heading)*(1-Math.exp(-dt*7));
      const thrust=(-74*inhale**1.6+118*smooth(p*11)*(1-.6*smooth(p*1.4)))*(1-slack)+96*slack;
      const k=1-Math.exp(-dt*(q>0?4:13));
      h.x+=(this.launch.x+22*Math.sin(this.clock*(q>0?1.7:2.7))-h.x)*k;
      h.y+=(this.launch.y+thrust-h.y)*k;
      this.lastGoal={x:h.x,y:h.y};
      this.speed=0;
    } else if ((this.move === 'bite' || this.move === 'cloud') && (this.warning || this.active)) {
      // 张口阶段先对准预警线，扑出后沿原线咬到警戒圈。不要让转向半径把扑击甩到圈外。
      const k = this.active ? 1 : 1 - Math.exp(-dt * 9), q = this.pounce!;
      h.x += (pos.x - h.x) * k;
      h.y += (pos.y - h.y) * k;
      this.heading = Math.atan2(this.target.y - this.launch.y, this.target.x - this.launch.x)
        + (q.held ? .42 * Math.sin(q.held * 19) * Math.exp(-q.held * 3.6) : .16 * Math.sin(this.clock * 4.2) * (1 - q.coil));
      this.lastGoal = pos;
      this.speed = 0;
    } else if (this.move === 'tail' && (this.warning || this.active)) {
      // 甩尾靠腰带动。蓄势时头往尾巴那侧拧，扫出时反向猛转，画出一小段弧线。
      const q = this.warning ? 0 : clamp(p / (WHIP * 1.2)), d = this.dir;
      const lean = this.warning ? .72 * smooth((t - this.wind) / this.warn) : .72 - 1.75 * smooth(q);
      // 起手先往上提一段，把身子拉直，再慢慢绷住。
      const go = this.warning ? 20 + 250 * (1 - smooth((t - this.wind) / this.warn * 1.2)) : 40 + 430 * Math.sin(PI * q);
      this.speed += (go - this.speed) * (1 - Math.exp(-dt * (this.warning ? 7 : 16)));
      this.heading += wrap(-PI / 2 + d * lean - this.heading) * (1 - Math.exp(-dt * (this.warning ? 9 : 17)));
      h.x += Math.cos(this.heading) * this.speed * dt;
      h.y += Math.sin(this.heading) * this.speed * dt;
      // 头留在血条下面，别拧出画外。
      const hold = 1 - Math.exp(-dt * 3.2);
      // 尾巴往一侧拧，头就让到另一侧，整条尾巴都留在画面里。
      h.x += (clamp(h.x, d > 0 ? 500 : 230, d > 0 ? 670 : 400) - h.x) * hold; h.y += (Math.max(h.y, 300) - h.y) * hold;
      this.lastGoal = { x: h.x, y: h.y };
    } else this.steer(pos, dt);
    const face = this.heading - PI / 2;
    h.angle += wrap(face - h.angle) * (1 - Math.exp(-dt * 10));
    if (tether?.stagger) {
      // 趔趄：龙头后仰，沿拉扯的反方向被顶开一小段，再缓缓回正。
      const k = Math.sin(clamp(1 - tether.stagger / STAGGER_SECS) * PI),
        away = wrap(Math.atan2(h.y - tether.ship.y, h.x - tether.ship.x));
      h.angle += 0.55 * k * (Math.cos(away) < 0 ? 1 : -1);
      h.x += Math.cos(away) * 180 * k * dt;
      h.y += Math.sin(away) * 180 * k * dt;
      tether.stagger -= dt;
      if (tether.stagger <= 0) {
        this.tether = null;
        this.age = 99;
      }
    }

    h.frame = (this.move === 'bite' || this.move === 'cloud' || this.move === 'roar') &&
      (this.warning || this.active) ? 2 : this.warning || this.tether ? 1 : 0;
    this.shadow = this.move === 'cloud' && t < this.wind + this.warn - .62;
  }
  /** 喷火前先绕自己盘一圈，头从圈心探出来。身子整条都在画面里，看得见火从尾巴烧到喉咙。 */
  private wreathe(q: number, dt: number) {
    const h = this.head, { launch: o, from } = this, d = this.dir, SPLIT = .34;
    const ring = (k: number): Point => {
      const a = -PI / 2 + d * (-7.4 * (1 - k)), r = 168 * (1 - smooth((k - .74) / .26));
      return { x: o.x + Math.cos(a) * r * 1.12, y: o.y - 34 * (1 - smooth((k - .74) / .26)) + Math.sin(a) * r * .8 };
    };
    this.c1 ??= { x: h.x - Math.sin(h.angle) * 190, y: h.y + Math.cos(h.angle) * 190 };
    const at = (k: number): Point => {
      if (k >= SPLIT) return ring((k - SPLIT) / (1 - SPLIT));
      const e = ring(0), n = ring(.03), l = Math.hypot(n.x - e.x, n.y - e.y) || 1;
      return cubic(from, this.c1!, { x: e.x - (n.x - e.x) / l * 190, y: e.y - (n.y - e.y) / l * 190 }, e, k / SPLIT);
    };
    const a = at(q), b = at(Math.min(1, q + .012));
    h.x = a.x; h.y = a.y;
    if (Math.hypot(b.x - a.x, b.y - a.y) > 1.5) this.heading = Math.atan2(b.y - a.y, b.x - a.x);
    h.angle += wrap(this.heading - PI / 2 - h.angle) * (1 - Math.exp(-dt * 15));
    h.frame = 1;
    this.speed = 0;
    this.lastGoal = { x: h.x, y: h.y };
  }

  /** 先沿来路缩成一张弓，再整条弹出去。咬住后带着余劲左右甩头。 */
  private lunge(q: { coil: number; fly: number; held: number }): Point {
    const end = this.finish(), d = this.lead(), back = COIL * q.coil ** 1.5;
    const from = { x: this.launch.x - d.x * back, y: this.launch.y - d.y * back };
    const at = mix(from, end, q.fly);
    const shake = q.held ? 25 * Math.sin(q.held * 19) * Math.exp(-q.held * 3.6) : 24 * Math.sin(this.clock * 4.2) * (1 - q.fly) * (1 - q.coil * .7);
    const through = q.held ? 24 * (1 - Math.exp(-q.held * 9)) - 46 * smooth(q.held * 1.3) : 0;
    return { x: at.x + d.x * through - d.y * shake, y: at.y + d.y * through + d.x * shake };
  }

  private climb(peak: Peak) {
    const h = this.head, dx = h.x - peak.x, dy = h.y - peak.y;
    // 顺着当前航向切入圆周，绕够一圈后停在朝玩家的南侧。
    const fly = { x: Math.cos(h.angle + PI / 2), y: Math.sin(h.angle + PI / 2) };
    const dir = dx * fly.y - dy * fly.x > 0 ? 1 : -1;
    const a0 = Math.atan2(dy, dx) + dir * .95;
    let turn = ((PI / 2 - a0) * dir % (2 * PI) + 2 * PI) % (2 * PI);
    if (turn < 4.6) turn += 2 * PI;
    this.wind = Infinity;
    this.perch = { peak, state: 'climb', at: this.clock, from: { x: h.x, y: h.y - peak.y }, way: fly, a0, dir, turn,
      approach: clamp(Math.hypot(dx, dy) / 640, .45, 1.3), level: TOP + RISE * turn / (2 * PI) };
    this.seize(peak);
  }

  get coiled(): Point | null {
    const p = this.perch;
    return p?.state === 'hold' ? { x: p.peak.x + p.from.x, y: p.peak.y + p.from.y } : null;
  }

  private cling(p: Perch, dt: number) {
    const h = this.head, { peak } = p, t = this.clock - p.at;
    if (p.state !== 'fall' && peak.brokenAt !== Infinity) {
      p.state = 'fall'; p.at = this.clock;
      p.from = { x: h.x, y: h.y };
      return;
    }
    h.frame = 0;
    if (p.state === 'climb') {
      this.carry(this.current * dt);
      const R = (a: number, wide: number, level: number): Point => ({ x: peak.x + Math.cos(a) * RING * wide, y: peak.y + level + Math.sin(a) * DEEP * wide });
      const entry = R(p.a0, 1.16, TOP + RISE * p.turn / (2 * PI)), tan = { x: -Math.sin(p.a0) * p.dir, y: Math.cos(p.a0) * p.dir };
      const spin = p.turn / 4.9;
      if (t < p.approach) {
        const from = { x: p.from.x, y: p.from.y + peak.y }, d = Math.hypot(entry.x - from.x, entry.y - from.y);
        const at = (q: number) => cubic(from, { x: from.x + p.way.x * d * .4, y: from.y + p.way.y * d * .4 },
          { x: entry.x - tan.x * d * .42, y: entry.y - tan.y * d * .42 }, entry, q);
        const q = t / p.approach, a = at(q), b = at(Math.min(1, q + .02));
        h.x = a.x; h.y = a.y;
        if (Math.hypot(b.x - a.x, b.y - a.y) > .5) this.heading = Math.atan2(b.y - a.y, b.x - a.x);
      } else {
        // 先借冲劲甩上去，越缠越紧，收在峰前时已经慢下来。
        const q = clamp((t - p.approach) / spin), a = p.a0 + p.dir * p.turn * (q + .38 * q * (1 - q)), s = R(a, 1.16 - .16 * q, p.level = TOP + RISE * p.turn / (2 * PI) * (1 - q) ** 2 * (1 - .38 * q) / (1 - q || 1));
        const go = Math.atan2(s.y - h.y, s.x - h.x);
        h.x = s.x; h.y = s.y;
        if (q < 1) this.heading = go;
        if (q >= 1) { p.state = 'hold'; p.at = this.clock; p.from = { x: h.x - peak.x, y: h.y - peak.y }; this.gripped(peak); }
      }
    } else if (p.state === 'hold') {
      this.carry(this.current * dt);
      // 伏在峰前盯着玩家，火在肚里养着，气息越来越重。
      const k = smooth(t / .5), pl = this.w.player, heave = Math.sin(this.clock * 3.8);
      const aim = clamp(Math.atan2(pl.y - h.y, pl.x - h.x), .5, PI - .5);
      this.heading += wrap(aim - this.heading) * (1 - Math.exp(-dt * 6));
      h.x = peak.x + p.from.x * (1 - k) + 30 * Math.sin(this.clock * 1.9) * k;
      h.y = peak.y + p.from.y * (1 - k) + (72 + 9 * heave) * k;
      h.frame = 1;
    } else {
      // 峰断了。先失重往下掉，再挣扎着稳住身子，这段时间龙首没有遮挡。
      const q = clamp(t / .75), sag = 1 - (1 - q) ** 2, hang = Math.exp(-t * 1.1);
      this.carry(150 * dt * (1 - q));
      h.x = p.from.x + 46 * Math.sin(t * 5.3) * hang;
      h.y = Math.min(760, p.from.y + 138 * sag + 14 * Math.sin(t * 8) * hang);
      this.heading += wrap(PI / 2 + .75 * Math.sin(t * 4.6) * hang - this.heading) * (1 - Math.exp(-dt * 9));
      if (t > DOWN) { this.start(); return; }
    }
    this.speed = 0;
    this.lastGoal = { x: h.x, y: h.y };
    h.angle += wrap(this.heading - PI / 2 - h.angle) * (1 - Math.exp(-dt * 16));
  }

  private driven(d: Drive, dt: number) {
    const h = this.head, t = this.clock - d.at;
    if (d.kind === 'chase') {
      // 头朝着珠子冲。脖子有转弯半径，珠子突然被吹走时它会冲过头再绕回来。
      const turn = wrap(Math.atan2(d.y - h.y, d.x - h.x) - this.heading), far = Math.hypot(d.x - h.x, d.y - h.y);
      this.heading += clamp(turn, -3.7 * dt, 3.7 * dt);
      const want = d.speed * (.35 + .65 * Math.max(0, Math.cos(turn))) * clamp(far / 90, .5);
      this.speed += (want - this.speed) * (1 - Math.exp(-dt * 7));
      h.x += Math.cos(this.heading) * this.speed * dt;
      h.y += Math.sin(this.heading) * this.speed * dt;
      h.frame = 2;
    } else if (t >= d.secs) { this.start(); return; }
    else {
      const stuck = d.kind === 'stuck', hang = Math.exp(-t * (stuck ? 1.6 : .8));
      // 撞山：头卡在石头里左右拔。挨打：疼得打滚，慢慢退回上半屏。
      const pull = stuck ? smooth((t - d.secs + .5) / .5) : 0, back = stuck ? 0 : smooth(t / 1.6);
      if (stuck) this.heading += .9 * Math.sin(t * 21) * hang * dt * 4;
      else this.heading += wrap(PI / 2 + .95 * Math.sin(t * 4.1) * (.35 + .65 * hang) - this.heading) * (1 - Math.exp(-dt * 7));
      const c = Math.cos(this.heading), s = Math.sin(this.heading), jerk = stuck ? 9 * Math.sin(t * 23) * hang : 0;
      const home = { x: clamp(d.x, 250, 650), y: clamp(d.y, 300, 390) };
      h.x = d.x + (home.x - d.x) * back - c * 60 * pull - s * jerk + (stuck ? 0 : 52 * Math.sin(t * 5.1) * hang);
      h.y = d.y + (home.y - d.y) * back - s * 60 * pull + c * jerk + (stuck ? 0 : 34 * Math.sin(t * 7.3) * hang);
      this.speed = 0;
      h.frame = stuck ? 1 : 2;
    }
    this.lastGoal = { x: h.x, y: h.y };
    h.angle += wrap(this.heading - PI / 2 - h.angle) * (1 - Math.exp(-dt * 14));
  }

  /** 丢开手上的招式，改由外力牵着走。 */
  protected force(kind: Drive['kind'], secs = Infinity) {
    const h = this.head;
    if (!this.drive) this.heading = h.angle + PI / 2;
    this.perch = null;
    this.shadow = false;
    this.move = 'driven';
    this.age = 0; this.wind = Infinity;
    this.head.data.action = names.driven;
    this.drive = { kind, secs, at: this.clock, x: h.x, y: h.y, speed: 300 };
  }

  private dive(dt:number) {
    const {head:h,launch:a,target,aborted}=this;
    const side=target.x>450?-1:1;
    const v=this.plunge;
    const aim={x:target.x+side*152,y:clamp(target.y-155,220,991)};
    let goal:Point;
    if (this.reboundAt) {
      // 扑空后先把余势送完。龙首始终沿弧线切向走，不能让下垂的颈骨原地折返。
      const from=aborted??aim;
      const turn=from.x<450?1:-1;
      const edge=clamp(from.x+turn*298,113,787);
      const fall=aborted?104:165;
      const rising={x:edge,y:Math.max(265,from.y-135)};
      const k=clamp((this.clock-this.reboundAt-.047)*this.paceMul/((aborted?1.04:1.14)+this.rest-.047));
      const q=k<.45?k/.45:(k-.45)/.55;
      const a=k<.45?from:rising;
      const c=k<.45?{x:from.x,y:from.y+fall}:{x:edge,y:Math.max(150,rising.y-270)};
      const d=k<.45?{x:edge,y:from.y+fall}:{x:edge-turn*139,y:155};
      const end=k<.45?rising:{x:450-turn*96,y:247};
      goal=cubic(a,c,d,end,q);
      const tip=cubic(a,c,d,end,q+.002);
      this.heading=Math.atan2(tip.y-goal.y,tip.x-goal.x);
    } else {
      const load=this.warning?Math.sin(Math.PI*clamp((this.age-this.wind)/(this.warn-.38))):0;
      goal=mix(a,aim,v);
      goal.y-=42*load;
      goal.x-=side*(load*28+59*Math.sin(v*PI));
      const look=Math.atan2(target.y-a.y,target.x-a.x);
      this.heading=look+wrap(PI*.5+.25*side-look)*v;
    }
    const align=this.warning && !v?1-Math.exp(-dt*11):1;
    h.x+=(goal.x-h.x)*align; h.y+=(goal.y-h.y)*align;
    h.angle+=wrap(this.heading-PI*.5-h.angle)*(1-Math.exp(-dt*(this.reboundAt?20:11)));
    this.speed=0;
    this.lastGoal=goal;
    h.frame=aborted && this.active?2:1;
  }

  /** 出招开头的飞行方向，起手前的路线按它收尾。 */
  private lead(): Point {
    const d =
      this.move === 'wall'
        ? { x: 1160, y: 620 }
        : this.move === 'brew'
          ? { x: 1, y: .55 }
          : this.move === 'roar'
            ? { x: 0, y: 1 }
          : this.move === 'tail'
            ? { x: 0, y: -1 }
            : { x: this.target.x - this.launch.x, y: this.target.y - this.launch.y };
    const l = Math.hypot(d.x, d.y) || 1;
    return { x: d.x / l, y: d.y / l };
  }
  /** 钩船时龙往外拖：慢速后退，链绷紧后被云梭拉回，两端位置互相影响。 */
  private tetherGoal(t: Tether, dt: number): Point {
    const a = t.anchor,
      away = Math.atan2(a.y - t.ship.y, a.x - t.ship.x),
      out = (t.stagger > 0 ? 0 : 58 * this.paceMul * (1 + 0.9 * Math.sin(this.clock * 4.5))) * dt,
      d = Math.hypot(t.claw.x - t.ship.x, t.claw.y - t.ship.y);
    t.tension = clamp((d - CHAIN_SLACK * 0.6) / (CHAIN_SLACK * 0.8));
    // 链绷紧后云梭的回挣把龙往回拽。
    const back = Math.max(0, d - CHAIN_SLACK) * 0.9 * dt;
    a.x += Math.cos(away) * (out - back) + Math.sin(this.clock * 1.3) * 18 * dt;
    a.y += Math.sin(away) * (out - back);
    // 龙爪挂在龙身上，龙身甩出画外时把锚点往回带，链不会拉到屏幕外。
    const push = Math.min(1, 4 * dt);
    a.x += (clamp(t.claw.x, 60, 840) - t.claw.x) * push;
    a.y += (clamp(t.claw.y, 60, 700) - t.claw.y) * push;
    // 吃力下沉、蜷身、向后拔，每次发力都传到爪尖。龙首留在能看清表情的位置。
    a.x = clamp(a.x, 181, 719);
    a.y = clamp(a.y, 227, 457);
    const strain=Math.sin(this.clock*3.25);
    const heave=(1+.4*t.tension)*strain*(t.stagger?0:38);
    return { x:a.x+heave*Math.cos(away), y:a.y+heave*Math.sin(away)+19*Math.cos(this.clock*3.25) };
  }
  /** 龙头追着招式路线飞：转弯半径不小于一节龙身，不原地掉头；路线上的急弯被绕成圆弧，龙身经过时不会对折。 */
  private steer(goal: Point, dt: number) {
    const h = this.head;
    if (!this.lastGoal) {
      this.heading = h.angle + PI / 2;
      this.speed = 0;
    }
    const last = this.lastGoal ?? goal;
    this.lastGoal = { ...goal };
    const gx = (goal.x - last.x) / dt,
      gy = (goal.y - last.y) / dt,
      vx = gx + (goal.x - h.x) * 6,
      vy = gy + (goal.y - h.y) * 6,
      want = Math.min(1500, Math.hypot(vx, vy));
    // 招式点停住、龙头已在附近：不再转向，顺着航向减速滑停；冲过了就停在原地，不倒退，龙身不会在停点对折。
    if (Math.hypot(gx, gy) < 80 && Math.hypot(goal.x - h.x, goal.y - h.y) < 120) {
      const dx = goal.x - h.x,
        dy = goal.y - h.y,
        along = dx * Math.cos(this.heading) + dy * Math.sin(this.heading);
      this.speed = Math.max(0, this.speed + clamp(Math.max(0, along) * 6 - this.speed, -4000 * dt, 1000 * dt));
      if (along > 0) {
        const r = Math.min(9, this.speed / 100);
        this.heading = wrap(this.heading + clamp(wrap(Math.atan2(dy, dx) - this.heading), -r * dt, r * dt));
      }
      h.x += Math.cos(this.heading) * this.speed * dt;
      h.y += Math.sin(this.heading) * this.speed * dt;
      return;
    }
    const turn = wrap(Math.atan2(vy, vx) - this.heading);
    this.speed += clamp(
      Math.max(want * (0.5 + 0.5 * Math.cos(turn)), Math.min(want, 240)) - this.speed,
      -3000 * dt,
      3000 * dt,
    );
    const rate = Math.min(8, this.speed / 138);
    this.heading = wrap(this.heading + clamp(turn, -rate * dt, rate * dt));
    h.x += Math.cos(this.heading) * this.speed * dt;
    h.y += Math.sin(this.heading) * this.speed * dt;
  }
  /** 龙尾横扫的发力：base 是抽击正对的方向，angle 是尾段相对它的摆角，lag 让越靠尾尖越落后，k 是尾段自己发力的刚度（越靠尾尖越大），0 表示撒手只剩惯性。 */
  tailDrive(): { base: number; angle: number; lag: number; k: number } | null {
    if (
      !this.enabled ||
      this.move !== 'tail' ||
      this.age < this.wind ||
      this.age >= this.wind + this.warn + this.strike
    )
      return null;
    // 正对玩家抽。绷住之前一直跟着人转，绷住以后就不改了。尾巴已经在哪一侧，就往哪一侧拧。
    const { o } = this.tailPivot(), p = this.w.player, t = this.tail, first = !this.tailSet;
    if (first || this.warning && this.age - this.wind < this.warn * .72) this.mark = clamp(Math.atan2(p.x - o.x, p.y - o.y), -.85, .85);
    if (first) {
      this.tailSet = true;
      this.dir = wrap(Math.atan2(t.x - o.x, t.y - o.y) - this.mark) < 0 ? 1 : -1;
    }
    const d = this.dir, base = this.mark;
    if (this.limp) return { base, angle: 0, lag: 0, k: 0 };
    if (this.warning) {
      // 越拧越慢，最后绷住不动，只剩尾巴发颤。
      const q = (this.age - this.wind) / this.warn, k = smooth(q * 1.2);
      const strain = q > .72 ? .03 * Math.sin(this.clock * 58) : 0;
      return { base, angle: -d * (1 + .5 * k + strain), lag: d * .6 * k, k: 8 + 34 * k };
    }
    // 腰先走，尾尖拖在后面，快到底时才甩过去。
    const q = clamp(this.progress / WHIP), snap = smooth((q - .5) / .5);
    return { base, angle: d * (-1.5 + 2.8 * q ** 1.6), lag: d * (.95 - 1.3 * snap), k: 700 };
  }
  /** 尾梢已经从玩家那个方向抽过去一大截，该砸下去了。每帧问一次。 */
  protected swept() {
    const { o } = this.tailPivot(), t = this.tail, past = this.dir * wrap(Math.atan2(t.x - o.x, t.y - o.y) - this.mark);
    // 翘过头时角度会绕回来，先等它真从正面经过。
    this.crossed ||= Math.abs(past) < .6;
    return this.progress > .55 || this.crossed && past > .9;
  }
  /** 甩尾支点：第 4 节龙身的入口关节；root 是支点处龙身往尾巴方向的延长线，从正下方量起。 */
  tailPivot() {
    const o = this.bodies[3].anchor('jointIn'),
      q = this.bodies[2].anchor('jointIn');
    return { o, root: Math.atan2(o.x - q.x, o.y - q.y) };
  }
  finish(): Point {
    if (this.move === 'bite' || this.move === 'cloud') {
      const d = Math.hypot(this.target.x-this.launch.x, this.target.y-this.launch.y);
      const reach = this.head.info.anchors.mouth[1] * this.head.scaleY;
      return mix(this.target, this.launch, Math.min(1,reach/(d||1)));
    }
    if (this.move === 'wall') return { x: 1030, y: 850 };
    return this.launch;
  }
}

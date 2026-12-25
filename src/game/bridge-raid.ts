import { BREAK_TIME, deckHeight, GRIP_TIME, HAUL_TIME, porterX, type BridgeLifeline, type BridgeWarning, type PorterRetreat } from '../art/rescue-bridge';
import { clamp, lerp, segDist2, smoothstep } from '../core/math';
import type { BridgeInk } from '../gl/river';
import type { Bullet } from './bullets';
import { BridgeReturn, drawBreach, drawEmbers, drawPinions } from './bridge-return';
import type { Enemy } from './enemy';
import { BANKS, DECK, rescueTrial } from './ink-trial';
import { sayLine } from '../stages/dialogue1';
import type { World } from './world';

const BUILD_TIME = .85, CROSS_TIME = 10;
const WINDUP = 1.25, FLIGHT = 1.75;
const CATCH_RANGE = 23, MIN_FLIGHT = .1;
const arrival = (i: number) => .74 + .11 * i;
const beastX = (t: number) => 450 + 59 * Math.sin(t * .87);
const beastY = (t: number) => 218 + 12 * Math.sin(t * 2.4);
const pawY = (t: number, i: number) => 69 + Math.sin(t * 4 + i * Math.PI) * 11;
const SLAM = 116;

// 桥面失足时重用第一笔的规则。既能从桥工往右岸拉，也能先抓住绳头，回身套住人。
function contacts(line: BridgeLifeline, pts: readonly number[]) {
  let hit = 0;
  for (let i = 0; i < pts.length && hit !== 3; i += 2) {
    const j = Math.max(0, i - 2);
    if (segDist2(line.x, line.y, pts[j], pts[j + 1], pts[i], pts[i + 1]) <= 51 ** 2) hit |= 1;
    if (segDist2(line.toX, line.toY, pts[j], pts[j + 1], pts[i], pts[i + 1]) <= 51 ** 2) hit |= 2;
  }
  return hit;
}

interface Attack extends BridgeWarning {
  source: Enemy;
  flight: number;
  launchX: number;
  launchY: number;
  y: number;
  track?: (b: Bullet) => void;
  // 只认触到这颗火球的那一笔。超时、取消、换笔都不可二次兜住同一球。
  pocket?: { stroke: readonly number[]; u: number; until: number; duration: number };
}

/** 蓄力和飞行共用同一条弹道。时间均为从当前帧起算的战斗秒数。 */
export interface FirePath {
  x0: number;
  y0: number;
  x: number;
  y: number;
  delay: number;
  flight: number;
}

/** 桥工、火球和玩家共用战斗时钟。护送途中仍然可以自由移动、收笔、开火和放大招。 */
export class BridgeRaid {
  readonly plan = rescueTrial('bridge');
  readonly beast: Enemy;
  private readonly eyes: Enemy;
  private readonly jaw: Enemy;
  private readonly paws: Enemy[] = [];
  private readonly pawSpan: number;
  readonly retreat: (PorterRetreat | undefined)[] = [];
  private landed = 0;
  private retryAt?: number;
  private draft?: { pen: readonly number[]; sample: number[]; frame: number };
  private calledAcross = false;
  private nextFan = Infinity;
  private nextAttack = Infinity;
  private sequence = 0;
  private leaving = 0;
  private rebound?: BridgeReturn;
  private exposedUntil = 0;
  private recoil = 0;
  private dive = 0;
  canSealFan = false;
  lifeline?: BridgeLifeline;
  private lineStroke?: readonly number[];
  attack?: Attack;
  done = false;

  constructor(private readonly w: World) {
    // 双炮的墨渍在低画质的休眠流场中会停留整个等候期，看起来像两枚悬空硬弹。
    w.r.fluid.clear();
    w.chapterPath.bridgeCrew = 0;
    const beast = this.beast = w.spawn({
      sprite: 'b_devourer', name: '吞桥兽', hp: 840, armor: .76, radius: 125,
      hits: [[0, 96, 39]], noCollide: true, score: 30000, drops: 'p',
    }, 450, -215);
    beast.phaseLock = true;
    const ornament = (name: string, mirror = false) => {
      const part = w.attach(beast, { sprite: 'b_devourer_' + name, hp: 1, invulnerable: true,
        noCollide: true, anim: name === 'whisker' ? 6 : 0 }, name, { mirror });
      part.data.decorative = true;
      return part;
    };
    this.eyes = ornament('glow');
    for (const mirror of [false, true]) {
      this.paws.push(w.attach(beast, { sprite: 'b_devourer_paw', hp: 170, radius: 74,
        drops: 'ink', score: 4500, noCollide: true }, 'paw', { mirror }));
      ornament('whisker', mirror);
    }
    this.pawSpan = Math.abs(this.paws[0].offX);
    this.jaw = ornament('jaw');
    // 桥还没接通时，吞桥兽只是悬在山口的影子。等待期间不受伤，也不瞄准桥工。
    beast.data.decorative = true;
    for (const paw of this.paws) paw.data.decorative = true;
  }

  get time() { return this.plan.elapsed; }
  get construction() { return clamp(this.plan.resolved / BUILD_TIME, 0, 1); }
  get crossing() { return clamp((this.plan.resolved - BUILD_TIME) / CROSS_TIME, 0, 1); }
  get alpha() { return clamp(Math.min(this.time * 4, (1.8 - this.leaving) * 2), 0, 1); }
  get ending() { return this.leaving > 0; }
  get waiting() { return !this.ending && this.plan.resolved < 0; }
  get openingStrike() {
    return this.waiting && !this.w.brush.active && !this.plan.attempts && this.time < .62;
  }
  get canAssist() { return this.waiting && (this.time >= 4 || this.plan.canAssist); }
  get withdrawIn() {
    // 按下就会重置试笔状态。独立记住真正拖笔或点灯的时刻，误点空白只给提示。
    const retry = this.retryAt !== undefined || this.w.returnTrip || this.w.testOptions?.checkpoint === 'RAID';
    return Math.max(0, (this.retryAt ?? 0) + (retry ? 30 : 16) - this.time);
  }
  get returning() { return !!this.rebound; }
  get returningWithWings() { return !!this.rebound?.wings; }
  get exposed() { return !this.beast.dead && !this.ending && this.time < this.exposedUntil; }
  get awaitingAttack() { return !this.beast.dead && Number.isFinite(this.nextAttack); }

  // 火球碰到笔迹时还要有足够路程停住。靠近桥面才落笔，或已错过一次，只能留墙。
  canCatch(path: FirePath, u: number) {
    if (this.attack?.pocket) return false;
    const distance = Math.max(1, Math.hypot(path.x - path.x0, path.y - path.y0));
    const contact = Math.max(0, u - CATCH_RANGE / distance);
    return (1 - contact) * path.flight > MIN_FLIGHT &&
      path.delay + contact * path.flight <= this.w.brush.holdBudget;
  }

  get firePath(): FirePath | undefined {
    const a = this.attack;
    if (!a) return;
    const ball = a.track && this.w.bullets.list.find(b => !b.dead && b.update === a.track);
    if (a.track && !ball) return;
    return {
      x0: ball?.x ?? a.launchX, y0: ball?.y ?? a.launchY, x: a.x, y: a.y,
      delay: Math.max(0, a.windup - a.elapsed), flight: a.flight - (ball?.age ?? 0),
    };
  }

  /** 正在画的这一笔、或已留下的墨墙，会在弹道的哪里接住火球。提示字和画面用同一个结果。 */
  aim(path: FirePath) {
    const { brush, riposte } = this.w;
    const wall = riposte.wallCrossing(path);
    const covered = Number.isFinite(wall);
    const preview = !covered && brush.active ? riposte.previewWall(brush.pts, path) : undefined;
    const u = covered ? wall : typeof preview === 'object' ? preview.u : undefined;
    return { covered, preview, meet: u === undefined ? undefined : {
      x: lerp(path.x0, path.x, u), y: lerp(path.y0, path.y, u), covered,
    } };
  }

  /** 横拦的示范落在剩余弹道的中点，与 Brush.penOrigin 的默认起笔处一致。 */
  private swipe(path: FirePath): BridgeInk['guide'] {
    const x = (path.x0 + path.x) / 2, y = (path.y0 + path.y) / 2;
    return { x0: clamp(x - 155, 20, 880), y0: y, x1: clamp(x + 155, 20, 880), y1: y, bow: 5, quick: true };
  }

  private ink(): BridgeInk {
    const { brush, real, mantra } = this.w, s = this.plan, a = this.attack, path = this.firePath;
    const writing = brush.active && this.waiting, reach = (i: 0 | 1) => writing && (s.ready || s.bank === i);
    const view: BridgeInk = {
      real, reduced: brush.reducedMotion, lit: [reach(0), reach(1)], settled: Math.max(0, s.resolved - BUILD_TIME),
      pen: writing ? { pts: brush.pts, ready: s.ready } : undefined,
    };
    if (this.waiting && !this.openingStrike && !brush.active && !mantra.cast) {
      view.guide = { x0: BANKS[0], y0: DECK, x1: BANKS[1], y1: DECK, bow: 36, quick: false };
    }
    if (a && path) {
      const aim = this.aim(path);
      view.meet = aim.meet;
      if (!aim.meet && !brush.active && !mantra.cast) view.guide = this.swipe(path);
      view.fire = {
        launchX: path.x0, launchY: path.y0, x: a.x, y: a.y, dx: a.x - a.launchX, dy: a.y - a.launchY,
        flying: !!a.track, travelled: Math.hypot(path.x0 - a.launchX, path.y0 - a.launchY),
        near: clamp(a.elapsed / (a.windup + a.flight), 0, 1), safe: a.ward === 'shield' || a.ward === 'caught',
        held: a.ward === 'caught' && a.pocket ? (a.pocket.until - this.time) / a.pocket.duration : undefined,
      };
    }
    return view;
  }

  private sealWindow() {
    const w = this.w;
    if (this.awaitingAttack || this.plan.resolved < 0 || this.beast.dead || this.exposed || w.riposte.hasWalls) return false;
    // 只在扇弹和护送都还剩至少一秒半时开始提示，之后保留到目标消失。
    const lead = this.canSealFan ? 0 : 1.5;
    if (BUILD_TIME + CROSS_TIME - this.plan.resolved < lead || (!w.brush.active && w.player.ink < w.progression.brushMods.minInk)) return false;
    let count = 0;
    for (const b of w.bullets.list) {
      if (b.dead || b.data.bridgeFan !== this.beast.id) continue;
      // 等上一排穿过题签，避免刚出现的文字被紫弹挖空。
      if (lead && Math.abs(b.x - 450) < 190 && b.y > 780 && b.y < 912) return false;
      const x = b.x + b.dx * b.speed * lead, y = b.y + b.dy * b.speed * lead;
      if (x > 45 && x < 855 && y < 805) count++;
    }
    return count >= 3;
  }

  tryBuild(pts: number[]) {
    const s = this.plan;
    if (s.resolved >= 0 || this.ending) return;
    s.inspect(this.w, pts);
    if (!s.ready) {
      s.attempts++;
      if (s.bank >= 0 || pts.some((x, i) => !(i % 2) && Math.hypot(x - pts[0], pts[i + 1] - pts[1]) >= 24)) {
        this.retryAt = this.time;
      }
      this.w.player.ink = 1;
      if (s.bank >= 0) {
        s.hint = '只点亮一岸，试着一笔连过两盏灯';
      } else s.hint = '从一盏灯起笔，拉到另一盏再松手';
      s.errorUntil = this.time + 1.8;
      return;
    }
    if (s.submit(this.w, pts)) {
      this.beast.data.decorative = false;
      for (const paw of this.paws) paw.data.decorative = false;
      // 第一人踏上桥再预警。桥笔的墨墙能接住紫弹，碰不到完整飞行后的火球。
      this.nextAttack = this.time + BUILD_TIME + .55;
      this.nextFan = this.time + .54;
    }
  }

  animate(dt: number) {
    const s = this.plan, e = this.beast, w = this.w;
    // 俯冲砸断旧桥后收手。落笔、求助和快速重试都可以从首帧接管，镜头随之让开。
    if (s.elapsed < BREAK_TIME && s.elapsed + dt >= BREAK_TIME && this.openingStrike) {
      w.sfx('boss:bridge_break');
      if (!w.brush.reducedMotion) {
        w.fx.impulse(0, 3.5);
        for (const x of [304, 596]) w.fx.burst(x, DECK, 15, 189, [1.46, .66, .18], .26);
      }
    }
    const splash = BREAK_TIME + .79;
    if (s.elapsed < splash && s.elapsed + dt >= splash && this.construction < .6) {
      w.sfx('boss:bridge_splash', { take: 1, vol: .55 });
    }
    s.elapsed += dt;
    if (s.resolved >= 0) {
      // 落笔和求助可能同帧。成桥时吃掉这次按键，避免缓冲带进护送扣掉一次泼墨。
      if (s.resolved === 0) this.w.input.consume('bomb');
      if (s.resolved < .38 && s.resolved + dt >= .38) this.w.sfx('roar');
      // 玩家第一时间成桥时，让开场的求救语音先说完。桥和桥工照常动。
      if (!this.calledAcross && s.resolved + dt >= BUILD_TIME && (this.time >= 2.26 || this.w.returnTrip)) {
        this.calledAcross = true;
        this.w.sfx('line:cross');
        this.w.say('小满', '着急', '快过桥！我来挡！', 1.9);
      }
      s.resolved += dt;
    }
    if (e.dead) return;
    const t = this.time;
    if (this.openingStrike && !w.brush.reducedMotion && t < BREAK_TIME + .11) {
      this.dive = smoothstep(0, BREAK_TIME, t);
    } else this.dive = Math.max(0, this.dive - dt * (this.waiting && !w.brush.active ? 2.5 : 7));
    const dive = this.dive;
    const a = this.attack, bite = a ? a.elapsed - a.windup : -2;
    const lift = clamp((bite + 1.04) / .89, 0, 1) * clamp(-bite / .15, 0, 1);
    const slam = clamp((bite + .15) / .15, 0, 1) * clamp(1 - bite / .4, 0, 1);
    e.x = lerp(beastX(t), 450, dive);
    this.recoil = Math.max(0, this.recoil - dt);
    const recoil = Math.sin(Math.min(1, (.61 - this.recoil) / .18) * Math.PI / 2) * this.recoil / .61;
    const emerge = clamp(s.resolved / 1.12, 0, 1);
    e.y = beastY(t) - 153 * Math.max(0, 1 - t) ** 2 - 280 * (1 - emerge) ** 3 - 72 * recoil
      - Math.pow(this.leaving, 2) * 240;
    e.y = lerp(e.y, 472, dive);
    e.alpha = .52 + .48 * Math.max(emerge, dive);
    for (const part of e.children) part.alpha = e.alpha;
    e.data.armorBroken = this.exposed;
    const open = clamp((this.exposedUntil - t) * 4, 0, 1);
    this.eyes.glow = .75 + 1.4 * lift + 1.7 * open + 1.3 * dive;
    this.jaw.offY = 126 + 39 * lift - 31 * slam + 34 * Math.max(0, 1 - Math.abs(s.resolved - .55) * 3)
      + 60 * open + 14 * recoil + dive * (53 - 68 * smoothstep(BREAK_TIME - .06, BREAK_TIME + .09, t));
    this.paws.forEach((paw, i) => {
      const active = a?.source === paw;
      const hot = active ? lift + slam : 0;
      paw.offX = (i ? 1 : -1) * lerp(this.pawSpan, 138, dive);
      paw.offY = lerp(pawY(t, i) + (active ? slam * SLAM - lift * 55 : 0), 177, dive);
      paw.offRot = (i ? 1 : -1) * (active ? .2 * slam - .23 * lift : .06 * Math.sin(t * 3) + .22 * dive);
      paw.tint[0] = 1 + hot * 1.1;
      paw.tint[1] = 1 - hot * .23;
      paw.tint[2] = 1 - hot * .46;
    });
  }

  // 只有主动拦截才进入回敬。清屏、泼墨、撞机都只会令攻击消失。
  returnFireball(b: Bullet): boolean {
    const a = this.attack, w = this.w;
    if (!a?.track || b.update !== a.track) return false;
    if (!this.canHit(a.source)) {
      b.dead = true;
      return false;
    }
    this.attack = undefined;
    w.brush.landed();
    const pocket = a.pocket, stroke = w.brush.released;
    const swing = pocket && pocket.stroke === stroke && this.time <= pocket.until
      ? (stroke[stroke.length - 2] < stroke[0] ? -1 : 1) : 0;
    this.rebound = new BridgeReturn(b, a.source, a.source === this.beast, swing);
    w.moves.hitstop(.05);
    w.sfx('counter_success', { pan: (b.x - 450) / 550 });
    w.fx.shockwave(b.x, b.y, 185, 8, .38);
    w.fx.burst(b.x, b.y, 26, 174, [.25, 2, 1.58], .38);
    w.fx.impulse(0, -5);
    return true;
  }

  private canHit(target: Enemy) {
    return !this.ending && !this.beast.dead && this.beast.hp > 0 && !this.beast.invulnerable &&
      !target.dead && target.hp > 0 && !target.invulnerable;
  }

  // 闭环收进的扇弹直奔口心。先到的一发撑开下颌，后续流星和主炮都吃破甲。
  openCore(seconds = 1.65) {
    const e = this.beast, w = this.w;
    if (!this.canHit(e)) return;
    if (!this.exposed) {
      const p = e.anchor('core');
      w.fx.burst(p.x, p.y, 19, 172, [2, 1.4, .34]);
      w.ui.popup(p.x, p.y - 80, '兽口破甲', 'chain');
    }
    this.exposedUntil = Math.max(this.exposedUntil, this.time + seconds);
    this.nextFan = Math.max(this.nextFan, this.exposedUntil);
    e.data.armorBroken = true;
  }

  private flyBack(dt: number, shot: BridgeReturn) {
    const source = shot.source, w = this.w;
    // 爪已被其它攻击拆掉时，回敬就此结束。绝不改追另一只爪或下一波敌人。
    if (this.canHit(source)) {
      shot.advance(dt, w, this.beast.id);
      if (shot.age < shot.duration) return;
      const x = shot.tx, y = shot.ty;
      this.recoil = .61;
      w.moves.hitstop(.083);
      w.fx.shockwave(x, y, 350, 14, .58);
      w.fx.burst(x, y, 40, 290, [2, 1.4, .36], .55);
      w.fx.impulse((x - 450) / 44, -12);
      w.sfx('thunder', { pan: (x - 450) / 520, vol: .88 });
      if (shot.mouth) this.openCore(2.35);
      else w.ui.popup(x, y - 82, '回敬 · 断爪', 'chain');
      w.damage(source, shot.mouth ? 245 : source.hp, x, y, true, 'ink');
      w.player.ink = Math.min(1, w.player.ink + .22);
      this.nextFan = Math.max(this.nextFan, this.time + 1.24);
    }
    this.rebound = undefined;
    this.scheduleNext(.56);
  }

  // 只在下一球仍能追上桥工时提示等待。预警当帧按实际经过的帧长复核一次。
  private target(delay: number) {
    const arrivalTime = this.plan.resolved + delay + (WINDUP + FLIGHT) * this.w.diff.warn;
    return [0, 1, 2].find(i => !this.retreat[i] && arrivalTime < BUILD_TIME + arrival(i) * CROSS_TIME);
  }

  private scheduleNext(delay: number) {
    this.nextAttack = this.target(delay) === undefined ? Infinity : this.time + delay;
  }

  private warn() {
    const w = this.w;
    const windup = WINDUP * w.diff.warn, flight = FLIGHT * w.diff.warn;
    const i = this.target(0);
    if (i === undefined) { this.nextAttack = Infinity; return; }
    const turn = [this.paws[0], this.beast, this.paws[1]][this.sequence++ % 3];
    const source = turn.dead ? this.beast : turn;
    // 预先按下砸到位时的爪尖算好弹道，抬爪与横移不再把已画好的交点带走。
    const at = this.time + windup;
    const launchX = beastX(at) + source.offX;
    const launchY = beastY(at) + 86 + (source === this.beast ? 0 : pawY(at, this.paws.indexOf(source)) + SLAM);
    const x = porterX(i, clamp((this.plan.resolved + windup + flight - BUILD_TIME) / CROSS_TIME, 0, 1));
    const y = deckHeight(this.plan.stroke, x) - 28;
    this.attack = { worker: i, source, windup, flight, elapsed: 0, launchX, launchY, x, y };
    w.fx.charge(launchX, launchY, 76, windup, [2.1, .2, .04]);
    w.sfx('laser_charge', { vol: 1.06, lead: windup, pan: (source.x - 450) / 575 });
  }

  private stumble(a: Attack) {
    const w = this.w;
    const back: PorterRetreat = { time: this.time, crossing: this.crossing };
    this.retreat[a.worker] = back;
    w.sfx('counter_fail');
    // 岸边的石台能站稳，桥工会直接沿桥折返。还在悬空木板上的人只能攀住桥沿。
    const x = porterX(a.worker, this.crossing);
    if (x >= BANKS[1]) {
      w.fx.explosion(a.x, a.y, 's', 'fire');
      w.ui.popup(clamp(a.x, 135, 765), a.y - 100, '桥工退回左岸', 'info');
      return;
    }
    const y = Math.min(DECK + 15, deckHeight(this.plan.stroke, x) - 17);
    this.lifeline = back.line = {
      worker: a.worker, x: x + 25, y, toX: 838, toY: y, until: this.time + GRIP_TIME, contacts: 0,
      tension: 0,
      get ready() { return this.contacts === 3; },
    };
    // 不把上一笔留墙当成这次救人。一笔横拉有足够的墨，场上的弹幕仍然正常移动。
    this.lineStroke = w.brush.released;
    w.player.ink = Math.max(w.player.ink, w.progression.brushMods.minInk);
    w.dramaSlow = Math.max(w.dramaSlow, 1.7);
    w.moves.hitstop(.06);
    if (!w.brush.reducedMotion) w.fx.impulse(-3, 4);
    w.fx.burst(a.x, a.y - 24, 16, 186, [1.9, .34, .06], .24);
  }

  private haul() {
    const line = this.lifeline, w = this.w;
    if (!line) return;
    const brush = w.brush;
    line.contacts = brush.active ? contacts(line, brush.pts) : 0;
    // 从任一端往另一端拖，绳子随笔锋拉紧。到期前拉过半程就多给一次收笔的时间。
    const reach = line.toX - line.x;
    const tip = brush.pts[brush.pts.length - 2];
    line.tension = line.ready ? 1 : !line.contacts || Math.abs(brush.pts[brush.pts.length - 1] - line.y) > 74
      ? 0 : clamp((line.contacts === 1 ? tip - line.x : line.toX - tip) / reach, 0, 1);
    if (!line.straining && line.tension >= .5 && this.time < line.until && line.until - this.time < .11) {
      line.straining = true;
      line.until += .18;
      this.nextAttack = Math.max(this.nextAttack, line.until + .04);
    }
    if (this.lineStroke !== brush.released && contacts(line, brush.released) === 3) {
      brush.landed();
      line.tension = 1;
      line.pulledAt = this.time;
      w.sfx('plank', { pan: .55 });
      w.fx.burst(line.x, line.y, 13, 97, [.26, 1.74, 1.26], .32);
      if (!brush.reducedMotion) w.fx.impulse(4, -2);
    } else if (this.time >= line.until) {
      w.ui.popup(line.x, line.y - 85, '桥工退回左岸', 'info');
    } else {
      this.lineStroke = brush.released;
      return;
    }
    this.lifeline = undefined;
    this.lineStroke = undefined;
  }

  // 提前留墙能稳稳挡下；按住横笔直到球压上来，趁湿翻笔，可以让回击沿笔势扫开扇弹。
  // 兜球只改变这颗球的位移，不暂停桥工、玩家或其余弹幕。错过收笔时机仍在原定时间落桥。
  private brace(a: Attack) {
    const path = this.firePath;
    if (!path) return;
    const { brush, riposte, fx } = this.w;
    const prev = a.ward;
    a.ward = undefined;
    if (Number.isFinite(riposte.wallCrossing(path))) a.ward = 'shield';
    else if (a.pocket && this.time < a.pocket.until && brush.pts === a.pocket.stroke) a.ward = 'caught';
    else if (brush.active) {
      const line = riposte.previewWall(brush.pts, path);
      if (typeof line === 'object' && line.ready) {
        a.ward = 'aim';
        const remaining = Math.hypot(path.x - path.x0, path.y - path.y0);
        if (a.track && remaining * line.u <= CATCH_RANGE && this.canCatch(path, line.u)) {
          const duration = Math.min(.24, path.flight * .47);
          a.pocket = { stroke: brush.pts, u: 1 - path.flight / a.flight, until: this.time + duration, duration };
          a.ward = 'caught';
          fx.burst(path.x0, path.y0, 12, 117, [.15, 1.95, 1.45], .22);
          if (!brush.reducedMotion) fx.impulse(0, 2.5);
        }
      }
    }
    if (prev !== a.ward) a.wardAt = a.elapsed;
  }

  private attackStep(dt: number, a: Attack) {
    const w = this.w;
    a.elapsed += dt;
    if (!this.canHit(a.source)) {
      if (a.source !== this.beast && a.source.hp <= 0) {
        w.ui.popup(clamp(a.source.x, 110, 790), a.source.y + 45, '断爪 · 解围', 'chain');
      }
    } else if (!a.track) {
      if (a.elapsed < a.windup) return;
      const x = a.launchX, y = a.launchY;
      // 以更新函数标识这次攻击，绝不跨帧持有池内可复用的弹体。
      a.track = b => {
        let u = Math.min(1, b.age / a.flight);
        const p = a.pocket;
        if (p) {
          if (w.brush.pts !== p.stroke || !w.brush.active) p.until = Math.min(this.time, p.until);
          u = lerp(p.u, u, smoothstep(p.until, p.until + p.duration, this.time));
        }
        b.x = lerp(x, a.x, u);
        b.y = lerp(y, a.y, u);
      };
      w.shoot(x, y, Math.atan2(a.y - y, a.x - x), 0,
        { shape: 'big', color: 'red', size: 28, update: a.track });
      w.sfx('laser_fire', { pan: (x - 450) / 600, vol: .86 });
      w.fx.impulse(0, 5);
      return;
    } else {
      const ball = w.bullets.list.find(b => !b.dead && b.update === a.track);
      if (ball && ball.age < a.flight) return;
      if (ball) {
        ball.dead = true;
        this.stumble(a);
      }
    }
    if (a.track) for (const b of w.bullets.list) if (b.update === a.track) b.dead = true;
    this.attack = undefined;
    this.scheduleNext(this.lifeline ? GRIP_TIME + .04 : .48);
  }

  tick(dt: number) {
    const w = this.w, s = this.plan, e = this.beast;
    if (this.ending) {
      this.leaving += dt;
      if (this.leaving >= 1.8) { w.remove(e); this.done = true; }
      return;
    }
    if (s.resolved < 0) {
      w.player.ink = Math.min(1, w.player.ink + dt * .08);
      if (w.brush.active) s.inspect(w, w.brush.pts);
      // X 的缓冲不得带到随后的战斗。
      const asked = w.input.pressed('bomb');
      if (asked) w.input.consume('bomb');
      if (!w.brush.active && ((this.canAssist && asked) || (w.debugAuto && this.time > 1.75))) {
        s.assisted = true;
        s.begin();
        this.tryBuild([235, DECK, 450, DECK - 42, 665, DECK]);
        w.ui.popup(450, 646, '老盾接桥', 'info');
      } else if (!w.brush.active && this.withdrawIn <= 0) {
        // 发呆不能代替玩家领赏，也不让不熟悉画笔的玩家卡在第一幕。
        for (let i = 0; i < 3; i++) this.retreat[i] = { time: this.time, crossing: 0 };
      }
    }
    if (this.rebound) this.flyBack(dt, this.rebound);
    if (!e.dead && e.hp <= 0) {
      for (const c of e.children) w.remove(c);
      w.kill(e);
      w.clearBullets(true);
      this.attack = undefined;
    }
    if (!e.dead && !this.returning && this.time >= this.nextFan) {
      const fan = w.fan(e.x, e.y + 96, Math.PI / 2 + Math.sin(this.time) * .15, 15, 1.55, 205,
        { color: 'violet', shape: 'petal', size: 11 });
      for (const b of fan) b.data.bridgeFan = e.id;
      this.nextFan += 2.45 / w.diff.aggression;
    }
    this.haul();
    if (this.attack) this.attackStep(dt, this.attack);
    else if (!e.dead && !this.returning && this.time >= this.nextAttack) this.warn();
    if (this.attack) this.brace(this.attack);
    this.canSealFan = this.sealWindow();
    for (let i = 0; i < 3; i++) {
      // 绳索只把人拉回队伍，仍要跟着自己的灯走到驿亭才能记分。
      const caught = this.retreat[i]?.line?.pulledAt;
      if (caught !== undefined && this.time - caught >= HAUL_TIME) this.retreat[i] = undefined;
      if (this.retreat[i] || (this.landed & (1 << i)) || this.crossing < arrival(i)) continue;
      this.landed |= 1 << i;
      w.chapterPath.bridgeCrew = this.landed;
      w.recordRescue();
      w.sfx('safe', { take: w.rescued, pan: .47 });
      const x = porterX(i, 1);
      w.fx.burst(x, DECK - 40, 21, 136, [2, 1.5, .46]);
      // 计分浮字一秒收起，避开交灯处，也让下一人的奖励能单独出现。
      if (w.returnTrip) w.ui.popup(670, DECK - 171, `第 ${w.rescued} 人上岸`, 'info');
      else w.ui.popup(670, DECK - 171, '上岸 +10,000', 'score');
    }
    if (this.crossing >= 1 || this.retreat.filter(Boolean).length === 3) {
      if (!w.returnTrip) sayLine(w, w.rescued === 3 ? 'M1-CLEAR' : 'M1-BACK');
      this.leaving = dt;
      this.attack = undefined;
      this.rebound = undefined;
      e.invulnerable = true;
      for (const c of e.children) c.invulnerable = true;
      w.clearBullets(false);
    }
  }

  draw() {
    const s = this.plan;
    // 路程抵达 100% 之后，第三个人仍有时间挂灯、回身招手。
    const { brush } = this.w;
    const preview = this.waiting && brush.active && s.bank >= 0;
    // 河面按战斗时间降频；运笔慢放时另外按真实时间采样，避免绳梯跳着追笔。
    if (preview) {
      const frame = Math.floor(this.w.real * 30);
      if (!this.draft || this.draft.pen !== brush.pts || (this.draft.frame !== frame && this.draft.sample.length !== brush.pts.length)) {
        this.draft = { pen: brush.pts, sample: brush.pts.slice(), frame };
      }
    } else this.draft = undefined;
    this.w.r.drawRiver({
      time: this.time, progress: this.construction, crossing: Math.max(0, (s.resolved - BUILD_TIME) / CROSS_TIME),
      stroke: this.draft?.sample ?? s.stroke, reverse: s.reverse, retreat: this.retreat, alpha: this.alpha,
      warning: this.attack, ink: this.ink(),
    });
    const a = this.attack;
    if (a) {
      const path = this.firePath;
      const reduced = this.w.brush.reducedMotion;
      if (a.ward === 'caught' && a.pocket && path) {
        const k = clamp(1 - (a.pocket.until - this.time) / a.pocket.duration, 0, 1);
        drawPinions(this.w.r, path.x0, path.y0, -Math.PI / 2, reduced ? 64 : 48 + 34 * Math.sin(Math.PI * k), k * 4, reduced);
      } else if (!a.track) {
        drawEmbers(this.w.r, a.source.x, a.source.y + 86, a.elapsed, a.elapsed / a.windup, reduced);
      }
    }
    this.rebound?.draw(this.w.r, brush.reducedMotion);
    if (this.exposed) {
      const p = this.beast.anchor('core');
      drawBreach(this.w.r, p.x, p.y, 54 + 5 * Math.sin(this.time * 12), this.time);
    }
  }
}

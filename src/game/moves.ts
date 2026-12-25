import { OPS } from '../core/ops';
import { DirectionBuffer, directionFromAxes, type Command } from '../core/commands';
import { clamp, segDist2 } from '../core/math';
import { RS } from '../gl/ribbons';
import { PLAY_H, PLAY_W, type InputState, type MoveId, type Settings, type WeaponColor } from '../types';
import type { Enemy } from './enemy';
import type { World } from './world';

export interface ActiveMove extends Command { id: MoveId; name: string; input: string; effect: string; cost: number; cooldown: number }

const GUARD: ActiveMove = { id: 'guard', name: '回墨护身', sequence: [2, 2, 8, 8], input: '↓ ↓ ↑ ↑', window: 1.4, cost: 0.18, cooldown: 6, effect: '提前 0.3 秒可接普通弹，接到才耗墨。擦弹后反弹返一半墨。躲开硬弹和激光' };
const CUT: ActiveMove = { id: 'cut', name: '一笔破阵', sequence: [2, 3, 6], input: '↓ ↘ →', window: 1.2, cost: 0.12, cooldown: 4, effect: '前方笔锋造成 55 点墨伤害，清开一条弹路' };

export const ACTIVE_MOVES: readonly ActiveMove[] = [
  GUARD,
  CUT,
  { id: 'dash', name: '飞身追击', sequence: [8, 6], input: '↑ →', window: 1.2, cost: 0.15, cooldown: 5, effect: '单键沿移动方向突进，未按方向或搓招时向前。短暂无敌，贴边受阻不耗墨' },
  { id: 'assist', name: '伙伴合击', sequence: [4, 2, 6], input: '← ↓ →', window: 1.2, cost: 0.25, cooldown: 10, effect: '伙伴追击主武器命中的敌人，停火时追击近敌。无人接敌不耗墨' },
  { id: 'counter', name: '回身反击', sequence: [2, 4], input: '↓ ←', window: 1.2, cost: 0.10, cooldown: 5, effect: '0.4 秒内拦一发普通敌弹，返出 45 点墨锋；硬弹与激光穿过' },
];

export function quickMoveFor(choice: Settings['quickMove'], device: InputState['device']) {
  const id = choice === 'auto' ? (device === 'touch' ? 'cut' : undefined) : choice;
  return id && ACTIVE_MOVES.find(m => m.id === id);
}

/** 按序列长度降序排列；同长度下三正交向跨度的 assist 优先于后缀重叠的 cut，消除 ←↙↓↘→ 歧义。 */
const SORTED_MOVES: readonly ActiveMove[] = [...ACTIVE_MOVES].sort((a, b) =>
  (b.sequence.length - a.sequence.length) || (a.id === 'assist' ? -1 : b.id === 'assist' ? 1 : 0),
);

interface Visual {
  id: MoveId; x: number; y: number; age: number; duration: number;
  color: WeaponColor; target: Enemy | null; endX: number; endY: number;
  angle: number;
  trail?: number[];
}
type Aim = Pick<InputState, 'axisX' | 'axisY'>;
interface Dash { left: number; traveled: number; dx: number; dy: number; visual: Visual }
interface Counter { left: number; angle: number }

const GUARD_RADIUS = 155;
const GUARD_LEAD = .3;
const EARLY_PRESS = .12;
/** 护身挡下之后，紧跟着飞进圈里的普通弹再化掉这么久。连发直线弹不会接着打中。 */
const GUARD_AFTER = .25;
const DASH_RANGE = 160;
const DASH_TIME = .18;
const DASH_GRACE = .12;
const dashWidth: number[] = [];
const arcScratch = new Float32Array(33 * 2);

export class MoveSystem {
  readonly buffer = new DirectionBuffer();
  quickChoice: Settings['quickMove'] = 'auto';
  private guardUntil = 0;
  private guardLead = 0;
  private guardFree = false;
  private queued?: { move: ActiveMove; aim?: Aim };
  private time = 0;
  private readonly readyAt = new Map<string, number>();
  private visuals: Visual[] = [];
  private dash: Dash | null = null;
  private counter: Counter | null = null;
  private stopLeft = 0;
  private resetSerial = -1;
  feedback = '';
  private feedbackLeft = 0;
  private awaitingAssist = false;
  total = 0;
  lastId = '';
  lastCleared = 0;
  lastHits = 0;
  lastDamage = 0;
  lastDistance = 0;

  constructor(readonly w: World) {}

  resetInput(): void {
    this.buffer.clear();
    this.guardLead = 0;
    this.guardFree = false;
    this.queued = undefined;
  }

  resetStage(): void {
    this.resetInput();
    this.readyAt.clear();
    this.guardUntil = 0;
    this.visuals.length = 0;
    this.dash = this.counter = null;
    this.stopLeft = 0;
    this.feedback = '';
    this.feedbackLeft = 0;
    this.w.r.moveTitles.clear();
  }

  resetRun(): void { this.resetStage(); this.total = 0; this.lastId = ''; }

  /** 世界整帧停顿 3–4 帧；输入窗口与题字使用真实时间，暂停不消费停顿。 */
  consumeHitstop(dt: number): boolean {
    if (this.stopLeft <= 0) return false;
    this.stopLeft = Math.max(0, this.stopLeft - dt);
    if (this.stopLeft < 1e-6) this.stopLeft = 0;
    return true;
  }

  get hitstopRemaining(): number { return this.stopLeft; }
  hitstop(seconds: number): void { this.stopLeft = Math.max(this.stopLeft, seconds); }
  /** 正在突进时的方向，机体据此摆成飞梭。 */
  get dashing(): { dx: number; dy: number; left: number } | null { return this.dash; }
  get counterRemaining(): number { return this.counter?.left ?? 0; }

  private get canUse(): boolean {
    const w = this.w;
    return w.player.alive && w.player.entering <= 0 && !w.player.deathbombT && !w.brush.active && !w.challengeState &&
      !w.trial && !w.inheriting && !w.awaitingSeal && !w.stageSealed && !w.transforming;
  }

  private commandMove(fallback: ActiveMove): ActiveMove {
    const move = SORTED_MOVES.find(m => this.buffer.matches(m, this.time));
    // 连推半圈是合击。向左躲弹、回中停顿后另起的 ↓↘→ 是破阵，不能多扣 13% 墨。
    if (move?.id === 'assist' && this.buffer.matches(CUT, this.time)) {
      const h = this.buffer.history;
      for (let i = h.length - 1; i > 0; i--) {
        if (h[i].direction !== 2) continue;
        if (h[i - 1].direction === 5 && h[i].time - h[i - 1].time > .12) return CUT;
        break;
      }
    }
    return move ?? fallback;
  }

  update(realDt: number, dt = realDt): void {
    const { input, player: p } = this.w;
    this.time += realDt;
    if (this.feedbackLeft > 0) {
      this.feedbackLeft = this.awaitingAssist && this.w.companions.assistReady
        ? 0 : Math.max(0, this.feedbackLeft - realDt);
      if (!this.feedbackLeft) this.feedback = '';
    }
    if (!p.alive || p.entering > 0) {
      this.dash = this.counter = null;
      this.guardUntil = 0;
      this.visuals.length = 0;
      this.stopLeft = 0;
    }

    // 闪身与正常飞行共用真实时间，顿帧时两者都停，慢放不会延长无敌。
    const flightDt = dt > 0 ? realDt : 0;
    let vw = 0;
    for (let i = 0; i < this.visuals.length; i++) {
      const v = this.visuals[i];
      v.age += v.id === 'dash' ? flightDt : dt;
      if (v.age < v.duration) this.visuals[vw++] = v;
    }
    this.visuals.length = vw;

    if (this.dash && flightDt) {
      const d = this.dash;
      d.left = Math.max(0, d.left - flightDt);
      const travel = DASH_RANGE * (1 - (d.left / DASH_TIME) ** 3), delta = travel - d.traveled;
      const x = p.x, y = p.y;
      p.x = clamp(x + d.dx * delta, 26, PLAY_W - 26);
      p.y = clamp(y + d.dy * delta, 50, PLAY_H - 36);
      this.lastDistance += Math.hypot(p.x - x, p.y - y);
      d.traveled = travel;
      p.invuln = Math.max(p.invuln, d.left + DASH_GRACE);
      // 飞行、贴边和转向都按实际位置留痕。突进结束后，余墨留在原处。
      const path = d.visual.trail!;
      if (Math.hypot(path[path.length - 2] - p.x, path[path.length - 1] - p.y) > 4) path.push(p.x, p.y);
      if (!d.left) this.dash = null;
    }
    if (this.counter) {
      this.counter.left -= dt;
      if (this.counter.left <= 0) {
        this.counter = null;
        this.w.audio.sfx('counter_fail', { vol: 0.45 });
      }
    }
    if (OPS.on) return;
    if (this.resetSerial !== input.resetSerial) {
      this.resetInput();
      this.resetSerial = input.resetSerial;
    }
    if (!this.canUse) {
      this.resetInput();
      this.counter = null;
      if (input.pressed('move') || input.pressed('guard')) this.say('出招暂不可用');
      return;
    }
    this.buffer.sample(directionFromAxes(input.axisX, input.axisY), this.time);
    // 护身可以略早按。等弹期间只有范围提示，反弹、耗墨、顿帧和冷却都在接到时结算。
    const press = input.pressed('move') || input.pressed('guard');
    if (this.guardLead > 0 && !press) {
      // 替身最后一瞬按下的免墨护身，等弹时免墨消失，不能改成付费。
      if (this.guardFree && !this.w.paperDecoy.freeMove) {
        this.resetInput();
        this.say('免墨已尽 · 未扣墨', true);
        return;
      }
      const guard = this.guardOpportunity;
      if (guard) {
        this.cast(GUARD, undefined, guard === 'refund');
        return;
      }
      this.guardLead -= realDt;
      if (this.guardLead < 1e-6) {
        this.guardLead = 0;
        this.say('未接到普通弹 · 不耗墨', true);
      }
      return;
    }
    if (!press && !this.queued) return;
    // 提前输入保留按下时的招式和朝向。冷却归零后只尝试一次，新的指令可随时覆盖。
    let move = this.queued?.move ?? GUARD;
    let aim = this.queued?.aim;
    if (press) {
      this.queued = undefined;
      this.guardLead = 0;
      move = GUARD;
      aim = undefined;
    }
    // E / L3 始终护身。闪避时刚好经过出招方向也不会误触突进。
    if (press && !input.pressed('guard')) {
      const key = input.movePick?.();
      const quick = quickMoveFor(key?.id ?? this.quickChoice, input.device);
      // 手柄和触屏的招式键兼管护身：弹到身边就反弹，否则出招。键盘仍由 E 单独护身。
      const both = input.device === 'touch' ? !!quick : input.device === 'gamepad' && this.quickChoice === 'auto';
      // 弹已到身边而护身还在冷却，这一下仍算护身，只提示冷却，不改放破阵去扣墨。
      const waiting = both && this.remaining(GUARD) > 1e-6 && !!this.incoming;
      if (!both || !this.guardOpportunity) {
        move = waiting && quick === CUT ? GUARD : quick ?? this.commandMove(both && !waiting ? CUT : GUARD);
      }
      // 搓招 ↑ → 的末方向只用于识别指令，沿用向前冲。单键则跟随按键或摇杆。
      if (quick?.id === 'dash') aim = key && (key.axisX || key.axisY) ? key : input;
    }
    const cd = this.remaining(move);
    if (cd > 1e-6) {
      if (cd > EARLY_PRESS) { this.say(`${move.name} · 冷却 ${cd.toFixed(1)} 秒`); return; }
      if (press && p.ink >= this.cost(move)) {
        this.queued = { move, aim: aim && { axisX: aim.axisX, axisY: aim.axisY } };
      } else if (press) this.say(`墨不足 · 需要 ${Math.round(move.cost * 100)}%`);
      return;
    }
    this.queued = undefined;
    if (move.id === 'assist' && !this.w.companions.canPursue()) { this.say('需赤燕或墨鸢'); return; }
    if (p.ink < this.cost(move)) { this.say(`墨不足 · 需要 ${Math.round(move.cost * 100)}%`); return; }
    const guard = move.id === 'guard' ? this.guardOpportunity : undefined;
    if (move.id === 'guard' && !guard) {
      this.resetInput();
      this.guardLead = GUARD_LEAD;
      this.guardFree = this.w.paperDecoy.freeMove;
      return;
    }
    // 由实际出手的伙伴演示追击、缚敌和护送，避免题字先报成功。
    if (move.id === 'assist' && !this.w.companions.supply(1)) {
      this.say(this.w.companions.canPursue(true) ? '先射中敌人' : '等伙伴归队');
      this.awaitingAssist = true;
      return;
    }

    this.cast(move, aim, guard === 'refund');
  }

  private cast(move: ActiveMove, aim?: Aim, refund = false): void {
    this.resetInput();
    if (move.id === 'dash' && !this.startDash(aim)) {
      this.say('已到边缘 · 换方向闪身');
      return;
    }
    if (this.w.paperDecoy.freeMove) this.w.paperDecoy.spendMove();
    else this.w.player.ink -= move.cost * (refund ? .5 : 1);
    this.readyAt.set(move.id, this.time + move.cooldown);
    this.execute(move);
    this.total++;
    this.lastId = move.id;
    if (refund) this.w.player.triggerFlare();
    this.say(refund ? '擦弹反击 · 返墨 9%' : `${move.name}！`, true);
  }

  private startDash(aim?: Aim): boolean {
    const p = this.w.player;
    const x = aim?.axisX ?? 0, y = aim?.axisY ?? 0;
    const length = Math.hypot(x, y);
    const dx = length ? x / length : 0, dy = length ? y / length : -1;
    const endX = clamp(p.x + dx * DASH_RANGE, 26, PLAY_W - 26);
    const endY = clamp(p.y + dy * DASH_RANGE, 50, PLAY_H - 36);
    // 连一个擦弹半径都挪不开时，既不扣墨、进冷却，也不能原地蹭无敌。
    if (Math.hypot(endX - p.x, endY - p.y) < p.grazeR) return false;
    const visual = this.addVisual('dash', DASH_TIME + DASH_GRACE);
    this.dash = { left: DASH_TIME, traveled: 0, dx, dy, visual };
    p.invuln = Math.max(p.invuln, DASH_TIME + DASH_GRACE);
    this.w.fx.impulse(dx * 7, dy * 7);
    return true;
  }

  private say(text: string, success = false): void {
    this.awaitingAssist = false;
    this.feedback = text;
    this.feedbackLeft = 1.8;
    if (!success) this.w.audio.sfx('menu_back');
  }

  private cost(m: ActiveMove): number { return this.w.paperDecoy.freeMove ? 0 : m.cost; }
  private remaining(m: ActiveMove): number {
    return this.w.paperDecoy.freeMove ? 0 : Math.max(0, (this.readyAt.get(m.id) ?? 0) - this.time);
  }

  /** 先躲过再回击。只奖励还在反弹范围内的擦弹，一次护身最多返还一半实付墨量。 */
  get guardOpportunity(): 'catch' | 'refund' | undefined {
    if (!this.canUse || this.w.player.ink < this.cost(GUARD) || this.remaining(GUARD) > 1e-6) return;
    return this.incoming;
  }

  /** 护身圈里有没有能接的普通弹。 */
  private get incoming(): 'catch' | 'refund' | undefined {
    const { player: p, bullets } = this.w;
    let nearby = false;
    for (const b of bullets.list) {
      if (b.dead || b.hard || b.warning || (b.x - p.x) ** 2 + (b.y - p.y) ** 2 >= (GUARD_RADIUS + b.radius) ** 2) continue;
      if (b.grazed && !this.w.paperDecoy.freeMove) return 'refund';
      nearby = true;
    }
    return nearby ? 'catch' : undefined;
  }

  get hud() {
    const baseOk = this.canUse;
    return {
      feedback: this.feedback,
      history: this.buffer.icons,
      quickId: quickMoveFor(this.quickChoice, this.w.input.device)?.id,
      guardPending: this.guardLead > 0,
      moves: ACTIVE_MOVES.map((m) => ({
        id: m.id, name: m.name, input: m.input, cost: this.cost(m), cooldown: this.remaining(m),
        available: baseOk && (m.id !== 'assist' || this.w.companions.assistReady),
      })),
    };
  }

  private addVisual(id: MoveId, duration: number, target: Enemy | null = null, endX = this.w.player.x, endY = this.w.player.y, angle = -Math.PI * 0.5): Visual {
    const p = this.w.player;
    const v: Visual = {
      id, x: p.x, y: p.y, age: 0, duration, color: p.weapon, target, endX, endY, angle,
      trail: id === 'dash' ? [p.x, p.y] : undefined,
    };
    this.visuals.push(v);
    return v;
  }

  private hurt(e: Enemy, amount: number, x = e.x, y = e.y): void {
    const hp = e.hp;
    this.w.damage(e, amount, x, y, true, 'ink');
    const dealt = Math.max(0, hp - e.hp);
    if (dealt > 0) { this.lastHits++; this.lastDamage += dealt; }
  }

  private execute(move: ActiveMove): void {
    const w = this.w, p = w.player, x = p.x, y = p.y;
    this.lastCleared = this.lastHits = this.lastDamage = this.lastDistance = 0;
    if (move.id === 'guard' || move.id === 'cut') {
      const isGuard = move.id === 'guard';
      const bl = w.bullets.list;
      for (let i = 0; i < bl.length; i++) {
        const b = bl[i];
        if (b.dead || b.hard) continue;
        const hit = isGuard
          ? (b.x - x) ** 2 + (b.y - y) ** 2 < (GUARD_RADIUS + b.radius) ** 2
          : segDist2(b.x, b.y, x, y - 25, x, y - 430) < (34 + b.radius) ** 2;
        if (hit) {
          if (isGuard) w.riposte.catch(b);
          else { b.dead = true; w.fx.gold(b.x, b.y); }
          this.lastCleared++;
        }
      }
      if (!isGuard) {
        const snap = w.enemies.slice();
        for (let i = 0; i < snap.length; i++) {
          const e = snap[i];
          if (w.targetable(e) && segDist2(e.x, e.y, x, y - 25, x, y - 430) < (34 + e.radius) ** 2) this.hurt(e, 55);
        }
        w.fx.impulse(0, -10);
      } else {
        this.guardUntil = this.time + GUARD_AFTER;
        w.fx.shockwave(x, y, 185, 8, 0.36);
      }
      this.addVisual(move.id, 0.65);
      w.fx.ink(x, y - 35, isGuard ? 100 : 45, 0.8);
    }
    if (move.id === 'counter') {
      this.counter = { left: 0.4, angle: -Math.PI * 0.5 };
    }
    // 突进出手就动，不先顿一下。
    if (move.id !== 'dash') this.stopLeft = Math.max(this.stopLeft, move.id === 'cut' ? 0.065 : 0.045);
    w.fx.shake(move.id === 'cut' ? 0.13 : 0.075);
    w.r.moveTitles.spawn(move.id, w.real, x, y);
    w.audio.sfx(`move:${move.id}`);
  }

  /** 敌弹推进之后、碰撞之前调用：只拦首次普通弹，不改硬弹与激光判定。 */
  interceptCounter(): void {
    const w = this.w, p = w.player, c = this.counter;
    if (!p.alive) return;
    const bl = w.bullets.list;
    if (this.time < this.guardUntil) {
      for (const b of bl) {
        if (b.dead || b.hard || b.warning || (b.x - p.x) ** 2 + (b.y - p.y) ** 2 >= (GUARD_RADIUS + b.radius) ** 2) continue;
        b.dead = true;
        w.fx.gold(b.x, b.y);
      }
    }
    if (!c) return;
    let nearest = null, bestD2 = Infinity;
    for (let i = 0; i < bl.length; i++) {
      const b = bl[i];
      if (b.dead || b.hard || b.warning) continue;
      const d2 = (b.x - p.x) ** 2 + (b.y - p.y) ** 2;
      if (d2 < bestD2) { bestD2 = d2; nearest = b; }
    }
    if (!nearest) return;
    c.angle = Math.atan2(nearest.y - p.y, nearest.x - p.x);
    const lim = 72 + nearest.radius;
    if (bestD2 > lim * lim) return;
    nearest.dead = true;
    this.lastCleared++;
    w.fx.gold(nearest.x, nearest.y);
    const target = w.nearestEnemy(p.x, p.y, PLAY_H);
    this.addVisual('counter', 0.38, target, target?.x ?? p.x, target?.y ?? Math.max(50, p.y - 340), c.angle);
    if (target) this.hurt(target, 45);
    this.counter = null;
    this.stopLeft = Math.max(this.stopLeft, 0.035);
    w.fx.shake(0.09);
    w.fx.impulse(-Math.cos(c.angle) * 6, -Math.sin(c.angle) * 6);
    w.fx.flash(0.1, [0.4, 1.0, 0.9]);
    w.audio.sfx('counter_success', { vol: 0.85 });
  }

  draw(): void {
    const r = this.w.r, p = this.w.player;
    for (let vi = 0; vi < this.visuals.length; vi++) {
      const v = this.visuals[vi];
      if (v.id === 'cut' || v.id === 'guard') { r.ribbonMid.move(v.id, v.x, v.y, v.age); continue; }
      const alpha = Math.min(1, (v.duration - v.age) / 0.18);
      if (v.id === 'dash') {
        const path = v.trail!;
        const n = path.length / 2;
        if (n < 2) continue;
        // 墨锋从起点收细，金线亮在机身这一端，避免残影看起来像另一架可操控的战机。
        for (let i = 0; i < n; i++) dashWidth[i] = alpha * (1 + 17 * Math.sin(i / n * Math.PI));
        r.ribbonMid.strip(path, dashWidth, RS.Calligraphy, .88, .27, .045, .82 * alpha);
        r.ribbonMid.strip(path, 8 * alpha, RS.Trail, 2.1, 1.5, .45, alpha);
      } else {
        const target = v.target && !v.target.dead ? v.target : null, tx = target?.x ?? v.endX, ty = target?.y ?? v.endY;
        const cr = v.color === 'blue' ? 0.1 : v.color === 'purple' ? 1.0 : 1.4;
        const cg = v.color === 'blue' ? 1.1 : v.color === 'purple' ? 0.25 : 0.18;
        const cb = v.color === 'blue' ? 0.85 : v.color === 'purple' ? 1.5 : 0.035;
        const fold = 1 - Math.pow(1 - Math.min(1, v.age / 0.08), 3);
        const pts: number[] = [], width: number[] = [];
        for (let j = 0; j <= 28; j++) {
          const t = j / 28, a = v.angle - 1.3 + t * 2.6;
          const ax = v.x + Math.cos(a) * 72, ay = v.y + Math.sin(a) * 72;
          pts.push(ax + (v.x + (tx - v.x) * t - ax) * fold, ay + (v.y + (ty - v.y) * t - ay) * fold);
          width.push((5 * (1 - fold) + 9 * fold * (1 - t)) * (1 - v.age / v.duration));
        }
        r.ribbonMid.strip(pts, width, RS.Calligraphy, cr, cg, cb, alpha);
      }
    }
    if (this.guardLead > 0) {
      for (let i = 0; i <= 32; i++) {
        const a = i * Math.PI / 16;
        arcScratch[i * 2] = p.x + Math.cos(a) * GUARD_RADIUS;
        arcScratch[i * 2 + 1] = p.y + Math.sin(a) * GUARD_RADIUS;
      }
      r.ribbonTop.strip(arcScratch, 4, RS.Wall, .18, 1.4, 1.2, .75);
    }
    if (this.counter) {
      for (let i = 0; i <= 32; i++) {
        const a = this.counter.angle - 1.3 + (i / 32) * 2.6;
        arcScratch[i * 2] = p.x + Math.cos(a) * 72;
        arcScratch[i * 2 + 1] = p.y + Math.sin(a) * 72;
      }
      r.ribbonMid.strip(arcScratch, 5, RS.InkHalo, 0.10, 0.32, 0.30, Math.min(1, this.counter.left / 0.1));
    }
  }
}

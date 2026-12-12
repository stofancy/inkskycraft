import { DirectionBuffer, directionFromAxes, type Command } from '../core/commands';
import { clamp, segDist2 } from '../core/math';
import { RS } from '../gl/ribbons';
import { PLAY_H, PLAY_W, type InputState, type MoveId, type Settings, type WeaponColor } from '../types';
import type { Enemy } from './enemy';
import type { World } from './world';

export interface ActiveMove extends Command { id: MoveId; name: string; input: string; effect: string; cost: number; cooldown: number }

const GUARD: ActiveMove = { id: 'guard', name: '回墨护身', sequence: [2, 2, 8, 8], input: '↓ ↓ ↑ ↑', window: 1.4, cost: 0.18, cooldown: 6, effect: '反弹身边普通弹，最多提前 0.3 秒按。接到才耗墨，硬弹与激光仍需躲避' };

export const ACTIVE_MOVES: readonly ActiveMove[] = [
  GUARD,
  { id: 'cut', name: '一笔破阵', sequence: [2, 3, 6], input: '↓ ↘ →', window: 1.2, cost: 0.12, cooldown: 4, effect: '前方笔锋造成 55 点墨伤害，清开一条弹路' },
  { id: 'dash', name: '飞身追击', sequence: [8, 6], input: '↑ →', window: 1.2, cost: 0.15, cooldown: 5, effect: '向前突进 160，短暂接触保护，保持移动与切色' },
  { id: 'assist', name: '伙伴合击', sequence: [4, 2, 6], input: '← ↓ →', window: 1.2, cost: 0.25, cooldown: 10, effect: '伙伴锁定同一目标，各执行一次追击、护送或牵制' },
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

interface Afterimage { x: number; y: number; age: number }
interface Visual {
  id: MoveId; x: number; y: number; age: number; duration: number;
  color: WeaponColor; target: Enemy | null; endX: number; endY: number;
  angle: number; origins: { x: number; y: number }[];
  ghosts?: Afterimage[];
}
interface Dash { left: number; traveled: number; visual: Visual }
interface Counter { left: number; angle: number }

const GUARD_RADIUS = 155;
const GUARD_LEAD = .3;
const arcScratch = new Float32Array(33 * 2);

export class MoveSystem {
  readonly buffer = new DirectionBuffer();
  quickChoice: Settings['quickMove'] = 'auto';
  private guardLead = 0;
  private time = 0;
  private readonly readyAt = new Map<string, number>();
  private visuals: Visual[] = [];
  private dash: Dash | null = null;
  private counter: Counter | null = null;
  private stopLeft = 0;
  private resetSerial = -1;
  feedback = '';
  private feedbackLeft = 0;
  total = 0;
  lastId = '';
  lastCleared = 0;
  lastHits = 0;
  lastDamage = 0;
  lastDistance = 0;

  constructor(readonly w: World) {}

  resetInput(): void { this.buffer.clear(); this.guardLead = 0; }

  resetStage(): void {
    this.resetInput();
    this.readyAt.clear();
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
  get counterRemaining(): number { return this.counter?.left ?? 0; }

  private hasActiveCompanion(): boolean {
    const c = this.w.companions;
    if (!c.team.length) return false;
    if (c.testSelection === null) return true;
    for (let i = 0; i < c.team.length; i++) if (c.testSelection.has(c.team[i].kind)) return true;
    return false;
  }

  update(realDt: number, dt = realDt): void {
    const { input, player: p } = this.w;
    this.time += realDt;
    if (this.feedbackLeft > 0) {
      this.feedbackLeft = Math.max(0, this.feedbackLeft - realDt);
      if (!this.feedbackLeft) this.feedback = '';
    }
    if (!p.alive || p.entering > 0) {
      this.dash = this.counter = null;
      this.visuals.length = 0;
      this.stopLeft = 0;
    }

    let vw = 0;
    for (let i = 0; i < this.visuals.length; i++) {
      const v = this.visuals[i];
      v.age += dt;
      if (v.ghosts) for (let j = 0; j < v.ghosts.length; j++) v.ghosts[j].age += dt;
      if (v.age < v.duration) this.visuals[vw++] = v;
    }
    this.visuals.length = vw;

    if (this.dash) {
      const d = this.dash;
      d.left = Math.max(0, d.left - dt);
      const travel = 160 * (1 - Math.pow(d.left / 0.18, 3)), delta = travel - d.traveled, old = p.y;
      p.y = clamp(p.y - delta, 50, PLAY_H - 36);
      this.lastDistance += old - p.y;
      d.traveled = travel;
      p.invuln = Math.max(p.invuln, d.left + 0.025);
      // 采集真实位移轨迹作为残影队列
      const g = d.visual.ghosts!;
      if (delta > 0.5 && (g.length === 0 || (g[g.length - 1].x - p.x) ** 2 + (g[g.length - 1].y - p.y) ** 2 > 400)) {
        g.push({ x: p.x, y: p.y, age: 0 });
        if (g.length > 6) g.shift();
      }
      if (!d.left) this.dash = null;
    }
    if (this.counter) {
      this.counter.left -= dt;
      if (this.counter.left <= 0) {
        this.counter = null;
        this.w.audio.sfx('counter_fail', { vol: 0.45 });
      }
    }
    if (this.resetSerial !== input.resetSerial) {
      this.resetInput();
      this.resetSerial = input.resetSerial;
    }
    if (!p.alive || p.entering > 0 || this.w.brush.active || this.w.challengeState || this.w.trial) {
      this.resetInput();
      this.counter = null;
      if (input.pressed('move') || input.pressed('guard')) this.say('出招暂不可用');
      return;
    }
    this.buffer.sample(directionFromAxes(input.axisX, input.axisY), this.time);
    // 护身可以略早按。等弹期间只有范围提示，反弹、耗墨、顿帧和冷却都在接到时结算。
    if (this.guardLead > 0 && !input.pressed('move')) {
      if (this.guardInRange) {
        this.cast(GUARD);
        return;
      }
      this.guardLead -= realDt;
      if (this.guardLead < 1e-6) {
        this.guardLead = 0;
        this.say('未接到普通弹 · 不耗墨', true);
      }
      return;
    }
    // E / L3 始终护身。闪避时刚好经过出招方向也不会误触突进。
    let move = GUARD;
    if (!input.pressed('guard')) {
      if (!input.pressed('move')) return;
      // 选定单键出招后，躲弹时的方向变化不参与匹配。消耗、冷却与护身优先级共用。
      move = quickMoveFor(this.quickChoice, input.device) ?? SORTED_MOVES.find(m => this.buffer.matches(m, this.time)) ?? GUARD;
    }
    const cd = this.remaining(move);
    if (cd > 0) { this.say(`${move.name} · 冷却 ${cd.toFixed(1)} 秒`); return; }
    if (move.id === 'assist' && !this.hasActiveCompanion()) { this.say('没有出战伙伴'); return; }
    if (p.ink < move.cost) { this.say(`墨不足 · 需要 ${Math.round(move.cost * 100)}%`); return; }
    if (move.id === 'guard' && !this.guardInRange) {
      this.resetInput();
      this.guardLead = GUARD_LEAD;
      return;
    }
    // 招式扣墨前先确认至少一位能出手。满墨时算盘也不能单靠本次扣墨触发回墨。
    if (move.id === 'assist' && !this.w.companions.supply(1)) {
      this.say('伙伴未出手 · 靠近敌人再试');
      return;
    }

    this.cast(move);
  }

  private cast(move: ActiveMove): void {
    this.resetInput();
    this.w.player.ink -= move.cost;
    this.readyAt.set(move.id, this.time + move.cooldown);
    this.execute(move);
    this.total++;
    this.lastId = move.id;
    this.say(`${move.name}！`, true);
  }

  private say(text: string, success = false): void {
    this.feedback = text;
    this.feedbackLeft = 1.8;
    if (!success) this.w.audio.sfx('menu_back');
  }

  private remaining(m: ActiveMove): number { return Math.max(0, (this.readyAt.get(m.id) ?? 0) - this.time); }

  private target(): Enemy | null {
    const w = this.w, last = w.lastWeaponTarget;
    if (last && w.targetable(last)) return last;
    for (let i = 0; i < w.enemies.length; i++) {
      const e = w.enemies[i];
      if (w.targetable(e) && w.companions.isMarked(e)) return e;
    }
    return w.nearestEnemy(w.player.x, w.player.y, PLAY_H);
  }

  get guardInRange(): boolean {
    const { player: p, bullets, brush, trial, challengeState } = this.w;
    if (trial || challengeState || brush.active || !p.alive || p.entering > 0 ||
        p.ink < GUARD.cost || this.remaining(GUARD) > 0) return false;
    for (const b of bullets.list) {
      if (!b.dead && !b.hard && (b.x - p.x) ** 2 + (b.y - p.y) ** 2 < (GUARD_RADIUS + b.radius) ** 2) return true;
    }
    return false;
  }

  get hud() {
    const p = this.w.player;
    const baseOk = p.alive && p.entering <= 0 && !this.w.brush.active && !this.w.challengeState && !this.w.trial;
    const hasComp = this.hasActiveCompanion();
    return {
      feedback: this.feedback,
      history: this.buffer.icons,
      quickId: quickMoveFor(this.quickChoice, this.w.input.device)?.id,
      guardPending: this.guardLead > 0,
      moves: ACTIVE_MOVES.map((m) => ({
        id: m.id, name: m.name, input: m.input, cost: m.cost, cooldown: this.remaining(m),
        available: baseOk && (m.id !== 'assist' || hasComp),
      })),
    };
  }

  private addVisual(id: MoveId, duration: number, target: Enemy | null = null, endX = this.w.player.x, endY = this.w.player.y, angle = -Math.PI * 0.5): Visual {
    const p = this.w.player;
    const v: Visual = {
      id, x: p.x, y: p.y, age: 0, duration, color: p.weapon, target, endX, endY, angle,
      origins: this.w.companions.team.map((s) => ({ x: s.x, y: s.y })),
      ghosts: id === 'dash' ? [{ x: p.x, y: p.y, age: 0 }] : undefined,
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
        w.fx.shockwave(x, y, 185, 8, 0.36);
      }
      this.addVisual(move.id, 0.65);
      w.fx.ink(x, y - 35, isGuard ? 100 : 45, 0.8);
    }
    if (move.id === 'dash') {
      const vis = this.addVisual('dash', 0.55);
      this.dash = { left: 0.18, traveled: 0, visual: vis };
      p.invuln = Math.max(p.invuln, 0.22);
      w.fx.impulse(0, -7);
    }
    if (move.id === 'assist') this.addVisual('assist', 1.05, this.target());
    if (move.id === 'counter') {
      this.counter = { left: 0.4, angle: -Math.PI * 0.5 };
    }
    this.stopLeft = Math.max(this.stopLeft, move.id === 'cut' ? 0.065 : 0.045);
    w.fx.shake(move.id === 'cut' ? 0.13 : 0.075);
    w.r.moveTitles.spawn(move.id, w.real, x, y);
    w.audio.sfx(`move:${move.id}`);
  }

  /** 敌弹推进之后、碰撞之前调用：只拦首次普通弹，不改硬弹与激光判定。 */
  interceptCounter(): void {
    const w = this.w, p = w.player, c = this.counter;
    if (!c || !p.alive) return;
    let nearest = null, bestD2 = Infinity;
    const bl = w.bullets.list;
    for (let i = 0; i < bl.length; i++) {
      const b = bl[i];
      if (b.dead || b.hard) continue;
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
        const endX = p.x, endY = p.y;
        r.ribbonMid.strip([v.x, v.y + 12, (v.x + endX) * 0.5, (v.y + endY) * 0.5 + 20, endX, endY + 25], [2, 14, 4], RS.Trail, 1.8, 1.05, 0.2, alpha * 0.6);
        const ghosts = v.ghosts;
        if (ghosts) {
          for (let gi = 0; gi < ghosts.length; gi++) {
            const g = ghosts[gi];
            const ga = Math.max(0, 1 - g.age / 0.35) * alpha * 0.34;
            if (ga > 0.02) {
              const s = 0.78 + 0.16 * (gi / Math.max(1, ghosts.length));
              r.air.push(p.sprite, g.x, g.y, 0, s, s, 0, 0.35, 0.45, 1.5, 1.15, 0.5, ga);
            }
          }
        }
      } else if (v.id === 'assist') {
        const target = v.target && !v.target.dead ? v.target : null, tx = target?.x ?? v.x, ty = target?.y ?? v.y - 110;
        const u = clamp((v.age - 0.12) / 0.45, 0, 1);
        const cr = v.color === 'blue' ? 0.12 : v.color === 'purple' ? 1.1 : 1.8;
        const cg = v.color === 'blue' ? 1.25 : v.color === 'purple' ? 0.3 : 0.35;
        const cb = v.color === 'blue' ? 0.9 : v.color === 'purple' ? 1.7 : 0.1;
        for (let i = 0; i < v.origins.length; i++) {
          const o = v.origins[i];
          const pts: number[] = [], width: number[] = [];
          const a = (i - 1) * 1.4, ca = Math.cos(a) * 90, sa = Math.sin(a) * 50;
          for (let j = 0; j <= 20; j++) {
            const t = (j / 20) * u, st = Math.sin(t * Math.PI);
            pts.push(o.x + (tx - o.x) * t + st * ca, o.y + (ty - o.y) * t + st * sa);
            width.push(4 * Math.sin((j / 20) * Math.PI) + 1);
          }
          r.ribbonMid.strip(pts, width, RS.InkTrail, cr, cg, cb, alpha * 0.65);
        }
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

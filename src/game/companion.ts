import { companionSprites } from '../art/sprites_companions';
import { SpritePlayback } from '../art/playback';
import type { Renderer } from '../gl/renderer';
import { RS } from '../gl/ribbons';
import { clamp, segDist2 } from '../core/math';
import { CURVES } from '../ui/motion';
import type { Enemy } from './enemy';
import { type CombatWorld, Progression } from './progression';

export type CompanionKind = 'chiyan' | 'laodun' | 'moyuan' | 'suanpan';
export interface CompanionState {
  kind: CompanionKind; name: string; role: string; level: number; xp: number;
  x: number; y: number; cooldown: number; active: number; effective: number; count: number;
}
export const COMPANION_UPGRADES = {
  chiyan: ['目标消失时改追一次', '折返时再斩一敌'],
  laodun: ['展开侧盾拦截侧弹', '首挡反击附近一敌'],
  moyuan: ['击破后转移余下标记', '再缚近旁一敌'],
  suanpan: ['追加算珠再补 4% 墨', '送墨后 3 秒内收笔再返 4% 墨'],
} as const;

/** 距离使用 900×1200 逻辑像素，时间使用游戏秒。 */
export const COMPANION_RULES = {
  chiyan: { range: 520, preview: 0.45, strike: 0.55, return: 0.4, cooldown: 3.5, damage: 18, returnDamage: 12 },
  laodun: { range: 190, halfWidth: 84, thickness: 12, duration: 2.8, cooldown: 6, capacity: 6, side: 76, counter: 12 },
  moyuan: { range: 520, duration: 3, cooldown: 6, speedScale: 0.55, damageScale: 1.18, link: 220 },
  suanpan: { startInk: 0.4, stopInk: 0.5, travel: 0.6, duration: 3, cooldown: 8, ink: 0.08, extra: 0.04 },
} as const;

const OFFSETS: readonly (readonly [number, number])[] = [[0, -88], [-82, -15], [82, -45], [0, 82]];
const FRONT_OFFSETS: readonly (readonly [number, number])[] = [[0, -130], [-90, 10], [90, -110], [0, 90]];
const WINGS_OFFSETS: readonly (readonly [number, number])[] = [[0, -80], [-110, -35], [0, -145], [110, -35]];
/** 四位伙伴差异化二阶阻尼弹簧参数 [刚度 k, 阻尼 c]：赤燕敏捷、老盾沉稳、墨鸢飘逸、算盘轻跳。 */
const SPRING: readonly (readonly [number, number])[] = [
  [165, 19],
  [95, 16],
  [115, 15],
  [145, 16],
];

interface Dash {
  target: Enemy; t: number; startX: number; startY: number; endX: number; endY: number;
  hit: boolean; power: number; bow?: number; rush?: boolean; redirected?: boolean; returned?: boolean;
}
interface Absorb { x: number; y: number; t: number; counter?: { x: number; y: number } }
interface Beads { t: number; delivered: boolean; extra?: boolean; stroke?: readonly number[] }

export class CompanionSystem {
  testSelection: Set<CompanionKind> | null = null;
  setTestSelection(kinds: readonly CompanionKind[] | null): void {
    this.testSelection = kinds === null ? null : new Set(kinds.slice(0, 2));
    this.resetStage();
  }

  readonly team: CompanionState[] = [
    { kind: 'chiyan', name: '赤燕', role: '追击', level: 1, xp: 0, x: 0, y: 0, cooldown: 0.8, active: 0, effective: 0, count: 0 },
    { kind: 'laodun', name: '老盾', role: '挡弹', level: 1, xp: 0, x: 0, y: 0, cooldown: 0, active: 0, effective: 0, count: 0 },
    { kind: 'moyuan', name: '墨鸢', role: '缚敌', level: 1, xp: 0, x: 0, y: 0, cooldown: 2, active: 0, effective: 0, count: 0 },
    { kind: 'suanpan', name: '算盘', role: '回墨', level: 1, xp: 0, x: 0, y: 0, cooldown: 3, active: 0, effective: 0, count: 0 },
  ];

  private vx = [0, 0, 0, 0];
  private vy = [0, 0, 0, 0];
  private voiceCd = 0;
  private dash: Dash | null = null;
  private marked = new Map<Enemy, number>();
  private relay: Enemy | null = null;
  private absorptions: Absorb[] = [];
  private beads: Beads | null = null;
  private piloting = 0;
  private notices: string[] = [];
  private noticeCd = 0;
  private formation = '';
  private animations = new Map<CompanionKind, SpritePlayback>();
  readonly stats = { damage: 0, blocked: 0, bound: 0, ink: 0 };

  constructor(readonly w: CombatWorld, readonly progression: Progression) {
    this.resetStage();
  }

  resetRun(): void {
    this.testSelection = null;
    for (let i = 0; i < this.team.length; i++) {
      this.team[i].level = 1;
      this.team[i].xp = this.team[i].effective = 0;
    }
    this.stats.damage = this.stats.blocked = this.stats.bound = this.stats.ink = 0;
    this.resetStage();
  }

  resetStage(): void {
    this.clearEffects();
    this.notices.length = 0;
    this.noticeCd = 0;
    this.formation = '';
    this.voiceCd = 0;
    this.animations.clear();
    for (let i = 0; i < this.team.length; i++) {
      const s = this.team[i];
      const def = companionSprites.find((d) => d.id === `companion_${s.kind}`)!;
      this.animations.set(s.kind, new SpritePlayback(def.sheet ?? { count: def.frames ?? 1, fps: 12, mode: 'loop' }));
      this.vx[i] = this.vy[i] = 0;
      if (this.testSelection !== null && !this.testSelection.has(s.kind)) continue;
      s.x = this.w.player.x + OFFSETS[i][0];
      s.y = this.w.player.y + OFFSETS[i][1];
      s.active = 0;
      s.count = 0;
      s.cooldown = [0.8, 0, 2, 3][i];
    }
  }

  private clearEffects(): void {
    for (const e of this.marked.keys()) e.companionSpeed = 1;
    this.marked.clear();
    this.relay = null;
    this.piloting = 0;
    this.dash = null;
    this.beads = null;
    this.absorptions.length = 0;
    for (let i = 0; i < this.team.length; i++) this.team[i].active = 0;
  }

  reset(full = false): void { if (full) this.resetRun(); else this.resetStage(); }

  // 统计实际贡献。每次出手最多得一次经验，挂机时伙伴仍能救场。
  private gain(s: CompanionState): void {
    s.effective++;
    if (!this.piloting || s.level >= 3 || (s.kind === 'laodun' && s.count !== 1)) return;
    if (++s.xp < s.level + 1) return;
    s.xp = 0;
    s.level++;
    this.notices.push(`${s.name}升到${s.level}级 · ${COMPANION_UPGRADES[s.kind][s.level - 2]}`);
  }

  canPursue(idle = false): boolean {
    return this.team.some(s => (!idle || !s.active) && (s.kind === 'chiyan' || s.kind === 'moyuan')
      && (!this.testSelection || this.testSelection.has(s.kind)));
  }

  get assistReady(): boolean { return this.canPursue(true) && !!this.aim(); }

  private aim(): Enemy | undefined {
    // 合击可以沿主武器的命中点出发。没有射击指引时，只追附近的敌人。
    const { player: p, lastWeaponTarget: last } = this.w;
    return p.thunderLock ?? (p.firing && last && this.w.targetable(last) && last.hp > 0
      ? last : this.target(p));
  }

  supply(power = 1, delivery?: Enemy): boolean {
    // 补给匣会反复检查触发条件。等先前的追击和标记结束，避免把一次补给拆在两名敌人身上。
    if (delivery && (this.dash || this.marked.size)) return false;
    const target = delivery ?? this.aim();
    if (!target) return false;
    const marked = this.burst('moyuan', power, target);
    const attack = this.burst('chiyan', power, target);
    // 老盾能随时展开，算盘单独送回的墨也少于招式消耗。至少一位伙伴接敌才算合击。
    if (!marked && !attack) return false;
    if (attack && this.dash) {
      // 正上方的直线追击会被自机光束完全盖住。起飞时选好向场内绕的弧线。
      const d = this.dash;
      d.bow = (d.startX < 450 ? 1 : -1) * Math.min(108, Math.abs(d.endY - d.startY) * .22);
      // 匣中赤燕已待发，贴敌救场时直接加速俯冲。伤害、折返与冷却沿用合击。
      if (delivery) { d.rush = true; d.t = COMPANION_RULES.chiyan.preview; }
    }
    this.burst('laodun', power);
    this.burst('suanpan', power);
    this.w.fx.shockwave(target.x, target.y, target.radius + 28, 3, .24);
    return true;
  }

  isMarked(e: Enemy): boolean { return this.marked.has(e); }
  weaknessBonus(e: Enemy): number { return this.isMarked(e) ? COMPANION_RULES.moyuan.damageScale : 1; }

  private target(s: { x: number; y: number }, link = false): Enemy | undefined {
    let best: Enemy | undefined;
    const range = link ? COMPANION_RULES.moyuan.link : COMPANION_RULES.chiyan.range;
    let bestMarked = false, bestD2 = range ** 2;
    const enemies = this.w.enemies;
    for (let i = 0; i < enemies.length; i++) {
      const e = enemies[i];
      if (!this.w.targetable(e) || e.hp <= 0 || e.x < 0 || e.x > 900 || e.y < 0 || e.y > 1200) continue;
      const d2 = (e.x - s.x) ** 2 + (e.y - s.y) ** 2;
      if (d2 > range ** 2) continue;
      const mk = this.marked.has(e);
      if (link && mk) continue;
      if (!best || (mk && !bestMarked) || (mk === bestMarked && d2 < bestD2)) {
        best = e; bestMarked = mk; bestD2 = d2;
      }
    }
    return best;
  }

  private bind(e: Enemy, duration: number): void {
    this.marked.set(e, duration);
    if (!e.phaseLock && !e.def.boss && !e.parent?.phaseLock) e.companionSpeed = COMPANION_RULES.moyuan.speedScale;
    this.stats.bound++;
  }

  private strike(e: Enemy, amount: number): boolean {
    const before = Math.max(0,e.hp);
    this.w.damage(e, amount, e.x, e.y, true, 'companion');
    const actual = Math.max(0,before - Math.max(0,e.hp));
    this.stats.damage += actual;
    return actual > 0;
  }

  private refill(amount: number, cap: number): boolean {
    const p = this.w.player;
    const actual = Math.max(0,Math.min(amount, cap-p.ink));
    p.ink += actual;
    this.stats.ink += actual;
    return actual > 0;
  }

  burst(kind: CompanionKind, power = 0, preferred?: Enemy): boolean {
    if (this.testSelection !== null && !this.testSelection.has(kind)) return false;
    const idx = this.team.findIndex((c) => c.kind === kind);
    if (idx < 0) return false;
    const p = this.w.player, s = this.team[idx];
    if (!p.alive || p.entering > 0 || s.active > 0) return false;
    if (preferred && (preferred.hp <= 0 || !this.w.targetable(preferred))) return false;
    if (kind === 'chiyan') {
      const target = preferred ?? this.target(s);
      if (!target) return false;
      this.dash = {
        target, t: 0, startX: s.x, startY: s.y,
        endX: target.x, endY: target.y,
        hit: false, power,
      };
      s.active = 1.4;
      s.cooldown = COMPANION_RULES.chiyan.cooldown;
    } else if (kind === 'laodun') {
      s.active = COMPANION_RULES.laodun.duration;
      s.count = 0;
      s.cooldown = COMPANION_RULES.laodun.cooldown;
    } else if (kind === 'moyuan') {
      const target = preferred ?? this.target(s);
      if (!target) return false;
      s.active = COMPANION_RULES.moyuan.duration;
      s.cooldown = COMPANION_RULES.moyuan.cooldown;
      this.bind(target, s.active);
      this.relay = s.level >= 2 ? target : null;
      const other = s.level >= 3 && this.target(target, true);
      if (other) this.bind(other, s.active / 2);
      s.count = this.marked.size;
    } else {
      if (p.ink >= COMPANION_RULES.suanpan.stopInk) return false;
      this.beads = { t: 0, delivered: false };
      s.active = COMPANION_RULES.suanpan.duration;
      s.cooldown = COMPANION_RULES.suanpan.cooldown;
    }
    // 手动合击、收笔连招也可能发生在两次 update 之间。
    if (power > 0) this.piloting = 3;
    if (kind === 'moyuan') this.gain(s);
    // 算珠飞行时可能已经捡到墨。等第一颗真的补入，才让算盘喊「补墨到位」。
    if (kind !== 'suanpan') this.callOut(s);
    return true;
  }

  private callOut(s: CompanionState): void {
    if (this.voiceCd) return;
    this.voiceCd = 6;
    this.w.audio.sfx(`companion:${s.kind}`, { pan: (s.x - 450) / 450 });
  }

  update(dt: number): void {
    const p = this.w.player;
    this.voiceCd = Math.max(0, this.voiceCd - dt);
    for (const animation of this.animations.values()) animation.update(dt);
    if (!p.alive) { this.clearEffects(); return; }
    const input = this.w.input;
    this.piloting = input.axisX || input.axisY || input.down('shoot') || input.down('focus') || this.w.brush.active
      ? 3 : Math.max(0, this.piloting - dt);

    const front = this.progression.has('Q1'), wings = this.progression.has('Q2');
    const formation = front ? 'Q1' : wings ? 'Q2' : '';
    if (formation !== this.formation) {
      this.formation = formation;
      if (formation) this.progression.trigger(formation);
    }
    const offsets = front ? FRONT_OFFSETS : wings ? WINGS_OFFSETS : OFFSETS;
    const stepDt = Math.min(dt, 0.05);
    for (let i = 0; i < this.team.length; i++) {
      const s = this.team[i];
      if (this.testSelection !== null && !this.testSelection.has(s.kind)) continue;
      if (s.cooldown > 0) s.cooldown = Math.max(0, s.cooldown - dt);
      if (s.active > 0) s.active = Math.max(0, s.active - dt);
      if (s.kind === 'chiyan' && this.dash) continue;
      const ox = s.kind === 'laodun' && s.active > 0 ? 0 : offsets[i][0];
      const oy = s.kind === 'laodun' && s.active > 0 ? -62 : offsets[i][1];
      const tx = clamp(p.x + ox, 30, 870);
      const ty = clamp(p.y + oy, 30, 1170);
      // 二阶阻尼弹簧物理，赋予四位伙伴灵动而不僵硬的跟飞惯性
      const [k, c] = SPRING[i];
      const ax = (tx - s.x) * k - this.vx[i] * c;
      const ay = (ty - s.y) * k - this.vy[i] * c;
      this.vx[i] += ax * stepDt;
      this.vy[i] += ay * stepDt;
      s.x = clamp(s.x + this.vx[i] * stepDt, 24, 876);
      s.y = clamp(s.y + this.vy[i] * stepDt, 24, 1176);
    }

    // 默认只响应连招和主动合击。选阵后相应的两位伙伴才自主出手。
    if (p.entering <= 0 && !this.w.challengeState) {
      const [chiyan, shield, moyuan, suanpan] = this.team;
      const test = this.testSelection !== null;
      if (p.firing) {
        const thunder = p.weapon === 'purple' && this.progression.has('T1');
        if ((test || front || thunder) && !moyuan.cooldown) this.burst('moyuan', 0, thunder ? p.thunderLock : undefined);
        if ((test || front) && !chiyan.cooldown) this.burst('chiyan');
      }
      if (test || wings) {
        if (!shield.cooldown && !p.invuln && !p.bombT) {
          for (const b of this.w.bullets.list) {
            if (b.dead || b.hard || b.age < b.delay) continue;
            const side = shield.level >= 2 && b.vx * (p.x - b.x) > 0 && Math.abs(b.y - p.y) <= 68;
            if (!side && (b.vy <= 0 || b.y >= p.y)) continue;
            if ((b.x - p.x) ** 2 + (b.y - p.y) ** 2 < COMPANION_RULES.laodun.range ** 2) {
              this.burst('laodun');
              break;
            }
          }
        }
        if (!suanpan.cooldown && p.ink < COMPANION_RULES.suanpan.startInk && !this.w.brush.active) this.burst('suanpan');
      }
    }

    if (this.dash) {
      const d = this.dash, s = this.team[0];
      d.t += d.rush && !d.hit ? dt * 2 : dt;
      if (!d.hit && (d.target.hp <= 0 || !this.w.targetable(d.target))) {
        const next = s.level >= 2 && !d.redirected && this.target(s);
        if (next) {
          d.target = next;
          d.redirected = true;
          d.startX = s.x; d.startY = s.y;
          d.t = Math.min(d.t, COMPANION_RULES.chiyan.preview);
          s.active = 1.4 - d.t;
        } else { this.dash = null; s.active = 0; }
      }
      if (this.dash) {
        const strike = clamp((d.t - 0.45) / 0.55, 0, 1), back = clamp((d.t - 1) / 0.4, 0, 1);
        const k = d.bow === undefined ? CURVES.cubic(strike) : strike * (.65 + .35 * strike);
        const bk = CURVES.cubic(back);
        const prevX = s.x, prevY = s.y;
        if (!d.hit) { d.endX = d.target.x; d.endY = d.target.y; }
        s.x = (d.startX + (d.endX - d.startX) * k) * (1 - bk) + (p.x + offsets[0][0]) * bk;
        s.y = (d.startY + (d.endY - d.startY) * k) * (1 - bk) + (p.y + offsets[0][1]) * bk;
        if (d.bow) s.x += 4 * k * (1 - k) * d.bow;
        if (dt > 1e-4) { this.vx[0] = (s.x - prevX) / dt; this.vy[0] = (s.y - prevY) / dt; }
        if (strike >= 1 && !d.hit) {
          d.hit = true;
          const damage = COMPANION_RULES.chiyan.damage + d.power * 4;
          const hit = this.strike(d.target, damage);
          if (hit) this.gain(s);
          if (hit && front && this.progression.has('Q4')) {
            this.progression.trigger('Q4');
            this.w.fx.shockwave(d.endX, d.endY, 140, 5, 0.32);
            for (const other of this.w.enemies) {
              if (other === d.target || !this.w.targetable(other)) continue;
              if ((other.x - d.endX) ** 2 + (other.y - d.endY) ** 2 > (140 + other.radius) ** 2) continue;
              this.strike(other, damage);
            }
          }
          this.w.fx.hit(d.target.x, d.target.y, [1.8, 0.6, 0.2], 5);
        }
        // 燕返只扫过本帧实际飞行的线段，不会把同心的范围伤害再触发一遍。
        if (s.level >= 3 && back > 0 && !d.returned) {
          for (const other of this.w.enemies) {
            if (other === d.target || !this.w.targetable(other)) continue;
            if (segDist2(other.x, other.y, prevX, prevY, s.x, s.y) > (other.radius + 14) ** 2) continue;
            if (!this.strike(other, COMPANION_RULES.chiyan.returnDamage)) continue;
            this.w.fx.hit(other.x, other.y, [1.8, .75, .2], 5);
            d.returned = true;
            break;
          }
        }
        if (d.t >= 1.4) { this.dash = null; s.active = 0; }
      }
    }

    for (const [e, t] of this.marked) {
      if (t > dt && e.hp > 0 && this.w.targetable(e)) {
        this.marked.set(e, t - dt);
        continue;
      }
      e.companionSpeed = 1;
      this.marked.delete(e);
      if (this.relay === e) {
        this.relay = null;
        // Map 新增项也会在本次迭代中扣掉 dt。只转交余下时间，不延长或连锁。
        const next = t > dt && e.hp <= 0 && this.target(e, true);
        if (next) this.bind(next, t);
      }
    }
    if (this.team[2]) {
      this.team[2].count = this.marked.size;
      if (!this.marked.size) this.team[2].active = 0;
    }

    const shield = this.team[1];
    const wall = COMPANION_RULES.laodun;
    if (shield && shield.active > 0 && shield.count < wall.capacity) {
      const bl = this.w.bullets.list;
      for (let i = 0; i < bl.length; i++) {
        const b = bl[i];
        if (b.dead || b.hard || b.age < b.delay) continue;
        const nextY = b.y + b.vy * dt;
        const near = Math.abs(b.y - shield.y) <= wall.thickness + b.radius || (b.y - shield.y) * (nextY - shield.y) <= 0;
        const hitX = b.x + b.vx * dt;
        const dx = hitX - shield.x;
        const side = shield.level >= 2 && nextY >= shield.y && nextY <= shield.y + wall.side &&
          Math.abs(Math.abs(dx) - wall.halfWidth) <= wall.thickness / 2 + b.radius;
        if (!side && (!near || Math.abs(dx) > wall.halfWidth + b.radius)) continue;
        b.dead = true;
        shield.count++;
        this.stats.blocked++;
        if (wings && this.progression.has('Q4')) {
          this.progression.trigger('Q4');
          this.refill(.03, 1);
        }
        const spark: Absorb = { x: b.x, y: b.y, t: 0 };
        this.absorptions.push(spark);
        this.gain(shield);
        if (shield.level >= 3 && shield.count === 1) {
          const enemy = this.target(shield);
          if (enemy && this.strike(enemy,wall.counter)) {
            spark.counter = { x: enemy.x, y: enemy.y };
            this.w.fx.hit(enemy.x,enemy.y,[.3,1.4,1],4);
          }
        }
        if (shield.count >= wall.capacity) { shield.active = 0; break; }
      }
    }

    let aw = 0;
    for (let i = 0; i < this.absorptions.length; i++) {
      const a = this.absorptions[i];
      a.t += dt;
      if (a.t < 0.45) this.absorptions[aw++] = a;
    }
    this.absorptions.length = aw;

    if (this.beads) {
      const b = this.beads, s = this.team[3], ink = COMPANION_RULES.suanpan;
      b.t += dt;
      if (b.t >= ink.travel && !b.delivered) {
        b.delivered = true;
        if (this.refill(ink.ink, ink.stopInk)) {
          this.callOut(s);
          this.gain(s);
          b.extra = s.level >= 2;
          if (s.level >= 3) {
            b.stroke = this.w.brush.released;
            s.active = ink.duration;
          }
        }
      }
      if (b.extra && b.t >= ink.travel * 2) {
        this.refill(ink.extra, ink.stopInk);
        b.extra = false;
      }
      if (b.stroke && b.stroke !== this.w.brush.released && b.t <= ink.travel + ink.duration) {
        this.refill(ink.extra, 1);
        b.stroke = undefined;
        this.w.fx.hit(p.x,p.y,[1.4,1,.3],4);
      }
      if (s.active <= 0) this.beads = null;
    }

    // 合击可能同时升级多人。顺次提示，不抢关卡中的操作指令。
    this.noticeCd = Math.max(0,this.noticeCd-dt);
    if (this.notices.length && !this.noticeCd && !this.w.challengeState && !this.w.bridge?.waiting) {
      this.w.caption('', this.notices.shift()!, 2.5);
      this.w.audio.sfx('skill_unlock', { vol: .5 });
      this.noticeCd = 2.6;
    }
  }

  draw(r: Renderer, time: number): void {
    const p = this.w.player;
    if (!p.alive) return;
    const offsets = this.formation === 'Q1' ? FRONT_OFFSETS : this.formation === 'Q2' ? WINGS_OFFSETS : OFFSETS;
    let visible = 0, beadX = this.team[3].x, beadY = this.team[3].y;
    for (let i = 0; i < this.team.length && visible < 2; i++) {
      const s = this.team[i];
      if (this.testSelection !== null) {
        if (!this.testSelection.has(s.kind)) continue;
      } else if (!s.active || (s.kind === 'suanpan' && this.beads?.delivered && !this.beads.extra)) continue;
      visible++;
      const info = r.atlas.get(`companion_${s.kind}`);
      const frame = this.animations.get(s.kind)?.frame ?? 0;
      let rot = clamp(this.vx[i] * 0.00055, -0.28, 0.28) + Math.sin(time * 2.4 + i) * 0.05;
      const diving = s.kind === 'chiyan' && this.dash && this.dash.t >= .45 && !this.dash.hit;
      if (diving) rot = Math.atan2(this.vx[i], -this.vy[i]);
      let x = s.x, y = s.y;
      let alpha = this.testSelection === null ? Math.min(.93, s.active * 6) : .93;
      // 急转时跟飞惯性会把伙伴压进机翼。只偏移伴飞外观，冲刺与挡弹贴合实际位置。
      if (!(s.kind === 'chiyan' && this.dash) && !(s.kind === 'laodun' && s.active > 0)) {
        const [ox, oy] = offsets[i];
        const dx = x - p.x, dy = y - p.y;
        const side = Math.sign(ox || oy);
        if (ox) {
          const gap = 64 * clamp((96 - Math.abs(dy)) / 44, 0, 1);
          x = clamp(x + side * Math.max(0, gap - dx * side), 22, 878);
          // 贴边时换到机头前方。顶角没有空间时转入机后，换位处压低亮度。
          const bend = clamp((64 - (side < 0 ? p.x - 22 : 878 - p.x)) / 24, 0, 1);
          y += bend * (p.y + (p.y < 128 ? 94 : -100) - y);
          alpha *= 1 - .55 * bend * Math.max(0, 1 - Math.abs(p.y - 128) / 26);
        } else {
          const gap = 92 * clamp((64 - Math.abs(dx)) / 34, 0, 1);
          y = clamp(y + side * Math.max(0, gap - dy * side), 22, 1178);
          const bend = clamp((92 - (side < 0 ? p.y - 22 : 1178 - p.y)) / 34, 0, 1);
          x += bend * (p.x + (p.x < 760 ? 74 : -74) - x);
          alpha *= 1 - .55 * bend * Math.max(0, 1 - Math.abs(p.x - 760) / 26);
        }
        y += Math.sin(time * 3.4 + i * 1.7) * 2.4;
      }
      if (s.kind === 'suanpan') { beadX = x; beadY = y; }
      const size = diving && this.dash?.bow !== undefined ? .88 : .62;
      r.air.push(info, x, y, rot, size, size, frame, 0, .62, 1, 1, 1, alpha);
    }
    if (this.dash) {
      const d = this.dash, s = this.team[0];
      if (!d.hit) {
        r.ribbonMid.line(s.x, s.y, d.target.x, d.target.y, 2, RS.Trail, 1.5, 0.9, 0.3, 0.6);
        if (d.power && d.t < COMPANION_RULES.chiyan.preview) {
          // 起飞前沿真实目标送出一枚令羽。中途改追时令羽和赤燕共用落点。
          const t = d.t / COMPANION_RULES.chiyan.preview;
          const dx = d.target.x - s.x, dy = d.target.y - s.y;
          const bend = d.bow ?? 0;
          r.impact.feather(s.x + dx * t + 4 * t * (1 - t) * bend, s.y + dy * t,
            Math.atan2(dx + 4 * (1 - 2 * t) * bend, -dy), 21, 'red');
        }
      }
      if (d.hit && s.level >= 3) r.ribbonMid.line(d.endX,d.endY,s.x,s.y,5,RS.Calligraphy,1.8,.9,.2,.7);
      else if (d.bow !== undefined) {
        if (!d.hit && d.t > .45) {
          const tail = Math.min(.08, 100 / Math.max(1, Math.hypot(this.vx[0], this.vy[0])));
          r.ribbonMid.line(s.x - this.vx[0] * tail, s.y - this.vy[0] * tail, s.x, s.y, 10, RS.Brush, 1.9, .38, .12, .88);
        }
      } else if (d.t > 0.45) r.ribbonMid.line(d.startX, d.startY, s.x, s.y, 4, RS.Calligraphy, 1.8, 0.55, 0.2, 0.6);
    }
    const shield = this.team[1];
    if (shield && shield.active > 0) {
      const wall = COMPANION_RULES.laodun;
      r.ribbonMid.line(shield.x - wall.halfWidth, shield.y, shield.x + wall.halfWidth, shield.y, wall.thickness, RS.InkHalo, 0.25, 1.2, 0.8, 0.8);
      if (shield.level >= 2) for (const sign of [-1,1]) {
        const x = shield.x + sign * wall.halfWidth;
        r.ribbonMid.line(x,shield.y,x,shield.y+wall.side,7,RS.InkHalo,.25,1.2,.8,.7);
      }
      for (let i = shield.count; i < wall.capacity; i++) r.bullets.add(shield.x - 70 + i * 28, shield.y, 0, 5, 3, 0.35, 1.4, 1, 0.85, 1, 0.1);
    }
    for (let i = 0; i < this.absorptions.length; i++) {
      const a = this.absorptions[i], k = CURVES.cubic(a.t / 0.45);
      if (a.counter && a.t < .2) r.ribbonMid.line(a.x,a.y,a.counter.x,a.counter.y,4,RS.Trail,.3,1.6,1,.8-4*a.t);
      r.bullets.add(a.x + (shield.x - a.x) * k, a.y + (shield.y - a.y) * k, 0, 6 * (1 - k) + 2, 3, 0.4, 1.4, 0.9, 1 - k, 1, 0.1);
    }
    const control = this.team[2];
    if (control) {
      for (const [e] of this.marked) {
        const size = e.radius + 12;
        for (let sx = -1; sx <= 1; sx += 2) for (let sy = -1; sy <= 1; sy += 2) {
          r.ribbonMid.line(e.x + sx * size, e.y + sy * size, e.x + sx * (size - 12), e.y + sy * size, 3, RS.Glow, 0.7, 0.55, 1.3, 0.8);
          r.ribbonMid.line(e.x + sx * size, e.y + sy * size, e.x + sx * size, e.y + sy * (size - 12), 3, RS.Glow, 0.7, 0.55, 1.3, 0.8);
        }
      }
    }
    if (this.beads) {
      const b = this.beads;
      if (!b.delivered || b.extra) {
        for (let i = 0; i < (b.extra ? 1 : 3); i++) {
          const k = clamp(b.t / COMPANION_RULES.suanpan.travel - (b.extra ? 1 : i * .12), 0, 1);
          const ck = CURVES.cubic(k);
          r.bullets.add(beadX + (p.x - beadX) * ck + (i - 1) * 8, beadY + (p.y - beadY) * ck, 0, 7, 3, 1.3, 1, 0.35, 0.95, 1, 0.1);
        }
      }
      if (b.stroke) r.bullets.add(p.x+26*Math.cos(4*time),p.y+32+5*Math.sin(4*time),0,5,3,1.3,1,.35,.9,1,.1);
    }
  }
}

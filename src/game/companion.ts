import { companionSprites } from '../art/sprites_companions';
import { SpritePlayback } from '../art/playback';
import type { Renderer } from '../gl/renderer';
import { RS } from '../gl/ribbons';
import { clamp } from '../core/math';
import { CURVES } from '../ui/motion';
import type { Enemy } from './enemy';
import { type CombatWorld, Progression } from './progression';

export type CompanionKind = 'chiyan' | 'laodun' | 'moyuan' | 'suanpan';
export interface CompanionState {
  kind: CompanionKind; name: string; role: string; level: number; xp: number;
  x: number; y: number; cooldown: number; active: number; effective: number; count: number;
}
/** 第一阶段的实际玩法参数，全部使用 900×1200 逻辑像素与游戏秒。 */
export const COMPANION_RULES = {
  chiyan: { range: 520, preview: 0.45, strike: 0.55, return: 0.4, cooldown: 3.5, damage: 18 },
  laodun: { range: 190, halfWidth: 84, thickness: 12, duration: 2.8, cooldown: 6, capacity: 6 },
  moyuan: { range: 520, duration: 3, cooldown: 6, speedScale: 0.55, damageScale: 1.18 },
  suanpan: { startInk: 0.4, stopInk: 0.5, travel: 0.6, duration: 3, cooldown: 8, ink: 0.08 },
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

interface Dash { target: Enemy; t: number; startX: number; startY: number; endX: number; endY: number; hit: boolean; power: number }
interface Absorb { x: number; y: number; t: number }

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
  private absorptions: Absorb[] = [];
  private beads: { t: number; delivered: boolean } | null = null;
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
    this.dash = null;
    this.beads = null;
    this.absorptions.length = 0;
    for (let i = 0; i < this.team.length; i++) this.team[i].active = 0;
  }

  reset(full = false): void { if (full) this.resetRun(); else this.resetStage(); }

  gain(kind: CompanionKind, amount: number): void {
    for (let i = 0; i < this.team.length; i++) if (this.team[i].kind === kind) { this.team[i].effective += amount; return; }
  }

  supply(power = 1): boolean {
    // 先落标记，赤燕才会追向同一目标。全部伙伴都在行动中时保留补给。
    const marked = this.burst('moyuan', power);
    const attack = this.burst('chiyan', power);
    const shield = this.burst('laodun', power);
    const ink = this.burst('suanpan', power);
    return marked || attack || shield || ink;
  }

  isMarked(e: Enemy): boolean { return this.marked.has(e); }
  weaknessBonus(e: Enemy): number { return this.isMarked(e) ? COMPANION_RULES.moyuan.damageScale : 1; }

  private target(s: CompanionState): Enemy | undefined {
    let best: Enemy | undefined;
    let bestMarked = false, bestD2 = 520 * 520;
    const enemies = this.w.enemies;
    for (let i = 0; i < enemies.length; i++) {
      const e = enemies[i];
      if (!this.w.targetable(e) || e.x < 0 || e.x > 900 || e.y < 0 || e.y > 1200) continue;
      const d2 = (e.x - s.x) ** 2 + (e.y - s.y) ** 2;
      if (d2 > 520 * 520) continue;
      const mk = this.marked.has(e);
      if (!best || (mk && !bestMarked) || (mk === bestMarked && d2 < bestD2)) {
        best = e; bestMarked = mk; bestD2 = d2;
      }
    }
    return best;
  }

  burst(kind: CompanionKind, power = 0): boolean {
    if (this.testSelection !== null && !this.testSelection.has(kind)) return false;
    const idx = this.team.findIndex((c) => c.kind === kind);
    if (idx < 0) return false;
    const p = this.w.player, s = this.team[idx];
    if (!p.alive || p.entering > 0 || s.active > 0) return false;
    if (kind === 'chiyan') {
      const target = this.target(s);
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
      const target = this.target(s);
      if (!target) return false;
      this.marked.set(target, COMPANION_RULES.moyuan.duration);
      if (!target.phaseLock && !target.def.boss && !target.parent?.phaseLock) target.companionSpeed = COMPANION_RULES.moyuan.speedScale;
      s.active = COMPANION_RULES.moyuan.duration;
      s.cooldown = COMPANION_RULES.moyuan.cooldown;
      s.count = 1;
      this.stats.bound++;
    } else {
      if (p.ink >= COMPANION_RULES.suanpan.stopInk) return false;
      this.beads = { t: 0, delivered: false };
      s.active = COMPANION_RULES.suanpan.duration;
      s.cooldown = COMPANION_RULES.suanpan.cooldown;
    }
    if (!this.voiceCd) {
      this.voiceCd = 6;
      this.w.audio.sfx(`companion:${s.kind}`, { vol: 0.42, pan: clamp((s.x / 900) * 2 - 1, -0.6, 0.6) });
    }
    return true;
  }

  update(dt: number): void {
    const p = this.w.player;
    this.voiceCd = Math.max(0, this.voiceCd - dt);
    for (const animation of this.animations.values()) animation.update(dt);
    if (!p.alive) { this.clearEffects(); return; }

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
        if ((test || front || (p.weapon === 'purple' && this.progression.has('T1'))) && !moyuan.cooldown) this.burst('moyuan');
        if ((test || front) && !chiyan.cooldown) this.burst('chiyan');
      }
      if (test || wings) {
        if (!shield.cooldown && !p.invuln && !p.bombT) {
          for (const b of this.w.bullets.list) {
            if (b.dead || b.hard || b.delay > 0 || b.vy <= 0 || b.y >= p.y) continue;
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
      d.t += dt;
      if (d.target.dead || !this.w.targetable(d.target)) { this.dash = null; s.active = 0; }
      else {
        const strike = clamp((d.t - 0.45) / 0.55, 0, 1), back = clamp((d.t - 1) / 0.4, 0, 1);
        const k = CURVES.cubic(strike), bk = CURVES.cubic(back);
        const prevX = s.x, prevY = s.y;
        if (!d.hit) { d.endX = d.target.x; d.endY = d.target.y; }
        s.x = (d.startX + (d.endX - d.startX) * k) * (1 - bk) + (p.x + offsets[0][0]) * bk;
        s.y = (d.startY + (d.endY - d.startY) * k) * (1 - bk) + (p.y + offsets[0][1]) * bk;
        if (dt > 1e-4) { this.vx[0] = (s.x - prevX) / dt; this.vy[0] = (s.y - prevY) / dt; }
        if (strike >= 1 && !d.hit) {
          d.hit = true;
          const damage = COMPANION_RULES.chiyan.damage + d.power * 4;
          const hp = d.target.hp;
          this.w.damage(d.target, damage, d.target.x, d.target.y, true, 'companion');
          this.stats.damage += Math.max(0, hp - d.target.hp);
          this.gain('chiyan', 1);
          if (front && this.progression.has('Q4')) {
            this.progression.trigger('Q4');
            this.w.fx.shockwave(d.endX, d.endY, 140, 5, 0.32);
            for (const other of this.w.enemies) {
              if (other === d.target || !this.w.targetable(other)) continue;
              if ((other.x - d.endX) ** 2 + (other.y - d.endY) ** 2 > (140 + other.radius) ** 2) continue;
              const before = other.hp;
              this.w.damage(other, damage, other.x, other.y, true, 'companion');
              this.stats.damage += Math.max(0, before - other.hp);
            }
          }
          this.w.fx.hit(d.target.x, d.target.y, [1.8, 0.6, 0.2], 5);
        }
        if (d.t >= 1.4) { this.dash = null; s.active = 0; }
      }
    }

    for (const [e, t] of this.marked) {
      if (t <= dt || e.dead || !this.w.targetable(e)) { e.companionSpeed = 1; this.marked.delete(e); }
      else this.marked.set(e, t - dt);
    }
    if (!this.marked.size && this.team[2]) this.team[2].active = 0;

    const shield = this.team[1];
    if (shield && shield.active > 0 && shield.count < 6) {
      const bl = this.w.bullets.list;
      for (let i = 0; i < bl.length; i++) {
        const b = bl[i];
        if (b.dead || b.hard || b.delay > 0) continue;
        const nextY = b.y + b.vy * dt;
        const near = Math.abs(b.y - shield.y) <= 12 + b.radius || (b.y - shield.y) * (nextY - shield.y) <= 0;
        const hitX = b.x + b.vx * dt;
        if (!near || Math.abs(hitX - shield.x) > 84 + b.radius) continue;
        b.dead = true;
        shield.count++;
        this.stats.blocked++;
        if (wings && this.progression.has('Q4')) {
          this.progression.trigger('Q4');
          const before = p.ink;
          p.ink = Math.min(1, p.ink + 0.03);
          this.stats.ink += p.ink - before;
        }
        this.absorptions.push({ x: b.x, y: b.y, t: 0 });
        this.gain('laodun', 1);
        if (shield.count >= 6) { shield.active = 0; break; }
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
      const b = this.beads;
      b.t += dt;
      if (b.t >= 0.6 && !b.delivered) {
        b.delivered = true;
        const before = p.ink;
        p.ink += Math.max(0, Math.min(0.08, 0.5 - p.ink));
        this.stats.ink += Math.max(0, p.ink - before);
        this.gain('suanpan', 1);
      }
      if (b.t >= 3) this.beads = null;
    }
  }

  draw(r: Renderer, time: number): void {
    if (!this.w.player.alive) return;
    let visible = 0;
    for (let i = 0; i < this.team.length && visible < 2; i++) {
      const s = this.team[i];
      if (this.testSelection !== null) {
        if (!this.testSelection.has(s.kind)) continue;
      } else if (!s.active || (s.kind === 'suanpan' && this.beads?.delivered)) continue;
      visible++;
      const info = r.atlas.get(`companion_${s.kind}`);
      const frame = this.animations.get(s.kind)?.frame ?? 0;
      let rot = clamp(this.vx[i] * 0.00055, -0.28, 0.28) + Math.sin(time * 2.4 + i) * 0.05;
      if (s.kind === 'chiyan' && this.dash && this.dash.t >= 0.45 && this.dash.t < 1.0) {
        rot = Math.atan2(this.dash.endY - this.dash.startY, this.dash.endX - this.dash.startX) + Math.PI * 0.5;
      }
      const bob = Math.sin(time * 3.4 + i * 1.7) * 2.4;
      const alpha = this.testSelection === null ? Math.min(0.86, s.active * 6) : 0.86;
      r.air.push(info, s.x, s.y + bob, rot, 0.56, 0.56, frame, 0, 0.62, 1, 1, 1, alpha);
    }
    if (this.dash) {
      const d = this.dash, s = this.team[0];
      if (!d.hit) r.ribbonMid.line(s.x, s.y, d.target.x, d.target.y, 2, RS.Trail, 1.5, 0.9, 0.3, 0.6);
      if (d.t > 0.45) r.ribbonMid.line(d.startX, d.startY, s.x, s.y, 4, RS.Calligraphy, 1.8, 0.55, 0.2, 0.6);
    }
    const shield = this.team[1];
    if (shield && shield.active > 0) {
      r.ribbonMid.line(shield.x - 84, shield.y, shield.x + 84, shield.y, 12, RS.InkHalo, 0.25, 1.2, 0.8, 0.8);
      for (let i = shield.count; i < 6; i++) r.bullets.add(shield.x - 70 + i * 28, shield.y, 0, 5, 3, 0.35, 1.4, 1, 0.85, 1, 0.1);
    }
    for (let i = 0; i < this.absorptions.length; i++) {
      const a = this.absorptions[i], k = CURVES.cubic(a.t / 0.45);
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
      const b = this.beads, p = this.w.player, s = this.team[3];
      if (!b.delivered) {
        for (let i = 0; i < 3; i++) {
          const k = clamp(b.t / 0.6 - i * 0.12, 0, 1);
          const ck = CURVES.cubic(k);
          r.bullets.add(s.x + (p.x - s.x) * ck + (i - 1) * 8, s.y + (p.y - s.y) * ck, 0, 7, 3, 1.3, 1, 0.35, 0.95, 1, 0.1);
        }
      }
    }
  }
}

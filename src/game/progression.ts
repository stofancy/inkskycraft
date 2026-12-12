import type { Renderer } from '../gl/renderer';
import { RS } from '../gl/ribbons';
import type { World } from './world';
import type { Enemy } from './enemy';
import { segDist2, pointInPoly, polyBounds, type PolyBounds } from '../core/math';

export type DamageSource = 'red' | 'blue' | 'purple' | 'ink' | 'companion' | 'neutral';
export type CombatWorld = Omit<World, 'damage'> & { damage(e: Enemy, amount: number, x?: number, y?: number, quiet?: boolean, source?: DamageSource): void };
export interface Talent { id: string; name: string; route: string; description: string; requires?: string; requiresAny?: string[]; exclusive?: string; preview: string; icon: string; max: number }

export const TALENTS: Talent[] = [
  { id: 'R1', name: '双路火羽', route: '朱 · 行为', description: '朱弹分成左右两路，中间留缝；横移对准单敌。', preview: 'split', icon: '羽', max: 1 },
  { id: 'B1', name: '偏转光束', route: '青 · 行为', description: '集中射击时，左右移动让光束偏向侧敌；松开集中回正。', preview: 'beam', icon: '光', max: 1 },
  { id: 'T1', name: '定点落雷', route: '雷 · 行为', description: '雷击优先墨鸢标记的目标；标记结束恢复普通选敌。', preview: 'mark', icon: '雷', max: 1 },
  { id: 'W1', name: '回笔再斩', route: '执笔 · 行为', description: '开放笔画收笔后，沿原线返回斩一次；与留圈封敌互斥。', preview: 'echo', icon: '笔', exclusive: 'W2', max: 1 },
  { id: 'W2', name: '留圈封敌', route: '执笔 · 行为', description: '闭环留下圈界，普通敌首次进圈短封印；与回笔再斩互斥。', preview: 'seal', icon: '圈', exclusive: 'W1', max: 1 },
  { id: 'I1', name: '随行墨池', route: '泼墨 · 行为', description: '泼墨后墨池跟随玩家移动；与定点墨池互斥。', preview: 'poolMoving', icon: '池', exclusive: 'I2', max: 1 },
  { id: 'I2', name: '定点墨池', route: '泼墨 · 行为', description: '泼墨后墨池留在施放处，引敌进入；与随行墨池互斥。', preview: 'poolFixed', icon: '池', exclusive: 'I1', max: 1 },
  { id: 'Q1', name: '前锋阵', route: '伙伴 · 行为', description: '赤燕、墨鸢站到前方，跟笔追击；与两翼阵互斥。', preview: 'front', icon: '阵', exclusive: 'Q2', max: 1 },
  { id: 'Q2', name: '两翼阵', route: '伙伴 · 行为', description: '老盾、算盘分列两翼，横移护航；与前锋阵互斥。', preview: 'wings', icon: '阵', exclusive: 'Q1', max: 1 },
  { id: 'R4', name: '火羽增伤', route: '朱 · 数值', description: '朱色主射伤害增加 15%。', preview: 'damage', icon: '羽', requires: 'R1', max: 1 },
  { id: 'B4', name: '光束增伤', route: '青 · 数值', description: '青色光束伤害增加 15%。', preview: 'damage', icon: '光', requires: 'B1', max: 1 },
  { id: 'T4', name: '雷击增伤', route: '雷 · 数值', description: '雷色主射伤害增加 15%。', preview: 'damage', icon: '雷', requires: 'T1', max: 1 },
  { id: 'W4', name: '执笔省墨', route: '执笔 · 数值', description: '运笔耗墨减少 15%。', preview: 'ink', icon: '笔', requiresAny: ['W1', 'W2'], max: 1 },
  { id: 'I4', name: '泼墨增伤', route: '泼墨 · 数值', description: '泼墨和墨池伤害增加 15%。', preview: 'damage', icon: '池', requiresAny: ['I1', 'I2'], max: 1 },
  { id: 'Q4', name: '伙伴增伤', route: '伙伴 · 数值', description: '赤燕追击伤害增加 15%。', preview: 'damage', icon: '阵', requiresAny: ['Q1', 'Q2'], max: 1 },
];

const TALENT_MAP = new Map<string, Talent>(TALENTS.map((t) => [t.id, t]));
const RING_N = 32;
const ringScratch = new Float32Array((RING_N + 1) * 2);

interface Field { x: number; y: number; r: number; t: number; damage: number; clear: boolean; source: DamageSource; follow?: boolean }
interface Echo { pts: number[]; t: number; damage: number; seen: Set<Enemy> }
interface Circle { pts: number[]; bb: PolyBounds; t: number; seen: Set<Enemy> }

export class Progression {
  brushLevel = 1; bombLevel = 1; brushXP = 0; bombXP = 0;
  pendingChoices = 0; offers: Talent[] = []; readonly talents = new Map<string, number>();
  fields: Field[] = [];
  private echoes: Echo[] = [];
  private choicesClaimed = new Set<string>();
  private signals = new Map<string, { timer: number; triggers: number }>();
  private circles: Circle[] = [];
  private time = 0;

  constructor(readonly w: CombatWorld) {}

  rank(id: string): number { return this.talents.get(id) ?? 0; }
  has(id: string): boolean { return this.rank(id) > 0; }

  get brushMods() {
    return {
      minInk: Math.max(0.15, 0.25 - this.brushLevel * 0.012),
      costScale: Math.max(0.62, 1 - this.brushLevel * 0.045) * (this.has('W4') ? 0.85 : 1),
      maxTime: 3.2 + (this.brushLevel - 1) * 0.2,
      width: 18 + (this.brushLevel - 1) * 2,
      sealDuration: 2.8,
      damageScale: 1 + (this.brushLevel - 1) * 0.12,
    };
  }

  get bombMods() {
    return { duration: 2.6, damageScale: (1 + (this.bombLevel - 1) * 0.1) * (this.has('I4') ? 1.15 : 1) };
  }

  resetRun(): void {
    this.brushLevel = this.bombLevel = 1;
    this.brushXP = this.bombXP = 0;
    this.pendingChoices = 0;
    this.offers = [];
    this.talents.clear();
    this.choicesClaimed.clear();
    this.signals.clear();
    this.resetStage();
  }

  resetStage(): void {
    this.circles.length = 0;
    for (const s of this.signals.values()) s.timer = 0;
    this.fields.length = 0;
    this.echoes.length = 0;
  }

  grant(kind: 'combat' | 'brush' | 'bomb' | 'companion', amount = 1): void {
    if (!Number.isFinite(amount) || amount <= 0) return;
    if (kind === 'brush') {
      this.brushXP += amount;
      while (this.brushLevel < 5 && this.brushXP >= this.brushLevel * 24) {
        this.brushXP -= this.brushLevel * 24;
        this.brushLevel++;
        this.w.audio.sfx('skill_unlock', { vol: 0.7 });
      }
    }
    if (kind === 'bomb') {
      this.bombXP += amount;
      while (this.bombLevel < 5 && this.bombXP >= this.bombLevel * 12) {
        this.bombXP -= this.bombLevel * 12;
        this.bombLevel++;
        this.w.audio.sfx('skill_unlock', { vol: 0.7 });
      }
    }
    if (this.pendingChoices && !this.offers.length) this.offerTalents();
  }

  claimChoice(chapter: number, slot: number): boolean {
    const key = `${chapter}:${slot}`;
    if (this.choicesClaimed.has(key)) return false;
    this.choicesClaimed.add(key);
    this.pendingChoices++;
    return true;
  }

  offerTalents(): Talent[] {
    const eligible = TALENTS.filter((t) =>
      !this.has(t.id)
      && (!t.requires || this.has(t.requires))
      && (!t.requiresAny || t.requiresAny.some((id) => this.has(id)))
      && (!t.exclusive || !this.has(t.exclusive)),
    );
    const color = this.w.player.weapon === 'red' ? 'R1' : this.w.player.weapon === 'blue' ? 'B1' : 'T1';
    const priority = this.talents.size === 0 ? [color, 'W1', 'Q1'] : this.talents.size === 1 ? ['W2', 'I1', 'Q2', 'T1', 'B1', 'R1'] : ['I2', 'W1', 'Q2', 'T1', 'B1', 'R1', 'Q1'];
    eligible.sort((a, b) => (priority.indexOf(a.id) < 0 ? 99 : priority.indexOf(a.id)) - (priority.indexOf(b.id) < 0 ? 99 : priority.indexOf(b.id)));
    this.offers = eligible.slice(0, 3);
    return this.offers;
  }

  choose(id: string): boolean {
    if (!this.pendingChoices || !this.offers.some((t) => t.id === id)) return false;
    this.talents.set(id, 1);
    this.pendingChoices--;
    this.offers = [];
    this.signals.set(id, { timer: 0, triggers: 0 });
    const t = TALENT_MAP.get(id)!;
    this.w.audio.sfx('skill_unlock', { vol: 0.85 });
    this.w.say('算盘', '得意', `选好${t.name}了，按说明行动就会生效。`, 3);
    return true;
  }

  trigger(id: string): void {
    if (!this.has(id)) return;
    let s = this.signals.get(id);
    if (!s) { s = { timer: 0, triggers: 0 }; this.signals.set(id, s); }
    if (s.timer > 0) return;
    s.timer = 1.5;
    s.triggers++;
    const t = TALENT_MAP.get(id)!;
    this.w.ui.popup(this.w.player.x, this.w.player.y - 42, t.name, 'chain', `passive:${id}`);
  }

  passiveHud() {
    const out: { id: string; name: string; icon: string; timer: number; triggers: number }[] = [];
    for (const id of this.talents.keys()) {
      const t = TALENT_MAP.get(id)!;
      const s = this.signals.get(id);
      out.push({ id, name: t.name, icon: t.icon, timer: s?.timer ?? 0, triggers: s?.triggers ?? 0 });
    }
    return out;
  }

  primaryScale(source: DamageSource): number {
    const id = source === 'red' ? 'R4' : source === 'blue' ? 'B4' : source === 'purple' ? 'T4' : '';
    if (id && this.has(id)) { this.trigger(id); return 1.15; }
    return 1;
  }

  onBrushRelease(pts: number[], hits = 0, erased = 0, sealed = 0): void {
    const effective = hits + sealed + Math.min(8, erased * 0.15);
    if (effective > 0) this.grant('brush', effective * 2);
    if (pts.length < 4) return;
    const x = pts[pts.length - 2], y = pts[pts.length - 1];
    const closed = pts.length > 24 && (pts[0] - x) ** 2 + (pts[1] - y) ** 2 < 55 * 55;
    if (this.has('W1') && !closed) { this.echoes.push({ pts: pts.slice(), t: 0.95, damage: 24, seen: new Set() }); this.trigger('W1'); }
    if (this.has('W2') && closed) { const copy = pts.slice(); this.circles.push({ pts: copy, bb: polyBounds(copy), t: 3, seen: new Set() }); this.trigger('W2'); }
    if (this.has('W4')) this.trigger('W4');
  }

  onBomb(): void {
    let targets = 0, threats = 0;
    for (const e of this.w.enemies) if (this.w.targetable(e)) targets++;
    for (const b of this.w.bullets.list) if (!b.dead && !b.hard) threats++;
    if (targets || threats) this.grant('bomb', Math.min(8, targets * 2 + threats * 0.08));
    if (this.has('I1') || this.has('I2')) {
      const follow = this.has('I1');
      this.addField(this.w.player.x, this.w.player.y - 70, 120, 3, 28 * this.bombMods.damageScale, false);
      this.fields[this.fields.length - 1].follow = follow;
      this.trigger(follow ? 'I1' : 'I2');
    }
    if (this.has('I4')) this.trigger('I4');
  }

  addField(x: number, y: number, r: number, duration: number, damage = 0, clear = true, source: DamageSource = 'ink'): void {
    this.fields.push({ x, y, r, t: duration, damage, clear, source });
    if (this.fields.length > 24) this.fields.shift();
  }

  draw(r: Renderer): void {
    for (let fi = 0; fi < this.fields.length; fi++) {
      const f = this.fields[fi];
      for (let i = 0; i <= RING_N; i++) {
        const a = (i / RING_N) * 6.2831853;
        ringScratch[i * 2] = f.x + Math.cos(a) * f.r;
        ringScratch[i * 2 + 1] = f.y + Math.sin(a) * f.r;
      }
      r.ribbonMid.strip(ringScratch, 3, RS.InkHalo, 0.3, 0.6, 0.7, 0.6);
    }
    for (let ci = 0; ci < this.circles.length; ci++) {
      const c = this.circles[ci];
      if (c.pts.length >= 4) r.ribbonMid.strip(c.pts, 3, RS.InkTrail, 0.5, 0.5, 0.9, 0.7);
    }
    for (let ei = 0; ei < this.echoes.length; ei++) {
      const e = this.echoes[ei];
      const n = e.pts.length >> 1, index = Math.min(n - 1, Math.floor(Math.max(0, 1 - e.t / 0.5) * (n - 1)));
      for (let i = n - 2; i >= n - 2 - index; i--) {
        if (i >= 0) r.ribbonMid.line(e.pts[i * 2], e.pts[i * 2 + 1], e.pts[i * 2 + 2], e.pts[i * 2 + 3], 5, RS.Calligraphy, 0.8, 0.7, 0.4, 0.65);
      }
    }
  }

  update(dt: number): void {
    const prevTick = Math.floor(this.time * 12);
    this.time += dt;
    const glowPulse = Math.floor(this.time * 12) !== prevTick;
    for (const s of this.signals.values()) if (s.timer > 0) s.timer = Math.max(0, s.timer - dt);

    // 留圈原地压缩 + AABB 粗筛
    let cw = 0;
    for (let i = 0; i < this.circles.length; i++) {
      const c = this.circles[i];
      c.t -= dt;
      if (c.t > 0) {
        const bb = c.bb;
        for (let j = 0; j < this.w.enemies.length; j++) {
          const e = this.w.enemies[j];
          if (e.x < bb.minX || e.x > bb.maxX || e.y < bb.minY || e.y > bb.maxY) continue;
          if (!c.seen.has(e) && !e.phaseLock && !e.def.boss && !e.parent?.phaseLock && this.w.targetable(e) && pointInPoly(e.x, e.y, c.pts)) {
            c.seen.add(e);
            e.sealed = Math.max(e.sealed, 0.7);
            this.trigger('W2');
          }
        }
        this.circles[cw++] = c;
      }
    }
    this.circles.length = cw;

    // 墨池原地压缩 + 平方距离
    let fw = 0;
    for (let i = 0; i < this.fields.length; i++) {
      const f = this.fields[i];
      f.t -= dt;
      if (f.t > 0) {
        if (f.follow) { f.x = this.w.player.x; f.y = this.w.player.y - 70; }
        if (f.damage) {
          for (let j = 0; j < this.w.enemies.length; j++) {
            const e = this.w.enemies[j];
            if (!this.w.targetable(e)) continue;
            const dx = e.x - f.x, dy = e.y - f.y, rr = f.r + e.radius;
            if (dx * dx + dy * dy < rr * rr) this.w.damage(e, f.damage * dt, e.x, e.y, true, f.source);
          }
        }
        if (f.clear) {
          const fr2 = f.r * f.r;
          const bl = this.w.bullets.list;
          for (let j = 0; j < bl.length; j++) {
            const b = bl[j];
            if (b.dead || b.hard) continue;
            const dx = b.x - f.x, dy = b.y - f.y;
            if (dx * dx + dy * dy < fr2) { b.dead = true; this.w.fx.gold(b.x, b.y); }
          }
        }
        if (glowPulse) this.w.fx.glowSplat(f.x, f.y, f.r, [0.02, 0.06, 0.08]);
        this.fields[fw++] = f;
      }
    }
    this.fields.length = fw;

    // 回笔再斩原地压缩
    let ew = 0;
    const bw = this.brushMods.width;
    for (let i = 0; i < this.echoes.length; i++) {
      const e = this.echoes[i];
      const old = e.t;
      e.t -= dt;
      if (e.t > 0) {
        if (e.t <= 0.5) {
          const n = e.pts.length >> 1;
          const begin = Math.max(0, Math.floor((1 - Math.min(0.5, old) / 0.5) * (n - 1)));
          const end = Math.min(n - 2, Math.floor((1 - Math.max(0, e.t) / 0.5) * (n - 1)));
          for (let k = 0; k < this.w.enemies.length; k++) {
            const target = this.w.enemies[k];
            if (e.seen.has(target) || !this.w.targetable(target)) continue;
            const rr = (target.radius + bw) ** 2;
            for (let j = begin; j <= end; j++) {
              const idx = (n - 2 - j) * 2;
              if (segDist2(target.x, target.y, e.pts[idx], e.pts[idx + 1], e.pts[idx + 2], e.pts[idx + 3]) < rr) {
                e.seen.add(target);
                this.w.damage(target, e.damage, target.x, target.y, true, 'ink');
                this.w.fx.hit(target.x, target.y, [1.5, 0.4, 0.2], 6);
                break;
              }
            }
          }
        }
        this.echoes[ew++] = e;
      }
    }
    this.echoes.length = ew;
  }
}

// P4-05b：可见敌机巡逻、最低开火频率与整组弹预算（零分配计数、WeakMap 发射者缓存、非 Boss 空批快速短路）。
import { Scope } from '../core/tasks';
import type { Enemy } from './enemy';
import type { Bullet } from './bullets';

export const DENSITY_LIMITS: Record<number, { enemies: number; bullets: number; bossBullets: number }> = {
  1: { enemies: 10, bullets: 60, bossBullets: 60 },
  2: { enemies: 14, bullets: 60, bossBullets: 60 },
};
export const MINIMUM_FIRE: Record<number, { interval: number; speed: number }> = {
  1: { interval: 2.2, speed: 190 },
  2: { interval: 1.6, speed: 210 },
};

export interface AttackContext { stage: number; boss: string; phase: number; phaseName: string; attack: string; time: number }
export interface AttackAttempt extends AttackContext { size: number; groupSize: number; existing: number; cap: number; rejected: boolean; reason: string; guardExisting?: number }

export class Density {
  readonly attackLog: AttackAttempt[] = [];
  private batches: Map<Scope, { shots: Bullet[]; attacks: Map<string, { context: AttackContext; size: number }> }> | null = null;
  private scopeOwner = new WeakMap<Scope, Enemy>();
  normalLimitOverride: number | null = null;
  /** 难度的 enemyCount：同屏敌机上限按它放缩，普通敌弹上限按 (1+它)/2 放缩。 */
  scale = 1;
  /** 同屏普通敌弹上限，由难度表给出。 */
  bulletLimit = 60;
  bulletCap(stage: number): number { return DENSITY_LIMITS[stage] ? this.bulletLimit : Infinity; }
  patrolBodies = 0;
  skippedShots = 0;

  reset(): void {
    this.attackLog.length = 0;
    this.batches = null;
    this.normalLimitOverride = null;
    this.patrolBodies = this.skippedShots = 0;
  }

  /** 注册敌机 scope -> Enemy 映射，令 emitter() 达到 O(1)。 */
  register(e: Enemy): void {
    this.scopeOwner.set(e.scope, e);
  }

  count(enemies: readonly Enemy[]): number {
    let n = 0;
    for (let i = 0; i < enemies.length; i++) {
      const e = enemies[i];
      if (!e.dead && !e.data.densityQueued && e.data.contentRole === 'normal' && !e.def.boss) n++;
    }
    return n;
  }

  limit(stage: number): number {
    return this.normalLimitOverride ?? Math.round((DENSITY_LIMITS[stage]?.enemies ?? Infinity) * this.scale);
  }

  queue(e: Enemy, stage: number, enemies: readonly Enemy[]): void {
    if (e.data.contentRole !== 'normal' || e.def.boss || this.count(enemies) <= this.limit(stage)) return;
    e.data.densityQueued = true; e.data.densityAlpha = e.alpha; e.alpha = 0; e.scope.paused = true;
  }

  release(stage: number, enemies: readonly Enemy[]): void {
    let available = this.limit(stage) - this.count(enemies);
    if (available <= 0) return;
    for (let i = 0; i < enemies.length && available > 0; i++) {
      const e = enemies[i];
      if (!e.dead && e.data.densityQueued) {
        e.data.densityQueued = false; e.alpha = e.data.densityAlpha; e.scope.paused = false; available--;
      }
    }
  }

  visible(e: Enemy): boolean {
    if (e.dead || e.alpha <= 0 || e.data.densityQueued) return false;
    const { w, h, pivot } = e.info;
    const sx = e.scaleX * (e.mirror ? -1 : 1), sy = e.scaleY;
    const c = Math.cos(e.angle), s = Math.sin(e.angle);
    const x0 = (-0.5 * w - pivot[0]) * sx, x1 = (0.5 * w - pivot[0]) * sx;
    const y0 = (-0.5 * h - pivot[1]) * sy, y1 = (0.5 * h - pivot[1]) * sy;
    const ax = e.x + x0 * c - y0 * s, ay = e.y + x0 * s + y0 * c;
    const bx = e.x + x1 * c - y0 * s, by = e.y + x1 * s + y0 * c;
    const cx = e.x + x0 * c - y1 * s, cy = e.y + x0 * s + y1 * c;
    const dx = e.x + x1 * c - y1 * s, dy = e.y + x1 * s + y1 * c;
    const maxX = Math.max(ax, bx, cx, dx), minX = Math.min(ax, bx, cx, dx);
    if (maxX <= 0 || minX >= 900) return false;
    const maxY = Math.max(ay, by, cy, dy), minY = Math.min(ay, by, cy, dy);
    return maxY > 0 && minY < 1200;
  }

  visibleCount(enemies: readonly Enemy[]): number {
    let n = 0;
    for (let i = 0; i < enemies.length; i++) {
      const e = enemies[i];
      if (e.data.contentRole === 'normal' && !e.def.boss && this.visible(e)) n++;
    }
    return n;
  }

  emitter(enemies: readonly Enemy[]): Enemy | undefined {
    for (let scope = Scope.current; scope; scope = scope.parent ?? null) {
      const cached = this.scopeOwner.get(scope);
      if (cached) { if (!cached.dead) return cached; continue; }
      for (let i = 0; i < enemies.length; i++) {
        const e = enemies[i];
        if (!e.dead && e.scope === scope) { this.scopeOwner.set(scope, e); return e; }
      }
    }
    return undefined;
  }

  recordFire(enemies: readonly Enemy[], time: number): void {
    const e = this.emitter(enemies);
    if (e?.data.contentRole === 'normal' && !e.def.boss) e.data.densityLastFire = time;
  }

  beginBossBatch(): void {
    if (!this.batches) this.batches = new Map();
    else this.batches.clear();
  }

  recordAttack(context: AttackContext, size: number, existing: number, cap: number, rejected: boolean, groupSize = size, reason = 'density'): void {
    this.attackLog.push({ ...context, size, groupSize, existing, cap, rejected, reason });
  }

  trackBossShots(shots: Bullet[], context: AttackContext | null): void {
    if (!context || !this.batches || !Scope.current) return;
    let group = this.batches.get(Scope.current);
    if (!group) {
      group = { shots: [], attacks: new Map() };
      this.batches.set(Scope.current, group);
    }
    for (let i = 0; i < shots.length; i++) group.shots.push(shots[i]);
    let attack = group.attacks.get(context.attack);
    if (!attack) {
      attack = { context, size: 0 };
      group.attacks.set(context.attack, attack);
    }
    attack.size += shots.length;
  }

  finishBossBatch(stage: number, bullets: readonly Bullet[]): void {
    const batches = this.batches;
    if (!batches || batches.size === 0) return;
    const defaultCap = DENSITY_LIMITS[stage]?.bossBullets ?? Infinity;
    const pending = new Set<Bullet>();
    for (const g of batches.values()) for (let i = 0; i < g.shots.length; i++) pending.add(g.shots[i]);
    let existing = 0;
    for (let i = 0; i < bullets.length; i++) {
      const b = bullets[i];
      if (!b.dead && !pending.has(b)) existing++;
    }
    let used = existing;
    for (const group of batches.values()) {
      let isPaperDragon = false;
      for (const a of group.attacks.values()) if (a.context.boss === '纸龙') { isPaperDragon = true; break; }
      const cap = isPaperDragon ? 112 : defaultCap;
      let aliveCount = 0;
      for (let i = 0; i < group.shots.length; i++) if (!group.shots[i].dead) aliveCount++;
      if (!aliveCount) continue;
      const rejected = used + aliveCount > cap;
      for (const a of group.attacks.values()) this.recordAttack(a.context, a.size, used, cap, rejected, aliveCount);
      if (rejected) {
        for (let i = 0; i < group.shots.length; i++) group.shots[i].dead = true;
        this.skippedShots++;
      } else used += aliveCount;
    }
    batches.clear();
  }

  allowFire(stage: number, enemies: readonly Enemy[], bullets: number, count: number, boss: boolean): boolean {
    const cfg = DENSITY_LIMITS[stage];
    if (!cfg) return true;
    if (boss && this.batches && Scope.current) return true;
    const ordinary = this.emitter(enemies)?.data.contentRole === 'normal';
    if (!boss && !ordinary) return true;
    if (bullets + count <= (boss ? cfg.bossBullets : this.bulletCap(stage))) return true;
    this.skippedShots++;
    return false;
  }
}

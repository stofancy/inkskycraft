// 主动技能系统（dev 迁移）：T 炽翼 / Y 替身 / G 重炮（南明离火·诛仙剑阵·五雷正法）/ H 蜃影 / B 雷池。
import { HeavyCannon, CANNON_NAMES } from './heavy-cannon';
import { publicURL } from '../core/assets';
import { clamp, segDist2 } from '../core/math';
import { CURVES } from '../ui/motion';
import { PK } from '../gl/particles';
import { RS } from '../gl/ribbons';
import { PLAY_W, PLAY_H, type Action, type SkillSlot } from '../types';
import type { Enemy } from './enemy';
import type { World } from './world';
import { auraLine, auraRing } from './aura';

export const SKILL_IDS = ['chaifa', 'tishen', 'zhongpao', 'shenying', 'bilei'] as const;
export type SkillId = typeof SKILL_IDS[number];

export const SKILL_RULES = {
  chaifa: { name: '炽翼', key: 'T', action: 'skill1' as Action, cooldown: 20, duration: 5 },
  tishen: { name: '替身', key: 'Y', action: 'skill2' as Action, cooldown: 16, duration: 6 },
  zhongpao: { name: '重炮', key: 'G', action: 'skill3' as Action, cooldown: 18, duration: 0 },
  shenying: { name: '蜃影', key: 'H', action: 'skill4' as Action, cooldown: 22, duration: 8 },
  bilei: { name: '雷池', key: 'B', action: 'skill5' as Action, cooldown: 14, duration: 3 },
} as const;

export function filterSkills(value: unknown): SkillId[] {
  return Array.isArray(value) ? [...new Set(value.filter((id): id is SkillId => SKILL_IDS.includes(id)))] : [];
}

interface Decoy {
  x: number; y: number; vx: number; hits: number; left: number; expires: number; age: number;
  fromX: number; fromY: number; openX: number; openY: number; rushing: boolean; dx: number; dy: number;
}
interface ReturnShot { x: number; y: number; vx: number; vy: number; target: Enemy | null; damage: number; homing: boolean }
interface Unlock { id: SkillId; x: number; y: number; age: number }

export class Skills {
  readonly unlocked = new Set<SkillId>(SKILL_IDS);
  readonly cooldowns: Record<SkillId, number> = { chaifa: 0, tishen: 0, zhongpao: 18, shenying: 0, bilei: 0 };
  readonly stats = { uses: { chaifa: 0, tishen: 0, zhongpao: 0, shenying: 0, bilei: 0 }, decoyHits: 0, reflected: 0, perfect: 0, damage: 0 };
  boostLeft = 0;
  mirrorLeft = 0;
  shieldLeft = 0;
  mirrorFlash = 0;
  cannonCharges = 1;
  readonly cannonMaxCharges = 3;
  readonly cannon: HeavyCannon;
  decoys: Decoy[] = [];
  returns: ReturnShot[] = [];
  echoPos = { x: PLAY_W / 2, y: 900 };
  unlocks: Unlock[] = [];
  private flashes: { x: number; y: number; left: number }[] = [];
  private arcs: { pts: number[]; left: number }[] = [];
  private heatClock = 0;
  private mirrorAim = 0;
  private mirrorAge = 0;
  private mirrorFireCd = 0;
  private pearls = 0;
  private valveLeft = 0;
  private rodAfter = 0;
  private readiness = new Map<SkillId, boolean>();
  private readonly slotsCache: SkillSlot[] = SKILL_IDS.map(id => ({
    id, name: SKILL_RULES[id].name, key: SKILL_RULES[id].key, icon: publicURL(`art/icons/skills/${id}.png`),
    cooldown: 0, cooldownMax: SKILL_RULES[id].cooldown, ready: false, visible: false, active: 0,
  }));

  get mirrorPosition() {
    const p = this.w.player;
    let x = PLAY_W - p.x;
    if (Math.abs(x - p.x) < 240) x = p.x <= PLAY_W / 2 ? p.x + 240 : p.x - 240;
    return { x: clamp(x, 26, 874), y: p.y };
  }

  constructor(readonly w: World) {
    this.cannon = new HeavyCannon(w);
  }

  get boosted() { return this.boostLeft > 0; }
  get cannonLevel(): 1 | 2 | 3 {
    const lv = this.w.inkScore?.levels[this.w.player.weapon] ?? 0;
    return lv >= 2 ? 3 : lv >= 1 ? 2 : 1;
  }
  get shieldRadius() { return 110; }

  resetRun(): void {
    this.unlocked.clear();
    for (const id of SKILL_IDS) {
      this.unlocked.add(id);
      this.cooldowns[id] = 0;
      this.stats.uses[id] = 0;
    }
    this.cannonCharges = 1;
    this.cooldowns.zhongpao = SKILL_RULES.zhongpao.cooldown;
    this.stats.decoyHits = this.stats.reflected = this.stats.perfect = this.stats.damage = 0;
    this.clearEffects();
  }

  clearEffects(): void {
    this.boostLeft = this.mirrorLeft = this.shieldLeft = this.mirrorFlash = 0;
    this.decoys = [];
    this.cannon.clear();
    this.returns = [];
    this.arcs = [];
    this.flashes = [];
    this.unlocks = [];
    this.heatClock = this.mirrorAim = this.pearls = this.mirrorAge = this.mirrorFireCd = this.valveLeft = this.rodAfter = 0;
    this.readiness.clear();
  }

  setUnlocked(ids: unknown): void {
    this.unlocked.clear();
    for (const id of filterSkills(ids)) this.unlocked.add(id);
  }

  unlock(id: SkillId, x = this.w.player.x, y = this.w.player.y): void {
    if (this.unlocked.has(id)) return;
    this.unlocked.add(id);
    this.unlocks.push({ id, x, y, age: 0 });
    this.w.audio.sfx('skill_unlock');
  }

  beginFrame(dt: number, readInput = true): void {
    for (const id of SKILL_IDS) {
      if (id !== 'zhongpao') this.cooldowns[id] = this.cooldowns[id] <= dt + 1e-9 ? 0 : this.cooldowns[id] - dt;
    }
    if (this.unlocked.has('zhongpao') && this.cannonCharges < this.cannonMaxCharges) {
      const interval = SKILL_RULES.zhongpao.cooldown;
      this.cooldowns.zhongpao -= dt;
      while (this.cooldowns.zhongpao <= 1e-9 && this.cannonCharges < this.cannonMaxCharges) {
        this.cannonCharges++;
        this.cooldowns.zhongpao += interval;
      }
      if (this.cannonCharges === this.cannonMaxCharges) this.cooldowns.zhongpao = 0;
    }
    const hot = this.boostLeft > 0;
    this.boostLeft = this.boostLeft <= dt + 1e-9 ? 0 : this.boostLeft - dt;
    if (hot && !this.boostLeft) {
      this.valveLeft = 0.3;
      const p = this.w.player;
      this.w.audio.sfx('hit_armor');
      for (let i = 0; i < 20; i++) {
        this.w.fx.emitHigh({ x: p.x, y: p.y + 25, vx: (Math.random() - 0.5) * 180, vy: 60 + Math.random() * 100, life: 0.55, size: 10, sizeEnd: 32, r: 0.9, g: 0.95, b: 1, a: 0.75, kind: PK.SmokeShape });
      }
    }
    const mirrored = this.mirrorLeft > 0, rod = this.shieldLeft > 0;
    this.mirrorLeft = this.mirrorLeft <= dt + 1e-9 ? 0 : this.mirrorLeft - dt;
    this.shieldLeft = this.shieldLeft <= dt + 1e-9 ? 0 : this.shieldLeft - dt;
    this.mirrorFlash = Math.max(0, this.mirrorFlash - dt);
    if (mirrored && !this.mirrorLeft) this.endMirror();
    if (rod && !this.shieldLeft) this.rodAfter = 0.3;
    this.valveLeft = Math.max(0, this.valveLeft - dt);
    this.rodAfter = Math.max(0, this.rodAfter - dt);
    const inp = this.w.input;
    if (readInput && this.w.player.alive && this.w.player.entering <= 0 && !this.w.trial && !this.w.stageSealed) {
      for (const id of SKILL_IDS) {
        const act = SKILL_RULES[id].action;
        const trig = inp.buffered ? inp.buffered(act) : inp.pressed(act);
        if (trig && this.use(id)) inp.consume?.(act);
      }
    }
    for (const slot of this.slots()) {
      this.readiness.set(slot.id as SkillId, slot.ready);
    }
  }

  use(id: SkillId): boolean {
    const p = this.w.player, w = this.w, rules = SKILL_RULES[id];
    if (!p.alive || p.entering > 0 || !this.unlocked.has(id) || (id !== 'zhongpao' && this.cooldowns[id] > 0)) return false;
    if (id === 'zhongpao' && (this.cannonCharges <= 0 || this.cannon.active)) return false;
    if (id !== 'zhongpao') this.cooldowns[id] = rules.cooldown;
    this.stats.uses[id]++;
    if (id === 'chaifa') this.boostLeft = rules.duration;
    if (id === 'tishen') {
      this.decoys = [[-95, -20], [95, -20], [0, -120]].map(([dx, dy], i) => ({
        x: p.x, y: p.y, vx: i, hits: 0, left: rules.duration, expires: w.real + rules.duration, age: 0,
        fromX: p.x, fromY: p.y, openX: clamp(p.x + dx, 26, 874), openY: Math.max(30, p.y + dy), rushing: false, dx, dy,
      }));
    }
    if (id === 'shenying') {
      this.mirrorLeft = rules.duration;
      this.mirrorAge = 0;
      this.pearls = 0;
      this.echoPos = { x: p.x, y: p.y };
      w.fx.shockwave(p.x, p.y, 100, 3, 0.3);
    }
    if (id === 'bilei') this.shieldLeft = rules.duration;
    if (id === 'zhongpao') {
      this.cannon.start(p.weapon, this.cannonLevel);
      this.cannonCharges--;
      if (this.cooldowns.zhongpao === 0) this.cooldowns.zhongpao = rules.cooldown;
    } else w.audio.sfx(id === 'bilei' ? 'thunder' : 'powerup');
    w.ui.popup(p.x, p.y - 65, id === 'zhongpao' ? CANNON_NAMES[p.weapon] : rules.name, 'info', `skill:${id}`);
    return true;
  }

  aimTarget(x: number, y: number, tracking = false): { x: number; y: number } {
    const available = this.decoys.filter(d => d.left > 0 && d.hits < 14);
    if (available.length) return available.reduce((a, b) => Math.hypot(a.x - x, a.y - y) < Math.hypot(b.x - x, b.y - y) ? a : b);
    if (this.mirrorLeft > 0 && !tracking && this.mirrorAim++ % 2 === 0) return this.echoPos;
    return this.w.player;
  }

  update(realDt: number, dt: number): void {
    const w = this.w, p = w.player;
    if (!p.alive) { this.clearEffects(); return; }
    if (this.boosted) {
      this.heatClock += realDt;
      if (this.heatClock >= 0.08) {
        this.heatClock %= 0.08;
        w.fx.shockwave(p.x, p.y, 72, 1.6, 0.16);
      }
      for (const side of [-1, 1]) {
        w.fx.emitHigh({ x: p.x + side * 13, y: p.y + 45, vy: 180, life: 0.18, size: 7, sizeEnd: 0, r: 2.5, g: 2.3, b: 1.9, a: 0.8, kind: PK.Ember });
      }
    }
    this.updateDecoys(realDt);
    if (this.mirrorLeft > 0) {
      this.mirrorAge += realDt;
      const pos = this.mirrorPosition, k = CURVES.cubic(clamp(this.mirrorAge / 0.3, 0, 1));
      this.echoPos.x = p.x + (pos.x - p.x) * k;
      this.echoPos.y = p.y;
      this.mirrorFireCd -= dt;
      if (p.firing && this.mirrorFireCd <= 0) {
        this.mirrorFireCd = 0.16;
        const target = this.nearest(this.echoPos.x, this.echoPos.y, null);
        if (target) {
          const a = Math.atan2(target.y - this.echoPos.y, target.x - this.echoPos.x);
          this.returns.push({ x: this.echoPos.x, y: this.echoPos.y - 24, vx: Math.cos(a) * 950, vy: Math.sin(a) * 950, homing: false, target, damage: 14 });
        }
      }
    }
    this.cannon.update(dt > 0 ? realDt : 0);
    let rw = 0;
    for (let i = 0; i < this.returns.length; i++) {
      const shot = this.returns[i];
      const x = shot.x, y = shot.y;
      if (shot.homing) {
        if (!shot.target || !w.targetable(shot.target)) shot.target = this.nearest(shot.x, shot.y, null);
        if (!shot.target) continue;
        const angle = Math.atan2(shot.target.y - shot.y, shot.target.x - shot.x), speed = Math.hypot(shot.vx, shot.vy);
        shot.vx = Math.cos(angle) * speed; shot.vy = Math.sin(angle) * speed;
      }
      shot.x += shot.vx * dt; shot.y += shot.vy * dt;
      const e = w.shotHit(shot.x, shot.y, 5, x, y);
      if (e) { this.deal(e, shot.damage); continue; }
      if (shot.x > -80 && shot.x < 980 && shot.y > -80 && shot.y < 1280) this.returns[rw++] = shot;
    }
    this.returns.length = rw;
    let aw = 0;
    for (let i = 0; i < this.arcs.length; i++) { const a = this.arcs[i]; if ((a.left -= realDt) > 0) this.arcs[aw++] = a; }
    this.arcs.length = aw;
    let fw = 0;
    for (let i = 0; i < this.flashes.length; i++) { const f = this.flashes[i]; if ((f.left -= realDt) > 0) this.flashes[fw++] = f; }
    this.flashes.length = fw;
  }

  private updateDecoys(dt: number): void {
    const w = this.w;
    let dw = 0;
    for (let i = 0; i < this.decoys.length; i++) {
      const d = this.decoys[i];
      const oldX = d.x, oldY = d.y;
      d.age += dt;
      d.left = Math.max(0, d.expires - w.real);
      if (d.left <= 1e-9 || d.hits >= 14) d.rushing = true;
      if (d.age < 0.25) {
        const k = CURVES.cubic(d.age / 0.25);
        d.x = d.fromX + (d.openX - d.fromX) * k;
        d.y = d.fromY + (d.openY - d.fromY) * k;
        this.decoys[dw++] = d;
        continue;
      }
      if (d.rushing) {
        const target = this.nearest(d.x, d.y, null);
        if (!target) {
          w.fx.burst(d.x, d.y, 12, 140, [1.5, 0.7, 0.2], 0.25);
          continue;
        }
        const dx = target.x - d.x, dy = target.y - d.y, dist = Math.hypot(dx, dy) || 1;
        const step = 1200 * dt;
        d.x += (dx / dist) * Math.min(dist, step);
        d.y += (dy / dist) * Math.min(dist, step);
        if (dist <= step + target.radius + 16 || w.shotHit(d.x, d.y, 18, oldX, oldY)) {
          this.deal(target, 70 + d.hits * 8);
          w.fx.burst(d.x, d.y, 16, 200, [1.9, 0.75, 0.18], 0.35);
          w.audio.sfx('explode_s', { vol: 0.5 });
          continue;
        }
      } else {
        d.x = clamp(w.player.x + d.dx, 26, 874);
        d.y = Math.max(30, w.player.y + d.dy);
      }
      this.decoys[dw++] = d;
    }
    this.decoys.length = dw;
  }

  private endMirror(): void {
    const w = this.w, e = this.echoPos;
    for (let i = 0; i < 16; i++) {
      w.fx.emitHigh({ x: e.x, y: e.y, vx: (Math.random() - 0.5) * 180, vy: (Math.random() - 0.5) * 130, life: 0.6, size: 14, sizeEnd: 44, r: 0.55, g: 0.75, b: 0.85, a: 0.65, kind: PK.SmokeShape });
    }
    for (let i = 0; i < this.pearls; i++) {
      const a = (i * Math.PI * 2) / Math.max(1, this.pearls), target = this.nearest(e.x, e.y, null);
      if (target) this.returns.push({ x: e.x + Math.cos(a) * 72, y: e.y + Math.sin(a) * 72, vx: Math.cos(a) * 700, vy: Math.sin(a) * 700, homing: true, target, damage: 45 });
    }
    this.pearls = 0;
  }

  private nearest(x: number, y: number, seen: ReadonlySet<number> | null): Enemy | null {
    let best: Enemy | null = null, bd2 = Infinity;
    for (let i = 0; i < this.w.enemies.length; i++) {
      const e = this.w.enemies[i];
      if (seen?.has(e.id) || e.x < 0 || e.x > PLAY_W || e.y < 0 || e.y > PLAY_H || !this.w.targetable(e)) continue;
      const dx = e.x - x, dy = e.y - y, d2 = dx * dx + dy * dy;
      if (d2 < bd2) { bd2 = d2; best = e; }
    }
    return best;
  }

  private deal(e: Enemy, amount: number): void {
    const before = e.hp;
    this.w.damage(e, amount, e.x, e.y, true, 'neutral');
    this.stats.damage += Math.max(0, before - e.hp);
  }

  /** 子弹移动后、玩家碰撞前做扫掠拦截，高速弹也会命中替身与雷池。 */
  intercept(): void {
    const w = this.w, p = w.player;
    const hasShield = this.shieldLeft > 0, hasDecoys = this.decoys.length > 0, hasMirror = this.mirrorLeft > 0;
    if (!hasShield && !hasDecoys && !hasMirror) return;
    const bodyR = 24;
    for (let bi = 0; bi < w.bullets.list.length; bi++) {
      const b = w.bullets.list[bi];
      if (b.dead || b.hard || b.age < b.delay) continue;
      const ax = b.x - b.dx * b.speed * w.dt, ay = b.y - b.dy * b.speed * w.dt, bx = b.x, by = b.y;
      if (hasShield) {
        const sr = this.shieldRadius + b.radius, sr2 = sr * sr;
        if (segDist2(p.x, p.y, ax, ay, bx, by) <= sr2) {
          b.dead = true;
          this.stats.reflected++;
          let bestE: Enemy | null = null, bestD2 = 300 * 300;
          for (let ei = 0; ei < w.enemies.length; ei++) {
            const e = w.enemies[ei];
            if (!w.targetable(e)) continue;
            const dx = e.x - bx, dy = e.y - by, d2 = dx * dx + dy * dy;
            if (d2 <= bestD2) { bestD2 = d2; bestE = e; }
          }
          if (bestE) {
            this.arcs.push({ pts: [bx, by, (bx + bestE.x) / 2 + 14, (by + bestE.y) / 2 - 10, bestE.x, bestE.y], left: 0.16 });
            this.deal(bestE, 15);
            w.fx.hit(bestE.x, bestE.y, [0.6, 1.2, 1.8], 3);
          }
          this.flashes.push({ x: bx, y: by, left: 0.14 });
          w.fx.burst(bx, by, 8, 110, [0.8, 1.1, 1.9], 0.2);
          continue;
        }
      }
      const br2 = (bodyR + b.radius) ** 2;
      for (let di = 0; di < this.decoys.length; di++) {
        const d = this.decoys[di];
        if (d.hits < 14 && segDist2(d.x, d.y, ax, ay, bx, by) < br2) {
          b.dead = true;
          d.hits++;
          this.stats.decoyHits++;
          w.fx.burst(b.x, b.y, 5, 70, [1.5, 0.6, 0.12], 0.15);
          if (d.hits === 14) d.rushing = true;
          break;
        }
      }
      if (!b.dead && hasMirror && segDist2(this.echoPos.x, this.echoPos.y, ax, ay, bx, by) < br2) {
        b.dead = true;
        this.mirrorFlash = 0.12;
        this.pearls = Math.min(20, this.pearls + 1);
        w.fx.shockwave(this.echoPos.x, this.echoPos.y, 75, 1.5, 0.25);
      }
    }
  }

  slots(): SkillSlot[] {
    const out = this.slotsCache;
    for (let i = 0; i < SKILL_IDS.length; i++) {
      const id = SKILL_IDS[i], slot = out[i];
      slot.name = id === 'zhongpao' ? CANNON_NAMES[this.cannon.color ?? this.w.player.weapon] : SKILL_RULES[id].name;
      slot.cooldown = this.cooldowns[id];
      slot.cooldownMax = SKILL_RULES[id].cooldown;
      slot.ready = id === 'zhongpao' ? this.cannonCharges > 0 && !this.cannon.active : this.cooldowns[id] === 0;
      slot.visible = this.unlocked.has(id);
      slot.active = id === 'chaifa' ? this.boostLeft : id === 'shenying' ? this.mirrorLeft : id === 'bilei' ? this.shieldLeft : 0;
      slot.value = id === 'zhongpao' ? `${this.cannonCharges}/${this.cannonMaxCharges} 发` : undefined;
      slot.fill = id === 'zhongpao' ? 1 - this.cooldowns.zhongpao / SKILL_RULES.zhongpao.cooldown : undefined;
    }
    return out;
  }

  draw(): void {
    const w = this.w, p = w.player, r = w.r;
    const pInfo = r.atlas.get('player');
    for (const d of this.decoys) {
      const k = clamp(d.age / 0.25, 0, 1);
      const sx = 0.62 * Math.max(0.08, Math.abs(Math.cos((1 - k) * Math.PI * 2)));
      const rot = Math.sin(w.real * 2 + d.vx) * 0.12;
      r.air.push(pInfo, d.x, d.y, rot, sx, 0.62, 0, 0, 0.2, 0.96, 0.9, 0.78, 0.85);
    }
    if (this.mirrorLeft > 0) {
      const e = this.echoPos, shimmer = Math.sin(w.real * 9) * 3;
      r.player.push(pInfo, e.x, e.y, 0, -1, 1, 0, 0, 0.9, 0.55, 1.15, 1.35, 0.78);
      auraRing(r.ribbonTop, e.x, e.y, 54 + shimmer, 68, [0.65, 1, 1.2], 0.75, 0, 2.5);
      if (this.mirrorAge < 0.3) r.ribbonMid.line(p.x, p.y, e.x, e.y, 26, RS.InkHalo, 0.55, 0.85, 1, 0.5);
      for (let i = 0; i < this.pearls; i++) {
        const a = w.real * 2 + (i * Math.PI * 2) / Math.max(1, this.pearls);
        r.bullets.add(e.x + Math.cos(a) * 72, e.y + Math.sin(a) * 72, 0, 5, 0, 1.1, 1.4, 1.8, 1, 0.6, 0.25);
      }
      if (this.mirrorFlash > 0) auraRing(r.ribbonTop, e.x, e.y, 90 * (1 - this.mirrorFlash / 0.12) + 20, 70, [0.6, 1.2, 1.5], this.mirrorFlash / 0.12);
    }
    this.cannon.draw();
    for (const s of this.returns) {
      r.bullets.add(s.x, s.y, Math.atan2(s.vy, s.vx), 7, 1, 0.45, 0.9, 1.8, w.real, 1, 0.2);
      r.ribbonMid.line(s.x - s.vx * 0.025, s.y - s.vy * 0.025, s.x, s.y, 2, s.homing ? RS.Trail : RS.Lightning, 0.6, 1.1, 1.9, 0.9);
    }
    for (const a of this.arcs) auraLine(r.ribbonMid, a.pts, 3, [0.6, 1.1, 1.8], a.left / 0.16, RS.Lightning);
    for (const f of this.flashes) {
      const k = f.left / 0.14;
      r.bullets.add(f.x, f.y, 0, 10 + 14 * (1 - k), 0, 1.8, 1.6, 2.6, 1, 1, 0.6);
      auraRing(r.ribbonTop, f.x, f.y, 6 + 16 * (1 - k), 6 + 16 * (1 - k), [1.3, 1, 2.2], k, 0, 1.5);
    }
    if (this.shieldLeft > 0) {
      const k = Math.min(1, (SKILL_RULES.bilei.duration - this.shieldLeft) / 0.15);
      const fade = Math.min(1, this.shieldLeft / 0.5);
      r.leichi?.set(p.x, p.y, this.shieldRadius, k, fade, w.real, this.flashes.slice(-8).map(f => ({ x: f.x, y: f.y, age: 0.14 - f.left })));
    }
    if (this.boosted) {
      for (const side of [-1, 1]) {
        const pts: number[] = [];
        for (let i = 0; i <= 8; i++) pts.push(p.x + side * (38 + Math.sin(w.real * 25 + i) * 5), p.y - 45 + i * 15);
        auraLine(r.ribbonTop, pts, 2, [2, 0.45, 0.08], 0.65);
      }
      r.ribbonMid.line(p.x, p.y + 35, p.x, p.y + 130, 17, RS.AuraFire, 2.4, 0.65, 0.12, 0.85);
    }
    if (this.valveLeft > 0) {
      for (const side of [-1, 1]) {
        r.ribbonTop.line(p.x + side * 22 * (this.valveLeft / 0.3), p.y + 14, p.x + side * 4, p.y + 14, 5, RS.Brush, 0.45, 0.3, 0.12, 0.9);
      }
    }
  }
}

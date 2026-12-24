// 三色重炮（dev 迁移）：南明离火 / 诛仙剑阵 / 五雷正法，使用局部体积特效与安全上限。
import { clamp } from '../core/math';
import { PLAY_W, PLAY_H, type WeaponColor } from '../types';
import { RS, type RibbonBatch } from '../gl/ribbons';
import { PK } from '../gl/particles';
import { EV } from '../gl/elemental-vfx';
import { drawMuzzle } from '../art/zhuque-fx';
import { chant } from '../stages/shouts';
import type { World } from './world';
import type { Enemy } from './enemy';

export const CANNON_NAMES: Record<WeaponColor, string> = { red: '南明离火', blue: '诛仙剑阵', purple: '五雷正法' };
const COLORS: Record<WeaponColor, [number, number, number]> = {
  red: [2.5, 0.48, 0.08],
  blue: [0.25, 1.7, 1.8],
  purple: [1.35, 0.55, 2.8],
};
const ease = (t: number) => 1 - (1 - clamp(t, 0, 1)) ** 3;

/** 莲花炸开、第一剑、第一道雷各在哪一秒。喊到「敕」就是这一刻，招式不等人。 */
const FIRE: Record<WeaponColor, number> = { red: .78, blue: .94, purple: 1 };
const REST = { charge: 0, kick: 0 };

interface Bolt { x: number; y: number; at: number; warn: number; final: boolean }
interface Cast {
  color: WeaponColor;
  level: 1 | 2 | 3;
  t: number;
  x: number;
  y: number;
  fromX: number;
  fromY: number;
  target: Enemy | null;
  hits: Set<number>[];
  loosened: Set<number>;
  named: Set<number>;
  bolts: Bolt[];
  bossDealt: number;
  end: number;
  say: (t: number) => void;
}

export class HeavyCannon {
  private cast: Cast | null = null;
  constructor(readonly w: World) {}
  get active() { return !!this.cast; }
  /** 机体的发射姿势：charge 是双翼合成炮口的进度，kick 是出膛后的后坐，随后回落。 */
  get gesture(): { charge: number; kick: number } {
    const c = this.cast;
    if (!c || c.t > .62) return REST;
    if (c.t < .24) return { charge: ease(c.t / .2), kick: 0 };
    return { charge: 0, kick: (.6 + c.level * .15) * (1 - ease((c.t - .24) / .38)) };
  }
  get color() { return this.cast?.color; }
  clear(): void { this.cast = null; }

  private targets(): Enemy[] {
    return this.w.enemies.filter(e => this.w.targetable(e) && !e.invulnerable && e.x >= 0 && e.x <= PLAY_W && e.y >= 0 && e.y <= PLAY_H);
  }

  private isBoss(e: Enemy): boolean {
    for (let o: Enemy | null = e; o; o = o.parent) if (o.phaseLock || o.def.boss) return true;
    return false;
  }

  start(color: WeaponColor, level: 1 | 2 | 3): void {
    if (this.cast) return;
    const w = this.w, g = w.player.gun('gun');
    const target = this.targets().sort((a, b) =>
      Number(this.isBoss(b)) - Number(this.isBoss(a))
      || b.maxHp - a.maxHp
      || Math.hypot(a.x - g.x, a.y - g.y) - Math.hypot(b.x - g.x, b.y - g.y),
    )[0] ?? null;
    const x = color === 'purple' ? PLAY_W / 2 : clamp(target?.x ?? g.x, 25, PLAY_W - 25);
    const y = color === 'purple' ? 100 : clamp(target?.y ?? g.y - 320, 60, PLAY_H - 60);
    this.cast = {
      color,
      level,
      t: 0,
      x,
      y,
      fromX: g.x,
      fromY: g.y,
      target,
      hits: Array.from({ length: 4 }, () => new Set()),
      loosened: new Set(),
      named: new Set(),
      bolts: [],
      bossDealt: 0,
      end: color === 'red' ? [2.68, 3.08, 3.48][level - 1]
        : color === 'blue' ? (level === 3 ? 2.67 : 2.27)
        : [2.74, 3.26, 3.78][level - 1],
      say: chant(w, `cannon-${color}`, FIRE[color]),
    };
    w.audio.sfx('laser_charge', { vol: 0.55, lead: FIRE[color] });
    this.cast.say(0);
  }

  private deal(c: Cast, e: Enemy, amount: number): void {
    const boss = this.isBoss(e);
    const bossCap = 240 + c.level * 80;
    const capped = boss ? Math.min(amount, Math.max(0, bossCap - c.bossDealt)) : amount;
    if (capped <= 0) return;
    const before = e.hp;
    this.w.damage(e, capped, e.x, e.y, true, c.color);
    const actual = Math.max(0, before - e.hp);
    if (boss) c.bossDealt += actual;
    this.w.skills.stats.damage += actual;
  }

  private area(c: Cast, x: number, y: number, r: number, amount: number): void {
    for (const e of this.targets()) {
      if (Math.hypot(e.x - x, e.y - y) <= r + e.radius * 0.6) this.deal(c, e, amount);
    }
  }

  private impact(c: Cast, x: number, y: number, r: number, strength: number): void {
    const w = this.w, col = COLORS[c.color];
    w.fx.shake(strength * 14);
    w.fx.shockwave(x, y, r, 7, 0.32);
    w.r.lights.pulse(x, y, r * 2, col[0], col[1], col[2], 0.3);
    const n = w.player.bombT > 0 ? 16 : 36;
    for (let i = 0; i < n; i++) {
      const a = (i / n) * Math.PI * 2, sp = 180 + (i % 7) * 45;
      w.fx.emit({
        x: x + Math.cos(a) * r * 0.8, y: y + Math.sin(a) * r * 0.6,
        vx: Math.cos(a) * sp, vy: Math.sin(a) * sp, drag: 3,
        life: 0.25 + (i % 3) * 0.07, size: i % 3 === 0 ? 20 : 8, sizeEnd: 1,
        rot: a, spin: 0.7,
        r: col[0] * 0.65, g: col[1] * 0.65, b: col[2] * 0.65,
        r1: col[0] * 0.15, g1: col[1] * 0.15, b1: col[2] * 0.15,
        a: 0.8, kind: i % 3 === 0 ? PK.Flame : PK.Spark,
      });
    }
  }

  private lotus(c: Cast, second = false): void {
    const l = c.level - 1, r = second ? 240 : [140, 180, 220][l];
    this.area(c, c.x, c.y, r, second ? 220 : [180, 260, 300][l]);
    for (const b of this.w.bullets.list) {
      if (!b.dead && !b.hard && b.age >= b.delay && Math.hypot(b.x - c.x, b.y - c.y) <= r) b.dead = true;
    }
    this.impact(c, c.x, c.y, r, second ? 0.64 : 0.5);
    this.w.audio.sfx('explode_l', { vol: 0.75 });
  }

  private swordEnds(c: Cast, i: number): [number, number, number, number] {
    const r = [150, 190, 220][c.level - 1] / Math.SQRT2;
    const sx = i % 2 ? 1 : -1, sy = i < 2 ? -1 : 1;
    return [c.x + sx * r, c.y + sy * r, c.x - sx * r, c.y - sy * r];
  }

  private slash(c: Cast, old: number): void {
    const n = c.level === 1 ? 2 : 4;
    for (let i = 0; i < n; i++) {
      const at = i % 2 ? 1.1 : 0.94;
      if (c.t < at || old >= at + 0.12) continue;
      const [ax, ay, bx, by] = this.swordEnds(c, i);
      const u = clamp((old - at) / 0.12, 0, 1), v = clamp((c.t - at) / 0.12, 0, 1);
      for (const e of this.targets()) {
        if (!c.hits[i].has(e.id) && this.w.hitSegment(e, ax + (bx - ax) * u, ay + (by - ay) * u, ax + (bx - ax) * v, ay + (by - ay) * v, [18, 22, 26][c.level - 1])) {
          c.hits[i].add(e.id);
          this.deal(c, e, [110, 125, 145][c.level - 1]);
          if (!c.loosened.has(e.id)) { c.loosened.add(e.id); e.data.armorBroken = true; }
        }
      }
    }
  }

  private warnBolt(c: Cast, i: number): void {
    const prev = c.bolts.at(-1) ?? c;
    const target = this.targets().sort((a, b) =>
      Number(c.named.has(a.id)) - Number(c.named.has(b.id))
      || b.hp - a.hp
      || Math.hypot(a.x - prev.x, a.y - prev.y) - Math.hypot(b.x - prev.x, b.y - prev.y),
    )[0];
    if (target) c.named.add(target.id);
    const fallback = [[0.26, 0.3], [0.7, 0.38], [0.45, 0.24], [0.3, 0.49], [0.73, 0.51]][i % 5];
    const final = i === 8;
    c.bolts.push({ x: target?.x ?? PLAY_W * fallback[0], y: target?.y ?? PLAY_H * fallback[1], at: 1 + i * 0.26, warn: final ? 0.26 : 0.12, final });
  }

  update(dt: number): void {
    const c = this.cast;
    if (!c || dt <= 0) return;
    const old = c.t;
    c.t += dt;
    c.say(c.t);
    const crossed = (at: number) => old + 1e-8 < at && c.t + 1e-8 >= at;
    const l = c.level - 1, w = this.w;
    if (crossed(0.24)) {
      const g = w.player.gun('gun');
      c.fromX = g.x; c.fromY = g.y;
      w.fx.shake([5, 6.5, 8][l]);
      w.audio.sfx('missile', { vol: 0.7 });
    }
    if (c.color === 'red') {
      if (crossed(0.78)) this.lotus(c);
      if (c.level === 3 && crossed(1.28)) this.lotus(c, true);
      for (let i = 1; i <= [4, 5, 6][l]; i++) if (crossed(0.78 + i * 0.4)) this.area(c, c.x, c.y, [90, 120, 145][l], [15, 20, 25][l]);
    } else if (c.color === 'blue') {
      if (crossed(0.6)) w.audio.sfx('seal', { vol: 0.55 });
      this.slash(c, old);
      if (crossed(0.94)) w.audio.sfx('slash', { vol: 0.7 });
      if (crossed(1.1)) { this.impact(c, c.x, c.y, 180, 0.5); w.audio.sfx('mantra_metal', { vol: 1.3 }); }
      if (c.level === 3 && crossed(1.54)) { this.area(c, c.x, c.y, 85, 240); this.impact(c, c.x, c.y, 220, 0.65); w.audio.sfx('seal', { vol: 0.8 }); }
    } else {
      for (let i = 0; i < [5, 7, 9][l]; i++) {
        const at = 1 + i * 0.26;
        if (crossed(at - (i === 8 ? 0.26 : 0.12))) this.warnBolt(c, i);
        if (crossed(at)) {
          const b = c.bolts[i];
          if (!b) continue;
          this.area(c, b.x, b.y, b.final ? 120 : [50, 60, 70][l], b.final ? 200 : [55, 65, 70][l]);
          this.impact(c, b.x, b.y, b.final ? 220 : 80, b.final ? 0.7 : 0.25);
          // 雷声隔 0.46 秒才响第二回，中间那道用金石声接上，每道雷都听得见。
          if (i % 2) w.audio.sfx('mantra_metal', { take: 1 + i % 3, vol: .9 });
          else w.audio.sfx('thunder', { vol: b.final ? 0.85 : 0.45 });
        }
      }
    }
    this.particles(c, old);
    if (c.t >= c.end) this.cast = null;
  }

  private particles(c: Cast, old: number): void {
    if (c.t < 0.78) return;
    const w = this.w, col = COLORS[c.color], red = c.color === 'red', blue = c.color === 'blue';
    for (let tick = Math.floor(old * 24) + 1; tick <= Math.floor(c.t * 24); tick++) {
      const radius = red ? [90, 120, 145][c.level - 1] : blue ? 95 : 170;
      const a = tick * 2.399, rr = radius * (0.5 + (tick % 5) * 0.12);
      const bolt = c.bolts.at(-1), cx = red || blue ? c.x : bolt?.x ?? c.x, cy = red || blue ? c.y : bolt?.y ?? c.y;
      const x = cx + Math.cos(a) * rr, y = cy + Math.sin(a) * rr * 0.65;
      w.fx.emit({
        x, y, vx: Math.cos(a) * (red ? 110 : 65), vy: Math.sin(a) * 60 - (red ? 90 : 35),
        life: 0.55, size: red ? 22 : 16, sizeEnd: 2, rot: a, spin: red ? 1.3 : 2, drag: 1.4,
        r: col[0] * 0.55, g: col[1] * 0.55, b: col[2] * 0.55,
        r1: col[0] * 0.15, g1: col[1] * 0.15, b1: col[2] * 0.15,
        a: 0.65, kind: tick % 3 === 0 ? (red ? PK.Flame : PK.Spark) : PK.Ember,
      });
      if (tick % 3 === 0) {
        w.fx.emit({
          x, y: y - 25, vx: Math.cos(a) * 18, vy: -24, life: 0.85,
          size: blue ? 30 : 22, sizeEnd: blue ? 54 : 38, rot: a, spin: 0.3,
          r: blue ? 0.5 : 0.1, g: blue ? 0.8 : 0.065, b: blue ? 0.9 : 0.12,
          a: blue ? 0.14 : 0.2, kind: blue ? PK.Dot : PK.SmokeShape,
        });
      }
    }
  }

  private alpha(x: number, y: number, a: number): number {
    const p = this.w.player;
    return a * (Math.hypot(x - p.x, y - p.y) < 70 ? 0.25 : 1);
  }

  private ring(b: RibbonBatch, x: number, y: number, r: number, ry: number, col: [number, number, number], a: number, width = 2): void {
    for (let i = 0; i < 48; i++) {
      const t = (i / 48) * Math.PI * 2, q = ((i + 1) / 48) * Math.PI * 2;
      const ax = x + Math.cos(t) * r, ay = y + Math.sin(t) * ry;
      const bx = x + Math.cos(q) * r, by = y + Math.sin(q) * ry;
      b.line(ax, ay, bx, by, width, RS.Glow, col[0], col[1], col[2], this.alpha((ax + bx) / 2, (ay + by) / 2, a));
    }
  }

  private sword(x: number, y: number, a: number, len: number, width: number, alpha: number): void {
    this.w.r.elemental?.add(EV.Sword, x - Math.cos(a) * len * 0.175, y - Math.sin(a) * len * 0.175, width * 5, len * 1.35, this.cast?.t ?? 0, this.alpha(x, y, alpha), 1, 3, a + Math.PI / 2);
  }

  draw(): void {
    const c = this.cast;
    if (!c) return;
    const p = this.w.player, r = this.w.r, t = c.t, col = COLORS[c.color];
    if (p.alive && t < 0.42) drawMuzzle(r, p.rig.update(this.w.real), c.color, t < 0.24 ? ease(t / 0.2) : 0, t < 0.24 ? 0 : 1 - (t - 0.24) / 0.18, this.w.real);
    if (t < 0.6) {
      if (t >= 0.1 && c.color !== 'purple') this.ring(r.ribbonMid, c.x, c.y, 55, 40, col, 0.3, 1.5);
      const u = clamp((t - 0.24) / 0.36, 0, 1), g = p.gun('gun');
      const x = t < 0.24 ? g.x : c.fromX + (c.x - c.fromX) * u;
      const y = t < 0.24 ? g.y : c.fromY + (c.y - c.fromY) * u;
      if (t >= 0.24) r.elemental?.add(c.color === 'red' ? EV.Fire : c.color === 'blue' ? EV.Sword : EV.Bolt, x, y, 34, 90, t, 1, 0.9, 2);
      return;
    }
    if (c.color === 'red') this.drawRed(c);
    else if (c.color === 'blue') this.drawBlue(c);
    else this.drawPurple(c);
  }

  private drawRed(c: Cast): void {
    const r = this.w.r, t = c.t, l = c.level - 1, fade = clamp((c.end - t) / 0.3, 0, 1);
    const second = c.level === 3 && t >= 1.28;
    const age = t - (second ? 1.28 : 0.78), burst = age >= 0 ? clamp(1 - age / 0.6, 0, 1) : 0;
    const radius = [90, 120, 145][l], spread = ease((t - 0.6) / 0.25), R = (second ? 240 : [140, 180, 220][l]) * spread;
    if (t < 0.78) { this.ring(r.ribbonMid, c.x, c.y, R * 0.65, R * 0.5, COLORS.red, 0.3, 1.2); return; }
    r.elemental?.add(EV.Fire, c.x, c.y - 20, radius * 2.9, radius * 2.5, t, fade * 0.85, 0.65, 4, 0, true);
    if (burst > 0) {
      for (let i = 0; i < 5; i++) {
        const a = -Math.PI + i * Math.PI / 4, reach = R * (0.32 + (1 - burst) * 0.55);
        r.elemental?.add(EV.Fire, c.x + Math.cos(a) * reach, c.y + Math.sin(a) * reach * 0.75 - 25, R * 1.35, R * 1.65, t + i * 0.19, burst * fade * 0.86, 1.1, i * 7, a + Math.PI / 2);
      }
    }
  }

  private drawBlue(c: Cast): void {
    const r = this.w.r, t = c.t, R = [150, 190, 220][c.level - 1], fade = clamp((c.end - t) / 0.35, 0, 1);
    const rise = ease((t - 0.6) / 0.28), peak = c.level === 3 && t >= 1.46 ? 1.35 : 1;
    if (t < 0.94) this.ring(r.ribbonMid, c.x, c.y, R, R * 0.65, COLORS.blue, 0.2 * fade * rise, 1.6);
    const n = c.level === 1 ? 2 : 4;
    for (let i = 0; i < n; i++) {
      const at = i % 2 ? 1.1 : 0.94;
      const [ax, ay, bx, by] = this.swordEnds(c, i), a = Math.atan2(by - ay, bx - ax), len = Math.hypot(bx - ax, by - ay);
      if (t < at) {
        const u = ease((t - 0.6) / (at - 0.6));
        this.sword(ax, ay, a, len * (0.42 + 0.3 * u), 14, fade * 0.75 * u);
      } else {
        const age = t - at, cut = clamp(1 - age / 0.45, 0, 1);
        const cx = (ax + bx) / 2, cy = (ay + by) / 2;
        this.sword(cx, cy, a, len * 1.15 * peak, 18 * peak, fade * cut * 0.95);
      }
    }
  }

  private drawPurple(c: Cast): void {
    const r = this.w.r, t = c.t, x = c.x, cloudY = 92;
    const charge = ease((t - 0.6) / 0.32), fade = clamp((c.end - t) / 0.38, 0, 1);
    let flash = 0;
    for (const bolt of c.bolts) {
      const lead = bolt.at - t;
      if (lead > 0 && lead <= bolt.warn) {
        const u = 1 - lead / bolt.warn;
        r.ribbonTop.line(bolt.x, cloudY + 45, bolt.x, bolt.y, 2.5, RS.Warn, 1.4, 0.6, 2.8, 0.55 * u);
        continue;
      }
      const age = t - bolt.at;
      if (age < 0 || age > 0.45) continue;
      const alpha = (1 - age / 0.45) * fade, final = bolt.final;
      flash = Math.max(flash, alpha);
      r.elemental?.add(EV.Thunder, bolt.x, (cloudY + bolt.y) / 2, final ? 130 : 75, bolt.y - cloudY + 60, t, alpha, final ? 1.3 : 0.95, Math.round(bolt.at * 13));
      r.elemental?.add(EV.ThunderImpact, bolt.x, bolt.y, final ? 240 : 150, final ? 120 : 75, t, alpha, 1, Math.round(bolt.at * 17), 0, true);
      if (age < 0.3) {
        const u = age / 0.3;
        for (let i = 0; i < 12; i++) {
          const a = (i * Math.PI) / 6 + bolt.at, reach = (final ? 200 : 145) * ease(u);
          const dx = Math.cos(a), dy = Math.sin(a) * 0.45;
          const px = bolt.x + dx * reach, py = bolt.y + dy * reach - 45 * Math.sin(u * Math.PI);
          r.ribbonTop.line(px - dx * 12, py - dy * 12 + 8, px, py, 3 * (1 - u) + 1, RS.SparkBolt, 1.3, 0.55, 2.8, alpha * (1 - u));
        }
      }
    }
    r.elemental?.add(EV.ThunderCloud, x, cloudY, 580 * charge, 230 * charge, t, this.alpha(x, cloudY, 0.96 * charge * fade), 0.45 + charge * 0.25 + flash * 0.55, 3);
  }
}

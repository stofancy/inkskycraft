// 特效系统：爆炸、火花、墨、冲击波、震屏、闪白、色差。组合 GPU 粒子、墨流体与后处理。
import type { Rng } from '../core/math';
import { PK, type ParticleSpec, type ParticleSystem } from '../gl/particles';
import type { Wave } from '../gl/post';
import { RS } from '../gl/ribbons';
import type { Renderer } from '../gl/renderer';
import { PLAY_W, type DamageSource, type GameAudio } from '../types';
import type { Fx, ExplosionPalette } from './api';
import { INK_DRY, wetCut, type Enemy, type ExplosionSize } from './enemy';

type Contact = 'block' | 'glance' | 'hit' | 'weak';
interface Scar {
  x: number; y: number; hitX: number; hitY: number;
  angle: number; size: number; source: DamageSource; time: number; contact: Contact;
}
interface DamageState { scars: Scar[]; last: Partial<Record<DamageSource, Scar>> }
type RGB = [number, number, number];

interface WaveFx { x: number; y: number; r: number; str: number; t: number; dur: number }
interface InkDrop { t: number; x: number; y: number; r: number; d: number }
interface Charger { x: number; y: number; r: number; t: number; dur: number; c: RGB }

const K: Record<ExplosionSize, number> = { s: 1, m: 2, l: 3.4, xl: 5.5 };
const SIZE_IDX: Record<ExplosionSize, number> = { s: 0, m: 1, l: 2, xl: 3 };
/** 体积火球：最大半径与寿命（按规格）。 */
const FIRE_R: Record<ExplosionSize, number> = { s: 30, m: 58, l: 110, xl: 290 };
const FIRE_DUR: Record<ExplosionSize, number> = { s: 0.95, m: 1.3, l: 1.9, xl: 2.9 };
const LIGHT_INT = [0.6, 0.9, 1.3, 1.6];
const LIGHT_RAD = [150, 220, 330, 520];
const SHAKE_AMT = [0.04, 0.14, 0.32, 0.6];
const NEON: RGB[] = [[0.3, 1.5, 1.9], [1.8, 0.3, 1.4], [0.9, 0.45, 2.0]];

export class FxSystem implements Fx {
  private damageStates = new WeakMap<Enemy, DamageState>();
  private waves: WaveFx[] = [];
  private wavePool: Wave[] = Array.from({ length: 16 }, () => ({ x: 0, y: 0, r: 0, strength: 0, width: 0 }));
  private chargers: Charger[] = [];
  /** 火球转墨烟时衔接的墨流体 splat（延时）。 */
  private inkDrops: InkDrop[] = [];
  trauma = 0;
  private impX = 0;
  private impY = 0;
  flashAmt = 0;
  flashCol: RGB = [1, 0.95, 0.85];
  caAmt = 0;
  /** 粒子数量倍率（画质）。 */
  density = 1;
  shakeEnabled = true;
  private readonly motion = matchMedia('(prefers-reduced-motion: reduce)');

  constructor(readonly r: Renderer, readonly audio: GameAudio, readonly rng: Rng) {}

  // 标题先于战场资源打开，粒子层到开战时才存在，所以用时再取。
  private get low() { return this.r.partLow; }
  private get high() { return this.r.partHigh; }

  private n(count: number): number {
    return Math.round(count * this.density);
  }

  private rr(a: number, b: number): number {
    return a + (b - a) * this.rng.next();
  }

  /** 按粒子类型自动选择层：墨/花瓣/碎片在低层，其余在高层。 */
  emit(p: ParticleSpec): void {
    const lowKind = p.kind === PK.Ink || p.kind === PK.Shard || p.kind === PK.Petal;
    (lowKind ? this.low : this.high).emit(p);
  }

  /** 发往高层（盖在墨、敌机之上）的任意粒子。 */
  emitHigh(p: ParticleSpec): void {
    this.high.emit(p);
  }

  /** 零对象分配热路径：径向喷射粒子。 */
  private radialRaw(
    x: number, y: number, count: number, s0: number, s1: number,
    life: number, drag: number, grav: number, size: number, sizeEndScale: number,
    spin: number, r: number, g: number, b: number, a: number,
    r1: number, g1: number, b1: number, kind: number,
    jitter = 0, sizeJ = 0.4,
  ): void {
    const sys = (kind === PK.Ink || kind === PK.Shard || kind === PK.Petal) ? this.low : this.high;
    const rng = this.rng;
    for (let i = 0; i < count; i++) {
      const ang = rng.next() * 6.2831853;
      const ca = Math.cos(ang), sa = Math.sin(ang);
      const sp = s0 + (s1 - s0) * rng.next();
      const j = jitter > 0 ? jitter * Math.sqrt(rng.next()) : 0;
      const sz = size * (1 - sizeJ + 2 * sizeJ * rng.next());
      sys.emitRaw(
        x + ca * j, y + sa * j, ca * sp, sa * sp,
        life * (0.7 + 0.6 * rng.next()), drag, grav,
        sz, sizeEndScale >= 0 ? sz * sizeEndScale : sz * 0.2,
        rng.next() * 6.2831853, spin,
        r, g, b, a, r1, g1, b1, kind,
      );
    }
  }

  explosion(x: number, y: number, size: ExplosionSize, palette: ExplosionPalette = 'neon', chapterInk = false): void {
    const k = K[size], si = SIZE_IDX[size];
    const sk = Math.sqrt(k);
    const ink = chapterInk || palette === 'ink';
    const cold = palette === 'cyan', electric = palette === 'violet';
    const color: RGB = cold ? [0.12, 1.6, 1.05] : electric ? [1.2, 0.25, 1.8] : [2.2, 1.2, 0.32];
    const R = FIRE_R[size] * (ink ? 1.1 : 1), dur = FIRE_DUR[size] * (ink ? 1.25 : 1);
    // 原本第一幕只抽一次转角，其他幕只抽一次体积种子。共用这一次抽样，保留后续战斗序列。
    const seed = this.rng.next(), reduced = this.motion.matches;
    const power = palette === 'ink' ? .74 : palette === 'fire' ? 1.1 : .94;
    if (chapterInk) this.r.inkBursts.spawn(this.high.time, x, y, size, seed * 6.2831853, palette, reduced);
    this.r.fireballs.spawn(this.high.time, x, y, R * (reduced ? .72 : 1), dur * .78,
      seed, ink ? 1 : 0, power * (reduced ? .58 : 1), palette);
    const wet = chapterInk || !(cold || electric);
    if (wet) this.inkDrops.push({ t: dur * 0.36, x, y, r: R * 0.5, d: ink ? .34 : .42 });
    if (wet && k >= 3) {
      const extra = k >= 5 ? 3 : 1;
      for (let i = 0; i < extra; i++) {
        const a = this.rng.next() * 6.2831853, d = R * this.rr(0.25, 0.5);
        this.inkDrops.push({ t: dur * this.rr(0.42, 0.6), x: x + Math.cos(a) * d, y: y + Math.sin(a) * d, r: R * 0.3, d: 0.5 });
      }
    }
    this.high.emitRaw(x, y, 0, 0, 0.09 + 0.01 * k, 0, 0, 19 * sk, 42 * sk, 0, 0,
      color[0], color[1], color[2], reduced ? .24 : .8, color[0], color[1], color[2], PK.Dot);
    if (!chapterInk && (cold || electric)) {
      this.radialRaw(x, y, this.n(18 * k), 180 * sk, 650 * sk, cold ? 0.6 : 0.35, 2.8, 0, cold ? 4 : 2.4, -1, cold ? 8 : 0,
        color[0], color[1], color[2], 1, color[0] * 0.18, color[1] * 0.18, color[2] * 0.18, cold ? PK.Shard : PK.Spark);
    } else if (!ink) {
      this.radialRaw(x, y, this.n(24 * k), 260 * sk, 900 * sk, 0.6, 3.0, 0, 3, -1, 0, 3.0, 1.9, 0.75, 1, 1.3, 0.32, 0.05, PK.Spark);
      this.radialRaw(x, y, this.n(10 * k), 40 * sk, 220 * sk, 1.6, 1.6, -40, 2.2, -1, 0, 2.2, 0.8, 0.18, 1, 0.6, 0.1, 0.02, PK.Ember);
    } else {
      // 同一批的随机预算拆成高速抛射与慢速余烬，两者均为每粒五次采样。
      const count = this.n(14 * k), fast = Math.round(count * (reduced ? .11 : .26));
      const speed = sk * (reduced ? .52 : 1);
      this.radialRaw(x, y, fast, 310 * speed, 760 * speed, .29, 4.7, 135, 3.8, .16, 0,
        color[0], color[1], color[2], .68, color[0] * .6, color[1] * .25, color[2] * .4, PK.Spark);
      this.radialRaw(x, y, count - fast, 120 * speed, 570 * speed, .98, 3.4, -80, 3.5, .16, 0,
        color[0], color[1], color[2], .94, color[0] * .35, color[1] * .08, color[2] * .18, PK.Ember);
    }
    if (!chapterInk && palette === 'neon') {
      const cnt = this.n(7 * k);
      for (let i = 0; i < cnt; i++) {
        const c = this.rng.pick(NEON);
        const a = this.rng.next() * 6.2831853, sp = this.rr(300, 1000) * sk;
        this.high.emitRaw(x, y, Math.cos(a) * sp, Math.sin(a) * sp, this.rr(0.4, 0.9), 2.5, 0, 3, 0.6, 0, 0,
          c[0], c[1], c[2], 1, c[0] * 0.3, c[1] * 0.3, c[2] * 0.3, PK.Spark);
      }
    }
    this.r.debris.spawn(this.high.time, x, y, sk, this.n((reduced ? 3 : 7) * k),
      this.rng.next(), chapterInk && !cold && !electric ? 'ink' : palette, this.low, this.high, reduced);
    this.radialRaw(x, y, this.n((ink ? 16 : 8) * k), 230 * sk, 690 * sk, .87, 4.6, 160, 4 * sk, 2 / (5 * sk), 0, 0.02, 0.018, 0.016, 0.92, 0.02, 0.018, 0.016, PK.Ink);
    const fl = this.r.fluid;
    fl.splat({ x, y, r: 18 * sk + 6, radial: true, vx: 420 * sk, ink: [0.015, 0.012, 0.012, ink ? .54 : .44], glow: ink ? undefined : [color[0] * 0.45 * sk, color[1] * 0.45 * sk, color[2] * 0.45 * sk] });
    if (!chapterInk && palette === 'neon' && k >= 2) {
      const c = this.rng.pick(NEON);
      fl.splat({ x, y, r: 26 * sk, glow: [c[0] * 0.5, c[1] * 0.5, c[2] * 0.5] });
    }
    if (!reduced) this.shockwave(x, y, 70 * k, 5 * sk, 0.26 + 0.05 * k);
    if (!reduced && k >= 3) this.shockwave(x, y, R * 1.25, k >= 5 ? 5 : 2.4, k >= 5 ? 1.3 : 0.8);
    const li = LIGHT_INT[si] * (reduced ? .35 : ink ? .8 : 1);
    this.r.lights.pulse(x, y, LIGHT_RAD[si], color[0] * li, color[1] * li, color[2] * li, 0.17 + 0.035 * k);
    if (!reduced) this.shake(SHAKE_AMT[si]);
    if (!reduced && k >= 3) this.flash(k >= 5 ? 0.07 : 0.025, color);
    const pan = (x / PLAY_W) * 2 - 1;
    this.audio.sfx(size === 's' ? 'explode_s' : size === 'm' ? 'explode_m' : size === 'l' ? 'explode_l' : 'explode_boss', { pan: pan * 0.6 });
  }

  /** 每个敌人保存本地坐标伤痕；连续武器按来源节流，阻挡保留反弹标识。 */
  onDamage(enemy: Enemy, source: DamageSource, x: number, y: number, actualAmount: number, contact: Contact): void {
    let state = this.damageStates.get(enemy);
    if (!state) { state = { scars: [], last: {} }; this.damageStates.set(enemy, state); }
    const now = this.high.time;
    const prev = state.last[source], blocked = contact === 'block', glance = contact === 'glance';
    // 擦甲变露金时立刻换反馈，避免高频光束吞掉破绽的第一帧。
    if (prev?.contact === contact && now - prev.time < (blocked ? .16 : source === 'red' ? .065 : .11)) return;
    const c: RGB = source === 'blue' ? [0.1, 1.45, 1.0] : source === 'purple' ? [1.1, 0.3, 1.6] : source === 'red' ? [2.0, 0.45, 0.06] : [0.7, 0.34, 0.12];
    if (!blocked && !glance) {
      this.radialRaw(x, y, this.n(source === 'blue' ? 3 : 2), 110, 330, source === 'blue' ? 0.24 : 0.15, 5, 0, source === 'blue' ? 4 : 2.8, -1, source === 'blue' ? 9 : 0,
        c[0], c[1], c[2], 1, c[0], c[1], c[2], source === 'blue' ? PK.Shard : PK.Spark);
      this.high.emitRaw(x, y, 0, 0, 0.095, 0, 0, 10, 21, 0, 0,
        c[0], c[1], c[2], this.motion.matches ? .28 : .7, c[0], c[1], c[2], PK.Dot);
    }
    const cs = enemy.cosA, sn = enemy.sinA, dx = x - enemy.x, dy = y - enemy.y;
    const lx = (dx * cs + dy * sn) / (enemy.scaleX || 1), ly = (-dx * sn + dy * cs) / (enemy.scaleY || 1);
    let existing: Scar | undefined;
    for (let i = 0; i < state.scars.length; i++) {
      const s = state.scars[i];
      if (s.source === source && s.contact === contact && (s.x - lx) ** 2 + (s.y - ly) ** 2 < 144) { existing = s; break; }
    }
    if (existing) {
      existing.x = lx; existing.y = ly; existing.time = now;
      existing.hitX = x; existing.hitY = y;
      if (!glance && !blocked) existing.size = Math.min(18, existing.size + actualAmount * .12);
    } else {
      const size = blocked ? 6 : glance ? 4 : Math.min(16, 7 + actualAmount * .6);
      existing = { x: lx, y: ly, hitX:x, hitY:y, angle: this.rr(-1, 1), size, source, time: now, contact };
      state.scars.push(existing);
      if (state.scars.length > 12) state.scars.shift();
    }
    state.last[source] = existing;
    if (!blocked && !glance && this.rng.next() < .28) {
      this.r.debris.spawn(now, x, y, 0.32, source === 'blue' ? 2 : 1, this.rng.next(), source === 'blue' ? 'cyan' : source === 'purple' ? 'violet' : 'fire');
    }
  }

  private rope = new Float32Array(34);

  /** 工船靠岸、抛绳、收紧。与敌方的紫色供墨线分开。 */
  drawTow(boat: Enemy, target: Enemy): void {
    const t = boat.age;
    if (t < .16) return;
    const x = boat.x + 52, y = boat.y - 12;
    const flight = Math.min(1, (t - .16) / .38);
    const slack = Math.max(0, 1 - t / .74);
    for (let i = 0; i <= 16; i++) {
      const u = i / 16 * flight, bend = 4 * u * (1 - u);
      this.rope[i * 2] = x + (target.x - x) * u - bend * (slack * 45 + 3);
      this.rope[i * 2 + 1] = y + (target.y - y) * u + bend * (slack * 140 + 6);
    }
    const r = this.r.ribbonMid;
    r.strip(this.rope, 10, RS.Calligraphy, .8, .46, .14, 1);
    r.strip(this.rope, 4, RS.Glow, 1.35, .97, .42, .96);
    const tip = this.rope;
    r.line(tip[30], tip[31], tip[32], tip[33], 12, RS.Glow, 1.3, 1.95, 1.66, .98);
  }

  drawDamage(enemy: Enemy, t:number): void {
    const ink=wetCut(enemy,t);
    if (ink && ink.force>=.15 && !enemy.invulnerable) {
      // 朱痕向内收干，退净后又可全力斩。这条线贴着机体，只占据命中圈内侧。
      const f=(ink.until-t)/INK_DRY, a=ink.angle+enemy.angle;
      const radius=Math.min(68,enemy.radius*.82)*(.4+.6*f);
      const dx=Math.cos(a)*radius,dy=Math.sin(a)*radius;
      const x=enemy.x, y=enemy.y;
      this.r.ribbonTop.line(x-dx,y-dy,x+dx,y+dy,9,RS.Calligraphy,.92,.16,.06,Math.min(.9,f*2)*enemy.alpha);
      this.r.ribbonTop.line(x-dx,y-dy,x+dx,y+dy,2,RS.Glow,2.1,1.1,.38,f*enemy.alpha);
    }
    const state = this.damageStates.get(enemy);
    if (!state) return;
    const time = this.high.time;
    const cs = enemy.cosA, sn = enemy.sinA;
    const scars = state.scars;
    for (let i = 0; i < scars.length; i++) {
      const s = scars[i];
      const age = Math.max(0, time - s.time);
      const blocked = s.contact === 'block', glance = s.contact === 'glance', weak = s.contact === 'weak';
      if ((blocked || glance) && age > .28) continue;
      const dx = s.x * enemy.scaleX, dy = s.y * enemy.scaleY;
      const x = enemy.x + dx * cs - dy * sn, y = enemy.y + dx * sn + dy * cs;
      if (!blocked) this.r.impact.scar(x, y, enemy.angle + s.angle, s.size, s.source, Math.exp(-age * 3.5), enemy.alpha * 0.85);
      if (age > .23) continue;
      // 灼痕和亮边跟随甲片，已经飞离的碎屑从命中当时的世界坐标抛出。
      const seed = s.angle + (s.time * 3.7) % 256;
      const kind = blocked ? 0 : glance ? -1 : s.source === 'red' ? 1 : s.source === 'blue' ? 2 : s.source === 'purple' ? 3 : 4;
      const size = (blocked ? 32 : glance ? 45 : (kind === 4 ? 26 : 43) + s.size) * (this.motion.matches ? .74 : weak ? 1.24 : 1);
      const brightness = enemy.alpha * (this.motion.matches ? .42 : 1);
      if (age < .145 && (enemy.parent || enemy.def.boss)) {
        const power = brightness * (1 - age / .145) ** 2;
        const light = this.r.relief;
        if (weak) light.spill(x,y,164,power,1.1,.64,.21);
        else if (kind <= 0) light.spill(x,y,74,power,.14,.24,.36);
        else if (kind === 2) light.spill(x,y,114,power,.08,.51,.68);
        else if (kind === 3) light.spill(x,y,121,power,.42,.16,.81);
        else light.spill(x,y,109,power,.78,.26,.035);
      }
      this.r.ribbonMid.line(x-size, y, x+size, y, size, RS.Contact, weak ? kind+4 : kind, seed, age/.23, brightness);
      this.r.impact.hit(s.hitX, s.hitY, s.source, age, blocked, enemy.alpha * (glance ? .32 : 1), seed, this.motion.matches);
    }
  }

  shockwave(x: number, y: number, radius: number, strength = 6, duration = 0.45): void {
    if (radius >= 600) this.r.lights.pulse(x, y, 620, 1.1, 0.35, 0.2, 1.6);
    if (this.waves.length >= 16) this.waves.shift();
    this.waves.push({ x, y, r: radius, str: strength, t: 0, dur: duration });
    this.r.water?.drop(x, y, Math.min(120, 14 + radius * .4), Math.min(9, strength * .75), .25);
  }

  flash(amount: number, color: RGB = [1, 0.95, 0.85]): void {
    if (amount >= this.flashAmt) this.flashCol = color;
    this.flashAmt = Math.min(1.5, Math.max(this.flashAmt, amount));
  }

  shake(amount: number): void {
    this.trauma = Math.min(1, this.trauma + amount);
  }

  impulse(dx: number, dy: number): void {
    if (!this.shakeEnabled) return;
    this.impX = Math.max(-24, Math.min(24, this.impX + dx));
    this.impY = Math.max(-24, Math.min(24, this.impY + dy));
  }

  aberration(amount: number): void {
    this.caAmt = Math.min(1, Math.max(this.caAmt, amount));
  }

  ink(x: number, y: number, radius: number, density = 0.6, color: RGB = [0.015, 0.012, 0.012]): void {
    this.r.fluid.splat({ x, y, r: radius, ink: [color[0], color[1], color[2], density] });
  }

  push(x: number, y: number, vx: number, vy: number, radius: number): void {
    this.r.fluid.splat({ x, y, r: radius, vx, vy });
  }

  glowSplat(x: number, y: number, radius: number, c: RGB): void {
    this.r.fluid.splat({ x, y, r: radius, glow: c });
  }

  burst(x: number, y: number, count: number, speed: number, color: RGB, life = 0.7): void {
    this.r.lights.pulse(x, y, 130, color[0] * 0.5, color[1] * 0.5, color[2] * 0.5, 0.35);
    this.radialRaw(x, y, this.n(count), speed * 0.3, speed, life, 2.5, 0, 2.8, -1, 0, color[0], color[1], color[2], 1, color[0] * 0.2, color[1] * 0.2, color[2] * 0.2, PK.Spark);
    this.high.emitRaw(x, y, 0, 0, 0.3, 0, 0, 17, 48, 0, 0,
      color[0], color[1], color[2], 0.6, color[0], color[1], color[2], PK.Dot);
  }

  charge(x: number, y: number, radius: number, sec: number, color: RGB): void {
    this.chargers.push({ x, y, r: radius, t: 0, dur: sec, c: color });
  }

  clearCharges(): void {
    this.chargers.length = 0;
  }

  /** 命中火花（零对象分配）。 */
  hit(x: number, y: number, c: RGB = [2.2, 1.4, 0.6], n = 3): void {
    const rng = this.rng;
    for (let i = 0; i < n; i++) {
      const a = -1.5707963 + (rng.next() * 2.6 - 1.3);
      const sp = 150 + rng.next() * 350;
      this.high.emitRaw(x, y, Math.cos(a) * sp, Math.sin(a) * sp, 0.12 + rng.next() * 0.18, 6, 0, 2, 0.4, 0, 0,
        c[0], c[1], c[2], 1, c[0], c[1], c[2], PK.Spark);
    }
    this.high.emitRaw(x, y, 0, 0, 0.08, 0, 0, 9, 16, 0, 0,
      c[0] * 0.6, c[1] * 0.6, c[2] * 0.6, 0.8, c[0] * 0.6, c[1] * 0.6, c[2] * 0.6, PK.Dot);
  }

  /** 子弹化金的闪光（零对象分配）。 */
  gold(x: number, y: number): void {
    this.high.emitRaw(x, y, 0, 0, 0.35, 0, 0, 5, 16, 0, 0,
      2.2, 1.6, 0.5, 0.8, 2.2, 1.6, 0.5, PK.Ring);
    const a = this.rng.next() * 6.2831853;
    this.high.emitRaw(x, y, Math.cos(a) * 60, Math.sin(a) * 60 - 40, 0.9, 1.5, 0, 3, 0.6, 0, 8,
      2.0, 1.4, 0.4, 1, 2.0, 1.4, 0.4, PK.Leaf);
  }

  /** 每帧更新（dt 为游戏时间，realDt 为真实时间），并零分配写入后处理参数。 */
  update(dt: number, realDt: number, time: number): void {
    // 延时墨滴原地压缩
    let dw = 0;
    for (let i = 0; i < this.inkDrops.length; i++) {
      const d = this.inkDrops[i];
      d.t -= dt;
      if (d.t <= 0) this.r.fluid.splat({ x: d.x, y: d.y, r: d.r, vx: 50, ink: [0.015, 0.012, 0.012, d.d] });
      else this.inkDrops[dw++] = d;
    }
    this.inkDrops.length = dw;

    // 冲击波原地压缩
    let ww = 0;
    for (let i = 0; i < this.waves.length; i++) {
      const w = this.waves[i];
      w.t += dt;
      if (w.t < w.dur) this.waves[ww++] = w;
    }
    this.waves.length = ww;

    // 聚能环原地压缩
    let cw = 0;
    for (let i = 0; i < this.chargers.length; i++) {
      const c = this.chargers[i];
      c.t += dt;
      if (c.t < c.dur) {
        const cu = c.t / c.dur;
        this.r.lights.add(c.x, c.y, 90 + c.r * 1.2, c.c[0] * 0.7 * cu, c.c[1] * 0.7 * cu, c.c[2] * 0.7 * cu);
        const n = Math.ceil(dt * 90 * this.density);
        for (let k = 0; k < n; k++) {
          const a = this.rng.next() * 6.2831853, d = c.r * (0.6 + this.rng.next() * 0.6);
          const ca = Math.cos(a), sa = Math.sin(a);
          const life = 0.45;
          this.high.emitRaw(c.x + ca * d, c.y + sa * d, -ca * d / life * 1.1, -sa * d / life * 1.1,
            life, 0, 0, 3.9, 0.7, 0, 0,
            c.c[0], c.c[1], c.c[2], 1, c.c[0], c.c[1], c.c[2], PK.Spark);
        }
        if (this.rng.next() < dt * 20) {
          this.high.emitRaw(c.x, c.y, 0, 0, 0.2, 0, 0, 10 + 22 * cu, 4, 0, 0,
            c.c[0], c.c[1], c.c[2], 0.62, c.c[0], c.c[1], c.c[2], PK.Dot);
        }
        this.chargers[cw++] = c;
      }
    }
    this.chargers.length = cw;

    this.trauma = Math.max(0, this.trauma - realDt * 1.4);
    const impDecay = Math.exp(-16 * realDt);
    this.impX *= impDecay;
    this.impY *= impDecay;
    if (Math.abs(this.impX) < 0.05) this.impX = 0;
    if (Math.abs(this.impY) < 0.05) this.impY = 0;
    this.flashAmt = Math.max(0, this.flashAmt - realDt * 3.2);
    this.caAmt = Math.max(0, this.caAmt - realDt * 2.5);

    const post = this.r.post;
    const s = this.shakeEnabled ? this.trauma * this.trauma * 16 : 0;
    post.shake[0] = s * (Math.sin(time * 71.3) + Math.sin(time * 37.1) * 0.5) + (this.shakeEnabled ? this.impX : 0);
    post.shake[1] = s * (Math.cos(time * 63.7) + Math.cos(time * 29.3) * 0.5) + (this.shakeEnabled ? this.impY : 0);
    if (this.shakeEnabled && !this.motion.matches) {
      post.shake[0] += this.r.mantraShake[0];
      post.shake[1] += this.r.mantraShake[1];
    }
    post.zoom = 1 + (this.shakeEnabled ? this.trauma * this.trauma * 0.03 : 0);
    post.flash = this.motion.matches ? Math.min(.1, this.flashAmt) : this.flashAmt;
    post.flashCol = this.flashCol;
    post.ca = this.caAmt > 0.01 ? 0.0015 + this.caAmt * 0.012 : 0;
    post.waves.length = 0;
    const wn = Math.min(16, this.waves.length);
    for (let i = 0; i < wn; i++) {
      const w = this.waves[i], u = w.t / w.dur, inv = 1 - u, inv2 = inv * inv;
      const pw = this.wavePool[i];
      pw.x = w.x; pw.y = w.y; pw.r = w.r * (1 - inv2); pw.strength = w.str * inv2; pw.width = 18 + w.r * 0.12;
      post.waves.push(pw);
    }
  }

  clear(): void {
    this.damageStates = new WeakMap();
    this.waves.length = 0;
    this.chargers.length = 0;
    this.inkDrops.length = 0;
    this.impX = this.impY = 0;
    this.r.fireballs.clear();
    this.r.inkBursts.clear();
    this.r.debris.clear();
    this.r.thunder.clear();
  }
}

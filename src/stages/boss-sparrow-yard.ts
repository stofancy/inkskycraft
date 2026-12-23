// 关前院子里的活物件：云影、落叶、碎石，和铜雀在石板上留下的划痕。只管好看，不参与判定。
// 日头在左上，凡是影子都往右下投，和铜雀、铜羽用同一个方向。
import type { Renderer } from '../gl/renderer';
import type { World } from '../game/world';
import { PI, clamp01, smooth } from './boss-kit';
import { CAST } from './boss-sparrow-light';

interface Bit {
  x: number; y: number; z: number; vx: number; vy: number; vz: number;
  a: number; va: number; size: number; frame: number; stone: boolean; at: number; life: number;
}
/** 一道划痕。x1、y1 跟着划它的东西走，走完才定下来。 */
export interface Scar { x0: number; y0: number; x1: number; y1: number; wide: number; at: number }

const LEAVES = 26, SCAR_LIFE = 11, PUFF = 1.5;

export class Yard {
  private readonly bits: Bit[] = [];
  private readonly scars: Scar[] = [];
  private readonly cracks: { x: number; y: number; a: number; size: number; at: number }[] = [];
  private readonly puffs: { x: number; y: number; vx: number; vy: number; size: number; a: number; at: number }[] = [];
  private wait = 0;
  private wing = 0;

  /** 翅膀从 (x, y) 往外扇的一阵风，地上的叶子被掀起来，跟着扬一层土。 */
  gust(w: World, x: number, y: number, radius: number, power: number, dx = 0, dy = 0) {
    for (const b of this.bits) {
      const ex = b.x - x, ey = b.y - y, d = Math.hypot(ex, ey) || 1;
      if (d > radius) continue;
      const k = (1 - d / radius) * power * (b.stone ? .25 : .7 + .6 * w.rng.next());
      b.vx += (ex / d + dx) * k; b.vy += (ey / d + dy) * k;
      b.vz += b.stone ? 0 : k * .75; b.va += (w.rng.next() - .5) * k * .06;
    }
    if (power < 120) return;
    const n = Math.round(radius / 60);
    for (let i = 0; i < n; i++) {
      const a = i / n * PI * 2 + w.rng.next(), q = radius * (.35 + .3 * w.rng.next()), px = x + Math.cos(a) * q, py = y + Math.sin(a) * q * .7;
      this.puffs.push({ x: px, y: py, vx: (Math.cos(a) + dx) * power * .8, vy: (Math.sin(a) * .8 + dy) * power * .8, size: .45 + .4 * w.rng.next(), a, at: w.t });
    }
  }

  /** 石板被砸开：一圈裂纹，碎石朝 (dx, dy) 那头飞得远些。 */
  crack(w: World, x: number, y: number, size: number, count: number, dx = 0, dy = 0) {
    this.cracks.push({ x, y, a: w.rng.next() * PI * 2, size, at: w.t });
    this.rubble(w, x, y, count, 230, dx, dy);
    this.gust(w, x, y, 260 * size, 260, dx * .5, dy * .5);
  }
  rubble(w: World, x: number, y: number, count: number, speed: number, dx = 0, dy = 0) {
    for (let i = 0; i < count; i++) {
      const a = w.rng.next() * PI * 2, v = speed * (.3 + .7 * w.rng.next());
      this.bits.push({
        x, y, z: 4, vx: Math.cos(a) * v + dx * speed, vy: Math.sin(a) * v * .8 + dy * speed, vz: 130 + 190 * w.rng.next(), a, va: (w.rng.next() - .5) * 22,
        size: .5 + .8 * w.rng.next() ** 2, frame: 2 + i % 2, stone: true, at: w.t, life: 7 + 4 * w.rng.next(),
      });
    }
  }
  scratch(w: World, x: number, y: number, wide: number): Scar {
    const s = { x0: x, y0: y, x1: x, y1: y, wide, at: w.t };
    this.scars.push(s);
    return s;
  }

  /** beat 是翅膀拍到哪儿了，每拍到底一次就有一小阵风。 */
  step(w: World, x: number, y: number, beat: number, strength: number) {
    const dt = w.dt, wing = Math.sin(beat);
    if (!(dt > 0)) return;
    if (wing < -.6 && this.wing >= -.6 && y > 150 && strength > .1) this.gust(w, x, y + 170, 330, 260 * strength);
    this.wing = wing;
    // 两边松树一直在掉叶子。
    if ((this.wait -= dt) <= 0 && this.bits.reduce((n, b) => n + (b.stone ? 0 : 1), 0) < LEAVES) {
      const left = w.rng.next() < .65, first = this.bits.length < 8;
      this.wait = first ? 0 : .35 + .5 * w.rng.next();
      this.bits.push({
        x: first ? 130 + 640 * w.rng.next() : left ? 120 : 780, y: 60 + 1000 * w.rng.next(), z: first ? 0 : 90, vx: left ? 70 : -60, vy: 20, vz: 0,
        a: w.rng.next() * PI * 2, va: 2, size: .75 + .5 * w.rng.next(), frame: w.rng.next() < .6 ? 0 : 1, stone: false, at: w.t, life: 13 + 9 * w.rng.next(),
      });
    }
    for (const b of this.bits) {
      const up = b.z > .5, sway = b.stone ? 0 : 34 * Math.sin(w.t * 3.1 + b.at * 7);
      b.vz -= (b.stone ? 900 : 120 + b.vz * 1.6) * dt;
      b.z += b.vz * dt;
      if (b.z <= 0) {
        b.z = 0;
        if (b.stone && b.vz < -90) { b.vz *= -.34; b.vx *= .6; b.vy *= .6; } else b.vz = 0;
      }
      const drag = Math.exp(-dt * (up ? b.stone ? .4 : 1.5 : 5.5));
      b.vx *= drag; b.vy *= drag; b.va *= Math.exp(-dt * (up ? .8 : 6));
      b.x += (b.vx + (up ? sway + (b.stone ? 0 : 26) : 0)) * dt; b.y += (b.vy + (up && !b.stone ? 14 : 0)) * dt; b.a += b.va * dt;
    }
    for (let i = this.bits.length; i--;) if (w.t - this.bits[i].at > this.bits[i].life || this.bits[i].x < -40 || this.bits[i].x > 940) this.bits.splice(i, 1);
    for (const p of this.puffs) { const k = Math.exp(-dt * 2.4); p.vx *= k; p.vy *= k; p.x += (p.vx + 14) * dt; p.y += (p.vy + 6) * dt; }
    while (this.puffs.length && w.t - this.puffs[0].at > PUFF) this.puffs.shift();
    while (this.scars.length && w.t - this.scars[0].at > SCAR_LIFE) this.scars.shift();
    while (this.cracks.length && w.t - this.cracks[0].at > SCAR_LIFE) this.cracks.shift();
  }

  draw(r: Renderer, t: number, alpha: number) {
    if (alpha <= 0) return;
    const g = r.ground, mark = r.atlas.get('boss-sparrow-scar'), star = r.atlas.get('boss-sparrow-crack'), cloud = r.atlas.get('boss-sparrow-cloud'), dust = r.atlas.get('boss-sparrow-dust'), litter = r.atlas.get('boss-sparrow-litter');
    const fade = (at: number) => alpha * (1 - smooth((t - at - SCAR_LIFE + 3.5) / 3.5));
    for (const s of this.scars) {
      const x = s.x1 - s.x0, y = s.y1 - s.y0, l = Math.hypot(x, y), a = Math.atan2(y, x), n = Math.max(1, Math.round(l / 150));
      if (l < 8) continue;
      // 长的划痕一截一截接起来，每截歪一点、错开一点，看着是硬拖出来的。
      for (let i = 0; i < n; i++) {
        const u = (i + .5) / n, off = 5 * Math.sin(i * 2.4 + s.at * 9);
        g.push(mark, s.x0 + x * u - Math.sin(a) * off, s.y0 + y * u + Math.cos(a) * off, a + .035 * Math.sin(i * 3.7 + s.y0), l / n / mark.w * 1.3, s.wide / mark.h * (.8 + .25 * Math.sin(i * 1.9 + s.y0)), 0, 0, 0, 1, 1, 1, .8 * fade(s.at));
      }
    }
    for (const c of this.cracks) {
      const k = c.size * (.7 + .3 * clamp01((t - c.at) * 9));
      g.push(star, c.x, c.y, c.a, k, k * .85, 0, 0, 0, 1, 1, 1, .85 * fade(c.at));
    }
    for (const b of this.bits) {
      const age = t - b.at, a = alpha * clamp01(age * 4) * clamp01((b.life - age) / 1.5), flip = b.stone ? 1 : .35 + .65 * Math.abs(Math.cos(b.z * .06 + b.a));
      r.shadows.push(litter, b.x + 2 + b.z * .5 - CAST[0], b.y + 3 + b.z * .7 - CAST[1], b.a, b.size, b.size * flip, b.frame, 0, 0, 1, 1, 1, a * .7);
      g.push(litter, b.x, b.y, b.a, b.size, b.size * flip, b.frame, 0, 0, 1, 1, 1, a);
    }
    for (const p of this.puffs) {
      const k = clamp01((t - p.at) / PUFF), size = p.size * (.6 + 1.5 * k ** .6);
      g.push(dust, p.x, p.y, p.a, size, size * .8, 0, 0, 0, 1, 1, 1, alpha * .6 * clamp01(k * 9) * (1 - k) ** 1.4);
    }
    // 三片云影顺着风从左上往右下走，走出去再从头来。
    for (let i = 0; i < 3; i++) {
      const k = (t * (.011 + i * .002) + i * .37) % 1, size = 2.3 + i * .5;
      g.push(cloud, -420 + 1740 * k, -60 + i * 330 + 420 * k, .2 * i - .1, size, size * .8, 0, 0, 0, 1, 1, 1, alpha * .3);
    }
  }
}

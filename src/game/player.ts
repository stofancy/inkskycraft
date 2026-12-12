// 玩家「朱雀」：移动、倾斜、三色主武器、追踪墨矢、泼墨炸弹、决死回魂、死亡与重生。
import { angleDiff, approach, clamp, deg } from '../core/math';
import { PK } from '../gl/particles';
import { RS } from '../gl/ribbons';
import { makeBolt, type Bolt } from './bolt';
import type { Renderer } from '../gl/renderer';
import type { SpriteInfo } from '../gl/atlas';
import { PLAY_H, PLAY_W, type WeaponColor } from '../types';
import type { Enemy } from './enemy';
import type { World } from './world';

interface Shot {
  x: number; y: number; vx: number; vy: number;
  dmg: number; kind: 0 | 1; // 0 火羽 1 墨矢
  age: number; dead: boolean;
  target: Enemy | null;
}

/** 放电几何与其端点共存；重选目标不会改变缓存链条的拓扑。 */
interface ThunderBolt extends Bolt { from: Enemy | null; to: Enemy | null }

const RED_COUNT = [3, 4, 5, 6, 7, 8, 9, 11];
const RED_SPREAD = [10, 15, 21, 28, 35, 42, 50, 62];
const THUNDER_N = [1, 1, 2, 2, 3, 3, 4, 5];
const WEAPON_CYCLE: readonly WeaponColor[] = ['red', 'blue', 'purple'];
const WEAPON_COL: Record<WeaponColor, [number, number, number]> = {
  red: [2.2, 0.72, 0.16],
  blue: [0.14, 1.45, 1.05],
  purple: [1.25, 0.3, 1.75],
};

// 推进尾焰历史缓冲（双发连续光带）
const TRAIL_N = 6;
const ringScratch = new Float32Array(26 * 2);

export class Player {
  x = PLAY_W / 2;
  y = PLAY_H - 150;
  alive = true;
  /** 重生入场中（不可操作）。 */
  entering = 0;
  invuln = 0;
  respawnT = 0;
  lives = 3;
  bombs = 3;
  /** 新游戏的初始残机 / 炸弹（由难度决定）。 */
  startLives = 3;
  startBombs = 3;
  power = 1;
  weapon: WeaponColor = 'red';
  missile = 0;
  ink = 0.4;
  bank = 0;
  focus = false;
  firing = false;
  autoFire = false;
  bombT = 0;
  readonly hitR = 3.2;
  readonly grazeR = 26;
  private shots: Shot[] = [];
  private fireCd = 0;
  private missileCd = 0;
  private sfxCd = 0;
  private thunderTargets: Enemy[] = [];
  private thunderRetarget = 0;
  private bolts: ThunderBolt[][] = [];
  private boltT = 0;
  private laserOn = 0;
  private beamTilt = 0;
  private focusCharge = 0;
  /** Focus 判定点与感应圈平滑显隐 0..1。 */
  private focusVis = 0;
  /** 切武器/升级的护甲展开高亮 0..1。 */
  private armorFlare = 0;
  /** 决死炸弹回魂窗（中弹后 85ms 内按炸弹撤销阵亡并发动决死泼墨）。 */
  private deathbombT = 0;
  private deathSnap: { lives: number; power: number; missile: number; noMiss: boolean } | null = null;
  private trailL = new Float32Array(TRAIL_N * 2);
  private trailR = new Float32Array(TRAIL_N * 2);
  private trailInit = false;
  private info?: SpriteInfo;

  constructor(readonly w: World) {}

  get sprite(): SpriteInfo {
    return (this.info ??= this.w.r.atlas.get('player'));
  }

  gun(name: string): { x: number; y: number } {
    const a = this.sprite.anchors[name];
    return a ? { x: this.x + a[0], y: this.y + a[1] } : { x: this.x, y: this.y - 30 };
  }

  triggerFlare(): void {
    this.armorFlare = 1;
  }

  setWeapon(next: WeaponColor, playSfx = true): void {
    if (this.weapon === next) return;
    this.weapon = next;
    this.focusCharge = 0;
    this.thunderTargets.length = 0;
    this.armorFlare = 1;
    const c = WEAPON_COL[next];
    this.w.r.partHigh.emitRaw(this.x, this.y, 0, 0, 0.24, 18, 56, 0, 0, 0, 0, c[0], c[1], c[2], 0.85, c[0] * 0.3, c[1] * 0.3, c[2] * 0.3, PK.Ring);
    if (playSfx) this.w.audio.sfx('weapon_change');
  }

  reset(full: boolean): void {
    this.info = undefined; // 画廊可能已在重置前更换图集
    this.x = PLAY_W / 2;
    this.y = PLAY_H - 150;
    this.alive = true;
    this.entering = 0;
    this.invuln = 2;
    this.bombT = 0;
    this.shots.length = 0;
    this.thunderTargets.length = 0;
    this.focusCharge = 0;
    this.focusVis = 0;
    this.armorFlare = 0;
    this.deathbombT = 0;
    this.deathSnap = null;
    this.laserOn = 0;
    this.beamTilt = 0;
    this.fireCd = 0;
    this.bolts.length = 0;
    this.trailInit = false;
    if (full) {
      this.lives = this.startLives;
      this.bombs = this.startBombs;
      this.power = 1;
      this.weapon = 'red';
      this.missile = 0;
      this.ink = 0.4;
    }
  }

  // ------------------------------------------------------------ 更新

  update(realDt: number, dt: number): void {
    const w = this.w, inp = w.input;
    this.invuln = Math.max(0, this.invuln - realDt);
    if (this.sfxCd > 0) this.sfxCd -= realDt;
    if (this.armorFlare > 0) this.armorFlare = Math.max(0, this.armorFlare - realDt * 3.4);

    if (!this.alive) {
      // 决死炸弹回魂窗：中弹 85ms 内按下泼墨且有库存，撤销本次阵亡并发动决死泼墨
      if (this.deathSnap) {
        const pressedBomb = inp.pressed('bomb') || !!inp.buffered?.('bomb', 100);
        if (pressedBomb && this.bombs > 0) {
          inp.consume?.('bomb');
          this.alive = true;
          this.lives = this.deathSnap.lives;
          this.power = this.deathSnap.power;
          this.missile = this.deathSnap.missile;
          w.noMiss = this.deathSnap.noMiss;
          this.deathbombT = 0;
          this.deathSnap = null;
          this.bomb(true);
          w.ui.popup(this.x, this.y - 68, '决死泼墨！', 'seal');
          return;
        }
        this.deathbombT -= realDt;
        if (this.deathbombT <= 0) {
          this.dropPower(this.deathSnap.power);
          this.deathSnap = null;
        }
      }
      this.respawnT -= realDt;
      if (this.respawnT <= 0 && this.lives >= 0) this.respawn();
      this.updateShots(dt);
      return;
    }

    // 重生入场期间允许预设切武器，避免切色手感被吞
    const pick = inp.weaponPick?.();
    if (pick) this.setWeapon(pick);
    else if (inp.pressed('weapon')) {
      this.setWeapon(WEAPON_CYCLE[(WEAPON_CYCLE.indexOf(this.weapon) + 1) % 3]);
    }

    if (this.entering > 0) {
      this.entering -= realDt;
      this.y = approach(this.y, PLAY_H - 170, 5, realDt);
      this.focus = false;
    } else {
      this.focus = inp.down('focus');
      const steering = w.brush.steering;
      const sp = steering ? 0 : this.focus ? 200 : 420;
      this.x = clamp(this.x + inp.axisX * sp * realDt, 26, PLAY_W - 26);
      this.y = clamp(this.y + inp.axisY * sp * realDt, 50, PLAY_H - 36);
      this.bank = approach(this.bank, steering ? 0 : inp.axisX, 11, realDt);
      if (!w.trial && (inp.pressed('bomb') || (inp.buffered?.('bomb', 120) && this.bombT <= 0 && !w.brush.active))) {
        if (this.bombs > 0 && this.bombT <= 0 && !w.brush.active) {
          inp.consume?.('bomb');
          this.bomb();
        }
      }
    }
    this.focusVis = approach(this.focusVis, this.focus || w.brush.active ? 1 : 0, 16, realDt);
    this.firing = !w.trial && (inp.down('shoot') || (this.autoFire && w.enemies.length > 0)) && this.entering <= 0;
    this.ink = Math.min(1, this.ink + realDt * 0.012);
    this.engineFx(realDt);
    this.fire(dt);
    this.updateShots(dt);
    this.updateBomb(dt);
  }

  private engineFx(realDt: number): void {
    const w = this.w;
    const c = WEAPON_COL[this.weapon];
    const pL = this.gun('engineL'), pR = this.gun('engineR');
    if (!this.trailInit) {
      for (let i = 0; i < TRAIL_N; i++) {
        this.trailL[i * 2] = pL.x; this.trailL[i * 2 + 1] = pL.y + i * 7;
        this.trailR[i * 2] = pR.x; this.trailR[i * 2 + 1] = pR.y + i * 7;
      }
      this.trailInit = true;
    } else if (realDt > 0) {
      const drift = (this.focus ? 280 : 440) * realDt;
      for (let i = TRAIL_N - 1; i > 0; i--) {
        this.trailL[i * 2] = this.trailL[(i - 1) * 2];
        this.trailL[i * 2 + 1] = this.trailL[(i - 1) * 2 + 1] + drift;
        this.trailR[i * 2] = this.trailR[(i - 1) * 2];
        this.trailR[i * 2 + 1] = this.trailR[(i - 1) * 2 + 1] + drift;
      }
      this.trailL[0] = pL.x; this.trailL[1] = pL.y + 3;
      this.trailR[0] = pR.x; this.trailR[1] = pR.y + 3;
    }
    const ph = w.r.partHigh;
    const sz = this.focus ? 3.8 : 5.6;
    for (let s = 0; s < 2; s++) {
      const p = s === 0 ? pL : pR;
      ph.emitRaw(p.x + (Math.random() - 0.5) * 3, p.y + 2, (Math.random() - 0.5) * 35, 260 + Math.random() * 190,
        0.09 + Math.random() * 0.05, sz, 1.4, 0, 0, 0, 0, c[0], c[1], c[2], 1, c[0] * 0.3, c[1] * 0.3, c[2] * 0.3, PK.Dot);
    }
    if (w.frameNo % 2 === 0 && realDt > 0) {
      w.fx.push(this.x, this.y + 40, 0, 520, 16);
      const k = realDt * 60 * 0.14;
      w.fx.glowSplat(this.x, this.y + 36, 11, [c[0] * k, c[1] * k, c[2] * k]);
    }
  }

  // ------------------------------------------------------------ 射击

  private fire(dt: number): void {
    const w = this.w;
    this.fireCd -= dt;
    this.missileCd -= dt;
    this.focusCharge = approach(this.focusCharge, this.weapon === 'blue' && this.focus && this.firing ? 1 : 0, this.focus && this.firing ? 1.3 : 8, dt);
    this.laserOn = this.firing && this.weapon === 'blue' ? Math.min(1, this.laserOn + dt * 8) : Math.max(0, this.laserOn - dt * 10);
    if (!this.firing) {
      this.thunderTargets.length = 0;
      return;
    }
    const lv = this.power;
    if (w.progression.has('B1') && this.weapon === 'blue' && this.focus && this.firing) {
      if (w.input.axisX) this.beamTilt = Math.sign(w.input.axisX) * 0.16;
      w.progression.trigger('B1');
    } else this.beamTilt = 0;

    if (this.weapon === 'red' && this.fireCd <= 0) {
      this.fireCd = 0.105;
      const hasR1 = w.progression.has('R1');
      if (hasR1) w.progression.trigger('R1');
      const n = RED_COUNT[lv - 1];
      // 集中模式略微收束朱色火羽，让红武在打单点 Boss 时同样拥有战术手感差异
      const spread = deg(RED_SPREAD[lv - 1]) * (this.focus ? 0.62 : 1);
      const g = this.gun('gun');
      for (let i = 0; i < n; i++) {
        const k = n === 1 ? 0 : i / (n - 1) - 0.5;
        if (hasR1) {
          for (let s = -1; s <= 1; s += 2) {
            const ang = -Math.PI * 0.5 + s * (0.11 + (k + 0.5) * spread * 0.5);
            this.shots.push({ x: g.x + s * 13 + k * 13, y: g.y + Math.abs(k) * 14, vx: Math.cos(ang) * 1500, vy: Math.sin(ang) * 1500, dmg: 0.625, kind: 0, age: 0, dead: false, target: null });
          }
          continue;
        }
        const a = -Math.PI * 0.5 + k * spread;
        this.shots.push({ x: g.x + k * 26, y: g.y + Math.abs(k) * 14, vx: Math.cos(a) * 1500, vy: Math.sin(a) * 1500, dmg: 1.25, kind: 0, age: 0, dead: false, target: null });
      }
      if (this.sfxCd <= 0) { w.audio.sfx('shot_red', { vol: 0.48 }); this.sfxCd = 0.09; }
    }
    if (this.weapon === 'blue') {
      if (this.sfxCd <= 0) { w.audio.sfx('shot_blue', { vol: 0.44 }); this.sfxCd = 0.14; }
    }
    if (this.weapon === 'purple') {
      this.thunderRetarget -= dt;
      if (this.thunderRetarget <= 0) {
        this.thunderRetarget = 0.12;
        const n = THUNDER_N[lv - 1];
        const hasT1 = w.progression.has('T1');
        const cands: Enemy[] = [];
        for (let i = 0; i < w.enemies.length; i++) {
          const e = w.enemies[i];
          if (!w.targetable(e, true) || e.y >= this.y + 60) continue;
          const dx = e.x - this.x, dy = e.y - this.y;
          if (dx * dx + dy * dy < 577600) cands.push(e);
        }
        cands.sort((a, b) =>
          (hasT1 ? Number(w.companions.isMarked(b)) - Number(w.companions.isMarked(a)) : 0)
          || ((a.x - this.x) ** 2 + (a.y - this.y) ** 2) - ((b.x - this.x) ** 2 + (b.y - this.y) ** 2),
        );
        this.thunderTargets = cands.slice(0, n);
        if (hasT1 && this.thunderTargets.some((e) => w.companions.isMarked(e))) w.progression.trigger('T1');
      }
      let tw = 0;
      for (let i = 0; i < this.thunderTargets.length; i++) if (!this.thunderTargets[i].dead) this.thunderTargets[tw++] = this.thunderTargets[i];
      this.thunderTargets.length = tw;
      if (this.sfxCd <= 0) { w.audio.sfx('shot_purple', { vol: 0.44 }); this.sfxCd = 0.12; }
    }
    // 追踪墨矢
    if (this.missile > 0 && this.missileCd <= 0) {
      this.missileCd = 0.75;
      for (let i = 0; i < this.missile * 2; i++) {
        const left = (i & 1) === 0;
        const g = this.gun(left ? 'missileL' : 'missileR');
        const a = -Math.PI * 0.5 + (left ? -1 : 1) * (0.6 + 0.25 * (i >> 1));
        this.shots.push({ x: g.x, y: g.y, vx: Math.cos(a) * 380, vy: Math.sin(a) * 380, dmg: 7, kind: 1, age: 0, dead: false, target: null });
      }
      w.audio.sfx('missile', { vol: 0.48 });
    }
  }

  private updateShots(dt: number): void {
    const w = this.w;
    const lv = this.power;
    const shots = this.shots;
    let sw = 0;
    for (let i = 0; i < shots.length; i++) {
      const s = shots[i];
      s.age += dt;
      if (s.kind === 1) {
        if (!s.target || s.target.dead || !w.targetable(s.target, true)) {
          s.target = w.nearestEnemy(s.x, s.y, s.y + 100);
        }
        const sp = Math.min(1150, Math.hypot(s.vx, s.vy) + 1800 * dt);
        let a = Math.atan2(s.vy, s.vx);
        if (s.target && s.age > 0.12) {
          const ta = Math.atan2(s.target.y - s.y, s.target.x - s.x);
          a += clamp(angleDiff(a, ta), -7 * dt, 7 * dt);
        } else if (s.age > 0.12) {
          a += clamp(angleDiff(a, -Math.PI * 0.5), -3 * dt, 3 * dt);
        }
        s.vx = Math.cos(a) * sp;
        s.vy = Math.sin(a) * sp;
        if ((w.frameNo & 1) === 0) {
          w.r.partLow.emitRaw(s.x, s.y, -s.vx * 0.05, -s.vy * 0.05, 0.5, 3.2, 1, 0, 0, 2, 0, 0.02, 0.02, 0.02, 0.7, 0.02, 0.02, 0.02, PK.Ink);
          w.r.partHigh.emitRaw(s.x, s.y, 0, 0, 0.12, 5, 2, 0, 0, 0, 0, 2.0, 0.5, 0.15, 1, 2.0, 0.5, 0.15, PK.Dot);
        }
      }
      const px0 = s.x, py0 = s.y;
      s.x += s.vx * dt;
      s.y += s.vy * dt;
      if (s.y < -40 || s.y > PLAY_H + 40 || s.x < -40 || s.x > PLAY_W + 40 || s.age > 3) s.dead = true;
      if (!s.dead) {
        const hit = w.shotHit(s.x, s.y, s.kind === 0 ? 7 : 8, px0, py0);
        if (hit) {
          s.x = w.hitX; s.y = w.hitY;
          w.damage(hit, s.dmg, s.x, s.y, false, s.kind === 0 ? 'red' : 'neutral');
          s.dead = true;
        }
      }
      if (!s.dead) shots[sw++] = s;
    }
    shots.length = sw;

    if (!this.alive) return;
    // 青光束：贯穿
    if (this.laserOn > 0 && this.weapon === 'blue' && this.firing) {
      const g = this.gun('gun');
      const hw = (7 + lv * 2.2) * this.laserOn;
      const dps = (24 + (lv - 1) * 40 / 7) * (0.82 + 0.18 * this.focusCharge);
      const endX = g.x + Math.tan(this.beamTilt) * (g.y + 60);
      const hits: { e: Enemy; x: number; y: number }[] = [];
      for (let i = 0; i < w.enemies.length; i++) {
        const e = w.enemies[i];
        if (w.targetable(e, true) && w.hitSegment(e, g.x, g.y, endX, -60, hw)) hits.push({ e, x: w.hitX, y: w.hitY });
      }
      hits.sort((a, b) => b.y - a.y);
      for (let i = 0; i < hits.length; i++) {
        const h = hits[i];
        w.damage(h.e, dps * dt * this.laserOn * Math.pow(0.66, i), h.x, h.y, false, 'blue');
        if (h.e.invulnerable) break;
      }
    }
    // 雷弧
    if (this.weapon === 'purple' && this.firing) {
      const n = Math.max(1, this.thunderTargets.length);
      const per = (20 + (lv - 1) * 34 / 7) * (n === 1 ? 1 : 1.25 / n);
      for (let i = 0; i < this.thunderTargets.length; i++) {
        const e = this.thunderTargets[i];
        w.damage(e, per * dt, e.x, e.y + e.radius * 0.65, false, 'purple');
      }
      if (!this.thunderTargets.length) {
        const g = this.gun('gun');
        const struck = new Set<Enemy>();
        for (let side = -1; side <= 1; side += 2) {
          const ex = g.x + side * 70, ey = g.y - 280;
          for (let i = 0; i < w.enemies.length; i++) {
            const e = w.enemies[i];
            if (!struck.has(e) && w.targetable(e, true) && w.hitSegment(e, g.x, g.y, ex, ey, 18)) {
              struck.add(e);
              w.damage(e, per * 0.6 * dt, w.hitX, w.hitY, false, 'purple');
            }
          }
        }
      }
    }
  }

  // ------------------------------------------------------------ 炸弹「泼墨」

  bomb(deathbomb = false): void {
    const w = this.w;
    if (this.bombs <= 0 || this.bombT > 0 || !this.alive || w.brush.active) return;
    this.bombs--;
    this.bombT = w.progression.bombMods.duration;
    w.progression.onBomb();
    this.invuln = Math.max(this.invuln, deathbomb ? 3.8 : 3.4);
    const sfxId = this.weapon === 'blue' ? 'bomb_blue' : this.weapon === 'purple' ? 'bomb_purple' : 'bomb_red';
    w.audio.sfx(sfxId);
    w.fx.flash(deathbomb ? 0.45 : 0.3, deathbomb ? [1.2, 0.85, 0.25] : [0.9, 0.35, 0.2]);
    w.fx.shake(0.6);
    w.fx.impulse(0, -14);
    w.fx.aberration(0.8);
    w.fx.shockwave(this.x, this.y, 900, 22, 1.1);
    w.clearBullets(true);
  }

  private updateBomb(dt: number): void {
    if (this.bombT <= 0) return;
    const w = this.w;
    const prev = this.bombT;
    this.bombT = Math.max(0, this.bombT - dt);
    const u = 1 - this.bombT / w.progression.bombMods.duration;
    const waveY = PLAY_H + 80 - Math.min(1, u / 0.55) * (PLAY_H + 300);
    if (u < 0.6) {
      for (let i = 0; i < 9; i++) {
        const x = (i + 0.5) * (PLAY_W / 9) + (Math.random() - 0.5) * 60;
        w.r.fluid.splat({ x, y: waveY, r: 55, vx: (Math.random() - 0.5) * 300, vy: -1100, ink: [0.012, 0.01, 0.01, 0.6] });
      }
      const pl = w.r.partLow, ph = w.r.partHigh;
      const cnt = Math.round(14 * w.fx.density);
      for (let i = 0; i < cnt; i++) {
        const x = Math.random() * PLAY_W;
        pl.emitRaw(x, waveY + Math.random() * 60, (Math.random() - 0.5) * 200, -500 - Math.random() * 600, 1.2, 4 + Math.random() * 7, 2, 0, 0, 2, 300, 0.02, 0.02, 0.02, 0.9, 0.02, 0.02, 0.02, PK.Ink);
        ph.emitRaw(x, waveY, (Math.random() - 0.5) * 300, -700 - Math.random() * 500, 0.8, 3, 0.6, 0, 10, 2.5, 0, 2.2, 1.4, 0.35, 1, 2.2, 1.4, 0.35, PK.Leaf);
        pl.emitRaw(x, waveY, (Math.random() - 0.5) * 200, -300 - Math.random() * 400, 1.8, 5, 1, Math.random() * 6, 4, 1.2, 60, 0.75, 0.08, 0.05, 0.9, 0.75, 0.08, 0.05, PK.Petal);
      }
    }
    const dmg = dt * w.progression.bombMods.damageScale;
    for (let i = 0; i < w.enemies.length; i++) {
      const e = w.enemies[i];
      if (w.targetable(e)) w.damage(e, (e.phaseLock ? 160 : 320) * dmg, e.x, e.y, true, 'ink');
    }
    if (Math.floor(prev * 10) !== Math.floor(this.bombT * 10)) w.clearBullets(true);
  }

  // ------------------------------------------------------------ 死亡与重生

  /** 被敌弹/激光/撞机致命命中时入口：优先检测 100ms 炸弹预输入触发决死泼墨。 */
  onFatalHit(): void {
    if (!this.alive || this.invuln > 0 || this.bombT > 0) return;
    const inp = this.w.input;
    if (this.bombs > 0 && !this.w.brush.active && (inp.pressed('bomb') || !!inp.buffered?.('bomb', 100))) {
      inp.consume?.('bomb');
      this.bomb(true);
      this.w.ui.popup(this.x, this.y - 68, '决死泼墨！', 'seal');
      return;
    }
    this.die();
  }

  die(): void {
    const w = this.w;
    if (!this.alive || this.invuln > 0 || this.bombT > 0) return;
    this.deathSnap = this.bombs > 0 && this.lives > 0 ? { lives: this.lives, power: this.power, missile: this.missile, noMiss: w.noMiss } : null;
    this.deathbombT = this.deathSnap ? 0.085 : 0;
    this.alive = false;
    this.lives--;
    this.respawnT = 1.4;
    w.noMiss = false;
    w.fx.explosion(this.x, this.y, 'l', 'fire');
    w.fx.flash(0.6, [1, 0.3, 0.2]);
    w.fx.aberration(1);
    w.audio.sfx('player_die');
    w.brush.cancel();
    // 可回魂时延迟结算掉落，避免恢复火力后立即拾取本次阵亡的道具。
    if (!this.deathSnap) this.dropPower(this.power);
    this.power = Math.max(1, this.power - 2);
    this.missile = Math.max(0, this.missile - 1);
    w.clearBullets(false);
    if (this.lives < 0) w.onGameOver();
  }

  private dropPower(power: number): void {
    if (power > 1) this.w.drop('p', this.x, this.y);
    if (power > 3) this.w.drop('weapon', this.x, this.y);
  }

  respawn(): void {
    this.alive = true;
    this.x = PLAY_W / 2;
    this.y = PLAY_H + 60;
    this.entering = 0.9;
    this.invuln = 3.2;
    this.bombs = Math.max(this.bombs, 3);
    this.bank = 0;
    this.deathbombT = 0;
    this.deathSnap = null;
    this.trailInit = false;
  }

  // ------------------------------------------------------------ 绘制

  draw(r: Renderer, time: number): void {
    const w = this.w;
    const shots = this.shots;
    const missileInfo = shots.length ? r.atlas.get('player_missile') : null;
    for (let i = 0; i < shots.length; i++) {
      const s = shots[i];
      const rot = Math.atan2(s.vy, s.vx) + Math.PI * 0.5;
      if (s.kind === 0) {
        r.impact.feather(s.x, s.y, rot, 13 + this.power * 0.6, 'red');
        const invSp = 1 / (Math.hypot(s.vx, s.vy) || 1);
        r.ribbonMid.line(s.x - s.vx * invSp * 40, s.y - s.vy * invSp * 40, s.x, s.y, 2.4, RS.Trail, 1.5, 0.22, 0.035, 0.65);
        if ((i & 1) === 0) r.addShotLight(s.x, s.y);
      } else {
        r.air.push(missileInfo!, s.x, s.y, rot, 1, 1, 0, 0, 1.5, 1, 1, 1, 1);
        r.addShotLight(s.x, s.y);
      }
    }
    if (!this.alive) return;

    // 连续双发推进尾焰光带（颜色随当前三色武器联动）
    if (this.trailInit) {
      const c = WEAPON_COL[this.weapon];
      const wTrail = this.focus ? 3.2 : 4.8;
      r.ribbonMid.strip(this.trailL, wTrail, RS.Trail, c[0] * 0.9, c[1] * 0.9, c[2] * 0.9, 0.65);
      r.ribbonMid.strip(this.trailR, wTrail, RS.Trail, c[0] * 0.9, c[1] * 0.9, c[2] * 0.9, 0.65);
    }

    // 取消倾转 [-0.35, 0.35] 僵尸死区，叠加丝滑滚转透视
    let frame = clamp(Math.round((this.bank + 1) * 2), 0, 4);
    if (this.sprite.frames.length === 16) {
      const ab = Math.abs(this.bank);
      if (ab > 0.14) {
        const idx = Math.min(3, Math.floor((ab - 0.14) * 5.2));
        frame = this.bank < 0 ? 4 + idx : 12 + idx;
      } else {
        frame = Math.floor(time * 10) % 4;
      }
    }
    const visRot = this.bank * 0.085;
    const visSx = 1 - Math.abs(this.bank) * 0.08;
    const alpha = this.invuln > 0 ? 0.8 + 0.2 * Math.cos(time * 24) : 1;
    r.shadows.push(this.sprite, this.x, this.y, visRot, visSx, 1, frame, 0, 0, 1, 1, 1, alpha);
    r.player.push(this.sprite, this.x, this.y, visRot, visSx, 1, frame, this.armorFlare * 0.3, 0.7 + this.power * 0.045 + this.armorFlare * 0.5, 1, 1, 1, alpha);
    r.impact.armor(this.x, this.y, this.power, this.weapon, this.bank, alpha, this.armorFlare);

    // 无敌柔光护罩环
    if (this.invuln > 0) {
      const fade = Math.min(1, this.invuln * 2.5);
      const rad = 34 + Math.sin(time * 14) * 2.5;
      for (let i = 0; i <= 24; i++) {
        const a = (i / 24) * 6.2831853 + time * 1.5;
        ringScratch[i * 2] = this.x + Math.cos(a) * rad;
        ringScratch[i * 2 + 1] = this.y + Math.sin(a) * rad;
      }
      r.ribbonTop.strip(ringScratch.subarray(0, 50), 2.4, RS.InkHalo, 1.5, 1.35, 0.75, fade * (0.4 + 0.25 * Math.sin(time * 18)));
    }

    // Focus 集中模式丝滑判定点 + 旋转符阵 + 擦弹感应圈
    if (this.focusVis > 0.02) {
      const fv = this.focusVis;
      r.bullets.add(this.x, this.y, time * 2.4, 4.4 * (0.7 + 0.3 * fv), 0, 1.8, 0.28, 0.16, 1, fv, 0.5);
      const gRad = this.grazeR * (0.85 + 0.15 * fv);
      for (let i = 0; i <= 24; i++) {
        const a = (i / 24) * 6.2831853 - time * 1.8;
        ringScratch[i * 2] = this.x + Math.cos(a) * gRad;
        ringScratch[i * 2 + 1] = this.y + Math.sin(a) * gRad;
      }
      r.ribbonTop.strip(ringScratch.subarray(0, 50), 1.6, RS.InkHalo, 1.7, 0.45, 0.22, fv * 0.45);
    }

    // 青光束
    if (this.laserOn > 0) {
      const g = this.gun('gun');
      const hw = (7 + this.power * 2.2) * this.laserOn;
      const tanTilt = Math.tan(this.beamTilt);
      for (let i = 0; i < 9; i++) {
        const yy = g.y - ((time * 460 + i * 97) % Math.max(1, g.y + 50));
        r.impact.feather(g.x + tanTilt * (g.y - yy) + Math.sin(i * 2.7 + time * 4) * hw * 0.18, yy, Math.sin(i + time) * 0.12, 9 + this.power * 0.5, 'blue', this.laserOn * 0.7);
      }
      const flick = 0.9 + 0.1 * Math.sin(time * 90);
      const ex = g.x + tanTilt * (g.y + 40);
      r.ribbonMid.line(g.x, g.y, ex, -40, hw * 1.35 * flick, RS.Glow, 0.02, 0.22, 0.16, 0.45);
      r.ribbonMid.line(g.x, g.y, ex, -40, hw * (0.4 + 0.25 * this.focusCharge), RS.Bolt, 0.08, 0.9, 0.65, 0.85);
      r.partHigh.emitRaw(g.x, g.y, 0, 0, 0.06, hw * 2.2, hw, 0, 0, 0, 0, 0.1, 1.2, 0.85, 0.5, 0.1, 1.2, 0.85, PK.Dot);
    }
    // 雷弧
    if (this.weapon === 'purple' && this.firing) this.drawThunder(r, time);
    else this.bolts.length = 0;
  }

  private drawThunder(r: Renderer, time: number): void {
    const lv = this.power;
    const g = this.gun('gun');
    if (time - this.boltT >= 0.05 || this.boltT > time) {
      this.boltT = time;
      const hw = 5.0 + lv * 0.85;
      const set: ThunderBolt[] = [];
      if (this.thunderTargets.length) {
        let px = g.x, py = g.y;
        for (let i = 0; i < this.thunderTargets.length; i++) {
          const e = this.thunderTargets[i];
          const from = i > 0 && (e.x - px) ** 2 + (e.y - py) ** 2 < 102400 ? this.thunderTargets[i - 1] : null;
          const fx = from ? px : g.x, fy = from ? py : g.y;
          const ty = e.y + e.radius * 0.65;
          set.push({ ...makeBolt(fx, fy, e.x, ty, hw * (i > 0 ? 0.75 : 1), 1 + (lv >> 2)), from, to: e });
          px = e.x; py = ty;
        }
        r.lights.pulse(g.x, g.y - 30, 150, 0.6, 0.35, 1.1, 0.1);
      } else {
        const k = 2 + (lv >> 2);
        for (let i = 0; i < k; i++) {
          const a = -Math.PI * 0.5 + (Math.random() - 0.5) * 1.1;
          const l = 90 + Math.random() * 130;
          set.push({ ...makeBolt(g.x, g.y - 6, g.x + Math.cos(a) * l, g.y + Math.sin(a) * l, hw * 0.7, Math.random() < 0.5 ? 1 : 0), from: null, to: null });
        }
      }
      this.bolts.unshift(set);
      if (this.bolts.length > 2) this.bolts.length = 2;
    }
    for (let gi = this.bolts.length - 1; gi >= 0; gi--) {
      const grp = this.bolts[gi];
      for (let bi = 0; bi < grp.length; bi++) {
        const b = grp[bi];
        let t = b.trunk, branches = b.branches;
        if (gi === 0) {
          const pts = t.pts, last = pts.length - 2;
          const { from, to } = b;
          const sx = (from ? from.x : g.x) - pts[0], sy = (from ? from.y + from.radius * 0.65 : g.y) - pts[1];
          const ex = to ? to.x - pts[last] : sx, ey = to ? to.y + to.radius * 0.65 - pts[last + 1] : sy;
          const move = (p: number[], u?: number): number[] => {
            const out = new Array<number>(p.length);
            const denom = Math.max(1, (p.length >> 1) - 1);
            for (let i = 0; i < p.length; i += 2) {
              const f = u ?? (i >> 1) / denom;
              out[i] = p[i] + sx + (ex - sx) * f;
              out[i + 1] = p[i + 1] + sy + (ey - sy) * f;
            }
            return out;
          };
          branches = b.branches.map((br) => ({ pts: move(br.pts, br.attachFrac ?? 0.5), w: br.w }));
          t = { pts: move(pts), w: t.w };
        }
        const phase = this.boltT * 12 + bi * 2.7;
        if (gi > 0) {
          r.ribbonMid.strip(t.pts, t.w.map((x) => x * 2.3), RS.Glow, 0.25, 0.035, 0.6, 0.11);
          continue;
        }
        r.ribbonMid.strip(t.pts, t.w.map((x) => x * 3.8), RS.Glow, 0.33, 0.06, 0.78, 0.28);
        r.thunder.path(t.pts, t.w, 1, phase);
        for (let j = 0; j < branches.length; j++) {
          const br = branches[j];
          r.ribbonMid.strip(br.pts, br.w.map((x) => x * 3), RS.Glow, 0.35, 0.06, 0.8, 0.17);
          r.thunder.path(br.pts, br.w, 0.8, phase + j * 1.6, true);
        }
        const n = t.pts.length >> 1;
        for (let i = 2; i < n - 2; i += 5) {
          r.lights.add(t.pts[i * 2], t.pts[i * 2 + 1], 130, 0.32, 0.14, 0.68);
        }
      }
    }
  }
}

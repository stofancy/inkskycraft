// 玩家「朱雀」：移动、倾斜、三色主武器、追踪墨矢、泼墨炸弹、决死回魂、死亡与重生。
import { angleDiff, approach, clamp } from '../core/math';
import { BEAM_LOCK, beamRadius, FOCUS_SPREAD, RED_ANGLES, RED_COUNT, THUNDER_N, WEAPON_CYCLE, WING_ANGLES } from './shot-pattern';
import { drawGrazeEdges, drawWingSlipstream } from './focus';
import { PK } from '../gl/particles';
import { RS } from '../gl/ribbons';
import { makeBolt, type Bolt } from './bolt';
import type { Renderer } from '../gl/renderer';
import type { SpriteInfo } from '../gl/atlas';
import { PLAY_H, PLAY_W, type WeaponColor } from '../types';
import { salvoTarget, type Enemy } from './enemy';
import type { World } from './world';
import type { ImpactHistory } from './impact';

interface Volley {
  split: boolean;
  hits: Map<Enemy, {count: number; wing: number}>;
}

type Shot = {
  x: number; y: number; vx: number; vy: number;
  dmg: number;
  age: number; dead: boolean;
  target: Enemy | null;
  volley: Volley;
} & ({ kind: 0; center: boolean } | {
  kind: 1;
  // 墨矢尾迹的两个跟随点，按战斗时钟更新。
  midX: number; midY: number; tailX: number; tailY: number;
});

/** 放电几何与其端点共存；重选目标不会改变缓存链条的拓扑。 */
interface ThunderBolt extends Bolt { from: Enemy | null; to: Enemy | null }

// 雷弧和光晕在调用中就写入各自的顶点缓冲。主干、支线轮用同一块暂存，长度始终等于本条路径。
const projectedArc: number[] = [], glowWidth: number[] = [];

function glow(w: number[], scale: number) {
  glowWidth.length = w.length;
  for (let i = 0; i < w.length; i++) glowWidth[i] = w[i] * scale;
  return glowWidth;
}

function projectArc(src: number[], sx: number, sy: number, ex: number, ey: number, anchor?: number) {
  projectedArc.length = src.length;
  const last = src.length - 2;
  for (let i = 0; i <= last; i += 2) {
    const u = anchor ?? i / last;
    projectedArc[i] = src[i] + sx + (ex - sx) * u;
    projectedArc[i + 1] = src[i + 1] + sy + (ey - sy) * u;
  }
  return projectedArc;
}

const BEAM_RELAY = .6;
const BEAM_TOP = -60;
const DEATHBOMB_WINDOW = { easy: .6, normal: .5, hard: .4 };
const RESPAWN_BOMBS = 3;
const THUNDER_RANGE = 760;
// 未锁定时三束短雷的相对落点，判定与绘制共用。
const THUNDER_FAN = [[-70, -280], [0, -280], [70, -280]] as const;
const WEAPON_COL: Record<WeaponColor, [number, number, number]> = {
  red: [2.2, 0.72, 0.16],
  blue: [0.14, 1.45, 1.05],
  purple: [1.25, 0.3, 1.75],
};

// RS.Trail 从第一点淡入，最后一点始终贴住喷口。
const TRAIL_W = [.4, 1.1, 2, 3, 4, 5, 6, 7.5, 7, 5.5];
const TRAIL_N = TRAIL_W.length;
const arrowPath = new Float32Array(6);
const arrowWidth = [1, 3, 4.5];
const ringScratch = new Float32Array(26 * 2);

// 小满的四排分镜中，第 2、4 排已经倾转过。扣除原画的机头角度后再施加实际转向。
const NOSE_ANGLE = [0,0,0,0, -.367,-.434,-.44,-.434, 0,0,0,0, .43,.42,.439,.44];

/** 保留原分镜的瓷白机首，铜轴以下的尾翼、喷口和尾焰独立随动。 */
function flightHull(sprite: SpriteInfo): SpriteInfo {
  if (!sprite.sheet || sprite.frames.length !== 16) return sprite;
  const bottom = .48;
  return {
    ...sprite, h: sprite.h * bottom, pivot: [0, sprite.h * (1 - bottom) / 2],
    frames: sprite.frames.map(fr => ({ ...fr, v1: fr.v0 + (fr.v1 - fr.v0) * bottom })),
  };
}

export class Player {
  x = PLAY_W / 2;
  y = PLAY_H - 150;
  alive = true;
  /** 重生入场中（不可操作）。 */
  entering = 0;
  private sortie = 1;
  /** 锁定和闪避要在同一次飞行内完成。残机会因得分增加，不能用来识别复飞。 */
  get flight(): number { return this.alive && this.entering <= 0 ? this.sortie : 0; }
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
  private lightningStrike?: { bolt: Bolt; at: number };
  private laserOn = 0;
  private beamEndY = BEAM_TOP;
  private beamTilt = 0;
  private steerHold = 0;
  private beamTarget?: Enemy;
  private beamGrace = 0;
  private focusCharge = 0;
  /** 收翼与机心平滑显隐 0..1。 */
  private focusVis = 0;
  /** 切武器/升级的护甲展开高亮 0..1。 */
  private armorFlare = 0;
  /** 待救时战场定格，生命、火力、无伤和掉落均未结算。 */
  deathbombT = 0;
  private pendingImpact?: ImpactHistory;
  get deathbombWindow(): number { return DEATHBOMB_WINDOW[this.w.diffId]; }
  private trailL = new Float32Array(TRAIL_N * 2);
  private trailR = new Float32Array(TRAIL_N * 2);
  private trailInit = false;
  private info?: SpriteInfo;
  private hull?: SpriteInfo;

  private get yaw(): number {
    return this.bank * (.19 - this.focusVis * .09);
  }

  constructor(readonly w: World) {}

  get sprite(): SpriteInfo {
    return (this.info ??= this.w.r.atlas.get('player'));
  }

  /** 墨鸢只沿当前仍有效的首雷落点追击，停火和换色时不沿用旧目标。 */
  get thunderLock(): Enemy | undefined {
    if (!this.alive || !this.firing || this.weapon !== 'purple') return;
    const head = this.thunderTargets[0];
    if (head && head.hp > 0 && this.w.targetable(head)) return head;
  }

  gun(name: string): { x: number; y: number } {
    const a = this.sprite.anchors[name];
    return a ? { x: this.x + a[0], y: this.y + a[1] } : { x: this.x, y: this.y - 30 };
  }

  triggerFlare(): void {
    this.armorFlare = 1;
  }

  /** 拾取时告诉玩家这一级改变了什么。用发射表计算分路，双路火羽也算在内。 */
  powerGain(): string {
    const i=this.power-1;
    let gain:string;
    if (this.weapon==='red') {
      const paths=RED_COUNT[i]*(this.w.progression.has('R1') ? 2 : 1);
      gain=RED_COUNT[i]===RED_COUNT[i-1] ? '中羽增强' : '火羽分'+paths+'路';
    } else if (this.weapon==='purple') {
      gain=THUNDER_N[i]===THUNDER_N[i-1] ? '雷弧增强' : '雷连'+THUNDER_N[i]+'敌';
    } else gain='光束加宽';
    return (this.power===8 ? '满级' : this.power+'级')+' · '+gain;
  }

  setWeapon(next: WeaponColor, playSfx = true): void {
    if (this.weapon === next) return;
    this.weapon = next;
    this.resetAim();
    this.laserOn = 0;
    this.bolts.length = 0;
    this.thunderTargets.length = 0;
    this.armorFlare = 1;
    const c = WEAPON_COL[next];
    this.w.r.partHigh.emitRaw(this.x, this.y, 0, 0, 0.24, 0, 0, 26, 68, 0, 0,
      c[0], c[1], c[2], 0.85, c[0] * 0.3, c[1] * 0.3, c[2] * 0.3, PK.Ring);
    if (playSfx) this.w.audio.sfx('weapon_change');
    if (this.w.nine) this.w.progression.borrow();
  }

  reset(full: boolean): void {
    this.info = undefined; // 画廊可能已在重置前更换图集
    this.hull = undefined;
    this.bank = 0;
    this.x = PLAY_W / 2;
    this.y = PLAY_H - 150;
    this.alive = true;
    this.entering = 0;
    this.invuln = 2;
    this.bombT = 0;
    this.shots.length = 0;
    this.thunderTargets.length = 0;
    this.resetAim();
    this.focusVis = 0;
    this.armorFlare = 0;
    this.deathbombT = 0;
    this.pendingImpact = undefined;
    this.respawnT = 0;
    this.laserOn = 0;
    this.fireCd = 0;
    this.missileCd = 0;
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
    if (this.deathbombT > 0) {
      // 最后一个可见帧仍接受按键。暂停时 World 不推进这个时钟。
      if (this.bombs > 0 && inp.pressed('bomb')) this.rescue();
      else if ((this.deathbombT -= realDt) < 1e-6) this.die();
      return;
    }
    this.invuln = Math.max(0, this.invuln - realDt);
    if (this.sfxCd > 0) this.sfxCd -= realDt;
    if (this.armorFlare > 0) this.armorFlare = Math.max(0, this.armorFlare - realDt * 3.4);

    if (!this.alive) {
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
      const sp = steering ? 0 : (this.focus ? 200 : 420) * (w.skills.boosted ? 1.2 : 1);
      this.x = clamp(this.x + inp.axisX * sp * realDt, 26, PLAY_W - 26);
      this.y = clamp(this.y + inp.axisY * sp * realDt, 50, PLAY_H - 36);
      this.bank = approach(this.bank, steering ? 0 : inp.axisX, 11, realDt);
      // 选择友印和鲲鹏交接期间没有攻击目标。离场前按下的键也不留给下一段。
      if ((w.bombBlocked && !w.trial && !w.bridge) && inp.pressed('bomb')) inp.consume('bomb');
      if (!w.bombBlocked && !w.bombLocked && !w.r.mantraLoading && (inp.pressed('bomb') || (inp.buffered?.('bomb', 120) && this.bombT <= 0 && !w.brush.active))) {
        if (this.bombs > 0 && this.bombT <= 0 && !w.brush.active) {
          inp.consume?.('bomb');
          this.bomb();
        }
      }
    }
    this.focusVis = approach(this.focusVis, this.focus || w.brush.active ? 1 : 0, 16, realDt);
    this.firing = !w.trial && !w.reply && !w.stageSealed && !w.bridge?.waiting && !w.transforming && !w.awaitingSeal && !w.inheriting
      && (inp.down('shoot') || (this.autoFire && w.canAutoFire)) && this.entering <= 0;
    this.ink = Math.min(1, this.ink + realDt * 0.012);
    this.engineFx(realDt);
    this.fire(dt * (w.skills.boosted ? 1.45 : 1));
    this.updateShots(dt);
    w.mantra.update(realDt);
  }

  private engineFx(realDt: number): void {
    const w = this.w;
    const c = WEAPON_COL[this.weapon];
    const sn = Math.sin(this.yaw), cs = Math.cos(this.yaw);
    const cx = this.x - sn * 22, cy = this.y + cs * 22;
    const speed = 510 - this.focusVis * 220;
    const last = (TRAIL_N - 1) * 2;
    // 后退时避免机身追上尾焰。大位移招式直接重接，防止拖尾横穿战场。
    const dx = cx - (this.trailL[last] + this.trailR[last]) * .5;
    const dy = cy - (this.trailL[last + 1] + this.trailR[last + 1]) * .5;
    if (dx * dx + dy * dy > 64 * 64) this.trailInit = false;
    const drift = speed * realDt + dy * .55;
    for (let side = -1; side <= 1; side += 2) {
      const trail = side < 0 ? this.trailL : this.trailR;
      const x = cx + cs * side * 8, y = cy + sn * side * 8;
      if (!this.trailInit) {
        for (let j = 0; j < last; j += 2) {
          trail[j] = x;
          trail[j + 1] = y + (last - j) * 3;
        }
      } else if (realDt > 0) {
        for (let j = 0; j < last; j += 2) {
          trail[j] = trail[j + 2] - sn * drift * .45;
          trail[j + 1] = trail[j + 3] + drift;
        }
      }
      trail[last] = x; trail[last + 1] = y;
      if (realDt > 0) w.r.partHigh.emitRaw(x, y + 3, -sn * speed + (Math.random() - .5) * 42, speed * (.72 + Math.random() * .28),
        .065 + Math.random() * .05, 0, 0, 4.4 - this.focusVis, 1, 0, 0,
        c[0], c[1], c[2], .9, c[0] * .3, c[1] * .3, c[2] * .3, PK.Dot);
    }
    this.trailInit = true;
    if (w.frameNo % 2 === 0 && realDt > 0) {
      w.fx.push(cx, cy + 12, -sn * speed, speed, 13);
      const k = realDt * 60 * (.051 - .018 * this.focusVis);
      w.fx.glowSplat(cx, cy + 10, 9, [c[0] * k, c[1] * k, c[2] * k]);
    }
  }

  // ------------------------------------------------------------ 射击

  private resetAim(): void {
    this.beamTarget = undefined;
    this.beamGrace = this.focusCharge = this.beamTilt = this.steerHold = 0;
    this.thunderRetarget = 0;
    this.lightningStrike = undefined;
  }

  private fire(dt: number): void {
    const w = this.w;
    this.fireCd -= dt;
    this.missileCd -= dt;
    this.laserOn = this.firing && this.weapon === 'blue' ? Math.min(1, this.laserOn + dt * 8) : Math.max(0, this.laserOn - dt * 10);
    if (!this.firing) {
      this.resetAim();
      this.thunderTargets.length = 0;
      return;
    }
    const lv = this.power;
    if (w.progression.has('B1') && this.weapon === 'blue' && this.focus) {
      // 留两三帧让轻点也能扫过邻道，然后自动回正，躲弹时不用松集中。
      if (Math.abs(w.input.axisX) > .1 && !w.brush.steering) {
        this.beamTilt = w.input.axisX * .16;
        this.steerHold = .08;
      } else if ((this.steerHold -= dt) <= 0) {
        this.beamTilt = approach(this.beamTilt, 0, 22, dt);
        if (Math.abs(this.beamTilt) < .006) this.beamTilt = 0;
      }
    } else this.beamTilt = this.steerHold = 0;

    if (this.weapon === 'red' && this.fireCd <= 0) {
      this.fireCd = 0.105;
      const split = w.progression.has('R1');
      const volley: Volley = { split, hits: new Map() };
      const n = RED_COUNT[lv - 1];
      const spread = this.focus ? FOCUS_SPREAD : 1;
      const g = this.gun('gun');
      const angles = split ? WING_ANGLES : RED_ANGLES;
      // 新羽首先换来新的射线。加深中羽的收益逐级收敛，满级贴身也有瞄准的必要。
      const center = 1.25 + .32 * (lv - 1) / (lv + 2);
      for (let i = 0; i < (split ? n : (n + 1) / 2); i++) {
        const a = angles[i] * spread;
        const dmg = (i ? 1.25 : center) * (split ? .5 : 1);
        const offset = split ? 6 + i * 1.4 : i * 3;
        for (let side = -1; side <= 1; side += 2) {
          this.shots.push({ x: g.x + side * offset, y: g.y + i * 1.6, vx: side * Math.sin(a) * 1500, vy: -Math.cos(a) * 1500, dmg, kind: 0, age: 0, dead: false, target: null, volley, center: !i });
          if (!offset) break;
        }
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
          if (!w.targetable(e) || e.y >= this.y + 60) continue;
          const dx = e.x - this.x, dy = e.y - this.y;
          const d2 = dx * dx + dy * dy;
          if (d2 > THUNDER_RANGE ** 2 && !e.data.freeLock) {
            // 只补偿首领、首领部件和大型目标，普通战车的挂炮也要飞入射程。
            if (!e.def.boss && !e.parent?.def.boss && e.radius <= 60) continue;
            // 只沿瞄准方向探到射程边缘，避免把横向翼宽当成整圈射程加成。
            const u = THUNDER_RANGE / Math.sqrt(d2);
            if (!w.hitSegment(e, this.x, this.y, this.x + dx * u, this.y + dy * u, 0)) continue;
          }
          cands.push(e);
        }
        // 收束主雷时，横移对准游动的亮鳞才会抢锁。追随伙伴标记仍由天赋决定。
        const aimed = (e: Enemy) => e.data.hot && e.data.sealHp > 0 && Math.abs(e.x - this.x) < 78 ? 1 : 0;
        cands.sort((a, b) =>
          (hasT1 ? Number(w.companions.isMarked(b)) - Number(w.companions.isMarked(a)) : 0)
          || (this.focus ? aimed(b) - aimed(a) : 0)
          || ((a.x - this.x) ** 2 + (a.y - this.y) ** 2) - ((b.x - this.x) ** 2 + (b.y - this.y) ** 2),
        );
        if (cands.length && cands[0] !== this.thunderTargets[0]) {
          const e = cands[0];
          w.fx.hit(e.x, e.y + e.radius * .65, [1.5, .8, 2.2], 5);
        }
        this.thunderTargets = cands.slice(0, n);
      }
      let tw = 0;
      for (let i = 0; i < this.thunderTargets.length; i++) if (w.targetable(this.thunderTargets[i])) this.thunderTargets[tw++] = this.thunderTargets[i];
      if (tw < this.thunderTargets.length) this.thunderRetarget = 0;
      this.thunderTargets.length = tw;
      if (this.sfxCd <= 0) { w.audio.sfx('shot_purple', { vol: 0.44 }); this.sfxCd = 0.12; }
    }
    // 追踪墨矢
    if (this.missile > 0 && this.missileCd <= 0) {
      this.missileCd = 0.75;
      const volley: Volley = { split: false, hits: new Map() };
      for (let i = 0; i < this.missile * 2; i++) {
        const left = (i & 1) === 0;
        const g = this.gun(left ? 'missileL' : 'missileR');
        const a = -Math.PI * 0.5 + (left ? -1 : 1) * (0.6 + 0.25 * (i >> 1));
        this.shots.push({ x: g.x, y: g.y, vx: Math.cos(a) * 380, vy: Math.sin(a) * 380, dmg: 4.2, kind: 1,
          midX:g.x, midY:g.y, tailX:g.x, tailY:g.y, age: 0, dead: false, target: null, volley });
      }
      w.audio.sfx('missile', { vol: 0.48 });
    }
  }

  /** 先分追两翼。小队进入视野后逐一锁定，主动瞄准的射击和迎面撞上的墨矢仍可直接命中。 */
  private missileTarget(s: Shot, live: number): Enemy | null {
    let best: Enemy | null = null, cost = Infinity;
    for (const e of this.w.enemies) {
      if (e.hp <= 0 || e.y > s.y + 100 || e.y < 0 || e.x < 0 || e.x > PLAY_W || !this.w.targetable(e)) continue;
      const arriving = e.data.contentRole === 'normal' && !e.parent;
      if (arriving && e.age < (this.w.diffId === 'easy' ? .22 : .48)) continue;
      let n = 0;
      // 前 live 个是这帧已经更新、仍在飞行的弹，按发射顺序分配。
      for (let i = 0; i < live; i++) if (this.shots[i].target === e) n++;
      if (arriving ? (e.age < 1.3 && n > 0) : (!e.def.boss && !e.parent && e.age < .8 && n >= 2)) continue;
      const d = (s.x - e.x) ** 2 + (s.y - e.y) ** 2 + n * 300 ** 2;
      if (d < cost) { cost = d; best = e; }
    }
    return best;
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
        if (s.age > .12 && (!s.target || !w.targetable(s.target))) {
          s.target = this.missileTarget(s, sw);
        }
        const sp = Math.min(1150, Math.hypot(s.vx, s.vy) + 1800 * dt);
        let a = Math.atan2(s.vy, s.vx);
        if (s.target) {
          const ta = Math.atan2(s.target.y - s.y, s.target.x - s.x);
          a += clamp(angleDiff(a, ta), -7 * dt, 7 * dt);
        } else if (s.age > 0.12) {
          a += clamp(angleDiff(a, -Math.PI * 0.5), -3 * dt, 3 * dt);
        }
        s.vx = Math.cos(a) * sp;
        s.vy = Math.sin(a) * sp;
        if (dt > 0 && (w.frameNo & 1) === 0) {
          w.r.partLow.emitRaw(s.x, s.y, -s.vx * 0.05, -s.vy * 0.05, 0.5, 2, 0, 3.2, 1, 0, 0,
            0.02, 0.02, 0.02, 0.7, 0.02, 0.02, 0.02, PK.Ink);
          w.r.partHigh.emitRaw(s.x, s.y, 0, 0, 0.12, 0, 0, 5, 2, 0, 0,
            2.0, 0.5, 0.15, 1, 2.0, 0.5, 0.15, PK.Dot);
        }
      }
      const px0 = s.x, py0 = s.y;
      s.x += s.vx * dt;
      s.y += s.vy * dt;
      if (s.kind === 1) {
        const k = dt / (.035 + dt);
        s.midX += (s.x - s.midX) * k;
        s.midY += (s.y - s.midY) * k;
        s.tailX += (s.midX - s.tailX) * k;
        s.tailY += (s.midY - s.tailY) * k;
      }
      if (s.y < -40 || s.y > PLAY_H + 40 || s.x < -40 || s.x > PLAY_W + 40 || s.age > 3) s.dead = true;
      if (!s.dead) {
        const hit = w.shotHit(s.x, s.y, s.kind === 0 ? 7 : 8, px0, py0);
        if (hit) {
          s.x = w.hitX; s.y = w.hitY;
          if (!hit.invulnerable) {
            // 在实际命中处记账。墨矢转向、擦过前排、贴脸撞弹都不能重复领首击。
            const { hits, split } = s.volley, hull = salvoTarget(hit);
            let entry = hits.get(hull);
            if (!entry) hits.set(hull, entry = { count: 0, wing: 0 });
            entry.count++;
            if (s.kind === 1) {
              if (entry.count > 1) s.dmg = entry.count === 2 ? .63 : .09;
              else if ((s.x-this.x)**2 + (s.y-this.y)**2 > 56**2) {
                // 同轮同目标只有首矢绽开两片金翎。沿实际来向分飞，后续仍走普通受击。
                const a = Math.atan2(s.vy, s.vx), drift = w.brush.reducedMotion ? 0 : 118;
                for (let side = -1; side <= 1; side += 2) {
                  const u = a + side * 1.05, dx = Math.cos(u), dy = Math.sin(u);
                  w.r.partHigh.emitRaw(s.x + dx*10, s.y + dy*10, dx*drift, dy*drift, .17, 3, 0,
                    14, 5, u - Math.PI/2, 0, 1.8, 1.05, .24, .93, .72, .3, .04, PK.Petal);
                }
              }
            } else if (!s.center) {
              // 每个目标收一对侧羽。双路把第二对的威力集中在第三羽，远射不会因外羽飞散亏伤。
              if (entry.wing++ >= 2) s.dmg *= .012;
              else if (!split && entry.count > 1) s.dmg *= .86;
            }
            if (split && entry.count === 3) {
              s.dmg += 1.06;
              w.fx.hit(s.x, s.y, [2.3, 1.3, .26], 6);
              w.r.partHigh.emitRaw(s.x, s.y, 0, 0, .14, 0, 0, 6, 25, 0, 0,
                2, .9, .12, .85, 1, .18, .03, PK.Ring);
              w.progression.trigger('R1', .36);
            }
          }
          if (s.kind === 0 && !hit.invulnerable) w.progression.onFeatherHit(hit);
          w.damage(hit, s.dmg, s.x, s.y, false, s.kind === 0 ? 'red' : 'neutral', s.kind === 0 ? 'red' : 'missile');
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
      const hw = beamRadius(lv) * this.laserOn;
      const dps = (24 + 4 * (lv - 1) / (lv + 2)) * (this.focus ? 1 : .82);
      this.beamEndY = BEAM_TOP;
      const endX = g.x + Math.tan(this.beamTilt) * (g.y - BEAM_TOP);
      const hits: { e: Enemy; x: number; y: number }[] = [];
      for (let i = 0; i < w.enemies.length; i++) {
        const e = w.enemies[i];
        if (w.targetable(e, true) && w.hitSegment(e, g.x, g.y, endX, BEAM_TOP, hw)) hits.push({ e, x: w.hitX, y: w.hitY });
      }
      hits.sort((a, b) => b.y - a.y);
      // 基础光束换靶重蓄。偏转光束可带着已有蓄力横扫，扫空期间只保留、不增蓄。
      const first = hits[0];
      const relay = w.progression.has('B1');
      if (this.focus && first && !first.e.invulnerable) {
        if (first.e !== this.beamTarget) {
          if (!relay) this.focusCharge = 0;
          else if (this.focusCharge > 0 && w.progression.trigger('B1', BEAM_RELAY)) {
            w.r.partHigh.emitRaw(first.x, first.y, 0, 0, .33, 0, 0, 12, 54, 0, 0,
              2.1, 1.5, .42, 1, .2, 1.6, 1.28, PK.Ring);
            w.audio.sfx('ricochet', { vol: .34 });
          }
        }
        this.beamTarget = first.e;
        this.beamGrace = relay ? BEAM_RELAY : .18;
        if (this.focusCharge < 1) {
          this.focusCharge = Math.min(1, this.focusCharge + dt / BEAM_LOCK);
          if (this.focusCharge === 1) {
            w.fx.hit(first.x, first.y, [.6, 1.8, 1.5], 8);
            w.fx.shockwave(first.x, first.y, 48, 2, .18);
            w.audio.sfx('ricochet', { vol: .35 });
          }
        }
      } else if (!this.focus || (this.beamGrace -= dt) <= 0) {
        this.beamTarget = undefined;
        this.focusCharge = 0;
      }
      for (let i = 0; i < hits.length; i++) {
        const h = hits[i];
        // 穿过同一条龙的鳞片不消耗一次贯穿。龙身会在同帧取最重的一击。
        const depth = h.e.data.paperOwner && h.e.data.paperOwner === first.e.data.paperOwner ? 0 : i;
        const scale = depth === 0 && this.focusCharge === 1 ? 1.2 : Math.pow(.66, depth);
        w.damage(h.e, dps * dt * this.laserOn * scale, h.x, h.y, false, 'blue');
        if (h.e.invulnerable) {
          this.beamEndY = h.y;
          break;
        }
      }
    }
    // 雷弧
    if (this.weapon === 'purple' && this.firing) {
      const n = Math.max(1, this.thunderTargets.length);
      // 松开集中时均分清杂，集中时把单体输出留给首雷，其余电弧瓜分余电。
      const dps = 20 + 5 * (lv - 1) / (lv + 2);
      for (let i = 0; i < this.thunderTargets.length; i++) {
        const e = this.thunderTargets[i];
        if (i === 0) w.progression.onThunderHit(e);
        const share = n === 1 ? 1 : !this.focus ? 1.5 / n : i === 0 ? 1 : .3 / (n - 1);
        // 标记会把首雷从残血杂兵引走，接手那一刻补一记落雷，免得只换了目标。
        const strike = i === 0 && w.companions.isMarked(e) && w.progression.trigger('T1', 3);
        if (strike) {
          // 目标可能当帧被击破。留住落点，独立于下一帧会换靶的主弧。
          this.lightningStrike = { bolt: makeBolt(e.x + 22, e.y - 210, e.x, e.y, 13, 3), at: w.real };
          w.fx.hit(e.x, e.y, [1.4, .87, 2.2], 9);
          w.fx.shockwave(e.x, e.y, 64, 2, .2);
          w.audio.sfx('thunder', { vol: .35 });
        }
        const impact = strike ? (salvoTarget(e).def.boss ? 23 : 40) : 0;
        w.damage(e, dps * share * dt + impact, e.x, e.y + e.radius * 0.65, false, 'purple');
      }
      if (!this.thunderTargets.length) {
        const g = this.gun('gun');
        const struck = new Set<Enemy>();
        for (const [dx, dy] of THUNDER_FAN) {
          const ex = g.x + dx, ey = g.y + dy;
          for (let i = 0; i < w.enemies.length; i++) {
            const e = w.enemies[i];
            if (!struck.has(e) && w.targetable(e, true) && w.hitSegment(e, g.x, g.y, ex, ey, 18)) {
              struck.add(e);
              if (!e.invulnerable) w.progression.onThunderHit(e);
              w.damage(e, dps * 0.6 * dt, w.hitX, w.hitY, false, 'purple');
            }
          }
        }
      }
    }
  }

  // ------------------------------------------------------------ 炸弹「泼墨」

  bomb(deathbomb = false): void {
    const w = this.w;
    if (this.bombs <= 0 || this.bombT > 0 || !this.alive || w.brush.active || (!deathbomb && w.bombBlocked)) return;
    this.bombs--;
    w.journal.cast(deathbomb);
    // 清弹前计算这次救险的成长，出手即锁定形态。切色只影响下一次。
    w.progression.onBomb();
    this.invuln = Math.max(this.invuln, deathbomb ? 3.8 : 3.4);
    w.mantra.start();
    w.fx.impulse(0, -14);
    w.clearBullets(true);
  }

  // ------------------------------------------------------------ 死亡与重生

  /** 敌弹、激光、撞机共用一次判定。最后一架也能泼墨自救。 */
  onFatalHit(trace?: ImpactHistory): void {
    if (!this.alive || this.invuln > 0 || this.bombT > 0 || this.deathbombT > 0) return;
    if (this.w.paperDecoy.intercept()) {
      trace?.reset();
      return;
    }
    this.pendingImpact = trace;
    if (this.bombs <= 0) return this.die();
    const w = this.w;
    w.brush.interrupt();
    w.moves.resetInput();
    if (w.input.pressed('bomb') || w.input.buffered?.('bomb', 100)) return this.rescue();
    this.deathbombT = this.deathbombWindow;
    w.audio.sfx('move:deathbomb');
    w.audio.setSlowmo(.85);
  }

  private rescue(): void {
    this.endDeathbomb();
    this.bomb(true);
    this.triggerFlare();
    this.w.ui.popup(this.x, this.y - 68, '决死泼墨！', 'seal');
  }

  private endDeathbomb(): void {
    this.pendingImpact?.reset();
    this.pendingImpact = undefined;
    this.deathbombT = 0;
    this.w.audio.setSlowmo(0);
    // X / B 同时映射返回，射击也映射确认。清掉本帧菜单边沿和战斗缓冲。
    for (const key of ['bomb', 'brush', 'back', 'confirm'] as const) {
      this.w.input.consume?.(key);
    }
  }

  die(): void {
    const w = this.w;
    if (!this.alive || this.invuln > 0 || this.bombT > 0) return;
    this.alive = false;
    w.lastImpact = this.pendingImpact?.finish();
    // 决死期间拾取冻结，库存就是中弹时的余量。最后一架、竞渡和回援不承诺复飞补给。
    if (w.lastImpact && this.bombs > 0 && this.lives > 0 && !w.race && !w.returnTrip) {
      w.lastImpact.missedRescue = { bombs: this.bombs, minimum: RESPAWN_BOMBS, seconds: this.deathbombWindow };
    }
    this.endDeathbomb();
    this.resetAim();
    this.lives--;
    w.journal.lostLife();
    w.breakChain();
    this.respawnT = 1.4;
    w.noMiss = false;
    // 通用大爆炸自带与 player_die 相同的采样，阵亡只播一次。
    w.r.fireballs.spawn(w.r.partHigh.time, this.x, this.y, 110, 1.9, w.fx.rng.next());
    w.r.debris.spawn(w.r.partHigh.time, this.x, this.y, 1.8, 24, w.fx.rng.next(), 'fire');
    w.fx.burst(this.x, this.y, 78, 1580, [2.2, 1.2, .32]);
    w.fx.shockwave(this.x, this.y, 240, 16, .62);
    w.fx.shake(.32);
    w.fx.flash(0.6, [1, 0.3, 0.2]);
    w.fx.aberration(1);
    w.audio.sfx('player_die');
    w.brush.cancel();
    // 演武取中弹前的火力。正式续战仍会掉级、散落补给。
    if (this.lives < 0) w.onGameOver();
    this.dropPower();
    this.missile = Math.max(0, this.missile - 1);
    w.clearBullets(false);
  }

  private dropPower(): void {
    const w = this.w;
    // 三幕分别保住已取得的二、三、四级，终战沿用第三幕。竞渡仍按独立起装规则扣级。
    const floor = w.race ? 1 : Math.min(4, w.stageIndex + 1);
    // 只掉实际扣去的火力，低于保底也不能靠阵亡和拾回升级。
    const lost = clamp(this.power - floor, 0, 2);
    if (lost > 0) w.drop('p', this.x, this.y);
    if (lost === 2 && this.power > 3) w.drop('weapon', this.x, this.y);
    this.power -= lost;
  }

  respawn(): void {
    this.sortie++;
    this.alive = true;
    this.x = PLAY_W / 2;
    this.y = PLAY_H + 60;
    this.entering = 0.9;
    this.invuln = 3.2;
    this.bombs = Math.max(this.bombs, RESPAWN_BOMBS);
    this.bank = 0;
    this.deathbombT = 0;
    this.respawnT = 0;
    this.trailInit = false;
  }

  // ------------------------------------------------------------ 绘制

  private drawWings(r: Renderer, time: number, pulse: number, alpha: number) {
    const yaw = this.yaw, sn = Math.sin(yaw), cs = Math.cos(yaw);
    const quill = r.atlas.get('player_quill'), shoulder = r.atlas.get('player_shoulder');
    const color = WEAPON_CYCLE.indexOf(this.weapon);
    const count = 2 + Math.ceil(this.power / 2);
    const charge = this.focusCharge, fold = this.focusVis;
    const reduced = this.w.brush.reducedMotion;
    const breath = reduced ? 0 : Math.sin(time * 3.8) * fold;
    const spread = this.armorFlare * .15 + pulse * (this.weapon === 'red' ? .06 : this.weapon === 'purple' ? .12 : 0);
    for (let side = -1; side <= 1; side += 2) {
      // 转弯时内侧收翅，外侧承风。每根飞羽前后错开，避免低速时叠成同一条线。
      const roll = side * this.bank;
      const span = 1 - .19 * Math.max(0, roll) - .09 * roll;
      const tilt = .13 * roll + charge * .14 - spread;
      for (let i = count - 1; i >= 0; i--) {
        const t = i / (count - 1);
        // 外翎先扣，内翎随后合拢。用同一段收翼进度往返，快速点按也不会跳帧。
        const close = fold + (1 - 2 * t) * fold * (1 - fold);
        const flutter = reduced ? 0 : .044 * Math.sin(time * 6 - i * .65) * (1 - fold * .5);
        const sweep = close * (.65 - .55 * t) + breath * .051 * (1 - t);
        const angle = yaw + side * (tilt * (1 - .84 * t) + t * .91 + sweep + flutter);
        const sx = side * span * (.91 + .026 * this.power - .16 * t * t - .08 * close);
        const sy = 1 - .12 * close + (reduced ? 0 : .04 * Math.sin(time * 4 - i));
        const x = (16 - 2 * t) * side, y = -16 + 21 * t;
        const px = this.x + x * cs - y * sn, py = this.y + x * sn + y * cs;
        if (i === 0 && fold > .02 && !reduced) {
          // 与 quill 的羽尖 (43,19) 同轴，起笔缩入两像素，转向时不脱节。
          const dx = 41 * sx, dy = 18 * sy, c = Math.cos(angle), s = Math.sin(angle);
          drawWingSlipstream(r, this.weapon, px + dx * c - dy * s, py + dx * s + dy * c,
            side, this.bank, time, fold, alpha);
        }
        r.shadows.push(quill, px, py, angle, sx, sy, color, 0, 0, 1, 1, 1, .6 * alpha);
        r.player.push(quill, px, py, angle, sx, sy, color, this.armorFlare * .16, 0, 1, 1, 1, alpha);
      }
      const x = this.x + 14 * side * cs + 15 * sn, y = this.y + 14 * side * sn - 15 * cs;
      r.player.push(shoulder, x, y, yaw + side * (tilt * .72 + .43 * fold + breath * .025), side * span, 1, color, .1 * pulse, 0, 1, 1, 1, alpha);
    }
  }

  draw(r: Renderer, time: number): void {
    const w = this.w;
    const shots = this.shots;
    const missileInfo = shots.length ? r.atlas.get('player_missile') : null;
    const feather = shots.length ? r.atlas.get('player_plume') : null;
    for (let i = 0; i < shots.length; i++) {
      const s = shots[i];
      const rot = Math.atan2(s.vy, s.vx) + Math.PI * 0.5;
      if (s.kind === 0) {
        const heavy = s.center && !s.volley.split;
        const size = (heavy ? 23 : s.volley.split ? 15 : 18) + this.power * .52;
        const trail = Math.min(s.age, (s.center ? 70 : 45) / 1500);
        const x = s.x - s.vx * trail, y = s.y - s.vy * trail;
        // 移动端保住中央羽尖，对开双翼仍露出敌弹。金色羽脊与普通敌弹的白芯区分。
        r.ribbonMid.line(x, y, s.x, s.y, s.center ? 5.6 : 3.2, RS.Trail, 1.7, s.center ? .76 : .25, .05, .8);
        const scale = size / 32;
        // 尖端沿弹道，迎风时羽面微翻。左右镜像仍指向同一发射轴。
        const face = w.brush.reducedMotion ? 1 : .89 + .15*Math.sin(s.age*23+rot*4);
        const side = s.vx<0 ? -1 : 1;
        r.player.push(feather!,s.x,s.y,rot,side*scale*face,scale,0,0,s.center ? 1.4 : .85,1.31,1.16,1,.96);
        // 奇数级扩扇面，偶数级给中羽添翎。双路只向外侧展开。
        if (s.center && this.power >= 2 && this.y-s.y > 38) {
          const side = s.volley.split ? Math.sign(s.vx) : 0, tiers = Math.floor(this.power / 2);
          for (let d=-1; d<=1; d+=2) if (!side || side===d) {
            const wing = scale*(.48+.072*tiers);
            r.player.push(feather!,s.x+d*(5+tiers),s.y+7,rot+d*(.38+.07*tiers),
              wing*d,wing,0,0,1.2,1.3,1,.92,.96);
            if (tiers >= 3) r.player.push(feather!,s.x+d*6,s.y+18,rot+d*.42,
              scale*.49*d,scale*.49,0,0,1,1.3,1.05,.88,.9);
          }
        }
        if ((i & 1) === 0) r.addShotLight(s.x, s.y);
      } else {
        if (s.target) {
          arrowPath[0] = s.tailX; arrowPath[1] = s.tailY;
          arrowPath[2] = s.midX; arrowPath[3] = s.midY;
          arrowPath[4] = s.x; arrowPath[5] = s.y;
          r.ribbonMid.strip(arrowPath, arrowWidth, RS.Trail, .24, 1.24, .96, .76);
          const dx = Math.sin(rot), dy = -Math.cos(rot);
          r.ribbonMid.line(s.x+dx*6, s.y+dy*6, s.x+dx*19, s.y+dy*19, 5, RS.Trail, 1.95, 1.23, .23, .94);
        }
        r.air.push(missileInfo!, s.x, s.y, rot, 1.32, 1, 0, 0, 1.5, 1, 1, 1, 1);
        r.addShotLight(s.x, s.y);
      }
    }
    if (!this.alive) return;

    const yaw = this.yaw, sn = Math.sin(yaw), cs = Math.cos(yaw);
    const c = WEAPON_COL[this.weapon];
    // 双发尾流随转向弯曲，喷口留一截随节拍伸缩的高温焰芯。
    if (this.trailInit) {
      const last = (TRAIL_N - 1) * 2;
      for (let side = -1; side <= 1; side += 2) {
        const t = side < 0 ? this.trailL : this.trailR;
        const len = 28 - this.focusVis * 9 + 3 * Math.sin(time * 31 + side);
        r.ribbonMid.strip(t, TRAIL_W, RS.Trail, c[0], c[1], c[2], .94);
        r.ribbonMid.line(t[last] - sn * len, t[last + 1] + cs * len, t[last], t[last + 1], 3.5, RS.Trail, 1.75, 1.55, 1.15, .9);
      }
    }

    // 转向由平滑倾角连续控制。各姿态分别循环，不随横移速度定格。
    let frame = clamp(Math.round((this.bank + 1) * 2), 0, 4);
    let visRot = yaw;
    if (this.sprite.frames.length === 16) {
      const beat = Math.floor(time * 10);
      const row = Math.abs(this.bank) > .48 ? (this.bank < 0 ? 4 : 12) : (beat & 4) * 2;
      frame = row + (beat & 3);
      visRot -= NOSE_ANGLE[frame];
    }
    const pulse = !this.firing ? 0 : this.weapon === 'red' ? clamp(this.fireCd * 10, 0, 1) ** 2
      : this.weapon === 'blue' ? this.laserOn : .62 + .38 * Math.cos(time * 42);
    const sx = 1 - Math.abs(this.bank) * .036, sy = 1 - pulse * .038;
    if (pulse > .02) {
      const tip = 62 * sy;
      const x = this.x + sn * tip, y = this.y - cs * tip;
      // 机尖火光接入原发射轴，不改弹道或伤害判定。
      const axis = this.x + (this.weapon === 'blue' ? Math.tan(this.beamTilt) * 34 : 0);
      r.ribbonMid.line(axis, this.y - 76, x, y, 8, RS.Trail, c[0], c[1], c[2], pulse);
      for (let side = -1; side <= 1; side += 2) {
        r.ribbonMid.line(x + side * 13, y + side * 13 * sn, x, y, 3.2, RS.Trail, 1.8, 1.65, 1.25, pulse);
      }
    }
    // 青龙可能比通用无敌时间更长，金环与实际挡伤窗口同步。
    const protectedTime = Math.max(this.invuln, this.bombT);
    const alpha = protectedTime > 0 ? .87 + .13 * Math.cos(time * 24) : 1;
    const hull = this.hull ??= flightHull(this.sprite);
    r.shadows.push(r.atlas.get('player_shadow'), this.x, this.y, yaw, sx, sy, 0, 0, 0, 1, 1, 1, alpha);
    r.player.push(hull, this.x, this.y, visRot, sx, sy, frame, this.armorFlare * .14, 1, 1, 1, 1, alpha);
    this.drawWings(r, time, pulse, alpha);
    r.player.push(r.atlas.get('player_keel'), this.x, this.y, yaw, sx, 1, WEAPON_CYCLE.indexOf(this.weapon), 0, 0, 1, 1, 1, alpha);
    if (this.weapon === 'blue') {
      // 引光片随实际蓄力向前合拢，换靶续光时与光束芯线一起变暗。
      const k = this.focusCharge, full = k === 1;
      const glow = full ? .65 + Math.min(1, this.beamGrace / BEAM_RELAY) * .64 : .32 * k;
      for (let side = -1; side <= 1; side += 2) {
        const x = side * (16 - k * 3), y = -17 - k * 6;
        r.player.push(r.atlas.get('player_guide'), this.x + x * cs - y * sn, this.y + x * sn + y * cs,
          yaw + side * (.32 - k * .65), side, .72 + k * .34, 0, full ? .23 : 0, glow, 1, 1, 1, alpha);
      }
    }

    // 无敌柔光护罩环
    if (protectedTime > 0) {
      const fade = Math.min(1, protectedTime * 2.5);
      const rad = 34 + Math.sin(time * 14) * 2.5;
      for (let i = 0; i <= 24; i++) {
        const a = (i / 24) * 6.2831853 + time * 1.5;
        ringScratch[i * 2] = this.x + Math.cos(a) * rad;
        ringScratch[i * 2 + 1] = this.y + Math.sin(a) * rad;
      }
      r.ribbonTop.strip(ringScratch.subarray(0, 50), 2.4, RS.InkHalo, 1.5, 1.35, 0.75, fade * (0.4 + 0.25 * Math.sin(time * 18)));
    }

    // 受击点始终对准碰撞中心，绘制顺序在敌弹和激光之后。
    if (this.focusVis > 0.02) {
      const fv = this.focusVis;
      const point = r.atlas.get('player_focus'), scale = this.hitR / point.radius;
      r.top.push(point, this.x, this.y, 0, scale, scale, 0, 0, 0, 2, 2, 2, this.focus ? 1 : fv);
      drawGrazeEdges(r, this.x, this.y, this.grazeR, yaw, fv * (protectedTime > 0 ? .4 : 1));
    }

    // 青光束
    if (this.laserOn > 0) {
      const g = this.gun('gun');
      const hw = beamRadius(this.power) * this.laserOn;
      const tanTilt = Math.tan(this.beamTilt), ey = this.beamEndY;
      const size = 9 + this.power * .5;
      const flow = w.brush.reducedMotion ? 0 : w.time;
      const crests = Math.floor(this.power / 2);
      for (let i = 0; i < 9; i++) {
        const yy = g.y - ((flow * 460 + i * 97) % Math.max(1, g.y + 50));
        if (yy - size < ey) continue;
        const xx = g.x + tanTilt * (g.y - yy);
        r.impact.feather(xx + Math.sin(i * 2.7 + flow * 4) * hw * .18, yy, Math.sin(i + flow) * .12, size, 'blue', this.laserOn * .7);
      }
      const ex = g.x + tanTilt * (g.y - ey);
      // 墨色托底，近机处留出青弹轮廓。聚焦到位才亮起光芯。
      r.ribbonMid.line(g.x, g.y, ex, ey, hw*1.16, RS.Current, flow, this.focusCharge, this.focusVis, this.laserOn);
      r.ribbonMid.line(g.x, g.y, ex, ey, hw * (.52 - .19 * this.focusCharge), RS.Bolt, .04, .43, .37, .63);
      // 水纹均布在枪口与实际截断点之间，避开负责表示蓄满的光芯。
      const span = g.y - ey - 56;
      const count = Math.min(crests, Math.floor(span / 64));
      for (let i = 0; i < count; i++) {
        const u = (flow * .48 + (i + .5) / count) % 1;
        const yy = g.y - 36 - span * u, xx = g.x + tanTilt * (g.y - yy);
        const a = this.laserOn * Math.min(.86, u*12, (1-u)*12);
        for (let d = -1; d <= 1; d += 2) {
          r.ribbonMid.line(xx - tanTilt*21 + d*hw*1.12, yy+21, xx+d*hw*.32, yy,
            4, RS.Trail, .32, 1.6, 1.25, a);
        }
      }
      if (this.focusCharge === 1) {
        // 续光的金芯在换靶空档逐渐变细，提醒玩家趁亮接住下一架。
        if (w.progression.has('B1')) {
          const width = 3 + 4 * this.beamGrace / BEAM_RELAY;
          r.ribbonMid.line(g.x, g.y, ex, ey, width, RS.Beam, 1.85, .98, .12, .78);
        } else r.ribbonMid.line(g.x, g.y, ex, ey, 3.8, RS.Beam, .5, 1, .8, .86);
      }
      if (r.lastFrameTime !== w.time) {
        r.partHigh.emitRaw(g.x, g.y, 0, 0, .06, 0, 0, hw, hw * .55, 0, 0,
          .1, 1.2, .85, .4, .1, 1.2, .85, PK.Dot);
      }
    }
    // 雷弧
    if (this.weapon === 'purple' && this.firing) this.drawThunder(r, time);
    else this.bolts.length = 0;
  }

  private drawThunder(r: Renderer, time: number): void {
    const lv = this.power;
    const g = this.gun('gun');
    const locked = this.thunderTargets[0];
    if (this.lightningStrike) {
      const { bolt, at } = this.lightningStrike;
      const flash = 1 - (time - at) / .3;
      if (flash > 0) {
        const { pts, w } = bolt.trunk;
        r.ribbonMid.strip(pts, 18, RS.Glow, .7, .2, 1.4, .58 * flash);
        r.thunder.path(pts, w, flash, at);
        for (const br of bolt.branches) r.thunder.path(br.pts, br.w, flash, at, true);
        r.ribbonMid.strip(pts, 8, RS.Trail, 2.4, 1.65, .45, flash);
      } else this.lightningStrike = undefined;
    }
    if (!this.bolts.length || (locked && this.bolts[0][0].to !== locked) || time - this.boltT >= 0.05 || this.boltT > time) {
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
          const weight = this.focus ? (i === 0 ? 1.24 : .4) : (i === 0 ? 1 : .75);
          set.push({ ...makeBolt(fx, fy, e.x, ty, hw * weight, 1 + (lv >> 2)), from, to: e });
          px = e.x; py = ty;
        }
        r.lights.pulse(g.x, g.y - 30, 150, 0.6, 0.35, 1.1, 0.1);
      } else {
        for (const [dx, dy] of THUNDER_FAN) {
          set.push({ ...makeBolt(g.x, g.y, g.x + dx, g.y + dy, hw * .7, 1), from: null, to: null });
        }
      }
      this.bolts.unshift(set);
      if (this.bolts.length > 2) this.bolts.length = 2;
    }
    for (let gi = this.bolts.length - 1; gi >= 0; gi--) {
      const grp = this.bolts[gi];
      for (let bi = 0; bi < grp.length; bi++) {
        const b = grp[bi];
        const { trunk, branches, from, to } = b;
        if (gi > 0) {
          r.ribbonMid.strip(trunk.pts, glow(trunk.w, 2.3), RS.Glow, 0.25, 0.035, 0.6, 0.11);
          continue;
        }
        const src = trunk.pts, last = src.length - 2;
        const sx = (from ? from.x : g.x) - src[0], sy = (from ? from.y + from.radius * .65 : g.y) - src[1];
        const ex = to ? to.x - src[last] : sx, ey = to ? to.y + to.radius * .65 - src[last + 1] : sy;
        const phase = this.boltT * 12 + bi * 2.7;
        const pts = projectArc(src, sx, sy, ex, ey);
        r.ribbonMid.strip(pts, glow(trunk.w, 3.8), RS.Glow, 0.33, 0.06, 0.78, 0.28);
        r.thunder.path(pts, trunk.w, 1, phase);
        // 首雷的折角长出短枝。沿已有主干取点，不改变随机分叉、锁敌和落点。
        if (bi === 0 && to && lv >= 2 && !this.w.brush.reducedMotion) {
          const forks = Math.floor(lv / 2);
          for (let j = 1; j <= forks; j++) {
            const k = 2 * Math.round((last / 2) * j / (forks + 1));
            const x = pts[k], y = pts[k+1], dx = pts[k+2]-pts[k-2], dy = pts[k+3]-pts[k-1];
            const len = Math.hypot(dx, dy);
            if (len < 30) continue;
            const side = j % 2 ? 1 : -1;
            const u = dx/len, v = dy/len;
            const mx = x + u*9 - side*v*18, my = y + v*9 + side*u*18;
            r.ribbonMid.line(mx, my, x, y, 5.5, RS.Trail, 1.4, .55, 2, .88);
            r.ribbonMid.line(mx+u*19, my+v*19, mx, my, 4, RS.Trail, .95, .32, 1.8, .85);
          }
        }
        for (let i = 4; i < pts.length - 4; i += 10) {
          r.lights.add(pts[i], pts[i + 1], 130, 0.32, 0.14, 0.68);
        }
        for (let j = 0; j < branches.length; j++) {
          const br = branches[j];
          const fork = projectArc(br.pts, sx, sy, ex, ey, br.attachFrac ?? .5);
          r.ribbonMid.strip(fork, glow(br.w, 3), RS.Glow, .35, .06, .8, .17);
          r.thunder.path(fork, br.w, .8, phase + j * 1.6, true);
        }
      }
    }
  }
}

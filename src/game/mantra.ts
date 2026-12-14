// 泼墨：起手 15 点、五字各 20 点、神兽／雷轮各 40 点、接触每拍 16 点、收尾 40 点。
// 形态决定路线和攻击次数。同一波命中龙身多节时，共用的血条只扣一次。
import {
  drawBaguaFrame, drawGlyphTrail, drawSealStrike, drawStrokeLock, drawThunder, drawWhirlpool, guaPos, type FormPose,
} from './mantra-forms';
import { BIRD_TARGETS, WING_SPAN, birdPoint, tailPoint, wingTip, type BirdPose } from './mantra-bird';
import { Ease, clamp, pointInPoly, smoothstep } from '../core/math';
import { Route } from './mantra-route';
import { PK, type ParticleSpec } from '../gl/particles';
import { RS } from '../gl/ribbons';
import { STROKE, type SpellLayer } from '../gl/spell';
import { PLAY_H, PLAY_W, type WeaponColor } from '../types';
import type { World } from './world';
import type { Enemy } from './enemy';

const LAND = [0.26, 0.44, 0.6, 0.74, 0.95]; // 字落定时刻
const LINK_WINDOW = .9; // 战斗实秒，含顿帧，暂停时保留
// 接招的首字抢在墨浪前落下，第五字后多留一拍读完整题字。化形、收招与无敌时长不变。
const LINK_LAND = [.14, .31, .46, .6, .86];
const DROP = 0.11; // 字砸下用时
const SHAKE = [3, 4, 5, 6, 12]; // 落定震屏（像素）
// 给第五字留一拍完整题字，然后四字依次收进神兽，敕字最后融入。
const FLY0 = [1.01, 1.03, 1.05, 1.07, 1.08];
const FLY = [0.28, 0.28, 0.28, 0.28, 0.27];
const CHARGE = 1.35,
  RELEASE = 1.45,
  WAVE0 = 0.15,
  TOTAL = 3.25;
const DRAGON_R = 260,
  DRAGON_LEN = 1700; // 青龙盘绕半径与身长
const BURST = 1.28; // 红、青：神兽从字里炸出的时刻
const STRIKE = 1.6; // 紫：首轮天雷
const FINISH = 2.65; // 全屏收尾爆炸，最后一档随路线延后，最晚 3.2
const FLY_V = 3600; // 朱雀飞行速度（像素/秒）
const DRAGON_V = 4200; // 青龙直行速度
const PILLAR_AT = 2.55; // 紫 3 级：第五轮雷柱
const STAGGER = 0.022; // 紫 2 级起每轮八个卦位依次亮的间隔
const V1_DUR = 2.6; // V1 墨浪的时间基准（秒）
const SPIRAL_RATE = [120, 200, 300, 420, 560, 760]; // 每秒螺旋粒子数，随落字升档
const AURA = [50, 70, 90, 110, 130, 170];
const GLYPH = 150,
  GLYPH_LAST = 230;
const SPINE_N = 28;
// 收掉神兽贴图最外沿。高倍放大和斜向转身时，不能把首尾相接的采样缝画成细线。
const FEATHER_EDGE: [number, number] = [.024, .976];
/** 神兽的一段命中：飞过这一段时，轮廓首次碰到的目标各吃一次 40 点。 */
interface Attack {
  start: number;
  end: number;
  hitKey: Set<Enemy>;
  hit: Set<Enemy>;
}
type ContactShape = { x: number; y: number; r: number }[];
interface Spine {
  pts: [number, number][];
  nx: number[];
  ny: number[];
  head: [number, number];
  ang: number;
}

// 翼展、两列竖书、四方拱印。字留在立绘下方，笔锋另行落到敌阵。
const LETTERS: Record<WeaponColor, [number, number][]> = {
  red: [[-224, 16], [-75, -15], [75, -15], [224, 16], [0, -190]],
  blue: [[184, -131], [201, 26], [-184, -131], [-201, 26], [0, -46]],
  purple: [[-112, -155], [112, -155], [185, 20], [-185, 20], [0, 3]],
};

interface Letter {
  at: number;
  origin: [number, number];
  /** undefined 还没落笔，null 表示落笔时场上没有目标。 */
  aim?: [number, number] | null;
  /** 横斩、纵贯实际命中的范围。接招单体命中时也留一记短锋。 */
  span?: [number, number];
  /** 只有圈封引雷实际跳到邻机时才画这条雷弧。 */
  arc?: [number, number];
}

function letters(w: World, timing: readonly number[]): Letter[] {
  const { weapon, x, y } = w.player;
  const cx = clamp(x, 314, PLAY_W - 314);
  // 中段起手时改在翼下落敕，避让机心。
  const below = weapon === 'red' && y > 460 && y < 840;
  const cy = below ? clamp(y + 130, 710, 890) : y >= 840 ? Math.max(720, y - 166) : clamp(y + 246, 766, PLAY_H - 144);
  const group: Letter[] = LETTERS[weapon].map(([dx, dy], i) => ({
    at: timing[i],
    origin: [cx + dx, cy + (below && i === 4 ? 180 : dy)],
  }));
  // 刚圈封时，红印还会留在场上。起手只整体挪一次，随后飞行也不会带着字抖动。
  if (w.brush.stamps.length) {
    for (const [dx, dy] of [[0, 0], [-130, 0], [130, 0], [0, -120], [0, 120]]) {
      const clear = group.every(({ origin }, i) => {
        const gx = origin[0] + dx, gy = origin[1] + dy, half = i === 4 ? 100 : 72;
        return gx >= half && gx <= PLAY_W - half && gy >= STROKE.cy + STROKE.half + half && gy <= PLAY_H - half
          && Math.hypot(gx - x, gy - y) >= half + 30
          && !w.brush.stamps.some(s => Math.max(Math.abs(gx - s.x), Math.abs(gy - s.y)) < half + 128 * s.scale);
      });
      if (!clear) continue;
      for (const { origin } of group) { origin[0] += dx; origin[1] += dy; }
      break;
    }
  }
  return group;
}

/** 连击只延伸到活着的普通敌机。机关、任务目标、首领和挂件都沿用原判定。 */
function canLink(e: Enemy): boolean {
  return e.hp > 0 && !e.def.boss && !e.phaseLock && !e.parent && !e.data.paperOwner && e.data.linkTo == null &&
    e.data.contentRole === 'normal' && !e.data.cue && !e.data.objective && !e.data.disabled;
}
type Col3 = [number, number, number];
interface Theme {
  ring: Col3;
  aura: Col3;
  auraS: Col3;
  flash: Col3;
  flashW: Col3;
  flashAmt: number;
  waveInk: [number, number, number, number];
  sp: ParticleColors;
  spW: ParticleColors;
  fl: ParticleColors;
  ink: (a: number) => [number, number, number, number];
}
type ParticleColors = { r: number; g: number; b: number; r1: number; g1: number; b1: number };
const THEMES: Record<WeaponColor, Theme> = {
  red: {
    ring: [2.4, 0.5, 0.08],
    aura: [1.08, 0.18, 0.02],
    auraS: [0.2, 0.02, 0.01],
    flash: [1, 0.93, 0.78],
    flashW: [0.9, 0.3, 0.15],
    flashAmt: 1.1,
    waveInk: [0.012, 0.01, 0.01, 0.6],
    sp: { r: 2.6, g: 1.25, b: 0.25, r1: 1.2, g1: 0.1, b1: 0.02 },
    spW: { r: 3, g: 2.2, b: 1.2, r1: 1.2, g1: 0.12, b1: 0.02 },
    fl: { r: 2.2, g: 0.6, b: 0.08, r1: 0.8, g1: 0.05, b1: 0.01 },
    ink: (a) => [0.03, 0.006, 0.004, a],
  },
  blue: {
    ring: [0.2, 1.3, 1.8],
    aura: [0.1, 0.55, 0.8],
    auraS: [0.01, 0.06, 0.09],
    flash: [0.8, 0.95, 1],
    flashW: [0.15, 0.55, 0.8],
    flashAmt: 0.9,
    waveInk: [0.004, 0.011, 0.014, 0.6],
    sp: { r: 0.6, g: 2.0, b: 2.6, r1: 0.1, g1: 0.5, b1: 0.9 },
    spW: { r: 2.2, g: 3, b: 3.2, r1: 0.2, g1: 0.7, b1: 1.1 },
    fl: { r: 0.3, g: 1.5, b: 2.1, r1: 0.05, g1: 0.4, b1: 0.8 },
    ink: (a) => [0.004, 0.014, 0.02, a],
  },
  purple: {
    ring: [1.5, 0.5, 2.8],
    aura: [0.7, 0.2, 1.3],
    auraS: [0.05, 0.015, 0.1],
    flash: [0.9, 0.82, 1],
    flashW: [0.5, 0.2, 0.8],
    flashAmt: 0.5,
    waveInk: [0.011, 0.006, 0.016, 0.6],
    sp: { r: 2.4, g: 1.6, b: 3, r1: 0.9, g1: 0.2, b1: 1.8 },
    spW: { r: 3.2, g: 2.8, b: 3.4, r1: 1.2, g1: 0.5, b1: 2 },
    fl: { r: 1.6, g: 0.5, b: 2.8, r1: 0.5, g1: 0.1, b1: 1.2 },
    ink: (a) => [0.012, 0.005, 0.02, a],
  },
};

const outQuart = (t: number) => 1 - (1 - t) ** 4;
const inBack = (t: number) => 2.70158 * t * t * t - 1.70158 * t * t;
const backOut = (t: number, c = 2.6) => 1 + (c + 1) * (t - 1) ** 3 + c * (t - 1) ** 2;
const rr = (a: number, b: number) => a + (b - a) * Math.random();

export interface Cast {
  color: WeaponColor;
  age: number;
  grade: number;
  power: number;
  landed: boolean[];
  level: number;
  shakeAmp: number;
  shakeAt: number;
  trail: number[][][];
  carry: { spiral: number; spark: number; flame: number; wv: number; tail: number };
  burning: Map<Enemy, number>;
  glyphs: Letter[];
  guided?: Enemy;
  arcHits?: Set<Enemy>;
  attacks: Attack[];
  route: Route | null;
  anchor: [number, number];
  /** 神兽开始淡出的时刻、全屏收尾时刻、朱 3 级火羽雨时刻。 */
  fade0: number;
  finishAt: number;
  rainAt: number;
  lastPos: [number, number] | null;
  rained: boolean;
  pillar: { x: number; y: number } | null;
  wall0: number;
  burstDone: number;
  contact: Set<Enemy>;
  contactBeat: number;
  lightningRound: number;
  strikeAt: number;
  finished: boolean;
  burst: boolean;
  struck: boolean;
  strikePts: [number, number][];
  inkDrops: boolean;
  released: boolean;
  releasedAt: number;
  waveStarted: boolean;
  charged: boolean;
}

export class Mantra {
  cast: Cast | null = null;
  degraded = false;
  private slowFrames = 0;
  private inkAim?: { color: WeaponColor; target: Enemy; until: number };
  private spineCache?: { T: number; cx: number; cy: number; spine: Spine };
  private readonly dragonStrip = new Float32Array(SPINE_N * 10);
  constructor(readonly w: World) {}

  observeFrameTime(ms: number): void {
    if (ms > 24) this.slowFrames++;
    else this.slowFrames = 0;
    if (this.slowFrames >= 10) this.degraded = true;
  }
  private owner(e: Enemy): Enemy {
    return e.data.paperOwner ?? e;
  }

  private get linkBlocked(): boolean {
    const w = this.w;
    return !w.player.alive || w.player.entering > 0 || w.bombBlocked || !!(w.bridge || w.challengeState || w.race || w.returnTrip) ||
      w.enemies.some(e => !e.dead && e.def.boss);
  }

  private activeAim() {
    const aim = this.inkAim, w = this.w;
    if (!aim || w.playTime >= aim.until || w.brush.active || this.linkBlocked ||
      !canLink(aim.target) || !w.targetable(aim.target)) return;
    return aim;
  }

  /** 换色仍可接招。HUD 和场上的笔锋共用目标与倒计时。 */
  get strokeLink(): { color: WeaponColor; remaining: number } | undefined {
    const w = this.w;
    if (!this.inkAim || !w.player.bombs || w.player.deathbombT > 0 || w.bombLocked) return;
    const aim = this.activeAim();
    if (aim) return { color: aim.color, remaining: clamp((aim.until - w.playTime) / LINK_WINDOW, 0, 1) };
  }

  /** 横斩接朱雀、纵贯接青龙、闭环接紫微。只取这一笔确实击中的活口，成墙也能接招。 */
  aimStroke(pts: readonly number[], slashed: ReadonlySet<Enemy>, loops: readonly number[][]): void {
    this.inkAim = undefined;
    const w = this.w;
    if (!w.player.bombs || this.linkBlocked) return;
    const dx = Math.abs(pts[0] - pts[pts.length - 2]), dy = Math.abs(pts[1] - pts[pts.length - 1]);
    let color: WeaponColor;
    if (loops.length) color = 'purple';
    else if (dx >= 120 && dx > dy * 1.8) color = 'red';
    else if (dy >= 120 && dy > dx * 1.8) color = 'blue';
    else return;
    const newSealUntil = loops.length ? w.t + w.progression.brushMods.sealDuration : 0;
    let target: Enemy | undefined;
    for (const e of w.enemies) {
      if (!canLink(e) || !w.targetable(e) || (target && target.hp >= e.hp)) continue;
      // 重圈可以续封，但没有新一击。只认本次重击和本次闭环，避免捡到上一笔的目标。
      if (loops.length) {
        if (e.data.sealImpactUntil !== newSealUntil || !loops.some(poly => pointInPoly(e.x, e.y, poly))) continue;
      } else if (!slashed.has(e)) continue;
      target = e;
    }
    if (target) this.inkAim = { color, target, until: w.playTime + LINK_WINDOW };
  }

  private damage(e: Enemy, points: number, hit: Set<Enemy>, x = e.x, y = e.y, opening = false): void {
    const owner = this.owner(e);
    if (hit.has(owner)) return;
    // 纸龙的一整次施放指向正在拽船的爪或同一道封条。其余首领仍按实际接触点结算。
    const target: Enemy | null = owner.data.paperCastTarget ? owner.data.paperCastTarget(this.cast, e) : e;
    if (!target || (target !== e && (target.hp <= 0 || !this.w.targetable(target)))) return;
    hit.add(owner);
    // 泼墨先救险再择机进攻。实体机关仍可被反制，持续覆盖同一条首领血条只吃神兽一部分威力。
    const core = !!owner.def.boss && target.def.sprite !== 'pd-register' && target.def.sprite !== 'pd-claw';
    this.w.damage(target, points * this.cast!.power * (core && !opening ? .34 : 1),
      target === e ? x : target.x, target === e ? y : target.y, true, 'ink', 'mantra');
  }

  private targets(): Enemy[] {
    const w = this.w,
      p = w.player;
    return w.enemies
      .filter((e) => w.targetable(e))
      .sort((a, b) => {
        const bossA = !!this.owner(a).def.boss;
        const bossB = !!this.owner(b).def.boss;
        const hp = (e: Enemy) => this.owner(e).hp;
        return (
          Number(bossB) - Number(bossA) ||
          hp(b) - hp(a) ||
          Math.hypot(a.x - p.x, a.y - p.y) - Math.hypot(b.x - p.x, b.y - p.y)
        );
      });
  }

  private get contactWindow(): number {
    return 0.45 + 0.15 * this.cast!.grade;
  }
  /** 神兽、八卦环的体量：每升一级放大约 10%。 */
  private get bodyScale(): number {
    return 1 + 0.1 * this.cast!.grade;
  }
  private segment(c: Cast, t0: number, t1: number): void {
    c.attacks.push({ start: RELEASE + t0, end: RELEASE + t1, hitKey: new Set(), hit: new Set() });
  }

  /** 释放时定下神兽的整条路线、各段命中区间和淡出时刻。 */
  private plan(c: Cast): void {
    if (c.color === 'red') this.planBird(c);
    else if (c.color === 'blue') this.planDragon(c);
    if (c.attacks[0]) c.wall0 = c.attacks[0].end;
  }
  private planBird(c: Cast): void {
    const g = c.grade,
      [bx, by0] = this.birdBase(),
      by = by0 + 55;
    c.anchor = [bx, by0];
    const V = FLY_V;
    let route: Route;
    if (g < 2) {
      const target = this.targets()[0];
      const h0 = target ? clamp(Math.atan2(target.x - bx, -Math.min(-120, target.y - by)), -0.5, 0.5) : 0;
      route = new Route(bx, by, h0).line((by + 450) / Math.cos(h0), V);
      this.segment(c, 0, route.total);
    } else {
      // 每一趟整段穿过屏幕、飞出边缘，在屏外短弧掉头换线再冲回来
      const side = bx < PLAY_W / 2 ? 1 : -1;
      route = new Route(bx, by, 0).line(by + 200, V).arc(70, side * Math.PI, V);
      const m1 = route.total;
      if (g === 2) {
        route.line(PLAY_H + 650 + 200, V);
        this.segment(c, 0, m1);
        this.segment(c, m1, route.total);
      } else {
        route.line(PLAY_H + 300 + 200, V);
        this.segment(c, 0, m1);
        this.segment(c, m1, route.total);
        // 从底部屏外弯回，冲到高处中央炸开
        const lane = bx + side * 140,
          r = clamp(Math.abs(PLAY_W / 2 - lane) / 2, 50, 150);
        route.arc(r, (PLAY_W / 2 > lane ? -1 : 1) * Math.PI, V);
        route.line(route.end.y - 350, V);
        c.rainAt = RELEASE + route.total;
      }
    }
    c.route = route;
    c.fade0 = RELEASE + route.total;
    if (g === 3) c.finishAt = clamp(c.rainAt + 0.3, FINISH, 3.2);
  }
  private planDragon(c: Cast): void {
    const g = c.grade,
      [cx, cy] = this.formCenter();
    c.anchor = [cx, cy];
    const V = DRAGON_V,
      yTop = -120,
      yBot = PLAY_H + 120;
    let route: Route;
    if (g === 0) {
      const target = this.targets()[0];
      const h0 = target ? clamp(Math.atan2(target.x - cx, -Math.min(-120, target.y - cy)), -0.45, 0.45) : 0;
      route = new Route(cx, cy, h0).line((cy + 350) / Math.cos(h0), V);
      this.segment(c, 0, route.total);
    } else {
      // 每一趟整段穿过屏幕、飞出边缘，屏外短弧掉头换纵线；3 级第三趟入屏后盘成漩涡
      const [A, B, C] = this.lanes(cx, g);
      const turn = (from: number, to: number, down: boolean) => (to > from ? 1 : -1) * (down ? -1 : 1) * Math.PI;
      route = new Route(cx, cy, 0).line(cy - yTop, V);
      route.arc(Math.abs(B - A) / 2, turn(A, B, false), V);
      const m1 = route.total;
      this.segment(c, 0, m1);
      route.line(yBot - yTop, V);
      if (g === 1) {
        route.line(500, V);
        this.segment(c, m1, route.total);
      } else {
        route.arc(Math.abs(C - B) / 2, turn(B, C, true), V);
        const m2 = route.total;
        this.segment(c, m1, m2);
        if (g === 2) {
          route.line(yBot - yTop + 500, V);
          this.segment(c, m2, route.total);
        } else {
          // 第三趟从底部入屏升到中央，在屏幕中心盘成漩涡
          route.line(yBot - 600, V);
          const m3 = route.total,
            spin = C > PLAY_W / 2 ? -1 : 1;
          for (const r of [190, 125, 70]) route.arc(r, spin * Math.PI, V * 0.6);
          this.segment(c, m2, m3);
          this.segment(c, m3, route.total);
        }
      }
    }
    c.route = route;
    if (g === 3) {
      c.fade0 = RELEASE + route.total + 0.1;
      c.finishAt = clamp(RELEASE + route.total + 0.1, FINISH, 3.2);
    } else c.fade0 = RELEASE + route.total;
  }
  /** 青 2、3 级三趟的纵线：与上一趟至少隔 150。3 级末趟落在 250 或 650，漩涡中心正好在屏幕中线。 */
  private lanes(A: number, g: number): [number, number, number] {
    if (g === 3) {
      const C = A < PLAY_W / 2 ? 650 : 250;
      let B = 450,
        best = -Infinity;
      for (let x = 100; x <= 800; x += 25) {
        if (Math.min(Math.abs(x - A), Math.abs(x - C)) < 150) continue;
        if (-Math.abs(x - 450) > best) {
          best = -Math.abs(x - 450);
          B = x;
        }
      }
      return [A, B, C];
    }
    const d = A < PLAY_W / 2 ? 1 : -1,
      B = A + d * 200;
    let C = B + d * 200;
    if (C < 100 || C > 800) C = A - d * 200;
    return [A, B, C];
  }

  private get th(): Theme {
    return THEMES[this.cast?.color ?? 'red'];
  }

  /** 本色的叶、花瓣（朱）、水珠与青色碎光（青）、电火花与紫色碎光（紫）。 */
  private waveFx(x: number, y: number): void {
    const col = this.cast!.color,
      R = Math.random;
    if (col === 'red') {
      if (R() < 0.02) {
        this.em({
          x,
          y,
          vx: (R() - 0.5) * 300,
          vy: -700 - R() * 500,
          drag: 1.6,
          life: 1.4,
          size: 9,
          r: 1,
          g: 0.8,
          b: 0.2,
          a: 1,
          kind: PK.Ink,
        });
        this.em({
          x,
          y,
          vx: (R() - 0.5) * 200,
          vy: -300 - R() * 400,
          drag: 1.2,
          grav: 60,
          life: 1.8,
          size: 10,
          r: 0.8,
          g: 0.06,
          b: 0.04,
          a: 1,
          kind: PK.Ink,
        });
      }
    } else if (col === 'blue') {
      if (R() < 0.028)
        this.em({
          x,
          y,
          vx: (R() - 0.5) * 260,
          vy: -500 - R() * 500,
          drag: 1.4,
          grav: 200,
          life: 1.3,
          size: 10,
          sizeEnd: 16,
          r: 0.5,
          g: 1.6,
          b: 2.2,
          a: 0.55,
          kind: PK.Ring,
        });
      if (R() < 0.03)
        this.em({
          x,
          y,
          vx: (R() - 0.5) * 300,
          vy: -650 - R() * 450,
          drag: 1.5,
          life: 1.4,
          size: 9,
          r: 0.25,
          g: 0.9,
          b: 1,
          a: 1,
          kind: PK.Ink,
        });
    } else {
      if (R() < 0.12)
        this.em({
          x,
          y,
          vx: (R() - 0.5) * 500,
          vy: -500 - R() * 600,
          drag: 2,
          life: 0.5,
          size: 4,
          r: 2.6,
          g: 1.6,
          b: 3.2,
          r1: 0.9,
          g1: 0.2,
          b1: 1.8,
          kind: PK.Spark,
        });
      if (R() < 0.03)
        this.em({
          x,
          y,
          vx: (R() - 0.5) * 300,
          vy: -650 - R() * 450,
          drag: 1.5,
          life: 1.4,
          size: 9,
          r: 0.65,
          g: 0.3,
          b: 1,
          a: 1,
          kind: PK.Ink,
        });
    }
  }

  /** 演出对世界时间的倍率：起手 0.15 秒缓到 30%，1.6–2.0 秒恢复。 */
  get timeScale(): number {
    const c = this.cast;
    if (!c) return 1;
    const T = c.age;
    if (T < 0.15) return 1 - 0.7 * Ease.outCubic(T / 0.15);
    if (T < 1.6) return 0.3;
    if (T < 2.0) return 0.3 + 0.7 * Ease.inOutSine((T - 1.6) / 0.4);
    return 1;
  }

  /** 粒子按真实时间设计，换算成世界时间下的参数，使慢放期间看上去仍按真实速度运动。 */
  private em(p: ParticleSpec): void {
    if (this.degraded && Math.random() < 0.5) return;
    // 折返留下的火星和水沫曾比脱身保护多活半秒。让尾迹随收招淡去，给重新读弹留出时间。
    const left = this.w.player.bombT;
    if (left <= 0) return;
    if (left < .35) p.a = (p.a ?? 1) * smoothstep(0, .35, left);
    const k = Math.max(0.1, this.timeScale);
    p.vx = (p.vx ?? 0) / k;
    p.vy = (p.vy ?? 0) / k;
    p.life = Math.min(p.life, left + .1) * k;
    p.drag = (p.drag ?? 0) / k;
    p.grav = (p.grav ?? 0) / (k * k);
    p.spin = (p.spin ?? 0) / k;
    this.w.fx.emit(p);
  }

  clear(): void {
    this.cast = null;
    this.inkAim = undefined;
    this.spineCache = undefined;
    this.w.player.bombT = 0;
    const r = this.w.r;
    if (!r.spell) return;
    r.spell.clear();
    r.mantraDim = 1;
    r.mantraShake[0] = r.mantraShake[1] = 0;
    r.fluidReal = false;
  }

  start(): void {
    const w = this.w,
      p = w.player;
    if (this.cast) this.clear();
    this.degraded = false;
    this.slowFrames = 0;
    // Player.bomb 已扣掉本发，最后一发同样可以接招。
    const aim = this.activeAim();
    const guided = aim?.color === p.weapon ? aim.target : undefined;
    p.bombT = TOTAL;
    this.cast = {
      color: p.weapon,
      age: 0,
      grade: w.progression.bombMods.grade,
      power: w.progression.bombMods.damageScale,
      landed: [false, false, false, false, false],
      level: 0,
      shakeAmp: 0,
      shakeAt: -9,
      trail: [[], [], [], [], []],
      carry: { spiral: 0, spark: 0, flame: 0, wv: 0, tail: 0 },
      burning: new Map(),
      glyphs: letters(w, guided ? LINK_LAND : LAND),
      guided,
      arcHits: guided && p.weapon === 'purple' ? new Set() : undefined,
      attacks: [],
      route: null,
      anchor: [0, 0],
      fade0: 99,
      finishAt: FINISH,
      rainAt: -1,
      lastPos: null,
      rained: false,
      pillar: null,
      wall0: 0,
      burstDone: 8,
      contact: new Set(),
      contactBeat: 0,
      lightningRound: 0,
      strikeAt: -9,
      finished: false,
      burst: false,
      struck: false,
      strikePts: [],
      inkDrops: false,
      released: false,
      releasedAt: 0,
      waveStarted: false,
      charged: false,
    };
    this.inkAim = undefined;
    w.r.spell.theme = p.weapon === 'blue' ? 1 : p.weapon === 'purple' ? 2 : 0;
    if (p.weapon === 'blue') w.audio.sfx('mantra_swell');
    else w.audio.sfx('mantra_start', { vol: p.weapon === 'red' ? 1 : .72 });
    // 起手：身边一圈本色墨环
    const x = p.x,
      y = p.y;
    this.em({
      x,
      y,
      life: 0.3,
      size: 20,
      sizeEnd: 190,
      r: this.th.ring[0],
      g: this.th.ring[1],
      b: this.th.ring[2],
      a: 0.9,
      kind: PK.Ring,
    });
    w.r.fluid.splat({ x, y, r: 95, radial: true, vx: 420, ink: this.th.ink(0.4) });
    for (let i = 0; i < 22; i++) {
      const a = (i / 22) * Math.PI * 2 + rr(-0.1, 0.1),
        sp = rr(260, 520);
      this.em({
        x,
        y,
        vx: Math.cos(a) * sp,
        vy: Math.sin(a) * sp,
        drag: 3,
        life: 0.45,
        size: rr(4, 9),
        sizeEnd: 2,
        r: 0.03,
        g: 0.01,
        b: 0.008,
        a: 0.9,
        kind: PK.Ink,
      });
    }
  }

  private birdBase(): [number, number] {
    const c = this.cast;
    if (c?.route) return c.anchor;
    const p = this.w.player;
    return [clamp(p.x, WING_SPAN / 2 + 15, PLAY_W - WING_SPAN / 2 - 15), Math.max(330, p.y - 220)];
  }
  private birdPose(T: number): BirdPose {
    const c = this.cast!,
      [bx, by] = this.birdBase();
    const u = clamp((T - CHARGE) / (RELEASE - CHARGE), 0, 1),
      eb = inBack(u);
    const s = T - RELEASE,
      tau = clamp(s / 0.45, 0, 1);
    const build = smoothstep(1.12, 1.38, T);
    const scale = this.bodyScale;
    const q = c.route && s > 0 ? c.route.at(s) : null;
    return {
      cx: q ? q.x : bx,
      cy: q ? q.y : by + 55 * eb,
      sx: scale * (1 - 0.14 * eb),
      sy: scale * (1 - 0.14 * eb),
      tail: (1 + 0.25 * c.grade) * (1 + 1.5 * Ease.outQuad(tau)),
      build,
      flap: T >= RELEASE ? -0.28 * tau : Math.sin(T * 15) * 0.1 * build,
      time: T,
      alpha: 1 - smoothstep(c.fade0, c.fade0 + 0.12, T),
      rot: q ? q.h : 0,
    };
  }
  /** 朱雀：贴图翼、身、飘落火羽。翼根在肩，振翅绕肩转动。 */
  private drawPhoenix(sp: SpellLayer['sprites'], pose: BirdPose): void {
    const T = pose.time;
    const a = pose.alpha * smoothstep(1.05, 1.12, T);
    if (a < 0.01) return;
    // 前冲：身后拖火尾残影（越早的姿态越淡）
    if (T >= RELEASE && !this.w.brush.reducedMotion)
      for (let g = this.degraded ? 1 : 3; g >= 1; g--) {
        const pg = this.birdPose(Math.max(RELEASE + 0.001, T - g * 0.028));
        this.phoenixLayer(sp, pg, a * (0.40 - g * 0.10), true);
      }
    this.phoenixLayer(sp, pose, a, false);
    // 飘落火羽
    if (T >= 1.35)
      for (let k = 0; k < 16; k++) {
        const t0 = 1.35 + k * 0.045,
          age = T - t0;
        if (age < 0 || age > 1.1) continue;
        const side = k % 2 ? 1 : -1,
          off = 70 + ((k * 53) % 230);
        sp.add({
          tex: 'zhu-feathers',
          cell: k % 4,
          x: pose.cx + side * off * (1 + age * 0.35),
          y: pose.cy - 30 + age * (90 + ((k * 17) % 100)) * (T >= RELEASE ? 2.2 : 1),
          w: 74,
          h: 74,
          rot: side * age * (1.5 + (k % 3)),
          alpha: a * (1 - age / 1.1) * 0.9,
          glow: 0.15,
          wob: 0.02,
          seed: k,
        });
      }
  }
  /** 一个姿态下的朱雀（身、翼）。字化形：贴图沿笔画方向逐段显现；展翅：两翼 0.3 秒从收拢转到张开，外层火羽晚一拍；前冲前缩身蓄力。 */
  private phoenixLayer(sp: SpellLayer['sprites'], pose: BirdPose, a: number, ghost: boolean): void {
    const T = pose.time;
    const rev = ghost ? 1 : smoothstep(1.08, 1.4, T);
    const gr = 0.72 + 0.28 * pose.build;
    const open = (t: number) => {
      const u = smoothstep(1.12, 1.45, t);
      return 1 + 2.2 * Math.pow(u - 1, 3) + 1.2 * Math.pow(u - 1, 2);
    };
    const oIn = ghost ? 1 : open(T),
      oOut = ghost ? 1 : open(T - 0.09);
    const lean = ghost ? 1 : 1 - 0.09 * (1 - smoothstep(BURST, 1.5, T));
    const sx = pose.sx * gr,
      sy = pose.sy * gr * lean;
    const wob = 0.01 + 0.01 * (T >= RELEASE ? 1 : 0);
    const rot = pose.rot ?? 0,
      cs = Math.cos(rot),
      sn = Math.sin(rot);
    // 局部偏移（心口为原点）按整体朝向转到屏幕坐标
    const at = (dx: number, dy: number) => ({ x: pose.cx + dx * cs - dy * sn, y: pose.cy + dx * sn + dy * cs });
    const bh = 700,
      bw = 467,
      bhh = bh * sy * (pose.tail ?? 1) ** 0.5;
    sp.add({
      tex: 'zhu-body',
      ...at(0, -38 * sy),
      rot,
      w: bw * sx,
      h: bhh,
      ax: 0.5,
      ay: 0.22,
      alpha: a * 0.92,
      xwin: FEATHER_EDGE,
      wob,
      reveal: rev,
      revMode: 2,
    });
    if (!ghost)
      sp.add({
        tex: 'zhu-body',
        ...at(0, -38 * sy),
        rot,
        w: bw * sx,
        h: bhh,
        ax: 0.5,
        ay: 0.22,
        alpha: a * 0.95,
        xwin: FEATHER_EDGE,
        wob,
        clip: 0.3,
        top: true,
        reveal: rev,
        revMode: 2,
      });
    const fl = ghost ? 0 : pose.flap,
      ww = ((WING_SPAN / 2 - 28) / 0.97) * sx,
      wh = 450 * sy;
    for (const [side, flip] of [
      [-1, false],
      [1, true],
    ] as [number, boolean][]) {
      const wi = 1.3 - 1.2 * oIn - fl,
        wo = 1.3 - 1.2 * oOut - fl;
      const base = {
        tex: 'zhu-wing-l' as const,
        ...at(side * 28 * sx, -20 * sy),
        w: ww,
        h: wh,
        ax: 0.97,
        ay: 0.5,
        flip,
        wob,
        reveal: rev,
        revMode: 1 as const,
        seed: side,
      };
      const ang = (r: number) => (flip ? -r : r);
      sp.add({ ...base, rot: ang(wi) + rot, alpha: a * 0.92, xwin: [0.42, FEATHER_EDGE[1]] });
      sp.add({ ...base, rot: ang(wo) + rot, alpha: a * 0.92, xwin: [FEATHER_EDGE[0], 0.58] });
    }
  }
  /** 青龙：贴图龙身盘绕飞机，蓄力收紧；释放后随激流冲上屏幕。 */
  /** 龙头在 t 时刻的位置：从字心炸出，绕圈（顺时针，从左侧起、回到左侧）游一整圈，再沿正上方猛冲。 */
  private dragonHead(t: number, cx: number, cy: number): [number, number] {
    const R = DRAGON_R;
    if (t <= BURST) return [cx, cy];
    if (t <= RELEASE) {
      const u = (t - BURST) / (RELEASE - BURST),
        th = -Math.PI + 2 * Math.PI * u,
        r = R * smoothstep(0, 0.28, u);
      const center = 1 - smoothstep(0.8, 1, u);
      return [cx + Math.cos(th) * r * center, cy + Math.sin(th) * r * center];
    }
    const q = this.cast?.route?.at(t - RELEASE);
    return q ? [q.x, q.y] : [cx, cy];
  }
  /** 龙身脊线：沿龙头走过的轨迹按等弧长取点（头在前），叠加越近尾越大的横向摆动。 */
  private dragonSpine(fp: FormPose): Spine {
    // 碰撞、飞沫和绘制在同一时刻共用一条脊线。结印中飞机可移动，锚点也要一致。
    const last = this.spineCache;
    if (last && last.T === fp.T && last.cx === fp.cx && last.cy === fp.cy) return last.spine;
    const T = fp.T,
      H = 0.003,
      N = SPINE_N,
      L = DRAGON_LEN;
    const hist: [number, number][] = [this.dragonHead(T, fp.cx, fp.cy)];
    const arc: number[] = [0];
    for (let t = T - H; arc[arc.length - 1] < L && t > BURST - 0.05; t -= H) {
      const q = this.dragonHead(t, fp.cx, fp.cy),
        pr = hist[hist.length - 1];
      hist.push(q);
      arc.push(arc[arc.length - 1] + Math.hypot(q[0] - pr[0], q[1] - pr[1]));
    }
    const total = Math.min(L, arc[arc.length - 1]);
    const pts: [number, number][] = [],
      nx: number[] = [],
      ny: number[] = [];
    let j = 0;
    for (let i = 0; i < N; i++) {
      const s = (total * i) / (N - 1);
      while (j < arc.length - 2 && arc[j + 1] < s) j++;
      const seg = arc[j + 1] - arc[j] || 1,
        f = clamp((s - arc[j]) / seg, 0, 1),
        p0 = hist[j],
        p1 = hist[Math.min(j + 1, hist.length - 1)];
      pts.push([p0[0] + (p1[0] - p0[0]) * f, p0[1] + (p1[1] - p0[1]) * f]);
    }
    for (let i = 0; i < N; i++) {
      const a = pts[Math.max(0, i - 1)],
        b = pts[Math.min(N - 1, i + 1)];
      const dx = b[0] - a[0],
        dy = b[1] - a[1],
        l = Math.hypot(dx, dy) || 1;
      nx.push(-dy / l);
      ny.push(dx / l);
    }
    // 摆动：越近尾越大；释放后身体拉直，摆幅收小
    const calm = 1 - 0.75 * smoothstep(0, 0.3, T - RELEASE);
    for (let i = 1; i < N; i++) {
      const f = i / (N - 1),
        s = total * f,
        off = Math.sin(s * 0.016 - T * 9) * (4 + 40 * f * f) * calm;
      pts[i][0] += nx[i] * off;
      pts[i][1] += ny[i] * off;
    }
    const h = pts[0],
      q = this.dragonHead(T - 0.012, fp.cx, fp.cy);
    const ang = Math.atan2(h[1] - q[1], h[0] - q[0]);
    const spine = { pts, nx, ny, head: h, ang: Math.hypot(h[0] - q[0], h[1] - q[1]) < 0.01 ? -Math.PI / 2 : ang };
    this.spineCache = { T, cx: fp.cx, cy: fp.cy, spine };
    return spine;
  }
  private drawDragonSprite(sp: SpellLayer['sprites'], fp: FormPose): void {
    const T = fp.T,
      a = fp.alpha * smoothstep(BURST - 0.02, BURST + 0.03, T);
    if (a < 0.01) return;
    const sp2 = this.dragonSpine(fp),
      N = sp2.pts.length;
    const grow = (1 + 0.35 * outQuart(Math.min(1, fp.tau))) * this.bodyScale;
    const data = this.dragonStrip;
    let s = 0;
    for (let i = 0; i < N; i++) {
      if (i) s += Math.hypot(sp2.pts[i][0] - sp2.pts[i - 1][0], sp2.pts[i][1] - sp2.pts[i - 1][1]);
      const f = i / (N - 1),
        half = (150 * grow * (1 - 0.7 * Math.pow(f, 1.1))) / 0.8 / 2;
      const u = ((s - T * 260) / (half * 2 * 0.8 * 4)) * 1.0;
      const al = a * (1 - smoothstep(0.82, 1, f) * 0.85);
      for (let side = 0; side < 2; side++) {
        const o = i * 10 + side * 5,
          k = side ? 1 : -1;
        data[o] = sp2.pts[i][0] + sp2.nx[i] * half * k;
        data[o + 1] = sp2.pts[i][1] + sp2.ny[i] * half * k;
        data[o + 2] = u;
        data[o + 3] = side;
        data[o + 4] = al;
      }
    }
    sp.addStrip({ tex: 'blue-strip', data, count: N, glow: 0.05, top: true });
    const hs =
      450 *
      this.bodyScale *
      (1 +
        0.45 * outQuart(Math.min(1, fp.tau)) +
        0.12 * Math.max(0, Math.sin((T - RELEASE) * 22)) * (T > RELEASE && T < RELEASE + 0.3 ? 1 : 0));
    sp.add({
      tex: 'blue-head',
      x: sp2.head[0],
      y: sp2.head[1],
      w: hs,
      h: hs,
      ax: 0.04,
      ay: 0.45,
      xwin: FEATHER_EDGE,
      rot: sp2.ang,
      alpha: a,
      wob: 0.01,
      glow: 0.12,
      top: true,
    });
  }
  /** 紫：墨紫太极与八个卦位，随圈涨大；落雷时卦位依次亮金。 */
  private drawGuaSprites(sp: SpellLayer['sprites'], fp: FormPose): void {
    const T = fp.T,
      c = this.cast!;
    if (fp.alpha < 0.01) return;
    drawBaguaFrame(this.w.r.ribbonMid, fp);
    const tj =
      85 * smoothstep(1.15, 1.4, T) * (1 + 0.7 * outQuart(fp.tau)) * (c.grade === 3 ? 1 + 0.7 * this.collapse(T) : 1);
    if (tj > 1)
      sp.add({
        tex: 'purple-taiji',
        x: fp.cx,
        y: fp.cy,
        w: tj * 3.4,
        h: tj * 3.4,
        rot: T * 1.6,
        alpha: fp.alpha,
        wob: 0.006,
        top: true,
      });
    const sc = Math.sqrt(fp.R / 185);
    for (let k = 0; k < 8; k++) {
      const a = fp.alpha * smoothstep(0.95 + 0.035 * k, 1.15 + 0.035 * k, T);
      if (a < 0.01 || sc < 0.05) continue;
      const lit = c.grade >= 2 ? 1 - clamp((T - this.litAt(c, k)) / 0.16, 0, 1) : 0,
        pop = T >= this.litAt(c, k) ? lit : 0;
      const [x, y] = guaPos(fp, k);
      sp.add({
        tex: 'purple-gua',
        cell: k,
        x,
        y,
        w: 170 * sc * (1 + 0.13 * pop),
        h: 170 * sc * (1 + 0.13 * pop),
        rot: (fp.rot ?? 0) + (k * Math.PI) / 4,
        alpha: a,
        glow: .65 * pop,
        wob: 0.006,
        top: true,
      });
    }
  }
  /** 第 k 个卦位这一轮亮起的时刻（2 级起依次亮，之前八个一起）。 */
  private litAt(c: Cast, k: number): number {
    return c.strikeAt + (c.grade >= 2 ? k * STAGGER : 0);
  }
  /** 紫 3 级第五轮前八卦收向中央太极，0 到 1。 */
  private collapse(T: number): number {
    const c = this.cast!;
    return c.grade === 3
      ? smoothstep(2.28, PILLAR_AT, T)
      : smoothstep(STRIKE + (c.grade + 1) * 0.2 + 0.1, c.finishAt, T);
  }
  private formCenter(): [number, number] {
    const c = this.cast;
    if (c?.route) return c.anchor;
    const p = this.w.player;
    return [clamp(p.x, 240, PLAY_W - 240), Math.max(330, p.y - 220)];
  }
  private formPose(T: number): FormPose {
    const c = this.cast!,
      [bx, by] = this.formCenter();
    if (c.color === 'blue')
      return {
        cx: bx,
        cy: by,
        R: 175,
        T,
        tau: clamp((T - RELEASE) / 0.6, 0, 1),
        alpha: 1 - smoothstep(c.fade0, c.fade0 + 0.25, T),
      };
    const tau = clamp((T - RELEASE) / this.contactWindow, 0, 1);
    return {
      cx: bx + (PLAY_W / 2 - bx) * tau,
      cy: by + (PLAY_H * 0.28 - by) * tau,
      R: 250 * this.bodyScale * smoothstep(0.95, 1.35, T) * (1 - this.collapse(T)),
      T,
      tau,
      alpha: 1 - smoothstep(c.finishAt, c.finishAt + 0.2, T),
      rot: c.grade === 0 ? 0 : (T - 0.95) * 1.5 + tau * 2,
    };
  }
  /** 第 i 个字结印时飞向的目标点。 */
  private target(i: number, T: number): [number, number] {
    const col = this.cast!.color;
    if (col === 'red') {
      const pose = this.birdPose(T);
      return birdPoint(pose, BIRD_TARGETS[i][0], BIRD_TARGETS[i][1]);
    }
    const fp = this.formPose(T);
    if (i === 4) return [fp.cx, fp.cy];
    return col === 'blue' ? [fp.cx, fp.cy] : guaPos(fp, [0, 2, 4, 6][i]);
  }

  /** 第 i 个字此刻的位置与速度方向（结印飞行中使用贝塞尔曲线）。 */
  private glyphNow(i: number, T: number): { x: number; y: number; dx: number; dy: number; fly: number } {
    const [gx, gy] = this.cast!.glyphs[i].origin;
    if (T < FLY0[i]) return { x: gx, y: gy, dx: 0, dy: -1, fly: 0 };
    const u = clamp((T - FLY0[i]) / FLY[i], 0, 1),
      e = Ease.inOutCubic(u);
    const [tx, ty] = this.target(i, T);
    const side = i % 2 ? -1 : 1;
    const mx = (gx + tx) / 2,
      my = (gy + ty) / 2;
    const nx = -(ty - gy),
      ny = tx - gx,
      nl = Math.hypot(nx, ny) || 1;
    const k = i === 4 ? 0 : 130 * side;
    const cx = mx + (nx / nl) * k,
      cy = my + (ny / nl) * k;
    const bez = (t: number, a: number, b: number, c: number) => (1 - t) * (1 - t) * a + 2 * (1 - t) * t * b + t * t * c;
    const x = bez(e, gx, cx, tx),
      y = bez(e, gy, cy, ty);
    const e2 = Math.min(1, e + 0.02);
    let dx = bez(e2, gx, cx, tx) - x,
      dy = bez(e2, gy, cy, ty) - y;
    const dl = Math.hypot(dx, dy);
    if (dl < 1e-4) {
      dx = 0;
      dy = -1;
    } else {
      dx /= dl;
      dy /= dl;
    }
    return { x, y, dx, dy, fly: u };
  }

  update(dt: number): void {
    if (dt <= 0) return;
    const c = this.cast,
      w = this.w;
    if (!c) {
      if (this.inkAim && !this.activeAim()) this.inkAim = undefined;
      return;
    }
    if (!w.player.alive) {
      this.clear();
      return;
    }
    const p = w.player;
    // 红、青的化形阶段（1.0 到 1.45 秒）放慢，字炸散汇成轮廓的过程多出约 0.35 秒
    c.age +=
      dt *
      (c.color === 'blue' && c.age >= BURST && c.age < RELEASE
        ? 0.22
        : c.color !== 'purple' && c.age >= 1.0 && c.age < RELEASE
          ? 0.56
          : 1);
    const T = c.age;
    for (let i = 0; i < 5; i++)
      if (c.glyphs[i].aim === undefined && T >= c.glyphs[i].at - DROP) {
        if (c.guided && (!canLink(c.guided) || !w.targetable(c.guided) || this.linkBlocked)) c.guided = undefined;
        const target = c.guided ?? this.targets()[0];
        c.glyphs[i].aim = target ? [target.x, target.y] : null;
      }
    p.bombT = Math.max(0, TOTAL - T);
    this.wave(dt);

    // 字落定
    for (let i = 0; i < 5; i++)
      if (!c.landed[i] && T >= c.glyphs[i].at) {
        c.landed[i] = true;
        c.level = i + 1;
        this.land(c, i);
      }
    // 结印：字尾拖火焰丝带的轨迹
    for (let i = 0; i < 5; i++) {
      if (T >= FLY0[i] && T < FLY0[i] + FLY[i] + 0.05) {
        const g = this.glyphNow(i, T),
          tr = c.trail[i];
        tr.push([g.x, g.y]);
        if (tr.length > 14) tr.shift();
      } else if (c.trail[i].length) c.trail[i].shift();
    }
    // 蓄力：顿帧与重震
    // 神兽从字里炸出：闪光、震屏、顿帧，字的碎屑向外迸开
    if (!c.burst && c.color !== 'purple' && T >= BURST) {
      c.burst = true;
      this.emerge(c);
    }
    if (!c.charged && T >= CHARGE) {
      c.charged = true;
      w.moves.hitstop(0.08);
      c.shakeAmp = 14;
      c.shakeAt = T;
    }
    if (!c.released && T >= RELEASE) {
      c.released = true;
      c.releasedAt = RELEASE;
      this.release(c);
    } else if (c.released && T < RELEASE + 0.12) w.fx.flashAmt = Math.min(w.fx.flashAmt, 0.3); // 暖白只闪一帧
    if (!c.waveStarted && T >= WAVE0) {
      c.waveStarted = true;
      w.fx.flash(0.18, this.th.flashW);
      w.fx.shake(0.6);
      w.fx.aberration(0.8);
      w.fx.shockwave(p.x, p.y, 900, 22, 1.1);
      w.clearBullets(true);
      this.screenHits('release');
    }
    if (c.released) this.advanceAttacks(c, T);
    if (c.color === 'purple') {
      while (c.lightningRound < 2 + c.grade && T >= this.roundAt(c, c.lightningRound)) {
        c.lightningRound++;
        c.struck = true;
        this.strike(c, c.grade === 3 && c.lightningRound === 5);
      }
      // 本轮八个卦位依次落雷时的火花、冲击环
      while (c.burstDone < 8 && T >= this.litAt(c, c.burstDone)) this.strikeBurst(c, c.burstDone++);
    }
    if (c.rainAt > 0 && !c.rained && T >= c.rainAt) {
      c.rained = true;
      this.rain(c);
    }
    if (!c.finished && T >= c.finishAt) {
      c.finished = true;
      this.screenHits('finish');
      // 长路线有时只剩几帧保护，及时收掉白闪和扭曲，方便重新读弹。
      const strength = w.brush.reducedMotion ? .18 : clamp(p.bombT / .45, .2, 1);
      w.fx.flash(.26 * strength, this.th.flash);
      w.fx.shockwave(PLAY_W / 2, PLAY_H / 2, PLAY_H, 24 * strength, .35);
      w.fx.shake(.6 * strength);
      w.audio.sfx('explode_l');
      if (c.color === 'purple' && c.grade < 3) {
        c.strikePts = [[PLAY_W / 2, this.formPose(T).cy]];
        c.strikeAt = T;
        c.burstDone = 8;
      }
    }
    if (!c.inkDrops && T >= 0.7) {
      c.inkDrops = true;
      this.strokeDrops();
    }
    this.emitContinuous(c, dt, T);
    if (T >= TOTAL) {
      // 水龙的化形比火凤更长。所有颜色都在最后一帧之后留出脱身时间。
      w.clearBullets(true);
      p.invuln = Math.max(p.invuln, .42);
      this.clear();
    }
  }

  /** 第 i 轮落雷的时刻；3 级第五轮留给雷柱。 */
  private roundAt(c: Cast, i: number): number {
    return c.grade === 3 && i === 4 ? PILLAR_AT : STRIKE + i * 0.2;
  }

  /** 紫：每轮八道天雷按目标分配，伤害一次结算；第五轮（3 级）是竖贯屏幕的雷柱，分枝劈向各目标。 */
  private strike(c: Cast, pillar: boolean): void {
    const w = this.w,
      fp = this.formPose(c.age);
    // 分配雷束时选不同主体；伤害调用保留全部部位，交给 damage 按 hitKey 去重。
    const subjects = new Set<Enemy>();
    const targets = this.targets()
      .sort((a, b) => this.owner(b).hp - this.owner(a).hp)
      .filter((e) => {
        const owner = this.owner(e);
        if (subjects.has(owner)) return false;
        subjects.add(owner);
        return true;
      })
      .slice(0, 8);
    // 同一目标只劈一次。曾经把八道闪电和八个爆心全叠在惟一的首领身上。
    // 空场保留八方雷。对敌时八个卦位依次亮起，只有命中位置发出雷光。
    c.strikePts = targets.length
      ? targets.map(e => [e.x, e.y])
      : Array.from({ length: 8 }, (_, k) => guaPos(fp, k));
    c.strikeAt = c.age;
    c.burstDone = pillar ? 8 : 0;
    const hitKey = new Set<Enemy>();
    // 雷柱下端停在机头上方，不穿过自机
    c.pillar = pillar ? { x: fp.cx, y: this.w.player.y - 90 } : null;
    for (const e of w.enemies)
      if (
        w.targetable(e) &&
        (c.strikePts.some(([x, y]) => Math.hypot(e.x - x, e.y - y) <= 100 + e.radius) ||
          (c.pillar && Math.abs(e.x - c.pillar.x) <= 90 + e.radius && e.y <= c.pillar.y + e.radius))
      )
        this.damage(e, 40, hitKey);
    w.fx.flash(pillar ? 0.26 : 0.1, [0.8, 0.65, 1]);
    w.fx.aberration(pillar ? 1.2 : 0.9);
    w.moves.hitstop(pillar ? 0.08 : 0.05);
    c.shakeAmp = pillar ? 22 : 16;
    c.shakeAt = c.age;
    w.audio.sfx('explode_m', { vol: .45 });
    if (pillar) this.strikeBurstAt(c, c.pillar!.x, c.pillar!.y - 400, true);
  }
  private strikeBurst(c: Cast, k: number): void {
    const pt = c.strikePts[k];
    if (pt) this.strikeBurstAt(c, pt[0], pt[1], false);
    // 亮起的卦位放一点金光
    if (c.grade >= 2 && !this.w.brush.reducedMotion) {
      const [x, y] = guaPos(this.formPose(c.age), k);
      this.em({ x, y, life: 0.18, size: 44, sizeEnd: 124, r: 2.6, g: 1.9, b: 0.5, a: 0.56, kind: PK.Ring });
    }
  }
  private strikeBurstAt(c: Cast, x: number, y: number, big: boolean): void {
    const w = this.w;
    this.em({ x, y, life: 0.35, size: 20, sizeEnd: big ? 300 : 170, r: 1.8, g: 0.7, b: 3, a: 0.9, kind: PK.Ring });
    w.r.fluid.splat({ x, y, r: big ? 120 : 70, radial: true, vx: 360, ink: this.th.ink(0.7) });
    for (let k = 0; k < (big ? 40 : 14); k++) {
      const a = rr(0, Math.PI * 2),
        sp = rr(200, 520);
      this.em({
        x,
        y,
        vx: Math.cos(a) * sp,
        vy: Math.sin(a) * sp,
        drag: 3,
        life: rr(0.25, 0.5),
        size: 3.5,
        ...this.th.spW,
        kind: PK.Spark,
      });
    }
    void c;
  }

  /** 朱 3 级：凤在高处炸开，满屏火羽落下，全屏目标结算一次 40 点。 */
  private rain(c: Cast): void {
    const w = this.w,
      pp = this.birdPose(c.age);
    const hitKey = new Set<Enemy>();
    for (const e of w.enemies) if (w.targetable(e)) this.damage(e, 40, hitKey);
    w.fx.flash(0.24, this.th.flash);
    w.fx.shake(0.5);
    w.moves.hitstop(0.06);
    w.audio.sfx('explode_l');
    this.em({
      x: pp.cx,
      y: pp.cy,
      life: 0.5,
      size: 60,
      sizeEnd: 700,
      a: 0.9,
      ...this.th.fl,
      kind: PK.Ring,
    });
    for (let k = 0; k < 70; k++) {
      const a = rr(0, Math.PI * 2),
        sp = rr(300, 1100);
      this.em({
        x: pp.cx,
        y: pp.cy,
        vx: Math.cos(a) * sp,
        vy: Math.sin(a) * sp,
        drag: 2.2,
        life: rr(0.3, 0.7),
        size: k % 3 ? rr(5, 10) : rr(16, 36),
        sizeEnd: 2,
        a: 0.9,
        ...this.th.sp,
        kind: k % 3 ? PK.Ember : PK.Spark,
      });
    }
  }

  private land(c: Cast, i: number): void {
    const w = this.w,
      p = w.player;
    const letter = c.glyphs[i];
    const [gx, gy] = letter.aim ?? letter.origin;
    const hitKey = new Set<Enemy>();
    // 一个字只有一次判定。落点沿横向或纵向连到同阵敌机，不扩大首领、机关或挂件的受击区。
    const across = c.color === 'red';
    let lo = across ? gx : gy, hi = lo;
    // 圈封接紫微：每字从封印向圈外最近的一架引雷，整组五字不重复跳同一架。
    let arc: Enemy | undefined, range = 320;
    for (const e of w.enemies) {
      if (!w.targetable(e)) continue;
      const distance = Math.hypot(e.x - gx, e.y - gy);
      if (distance <= 120 + e.radius) {
        this.damage(e, 20, hitKey, gx, gy);
      } else if (c.arcHits && distance < range && canLink(e) && !c.arcHits.has(e)) {
        arc = e;
        range = distance;
      } else if (c.color !== 'purple' && letter.aim && canLink(e) &&
        Math.abs(across ? e.y - gy : e.x - gx) <= 48 + e.radius) {
        const along = across ? e.x : e.y;
        lo = Math.min(lo, along);
        hi = Math.max(hi, along);
        this.damage(e, 20, hitKey, across ? e.x : gx, across ? gy : e.y);
      }
    }
    const guidedHit = c.guided && hitKey.has(c.guided);
    if (hi > lo || (guidedHit && c.color !== 'purple')) letter.span = [lo, hi];
    if (guidedHit && arc && c.arcHits && !this.linkBlocked && w.targetable(arc)) {
      c.arcHits.add(arc);
      letter.arc = [arc.x, arc.y];
      this.damage(arc, 20, hitKey);
    }
    c.shakeAmp = SHAKE[i];
    c.shakeAt = c.age;
    if (i === 4) w.moves.hitstop(0.06);
    // 同一组五字，离火以鼓落笔，坎水先起浪，震雷以金石声引雷。
    const pan = clamp((gx / PLAY_W - .5) * .8, -.32, .32);
    if (c.color === 'red') w.audio.sfx('mantra_hit', { take: i + 1, pan });
    else if (i === 0 || i === 2) {
      if (c.color === 'blue') w.audio.sfx('mantra_drop', { take: i === 0 ? 1 : 2, pan, vol: .78 });
      else w.audio.sfx('mantra_metal', { take: i === 0 ? 3 : 1, pan });
    } else {
      const vol = i === 4 ? (c.color === 'blue' ? .65 : 1) : .48;
      w.audio.sfx('mantra_hit', { take: i + 1, pan, vol });
    }
    if (i === 4) {
      if (c.color === 'purple') w.audio.sfx('mantra_thunder', { take: 3 });
      else w.audio.sfx('mantra_finale', { vol: c.color === 'blue' ? .43 : 1 });
    }
    // 字脚溅墨
    w.r.fluid.splat({ x: gx, y: gy + 28, r: 38 + i * 4, radial: true, vx: 280, ink: this.th.ink(0.8) });
    for (let k = 0; k < 10; k++) {
      const a = Math.PI * rr(0.1, 0.9),
        sp = rr(120, 330);
      this.em({
        x: gx + rr(-30, 30),
        y: gy + 30,
        vx: Math.cos(a) * sp * (Math.random() < 0.5 ? -1 : 1),
        vy: -Math.sin(a) * sp * 0.6,
        grav: 900,
        drag: 1,
        life: 0.5,
        size: rr(3, 8),
        sizeEnd: 1.5,
        r: 0.03,
        g: 0.01,
        b: 0.008,
        a: 0.9,
        kind: PK.Ink,
      });
    }
    // 飞机放出一圈本色冲击环
    this.em({
      x: p.x,
      y: p.y,
      life: 0.35,
      size: 18,
      sizeEnd: 150 + i * 28,
      r: this.th.ring[0],
      g: this.th.ring[1],
      b: this.th.ring[2],
      a: 0.85,
      kind: PK.Ring,
    });
    w.fx.shockwave(p.x, p.y, 160 + i * 30, 4 + i, 0.3);
    // 字落点的火花
    for (let k = 0; k < 14; k++) {
      const a = rr(0, Math.PI * 2),
        sp = rr(180, 420);
      this.em({
        x: gx,
        y: gy,
        vx: Math.cos(a) * sp,
        vy: Math.sin(a) * sp - 80,
        drag: 3,
        life: rr(0.25, 0.5),
        size: 3,
        ...this.th.sp,
        kind: PK.Spark,
      });
    }
  }

  private release(c: Cast): void {
    const w = this.w;
    this.plan(c);
    w.fx.flash(this.th.flashAmt, this.th.flash);
    w.audio.sfx(c.color === 'blue' ? 'bomb_blue' : c.color === 'purple' ? 'bomb_purple' : 'bomb_red');
    w.moves.hitstop(0.07);
    w.fx.shake(0.6);
    if (c.color === 'red') {
      // 冲出时爆开：火环与四散火舌，从朱雀身上炸出
      const pp = this.birdPose(RELEASE);
      this.em({
        x: pp.cx,
        y: pp.cy,
        life: 0.4,
        size: 40,
        sizeEnd: 420,
        r: 2.6,
        g: 0.9,
        b: 0.15,
        a: 0.8,
        kind: PK.Ring,
      });
      for (let k = 0; k < 46; k++) {
        const a = rr(0, Math.PI * 2),
          sp = rr(180, 700);
        this.em({
          x: pp.cx + Math.cos(a) * 40,
          y: pp.cy + Math.sin(a) * 40,
          vx: Math.cos(a) * sp,
          vy: Math.sin(a) * sp,
          drag: 2.4,
          life: rr(0.3, 0.6),
          size: rr(16, 34),
          sizeEnd: 4,
          r: 2.6,
          g: 1.6,
          b: 0.4,
          r1: 1.4,
          g1: 0.15,
          b1: 0.03,
          a: 0.9,
          kind: PK.Flame,
        });
      }
      w.fx.shake(0.5);
    }
    const list = w.enemies.filter((e) => w.targetable(e)).slice(0, 24);
    for (const e of list) {
      c.burning.set(e, c.age + 1.3);
      for (let k = 0; k < 10; k++)
        this.em({
          x: e.x + rr(-e.radius, e.radius),
          y: e.y + rr(-e.radius, e.radius),
          vx: rr(-60, 60),
          vy: rr(-180, -60),
          drag: 1.5,
          life: 0.5,
          size: rr(14, 26),
          sizeEnd: 4,
          a: 0.8,
          ...this.th.fl,
          kind: PK.Flame,
        });
    }
  }

  private screenHits(beat: 'release' | 'finish'): void {
    const hitKey = new Set<Enemy>(), opening = beat==='release';
    for (const e of this.w.enemies) if (this.w.targetable(e)) this.damage(e, opening ? 15 : 40, hitKey, e.x, e.y, opening);
  }

  /** 可见实体的轮廓采样；前后同一采样点之间的扫掠也参加命中。残影不参加。 */
  private shape(T: number): ContactShape {
    const c = this.cast!;
    if (c.color === 'purple') {
      const fp = this.formPose(T);
      const shape: ContactShape = [{ x: fp.cx, y: fp.cy, r: 145 }];
      for (let k = 0; k < 8; k++) {
        const [x, y] = guaPos(fp, k);
        shape.push({ x, y, r: 95 * Math.sqrt(fp.R / 185) });
      }
      return shape;
    }
    if (!c.route || T < RELEASE || T > c.fade0 + 0.05) return [];
    if (c.color === 'red') {
      const pose = this.birdPose(T),
        shape: ContactShape = [];
      for (let x = -WING_SPAN / 2; x <= WING_SPAN / 2; x += 45) {
        const [px, py] = birdPoint(pose, x, -20 + Math.abs(x) * 0.22);
        shape.push({ x: px, y: py, r: 80 * pose.sy });
      }
      for (let y = -160; y <= 700 * Math.sqrt(pose.tail!) * 0.78 - 38; y += 70) {
        const [x, py] = birdPoint(pose, 0, y);
        shape.push({ x, y: py, r: (y < 100 ? 65 : 40) * pose.sx });
      }
      return shape;
    }
    const fp = this.formPose(T),
      spine = this.dragonSpine(fp);
    const shape = spine.pts.map(([x, y], i) => ({
      x,
      y,
      r: (150 * (1 + 0.35 * outQuart(fp.tau)) * this.bodyScale * (1 - 0.7 * (i / (SPINE_N - 1)) ** 1.1)) / 0.8 / 2,
    }));
    const hs = 450 * (1 + 0.45 * outQuart(fp.tau)) * this.bodyScale;
    for (let i = 0; i <= 4; i++)
      shape.push({
        x: spine.head[0] + Math.cos(spine.ang) * hs * i * 0.2,
        y: spine.head[1] + Math.sin(spine.ang) * hs * i * 0.2,
        r: hs * 0.23,
      });
    // 3 级漩涡段：盘成漩涡的水幕罩住中心一圈
    if (c.grade === 3 && c.attacks[3] && T >= c.attacks[3].start) shape.push({ x: PLAY_W / 2, y: 600, r: 260 });
    return shape;
  }

  private swept(e: Enemy, before: ContactShape, after: ContactShape): boolean {
    return after.some((b, i) => {
      const a = before[i] ?? b;
      const dx = b.x - a.x,
        dy = b.y - a.y;
      const u = clamp(((e.x - a.x) * dx + (e.y - a.y) * dy) / (dx * dx + dy * dy || 1), 0, 1);
      return Math.hypot(e.x - a.x - dx * u, e.y - a.y - dy * u) <= Math.max(a.r, b.r) + e.radius;
    });
  }

  /** 路线上最近 1 秒内留下的火迹／水流也算接触范围。 */
  private onTrail(c: Cast, e: Enemy, T: number): boolean {
    if ((c.color !== 'red' && c.color !== 'blue') || !c.route) return false;
    const s1 = T - RELEASE,
      r = (c.color === 'red' ? 70 : 38) * this.bodyScale + e.radius;
    return c.route.pts.some((p) => p.t >= s1 - 1 && p.t <= s1 && Math.hypot(p.x - e.x, p.y - e.y) <= r);
  }

  private advanceAttacks(c: Cast, T: number): void {
    const beats = 3 + c.grade,
      end = Math.max(RELEASE + this.contactWindow, ...c.attacks.map((a) => a.end));
    // 按演出轴切到接触节拍和每段起止，低帧率也保留事件次序。
    let from = Math.max(RELEASE, c.releasedAt);
    const until = Math.min(T, end);
    while (from < until - 1e-8) {
      const beatAt = RELEASE + (c.contactBeat + 1) * 0.15,
        counting = c.contactBeat < beats;
      const to = counting ? Math.min(until, beatAt) : until;
      const before = this.shape(from),
        after = this.shape(to);
      if (counting)
        for (const e of this.w.enemies) {
          if (!this.w.targetable(e) || c.contact.has(e)) continue;
          if (this.swept(e, before, after) || this.onTrail(c, e, to)) c.contact.add(e);
        }
      for (const a of c.attacks) {
        const lo = Math.max(from, a.start),
          hi = Math.min(to, a.end);
        if (hi <= lo) continue;
        const sb = lo === from ? before : this.shape(lo),
          sa = hi === to ? after : this.shape(hi);
        for (const e of this.w.enemies)
          if (this.w.targetable(e) && !a.hit.has(e) && this.swept(e, sb, sa)) {
            a.hit.add(e);
            this.damage(e, 40, a.hitKey);
            c.burning.set(e, T + 0.4);
          }
      }
      if (counting && to >= beatAt - 1e-8) {
        const hitKey = new Set<Enemy>();
        for (const e of c.contact) if (this.w.targetable(e)) this.damage(e, 16, hitKey);
        c.contact.clear();
        c.contactBeat++;
      }
      from = to;
    }
    c.releasedAt = T;
  }

  private emerge(c: Cast): void {
    const w = this.w;
    const [x, y] =
      c.color === 'red'
        ? (() => {
            const b = this.birdPose(BURST);
            return [b.cx, b.cy - 40];
          })()
        : (() => {
            const f = this.formPose(BURST);
            return [f.cx, f.cy];
          })();
    w.fx.flash(0.24, this.th.flash);
    w.fx.shake(0.45);
    w.moves.hitstop(0.06);
    w.fx.aberration(0.5);
    this.em({
      x,
      y,
      life: 0.45,
      size: 60,
      sizeEnd: 520,
      a: 0.9,
      ...this.th.fl,
      kind: PK.Ring,
    });
    for (let k = 0; k < 60; k++) {
      const a = rr(0, Math.PI * 2),
        sp = rr(250, 900);
      this.em({
        x: x + Math.cos(a) * 60,
        y: y + Math.sin(a) * 60,
        vx: Math.cos(a) * sp,
        vy: Math.sin(a) * sp,
        drag: 2.2,
        life: rr(0.3, 0.7),
        size: k % 3 ? rr(5, 10) : rr(14, 34),
        sizeEnd: 2,
        a: 0.9,
        ...this.th.sp,
        kind: k % 3 ? PK.Ember : PK.Spark,
      });
    }
    w.audio.sfx('explode_m', { vol: .3 });
  }

  private strokeDrops(): void {
    for (let i = 0; i < 34; i++) {
      this.em({
        x: rr(20, PLAY_W - 20),
        y: STROKE.cy + rr(-70, 70),
        vx: rr(-40, 40),
        vy: rr(-30, 60),
        grav: 1800,
        life: 0.38,
        size: rr(4, 11),
        sizeEnd: 2,
        r: 0.02,
        g: 0.012,
        b: 0.01,
        a: 0.95,
        kind: PK.Ink,
      });
    }
  }

  /** 每帧持续发射：螺旋吸入、光晕、字上火星、朱雀火星、火墙与着火敌机。 */
  private emitContinuous(c: Cast, dt: number, T: number): void {
    const p = this.w.player;
    // 减少动态效果时保留实体、字与命中点，只减掉周围的涡流、火星和密集火雨。
    const reduced = this.w.brush.reducedMotion;
    const ambientDt = reduced ? .4 * dt : dt;
    // 能量光晕随字数升档
    if (T < RELEASE) {
      const lv = c.level,
        e = reduced ? 1 : 1 + 0.25 * Math.sin(T * 30);
      const pulse = T >= CHARGE ? 1 + 5 * (T - CHARGE) : 1;
      const k = 0.45 + 0.1 * lv;
      this.em({
        x: p.x,
        y: p.y,
        life: 0.05,
        size: AURA[lv] * e * pulse * 1.5,
        r: this.th.auraS[0],
        g: this.th.auraS[1],
        b: this.th.auraS[2],
        a: 0.5,
        kind: PK.Ink,
      });
      this.em({
        x: p.x,
        y: p.y,
        life: 0.05,
        size: AURA[lv] * e * pulse,
        r: this.th.aura[0] * k,
        g: this.th.aura[1] * k,
        b: this.th.aura[2] * k,
        a: 0.22,
        kind: PK.Dot,
      });
    }
    // 螺旋吸入
    if (T >= 0.08 && T < CHARGE) {
      c.carry.spiral += SPIRAL_RATE[c.level] * ambientDt;
      while (c.carry.spiral >= 1) {
        c.carry.spiral--;
        const arm = Math.floor(Math.random() * 5),
          R = 70 + 650 * Math.random() ** 1.6;
        const th = (arm * Math.PI * 2) / 5 + 1.4 * Math.log(R / 60) - T * 6.5;
        const x = p.x + Math.cos(th) * R,
          y = p.y + Math.sin(th) * R;
        if (x < -20 || x > PLAY_W + 20 || y < -20 || y > PLAY_H + 20) continue;
        const vin = R * 0.6,
          white = Math.random() < 0.25;
        this.em({
          x,
          y,
          vx: vin * (-Math.cos(th) + 1.1 * Math.sin(th)),
          vy: vin * (-Math.sin(th) - 1.1 * Math.cos(th)),
          life: 0.3,
          size: rr(4, 8),
          ...(white ? this.th.spW : this.th.sp),
          a: 0.9,
          kind: PK.Spark,
        });
      }
    }
    // 字上沿冒火星
    if (T < FLY0[0] + 0.1) {
      c.carry.spark += 46 * ambientDt * c.level;
      while (c.carry.spark >= 1) {
        c.carry.spark--;
        const i = Math.floor(Math.random() * c.level);
        if (!c.landed[i]) continue;
        const [gx, gy] = c.glyphs[i].origin,
          s = i === 4 ? GLYPH_LAST : GLYPH;
        this.em({
          x: gx + rr(-0.4, 0.4) * s,
          y: gy - s * 0.35 + rr(-0.15, 0.15) * s,
          vx: rr(-30, 30),
          vy: rr(-260, -130),
          drag: 0.8,
          life: rr(0.4, 0.7),
          size: rr(2.5, 4.5),
          ...this.th.sp,
          kind: PK.Ember,
        });
      }
    }
    // 朱雀的火星
    if (c.color === 'red' && T >= 1.2 && T < Math.min(c.fade0, c.finishAt)) {
      const pose = this.birdPose(T);
      c.carry.flame += 600 * ambientDt;
      while (c.carry.flame >= 1) {
        c.carry.flame--;
        const k = Math.random() < 0.5 ? -1 : 1,
          wing = Math.random() < 0.7;
        const [lx, ly] = wing ? wingTip(k, pose.flap, T) : [rr(-20, 20), rr(40, 280)];
        const [x, y] = birdPoint(pose, wing ? lx * rr(0.5, 1) : lx, wing ? ly * rr(0.6, 1) : ly);
        this.em({
          x,
          y,
          vx: rr(-50, 50),
          vy: rr(-40, 90),
          drag: 1.5,
          life: rr(0.25, 0.5),
          size: rr(4, 8),
          sizeEnd: 1.5,
          a: 0.9,
          ...this.th.sp,
          kind: PK.Ember,
        });
        if (Math.random() < 0.3)
          this.em({
            x,
            y: y - 10,
            vx: rr(-30, 30),
            vy: rr(-120, -50),
            drag: 0.8,
            life: rr(0.5, 0.8),
            size: rr(14, 22),
            sizeEnd: rr(30, 46),
            a: 0.5,
            r: 0.95,
            g: 0.26,
            b: 0.04,
            r1: 0.3,
            g1: 0.09,
            b1: 0.04,
            kind: PK.SmokeShape,
          });
      }
    }
    // 朱雀尾：边缘冒火星，尾端散成黑烟
    if (c.color === 'red' && T >= 1.3 && T < Math.min(c.fade0, c.finishAt)) {
      const pose = this.birdPose(T);
      c.carry.tail += 260 * ambientDt;
      while (c.carry.tail >= 1) {
        c.carry.tail--;
        const s2 = rr(0.2, 1),
          [x, y] = tailPoint(pose, Math.floor(Math.random() * 3), s2);
        if (s2 < 0.85)
          this.em({
            x: x + rr(-10, 10),
            y,
            vx: rr(-60, 60),
            vy: rr(-60, 40),
            drag: 2,
            life: rr(0.25, 0.5),
            size: 3.5,
            ...this.th.sp,
            kind: PK.Spark,
          });
        else
          this.em({
            x,
            y,
            vx: rr(-30, 30),
            vy: rr(20, 90),
            drag: 1,
            life: rr(0.5, 0.8),
            size: rr(16, 24),
            sizeEnd: rr(36, 52),
            a: 0.45,
            r: 0.95,
            g: 0.26,
            b: 0.04,
            r1: 0.3,
            g1: 0.09,
            b1: 0.04,
            kind: PK.SmokeShape,
          });
      }
    }
    // 青龙与八卦圈的火花（水光碎沫、电火花）
    if (c.color !== 'red' && T >= 1.0 && T < Math.min(c.fade0 + 0.2, c.finishAt)) {
      const fp = this.formPose(T);
      c.carry.flame += (c.color === 'blue' ? 520 : 380) * ambientDt;
      while (c.carry.flame >= 1) {
        c.carry.flame--;
        let x: number, y: number;
        if (c.color === 'blue') {
          [x, y] = T < BURST ? [fp.cx + rr(-40, 40), fp.cy + rr(-40, 40)]
            : this.dragonSpine(fp).pts[Math.floor(Math.random() * SPINE_N)];
        } else {
          const k = Math.floor(Math.random() * 8);
          [x, y] = guaPos(fp, k, rr(-0.2, 0.2) * fp.R);
        }
        const ve = c.color === 'blue' ? 60 : 160;
        this.em({
          x: x + rr(-8, 8),
          y: y + rr(-8, 8),
          vx: rr(-ve, ve),
          vy: rr(-ve, ve * 0.4),
          drag: 2,
          life: rr(0.2, 0.45),
          size: c.color === 'blue' ? rr(3, 6) : 3.5,
          ...(Math.random() < 0.3 ? this.th.spW : this.th.sp),
          kind: PK.Spark,
        });
      }
    }
    // 火墙（青为激流飞沫）：沿朱雀 / 青龙途经之处升起
    if (c.color !== 'purple' && T >= RELEASE && T < c.wall0) {
      const headY = c.color === 'red' ? this.birdPose(T).cy : this.dragonHead(T, ...this.formCenter())[1];
      const n = Math.round(12 * Math.min(1, dt * 60));
      for (let k = 0; k < n; k++) {
        const y = headY + rr(-10, Math.max(40, c.anchor[1] - headY + 40));
        this.em({
          x: rr(0, PLAY_W),
          y,
          vx: rr(-30, 30),
          vy: rr(-200, -80),
          drag: 1,
          life: rr(0.3, 0.55),
          size: c.color === 'red' ? rr(4, 8) : rr(6, 12),
          sizeEnd: 2,
          a: c.color === 'red' ? 0.9 : 0.6,
          ...(c.color === 'red' ? this.th.sp : this.th.fl),
          kind: c.color === 'red' ? PK.Ember : PK.Dot,
        });
      }
    }
    // 神兽飞过的路线留下火迹／水流，粒子停留约 1 秒，几趟的路线叠在屏上
    if ((c.color === 'red' || c.color === 'blue') && c.route && T >= RELEASE && T <= RELEASE + c.route.total + 0.02) {
      const q = c.route.at(T - RELEASE),
        last = c.lastPos ?? [q.x, q.y],
        dist = Math.hypot(q.x - last[0], q.y - last[1]),
        n = Math.min(60, Math.ceil(dist / 22)),
        spread = c.color === 'red' ? 70 * this.bodyScale : 38 * this.bodyScale;
      for (let k = 1; k <= n; k++) {
        const f = k / n,
          x = last[0] + (q.x - last[0]) * f,
          y = last[1] + (q.y - last[1]) * f;
        if (c.color === 'red') {
          // 火烟：朱红偏橙的烟芯向暗红、焦褐过渡，再加少量发光余烬
          this.em({
            x: x + rr(-spread, spread),
            y: y + rr(-spread, spread) * 0.5,
            vx: rr(-30, 30),
            vy: rr(-60, -10),
            drag: 1.2,
            life: rr(0.8, 1.2),
            size: rr(26, 40) * this.bodyScale,
            sizeEnd: rr(50, 76) * this.bodyScale,
            a: 1,
            r: 0.7,
            g: 0.1,
            b: 0.02,
            r1: 0.22,
            g1: 0.04,
            b1: 0.02,
            kind: PK.SmokeShape,
          });
          this.em({
            x: x + rr(-spread, spread),
            y: y + rr(-spread, spread) * 0.5,
            vx: rr(-40, 40),
            vy: rr(-90, -20),
            drag: 0.8,
            life: rr(0.8, 1.3),
            size: rr(3, 6),
            ...this.th.sp,
            kind: PK.Ember,
          });
        } else {
          // 水流：青色光团与向外散开的水环
          // 漩涡段不再放光团，避免叠成大圆盘
          const coil = !!c.attacks[3] && T >= c.attacks[3].start;
          if (!coil)
            this.em({
              x: x + rr(-spread, spread),
              y: y + rr(-spread, spread) * 0.5,
              vx: rr(-20, 20),
              vy: rr(-20, 20),
              drag: 1,
              life: rr(0.8, 1.1),
              size: rr(60, 100) * this.bodyScale,
              sizeEnd: 30,
              r: 0.1,
              g: 0.7,
              b: 1.0,
              a: 0.35,
              kind: PK.Dot,
            });
          if (k % 2 && !coil && !reduced)
            this.em({
              x: x + rr(-spread, spread),
              y,
              life: 0.58,
              size: 15,
              sizeEnd: 88,
              r: 0.3,
              g: 1.4,
              b: 2,
              a: 0.32,
              kind: PK.Ring,
            });
        }
      }
      c.lastPos = [q.x, q.y];
    }
    // 朱 3 级火羽雨：凤炸开后火羽从上方落满全屏
    if (c.rainAt > 0 && T >= c.rainAt && T < c.finishAt + 0.1) {
      c.carry.tail += 90 * ambientDt;
      while (c.carry.tail >= 1) {
        c.carry.tail--;
        this.em({
          x: rr(0, PLAY_W),
          y: rr(-60, 500),
          vx: rr(-30, 30),
          vy: rr(260, 520),
          drag: 0.3,
          life: rr(0.6, 1),
          size: rr(5, 8),
          sizeEnd: 2,
          ...this.th.sp,
          kind: PK.Ember,
        });
        this.em({
          x: rr(0, PLAY_W),
          y: rr(-60, 500),
          vx: 0,
          vy: rr(500, 800),
          drag: 0.3,
          life: rr(0.3, 0.5),
          size: 4,
          ...this.th.sp,
          kind: PK.Spark,
        });
      }
    }
    // 着火的敌机
    for (const [e, until] of c.burning) {
      if (e.dead || T > until) {
        c.burning.delete(e);
        continue;
      }
      this.em({
        x: e.x + rr(-e.radius, e.radius) * 0.7,
        y: e.y + rr(-e.radius, e.radius * 0.3),
        vx: rr(-20, 20),
        vy: rr(-140, -60),
        drag: 1,
        life: 0.4,
        size: rr(12, 22),
        sizeEnd: 3,
        a: c.color === 'red' ? 0.7 : 0.5,
        ...this.th.fl,
        kind: c.color === 'red' ? PK.Flame : PK.Dot,
      });
    }
  }

  /** 全屏墨浪按 2.6 秒基准，从起手（0.15s）起算；墨浪自下而上扫 55% 行程。 */
  private wave(dt: number): void {
    const w = this.w,
      c = this.cast!;
    const T = c.age,
      u = (T - WAVE0) / V1_DUR;
    if (u < 0) return;
    const waveY = PLAY_H + 80 - Math.min(1, u / 0.55) * (PLAY_H + 300);
    if (u < 0.6) {
      const compact = w.brush.reducedMotion || this.degraded;
      const cols = compact ? 5 : 9;
      for (let i = 0; i < cols; i++) {
        const x = (i + 0.5) * (PLAY_W / cols) + (Math.random() - 0.5) * 60;
        w.r.fluid.splat({ x, y: waveY, r: compact ? 72 : 55, vx: (Math.random() - 0.5) * 300, vy: -1100, ink: this.th.waveInk });
      }
      const n = Math.round((compact ? 6 : 14 * w.fx.density) * Math.min(1, dt * 60));
      for (let i = 0; i < n; i++) {
        const x = Math.random() * PLAY_W;
        this.em({
          x,
          y: waveY + Math.random() * 60,
          vx: (Math.random() - 0.5) * 200,
          vy: -500 - Math.random() * 600,
          drag: 2,
          grav: 300,
          life: 1.2,
          size: 4 + Math.random() * 7,
          sizeEnd: 2,
          r: 0.02,
          g: 0.02,
          b: 0.02,
          a: 0.9,
          kind: PK.Ink,
        });
        this.waveFx(x, waveY);
      }
    }
    if (Math.floor((T - dt) * 10) !== Math.floor(T * 10)) w.clearBullets(true);
  }

  draw(): void {
    const c = this.cast,
      r = this.w.r;
    if (!c) {
      const aim = this.inkAim, link = this.strokeLink;
      if (aim && link) {
        const e = aim.target;
        drawStrokeLock(r.ribbonMid, link.color, e.x, e.y, e.radius, link.remaining,
          this.w.player.weapon === link.color, this.w.brush.reducedMotion);
      }
      return;
    }
    const T = c.age,
      S = r.spell,
      reduced = this.w.brush.reducedMotion;
    // 接上时留住原来的笔锋，随首字合拢，击中后向外洇开。
    const first = c.glyphs[0];
    if (c.guided && T < first.at + .14 && (c.landed[0] || this.w.targetable(c.guided))) {
      const t = T - first.at;
      const spread = reduced ? 0 : -20 * smoothstep(0, first.at, T) + 60 * smoothstep(0, .14, t);
      drawStrokeLock(r.ribbonMid, c.color, first.aim?.[0] ?? c.guided.x, first.aim?.[1] ?? c.guided.y,
        c.guided.radius + spread, 1, true, reduced, 1 - smoothstep(0, .14, t));
    }
    // 机身可能被神兽或横幅盖住。沿用慢飞的顶层机心，显示当前可以移动的位置。
    const player = this.w.player;
    if (!player.focus) {
      const mark = r.atlas.get('player_focus');
      const scale = player.hitR / mark.radius;
      r.top.push(mark, player.x, player.y, 0, scale, scale, 0, 0, 0, 2, 2, 2);
    }
    // 字与流体同层，抢先落下的首字也要在当帧绘出，避免积到下一帧叠影。
    r.fluidReal = T >= Math.min(WAVE0 - .1, first.at - DROP);
    // 压暗背景（只乘亮度，不去色），火焰才有深色底可以透出来
    r.mantraDim = 1 - 0.62 * smoothstep(0, 0.2, T) * (1 - smoothstep(1.9, 2.4, T));
    // 屏幕震动：落定瞬间按各字力度，随后衰减
    const since = T - c.shakeAt,
      amp = since < 0.4 && !reduced ? c.shakeAmp * Math.exp(-since * 22) : 0;
    r.mantraShake[0] = Math.cos(T * 137) * amp;
    r.mantraShake[1] = Math.sin(T * 173) * amp;
    // 墨色暗角：只压暗，保留颜色
    S.vignette =
      0.7 * (T < 0.15 ? Ease.outCubic(T / 0.15) : 1) * (T > RELEASE ? 1 - clamp((T - RELEASE) / 0.5, 0, 1) : 1);
    // 立绘笔触
    if (T >= 0.05 && T < 0.9) {
      S.stroke = {
        head: (PLAY_W + 300) * outQuart(clamp((T - 0.05) / 0.12, 0, 1)) - 140,
        exit: clamp((T - 0.7) / 0.2, 0, 1),
        alpha: 1,
        slide: -20 * clamp((T - 0.05) / 0.85, 0, 1),
      };
    }
    // 字
    const col = c.color,
      pose = this.birdPose(T),
      lv = c.level,
      fp = col === 'red' ? null : this.formPose(T);
    for (let i = 0; i < 5; i++) {
      const { at, origin, aim, span, arc } = c.glyphs[i];
      if (T < at - DROP) continue;
      const base = i === 4 ? GLYPH_LAST : GLYPH;
      const u = clamp((T - (at - DROP)) / DROP, 0, 1);
      const entry = reduced ? 1 : 1.86;
      let size = base * (u < 1 ? entry + (1 - entry) * backOut(u) : 1);
      let alpha = u < 1 ? Math.min(1, u * 2.5) : 1;
      if (u >= 1) size *= 1 + 0.07 * Math.exp(-(T - at) * 25);
      if (aim) drawSealStrike(r.ribbonMid, col, i, origin, aim, span, T - at, reduced);
      if (aim && arc && T < at + .18) {
        const a = 1 - smoothstep(.03, .18, T - at);
        if (reduced || this.degraded) r.ribbonMid.line(...aim, ...arc, 5, RS.Glow, 1.5, .4, 2.5, a);
        else drawThunder(r.ribbonMid, arc[0], arc[1], i + 1, T, a, aim);
      }
      let [x, y] = origin;
      let dx = 0,
        dy = -1,
        stretch = 1,
        spread = 0,
        flash = 0;
      const heat = 0.1 + 0.13 * lv + (T >= CHARGE ? 0.3 : 0);
      if (T >= FLY0[i]) {
        const g = this.glyphNow(i, T);
        x = g.x;
        y = g.y;
        dx = g.dx;
        dy = g.dy;
        stretch = 1 + 1.5 * Math.sin(Math.PI * g.fly);
        spread = 0.35 * Math.sin(Math.PI * g.fly) ** 2;
        if (i === 4) {
          size = base * (col === 'red' ? (pose.sx + pose.sy) / 2 : 0.9) * (1 - 0.15 * Math.sin(Math.PI * g.fly));
          // 敕字收在召唤中心，避免明亮的大字挡住新展开的凤胸或龙首。
          const dissolve = col === 'purple' ? smoothstep(1.22, 1.4, T) : smoothstep(BURST, RELEASE, T);
          size *= 1 - .68 * dissolve;
          alpha *= 1 - dissolve;
          flash = reduced ? 0 : Math.sin(Math.PI * dissolve) * .8;
        } else {
          size = base * (1 - 0.35 * g.fly);
          alpha = g.fly >= 1 ? clamp(1 - (T - FLY0[i] - FLY[i]) / 0.1, 0, 1) : 1;
        }
      }
      if (alpha > 0.01) S.addGlyph({ cell: i, x, y, size, dx, dy, stretch, alpha, heat, flash, spread });
      // 结印：字后拖火焰丝带
      const tr = c.trail[i];
      if (tr.length > 2 && T >= FLY0[i]) {
        drawGlyphTrail(r.ribbonMid, col, tr, T, size / base, alpha, reduced || this.degraded);
      }
    }
    // 火墙（蓝为水幕）只跟着第一趟向上的神兽
    const wallA = T >= RELEASE ? 1 - smoothstep(c.wall0, c.wall0 + 0.3, T) : 0;
    if (col === 'red') {
      const bird = this.birdPose(T);
      this.drawPhoenix(S.sprites, bird);
      if (wallA > 0.01) {
        S.wall = { head: bird.cy - 100 * bird.sy, len: 130, alpha: wallA };
        S.sprites.add({
          tex: 'zhu-wall',
          x: c.anchor[0],
          y: bird.cy - 100 * bird.sy + 70,
          w: PLAY_W,
          h: 220,
          alpha: 0.9 * wallA,
          scroll: T * 0.15,
          wob: 0.015,
        });
      }
    } else if (col === 'blue') {
      this.drawDragonSprite(S.sprites, fp!);
      if (c.route && T >= RELEASE) {
        const head = c.route.at(T - RELEASE);
        const hy = this.dragonHead(T, fp!.cx, fp!.cy);
        const up = clamp(Math.cos(head.h) * 3, 0, 1) * wallA;
        if (up > 0.01) S.wall = { head: hy[1] - 40, len: 210, alpha: up, sweep: (T - RELEASE) * 9 };
        // 3 级漩涡：水环在屏幕中心转紧
        const v = c.attacks[3];
        if (v && T >= v.start) {
          const u = clamp((T - v.start) / (v.end - v.start), 0, 1),
            fade = 1 - smoothstep(c.fade0, c.fade0 + 0.25, T);
          drawWhirlpool(r.ribbonMid, PLAY_W / 2, 600, T, u, fade);
        }
      }
    } else {
      this.drawGuaSprites(S.sprites, fp!);
      // 天雷：普通轮八个卦位依次落；3 级第五轮是竖贯屏幕的雷柱，分出枝雷
      if (c.struck) {
        if (c.pillar) {
          const dt2 = T - c.strikeAt,
            a = dt2 < 0.12 ? 1 : 1 - clamp((dt2 - 0.12) / 0.35, 0, 1) ** 1.6;
          const { x: px, y: py } = c.pillar;
          S.sprites.add({
            tex: 'purple-bolt',
            x: px,
            y: py + 20,
            w: 560,
            h: py + 160,
            ax: 0.5,
            ay: 1,
            alpha: a,
            glow: 0.5,
            wob: 0.01,
            top: true,
          });
          if (!reduced) drawThunder(r.ribbonMid, px, py, 20, T, a * 0.7);
          c.strikePts.forEach(([x, y], k) => {
            const oy = clamp(y, 140, py - 60),
              len = Math.hypot(px - x, oy - y);
            S.sprites.add({
              tex: 'purple-bolt',
              x,
              y,
              w: 150,
              h: len,
              ax: 0.5,
              ay: 1,
              rot: Math.atan2(px - x, -(oy - y)),
              alpha: a,
              glow: 0.3,
              wob: 0.01,
              seed: k,
              top: true,
            });
          });
        } else
          c.strikePts.forEach(([x, y], k) => {
            const dt2 = T - this.litAt(c, k),
              a = dt2 >= 0 && dt2 < 0.28 ? 1 - Math.pow(dt2 / 0.28, 1.6) : 0;
            if (a <= 0) return;
            S.sprites.add({
              tex: 'purple-bolt',
              x,
              y: y + 20,
              w: c.finished ? 340 : 190,
              h: y + 100,
              ax: 0.5,
              ay: 1,
              alpha: a,
              glow: 0.3,
              wob: 0.01,
              seed: k,
              top: true,
            });
            if (!reduced && !this.degraded) {
              const from = !c.finished && c.strikePts.length <= 4 ? guaPos(fp!, k) : undefined;
              drawThunder(r.ribbonMid, x, y, k + 1, T, a * .6, from);
            }
          });
      }
    }
  }
}

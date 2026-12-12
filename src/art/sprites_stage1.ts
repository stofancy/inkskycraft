import { SERPENT_SPRITES, SPARROW_SPRITES } from './sprites_dawn';
import type { SpriteDef } from './types';
import { PAL, brushStroke, inkOutline, glowDot, symmetric, pathFrom } from './style';
import type { Pt } from './style';
import {
  plate, line, groove, dots, ellipsePath, neonLine, neonSeamDraw, bevel, litFill, bboxOf, orb, softShadow,
} from './b1_helpers';

const NEON = PAL.neonCyan;
const M = PAL.neonMagenta;

/** 纸面折面：三色明暗 + 纤维 + 墨边。 */
function facet(ctx: CanvasRenderingContext2D, pts: Pt[], light: string, base: string, dark: string, seed: number, ew = 0.85): Path2D {
  const p = pathFrom(pts, true, false);
  litFill(ctx, p, bboxOf(pts), light, base, dark, { seed, blots: 2, blotColor: 'rgba(90,70,40,0.14)', wear: 'rgba(120,100,70,0.55)', wearN: 8 });
  inkOutline(ctx, p, ew, PAL.ink, seed + 5);
  return p;
}
const PL = '#fbf3df', PB = PAL.paper, PD = PAL.paper2, PDD = PAL.paper3;

// ================= 纸鹤 52x48 =================
function craneDraw(ctx: CanvasRenderingContext2D, f: number): void {
  const up = f === 1;
  const r0: Pt = [-3, -8], r1: Pt = [-3, 4];
  const front: Pt = up ? [-11, -13] : [-13, -14];
  const tip: Pt = up ? [-20, -16] : [-25, -2];
  const back: Pt = up ? [-10, 4] : [-12, 10];
  const wing = (sg: number, lit: boolean) => {
    ctx.save(); ctx.scale(sg, 1);
    const m = (p: Pt): Pt => [p[0], p[1]];
    softShadow(ctx, pathFrom([m(r0), m(front), m(tip), m(back), m(r1)]), -sg * 1.2, 2, 0.25);
    facet(ctx, [m(r0), m(front), m(tip)], lit ? PL : PB, lit ? PB : PD, lit ? PD : PDD, 11 + f);
    facet(ctx, [m(r0), m(tip), m(back), m(r1)], lit ? PB : PD, lit ? PD : PDD, lit ? PDD : '#9a8b6c', 14 + f);
    // 折痕
    line(ctx, [m(r1), [(tip[0] + r1[0]) / 2 - 1, (tip[1] + r1[1]) / 2 + 1]], 'rgba(60,44,28,0.55)', 0.7);
    line(ctx, [[r0[0] - 3, r0[1] + 1], [front[0] * 0.75, front[1] * 0.4 + 3]], 'rgba(60,44,28,0.4)', 0.6);
    // 翼尖墨染
    brushStroke(ctx, [[tip[0] * 0.8 + 1, tip[1] * 0.8 - 1], tip], 2.4, 0.5, PAL.ink, { seed: 4 + f, jitter: 0.15, dry: 0.2 });
    brushStroke(ctx, [[tip[0] * 0.66, tip[1] * 0.66 + 2.5], [tip[0] * 0.92, tip[1] * 0.92 + 2]], 2.4, 0.5, PAL.ink3, { seed: 8 + f, jitter: 0.2 });
    // 蚀纹：霓虹裂
    neonSeamDraw(ctx, [[tip[0] * 0.5, tip[1] * 0.5 + 1], [tip[0] * 0.62 + 1, tip[1] * 0.62 + 3.6], [tip[0] * 0.7, tip[1] * 0.7 + 3]], NEON, 0.5);
    ctx.restore();
  };
  wing(-1, false);
  wing(1, true);
  // 尾
  facet(ctx, [[-2.8, -10], [0, -23], [0, -10]], PB, PD, PDD, 21);
  facet(ctx, [[2.8, -10], [0, -23], [0, -10]], PD, PDD, '#9a8b6c', 22);
  // 颈
  facet(ctx, [[-2.4, 6], [0, 6], [0, 19], [-1.1, 19]], PB, PD, PDD, 23);
  facet(ctx, [[2.4, 6], [0, 6], [0, 19], [1.1, 19]], PD, PDD, '#9a8b6c', 24);
  // 身体
  facet(ctx, [[0, -14], [-7, -3], [0, 12]], PL, PB, PD, 25);
  facet(ctx, [[0, -14], [7, -3], [0, 12]], PD, PDD, '#9a8b6c', 26);
  line(ctx, [[-7, -3], [0, 3], [7, -3]], 'rgba(60,44,28,0.55)', 0.7);
  line(ctx, [[-3.6, -8], [-3.6, 2]], 'rgba(255,255,255,0.4)', 0.6);
  // 头与喙
  facet(ctx, [[-3.2, 16], [3.2, 16], [0, 22.4]], PB, PD, PDD, 27, 1.1);
  const beak = pathFrom([[-1, 19.5], [1, 19.5], [0, 23.6]]);
  ctx.fillStyle = PAL.ink; ctx.fill(beak);
  // 眼
  for (const sg of [-1, 1]) { ctx.fillStyle = '#062a30'; ctx.beginPath(); ctx.arc(sg * 1.7, 17.4, 1.1, 0, 7); ctx.fill(); ctx.fillStyle = NEON; ctx.beginPath(); ctx.arc(sg * 1.7, 17.3, 0.7, 0, 7); ctx.fill(); }
  // 朱印小点：额头
  ctx.fillStyle = PAL.cinnabar2; ctx.beginPath(); ctx.arc(0, -2, 1.1, 0, 7); ctx.fill();
}
function craneGlow(ctx: CanvasRenderingContext2D, f: number): void {
  const up = f === 1;
  const tip: Pt = up ? [-20, -16] : [-25, -2];
  for (const sg of [-1, 1]) {
    glowDot(ctx, sg * 1.7, 17.4, 2.2, NEON, 0.35);
    neonLine(ctx, [[sg * tip[0] * 0.5, tip[1] * 0.5 + 1], [sg * (tip[0] * 0.62 + 1), tip[1] * 0.62 + 3.6], [sg * tip[0] * 0.7, tip[1] * 0.7 + 3]], NEON, 0.6);
  }
}
const crane: SpriteDef = { id: 'e_crane', w: 52, h: 48, frames: 2, radius: 10, draw: craneDraw, glow: craneGlow, anchors: { muzzle: [0, 20] } };

// ================= 风筝 68x64 =================
const KITE_TOP: Pt = [0, -28], KITE_L: Pt = [-31, -5], KITE_R: Pt = [31, -5], KITE_B: Pt = [0, 29];
const kite: SpriteDef = {
  id: 'e_kite', w: 68, h: 64, radius: 14, anchors: { muzzle: [0, 28], gunL: [-24, -4], gunR: [24, -4], core: [0, -5] },
  draw(ctx) {
    const c: Pt = [0, -5];
    const quad = (a: Pt, b: Pt, light: string, base: string, dark: string, seed: number) => {
      // 略内凹的蒙纸面
      const mid1: Pt = [(a[0] + b[0]) / 2 * 0.94 + c[0] * 0.06, (a[1] + b[1]) / 2 * 0.94 + c[1] * 0.06];
      const p = pathFrom([c, a, mid1, b], true, false);
      litFill(ctx, p, bboxOf([c, a, b]), light, base, dark, { seed, blots: 3, blotColor: 'rgba(90,70,40,0.15)', wear: 'rgba(120,100,70,0.6)', wearN: 14 });
      return p;
    };
    // 纸面四象限
    softShadow(ctx, pathFrom([KITE_TOP, KITE_L, KITE_B, KITE_R]), 1.5, 2.4, 0.3);
    const q1 = quad(KITE_TOP, KITE_L, PL, PB, PD, 41);
    const q2 = quad(KITE_TOP, KITE_R, PB, PD, PDD, 42);
    const q3 = quad(KITE_B, KITE_L, PB, PD, PDD, 43);
    const q4 = quad(KITE_B, KITE_R, PD, PDD, '#8a7b5c', 44);
    // 水墨山水/云纹（每面一个）
    const inkPatch = (p: Path2D, fn: () => void) => { ctx.save(); ctx.clip(p); fn(); ctx.restore(); };
    inkPatch(q1, () => { brushStroke(ctx, [[-26, -4], [-20, -14], [-13, -6], [-7, -18]], 5, 1, 'rgba(42,36,31,0.55)', { seed: 3, dry: 0.5 }); brushStroke(ctx, [[-24, -10], [-15, -12]], 2, 1, PAL.ink3, { seed: 4 }); });
    inkPatch(q2, () => { brushStroke(ctx, [[8, -22], [16, -12], [24, -16], [28, -6]], 4.5, 1, 'rgba(42,36,31,0.5)', { seed: 5, dry: 0.5 }); });
    inkPatch(q3, () => { brushStroke(ctx, [[-24, 4], [-14, 10], [-10, 18], [-3, 24]], 5, 1, 'rgba(42,36,31,0.6)', { seed: 6, dry: 0.4 }); });
    inkPatch(q4, () => { brushStroke(ctx, [[22, 6], [14, 12], [8, 20]], 5, 1, 'rgba(42,36,31,0.55)', { seed: 7, dry: 0.5 }); ctx.fillStyle = PAL.cinnabar2; ctx.beginPath(); ctx.arc(14, 5, 2, 0, 7); ctx.fill(); });
    // 蚀：破损（缺口 + 霓虹缝）
    // 骨架：外框（铜）
    const frame = pathFrom([KITE_TOP, KITE_L, KITE_B, KITE_R], true, false);
    ctx.save(); ctx.lineJoin = 'round'; ctx.lineCap = 'round';
    ctx.strokeStyle = PAL.ink; ctx.lineWidth = 4.4; ctx.stroke(frame);
    ctx.strokeStyle = PAL.bronze; ctx.lineWidth = 2.8; ctx.stroke(frame);
    ctx.translate(-0.5, -0.5); ctx.strokeStyle = '#c9a26a'; ctx.lineWidth = 0.9; ctx.stroke(frame); ctx.restore();
    // 十字骨
    for (const [a, b] of [[KITE_TOP, KITE_B], [KITE_L, KITE_R]] as [Pt, Pt][]) {
      line(ctx, [a, b], PAL.ink, 3.6);
      line(ctx, [a, b], '#8a6a44', 2.2);
      line(ctx, [[a[0] - 0.4, a[1] - 0.4], [b[0] - 0.4, b[1] - 0.4]], 'rgba(255,225,170,0.55)', 0.7);
    }
    // 骨架接缝铆钉 + 霓虹缝（沿内侧）
    for (const [a, b] of [[KITE_TOP, KITE_L], [KITE_TOP, KITE_R], [KITE_B, KITE_L], [KITE_B, KITE_R]] as [Pt, Pt][]) {
      const m0: Pt = [a[0] + (b[0] - a[0]) * 0.28, a[1] + (b[1] - a[1]) * 0.28], m1: Pt = [a[0] + (b[0] - a[0]) * 0.62, a[1] + (b[1] - a[1]) * 0.62];
      const off = (p: Pt): Pt => [p[0] + (c[0] - p[0]) * 0.13, p[1] + (c[1] - p[1]) * 0.13];
      neonSeamDraw(ctx, [off(m0), off(m1)], M, 0.7);
    }
    dots(ctx, [[0, -20], [0, 12], [-22, -5], [22, -5], [0, 22], [0, -26]], 1, '#a07a48');
    // 端部灯座（四角铜帽）
    for (const p of [KITE_TOP, KITE_L, KITE_R, KITE_B]) { orb(ctx, p[0] * 0.97, p[1] * 0.97, 2.6, '#c9a26a', PAL.bronze2, PAL.ink); }
    // 中心毂：铜盘 + 铜绿环 + 霓虹核
    const hub = ellipsePath(0, -5, 8.6, 8.6);
    litFill(ctx, hub, [-9, -14, 18, 18], '#c9a26a', PAL.bronze, PAL.bronze2, { seed: 2, blots: 0 });
    bevel(ctx, hub, 'rgba(255,240,205,0.6)', 'rgba(0,0,0,0.5)', 0.9, 1.4);
    inkOutline(ctx, hub, 1.8, PAL.ink, 47);
    const ring = ellipsePath(0, -5, 5.6, 5.6);
    ctx.save(); ctx.strokeStyle = PAL.verdigris2; ctx.lineWidth = 1.4; ctx.stroke(ring); ctx.restore();
    orb(ctx, 0, -5, 3.4, '#b6fbff', '#0d7f8c', '#031a1e');
    // 后端尾飘带（两条小缀）
    brushStroke(ctx, [[-2, -27], [-5, -30], [-3, -32]], 2.6, 0.8, PAL.cinnabar2, { seed: 9 });
    brushStroke(ctx, [[2, -27], [5, -30.5], [3, -32]], 2.6, 0.8, PAL.cinnabar2, { seed: 10 });
    // 机头炮口（下端）
    plate(ctx, [[-2.6, 24], [2.6, 24], [2.2, 30.4], [-2.2, 30.4]], { light: '#7a7f88', base: PAL.iron, dark: PAL.iron2, edgeW: 1.2, seed: 50 });
  },
  glow(ctx) {
    const c: Pt = [0, -5];
    for (const [a, b] of [[KITE_TOP, KITE_L], [KITE_TOP, KITE_R], [KITE_B, KITE_L], [KITE_B, KITE_R]] as [Pt, Pt][]) {
      const m0: Pt = [a[0] + (b[0] - a[0]) * 0.28, a[1] + (b[1] - a[1]) * 0.28], m1: Pt = [a[0] + (b[0] - a[0]) * 0.62, a[1] + (b[1] - a[1]) * 0.62];
      const off = (p: Pt): Pt => [p[0] + (c[0] - p[0]) * 0.13, p[1] + (c[1] - p[1]) * 0.13];
      neonLine(ctx, [off(m0), off(m1)], M, 0.9);
    }
    glowDot(ctx, 0, -5, 6, NEON, 0.12);
    for (const p of [KITE_L, KITE_R]) glowDot(ctx, p[0] * 0.97, p[1] * 0.97, 3.4, M, 0.3);
    glowDot(ctx, 0, 29.4, 3.4, M, 0.3);
  },
};

// ================= 铜龟 84x84 =================
function hexPts(cx: number, cy: number, r: number, rot = Math.PI / 6): Pt[] {
  return Array.from({ length: 6 }, (_, i) => { const a = rot + i * Math.PI / 3; return [cx + Math.cos(a) * r, cy + Math.sin(a) * r * 0.94] as Pt; });
}
const TURTLE_C: Pt = [0, -5];
const turtle: SpriteDef = {
  id: 'e_turtle', w: 84, h: 84, radius: 30, anchors: { turret: [0, -5], head: [0, 33] },
  draw(ctx) {
    const cx = TURTLE_C[0], cy = TURTLE_C[1];
    // 尾
    plate(ctx, [[-3, -30], [3, -30], [1.6, -40], [-1.6, -40]], { light: '#a08258', base: PAL.bronze, dark: PAL.bronze2, edgeW: 1.4, seed: 60 });
    // 四足履带舱
    for (const [sx, y] of [[-1, -20], [1, -20], [-1, 10], [1, 10]] as [number, number][]) {
      ctx.save(); ctx.scale(sx, 1);
      const pod = plate(ctx, [[22, y - 9], [34, y - 9], [36, y + 10], [21, y + 10]], { light: '#6a6e76', base: PAL.iron, dark: PAL.iron2, edgeW: 1.8, seed: 61 + y, wear: 'rgba(200,190,170,0.4)', wearN: 8, smooth: false });
      void pod;
      // 履带节
      for (let k = -7; k <= 8; k += 3) line(ctx, [[23.4, y + k], [34.6, y + k]], 'rgba(0,0,0,0.6)', 0.9);
      for (let k = -7; k <= 8; k += 3) line(ctx, [[23.4, y + k + 0.8], [34.6, y + k + 0.8]], 'rgba(220,210,190,0.18)', 0.5);
      // 连杆
      plate(ctx, [[15, y - 3], [23, y - 3], [23, y + 3], [15, y + 3]], { light: '#a08258', base: PAL.bronze2, dark: PAL.ink2, edgeW: 1.2, seed: 65 });
      ctx.restore();
    }
    // 头（朝下）
    plate(ctx, [[-4, 22], [4, 22], [7.4, 30], [5, 38], [0, 40], [-5, 38], [-7.4, 30]], { light: '#b39264', base: '#86694a', dark: PAL.bronze2, smooth: true, edgeW: 1.9, seed: 70, wear: 'rgba(240,210,160,0.5)', wearN: 8 });
    groove(ctx, [[-5, 29], [0, 31], [5, 29]], 0.8);
    for (const sg of [-1, 1]) {
      const eye = ellipsePath(sg * 3.6, 32.4, 1.7, 1.2, sg * 0.5);
      ctx.fillStyle = '#062a30'; ctx.fill(eye);
      ctx.fillStyle = NEON; ctx.beginPath(); ctx.ellipse(sg * 3.6, 32.4, 1, 0.7, sg * 0.5, 0, 7); ctx.fill();
    }
    // 龟甲：椭圆外壳
    const shell = ellipsePath(cx, cy, 27, 31);
    ctx.save(); ctx.translate(1.6, 2.4); ctx.globalAlpha = 0.4; ctx.fillStyle = '#000'; ctx.fill(shell); ctx.restore();
    litFill(ctx, shell, [cx - 27, cy - 31, 54, 62], '#a5875a', PAL.bronze, PAL.bronze2, { seed: 71, blots: 5, wear: 'rgba(240,215,170,0.45)', wearN: 30 });
    bevel(ctx, shell, 'rgba(255,240,205,0.5)', 'rgba(0,0,0,0.5)', 1.4, 2.4);
    inkOutline(ctx, shell, 2.6, PAL.ink, 72);
    // 缘甲一圈（小片）
    ctx.save(); ctx.clip(shell);
    for (let i = 0; i < 20; i++) {
      const a = i / 20 * Math.PI * 2;
      const x = cx + Math.cos(a) * 24.4, y = cy + Math.sin(a) * 28.4;
      const ang = a;
      ctx.save(); ctx.translate(x, y); ctx.rotate(ang);
      const sp = pathFrom([[-4, -3.4], [3.6, -3.4], [3.6, 3.4], [-4, 3.4]], true, false);
      const lightSide = Math.cos(a - Math.PI * 1.25) > 0;
      ctx.fillStyle = lightSide ? '#8a6c46' : PAL.bronze2; ctx.fill(sp);
      ctx.strokeStyle = 'rgba(10,6,4,0.75)'; ctx.lineWidth = 0.9; ctx.stroke(sp);
      ctx.restore();
    }
    ctx.restore();
    // 中央大六边形 + 一圈六边形（龟甲纹）
    const cells: { c: Pt; r: number; tone: number }[] = [{ c: [cx, cy], r: 10.4, tone: 0 }];
    for (let i = 0; i < 6; i++) { const a = -Math.PI / 2 + i * Math.PI / 3; cells.push({ c: [cx + Math.cos(a) * 17.8, cy + Math.sin(a) * 19.4], r: 8.2, tone: 1 + (i % 2) }); }
    for (const { c, r, tone } of cells) {
      const pts = hexPts(c[0], c[1], r);
      const [l, b, d] = tone === 0 ? ['#7fb3a3', PAL.verdigris, PAL.verdigris2] : tone === 1 ? ['#c4a274', '#8c6c48', PAL.bronze2] : ['#9a7d54', PAL.bronze, '#3a2c1c'];
      plate(ctx, pts, { light: l, base: b, dark: d, edgeW: 1.5, seed: 80 + Math.round(c[0] + c[1]), wear: 'rgba(240,225,190,0.5)', wearN: 8, edge: PAL.ink });
      // 六边形内圈纹
      const inner = pathFrom(hexPts(c[0], c[1], r * 0.58), true);
      ctx.save(); ctx.strokeStyle = 'rgba(10,6,4,0.45)'; ctx.lineWidth = 0.8; ctx.stroke(inner); ctx.restore();
    }
    // 中央炮塔座圈
    const ring = ellipsePath(cx, cy, 6.6, 6.6);
    ctx.save(); ctx.fillStyle = PAL.iron2; ctx.fill(ring); ctx.strokeStyle = PAL.ink; ctx.lineWidth = 1.4; ctx.stroke(ring); ctx.restore();
    // 铆钉
    dots(ctx, [[cx - 21, cy - 10], [cx + 21, cy - 10], [cx - 21, cy + 12], [cx + 21, cy + 12], [cx, cy - 27], [cx, cy + 27]], 1, '#c9a26a');
    // 龟甲接缝霓虹
    neonSeamDraw(ctx, [[cx - 9.4, cy + 22], [cx - 3, cy + 26.4]], M, 0.7);
    neonSeamDraw(ctx, [[cx + 9.4, cy + 22], [cx + 3, cy + 26.4]], M, 0.7);
  },
  glow(ctx) {
    const cx = TURTLE_C[0], cy = TURTLE_C[1];
    for (const sg of [-1, 1]) {
      glowDot(ctx, sg * 3.6, 32.4, 2.6, NEON, 0.4);
      neonLine(ctx, [[cx + sg * 9.4, cy + 22], [cx + sg * 3, cy + 26.4]], M, 0.8);
    }
    // 座圈霓虹环
    ctx.save(); ctx.globalCompositeOperation = 'lighter'; ctx.strokeStyle = 'rgba(63,244,255,0.5)'; ctx.lineWidth = 1; ctx.beginPath(); ctx.arc(cx, cy, 6.6, 0, 7); ctx.stroke(); ctx.restore();
  },
};

// ================= 龟背炮塔 40x48（绕中心旋转，炮管朝下） =================
const turtleGun: SpriteDef = {
  id: 'e_turtle_gun', w: 40, h: 48, radius: 12, anchors: { muzzle: [0, 23] },
  draw(ctx) {
    // 后座配重
    plate(ctx, [[-8, -19], [8, -19], [10, -11], [-10, -11]], { light: '#6a6e76', base: PAL.iron, dark: PAL.iron2, edgeW: 1.6, seed: 90, wear: 'rgba(200,190,170,0.4)', wearN: 8 });
    dots(ctx, [[-5.4, -16], [5.4, -16]], 0.9, '#a07a48');
    // 炮管
    plate(ctx, [[-4, 2], [4, 2], [4.4, 17], [-4.4, 17]], { light: '#a5875a', base: PAL.bronze, dark: PAL.bronze2, edgeW: 1.7, seed: 91, wear: 'rgba(240,215,170,0.5)', wearN: 10 });
    line(ctx, [[-2.2, 4], [-2.2, 16]], 'rgba(255,235,190,0.45)', 0.9);
    // 炮口箍与制退器
    plate(ctx, [[-6.4, 15.6], [6.4, 15.6], [7, 21], [-7, 21]], { light: '#7fb3a3', base: PAL.verdigris2, dark: '#1b3a33', edgeW: 1.6, seed: 92 });
    line(ctx, [[-6, 18.2], [6, 18.2]], 'rgba(0,0,0,0.6)', 0.8);
    plate(ctx, [[-4.8, 20.8], [4.8, 20.8], [3.4, 24], [-3.4, 24]], { light: '#59595f', base: PAL.iron2, dark: PAL.ink, edgeW: 1.3, seed: 93 });
    // 圆顶
    const dome = ellipsePath(0, -3, 14.4, 13.4);
    ctx.save(); ctx.translate(1, 1.6); ctx.globalAlpha = 0.4; ctx.fillStyle = '#000'; ctx.fill(dome); ctx.restore();
    const g = ctx.createRadialGradient(-5, -9, 1, 0, -3, 17);
    g.addColorStop(0, '#d0ae7c'); g.addColorStop(0.45, PAL.bronze); g.addColorStop(1, PAL.bronze2);
    ctx.fillStyle = g; ctx.fill(dome);
    inkOutline(ctx, dome, 2.2, PAL.ink, 94);
    // 龟纹面板
    for (let i = 0; i < 6; i++) {
      const a = i * Math.PI / 3 + Math.PI / 6;
      line(ctx, [[Math.cos(a) * 5, -3 + Math.sin(a) * 5], [Math.cos(a) * 13, -3 + Math.sin(a) * 12.4]], 'rgba(10,6,4,0.6)', 0.9);
    }
    const hx = plate(ctx, hexPts(0, -3, 6.2), { light: '#7fb3a3', base: PAL.verdigris, dark: PAL.verdigris2, edgeW: 1.4, seed: 95, edge: PAL.ink });
    void hx;
    orb(ctx, 0, -3, 2.3, '#ffd0ef', '#a01a78', '#2a0620');
    dots(ctx, [[-10, -3], [10, -3], [0, -12], [0, 6.4]], 0.9, '#c9a26a');
    // 侧霓虹缝
    neonSeamDraw(ctx, [[-10.6, 2.4], [-7.4, 5.6]], M, 0.7);
    neonSeamDraw(ctx, [[10.6, 2.4], [7.4, 5.6]], M, 0.7);
  },
  glow(ctx) {
    glowDot(ctx, 0, -3, 5, M, 0.25);
    for (const sg of [-1, 1]) neonLine(ctx, [[sg * 10.6, 2.4], [sg * 7.4, 5.6]], M, 0.8);
    glowDot(ctx, 0, 23.4, 3.6, M, 0.3);
  },
};

// ================= 飞行战车 130x120 =================
function rotor(ctx: CanvasRenderingContext2D, cx: number, cy: number, R: number, seed: number): void {
  // 动态模糊盘
  const disc = ellipsePath(cx, cy, R, R);
  ctx.save(); ctx.translate(1, 1.6); ctx.globalAlpha = 0.3; ctx.fillStyle = '#000'; ctx.fill(disc); ctx.restore();
  const g = ctx.createRadialGradient(cx - R * 0.3, cy - R * 0.3, R * 0.2, cx, cy, R);
  g.addColorStop(0, 'rgba(160,130,90,0.55)'); g.addColorStop(1, 'rgba(60,44,28,0.62)');
  ctx.fillStyle = g; ctx.fill(disc);
  // 车轮辐条（铜）
  ctx.save(); ctx.lineCap = 'round';
  for (let i = 0; i < 10; i++) {
    const a = i * Math.PI / 5 + seed;
    ctx.strokeStyle = PAL.ink; ctx.lineWidth = 3.4;
    ctx.beginPath(); ctx.moveTo(cx + Math.cos(a) * R * 0.28, cy + Math.sin(a) * R * 0.28); ctx.lineTo(cx + Math.cos(a) * R * 0.9, cy + Math.sin(a) * R * 0.9); ctx.stroke();
    ctx.strokeStyle = i % 2 ? '#8c6c48' : '#c4a274'; ctx.lineWidth = 2;
    ctx.beginPath(); ctx.moveTo(cx + Math.cos(a) * R * 0.28, cy + Math.sin(a) * R * 0.28); ctx.lineTo(cx + Math.cos(a) * R * 0.9, cy + Math.sin(a) * R * 0.9); ctx.stroke();
  }
  ctx.restore();
  // 轮辋
  ctx.save();
  ctx.strokeStyle = PAL.ink; ctx.lineWidth = 5.6; ctx.stroke(disc);
  ctx.strokeStyle = PAL.bronze; ctx.lineWidth = 3.6; ctx.stroke(disc);
  ctx.strokeStyle = '#c4a274'; ctx.lineWidth = 1; ctx.translate(-0.6, -0.6); ctx.stroke(disc);
  ctx.restore();
  // 旋转虚影（半透明扇面刀片）
  ctx.save(); ctx.globalAlpha = 0.5; ctx.strokeStyle = 'rgba(230,215,180,0.5)'; ctx.lineWidth = 0.9;
  ctx.beginPath(); ctx.arc(cx, cy, R * 0.7, 0.3, 1.8); ctx.stroke(); ctx.beginPath(); ctx.arc(cx, cy, R * 0.55, 3.4, 4.9); ctx.stroke();
  ctx.restore();
  // 轮毂
  const hub = ellipsePath(cx, cy, R * 0.3, R * 0.3);
  litFill(ctx, hub, [cx - R * 0.3, cy - R * 0.3, R * 0.6, R * 0.6], '#7fb3a3', PAL.verdigris, PAL.verdigris2, { seed: 5, blots: 0 });
  bevel(ctx, hub, 'rgba(255,255,255,0.5)', 'rgba(0,0,0,0.5)', 0.8, 1.2);
  inkOutline(ctx, hub, 1.6, PAL.ink, 4);
  orb(ctx, cx, cy, R * 0.14, '#ffd0ef', '#a01a78', '#2a0620');
}
const CH_WX = 40, CH_WY = -6, CH_R = 21;
const chariot: SpriteDef = {
  id: 'e_chariot', w: 130, h: 120, radius: 34, anchors: { gunL: [-22, 40], gunR: [22, 40], bay: [0, 22], wheelL: [-CH_WX, CH_WY], wheelR: [CH_WX, CH_WY] },
  draw(ctx) {
    // 尾部平衡翼
    plate(ctx, [[-30, -48], [-12, -44], [-12, -36], [-34, -38]], { light: '#a5875a', base: PAL.bronze, dark: PAL.bronze2, edgeW: 1.6, seed: 100, wear: 'rgba(240,215,170,0.4)', wearN: 8 });
    plate(ctx, [[30, -48], [12, -44], [12, -36], [34, -38]], { light: '#a5875a', base: PAL.bronze, dark: PAL.bronze2, edgeW: 1.6, seed: 101 });
    // 车轴
    plate(ctx, [[-CH_WX, CH_WY - 3.2], [CH_WX, CH_WY - 3.2], [CH_WX, CH_WY + 3.2], [-CH_WX, CH_WY + 3.2]], { light: '#6a6e76', base: PAL.iron, dark: PAL.iron2, edgeW: 1.6, seed: 102 });
    // 车轮（旋翼）
    rotor(ctx, -CH_WX, CH_WY, CH_R, 0.2);
    rotor(ctx, CH_WX, CH_WY, CH_R, 0.5);
    // 车厢主体（俯视：船形）
    const hull: Pt[] = symmetric([[-6, -52], [-16, -46], [-21, -30], [-23, -6], [-22, 18], [-18, 36], [-11, 48], [-4, 54]]);
    const hp = plate(ctx, hull, { light: '#c4a274', base: '#86694a', dark: PAL.bronze2, smooth: true, edgeW: 2.4, seed: 103, wear: 'rgba(240,215,170,0.5)', wearN: 28, blots: 6 });
    void hp;
    // 车顶：漆黑竹席 + 铜绿瓦
    const roof: Pt[] = symmetric([[-4, -40], [-12, -34], [-14, -12], [-13, 8], [-8, 16], [-3, 18]]);
    const rp = plate(ctx, roof, { light: '#7a3a44', base: PAL.lacquer, dark: '#1c0a10', smooth: true, edgeW: 1.8, seed: 104, wear: 'rgba(255,190,170,0.3)', wearN: 14 });
    // 瓦垄
    ctx.save(); ctx.clip(rp);
    for (let y = -38; y < 18; y += 5.4) {
      const g = ctx.createLinearGradient(0, y, 0, y + 5.4);
      g.addColorStop(0, 'rgba(120,170,155,0.9)'); g.addColorStop(1, 'rgba(47,90,80,0.9)');
      ctx.fillStyle = g;
      ctx.beginPath(); ctx.moveTo(-16, y + 5); ctx.quadraticCurveTo(0, y - 1.4, 16, y + 5); ctx.lineTo(16, y + 2.4); ctx.quadraticCurveTo(0, y - 4, -16, y + 2.4); ctx.closePath(); ctx.fill();
      line(ctx, [[-16, y + 5], [0, y + 3.6], [16, y + 5]], 'rgba(0,0,0,0.55)', 0.8);
    }
    ctx.restore();
    line(ctx, [[0, -38], [0, 18]], 'rgba(10,6,4,0.7)', 1);
    inkOutline(ctx, rp, 1.6, PAL.ink, 105);
    // 车厢面板线与铆钉
    groove(ctx, [[-19, 24], [-8, 30], [8, 30], [19, 24]], 0.9);
    groove(ctx, [[-20, -24], [-14, -24]], 0.8);
    groove(ctx, [[20, -24], [14, -24]], 0.8);
    dots(ctx, [[-19, -14], [19, -14], [-19, 4], [19, 4], [-15, 38], [15, 38], [-19, -32], [19, -32]], 1, '#c9a26a');
    // 腹舱口（炸弹舱，铁栅）
    plate(ctx, [[-8, 20], [8, 20], [7, 33], [-7, 33]], { light: '#6a6e76', base: PAL.iron, dark: PAL.iron2, edgeW: 1.6, seed: 106 });
    for (let x = -5; x <= 5; x += 2.5) line(ctx, [[x, 22], [x, 31.6]], 'rgba(0,0,0,0.7)', 0.8);
    neonSeamDraw(ctx, [[-6, 32.6], [6, 32.6]], M, 0.7);
    // 前端龙首撞角（朝下）
    plate(ctx, [[-6, 48], [6, 48], [4, 58], [0, 61], [-4, 58]], { light: '#c4a274', base: PAL.bronze, dark: PAL.bronze2, smooth: true, edgeW: 1.9, seed: 107 });
    for (const sg of [-1, 1]) {
      // 机炮
      plate(ctx, [[sg * 18 - 3.6, 26], [sg * 18 + 3.6, 26], [sg * 18 + 3.6, 44], [sg * 18 - 3.6, 44]], { light: '#7a7f88', base: PAL.iron, dark: PAL.iron2, edgeW: 1.6, seed: 108 + sg, wear: 'rgba(210,200,180,0.4)', wearN: 6 });
      plate(ctx, [[sg * 18 - 4.6, 41], [sg * 18 + 4.6, 41], [sg * 18 + 3.6, 46.4], [sg * 18 - 3.6, 46.4]], { light: '#7fb3a3', base: PAL.verdigris2, dark: '#1b3a33', edgeW: 1.4, seed: 110 + sg });
      // 舷侧霓虹条
      neonSeamDraw(ctx, [[sg * 21.6, -22], [sg * 22, -10]], NEON, 0.8);
    }
    // 座舱窗（车前）
    const win = pathFrom([[-6, 8], [6, 8], [4.6, 16], [-4.6, 16]], true, true);
    ctx.fillStyle = '#062a30'; ctx.fill(win);
    inkOutline(ctx, win, 1.2, PAL.ink, 112);
    neonSeamDraw(ctx, [[-3.6, 12], [3.6, 12]], NEON, 1);
    // 尾灯座
    orb(ctx, 0, -46, 3.2, '#ffd0ef', '#a01a78', '#2a0620');
  },
  glow(ctx) {
    for (const sg of [-1, 1]) {
      glowDot(ctx, sg * CH_WX, CH_WY, 5, M, 0.3);
      neonLine(ctx, [[sg * 21.6, -22], [sg * 22, -10]], NEON, 1);
      glowDot(ctx, sg * 18, 46.4, 3.6, M, 0.3);
    }
    neonLine(ctx, [[-6, 32.6], [6, 32.6]], M, 0.9);
    neonLine(ctx, [[-3.6, 12], [3.6, 12]], NEON, 1.1);
    glowDot(ctx, 0, -46, 4.5, M, 0.3);
  },
};

export const STAGE1_SPRITES: SpriteDef[] = [
  crane, kite, turtle, turtleGun, chariot,
  ...SERPENT_SPRITES,
  ...SPARROW_SPRITES,
];

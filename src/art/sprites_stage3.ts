import { KUNPENG_SPRITES } from './kunpeng';
import type { SpriteDef } from './types';
import {
  PAL, TONE, poly, sym, ell, rrect, ngon, body, scales, rivetLine, rivetRing, seamLine,
  neon, neonPath, orb, stroke, barrel, rng,
} from './b2_helpers';
import type { Ctx, Pt, Shape, Tone } from './b2_helpers';

const TAU = Math.PI * 2;
const DRUM_RIM: Tone = { hi: '#8a4a86', base: '#4a2350', lo: '#1a0b20' };
const GOLD_FACE: Tone = { hi: '#f2cf82', base: '#b98a3a', lo: '#5e3f14' };

/** 折线闪电（glow 用）。 */
function bolt(a: Pt, b: Pt, seed: number, seg = 5, amp = 3): Pt[] {
  const r = rng(seed), pts: Pt[] = [a];
  const dx = b[0] - a[0], dy = b[1] - a[1], L = Math.hypot(dx, dy) || 1, nx = -dy / L, ny = dx / L;
  for (let i = 1; i < seg; i++) {
    const t = i / seg, o = (r() - 0.5) * 2 * amp;
    pts.push([a[0] + dx * t + nx * o, a[1] + dy * t + ny * o]);
  }
  pts.push(b);
  return pts;
}
/** 圆鼓：漆缘 + 鎏金鼓面 + 鼓钉。 */
function drum(ctx: Ctx, cx: number, cy: number, r: number, seed: number, tacks = 8): void {
  ctx.save(); ctx.translate(1.5, 2.2); ctx.fillStyle = 'rgba(0,0,0,0.35)'; ctx.beginPath(); ctx.arc(cx, cy, r, 0, TAU); ctx.fill(); ctx.restore();
  body(ctx, ell(cx, cy, r), DRUM_RIM, { line: Math.max(1.3, r * 0.14), bev: r * 0.14, blots: 3, seed, wear: 0.3 });
  body(ctx, ell(cx - r * 0.02, cy - r * 0.02, r * 0.76), GOLD_FACE, { line: Math.max(1, r * 0.09), bev: r * 0.1, blots: 3, seed: seed + 1, wear: 0.5 });
  ctx.save(); ctx.strokeStyle = 'rgba(70,40,10,0.7)'; ctx.lineWidth = Math.max(0.6, r * 0.05);
  ctx.beginPath(); ctx.arc(cx, cy, r * 0.5, 0, TAU); ctx.stroke(); ctx.restore();
  rivetRing(ctx, cx, cy, r * 0.88, tacks, Math.max(0.7, r * 0.07), PAL.gold, seed);
  // 三巴雷纹
  for (let k = 0; k < 3; k++) {
    const a = k * TAU / 3 + seed;
    stroke(ctx, [[cx + Math.cos(a) * r * 0.1, cy + Math.sin(a) * r * 0.1], [cx + Math.cos(a + 0.9) * r * 0.32, cy + Math.sin(a + 0.9) * r * 0.32], [cx + Math.cos(a + 1.9) * r * 0.16, cy + Math.sin(a + 1.9) * r * 0.16]], r * 0.2, r * 0.03, 'rgba(60,20,50,0.85)', seed + k, { jitter: 0.05, belly: 0.1 });
  }
}
/** 两点间的圆角杆件。 */
function limb(ctx: Ctx, a: Pt, b: Pt, w: number, t: Tone, seed: number): void {
  const L = Math.hypot(b[0] - a[0], b[1] - a[1]);
  ctx.save(); ctx.translate((a[0] + b[0]) / 2, (a[1] + b[1]) / 2); ctx.rotate(Math.atan2(b[1] - a[1], b[0] - a[0]));
  ctx.save(); ctx.translate(2, 3); ctx.fillStyle = 'rgba(0,0,0,0.3)'; ctx.beginPath(); ctx.roundRect(-L / 2, -w / 2, L, w, w * 0.3); ctx.fill(); ctx.restore();
  body(ctx, rrect(-L / 2, -w / 2, L, w, w * 0.3), t, { line: 2, bev: Math.min(2.5, w * 0.16), blots: 3, seed, angle: Math.PI / 2 });
  ctx.restore();
}
/** 锥形叶片（羽/刃）：从 a 到 b，宽度 w0→w1（中段 mid 处最宽）。 */
function bladePts(a: Pt, b: Pt, w0: number, wm: number, w1: number, curve = 0): Pt[] {
  const dx = b[0] - a[0], dy = b[1] - a[1], L = Math.hypot(dx, dy) || 1, nx = -dy / L, ny = dx / L;
  const N = 8, left: Pt[] = [], right: Pt[] = [];
  for (let i = 0; i <= N; i++) {
    const t = i / N;
    const w = (t < 0.45 ? w0 + (wm - w0) * (t / 0.45) : wm + (w1 - wm) * ((t - 0.45) / 0.55) ** 1.4) / 2;
    const c = Math.sin(t * Math.PI) * curve;
    const x = a[0] + dx * t + nx * c, y = a[1] + dy * t + ny * c;
    left.push([x + nx * w, y + ny * w]); right.push([x - nx * w, y - ny * w]);
  }
  return [...left, ...right.reverse()];
}
const blade = (a: Pt, b: Pt, w0: number, wm: number, w1: number, curve = 0): Shape => poly(bladePts(a, b, w0, wm, w1, curve), false);

/* --------------------------------------------------------------- e_drum */
function drawDrumDrone(ctx: Ctx): void {
  const R = 20;
  for (let i = 0; i < 6; i++) {
    const a = i * TAU / 6 - Math.PI / 2;
    stroke(ctx, [[0, 0], [Math.cos(a) * R * 0.5, Math.sin(a) * R * 0.5], [Math.cos(a) * R, Math.sin(a) * R]], 5, 4, PAL.ink, 5 + i, { jitter: 0.05 });
    stroke(ctx, [[-0.4, -0.4], [Math.cos(a) * R * 0.5 - 0.4, Math.sin(a) * R * 0.5 - 0.4], [Math.cos(a) * R - 0.4, Math.sin(a) * R - 0.4]], 2.4, 2, PAL.bronze, 15 + i, { jitter: 0.03 });
  }
  const ring = ell(0, 0, 21, 21);
  ctx.save(); ctx.lineWidth = 1.6; ctx.strokeStyle = PAL.gold3; ctx.stroke(ring.path); ctx.restore();
  for (let i = 0; i < 6; i++) {
    const a = i * TAU / 6 - Math.PI / 2;
    drum(ctx, Math.cos(a) * R, Math.sin(a) * R, 9, 30 + i, 6);
  }
  const core = ngon(0, 0, 12.5, 6, Math.PI / 6);
  body(ctx, core, TONE.iron, { line: 2, bev: 1.8, blots: 3, seed: 40 });
  body(ctx, ngon(-0.3, -0.3, 8, 6, Math.PI / 6), TONE.goldm, { line: 1.5, bev: 1.2, blots: 1, seed: 41 });
  ctx.fillStyle = '#14071c'; ctx.beginPath(); ctx.arc(0, 0, 4.4, 0, TAU); ctx.fill();
}
function glowDrumDrone(ctx: Ctx): void {
  orb(ctx, 0, 0, 12, PAL.neonViolet, 0.35);
  ctx.fillStyle = PAL.glowWhite; ctx.beginPath(); ctx.arc(0, 0, 2.6, 0, TAU); ctx.fill();
  for (let i = 0; i < 6; i++) {
    const a = i * TAU / 6 - Math.PI / 2, a2 = a + TAU / 6;
    orb(ctx, Math.cos(a) * 20, Math.sin(a) * 20, 4, PAL.neonViolet, 0.4);
    neon(ctx, bolt([Math.cos(a) * 20, Math.sin(a) * 20], [Math.cos(a2) * 20, Math.sin(a2) * 20], 60 + i, 4, 2), PAL.neonAmber, 0.8, false);
  }
}

/* -------------------------------------------------------------- e_lancer */
function lancerHalf(ctx: Ctx): void {
  // 后掠翼刃
  const w1 = poly([[5, -6], [14, -14], [23, -30], [24, -38], [12, -32], [5, -24]], false);
  body(ctx, w1, TONE.plum, { line: 1.8, bev: 1.4, blots: 3, seed: 70 });
  // 前置小翼
  const w2 = poly([[5, 6], [13, 13], [14, 19], [5, 17]], false);
  body(ctx, w2, TONE.iron, { line: 1.5, bev: 1, blots: 0, wear: 0.2, seed: 71 });
  seamLine(ctx, [[8, -12], [18, -28]], 0.9);
  rivetLine(ctx, [8, -8], [17, -26], 3, 0.8, PAL.gold);
}
function drawLancer(ctx: Ctx): void {
  ctx.save(); lancerHalf(ctx); ctx.scale(-1, 1); lancerHalf(ctx); ctx.restore();
  const shaft = sym([[0, 24], [5, 14], [8, 0], [9, -18], [7, -32], [0, -36]], false);
  body(ctx, shaft, TONE.iron, { line: 2.2, bev: 2, blots: 5, seed: 72, angle: 0 });
  // 金环节
  for (const y of [-26, -14, -2, 10]) {
    const w = 8.5 - Math.max(0, y - 4) * 0.28;
    body(ctx, rrect(-w, y, w * 2, 3.6, 1.4), TONE.goldm, { line: 1.2, bev: 0.7, blots: 0, wear: 0 });
  }
  // 矛头
  const tip = sym([[0, 39], [4.5, 26], [6, 17], [0, 12]], false);
  body(ctx, tip, TONE.goldm, { line: 1.8, bev: 1.3, blots: 1, seed: 73, angle: 0 });
  seamLine(ctx, [[0, 14], [0, 37]], 0.9, 'rgba(70,40,10,0.7)', 'rgba(255,240,200,0.5)');
  // 尾喷座
  body(ctx, rrect(-5, -38, 10, 6, 2), TONE.bronze, { line: 1.5, bev: 1, blots: 0, wear: 0 });
  ctx.fillStyle = '#14071c'; ctx.fillRect(-2.6, -37, 5.2, 3);
}
function glowLancer(ctx: Ctx): void {
  orb(ctx, 0, -37, 8, PAL.neonViolet, 0.35);
  stroke(ctx, [[0, -37], [0, -41], [0, -46]], 4, 0.5, PAL.neonViolet, 9);
  orb(ctx, 0, 37, 4, PAL.neonAmber, 0.4);
  for (const s of [-1, 1]) {
    neon(ctx, [[s * 12, -32], [s * 23, -38]], PAL.neonViolet, 1, false);
    neon(ctx, [[s * 8, -12], [s * 18, -28]], PAL.neonAmber, 0.7, false);
    orb(ctx, s * 24, -37, 3.5, PAL.neonViolet, 0.4);
  }
}

/* ------------------------------------------------------------- e_wingfort */
const WF_GUNS: Pt[] = [[-22, 44], [22, 44], [-60, 20], [60, 20]];
const WF_ENG: Pt[] = [[-20, -52], [20, -52], [-58, -46], [58, -46]];
function drawWingfort(ctx: Ctx): void {
  const wing = sym([[0, -50], [40, -56], [84, -46], [90, -32], [86, -12], [68, 12], [44, 34], [20, 50], [0, 58]], false);
  ctx.save(); ctx.translate(3, 5); ctx.fillStyle = 'rgba(0,0,0,0.32)'; ctx.fill(wing.path); ctx.restore();
  body(ctx, wing, { hi: '#8a95a4', base: '#454c58', lo: '#181b22' }, { line: 3, blots: 10, seed: 80, bev: 3 });
  // 前缘铜甲片
  for (const s of [-1, 1]) {
    ctx.save(); ctx.scale(s, 1);
    const lead = poly([[86, -12], [90, -32], [96, -30], [92, -8], [72, 16], [48, 38], [22, 55], [0, 62], [0, 56], [20, 50], [44, 34], [68, 12]], false);
    void lead;
    const plates: Pt[][] = [
      [[88, -14], [70, 12], [58, 6], [76, -20]],
      [[70, 12], [46, 34], [36, 26], [58, 6]],
      [[46, 34], [22, 50], [14, 40], [36, 26]],
      [[22, 50], [0, 58], [0, 46], [14, 40]],
    ];
    plates.forEach((pl, i) => {
      const pp = poly(pl, false);
      body(ctx, pp, i % 2 ? TONE.bronze : TONE.plum, { line: 1.8, bev: 1.5, blots: 3, seed: 81 + i });
      const mid: Pt = [(pl[0][0] + pl[2][0]) / 2, (pl[0][1] + pl[2][1]) / 2];
      rivetLine(ctx, mid, mid, 1, 1.3, PAL.gold);
    });
    // 翼面装甲板缝
    seamLine(ctx, [[10, -46], [22, 4], [44, 30]], 1.1);
    seamLine(ctx, [[46, -52], [52, -6], [66, 12]], 1.1);
    seamLine(ctx, [[74, -46], [78, -20]], 1.1);
    rivetLine(ctx, [14, -30], [16, -4], 3, 1, PAL.gold2);
    rivetLine(ctx, [50, -34], [54, -12], 3, 1, PAL.gold2);
    // 尾喷筒
    ctx.restore();
  }
  for (const [x, y] of WF_ENG) {
    body(ctx, rrect(x - 8, y - 6, 16, 14, 3), TONE.bronze, { line: 2, bev: 1.4, blots: 1, seed: 90 });
    ctx.fillStyle = '#14071c'; ctx.fillRect(x - 5, y - 4, 10, 5);
  }
  // 雷纹回字带
  for (const s of [-1, 1]) {
    const p = new Path2D();
    const x0 = 30 * s;
    p.moveTo(x0, -36); p.lineTo(x0 + 8 * s, -36); p.lineTo(x0 + 8 * s, -30); p.lineTo(x0 + 2 * s, -30); p.lineTo(x0 + 2 * s, -33);
    ctx.save(); ctx.strokeStyle = PAL.gold; ctx.lineWidth = 1.1; ctx.stroke(p); ctx.restore();
  }
  // 中央舰桥（金紫）
  const hull = ell(0, -8, 22, 34);
  body(ctx, hull, TONE.plum, { line: 2.8, bev: 3, blots: 6, seed: 92, angle: Math.PI / 3 });
  scales(ctx, hull, 8, 'rgba(0,0,0,0.4)', 'rgba(255,220,150,0.2)', 0.8);
  const brg = ell(-0.5, -12, 14, 18);
  body(ctx, brg, TONE.goldm, { line: 2, bev: 2, blots: 3, seed: 93 });
  const roof = poly([[-16, -8], [0, -30], [16, -8], [0, 4]], true);
  body(ctx, roof, TONE.bronze, { line: 1.8, bev: 1.6, blots: 3, seed: 94 });
  seamLine(ctx, [[0, -28], [0, 3]], 1.2); seamLine(ctx, [[-14, -8], [14, -8]], 1.2);
  // 炮座
  for (const [x, y] of WF_GUNS) {
    body(ctx, ell(x, y, 9), TONE.bronze, { line: 2, bev: 1.4, blots: 2, seed: 95 });
    barrel(ctx, x, y + 2, y + 17, 5.5, TONE.iron);
    body(ctx, ell(x - 0.3, y - 0.3, 4.6), TONE.goldm, { line: 1.3, bev: 1, blots: 0 });
  }
}
function glowWingfort(ctx: Ctx): void {
  for (const [x, y] of WF_ENG) { orb(ctx, x, y + 6, 8, PAL.neonViolet, 0.35); }
  for (const s of [-1, 1]) {
    neon(ctx, [[s * 10, -46], [s * 22, 4], [s * 44, 30]], PAL.neonViolet, 0.9);
    neon(ctx, [[s * 46, -50], [s * 52, -6], [s * 66, 12]], PAL.neonViolet, 0.8, false);
  }
  orb(ctx, 0, -12, 12, PAL.neonAmber, 0.3);
  neon(ctx, [[-16, -8], [0, -30], [16, -8], [0, 4], [-16, -8]], PAL.neonAmber, 0.8, false);
  for (const [x, y] of WF_GUNS) {
    const p = new Path2D(); p.arc(x, y, 7, 0, TAU); ctx.save(); ctx.globalAlpha = 0.8; neonPath(ctx, p, PAL.neonAmber, 0.9, false); ctx.restore();
    orb(ctx, x, y + 18, 3.5, PAL.neonViolet, 0.5);
  }
}

/* ------------------------------------------------------------- m_leigong */
const LG_C: Pt = [0, -10];
const LG_HAMMER: Pt = [128, 98];
function drawLeigong(ctx: Ctx): void {
  // 背后云翼（层叠羽刃）与喷口
  for (const s of [-1, 1]) {
    ctx.save(); ctx.scale(s, 1);
    const tips: Pt[] = [[150, -104], [136, -128], [112, -142], [84, -146]];
    tips.forEach((t, i) => {
      const f = blade([46 + i * 6, -56 - i * 6], t, 26, 32, 6, -6);
      body(ctx, f, i % 2 ? TONE.plum : { hi: '#7a5aa8', base: '#3a2660', lo: '#140c28' }, { line: 2.2, bev: 2, blots: 3, seed: 5 + i, wear: 0.6 });
      stroke(ctx, [[46 + i * 6, -56 - i * 6], [(46 + i * 6 + t[0]) / 2, (-56 - i * 6 + t[1]) / 2], t], 2, 0.8, PAL.gold, 15 + i, { jitter: 0.03, belly: 0 });
    });
    body(ctx, rrect(28, -132, 26, 32, 6), TONE.bronze, { line: 2.4, bev: 2, blots: 3, seed: 20 });
    body(ctx, rrect(31, -138, 20, 12, 4), TONE.iron, { line: 2, bev: 1.4, blots: 0, wear: 0 });
    ctx.restore();
  }
  // 手臂
  for (const s of [-1, 1]) {
    const sh: Pt = [s * 78, -8], el: Pt = [s * 122, 24], wr: Pt = [s * 127, 64];
    limb(ctx, sh, el, 28, TONE.plum, 30 + s);
    limb(ctx, el, wr, 24, TONE.bronze, 33 + s);
    rivetLine(ctx, [sh[0] + s * 8, sh[1] + 6], [el[0] - s * 6, el[1] - 4], 4, 1.2, PAL.gold);
    body(ctx, ell(el[0], el[1], 15), TONE.goldm, { line: 2.2, bev: 2, blots: 3, seed: 36 });
    rivetRing(ctx, el[0], el[1], 10, 6, 1, PAL.gold3);
    // 雷锤：锤头（俯视为粗圆筒）
    const hx = s * LG_HAMMER[0], hy = LG_HAMMER[1];
    ctx.save(); ctx.translate(3, 4); ctx.fillStyle = 'rgba(0,0,0,0.32)'; ctx.beginPath(); ctx.roundRect(hx - 24, hy - 32, 48, 64, 10); ctx.fill(); ctx.restore();
    body(ctx, rrect(hx - 24, hy - 32, 48, 64, 10), TONE.iron, { line: 2.8, bev: 3, blots: 5, seed: 38, angle: 0 });
    for (const dy of [-32, 24]) {
      body(ctx, rrect(hx - 25, hy + dy, 50, 8, 3), TONE.goldm, { line: 1.6, bev: 1.2, blots: 0, wear: 0 });
    }
    for (let k = 0; k < 4; k++) rivetLine(ctx, [hx - 16, hy - 20 + k * 14], [hx + 16, hy - 20 + k * 14], 3, 1.4, PAL.gold);
    body(ctx, ell(hx, hy - 34, 8), TONE.bronze, { line: 1.8, bev: 1.2, blots: 0, wear: 0 });
    // 锤面雷纹
    stroke(ctx, [[hx - 10, hy + 4], [hx - 2, hy - 8], [hx + 2, hy + 2], [hx + 10, hy - 12]], 3.4, 1.4, 'rgba(255,220,130,0.85)', 44 + s, { jitter: 0.05, belly: 0.05 });
  }
  // 鼓环底盘
  const base = ell(LG_C[0], LG_C[1], 92);
  ctx.save(); ctx.translate(4, 6); ctx.fillStyle = 'rgba(0,0,0,0.35)'; ctx.fill(base.path); ctx.restore();
  body(ctx, base, TONE.iron, { line: 3, bev: 4, blots: 8, seed: 50 });
  rivetRing(ctx, LG_C[0], LG_C[1], 88, 24, 1.3, PAL.bronze);
  // 12 面鼓
  for (let i = 0; i < 12; i++) {
    const a = i * TAU / 12 + TAU / 24;
    drum(ctx, LG_C[0] + Math.cos(a) * 68, LG_C[1] + Math.sin(a) * 68, 15.5, 60 + i, 8);
  }
  // 中盘
  const disc = ell(LG_C[0], LG_C[1], 46);
  body(ctx, disc, TONE.plum, { line: 3, bev: 3.5, blots: 6, seed: 51 });
  body(ctx, ngon(LG_C[0], LG_C[1], 38, 8, Math.PI / 8), TONE.goldm, { line: 2.2, bev: 2.6, blots: 4, seed: 52 });
  for (let i = 0; i < 8; i++) {
    const a = i * TAU / 8 + Math.PI / 8;
    seamLine(ctx, [[LG_C[0] + Math.cos(a) * 16, LG_C[1] + Math.sin(a) * 16], [LG_C[0] + Math.cos(a) * 37, LG_C[1] + Math.sin(a) * 37]], 1.2, 'rgba(70,40,10,0.7)', 'rgba(255,240,200,0.4)');
  }
  body(ctx, ell(LG_C[0], LG_C[1], 17), { hi: '#44245c', base: '#1c0c2a', lo: '#08030e' }, { line: 2.4, bev: 2.4, blots: 0, wear: 0 });
  // 头部：雷公鸟喙面具（朝下）
  const hd: Pt = [0, 96];
  const helm = sym([[0, hd[1] - 22], [20, hd[1] - 20], [32, hd[1] - 4], [26, hd[1] + 14], [10, hd[1] + 22], [0, hd[1] + 24]], true);
  ctx.save(); ctx.translate(3, 4); ctx.fillStyle = 'rgba(0,0,0,0.35)'; ctx.fill(helm.path); ctx.restore();
  body(ctx, helm, TONE.bronze, { line: 2.8, bev: 2.6, blots: 5, seed: 54 });
  for (const s of [-1, 1]) {
    stroke(ctx, [[s * 24, hd[1] - 12], [s * 44, hd[1] - 22], [s * 58, hd[1] - 12]], 8, 2, TONE.goldm.base, 55 + s, { jitter: 0.1 });
    body(ctx, ell(s * 13, hd[1] - 2, 5.5, 3.6, s * 0.4), { hi: '#24122e', base: '#0c0410', lo: '#000' }, { line: 1.4, bev: 1, blots: 0, wear: 0 });
  }
  const beak = sym([[0, hd[1] + 6], [8, hd[1] + 10], [7, hd[1] + 24], [0, hd[1] + 34]], false);
  body(ctx, beak, TONE.goldm, { line: 2, bev: 1.6, blots: 1, seed: 56, angle: 0 });
  seamLine(ctx, [[0, hd[1] + 8], [0, hd[1] + 30]], 1);
}
function glowLeigong(ctx: Ctx): void {
  // 主核
  ctx.save(); ctx.globalAlpha = 0.55; orb(ctx, LG_C[0], LG_C[1], 40, PAL.neonViolet, 0.2); ctx.restore();
  ctx.save(); ctx.globalAlpha = 0.7; orb(ctx, LG_C[0], LG_C[1], 16, PAL.neonAmber, 0.2); ctx.restore();
  const rg = new Path2D(); rg.arc(LG_C[0], LG_C[1], 39, 0, TAU);
  ctx.save(); ctx.globalAlpha = 0.6; neonPath(ctx, rg, PAL.neonAmber, 1, false); ctx.restore();
  // 鼓间闪电
  for (let i = 0; i < 12; i++) {
    const a = i * TAU / 12 + TAU / 24, a2 = a + TAU / 12;
    orb(ctx, LG_C[0] + Math.cos(a) * 68, LG_C[1] + Math.sin(a) * 68, 6, PAL.neonViolet, 0.4);
    neon(ctx, bolt([LG_C[0] + Math.cos(a) * 68, LG_C[1] + Math.sin(a) * 68], [LG_C[0] + Math.cos(a2) * 68, LG_C[1] + Math.sin(a2) * 68], 200 + i, 4, 3.5), PAL.neonAmber, 0.8, false);
  }
  // 火焰喷口
  for (const s of [-1, 1]) { orb(ctx, s * 41, -136, 12, PAL.neonViolet, 0.4); orb(ctx, s * 41, -128, 7, PAL.neonAmber, 0.5); }
  // 锤
  for (const s of [-1, 1]) {
    const hx = s * LG_HAMMER[0], hy = LG_HAMMER[1];
    neon(ctx, [[hx - 10, hy + 4], [hx - 2, hy - 8], [hx + 2, hy + 2], [hx + 10, hy - 12]], PAL.neonAmber, 1.2);
    orb(ctx, hx, hy + 30, 9, PAL.neonViolet, 0.3);
    orb(ctx, s * 122, 24, 6, PAL.neonViolet, 0.4);
    orb(ctx, s * 13, 94, 5, PAL.neonAmber, 0.5);
  }
}

export const STAGE3_SPRITES: SpriteDef[] = [
  { id: 'e_drum', w: 64, h: 64, radius: 22, draw: drawDrumDrone, glow: glowDrumDrone },
  { id: 'e_lancer', w: 46, h: 76, radius: 14, draw: drawLancer, glow: glowLancer },
  { id: 'e_wingfort', w: 180, h: 130, radius: 55, draw: drawWingfort, glow: glowWingfort, anchors: { gun1: WF_GUNS[0], gun2: WF_GUNS[1], gun3: WF_GUNS[2], gun4: WF_GUNS[3] } },
  { id: 'm_leigong', w: 320, h: 280, radius: 90, draw: drawLeigong, glow: glowLeigong, anchors: { hammerL: [-LG_HAMMER[0], LG_HAMMER[1]], hammerR: [LG_HAMMER[0], LG_HAMMER[1]], core: LG_C } },
  ...KUNPENG_SPRITES,
];

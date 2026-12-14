import { RIVER_BOSSES } from './lamp-river';
import type { SpriteDef } from './types';
import {
  PAL, TONE, poly, sym, ell, rrect, ngon, body, hatch, rivetLine, rivetRing, seamLine, seamPath,
  neon, neonPath, orb, stroke, inkOutline, dryBrush, rng,
} from './b2_helpers';
import type { Ctx, Pt, Shape } from './b2_helpers';

const TAU = Math.PI * 2;
const RED_PAPER = { hi: '#e0705a', base: '#98303a', lo: '#3a0f1c' };

/* ------------------------------------------------------------ e_lantern */
function drawLantern(ctx: Ctx): void {
  // 流苏
  for (let i = -2; i <= 2; i++) {
    stroke(ctx, [[i * 2.4, 22], [i * 3.2, 26], [i * 4.4, 30]], 1.6, 0.6, i % 2 ? PAL.cinnabar : PAL.cinnabar2, 20 + i);
  }
  ctx.fillStyle = PAL.gold2; ctx.beginPath(); ctx.arc(0, 23, 2.2, 0, TAU); ctx.fill();
  // 四枚铜刺（浮雷）
  for (let i = 0; i < 6; i++) {
    const a = i * TAU / 6 + 0.52, cx = Math.cos(a) * 17, cy = -1 + Math.sin(a) * 19;
    const s = poly([[cx + Math.cos(a) * 6, cy + Math.sin(a) * 6], [cx - Math.sin(a) * 3, cy + Math.cos(a) * 3], [cx + Math.sin(a) * 3, cy - Math.cos(a) * 3]]);
    body(ctx, s, TONE.bronze, { line: 1.4, bev: 0.8, blots: 0, wear: 0 });
  }
  // 提环
  const ring = new Path2D(); ring.arc(0, -27, 3.4, 0, TAU);
  ctx.strokeStyle = PAL.bronze2; ctx.lineWidth = 1.6; ctx.stroke(ring);
  // 灯身
  const b = ell(0, -1, 16.5, 19);
  body(ctx, b, RED_PAPER, { line: 2.2, blots: 6, seed: 4, bev: 2.2, wear: 0.3 });
  // 竹骨
  ctx.save(); ctx.clip(b.path);
  for (let k = -3; k <= 3; k++) {
    const p = new Path2D(); p.moveTo(k * 3.2, -19); p.quadraticCurveTo(k * 8.2, -1, k * 3.2, 19);
    seamPath(ctx, p, 1.1, 'rgba(50,20,10,0.75)', 'rgba(255,200,160,0.3)');
  }
  for (const y of [-10, 8]) {
    const p = new Path2D(); p.ellipse(0, y, 17, 3.2, 0, 0.1, Math.PI - 0.1);
    ctx.strokeStyle = 'rgba(40,15,10,0.6)'; ctx.lineWidth = 0.9; ctx.stroke(p);
  }
  ctx.restore();
  // 铜盖
  const cap1 = rrect(-9.5, -25, 19, 7, 2.5), cap2 = rrect(-8.5, 16, 17, 6.5, 2.5);
  body(ctx, cap1, TONE.bronze, { line: 1.8, bev: 1, blots: 1 });
  body(ctx, cap2, TONE.bronze, { line: 1.8, bev: 1, blots: 1 });
  rivetLine(ctx, [-6, -21.5], [6, -21.5], 3, 0.9);
  rivetLine(ctx, [-5, 19.5], [5, 19.5], 3, 0.9);
}
function glowLantern(ctx: Ctx): void {
  const b = ell(0, -1, 16, 18.5);
  ctx.save(); ctx.clip(b.path);
  const g = ctx.createRadialGradient(-2, -3, 0, 0, -1, 20);
  g.addColorStop(0, PAL.glowWhite); g.addColorStop(0.18, PAL.neonMagenta); g.addColorStop(1, 'rgba(90,5,70,0.55)');
  ctx.globalAlpha = 0.85; ctx.fillStyle = g; ctx.fillRect(-20, -22, 40, 44);
  ctx.globalAlpha = 1; ctx.strokeStyle = '#000'; ctx.lineWidth = 1.9;
  for (let k = -3; k <= 3; k++) {
    ctx.beginPath(); ctx.moveTo(k * 3.2, -19); ctx.quadraticCurveTo(k * 8.2, -1, k * 3.2, 19); ctx.stroke();
  }
  ctx.restore();
  ctx.fillStyle = '#000'; ctx.fillRect(-10, -26, 20, 8); ctx.fillRect(-9, 16, 18, 7);
}

/* ---------------------------------------------------------------- e_junk */
const JUNK_HULL: Pt[] = [[0, -82], [22, -81], [33, -68], [38, -40], [38, -6], [34, 30], [24, 60], [10, 80], [0, 86]];
function junkHull(): Shape { return sym(JUNK_HULL, true); }
function drawJunk(ctx: Ctx): void {
  const hull = junkHull();
  // 船帆（先画，露在舷外）
  const sails: { pts: Pt[]; y: number }[] = [];
  const sail = (cx: number, cy: number, w: number, h: number, sk: number, side: number, seed: number) => {
    // 俯视：帆是斜张出舷外的长条，竹条横撑
    const s = poly([[cx, cy - h / 2], [cx + side * w, cy - h / 2 + sk], [cx + side * w * 0.95, cy + h / 2 + sk], [cx, cy + h / 2]], false);
    body(ctx, s, { hi: '#d9b877', base: '#a37f48', lo: '#4d381c' }, { line: 1.8, blots: 6, seed, bev: 1.2, wear: 0.8 });
    ctx.save(); ctx.clip(s.path);
    const n = 6;
    for (let i = 0; i <= n; i++) {
      const t = i / n, y0 = cy - h / 2 + t * h;
      seamLine(ctx, [[cx, y0], [cx + side * w, y0 + sk * (0.98)]], 1.3, 'rgba(50,30,10,0.85)', 'rgba(255,230,170,0.35)');
    }
    // 补丁 + 裂口
    const r = rng(seed);
    for (let i = 0; i < 3; i++) {
      ctx.fillStyle = 'rgba(70,30,20,0.35)'; const px = cx + side * w * (0.3 + r() * 0.5), py = cy - h / 2 + h * r();
      ctx.fillRect(px - 3, py - 3, 8, 6);
    }
    ctx.restore();
    sails.push({ pts: [[cx, cy], [cx + side * w, cy + sk]], y: cy });
  };
  sail(-14, -40, 32, 46, 12, -1, 31);
  sail(14, 8, 34, 46, 10, 1, 32);
  sail(-10, 50, 26, 26, 8, -1, 33);
  // 船身
  body(ctx, hull, { hi: '#8c6a3f', base: '#5a4029', lo: '#241a10' }, { line: 2.6, blots: 12, seed: 6, bev: 3 });
  // 甲板板缝
  ctx.save(); ctx.clip(hull.path);
  for (let x = -30; x <= 30; x += 6.5) seamLine(ctx, [[x, -84], [x * 1.0, 86]], 0.8, 'rgba(0,0,0,0.5)', 'rgba(255,220,160,0.14)');
  ctx.restore();
  // 内甲板（深色凹槽）
  const deck = sym([[0, -70], [16, -68], [24, -40], [24, -6], [20, 28], [10, 66], [0, 72]], true);
  ctx.save(); ctx.clip(deck.path);
  ctx.fillStyle = 'rgba(15,8,4,0.55)'; ctx.fill(deck.path);
  for (let y = -70; y < 72; y += 5) seamLine(ctx, [[-30, y], [30, y]], 0.7, 'rgba(0,0,0,0.5)', 'rgba(255,220,160,0.1)');
  ctx.restore();
  inkOutline(ctx, deck.path, 1.4, PAL.ink, 4);
  // 舷侧铜甲片
  for (const sgn of [-1, 1]) {
    for (let i = 0; i < 7; i++) {
      const y = -66 + i * 21, w = i < 5 ? 8 : 6 - (i - 5) * 1.5;
      const xe = sgn * (i === 0 ? 24 : Math.min(38, 25 + i * 3 - (i > 4 ? (i - 4) * 5 : 0)) - 4);
      const plate = rrect(Math.min(xe, xe + sgn * w), y, w, 17, 2);
      body(ctx, plate, TONE.bronze, { line: 1.5, bev: 1.1, blots: 1, seed: i + (sgn > 0 ? 40 : 50), wear: 0.5 });
      rivetLine(ctx, [xe + sgn * w * 0.5, y + 4], [xe + sgn * w * 0.5, y + 13], 2, 0.8);
    }
  }
  // 艉楼（屋顶瓦）
  const castle = rrect(-24, -76, 48, 30, 5);
  body(ctx, castle, TONE.lacquer, { line: 2.2, bev: 2 });
  const roof = poly([[-28, -68], [0, -80], [28, -68], [24, -50], [0, -44], [-24, -50]], true);
  body(ctx, roof, TONE.verd, { line: 2, bev: 2, blots: 6, seed: 12 });
  hatch(ctx, roof, Math.PI / 2, 4, 'rgba(0,20,15,0.55)', 0.9, 0.7, 4);
  seamLine(ctx, [[0, -79], [0, -46]], 1.6);
  for (const x of [-27, 27]) stroke(ctx, [[x, -68], [x * 1.12, -58], [x * 1.05, -52]], 2.6, 1, PAL.bronze2, 41);
  // 桅杆顶座
  for (const [x, y] of [[-14, -40], [14, 8], [-10, 52]] as Pt[]) {
    const m = ell(x, y, 4.5); body(ctx, m, TONE.bronze, { line: 1.6, bev: 1, blots: 0 }); rivetLine(ctx, [x, y], [x, y], 1, 1.1, PAL.gold);
  }
  // 炮座
  for (const [x, y] of [[0, 52], [0, -50]] as Pt[]) {
    const r = ell(x, y, 19);
    body(ctx, r, TONE.iron, { line: 2, bev: 1.6, blots: 3, seed: 17 });
    rivetRing(ctx, x, y, 16, 12, 0.9, PAL.bronze);
  }
  // 船首龙首
  const bow = poly([[-9, 78], [0, 92], [9, 78], [4, 72], [-4, 72]], true);
  body(ctx, bow, TONE.bronze, { line: 1.8, bev: 1.2 });
  seamLine(ctx, [[0, 74], [0, 86]], 1);
  // 水线锈迹
  dryBrush(ctx, hull.path, hull.bb, 'rgba(60,140,120,0.7)', { count: 40, angle: Math.PI / 2, len: 14, width: 1.2, alpha: 0.35, seed: 61 });
}
function glowJunk(ctx: Ctx): void {
  const hull = junkHull();
  // 舷缘霓虹裂缝
  neon(ctx, [[-33, -50], [-36, -28], [-35, -6], [-30, 20]], PAL.neonMagenta, 1.2);
  neon(ctx, [[33, -46], [36, -24], [35, 4], [30, 26]], PAL.neonMagenta, 1.2);
  neon(ctx, [[-9, 76], [0, 88], [9, 76]], PAL.neonCyan, 1.6);
  // 炮座光环
  for (const y of [52, -50]) {
    const p = new Path2D(); p.arc(0, y, 18, 0, TAU); ctx.globalAlpha = 0.7; neonPath(ctx, p, PAL.neonCyan, 1.0, false); ctx.globalAlpha = 1;
  }
  // 艉楼窗
  for (const x of [-12, 0, 12]) orb(ctx, x, -60, 4, PAL.neonMagenta, 0.5);
  // 帆上裂缝
  neon(ctx, [[-28, -42], [-34, -36], [-42, -38]], PAL.neonMagenta, 0.9);
  neon(ctx, [[28, 6], [34, 12], [44, 12]], PAL.neonCyan, 0.9);
  void hull;
}

/* --------------------------------------------------------------- e_rotor */
const ROTOR_FRAMES = 4;
function drawRotor(ctx: Ctx, f: number): void {
  const ang = (f / ROTOR_FRAMES) * (TAU / 3);
  // 支臂
  const arms: Pt[] = [[-18, -18], [18, -18], [-18, 18], [18, 18]];
  for (const [x, y] of arms) {
    stroke(ctx, [[0, 0], [x * 0.5, y * 0.5], [x, y]], 7, 5, PAL.ink, 3);
    stroke(ctx, [[-0.5, -0.5], [x * 0.5 - 0.5, y * 0.5 - 0.5], [x - 0.5, y - 0.5]], 4.2, 3, PAL.iron, 4, { jitter: 0.05 });
  }
  arms.forEach(([x, y], i) => {
    // 旋翼台
    body(ctx, ell(x, y, 5.5), TONE.bronze, { line: 1.5, bev: 1, blots: 1 });
    // 模糊圆盘
    ctx.save(); ctx.translate(x, y);
    ctx.fillStyle = 'rgba(200,190,170,0.13)'; ctx.beginPath(); ctx.arc(0, 0, 11.5, 0, TAU); ctx.fill();
    ctx.strokeStyle = 'rgba(230,220,200,0.22)'; ctx.lineWidth = 0.8; ctx.beginPath(); ctx.arc(0, 0, 11.2, 0, TAU); ctx.stroke();
    ctx.rotate(ang * (i % 2 ? -1 : 1) + i);
    for (let k = 0; k < 3; k++) {
      ctx.rotate(TAU / 3);
      stroke(ctx, [[1, 0], [6, -0.6], [11.5, 0.4]], 3.2, 1.6, PAL.ink2, 10 + k, { jitter: 0.05, belly: 0.1 });
      stroke(ctx, [[1.5, -0.8], [6, -1.2], [10.5, -0.3]], 1.1, 0.6, 'rgba(200,190,170,0.6)', 20 + k, { jitter: 0.03 });
    }
    ctx.restore();
    ctx.fillStyle = PAL.gold2; ctx.beginPath(); ctx.arc(x, y, 2, 0, TAU); ctx.fill();
  });
  // 中央机壳（八角，铜+铜绿）
  const core = ngon(0, 0, 13.5, 8, Math.PI / 8);
  body(ctx, core, TONE.bronze, { line: 2.2, bev: 2, blots: 6, seed: 22 });
  const top = ngon(-0.5, -0.5, 8.6, 8, Math.PI / 8);
  body(ctx, top, TONE.verd, { line: 1.5, bev: 1.4, blots: 3, seed: 23 });
  rivetRing(ctx, 0, 0, 11.3, 8, 0.8, PAL.gold2, Math.PI / 8);
  ctx.fillStyle = PAL.ink; ctx.beginPath(); ctx.arc(0, 2, 4.4, 0, TAU); ctx.fill();
}
function glowRotor(ctx: Ctx, f: number): void {
  orb(ctx, 0, 2, 6.5, PAL.neonCyan, 0.4);
  const ang = (f / ROTOR_FRAMES) * (TAU / 3);
  for (const [x, y] of [[-18, -18], [18, -18], [-18, 18], [18, 18]] as Pt[]) {
    ctx.save(); ctx.translate(x, y); ctx.globalAlpha = 0.5;
    ctx.strokeStyle = PAL.neonMagenta; ctx.lineWidth = 1.2; ctx.beginPath(); ctx.arc(0, 0, 11.2, ang, ang + 1.6); ctx.stroke();
    ctx.restore();
  }
}

/* ---------------------------------------------------------------- e_moth */
function mothWing(ctx: Ctx, f: number): void {
  // 左半，翅展 f0 全开 / f1 收拢
  const k = f === 0 ? 1 : 0.72, up = f === 0 ? 0 : 6;
  const fore = poly([[-4, -6], [-14 * k, -22 + up], [-32 * k, -24 + up], [-34 * k, -10 + up * 0.5], [-30 * k, 10], [-12, 8]], true);
  const hind = poly([[-4, 2], [-14 * k, 6], [-28 * k, 16 + up * 0.5], [-22 * k, 27], [-8, 18]], true);
  body(ctx, hind, TONE.plum, { line: 2, bev: 1.8, blots: 6, seed: 33 });
  body(ctx, fore, TONE.night, { line: 2.2, bev: 2, blots: 8, seed: 34 });
  // 翅脉
  ctx.save(); ctx.clip(fore.path);
  for (let i = 0; i < 6; i++) {
    const t = i / 5;
    stroke(ctx, [[-5, -3], [-16 * k, -16 + up + t * 22], [-33 * k, -22 + up + t * 32]], 1.6, 0.6, PAL.bronze, 40 + i, { jitter: 0.05 });
  }
  ctx.restore();
  dryBrush(ctx, fore.path, fore.bb, 'rgba(160,110,255,0.6)', { count: 40, angle: Math.PI, len: 8, width: 1, alpha: 0.35, seed: 35 });
  ctx.save(); ctx.clip(hind.path);
  for (let i = 0; i < 4; i++) stroke(ctx, [[-5, 4], [-14 * k, 8 + i * 4], [-26 * k, 14 + i * 4]], 1.4, 0.5, PAL.bronze, 50 + i, { jitter: 0.05 });
  ctx.restore();
  // 翅缘铜镶边
  ctx.save(); ctx.strokeStyle = PAL.bronze; ctx.lineWidth = 1.3; ctx.stroke(fore.path); ctx.restore();
}
function drawMoth(ctx: Ctx, f: number): void {
  // 触角（朝下）
  for (const s of [-1, 1]) stroke(ctx, [[s * 3, 16], [s * 7, 24], [s * 11, 27]], 2, 0.6, PAL.ink, 60);
  ctx.save(); mothWing(ctx, f); ctx.scale(-1, 1); mothWing(ctx, f); ctx.restore();
  // 腹部（朝上）
  const abd = ell(0, -14, 5, 12);
  body(ctx, abd, TONE.bronze, { line: 1.8, bev: 1.5, blots: 3, seed: 36 });
  for (let y = -22; y < -4; y += 3.6) seamLine(ctx, [[-4.5, y], [4.5, y]], 0.8);
  // 胸（毛茸）
  const th = ell(0, 2, 7, 8);
  body(ctx, th, TONE.iron, { line: 2, bev: 1.6, blots: 4, seed: 37 });
  dryBrush(ctx, th.path, th.bb, PAL.paper3, { count: 20, angle: Math.PI / 2, len: 5, width: 0.9, alpha: 0.4, seed: 38 });
  // 头 + 复眼
  const head = ell(0, 13, 5.2, 4.6);
  body(ctx, head, TONE.bronze, { line: 1.6, bev: 1.2, blots: 1 });
}
function glowMoth(ctx: Ctx, f: number): void {
  const k = f === 0 ? 1 : 0.72, up = f === 0 ? 0 : 6;
  for (const s of [-1, 1]) {
    ctx.save(); ctx.scale(s, 1);
    // 前翅眼斑
    const ex = -22 * k, ey = -8 + up * 0.5;
    orb(ctx, ex, ey, 8, PAL.neonMagenta, 0.15);
    ctx.strokeStyle = PAL.neonCyan; ctx.lineWidth = 1.4; ctx.beginPath(); ctx.arc(ex, ey, 4.8 * k + 0.6, 0, TAU); ctx.stroke();
    ctx.fillStyle = PAL.glowWhite; ctx.beginPath(); ctx.arc(ex, ey, 1.8, 0, TAU); ctx.fill();
    // 后翅眼斑
    orb(ctx, -16 * k, 17, 5, PAL.neonViolet, 0.25);
    // 翅缘霓虹
    neon(ctx, [[-14 * k, -22 + up], [-32 * k, -24 + up], [-34 * k, -10 + up * 0.5]], PAL.neonViolet, 0.8);
    ctx.restore();
  }
  orb(ctx, -2.2, 13, 2.6, PAL.neonCyan, 0.5); orb(ctx, 2.2, 13, 2.6, PAL.neonCyan, 0.5);
  neon(ctx, [[0, -24], [0, -6]], PAL.neonMagenta, 1);
}


export const STAGE2_SPRITES: SpriteDef[] = [
  { id: 'e_lantern', w: 44, h: 56, radius: 15, draw: drawLantern, glow: glowLantern },
  { id: 'e_junk', w: 100, h: 170, radius: 34, draw: drawJunk, glow: glowJunk, anchors: { gunF: [0, 52], gunR: [0, -50] } },
  { id: 'e_rotor', w: 60, h: 60, frames: ROTOR_FRAMES, radius: 20, draw: drawRotor, glow: glowRotor },
  { id: 'e_moth', w: 70, h: 56, frames: 2, radius: 20, draw: drawMoth, glow: glowMoth },
  ...RIVER_BOSSES,
];

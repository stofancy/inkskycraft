// 朱雀机的活动甲片。保留小满分镜的白瓷机身，朱漆、青玉和紫檀只换飞羽与翼根的镶嵌。
import { PAL, brushStroke, dryBrush, glowDot, inkOutline } from './style';
import type { SpriteDef } from './types';

type Ctx = CanvasRenderingContext2D;
type Pigment = string | CanvasGradient;
const ink = '#1d1518', glint = '#fff2bb';
const brass = [glint, PAL.gold, '#a6612b', '#502b22', '#eba856'];
const plate = ['#57757a', '#172d31', '#0d1821', '#372523'];
const enamel = [
  ['#ffbd64', '#f55224', '#b02616', '#640f18'],
  ['#d4fff1', '#49e8d4', '#147f80', '#133449'],
  ['#ffdaa3', '#e5a4ff', '#9440ba', '#361856'],
];

function tint(c: Ctx, x: number, y: number, u: number, v: number, colors: string[]) {
  const g = c.createLinearGradient(x, y, u, v);
  colors.forEach((s, i) => g.addColorStop(i / (colors.length - 1), s));
  return g;
}

function fill(c: Ctx, path: string, color: Pigment, edge = 0) {
  const p = new Path2D(path);
  c.fillStyle = color;
  c.fill(p);
  if (edge) inkOutline(c, p, edge, ink);
  return p;
}

function line(c: Ctx, path: string, color: Pigment, width: number) {
  c.strokeStyle = color;
  c.lineWidth = width;
  c.stroke(new Path2D(path));
}

function disc(c: Ctx, x: number, y: number, r: number, color: Pigment) {
  c.fillStyle = color;
  c.beginPath(); c.arc(x, y, r, 0, Math.PI * 2); c.fill();
}

// 每片独立绕铜轴转动。长脊下的两道缺口让相邻羽片之间仍能看到一线天光。
function quill(c: Ctx, f: number) {
  c.translate(-17, -8);
  const shell = fill(c, 'M-3 4 Q-6 -3 1 -6 C15 -9 25 0 32 10 Q37 16 42 19 Q34 19 24 14 L27 18 Q18 15 12 10 L13 13 Q4 10 -3 4Z',
    tint(c, 10, -5, 3, 9, plate), 2);
  const hue = enamel[f];
  fill(c, 'M1 -3 C15 -10 25 1 31 9 Q35 15 40 18 Q27 14 20 8 L22 11 L10 4 L11 7Z',
    tint(c, 14, -5, 7, 8, hue));
  dryBrush(c, shell, [-3, -5, 42, 24], glint, { count: 45, len: 4, width: .6, angle: .48, alpha: .19 });
  brushStroke(c, [[1,-3],[10,-3.9],[20,-.2],[28,7],[38,17]], 2.1, .45, PAL.gold);
  brushStroke(c, [[5,-3.8],[11,-3.8],[19,-.9]], 1, .3, glint);
  fill(c, 'M11 1 Q22 2 29 11 Q20 5 11 1', hue[0]);
  line(c, 'M1 2 Q8 5 11 9 M14 7 L21 13', PAL.gold2, .95);
}

// 迎风的覆羽是硬甲，镶牙白瓷片和宝石，压住飞羽根部。
function shoulder(c: Ctx, f: number) {
  c.translate(-11, -1);
  const p = fill(c, 'M-5 7 Q-4 -9 6 -11 Q20 -9 29 4 C21 1 14 4 11 12 L10 8 L4 15Z',
    tint(c, 4, -8, 15, 10, brass), 2);
  dryBrush(c, p, [-5, -11, 34, 25], PAL.paper, { count: 30, alpha: .2, len: 5 });
  fill(c, 'M-2 6 Q0 -5 6 -8 Q16 -7 24 1 Q15 0 10 7 L9 4 L4 11Z', tint(c, 12, -9, 8, 6, plate), .8);
  fill(c, 'M3 -4 Q11 -9 21 0 Q13 -3 6 2Z', tint(c, 7, -6, 9, 1, enamel[f]));
  brushStroke(c, [[-1,-1],[6,-10],[16,-7.1],[24,-1]], 2.4, .4, glint);
  disc(c, 4, 3, 5.1, ink);
  disc(c, 4, 3, 4, tint(c, 2, -1, 6, 6, brass));
  disc(c, 4, 3, 2.3, PAL.iron2);
  disc(c, 3.4, 2, 1.2, enamel[f][0]);
}

function keel(c: Ctx) {
  c.translate(0, 14);
  // 双喷口包住分镜的尾部，齿轮轴心直接对准机心，后坐不带动轴心。
  for (const side of [-1, 1]) {
    c.save(); c.scale(side, 1);
    fill(c, 'M2 8 L16 1 L13 23 L4 26Z', tint(c, 3, 13, 15, 14, brass), 1.8);
    line(c, 'M4 19 L13 17 M4 22 L12 21', ink, 1.6);
    line(c, 'M5 24 L11 23', glint, 2);
    fill(c, 'M0 -13 C9 -16 13 -18 18 -25 Q21 4 15 14 L12 11 L7 18 L0 23 Z',
      tint(c, 4, -10, 12, 15, plate), 1.9);
    fill(c, 'M0 -10 Q10 -12 16 -19 Q14 -6 16 -2 L11 7 L2 15 Z',
      tint(c, 2, -15, 12, 8, enamel[0]));
    brushStroke(c, [[0,-12],[10,-15],[17,-23]], 2.4, .6, glint);
    brushStroke(c, [[0,20],[9,13],[15,5],[18,-13]], 1.9, .38, PAL.gold);
    // 额冠沿原画红脊收至喙尖，机侧保留大块瓷白。
    fill(c, 'M0 -12 L3 -18 Q7 -31 14 -38 Q9 -37 5 -33 L0 -51Z', tint(c, 2, -43, 4, -16, enamel[0]), .9);
    brushStroke(c, [[1,-16],[5,-30],[13,-37]], 1.7, .26, glint);
    c.restore();
  }
  disc(c, 0, 0, 12, ink);
  disc(c, 0, 0, 10.6, tint(c, -4, -10, 3, 10, brass));
  disc(c, 0, 0, 8, '#09212b');
  line(c, 'M-6 1 Q-7 -5 -1 -6 M6 -1 Q7 5 1 6', PAL.gold2, 1.2);
  disc(c, 0, 0, 3.2, glint);
}

// 青束的引光片贴在机颈两侧，逐渐向喙端合拢。
function guide(c: Ctx) {
  c.translate(0, 13);
  fill(c, 'M-4 2 Q-6 -10 0 -33 L4 -17 L4 2 L0 6Z', tint(c, -5, -12, 4, -13, brass), 1.6);
  fill(c, 'M-2 0 L0 -28 L2.5 -16 L1 3Z', tint(c, 0, -27, 0, 2, enamel[1]));
}

export const ZHUQUE_PARTS: SpriteDef[] = [
  { id: 'player_quill', w: 58, h: 38, pivot: [-17, -8], frames: 3, draw: quill },
  { id: 'player_shoulder', w: 46, h: 36, pivot: [-11, -1], frames: 3, draw: shoulder },
  { id: 'player_keel', w: 48, h: 92, pivot: [0, 14], draw: keel },
  { id: 'player_guide', w: 22, h: 48, pivot: [0, 13], draw: guide, glow(c) {
    glowDot(c, 0, -12, 9, '#6bfacf', .18);
    line(c, 'M0 12 L0 -14', '#bffff1', 2.6);
  } },
  // 整片投影留足透明边，避免把分镜裁切处的尾焰和矩形边缘投到山水上。
  { id: 'player_shadow', w: 66, h: 120, pivot: [0, 17], draw(c) {
    fill(c, 'M0 -45 Q26 -4 13 37 L0 42 L-13 37 Q-26 -4 0 -45Z', ink);
  } },
];

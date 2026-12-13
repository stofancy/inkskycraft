// 朱雀机的活动甲片。额冠、胸甲和飞羽共用朱、青、紫三帧，中心铜轴在换色、开火时保持不动。
import { PAL, brushStroke, dryBrush, glowDot, inkOutline } from './style';
import type { SpriteDef } from './types';

type Ctx = CanvasRenderingContext2D;
type Pigment = string | CanvasGradient;
const ink = '#1d1518', glint = '#fff2bb';
const brass = [glint, PAL.gold, '#a6612b', '#502b22', '#eba856'];
const plate = ['#57757a', '#172d31', '#0d1821', '#372523'];
const enamel = [
  ['#ffcf77', '#ff5425', '#bf2815', '#680d19'],
  ['#cafff0', '#31e9dc', '#078897', '#103350'],
  ['#f6dcff', '#d792ff', '#8c3ed4', '#39125a'],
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
  const shell = fill(c, 'M-3 4 Q-6 -3 1 -6 C15 -9 27 6 43 19 Q32 17 25 13 L30 18 Q17 15 11 9 L13 14 Q4 10 -3 4Z',
    tint(c, 10, -5, 3, 9, plate), 1.8);
  const hue = enamel[f];
  fill(c, 'M1 -3 C14 -10 25 4 41 18 Q29 15 20 8 L24 13 L10 5 L11 9Z',
    tint(c, 20, -1, 15, 10, hue));
  dryBrush(c, shell, [-3, -5, 42, 24], glint, { count: 45, len: 4, width: .6, angle: .48, alpha: .19 });
  brushStroke(c, [[1,-3],[10,-3.9],[20,.9],[28,7],[38,16]], 2.1, .45, PAL.gold);
  brushStroke(c, [[5,-3.8],[11,-3.8],[19,.4]], 1, .3, glint);
  fill(c, 'M9 1 Q22 3 30 12 Q20 5 9 1', hue[0]);
  // 羽尖火舌、青玉刃和雷纹。光停在羽片上，不朝弹道散出亮点。
  brushStroke(c, f === 0 ? [[22,6],[29,11],[36,16],[40,18]]
    : f === 1 ? [[16,-2],[24,3],[33,13],[40,18]]
    : [[16,0],[27,9],[24,5],[37,16]], 2.2, .45, hue[0]);
  line(c, 'M1 2 Q8 5 11 9 M14 7 L21 13', PAL.gold2, .95);
}

// 迎风的覆羽是硬甲，镶牙白瓷片和宝石，压住飞羽根部。
function shoulder(c: Ctx, f: number) {
  c.translate(-11, -1);
  const p = fill(c, 'M-5 7 Q-4 -9 6 -13 Q16 -7 30 4 C21 1 14 4 11 12 L10 8 L4 15Z',
    tint(c, 4, -8, 15, 10, brass), 2);
  dryBrush(c, p, [-5, -11, 34, 25], PAL.paper, { count: 30, alpha: .2, len: 5 });
  fill(c, 'M-2 6 Q0 -5 6 -10 Q15 -6 25 1 Q15 0 10 7 L9 4 L4 11Z', tint(c, 12, -9, 8, 6, plate), .8);
  fill(c, 'M1 -4 Q6 -11 10 -8 L24 0 Q14 -1 8 5L6 1Z', tint(c, 7, -7, 9, 3, enamel[f]));
  brushStroke(c, [[-1,-1],[6,-11],[16,-5],[24,-.5]], 2.4, .4, glint);
  disc(c, 8, 0, 5, ink);
  disc(c, 8, 0, 4.2, tint(c, 5, -5, 10, 4, brass));
  disc(c, 8, 0, 2.3, PAL.iron2);
  disc(c, 7.4, -1, 1.1, enamel[f][0]);
}

// 朱冠外翻如火，青冠收窄给引光片让位，紫冠分叉引雷。白瓷机首仍露出喙尖与两侧。
function crest(c: Ctx, f: number) {
  const hue = enamel[f];
  const head = fill(c, 'M0 -53 Q14 -38 14 -21 L0 -11 L-14 -21 Q-14 -38 0 -53Z',
    tint(c, -8, -39, 13, -28, hue), 1.7);
  dryBrush(c, head, [-14, -52, 28, 41], glint, { count: 40, len: 9, width: .7, angle: 1.3, alpha: .21 });
  fill(c, 'M0 -51 L6 -32 L0 -14 L-6 -32Z', tint(c, -5, -35, 5, -33, hue));
  brushStroke(c, [[0,-53],[-.6,-43],[0,-14]], 1.85, .45, glint);
  fill(c, 'M0 -37 C6 -31 6 -24 0 -14 C-6 -24 -6 -31 0 -37Z', tint(c, -4, -31, 4, -25, plate), 1.2);
  brushStroke(c, [[-1,-35],[-3,-30],[-2,-21]], 1.5, .4, hue[0]);
  line(c, 'M-4 -27 Q0 -30 4 -27', PAL.gold, 1.1);
  for (const side of [-1, 1]) {
    c.save(); c.scale(side, 1);
    const ridge = f === 0 ? 'M3 -15 C6 -34 18 -29 21 -40 Q20 -28 13 -24 L17 -24 Q16 -20 3 -15Z'
      : f === 1 ? 'M3 -15 Q4 -30 11 -37 Q16 -24 3 -15Z'
      : 'M3 -15 L11 -35 L13 -32 L22 -44 L17 -29 L20 -30 L12 -19Z';
    fill(c, ridge, tint(c, 6, -33, 12, -22, hue), 1.6);
    brushStroke(c, [[3,-16],[7,-26],[12,-31]], 1.75, .5, glint);
    // 镂空眉甲与瓷白颊羽。
    fill(c, 'M4 -15 Q9 -25 16 -26 Q15 -16 4 -15Z', ink);
    fill(c, 'M6 -17 Q10 -22 14 -23 Q12 -18 6 -17Z', hue[0]);
    c.restore();
  }
}

function keel(c: Ctx, f: number) {
  c.translate(0, 12);
  const hue = enamel[f];
  crest(c, f);
  // 铜喷口的边缘比尾焰更暗，收油时也能分清双发。
  for (const side of [-1, 1]) {
    c.save(); c.scale(side, 1);
    // 外侧纵向甲条压住翼根，给短翼留出折叠的关节。
    fill(c, 'M13 -14 L20 -8 Q24 8 18 24 L13 18Z', tint(c, 12, 1, 23, 1, brass), 1.4);
    fill(c, 'M15 -7 L19 -5 L20 6 L17 17Z', tint(c, 19, -6, 16, 13, hue));
    line(c, 'M16 9 L21 5 M16 13 L21 9', ink, 1.2);
    fill(c, 'M2 8 L16 1 L13 23 L4 26Z', tint(c, 3, 13, 15, 14, brass), 1.8);
    line(c, 'M4 19 L13 17 M4 22 L12 21', ink, 1.6);
    line(c, 'M5 24 L11 23', hue[0], 2);
    fill(c, 'M0 -14 C9 -16 13 -18 17 -24 Q17 3 12 11 L7 18 L0 32 Z',
      tint(c, 4, -10, 12, 15, plate), 1.9);
    fill(c, 'M0 -13 Q10 -13 15 -20 Q15 -6 14 3 L9 13 L1 24Z',
      tint(c, 3, -17, 13, 11, hue));
    brushStroke(c, [[0,-13],[10,-16],[17,-23]], 2.2, .7, glint);
    brushStroke(c, [[0,27],[6,15],[13,7],[16,-13]], 1.9, .38, PAL.gold);
    brushStroke(c, [[2,16],[10,9],[14,-4]], 1.35, .2, hue[0]);
    c.restore();
  }
  // 机心与集中判定共用深色底和白点，金属装饰止于外缘。
  disc(c, 0, 0, 12.5, ink);
  disc(c, 0, 0, 11, tint(c, -4, -10, 3, 10, brass));
  disc(c, 0, 0, 8.6, '#051216');
  disc(c, 0, 0, 3.2, '#fffef1');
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
  { id: 'player_keel', w: 52, h: 96, pivot: [0, 12], frames: 3, draw: keel },
  { id: 'player_guide', w: 22, h: 48, pivot: [0, 13], draw: guide, glow(c) {
    glowDot(c, 0, -12, 9, '#6bfacf', .18);
    line(c, 'M0 12 L0 -14', '#bffff1', 2.6);
  } },
  // 整片投影留足透明边，避免把分镜裁切处的尾焰和矩形边缘投到山水上。
  { id: 'player_shadow', w: 66, h: 120, pivot: [0, 17], draw(c) {
    fill(c, 'M0 -45 Q26 -4 13 37 L0 42 L-13 37 Q-26 -4 0 -45Z', ink);
  } },
];

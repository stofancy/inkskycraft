// 百灯竞渡。灯身随船走，鱼尾落后半拍。菜单和战场共用同一盏灯。
import { TAU } from '../core/math';
import { ell, type Ctx } from './b2_helpers';
import { brushStroke, dryBrush, glowDot, goldTrim, inkOutline, PAL } from './style';
import type { SpriteDef } from './types';

const widths = { lamp: 68, wisp: 32, bloom: 104 };
type Kind = keyof typeof widths;
type Color = string | CanvasGradient;
const ink = '#341225', ivory = '#fff8c5', gilt = '#ffda72';
const silk = 'M-14 -28C-35 -22 -35 8 -14 15Q0 20 14 15C35 8 35 -22 14 -28Q0 -33 -14 -28Z';
const paper = 'M-6 -27C-16 -20 -17 7 -6 15Q0 18 6 15C17 7 16 -20 6 -27Q0 -31 -6 -27Z';

function fill(c: Ctx, shape: string | Path2D, color: Color, border = 0) {
  const p = typeof shape === 'string' ? new Path2D(shape) : shape;
  c.fillStyle = color;
  c.fill(p);
  if (border) inkOutline(c, p, border, ink);
  return p;
}

function stroke(c: Ctx, path: string, color: Color, width: number) {
  c.strokeStyle = color;
  c.lineWidth = width;
  c.stroke(new Path2D(path));
}

function enamel(c: Ctx, top: number, bottom: number, ...colors: string[]) {
  const g = c.createLinearGradient(0, top, 0, bottom);
  colors.forEach((color, i) => g.addColorStop(i / (colors.length - 1), color));
  return g;
}

function tail(c: Ctx, t: number, gold: boolean) {
  c.save();
  c.translate(0, 20);
  c.rotate(.28 * Math.sin(t));
  const dye = enamel(c, 2, 20, ink, gold ? gilt : PAL.cinnabar, gold ? ivory : '#ff6831');
  for (const side of [-1, 1]) {
    c.save();
    c.scale(side, 1);
    c.rotate(.12 * Math.cos(t - .8));
    const fin = fill(c, 'M0 2C-2 11 5 20 15 18Q10 15 10 11Q9 4 0 2Z', dye, 1.6);
    goldTrim(c, fin, .95);
    brushStroke(c, [[2, 5], [5, 11], [12, 17]], 1.5, .25, gilt);
    brushStroke(c, [[2, 7], [3, 16], [9, 21]], 1.8, .5, gold ? ivory : '#ff6e34');
    c.restore();
  }
  fill(c, ell(0, 2, 3.6).path, enamel(c, -2, 6, ivory, PAL.gold, '#a54c1c'), 1.2);
  c.restore();
}

// 烛芯在纸窗后摆动，亮部留在纸上，竹骨和朱漆不参与叠光。
function fire(c: Ctx, t: number, glow: boolean) {
  c.save();
  c.translate(0, 5);
  c.transform(1, 0, .13 * Math.sin(t), 1 + .12 * Math.cos(t * 2 + .6), 0, 0);
  const flame = 'M0 3C-11 1 -9 -8 -4 -13L-4 -8Q3 -15 -1 -22C7 -19 10 -9 7 -3Q6 2 0 3Z';
  fill(c, flame, glow ? '#bc4708' : enamel(c, -22, 3, '#d42e0d', '#ef4310', '#ff9c29'));
  fill(c, 'M0 2Q-7 -1 1 -12Q0 -7 4 -5Q6 0 0 2Z', PAL.glowWhite);
  c.restore();
}

function lantern(c: Ctx, t: number, wisp: boolean, glow: boolean) {
  if (glow) {
    fill(c, paper, wisp ? '#f89d26' : '#8a3609');
    glowDot(c, 0, -6, 13 + 2 * Math.sin(t), '#ffb424', .22);
  } else {
    tail(c, t, wisp);
    const ring = ell(0, -35, 5).path;
    inkOutline(c, ring, 4, ink);
    goldTrim(c, ring, 2.3);
    const lacquer = enamel(c, -29, 16, '#75132b', '#ef250c', '#ff5819', '#ae0b1d', '#510c24');
    const cover = fill(c, silk, wisp ? enamel(c, -29, 16, '#d8560e', ivory, '#f9890b') : lacquer, 3.7);
    goldTrim(c, cover, 1.8);
    const warm = enamel(c, -27, 16, '#f47819', gilt, ivory, '#ffb730', '#f44a0e');
    const window = fill(c, paper, warm);
    if (!wisp) {
      dryBrush(c, cover, [-30, -30, 60, 48], '#ffe9ac', {count: 154, width: .5, len: 4, alpha: .32});
      dryBrush(c, window, [-14, -27, 28, 43], '#bd491a', {count: 78, width: .45, len: 6, alpha: .25});
      for (let y = -22; y < 14; y += 4) {
        stroke(c, `M-21 ${y}q21 5 42 0`, '#81221a44', .6);
      }
      for (const side of [-1, 1]) {
        c.save();
        c.scale(side, 1);
        const rib = 'M10 -27C27 -21 28 5 11 15';
        stroke(c, rib, '#841719', 2.7);
        stroke(c, rib, '#ff8e3d', 1.2);
        stroke(c, 'M22 -18Q30 -7 23 5', '#ffbc5a', 1.55);
        stroke(c, 'M11 -16Q20 -12 18 -6Q14 0 13 -5Q13 -9 17 -8M18 -4Q20 0 12 6', gilt, 1.55);
        c.restore();
      }
    }
    goldTrim(c, window, wisp ? 2.3 : 1.35);
    for (const y of [-29, 16]) {
      const band = fill(c, `M-15 ${y - 3}q15 3 30 0v6q-15 4 -30 0Z`, ink, 2.8);
      goldTrim(c, band, 1.7);
      for (const x of [-10, -5, 0, 5, 10]) fill(c, ell(x, y + 1.5, 1.15).path, gilt);
    }
  }
  fire(c, t, glow);
  // 铜箍的高光沿着弧面缓慢游动。
  c.save();
  c.translate(-11 + 3 * Math.sin(t), -26);
  const s = 1 + .28 * Math.cos(t);
  c.scale(s, s);
  fill(c, 'M0 -6Q1 -1 6 0Q1 1 0 6Q-1 1 -6 0Q-1 -1 0 -6Z', ivory);
  c.restore();
}

// 集齐五灯，灯后各开一瓣莲花，五点金光顺着花缘依次亮起。
function blossom(c: Ctx, t: number, glow: boolean) {
  const petal = 'M0 10C-15 -10 -24 -29 0 -49C24 -29 15 -10 0 10Z';
  const color = enamel(c, -49, 30, ivory, '#ffa83b', PAL.cinnabar, PAL.lacquer);
  for (const i of [0, -1, 1, -2, 2]) {
    c.save();
    c.rotate(i * (TAU / 5 + .028 * Math.sin(t)));
    if (!glow) {
      goldTrim(c, fill(c, petal, color, 3), 1.8);
      fill(c, 'M0 -43Q-15 -27 0 -19Q15 -27 0 -43Z', '#ed541b');
      stroke(c, 'M-9 -26Q-8 -34 0 -45Q8 -34 9 -26M0 -43V-26', '#fff5af', 1.4);
    }
    glowDot(c, 0, -45, 6 + 2 * Math.cos(t - i * TAU / 5), '#ffba3c', .42);
    c.restore();
  }
}

function draw(c: Ctx, frame: number, kind: Kind, glow: boolean) {
  const t = frame * TAU / 6;
  c.save();
  c.lineJoin = c.lineCap = 'round';
  if (kind === 'bloom') blossom(c, t, glow);
  if (kind === 'wisp') c.scale(.43, .43);
  lantern(c, t, kind === 'wisp', glow);
  c.restore();
}

function sprite(kind: Kind, h: number, radius: number): SpriteDef {
  return { id: 'festival_' + kind, w: widths[kind], h, radius, frames: 6,
    draw: (c, f) => draw(c, f, kind, false),
    glow: (c, f) => draw(c, f, kind, true) };
}

export const FESTIVAL_SPRITES: SpriteDef[] = [
  sprite('lamp', 88, 26), sprite('wisp', 40, 11), sprite('bloom', 110, 45),
];

/** 菜单以中心定位，宽度按图框缩放，帧号可循环或连续传入。 */
export function drawFestivalLamp(c: Ctx, x: number, y: number, width = 64, frame = 0, kind: Kind = 'lamp') {
  const scale = width / widths[kind];
  c.save();
  c.translate(x, y);
  c.scale(scale, scale);
  draw(c, frame, kind, false);
  c.restore();
}

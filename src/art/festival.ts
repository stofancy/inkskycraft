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
  return { id: 'festival_' + kind, w: widths[kind], h, radius, frames: 6, softGlow: true,
    draw: (c, f) => draw(c, f, kind, false),
    glow: (c, f) => draw(c, f, kind, true) };
}

// 图集取 112×60，实战按原笔触大小还原。鱼吻到尾梢约 128，须尖另留 6 像素。
export const KOI_SCALE = 1.28;

// 锦鲤侧身跃起。尾柄承接腰部的摆动，上下两叶的软鳍再迟半拍舒展。
function koiTail(c: Ctx, t: number, swing: number, glow: boolean) {
  c.save();
  c.translate(-28, swing);
  c.rotate(-.195 * Math.sin(t - 1.85));
  c.scale(1, .89);
  const paint = c.createLinearGradient(0, 0, -33, 0);
  paint.addColorStop(0, '#99112a'); paint.addColorStop(.46, '#fa3821');
  paint.addColorStop(.8, '#ffad18'); paint.addColorStop(1, ivory);
  for (const sign of [-1, 1]) {
    c.save();
    c.scale(1, sign);
    c.rotate(.13 * Math.cos(t - 2.15 + sign * .6));
    const edge = 'M4 0C-6 -7 -13 -21 -34 -23Q-27 -17 -29 -12Q-25 -13 -24 -8Q-17 0 -7 1Z';
    if (!glow) {
      goldTrim(c, fill(c, edge, paint, 3.2), 1.5);
      stroke(c, 'M-4 -2Q-13 -13 -28 -19M-6 -2Q-17 -10 -25 -11', '#a52020', 1.1);
      stroke(c, 'M-6 -4Q-15 -16 -31 -21M-7 -2Q-17 -12 -27 -13', gilt, 1.7);
      brushStroke(c, [[-5, -3], [-17, -6], [-28, -3]], 1.9, .3, gilt);
    } else {
      stroke(c, 'M-7 -8Q-16 -19 -32 -22M-14 -6L-27 -13', '#f88919', 2.4);
      glowDot(c, -29, -20, 4, '#ff9820');
    }
    c.restore();
  }
  c.restore();
}

function koi(c: Ctx, frame: number, glow: boolean) {
  const t = frame * TAU / 8, swing = 6 * Math.sin(t - .6);
  c.save();
  c.lineCap = c.lineJoin = 'round';
  c.scale(1 / KOI_SCALE, 1 / KOI_SCALE);
  c.transform(1, .035 * Math.sin(t + 1), 0, 1, 0, 0);
  koiTail(c, t, swing, glow);
  if (!glow) {
    const vermilion = enamel(c, -21, 16, '#ffae1a', '#fb3915', '#c3171b', '#84122b');
    // 背鳍、腹鳍藏在鱼身背面。腰背两条弧线共用尾柄的位移。
    c.save();
    c.rotate(-.1 * Math.cos(t));
    goldTrim(c, fill(c, 'M-20 -9Q-24 -23 -8 -26L-9 -29Q6 -33 21 -18L8 -7Z', vermilion, 3), 1.4);
    stroke(c, 'M5 -20L-5 -29M-4 -18L-15 -23M-10 -15L-19 -18', gilt, 1.35);
    c.restore();
    goldTrim(c, fill(c, 'M1 11Q-8 25 -23 25Q-20 16 -11 8Z', PAL.cinnabar, 3), 1.3);
    const body = fill(c, `M-33 ${swing-5}C-16 ${swing-6} -15 -21 15 -21C36 -21 53 -13 60 -5L57 0Q60 4 54 7C42 16 28 21 11 20C-9 19 -13 ${swing+7} -33 ${swing+5}Q-29 ${swing} -33 ${swing-5}Z`,
      enamel(c, -21, 20, '#e08424', '#fff5b9', '#fffbe7', '#ffd683', '#c46829'), 3.6);
    c.save(); c.clip(body);
    fill(c, `M-36 ${swing-9}L-18 -15Q-8 -8 -17 -1Q-23 0 -26 ${swing+6}H-36Z`, vermilion);
    fill(c, 'M-13 -25H19Q23 -16 15 -10C15 1 5 6 -4 3Q-13 -1 -8 -10Z', vermilion);
    fill(c, 'M21 -24Q32 -14 30 -5Q35 -2 44 -5L56 -14L49 -24Z', '#ea2a10');
    fill(c, 'M18 -8Q26 -10 26 -1Q21 6 15 2Q11 -3 18 -8Z', '#ee3213');
    fill(c, 'M-10 6Q0 3 4 11Q5 18 -4 17Q-12 14 -10 6Z', PAL.cinnabar);
    const scales = new Path2D();
    for (let row = -2; row <= 2; row++) for (let col = -2; col < 4; col++) {
      const x = col * 9 + (row % 2 ? 4.5 : 0), y = row * 6 + swing * Math.max(0, -x / 34);
      scales.moveTo(x, y - 3);
      scales.quadraticCurveTo(x - 7, y, x, y + 3);
    }
    c.globalAlpha = .68; goldTrim(c, scales, 1);
    c.restore();
    dryBrush(c, body, [-29, -20, 81, 41], ivory, {count: 65, len: 3, width: .68, alpha: .38});
    goldTrim(c, body, 1.45);
    // 鳃盖、丹顶与一对卷须。眼神和须尖随抬头略微上扬。
    stroke(c, 'M33 -11Q24 5 38 12', '#a64c22', 2.2);
    stroke(c, 'M35 -11Q26 5 40 11', ivory, 1.9);
    fill(c, ell(44, -4.3, 6).path, gilt, 1.7);
    fill(c, ell(45, -4.3, 4.6).path, ink);
    fill(c, ell(46.5, -6, 1.8).path, '#fffef2');
    stroke(c, 'M59 -1Q56 2 51 1', '#852124', 1.9);
    const curl = 3 * Math.sin(t + .5);
    for (const barb of [`M56 3Q65 3 66 ${12+curl}Q66 ${19+curl} 61 ${16+curl}`,
      `M55 4C57 15 42 ${20+curl} 48 ${25+curl}`]) {
      stroke(c, barb, ink, 3.1); stroke(c, barb, gilt, 1.7);
    }
    c.save();
    c.translate(26, 7); c.rotate(.27 * Math.sin(t - 1));
    c.scale(1, .86 + .2 * Math.cos(t));
    const fin = fill(c, 'M0 0Q-9 -6 -24 13Q-20 14 -22 19Q-4 22 0 0Z',
      enamel(c, 0, 21, '#b91917', '#ff5718', '#fdb737', ivory), 2.4);
    goldTrim(c, fin, 1.2);
    stroke(c, 'M-3 2L-20 13M-3 3L-15 17M-3 4L-8 15', '#ffdc78', 1.35);
    c.restore();
  }
  // 掠过背鳞的金箔高光。自发光只落在闪点和尾梢，保留白底朱斑的对比。
  c.translate(5 + 11 * Math.sin(t), -13);
  if (glow) glowDot(c, 0, 0, 6, '#ffcc45');
  else fill(c, 'M0 -6Q1 -1 7 0Q1 1 0 6Q-1 1 -7 0Q-1 -1 0 -6Z', ivory);
  c.restore();
}

export const FESTIVAL_SPRITES: SpriteDef[] = [
  sprite('lamp', 88, 26), sprite('wisp', 40, 11), sprite('bloom', 110, 45),
  { id: 'festival_koi', w: 112, h: 60, radius: 25, frames: 8, softGlow: true,
    draw: (c, f) => koi(c, f, false), glow: (c, f) => koi(c, f, true) },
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

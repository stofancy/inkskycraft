// 晓山的机关。铜箍上的窄反光和纸鳍上的大折面负责远读，机身上的色光收在墨线内。
import { PAL, brushStroke, dryBrush, glowDot } from './style';
import { bevel, dots, orb, type Ctx } from './b1_helpers';

type Fill = string | CanvasGradient;
type Machine = { frames: number; paint(c: Ctx, phase: number): void; glow?(c: Ctx, frame: number): void };
const ink = '#1d171c', gilt = '#ffe5a1', edge = '#663a21', jade = '#93e5d8';

export function paintMachine(c: Ctx, machine: Machine, hull: Path2D, w: number, h: number, frame: number) {
  c.save();
  c.clip(hull);
  c.lineCap = c.lineJoin = 'round';
  c.fillStyle = '#23212a'; c.fill(hull);
  machine.paint(c, frame * 2 * Math.PI / machine.frames);
  // 铜面有暗角与磨损。纤维跟随机壳，换帧不闪烁。
  c.fillStyle = band(c, -w*.43,-h*.3,w*.36,h*.2, '#d4ecd94a','#fff9cf05','#8053371a','#170d283d');
  c.fill(hull);
  dryBrush(c, hull, [-w/2,-h/2,w,h], '#472712', {count: 72, width:.95, len:8, angle:-.7, alpha:.3});
  dryBrush(c, hull, [-w/2,-h/2,w,h], '#fff5c7', {count: 35, width:.7, len:5, angle:-.7, alpha:.48, seed:4});
  bevel(c,hull,'#f9cc8566','#1d161078',.65,1.15);
  c.restore();
}

function band(c: Ctx, x: number, y: number, u: number, v: number, ...colors: string[]) {
  const g = c.createLinearGradient(x, y, u, v);
  colors.forEach((color, i) => g.addColorStop(i / (colors.length - 1), color));
  return g;
}
function copper(c: Ctx, y: number, h: number) {
  return band(c, -3, y, 2, y+h, '#67412b', '#ffdb81', '#ad6d32', '#6c3927', '#e7b467');
}
function paper(c: Ctx, y: number, h: number) {
  return band(c, -4, y, 4, y+h, '#fffbea', PAL.paper, '#ceb489', '#79604a');
}
function stroke(c: Ctx, d: string, color: Fill, size: number) {
  c.lineWidth = size; c.strokeStyle = color; c.stroke(new Path2D(d));
}
function panel(c: Ctx, d: string, paint: Fill, size = 1.6) {
  const p = new Path2D(d);
  c.fillStyle = paint; c.fill(p);
  if (size) {
    if (size >= 1.35) bevel(c, p, '#fff2b485', '#170b2099', 1.3, 1.25);
    c.strokeStyle = ink; c.lineWidth = size; c.stroke(p);
  }
}
function pair(c: Ctx, fn: (side: number) => void) {
  for (const side of [-1, 1]) {
    c.save(); c.scale(side, 1); fn(side); c.restore();
  }
}
// 同心铜轴压住关节，螺钉随连杆转动。
function axle(c: Ctx, x: number, y: number, r: number, angle = 0) {
  orb(c, x, y, r, '#fff0b0', '#875023', ink);
  c.save(); c.translate(x, y); c.rotate(angle);
  c.beginPath(); c.moveTo(-r*.52, 0); c.lineTo(r*.52, 0);
  c.lineWidth = r*.38; c.strokeStyle = edge; c.stroke();
  c.restore();
}

// 滑镖。上方收风扇，两轮交替推杆，横刃底部留一道连续的冷光。
function skater(c: Ctx, t: number) {
  const brass = copper(c, 14, 20);
  const blade = band(c, 0, 26, 1, 36, '#9c7651','#f9ebce','#87bab6','#355569','#e3eee7');
  pair(c, side => {
    panel(c, 'M0-35L26-14L7-15L0-9Z', paper(c, -29, 14));
    panel(c, 'M0-34L21-18L8-20L0-12Z', PAL.verdigris2, .85);
    stroke(c, 'M2-31L10-20L22-16', gilt, 1.3);
    stroke(c, 'M9-26L15-20L11-21', PAL.cinnabar2, 1.65);
    panel(c, 'M2-8L9-9L10 10L16 21L4 24Z', copper(c,-6,24));
    panel(c, 'M0 14Q10 10 17 21L39 28L17 32L0 26Z', brass);
    panel(c, 'M4 18Q13 15 19 26L6 24Z', PAL.verdigris, 1.15);
    const k = Math.sin(t) * side;
    c.save(); c.translate(5, 17); c.rotate(.29 * k);
    panel(c, 'M-2 1L-1-23L2-23L3 1Z', band(c, -2,0,3,0,edge,gilt,edge));
    c.restore();
    stroke(c, 'M24 26L32 28', gilt, 1.4);
    axle(c, 11, 21, 4.4, t*.5);
  });
  panel(c, 'M-38 28Q0 34 38 28L36 35L-37 35Z', blade);
  stroke(c,'M-34 33H30', '#d8f2e9', 1.55);
  panel(c, 'M0-31L8-15L5 8L0 23L-5 8L-8-15Z', copper(c,-23,39), 1.9);
  stroke(c,'M0-25V-7M0 5V14',gilt,1.5);
  panel(c,'M-6-15L0-19L6-15L5-4L0 1L-5-4Z',PAL.verdigris2,1.4);
  stroke(c,'M-3-13L0-15L3-13M-3-9L0-11L3-9',gilt,1.05);
  stroke(c,'M-3-6L0-3L3-6','#da7540',1.85);
  dots(c,[[-24,29],[24,29]],1.3,gilt);
}

// 墨獭。长尾包覆铜节，双鳍一前一后翻动，浅色口鼻与墨眉组成獭面。
function otter(c: Ctx, t: number) {
  const fur = band(c,-9,-17,8,20,'#9fc4ad',PAL.verdigris,'#184446','#0d2735');
  panel(c,'M-25-38L-13-43L7-21L10-14L-10-12L-10-23Z',fur);
  for(let i=0;i<3;i++){
    const x=-16+i*5, y=-36+i*5;
    c.save(); c.translate(x,y); c.rotate(-.66+.14*Math.sin(t-i*.8));
    panel(c,'M-6 0Q0 4 6 0V4Q0 8-6 4Z',copper(c,0,5),1);
    c.restore();
  }
  pair(c, side => {
    const k = side * Math.sin(t);
    panel(c,'M6-8L26-11L16 4L27 9L30 22L9 18L5 7Z',fur);
    c.save(); c.translate(10,0); c.rotate(k*.21);
    panel(c,'M-3 4Q5 1 12 9L18 20L2 16Z', paper(c,4,15));
    stroke(c,'M2 7Q8 10 13 18M2 11L6 17', edge,1.5);
    panel(c,'M0 1Q10-1 16 12L12 13Q5 6 1 8Z', copper(c,0,12));
    c.restore();
    panel(c,'M4-5L24-10L16-2L7 2Z',paper(c,-10,9),1.15);
  });
  panel(c,'M-11-10Q0-20 11-10L16 10L0 29L-16 10Z',fur,2);
  for(let i=0;i<3;i++){
    c.save(); c.translate(0,-11+i*5+1.4*Math.sin(t-i*.7));
    panel(c,'M-9 0Q0-6 9 0L6 4Q0 0-6 4Z',copper(c,-4,8),1.1);
    c.restore();
  }
  pair(c,()=>{
    axle(c,12,5,4.2);
    orb(c,12,5,2.2,'#ad7740',edge);
  });
  panel(c,'M-15 14Q-11 1 0 4Q11 1 15 14L6 21L0 34L-6 21Z',fur);
  pair(c,()=>{
    panel(c,'M0 14Q10 17 14 10Q17 21 4 25L0 30Z',paper(c,13,15),1.1);
    stroke(c,'M4 17L14 13M4 20L14 18M4 22L10 22',ink,1.1);
    orb(c,7,11,3,jade,'#10292e');
  });
  panel(c,'M-4 18Q0 16 4 18L0 22Z',ink,1);
  stroke(c,'M0 23V27',edge,1);
}

// 供墨盘。壳固定，六片涡叶绕墨眼转动，紫色铜管接向关卡里的供墨线。
function disc(c: Ctx, t: number) {
  const rim = copper(c,-31,52);
  pair(c,()=>{
    panel(c,'M2 12L18 10L31 35L19 38L7 25H0Z',copper(c,12,26));
    panel(c,'M11 17L17 16L26 32L21 34Z',PAL.lacquer,1.15);
    stroke(c,'M14 19L22 31','#ca9de9',2);
    panel(c,'M0-32L25-24L31-8L20 16L3 25Z',rim);
    stroke(c,'M2-30L22-23L28-9',gilt,1.6);
    dots(c,[[22,-20],[26,-11]],1.55,'#ebbd7c');
  });
  c.save(); c.translate(0,-4);
  const circle = (r:number, fill:Fill, contour:Fill, width:number)=>{
    c.beginPath();c.arc(0,0,r,0,2*Math.PI);
    c.fillStyle=fill;c.fill(); c.strokeStyle=contour;c.lineWidth=width;c.stroke();
  };
  circle(26, rim, ink, 2);
  stroke(c,'M-24-2A24 24 0 0 1 14-20',gilt,1.1);
  circle(22, '#172131', edge, 1.6);
  c.save(); c.rotate(t / 6);
  for(let i=0;i<6;i++){
    panel(c,'M-4-19Q4-22 12-16L3-7L-6-3Q3-11-4-19Z',paper(c,-20,16),1);
    stroke(c,'M-1-17L6-17L0-10M3-12L7-12','#826349',1.1);
    dots(c,[[0,-24]],1.2,gilt);
    c.rotate(Math.PI/3);
  }
  c.restore();
  circle(11, '#160f26', ink, 2);
  circle(9, '#291438', '#d39759', 2);
  panel(c,'M0-8Q0-3 6 0Q5 7 0 7Q-6 7-6 1Q-5-3 0-8Z',band(c,-5,-4,2,7,'#ddc7ff','#9458c7','#3b227b'),0);
  stroke(c,'M-3 0Q-5 3-1 4','#f2c3fd',1.6);
  c.restore();
}

// 灯狐。耳廓里的朱纸折面、狐目和颊纹远处仍能读清；灯笼绕额前铜轴轻摆。
function fox(c: Ctx, t: number) {
  const face=paper(c,-14,40), lacquer=band(c,-7,-25,6,11,'#e86c39',PAL.cinnabar2,'#521c22');
  pair(c,()=>{
    panel(c,'M4-10L9-26L16-16L31-32L29-3L15 14L0 28L0-10Z',copper(c,-31,43));
    panel(c,'M27-25L26-4L11 6L14-14Z',lacquer,1.35);
    panel(c,'M25-21Q19-12 25-6L13-1L15-13Z',face,1.05);
    panel(c,'M10-21L14-12L8-10Z',PAL.verdigris2,.9);
    stroke(c,'M14-8L21-15M14-4L20-8',edge,1.05);
    panel(c,'M7-13L25-6L20 7L11 16L0 29L0-11Z',face);
    brushStroke(c,[[4,0],[13,-1],[18,-5],[25,-5]],4,.9,PAL.cinnabar2);
    brushStroke(c,[[6,11],[17,8],[22,4]],2.5,.6,PAL.cinnabar2);
    panel(c,'M5 8Q5 2 20-1Q17 7 5 8Z',ink,1.5);
    stroke(c,'M8 6L14 3',jade,2);
    stroke(c,'M10 13L5 18',edge,1);
  });
  panel(c,'M-5 18L0 23L5 18Q0 16-5 18Z',ink,1.3);
  stroke(c,'M0 22V26',edge,1.2);
  c.save(); c.translate(0,-10); c.rotate(.25*Math.sin(t));
  panel(c,'M-4-2Q-10 4-5 10L0 13L5 10Q10 4 4-2Z',band(c,-7,0,7,0,'#b53919','#ffd27a','#fff6c3','#ffbb36','#b72c0f'),1.85);
  stroke(c,'M-3-1Q-6 4-3 10M3-1Q6 4 3 10','#943713',1);
  panel(c,'M-5 9H5L3 12H-3Z',copper(c,9,4),1.1);
  brushStroke(c,[[0,12],[0,16],[3*Math.cos(t),21]],2.2,1,PAL.cinnabar2);
  c.restore();
  axle(c,0,-10,2.25,.25*Math.sin(t));
}

// 剑梭。护手两翼压合，寒光沿剑脊滑向尖端。
function shuttle(c: Ctx, t: number) {
  const blade=band(c,-8,0,8,0,'#a4cec6','#fcf7d8','#9ea59c','#4f717c','#ddf2df');
  panel(c,'M-9-1H9L6 14L0 42L-6 14Z',blade,1);
  stroke(c,'M0 1V34','#304c55',1.7);
  stroke(c,'M-6 6L-3 19L-1 33','#fff4cd',1.25);
  const shine=4+24*t/(2*Math.PI);
  brushStroke(c,[[-5,shine+2],[-1,shine],[5,shine-3]],2.7,.5,'#edffff');
  pair(c,()=>{
    panel(c,'M10-33L1-21L2-1L9-7Z',copper(c,-32,25),1);
    panel(c,'M8-26L3-19L4-10L7-17Z',PAL.verdigris2,.95);
    c.save();c.translate(0,-3+2*Math.sin(t));
    panel(c,'M0-4L10-12L7 2L0 7Z',copper(c,-10,15),1.4);
    stroke(c,'M2 2L6-1L8-6',gilt,1.1);
    c.restore();
  });
  panel(c,'M0-15L4-8L0-2L-4-8Z',copper(c,-15,13),1.2);
  stroke(c,'M0-12L0-6',PAL.cinnabar2,1.7);
}

export const machines: Partial<Record<string, Machine>> = {
  dartskater: { frames: 4, paint: skater },
  inkotter: { frames: 4, paint: otter },
  arraydisc: { frames: 4, paint: disc, glow(c) {
    c.globalAlpha = .19;
    glowDot(c,0,-4,11,'#a245f9');
  } },
  lanternfox: { frames: 4, paint: fox, glow(c, frame) {
    c.globalAlpha = .33;
    glowDot(c,-1.25*Math.sin(frame*Math.PI/2),-5,10,'#ff9c2a');
  } },
  swordshuttle: { frames: 4, paint: shuttle },
};

// 第三幕「云垣断律」。每一帧在图集创建时绘制，发光与碰撞遮罩分开。
import { ell, type Ctx } from './b2_helpers';
import { dryBrush, PAL } from './style';
import type { SpriteDef } from './types';
import { thunderNode, thunderPillar } from './sprites_mechanisms';

type Paint = string | CanvasGradient;
type Motif = (c: Ctx, phase: number) => void;
const ink = '#160f20', gold = '#f6bd65', light = '#ffebbb', cinnabar = PAL.cinnabar;
const brass = ['#fff3ba', '#e5a557', '#854533', '#442332', '#cd8344'];
const iron = ['#a4acbc', '#4c5171', '#252540', '#111327'];
const pearl = ['#fffbe5', '#e3d5ae', '#8a7a7d', '#373148'];
const blue = ['#a2f2de', '#298c97', '#204663', '#13182d'];
const purple = ['#f3afec', '#925998', '#492954', '#1d142f'];
const jade = '#6cfff7', plum = '#ff8bd6', red = '#ff4433', tau = Math.PI * 2;

function shade(c: Ctx, colors: string[], y0: number, y1: number, dx = 0) {
  const g = c.createLinearGradient(0, y0, dx, y1);
  colors.forEach((color, i) => g.addColorStop(i / (colors.length - 1), color));
  return g;
}
function line(c: Ctx, d: string | Path2D, color: Paint, width: number) {
  c.strokeStyle = color;
  c.lineWidth = width;
  c.stroke(typeof d === 'string' ? new Path2D(d) : d);
}
function fill(c: Ctx, d: string | Path2D, paint: Paint, outline = 0) {
  const p = typeof d === 'string' ? new Path2D(d) : d;
  c.fillStyle = paint;
  c.fill(p);
  if (outline) line(c, p, ink, outline);
  return p;
}
function dot(c: Ctx, x: number, y: number, rx: number, color: Paint, width = 0, ry = rx) {
  fill(c, ell(x,y,rx,ry).path, color, width);
}
function sides(c: Ctx, draw: () => void) {
  for (const s of [-1, 1]) {
    c.save(); c.scale(s, 1); draw(); c.restore();
  }
}
// 铜钉嵌入暗槽。暗边让机关与亮云、锁敌光环之间仍有轮廓。
function stud(c: Ctx, x: number, y: number, r: number, color: string) {
  dot(c, x, y, r, shade(c, brass, y-r, y+r), 1.6);
  dot(c, x, y, r*.59, color, 1.2);
  dot(c, x-.12*r, y-.26*r, r*.22, light);
}

// 秤梁随本体偏转。小摆针独立游走，盘下的金火固定在两道光束的原点。
function balance(c: Ctx, t: number) {
  sides(c, () => {
    c.translate(40, 0);
    const cord = 'M0 -11 V10 L-8 21 M0 10 L8 21';
    line(c, cord, ink, 3.1);
    line(c, cord, gold, 1.55);
    for(let y=-6;y<=6;y+=4) line(c,`M-1 ${y} l2 -1`,ink,.9);
    dot(c, 0, 8, 2.8, gold, 1.5);
    const h = 14 + 2 * Math.sin(t);
    fill(c, `M-8 24 Q-5 18 -4 ${h+2} L-2 19 Q1 17 1 ${h-3} Q7 19 8 24Z`, cinnabar, 1.2);
    dot(c, 0, 21, 4, light, 0, 3.5);
    fill(c, 'M-11 20 Q0 25 11 20 C10 31 4 27 4 34 L0 38 L-4 34 C-4 27 -10 31 -11 20Z', shade(c, brass, 20, 35), 2.6);
    line(c, 'M-10 21 Q0 26 10 21 M-5 30 Q0 33 5 30', light, 1.5);
    line(c, 'M-9 24 L-6 28 L-4 26 M9 24 L6 28 L4 26',ink,1.1);
    dot(c, 0, 27, 2.3, red, 1.2);
    dot(c, 0, 35, 3, gold, 1.2);
  });
  // 两端翻起的鸱吻、贯穿中轴的刻度与铸金长梁。
  sides(c, () => {
    const beam = fill(c, 'M0 -15 Q38 -10 49 -20 Q52 -8 42 -6 L0 -6Z', shade(c, brass,-17,-4), 2.6);
    dryBrush(c,beam,[7,-16,41,10],ink,{angle:-.2,count:22,width:1.5,len:6});
    line(c, 'M11 -13 Q36 -11 46 -16', light, 1.4);
    for (let i=18;i<=32;i+=4) line(c,`M${i} -12 v${i%8?3:5}`,ink,1.35);
    stud(c,40,-11,4.7,cinnabar);
  });
  fill(c, 'M0 -31 L7 -22 L5 -12 L9 12 L4 19 L0 28 L-4 19 L-9 12 L-5 -12 L-7 -22Z', shade(c, brass,-31,28,11), 2.6);
  line(c,'M0 -27 V21 M-6 13 L0 17 L6 13',ink,2);
  line(c,'M-5 16 L0 20 L5 16 L0 25Z',gold,1.4);
  dot(c,0,-2,13,shade(c,brass,-15,11),2.4);
  dot(c,0,-2,10,shade(c,iron,-12,9),1.4);
  c.save(); c.translate(0,-2);
  for(let i=0;i<12;i++){
    c.rotate(tau/12);
    line(c,'M0 -10 V-8',gold,1.1);
  }
  c.restore();
  c.save(); c.translate(0,-2); c.rotate(.53*Math.sin(t));
  fill(c,'M0 -19 L4 -4 L0 15 L-4 -4Z',light,1.4);
  fill(c,'M0 -17 L3 -5 H0Z',cinnabar);
  c.restore();
  stud(c,0,-2,7,red);
}

function swordCrane(c: Ctx, t: number) {
  const beat = Math.sin(t);
  sides(c, () => {
    fill(c,'M0 0 Q-2 -18 0 -39 Q7 -33 7 -5Z',shade(c,iron,-40,-5),1.8);
    line(c,'M1 -33 L4 -14',gold,1.25);
    // 振翅由肩轴发力，外侧飞羽的幅度最大。双翼收拢时保留剑喙方向。
    c.translate(5,2);
    c.rotate(.065*beat);
    c.scale(.95+.05*Math.cos(t),1);
    fill(c,'M0 -5 C13 -12 26 -7 41 -18 Q37 -9 31 -6 L35 -7 Q31 1 25 2 L28 2 Q20 11 5 15Z',shade(c,iron,-16,12),2);
    for(let i=0;i<4;i++){
      const x=38-i*4, y=-14+i*6;
      const plume=fill(c,`M1 ${-5+i*4} Q23 ${y+4} ${x} ${y} Q${x-9} ${y+8} 0 ${i*4}Z`,shade(c,pearl,y+3,y+11,38),1.1);
      dryBrush(c,plume,[6,y,25,9],ink,{count:10,width:1.3,angle:-.7,len:5});
      line(c,`M${x-5} ${y+1.5} l-8 1.5`,gold,.95);
    }
    fill(c,'M0 -6 Q9 -10 22 -6 Q12 0 8 12 L0 16Z',shade(c,pearl,-9,12),1.5);
    line(c,'M2 12 Q9 4 18 0',gold,1.7);
    line(c,'M5 6 Q7 0 17 -4 L9 -3 L4 1',ink,1);
    line(c,'M2 -3 Q7 -6 14 -5',light,1.6);
  });
  fill(c,'M0 -19 C6 -10 12 -5 9 7 L4 19 L0 42 L-4 19 L-9 7 C-12 -5 -6 -10 0 -19Z',shade(c,pearl,-9,23,7),2.3);
  fill(c,'M0 -14 Q9 -3 5 5 L0 12 L-5 5 Q-9 -3 0 -14Z',shade(c,['#67142a',red,'#870c22'],-13,11),1.6);
  line(c,'M-3 -1 Q-3 -4 0 -9',light,1.4);
  fill(c,'M-5 14 L0 10 L5 14 L0 42Z',shade(c,brass,12,42),1.8);
  line(c,'M0 14 V34',light,1.3);
  sides(c,()=>{
    line(c,'M3 10 L8 6',ink,2.8);
    dot(c,6,8,1,gold);
  });
}

function thunderRay(c: Ctx, t: number) {
  sides(c, () => {
    c.rotate(.055*Math.cos(t));
    fill(c,'M0 -21 Q21 -10 47 -10 L38 17 Q20 10 8 14 L0 33Z',shade(c,blue,-17,16,8),2.6);
    fill(c,'M8 -11 Q31 -4 47 -10 L41 -2 L38 13 Q24 3 8 14 L20 1Z',shade(c,iron,-9,14),1.6);
    line(c,'M12 -6 Q25 -1 42 -6 L34 4 L27 2 L19 6',gold,1.6);
    for(let i=0;i<3;i++)line(c,`M${16+i*7} -2 l-4 9`,jade,1.2);
  });
  fill(c,'M0 -25 Q15 -12 13 6 L0 40 L-13 6 Q-15 -12 0 -25Z',shade(c,iron,-20,31,10),2.2);
  for(let i=0;i<5;i++){
    const y=i*7-18, w=6+5*Math.sin(i*.8);
    fill(c,`M${-w} ${y} l${w} 6 l${w} -6 L0 ${y+13}Z`,shade(c,brass,y+2,y+13),1.3);
  }
  line(c,'M0 -16 V24',ink,6);
  line(c,'M0 -16 V24',jade,2.4);
}

function sail(c: Ctx, t: number) {
  const swell = 4*Math.sin(t);
  line(c,'M0 -41 V28 M-5 15 L-32 22 M8 16 L32 22',ink,3);
  line(c,'M0 -41 V28',gold,1.5);
  const canvas = fill(c,`M-1 -36 Q${16+swell} -12 28 11 Q5 9 -21 15 Q-9 -6 -1 -36Z`,shade(c,blue,-33,12,14),2.2);
  dryBrush(c,canvas,[-20,-32,40,45],light,{count:45,angle:1.15,len:9});
  c.save(); c.clip(canvas);
  for(let i=0;i<5;i++){
    c.translate(0,i?8:0);
    line(c,'M-21 -17 Q0 -25 29 -22',ink,2.7);
    line(c,'M-21 -18 Q0 -26 29 -23',light,1.1);
  }
  c.restore();
  line(c,'M0 -32 L3 12',gold,2.4);
  fill(c,`M0 -39 Q5 -35 12 ${-36+swell} Q8 -30 0 -32Z`,cinnabar,1.6);
  fill(c,'M-39 17 Q-2 30 40 16 L25 34 Q0 39 -28 33Z',shade(c,iron,17,35),2.4);
  line(c,'M-35 21 Q0 33 35 21 M-23 32 Q0 36 21 32',gold,2);
  sides(c,()=>line(c,'M10 28 L20 29 L24 25',light,1.5));
  stud(c,0,26,7,jade);
}

// 两种法轮保留镂空，轮心小珠对应原来可命中的中心。只转动内圈，外刺占位固定。
function wheel(c: Ctx, t: number, sun: boolean) {
  const teeth = sun ? 8 : 3, r = sun ? 27 : 25, color = sun ? gold : plum;
  const ring = ell(0,0,r).path;
  line(c,ring,ink,14);
  line(c,ring,shade(c,sun?brass:purple,-31,31,15),10);
  line(c,ell(0,0,r-4).path,light,1.5);
  const ticks = sun ? 8 : 12;
  c.save(); c.rotate(t/ticks);
  for(let i=0;i<ticks;i++) {
    c.rotate(tau/ticks);
    line(c,'M-5 -26 l4 3 l4 -3 M5 -28 V-23',ink,2.7);
    line(c,'M-5 -27 l4 3 l4 -3 M5 -29 V-24',color,1.3);
  }
  c.restore();
  c.save();
  for(let i=0;i<teeth;i++){
    c.rotate(tau/teeth);
    fill(c,sun?'M-4 -30 L0 -40 L4 -30 L0 -26Z':'M-7 -28 Q0 -35 -1 -43 Q3 -34 7 -28 L0 -21Z',shade(c,brass,-40,-23),1.8);
    dot(c,0,-29,sun?2:3,color,1.2);
  }
  c.restore();
  if(sun){
    fill(c,'M-43 17 Q0 25 43 17 L31 30 Q0 34 -31 30Z',shade(c,iron,17,31),2.4);
    line(c,'M-36 22 Q0 29 36 22',gold,2);
    stud(c,0,25,6,gold);
  }
  dot(c,0,0,4.2,color,1.8);
}

function spider(c: Ctx, t: number) {
  sides(c,()=>{
    for(let i=0;i<4;i++){
      const x=30+i*3, y=-32+i*15, base=-14+i*8;
      const leg=`M9 ${base} L${x} ${y} L48 ${-23+i*15}`;
      line(c,leg,ink,2.15);
      line(c,leg,gold,1.05);
      dot(c,x,y,2.1,gold,1);
      // 电脉冲沿腿节传输，末端不移出原有网架。
      const u=.54+.34*Math.sin(t+i*.9);
      dot(c,9+(x-9)*u,base+(y-base)*u,1.7,plum);
    }
  });
  fill(c,'M0 -25 Q15 -8 10 5 L0 23 L-10 5 Q-15 -8 0 -25Z',shade(c,purple,-23,19,6),2.5);
  for(let i=0;i<3;i++){
    const y=i*5-12;
    line(c,`M-8 ${y} Q0 ${y+9} 8 ${y}`,gold,1.25);
  }
  stud(c,0,6,6.6,plum);
}

function whale(c: Ctx, t: number) {
  sides(c,()=>{
    c.rotate(.07*Math.cos(t));
    fill(c,'M28 4 Q41 9 47 18 Q37 13 23 20Z',shade(c,blue,6,20),2.5);
    line(c,'M30 12 L41 15',gold,1.3);
  });
  dot(c,0,0,34,shade(c,blue,-22,15,10),2.6,24);
  fill(c,'M-31 5 Q0 -6 31 5 C24 32 -24 32 -31 5Z',shade(c,pearl,1,25),2);
  sides(c,()=>{
    fill(c,'M4 -15 Q15 -24 30 -10 L26 -6 Q18 -14 4 -9Z',shade(c,iron,-21,-6),1.6);
    line(c,'M7 -14 Q18 -21 28 -11',gold,1.45);
    stud(c,23,1,5.4,jade);
    line(c,'M9 -8 L4 -2 L9 3',gold,1.5);
  });
  const gap=6+1.6*Math.sin(t);
  dot(c,0,14,18,ink,2,gap);
  dot(c,0,14,12,shade(c,blue,8,19),0,gap*.6);
  line(c,'M-9 21 Q0 24 9 21',gold,1.5);
}

function shuttle(c: Ctx, t: number) {
  fill(c,'M0 -43 L14 -6 L0 44 L-14 -6Z',shade(c,iron,-21,25,12),2.4);
  sides(c,()=>{
    c.rotate(.105*Math.sin(t));
    fill(c,'M0 -16 Q21 -15 28 -6 L4 7Z',shade(c,brass,-15,6),2);
    line(c,'M20 -7 L8 -3',jade,1.8);
  });
  fill(c,'M0 -29 Q10 -2 7 9 L0 39 L-7 9 Q-10 -2 0 -29Z',shade(c,blue,-19,26,5),1.7);
  line(c,'M0 -18 V28',jade,1.8);
  stud(c,0,0,6,jade);
}

function lawblade(c: Ctx, t: number) {
  const robe=fill(c,'M-8 -21 H8 Q7 -7 13 20 L0 33 L-13 20 Q-7 -7 -8 -21Z',shade(c,purple,-19,27,6),2.4);
  dryBrush(c,robe,[-10,-7,21,37],light,{count:28,angle:1.32,len:7});
  line(c,'M-7 -8 L6 8 L0 23 M7 -8 L-3 4 M-9 10 Q0 13 9 10',ink,2.4);
  line(c,'M-8 11 Q0 14 8 11 M-8 20 L0 28 L8 20',gold,1.4);
  sides(c,()=>{
    c.translate(8,2); c.rotate(.085*Math.sin(t));
    fill(c,'M-4 -2 L6 -4 L15 11 L5 18 L-4 9Z',shade(c,iron,-3,18),2);
    line(c,'M0 10 L9 3',gold,2);
    fill(c,'M1 5 L6 1 L27 23 Q20 28 15 22Z',shade(c,pearl,8,27),2);
    line(c,'M7 7 L21 24',gold,1.4);
  });
  dot(c,0,-14,9,ink);
  line(c,'M-5 -14 L0 -12 L5 -14',plum,2.5);
  fill(c,'M0 -34 Q7 -24 22 -20 Q0 -13 -22 -20 Q-7 -24 0 -34Z',shade(c,brass,-34,-16),2.4);
  line(c,'M-10 -20 L0 -31 L10 -20 M-3 -20 L0 -31 L3 -20',ink,1.2);
  line(c,'M-16 -20 Q0 -17 16 -20',light,1.5);
  stud(c,0,2,5.6,plum);
}

function guard(id: string, frames: number, draw: Motif, glow: Motif): SpriteDef {
  const at = (frame: number) => tau * frame / frames;
  return {
    id: 'e_'+id, w:110, h:100, radius:id==='balance'?32:22, frames,
    draw(c,frame) {
      c.save();
      c.lineCap=c.lineJoin='round';
      draw(c,at(frame));
      c.restore();
    },
    glow(c,frame) {
      c.save();
      glow(c,at(frame));
      c.restore();
    },
  };
}

export const stage3ExtraSprites: SpriteDef[] = [
  guard('cloudsail',4,sail,c=>dot(c,0,26,3,jade)),
  guard('swordcrane',6,swordCrane,c=>dot(c,0,1,3.4,red,0,5)),
  guard('thunderray',4,thunderRay,(c,t)=>line(c,'M0 -16 V24',jade,2+.75*Math.cos(t))),
  guard('magnetring',4,(c,t)=>wheel(c,t,false),(c,t)=>dot(c,0,0,3+.6*Math.sin(t),plum)),
  guard('cloudspider',4,spider,c=>dot(c,0,6,3,plum)),
  guard('whalecalf',4,whale,c=>sides(c,()=>dot(c,23,1,2.6,jade))),
  guard('jadeshuttle',4,shuttle,c=>line(c,'M0 -18 V28',jade,1.5)),
  guard('balance',6,balance,(c,t)=>{
    dot(c,0,-2,3.8,red);
    sides(c,()=>{
      dot(c,40,21,3+.85*Math.cos(t),gold);
      dot(c,40,36,3,light);
    });
  }),
  guard('lawblade',4,lawblade,c=>line(c,'M-5 -14 L0 -12 L5 -14',plum,2.4)),
  guard('sunwheel',4,(c,t)=>wheel(c,t,true),(c,t)=>dot(c,0,0,3+.6*Math.sin(t),gold)),
  thunderNode, thunderPillar,
];

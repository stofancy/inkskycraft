// 云垣雷公。背负鼓阵，戴云雷纹覆面。双锤和鼓心都是独立部件，底图只留握柄和空鼓座。
import type { SpriteDef } from './types';
import { brushStroke, dryBrush, glowDot, goldTrim, inkOutline, type Pt } from './style';
import { ell, rivetRing, type Ctx } from './b2_helpers';

const ink = '#150f20', ochre = '#dfa95e', light = '#fff0be';
const bronze = ['#ffe6a4','#c48c48','#784021','#39212a','#995833'];
const lamella = ['#888696','#453758','#23213a','#120f1d','#563847'];
const silk = ['#ff9861','#db3428','#831623','#320d21'];
const hide = ['#fff5bd','#dca867','#a56544','#5d2e2a'];
type Paint = string | CanvasGradient;

function shade(c: Ctx, a: Pt, b: Pt, colors: string[]) {
  const g = c.createLinearGradient(...a,...b);
  colors.forEach((color,i) => g.addColorStop(i/(colors.length-1),color));
  return g;
}
function plate(c: Ctx, d: string | Path2D, color: Paint, width = 2.6) {
  const p = typeof d === 'string' ? new Path2D(d) : d;
  c.fillStyle = color;
  c.fill(p);
  if (width) inkOutline(c,p,width,ink);
  return p;
}
function line(c: Ctx, d: string, color: Paint, width: number) {
  c.strokeStyle = color;
  c.lineWidth = width;
  c.stroke(new Path2D(d));
}
function both(c: Ctx, fn: () => void) {
  for (const side of [-1,1]) {
    c.save(); c.scale(side,1); fn(); c.restore();
  }
}

// 背鼓的朱漆鼓腔朝外，鼓钉和鼓皮随同轴转动。正面的鼓心复用这圈铜钉。
function drum(c: Ctx, core: boolean) {
  plate(c,ell(0,1,41).path,shade(c,[-40,-2],[40,10],bronze),3);
  plate(c,ell(0,0,38).path,shade(c,[-19,-27],[9,35],silk),2);
  rivetRing(c,0,0,35,24,1.95,light);
  const skin = plate(c,ell(0,0,31).path,shade(c,[0,-31],[9,30],core ? ['#efa9ff','#713898','#281638','#843499'] : hide));
  dryBrush(c,skin,[-31,-31,62,62],ink,{count:130,angle:-.5,len:8,alpha:.18});
  goldTrim(c,skin,1.8);
  for (let i=0; i<3; i++) {
    c.rotate(Math.PI*2/3);
    plate(c,'M-2 -12C-17 -25 15 -34 22 -4 Q13 -16 7 -10 Q1 -7 -2 -12Z',core ? '#230f38' : '#492033',1);
    line(c,'M1 -15Q6 -24 16 -14',ochre,2.3);
  }
  if (core) {
    plate(c,ell(0,0,12).path,'#271330',1.5);
    plate(c,'M-1 -18L4 -5 14 0 4 5 1 19 -4 5 -14 0 -4 -5Z','#fff0fd',1);
  }
}
function back(c: Ctx) {
  // 半轮背光与两重风幡。
  plate(c,ell(0,-2,120,103).path,shade(c,[0,-107],[0,68],lamella),4);
  goldTrim(c,ell(0,-2,116,99).path,3);
  both(c,()=>{
    plate(c,'M42 -76C108 -126 128 -49 197 -106 Q177 -66 146 -66 L187 -70 Q143 -36 79 -65Z',
      shade(c,[116,-92],[117,-49],silk),2.5);
    brushStroke(c,[[97,-81],[143,-72],[173,-83],[190,-96]],4,.2,'#ffbc6a');
    const arc: Pt[] = [[52,-87],[91,-65],[116,-28]];
    for (const [x,y] of arc) {
      c.save(); c.translate(x,y); c.rotate(x*.009); c.scale(.57,.57); drum(c,false); c.restore();
    }
    // 肩后硬翎的亮边顺着俯冲方向收锋。
    for (let i=0; i<3; i++) {
      c.save(); c.translate(1-i*6,i*19);
      plate(c,'M86 -13Q154 -26 193 -62 Q178 -6 133 -2 L145 3 L99 14Z',
        shade(c,[157,-36],[169,-3],i===1 ? bronze : lamella));
      brushStroke(c,[[123,-9],[154,-22],[175,-38],[190,-57]],3.1,.3,light);
      c.restore();
    }
  });
}
function shoulder(c: Ctx) {
  // 前臂向内扣。握柄在锤头断裂后保留，露出撕开的红缨。
  plate(c,'M86 -22L139 -20 156 16 147 38 136 47 137 54 129 51 121 57 116 41 100 33 93 18Z',
    shade(c,[95,5],[150,19],bronze),3);
  plate(c,'M100 9L145 1 151 20 143 34 112 40 103 28Z',shade(c,[105,18],[151,9],lamella));
  line(c,'M107 13L116 33M118 9L125 32M130 9L135 30M140 9L144 23',ochre,2.3);
  goldTrim(c,new Path2D('M108 32Q127 33 148 23'),3);
  brushStroke(c,[[119,39],[105,54],[96,56],[90,69]],9,0,'#932020');
  // 三层鳞甲，暗部压住铜边，避免与火羽、飞钉混色。
  for (let i=2; i>=0; i--) {
    c.save(); c.translate(4*i,13*i);
    const pauldron = plate(c,'M45 -26Q78 -79 125 -41 L148 -15 165 -16 Q160 -2 128 0 L106 6 75 11 52 0Z',
      shade(c,[122,-48],[112,4],i===0 ? bronze : lamella),3);
    dryBrush(c,pauldron,[58,-50,100,59],light,{count:130,angle:.56,alpha:.14});
    line(c,'M70 1Q101 -5 124 -7L147 -9',ink,5);
    goldTrim(c,new Path2D('M64 4Q102 -4 124 -5 Q151 -6 160 -13'),2);
    if (!i) {
      line(c,'M71 -12C63 -34 82 -44 97 -33 Q103 -43 118 -34 Q132 -22 114 -17 C103 -11 101 -29 114 -26 M82 -27Q91 -12 103 -21',ink,5);
      line(c,'M71 -13C63 -35 82 -45 97 -34 Q103 -44 118 -35 Q132 -23 114 -18 C103 -12 101 -30 114 -27 M82 -28Q91 -13 103 -22',ochre,2.6);
    }
    c.restore();
  }
}
function mask(c: Ctx) {
  // 束发、额箍与铜覆面沿用立绘的折角和卷云。
  plate(c,'M-8 -44 C-59 -81 -45 -109 -22 -117 Q3 -133 27 -111 Q51 -91 9 -51Z',shade(c,[-27,-110],[21,-89],lamella),3.5);
  for(let i=-3;i<=3;i++) {
    const x=i*6;
    brushStroke(c,[[x,-76],[x*1.73,-96],[x*1.24-2,-108],[x*.8,-115]],2,.2,'#debf868c');
  }
  plate(c,'M-25 -89 Q0 -82 25 -89 L24 -74 H-24Z',shade(c,[-25,-82],[25,-82],bronze));
  plate(c,'M0 -80 Q67 -79 67 -23 L46 36 0 63 -46 36 -67 -23 Q-67 -79 0 -80Z',shade(c,[0,-83],[12,44],lamella),4);
  both(c,()=>{
    // 斜挑的鬓发和风切开的护颊。
    for (let i=0;i<5;i++) {
      const lock: Pt[] = [[34,-15+i*10],[63+i*2,-23+i*18],[94-i*4,-19+i*22],[107-i*6,-32+i*28]];
      brushStroke(c,lock,26,.1,ink);
      brushStroke(c,lock,20,.4,i%2 ? '#4a3942' : '#5b4c50');
      brushStroke(c,lock,3,.2,i%2 ? '#ddb27d' : '#a19693');
    }
    const cheek=plate(c,'M47 -44 Q78 -55 84 -82 Q97 -41 65 -18 Q85 -16 91 -31 Q85 -4 58 3 L46 41 20 53Z',
      shade(c,[66,-45],[87,6],bronze),3);
    dryBrush(c,cheek,[49,-65,40,93],light,{angle:1.2,count:90,alpha:.22});
    goldTrim(c,new Path2D('M57 -28Q80 -43 85 -72 M57 -10L75 -14 M53 -3L42 32'),2);
    plate(c,'M0 -68Q20 -75 59 -53L66 -39 28 -44 0 -31Z',shade(c,[16,-63],[13,-32],bronze));
    line(c,'M14 -54L31 -60 24 -52 48 -50',light,2.5);
    // 眼线朝向正下方，瞳光集中在眉骨底部。
    plate(c,'M5 -34L57 -37 46 7 21 9 6 1Z',ink,2);
    plate(c,'M9 -14 Q28 -14 48 -26 Q28 4 9 -14Z',shade(c,[29,-22],[29,-7],['#e34919','#fff9b2','#e87819']),2.5);
    plate(c,ell(27,-14,3.1,5.3,.22).path,ink,0);
    plate(c,ell(29,-17,1.6).path,light,0);
    brushStroke(c,[[2,-14],[20,-25],[46,-32],[69,-51]],15,.15,'#291827');
    brushStroke(c,[[4,-19],[21,-33],[50,-39],[69,-53]],9,.2,'#ede0bc');
    brushStroke(c,[[7,-19],[24,-29],[49,-35],[69,-53]],4,.1,'#b88246');
    // 镂金面甲的底漆磨痕。
    const face=plate(c,'M0 -8Q30 8 53 -10 L49 18 34 43 0 55Z',shade(c,[19,-7],[29,49],bronze),3.3);
    dryBrush(c,face,[0,-8,50,60],ink,{angle:1.05,alpha:.2,count:153});
    line(c,'M17 23Q20 4 35 5Q49 6 40 17Q33 22 31 14Q30 10 36 11 M21 33L42 24',ink,4);
    line(c,'M17 21Q20 2 35 3Q49 4 40 15Q33 20 31 12Q30 8 36 9 M21 31L42 22',ochre,2);
  });
  plate(c,'M0 -79L17 -57 0 -32 -17 -57Z',shade(c,[-9,-61],[10,-54],bronze));
  plate(c,ell(0,-56,8).path,'#542554',1.8);
  plate(c,ell(-1,-59,3.3).path,'#ebacff',0);
  const bill=plate(c,'M0 -18L20 9Q14 38 0 62Q-14 38 -20 9Z',shade(c,[-19,3],[16,3],['#823b17','#ffdd81','#ffedaf','#b06625','#4c2620']),3);
  dryBrush(c,bill,[-19,-16,38,79],ink,{angle:1.6,count:97,len:13,alpha:.18});
  line(c,'M0 -13V52',light,1.8);
}
function guardian(c: Ctx) {
  c.lineCap=c.lineJoin='round';
  back(c);
  both(c,()=>{
    plate(c,'M0 12L59 -15 101 9Q68 29 83 69L50 57 66 87 41 79 52 105 0 122Z',shade(c,[55,11],[44,111],lamella),3.4);
    goldTrim(c,new Path2D('M46 44L69 54 M33 56L61 78 M32 78L48 99 0 119'),2.1);
    plate(c,'M9 38Q45 54 70 12Q49 61 31 69L11 78Z',shade(c,[28,46],[39,69],silk));
    shoulder(c);
  });
  plate(c,ell(0,88,33).path,shade(c,[5,58],[15,129],bronze),3);
  plate(c,ell(0,88,27).path,ink,2);
  rivetRing(c,0,88,29,14,1.8,ochre);
  mask(c);
}

const thunder = 'M4 -21L-13 4H-3L-6 22 13 -5H3Z';
function hammer(c: Ctx, raised: number) {
  c.translate(0,10);
  plate(c,'M-9 -54L9 -54 10 -18H-10Z',shade(c,[-9,-44],[9,-46],bronze));
  line(c,'M-9 -51H9M-9 -44H9M-9 -37H9',ink,3);
  plate(c,'M-36 -24L-18 -31H18L36 -24V24L17 31H-17L-36 24Z',shade(c,[0,-29],[0,30],lamella),3);
  both(c,()=>{
    const cap=plate(c,'M22 -24L28 -32 38 -30 41 -19V19L37 29 28 31 22 25Z',shade(c,[0,-29],[0,28],bronze));
    dryBrush(c,cap,[22,-31,20,62],light,{angle:.28,alpha:.32,len:5});
    line(c,'M26 -20L37 -22M25 20L37 23',light,2);
    plate(c,ell(32,-4,3).path,ochre,1.5);
  });
  plate(c,'M-23 -16L-13 -29H14L23 -16V16L13 29H-13L-23 16Z',shade(c,[-21,-14],[23,16],bronze),2);
  plate(c,ell(0,0,21).path,raised ? '#e04112' : '#841d1a');
  goldTrim(c,ell(0,0,19).path,1.7);
  plate(c,thunder,light,1.8);
}
function hammerGlow(c: Ctx, raised: number) {
  c.translate(0,10);
  plate(c,thunder,raised ? '#fff4a5' : '#b83b13',0);
  if (raised) {
    goldTrim(c,ell(0,0,19).path,2.4);
    line(c,'M-36 -20V18 M36 -20V18','#ff9d43',3);
    line(c,'M-18 -18L-10 -24H10L18 -18M-18 18L-10 24H10L18 18','#ff9d43',2);
  }
}

// 只让软绶随风，硬甲、锤头和下面的雷柱共用同一套刚性挂点。
function sash(c: Ctx) {
  const p = plate(c,'M-26 -49Q7 -53 5 -18Q5 13 32 8Q11 20 8 11Q10 32 26 47Q-8 40 -8 -8Q-6 -33 -26 -38Z',
    shade(c,[-1,-48],[-12,45],silk),2.2);
  dryBrush(c,p,[-26,-47,57,91],light,{angle:1.33,len:22,width:.7,alpha:.23});
  brushStroke(c,[[-25,-44],[-6,-36],[1,-7],[5,5],[15,11]],2,.1,'#ffbe65');
  brushStroke(c,[[-7,5],[-1,25],[5,41],[2,52]],4,.2,ink);
  plate(c,ell(-25,-45,6).path,shade(c,[-25,-51],[-23,-39],bronze),1.5);
}

export const LEIGONG_SPRITES: SpriteDef[] = [
  { id:'m_leigong',w:404,h:264,radius:90,draw:guardian,
    anchors:{hammerL:[-128,98],hammerR:[128,98],core:[0,88],sash:[151,4]},
    glow(c) {
      for(const side of [-1,1]) glowDot(c,26*side,-14,8,'#ff801f');
      glowDot(c,0,-56,9,'#961ed0');
    } },
  { id:'fx_leigong_sash',w:72,h:112,anchors:{root:[-25,-45]},draw:sash },
  { id:'m_leigong_hammer',w:90,h:102,pivot:[0,10],radius:26.35,frames:2,draw:hammer,glow:hammerGlow },
  { id:'m_leigong_drum',w:94,h:94,radius:35,draw:c=>drum(c,true),
    glow(c) {
      glowDot(c,0,0,26,'#bd35ff');
      goldTrim(c,ell(0,0,30).path,1.3);
    } },
];

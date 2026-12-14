// 吞桥兽。面与利爪是沉重的铸件，鬃毛、须梢和颌下的绶带留出风吹的空隙。
import type { SpriteDef } from './types';
import { PAL as P, brushStroke, dryBrush, goldTrim, inkOutline, pathFrom, rng, type Pt } from './style';

type Ctx = CanvasRenderingContext2D;
type Paint = string | CanvasGradient;
const soot = '#100f13', ash = '#303039', fire = '#db351b', sun = '#fff0b6';
const bronze = ['#f3d192','#ad7438','#50301f','#261a18','#997047'];
const iron = ['#666962','#36383c','#19191f','#0d0e13','#372e2b'];
const enamel = ['#ff9c45','#c03921','#6a160f','#300f14'];
const ivory = ['#ffedb4','#ebd3a0','#ab845a','#513225'];
const both = (c: Ctx, draw: (side: number) => void) => {
  for (const s of [-1,1]) {
    c.save(); c.scale(s,1); draw(s); c.restore();
  }
};

function tint(c: Ctx, a: Pt, b: Pt, colors: string[]) {
  const g = c.createLinearGradient(...a,...b);
  colors.forEach((color,i) => g.addColorStop(i/(colors.length-1),color));
  return g;
}

function spot(c: Ctx, x: number, y: number, r: number, colors: string[]) {
  const g = c.createRadialGradient(x,y,0,x,y,r);
  colors.forEach((color,i) => g.addColorStop(i/(colors.length-1),color));
  return g;
}

function fill(c: Ctx, d: string | Path2D, color: Paint, edge = 0) {
  const p = typeof d === 'string' ? new Path2D(d) : d;
  c.fillStyle = color;
  c.fill(p);
  if (edge) inkOutline(c,p,edge,soot);
  return p;
}

function line(c: Ctx, d: string | Path2D, color: Paint, width: number) {
  c.strokeStyle = color;
  c.lineWidth = width;
  c.stroke(typeof d === 'string' ? new Path2D(d) : d);
}

function oval(c: Ctx, x: number, y: number, rx: number, ry: number, color: Paint, edge = 0) {
  const p = new Path2D();
  p.ellipse(x,y,rx,ry,0,0,Math.PI*2);
  return fill(c,p,color,edge);
}

function stud(c: Ctx, x: number, y: number, r: number) {
  oval(c,x,y,r,r,spot(c,x-1,y-2,r*1.4,bronze),1.6);
  oval(c,x-r*.3,y-r*.34,r*.32,r*.2,sun);
}

// 毛束共用一条脊线。外缘的粗笔压出体积，内层的枯丝循着弯曲的脊线向末端散开。
function tuft(c: Ctx, pts: Pt[], w: number, seed: number, red = false) {
  const r = rng(seed);
  brushStroke(c,pts,w+4,.1,soot,{seed,jitter:.07});
  brushStroke(c,pts,w,.1,red ? '#812116' : '#27262b',{seed,jitter:.06});
  for (let k=0; k<8; k++) {
    const t = r()-.5;
    const lane: Pt[] = pts.map(([x,y],i) => {
      const a=pts[Math.max(0,i-1)], b=pts[Math.min(pts.length-1,i+1)];
      const d=(1-i/pts.length)*t*w*1.3/Math.hypot(b[0]-a[0],b[1]-a[1]);
      return [x+(b[1]-a[1])*d, y-(b[0]-a[0])*d];
    });
    const pigment = red ? ['#ffad59','#d73e18','#430b12'] : ['#918067','#484644',soot];
    brushStroke(c,lane,k ? w*.06 : w*.2,.1,pigment[k ? k%3 : 1],{jitter:.21,seed:k});
  }
  for (let i=0;i<9;i++) {
    const flyaway: Pt[] = pts.map(([x,y],j) => {
      const spread = w * (j===pts.length-1 ? .16 : .63);
      return [x+spread*(r()-.5),y+spread*(r()-.5)];
    });
    line(c,pathFrom(flyaway,false,true),i%3 ? '#100e12a0':'#c7884d83',r()*1.2+.24);
  }
}

function mane(c: Ctx, side: number) {
  const locks: Pt[][] = [
    [[16,-69],[22,-121],[60,-163],[44,-188]],
    [[54,-64],[53,-131],[101,-147],[122,-179]],
    [[89,-44],[106,-114],[182,-130],[206,-165]],
    [[131,-20],[155,-104],[213,-112],[245,-143]],
    [[143,17],[206,-54],[257,-59],[273,-99]],
    [[144,39],[201,9],[258,10],[278,-32]],
    [[122,32],[185,43],[227,83],[261,89]],
    [[113,39],[169,72],[179,139],[211,153]],
    [[81,49],[134,106],[122,145],[157,181]],
    [[71,33],[120,96],[89,150],[100,178]],
  ];
  locks.forEach((pts,i) => tuft(c,pts,48+(i%3)*13,153+i+side,i===3 || i===7));
  tuft(c,[[143,8],[170,-33],[225,-24],[248,-44]],27,182+side,true);
  tuft(c,[[122,1],[144,74],[191,92],[179,143]],44,116+side);
  tuft(c,[[110,48],[158,109],[145,129],[162,150]],22,72+side,true);
  // 飞墨只留在鬃尖外缘，避免待击中的爪和口被碎屑淹没。
  const r=rng(74+side);
  for(let i=0;i<58;i++) {
    const x=52+r()*221, y=-174+Math.pow(x/270,3)*136+r()*27;
    oval(c,x,y,.3+r()*2,.4+r()*2,i%5 ? '#18181cc4' : P.cinnabar2);
  }
}

function horn(c: Ctx) {
  const h = fill(c,'M74 -71 Q78 -116 135 -125 C173 -131 195 -128 222 -186 Q220 -143 202 -123 Q229 -126 245 -144 Q223 -99 178 -94 Q153 -90 138 -52 Z',
    tint(c,[159,-143],[176,-80],bronze),4);
  dryBrush(c,h,[81,-177,162,121],P.paper,{count:250,angle:-.54,len:12,alpha:.23});
  brushStroke(c,[[122,-115],[174,-127],[200,-143],[220,-177]],7,.1,sun);
  brushStroke(c,[[139,-89],[163,-105],[202,-108],[240,-138]],8,.1,P.ink2);
  brushStroke(c,[[182,-113],[208,-118],[237,-135]],3,.2,P.paper3);
  for (const x of [114,131,150]) {
    const y=-121-(x-114)*.17;
    const band = pathFrom([[x,y],[x+10,y-1],[x+27,y+35],[x+18,y+40]]);
    fill(c,band,tint(c,[x,y],[x+18,y+27],iron),1.8);
    line(c,pathFrom([[x+2,y],[x+20,y+39]],false),P.gold,2);
    stud(c,x+12,y+13,3);
  }
  // 耳缘包金，内侧用朱漆。
  fill(c,'M117 -43 Q136 -102 215 -94 Q194 -88 184 -55 Q174 -30 126 -19Z',
    tint(c,[168,-98],[170,-41],bronze),4);
  fill(c,'M134 -44 Q150 -77 192 -82 Q172 -68 166 -51 Q162 -38 134 -36Z',
    tint(c,[159,-81],[167,-42],enamel),2);
  brushStroke(c,[[123,-37],[154,-57],[181,-74]],12,.1,soot);
}

function brow(c: Ctx) {
  // 上挑的眼裂压在铸铜眉骨下，眼瞳向内，视线朝下。
  fill(c,'M26 -21 Q54 -57 126 -60 Q106 2 42 -3 Z',soot,6);
  fill(c,'M36 -25 Q65 -30 116 -52 C94 -3 59 1 36 -25Z',
    tint(c,[81,-52],[85,-12],['#8b160f','#ff5712','#ffca55']),3);
  oval(c,76,-29,14,13,'#ffb128');
  oval(c,75,-27,4,12,soot);
  oval(c,71,-30,3,3,sun);
  goldTrim(c,new Path2D('M43 -13 Q89 12 116 -45 M84 -3 Q115 -16 129 -44'),2);
  const cap = fill(c,'M22 -21 Q34 -54 73 -72 Q113 -86 136 -99 Q133 -75 111 -63 L133 -70 Q107 -41 51 -29 Q33 -25 29 -12 Z',
    tint(c,[70,-78],[83,-29],bronze),4);
  dryBrush(c,cap,[30,-95,109,78],P.ink,{count:125,angle:-.4});
  brushStroke(c,[[29,-36],[62,-59],[104,-74],[131,-93]],4,.1,sun);
  brushStroke(c,[[29,-33],[78,-50],[110,-57],[132,-70]],8,.4,soot);
  brushStroke(c,[[28,-27],[68,-42],[118,-58]],4,.3,fire);
  // 眉尾散成火纹，避免眼上是一条生硬的铠甲边。
  tuft(c,[[48,-55],[77,-85],[104,-92],[115,-121]],20,85,true);
  tuft(c,[[81,-59],[107,-77],[142,-89],[151,-105]],15,47);
}

function cheek(c: Ctx) {
  const panel=fill(c,'M82 14 C114 5 124 -4 139 -48 Q176 -15 151 36 Q137 60 134 91 L137 126 Q103 103 84 39 Z',
    tint(c,[116,-27],[148,83],bronze),4);
  dryBrush(c,panel,[85,-42,76,164],P.paper2,{count:140,angle:1.1,alpha:.24});
  fill(c,'M104 15 Q131 7 142 -26 Q159 7 139 34 Q115 67 127 98 Q87 52 104 15Z',ash,3);
  goldTrim(c,new Path2D('M112 58 C108 29 147 42 136 7 C130 -8 107 21 124 22 Q130 22 127 16 M147 0 Q151 15 140 31'),2.5);
  brushStroke(c,[[98,2],[124,-10],[129,-34],[161,-57]],8,.2,P.cinnabar);
  tuft(c,[[77,8],[114,9],[154,-6],[164,-42]],15,57);
  stud(c,131,52,6);
  stud(c,128,66,4);
}

function forehead(c: Ctx) {
  // 额甲由半掩的铜叶和中间一簇倒焰构成。
  both(c,() => {
    fill(c,'M0 -7 Q5 -78 24 -137 Q39 -118 37 -100 L66 -121 Q45 -80 23 -54 L15 -11Z',
      tint(c,[15,-130],[38,-34],bronze),3.4);
    brushStroke(c,[[9,-46],[22,-96],[24,-124]],5,.2,P.gold);
    brushStroke(c,[[18,-52],[25,-74],[54,-106]],3,.2,P.ink);
    brushStroke(c,[[21,-8],[40,-59],[72,-94],[78,-137]],7,.4,P.gold2);
    stud(c,31,-80,4);
  });
  fill(c,'M0 -14 C-42 -54 4 -80 -9 -134 Q19 -117 14 -75 L23 -83 Q25 -50 0 -14Z',
    tint(c,[4,-117],[6,-31],enamel),3);
  brushStroke(c,[[0,-27],[-5,-59],[4,-85],[-6,-125]],6,.2,P.gold);
}

function muzzle(c: Ctx) {
  both(c,() => {
    // 犬齿长短错开，从唇后探入深色口腔。
    fill(c,'M50 45 Q52 87 71 112 Q86 90 89 40Z',tint(c,[59,83],[87,75],ivory),3);
    brushStroke(c,[[60,66],[65,88],[71,106]],3,.1,P.paper);
    fill(c,'M92 37 L93 83 Q106 69 107 38Z',tint(c,[93,62],[108,65],ivory),2.6);
    fill(c,'M17 48 L29 70 Q41 62 42 43Z',tint(c,[27,65],[31,46],ivory),2.4);
    fill(c,'M0 47 L7 62 Q17 60 18 46Z',P.paper2,2);
    const lip=fill(c,'M0 24 Q6 -3 42 -3 Q80 -1 94 26 L117 20 Q94 67 50 56 Q25 48 0 51Z',
      tint(c,[49,-1],[53,54],iron),3);
    dryBrush(c,lip,[8,-3,90,53],P.paper2,{count:97,angle:.5,len:12,alpha:.18});
    brushStroke(c,[[1,49],[26,47],[67,53],[105,33]],5,.3,P.cinnabar);
    brushStroke(c,[[19,39],[62,43],[83,36],[118,9]],6,.1,P.gold);
    for (const [x,y] of [[45,28],[56,22],[67,26],[56,34],[72,33]]) stud(c,x,y,2.2);
  });
  fill(c,'M0 -12 C-45 -23 -65 6 -34 22 Q-13 30 0 42 Q13 30 34 22 C65 6 45 -23 0 -12Z',
    tint(c,[0,-15],[0,36],iron),4);
  both(c,() => {
    fill(c,'M9 22 C9 2 26 -10 37 2 Q47 16 30 14 Q15 11 9 22Z',soot);
    brushStroke(c,[[10,12],[23,-1],[36,1],[34,13]],3,.8,P.gold2);
    brushStroke(c,[[13,27],[28,21],[47,9]],3,.4,P.cinnabar2);
  });
  brushStroke(c,[[-25,-9],[1,-8],[25,-10]],2,.2,P.paper2);
}

function face(c: Ctx) {
  c.lineCap=c.lineJoin='round';
  both(c,side => { mane(c,side); horn(c); });
  oval(c,0,1,134,140,spot(c,0,-68,175,iron),5);
  both(c,side => {
    tuft(c,[[17,101],[29,146],[12,165],[24,188]],37,64+side);
    tuft(c,[[48,108],[68,138],[54,171],[63,182]],27,33+side,true);
  });
  oval(c,0,79,112,74,spot(c,0,95,111,['#6c110e',soot,'#0c090e']),6);
  both(c,() => {
    line(c,'M87 55 Q113 118 59 158','#702120',11);
    brushStroke(c,[[86,67],[90,96],[77,138]],5,.1,fire);
    cheek(c);
    brow(c);
  });
  forehead(c);
  // 喉心为朱砂宝珠。下颚上提时由下至上遮住它。
  oval(c,0,96,64,64,spot(c,0,96,64,['#ff461c','#c50a18b0','#9d080800']));
  oval(c,0,96,39,39,tint(c,[0,54],[0,137],bronze),3);
  oval(c,0,96,33,33,spot(c,-6,91,40,['#ffda73','#ff3a12','#980617']),4);
  line(c,'M-27 93 A27 27 0 0 1 -4 69',sun,2);
  oval(c,-11,80,6,4,sun);
  oval(c,0,96,8,19,'#fff0b7');
  both(c,() => {
    brushStroke(c,[[4,95],[13,100],[18,111],[26,116]],2,.3,P.gold);
    brushStroke(c,[[17,73],[11,88],[22,82],[16,98]],2,.6,P.cinnabar2);
  });
  muzzle(c);
}

// 单独烘焙眼和喉心之间的窄区域，避免发光图集为大片透明鬃毛扩容。
const glowCenter = 48;
function faceGlow(c: Ctx) {
  c.save();
  c.translate(0,-glowCenter);
  both(c,() => {
    fill(c,'M39 -25 Q66 -30 113 -50 C92 -7 60 -2 39 -25Z','#c32c05');
    oval(c,76,-29,12,11,'#ffaf32');
    oval(c,75,-27,4,11,soot);
    oval(c,71,-30,3,3,sun);
  });
  oval(c,0,96,51,51,spot(c,0,96,51,['#ff6020','#f31201','#e6140000']));
  oval(c,0,96,6,17,sun);
  c.restore();
}

function jaw(c: Ctx) {
  c.lineJoin=c.lineCap='round';
  both(c,side => {
    tuft(c,[[57,-1],[86,4],[103,39],[127,45]],32,39+side);
    tuft(c,[[15,15],[55,24],[65,49],[85,55]],27,18+side,true);
    tuft(c,[[5,22],[31,49],[28,63]],24,69+side);
  });
  fill(c,'M-110 -45 Q-70 -20 0 -12 Q70 -20 110 -45 Q109 28 0 49 Q-109 28 -110 -45Z',
    tint(c,[0,-27],[0,47],iron),5);
  both(c,() => {
    fill(c,'M65 -6 Q86 -33 89 -60 Q109 -26 95 -8Z',tint(c,[84,-22],[104,-24],ivory),3);
    fill(c,'M33 -9 Q50 -17 52 -35 L63 -11Z',tint(c,[44,-28],[52,-7],ivory),2.7);
    fill(c,'M2 -8 L14 -26 L28 -10Z',P.paper2,2);
    brushStroke(c,[[0,-10],[37,-11],[74,-16],[114,-39]],7,2,P.cinnabar);
    fill(c,'M8 25 Q72 14 109 -32 Q124 18 45 38Z',tint(c,[62,-3],[88,37],bronze),3);
    goldTrim(c,new Path2D('M41 26 C86 24 104 -8 88 -6 Q78 -4 82 4'),2.2);
    stud(c,94,8,5);
  });
  fill(c,'M-43 12 Q-27 -2 0 1 Q27 -2 43 12 L23 39 L0 53 L-23 39 Z',tint(c,[0,1],[0,49],bronze),3);
  fill(c,'M-26 12 Q0 1 26 12 L0 40Z',tint(c,[0,3],[0,37],enamel),2);
  brushStroke(c,[[0,9],[0,33]],6,.1,P.gold);
}

function finger(c: Ctx, x: number, y: number, angle: number, scale: number) {
  c.save(); c.translate(x,y); c.rotate(angle); c.scale(scale,scale);
  // 象牙色钩爪上留一条暗面的血槽。
  const talon=fill(c,'M-17 3 C-25 29 -17 60 12 71 Q2 45 16 21 L17 -4Z',
    tint(c,[-15,41],[11,34],ivory),3.2);
  dryBrush(c,talon,[-20,4,35,57],P.bronze2,{count:35,len:9,angle:1.36,alpha:.4});
  brushStroke(c,[[-5,16],[-11,37],[-4,56],[9,68]],2,.1,sun);
  brushStroke(c,[[7,18],[2,37],[3,56]],2,.1,P.bronze2);
  const shell=fill(c,'M-23 9 C-33 -36 -16 -57 6 -52 Q32 -49 20 11 Q-4 2 -23 9Z',
    tint(c,[0,-44],[4,12],iron),3);
  dryBrush(c,shell,[-24,-50,47,57],P.paper3,{count:64,angle:1.8,len:13,alpha:.25});
  brushStroke(c,[[-19,-8],[-19,-28],[-9,-43]],2,.1,P.paper3);
  fill(c,'M-23 -15 Q-9 -30 20 -20 L20 -8 Q-1 -17 -23 -1Z',
    tint(c,[-22,-20],[20,-9],bronze),2);
  brushStroke(c,[[-21,4],[-5,0],[22,6]],5,.7,P.gold2);
  brushStroke(c,[[-19,-26],[-3,-34],[19,-31]],4,.2,P.cinnabar);
  stud(c,-4,-18,3.7);
  c.restore();
}

function paw(c: Ctx) {
  c.lineJoin=c.lineCap='round';
  tuft(c,[[36,-39],[-35,-70],[-79,-84],[-88,-110]],36,13);
  tuft(c,[[22,-9],[-56,-50],[-84,-51],[-97,-71]],31,14,true);
  fill(c,'M-70 -32 Q-45 -93 33 -104 Q82 -101 88 -42 Q74 10 67 26 Q8 48 -65 27Z',
    tint(c,[-59,-73],[71,18],iron),4);
  const guard=fill(c,'M-77 -43 Q-35 -105 38 -111 L79 -94 Q62 -92 89 -53 C76 -27 61 -11 -4 -2Z',
    tint(c,[14,-107],[47,-36],bronze),4);
  dryBrush(c,guard,[-70,-108,158,101],P.paper2,{count:170,len:17,angle:-.45,alpha:.24});
  fill(c,'M-57 -45 Q-21 -88 36 -100 L62 -92 L74 -53 L30 -24Z',
    tint(c,[14,-97],[36,-23],iron),3);
  goldTrim(c,new Path2D('M-54 -43 Q-14 -94 42 -96 Q54 -70 32 -65 Q19 -65 23 -80 Q33 -86 35 -75 M40 -39 Q78 -62 53 -79'),2.5);
  for (const [x,y] of [[-52,-59],[-28,-78],[0,-93],[28,-103],[76,-51]]) stud(c,x,y,4);
  brushStroke(c,[[-52,-37],[-1,-64],[36,-52],[74,-79]],13,1,P.cinnabar);
  brushStroke(c,[[-42,-41],[-6,-58],[35,-50],[70,-71]],2,.2,P.gold);
  finger(c,65,4,-.17,.85);
  finger(c,-71,1,.23,.84);
  finger(c,24,29,-.03,1);
  finger(c,-27,37,.12,1.02);
}

const whiskerFrames = 4;
function whisker(c: Ctx, frame: number) {
  const t = frame*Math.PI*2/whiskerFrames;
  for(const i of [0,1]) {
    const dy=12*Math.cos(t+i*.6);
    const path: Pt[] = [[102,-5+i*8],[53,3+i*8],[1,-26+i*18+6*Math.sin(t)],
      [-63,7+i*10+dy],[-91,1+i*12+dy],[-105,-28+i*18+dy*.6]];
    brushStroke(c,path,13-i*5,.1,soot,{jitter:.05});
    brushStroke(c,path,8-i*4,.1,i ? P.cinnabar : P.gold2,{jitter:.05});
    c.translate(0,-1.8);
    brushStroke(c,path,2,.1,sun);
    c.translate(0,1.8);
    oval(c,102,-5+i*8,i?4:6,i?4:6,i?P.cinnabar2:P.gold2,1.5);
    oval(c,103,-7+i*8,2,1.2,sun);
  }
}

export const DEVOURER_SPRITES: SpriteDef[] = [
  {
    id:'b_devourer', w:574, h:394, radius:118, draw:face,
    anchors:{core:[0,96],eyeL:[-76,-32],eyeR:[76,-32],paw:[-256,69],jaw:[0,126],whisker:[-154,34],glow:[0,glowCenter]},
  },
  {id:'b_devourer_paw', w:204, h:234, radius:74, draw:paw, anchors:{root:[0,0],tip:[-21,108]}},
  {id:'b_devourer_jaw', w:264, h:132, radius:46, draw:jaw, anchors:{root:[0,0]}},
  {id:'b_devourer_whisker', w:218, h:102, frames:whiskerFrames, radius:0, draw:whisker, anchors:{root:[0,0]}},
  {id:'b_devourer_glow', w:236, h:204, radius:0, albedoScale:0, draw() { /* 预览时也保留透明底色。 */ }, glow:faceGlow},
];

// 晓山守晨。铜雀以青绿长翎衬出鎏金翼骨，朱色只压在发力处；纸龙用折纸与竹骨。
import { PAL as P, brushStroke, dryBrush, goldTrim, inkOutline, pathFrom, rng, type Pt } from './style';
import { ellipsePath, line, orb, type Ctx } from './b1_helpers';
import type { SpriteDef } from './types';

const night = '#0d151b', sun = '#fff0aa', ember = '#ef451d';
const copper = ['#ffe7a3','#b77b36','#694126','#311c1b','#a87539'];
const black = ['#586661','#262e32','#11151a','#090f14','#363a36'];
const jade = ['#b2d5b7','#478379','#133940','#101c2a','#3c6864'];
const lacquer = ['#ff9636','#cf3215','#6f1213','#310c16'];
const silk = ['#fff5cc','#faf2d9','#ddcda9','#978265'];

function gradient(c: Ctx, a: Pt, b: Pt, colors: string[]) {
  const g = c.createLinearGradient(...a,...b);
  colors.forEach((color,i) => g.addColorStop(i/(colors.length-1),color));
  return g;
}

function fill(c: Ctx, d: Path2D | string, color: string | CanvasGradient, edge = 0) {
  const p = typeof d === 'string' ? new Path2D(d) : d;
  c.fillStyle = color; c.fill(p);
  if (edge) inkOutline(c,p,edge,night);
  return p;
}

function trace(c: Ctx, d: Path2D | string, color: string, width: number) {
  c.strokeStyle=color; c.lineWidth=width;
  c.stroke(typeof d==='string' ? new Path2D(d) : d);
}

function both(c: Ctx, paint: (side:number)=>void) {
  for (const side of [-1,1]) {
    c.save(); c.scale(side,1); paint(side); c.restore();
  }
}

// 羽轴顺着风弯曲，外缘留燕尾小缺口。变换只旋转画笔，保留远近翎片的墨线粗细。
function plume(c: Ctx, a: Pt, b: Pt, w: number, bow: number, colors: string[], eye = false) {
  const dx=b[0]-a[0], dy=b[1]-a[1], len=Math.hypot(dx,dy);
  const pt = (u:number, v:number): Pt => [u*len,4*bow*u*(1-u)+w*v];
  c.save(); c.translate(...a); c.rotate(Math.atan2(dy,dx));
  const p = new Path2D();
  p.moveTo(...pt(0,0));
  p.quadraticCurveTo(...pt(.12,-.58),...pt(.52,-.44));
  p.lineTo(...pt(.46,-.26)); p.lineTo(...pt(.57,-.43));
  p.quadraticCurveTo(...pt(.83,-.27),len,0);
  p.quadraticCurveTo(...pt(.75,.33),...pt(.66,.3));
  p.lineTo(...pt(.56,.16)); p.lineTo(...pt(.62,.36));
  p.bezierCurveTo(...pt(.35,.62),...pt(.09,.49),0,0);
  fill(c,p,gradient(c,pt(.25,-.4),pt(.56,.55),colors),2.6);
  c.save(); c.clip(p);
  fill(c,p,gradient(c,[0,0],[len,0],['#090a10b0','#13222800','#1213184d']));
  dryBrush(c,p,[0,Math.min(bow,0)-w*.5,len,w+Math.abs(bow)],P.paper,
    {count:Math.ceil(len*.7),angle:-.5,len:Math.min(20,w*.52),alpha:.15,seed:Math.floor(len)});
  for(let i=1; i<11; i++) {
    const t=i/13;
    line(c,[pt(t-.07,0),pt(t+.07,-.45)],'#fbe6b14d',1);
    line(c,[pt(t-.04,0),pt(t+.13,.5)],'#1213186b',1.5);
  }
  c.restore();
  const shaft: Pt[]=[pt(.04,0),pt(.32,0),pt(.66,0),[len,0]];
  brushStroke(c,shaft,Math.min(w*.17,5),.5,night);
  brushStroke(c,shaft,Math.min(w*.09,2.6),.25,P.gold);
  if(len>55) {
    brushStroke(c,[pt(.58,-.39),pt(.78,-.22),pt(1,0)],2.6,.1,sun);
    brushStroke(c,[pt(.22,.4),pt(.48,.43),pt(.71,.26)],1.4,.1,P.gold2);
  }
  if(len>95) {
    const r=rng(Math.ceil(len*137));
    for(let j=0;j<8;j++){
      const u=.57+r()*.32, sign=j%2 ? -1:1;
      brushStroke(c,[pt(u-.08,0),pt(u,sign*(1-u)*.65),pt(u+.14,sign*(1-u)*(.85+r()*.42))],
        .7+r(),.05,j%3?night:P.gold2,{seed:j});
    }
  }
  if(eye) {
    c.translate(...pt(.68,0));
    c.rotate(Math.atan2(-bow,len));
    const rim=ellipsePath(0,0,w*.54,w*.31);
    fill(c,rim,night,1.5); goldTrim(c,rim,1.7);
    fill(c,ellipsePath(2,0,w*.3,w*.19),gradient(c,[0,-8],[0,7],jade));
    fill(c,ellipsePath(5,-1,3,3),sun);
  }
  c.restore();
}

function pin(c: Ctx,x: number,y: number,r: number) {
  orb(c,x,y,r,sun,P.gold2,P.ink2);
  trace(c,ellipsePath(x,y,r,r),night,1.4);
}

function flame(c: Ctx, pts: Pt[], width: number) {
  brushStroke(c,pts,width+4,.3,night,{jitter:.06});
  brushStroke(c,pts,width,.2,P.cinnabar2,{jitter:.06});
  brushStroke(c,pts,width*.48,.1,ember);
  brushStroke(c,pts,width*.12,.1,sun);
}

const shoulder: Pt=[-74,-4], root: Pt=[120,33];
const tailSocket: Pt=[0,-69], tailRoot: Pt=[0,61];
const heart: Pt=[0,48];
const weapons: Pt[]=[[55,51],[121,41],[187,21]];
const muzzle = ([x,y]:Pt):Pt => [root[0]-x,root[1]+y];

function chamber(c: Ctx, [x,y]: Pt, middle: boolean) {
  c.save(); c.translate(x,y);
  const r = middle ? 22 : 15;
  const casing = 'M-15 -28 Q-20 -13 -11 2 L-6 6 H6 L11 2 Q20 -13 15 -28Z';
  fill(c,casing,gradient(c,[-17,-4],[17,-7],copper),2.5);
  fill(c,ellipsePath(0,-1,11,6),night,1.6);
  fill(c,ellipsePath(0,-1,7,4),ember);
  line(c,[[-13,-9],[13,-9]],night,3);
  c.translate(0,-28);
  const ring=ellipsePath(0,0,r,r);
  fill(c,ring,gradient(c,[0,-r],[3,r],copper),3.2);
  goldTrim(c,ellipsePath(0,0,r-4,r-4),1.5);
  orb(c,0,0,r-6,'#ffebaa','#ff4314','#5e080a');
  for(let i=0;i<4;i++){
    pin(c,r-3,0,2.4);
    c.rotate(Math.PI/2);
  }
  c.restore();
}

function wing(c: Ctx) {
  c.save(); c.translate(...root); c.scale(-1,1);
  c.lineCap=c.lineJoin='round';
  // 翼尖错落呈镰形。负空间让每一片飞羽在战场缩放下仍能辨出。
  const flights: [number,number,number,number,number,number][] = [
    [20,-8,48,-105,40,-14],[38,-16,100,-124,43,-17],
    [48,-15,155,-137,45,-23],[70,-19,206,-133,46,-25],
    [91,-18,244,-114,47,-17],[114,-24,264,-78,44,-11],
    [120,-14,262,-33,41,6],[124,-12,245,9,42,13],
    [104,-6,205,45,30,8],
  ];
  flights.forEach(([x,y,u,v,w,k],i) => plume(c,[x,y],[u,v],w,k,i===4||i===7 ? copper : i%2 ? black : jade,i===5));
  flame(c,[[12,-8],[68,-68],[126,-76],[206,-126]],8);
  flame(c,[[138,-2],[174,16],[203,8],[263,30]],6);
  for(let i=7;i>=0;i--) {
    const x=i*18, y=-18-Math.sin(i/5)*24;
    plume(c,[x+4,y+26],[x+63,y-38+Math.sin(i*.8)*11],32,-8,i%3 ? jade : copper);
  }
  // 凿出层层云雷纹的金属翼骨，前沿镶三颗赤珠。
  const spar=fill(c,'M-12 14 Q-5 -70 113 -51 C156 -40 183 -28 224 -56 Q212 -10 157 -8 Q106 -7 43 23Z',
    gradient(c,[50,-61],[61,18],copper),3.7);
  dryBrush(c,spar,[-2,-54,225,80],sun,{angle:-.32,count:190,len:14,alpha:.24});
  fill(c,'M3 -3 Q37 -62 106 -43 Q171 -22 208 -42 Q166 -1 105 -17 Q66 -27 3 -3Z',
    gradient(c,[39,-48],[47,-11],black),2.3);
  goldTrim(c,new Path2D('M12 -12 Q54 -54 116 -37 C139 -33 136 -15 118 -22 Q106 -28 117 -32 M146 -26 Q170 -21 191 -32'),2);
  brushStroke(c,[[1,-11],[51,-48],[115,-49],[183,-38],[219,-50]],3,.2,sun);
  flame(c,[[29,2],[96,-9],[160,-9],[222,-36]],6);
  for(const [x,y] of [[40,-30],[66,-38],[94,-37],[157,-19],[181,-23]])pin(c,x,y,3);
  cartridges(c);
  c.restore();
}

// 铜箍把炮仓吊在翼骨下，赤珠位置与本地炮口挂点共用一份数据。
function cartridges(c:Ctx) {
  for(const [x,y] of weapons) {
    const u=y-43;
    const lug=pathFrom([[x-10,u-11],[x+10,u-11],[x+9,u+10],[x-9,u+10]]);
    fill(c,lug,gradient(c,[x-11,u],[x+9,u],copper),2);
    line(c,[[x-10,u-6],[x+10,u-6]],night,2);
    line(c,[[x,u-4],[x,u+5]],ember,3);
  }
  weapons.forEach((p,i)=>chamber(c,p,i===1));
  const hub=ellipsePath(0,0,25,25);
  fill(c,hub,gradient(c,[-14,-18],[12,19],copper),3);
  fill(c,ellipsePath(0,0,18,18),gradient(c,[0,-19],[0,18],jade),2);
  goldTrim(c,new Path2D('M-15 5 C-19 -12 5 -23 11 -10 Q14 1 3 -1 M15 -4 C17 12 -6 21 -10 9 Q-9 0 0 2'),1.8);
  pin(c,0,0,6);
}

function wingGlow(c: Ctx) {
  weapons.forEach((p,i) => {
    const [x,y]=muzzle(p);
    glow(c,x,y-28,i===1?16:10,'#fe3507');
    glow(c,x,y,7,'#ff6a11');
  });
}

function glow(c: Ctx,x: number,y: number,r: number,color: string) {
  const g=c.createRadialGradient(x,y,0,x,y,r);
  g.addColorStop(0,sun); g.addColorStop(.36,color); g.addColorStop(1,color+'00');
  fill(c,ellipsePath(x,y,r,r),g);
}

function tail(c: Ctx) {
  c.save(); c.translate(...tailRoot);
  both(c,() => {
    plume(c,[8,-4],[101,-68],27,-3,black);
    plume(c,[0,0],[92,-107],32,6,jade,true);
    plume(c,[6,0],[64,-121],32,7,copper,true);
    plume(c,[0,0],[39,-134],31,-4,black,true);
    flame(c,[[12,-14],[25,-69],[55,-89],[75,-124]],6);
  });
  plume(c,[0,0],[0,-137],43,0,jade,true);
  fill(c,'M-36 -13 Q0 -32 36 -13 L19 9 H-19Z',gradient(c,[0,-20],[0,9],copper),3);
  line(c,[[-27,-8],[27,-8]],P.ink2,5);
  for(const x of [-18,0,18])pin(c,x,-8,3.6);
  c.restore();
}

function face(c: Ctx) {
  // 向下俯冲的鹰喙和眉羽。胸核以下保持一对清楚的金瞳。
  fill(c,'M-57 85 Q0 56 57 85 Q61 124 18 135 H-18 Q-61 124 -57 85Z',
    gradient(c,[0,71],[0,131],jade),3.5);
  both(c,()=>{
    plume(c,[25,118],[111,54],31,-2,black);
    plume(c,[15,122],[79,92],26,6,copper);
    plume(c,[14,127],[73,123],19,-1,jade);
    fill(c,'M8 117 Q14 98 62 86 Q55 120 20 126Z',night,2);
    fill(c,'M16 112 Q26 100 53 95 Q47 122 16 112Z',ember);
    fill(c,ellipsePath(33,108,8.4,8.4),P.gold);
    fill(c,ellipsePath(32,110,3,6),P.ink);
    fill(c,ellipsePath(35,107,2,2),sun);
    fill(c,'M6 106 Q22 80 47 82 Q68 82 88 60 Q78 94 46 98 L13 112Z',
      gradient(c,[51,75],[54,111],copper),3);
    brushStroke(c,[[14,103],[46,88],[68,82],[83,68]],3,.1,sun);
    flame(c,[[26,94],[57,74],[63,45],[87,20]],9);
    brushStroke(c,[[26,95],[54,89],[74,72],[103,66]],3,.1,P.gold);
    brushStroke(c,[[27,120],[54,112],[65,99],[107,86]],3,.1,P.gold);
  });
  fill(c,'M0 93 Q26 100 21 119 Q15 140 0 150 Q-15 140 -21 119 Q-26 100 0 93Z',
    gradient(c,[-18,111],[15,124],copper),3.4);
  fill(c,'M0 95 L2 147 Q-10 138 -14 115Z',gradient(c,[0,103],[-6,141],[sun,P.gold,P.gold3]));
  both(c,()=>brushStroke(c,[[7,112],[14,111],[15,119]],3,.2,night));
  brushStroke(c,[[0,110],[2,134],[0,148]],2.2,.2,sun);
}

function body(c: Ctx) {
  c.lineCap=c.lineJoin='round';
  both(c,()=>{
    for(let i=0;i<5;i++){
      plume(c,[16,6+i*14],[95+5*i,-109+38*i],38,-9,i%2?jade:black);
    }
    plume(c,[31,52],[112,109],27,9,copper);
    flame(c,[[46,59],[64,43],[100,24],[114,-31]],10);
    flame(c,[[42,47],[71,59],[90,89],[121,94]],5);
  });
  const armor=fill(c,'M0 -123 Q71 -96 85 -25 Q93 41 56 77 L0 112 L-56 77 Q-93 41 -85 -25 Q-71 -96 0 -123Z',
    gradient(c,[-46,-84],[60,90],black),4);
  dryBrush(c,armor,[-90,-118,180,222],P.paper2,{angle:1.1,count:360,len:20,alpha:.15});
  both(c,()=>{
    fill(c,'M0 10 Q36 -12 12 -79 Q56 -64 63 -12 Q57 20 22 32Z',
      gradient(c,[16,-58],[57,6],jade),3);
    fill(c,'M24 10 Q65 -24 25 -96 Q79 -68 76 -3 L41 38Z',
      gradient(c,[63,-75],[29,20],copper),3);
    brushStroke(c,[[34,17],[61,-13],[55,-52],[36,-84]],4,.3,sun);
    goldTrim(c,new Path2D('M19 2 Q52 -22 33 -42 Q25 -49 25 -38 Q25 -32 33 -32'),2);
    for(let i=0; i<4; i++)pin(c,55-2*i*i,-5-12*i,3);
    plume(c,[24,39],[105,-74],24,13,black);
    flame(c,[[22,24],[46,-7],[50,-47],[38,-90]],6);
  });
  plume(c,[0,-74],[0,20],36,0,copper);
  const socket=ellipsePath(...heart,48,48);
  fill(c,socket,gradient(c,[0,-4],[0,94],copper),3.8);
  fill(c,ellipsePath(...heart,42,42),night,3);
  goldTrim(c,ellipsePath(...heart,37,37),2);
  for(let i=0;i<12;i++) {
    const a=i*Math.PI/6;
    pin(c,Math.cos(a)*44,48+Math.sin(a)*44,2.7);
  }
  face(c);
}

const heartColors=[P.neonCyan,P.neonAmber,ember];
function core(c: Ctx, f: number) {
  const cracked=f===2;
  const color=heartColors[f];
  const wheel=ellipsePath(0,0,37,37);
  fill(c,wheel,gradient(c,[-15,-35],[19,35],copper),3);
  c.save();
  for(let j=0;j<12;j++){
    c.rotate(Math.PI/6);
    if(cracked && j%4===1)continue;
    fill(c,'M-6 -33 L-5 -41 H5 L6 -33Z',P.gold2,1.7);
    line(c,[[-5,-40],[5,-40]],sun,1.4);
  }
  c.restore();
  fill(c,ellipsePath(0,0,32,32),night,2);
  goldTrim(c,ellipsePath(0,0,30,30),2);
  orb(c,0,0,cracked?27:23,P.glowWhite,color,night);
  c.save();
  for(let i=0;i<3;i++){
    c.rotate(2*Math.PI/3);
    if(!cracked) {
      fill(c,'M4 -15 Q27 -10 13 19 Q33 2 24 -12 Q14 -23 4 -15Z',gradient(c,[0,-19],[23,8],copper),1.4);
      brushStroke(c,[[3,-17],[14,-17],[21,-12],[23,2]],1.8,.1,sun);
    } else {
      line(c,[[3,-12],[15,-19],[12,-26],[22,-35]],night,4);
      line(c,[[3,-12],[15,-19],[12,-26],[22,-35]],P.gold,1.4);
    }
  }
  c.restore();
  fill(c,ellipsePath(-6,-8,5,3),sun);
}

const sparrowBody: SpriteDef = {
  id:'b_sparrow_body', w:250, h:312, radius:46,
  image:'art/bosses/ch1/peacock/crest.webp',
  // 胸口圆心落在 (0,48)，长喙对准 (0,150)，让机心的三种状态可以覆盖金环。
  articulate(c,img) {
    const mid=Math.round(img.height*.567);
    c.drawImage(img,0,0,img.width,mid,-123,-144,246,192);
    c.drawImage(img,0,mid,img.width,img.height-mid,-123,48,246,106);
  },
  anchors:{wingL:shoulder,tail:tailSocket,core:heart,beak:[0,150],eyeL:[-26,101],eyeR:[26,101]},
  draw:body,
  glow(c) { both(c,()=>glow(c,26,101,8,'#ff5a0b')); },
};
const sparrowWing: SpriteDef = {
  id:'b_sparrow_wing', w:300, h:224, radius:40,
  image:'art/bosses/ch1/peacock/wing.webp',
  articulate(c,img) {
    c.save();
    c.translate(...root);
    c.transform(1,-.16,0,1,0,0);
    c.drawImage(img,-266,-176,296,212);
    c.restore();
    // 灯座也烘进受击轮廓，活动灯芯在金属翼之上另画。
    weapons.forEach((p,i)=>{
      const [x,y]=muzzle(p);
      const r=i===1?24:19;
      fill(c,ellipsePath(x,y-r-4,r,r),night,2);
    });
  },
  anchors:{root,gun1:muzzle(weapons[0]),gun2:muzzle(weapons[1]),gun3:muzzle(weapons[2])},
  draw:wing, glow:wingGlow,
};
const sparrowCore: SpriteDef = {
  id:'b_sparrow_core', w:88, h:88, radius:30, anchors:{center:[0,0]}, frames:3,
  draw:core,
  glow(c,f) { glow(c,0,0,f===2?26:19,heartColors[f]); },
};
const sparrowTail: SpriteDef = {
  id:'b_sparrow_tail', w:214, h:160, radius:30, anchors:{root:tailRoot}, draw:tail,
};

function assemble(c: Ctx, f: number, layer: 'draw'|'glow') {
  const paint = (s: SpriteDef, [x,y]: Pt) => {
    const [i,j] = s.anchors?.root ?? [0,0];
    c.save(); c.translate(x-i,y-j); s[layer]?.(c,f); c.restore();
  };
  c.save(); c.translate(0,28);
  paint(sparrowBody,[0,0]);
  both(c,()=>paint(sparrowWing,shoulder));
  paint(sparrowTail,tailSocket);
  paint(sparrowCore,heart);
  c.restore();
}
const preview: SpriteDef = {
  id:'preview_sparrow_full', w:708,h:380,frames:3,
  draw:(c,f)=>assemble(c,f,'draw'), glow:(c,f)=>assemble(c,f,'glow'),
};
export const SPARROW_SPRITES:SpriteDef[] = [
  sparrowBody,sparrowWing,sparrowTail,sparrowCore,preview,
  { id:'fx_peacock_feather', w:54,h:240, image:'art/bosses/ch1/peacock/feather.webp' },
  { id:'fx_peacock_lamp', w:72,h:90, image:'art/bosses/ch1/peacock/ember.webp' },
];

// 纸龙的龙节沿飞行轨迹逐节排布。鳞片后缘盖住上一节的竹骨，断节后仍能辨认缺口。
function fold(c: Ctx, pts: Pt[], paper = silk, edge = 2) {
  const p = fill(c,pathFrom(pts),gradient(c,pts[0],pts[2],paper),edge);
  c.save(); c.clip(p);
  fill(c,pathFrom([pts[0],pts[2],pts[1]]),'#ffefc35e');
  line(c,[pts[0],pts[2]],'#42220c88',1);
  c.restore();
}

function serpentHead(c: Ctx) {
  c.lineCap=c.lineJoin='round';
  fill(c,'M-19 4 Q-42 18 -19 51 Q0 64 19 51 Q42 18 19 4Z',night,3);
  orb(c,0,48,11,sun,'#aa2428');
  both(c,()=>{
    // 竹骨枝角与卷起的宣纸鬃，远端先画。
    const horn: Pt[] = [[21,-22],[38,-39],[48,-62],[63,-76]];
    line(c,horn,night,10); line(c,horn,P.gold2,6); line(c,horn,sun,2);
    brushStroke(c,[[42,-48],[68,-53],[78,-68]],8,.3,night);
    brushStroke(c,[[42,-48],[68,-53],[78,-68]],5,.1,P.gold);
    line(c,[[44,-59],[54,-55]],P.ink,2.5);
    line(c,[[34,-42],[43,-36]],P.ink,2.5);
    flame(c,[[22,3],[57,-27],[42,-48],[37,-75]],9);
    for(let i=0;i<4;i++){
      const y=-33+i*16;
      fold(c,[[26,y+14],[55,y-7],[74-i*3,y-29],[66,y+3],[28,y+25]],i%2?jade:silk);
    }
    flame(c,[[24,27],[47,23],[61,10],[77,2]],6);
    fold(c,[[10,20],[35,20],[27,49],[17,31]]);
  });
  const skull=fill(c,'M0 -56 L25 -43 L43 -12 L31 13 L21 32 L0 38 L-21 32 L-31 13 L-43 -12 L-25 -43Z',
    gradient(c,[-32,-39],[21,39],silk),3.1);
  dryBrush(c,skull,[-40,-54,80,88],P.ink,{count:87,len:12,angle:-.8,alpha:.17});
  both(c,()=>{
    fold(c,[[0,-42],[25,-38],[8,6],[0,25]],silk,1.4);
    fold(c,[[1,-50],[20,-39],[31,-62],[18,-28]],jade);
    fill(c,'M9 0 Q28 -26 42 -14 Q36 11 12 11Z',night,2);
    orb(c,23,-1,9,sun,P.cinnabar);
    fill(c,ellipsePath(22,1,3,6),night);
    flame(c,[[6,0],[22,-17],[41,-20],[61,-37]],7);
    brushStroke(c,[[24,11],[42,5],[51,-9]],5,.2,P.verdigris2);
    fold(c,[[13,18],[32,10],[53,-8],[43,20],[25,35]]);
    // 细须在竖版缩小后仍保留一根深色的主线。
    const whisker: Pt[] = [[14,32],[33,36],[53,51],[73,42],[78,15],[84,5]];
    brushStroke(c,whisker,5,.2,night);
    brushStroke(c,whisker,2,.2,P.gold);
  });
  fill(c,'M0 -41 L9 -27 L0 -8 L-9 -27Z',P.cinnabar2,1.8);
  line(c,[[0,-35],[0,-21]],sun,2.2);
  fill(c,'M-28 29 Q-28 13 0 20 Q28 13 28 29 L18 40 H-18Z',
    gradient(c,[0,18],[0,44],jade),2.6);
  both(c,()=>{
    brushStroke(c,[[7,32],[13,26],[21,31]],6,1,night);
    fold(c,[[12,36],[20,37],[16,51],[12,43]],silk,1.4);
  });
  brushStroke(c,[[-22,37],[0,39],[22,37]],3,.3,P.cinnabar);
}

function segment(c: Ctx, edict: boolean) {
  const color = edict ? lacquer : jade;
  both(c,()=>{
    fold(c,[[16,-3],[40,-34],[36,-8],[16,18]],color);
    fold(c,[[15,8],[40,-4],[33,14],[19,24]],silk);
  });
  const spine=fill(c,'M-17 -41 L17 -41 L29 -18 L27 16 L14 37 L0 41 L-14 37 L-27 16 L-29 -18Z',
    gradient(c,[-29,0],[29,0],edict?lacquer:silk),2.5);
  dryBrush(c,spine,[-28,-40,56,80],P.ink,{count:55,len:9,alpha:.16});
  for(let i=0;i<3;i++){
    const y=-15+i*20, x=i===2 ? 20:27;
    const edge: Pt[]=[[-x,y-7],[-12,y+5],[0,y+10],[12,y+5],[x,y-7]];
    line(c,edge,night,3.3);
    line(c,edge,edict?P.gold:P.verdigris2,1.7);
  }
  if(edict){
    fill(c,'M-17 -28 H17 V29 L0 20 L-17 29Z',P.cinnabar,3);
    goldTrim(c,new Path2D('M-14 20 V-25 H14 V20'),1.9);
    trace(c,'M0 -17 V16 M-8 -11 H8 M-9 -3 H9 M0 -3 L-8 9 M0 -3 L8 9',sun,3.8);
    line(c,[[-20,-28],[20,-28]],P.ink,5);
    line(c,[[-20,-29],[20,-29]],P.gold,2);
  }else{
    fold(c,[[0,-32],[9,-13],[0,9],[-9,-13]],jade,1.6);
    fold(c,[[0,-5],[7,8],[0,27],[-7,8]],silk,1.5);
  }
}

function serpentTail(c: Ctx) {
  both(c,()=>{
    flame(c,[[4,1],[25,-2],[34,-22],[41,-43]],6);
    fold(c,[[4,13],[8,-25],[39,-49],[24,-5]],jade);
    fold(c,[[8,23],[26,-9],[32,-26],[17,20]]);
  });
  fold(c,[[0,52],[-22,27],[0,-50],[22,27]],silk,2.6);
  fold(c,[[0,27],[-10,-4],[0,-33],[10,-4]],jade);
  line(c,[[-19,23],[0,37],[19,23]],P.cinnabar2,3);
}

const dragonHead: SpriteDef = {
  id:'m_serpent_head', w:176,h:168,radius:30,
  anchors:{mouth:[0,50],neck:[0,-50],eyeL:[-23,0],eyeR:[23,0]},
  draw:serpentHead,
  glow(c) { both(c,()=>glow(c,23,-1,7,'#ff6810')); glow(c,0,48,9,'#ff5230'); },
};
const dragonSegment: SpriteDef = {
  id:'m_serpent_seg',w:88,h:88,radius:26,anchors:{front:[0,30],back:[0,-30]},
  draw:c=>segment(c,false),
  glow:c=>trace(c,'M0 -18 V-8 M0 6 V14','#217978',2.4),
};
const dragonEdict: SpriteDef = {
  ...dragonSegment,id:'m_serpent_edict',draw:c=>segment(c,true),
  glow:c=>trace(c,'M-14 19 V-23 H14 V19 M0 -17 V16 M-8 -11 H8 M-9 -3 H9','#ff4b12',3.3),
};
const dragonTail: SpriteDef = {
  id:'m_serpent_tail',w:94,h:112,radius:20,anchors:{front:[0,40],tip:[0,-49]},
  draw:serpentTail,
};
function serpentChain(c: Ctx,layer:'draw'|'glow') {
  [dragonHead,dragonSegment,dragonEdict,dragonSegment,dragonTail].forEach((part,i)=>{
    c.save(); c.translate(0,[135,57,-5,-67,-145][i]); part[layer]?.(c,0); c.restore();
  });
}
const chainPreview: SpriteDef = {
  id:'preview_serpent_chain',w:180,h:420,
  draw:c=>serpentChain(c,'draw'),glow:c=>serpentChain(c,'glow'),
};
export const SERPENT_SPRITES = [dragonHead,dragonSegment,dragonEdict,dragonTail,chainPreview];

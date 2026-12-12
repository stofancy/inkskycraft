// 灯河的机关。先铺原船板和接缝，甲片与纸纹只落在板内，保留露在轮廓外的细杆。
import { PAL, TONE, bevel, body, dryBrush, ell, hatch, neon, orb, poly, rivetLine, rivetRing,
  scales, seamLine, stroke, type Ctx, type Shape, type Tone } from './b2_helpers';

const pearl = '#fff2bd', copper = '#ce893d', jade = '#9fe4dc';
type Paint = string | CanvasGradient;

function plate(c: Ctx, s: Shape, tone: Tone, paint: () => void) {
  body(c, s, tone, {line:2, bev:2, blots:2, seed:67});
  c.save();
  c.clip(s.path);
  c.lineJoin = c.lineCap = 'round';
  paint();
  dryBrush(c, s.path, s.bb, '#fff0c0', {count:42, angle:-.62, len:6, width:1, alpha:.34});
  bevel(c, s, 1.4);
  c.restore();
}

function band(c: Ctx, x: number, y: number, u: number, v: number, ...colors: string[]) {
  const g = c.createLinearGradient(x,y,u,v);
  colors.forEach((color,i) => g.addColorStop(i/(colors.length-1), color));
  return g;
}

function brass(c: Ctx, w: number) {
  return band(c,-w,0,w,4,'#734223',pearl,'#cd853a','#69351a','#ffd982');
}

function panel(c: Ctx, d: string, color: Paint, width = 1.8) {
  const p = new Path2D(d);
  c.fillStyle = color; c.fill(p);
  if (width) { c.lineWidth = width; c.strokeStyle = PAL.ink; c.stroke(p); }
}

function line(c: Ctx, d: string, color: Paint, width = 1.5) {
  c.lineWidth = width; c.strokeStyle = color; c.stroke(new Path2D(d));
}

function pair(c: Ctx, paint: () => void) {
  for (const side of [-1,1]) {
    c.save(); c.scale(side,1); paint(); c.restore();
  }
}

// 铃鳗。青鳞从铆接的腹板下露出来，尾部的大铜铃里有一道透光的音孔。
export function bellEel(c: Ctx) {
  const eel = poly([[0,-64],[-19,-46],[-23,-15],[-9,5],[-15,34],[-5,68],[8,42],[5,8],[21,-15],[16,-46]],true);
  plate(c, eel, TONE.verd, () => {
    panel(c,'M-21-28Q-16-1-8 7L-13 34L-9 49L-2 58L9 39L4 15L7 3L21-24Q0-8-21-28Z',PAL.verdigris2);
    scales(c,eel,9);
    panel(c,'M-17-11L-6 3L-9 33L-3 43L4 32L1 8L11-6L-2 5Z',band(c,-7,0,6,0,jade,'#dbe9c8','#4c8381'),1);
    pair(c,()=>{
      panel(c,'M2-16L20-26L24-10L12 4L6-6Z',brass(c,17));
      line(c,'M8-11L15-15L13-9',PAL.cinnabar2,2.6);
    });
    panel(c,'M-14 31L-3 38L12 30L1 50L-8 61Z',brass(c,14));
    panel(c,'M-11 36L-4 42L-6 45L-11 42ZM6 35L0 42L0 45L5 42Z',PAL.ink,1);
    line(c,'M-10 39L-7 42M4 39L2 42',jade,1.8);
  });
  for (let y=0; y<50; y+=12) seamLine(c,[[-8,y],[8,y+4]],2);
  plate(c,poly([[-26,-55],[26,-55],[20,-22],[-20,-22]],true),TONE.goldm,()=>{
    panel(c,'M-25-51Q0-61 25-51L19-30Q0-21-19-30Z',brass(c,24));
    panel(c,'M-24-37Q0-32 24-37L23-29Q0-24-23-29Z',PAL.lacquer,1.5);
    line(c,'M-19-34Q0-29 19-34',pearl,1.3);
    pair(c,()=>{
      panel(c,'M9-52L11-39L17-41L18-54Z',PAL.cinnabar2,1);
      rivetLine(c,[9,-33],[18,-34],3,1.2);
    });
    panel(c,'M-9-44Q-9-52 0-52Q9-52 9-44L6-37L2-36V-29H-2V-36L-6-37Z',PAL.iron2);
    line(c,'M-6-42Q0-36 6-42M0-39V-31',jade,2);
    line(c,'M-4-46Q0-50 4-46',PAL.gold,2);
  });
}

export function glowBell(c: Ctx) {
  neon(c,[[-6,-42],[-3,-40],[0,-39],[3,-40],[6,-42]],'#62cabf',1.6,false);
}

// 灯船。窗格与船板都顺着船身收窄，左右两排罩灯照向船头。
export function lampBoat(c: Ctx) {
  const deck = poly([[-35,-42],[-27,40],[0,60],[27,40],[35,-42]],true);
  plate(c,deck,TONE.lacquer,()=>{
    hatch(c,deck,0,6,'#f2bc74',1.4,.48);
    panel(c,'M-22-43L-17 19L0 53L17 19L22-43Z',PAL.iron2);
    pair(c,()=>{
      panel(c,'M17-34L22 12L16 32L0 50L0 58L29 30L36-41Z',brass(c,29));
      panel(c,'M15-27L19 16L15 27L3 41L7 27Z',PAL.cinnabar2);
      line(c,'M29-28L26 8L17 31L5 43',pearl,1.6);
      rivetLine(c,[24,15],[15,34],4,1.45);
    });
    panel(c,'M-15-22H15V17L0 25L-15 17Z',band(c,0,-10,0,18,'#7b291e','#ffd884','#af421c'));
    for (const x of [-11,-6,0,6,11]) seamLine(c,[[x,-14],[x,19]],2.4,PAL.lacquer,pearl);
    panel(c,'M-19 7L0 14L19 7L14 24L0 33L-14 24Z',PAL.verdigris2);
    line(c,'M-16 10L0 17L16 10M-12 22L0 29L12 22',PAL.gold,2);
    panel(c,'M-7 29L0 25L7 29L0 43Z',brass(c,9));
    line(c,'M0 29V35',PAL.cinnabar2,2.1);
  });
  plate(c,poly([[-7,-53],[7,-53],[7,15],[-7,15]],true),TONE.goldm,()=>{
    panel(c,'M-4-49H4L5-16L0 3L-5-16Z',PAL.cinnabar2);
    line(c,'M0-45V-21',PAL.gold,1.7);
  });
  for (const x of [-25,25]) {
    plate(c,poly([[x-5,-27],[x+5,-27],[x+5,10],[x-5,10]],true),TONE.paper,()=>{
      c.translate(x,0);
      c.fillStyle=band(c,-5,0,5,0,'#b83718','#ffbc49',pearl,'#ff962c','#ae241d');
      c.fillRect(-5,-27,10,37);
      for (const y of [-19,-7,5]) line(c,'M-6 '+y+'h12',PAL.cinnabar2,2);
    });
    seamLine(c,[[x,-36],[x,28]],2);
  }
  c.save(); c.clip(deck.path);
  panel(c,'M-14-29L0-36L14-29Q15-12 22-15L19-10Q0-2-19-10L-22-15Q-15-12-14-29Z',band(c,0,-33,0,-6,jade,PAL.verdigris2,PAL.iron2));
  for (let x=-12; x<=12; x+=4) seamLine(c,[[x,-28],[x*1.4,-11]],1.3,PAL.iron,jade);
  line(c,'M-17-25L0-30L17-25M-21-13Q0-3 21-13',PAL.gold,2.4);
  line(c,'M-14-20L0-23L14-20',PAL.iron,2);
  c.restore();
}

export function glowBoat(c: Ctx) {
  c.save();
  c.globalAlpha=.52;
  for (const x of [-25,25]) for (const y of [-13,-1]) orb(c,x,y,7,PAL.neonAmber);
  c.restore();
}

// 镜鱼。左右镜鳍各有一道斜向的水面倒影，光束从中央镜座射出。
export function mirrorFish(c: Ctx) {
  // 先在画布坐标下描外缘，再镜像内部。墨线的细小错笔在两侧有相同的偏移。
  for (const s of [-1,1]) {
    const fin=poly([[s*9,-22],[s*41,-42],[s*34,15],[s*7,29]],true);
    plate(c,fin,TONE.paper,()=>{
      c.scale(s,1);
      panel(c,'M8-18L41-42L36 14L8 27Z',PAL.verdigris2);
      panel(c,'M12-13Q25-31 35-32Q37-4 29 8L15 17Z',band(c,11,2,36,-13,'#2b5968',jade,'#f4f4da','#5497ab'));
      line(c,'M14 3L36-20M15 9L33-10','#fffce1b0',2.5);
      panel(c,'M7-19L40-41L34-28L19-15L12 2Z',brass(c,36),1.2);
      panel(c,'M13 9L31 2L22 14L11 21Z',brass(c,28),1.4);
      line(c,'M18 3Q17-6 25-15',PAL.verdigris2,1.5);
      rivetLine(c,[18,10],[24,7],3,1);
    });
  }
  const torso=poly([[0,-47],[-14,-15],[-10,28],[0,47],[10,28],[14,-15]],true);
  plate(c,torso,TONE.verd,()=>{
    scales(c,torso,7.5);
    panel(c,'M-8-24L0-16L8-24L4-11L0-7L-4-11Z',brass(c,8));
    panel(c,'M-13 10L0 14L13 10L10 25L0 37L-10 25Z',brass(c,12));
    pair(c,()=>{
      panel(c,'M9 14L3 19L5 25L9 21Z',PAL.iron2,1);
      line(c,'M7 18L5 21',jade,1.4);
    });
  });
  body(c,ell(0,0,9),TONE.goldm,{line:2,bev:2});
  rivetRing(c,0,0,12,6,1,'#d8b879');
  panel(c,'M0-8L7-3L5 5L0 7L-5 5L-7-3Z',band(c,-4,-5,5,7,pearl,jade,'#074064'));
  line(c,'M-5 0L0-4','#ffffff',1.8);
}

export function glowMirror(c: Ctx) {
  c.save();
  c.globalAlpha=.42;
  orb(c,0,0,8,'#65dded');
  c.restore();
}

// 伞客。两层错色油纸围着铜轴折起，伞合时仍看得见下方的衣襟和木屐。
export function umbrella(c: Ctx) {
  plate(c,poly([[-8,2],[8,2],[15,42],[6,52],[0,28],[-6,52],[-15,42]],true),TONE.night,()=>{
    pair(c,()=>{
      panel(c,'M1 13L8 8L11 19L0 30L-1 20Z',PAL.paper);
      panel(c,'M8 16L14 36L6 43L0 34Z',PAL.cinnabar2);
      line(c,'M8 22L3 31L6 37L11 32',PAL.gold,1.7);
      line(c,'M6 43L14 40',PAL.paper,2);
    });
    panel(c,'M-10 23L0 26L10 23V30L0 32L-10 30Z',brass(c,12));
    line(c,'M-5 16L-2 17M2 17L5 16',jade,2);
  });
  const canopy=ell(0,-20,43,32);
  body(c,canopy,TONE.paper,{line:2,bev:3});
  c.save(); c.clip(canopy.path); c.translate(0,-20); c.scale(1,32/43);
  for(let i=0;i<12;i++){
    c.rotate(Math.PI/6);
    const fold=band(c,3,0,42,0,...(i%3===0 ? ['#c19b72',PAL.paper,'#bca174'] : ['#591421','#de4b26','#871b13']));
    panel(c,'M0 0L41-11Q48 0 41 11Z',fold,1.3);
    panel(c,'M34-9Q30 0 34 9Q27 8 23 0Q27-8 34-9Z',i%3===0 ? PAL.cinnabar2 : '#f4c58a',1.2);
    line(c,'M0 0L36 0M39-10Q36 0 39 10',PAL.gold,1.3);
    stroke(c,[[29,0],[24,0],[19,0]],3,.65,PAL.cinnabar2);
  }
  c.restore();
  dryBrush(c,canopy.path,canopy.bb,'#4c1208',{count:65,len:7,width:1,alpha:.28});
  body(c,ell(0,-20,10,8),TONE.goldm,{line:1.7,bev:2});
  rivetRing(c,0,-20,6,6,1.25,pearl);
  panel(c,'M0-26L6-20L0-14L-6-20Z',PAL.verdigris2,1.5);
}

export function glowUmbrella(c: Ctx) {
  c.save();
  c.globalAlpha=.35;
  orb(c,0,-20,5.5,'#5bcbd3');
  c.restore();
}

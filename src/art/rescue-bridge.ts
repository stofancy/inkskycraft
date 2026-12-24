// 晓山断桥。这里放桥的几何、过桥的站位，和只画一次的山崖、松、驿亭、桥墩。
// 会动的小件在 bridge-crew.ts，桥板和笔里的光在 src/gl/river.ts，都由显卡画。
import { clamp, lerp, TAU } from '../core/math';
import { drawFestivalLamp } from './festival';
import { PAL as P, brushStroke, dryBrush, inkOutline, pathFrom, rng, type Pt } from './style';

type Ctx = CanvasRenderingContext2D;
export const LEFT = 235, RIGHT = 665, DECK = 760;
export const BREAK_TIME = .36;
export const unit = (n: number) => clamp(n, 0, 1);
export function ease(n: number) {
  const u = unit(n);
  return u*u*(3-2*u);
}
const slate = '#233236', pine = '#283831', sun = '#ffdf92';
export interface BridgeWarning {
  worker: number; x: number; elapsed: number; windup: number;
  ward?: 'aim' | 'shield' | 'caught';
  wardAt?: number;
}
export const shielded = (a: BridgeWarning) => a.ward === 'shield' || a.ward === 'caught';

function shape(c: Ctx, points: Pt[], color: string, width = 0) {
  const path = pathFrom(points);
  c.fillStyle = color;
  c.fill(path);
  if (width) { c.strokeStyle = P.ink; c.lineWidth = width; c.stroke(path); }
  return path;
}

function line(c: Ctx, points: Pt[], color: string, width: number) {
  c.strokeStyle = color;
  c.lineWidth = width;
  c.stroke(pathFrom(points, false));
}

function oval(c: Ctx, x: number, y: number, rx: number, ry: number, color: string, angle = 0) {
  c.fillStyle = color;
  c.beginPath();
  c.ellipse(x, y, rx, ry, angle, 0, TAU);
  c.fill();
}

function wash(c: Ctx, x: number, y: number, w: number, h: number, color: string) {
  c.save();
  c.translate(x, y); c.scale(w, h);
  const g = c.createRadialGradient(0, 0, 0, 0, 0, 1);
  // 径向渐变保留边缘的原色，避免透明黑在纸面上形成一圈灰边。
  g.addColorStop(0, color); g.addColorStop(1, color.slice(0, 7) + '00');
  c.fillStyle = g; c.fillRect(-1, -1, 2, 2);
  c.restore();
}

// 共用竞渡花灯的纸罩和流苏，预绘六帧供桥头、桥工和亭檐缩放。
const lamps = { lamp: [] as HTMLCanvasElement[], wisp: [] as HTMLCanvasElement[] };
function lamp(c: Ctx, x: number, y: number, w: number, t: number, red = false) {
  const kind = red ? 'lamp' : 'wisp', frame = Math.floor(t * 8) % 6;
  let img = lamps[kind][frame];
  if (!img) {
    img = lamps[kind][frame] = document.createElement('canvas');
    img.width = 68; img.height = 88;
    drawFestivalLamp(img.getContext('2d')!, 34, 44, 68, frame, kind);
  }
  c.drawImage(img, x-w/2, y-w*44/68, w, w*88/68);
}

// 山石的折面、披麻皴和崖际苔点。靠近断口的一面留出窄窄的纸白。
function cliffs(c: Ctx, seed: number) {
  const r = rng(seed);
  shape(c,[[-10,759],[159,766],[134,869],[138,891],[119,902],
    [98,974],[84,1028],[78,1079],[-10,1085]],slate);
  for (let i = 0; i < 13; i++) {
    const x = 168 - i * 19 + r() * 15, y = 760 + r() * 48 + (i === 0 ? 16 : 0);
    const w = 25 + r() * 42, h = 216 + r() * 135;
    const dx = -h * (.17 + r() * .51);
    const rock: Pt[] = [[x-w,y-24],[x-12,y-14],[x,y+4],[x-8,y+38],[x-4,y+52],
      [x+dx*.6,y+h*.52],[x+dx*.56,y+h*.53],[x+dx,y+h],[x+dx-w,y+h+15],[x-w*1.4,y+48]];
    const p = shape(c, rock, [slate, '#39413f', '#4a524c', '#55544a'][i%4]);
    c.save(); c.clip(p);
    shape(c, [[x-13,y-20],[x+7,y],[x+dx,y+h],[x+dx*.7-9,y+h*.67],
      [x-20,y+44],[x-19,y+25],[x-36,y+66]], '#b5af95');
    shape(c, [[x-w,y],[x-16,y+21],[x-35,y+91],[x-25,y+89],[x+dx,y+h],[x-w*4,y+h]], '#191f21bd');
    for (let j=0; j<42; j++) {
      const a=x-w*r(), b=y+r()*h*.74, len=10+r()*110;
      brushStroke(c, [[a,b],[a-3,b+len*.3],[a+dx/h*len,b+len]], r()*4,.2,
        r()>.4?'#12181870':'#fff4cd44', {seed:j,jitter:.6});
    }
    dryBrush(c,p,[x-w,y,w,h],P.ink,{count:220,alpha:.32,angle:1.95,len:28,seed:i});
    c.restore();
    inkOutline(c,p,1.2,P.ink2,i);
  }
  for (let i=0; i<340; i++) {
    const y = 785 + r()*160, x = 175 - (y-785)*.52 - r()*140;
    oval(c,x,y,.5+r()*4,.6+r()*2,i%4?'#161d1c80':'#c5b79080',-.6);
  }
}

function oldPine(c: Ctx) {
  const r = rng(63);
  const b = (p:Pt[], w:number) => {
    brushStroke(c,p,w,1,P.ink2,{jitter:.22});
    c.save(); c.translate(0,-w*.22); brushStroke(c,p,w*.2,.2,P.paper3); c.restore();
  };
  b([[-38,717],[14,645],[9,604],[44,548],[112,532],[137,513]],27);
  b([[4,607],[58,586],[90,599],[146,568]],13);
  b([[46,548],[24,519],[-15,510]],11);
  for (const [x,y] of [[45,555],[131,518],[172,534],[21,509],[93,593],[154,571],[13,611]]) {
    b([[x-45,y+17],[x-13,y],[x+27,y-7]],5);
    for (let i=0;i<36;i++) {
      const dx = r()*94-47, sy = y-Math.cos(dx*.028)*16+r()*14;
      const sx = x+dx;
      oval(c,sx,sy,4+r()*15,1+r()*5,i%2?'#25352edf':'#192420de',-.25+r()*.3);
      for (let j=0;j<12;j++) {
        const a = r()*3.1;
        line(c,[[sx,sy+2],[sx+Math.cos(a)*14,sy-Math.sin(a)*r()*16]],j%4?pine:'#777553',.5+r());
      }
    }
  }
}

// 驿亭只留空钩。谁过了桥，谁手上的灯才会挂在这里。
function pavilion(c: Ctx) {
  // 先是一间暗驿。窗下的三格与挂钩一一对应，登岸时从右到左点亮。
  for (let i=0;i<3;i++) {
    const x=porterX(i,1);
    c.fillStyle='#302523'; c.fillRect(x-15,614,55,131);
    for(let j=0;j<5;j++){
      c.fillStyle='#64432d'; c.fillRect(x-11+j*10,627,7,84);
    }
    for(const y of [631,645,697,710]){
      c.fillStyle=P.bronze2; c.fillRect(x-14,y,52,4);
    }
    shape(c,[[x+12,652],[x+28,669],[x+12,686],[x-4,669]],P.bronze,2);
    shape(c,[[x+12,659],[x+21,669],[x+12,679],[x+3,669]],P.bronze2);
  }
  for (const x of [726,782,838,894]) {
    line(c,[[x,594],[x,770]],P.ink,12);
    line(c,[[x-3,604],[x-3,750]],P.cinnabar3,5);
    for (const y of [621,735]) { c.fillStyle=P.gold2;c.fillRect(x-7,y,14,4); }
  }
  c.fillStyle='#311d17'; c.fillRect(719,589,190,30);
  const roof = new Path2D('M696 555 Q733 595 829 488 Q859 534 932 543 L930 596 L807 607 Q716 602 696 555Z');
  c.fillStyle=slate; c.fill(roof); inkOutline(c,roof,3);
  dryBrush(c,roof,[696,493,232,113],P.paper,{count:300,alpha:.25,angle:2.03,len:25});
  for (let i=0;i<23;i++) {
    const t=i/22;
    line(c,[[813+25*t,513],[723+t*203,582+22*Math.sin(t*3.1)]],'#918979',1.4);
  }
  brushStroke(c,[[685,542],[721,577],[797,598],[920,583]],1,10,P.ink);
  brushStroke(c,[[685,542],[721,574],[797,595],[920,580]],.5,3,P.gold);
  brushStroke(c,[[821,462],[824,489],[861,512],[915,513]],1,10,P.ink2);
  line(c,[[749,605],[901,612]],P.ink,12);
  line(c,[[749,601],[901,608]],P.gold2,2);
  for(let i=0;i<3;i++) {
    const x=porterX(i,1)+16;
    const cord:Pt[]=[[x,608],[x,621],[x+3,625],[x+7,621]];
    line(c,cord,P.ink,5);
    line(c,cord,P.gold,1.9);
    oval(c,x,617,4,5,P.cinnabar3);
    oval(c,x,615,3,2,sun);
  }
}

// 最后一块顺着断口收为楔形，承接笔迹铺出的第一块桥板。
const plank=(x:number):Pt[]=>[[x,768],[Math.min(LEFT,x+21),768],
  [Math.min(LEFT,x+33),744],[Math.min(LEFT-2,x+13),744]];

function pier(c: Ctx) {
  for (const x of [115,196]) {
    line(c,[[x,764],[x-8,842],[x-8,852]],P.ink,17);
    line(c,[[x+4,775],[x-3,847]],P.bronze,4);
    line(c,[[x-56,766],[x-7,834],[x+31,768]],P.ink2,9);
    for (let j=0;j<4;j++) line(c,[[x-15,809+j*4],[x+6,812+j*4]],P.paper3,2);
  }
  const beam=shape(c,[[-5,747],[238,750],[233,757],[247,761],[227,765],[241,770],[226,781],[-5,781]],P.ink2,2);
  dryBrush(c,beam,[-5,755,250,24],P.paper3,{angle:0,count:130,alpha:.55,len:49});
  for (let x=-5; x<LEFT; x+=23) {
    const face=plank(x);
    shape(c,face,x%3?P.bronze:'#946c46',1.4);
    line(c,[[x,767],face[3],face[2]],P.paper3,1.5);
    oval(c,x+8,764,1.7,1.2,P.ink);
  }
  for (const x of [14,214]) {
    line(c,[[x,685],[x,747]],P.ink,13);
    line(c,[[x-3,687],[x-3,743]],P.bronze,4);
    for(let i=0;i<4;i++) line(c,[[x-8,695+i*4],[x+8,692+i*4]],P.paper3,2.6);
    shape(c,[[x-10,687],[x,673],[x+10,687]],P.gold2,2);
  }
  c.strokeStyle=P.bronze2; c.lineWidth=4;
  c.stroke(new Path2D('M-5 688 Q124 735 214 700'));
}

// 两侧的远山隐到纸雾里，江面反射檐下的暖光。崖、松和桥墩压在这层之上。
function gorge(c: Ctx) {
  wash(c,450,816,685,232,'#f1e5c7ed');
  for (const side of [-1,1]) {
    c.save();
    if (side===1) { c.translate(900,0); c.scale(-1,1); }
    for (let i=0;i<3;i++) {
      const r=rng(542+i+side*23);
      const ridge: Pt[]=[[-42,941]];
      for(let x=-24;x<720;x+=2+r()*6) {
        const h=Math.sin(x*.031+i*1.4+side)+.4*Math.sin(x*.059+i)+.16*Math.sin(x*.124);
        const y=588+i*56+x*.32+34*h+r()*11+Math.max(0,x-422+i*81)*.53;
        ridge.push([x,y]);
        if(y>915) break;
      }
      const shade=c.createLinearGradient(0,622+i*56,0,915);
      shade.addColorStop(0,['#66706852','#3e534f6b','#304440a1'][i]);
      shade.addColorStop(1,'#435d5400');
      c.fillStyle=shade; c.fill(pathFrom(ridge,true,true));
      for(const [x,y] of ridge){
        if(y>796) continue;
        const h=14+r()*61;
        line(c,[[x,y+4],[x-h*.19,y+h*.34],[x-h*.21,y+h]],'#1c262409',2+r()*5);
        if(r()>.7) continue;
        for(let j=0;j<4;j++) oval(c,x+j,y-2+j*2,1+j,2,'#30444026',-.31);
      }
    }
    c.restore();
  }
  wash(c,450,776,319,66,'#fff4dc76');
  wash(c,450,897,541,156,'#224040db');
  wash(c,694,903,134,110,'#ffbc6263');
  const r=rng(487);
  for (let i=0;i<135;i++) {
    const x=r()*844,y=842+r()*166,w=12+r()*86;
    const a=Math.sin((y-842)/166*Math.PI)*(.07+r()*.19);
    c.globalAlpha=a;
    line(c,[[x,y],[x+w*.57,y-2],[x+w,y]],i%3?P.paper:slate,r()*2);
  }
  c.globalAlpha=1;
}

// 桥景只烘一次，按 scale 倍的分辨率画，放到高分屏上仍看得清皴笔。上传到显卡后不再留着画布。
export function bakeBridgeLandscape(scale: number): HTMLCanvasElement {
  const layer = document.createElement('canvas');
  layer.width=Math.round(900*scale); layer.height=Math.round(640*scale);
  const c=layer.getContext('2d')!;
  c.scale(scale,scale);
  c.translate(0,-450);
  c.lineJoin='round'; c.lineCap='round';
  gorge(c);
  for(const side of [-1,1]){
    c.save();
    if(side===1){ c.translate(900,0); c.scale(-1,1); }
    wash(c,115,692,238,143,'#ffefcebb');
    cliffs(c,119+side);
    c.restore();
  }
  oldPine(c); pavilion(c);
  pier(c); c.save(); c.translate(900,0); c.scale(-1,1); pier(c); c.restore();
  const fade=c.createLinearGradient(0,940,0,1080);
  fade.addColorStop(0,'#000'); fade.addColorStop(1,'transparent');
  c.globalCompositeOperation='destination-in';
  c.fillStyle=fade; c.fillRect(0,450,900,640);
  return layer;
}

export function deckHeight(pts: readonly number[], x: number): number {
  if (x<=LEFT || x>=RIGHT) return DECK;
  for (let j=2;j<pts.length;j+=2) {
    if(pts[j]>=x) return lerp(pts[j-1],pts[j+1],unit((x-pts[j-2]) / Math.max(.01,pts[j]-pts[j-2])));
  }
  return DECK;
}

export const GRIP_TIME = .7, HAUL_TIME = .5;
export interface BridgeLifeline {
  worker: number;
  x: number; y: number;
  toX: number; toY: number;
  until: number;
  contacts: number;
  tension: number;
  straining?: boolean;
  readonly ready: boolean;
  pulledAt?: number;
}
export interface PorterRetreat { time: number; crossing: number; line?: BridgeLifeline }
export type Retreats = readonly (PorterRetreat | undefined)[];

export function porterX(i: number, crossing: number): number {
  return lerp(176-i*58,858-i*56,unit((crossing-i*.11)/.74));
}

// 与结算画卷一致，从左到右是蓝衣少年、绿衣老人和红衣领队。
// 衣折、斗笠和五官只画一次。手脚、灯、风中飘带与姿态仍逐帧由过桥速度驱动。
export const coats = [P.cinnabar2,P.verdigris2,'#354c70'];
const hems = ['#ff6930','#79c693','#789fce'];
const torsos=new Map<number,HTMLCanvasElement>();
/** 第 i 名桥工的上身，64 见方，scale 是每单位的像素数。腰在 (32,51)，脸朝右。 */
export function bakeTorso(i:number, scale:number): HTMLCanvasElement {
  const image=document.createElement('canvas');
  image.width=image.height=64*scale;
  const b=image.getContext('2d')!;
  b.scale(scale,scale); b.translate(32,51); b.lineJoin=b.lineCap='round';
  const wide=i===0?13:11;
  const coat:Pt[]=[[-wide,-17],[-6,-26],[9,-24],[wide,-16],[10,-6],[14,5],[-3,8],[-16,7],[-12,-6]];
  shape(b,coat,coats[i],2.6);
  shape(b,[[-10,-17],[-6,-24],[4,-20],[5,-11],[-5,-6]],hems[i]);
  shape(b,[[-12,-12],[-2,-7],[-14,6]],'#17120f7a');
  line(b,[[-7,-24],[5,-14],[11,-21]],P.paper,2.8);
  line(b,[[4,-14],[1,-7]],P.ink,1.8);
  line(b,[[-11,-4],[10,-6]],P.ink,5.3);
  line(b,[[-10,-5],[10,-7]],P.bronze,2.6);
  oval(b,1,-6,2.4,2.3,P.gold);
  // 桥工腰间挂绳。领队带一大捆绳，少年背一截断木。
  if (i===2) {
    shape(b,[[-20,-22],[-15,-26],[-9,1],[-16,2]],P.bronze,1.8);
    line(b,[[-18,-18],[-14,-4]],P.paper3,1.5);
    line(b,[[-20,-10],[-11,-12]],P.ink2,3);
  } else {
    oval(b,-12,-5,6,10,P.ink2,-.22);
    for(let j=0;j<3;j++){
      b.beginPath(); b.ellipse(-13+j,-6,3.8,7.6,-.2,0,TAU);
      b.lineWidth=1.2; b.strokeStyle=j===1?P.bronze:P.gold; b.stroke();
    }
  }
  oval(b,1,-29,11,11,P.ink);
  shape(b,[[-3,-33],[9,-35],[11,-29],[14,-27],[11,-25],[10,-20],[3,-20],[-3,-23]],'#d8874c',1.5);
  oval(b,8,-26,4,2.8,'#ffba75');
  oval(b,8,-28,1.3,1.7,P.ink);
  oval(b,-2,-26,2.9,3.6,'#ec9956');
  if (i===0) line(b,[[7,-24],[12,-23]],P.ink,2);
  if (i===1) {
    shape(b,[[2,-24],[10,-22],[12,-25],[12,-21],[9,-12],[4,-17]],'#e7d6b2',1.2);
    line(b,[[7,-23],[9,-17]],P.paper3,1.2);
  }
  // 经过侧倾透视的竹篾编织，帽檐下保留能看清脸的缺口。
  b.translate(0,-3);
  b.rotate((i-1)*.065);
  const shade=b.createLinearGradient(-21,-38,17,-32);
  shade.addColorStop(0,'#7f391c'); shade.addColorStop(.42,'#d4832f'); shade.addColorStop(1,'#ffd781');
  const hat:Pt[]=[[-22,-29],[-3,-45],[3,-46],[21,-32],[9,-31],[-12,-26]];
  b.fillStyle=shade; b.fill(pathFrom(hat)); b.lineWidth=2.8; b.strokeStyle=P.ink; b.stroke(pathFrom(hat));
  for(let j=-3;j<=3;j++) line(b,[[0,-44],[j*5.2,-30-j*.6]],'#744119aa',.98);
  line(b,[hat[0],hat[5],hat[4],hat[3]],'#ffe492',1.7);
  line(b,[[-6,-42],[5,-43]],coats[i],2.9);
  return image;
}

function torso(c:Ctx,i:number) {
  let image=torsos.get(i);
  if(!image) torsos.set(i,image=bakeTorso(i,2));
  c.drawImage(image,-32,-51,64,64);
}

// 铜雀回援沿用过桥时的同一组桥工和灯。躯干的局部原点在腰，头朝右。
export { torso as drawPorterTorso, lamp as drawBridgeLamp };

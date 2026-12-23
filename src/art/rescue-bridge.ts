// 晓山断桥。两岸按山水长卷分层，桥板、悬索与过桥人的落脚点都来自同一笔。
import { clamp, lerp, TAU } from '../core/math';
import { drawFestivalLamp } from './festival';
import { PAL as P, brushStroke, dryBrush, inkOutline, pathFrom, rng, type Pt } from './style';

type Ctx = CanvasRenderingContext2D;
const LEFT = 235, RIGHT = 665, DECK = 760;
export const BREAK_TIME = .36;
const unit = (n: number) => clamp(n, 0, 1);
function ease(n: number) {
  const u = unit(n);
  return u*u*(3-2*u);
}
const slate = '#233236', pine = '#283831', sun = '#ffdf92';
export interface BridgeWarning {
  worker: number; x: number; elapsed: number; windup: number;
  ward?: 'aim' | 'shield' | 'caught';
  wardAt?: number;
}
const shielded = (a: BridgeWarning) => a.ward === 'shield' || a.ward === 'caught';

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

/** 桥桩向断口探出一根短梁。判定中心在灯腹，落笔后金环转青。 */
export function drawBridgeAnchor(c: Ctx, x: number, y: number, lit: boolean, t: number) {
  c.save();
  c.translate(x, y);
  c.lineCap = c.lineJoin = 'round';
  const side = x === LEFT ? -1 : 1;
  const beam: Pt[] = [[side*21,-46],[side*21,-61],[-side*8,-61]];
  line(c,beam,P.ink,9);
  line(c,beam,P.bronze,5);
  line(c,[[side*21,-81],[side*21,-57]],P.ink,8);
  line(c,[[side*21,-81],[side*21,-57]],P.bronze,4);
  line(c,[[side*21,-64],[-side*8,-64]],P.gold,1.7);
  line(c,[[0,-62],[0,-24]],P.ink,5);
  line(c,[[0,-62],[0,-24]],P.gold,2);
  const color = lit ? '#6effd7' : '#ffdf7b';
  wash(c,0,0,78,83,lit?'#34d5aacc':'#ff952ac9');
  const r = lit ? 43 : 46 + 2.5*Math.sin(t*5);
  c.beginPath(); c.arc(0,0,r,0,TAU);
  c.fillStyle = lit ? '#0f564bd6' : '#42190dab'; c.fill();
  c.lineWidth=10; c.strokeStyle='#142326'; c.stroke();
  c.lineWidth=5; c.strokeStyle=color; c.stroke();
  lamp(c,0,5,59,t,true);
  c.restore();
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
        line(c,[[x,y+4],[x-h*.19,y+h*.34],[x-h*.21,y+h]],'#1c26240f',.8+r()*4);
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

let landscape: HTMLCanvasElement | undefined;
export function bridgeLandscape(): HTMLCanvasElement {
  if (landscape) return landscape;
  const layer = document.createElement('canvas');
  layer.width=900; layer.height=640;
  const c=layer.getContext('2d')!;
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
  return landscape=layer;
}

function flagAtInn(c: Ctx, t: number) {
  line(c,[[714,731],[704,523]],P.ink2,5);
  oval(c,704,523,4,7,P.gold);
  const flag: Pt[] = [], hem: Pt[] = [];
  for (let i=0;i<=22;i++) {
    const u=i/22, y=533+u*(10*Math.sin(u*6+t*4)+6);
    flag.push([704-u*97,y]); hem.push([705-u*96,y+32*(1-u*u)]);
  }
  shape(c,[...flag,...hem.reverse()],P.cinnabar2);
  line(c,flag,P.gold,1.6);
  line(c,hem,P.cinnabar,3);
  shape(c,[[697,541],[697,555],[683,547]],sun);
}

function brokenCable(c: Ctx, t: number, length: number, right: boolean) {
  if(length<=0) return;
  c.save();
  if(right) { c.translate(900,0); c.scale(-1,1); }
  c.translate(214,701);
  const snap = 50*Math.exp(-2.45*t)*Math.sin(10*t);
  const sway=Math.sin(t*2.3+(right?0:2))*9+snap;
  const end: Pt=[53+sway,(126-Math.abs(snap)*.86)*length];
  const chain: Pt[]=[[0,0],[33,18*length],[48,52*length],end];
  c.globalAlpha*=length;
  const rope=pathFrom(chain,false,true);
  c.strokeStyle=P.ink2; c.lineWidth=5; c.stroke(rope);
  c.strokeStyle=P.paper3; c.lineWidth=1.7; c.setLineDash([1,5]); c.stroke(rope);
  c.setLineDash([]);
  for(let j=-2;j<=2;j++) line(c,[end,[end[0]+j*4,end[1]+14+3*j]],P.bronze2,1.5);
  c.restore();
}

// 冲击从跨中传向两岸。残木先弹起、再翻面下坠，水面留下椭圆涟漪。
// 在桥桩和笔迹之下着色，抢先落笔也能从第一帧开始铺桥。
function collapse(c: Ctx, t: number, p: number) {
  if (t>1.65 || p>.6) return;
  c.save();
  c.globalAlpha*=1-ease(p/(t<0?.17:.6));
  const opacity=c.globalAlpha;
  if(t<.125) {
    const split=ease(t/.125);
    c.save();
    c.globalAlpha*=1-split;
    const cord:Pt[]=[];
    for(let j=0;j<=16;j++) {
      const u=j/16, x=214+472*u, y=701-u*(1-u)*(108-223*split);
      cord.push([x,y]);
      if (j%2===1) {
        line(c,[[x,y],[x,DECK-12]],P.ink2,3);
        oval(c,x,y,3.8,3.7,P.bronze);
      }
    }
    line(c,cord,P.ink2,6);
    line(c,cord,P.paper3,1.5);
    c.restore();
  }
  for(let i=0;i<15;i++) {
    const offset=i-7, x0=450+offset*28.6;
    const age=Math.max(0,t-.017*Math.min(Math.abs(offset-5),Math.abs(offset+5)));
    const life=.64+.08*(i%4), u=unit(age/life);
    const x=x0+Math.sin(2.7*i)*u*38;
    const y0=DECK-20*Math.cos(offset*.2);
    const water=942+(i%4)*19;
    if(age<life) {
      const y=lerp(y0,water,u*u)-(26+31*(i%3))*u*(1-u)*3;
      c.save();
      c.translate(x,y); c.rotate((i%2?-1:1)*u*(2.8+i%4));
      c.globalAlpha=opacity*(1-u*.66);
      const skew=offset*1.65;
      const face:Pt[]=[[-15,9],[15,9],[15+skew,-11],[-15+skew,-11]];
      shape(c,[[-15,7],[15,7],[14,18],[-15,17]],P.ink2,2);
      shape(c,face,i%2?'#79502d':'#926743',2.8);
      line(c,[face[0],face[1]],P.paper3,1.8);
      line(c,[[-12,5],[-12+skew,-8]],P.gold2,1.4);
      line(c,[[-11,13],[3,14],[12,13]],P.bronze2,2);
      oval(c,9,4,2.2,2.2,P.ink2);
      c.restore();
    } else {
      const span=unit((age-life)/.52);
      c.globalAlpha=opacity*(1-span)*.74;
      c.strokeStyle='#ffebc6'; c.lineWidth=2.5;
      c.beginPath(); c.ellipse(x,water,11+span*61,5+span*9,0,0,TAU); c.stroke();
      for(let k=0;k<4;k++) {
        const rise=span*(1-span)*(25+k*42);
        oval(c,x+(k-1.5)*span*35,water-rise,2,7,sun,span*(k-1));
      }
    }
  }
  c.restore();
}

function lightWindow(c: Ctx, i: number, age: number) {
  const light=ease((age+.023)/.045);
  if (!light) return;
  const x=porterX(i,1);
  c.save();
  c.globalAlpha*=light;
  c.fillStyle='#efac45b8';
  for(let j=0;j<5;j++){
    for(const y of [635,649,698]){
      c.fillRect(x-11+j*10,y,7,y===649?44:7);
    }
  }
  wash(c,x+14,670,57,104,'#ffae265c');
  wash(c,x+14,642,55,49,'#ffce5d83');
  // 柱下的火色倒映在崖脚水面上。
  wash(c,x-36,943,60,80,'#ffbd5659');
  for (let k=0;k<9;k++) {
    const shimmer=Math.sin(age*18+k*4.7);
    oval(c,x-38+shimmer*9,912+k*8,12+shimmer*9,1.4,'#ffca7280');
  }
  c.restore();
}

export function deckHeight(pts: readonly number[], x: number): number {
  if (x<=LEFT || x>=RIGHT) return DECK;
  for (let j=2;j<pts.length;j+=2) {
    if(pts[j]>=x) return lerp(pts[j-1],pts[j+1],unit((x-pts[j-2]) / Math.max(.01,pts[j]-pts[j-2])));
  }
  return DECK;
}

// 红光追着脚步铺到预判落点。第二次落点常在驿亭前，岸上固定木板也要接上。
function warningTrail(c: Ctx, crossing: number, a: BridgeWarning) {
  const from=porterX(a.worker,crossing);
  const front=lerp(from,a.x,unit(a.elapsed/(a.windup*.62)));
  const safe=shielded(a);
  const board=(face:Pt[])=>{
    const x=(face[0][0]+face[1][0])*.5;
    if (x<from-9 || x>a.x+9) return;
    c.save();
    c.globalAlpha*=.45+.55*unit((front+10-x)/18);
    shape(c,face,safe?'#166550d9':'#e5290ddb');
    line(c,[face[0],face[1]],safe?'#74ffd4':a.ward?'#ffe183':'#ff6b31',5);
    line(c,[face[0],face[3]],safe?'#19483d':'#72261b',1.8);
    if (x<=front && (front-x<24 || Math.cos((front-x)*.065+a.elapsed*8)>.4)) {
      line(c,[face[0],face[1]],'#fff1a2',3.4);
    }
    c.restore();
  };
  for(const mirror of [false,true]){
    if(mirror?a.x<RIGHT:from>LEFT) continue;
    for(let x=-5;x<LEFT;x+=23){
      const face=plank(x);
      if(mirror) for(const p of face) p[0]=900-p[0];
      board(face);
    }
  }
  return board;
}

// 灯芯的火焰被掌风往撞点扯。虚线瞄的是未来的空位，这条火舌始终咬住同一个人的脚。
function fuse(c: Ctx, crossing: number, pts: readonly number[], a: BridgeWarning) {
  const from=porterX(a.worker,crossing), to=a.x;
  if (to<=from) return;
  if (shielded(a)) {
    wash(c,from,deckHeight(pts,from)-65,102,128,'#3dfdcc82');
    return;
  }
  const front=lerp(from,to,ease(a.elapsed/(a.windup*.66)));
  const n=Math.ceil((front-from)/8), pulse=a.elapsed*12;
  const tongue:Pt[]=[], base:Pt[]=[];
  for (let j=0;j<=n;j++){
    const u=j/Math.max(1,n), x=lerp(from,front,u), deck=deckHeight(pts,x);
    const h=7+Math.max(0,Math.cos(j*2.3+pulse))*13+8*Math.sin(5*u-pulse*.5);
    tongue.push([x,deck+4-h]);
    base.push([x,deck+9]);
  }
  shape(c,[...base,...tongue.reverse()],'#ef3a0ac7');
  line(c,base,'#ffe195',3);
  wash(c,from,deckHeight(pts,from)-40,68,76,a.ward?'#ffb53e9f':'#ff330cac');
  for(let i=0;i<11;i++) {
    const age=(i*.381+a.elapsed*1.5)%1;
    const x=lerp(from,front,(i*.617+age*.31)%1);
    const y=deckHeight(pts,x)-44*age;
    line(c,[[x,y],[x+4,y-8]],i%2?'#f74913cc':'#ffffb6cc',2.4*(1-age)+.4);
  }
}

// 先把绳梯从接触到的灯下扯出。每条篾片对应一块桥板，收笔前始终悬在桥下。
function draftSpan(c: Ctx, pts: readonly number[]) {
  let origin=0, side=0, x=0, y=DECK, next=1;
  const cable:Pt[]=[];
  const step=(RIGHT-LEFT)/26;
  for (let i=0;i<pts.length;i+=2) {
    const px=pts[i], py=pts[i+1];
    if (!origin) {
      if (Math.hypot(px-LEFT,py-DECK)<66) origin=LEFT;
      else if (Math.hypot(px-RIGHT,py-DECK)<66) origin=RIGHT;
      else continue;
      side=origin===LEFT?1:-1;
      x=origin;
      cable.push([x,y+29]);
    }
    const other=side===1?RIGHT:LEFT;
    const landed=Math.hypot(px-other,py-DECK)<66;
    const end=landed?other:clamp(px,LEFT,RIGHT);
    if ((end-x)*side<1) continue;
    const limit=Math.min(80,(end-LEFT)*.65,(RIGHT-end)*.65);
    const height=DECK+clamp(py-DECK,-limit,limit);
    while(next<=26 && (end-origin)*side>=next*step) {
      const bx=origin+side*next*step;
      const by=lerp(y,height,(bx-x)/(end-x))+29;
      const lath:Pt[]=[[bx-side*4,by-14],[bx,by+12]];
      line(c,lath,'#142c29d0',11);
      line(c,lath,'#deae64',6);
      line(c,[[bx,by+6],[bx+side*4,by+12]],sun,2);
      next++;
    }
    x=end; y=height;
    cable.push([x,y+29]);
    if (landed) break;
  }
  if (cable.length<2) return 0;
  line(c,cable,'#152c29',9); line(c,cable,'#7bffda',4);
  wash(c,x,y+27,52,44,'#98ffdbeb');
  return Math.abs(x-origin)/(RIGHT-LEFT);
}

function crossingSpan(c: Ctx, t: number, p: number, pts: readonly number[], reverse: boolean,
  mark?: (face:Pt[])=>void) {
  const count=26, stride=(RIGHT-LEFT)/count;
  const u = (i:number) => reverse ? 1-i/count : i/count;
  const x = (i:number) => lerp(LEFT,RIGHT,u(i));
  const y = (i:number) => deckHeight(pts,x(i));
  const flight=p*(count+4);
  const tip=Math.min(flight,count);
  const trail: Pt[]=[];
  for (let i=0;i<tip;i++) trail.push([x(i),y(i)]);
  trail.push([x(tip),y(tip)]);
  // 水墨先行，飞白与金屑在笔锋聚拢；梁木自下而上落锁。
  c.save(); c.translate(0,32);
  line(c,trail,'#16241f30',37);
  c.restore();
  line(c,trail,'#30424240',43);
  line(c,trail,slate,26);
  line(c,trail,P.gold,4);
  const cable: Pt[]=[[reverse?686:214,700]];
  for(let i=0;i<tip;i++){
    const a=unit((flight-i)/3);
    const rise=(1-a)**2;
    // 每片桥板经过小幅反弹后咬合，已锁定的板面与行人始终同高。
    const snap=5*Math.sin(Math.PI*unit((a-.55)/.45));
    const x0=x(i),x1=x(i+1),y0=y(i)+rise*94-snap,y1=y(i+1)+rise*120-snap;
    c.save(); c.globalAlpha*=a;
    const split=unit((flight-i-1)*.33);
    const offset=(u(i)-.5)*-18;
    const face:Pt[]=[[x0,y0+10],[x1,y1+10],[x1+offset,y1-11],[x0+offset,y0-11]];
    shape(c,[[x0,y0+9],[x1,y1+9],[x1,y1+20],[x0,y0+20]],P.ink,1.5);
    shape(c,face,i%3?P.bronze:'#946a3a',1.5);
    line(c,[face[0],face[1]],P.gold,2.2);
    line(c,[face[0],face[3]],P.paper3,1.2);
    line(c,[[x0,y0+4],[x1,y1+3]],'#e5bc746c',1);
    line(c,[[x0,y0+17],[x1,y1+17]],P.cinnabar2,2.3);
    if(i%3===1) {
      line(c,[[x0,y0+13],[x1,y1+13]],P.bronze,4);
      oval(c,(x0+x1)*.5,(y0+y1)*.5+14,2.3,2.5,sun);
    }
    mark?.(face);
    if(i%2===0) {
      const cy=y0-(62-28*Math.sin(u(i)*Math.PI))*split;
      cable.push([x0,cy]);
      line(c,[[x0,y0+10],[x0-1,cy]],P.ink2,2.4);
      oval(c,x0,cy,3,3,P.gold2);
      oval(c,x0,y0+14,3,2,P.paper3);
    }
    if(a<1) { c.globalAlpha*=1-a; shape(c,face,sun); }
    c.restore();
  }
  if(p>=.95) cable.push([reverse?214:686,700]);
  const path=pathFrom(cable,false,true);
  c.lineWidth=4; c.strokeStyle=P.ink; c.stroke(path);
  c.lineWidth=1.5; c.strokeStyle=P.paper3; c.stroke(path);
  if(p>=1) return;
  c.save(); c.globalAlpha*=unit((1-p)*5);
  const tx=x(tip),ty=y(tip);
  wash(c,tx,ty,78,86,'#ffc857de');
  for (let i=0;i<39;i++) {
    const a=t*3.3+i*46.8, r=13+((t*50+i*132)%55);
    oval(c,tx+Math.cos(a)*r*.64,ty+Math.sin(a)*r,(r%3)+.8,2,i%3?sun:slate,a);
  }
  c.restore();
}

// 成桥后主梁、26 块板和吊索不再动，只逐帧给被盯上的几块板重新着色。
// 每次落笔都会得到新的坡面点列，复练和回援只保留最近一座桥。
let deckArt: { canvas: HTMLCanvasElement; pts: readonly number[]; reverse: boolean; boards: Pt[][] } | undefined;
function finishedSpan(c: Ctx, pts: readonly number[], reverse: boolean, crossing: number, warning?: BridgeWarning) {
  const x=LEFT-50, y=DECK-175;
  if (!deckArt || deckArt.pts!==pts || deckArt.reverse!==reverse) {
    const canvas=deckArt?.canvas ?? document.createElement('canvas');
    canvas.width=RIGHT-LEFT+100; canvas.height=325;
    const b=canvas.getContext('2d')!, boards: Pt[][]=[];
    b.lineJoin=b.lineCap='round';
    b.translate(-x,-y);
    crossingSpan(b,0,1,pts,reverse,face=>boards.push(face));
    deckArt={canvas,pts,reverse,boards};
  }
  c.drawImage(deckArt.canvas,x,y);
  if (warning) deckArt.boards.forEach(warningTrail(c,crossing,warning));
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
const coats = [P.cinnabar2,P.verdigris2,'#354c70'];
const hems = ['#ff6930','#79c693','#789fce'];
const torsos:HTMLCanvasElement[]=[];
function torso(c:Ctx,i:number) {
  let image=torsos[i];
  if(!image){
    image=torsos[i]=document.createElement('canvas');
    image.width=128; image.height=128;
    const b=image.getContext('2d')!;
    b.scale(2,2); b.translate(32,51); b.lineJoin=b.lineCap='round';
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
  }
  c.drawImage(image,-32,-51,64,64);
}

// 铜雀回援沿用过桥时的同一组桥工和灯。躯干的局部原点在腰，头朝右。
export { torso as drawPorterTorso, lamp as drawBridgeLamp };

// 失足者举灯，右岸抛绳。只给未接通的方向留一列断续的高光，松手后实体绳吃紧。
function lifeline(c: Ctx, lineState: BridgeLifeline, t:number, x:number, y:number) {
  const {toX,toY,ready,pulledAt,until,tension,straining}=lineState;
  if (pulledAt===undefined && t>=until) return;
  const pulled=pulledAt===undefined?0:unit((t-pulledAt)/HAUL_TIME);
  const lit=ready || pulledAt!==undefined;
  const mid=(x+toX)*.5;
  const sag=(y+toY)*.5+(lit?Math.sin(pulled*TAU)*8:(1-tension)*(35+6*Math.sin(17*t)));
  const arc=new Path2D();
  arc.moveTo(x,y);
  arc.quadraticCurveTo(mid,sag,toX,toY);
  c.save();
  c.globalAlpha*=unit((1-pulled)*3);
  const reverse=lineState.contacts===2;
  if(!lit) {c.setLineDash([16,13]);c.lineDashOffset=(reverse?1:-1)*t*227;}
  c.strokeStyle=P.ink; c.lineWidth=13; c.stroke(arc);
  c.strokeStyle=lit?'#69ffd1':'#ffed91'; c.lineWidth=7; c.stroke(arc);
  c.setLineDash([]);
  if(lit) {
    c.strokeStyle='#faffcf'; c.lineWidth=1.7; c.stroke(arc);
  } else if (tension>0) {
    // 从实际触到的那一头收紧。笔锋沿绳子走到哪里，青色实绳就接到哪里。
    const sx=reverse?toX:x, sy=reverse?toY:y, endY=reverse?y:toY;
    const cy=lerp(sy,sag,tension);
    const bx=lerp(sx,reverse?x:toX,tension), by=lerp(cy,lerp(sag,endY,tension),tension);
    c.beginPath(); c.moveTo(sx,sy); c.quadraticCurveTo(lerp(sx,mid,tension),cy,bx,by);
    c.strokeStyle=P.ink; c.lineWidth=13; c.stroke();
    c.strokeStyle='#58ffcc'; c.lineWidth=8; c.stroke();
    c.strokeStyle='#fff8b4'; c.lineWidth=2; c.stroke();
    wash(c,bx,by,44,46,'#fff7baf5');
    oval(c,bx,by,8,7,'#faffc8');
  }
  // 右端的铜套环固定在驿亭木柱上。左端钩住桥工手里仍在发亮的灯。
  for (const [cx,cy,bit] of [[x,y,1],[toX,toY,2]]) {
    c.save();
    if (bit===1) c.globalAlpha*=1-ease(pulled*3);
    const hooked=lit || (lineState.contacts & bit)!==0;
    const r=hooked?24:26+2*Math.sin(t*18);
    wash(c,cx,cy,57,58,hooked?'#5effd6cd':'#ffc52cdd');
    c.beginPath(); c.arc(cx,cy,r,0,TAU);
    c.fillStyle=hooked?'#0f564bd6':'#42190d91'; c.fill();
    c.strokeStyle='#152021'; c.lineWidth=10; c.stroke();
    c.strokeStyle=hooked?'#7affd6':'#ffe183'; c.lineWidth=5; c.stroke();
    lamp(c,cx,cy,39,t,true);
    c.restore();
  }
  if(pulledAt===undefined) {
    c.beginPath(); c.arc(x,y,35,-Math.PI/2,TAU*unit((until-t)/GRIP_TIME)-Math.PI/2);
    c.strokeStyle='#4d1715'; c.lineWidth=6; c.stroke();
    c.strokeStyle=straining?'#ffdf78':'#ff7754'; c.lineWidth=straining?5:3; c.stroke();
  }
  c.restore();
}

// 还在试笔时桥工先支起半把油纸伞。墨墙接得住火球，伞面才完全撑开。
function shelter(c: Ctx, open: number, safe: boolean, t: number) {
  c.save();
  c.translate(17,-41);
  c.rotate(-.25+.1*(1-open)+Math.sin(t*8)*.036);
  const crown= -61+9*(1-open);
  const shaft:Pt[]=[[0,3],[0,crown-6]];
  line(c,shaft,P.ink,5); line(c,shaft,P.gold,2);
  const rim=(i:number):Pt=>[i*13*open,crown+16+Math.abs(i)*2+18*(1-open)];
  const cap:Pt=[0,crown];
  const colors=safe?['#16705d','#2c9e82','#56d6ac']:['#925121','#d88430','#efb44f'];
  for(let i=-4;i<4;i++){
    const a=rim(i), b=rim(i+1);
    const fold:Pt=[(a[0]+b[0])*.5,(a[1]+b[1])*.5-2.5];
    const edge:Pt[]=[a,fold,b];
    shape(c,[cap,...edge],colors[(Math.abs(i+1)+2)%3],1.8);
    line(c,[cap,a],'#ffe19b',1);
    line(c,edge,safe?'#beffdd':sun,2.1);
  }
  line(c,[rim(-4),cap,rim(4)],P.ink,2.8);
  oval(c,0,crown,4,2.6,sun);
  const [x,y]=rim(-4);
  const tail=x-5+Math.sin(t*12)*4;
  line(c,[[x,y],[tail,y+14]],P.ink,3.2);
  line(c,[[x,y],[tail,y+14]],P.cinnabar,1.8);
  oval(c,tail,y+14,2.5,3,sun);
  c.restore();
}

// 错过拉绳时桥工抓住桥沿爬回去，手里的灯却坠入江中。这扇窗会一直暗着。
function lostLamp(c: Ctx, tie: BridgeLifeline, elapsed: number) {
  if (elapsed>1.1) return;
  const fall=unit(elapsed/.63), water=930;
  const x=tie.x+fall*34, y=lerp(tie.y,water,fall*fall)-66*fall*(1-fall);
  c.save();
  if (fall<1) {
    c.translate(x,y); c.rotate(fall*3);
    wash(c,0,0,42,46,'#ff9724c3');
    lamp(c,0,0,39-16*fall,elapsed,true);
  } else {
    const ripple=unit((elapsed-.63)/.47);
    c.globalAlpha*=1-ripple;
    c.beginPath(); c.ellipse(x,y,13+57*ripple,4+10*ripple,0,0,TAU);
    c.strokeStyle='#ffdfae'; c.lineWidth=2.4; c.stroke();
    wash(c,x,y,72,15,'#fca4339e');
  }
  c.restore();
}

// 三种独立动作共用一副骨架。追火时护灯，失足时攀住桥沿，落脚仍采样玩家画出的坡度。
function porter(c: Ctx, i: number, t: number, crossing: number, pts: readonly number[],
  retreat?: PorterRetreat, warning?: BridgeWarning, lowering = 0, tug = 0) {
  const start=porterX(i,0), finish=porterX(i,1);
  const tie=retreat?.line;
  const caught=tie?.pulledAt;
  const pulled=caught===undefined ? 0 : unit((t-caught)/HAUL_TIME);
  const failed=!!retreat && (!tie || (caught===undefined && t>=tie.until));
  const elapsed=failed ? t-(tie?.until ?? retreat!.time) : 0;
  const fallen=tie ? ease((t-retreat!.time)/.13)*(1-ease(elapsed/.21))*(1-ease(pulled*2)) : 0;
  const trapped=!!tie && !failed && caught===undefined;
  const dropped=failed && !!tie;
  if(dropped) lostLamp(c,tie,elapsed);
  const hit=retreat?porterX(i,retreat.crossing):start;
  const go=porterX(i,crossing);
  const backSpeed=retreat?Math.max(198,(hit-start)/Math.max(1,(1-retreat.crossing)*10+.78)):0;
  const distance=failed?Math.max(0,hit-start-backSpeed*Math.max(0,elapsed-.2)):lerp(hit,go,retreat?ease(pulled):1)-start;
  const x=start+distance-34*fallen;
  const deck=deckHeight(pts,x);
  const air=Math.sin(pulled*Math.PI);
  const y=deck+Math.min(87,868-deck)*fallen*(1-.22*(tie?.tension??0))-44*air;
  const walking=unit(Math.min(distance,finish-x)/23)*(1-fallen)*(1-air);
  const stride=distance*TAU/(failed?-88:74)+i*1.2;
  const arrival=crossing-.74-i*.11;
  const protect=failed?1:ease((warning?.elapsed ?? lowering)/.23)*(1-unit(air));
  const lift=retreat||warning?0:ease((arrival+.024)/.043)*(1-protect);
  const release=lift*ease((arrival-.016)/.025);
  const bow=lift*Math.sin(Math.PI*unit((arrival-.036)/.045));
  const salute=i===1?ease((arrival-.044)/.019)*release:0;
  const duck=failed ? Math.max(unit(elapsed*12)*unit(2.6-elapsed*10),unit((44-distance)/44)*unit(elapsed*6)) : 0;
  const safe=!!warning && shielded(warning);
  const shade=warning?.ward ? ease((warning.elapsed-(warning.wardAt??0))/.13) : 0;
  const fear=warning&&!safe?Math.sin(warning.elapsed*12):0;
  const sway=Math.sin(3*t+i*2.2);
  const idle=(retreat?1-ease(elapsed/.22):1)*unit((.02+i*.11-crossing)/.02);
  const hail=idle*ease((t-BREAK_TIME-.08)/.52);
  const wave=idle*ease((t-.17)/.44)*(.5+.5*Math.sin(t*4.7+i*1.7));
  const flinch=idle*Math.sin(Math.PI*unit((t-BREAK_TIME+.08)/.56));
  const facing=(failed&&elapsed>.22 || release>.99&&arrival>.045)?-1:1;
  const scale=[1.32,1.25,1.26][i];
  c.save(); c.translate(x,y);
  oval(c,0,deck-y+1,20*(1-.5*air),4,'#22140680');
  c.scale(facing*scale,scale);
  const bounce=walking*Math.cos(stride*2)*2+sway*.6;
  const hip=-27+bounce+12*duck+5*protect+6*flinch;
  for(const d of [1,-1]){
    const swing=Math.sin(stride)*d;
    const sx=lerp(d*7,swing*14,walking)-d*7*fallen*Math.sin(t*19)-air*(9+6*d);
    const slope=clamp((deckHeight(pts,x+sx*facing*scale)-deck)/scale,-9,8);
    const sy=slope-walking*Math.max(0,d*Math.cos(stride))*10-air*(6+d*4);
    const knee:Pt=[sx*.53+4+duck*7+Math.max(0,-sy*.55),hip*.5+sy*.6-duck*7];
    const foot:Pt=[sx,sy-2];
    line(c,[[0,hip],knee,foot],P.ink,8);
    line(c,[[0,hip],knee],P.ink,11);
    line(c,[[0,hip],[knee[0]-1,knee[1]]],d===1?'#524438':'#39312d',6);
    line(c,[knee,[sx,sy-5]],'#c1aa86',3);
    line(c,[foot,[sx+5,sy-2]],P.ink,5);
  }
  const tilt=(failed ? .3 : .13)*walking+.43*bow+.44*duck+(safe ? .05 : .23)*protect-.18*flinch-.14*fallen-.12*air+.25*tug;
  const carryX=lerp(25+3*Math.sin(stride)*walking-8*hail+16*tug,22,protect);
  const carryY=lerp(-53+walking*10+3*sway+bounce-24*hail-(i===0?16:9)*wave,hip-8,protect);
  const lx=lerp(lerp(carryX,tie?(tie.x-x)/scale:0,fallen),(16+2*sway)*facing/scale,lift);
  const ly=lerp(lerp(carryY,(tie?(tie.y-y)/scale:0),fallen),(640-deck)/scale,lift);
  const glow=warning?50+fear*8:29+lift*15+bow*17+wave*12;
  if(!dropped) wash(c,lx,ly-2,glow,glow,safe?'#3dffc9c9':warning?'#ff230edf':failed?'#ffac2144':'#ffac21bd');
  const arm=(side:number,wrist:Pt)=>{
    const shoulder:Pt=[side*4+Math.sin(tilt)*18,hip-Math.cos(tilt)*18];
    const elbow:Pt=[lerp(shoulder[0],wrist[0],.5)+side*5,lerp(shoulder[1],wrist[1],.5)+6];
    line(c,[shoulder,elbow,wrist],P.ink,10);
    line(c,[shoulder,elbow],coats[i],7);
    line(c,[elbow,wrist],'#d7ae79',5);
    oval(c,wrist[0],wrist[1],3.3,3.6,P.paper2);
  };
  const swing=Math.sin(stride)*walking*facing;
  const reach=trapped?1:fallen;
  const ask=i===2?wave:unit(wave*.45+release);
  const handX=lerp(-12-12*swing+17*bow,-14+Math.sin(t*11)*9,ask);
  const handY=lerp(hip+2+4*swing-12*bow,-69,ask);
  if(!reach && !salute && !warning?.ward && (protect<=0 || failed)) arm(-1,[handX,handY]);
  c.save();
  c.translate(0,hip); c.rotate(tilt);
  const scarf:Pt[]=[[-5,-23],[-18,-21+4*sway],[-28,-16+6*Math.sin(t*6+i)]];
  line(c,scarf,P.ink,5);
  line(c,scarf,i?P.paper3:P.cinnabar,3.7);
  torso(c,i);
  c.restore();
  if(reach) arm(-1,[lerp(handX,-17,reach),lerp(handY,Math.min(-38,(deck-y+4)/scale),reach)]);
  if(salute) arm(-1,[lerp(handX,17,salute),lerp(handY,hip-13,salute)]);

  // 提灯杆挑上檐钩。灯已经挂好时转回望向桥对面，空手招呼仍在半途的人。
  const gripX=lerp(Math.min(lx-8,24),lx+5,lift), gripY=Math.max(-67,ly-2);
  if(!dropped && release<1) {
    const pole:Pt[]=[[gripX,gripY+2],[gripX,ly-16],[lx,ly-16]];
    c.save(); c.globalAlpha*=1-release;
    line(c,pole,P.ink,4); line(c,pole,sun,1.6); c.restore();
  }
  const rally=ease((arrival-.046)/.034)*release;
  const palmX=lerp(14-5*bow+7*rally,18,salute);
  const palmY=lerp(hip+1-12*bow-rally*(25+9*sway),hip-10,salute);
  arm(1,[lerp(gripX,palmX,release),lerp(gripY,palmY,release)]);
  if(!dropped) {
    const opacity=c.globalAlpha;
    if(failed) c.globalAlpha*=1-.7*unit(elapsed*3);
    lamp(c,lx,ly,warning?32+2*fear:24+lift*5+wave*3,t+i,!!warning&&!safe||lift>.8);
    c.globalAlpha=opacity;
  }
  if(warning?.ward) {
    shelter(c,safe ? .56+.44*shade : .22+.34*shade,safe,t);
    arm(-1,[17,-41]);
  } else if(protect>0 && !failed) arm(-1,[lerp(handX,lx-4,protect),lerp(handY,ly+8,protect)]);
  c.restore();
  if(tie && !failed) lifeline(c,tie,t,x+lx*scale,y+ly*scale);
}

export function drawRescueBridge(
  ctx: Ctx, time: number, progress: number, crossing: number, stroke: readonly number[], reverse = false,
  retreat: Retreats = [], warning?: BridgeWarning, lowering?: { worker: number; until: number },
): void {
  const p=unit(progress);
  ctx.save();
  ctx.lineCap='round'; ctx.lineJoin='round';
  ctx.drawImage(bridgeLandscape(),0,450);
  // 雾下的碎光随江水分流，明暗起伏始终低于战场上的发光弹。
  for (let i=0;i<36;i++) {
    const t=(time*.27+i*.382)%1;
    const x=674-Math.sin(i*3.7+t)*43-107*t,y=855+120*t;
    const w=(7+Math.sin(i*7.8)*5)*Math.sin(t*Math.PI);
    oval(ctx,x,y,w*3,w*.13,i%3?'#ffdf9270':'#fff3da88');
  }
  for(let i=0;i<4;i++){
    const dx=450+320*Math.cos(i*5.1+time*.086);
    wash(ctx,dx,942+Math.sin(time*.3+i*13)*66,180+i*21,21+i*4,'#fff3da58');
  }
  flagAtInn(ctx,time);
  for(let i=0;i<3;i++) if(!retreat[i]) lightWindow(ctx,i,crossing-.74-i*.11);
  const snapped=time-BREAK_TIME;
  collapse(ctx,snapped,p);
  const hanging=ease(snapped/.15);
  brokenCable(ctx,snapped,hanging*unit(1-p*4),reverse);
  brokenCable(ctx,snapped,hanging*unit(4-p*4),!reverse);
  let tug=0;
  if(p<.32 && stroke.length>=4) {
    const opacity=1-ease(p/.32);
    ctx.save(); ctx.globalAlpha*=opacity;
    tug=opacity*draftSpan(ctx,stroke);
    ctx.restore();
  }
  if(p===1) finishedSpan(ctx,stroke,reverse,crossing,warning);
  else if(p>0) crossingSpan(ctx,time,p,stroke,reverse);
  if(warning) fuse(ctx,crossing,stroke,warning);
  for(let i=2;i>=0;i--) {
    porter(ctx,i,time,crossing,stroke,retreat[i], warning?.worker===i?warning:undefined,
      lowering?.worker===i?lowering.until-time:0,i===0?tug:0);
  }
  if(p>0 && p<.29) {
    ctx.globalAlpha*=1-ease(p/.29);
    for(const x of [LEFT,RIGHT]) drawBridgeAnchor(ctx,x,DECK,true,time);
  }
  ctx.restore();
}

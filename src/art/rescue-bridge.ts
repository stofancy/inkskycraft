// 晓山断桥。两岸按山水长卷分层，桥板、悬索与过桥人的落脚点都来自同一笔。
import { clamp, lerp, TAU } from '../core/math';
import { drawFestivalLamp } from './festival';
import { PAL as P, brushStroke, dryBrush, inkOutline, pathFrom, rng, type Pt } from './style';

type Ctx = CanvasRenderingContext2D;
const LEFT = 235, RIGHT = 665, DECK = 760;
const unit = (n: number) => clamp(n, 0, 1);
function ease(n: number) {
  const u = unit(n);
  return u*u*(3-2*u);
}
const slate = '#233236', pine = '#283831', sun = '#ffdf92';
export interface BridgeWarning { worker: number; x: number; elapsed: number; windup: number }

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
  for (const x of [771,811,883]) {
    line(c,[[x,594],[x,770]],P.ink,12);
    line(c,[[x-3,604],[x-3,750]],P.cinnabar3,5);
    for (const y of [621,735]) { c.fillStyle=P.gold2;c.fillRect(x-7,y,14,4); }
  }
  c.fillStyle='#311d17'; c.fillRect(781,590,142,38);
  c.fillStyle='#b65c2a'; c.fillRect(817,628,60,103);
  for (let i=0;i<6;i++) {
    c.fillStyle=sun; c.fillRect(821+i*9,635,6,55);
    c.fillStyle=P.bronze; c.fillRect(821+i*9,652,6,3);
  }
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
    const cord:Pt[]=[[x,608],[x,641],[x+3,645],[x+7,641]];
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
  const sway=Math.sin(t*2.3+(right?0:2))*9;
  const end: Pt=[53+sway,126*length];
  const chain: Pt[]=[[0,0],[33,18*length],[48,52*length],end];
  c.globalAlpha*=length;
  const rope=pathFrom(chain,false,true);
  c.strokeStyle=P.ink2; c.lineWidth=5; c.stroke(rope);
  c.strokeStyle=P.paper3; c.lineWidth=1.7; c.setLineDash([1,5]); c.stroke(rope);
  c.setLineDash([]);
  for(let j=-2;j<=2;j++) line(c,[end,[end[0]+j*4,end[1]+14+3*j]],P.bronze2,1.5);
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
  const board=(face:Pt[])=>{
    const x=(face[0][0]+face[1][0])*.5;
    if (x<from-9 || x>a.x+9) return;
    c.save();
    c.globalAlpha*=.45+.55*unit((front+10-x)/18);
    shape(c,face,'#e5290ddb');
    line(c,[face[0],face[1]],'#ff6b31',5);
    line(c,[face[0],face[3]],'#72261b',1.8);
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
  line(c,trail,'#30424240',43);
  line(c,trail,slate,26);
  line(c,trail,P.gold,4);
  const cable: Pt[]=[[reverse?686:214,700]];
  for(let i=0;i<tip;i++){
    const a=unit((flight-i)/3);
    const rise=(1-a)**2;
    const x0=x(i),x1=x(i+1),y0=y(i)+rise*58,y1=y(i+1)+rise*74;
    c.save(); c.globalAlpha*=a;
    const split=unit((flight-i-1)*.33);
    const offset=(u(i)-.5)*-18;
    const face:Pt[]=[[x0,y0+10],[x1,y1+10],[x1+offset,y1-11],[x0+offset,y0-11]];
    shape(c,[[x0,y0+9],[x1,y1+9],[x1,y1+20],[x0,y0+20]],P.ink,1.5);
    shape(c,face,i%3?P.bronze:'#946a3a',1.5);
    line(c,[face[0],face[1]],P.gold,2.2);
    line(c,[face[0],face[3]],P.paper3,1.2);
    line(c,[[x0,y0+17],[x1,y1+17]],P.cinnabar2,2.3);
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

export interface PorterRetreat { time: number; crossing: number }
export type Retreats = readonly (PorterRetreat | undefined)[];

export function porterX(i: number, crossing: number): number {
  return lerp(176-i*58,858-i*56,unit((crossing-i*.11)/.74));
}

// 灯随手提起，遇险时收在胸前，到岸后抬到檐下。撤离者一路带灯退回。
function porter(c: Ctx, i: number, t: number, crossing: number, pts: readonly number[],
  retreat?: PorterRetreat, warning?: BridgeWarning, lowering = 0) {
  const start=porterX(i,0), finish=porterX(i,1);
  const distance=porterX(i,retreat?.crossing ?? crossing)-start;
  const elapsed=retreat ? Math.max(0,t-retreat.time) : 0;
  const remaining=Math.max(0,distance-460*Math.max(0,elapsed-.16));
  const x=start+remaining, y=deckHeight(pts,x);
  const walking=unit(Math.min(remaining,finish-x)/22);
  const stride=remaining*TAU/68;
  const arrival=crossing-.74-i*.11;
  const protect=retreat?1:ease((warning?.elapsed ?? lowering)/.24);
  const lift=warning?0:ease((arrival+.028)/.046)*(1-protect);
  const release=lift*ease((arrival-.016)/.023);
  const bow=lift*Math.sin(Math.PI*unit((arrival-.012)/.028));
  const duck=retreat ? Math.max(unit(elapsed*12)*unit(2.6-elapsed*10),unit((44-remaining)/44)*unit(elapsed*6)) : 0;
  const cloth=duck>.85 ? '#67594a' : [P.cinnabar2,P.verdigris2,'#485165'][i];
  const turn=retreat?1-2*ease((elapsed-.04)/.22):1;
  const facing=turn<0?-1:1;
  c.save(); c.translate(x,y);
  oval(c,0,1,19,4,'#22140685');
  c.scale(facing*1.1,1.1);
  const bounce=walking*Math.cos(stride*2)*1.8+Math.sin(t*3+i)*.75;
  const hip=-26+bounce+12*duck+4*protect;
  // 大腿与小腿分两段，着地脚沿桥面采样，摆动腿屈膝。
  for(const d of [1,-1]){
    const sx=d*Math.sin(stride)*walking*13+d*7*(1-walking);
    const sy=clamp((deckHeight(pts,x+sx*facing*1.1)-y)/1.1,-9,8)-walking*Math.max(0,d*Math.cos(stride))*10;
    const knee:Pt=[sx*.55+4+duck*7+Math.max(0,-sy*.55),hip*.5+sy*.6-duck*7];
    const foot:Pt=[sx,sy-2];
    line(c,[[0,hip],knee],P.ink,10);
    line(c,[knee,foot],P.ink2,6);
    line(c,[knee,[sx,sy-5]],'#b4a081',3);
    line(c,[foot,[sx+5,sy-2]],P.ink,4);
  }
  const tilt=(retreat ? .32 : .12)*walking+.33*bow+.52*duck+.19*protect;
  const sway=Math.sin(3*t+i*2.2);
  const carryX=lerp(26+2*Math.sin(stride)*walking,20,protect);
  const carryY=lerp(-64+walking*18+3*sway+bounce,hip-12,protect);
  const lx=lerp(carryX*Math.abs(turn),(16+2*sway)/1.1,lift);
  const ly=lerp(carryY,(661-y)/1.1,lift);
  const pulse=warning?Math.sin(warning.elapsed*12):0;
  const glow=warning?46+pulse*10:34+lift*18+bow*21;
  wash(c,lx,ly-2,glow,glow,warning?'#ff230edf':retreat?'#ffac2166':'#ffac21c3');
  const arm=(side:number,wrist:Pt)=>{
    const shoulder:Pt=[side*4+Math.sin(tilt)*18,hip-Math.cos(tilt)*18];
    const elbow:Pt=[lerp(shoulder[0],wrist[0],.5)+side*5,lerp(shoulder[1],wrist[1],.5)+7];
    line(c,[shoulder,elbow,wrist],P.ink,9);
    line(c,[shoulder,elbow],cloth,7);
    line(c,[elbow,wrist],'#d7ae79',4);
    oval(c,wrist[0],wrist[1],3,3.4,P.paper2);
  };
  c.save();
  c.translate(0,hip); c.rotate(tilt);
  shape(c,[[-8,-21],[6,-22],[9,-9],[8,5],[-14,6],[-10,-8]],cloth,2.5);
  line(c,[[-5,-20],[2,-13],[7,-20]],P.paper2,2.1);
  line(c,[[-10,-5],[7,-7]],P.ink,4);
  line(c,[[-10,-6],[7,-8]],P.gold,1.5);
  oval(c,0,-28,8,9,P.ink);
  oval(c,4,-27,5,6,'#d1915b');
  // 风把头巾吹向断桥一侧。
  line(c,[[-4,-21],[-16,-23],[-25,-19+3*Math.sin(t*6+i)]],i?P.paper3:P.cinnabar,3);
  c.rotate(-.13+.06*sway-.16*protect);
  shape(c,[[-19,-30],[0,-43],[18,-30],[9,-28],[-11,-28]],'#aa6927',2);
  shape(c,[[-18,-30],[0,-42],[5,-31]],P.gold);
  line(c,[[-18,-30],[16,-30]],sun,1.6);
  c.restore();

  // 提灯杆挑上檐钩，交灯时伸长的是杆，手臂只抬到斗笠旁。
  const gripX=lerp(lx-8,lx+5,lift), gripY=Math.max(-66,ly-2);
  const wrist:Pt=[lerp(gripX,13-5*bow,release),lerp(gripY,hip+1-12*bow,release)];
  if(release<1) {
    const pole:Pt[]=[[gripX,gripY+2],[gripX,ly-16],[lx,ly-16]];
    c.save(); c.globalAlpha*=1-release;
    line(c,pole,P.ink,4); line(c,pole,sun,1.6); c.restore();
  }
  arm(1,wrist);
  const opacity=c.globalAlpha;
  if(retreat) c.globalAlpha*=1-.4*unit(elapsed*3);
  if(warning) wash(c,lx,ly-2,24,24,'#ff280da3');
  lamp(c,lx,ly,warning?33+2*pulse:28+lift*4,t+i,!!warning);
  c.globalAlpha=opacity;
  // 空着的一手随步伐摆动，遇险时从下托住灯座，抵岸时拱手。
  const swing=Math.sin(stride)*walking*facing;
  arm(-1,[lerp(-10-12*swing+15*bow,lx-4,protect),lerp(hip+2+4*swing-12*bow,ly+8,protect)]);
  c.restore();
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
  brokenCable(ctx,time,unit(1-p*4),reverse);
  brokenCable(ctx,time,unit(4-p*4),!reverse);
  if(p>0) crossingSpan(ctx,time,p,stroke,reverse,warning && warningTrail(ctx,crossing,warning));
  for(let i=2;i>=0;i--) {
    porter(ctx,i,time,crossing,stroke,retreat[i], warning?.worker===i?warning:undefined,
      lowering?.worker===i?lowering.until-time:0);
  }
  if(p>0 && p<.29) {
    ctx.globalAlpha*=1-ease(p/.29);
    for(const x of [LEFT,RIGHT]) drawBridgeAnchor(ctx,x,DECK,true,time);
  }
  ctx.restore();
}

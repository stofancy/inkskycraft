// 通往宝塔的两道灯影。灯下水道、锁定环和实际横移判定共用边界。
import { artURL } from './images';
import { clamp, lerp, TAU } from '../core/math';
import type { World } from '../game/world';
import type { Enemy } from '../game/enemy';
import { aboard, HALF, HOLD, REACH, WARD, SEAL_FLIGHT, type Crossing, type Passage } from '../stages/stage2_fork';

type Ctx = CanvasRenderingContext2D;
type Marker = (x: number, y: number, value: string, color: string) => void;
const jade = '#7bffdb', gold = '#ffce60', dark = '#0b1926', ivory = '#fff7d8';
let atlas: HTMLImageElement | undefined;

function line(c: Ctx, color: string, width = 3) {
  c.strokeStyle = dark; c.lineWidth = width + 4; c.stroke();
  c.strokeStyle = color; c.lineWidth = width; c.stroke();
}

// 这枚方印随领队出场，落到船头，再原样敲进塔心。与三枚圆形奖章分开。
function seal(c: Ctx, x: number, y: number, scale = 1, rotation = 0) {
  c.save();
  c.translate(x, y); c.rotate(rotation); c.scale(scale, scale);
  c.beginPath();
  c.roundRect(-29,-28,58,58,7);
  c.fillStyle = '#963322'; c.fill(); line(c, gold, 4);
  c.beginPath(); c.roundRect(-21,-20,42,42,3);
  c.strokeStyle = '#ff9a4c'; c.lineWidth = 2; c.stroke();
  // 篆形双钥匙，刻痕在小屏至少有两像素宽。
  c.beginPath(); c.moveTo(-4,-14); c.lineTo(-14,-9); c.lineTo(-14,12); c.lineTo(-6,9);
  c.moveTo(-14,0); c.lineTo(-6,-2);
  c.moveTo(2,15); c.lineTo(2,-12); c.lineTo(14,-12); c.lineTo(14,7); c.lineTo(9,7);
  c.strokeStyle = ivory; c.lineWidth = 5; c.stroke();
  c.restore();
}

// 戴发髻的青衣乘客在渡口举灯。手的位置跟救舟精灵里挥动的手臂用同一帧。
export function drawBearer(c: Ctx, boat: Enemy, w: World) {
  if (!boat.data.lampBearer || boat.dead) return;
  const phase = boat.frame*TAU/8, lift = Math.sin(phase);
  c.save(); c.translate(boat.x,boat.y);
  c.globalAlpha *= boat.alpha;
  c.scale(boat.scaleX*(boat.mirror?-1:1),boat.scaleY);
  c.translate(64+lift*5,-31+Math.cos(phase)*3);
  c.beginPath(); c.moveTo(0,3); c.lineTo(-6,-55); c.lineTo(-31,-53);
  line(c,gold,3);
  c.translate(-24,-36); c.rotate(.13*lift);
  c.beginPath(); c.moveTo(0,10); c.quadraticCurveTo(-7,25,-23,20+3*Math.sin(w.t*6));
  c.strokeStyle = '#ef4b22'; c.lineWidth = 5; c.stroke();
  c.beginPath(); c.ellipse(0,0,15,17,0,0,TAU);
  c.fillStyle = '#ff541c'; c.fill(); line(c,gold,2);
  c.fillStyle = ivory;
  c.beginPath(); c.ellipse(0,0,7,13,0,0,TAU); c.fill();
  c.restore();
}

function lantern(c: Ctx, shield: boolean, t: number, size: number) {
  if (!atlas) {
    atlas = new Image();
    atlas.src = artURL('art/ui/river-lanterns.webp');
  }
  c.save();
  c.rotate(Math.sin(t*4) * .062);
  if (atlas.naturalWidth) {
    const width = atlas.naturalWidth/2;
    c.drawImage(atlas,shield ? 0 : width,0,width,atlas.naturalHeight,-size*.5,-size*.42,size,size);
  } else {
    if (shield) {
      c.scale(size/133,size/133);
      c.beginPath(); c.moveTo(0,-40); c.lineTo(40,-24); c.quadraticCurveTo(40,24,0,46);
      c.quadraticCurveTo(-40,24,-40,-24); c.closePath(); c.fillStyle='#12585d'; c.fill();
      line(c,jade,5);
      c.beginPath(); c.moveTo(-20,0); c.lineTo(-4,16); c.lineTo(21,-13); line(c,ivory,5);
    } else seal(c,0,0,size/102,.12);
  }
  c.restore();
}

// 两支敌箭在金灯前交叉。青灯前只来一箭，触盾后沿原路飞回。
function preview(c: Ctx, shield: boolean, t: number) {
  const u = t%1.45/1.45;
  if (shield) {
    c.beginPath(); c.moveTo(-74,32); c.quadraticCurveTo(0,-6,74,32); line(c,jade,6);
  }
  for (const side of shield ? [1] : [-1,1]) {
    const x = (shield ? 50 : 68)*side, y = shield ? 13 : 34;
    const to = shield ? 0 : -x;
    c.beginPath(); c.moveTo(x,-38); c.lineTo(to,y);
    line(c,'#ffc081',2);
    const v = shield ? 1-Math.abs(2*u-1) : u;
    c.save(); c.translate(lerp(x,to,v),lerp(-38,y,v));
    c.rotate(Math.atan2(y+38,to-x)+(shield && u>.5 ? Math.PI : 0));
    c.beginPath(); c.moveTo(-17,-10); c.lineTo(0,0); c.lineTo(-17,10);
    line(c,shield && u>.5 ? jade : ivory,5); c.restore();
  }
}

function trail(c: Ctx, t: number, color: string, lit: boolean) {
  const g = c.createLinearGradient(0,-40,0,537);
  g.addColorStop(0,color+'00'); g.addColorStop(.29,color+(lit?'5a':'2c')); g.addColorStop(1,color+'06');
  c.fillStyle = g; c.fillRect(-HALF,-40,2*HALF,577);
  for (const s of [-HALF,HALF]) {
    c.save();
    c.setLineDash([80,20,22,20]);
    c.lineDashOffset = -t*175;
    c.strokeStyle = color; c.globalAlpha *= lit ? .96 : .45; c.lineWidth = lit ? 5 : 3;
    c.beginPath(); c.moveTo(s,45); c.lineTo(s,535); c.stroke();
    c.restore();
  }
  for (let i=0; i<4; i++) {
    const p = (i*.25 + t*.43)%1, y = 190+p*330;
    c.save();
    c.globalAlpha *= Math.sin(p*Math.PI)*(lit ? .88 : .48);
    c.beginPath(); c.moveTo(-41,y+20); c.lineTo(0,y); c.lineTo(41,y+20);
    c.lineWidth = 5; c.strokeStyle = color; c.stroke();
    c.restore();
  }
}

export function drawPassage(c: Ctx, route: Passage, w: World, label: Marker) {
  const t = w.t - route.start, left = clamp(1-t/route.time,0,1);
  const p = w.player, done = route.picked > 0;
  c.save();
  c.globalAlpha *= Math.min(1,t*5);
  // 玩家压到岸灯时，机心留出一块空白，来弹仍看得见。
  c.beginPath(); c.rect(0,0,900,1200);
  c.moveTo(p.x+62,p.y); c.arc(p.x,p.y,62,0,TAU); c.clip('evenodd');
  for (const side of [-1,1]) {
    const active = route.hover===side, shield = route.side===side;
    if (done && !active) continue;
    const color = shield ? jade : gold;
    const x = 450 + side*REACH;
    c.save(); c.translate(x,667);
    trail(c,t,color,active);
    if (!done) {
      c.save(); c.translate(0,-167);
      preview(c,shield,t);
      c.restore();
    }
    c.translate(0,Math.sin(t*4+side)*6);
    const glow = c.createRadialGradient(0,0,12,0,0,128);
    glow.addColorStop(0,color+'cc'); glow.addColorStop(1,color+'00');
    c.fillStyle = glow; c.fillRect(-128,-128,256,256);
    c.beginPath(); c.arc(0,0,100,0,TAU);
    c.lineWidth = 6; c.strokeStyle = '#081727ad'; c.stroke();
    c.beginPath(); c.arc(0,0,100,-Math.PI/2,TAU*(active ? Math.min(1,route.held/HOLD) : left)-Math.PI/2);
    c.lineWidth = active ? 10 : 4; c.strokeStyle = active ? '#fffcda' : color; c.stroke();
    lantern(c,shield,t+side,active ? 173 : 151);
    c.restore();
    label(x,807,shield ? '船后反击' : '夹击 · 夺印破塔',color);
  }
  if (done) label(450,507,route.path==='shelter' ? '跟住青灯' : '夺印破塔心',route.path==='shelter'?jade:gold);
  else label(450,504,'横移选水道','#fff3ce');
  c.restore();
}

export function drawBounty(c: Ctx, n: Enemy, w: World) {
  c.save(); c.translate(n.x,n.y);
  c.beginPath(); c.arc(0,0,74,0,TAU);
  c.setLineDash([27,12]); c.lineDashOffset = -w.t*55;
  c.strokeStyle = gold; c.lineWidth = 3; c.stroke();
  seal(c,0,-85,.97,.1*Math.cos(w.t*3));
  c.restore();
}

type Point = { x:number; y:number };

// 接印、抛印、纸鸢回击都沿战场中的起点与目标飞行，短尾迹让玩家看清飞行方向。
function flight(c: Ctx, from: Point, to: Point, u: number, color: string, tower = false) {
  // 抛印时从船舷向外抡半圈。若照搬纸鸢的高弧线，中途就会遮住正在换岸的塔心。
  const bow = tower ? Math.sign(from.x-450)*66 : Math.sign(to.x-from.x)*34;
  const at = (t:number) => ({
    x: lerp(from.x,to.x,t) + bow*Math.sin(Math.PI*t),
    y: lerp(from.y,to.y,t) - (tower?22:94)*Math.sin(Math.PI*t),
  });
  c.beginPath();
  for (let i=0;i<=8;i++) {
    const p = at(Math.max(0,u-.036*(8-i)));
    c.lineTo(p.x,p.y);
  }
  line(c,color,7);
  c.lineWidth=2; c.strokeStyle=ivory; c.stroke();
  const p = at(u), q = at(u-.03);
  return {...p, angle:Math.atan2(p.y-q.y,p.x-q.x)};
}

function warning(c: Ctx, run: Crossing, w: World) {
  if (!run.volley || run.leader.dead) return;
  const { at, warn, angles } = run.volley, { x,y } = run.leader;
  const t = clamp((w.t-at)/warn,0,1);
  const span = run.shield ? Math.hypot(run.boat.x-x,WARD.y-y) : 192;
  c.save();
  c.translate(x,y);
  c.beginPath(); c.arc(0,0,80-23*t,0,TAU);
  line(c,run.shield?'#efa1ff':gold,3);
  c.setLineDash([10,12]); c.lineDashOffset=-t*44;
  c.beginPath();
  for (const a of angles) {
    c.moveTo(70*Math.cos(a),70*Math.sin(a));
    c.lineTo(span*Math.cos(a),span*Math.sin(a));
  }
  line(c,run.shield?'#efa1ff':gold,2);
  c.restore();
}

type Kite = (c: Ctx, x:number, y:number, angle:number, t:number) => void;
function ward(c: Ctx, run: Crossing, w: World, label: Marker, kite: Kite) {
  const { boat, leader, returned, blocked } = run;
  const x = boat.x, y = WARD.y, ready = aboard(run,w.player);
  const age = blocked ? w.t-blocked : Infinity;
  if (leader.dead && age>.65) return;
  c.save();
  c.translate(x, WARD.stern-45);
  trail(c,w.t,jade,ready);
  c.restore();
  // 盾面向来弹拱起，伞骨汇聚在艄公的篷顶。只有船尾这条青道能把弹打回去。
  const flash = Math.max(0,1-age/.32);
  c.save(); c.translate(x,y);
  c.beginPath(); c.moveTo(-HALF,34);
  c.quadraticCurveTo(0,-34,HALF,34); c.lineTo(0,43); c.closePath();
  c.fillStyle = ready ? '#50ecbe99' : '#2292a56b'; c.fill();
  for (let i=-2;i<=2;i++) {
    c.beginPath(); c.moveTo(0,43); c.lineTo(i*HALF/2,34*(i/2)**2);
    c.lineWidth=2; c.strokeStyle=jade; c.stroke();
  }
  c.beginPath(); c.moveTo(-HALF,34); c.quadraticCurveTo(0,-34,HALF,34);
  line(c,ready?ivory:jade,4+flash*5);
  if (flash) {
    c.globalAlpha=flash;
    c.beginPath(); c.arc(0,0,18+(1-flash)*96,0,TAU); line(c,jade,4);
  }
  c.restore();
  if (returned && age<WARD.returnTime) {
    const u = age/WARD.returnTime, p = flight(c,{x,y},leader,u,jade);
    kite(c,p.x,p.y,p.angle,u);
  }
  const caption = returned ? '灯舟反击' : blocked ? '挡下了' : ready ? '准备反击' : '飞到船后反击';
  label(x<450?480:420,720,caption,ready||returned?jade:ivory);
}

function socket(boat: Enemy, i: number): Point {
  // 迎潮时船尾是需要飞进去的判定圈，印匣移到靠河心的一舷。
  if (boat.data.towerSeals) return {x:boat.x+(boat.x<450?136:-136), y:boat.y+(i?25:-25)};
  return { x:boat.x+(i?26:-26), y:boat.y+63 };
}

export function cargo(c: Ctx, boat: Enemy, held: number) {
  for (let i=0;i<2;i++) {
    const { x, y } = socket(boat,i);
    if (i<held) seal(c,x,y,.75);
    else {
      c.beginPath(); c.roundRect(x-20,y-20,40,40,6);
      c.fillStyle = '#1d171bb5'; c.fill(); line(c,'#dba968',2);
    }
  }
}

export function drawCrossing(c: Ctx, run: Crossing, w: World, label: Marker, kite: Kite) {
  const { boat, leader, seals, taken } = run;
  c.save();
  c.globalAlpha *= boat.alpha;
  drawBearer(c,boat,w);
  warning(c,run,w);
  if (run.shield) ward(c,run,w,label,kite);
  else {
    const u = taken ? clamp((w.t-taken.at)/SEAL_FLIGHT,0,1) : 0;
    if (!leader.dead) drawBounty(c,leader,w);
    cargo(c,boat,seals+Number(u===1));
    if (taken && u<1) {
      const p=flight(c,taken,socket(boat,seals),u,gold);
      seal(c,p.x,p.y,1.18-.43*u,.37*Math.sin(u*TAU));
    }
    if (!leader.dead) label(450,670,'击破领队夺印',gold);
    else if (taken && w.t-taken.at<1.25) label(450,670,'夺印 '+(seals+1)+'/2 · 破塔心',gold);
    else if (!taken) label(450,670,'领队带印逃走了',ivory);
  }
  c.restore();
}

export function drawTowerSeals(c: Ctx, heart: Enemy, w: World) {
  const { boat, at, left } = heart.data.launch;
  const u = clamp((w.t-at)/SEAL_FLIGHT,0,1);
  drawBearer(c,boat,w);
  cargo(c,boat,left-1);
  const p = flight(c,socket(boat,left-1),heart,u,gold,true);
  c.save();
  c.globalAlpha *= Math.min(1,(1-u)*6);
  seal(c,p.x,p.y,.75-.42*u+Math.sin(u*Math.PI)*.85,-.3*Math.sin(u*TAU));
  c.restore();
}

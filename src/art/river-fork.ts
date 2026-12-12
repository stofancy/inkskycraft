// 通往宝塔的两道灯影。灯下水道、锁定环和实际横移判定共用边界。
import { artURL } from './images';
import { clamp, TAU } from '../core/math';
import type { World } from '../game/world';
import type { Enemy } from '../game/enemy';
import { HALF, HOLD, REACH, type Passage } from '../stages/stage2_fork';

type Ctx = CanvasRenderingContext2D;
type Marker = (x: number, y: number, value: string, color: string) => void;
const jade = '#7bffdb', gold = '#ffce60';
let atlas: HTMLImageElement | undefined;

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
    c.beginPath();
    c.ellipse(0,0,size*.32,size*.36,0,0,TAU);
    c.fillStyle = shield ? jade : gold;
    c.fill();
  }
  c.restore();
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
    label(x,807,shield ? '单岸避弹' : '双岸夺金',color);
  }
  if (done) label(450,507,route.path==='shelter' ? '青灯开路' : '破领队，夺金印',route.path==='shelter'?jade:gold);
  else label(450,519,'横移到灯下选路','#fff3ce');
  c.restore();
}

export function drawBounty(c: Ctx, n: Enemy, w: World) {
  c.save(); c.translate(n.x,n.y);
  c.beginPath(); c.arc(0,0,74,0,TAU);
  c.setLineDash([27,12]); c.lineDashOffset = -w.t*55;
  c.strokeStyle = gold; c.lineWidth = 3; c.stroke();
  c.translate(0,-82);
  lantern(c,false,w.t,62);
  c.restore();
}

// 纸龙的纸须、朱印和警戒线。复用场上部件的位置与真实锁链，提示从不参与判定。
import type { Enemy } from '../game/enemy';
import type { World } from '../game/world';
import { clamp, lerp, TAU } from '../core/math';
import { EYES, type PaperBattle } from '../stages/paper-battle';
import { crossesChain } from '../stages/paper-harbor';
import { drawCloudShip } from './paper-escort';
import { drawPaperWake } from './paper-wake';
import type { CloudEscort } from '../stages/stage1_boss';

type Ctx = CanvasRenderingContext2D;
const amber = '#ffda7c', danger = '#ff8059', ivory = '#fff5d2', mint = '#85ffe4', ink = '#291b1e';

function outline(c:Ctx,color:string,width=4) {
  c.strokeStyle=ink; c.lineWidth=width+4; c.stroke();
  c.strokeStyle=color; c.lineWidth=width; c.stroke();
}

function ring(c:Ctx,x:number,y:number,r:number,color:string,t=1) {
  c.beginPath(); c.arc(x,y,r,-TAU/4,TAU*(t-.25));
  outline(c,color);
}

function message(c:Ctx,text:string,x:number,y:number,color=ivory) {
  c.font='bold 26px InkskyFangsong,serif';
  c.lineWidth=7; c.strokeStyle=ink; c.strokeText(text,x,y);
  c.fillStyle=color; c.fillText(text,x,y);
}

function arrow(c:Ctx,x:number,y:number,dir:number,color:string) {
  c.beginPath(); c.moveTo(x-13*dir,y-11); c.lineTo(x,y); c.lineTo(x-13*dir,y+11);
  outline(c,color,4);
}

function meter(c:Ctx,x:number,y:number,width:number,t:number,color:string) {
  c.fillStyle=ink; c.fillRect(x-width/2-2,y-2,width+4,10);
  c.fillStyle=color; c.fillRect(x-width/2,y,width*clamp(t,0,1),6);
}

function drawCord(c:Ctx,b:PaperBattle) {
  if(!b.cord) return;
  const {line,cut}=b.cord, w=b.w;
  const age=Math.max(0,w.t-cut), torn=cut!==Infinity;
  const k=clamp(age/.46,0,1);
  const ready=b.taut && w.brush.active && crossesChain(w.brush.pts,line);
  const pulse=w.brush.reducedMotion?.5:Math.sin(w.t*9)*.5+.5;
  c.save(); c.globalAlpha=1-k; c.lineCap='round';
  for(const d of [-1,1]) {
    c.beginPath();
    for(let i=0;i<=6;i++) {
      const j=12+2*i*d, curl=(1-i/6)**1.4;
      const x=line[j]+d*curl*k*(94+42*Math.cos(15*k+i*.75));
      const y=line[j+1]+d*curl*k*213;
      c.lineTo(x,y);
    }
    c.strokeStyle='#2d1115'; c.lineWidth=10; c.stroke();
    c.strokeStyle=ready?mint:b.taut?'#ff4a2c':'#8c3a30'; c.lineWidth=b.taut?9:5; c.stroke();
    c.strokeStyle=ready?ivory:'#ffc16e'; c.lineWidth=2.2;
    c.setLineDash([10,5]); c.lineDashOffset=-w.t*d*34; c.stroke(); c.setLineDash([]);
  }
  c.restore();
}

function chain(c:Ctx,b:PaperBattle) {
  const {w,harbor:{ship,chain:link}}=b;
  if (!link) return;
  const {line,claw,cut,tension}=link;
  if (cut!==Infinity) {
    const t=(w.t-cut)/.6;
    if (t>=1) return;
    c.save(); c.globalAlpha=1-t;
    for (let i=2;i<line.length;i+=2) {
      const x=line[i]+(i%4?1:-1)*t*72, y=line[i+1]+141*t*t-36*t;
      c.beginPath(); c.ellipse(x,y,11,4,t*i,0,TAU); outline(c,amber,3);
    }
    c.restore();
    return;
  }
  const cuttable = w.brush.active && crossesChain(w.brush.pts,line);
  const color = cuttable?mint:tension>.62?danger:amber;
  c.save();
  c.beginPath();
  for (let i=0;i<line.length;i+=2) c.lineTo(line[i],line[i+1]);
  c.strokeStyle='#191312'; c.lineWidth=13; c.stroke();
  c.strokeStyle='#9e573e'; c.lineWidth=link.frayed?3:7; c.stroke();
  c.strokeStyle=color; c.lineWidth=7; c.setLineDash([10,10]); c.lineDashOffset=w.t*42; c.stroke();
  c.restore();
  meter(c,claw.x,claw.y-72,98,claw.hpFrac,danger);
  if (!link.hooked) return;
  ring(c,ship.x,ship.y,72,danger,link.tow);
}

/** 脚下的石峰还能撑多久。挨过打才显出来，裂纹自己会说话。 */
function perch(c:Ctx,b:PaperBattle) {
  const p=b.perch, w=b.w;
  if(!p || p.state!=='hold' || p.peak.hp>=p.peak.maxHp) return;
  const {peak:k}=p, t=clamp((w.t-p.at)/.5,0,1);
  c.save();
  c.globalAlpha=t;
  meter(c,k.x,k.y+118*k.size,122,k.hp/k.maxHp,amber);
  c.restore();
}

/** 落笔以后才画：这一笔会把石柱甩到哪，或者能不能把飞来的劈回去。 */
function toss(c:Ctx,b:PaperBattle) {
  const {brush}=b.w;
  if(!brush.active) return;
  const back=b.parried(brush.pts), hit=back ? undefined : b.pick(brush.pts);
  if(back) ring(c,back.x,back.y,96,mint);
  if(!hit) return;
  const {peak:p,target:t,angle:a}=hit, x=t?.x??p.x+Math.cos(a)*420, y=t?.y??p.y+Math.sin(a)*420;
  c.save();
  c.beginPath(); c.moveTo(p.x,p.y); c.lineTo(x,y);
  c.setLineDash([18,14]); c.lineDashOffset=-b.w.t*160; outline(c,t?mint:ivory,5); c.setLineDash([]);
  if(t) ring(c,x,y,74,mint);
  c.restore();
}

/** 肚里的火还差多少打爆。圈套在火团上，跟着它走。 */
function belly(c:Ctx,b:PaperBattle) {
  const q=b.pearl;
  if(q.state!=='belly' || q.age<.4) return;
  const {x,y}=q.spot(), beat=b.w.brush.reducedMotion?0:3*Math.sin(b.w.t*(6+10*q.progress));
  c.beginPath(); c.arc(x,y,70+beat,0,TAU);
  c.strokeStyle='#291b1e88'; c.lineWidth=9; c.stroke();
  ring(c,x,y,70+beat,q.progress>.65?danger:amber,q.hp/q.maxHp);
}

/** 龙吸气时口里越来越亮，山把光挡住，背后拖出影子。火来的时候烧不到的正是这一块。 */
function shade(c:Ctx,b:PaperBattle) {
  const f=b.inferno;
  if(!f || f.blast) return;
  const m=b.head.anchor('mouth');
  c.save();
  c.fillStyle='#ff7a24'; c.globalAlpha=.17*f.load; c.fillRect(-60,-60,1020,1320);
  c.globalAlpha=.44*f.load; c.fillStyle='#0c2430';
  for(const k of b.harbor.peaks.list) {
    if(k.brokenAt!==Infinity || k.y<m.y+60) continue;
    const dx=k.x-m.x, dy=k.y-m.y, d=Math.hypot(dx,dy), nx=-dy/d, ny=dx/d;
    const half=Math.hypot(nx*k.rx,ny*k.ry)*.93, far=1500/d;
    c.beginPath();
    c.moveTo(k.x+nx*half,k.y+ny*half); c.lineTo(m.x+(dx+nx*half)*far,m.y+(dy+ny*half)*far);
    c.lineTo(m.x+(dx-nx*half)*far,m.y+(dy-ny*half)*far); c.lineTo(k.x-nx*half,k.y-ny*half);
    c.closePath(); c.fill();
  }
  c.restore();
}

/** 掌门的红绳一头拴着珠子，一头拴着龙。云梭的麻绳从另一边帮着拉。 */
function strings(c:Ctx,b:PaperBattle) {
  const q=b.pearl, h=b.head, ship=b.harbor.ship;
  if(q.state!=='loose' && q.state!=='mine' && q.state!=='back') return;
  const tight=q.state==='back', sag=tight?12:70;
  c.save(); c.lineCap='round';
  for(const [width,color] of [[7,'#3a1012aa'],[3.4,'#f2331f']] as const) {
    c.beginPath(); c.moveTo(h.x,h.y);
    c.quadraticCurveTo((h.x+q.x)/2+sag*Math.sin(b.w.t*2.3),(h.y+q.y)/2+sag*.5,q.x,q.y);
    c.lineWidth=width; c.strokeStyle=color; c.stroke();
  }
  if(q.roped && q.state==='loose') {
    c.beginPath(); c.moveTo(ship.x,ship.y-18); c.lineTo(q.x,q.y);
    c.setLineDash([13,7]); c.lineDashOffset=b.w.t*46; outline(c,mint,3); c.setLineDash([]);
  }
  c.restore();
}

/** 画里那双空着的眼。 */
function sockets(c:Ctx,b:PaperBattle) {
  if(b.askAt<0) return;
  const {w}=b, t=w.t-b.askAt, k=clamp(t*2,0,1);
  c.save(); c.globalAlpha=k; c.textAlign='center';
  for(const [i,{x,y}] of EYES.entries()) {
    const beat=w.brush.reducedMotion?.5:.5+.5*Math.sin(w.t*4+i*.6);
    c.setLineDash([12,9]); c.lineDashOffset=(i?-1:1)*w.t*26;
    c.beginPath(); c.ellipse(x,y,64+6*beat,50+5*beat,0,0,TAU); outline(c,amber,4); c.setLineDash([]);
  }
  const {device}=w.input;
  message(c,'点上眼睛',450,440,ivory);
  c.font='bold 23px InkskyFangsong,serif'; c.lineWidth=6; c.strokeStyle=ink;
  const how=device==='touch'?'用手指点它的眼睛':device==='gamepad'?'按 RT':'鼠标点它的眼睛，或按 C';
  c.strokeText(how,450,474); c.fillStyle=mint; c.fillText(how,450,474);
  c.restore();
}

function paperDragon(c:Ctx,w:World,b:PaperBattle) {
  sockets(c,b);
  shade(c,b);
  drawPaperWake(c,b);
  const {ship,durability}=b.harbor;
  const swift = w.chapterPath.cloudShip?.release==='swift';
  drawCloudShip(c,w,ship,durability,swift);
  if (b.enabled) {
    if (b.move==='claw' && b.claw?.parent && (b.warning || b.gripAt && !b.reboundAt)) {
      const wrist=b.claw.local(...b.claw.jointRoot);
      meter(c,wrist.x,wrist.y-37,84,b.claw.hpFrac,danger);
    }
    belly(c,b);
    strings(c,b);
    if(!b.tether) drawCord(c,b);
    chain(c,b);
    perch(c,b);
    toss(c,b);
  }
}

export function drawPaperBattle(c:Ctx,w:World,e:Enemy) {
  const b:PaperBattle|undefined = e.data.paperBattle;
  const escort:CloudEscort|undefined = e.data.cloudEscort;
  const post = w.r.post, zoom = post.zoom + post.inkMode*.028;
  c.save();
  c.translate(450,600); c.scale(zoom,zoom); c.translate(-450-post.shake[0],-600-post.shake[1]);
  if (b) paperDragon(c,w,b);
  else if (escort) drawCloudShip(c,w,e,escort.ship.armor,escort.ship.release==='swift',escort);
  // 同一帧把覆盖机心与敌弹的笔迹让开。
  c.globalCompositeOperation='destination-out';
  c.fillStyle='#000'; c.beginPath();
  c.arc(w.player.x,w.player.y,29,0,TAU);
  for (const bullet of w.bullets.list) if (!bullet.dead) {
    const r=bullet.size+5;
    c.moveTo(bullet.x+r,bullet.y); c.arc(bullet.x,bullet.y,r,0,TAU);
  }
  c.fill(); c.restore();
}

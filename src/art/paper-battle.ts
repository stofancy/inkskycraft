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
  if(!torn&&b.taut&&b.plunge<.53) {
    const x=line[12], y=line[13];
    const l=clamp(x,118,782);
    c.beginPath(); c.moveTo(l-96,y); c.lineTo(l+96,y);
    c.setLineDash([7,6]); outline(c,ready?mint:ivory,2.2); c.setLineDash([]);
    for (const d of [-1,1]) arrow(c,l+d*(104-14*pulse),y,-d,mint);
    const side=l<450?1:-1;
    message(c,ready?'松笔':'划断',l+side*78,y-27,ready?mint:ivory);
  }
  c.restore();
}

function warning(c:Ctx,b:PaperBattle) {
  const {move,head:h,w,age,wind,warn,target} = b;
  if (b.tether) return;
  const pct=clamp((age-wind)/warn,0,1);
  drawCord(c,b);
  if (move==='claw' && b.claw?.parent && (b.warning || b.gripAt && !b.reboundAt)) {
    const {x,y}=target;
    c.save(); c.translate(x,y);
    if (b.warning) {
      c.scale(1,.8);
      // 落爪范围固定，金边按实际剩余时间收束。
      c.beginPath(); c.arc(0,0,85,0,TAU);
      c.fillStyle='#b4242326'; c.fill(); outline(c,danger,3);
      c.beginPath(); c.arc(0,0,89+31*(1-pct),-TAU*.25,TAU*(pct-.25));
      outline(c,amber,4);
      arrow(c,-102,0,-1,ivory); arrow(c,102,0,1,ivory);
    } else {
      ring(c,0,0,64,danger,clamp(1-(w.t-b.gripAt)/1.6,0,1));
      const k=85+12*Math.sin(w.t*13);
      arrow(c,-k,0,-1,mint); arrow(c,k,0,1,mint);
      message(c,'向外飞',0,y>1020?-118:97,mint);
    }
    c.restore();
  } else if (move==='tail' && (b.warning||b.active)) {
    const {o,root}=b.tailPivot();
    c.beginPath(); c.arc(o.x,o.y,411,Math.PI/2-root-1.44,Math.PI/2-root+1.44);
    c.lineWidth=214; c.strokeStyle=b.warning?'#f87e3838':'#f87e3820'; c.stroke();
  } else if (b.warning && move==='wall' ||
      (b.warning||b.active) && (move==='bite'||move==='cloud')) {
    c.save();
    c.beginPath();
    if (move==='wall') {
      c.moveTo(-130,230); c.lineTo(1030,850);
    } else {
      c.moveTo(h.x,h.y); c.lineTo(target.x,target.y);
    }
    c.lineWidth=101; c.strokeStyle='#ff733b39'; c.stroke();
    c.setLineDash([19,16]); c.lineDashOffset=-pct*128;
    outline(c,pct>.7?ivory:danger,4);
    c.restore();
    if (move==='bite'||move==='cloud') {
      c.save(); c.translate(target.x,target.y);
      c.rotate(Math.atan2(target.y-b.launch.y,target.x-b.launch.x)-Math.PI*.5);
      const radius=51+(1-pct)*30;
      ring(c,0,0,radius,danger);
      if (b.warning) for (const d of [-1,1]) arrow(c,d*(radius+28),0,d,ivory);
      c.restore();
    }
  }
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
  ring(c,claw.x,claw.y,59,color);
  meter(c,claw.x,claw.y-72,98,claw.hpFrac,danger);
  if (!link.hooked) return;
  const x=line[12],y=line[13],age=w.t-link.at;
  const k = clamp(((age-.65)%1.7)/1.03,0,1);
  if (!w.brush.active) {
    c.save(); c.globalAlpha=clamp(1-((age-.65)%1.7-1.03)*1.8,0,1);
    c.setLineDash([7,9]);
    c.beginPath(); c.moveTo(x-102,y); c.lineTo(x+102,y); outline(c,ivory,2);
    c.setLineDash([]);
    c.beginPath(); c.moveTo(x-102,y); c.lineTo(x-102+204*k,y); outline(c,mint,6);
    arrow(c,x-102+204*k,y,1,mint);
    c.restore();
  }
  message(c,cuttable?link.frayed?'松手断链':'松手，砍一刀':link.frayed?'再划一刀':'划断',clamp(x+139,60,831),y-29,cuttable?mint:ivory);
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

/** 甩石柱：没落笔时在手边那根上示范一笔，落笔后画出它会砸到哪。 */
function toss(c:Ctx,b:PaperBattle) {
  // 冲着自己来的先画：蓄势时标出是哪根、砸向哪；飞出来以后落点不再动。
  const p=b.w.player, incoming=b.harbor.peaks.shots.filter(s=>s.shot!.foe);
  for(const k of b.ammo ? [b.ammo,...incoming] : incoming) {
    const to=k.shot?.foe??p, cutting=!!k.shot && b.w.brush.active && b.parried(b.w.brush.pts)===k, color=cutting?mint:danger;
    c.save();
    c.beginPath(); c.moveTo(k.x,k.y); c.lineTo(to.x,to.y);
    c.lineWidth=74; c.strokeStyle='#ff733b26'; c.stroke();
    c.setLineDash([19,16]); c.lineDashOffset=-b.w.t*120; outline(c,color,4); c.setLineDash([]);
    ring(c,to.x,to.y,74,color);
    if(cutting) message(c,'松手，劈回去',clamp(k.x,130,770),k.y,mint);
    c.restore();
  }
  if(incoming.length) return;
  const {w,handy:k}=b, hit=w.brush.active ? b.pick(w.brush.pts) : undefined;
  if(hit) {
    const {peak:p,target:t,angle:a}=hit, x=t?.x??p.x+Math.cos(a)*420, y=t?.y??p.y+Math.sin(a)*420;
    c.save();
    c.beginPath(); c.moveTo(p.x,p.y); c.lineTo(x,y);
    c.setLineDash([18,14]); c.lineDashOffset=-w.t*160; outline(c,t?mint:ivory,5); c.setLineDash([]);
    if(t) ring(c,x,y,74,mint);
    message(c,t?'松手，砸它':'松手，甩出去',clamp(p.x,130,770),p.y+20,t?mint:ivory);
    c.restore();
    return;
  }
  if(!k || w.brush.active || b.ammo || b.move==='claw' || b.shadow || b.hurled>=2 || b.stunned || w.player.ink<.25) return;
  const h=b.head, a=Math.atan2(h.y-k.y,h.x-k.x), q=clamp((w.t*.8%1)/.62,0,1), l=92;
  const x=k.x-Math.cos(a)*l, y=k.y-Math.sin(a)*l;
  c.save();
  c.beginPath(); c.moveTo(x,y); c.lineTo(x+Math.cos(a)*2*l*q,y+Math.sin(a)*2*l*q); outline(c,mint,6);
  c.translate(x+Math.cos(a)*2*l*q,y+Math.sin(a)*2*l*q); c.rotate(a); arrow(c,8,0,1,mint);
  c.restore();
  message(c,'朝龙划一笔',clamp(k.x,120,780),k.y+118,mint);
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
  if(q.state!=='loose') return;
  const near=clamp(1-(Math.hypot(b.w.player.x-q.x,b.w.player.y-q.y)-60)/420,.25,1);
  c.save(); c.globalAlpha=near;
  c.beginPath(); c.arc(q.x,q.y,82+6*Math.sin(b.w.t*6),0,TAU); outline(c,ivory,3);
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
    warning(c,b);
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

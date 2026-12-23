// 纸龙的纸须、朱印和警戒线。复用场上部件的位置与真实锁链，提示从不参与判定。
import type { Enemy } from '../game/enemy';
import type { World } from '../game/world';
import { clamp, lerp, TAU } from '../core/math';
import type { PaperBattle } from '../stages/paper-battle';
import { cloudWings, crossesChain } from '../stages/paper-harbor';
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

// 两节软纸的接口就是穿行口。边缘沿龙骨分开，两笔青烟从缝里卷出来。
function passage(c:Ctx,b:PaperBattle) {
  const quiet=b.w.brush.reducedMotion;
  const {x,y,angle:turn,crossed}=b.passage!;
  const lift=quiet ? 1 : clamp((b.age-b.wind)/.35,0,1);
  const open=1-(1-lift)**3, pulse=quiet ? 0 : Math.sin(b.w.t*7);
  c.save(); c.translate(x,y); c.rotate(turn);
  const gate=c.createLinearGradient(-114,0,114,0);
  gate.addColorStop(0,'#17b99d00'); gate.addColorStop(.5,crossed ? '#81ffe760' : '#004a46a6'); gate.addColorStop(1,'#17b99d00');
  for (const d of [-1,1]) {
    c.save(); c.scale(d,d);
    const h=28+44*open+pulse*3;
    c.beginPath(); c.moveTo(-114,0); c.lineTo(-114,h+8);
    c.quadraticCurveTo(-22,h-38,114,h+11); c.lineTo(114,0);
    c.fillStyle=gate; c.fill();
    c.beginPath(); c.moveTo(-106,h);
    c.bezierCurveTo(-23,h-36,47,h+10,102,h-8);
    c.bezierCurveTo(31,h+20,-26,h-18,-106,h);
    c.fillStyle='#014846'; c.fill();
    c.beginPath(); c.moveTo(-96,h);
    c.bezierCurveTo(-33,h-32,23,h+10,99,h-8);
    c.quadraticCurveTo(78,h+4,64,h-3);
    c.bezierCurveTo(2,h-4,-31,h-21,-96,h);
    c.fillStyle=mint; c.fill();
    if (crossed) { c.restore(); continue; }
    // 两边都能进。斜放的箭羽向开口收拢。
    const a=67+12*pulse;
    c.beginPath(); c.moveTo(a+24,-16); c.lineTo(a,0); c.lineTo(a+24,16);
    c.lineTo(a+16,0); c.closePath();
    c.fillStyle=mint; c.fill(); c.lineWidth=2.8; c.strokeStyle='#0b3534'; c.stroke();
    c.restore();
  }
  c.restore();
}

function drawCord(c:Ctx,b:PaperBattle) {
  if(!b.cord) return;
  const {line,cut}=b.cord, w=b.w;
  const age=Math.max(0,w.t-cut), torn=cut!==Infinity;
  const k=clamp(age/.46,0,1);
  const ready=w.brush.active && crossesChain(w.brush.pts,line);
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
    c.strokeStyle=ready?mint:'#f63822'; c.lineWidth=7; c.stroke();
    c.strokeStyle=ready?ivory:'#ffc16e'; c.lineWidth=2.2;
    c.setLineDash([10,5]); c.lineDashOffset=-w.t*d*34; c.stroke(); c.setLineDash([]);
  }
  if(!torn&&b.plunge<.53) {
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
  if (b.phase===3||b.tether) return;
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
    c.lineWidth=214; c.strokeStyle='#f87e3828'; c.stroke();
    const inside=Math.abs(w.player.x-b.gap)<=75;
    const flow=c.createLinearGradient(b.gap-75,0,b.gap+75,0);
    const edge=inside ? '#55ffe874' : '#59ffe34f';
    flow.addColorStop(0,edge); flow.addColorStop(.32,'#0e594825');
    flow.addColorStop(.68,'#0e594825'); flow.addColorStop(1,edge);
    c.fillStyle=flow; c.fillRect(b.gap-75,525,150,675);
    const y=clamp(w.player.y,635,1115);
    for (const d of [-1,1]) {
      const x=b.gap+75*d;
      c.save();
      if (!inside) c.setLineDash([27,11]);
      if (!w.brush.reducedMotion) c.lineDashOffset=w.t*71;
      c.beginPath(); c.moveTo(x,525); c.lineTo(x,1198); outline(c,mint,3);
      c.restore();
      if (!inside) {
        arrow(c,x-d*24,y,-d,mint); arrow(c,x-d*11,y,-d,mint);
      }
    }
  } else if (b.warning && (move==='coil'||move==='wall') ||
      (b.warning||b.active) && (move==='bite'||move==='cloud')) {
    c.save();
    c.beginPath();
    if (move==='wall') {
      c.moveTo(-130,230); c.lineTo(1030,850);
    } else if (move==='coil') {
      for (let i=0;i<=60;i++) {
        const t=i/60,a=t*TAU*.9,r=310-105*t;
        c.lineTo(450+Math.cos(a)*r,650+Math.sin(a)*r);
      }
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
  c.strokeStyle='#9e573e'; c.lineWidth=7; c.stroke();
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
  message(c,cuttable?'松手断链':'划断',clamp(x+139,60,831),y-29,cuttable?mint:ivory);
  ring(c,ship.x,ship.y,72,danger,link.tow);
}

/** 脚下的石峰还能撑多久。裂纹自己会说话，这里只补一段短血条和横划的笔势。 */
function perch(c:Ctx,b:PaperBattle) {
  const p=b.perch, w=b.w;
  if(!p || p.state!=='hold') return;
  const {peak:k}=p, t=clamp((w.t-p.at)/.5,0,1);
  c.save();
  c.globalAlpha=t;
  meter(c,k.x,k.y+104*k.size,122,k.hp/k.maxHp,amber);
  if(!w.brush.active && w.player.ink>.3) {
    const q=(w.t-p.at)%2.6/2.6, y=k.y+62, tip=k.x-120+240*clamp(q*2.2,0,1);
    c.globalAlpha=t*clamp((1-q)*2,0,.8);
    c.beginPath(); c.moveTo(k.x-120,y+10); c.lineTo(tip,y+10-20*clamp(q*2.2,0,1)); outline(c,ivory,4);
    arrow(c,tip,y+10-20*clamp(q*2.2,0,1),1,ivory);
  }
  c.restore();
}

// 框住直针出手时的机位，移走便淡出。朱线只指到针尖，不会追着玩家改向。
function pinSight(c:Ctx,b:PaperBattle) {
  const mark=b.pinMark;
  if (!mark) return;
  const {x,y,bullet:q,flight,travel}=mark, p=b.w.player;
  if (q.dead || q.flightId!==flight || q.age>=travel) return;
  const t=clamp(q.age/travel,0,1), r=66-30*t;
  const a=clamp((80-Math.hypot(x-p.x,y-p.y))/52,0,1);
  c.save();
  c.globalAlpha=a;
  if ((travel-q.age)*q.speed>r+33) {
    c.save();
    c.globalAlpha*=.71;
    c.setLineDash([11,12]);
    c.beginPath(); c.moveTo(q.x+q.dx*24,q.y+q.dy*24);
    c.lineTo(x-q.dx*r,y-q.dy*r);
    outline(c,danger,3);
    c.restore();
  }
  c.translate(x,y);
  for (let i=0;i<4;i++) {
    c.beginPath();
    c.arc(0,0,r,.20,TAU/4-.20);
    outline(c,danger,5);
    c.beginPath(); c.moveTo(r-4,0); c.lineTo(r+10,0);
    outline(c,ivory,4);
    c.rotate(TAU/4);
  }
  if (x<90 || x>810) {
    const dir=x<90 ? 1 : -1;
    arrow(c,dir*(r+39),0,dir,mint);
  }
  c.restore();
}

function paperDragon(c:Ctx,w:World,b:PaperBattle) {
  drawPaperWake(c,b);
  const {ship,durability}=b.harbor;
  const swift = w.chapterPath.cloudShip?.release==='swift';
  drawCloudShip(c,w,ship,durability,swift);
  if (b.enabled) {
    if (b.move==='claw' && b.claw?.parent && (b.warning || b.gripAt && !b.reboundAt)) {
      const wrist=b.claw.local(...b.claw.jointRoot);
      meter(c,wrist.x,wrist.y-37,84,b.claw.hpFrac,danger);
    }
    if (b.passage) passage(c,b);
    warning(c,b);
    if (b.phase===2||durability<95) {
      const low = cloudWings(durability)===1;
      meter(c,ship.x,ship.y+61,108,durability/100,low ? amber : mint);
      c.fillStyle=ink; c.fillRect(ship.x-2,ship.y+59,4,10);
      if (b.phase===2 && !b.harbor.chain) message(c,low?'云梭 · 一面帆':'云梭 · 两面帆',ship.x,ship.y+86,mint);
    }
    chain(c,b);
    perch(c,b);
    pinSight(c,b);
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

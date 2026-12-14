// 纸龙的纸须、朱印和警戒线。复用场上部件的位置与真实锁链，提示从不参与判定。
import type { Enemy } from '../game/enemy';
import type { World } from '../game/world';
import { clamp, lerp, TAU } from '../core/math';
import type { PaperBattle } from '../stages/paper-battle';
import { cloudWings, crossesChain } from '../stages/paper-harbor';
import { knots, strikesRow, ROW_HALF, STAMP_RADIUS, type PaperRegister } from '../stages/paper-register';
import { handScroll } from './hand-scroll';
import { drawCloudShip } from './paper-escort';
import { drawPaperWake } from './paper-wake';
import { dragonPass } from './dragon-rig';
import { drawPorterTorso } from './rescue-bridge';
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

function whiskers(c:Ctx,b:PaperBattle) {
  const {head:h,w} = b;
  const near=dragonPass(b), t=w.t, pitch=h.frame===2?1:0;
  c.save();
  c.globalAlpha=h.alpha*.94;
  // 查封令在龙首前方，须尖不能盖住姓名和笔迹。
  if (b.register) {
    const s=b.register.scroll;
    c.beginPath(); c.rect(-100,-100,1100,1400); c.rect(s.x-148,s.y-139,296,278);
    c.clip('evenodd');
  }
  c.translate(h.x,h.y);
  c.rotate(h.angle);
  c.scale(near,near);
  const silk=c.createLinearGradient(0,99,0,-127);
  silk.addColorStop(0,'#672812'); silk.addColorStop(.12,'#fff7c7');
  silk.addColorStop(.55,'#ffbd50'); silk.addColorStop(1,'#b73415');
  for (const d of [-1,1]) {
    const flow=w.brush.reducedMotion?0:1;
    const wave = Math.sin(4.2*t+d)*19*flow;
    const x = d*(131+wave+pitch*18), y=89-pitch*26;
    const tip=d*(139+Math.sin(4.2*t+d-1.6)*34*flow);
    c.beginPath(); c.moveTo(d*20,y);
    c.bezierCurveTo(d*96,y+57+wave,x*1.19,48,x,6);
    c.bezierCurveTo(x*.84,-38,tip*1.31,-64,tip,-115+wave);
    c.bezierCurveTo(tip*1.27,-64,x*.81,-38,x-d*3,6);
    c.bezierCurveTo(x*1.17,48,d*96,y+50+wave,d*21,y-5);
    c.closePath(); c.fillStyle=silk; c.fill();
    c.strokeStyle='#5b290fcc'; c.lineWidth=1.1; c.stroke();
    // 颊边细须回卷，迟于长须一个波峰。
    c.beginPath(); c.moveTo(d*24,y-9);
    c.bezierCurveTo(d*54,y+24,x,82,x*.91,33+wave*.55);
    c.strokeStyle='#ffdb86'; c.lineWidth=1.65; c.stroke();
  }
  c.restore();
  if (b.releaseT<1) {
    for (const [i,p] of b.harbor.kites.entries()) {
      const x=(i?1:-1)*68*near, y=-76*near;
      c.save(); c.globalAlpha=p.alpha*.71;
      c.beginPath(); c.moveTo(h.x+h.cosA*x-h.sinA*y,h.y+h.cosA*y+h.sinA*x);
      c.quadraticCurveTo(p.x-52,p.y-62,p.x,p.y);
      c.strokeStyle='#fff1b7'; c.lineWidth=1.4; c.stroke(); c.restore();
    }
  }
}

/** 伸爪时展开一节节折纸袖，肩和爪分别取真实的关节位置。 */
function sleeve(c:Ctx,b:PaperBattle) {
  const p=b.claw;
  if (b.move!=='claw'||!p?.parent) return;
  const a=p.parent.anchor(p.mirror?'clawR':'clawL'), z=p.local(...p.jointRoot);
  const d=Math.hypot(z.x-a.x,z.y-a.y);
  if (d<28) return;
  c.save();
  c.translate(a.x,a.y); c.rotate(Math.atan2(z.y-a.y,z.x-a.x));
  const n=18, step=d/n, h=Math.min(12,2+d*.05);
  // 肩部带动纸袖，波峰沿着折痕传到爪根；落爪后绷紧。
  const slack = (b.gripAt && !b.reboundAt ? .36 : 1) * Math.min(d*.12,83);
  const curve = (t:number) => Math.sin(Math.PI*t)*slack*
    ((p.mirror?-1:1)*.76 + .29*Math.sin(4.7*b.w.t-t*4.2));
  const grad=c.createLinearGradient(0,-h,0,h);
  grad.addColorStop(0,'#8b4820'); grad.addColorStop(.26,'#ffdc91');
  grad.addColorStop(.51,'#fffbe8'); grad.addColorStop(.8,'#d5994c'); grad.addColorStop(1,'#613419');
  c.strokeStyle='#6c421c'; c.lineWidth=2;
  for (let i=0;i<n;i++) {
    const y=curve(i/n), z=curve((i+1)/n)-y;
    c.save(); c.translate(i*step,y); c.transform(1,z/step,0,1,0,0);
    c.fillStyle=grad;
    c.beginPath(); c.moveTo(0,-h*.6); c.lineTo(step,-h);
    c.lineTo(step,h); c.lineTo(0,h*.6); c.closePath();
    c.fill(); c.stroke(); c.restore();
  }
  c.fillStyle=grad;
  for (const x of [0,d]) {
    c.beginPath(); c.arc(x,0,h+2,0,TAU); c.fill(); c.stroke();
  }
  c.restore();
  if (b.warning||b.gripAt && !b.reboundAt) meter(c,z.x,z.y-37,84,p.hpFrac,danger);
}

// 两节软纸的接口就是穿行口。边缘沿龙骨分开，两笔青烟从缝里卷出来。
function passage(c:Ctx,b:PaperBattle) {
  const left=b.bodies[4], right=b.bodies[5], quiet=b.w.brush.reducedMotion;
  const x=(left.x+right.x)*.5, y=(left.y+right.y)*.5;
  const turn=Math.atan2(right.y-left.y,right.x-left.x)-Math.PI*.5;
  const lift=quiet ? 1 : clamp((b.age-b.wind)/.35,0,1);
  const open=1-(1-lift)**3, pulse=quiet ? 0 : Math.sin(b.w.t*7);
  c.save(); c.translate(x,y); c.rotate(turn);
  const gate=c.createLinearGradient(-114,0,114,0);
  gate.addColorStop(0,'#17b99d00'); gate.addColorStop(.5,'#004a46a6'); gate.addColorStop(1,'#17b99d00');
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
    // 两边都能进。斜放的箭羽向开口收拢。
    const a=67+12*pulse;
    c.beginPath(); c.moveTo(a+24,-16); c.lineTo(a,0); c.lineTo(a+24,16);
    c.lineTo(a+16,0); c.closePath();
    c.fillStyle=mint; c.fill(); c.lineWidth=2.8; c.strokeStyle='#0b3534'; c.stroke();
    c.restore();
  }
  c.restore();
}

// 让正在扫人的鳞片亮出朱边。留下甲面，近身才描出碰撞区域。

function scales(c:Ctx,b:PaperBattle) {
  const {w,head,bodies,phase,move} = b;
  const weave = (move==='wall'||move==='coil') && (b.warning||b.active) && phase!==3;
  const pulse = w.brush.reducedMotion ? .5 : .5+.5*Math.cos(w.t*7);
  if (weave) passage(c,b);
  // 张口和护鳞掀开时，两瓣金箔贴住龙颊。扑击路线仍由红线指向旧机位。
  if ((head.frame===2 || b.exposed) && !head.invulnerable) {
    const inset = w.brush.reducedMotion ? 0 : 8*pulse;
    c.save(); c.translate(head.x,head.y); c.rotate(head.angle);
    for (const side of [-1,1]) {
      c.beginPath();
      c.moveTo(side*(99+inset),-25);
      c.quadraticCurveTo(side*(114+inset),10,side*(92+inset),46);
      outline(c,amber,3);
      arrow(c,side*(91+inset),11,-side,ivory);
    }
    c.restore();
  }
  for (let i=0;i<bodies.length;i++) {
    const n=bodies[i], {x,y,scaleX:s} = n;
    if (n.data.danger) {
      const near=Math.hypot(w.player.x-x,w.player.y-y)<175;
      c.save(); c.translate(x,y); c.rotate(n.angle); c.scale(s,s);
      for (const side of [-1,1]) {
        c.beginPath(); c.moveTo(side*22,-37);
        c.quadraticCurveTo(side*54,-6,side*24,42);
        c.quadraticCurveTo(side*37,0,side*22,-37);
        c.fillStyle='#c7380b'; c.fill();
        c.strokeStyle=near ? '#ffedb0' : '#ff864e'; c.lineWidth=2; c.stroke();
      }
      if (near) ring(c,0,0,n.radius*.55,danger);
      c.restore();
    } else if (n.data.warning || n.data.paperOpen && n.alpha>.5 && (phase<4 || n.data.hot && n.data.lampLeft>0)) {
      c.save();
      c.translate(x,y);
      c.rotate(w.t*1.6);
      for (const t of [0,.25,.5,.75]) {
        c.beginPath(); c.arc(0,0,(n.data.warning?44:35+pulse*3)*s,TAU*t,TAU*(t+.12));
        outline(c,n.data.warning?amber:ivory,3);
      }
      c.restore();
    }
  }
}

function warning(c:Ctx,b:PaperBattle) {
  const {move,head:h,w,age,wind,warn,target} = b;
  if (b.phase===3||b.tether) return;
  const pct=clamp((age-wind)/warn,0,1);
  if (move==='claw' && b.claw?.parent && (b.warning || b.gripAt && !b.reboundAt)) {
    const {x,y}=target;
    c.save(); c.translate(x,y);
    if (b.warning) {
      c.scale(1,.8);
      c.beginPath(); c.arc(0,0,85,0,TAU);
      c.fillStyle='#ef4a2036'; c.fill(); outline(c,danger);
      ring(c,0,0,85+47*(1-pct),amber);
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

/** 让裂缝两侧沿同一条纸纤维分离。两枚名签另由战场精灵飞回各自的主人。 */
function tearOrder(c:Ctx,r:PaperRegister) {
  const t = r.tearProgress, open = 1-(1-t)**3;
  if (t===1) return;
  const {x,y}=r.scroll;
  const parchment=handScroll();
  const arc = r.w.brush.reducedMotion ? .3 : 1;
  for (const side of [-1,1]) {
    c.save();
    c.translate(x+side*(85+83*arc)*open,y+arc*(155*t*t-68*Math.sin(t*Math.PI)+side*19*open));
    c.rotate(arc*side*(.21*open+.63*t));
    c.globalAlpha = clamp((1-t)*2.35,0,1);
    c.beginPath();
    c.moveTo(side*155,-145);
    for (let j=0;j<=32;j++) {
      const kink = Math.sin(j*2.66)*7 + Math.cos(j*5.5)*3.8;
      c.lineTo(12-j*.78+kink,j*9.1-145);
    }
    c.lineTo(side*155,146);
    c.closePath();
    c.clip();
    if (parchment.naturalWidth) c.drawImage(parchment,-152,-143,304,286);
    else {
      // 泼墨中途恢复页面、原画尚未解码时，保留纸边和卷轴的轮廓。
      const paper=c.createLinearGradient(0,-115,0,115);
      paper.addColorStop(0,'#ba8554'); paper.addColorStop(.18,'#ecd9b5');
      paper.addColorStop(.5,'#fff1d4'); paper.addColorStop(.86,'#ead3ae'); paper.addColorStop(1,'#b88759');
      c.fillStyle=paper; c.fillRect(-126,-115,252,230);
      c.fillStyle='#533429'; c.fillRect(side*126-10,-137,20,274);
      c.fillStyle='#996542'; c.fillRect(side*126-4,-134,6,268);
      c.fillStyle=amber;
      for(const y of [-119,116]) c.fillRect(side*126-10,y,20,3);
    }
    c.font='bold 27px InkskyFangsong,serif';
    c.fillStyle='#9e301e'; c.fillText('查封令',0,-86);
    c.lineWidth=9; c.strokeStyle='#b8291eda';
    c.beginPath();
    c.moveTo(-81,-47); c.lineTo(74,50); c.moveTo(85,-52); c.lineTo(-75,45);
    c.stroke();
    c.restore();
  }
  for (const row of r.rows) {
    const p = row.part;
    c.save();
    c.translate(p.x,p.y);
    c.rotate(p.angle);
    c.scale(p.scaleX,p.scaleY);
    c.globalAlpha = p.alpha;
    c.fillStyle = '#39180e'; c.font='bold 29px InkskyFangsong,serif';
    c.fillText(row.name,0,2);
    c.restore();
  }
}

function register(c:Ctx,w:World,r:PaperRegister) {
  if (r.releasedAt<=w.t) return tearOrder(c,r);
  const {scroll,stamp} = r;
  c.font='bold 27px InkskyFangsong,serif';
  c.fillStyle='#9e301e'; c.fillText('查封令',scroll.x,scroll.y-86);
  if (w.mantra.cast) {
    c.font='bold 29px InkskyFangsong,serif';
    c.fillStyle='#39180e';
    for (const row of r.rows) if (row.part.hp>0) c.fillText(row.name,scroll.x,row.part.y+2);
    return;
  }
  const focus = r.focus;
  r.rows.forEach(({part:p,name,burnedAt,wetUntil},i)=>{
    const age=clamp((w.t-burnedAt)/.72,0,1);
    if (age===1) return;
    const x=scroll.x,y=p.y;
    const ready=w.brush.active&&strikesRow(y,w.brush.pts);
    const tied = knots(p);
    c.save();
    // 每端各一内结、一外结。右外先松，圈夺一次同时松两颗。
    if (age===0 && p.data.shotArmor !== undefined) {
      for (const d of [-1,1]) {
        const count = d===1 ? Math.floor(tied/2) : Math.ceil(tied/2);
        const loose = !count;
        const slack = loose ? 17 : i===r.lit ? 5 : 0;
        c.save(); c.translate(x+d*86,y); c.scale(d,1);
        c.beginPath();
        c.moveTo(27,-19); c.quadraticCurveTo(16,-10+slack,loose?12:-7,slack);
        c.moveTo(27,19); c.quadraticCurveTo(16,10+slack,loose?21:-7,slack);
        c.strokeStyle='#592318'; c.lineWidth=5; c.stroke();
        c.strokeStyle=loose?'#ffce67':'#ce4121'; c.lineWidth=2.5; c.stroke();
        if (!loose) {
          for (let j=0;j<count;j++) {
            c.save(); c.translate(-8+19*j,slack); c.rotate(Math.PI/4);
            c.fillStyle='#8f1b09'; c.fillRect(-9,-9,18,18);
            c.strokeStyle=wetUntil>w.t ? ivory : '#ffc473'; c.lineWidth=2.5; c.strokeRect(-7,-7,14,14);
            c.fillStyle=amber; c.fillRect(-2,-2,4,4);
            c.restore();
          }
        }
        c.restore();
      }
    }
    if (i===0 && r.ship.data.crew.length) {
      // 令上、船头和桥边是同一个人。
      c.save();
      c.translate(x-105,y);
      c.globalAlpha=1-age;
      c.beginPath(); c.arc(0,0,20,0,TAU);
      c.fillStyle='#f8e3b4'; c.fill(); c.strokeStyle='#922b1b'; c.lineWidth=2.6; c.stroke();
      c.translate(0,11); c.scale(.58,.58);
      drawPorterTorso(c,r.ship.data.crew[0]);
      c.restore();
    }
    if ((i===r.lit||ready||!tied)&&age===0) {
      c.beginPath(); c.roundRect(x-84,y-26,168,52,7);
      c.strokeStyle=ready||!tied?mint:'#d73918';
      c.lineWidth=4+Math.sin(w.t*14); c.stroke();
    }
    c.save();
    const edge=x+ROW_HALF*(1-2*age);
    c.beginPath(); c.rect(x-ROW_HALF,y-25,edge-x+ROW_HALF,50); c.clip();
    c.fillStyle=p.hp>0?'#39180e':'#5b3022';
    c.font='bold 29px InkskyFangsong,serif'; c.fillText(name,x,y+2);
    if (p.hpFrac<1) {
      meter(c,x,y+18,144,p.hpFrac,tied ? danger : mint);
    }
    c.restore();
    if (age>0) {
      c.globalAlpha=1-age;
      c.beginPath(); c.ellipse(edge,y,6,23,0,0,TAU);
      c.fillStyle='#64291e'; c.fill();
      for (let k=-2;k<=2;k++) {
        const z=y+k*9;
        c.beginPath(); c.moveTo(edge-5,z+3);
        c.lineTo(edge+7*Math.sin(w.t*33+k),z-13);
        c.lineTo(edge+5,z+2); c.fillStyle=k%2?'#ee6922':'#ffce72'; c.fill();
      }
    } else if (focus?.part===p || ready) {
      const side=w.player.x>560?-1:1;
      const k=(w.t-r.start)%1.8;
      if (r.canDraw && !w.brush.active && !r.canTrace && !tied) {
        const tip=lerp(x-93,x+93,clamp((k-.28)/1.1,0,1));
        c.save(); c.globalAlpha=clamp((1.8-k)/.42,0,.85);
        c.beginPath(); c.moveTo(x-93,y+19); c.lineTo(tip,y+19); outline(c,ivory,4);
        arrow(c,tip,y+19,1,ivory); c.restore();
      }
      if (ready || !r.canTrace) {
        const hint = ready ? '松手' : !r.canDraw ? '开火' : !tied ? '横划除名' : wetUntil>w.t ? '墨未干' : tied>=2 ? '横划削绳' : '还剩一结';
        message(c,hint,x+side*190,y,ready||!tied ? mint : ivory);
      }
    }
    c.restore();
  });
  if (r.returning) {
    const p = r.returning.part;
    c.save();
    c.translate(p.x,p.y);
    c.rotate(p.angle);
    c.scale(p.scaleX,p.scaleY);
    // 空中夺印后，红色落点消失，青金箔随原印回到船翼或朱雀。
    c.beginPath(); c.roundRect(-47,-47,94,94,13); outline(c,mint,5);
    c.beginPath(); c.roundRect(-39,-39,78,78,9); outline(c,amber,2);
    c.restore();
  }
  if (!stamp) return;
  c.save(); c.globalAlpha=stamp.alpha;
  const {goal,progress:t}=r, x=goal.x, y=goal.y;
  const radius=57+47*(1-t);
  if (r.lit===1 && r.canTrace && Math.abs(stamp.x-x)>64) {
    // 扎在落点上的朱绳随印收短，把真印、描圈位置和危险区分开。
    const d=Math.sign(stamp.x-x);
    c.save();
    c.beginPath();
    c.moveTo(stamp.x-d*40,stamp.y+48);
    c.quadraticCurveTo(x+d*58,stamp.y+55,x+d*radius*.65,y-radius*.76);
    outline(c,t>0?danger:amber,3);
    c.restore();
  }
  ring(c,x,y,radius,danger);
  c.save(); c.setLineDash([8,11]); c.lineDashOffset=-w.t*61; ring(c,x,y,radius+13,amber); c.restore();
  const aiming=stamp.data.front && r.lit===1 && !r.landed;
  meter(c,stamp.x,stamp.y-71*stamp.scaleY,116,stamp.hpFrac,aiming?amber:danger);
  const left=r.lit===1 ? r.hoverX>x : stamp.x>450;
  if (r.canTrace && r.canDraw) {
    // 红圈是即将砸下的位置，笔尖要去截住上方真印。青弧和手柄描画半径一致。
    c.save(); c.translate(stamp.x,stamp.y);
    for (let i=0;i<2;i++) {
      c.rotate(Math.PI);
      c.beginPath(); c.arc(0,0,STAMP_RADIUS,-.69,.69); outline(c,mint,2.5);
      c.beginPath(); c.moveTo(69,40); c.lineTo(62,51); c.lineTo(75,47);
      outline(c,mint,3);
    }
    c.restore();
  }
  if (!r.landed) {
    const path = w.brush.pts;
    const ready = w.brush.tracing && path.length>30 && Math.hypot(path[0]-path[path.length-2],path[1]-path[path.length-1])<25;
    const around = r.canTrace && w.brush.active &&
      (w.brush.tracing || Math.hypot(path[0]-stamp.x,path[1]-stamp.y)<135);
    const intercept=r.interceptDirection;
    const hint = ready ? '松手夺印' : around ? '圈住大印' : aiming ? '对准了 · 开火' :
      intercept ? (intercept>0 ? '右移截印' : '左移截印') :
      r.lit===1 ? (t>0 ? '避开红圈' : '等红圈停') : '截印护船';
    if (intercept && !w.brush.active) {
      // 青箭指向印下可开火的空位，不能盖住机心与正在描的圈。
      const k=w.brush.reducedMotion ? 0 : 9*Math.sin(t*22);
      const guide=Math.min(Math.abs(r.hoverX-x),156);
      arrow(c,x+intercept*(guide-11+k),y,intercept,mint);
      arrow(c,x+intercept*(guide+11+k),y,intercept,mint);
    }
    // 落点一侧可能停着云梭，夺印提示紧跟真印，别把玩家引去圈船。
    const edge = r.lit===1 && (left ? x<248 : x>652);
    let labelX = clamp(x+(left?-184:184),80,820);
    let labelY = y-52;
    const byScroll=Math.abs(labelX-450)<208 && labelY>235 && labelY<540;
    if (r.lit===1 && (around || edge || byScroll || (Math.abs(labelX-r.ship.x)<138 && Math.abs(labelY-r.ship.y)<116))) {
      labelX = clamp(r.hoverX,80,820);
      labelY = r.hoverY-120;
      if (labelY<90 || Math.abs(labelX-450)<208 && labelY<540) {
        labelX = clamp(edge ? r.hoverX+(left?162:-162) : x+(left?-184:184),80,820);
        labelY = y+54;
      }
    }
    message(c,hint,labelX,clamp(labelY,64,1140),ready || intercept && !around ? mint : aiming ? amber : ivory);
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
  const swift = b.register ? b.register.swift && b.register.tearProgress>.76 : w.chapterPath.cloudShip?.release==='swift';
  drawCloudShip(c,w,ship,durability,swift);
  whiskers(c,b);
  if (b.enabled) {
    sleeve(c,b);
    if (b.phase!==3) scales(c,b);
    warning(c,b);
    if (b.phase===2||b.phase===3||durability<95) {
      const low = cloudWings(durability)===1;
      meter(c,ship.x,ship.y+61,108,durability/100,low ? amber : mint);
      c.fillStyle=ink; c.fillRect(ship.x-2,ship.y+59,4,10);
      if (b.phase===2 && !b.harbor.chain) message(c,low?'云梭 · 一面帆':'云梭 · 两面帆',ship.x,ship.y+86,mint);
    }
    chain(c,b);
    pinSight(c,b);
  }
  if (b.register) register(c,w,b.register);
}

export function drawPaperBattle(c:Ctx,w:World,e:Enemy) {
  const b:PaperBattle|undefined = e.data.paperBattle;
  const escort:CloudEscort|undefined = e.data.cloudEscort;
  // 放线时就准备图集同源的卷轴，抢在第一印前撕令也能接上原画。
  if (b && b.phase<4) handScroll();
  const post = w.r.post, zoom = post.zoom + post.inkMode*.028;
  c.save();
  c.translate(450,600); c.scale(zoom,zoom); c.translate(-450-post.shake[0],-600-post.shake[1]);
  // 泼墨时只补出名签字样和被撕开的卷轴。
  if (b?.register?.present && w.mantra.cast) register(c,w,b.register);
  else if (b) paperDragon(c,w,b);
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

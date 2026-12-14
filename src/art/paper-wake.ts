// 纸龙扰动的山和云。只读当前姿势，跳帧定格和连续播放共用同一幅画。
import type { PaperBattle } from '../stages/paper-battle';
import { artURL } from './images';

type Ctx = CanvasRenderingContext2D;
const unit = (x:number) => Math.max(0,Math.min(1,x));
const ink = '#162d37', wash = '#54777b', foam = '#fff6db';

// 两侧各有一道折断的山脊。共用断面，让峰顶先崩出去，山根稍后下坠。
function makeRidge() {
  const image = new Image();
  image.src = artURL('art/bosses/ch1/zhilong3/rock-medium-vine.png');
  const left = 'L-35 5 -50 22 -53 12 -69 24';
  const right = 'L18 -4 29 14 46 8 60 31 71 27';
  const top = 'L-2 -66 6 -52 -12 -31 0 -23 -6 0';
  const bottom = 'M-6 137 L-15 103 -3 87 -9 45 -20 53 -4 16 -15 14 -6 0';
  const cracks = new Path2D('M-2 -66 '+top+left+bottom+right);
  return {image, cracks, pieces:[
    new Path2D('M-8 -107 '+top+left+'L-120 30V-107Z'),
    new Path2D('M-8 -107 '+top+right+'L120 6V-107Z'),
    new Path2D(bottom+left+'L-120 30V191H3Z'),
    new Path2D(bottom+right+'L120 6V191H3Z'),
  ]};
}
let ridge:ReturnType<typeof makeRidge> | undefined;

// 固定的墨点与飞白，按笔势拉长。粒子只在首次绘制时落样。
function makeSpray() {
  const mist = new Path2D(), drops = new Path2D();
  for (let i=1;i<=65;i++) {
    const x=i*.618034%1, y=(i*.414214%1-.5)*(x+.18);
    const r=.004+.025*(i*.73205%1)**4;
    const p=i%4 ? mist : drops;
    p.moveTo(x,y);
    p.quadraticCurveTo(x+5*r,y-r,x+6*r,y);
    p.quadraticCurveTo(x+5*r,y+r,x,y);
  }
  return {mist,drops};
}
let spray:ReturnType<typeof makeSpray> | undefined;

function scatter(c:Ctx,x:number,y:number,w:number,h:number,angle:number) {
  spray ??= makeSpray();
  c.save();
  c.translate(x,y); c.rotate(angle); c.scale(w,h);
  c.fillStyle=ink; c.fill(spray.mist);
  c.fillStyle=foam; c.fill(spray.drops);
  c.restore();
}

function shatter(c:Ctx,t:number,reduced:boolean) {
  const kick=1-(1-unit(t/.55))**3;
  const travel=reduced ? .26 : 1;
  const alpha=c.globalAlpha;
  if (ridge?.image.naturalWidth) {
    for (let i=0;i<4;i++) {
      const side=i%2 ? 1 : -1;
      const u=Math.max(0,t-(i>=2 ? .052 : 0));
      const spread=1-(1-unit(u/.72))**3;
      c.save();
      c.globalAlpha=alpha*.84*unit((.75-u)*2.4);
      c.translate(side*travel*spread*(i<2?177:92),
        travel*(320*u*u-(i<2?124-i*39:36)*spread));
      c.rotate(side*travel*u*(i<2?1.58:-.75));
      const piece=ridge.pieces[i];
      c.clip(piece);
      c.drawImage(ridge.image,-120,-103,240,294);
      c.strokeStyle=ink; c.lineWidth=5; c.stroke(ridge.cracks);
      c.strokeStyle=foam; c.lineWidth=2; c.stroke(ridge.cracks);
      c.restore();
    }
  }
  if (reduced) return;
  for (let d=-1;d<=1;d+=2) {
    c.save(); c.scale(d,1);
    c.globalAlpha=alpha*unit((1-t)*1.8);
    // 墨屑先沿裂口喷出，细雾散开，重墨沿弧线坠回云里。
    scatter(c,36+50*kick,95*t*t-30*kick,48+197*kick,22+128*t,-.44+d*.16);
    scatter(c,60*kick,158*t*t,63+134*kick,35+82*t,.27);
    for (let i=0;i<9;i++) {
      const v=(i*.618+d*.19+1)%1;
      c.save();
      c.translate(40+(68+185*v)*kick,362*t*t-(28+330*(i*.414%1))*t);
      c.rotate((i-4)*t+.4);
      const size=(1-.7*t)*(4+8*v);
      c.scale(size,size);
      c.beginPath(); c.moveTo(-1,-.5); c.lineTo(.4,-1); c.lineTo(1,.2);
      c.lineTo(-.25,1.5); c.lineTo(-.54,.6);
      c.fillStyle=ink; c.fill();
      c.beginPath(); c.moveTo(-1,-.5); c.lineTo(.4,-1); c.lineTo(-.54,.6);
      c.fillStyle=wash; c.fill();
      c.restore();
    }
    c.restore();
  }
}

// 云头向外翻，白沫卷回浪腹，长锋留在后方。局部坐标向右为前，向下为外。
function makeCrest() {
  return {
    base:new Path2D('M0 0 Q-80 -12 -153 29 T-326 61 C-182 119 -149 30 -103 49 Q-119 73 -169 82 C-105 82 -64 43 -40 33 Q-69 63 -92 67 Q-38 64 0 0'),
    curl:new Path2D('M-270 63 C-162 81 -144 2 -93 23 C-57 41 -98 76 -115 57 C-128 43 -98 35 -98 49 C-107 44 -111 51 -105 54 C-91 60 -82 36 -106 36 C-152 37 -171 100 -270 63'),
    edge:new Path2D('M-298 60 C-210 80 -173 45 -139 31 Q-120 9 -104 16 Q-89 9 -78 26 Q-62 43 -83 58 Q-65 25 -103 23 Q-139 25 -178 56 Q-229 85 -298 60 M-220 89 Q-181 96 -132 62 Q-169 98 -220 89 M-147 26 Q-74 -20 0 0 Q-70 -13 -147 26'),
  };
}
let crest:ReturnType<typeof makeCrest> | undefined;

function partClouds(c:Ctx,b:PaperBattle,reduced:boolean) {
  const h=b.head, p=b.progress;
  const dx=h.x-b.launch.x, dy=h.y-b.launch.y;
  const speed=unit((Math.hypot(dx,dy)-16)/134)*unit((1-p)*6);
  if (!speed) return;
  crest ??= makeCrest();
  c.translate(h.x,h.y);
  c.rotate(Math.atan2(dy,dx));
  const alpha=c.globalAlpha*speed;
  for (let d=-1;d<=1;d+=2) {
    const roll=Math.sin(p*13+d*1.9);
    c.save();
    c.translate(23,d*(94+8*roll)); c.scale(.58+.42*speed,d);
    c.globalAlpha=alpha*.46; c.fillStyle=ink; c.fill(crest.base);
    c.globalAlpha=alpha*.77; c.fillStyle=foam; c.fill(crest.edge);
    c.save();
    c.translate(-106,47); c.rotate(.29*roll); c.translate(106,-47);
    c.fillStyle='#accbc1'; c.fill(crest.curl);
    c.restore();
    if (!reduced) {
      c.globalAlpha=alpha*.65;
      scatter(c,-55,29,-138-28*roll,61,-.39);
      for (let i=0;i<4;i++) {
        const k=(p*3+i*.382+d*.12+1)%1;
        c.globalAlpha=alpha*Math.sin(k*Math.PI)*.87;
        c.beginPath(); c.moveTo(14-166*k,8+i*11);
        c.quadraticCurveTo(-50-166*k,5+i*12,-207-166*k,68+i*17);
        c.quadraticCurveTo(-50-166*k,12+i*11,14-166*k,8+i*11);
        c.fillStyle=i===2?ink:foam; c.fill();
      }
    }
    c.restore();
  }
}

// 关节角从正下方量起。用实际角速度求向后的切线，甩过支点后余风随阻尼收短。
function sweep(c:Ctx,b:PaperBattle,reduced:boolean) {
  const {p,av}=b.spine;
  if (!av.length) return;
  const alpha=c.globalAlpha;
  for (let j=av.length-1;j>=5;j-=2) {
    const tip=j===av.length-1 ? b.tail : p[j+1];
    const dx=tip.x-p[3].x, dy=tip.y-p[3].y, r=Math.hypot(dx,dy);
    const speed=unit((Math.abs(av[j])-.95)/3.1);
    if (!speed || r<100) continue;
    const d=Math.sign(av[j]), arc=speed*(reduced ? .38 : .82);
    c.save();
    c.transform(-d*dy/r,d*dx/r,dx/r,dy/r,tip.x,tip.y);
    for (let i=0;i<(reduced?2:7);i++) {
      const angle=arc*(1-i*.084), y=32-i*12, width=i===0?19: i===1?8:3;
      const x=r*Math.sin(angle), end=r*(Math.cos(angle)-1);
      const mid=r*Math.tan(angle/2);
      c.globalAlpha=alpha*speed*(i===0 ? .41 : .77);
      c.beginPath(); c.moveTo(30+i*6,y);
      c.quadraticCurveTo(mid,y+width,x,y+end);
      c.quadraticCurveTo(mid,y-width,30+i*6,y);
      c.fillStyle=i%3 ? foam : ink; c.fill();
    }
    if (!reduced) scatter(c,42,36,arc*r*.54,36,-arc*.26);
    c.restore();
  }
}

export function drawPaperWake(c:Ctx,b:PaperBattle) {
  if (!b.enabled || b.phase===3 || b.burning>=0 || b.w.mantra.cast) return;
  if (b.move==='claw') ridge ??= makeRidge();
  if (!b.active) return;
  const reduced=b.w.brush.reducedMotion;
  c.save();
  c.globalAlpha*=reduced ? .46 : b.w.brush.active ? .58 : 1;
  if (b.move==='claw' && b.claw?.parent) {
    const at=b.gripAt||b.reboundAt;
    const t=b.w.t-at;
    if (at && t>=0 && t<1) {
      c.translate(b.target.x,b.target.y);
      shatter(c,t,reduced);
    }
  } else if (b.move==='tail') sweep(c,b,reduced);
  else if (b.move==='wall'||b.move==='cloud'||b.move==='bite') partClouds(c,b,reduced);
  c.restore();
}

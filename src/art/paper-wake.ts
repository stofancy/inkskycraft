// 纸龙扰动的山和云。只读当前姿势，跳帧定格和连续播放共用同一幅画。
import type { PaperBattle } from '../stages/paper-battle';

type Ctx = CanvasRenderingContext2D;
const unit = (x:number) => Math.max(0,Math.min(1,x));
const ink = '#162d37', foam = '#fff6db';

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
  if (!b.active) return;
  const reduced=b.w.brush.reducedMotion;
  c.save();
  c.globalAlpha*=reduced ? .46 : b.w.brush.active ? .58 : 1;
  if (b.move==='tail') sweep(c,b,reduced);
  else if (b.move==='wall'||b.move==='cloud'||b.move==='bite') partClouds(c,b,reduced);
  c.restore();
}

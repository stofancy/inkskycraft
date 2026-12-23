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

// 尾巴抽过的地方留一道浓墨挥痕：外缘贴着尾尖，越旧越窄，几缕飞白顺着弧线拖在里侧。
function slash(c:Ctx,b:PaperBattle,reduced:boolean) {
  const now=b.w.t, s=b.smear.filter(p=>now-p.t<.46);
  if (s.length<3) return;
  const last=s.length-1, fade=1-unit((now-s[last].t)/.46), alpha=c.globalAlpha*fade*(reduced ? .5 : 1);
  // f 是离尾尖多远（0 在尾尖，1 在尾根），from 是从第几成开始画。
  const at=(i:number,f:number)=>({x:s[i].x+(s[i].ix-s[i].x)*f,y:s[i].y+(s[i].iy-s[i].y)*f});
  const curve=(f:(u:number)=>number,start:number,back=false)=>{
    const p=[];
    for(let i=start;i<=last;i++) p.push(at(i,f((i-start)/(last-start||1))));
    if(back) p.reverse();
    if(!back) c.moveTo(p[0].x,p[0].y); else c.lineTo(p[0].x,p[0].y);
    for(let i=1;i<p.length-1;i++) c.quadraticCurveTo(p[i].x,p[i].y,(p[i].x+p[i+1].x)/2,(p[i].y+p[i+1].y)/2);
    c.lineTo(p[p.length-1].x,p[p.length-1].y);
  };
  const band=(outer:number,width:number,start:number,color:string,a:number)=>{
    if(last-start<2) return;
    c.beginPath();
    curve(()=>outer,start);
    curve(u=>outer+width*u**.8,start,true);
    c.closePath(); c.globalAlpha=alpha*a; c.fillStyle=color; c.fill();
  };
  // 深底上先铺一层亮的水汽，再压一道墨，外缘是最亮的刀口。
  band(-.05,.8,0,'#8fb9b4',.3);
  band(-.07,.5,Math.floor(last*.12),foam,.42);
  band(.1,.3,Math.floor(last*.3),ink,.62);
  band(-.1,.13,0,foam,.95);
  for(let i=0;i<(reduced?1:4);i++)
    band([.2,.46,.31,.62][i],[.035,.05,.02,.03][i],Math.floor(last*[.45,.3,.55,.5][i]),foam,[.75,.5,.8,.4][i]);
  if(reduced) return;
  const p=s[last], q=s[last-2], a=Math.atan2(p.y-q.y,p.x-q.x);
  c.globalAlpha=alpha;
  scatter(c,p.x,p.y,300*(1.2-fade*.7),150,a);
}

// 从画外冲进来之前，云先在它要出来的地方翻起来。
function gather(c:Ctx,b:PaperBattle) {
  const q=unit((b.age-b.wind)/b.warn), {launch:o,target:t}=b, wall=b.move==='wall';
  crest ??= makeCrest();
  const way=wall?Math.atan2(620,1160):Math.atan2(t.y-o.y,t.x-o.x), out=wall?250:70;
  // 浪头往外拱，从画边一直涌到能看清的地方。
  c.translate(o.x+Math.cos(way)*(out+190*q),o.y+Math.sin(way)*(out+190*q));
  c.rotate(way);
  const alpha=c.globalAlpha*unit(q*3), size=.45+.95*q*q;
  for (let i=0;i<3;i++) for (let d=-1;d<=1;d+=2) {
    const roll=Math.sin(b.w.t*(7+i)+d*1.7+i*2);
    c.save();
    c.translate(size*(66-i*52)+9*roll,d*size*(26+i*27)); c.scale(size,d*size); c.rotate(.12*roll);
    c.globalAlpha=alpha*.5; c.fillStyle=ink; c.fill(crest.base);
    c.globalAlpha=alpha*.8; c.fillStyle=foam; c.fill(crest.edge);
    c.fillStyle='#accbc1'; c.fill(crest.curl);
    c.restore();
  }
}

export function drawPaperWake(c:Ctx,b:PaperBattle) {
  if (!b.enabled || b.burning>=0 || b.w.mantra.cast) return;
  const reduced=b.w.brush.reducedMotion;
  c.save();
  c.globalAlpha*=reduced ? .46 : b.w.brush.active ? .58 : 1;
  if (b.move==='tail') slash(c,b,reduced);
  else if (b.warning && (b.move==='wall'||b.move==='cloud')) gather(c,b);
  else if (b.active && b.phase!==3 && (b.move==='wall'||b.move==='cloud'||b.move==='bite')) partClouds(c,b,reduced);
  c.restore();
}

// 蜃的画面：水面、倒影、长身、巨壳。只读战斗状态，一笔不改。
import type { Renderer } from '../gl/renderer';
import type { ArenaLamp } from '../gl/arena';
import type { SeaLook } from '../gl/water-sim';
import { RS } from '../gl/ribbons';
import { PLAY_H } from '../types';
import { HARBOR, LAGOON } from '../art/bosses/mirage';
import { PI, TAU, clamp01, mix, smooth } from './boss-kit';
import { LINKS, type Eel } from './boss-mirage-body';
import { lip, onShell, ray } from './boss-mirage-shell';
import { fly, jagged } from './boss-mirage-shard';
import type { Clam, Pearl, Prop, Tower } from './boss-mirage-sea';
import type { MirageBattle } from './boss-mirage';

type RGB=[number,number,number];
const WHITE:RGB=[1,1,1];
/** 沉在水里的东西都往这个颜色靠。 */
const DEEP:RGB=[.24,.62,.68];
const tone=(d:number,c:RGB=WHITE):RGB=>[mix(c[0],DEEP[0],d),mix(c[1],DEEP[1],d),mix(c[2],DEEP[2],d)];
const lamps:ArenaLamp[]=[];

// ---------------------------------------------------------------- 水面

/** 泻湖：水清见底，光网铺在沙上，风从四面来。 */
const WATER:SeaLook={speed:104,swell:.2,dense:1.1,spread:1,pace:.8,quiet:.3,flow:5,depth:32,caustic:.17,clear:.55,sky:[.34,.52,.54]};

function arena(r:Renderer,b:MirageBattle) {
  const {sea,w}=b, t=w.t;
  lamps.length=0;
  const add=(l:ArenaLamp)=>{ if(lamps.length<8) lamps.push(l); };
  // 灯就是场上看得见的灯：珠子、船灯、蜃嘴里的光。假的不发光，也照不出影子。
  if(b.jet) add({x:b.jet.x,y:b.jet.y,radius:1200,color:[1.2,1.9,1.9],angle:b.jet.angle,spread:.13+.05*b.jet.load});
  // 壳裂开的那一刻，天光从上往下灌。
  if(b.sky>.01) for(const x of [180,450,720]) add({x,y:-60,radius:1500,color:[.95*b.sky,.62*b.sky,.24*b.sky],angle:PI/2+(450-x)*.0006,spread:.42});
  const p0=sea.pearl;
  if(p0) add({x:p0.x,y:p0.y,radius:p0.state==='fly'?420:290,color:p0.state==='fly'?[1.7,1.75,1.5]:[.62,.7,.66]});
  if(b.glare>.02) add({x:b.x,y:b.y+70,radius:330,color:[.7*b.glare,1.2*b.glare,1.25*b.glare]});
  for(const s of sea.props) if(s.kind==='boat' && s.lit>.05) {
    const k=s.lit*s.size*(s.state==='rise'?.5:1);
    add({x:s.x,y:s.y+10,radius:270,color:[1.05*k,.66*k,.24*k]});
  }
  const rings=sea.ripples.map(p=>({x:p.x,y:p.y,r:16+150*(t-p.at),power:p.power*(1.15-.6*b.dawn)*(1-(t-p.at)/1.5)})).filter(p=>p.power>.04).slice(-8);
  const [a0,a1,a2]=b.mood, dim=1-b.dusk;
  r.arena={image:LAGOON,next:HARBOR,mix:b.dawn,t,opacity:b.veil,ambient:[a0*(1-.42*b.dusk),a1*(1-.36*b.dusk),a2*(1-.2*b.dusk)],water:.9,sea:WATER,billow:5,
    fog:b.haze,fogColor:[mix(.72,.86,b.dawn),mix(.88,.94,b.dawn),mix(.9,.86,b.dawn)],windX:9,windY:-5,lamps,rings,
    blockers:sea.solid.slice(0,12)};
  // 朱雀是真的，它也有倒影。整场都摆在玩家自己脚下。
  const p=w.player;
  if(p.alive && dim>0) (r.water.enabled ? r.mirror : r.ground).push(p.sprite,p.x,p.y+92,0,.94,-.8,1,0,0,.55,.9,.95,.36*b.veil,{sway:9,speed:4.4,weight:[0,1]});
}

/** 立在水里的东西：挡着浪，水贴着根一涨一落，往外推出一圈圈细浪。 */
function footing(r:Renderer,x:number,y:number,rx:number,ry:number,t:number,power:number,solid=true) {
  const s=r.water;
  if(power<=.02) return;
  if(solid) s.stone(x,y,rx*.62,ry*.6);
  s.press(x,y,rx*.95,ry*1.1,0,62*power*Math.sin(t*14+x*.02),1.9*power);
}
/** 显卡水面要知道的动静。 */
function stir(r:Renderer,b:MirageBattle) {
  const {sea,w}=b, t=w.t, s=r.water;
  if(!s.live) return;
  // 真楼把水推开，根下一圈白沫；假楼底下水面一点不动。
  for(const k of sea.towers) if(k.real) { const up=sea.grown(k); footing(r,k.x,k.y+98,102,30,t,up); if(k.shot) s.hull(k,k.x,k.y+98,96,30,0,7,1.4); }
  for(const p of sea.props) {
    if(p.kind==='coral') footing(r,p.x,p.y+90,100,30,t,p.state==='rise'?smooth((t-p.at)/.95):p.state==='sink'?0:.8);
    else if(p.state!=='sink') s.hull(p,p.x,p.y+66*p.size,104*p.size,24*p.size,0,p.state==='rise'?9:5,.5);
  }
  if(sea.clam) footing(r,sea.clam.x,sea.clam.y+58,112,32,t,.6*sea.grown(sea.clam));
  const p=sea.pearl;
  if(p && p.state!=='held' && p.state!=='nest') {
    const y=p.y+34+p.z*.5;
    s.hull(p,p.x,y,42,18,0,6,.4);
    s.press(p.x,y,40,17,0,110*Math.sin(t*14),.3);
  }
  // 浪头的位置就是判定的位置，水在它前后真的隆起来。
  for(const v of sea.waves) {
    const rise=smooth((t-v.at)/.5)*v.power;
    for(let i=0;i<19;i++) { const x=i*50, h=rise*sea.lee(v,x); if(h>.05) s.press(x,v.y+8,88,24,0,-34*h,1.3*h); }
  }
  if(b.placed && b.show>.3) for(let k=1;k<LINKS;k+=4) { const q=b.eel.at(k); if(q.depth<.6) s.press(q.x,q.y+30,q.wide*.5,q.wide*.4,0,16*(1-q.depth)*Math.sin(t*5-k)); }
}

/** 贴着水面的一圈细浪。 */
function hoop(r:Renderer,x:number,y:number,rx:number,ry:number,wide:number,alpha:number,c:RGB=[1.1,1.35,1.3]) {
  const m=r.relief;
  m.pose(x,y,0,1,c,alpha,0);
  m.grid(r.atlas.get('boss-mirage-band'),0,28,1,(u,v)=>{
    const a=u*TAU, k=(v-.5)*wide;
    m.point(.5,v,Math.cos(a)*(rx+k),Math.sin(a)*(ry+k*.55),0,.12,.2,.2);
  });
}
/** 从正面看过去的浪：越宽越暗的影子垫在底下。 */
function shade(r:Renderer,x:number,y:number,w:number,h:number,alpha:number) {
  const m=r.relief;
  m.pose(x,y,0,1,[.01,.08,.1],alpha,0);
  m.grid(r.atlas.get('boss-mirage-soft'),0,1,1,(u,v)=>m.point(u,v,(u-.5)*w,(v-.5)*h,0));
}

/**
 * 倒影：同一张图上下翻过来，画在水线以下，一行行跟着水波左右错开。
 * line 是水线，full 是物件原来有多高。
 */
function mirror(r:Renderer,id:string,x:number,line:number,wide:number,full:number,t:number,alpha:number,o:{squash?:number;tint?:RGB;glow?:number;mirrorX?:boolean;stir?:number}={}) {
  const m=r.relief, rows=18, g=o.glow??0, stir=1+(o.stir??0);
  m.pose(x,line,0,1,o.tint??[.78,1.05,1.06],alpha,0);
  m.grid(r.atlas.get(id),0,2,rows,(u,v)=>{
    const deep=v*full*(o.squash??.82);
    const wave=(Math.sin(v*17-t*5.2)*4.6+Math.sin(v*41+t*7.4)*2.6)*(.35+v)*stir;
    m.point(o.mirrorX?1-u:u,1-v,(u-.5)*wide+wave,deep,0,g,g*.78,g*.42,0,0,1-.2*v);
  });
}

// ---------------------------------------------------------------- 水上的东西

function pearlMirror(r:Renderer,b:MirageBattle,p:Pearl) {
  const t=b.w.t, fast=Math.min(1,Math.hypot(p.vx,p.vy)/500)+(p.arc?.5:0), line=p.y+30+p.z*.5, nest=p.state==='nest';
  // 真珠动，倒影就跟着动，水纹一圈圈荡开。
  if(!r.water.enabled) for(let i=0;i<3;i++) {
    const k=(t*.55+i/3)%1;
    hoop(r,p.x,line+4,44+92*k,(44+92*k)*.36,9,.8*(1-k)*(.62+.5*fast)*(nest?.35:1));
  }
  if(!nest) mirror(r,'boss-mirage-pearl',p.x,line+2,114,130,t,.92,{squash:.9,tint:[1.05,1.12,1.02],glow:.13,stir:.5+fast});
}
function pearl(r:Renderer,b:MirageBattle,p:Pearl) {
  const m=r.relief, t=b.w.t, R=p.state==='held'?38+8*smooth(b.grip):48, lit=b.eyed===p?.32:0, hot=p.state==='fly'?.5:0;
  if(b.dawn>.5 && p.state!=='held') shade(r,p.x,p.y+12,150,130,.4);
  m.pose(p.x,p.y-p.z*.4,0,1,[1.04+.12*b.dawn,1.02+.12*b.dawn,1+.12*b.dawn],1,.06*lit);
  m.grid(r.atlas.get('boss-mirage-pearl'),0,10,10,(u,v)=>{
    const x=u*2-1, y=v*2-1, d=Math.min(1,x*x+y*y), z=Math.sqrt(1-d), g=lit+hot*z+.05;
    m.point(u,v,x*R*1.12,y*R*1.12,z*42+30,g*.8,g*.95,g*.9);
  });
  if(p.state==='fly') {
    const a=Math.atan2(p.vy,p.vx);
    for(const s of [-1,1]) r.ribbonMid.line(p.x-Math.cos(a+s*.24)*190,p.y-Math.sin(a+s*.24)*190,p.x,p.y,16,RS.Trail,.7,1.3,1.35,.8);
  }
  if(lit) hoop(r,p.x,p.y-p.z*.4,62+3*Math.sin(t*12),62+3*Math.sin(t*12),10,.8,[1.5,1.4,.9]);
}

function boat(r:Renderer,b:MirageBattle,s:Prop) {
  const m=r.relief, t=b.w.t, W=236*s.size, H=144*s.size, bob=5*Math.sin(t*1.6+s.seed), age=t-s.at;
  const flipX=s.x>450;
  if(s.state==='rise') {
    // 从水底顶上来：船身先是水下一团暗影，破水的时候整条仰着，再落平。
    const k=smooth(age/.95), line=s.y+H*.44, heave=Math.sin(k*PI);
    shade(r,s.x,line,W*(.7+.5*k),H*(.9-.3*k),.6*k);
    hoop(r,s.x,line,(120+170*k)*s.size,(40+60*k)*s.size,20,.9*(1-k));
    m.pose(s.x,line-34*heave*s.size,(flipX?1:-1)*.3*heave,.8+.2*k+.1*heave,tone(1-k,[1.1,1.06,.96]),Math.min(1,k*2.4),.1*heave);
    m.grid(r.atlas.get('boss-mirage-boat'),0,8,8,(u,v)=>m.point(flipX?1-u:u,v,(u-.5)*W,(v-1)*H+(1-k)*H*.4,26*Math.sin(u*PI)+20,.12*heave,.1*heave,.05*heave));
    return;
  }
  const down=s.state==='sink'?smooth(age/.9):0, y=s.y+bob+H*.44+40*down, press=s.state==='prop'?.88+.02*Math.sin(t*40):1, a=1-down;
  if(s.state!=='caged') { shade(r,s.x,y+2,W*1.2,H*.7,(.5+.2*b.dawn)*a); shade(r,s.x+14,y-H*.42,W*.95,H*1.2,(.2+.16*b.dawn)*a); }
  if(!r.water.enabled) hoop(r,s.x,y+4,(122+5*Math.sin(t*2))*s.size,26*s.size,10,.5*a);
  mirror(r,'boss-mirage-boat',s.x,y+2,W,H,t,.62*a,{squash:.72,glow:.05*s.lit,mirrorX:flipX});
  const lit=b.eyed===s?.2:0;
  m.pose(s.x,s.y+bob+30*down,.03*Math.sin(t*1.3+s.seed)+.0004*s.vx,1,tone(down,s.lit>.5?[1.06+.16*b.dawn,1.02+.16*b.dawn,.98+.14*b.dawn]:[.72,.82,.86]),a,.05*lit);
  m.grid(r.atlas.get('boss-mirage-boat'),0,8,6,(u,v)=>{
    const lean=(1-v)*(1-v)*9*Math.sin(t*1.9+s.seed);
    // 船头船尾挂的灯，点着了才亮。
    const lamp=v>.45&&v<.95&&(u<.09||u>.91)?.9*s.lit:0, cabin=Math.exp(-(((u-.5)/.2)**2)-((v-.72)/.14)**2)*.3*s.lit, g=lit+lamp+cabin;
    m.point(flipX?1-u:u,v,(u-.5)*W+lean,(v-.5)*H*press,26*Math.sin(u*PI)+40*(1-v),g,g*.62,g*.2);
  });
}

/** 珊瑚石柱：一根粗主干从礁石堆里长出来，越往上越鼓，顶上一圈短粗的枝头，看得出能顶住东西。 */
const BRANCH=[ // 从多高、偏多少分出来，方向、长、粗、弯
  [.95,-2,.0,38,29,0],[.93,-25,-.36,46,24,.15],[.92,24,.4,40,24,-.15],[.8,-31,-.8,34,17,.4],[.86,33,.85,36,18,-.4],
  [.3,-30,-.95,84,17,.72],[.12,30,.85,44,15,-.6],[.58,31,.75,30,13,-.3],[.02,-34,-.8,36,14,.5],
] as const;
/** 根上的礁石：左右、上下、半宽、半高。后面的先画。 */
const ROCKS=[[-8,-24,52,36],[-58,-8,36,28],[56,-10,40,30],[-28,8,42,28],[30,10,46,27],[-78,10,20,15],[80,10,18,13]] as const;
function coral(r:Renderer,b:MirageBattle,s:Prop,below:boolean) {
  const m=r.relief, t=b.w.t, age=t-s.at, k=s.state==='rise'?smooth(age/.95):s.state==='sink'?1-smooth(age/.9):1, foot=s.y+82, skin=r.atlas.get('boss-mirage-coral');
  if(k<=0) return;
  const press=s.state==='prop'?.94+.012*Math.sin(t*43):1, tilt=.012*Math.sin(t*1.2+s.seed)+.0005*s.vx, lit=b.eyed===s?.2:0, flip=s.seed>PI?-1:1;
  if(below) {
    shade(r,s.x,foot+6,260*k,92*k,.5);
    if(!r.water.enabled) hoop(r,s.x,foot+8,(104+5*Math.sin(t*1.9+s.seed))*k,30,10,.6);
    if(!r.water.enabled) hoop(r,s.x,foot+8,(134+8*Math.sin(t*1.6+s.seed+2))*k,42,8,.28);
  }
  const wob=(d:number)=>(Math.sin(d*.09-t*5)*4.4+Math.sin(d*.21+t*7)*2)*(.3+d/150);
  const twig=(x0:number,y0:number,dir:number,len:number,girth:(v:number)=>number,bend:number,level:number)=>{
    m.grid(skin,0,14,14,(u,v)=>{
      const a=dir+bend*v, x=x0+Math.sin(dir+bend*v*.5)*len*v, y=y0-Math.cos(dir+bend*v*.5)*len*v, w=girth(v), h=(u-.5)*PI*.98;
      const X=x+Math.cos(a)*Math.sin(h)*w, Y=y+Math.sin(a)*Math.sin(h)*w, tip=level===1?smooth((v-.5)*2.6)*.15:0;
      if(below) { const d=-Y*.62; m.point(u,v,X+wob(d),d,0,0,0,0,0,0,.9); }
      else m.point(u,v,X,Y*press,Math.cos(h)*w+18+level*4,lit+tip,lit*.9+tip*.8,lit*.6+tip*.66,0,0,.66+.36*v);
    });
  };
  const body=(tint:RGB,alpha:number)=>m.pose(s.x,foot+(1-k)*60,tilt,(.72+.28*k)*s.size,tint,alpha*Math.min(1,k*1.6),.05*lit);
  // 礁石是一块块圆墩墩的石头，青黑底子，顶上落着天光。
  const rock=(i:number)=>{
    const [x,y,w,h]=ROCKS[i];
    m.grid(r.atlas.get('boss-mirage-band'),0,14,8,(u,v)=>{
      const a=u*TAU, q=Math.sin(v*PI*.5), lump=1+.13*Math.sin(a*3+i*2.1+s.seed)+.08*Math.sin(a*5+i), X=x*flip+Math.cos(a)*w*q*lump, Y=y+Math.sin(a)*h*q*lump;
      if(below) { const d=Math.max(0,-Y*.5+8); m.point(.5,.5,X+wob(d),d,0,0,0,0,0,0,.8); }
      else m.point(.5,.5,X,Y,Math.cos(v*PI*.5)*h*1.3+10+i*5,0,0,0,0,0,.62+.5*(1-q)-.12*Math.sin(a)*q+.07*Math.sin(a*7+v*9+i));
    });
  };
  const trunk=()=>twig(0,-8,-.03*flip,126,v=>42-9*Math.sin(v*PI*.8)+7*smooth((v-.6)*3)+2.4*Math.sin(v*21+s.seed),.06*flip,2);
  const twigs=(from:number,to:number)=>{ for(let i=from;i<to;i++) { const [h,side,dir,len,fat,bend]=BRANCH[i]; twig(flip*side,-8-126*h,dir*flip,len,v=>fat*(1-.2*v)*(1+.1*Math.sin(v*11+i))*Math.sqrt(Math.max(0,1-Math.pow(v,6))),bend*flip,1); } };
  const stone:RGB=below?[.2,.34,.36]:tone((1-k)*.8,[.27,.42,.45]), alpha=below?.6:1;
  body(stone,alpha); for(let i=0;i<3;i++) rock(i);
  body(below?[.62,.62,.66]:tone((1-k)*.8,[1.04,1,1]),alpha);
  twigs(5,9); trunk(); twigs(0,5);
  body(stone,alpha); for(let i=3;i<ROCKS.length;i++) rock(i);
}

function tower(r:Renderer,b:MirageBattle,k:Tower,below:boolean) {
  const m=r.relief, t=b.w.t, up=b.sea.grown(k), W=226, H=246;
  if(up<=0) return;
  const gone=t>=k.goneAt, foot=k.y+92, quake=Math.max(0,1-(t-k.hitAt)*5);
  if(below) {
    if(!k.real) return;
    if(!r.water.enabled) hoop(r,k.x,foot+6,104+6*Math.sin(t*1.7+k.seed),30,11,.55*up);
    if(!r.water.enabled) hoop(r,k.x,foot+6,140+10*Math.sin(t*1.7+k.seed+2),44,9,.3*up);
    mirror(r,'boss-mirage-tower',k.x,foot-6,W,H,t,.72*up,{squash:.66*up,glow:.03,stir:quake+(k.shot?.8:0)});
    return;
  }
  const lit=b.eyed===k?.16:0, tilt=k.shot?.14*Math.sign(k.shot.vx)*Math.min(1,(t-k.shot.at)*4):.012*Math.sin(t*1.1+k.seed);
  if(k.real) {
    // 从水里顶上来，下半截被水盖着。
    m.pose(k.x+quake*3*Math.sin(t*70),foot,tilt,1,[1.04,1.02,1],1,.05*lit+.03*quake);
    m.grid(r.atlas.get('boss-mirage-tower'),0,8,10,(u,v)=>{
      const cut=v*up;
      m.point(u,cut,(u-.5)*W,(cut-1+(1-up))*H,54*Math.sin(u*PI)*(1-.4*v),lit,lit*.9,lit*.6);
    });
    return;
  }
  // 假楼像蒸汽：每一行都在微微横着错开，散的时候越错越远。
  const loose=gone?1-up:1-smooth((t-k.at)/.9), amp=2.2+90*loose+22*quake;
  m.pose(k.x,foot-30*loose,tilt,1,[.98,1,1.07],.9*up,.05*lit);
  m.grid(r.atlas.get('boss-mirage-tower'),0,4,22,(u,v)=>{
    m.point(u,v,(u-.5)*W*(1+.3*loose)+amp*Math.sin(v*23+t*6+k.seed),(v-1)*H,54*Math.sin(u*PI)*(1-.4*v),lit,lit*.9,lit*.6);
  });
}

/** 放珠子的贝。底片平放，盖子立在珠子背后；它护着的时候盖子扣下来。 */
function clam(r:Renderer,b:MirageBattle,c:Clam) {
  const m=r.relief, up=b.sea.grown(c), W=216, t=b.w.t;
  if(up<=0) return;
  const y=c.y+52+(1-up)*60+2*Math.sin(t*1.5);
  shade(r,c.x,y+4,W*1.25,96,.4*up);
  if(!r.water.enabled) hoop(r,c.x,y+6,W*.54,32,9,.45*up);
  const half=(id:string,phi:number,lift:number)=>{
    m.pose(c.x,y,0,.8+.2*up,[1.02,1,1],up,0);
    m.grid(r.atlas.get(id),0,14,8,(u,v)=>{
      const s=v*W*.64, dome=22*Math.sin(PI*v)*Math.sin(PI*u)+lift;
      m.point(u,v,(u-.5)*W*(1+.12*Math.sin(phi)),-W*.36+s*Math.cos(phi)-dome*Math.sin(phi),s*Math.sin(phi)*.8+dome*Math.cos(phi));
    });
  };
  // 贝的倒影在水线以下，压得扁扁的。
  mirror(r,'boss-mirage-valve',c.x,y+34,W*1.02,W*.6,t,.5*up,{squash:.5,stir:.2});
  half('boss-mirage-valve',.25,0);
  const open=c.lid*2.05;
  if(open>1.2) { half('boss-mirage-valve',open,0); return; }
  return ()=>half('boss-mirage-back',open,20);
}

// ---------------------------------------------------------------- 长身

const FINS=[3,9,15];
function fin(r:Renderer,e:Eel,k:number,side:number,size:number,t:number,depth:number,alpha:number,tint:RGB) {
  const m=r.relief, b=e.at(k), lag=Math.sin(e.phase(k)-1.1), fold=.55+.45*(1-e.haste);
  // 取贝壳正中那一瓣当鳍，根在背上，边缘拖在水里。
  const tx=b.ny*-1, ty=b.nx;
  m.pose(0,0,0,1,tint,alpha*.9,0);
  m.grid(r.atlas.get('boss-mirage-back'),0,5,8,(u,v)=>{
    const spread=(u-.5)*size*.62*(.3+v), out=b.wide*.3+v*size*fold, back=v*v*size*(.95-.4*fold)+v*18*lag;
    const wave=v*v*13*Math.sin(t*3.1+k-v*3+side);
    const x=b.x+side*b.nx*(out+wave*.4)-tx*(back*-1)+tx*spread, y=b.y+side*b.ny*(out+wave*.4)+ty*back+ty*spread;
    m.point(.434+u*.132,.3+v*.7,x,y,-20-26*v+10*lag*v,.02,.05,.05,0,0,1);
  });
}

function hide(r:Renderer,e:Eel,t:number,o:Look) {
  const m=r.relief, mane=r.atlas.get('boss-mirage-mane'), part=2;
  for(let i=LINKS/part-1;i>=0;i--) {
    const mid=e.at((i+.5)*part), d=clamp01(mid.depth), tail=smooth((LINKS-(i+.5)*part)/3);
    if(d>.985 && !o.ghost) continue;
    m.pose(0,0,0,1,tone(d*.85,o.tint),o.alpha*(1-.55*d)*(.55+.45*tail),0);
    m.grid(mane,0,8,5,(u,v)=>{
      const s=(i+v)*part, b=e.at(s), a=(u-.5)*PI*.94, half=b.wide*.5*(1-.2*d);
      const row=(i%3+v)/3, x=Math.sin(a)*half, z=Math.cos(a)*half*.82-s*1.6-34*d;
      const ripple=(d>.05?5*d*Math.sin(s*2.3+t*6):0)+(o.ghost?(3+20*o.pierced)*Math.sin(s*3.1+t*13):0), g=o.nape*Math.exp(-(((s-2.4)/1.7)**2))*Math.pow(Math.cos(a),3)*(.8+.2*Math.sin(t*14));
      m.point(u,row,b.x+b.nx*(x+ripple),b.y+b.ny*(x+ripple),z,g*1.9,g*1.3,g*.5,0,0,.86+.14*Math.cos(a));
    });
  }
}

/** nape 是后颈露出来几成，pierced 是假身被弹穿过去晃得多厉害。 */
interface Look { alpha:number; tint:RGB; glow:number; ghost:boolean; nape:number; pierced:number }
/** 头是一张有起伏的脸：鼻吻最高，鬃毛往后倒。转头、低头都真的绕脖子转，鬃和须拖在后面。 */
function face(r:Renderer,p:Pose,t:number,o:{alpha:number;tint:RGB;glow:number;pierced?:number}) {
  const m=r.relief, W=340, H=290, cy=Math.cos(p.yaw), sy=Math.sin(p.yaw), cp=Math.cos(p.pitch), sp=Math.sin(p.pitch), d=clamp01(p.depth);
  const swing=(vx:number,vy:number)=>{ const c=Math.cos(p.angle), s=Math.sin(p.angle); return [vx*c+vy*s,-vx*s+vy*c]; };
  const [lx,ly]=swing(p.vx,p.vy);
  m.pose(p.x,p.y,p.angle,p.scale*(1-.2*d),tone(d*.85,o.tint),o.alpha*(1-.5*d),p.flash);
  const calm=clamp01(p.calm);
  if(calm>.004) m.project(r.atlas.get('boss-mirage-calm'),0,calm);
  m.grid(r.atlas.get('boss-mirage-spirit'),0,20,20,(u,v)=>{
    const fx=(u-.5)/.27, fy=(v-.66)/.36, out=Math.hypot(fx,fy);
    // 角是硬的，只有鬃毛和胡须在水里飘。
    const horn=smooth((.5-v)*8)*smooth((Math.abs(u-.5)-.06)*14)*smooth((.42-Math.abs(u-.5))*14);
    const hair=smooth((out-.95)*1.5)*(1-.82*horn);
    let x=(u-.5)*W, y=(v-.6)*H;
    let z=86*Math.max(0,1-out*out)+52*Math.exp(-(((u-.5)/.1)**2)-((v-.79)/.1)**2)-26*Math.max(0,out-1)+30*horn;
    const beat=t*2.7+out*2.2;
    x+=hair*(7*Math.sin(beat+v*7)*(1+p.fright)-lx*.034);
    y+=hair*(6*Math.sin(beat*1.13+u*9)-ly*.034);
    if(o.pierced!==undefined) x+=(2.5+22*o.pierced)*Math.sin(v*19+t*13);
    // 下巴往下掉，嘴里的红露出来。
    const jaw=smooth((v-.835)/.06)*smooth((.21-Math.abs(u-.5))*9);
    y+=jaw*p.gape*(1-calm)*46; z-=jaw*p.gape*24;
    y-=smooth((.83-v)*3)*p.gape*7;
    const mouth=Math.exp(-(((u-.5)/.075)**2)-((v-.865)/.05)**2)*p.gape*o.glow;
    const eye=(Math.exp(-(((u-.41)/.032)**2)-((v-.63)/.026)**2)+Math.exp(-(((u-.59)/.032)**2)-((v-.63)/.026)**2))*(.25+.9*o.glow)*(1-calm);
    const X=x*cy+z*sy, Z=z*cy-x*sy, Y=y*cp-Z*sp, Q=Z*cp+y*sp;
    m.point(u,v,X,Y,Q+70,mouth*1.2+eye*.25,mouth*2+eye*1.1,mouth*2+eye*1.05,u,v,1);
  });
}
export interface Pose { x:number;y:number;vx:number;vy:number;angle:number;yaw:number;pitch:number;scale:number;depth:number;gape:number;calm:number;fright:number;flash:number }

function spiritMirror(r:Renderer,e:Eel,p:Pose,t:number,alpha:number) {
  if(alpha<=.01) return;
  const m=r.relief, off=150*p.scale;
  // 长身的倒影是水里一条暗一点、碎一点的影子，头的倒影整个翻过来。
  for(let i=0;i<13;i++) {
    const mid=e.at(i*2+1);
    m.pose(0,off*(1-.7*mid.depth),0,1,[.42,.82,.86],alpha*.62*(1-mid.depth),0);
    m.grid(r.atlas.get('boss-mirage-mane'),0,2,4,(u,v)=>{
      const s=(i+v)*2, b=e.at(s), x=(u-.5)*b.wide*.86, wave=6*Math.sin(s*2.7-t*6)+3*Math.sin(s*5.1+t*8);
      m.point(u,(i%3+v)/3,b.x+b.nx*x+wave,b.y+b.ny*x*.8,0,0,0,0,0,0,.9);
    });
  }
  mirror(r,'boss-mirage-spirit',p.x,p.y+96*p.scale,300*p.scale,256*p.scale,t,alpha*(1-p.depth),{squash:.72,tint:[.62,.95,.98],stir:.4});
}

function spirit(r:Renderer,e:Eel,p:Pose,t:number,o:Look) {
  // 鳍在身子底下，先画。
  for(const k of FINS) for(const s of [-1,1]) {
    const d=clamp01(e.at(k).depth);
    fin(r,e,k,s,(142-k*4)*p.scale,t,d,o.alpha*(1-.6*d),tone(d*.85,o.tint));
  }
  const td=clamp01(e.at(LINKS).depth);
  for(const [s,z] of [[-1,150],[1,150],[-.25,190],[.25,190]] as const) tail(r,e,s,z*p.scale,t,o.alpha*(1-.6*td),tone(td*.85,o.tint));
  hide(r,e,t,o);
  face(r,p,t,o.ghost?o:{alpha:o.alpha,tint:o.tint,glow:o.glow});
}
function tail(r:Renderer,e:Eel,side:number,size:number,t:number,alpha:number,tint:RGB) {
  const m=r.relief, b=e.at(LINKS-.8), a=e.at(LINKS-3), l=Math.hypot(b.x-a.x,b.y-a.y)||1, tx=(b.x-a.x)/l, ty=(b.y-a.y)/l;
  const sway=.35*Math.sin(e.phase(LINKS)-.8), dir=Math.atan2(ty,tx)+side*.62+sway, cx=Math.cos(dir), sy=Math.sin(dir);
  m.pose(b.x,b.y,0,1,tint,alpha*.88,0);
  m.grid(r.atlas.get('boss-mirage-back'),0,4,8,(u,v)=>{
    const s=(u-.5)*size*.4*(.16+v), d=v*size, w=v*v*16*Math.sin(t*3.4-v*4+side*2);
    m.point(.434+u*.132,.3+v*.7,cx*d-sy*(s+w),sy*d+cx*(s+w),-60-20*v,.02,.05,.05);
  });
}

// ---------------------------------------------------------------- 前爪

/** 爪子比身子青一些，扣在白珠子上才分得出来。 */
const CLAW:RGB=[.68,.98,.95];
/** 一段圆管，sprite 顺着管子贴。path 给出 v 处的中心、高度和半径。 */
function tube(r:Renderer,id:string,rows:number,path:(v:number)=>readonly [number,number,number,number],span:[number,number,number,number],shade=1) {
  const m=r.relief;
  m.grid(r.atlas.get(id),0,6,rows,(u,v)=>{
    const [x,y,z,w]=path(v), a=path(Math.max(0,v-.04)), c=path(Math.min(1,v+.04)), l=Math.hypot(c[0]-a[0],c[1]-a[1])||1, h=(u-.5)*PI*.98, nx=-(c[1]-a[1])/l, ny=(c[0]-a[0])/l;
    m.point(span[0]+(span[1]-span[0])*u,span[2]+(span[3]-span[2])*v,x+nx*Math.sin(h)*w,y+ny*Math.sin(h)*w,z+Math.cos(h)*w,0,0,0,0,0,shade*(.8+.25*Math.cos(h)));
  });
}
/** 平时两只前爪收在身子两侧往后拖着；护珠的时候伸出来，四根指头扣在珠子上。 */
function wrist(b:MirageBattle,side:number) {
  const e=b.eel, p=b.sea.pearl, g=smooth(b.grip), s=b.pose.scale, a=e.at(6.2), sway=9*Math.sin(b.w.t*2.6+side);
  const rx=a.x+side*a.nx*(a.wide*.5+34*s)+sway, ry=a.y+side*a.ny*(a.wide*.5+34*s), pull=1-.1*b.squeeze;
  // 身子的右边不一定是屏幕的右边，伸手时按屏幕左右分。
  const way=b.eel.at(2.4).nx*side>=0?1:-1;
  return {way,g,x:p?mix(rx,p.x+way*58*pull,g):rx,y:p?mix(ry,p.y-p.z*.4-16,g):ry,rx,ry};
}
function arms(r:Renderer,b:MirageBattle) {
  const e=b.eel, s=b.pose.scale, d=clamp01(e.at(4).depth);
  if(d>.95) return;
  for(const side of [-1,1]) {
    const w=wrist(b,side), a=e.at(2.6), x0=a.x+side*a.nx*a.wide*.3, y0=a.y+side*a.ny*a.wide*.3, dx=w.x-x0, dy=w.y-y0, l=Math.hypot(dx,dy)||1;
    // 胳膊肘往外拐。
    const out=mix(34,Math.max(46,150-l*.2),w.g)*s, bend=w.way*Math.sign(dy||1), ex=(x0+w.x)/2+dy/l*out*bend, ey=(y0+w.y)/2-dx/l*out*bend;
    r.relief.pose(0,0,0,1,tone(d*.85,CLAW),b.show*(1-.5*d),.12*b.squeeze);
    tube(r,'boss-mirage-mane',12,v=>[mix(mix(x0,ex,v),mix(ex,w.x,v),v),mix(mix(y0,ey,v),mix(ey,w.y,v),v),30*w.g-20,(31-13*v+3*Math.sin(v*PI*2))*s],[.03,.3,0,.55]);
  }
}
function claws(r:Renderer,b:MirageBattle) {
  const p=b.sea.pearl, s=b.pose.scale, t=b.w.t, d=clamp01(b.eel.at(5).depth), m=r.relief;
  if(d>.95) return;
  for(const side of [-1,1]) {
    const w=wrist(b,side), back=b.eel.at(8.5), away=Math.atan2(back.y-w.ry,back.x-w.rx);
    const px=p?p.x:0, py=p?p.y-p.z*.4:0, tight=1-.16*b.squeeze, alpha=b.show*(1-.5*d);
    for(let i=0;i<3;i++) {
      // 三根指头从外侧绕过珠子的正面，指尖收到珠子当中。
      const f=i-1, ra=away+f*.42*side, rl=(34+4*Math.sin(t*3+i))*s;
      const tx=mix(w.x+Math.cos(ra)*rl,px+w.way*(9+6*Math.abs(f))*tight,w.g), ty=mix(w.y+Math.sin(ra)*rl,py+f*27*tight+7,w.g);
      const kx=mix((w.x+tx)/2,px+w.way*60,w.g), ky=mix((w.y+ty)/2,py+f*52+4,w.g), high=mix(10,112,w.g);
      const at=(v:number,w0:number,w1:number):[number,number,number,number]=>[mix(mix(w.x,kx,v),mix(kx,tx,v),v),mix(mix(w.y,ky,v),mix(ky,ty,v),v),high*Math.sin(v*PI*.62)+24*w.g,mix(w0,w1,v)*s];
      const talon=(v:number)=>10*(1-Math.pow(v,1.5))+.5;
      // 先垫一道深色的边，指头和珠子才分得开。
      m.pose(0,3,0,1,[.05,.13,.17],alpha*.6,0);
      tube(r,'boss-mirage-band',9,v=>{ const w0=v<.5?16-4*v:talon((v-.5)*2)*1.1+3.4, q=at(v,w0,w0); return [q[0],q[1],q[2]-26,q[3]]; },[.5,.5,.5,.5],1);
      m.pose(0,0,0,1,tone(d*.85,CLAW),alpha,.2*b.squeeze);
      tube(r,'boss-mirage-mane',5,v=>at(v*.56,13,9),[.05,.25,0,.2]);
      m.pose(0,0,0,1,tone(d*.85,[.98,.56,.13]),alpha,.3*b.squeeze);
      tube(r,'boss-mirage-band',7,v=>at(.5+v*.5,talon(v),talon(v)),[.5,.5,.5,.5],1.05);
    }
    // 手背一块圆鼓的掌。
    m.pose(w.x,w.y,0,s,tone(d*.85,CLAW),alpha,.12*b.squeeze);
    m.grid(r.atlas.get('boss-mirage-mane'),0,8,5,(u,v)=>{ const a=u*TAU, q=Math.sin(v*PI*.5)*19; m.point(.16+.12*Math.cos(a)*v,.14+.07*Math.sin(a)*v,Math.cos(a)*q,Math.sin(a)*q*1.1,Math.cos(v*PI*.5)*20+40*w.g,0,0,0,0,0,1.02); });
  }
}

// ---------------------------------------------------------------- 巨壳

function shells(r:Renderer,b:MirageBattle,over:boolean) {
  const m=r.relief, {phi,w}=b;
  if(phi>1.36 || over!==(phi<.72)) return;
  const t=w.t, shake=b.strain*3.4*Math.sin(t*57);
  for(const side of [1,-1]) {
    // 壳唇压在水上的影子先落下来。
    m.pose(0,0,0,1,[.01,.07,.1],.5*smooth((1.3-phi)*3),0);
    m.grid(r.atlas.get('boss-mirage-band'),0,24,2,(u,v)=>{
      const [x,y]=onShell(.1+.8*u,.99,phi,side);
      m.point(.5,.5+v*.5,x,y+side*(v-.15)*(64+70*phi),0);
    });
    m.pose(0,0,0,1,[1.02,1,1],1,.05*b.strain);
    m.grid(r.atlas.get('boss-mirage-valve'),0,40,22,(u,v)=>{
      const [x,y,z]=onShell(u,v,phi,side), glow=b.crack*smooth((v-.55)*3)*.05;
      // 铰链那头背光，越靠唇越亮。
      m.point(u,v,x+shake*v,y,z,glow,glow*1.2,glow*1.2,0,0,.62+.42*v);
    });
    // 裂缝顺着放射棱走，从唇边往铰链爬；爬深了再横着岔出一小截，断到旁边那道棱为止。
    const lines=Math.min(6,b.crack*1.55);
    for(let i=0;i<lines;i++) {
      const grow=Math.min(1,lines-i), q=[3,5,2,4,1,6][i]+(side>0?0:.04), h=(k:number)=>((i*7.13+k*3.71+(side>0?0:1.9))*.6180)%1-.5;
      const path:number[]=[], wide:number[]=[], twig:number[]=[], fine:number[]=[];
      for(let j=0;j<=13;j++) {
        const [u,v]=ray(q+.07*h(j+3)*Math.min(1,j),1-j/13*(.5+.22*h(2))*grow), [x,y]=onShell(u,v,phi,side);
        path.push(x+shake*v,y); wide.push(1-j/14);
      }
      const from=.72+.2*h(9), way=h(5)>0?1:-1;
      if(grow>.5) for(let j=0;j<=5;j++) {
        const [u,v]=ray(q+way*j/5*(grow-.5)*1.7,from+.05*h(j+11)*Math.min(1,j)), [x,y]=onShell(u,v,phi,side);
        twig.push(x+shake*v,y); fine.push(.7*(1-j/6));
      }
      const lay=(k:number,style:number,c:RGB,a:number)=>{ r.ribbonMid.strip(path,wide.map(v=>.6+v*k),style,...c,a); if(twig.length) r.ribbonMid.strip(twig,fine.map(v=>.6+v*k),style,...c,a); };
      lay(4.5,RS.Calligraphy,[.2,.12,.16],.85);
      lay(8+7*b.leak,RS.Glow,[1.2,.94,.52],.22+.16*b.leak);
      lay(1.2+1.4*b.leak,RS.Beam,[1.45,1.25,.85],.7);
      if(b.leak>.3) { const [x,y]=path, lean=(x-450)*.12, s0=lip(x,phi,-side)-lip(x,phi,side); r.ribbonMid.strip([x,y,x+lean*.5,y+s0*.5,x+lean,y+s0],[8,22,40],RS.Glow,1.1,.92,.56,.13*b.leak*grow); }
    }
  }
}

/**
 * 碎壳。每片是一段弧形厚壳：同一块花纹叠五层，露在外头的边就是一层层珍珠质，外沿的金边也跟着叠出厚度。
 * 翻过去看见的是壳背，绿底带棱。
 */
const NACRE:RGB[]=[[.62,.56,.66],[1.12,.98,.84],[.6,.74,.76],[1.1,1.02,1.1]];
function shards(r:Renderer,b:MirageBattle) {
  const age=b.w.t-b.burstAt;
  if(!b.shards.length || age<0) return;
  const m=r.relief, inner=r.atlas.get('boss-mirage-valve'), outer=r.atlas.get('boss-mirage-back');
  const list=b.shards.map(s=>({s,at:fly(s,age)})).filter(o=>age<o.s.land+.6).sort((a,c)=>a.at.z-c.at.z);
  // 快落到水上时，水面先有它的影子。
  for(const {s,at} of list) if(s.heft>.1 && age<s.land) { const w=90+300*s.heft; shade(r,at.x+at.z*.2,at.y+at.z*.3,w,w*.6,.34*Math.exp(-at.z/260)); }
  for(const {s,at} of list) {
    const t=Math.min(age,s.land), sunk=clamp01((age-s.land)/.6), k=smooth(t*3), a=s.tumble*t*k, z=s.spin*t*k;
    const ca=Math.cos(a), sa=Math.sin(a), ax=Math.cos(s.axis), ay=Math.sin(s.axis), cz=Math.cos(z), sz=Math.sin(z), flipped=ca<0, chip=s.heft<.05;
    const big=(1+at.z*.0007)*(1-.12*sunk), nu=chip?1:5, nv=chip?1:6, thick=chip?7:13+13*s.heft, layers=chip?2:s.heft>.3?8:5;
    // 每个点只算一次，叠层时沿壳的厚度方向挪。
    const pts:number[][]=[];
    for(let j=0;j<=nv;j++) for(let i=0;i<=nu;i++) {
      const f=i/nu, g=j/nv, lo=s.r0+jagged(s.jag[0],f), hi=s.r1+jagged(s.jag[1],f), [u,v]=ray(s.q0+(s.q1-s.q0)*f,Math.min(1,lo+(hi-lo)*g)), [x,y,h]=onShell(u,v,b.burstPhi,s.side);
      pts.push([u,v,x-s.x,y-s.y,(h-s.z0)*.5*k+(chip?4:34*(s.q1-s.q0))*Math.sin(f*PI)]);
    }
    const alpha=1-sunk*sunk, hot=Math.max(0,1-age*2.2)*.3;
    for(let n=0;n<layers;n++) {
      const top=n===layers-1, lift=(flipped?-1:1)*(n-(layers-1))*thick/(layers-1), d=lift+(flipped?-thick:0);
      const c=top?(flipped?[1.02,1,1.02] as RGB:[1.05,1.02,1] as RGB):NACRE[n%4];
      m.pose(at.x,at.y,0,big,tone(sunk*.8,c),alpha,0);
      m.grid(top&&flipped?outer:inner,0,nu,nv,(p,q)=>{
        const [u,v,x,y,h0]=pts[Math.round(q*nv)*(nu+1)+Math.round(p*nu)], h=h0+d;
        // 绕 axis 翻 a，再在水平面里转 z。
        const dot=x*ax+y*ay, cx=ay*h, cy=-ax*h, cc=ax*y-ay*x, X=x*ca+cx*sa+ax*dot*(1-ca), Y=y*ca+cy*sa+ay*dot*(1-ca), Z=h*ca+cc*sa;
        m.point(u,v,X*cz-Y*sz,X*sz+Y*cz,Math.min(1000,at.z*.5+Z)+60,hot,hot*.8,hot*.45,0,0,top?1:.86);
      });
    }
  }
}

/** 天光：几道从高处斜下来的光柱，水汽里看得见。 */
function daylight(r:Renderer,b:MirageBattle) {
  if(b.sky<=.01) return;
  const t=b.w.t;
  for(let i=0;i<7;i++) {
    const x=60+i*130+18*Math.sin(t*.4+i*2), lean=(450-x)*.34+90, k=b.sky*(.62+.38*Math.sin(t*.9+i*1.7));
    r.ribbonMid.strip([x-lean*.4,-60,x,420,x+lean*.5,900,x+lean*.7,1250],[26+12*(i%3),58,96,120],RS.Glow,1.25,.86,.42,.3*k);
  }
}

// ---------------------------------------------------------------- 浪、水柱

function waves(r:Renderer,b:MirageBattle) {
  const m=r.relief, {sea,w}=b, t=w.t, n=45;
  for(const v of sea.waves) {
    const rise=smooth((t-v.at)/.5)*v.power, soft=r.atlas.get('boss-mirage-band');
    const tall=(u:number)=>rise*sea.lee(v,u*900);
    // 浪背是深水，浪头卷过来压在前面。
    m.pose(0,0,0,1,[.05,mix(.42,.46,b.dawn),mix(.46,.48,b.dawn)],.94,0);
    m.grid(soft,0,n,6,(u,k)=>{
      const h=tall(u), a=k*2.5, x=u*900, wob=7*Math.sin(x*.021+t*4);
      m.point(.5,.12+.44*k+.2*k*(1-h),x,v.y+wob-96*h*(1-k)*1.15+18*h*Math.sin(a),(20+86*Math.sin(a))*h,.02,.1*h,.1*h,0,0,.7+.7*k);
    });
    const line:number[]=[], wide:number[]=[], foam:number[]=[], thin:number[]=[];
    for(let i=0;i<=n;i++) {
      const u=i/n, h=tall(u), x=u*900, y=v.y+7*Math.sin(x*.021+t*4);
      line.push(x,y+4); wide.push(30*h*(.86+.14*Math.sin(x*.05+t*9)));
      foam.push(x,y+24); thin.push(13*h);
    }
    r.ribbonMid.strip(line,wide,RS.Surf,.25,.85,.85,1);
    r.ribbonMid.strip(foam,thin,RS.Surf,.5,1,1,.75);
  }
}

function jet(r:Renderer,b:MirageBattle) {
  const j=b.jet;
  if(!j) return;
  const t=b.w.t, ex=j.x+Math.cos(j.angle)*j.length, ey=j.y+Math.sin(j.angle)*j.length;
  if(j.load<1) {
    // 蓄水：嘴边一缕细水先指到哪，水柱就从哪开始扫。
    r.ribbonMid.line(j.x,j.y,ex,ey,5+9*j.load,RS.WaterBody,.4,.9,.95,.35+.4*j.load);
    return;
  }
  const n=22, pts:number[]=[], wide:number[]=[];
  for(let i=0;i<=n;i++) {
    const u=i/n, d=u*j.length, s=9*Math.sin(d*.02-t*24)*u;
    pts.push(j.x+Math.cos(j.angle)*d-Math.sin(j.angle)*s,j.y+Math.sin(j.angle)*d+Math.cos(j.angle)*s);
    wide.push((22+20*u)*(1+.08*Math.sin(d*.05-t*31))*j.power);
  }
  r.ribbonMid.strip(pts,wide.map(v=>v*1.9),RS.Glow,.1,.42,.46,.7);
  r.ribbonMid.strip(pts,wide.map(v=>v*1.25),RS.Current,t,.4,.7,.95);
  r.ribbonMid.strip(pts,wide.map(v=>v*.72),RS.Beam,.4,.95,1,.62*j.power);
}

// ---------------------------------------------------------------- 总装

/** 只在水里看得见的倒影。 */
function below(r:Renderer,b:MirageBattle) {
  const {sea}=b, t=b.w.t, p=sea.pearl;
  if(b.placed) spiritMirror(r,b.eel,b.pose,t,.66*b.show*(1-b.tucked));
  for(const k of sea.towers) tower(r,b,k,true);
  for(const s of sea.props) if(s.kind==='coral') coral(r,b,s,true);
  if(r.water.enabled && p && (p.state!=='held' || b.show>.6)) pearlMirror(r,b,p);
}

export function drawMirage(r:Renderer,b:MirageBattle) {
  if(b.veil<=0) return;
  const {sea,w}=b, t=w.t, m=r.relief;
  arena(r,b);
  const wet=r.water.enabled;
  if(wet) { stir(r,b); m.mirror(()=>below(r,b)); }
  // 水纹和倒影全在水里，压在一切实物底下。
  else for(const p of sea.ripples) {
    const k=(t-p.at)/1.5;
    if(k<1) hoop(r,p.x,p.y,24+150*k*p.power,(24+150*k*p.power)*.4,12*(1-k)+3,.6*p.power*(1-k)*(1-k)*b.veil);
  }
  if(!wet) below(r,b);
  const lid=sea.clam && clam(r,b,sea.clam);
  if(!wet && sea.pearl && (sea.pearl.state!=='held' || b.show>.6)) pearlMirror(r,b,sea.pearl);
  for(const p of sea.props) if(p.state==='caged') boat(r,b,p);
  shells(r,b,false);
  waves(r,b);
  const stand=[...sea.towers.map(o=>({y:o.y,draw:()=>tower(r,b,o,false)})),
    ...sea.props.filter(o=>o.state!=='caged' && !(o.state==='prop')).map(o=>({y:o.y,draw:()=>o.kind==='boat'?boat(r,b,o):coral(r,b,o,false)}))].sort((a,c)=>a.y-c.y);
  for(const o of stand) o.draw();
  // 盖子扣着时珠子在盖子底下。
  const resting=sea.pearl?.state==='nest';
  if(sea.pearl && resting) pearl(r,b,sea.pearl);
  if(lid) lid();
  for(const g of b.ghosts) spirit(r,g.eel,g.pose,t,{alpha:.84*g.show,tint:[.9,1.02,1.1],glow:g.glow,ghost:true,nape:0,pierced:g.pierced});
  if(b.placed && b.show>.01) {
    const s=b.pose.scale, d=clamp01(b.pose.depth);
    shade(r,b.x+16,b.y+70,300*s,190*s,.32*(1-d)*b.show);
    for(let k=2;k<LINKS;k+=3) { const q=b.eel.at(k); shade(r,q.x+16,q.y+44,q.wide*2.1,q.wide*1.7,.2*(1-q.depth)*b.show); }
    m.volume(()=>{ arms(r,b); if(resting || b.grip<.05) claws(r,b); });
    m.volume(()=>spirit(r,b.eel,b.pose,t,{alpha:b.show,tint:WHITE,glow:b.glare,ghost:false,nape:b.nape,pierced:0}));
  }
  if(sea.pearl && !resting && (sea.pearl.state!=='held' || b.show>.6)) pearl(r,b,sea.pearl);
  if(b.placed && b.show>.01 && !resting && b.grip>=.05) m.volume(()=>claws(r,b));
  shells(r,b,true);
  shards(r,b);
  // 撑着壳的东西要露在壳唇前面。
  for(const s of sea.props) if(s.state==='prop') { if(s.kind==='boat') boat(r,b,s); else coral(r,b,s,false); }
  if(b.phi<.72 && b.poke) m.volume(()=>face(r,b.pose,t,{alpha:1,tint:[1.1,1,1],glow:b.glare}));
  daylight(r,b);
  jet(r,b);
}

/** 近处的东西：贴着镜头飘过去的水汽。收场时水汽漫上来，把整个水面盖住。 */
export function drawNear(r:Renderer,b:MirageBattle) {
  if(b.haze>.2 && b.veil>0) for(let i=0;i<4;i++) {
    const y=(i*340+b.w.t*(16+i*5))%(PLAY_H+400)-200;
    r.ribbonMid.line(-80,y+60*Math.sin(b.w.t*.2+i),980,y+90*Math.cos(b.w.t*.17+i*2),130,RS.Glow,.11,.14,.14,(b.haze-.2)*.8);
  }
  if(b.steam<=.003) return;
  const m=r.relief, t=b.w.t, k=b.steam;
  // 一团团从两边涌进来，合拢时底下补满；团与团之间深浅不同，盖满以后还看得出雾在翻。
  m.pose(0,0,0,1,[.34,.5,.52],smooth((k-.4)/.5),0);
  m.grid(r.atlas.get('boss-mirage-band'),0,1,1,(u,v)=>m.point(.5,.5,u*900,v*1200,0));
  for(let i=0;i<30;i++) {
    const side=i%2?1:-1, h=(i*.618)%1, y=((i*173)%1400)-100-34*Math.sin(t*.5+i*1.3), size=460+260*h, g=.62+.5*((i*.37)%1);
    const x=450+side*(mix(860,40+330*((i*.271)%1),smooth(k*1.2-.2*h))+40*Math.sin(t*.6+i));
    m.pose(x,y,0,1,[.46*g,.62*g,.62*g],Math.min(1,k*1.6)*.62,0);
    m.grid(r.atlas.get('boss-mirage-soft'),0,1,1,(u,v)=>m.point(u,v,(u-.5)*size*1.5,(v-.5)*size,0));
  }
}

// 鹏的画法：把原画铺到骨架上，还有风、羽刃、云柱、太阳和影子。只读战斗状态，不改。
import type { Renderer } from '../gl/renderer';
import { RS } from '../gl/ribbons';
import { TAU, mix, smooth } from './boss-kit';
import { BODY, DECREE, QUILLS, WING, lens, type PengRig, type Vec3 } from './boss-peng-rig';
import { GUST, type Gale, type Winds } from './boss-peng-wind';

export interface PengLook {
  t:number;
  /** 日光还剩多少，1 是大白天。 */
  day:number;
  alpha?:number;
  /** 受击闪白。 */
  flash?:number;
  /** 令牌裂了几道，和烧得多红。 */
  cracks:number; heat:number;
  /** 令牌断开以后过了几秒，angle 是那一笔的方向。没断就不给。 */
  split?:{ age:number; angle:number };
  /** 减弱动态时把颤动收小。 */
  motion:number;
}

/** 云絮和光晕的图边缘很淡，走自发光通道，颜色才不会发灰。 */
const DARK=[0,0,0] as const;
const at:Vec3={x:0,y:0,z:0}, root:Vec3={x:0,y:0,z:0}, tip:Vec3={x:0,y:0,z:0};

/** 整只鹏，从后往前画。鲲战化鹏的最后一帧也可以直接调它。 */
export function drawPeng(r:Renderer,b:PengRig,o:PengLook) {
  const night=1-o.day, tint=[mix(1,.36,night),mix(1,.42,night),mix(1,.66,night)] as const;
  // 逆光时轮廓镶一道金边。
  const rim=night*1.15, alpha=o.alpha??1, flash=o.flash??0;
  tail(r,b,o,tint,rim,alpha,flash);
  for(const side of [0,1] as const) quills(r,b,side,o,tint,rim,alpha,flash);
  for(const side of [0,1] as const) wing(r,b,side,tint,rim,alpha,flash);
  if(b.claw<.5) talons(r,b,tint,alpha,flash);
  body(r,b,o,tint,rim,alpha,flash);
  if(b.claw>=.5) talons(r,b,tint,alpha,flash);
  decree(r,b,o,alpha);
}

/** 同一副姿势压成影子，落在云面上。 */
export function shadePeng(r:Renderer,b:PengRig,x:number,y:number,scale:number,alpha:number) {
  if(alpha<=.01) return;
  const m=r.relief, dark=[.05,.08,.17] as const, wingArt=r.atlas.get('boss-peng-wing'), bodyArt=r.atlas.get('boss-peng-body');
  // 身子、翅膀、尾羽一块比一块远，重叠的地方只落一层影子。
  m.volume(()=>{
    m.pose(x,y,b.angle,scale,dark,alpha,0);
    m.grid(bodyArt,0,1,1,(u,v)=>m.point(u,v,(u-.5)*BODY.w,(v-.5)*BODY.h,30));
    for(const [i,w] of b.wings.entries()) m.grid(wingArt,0,12,4,(u,v)=>{
      w.skin(u*WING.w-WING.x,v*WING.h-WING.y,at);
      m.point(u,v,at.x,at.y,20-i*5);
    });
    m.grid(r.atlas.get('boss-peng-tail'),0,1,1,(u,v)=>m.point(u,v,(u-.5)*430*(.5+.5*b.fan),-150+(v-1)*256,0));
  });
}

type Tint=readonly [number,number,number];

function tail(r:Renderer,b:PengRig,o:PengLook,tint:Tint,rim:number,alpha:number,flash:number) {
  const m=r.relief;
  m.pose(b.x,b.y,b.angle,b.loom,tint,alpha,flash);
  m.grid(r.atlas.get('boss-peng-tail'),0,18,8,(u,v)=>{
    const up=1-v, side=(u-.5)*2, wave=o.motion*.05*Math.sin(o.t*2.1+side*2.2-up*2)*up;
    const a=b.sway*(.35+up)+wave, x=side*215*(.42+.58*b.fan), y=-up*256*(.86+.14*b.fan);
    const z=-60-46*up*up, k=lens(z);
    m.point(u,v,(x*Math.cos(a)-y*Math.sin(a))*k,(-118+x*Math.sin(a)+y*Math.cos(a))*k,z,
      rim*up*up*.8,rim*up*up*.48,rim*up*up*.14,0,0,.62+.38*up);
  });
}

function quills(r:Renderer,b:PengRig,i:0|1,o:PengLook,tint:Tint,rim:number,alpha:number,flash:number) {
  const m=r.relief, w=b.wings[i], art=r.atlas.get('boss-peng-feather');
  for(let n=0;n<QUILLS;n++) {
    const q=w.feather(n,root,tip);
    if(q.grown<.03) continue;
    const dx=tip.x-root.x, dy=tip.y-root.y, len=Math.hypot(dx,dy)||1, half=26*(.4+.6*smooth(q.grown)), lit=q.lit;
    m.pose(b.x,b.y,b.angle,b.loom,tint,alpha,flash);
    m.grid(art,0,2,6,(u,v)=>{
      // 羽尖被风压着往回弯。
      const bow=(q.v*.02+.12*Math.sin(o.t*3+n)*o.motion)*v*v*len*.5*w.side, c=(u-.5)*2*half;
      const x=root.x+dx*v-dy/len*(c+bow), y=root.y+dy*v+dx/len*(c+bow), z=mix(root.z,tip.z,v)+9*(1-(2*u-1)**2), k=lens(z);
      const g=(lit*2.1*(.35+.65*v)+rim*v*v)*(1-.4*Math.abs(2*u-1));
      m.point(u,v,x*k,y*k,z,g,g*.62,g*.2,0,0,.7+.3*v);
    });
  }
}

function wing(r:Renderer,b:PengRig,i:0|1,tint:Tint,rim:number,alpha:number,flash:number) {
  const m=r.relief, w=b.wings[i];
  m.pose(b.x,b.y,b.angle,b.loom,tint,alpha,flash);
  m.grid(r.atlas.get('boss-peng-wing'),0,26,9,(u,v)=>{
    w.skin(u*WING.w-WING.x,v*WING.h-WING.y,at);
    const k=lens(at.z), edge=smooth((.5-v)*2)*(.3+.7*u)+smooth((v-.72)*3.4)*.5*u;
    m.point(u,v,at.x*k,at.y*k,at.z,rim*edge,rim*edge*.62,rim*edge*.2);
  });
}

function talons(r:Renderer,b:PengRig,tint:Tint,alpha:number,flash:number) {
  const m=r.relief, c=smooth(b.claw), art=r.atlas.get('boss-peng-talon');
  if(c<.02) return;
  for(const side of [-1,1]) {
    const hx=side*mix(52,74,c), hy=mix(20,64,c), size=mix(.5,1.12,c), reach=mix(.5,1,c), open=1-b.grip;
    m.pose(b.x,b.y,b.angle,b.loom,tint,alpha,flash);
    m.grid(art,0,9,12,(u,v)=>{
      const toe=smooth((v-.48)*2.1), x=(u-.5)*118*size*(1+toe*(.34*open-.16*b.grip)), y=v*207*size*reach-toe*b.grip*26;
      const z=30+110*c*v+28*(1-(2*u-1)**2), k=lens(z);
      m.point(u,v,(hx+side*x)*k,(hy+y)*k,z);
    });
  }
}

/** 脸和胸。头转动时鼻梁比耳羽走得远，一圈颈毛跟着风和身子的速度往后倒。 */
function face(b:PengRig,x:number,y:number,z:number,out:Vec3) {
  out.x=x+b.turn*z*.42; out.y=y+b.nod*z*.42; out.z=z;
  return out;
}

function body(r:Renderer,b:PengRig,o:PengLook,tint:Tint,rim:number,alpha:number,flash:number) {
  const m=r.relief, dx=Math.max(-46,Math.min(46,b.drag.x*.055)), dy=Math.max(-46,Math.min(46,b.drag.y*.055));
  const breath=1+.012*Math.sin(o.t*1.9)*o.motion;
  m.pose(b.x,b.y,b.angle,b.loom,tint,alpha,flash,0,b.loom,.6+1.6*(1-o.day)+o.heat*.5);
  m.grid(r.atlas.get('boss-peng-body'),0,18,24,(u,v)=>{
    const s=(u-.5)*2, e=s*s*(1-smooth((v-.7)*4)), crown=smooth((.34-v)*3);
    const puff=o.motion*5*Math.sin(o.t*4.1+v*9+s*2);
    const x=s*BODY.w*.5*breath-dx*(e+crown*.8)*.8+s*e*puff, y=(v-.5)*BODY.h-dy*(e+crown)*.7+puff*crown*.6;
    const z=86*Math.sqrt(Math.max(0,1-s*s))*smooth(v*2.6)*(1-.25*smooth((v-.55)*3))+58*Math.exp(-(s*s)*40)*smooth((v-.68)*4);
    face(b,x,y,z,at);
    const k=lens(at.z), edge=Math.min(1,e*1.1+crown*.9);
    // 令牌的红光映在额头和眉骨上。
    const red=o.heat*.3*Math.exp(-((x*x)/2200+(y-DECREE.y)**2/9000));
    m.point(u,v,at.x*k,at.y*k,at.z,rim*edge*.6+red,rim*edge*.36+red*.13,rim*edge*.1+red*.05);
  });
  // 眼睛：里低外高的一道斜眼，上沿让眉骨削平。暗眼窝、金虹膜、跟着人走的黑瞳仁，外面只留一点晕。
  const halo=r.atlas.get('boss-peng-halo'), lit=1+.12*Math.sin(o.t*3);
  const eye=(side:number,x:number,y:number,u:number,v:number,red:number,green:number,blue:number)=>{
    face(b,side*x,y,76,at);
    const k=lens(at.z);
    m.point(u,v,at.x*k,at.y*k,at.z,red*lit,green*lit,blue*lit);
  };
  for(const side of [-1,1]) {
    m.pose(b.x,b.y,b.angle,b.loom,DARK,alpha*(.34+.3*(1-o.day)),0);
    m.grid(halo,0,1,1,(u,v)=>eye(side,31+(u-.5)*62,101+(v-.5)*44,u,v,1.7,.6,.05));
    for(const grow of [1,0]) {
      m.pose(b.x,b.y,b.angle,b.loom,grow ? [.014,.012,.03] : DARK,alpha*(grow?.72:1),0);
      m.grid(halo,0,16,6,(u,v)=>{
        const p=mix(-.05-.1*grow,1.05+.16*grow,u), belly=Math.sqrt(Math.max(0,1-(2*u-1)**2));
        const low=(7.4+1.8*grow)*belly, high=(.8+2.6*grow)*belly, d=mix(-high,low,v), ring=Math.hypot((u-.5)*2.1,(v-.42)*.9), hot=grow ? 0 : 1-.72*smooth(ring);
        eye(side,mix(19,43,p)+d*.5,mix(107.5,92.5,p)+d*.86,.5,.5,1.75*hot,.86*hot**1.5,.03*hot);
      });
    }
    const gx=30.5+side*b.turn*5, gy=102.5+b.nod*2;
    for(const [w,h,x,y,c] of [[4,6.8,0,0,0],[1.5,1.5,-1.2,-1.5,3]] as const) {
      m.pose(b.x,b.y,b.angle,b.loom,c ? DARK : [.008,.008,.016],alpha,0);
      m.grid(halo,0,10,1,(u,v)=>{ const q=u*Math.PI, dx=Math.cos(q)*w*.5, dy=Math.sin(q)*(v*2-1)*h*.5; eye(side,gx+x+dx,gy+y+dy,.5,.5,c,c*.95,c*.8); });
    }
  }
}

/** 裂纹从牌心往外爬，三道各走各的。坐标是牌面上的 -1～1。 */
const CRACKS=[
  [[-.1,-.02],[.25,-.12],[.4,-.27],[.8,-.31],[1,-.42]],
  [[-.1,-.02],[-.32,.1],[-.42,.29],[-.7,.35],[-1,.52]],
  [[-.1,-.02],[-.2,-.22],[-.52,-.32],[-.6,-.5],[-.95,-.62]],
];

function decree(r:Renderer,b:PengRig,o:PengLook,alpha:number) {
  const m=r.relief, art=r.atlas.get('boss-peng-decree'), pulse=.5+.5*Math.sin(o.t*7), heat=o.heat*(.75+.25*pulse);
  const s=o.split, slope=s ? Math.tan(Math.max(-1.1,Math.min(1.1,Math.atan2(Math.sin(s.angle),Math.abs(Math.cos(s.angle))))))*DECREE.w/DECREE.h*(Math.cos(s.angle)<0?-1:1) : 0;
  if(s && s.age>1.5) return;
  const fade=s ? 1-smooth((s.age-.75)/.7) : 1;
  for(const half of s ? [-1,1] : [0]) {
    const age=s?.age??0, fall=Math.max(0,age-.1), ox=half*(5*Math.min(1,age*9)+74*fall), oy=half*8*Math.min(1,age*9)+fall*fall*430-(half<0?120*fall:-20*fall), spin=half*fall*2.6;
    m.pose(b.x,b.y,b.angle,b.loom,[1+heat*.4,1-heat*.12,1-heat*.2],alpha*fade,s?Math.max(0,.5-age*3):0);
    m.grid(art,0,6,half?7:10,(u,v)=>{
      const cut=.5+slope*(u-.5)+.018*Math.sin(u*23), vv=half<0 ? v*cut : half>0 ? cut+(1-cut)*v : v;
      const cx=(u-.5)*DECREE.w, cy=(vv-.5)*DECREE.h, c=Math.cos(spin), n=Math.sin(spin);
      face(b,cx*c-cy*n+ox,DECREE.y+cx*n+cy*c+oy,92+6*(1-(2*u-1)**2)+half*fall*60,at);
      const k=lens(at.z), torn=half ? Math.exp(-Math.abs(vv-cut)*22)*(1-smooth(age*1.2)) : 0, g=heat*.22+torn*2.4;
      m.point(u,vv,at.x*k,at.y*k,at.z,g,g*.1+torn*1.3,torn*.4);
    });
  }
  if(s) return;
  const stock=r.atlas.get('boss-peng-halo');
  for(let i=0;i<Math.min(3,o.cracks);i++) for(const core of [0,1]) {
    m.pose(b.x,b.y,b.angle,b.loom,core?DARK:[.02,.005,.01],alpha,0);
    m.grid(stock,0,1,8,(u,v)=>{
      const f=v*4, n=Math.min(3,Math.floor(f)), a=CRACKS[i][n], q=CRACKS[i][n+1], g=f-n;
      const dx=q[0]-a[0], dy=(q[1]-a[1])*3, l=Math.hypot(dx,dy)||1, wide=(core?1.5:4.2)*(1.1-.8*v)*(u*2-1);
      face(b,mix(a[0],q[0],g)*DECREE.w*.46-dy/l*wide,DECREE.y+mix(a[1],q[1],g)*DECREE.h*.46+dx/l*wide,102+core,at);
      const k=lens(at.z), hot=core*(2+1.3*pulse);
      m.point(.5,.5,at.x*k,at.y*k,at.z,hot,hot*.62,hot*.16);
    });
  }
}

/** 太阳。鸟挡在前面时，只剩轮廓外一圈日冕。 */
export function drawSun(r:Renderer,x:number,y:number,day:number,cover:number,t:number,alpha=1,dawn=0) {
  const m=r.relief, halo=r.atlas.get('boss-peng-halo'), corona=smooth((cover-.5)*2.4);
  const quad=(size:number,tint:Tint,a:number)=>{
    m.pose(x,y,0,1,DARK,a*alpha,0);
    m.grid(halo,0,1,1,(u,v)=>m.point(u,v,(u-.5)*size,(v-.5)*size,0,tint[0],tint[1],tint[2]));
  };
  quad(980+500*dawn,[1.15,mix(.82,.62,dawn),mix(.42,.26,dawn)],.26*(1-corona)+.1+.16*dawn);
  quad(420+150*corona+14*Math.sin(t*1.7),[mix(1.2,1.9,corona),mix(.86,1.02,corona),mix(.45,.3,corona)],mix(.5,.8,corona));
  // 日冕的光芒长短不齐，慢慢转。
  if(corona>.02) for(let i=0;i<22;i++) {
    const a=i/22*TAU+.05*Math.sin(t*.8+i*1.7), len=(215+90*Math.sin(i*4.7)+34*Math.sin(t*2.1+i*2.2))*corona, w=.032+.02*Math.sin(i*2.9);
    m.pose(x,y,a,1,DARK,alpha*corona*.5,0);
    m.grid(halo,0,1,4,(u,v)=>{ const d=112+v*len; m.point(.5,.5+.49*v,d,(u-.5)*2*d*w*(1-v*.75),0,1.9,1.05,.32); });
  }
  m.pose(x,y,0,1,[mix(1.35,1.1,corona),mix(1.2,.8,corona),mix(.95,.5,corona)],alpha,0);
  m.grid(r.atlas.get('boss-peng-sun'),0,1,1,(u,v)=>m.point(u,v,(u-.5)*264,(v-.5)*264,0));
}

const strand=new Float32Array(2*18), girth=new Float32Array(18), spot={x:0,y:0,tx:0,ty:1};

/** 一股风：底下一层青影把风道托出来，上面是跑着的云丝和云絮。 */
export function drawGale(r:Renderer,g:Gale,t:number,day:number,motion:number) {
  const show=g.show(t), age=t-g.at;
  if(show<=.01) return;
  const head=g.loop ? g.len*g.grown : g.len*smooth(Math.min(1,age/.6)), full=g.force(t), bed=r.ribbonMid, end=head;
  const M=18;
  const lay=(from:number,to:number,off:number,wide:number,style:RS,c:Tint,a:number,taper=true)=>{
    if(to-from<30) return;
    for(let i=0;i<M;i++) {
      const u=i/(M-1), q=g.spot(mix(from,to,u),spot), o=off+7*Math.sin(u*5+g.seed+off)*motion;
      strand[i*2]=q.x-q.ty*o; strand[i*2+1]=q.y+q.tx*o;
      girth[i]=wide*(taper ? Math.sin(Math.PI*Math.min(1,.06+u*.94))**.6 : 1);
    }
    bed.strip(strand,girth,style,c[0],c[1],c[2],a,M);
  };
  const lit=mix(.36,.8,day);
  const speed=mix(300,720,full), count=g.loop ? 34 : 24;
  for(let i=0;i<count;i++) {
    const h=(i*.618034+g.seed)%1, off=((i*.37+.13)%1*2-1)*g.wide*.92, long=mix(120,300,(i*.71)%1);
    const run=((h*(g.len+long)+t*speed*(.8+.4*((i*.53)%1)))%(end+long)), a=Math.max(0,run-long), z=Math.min(end,run);
    const thick=i%5===0, w=thick ? 13 : 4.6, gold=i%7===3;
    lay(a,z,off,w,RS.InkTrail,gold ? [1.25*lit,.98*lit,.5*lit] : [1.12*lit,1.2*lit,1.28*lit],show*(thick?.32:.55)*mix(.6,1,full));
  }
}

/** 风里翻着的云絮，画在鸟和机体下面。 */
export function drawTufts(r:Renderer,g:Gale,t:number,day:number) {
  const m=r.relief, wisp=r.atlas.get('boss-peng-wisp'), show=g.show(t), n=g.loop ? 26 : 22;
  if(show<=.01) return;
  // 风底下压一层深青，天亮的时候白丝才跳得出来。
  const end=g.loop ? g.len*g.grown : g.len*smooth((t-g.at)/.6), halo=r.atlas.get('boss-peng-halo');
  const bed=[mix(.02,.1,day),mix(.05,.27,day),mix(.13,.5,day)];
  m.pose(0,0,0,1,DARK,show*.42,0);
  m.grid(halo,0,26,2,(u,v)=>{
    const q=g.spot(end*u,spot), o=(v-.5)*2*g.wide*1.25;
    m.point(.5+.47*(1-smooth(Math.min(u,1-u)*7))*(g.loop?0:1),v,q.x-q.ty*o,q.y+q.tx*o,0,bed[0],bed[1],bed[2]);
  });
  const reach=g.loop ? g.len*g.grown : g.len*smooth((t-g.at)/.6), lit=mix(.36,.8,day);
  for(let i=0;i<n;i++) {
    const s=((i/n)*g.len+t*(260+90*((i*.37)%1)))%Math.max(1,g.len);
    if(s>reach) continue;
    const q=g.spot(s,spot), off=((i*.61+.2)%1*2-1)*g.wide*.95, size=(.9+1.1*((i*.43)%1)), edge=smooth(s/120)*smooth((g.len-s)/140);
    m.pose(q.x-q.ty*off,q.y+q.tx*off,Math.atan2(q.ty,q.tx)+.3*Math.sin(t*2+i),size,DARK,show*edge*.54,0);
    m.grid(wisp,0,1,1,(u,v)=>m.point(u,v,(u-.5)*220,(v-.5)*(76+24*Math.sin(t*3+i)),0,lit,lit*1.02,lit*1.06));
  }
}

/** 羽刃：和翅尖一样的深靛蓝，镶金边，身后拖一道短痕。被刮回去的那片金边烧得更亮。 */
export function drawBlades(r:Renderer,winds:Winds,t:number,day:number) {
  const m=r.relief, art=r.atlas.get('boss-peng-feather'), halo=r.atlas.get('boss-peng-halo');
  for(const b of winds.blades) {
    if(b.gale && b.s<0) continue;
    const back=b.state==='back', fade=b.gone ? 1-(t-b.gone)/.3 : smooth((t-b.at)/.18);
    if(fade<=0) continue;
    const c=Math.cos(b.flip), n=Math.sin(b.flip), hot=back ? 1.9 : 1.15, wide=22*(.55+.45*Math.abs(c));
    // 拖痕。底下一层靛蓝压住白风，中间一线金。
    for(const [w,l,tint,glow,a] of [[30,150,[.035,.06,.2],[0,0,0],.7],[8,back?170:120,DARK,[1.7*hot,.95*hot,.25*hot],.8]] as const) {
      m.pose(b.x,b.y,b.angle-Math.PI/2,1,tint,fade*a,0);
      m.grid(halo,0,2,5,(u,v)=>m.point(u,.5+.5*v,(u-.5)*w*(1-.6*v),-30-v*l,0,glow[0],glow[1],glow[2]));
    }
    const lit=mix(.8,1,day);
    m.pose(b.x,b.y,b.angle-Math.PI/2,1,[.12*lit,.18*lit,.52*lit],fade,back?.12:0);
    m.grid(art,0,16,8,(u,v)=>{
      const bow=Math.sin(b.flip*.7)*13*(4*v*(1-v)), x=(u-.5)*2*wide, y=(v-.5)*138;
      const e=Math.abs(2*u-1), g=hot*(smooth((e-.62)*5)*.85+.55*smooth(1-e*8)+.5*smooth((v-.86)*7));
      m.point(u,v,x+bow,y,x*n*1.3+18*Math.sin(v*3),g*1.45,g*.86,g*.24);
    });
  }
}

/** 笔刮起来的那阵风：白丝顺着笔跑出去，末端带着云絮。 */
export function drawGusts(r:Renderer,winds:Winds,t:number,day:number) {
  const lit=mix(.55,.9,day), wisp=r.atlas.get('boss-peng-wisp'), m=r.relief;
  for(const g of winds.gusts) {
    const age=(t-g.at)/(GUST*1.7);
    if(age>=1) continue;
    const n=g.pts.length/2, at=(s:number)=>{
      let i=2, left=s;
      for(;i<g.pts.length-2;i+=2) { const l=Math.hypot(g.pts[i]-g.pts[i-2],g.pts[i+1]-g.pts[i-1]); if(left<l) break; left-=l; }
      const dx=g.pts[i]-g.pts[i-2], dy=g.pts[i+1]-g.pts[i-1], l=Math.hypot(dx,dy)||1;
      return {x:g.pts[i-2]+dx/l*left,y:g.pts[i-1]+dy/l*left,tx:dx/l,ty:dy/l};
    };
    if(n<2) continue;
    for(let i=0;i<13;i++) {
      const off=((i*.618)%1*2-1)*82, head=(age*1.5+.25*((i*.37)%1))*(g.len+120), long=130+90*((i*.53)%1), M=10;
      for(let j=0;j<M;j++) {
        const q=at(Math.max(0,head-long*(1-j/(M-1)))), o=off*(1+age*.35);
        strand[j*2]=q.x-q.ty*o; strand[j*2+1]=q.y+q.tx*o; girth[j]=(i%4===0?8:3.4)*Math.sin(Math.PI*(j+.5)/M)**.7;
      }
      r.ribbonMid.strip(strand,girth,RS.InkTrail,lit,lit*1.03,lit*1.08,(1-age)**.7*.7,M);
    }
    for(let i=0;i<6;i++) {
      const q=at((age*1.3+i*.12)*g.len), o=((i*.41)%1*2-1)*60;
      m.pose(q.x-q.ty*o,q.y+q.tx*o,Math.atan2(q.ty,q.tx),.7+age,DARK,(1-age)*.5,0);
      m.grid(wisp,0,1,1,(u,v)=>m.point(u,v,(u-.5)*192,(v-.5)*64,0,lit,lit,lit));
    }
  }
}

/** 羽翼底下往上冲的云柱。一团团云从下面翻上来，中间亮，周围暗。 */
export function drawLift(r:Renderer,x:number,top:number,power:number,t:number,motion:number) {
  if(power<=.01) return;
  const b=r.ribbonMid, m=r.relief, wisp=r.atlas.get('boss-peng-wisp'), halo=r.atlas.get('boss-peng-halo'), span=1260-top;
  m.pose(x,top+span*.5,0,1,DARK,power*.3,0);
  m.grid(halo,0,1,1,(u,v)=>m.point(u,v,(u-.5)*230,(v-.5)*span*1.1,0,1.1,.86,.5));
  for(let i=0;i<30;i++) {
    const k=((i*.618)%1+t*(.62+.3*((i*.37)%1)))%1, y=1270-k*span, side=(i%2?1:-1), wide=mix(92,50,smooth(k*1.3));
    const px=x+side*wide*((i*.29)%1)+7*motion*Math.sin(t*4+i), a=smooth(k*6)*smooth((1-k)*4)*power, warm=(i%3===0);
    m.pose(px,y,-Math.PI/2+side*.22+.2*Math.sin(t*3+i),.62+.55*((i*.43)%1),DARK,a*.72,0);
    m.grid(wisp,0,1,1,(u,v)=>m.point(u,v,(u-.5)*192,(v-.5)*80,0,warm?1.3:.95,warm?1:.93,warm?.58:.95));
  }
  for(let i=0;i<15;i++) {
    const off=((i*.618)%1*2-1)*58, long=170+130*((i*.37)%1), run=(((i*.77)%1)*span+t*(760+240*((i*.53)%1)))%(span+long);
    const M=12;
    for(let j=0;j<M;j++) {
      const s=run-long+long*j/(M-1), y=1260-Math.max(0,Math.min(span,s)), pinch=.6+.5*smooth((y-top)/420);
      strand[j*2]=x+off*pinch+7*motion*Math.sin(y*.013+t*3+i); strand[j*2+1]=y;
      girth[j]=(i%4===0?8:3.2)*Math.sin(Math.PI*(j+.5)/M)**.6*smooth(s/30)*smooth((span-s)/30);
    }
    b.strip(strand,girth,RS.InkTrail,1.7,1.42,.95,power*(i%4===0?.55:.95),M);
  }
}

/** 裹着身子往两边排开的风墙。 */
export function drawWash(r:Renderer,x:number,y:number,power:number,t:number,day:number,motion:number) {
  if(power<=.01) return;
  const b=r.ribbonMid, lit=mix(.5,1.15,day);
  for(const side of [-1,1]) for(let i=0;i<13;i++) {
    const h=(t*(1.15+.5*((i*.41)%1))+i*.618)%1, M=14, dip=((i*.29)%1);
    for(let j=0;j<M;j++) {
      const u=j/(M-1), k=h*1.25-.25+u*.3, out=Math.max(0,k);
      strand[j*2]=x+side*(66+out*520); strand[j*2+1]=y+90+dip*620+Math.sin(out*3+i)*34*motion+out*out*150;
      girth[j]=(i%3===0?10:4)*Math.sin(Math.PI*(.04+u*.92))**.6*(k>0?1:0);
    }
    b.strip(strand,girth,RS.InkTrail,lit,lit*1.05,lit*1.14,power*.62*(1-h*.6),M);
  }
}

/** 贴图里五条街的中线，从左到右，占整幅宽的几分之几。 */
export const STREETS=[.145,.325,.503,.682,.862];

/** 天城。没点灯的街是暗的，lamps 是每条街亮了多少。dawn 是天光转暖的程度。 */
export function drawCity(r:Renderer,x:number,y:number,scale:number,lamps:readonly number[],t:number,dawn:number,alpha=1) {
  const m=r.relief, halo=r.atlas.get('boss-peng-halo'), wisp=r.atlas.get('boss-peng-wisp'), w=860, h=401;
  const on=(u:number)=>{ let v=0; for(const [i,s] of STREETS.entries()) v=Math.max(v,(lamps[i]??0)*smooth((.115-Math.abs(u-s))*22)); return v; };
  m.pose(x,y,0,scale,[1,mix(1,.94,dawn),mix(1,.84,dawn)],alpha,0);
  m.grid(r.atlas.get('boss-peng-city'),0,60,8,(u,v)=>{
    // 云岩底下亮堂，街面和窗子跟着灯走。
    const k=on(u), deck=1-smooth((v-.72)*6), g=k*deck*.1;
    m.point(u,v,(u-.5)*w,(v-.5)*h,0,g*1.3,g*.62,g*.12,0,0,mix(1,mix(.4,1.06,k),deck));
  });
  for(const [i,s] of STREETS.entries()) {
    const k=lamps[i]??0;
    if(k<=.01) continue;
    const lean=(s-.5)*.3;
    for(const [dv,size,a] of [[.17,150,.5],[-.06,110,.4],[-.24,90,.34]] as const) {
      const f=.92+.08*Math.sin(t*3.1+i*2+dv*9);
      m.pose(x+(s-.5+lean*dv)*w*scale,y+dv*h*scale,0,scale,DARK,alpha*k*a*f,0);
      m.grid(halo,0,1,1,(u,v)=>m.point(u,v,(u-.5)*size,(v-.5)*size*.8,0,1.7,.8,.2));
    }
  }
  // 云从城脚翻过去。
  for(let i=0;i<22;i++) {
    const u=((i*.618+t*.018*(1+i%3))%1), e=smooth(u*6)*smooth((1-u)*6), dip=.36+.1*Math.sin(Math.PI*u)+.05*Math.sin(i*2.3);
    m.pose(x+(u-.5)*w*1.12*scale,y+dip*h*scale,.12*Math.sin(t*.6+i),scale*(1+.5*((i*.37)%1)),DARK,alpha*e*.6,0);
    m.grid(wisp,0,1,1,(p,q)=>m.point(p,q,(p-.5)*230,(q-.5)*86,0,mix(.86,1.05,dawn),mix(.9,.8,dawn),mix(1,.68,dawn)));
  }
}

/** 整面的雾，战场底图还没到的时候盖住后面的旧布景。 */
export function drawMist(r:Renderer,alpha:number,t:number,c:Tint) {
  if(alpha<=.003) return;
  const m=r.relief, halo=r.atlas.get('boss-peng-halo'), wisp=r.atlas.get('boss-peng-wisp');
  m.pose(450,600,0,1,DARK,alpha,0);
  m.grid(halo,0,1,4,(u,v)=>{ const k=.86+.16*v; m.point(.5,.5,(u-.5)*940,(v-.5)*1240,0,c[0]*k,c[1]*k,c[2]*k); });
  for(let i=0;i<18;i++) {
    const y=((i*.618+t*.05*(1+(i%3)*.4))%1)*1400-100;
    m.pose(((i*.37)%1)*900,y,.4*Math.sin(i*2.1),2.6+1.6*((i*.53)%1),DARK,alpha*.35,0);
    m.grid(wisp,0,1,1,(u,v)=>m.point(u,v,(u-.5)*230,(v-.5)*90,0,c[0]*1.25,c[1]*1.22,c[2]*1.18));
  }
}

/** 下城升上来的天灯。 */
export function drawLantern(r:Renderer,x:number,y:number,size:number,a:number,t:number) {
  const m=r.relief, halo=r.atlas.get('boss-peng-halo'), f=.86+.14*Math.sin(t*5+x);
  for(const [w,h,c,k] of [[92,92,[1.5,.62,.16],.5],[20,27,[2.5,1.35,.42],.95],[9,13,[3,2.3,1.2],1]] as const) {
    m.pose(x,y,.08*Math.sin(t*1.3+x),size,DARK,a*k*f,0);
    m.grid(halo,0,1,1,(u,v)=>m.point(u,v,(u-.5)*w,(v-.5)*h,0,c[0],c[1],c[2]));
  }
}

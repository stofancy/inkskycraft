// 宝塔的分件贴图与绘制。图在 public/art/bosses/ch2/pagoda/，战场底图由 r.pictures 按需加载，不登记在这里。
// 塔身不是一张图：墙面卷成八角柱，檐瓦按每一面单独成形，位置全部来自 boss-pagoda-tower.ts 的骨架。
import type { SpriteDef } from '../types';
import type { Renderer } from '../../gl/renderer';
import type { Relief } from '../../gl/relief';
import { RS } from '../../gl/ribbons';
import { depth, orient, frame, project, ringPoint, type Frame, type Storey, type V3 } from '../../stages/boss-pagoda-tower';
import type { Eave, Boat, Chain } from '../../stages/boss-pagoda-river';
import type { PagodaBattle } from '../../stages/boss-pagoda';

const DIR='art/bosses/ch2/pagoda/';
export const PAGODA_RIVER=DIR+'arena.webp';
const PI=Math.PI, SIDE=PI/4;
const mix=(a:number,b:number,k:number)=>a+(b-a)*k;
const clamp01=(v:number)=>v<0?0:v>1?1:v;
const smooth=(v:number)=>{ v=clamp01(v); return v*v*(3-2*v); };

const soft=(ctx:CanvasRenderingContext2D,x:number,y:number,rx:number,ry:number,stops:[number,string][])=>{
  ctx.save(); ctx.translate(x,y); ctx.scale(rx,ry);
  const g=ctx.createRadialGradient(0,0,0,0,0,1);
  for(const [k,c] of stops) g.addColorStop(k,c);
  ctx.fillStyle=g; ctx.fillRect(-1,-1,2,2); ctx.restore();
};

export const PAGODA_PARTS: SpriteDef[] = [
  // 判定用的空件。命中圆由战斗逻辑给，贴图本身什么也没有。
  {id:'boss-pagoda-hit',w:8,h:8,radius:4,albedoScale:0,draw() {}},
  {id:'boss-pagoda-wall',w:1024,h:512,image:DIR+'wall.webp',softGlow:true,glow(ctx) {
    // 只有窗洞发光，柱子和额枋不跟着亮。
    for(let i=0;i<8;i++) {
      const x=-448+i*128;
      ctx.save();
      ctx.beginPath(); ctx.moveTo(x-42,162); ctx.lineTo(x-42,-90); ctx.arc(x,-90,42,PI,0); ctx.lineTo(x+42,162); ctx.closePath(); ctx.clip();
      soft(ctx,x,40,74,190,[[0,'#ffcf6e'],[.5,'#f08a22'],[1,'#5a2205']]);
      ctx.restore();
    }
  }},
  {id:'boss-pagoda-roof',w:800,h:401,image:DIR+'roof.webp'},
  {id:'boss-pagoda-lamp',w:420,h:402,image:DIR+'lamp.webp',softGlow:true,glow(ctx) {
    soft(ctx,0,13,88,88,[[0,'#fff3c8'],[.35,'#ffbe4c'],[.8,'#a84a08'],[1,'#000000']]);
  }},
  {id:'boss-pagoda-boat',w:130,h:510,image:DIR+'boat.webp',softGlow:true,glow(ctx) { soft(ctx,0,190,34,38,[[0,'#ffd080'],[.6,'#c25210'],[1,'#000000']]); }},
  {id:'boss-pagoda-hook',w:300,h:440,image:DIR+'hook.webp'},
  {id:'boss-pagoda-gold',w:64,h:32,draw(ctx) {
    const g=ctx.createLinearGradient(0,-16,0,16);
    g.addColorStop(0,'#fff0b8'); g.addColorStop(.35,'#d9a441'); g.addColorStop(.7,'#8a5a1c'); g.addColorStop(1,'#3c2408');
    ctx.fillStyle=g; ctx.fillRect(-32,-16,64,32);
  }},
  // 掉了瓦的层面：八根梁架在外圈，中间是天井，看得见底下烧着的灯。
  {id:'boss-pagoda-floor',w:256,h:256,softGlow:true,draw(ctx) {
    const ring=(r:number)=>{ ctx.beginPath(); for(let i=0;i<8;i++) ctx.lineTo(Math.cos(i*SIDE)*r,Math.sin(i*SIDE)*r); ctx.closePath(); };
    ctx.fillStyle='#2b1810'; ring(128); ctx.fill();
    ctx.save(); ctx.clip();
    for(let i=0;i<8;i++) {
      ctx.save(); ctx.rotate((i+.5)*SIDE);
      for(let n=0;n<7;n++) { ctx.fillStyle=n%2?'#4a2a1a':'#392014'; ctx.fillRect(48+n*11,-60,10,120); }
      ctx.restore();
    }
    for(let i=0;i<8;i++) {
      ctx.save(); ctx.rotate(i*SIDE);
      ctx.fillStyle='#160b07'; ctx.fillRect(36,-9,92,18); ctx.fillStyle='#7a3a22'; ctx.fillRect(36,-6,92,11); ctx.fillStyle='#b5673a'; ctx.fillRect(36,-6,92,3);
      ctx.restore();
    }
    ctx.restore();
    ctx.lineWidth=11; ctx.strokeStyle='#5d2c1b'; ring(121); ctx.stroke(); ctx.lineWidth=3; ctx.strokeStyle='#c99545'; ring(125); ctx.stroke();
    ctx.fillStyle='#0d0705'; ring(46); ctx.fill(); ctx.lineWidth=6; ctx.strokeStyle='#8a4a28'; ring(46); ctx.stroke();
  },glow(ctx) { soft(ctx,0,0,58,58,[[0,'#ffcf78'],[.45,'#d96f1c'],[1,'#000000']]); }},
  // 一盏河灯：木座托着纸罩，火在里头。
  {id:'boss-pagoda-lantern',w:64,h:76,softGlow:true,draw(ctx) {
    ctx.fillStyle='#3a1d10'; ctx.beginPath(); ctx.ellipse(0,25,27,9,0,0,PI*2); ctx.fill();
    ctx.fillStyle='#8c4a26'; ctx.beginPath(); ctx.ellipse(0,22,25,7,0,0,PI*2); ctx.fill();
    const g=ctx.createLinearGradient(0,-28,0,22); g.addColorStop(0,'#f6d28a'); g.addColorStop(1,'#e58a35');
    ctx.fillStyle=g; ctx.beginPath(); ctx.moveTo(-14,-28); ctx.lineTo(14,-28); ctx.lineTo(19,20); ctx.lineTo(-19,20); ctx.closePath(); ctx.fill();
    ctx.strokeStyle='#7a2a18'; ctx.lineWidth=3; ctx.stroke();
    ctx.beginPath(); ctx.moveTo(0,-28); ctx.lineTo(0,20); ctx.lineWidth=1.6; ctx.stroke();
  },glow(ctx) { soft(ctx,0,2,19,28,[[0,'#ffe2a0'],[.5,'#e07a22'],[1,'#000000']]); }},
  {id:'boss-pagoda-slip',w:44,h:110,frames:4,draw(ctx,i) {
    const g=ctx.createLinearGradient(0,-55,0,55);
    g.addColorStop(0,'#f7e7b9'); g.addColorStop(1,'#dcbf7c');
    ctx.fillStyle=g; ctx.fillRect(-19,-52,38,104);
    ctx.strokeStyle='#b23a22'; ctx.lineWidth=2.4; ctx.strokeRect(-16,-49,32,98);
    ctx.fillStyle='#2a1a12'; ctx.font='bold 25px "Noto Serif SC","Songti SC",SimSun,serif'; ctx.textAlign='center'; ctx.textBaseline='middle';
    [...['林阿水','陈小渡','周满仓','何灯娘'][i]].forEach((c,n)=>ctx.fillText(c,0,-29+n*29));
  }},
  {id:'boss-pagoda-shade',w:256,h:256,draw(ctx) { soft(ctx,0,0,128,128,[[0,'rgba(3,8,14,.92)'],[.45,'rgba(3,8,14,.74)'],[.78,'rgba(3,8,14,.26)'],[1,'rgba(3,8,14,0)']]); }},
  {id:'boss-pagoda-gleam',w:200,h:320,albedoScale:0,softGlow:true,draw() {},glow(ctx) {
    // 窗光落在水上，被波纹切成一段段竖条。
    ctx.globalCompositeOperation='lighter';
    for(let i=0;i<34;i++) {
      const y=-150+i*9, k=1-i/34, x=22*Math.sin(i*2.4), w=(24+42*Math.abs(Math.sin(i*1.7)))*(.5+.5*k);
      soft(ctx,x,y,w,5,[[0,`rgba(255,170,70,${.5*k})`],[1,'rgba(0,0,0,0)']]);
    }
  }},
];

const put=(m:Relief,u:number,v:number,p:V3,r=0,g=0,b=0,shade=1)=>{
  const k=depth(p.z);
  m.point(u,v,450+(p.x-450)*k,540+(p.y-540)*k,p.z,r,g,b,0,0,shade);
};

// 檐瓦取原图正面那一面：里口、檐口、檐下红梁三道横线，左右两条斜脊。
const TILE={in:[.38,.62],lip:[.3125,.6875],top:.644,edge:.828,foot:.888};
/** 八角檐的一面。a 是这一面的朝向，r 是所在层的塔身半径，h 是檐根高度。 */
function roofSide(r:Renderer,f:Frame,a:number,radius:number,h:number,lift:number,heat:number,ridge=.99) {
  const m=r.relief, inner=radius*ridge, outer=radius*1.53;
  const c0=Math.cos(a-SIDE/2), s0=Math.sin(a-SIDE/2), c1=Math.cos(a+SIDE/2), s1=Math.sin(a+SIDE/2);
  m.grid(r.atlas.get('boss-pagoda-roof'),0,6,6,(u,v)=>{
    const q=Math.min(1,v/.72), under=clamp01((v-.72)/.28), rr=under ? outer*(.995-.05*under) : mix(inner,outer,q);
    // 屋面往下是凹的，两头的檐角翘起来。
    const curl=lift*Math.abs(u*2-1)**3*q, z=h+radius*(1.26-ridge)*(1-q)**1.5+curl-under*15;
    const c=mix(c0,c1,u)*rr, s=mix(s0,s1,u)*rr;
    const l=mix(TILE.in[0],TILE.lip[0],q), e=mix(TILE.in[1],TILE.lip[1],q);
    // 方位角增大时在画面里从右往左走，贴图反着取才不会左右颠倒。
    put(m,mix(e,l,u),under ? mix(TILE.edge,TILE.foot,under) : mix(TILE.top,TILE.edge,q),
      {x:f.o.x+f.e1.x*c+f.e2.x*s+f.u.x*z,y:f.o.y+f.e1.y*c+f.e2.y*s+f.u.y*z,z:f.o.z+f.e1.z*c+f.e2.z*s+f.u.z*z},heat,heat*.4,heat*.08);
  });
}
/** 檐角的金翘。 */
function horn(r:Renderer,f:Frame,a:number,radius:number,h:number,lift:number) {
  const m=r.relief, outer=radius*1.53;
  m.grid(r.atlas.get('boss-pagoda-roof'),0,2,2,(u,v)=>
    put(m,.1+.066*u,.456+.176*v,ringPoint(f,a,outer*(1.15-.24*u),h+lift+radius*.3*(1-v)-8)));
}

type Tint=[number,number,number];
function storey(r:Renderer,b:PagodaBattle,s:Storey,night:Tint,t:number) {
  const m=r.relief, f=s.frame, wall=r.atlas.get('boss-pagoda-wall'), hurt=s.part.flash*.5, blind=s.blind>0;
  const wr=s.r/Math.cos(SIDE/2)*.94, alpha=1-smooth((t-s.gone)/.8), burst=clamp01((t-s.gone)*4);
  if(alpha<=0) return;
  for(let j=0;j<8;j++) {
    const a=s.yaw+j*SIDE, face=Math.cos(a)*f.e1.z+Math.sin(a)*f.e2.z;
    if(face<-.35) continue;
    // 拉弓的窗先亮，被晃瞎的窗整层灭掉。
    const open=face>.3 ? s.draw : 0, lit=blind ? .04 : s.bright*(.75+.12*Math.sin(t*5+j*2.1+s.r))+open*1.6;
    const dim=blind ? .42 : .62+.4*Math.min(1,lit);
    m.pose(0,0,0,1,[night[0]*dim*1.5,night[1]*dim*1.42,night[2]*dim*1.35],alpha,hurt,0,1,lit*1.25+.001+burst*2);
    const c0=Math.cos(a-SIDE/2)*wr, s0=Math.sin(a-SIDE/2)*wr, c1=Math.cos(a+SIDE/2)*wr, s1=Math.sin(a+SIDE/2)*wr;
    m.grid(wall,0,3,4,(u,v)=>{
      const c=mix(c0,c1,u), q=mix(s0,s1,u), h=s.h*(1-v);
      put(m,(j+1-u)/8,v,{x:f.o.x+f.e1.x*c+f.e2.x*q+f.u.x*h,y:f.o.y+f.e1.y*c+f.e2.y*q+f.u.y*h,z:f.o.z+f.e1.z*c+f.e2.z*q+f.u.z*h});
    });
  }
  // 楼板。层与层拉开时露出里面烧着的灯火。
  const gap=clamp01(b.tower.stretch*1.4+s.out), core=.05+gap*(1.1+.3*Math.sin(t*17+s.r));
  for(const h of [2,s.h-1]) {
    m.pose(0,0,0,1,[night[0]*1.05,night[1]*.98,night[2]*.92],alpha,0,0,1,(blind?.1:.55)+core*1.3);
    m.grid(r.atlas.get('boss-pagoda-floor'),0,8,3,(u,v)=>{
      const a=u*PI*2, heat=(1-v)**2*gap;
      put(m,.5+.49*v*Math.cos(a),.5+.49*v*Math.sin(a),ringPoint(f,s.yaw+SIDE/2+a,wr*v,h),heat*.9,heat*.4,heat*.1);
    });
  }
  const lift=s.r*.13, heat=b.scorch*(.07+.05*Math.sin(t*8+s.r));
  m.pose(0,0,0,1,[night[0]*1.3,night[1]*1.3,night[2]*1.26],alpha,hurt);
  for(let j=0;j<8;j++) if(s.tiles[j]) roofSide(r,f,s.yaw+j*SIDE,s.r,s.h-4,lift,heat);
  for(let j=0;j<8;j++) if(s.tiles[j]||s.tiles[(j+1)%8]) horn(r,f,s.yaw+(j+.5)*SIDE,s.r,s.h-4,lift);
}

/** 塔底的石座，沾着水。 */
function plinth(r:Renderer,b:PagodaBattle,night:Tint) {
  const m=r.relief, f=b.tower.base, wall=r.atlas.get('boss-pagoda-wall'), wr=128, alpha=1-smooth((b.w.t-b.baseGone)/1.2);
  if(alpha<=0) return;
  m.pose(0,0,0,1,[night[0]*1.3,night[1]*1.3,night[2]*1.35],alpha,0);
  for(let j=0;j<8;j++) {
    const a=f.yaw+j*SIDE;
    const c0=Math.cos(a-SIDE/2), s0=Math.sin(a-SIDE/2), c1=Math.cos(a+SIDE/2), s1=Math.sin(a+SIDE/2);
    m.grid(wall,0,2,2,(u,v)=>{
      const rr=wr*(1+.06*v), c=mix(c0,c1,u)*rr, s=mix(s0,s1,u)*rr, h=30*(1-v)-6;
      put(m,(j+1-u)/8,.82+.17*v,{x:f.o.x+f.e1.x*c+f.e2.x*s+f.u.x*h,y:f.o.y+f.e1.y*c+f.e2.y*s+f.u.y*h,z:f.o.z+f.e1.z*c+f.e2.z*s+f.u.z*h});
    });
    m.grid(wall,0,1,1,(u,v)=>{
      const rr=wr*v, c=mix(c0,c1,u)*rr, s=mix(s0,s1,u)*rr;
      put(m,(j+1-u)/8,.02+.1*v,{x:f.o.x+f.e1.x*c+f.e2.x*s+f.u.x*24,y:f.o.y+f.e1.y*c+f.e2.y*s+f.u.y*24,z:f.o.z+f.e1.z*c+f.e2.z*s+f.u.z*24});
    });
  }
}

/** 塔顶探灯。灯面跟着光转，侧过去时玻璃是鼓的。 */
function lampHead(r:Renderer,b:PagodaBattle,night:Tint) {
  const {tower}=b, m=r.relief, up=tower.headUp, h=tower.head.o, size=1.02, q=tower.turnLook*.62, cq=Math.cos(q), sq=Math.sin(q);
  const p=b.beam*(1-.5*b.scorch*Math.abs(Math.sin(b.w.t*21)));
  const alpha=1-smooth((b.w.t-b.lampGone)/.7);
  if(alpha<=0) return;
  m.pose(0,0,0,1,[night[0]*1.7+b.scorch*.3,night[1]*1.65,night[2]*1.5],alpha,b.lampPart.flash*.5,0,1,.15+p*1.9);
  m.grid(r.atlas.get('boss-pagoda-lamp'),0,14,14,(u,v)=>{
    // 底座落在塔尖上，灯心在图的 53% 高处。
    const x=(u-.5)*156*size, y=(.9-v)*149*size, rr=((u-.5)/.205)**2+((v-.532)/.215)**2;
    const z=rr<1 ? 22*Math.sqrt(1-rr) : v>.7 ? 26*Math.max(0,1-((u-.5)/.24)**2) : 0;
    const sx=x*cq+z*sq*1.5, sz=z*cq-x*sq*.7;
    put(m,u,v,{x:h.x-up.y*sx+up.x*y,y:h.y+up.x*sx+up.y*y,z:h.z+34+sz});
  });
}

/** 檐角挂的铜铃，塔一晃就跟着荡。 */
function bells(r:Renderer,b:PagodaBattle,night:Tint,t:number) {
  const s=b.tower.storeys[0], m=r.relief, f=s.frame, swing=b.toll*Math.sin(t*9)*.9+s.vr*.35;
  if(s.out>0 || s.gone<Infinity) return;
  m.pose(0,0,0,1,[night[0]*1.5,night[1]*1.4,night[2]*1.1],1,0);
  for(let j=0;j<8;j++) {
    if(!s.tiles[j] && !s.tiles[(j+1)%8]) continue;
    const a=s.yaw+(j+.5)*SIDE, face=Math.sin(a);
    if(face<-.2) continue;
    const o=ringPoint(f,a,s.r*1.5,s.h-6), glow=b.toll*.5;
    m.grid(r.atlas.get('boss-pagoda-gold'),0,6,4,(u,v)=>{
      const w=(4+9*v**1.6+(v>.9?2:0)), d=8+v*24, sn=Math.sin(swing), cs=Math.cos(swing), x=Math.cos(u*PI)*w, z=Math.sin(u*PI)*w;
      put(m,.1+u*.8,.15+.6*u,{x:o.x+x*cs-d*sn,y:o.y+x*sn+d*cs,z:o.z+z+6},glow,glow*.6,glow*.15);
    });
  }
}

/** 窗口的弓。照到人才拉开，箭头亮起来就是要放了。 */
function bows(r:Renderer,b:PagodaBattle) {
  const m=r.relief, gold=r.atlas.get('boss-pagoda-gold');
  for(let i=0;i<4;i++) {
    const s=b.tower.storeys[i];
    if(s.draw<.03 || s.blind>0 || s.out>.2) continue;
    for(const w of b.tower.windows(i)) {
      const a=Math.atan2(b.aimY-w.y,b.aimX-w.x), c=Math.cos(a), n=Math.sin(a), d=s.draw, show=smooth(d*5), len=30*w.k*show, z=w.z+26;
      const at=(along:number,side:number)=>({x:w.x+c*along-n*side,y:w.y+n*along+c*side});
      const nock=-6-20*d, tip=30-8*d;
      m.pose(0,0,0,1,[1.5,1.4,1.2],1,0);
      m.grid(gold,0,1,10,(u,v)=>{
        const q=v*2-1, p=at(9-(5+13*d)*q*q+(u-.5)*(5.5-2.6*q*q),q*len*(1-.12*d));
        m.point(v,u,p.x,p.y,z,.25*d,.14*d,0);
      });
      for(const e of [-1,1]) m.grid(gold,0,1,1,(u,v)=>{
        const p=at(mix(4-(5+13*d)+9-4,nock,v)+(u-.5)*1.7,mix(e*len*(1-.12*d),0,v));
        m.point(.5,.1,p.x,p.y,z+1,.7,.55,.3);
      });
      m.grid(gold,0,3,1,(u,v)=>{
        const head=u>.7, p=at(mix(nock,tip,u),(v-.5)*(u===1?0:head?9:2.6)), hot=d*d*(head?2.4:.5);
        m.point(u,v,p.x,p.y,z+2,hot,hot*.62,hot*.18);
      });
    }
  }
}

/** 漂在水上的半截塔檐：三面瓦，随水晃，挨过的箭把它一面面削掉。 */
const raft=frame();
function eave(r:Renderer,b:PagodaBattle,e:Eave,night:Tint) {
  const m=r.relief, t=b.w.t, bob=e.state==='float' ? 1 : 0, dip=e.sunk;
  const f=raft, s=e.size*(1-.12*dip);
  orient(f,PI/2-.5+.09*bob*Math.sin(t*1.7+e.seed)+e.tilt,0);
  // 面朝灯的一侧高，背后贴着水。
  const c=Math.cos(e.angle), n=Math.sin(e.angle), r0=.05*bob*Math.sin(t*1.3+e.seed*2)+e.roll;
  const spin=(v:V3)=>{ const x=v.x*c-v.y*n, y=v.x*n+v.y*c; v.x=x; v.y=y; v.z+=r0*x; };
  spin(f.e1); spin(f.e2); spin(f.u);
  const back=s*1.02;
  f.o.x=e.x-f.e2.x*back; f.o.y=e.y-f.e2.y*back; f.o.z=e.z+8-26*dip-f.e2.z*back;
  const lit=1+.55*e.lit;
  m.pose(0,0,0,1,[night[0]*1.45*lit+.16*e.lit,night[1]*1.4*lit+.08*e.lit,night[2]*1.4],(1-smooth(dip))*b.curtain,e.flash*.2);
  const sides=e.hp>=3 ? [-1,0,1] : e.hp===2 ? (e.seed%2<1?[-1,0]:[0,1]) : [0];
  // 削掉一面以后，剩下的往中间靠，遮的还是正中这一块。
  const shift=e.hp===2 ? (sides[0]<0 ? .5 : -.5) : 0;
  for(const k of sides) roofSide(r,f,PI/2+(k+shift)*SIDE,s,0,s*.14,e.state==='shot'?.12:0,.42);
  for(let k=sides[0];k<=sides[sides.length-1]+1;k++) horn(r,f,PI/2+(k+shift-.5)*SIDE,s,0,s*.14);
}

function boat(r:Renderer,b:PagodaBattle,o:Boat,night:Tint) {
  const m=r.relief, t=b.w.t, h=172*o.scale, w=44*o.scale, c=Math.cos(o.angle), n=Math.sin(o.angle), sway=.12*Math.sin(t*2.1+o.seed)+o.jolt*.4*Math.sin(t*23);
  const warm=o.lamp;
  m.pose(0,0,0,1,[night[0]*1.6+warm*.25,night[1]*1.6+warm*.14,night[2]*1.6],o.alpha*b.curtain,0,0,1,.3+warm*2.2);
  m.grid(r.atlas.get('boss-pagoda-boat'),0,4,8,(u,v)=>{
    const x=(u-.5)*w, y=(v-.5)*h, z=10+7*Math.sin(u*PI)+x*sway+6*Math.sin(t*1.9+v*3+o.seed);
    put(m,u,v,{x:o.x+x*c-y*n,y:o.y+x*n+y*c,z});
  });
}

/** 铁链一环平一环立，松的时候往下坠，绷直了发抖。 */
function chain(r:Renderer,b:PagodaBattle,k:Chain,night:Tint,alpha:number) {
  const m=r.relief, art=r.atlas.get('boss-pagoda-hook'), pts=k.line, n=pts.length;
  if(n<2 || alpha<=0) return;
  const hot=k.strain*.5;
  let carry=0, flip=0;
  const step=19;
  for(let i=1;i<n;i++) {
    const a=pts[i-1], c=pts[i], dx=c.x-a.x, dy=c.y-a.y, l=Math.hypot(dx,dy);
    if(l<.01) continue;
    const ex=dx/l, ey=dy/l;
    for(;carry<l;carry+=step) {
      const q=carry/l, x=a.x+dx*q, y=a.y+dy*q, z=mix(a.z,c.z,q), wide=flip++%2 ? 3.4 : 9;
      m.pose(0,0,0,1,[night[0]*2.3+hot,night[1]*2.2+hot*.4,night[2]*2.2],alpha,0);
      m.grid(art,0,1,2,(u,v)=>{
        const w=(u-.5)*wide*2, d=(v-.5)*29;
        put(m,.358+.281*u,.015+.285*v,{x:x+ex*d-ey*w,y:y+ey*d+ex*w,z:z+(wide<5?5:2)},hot*.5,hot*.16,0);
      });
    }
    carry-=l;
  }
  const e=pts[n-1], p=pts[n-2], a=k.grip!==undefined ? k.grip : Math.atan2(e.y-p.y,e.x-p.x)-PI/2, c=Math.cos(a), s=Math.sin(a), size=k.size;
  m.pose(0,0,0,1,[night[0]*2.2+hot,night[1]*2.1+hot*.4,night[2]*2.1],alpha,0);
  m.grid(art,0,6,6,(u,v)=>{
    const x=(u-.5)*68*size*(1+.25*k.open*(v-.3)), y=(v-.06)*100*size;
    put(m,u,v,{x:e.x+x*c-y*s,y:e.y+x*s+y*c,z:e.z+12+14*Math.sin(v*PI)-26*(u-.5)**2});
  });
}

/** 绕着灯转的名签，都是被扣下的人名。 */
function slips(r:Renderer,b:PagodaBattle,night:Tint,t:number) {
  const m=r.relief, {lens,storeys}=b.tower, art=r.atlas.get('boss-pagoda-slip');
  if(b.slips<=0) return;
  for(let i=0;i<6;i++) {
    const a=t*(.5+b.scorch*.9)+i*PI/3, z=Math.sin(a)*120, x=lens.x+Math.cos(a)*146+storeys[3].vr*20, y=lens.y+26+z*.3+8*Math.sin(t*1.7+i), turnY=Math.cos(a+PI/2+.3), wave=Math.sin(t*3+i)*.2;
    m.pose(0,0,0,1,[night[0]*2.1,night[1]*2,night[2]*1.5],b.slips,0);
    m.grid(art,i%4,2,4,(u,v)=>m.point(u,v,x+(u-.5)*21*turnY+wave*v*14,y+(v-.5)*52,z+40+(u-.5)*20,.16*b.beam,.09*b.beam,.02));
  }
}

export function drawPagoda(r:Renderer,b:PagodaBattle) {
  const {tower,river}=b, t=b.w.t, m=r.relief;
  const sky=.62+.9*b.flash, night:Tint=[.64*sky,.68*sky,.76*sky];
  r.arena={image:PAGODA_RIVER,t,scroll:river.travelled,opacity:b.curtain,ambient:[.42+.5*b.flash,.34+.5*b.flash,.45+.55*b.flash],
    water:1,fog:.46,fogColor:[.46,.52,.62],windX:-26,windY:16,lamps:river.lamps,blockers:river.blockers,rings:river.rings};
  if(b.curtain<.05) return;
  const shade=r.atlas.get('boss-pagoda-shade'), gleam=r.atlas.get('boss-pagoda-gleam');
  // 塔压在水面上的影子：跳起来时脱开，倒下来前先铺到玩家头上。
  const air=clamp01(tower.lift/300), sx=tower.bx+tower.lift*.12, sy=tower.by+10+tower.lift*.1;
  const stay=1-smooth((t-b.baseGone)/1.2);
  if(b.shown*stay>.02) r.ground.push(shade,sx,sy,0,1.45-.35*air,.86-.2*air,0,0,0,1,1,1,b.shown*stay*(.75-.2*air));
  if(b.fall>0) {
    // 影子也是一层层檐的样子，由近到远铺过去，越压越实。
    const d=b.fallAngle, len=690*smooth(b.fall*1.15), k=smooth(b.fall*1.6), press=.66+.3*b.fall;
    for(let i=0;i<6;i++) {
      const q=len*(i+.5)/6, w=(i===5?.7:1.32-.1*i)*(1.3-.3*b.fall);
      r.ground.push(shade,tower.bx-Math.sin(d)*q,tower.by+Math.cos(d)*q,d,w*1.12,.8,0,0,0,1,1,1,k*press);
    }
  }
  for(const e of river.eaves) if(e.z<200) r.ground.push(shade,e.x+10,e.y+14+e.z*.3,e.angle,.62*e.size/70,.34*e.size/70,0,0,0,1,1,1,.7*(1-e.sunk));
  for(const s of tower.storeys) if(s.out>.3) r.ground.push(shade,s.at.x+20,s.at.y+70,0,1.25,.9,0,0,0,1,1,1,.6*s.out);
  if(b.shown*stay>.3) {
    const glow=(1-air)*(.25+.55*b.level*.33+.5*b.beam)*b.shown*stay;
    for(const x of [-62,0,62]) r.ground.push(gleam,tower.bx+x+5*Math.sin(t*1.3+x),tower.by+190,0,.62,1,0,0,glow*(x?.6:1),1,1,1,1);
  }
  for(const o of river.boats) if(o.lamp>.1) r.ground.push(gleam,o.x,o.y+o.scale*150,0,.35,.55,0,0,o.lamp*.6*o.alpha,1,1,1,1);
  if(b.beam>.1) m.illuminate(tower.lens.x,tower.lens.y+150,420,.5*b.beam,1.2,.74,.3);
  m.volume(()=>{
    for(const o of river.boats) boat(r,b,o,night);
    for(const e of river.eaves) eave(r,b,e,night);
    if(b.shown>.02) {
      const veil:Tint=[night[0]*b.shown,night[1]*b.shown,night[2]*b.shown];
      plinth(r,b,veil);
      for(const s of tower.storeys) storey(r,b,s,veil,t);
      bells(r,b,veil,t);
      lampHead(r,b,veil);
      bows(r,b);
      slips(r,b,veil,t);
    }
    for(const k of river.chains) chain(r,b,k,night,k.alpha*stay*smooth(b.shown/.09));
  });
  const lantern=r.atlas.get('boss-pagoda-lantern');
  for(const l of b.lanterns) {
    const show=smooth((t-l.at)*2.5)*b.curtain;
    r.air.push(lantern,l.x,l.y+3*Math.sin(t*2+l.seed),.14*Math.sin(t*1.6+l.seed*2),.62*show,.62*show,0,0,.8+.25*Math.sin(t*3+l.seed),1,1,1,show);
  }
  beams(r,b);
  // 箭拖着一道光，细长的一根，和雨里别的弹分得开。
  for(const q of b.w.bullets.list) if(!q.dead && q.data.volley!==undefined)
    r.ribbonTop.line(q.x-q.dx*66,q.y-q.dy*66,q.x,q.y,5,RS.Trail,1.7,.95,.3,.8);
}

/** 灯口到水面这一段，光从雨里穿过去。落到水上以后由战场渲染接着画。 */
function beams(r:Renderer,b:PagodaBattle) {
  if(b.beam<.05) return;
  const {lens}=b.tower, pts=new Float32Array(16), w=new Float32Array(8);
  for(const l of b.river.cones) {
    const len=470;
    for(let i=0;i<8;i++) {
      const d=len*(1-i/7);
      pts[i*2]=lens.x+Math.cos(l.angle!)*d; pts[i*2+1]=lens.y+Math.sin(l.angle!)*d;
      w[i]=16+d*l.spread!*.95;
    }
    r.ribbonMid.strip(pts,w,RS.Trail,1.5,.95,.4,.34*b.beam);
  }
  r.ribbonMid.line(lens.x-78,lens.y,lens.x+78,lens.y,7,RS.Glow,2,1.25,.5,.4*b.beam);
}

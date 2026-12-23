// 同一张宣纸的裂边和碎片。沿断口各自起飞，纸片绕本身的折线卷动。
import { RS } from '../gl/ribbons';
import type { Renderer } from '../gl/renderer';
import { EYES, type PaperBattle } from '../stages/paper-battle';
import { ease, furnace, ivory } from './dragon-skin';

/** 点睛后多久，画纸从龙首背后裂开。 */
export const TEAR=1.18;

// 眼睛点上的一瞬：墨在眼眶里聚成瞳仁，金光从瞳仁里透出来。
export function pupils(r:Renderer,b:PaperBattle) {
  const k=b.woke;
  if(k<0 || k>1.5) return;
  const m=r.relief, stamp=r.atlas.get('pd-bloom');
  for(const [i,e] of EYES.entries()) {
    // 先点的那只先亮，另一只跟上。
    const t=k-(i===b.dotted?0:.24);
    if(t<=0) continue;
    const ink=ease(t*7), fade=1-ease((t-.22)*4);
    m.pose(e.x,e.y,.4+i*2,1,[.1,.08,.09],fade,0);
    m.grid(stamp,0,4,4,(u,v)=>m.point(u,v,(u-.5)*(70+120*ink),(v-.5)*(56+84*ink),900));
    m.spill(e.x,e.y,170,ease(t*5)*(1-ease((t-.5)*1.4))*1.5,1.6,.8,.16);
  }
}

export function splitScroll(r:Renderer,b:PaperBattle) {
  const k=b.woke-TEAR, reduced=b.w.brush.reducedMotion;
  if(k<0 || k>2.5 || reduced) return;
  const m=r.relief, sheet=r.atlas.get('pd-xuan');
  for(let i=0;i<60;i++) {
    const u=(i*.618034)%1, dx=u-.5;
    const age=k-.47*Math.abs(dx)-.032*(i%6);
    if(age<=0 || age>1.44) continue;
    const edge=.62-.39*u+.032*Math.sin(8*u);
    const side=(i%2===0?-1:1), seed=i*2.39996;
    const wide=i%5===0;
    const size=wide?47+Math.cos(seed)*18:8+Math.abs(Math.sin(seed))*20;
    const gust=(wide?410:216)+171*Math.sin(5.1*seed);
    const flip=age*(5.6+Math.cos(seed*1.1)*3)+seed;
    const sway=Math.sin(age*5+seed);
    const x=900*u+(-240+191*dx+132*Math.sin(seed*4.2))*age+61*sway*age;
    const y=1200*edge+side*age*gust+148*age*age+53*age*sway;
    const glow=(1-ease(age*1.9))*1.37;
    const alpha=ease((1.44-age)*1.8)*ease(age*14);
    m.pose(x,y,-.48+age*Math.sin(seed)*3.4,1,ivory,alpha,0);
    m.grid(sheet,0,5,3,(a,v)=>{
      const l=1.6*size*(a-.5);
      const bend=Math.sin(a*2.3-.68);
      const twist=flip+a*.82;
      const wriggle=side*size*.22*(Math.cos(a*28+seed)+Math.sin(v*23+seed))*.6;
      const width=size*(.38+.26*bend)*(1.06-.52*a);
      const j=(v-.5)*width+wriggle;
      const ember=v**4*glow;
      m.point(.03+.86*u+.09*a,edge+v*.032,l,j*Math.cos(twist)+bend*size*.12,
        j*Math.sin(twist),ember,ember*.43,ember*.04);
    });
  }
}

// 一条火舌：根粗尖细，尖端随风甩。
function tongue(r:Renderer,x:number,y:number,dx:number,dy:number,long:number,wide:number,t:number,seed:number,alpha:number,draw=0) {
  const pts:number[]=[], widths:number[]=[];
  for(let j=0;j<=5;j++) {
    const v=j/5, wave=Math.sin(t*17+seed*2.1-v*4)*long*.16*v;
    pts.push(x+dx*long*v-dy*wave,y+dy*long*v+dx*wave);
    widths.push(wide*(1.1*(1-v)**.8*(.55+1.5*v)+.04));
  }
  r.ribbonInk.strip(pts,widths,RS.DragonFire,t,seed%2?1:-1,draw,alpha);
}

// 炉火从龙身上冒出来：鳞脊两侧窜火舌，先前打穿的破洞往外喷火，嘴边和鼻孔冒烟。
export function kiln(r:Renderer,b:PaperBattle) {
  const f=b.inferno;
  if(!f && !b.cooling) return;
  const t=b.w.t, p=b.spine.p, calm=b.w.brush.reducedMotion?.5:1;
  if(p.length<2) return;
  for(let i=0;i<b.bodies.length;i++) {
    const s=i+.4, k=Math.floor(s), v=s-k, a=p[k], c=p[k+1], {heat,gush}=furnace(b,s,t);
    if(heat<.12 && gush<.1) continue;
    const dx=c.x-a.x, dy=c.y-a.y, l=Math.hypot(dx,dy)||1, x=a.x+dx*v, y=a.y+dy*v, wide=(40-22*(s/10)**1.8);
    for(const side of [-1,1]) {
      const beat=.5+.5*Math.sin(t*(13+i%3*2.3)+i*2.4+side), long=(26+64*heat*beat+74*gush)*(f?1:.45);
      // 火舌顺着身子往后倒。
      const nx=-dy/l*side*.8+dx/l*.55, ny=dx/l*side*.8+dy/l*.55-.25;
      const ox=x-dy/l*side*wide*.86, oy=y+dx/l*side*wide*.86;
      tongue(r,ox,oy,nx,ny,long*1.25,8+6*heat+9*gush,t,i*2+(side+1)/2,calm*Math.min(.9,heat*.7+gush));
    }
  }
  for(const [i,q] of b.bodies.entries()) {
    if(q.data.tearAt===undefined) continue;
    const {heat,gush}=furnace(b,i+.5,t), a=p[i], c=p[i+1], x=(a.x+c.x)/2, y=(a.y+c.y)/2;
    if(heat<.1) continue;
    const l=Math.hypot(c.x-a.x,c.y-a.y)||1, side=x<450?-1:1, nx=-(c.y-a.y)/l*side, ny=(c.x-a.x)/l*side;
    r.relief.spill(x,y,120,heat*1.1,1.6,.6,.1);
    for(let j=-1;j<=1;j++) {
      const w=j*.34+.12*Math.sin(t*19+j), long=(120+70*Math.sin(t*23+j*2)+90*gush)*heat;
      tongue(r,x,y,nx*Math.cos(w)-ny*Math.sin(w),nx*Math.sin(w)+ny*Math.cos(w),long,21-5*Math.abs(j),t,i+j,calm*heat);
    }
  }
}

// 龙火焚江。从龙口向四面推开一整面火，撞上山就断，山背后空出一条没烧着的影子。
export function inferno(r:Renderer,b:PaperBattle) {
  const f=b.inferno;
  if(!f) return;
  const t=b.w.t, m=b.head.anchor('mouth'), {peaks}=b.harbor;
  const calm=b.w.brush.reducedMotion?.5:1;
  if(!f.blast) {
    // 四周的墨气和火星往口中收，喷口越来越亮。
    r.relief.illuminate(m.x,m.y,120+190*f.load,f.load*.8*calm,1.5,.5,.08);
    // 喉咙里压着的一团火，越憋越大，憋不住了从牙缝里往外漏。
    const core=ease((f.load-.35)*1.7);
    if(core>0) {
      const size=(44+52*core)*(1+.09*Math.sin(t*37));
      r.relief.pose(m.x,m.y+6,-t*5,1,[1.35,1.05,.8],core*.95,0);
      r.relief.grid(r.atlas.get('pd-pearl'),0,1,1,(u,v)=>r.relief.point(u,v,(u-.5)*size,(v-.5)*size,460,.5*core,.18*core,.02));
      for(let i=0;i<7;i++) {
        const a=.15+i*.47+.16*Math.sin(t*11+i*2), long=(50+80*core)*(.6+.4*Math.sin(t*27+i*1.9));
        tongue(r,m.x+Math.cos(a)*size*.25,m.y+Math.sin(a)*size*.25,Math.cos(a),Math.sin(a),long*1.2,10,t,i,core);
      }
    }
    for(let i=0;i<14;i++) {
      const a=i*2.39996, q=(t*1.5+i*.381)%1, d=(1-q)*(230+190*f.load)+22, l=60*(1-q)+18;
      const c=Math.cos(a+q*.7), s=Math.sin(a+q*.7);
      tongue(r,m.x+c*d,m.y+s*d,c,s,l*1.7,11+7*q,t,i,f.load*Math.sin(q*3.14),-1);
    }
    return;
  }
  const p=b.progress, reach=ease(p*7)*1500, fade=ease((1-p)*7);
  r.relief.illuminate(m.x,m.y,420,fade*.8*calm,1.5,.62,.13);
  const N=26, step=(Math.PI+.1)/N;
  for(let i=0;i<=N;i++) {
    const a=-.05+i*step+.012*Math.sin(t*9+i*2.1), c=Math.cos(a), s=Math.sin(a);
    let far=reach*(.94+.06*Math.sin(t*17+i));
    for(const k of peaks.list) if(k.brokenAt===Infinity) {
      // 椭圆与射线的近端交点。
      const ex=(k.x-m.x)/k.rx, ey=(k.y-m.y)/k.ry, dx=c/k.rx, dy=s/k.ry;
      const A=dx*dx+dy*dy, B=ex*dx+ey*dy, D=B*B-A*(ex*ex+ey*ey-.8);
      if(D>0 && B>0) far=Math.min(far,(B-Math.sqrt(D))/A);
    }
    if(far<40) continue;
    const pts:number[]=[], widths:number[]=[];
    for(let j=0;j<=7;j++) {
      const d=20+(far-20)*j/7, wave=Math.sin(d*.011-t*15+i*1.7)*d*.012;
      pts.push(m.x+c*d-s*wave,m.y+s*d+c*wave);
      widths.push(24+d*step*1.75);
    }
    r.ribbonInk.strip(pts,widths,RS.DragonFire,t,i%2?1:-1,0,.8*fade);
  }
}

// 龙珠。落在外面时慢慢转，被吹走、被拽回时拖一道火尾。
export function pearl(r:Renderer,b:PaperBattle) {
  const q=b.pearl, m=r.relief, t=b.w.t;
  if(q.state==='home') return;
  if(q.state==='belly') {
    const {x,y}=q.spot(), k=ease(q.age*1.6)*(1+.12*Math.sin(t*12)+.8*Math.max(0,1-(t-q.hitAt)*8));
    // 火珠隔着纸透出来。绕到山后那一段只剩余光。
    const seat=b.perch?.peak, veil=seat&&y<seat.y&&Math.hypot((x-seat.x)/seat.rx,(y-seat.y)/seat.ry)<.9?.2:1, size=(112+18*q.progress)*k;
    m.illuminate(x,y,190,k*(.35+.3*q.progress),1.7,.42,.05);
    m.pose(x,y,-t*2.4,1,[1.15,.92,.8],(.3+.7*veil)*Math.min(1,q.age*2),0);
    m.grid(r.atlas.get('pd-pearl'),0,1,1,(u,v)=>m.point(u,v,(u-.5)*size*1.25,(v-.5)*size*1.25,420,.16,.05,0));
    return;
  }
  const pop=q.state==='loose'?1+.5*Math.max(0,1-q.age*3):1;
  const near=q.state==='loose'?.5+.5*Math.sin(t*5):.4;
  const size=(q.state==='mine'?96:q.state==='given'?84:122)*pop;
  m.illuminate(q.x,q.y,size*1.7,.3+.15*near,1.5,.8,.2);
  m.pose(q.x,q.y,t*(q.state==='mine'?5:1.3),1,[1.12,1.08,1.05],1,0);
  m.grid(r.atlas.get('pd-pearl'),0,1,1,(u,v)=>m.point(u,v,(u-.5)*size*1.25,(v-.5)*size*1.25,420,.1+.1*near,.06,.01));
}

// 朱印解体，长纸条卷起。一旦松开就留在破印的位置，龙转身时不会把纸片一并带走。
export function looseSeals(r:Renderer,b:PaperBattle) {
  const s=b.shed;
  if(!s || b.w.brush.reducedMotion) return;
  const age=b.w.t-s.at;
  const m=r.relief, paper=r.atlas.get('pd-xuan');
  m.illuminate(s.x,s.y,228,.85*(1-ease(age/.37)),1.73,.83,.13);
  for(let i=0;i<22;i++) {
    const k=age-.021*(i%6);
    if(k<=0 || k>=1.09) continue;
    const seed=2.39996*i, dx=Math.cos(seed), dy=Math.sin(seed);
    const gust=(1-.48*k)*k*(220+135*Math.sin(seed*1.72));
    const wave=seed+6.4*k;
    const x=s.x+dx*(51+gust)-s.side*86*k;
    const y=s.y+dy*(54+gust)+38*k+96*k*k;
    const large=i%3===0;
    const tint=large?[1.28,.065,.016]:ivory;
    const size=large?119:52;
    m.pose(x,y,seed+Math.sin(4.1*seed)*k*3,1,tint,ease((1.09-k)*2)*ease(k*10),0);
    m.grid(paper,0,7,4,(u,v)=>{
      const a=u*4.3+wave, width=(v-.5)*size*.26;
      const near=width*Math.cos(a);
      const vx=size*(u-.57)+Math.sin(16*v+seed+u)*3;
      const vy=near+size*.17*Math.sin(a);
      const edge=Math.abs(v-.5)>.47?1:0;
      m.point(.046*i+.027*u,.47+v*.05,vx,vy,width*Math.sin(a)+size*.13*Math.cos(a),
        edge*.83,edge*.47,edge*.035);
    });
  }
}

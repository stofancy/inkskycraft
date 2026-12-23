// 同一张宣纸的裂边和碎片。沿断口各自起飞，纸片绕本身的折线卷动。
import { RS } from '../gl/ribbons';
import type { Renderer } from '../gl/renderer';
import type { PaperBattle } from '../stages/paper-battle';
import { ease, ivory } from './dragon-skin';

// 点睛时近眼在原画 (593,431) 处。笔毫压弯时墨从眼下渗进画纸，离纸后墨留在原地。
const eye={x:593,y:431};
export function dab(r:Renderer,k:number) {
  const m=r.relief;
  const ink=ease((k-.114)*36);
  const stamp=r.atlas.get('pd-bloom');
  const fade=1-ease((k-.156)*7.3);
  const radius=32+ink*104+ease((k-.123)*10)*203;
  m.pose(eye.x,eye.y,-.13,1,[.27,.22,.21],fade*.97,0);
  m.grid(stamp,0,10,10,(u,v)=>{
    const a=u-.5,c=v-.5;
    const q=radius*(1+ink*Math.hypot(a,c)*2.05);
    m.point(u,v,a*q,c*q*.81,0);
  });
  const spark=ink*(1-ease((k-.162)*20));
  m.spill(eye.x,eye.y,79,spark*1.36,1.53,.72,.15);
}

export function awaken(r:Renderer,b:PaperBattle) {
  const m=r.relief, k=b.releaseT;
  if(b.w.brush.reducedMotion || k<.024 || k>.235) return;
  const up=ease((k-.135)*9.6);
  const pressure=ease((k-.089)*34)*(1-ease((k-.124)*34));
  const {x,y}=eye;
  const approach=1-ease((k-.026)/.092), brush=r.atlas.get('pd-brush');
  const lift=approach+.99*up;
  const tx=x+431*approach+503*up-5*pressure;
  const ty=y-151*approach-292*up+13*pressure+46*Math.sin(approach*3.14)-19*Math.sin(up*3.14);
  const tilt=.749+.31*approach-.11*pressure-.32*up;
  const size=424+151*lift;
  // 笔锋的影子在触纸前合拢，笔帽与纸的距离始终远于毫尖。
  for(let shadow=1;shadow>=0;shadow--) {
    const alpha=(1-ease((k-.172)*17))*(shadow?.35*(1-lift):1);
    if(alpha<.01) continue;
    m.pose(tx+shadow*(7+lift*63),ty+shadow*(11+lift*44),tilt+shadow*.052,1,
      shadow?[.09,.056,.02]:ivory,alpha,0);
    m.grid(brush,0,16,24,(u,v)=>{
      const hair=ease((v-.57)*2.34);
      const wide=1+pressure*hair*.47;
      const axial=(u-.48)*size*.5;
      const delta=pressure*hair;
      const span=(v-1)*size;
      const bend=delta*(1-hair)*-46;
      const dx=axial*wide+bend+14*pressure*(1-hair);
      const dy=span+delta*hair*(1-hair)*61+pressure*(1-hair)*24;
      const width=10+39*Math.sin(3.14*hair);
      const height=Math.sqrt(Math.max(0,width*width-axial*axial));
      m.point(u,v,dx,dy,shadow?0:height-span*.17,0,0,0);
    });
  }
}

export function splitScroll(r:Renderer,b:PaperBattle) {
  const k=b.releaseT, reduced=b.w.brush.reducedMotion;
  if(b.head.data.startPhase>1 || k<.178 || k>.73 || reduced) return;
  const m=r.relief, sheet=r.atlas.get('pd-xuan');
  for(let i=0;i<60;i++) {
    const u=(i*.618034)%1, dx=u-.66;
    const age=(k-.181)*4.38-.47*Math.abs(dx)-.032*(i%6);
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

// 龙火焚江。从龙口向四面推开一整面火，撞上山就断，山背后空出一条没烧着的影子。
export function inferno(r:Renderer,b:PaperBattle) {
  const f=b.inferno;
  if(!f) return;
  const t=b.w.t, m=b.head.anchor('mouth'), {peaks}=b.harbor;
  const calm=b.w.brush.reducedMotion?.5:1;
  if(!f.blast) {
    // 四周的墨气和火星往口中收，喷口越来越亮。
    r.relief.illuminate(m.x,m.y,130+330*f.load,f.load*2.1*calm,1.5,.55,.09);
    for(let i=0;i<14;i++) {
      const a=i*2.39996, q=(t*1.5+i*.381)%1, d=(1-q)*(230+190*f.load)+22, l=60*(1-q)+18;
      const c=Math.cos(a+q*.7), s=Math.sin(a+q*.7);
      r.ribbonInk.line(m.x+c*(d+l),m.y+s*(d+l),m.x+c*d,m.y+s*d,5+9*q,RS.DragonFire,t,1,-1,f.load*Math.sin(q*3.14)*.9);
    }
    return;
  }
  const p=b.progress, reach=ease(p*7)*1500, fade=ease((1-p)*7);
  r.relief.illuminate(m.x,m.y,620,fade*1.9*calm,1.5,.62,.13);
  const N=30, step=(Math.PI+.7)/N;
  for(let i=0;i<=N;i++) {
    const a=-.35+i*step+.012*Math.sin(t*9+i*2.1), c=Math.cos(a), s=Math.sin(a);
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

// 同一张宣纸的裂边和碎片。沿断口各自起飞，纸片绕本身的折线卷动。
import { RS } from '../gl/ribbons';
import { liveEmber } from '../stages/paper-breath';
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

export function twinFire(r:Renderer,b:PaperBattle) {
  const f=b.breath, air=b.breathing;
  if(air && air.sweep<0 && air.inhale>.2) {
    // 吸气时四周的墨气往口中收，喷口先亮，火会从这一侧扫起。
    const m=b.head.anchor('mouth'), load=ease((air.inhale-.2)/.8), a=b.sweepAngle(0), t=b.w.t;
    r.relief.illuminate(m.x,m.y,150+130*load,load*1.5,1.5,.5,.07);
    r.ribbonInk.line(m.x,m.y,m.x+1250*Math.cos(a),m.y+1250*Math.sin(a),12+22*load,RS.DragonFire,t,1,-1,.30+.45*load);
  }
  if(!f || f.stopped) return;
  const {head:h,w}=b, time=w.t, m=h.anchor('mouth');
  const load=ease((b.age-b.wind)/b.warn);
  if(f.feeding) {
    const glow=(b.warning && !b.perch?.25+.67*load:f.sweeping?1.25:1)*(.94+.06*Math.sin(time*23));
    r.relief.illuminate(m.x,m.y,213,glow*1.34,1.4,.42,.054);
  }
  for(const [i,jet] of f.jets.entries()) {
    const {path,angle}=jet, c=Math.cos(angle), s=Math.sin(angle), side=2*i-1;
    if(f.feeding && b.warning && !b.perch) {
      r.ribbonInk.line(m.x,m.y,m.x+1180*c,m.y+1180*s,27+12*load,RS.DragonFire,time,side,-1,.55+load*.45);
      continue;
    }
    if(!path.length) continue;
    // 从最后喷出的近端往前画。碰到空缺要收笔，即使池中的对象已被另一枚弹复用。
    const pts:number[]=[], widths:number[]=[];
    let offset=0;
    const flush=()=>{
      if(widths.length>1) r.ribbonInk.strip(pts,widths,RS.DragonFire,time,side,offset);
      pts.length=widths.length=0;
    };
    for(let j=path.length-1;j>=0;j--) {
      const q=path[j];
      if(!liveEmber(q)) { flush(); continue; }
      const p=q.bullet;
      if(j===path.length-1 && f.feeding && Math.hypot(p.x-m.x,p.y-m.y)<45) {
        pts.push(m.x,m.y);
        widths.push(28);
      }
      if(widths.length && Math.hypot(pts[pts.length-2]-p.x,pts[pts.length-1]-p.y)>(f.sweeping?96:50)) flush();
      if(!widths.length) offset=Math.max(0,(p.x-b.launch.x)*c+(p.y-b.launch.y)*s-85);
      pts.push(p.x,p.y);
      widths.push(p.size*(1.48+Math.min(1,p.age*2)*1.19)*(f.sweeping?1.5:1));
    }
    flush();
  }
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

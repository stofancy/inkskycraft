// 同一张宣纸的裂边和碎片。沿断口各自起飞，纸片绕本身的折线卷动。
import { RS } from '../gl/ribbons';
import { liveEmber } from '../stages/paper-breath';
import type { Renderer } from '../gl/renderer';
import type { PaperBattle } from '../stages/paper-battle';
import { ease, ivory } from './dragon-skin';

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
  const f=b.breath;
  if(!f || f.stopped) return;
  const {head:h,w}=b, time=w.t, m=h.anchor('mouth');
  const load=ease((b.age-b.wind)/b.warn);
  if(f.feeding) {
    const glow=(b.warning?.25+.67*load:1)*(.94+.06*Math.sin(time*23));
    r.relief.illuminate(m.x,m.y,213,glow*1.34,1.4,.42,.054);
  }
  for(const [i,jet] of f.jets.entries()) {
    const {path,angle}=jet, c=Math.cos(angle), s=Math.sin(angle), side=2*i-1;
    if(f.feeding && b.warning) {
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
      if(widths.length && Math.hypot(pts[pts.length-2]-p.x,pts[pts.length-1]-p.y)>50) flush();
      if(!widths.length) offset=Math.max(0,(p.x-b.launch.x)*c+(p.y-b.launch.y)*s-85);
      pts.push(p.x,p.y);
      widths.push(p.size*(1.48+Math.min(1,p.age*2)*1.19));
    }
    flush();
  }
}

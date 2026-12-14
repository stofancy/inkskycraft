// 一次落雷只存实际发生的起止点。下一次转阵不抹掉上一道雷的残光。
import { clamp, smoothstep } from '../core/math';
import type { SpellLayer } from '../gl/spell';
import { RS, type RibbonBatch } from '../gl/ribbons';
import type { Enemy } from './enemy';
import { drawBaguaFrame, drawThunder, guaPos, type FormPose } from './mantra-forms';

type Point=[number,number];
interface Flash {
  id:number;
  at:number;
  from:Point;
  end:Point;
  kind:'lead'|'jump'|'column'|'branch';
}

/** 先引向笔势、弱点或蓄势处，再依次跳向最近的另一个主体。 */
export function chainOrder(targets:Enemy[], first?:Enemy): Enemy[] {
  const route:Enemy[]=[];
  const pool=new Set(targets);
  let next=first && pool.has(first) ? first :
    targets.find(e=>e.data.charging || e.data.shotArmor>1) ?? targets[0];
  while (next && route.length<8) {
    const origin=next;
    route.push(origin);
    pool.delete(origin);
    let best=Infinity;
    for (const e of pool) {
      const d=(e.x-origin.x)**2+(e.y-origin.y)**2;
      if (d<best) { best=d; next=e; }
    }
    if (!pool.size) break;
  }
  return route;
}

export class ThunderWheel {
  targets:Enemy[]=[];
  hit=new Set<Enemy>();
  at=-9;
  done=8;
  previous?:Point;
  private count=0;
  private lit=new Float64Array(8).fill(-9);
  private arcs:Flash[]=[];
  private start=0;
  private sense=1;

  begin(targets:Enemy[], p:FormPose, at:number, round:number) {
    this.at=at;
    this.targets=targets;
    this.hit.clear();
    this.previous=undefined;
    this.done=0;
    const e=targets[0];
    const heading=e ? Math.atan2(e.x-p.cx,(p.cy-e.y)/Math.cos(p.pitch??0)) : 0;
    this.start=(Math.round((heading-(p.rot ?? 0))*4/Math.PI)+80)%8;
    this.sense=round%2 ? 1 : -1;
  }
  point(p:FormPose,k:number,at:number,end?:Point) {
    const index=(this.start+this.sense*k+8)%8;
    this.lit[index]=at;
    const from=guaPos(p,index);
    if (end) {
      this.arcs.push({id:++this.count,at,from:this.previous ?? from,end,kind:this.previous?'jump':'lead'});
      this.previous=end;
    }
    return from;
  }
  column(x:number,y:number,targets:Enemy[],at:number) {
    this.done=8;
    this.previous=[x,y];
    this.lit.fill(at);
    this.arcs.push({id:++this.count,at,from:[x,-60],end:[x,y],kind:'column'});
    for (const e of targets) this.arcs.push({id:++this.count,at,from:[x,clamp(e.y-100,40,y-38)],
      end:[e.x,e.y],kind:'branch'});
  }
  draw(layer:SpellLayer, back:RibbonBatch, front:RibbonBatch, p:FormPose, compact:boolean, reduced:boolean) {
    const {T,R,cx,cy,alpha}=p, sp=layer.sprites;
    const turn=p.rot ?? 0, impact=1-smoothstep(.03,.19,T-this.at);
    const vapor=smoothstep(.96,1.35,T)*(1-smoothstep(2.58,3.05,T));
    if (!compact && vapor>.01) {
      const angle=turn+(this.start+this.sense*(this.done-1))*Math.PI/4-Math.PI/2;
      layer.storm={x:cx,y:cy,r:197+R*.59,age:T,alpha:vapor,angle,flash:impact*.66};
    }
    if (alpha>.01) {
      drawBaguaFrame(back,p);
      const bloom=smoothstep(1.08,1.37,T);
      const ring=bloom*(195+(R*.94))*(1+impact*.05);
      if (ring>3) {
        // 太极与双龙铜环反向旋动。落雷时刻随八卦绕行，金色从内圈传到卦爻。
        sp.add({tex:'purple-taiji',x:cx,y:cy,w:ring*1.1,h:ring*1.1,
          rot:-turn*1.4,alpha:alpha*bloom,wob:.003,dome:ring*.05,pitch:p.pitch});
        sp.add({tex:'drum',x:cx,y:cy,w:ring,h:ring,rot:turn*.54-.2,
          alpha:alpha*bloom,wob:0,glow:.055+impact*.29,dome:ring*(.105+.072*impact),pitch:p.pitch});
      }
      for (let k=0; k<8; k++) {
        const appear=smoothstep(.96+.031*k,1.13+.031*k,T);
        const a=alpha*appear*smoothstep(73,160,R);
        if (a<.01) continue;
        const amp=1-smoothstep(.011,.112,T-this.lit[k]);
        const [x,y]=guaPos(p,k);
        const w=.60*R*(1+amp*.13);
        // 八枚卦牌依次从刃面翻到正面。闪电只从实际亮起的卦位发出。
        const bank=reduced ? 0 : (1-appear)*1.45-.49*amp;
        sp.add({tex:'purple-gua',cell:k,x,y,w,h:w,rot:turn+k*Math.PI/4,alpha:a,glow:amp*.78,wob:0,
          dome:.094*w,pitch:p.pitch,bank});
        if (!compact && amp>.12) {
          const q=guaPos(p,k,-R*.43);
          drawThunder(front,x,y,72+k,T,.69*a*amp,q);
          if (amp>.46) {
            const endpoint=guaPos(p,k,R*(.51+.10*Math.cos(k*8)));
            drawThunder(back,...endpoint,k+124,T,.83*a*amp,[x,y],1.15);
          }
        }
      }
    }
    let live=0;
    for (const flash of this.arcs) {
      const {id,from,end,at,kind}=flash, dt=T-at;
      const main=kind==='column', branch=kind==='branch', lead=kind==='lead';
      const life=main ? .50 : branch ? .30 : .22;
      if (dt>=life) continue;
      this.arcs[live++]=flash;
      const a=(1-smoothstep(main ? .11:.02,life,dt))*(reduced ? .56:1);
      const [x,y]=end;
      // 主雷只在云顶保留一片淡淡的手绘辉光，粗细、分叉与接点由雷路确定。
      if (main || lead) sp.add({tex:'purple-bolt',x,y:y+7,ax:.5,ay:1,w:main?375:138,h:y+85,
        alpha:a*(main ? .43:.28),glow:.09,wob:.018,seed:id});
      if (reduced || compact && !main) {
        front.line(...from,x,y,main?19:7,RS.MantraLightning,1.21,.44,2.83,a);
      } else {
        drawThunder(front,x,y,id,T,a,from,main ? 2.25 : lead ? 1.23 : 1);
        if (main) {
          for (const side of [-1,1]) {
            const ex=clamp(x+side*(268+62*Math.sin(id)),43,857);
            drawThunder(front,ex,y*.46,16+side,T,a*.83,[x,y*.18],1.13);
            drawThunder(front,x,y*.81,27+side,T,a*.73,[ex,y*.46],.88);
          }
        }
        if (lead) drawThunder(back,x,y,id+40,T,a*.70);
      }
    }
    this.arcs.length=live;
  }
}

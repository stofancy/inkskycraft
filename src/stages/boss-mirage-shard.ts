// 巨壳炸开的碎片。壳顺着放射棱裂，所以每片都是两道棱夹着的一段弧，靠唇的大、靠铰链的小。
// 大片飞得慢、转得慢，小片飞得快；飞高了再落回水面，落点由战斗那边溅水花。
import { TAU } from './boss-kit';
import { onShell, ray, SECTORS } from './boss-mirage-shell';

export interface Shard {
  side:number;
  /** 占哪两道棱之间、从棱上哪里断到哪里。 */
  q0:number; q1:number; r0:number; r1:number;
  /** 上下两条断口的锯齿。 */
  jag:[readonly number[],readonly number[]];
  x:number; y:number; z:number;
  /** 起飞时壳面在这里本来多高。 */
  z0:number;
  vx:number; vy:number; vz:number;
  /** 绕哪根轴翻，一秒翻多少。 */
  axis:number; tumble:number; spin:number;
  /** 0～1，越大越沉。 */
  heft:number;
  land:number; wet:boolean;
}
export const FALL=1500;

/** 断口上 q 处的锯齿深浅。 */
export function jagged(cut:readonly number[],f:number) {
  const x=f*(cut.length-1), i=Math.min(cut.length-2,Math.floor(x));
  return cut[i]+(cut[i+1]-cut[i])*(x-i);
}

export function shatter(phi:number,rnd:()=>number):Shard[] {
  const out:Shard[]=[];
  const cut=(deep:number)=>[0,1,2,3,4].map(()=>(rnd()-.5)*deep);
  const add=(side:number,q0:number,q1:number,r0:number,r1:number,jag:Shard['jag'])=>{
    const [u,v]=ray((q0+q1)/2,(r0+r1)/2), [x,y,z]=onShell(u,v,phi,side);
    const heft=Math.min(1,(q1-q0)*(r1-r0)*(.35+r1)*1.9), quick=1-heft;
    // 从壳心往四面推，靠唇的贴着水面往外，靠铰链的往上抛。
    const away=Math.atan2(y-600+(rnd()-.5)*160,(x-450)*1.25+(rnd()-.5)*160), push=130+170*rnd()+(430+300*rnd())*quick*quick;
    const vz=430+260*rnd()+420*quick*rnd(), high=Math.min(420,z*.45);
    out.push({side,q0,q1,r0,r1,jag,x,y,z:high,z0:z,vx:Math.cos(away)*push,vy:Math.sin(away)*push,vz,
      axis:rnd()*TAU,tumble:(rnd()<.5?-1:1)*(1.5+1.3*rnd()+7*quick*quick*rnd()),spin:(rnd()-.5)*(1+5*quick),heft,
      land:(vz+Math.sqrt(vz*vz+2*FALL*high))/FALL,wet:false});
  };
  for(const side of [1,-1]) {
    for(let q=0;q<SECTORS;q++) {
      // 一瓣断成两三截，断在哪里各不相同；中间的大瓣有时再竖着劈开。
      const breaks=[.1,.36+.16*rnd(),...(rnd()<.55?[.68+.1*rnd()]:[]),1], split=rnd()<.4?.36+.28*rnd():1;
      let low=cut(.05);
      for(let i=0;i<breaks.length-1;i++) {
        const last=i===breaks.length-2, high=last?[0,0,0,0,0]:cut(.13);
        if(last && split<1) { add(side,q,q+split,breaks[i],1,[low,high]); add(side,q+split,q+1,breaks[i]+.04,1,[low,high]); }
        else add(side,q,q+1,breaks[i],breaks[i+1],[low,high]);
        low=high;
      }
    }
    // 崩出来的小碴子。
    for(let i=0;i<22;i++) {
      const q=.3+rnd()*(SECTORS-.75), r=.25+.7*rnd(), s=.05+.05*rnd();
      add(side,q,q+s*2.2,r,Math.min(1,r+s*1.5),[cut(.04),cut(.04)]);
    }
  }
  return out;
}

/** 飞出去 t 秒后在哪。入水以后停在原处往下沉。 */
export function fly(s:Shard,t:number) {
  const k=Math.min(t,s.land), e=(1-Math.exp(-.8*k))/.8;
  return {x:s.x+s.vx*e,y:s.y+s.vy*e,z:Math.max(0,s.z+s.vz*k-FALL*k*k/2)};
}

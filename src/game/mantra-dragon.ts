// 青龙的游姿由龙骨决定。出水、换道、回旋共用同一条按弧长采样的轨迹。
import { clamp, smoothstep } from '../core/math';
import type { BombSprites } from '../gl/bomb-sprites';
import { RS, type RibbonBatch } from '../gl/ribbons';
import { Route } from './mantra-route';
import type { FormPose } from './mantra-forms';

const rise = new Route(0, 0, -.38)
  .bend(255, -278, -222, -246, 12, 1)
  .bend(218, 284, 135, 248, -60, 1)
  .bend(142, 0, -116, 0, -290, 1);
const N = 31, LENGTH = 1230;
type Joint = { x:number; y:number; h:number; r:number };
type Claw = Joint & { joint:number; side:number; size:number; rot:number; ax:number; ay:number };
export interface Spine {
  joints: Joint[];
  claws: Claw[];
  hs: number;
  scale: number;
  length: number;
  reveal: number;
}

/** 每趟都在画面内亮出折返。首冲向锁定的纵列，三阶再用一圈半水涡收龙。 */
export function dragonRoute(cx:number, cy:number, aim:number, grade:number) {
  const route = new Route(cx, cy+rise.end.y);
  const side = aim>=cx ? 1 : -1;
  const cuts:number[] = [];
  const speed=[1470,1990,2370,2750][grade];
  if (!grade) {
    const lane=clamp(aim,110,790);
    route.bend(212,lane,246,lane,-420,speed);
  } else {
    const x=clamp(aim, 340,560);
    route.bend(Math.max(107,(route.end.y-160)*.66),x-side*114,158,x,158,speed)
      .bend(151,450+side*266,226,450+side*266,387,speed);
    cuts.push(route.total);
    if (grade===1) {
      route.bend(378,450-side*281,723,450-side*229,1590,speed);
    } else {
      route.bend(271,450-side*245,561,450-side*245,834,speed);
      cuts.push(route.total);
      route.bend(302,450+side*221,1134,450+side*221,821,speed);
      if (grade===2) route.bend(406,x,375,x,-427,speed);
      else {
        route.line(221,speed);
        cuts.push(route.total);
        route.arc(221,-side*Math.PI,speed).arc(162,-side*Math.PI*.95,speed*.84);
      }
    }
  }
  cuts.push(route.total);
  return {route,cuts};
}

export class WaterDragon {
  private readonly water = new Float32Array(N*10);
  private readonly line = new Float32Array(N*2);
  private readonly widths = new Float32Array(N);

  pose(p:FormPose, route:Route|null, growth:number, burst:number, release:number): Spine {
    const u=clamp((p.T-burst)/(release-burst),0,1);
    const reveal=smoothstep(0,.23,u);
    // 龙头冲出画面后仍牵引尾鳍继续游出，只有回旋收招才原地入水。
    const follow=route && (route.end.y<0 || route.end.y>1200)
      ? Math.max(0,p.T-release-route.total)*2680 : 0;
    const distance=rise.at(rise.total*u).d+(route?.at(p.T-release).d ?? 0)+follow;
    const length=Math.min(distance,LENGTH);
    const scale=(.65+.35*reveal)*(.95+.05*p.tau)*growth;
    const hs=252*scale*(.93+.07*smoothstep(.56,.88,u));
    const joints:Joint[]=[], claws:Claw[]=[];
    for (let i=0;i<N;i++) {
      const f=i/(N-1), behind=f*length, d=distance-behind-rise.end.d;
      const q=route && d>0 ? route.atDistance(d) : rise.atDistance(rise.end.d+d);
      const h=q.h;
      const sway=Math.sin(behind*.011-p.T*9)*f*(7+13*f)*reveal;
      const x=q.x+(d>0 ? 0 : p.cx)+Math.cos(h)*sway;
      const y=q.y+(d>0 ? 0 : p.cy)+Math.sin(h)*sway;
      const r=scale*(57-32*f**1.6);
      joints.push({x,y,h,r});
      if ((i===6 || i===20) && length>740) {
        for(const side of [-1,1]) {
          // 前后足错半拍。向前抓到最远的一刻，爪尖和伤害位置一起探出。
          const step=Math.sin(13*p.T+side*1.4+(i===6 ? 0 : Math.PI));
          const size=(i===6 ? 185 : 161)*scale*smoothstep(740,1010,length);
          const rot=h+side*(.18+.62*step-(i===6 ? 0 : .91));
          const ax=x+Math.cos(h)*r*.68*side, ay=y+Math.sin(h)*r*.68*side;
          const dx=size*.57*side, dy=-size*.27;
          claws.push({joint:i,ax,ay,h,r:size*.2,size,rot,side,
            x:ax+dx*Math.cos(rot)-dy*Math.sin(rot), y:ay+dx*Math.sin(rot)+dy*Math.cos(rot)});
        }
      }
    }
    return {joints,claws,hs,length,scale,reveal};
  }

  draw(sp:BombSprites, ribbon:RibbonBatch, p:FormPose, s:Spine, simple:boolean) {
    const {joints,hs,length,scale}=s, a=p.alpha*s.reveal;
    if (a<.01) return;
    const data=this.water;
    for (let i=0;i<N;i++) {
      const q=joints[i], f=i/(N-1);
      const half=q.r*(1.84+.21*Math.sin(i*.72-p.T*12));
      for (let k=0;k<2;k++) {
        const j=10*i+k*5, off=half*(2*k-1);
        data[j]=q.x+Math.cos(q.h)*off; data[j+1]=q.y+Math.sin(q.h)*off;
        data[j+2]=f*length/522-p.T*.81; data[j+3]=k;
        data[j+4]=a*.61*(1-smoothstep(.86,1,f));
      }
    }
    sp.addStrip({tex:'blue-strip',data,count:N,glow:.07,top:true,arch:36*scale,
      sweep:77*scale*Math.sin(p.T*3),twist:37*scale*Math.cos(p.T*4.4)});
    if (!simple) for (const side of [-1,1]) {
      for (let i=0;i<N;i++) {
        const q=joints[i], r=q.r*side*(1.4+.27*Math.cos(p.T*11-i*.72));
        this.line[i*2]=q.x+Math.cos(q.h)*r;
        this.line[i*2+1]=q.y+Math.sin(q.h)*r;
        this.widths[i]=Math.sqrt(Math.sin(i*Math.PI/(N-1)))*(22+15*Math.sin(i*.94-p.T*8+side));
      }
      ribbon.strip(this.line,this.widths,RS.Surf,.018,.27,.36,.39*a,N);
    }
    const tail=joints[N-1], tailH=scale*225*smoothstep(80,790,length);
    if (tailH>1) sp.add({tex:'loong',cell:1,x:tail.x,y:tail.y,w:tailH,h:tailH,ax:.485,ay:.12,
      rot:tail.h+Math.sin(p.T*13)*.29,alpha:a,glow:.05,top:true,wob:0,dome:tailH*.09,bank:.5*Math.sin(p.T*10)});
    // 小段互相压住鳞缘，末端收尖。幼龙出水时按实际长度增加节数，避免所有鳞片堆在一点。
    const stride=Math.max(1,Math.ceil((simple ? 1.85 : 1)*LENGTH/Math.max(1,length*1.08)));
    for (let i=N-1;i>0;i-=stride) {
      const q=joints[i];
      for (const arm of s.claws) if (arm.joint<=i && arm.joint>i-stride) {
        sp.add({tex:'loong',cell:2,x:arm.ax,y:arm.ay,w:arm.size,h:arm.size,rot:arm.rot,
          flip:arm.side>0,ax:.81,ay:.64,alpha:a,glow:.045,wob:0,top:true,dome:arm.size*.13,bank:arm.side*.3});
      }
      const w=q.r*2.73;
      sp.add({tex:'loong',cell:0,x:q.x,y:q.y,w,h:Math.max(simple?129:80,w*.97),rot:q.h,
        ax:.514,ay:.51,alpha:a,glow:.03,wob:0,top:true,dome:q.r*.84,bank:.29*Math.sin(p.T*7-i*.46)});
    }
    const head=joints[0];
    // 耳后鬃鳍顺着水势展开，龙角从鬃毛之上掠过。
    if (!simple) for (const side of [-1,1]) {
      const h=head.h, fin=hs*(.48+.055*Math.sin(p.T*13+side));
      sp.add({tex:'loong',cell:3,
        x:head.x+hs*(Math.cos(h)*side*.21-Math.sin(h)*.08),
        y:head.y+hs*(Math.sin(h)*side*.21+Math.cos(h)*.08),
        w:fin*.67,h:fin,ax:.5,ay:.12, flip:side>0, rot:h-side*(.47+.24*Math.sin(p.T*15)),
        alpha:a*.94,wob:.003,glow:.08,top:true});
    }
    sp.add({tex:'azure',x:head.x,y:head.y,w:hs,h:hs,ax:.50,ay:.4,
      rot:head.h,alpha:a,glow:.055,top:true,wob:0,dome:hs*.21,bank:.22*Math.sin(p.T*6.4)});
  }
}

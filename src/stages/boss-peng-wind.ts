// 鹏扇出来的风、夹在风里的羽刃，和玩家一笔刮起来的风。
// 鹏的风把人往后往旁边推；笔往哪边画，那一笔就往哪边刮，近处的羽刃跟着飞走。
import type { World } from '../game/world';
import { TAU, clamp01, mix, smooth } from './boss-kit';
import { segDist2 } from '../core/math';

export interface Spot { x:number; y:number; tx:number; ty:number }
/** 风先吹动絮羽，过这么久才吹得动机体。 */
export const FLUFF=.65;
/** 一笔刮起的风管多宽、吹多久。 */
export const REACH=90, GUST=.5;

const N=56;
/** 三次贝塞尔。 */
export function curve(p:readonly number[],n=40) {
  const out:number[]=[];
  for(let i=0;i<=n;i++) {
    const t=i/n, u=1-t, a=u*u*u, b=3*u*u*t, c=3*u*t*t, d=t*t*t;
    out.push(a*p[0]+b*p[2]+c*p[4]+d*p[6],a*p[1]+b*p[3]+c*p[5]+d*p[7]);
  }
  return out;
}

export class Gale {
  readonly pts=new Float32Array(N*2);
  len=0;
  wide=105;
  /** 起风的时刻，和吹得动人以后还能吹多久。 */
  life=2.5;
  readonly seed:number;
  /** 首尾相接的一圈，扶摇用。 */
  loop=false;
  /** 走到第几成了，扶摇是边飞边成形的。 */
  grown=1;
  constructor(readonly at:number, path:readonly number[], readonly side:number) {
    this.seed=(at*7.13+side*2.7)%TAU;
    this.lay(path);
  }
  /** 按等距重新取点。 */
  lay(path:readonly number[]) {
    const m=path.length/2, d=new Float32Array(m);
    for(let i=1;i<m;i++) d[i]=d[i-1]+Math.hypot(path[i*2]-path[i*2-2],path[i*2+1]-path[i*2-1]);
    this.len=d[m-1];
    for(let i=0,j=1;i<N;i++) {
      const s=this.len*i/(N-1);
      while(j<m-1 && d[j]<s) j++;
      const k=d[j]>d[j-1] ? (s-d[j-1])/(d[j]-d[j-1]) : 0;
      this.pts[i*2]=mix(path[j*2-2],path[j*2],k); this.pts[i*2+1]=mix(path[j*2-1],path[j*2+1],k);
    }
  }
  spot(s:number,out:Spot={x:0,y:0,tx:0,ty:1}):Spot {
    if(this.loop) s=((s%this.len)+this.len)%this.len;
    const f=clamp01(s/this.len)*(N-1), i=Math.min(N-2,Math.floor(f)), k=f-i, p=this.pts;
    const x=p[i*2], y=p[i*2+1], dx=p[i*2+2]-x, dy=p[i*2+3]-y, l=Math.hypot(dx,dy)||1;
    out.x=x+dx*k; out.y=y+dy*k; out.tx=dx/l; out.ty=dy/l;
    return out;
  }
  near(x:number,y:number) {
    const p=this.pts, end=Math.max(1,Math.round((N-1)*this.grown));
    let best=Infinity, s=0;
    for(let i=0;i<end;i++) {
      const ax=p[i*2], ay=p[i*2+1], ex=p[i*2+2]-ax, ey=p[i*2+3]-ay, l=ex*ex+ey*ey||1;
      const u=clamp01(((x-ax)*ex+(y-ay)*ey)/l), d=(ax+ex*u-x)**2+(ay+ey*u-y)**2;
      if(d<best) { best=d; s=(i+u)/(N-1)*this.len; }
    }
    return {d:Math.sqrt(best),s};
  }
  /** 此刻有多大劲，0～1。絮羽阶段是 0。 */
  force(t:number) {
    const age=t-this.at-FLUFF;
    if(age<0) return 0;
    return smooth(age/.18)*smooth((this.life-age)/.35);
  }
  /** 画面上有多浓。絮羽阶段先看得见一层淡的。 */
  show(t:number) {
    const age=t-this.at, left=FLUFF+this.life-age;
    return smooth(age/.3)*(age<FLUFF ? .5 : mix(.5,1,smooth((age-FLUFF)/.16)))*smooth(left/.45);
  }
  over(t:number) { return t>this.at+FLUFF+this.life; }
}

/** 一片羽刃。ride 顺着鹏的风走，free 脱了风照直飞，back 被笔刮回去，只会一次，也不再伤玩家。 */
export interface Blade {
  gale?:Gale; s:number; off:number; v:number;
  x:number; y:number; angle:number; flip:number; spin:number;
  state:'ride'|'free'|'back'; vx:number; vy:number; at:number; side:number; gone:number;
  /** 刮回去以后追着谁。 */
  aim?:()=>{x:number;y:number};
}
/** 笔刮起的一阵风。pts 沿运笔方向，末尾顺势多出去一截。 */
export interface Gust { pts:number[]; at:number; len:number }

export class Winds {
  readonly gales:Gale[]=[];
  readonly blades:Blade[]=[];
  readonly gusts:Gust[]=[];
  /** 刮走的羽刃大致朝着谁飞，就算朝准了。 */
  seek:(x:number,y:number,dir:number)=>(()=>{x:number;y:number})|undefined=()=>undefined;
  /** 风推机体的速度。 */
  power=150;
  /** 羽刃打到首领身上。返回真就算命中。 */
  struck:(b:Blade)=>boolean=()=>false;
  private readonly q:Spot={x:0,y:0,tx:0,ty:1};
  constructor(private readonly w:World) {}

  blow(path:readonly number[],side:number,life=2.5) {
    const g=new Gale(this.w.t,path,side);
    g.life=life;
    this.gales.push(g);
    this.w.sfx('boss:gale',{vol:.75,pan:side*.45});
    return g;
  }
  ride(gale:Gale,s:number,off:number,v:number,x:number,y:number,side:number) {
    this.blades.push({gale,s,off,v,x,y,angle:Math.PI/2,flip:this.w.fx.rng.next()*TAU,spin:3+3*this.w.fx.rng.next(),
      state:'ride',vx:0,vy:0,at:this.w.t,side,gone:0});
  }
  /** 收笔，顺着运笔方向刮一阵。 */
  gust(pts:readonly number[]) {
    const n=pts.length, out=pts.slice();
    let i=n-4;
    while(i>0 && Math.hypot(pts[n-2]-pts[i],pts[n-1]-pts[i+1])<50) i-=2;
    const dx=pts[n-2]-pts[i], dy=pts[n-1]-pts[i+1], l=Math.hypot(dx,dy)||1;
    for(let k=1;k<=4;k++) out.push(pts[n-2]+dx/l*k*35,pts[n-1]+dy/l*k*35);
    let len=0;
    for(let k=2;k<out.length;k+=2) len+=Math.hypot(out[k]-out[k-2],out[k+1]-out[k-1]);
    this.gusts.push({pts:out,at:this.w.t,len});
  }
  /** 那一处的风往哪边吹。离得远就没有。 */
  private blown(g:Gust,x:number,y:number):number|undefined {
    let best=REACH**2, dir:number|undefined;
    for(let i=2;i<g.pts.length;i+=2) {
      const ax=g.pts[i-2], ay=g.pts[i-1], bx=g.pts[i], by=g.pts[i+1];
      if(Math.hypot(bx-ax,by-ay)<.5) continue;
      const d=segDist2(x,y,ax,ay,bx,by);
      if(d<best) { best=d; dir=Math.atan2(by-ay,bx-ax); }
    }
    return dir;
  }
  clear() {
    for(const g of this.gales) g.life=Math.min(g.life,Math.max(.2,this.w.t-g.at-FLUFF+.35));
    for(const b of this.blades) if(b.state!=='back') this.shed(b);
  }
  shed(b:Blade) {
    if(b.gone) return;
    b.gone=this.w.t;
    this.w.fx.burst(b.x,b.y,5,130,[1.9,1.35,.5],.4);
  }

  tick(dt:number,hurt:(x:number,y:number)=>void) {
    const {w,gales,blades,q}=this, t=w.t, p=w.player;
    for(let i=gales.length;i--;) {
      const g=gales[i];
      if(g.over(t)) { for(const b of blades) if(b.gale===g) this.loose(b); gales.splice(i,1); continue; }
      const f=g.force(t);
      if(f<=0) continue;
      if(p.alive && p.entering<=0 && !w.trial) {
        const n=g.near(p.x,p.y), k=f*smooth((g.wide-n.d)/34);
        if(k>0) {
          g.spot(n.s,q);
          const v=this.power*k;
          p.x=Math.max(26,Math.min(874,p.x+q.tx*v*dt)); p.y=Math.max(300,Math.min(1164,p.y+q.ty*v*dt));
        }
      }
      // 寻常的弹也被风带偏一点。
      for(const b of w.bullets.list) {
        if(b.dead||b.hard||b.warning) continue;
        const n=g.near(b.x,b.y);
        if(n.d>g.wide) continue;
        g.spot(n.s,q);
        const a=Math.atan2(q.ty,q.tx), d=Math.atan2(Math.sin(a-b.angle),Math.cos(a-b.angle));
        b.angle+=d*Math.min(1,dt*f*1.6);
      }
    }
    for(let i=this.gusts.length;i--;) {
      const g=this.gusts[i];
      if(t-g.at>1) { this.gusts.splice(i,1); continue; }
      if(t-g.at>GUST) continue;
      for(const b of blades) {
        if(b.gone || b.state==='back') continue;
        const dir=this.blown(g,b.x,b.y);
        if(dir===undefined) continue;
        if(!w.brush.active) w.brush.landed();
        b.state='back'; b.gale=undefined; b.aim=this.seek(b.x,b.y,dir); b.at=t;
        b.vx=Math.cos(dir)*760; b.vy=Math.sin(dir)*760;
        w.fx.burst(b.x,b.y,8,220,[2.1,1.6,.7],.4);
        w.sfx('boss:paper_swift',{vol:.55,pan:(b.x-450)/500});
      }
      // 小弹轻，也只是被吹歪。
      for(const b of w.bullets.list) {
        if(b.dead||b.hard) continue;
        const dir=this.blown(g,b.x,b.y);
        if(dir!==undefined) b.angle+=Math.atan2(Math.sin(dir-b.angle),Math.cos(dir-b.angle))*Math.min(1,dt*3.2);
      }
    }
    for(let i=blades.length;i--;) {
      const b=blades[i], g=b.gale;
      if(b.gone) { if(t-b.gone>.3) blades.splice(i,1); continue; }
      const px=b.x, py=b.y;
      if(g) {
        b.s+=b.v*dt;
        // 风还没起来的时候，羽毛从翅膀上飘向风口。
        g.spot(Math.max(0,b.s),q);
        const o=b.off*Math.cos(t*2.3+b.flip), tx=q.x-q.ty*o, ty=q.y+q.tx*o, k=1-Math.exp(-dt*(b.s<0 ? 3.2 : 14));
        b.x+=(tx-b.x)*k; b.y+=(ty-b.y)*k;
        if(b.s>g.len+40 && !g.loop) this.loose(b);
      } else {
        if(b.aim) {
          const o=b.aim(), l=Math.hypot(o.x-b.x,o.y-b.y)||1, k=1-Math.exp(-dt*7);
          b.vx+=((o.x-b.x)/l*900-b.vx)*k; b.vy+=((o.y-b.y)/l*900-b.vy)*k;
        }
        b.x+=b.vx*dt; b.y+=b.vy*dt;
      }
      if(b.state==='back' && this.struck(b)) { this.shed(b); continue; }
      if(dt>0) {
        const vx=(b.x-px)/dt, vy=(b.y-py)/dt;
        if(Math.hypot(vx,vy)>60) { const a=Math.atan2(vy,vx); b.angle+=Math.atan2(Math.sin(a-b.angle),Math.cos(a-b.angle))*Math.min(1,dt*12); }
      }
      b.flip+=b.spin*dt*(b.state==='back' ? 3 : 1);
      if(b.x<-140||b.x>1040||b.y<-200||b.y>1330) { if(t-b.at>.6) blades.splice(i,1); continue; }
      if(b.state==='back') continue;
      if(p.bombT>0 && Math.hypot(b.x-p.x,b.y-p.y)<420) { this.shed(b); continue; }
      if(!p.alive || t-b.at<.35 || g&&b.s<0) continue;
      const c=Math.cos(b.angle)*40, s=Math.sin(b.angle)*40;
      if(segDist2(p.x,p.y,b.x-c,b.y-s,b.x+c,b.y+s)<15**2) { hurt(b.x,b.y); this.shed(b); }
    }
  }
  private loose(b:Blade) {
    const a=b.angle, v=Math.max(330,b.v*.9);
    b.gale=undefined; b.vx=Math.cos(a)*v; b.vy=Math.sin(a)*v;
    if(b.state==='ride') b.state='free';
  }
}

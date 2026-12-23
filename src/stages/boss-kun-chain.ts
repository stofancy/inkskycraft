// 钉子和铁链。笔锋穿过链子就挂住，再往外拉：松的一侧拉得动，钉帽翘起来；紧的一侧只会绷响。
import type { Enemy } from '../game/enemy';
import type { World } from '../game/world';
import { clamp01, mix } from './boss-kit';
import { project, type Vec } from './boss-kun-rig';

export interface Point { x:number; y:number; z:number }

export class Nail {
  part?:Enemy;
  /** 链子两头在画面上的位置。a 是钉环，b 是城上的铜桩。 */
  readonly a:Point={x:0,y:0,z:0};
  readonly b:Point={x:0,y:0,z:0};
  /** 脑门上的大钉两边各拴一条，另一头在这里。 */
  twin?:Point;
  /** 钉子扎进皮肤的地方，和钉身朝外的方向（画面坐标）。 */
  readonly root:Point={x:0,y:0,z:0};
  axis={x:0,y:-1};
  scale=1;
  /** 链子有多松，0 绷直，1 垂下来晃。 */
  slack=0;
  swing=0; private swingV=0;
  /** 已经松动了多少，拔一半放手也留着。 */
  loose=0;
  /** 此刻被拉出来多少。松手回弹。 */
  pull=0; private pullV=0;
  pullX=0; pullY=0;
  /** 锁座被重炮轰裂了，不管松紧都拔得动。 */
  cracked=false;
  /** 拔出来的时刻。 */
  outAt=Infinity;
  fly={x:0,y:0,vx:0,vy:0,angle:0,spin:0};
  /** 绷响以后过了多久，画抖动用。 */
  twang=9;
  private clock=0;
  constructor(readonly s:number, readonly q:number, readonly station:number, readonly side:number, readonly size=1) {}
  get out() { return this.outAt<Infinity; }
  /** 拉出多少像素才拔得下来。松动过的省力。 */
  get need() { return (this.cracked?95:150)*(1-.4*this.loose); }

  step(dt:number, kick:number) {
    this.twang+=dt; this.clock+=dt;
    // 链子按弹簧晃，松的时候晃得开。
    this.swingV+=(-this.swing*46-this.swingV*2.4+kick)*dt;
    this.swing+=this.swingV*dt;
    this.pullV+=(-this.pull*320-this.pullV*17)*dt;
    this.pull=Math.max(-.25,this.pull+this.pullV*dt);
    if(this.out) {
      const f=this.fly;
      f.x+=f.vx*dt; f.y+=f.vy*dt; f.vy+=520*dt; f.angle+=f.spin*dt;
    }
  }
  hold(pull:number) { this.pull=pull; this.pullV=0; }

  /** 链子走过的折线。钩住时从钉环绷到笔尖，再绷回铜桩。 */
  line(out:Point[], count:number, tip?:{x:number;y:number}, b=this.b):Point[] {
    const {a}=this, dx=b.x-a.x, dy=b.y-a.y, len=Math.hypot(dx,dy)||1;
    // 紧链绷成一条直线，细细地颤；硬拽过一下颤得更凶。松链整条坠下来，左右晃荡。
    const age=this.twang, jolt=age<.6?Math.sin(age*95)*9*(1-age/.6):0, hum=(1-this.slack)*(1.7*Math.sin(this.clock*71+this.s*40)+jolt);
    const nx=-dy/len, ny=dx/len;
    const out0=Math.sign(nx*(this.side||b.x-a.x))||1, sag=len*.3*this.slack, sway=this.slack*(this.swing*95+Math.sin(this.clock*4.2+this.s*9)*(26+len*.17));
    const cx=(a.x+b.x)/2+nx*out0*sag+sway+nx*hum*2, cy=(a.y+b.y)/2+ny*out0*sag+this.slack*(165+len*.55)+ny*hum*2;
    const l1=tip?Math.hypot(tip.x-a.x,tip.y-a.y):0, l2=tip?Math.hypot(tip.x-b.x,tip.y-b.y):0, cut=tip?l1/(l1+l2||1):0;
    for(let i=0;i<=count;i++) {
      const u=i/count, p=out[i]??(out[i]={x:0,y:0,z:0});
      if(tip) {
        const first=u<cut, k=first?u/(cut||1):(u-cut)/(1-cut||1), s=first?a:tip, e=first?tip:b;
        p.x=mix(s.x,e.x,k); p.y=mix(s.y,e.y,k);
      } else {
        const v=1-u;
        p.x=v*v*a.x+2*u*v*cx+u*u*b.x; p.y=v*v*a.y+2*u*v*cy+u*u*b.y;
      }
      p.z=mix(a.z,b.z,u)+16+150*this.slack;
    }
    out.length=count+1;
    return out;
  }
}

/** 笔锋从链子上挂过。 */
export interface Hook { nail:Nail; end:Point; x:number; y:number; tip:{x:number;y:number}; from:number; travel:number; dead:boolean }

const cross=(ax:number,ay:number,bx:number,by:number,cx:number,cy:number,dx:number,dy:number)=>{
  const d=(bx-ax)*(dy-cy)-(by-ay)*(dx-cx);
  if(Math.abs(d)<1e-6) return;
  const u=((cx-ax)*(dy-cy)-(cy-ay)*(dx-cx))/d, v=((cx-ax)*(by-ay)-(cy-ay)*(bx-ax))/d;
  return u>=0&&u<=1&&v>=-.04&&v<=1.04?{x:ax+(bx-ax)*u,y:ay+(by-ay)*u}:undefined;
};
const near=(px:number,py:number,ax:number,ay:number,bx:number,by:number)=>{
  const dx=bx-ax, dy=by-ay, u=clamp01(((px-ax)*dx+(py-ay)*dy)/(dx*dx+dy*dy||1));
  return Math.hypot(px-ax-dx*u,py-ay-dy*u);
};

/** 管一整场的挂链。每帧喂当前能碰的链子，拉够了回调 pop，绷住了回调 stuck。 */
export class Hooks {
  hook?:Hook;
  private seen=0;
  private pts?:readonly number[];
  private readonly path:Point[]=[];
  constructor(private readonly w:World, private readonly on:{ pop(n:Nail,dx:number,dy:number):void; stuck(n:Nail):void; caught(n:Nail):void }) {}

  update(nails:readonly Nail[], able:(n:Nail)=>boolean) {
    const {brush}=this.w, pts=brush.pts;
    if(!brush.active) {
      this.drop();
      this.seen=0;
      return;
    }
    if(pts!==this.pts) { this.pts=pts; this.seen=0; this.drop(); }
    const n=pts.length;
    if(!this.hook) for(let i=this.seen;i<n;i+=2) {
      // 起笔就按在链子上也算，不用等它划出去。
      const j=Math.max(0,i-2), h=this.touch(nails,pts[j],pts[j+1],pts[i],pts[i+1]);
      if(h) { this.hook={nail:h.nail,end:h.end,x:h.x,y:h.y,tip:{x:h.x,y:h.y},from:i,travel:0,dead:false}; this.on.caught(h.nail); break; }
    }
    this.seen=n;
    const h=this.hook;
    if(!h || h.dead) return;
    if(h.nail.out) { h.dead=true; return; }
    const x=pts[n-2], y=pts[n-1], {a}=h.nail, b=h.end;
    // 往哪边拽都行，横着把链子拉开最省力，顺着链子拉要多走一点。
    h.travel=Math.max(Math.hypot(x-h.x,y-h.y)*.8,near(x,y,a.x,a.y,b.x,b.y)*.95);
    const dx=x-h.x, dy=y-h.y, l=Math.hypot(dx,dy)||1;
    h.nail.pullX=dx/l; h.nail.pullY=dy/l;
    if(able(h.nail)) {
      h.tip.x=x; h.tip.y=y;
      const k=h.travel/h.nail.need;
      h.nail.hold(k*k*.6+k*.4);
      h.nail.loose=Math.max(h.nail.loose,Math.min(.95,k*.9));
      if(k>=1) { h.dead=true; this.on.pop(h.nail,dx/l,dy/l); }
    } else {
      // 绷死的链子只让出一点点。
      const give=16*(1-Math.exp(-h.travel/30));
      h.tip.x=h.x+dx/l*give; h.tip.y=h.y+dy/l*give;
      h.nail.hold(.05*(1-Math.exp(-h.travel/30)));
      if(h.travel>78) { h.dead=true; this.on.stuck(h.nail); }
    }
  }
  /** 当前正拉着这根链子的笔尖。 */
  tipOf(n:Nail,end=n.b) { const h=this.hook; return h && !h.dead && h.nail===n && h.end===end?h.tip:undefined; }
  drop() { this.hook=undefined; }

  private touch(nails:readonly Nail[],ax:number,ay:number,bx:number,by:number) {
    for(const nail of nails) {
      if(nail.out) continue;
      for(const end of nail.twin?[nail.b,nail.twin]:[nail.b]) {
        const p=nail.line(this.path,8,undefined,end);
        for(let i=1;i<p.length;i++) {
          const c=cross(ax,ay,bx,by,p[i-1].x,p[i-1].y,p[i].x,p[i].y);
          if(c) return {nail,end,...c};
          // 触屏手指粗，擦着边也算挂上。
          if(near(bx,by,p[i-1].x,p[i-1].y,p[i].x,p[i].y)<22+12*nail.slack) return {nail,end,x:bx,y:by};
        }
      }
    }
  }
}

/** 把三维的一点写进画面点。 */
export function pin(o:Point,v:Vec) { const p=project(v); o.x=p.x; o.y=p.y; o.z=p.z; return p.k; }

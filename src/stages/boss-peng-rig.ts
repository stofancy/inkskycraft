// 鹏的骨架。上臂、前臂、手掌三节逐级拖后，长羽再各自晚一步，扇一下翅从肩到羽尖要传一小会儿。
// 只算姿势，不知道战斗。身体坐标：原点在躯干正中，x 向右，y 向下（喙的方向），z 朝镜头，1 单位是 loom 为 1 时的一个像素。
import { clamp01, mix, smooth } from './boss-kit';

export interface Vec3 { x:number; y:number; z:number }

/** 肩、肘、腕、翼尖在原画里的位置，已经换成以肩为原点的像素。右翼的数，左翼镜像。 */
export const JOINTS:readonly (readonly [number,number])[]=[[0,0],[151,-18.5],[281,-54],[446,-108]];
export const SHOULDER:readonly [number,number]=[104,-84];
/** 翼画的尺寸和肩在画里的位置。 */
export const WING={w:460,h:225.3,x:7.8,y:110.4};
export const BODY={w:281,h:422};
export const QUILLS=8;
/** 令牌钉在额头的哪里，和它的大小。 */
export const DECREE={y:-14,w:52,h:157};

const BONES=[0,1,2].map(i=>{
  const dx=JOINTS[i+1][0]-JOINTS[i][0], dy=JOINTS[i+1][1]-JOINTS[i][1], len=Math.hypot(dx,dy);
  return {x:JOINTS[i][0],y:JOINTS[i][1],dx:dx/len,dy:dy/len,len,rest:Math.atan2(dy,dx)};
});
const STIFF=[120,74,46], DAMP=[17,11.5,7.6];

/** 一根飞羽：长在哪、朝哪、多长。rate 是跟手的快慢，越靠外越慢。 */
const SOCKETS=Array.from({length:QUILLS},(_,i)=>{
  const k=i/(QUILLS-1);
  return {at:1.12+1.83*k**.86,aim:1.42-1.5*k**.8,len:168+74*k,rate:15-7.5*k};
});

export class Wing {
  /** 目标：lift 负数是抬起、正数是拍下，reach 正数是往镜头前伸，fold 1 是俯冲时收成一束。 */
  lift=0; reach=0; fold=0;
  /** 1 是平时的力道，拍翅那一下调到 3 左右。 */
  snap=1;
  readonly a=[0,0,0]; private readonly av=[0,0,0];
  readonly y=[0,0,0]; private readonly yv=[0,0,0];
  private readonly trail=[0,0,0];
  readonly quill=Array.from({length:QUILLS},()=>({a:0,v:0,grown:1,lost:false,lit:0,wait:0}));
  readonly j:Vec3[]=[0,1,2,3].map(()=>({x:0,y:0,z:0}));
  private readonly dir=[0,1,2].map(()=>({x:1,y:0,z:0,px:0,py:1,pz:0}));

  constructor(readonly side:-1|1) { this.settle(); }

  /** 直接摆到目标姿势，起练时用。 */
  settle() {
    const g=this.goals();
    for(let i=0;i<3;i++) { this.a[i]=this.trail[i]=g[i]; this.y[i]=this.reach*(1-.18*i); this.av[i]=this.yv[i]=0; }
    for(const [i,q] of this.quill.entries()) { q.a=this.host(i); q.v=0; }
    this.solve();
  }
  private goals() {
    const {lift:l,fold:f}=this;
    return [l*.8-f*.72, l*1.02-f*1.16, l*1.12-f*1.36];
  }
  private host(i:number) { const s=SOCKETS[i].at; return s<2 ? mix(this.a[1],this.a[2],clamp01(s-1.35)) : this.a[2]; }

  tick(dt:number) {
    if(!(dt>0)) return;
    const g=this.goals(), k=this.snap;
    const steps=Math.max(1,Math.ceil(dt/.009)), h=dt/steps;
    for(let n=0;n<steps;n++) for(let i=0;i<3;i++) {
      // 后一节跟的是前一节此刻的样子，慢半拍，再慢半拍。
      const want=i ? this.a[i-1]+g[i]-g[i-1] : g[0];
      this.av[i]+=((want-this.a[i])*STIFF[i]*k-this.av[i]*DAMP[i]*Math.sqrt(k))*h;
      this.a[i]+=this.av[i]*h;
      const yaw=i ? this.y[i-1]*.82 : this.reach;
      this.yv[i]+=((yaw-this.y[i])*STIFF[i]*k-this.yv[i]*DAMP[i]*Math.sqrt(k))*h;
      this.y[i]+=this.yv[i]*h;
    }
    for(let i=0;i<3;i++) this.trail[i]+=(this.a[i]-this.trail[i])*(1-Math.exp(-dt*(10-i*1.8)));
    for(const [i,q] of this.quill.entries()) {
      const r=SOCKETS[i].rate;
      for(let n=0;n<steps;n++) { q.v+=((this.host(i)-q.a)*r*r*.9-q.v*r*.95)*h; q.a+=q.v*h; }
      if(q.lost) q.grown=Math.max(0,q.grown-dt*5);
      else if((q.wait-=dt)<=0) q.grown=Math.min(1,q.grown+dt*1.3);
    }
    this.solve();
  }

  private solve() {
    const o=this.j[0]; o.x=SHOULDER[0]; o.y=SHOULDER[1]; o.z=-14;
    for(let i=0;i<3;i++) {
      const b=BONES[i], d=this.dir[i], a=b.rest+this.a[i], c=Math.cos(this.y[i]);
      d.x=Math.cos(a)*c; d.y=Math.sin(a)*c; d.z=Math.sin(this.y[i]);
      const p=this.j[i], q=this.j[i+1];
      q.x=p.x+d.x*b.len; q.y=p.y+d.y*b.len; q.z=p.z+d.z*b.len;
    }
  }

  /** 原画上的一点（肩为原点）弯到现在的位置。羽毛跟着它长出来的那节骨头走，羽梢再拖后一点。 */
  skin(px:number,py:number,out:Vec3) {
    const bone=px<151 ? -18.5*px/151 : px<281 ? -18.5-35.5*(px-151)/130 : -54-54*(px-281)/165;
    const below=py-bone, root=px-.52*Math.max(0,below);
    const e=smooth((root-100)/104), w=smooth((root-228)/108);
    out.x=out.y=out.z=0;
    for(let i=0;i<3;i++) {
      const k=i===0 ? 1-e : i===1 ? e*(1-w) : e*w;
      if(k<=0) continue;
      const b=BONES[i], d=this.dir[i], rx=px-b.x, ry=py-b.y;
      const al=rx*b.dx+ry*b.dy, pe=-rx*b.dy+ry*b.dx;
      const lag=Math.max(-.62,Math.min(.62,this.trail[i]-this.a[i]))*clamp01(pe/125);
      const a=b.rest+this.a[i]+lag, j=this.j[i];
      out.x+=k*(j.x+al*d.x-pe*Math.sin(a)); out.y+=k*(j.y+al*d.y+pe*Math.cos(a));
      out.z+=k*(j.z+al*d.z-pe*.18*Math.sin(lag*2));
    }
    // 翼面是拱起来的，前缘厚、后缘薄。
    out.z+=30*(1-clamp01(Math.abs(below-22)/120)**2);
    out.x*=this.side;
    return out;
  }

  /** 第 i 根飞羽的根和尖，身体坐标。 */
  feather(i:number,root:Vec3,tip:Vec3) {
    const s=SOCKETS[i], n=Math.min(2,Math.floor(s.at)), u=s.at-n, a=this.j[n], b=this.j[n+1], q=this.quill[i];
    root.x=mix(a.x,b.x,u); root.y=mix(a.y,b.y,u); root.z=mix(a.z,b.z,u)-26;
    const turn=s.aim*(1-.45*this.fold)+q.a, len=s.len*(q.grown<.02 ? 0 : .15+.85*smooth(q.grown));
    const c=Math.cos(this.y[2]*.8);
    tip.x=root.x+Math.cos(turn)*len*c; tip.y=root.y+Math.sin(turn)*len; tip.z=root.z+Math.sin(this.y[2]*.8)*len*.7;
    root.x*=this.side; tip.x*=this.side;
    return q;
  }
}

export class PengRig {
  x=450; y=250; vx=0; vy=0;
  /** 离镜头多近，1 是平时。 */
  loom=1;
  /** 整个身子的侧倾。 */
  angle=0;
  turn=0; nod=0;
  /** 尾羽张开的程度和摆角。 */
  fan=.7; sway=0;
  /** 爪子伸出来多少，0 收在腹下。 */
  claw=0; grip=0;
  readonly drag={x:0,y:0};
  readonly wings=[new Wing(-1),new Wing(1)] as const;
  private swayV=0;

  tick(dt:number) {
    if(!(dt>0)) return;
    const k=1-Math.exp(-dt*5);
    this.drag.x+=(this.vx-this.drag.x)*k; this.drag.y+=(this.vy-this.drag.y)*k;
    // 尾羽像舵，落在身子后头再荡回来。
    const want=Math.max(-.5,Math.min(.5,-this.drag.x*.0011))-this.angle*.35;
    this.swayV+=((want-this.sway)*38-this.swayV*5.2)*dt; this.sway+=this.swayV*dt;
    for(const w of this.wings) w.tick(dt);
  }
  /** 身体坐标到屏幕。离镜头近的部分放大一点。 */
  out(p:Vec3) {
    const k=this.loom*lens(p.z), c=Math.cos(this.angle), s=Math.sin(this.angle);
    return {x:this.x+(p.x*c-p.y*s)*k,y:this.y+(p.x*s+p.y*c)*k};
  }
  /** 沿翼骨走到 s（0 肩、1 肘、2 腕、3 尖）的屏幕位置。drop 往羽毛那侧偏。 */
  along(side:-1|1,s:number,drop=0) {
    const {j}=this.wings[side<0?0:1], n=Math.min(2,Math.floor(s)), u=s-n, a=j[n], b=j[n+1];
    return this.out({x:side*mix(a.x,b.x,u),y:mix(a.y,b.y,u)+drop,z:mix(a.z,b.z,u)});
  }
  tip(side:-1|1,i:number) {
    const a={x:0,y:0,z:0}, b={x:0,y:0,z:0};
    this.wings[side<0?0:1].feather(i,a,b);
    return {root:this.out(a),tip:this.out(b)};
  }
  get brow() { return this.out({x:this.turn*30,y:DECREE.y+this.nod*30,z:80}); }
}
export const lens=(z:number)=>1/(1-Math.max(-600,Math.min(520,z))*.00085);

// 雷公的骨架：腰以上从云海里站起，肩、肘、手三节，两只手各握一柄锤。
// 坐标的 x、y 就是屏幕位置，z 是离云面多高，只影响大小、遮挡和明暗。招式只改目标，这里负责跟上去。
import type { Enemy } from '../game/enemy';
import { Glide, clamp01, mix, smooth } from './boss-kit';

export interface V3 { x:number; y:number; z:number }
export const v3=(x=0,y=0,z=0):V3=>({x,y,z});
const norm=(a:V3):V3=>{ const l=Math.hypot(a.x,a.y,a.z)||1; return {x:a.x/l,y:a.y/l,z:a.z/l}; };
export const cross=(a:V3,b:V3):V3=>({x:a.y*b.z-a.z*b.y,y:a.z*b.x-a.x*b.z,z:a.x*b.y-a.y*b.x});

/** 原画换算到战场的大小。胸口大鼓的中心就是本体坐标。 */
export const TORSO={w:780,h:588,v:.669};
/** 整个人再缩一点，头才不会钻到血条后面。身上的坐标都按没缩之前写。 */
export const SIZE=.9;
export const CHEST=67;
/** 从握拳处到锤头中心。 */
export const HAFT=216;
const WAIST=212, UPPER=191, FORE=182;
/** 背后那圈连鼓，相对胸口鼓心。 */
export const HALO=[[-174,-220],[-103,-275],[0,-299],[103,-275],[174,-220]] as const;

export type HammerMode='held'|'stuck'|'fly'|'broken';
export class Hammer {
  mode:HammerMode='held';
  /** 握拳处。 */
  readonly grip=v3();
  /** 从握拳处指向锤头。 */
  axis=v3(0,-1,0);
  /** 锤头绕柄的转角。直角时尖喙朝下，扎进云里。 */
  roll=0;
  /** 兽口里的火，0～1 是蓄力，再高是锁定那一下。 */
  heat=0;
  /** 还能挨多少，只在卡住时扣。 */
  pool=0; full=1;
  brokenAt=Infinity;
  hitAt=-9;
  /** 锤头走过的地方，画拖影和判笔锋用。 */
  readonly trail:{x:number;y:number;z:number;t:number}[]=[];
  part!:Enemy;
  constructor(readonly side:-1|1) {}
  get head():V3 { const {grip:g,axis:a}=this; return {x:g.x+a.x*HAFT,y:g.y+a.y*HAFT,z:g.z+a.z*HAFT}; }
}

export class Arm {
  readonly shoulder=v3(); readonly elbow=v3(); readonly hand=v3();
  /** 手要去的地方和锤柄要指的方向。rate 越大跟得越紧。 */
  goal=v3(); point=v3(0,-1,0); roll=0; rate=7;
  /** 本帧招式有没有管这只手，没管就回到身侧。 */
  busy=false;
  readonly hammer:Hammer;
  constructor(readonly side:-1|1) { this.hammer=new Hammer(side); }
}

export class Giant {
  readonly glide=new Glide(8);
  readonly arms=[new Arm(-1),new Arm(1)] as const;
  /** 鼓心位置。 */
  x=450; y=345;
  lean=0; yaw=0; pitch=0;
  /** 沉在云下多深，1 是完全看不见。 */
  depth=1;
  headYaw=0; headPitch=0;
  want={x:450,y:345,lean:0,yaw:0,pitch:0};
  /** 五面背鼓各自的余亮。 */
  readonly halo=[0,0,0,0,0];
  /** 胸鼓的余亮和裂口。 */
  heat=0; crack=0; rage=0;
  /** 挨雷时浑身乱抖。 */
  jolt=0;
  private vl=0; private vy=0; private vp=0;
  /** 飘带和背鼓慢半拍，跟着这个量甩。 */
  sway=0; private vs=0; bob=0; private vb=0;

  place(x:number,y:number) {
    this.want.x=x; this.want.y=y; this.glide.place(x,y);
    this.x=x; this.y=y;
    this.sync(0,0);
    for(const a of this.arms) this.rest(a,0), Object.assign(a.hand,a.goal), this.hold(a);
  }

  /** 身上的一点搬到战场里。 */
  at(lx:number,ly:number,z=0):V3 {
    lx*=SIZE; ly*=SIZE;
    const c=Math.cos(this.lean), s=Math.sin(this.lean);
    return {x:this.x+lx*c-ly*s,y:this.y+lx*s+ly*c,z};
  }

  /** 没有招式管着的手：锤头朝上扛在肩外，随呼吸起伏。 */
  rest(a:Arm,t:number) {
    const s=a.side, b=Math.sin(t*1.7+s*.6);
    const p=this.at(s*(262+5*b),34+9*b,95);
    a.goal=p; a.rate=7;
    a.point=norm({x:s*(.42+.05*b),y:-.88,z:.2});
    a.roll=0;
  }

  private spring(v:number,vel:number,to:number,k:number,c:number,dt:number):[number,number] {
    vel+=((to-v)*k-vel*c)*dt;
    return [v+vel*dt,vel];
  }

  sync(t:number,dt:number) {
    const {want,glide}=this;
    const step=Math.min(dt,1/30);
    glide.to(want.x,want.y,dt);
    [this.lean,this.vl]=this.spring(this.lean,this.vl,want.lean,64,10,step);
    [this.yaw,this.vy]=this.spring(this.yaw,this.vy,want.yaw,58,10,step);
    [this.pitch,this.vp]=this.spring(this.pitch,this.vp,want.pitch,70,11,step);
    [this.sway,this.vs]=this.spring(this.sway,this.vs,-glide.vx*.0011-this.vl*.16,26,4.4,step);
    [this.bob,this.vb]=this.spring(this.bob,this.vb,-glide.vy*.05,30,5,step);
    // 腰埋在云里不动，上身绕着腰倒，胸口跟着走一段弧。
    const breath=Math.sin(t*1.7)*5;
    this.x=glide.x+Math.sin(this.lean)*WAIST;
    this.y=glide.y+(1-Math.cos(this.lean))*WAIST+breath+this.pitch*26;
    for(let i=0;i<5;i++) this.halo[i]*=Math.exp(-dt*5);
    this.heat*=Math.exp(-dt*2.6);
    this.jolt=Math.max(0,this.jolt-dt);
    for(const a of this.arms) {
      const s=a.side;
      Object.assign(a.shoulder,this.at(s*(190-10*s*this.yaw),-34+s*this.yaw*14,22-s*this.yaw*60));
      if(!a.busy) this.rest(a,t);
      a.busy=false;
      const k=dt>0 ? 1-Math.exp(-dt*a.rate) : 1, h=a.hand, g=a.goal;
      h.x=mix(h.x,g.x,k); h.y=mix(h.y,g.y,k); h.z=mix(h.z,g.z,k);
      this.bend(a);
      if(a.hammer.mode==='held') this.hold(a,k);
    }
  }

  /** 锤柄跟着手走，方向按同样的快慢转过去。 */
  private hold(a:Arm,k=1) {
    const m=a.hammer;
    Object.assign(m.grip,a.hand);
    m.axis=norm({x:mix(m.axis.x,a.point.x,k),y:mix(m.axis.y,a.point.y,k),z:mix(m.axis.z,a.point.z,k)});
    m.roll=mix(m.roll,a.roll,k);
  }

  /** 两骨求肘。够不着时整条胳膊略微抻长，肘总往外、往上支着。 */
  private bend(a:Arm) {
    const {shoulder:s,hand:h}=a, dx=h.x-s.x, dy=h.y-s.y, dz=h.z-s.z;
    const d=Math.max(40,Math.hypot(dx,dy,dz)), far=Math.max(1,d/(UPPER+FORE-6));
    const l1=UPPER*far, l2=FORE*far, along=(l1*l1-l2*l2+d*d)/(2*d), out=Math.sqrt(Math.max(0,l1*l1-along*along));
    const n={x:dx/d,y:dy/d,z:dz/d}, p={x:a.side,y:.35,z:.62}, q=p.x*n.x+p.y*n.y+p.z*n.z;
    const pole=norm({x:p.x-n.x*q,y:p.y-n.y*q,z:p.z-n.z*q});
    a.elbow.x=s.x+n.x*along+pole.x*out; a.elbow.y=s.y+n.y*along+pole.y*out; a.elbow.z=s.z+n.z*along+pole.z*out;
  }

  /** 从肩后翻过头顶砸下去。k 0 是举在身后，1 是落到目标上。 */
  swing(a:Arm,k:number,tx:number,ty:number) {
    const s=a.shoulder, dx=tx-s.x, dy=ty-s.y, d=Math.hypot(dx,dy)||1, ux=dx/d, uy=dy/d;
    // 腰先走，肩肘随后，锤头最后甩出去。
    const arm=smooth(k*1.25), whip=smooth(k*k);
    const back=-2.25+2.25*whip, c=Math.cos(back), up=Math.max(0,-Math.sin(back));
    const back0={x:s.x+a.side*26-ux*30,y:s.y-34,z:270}, land={x:tx-ux*HAFT,y:ty-uy*HAFT,z:104};
    const lift=Math.sin(Math.PI*arm)*70;
    a.goal={x:mix(back0.x,land.x,arm),y:mix(back0.y,land.y,arm)-lift*.5,z:mix(back0.z,land.z,arm)+lift};
    a.point=norm({x:ux*c+-a.side*.2*(1-whip),y:uy*c,z:up*1.35+.02});
    a.roll=clamp01(k*1.4-.2)*.5;
    a.busy=true;
  }
}

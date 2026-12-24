// 宝塔的立体骨架。每层都有自己的朝向，靠弹簧跟着下一层走，整座塔能前倾、侧摆、抽层、倒下。
// 坐标：x 向右，y 向下，z 朝镜头。画面和判定都从这里取同一份位置。
import type { Enemy } from '../game/enemy';
import { Glide, PI, clamp01, mix, smooth } from './boss-kit';

export interface V3 { x:number; y:number; z:number }
/** 一层的局部坐标系：e1 朝塔的右侧，e2 朝正面，u 沿塔身向上。 */
export interface Frame { o:V3; e1:V3; e2:V3; u:V3; yaw:number }

const FOCAL=1350, EYE_X=450, EYE_Y=540;
export const depth=(z:number)=>FOCAL/(FOCAL-Math.min(z,FOCAL*.6));
export function project(p:V3) {
  const k=depth(p.z);
  return {x:EYE_X+(p.x-EYE_X)*k, y:EYE_Y+(p.y-EYE_Y)*k, z:p.z, k};
}
export function frame():Frame { return {o:{x:0,y:0,z:0},e1:{x:1,y:0,z:0},e2:{x:0,y:.5,z:.8},u:{x:0,y:-.8,z:.5},yaw:0}; }
/** pitch 0 是正侧面看，PI/2 是塔尖直指镜头，PI 是塔尖朝下躺平。roll 是左右歪。 */
export function orient(f:Frame,pitch:number,roll:number) {
  const c=Math.cos(pitch), s=Math.sin(pitch), cr=Math.cos(roll), sr=Math.sin(roll);
  f.e1.x=cr; f.e1.y=sr; f.e1.z=0;
  f.e2.x=-s*sr; f.e2.y=s*cr; f.e2.z=c;
  f.u.x=c*sr; f.u.y=-c*cr; f.u.z=s;
}
/** 环上一点：a 是方位角（PI/2 为正面），r 半径，h 沿塔身的高度。 */
export function ringPoint(f:Frame,a:number,r:number,h:number):V3 {
  const c=Math.cos(a)*r, s=Math.sin(a)*r;
  return {x:f.o.x+f.e1.x*c+f.e2.x*s+f.u.x*h, y:f.o.y+f.e1.y*c+f.e2.y*s+f.u.y*h, z:f.o.z+f.e1.z*c+f.e2.z*s+f.u.z*h};
}

export interface Storey {
  r:number; h:number; tall:number; part:Enemy; frame:Frame;
  /** 折断以后从这一层起往旁边歪了多少弧度、错开多少。 */
  kink:number; jog:number;
  yaw:number; spin:number; want:number;
  /** 收场时从这一刻起化成灯火散掉。 */
  gone:number;
  pitch:number; vp:number; roll:number; vr:number;
  /** 八面檐瓦还在不在。 */
  tiles:boolean[];
  /** 弓拉开了几成、放箭后歇多久、被灯火晃瞎到几时。 */
  draw:number; rest:number; blind:number;
  /** 窗里的亮度。 */
  bright:number;
  /** 被抽出去了几成，以及飞到哪、朝什么角度。 */
  out:number; at:V3; tilt:number;
  /** 屏幕上的中心。 */
  x:number; y:number; k:number;
}

export const REST_PITCH=.62;
const SIZE=[[106,66],[91,60],[77,54],[63,48]];

export class Tower {
  readonly glide=new Glide(8);
  readonly storeys:Storey[];
  readonly base=frame();
  readonly head=frame();
  /** 招式每帧改这些目标，身子自己跟上去。 */
  /** 塔身拉长几倍。倒下来时离镜头近，看着比站着长。 */
  tall=1;
  x=450; y=530; lift=0; pitch=REST_PITCH; roll=0; stretch=0;
  spin=.16;
  /** 灯头往哪边转，-1 到 1。 */
  look=0;
  private looking=0;
  /** 灯心在屏幕上的位置。 */
  lens={x:450,y:120,k:1};
  /** 倒下时跟得更硬，不然塔尖会甩过头。 */
  stiff=1;
  /** 楼层拆走以后，灯头往下落多少去补空。1 是直接坐到底层上。 */
  settle=0;

  constructor(parts:readonly Enemy[]) {
    this.storeys=SIZE.map(([r,h],i)=>({r,h,tall:h,kink:0,jog:0,part:parts[i],gone:Infinity,frame:frame(),yaw:i*.2,spin:0,want:0,pitch:REST_PITCH,vp:0,roll:0,vr:0,
      tiles:Array(8).fill(true),draw:0,rest:0,blind:0,bright:.4,out:0,at:{x:0,y:0,z:0},tilt:1.2,x:450,y:300,k:1}));
    this.glide.place(this.x,this.y);
    this.pose(0);
  }

  get bx() { return this.glide.x; }
  get by() { return this.glide.y; }
  get turnLook() { return this.looking; }

  pose(dt:number) {
    const g=this.glide.to(this.x,this.y,dt), {storeys,base}=this;
    this.looking+=(this.look-this.looking)*(1-Math.exp(-dt*6));
    // 塔底跑起来，上面几层慢半拍，停下时往前一晃。
    const lagX=Math.max(-.22,Math.min(.22,-g.vx*.00042)), lagY=Math.max(-.16,Math.min(.16,-g.vy*.0003));
    for(let i=0;i<storeys.length;i++) {
      const s=storeys[i], below=storeys[i-1], w=(15-i*1.5)*this.stiff, damp=2*w*(.42+.2*(this.stiff-1));
      const tp=below ? mix(this.pitch+lagY*.4,below.pitch,.55) : this.pitch+lagY;
      const tr=below ? mix(this.roll+lagX*.5,below.roll,.55) : this.roll+lagX;
      // 一帧太长时分两步积分，弹簧不会炸开。
      for(let n=0;n<2;n++) {
        const h=dt*.5;
        s.vp+=((tp-s.pitch)*w*w-s.vp*damp)*h; s.pitch+=s.vp*h;
        s.vr+=((tr-s.roll)*w*w-s.vr*damp)*h; s.roll+=s.vr*h;
      }
      s.spin+=(s.want+this.spin*(i%2?-1:1)-s.spin)*(1-Math.exp(-dt*3.2));
      s.yaw+=s.spin*dt;
    }
    const p0=storeys[0];
    base.o.x=g.x; base.o.y=g.y; base.o.z=this.lift; base.yaw=p0.yaw*.35;
    orient(base,mix(REST_PITCH,p0.pitch,.85),p0.roll*.8);
    let x=g.x+base.u.x*26, y=g.y+base.u.y*26, z=this.lift+base.u.z*26;
    let lean=0;
    for(const [i,s] of storeys.entries()) {
      s.h=s.tall*this.tall; lean+=s.kink;
      const f=s.frame, k=smooth(s.out), gap=this.stretch*(i===0?46:92);
      orient(f,s.pitch,s.roll+lean);
      x+=f.e1.x*s.jog; y+=f.e1.y*s.jog;
      f.yaw=s.yaw;
      x+=f.u.x*gap; y+=f.u.y*gap; z+=f.u.z*gap;
      const ux=f.u.x, uy=f.u.y, uz=f.u.z, run=(s.h+14)*(1-mix(.42,1,this.settle)*k);
      f.o.x=mix(x,s.at.x,k); f.o.y=mix(y,s.at.y,k); f.o.z=mix(z,s.at.z,k);
      if(k>0) orient(f,mix(s.pitch,s.tilt,k),s.roll*(1-k));
      x+=ux*run; y+=uy*run; z+=uz*run;
      const c=project(ringPoint(f,PI/2,0,s.h*.5));
      s.x=c.x; s.y=c.y; s.k=c.k;
    }
    const top=storeys[3], h=this.head;
    orient(h,top.pitch,top.roll+lean); h.yaw=0;
    x+=h.u.x*this.stretch*60; y+=h.u.y*this.stretch*60; z+=h.u.z*this.stretch*60;
    h.o.x=x; h.o.y=y; h.o.z=z;
    // 灯头像挂在万向架上，塔怎么倒它都朝着外面，只有横竖跟着塔尖走。
    const flip=this.headUp;
    const c=project({x:x+flip.x*66,y:y+flip.y*66,z:z+34});
    this.lens.x=c.x; this.lens.y=c.y; this.lens.k=c.k;
  }

  /** 灯头在屏幕上的「上方」。 */
  get headUp() {
    const {u}=this.head, d=Math.hypot(u.x,u.y), k=clamp01(d*2.4);
    const x=mix(0,u.x/(d||1),k), y=mix(-1,u.y/(d||1),k), l=Math.hypot(x,y)||1;
    return {x:x/l,y:y/l};
  }

  /** 塔身中轴在屏幕上的折线，从塔底到灯头。 */
  spine() {
    const b=project(this.base.o);
    return [{x:b.x,y:b.y},...this.storeys.map(s=>({x:s.x,y:s.y})),{x:this.lens.x,y:this.lens.y}];
  }

  /** 朝外的窗：屏幕位置、朝镜头的程度。 */
  windows(i:number) {
    const s=this.storeys[i], out:{x:number;y:number;z:number;k:number;face:number;side:number}[]=[];
    for(let j=0;j<8;j++) {
      const a=s.yaw+j*PI/4, face=Math.cos(a)*s.frame.e1.z+Math.sin(a)*s.frame.e2.z;
      if(face<.3) continue;
      const p=project(ringPoint(s.frame,a,s.r*.93+9,s.h*.47));
      out.push({...p,face,side:j});
    }
    return out;
  }

  /** 把某一层朝着 a 方向的三面檐瓦敲下来，返回落点起飞处。每层至少留 keep 面，塔不会秃，掉够了返回空。 */
  shed(i:number,a:number,keep:number) {
    const s=this.storeys[i];
    if(s.tiles.filter(Boolean).length<keep+2) return;
    let best=-1, near=9;
    for(let j=0;j<8;j++) {
      const d=Math.abs(Math.atan2(Math.sin(s.yaw+j*PI/4-a),Math.cos(s.yaw+j*PI/4-a)));
      if(s.tiles[j] && d<near) { near=d; best=j; }
    }
    if(best<0) return;
    for(const d of [-1,0,1]) s.tiles[(best+d+8)%8]=false;
    return ringPoint(s.frame,s.yaw+best*PI/4,s.r*1.25,s.h);
  }
}

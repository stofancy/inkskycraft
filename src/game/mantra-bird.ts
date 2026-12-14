// 振翅、尾羽轨迹与朱雀分片共用姿态。
import { clamp, smoothstep } from '../core/math';
import { RS, type RibbonBatch } from '../gl/ribbons';
import type { BombSprites } from '../gl/bomb-sprites';
import type { Route } from './mantra-route';

export interface BirdPose {
  /** 心口位置与横纵缩放（翼展 630 单位时 sx=sy=1）。 */
  cx: number;
  cy: number;
  sx: number;
  sy: number;
  /** 成形进度 0..1。 */
  build: number;
  /** 振翅角（弧度，正为向下）。 */
  flap: number;
  time: number;
  alpha: number;
  /** 火尾长度倍率（释放冲出时拉长）。 */
  tail: number;
  route?: Route | null;
  flight: number;
  bank: number;
  /** 整体朝向（弧度，0 头朝上，顺时针为正）。 */
  rot?: number;
}
export const WING_SPAN = 630;
const SAMPLES = 21;

/** 局部坐标（心口为原点，y 向下）换算成屏幕坐标。 */
export function birdPoint(p: BirdPose, lx: number, ly: number): [number, number] {
  const x = lx * p.sx,
    y = ly * p.sy;
  if (!p.rot) return [p.cx + x, p.cy + y];
  const cs = Math.cos(p.rot),
    sn = Math.sin(p.rot);
  return [p.cx + x * cs - y * sn, p.cy + x * sn + y * cs];
}

/** 结印时五个字落点：朱 雀 离 火 敕（局部坐标）。 */
export const BIRD_TARGETS: [number, number][] = [
  [-170, -95],
  [0, -128],
  [170, -95],
  [0, 175],
  [0, 0],
];

/** 翼根先下压，腕节和初级飞羽稍后跟进。击中、翼尖火花和翼面共用同一条关节链。 */
export function wingPoint(p: BirdPose, side: number, u: number, v = .5): [number,number] {
  const stretch = .52 + .39*p.build;
  const shoulder = p.flap + .96*(1-p.build);
  const elbow = shoulder + .24*Math.cos(16*p.time-.72) - .26*(1-p.build);
  const arm = Math.min(.47,u)*321, hand = Math.max(0,u-.47)*321;
  const reach = arm*Math.cos(shoulder) + hand*Math.cos(elbow);
  const x = 33 + (reach*stretch - 9)*Math.cos(p.bank - side*.27*p.flap);
  const y = -15 + arm*Math.sin(shoulder) + hand*Math.sin(elbow) + side*reach*p.bank*.50;
  // 后缘比前缘更柔韧。急转时外翼张开，内翼收拢。
  const chord = (v-.51)*(264-42*u)*(.84+.16*p.build);
  const twist = (shoulder + (elbow-shoulder)*smoothstep(.32,.76,u))*.54;
  return birdPoint(p, side*(x - chord*Math.sin(twist)), y + chord*Math.cos(twist));
}

/** 尾羽向后传递波动。转弯时循已经飞过的轨迹拖行，不随胸骨瞬间掉头。 */
export function tailPoint(p: BirdPose, i: number, s: number): [number,number] {
  const side = i-1;
  const len = (i===1 ? 340 : 274)*p.tail;
  const sway = Math.sin(6.3*s - p.time*8 + i*1.2)*22*s;
  const spread = side*(8+(104+14*Math.sin(p.time*9))*Math.sin(s*1.63)) + sway;
  const at = birdPoint(p, spread, 46+len*s);
  if (!p.route || p.flight<=0) return at;
  const lag = Math.min(p.flight,(len+65)*s*.00036);
  const track = p.route.at(p.flight-lag);
  const co=Math.cos(track.h), sn=Math.sin(track.h);
  const follow=smoothstep(.04,.21,p.flight)*.86;
  const behind=46+Math.max(0,len*s-2340*lag);
  return [at[0]+(track.x+p.sx*spread*co-p.sy*behind*sn-at[0])*follow,
          at[1]+(track.y+p.sx*spread*sn+p.sy*behind*co-at[1])*follow];
}

// 只为当前施放复用五条带。分件相互遮挡有固定顺序，翼面下的羽尖分别绕各自的羽根摆动。
export class Phoenix {
  private mesh = Array.from({length:5},()=>new Float32Array(SAMPLES*10));

  draw(sp: BombSprites, p: BirdPose, simple: boolean) {
    const a=p.alpha*smoothstep(1.06,1.27,p.time);
    if (a<.01) return;
    const rot=p.rot ?? 0;
    const n = simple ? 11 : SAMPLES;
    for (let i=0; i<3; i++) {
      const data=this.mesh[i];
      let [x,y]=tailPoint(p,i,0);
      for (let j=0; j<n; j++) {
        const s=j/(n-1);
        const [xx,yy]=tailPoint(p,i,s+1/(n-1));
        const len=Math.hypot(xx-x,yy-y)||1;
        const width=(i===1 ? 64 : 52)*p.sx;
        for(let k=0;k<2;k++) {
          const t=j*10+k*5, d=width*(2*k-1)/len;
          data[t]=x+(yy-y)*d; data[t+1]=y-(xx-x)*d;
          data[t+2]=k ? .344 : .179;
          data[t+3]=.506+.488*s; data[t+4]=a;
        }
        x=xx; y=yy;
      }
      sp.addStrip({tex:'phoenix',data,count:n,top:true,glow:.14,arch:15*p.sx,
        sweep:p.sy*56*Math.sin(p.time*8-i),twist:22*p.sx*Math.sin(p.time*6+i)});
    }
    for (const side of [-1,1]) {
      // 每根飞羽有自己的羽轴、根部与稍滞后的张角。
      const count=simple ? 4 : 7;
      for (let j=0;j<count;j++) {
        const u=j/(count-1);
        const [x,y]=wingPoint(p,side,.43+u*.36,.63-.24*u);
        const len = p.sy*(121+32*u)*(.62+.38*p.build);
        const angle=side*(2.80-u*1.52+p.flap*.8+.13*Math.sin(15*p.time-j*.37));
        sp.add({tex:'phoenix',cell:3,x,y,w:len*1.35,h:len,ax:.44,ay:.94,rot:rot+angle,
          alpha:a*.96,glow:.11,wob:0,flip:side<0,dome:len*.076,bank:side*(p.bank+.36*Math.sin(j*.51+p.time*9))});
      }
      const data=this.mesh[side<0 ? 3 : 4];
      for (let i=0;i<n;i++) for (let k=0;k<2;k++) {
        const u=i/(n-1), o=i*10+k*5;
        const [x,y]=wingPoint(p,side,u,k);
        data[o]=x;data[o+1]=y;
        data[o+2]=.994-.49*u; data[o+3]=k ? .496 : .005; data[o+4]=a;
      }
      sp.addStrip({tex:'phoenix',data,count:n,top:true,glow:.06,arch:48*p.sy,
        sweep:p.sx*(side*p.bank*184+Math.sin(p.flap)*152),twist:p.sy*(47-.72*p.flap*116)});
    }
    const swell=1+.09*Math.sin((p.time-1.22)*17)*(1-smoothstep(1.34,1.64,p.time));
    const [x,y]=birdPoint(p,0,0);
    sp.add({tex:'phoenix',cell:0,x,y,w:310*p.sx*swell,h:338*p.sy,ax:.51,ay:.54,rot:rot+p.bank*.11,
      alpha:a,glow:.075,wob:0,top:true,dome:67*p.sx,bank:p.bank*.82});
  }
}

// 飞羽走同一条抛物线。普攻扇开拦截后排，集中时收束在第一目标；收招羽雨穿过下方剩下的敌群。
export interface FireQuill {
  start:number; duration:number;
  x:number; y:number;
  vx:number; vy:number;
  turn:number; down:number;
  tip:number;
}
export function fireQuills(pose:BirdPose, start:number, count:number, aim?:{ x:number; y:number }, rain=false):FireQuill[] {
  const feathers=[];
  for(let i=0;i<count;i++){
    const side=i%2 ? 1 : -1, pair=Math.floor(i/2), fan=(pair+.5)*2/count;
    const [x,y]=rain ? birdPoint(pose,side*fan*94,-45) : wingPoint(pose,side,.38+.54*fan,.42);
    const endX=rain ? 450+side*fan*452 : aim ? aim.x+side*fan*24 : 450+side*fan*477;
    const endY=rain ? 1280 : aim ? aim.y-25 : -70;
    const delay = rain ? ((i*7)%11)*.009 : pair*.027;
    const duration=rain ? .275+((i*3)%5)*.012 : aim ? .44 : .54;
    const turn = side*(rain ? 128+154*fan : 358*(.65+.35*fan));
    const down = rain ? -532+168*Math.sin(i*8) : 258+128*fan;
    feathers.push({start:start+delay, duration,x,y,turn,down,
      vx:endX-x+turn,vy:endY-y+down,tip:0});
  }
  return feathers;
}

export const quillX=(q:FireQuill,t:number)=>q.x+t*(q.vx-q.turn*t);
export const quillY=(q:FireQuill,t:number)=>q.y+t*(q.vy-q.down*t);

const plume = new Float32Array(20), widths = new Float32Array(10);
export function drawQuills(sp:BombSprites, b:RibbonBatch, feathers:FireQuill[], T:number, simple:boolean) {
  for (const q of feathers) {
    const age=(T-q.start)/q.duration;
    if (age<=0 || age>1.12) continue;
    const alpha=1-smoothstep(.93,1.12,age), t=Math.min(1,age), n=simple ? 5 : 10;
    const rot=Math.atan2(q.vx-2*q.turn*t,2*q.down*t-q.vy);
    for (let i=0;i<n;i++) {
      const f=i/(n-1), u=clamp(t-(1-f)*.34,0,1);
      plume[2*i]=quillX(q,u);plume[2*i+1]=quillY(q,u);
      widths[i]=2+Math.sqrt(f)*13;
    }
    if (!simple) b.strip(plume,widths,RS.AuraFire,1,.56,.16,.89*alpha,n);
    b.strip(plume,2.4,RS.Glow,2.5,1.24,.13,.7*alpha,n);
    sp.add({tex:'phoenix',cell:3,x:quillX(q,t),y:quillY(q,t),ax:.53,ay:.06,
      rot,w:108,h:122,alpha,wob:0,glow:.42,top:true});
  }
}

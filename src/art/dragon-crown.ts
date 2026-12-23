// 龙头在俯视、三分之二侧面和迎面间转动。用角根、眉、鼻翼、颌骨标定原画，
// 蒙在同一张立体纸面上。额头和角为硬骨，下颌独立铰接，鬃和须留有余势。
import { clamp } from '../core/math';
import type { Renderer } from '../gl/renderer';
import type { PaperBattle } from '../stages/paper-battle';
import { ease, ivory, relayLight } from './dragon-skin';

const RES=46, cs=Math.cos(1.015), sn=Math.sin(1.015);
const mix=(a:number,b:number,k:number)=>a+(b-a)*k;
// 纹理的外圈留透明边，投影越出轮廓时不可取到图集中相邻的纸片。
const uv=(u:number)=>clamp(.5+(u-.5)*.972,.002,.998);
function spot(x:number,y:number,w:number,h:number) {
  return Math.max(0,1-(x/w)**2-(y/h)**2);
}
type Node={
  u:number;v:number;x:number;y:number;z:number;
  eye:number;seal:number;mouth:number;lower:number;mane:number;
};

function front(x:number,y:number,up:boolean):Node {
  const size=up?248:245;
  const u=x/size+.5, v=y/size+(up?.614:.46);
  const w=Math.abs(u-.5);
  const cheek=spot(w,v-(up?.59:.445),.35,.36);
  const snout=up ? spot(w,v-.826,.131,.19) : spot(w,v-.56,.187,.135);
  const eye=up ? spot(w-.106,v-.67,.054,.03)*.47 : spot(w-.122,v-.44,.064,.043);
  const seal=spot(u-(up?.488:.475),v-(up?.54:.3),.045,.066);
  const mouth=up?0:spot(w,v-.69,.096,.098);
  const lower=up?0:ease((v-.725)*12)*ease((.232-w)*11);
  const antler=spot(w-.238,v-.153,.111,.263);
  const z=10+cheek*32+snout*28+eye*3+seal*4-mouth*17+antler*23;
  return {u:uv(u),v:uv(v),x,y,z,eye,seal,mouth,lower,mane:ease((w-.18)*3.5)};
}

function profile(x:number,y:number):Node {
  const u=.415+(cs*x-sn*y)/273, v=.506+(sn*x+cs*y)/273;
  const eye=spot(u-.353,v-.514,.049,.03);
  const seal=spot(u-.293,v-.392,.05,.075);
  const mouth=spot(u-.282,v-.692,.125,.068);
  const snout=spot(u-.162,v-.643,.237,.163);
  const cheek=spot(u-.385,v-.455,.33,.36);
  const antler=spot(u-.765,v-.161,.229,.128);
  const lower=ease((v+.79*u-.884)*18)*ease((.507-u)*12);
  const z=11+cheek*33+snout*26+eye*3-mouth*13+seal*4+antler*19;
  return {u:uv(u),v:uv(v),x,y,z,eye,seal,mouth,lower,mane:ease((u-.51)*2.12)};
}

// 每个点在正面和侧面的投影，归一化坐标。离五官越远，越多地保留鬃角自身的轮廓。
const pins=[
  // 正脸       俯视       侧脸
  [.475,.302, .489,.539, .294,.394], // 额印
  [.622,.44,  .604,.67,  .354,.514], // 近眼
  [.385,.44,  .396,.67,  .21,.495],
  [.61,.56,   .55,.933,  .144,.662], // 鼻翼
  [.393,.56,  .45,.933,  .038,.635],
  [.625,.612, .628,.696, .43,.59],  // 颌根
  [.501,.748, .504,.974, .221,.795],
  [.755,.158, .741,.215, .812,.135], // 角
  [.262,.16,  .259,.215, .553,.119],
  [.752,.408, .757,.447, .592,.534],
  [.222,.408, .218,.431, .252,.307],
];

function calibrate(up:boolean) {
  const guides=pins.map(([x,y,nx,ny,u,v])=>{
    const ax=up?(nx-.5)*248:(x-.5)*245;
    const ay=up?(ny-.614)*248:(y-.46)*245;
    const bx=273*(cs*(u-.415)+sn*(v-.506));
    const by=273*(-sn*(u-.415)+cs*(v-.506));
    return {x:(ax+bx)/2,y:(ay+by)/2,dx:(bx-ax)/2,dy:(by-ay)/2};
  });
  const map:{a:Node;b:Node}[]=[];
  for(let j=0;j<=RES;j++) for(let i=0;i<=RES;i++) {
    const x=(i/RES-.5)*390,y=j/RES*378-217;
    let dx=0,dy=0,sum=.035;
    for(const g of guides) {
      const d=((x-g.x)**2+(y-g.y)**2)/675;
      const w=1/(.35+d*d);
      dx+=w*g.dx; dy+=w*g.dy; sum+=w;
    }
    dx/=sum; dy/=sum;
    map.push({a:front(x-dx,y-dy,up),b:profile(x+dx,y+dy)});
  }
  return map;
}

const rotations=[calibrate(false),calibrate(true)];

export function crown(r:Renderer,b:PaperBattle,t:number,motion:number) {
  const h=b.head;
  if(h.dead||h.alpha<=0) return;
  const ash=h.data.curl||0;
  const elapsed=b.age-b.wind;
  // 点睛以后的秒数。睁眼、吸一口气、张嘴把画吼破。
  const woke=b.woke;
  const roar=ease((woke-1.12)*6)*ease((2.9-woke)*2.4);
  // 扑咬：后缩时仰头张口、离镜头更近；扑出时压低，咬到的一瞬合嘴，再叼着往上一提。
  const q=b.enabled ? b.pounce : null, snap=q?.held ? ease(q.held*14) : 0;
  const air=b.inferno, chase=b.drive?.kind==='chase';
  const jaw=q ? ease(q.coil*1.6)*(1-snap)+.22*snap*Math.abs(Math.sin(q.held*17)) :
    air ? air.blast ? 1 : .8*air.load : chase ? .62+.2*Math.sin(t*9) : b.drive ? .5+.4*Math.sin(t*13) :
    h.frame===2 ? ease(elapsed/.23)*ease((b.warn+b.strike+.06-elapsed)/.24) : 0;
  const near=woke<1.5 ? -.05*ease((woke-.62)*2.4)*ease((1.3-woke)*8) : q ? .24*q.coil*(1-ease(q.fly*1.2))-.07*snap+.13*ease((q.held-.16)*2.4)*ease((1-b.progress)*4) :
    air ? .3*air.load : 0;
  const fire=Math.max(roar,jaw,b.exposed||b.stunned?.8:0,ash);
  const flare=ease(woke*6)*ease((1.9-woke)*1.6);
  const relay=relayLight(h,t)+flare*1.36, turn=Math.sin(b.bodies[0].angle-h.angle);
  foldedHead(r,h,t,motion,woke<1?0:turn,fire,relay,ease(woke*7),ash,h.hitDirX*h.hitShake*.61,false,1+near*motion);
}

interface Face {
  x:number; y:number; angle:number; alpha:number; tint:readonly number[]; flash:number;
}

export function foldedHead(r:Renderer,h:Face,t:number,motion:number,turn:number,fire:number,relay:number,
  open=1,ash=0,dx=0,mini=false,size=1) {
  const m=r.relief;
  const up=Math.cos(h.angle)<0, side=Math.sin(h.angle)<0?-1:1;
  const yaw=ease((Math.abs(Math.sin(h.angle))-.08)/(up?.84:.81));
  const weight=ease((yaw-.30)/.40);
  const map=rotations[up?1:0];
  const scale=size*(1+motion*(.015*Math.sin(t*3.2)+.05*fire));
  const tilt=turn*.184+.047*motion*Math.sin(3.6*t);
  const pitch=.085*fire+.049*Math.sin(t*3.3)*motion;
  const ct=Math.cos(tilt),st=Math.sin(tilt),cp=Math.cos(pitch),sp=Math.sin(pitch);
  const base=159, eyes=(.32+.13*Math.sin(t*6.6)+.14*fire+relay)*open;
  const close=.078*Math.sin(t*3.2)*motion+.342*(1-fire)-.04;
  const cj=Math.cos(close),sj=Math.sin(close);
  const face=r.atlas.get('pd-scroll-face'),silk=r.atlas.get('pd-silk');
  // 颈部埋入颊骨下方。即便急转，头和第一道箍仍连着。
  m.pose(h.x,h.y,h.angle,1,ivory,h.alpha,h.flash*.22,ash);
  m.grid(r.atlas.get('pd-vellum'),0,14,6,(u,v)=>{
    const a=(u-.5)*Math.PI;
    m.point(.37+v*.59,.32+.36*u,(38+7*v)*Math.sin(a),-85+86*v,86+28*v+38*Math.cos(a));
  });

  m.pose(h.x+dx,h.y,h.angle,scale,h.tint,h.alpha,h.flash*.41,ash);
  if(weight>0&&weight<1) m.project(face,0,weight);
  const steps=mini ? RES/2 : RES;
  // 弧面绕竖轴转过两张原画之间的夹角。下颌绕横轴闭合，绕颊骨的转量随偏航增大。
  const c0=Math.sin(1.015*(1-yaw))/sn, c1=Math.sin(1.015*yaw)/sn;
  m.grid(face,weight===1?0:up?2:1,steps,steps,(u,v)=>{
    const {a,b:p}=map[Math.round(v*RES)*(RES+1)+Math.round(u*RES)];
    const lower=mix(a.lower,p.lower,yaw);
    let x=a.x*c0+p.x*c1, y=mix(a.y,p.y,yaw);
    const depth=mix(a.z,p.z,yaw);
    const jawX=x-14, jawY=y-9;
    x+=lower*yaw*(jawX*(cj-1)-jawY*sj);
    y+=lower*(yaw*(jawY*(cj-1)+jawX*sj)-(1-yaw)*sj*67);
    const z=depth+lower*(1-yaw)*sj*jawY;
    const edge=mix(a.mane,p.mane,yaw);
    const flutter=motion*edge*Math.sin(6*t+y*.059-x*.03);
    x*=side;
    const bank=z*ct-x*st;
    const X=x*ct+(z-16)*st+side*(flutter*5+edge*fire*8);
    const Y=y*cp-bank*sp+flutter*7;
    const light=mix(a.eye,p.eye,weight)*eyes+mix(a.seal,p.seal,weight)*(.1+.49*fire+1.35*relay)
      +mix(a.mouth,p.mouth,weight)*fire*.32+ash*1.86;
    const baseMap=weight===1?p:a;
    const tx=weight!==1 && side<0 ? 1-baseMap.u : baseMap.u;
    m.point(tx,baseMap.v,X,Y,base+y*sp+bank*cp+flutter*7,light,light*.45,light*.055,p.u,p.v);
  });

  // 须尖比龙首慢半拍。两条须一近一远，向外翻过再顺风飘回去。
  m.pose(h.x+dx,h.y,h.angle,scale,ivory,h.alpha,0,ash);
  for(const d of [-1,1]) {
    const u=d===side?.155:.046;
    const x0=side*273*(cs*(u-.415)+sn*(.661-.506));
    const y0=273*(-sn*(u-.415)+cs*(.661-.506));
    const x=mix(d*(up?14:27),x0,yaw)*ct+15*st;
    const y=mix(up?79:26,y0,yaw)*cp-33*sp;
    m.grid(silk,0,3,36,(u,v)=>{
      const k=ease(v*3);
      const sway=motion*v*Math.sin(5.1*t-v*7.3+d);
      const width=(u-.5)*(5.3-5*v), curve=ease(v*3.9)*1.59;
      const spread=d*((127+19*fire)*(1-(1-v)**4)+16*v*Math.sin(10*v)+9*sway)+width*Math.sin(curve);
      const flow=322*v*(1-v)**5-128*v*v+12*sway+width*Math.cos(curve);
      const light=(1-v)*(.2+.52*fire);
      m.point(u,v,x+spread+turn*35*v*v,y+flow,
        base+46+k*(d*side*48*yaw-36)+11*sway,light,.47*light,.09*light);
    });
  }
}

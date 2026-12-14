// 纸龙以原有脊柱为骨架。鳞甲沿两侧的销轴打开，里层灯火和纸面受光分别计算。
import { clamp } from '../core/math';
import type { Renderer } from '../gl/renderer';
import type { Enemy } from '../game/enemy';
import type { PaperBattle } from '../stages/paper-battle';

const smooth=(t:number)=>{ t=clamp(t,0,1); return t*t*(3-2*t); };
const ivory=[1,1,1];

export function dragonPass(b:PaperBattle) {
  return b.releaseT>=1 || b.w.brush.reducedMotion ? 1 : 1+1.12*Math.sin(Math.PI*b.releaseT)**4;
}

function fan(r:Renderer,b:PaperBattle,time:number,motion:number) {
  const p=b.tail, m=r.relief;
  if(p.dead || p.alpha<=0) return;
  const info=r.atlas.get('pd-fan'), ash=p.data.curl||0;
  const sweep=b.move==='tail' && (b.active||b.warning);
  const spread=sweep ? .95+.29*Math.sin(Math.PI*b.progress) :
    .67+.085*motion*Math.sin(time*3.9)+Math.abs(p.offRot)*.18;
  m.pose(p.x,p.y,p.angle,p.scaleX,p.tint,p.alpha,p.flash,ash);
  m.grid(info,0,16,8,(u,v)=>{
    const rib=u*2-1, fold=Math.cos(rib*7*Math.PI), tip=v*v;
    const drag=(p.offRot*20+9*Math.sin(5*time-3*v))*motion*tip;
    const x=rib*63*(1+(spread-1)*v)+drag;
    const y=v*130-11-Math.abs(rib)*v*spread*6;
    const z=fold*6*v+(1-rib*rib)*15+tip*18*Math.sin(time*3-2*v)*motion;
    m.point(u,v,x,y,z,ash*2+Number(sweep)*tip*.47,ash*.46,0);
  });
}

function vertebra(r:Renderer,b:PaperBattle,p:Enemy,i:number,t:number,motion:number) {
  if(p.dead || p.alpha<=0 || p.x < -170 || p.x>1070 || p.y < -180 || p.y>1380) return;
  const m=r.relief, info=r.atlas.get('pd-lamella'), ash=p.data.curl||0;
  const heat=b.phase===4 ? p.data.heat||0 : 0;
  const open=!!p.data.paperOpen, warning=!!p.data.warning;
  const hot=b.phase===4 ? heat*(p.data.lampLeft>0?1:.16) : open?1:0;
  // 铰链需要一小段行程。开灯的第一帧就能看见金线，熄灯时余热沿折缝退走。
  const goal=open ? b.phase===4 ? .14+.86*hot : 1 : warning ? .17 : 0;
  if(p.data.hingeGoal!==goal && b.phase!==4) {
    p.data.hingeStart=p.data.hinge??goal;
    p.data.hingeAt=t;
  }
  p.data.hingeGoal=goal;
  const phase=b.phase===4 ? goal : p.data.hingeStart+(goal-p.data.hingeStart)*smooth((t-p.data.hingeAt)/.16);
  p.data.hinge=phase;
  const lift=Math.max(phase,ash);
  const breathing=t*4-i*.73;
  const roll=Math.sin(breathing)*.12*motion+Math.sin((i ? b.bodies[i-1] : b.head).angle-p.angle)*.24;
  const s=p.scaleX*(1+.032*motion*Math.sin(breathing)+p.squash*.23);
  const rim=p.data.danger ? 1.3+.28*motion*Math.cos(breathing*2) : 0;
  const glow=Math.max(hot,warning ? .54 : 0)+ash;
  const flare=glow*(1.55+.23*Math.sin(t*16-i));
  m.pose(p.x,p.y,p.angle,s,ivory,p.alpha,p.flash*.42,ash);
  // 轴心接住扭转的两节。直视处有明火，包铜的暗部在两侧保留轮廓。
  m.grid(p.info,1,6,8,(u,v)=>{
    const x=(u-.5)*68,y=(v-.5)*117;
    const core=flare*Math.max(0,1-x*x/285-y*y/1140);
    m.point(u,v,x,y,10-x*x*.016,core*1.78,core*.86,core*.17);
  });
  m.pose(p.x,p.y,p.angle,s,p.tint,p.alpha,p.flash*.68,ash);
  for(const side of [-1,1]) {
    const a=lift*1.11+ash*.85+side*roll;
    const sn=Math.sin(a),cs=Math.cos(a);
    m.grid(info,0,5,8,(u,v)=>{
      const q=side<0 ? 1-u : u, end=2*v-1;
      const span=43*q, hinge=(34-end*end*16);
      const fold=21*(1-q*q)*(1-end*end*.48)+Math.cos(v*Math.PI*6)*2;
      const x=hinge+(span-hinge)*cs+sn*(fold*.31+lift*4)+ash*ash*36;
      const z=(hinge-span)*sn+fold*cs;
      const edge=flare*(1-q)**3*(1-.8*end*end);
      const red=rim*q*q*(1-end*end*.8);
      m.point(.5+side*q*.5,1-v,side*x,end*52+ash*ash*17*side,z,edge+red,edge*.38+red*.064,edge*.05);
    });
  }
}

/** 张口先昂首、再放下下颌，合口时上颌压回。鼻端的火光跟随咬合处。 */
function crown(r:Renderer,b:PaperBattle,t:number,motion:number) {
  const p=b.head,m=r.relief;
  if(p.dead||p.alpha<=0) return;
  const face=r.atlas.get('pd-crown');
  const ash=p.data.curl||0;
  const mouth=(b.move==='bite'||b.move==='cloud'||b.move==='fire') && b.enabled && !b.tether;
  const elapsed=b.age-b.wind;
  const jaw=mouth ? smooth(elapsed/.35)*smooth((b.warn+b.strike+.16-elapsed)/.26) : 0;
  const pulse=.5+.5*Math.sin(t*7);
  const tilt=Math.sin(b.bodies[0].angle-p.angle)*.32+Math.sin(t*3.6)*.073*motion;
  const pitch=jaw*.38+Math.sin(t*3.2)*.036*motion;
  const fire=Math.max(jaw,b.exposed ? .72 : 0,ash);
  const beat=1+motion*(.018*Math.sin(t*3.2)+.06*Math.sin(b.progress*Math.PI)*Number(b.active));
  const scale=p.scaleX*beat;
  const dx=p.hitDirX*p.hitShake*.62;
  m.pose(p.x+8,p.y-4,p.angle,scale,ivory,p.alpha*.86,0);
  m.grid(r.atlas.get('pd-shade'),0,1,1,(u,v)=>m.point(u,v,(u-.5)*204,(v-.5)*203,0));
  if(jaw>.001) {
    m.pose(p.x+dx,p.y,p.angle,scale,ivory,p.alpha*jaw,p.flash);
    m.grid(r.atlas.get('pd-jaw'),0,8,8,(u,v)=>{
      const x=(u-.5)*55, y=14+v*(41+36*jaw);
      const glow=jaw*(1.7+pulse)*Math.max(0,1-(v-.66)**2*10-x*x*.0026);
      m.point(u,v,x,y,3+x*x*.019,glow*1.7,glow*.74,glow*.1);
    });
  }
  m.pose(p.x+dx,p.y,p.angle,scale,p.tint,p.alpha,p.flash*.68,ash);
  const ct=Math.cos(tilt),st=Math.sin(tilt),cp=Math.cos(pitch),sp=Math.sin(pitch);
  m.grid(face,0,20,20,(u,v)=>{
    const side=u*2-1,x=side*80,y=(v-.5)*159;
    const arch=Math.max(0,1-side*side*1.72);
    // 鼻梁、额冠和角尖各有自己的高度，侧首时视差沿鳞线传到眼窝。
    const z=arch*(17+24*Math.max(0,1-5*(v-.5)**2))+
       Math.max(0,1-v*2)*Math.abs(side)*63;
    const bank=z*ct-x*st, flare=Math.abs(side)**3;
    const crest=motion*flare*(4.8*Math.sin(t*5-v*6)+9*fire);
    const X=x*ct+(z-16)*st+side*crest;
    const Y=y*cp-bank*sp-14*jaw-6+crest*.52;
    const eyes=Math.max(0,1-75*(Math.abs(side)-.23)**2-152*(v-.59)**2);
    const eyeLight=eyes*(.34+.22*pulse+.53*fire);
    const jewel=Math.max(0,1-side*side*96-(v-.48)**2*117)*(.065+.44*fire);
    const breath=jaw*Math.max(0,v*5-4.23)*1.9;
    const w=eyeLight+jewel+breath+ash*2;
    m.point(u,v,X,Y,y*sp+bank*cp,w,w*.42,w*.08);
  });
}

// 脱落的甲片在气流里翻面，先向外掀起再下坠。每一节的花纹来自它自己的表皮。
function scatter(r:Renderer,b:PaperBattle,p:Enemy,at:number) {
  const t=b.w.t-b.burning-at*.176-.105;
  if(t<=0 || t>1) return;
  const m=r.relief, face=p===b.head;
  const skin=r.atlas.get(face ? 'pd-crown' : p===b.tail ? 'pd-fan' : 'pd-lamella');
  for(let j=0;j<(face?12:6);j++) {
    const a=j*2.39996+at*1.62, v=100+91*Math.cos(a*5), dx=Math.cos(a), dy=Math.sin(a);
    const x=p.x+dx*(32+v*t)+t*t*67, y=p.y+dy*(36+v*t)-94*t+194*t*t;
    const flip=a+t*(7+dx*3);
    m.pose(x,y,p.angle+a*.6+t*dy*4,face?1.25:.85,ivory,smooth((1-t)*2),0,smooth(t)*.7);
    m.grid(skin,0,2,3,(u,v)=>{
      const width=22*Math.sin(v*Math.PI+.25)+6;
      const side=(u-.5)*width;
      m.point(.5+.23*dx+side*.008,.37+dy*.12+v*.36,
        side*Math.cos(flip),(v-.5)*42,side*Math.sin(flip)+Math.sin(v*Math.PI)*6,.58*(1-t),.1,0);
    });
  }
}

export function drawDragonRig(r:Renderer,b:PaperBattle) {
  const t=b.w.t, motion=b.w.brush.reducedMotion ? .23 : 1;
  r.relief.focus(b.head.x,b.head.y,dragonPass(b));
  fan(r,b,t,motion);
  for(let i=b.bodies.length-1;i>=0;i--) vertebra(r,b,b.bodies[i],i,t,motion);
  crown(r,b,t,motion);
  if(b.burning>=0 && b.head.data.bossResult==='broken' && motion===1) {
    scatter(r,b,b.tail,0);
    for(let i=0;i<b.bodies.length;i++) scatter(r,b,b.bodies[i],b.bodies.length-i);
    scatter(r,b,b.head,b.bodies.length+1);
  }
  r.relief.focus(0,0,1);
}

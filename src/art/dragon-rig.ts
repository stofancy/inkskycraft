// 纸龙与画中山河。判定点继续由战斗骨架持有，近景只在入场时放大。
import { clamp } from '../core/math';
import type { Renderer } from '../gl/renderer';
import type { Enemy } from '../game/enemy';
import type { PaperBattle } from '../stages/paper-battle';
import { paperSkin, ease as smooth, ivory } from './dragon-skin';
import { bequeath } from './dragon-ward';
import { crown } from './dragon-crown';
import { reliefStamp } from './boss-rig';
import { dab, awaken, splitScroll, twinFire, looseSeals } from './dragon-wind';

function scatter(r:Renderer,b:PaperBattle,p:Enemy,at:number) {
  const t=b.w.t-b.burning-at*.176-.105;
  if(t<=0 || t>1) return;
  const m=r.relief, face=p===b.head;
  const skin=r.atlas.get('pd-xuan');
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

// 四道撕口按爪尖的间距落在画卷上。卷边向上翻，尖端带着少量金箔，回爪后仍留在原地。
function rake(r:Renderer,b:PaperBattle,t:number,motion:number) {
  const age=t-b.landedAt;
  if(!b.enabled || !b.landedAt || age<0 || age>.83) return;
  const m=r.relief, {x,y}=b.target, paper=r.atlas.get('pd-xuan');
  const fade=smooth((.83-age)/.51), flash=1-smooth(age/.32);
  m.illuminate(x,y,244,flash*.9*motion,1.78,.8,.21);
  for(const [i,at] of [-66,-24,23,61].entries()) {
    const v0=age-.013*Math.abs(i-2);
    if(v0<=0) continue;
    const stroke=1-(1-clamp(v0/.202,0,1))**3;
    const extent=[119,188,169,97][i];
    const slit=(u:number,v:number,side:number)=>{
      const s=v*stroke, reach=smooth(s*6)*(1-s**2);
      const width=reach*(i===2?11:7)*(.45+.55*fade);
      const curl=side*u*(3+7*flash)*reach;
      const fiber=Math.sin(72*s+i)+1.13*Math.sin(41*s-i);
      const slot=side ? side*(width+.8*fiber)+curl : (u*2-1)*(width+1.3);
      const tip=side ? 1-u : 0;
      const gold=tip*tip*reach*(.28+2.1*flash);
      const a=at*(1-.39*s)+14*Math.sin(s*3.2+i*.5)+slot+fiber;
      const z=s*extent-70+(i-1)*9;
      m.point(.29+v*.25,.32+u*.016,a,z,curl*1.93,gold,gold*.59,gold*.11);
    };
    for(const edge of [0,-1,1]) {
      m.pose(x,y,-.18,1,edge?edge<0?[.39,.12,.055]:[1,.74,.42]:[.012,.018,.042],fade,0);
      m.grid(paper,0,3,26,(u,v)=>slit(u,v,edge));
    }
    if(motion<.5) continue;
    for(let j=0;j<7;j++) {
      const k=i*1.353+j*2.4, flip=k+age*(7+i);
      const dx=at+age*(120*Math.sin(k)+at*2);
      const dy=age*(231*Math.cos(k)+35)+261*age*age;
      const span=(j%3===0?28:13)*fade;
      m.pose(x+dx,y+dy,flip,1,ivory,fade,0);
      m.grid(paper,0,3,2,(u,v)=>{
        const e=(v-.5)*span*.61*(.35+u), a=flip+u*1.3;
        m.point(.3+u*.17,.1*i+.03*v,span*u,e*Math.cos(a),e*Math.sin(a),flash,flash*.52,flash*.06);
      });
    }
  }
}

function talons(r:Renderer,b:PaperBattle,motion:number) {
  const m=r.relief, parts=r.atlas.get('pd-scroll-parts');
  for(const {part:p,side} of b.claws) {
    if (p.dead || p.alpha<=0) continue;
    const parent=p.parent, now=b.w.t;
    const alpha=p.alpha*(parent?.alpha??1);
    if(alpha<=0) continue;
    const strike=b.enabled && b.move==='claw' && b.claw===p && parent;
    const tow=b.harbor.chain?.claw===p && b.harbor.chain.cut===Infinity;
    const release=b.reboundAt ? smooth((now-b.reboundAt)/.52) : 0;
    const load=strike ? smooth(b.age/b.wind)*(1-release) : tow ? .66:0;
    const grab=strike && b.landedAt;
    const close=grab ? smooth((now-grab+.09)/.2)*(1-release) : 0;
    const size=p.scaleX*80;
    const wrist=p.local(0,-31), z=parent===b.bodies[5] ? 61+180*load:138+133*load;

    if(parent) {
      const shoulder=parent.local(side*13,0);
      const dx=wrist.x-shoulder.x, dy=wrist.y-shoulder.y;
      const len=Math.max(1,Math.hypot(dx,dy));
      const bend=side*(32+15*load+6*motion*Math.sin(now*3+side));
      const elbow={x:shoulder.x+dx*.48-dy/len*bend,y:shoulder.y+dy*.48+dx/len*bend};
      const joint=(a:{x:number;y:number},c:{x:number;y:number},start:number,end:number,width:number)=>{
        const w=width*(1+.25*load), length=Math.hypot(c.x-a.x,c.y-a.y);
        m.pose(a.x,a.y,Math.atan2(c.y-a.y,c.x-a.x)-Math.PI*.5,1,p.tint,alpha,p.flash*.32);
        m.grid(parts,0,9,7,(u,v)=>{
          const x=(u-.429)*w;
          const depth=start+(end-start)*v+Math.max(0,1-15*(u-.42)**2)*12;
          m.point(.5+u*.5,v*.5,side*x,(v-.5)*(length+19)+length*.5,depth,load*.23,load*.05,0);
        });
      };
      joint(shoulder,elbow,z-66,z-19,111);
      joint(elbow,wrist,z-19,z,91);
    }
    m.pose(p.x,p.y,p.angle,1,p.tint,alpha,p.flash*.52,parent?.data.curl||0);
    m.grid(parts,0,15,16,(u,v)=>{
      const toe=smooth((v-.4)*1.75);
      const fan=1+toe*(.19*load-.53*close);
      const x=(u-.492)*size*fan;
      const y=(v-.45)*size-close*toe*size*.18;
      const flare=toe*load*(.49+.21*motion*Math.sin(now*11));
      m.point(u*.5,v*.5,x*side,y,z+9+12*Math.sin(v*3.3)+toe*close*24-29*(u-.5)**2,
        flare,flare*.29,flare*.025);
    });
  }
}

// 掩体与纸龙共用光照，但不随压镜放大。只有被挡下的弹才能点亮石面。
// 悬桥从实际撞点剖开，断面先坠，随后两端的桥亭才脱离。浮岛散成石块。
function cover(r:Renderer,b:PaperBattle) {
  const m=r.relief, reduced=b.w.brush.reducedMotion;
  for (const [island,c] of b.harbor.covers.entries()) {
    const p=c.part, age=b.w.t-c.brokenAt, broken=age>=0;
    if (age>=.84 || p.dead && !broken || p.alpha<=0) continue;
    const {w,h}=p.info, s=p.scaleX, bridge=p.def.sprite==='pd-bridge';
    const t=broken ? age : 0, k=reduced ? t*.12 : t;
    const light=b.w.t-c.hitAt;
    // 从卷面穿入时，悬桥最后显形。
    const mist=b.releaseT<1 && !(b.head.data.startPhase>1) ? smooth((b.releaseT-.77)/.23) : 1;
    const alpha=p.alpha*mist*smooth((.84-t)/.51);
    if(alpha<=0) continue;
    const frame=bridge?0:island;
    const hit=(c.hitX-p.x)/s, center=clamp(.5+hit/w,.11,.89);
    const rise=(1-mist)*(reduced?0:52);
    m.pose(p.x,p.y+rise,0,s,p.tint,alpha,broken ? Math.max(0,.54-t*3.9) : 0);
    function surface(u:number,v:number,side:number) {
      let x=(u-.5)*w, y=(v-.5)*h;
      const ridge=bridge ? 1-4*(v-.5)**2 : Math.sin(u*Math.PI)*Math.sin(v*Math.PI);
      // 主要起伏已经画在山石上，粗网格只负责映出受击时的弧光。
      let z=bridge ? 6*ridge : 14*ridge+2*Math.sin(5*u+3*v);
      let pulse=0, ember=0;
      if (side) {
        const span=w*(side<0 ? center : 1-center);
        const hinge=x-side*w*.5;
        const roll=-side*k*2.35, pitch=k*(side+2.4);
        const up=y*Math.cos(pitch)-z*Math.sin(pitch);
        z=y*Math.sin(pitch)+z*Math.cos(pitch);
        x=side*(w*.5+93*k)+hinge*Math.cos(roll)-up*Math.sin(roll);
        y=up*Math.cos(roll)+hinge*Math.sin(roll)+610*k*k-94*k;
        ember=Math.max(0,1-t*3)*Math.max(0,Math.abs(hinge)/span-.86)*8;
      } else if (!broken && light<.32) {
        const wave=Math.hypot(x-hit,y-(c.hitY-p.y)/s)-light*296;
        pulse=Math.max(0,1-Math.abs(wave)*.032)*(1-light/.32);
      }
      const cloud=bridge ? 0 : .042*smooth((v-.56)*2.8);
      m.point(p.mirror?1-u:u,v,x,y,z,ember+.13*pulse,.55*ember+1.17*pulse+cloud,.12*ember+1.06*pulse+cloud);
    }
    if (broken && bridge) {
      for (const side of [-1,1]) m.grid(p.info,0,10,12,(u,v)=>{
        const seam=center+.018*Math.sin(v*18)+.009*Math.cos(v*42);
        surface(side<0 ? u*seam : seam+u*(1-seam),v,side);
      });
    } else {
      const slab=()=>m.grid(p.info,frame,bridge ? 18:10,bridge ? 7:14,(u,v)=>surface(u,v,0));
      if (broken) m.detach(k,hit>0 ? -1:1,p.id,slab);
      else slab();
    }
  }
}

export function drawDragonRig(r:Renderer,b:PaperBattle,transfer:number) {
  const h=b.head, t=b.w.t, reduced=b.w.brush.reducedMotion;
  const motion=reduced?.16:1;
  const intro=b.releaseT, exit=b.burning>=0?t-b.burning:0;
  const defeated=h.data.bossResult==='broken';
  const first=!(h.data.startPhase>1);
  const peel=first?smooth((intro-.145)/.156):1;
  const fly=first ? smooth((intro-.184)*4.1)*smooth((.76-intro)*3.65):0;
  const dive=b.plunge;
  const zoom=reduced?1:1+1.14*fly;
  const shock=b.landedAt ? Math.max(0,1-(t-b.landedAt)*3) : 0;
  const print=first?1-peel+1-clamp((intro-.036)/.084,0,1):0;
  const entrance=first?Math.min(1,.104*smooth(intro/.067)+Math.max(0,intro-.157)*1.51):intro*1.35;
  const settle=defeated?smooth((exit-1.52)/1.15):0;
  // 等传招的画卷铺开，再悄悄接回晓山。泼墨尚未收势时也留在峡谷。
  const opacity=1-smooth((transfer-.24)/.51);
  if(opacity>0) r.gorgeView={t,x:h.x,y:h.y,entrance,
    flame:b.phase===4?(defeated?1-settle:1-smooth(exit/1.86)):0,dive:motion*Math.max(fly,dive),
    opacity,tremor:shock*motion};
  if(h.dead) return;
  cover(r,b);
  if(!b.spine.p.length) return;
  const m=r.relief;
  if(b.cord?.cut===Infinity) {
    const {x,y}=b.target, size=206+52*(1-dive);
    m.pose(x,y,-.18,1,[1.7,.18,.14],.32+dive*.25,0);
    m.grid(r.atlas.get('pd-scroll-parts'),0,1,1,(u,v)=>{
      m.point(.5*u,.5*v,(u-.5)*size,(v-.56)*size*.83,0,.07,.015,0);
    });
  }
  rake(r,b,t,motion);
  if(first && intro>.114 && intro<.324) dab(r,intro);
  m.focus(h.x,h.y,zoom);
  const shade=r.atlas.get('pd-shade');
  for (const p of [h,...b.bodies]) {
    if(p.dead||p.alpha<=0) continue;
    const x=h.x+(p.x-h.x)*zoom, y=h.y+(p.y-h.y)*zoom;
    const s=p===h?1.72:.66*p.scaleX;
    r.shadows.push(shade,x+22,y+24,p.angle,zoom*s,zoom*s*1.22,0,0,0,1,1,1,p.alpha*.52*peel);
  }
  m.volume(()=>{
    paperSkin(r,b,t,motion*peel);
    talons(r,b,motion*peel);
    crown(r,b,t,motion*peel);
  },print);
  if(b.burning>=0 && defeated && !reduced) {
    scatter(r,b,b.tail,0);
    for(let i=0;i<b.bodies.length;i++) scatter(r,b,b.bodies[i],b.bodies.length-i);
    scatter(r,b,b.head,b.bodies.length+1);
  }
  if(b.enabled && b.register?.raising) {
    const q=b.register.raising, p=b.register.sealPoint;
    m.illuminate(p.x,p.y,126,q*.82,1.3,.31,.095);
    m.pose(p.x,p.y,h.angle,q*.76+.24,ivory,smooth(q*3),0);
    reliefStamp(m,(1-q)*motion,0,t,motion);
  }
  m.focus(0,0,1);
  if(first && intro<.357) awaken(r,b);
  splitScroll(r,b);
  looseSeals(r,b);
  twinFire(r,b);
  if(defeated && exit>0) bequeath(r,t,exit,b.w.player,reduced);
}

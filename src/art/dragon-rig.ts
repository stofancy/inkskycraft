// 纸龙与画中山河。判定点继续由战斗骨架持有，近景只在入场时放大。
import { clamp } from '../core/math';
import type { Renderer } from '../gl/renderer';
import type { Enemy } from '../game/enemy';
import { EYES, type PaperBattle } from '../stages/paper-battle';
import type { Peak } from '../stages/paper-peaks';
import { paperSkin, depthAt, ease as smooth, ivory } from './dragon-skin';
import { bequeath } from './dragon-ward';
import { crown } from './dragon-crown';
import { TEAR, pupils, splitScroll, kiln, inferno, pearl, looseSeals } from './dragon-wind';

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
  const m=r.relief, parts=r.atlas.get('pd-scroll-parts'), h=b.head;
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
    // 扑咬时两只前爪向前张开，咬住后往回抱。
    const front=parent!==b.bodies[5], q=b.pounce, pull=front && q && !tow ? motion*(1.3*smooth(q.fly*1.6)-.35*q.coil*(1-q.fly))*(1-smooth(q.held*5)) : 0;
    const ax=(-Math.sin(h.angle)*74+side*Math.cos(h.angle)*24)*pull, ay=(Math.cos(h.angle)*74+side*Math.sin(h.angle)*24)*pull;
    const base=parent && b.perch ? depthAt(parent===b.bodies[5]?5:0)+34 : front?138:61;
    const wrist=p.local(0,-31), z=base+(front?133:180)*load+40*Math.max(0,pull);
    wrist.x+=ax; wrist.y+=ay;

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
    m.pose(p.x+ax,p.y+ay,p.angle,1,p.tint,alpha,p.flash*.52,parent?.data.curl||0);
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

/** 一根石柱，脚下没在云里。越打裂口越长，石心的火从缝里透出来；打断后沿裂口散成几大块。 */
function island(r:Renderer,b:PaperBattle,p:Peak,show=1) {
  const m=r.relief, t=b.w.t, age=t-p.brokenAt, {w,h}=p.part.info, flip=p.part.mirror?-1:1;
  const hurt=1-p.hp/p.maxHp, hit=Math.max(0,1-(t-p.hitAt)*7), shake=hit*(1+4*hurt)*Math.sin(t*71);
  if(age>=0) {
    if(age>1.3) return;
    m.pose(p.x,p.y,0,p.size,[.93,1.06,1.08],smooth((1.3-age)*1.7),.04*Math.max(0,1-age*5));
    m.detach(age,p.push,p.seed,()=>m.grid(p.part.info,p.kind,20,12,(u,v)=>
      m.point(u,v,(u-.5)*w*flip,(v-.5)*h,30*Math.sin(u*Math.PI),.14*Math.max(0,1-age*3),.05*Math.max(0,1-age*3),0)));
    return;
  }
  // 被火燎过的山发红。刚从江底顶上来的先露一个尖。
  const up=b.harbor.peaks.grown(p), scorch=(b.inferno?.blast?.3:0)+(b.handy===p&&b.w.brush.active?.22:0)+(b.ammo===p||p.shot?.foe?.5:0), turn=p.shot?.angle??0;
  m.pose(p.x+shake,p.y+(1-up)*h*.42*p.size,turn,p.size,[.93+scorch,1.06,1.08-scorch],show*Math.min(1,up*3),.05*hit);
  m.grid(p.part.info,p.kind,8,8,(u,v)=>m.point(u,v,(u-.5)*w*flip*(.6+.4*up),(v-.5)*h*up,30*Math.sin(u*Math.PI)));
  if(p.shot) return;
  // 云从柱脚前面慢慢淌过去，柱子像从深谷里立起来。
  const mist=r.atlas.get('pd-mist');
  for(let i=0;i<3;i++) {
    const drift=Math.sin(t*(.21+i*.07)+p.seed+i*2.1), wide=(250+46*i)*p.size/1.6;
    m.pose(p.x+drift*34+(i-1)*42,p.y+(118+i*22)*p.size,0,1,[1,1,1],show*(.62-.1*i),0);
    m.grid(mist,0,1,1,(u,v)=>m.point(u,v,(u-.5)*wide,(v-.5)*wide*.42,120));
  }
  if(hurt<.08 || show<1) return;
  const stock=r.atlas.get('pd-xuan');
  for(let i=0;i<4;i++) {
    const grow=clamp(hurt*1.5-i*.16,0,1);
    if(!grow) continue;
    // 裂纹从山心往外爬，每折一段换一个方向。
    const a=p.seed+i*1.72, reach=(34+13*Math.sin(a*3))*grow;
    for(const core of [0,1]) {
      m.pose(p.x+shake,p.y,0,p.size,core?[.5,.16,.05]:[.012,.014,.02],1,0);
      m.grid(stock,0,1,7,(u,v)=>{
        const jag=(Math.round(v*7)%2?1:-1)*3.4*(1-v), wide=(core?.9:3)*(1-v)*(.4+grow);
        const d=4+v*reach, side=(u*2-1)*wide+jag, cs=Math.cos(a), sn=Math.sin(a)*.8;
        const heat=core*(p.held?1.5:.7)*hurt*(.7+.3*Math.sin(t*9+i));
        m.point(.3+u*.02,.3+v*.2,cs*d-sn*side,24+sn*d+cs*side,33+core,heat*1.6,heat*.5,heat*.07);
      });
    }
  }
}

export function drawDragonRig(r:Renderer,b:PaperBattle,transfer:number) {
  const h=b.head, t=b.w.t, reduced=b.w.brush.reducedMotion;
  const motion=reduced?.16:1;
  const woke=b.woke, exit=b.burning>=0?t-b.burning:0;
  const defeated=h.data.bossResult==='broken';
  const first=!(h.data.startPhase>1);
  const peel=first?smooth((woke-TEAR+.2)/.7):1;
  const fly=first ? smooth((woke-TEAR)*2)*smooth((3.9-woke)*.8):0;
  const dive=b.plunge;
  const zoom=b.loom;
  const shock=b.landedAt ? Math.max(0,1-(t-b.landedAt)*3) : 0;
  // 画里只有一颗没点睛的龙头。颜色从点下去的那只眼睛漫开，漫过整张脸，画纸才裂。
  const spread=woke<0?-200:1150*smooth(woke/1.25)**1.3-60;
  const print=first && spread<1080?2-smooth(b.unroll):0;
  const entrance=first?Math.min(1,.104*smooth(b.unroll)+(woke>TEAR?.045+(woke-TEAR)*.31:0)):1;
  const settle=defeated?smooth((exit-1.52)/1.15):0;
  // 等传招的画卷铺开，再悄悄接回晓山。泼墨尚未收势时也留在峡谷。
  const opacity=1-smooth((transfer-.24)/.51);
  if(opacity>0) r.gorgeView={t,x:h.x,y:h.y,entrance,
    flame:b.phase===4?(defeated?1-settle:1-smooth(exit/1.86)):b.phase===3?.3:0,dive:motion*Math.max(fly,dive),
    opacity,tremor:shock*motion,travel:b.harbor.peaks.travelled};
  if(h.dead) return;
  const seat=b.perch && b.perch.state!=='fall' ? b.perch.peak : undefined;
  for(const p of b.harbor.peaks.list) if(p!==seat || !b.spine.p.length) island(r,b,p,first?smooth((woke-TEAR-.35)*1.6):1);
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
  if(print) {
    const face=r.atlas.get('pd-scroll-face').frames, e=EYES[b.dotted];
    m.dye(e.x,e.y,spread,woke<0?0:smooth(woke*5)*smooth((1.25-woke)*3),face[3],face[1]);
  }
  m.focus(h.x,h.y,zoom);
  const shade=r.atlas.get('pd-shade');
  for(const p of [h,...b.bodies]) {
    if(p.dead||p.alpha<=0) continue;
    const x=h.x+(p.x-h.x)*zoom, y=h.y+(p.y-h.y)*zoom;
    const s=p===h?1.72:.66*p.scaleX;
    r.shadows.push(shade,x+22,y+24,p.angle,zoom*s,zoom*s*1.22,0,0,0,1,1,1,p.alpha*.52*peel);
  }
  m.volume(()=>{
    if(seat) island(r,b,seat);
    paperSkin(r,b,t,motion*peel);
    talons(r,b,motion*peel);
    crown(r,b,t,motion*peel);
  },print);
  if(b.burning>=0 && defeated && !reduced) {
    scatter(r,b,b.tail,0);
    for(let i=0;i<b.bodies.length;i++) scatter(r,b,b.bodies[i],b.bodies.length-i);
    scatter(r,b,b.head,b.bodies.length+1);
  }
  m.focus(0,0,1);
  for(const p of b.harbor.peaks.shots) island(r,b,p);
  if(first) pupils(r,b);
  splitScroll(r,b);
  looseSeals(r,b);
  kiln(r,b);
  inferno(r,b);
  pearl(r,b);
  if(defeated && exit>0) bequeath(r,t,exit,b.w.player,reduced);
}

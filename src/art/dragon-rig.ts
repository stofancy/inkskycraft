// 纸扎龙灯的开合、转身和焚解都跟随同一组灯节关节。
import { clamp } from '../core/math';
import type { Renderer } from '../gl/renderer';
import { RS } from '../gl/ribbons';
import type { Enemy } from '../game/enemy';
import type { PaperBattle } from '../stages/paper-battle';

const smooth=(t:number)=>{ t=clamp(t,0,1); return t*t*(3-2*t); };
const ivory=[1,1,1];
const relayLight=(p:Enemy,t:number)=>Math.max(0,1-Math.abs(t-(p.data.relayAt??-1)-.06)/.118);

// 先迎面掠过，再拉远到能看见扇尾。开战前归位，纸鸢的牵线也用这一视点。
export function dragonPass(b:PaperBattle) {
  const k=b.releaseT, x=b.head.x;
  if (k>=1 || b.w.brush.reducedMotion) return {pivot:x,zoom:1};
  const zoom=k<.5 ? 1+1.12*Math.sin(Math.PI*k)**4 :
    2.12-1.45*smooth((k-.5)/.27)+.33*smooth((k-.88)/.12);
  return {pivot:x+(980-x)*smooth((k-.68)/.1),zoom};
}

// 尾梢的五片素纸从同一枚铜钉展开。蓄力时先张扇，扫过后再收拢。
function fan(r:Renderer,b:PaperBattle,t:number,motion:number) {
  const p=b.tail, m=r.relief;
  if (p.dead || p.alpha<=0) return;
  const ash=p.data.curl||0;
  const sweep=b.move==='tail' ? smooth((b.age-b.wind)/.5)*(1-smooth((b.progress-.72)/.28)) : 0;
  const lift=b.releaseT<1 ? Math.sin(Math.PI*smooth((b.releaseT-.59)/.41)) : 0;
  const spread=.79+.5*lift+.53*sweep+.09*Math.abs(p.offRot)+motion*.05*Math.sin(t*3.9);
  m.pose(p.x,p.y,p.angle,p.scaleX,p.tint,p.alpha,p.flash,ash);
  m.grid(p.info,0,12,8,(u,v)=>{
    const rib=u*2-1, tip=v*v;
    const drag=motion*tip*(p.offRot*19+6*Math.sin(4*t-3*v));
    const x=rib*66*(1+(spread-1)*smooth(v*2.8))+drag;
    const y=(v-.11)*109-8*sweep*rib*rib*v;
    const z=6*Math.cos(rib*5*Math.PI)*v+tip*motion*9*Math.sin(t*3-2*v);
    const light=ash*2+sweep*tip*.45;
    m.point(u,v,x,y,z,light,light*.44,light*.08);
  });
}

// 节距只有 78。纸面留在两根横梁之间，颈口处只让两枚小铜套相接。
// 帧 0 是合拢的灯，帧 1 的中间是烛芯。开门时整扇纸绕两侧的灯骨转动。
function lantern(r:Renderer,b:PaperBattle,p:Enemy,i:number,t:number,motion:number) {
  if (p.dead || p.alpha<=0 || (b.releaseT>=1 && (p.x < -170 || p.x>1070 || p.y < -180 || p.y>1380))) return;
  const m=r.relief, ash=p.data.curl||0, d=p.data;
  const beat=t*4-i*.73;
  const hot=d.paperOpen && d.lampLeft>0 ? b.phase===4 ? d.heat : 1 : 0;
  const goal=d.warning ? .13 : smooth((hot-.08)*1.7);
  if (d.hingeGoal!==goal && b.phase!==4) {
    d.hingeStart=d.hinge??goal;
    d.hingeAt=t;
  }
  d.hingeGoal=goal;
  const door=b.phase===4 ? goal : d.hingeStart+(goal-d.hingeStart)*smooth((t-d.hingeAt)/.18);
  d.hinge=door;
  const tilt=(i ? b.bodies[i-1] : b.head).angle-p.angle;
  const roll=Math.sin(beat)*.082*motion+Math.sin(tilt)*.18;
  const wick=door*(1.03+.15*Math.sin(t*16-i));
  // 放线时从颈口逐节燃起。灯灭后纸面留下青灰的篾影，和未受击的暖灯区分。
  const lit=smooth((b.releaseT-.54)*35-i);
  const flash=relayLight(p,t);
  const lamp=d.lampLeft<=0 ? 0 : lit;
  const s=p.scaleX, tint=p.tint;
  const glow=.72+.11*motion*Math.sin(beat)+1.85*lit*(1-lit)+flash;
  const shell=[tint[0]*.51,tint[1]*.52,tint[2]*(.6-.11*lamp)];
  m.pose(p.x,p.y,p.angle,s,tint,p.alpha,p.flash*.58,ash);
  // 两个铜接口与灯芯始终固定在骨架上。纸门合起时仍可见一点透光。
  m.grid(p.info,1,14,12,(u,v)=>{
    const x=(u-.5)*84, y=(v-.5)*93;
    const wing=Math.sign(x)*Math.max(0,Math.abs(x)-12);
    const fire=wick*Math.max(0,1-x*x*.006-y*y*.00185);
    m.point(u,v,x-wing*(1-door),y,1-x*x*.013+wing*roll,fire*1.2,fire*.45,fire*.034);
  });
  m.pose(p.x,p.y,p.angle,s,shell,p.alpha,p.flash*.58,ash,s,lamp*glow);
  for(const side of [-1,1]) {
    const a=door*1.24+ash*.89+side*roll*(1-door);
    const sn=Math.sin(a),cs=Math.cos(a);
    m.grid(p.info,0,6,12,(u,v)=>{
      const q=side<0 ? 1-u : u, y=(v-.5)*93;
      const span=32*q, arch=1-Math.min(1,(y/29)**4);
      const paper=arch*(1-Math.min(1,span/23)**2);
      const hinge=22*arch;
      const fold=paper*8;
      const x=span*cs+door*hinge*(1-cs)+ash*ash*28;
      const z=(hinge-span)*sn+fold*cs;
      const rim=d.danger ? 1.7*arch*q*q : 0;
      const light=paper*(wick*.39+ash);
      const flare=(.23+.72*paper)*flash;
      m.point(.5+side*q*.5,v,side*x,y,z,light+rim+flare,light*.46+rim*.064+flare*.57,light*.06+flare*.08);
    });
  }
}

// 纸角和颊扇靠后，额灯、长吻向前。转身靠折面的高低带出侧向视差。
function crown(r:Renderer,b:PaperBattle,t:number,motion:number) {
  const p=b.head, m=r.relief;
  if(p.dead||p.alpha<=0) return;
  const ash=p.data.curl||0;
  const elapsed=b.age-b.wind;
  const jaw=p.frame===2 ? smooth(elapsed/.25)*smooth((b.warn+b.strike+.06-elapsed)/.23) : 0;
  const fire=Math.max(jaw,b.exposed ? .8 : 0,ash);
  const flash=relayLight(p,t);
  const turn=Math.sin(b.bodies[0].angle-p.angle);
  const tilt=turn*.39+Math.sin(t*3.6)*.064*motion;
  const pitch=jaw*.29+Math.sin(t*3.2)*.033*motion;
  const scale=p.scaleX*(1+motion*(.013*Math.sin(t*3.2)+.05*Math.sin(b.progress*Math.PI)*Number(b.active)));
  const dx=p.hitDirX*p.hitShake*.62;
  // 颈口随龙首转向，套在脊柱起点上。大幅回头时也能看见纸颈穿过铜套。
  m.pose(p.x,p.y,p.angle,p.scaleX,p.tint,p.alpha,0,ash);
  m.grid(b.bodies[0].info,0,4,4,(u,v)=>{
    const side=u*2-1;
    m.point(.5+side*.136,.066+v*.33,side*(9+4*v),p.info.anchors.neck[1]-5+v*32,4-side*side*5);
  });
  m.pose(p.x+5,p.y-6,p.angle,scale,ivory,p.alpha*.73,0);
  m.grid(r.atlas.get('pd-shade'),0,1,1,(u,v)=>m.point(u,v,(u-.5)*162,(v-.5)*167,0));
  m.pose(p.x+dx,p.y,p.angle,scale,p.tint,p.alpha,p.flash*.53,ash);
  const ct=Math.cos(tilt),st=Math.sin(tilt),cp=Math.cos(pitch),sp=Math.sin(pitch);
  // 须根收在上颌背后，转头、张口和压镜时都走龙首的局部坐标。
  const silk=r.atlas.get('pd-silk');
  for(const d of [-1,1]) {
    m.grid(silk,0,2,28,(u,v)=>{
      const flow=motion*Math.sin(4.3*t-6*v+d)*v;
      const drift=turn*26*v*v+flow*15;
      const x=6+65*(1-(1-v)**6)+10*Math.sin(v*9)*v+8*fire*v;
      const y=43+224*v*(1-v)**5-112*v**1.53+flow*13;
      const width=(u-.5)*(5.5-5.1*v);
      const a=smooth(v*4.3)*Math.PI*.5;
      const edge=(1-v)*(.27+fire*.28);
      m.point(u,v,d*(x+width*Math.sin(a))+drift+10*st,y+width*Math.cos(a),3,edge,edge*.47,.03);
    });
  }
  m.grid(p.info,jaw>.08 ? 2:0,18,22,(u,v)=>{
    const side=u*2-1,x=side*67,y=(v-.5)*145;
    const arch=Math.max(0,1-side*side*2.1);
    const z=arch*(13+18*Math.max(0,1-4*(v-.54)**2))+
       Math.max(0,1-v*2)*Math.abs(side)*43;
    const bank=z*ct-x*st;
    const crest=motion*Math.abs(side)**3*(4.2*Math.sin(t*5-v*6)+8*fire);
    const X=x*ct+(z-11)*st+side*crest;
    const Y=y*cp-bank*sp+crest*.29+9*jaw*smooth((v-.61)*3.6);
    const eyes=Math.max(0,1-104*(Math.abs(side)-.22)**2-205*(v-.64)**2);
    const jewel=Math.max(0,1-side*side*86-(v-.56)**2*340);
    const breath=jaw*Math.max(0,1-25*side*side-48*(v-.77)**2);
    const light=eyes*(.46+.16*Math.sin(t*7)+.31*fire+flash)+jewel*(.16+.55*fire+2*flash)+breath+ash*2;
    m.point(u,v,X,Y,y*sp+bank*cp,light,light*.54,light*.07);
  });
}

// 灯笼焚解时，纸屑取自这节灯自己的纸面。
function scatter(r:Renderer,b:PaperBattle,p:Enemy,at:number) {
  const t=b.w.t-b.burning-at*.176-.105;
  if(t<=0 || t>1) return;
  const m=r.relief, face=p===b.head;
  const skin=p.info;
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

// 肩到腕是一具可伸缩的纸筒，起落由肩与腕两个真实关节带动。
function sleeve(r:Renderer,b:PaperBattle,p:Enemy,motion:number) {
  const a=p.parent!.anchor(p.mirror?'clawR':'clawL'), hand=p.local(...p.jointRoot);
  const dx=hand.x-a.x,dy=hand.y-a.y,d=Math.hypot(dx,dy);
  if (d<22) return;
  const m=r.relief, skin=b.bodies[0].info, folds=16;
  const slack=Math.min(120,d*.19)*(b.gripAt&&!b.reboundAt ? .4:1)*(p.mirror ? -1:1);
  const reach=clamp((b.age-b.wind)/b.warn,0,1);
  const open=smooth(d/170);
  m.pose(a.x,a.y,Math.atan2(-dx,dy),1,p.tint,p.alpha*open,p.flash*.4);
  // 褶数固定。拉直时折峰下降，收爪时折峰挤在一起，露出两侧的竹条。
  const lift=4+8*(1-smooth(d/740));
  m.grid(skin,0,6,folds*2,(u,v)=>{
    const side=u*2-1, ridge=(v*folds*2)%2;
    const flex=.7+.21*motion*Math.sin(b.w.t*4-3*v);
    const x0=slack*flex*Math.sin(Math.PI*v);
    const turn=Math.atan2(slack*flex*Math.PI*Math.cos(Math.PI*v),d);
    const radius=(13-5*v+6*(1-v)**3+6*v**6+ridge*2)*open;
    const x=side*radius;
    const z=radius*(1-side*side)*.38+lift*ridge;
    const heat=motion*clamp(1-6*Math.abs(v-reach),0,1)*clamp(1-side*side*2,0,1);
    m.point(.5+.34*side,.36+ridge*.27,x0+x*Math.cos(turn),v*d-x*Math.sin(turn),z,heat*.89,heat*.36,heat*.04);
  });
}

// 落爪后指尖收拢。墨痕在纸鸢下方干掉，抓空时也不会凭空多出一座山。
const marks=new Float32Array(22), widths=new Float32Array(11);
function rake(r:Renderer,b:PaperBattle,age:number,motion:number) {
  if (age<=0 || age>=.76) return;
  const cs=Math.cos(-.18), sn=Math.sin(-.18);
  const pressure=1-(1-clamp(age/.23,0,1))**3;
  const alpha=clamp((.76-age)*2,0,1)*(.38+.62*motion);
  for (let i=-2;i<=2;i++) {
    for (let j=0;j<=10;j++) {
      const t=pressure*j/10;
      const x=i*(33-13*t*t)+(8+i)*Math.sin(t*Math.PI);
      const y=-62+Math.abs(i)*11+t*(162-18*Math.abs(i));
      marks[2*j]=b.target.x+x*cs-y*sn;
      marks[2*j+1]=b.target.y+x*sn+y*cs;
      widths[j]=.7+Math.min(1,t*6)*(20+2*Math.cos(i*7)-8*t);
    }
    const seed=b.target.x*.43+i*75;
    r.ribbonInk.strip(marks,widths,RS.InkWash,seed,age,0,alpha);
    r.ribbonInk.strip(marks,widths,RS.Writing,seed,age,0,alpha);
  }
}

function talons(r:Renderer,b:PaperBattle,motion:number) {
  const m=r.relief;
  for (const {part:p} of b.claws) {
    if (p.dead || p.alpha<=0) continue;
    const strike=b.enabled && b.move==='claw' && b.claw===p && p.parent;
    const tow=b.harbor.chain?.claw===p && b.harbor.chain.cut===Infinity;
    if (strike) sleeve(r,b,p,motion);
    const load=strike ? smooth(b.age/b.wind) : tow ? .66:0;
    const grab=strike && (b.gripAt||b.reboundAt);
    if (grab && b.active) rake(r,b,b.w.t-grab,motion);
    const closing=grab ? smooth((b.w.t-grab+.08)/.18) : 0;
    const release=b.reboundAt ? smooth((b.w.t-b.reboundAt)/.52) : 0;
    const spread=motion*(load*.52-closing*.98)*(1-release);
    const fire=load*(1-release);
    m.pose(p.x,p.y,p.angle,p.scaleX*(p.mirror?-1:1),p.tint,p.alpha,p.flash*.61,0,p.scaleY);
    m.grid(p.info,0,12,13,(u,v)=>{
      const q=smooth((v-.66)/.3), x=(u-.5)*80, y=(v-.5)*96;
      const tip=q*q*fire*(.55+.2*motion*Math.sin(b.w.t*11));
      m.point(u,v,x*(1+q*spread),y+q*spread*7,6-x*x*.014+q*spread*18,tip,tip*.39,tip*.07);
    });
  }
}

// 掩体与纸龙共用光照，但不随压镜放大。只有被挡下的弹才能点亮石面。
// 悬桥从实际撞点剖开，断面先坠，随后两端的桥亭才脱离。浮岛散成石块。
function cover(r:Renderer,b:PaperBattle) {
  const m=r.relief, reduced=b.w.brush.reducedMotion;
  for (const c of b.harbor.covers) {
    const p=c.part, age=b.w.t-c.brokenAt, broken=age>=0;
    if (age>=.84 || p.dead && !broken || p.alpha<=0) continue;
    const {w,h}=p.info, s=p.scaleX, bridge=p.def.sprite==='pd-bridge';
    const t=broken ? age : 0, k=reduced ? t*.12 : t;
    const light=b.w.t-c.hitAt;
    // 放线时悬桥隔着云雾。等扇尾收起，桥才显出全貌，留出灯与灯之间的空隙。
    const mist=bridge && !reduced && b.releaseT<1 ? .14+.86*smooth((b.releaseT-.78)/.22) : 1;
    const alpha=p.alpha*mist*smooth((.84-t)/.51);
    const hit=(c.hitX-p.x)/s, center=clamp(.5+hit/w,.11,.89);
    m.pose(p.x,p.y,0,s,p.tint,alpha,broken ? Math.max(0,.54-t*3.9) : 0);
    function surface(u:number,v:number,side:number) {
      let x=(u-.5)*w, y=(v-.5)*h;
      const ridge=bridge ? 1-4*(v-.5)**2 : Math.sin(u*Math.PI)*Math.sin(v*Math.PI);
      let z=bridge ? 8*ridge : 32*ridge+6*Math.sin(24*u+3*v);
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
      m.point(p.mirror?1-u:u,v,x,y,z,ember+.13*pulse,.55*ember+1.17*pulse,.12*ember+1.06*pulse);
    }
    if (broken && bridge) {
      for (const side of [-1,1]) m.grid(p.info,0,10,12,(u,v)=>{
        const seam=center+.018*Math.sin(v*18)+.009*Math.cos(v*42);
        surface(side<0 ? u*seam : seam+u*(1-seam),v,side);
      });
    } else {
      const slab=()=>m.grid(p.info,0,bridge ? 18:10,bridge ? 7:14,(u,v)=>surface(u,v,0));
      if (broken) m.detach(k,hit>0 ? -1:1,p.id,slab);
      else slab();
    }
  }
}

export function drawDragonRig(r:Renderer,b:PaperBattle) {
  const t=b.w.t, motion=b.w.brush.reducedMotion ? .23 : 1;
  cover(r,b);
  const {pivot,zoom}=dragonPass(b);
  r.relief.focus(pivot,b.head.y,zoom);
  // 投影和龙灯使用同一视点。灯笼收拢后的纸面只占原画宽高的七成。
  function shadow(p:Enemy,span=1) {
    if (p.dead || p.alpha<=0) return;
    const x=pivot+(p.x-pivot)*zoom, y=b.head.y+(p.y-b.head.y)*zoom;
    const size=zoom*span;
    r.shadows.push(p.info,x,y,p.angle,p.scaleX*size*(p.mirror?-1:1),p.scaleY*size,
      p.frame,0,0,1,1,1,p.alpha*.74);
  }
  shadow(b.tail);
  fan(r,b,t,motion);
  for(let i=b.bodies.length-1;i>=0;i--) {
    const p=b.bodies[i];
    lantern(r,b,p,i,t,motion);
    shadow(p,.71+.1*(p.data.hinge||0));
  }
  shadow(b.head);
  crown(r,b,t,motion);
  for(const {part} of b.claws) shadow(part);
  talons(r,b,motion);
  if(b.burning>=0 && b.head.data.bossResult==='broken' && motion===1) {
    scatter(r,b,b.tail,0);
    for(let i=0;i<b.bodies.length;i++) scatter(r,b,b.bodies[i],b.bodies.length-i);
    scatter(r,b,b.head,b.bodies.length+1);
  }
  r.relief.focus(0,0,1);
}

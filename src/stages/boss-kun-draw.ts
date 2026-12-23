// 鲲的绘制。身体是一张蒙在扁圆截面上的网格，城楼按屋顶高低起伏，钉子和链子立在皮肤上。位置都来自 boss-kun-rig。
import type { Renderer } from '../gl/renderer';
import type { Relief } from '../gl/relief';
import type { ArenaLamp } from '../gl/arena';
import { RS } from '../gl/ribbons';
import type { KunFight, Gun, House } from './boss-kun-fight';
import type { Nail, Point } from './boss-kun-chain';
import { BODY_W, SEA, halfAt, project, sunk } from './boss-kun-rig';
import { PI, clamp01, mix, smooth } from './boss-kit';
import { drawSun } from './boss-peng-draw';

const DIR='art/bosses/ch3/kun/', PENG_ARENA='art/bosses/ch3/peng/arena.webp';
const PLATE:Record<string,[number,number]>={city:[170,200]};
const white=[1,1,1] as const;

/** 城楼的高低：正殿三重檐，两边配殿，前面门楼。a、b 是贴图坐标。 */
function roofs(u:number,v:number) {
  const block=(x0:number,x1:number,back:number,eave:number,base:number,h:number)=>{
    const side=smooth((u-x0)*12)*smooth((x1-u)*12);
    if(side<=0) return 0;
    const rise=v>eave?smooth((base-v)/(base-eave))*.72:mix(1,.72,clamp01((v-back)/(eave-back)));
    return h*.56*side*rise*smooth((v-back+.05)*20);
  };
  return Math.max(4,block(.24,.76,.05,.22,.41,58),block(.09,.91,.15,.3,.42,27),block(.07,.4,.48,.6,.69,34),block(.6,.93,.48,.6,.69,34),block(.23,.77,.72,.83,.95,32));
}

/** 云里的部分往云色里化，只剩一道暗影。 */
const DEEP=[.2,.28,.36] as const;

function hide(m:Relief,r:Renderer,b:KunFight,flash:number) {
  if(b.morph>=PEEL) return;
  const {rig,pose:p,nails,w}=b, t=w.t, deep=sunk(p.z), front=peelAt(b.morph);
  const live=nails.filter(n=>Math.abs(n.pull)>.02||n.outAt<Infinity);
  const plates=[0,1,2].map(i=>({s:[.445,.615,.755][i],k:[1,.72,.46][i],on:1-smooth(b.shed[i]*2.5)}));
  const alpha=b.show*(1-deep);
  m.pose(0,0,0,1,white,alpha,flash);
  const sheet=r.atlas.get('boss-kun-whole'), wide=Math.PI*(Math.abs(p.roll)>.05?.72:.56);
  const jaw=smooth(p.jaw*1.6), ember=b.relief;
  m.grid(sheet,0,36,64,(u,v)=>{
    const s=1-v, j=rig.at(s), a=(u-.5)*2*wide, sn=Math.sin(a), cs=Math.cos(a), under=smooth((Math.abs(a)-1.5)*2.2);
    let x=j.x+j.nx*j.rx*sn+j.ux*j.rz*cs, y=j.y+j.ny*j.rx*sn+j.uy*j.rz*cs, z=j.z+j.nz*j.rx*sn+j.uz*j.rz*cs;
    // 嘴张开时下巴让到后面去，前面由张开的大口接上。
    if(s<.26) z-=jaw*smooth((.26-s)*9)*250*p.size;
    let shade=1-.34*under;
    // 城压着的地方照不到光，皮肉也往下陷一截。
    for(const c of plates) {
      const du=Math.abs(sn*j.rx)/(p.size*c.k*92), dv=Math.abs(s-c.s)*753/(c.k*106);
      const under=smooth((1.16-Math.max(du,dv))*3.4)*c.on, sink=(c.k<1?1:0)*under*24*p.size*c.k*Math.max(0,cs);
      shade*=1-.52*under;
      x-=j.ux*sink; y-=j.uy*sink; z-=j.uz*sink;
    }
    let glow=0;
    for(const n of live) {
      const dx=(s-n.s)*753, dy=sn*halfAt(s)*BODY_W-Math.sin(n.q*PI/2)*halfAt(n.s)*BODY_W, d=Math.exp(-(dx*dx+dy*dy)/900);
      // 皮肉跟着钉子鼓起来，松手又弹回去。
      const lift=n.out?0:n.pull*24*d*p.size;
      x+=(j.ux+n.pullX*.35)*lift; y+=(j.uy+n.pullY*.35)*lift; z+=j.uz*lift*1.6;
      if(n.out) {
        const age=t-n.outAt, front=Math.exp(-((Math.hypot(dx,dy)-age*420)**2)/1500)*Math.max(0,1-age*.8);
        glow+=d*Math.max(.1,.6-age*.3)+front*.24;
      }
    }
    const q=project({x,y,z}), low=sunk(z);
    // 褪鳞从七个钉口往外烧。烧蚀的门槛逐点给，刚好抵掉材质自带的方向，只剩离钉口的远近和纤维边。
    if(front>0) m.pose(0,0,0,1,white,alpha,flash,Math.max(0,Math.abs(u-.5)*.7+v*.38+front-holeOf(b,s,sn))/1.11);
    const fade=1-low, back=under*.1*fade;
    const g1=(glow+ember*.03)*fade;
    m.point(clamp01(.5+halfAt(s)*.992*sn),v,q.x,q.y,z,
      DEEP[0]*low+back+g1*.55,DEEP[1]*low+back*1.3+g1*1.05,DEEP[2]*low+back*1.6+g1*1.15,0,0,shade*mix(1,.1,low));
  });
}

/** 褪鳞到这一步就褪完了。 */
const PEEL=.56;
const peelAt=(morph:number)=>morph<=0?0:morph/PEEL*1.62;
/** 皮上一点离最近的钉口有多远。sn 是横过身子的位置，-1 到 1。 */
function holeOf(b:KunFight,s:number,sn:number) {
  let d=9;
  for(const n of b.nails) d=Math.min(d,Math.hypot((s-n.s)*753,(sn*halfAt(s)-Math.sin(n.q*PI/2)*halfAt(n.s))*BODY_W)/235);
  return d;
}

/** 掀起来的鳞。先翘起一边，再离身翻着飞走，正面是星纹蓝，背面是白的。 */
function scales(m:Relief,r:Renderer,b:KunFight) {
  if(b.morph<=0 || b.morph>.86) return;
  const front=peelAt(b.morph), sheet=r.atlas.get('boss-kun-whole'), size=b.pose.size;
  for(let i=0;i<230;i++) {
    const s=.03+.93*((i*.75488)%1), q=-.86+1.72*((i*.56984+.13)%1), sn=Math.sin(q*PI/2);
    // 比烧到的那条边早一点翘起来。
    const age=(front-holeOf(b,s,sn)-.02)*1.86, seed=(i*.3247)%1;
    if(age<0 || age>1.9) continue;
    const v0=b.rig.skin(s,q,5*size), c=project(v0), free=Math.max(0,age-.22), e=free*free;
    const dx=(c.x-450)*.9+(seed-.5)*150, dy=-120-150*seed;
    const x=c.x+dx*(free*.5+e*.55), y=c.y+dy*(free*.35+e*.8)-10*smooth(age/.22);
    const flip=1.15*smooth(age/.22)+free*(4+4*seed), cs=Math.cos(flip), k=size*(1+.35*free)*(1-smooth((age-1.3)/.6)), hot=Math.max(0,1-age*1.5);
    const cu=.5+halfAt(s)*.99*sn, cv=1-s, face=cs>0;
    m.pose(x,y,(q*.6)+free*(seed-.5)*5,k,face?white:[2.2,2.1,1.9],1,0);
    m.grid(sheet,0,4,4,(a,d)=>{
      const w=Math.sqrt(Math.max(.04,1-(d*2-1)**2)), h=(d-.5)*2;
      m.point(clamp01(cu+(a-.5)*.08*w),clamp01(cv+h*.029),(a-.5)*36*w,h*23*cs,v0.z+30+120*free+Math.sin(flip)*h*26,hot*.5+.04,hot*.32+.05,hot*.08+.07);
    });
  }
}

/** 沉在云底时只有一片影子。叠三层，边上淡、中间浓，不露出身上的明暗。 */
function shadow(m:Relief,r:Renderer,b:KunFight,deep:number) {
  const {rig,pose:p}=b, sheet=r.atlas.get('boss-kun-whole'), fin=r.atlas.get('boss-kun-fin');
  const dark=mix(1,1.5,smooth((SEA-p.z-100)/500));
  for(const grow of [1.13,1.04,.95]) {
    m.pose(0,0,0,1,[.02,.03,.05],b.show*deep*.3,0);
    m.grid(sheet,0,8,36,(u,v)=>{
      const s=1-v, j=rig.at(s), a=(u-.5)*2*j.rx*grow, q=project({x:j.x+j.nx*a,y:j.y+j.ny*a,z:j.z});
      m.point(clamp01(.5+(u-.5)*2*halfAt(s)),v,q.x,q.y,0,.055*dark,.1*dark,.165*dark);
    });
    const j=rig.at(.37);
    for(const side of [-1,1]) m.grid(fin,0,8,4,(u,v)=>{
      const a=side*(j.rx*.8+u*330*p.size*grow), up=(.86-v)*219*p.size*grow+Math.sin(rig.beat-u*1.7)*40*u*p.size;
      const q=project({x:j.x+j.nx*a-j.fx*up,y:j.y+j.ny*a-j.fy*up,z:j.z});
      m.point(u,v,q.x,q.y,0,.055*dark,.1*dark,.165*dark);
    });
  }
}

const lens=(z:number)=>1/(1-Math.max(-600,Math.min(520,z))*.00085);
/** 大鹏身上的一点落到画面。 */
const LOOM=.8, NEST={x:450,y:250};

function fins(m:Relief,r:Renderer,b:KunFight,flash:number) {
  const {rig,pose:p}=b, j=rig.at(.37), size=p.size, to=b.morph<0?0:smooth((b.morph-.36)/.34), wipe=clamp01((b.morph-.26)/.32), shake=b.morph<0?0:smooth((b.morph-.1)/.1)*(1-smooth((b.morph-.4)/.14));
  const deep=sunk(p.z), beat1=rig.beat, wing=r.atlas.get('boss-kun-new-wing'), fin=r.atlas.get('boss-kun-fin');
  for(const side of [-1,1]) {
    m.pose(0,0,0,1,white,b.show*(1-deep),flash);
    m.grid(wipe>=1?wing:fin,0,18,8,(u,v)=>{
      // 从肩到梢一路换成羽毛，换到哪里哪里亮一下。
      const w0=wipe<=0||wipe>=1?0:smooth(wipe*1.9-u*.9);
      if(wipe>0 && wipe<1) m.project(wing,0,w0);
      const a=Math.max(-.06,u-.05), beat=beat1-a*1.7;
      const sweep=b.finLift+(.2+.34*p.flap*3)*Math.sin(beat)*a+.12+shake*.5*a*Math.sin(b.w.t*21-u*3.4), along=a*330*size, up=(.86-v)*219*size;
      const c=Math.cos(sweep), d=Math.sin(sweep), edge=j.rx*.86;
      // 前缘厚、后缘薄，挥起来后缘慢半拍。
      const lag=(v-.86)*Math.sin(beat-.8)*42*size*a, ridge=Math.sin(clamp01(v)*PI)*13*size;
      const hx=side*(edge+along*c), hz=along*d+lag+ridge-j.rz*.12;
      const q={x:j.x+j.nx*hx+j.ux*hz-j.fx*up,y:j.y+j.ny*hx+j.uy*hz-j.fy*up,z:j.z+j.nz*hx+j.uz*hz-j.fz*up};
      const s=project(q), low=sunk(q.z), h=w0*(1-w0)*2.2;
      let x=s.x, y=s.y, z=q.z;
      if(to>0) {
        // 伸开成翅膀：肩、肘、腕依次甩出去，扇那一下整片往下压。
        const w=u*460-7.8, n=v*225.3-110.4, late=smooth((to*1.5-u*.5)), press=b.wingBeat*(w/446)**1.4;
        const wx=side*(104+w*Math.cos(press*.7)), wy=-84+n+w*Math.sin(press*.7), wz=-14+30*(1-clamp01(Math.abs(n+w*.2-22)/120)**2)+press*60, k=LOOM*lens(wz);
        x=mix(x,NEST.x+wx*k,late); y=mix(y,NEST.y+wy*k,late); z=mix(z,wz+90,late);
      }
      m.point(u,v,x,y,z,DEEP[0]*low+h*1.5,DEEP[1]*low+h*.95,DEEP[2]*low+h*.3,u,v,mix(1,.12,low));
    });
  }
}

/** 褪掉鱼身以后露出来的鹏。先画它，外面那层鱼皮烧到哪，哪里就露出来。 */
function bird(m:Relief,r:Renderer,b:KunFight) {
  if(b.morph<=0) return;
  // 先是蒙在鱼身底下的一层白羽，鳞褪完再收成鸟身；头一直埋着，最后才抬起来。
  const {rig}=b, form=smooth((b.morph-.5)/.22), grown=smooth((b.morph-.54)/.26), rise=clamp01((b.morph-.8)/.16), t=b.w.t, warm=.5*Math.sin(PI*form);
  const head=smooth(rise)+.22*Math.sin(rise*PI)*rise, show=1;
  const back=-150*(1-smooth((b.morph-.6)/.24));
  // 尾扇从鱼尾的位置收拢再抖开。
  if(grown>0) {
    m.pose(NEST.x,NEST.y,0,LOOM,white,1,0);
    m.grid(r.atlas.get('boss-kun-new-tail'),0,18,8,(u,v)=>{
      const up=1-v, side=(u-.5)*2, a=.05*Math.sin(t*2.1+side*2.2-up*2)*up, fan=.7*grown*(1+.35*Math.sin(grown*PI));
      const x=side*215*(.42+.58*fan), y=-up*256*(.86+.14*fan)*(.12+.88*grown), z=-60-46*up*up, k=lens(z);
      m.point(u,v,(x*Math.cos(a)-y*Math.sin(a))*k,(-118+x*Math.sin(a)+y*Math.cos(a))*k,z+back,warm*.5*up,warm*.3*up,0,0,0,.62+.38*up);
    });
    // 飞羽一根根弹出来，八根，越靠外越晚。
    for(const side of [-1,1]) for(let n=0;n<8;n++) {
      const g=smooth(grown*2.2-n*.14);
      if(g<.03) continue;
      const i=n/7, at=1.12+1.83*i**.86, k0=Math.min(2,Math.floor(at)), u0=at-k0, p=ARM[k0], q=ARM[k0+1], press=b.wingBeat*.7*(mix(p[0],q[0],u0)/446);
      const jx=mix(p[0],q[0],u0), jy=mix(p[1],q[1],u0), rx=side*(104+jx*Math.cos(press)-jy*Math.sin(press)), ry=-84+jx*Math.sin(press)+jy*Math.cos(press);
      const aim=1.42-1.5*i**.8+press*1.3, len=(168+74*i)*(.15+.85*g), dx=side*Math.cos(aim), dy=Math.sin(aim), half=26*(.4+.6*g);
      m.pose(NEST.x,NEST.y,0,LOOM,white,show,0);
      m.grid(r.atlas.get('boss-kun-new-feather'),0,2,6,(u,v)=>{
        const c=(u-.5)*2*half, bow=.12*Math.sin(t*3+n)*v*v*len*.5*side, z=-40+9*(1-(2*u-1)**2), k=lens(z);
        m.point(u,v,(rx+dx*len*v-dy*(c+bow))*k,(ry+dy*len*v+dx*(c+bow))*k,z+back,warm*.9*v,warm*.55*v,warm*.15*v,0,0,.7+.3*v);
      });
    }
  }
  m.pose(0,0,0,1,white,1,0);
  m.grid(r.atlas.get('boss-kun-new-body'),0,20,30,(u,v)=>{
    const s=(u-.5)*2, e=s*s*(1-smooth((v-.7)*4)), tuck=(1-head)*smooth((v-.52)*3);
    const z=86*Math.sqrt(Math.max(0,1-s*s))*smooth(v*2.6)*(1-.25*smooth((v-.55)*3))+58*Math.exp(-(s*s)*40)*smooth((v-.68)*4)*(1-tuck)-70*tuck, k=lens(z)*LOOM;
    // 埋着头的时候，脖子以下缩短一截，压在胸前的影子里。
    const down=(v-.5)-Math.max(0,v-.56)*.5*(1-head);
    let x=NEST.x+(s*140.5+s*e*5*Math.sin(t*4.1+v*9+s*2))*k, y=NEST.y+down*422*k, d=z*LOOM+back;
    if(form<1) {
      const at=.985*(1-v), j=rig.at(at), a=s*1.5, sn=Math.sin(a), cs=Math.cos(a), puff=.95+.03*Math.sin(v*40+t*3);
      const q={x:j.x+j.nx*j.rx*sn*puff+j.ux*j.rz*cs*.93,y:j.y+j.ny*j.rx*sn*puff+j.uy*j.rz*cs*.93,z:j.z+j.nz*j.rx*sn+j.uz*j.rz*cs*.93-9}, c=project(q);
      x=mix(c.x,x,form); y=mix(c.y,y,form); d=mix(q.z,d,form);
    }
    // 蒙在鱼身上时只取胸背那片密羽，收身时五官才跟着铺开。
    m.point(mix(.5+(u-.5)*.56,u,form),mix(.16+v*.46,v,form),x,y,d,warm*.7,warm*.45,warm*.14,0,0,1-.3*tuck);
  });
  // 鳞掀掉的地方，底下的羽毛一片片松开竖起来，收身的时候又伏下去。
  const peel=peelAt(b.morph), body=b.pose.size, plume=r.atlas.get('boss-kun-new-feather');
  if(b.morph<.56) for(let row=0;row<15;row++) for(let i=0;i<9;i++) {
    const s=.018+.061*row, q=((i+(row%2)*.5)/8.5-.5)*1.7, sn=Math.sin(q*PI/2), age=(peel-holeOf(b,s,sn)-.12)*1.86;
    if(age<=0) continue;
    const o=rig.skin(s,q,-2*body), e=rig.skin(Math.min(.99,s+.09),q*.96,(4+16*Math.exp(-age*2.5)+2*Math.sin(t*5+row+i*2))*body), a=project(o), c=project(e);
    const grow=smooth(age*2.4)*(1-smooth((b.morph-.47)/.09)), l=Math.hypot(c.x-a.x,c.y-a.y)*1.35*grow, w=36*body*(.4+.6*grow)*Math.max(.35,Math.cos(q*PI/2));
    m.pose(a.x,a.y,Math.atan2(c.y-a.y,c.x-a.x)-PI/2,1,[1.12,1.1,1.05],1,0);
    m.grid(plume,0,2,3,(u,v)=>m.point(u,v,(u-.5)*w,v*l,mix(o.z,e.z,v)+4*(1-(2*u-1)**2)+3,0,0,0,0,0,.72+.28*v));
  }
  // 朱红的令牌从上头砸下来，钉在额头上。
  const d=b.w.t-b.decreeAt;
  if(d<0) return;
  const fall=1-clamp01(d/.2), size=1+2.2*fall*fall, heat=Math.max(.22,1.2-d*1.4);
  m.pose(NEST.x,NEST.y,0,LOOM,white,smooth(d*20),0);
  m.grid(r.atlas.get('boss-kun-new-decree'),0,6,10,(u,v)=>{ const z=92+6*(1-(2*u-1)**2), k=lens(z);
    m.point(u,v,(u-.5)*52*size*k,(-14-fall*fall*520+(v-.5)*157*size)*k,z+fall*200,heat*.4,heat*.05,0); });
}
/** 翼骨的肩、肘、腕、尖，和 boss-peng-rig 里的一样。 */
const ARM=[[0,0],[151,-18.5],[281,-54],[446,-108]] as const;

/** 正对镜头张开的大口。上唇顶着脸，下颌一路掉下来。 */
function maw(m:Relief,r:Renderer,b:KunFight) {
  const p=b.pose, jaw=p.jaw;
  if(jaw<.02) return;
  const j=b.rig.at(.215), size=p.size, ca=Math.cos(p.yaw), sa=Math.sin(p.yaw);
  const c={x:j.x+j.ux*j.rz*.72+j.fx*20*size,y:j.y+j.uy*j.rz*.72+j.fy*20*size,z:j.z+j.uz*j.rz*.72+j.fz*20*size};
  const open=smooth(jaw*1.15), W=350*size*(1+.05*Math.sin(b.w.t*7)*Math.abs(b.suck)*open), H=202*size;
  const down=(v:number)=>v<.34?(v-.34)*H*mix(.55,1.05,open):(v-.34)*H*mix(.16,1.18,open);
  // 唇往前探，喉咙往里陷。
  const well=(k:number,v:number)=>Math.exp(-(((v-.47)/.19)**2))*Math.exp(-((k/.66)**2));
  const deepAt=(k:number,v:number)=>c.z+34*size*(1-k*k)-well(k,v)*140*size*open+(v>.7?40*size*open:0);
  const put=(a:number,y:number,z:number)=>project({x:c.x+a*ca-y*sa,y:c.y+a*sa+y*ca,z});
  const white0=b.suck<0?b.throat:0;
  m.pose(0,0,0,1,white,b.show*smooth(jaw*5),0);
  m.grid(r.atlas.get('boss-kun-maw'),0,24,22,(u,v)=>{
    const k=(u-.5)*2, inner=well(k,v)*open, z=deepAt(k,v), q=put((u-.5)*W,down(v),z), hot=inner*white0;
    // 越往里越暗，最深处几乎是黑的。
    m.point(u,v,q.x,q.y,z,hot*1.3,hot*1.1,hot*1.2,0,0,1-.93*smooth(inner*1.25));
  });
  // 水涡贴着喉咙壁往里卷，三股亮水，越近中心越快、越细，到底没进黑里。
  const power=smooth(Math.abs(b.suck)*1.4)*open;
  if(power<.03) return;
  const dir=b.suck<0?-1:1, t=b.w.t;
  m.pose(0,0,0,1,[.03,.09,.13],b.show*power,0);
  m.grid(r.atlas.get('boss-kun-puff'),0,54,12,(u,v)=>{
    const a=u*PI*2, rr=v**1.25, k=Math.cos(a)*rr*.72, w=.475+Math.sin(a)*rr*.27, z=deepAt(k,w)+7*size, q=put(k*W/2,down(w),z);
    const arm=(.5+.5*Math.sin(3*a+8.5*Math.log(rr+.09)+dir*t*7))**3, fine=(.5+.5*Math.sin(7*a+15*Math.log(rr+.09)+dir*t*10))**4;
    const lit=(arm*1.5+fine*.5)*smooth((rr-.13)*3.2);
    m.point(.5+Math.cos(a)*rr*.42,.5+Math.sin(a)*rr*.42,q.x,q.y,z,lit*.42,lit*1.02,lit*1.12);
  });
}

/** 被吸进去的云丝和碎瓦，绕着弯卷向嘴里，越近越小。 */
function drawnIn(m:Relief,r:Renderer,b:KunFight) {
  const power=smooth(Math.max(0,b.suck)*1.3), t=b.w.t, o=b.mouth;
  if(power<.03) return;
  for(let i=0;i<34;i++) {
    const chip=i>=16, seed=(i*.61803)%1, p=(t*(chip?.5:.36)*(.8+.4*seed)+(i*.7548)%1)%1, far=(1-p)**1.35;
    const a=mix(.12,PI-.12,(i*.5698)%1)+(i%2?1:-1)*.9*p*p, d=o.r*.12+(chip?820:900)*far;
    const x=o.x+Math.cos(a)*d, y=o.y+Math.sin(a)*d*.95, f=power*smooth(p*6)*smooth((1-p)*7), long=1+1.1*p*(1-p)*4;
    if(chip) {
      const k=(9+12*seed)*(.35+.65*far), cu=.2+.6*seed, cv=.2+.12*((i*7)%5);
      m.pose(x,y,t*(3+4*seed)+i,1,[.9,.95,1],f*.9,0);
      m.grid(r.atlas.get('boss-kun-city'),0,1,1,(u,v)=>m.point(cu+u*.06,cv+v*.05,(u-.5)*k*1.5+(v-.5)*k*.5,(v-.5)*k,300));
    } else {
      const k=(200+130*seed)*(.12+.88*far);
      quad(m,r,i%3?'boss-kun-cloud':'boss-kun-puff',x,y,k*long*(i%2?1:-1),k*.5,a+(i%2?.5:-.5)*(1-p)*.8,[1.05,1.08,1.1],f*.75);
    }
  }
}

function city(m:Relief,r:Renderer,b:KunFight,i:number) {
  const c=[1,.72,.46][i], k=b.pose.size*c, at=b.plateOf(i), [W,H]=PLATE.city;
  const middle=at(0,0,0), low=sunk(middle.z), gone=1-smooth((b.shed[i]-.82)*6);
  if(gone<=0) return;
  m.pose(0,0,0,1,white,b.show*mix(1,.5,low)*gone,b.body.flash*.3);
  m.grid(r.atlas.get('boss-kun-city'),0,20,24,(u,v)=>{
    const h=roofs(u,v);
    const q=at((u-.5)*W*k,(.5-v)*H*k,h*k), s=project(q);
    const f=sunk(q.z);
    m.point(u,v,s.x,s.y,q.z,DEEP[0]*f,DEEP[1]*f,DEEP[2]*f,0,0,mix(1,.14,f));
  });
}

const path:Point[]=[];
/** 一节一节的链环，正面和侧面交替。拉紧时发亮，松了往下坠。 */
function chain(m:Relief,r:Renderer,line:readonly Point[],size:number,strain:number,alpha=1,ready=0) {
  const link=r.atlas.get('boss-kun-link'), long=25*size;
  let total=0;
  for(let i=1;i<line.length;i++) total+=Math.hypot(line[i].x-line[i-1].x,line[i].y-line[i-1].y);
  const n=Math.max(3,Math.round(total/(long*.66))), step=total/n;
  let seg=1, passed=0, l=Math.hypot(line[1].x-line[0].x,line[1].y-line[0].y);
  for(let i=0;i<n;i++) {
    const d=(i+.5)*step;
    while(d>passed+l && seg<line.length-1) { passed+=l; seg++; l=Math.hypot(line[seg].x-line[seg-1].x,line[seg].y-line[seg-1].y); }
    const a=line[seg-1], c=line[seg], u=clamp01((d-passed)/(l||1)), face=i%2===0;
    const heat=strain*(.5+.5*Math.sin(b0+i));
    m.pose(mix(a.x,c.x,u),mix(a.y,c.y,u),Math.atan2(c.y-a.y,c.x-a.x)+PI/2,1,[1.5+.5*ready,1.32+.38*ready,1.12+.2*ready],alpha,0);
    const wide=(face?18:8)*size, z=mix(a.z,c.z,u)+(face?0:3);
    m.grid(link,0,2,1,(x,y)=>m.point(x,y,(x-.5)*wide,(y-.5)*(step*1.42),z+4*Math.sin(x*PI),heat*1.2+ready*.16,heat*.55+ready*.1,heat*.12+ready*.03));
  }
}
let b0=0;

function nail(m:Relief,r:Renderer,b:KunFight,n:Nail) {
  const pull=Math.max(0,n.pull), size=n.scale, low=sunk(n.root.z), t=b.w.t;
  if(n.out) {
    const age=t-n.outAt;
    if(age>1.6) return;
    const f=n.fly;
    m.pose(f.x,f.y,f.angle,1,white,smooth((1.6-age)*2),0);
    m.grid(r.atlas.get('boss-kun-nail'),0,3,6,(u,v)=>m.point(u,v,(u-.5)*36*size,(v-.5)*75*size,260+14*Math.sin(u*PI),.5*Math.max(0,1-age*2),.2*Math.max(0,1-age*2),0));
    return;
  }
  // 平时只露出钉帽，松动一点多露一截钉身。
  const show=.6+.36*Math.max(n.loose*.45,pull), rise=b.riseOf(n)*size, angle=Math.atan2(n.axis.x,-n.axis.y);
  const shiver=n.twang<.5?Math.sin(n.twang*80)*3*(1-n.twang*2):0;
  const warm=n.cracked?.35+.2*Math.sin(t*12):.11+(b.able(n)?.1+.07*Math.sin(t*7):0), tall=75*size;
  m.pose(n.root.x+shiver,n.root.y,angle,1,[1.4,1.28,1.15],b.show*mix(1,.5,low),(n.part?.flash??0)*.5);
  m.grid(r.atlas.get('boss-kun-nail'),0,4,8,(u,v)=>{
    const k=v*show;
    m.point(u,k,(u-.5)*36*size,k*tall-rise-tall*.13,n.root.z+26*size+12*size*Math.sin(u*PI)-v*20*size,warm*1.6,warm*.5,warm*.1,0,0,mix(1,.14,low));
  });
}

function gun(m:Relief,r:Renderer,b:KunFight,q:Gun) {
  const low=sunk(q.z);
  if(low>.7 || b.shed[q.city]>.7) return;
  const dead=q.brokenAt<Infinity, k=q.k*(q.heavy?1:.62), t=b.w.t;
  const cx=Math.cos(q.angle), cy=Math.sin(q.angle), back=(q.kick*11+smooth((q.charge-.7)*3.4)*6)*k;
  // 平面正对镜头时会算出坏法线，炮身留一点斜度。
  const heat=q.charge*(.55+.2*Math.sin(t*30));
  m.pose(q.x-cx*back,q.y-cy*back,q.angle-PI/2,1,dead?[.26,.28,.32]:[.52,.59,.68],b.show*(1-low),(q.part.flash??0)*.5);
  m.grid(r.atlas.get('boss-kun-gun'),0,6,8,(u,v)=>{
    const tube=v>.36?Math.sqrt(Math.max(0,1-((u-.5)/.19)**2)):.4, sag=dead?smooth(v*1.4)*9*k:0;
    const mouth=smooth((v-.72)*4)*heat;
    m.point(u,v,(u-.5)*40*k,(v-.3)*59*k*(dead?.86:1),q.z+30*k+tube*9*k-sag+(u+v*2)*2*k,mouth*2.1,mouth*1.05,mouth*.26);
  });
}

function house(m:Relief,r:Renderer,b:KunFight,h:House) {
  const t=b.w.t, gone=h.goneAt<Infinity?1-smooth((t-h.goneAt)/.4):1, born=smooth((t-h.bornAt)*1.6), k=h.size*gone*(.7+.3*born);
  if(k<=.02) return;
  const flip=h.seed>.5?-1:1;
  m.pose(h.x,h.y,h.angle,k,white,born,0);
  // 光从喉咙那边照过来，另一面沉在暗里。
  const lx=b.mouth.x-h.x, ly=b.mouth.y-h.y, l=Math.hypot(lx,ly)||1, c=Math.cos(-h.angle), s=Math.sin(-h.angle), dx=(lx*c-ly*s)/l, dy=(lx*s+ly*c)/l;
  m.grid(r.atlas.get('boss-kun-house'),0,6,8,(u,v)=>{
    const x=(u-.5)*118*flip, y=(v-.5)*150, side=(x*dx+y*dy)/70, lit=Math.max(0,side)*b.throat*.4;
    m.point(u,v,x,y,300+24*Math.cos((u-.5)*PI)*Math.cos((v-.5)*2),lit*.2,lit*.9,lit,0,0,.92+.12*side);
  });
}

function quad(m:Relief,r:Renderer,id:string,x:number,y:number,w:number,h:number,angle:number,tint:readonly number[],alpha:number,z=420) {
  m.pose(x,y,angle,1,tint,alpha,0);
  m.grid(r.atlas.get(id),0,1,1,(u,v)=>m.point(u,v,(u-.5)*w,(v-.5)*h,z));
}
function puffs(m:Relief,r:Renderer,b:KunFight,front:boolean) {
  const t=b.w.t;
  for(const p of b.puffs) {
    const age=t-p.at, k=age/p.sec;
    if(k>=1 || p.front!==front) continue;
    const e=(1-Math.exp(-age*2.6))/2.6, size=p.size*(.5+.9*Math.sqrt(k)), a=smooth(k*8)*smooth((1-k)*1.5);
    const x=p.x+p.vx*e, y=p.y+p.vy*e+40*age*age;
    quad(m,r,'boss-kun-puff',x,y,size*1.5,size,(p.seed-.5)*1.2+age*.2*(p.seed-.5),[1,1,1],a*.8);
    if(p.seed>.55) quad(m,r,'boss-kun-cloud',x,y+size*.1,size*1.7*(p.seed>.78?-1:1),size*.55,(p.seed-.75)*.7,[1.02,1.02,1.02],a*.9);
  }
}

/** 背上的星纹：连在一起的几组星，它松快的时候一组组亮起来。 */
const STARS=[[[.29,-.62],[.32,-.46],[.36,-.6],[.4,-.52]],[[.29,.62],[.32,.46],[.36,.6],[.4,.52]],[[.44,-.7],[.5,-.58],[.55,-.7],[.6,-.5]],[[.44,.7],[.5,.58],[.55,.7],[.6,.5]],[[.14,-.4],[.17,-.15],[.17,.15],[.14,.4]],[[.86,-.3],[.9,-.6],[.93,-.85]],[[.86,.3],[.9,.6],[.93,.85]]] as const;
/** 一小片软光，跟身体共用深度，被城楼挡住的就看不见。 */
function gleam(m:Relief,r:Renderer,x0:number,y0:number,z0:number,x1:number,y1:number,z1:number,w:number,red:number,green:number,blue:number,alpha:number) {
  const l=Math.hypot(x1-x0,y1-y0), c=l?(x1-x0)/l:1, s=l?(y1-y0)/l:0, long=l+w;
  m.pose((x0+x1)/2,(y0+y1)/2,Math.atan2(s,c),1,[.5,.9,1],alpha,0);
  m.grid(r.atlas.get('boss-kun-puff'),0,1,1,(u,v)=>m.point(u,v,(u-.5)*long,(v-.5)*w,mix(z0,z1,u)+v*.6,red,green,blue));
}
function stars(m:Relief,r:Renderer,b:KunFight) {
  const power=Math.min(1,b.relief*.75+.12)*b.show*(1-smooth(b.morph*7)), t=b.w.t, done=b.nails.filter(n=>n.out).length, size=b.pose.size;
  STARS.forEach((line,i)=>{
    if(line[0][0]<.25 && b.pose.jaw>.05) return;
    const a=power*(.45+.55*Math.sin(t*1.7-i*1.1)**2)*(i<done?1.25:.55);
    let old:{x:number;y:number;z:number;f:number}|undefined;
    for(const [s,q] of line) {
      const v=b.rig.skin(s,q,5*size), c=project(v), f=(1-sunk(v.z))*(v.nz>-.1?1:0)*a, now={x:c.x,y:c.y,z:v.z,f};
      if(old && Math.min(f,old.f)>.02) {
        // 两颗星之间沿着皮肤连，中间补一段，免得直直穿过去。
        gleam(m,r,old.x,old.y,old.z,now.x,now.y,now.z,5*size,.25,.85,1.05,Math.min(f,old.f)*.55);
      }
      if(f>.02) gleam(m,r,c.x,c.y,v.z+2,c.x,c.y,v.z+2,17*size,.95,1.2,1.1,Math.min(1,f*1.2));
      old=now;
    }
  });
}
/** 钉子留下的口子，拔掉以后从两边合拢，合上那一下亮成一道细缝，再淡掉。 */
function wounds(m:Relief,r:Renderer,b:KunFight) {
  if(b.morph>=0) return;
  for(const n of b.nails) {
    const age=b.w.t-n.outAt;
    if(!(age>=0 && age<1.7)) continue;
    const v=b.rig.skin(n.s,n.q,4*b.pose.size), c=project(v), size=b.pose.size*n.size*c.k, open=1-smooth((age-.15)/.75), seam=smooth((age-.45)/.35)*(1-smooth((age-1)/.7));
    m.pose(c.x,c.y,0,1,[.1,.02,.04],open*.95,0);
    m.grid(r.atlas.get('boss-kun-puff'),0,1,1,(x,y)=>m.point(x,y,(x-.5)*46*size,(y-.5)*44*size*open,v.z+y,.1*open,0,.01));
    if(seam>.02) gleam(m,r,c.x-15*size,c.y,v.z+3,c.x+15*size,c.y,v.z+3,8*size,1,1.5,1.2,seam);
  }
}
/** 眼睛。疼的时候烧得发红，钉子越少越清亮。 */
function eyes(m:Relief,r:Renderer,b:KunFight) {
  const done=b.nails.filter(n=>n.out).length/6, hurt=clamp01(b.pain);
  if(b.morph>.14) return;
  for(const q of [-.66,.66]) {
    const v=b.rig.skin(.232,q,7*b.pose.size), c=project(v), f=(1-sunk(v.z))*b.show*(v.nz>-.2?1:0);
    if(f<=.02) continue;
    const s=b.pose.size*c.k*24*(1+.4*hurt);
    gleam(m,r,c.x,c.y,v.z,c.x,c.y,v.z,s,mix(1.2,.3,done)+hurt*.8,mix(.5,1.05,done)*(1-hurt*.5),mix(.1,1.05,done)*(1-hurt*.6),f*(.45+.4*hurt));
  }
}

/** 落在背上的软影子。 */
const shade=(m:Relief,r:Renderer,x:number,y:number,w:number,h:number,a:number)=>quad(m,r,'boss-kun-puff',x,y,w*2.6,h*2.6,0,[.02,.03,.06],a);

export function drawKun(r:Renderer,b:KunFight) {
  const m=r.relief, {w,pose:p}=b, t=w.t, flash=0;
  b0=t*22;
  const lamps:ArenaLamp[]=[];
  if(b.throat>.03) lamps.push({x:b.mouth.x,y:b.mouth.y,radius:1150,color:b.suck<0?[2.2*b.throat,2*b.throat,1.5*b.throat]:[.25*b.throat,1.5*b.throat,1.75*b.throat]});
  for(const s of b.shells) { const c=shellAt(s,t); lamps.push({x:c.x,y:c.y,radius:190,color:[1.6,.75,.2]}); }
  if(b.morph>0) { const k=Math.sin(clamp01(b.morph)*PI); lamps.push({x:450,y:300,radius:1000,color:[1.3*k,1*k,.45*k]}); }
  // 鹏一开场太阳就在这个位置。鳞褪完时让它从云后亮起来，换首领那一帧光才不会跳。
  const sun=smooth((b.morph-.5)/.4);
  if(sun>0) lamps.push({x:706,y:206,radius:760,color:[.71*sun,.43*sun,.14*sun]});
  const d=b.dusk, dawn=smooth(b.morph);
  r.arena={
    image:DIR+'arena.webp', next:b.morph>=0?PENG_ARENA:undefined, mix:smooth((b.morph-.3)/.55),
    t, scroll:b.scroll, opacity:b.show, billow:b.billow, windY:mix(b.flow*.5,120,dawn), windX:mix(9,34,dawn), shiftX:(450-w.player.x)*.03*dawn,
    ambient:[mix(mix(.94,.5,d),.8,dawn),mix(mix(.97,.62,d),.86,dawn),mix(mix(1,.76,d),.95,dawn)], fog:mix(b.fog,.2,sun), fogColor:[mix(.66,.86,dawn),mix(.75,.92,dawn),mix(.8,1,dawn)],
    lamps, rings:b.rings,
    blockers:b.houses.filter(h=>h.goneAt===Infinity).map(h=>({x:h.x,y:h.y,r:46*h.size})),
  };
  if(b.show<=0) return;
  if(!(w.t>0)) return;
  if(sun>0) drawSun(r,706,206,1,0,t,sun);
  puffs(m,r,b,false);
  if(b.tether) {
    const n=b.tether;
    m.pose(0,0,0,1,white,1,0);
    chain(m,r,n.line(path,14,b.hooks.tipOf(n)),2.3,Math.max(0,n.pull)*.6);
  }
  const deep=sunk(p.z);
  if(deep>0) shadow(m,r,b,deep);
  if(deep<1) m.volume(()=>{
    bird(m,r,b);
    hide(m,r,b,flash);
    scales(m,r,b);
    fins(m,r,b,flash);
    if(b.morph<.7) {
      stars(m,r,b);
      eyes(m,r,b);
      wounds(m,r,b);
      maw(m,r,b);
      for(let i=2;i>=0;i--) city(m,r,b,i);
      for(const q of b.guns) gun(m,r,b,q);
      if(b.morph<0) for(const n of b.nails) if(sunk(n.root.z)<.6) {
        const size=p.size*(n.side===0?.9:[1,.86,.7][n.station]);
        if(n.side===0) crownChains(m,r,b,n,size);
        else if(!n.out) chain(m,r,n.line(path,12,b.hooks.tipOf(n)),size,Math.max(0,n.pull)*.55+(b.able(n)?0:.05),1,n.slack);
        else if(b.shed[n.station]<.5 && !b.flails.some(f=>f.nail===n)) stub(m,r,n,size,t);
        nail(m,r,b,n);
      } else nail(m,r,b,n);
    }
  });
  drawnIn(m,r,b);
  for(const f of b.flails) flail(m,r,b,f);
  for(const h of b.houses) house(m,r,b,h);
  // 机体和炮弹的影子落在它背上，看得出飞得多高。
if(b.onBack>0 && w.player.alive) {
    // 贴身一圈浓的把机身从城上托出来，斜下方一片淡的是落在屋顶上的影子。
    shade(m,r,w.player.x,w.player.y+6,62,58,b.onBack*.95);
    shade(m,r,w.player.x+8,w.player.y+18,54,50,b.onBack);
    shade(m,r,w.player.x+30,w.player.y+58,46,34,b.onBack);
  }
  for(const s of b.shells) {
    // 朱红的大火球，白芯，比小炮的弹大出好几圈。
    const c=shellAt(s,t), k=1+.5*c.h;
    for(const [size,red,green,blue] of [[120,1.05,.08,.01],[76,1.9,.2,.04],[44,2.6,2,1.5]] as const) {
      m.pose(c.x,c.y,0,k,[.6,.2,.12],1,0);
      m.grid(r.atlas.get('boss-kun-puff'),0,1,1,(u,v)=>m.point(u,v,(u-.5)*size,(v-.5)*size,440,red,green,blue));
    }
  }
  for(const s of b.shells) { const k=clamp01((t-s.at)/s.sec); shade(m,r,s.x,s.y,mix(34,92,k),mix(24,64,k),.4+.6*k); }
}

const shellAt=(s:{x0:number;y0:number;x:number;y:number;at:number;sec:number},t:number)=>{
  const k=clamp01((t-s.at)/s.sec), h=Math.sin(k*PI);
  return {x:mix(s.x0,s.x,k),y:mix(s.y0,s.y,k)-h*150,h,k};
};

/** 大钉两边各一条链，拴在前面那块城的两根铜桩上。 */
function crownChains(m:Relief,r:Renderer,b:KunFight,n:Nail,size:number) {
  if(n.out) return;
  for(const end of [n.b,n.twin!]) chain(m,r,n.line(path,11,b.hooks.tipOf(n,end),end),size,Math.max(0,n.pull)*.55,1,n.slack);
}
/** 拔掉钉子以后还挂在城角上的半截链子。 */
function stub(m:Relief,r:Renderer,n:Nail,size:number,t:number) {
  const a=PI/2-n.side*.5+n.swing*.7+.18*Math.sin(t*1.9+n.s*9), l=32*size;
  chain(m,r,[0,1,2,3].map(i=>({x:n.b.x+Math.cos(a+i*.12*n.side)*l*i/3,y:n.b.y+Math.sin(a+i*.12*n.side)*l*i/3,z:n.b.z+20})),size,0);
}
function flail(m:Relief,r:Renderer,b:KunFight,f:{nail:Nail;x:number;y:number;angle:number;len:number;was:number;hot:boolean}) {
  const size=b.pose.size*.85, bend=Math.max(-.5,Math.min(.5,(f.angle-f.was)*-6));
  const line=Array.from({length:12},(_,i)=>{ const u=i/11, a=f.angle+bend*u*u; return {x:f.x+Math.cos(a)*f.len*u,y:f.y+Math.sin(a)*f.len*u,z:330}; });
  chain(m,r,line,size,f.hot?.35:0);
  const e=line[11], a=Math.atan2(e.y-line[10].y,e.x-line[10].x);
  m.pose(e.x,e.y,a-PI/2,1,white,1,0);
  m.grid(r.atlas.get('boss-kun-nail'),0,3,6,(u,v)=>m.point(u,v,(u-.5)*36*size*1.1,(v-.12)*75*size*1.1,340+12*Math.sin(u*PI),f.hot?.35:0,f.hot?.12:0,0));
  if(f.hot && Math.abs(f.angle-f.was)>.004) for(let i=0;i<3;i++) {
    const q=f.angle-(f.angle-f.was)*(i+1)*3;
    r.ribbonMid.line(f.x+Math.cos(q)*f.len*.5,f.y+Math.sin(q)*f.len*.5,f.x+Math.cos(q)*f.len,f.y+Math.sin(q)*f.len,16-i*3,RS.Trail,.5,.3,.12,.5-i*.14);
  }
}

/** 玩家和弹之后再画：吸进嘴里的气流、飞在空中的炮弹、近处的云。 */
export function drawKunFront(r:Renderer,b:KunFight) {
  const {w}=b, t=w.t;
  for(const s of b.shells) {
    const c=shellAt(s,t), z=shellAt(s,t-.05), k=1+.5*c.h;
    // 火球拖着的焰尾，球身在 drawKun 里。
    r.ribbonTop.line(z.x,z.y,c.x,c.y,24*k,RS.Trail,2.4,.42,.16,.9);
  }
  const power=Math.abs(b.suck);
  if(power>.04) {
    const m=b.mouth, out=b.suck<0;
    for(let i=0;i<26;i++) {
      // 气流是一条条弯进嘴里的白线，越近越快。
      const seed=(i*.618)%1, phase=(t*(out?1.5:.62)+seed*7.3)%1, k=out?phase:1-phase, a=mix(.12,PI-.12,((i*.3819)%1))+.16*Math.sin(t*.7+i);
      const far=1150*k*k+m.r*.35, bend=.5*(1-k)*(i%2?1:-1), pts:number[]=[];
      for(let j=0;j<7;j++) { const d=far+j*(26+90*k), q=a+bend*(j*.05); pts.push(m.x+Math.cos(q)*d,m.y+Math.sin(q)*d*1.02); }
      const f=power*Math.min(1,phase*5)*Math.min(1,(1-phase)*4)*.36;
      r.ribbonMid.strip(pts,2+5*k,RS.Trail,.75*f,.95*f,1.05*f,1);
    }
  }
}

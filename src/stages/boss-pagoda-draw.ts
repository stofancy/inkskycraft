// 宝塔的画法。塔身不是一张图：墙面卷成八角柱，檐瓦按每一面单独成形，位置全部来自 boss-pagoda-tower.ts 的骨架。
import type { Renderer } from '../gl/renderer';
import type { Relief } from '../gl/relief';
import type { SeaLook } from '../gl/water-sim';
import { RS } from '../gl/ribbons';
import { PAGODA_RIVER } from '../art/bosses/pagoda';
import { PI, clamp01, mix, smooth } from './boss-kit';
import { depth, orient, frame, project, ringPoint, type Frame, type Storey, type V3 } from './boss-pagoda-tower';
import type { Eave, Boat, Chain } from './boss-pagoda-river';
import type { PagodaBattle } from './boss-pagoda';

const SIDE=PI/4;

const put=(m:Relief,u:number,v:number,p:V3,r=0,g=0,b=0,shade=1)=>{
  const k=depth(p.z);
  m.point(u,v,450+(p.x-450)*k,540+(p.y-540)*k,p.z,r,g,b,0,0,shade);
};

// 檐瓦取原图正面那一面：里口、檐口、檐下红梁三道横线，左右两条斜脊。
const TILE={in:[.38,.62],lip:[.3125,.6875],top:.644,edge:.828,foot:.888};
/** 八角檐的一面。a 是这一面的朝向，r 是所在层的塔身半径，h 是檐根高度。 */
function roofSide(r:Renderer,f:Frame,a:number,radius:number,h:number,lift:number,heat:number,ridge=.99) {
  const m=r.relief, inner=radius*ridge, outer=radius*1.53;
  const c0=Math.cos(a-SIDE/2), s0=Math.sin(a-SIDE/2), c1=Math.cos(a+SIDE/2), s1=Math.sin(a+SIDE/2);
  m.grid(r.atlas.get('boss-pagoda-roof'),0,6,6,(u,v)=>{
    const q=Math.min(1,v/.72), under=clamp01((v-.72)/.28), rr=under ? outer*(.995-.05*under) : mix(inner,outer,q);
    // 屋面往下是凹的，两头的檐角翘起来。
    const curl=lift*Math.abs(u*2-1)**3*q, z=h+radius*(1.26-ridge)*(1-q)**1.5+curl-under*15;
    const c=mix(c0,c1,u)*rr, s=mix(s0,s1,u)*rr;
    const l=mix(TILE.in[0],TILE.lip[0],q), e=mix(TILE.in[1],TILE.lip[1],q);
    // 方位角增大时在画面里从右往左走，贴图反着取才不会左右颠倒。
    put(m,mix(e,l,u),under ? mix(TILE.edge,TILE.foot,under) : mix(TILE.top,TILE.edge,q),
      {x:f.o.x+f.e1.x*c+f.e2.x*s+f.u.x*z,y:f.o.y+f.e1.y*c+f.e2.y*s+f.u.y*z,z:f.o.z+f.e1.z*c+f.e2.z*s+f.u.z*z},heat,heat*.4,heat*.08);
  });
}
/** 檐角的金翘。 */
function horn(r:Renderer,f:Frame,a:number,radius:number,h:number,lift:number) {
  const m=r.relief, outer=radius*1.53;
  m.grid(r.atlas.get('boss-pagoda-roof'),0,2,2,(u,v)=>
    put(m,.1+.066*u,.456+.176*v,ringPoint(f,a,outer*(1.15-.24*u),h+lift+radius*.3*(1-v)-8)));
}

/** 一面墙的网格线：窗洞的四边各压一条，提亮时不溢到柱子上。 */
const PANE_U=[0,.2,.27,.73,.8,1], PANE_V=[0,.2,.3,.74,.82,1];
type Tint=[number,number,number];
function storey(r:Renderer,b:PagodaBattle,s:Storey,night:Tint,t:number) {
  const m=r.relief, f=s.frame, wall=r.atlas.get('boss-pagoda-wall'), hurt=s.part.flash*.5, blind=s.blind>0;
  const wr=s.r/Math.cos(SIDE/2)*.94, alpha=1-smooth((t-s.gone)/.8), burst=clamp01((t-s.gone)*4);
  if(alpha<=0) return;
  for(let j=0;j<8;j++) {
    const a=s.yaw+j*SIDE, face=Math.cos(a)*f.e1.z+Math.sin(a)*f.e2.z;
    if(face<-.35) continue;
    // 拉弓的窗先亮，被晃瞎的窗整层灭掉。
    const open=face>.3 ? s.draw : 0, lit=blind ? .04 : s.bright*(.75+.12*Math.sin(t*5+j*2.1+s.r))+open*1.6;
    const dim=blind ? .42 : .62+.4*Math.min(1,lit);
    m.pose(0,0,0,1,[night[0]*dim*1.5,night[1]*dim*1.42,night[2]*dim*1.35],alpha,hurt);
    const pane=lit*1.5+burst*2.5;
    const c0=Math.cos(a-SIDE/2)*wr, s0=Math.sin(a-SIDE/2)*wr, c1=Math.cos(a+SIDE/2)*wr, s1=Math.sin(a+SIDE/2)*wr;
    // 墙面和窗洞是同一张网。窗洞里的顶点提亮，纸窗本身的颜色就烧起来，柱子和额枋不动。
    m.grid(wall,0,5,5,(i,k)=>{
      const u=PANE_U[Math.round(i*5)], v=PANE_V[Math.round(k*5)], on=i>.1 && i<.9 && k>.1 && k<.9 ? 1 : 0, hot=on*pane;
      const c=mix(c0,c1,u), q=mix(s0,s1,u), h=s.h*(1-v);
      put(m,(j+1-u)/8,v,{x:f.o.x+f.e1.x*c+f.e2.x*q+f.u.x*h,y:f.o.y+f.e1.y*c+f.e2.y*q+f.u.y*h,z:f.o.z+f.e1.z*c+f.e2.z*q+f.u.z*h},hot*.17,hot*.065,hot*.008,1+hot*1.15);
    });
  }
  // 楼板。层与层拉开时露出里面烧着的灯火。
  const gap=clamp01(b.tower.stretch*1.4+s.out), core=.05+gap*(1.1+.3*Math.sin(t*17+s.r));
  for(const h of [2,s.h-1]) {
    m.pose(0,0,0,1,[night[0]*1.05,night[1]*.98,night[2]*.92],alpha,0);
    const ember=(blind?.05:.3)+core*.9;
    m.grid(r.atlas.get('boss-pagoda-floor'),0,8,3,(u,v)=>{
      const a=u*PI*2, heat=(1-v)**2*gap+(v<.5?ember:0);
      put(m,.5+.49*v*Math.cos(a),.5+.49*v*Math.sin(a),ringPoint(f,s.yaw+SIDE/2+a,wr*v,h),heat*.9,heat*.4,heat*.1);
    });
  }
  const lift=s.r*.13, heat=b.scorch*(.07+.05*Math.sin(t*8+s.r));
  m.pose(0,0,0,1,[night[0]*1.3,night[1]*1.3,night[2]*1.26],alpha,hurt);
  for(let j=0;j<8;j++) if(s.tiles[j]) roofSide(r,f,s.yaw+j*SIDE,s.r,s.h-4,lift,heat);
  for(let j=0;j<8;j++) if(s.tiles[j]||s.tiles[(j+1)%8]) horn(r,f,s.yaw+(j+.5)*SIDE,s.r,s.h-4,lift);
}

/** 塔底的石座，沾着水。 */
function plinth(r:Renderer,b:PagodaBattle,night:Tint) {
  const m=r.relief, f=b.tower.base, wall=r.atlas.get('boss-pagoda-wall'), wr=128, alpha=1-smooth((b.w.t-b.baseGone)/1.2);
  if(alpha<=0) return;
  m.pose(0,0,0,1,[night[0]*1.3,night[1]*1.3,night[2]*1.35],alpha,0);
  for(let j=0;j<8;j++) {
    const a=f.yaw+j*SIDE;
    const c0=Math.cos(a-SIDE/2), s0=Math.sin(a-SIDE/2), c1=Math.cos(a+SIDE/2), s1=Math.sin(a+SIDE/2);
    m.grid(wall,0,2,2,(u,v)=>{
      const rr=wr*(1+.06*v), c=mix(c0,c1,u)*rr, s=mix(s0,s1,u)*rr, h=30*(1-v)-6;
      put(m,(j+1-u)/8,.82+.17*v,{x:f.o.x+f.e1.x*c+f.e2.x*s+f.u.x*h,y:f.o.y+f.e1.y*c+f.e2.y*s+f.u.y*h,z:f.o.z+f.e1.z*c+f.e2.z*s+f.u.z*h});
    });
    m.grid(wall,0,1,1,(u,v)=>{
      const rr=wr*v, c=mix(c0,c1,u)*rr, s=mix(s0,s1,u)*rr;
      put(m,(j+1-u)/8,.02+.1*v,{x:f.o.x+f.e1.x*c+f.e2.x*s+f.u.x*24,y:f.o.y+f.e1.y*c+f.e2.y*s+f.u.y*24,z:f.o.z+f.e1.z*c+f.e2.z*s+f.u.z*24});
    });
  }
}

/** 塔顶探灯。灯面跟着光转，侧过去时玻璃是鼓的。 */
function lampHead(r:Renderer,b:PagodaBattle,night:Tint) {
  const {tower}=b, m=r.relief, up=tower.headUp, h=tower.head.o, size=1.02, q=tower.turnLook*.62, cq=Math.cos(q), sq=Math.sin(q);
  const p=b.beam*(1-.5*b.scorch*Math.abs(Math.sin(b.w.t*21)));
  const alpha=1-smooth((b.w.t-b.lampGone)/.7);
  if(alpha<=0) return;
  m.pose(0,0,0,1,[night[0]*1.7+b.scorch*.3,night[1]*1.65,night[2]*1.5],alpha,b.lampPart.flash*.5);
  const core=.12+p*1.5;
  m.grid(r.atlas.get('boss-pagoda-lamp'),0,14,14,(u,v)=>{
    // 底座落在塔尖上，灯心在图的 53% 高处。
    const x=(u-.5)*156*size, y=(.9-v)*149*size, rr=((u-.5)/.205)**2+((v-.532)/.215)**2;
    const z=rr<1 ? 22*Math.sqrt(1-rr) : v>.7 ? 26*Math.max(0,1-((u-.5)/.24)**2) : 0;
    const sx=x*cq+z*sq*1.5, sz=z*cq-x*sq*.7;
    const hot=core*Math.max(0,1-rr)**.7;
    put(m,u,v,{x:h.x-up.y*sx+up.x*y,y:h.y+up.x*sx+up.y*y,z:h.z+34+sz},hot*1.7,hot*1.02,hot*.38);
  });
}

/** 檐角挂的铜铃，塔一晃就跟着荡。 */
function bells(r:Renderer,b:PagodaBattle,night:Tint,t:number) {
  const s=b.tower.storeys[0], m=r.relief, f=s.frame, swing=b.toll*Math.sin(t*9)*.9+s.vr*.35;
  if(s.out>0 || s.gone<Infinity) return;
  m.pose(0,0,0,1,[night[0]*1.5,night[1]*1.4,night[2]*1.1],1,0);
  for(let j=0;j<8;j++) {
    if(!s.tiles[j] && !s.tiles[(j+1)%8]) continue;
    const a=s.yaw+(j+.5)*SIDE, face=Math.sin(a);
    if(face<-.2) continue;
    const o=ringPoint(f,a,s.r*1.5,s.h-6), glow=b.toll*.5;
    m.grid(r.atlas.get('boss-pagoda-gold'),0,6,4,(u,v)=>{
      const w=(4+9*v**1.6+(v>.9?2:0)), d=8+v*24, sn=Math.sin(swing), cs=Math.cos(swing), x=Math.cos(u*PI)*w, z=Math.sin(u*PI)*w;
      put(m,.1+u*.8,.15+.6*u,{x:o.x+x*cs-d*sn,y:o.y+x*sn+d*cs,z:o.z+z+6},glow,glow*.6,glow*.15);
    });
  }
}

/** 窗口的弓。照到人才拉开，箭头亮起来就是要放了。 */
function bows(r:Renderer,b:PagodaBattle) {
  const m=r.relief, gold=r.atlas.get('boss-pagoda-gold');
  for(let i=0;i<4;i++) {
    const s=b.tower.storeys[i];
    if(s.draw<.03 || s.blind>0 || s.out>.2) continue;
    for(const w of b.tower.windows(i)) {
      const a=Math.atan2(b.aimY-w.y,b.aimX-w.x), c=Math.cos(a), n=Math.sin(a), d=s.draw, show=smooth(d*5), len=30*w.k*show, z=w.z+26;
      const at=(along:number,side:number)=>({x:w.x+c*along-n*side,y:w.y+n*along+c*side});
      const nock=-6-20*d, tip=30-8*d;
      m.pose(0,0,0,1,[1.5,1.4,1.2],1,0);
      m.grid(gold,0,1,10,(u,v)=>{
        const q=v*2-1, p=at(9-(5+13*d)*q*q+(u-.5)*(5.5-2.6*q*q),q*len*(1-.12*d));
        m.point(v,u,p.x,p.y,z,.25*d,.14*d,0);
      });
      for(const e of [-1,1]) m.grid(gold,0,1,1,(u,v)=>{
        const p=at(mix(4-(5+13*d)+9-4,nock,v)+(u-.5)*1.7,mix(e*len*(1-.12*d),0,v));
        m.point(.5,.1,p.x,p.y,z+1,.7,.55,.3);
      });
      m.grid(gold,0,3,1,(u,v)=>{
        const head=u>.7, p=at(mix(nock,tip,u),(v-.5)*(u===1?0:head?9:2.6)), hot=d*d*(head?2.4:.5);
        m.point(u,v,p.x,p.y,z+2,hot,hot*.62,hot*.18);
      });
    }
  }
}

/** 挨过箭以后还剩哪一截：左右边界取自整张图。断口歪歪扭扭，不是一刀切齐。 */
const LEFT=[0,.23,0,0], RIGHT=[1,.77,.76,1];
/** 漂在水上的整截塔檐：正脊朝上，檐口朝着玩家，下沿泡在水里。 */
function eave(r:Renderer,b:PagodaBattle,e:Eave,night:Tint) {
  const m=r.relief, t=b.w.t, bob=e.state==='float' ? 1 : .3, dip=smooth(e.sunk), c=Math.cos(e.angle), n=Math.sin(e.angle);
  const hp=Math.max(1,e.hp), w=e.size*3.35, h=e.size*1.56, a=LEFT[hp], z=RIGHT[hp], mid=(a+z)/2, lit=1+.5*e.lit;
  // 飞在半空时翻着个儿，落水后只剩轻轻的俯仰。
  const nod=Math.cos(e.tilt*1.3)*(1+.035*bob*Math.sin(t*1.7+e.seed)), heel=e.roll*.5+.035*bob*Math.sin(t*1.3+e.seed*2);
  m.pose(0,0,0,1,[night[0]*1.6*lit+.14*e.lit,night[1]*1.5*lit+.07*e.lit,night[2]*1.42],(1-dip)*b.curtain,e.flash*.2);
  m.grid(r.atlas.get('boss-pagoda-eave'),0,12,6,(u,v)=>{
    const jag=.022*Math.sin(v*23+e.seed)+.012*Math.sin(v*51);
    const p=mix(a+(a?jag:0),z+(z<1?jag:0),u), swell=bob*(2.6*Math.sin(t*2+p*6+e.seed)+1.4*Math.sin(t*3.1-p*9));
    const x=(p-mid)*w, y=(v-.52)*h*nod+swell+x*heel, high=16+22*Math.sin(Math.min(1,v*1.25)*PI);
    // 泡在水里的那一道发暗，沉下去时水线往上漫。
    const wet=e.state==='float'||e.state==='sink' ? smooth((v-(.86-.9*dip))/.12) : 0;
    put(m,p,v,{x:e.x+x*c-y*n,y:e.y+x*n+y*c,z:e.z+high-30*dip},0,0,0,1-.62*wet);
  });
}
/** 檐口的浪花，跟着檐一起晃。推出去时尾巴上也拖着水。 */
function foam(r:Renderer,b:PagodaBattle,e:Eave) {
  if(e.state==='fly' || e.sunk>.9) return;
  const t=b.w.t, c=Math.cos(e.angle), n=Math.sin(e.angle), half=e.size*(e.hp>=3?1.52:e.hp===2?1.16:.84), N=41, a=(1-e.sunk)*b.curtain, stir=Math.min(1,Math.hypot(e.vx,e.vy)/260);
  for(const k of [0,1]) {
    const pts=new Float32Array(N*2), w=new Float32Array(N);
    for(let i=0;i<N;i++) {
      const u=i/(N-1)*2-1, x=u*(half+4+k*9), lap=2.6*Math.sin(t*2.6+u*7+e.seed)+1.3*Math.sin(t*4.3-u*13+k*2);
      // 浪沿着檐口走，到两头往上包住翘角。
      const y=e.size*(.68-.4*Math.abs(u)**3.4)+k*(8+3*Math.sin(t*1.9+e.seed))+lap;
      pts[i*2]=e.x+x*c-y*n; pts[i*2+1]=e.y+x*n+y*c;
      w[i]=(k?5:11)*(.62+.38*Math.sin(u*17+t*1.8+k*3))*(1-.5*Math.abs(u)**3)*(1+stir);
    }
    r.ribbonMid.strip(pts,w,RS.Surf,.4,.6,.66,(k?.35:.7)*a,N);
  }
}

function boat(r:Renderer,b:PagodaBattle,o:Boat,night:Tint) {
  const m=r.relief, t=b.w.t, h=172*o.scale, w=44*o.scale, c=Math.cos(o.angle), n=Math.sin(o.angle), sway=.12*Math.sin(t*2.1+o.seed)+o.jolt*.4*Math.sin(t*23);
  const warm=o.lamp;
  m.pose(0,0,0,1,[night[0]*1.6+warm*.25,night[1]*1.6+warm*.14,night[2]*1.6],o.alpha*b.curtain,0);
  m.grid(r.atlas.get('boss-pagoda-boat'),0,4,8,(u,v)=>{
    const x=(u-.5)*w, y=(v-.5)*h, z=10+7*Math.sin(u*PI)+x*sway+6*Math.sin(t*1.9+v*3+o.seed);
    const hot=v>.8 && v<.95 && Math.abs(u-.5)<.3 ? (.2+warm)*1.3 : 0;
    put(m,u,v,{x:o.x+x*c-y*n,y:o.y+x*n+y*c,z},hot*1.4,hot*.75,hot*.22);
  });
}

/** 铁链一环平一环立，松的时候往下坠，绷直了发抖。 */
function chain(r:Renderer,b:PagodaBattle,k:Chain,night:Tint,alpha:number) {
  const m=r.relief, art=r.atlas.get('boss-pagoda-hook'), pts=k.line, n=pts.length;
  if(n<2 || alpha<=0) return;
  const hot=k.strain*.5;
  let carry=0, flip=0;
  const step=19;
  for(let i=1;i<n;i++) {
    const a=pts[i-1], c=pts[i], dx=c.x-a.x, dy=c.y-a.y, l=Math.hypot(dx,dy);
    if(l<.01) continue;
    const ex=dx/l, ey=dy/l;
    for(;carry<l;carry+=step) {
      const q=carry/l, x=a.x+dx*q, y=a.y+dy*q, z=mix(a.z,c.z,q), wide=flip++%2 ? 3.4 : 9;
      m.pose(0,0,0,1,[night[0]*2.3+hot,night[1]*2.2+hot*.4,night[2]*2.2],alpha,0);
      m.grid(art,0,1,2,(u,v)=>{
        const w=(u-.5)*wide*2, d=(v-.5)*29;
        put(m,.358+.281*u,.015+.285*v,{x:x+ex*d-ey*w,y:y+ey*d+ex*w,z:z+(wide<5?5:2)},hot*.5,hot*.16,0);
      });
    }
    carry-=l;
  }
  const e=pts[n-1], p=pts[n-2], a=k.grip!==undefined ? k.grip : Math.atan2(e.y-p.y,e.x-p.x)-PI/2, c=Math.cos(a), s=Math.sin(a), size=k.size;
  m.pose(0,0,0,1,[night[0]*2.2+hot,night[1]*2.1+hot*.4,night[2]*2.1],alpha,0);
  m.grid(art,0,6,6,(u,v)=>{
    const x=(u-.5)*68*size*(1+.25*k.open*(v-.3)), y=(v-.06)*100*size;
    put(m,u,v,{x:e.x+x*c-y*s,y:e.y+x*s+y*c,z:e.z+12+14*Math.sin(v*PI)-26*(u-.5)**2});
  });
}

/** 绕着灯转的名签，都是被扣下的人名。 */
function slips(r:Renderer,b:PagodaBattle,night:Tint,t:number) {
  const m=r.relief, {lens,storeys}=b.tower, art=r.atlas.get('boss-pagoda-slip');
  if(b.slips<=0) return;
  for(let i=0;i<6;i++) {
    const a=t*(.5+b.scorch*.9)+i*PI/3, z=Math.sin(a)*120, x=lens.x+Math.cos(a)*146+storeys[3].vr*20, y=lens.y+26+z*.3+8*Math.sin(t*1.7+i), turnY=Math.cos(a+PI/2+.3), wave=Math.sin(t*3+i)*.2;
    m.pose(0,0,0,1,[night[0]*2.1,night[1]*2,night[2]*1.5],b.slips,0);
    m.grid(art,i%4,2,4,(u,v)=>m.point(u,v,x+(u-.5)*21*turnY+wave*v*14,y+(v-.5)*52,z+40+(u-.5)*20,.16*b.beam,.09*b.beam,.02));
  }
}

/** 雨夜的河：水急、浪碎，灯柱照得进去。 */
const WATER:SeaLook={speed:78,swell:.31,dense:1.45,spread:.7,pace:1.1,quiet:.3,flow:0,depth:22,caustic:.14,clear:.9,sky:[.30,.36,.46],banks:[56,846]};

export function drawPagoda(r:Renderer,b:PagodaBattle) {
  const {tower,river}=b, t=b.w.t, m=r.relief;
  const sky=.62+.9*b.flash, night:Tint=[.64*sky,.68*sky,.76*sky];
  r.arena={image:PAGODA_RIVER,t,scroll:river.travelled,opacity:b.curtain,ambient:[.42+.5*b.flash,.34+.5*b.flash,.45+.55*b.flash],
    water:1,sea:WATER,fog:.46,fogColor:[.46,.52,.62],windX:-26,windY:16,lamps:river.lamps,blockers:river.blockers,rings:river.rings};
  if(b.curtain<.05) return;
  const stay=1-smooth((t-b.baseGone)/1.2);
  river.stir({x:tower.bx,y:tower.by},b.shown*stay*(tower.lift>30?0:1));
  if(r.water.enabled) m.mirror(()=>reflections(r,b,night));
  const shade=r.atlas.get('boss-pagoda-shade');
  // 塔压在水面上的影子：跳起来时脱开，倒下来前先铺到玩家头上。
  const air=clamp01(tower.lift/300), sx=tower.bx+tower.lift*.12, sy=tower.by+10+tower.lift*.1;
  if(b.shown*stay>.02) r.ground.push(shade,sx,sy,0,2.9-.7*air,1.72-.4*air,0,0,0,1,1,1,b.shown*stay*(.75-.2*air));
  if(b.fall>0) {
    // 整座塔的影子从塔脚往前铺，越压越长、越压越实。塔真倒下以后就散掉。
    const k=smooth(b.fall*1.9)*(b.fall>=1 || t-b.crash<5 ? 1-smooth((t-b.crash)/.5) : 1), grow=mix(.3,1,smooth(b.fall*1.2)), dx=(b.fallX-tower.bx)*grow, dy=(b.fallY+60-tower.by)*grow, len=Math.hypot(dx,dy);
    r.ground.push(r.atlas.get('boss-pagoda-shadow'),tower.bx+dx*.5,tower.by+dy*.5,Math.atan2(dy,dx)+PI/2,3.3*(1.15-.15*b.fall),len/186,0,0,0,1,1,1,k*(.74+.24*b.fall));
  }
  for(const e of river.eaves) if(e.z<200) r.ground.push(shade,e.x+8,e.y+20+e.z*.3,e.angle,1.95*e.size/70*(e.hp>=3?1:.72),.95*e.size/70,0,0,0,1,1,1,.7*(1-e.sunk));
  for(const s of tower.storeys) if(s.out>.3) r.ground.push(shade,s.at.x+20,s.at.y+70,0,2.5,1.8,0,0,0,1,1,1,.6*s.out);
  if(b.beam>.1) m.illuminate(tower.lens.x,tower.lens.y+150,420,.5*b.beam,1.2,.74,.3);
  m.volume(()=>{
    for(const o of river.boats) boat(r,b,o,night);
    for(const e of river.eaves) eave(r,b,e,night);
    if(b.shown>.02) {
      const veil:Tint=[night[0]*b.shown,night[1]*b.shown,night[2]*b.shown];
      plinth(r,b,veil);
      for(const s of tower.storeys) storey(r,b,s,veil,t);
      bells(r,b,veil,t);
      lampHead(r,b,veil);
      bows(r,b);
      slips(r,b,veil,t);
    }
    for(const k of river.chains) chain(r,b,k,night,k.alpha*stay*smooth(b.shown/.09));
  });
  if(!r.water.enabled) for(const e of river.eaves) foam(r,b,e);
  if(t-b.crash<1.1) curtainOfWater(r,b,t-b.crash);
  const lantern=r.atlas.get('boss-pagoda-lantern');
  for(const l of b.lanterns) {
    const show=smooth((t-l.at)*2.5)*b.curtain;
    r.air.push(lantern,l.x,l.y+3*Math.sin(t*2+l.seed),.14*Math.sin(t*1.6+l.seed*2),.62*show,.62*show,0,0,0,1.5+.3*Math.sin(t*3+l.seed),1.35,1.1,show);
  }
  beams(r,b);
  // 箭拖着一道光，细长的一根，和雨里别的弹分得开。
  for(const q of b.w.bullets.list) if(!q.dead && q.data.volley!==undefined)
    r.ribbonTop.line(q.x-q.dx*66,q.y-q.dy*66,q.x,q.y,5,RS.Trail,1.7,.95,.3,.8);
}

/** 塔、漂檐和船在水里的倒影，从水线往下翻，由水波打碎。 */
function reflections(r:Renderer,b:PagodaBattle,night:Tint) {
  const m=r.relief, {tower,river}=b, t=b.w.t;
  const stay=(1-smooth((t-b.baseGone)/1.2))*b.shown;
  if(stay>.02 && b.fall<=0 && tower.lift<200) {
    const wall=r.atlas.get('boss-pagoda-wall');
    // 一层层墙往下排，窗里的灯在水里是一格格碎金。
    let y=tower.by+76+tower.lift*.6;
    for(const s of tower.storeys) {
      if(s.gone<t || s.out>.3) continue;
      const w=s.r*2.1, h=s.h*.7, lit=s.blind>0 ? .03 : s.bright*.16+s.draw*.3;
      m.pose(tower.bx,y,0,1,[night[0]*.55,night[1]*.6,night[2]*.66],.62*stay,0);
      m.grid(wall,0,6,3,(u,v)=>{ const pane=Math.sin(u*PI*4)**2*Math.sin(v*PI); m.point(u*.5+.06,1-v,(u-.5)*w,v*h,0,lit*pane,lit*.42*pane,lit*.08*pane); });
      y+=h;
    }
    m.pose(tower.bx,y-14,0,1,[night[0]*.8,night[1]*.72,night[2]*.56],.36*stay,0);
    m.grid(r.atlas.get('boss-pagoda-lamp'),0,1,1,(u,v)=>m.point(u,1-v,(u-.5)*130,v*110,0,.7*b.beam,.42*b.beam,.14*b.beam));
  }
  for(const e of river.eaves) if(e.state!=='fly') {
    const hp=Math.max(1,e.hp), a=LEFT[hp], z=RIGHT[hp], w=e.size*3.35, h=e.size*1.1;
    m.pose(e.x,e.y+e.size*.62,e.angle,1,[night[0]*.8,night[1]*.85,night[2]*.9],.6*(1-e.sunk)*b.curtain,0);
    m.grid(r.atlas.get('boss-pagoda-eave'),0,1,1,(u,v)=>{ const p=mix(a,z,u); m.point(p,1-v,(p-(a+z)/2)*w,v*h,0); });
  }
}

/** 塔砸下来掀起的两道水墙，从塔身往外推，边推边碎。 */
function curtainOfWater(r:Renderer,b:PagodaBattle,age:number) {
  const line=b.crashLine, N=line.length, q=age/1.1, out=62+300*(1-(1-q)**2.4), a=(1-q)**1.3;
  if(N<2) return;
  const A=line[0], Z=line[N-1], l=Math.hypot(Z.x-A.x,Z.y-A.y)||1, nx=-(Z.y-A.y)/l, ny=(Z.x-A.x)/l, M=48;
  for(const d of [-1,1]) for(const k of [0,1]) {
    const pts=new Float32Array(M*2), w=new Float32Array(M);
    for(let i=0;i<M;i++) {
      const u=i/(M-1), s=mix(-.04,1.06,u), o=(out*(k?.66:1)+9*Math.sin(u*11+k*2+d)+4*Math.sin(u*27+age*5))*(.72+.28*Math.sin(u*PI));
      pts[i*2]=A.x+(Z.x-A.x)*s+nx*d*o; pts[i*2+1]=A.y+(Z.y-A.y)*s+ny*d*o;
      w[i]=(k?44:92)*(1-.55*q)*(.75+.25*Math.sin(u*14+age*6+k*2))*Math.sin(mix(.12,.88,u)*PI);
    }
    r.ribbonMid.strip(pts,w,RS.Surf,.36,.56,.62,a*(k?.45:.8),M);
  }
}

/** 灯口到水面这一段，光从雨里穿过去。落到水上以后由战场渲染接着画。 */
function beams(r:Renderer,b:PagodaBattle) {
  if(b.beam<.05) return;
  const {lens}=b.tower, pts=new Float32Array(16), w=new Float32Array(8);
  for(const l of b.river.cones) {
    const len=470;
    for(let i=0;i<8;i++) {
      const d=len*(1-i/7);
      pts[i*2]=lens.x+Math.cos(l.angle!)*d; pts[i*2+1]=lens.y+Math.sin(l.angle!)*d;
      w[i]=16+d*l.spread!*.95;
    }
    r.ribbonMid.strip(pts,w,RS.Trail,1.5+1.1*b.alarm,.95-.6*b.alarm,.4-.3*b.alarm,(.34+.3*b.alarm)*b.beam);
  }
  r.ribbonMid.line(lens.x-78,lens.y,lens.x+78,lens.y,7+6*b.alarm,RS.Glow,2+1.6*b.alarm,1.25-.6*b.alarm,.5-.3*b.alarm,(.4+.5*b.alarm)*b.beam);
}

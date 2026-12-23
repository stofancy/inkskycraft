// 鲲的分件贴图与绘制。图在 public/art/bosses/ch3/kun/，战场底图由 r.pictures 按需加载，不登记在这里。
// 身体是一张蒙在扁圆截面上的网格，城楼按屋顶高低起伏，钉子和链子立在皮肤上。位置都来自 boss-kun-rig。
import type { SpriteDef } from '../types';
import type { Renderer } from '../../gl/renderer';
import type { Relief } from '../../gl/relief';
import type { ArenaLamp } from '../../gl/arena';
import { RS } from '../../gl/ribbons';
import type { KunFight, Gun, House } from '../../stages/boss-kun-fight';
import type { Nail, Point } from '../../stages/boss-kun-chain';
import { BODY_W, SEA, halfAt, project, sunk } from '../../stages/boss-kun-rig';
import { PI, clamp01, mix, smooth } from '../../stages/boss-kit';

const DIR='art/bosses/ch3/kun/';
const pic=(id:string,w:number,h:number,albedoScale=2):SpriteDef=>({id:'boss-kun-'+id,w,h,image:DIR+id+'.webp',albedoScale});
export const KUN_PARTS: SpriteDef[] = [
  pic('whole',435,753),
  pic('fin',330,219,3),
  pic('maw',350,202,3),
  pic('city',170,200,5),
  pic('nail',36,75,8),
  pic('house',118,150,4),
  pic('link',17,30,8),
  pic('gun',40,59,8),
  pic('cloud',300,82,3),
  {id:'boss-kun-puff',w:128,h:128,softGlow:true,draw(c){
    // 几团叠在一起的软云，边上带一点青。
    for(const [x,y,r,a] of [[0,4,60,.5],[-20,8,38,.4],[22,2,36,.42],[2,-14,34,.5]] as const) {
      const g=c.createRadialGradient(x,y,2,x,y,r);
      g.addColorStop(0,`rgba(250,248,242,${a})`); g.addColorStop(.5,`rgba(214,228,236,${a*.62})`); g.addColorStop(1,'rgba(150,184,204,0)');
      c.fillStyle=g; c.fillRect(-64,-64,128,128);
    }
  }},
];
const PLATE:Record<string,[number,number]>={city:[170,200]};
const white=[1,1,1] as const;

/** 城楼的高低：正殿三重檐，两边配殿，前面门楼。a、b 是贴图坐标。 */
function roofs(u:number,v:number) {
  const block=(x0:number,x1:number,back:number,eave:number,base:number,h:number)=>{
    const side=smooth((u-x0)*22)*smooth((x1-u)*22);
    if(side<=0) return 0;
    const rise=v>eave?smooth((base-v)/(base-eave))*.72:mix(1,.72,clamp01((v-back)/(eave-back)));
    return h*side*rise*smooth((v-back+.05)*20);
  };
  return Math.max(4,block(.24,.76,.05,.22,.41,58),block(.09,.91,.15,.3,.42,27),block(.07,.4,.48,.6,.69,34),block(.6,.93,.48,.6,.69,34),block(.23,.77,.72,.83,.95,32));
}

/** 云里的部分往云色里化，只剩一道暗影。 */
const DEEP=[.2,.28,.36] as const;

function hide(m:Relief,r:Renderer,b:KunFight,flash:number) {
  const {rig,pose:p,nails,w}=b, t=w.t, deep=sunk(p.z);
  const live=nails.filter(n=>Math.abs(n.pull)>.02||n.outAt<Infinity);
  const plates=[0,1,2].map(i=>({s:[.445,.615,.755][i],k:[1,.72,.46][i]}));
  const thin=1-smooth(b.morph*1.15);
  m.pose(0,0,0,1,white,b.show*(1-deep)*(b.morph<0?1:smooth(thin*3)),flash,b.morph>0?smooth(b.morph*1.1)*.9:0);
  const sheet=r.atlas.get('boss-kun-whole'), wide=Math.PI*(Math.abs(p.roll)>.05?.72:.56);
  const jaw=smooth(p.jaw*1.6), ember=b.relief, dawn=Math.max(0,b.morph)*1.4;
  m.grid(sheet,0,28,50,(u,v)=>{
    const s=1-v, j=rig.at(s), a=(u-.5)*2*wide, sn=Math.sin(a), cs=Math.cos(a), under=smooth((Math.abs(a)-1.5)*2.2);
    let x=j.x+j.nx*j.rx*sn+j.ux*j.rz*cs, y=j.y+j.ny*j.rx*sn+j.uy*j.rz*cs, z=j.z+j.nz*j.rx*sn+j.uz*j.rz*cs;
    // 嘴张开时下巴让到后面去，前面由张开的大口接上。
    if(s<.26) z-=jaw*smooth((.26-s)*9)*170*p.size;
    let shade=1-.34*under;
    // 城压着的地方照不到光。
    for(const c of plates) {
      const du=Math.abs(sn*j.rx)/(p.size*c.k*92), dv=Math.abs(s-c.s)*753/(c.k*106);
      shade*=1-.52*smooth((1.16-Math.max(du,dv))*3.4);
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
    const fade=1-low, back=under*.1*fade;
    const g1=(glow+ember*.03)*fade, h=dawn*(.18+.16*Math.sin(s*9-t*4));
    m.point(clamp01(.5+halfAt(s)*.992*sn),v,q.x,q.y,z,
      DEEP[0]*low+back+g1*.55+h*1.4,DEEP[1]*low+back*1.3+g1*1.05+h,DEEP[2]*low+back*1.6+g1*1.15+h*.4,0,0,shade*mix(1,.1,low));
  });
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

function fins(m:Relief,r:Renderer,b:KunFight,flash:number) {
  const {rig,pose:p,w}=b, t=w.t, j=rig.at(.37), size=p.size, k=clamp01(b.morph*1.25-.1), to=smooth(k);
  const fin=r.atlas.get('boss-kun-fin'), wing=r.atlas.map.get('boss-kun-wing');
  const deep=sunk(p.z);
  m.pose(0,0,0,1,white,b.show*(1-deep),flash);
  if(to>0 && wing) m.project(wing,0,to);
  const W=mix(330,520,to), H=mix(219,253,to), rootX=mix(.05,.06,to), rootY=mix(.86,.62,to);
  for(const side of [-1,1]) m.grid(fin,0,16,8,(u,v)=>{
    const a=Math.max(-.06,u-rootX), beat=rig.beat*(1+.6*to)-a*1.7;
    const sweep=(b.finLift+(.2+.34*p.flap*3)*Math.sin(beat)*a+.12)*(1-.35*to), along=a*W*size, up=(rootY-v)*H*size;
    const c=Math.cos(sweep), d=Math.sin(sweep), edge=j.rx*(.86-.5*to);
    // 前缘厚、后缘薄，挥起来后缘慢半拍。
    const lag=(v-rootY)*Math.sin(beat-.8)*42*size*a, ridge=Math.sin(clamp01(v)*PI)*13*size;
    const hx=side*(edge+along*c), hz=along*d+lag+ridge-j.rz*.12;
    const q={x:j.x+j.nx*hx+j.ux*hz-j.fx*up,y:j.y+j.ny*hx+j.uy*hz-j.fy*up,z:j.z+j.nz*hx+j.uz*hz-j.fz*up};
    const s=project(q), low=sunk(q.z), h=(1-Math.abs(to*2-1))*.5;
    m.point(u,v,s.x,s.y,q.z,DEEP[0]*low+h*1.5,DEEP[1]*low+h*.95,DEEP[2]*low+h*.3,u,v,mix(1,.12,low));
  });
  void t;
}

/** 正对镜头张开的大口。上唇顶着脸，下颌一路掉下来。 */
function maw(m:Relief,r:Renderer,b:KunFight) {
  const p=b.pose, jaw=p.jaw;
  if(jaw<.02) return;
  const j=b.rig.at(.215), size=p.size, ca=Math.cos(p.yaw), sa=Math.sin(p.yaw);
  const c={x:j.x+j.ux*j.rz*.72+j.fx*20*size,y:j.y+j.uy*j.rz*.72+j.fy*20*size,z:j.z+j.uz*j.rz*.72+j.fz*20*size};
  const open=smooth(jaw*1.15), W=350*size*(1+.05*Math.sin(b.w.t*7)*Math.abs(b.suck)*open), H=202*size;
  m.pose(0,0,0,1,white,b.show*smooth(jaw*5),0);
  m.grid(r.atlas.get('boss-kun-maw'),0,20,16,(u,v)=>{
    const a=(u-.5)*W, k=(u-.5)*2;
    const y=v<.34?(v-.34)*H*mix(.55,1.05,open):(v-.34)*H*mix(.16,1.18,open);
    // 唇往前探，喉咙往里陷。
    const inner=Math.exp(-(((v-.45)/.2)**2))*Math.exp(-((k/.62)**2));
    const z=c.z+34*size*(1-k*k)-inner*150*size*open+(v>.7?40*size*open:0);
    const q=project({x:c.x+a*ca-y*sa,y:c.y+a*sa+y*ca,z});
    const hot=inner*b.throat;
    m.point(u,v,q.x,q.y,z,hot*(b.suck<0?1.5:.12),hot*1.1,hot*1.25,0,0,mix(1,.82,inner));
  });
}

function city(m:Relief,r:Renderer,b:KunFight,i:number) {
  const c=[1,.72,.46][i], k=b.pose.size*c, at=b.plateOf(i), [W,H]=PLATE.city, t=b.w.t;
  const middle=at(0,0,0), low=sunk(middle.z), away=smooth(b.morph*1.6);
  if(away>=1) return;
  m.pose(0,0,0,1,white,b.show*mix(1,.5,low)*(1-away),b.body.flash*.35);
  m.grid(r.atlas.get('boss-kun-city'),0,20,24,(u,v)=>{
    const h=roofs(u,v)+away*140;
    const q=at((u-.5)*W*k,(.5-v)*H*k,h*k), s=project(q);
    // 窗里的灯一明一暗。
    const lamp=.05+.035*Math.sin(t*2.3+u*9+i*2)*smooth((h-10)/20), f=sunk(q.z);
    m.point(u,v,s.x,s.y,q.z,lamp*1.6+DEEP[0]*f,lamp*.8+DEEP[1]*f,lamp*.2+DEEP[2]*f,0,0,mix(1,.14,f));
  });
}

const path:Point[]=[];
/** 一节一节的链环，正面和侧面交替。拉紧时发亮，松了往下坠。 */
function chain(m:Relief,r:Renderer,line:readonly Point[],size:number,strain:number,alpha=1) {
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
    m.pose(mix(a.x,c.x,u),mix(a.y,c.y,u),Math.atan2(c.y-a.y,c.x-a.x)+PI/2,1,[1.25,1.2,1.15],alpha,0);
    const wide=(face?15:6.5)*size, z=mix(a.z,c.z,u)+(face?0:3);
    m.grid(link,0,2,1,(x,y)=>m.point(x,y,(x-.5)*wide,(y-.5)*(step*1.42),z+4*Math.sin(x*PI),heat*1.2,heat*.55,heat*.12));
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
  const warm=n.cracked?.35+.2*Math.sin(t*12):n.side===0?.06+.05*Math.sin(t*3):0, tall=75*size;
  m.pose(n.root.x+shiver,n.root.y,angle,1,white,b.show*mix(1,.5,low),(n.part?.flash??0)*.5);
  m.grid(r.atlas.get('boss-kun-nail'),0,4,8,(u,v)=>{
    const k=v*show;
    m.point(u,k,(u-.5)*36*size,k*tall-rise-tall*.13,n.root.z+26*size+12*size*Math.sin(u*PI)-v*20*size,warm*1.6,warm*.5,warm*.1,0,0,mix(1,.14,low));
  });
}

function gun(m:Relief,r:Renderer,b:KunFight,q:Gun) {
  const low=sunk(q.z);
  if(low>.7 || b.morph>.3) return;
  const dead=q.brokenAt<Infinity, k=q.k*(q.heavy?1:.62), t=b.w.t;
  const cx=Math.cos(q.angle), cy=Math.sin(q.angle), back=(q.kick*11+smooth((q.charge-.7)*3.4)*6)*k;
  // 平面正对镜头时会算出坏法线，炮身留一点斜度。
  const heat=q.charge*(.55+.2*Math.sin(t*30));
  m.pose(q.x-cx*back,q.y-cy*back,q.angle-PI/2,1,dead?[.3,.29,.3]:white,b.show*(1-low),(q.part.flash??0)*.5);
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
const STARS=[[[.3,-.55],[.335,-.3],[.31,0],[.335,.3],[.3,.55]],[[.5,-.75],[.525,-.4],[.51,.0],[.525,.4],[.5,.75]],[[.66,-.7],[.69,-.35],[.7,.35],[.66,.7]],[[.14,-.4],[.17,-.15],[.17,.15],[.14,.4]],[[.86,-.3],[.9,-.6],[.93,-.85]],[[.86,.3],[.9,.6],[.93,.85]]] as const;
function stars(r:Renderer,b:KunFight) {
  const power=Math.min(1.3,b.relief+.14+(b.morph>0?b.morph*1.2:0))*b.show, t=b.w.t, done=b.nails.filter(n=>n.out).length;
  if(b.pose.z<SEA-60) return;
  STARS.forEach((line,i)=>{
    const a=power*(.45+.55*Math.sin(t*1.7-i*1.1)**2)*(i<done?1.25:.55);
    let px=0,py=0;
    line.forEach(([s,q],k)=>{
      const v=b.rig.skin(s,q,2), c=project(v), f=(1-sunk(v.z))*(v.nz>-.1?1:0)*a;
      if(k) r.ribbonInk.line(px,py,c.x,c.y,3.2*b.pose.size*.6,RS.Glow,.16*f,.5*f,.62*f,1);
      r.ribbonInk.line(c.x-7,c.y,c.x+7,c.y,7,RS.Glow,.9*f,1.1*f,.9*f,1);
      px=c.x; py=c.y;
    });
  });
}
/** 眼睛。疼的时候烧得发红，钉子越少越清亮。 */
function eyes(r:Renderer,b:KunFight) {
  const done=b.nails.filter(n=>n.out).length/6, hurt=clamp01(b.pain);
  if(b.pose.jaw>.98 || b.morph>.5) return;
  for(const q of [-.63,.63]) {
    const v=b.rig.skin(.232,q,4), c=project(v), f=(1-sunk(v.z))*b.show*(v.nz>-.2?1:0);
    if(f<=0) continue;
    const s=b.pose.size*c.k*7*(1+.4*hurt);
    r.ribbonInk.line(c.x-s,c.y,c.x+s,c.y,s*.62,RS.Glow,mix(1.5,.35,done)+hurt,mix(.62,1.15,done)*(1-hurt*.5),mix(.12,1.1,done)*(1-hurt*.6),f*(.6+.4*hurt));
  }
}

const shade=(r:Renderer,x:number,y:number,w:number,h:number,a:number)=>{
  for(let i=0;i<3;i++) { const k=1-i*.27; r.ribbonInk.line(x-w*k,y,x+w*k,y,h*k,RS.InkArrow,.012,.02,.04,a*.4); }
};

export function drawKun(r:Renderer,b:KunFight) {
  const m=r.relief, {w,pose:p}=b, t=w.t, flash=0;
  b0=t*22;
  const lamps:ArenaLamp[]=[];
  if(b.throat>.03) lamps.push({x:b.mouth.x,y:b.mouth.y,radius:1150,color:b.suck<0?[2.2*b.throat,2*b.throat,1.5*b.throat]:[.25*b.throat,1.5*b.throat,1.75*b.throat]});
  for(const s of b.shells) { const c=shellAt(s,t); lamps.push({x:c.x,y:c.y,radius:190,color:[1.6,.75,.2]}); }
  if(b.morph>0) lamps.push({x:450,y:300,radius:1000,color:[1.6*b.morph,1.25*b.morph,.6*b.morph]});
  const d=b.dusk;
  r.arena={
    image:DIR+'arena.webp', next:b.morph>=0?'art/bosses/ch3/peng/arena.webp':undefined, mix:smooth(b.morph*1.3-.25),
    t, scroll:b.scroll, opacity:b.show, billow:b.billow, windY:b.flow*.5, windX:9,
    ambient:[mix(.94,.5,d),mix(.97,.62,d),mix(1,.76,d)], fog:b.fog, fogColor:[.66,.75,.8],
    lamps, rings:b.rings,
    blockers:b.houses.filter(h=>h.goneAt===Infinity).map(h=>({x:h.x,y:h.y,r:46*h.size})),
  };
  if(b.show<=0) return;
  if(!(w.t>0)) return;
  puffs(m,r,b,false);
  if(b.tether) {
    const n=b.tether;
    m.pose(0,0,0,1,white,1,0);
    chain(m,r,n.line(path,14,b.hooks.tipOf(n)),2.3,Math.max(0,n.pull)*.6);
  }
  const deep=sunk(p.z);
  if(deep>0) shadow(m,r,b,deep);
  if(deep<1) m.volume(()=>{
    hide(m,r,b,flash);
    fins(m,r,b,flash);
    {
      maw(m,r,b);
      for(let i=2;i>=0;i--) city(m,r,b,i);
      for(const q of b.guns) gun(m,r,b,q);
      if(b.morph<.2) for(const n of b.nails) if(sunk(n.root.z)<.6) {
        const size=p.size*(n.side===0?.9:[1,.86,.7][n.station]);
        if(n.side===0) crownChains(m,r,b,n,size);
        else if(!n.out) chain(m,r,n.line(path,12,b.hooks.tipOf(n)),size,Math.max(0,n.pull)*.55+(b.able(n)?0:.05));
        else if(!b.flails.some(f=>f.nail===n)) stub(m,r,n,size,t);
        nail(m,r,b,n);
      } else nail(m,r,b,n);
    }
  });
  for(const f of b.flails) flail(m,r,b,f);
  for(const h of b.houses) house(m,r,b,h);
  stars(r,b);
  eyes(r,b);
  // 机体和炮弹的影子落在它背上，看得出飞得多高。
  if(b.onBack>0 && w.player.alive) shade(r,w.player.x+26,w.player.y+44,30,17,b.onBack);
  for(const s of b.shells) { const k=clamp01((t-s.at)/s.sec); shade(r,s.x,s.y,mix(26,74,k),mix(17,50,k),.35+.65*k); }
}

const shellAt=(s:{x0:number;y0:number;x:number;y:number;at:number;sec:number},t:number)=>{
  const k=clamp01((t-s.at)/s.sec), h=Math.sin(k*PI);
  return {x:mix(s.x0,s.x,k),y:mix(s.y0,s.y,k)-h*150,h,k};
};

/** 大钉两边各一条链，拴在前面那块城的两根铜桩上。 */
function crownChains(m:Relief,r:Renderer,b:KunFight,n:Nail,size:number) {
  if(n.out) return;
  const k=b.pose.size, at=b.plateOf(0), tip=b.hooks.tipOf(n);
  for(const side of [-1,1]) {
    const c=project(at(side*170*.42*k,-72*k,16*k)), end={x:c.x,y:c.y,z:c.z+10}, sag=n.slack*50*side, mx=tip?tip.x:(n.a.x+end.x)/2+sag+n.swing*n.slack*40, my=tip?tip.y:(n.a.y+end.y)/2+n.slack*46;
    const line=Array.from({length:11},(_,i)=>{ const u=i/10, v=1-u;
      return tip?{x:u<.5?mix(n.a.x,mx,u*2):mix(mx,end.x,u*2-1),y:u<.5?mix(n.a.y,my,u*2):mix(my,end.y,u*2-1),z:mix(n.a.z,end.z,u)+18}
        :{x:v*v*n.a.x+2*u*v*mx+u*u*end.x,y:v*v*n.a.y+2*u*v*my+u*u*end.y,z:mix(n.a.z,end.z,u)+18}; });
    chain(m,r,line,size,Math.max(0,n.pull)*.55);
  }
}
/** 拔掉钉子以后还挂在城角上的半截链子。 */
function stub(m:Relief,r:Renderer,n:Nail,size:number,t:number) {
  const a=PI/2-n.side*.5+n.swing*.7+.18*Math.sin(t*1.9+n.s*9), l=70*size;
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
    r.ribbonTop.line(z.x,z.y,c.x,c.y,13*k,RS.Trail,2.2,.9,.2,.9);
    r.ribbonTop.line(c.x-13*k,c.y,c.x+13*k,c.y,13*k,RS.Glow,2.4,1.2,.35,1);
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

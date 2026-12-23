// 竹篾给定龙身轮廓。一整幅山水蒙在弯曲的骨架上，折鳞、封签和背鳍沿同一根脊柱生长。
import { clamp, TAU } from '../core/math';
import type { Enemy } from '../game/enemy';
import type { Renderer } from '../gl/renderer';
import type { PaperBattle } from '../stages/paper-battle';

export const ease=(v:number)=>{const s=clamp(v,0,1); return s*s*(3-2*s);};
export const ivory=[1,1,1];
export const relayLight=(p:Enemy,t:number)=>Math.max(0,1-Math.abs(t-(p.data.relayAt??-1)-.06)/.118);

const STEPS=12;
/** 喷火时龙身是一座炉子。s 是龙身上的位置，0 在颈口。返回这一处有多烫，和此刻有没有一团火正从里面挤过去。 */
export function furnace(b:PaperBattle,s:number,t:number) {
  const f=b.inferno, cool=b.cooling;
  if(!f) return {heat:cool*.8*(.6+.4*Math.sin(t*3-s)),gush:0};
  // 吸气时火从尾巴往前烧，烧到哪亮到哪。喷的时候一团接一团往喉咙里送。
  const front=f.blast?1:ease((f.load*13.5-(10-s))*.55);
  const speed=f.blast?17:7+5*f.load;
  const gush=Math.max(0,Math.sin(s*1.35+t*speed))**4*front;
  return {heat:front*(f.blast?.75+.25*Math.sin(t*29+s*3):.35+.45*f.load),gush};
}
interface Ring {
  x:number; y:number; z:number;
  tx:number; ty:number; bank:number; radius:number; left:number; right:number;
}
const spine:Ring[]=[];
function hermite(a:number,b:number,c:number,d:number,t:number) {
  return b+.5*t*(c-a+t*(2*a-5*b+4*c-d+t*(3*(b-c)+d-a)));
}

// 盘柱时龙身是一条螺旋线：每一节只看它在自己那一圈的前半还是后半，前半压在柱前，后半藏到柱后。
function around(b:PaperBattle,x:number,y:number,z:number,s:number,t:number) {
  const p=b.perch?.state==='fall'?undefined:b.perch?.peak;
  if(!p) return z;
  const near=ease((330-Math.hypot((x-p.x)*1.35,y-p.y))/80);
  const axis=b.perch!.level+17.5*(s+.6);
  return z+((y-p.y-axis)*1.5+34-3*s+5*Math.sin(s-t*1.7)-z)*near;
}

// 弯曲处共用横截面，节与节之间不会跳纹。首尾错开纵深，回身时前一弯从后一弯上面越过。
function bend(b:PaperBattle,t:number,motion:number) {
  const points=b.spine.p, n=b.bodies.length;
  for(let i=0;i<=n;i++) {
    const a=points[i-1]??b.head, p=points[i], c=points[i+1]??p, d=points[i+2]??c;
    for(let j=0;j<(i===n?1:STEPS);j++) {
      const v=j/STEPS, s=i+v, at=i*STEPS+j;
      const k=spine[at]??(spine[at]={x:0,y:0,z:0,tx:0,ty:0,radius:0,bank:0,left:0,right:0});
      k.x=hermite(a.x,p.x,c.x,d.x,v);
      k.y=hermite(a.y,p.y,c.y,d.y,v);
      k.z=around(b,k.x,k.y,85-16*s+(32+12*motion)*Math.sin(s*1.07-b.spine.beat)*ease(s*.67),s,t);
      k.radius=(40+4*Math.sin(.76*s)-24*Math.pow(s/n,1.8))*(1+.034*motion*Math.cos(s*2.2-t*3));
      // 火团把龙身撑鼓一截，跟着它往前拱。
      if(b.pearl.state==='belly') k.radius+=(36+5*Math.sin(t*11))*Math.exp(-(((s-b.pearl.s)/.62)**2))*ease(b.pearl.age*1.6);
      if(b.inferno) k.radius*=1+.36*furnace(b,s,t).gush*(1-.5*s/n)+(b.inferno.blast?.03*Math.sin(t*41+s*5):0);
      k.bank=.18+.47*motion*Math.sin(s*.92-b.spine.beat);
    }
  }
  for(let i=0;i<=n*STEPS;i++) {
    const k=spine[i], a=spine[Math.max(0,i-1)], c=spine[Math.min(n*STEPS,i+1)];
    const dx=c.x-a.x, dy=c.y-a.y, len=Math.hypot(dx,dy)||1;
    k.tx=dx/len; k.ty=dy/len;
    // 盘身时，上层的影子落在下层。每半节投一次，横截面两边的遮光量交给网格插值。
    k.left=k.right=1;
    for(let j=-STEPS;j<=n*STEPS;j=j<0?0:j+STEPS/2) {
      if(Math.abs(j-i)<STEPS*1.45) continue;
      const q=j<0?undefined:spine[j], dz=(q?.z??178)-k.z;
      if(dz<16) continue;
      const x=(q?.x??b.head.x)+dz*.19-k.x, y=(q?.y??b.head.y)+dz*.26-k.y;
      const fall=1/((q?.radius??80)+43+dz*.21)**2;
      const xx=k.ty*k.radius*.75, yy=k.tx*k.radius*.75;
      const occlude=.64*ease((dz-16)/56);
      k.left=Math.min(k.left,1-occlude*ease(1-((x-xx)**2+(y+yy)**2)*fall));
      k.right=Math.min(k.right,1-occlude*ease(1-((x+xx)**2+(y-yy)**2)*fall));
    }
  }
}

/** 某一节龙身的高度，龙爪跟着它走。 */
export const depthAt=(i:number)=>spine[i*STEPS+STEPS/2]?.z??85;

// 纸鳍顺流而伏，转弯时外侧张开，内侧随竹篾收拢。
function fins(r:Renderer,b:PaperBattle,i:number,t:number,motion:number) {
  const m=r.relief, p=b.bodies[i], skin=r.atlas.get('pd-scroll-parts');
  const ash=p.data.curl||0, fade=1-ease(ash*1.55);
  if(fade<=0) return;
  for(const side of [-1,1]) for(let j=0;j<2;j++) {
    const q=(i*STEPS+1+j*5), k=spine[q], l=spine[q+4];
    const turn=clamp((k.tx*l.ty-k.ty*l.tx)*side,-.56,.56);
    const fan=motion*Math.sin(5.6*t-i*2.4-j*1.2+side);
    const flick=1+turn*.57+fan*.15;
    const length=k.radius*(2.44+.36*side+.19*fan);
    const height=k.radius*(side===1?1.66:1.05)*flick;
    const tint=side===1?ivory:[.58,.8,.78];
    m.pose(k.x,k.y,Math.atan2(k.ty,k.tx),1,tint,p.alpha*fade,p.flash*.22,0);
    m.grid(skin,0,7,4,(u,v)=>{
      const tip=u*u;
      const y=side*(k.radius*.71+height*((.72-v)+.09*tip*fan)+turn*length*tip*.37);
      const z=k.z+k.radius*(.33-.45*v+.18*Math.sin(7*u-v*4)+.3*tip*fan);
      m.point(.5+.5*u,.5+.5*v,u*length,y,z);
    });
  }
}

// 蒙皮内的竹笼。环箍和三道纵篾都有真实弧度，转身时能看到对面的纸背。
function ribs(r:Renderer,i:number,p:Enemy,heat:number,age:number,motion:number) {
  const m=r.relief, stock=r.atlas.get('pd-xuan'), silk=r.atlas.get('pd-silk');
  const fade=p.alpha*(1-ease((p.data.curl||0)*1.44));
  m.pose(0,0,0,1,[.12,.066,.047],fade,0);
  function place(k:Ring,theta:number,s:number,u:number,v:number,light:number,along=0) {
    const radius=k.radius*s;
    const x=radius*Math.sin(theta);
    m.point(u,v,k.x-k.ty*x+k.tx*along,k.y+k.tx*x+k.ty*along,k.z+Math.cos(theta)*radius,
      light,.31*light,.045*light);
  }
  // 由尾到颈的光透到箍背。内纸的朝向与外皮相反。
  m.grid(stock,0,10,STEPS,(u,v)=>{
    const k=spine[i*STEPS+Math.round(v*STEPS)];
    const glow=(.084+heat*1.36)*Math.sin(Math.PI*v)*(.46+.54*Math.sin(Math.PI*u));
    place(k,(u-.5)*Math.PI,.51,v,u,glow);
  });
  m.pose(0,0,0,1,[.84,.76,.72],fade,p.flash*.3);
  for(const j of [4,7]) {
    const k=spine[i*STEPS+j];
    m.grid(silk,0,2,11,(u,v)=>place(k,(v-.5)*3,.84,u,v,heat*.31,(u-.5)*3.4+7*(v-.5)));
  }
  // 受力断开的一根纵篾还翘在破口上。竹骨的走势随每段转角不同。
  const skew=.49*Math.sin(17.1*i);
  for(const side of [-1,1]) {
    m.grid(silk,0,2,STEPS,(u,v)=>{
      const k=spine[i*STEPS+Math.round(v*STEPS)];
      const lifted=side>0?Math.sin(v*Math.PI)*.08:0;
      place(k,side*.39+k.bank+(u-.5)*.086+(.76+skew)*(v-.5),.83+lifted,u,v,.077+heat*.21);
    });
  }
  // 破口卷起两片纸。纸根扎在边缘，湿的纸尖受背风，每处残片的长度和折向都不同。
  const roll=ease(age/.19), hot=(1-ease(age/.73));
  for(const side of [-1,1]) {
    const root=5+((i+(side===1?2:0))%4);
    const k=spine[i*STEPS+root];
    const gust=motion*Math.sin(8.1*age+3*i+side);
    const length=roll*(14+10*hot+5*gust+skew*11);
    const theta=k.bank+side*.52;
    const width=k.radius*(.54+.28*side*skew);
    m.pose(k.x,k.y,Math.atan2(k.ty,k.tx),1,[.92,.79,.66],fade*roll,p.flash*.18);
    m.grid(stock,0,5,6,(u,v)=>{
      const tip=1-.36*Math.abs(u-.3)-.27*u+.15*Math.cos(27*u+i);
      const d=v*tip, n=(u-.5)*width*(1-d*.5);
      const bend=d*(1.32+gust*.49)+.23*(u-.5)+skew;
      const depth=k.z+k.radius*Math.cos(theta)+d*length*Math.cos(bend)+n*.12;
      const across=k.radius*Math.sin(theta)+side*d*length*Math.sin(bend);
      const ember=(u**5+v**5)*(.3+hot+heat*.81);
      m.point(.16+.48*u,.31+.39*v,n+length*d*.79,across,depth,ember,ember*.4,.05*ember);
    });
  }
}

function section(r:Renderer,b:PaperBattle,i:number,t:number,motion:number) {
  const m=r.relief, p=b.bodies[i], d=p.data;
  if(p.dead || p.alpha<=0) return;
  const ash=d.curl||0, fire=b.phase===4&&b.enabled ? .3+.2*Math.sin(t*3.1-i*.8) : 0;
  const hot=d.danger&&b.enabled?1:0, relay=relayLight(p,t);
  const oven=furnace(b,i+.5,t), burning=b.inferno || b.cooling>0;
  // 外皮烤暗，鳞缝里的火才压得住。
  const char=oven.heat*.8, tint=burning ? p.tint.map((v,j)=>v*(1-char*[.72,.9,.94][j])) : p.tint;
  const lump=b.pearl.state==='belly'?ease(b.pearl.age*1.6)*(1+.9*Math.max(0,1-(t-b.pearl.hitAt)*9)):0;
  const alpha=p.alpha, stock=r.atlas.get('pd-vellum');
  const age=t-(d.tearAt??-100);
  const ripped=d.tearAt!==undefined;
  const cut=ripped?ease(age/.102)*(.74+.21*ease((.64-age)/.39)+.12*ash):0;
  if(cut>0) ribs(r,i,p,Math.max(fire,1-ease(age/.8),ash),age,motion);
  fins(r,b,i,t,motion);
  m.pose(0,0,0,1,tint,alpha,p.flash*.49,ash,1,0,1+cut);
  m.project(r.atlas.get('pd-xuan'),0,.74);
  const wake=1-ease(Math.abs(i-(b.woke-1.7)*4)*.42);
  m.grid(stock,0,24,STEPS,(u,v)=>{
    const k=spine[i*STEPS+Math.round(v*STEPS)], s=i+v;
    const a=(u-.5)*TAU+k.bank;
    // 纸束系在竹圈上，圈间受风鼓起。折面绕脊线有轻微的扭转，束口留出扎线。
    const ring=Math.cos(TAU*s*3), seam=Math.cos(TAU*s);
    const fold=1-.038*ring-.094*Math.max(0,seam)**6+.031*Math.cos(10*a-s*4);
    const radius=k.radius*fold;
    const sin=Math.sin(a), cos=Math.cos(a);
    const along=Math.sin(v*Math.PI), rim=Math.max(0,.38-cos)*along;
    const strip=Math.max(0,1-Math.abs(Math.hypot(.59*(v-.5),(u-.5)*1.83)-.19)*10);
    const lift=hot*rim*6+ash*v*33+cut*strip*(8+5*Math.cos(11*u+13*v-4*t));
    const x=(radius+lift)*sin, z=k.z+cos*radius+ash*lift;
    const through=along*(.046+fire*.54+hot*.69+relay*1.37+wake*.5)+.75*hot*rim+ash*2
      +(burning?furnace(b,s,t).gush*1.05*along+oven.heat*(.03+.8*Math.max(0,1-3.2*Math.abs(Math.abs(Math.sin(a))-.72))*(.4+.6*Math.max(0,ring))):0)
      +(lump?lump*(.9+.2*Math.sin(t*13+s*5))*Math.exp(-(((s-b.pearl.s)/.55)**2)):0);
    const across=.5+.5*sin, shade=k.left+(k.right-k.left)*across;
    const mural=(i%4+v)/4;
    m.point(v,clamp(.5+(u-.5)*1.83,.01,.99),k.x-k.ty*x,k.y+k.tx*x,z,
      through,through*(hot?.126:burning?.24:.43),through*.046,
      (i&4)?1-mural:mural,clamp(.5+(u-.5)*1.19,.01,.99),shade);
  });
  if(ripped && age<.64 && motion>.5) {
    // 飞出的碎鳞带走印面上的朱砂和金纸。
    for(let j=0;j<7;j++) {
      const a=i*3.19+j*2.4, v=age*1.56, side=j%2?1:-1;
      const k=spine[i*STEPS+j+2];
      const dist=28+age*(123+67*Math.cos(5*a));
      const flip=a+age*(7+3*Math.sin(j));
      m.pose(k.x-k.ty*dist*side,k.y+k.tx*dist*side+v*(v*103-67),a+age*3,1,
        j%3?ivory:[1.2,.21,.07],alpha*(1-ease(v)),0);
      m.grid(stock,0,3,3,(u,t)=>{
        const x=(u-.5)*(16+16*Math.sin(t*3.14));
        const z=k.z+75+x*Math.sin(flip)+9*Math.sin(t*3);
        m.point(.25+.35*u,.36+t*.45,x*Math.cos(flip),24*t,z,.46*(1-v),.12,0);
      });
    }
  }
}

function plume(r:Renderer,b:PaperBattle,t:number,motion:number) {
  const p=b.tail, m=r.relief, k=spine[b.bodies.length*STEPS];
  if(p.dead || p.alpha<=0) return;
  const fire=b.move==='tail' && (b.warning||b.active)?1:0;
  const size=152+37*fire;
  m.pose(k.x,k.y,p.angle,1,p.tint,p.alpha,p.flash*.46,p.data.curl||0);
  m.grid(r.atlas.get('pd-scroll-parts'),0,11,14,(u,v)=>{
    const flow=motion*(Math.sin(4.4*t-6*v)*16+p.offRot*32)*v*v;
    const side=u-.56;
    const width=size*(.77+.18*v+fire*.24);
    const z=k.z+Math.cos(17*side+v*4)*12+v*flow*.6;
    const light=fire*v*v;
    m.point(u*.5,(v+1)*.5,side*width+flow,(v-.108)*size,z,light,light*.18,0);
  });
}

// 两根结绳从颈后挑出，缎带顺脊线走。宽度来自绸面绕轴翻滚的投影。
function streamers(r:Renderer,b:PaperBattle,t:number,motion:number) {
  const m=r.relief, stock=r.atlas.get('pd-xuan'), n=b.bodies[0];
  if(n.dead || n.alpha<=0) return;
  for(const d of [-1,1]) {
    const count=d===1?32:24;
    m.pose(0,0,0,1,[1.25,.083,.04],n.alpha,0,n.data.curl||0);
    m.grid(stock,0,4,count,(u,v)=>{
      const i=Math.round(v*count), p=spine[i];
      const wave=v*13-t*4.6+1.6*d;
      const gust=motion*Math.cos(wave);
      const twist=motion*Math.sin(t*3.95-11.6*v);
      const fold=twist*1.6+v*.5;
      const edge=(u-.5)*(19-11*v);
      const wind=v*(26+25*gust);
      const x=d*(p.radius*.82+wind)+edge*Math.cos(fold);
      const y=motion*v*v*(Math.sin(v*18-t*6)*15)+4*edge*v**6;
      const z=p.z+p.radius*.71+Math.cos(wave+1)*17*v+edge*Math.sin(fold);
      const gold=u===0 || u===1?.46:0;
      m.point(.05+.8*v,.2+.09*u,p.x-p.ty*x+p.tx*y,p.y+p.tx*x+p.ty*y,z,gold,gold*.4,0);
    });
  }
}

export function paperSkin(r:Renderer,b:PaperBattle,t:number,motion:number) {
  bend(b,t,motion);
  plume(r,b,t,motion);
  for(let i=b.bodies.length-1;i>=0;i--) section(r,b,i,t,motion);
  streamers(r,b,t,motion);
}

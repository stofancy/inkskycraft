// 雷公的分件贴图与绘制。图在 public/art/bosses/ch3/leigong/，战场底图由 r.pictures 按需加载，不登记在这里。
// 身体是一张有高度的折面，锤头和铜鼓是真的圆柱：先在三维里转好，再写进网格。
import type { SpriteDef } from '../types';
import type { Renderer } from '../../gl/renderer';
import type { Relief } from '../../gl/relief';
import type { SpriteInfo } from '../../gl/atlas';
import type { ArenaLamp } from '../../gl/arena';
import { RS } from '../../gl/ribbons';
import { PI, TAU, clamp01, mix, smooth } from '../../stages/boss-kit';
import { type Arm, CHEST, HAFT, HALO, type Hammer, SIZE, TORSO, type V3, cross } from '../../stages/boss-leigong-body';
import { type Drum, DRUM_R, type Node } from '../../stages/boss-leigong-storm';
import type { LeigongBattle } from '../../stages/boss-leigong';

const dir='art/bosses/ch3/leigong/';
export const SKY=dir+'arena.webp';

export const LEIGONG_PARTS:SpriteDef[]=[
  { id:'boss-leigong-core', w:16, h:16, radius:CHEST, albedoScale:0 },
  { id:'boss-leigong-torso', w:TORSO.w, h:TORSO.h, image:dir+'torso.webp' },
  { id:'boss-leigong-upper', w:150, h:412, image:dir+'arm-upper.webp' },
  { id:'boss-leigong-fore', w:150, h:428, image:dir+'arm-fore.webp' },
  { id:'boss-leigong-hammer', w:340, h:507, image:dir+'hammer.webp' },
  { id:'boss-leigong-drum', w:260, h:260, image:dir+'drum.webp' },
  { id:'boss-leigong-shade', w:160, h:160, draw(c) {
    const g=c.createRadialGradient(0,0,8,0,0,78);
    g.addColorStop(0,'#0d0a1ce0'); g.addColorStop(.55,'#120d2692'); g.addColorStop(1,'#120d2600');
    c.fillStyle=g; c.fillRect(-80,-80,160,160);
  } },
  { id:'boss-leigong-cloud', w:480, h:195, image:dir+'cloud.webp' },
  // 电找着落点时，云面被照亮的一小片。
  { id:'boss-leigong-gleam', w:160, h:160, draw(c) {
    const g=c.createRadialGradient(0,0,2,0,0,78);
    g.addColorStop(0,'#f4efffd0'); g.addColorStop(.3,'#c9b6ff80'); g.addColorStop(1,'#8d74e000');
    c.fillStyle=g; c.fillRect(-80,-80,160,160);
  } },
  // 一张原签：窄长纸条，几笔墨字和一方朱印。
  { id:'boss-leigong-slip', w:26, h:78, draw(c) {
    c.fillStyle='#e9dfc4'; c.fillRect(-12,-38,24,76);
    c.fillStyle='#2a2430';
    for(const [x,y,w,h] of [[-5,-29,10,2.6],[-1.4,-32,2.8,13],[-6,-20,12,2.4],[-5,-10,2.6,11],[2,-11,2.6,12],[-6,-5,12,2.4],[-4,6,9,2.4],[-1,4,2.6,11]]) c.fillRect(x,y,w,h);
    c.fillStyle='#b5301f'; c.fillRect(-6,20,12,12);
    c.fillStyle='#e9dfc4'; c.fillRect(-3.4,23,2,6); c.fillRect(1.2,23,2,6);
  } },
];

const PLAIN=[1,1,1] as const;
const hash=(n:number)=>{ const s=Math.sin(n*127.1)*43758.5453; return s-Math.floor(s); };
const bump=(x:number,y:number,rx:number,ry:number)=>Math.max(0,1-(x*x)/(rx*rx)-(y*y)/(ry*ry));

/** 眼下这一帧画身体用的共同参数。haze 是云遮住的程度。 */
interface Look { t:number; motion:number; haze:number; alpha:number; tint:[number,number,number] }

// ------------------------------------------------------------ 身体

function torso(m:Relief,b:LeigongBattle,l:Look) {
  const g=b.giant, art=m.atlas.get('boss-leigong-torso'), {t,motion}=l, c=Math.cos(g.lean), s=Math.sin(g.lean);
  const breath=Math.sin(t*1.7)*motion, shake=g.jolt>0 ? Math.sin(t*90)*4*Math.min(1,g.jolt*2)*motion : 0;
  const hot=g.heat, rage=g.rage, haze=l.haze;
  m.pose(0,0,0,1,l.tint,l.alpha,b.e.flash*.06);
  m.grid(art,0,64,50,(u,v)=>{
    let x=(u-.5)*TORSO.w, y=(v-TORSO.v)*TORSO.h;
    const face=bump(x,y+165,125,130), brow=bump(x,y+150,60,75), beak=bump(x,y+128,30,36), drum=bump(x,y,86,86), chest=bump(x,y+30,270,190);
    const pad=bump(Math.abs(x)-166,y+64,112,100), ring=smooth((-y-185)/60)*(1-bump(x,y+165,150,150)), ribbon=smooth((Math.abs(x)-205)/90)*smooth((150+y)/60+1.6)*(1-ring);
    // 高低都用缓坡。坡太陡，雷光一照就会露出一格一格的面。
    let z=54*smooth(chest)+40*smooth(face)+20*brow+22*beak+20*smooth(drum*1.6)+42*smooth(pad)-80*ring;
    // 转头比转身先到，下巴收得更低。
    x+=face*(g.headYaw*90+g.yaw*26); y+=face*(g.headPitch*46+g.pitch*16);
    // 背后一圈小鼓和飘带慢半拍，甩过头再荡回来。
    if(ring>0) { const a=(g.sway*1.5+.02*Math.sin(t*1.3))*ring*motion, rx=x, ry=y+150; x=rx*Math.cos(a)-ry*Math.sin(a); y=rx*Math.sin(a)+ry*Math.cos(a)-150+g.bob*ring*.5; }
    if(ribbon>0) {
      const far=(Math.abs(x)-205)/170, wave=t*3.1-far*3.4+(x<0?1.3:0);
      y+=ribbon*(Math.sin(wave)*13*far+g.bob*far)*motion; x+=ribbon*(Math.cos(wave*.8)*7*far-g.sway*150*far)*motion;
      z+=ribbon*Math.sin(wave+.7)*26*motion-20*ribbon;
    }
    y-=chest*breath*4; z+=chest*breath*7;
    // 左右扭、前后俯仰。
    const px=x*Math.cos(g.yaw*.7)+z*Math.sin(g.yaw*.7)*.9, pz=z*Math.cos(g.yaw*.7)-x*Math.sin(g.yaw*.7)*.55;
    const py=y+pz*g.pitch*.42-Math.max(0,-y)*Math.max(0,g.pitch)*.12, qz=pz-y*g.pitch*.4;
    // 发亮的地方：眼、胸鼓、背鼓。
    const eye=(bump(Math.abs(x-1)-19,y+161,13,10)+.0)*(1+rage*2.4), core=bump(x,y,68,68);
    let red=eye*1.5+core*hot*.62+haze*.055, green=eye*.62+core*hot*.42+haze*.05, blue=eye*.08+core*hot*1.05+haze*.1;
    if(ring>.2) for(let i=0;i<5;i++) {
      const k=g.halo[i]*bump(x-HALO[i][0],y-HALO[i][1],46,44);
      red+=k*1.5; green+=k*.95; blue+=k*.35;
    }
    m.point(u,v,g.x+(px*c-py*s)*SIZE+shake,g.y+(px*s+py*c)*SIZE,qz*SIZE,red,green,blue);
  });
}

/** 一节胳膊。两端的圆关节正好落在骨头两头，中间鼓起来。 */
function limb(m:Relief,art:SpriteInfo,l:Look,p:V3,q:V3,v0:number,v1:number,width:number,side:number,emit:number) {
  const dx=q.x-p.x, dy=q.y-p.y, len=Math.max(24,Math.hypot(dx,dy)), ux=dx/len, uy=dy/len;
  m.pose(0,0,0,1,l.tint,l.alpha,0);
  m.grid(art,0,8,14,(u,v)=>{
    const k=(v-v0)/(v1-v0), z=mix(p.z,q.z,k), wide=width*(1+z/760), a=(u-.5)*side*wide, round=Math.sqrt(Math.max(0,1-(2*u-1)**2));
    // 透视：离镜头近的一端更宽，关节外的两头也跟着放大。
    const end=k<0 ? k*(1+p.z/760) : k>1 ? 1+(k-1)*(1+q.z/760) : k;
    const vein=emit*bump(u-.5,v-.4,.2,.3);
    m.point(u,v,p.x+dx*end-uy*a,p.y+dy*end+ux*a,z+round*34*(wide/width),vein*.5+l.haze*.055,vein*.3+l.haze*.05,vein+l.haze*.1);
  });
}

function hammer(m:Relief,h:Hammer,l:Look,t:number) {
  const art=m.atlas.get('boss-leigong-hammer'), g=h.grip, a=h.axis, s=h.side, e=h.head;
  const size=(z:number)=>1+Math.max(-40,z)/640;
  // 锤柄：从柄尾到锤颈，一根圆棍。
  const px=Math.hypot(a.x,a.y), nx=px>.02 ? -a.y/px : 1, ny=px>.02 ? a.x/px : 0;
  const from=-84, to=HAFT-46, hit=Math.max(0,1-(t-h.hitAt)*9), worn=h.mode==='stuck' ? 1-h.pool/h.full : 0;
  const rattle=hit*3*Math.sin(t*120);
  m.pose(0,0,0,1,l.tint,l.alpha,hit*.09);
  m.grid(art,0,4,8,(u,v)=>{
    const d=mix(from,to,v), z=g.z+a.z*d, w=(u-.5)*62*size(z);
    m.point(.453+(u-.5)*.19,mix(.1,.67,v),g.x+a.x*d+nx*w+rattle*ny,g.y+a.y*d+ny*w-rattle*nx,z+Math.sqrt(Math.max(0,1-(2*u-1)**2))*13,
      worn*.5*(1-Math.abs(v-.55)),worn*.16*(1-Math.abs(v-.55)),0);
  });
  // 锤头：横着的圆桶，绕柄转。尖喙一侧收成锥，另一头是平的铜盖。
  let side=cross(a,{x:0,y:0,z:1});
  const sl=Math.hypot(side.x,side.y,side.z);
  side=sl<.08 ? {x:s,y:0,z:0} : {x:side.x/sl*s,y:side.y/sl*s,z:side.z/sl*s};
  const over=cross(a,side), cr=Math.cos(h.roll), sr=Math.sin(h.roll)*s;
  const A={x:side.x*cr+over.x*sr,y:side.y*cr+over.y*sr,z:side.z*cr+over.z*sr}, F0=cross(A,a), F={x:F0.x*s,y:F0.y*s,z:F0.z*s};
  const k=size(e.z), W=268*k, R=57*k, fire=h.heat;
  m.grid(art,0,16,24,(u,v)=>{
    // v 走一整圈。背面借用正面的画，转到哪面都有铜边和兽面。
    const q=v*TAU, sn=Math.sin(q), cs=Math.cos(q), iu=mix(.105,.892,u), along=(iu-.39)*W;
    const taper=iu>.66 ? Math.max(.05,1-(iu-.66)/.232*.95) : iu<.24 ? 1.02 : .97+.05*Math.sin((iu-.24)/.42*PI);
    const r=R*taper, mouth=cs>0 ? bump(iu-.455,sn*.115*taper+.012,.085,.045) : 0, glow=mouth*fire+(iu>.7 ? fire*.12 : 0);
    m.point(iu,.785+.113*sn*taper,e.x+A.x*along+(a.x*sn+F.x*cs)*r,e.y+A.y*along+(a.y*sn+F.y*cs)*r,e.z+A.z*along+(a.z*sn+F.z*cs)*r,
      glow*1.6+l.haze*.055,glow*.62+l.haze*.05,glow*.12+l.haze*.1);
  });
  m.grid(art,0,2,18,(u,v)=>{
    const q=v*TAU, along=(.108-.39)*W, r=R*1.02*u;
    m.point(.118+.05*(1-u),.785+.1*Math.sin(q)*u,e.x+A.x*along+(a.x*Math.sin(q)+F.x*Math.cos(q))*r,e.y+A.y*along+(a.y*Math.sin(q)+F.y*Math.cos(q))*r,e.z+A.z*along+(a.z*Math.sin(q)+F.z*Math.cos(q))*r);
  });
}

function arm(m:Relief,b:LeigongBattle,a:Arm,l:Look) {
  const s=a.side, glow=.25*b.giant.rage+(b.giant.jolt>0 ? .5 : 0);
  limb(m,m.atlas.get('boss-leigong-upper'),l,a.shoulder,a.elbow,.17,.848,136,s,glow);
  limb(m,m.atlas.get('boss-leigong-fore'),l,{...a.elbow,z:a.elbow.z+6},{...a.hand,z:a.hand.z+16},.173,.79,138,s,glow);
}

// ------------------------------------------------------------ 铜鼓

function drum(m:Relief,b:LeigongBattle,d:Drum,l:Look) {
  const art=m.atlas.get('boss-leigong-drum'), age=b.w.t-d.bornAt, up=smooth(age/.7);
  if(age<=0) return;
  // 平时鼓面略朝上仰，露出底下一截鼓身。推得急就整个歪过去，边歪边转。
  const tx=d.tx*1.15+.05*Math.sin(l.t*1.1+d.seed), ty=d.ty*1.15-.44+.05*Math.sin(l.t*.9+d.seed*2);
  const cx=Math.cos(tx), sx=Math.sin(tx), cy=Math.cos(ty), sy=Math.sin(ty);
  const N={x:sx*cy,y:sy,z:cx*cy}, P={x:cx,y:0,z:-sx}, Q=cross(N,P);
  const size=(1+(d.z+30)/640)*(.6+.4*up), R=DRUM_R*size, H=27*size, y0=d.y-d.z*.35+(1-up)*46+Math.sin(l.t*1.4+d.seed)*3, z0=125+d.z;
  const cs=Math.cos(d.spin), sn=Math.sin(d.spin), heat=d.heat, white=Math.max(0,heat-.7), rim=b.touching(d) ? .34 : 0, foe=d.foe ? .55 : 0;
  m.pose(0,0,0,1,[.96+foe*.4,.96,.98-foe*.3],l.alpha*Math.min(1,age*3),0);
  // 鼓身
  m.grid(art,0,30,2,(u,v)=>{
    const a=u*TAU, ca=Math.cos(a), sa=Math.sin(a), h=mix(H,-H,v), fold=Math.abs(((u*4)%2)-1), psi=mix(.5,2.64,fold);
    m.point(.502+.386*Math.cos(psi),.443+.342*Math.sin(psi)+.006+v*.108,d.x+(P.x*ca+Q.x*sa)*R*1.03+N.x*h,y0+(P.y*ca+Q.y*sa)*R*1.03+N.y*h,z0+(P.z*ca+Q.z*sa)*R*1.03+N.z*h,
      rim+foe*.5+heat*.1,rim*.6+foe*.2+heat*.07,heat*.22);
  });
  // 两面鼓皮。中间的紫膜烧成白，再慢慢凉回来。
  for(const f of [-1,1]) m.grid(art,0,7,30,(u,v)=>{
    const a=v*TAU, ca=Math.cos(a), sa=Math.sin(a), h=f*(H+2-3*u*u*(d.z<-2?2:1)), core=clamp01(1.5-u*2.6), rc=ca*cs-sa*sn, rs=ca*sn+sa*cs;
    m.point(.502+.377*u*ca,.443+.339*u*sa,d.x+(P.x*rc+Q.x*rs)*R*u*f+N.x*h,y0+(P.y*rc+Q.y*rs)*R*u*f+N.y*h,z0+(P.z*rc+Q.z*rs)*R*u*f+N.z*h,
      core*(heat*.55+white*1.1)+(u>.8 ? rim+foe*.7 : 0),core*(heat*.4+white*1.1)+(u>.8 ? rim*.62+foe*.24 : 0),core*(heat*1.05+white*1.1));
  });
}

// ------------------------------------------------------------ 云

function cloud(m:Relief,x:number,y:number,z:number,w:number,h:number,alpha:number,tint:readonly number[],seed:number,t:number) {
  const art=m.atlas.get('boss-leigong-cloud');
  m.pose(0,0,0,1,tint,alpha,0);
  m.grid(art,0,5,3,(u,v)=>{
    const px=(u-.5)*w, py=(v-.5)*h, e=Math.sin(t*.7+seed+u*5+v*3);
    m.point(u,v,x+px+e*7,y+py+Math.cos(t*.6+seed*2+u*4)*6,z);
  });
}

/** 腰埋在云里：几团云绕着他慢慢翻，压住下摆。从后往前画，半透明的边才不会互相切断。 */
function waist(m:Relief,b:LeigongBattle,l:Look) {
  const g=b.giant, {t,motion}=l, x=g.mistX, y=g.mistY+168, open=g.part;
  for(const [n,[ox,oy,w,h,flip]] of ([[-262,-26,350,150,1],[268,-34,360,150,-1],[-120,4,430,170,-1],[140,8,440,176,1],[6,34,470,168,1]] as const).entries()) {
    const drift=Math.sin(t*(.24+.05*n)+n*2.1)*18*motion;
    cloud(m,x+ox*(1+.3*open)+Math.sign(ox)*46*open+drift,y+oy+26*Math.max(0,open)+Math.sin(t*.8+n*1.7)*5*motion,92+n*4,w*flip,h,l.alpha,[.95,.94,1],n*1.7,t);
  }
}

// ------------------------------------------------------------ 雷

/** 折线雷。每隔几帧换一副走向，粗细两股，加几根分叉。 */
function bolt(r:Renderer,ax:number,ay:number,bx:number,by:number,seed:number,width:number,alpha:number,o:{thick?:boolean;forks?:number;rough?:number;fade?:boolean;soft?:boolean}={}) {
  if(alpha<=.01) return;
  const dx=bx-ax, dy=by-ay, len=Math.hypot(dx,dy);
  if(len<8) return;
  const n=Math.max(4,Math.min(26,Math.round(len/26))), nx=-dy/len, ny=dx/len, rough=(o.rough??1)*Math.min(46,len*.11);
  const pts=new Float32Array((n+1)*2), wide=new Float32Array(n+1);
  for(let i=0;i<=n;i++) {
    const k=i/n, pin=Math.min(1,Math.min(k,1-k)*7), off=((hash(seed+i*1.31)-.5)*1.25+(hash(seed*1.7+Math.floor(i/3)*3.7)-.5)*1.15)*rough*pin;
    pts[i*2]=ax+dx*k+nx*off; pts[i*2+1]=ay+dy*k+ny*off;
    wide[i]=width*(o.fade ? .25+.75*k : 1)*(.8+.4*hash(seed+i*2.9));
  }
  if(o.thick) r.thunder.path(pts,wide,alpha,seed*3,false);
  r.ribbonMid.strip(pts,wide.map(v=>v*5),RS.Glow,.42,.26,1.05,alpha*(o.soft ? .16 : .34));
  (o.thick ? r.ribbonTop : r.ribbonMid).strip(pts,wide.map(v=>v*(o.thick ? .95 : 1.3)),RS.Beam,1.2,1.1,2.1,alpha*.95);
  for(let f=0;f<(o.forks??0);f++) {
    const i=2+Math.floor(hash(seed+f*7.7)*(n-3)), a=Math.atan2(dy,dx)+(hash(seed+f*3.1)<.5?-1:1)*(.5+.6*hash(seed+f*5.3)), long=len*(.1+.16*hash(seed+f*9.1));
    bolt(r,pts[i*2],pts[i*2+1],pts[i*2]+Math.cos(a)*long,pts[i*2+1]+Math.sin(a)*long,seed+f*13.7,width*.42,alpha*.7);
  }
}

/** 一道雷的明灭：先是一下全亮，断一瞬，再亮，然后散。减弱动态时只平滑地暗下去。 */
function pulse(age:number,calm:boolean) {
  if(age<0||age>.5) return 0;
  if(calm) return .7*(1-smooth(age/.42));
  return age<.055 ? 1 : age<.085 ? .28 : age<.17 ? 1 : age<.2 ? .4 : .85*(1-smooth((age-.2)/.26));
}

function lightning(r:Renderer,b:LeigongBattle,calm:boolean) {
  const {w,storm,drums,giant:g}=b, t=w.t, tick=Math.floor(t*(calm?9:22));
  for(const h of storm.hunts) {
    const k=clamp01((t-h.at)/h.dur), flick=.55+.45*hash(tick+h.seed);
    // 试探的电蛇：越到后来越亮、越直，尖端在鼓面上乱跳。
    bolt(r,h.rx,h.ry,h.tx,h.ty,tick*.37+h.seed,1.5+2.2*k*h.power,(.4+.5*k)*flick,{forks:2,rough:1.15-.5*k,fade:false});
    // 会往哪跳，先有细电须爬过去。
    for(let i=1;i<h.chain.length;i++) {
      const p=h.chain[i-1], q=h.chain[i];
      bolt(r,p.x,p.y-10,q.x,q.y-10,tick*.61+i*5+h.seed,1.1+1.1*k,(.16+.5*k)*(.4+.6*hash(tick*1.3+i)),{rough:1.3});
    }
    // 被选中的铜往上冒电须。
    const first=h.chain[0];
    for(const n of h.chain) for(let i=0;i<(n===first?5:2);i++) {
      const a=-PI/2+(i-2)*.36+(hash(tick+i*3)-.5)*.4, l=(34+58*k)*(.6+.6*hash(tick*.7+i)), x=n.x+Math.cos(a)*40, y=n.y-26+Math.sin(a)*18;
      bolt(r,x,y,x+Math.cos(a)*l,y+Math.sin(a)*l,tick*.9+i*11,1.2,(.35+.5*k)*(n===first?1:.6));
    }
  }
  for(const s of storm.strikes) {
    const a=pulse(t-s.at,calm);
    if(a<=0) continue;
    const seed=s.seed+(calm?0:Math.floor((t-s.at)*20))*4.1;
    if(s.from) bolt(r,s.from.x,s.from.y,s.nodes[0].x,s.nodes[0].y-8,seed,7.5*(s.glow??s.power),a,{thick:true,forks:4});
    else { const n=s.nodes[0]; bolt(r,n.x+(hash(s.seed)-.5)*90,n.y-430,n.x,n.y,seed,3.8,a,{forks:2,fade:true,soft:true}); }
    for(let i=1;i<s.nodes.length;i++) bolt(r,s.nodes[i-1].x,s.nodes[i-1].y-8,s.nodes[i].x,s.nodes[i].y-8,seed+i*9,6.2*s.power,a,{thick:true,forks:3});
  }
  for(const d of storm.drops) if(!d.done) {
    const k=clamp01((t-d.at)/d.warn);
    if(t<d.at) continue;
    // 每一道都先有一缕弱电找到落点，旁边有鼓就被扯弯过去。
    const x=mix(d.x,d.node.x,smooth(k*2)), y=mix(d.y,d.node.y,smooth(k*2)), top=(hash(d.seed)-.5)*90;
    bolt(r,d.x+top,y-250-90*(1-k),x,y,tick*.43+d.seed,1+1.5*k,(.25+.6*k)*(.5+.5*hash(tick+d.seed)),{fade:true,rough:1.1,soft:true});
    r.ground.push(r.atlas.get('boss-leigong-gleam'),x,y+6,0,.45+.45*k,.26+.24*k,0,0,.5*k,1,1,1,.25+.6*k);
  }
  // 停顿的一拍：电从天边和鼓面上往他头顶的云里爬，越聚越亮。
  if(b.pool>.02) for(let i=0;i<8;i++) {
    const d=drums.list[i], a=b.pool*(.35+.65*hash(tick*1.3+i*7)), top={x:g.x+(hash(i*5.1)-.5)*120,y:-6};
    const from=d ? {x:d.x,y:d.y-20} : {x:i%2 ? 930 : -30,y:40+hash(i*3.3)*330}, k=smooth(b.pool*1.2);
    bolt(r,from.x,from.y,mix(from.x,top.x,k),mix(from.y,top.y,k),tick*.5+i*13,1.2+2.6*b.pool,a*.85,{forks:2,rough:1.2});
  }
  const web=b.web;
  if(web) for(const [i,[p,q]] of web.links.entries()) {
    const lit=t<web.lit, build=clamp01((t-web.at)/1.2), a=lit ? calm ? .8 : .72+.28*hash(tick+i) : (.14+.22*build)*(.4+.6*hash(tick*1.1+i*3));
    bolt(r,p.x,p.y-8,q.x,q.y-8,tick*.31+i*17,lit?5.2:1.2,a,{thick:lit,forks:lit?3:0,rough:lit?.8:1.2});
  }
  // 带电的鼓凉下来之前，身上还爬着几缕。
  for(const d of drums.list) if(d.heat>.45 && t>d.struckAt+.1) for(let i=0;i<2;i++) {
    const a=hash(tick+i*5+d.seed)*TAU, e=a+1+hash(tick*.7+i);
    bolt(r,d.x+Math.cos(a)*66,d.y-8+Math.sin(a)*56,d.x+Math.cos(e)*66,d.y-8+Math.sin(e)*56,tick+i*7,1.1,Math.min(1,d.heat)*.7,{rough:1.6});
  }
  const live=Math.max(g.jolt,g.rage*.5,b.phase===4&&b.ready?.32:0);
  if(live>.12 && g.depth<.3) for(let i=0;i<3;i++) {
    if(hash(tick*.9+i*4)>.35+live) continue;
    const p=g.at((hash(tick+i)-.5)*380,-120+(hash(tick*1.7+i)-.5)*200), q=g.at((hash(tick*2.3+i)-.5)*380,-60+(hash(tick*.6+i*2)-.5)*220);
    bolt(r,p.x,p.y,q.x,q.y,tick+i*3.3,1.5,Math.min(1,.4+live),{rough:1.5});
  }
  // 锤头蓄着的电。
  for(const a of g.arms) if(a.hammer.mode!=='broken' && a.hammer.heat>.5 && g.depth<.3) {
    const h=a.hammer.head, k=Math.min(1,a.hammer.heat);
    for(let i=0;i<2;i++) { const q=hash(tick+i*9+a.side)*TAU, l=60+50*hash(tick*.8+i); bolt(r,h.x+Math.cos(q)*40,h.y+Math.sin(q)*34,h.x+Math.cos(q)*(40+l),h.y+Math.sin(q)*(34+l),tick*1.1+i*5,1.2,k*.7); }
  }
}

/** 胸鼓的裂口：从鼓心往外折着爬，缝里透光。 */
function cracks(m:Relief,b:LeigongBattle,l:Look) {
  const g=b.giant, art=m.atlas.get('boss-leigong-slip');
  if(g.crack<.05) return;
  const gone=l.t-b.broken;
  if(gone>0) {
    // 鼓面破了一个豁口，里头已经空了，只剩边上一圈余光。
    for(const [k,lit] of [[1.1,1],[1,0]] as const) {
      const glow=lit*(.25+1.1*Math.exp(-gone*.9));
      m.pose(0,0,0,1,lit?[.5,.35,.3]:[.05,.03,.08],l.alpha,0);
      m.grid(art,0,2,17,(u,v)=>{
        const i=Math.round(v*17)%17, a=(i+.5*hash(i+9))/17*TAU, d=u*k*(39+23*hash(i*1.7+3))*smooth(gone*6), p=g.at(Math.cos(a)*d,Math.sin(a)*d);
        m.point(.1,.05,p.x,p.y,116-lit*2,glow*1.3,glow*.8,glow*.35);
      });
    }
  }
  for(let i=0;i<7;i++) {
    const grow=clamp01(g.crack*2-i*.12);
    if(!grow) continue;
    const a=i*2.3+.6, reach=62*grow;
    for(const core of [0,1]) {
      m.pose(0,0,0,1,core?[.9,.8,.9]:[.02,.015,.04],l.alpha,0);
      m.grid(art,0,1,5,(u,v)=>{
        const n=Math.round(v*5), bend=n ? (hash(i*5+n)-.5)*20 : 0, side=(u*2-1)*(core?1.5:3.6)*(1-v*.85)*(.5+grow)+bend, d=v*reach, p=g.at(Math.cos(a)*d-Math.sin(a)*side,Math.sin(a)*d+Math.cos(a)*side);
        const hot=core*(.7+.4*Math.sin(l.t*7+i)+g.heat*.5);
        m.point(.1,.05,p.x,p.y,112+core*2,hot*1.1,hot*.75,hot*.9);
      });
    }
  }
}

function slips(m:Relief,b:LeigongBattle) {
  const art=m.atlas.get('boss-leigong-slip'), t=b.w.t;
  for(const s of b.slips) {
    const a=t-s.at;
    if(a<0||a>9) continue;
    // 先炸开，再像落叶一样左右荡着往下城飘。
    const e=(1-Math.exp(-2.1*a))/2.1, x=s.x+s.vx*e+Math.sin(a*1.6+s.seed)*34*Math.min(1,a), y=s.y+s.vy*e+34*a*a*.5*Math.min(1,a*.4)+44*a, flip=a*(2+s.seed*.25)+s.seed, roll=s.turn*.2*a+Math.sin(a*1.3+s.seed)*.5;
    const c=Math.cos(roll), n=Math.sin(roll), glow=.55*Math.exp(-a*.5)+.12;
    m.pose(0,0,0,1,PLAIN,Math.min(1,a*6)*(1-smooth((a-7)/2))*Math.min(1,b.opacity*1.4),0);
    m.grid(art,0,2,5,(u,v)=>{
      const px=(u-.5)*24*Math.cos(flip), py=(v-.5)*72, z=(u-.5)*24*Math.sin(flip)+9*Math.sin(v*PI+a*3);
      m.point(u,v,x+px*c-py*n,y+px*n+py*c,210+z,glow,glow*.72,glow*.25);
    });
  }
}

/** 断开的锤柄，翻着跟头掉进云里。 */
function scraps(m:Relief,b:LeigongBattle) {
  const art=m.atlas.get('boss-leigong-hammer');
  for(const s of b.scraps) {
    const a=b.w.t-s.at, c=Math.cos(s.angle), n=Math.sin(s.angle), long=[88,70,58][s.side];
    m.pose(0,0,0,1,PLAIN,1-smooth((a-.9)/.6),Math.max(0,.4-a));
    m.grid(art,0,4,4,(u,v)=>{
      const px=(v-.5)*long, py=(u-.5)*34, jag=(v===0||v===1) ? (Math.round(u*4)%2?6:-5) : 0;
      m.point(.453+(u-.5)*.19,.13+s.side*.17+v*.15,s.x+(px+jag)*c-py*n,s.y+(px+jag)*n+py*c,200+Math.sqrt(Math.max(0,1-(2*u-1)**2))*11,v===0||v===1?.5:0,v===0||v===1?.2:0,0);
    });
  }
}

/** 抡过去的拖影：锤头走过的面，前浓后淡。 */
function smear(r:Renderer,h:Hammer,t:number) {
  const q=h.trail, n=q.length;
  if(n<4) return;
  const pts=new Float32Array(n*2), wide=new Float32Array(n);
  let far=0;
  for(let i=0;i<n;i++) {
    pts[i*2]=q[i].x; pts[i*2+1]=q[i].y;
    if(i) far+=Math.hypot(q[i].x-q[i-1].x,q[i].y-q[i-1].y);
    wide[i]=58*(i/(n-1))**1.3*(1+Math.max(0,q[i].z)/640);
  }
  const speed=far/Math.max(.02,t-q[0].t);
  const k=clamp01((speed-620)/900);
  if(k<=0) return;
  r.ribbonMid.strip(pts,wide,RS.Glow,.62,.4,1.05,.5*k);
  r.ribbonMid.strip(pts,wide.map(v=>v*.5),RS.Glow,1.5,.85,.35,.55*k);
}

// ------------------------------------------------------------ 总装

export function drawLeigong(r:Renderer,b:LeigongBattle,calm:boolean) {
  const {w,giant:g,drums,storm}=b, t=w.t, m=r.relief, motion=calm ? .3 : 1;
  const lamps:ArenaLamp[]=[], add=(x:number,y:number,radius:number,power:number,c:readonly [number,number,number])=>{ if(power>.02) lamps.push({x,y,radius,color:[c[0]*power,c[1]*power,c[2]*power]}); };
  const f=b.flash.power, soft=calm ? .5 : 1;
  add(b.flash.x,b.flash.y,900,f,[1.05,.95,1.75]);
  for(const s of storm.strikes) { const n=s.nodes[s.nodes.length-1]; if(lamps.length<5) add(n.x,n.y,430,pulse(t-s.at,calm)*soft*.9*(s.glow??s.power),[1.3,1.1,2.3]); }
  for(const h of storm.hunts) if(lamps.length<6) add(h.tx,h.ty,250,.25+.45*clamp01((t-h.at)/h.dur),[.7,.55,1.5]);
  for(const d of drums.list) if(lamps.length<7) add(d.x,d.y,240,Math.min(1,d.heat)*.75,[.75,.55,1.4]);
  if(g.depth<.5) add(g.x,g.y+30,420,.22+.4*Math.min(1.5,g.heat),[.6,.42,1.15]);
  // 喊声震得远山和云一颤一颤，一秒出头才稳住。
  const since=t-b.quake.at, tremor=b.quake.power*Math.exp(-since*2.6)*(calm ? 0 : 1);
  const dark=b.gloom, amb=mix(.86,.4,dark);
  r.arena={image:SKY,t,opacity:smooth(b.opacity),scroll:t*26,shiftX:(g.x-450)*.05+17*tremor*Math.sin(since*47),shiftY:13*tremor*Math.sin(since*61+1),
    ambient:[amb*.9,amb*.88,mix(.98,.6,dark)],billow:calm?10:26+34*Math.abs(g.part)+70*tremor,fog:.34+.16*dark,fogColor:[.5,.47,.66],windX:14+30*dark,windY:18,
    lamps,blockers:[...drums.list.filter(d=>!d.held).map(d=>({x:d.x,y:d.y,r:52})),...(g.depth<.4?[{x:g.x,y:g.y-20,r:150}]:[])],
    rings:b.waves.map(v=>({x:v.x,y:v.y,r:40+430*(t-v.at),power:v.power*(1-smooth((t-v.at)/1.4))}))};

  // 身体和鼓落在云上的影子。
  const shade=r.atlas.get('boss-leigong-shade'), show=smooth(b.opacity);
  for(const d of drums.list) { const k=1+d.z/260, a=smooth((t-d.bornAt)/.6)*show; r.ground.push(shade,d.x+10,d.y+42+d.z*.3,0,1.28*k,.86*k,0,0,0,1,1,1,.62*a/k); }
  if(b.shade) { const k=b.shade.k; r.ground.push(shade,b.shade.x,b.shade.y+16,0,2.5-1.1*k,1.8-.8*k,0,0,0,1,1,1,.35+.6*k); }
  for(const a of g.arms) if(a.hammer.mode==='fly') { const h=a.hammer.head; r.ground.push(shade,h.x+18,h.y+70,0,1.3,.9,0,0,0,1,1,1,.6); }

  const deep=g.depth, look:Look={t,motion,haze:deep*1.6,alpha:show*(1-smooth((deep-.55)/.45)*.94),tint:[1-.72*deep,1-.7*deep,1-.55*deep]};
  // 沉在云下的只剩一个影子，雷亮起来才看得清轮廓。
  if(deep>.5) look.alpha=show*mix(1,.04+.8*Math.min(1,f),smooth((deep-.5)/.4));
  const body=look.alpha>.03;
  // 只在劈实的头两下照亮他，之后甲片的暗处要立刻回来。
  const lit=smooth((f-.42)/.5)*.55;
  if(lit>.02) m.illuminate(b.flash.x,b.flash.y,620,lit,1.05,.95,1.9);
  for(const h of storm.hunts) m.spill(h.tx,h.ty,300,.3+.4*clamp01((t-h.at)/h.dur),.5,.4,1.2);
  m.volume(()=>{
    m.focus(g.x,g.y+120,1-.36*deep);
    if(body) {
      torso(m,b,look);
      for(const a of g.arms) arm(m,b,a,look);
      cracks(m,b,look);
    }
    m.focus(0,0,1);
    const risen=1-smooth((deep-.45)/.5);
    if(show*risen>.02) waist(m,b,{...look,alpha:show*risen});
    // 刚被腿推开的云，滚着往两边去。
    for(const [i,q] of b.swells.entries()) {
      const k=(t-q.at)/1.3, e=1-(1-k)**2, size=.7+.5*q.power;
      cloud(m,q.x+q.dir*(40+230*e*(.6+.6*q.power)),q.y+34*e,113+i*.6,(170+190*e)*size*q.dir,(74+66*e)*size,show*.9*smooth(k*8)*(1-smooth((k-.35)/.65)),[1,.99,1.02],i*1.9,t);
    }
    const flat:Look={...look,haze:0,alpha:show,tint:[1,1,1]};
    for(const d of [...drums.list].sort((p,q)=>p.y-q.y)) drum(m,b,d,flat);
    m.focus(g.x,g.y+120,1-.36*deep);
    if(body) for(const a of g.arms) if(a.hammer.mode!=='broken') hammer(m,a.hammer,look,t);
    m.focus(0,0,1);
    // 卡住的锤头被云没过去，只剩柄露在外面。
    for(const a of g.arms) if(a.hammer.mode==='stuck') {
      const h=a.hammer.head;
for(const [i,[ox,oy,w]] of ([[-34,14,250],[40,30,270],[0,56,230]] as const).entries()) cloud(m,h.x+ox,h.y+oy+Math.sin(t*1.7+i)*3,a.hammer.grip.z+150+i*4,w*(i===1?-1:1),w*.42,show,[.97,.96,1],i*2.3+a.side,t);
    }
    scraps(m,b);
    slips(m,b);
  });
  for(const a of g.arms) if(a.hammer.mode==='held'||a.hammer.mode==='fly') smear(r,a.hammer,t);
  lightning(r,b,calm);
}

/** 近处飘过的薄云，压在画面底边，让人觉得自己也在云里飞。 */
export function drawNearCloud(r:Renderer,b:LeigongBattle,calm:boolean) {
  const art=r.atlas.get('boss-leigong-cloud'), t=b.w.t, a=smooth(b.opacity)*.3;
  for(let i=0;i<4;i++) {
    const x=((i*350+t*(calm?8:26)*(1+i*.2))%1400)-250;
    r.top.push(art,x,1196+12*Math.sin(t*.5+i),0,1.25,1.1,0,0,0,1,1,1,a);
  }
}

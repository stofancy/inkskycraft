// 鲲在场上的一切：身体、城、钉子、炮、碎楼、甩链。每帧落位和判定都在这里，招式在 boss-kun.ts。
import type { Co, G } from '../game/api';
import type { Enemy, EnemyDef } from '../game/enemy';
import type { World } from '../game/world';
import type { Renderer } from '../gl/renderer';
import type { BulletStyle } from '../game/bullets';
import { PK } from '../gl/particles';
import { drawKun, drawKunFront } from './boss-kun-draw';
import { Glide, PI, TAU, clamp01, mix, shareHealth, slam, smooth, turn, type BossActor } from './boss-kit';
import { KunRig, SEA, project, sunk, type Pose } from './boss-kun-rig';
import { Hooks, Nail, pin } from './boss-kun-chain';
import { BossScore } from './boss-score';

const part=(sprite:string,radius:number):EnemyDef=>({sprite,hp:1,radius,noCollide:true,score:0});
const pan=(x:number)=>Math.max(-.8,Math.min(.8,(x-450)/620));

/** 三块天城压在背上的位置和大小。 */
export const CITIES=[{s:.445,k:1},{s:.615,k:.72},{s:.755,k:.46}] as const;
export const CITY_W=170, CITY_H=200;

export interface Gun {
  part:Enemy; city:number; a:number; b:number; h:number; heavy:boolean;
  hp:number; x:number; y:number; z:number; k:number; angle:number;
  /** 炮口亮不亮，和炮管往回缩了多少。 */
  charge:number; kick:number; brokenAt:number;
}
/** 重炮打出来的炮弹。先看见影子落在哪，再看见它砸下来。 */
export interface Shell { x0:number; y0:number; x:number; y:number; at:number; sec:number }
/** 被吸起来的碎楼。 */
export interface House {
  x:number; y:number; vx:number; vy:number; angle:number; spin:number; size:number; seed:number; bornAt:number;
  /** 一笔送出去了，往嘴里飞。 */
  sent?:number; spat?:boolean; goneAt:number;
}
/** 断链子甩起来的样子：一头在城上，一头拖着拔下来的钉子。 */
export interface Flail { nail:Nail; x:number; y:number; angle:number; was:number; len:number; hot:boolean }

export class KunFight implements BossActor {
  ready=false;
  readonly w:World;
  readonly rig=new KunRig();
  readonly nails:Nail[];
  readonly guns:Gun[];
  readonly shells:Shell[]=[];
  readonly houses:House[]=[];
  readonly flails:Flail[]=[];
  readonly rings:{x:number;y:number;r:number;power:number;v:number}[]=[];
  readonly hooks:Hooks;
  pose:Pose={x:450,y:300,z:-1100,yaw:0,pitch:.3,roll:0,curl:0,arch:.2,size:1.8,flap:.12,jaw:0};
  private goal:Pose={...this.pose};
  private readonly gl=[new Glide(8),new Glide(8),new Glide(9),new Glide(8),new Glide(6),new Glide(9)];
  /** 身体此刻压在我们这个高度，碰到就伤人。 */
  solid=false;
  /** 右侧往下沉记 1，左侧往下沉记 -1。沉下去的那一侧链子松。 */
  loosenSide=0;
  /** 只松这一排的链子，-1 是不分排。贴着背飞时用，免得一次翻身垂下来好几条。 */
  loosenRow=-1;
  /** 缓不过来的时候，城和钉子都更好打。 */
  openUntil=0;
  /** 身上的星纹亮不亮。拔掉一颗钉就亮一次。 */
  relief=0;
  /** 少了一颗钉，身子往上一浮。 */
  buoy=0; private buoyV=0;
  pain=0;
  /** 口里的吸力，-1 是往外吐。 */
  suck=0;
  throat=0;
  scroll=0; flow=60;
  dusk=0; fog=.25; billow=9;
  /** 胸鳍往上抬多少。 */
  finLift=0;
  /** 正贴着它的背飞，影子落得上去。 */
  onBack=0;
  /** 开场那条垂进云里的铁链。 */
  tether?:Nail; tetherPulled=false;
  show=1;
  /** 化鹏走到哪一步，-1 是还没开始。 */
  /** 三块城从背上滑下去多少，1 是掉进云里看不见了。 */
  readonly shed=[0,0,0];
  morph=-1; decreeAt=Infinity;
  /** 新翅膀扇下去多少，正数往下。 */
  wingBeat=0;
  mouth={x:450,y:300,r:120};
  pops=0; chokes=0;
  private readonly seen=new WeakSet<object>();
  tide=0;

  readonly score:BossScore;
  constructor(readonly g:G, readonly body:Enemy) {
    this.score=new BossScore(g as World,'boss-kun','kun');
    const w=this.w=g as unknown as World;
    body.data.staged=true;
    body.data.actor=this;
    for(const id of ['kun','peng']) w.r.pictures.load('art/bosses/ch3/'+id+'/arena.webp');
    this.nails=[
      new Nail(.225,-.38,0,-1), new Nail(.225,.38,0,1),
      new Nail(.485,-.52,1,-1), new Nail(.485,.52,1,1),
      new Nail(.655,-.62,2,-1), new Nail(.655,.62,2,1),
      new Nail(.243,0,0,0,1.2),
    ];
    this.nails[6].twin={x:0,y:0,z:0};
    for(const n of this.nails) {
      const p=n.part=g.attach(body,part('boss-kun-nail',15*n.size),[0,0],{followRot:false});
      p.data.staged=true; p.data.contentRole='part';
    }
    const gun=(city:number,a:number,b:number,h:number,heavy:boolean):Gun=>{
      const p=g.attach(body,part('boss-kun-gun',heavy?17:12),[0,0],{followRot:false});
      p.data.staged=true; p.data.contentRole='part';
      return {part:p,city,a,b,h,heavy,hp:heavy?420:190,x:0,y:0,z:0,k:1,angle:PI/2,charge:0,kick:0,brokenAt:Infinity};
    };
    this.guns=[gun(0,0,-16,26,true),gun(0,-54,-12,46,false),gun(0,54,-12,46,false),
      gun(1,0,-16,26,true),gun(1,-54,-12,46,false),gun(1,54,-12,46,false),gun(2,0,-16,30,false)];
    const parts=[body,...this.nails.map(n=>n.part!),...this.guns.map(n=>n.part)];
    shareHealth(w,body,parts,p=>{
      const open=w.t<this.openUntil?1.55:1;
      if(p===body) return .5*open;
      const n=this.nails.find(q=>q.part===p);
      if(n) return n.out?0:(this.able(n)?1.35:.72)*open;
      return .85*open;
    });
    // 炮自己也有寿命，打哑了这一场都不再响。
    for(const q of this.guns) {
      const pay=q.part.data.applyDamage;
      q.part.data.applyDamage=(amount:number,...rest:unknown[])=>{
        const paid=pay(amount,...rest);
        if((q.hp-=amount*.85)<=0 && q.brokenAt===Infinity) this.silence(q);
        return paid;
      };
    }
    this.hooks=new Hooks(w,{
      pop:(n,dx,dy)=>this.pop(n,dx,dy),
      caught:n=>{ w.brush.landed(); w.sfx('boss:hinge',{vol:.5,pan:pan(n.a.x)}); },
      stuck:n=>{
        n.twang=0;
        w.fx.burst(n.a.x,n.a.y,14,260,[2,1.2,.4],.3);
        w.sfx('boss:bronze',{vol:.75,pan:pan(n.a.x)});
        w.fx.shake(.08);
      },
    });
  }

  private *live():Co {
    const {w}=this;
    for(;;) {
      const dt=w.dt;
      if(dt>0) this.tick(dt);
      yield;
    }
  }
  start() { this.body.run(this.live()); }

  // ------------------------------------------------------------ 每帧

  /** 招式每帧给目标姿势，没提到的保持原样。 */
  aim(p:Partial<Pose>) { Object.assign(this.goal,p); }
  cut() { for(const q of this.gl) q.cut(); }
  /** 直接摆好，不走过渡。只在它藏在云底、谁也看不见时用。 */
  place(p:Partial<Pose>) {
    Object.assign(this.goal,p);
    const {goal:q,gl}=this;
    gl[0].place(q.x,q.y); gl[1].place(q.z,q.pitch*400); gl[2].place(q.yaw*400,q.roll*400);
    gl[3].place(q.curl*400,q.arch*400); gl[4].place(q.size*400,q.flap*400); gl[5].place(q.jaw*400,0);
    this.settle();
  }
  private settle() {
    const {pose:p,gl}=this;
    p.x=gl[0].x; p.y=gl[0].y; p.z=gl[1].x; p.pitch=gl[1].y/400; p.yaw=gl[2].x/400; p.roll=gl[2].y/400;
    p.curl=gl[3].x/400; p.arch=gl[3].y/400; p.size=gl[4].x/400; p.flap=gl[4].y/400; p.jaw=clamp01(gl[5].x/400);
  }

  private tick(dt:number) {
    const {w,goal:q,gl,pose:p,rig}=this, t=w.t;
    gl[0].to(q.x,q.y,dt); gl[1].to(q.z,q.pitch*400,dt); gl[2].to(q.yaw*400,q.roll*400,dt);
    gl[3].to(q.curl*400,q.arch*400,dt); gl[4].to(q.size*400,q.flap*400,dt); gl[5].to(q.jaw*400,0,dt);
    this.settle();
    this.buoyV+=(-this.buoy*30-this.buoyV*3.6)*dt; this.buoy+=this.buoyV*dt;
    p.z+=this.buoy*130; p.pitch-=this.buoy*.1; p.flap+=Math.abs(this.buoy)*.22;
    this.pain*=Math.exp(-dt*2.2);
    this.relief*=Math.exp(-dt*.55);
    if(this.pain>.02) { p.roll+=.05*this.pain*Math.sin(t*37); p.curl+=.05*this.pain*Math.sin(t*29); }
    rig.beat+=dt*(1.7+Math.abs(gl[0].vy)*.003);
    rig.build(p,t);
    this.scroll+=this.flow*dt;
    this.pin(dt);
    this.hooks.update(this.tether?[this.tether]:this.nails,n=>this.able(n));
    this.pace();
    this.fire(dt);
    this.fall();
    this.carry(dt);
    this.lash();
    for(const r of this.rings) { r.r+=r.v*dt; r.v*=Math.exp(-dt*.7); r.power*=Math.exp(-dt*1.35); }
    for(let i=this.rings.length;i--;) if(this.rings[i].power<.04) this.rings.splice(i,1);
    if(this.solid) this.bump();
    this.wake(dt);
  }

  private brushAt={n:0,t:0};
  /** 停住笔不动，慢动作就收回去。真在运笔时才慢。 */
  private pace() {
    const {w,body}=this, b=w.brush, base=[.25,.32,.42,.52,.52][body.data.phase]??.3, now=w.real;
    if(!b.active) { this.brushAt.n=0; body.data.brushPace=base; return; }
    if(b.pts.length!==this.brushAt.n) this.brushAt={n:b.pts.length,t:now};
    body.data.brushPace=mix(base,1,smooth((now-this.brushAt.t-.35)/.45));
  }

  /** 城板在背上往低的一侧滑，拔掉的钉子越多，翘得越厉害。 */
  plateOf(i:number) {
    const {rig,pose:p,w}=this, c=CITIES[i], left=this.nails[i*2], right=this.nails[i*2+1];
    const lean=(left.out?-1:0)+(right.out?1:0), both=left.out&&right.out?1:0;
    const k=p.size*c.k;
    const out=this.shed[i], way=i%2?1:-1, at=rig.plate(c.s,(p.roll*10+lean*5)*k,(7+5*both+2.5*Math.abs(lean)*(1+Math.sin(w.t*2.3+i)))*k,lean*.07+both*.05*Math.sin(w.t*1.7+i)+way*out*out*.9);
    if(out<=0) return at;
    // 先贴着背往一边滑，过了身侧再往云里掉。
    const slide=way*(120*out+430*out*out)*p.size, drop=-1150*Math.max(0,out-.3)**1.6;
    return (a:number,b:number,h:number)=>{ const q=at(a,b,h); return {...q,x:q.x+slide,y:q.y+90*out*out,z:q.z+drop}; };
  }

  /** 钉子、铁链、炮和受击点都按这一帧的脊柱重新落位。 */
  private pin(dt:number) {
    const {rig,pose:p,body,w,nails,guns}=this, size=p.size;
    const plates=CITIES.map((_,i)=>this.plateOf(i));
    const show=(e:Enemy,on:boolean)=>{ e.data.decorative=!on; e.invulnerable=!on; };
    // 本体的受击点落在画面里最靠中间的那块城上。
    let best=0, score=1e9;
    const cores=plates.map((f,i)=>{
      const c=project(f(0,0,20*size*CITIES[i].k)), d=Math.abs(c.y-420)-(i?0:140)+(c.y<20?900:0);
      if(d<score) { score=d; best=i; }
      return c;
    });
    const core=cores[best], f=plates[best], ck=CITIES[best].k*size;
    const top=project(f(0,CITY_H/2*ck,0)), low=project(f(0,-CITY_H/2*ck,0));
    body.x=core.x; body.y=core.y; body.angle=0;
    body.scaleX=ck*core.k; body.scaleY=Math.max(.12*ck,Math.abs(low.y-top.y)/CITY_H);
    const above=sunk(core.z)<.5 && core.y>-60 && core.y<1230 && this.ready && this.morph<0;
    show(body,above);
    const local=(e:Enemy,x:number,y:number,k:number)=>{
      e.offX=(x-body.x)/body.scaleX; e.offY=(y-body.y)/body.scaleY;
      e.x=x; e.y=y; e.scaleX=e.scaleY=k;
    };
    const kick=-this.gl[0].vx*.012-this.gl[2].vy*.004;
    for(const n of nails) {
      const v=rig.skin(n.s,n.q), j=rig.at(n.s);
      // 钉子斜着扎，露出来的一头总偏向尾巴，跟城楼的朝向一致。
      const bulge=n.pull*16*size;
      const at={x:v.x+v.nx*bulge,y:v.y+v.ny*bulge,z:v.z+v.nz*bulge};
      n.scale=size*pin(n.root,at)*n.size;
      const lean={x:at.x+(v.nx*.55-j.fx*.85)*60*size,y:at.y+(v.ny*.55-j.fy*.85)*60*size,z:at.z+(v.nz*.55-j.fz*.85)*60*size};
      const e=project(lean); let ax=e.x-n.root.x, ay=e.y-n.root.y;
      const l=Math.hypot(ax,ay)||1; ax/=l; ay/=l;
      const pull=Math.max(0,n.pull);
      ax+=n.pullX*pull*.9; ay+=n.pullY*pull*.9;
      const m=Math.hypot(ax,ay)||1;
      n.axis.x=ax/m; n.axis.y=ay/m;
      const rise=this.riseOf(n);
      n.a.x=n.root.x+n.axis.x*rise*n.scale; n.a.y=n.root.y+n.axis.y*rise*n.scale; n.a.z=n.root.z+30*size;
      const side=n.side||0, post=plates[n.station], ck2=CITIES[n.station].k*size;
      pin(n.b,post((side||-1)*CITY_W*.42*ck2,-CITY_H*.36*ck2,16*ck2));
      if(n.twin) pin(n.twin,post(CITY_W*.42*ck2,-CITY_H*.36*ck2,16*ck2));
      const free=this.able(n) && !n.cracked;
      n.slack+=((n.out?1:free?1:n.cracked?.75:0)-n.slack)*(1-Math.exp(-dt*9));
      n.step(dt,kick*n.side*9+Math.sin(w.t*2.1+n.s*20)*.5);
      if(n.part) {
        local(n.part,n.root.x+n.axis.x*17*n.scale,n.root.y+n.axis.y*17*n.scale,n.scale);
        show(n.part,this.ready && !n.out && this.morph<0 && sunk(at.z)<.4 && n.part.y>-10 && n.part.y<1190);
      }
    }
    for(const q of guns) {
      const ck3=CITIES[q.city].k*size, at=project(plates[q.city](q.a*ck3,q.b*ck3,q.h*ck3));
      q.x=at.x; q.y=at.y; q.z=at.z; q.k=at.k*ck3;
      q.kick*=Math.exp(-dt*7);
      local(q.part,q.x,q.y,q.k);
      show(q.part,this.ready && this.morph<0 && q.brokenAt===Infinity && sunk(at.z)<.4 && at.y>-20 && at.y<1180);
    }
    const j=rig.at(.2), m=project({x:j.x+j.ux*j.rz*.4,y:j.y+j.uy*j.rz*.4,z:j.z+j.uz*j.rz*.4});
    this.mouth.x=m.x; this.mouth.y=m.y+20*size*m.k; this.mouth.r=j.rx*m.k*.72;
  }

  /** 钉环离皮肤多远（单位跟贴图走）。拔出来一截就多露一截。 */
  riseOf(n:Nail) { return 47+22*Math.max(n.loose*.45,Math.max(0,n.pull)); }

  able(n:Nail) {
    if(n===this.tether) return true;
    if(n.out) return false;
    if(n.cracked) return true;
    if(n.side===0) return this.crownLoose;
    return this.loosenSide!==0 && n.side===this.loosenSide && (this.loosenRow<0 || n.station===this.loosenRow);
  }
  /** 最后那颗大钉，要等它撞懵了、两边链子都软下来才拔得动。 */
  crownLoose=false;
  crownStep=0;

  // ------------------------------------------------------------ 拔钉

  private pop(n:Nail,dx:number,dy:number) {
    const {w,body}=this;
    if(n===this.tether) { this.tetherPulled=true; return; }
    if(n.side===0 && ++this.crownStep<3) {
      // 大钉一回只起一截。
      this.crownLoose=false;
      n.loose=this.crownStep*.33; n.pull=1.2; n.twang=0;
      this.hurtBody(.3,'拔大钉');
      this.pain=1; this.relief=Math.max(this.relief,.7);
      slam(w,n.a.x,n.a.y,.6,{dirX:dx,dirY:dy,sound:'boss:bronze'});
      w.sfx('boss:cry_kun',{vol:.7,pan:pan(n.a.x)});
      this.openUntil=w.t+1.6;
      return;
    }
    this.pull(n,dx,dy);
    this.pops++;
    this.hurtBody(n.side===0?1:[0,.23,.2,.16,.2][body.data.phase]??.2,'拔钉');
    body.data.phase>=2 && w.clearBullets(true);
  }

  /** 钉子离开身体。伤口里的光漫开，它松一大口气。 */
  pull(n:Nail,dx:number,dy:number) {
    const {w}=this;
    n.outAt=w.t; n.pull=0;
    n.fly={x:n.root.x,y:n.root.y,vx:dx*520,vy:dy*520-160,angle:Math.atan2(n.axis.x,-n.axis.y),spin:(dx>0?1:-1)*(5+3*Math.abs(dy))};
    this.relief=1.3; this.pain=.35; this.buoyV=7.5;
    this.openUntil=w.t+2.6;
    slam(w,n.root.x,n.root.y,.7,{dirX:dx,dirY:dy,color:[1.6,1.2,.5],sound:'boss:bronze'});
    w.sfx('boss:hinge',{pan:pan(n.root.x)});
    w.sfx('boss:cry_kun',{vol:.55,pan:pan(n.root.x)});
    for(let i=0;i<34;i++) {
      const a=i*2.399, v=60+i*7;
      w.r.partHigh.emitRaw(n.root.x,n.root.y,Math.cos(a)*v,Math.sin(a)*v-40,1.3,1.6,-30,5,1,0,0,.6,1.9,2,1,.2,.6,1.2,PK.Dot);
    }
    w.player.ink=Math.min(1,w.player.ink+.22);
  }
  hurtBody(k:number,label:string) {
    const {w,body}=this, amount=Math.min(body.hp,body.maxHp*k);
    w.journal.hit('counter',amount);
    w.journal.event(label);
    body.hp=Math.max(0,body.hp-amount);
  }

  private silence(q:Gun) {
    const {w}=this;
    q.brokenAt=w.t; q.charge=0;
    w.fx.explosion(q.x,q.y,'m','fire');
    w.sfx('explode_m',{pan:pan(q.x)});
    w.sfx('boss_part',{pan:pan(q.x)});
    w.journal.event(q.heavy?'重炮打哑':'城炮打哑');
  }

  // ------------------------------------------------------------ 炮弹、碎楼、甩链

  private fall() {
    const {w,shells}=this, p=w.player;
    for(let i=shells.length;i--;) {
      const s=shells[i], k=(w.t-s.at)/s.sec;
      if(k<1) continue;
      shells.splice(i,1);
      w.fx.explosion(s.x,s.y,'l','fire');
      slam(w,s.x,s.y,.55,{color:[2,1,.35]});
      if(p.alive && Math.hypot(p.x-s.x,p.y-s.y)<82) w.sweepHit(this.body,p.x,p.y,82);
      for(let j=0;j<12;j++) this.shoot(s.x,s.y,j*TAU/12+.2,125,{shape:'big',color:'red',size:11});
      let hit=false;
      for(const n of this.nails) if(!n.out && !n.cracked && n.side!==0 && Math.min(Math.hypot(n.a.x-s.x,n.a.y-s.y),Math.hypot(n.root.x-s.x,n.root.y-s.y))<128) {
        n.cracked=true; n.twang=0; n.loose=Math.max(n.loose,.5);
        hit=true;
        w.journal.event('骗炮轰锁');
        w.fx.burst(n.a.x,n.a.y,40,420,[2.2,1.3,.4],.6);
        w.sfx('boss:bronze',{pan:pan(n.a.x)});
      }
      // 炮弹砸在它背上，它也疼。
      this.pain=Math.max(this.pain,hit?.9:.6);
      w.sfx('boss:cry_kun',{vol:.4,pan:pan(s.x)});
    }
  }

  shoot(x:number,y:number,angle:number,speed:number,style:BulletStyle={}) {
    return this.w.shoot(x,y,angle,speed,style);
  }

  private fire(dt:number) {
    const {w}=this, p=w.player;
    for(const q of this.guns) if(q.brokenAt===Infinity) q.angle+=turn(q.angle,Math.atan2(p.y-q.y,p.x-q.x))*(1-Math.exp(-dt*(q.charge>.72?0:5)));
  }

  /** 碎楼跟着气流走，转着往嘴里去。一笔划过去就把它送进去。 */
  private carry(dt:number) {
    const {w,houses,mouth:m}=this, p=w.player;
    const pts=w.brush.released;
    if(!this.seen.has(pts)) {
      this.seen.add(pts);
      if(pts.length>=4) this.send(pts);
    }
    for(let i=houses.length;i--;) {
      const h=houses[i], dx=m.x-h.x, dy=m.y-h.y, d=Math.hypot(dx,dy)||1;
      h.angle+=h.spin*dt;
      if(h.goneAt<Infinity) { if(w.t-h.goneAt>.7) houses.splice(i,1); continue; }
      if(h.sent!==undefined) {
        const v=Math.min(1250,620+(w.t-h.sent)*1500), k=1-Math.exp(-dt*(5+9*(w.t-h.sent)));
        h.vx+=(dx/d*v-h.vx)*k; h.vy+=(dy/d*v-h.vy)*k;
        if(d<this.mouth.r*.6) { h.goneAt=w.t; this.gulp(h); continue; }
      } else if(h.spat) {
        h.vy+=160*dt;
      } else {
        // 太沉，自己吸不进去，只能打着转往上挪。
        const pull=Math.max(0,this.suck);
        h.vx+=(dx/d*46*pull+Math.cos(w.t*.9+h.seed)*30-h.vx)*dt*1.4;
        h.vy+=((h.y>560?-150:-26)*pull+Math.sin(w.t*1.1+h.seed)*18-h.vy)*dt*1.6;
      }
      h.x+=h.vx*dt; h.y+=h.vy*dt;
      if(p.alive && h.sent===undefined && Math.hypot(p.x-h.x,p.y-h.y)<46*h.size) w.sweepHit(this.body,p.x,p.y,46*h.size);
      if(h.y>1340 || h.x<-200 || h.x>1100) houses.splice(i,1);
    }
  }
  private send(pts:readonly number[]) {
    const {w,mouth:m}=this, n=pts.length;
    let best:House|undefined, near=92;
    for(const h of this.houses) if(h.sent===undefined && !h.spat && h.goneAt===Infinity) for(let i=2;i<n;i+=2) {
      const ax=pts[i-2], ay=pts[i-1], ex=pts[i]-ax, ey=pts[i+1]-ay, u=clamp01(((h.x-ax)*ex+(h.y-ay)*ey)/(ex*ex+ey*ey||1));
      const d=Math.hypot(h.x-ax-ex*u,h.y-ay-ey*u);
      if(d<near) { near=d; best=h; }
    }
    if(!best) return;
    const dx=pts[n-2]-pts[0], dy=pts[n-1]-pts[1], l=Math.hypot(dx,dy)||1, mx=m.x-best.x, my=m.y-best.y, ml=Math.hypot(mx,my)||1;
    if(l<36) return;
    w.brush.landed();
    const at=(dx*mx+dy*my)/(l*ml);
    best.vx=dx/l*760; best.vy=dy/l*760; best.spin*=3;
    w.sfx('boss:wave',{vol:.7,pan:pan(best.x)});
    w.journal.event('推楼');
    // 朝着嘴的大方向推就会被吸进去，推歪了就飞出去。
    if(at>.45) best.sent=w.t; else best.spat=true;
  }
  private gulp(h:House) {
    const {w}=this;
    this.chokes++;
    w.sfx('boss:jaws',{pan:pan(h.x)});
    this.choked=w.t;
  }
  /** 上一次喊着吸气的时刻。 */
  roared=-Infinity;
  /** 上一次噎住的时刻，吸海的招式看它收场。 */
  choked=-9;

  /** 拔掉钉子的那头链子还拴在城上，它一甩身，链子就抡起来。 */
  private lash() {
    const {w,flails}=this, p=w.player;
    for(const f of flails) {
      f.x=f.nail.b.x; f.y=f.nail.b.y;
      if(f.hot && p.alive) {
        // 上一帧到这一帧之间补足步子。
        const steps=Math.max(1,Math.ceil(Math.abs(f.angle-f.was)*f.len/34));
        for(let i=1;i<=steps;i++) {
          const a=mix(f.was,f.angle,i/steps), ux=Math.cos(a), uy=Math.sin(a);
          const l=clamp01(((p.x-f.x)*ux+(p.y-f.y)*uy)/f.len), d=Math.hypot(p.x-f.x-ux*f.len*l,p.y-f.y-uy*f.len*l);
          if(l>.12 && d<(l>.93?44:17)) { w.sweepHit(this.body,p.x,p.y,30); break; }
        }
      }
      f.was=f.angle;
    }
  }

  /** 身体压到我们这个高度时，按截面圆判。 */
  private bump() {
    const {w,rig}=this, p=w.player;
    if(!p.alive || p.invuln>0) return;
    for(let i=1;i<=22;i++) {
      const s=i/23, j=rig.at(s);
      if(j.z<-190) continue;
      const c=project(j), flat=s>.82;
      const r=j.rx*c.k*(flat?.3:.74);
      if(!flat) { if(Math.hypot(p.x-c.x,p.y-c.y)<r) { w.sweepHit(this.body,p.x,p.y,r); return; } continue; }
      // 尾鳍是一片横板，沿宽度排几个圆。
      for(let k=-3;k<=3;k++) {
        const q=project({x:j.x+j.nx*j.rx*k*.29,y:j.y+j.ny*j.rx*k*.29,z:j.z+j.nz*j.rx*k*.29});
        if(q.z>-190 && Math.hypot(p.x-q.x,p.y-q.y)<44*q.k) { w.sweepHit(this.body,p.x,p.y,44); return; }
      }
    }
  }

  /** 身子穿过云面的地方一路翻白。 */
  private wake(dt:number) {
    const {w,rig}=this;
    if((this.tide+=dt)<.05) return;
    this.tide=0;
    const rng=w.fx.rng;
    for(let i=2;i<40;i++) {
      const a=rig.joints[i], b=rig.joints[i+1];
      if((a.z-SEA)*(b.z-SEA)>0) continue;
      for(const side of [-1,1]) for(let k=0;k<2;k++) {
        const c=project({x:a.x+a.nx*a.rx*side*rng.range(.7,1.1),y:a.y+a.ny*a.rx*side,z:SEA});
        if(c.y<-80||c.y>1250) continue;
        w.r.partLow.emitRaw(c.x,c.y,side*rng.range(20,110)*a.nx,rng.range(-60,30),rng.range(.7,1.4),1.1,-8,rng.range(16,30),rng.range(44,70),rng.range(0,6),rng.range(-.4,.4),
          .62,.72,.78,.34,.8,.86,.9,PK.SmokeShape);
      }
    }
  }

  ring(x:number,y:number,power=1,v=420) {
    if(this.rings.length>7) this.rings.shift();
    this.rings.push({x,y,r:30,power,v});
  }
  /** 云海炸开。 */
  splash(x:number,y:number,power:number) {
    const {w}=this, rng=w.fx.rng;
    this.ring(x,y,power*1.1,520); this.ring(x,y,power*.8,330);
    w.r.fluid.splat({x,y,r:90*power,radial:true,vx:900*power,ink:[.62,.72,.8,.5]});
    for(let i=0;i<60*power;i++) {
      const a=rng.next()*TAU, v=rng.range(120,620)*power;
      w.r.partHigh.emitRaw(x+Math.cos(a)*60,y+Math.sin(a)*40,Math.cos(a)*v,Math.sin(a)*v-120,rng.range(.6,1.2),1.7,340,rng.range(3,7),1,0,0,.7,1,1.15,.9,.3,.5,.7,PK.Dot);
    }
    this.puffs.push(...Array.from({length:Math.round(9*power)},(_,i)=>{
      const a=i/9*TAU+rng.range(-.3,.3), v=rng.range(120,330)*power;
      return {x:x+Math.cos(a)*50,y:y+Math.sin(a)*34,vx:Math.cos(a)*v,vy:Math.sin(a)*v*.7-70,at:w.t,sec:rng.range(1.2,2),size:rng.range(130,250)*power,seed:rng.next(),front:Math.sin(a)>-.2};
    }));
    if(this.puffs.length>46) this.puffs.splice(0,this.puffs.length-46);
  }
  /** 翻起来的云浪，画在身体前后。 */
  readonly puffs:{x:number;y:number;vx:number;vy:number;at:number;sec:number;size:number;seed:number;front:boolean}[]=[];

  // ------------------------------------------------------------ 接口

  draw(r:Renderer) { drawKun(r,this); }
  front(r:Renderer) { drawKunFront(r,this); }
  loosen() {
    const {w,body}=this, n=body.data.phase as number;
    this.score.turn(n);
    body.run(this.score.follow(n+1));
    this.solid=false; this.suck=0; this.loosenSide=0; this.loosenRow=-1;
    this.shells.length=0;
    this.pain=1.2;
    w.sfx('boss:cry_kun',{pan:pan(body.x)});
    w.fx.shake(.4);
    w.fx.shockwave(body.x,body.y,420,12,.7);
    this.cut();
    for(const f of this.flails) f.hot=false;
    for(const h of this.houses) if(h.sent===undefined) h.spat=true;
  }
  pen(left:boolean):[number,number]|undefined {
    const {w,mouth:m}=this;
    if(this.tether) return [450+(left?14:-14),Math.min(520,this.tether.a.y-150)];
    // 链子松着的优先，再是碎楼。只给起笔的地方，往哪拉、往哪推由玩家定。
    const n=this.nails.filter(q=>this.able(q) && q.a.y>60 && q.a.y<1130).sort((a,b)=>Number(b.cracked)-Number(a.cracked)||Math.abs(a.a.x-w.player.x)-Math.abs(b.a.x-w.player.x))[0];
    // 笔直接落在链子当中，随便往哪边一拽都算挂上。
    if(n) { const q=n.line([],8,undefined,n.twin&&!left?n.twin:n.b)[4]; return [q.x,q.y]; }
    const h=this.houses.filter(q=>q.sent===undefined&&!q.spat&&q.goneAt===Infinity).sort((a,b)=>Math.hypot(a.x-w.player.x,a.y-w.player.y)-Math.hypot(b.x-w.player.x,b.y-w.player.y))[0];
    if(h) { const dx=m.x-h.x, dy=m.y-h.y, l=Math.hypot(dx,dy)||1; return [h.x-dx/l*62,h.y-dy/l*62]; }
  }
}

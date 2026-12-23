// 鹏。鲲化成的大鸟，额头钉着衡天的令牌，身不由己。
// 它靠风打人：扇一下翅膀，云絮先动，接着整股风把人往后往旁边推，羽刃夹在风里。
// 玩家往哪边画，那一笔就往哪边刮，近处的羽刃跟着飞，朝上画就送回去扎它自己。
// 三段：振翅、遮日、断令。最后迎着俯冲把令牌划断，它自己飞走。
// 骨架在 boss-peng-rig.ts，风在 boss-peng-wind.ts，画法在 boss-peng-draw.ts。
import type { G } from '../game/api';
import type { Enemy, EnemyDef } from '../game/enemy';
import type { World } from '../game/world';
import type { Renderer } from '../gl/renderer';
import type { Co } from '../core/tasks';
import { Clock } from '../core/tasks';
import { RS } from '../gl/ribbons';
import { BODY_K, PENG_ARENA } from '../art/bosses/peng';
import { STREETS, drawBlades, drawCity, drawGale, drawGusts, drawLantern, drawLift, drawMist, drawPeng, drawSun, drawTufts, drawWash, shadePeng } from './boss-peng-draw';
import { Glide, PI, Strokes, TAU, clamp01, mix, shareHealth, slam, smooth, sweep, turn, type BossActor } from './boss-kit';
import { PengRig, QUILLS } from './boss-peng-rig';
import { FLUFF, Winds, curve, type Blade } from './boss-peng-wind';

type Side=-1|1;
type Point={x:number;y:number};
const SIDES:readonly Side[]=[-1,1];
const HOVER=.8, PERCH=300;
const toward=(v:number,to:number,rate:number,dt:number)=>v+(to-v)*(1-Math.exp(-rate*dt));
const inside=(v:number,a:number,b:number)=>Math.max(a,Math.min(b,v));

const Node:EnemyDef={ sprite:'boss-peng-node',hp:1,noCollide:true,hits:[[0,0,52]] };

class PengBattle implements BossActor {
  ready=false;
  private readonly w:World;
  private readonly rig=new PengRig();
  private readonly winds:Winds;
  private readonly glide=new Glide(9);
  private readonly strokes:Strokes;
  private readonly nodes:{e:Enemy;side:Side;at:number}[]=[];
  /** 招式想让它去哪，tick 负责平滑地送到。 */
  private readonly want={x:450,y:250,loom:HOVER,angle:0,rate:5};
  private readonly pose=[{lift:0,reach:0,fold:0},{lift:0,reach:0,fold:0}];
  private idle=1;
  private stage:number;
  /** 每边翅膀永久掉了几根飞羽。 */
  private readonly torn:[number,number]=[0,0];
  private stuck=0;
  private cracks=0; private heat=0;
  /** 破绽还剩几秒，和这段破绽有多疼。 */
  private open=0; private soft=1;
  private biting=true;
  private readonly sun={x:706,y:206};
  private day=1; private cover=0; private dusk=0;
  private shade?:{x:number;y:number;scale:number;alpha:number};
  private lift=0; private wash=0; private riding=false;
  private rings:{x:number;y:number;at:number;power:number}[]=[];
  private was:Point[]=[]; private wasClaw:Point[]=[];
  private clawing=false;
  private flash=0;
  private split?:{age:number;angle:number};
  /** 最后一笔留在画面上的光。 */
  private cut?:{pts:number[];at:number};
  /** 令牌就在眼前，等玩家这一笔。 */
  private call=false;
  private answered?:{angle:number;pts:number[]};
  private lanterns:{x:number;y:number;to:number;at:number;size:number}[]=[];
  private hidden=false;
  private quiet=false;
  /** 最后一段的血打空就停火，不等演出开始。 */
  get truce() { return this.quiet || this.stage>=3 && this.e.hp<=0; }
  /** 收场时驮上来的天城，和天光转暖到几分。 */
  private city?:{x:number;y:number;scale:number;lamps:number[]};
  private carrying=false;
  private dawn=0;
  /** 底图没到之前盖住旧布景的雾。 */
  private mist=0; private seen=0;
  private ended=false;

  constructor(private readonly g:G,private readonly e:Enemy) {
    const w=this.w=g as World;
    this.winds=new Winds(w);
    this.strokes=new Strokes(w);
    this.winds.struck=b=>this.struck(b);
    this.winds.seek=(x,y,dir)=>this.seek(x,y,dir);
    this.stage=e.data.startPhase??1;
    void w.r?.pictures?.load(PENG_ARENA);
    e.data.actor=this; e.data.staged=true;
    e.invulnerable=true;
    this.glide.place(450,250);
    this.rig.x=450; this.rig.y=250; this.rig.loom=HOVER;
    for(const n of w.liveEnemies()) if(n.data.kunShell) w.remove(n);
    for(const side of SIDES) for(const at of [.8,1.7]) {
      const n=g.attach(e,Node,[0,0],{followRot:false});
      n.data.staged=true; n.invulnerable=true;
      this.nodes.push({e:n,side,at});
    }
    shareHealth(w,e,[e,...this.nodes.map(n=>n.e)],p=>p===e ? this.open>0 ? this.soft : 1 : .5);
    for(const m of this.rig.wings) m.settle();
    // 直接从后面几段起练时，令牌上该有的裂纹补上。
    this.cracks=this.stage-1; this.heat=.25*(this.stage-1);
    this.place();
    this.was=this.spine(); this.wasClaw=this.claws();
  }

  // ───── 每帧 ─────

  private *live():Co { while(!this.ended) { this.tick(); yield; } }

  private tick() {
    const {w,e,rig,glide,want,winds}=this, dt=Clock.dt, t=w.t;
    if(!(dt>0)) return;
    glide.to(want.x+this.idle*13*Math.sin(t*.9),want.y+this.idle*9*Math.sin(t*1.7),dt);
    rig.x=glide.x; rig.y=glide.y; rig.vx=glide.vx; rig.vy=glide.vy;
    rig.loom=toward(rig.loom,want.loom,want.rate,dt);
    rig.angle=toward(rig.angle,want.angle+inside(glide.vx*.00035,-.12,.12),7,dt);
    const p=w.player;
    rig.turn=toward(rig.turn,inside((p.x-rig.x)/520,-.6,.6)*(this.biting?1:.3),3.4,dt);
    rig.nod=toward(rig.nod,inside(rig.vy*.0006,-.3,.4),6,dt);
    for(const i of [0,1] as const) {
      const wing=rig.wings[i], q=this.pose[i];
      wing.lift=q.lift+this.idle*.17*Math.sin(t*2.7);
      wing.reach=q.reach+this.idle*.2*Math.cos(t*2.7);
      wing.fold=q.fold;
      wing.snap=toward(wing.snap,1,2.6,dt);
      for(const f of wing.quill) f.lit=toward(f.lit,0,4,dt);
    }
    rig.tick(dt);
    this.open=Math.max(0,this.open-dt);
    this.flash=toward(this.flash,0,9,dt);
    this.heat=toward(this.heat,.22*this.stage+.1*this.cracks,1.2,dt);
    if(this.split) this.split.age+=dt;
    // 天有多黑，只看太阳被它挡掉多少。
    const near=1-Math.hypot((rig.x-this.sun.x)*.9,rig.y-this.sun.y)/265;
    this.cover=this.hidden ? 0 : smooth(near*1.5)*smooth((rig.loom-.5)*4);
    this.day=toward(this.day,Math.min(1-.86*this.cover,1-this.dusk),6,dt);
    this.rings=this.rings.filter(r=>t-r.at<1.5);
    this.place();
    this.gust(dt);
    winds.tick(dt,(x,y)=>w.sweepHit(e,x,y,18));
    const pts=this.strokes.take();
    if(pts) this.stroke(pts);
    this.touch();
  }

  /** 本体和翼上的命中圈跟着骨架走。 */
  private place() {
    const {e,rig}=this;
    e.x=rig.x; e.y=rig.y; e.angle=rig.angle; e.scaleX=e.scaleY=rig.loom/BODY_K;
    const c=Math.cos(rig.angle), s=Math.sin(rig.angle);
    for(const n of this.nodes) {
      const q=rig.along(n.side,n.at,36), dx=q.x-rig.x, dy=q.y-rig.y;
      n.e.offX=(dx*c+dy*s)/e.scaleX; n.e.offY=(-dx*s+dy*c)/e.scaleY;
    }
  }
  private spine():Point[] { const r=this.rig; return [r.out({x:0,y:-60,z:0}),r.out({x:0,y:110,z:0}),r.out({x:0,y:196,z:0})]; }
  private claws():Point[] { const r=this.rig; return [r.out({x:-86,y:250,z:130}),r.out({x:0,y:215,z:130}),r.out({x:86,y:250,z:130})]; }

  /** 身子和爪子碰到就算挨打。破绽里和托着玩家的时候不算。 */
  private touch() {
    const {w,e,rig}=this, a=this.spine(), b=this.claws();
    if(this.biting && this.open<=0 && !this.riding && !w.stageSealed) {
      sweep(w,e,this.was,a,66*rig.loom);
      if(this.clawing) sweep(w,e,this.wasClaw,b,50*rig.loom);
    }
    this.was=a; this.wasClaw=b;
  }

  /** 俯冲时翅膀往外排风，羽翼底下一股云柱往上冲。 */
  private gust(dt:number) {
    const {w,rig}=this, p=w.player;
    if(!p.alive || p.entering>0) return;
    if(this.riding) {
      const b=rig.brow;
      p.invuln=Math.max(p.invuln,.35);
      p.x=toward(p.x,b.x,9,dt); p.y=toward(p.y,inside(b.y+158*rig.loom,330,1100),11,dt);
      return;
    }
    const x=this.shade?.x??rig.x, dx=p.x-x;
    if(this.lift>.3 && Math.abs(dx)<70) {
      p.y=Math.max(640,p.y-this.lift*170*dt);
      p.x=toward(p.x,x,2.2*this.lift,dt);
    } else if(this.wash>.05 && Math.abs(dx)<430)
      p.x=inside(p.x+Math.sign(dx||1)*this.wash*230*(1-Math.abs(dx)/520)*dt,26,874);
  }

  // ───── 笔 ─────

  private stroke(pts:readonly number[]) {
    const {w}=this, n=pts.length, x=pts[n-2], y=pts[n-1];
    // 规则只有这一条：往哪边画，就往哪边刮。
    this.winds.gust(pts);
    w.sfx('rush',{vol:.55,pan:(x-450)/500});
    w.fx.push(x,y,(x-pts[0])*3,(y-pts[1])*3,120);
    if(this.call) this.answer(pts);
  }
  /** 羽刃被刮走时，前头有它身上哪一块，就往哪扎。 */
  private seek(x:number,y:number,dir:number) {
    const {rig}=this;
    let aim:(()=>Point)|undefined, best=.6;
    for(const q of [()=>rig.brow,()=>rig.along(-1,1.4,50),()=>rig.along(1,1.4,50)]) {
      const o=q(), d=Math.abs(turn(dir,Math.atan2(o.y-y,o.x-x)));
      if(d<best) { best=d; aim=q; }
    }
    return aim;
  }

  private struck(b:Blade) {
    const {rig,e,w}=this, pan=(b.x-450)/500;
    if(this.hidden) return false;
    const brow=rig.brow;
    if(Math.hypot(b.x-brow.x,b.y-brow.y)<92*rig.loom || Math.hypot(b.x-rig.x,b.y-rig.y-60)<104*rig.loom) {
      if(!e.invulnerable) this.g.damage(e,e.maxHp*.018,b.x,b.y,true,'ink','counter');
      this.flash=.8; this.glide.y-=7;
      w.sfx('boss:paper_cut',{vol:.8,pan}); w.fx.shake(.22); w.moves.hitstop(.025);
      w.fx.burst(b.x,b.y,20,420,[1.8,1.3,.6],.5);
      this.down(b.x,b.y,8);
      return true;
    }
    for(const i of [0,1] as const) for(const at of [.7,1.4,2.2]) {
      const q=rig.along(SIDES[i],at,40);
      if(Math.hypot(b.x-q.x,b.y-q.y)>76*rig.loom) continue;
      if(!e.invulnerable) this.g.damage(e,e.maxHp*.012,b.x,b.y,true,'ink','counter');
      this.pluck(i,b.x,b.y);
      return true;
    }
    return false;
  }

  /** 翅膀每挨两下就掉一根飞羽，再也长不回来：它扇出来的羽刃少一片，抖羽时那里空着。 */
  private pluck(i:0|1,x:number,y:number) {
    const {w,rig}=this, wing=rig.wings[i];
    w.sfx('boss:paper_grab',{vol:.8,pan:(x-450)/500}); w.fx.shake(.26); w.moves.hitstop(.03);
    this.down(x,y,14);
    this.flash=.4; wing.snap=2.4;
    if(++this.stuck%2 || this.torn[i]>=4) return;
    wing.quill[[6,3,5,1][this.torn[i]]].lost=true;
    this.torn[i]++;
    w.journal.event('打落飞羽');
  }
  /** 炸开一团绒羽。 */
  private down(x:number,y:number,n:number) {
    const {fx}=this.w;
    fx.burst(x,y,n,300,[1.25,1.2,1.1],.9);
    fx.burst(x,y,Math.round(n*.6),170,[1.6,1.2,.6],1.1);
    fx.ink(x,y,46+fx.rng.next()*20,.35);
  }

  pen(left:boolean):[number,number]|undefined {
    const {w,rig}=this, i=w.input;
    // 起笔点落在目标背后，玩家往哪推，笔就从它身上穿过去。往哪推由玩家定。
    let dx=i.axisX, dy=i.axisY;
    if(Math.hypot(dx,dy)<.1) { dx=left?-1:1; dy=-.4; }
    const l=Math.hypot(dx,dy), from=(x:number,y:number,back:number):[number,number]=>
      [inside(x-dx/l*back,20,880),inside(y-dy/l*back,40,1160)];
    if(this.call) { const b=rig.brow; return from(b.x,b.y,100*Math.max(1,rig.loom)); }
    const p=w.player;
    let best=430, at:Blade|undefined;
    for(const b of this.winds.blades) {
      if(b.gone || b.state==='back' || b.s<0 && b.gale) continue;
      // 已经过了头的不管，先顾正冲着人来的。
      const d=Math.hypot(b.x-p.x,b.y-p.y)+(b.y>p.y+40 ? 200 : 0);
      if(d<best) { best=d; at=b; }
    }
    return at && from(at.x,at.y,64);
  }

  loosen() {
    const {w,rig}=this;
    this.winds.clear();
    this.reset();
    this.open=1.2; this.flash=1;
    for(const p of this.pose) { p.lift=.62; p.reach=-.3; p.fold=.12; }
    for(const g of rig.wings) g.snap=3;
    this.want.y=Math.min(420,rig.y+60);
    this.heat=1.4;
    slam(w,rig.brow.x,rig.brow.y,.8,{dirY:-1,color:[2,.6,.2],sound:'boss:bronze'});
    w.sfx('roar',{vol:.7});
    this.down(rig.x-120,rig.y,30); this.down(rig.x+120,rig.y,30);
  }
  /** 收掉招式里临时开着的东西，下一招从干净的状态起。 */
  private reset() {
    this.glide.cut();
    this.shade=undefined; this.lift=this.wash=this.dusk=0; this.riding=this.clawing=this.call=false; this.biting=true; this.idle=1;
    this.rig.grip=this.rig.claw=0;
    Object.assign(this.want,{x:450,y:PERCH,loom:HOVER,angle:0,rate:5});
    for(const p of this.pose) p.lift=p.reach=p.fold=0;
  }

  // ───── 招式 ─────

  private *over(sec:number,fn:(u:number,dt:number)=>void=()=>{}):Co {
    let t=0;
    while(t<sec) { yield; const dt=Clock.dt; t+=dt; fn(Math.min(1,t/sec),dt); }
  }
  private act(name:string) { this.e.data.action=name; this.w.journal.event('出招 · '+name); this.glide.cut(); }
  private relax() { for(const p of this.pose) p.lift=p.reach=p.fold=0; Object.assign(this.want,{x:450,y:PERCH,angle:0,loom:HOVER}); this.idle=1; }
  private expose(sec:number,soft:number) { this.open=Math.max(this.open,sec); this.soft=soft; }

  /** 一边翅膀从抬起到拍下，风在拍到底的那一刻推出去。 */
  private *flap(side:Side,windup:number,blow:()=>void):Co {
    const {w,want,rig}=this, a=side<0?0:1, p=this.pose[a], o=this.pose[1-a];
    this.idle=.25;
    p.lift=-.78; p.reach=.42; o.lift=-.22; want.angle=side*.1; want.y=PERCH-26;
    w.sfx('boss:cloud_tow',{vol:.4,pan:side*.5});
    yield* this.over(windup);
    rig.wings[a].snap=3.4; p.lift=.6; p.reach=-.3; want.angle=-side*.09; want.y=PERCH+40;
    yield* this.over(.13);
    w.sfx('boss:wingbeat',{vol:.95,pan:side*.5});
    w.fx.impulse(-side*7,13); w.fx.shake(.2);
    const q=rig.along(side,1.8,90);
    w.fx.push(q.x,q.y,-side*300,900,190);
    this.rings.push({x:q.x,y:q.y+120,at:w.t,power:16});
    blow();
  }

  /** 翅膀 side 推一股风到 to，羽刃从翅膀上离开，先飘进风口，风起来了才跟着走。 */
  private wind(side:Side,to:Point,n:number,speed:number,life=2.2) {
    const {rig,winds,g}=this, i=side<0?0:1, q=rig.along(side,1.45,110), sx=inside(q.x,90,810), sy=q.y;
    // 风口往下开，扫过人站的地方，再一路吹出屏幕。
    const dx=(to.x-sx)*.34;
    const gale=winds.blow(curve([sx,sy, sx+side*24,sy+260, to.x-dx*.7,to.y-220, to.x,to.y]).concat(curve([to.x,to.y, to.x+dx*.3,to.y+100, to.x+dx*.6,1230, to.x+dx*.7,1340],14).slice(2)),side,life);
    n=Math.max(1,n-this.torn[i]);
    const free=rig.wings[i].quill.map((f,k)=>({f,k})).filter(({f})=>!f.lost);
    for(let k=0;k<n;k++) {
      const pick=free[(k*3+1)%free.length], at=pick ? rig.tip(side,pick.k).tip : q;
      if(pick) { pick.f.grown=0; pick.f.wait=.9+k*.15; }
      winds.ride(gale,-speed*(FLUFF+.05)-k*speed*.38,(k%2?1:-1)*(26+k*4),speed,at.x,at.y,side);
    }
    // 风口还带出一撮绒羽弹，顺着风飘。
    const m=2+2*this.stage;
    for(let k=0;k<m;k++) g.shoot(sx+(k-m/2)*19,sy+20,PI/2+side*(-.2+.4*k/m),112+16*(k%5),{shape:'petal',color:'amber',size:9,delay:.3});
  }

  /** 振翅：左一下右一下，第一股对着人来，第二股封住另一边。 */
  private *beat(first:Side,o:{n?:number;speed?:number;windup?:number;gap?:number}={}):Co {
    const p=this.w.player, n=o.n??4, v=o.speed??315;
    this.act('振翅');
    yield* this.flap(first,o.windup??.62,()=>this.wind(first,{x:p.x,y:inside(p.y,700,1000)},n,v));
    const other=-first as Side;
    yield* this.flap(other,o.gap??.42,()=>this.wind(other,{x:inside(p.x+other*250,60,840),y:inside(p.y,700,1000)},n,v));
    yield* this.over(.3);
    this.relax();
  }

  /** 双翼合风：两边一起拍，两股风在人站的地方打叉。 */
  private *cross(n:number,v:number):Co {
    const {w,rig,want}=this, p=w.player;
    this.act('合风');
    this.idle=0; want.y=PERCH-46;
    for(const q of this.pose) { q.lift=-.9; q.reach=.55; }
    w.sfx('boss:inhale',{vol:.8});
    yield* this.over(.62);
    for(const g of rig.wings) g.snap=3.8;
    for(const q of this.pose) { q.lift=.72; q.reach=-.3; }
    want.y=PERCH+62;
    yield* this.over(.13);
    w.sfx('boss:wingbeat',{vol:1}); w.sfx('metamorph_wings',{vol:.55});
    w.fx.shake(.4); w.fx.impulse(0,20);
    const x=inside(p.x,230,670), y=inside(p.y,760,980);
    for(const s of SIDES) {
      this.wind(s,{x:x-s*150,y:y+60},n,v,2);
      const q=rig.along(s,1.8,90);
      this.rings.push({x:q.x,y:q.y+120,at:w.t,power:20});
    }
    yield* this.over(.45);
    this.relax();
  }

  /** 抖羽：羽尖从里到外逐根亮起来，再一起放出去。掉了羽的地方就是缺口。 */
  private *volley(waves:number,v=185):Co {
    const {w,g,rig,want}=this;
    this.act('抖羽');
    this.idle=.15; want.y=PERCH-16;
    for(const p of this.pose) { p.lift=-.3; p.reach=.2; }
    w.sfx('boss:hinge',{vol:.5});
    yield* this.over(.7,u=>{ for(const m of rig.wings) for(const [i,q] of m.quill.entries()) if(u*QUILLS>i) q.lit=1; });
    for(let k=0;k<waves;k++) {
      for(const m of rig.wings) m.snap=3;
      for(const p of this.pose) p.lift=k%2?-.24:.16;
      w.sfx('boss:paper_swift',{vol:.65,pan:k%2?.3:-.3});
      const skip=1+(k*3+Math.floor(w.t))%(QUILLS-2);
      for(const s of SIDES) for(let i=0;i<QUILLS;i++) {
        const q=rig.wings[s<0?0:1].quill[i];
        if(q.lost || i===skip) continue;
        q.lit=1;
        const {root,tip}=rig.tip(s,i), a=Math.atan2(tip.y-root.y,tip.x-root.x), d=a+turn(a,PI/2)*(.42+.13*(k%2));
        const x=inside(tip.x,8,892), y=Math.min(560,tip.y);
        for(let j=0;j<(this.stage>2?2:1);j++) g.shoot(x,y,d,v+i*5+j*46,{shape:'needle',color:'gold',size:10});
      }
      yield* this.over(.5,u=>{ for(const m of rig.wings) for(const q of m.quill) if(!q.lost) q.lit=Math.max(q.lit,u*.7); });
    }
    this.relax();
  }

  /** 喙里吐一串风珠，对着人。 */
  private spit(n:number,spread:number,v:number) {
    const q=this.rig.out({x:0,y:200,z:60});
    this.g.fan(q.x,q.y,this.g.aim(q.x,q.y),n,spread,v,{shape:'orb',color:'cyan',size:9});
    this.w.sfx('enemy_shot_big',{vol:.45,pan:(q.x-450)/500});
  }

  /** 掠爪：悬到人头顶，爪子张开，砸下来。第二段起落地后还要横着犁一道。 */
  private *rake(o:{track?:number;hold?:number;drag?:number}={}):Co {
    const {w,rig,want}=this, p=w.player;
    this.act('掠爪');
    this.idle=.3; want.y=176; want.loom=.92;
    w.sfx('roar',{vol:.5});
    yield* this.over(o.track??.75,(u,dt)=>{
      rig.claw=smooth(u*1.5); want.x=toward(want.x,inside(p.x,130,770),7,dt);
      for(const q of this.pose) { q.lift=-.62*smooth(u*1.4); q.reach=.3*u; }
    });
    // 收住不追了，身子往上提一口气，这时候该走。
    w.sfx('boss:inhale',{vol:.6});
    want.y=150;
    yield* this.over(o.hold??.26,u=>{ rig.grip=-.4*u; });
    const x=want.x, y0=rig.y, y1=inside(p.y-268,470,770);
    this.idle=0; this.clawing=true;
    for(const q of this.pose) { q.lift=-.3; q.fold=.85; q.reach=0; }
    for(const m of rig.wings) m.snap=2.4;
    w.sfx('metamorph_dive',{vol:.8});
    this.glide.cut();
    yield* this.over(.27,u=>{ want.y=mix(y0,y1,u*u); want.loom=1.02; });
    rig.grip=1;
    const hit=rig.out({x:0,y:262,z:120});
    slam(w,hit.x,hit.y,.85,{color:[1.2,1.2,1.25],sound:'explode_l'});
    this.rings.push({x:hit.x,y:hit.y,at:w.t,power:34});
    this.down(hit.x,hit.y,26);
    for(const q of this.pose) { q.fold=0; q.lift=-.5; }
    this.wash=.9;
    if(o.drag) {
      const d=Math.sign(p.x-x)||1, n=4;
      yield* this.over(.16);
      w.sfx('boss:paper_burn',{vol:.6,pan:d*.4}); w.sfx('rush',{vol:.8});
      let laid=0;
      yield* this.over(.52,u=>{
        want.x=inside(x+d*o.drag!*smooth(u),120,780); want.angle=-d*.16;
        const c=rig.out({x:0,y:250,z:120});
        w.fx.ink(c.x,c.y,38,.25);
        // 犁过的地方翻起一排云珠，慢慢往下落。
        if(u*n>laid) { laid++; for(let i=0;i<3;i++) this.g.shoot(c.x,c.y+10,PI/2+(i-1)*.62-d*.2,120+30*i,{shape:'orb',color:'amber',size:9}); }
      });
      want.angle=0;
    }
    this.clawing=false; this.wash=0;
    // 爪子陷在云里拔不出来，这是破绽。
    this.expose(.95,1.5);
    yield* this.over(.95,u=>{ rig.claw=1-.4*u; want.y=y1-24*Math.sin(u*PI*3)*(1-u); });
    w.sfx('boss:wingbeat',{vol:.6});
    for(const q of this.pose) q.lift=.5;
    want.loom=HOVER; want.x=450; want.y=PERCH; this.biting=false;
    yield* this.over(.55,u=>{ rig.claw=.6*(1-smooth(u*1.3)); });
    this.biting=true; rig.claw=0; rig.grip=0;
    this.relax();
  }

  /**
   * 遮日：飞到太阳前面，天黑下来，影子在云上越来越大，再顺着影子扑下来。
   * 它羽翼底下的云柱往上冲，飞进去就被托到它额前，令牌近在眼前。飞不进去就往两边躲。
   */
  /** 翅尖往下洒一排羽弹。keep 附近空着，那是云柱要起来的地方。 */
  private sow(from:number,v:number,keep?:number) {
    const {rig,g,w}=this;
    for(const s of SIDES) for(let i=from;i<QUILLS;i+=2) {
      const {tip}=rig.tip(s,i), x=tip.x;
      if(x<12 || x>888 || rig.wings[s<0?0:1].quill[i].lost || (keep!==undefined && Math.abs(x-keep)<96)) continue;
      rig.wings[s<0?0:1].quill[i].lit=1;
      g.shoot(x,inside(tip.y,70,420),PI/2+s*.05,v+(i-from)*7,{shape:'needle',color:'gold',size:10});
    }
    w.sfx('boss:paper_swift',{vol:.4});
  }

  private *eclipse(o:{hold?:number;fall?:number}={}):Co {
    const {w,rig,want,sun}=this, p=w.player, hold=o.hold??1.55, fall=o.fall??.8;
    this.act('遮日');
    this.idle=.2; want.x=sun.x; want.y=sun.y+6; want.loom=.86;
    for(const q of this.pose) { q.lift=-.16; q.reach=.12; }
    w.sfx('boss:wingbeat',{vol:.7}); w.sfx('boss:inhale',{vol:.7});
    const more=this.stage>2;
    let drop=.2;
    // 掠向太阳的路上，翅尖一排一排往下洒羽弹。
    yield* this.over(.95,(_,dt)=>{ if((drop-=dt)<=0) { drop=more ? .19 : .24; this.sow(1+Math.round(drop*100)%2,185); } });
    drop=.15;
    const s=this.shade={x:p.x,y:800,scale:.55,alpha:0};
    w.sfx('boss:bind_sky',{vol:.55});
    yield* this.over(hold,(u,dt)=>{
      // 影子先跟着人走，最后停住。
      s.x=toward(s.x,inside(p.x,130,770),u<.62 ? 3.2 : 0,dt);
      s.scale=mix(.6,1.35,smooth(u)); s.alpha=.62*smooth(u*2.2);
      this.lift=smooth((u-.3)*2.4);
      for(const q of this.pose) q.lift=-.16-.5*smooth((u-.6)*2.5);
      want.loom=.86+.06*Math.sin(u*9)*(1-u);
      if(u<.8 && (drop-=dt)<=0) { drop=more ? .27 : .34; this.sow(more ? 0 : 1,205,s.x); }
    });
    // 扑下来。翅膀半收，越近越大。
    const x0=rig.x, y0=rig.y, y1=640;
    for(const q of this.pose) { q.lift=-.1; q.fold=.62; q.reach=.1; }
    for(const m of rig.wings) m.snap=2;
    w.sfx('metamorph_dive',{vol:1}); w.sfx('roar',{vol:.75});
    this.idle=0; this.glide.cut(); want.rate=30;
    let caught=false;
    yield* this.over(fall,u=>{
      const k=u*u*(1.6-.6*u);
      want.x=mix(x0,s.x,smooth(u*1.15)); want.y=mix(y0,y1,k); want.loom=mix(.88,1.5,k);
      s.scale=mix(1.35,2,k); s.alpha=.62+.12*k; s.y=mix(800,900,k);
      this.wash=smooth((u-.25)*2); this.lift=1; this.dusk=.74;
      if(!caught && u>.3 && u<.85 && p.alive && Math.abs(p.x-s.x)<72 && p.y>rig.y+80) {
        caught=this.riding=true;
        w.sfx('boss:boat_free',{vol:.8});
        w.fx.burst(p.x,p.y+20,24,300,[2,1.4,.5],.6);
      }
    });
    this.rings.push({x:s.x,y:900,at:w.t,power:52});
    for(const q of this.pose) { q.fold=0; q.lift=-.42; q.reach=.3; }
    want.rate=6;
    if(caught) yield* this.headOn();
    else {
      const b=rig.out({x:0,y:190,z:40});
      slam(w,b.x,Math.min(1080,b.y),1,{color:[1.2,1.2,1.25],sound:'explode_l'});
      this.dusk=0;
      const n=12+3*this.stage, gap=w.fx.rng.next()*TAU;
      for(let j=0;j<2;j++) for(let i=0;i<n;i++) if((i+j)%6) this.g.shoot(b.x,Math.min(1000,b.y-30),gap+(i+j*.5)/n*TAU,165+45*j,{shape:'petal',color:'amber',size:10});
      this.expose(1.05,1.35);
      yield* this.over(1.05,u=>{ this.wash=1-u; this.lift=0; s.alpha=.7*(1-u); want.y=y1-60*smooth(u); want.loom=mix(1.5,1.12,smooth(u)); });
    }
    this.shade=undefined; this.lift=this.wash=0; this.riding=false;
    this.biting=false;
    want.loom=HOVER; want.x=450; want.y=PERCH;
    for(const q of this.pose) q.lift=.5;
    w.sfx('boss:wingbeat',{vol:.7});
    if(caught) yield* this.over(.7);
    else {
      // 扑空了，翻身往回拉，两边翅膀一先一后甩出一面扇子。
      const first:Side=p.x<rig.x?-1:1;
      for(const [k,side] of [first,-first as Side].entries()) {
        const a=side<0?0:1;
        want.angle=side*.34; rig.wings[a].snap=3.2; this.pose[a].lift=.75; this.pose[1-a].lift=-.5;
        yield* this.over(.34);
        const q=rig.along(side,2.2,60), n=more ? 11 : 9;
        for(const j of more ? [0,1] : [0]) this.g.fan(q.x,q.y,this.g.aim(q.x,q.y)+j*.07,n,1.5,205+k*20-j*42,{shape:'petal',color:'amber',size:10});
        w.sfx('boss:wingbeat',{vol:.8,pan:side*.4});
      }
      want.angle=0;
      yield* this.over(.2);
    }
    this.biting=true;
    this.relax();
  }

  /** 云柱把人托到额前。令牌就在机头前面，划中一笔就裂一道；没划就被它甩头抖下去。 */
  private *headOn():Co {
    const {w,e,rig,want,g}=this, p=w.player, s=this.shade!, y=rig.y, x=rig.x;
    w.fx.shake(.5); w.fx.impulse(0,-16); w.sfx('boss:cloud_tow',{vol:.7});
    this.down(rig.x-150,rig.y+60,16); this.down(rig.x+150,rig.y+60,16);
    this.call=true; this.answered=undefined; this.expose(3,1.2);
    let t=0;
    while(!this.answered && (t<2.3 || w.brush.active)) {
      yield;
      t+=Clock.dt;
      const u=clamp01(t/2.3);
      p.ink=Math.max(p.ink,.42);
      this.dusk=.62; this.heat=1; this.lift=mix(1,.55,smooth(u*3)); this.wash=.7*(1-smooth(u*2)); s.alpha=.74*(1-.5*smooth(u*2));
      want.x=x+10*Math.sin(t*8); want.y=mix(y,430,smooth(u*2.2)); want.loom=mix(1.5,1.24,smooth(u*2)); want.angle=.05*Math.sin(t*7);
      for(const q of this.pose) q.lift=-.35+.25*Math.sin(t*7);
    }
    this.call=false; this.lift=this.wash=this.dusk=0;
    const a=this.answered as {angle:number}|undefined, b=rig.brow, y2=rig.y;
    if(a) {
      this.cracks=Math.min(3,this.cracks+1); this.heat=1.5; this.flash=1;
      slam(w,b.x,b.y,1.1,{dirX:Math.cos(a.angle),dirY:Math.sin(a.angle),color:[2.4,.7,.2],sound:'boss:bronze'});
      w.sfx('slash',{vol:.8}); w.sfx('boss:lion',{vol:.7});
      w.journal.event('划裂令牌');
      g.damage(e,e.maxHp*.115,b.x,b.y,true,'ink','counter');
      p.ink=Math.min(1,p.ink+.25);
      this.expose(2.2,1.75);
      this.down(rig.x,rig.y,40);
    } else w.sfx('roar',{vol:.6});
    for(const q of this.pose) { q.lift=a ? .55 : -.4; q.reach=-.35; }
    for(const m of rig.wings) m.snap=2.4;
    const sec=a ? 2 : .8;
    yield* this.over(sec,u=>{
      this.riding=u*sec<.18; s.alpha=.37*(1-smooth(u*2));
      if(!a) p.y=Math.min(1100,p.y+(1-u)*7);
      want.y=mix(y2,y2-90,smooth(u))+12*Math.sin(u*19)*(1-u); want.loom=mix(1.12,.98,u); want.angle=.13*Math.sin(u*12)*(1-u);
    });
    p.invuln=Math.max(p.invuln,.6);
    want.angle=0;
  }

  /** 扶摇：绕着场子扇成一圈旋风，把人圈在里头，越收越小，羽刃在圈上转。 */
  private *whirl(n:number,v:number):Co {
    const {w,rig,want,winds}=this, p=w.player;
    this.act('扶摇');
    this.idle=0; want.y=PERCH-34;
    for(const q of this.pose) { q.lift=-.85; q.reach=.6; }
    w.sfx('boss:inhale',{vol:.9});
    yield* this.over(.6,u=>{ want.angle=.2*Math.sin(u*5); });
    for(const m of rig.wings) m.snap=3.6;
    this.pose[0].lift=.7; this.pose[1].lift=.2; want.angle=-.16;
    w.sfx('boss:wingbeat',{vol:1}); w.sfx('metamorph_wings',{vol:.6});
    const cx=inside(p.x,330,570), cy=800, dir=p.x<450?-1:1;
    const ring=(r:number)=>{ const o:number[]=[]; for(let i=0;i<=48;i++) { const a=-PI/2+dir*i/48*TAU; o.push(cx+Math.cos(a)*r,cy+Math.sin(a)*r*.94); } return o; };
    const g=winds.blow(ring(330),dir,4.2);
    g.loop=true; g.grown=0; g.wide=60;
    n=Math.max(3,n-this.torn[0]-this.torn[1]);
    for(let k=0;k<n;k++) {
      const side=SIDES[k%2], j=(k*3)%QUILLS, q=rig.wings[side<0?0:1].quill[j], at=rig.tip(side,j).tip;
      if(!q.lost) { q.grown=0; q.wait=1.4; }
      winds.ride(g,-v*FLUFF-k*(g.len/(n+1.6)),(k%2?1:-1)*16,v,at.x,at.y,side);
    }
    this.w.fork(this.over(4.6,u=>{
      g.grown=smooth(u*5.2);
      const old=g.len;
      g.lay(ring(mix(330,218,smooth((u-.2)*1.4))));
      for(const b of winds.blades) if(b.gale===g && b.s>0) b.s*=g.len/old;
    }));
    yield* this.over(.5);
    this.relax();
    for(let k=0;k<3;k++) { yield* this.over(.8); this.spit(5,.8,185); }
  }

  // ───── 三段 ─────

  private get near():Side { return this.w.player.x<450 ? -1 : 1; }

  private *phase1():Co {
    let k=0;
    yield* this.over(.2);
    while(true) {
      const s=this.near;
      yield* this.beat(s);
      yield* this.over(.75);
      this.spit(3,.42,195);
      yield* this.over(.6);
      if(k%2===0) yield* this.volley(3); else yield* this.rake();
      yield* this.over(.35);
      yield* this.beat(-s as Side,{windup:.54});
      yield* this.over(1.1);
      if(k%2===0) yield* this.rake(); else yield* this.volley(3);
      yield* this.over(.45);
      k++;
    }
  }

  private *phase2():Co {
    let k=0;
    while(true) {
      yield* this.eclipse(k ? {hold:1.4,fall:.72} : {});
      if(!k) this.g.caption('鹏','太阳让我挡住了，我也看不见你，你自己当心！',3);
      yield* this.over(.25);
      yield* this.beat(this.near,{n:6,speed:365,windup:.52,gap:.36});
      this.spit(5,.7,205);
      yield* this.over(.45);
      this.spit(6,.95,190);
      yield* this.over(.35);
      yield* this.rake({drag:270,track:.66});
      yield* this.volley(4,195);
      yield* this.over(.2);
      k++;
    }
  }

  private *phase3():Co {
    while(true) {
      yield* this.cross(5,395);
      yield* this.over(.4);
      this.spit(9,1.5,190);
      yield* this.over(.4);
      this.spit(8,1.3,215);
      yield* this.over(.35);
      yield* this.rake({drag:320,track:.55,hold:.22});
      yield* this.whirl(8,400);
      yield* this.over(.5);
      yield* this.volley(4,205);
      yield* this.eclipse({hold:1.2,fall:.66});
      yield* this.beat(this.near,{n:6,speed:400,windup:.44,gap:.32});
      yield* this.over(.8);
    }
  }

  // ───── 开场 ─────

  private armed(on:boolean) {
    this.ready=on; this.e.invulnerable=!on;
    for(const n of this.nodes) n.e.invulnerable=!on;
  }

  /** 接着化鹏的最后一帧：它想走，头上的令牌拽着它。玩家划一笔，令牌裂开第一道，烧红了，它掉头打人。 */
  private *opening():Co {
    const {w,g,rig,want}=this, p=w.player;
    this.idle=.5;
    yield* this.over(.35);
    w.sfx('boss:wingbeat',{vol:.8});
    want.y=150;
    for(const q of this.pose) { q.lift=.5; q.reach=-.2; }
    g.caption('鹏','翅膀是我自己的了，可头上这块令牌还不放我走。',3.2);
    yield* this.over(.7);
    // 令牌一紧，把它拽回来。
    this.heat=1.4; this.flash=.6;
    want.y=330; want.loom=.96;
    for(const q of this.pose) { q.lift=-.5; q.reach=.2; }
    const b=rig.brow;
    w.sfx('boss:bronze',{vol:.9}); w.fx.shake(.4); w.fx.impulse(0,20); w.fx.shockwave(b.x,b.y,240,10,.5);
    this.down(rig.x,rig.y,20);
    yield* this.over(1.7,u=>{ this.heat=Math.max(this.heat,.9); want.angle=.05*Math.sin(u*14)*(1-u); });
    for(const q of this.pose) q.lift=q.reach=0;
    g.caption('小满','你低一低头，我帮你把它划下来。',2.8);
    this.idle=.35; this.call=true; this.answered=undefined;
    want.y=350;
    const from=w.real;
    while(!this.answered && (w.real-from<6 || w.brush.active)) { this.heat=.8+.4*Math.sin(w.t*5); p.ink=Math.max(p.ink,.42); yield; }
    this.call=false;
    const hit=rig.brow, a=this.answered as {angle:number}|undefined;
    if(a) {
      this.cracks=1;
      slam(w,hit.x,hit.y,.8,{dirX:Math.cos(a.angle),dirY:Math.sin(a.angle),color:[2.4,.8,.3],sound:'boss:bronze'});
      w.sfx('slash',{vol:.8});
      w.journal.event('划裂令牌');
    } else slam(w,hit.x,hit.y,.5,{dirY:-1,color:[2.4,.8,.3],sound:'boss:bronze'});
    this.heat=1.6; this.flash=1;
    want.y=230; want.loom=HOVER;
    for(const q of this.pose) { q.lift=-.6; q.reach=.3; }
    for(const m of rig.wings) m.snap=2;
    g.caption('衡天','令在我手里。你掉头，把那架小飞机打下来。',2.8);
    yield* this.over(2.5,u=>{ this.heat=1.5-.4*u; want.angle=.07*Math.sin(u*16)*(1-u); });
    g.caption('鹏','我停不下来，你躲开我的翅膀！',2.6);
    w.sfx('roar',{vol:.7});
    yield* this.over(.7);
    this.relax();
  }
  /** 等玩家划令牌时收到一笔，看有没有碰到令牌。 */
  private answer(pts:readonly number[]) {
    const b=this.rig.brow, k=this.rig.loom, n=pts.length;
    for(let i=2;i<n;i+=2) for(let u=0;u<=1;u+=.2) {
      const x=mix(pts[i-2],pts[i],u), y=mix(pts[i-1],pts[i+1],u);
      if(Math.abs(x-b.x)<34*k+18 && Math.abs(y-b.y)<70*k+20) {
        this.answered={angle:Math.atan2(pts[n-1]-pts[1],pts[n-2]-pts[0]),pts:pts.slice()};
        return;
      }
    }
  }

  // ───── 最后一笔 ─────

  private *finale():Co {
    const {w,g,rig,want,sun,winds}=this, p=w.player;
    this.stage=3; this.armed(false);
    // 从这里起停火，泼墨和招式也收住，手里只留一支笔。
    this.quiet=true;
    winds.clear(); w.clearBullets(true); this.reset(); this.biting=false; this.cracks=3;
    // 爬回太阳里去。
    w.music(null,1.1);
    for(const q of this.pose) { q.lift=.5; q.reach=-.2; }
    want.loom=.86;
    w.sfx('boss:wingbeat',{vol:.9});
    g.caption('衡天','冲下去，连人带飞机一起撞碎。',2.6);
    const sx=sun.x, sy=sun.y;
    yield* this.over(1.5,(u,dt)=>{
      const k=smooth(u);
      sun.x=mix(sx,450,k); sun.y=mix(sy,232,k);
      want.x=sun.x; want.y=sun.y; this.heat=1; this.dusk=.9*k;
      this.idle=.3; this.lift=k*.6;
      p.x=toward(p.x,450,1.5*k,dt);
    });
    w.sfx('boss:wingbeat',{vol:.7});
    for(const q of this.pose) { q.lift=-.45; q.reach=.25; }
    g.caption('鹏','我收不住了，这块令牌你替我断了吧，别管我！',3);
    yield* this.over(1.4,(_,dt)=>{ this.dusk=.9; this.lift=.8; this.heat=1.2; p.x=toward(p.x,450,3,dt); p.y=toward(p.y,1010,2,dt); });
    // 俯冲。越近越慢，声音也越来越远，最后只剩眼前这块令牌。
    w.sfx('metamorph_dive',{vol:1}); w.sfx('roar',{vol:.6});
    for(const q of this.pose) { q.lift=-.1; q.fold=.5; q.reach=.1; }
    this.glide.cut(); this.idle=0; want.rate=40;
    this.answered=undefined;
    let q=0, waited=0, last=w.real, beat=0;
    while(!this.answered) {
      yield;
      const real=w.real-last; last=w.real;
      w.timeScale=Math.min(w.timeScale,mix(1,.13,smooth((q-.3)/.45)));
      q=Math.min(1,q+real*(q<.5 ? .62 : .62*mix(1,.1,smooth((q-.5)/.35))));
      // 令牌逼到眼前才认这一笔，早了够不着。
      this.call=q>.5;
      const k=q*q;
      want.x=450; want.y=mix(232,468,k); want.loom=mix(.86,1.95,k);
      this.dusk=.9; this.heat=1.2+.4*Math.sin(w.real*6); this.lift=1; this.wash=.8*smooth(q*2);
      p.x=toward(p.x,450,5,real); p.y=toward(p.y,1040,4,real);
      p.invuln=Math.max(p.invuln,.4); p.ink=Math.max(p.ink,.5);
      if((beat-=real)<=0 && q>.35) { beat=.95; w.sfx('boss:drum',{vol:.5+.4*q}); }
      // 笔还没收，只要穿过了令牌就算。
      const now=w.brush.active ? w.brush.pts : undefined;
      if(this.call && now && now.length>=8 && this.through(now)) {
        const pts=now.slice();
        w.brush.interrupt();
        this.answer(pts);
      }
      if(q>.55 && !w.brush.active && (waited+=real)>6) {
        // 一直没动手，小满自己划下去。
        const b=rig.brow, pts:number[]=[];
        for(let i=0;i<=14;i++) pts.push(b.x-210+30*i,b.y+140-20*i);
        this.answer(pts);
      }
    }
    this.call=false;
    yield* this.sever();
  }

  /** 笔已经从令牌一边穿到另一边了。 */
  private through(pts:readonly number[]) {
    const b=this.rig.brow, n=pts.length, r=62*this.rig.loom;
    const a=Math.atan2(pts[n-1]-pts[1],pts[n-2]-pts[0]), c=Math.cos(a), s=Math.sin(a);
    const from=(pts[0]-b.x)*c+(pts[1]-b.y)*s, to=(pts[n-2]-b.x)*c+(pts[n-1]-b.y)*s;
    if(to<34 || to-from<120) return false;
    for(let i=0;i<n;i+=2) if(Math.hypot(pts[i]-b.x,(pts[i+1]-b.y)*.6)<r) return true;
    return false;
  }

  private *sever():Co {
    const {w,rig,want}=this, a=this.answered!, b=rig.brow, n=a.pts.length/2, count=Math.min(96,n), signed:number[]=[];
    // 这一笔要留到结局的画卷上。
    for(let i=0;i<count;i++) {
      const j=2*Math.round(i*(n-1)/Math.max(1,count-1));
      signed.push(Math.round(a.pts[j]),Math.round(a.pts[j+1]));
    }
    w.signatures[inside(w.stageIndex-1,0,2)]=signed;
    w.journal.event('断令');
    this.cut={pts:a.pts,at:w.real};
    this.split={age:0,angle:a.angle};
    w.stageSealed=true;
    w.sfx('slash',{vol:.9});
    // 什么都停住，只有刀口亮着。
    w.moves.hitstop(.3);
    const from=w.real;
    while(w.real-from<.95) { yield; w.timeScale=Math.min(w.timeScale,.1); }
    // 放开。
    w.timeScale=1; this.dusk=0; this.heat=0; this.stage=0; this.cracks=0; this.lift=this.wash=0; this.flash=1.2;
    slam(w,b.x,b.y,1.7,{dirX:Math.cos(a.angle),dirY:-.6,color:[2.6,1.3,.5],sound:'explode_boss'});
    w.sfx('boss:join_wings',{vol:1}); w.sfx('metamorph_wings',{vol:.9});
    w.fx.flash(.55); w.fx.shockwave(b.x,b.y,900,20,1);
    w.fx.burst(b.x,b.y,90,760,[2.6,.8,.2],1);
    for(let i=0;i<8;i++) this.down(120+94*i,rig.y+(i%3)*80-60,16);
    this.rings.push({x:b.x,y:b.y,at:w.t,power:60});
    // 它松了劲，张开翅膀从机体底下掠过去。
    for(const q of this.pose) { q.fold=0; q.lift=-.3; q.reach=.3; }
    for(const m of rig.wings) m.snap=3;
    const y=rig.y;
    want.rate=5; this.glide.cut();
    yield* this.over(1.25,u=>{ want.y=mix(y,1900,u*u); want.loom=mix(1.95,2.3,u); });
    this.hidden=true;
  }

  // ───── 收场 ─────

  *farewell(_won:boolean):Co {
    const {w,g,rig,want}=this, n=inside(g.rescued,0,5), live=this.live(), p=w.player;
    // 战斗的协程已经收了，这里自己一帧帧推着身子走。天色从头到尾慢慢转成晨光。
    const step=function*(this:PengBattle,co:Co):Co {
      while(!co.next().done) {
        live.next();
        this.dawn=Math.min(1,this.dawn+Clock.dt/8.5);
        const c=this.city;
        // 城晚身子半拍，坐在它背上。
        if(c && this.carrying) { c.x=toward(c.x,rig.x,9,Clock.dt); c.y=rig.y-62*rig.loom; }
        yield;
      }
    }.bind(this);
    this.armed(false); w.stageSealed=true; this.quiet=true;
    this.winds.clear(); this.reset(); this.biting=false; this.dusk=this.heat=this.stage=0; this.hidden=true;
    const {sun}=this, sx=sun.x, sy=sun.y;
    yield* step(this.over(.9));
    g.caption('衡天','鹏走了，没有东西托着天城，它要掉下去了。',2.6);
    w.sfx('boss:bridge_break',{vol:.55});
    yield* step(this.over(2.3,u=>{ sun.x=mix(sx,450,smooth(u)); sun.y=mix(sy,226,smooth(u)); }));
    // 它从云底下绕回来，把整座城驮在背上托起来。
    this.hidden=false; this.carrying=true;
    const city=this.city={x:450,y:1700,scale:.7,lamps:[0,0,0,0,0]};
    Object.assign(want,{x:450,y:1660,loom:1.16,angle:0,rate:3}); this.glide.place(450,1660); this.glide.cut(); rig.loom=1.16; rig.angle=0; this.place();
    this.idle=0;
    let beat=0;
    const flap=(dt:number,vol:number)=>{
      for(const q of this.pose) { q.lift=.42*Math.sin(w.t*4.6); q.reach=.26*Math.cos(w.t*4.6); }
      if((beat-=dt)<=0) { beat=TAU/4.6; w.sfx('boss:wingbeat',{vol,pan:(rig.x-450)/500}); }
    };
    g.caption('小满',n ? '没有掉，鹏把城驮上来了！你看，家家都在点灯。' : '没有掉，鹏把城驮上来了！',3.2);
    w.sfx('boss:cloud_tow',{vol:.7}); w.sfx('boss:join_wings',{vol:.6});
    yield* step(this.over(3,(u,dt)=>{
      want.y=mix(1660,740,1-(1-u)**3); flap(dt,.7);
      if(p.alive) p.y=toward(p.y,Math.max(p.y,1090),2.5,dt);
    }));
    const hover=(sec:number)=>step(this.over(sec,(_,dt)=>{ want.y=740+10*Math.sin(w.t*1.6); flap(dt,.45); }));
    if(!n) {
      g.caption('鹏','下城还黑着，我替你们托一会儿，你们回去点灯。',3.4);
      yield* hover(3.4);
      g.caption('朱雀','风停了。我们回下城，挨家挨户点灯。',3);
      yield* hover(3);
      this.ended=true;
      return;
    }
    const r=w.fx.rng;
    for(let i=0;i<n;i++) {
      const x=city.x+(STREETS[i]-.5)*860*city.scale;
      for(let k=0;k<7;k++) this.lanterns.push({x:x+(r.next()-.5)*70,y:city.y+90-r.next()*120,to:330+r.next()*190,at:w.t+k*.12,size:.5+.4*r.next()});
      w.sfx('lamp',{vol:.7,pan:(x-450)/500});
      this.w.fork(this.over(.7,u=>{ city.lamps[i]=smooth(u); }));
      yield* hover(.42);
    }
    w.sfx('boss:light_street',{vol:.8});
    g.caption('掌门',n===5 ? '五条街的灯都亮着，天城自己浮得住了。' : `下城有${'零一两三四'[n]}条街点着灯，天城自己浮得住了。`,2.8);
    yield* hover(2.2);
    // 城浮住了，它从城底下滑出来，绕一圈往太阳里飞。这回是自己想往哪飞就往哪飞。
    this.carrying=false;
    g.caption('鹏','那我飞走了，谢谢你！',2.4);
    const path=[450,740, 330,960, 110,860, 78,560, 215,330, 450,226], seg=path.length/2-1, last={x:rig.x,y:rig.y-1}, cy=city.y;
    path[1]=rig.y; this.glide.cut();
    yield* step(this.over(4,(u,dt)=>{
      const f=mix(u*u,u,.45)*seg, i=Math.min(seg-1,Math.floor(f)), k=f-i;
      const at=(d:number)=>{ const j=(m:number)=>path[inside(m,0,seg)*2+d], a=j(i-1), b=j(i), c=j(i+1), q=j(i+2);
        return .5*(2*b+(c-a)*k+(2*a-5*b+4*c-q)*k*k+(3*b-a-3*c+q)*k*k*k); };
      want.x=at(0); want.y=at(1); want.loom=mix(1.16,.1,smooth(u*1.05)**.8);
      flap(dt,.6*(1-u*.8));
      // 头朝着飞的方向。
      const hx=at(0)-last.x, hy=at(1)-last.y;
      if(Math.hypot(hx,hy)>.4) { want.angle+=turn(want.angle,Math.atan2(hy,hx)-PI/2)*(1-Math.exp(-dt*6)); rig.angle=want.angle; }
      last.x=at(0); last.y=at(1);
      city.scale=mix(.7,.94,smooth(u)); city.y=mix(cy,740,smooth(u))+5*Math.sin(w.t*1.3)*smooth(u*3);
    }));
    this.hidden=true;
    g.caption('朱雀',n===5 ? '五道雷点亮了下城。看，家家都在亮灯。' : `${n} 道雷送到了下城。还有街巷在等天亮。`,3);
    yield* step(this.over(3,()=>{ city.y=740+5*Math.sin(w.t*1.3); }));
    this.ended=true;
  }

  // ───── 演 ─────

  *play():Co {
    const {w,g,e}=this, start=this.stage;
    g.bg(5,g.rescued); g.bg(6,0); g.bg(7,0);
    e.run(this.live());
    if(start<=1) yield* this.opening();
    this.armed(true);
    if(start<=1) {
      e.data.brushPace=.27;
      yield* g.phase(e,{hp:1900,time:60,name:'鹏 · 振翅'},()=>this.phase1());
    }
    if(start<=2) {
      this.stage=2; this.reset(); this.armed(true);
      e.data.brushPace=.4;
      g.caption('衡天','飞到太阳前面去，让这个人什么都看不见。',3);
      yield* g.phase(e,{hp:2700,time:72,name:'鹏 · 遮日'},()=>this.phase2());
    }
    this.stage=3; this.reset(); this.armed(true);
    e.data.brushPace=.56;
    w.music('finalboss',.6);
    g.caption('鹏','令牌越来越烫，我快听不见自己说话了。',3);
    yield* g.phase(e,{hp:2450,time:72,name:'鹏 · 断令'},()=>this.phase3());
    e.data.brushPace=.12;
    yield* this.finale();
  }

  // ───── 画 ─────

  draw(r:Renderer) {
    const {w,rig}=this, t=w.t, day=this.day, calm=w.brush.reducedMotion ? .35 : 1, night=1-day;
    const blockers=this.hidden||night<.05 ? [] : [{x:rig.x,y:rig.y,r:120*rig.loom},...SIDES.flatMap(s=>[1,2].map(k=>{ const q=rig.along(s,k,30); return {x:q.x,y:q.y,r:62*rig.loom}; }))];
    const dawn=smooth(this.dawn), warm=(a:number,b:number)=>mix(a,b,dawn);
    r.arena={
      image:PENG_ARENA,t,scroll:t*46,shiftX:(450-w.player.x)*.03,
      ambient:[mix(.13,warm(.8,1.02),day),mix(.17,warm(.86,.74),day),mix(.34,warm(.95,.62),day)],billow:15*calm,
      fog:warm(.2,.42),fogColor:[mix(.1,warm(.86,1),day),mix(.14,warm(.92,.76),day),mix(.26,warm(1,.56),day)],windX:34,windY:120,
      lamps:[{x:this.sun.x,y:this.sun.y,radius:warm(760,1250),color:[warm(.55,.95)*day+.16,warm(.36,.5)*day+.07,warm(.12,.16)*day+.02]}],blockers,
      rings:this.rings.slice(-8).map(o=>({x:o.x,y:o.y,r:60+(t-o.at)*620,power:.013*o.power*(1-(t-o.at)/1.5)**2})),
    };
    // 底图还在路上就先起雾，到了再散开。
    this.mist=r.pictures.get(PENG_ARENA) ? Math.max(0,this.mist-Math.min(.05,Math.max(0,w.real-this.seen))/.9) : 1;
    this.seen=w.real;
    drawMist(r,smooth(this.mist),t,[.6*(.3+.7*day),.72*(.3+.7*day),.9*(.35+.65*day)]);
    drawSun(r,this.sun.x,this.sun.y,day,this.cover,t,1-smooth(this.mist),dawn);
    const s=this.shade;
    if(s) shadePeng(r,rig,s.x,s.y,s.scale,s.alpha);
    for(const g of this.winds.gales) drawTufts(r,g,t,day);
    drawLift(r,s?.x??450,Math.max(300,rig.brow.y-20),this.lift,t,calm);
    if(!this.hidden) drawPeng(r,rig,{t,day,flash:Math.max(this.flash*.25,this.e.flash*.2),cracks:this.cracks,heat:this.heat,split:this.split,motion:calm});
    if(this.city) drawCity(r,this.city.x,this.city.y,this.city.scale,this.city.lamps,t,dawn);
    drawBlades(r,this.winds,t,day);
    for(const g of this.winds.gales) drawGale(r,g,t,day,calm);
    drawGusts(r,this.winds,t,day);
    if(this.wash>0) drawWash(r,rig.x,rig.y,this.wash,t,day,calm);
    for(const l of this.lanterns) {
      const a=t-l.at;
      if(a<0) continue;
      drawLantern(r,l.x+14*Math.sin(t*.9+l.y),mix(l.y,l.to,1-Math.exp(-a*1.25))+5*Math.sin(t*1.4+l.x),l.size,smooth(a*3)*(1-smooth((a-9)/2)),t);
    }
  }

  front(r:Renderer) {
    const c=this.cut;
    if(!c) return;
    const age=this.w.real-c.at, a=1-smooth((age-.8)/.7);
    if(a<=0) return;
    const n=c.pts.length/2, path=new Float32Array(c.pts), wide=new Float32Array(n), core=new Float32Array(n);
    for(let i=0;i<n;i++) { const k=Math.sin(PI*(.05+.9*i/(n-1)))**.5; wide[i]=k*(26+70*smooth(age*2)); core[i]=k*(7+5*smooth(age*3)); }
    r.ribbonTop.strip(path,wide,RS.Glow,1.7,.75,.25,a,n);
    r.ribbonTop.strip(path,core,RS.Glow,3,2.7,2.2,a,n);
  }
}

export const Peng:EnemyDef={
  name:'鹏',sprite:'boss-peng-body',hp:1,score:200000,noCollide:true,
  boss:{name:'鹏',phases:3,music:'boss-peng',departure:'lift'},
  *ai(e,g) { yield* new PengBattle(g,e).play(); },
};

// 宝塔：天城立在河心收名字的塔。塔灯照到谁，全塔的弓窗就朝谁放箭；打落的塔檐漂在水上，背后是影子，躲得住也推得动。
// 四段：探灯、钩船、转塔、倒塔。骨架在 boss-pagoda-tower.ts，河面在 boss-pagoda-river.ts，画法在 boss-pagoda-draw.ts。
import type { EnemyDef, Enemy } from '../game/enemy';
import type { World } from '../game/world';
import type { Co, G } from '../game/api';
import type { Renderer } from '../gl/renderer';
import type { BulletStyle } from '../game/bullets';
import type { MusicId } from '../types';
import { PK } from '../gl/particles';
import { PI, TAU, Strokes, clamp01, mix, shareHealth, slam, smooth, sweep, touchStroke, turn, type BossActor } from './boss-kit';
import { REST_PITCH, Tower, project, ringPoint, type Storey, type V3 } from './boss-pagoda-tower';
import { River, type Boat, type Chain, type Eave } from './boss-pagoda-river';
import { PAGODA_RIVER } from '../art/bosses/pagoda';
import { drawPagoda } from './boss-pagoda-draw';

const WARM:[number,number,number]=[2,1.25,.4], HORN:readonly [number,number,number]=[.25,1.15,.95], ARROW:readonly [number,number,number]=[1.7,1.15,.42];
/** 倒在河上时塔底停在哪、塔身拉长几倍。各层首尾相接，灯头正好落在玩家够得着的地方。 */
const LAID_Y=520, LAID_TALL=1.45, LAID_LEN=500;
const Part:EnemyDef={sprite:'boss-pagoda-hit',hp:1,score:0,noCollide:true};
const ease={out:(k:number)=>1-(1-k)**3, in:(k:number)=>k*k*k, both:smooth};

interface Flare { from:{x:number;y:number}; to:Storey; at:number; bend:number }
export interface Lantern { x:number; y:number; vx:number; vy:number; seed:number; at:number; home?:Boat }

export class PagodaBattle implements BossActor {
  ready=false;
  readonly tower:Tower;
  readonly river:River;
  readonly lampPart:Enemy;
  readonly parts:Enemy[];
  phase=0;
  // 画面读的状态。
  curtain=1; shown=1; beam=0; level=0; flash=0; scorch=0; toll=0; slips=1; fall=0; fallAngle=0; fallX=450; fallY=1000;
  /** 砸进河里的那一刻，以及当时塔身压着的那条线。水墙从这条线往两侧掀。 */
  crash=-9; crashLine:{x:number;y:number}[]=[];
  aimX=450; aimY=900;
  private gaze=PI/2; private gazeWant=PI/2; private turnRate=.6; private twin=0; private spread=.17;
  private beamWant=0;
  private readonly strokes:Strokes;
  private exposedTo=0;
  private round=0; private lastShot=-9;
  private hidden=0; private hideout?:Eave;
  private drizzle=0; private nextDrop=0; private dripStep=0;
  private hauling=true; private nextHaul=0; private lastSide=1;
  private nextSupply=0; private side=1;
  private busy=false;
  private slicing?:Storey;
  private flares:Flare[]=[];
  lanterns:Lantern[]=[];
  private nextBolt=6;
  private said=new Set<string>();
  /** 留给拍片和回归看：各种反制成了几次。 */
  readonly tally={推檐:0,撞塔:0,断链:0,救船:0,丢船:0,挡层:0,垫塔:0};

  constructor(readonly w:World,readonly body:Enemy) {
    body.data.staged=body.data.decorative=true;
    body.invulnerable=true;
    body.def.noCollide=true;
    const made=[...[106,91,77,63].map((r,i)=>({...Part,radius:r*.92,hits:[[0,r*.35,r*.8]] as [number,number,number][],name:'塔身'+i})),{...Part,radius:56,name:'塔灯'}]
      .map(def=>{ const p=w.attach(body,def,[0,0],{followRot:false}); p.data.staged=true; p.data.contentRole='part'; p.invulnerable=p.data.decorative=true; return p; });
    this.parts=made;
    this.lampPart=made[4];
    this.tower=new Tower(made);
    this.river=new River(w);
    this.river.onHit=e=>this.strikeWith(e);
    this.strokes=new Strokes(w);
    shareHealth(w,body,made,p=>this.rate(p));
    body.data.actor=this;
    w.r.pictures.load(PAGODA_RIVER);
  }

  get exposed() { return this.w.t<this.exposedTo; }
  private get helpers() { return this.river.boats.filter(b=>b.state==='help'); }

  /** 哪儿挨打、挨多重。露出破绽时翻倍；救下的船把灯打在塔上，瞄得更准。 */
  private rate(p:Enemy) {
    if(!this.phase) return 0;
    const s=this.tower.storeys.find(k=>k.part===p), lamp=p===this.lampPart;
    let k=lamp ? 1 : s!.draw>.4 ? .88 : .7;
    if(this.exposed) k*=lamp && this.fall>=1 ? 2.4 : 1.8;
    if(s && s.out>.5) k*=1.25;
    return k*(1+.1*this.helpers.length);
  }
  private strike(share:number,label:string) {
    const {body,w}=this;
    if(!this.phase || body.hp<=0) return;
    const n=Math.min(body.hp,body.maxHp*share);
    w.journal.hit('counter',n); w.journal.event(label);
    body.hp-=n;
    for(const p of this.parts) p.flash=1;
  }
  private expose(sec:number) { this.exposedTo=Math.max(this.exposedTo,this.w.t+sec); }
  private act(name:string) { this.body.data.action=name; this.w.journal.event('出招 · '+name); }
  private once(id:string,who:string,text:string,sec:number) { if(!this.said.has(id)) { this.said.add(id); this.w.caption(who,text,sec); } }
  private pan(x:number) { return Math.max(-.8,Math.min(.8,(x-450)/620)); }

  // ================================================================ 每帧

  private *live():Co { for(;;) { this.tick(this.w.dt); yield; } }

  private tick(dt:number) {
    const {w,tower,river,body}=this;
    if(!(dt>0)) return;
    if(!this.busy) {
      // 没在出招时把身子放回来。
      const k=1-Math.exp(-dt*3);
      tower.pitch+=(REST_PITCH-tower.pitch)*k; tower.roll+=-tower.roll*k; tower.stretch+=-tower.stretch*k; tower.tall+=(1-tower.tall)*k;
      tower.lift+=-tower.lift*Math.min(1,dt*6); tower.stiff+=(1-tower.stiff)*k;
      this.fall=Math.max(0,this.fall-dt*2); this.toll=Math.max(0,this.toll-dt);
      for(const s of tower.storeys) { s.kink*=1-k; s.jog*=1-k; s.want*=1-k; s.out=Math.max(0,s.out-dt*1.6); }
    }
    this.beam+=(this.beamWant-this.beam)*Math.min(1,dt*5);
    this.flash=Math.max(0,this.flash-dt*2.6);
    tower.look=Math.max(-1,Math.min(1,-turn(PI/2,this.gaze)*1.15));
    tower.pose(dt);
    this.slash();
    this.look(dt);
    river.tick({x:tower.bx,y:tower.by},dt);
    this.haulTick(dt);
    this.archers(dt);
    this.flareTick();
    this.lanternTick(dt);
    this.supply();
    this.drip();
    this.shimmer();
    this.storm(dt);
    this.press();
    body.x=tower.bx; body.y=tower.by-130;
    for(const [i,s] of tower.storeys.entries()) this.place(s.part,s.x,s.y,s.k,i);
    this.place(this.lampPart,tower.lens.x,tower.lens.y,tower.lens.k,4);
  }
  private place(p:Enemy,x:number,y:number,k:number,i:number) {
    const {body}=this;
    p.offX=x-body.x; p.offY=y-body.y; p.x=x; p.y=y; p.scaleX=p.scaleY=k;
    const on=this.phase>0 && this.ready && !(i<4 && this.tower.lift>120);
    p.invulnerable=p.data.decorative=!on;
    p.maxHp=body.maxHp; p.hp=Math.max(1,body.hp);
  }

  /** 灯追着人走，转得有快慢；人躲进影子，它就盯住那片檐。 */
  private look(dt:number) {
    const {w,tower,river}=this, p=w.player, {lens}=tower;
    this.gaze+=Math.max(-this.turnRate*dt,Math.min(this.turnRate*dt,turn(this.gaze,this.gazeWant)));
    this.spread=.165+.03*this.level;
    const angles=this.twin>.01 ? [this.gaze-this.twin,this.gaze+this.twin] : [this.gaze];
    const extra=tower.storeys.filter(s=>s.out>.6).map(s=>({x:s.at.x,y:s.at.y,r:105}));
    river.light(lens,angles,this.spread,this.beam,this.scorch,extra,{x:tower.bx,y:tower.by,glow:this.shown*(.22+.16*this.level+.25*this.beam)});
    if(this.beam>.2) w.r.partHigh.emitRaw(lens.x,lens.y,0,0,.05,0,0,104*lens.k,104*lens.k,0,0,1.5,.92,.36,.38*this.beam,1.5,.92,.36,PK.Dot);
    // 躲在谁背后。
    const cone=river.cones[0];
    const shade=cone && !river.lit(p.x,p.y) ? river.shaded(cone,p.x,p.y) : undefined;
    this.hideout=shade && river.eaves.find(e=>e.x===shade.x && e.y===shade.y);
    this.hidden=this.hideout ? this.hidden+dt : 0;
  }

  /** 弓窗：照到人，从下往上一层层转过去拉弦；一进影子立刻松弦。躲久了，它就朝那片檐放箭。 */
  private archers(dt:number) {
    const {w,tower,river}=this, p=w.player;
    const armed=this.phase>0 && this.ready && this.beam>.5 && !this.exposed && p.alive;
    const lit=armed && river.lit(p.x,p.y), dig=armed && !lit && this.hideout && this.hidden>1.1;
    const live=Math.min(4,1+this.phase+(this.phase===2?this.level:0));
    const time=[1,.98,.88,.8,.7][this.phase]*w.difficulty.warn;
    if(lit) { this.aimX=p.x; this.aimY=p.y; } else if(dig) { this.aimX=this.hideout!.x; this.aimY=this.hideout!.y; }
    for(const [i,s] of tower.storeys.entries()) {
      s.blind=Math.max(0,s.blind-dt);
      const glow=this.phase ? .3+.22*this.level+(lit?.35:0) : this.shown>.6 ? .3 : 0;
      s.bright+=(glow-s.bright)*Math.min(1,dt*3);
      const can=(lit||dig) && i<live && s.blind<=0 && s.out<.1 && s!==this.slicing;
      if(!can) {
        if(s.draw>.35) w.sfx('boss:paper_swift',{vol:.22,pan:this.pan(s.x)});
        s.draw=Math.max(0,s.draw-dt*6); s.rest=.1+i*.17;
        continue;
      }
      if(s.rest>0) { s.rest-=dt; continue; }
      if(s.draw===0) w.sfx('boss:hinge',{vol:.22,pan:this.pan(s.x)});
      s.draw=Math.min(1,s.draw+dt/time);
      if(s.draw<1) continue;
      this.loose(i,s,!!dig);
      s.draw=0; s.rest=(dig ? .95 : .5)/w.difficulty.aggression;
    }
  }
  private loose(i:number,s:Storey,dig:boolean) {
    const {w}=this;
    if(w.t-this.lastShot>.85) this.round++;
    this.lastShot=w.t;
    const aim=this.tower.windows(i).sort((a,b)=>b.face-a.face).slice(0,this.phase>=3?4:3);
    for(const [n,k] of aim.entries()) {
      const a=Math.atan2(this.aimY-k.y,this.aimX-k.x)+(dig ? 0 : (n-(aim.length-1)/2)*.055*(i%2?-1:1));
      const b=this.shoot(k.x,k.y,a,350+28*this.phase,{shape:'rice',color:ARROW,size:11});
      if(b) b.data.volley=this.round;
      w.fx.burst(k.x,k.y,3,120,WARM,.25);
    }
    w.sfx('enemy_shot',{vol:.5,pan:this.pan(s.x)});
  }
  private shoot(x:number,y:number,a:number,speed:number,style:BulletStyle={}) {
    const {w}=this;
    if(x<-20||x>920||y<20||y>1180||w.bulletCount()>=Math.round(150*w.difficulty.count)) return;
    if(Math.hypot(w.player.x-x,w.player.y-y)<Math.max(105,speed*.5)) return;
    return w.shoot(x,y,a,speed,{life:7,...style,update:this.river.block});
  }

  /** 雨水从转着的檐角甩下来，两股慢弹，方位就是檐角的方位。 */
  private drip() {
    const {w,tower}=this;
    if(!this.phase || !this.drizzle || this.exposed || w.t<this.nextDrop) return;
    this.nextDrop=w.t+this.drizzle/w.difficulty.count;
    const n=this.dripStep++, s=tower.storeys[n%2], a=s.yaw+(n*3%8+.5)*PI/4;
    if(s.out>.1) return;
    // 后两段塔转得急，四个檐角一起甩。
    for(const d of this.phase>=3 ? [0,PI/2,PI,PI*1.5] : [0,PI]) {
      const q=project(ringPoint(s.frame,a+d,s.r*1.5,s.h));
      this.shoot(q.x,q.y,Math.atan2(q.y-s.y+40,(q.x-s.x)*1.1),105+12*this.phase,{shape:'rice',color:HORN,size:9});
    }
  }

  /** 窗光和船灯落在水上，被波纹切成一片碎亮。 */
  private shimmer() {
    const {w,tower,river}=this, {rng}=w.fx;
    const spot=(x:number,y:number,k:number)=>{ for(const d of [-1,0,1]) w.r.partLow.emitRaw(x+d*7,y+d*rng.range(-1,1),rng.range(-8,8),6,.32,0,0,d?6:9,3,0,0,1.5*k,.74*k,.2*k,.55,.8*k,.3*k,.06*k,PK.Dot); };
    const glow=(1-clamp01(tower.lift/300))*(.3+.2*this.level+.4*this.beam)*this.shown*this.curtain;
    if(glow>.1 && this.fall<=0 && this.baseGone===Infinity) for(let i=0;i<2;i++) { const q=rng.next(); spot(tower.bx+rng.range(-100,100)*(1-.4*q),tower.by+56+190*q,glow*(1-.7*q)); }
    if(w.frameNo%3===0) for(const o of river.boats) if(o.lamp>.1) spot(o.x-Math.sin(o.angle)*96+rng.range(-14,14),o.y+Math.cos(o.angle)*96+rng.range(-4,34),o.lamp*o.alpha*.6*this.curtain);
  }

  private storm(dt:number) {
    this.nextBolt-=dt;
    if(this.nextBolt<0) {
      this.nextBolt=this.phase===4 ? 5+3*this.w.fx.rng.next() : 10+6*this.w.fx.rng.next();
      this.flash=this.w.brush.reducedMotion ? .25 : .8;
      this.w.sfx('thunder',{vol:.3,pan:this.w.fx.rng.range(-.5,.5)});
    }
  }

  // ================================================================ 漂檐

  /** 场上不够两片就再震落一截，轮流落在两边。提前落水，上一片沉的时候这一片已经漂着了。 */
  private supply() {
    const {w,river}=this;
    if(!this.phase || this.fall>0 || w.t<this.nextSupply) return;
    const have=river.eaves.filter(e=>e.state!=='sink' && e.y<930 && (e.hp>1 || e.state!=='float')).length;
    if(have>=(this.phase===1?1:2)) return;
    this.nextSupply=w.t+(this.phase===1?2.6:3.4);
    this.shake();
  }
  private shake(x?:number,y?:number) {
    const {w,tower,river}=this;
    this.side=-this.side;
    const tx=x??450+this.side*(130+90*w.rng.next()), ty=y??700+70*w.rng.next();
    for(const i of [0,1,2,3]) {
      const s=tower.storeys[i];
      if(s.out>.1) continue;
      const from=tower.shed(i,tx>450?PI*.25:PI*.75,this.phase>=3?3:5);
      if(!from) continue;
      river.drop(from,tx,ty);
      s.vr+=(tx>450?-1:1)*1.4;
      return;
    }
    // 塔上的瓦掉光了，上游漂下来一截。
    river.drop({x:tx,y:-90,z:60},tx,Math.min(ty,460),1.5);
  }

  /** 松手时看这一笔推了哪片檐、有没有划在链子上。 */
  private slash() {
    const pts=this.strokes.take(), {w,river}=this;
    if(!pts || !this.phase && !this.asking) return;
    if(this.asking) { if(this.river.crossed(this.asking,pts,44)) this.cutBy=true; return; }
    const n=pts.length, dx=pts[n-2]-pts[0], dy=pts[n-1]-pts[1], long=Math.hypot(dx,dy);
    let best:Eave|undefined, near=1e9;
    for(const e of river.eaves) if(e.state==='float') {
      const t=touchStroke(pts,e.x,e.y,this.river.radius(e)+34);
      if(t && t.distance<near) { near=t.distance; best=e; }
    }
    if(best && long>45) this.push(best,Math.atan2(dy,dx),long);
    for(const k of river.chains) if(k.state==='tow') {
      const at=river.crossed(k,pts);
      if(!at || best && this.lastPush===best) continue;
      // 铁链粗，一笔砍不断，但船能往回退一截。
      k.hits++; k.strain=1; k.boat!.slip=.9; k.boat!.jolt=1;
      w.fx.burst(at.x,at.y,22,330,[2.2,1.5,.6],.45); w.fx.impulse(0,5);
      w.sfx('ricochet',{pan:this.pan(at.x)}); w.sfx('boss:paper_hook',{vol:.6,pan:this.pan(at.x)});
      if(k.hits>=3) this.snap(k,at);
    }
    this.lastPush=undefined;
  }
  private lastPush?:Eave;

  private push(e:Eave,a:number,long:number) {
    const {w,river,tower}=this;
    this.tally.推檐++;
    this.lastPush=e;
    let aim:Eave['aim'], score=1e9;
    const offer=(at:()=>{x:number;y:number}|undefined,bias=0)=>{
      const p=at(); if(!p) return;
      const off=Math.abs(turn(a,Math.atan2(p.y-e.y,p.x-e.x))), s=off*430+Math.hypot(p.x-e.x,p.y-e.y)*.6+bias;
      if(off<.72 && s<score) { score=s; aim=at; }
    };
    // 链子优先，其次是抽出来的那层，再是塔身。推的方向得大致对得上。
    for(const k of river.chains) if(k.state==='tow') for(const i of [4,7,10]) offer(()=>k.state==='tow'?k.line[i]:undefined,-260);
    for(const s of tower.storeys) offer(()=>({x:s.x,y:s.y+20}),s.out>.5?-300:0);
    e.vx=Math.cos(a); e.vy=Math.sin(a); e.spin=(Math.cos(a)<0?-1:1)*6;
    w.fx.burst(e.x,e.y,26,340,[.5,.9,.9],.6); w.fx.impulse(Math.cos(a)*7,Math.sin(a)*7);
    w.fx.push(e.x,e.y,e.vx*700,e.vy*700,120);
    river.wave(e.x,e.y,300,0,.7);
    w.sfx('boss:surf',{vol:.8,pan:this.pan(e.x)}); w.sfx('rush',{vol:.5,pan:this.pan(e.x)});
    if(aim && long>90) { e.state='shot'; e.at=w.t; e.aim=aim; w.journal.event('推檐撞出'); }
    else { const v=mix(300,620,clamp01(long/220)); e.vx*=v; e.vy*=v; w.journal.event('挪檐'); }
  }

  /** 檐撞上了东西。返回 true 就地撞碎。 */
  private strikeWith(e:Eave) {
    const {w,river,tower}=this, shot=e.state==='shot';
    for(const k of river.chains) if(k.state==='tow' && river.touching(k,e.x,e.y,river.radius(e)*.75)) {
      this.snap(k,e,!shot);
      return true;
    }
    if(!shot || !this.phase) return false;
    for(const s of tower.storeys) {
      const out=s.out>.5, r=s.r*s.k*(out?1.2:1)+38;
      if(Math.hypot(e.x-s.x,(e.y-s.y)*(out?1:1.15))>r) continue;
      const dir={dirX:e.vx/1300,dirY:e.vy/1300};
      if(out) { this.parry(s,.12); slam(w,s.x,s.y,.9,dir); return true; }
      this.tally.撞塔++;
      slam(w,e.x,e.y,.75,dir);
      w.sfx('boss:bronze',{vol:.9,pan:this.pan(s.x)});
      this.strike(.085,'推檐撞塔');
      this.expose(1.9);
      // 撞着的那层猛地一歪，窗里的弓全散了。
      s.vr+=(e.vx>0?1:-1)*5; s.vp-=3; for(const q of tower.storeys) { q.draw=0; q.rest=.9; }
      this.flicker(1.1);
      return true;
    }
    return false;
  }
  private flickerTo=0;
  private flicker(sec:number) { this.flickerTo=Math.max(this.flickerTo,this.w.t+sec); }

  // ================================================================ 钩船

  private haulTick(dt:number) {
    const {w,river,tower}=this;
    for(const k of river.chains) {
      const a=project(ringPoint(tower.base,PI/2-k.side*.95,150,22)), root:V3={x:a.x,y:a.y,z:a.z+10}, age=w.t-k.at;
      // 平时垂在塔脚边，塔一动它就荡。
      k.vs+=(-k.swing*26-k.vs*2.6-tower.glide.vx*.006*26*.02)*dt+(tower.storeys[0].vr*.4+tower.storeys[0].spin*.03)*dt*6; k.swing+=k.vs*dt;
      const idle:V3={x:root.x+k.side*22+Math.sin(k.swing)*80,y:root.y+112+tower.lift*.12,z:root.z-6};
      k.strain=Math.max(0,k.strain-dt*1.2);
      if(k.state==='rest') { k.grip=undefined; k.open+=(-k.open)*Math.min(1,dt*4); river.span(k,root,idle,8,7); k.alpha=1; continue; }
      const o=k.boat!, bow:V3={x:o.x+Math.sin(o.angle)*74,y:o.y-Math.cos(o.angle)*74,z:24};
      if(k.state==='cast') {
        const q=clamp01(age/.55), e=ease.in(q)*.35+q*.65;
        k.open=1;
        river.span(k,root,{x:mix(k.from.x,bow.x,e),y:mix(k.from.y,bow.y,e),z:24+160*Math.sin(q*PI)},30*(1-q)-60*Math.sin(q*PI));
        if(q>=1) {
          k.state='tow'; k.at=w.t; k.hits=0; k.strain=1; k.open=0; o.state='tow'; o.at=w.t; o.jolt=1;
          w.sfx('boss:paper_grab',{vol:.9,pan:this.pan(o.x)}); w.sfx('boss:cloud_tow',{vol:.8,pan:this.pan(o.x)});
          w.fx.burst(bow.x,bow.y,20,280,[2,1.3,.5],.45); w.fx.shake(.18);
          river.wave(o.x,o.y,220,0,.6);
        }
      } else if(k.state==='tow') {
        k.grip=o.angle; k.strain=Math.max(k.strain,.45);
        river.span(k,root,bow,14);
        // 一顿一顿地往回拽。船头朝着塔，船尾左右甩。
        const dx=root.x-o.x, dy=root.y+60-o.y, d=Math.hypot(dx,dy)||1, tug=.45+.9*Math.max(0,Math.sin(age*2.6))**2;
        o.slip=Math.max(0,o.slip-dt);
        const v=o.slip>0 ? -95*o.slip : (this.phase===2?66:78)*tug*Math.min(1,age*1.5);
        o.x+=dx/d*v*dt; o.y+=dy/d*v*dt;
        o.angle+=turn(o.angle,Math.atan2(dy,dx)+PI/2+.22*Math.sin(age*2.2))*Math.min(1,dt*3);
        if(w.frameNo%9===0) river.spray(o.x,o.y+50,2,150);
        if(d<70) this.swallow(k,o);
      } else {
        // 断了：塔这头抽回去，钩子那头掉进水里。
        const q=clamp01(age/.6), end:V3={x:mix(k.from.x,idle.x,ease.out(q))+k.side*90*Math.sin(q*PI),y:mix(k.from.y,idle.y,ease.out(q))-70*Math.sin(q*PI),z:60*Math.sin(q*PI)+10};
        river.span(k,root,end,-40*Math.sin(q*PI));
        if(q>=1) { k.state='rest'; k.boat=undefined; k.vs+=k.side*4; }
      }
    }
    if(this.hauling && this.phase>=2 && this.ready && w.t>=this.nextHaul) this.cast();
    const flick=w.t<this.flickerTo;
    this.beamWant=this.dark ? 0 : flick ? .15+.5*Math.max(0,Math.sin(w.t*31)) : 1;
  }
  private dark=true;

  private cast() {
    const {w,river}=this;
    if(this.fall>0 || this.tower.lift>10 || river.chains.some(k=>k.state!=='rest') || river.boats.some(b=>b.state==='drift')) return;
    if(this.helpers.length>=3) { this.nextHaul=1e9; return; }
    const crowd=this.helpers.reduce((n,b)=>n+b.side,0);
    this.lastSide=crowd ? -Math.sign(crowd) : -this.lastSide;
    const b=river.launch(this.lastSide), k=river.chains[this.lastSide<0?0:1];
    this.nextHaul=1e9;
    w.fork(this.hookBoat(k,b));
  }
  private *hookBoat(k:Chain,b:Boat):Co {
    const {w}=this;
    yield* w.wait(1.5);
    // 先把钩子抡起来，再甩出去。
    w.sfx('boss:paper_hook',{vol:.7,pan:this.pan(b.x)});
    for(let t=0;t<.7;t+=w.dt) { k.vs+=k.side*-30*w.dt; k.open=clamp01(t/.5); yield; }
    k.from={...k.line[k.line.length-1]}; k.boat=b; k.state='cast'; k.at=w.t;
    w.sfx('boss:paper_swift',{pan:this.pan(b.x)});
    this.once('hook','老盾','它又去钩船了！那条链子锈成这样，我看经不起一撞。',3.4);
  }

  private snap(k:Chain,at:{x:number;y:number},byWave=false) {
    const {w,river}=this, o=k.boat!;
    this.tally.断链++; this.tally.救船++;
    k.from={x:at.x,y:at.y,z:30}; k.state='snap'; k.at=w.t; k.strain=1;
    o.state='free'; o.at=w.t; o.jolt=1;
    slam(w,at.x,at.y,.6,{dirY:-1,color:[2,1.4,.6]});
    w.sfx('boss:paper_cut',{pan:this.pan(at.x)}); w.sfx('boss:boat_free',{pan:this.pan(o.x)});
    river.wave(at.x,at.y,280,0,.9);
    this.nextHaul=w.t+(this.phase===2?5.5:9);
    this.tower.storeys[0].vr+=k.side*3.4; this.tower.storeys[0].vp-=2.4;
    if(!this.phase) return;
    this.strike(.07,byWave ? '借浪断链' : '撞断锁链');
    this.expose(1.6); this.flicker(.8);
    w.player.ink=Math.min(1,w.player.ink+.2);
    this.once('free','小满','船松开了！你们先靠边，把灯给我照着塔上的窗户！',3.2);
  }

  private swallow(k:Chain,o:Boat) {
    const {w,river,tower}=this;
    this.tally.丢船++;
    river.boats=river.boats.filter(b=>b!==o);
    k.state='rest'; k.boat=undefined;
    this.level=Math.min(3,this.level+1);
    this.nextHaul=w.t+6;
    // 灯火顺着塔身一层层往上窜，到顶上灯就更亮。
    for(const [i,s] of tower.storeys.entries()) { s.bright=2.4-i*.3; s.blind=0; }
    this.flash=.35;
    slam(w,tower.bx,tower.by,.5,{dirY:-1,color:WARM,sound:'boss:jaws'});
    w.sfx('lamp',{vol:.9}); w.fx.charge(tower.lens.x,tower.lens.y,150,.7,WARM);
    this.once('lost','小满','船被它吞进去了，灯又亮了一截！下一艘不能再丢了。',3);
  }

  // ================================================================ 帮忙的船

  private flareTick() {
    const {w,tower}=this;
    if(this.phase && !this.exposed) for(const b of this.helpers) if(w.t>=b.next) {
      b.next=w.t+6.4+1.6*w.rng.next();
      const s=tower.storeys.filter(k=>k.blind<=0 && k.out<.1).sort((a,c)=>c.draw-a.draw)[0];
      if(!s) continue;
      this.flares.push({from:{x:b.x,y:b.y-30},to:s,at:w.t,bend:b.side*-120});
      w.sfx('lamp',{vol:.5,pan:this.pan(b.x)});
    }
    for(const f of [...this.flares]) {
      const k=(w.t-f.at)/.85, q=clamp01(k), x=mix(f.from.x,f.to.x,q)+f.bend*Math.sin(q*PI), y=mix(f.from.y,f.to.y,q)-90*Math.sin(q*PI);
      for(let i=0;i<2;i++) w.r.partHigh.emitRaw(x+w.fx.rng.range(-6,6),y+w.fx.rng.range(-6,6),w.fx.rng.range(-30,30),30,.4,0,0,15,3,0,0,2.2,1.1,.3,.8,1.2,.3,.05,PK.Ember);
      w.r.partHigh.emitRaw(x,y,0,0,.05,0,0,34,30,0,0,2.4,1.6,.7,.9,2,1,.3,PK.Dot);
      if(k<1) continue;
      this.flares=this.flares.filter(n=>n!==f);
      // 火光晃进窗里，这一层好一会儿拉不开弓。
      f.to.blind=4.2; f.to.draw=0; f.to.part.flash=.8;
      w.fx.burst(x,y,26,300,WARM,.6); w.fx.shockwave(x,y,120,5,.35);
      w.sfx('explode_s',{vol:.6,pan:this.pan(x)});
      this.strike(.012,'灯船晃窗');
    }
  }

  // ================================================================ 出招

  private *over(sec:number,step:(k:number,dt:number)=>void):Co {
    for(let t=0;;) { t+=this.w.dt; const k=clamp01(t/sec); step(k,this.w.dt); if(k>=1) return; yield; }
  }
  private begin(name:string) { this.busy=true; this.act(name); }
  /** 人在哪边，灯就慢慢追过去。 */
  private hunt(rate:number) {
    const {w,tower}=this, p=w.player, {lens}=tower;
    this.turnRate=rate;
    if(this.hideout) { this.gazeWant=Math.atan2(this.hideout.y-lens.y,this.hideout.x-lens.x)+.03*Math.sin(w.t*1.7); return; }
    this.gazeWant=Math.max(.25,Math.min(PI-.25,Math.atan2(p.y-lens.y,p.x-lens.x)));
  }

  /** 探灯扫河：塔在河上慢慢游，灯追着人走。 */
  private *search(sec:number):Co {
    const {tower,w}=this, x0=tower.x, y0=tower.y, dir=w.player.x>450?1:-1, n=this.phase;
    this.begin('探灯扫河');
    this.drizzle=[0,.62,.5,.42,.36][n];
    yield* this.over(sec,k=>{
      const t=k*sec, blend=smooth(t/1.1);
      tower.x=mix(x0,450+dir*165*Math.sin(t*.8),blend); tower.y=mix(y0,530+26*Math.sin(t*1.1),blend);
      tower.pitch=REST_PITCH+.07*Math.sin(t*1.4); tower.roll=.05*Math.sin(t*.9+1);
      this.hunt([0,.52,.6,.7,.8][n]);
    });
    this.busy=false;
  }

  /** 蹲下、跳起、砸下来。落点先看见影子，砸出两圈水弹，浪把檐往外推。 */
  private *stomp():Co {
    const {w,tower,river}=this, n=this.phase, p=w.player;
    this.begin('跃塔砸河');
    this.drizzle=0;
    const p0=tower.pitch, x0=tower.x, y0=tower.y;
    w.sfx('boss:inhale',{vol:.8,pan:this.pan(x0)});
    yield* this.over(.62*w.difficulty.warn,(k)=>{
      tower.pitch=mix(p0,.92,ease.out(k)); tower.stretch=-.11*ease.out(k); tower.y=y0+18*k; tower.roll=.05*Math.sin(k*40)*k;
      if(w.frameNo%2===0) river.spray(tower.bx,tower.by+20,3,240);
      this.hunt(.5);
    });
    w.sfx('boss:surf',{pan:this.pan(x0)}); w.sfx('rush',{vol:.8});
    river.spray(x0,y0,40,620); river.wave(x0,y0,360,0,1);
    const tx=Math.max(230,Math.min(670,p.x)), ty=Math.max(520,Math.min([0,640,680,720,760][n],p.y-210));
    yield* this.over(.62,k=>{
      const e=ease.out(k);
      tower.lift=330*e; tower.x=mix(x0,tx,smooth(k)); tower.y=mix(y0+18,ty,smooth(k)); tower.stretch=mix(-.11,.24,e); tower.pitch=mix(.92,.42,e);
    });
    // 悬一下，影子收紧。
    yield* this.over(.34*w.difficulty.warn,k=>{ tower.lift=330+14*Math.sin(k*PI); tower.roll=.035*Math.sin(k*50); tower.stretch=mix(.24,.3,k); });
    tower.stiff=1.5;
    yield* this.over(.15,k=>{ tower.lift=330*(1-ease.in(k)); tower.stretch=mix(.3,-.16,k); });
    slam(w,tower.x,tower.y,1,{color:[.6,.9,1]});
    w.sfx('boss:bronze',{vol:.7,pan:this.pan(tower.x)}); w.sfx('boss:bridge_splash',{pan:this.pan(tower.x)});
    river.spray(tower.x,tower.y+20,70,800); river.wave(tower.x,tower.y,430,330,1.7); river.wave(tower.x,tower.y,300,0,1);
    if(p.alive && Math.hypot(p.x-tower.x,(p.y-tower.y)*1.5)<165) w.sweepHit(this.lampPart,p.x,p.y,40);
    const count=Math.round((16+3*n)*w.difficulty.count), gap=w.rng.next()*TAU;
    for(const [q,v] of n>=3 ? [[0,150],[.5,205],[0,262]] : [[0,150],[.5,212]]) for(let i=0;i<count;i++) {
      const a=gap+(i+q)*TAU/count;
      // 每圈留三道缺口，错开的两圈能连成弯道。
      if(Math.abs(turn(0,(a-gap)*3-q*1.6))<.62) continue;
      this.shoot(tower.x+Math.cos(a)*130,tower.y+Math.sin(a)*86,a,v,{shape:'orb',color:'cyan',size:9});
    }
    this.expose(1.05);
    yield* this.over(1.05/w.difficulty.aggression,k=>{ tower.stretch=-.16*Math.cos(k*16)*(1-k)**2; tower.pitch=.42+(REST_PITCH-.42)*k+.12*Math.sin(k*13)*(1-k); this.hunt(.45); });
    tower.stiff=1;
    this.busy=false;
  }

  /** 拧紧再甩开：檐角把瓦片一圈圈甩出来。 */
  private *fling():Co {
    const {w,tower}=this, n=this.phase, dir=w.player.x>tower.x?1:-1, x0=tower.x, y0=tower.y;
    this.begin('旋檐甩瓦');
    this.drizzle=0;
    w.sfx('boss:hinge',{pan:this.pan(x0)});
    yield* this.over(.8*w.difficulty.warn,k=>{
      for(const [i,s] of tower.storeys.entries()) s.want=-dir*(2.4+i*.5)*Math.sin(k*PI*.6);
      tower.roll=-dir*.2*ease.out(k); tower.pitch=REST_PITCH-.16*k; tower.x=x0-dir*40*smooth(k); this.hunt(.4);
    });
    w.sfx('boss:paper_swift',{pan:this.pan(x0)}); w.sfx('boss:wingbeat',{vol:.8});
    const waves=3+Number(n>=3);
    for(let v=0;v<waves;v++) {
      for(const [i,s] of tower.storeys.entries()) { s.want=dir*(9-i); s.spin=dir*(8-i); }
      if(v===0) this.shake(450+dir*(150+60*w.rng.next()));
      const rows=n>=2 ? [0,1,2] : [0,1];
      for(const i of rows) {
        const s=tower.storeys[i];
        for(let j=0;j<8;j++) {
          const a=s.yaw+(j+.5)*PI/4, q=project(ringPoint(s.frame,a,s.r*1.5,s.h)), out=Math.atan2((q.y-s.y)*1.7+34,q.x-s.x);
          // 只往下半场甩，檐背后那一半落在塔后面。
          if(Math.sin(out)<.05) continue;
          for(const d of [0,1]) this.shoot(q.x,q.y,out+dir*.1*d,170+d*42+v*14,{shape:'crystal',color:HORN,size:10,angVel:dir*.12});
        }
      }
      w.sfx('enemy_shot_big',{vol:.6,pan:this.pan(x0)}); w.fx.impulse(dir*8,2);
      const r0=-dir*.2, r1=dir*.24;
      yield* this.over(.38,k=>{ tower.roll=v===0 ? mix(r0,r1,ease.out(k)) : r1*Math.cos((v-1+k)*PI*.9); tower.y=y0+18*Math.sin(k*PI); });
    }
    this.expose(.9);
    for(const s of tower.storeys) s.want=0;
    const r=tower.roll;
    yield* this.over(.95/w.difficulty.aggression,k=>{ tower.roll=r*(1-smooth(k))+.07*Math.sin(k*14)*(1-k); tower.pitch=mix(tower.pitch,REST_PITCH,k*.2); this.hunt(.5); });
    this.busy=false;
  }

  /** 摇铃：塔身左右大摆，每摆到头响一声，浪和弹一圈圈推过来。檐背后没有弹。 */
  private *ringBells():Co {
    const {w,tower,river}=this, n=this.phase, x0=tower.x, y0=tower.y, tolls=n>=3?4:3;
    this.begin('摇铃推浪');
    this.drizzle=0;
    yield* this.over(.7*w.difficulty.warn,k=>{ this.toll=k*.6; tower.roll=.26*ease.out(k); tower.x=mix(x0,450,smooth(k)); tower.y=mix(y0,515,smooth(k)); this.hunt(.4); });
    const xx=tower.x, yy=tower.y;
    for(let i=0;i<tolls;i++) {
      const from=i%2?-.26:.26;
      this.toll=1;
      yield* this.over(.42,k=>{ tower.roll=from*Math.cos(k*PI); tower.x=xx-from*90*Math.sin(k*PI); this.hunt(.4); });
      w.sfx('boss:bronze',{vol:1,pan:this.pan(tower.bx-from*400)});
      w.fx.shockwave(tower.bx,tower.by-60,330,8,.6); w.fx.impulse(-from*30,3); w.fx.shake(.16);
      river.wave(tower.bx,tower.by,365,300+30*n,1.5);
      const count=Math.round((21+3*n)*w.difficulty.count);
      for(let j=0;j<count;j++) {
        const a=(j+(i%2)*.5)*TAU/count;
        if(Math.sin(a)<-.35 || (j+i*3)%9<2) continue;
        this.shoot(tower.bx+Math.cos(a)*120,tower.by+Math.sin(a)*80,a,205+10*n,{shape:'ring',color:'gold',size:10});
      }
      yield* this.over(.3,()=>this.hunt(.4));
    }
    this.expose(1);
    const r=tower.roll;
    yield* this.over(1/w.difficulty.aggression,k=>{ this.toll=1-k; tower.roll=r*Math.cos(k*9)*(1-k); this.hunt(.5); });
    this.toll=0;
    this.busy=false;
  }

  /** 逐层对转：每层朝相反方向转，窗口的灯火甩成两组交叉的旋臂。 */
  private *whirl(sec:number):Co {
    const {w,tower}=this, n=this.phase, x0=tower.x, y0=tower.y;
    this.begin('逐层对转');
    this.drizzle=0;
    w.sfx('boss:hinge',{vol:1,pan:this.pan(x0)});
    yield* this.over(.75*w.difficulty.warn,k=>{ tower.stretch=.42*ease.out(k); tower.y=mix(y0,610,smooth(k)); for(const [i,s] of tower.storeys.entries()) s.want=(i%2?-1:1)*3.4*k; this.hunt(.4); });
    let next=0, step=0;
    yield* this.over(sec,k=>{
      const t=k*sec;
      tower.x=mix(x0,450+130*Math.sin(t*.9),smooth(t)); tower.y=610+30*Math.sin(t*1.3);
      tower.stretch=.42+.05*Math.sin(t*5);
      this.hunt([0,.5,.5,.55,.65][n]);
      next-=w.dt;
      if(next>0) return;
      next+=[0,.17,.17,.15,.125][n]/w.difficulty.count;
      const i=step++%(n>=4?4:3), s=tower.storeys[i], dir=i%2?-1:1;
      for(const j of [0,4]) {
        const a=s.yaw+j*PI/4, q=project(ringPoint(s.frame,a,s.r,s.h*.5));
        this.shoot(q.x,q.y,Math.atan2(Math.sin(a),Math.cos(a)),135+14*n+i*8,{shape:'rice',color:dir>0?'amber':HORN,size:10,angVel:-dir*.16});
      }
    });
    for(const s of tower.storeys) s.want=0;
    w.sfx('boss:bridge_break',{vol:.6});
    this.expose(1.1);
    yield* this.over(1.05/w.difficulty.aggression,k=>{ tower.stretch=.42*(1-ease.out(k*1.6>1?1:k*1.6))-.06*Math.sin(k*18)*(1-k); });
    tower.stretch=0;
    this.busy=false;
  }

  /** 抽层横扫：把中间一层抽出来，转成一只飞轮，贴着人那一行扫过去再绕回来。 */
  private *slice(index:number,passes=1):Co {
    const {w,tower,river}=this, s=tower.storeys[index], p=w.player, side=p.x>450?-1:1;
    this.begin('抽层横扫');
    this.drizzle=this.phase===4 ? .3 : .4;
    this.slicing=s; this.parried=false;
    const home=()=>({x:s.frame.o.x,y:s.frame.o.y,z:s.frame.o.z});
    w.sfx('boss:hinge',{vol:1,pan:this.pan(tower.bx)}); w.sfx('boss:paper_hook',{vol:.7});
    s.at={...home()}; s.tilt=1.25;
    const a0={...s.at};
    const wall=450+side*340, lane=Math.max(520,Math.min(1010,p.y));
    let was:{x:number;y:number}[]=[];
    const hit=()=>{
      const now=[{x:s.at.x-s.r*.55,y:s.at.y},{x:s.at.x+s.r*.55,y:s.at.y}];
      if(was.length) sweep(w,s.part,was,now,s.r*.86);
      was=now;
      for(const e of river.cover) if(!this.parried && Math.hypot(e.x-s.at.x,e.y-s.at.y)<s.r+river.radius(e)*.8) {
        // 撞在漂檐上：檐碎了，这一层也被弹飞。
        river.smash(e); slam(w,(e.x+s.at.x)/2,e.y,.8,{dirX:-side,dirY:0}); this.parry(s,.06);
      }
    };
    // 蓄：塔往回一缩，这一层越转越快，挪到边上跟人对齐。
    yield* this.over(.95*w.difficulty.warn,(k)=>{
      const e=smooth(k);
      s.out=clamp01(k*2.2); s.want=side*(4+12*k); tower.roll=side*.12*e; tower.pitch=REST_PITCH+.1*e;
      s.at={x:mix(a0.x,wall,e),y:mix(a0.y,lane,e)-90*Math.sin(k*PI),z:mix(a0.z,46,e)+90*Math.sin(k*PI)};
      if(w.frameNo%2===0 && k>.55) river.spray(s.at.x,s.at.y+50,3,300);
      this.hunt(.4);
    });
    yield* this.over(.26*w.difficulty.warn,k=>{ s.at={x:wall+side*34*ease.out(k),y:lane+4*Math.sin(k*40),z:46}; river.spray(s.at.x,s.at.y+40,3,380); });
    w.sfx('rush',{pan:this.pan(s.at.x)}); w.sfx('boss:paper_swift',{pan:this.pan(s.at.x)});
    for(let n=0;n<passes && !this.parried;n++) {
      const x0=s.at.x, x1=450+(450-wall)*(n%2?-1:1), y0=s.at.y, y1=n ? Math.max(520,Math.min(1040,p.y)) : lane;
      let trail=0;
      if(n) yield* this.over(.34*w.difficulty.warn,k=>{ s.at={x:x0,y:mix(y0,y1,smooth(k)),z:46}; river.spray(s.at.x,s.at.y+40,3,380); });
      yield* this.over(.62,k=>{
        if(this.parried) return;
        s.at={x:mix(x0,x1,ease.in(k)*.4+k*.6),y:y1,z:46};
        hit();
        river.spray(s.at.x-(x1>x0?1:-1)*80,s.at.y+40,5,420);
        w.fx.push(s.at.x,s.at.y,(x1-x0)*1.4,0,110);
        // 飞过的地方甩下几粒水弹，往上下两边散。
        trail+=w.dt;
        if(trail>.075) { trail=0; for(const d of [-1,1]) this.shoot(s.at.x,s.at.y+d*70,d*PI/2+(x1>x0?-.3:.3)*d,95,{shape:'orb',color:'cyan',size:8}); }
      });
      if(!this.parried) { slam(w,s.at.x+(x1>x0?70:-70),s.at.y,.55,{dirX:x1>x0?1:-1,dirY:0}); s.spin*=-.4; }
    }
    // 收：绕一圈接回塔上，咔的一声扣住。
    const back={...s.at}, spin=this.parried ? -side*3 : side*5, slow=this.parried ? 1.5 : .95;
    s.want=spin;
    yield* this.over(slow,k=>{
      const e=smooth(k), h=home0();
      s.at={x:mix(back.x,h.x,e),y:mix(back.y,h.y,e)-120*Math.sin(k*PI),z:46+120*Math.sin(k*PI)};
      s.out=1-smooth((k-.72)/.28); s.tilt=mix(this.parried?.9:1.25,s.pitch,smooth(k)); tower.roll=side*.12*(1-e);
      this.hunt(.45);
    });
    s.out=0; s.want=0; this.slicing=undefined;
    s.vp-=2.5; w.sfx('boss:bridge_break',{vol:.7,pan:this.pan(tower.bx)}); w.fx.shake(.2);
    tower.pitch=REST_PITCH;
    this.busy=false;
    function home0() { const f=tower.storeys[index?index-1:0].frame, h=tower.storeys[index?index-1:0].h+14; return {x:f.o.x+f.u.x*h,y:f.o.y+f.u.y*h}; }
  }
  private parried=false;
  /** 迎面撞上去比干等着挨撞狠一倍。 */
  private parry(s:Storey,share:number) {
    if(this.parried) return;
    this.parried=true; this.tally.挡层++;
    this.strike(share,'檐挡飞层');
    this.expose(3.2); this.flicker(1.6);
    s.spin*=-1; s.part.flash=1;
    this.w.sfx('boss:bronze',{pan:this.pan(s.at.x)});
  }

  /** 倒塔：先往后仰，影子朝人铺过去，然后一节节拉开，整座塔拍在河上。 */
  private *topple():Co {
    const {w,tower,river}=this, p=w.player, x0=tower.x, y0=tower.y;
    this.begin('整塔倒下');
    this.drizzle=0; this.hauling=false;
    w.sfx('boss:hinge',{vol:1}); w.sfx('boss:cloud_tow',{vol:.8});
    this.fall=.001;
    const sight=()=>Math.max(-.62,Math.min(.62,Math.atan2(p.x-tower.bx,Math.max(260,p.y-tower.by))));
    let head=sight();
    yield* this.over(1.45*w.difficulty.warn,k=>{
      const e=ease.out(k);
      tower.pitch=mix(REST_PITCH,.06,e); tower.x=mix(x0,450,smooth(k)); tower.y=mix(y0,405,smooth(k)); tower.stretch=.04*k;
      tower.roll=head*.2*e+.03*Math.sin(k*46)*k;
      // 影子一路跟着人，最后三成时间不再动。
      if(k<.7) head+=(sight()-head)*Math.min(1,w.dt*5);
      this.fall=.85*smooth(k*1.25); this.fallAngle=-head;
      this.fallX=450+Math.sin(head)*LAID_LEN; this.fallY=LAID_Y+Math.cos(head)*LAID_LEN;
      this.gazeWant=PI/2-head*.6; this.turnRate=.8;
      if(w.frameNo%5===0) w.fx.shake(.05+.1*k);
      if(w.frameNo%3===0) river.spray(tower.bx,tower.by+20,3,300);
    });
    w.sfx('boss:lion',{vol:.7}); w.sfx('rush');
    tower.stiff=2.1; this.dark=true;
    yield* this.over(.72,k=>{
      const e=k**2.3;
      tower.pitch=mix(.06,PI-.1,e); tower.roll=mix(head*.2,-head,smooth(k*1.4)); tower.stretch=.04*(1-k); tower.tall=mix(1,LAID_TALL,smooth(k*1.2)); tower.y=mix(405,LAID_Y,smooth(k)); this.fall=.85+.13*k;
    });
    this.fall=1;
    // 砸实。
    const line=tower.spine(), dirX=Math.sin(head), dirY=Math.cos(head), reach=(x:number,y:number)=>{
      let d=1e9; for(let i=1;i<line.length;i++) { const a=line[i-1], b=line[i], ex=b.x-a.x, ey=b.y-a.y, u=clamp01(((x-a.x)*ex+(y-a.y)*ey)/(ex*ex+ey*ey||1)); d=Math.min(d,Math.hypot(x-a.x-ex*u,y-a.y-ey*u)); } return d; };
    const prop=river.cover.filter(e=>reach(e.x,e.y)<120 && e.y>tower.by+90).sort((a,b)=>b.y-a.y)[0];
    slam(w,450+dirX*250,tower.by+dirY*250,1,{dirX,dirY,color:[.6,.9,1]});
    slam(w,line[line.length-1].x,line[line.length-1].y,.8,{dirX,dirY,color:WARM,sound:'explode_l'});
    this.flash=.7; w.moves.hitstop(.13); w.fx.shake(.9);
    for(const q of [.25,.55,.85]) { const x=tower.bx+dirX*LAID_LEN*q, y=tower.by+dirY*LAID_LEN*q; river.wave(x,y,420,q===.55?360:0,1.4); river.spray(x,y,46,900); w.fx.push(x,y,0,0,160); }
    if(p.alive && reach(p.x,p.y)<96) w.sweepHit(this.lampPart,p.x,p.y,60);
    // 水往两边炸开。塔身两侧各一排，近处慢、远处快。
    for(let i=0;i<9;i++) {
      const q=.2+i*.1, x=tower.bx+dirX*LAID_LEN*q, y=tower.by+dirY*LAID_LEN*q;
      for(const d of [-1,1]) for(const v of [0,1,2]) this.shoot(x+dirY*d*95,y-dirX*d*95,Math.atan2(-dirX*d,dirY*d)+(i-4)*.09*d,115+v*52+(i%2)*22,{shape:'orb',color:'cyan',size:9});
    }
    this.crash=w.t; this.crashLine=line.map(q=>({...q})); this.flank(line);
    let down=2.7, broken:Storey|undefined;
    const snapTo=prop && prop.x<tower.bx+dirX*(prop.y-tower.by) ? -1 : 1;
    if(prop) {
      // 倒在檐上：塔从那一层折断，那层的弓窗从此哑了。
      this.tally.垫塔++;
      const s=[...tower.storeys].sort((a,b)=>Math.hypot(a.x-prop.x,a.y-prop.y)-Math.hypot(b.x-prop.x,b.y-prop.y))[0];
      river.smash(prop); slam(w,prop.x,prop.y,1,{color:WARM,sound:'boss:bridge_break'});
      broken=s;
      s.blind=1e6; s.tiles.fill(false); s.vr+=6; s.vp-=6;
      this.strike(.15,'檐垫断塔');
      down=3.9;
    }
    this.expose(down); this.act('塔心裸露');
    yield* this.over(down,k=>{
      // 砸下时是完整的一条，过一会儿榫头才慢慢松开。垫着檐的那层当场折断，上半截歪到一边。
      const loose=smooth((k*down-1)/(down-1));
      tower.stretch=.17*loose; tower.pitch=PI-.1+.07*Math.sin(k*24)*(1-k)**4;
      if(broken) { const q=ease.out(clamp01(k*down/.3)); broken.kink=snapTo*.5*q; broken.jog=-snapTo*52*q; }
      this.fall=1;
      if(w.frameNo%4===0) { const s=tower.storeys[w.frameNo%16>>2]; w.fx.burst(s.x,s.y,2,150,WARM,.5); }
    });
    // 铁链把自己拽起来。
    w.sfx('boss:cloud_tow'); w.sfx('boss:hinge',{vol:.8});
    this.act('收链起塔');
    const r0=tower.roll;
    let flung=0;
    yield* this.over(1.15,k=>{ const e=smooth(k);
      // 一节节收回去的时候，把压在身下的水从两侧甩出来。
      if(k*5>flung && flung<5) {
        const s=tower.storeys[3-flung%4], side=flung%2?1:-1; flung++;
        for(let i=0;i<Math.round(9*w.difficulty.count);i++) this.shoot(s.x+side*60,s.y,(side>0?0:PI)+(i-4)*.2,150+(i%3)*45,{shape:'orb',color:'cyan',size:9});
        w.sfx('enemy_shot',{vol:.5,pan:this.pan(s.x)}); river.spray(s.x,s.y,12,420);
      }
      tower.pitch=mix(PI-.1,REST_PITCH,e); tower.roll=mix(r0,0,smooth(k*1.3-.3)); tower.stretch=.17*(1-e); tower.tall=mix(LAID_TALL,1,e); tower.y=mix(LAID_Y,530,e);
      if(broken) { broken.kink=snapTo*mix(.5,.05,e); broken.jog=-snapTo*mix(52,7,e); }
      this.fall=1-clamp01(k*2.2); });
    tower.stiff=1; this.fall=0; this.dark=false; this.hauling=true;
    this.gaze=PI/2;
    this.busy=false;
  }

  /** 塔身两侧各掀起一排水，离塔越远落得越慢。 */
  private flank(line:{x:number;y:number}[]) {
    const {w}=this, {rng}=w.fx;
    for(let i=1;i<line.length;i++) {
      const a=line[i-1], b=line[i], l=Math.hypot(b.x-a.x,b.y-a.y)||1, nx=-(b.y-a.y)/l, ny=(b.x-a.x)/l;
      for(let n=0;n<Math.round(48*w.fx.density);n++) for(const d of [-1,1]) {
        const u=rng.next(), v=rng.range(180,1050), up=rng.range(40,300), g=rng.range(.55,1);
        w.r.partHigh.emitRaw(mix(a.x,b.x,u)+nx*d*70,mix(a.y,b.y,u)+ny*d*70,nx*d*v,ny*d*v-up,rng.range(.5,1.15),2,560,rng.range(4,14),1.5,0,0,.62*g,.86*g,.95*g,.85,.2,.36,.44,PK.Dot);
      }
      for(const d of [-1,1]) { w.fx.push((a.x+b.x)/2+nx*d*80,(a.y+b.y)/2+ny*d*80,nx*d*900,ny*d*900,120); }
    }
  }

  // ================================================================ 分段

  private reset() {
    const {tower,river}=this;
    this.busy=false; this.twin=0; this.drizzle=0; this.slicing=undefined; this.dark=false; this.hauling=true;
    tower.glide.cut();
    // 出招被打断时，身子从现在的样子慢慢收回来。
    tower.x=450; tower.y=530;
    for(const s of tower.storeys) { s.want=0; s.draw=0; }
    for(const k of river.chains) if(k.state==='cast') { k.state='rest'; if(k.boat) k.boat.state='free'; k.boat=undefined; }
    for(const b of river.boats) if(b.state==='drift') { b.state='free'; b.at=this.w.t; }
  }

  private *fight(n:number):Co {
    const {w,body}=this;
    this.reset();
    this.phase=n; this.ready=true;
    body.data.brushPace=[0,.25,.36,.47,.58][n];
    this.scorch=n===4 ? .8 : 0;
    this.nextSupply=w.t+(n===1?.4:.8); this.nextHaul=n===2 ? w.t+.6 : w.t+7;
    w.player.ink=Math.max(w.player.ink,.45);
    const music:MusicId|undefined=n===1 || n===2 && body.data.startPhase===2 ? 'edict' : n===3 || body.data.startPhase===4 ? 'boss' : undefined;
    if(music) w.music(music,.8);
    if(n===4) this.once('p4','小满','塔身都松了，它站不稳，小心往咱们这边倒！',2.8);
    if(n===3) this.once('p3','老盾','它把塔一层层拆开转起来了，别跟它硬顶。',2.8);
    try {
      for(let i=0;;i++) {
        if(n===1) { yield* this.search(3.6); yield* this.fling(); yield* this.search(2.6); yield* this.stomp(); }
        else if(n===2) { yield* this.search(3); yield* this.ringBells(); yield* this.search(2.4); yield* (i%2 ? this.fling() : this.stomp()); }
        else if(n===3) { yield* (i ? this.search(1.8) : w.wait(.2)); yield* this.whirl(3.4); yield* this.slice(i%2?2:1); yield* this.search(1.6); yield* (i%2 ? this.stomp() : this.ringBells()); yield* this.slice(i%2?1:2); }
        else { yield* this.topple(); yield* this.twinSearch(2.2); yield* this.slice(i%2?1:2,2); yield* (i%2 ? this.stomp() : this.whirl(2.6)); }
      }
    } finally { this.phase=0; this.reset(); }
  }

  /** 一盏灯劈成两道，从两边往中间夹。 */
  private *twinSearch(sec:number):Co {
    const {tower,w}=this, x0=tower.x, y0=tower.y;
    this.begin('双灯夹河');
    this.drizzle=.3;
    yield* this.over(sec,k=>{
      tower.x=mix(x0,450+140*Math.sin(k*5),smooth(k*2)); tower.y=mix(y0,525,smooth(k*2)); tower.pitch=REST_PITCH+.06*Math.sin(k*8);
      this.twin=.46*smooth(k*4)*(.62+.38*Math.cos(k*TAU)); this.turnRate=.7;
      this.gazeWant=Math.atan2(w.player.y-tower.lens.y,w.player.x-tower.lens.x);
    });
    yield* this.over(.3,k=>{ this.twin*=1-k; });
    this.twin=0;
    this.busy=false;
  }

  loosen() {
    const {w,tower}=this;
    this.flicker(1.3); this.flash=.7;
    slam(w,tower.bx,tower.by-120,.9,{dirY:-1,color:WARM});
    w.sfx('boss:bronze'); w.sfx('boss:bridge_break',{vol:.8});
    for(const [i,s] of tower.storeys.entries()) { s.vr+=(i%2?-1:1)*5; s.vp-=3; s.spin+=(i%2?-1:1)*7; }
    this.shake(260,690); this.shake(640,650);
  }

  // ================================================================ 开场

  private asking?:Chain;
  private cutBy=false;

  private *talk(lines:[string,string,number][]):Co { for(const [who,text,sec] of lines) { this.w.caption(who,text,sec); yield* this.w.wait(sec+.1); } }

  /** 雾里先看见一艘没人划的灯船被链子往河心拖。玩家一笔砍断，链子抽回去敲响了塔，灯才亮起来找人。 */
  private *enter():Co {
    const {w,tower,river}=this, k=river.chains[1], b=river.launch(1);
    this.act('雾里拖船');
    this.curtain=0; this.shown=.1; this.slips=0; this.dark=true;
    tower.x=450; tower.y=520; tower.glide.place(450,520);
    Object.assign(b,{x:640,y:960,angle:-.2});
    k.boat=b; k.state='tow'; k.at=w.t; b.state='tow';
    w.fork(this.over(1.3,q=>{ this.curtain=smooth(q); }));
    w.fork((function*(){ yield* w.wait(.5); w.sfx('boss:cloud_tow',{vol:.7,pan:.3}); })());
    w.caption('老盾','小满你看那艘灯船，没人划桨，怎么自己往河心走？',2.9);
    const hold=()=>{ if(b.y<700) b.slip=Math.max(b.slip,.02); };
    for(let t=0;t<3;t+=w.dt) { hold(); yield; }
    w.caption('小满','船头勾着一条铁链，船上还有人呢！我去把链子砍断。',3.2);
    this.asking=k;
    for(let t=0;t<6 && !this.cutBy;t+=w.dt) { hold(); w.player.ink=Math.max(w.player.ink,.5); yield; }
    this.asking=undefined;
    const mid=k.line[8];
    if(!this.cutBy) {
      // 一直没动手，小满自己补上这一刀。
      const m=mid; w.fx.burst(m.x,m.y,40,480,[.08,.07,.08],.5); w.sfx('slash');
      yield* w.wait(.12);
    }
    w.brush.interrupt();
    this.snap(k,mid);
    this.tally.断链=this.tally.救船=0;
    w.sfx('slash');
    yield* w.wait(.62);
    // 链子抽在塔上，全塔的铃都响了。
    slam(w,tower.bx+60,tower.by-60,.7,{dirX:-1,color:WARM});
    w.sfx('boss:bronze'); river.wave(tower.bx,tower.by,300,0,1.6); river.wave(tower.bx,tower.by,220,0,1.2);
    this.toll=1; this.flash=.8; w.sfx('thunder',{vol:.5});
    for(const [i,s] of tower.storeys.entries()) s.vr+=(i%2?-1:1)*3;
    yield* this.over(1.5,q=>{ this.shown=mix(.1,1,smooth(q)); this.slips=smooth(q*2-1); this.toll=1-q*.6; for(const [i,s] of tower.storeys.entries()) s.bright=1.7*smooth(q*5-i)*(1-smooth(q*2.4-1.3-i*.1)); });
    this.dark=false;
    w.sfx('lamp',{vol:1}); w.sfx('laser_charge',{vol:.5}); w.music('edict',.6);
    // 灯先往两边找，最后落在人身上。
    w.fork(this.over(7.5,q=>{ this.turnRate=1.1; this.gazeWant=q<.5 ? PI/2+.62*Math.sin(q*12) : Math.atan2(w.player.y-tower.lens.y,w.player.x-tower.lens.x); this.toll=.4*(1-q); }));
    yield* this.talk([
      ['锁名塔','船上的人名字都登记了，人和船都归天城。谁让你们把链子砍断的？',3.6],
      ['小满','你们拿人家的名字去点灯，还好意思问？我家掌门的名字也扣在你这儿吧！',3.8],
      ['锁名塔','在我这儿。你叫小满是吧，我也给你记上。',2.8],
    ]);
  }

  // ================================================================ 收场

  private lanternTick(dt:number) {
    const {w,river}=this, {rng}=w.fx;
    for(const l of this.lanterns) {
      const age=w.t-l.at, home=l.home;
      if(home && age>3) { const dx=home.x-l.x, dy=home.y+40-l.y, d=Math.hypot(dx,dy)||1; l.vx+=dx/d*90*dt; l.vy+=dy/d*90*dt; }
      l.vx*=Math.exp(-dt*(age<1.2?1.6:.8)); l.vy+=(26-l.vy)*Math.min(1,dt*(age<1.2?1.4:.6));
      l.x+=l.vx*dt; l.y+=l.vy*dt;
      const glow=.75+.25*Math.sin(w.t*3+l.seed), show=clamp01(age*3);
      w.r.partHigh.emitRaw(l.x,l.y+3*Math.sin(w.t*2+l.seed),0,0,.045,0,0,30*show,30*show,0,0,1.1*glow,.5*glow,.14*glow,.5,1.1,.5,.14,PK.Dot);
      if(w.frameNo%3===0) w.r.partLow.emitRaw(l.x+rng.range(-5,5),l.y+20+rng.range(0,26),0,6,.35,0,0,9,5,0,0,.8,.38,.1,.35,.4,.16,.04,PK.Dot);
    }
    this.lanterns=this.lanterns.filter(l=>l.y<1260 && (!l.home || river.boats.includes(l.home) && Math.hypot(l.x-l.home.x,l.y-l.home.y-20)>26));
  }
  private scatter(x:number,y:number,n:number) {
    const {w}=this, {rng}=w.fx;
    for(let i=0;i<n && this.lanterns.length<110;i++) {
      const a=rng.range(0,TAU), v=rng.range(120,520);
      this.lanterns.push({x:x+Math.cos(a)*40,y:y+Math.sin(a)*24,vx:Math.cos(a)*v,vy:Math.sin(a)*v*.7+60,seed:rng.range(0,6.28),at:w.t});
    }
  }

  *farewell(won:boolean):Co {
    const {w,tower,river}=this;
    this.phase=0; this.ready=false; this.busy=false;
    this.reset();
    this.dark=true; this.scorch=0; this.hauling=false;
    for(const k of river.chains) if(k.state==='tow') this.snap(k,k.line[7]);
    w.music('stage2',1.6);
    this.act(won?'名册散灯':'塔灯熄灭');
    const run=function*(this:PagodaBattle,co:Co):Co { for(;;) { this.tick(w.dt); if(co.next().done) return; yield; } }.bind(this);
    const pause=(sec:number)=>this.over(sec,()=>{});
    if(won) {
      w.sfx('boss:bronze'); w.sfx('boss:bridge_break'); w.fx.shake(.5);
      yield* run(this.over(1.1,k=>{ tower.pitch=REST_PITCH+.16*Math.sin(k*20)*(1-k*.4); tower.roll=.12*Math.sin(k*13); for(const s of tower.storeys) s.bright=2.2*k; }));
      // 从灯头往下一层层化开，窗里的灯火全跑了出来。
      w.sfx('boss:return_names'); this.slips=0;
      this.scatter(tower.lens.x,tower.lens.y,16); w.fx.shockwave(tower.lens.x,tower.lens.y,260,8,.6); w.fx.burst(tower.lens.x,tower.lens.y,60,460,WARM,1);
      this.lampGone=w.t;
      for(const i of [3,2,1,0]) {
        yield* run(pause(.42));
        const s=tower.storeys[i];
        s.gone=w.t; s.vr+=(i%2?-1:1)*4;
        this.scatter(s.x,s.y,22); this.shedAll(s);
        w.fx.burst(s.x,s.y,44,420,WARM,1); w.fx.shockwave(s.x,s.y,220,6,.5);
        w.sfx('lamp',{vol:.7,pan:this.pan(s.x)}); w.sfx('boss:light_street',{vol:.35});
        river.wave(tower.bx,tower.by,240,0,.8);
      }
      this.baseGone=w.t;
      w.caption('小满','这些灯都是名字。大家别急，慢慢认，谁的就跟谁回家！',3.6);
      // 船家从下游划过来，灯自己往认得的船上靠。
      const fleet=[-1,1,-1,1].map((side,i)=>{ const b=river.launch(side); b.x=450+side*(i<2?130:290); b.y=1290+i*50; b.state='leave'; b.lamp=.5; return b; });
      for(const b of river.boats) if(!fleet.includes(b)) fleet.push(b);
      this.lanterns.forEach((l,i)=>{ if(i%3) l.home=fleet[i%fleet.length]; });
      yield* run(this.over(3.7,()=>{ for(const b of fleet) { if(b.state==='leave' && b.y<760+Math.abs(b.x-450)*.5) b.state='rest'; b.lamp=Math.min(1.5,b.lamp+w.dt*.3); } }));
      w.caption('老盾','原契找着了，掌门那一页也在里头，是被人单独压在最底下的。',3.6);
      yield* run(pause(3.7));
      w.caption('小满','可是名册上的船，这儿连一半都没有。剩下那些人去哪了？',3.2);
      yield* run(pause(3.3));
      w.caption('老盾','都往下游躲了，那边起了大雾，就是蜃住的地方。咱们过去看看。',3.6);
      yield* run(pause(2.9));
    } else {
      yield* run(this.over(1.4,k=>{ this.shown=1-.75*k; tower.roll=.16*smooth(k); }));
      this.scatter(tower.lens.x,tower.lens.y+80,14);
      w.caption('老盾','灯灭了，它自己缩回雾里去了。名册掉出来几页，先收着。',3.4);
      yield* run(this.over(3.4,k=>{ this.shown=.25*(1-smooth(k)); tower.y=530-300*smooth(k); }));
      w.caption('小满','剩下的名字我记着呢，等到了天城一块儿要回来。',3);
      yield* run(pause(2.6));
    }
    yield* run(this.over(1,k=>{ this.curtain=1-smooth(k); }));
    river.dispose(); this.lanterns.length=0;
    for(const p of this.parts) w.remove(p);
  }
  lampGone=Infinity; baseGone=Infinity;
  private shedAll(s:Storey) {
    const {w}=this;
    for(let j=0;j<8;j++) if(s.tiles[j]) { const q=project(ringPoint(s.frame,s.yaw+j*PI/4,s.r*1.3,s.h)); w.fx.burst(q.x,q.y,7,330,[.45,.85,.82],.8); }
    s.tiles.fill(false);
  }

  // ================================================================ 接口

  /** 键盘和手柄从最该动的东西旁边起笔：绷着的链子旁有檐就给檐，没有就给链子。 */
  pen(left:boolean):[number,number]|undefined {
    const {w,river}=this, p=w.player;
    if(this.asking) { const m=this.asking.line[8]; return [m.x+(left?110:-110),m.y]; }
    if(!this.phase) return;
    const tow=river.chains.find(k=>k.state==='tow'), near=tow ? tow.line[8] : p;
    const e=river.cover.filter(k=>k.y>260).sort((a,b)=>Math.hypot(a.x-near.x,a.y-near.y)-Math.hypot(b.x-near.x,b.y-near.y))[0];
    if(e) return [e.x,e.y];
    if(tow) return [tow.line[8].x+(left?110:-110),tow.line[8].y];
  }

  /** 站在塔底会被石座撞到。塔身高，飞过它前面不算碰。 */
  private press() {
    const {w,tower}=this, p=w.player;
    if(!this.phase || !p.alive || tower.lift>70 || this.fall>0) return;
    if(((p.x-tower.bx)/128)**2+((p.y-tower.by)/74)**2<1) w.sweepHit(this.lampPart,p.x,p.y,40);
  }

  draw(r:Renderer) { drawPagoda(r,this); }

  *play(g:G):Co {
    const {w,body,river}=this, start:number=body.data.startPhase ?? 1;
    this.dark=start===1; this.beam=0;
    this.tower.y=530; this.tower.glide.place(450,start===1?520:300);
    body.run(this.live());
    // 前面岔路上夺来的金印，每枚先替他们松开一艘船。
    const seals=Math.min(2,g.chapterPath.riverSeals ?? 0);
    for(let i=0;i<Math.max(seals,start>1?1:0);i++) river.station(i%2?1:-1);
    if(start===1) yield* this.enter();
    else {
      if(start>=3) this.level=1;
      this.shake(300,680); this.nextSupply=w.t+1.2;
      yield* w.wait(.9);
    }
    const hp=[2000,2450,2600,2550], time=[38,42,44,50];
    for(let n=start;n<=4;n++) yield* w.phase(body,{name:'宝塔 · '+['探灯','钩船','转塔','倒塔'][n-1],hp:hp[n-1],time:time[n-1]},()=>this.fight(n));
  }
}

export const Pagoda:EnemyDef={
  sprite:'boss-pagoda-hit',hp:1,score:30000,drops:['medal','ink'],explosion:'xl',
  invulnerable:true,noCollide:true,boss:{name:'锁名塔',phases:4},
  *ai(e,g):Co { yield* new PagodaBattle(g as World,e).play(g); },
};

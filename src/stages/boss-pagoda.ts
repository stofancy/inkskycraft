// 宝塔：天城立在河心收名字的塔。塔灯照到谁，全塔的弓窗就朝谁放箭；打落的塔檐漂在水上，背后是影子，躲得住也推得动。
// 四段：探灯、钩船、转塔、倒塔。骨架在 boss-pagoda-tower.ts，河面在 boss-pagoda-river.ts，画法在 boss-pagoda-draw.ts。
import { score, shout, type ShoutId } from './shouts';
import type { EnemyDef, Enemy } from '../game/enemy';
import type { World } from '../game/world';
import type { Co, G } from '../game/api';
import type { Renderer } from '../gl/renderer';
import type { BulletStyle } from '../game/bullets';
import { PK } from '../gl/particles';
import { PI, TAU, Strokes, clamp01, mix, shareHealth, slam, smooth, sweep, touchStroke, turn, type BossActor } from './boss-kit';
import { REST_PITCH, Tower, project, ringPoint, type Storey, type V3 } from './boss-pagoda-tower';
import { River, type Boat, type Chain, type Eave } from './boss-pagoda-river';
import { PAGODA_RIVER } from '../art/bosses/pagoda';
import { drawPagoda } from './boss-pagoda-draw';
import { BossScore } from './boss-score';

const WARM:[number,number,number]=[2,1.25,.4], HORN:readonly [number,number,number]=[.25,1.15,.95], ARROW:readonly [number,number,number]=[1.7,1.15,.42];
/** 倒在河上时塔底停在哪、塔身拉长几倍。各层首尾相接，灯头正好落在玩家够得着的地方。 */
const LAID_Y=520, LAID_TALL=1.45, LAID_LEN=500;
/** 每段的血和时限。前三段的时限里含一次半血大招。 */
const HP=[0,2000,2450,2600,2550], LIMIT=[0,54,59,62,58];
const Part:EnemyDef={sprite:'boss-pagoda-hit',hp:1,score:0,noCollide:true};
const ease={out:(k:number)=>1-(1-k)**3, in:(k:number)=>k*k*k, both:smooth};

interface Flare { from:{x:number;y:number}; to:Storey; at:number; bend:number }
interface Loose { s:Storey; slot:number; mode:'ring'|'free'; vx:number; vy:number; at:number; was:{x:number;y:number}[] }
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
  /** 被灯照住的程度，0 是没照到。灯变红、弓一齐拉开、机身被照亮都看它。 */
  alarm=0; private litAt=-9;
  private drizzle=0; private nextDrop=0; private dripStep=0;
  private hauling=true; private nextHaul=0; private lastSide=1;
  private nextSupply=0; private side=1;
  private busy=false;
  /** 正在演第几段的大招，0 是没在演。 */
  ult=0; private vented=false; private began=0; private flow=70;
  /** 拆下来围人的几层塔。被划开的那层自己飞出去，不再归队。 */
  private pack:Loose[]=[];
  private slicing?:Storey;
  private flares:Flare[]=[];
  lanterns:Lantern[]=[];
  private nextBolt=6;
  private said=new Set<string>();
  /** 留给拍片和回归看：各种反制成了几次。 */
  readonly tally={推檐:0,撞塔:0,断链:0,救船:0,丢船:0,挡层:0,垫塔:0,断岸链:0,划层:0};

  private readonly score:BossScore;
  constructor(readonly w:World,readonly body:Enemy) {
    this.score=new BossScore(w,'boss-ta','ta');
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
  /** 半血大招该不该出：血第一次掉到一半，或这一段快过半了。每段一次，等手上这招收住就接。 */
  private get due() { const {w,body}=this; return this.phase>0 && this.phase<4 && !this.vented && (body.hp<=body.maxHp*.5 || w.t-this.began>LIMIT[this.phase]*.4); }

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
  /** 让这句话的重音正好落在 sec 秒以后。 */
  private call(id:ShoutId,sec:number) { const {w}=this; w.fork((function*():Co { yield* w.wait(Math.max(0,sec-score(id).accent)); shout(w,id); })()); }
  private pan(x:number) { return Math.max(-.8,Math.min(.8,(x-450)/620)); }

  // ================================================================ 每帧

  private *live():Co { for(;;) { this.tick(this.w.dt); yield; } }

  private tick(dt:number) {
    const {w,tower,river,body}=this;
    if(!(dt>0)) return;
    if(!this.busy) {
      // 没在出招时把身子放回来。
      const k=1-Math.exp(-dt*3);
      tower.pitch+=(REST_PITCH-tower.pitch)*k; tower.roll+=-tower.roll*k; tower.stretch+=-tower.stretch*k; tower.tall+=(1-tower.tall)*k; tower.settle*=1-k;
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
    river.speed+=(this.flow-river.speed)*Math.min(1,dt*3);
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
    river.light(lens,angles,this.spread,this.beam,Math.max(this.scorch,this.alarm),extra,{x:tower.bx,y:tower.by,glow:this.shown*(.22+.16*this.level+.25*this.beam)});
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
    // 荡起来的时候弓全拉着不放，灯一扫到人就松手。
    const cocked=this.ult===1 && this.beam>.5 && !this.exposed;
    const live=cocked ? 3 : Math.min(4,2+this.phase);
    const time=[1,.98,.88,.8,.7][this.phase]*w.difficulty.warn;
    // 一照到人：灯当场变红，铜铃一响，全塔的弓一齐拉开，半秒后齐射。
    if(lit) {
      if(w.t-this.litAt>.5) {
        w.sfx('boss:pearl',{vol:1,pan:this.pan(p.x)}); w.sfx('boss:hinge',{vol:1,pan:this.pan(tower.lens.x)});
        w.fx.impulse(0,5); w.fx.shockwave(tower.lens.x,tower.lens.y,150,6,.35);
        for(const [i,s] of tower.storeys.entries()) if(i<live && s.blind<=0) { s.rest=0; s.draw=Math.max(s.draw,.5-.05*i); s.vr+=(i%2?-1:1)*1.2; }
      }
      this.litAt=w.t;
    }
    this.alarm+=((lit ? 1 : 0)-this.alarm)*Math.min(1,dt*(lit ? 14 : 3.5));
    p.glare.k=this.alarm; p.glare.x=tower.lens.x; p.glare.y=tower.lens.y;
    if(lit) { this.aimX=p.x; this.aimY=p.y; } else if(dig) { this.aimX=this.hideout!.x; this.aimY=this.hideout!.y; }
    for(const [i,s] of tower.storeys.entries()) {
      s.blind=Math.max(0,s.blind-dt);
      const glow=this.phase ? .3+.22*this.level+1.3*this.alarm : this.shown>.6 ? .3 : 0;
      s.bright+=(glow-s.bright)*Math.min(1,dt*3);
      // 弦已经快拉满的，人躲开了也照样放出来，射向最后看见他的地方。
      const can=(lit||dig||s.draw>.7 && w.t-this.litAt<.5) && i<live && s.blind<=0 && s.out<.1 && s!==this.slicing;
      if(!can) {
        s.draw=cocked && i<live && s.blind<=0 ? Math.min(.72,s.draw+dt*.9) : Math.max(0,s.draw-dt*6); s.rest=cocked ? 0 : .05*i;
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
      const b=this.shoot(k.x,k.y,a,380+28*this.phase,{shape:'rice',color:ARROW,size:15});
      if(b) b.data.volley=this.round;
      w.fx.burst(k.x,k.y,7,260,WARM,.3);
    }
    w.sfx('boss:arrows',{vol:1.1,pan:this.pan(s.x)});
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
    if(have>=(this.phase===1 && !this.ult?1:2)) return;
    this.nextSupply=w.t+(this.phase===1 || this.ult?2.6:3.4);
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
    const pts=this.strokes.take(), {w,river,tower}=this;
    if(!pts || !this.phase && !this.asking) return;
    if(this.asking) { if(this.river.crossed(this.asking,pts,44)) { this.cutBy=true; w.brush.landed(); } return; }
    const n=pts.length, dx=pts[n-2]-pts[0], dy=pts[n-1]-pts[1], long=Math.hypot(dx,dy);
    if(this.pack.length && long>60) {
      const hit=this.pack.filter(l=>l.mode==='ring' && l.s.out>.9 && touchStroke(pts,l.s.x,l.s.y,l.s.r+36));
      if(hit.length) { w.brush.landed(); this.shove(hit[0],Math.atan2(dy,dx)); return; }
    }
    let best:Eave|undefined, near=1e9;
    for(const e of river.eaves) if(e.state==='float') {
      const t=touchStroke(pts,e.x,e.y,this.river.radius(e)+34);
      if(t && t.distance<near) { near=t.distance; best=e; }
    }
    if(best && long>45) w.brush.landed(), this.push(best,Math.atan2(dy,dx),long);
    for(const k of river.chains) if(k.state==='tow' || k.state==='moor') {
      const at=river.crossed(k,pts);
      if(!at || best && this.lastPush===best) continue;
      // 铁链粗，一笔砍不断，但船能往回退一截。
      w.brush.landed();
      k.hits++; k.strain=1;
      if(k.boat) { k.boat.slip=.9; k.boat.jolt=1; } else tower.storeys[0].vr-=k.side*2.6;
      w.fx.burst(at.x,at.y,22,330,[2.2,1.5,.6],.45); w.fx.impulse(0,5);
      w.sfx('ricochet',{pan:this.pan(at.x)}); w.sfx('boss:paper_hook',{vol:.6,pan:this.pan(at.x)});
      if(k.hits>=3) this.part(k,at);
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
    for(const k of river.chains) { const held=k.state; if(held==='tow' || held==='moor') for(const i of [4,7,10]) offer(()=>k.state===held?k.line[i]:undefined,-260); }
    for(const s of tower.storeys) offer(()=>({x:s.x,y:s.y+20}),s.out>.5?-300:0);
    e.vx=Math.cos(a); e.vy=Math.sin(a); e.spin=(Math.cos(a)<0?-1:1)*6;
    w.fx.burst(e.x,e.y,26,340,[.5,.9,.9],.6); w.fx.impulse(Math.cos(a)*7,Math.sin(a)*7);
    w.fx.push(e.x,e.y,e.vx*700,e.vy*700,120);
    river.wave(e.x,e.y,300,0,.7);
    w.sfx('boss:wave',{vol:.8,pan:this.pan(e.x)}); w.sfx('rush',{vol:.5,pan:this.pan(e.x)});
    if(aim && long>90) { e.state='shot'; e.at=w.t; e.aim=aim; w.journal.event('推檐撞出'); }
    else { const v=mix(300,620,clamp01(long/220)); e.vx*=v; e.vy*=v; w.journal.event('挪檐'); }
  }

  /** 檐撞上了东西。返回 true 就地撞碎。 */
  private strikeWith(e:Eave) {
    const {w,river,tower}=this, shot=e.state==='shot';
    for(const k of river.chains) if((k.state==='tow' || k.state==='moor' && w.t-k.at>.6) && river.touching(k,e.x,e.y,river.radius(e)*.75)) {
      this.part(k,e,!shot);
      return true;
    }
    if(!shot || !this.phase) return false;
    for(const s of tower.storeys) {
      const out=s.out>.5, r=s.r*s.k*(out?1.2:1)+38;
      if(Math.hypot(e.x-s.x,(e.y-s.y)*(out?1:1.15))>r) continue;
      const dir={dirX:e.vx/1300,dirY:e.vy/1300};
      if(out) { const l=this.pack.find(q=>q.s===s); if(l) this.shove(l,Math.atan2(e.vy,e.vx),true); else this.parry(s,.12); slam(w,s.x,s.y,.9,dir); return true; }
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
      if(k.state==='moor') { this.mooring(k,root,age); continue; }
      k.alpha+=((k.spare && k.state==='rest' && this.ult!==2 ? 0 : 1)-k.alpha)*Math.min(1,dt*6);
      if(k.state==='rest') { k.grip=undefined; k.open+=(-k.open)*Math.min(1,dt*4); river.span(k,root,idle,8,7); if(k.spare && this.ult!==2 && k.alpha<.03) river.chains=river.chains.filter(c=>c!==k); continue; }
      if(k.state==='snap') {
        // 断了：塔这头抽回去，钩子那头掉进水里。
        const q=clamp01(age/.6), end:V3={x:mix(k.from.x,idle.x,ease.out(q))+k.side*90*Math.sin(q*PI),y:mix(k.from.y,idle.y,ease.out(q))-70*Math.sin(q*PI),z:60*Math.sin(q*PI)+10};
        river.span(k,root,end,-40*Math.sin(q*PI));
        if(q>=1) { k.state='rest'; k.boat=undefined; k.vs+=k.side*4; }
        continue;
      }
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
      } else {
        k.grip=o.angle; k.strain=Math.max(k.strain,.45);
        river.span(k,root,bow,14);
        // 一顿一顿地往回拽。船头朝着塔，船尾左右甩。
        const dx=root.x-o.x, dy=root.y+60-o.y, d=Math.hypot(dx,dy)||1, tug=.45+.9*Math.max(0,Math.sin(age*2.6))**2;
        o.slip=Math.max(0,o.slip-dt);
        const v=o.slip>0 ? -95*o.slip : (this.ult===2?46:this.phase===2?66:78)*tug*Math.min(1,age*1.5);
        o.x+=dx/d*v*dt; o.y+=dy/d*v*dt;
        o.angle+=turn(o.angle,Math.atan2(dy,dx)+PI/2+.22*Math.sin(age*2.2))*Math.min(1,dt*3);
        if(w.frameNo%9===0) river.spray(o.x,o.y+50,2,150);
        if(d<70) this.swallow(k,o);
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
    // 抡钩子这会儿，三钩抢船可能已经把这艘船接手了。
    if(k.state!=='rest' || b.state!=='drift') return;
    k.from={...k.line[k.line.length-1]}; k.boat=b; k.state='cast'; k.at=w.t;
    w.sfx('boss:chain_shoot',{pan:this.pan(b.x)});
  }

  /** 钩在岸上的链子：这一头跟着塔跑，离得远就绷直，靠近了就垂下来。 */
  private mooring(k:Chain,root:V3,age:number) {
    const {w,river}=this, q=clamp01(age/.55), h=k.hold!;
    k.alpha=1; k.grip=undefined;
    if(q<1) { river.span(k,root,{x:mix(k.from.x,h.x,q),y:mix(k.from.y,h.y,q),z:24+150*Math.sin(q*PI)},30*(1-q)-60*Math.sin(q*PI)); return; }
    if(k.open) {
      k.open=0; k.strain=1; k.hits=0;
      w.sfx('boss:paper_grab',{vol:.9,pan:this.pan(h.x)}); w.fx.burst(h.x,h.y,24,300,[2,1.3,.5],.5); w.fx.shake(.2);
    }
    const far=clamp01((Math.abs(h.x-root.x)-230)/330);
    k.strain=Math.max(k.strain,.2+.5*far);
    river.span(k,root,h,8+80*(1-far));
  }
  /** 链子断了。勾着船的放船，勾着岸的让塔荡歪。 */
  private part(k:Chain,at:{x:number;y:number},byWave=false) {
    if(k.state!=='moor') { this.snap(k,at,byWave); return; }
    const {w,river,tower}=this;
    this.tally.断岸链++;
    k.from={x:at.x,y:at.y,z:30}; k.state='snap'; k.at=w.t; k.strain=1; k.boat=undefined;
    slam(w,at.x,at.y,.7,{dirX:-k.side,dirY:0,color:[2,1.4,.6]});
    w.sfx('boss:paper_cut',{pan:this.pan(at.x)}); river.wave(at.x,at.y,280,0,.9);
    for(const [i,s] of tower.storeys.entries()) { s.vr-=k.side*(3.4+i*.5); s.draw=0; }
    this.strike(.07,byWave ? '借浪断链' : '撞断锁链');
    this.expose(1.6); this.flicker(.8);
    w.player.ink=Math.min(1,w.player.ink+.2);
  }

  private snap(k:Chain,at:{x:number;y:number},byWave=false) {
    const {w,river}=this, o=k.boat!;
    this.tally.断链++; this.tally.救船++;
    k.from={x:at.x,y:at.y,z:30}; k.state='snap'; k.at=w.t; k.strain=1;
    o.state='free'; o.at=w.t; o.jolt=1;
    slam(w,at.x,at.y,.6,{dirY:-1,color:[2,1.4,.6]});
    w.sfx('boss:paper_cut',{pan:this.pan(at.x)}); w.sfx('boss:boat_free',{pan:this.pan(o.x)});
    river.wave(at.x,at.y,280,0,.9);
    if(this.ult!==2) this.nextHaul=w.t+(this.phase===2?5.5:9);
    this.tower.storeys[0].vr+=k.side*3.4; this.tower.storeys[0].vp-=2.4;
    if(!this.phase) return;
    this.strike(.07,byWave ? '借浪断链' : '撞断锁链');
    this.expose(1.6); this.flicker(.8);
    w.player.ink=Math.min(1,w.player.ink+.2);
  }

  private swallow(k:Chain,o:Boat) {
    const {w,river,tower}=this;
    this.tally.丢船++;
    river.boats=river.boats.filter(b=>b!==o);
    k.state='rest'; k.boat=undefined;
    this.level=Math.min(3,this.level+1);
    if(this.ult!==2) this.nextHaul=w.t+6;
    // 灯火顺着塔身一层层往上窜，到顶上灯就更亮。
    for(const [i,s] of tower.storeys.entries()) { s.bright=2.4-i*.3; s.blind=0; }
    this.flash=.35;
    slam(w,tower.bx,tower.by,.5,{dirY:-1,color:WARM,sound:'boss:jaws'});
    w.sfx('lamp',{vol:.9}); w.fx.charge(tower.lens.x,tower.lens.y,150,.7,WARM);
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

  private *over(sec:number,step:(k:number,dt:number)=>void|true):Co {
    for(let t=0;;) { t+=this.w.dt; const k=clamp01(t/sec); if(step(k,this.w.dt) || k>=1) return; yield; }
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
      if(t>1.2 && this.due) return true;
    });
    this.busy=false;
  }

  /** 蹲下、跳起、砸下来。落点先看见影子，砸出两圈水弹，浪把檐往外推。 */
  private *stomp():Co {
    const {w,tower,river}=this, n=this.phase, p=w.player;
    this.begin('跃塔砸河');
    this.drizzle=0;
    const p0=tower.pitch, x0=tower.x, y0=tower.y;
    w.sfx('boss:cloud_tow',{vol:.9,pan:this.pan(x0)});
    yield* this.over(.62*w.difficulty.warn,(k)=>{
      tower.pitch=mix(p0,.92,ease.out(k)); tower.stretch=-.11*ease.out(k); tower.y=y0+18*k; tower.roll=.05*Math.sin(k*40)*k;
      if(w.frameNo%2===0) river.spray(tower.bx,tower.by+20,3,240);
      this.hunt(.5);
    });
    w.sfx('boss:wave',{pan:this.pan(x0)}); w.sfx('rush',{vol:.8});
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
    w.sfx('boss:heavy_swing',{pan:this.pan(x0)}); w.sfx('boss:wingbeat',{vol:.8});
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
      w.sfx('enemy_shot',{vol:.6,pan:this.pan(x0)}); w.fx.impulse(dir*8,2);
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
      w.sfx('boss:bronze',{vol:1,pan:this.pan(tower.bx-from*400)}); if(!i) w.sfx('boss:bell_toll',{vol:.8});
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
      w.sfx('enemy_shot',{vol:.7,pan:this.pan(s.x)});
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
    w.sfx('rush',{pan:this.pan(s.at.x)}); w.sfx('boss:heavy_swing',{pan:this.pan(s.at.x)});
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
    w.sfx('boss:bridge_break',{vol:.8}); w.sfx('rush');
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
    slam(w,450+dirX*250,tower.by+dirY*250,1,{dirX,dirY,color:[.6,.9,1],sound:'explode_l'});
    slam(w,line[line.length-1].x,line[line.length-1].y,.8,{dirX,dirY,color:WARM,sound:'boss:collapse'});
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
      river.smash(prop); slam(w,prop.x,prop.y,1,{color:WARM,sound:'boss:collapse'});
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
        w.sfx('boss:arrows',{vol:.5,pan:this.pan(s.x)}); river.spray(s.x,s.y,12,420);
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

  // ================================================================ 半血大招

  private unhook(k:Chain) { k.from={...k.line[k.line.length-1]}; k.state='snap'; k.at=this.w.t; k.boat=undefined; }

  /** 荡塔扫灯：钩住两岸，整座塔像荡秋千一样横着荡过河，弓都拉满了，灯扫到谁就射谁。断一条链子就荡歪，断两条就一头撞在岸上。 */
  private *swing():Co {
    const {w,tower,river}=this, dir=w.player.x>450?-1:1, x0=tower.x, y0=tower.y, p0=tower.pitch, pair=river.chains.filter(k=>!k.spare);
    this.begin('荡塔扫灯'); this.ult=1; this.call('ta-sweep',1.1*w.difficulty.warn);
    this.drizzle=0; this.flow=0;
    if(river.cover.length<2) this.shake();
    w.sfx('boss:cloud_tow',{vol:.9});
    // 先蹲住，把两只钩子抡开。
    yield* this.over(1.1*w.difficulty.warn,(k,dt)=>{
      for(const c of pair) { c.vs+=c.side*-34*Math.sin(k*12)*dt; c.open=clamp01(k*2); }
      tower.x=mix(x0,450,smooth(k)); tower.y=mix(y0,520,smooth(k)); tower.pitch=mix(p0,.8,ease.out(k)); tower.stretch=-.08*ease.out(k); this.hunt(.5);
    });
    for(const c of pair) { c.hold={x:450+c.side*428,y:400,z:30}; c.from={...c.line[c.line.length-1]}; c.state='moor'; c.at=w.t; c.open=1; }
    w.sfx('boss:chain_shoot'); w.sfx('rush',{vol:.6});
    yield* this.over(.6,k=>{ tower.stretch=mix(-.08,.06,k); tower.pitch=mix(.8,REST_PITCH,k); this.hunt(.5); });
    // 往一头拽过去，再松开荡。
    let mid=450, amp=0, f=0, side=0, last=0, lone=0;
    const held=()=>pair.filter(c=>c.state==='moor');
    const ride=(dt:number)=>{
      const c=Math.cos(f)*dir, keep=held(), one=keep.length===1 ? keep[0].side : 0;
      mid+=(450+one*105-mid)*Math.min(1,dt*2.4);
      // 荡到两头离水老高，荡过河心贴着水面。
      tower.x=mid+amp*c; tower.y=520-20*c*c; tower.lift=8+100*c*c*amp/215;
      tower.roll=-(one?.3:.19)*c*amp/215; tower.pitch=REST_PITCH+.08*Math.sin(f*2); tower.stretch=.05*Math.abs(c);
      // 塔往这头荡，灯就甩向那头，一趟扫满整条河。
      const tx=Math.max(70,Math.min(830,450-(tower.bx-450)*1.75));
      this.turnRate=3.4; this.gazeWant=Math.atan2(930-tower.lens.y,tx-tower.lens.x);
    };
    yield* this.over(1.3,(k,dt)=>{ amp=215*smooth(k); ride(dt); });
    w.sfx('boss:hinge',{vol:1}); w.sfx('rush',{pan:-dir*.4});
    yield* this.over(12,(_,dt)=>{
      const n=held().length;
      if(!n) return true;
      // 剩一条的时候它会把断了的那头再甩出去勾岸，得趁这会儿把另一条也断了。
      lone=n===1 ? lone+dt : 0;
      if(lone>3.6) for(const c of pair) if(c.state==='rest') { c.open=1; c.from={...c.line[c.line.length-1]}; c.state='moor'; c.at=w.t; lone=0; w.sfx('boss:paper_swift',{pan:this.pan(c.hold!.x)}); }
      f+=dt*(n===1?2.35:1.9); amp+=((n===1?165:215)-amp)*Math.min(1,dt*2);
      ride(dt);
      const now=Math.floor(f/PI+.5);
      if(now!==side) {
        // 荡到河心，塔底擦着水面过去，前头的水全泼起来。
        side=now;
        const go=Math.sign(tower.glide.vx)||1, x=tower.bx, y=tower.by;
        river.spray(x+go*60,y+30,44,640); river.wave(x,y+20,330,90,1.2);
        w.sfx('boss:wave',{pan:this.pan(x)}); w.sfx('boss:wingbeat',{vol:.6}); w.fx.impulse(go*10,3);
        const m=Math.round(10*w.difficulty.count);
        for(let i=0;i<m;i++) for(const v of [0,1]) this.shoot(x+go*70,y+50,PI/2-go*(-.45+1.6*(i+v*.5)/m),165+v*62,{shape:'orb',color:'cyan',size:9});
      }
      const end=Math.floor(f/PI);
      if(end!==last) {
        last=end;
        w.sfx('boss:cloud_tow',{vol:.7,pan:this.pan(tower.bx)});
        for(const s of tower.storeys) s.vr+=Math.sign(tower.bx-450)*1.5;
        // 只剩一条链子拽着，荡到头就磕在岸上。
        if(n===1 && Math.sign(tower.bx-450)===held()[0].side) {
          slam(w,tower.bx+held()[0].side*110,tower.by,.6,{dirX:held()[0].side,dirY:0}); river.spray(tower.bx+held()[0].side*100,tower.by,30,560);
        }
      }
      return f>=TAU*3 || undefined;
    });
    const won=!held().length, vx=tower.glide.vx, x1=tower.x, y1=tower.y, l1=tower.lift, r1=tower.roll;
    this.ult=0; this.flow=70;
    if(won) {
      // 两边都没得拽了，它带着劲一头撞在岸上。
      const go=Math.sign(vx)||1, x2=450+go*285;
      this.flicker(1.6);
      yield* this.over(clamp01(Math.abs(x2-x1)/620)*.6+.12,k=>{ tower.x=mix(x1,x2,k*.7+k*k*.3); tower.y=mix(y1,520,k); tower.lift=l1*(1-k); tower.roll=mix(r1,go*.34,k); });
      slam(w,tower.x+go*110,tower.y-40,1,{dirX:go,dirY:0,color:WARM,sound:'boss:collapse'});
      w.sfx('boss:bronze',{pan:this.pan(tower.x)}); river.spray(tower.x+go*60,tower.y,60,760); river.wave(tower.x,tower.y,380,200,1.6);
      for(const [i,s] of tower.storeys.entries()) { s.vr+=go*(4+i); s.draw=0; s.rest=1; }
      this.expose(2.6); this.act('撞岸歪塔');
      const x3=tower.x;
      yield* this.over(2.6,k=>{ tower.x=mix(x3,450+go*150,smooth(k*1.4-.4)); tower.roll=go*(.34*(1-smooth(k*1.5-.5))+.05*Math.sin(k*26)*(1-k)); tower.lift=0; this.hunt(.35); });
    } else {
      for(const c of held()) this.unhook(c);
      w.sfx('boss:paper_hook',{vol:.7});
      yield* this.over(.5,k=>{ tower.x=x1+vx*.18*ease.out(k); tower.lift=l1*(1-k*k); tower.y=mix(y1,520,k); tower.roll=r1*(1-k); });
      river.spray(tower.x,tower.y+20,46,620); river.wave(tower.x,tower.y,330,120,1.3); w.sfx('boss:bridge_splash',{pan:this.pan(tower.x)}); w.fx.shake(.3);
      this.expose(1.1);
      yield* this.over(1,k=>{ tower.stretch=-.12*Math.cos(k*16)*(1-k)**2; this.hunt(.45); });
    }
    this.busy=false;
  }

  /** 三钩抢船：三条链子一起甩出去抢三艘灯船。救下来的靠岸帮忙照窗户，被它吞掉的让灯更亮。三条全断，它自己往后一仰。 */
  private *threeHooks():Co {
    const {w,tower,river}=this, x0=tower.x, y0=tower.y, had=this.tally.救船;
    this.begin('三钩抢船'); this.ult=2; this.call('ta-hook',1.8*w.difficulty.warn+.6);
    this.drizzle=0; this.hauling=false;
    const mid=river.spare();
    if(river.cover.length<2) this.shake();
    const team=river.chains.map(c=>({c,b:c.boat ?? river.boats.find(o=>o.state==='drift' && o.side===c.side)}));
    w.sfx('boss:cloud_tow',{vol:.9});
    for(const q of team) if(!q.b) {
      if(q.c===mid) { q.b=river.launch(this.helpers.reduce((n,b)=>n+b.side,0)>0?-1:1); q.b.x=450; q.b.angle=.05; q.b.y+=70; }
      else q.b=river.launch(q.c.side);
    }
    // 三艘船从下游一起漂过来，它蹲稳了抡钩子。
    yield* this.over(1.8*w.difficulty.warn,k=>{ tower.x=mix(x0,450,smooth(k)); tower.y=mix(y0,480,smooth(k)); tower.pitch=mix(REST_PITCH,.78,ease.out(k)); tower.stretch=-.07*k; this.hunt(.5); });
    w.sfx('boss:paper_hook',{vol:.9});
    yield* this.over(.6,(k,dt)=>{ for(const {c} of team) if(c.state==='rest') { c.vs+=(c.side||1)*-30*dt; c.open=clamp01(k*1.4); } this.hunt(.5); });
    for(const {c,b} of team) {
      if(c.state!=='rest' || !b || b.state!=='drift') continue;
      c.from={...c.line[c.line.length-1]}; c.boat=b; c.state='cast'; c.at=w.t;
      w.sfx('boss:chain_shoot',{pan:this.pan(b.x)});
      yield* this.over(.2,()=>this.hunt(.5));
    }
    let beat=.6;
    const t0=w.t;
    yield* this.over(12.5,(k,dt)=>{
      const pull=river.chains.filter(c=>c.state==='tow' || c.state==='cast'), n=pull.length;
      if(!n) return true;
      // 几条链子一起使劲，塔身一仰一仰地往回拽，歪向链子还多的那边。
      const t=w.t-t0, heave=Math.max(0,Math.sin(t*2.6))**2, lean=pull.reduce((a,c)=>a+c.side,0);
      tower.x=450-lean*16*heave; tower.y=480-20*heave; tower.pitch=REST_PITCH-.16*heave; tower.roll=-lean*.09*heave; tower.stretch=.05*heave;
      this.hunt(.62);
      beat-=dt;
      if(beat>0) return;
      beat=TAU/2.6;
      w.sfx('boss:bronze',{vol:.6}); w.sfx('boss:cloud_tow',{vol:.5});
      river.wave(tower.bx,tower.by,300,110,1.1);
      // 拽一下，塔脚下推一圈浪，船头也劈开两片水。
      const m=Math.round(20*w.difficulty.count), g=w.rng.next()*TAU;
      for(let i=0;i<m;i++) if(Math.sin(g+i*TAU/m)>-.3 && i%7>1) this.shoot(tower.bx+Math.cos(g+i*TAU/m)*125,tower.by+Math.sin(g+i*TAU/m)*82,g+i*TAU/m,178,{shape:'ring',color:'gold',size:10});
      for(const {boat:o} of pull) if(o?.state==='tow') { river.spray(o.x,o.y-60,14,300); for(const d of [-1,1]) for(const v of [0,1]) this.shoot(o.x+d*36,o.y-50,PI/2-d*(1.15-v*.3),110+v*45,{shape:'orb',color:'cyan',size:8}); }
    });
    const saved=this.tally.救船-had;
    this.ult=0;
    if(saved>=2) {
      // 正使着劲，链子断了，它往后一个趔趄坐进水里。
      this.act('断链仰塔'); this.expose(2.6); this.flicker(1.6);
      const y1=tower.y, p1=tower.pitch;
      yield* this.over(.42,k=>{ tower.y=mix(y1,395,ease.out(k)); tower.pitch=mix(p1,.12,ease.out(k)); tower.lift=36*Math.sin(k*PI); tower.roll*=.9; });
      slam(w,tower.bx,tower.by,.9,{dirY:-1,color:WARM}); w.sfx('boss:bridge_splash'); river.spray(tower.bx,tower.by+20,60,760); river.wave(tower.bx,tower.by,380,200,1.6);
      for(const [i,s] of tower.storeys.entries()) { s.vr+=(i%2?-1:1)*4; s.draw=0; s.rest=1; }
      yield* this.over(2.4,k=>{ tower.lift=0; tower.pitch=mix(.12,REST_PITCH,smooth(k*1.5-.5))+.05*Math.sin(k*22)*(1-k); tower.y=mix(395,500,smooth(k*1.4-.4)); this.hunt(.35); });
    } else {
      this.expose(1.1);
      yield* this.over(1,k=>{ tower.stretch=.08*Math.sin(k*PI); this.hunt(.5); });
    }
    this.hauling=true; this.nextHaul=w.t+5;
    this.busy=false;
  }

  /** 拆塔围人：上面三层拆下来漂在水上，围成一圈打着转往中间收，收到头狠狠一夹。划一笔就能把其中一层推开。 */
  private *encircle():Co {
    const {w,tower,river}=this, p=w.player, x0=tower.x, y0=tower.y;
    this.begin('拆塔围人'); this.ult=3; this.call('ta-ring',.9*w.difficulty.warn);
    this.drizzle=0; this.hauling=false;
    w.sfx('boss:hinge',{vol:1}); w.sfx('boss:bridge_break',{vol:.6});
    const c={x:Math.max(300,Math.min(600,p.x)),y:Math.max(660,Math.min(880,p.y))};
    let turnAt=-PI/2, spin=.8, R=325;
    const spot=(l:Loose)=>({x:Math.max(80,Math.min(820,c.x+Math.cos(turnAt+l.slot*TAU/3)*R)),y:c.y+Math.sin(turnAt+l.slot*TAU/3)*R*.86});
    const topOf=()=>{ const f=tower.storeys[0].frame; return (h:number)=>({x:f.o.x+f.u.x*h,y:f.o.y+f.u.y*h,z:f.o.z+f.u.z*h}); };
    // 塔先抖散，一层层甩出去，灯头落下来坐在底层上。
    yield* this.over(.9*w.difficulty.warn,k=>{ tower.stretch=.3*ease.out(k); tower.roll=.05*Math.sin(k*42)*k; tower.x=mix(x0,c.x,smooth(k)*.4); this.hunt(.4); for(const s of tower.storeys.slice(1)) s.want=6*k; });
    const team:Loose[]=[1,2,3].map((i,n)=>({s:tower.storeys[i],slot:n,mode:'ring',vx:0,vy:0,at:w.t+n*.2,was:[]}));
    const from=team.map(l=>({...l.s.frame.o}));
    for(const [n,l] of team.entries()) l.s.at={...from[n]};
    this.pack=team;
    const x1=tower.x;
    yield* this.over(1.6,(k,dt)=>{
      tower.stretch=.3*(1-smooth(k)); tower.settle=smooth(k*1.3); tower.x=mix(x1,c.x,smooth(k)); tower.y=mix(y0,430,smooth(k)); this.hunt(.5);
      turnAt+=spin*dt;
      for(const [n,l] of team.entries()) {
        if(l.mode!=='ring') { this.adrift(l,dt); continue; }
        const q=clamp01((w.t-l.at)/.95), e=smooth(q), to=spot(l);
        if(q>0 && !l.was.length) { l.was=[to]; w.sfx('boss:heavy_swing',{pan:this.pan(l.s.x)}); }
        l.s.out=clamp01(q*2.2); l.s.tilt=1.25; l.s.want=7;
        l.s.at={x:mix(from[n].x,to.x,e),y:mix(from[n].y,to.y,e)-80*Math.sin(q*PI),z:mix(from[n].z,46,e)+60*Math.sin(q*PI)};
      }
    });
    for(const l of team) { l.was=[]; river.spray(l.s.x,l.s.y+40,20,420); }
    w.sfx('boss:bridge_splash');
    let drop=0, broke=false;
    const ring=()=>team.filter(l=>l.mode==='ring');
    const turnRing=(dt:number,lethal=true)=>{
      turnAt+=spin*dt;
      tower.x+=(Math.max(260,Math.min(640,c.x))-tower.x)*Math.min(1,dt*1.5); tower.y=430+14*Math.sin(w.t*1.7);
      for(const l of team) {
        if(l.mode!=='ring') { this.adrift(l,dt); continue; }
        const to=spot(l); l.s.out=1; l.s.want=(spin>0?1:-1)*9; l.s.at={x:to.x,y:to.y,z:46};
        const now=[{x:to.x-l.s.r*.35,y:to.y},{x:to.x+l.s.r*.35,y:to.y}];
        if(lethal && l.was.length) sweep(w,l.s.part,l.was,now,l.s.r*.72);
        l.was=now;
        if(w.frameNo%3===0) river.spray(to.x,to.y+36,2,220);
        // 挡路的漂檐被挤到一边去。
        for(const e of river.cover) { const ex=e.x-to.x, ey=e.y-to.y, d=Math.hypot(ex,ey)||1, r=l.s.r*1.3+river.radius(e); if(d<r) { e.vx+=ex/d*(r-d)*14*dt; e.vy+=ey/d*(r-d)*14*dt; } }
        w.fx.push(to.x,to.y,-Math.sin(turnAt+l.slot*TAU/3)*spin*260,Math.cos(turnAt+l.slot*TAU/3)*spin*260,90);
      }
      this.hunt(.7);
      if(!ring().length) broke=true;
      return broke;
    };
    for(let n=0;n<2 && !broke;n++) {
      const sec=n?4.2:5.2, r0=R;
      yield* this.over(sec,(k,dt)=>{
        // 圈子跟着人挪，挪得比人慢，收得越紧转得越快。
        const vx=p.x-c.x, vy=p.y-c.y, d=Math.hypot(vx,vy)||1, v=Math.min(d,(n?105:85)*dt);
        c.x=Math.max(270,Math.min(630,c.x+vx/d*v)); c.y=Math.max(640,Math.min(900,c.y+vy/d*v));
        R=mix(r0,165,smooth(k)); spin=(n?-1:1)*mix(.75,1.5,k);
        drop-=dt;
        if(drop<0) {
          drop=(n?.34:.42)/w.difficulty.count;
          // 转着的檐角往后甩水。
          for(const l of ring()) { const a=turnAt+l.slot*TAU/3; this.shoot(l.s.x,l.s.y,a-(spin>0?1:-1)*(PI/2+.5),105,{shape:'crystal',color:HORN,size:9}); }
        }
        return turnRing(dt) || undefined;
      });
      if(broke) break;
      // 夹之前先往外一撑，水从圈里被挤起来。
      w.sfx('boss:surf',{pan:this.pan(c.x)});
      yield* this.over(.5*w.difficulty.warn,(k,dt)=>{ R=mix(165,205,ease.out(k)); river.spray(c.x,c.y+30,2,200+200*k); return turnRing(dt) || undefined; });
      if(broke) break;
      w.sfx('rush',{pan:this.pan(c.x)});
      yield* this.over(.24,(k,dt)=>{ R=mix(205,84,ease.in(k)); return turnRing(dt) || undefined; });
      if(broke) break;
      slam(w,c.x,c.y,.9,{color:[.6,.9,1],sound:'boss:bridge_break'}); w.sfx('boss:bronze',{pan:this.pan(c.x)});
      river.spray(c.x,c.y,60,820); river.wave(c.x,c.y,380,260,1.6);
      const m=Math.round(24*w.difficulty.count), g=w.rng.next()*TAU;
      for(let i=0;i<m;i++) if(i%6>1) for(const v of [0,1]) this.shoot(c.x+Math.cos(g+i*TAU/m)*130,c.y+Math.sin(g+i*TAU/m)*112,g+(i+v*.4)*TAU/m,150+v*60,{shape:'orb',color:'cyan',size:9});
      if(n) break;
      yield* this.over(.8,(k,dt)=>{ R=mix(84,300,ease.out(k)); spin=mix(1.5,-.75,k); return turnRing(dt) || undefined; });
    }
    // 归位。被划散了就东倒西歪地飞回去，扣也扣不严。
    this.ult=0;
    if(broke) { this.act('塔层散架'); this.flicker(1.8); this.expose(3); }
    const back=team.map(l=>({...l.s.at})), slow=broke?1.7:1.15, tall=[0,14,14,14].map((g,i)=>tower.storeys[i].h+(i?g:14));
    yield* this.over(slow,(k,dt)=>{
      tower.settle=1-smooth(k*1.25-.25); tower.y=mix(430,530,smooth(k)); tower.x+=(450-tower.x)*Math.min(1,dt*2); tower.roll=broke ? .09*Math.sin(k*19)*(1-k*.5) : 0;
      const at=topOf();
      let h=tall[0];
      for(const [n,l] of team.entries()) {
        const q=clamp01(k*1.25-n*.12), e=smooth(q), to=at(h); h+=tall[n+1];
        l.s.want=(broke?-4:6)*(1-q);
        l.s.at={x:mix(back[n].x,to.x,e),y:mix(back[n].y,to.y,e)-110*Math.sin(q*PI),z:mix(back[n].z,to.z,e)+90*Math.sin(q*PI)};
        const was=l.s.out; l.s.out=1-smooth((q-.68)/.32); l.s.tilt=mix(1.25,l.s.pitch,e);
        if(was>.02 && l.s.out<=.02) { l.s.vp-=2.5; w.sfx('boss:bridge_break',{vol:.6,pan:this.pan(tower.bx)}); w.fx.shake(.16); }
      }
      this.hunt(.4);
    });
    this.pack=[];
    for(const l of team) { l.s.out=0; l.s.want=0; }
    tower.settle=0;
    if(!broke) this.expose(1.1);
    yield* this.over(broke?2:1,k=>{ tower.roll=(broke?.16:.05)*Math.sin(k*(broke?15:9))*(1-k); this.hunt(.4); });
    this.hauling=true; this.nextHaul=Math.max(this.nextHaul,w.t+4);
    this.busy=false;
  }
  /** 一笔把围过来的那层推开。 */
  private shove(l:Loose,a:number,byEave=false) {
    const {w,river}=this;
    if(l.mode!=='ring') return;
    l.mode='free'; l.at=w.t; l.vx=Math.cos(a)*980; l.vy=Math.sin(a)*980;
    this.tally.划层++;
    if(byEave) { this.strike(.12,'檐挡飞层'); this.expose(3.2); this.flicker(1.6); }
    l.s.blind=4; l.s.part.flash=1; l.s.spin*=-1;
    slam(w,l.s.x,l.s.y,.6,{dirX:Math.cos(a),dirY:Math.sin(a)}); river.spray(l.s.x,l.s.y,30,520); river.wave(l.s.x,l.s.y,300,0,.9);
    w.sfx('boss:surf',{pan:this.pan(l.s.x)}); w.journal.event('划开塔层');
  }
  /** 推开的那层在水上滑出去，撞岸弹回来，撞到别的层就把它也带飞。 */
  private adrift(l:Loose,dt:number) {
    const {w,river,tower}=this, {s}=l, drag=Math.exp(-dt*1.5);
    l.vx*=drag; l.vy*=drag;
    s.at={x:s.at.x+l.vx*dt,y:s.at.y+l.vy*dt,z:46}; s.want*=drag;
    if(Math.hypot(l.vx,l.vy)>160) { river.spray(s.at.x,s.at.y+30,3,300); for(const b of w.bullets.list) if(!b.dead && !b.hard && Math.hypot(b.x-s.at.x,b.y-s.at.y)<s.r) w.bulletToGold(b); }
    const knock=(dirX:number,dirY:number)=>{ slam(w,s.at.x+dirX*s.r,s.at.y+dirY*s.r,.6,{dirX,dirY}); s.spin*=-.6; };
    if(s.at.x<100 && l.vx<0 || s.at.x>800 && l.vx>0) { const d=Math.sign(l.vx); if(Math.abs(l.vx)>200) knock(d,0); l.vx*=-.35; }
    if(s.at.y>1110 && l.vy>0) l.vy*=-.35;
    if(l.vy<0 && Math.hypot(s.at.x-tower.bx,(s.at.y-tower.by)*1.3)<s.r+130) { knock(0,-1); this.flicker(.8); tower.storeys[0].vr+=Math.sign(l.vx||1)*4; l.vy*=-.4; }
    // 停下来以后别压在别的层上。
    for(const o of this.pack) if(o!==l && o.s.out>.9) { const ox=s.at.x-o.s.at.x, oy=s.at.y-o.s.at.y, d=Math.hypot(ox,oy)||1, need=(s.r+o.s.r)*1.35-d; if(need>0) { l.vx+=ox/d*need*9*dt; l.vy+=oy/d*need*9*dt; } }
    for(const o of this.pack) if(o.mode==='ring' && Math.hypot(l.vx,l.vy)>260 && Math.hypot(o.s.at.x-s.at.x,o.s.at.y-s.at.y)<o.s.r+s.r) { this.shove(o,Math.atan2(o.s.at.y-s.at.y,o.s.at.x-s.at.x)); l.vx*=.3; l.vy*=.3; }
  }

  // ================================================================ 分段

  private reset() {
    const {tower,river}=this;
    this.busy=false; this.twin=0; this.drizzle=0; this.slicing=undefined; this.dark=false; this.hauling=true;
    tower.glide.cut();
    // 出招被打断时，身子从现在的样子慢慢收回来。
    tower.x=450; tower.y=530; this.alarm=this.w.player.glare.k=0;
    for(const s of tower.storeys) { s.want=0; s.draw=0; }
    this.ult=0; this.pack=[]; this.flow=70;
    for(const k of river.chains) if(k.state==='moor') this.unhook(k);
    for(const k of river.chains) if(k.state==='cast') { k.state='rest'; if(k.boat) k.boat.state='free'; k.boat=undefined; }
    for(const b of river.boats) if(b.state==='drift') { b.state='free'; b.at=this.w.t; }
  }

  private *fight(n:number):Co {
    const {w,body}=this;
    this.reset();
    this.phase=n; this.ready=true; this.vented=false; this.began=w.t;
    body.data.brushPace=[0,.25,.36,.47,.58][n];
    this.scorch=n===4 ? .8 : 0;
    this.nextSupply=w.t+(n===1?.4:.8); this.nextHaul=n===2 ? w.t+.6 : w.t+7;
    w.player.ink=Math.max(w.player.ink,.45);
    this.score.play(n);
    try {
      for(let i=0;;i++) for(const move of this.moves(n,i)) {
        if(this.due) { this.vented=true; yield* n===1 ? this.swing() : n===2 ? this.threeHooks() : this.encircle(); }
        yield* move();
      }
    } finally { this.phase=0; this.reset(); }
  }

  private moves(n:number,i:number):(()=>Co)[] {
    const {w}=this, odd=i%2;
    if(n===1) return [()=>this.search(3.6),()=>this.fling(),()=>this.search(2.6),()=>this.stomp()];
    if(n===2) return [()=>this.search(3),()=>this.ringBells(),()=>this.search(2.4),()=>odd ? this.fling() : this.stomp()];
    if(n===3) return [()=>i ? this.search(1.8) : w.wait(.2),()=>this.whirl(3.4),()=>this.slice(odd?2:1),()=>this.search(1.6),()=>odd ? this.stomp() : this.ringBells(),()=>this.slice(odd?1:2)];
    return [()=>this.topple(),()=>this.twinSearch(2.2),()=>this.slice(odd?1:2,2),()=>odd ? this.stomp() : this.whirl(2.6)];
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
    this.score.turn(this.body.data.phase);
    this.flicker(1.3); this.flash=.7;
    slam(w,tower.bx,tower.by-120,.9,{dirY:-1,color:WARM});
    w.sfx('boss:bronze'); w.sfx('boss:bridge_break',{vol:.8});
    for(const [i,s] of tower.storeys.entries()) { s.vr+=(i%2?-1:1)*5; s.vp-=3; s.spin+=(i%2?-1:1)*7; }
    this.shake(260,690); this.shake(640,650);
  }

  // ================================================================ 开场

  private asking?:Chain;
  private cutBy=false;


  /** 雾里先看见一艘没人划的灯船被链子往河心拖。玩家一笔砍断，链子抽回去敲响了塔，灯才亮起来找人。 */
  private *enter():Co {
    const {w,tower,river}=this, k=river.chains[1], b=river.launch(1);
    this.act('雾里拖船');
    w.music(null,1.6); this.score.prepare(1);
    this.curtain=0; this.shown=.1; this.slips=0; this.dark=true;
    tower.x=450; tower.y=520; tower.glide.place(450,520);
    Object.assign(b,{x:640,y:960,angle:-.2});
    k.boat=b; k.state='tow'; k.at=w.t; b.state='tow';
    w.fork(this.over(1.3,q=>{ this.curtain=smooth(q); }));
    w.fork((function*(){ yield* w.wait(.5); w.sfx('boss:cloud_tow',{vol:.7,pan:.3}); })());
    w.caption('老盾','那艘灯船没人划，怎么自己往河心走？',2.7);
    const hold=()=>{ if(b.y<700) b.slip=Math.max(b.slip,.02); };
    for(let t=0;t<3;t+=w.dt) { hold(); yield; }
    w.caption('小满','船上还有人！我去砍断那条链子。',2.6);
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
    w.sfx('boss:bell_toll'); river.wave(tower.bx,tower.by,300,0,1.6); river.wave(tower.bx,tower.by,220,0,1.2);
    this.toll=1; this.flash=.8;
    for(const [i,s] of tower.storeys.entries()) s.vr+=(i%2?-1:1)*3;
    yield* this.over(1.5,q=>{ this.shown=mix(.1,1,smooth(q)); this.slips=smooth(q*2-1); this.toll=1-q*.6; for(const [i,s] of tower.storeys.entries()) s.bright=1.7*smooth(q*5-i)*(1-smooth(q*2.4-1.3-i*.1)); });
    this.dark=false;
    w.sfx('lamp',{vol:1}); w.sfx('laser_charge',{vol:.5,lead:.6}); this.score.play(1);
    // 灯先往两边找，最后落在人身上。
    w.fork(this.over(7.5,q=>{ this.turnRate=1.1; this.gazeWant=q<.5 ? PI/2+.62*Math.sin(q*12) : Math.atan2(w.player.y-tower.lens.y,w.player.x-tower.lens.x); this.toll=.4*(1-q); }));
    yield* w.wait(1);
    yield* w.wait(shout(w,'ta-1')+.4);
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
    if(won) this.score.finish(); else w.music('stage2',1.6);
    this.act(won?'名册散灯':'塔灯熄灭');
    const run=function*(this:PagodaBattle,co:Co):Co { for(;;) { this.tick(w.dt); if(co.next().done) return; yield; } }.bind(this);
    const pause=(sec:number)=>this.over(sec,()=>{});
    if(won) {
      w.sfx('boss:bronze'); w.sfx('boss:collapse'); w.fx.shake(.5);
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
      shout(w,'ta-end');
      // 船家从下游划过来，灯自己往认得的船上靠。
      const fleet=[-1,1,-1,1].map((side,i)=>{ const b=river.launch(side); b.x=450+side*(i<2?130:290); b.y=1290+i*50; b.state='leave'; b.lamp=.5; return b; });
      for(const b of river.boats) if(!fleet.includes(b)) fleet.push(b);
      this.lanterns.forEach((l,i)=>{ if(i%3) l.home=fleet[i%fleet.length]; });
      yield* run(this.over(3.7,()=>{ for(const b of fleet) { if(b.state==='leave' && b.y<760+Math.abs(b.x-450)*.5) b.state='rest'; b.lamp=Math.min(1.5,b.lamp+w.dt*.3); } }));
      w.caption('小满','名字都还给你们，回家吧！',2.4);
      yield* run(pause(2.6));
      w.music('stage2',1.6);
      w.caption('老盾','还差一半的船，都躲进下游的雾里了。',3);
      yield* run(pause(2.9));
    } else {
      yield* run(this.over(1.4,k=>{ this.shown=1-.75*k; tower.roll=.16*smooth(k); }));
      this.scatter(tower.lens.x,tower.lens.y+80,14);
      w.caption('老盾','灯灭了，它缩回雾里去了。',2.6);
      yield* run(this.over(3.4,k=>{ this.shown=.25*(1-smooth(k)); tower.y=530-300*smooth(k); }));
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
    for(let n=start;n<=4;n++) yield* w.phase(body,{name:'宝塔 · '+['探灯','钩船','转塔','倒塔'][n-1],hp:HP[n],time:LIMIT[n]},()=>this.fight(n));
  }
}

export const Pagoda:EnemyDef={
  sprite:'boss-pagoda-hit',hp:1,score:30000,drops:['medal','ink'],explosion:'xl',
  invulnerable:true,noCollide:true,boss:{name:'锁名塔',phases:4},
  *ai(e,g):Co { yield* new PagodaBattle(g as World,e).play(g); },
};

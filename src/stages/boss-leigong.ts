// 雷公：替天城打雷的巨人。他敲鼓，云里就落雷；雷只认最近的铜。
// 玩家一笔推走铜鼓，雷就跟着走，推到他身边，雷会从鼓面跳进他胸口。抡锤砸空会卡在云里，打断一柄就永远少一柄。
import { chant, score, shout, type ShoutId } from './shouts';
import type { World } from '../game/world';
import { BossScore } from './boss-score';
import type { Enemy, EnemyDef } from '../game/enemy';
import type { ChapterPath, Co } from '../game/api';
import type { Renderer } from '../gl/renderer';
import type { BulletStyle } from '../game/bullets';
import { PK } from '../gl/particles';
import { clamp, segDist2 } from '../core/math';
import { type BossActor, PI, Strokes, TAU, clamp01, mix, shareHealth, slam, smooth, sweep, touchStroke } from './boss-kit';
import { type Arm, CHEST, Giant, HAFT, HALO, type Hammer, v3 } from './boss-leigong-body';
import { CHEST_LEAP, type Drop, type Drum, DRUM_R, DrumField, type Hunt, type Node, Storm } from './boss-leigong-storm';
import { type Ult, ultimate } from './boss-leigong-ult';
import { SKY, drawLeigong, drawNearCloud } from '../art/bosses/leigong';

type Move='ult'|'press'|'call'|'smash'|'chime'|'throw'|'sweep'|'roll'|'web'|'rain';
interface Act { name:Move; side:0|1 }
const act=(name:Move,side:0|1=1):Act=>({name,side});
/** 每段的招式轮着来，后一段都比前一段多一样新的。 */
const ROUNDS:Act[][]=[[],
  [act('call'),act('roll'),act('chime'),act('press',1),act('call'),act('smash',1)],
  [act('throw',0),act('call'),act('smash',1),act('press',0),act('throw',1),act('call'),act('smash',0),act('roll')],
  [act('web'),act('press',1),act('throw',0),act('web'),act('sweep',0),act('call'),act('smash',0),act('roll')],
  [act('rain'),act('call'),act('press',1),act('web'),act('throw',0),act('rain'),act('sweep',1),act('call'),act('smash',1)],
];
/** 大招被破以后他急了，先发一通脾气，再接着轮。 */
const AFTER:Act[][]=[[],
  [act('chime'),act('smash',0)],
  [act('roll'),act('press',0)],
  [act('sweep',0),act('roll')],
  [act('sweep',1),act('roll')],
];
/** 平时站多高，压上来时站多高。脸在胸口上方约 140。 */
export const BASE=396, NEAR=572;
const HP=[0,1650,1950,2300,2000], TIME=[0,55,59,62,68], PACE=[0,.25,.36,.47,.57];
/** 鼓平时漂在哪。每段换一个阵形，都离他胸口远一点，要推一把才够得着。 */
const FORM=[[],
  [[200,770],[700,725]],
  [[180,725],[720,725],[450,860]],
  [[195,700],[705,700],[450,920]],
  [[160,750],[740,750],[450,830]],
];
export const GOLD:BulletStyle={shape:'rice',color:'gold',size:10};
export const LIGHT:BulletStyle={shape:'orb',color:'amber',size:9};
type Memory=ChapterPath & { leigongHammers?:boolean[] };

/** 雷公敲过来的一面网。拍子一到才通电，形状就是鼓现在的位置。 */
export interface Web { links:[Node,Node][]; at:number; beats:number; lit:number; count:number; shocked:boolean;
  /** 只连这几面，踢鼓时先踢出去的先连上。 */
  only?:Set<Drum> }
export interface Scrap { x:number; y:number; vx:number; vy:number; angle:number; spin:number; at:number; side:number }

export class LeigongBattle implements BossActor {
  ready=false;
  readonly giant=new Giant();
  readonly drums:DrumField;
  readonly storm:Storm;
  web?:Web;
  phase=0;
  /** 挨了雷或断了锤，缓不过来的时刻。这段时间打哪都疼。 */
  stunUntil=-1;
  /** 收势露出胸口的时刻。 */
  openUntil=-1;
  opacity=0;
  /** 天色，0 平常，1 万雷压顶。 */
  gloom=0; wantGloom=0;
  /** 云海里往外推的浪。 */
  waves:{x:number;y:number;at:number;power:number}[]=[];
  /** 雷光照亮整片云的余亮，和它从哪来。 */
  flash={x:450,y:300,power:0};
  scraps:Scrap[]=[];
  /** 散场时飞出来的原签。 */
  slips:{x:number;y:number;vx:number;vy:number;at:number;turn:number;seed:number}[]=[];
  opened=false;
  private act?:Co;
  private round=0;
  private queue:Act[]=[];
  private strokes:Strokes;
  /** 这一招最该动的那面鼓，手柄起笔用。 */
  handy?:Drum;
  private harmless=false;
  /** 离玩家最近的那柄飞锤。 */
  get flying():Hammer|undefined {
    const p=this.w.player, far=(m:Hammer)=>Math.hypot(m.head.x-p.x,m.head.y-p.y);
    return this.giant.arms.map(a=>a.hammer).filter(m=>m.mode==='fly').sort((a,b)=>far(a)-far(b))[0];
  }
  /** 正在放的半血大招。每段只放一次，放过就记下。 */
  ult?:Ult;
  private ultDone=false; private phaseAt=0;
  private readonly score:BossScore;
  private readonly calm:boolean;

  constructor(readonly w:World,readonly e:Enemy) {
    this.score=new BossScore(w,'boss-leigong','leigong');
    void w.r?.pictures?.load(SKY);
    this.drums=new DrumField(w,()=>({x:this.giant.x,y:this.giant.y}));
    this.storm=new Storm(w,this.drums,()=>({x:this.giant.x,y:this.giant.y}));
    this.strokes=new Strokes(w);
    this.calm=w.brush.reducedMotion;
    e.data.staged=true;
    for(const a of this.giant.arms) {
      const h=a.hammer.part=w.attach(e,{sprite:'boss-leigong-core',hp:1,noCollide:true,score:0,radius:50,hits:[[0,0,62],[0,118,40],[0,59,34],[0,118,34]]},[0,0],{followRot:false});
      h.data.staged=h.data.decorative=true;
      h.data.contentRole='part';
      h.contact='sweep';
    }
    this.share();
    this.giant.place(450,BASE);
  }

  // ------------------------------------------------------------ 伤害

  private share() {
    const {w,e,giant}=this, arms=giant.arms, parts=[e,...arms.map(a=>a.hammer.part)];
    shareHealth(w,e,parts,(p,x,y)=>{
      const down=w.t<this.stunUntil, open=w.t<this.openUntil;
      if(p!==e) return 1.1;
      // 胸口的鼓面吃全伤，甲片只吃一半。缓不过来时全身都软。
      const chest=Math.hypot(x-giant.x,y-giant.y)<CHEST+16;
      return chest ? down ? 1.75 : open ? 1.35 : 1 : down ? .95 : .5;
    });
    for(const a of arms) {
      const p=a.hammer.part, own=p.data.applyDamage;
      p.data.applyDamage=(amount:number,...rest:unknown[])=>{
        const m=a.hammer;
        if(m.mode==='stuck') { m.pool-=amount; m.hitAt=w.t; }
        return own(amount,...rest);
      };
    }
  }

  /** 机关打出来的血，按整段血量的比例扣。 */
  private counter(part:number,label:string) {
    const {w,e}=this, amount=Math.min(e.hp,e.maxHp*part);
    if(e.dead || e.hp<=0 || !this.ready) return;
    w.journal.event(label);
    w.journal.hit('counter',amount);
    e.hp=Math.max(0,e.hp-amount);
  }

  /** 雷进了胸口的鼓。鼓声把身边的铜鼓全震开。 */
  private shocked(power:number) {
    const {w,giant:g}=this;
    this.counter(.15*power,'引雷劈中雷公');
    g.heat=2.2; g.jolt=.9; g.crack=Math.min(1,g.crack+.11*power);
    this.stagger(2.5);
    w.clearBullets(true);
    slam(w,g.x,g.y,.85,{dirY:-1,color:[1.4,1.1,2.4],sound:'boss:drum'});
    w.sfx('boss:cry_leigong',{vol:.8,pan:(g.x-450)/620});
    this.wave(g.x,g.y+120,1.1);
    for(const d of this.drums.list) if(!d.held) {
      const dx=d.x-g.x, dy=d.y-g.y, l=Math.hypot(dx,dy)||1;
      if(l>470) continue;
      const v=640+w.rng.next()*110;
      d.kick(dx/l*v,Math.max(.35,dy/l)*v,w.t);
      d.foe=false;
    }
    g.glide.cut();
  }

  /** 打断手上的招，往后仰。 */
  private stagger(sec:number) {
    const {w,giant:g,ult}=this;
    // 大招里挨一下只踉跄半拍，挨够了才整个垮下来。
    if(ult) { ult.hits++; ult.flinchAt=w.t; this.openUntil=Math.max(this.openUntil,w.t+.8); return; }
    this.stunUntil=Math.max(this.stunUntil,w.t+sec);
    // 断锤是在招式自己的协程里发生的，不能当场把它掐掉，等这一帧走完再换。
    this.reeling=sec;
    g.rage=0;
  }

  private reeling=0;

  /** 收掉没打完的招，飞在外面的锤和抓着的鼓都落回来。 */
  private drop() {
    this.act?.return();
    this.reeling=0;
    this.act=undefined;
    this.storm.clear();
    this.web=undefined;
    this.handy=undefined;
    this.w.fx.clearCharges();
    this.ult=undefined;
    this.shade=undefined;
    for(const a of this.giant.arms) if(a.hammer.mode==='stuck' || a.hammer.mode==='fly') a.hammer.mode='held';
    for(const d of this.drums.list) d.held=d.mute=false;
  }

  *reel(sec:number):Co {
    const {giant:g}=this, side=g.x<450?1:-1;
    yield* this.hold(sec,(k,t)=>{
      const fall=1-smooth((k-.62)/.38);
      g.walk=0;
      g.want.x=450-side*70; g.want.y=BASE;
      g.want.lean=side*.2*fall+.05*Math.sin(t*9)*fall; g.want.pitch=-.5*fall; g.want.yaw=side*.3*fall;
      for(const a of g.arms) {
        const p=g.at(a.side*(300-40*fall),120*fall+20,70);
        a.goal=p; a.point={x:a.side*.8,y:.5-1.1*(1-fall),z:.2}; a.rate=5; a.busy=true;
      }
    });
    g.want.lean=g.want.pitch=g.want.yaw=0;
  }

  // ------------------------------------------------------------ 小工具

  /** each 返回 true 就提前结束。 */
  *hold(sec:number,each?:(k:number,t:number)=>void|boolean):Co {
    let t=0;
    each?.(0,0);
    while(t<sec) { yield; t+=this.w.dt; if(each?.(clamp01(t/sec),t)===true) return; }
  }

  /** 把一段蓄力稍微拉长或收短，让落点踩在鼓点上。 */
  onBeat(sec:number) {
    const b=this.w.audio.beat(), len=60/(b.bpm||126);
    const over=(b.phase+sec/len)%1;
    return sec+(over<.5 ? -over : 1-over)*len;
  }
  get beat() { return 60/(this.w.audio.beat().bpm||126); }
  get warn() { return this.w.difficulty.warn/1.15; }
  pan(x:number) { return (x-450)/620; }
  wave(x:number,y:number,power:number) {
    this.waves.push({x,y,at:this.w.t,power});
    if(this.waves.length>8) this.waves.shift();
  }

  /** 被腿推开的云，一团团往两边滚。 */
  swells:{x:number;y:number;dir:number;at:number;power:number}[]=[];
  /** 一脚踩进云里。 */
  private tread(x:number,y:number,dir:number,power:number) {
    const {w}=this;
    this.wave(x,y,.5+.7*power);
    this.swells.push({x,y:y+16,dir,at:w.t,power});
    w.sfx('boss:gale',{vol:.22+.4*power,pan:this.pan(x)});
    w.fx.burst(x,y+10,Math.round(6+12*power),170+130*power,[.8,.8,1],.6);
    if(power>.6) { w.fx.shake(.16*power); w.sfx('boss:drum',{vol:.5,pan:this.pan(x)}); }
  }

  /** 落雷的光。越近越亮，从不整屏泛白。 */
  light(x:number,y:number,power:number) {
    const {w,flash}=this, k=this.calm?.5:1;
    if(power*k<flash.power) return;
    flash.x=x; flash.y=y; flash.power=power*k;
    w.fx.flash(.05*power*k,[.75,.7,1.2]);
  }

  /** 正喊着的一句：at 是开口的时刻，每帧按它走到的位置一拍一拍喊。 */
  private line?:{at:number; say:(t:number)=>void};
  /** 喊一句，让重音正好落在 sec 秒以后的那一下上。 */
  hail(id:ShoutId,sec:number) { this.line={at:this.w.t+sec-score(id).accent,say:chant(this.w,id)}; }

  /** 他一声大喊，山和云跟着抖。画面照 at 往后推着算。 */
  quake={at:-9,power:0};
  /** 喊声震开的那一下：镜头一晃，铜鼓嗡嗡响，两边山上往下掉石头渣和灰。 */
  rumble(power:number) {
    const {w}=this;
    this.quake={at:w.t,power};
    w.sfx('boss:quake',{vol:power}); w.sfx('boss:bronze',{vol:.5*power});
    w.fx.shake(.42*power); this.wave(this.giant.x,this.giant.y,.9*power);
    for(const d of this.drums.list) { d.heat=Math.max(d.heat,.9); d.vs+=3.5; w.fx.shockwave(d.x,d.y,150,5,.6); }
    for(let i=0;i<(this.calm ? 14 : 44);i++) {
      const stone=i%3>0, side=w.rng.next()<.5 ? -1 : 1, x=450+side*(450-240*w.rng.next()**2);
      w.fx.emit({x,y:-20+420*w.rng.next(),vx:-side*30*w.rng.next(),vy:40+120*w.rng.next(),grav:stone ? 620 : 60,drag:stone ? .2 : 1.6,delay:.35*w.rng.next(),
        life:stone ? 1.3 : 1.7,size:stone ? 4+7*w.rng.next() : 30,sizeEnd:stone ? 3 : 90,rot:6*w.rng.next(),spin:stone ? 6*side : .4*side,
        r:.24,g:.21,b:.29,a:stone ? .95 : .3,kind:stone ? PK.Shard : PK.SmokeShape});
    }
  }

  /** 停顿的那一拍里，云和鼓上的电往一处聚。1 是聚满了。 */
  pool=0;

  private get pace() { return [1,1,.9,.84,.78][this.phase]; }

  // ------------------------------------------------------------ 每帧

  private tick(busy:boolean,posed=false) {
    const {w,giant:g,e,storm,drums}=this, dt=w.dt;
    const pts=this.strokes.take();
    if(pts && !e.dead) this.stroke(pts);
    g.walk=busy ? 1 : 0; g.wantPart=0;
    if(busy) {
      if(!this.act) this.next();
      if(this.act?.next().done) this.act=undefined;
      if(this.reeling) { const sec=this.reeling; this.drop(); this.act=this.reel(sec); }
      this.pressure();
    } else if(!posed && this.ready) for(const a of g.arms) a.busy=false;
    g.sync(w.t,dt);
    if(g.step) { this.tread(g.step.x,g.step.y,g.step.dir,.5); g.step=undefined; }
    this.swells=this.swells.filter(q=>w.t-q.at<1.3);
    drums.tick(480);
    this.bump();
    this.line?.say(w.t-this.line.at);
    storm.tick(h=>this.strike(h),(d,chain)=>this.dropped(d,chain));
    this.weave();
    this.forge();
    this.gloom=mix(this.gloom,this.wantGloom,1-Math.exp(-dt*1.3));
    this.flash.power*=Math.exp(-dt*(this.calm?3:5.5));
    this.waves=this.waves.filter(v=>w.t-v.at<1.5);
    this.scraps=this.scraps.filter(s=>w.t-s.at<1.5);
    for(const s of this.scraps) { s.x+=s.vx*dt; s.y+=s.vy*dt; s.vy+=520*dt; s.angle+=s.spin*dt; }
    e.x=g.x; e.y=g.y; e.angle=g.lean;
    e.data.hudHint='';
    if(g.jolt>0 && w.frameNo%4===0) w.fx.burst(g.x+(w.rng.next()-.5)*380,g.y-80+(w.rng.next()-.5)*220,3,210,[1.2,.9,2.4],.35);
    // 万雷压顶时，云里自己也在闪。
    if(this.gloom>.5 && w.frameNo%67===0) this.light(120+w.rng.next()*660,60,.35);
  }

  /** 锤的命中圆跟着柄走。只有卡在云里时打得着。 */
  private forge() {
    const {w,giant:g}=this;
    for(const a of g.arms) {
      const m=a.hammer, p=m.part, h=m.head, stuck=m.mode==='stuck';
      m.trail.push({x:h.x,y:h.y,z:h.z,t:w.t});
      while(m.trail.length && w.t-m.trail[0].t>.24) m.trail.shift();
      if(a.hammer.mode==='held') m.heat*=Math.exp(-w.dt*5);
      p.data.decorative=!stuck || !this.ready;
      p.offX=(stuck ? mix(m.grip.x,h.x,.45) : h.x)-g.x; p.offY=(stuck ? mix(m.grip.y,h.y,.45) : h.y)-g.y;
      const co=Math.cos(g.lean), si=Math.sin(g.lean), x=p.offX, y=p.offY;
      p.offX=x*co+y*si; p.offY=-x*si+y*co;
      p.syncToParent();
      const hits=p.def.hits!, dx=m.axis.x*HAFT, dy=m.axis.y*HAFT;
      hits[1][0]=dx*.5; hits[1][1]=dy*.5; hits[2][0]=-dx*.25; hits[2][1]=-dy*.25; hits[3][0]=-dx*.5; hits[3][1]=-dy*.5;
    }
  }

  /** 鼓撞在他身上弹开。玩家推过来的，撞得他一闷。 */
  private bump() {
    const {w,giant:g,drums}=this;
    if(g.depth>.4) return;
    const p=w.player;
    for(const d of drums.list) {
      // 打过来的鼓撞得死人。
      if(d.foe && p.alive && Math.hypot(p.x-d.x,p.y-d.y)<66) { p.onFatalHit(); d.foe=false; }
      if(d.held || w.t<d.freeUntil) continue;
      const dx=d.x-g.x, dy=(d.y-g.y+30)*1.05, l=Math.hypot(dx,dy)||1, gap=158-l;
      if(gap>0) {
        const nx=dx/l, ny=dy/l, v=d.vx*nx+d.vy*ny;
        d.x+=nx*gap; d.y+=ny*gap;
        if(v<0) {
          if(w.t<d.returnUntil && this.ready) {
            // 他自己打过来的鼓，原样还给他。
            d.returnUntil=-9;
            this.counter(.09,'拨回飞鼓砸中雷公');
            g.heat=1.4; g.jolt=.35;
            this.stagger(1.1);
            slam(w,d.x,d.y,.8,{dirX:-nx,dirY:-ny,color:[2,1.3,.5],sound:'boss:bronze'});
            w.sfx('counter_success'); w.sfx('boss:cry_leigong',{vol:.6,pan:this.pan(g.x)});
          } else if(v<-330 && w.t-d.pushedAt<1.2 && this.ready) {
            this.counter(.035,'推鼓撞身');
            g.want.pitch=-.3; g.heat=Math.max(g.heat,.8);
            slam(w,d.x,d.y,.4,{dirX:-nx,dirY:-ny,sound:'boss:bronze'});
          } else if(v<-150) drums.clang(d,.6);
          d.vx-=1.5*v*nx; d.vy-=1.5*v*ny; d.movedAt=w.t;
        }
      }
    }
  }

  private stroke(pts:readonly number[]) {
    const {w}=this;
    if(!this.ready && this.opened) return;
    for(const {hammer:m} of this.giant.arms) if(m.mode==='fly' && [m.head,...m.trail].some(h=>touchStroke(pts,h.x,h.y,92))) this.parry(m,pts);
    for(const {drum,returned} of this.drums.stroke(pts)) {
      w.brush.landed();
      // 连鼓时拨回去的那面就哑了，雷网少一头。
      if(returned && this.ult && this.phase===3) { drum.mute=true; drum.heat=0; }
      if(returned) { w.journal.event('拨回飞鼓'); w.fx.shockwave(drum.x,drum.y,200,8,.4); }
      else w.journal.event('推鼓');
    }
  }

  /** 空中的锤被一笔拨歪，栽进云里。 */
  private parry(m:Hammer,pts:readonly number[]) {
    const {w}=this, n=pts.length, h=m.head;
    w.brush.landed();
    let dx=pts[n-2]-pts[0], dy=pts[n-1]-pts[1]; const l=Math.hypot(dx,dy)||1; dx/=l; dy/=l;
    w.journal.event('拨落飞锤');
    w.sfx('counter_success'); w.sfx('boss:bronze',{pan:this.pan(h.x)});
    w.fx.shockwave(h.x,h.y,220,9,.4);
    w.fx.burst(h.x,h.y,30,380,[2,1.4,.5],.5);
    w.moves.hitstop(.05);
    const x=clamp(h.x+dx*150,130,770), y=clamp(h.y+dy*150,470,900);
    m.axis={x:dx*.3,y:Math.max(.55,dy),z:-.25};
    const a=Math.hypot(m.axis.x,m.axis.y,m.axis.z); m.axis.x/=a; m.axis.y/=a; m.axis.z/=a;
    m.grip.x=x-m.axis.x*HAFT; m.grip.y=y-m.axis.y*HAFT; m.grip.z=130;
    this.bury(m,3.5);
  }

  bury(m:Hammer,_sec:number) {
    const {w}=this, h=m.head;
    m.mode='stuck'; m.roll=.55; m.heat=.3;
    m.full=m.pool=this.e.maxHp*.05;
    slam(w,h.x,h.y,.7,{sound:'boss:metal_slam'});
    w.sfx('boss:gale',{vol:.8,pan:this.pan(h.x)});
    this.wave(h.x,h.y,1.2);
    w.r.fluid.splat({x:h.x,y:h.y,r:60,radial:true,vx:700,ink:[.03,.03,.05,.6]});
  }

  /** 打断一柄。锤头沉进云里，柄飞出去，这只手以后只剩拳头。 */
  snap(a:Arm) {
    const {w,giant:g}=this, m=a.hammer;
    m.mode='broken'; m.brokenAt=w.t;
    (w.chapterPath as Memory).leigongHammers=g.arms.map(k=>k.hammer.mode==='broken');
    for(let i=0;i<3;i++) this.scraps.push({x:mix(m.grip.x,m.head.x,i*.35),y:mix(m.grip.y,m.head.y,i*.35),
      vx:a.side*(120+90*i)+(w.rng.next()-.5)*160,vy:-330-70*i,angle:Math.atan2(m.axis.y,m.axis.x),spin:(i-1.2)*7,at:w.t,side:i});
    this.counter(.15,'断锤');
    this.stagger(2.3);
    w.clearBullets(true);
    slam(w,m.grip.x,m.grip.y,1,{color:[2,1.3,.5],sound:'explode_l'});
    w.sfx('counter_success'); w.sfx('boss:cry_leigong',{vol:.8});
    const left=g.arms.filter(k=>k.hammer.mode!=='broken').length;
    shout(w,left ? 'lei-my' : 'lei-2');
  }

  // ------------------------------------------------------------ 雷

  /** 试探完了，劈实。 */
  private strike(h:Hunt) {
    const {w,giant:g,storm}=this, last=h.chain[h.chain.length-1];
    storm.strikes.push({nodes:h.chain,from:{x:h.rx,y:h.ry},at:w.t,power:h.power,seed:h.seed,hurts:!this.harmless});
    w.sfx('thunder',{vol:.85,pan:this.pan(last.x)});
    const first=h.chain[0];
    this.light(first.x,first.y,1.15*h.power);
    w.fx.shake(.22*h.power); w.moves.hitstop(.03);
    this.wave(first.x,first.y,.8);
    w.journal.event('出招 · 落雷');
    for(const n of h.chain) {
      w.fx.burst(n.x,n.y,16,330,[1.4,1.15,2.6],.4);
      if(!n.drum) continue;
      const d=n.drum;
      d.heat=1.6; d.struckAt=w.t; d.coolUntil=w.t+1.2; d.vs+=5; d.z=18;
      w.fx.shockwave(d.x,d.y,190,7,.4);
      w.sfx('boss:drum',{vol:.6,pan:this.pan(d.x)});
      if(last.chest || this.harmless) continue;
      // 雷没地方去，就从鼓面震出来。跳得越远越弱。
      const share=n===first ? 1 : .6;
      this.drums.ring(d,[0,16,18,20,22][this.phase]*share,165,.12,0,LIGHT);
      if(this.phase>=2 && n===first && w.bulletCount()<110) this.drums.ring(d,[0,0,14,16,18][this.phase],125,.12+this.beat*.5,.5,GOLD);
    }
    if(last.chest) this.shocked(h.power);
  }

  /** 大招叫来的雷落地。鼓在旁边就劈鼓，鼓又离他够近就再跳进他胸口。 */
  private dropped(d:Drop,chain:Node[]) {
    const {w,storm,drums}=this, first=chain[0], last=chain[chain.length-1], chase=d.kind==='chase', p=w.player;
    storm.strikes.push({nodes:chain,from:chase ? {x:d.x,y:-24} : undefined,at:w.t,power:chase ? .8 : .6,glow:d.first ? 1.6 : undefined,seed:d.seed,hurts:chase || !!last.chest});
    if(p.alive && Math.hypot(p.x-first.x,p.y-first.y)<(first.drum ? 98 : 48)) p.onFatalHit();
    w.fx.burst(first.x,first.y,chase ? 16 : 5,chase ? 320 : 200,[1.4,1.15,2.6],.4);
    if(d.first) {
      // 喊来的第一道，天地一亮，炸雷、冲击波全在这一帧。
      w.sfx('boss:thunder_strike'); this.light(first.x,first.y,1.6); w.fx.flash(.5,[.86,.82,1.3]); w.fx.shake(.55); w.fx.aberration(.5);
      w.fx.shockwave(first.x,first.y,520,16,.6); this.wave(first.x,first.y,1.2); w.fx.burst(first.x,first.y,34,560,[1.6,1.35,3],.55);
    } else if(chase) { w.sfx('thunder',{vol:.62,pan:this.pan(first.x)}); this.light(first.x,first.y,.75); w.fx.shake(.12); this.wave(first.x,first.y,.6); }
    for(const {drum:q} of chain) if(q) {
      const fresh=w.t-q.struckAt>.3;
      q.heat=chase ? 1.6 : Math.max(q.heat,1.1); q.struckAt=w.t; q.vs+=chase ? 4 : 1;
      if(!fresh) continue;
      q.z=14; w.sfx('boss:drum',{vol:.5,pan:this.pan(q.x)}); w.fx.shockwave(q.x,q.y,180,6,.35);
      // 劈在鼓上的雷从鼓面震出一圈，不能贴着鼓不动。
      if(chase && !last.chest) drums.ring(q,10,135,.1,w.rng.next(),LIGHT);
    }
    // 一排雷同时跳过来也只算挨了一下。
    if(last.chest && !(this.ult && w.t-this.ult.flinchAt<.9)) this.shocked(.8);
  }

  /** 连鼓的网。通电的那半拍碰着就死，断电时可以穿过去。 */
  private weave() {
    const {w,web,giant:g,drums}=this;
    if(!web) return;
    web.links.length=0;
    const live=drums.list.filter(d=>!d.held && !d.mute && (!web.only || web.only.has(d))), chest:Node={x:g.x,y:g.y,chest:true};
    for(let i=0;i<live.length;i++) {
      const a:Node={x:live[i].x,y:live[i].y,drum:live[i]};
      for(let j=0;j<i;j++) if(Math.hypot(live[j].x-a.x,live[j].y-a.y)<620) web.links.push([a,{x:live[j].x,y:live[j].y,drum:live[j]}]);
      if(Math.hypot(a.x-g.x,a.y-g.y)<CHEST_LEAP) web.links.push([a,chest]);
    }
    if(w.t>=web.lit) return;
    const p=w.player;
    for(const [a,b] of web.links) if(p.alive && segDist2(p.x,p.y,a.x,a.y,b.x,b.y)<(15+p.hitR)**2) { p.onFatalHit(); break; }
    // 有一面鼓靠到他身边，网就连上了他自己。
    if(!web.shocked && web.links.some(l=>l[1].chest)) { web.shocked=true; this.shocked(.85); }
  }

  // ------------------------------------------------------------ 招式

  private next() {
    const {w,e}=this;
    // 血掉到一半上下（一个大反击能掉两成多，等到正好一半就晚了），或者这一段过了小一半，就轮到大招。
    const due=!this.ultDone && (e.hp<e.maxHp*.58 || w.t-this.phaseAt>TIME[this.phase]*.42);
    if(due) { this.ultDone=true; this.queue=[...AFTER[this.phase],...this.queue]; }
    else if(!this.queue.length) this.queue=[...ROUNDS[this.phase]];
    const {name,side}=due ? act('ult') : this.queue.shift()!;
    this.round++;
    this.e.data.action=name;
    const arm=this.giant.arms[side];
    this.act=this.breathe(name==='ult' ? ultimate(this) : name==='call' ? this.call() : name==='press' ? this.press(arm) : name==='smash' ? this.smash(arm) : name==='chime' ? this.chime()
      : name==='throw' ? arm.hammer.mode==='held' ? this.hurl(arm) : this.lob(arm)
      : name==='sweep' ? this.sweepArm(arm) : name==='roll' ? this.roll() : name==='web' ? this.net() : this.rain());
  }

  /** 每招之间喘一口气，身子回正。 */
  private *breathe(move:Co):Co {
    const g=this.giant;
    yield* move;
    this.handy=undefined;
    g.rage=0;
    yield* this.hold([0,.55,.4,.3,.22][this.phase]/this.w.difficulty.aggression,()=>{
      g.want.lean=g.want.yaw=g.want.pitch=0; g.want.y=BASE; g.want.x=mix(g.want.x,450,.02);
    });
  }

  /** 举锤召雷。云底先垂下一条细电找铜，找准了才劈。 */
  private *call():Co {
    const {w,giant:g,storm}=this, times=[0,1,2,2,3][this.phase];
    w.player.ink=Math.max(w.player.ink,.4);
    for(let n=0;n<times;n++) {
      const side=(this.round+n)%2 ? 1 : -1, rx=450+side*(150+w.rng.next()*170);
      const dur=this.onBeat([0,2.5,1.9,1.65,1.4][this.phase]*this.warn);
      storm.shipCounts=this.phase===4;
      const h=storm.hunt(rx,dur,this.phase===4 && n===times-1 ? 1.3 : 1);
      w.sfx('boss:thunder_charge',{vol:.5,pan:this.pan(g.x),lead:dur});
      const near=g.arms[side>0?1:0], far=g.arms[side>0?0:1];
      let fanned=0;
      yield* this.hold(dur,(k,t)=>{
        g.walk=.75;
        const up=smooth(k*3.2), chop=smooth((t-dur+.16)/.16);
        g.want.x=450-side*70; g.want.y=BASE-8*up+34*chop; g.want.lean=side*(.13*up-.2*chop);
        g.want.pitch=-.45*up+.9*chop; g.want.yaw=side*.35*up; g.rage=up;
        near.goal=g.at(near.side*(262+16*up),34-52*up+190*chop,110+50*up); near.point=v3(near.side*(.45+.2*up),-.85+1.4*chop,.3); near.rate=chop>0?26:7; near.busy=true;
        far.goal=g.at(far.side*250,20,100); far.point=v3(far.side*.5,-.8,.3); far.busy=true;
        near.hammer.heat=Math.max(near.hammer.heat,.6*up);
        this.handy=h.aim ?? this.handy;
        // 等雷的时候嘴不闲着，从第二段起一面面敲背后的小鼓。
        if(this.phase>=2 && t>.35+fanned*this.beat*2 && t<dur-.35) { this.pluck((fanned*2+(side>0?1:3))%5,this.phase>=3?3:2); fanned++; }
      });
      yield* this.hold([0,.7,.35,.3,.24][this.phase]);
    }
    this.openUntil=w.t+1;
    yield* this.hold(.6);
  }

  /** 敲亮一面背鼓，朝玩家吐几颗。 */
  pluck(i:number,n:number) {
    const {w,giant:g}=this, o=g.at(HALO[i][0],HALO[i][1]);
    g.halo[i]=1.6;
    w.sfx('boss:drum',{vol:.34,pan:this.pan(o.x)});
    const a=w.aim(o.x,o.y);
    for(let k=0;k<n;k++) this.drums.shot(o.x,o.y,a+(k-(n-1)/2)*.17,205,LIGHT);
  }

  /** 五面背鼓从一头敲到另一头，再敲回来。 */
  private *chime():Co {
    const {giant:g,beat}=this, first=this.round%2 ? 1 : -1;
    for(let n=0;n<10;n++) {
      const i=n<5 ? n : 9-n, at=first>0 ? i : 4-i;
      this.pluck(at,n%5===4 ? 5 : 3);
      yield* this.hold(beat*.5,()=>{ g.want.lean=(at-2)*.05; g.want.yaw=(at-2)*.16; g.want.x=450+(at-2)*46; g.headYaw=(at-2)*.2; });
    }
    this.openUntil=this.w.t+.9;
    yield* this.hold(.5);
  }

  /** 找一面鼓来砸：优先挡在玩家前面的那面。 */
  private quarry(side:number):Drum|undefined {
    const {w,drums}=this, p=w.player;
    return drums.list.filter(d=>!d.held && !d.foe && d.y<960)
      .sort((a,b)=>Math.hypot(a.x-p.x,a.y-p.y)-side*(a.x-450)*.25-Math.hypot(b.x-p.x,b.y-p.y)+side*(b.x-450)*.25)[0];
  }

  /** 抡锤砸鼓。最后 0.65 秒不再改方向，这时把鼓抽走，锤就砸进云里。 */
  private *smash(arm:Arm,near=false):Co {
    const {w,giant:g}=this, m=arm.hammer, armed=m.mode==='held', d=this.quarry(arm.side), p=w.player;
    const aim={x:d?.x ?? p.x,y:d?.y ?? clamp(p.y,520,900)}, wind=Math.max(1.05,this.onBeat((near ? 1.2 : 1.75)*this.warn*this.pace)), fall=.2, top=near ? 800 : 540;
    w.player.ink=Math.max(w.player.ink,.4);
    w.sfx('boss:hinge',{vol:.6,pan:this.pan(g.x)});
    let locked=false;
    this.handy=d;
    aim.y=Math.max(aim.y,top);
    yield* this.hold(wind,(k,t)=>{
      g.walk=near||locked ? 0 : .35;
      if(near) g.wantPart=1;
      if(t<wind-.65) {
        // 手跟着鼓走，但没有鼓跑得快。
        const to=d && !d.held ? d : p, dx=to.x-aim.x, dy=clamp(to.y,top,near ? 1010 : 930)-aim.y, l=Math.hypot(dx,dy), s=Math.min(l,330*w.dt);
        if(l>1) { aim.x+=dx/l*s; aim.y+=dy/l*s; }
      } else if(!locked) {
        locked=true;
        m.heat=2.4; g.rage=1.6;
        w.sfx('boss:bronze',{vol:.75,pan:this.pan(m.head.x)});
        w.fx.burst(m.head.x,m.head.y,16,220,[2.2,1,.3],.35);
      }
      const lift=smooth(t/.55), k2=clamp01((t-wind+fall)/fall);
      m.heat=Math.max(m.heat,.7*k);
      g.want.x=clamp(aim.x-arm.side*(235-120*k2),325,575); g.want.y=near ? NEAR-14*lift+30*k2 : mix(BASE,clamp(aim.y-385,BASE,530),k2);
      g.want.lean=arm.side*(.2*lift*(1-k2))-arm.side*.16*k2; g.want.yaw=arm.side*(.55*lift*(1-k2)-.6*k2); g.want.pitch=-.35*lift*(1-k2)+1.1*k2;
      g.swing(arm,k2,aim.x,aim.y); arm.rate=k2>0 ? 60 : 8;
      // 越举越高，锁定以后攥得手都在抖。
      if(!k2) { arm.goal.y-=16*smooth(k)+(locked ? 5*Math.sin(t*46) : 0); }
      // 举着的锤在云上投下影子，越落越实。
      this.shade={x:aim.x,y:aim.y,k:lift*(.45+.55*k2)};
    });
    this.shade=undefined;
    const hit=!!d && Math.hypot(d.x-aim.x,d.y-aim.y)<92;
    w.journal.event(armed ? '出招 · 雷锤' : '出招 · 砸拳');
    if(hit) {
      const dx=p.x-d.x, dy=p.y-d.y, a=clamp(Math.atan2(dy,dx),PI*.16,PI*.84), n=[0,18,20,22,24][this.phase];
      slam(w,d.x,d.y,armed?.9:.6,{sound:'boss:drum'});
      // 背鼓的零星敲击会占住鼓声的间隔，砸中这一下另垫一声重击，不会哑掉。
      w.sfx('boss:metal_slam',{vol:.6,pan:this.pan(d.x)});
      this.wave(d.x,d.y,1.3);
      d.heat=1; d.z=-24; d.foe=true; d.kick(Math.cos(a)*(armed?760:560),Math.sin(a)*(armed?760:560),w.t);
      this.drums.ring(d,n,185,0,0,LIGHT);
      this.drums.ring(d,n,150,this.beat*.5,.5,LIGHT);
      if(this.phase>=2) this.drums.ring(d,n-4,120,this.beat,0,GOLD);
      this.crush(aim.x,aim.y,78);
      // 锤头弹起来，胸口空着。
      this.openUntil=w.t+1.1;
      yield* this.hold(.75,k=>{
        const r=smooth(k*1.6);
        arm.goal={x:aim.x-(aim.x-arm.shoulder.x)*.5,y:aim.y-HAFT-60*r,z:150+60*r}; arm.point=v3(arm.side*.3,.9-1.5*r,.4+.3*r); arm.rate=9; arm.busy=true;
        g.want.pitch=.5*(1-r); g.want.lean*=.95;
      });
      return;
    }
    this.crush(aim.x,aim.y,armed?84:64);
    if(!armed) {
      slam(w,aim.x,aim.y,.55,{sound:'boss:metal_slam'});
      this.wave(aim.x,aim.y,.9);
      this.openUntil=w.t+1.4;
      yield* this.hold(1.1,()=>{ arm.goal={x:aim.x,y:aim.y-20,z:70}; arm.point=v3(0,1,0); arm.busy=true; });
      return;
    }
    // 砸空了：锤头埋进云里，他拽着柄往外拔。
    w.journal.event('锤卡云中');
    m.grip.z=104; m.grip.x=aim.x-m.axis.x*HAFT; m.grip.y=aim.y-m.axis.y*HAFT;
    this.bury(m,3);
    this.openUntil=w.t+3.1;
    yield* this.pull([arm],3.1);
    if(m.mode!=='stuck') return;
    this.free(m);
    yield* this.hold(.5,()=>{ g.want.pitch=-.4; });
  }

  /** 锤砸下来的地方，机体在里面就没了。 */
  crush(x:number,y:number,r:number) {
    const p=this.w.player;
    if(p.alive && Math.hypot(p.x-x,p.y-y)<r) p.onFatalHit();
  }
  /** 举锤时落在云上的影子。 */
  shade?:{x:number;y:number;k:number};

  /** 一下一下往外拽。拽得动的时候柄会跟着翘。 */
  *pull(arms:readonly Arm[],sec:number):Co {
    const {w,giant:g}=this, set=arms.map(arm=>({arm,m:arm.hammer,base:{...arm.hammer.axis},x:arm.hammer.grip.x,y:arm.hammer.grip.y}));
    let tug=-1;
    yield* this.hold(sec,(_k,t)=>{
      for(const {arm,m} of set) if(m.mode==='stuck' && m.pool<=0) this.snap(arm);
      const left=set.filter(q=>q.m.mode==='stuck');
      if(!left.length) return true;
      g.walk=0;
      const n=Math.floor(t/.72), u=t/.72-n, heave=smooth(u*4)*(1-smooth((u-.3)*2.2)), beat=n!==tug && u>.12;
      if(beat) tug=n;
      let wx=0, wy=0, side=0;
      for(const {arm,m,base,x,y} of left) {
        if(beat) { w.sfx('boss:hinge',{vol:.5,pan:this.pan(x)}); w.fx.burst(m.head.x,m.head.y,8,150,[.7,.7,.9],.5); w.fx.shake(.07); }
        m.axis={x:base.x+arm.side*.05*heave,y:base.y,z:base.z+.12*heave};
        m.grip.x=x-base.x*10*heave; m.grip.y=y-base.y*14*heave;
        arm.goal={...m.grip}; arm.rate=t<.5 ? 9 : 30; arm.busy=true;
        wx+=(x-arm.side*120)/left.length; wy+=y/left.length; side+=arm.side/left.length;
      }
      g.want.y=clamp(wy-120,BASE,NEAR)-34*heave; g.want.x=clamp(wx,200,700); g.want.lean=-side*(.05+.12*heave); g.want.pitch=.5-.8*heave; g.want.yaw=-side*.4;
    });
  }

  free(m:Hammer) {
    const {w}=this, h=m.head;
    m.mode='held';
    w.sfx('boss:gale',{vol:.6,pan:this.pan(h.x)});
    w.fx.burst(h.x,h.y,22,320,[.8,.8,1],.6);
    this.wave(h.x,h.y,.7);
  }

  /** 掷锤。锤绕场一圈飞回手里，路上甩出碎金，撞到鼓就把鼓打响。 */
  private *hurl(arm:Arm):Co {
    const {w,giant:g}=this, m=arm.hammer, s=arm.side, wind=this.onBeat(1.15*this.warn*this.pace);
    w.sfx('boss:heavy_swing',{vol:.6,pan:this.pan(g.x)});
    w.player.ink=Math.max(w.player.ink,.4);
    yield* this.hold(wind,(k,t)=>{
      const back=smooth(k*1.7), out=smooth((t-wind+.18)/.18);
      g.walk=.4;
      g.want.x=450-s*60+s*110*out; g.want.y=BASE+30*out; g.want.lean=s*(.24*back-.42*out); g.want.yaw=s*(.7*back-1.3*out); g.want.pitch=.6*out-.2*back;
      arm.goal=g.at(s*(300-80*out),-40*back+150*out,120+80*back); arm.point=v3(s*(.95-.6*out),-.35+1.1*out,.3); arm.rate=out>0?30:8; arm.busy=true;
      m.heat=Math.max(m.heat,k);
    });
    const p=w.player, from={x:m.grip.x,y:m.grip.y}, a={x:p.x+s*170,y:clamp(p.y*1.22+60,900,1220)}, b={x:clamp(p.x-s*330,60,840),y:clamp(p.y*1.05,620,1020)};
    const time=[0,2.5,2.4,2.2,2][this.phase], spin=s*(this.phase>=3?13:11);
    let angle=Math.atan2(m.axis.y,m.axis.x), shed=0, whirl=0, was=[{x:m.grip.x,y:m.grip.y},{...m.head}];
    m.mode='fly'; m.roll=0;
    w.journal.event('出招 · 掷锤');
    w.sfx('rush',{vol:.9,pan:this.pan(g.x)});
    const beaten=new Set<Drum>();
    yield* this.hold(time,(k,t)=>{
      if(m.mode==='fly') {
        const u=k, v=1-u, end=g.at(s*262,34);
        const cx=v*v*v*from.x+3*v*v*u*a.x+3*v*u*u*b.x+u*u*u*end.x, cy=v*v*v*from.y+3*v*v*u*a.y+3*v*u*u*b.y+u*u*u*end.y;
        angle+=spin*w.dt;
        m.axis={x:Math.cos(angle),y:Math.sin(angle),z:.05};
        // 绕着靠近锤头的重心转，像真扔出去的东西。
        m.grip.x=cx-m.axis.x*HAFT*.68; m.grip.y=cy-m.axis.y*HAFT*.68; m.grip.z=170; m.heat=1;
        const now=[{x:m.grip.x,y:m.grip.y},{x:m.head.x,y:m.head.y}];
        sweep(w,m.part,was,now,30);
        was=now;
        whirl-=w.dt;
        if(whirl<=0) { whirl=.27; w.sfx('boss:heavy_swing',{vol:.42,pan:this.pan(cx)}); }
        shed-=w.dt*w.difficulty.count;
        if(shed<=0 && k>.06 && k<.9) {
          shed=[0,.12,.1,.085,.07][this.phase];
          const h=m.head;
          if(Math.hypot(p.x-h.x,p.y-h.y)>130) this.drums.shot(h.x,h.y,angle+s*PI*.5,120,GOLD);
        }
        for(const d of this.drums.list) if(!beaten.has(d) && !d.held && Math.hypot(d.x-m.head.x,d.y-m.head.y)<118) {
          beaten.add(d);
          const l=Math.hypot(d.x-cx,d.y-cy)||1;
          d.kick((d.x-cx)/l*330,(d.y-cy)/l*330,w.t);
          this.drums.ring(d,14,150,0,0,LIGHT);
          slam(w,d.x,d.y,.35,{sound:'boss:bronze'});
        }
      }
      const h=m.head;
      g.want.x=450; g.want.lean=clamp((h.x-450)*.00035,-.15,.15); g.want.yaw=clamp((h.x-450)*.0012,-.5,.5); g.want.pitch=.1;
      // 空着的手跟着锤的方向张开，等它回来。
      arm.goal=g.at(s*(240+30*Math.sin(t*4)),60,110); arm.rate=6; arm.busy=true;
      return m.mode==='stuck';
    });
    const {mode}=m as Hammer;
    if(mode==='stuck') {
      // 他赶过来抓住柄往外拔，和砸空卡住时一样。
      this.openUntil=w.t+3.2;
      yield* this.pull([arm],3.2);
      if((m as Hammer).mode!=='stuck') return;
      this.free(m);
    }
    m.mode='held';
    Object.assign(arm.hand,m.grip);
    w.sfx('boss:bronze',{vol:.8,pan:this.pan(arm.hand.x)});
    w.fx.burst(arm.hand.x,arm.hand.y,14,220,[2,1.3,.5],.4);
    g.want.lean=s*.12;
    this.openUntil=w.t+.8;
    yield* this.hold(.45);
  }

  /** 没锤的手就抓鼓来扔。飞过来的鼓可以一笔拨回他胸口。 */
  *lob(arm:Arm):Co {
    const {w,giant:g}=this, s=arm.side;
    const d=this.drums.list.filter(q=>!q.held && q.y<900).sort((a,b)=>Math.hypot(a.x-arm.shoulder.x,a.y-arm.shoulder.y)-Math.hypot(b.x-arm.shoulder.x,b.y-arm.shoulder.y))[0];
    if(!d) return;
    w.player.ink=Math.max(w.player.ink,.4);
    yield* this.hold(.5,()=>{ arm.goal={x:d.x,y:d.y-30,z:150}; arm.rate=9; arm.busy=true; g.want.x=clamp(d.x-s*160,200,700); g.want.y=clamp(d.y-300,BASE,530); g.want.pitch=.7; g.want.lean=-s*.1; });
    d.held=true;
    w.sfx('boss:bronze',{vol:.6,pan:this.pan(d.x)});
    const wind=this.onBeat(1.05*this.warn*this.pace);
    yield* this.hold(wind,(k,t)=>{
      const back=smooth(k*1.6), out=smooth((t-wind+.14)/.14);
      g.walk=0;
      g.want.x=450-s*50+s*90*out; g.want.y=BASE+40*out; g.want.pitch=-.4*back+1.2*out; g.want.lean=s*(.2*back-.34*out); g.want.yaw=s*(.6*back-1*out);
      arm.goal=g.at(s*(262-90*out),-60*back+240*out,220); arm.rate=out>0?32:8; arm.busy=true;
      d.x=mix(d.x,arm.hand.x,1-Math.exp(-w.dt*14)); d.y=mix(d.y,arm.hand.y+24,1-Math.exp(-w.dt*14)); d.z=mix(d.z,110,.1); d.ty=.5; d.heat=Math.max(d.heat,.5*k);
    });
    d.held=false; d.foe=true;
    const p=w.player, a=Math.atan2(p.y-d.y,p.x-d.x), v=[0,900,1000,1120,1220][this.phase]*(.7+.3*w.difficulty.speed);
    d.kick(Math.cos(a)*v,Math.sin(a)*v,w.t); d.freeUntil=w.t+.4; this.handy=d;
    w.sfx('rush',{vol:.9,pan:this.pan(d.x)}); w.journal.event('出招 · 掷鼓');
    this.drums.ring(d,14,140,.45,0,LIGHT);
    if(this.phase>=3) this.drums.ring(d,14,120,.45+this.beat*.5,.5,GOLD);
    this.openUntil=w.t+1.2;
    yield* this.hold(1,k=>{ g.want.pitch=.9*(1-k); arm.goal=g.at(s*150,190,120); arm.busy=true; });
  }

  /** 贴着云面横扫。抢进他胸口底下，或者退到最底下，都扫不到。 */
  private *sweepArm(arm:Arm,near=false):Co {
    const {w,giant:g}=this, s=arm.side, m=arm.hammer, armed=m.mode==='held', reach=(armed ? 318 : 400)-(near ? 72 : 0), stand=near ? NEAR : BASE+30;
    const passes=this.phase>=3 && !near ? 2 : 1;
    w.sfx('boss:gale',{vol:.7,pan:s*.5});
    let from=1.18*s;
    for(let n=0;n<passes;n++) {
      const wind=this.onBeat((n ? .62 : 1.25)*this.warn*this.pace), to=-from*.9, struck=new Set<Drum>();
      const pose=(a:number)=>{
        const ux=Math.sin(a), uy=Math.cos(a);
        arm.goal={x:g.x+ux*reach,y:g.y+uy*reach*1.02+18,z:96}; arm.point=v3(ux,uy,0); arm.roll=.3; arm.busy=true;
      };
      yield* this.hold(wind,k=>{
        const b=smooth(k*1.5);
        g.want.x=450-Math.sign(from)*80*b; g.walk=0; if(near) g.wantPart=1; g.want.y=stand; g.want.lean=Math.sign(from)*.2*b; g.want.yaw=Math.sign(from)*.8*b; g.want.pitch=.3*b;
        pose(from*(1+.06*Math.sin(k*20)*k)); arm.rate=9; m.heat=Math.max(m.heat,k*1.3);
        const h=armed ? m.head : arm.hand;
        if(w.frameNo%4===0 && k>.4) w.fx.burst(clamp(h.x,20,880),h.y+30,3,130,[.8,.8,1.1],.5);
      });
      const time=.62*mix(1,this.pace,.6);
      let was:{x:number;y:number}[]|undefined;
      w.sfx('rush',{vol:1,pan:s*.4}); w.sfx('boss:heavy_swing',{vol:.8}); w.journal.event('出招 · 横扫');
      yield* this.hold(time,k=>{
        const u=k*k*(2.4-1.4*k), a=mix(from,to,u);
        pose(a); arm.rate=70; g.walk=0; if(near) g.wantPart=1;
        g.want.x=450-Math.sign(from)*80*(1-2*u); g.want.lean=mix(Math.sign(from)*.2,-Math.sign(from)*.24,u); g.want.yaw=mix(.8,-.9,u)*Math.sign(from);
        const h=armed ? m.head : {x:arm.hand.x,y:arm.hand.y,z:0}, now=[{x:arm.hand.x,y:arm.hand.y},{x:h.x,y:h.y}];
        if(was) sweep(w,m.part,was,now,armed?40:46);
        was=now;
        if(w.frameNo%2===0) this.wave(h.x,h.y+20,.35);
        for(const d of this.drums.list) if(!struck.has(d) && !d.held && segDist2(d.x,d.y,now[0].x,now[0].y,now[1].x,now[1].y)<115**2) {
          struck.add(d);
          const dir=-Math.sign(from);
          d.foe=true; d.kick(dir*620*Math.cos(a)+Math.sin(a)*200,240,w.t);
          this.drums.ring(d,16,160,0,0,LIGHT);
          slam(w,d.x,d.y,.55,{dirX:dir,dirY:.3,sound:'boss:drum'});
        }
        // 扫过的云面掀起一排碎金，追着锤走。
        if(k>.1 && k<.95 && w.frameNo%(this.phase>=3?3:4)===0) {
          const p=w.player; if(Math.hypot(p.x-h.x,p.y-h.y)>120) this.drums.shot(h.x,h.y,Math.atan2(h.y-g.y,h.x-g.x)+PI*(n%2?.9:1.1),95,GOLD);
        }
      });
      from=to/.9;
    }
    // 收不住势，身子拧过去，胸口全露出来。
    this.openUntil=w.t+1.5;
    yield* this.hold(1,k=>{ g.want.lean*=.985; g.want.yaw*=.98; arm.goal=g.at(-s*120*(1-k)+s*200*k,180*(1-k)+60*k,130); arm.point=v3(-s*(1-k)+s*.4*k,.4-1.2*k,.3); arm.rate=8; arm.busy=true; });
  }

  /** 大步压上来：先仰身吸一口气，两步蹚到场子中间，俯身砸或扫，再喘着退回去。退的时候胸口全敞着。 */
  private *press(arm:Arm):Co {
    const {w,giant:g}=this, p=w.player, sweepIt=this.phase===2;
    const draw=this.onBeat(1.1*this.warn);
    w.sfx('boss:inhale',{vol:1,pan:this.pan(g.x),lead:draw});
    const spread=(k:number,y:number)=>{ for(const a of g.arms) { a.goal=g.at(a.side*(262+30*k),34+y*k,120); a.point=v3(a.side*(.42+.4*k),-.75+.3*k,.3); a.rate=6; a.busy=true; } };
    yield* this.hold(draw,(k,t)=>{
      const in_=smooth(k*1.4);
      g.walk=0; g.wantPart=-.6*in_; g.want.x=mix(g.want.x,450,.06); g.want.y=BASE-10*in_; g.want.pitch=-.85*in_; g.want.lean=.02*Math.sin(t*30)*k; g.want.yaw=0;
      g.rage=in_; g.heat=Math.max(g.heat,.5*in_);
      spread(in_,-34);
    });
    w.journal.event('出招 · 压上来');
    w.sfx('boss:cry_leigong',{vol:.85,pan:this.pan(g.x)});
    const x0=g.want.x, x1=clamp(p.x,350,550);
    for(let n=0;n<2;n++) {
      const dir=n ? -arm.side : arm.side;
      yield* this.hold(.44,k=>{
        const u=(n+smooth(k))/2, up=Math.sin(PI*k);
        g.walk=0; g.wantPart=1; g.want.x=mix(x0,x1,u); g.want.y=mix(BASE,NEAR,u)-20*up; g.want.lean=dir*.16*up; g.want.pitch=.25+.4*up; g.want.yaw=dir*.35*up;
        spread(1,-10);
      });
      this.tread(g.x+dir*110,g.y+150,dir,1); this.tread(g.x-dir*110,g.y+150,-dir,.7);
      // 挡在前面的鼓被云浪推到一边。
      for(const d of this.drums.list) if(!d.held && Math.hypot(d.x-g.x,d.y-g.y)<330) { const l=Math.hypot(d.x-g.x,d.y-g.y)||1; d.kick((d.x-g.x)/l*300+Math.sign(d.x-g.x)*90,Math.abs(d.y-g.y)/l*200+60,w.t); }
    }
    if(sweepIt) yield* this.sweepArm(arm,true); else yield* this.smash(arm,true);
    if(this.phase===4 && w.t>this.stunUntil) yield* this.sweepArm(g.arms[arm.side>0 ? 0 : 1],true);
    this.openUntil=w.t+2;
    w.sfx('boss:inhale',{vol:.45,pan:this.pan(g.x),lead:1.1});
    const y0=g.want.y, xa=g.want.x; let trod=0;
    yield* this.hold(1.7,(k,t)=>{
      const u=smooth(k), puff=Math.sin(t*7.5);
      g.walk=0; g.wantPart=.5*(1-u); g.rage=0;
      g.want.x=mix(xa,450,u); g.want.y=mix(y0,BASE,u)+5*puff; g.want.pitch=mix(.45,.1,u)+.1*puff; g.want.lean=.09*Math.sin(t*3.7)*(1-k); g.want.yaw=0;
      for(const a of g.arms) { a.goal=g.at(a.side*(250-20*(1-u)),mix(150,40,u),80); a.point=v3(a.side*.75,mix(.55,-.7,u),.1); a.rate=5; a.busy=true; }
      if(t>trod*.75+.3) { trod++; const dir=trod%2 ? 1 : -1; this.tread(g.x+dir*100,g.y+150,dir,.45); }
    });
  }

  /** 捶胸。一拍一圈，缺口跟着拍子转。 */
  private *roll():Co {
    const {w,giant:g,beat}=this, beats=[0,4,6,7,8][this.phase];
    this.openUntil=w.t+beats*beat+.6;
    let gap=PI/2+(w.rng.next()-.5);
    yield* this.hold(this.onBeat(.7),k=>{ for(const a of g.arms) { a.goal=g.at(a.side*(190+60*k),-20,190); a.point=v3(a.side*.7,-.7,.3); a.busy=true; } g.want.pitch=-.5*k; g.want.x=450; });
    for(let n=0;n<beats;n++) {
      const a=g.arms[n%2], o=g.arms[1-n%2], count=Math.round([0,20,24,26,30][this.phase]*w.difficulty.count);
      g.heat=1.1; w.sfx('boss:drum',{vol:.75,pan:this.pan(g.x)});
      w.fx.impulse(0,5); w.fx.shockwave(g.x,g.y,190,6,.35);
      for(let i=0;i<count;i++) {
        const q=(i+.5*(n%2))/count*TAU, off=Math.abs(Math.atan2(Math.sin(q-gap),Math.cos(q-gap)));
        if(off<.34) continue;
        this.drums.shot(g.x+Math.cos(q)*64,g.y+Math.sin(q)*64,q,150+this.phase*8,n%2?LIGHT:GOLD);
      }
      gap+=.42*(this.round%2?1:-1);
      if(gap<PI*.2||gap>PI*.8) gap=PI-gap;
      yield* this.hold(beat,k=>{
        const hit=1-smooth(k*2.2);
        a.goal=g.at(a.side*mix(215,92,hit),mix(-10,20,hit),190); a.point=v3(a.side*.75,-.65,.3); a.rate=18; a.busy=true;
        o.goal=g.at(o.side*(215+20*k),-20-20*k,190); o.point=v3(o.side*.75,-.65,.3); o.rate=10; o.busy=true;
        g.want.pitch=.35*hit; g.want.lean=a.side*.05*hit;
      });
    }
  }

  /** 连鼓。鼓之间拉起雷网，一拍通电一拍歇。鼓被他往玩家这边拢。 */
  private *net():Co {
    const {w,giant:g,beat}=this, beats=this.phase===4 ? 8 : 6;
    w.player.ink=Math.max(w.player.ink,.5);
    const web=this.web={links:[],at:w.t,beats,lit:-1,count:0,shocked:false} as Web;
    w.sfx('boss:pearl',{vol:.6}); w.journal.event('出招 · 连鼓');
    const lift=(k:number)=>{
      for(const a of g.arms) { a.goal=g.at(a.side*(262+6*k),34-46*k,150); a.point=v3(a.side*(.42+.22*k),-.72,.35); a.busy=true; a.hammer.heat=Math.max(a.hammer.heat,.7*k); }
      g.want.x=450; g.want.y=BASE; g.want.pitch=-.3*k; g.rage=k;
      this.gather(web);
    };
    yield* this.hold(this.onBeat(1.35*this.warn),k=>lift(smooth(k*2)));
    for(let n=0;n<beats;n++) {
      if(this.web!==web) return;
      web.lit=w.t+beat*.8; web.count=n+1;
      w.sfx('thunder',{vol:.4}); w.sfx('boss:drum',{vol:.7});
      this.light(450,640,.55);
      for(const d of this.drums.list) { d.heat=1; if(n%2===this.round%2) this.drums.ring(d,this.phase===4?10:8,130,beat,n*.3,GOLD); }
      yield* this.hold(beat*.8,k=>{ lift(1); g.want.pitch=.5*(1-k); });
      yield* this.hold(beat*1.2,k=>{ lift(1); g.want.pitch=-.3*k; });
    }
    this.web=undefined;
    this.openUntil=w.t+1.2;
    yield* this.hold(.8);
  }

  /** 网慢慢收拢，三面鼓绕着玩家转。刚被推开的鼓不听使唤。 */
  gather(web:Web) {
    const {w,drums,giant:g}=this, p=w.player, n=drums.list.length, base=(w.t-web.at)*.22;
    this.handy=drums.list.slice().sort((a,b)=>a.y-b.y)[0];
    drums.list.forEach((d,i)=>{
      if(w.t-d.pushedAt<2.6 || d.held) return;
      const a=base+i/n*TAU-PI/2, r=mix(330,215,clamp01((w.t-web.at)/6));
      const x=clamp(p.x+Math.cos(a)*r,100,800), y=clamp(p.y+Math.sin(a)*r,g.y+320,1030), dx=x-d.x, dy=y-d.y, l=Math.hypot(dx,dy)||1;
      const v=Math.min(l*1.4,[0,60,60,72,86][this.phase]);
      d.x+=dx/l*v*w.dt; d.y+=dy/l*v*w.dt; d.movedAt=w.t;
    });
  }

  /** 万雷。满天落雷，铜鼓四周的都被鼓引走，鼓边那一圈反而安全，贴得太近又会挨电。 */
  private *rain():Co {
    const {w,giant:g,storm}=this, waves=5;
    this.wantGloom=1;
    w.sfx('boss:cry_leigong',{vol:.9});
    w.player.ink=Math.max(w.player.ink,.5);
    const roar=(k:number)=>{
      for(const a of g.arms) { a.goal=g.at(a.side*(265+10*k),34-66*k,160); a.point=v3(a.side*(.42+.26*k),-.68,.45); a.busy=true; a.hammer.heat=Math.max(a.hammer.heat,k*1.2); }
      g.want.x=450; g.want.y=BASE; g.want.pitch=-.42*k; g.rage=1.4*k; g.heat=Math.max(g.heat,.4*k);
    };
    const wind=this.onBeat(1.3*this.warn);
    w.sfx('boss:thunder_charge',{vol:.8,lead:wind+.85*this.warn});
    yield* this.hold(wind,k=>roar(smooth(k*2)));
    w.journal.event('出招 · 万雷');
    for(let n=0;n<waves;n++) {
      const warn=.85*this.warn, p=w.player;
      // 五列错开的雷，一列总落在玩家头上。
      const cols=6, off=n%2*.5;
      for(let i=0;i<cols;i++) for(const row of n%2 ? [640,880,1090] : [540,760,985]) {
        const x=(i+.25+off)*150+(w.rng.next()-.5)*50, y=row+(w.rng.next()-.5)*60;
        if(x>880) continue;
        storm.drops.push({x,y,at:w.t+w.rng.next()*.16,warn,node:{x,y},done:false,seed:w.rng.next()*99});
      }
      storm.drops.push({x:p.x,y:p.y,at:w.t+.08,warn,node:{x:p.x,y:p.y},done:false,seed:w.rng.next()*99});
      this.handy=this.drums.list.slice().sort((a,b)=>Math.hypot(a.x-p.x,a.y-p.y)-Math.hypot(b.x-p.x,b.y-p.y))[0];
      yield* this.hold(warn+.1,()=>roar(1));
      this.light(200+w.rng.next()*500,500,.7); w.fx.shake(.12);
      this.pluck(n%5,3);
      // 挨了雷的鼓把余劲震出来，鼓边也不能一直赖着。
      if(n%2) for(const d of this.drums.list) this.drums.ring(d,12,120,.05,n*.25,LIGHT);
      yield* this.hold(this.beat*.5,()=>roar(.8));
    }
    this.wantGloom=.45;
    this.openUntil=w.t+2;
    yield* this.hold(1.3,k=>{ g.want.pitch=.5*k; g.rage=0; });
  }

  /** 空档里零星的几颗，免得站着不动。越往后越勤。 */
  nextShot=0;
  private pressure() {
    const {w,phase,giant:g}=this;
    if(this.ult || w.t<this.nextShot || w.t<this.stunUntil || this.storm.drops.length) return;
    this.nextShot=w.t+[0,2.6,2,1.55,1.2][phase]/w.difficulty.aggression;
    if(w.bulletCount()>[0,40,52,64,78][phase]) return;
    this.pluck((this.round*2+Math.floor(w.t))%5,[0,2,2,3,5][phase]);
  }

  // ------------------------------------------------------------ 开场、换段、收场

  private *rise(sec:number,from=1):Co {
    const {w,giant:g}=this;
    w.sfx('boss:gale',{vol:.9}); w.sfx('boss:cry_leigong',{vol:.9});
    this.wave(g.x,g.y+120,1.6);
    yield* this.hold(sec,(k,t)=>{
      g.depth=from*(1-smooth(k));
      g.want.pitch=-.5*Math.sin(k*PI); g.want.y=mix(500,BASE,smooth(k)); g.rage=smooth(k*2);
      for(const a of g.arms) { a.goal=g.at(a.side*(200+80*smooth(k)),80-150*Math.sin(k*PI),130); a.point=v3(a.side*.5,-.9,.3); a.busy=true; }
      if(w.frameNo%5===0) { w.fx.burst(g.x+(w.rng.next()-.5)*460,g.y+130,5,230,[.75,.75,1],.7); if(t<sec*.7) w.fx.shake(.06); }
      if(w.frameNo%16===0) this.wave(g.x+(w.rng.next()-.5)*260,g.y+140,.8);
    });
    g.depth=0; g.rage=0; g.want.pitch=0;
    w.fx.shake(.3);
  }

  private stage(n:number) {
    const form=FORM[n], {drums,w}=this;
    form.forEach(([x,y],i)=>{
      const d=drums.list[i];
      if(d) { d.hx=x; d.hy=y; d.movedAt=w.t-4; } else drums.add(x,y,w.t+i*.16);
    });
  }

  /** 云上漂着一面鼓。玩家推它一下，雷来找鼓，雷光照出云底下的人。 */
  private *prologue():Co {
    const {w,giant:g,drums,storm}=this;
    this.harmless=true;
    g.place(450,500); g.want.y=500;
    const d=drums.add(450,730,w.t-1);
    w.music(null,1.2);
    this.score.prepare(1);
    this.handy=d;
    yield* this.hold(.7,k=>{ this.opacity=k; });
    this.opacity=1;
    w.caption('小满','下城停电之前，响的就是这种鼓声。',2.8);
    let t=0, muttered=0;
    while(d.pushedAt<0 && t<6) {
      yield; t+=w.dt;
      w.player.ink=Math.max(w.player.ink,.5);
      // 云底闷着雷，隔一会儿亮一下，隐约有个人影。
      if(t>muttered*1.7+.8) { muttered++; this.light(300+muttered*120%400,330,.5); w.sfx('thunder',{vol:.16,pan:-.3+muttered*.2}); d.heat=.4; }
    }
    if(d.pushedAt<0) { d.kick(0,-260,w.t); w.sfx('boss:bronze',{vol:.5}); }
    this.opened=true;
    w.sfx('boss:drum'); this.wave(d.x,d.y,1.4); w.fx.shake(.2);
    storm.hunt(d.x<450?620:280,1.25);
    yield* this.hold(1.3);
    // 雷劈在鼓上，把云底下的巨人照了出来。
    for(const [k,rest] of [[1.3,.2],[1,.28],[1.3,.3]] as const) { this.light(450,430,this.calm ? .8 : k); yield* this.hold(rest); }
    this.score.play(1);
    yield* this.rise(1.9);
    slam(w,g.x,g.y+150,.7,{sound:'boss:drum'});
    drums.list[0].hx=FORM[1][0][0]; drums.list[0].hy=FORM[1][0][1]; drums.list[0].movedAt=w.t-9;
    drums.add(FORM[1][1][0],FORM[1][1][1],w.t+.2);
    yield* this.hold(shout(w,'lei-1')+.3,(_k,q)=>{ g.want.pitch=.12*Math.sin(q*5)*Math.exp(-q*.4); g.want.lean=.04*Math.sin(q*2.3); g.headYaw=.12*Math.sin(q*1.9); });
    w.caption('小满','把下城的原签还回来！',2);
    yield* this.hold(2,()=>{ g.want.pitch=g.want.lean=g.headYaw=0; });
    this.harmless=false;
  }

  private *enter(start:number):Co {
    const {giant:g,w}=this;
    this.opened=true;
    const gone=(w.chapterPath as Memory).leigongHammers;
    g.arms.forEach((a,i)=>{ if(gone?.[i]) { a.hammer.mode='broken'; a.hammer.brokenAt=w.t-9; } });
    g.crack=[0,0,.2,.4,.6][start];
    g.place(450,500);
    this.wantGloom=start===4 ? .45 : 0;
    this.stage(start);
    this.score.play(start);
    yield* this.rise(1.2);
    this.opacity=1;
  }

  /** 打掉一段：后仰沉进云里，换个地方再站起来。 */
  loosen() {
    const {w,giant:g}=this;
    this.drop();
    // 旧曲收住，过门接过去，1.3 秒那一记全奏正好是下一段的第一拍。
    this.score.turn(this.phase);
    slam(w,g.x,g.y,1,{dirY:-1,color:[1.6,1.1,2.2],sound:'explode_l'});
    w.sfx('boss:cry_leigong',{vol:.7});
    this.wave(g.x,g.y+130,1.5);
    g.jolt=.8; g.heat=1.6; g.crack=Math.min(1,g.crack+.14);
    this.stunUntil=w.t+1.1;
    this.fallAt=w.t;
  }
  private fallAt=-9;
  private fighting=false;

  /** 身体、鼓和雷一直在动，换段的空档也不停。 */
  private *heart():Co {
    const {w,giant:g}=this;
    for(;;) {
      if(this.opacity<1 && this.opened) this.opacity=Math.min(1,this.opacity+w.dt/.7);
      const t=w.t-this.fallAt;
      if(!this.fighting && t<1.3) {
        const k=smooth(t/.7)*(1-smooth((t-.75)/.45));
        g.want.y=BASE+40*k; g.want.pitch=-.8*k; g.want.lean=(g.x<450?1:-1)*.22*k;
        g.depth=.3*k;
      }
      this.tick(this.fighting);
      yield;
    }
  }

  private *phaseFight(n:number):Co {
    const {w,e,giant:g}=this;
    this.phase=n;
    this.queue=[]; this.round=n; this.ultDone=false; this.phaseAt=w.t;
    e.data.phaseIndex=n;
    e.data.brushPace=PACE[n];
    g.depth=0; g.want.pitch=g.want.lean=g.want.yaw=0;
    this.stage(n);
    this.wantGloom=n===4 ? .45 : n===3 ? .2 : 0;
    this.score.play(n);
    this.nextShot=w.t+1.6;
    this.stunUntil=-1;
    if(n>1) shout(w,'lei-2',60);
    this.fighting=true;
    try { for(;;) yield; }
    finally {
      this.fighting=false;
      this.drop();
      this.shade=undefined;
      this.openUntil=-1;
      g.rage=0;
    }
  }

  *play():Co {
    const {e}=this, start=e.data.startPhase ?? 1;
    e.data.phaseResults=[];
    if(start===1) (this.w.chapterPath as Memory).leigongHammers=undefined;
    e.data.decorative=true;
    e.run(this.heart());
    if(start===1) yield* this.prologue(); else yield* this.enter(start);
    e.data.decorative=false;
    this.ready=true;
    for(let n=start;n<=4;n++) {
      const broken=yield* this.w.phase(e,{name:'雷公 · '+['','试鼓','掷锤','连鼓','万雷'][n],hp:HP[n],time:TIME[n]},()=>this.phaseFight(n));
      e.data.phaseResults.push({phase:n,broken});
      e.data.bossResult=broken ? 'broken' : 'survived';
    }
  }

  /** 本体的协程已经停了，收场时自己带着身体和鼓往前走。 */
  private *live(co:Co):Co { while(!co.next().done) { this.tick(false,true); yield; } }

  *farewell():Co {
    const {w,giant:g,e}=this, won=e.data.bossResult==='broken';
    this.ready=false; this.fighting=false;
    e.data.decorative=true;
    this.drop();
    this.wantGloom=0;
    this.stunUntil=-1;
    if(won) {
      // 收尾曲 1.1 秒处最亮的一下，落在胸鼓炸开的时候。
      this.score.finish();
      // 胸口的鼓面撑不住，从裂口里透出光来，炸开，压在里面的原签全飞出去。
      yield* this.live(this.hold(1.1,(k,t)=>{ g.crack=Math.max(g.crack,k); g.heat=1+1.6*k; g.want.pitch=-.6*k; g.want.x=450; g.want.lean=.05*Math.sin(t*22)*k; g.jolt=.1; }));
      slam(w,g.x,g.y,1.1,{dirY:-1,color:[2.2,1.6,.7],sound:'explode_boss'});
      w.sfx('boss:return_names');
      this.light(g.x,g.y,1.4); this.wave(g.x,g.y,1.8);
      for(let i=0;i<34;i++) {
        const a=w.rng.next()*TAU, v=180+w.rng.next()*430;
        this.slips.push({x:g.x,y:g.y,vx:Math.cos(a)*v,vy:Math.sin(a)*v*.8-90,at:w.t+w.rng.next()*.35,turn:(w.rng.next()-.5)*7,seed:w.rng.next()*9});
      }
      g.crack=1; this.broken=w.t;
      for(const d of this.drums.list) { d.heat=.6; d.hx=d.x; d.hy=1010; d.kick((d.x-g.x)*.5,Math.max(120,1010-d.y)*2.2,w.t); }
      yield* this.live(this.hold(1.3,k=>{ g.want.pitch=-.3; g.want.y=BASE+16*k; g.heat=.4; this.bow(k); }));
      yield* this.live(this.hold(shout(w,'lei-end')+.2,()=>this.bow(1)));
      for(const [who,text,sec] of [
        ['雷公','原签拿走吧！我也早就不想敲了。',2.8],
      ] as const) {
        w.caption(who,text,sec);
        yield* this.live(this.hold(sec+.1,()=>this.bow(1)));
      }
    } else {
      w.caption('雷公','今天的雷打够数了，我该回去交差了。',2.8);
      yield* this.live(this.hold(2.9,()=>{ g.want.x=450; g.want.pitch=.1; g.want.lean=0; g.want.yaw=0; }));
    }
    w.sfx('boss:gale',{vol:.7});
    this.wave(g.x,g.y+130,1.2);
    yield* this.live(this.hold(2,k=>{
      g.depth=smooth(k); g.want.y=mix(BASE+16,500,k); if(won) this.bow(1);
      for(const d of this.drums.list) d.y+=w.dt*90*k;
      this.opacity=1-smooth((k-.35)/.65);
    }));
  }
  /** 胸鼓炸开的时刻。 */
  broken=Infinity;

  /** 垂着手，低着头，锤头拄在云上。 */
  private bow(k:number) {
    const g=this.giant;
    g.headPitch=.4*k; g.want.lean=g.want.yaw=0; g.want.pitch=mix(-.3,.35,k);
    for(const a of g.arms) { a.goal=g.at(a.side*225,140,80); a.point=v3(-a.side*.1,.99,0); a.rate=4; a.busy=true; }
  }

  // ------------------------------------------------------------ 起笔与绘制

  pen(left:boolean):[number,number]|undefined {
    const {w}=this, p=w.player, m=this.flying;
    if(m?.mode==='fly') { const h=m.head; return [clamp(h.x+(left?70:-70),12,888),clamp(h.y,12,1188)]; }
    const pool=this.drums.list.filter(d=>!d.held);
    const flying=pool.find(d=>d.foe);
    const d=flying ?? (this.handy && !this.handy.held ? this.handy : undefined)
      ?? pool.sort((a,b)=>Math.hypot(a.x-p.x,a.y-p.y)-Math.hypot(b.x-p.x,b.y-p.y))[0];
    if(!d) return;
    // 从鼓心偏后一点起笔，往哪推都先碰着它。
    return [clamp(d.x+(left?40:-40)*Math.abs(Math.sign(w.brush.aim.x)),12,888),clamp(d.y-40*Math.sign(w.brush.aim.y),12,1188)];
  }

  /** 笔正扫过的鼓，亮一圈告诉玩家推得动。 */
  touching(d:Drum) {
    const b=this.w.brush;
    return b.active && b.pts.length>=4 && !!touchStroke(b.pts,d.x,d.y,DRUM_R+18);
  }

  draw(r:Renderer) { drawLeigong(r,this,this.calm); }
  front(r:Renderer) { drawNearCloud(r,this,this.calm); }
}

export const Leigong:EnemyDef={
  name:'雷公', sprite:'boss-leigong-core', hp:1, score:30000, noCollide:true, drops:['1up','ink'],
  hits:[[0,-151,70],[150,-58,78],[-150,-58,78],[83,36,70],[-83,36,70],[0,-81,81]],
  boss:{name:'雷公',phases:4},
  *ai(e,g) {
    const battle=new LeigongBattle(g as World,e);
    e.data.actor=battle;
    yield* battle.play();
  },
};

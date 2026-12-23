// 画卷纸龙。挂件共享龙头的阶段血量，纸爪、封条和大印可单独拆除。
import { clamp, angleDiff } from '../core/math';
import type { DamageSource } from '../types';
import type { Enemy, EnemyDef } from '../game/enemy';
import type { World } from '../game/world';
import type { Co } from '../game/api';
import type { Bullet, BulletStyle } from '../game/bullets';
import { hailCloudShip, sayLine } from './dialogue1';
import { PaperBreath } from './paper-breath';
import { PaperMotion } from './paper-motion';
import { paperSpine, type PaperSpine } from './paper-spine';
import { CREW_ROLES, PaperHarbor, crossesChain } from './paper-harbor';
import type { Peak } from './paper-peaks';

export const PAPER_PHASES = ['盘峰', '钩船', '断峰', '失控'] as const;
const SCALE = 1.55;
const PI = Math.PI;
const smooth = (v:number) => { const t = clamp(v,0,1); return t*t*(3-2*t); };
const part = (sprite:string,hp=1):EnemyDef => ({sprite,hp,noCollide:true,score:0});
interface Claw {
  part:Enemy;
  side:number;
  fallen:number;
  origin:{x:number;y:number};
}

function enable(e:Enemy, active:boolean) {
  e.invulnerable = e.data.decorative = !active;
  e.def.noCollide = true;
}

export class PaperBattle extends PaperMotion {
  readonly spine:PaperSpine = {path:[],p:[],q:[],len:[],fin:0,last:0,ang:[],av:[],beat:0,amp:0};
  readonly claws:Claw[];
  readonly harbor:PaperHarbor;
  breath?:PaperBreath;
  private nextSpiral = 0;
  private nextFan = 0;
  private nextEmber = 0;
  private spiralStep = 0;
  private attackRound = -1;
  private openedAt = -10;
  private opening:number[] = [];
  private hitFrame = -1;
  private high = {ink:0, blue:0, companion:0};
  private nextBurn = 0;
  private phaseAt = 0;
  private exposedUntil = 0;
  get exposed() { return this.w.t < this.exposedUntil; }

  // 击穿朱印或扯断索，趁龙首亮金时追击。已有破口可续，但不叠倍率。
  private expose(seconds:number, action:string) {
    const {head:h,w} = this;
    if (!this.exposed) {
      w.journal.event(action);
      w.fx.burst(h.x,h.y,9,156,[2,1.42,.36],.36);
      w.ui.popup(clamp(h.x,126,774),Math.max(148,h.y-94),action,'chain');
    }
    this.exposedUntil = Math.max(this.exposedUntil,w.t+seconds);
  }
  // 让图上的缝和实际穿鳞共用一条轴。龙身掠过静止的机心也会换侧，
  // 所以还需要纸鸢自己向对侧飞一段。只在同一招内连贯地穿过才给奖励。
  passage?: {x:number; y:number; angle:number; side:number; px:number; py:number; crossed:boolean};

  private crossScales() {
    const {w,move} = this, p=w.player;
    if ((move!=='coil' && move!=='wall') || (!this.warning && !this.active)) {
      this.passage=undefined;
      return;
    }
    const a=this.bodies[4], b=this.bodies[5];
    const gap=this.passage ??= {x:0,y:0,angle:0,side:0,px:0,py:0,crossed:false};
    gap.x=(a.x+b.x)*.5; gap.y=(a.y+b.y)*.5;
    gap.angle=Math.atan2(b.y-a.y,b.x-a.x)-PI*.5;
    if (gap.crossed) return;
    const cs=Math.cos(gap.angle), sn=Math.sin(gap.angle);
    const dx=p.x-gap.x, dy=p.y-gap.y, across=dx*cs+dy*sn;
    // 飞身追击有短暂无敌，也算主动穿鳞。
    if (!this.active || !p.flight || p.bombT>0 ||
        Math.abs(dy*cs-dx*sn)>80 || Math.abs(across)>124) {
      gap.side=0;
      return;
    }
    if (!gap.side && Math.abs(across)>=35) {
      gap.side=Math.sign(across);
      gap.px=p.x; gap.py=p.y;
    }
    if (across*gap.side>-35 || ((p.x-gap.px)*cs+(p.y-gap.py)*sn)*gap.side>-32) return;
    gap.crossed=true;
    const points=Math.floor(500*w.multiplier);
    const label=p.ink<1 ? '穿鳞回墨' : '穿鳞';
    p.ink=Math.min(1,p.ink+.20);
    w.addScore(points);
    w.journal.event(label);
    w.fx.burst(p.x,p.y,12,136,[.27,1.7,1.27],.43);
    w.ui.popup(clamp(p.x,142,758),Math.max(144,p.y-82),label+' +'+points,'chain');
    w.sfx('item_ink',{pan:(p.x-450)/550});
  }

  private still = {x:0,y:0,at:0};
  pinMark?: { x:number; y:number; bullet:Bullet; flight:number; travel:number };
  private lastClaw = -1;
  private hookSide = 0;
  private casts = new WeakMap<object,{phase:number; focus?:Enemy}>();
  claw:Enemy | null = null;
  gripAt = 0;
  private seenCut:readonly number[]=[];
  // 腕下引线既是警戒线，也是可下笔的纸扎绳。断开后两截沿原路弹回去。
  cord?: {line:number[]; cut:number};
  landedAt=0;
  releaseT = 0;
  burning = -1;

  constructor(w:World, h:Enemy) {
    const harbor = new PaperHarbor(w);
    const bodies = Array.from({length:10},()=>w.attach(h,part('pd-body'),[0,0],{followRot:false})).reverse();
    super(w,h,bodies,w.attach(bodies[9],part('pd-tail'),'tail'));
    this.harbor = harbor;
    this.claws = [0,5].flatMap(i=>[-1,1].map(side=>{
      const c = w.attach(bodies[i],{...part('pd-claw',64),hits:[[0,32,36]]},side<0?'clawL':'clawR');
      c.mirror = side>0;
      c.contact = 'claw';
      c.phaseLock = true;
      c.data.contentRole = 'part';
      enable(c,false);
      return {part:c,side,fallen:Infinity,origin:{x:0,y:0}};
    }));
    h.scaleX = h.scaleY = SCALE;
    bodies.forEach((b,i)=>b.scaleX=b.scaleY=SCALE*(1-.45*i/9));
    this.tail.scaleX = this.tail.scaleY = 1.5;
    this.tail.contact = 'sweep';
    h.data.cue = 'paper';
    h.data.paperBattle = this;
    h.data.rig = this;
    h.data.paperCastTarget = (cast:object, struck:Enemy)=>this.castTarget(cast,struck);
    for (const p of [h,...bodies,this.tail]) {
      p.phaseLock = true;
      enable(p,false);
      if (p!==h) p.data.contentRole = 'part';
      p.data.paperOwner = h;
      p.data.applyDamage = (amount:number,source:DamageSource,x:number,y:number)=>this.hurt(p,amount,source,x,y);
    }
  }

  // 同一次大招的多轮落雷、回旋与收尾仍打在同一个钩爪或名字上。
  // 拆掉当前目标后不跳到下一行，也不把上一阶段的余波算到新目标上。
  private castTarget(cast:object, struck:Enemy):Enemy|null {
    let lock = this.casts.get(cast);
    if (!lock) {
      lock = {phase:this.phase};
      this.casts.set(cast,lock);
    }
    if (lock.phase!==this.phase) return null;
    if (lock.focus) return lock.focus;
    if (this.phase===2) {
      const link = this.harbor.chain;
      if (link?.cut===Infinity) {
        lock.focus = link.claw;
        link.counter = true;
        return lock.focus;
      }
      // 出爪前的大招可以先伤龙身，不能凭空拆掉尚未出击的四只爪。
      if (this.claws.some(a=>a.part===struck)) return null;
    }
    return struck;
  }

  // 泼墨、贯穿光束、赤燕冲击波各算共享部件中最重的一击。火羽的每颗弹仍各自结算。
  private hurt(p:Enemy,amount:number,source:DamageSource,x:number,y:number) {
    const {w,head:h} = this;
    if (!this.enabled || this.shadow || h.hp<=0) return;
    if (this.hitFrame!==w.frameNo) {
      this.hitFrame = w.frameNo;
      this.high.ink = this.high.blue = this.high.companion = 0;
    }
    // 盘在峰上时，打在龙身上的力也压进脚下的石头。
    const {perch}=this;
    if (perch && perch.state!=='fall' && this.harbor.peaks.wear(perch.peak,amount*.8,x)) this.topple(perch.peak);
    // 鳞甲与露金对枪弹、笔锋、协击、泼墨一视同仁，横划不能绕过护鳞。
    if (p===h) amount *= this.perch?.state==='fall' ? 1.9 : h.frame===2 ? 1.35 : this.exposed || this.tether?.stagger ? 1.24 :
      this.tether ? .31 : this.phase===4 ? .7 : .44;
    else if (!p.data.paperOpen) amount *= .24;
    else amount *= this.phase===4 ? .36 + (p.data.heat ?? 0)*1.52 : .84;
    if (source==='ink' || source==='blue' || source==='companion') {
      const high = this.high[source];
      this.high[source] = Math.max(high,amount);
      amount -= high;
    }
    if (amount<=0) return;
    this.strikeDragon(amount);
    // 打碎朱印，散掉它附近的普通弹。每次展开只给一次破口，横划多节也不会重复计本体伤害。
    if (p !== h && p.data.paperOpen && (this.phase!==4 || p.data.hot) && p.data.sealHp > 0) {
      p.data.sealHp -= amount;
      if (p.data.sealHp <= 0) {
        // 朱印碎开时，撕破的纸面留下缺口。火星传回额印，龙首随即露金。
        p.data.tearAt=w.t;
        w.sfx('boss:paper_cut',{vol:.54,pan:(p.x-450)/620});
        const broken=this.bodies.indexOf(p);
        for (let i=0;i<broken;i++) this.bodies[i].data.relayAt=w.t+.044*(broken-i);
        h.data.relayAt=w.t+.044*(broken+1);
        if(this.breath?.feeding && !this.perch) {
          this.breath.cut();
          this.expose(2.35,'截焰 · 追龙首');
        } else this.expose(this.phase===4 ? 2.35 : 1.35,'破印 · 追龙首');
        w.fx.shockwave(p.x,p.y,153,4,.32);
        w.fx.burst(p.x,p.y,11,114,[1.9,1.28,.38]);
        w.sfx('boss_part',{vol:.52,pan:(p.x-450)/680});
        for (const b of w.bullets.list) {
          if (!b.dead && !b.hard && (b.x-p.x)**2+(b.y-p.y)**2 < 153**2) w.bulletToGold(b);
        }
        w.player.ink=Math.min(1,w.player.ink+.065);
      }
    }
    if (p!==h) p.hp = h.hp;
    if (source==='red' && w.t>=this.nextBurn) {
      this.nextBurn = w.t+.1;
      p.data.burnUntil = w.t+1.6;
      w.fx.burst(x,y,4,81,[1.9,.68,.18],.32);
    }
  }

  private strikeDragon(amount:number, kind?:'counter'|'burn') {
    const h = this.head;
    if (kind) this.w.journal.hit(kind,Math.min(amount,h.hp));
    h.hp = Math.max(0,h.hp-amount);
  }

  private pose(dt:number) {
    const {head:h,w} = this;
    paperSpine(h,this,dt,!this.spine.len.length);
    // 龙节保留父作用域，骨架上的世界坐标转回挂接点，长尾甩出画外也不回收。
    for (const b of this.bodies) {
      const dx=b.x-h.x, dy=b.y-h.y;
      b.offX = (dx*h.cosA+dy*h.sinA)/h.scaleX;
      b.offY = (-dx*h.sinA+dy*h.cosA)/h.scaleY;
    }
    this.tail.syncToParent();
    for (const a of this.claws) {
      const c = a.part;
      if (a.fallen!==Infinity) {
        const t = w.t-a.fallen;
        c.x = a.origin.x+a.side*128*t;
        c.y = a.origin.y-62*t+295*t*t;
        c.angle = t*4*a.side;
        c.alpha = clamp(1-t/1.15,0,1);
      } else {
        const [x,y] = c.parent!.info.anchors[a.side<0?'clawL':'clawR'];
        const fore=c.parent===this.bodies[0];
        // 划水和龙身的波同拍，左右错半拍。
        const stride=Math.sin(this.spine.beat-(fore?1:7)*.92+a.side*1.2);
        const carry=1;
        c.offX=x*(fore?2.21:2.07)*carry; c.offY=y-6+stride*19;
        c.followRot = true;
        c.scaleX = c.scaleY = (fore?1.14:.96)*carry;
        c.offRot = -a.side*(.61+.38*stride);
        c.syncToParent();
      }
    }
  }

  private flare() {
    const {head:h,w} = this;
    const candidates = this.bodies.map((b,i)=>({i,b,rank:w.rng.next()}))
      .filter(({b})=>b.x>58&&b.x<842&&b.y>136&&b.y<900)
      .sort((a,b)=>a.rank-b.rank);
    const picked:number[] = [];
    for (const {i} of candidates) {
      if (picked.every(j=>Math.abs(i-j)>1)) picked.push(i);
      if (picked.length >= (this.phase===1?2:3)) break;
    }
    this.openedAt = w.t;
    this.opening = picked;
    for (const i of picked) this.bodies[i].data.sealHp = 20;
    if (picked.length) w.sfx('boss:paper_open',{pan:(h.x-450)/550});
  }

  private exposure() {
    const {w,head:h,phase,bodies} = this;
    const attack = this.active;
    const jaw = this.move==='bite'||this.move==='cloud';
    const block = this.move==='wall'||this.move==='coil';
    const sweep = this.move==='tail' && this.active;
    if (w.t-this.openedAt>4.35 && phase<=3 && !this.shadow) this.flare();
    const t = w.t-this.openedAt;
    const holdFire = this.move==='fire' && (this.warning||this.active) || !!this.breath?.feeding;
    const armed = !this.shadow;
    enable(h,armed);
    h.def.noCollide = !(attack && (jaw || this.move==='wall'));
    h.contact = jaw ? 'jaw' : 'scales';
    for (const p of [h,...bodies,this.tail]) {
      if (p!==h) {
        p.maxHp = h.maxHp;
        p.hp = h.hp;
      }
      p.tint = this.shadow ? [.33,.52,.61] : [1,1,1];
      p.alpha = this.shadow ? .23 : 1;
      if (p.data.burnUntil>w.t && armed) {
        this.strikeDragon(w.dt*1.22,'burn');
        if (w.frameNo%6===0) w.fx.burst(p.x,p.y,2,61,[1.7,.57,.14],.35);
      }
    }
    // 龙首收鳞时偏青，张口和断钩踉跄时露金。主动破钩可直接换来一段追击。
    const folded = armed && phase<=3 && this.perch?.state!=='fall' && h.frame!==2 && !this.tether?.stagger;
    h.glow = 0;
    if (this.exposed && armed) {
      h.glow = .6+.24*Math.sin(w.t*14);
      h.tint = [1.47,1.14,.84];
    } else if (folded) h.tint = [.60,.79,1];
    // 热浪到尾尖后折返。每程之间空出三节，让同一处朱印有离火、再点燃的过程。
    const travel = (w.t-this.phaseAt)*2.6, span = bodies.length+3;
    const front = travel%span - 1;
    const ember = Math.floor(travel/span)%2 ? bodies.length-1-front : front;
    bodies.forEach((b,i)=>{
      const gap = block && (this.warning||attack) && (i===4||i===5);
      const safe = sweep && Math.abs(b.x-this.gap)<85;
      const danger = armed && attack && ((block&&!gap) || (sweep&&i>=6&&!safe));
      const selected = this.opening.includes(i) && b.data.sealHp>0;
      const open = armed && (phase===4 || selected && (t>.44 && t<3.48 || holdFire));
      b.data.paperOpen = open;
      b.data.warning = selected && t<.44;
      b.data.danger = danger;
      b.contact = sweep ? 'sweep' : 'scales';
      b.frame = open ? 1 : 0;
      b.glow = open ? .88+.17*Math.sin(w.t*5) : 0;
      if (phase===4 && open) {
        const heat = clamp(1-Math.abs(i-ember)*.55,0,1);
        b.data.heat = heat;
        // 热缝移过时重新点亮封纸。正面打穿比守在中线更快。
        if (!gap && !safe && heat>.4 && !b.data.hot) b.data.sealHp = 14;
        b.data.hot = heat>.4;
        b.tint = [.89+heat*.67,.86+heat*.33,1-heat*.36];
        b.glow = .28 + 1.65*heat;
      }
      if (selected && t<.44) b.tint = [1.6,1.33,.8];
      if (gap || safe) b.alpha = .17;
      enable(b,(open||danger) && !gap && !safe);
      b.def.noCollide = !danger || (sweep && Math.abs(w.player.x-this.gap)<=75);
      if (danger) this.harbor.crash(b.x,b.y,36);
    });
    const tailDanger = sweep && Math.abs(this.tail.x-this.gap)>85;
    enable(this.tail,armed && (phase===4||tailDanger));
    this.tail.data.paperOpen = phase===4;
    this.tail.data.heat = 0;
    this.tail.def.noCollide = !tailDanger || Math.abs(w.player.x-this.gap)<=75;
    if (tailDanger) this.harbor.crash(this.tail.x,this.tail.y,65);
    if (!h.def.noCollide) {
      const at = jaw ? h.anchor('mouth') : h;
      this.harbor.crash(at.x,at.y,65);
      const ship = this.harbor.ship;
      if (jaw && Math.hypot(ship.x-at.x,ship.y-at.y)<88 && this.w.t>(h.data.biteAt??-10)+3) {
        this.harbor.hurt(8);
        h.data.biteAt = w.t;
      }
    }
  }

  private dropClaw(a:Claw) {
    const c = a.part, w = this.w;
    if (a.fallen!==Infinity) return;
    a.fallen = w.t;
    a.origin = {x:c.x,y:c.y};
    c.parent = null;
    c.glow = .4;
    enable(c,false);
    const link = this.harbor.chain;
    const counter = link?.counter && link.claw===c && link.cut===Infinity;
    w.journal.event(counter ? '泼墨反钩' : '断爪');
    this.strikeDragon(counter ? 88 : 35,'counter');
    w.fx.shockwave(c.x,c.y,170,7,.4);
    w.fx.burst(c.x,c.y,18,171,[1.7,.73,.25]);
    if (counter) {
      this.head.flash = .54;
      w.fx.burst(this.head.x,this.head.y,24,220,[1.9,1.4,.45]);
    }
    w.sfx('boss_part');
    w.clearBullets(true);
    if (this.harbor.chain?.claw===c) this.harbor.cut(this,true);
  }

  private unthread() {
    if(this.cord) this.head.data.paperPen=undefined;
    this.cord=undefined;
  }

  private tetherWrist(c:Enemy) {
    const {w,target}=this;
    if(!this.cord) {
      this.cord={line:[],cut:Infinity};
      this.seenCut=w.brush.released;
      this.head.data.paperPen=(left:boolean)=>{
        const l=this.cord!.line;
        return [clamp(l[12]+(left?134:-134),12,888),l[13]];
      };
      w.player.ink=Math.max(w.player.ink,.42);
    }
    const {line}=this.cord, p=c.local(0,33);
    for(let i=0;i<=12;i++) {
      const u=i/12;
      line[i*2]=p.x+(target.x-p.x)*u+23*Math.sin(u*Math.PI)*(1-this.plunge);
      line[i*2+1]=p.y+(target.y-p.y)*u;
    }
    const stroke=w.brush.released;
    const crossed=stroke!==this.seenCut && crossesChain(stroke,line);
    this.seenCut=stroke;
    if (!crossed) return;
    this.cord.cut=w.t;
    this.head.data.paperPen=undefined;
    this.parry();
    this.expose(2.45,'断引线 · 追龙首');
    this.strikeDragon(48,'counter');
    w.sfx('boss:paper_cut');
    w.fx.impulse(0,-5);
    w.fx.shockwave(line[12],line[13],191,6,.41);
    w.fx.burst(line[12],line[13],19,169,[2.1,1.2,.35]);
    w.player.ink=Math.min(1,w.player.ink+.15);
    for (const shot of w.bullets.list) {
      if(!shot.dead && !shot.hard && Math.hypot(shot.x-target.x,shot.y-target.y)<224) w.bulletToGold(shot);
    }
  }

  private reachClaw() {
    const {w,target:t,claw:c} = this;
    if (!c?.parent) return;
    const now = w.t, elapsed = this.age-this.wind-this.warn;
    if (elapsed>=0 && !this.gripAt && !this.reboundAt) {
      this.landedAt=now;
      this.unthread();
      this.harbor.crash(t.x,t.y,108);
      for (const offset of [-66,-24,23,61]) {
        w.r.fluid.splat({x:t.x+offset,y:t.y-12,r:24,
          vx:offset*5,vy:381-Math.abs(offset)*2.2,ink:[.025,.045,.063,.7],glow:[.41,.17,.02]});
      }
      w.fx.impulse(0,7);
      w.sfx('boss:paper_grab');
      const p = w.player;
      if (p.alive && p.invuln<=0 && p.bombT<=0 && Math.hypot(t.x-p.x,(t.y-p.y)*1.25)<85) {
        this.gripAt = now;
        w.force({mode:'attract',x:t.x,y:t.y,radius:90,strength:128,duration:1.5});
      } else this.reboundAt = now;
    }
    if (this.gripAt && !this.reboundAt) {
      const p = w.player;
      const escaped = !p.alive || Math.hypot(t.x-p.x,t.y-p.y)>56;
      if (escaped || now-this.gripAt>1.78) this.reboundAt = now;
      else if (now-this.gripAt>=1.6) c.def.noCollide = false;
    }
    if (this.reboundAt) this.strike = Math.min(this.strike,elapsed+1.14);
    const lift=smooth((this.age/this.wind-.4)*1.85);
    const reach=this.reboundAt?1-smooth((now-this.reboundAt)/.52):lift;
    const base=c.parent, dive=this.plunge;
    const side=c.mirror?1:-1;
    const shoulder=base.local(side*13,0);
    const wrist=c.local(0,-31);
    c.followRot=false;
    c.scaleX=c.scaleY=1.14+(.44+.56*dive)*reach;
    c.angle+=angleDiff(c.angle,-.18)*reach;
    // 普通收爪时腕点贴肩。扑击时手指的判定中心抵达锁定位置，掌心向上抬后才抓拢。
    const dx=clamp(t.x-shoulder.x,-134,134);
    const windX=shoulder.x+dx;
    const windY=shoulder.y+79+15*Math.sin(4*now);
    const span=c.scaleY*63;
    const hitX=t.x+c.sinA*span,hitY=t.y-c.cosA*span;
    const x=wrist.x+(windX+(hitX-windX)*dive-wrist.x)*reach;
    const y=wrist.y+(windY+(hitY-windY)*dive-wrist.y)*reach;
    this.wrist(c,x,y);
    if(this.warning) this.tetherWrist(c);
    if(this.cord && now-this.cord.cut>.5) this.unthread();
  }

  private wrist(c:Enemy,x:number,y:number) {
    const base=c.parent!;
    const root=c.local(...c.jointRoot), shifted=c.local(0,-31);
    const rx=x+root.x-shifted.x-base.x, ry=y+root.y-shifted.y-base.y;
    c.offX=(rx*base.cosA+ry*base.sinA)/base.scaleX;
    c.offY=(-rx*base.sinA+ry*base.cosA)/base.scaleY;
    c.syncToParent();
  }

  // 钩爪握住绳头后只顺绳上下发力。腕点靠近船这一侧，避开挡枪的下颌。
  private holdChain() {
    const link=this.harbor.chain;
    if(!link || link.cut!==Infinity) return;
    const c=link.claw, parent=c.parent;
    if(!parent) return;
    const side=Math.sign(this.harbor.ship.x-parent.x)||1;
    const load=smooth((this.w.t-link.at)/.58);
    if(!link.hooked) link.gripX=clamp(parent.x+side*148,109,791);
    const start=c.local(0,-31);
    c.followRot=false;
    c.scaleX=c.scaleY=1.13+.29*load;
    c.angle+=angleDiff(c.angle,-side*.22)*load;
    const lift=Math.sin(this.w.t*3.25);
    const y=parent.y+166+23*lift;
    this.wrist(c,start.x+(link.gripX+c.sinA*31*c.scaleY-start.x)*load,start.y+(y-start.y)*load);
  }

  private hands() {
    const {w,harbor} = this;
    if (this.move==='claw' && this.round!==this.lastClaw) {
      this.lastClaw = this.round;
      this.claw=this.claws.find(a=>a.fallen===Infinity && a.part.parent===this.bodies[0])?.part ?? null;
      this.landedAt=0;
      this.gripAt = this.reboundAt = 0;
      if (!this.claw) this.start();
    }
    for (const a of this.claws) {
      if (a.fallen!==Infinity) continue;
      const c = a.part;
      if (c.hp<=0) {
        this.dropClaw(a);
        if (c===this.claw) {
          this.unthread();
          this.gripAt=0;
          this.parry();
          this.expose(1.92,'断爪 · 追龙首');
        }
        continue;
      }
      const striking = this.move==='claw' && c===this.claw;
      // 收在身侧的爪不抢锁定，墨池覆盖龙身也不会同时卸掉四爪。
      const towing = harbor.chain?.claw===c && harbor.chain.cut===Infinity;
      enable(c,!this.shadow && (striking || towing));
      c.alpha = this.shadow ? .2 : 1;
      c.data.shotArmor = striking && !this.active ? this.warning ? .64 : .23 : towing && !harbor.chain?.hooked ? .46 : 1;
      c.glow = towing ? 2 : .7;
      if (striking) this.reachClaw();
    }
    if (this.phase!==2) return;
    // 只在开场或收势接钩。连着出钩优先换到船的另一侧，保留射爪的通道。
    const ready = this.round===1 && this.age<this.wind || this.age>=this.wind+this.warn+this.strike;
    if (ready && w.t>=harbor.nextHook && !harbor.chain && !this.shadow && !this.tether) {
      // 从靠近玩家的一排出爪，避开背后的龙节和龙头，一级直射也能沿链打到爪尖。
      const reach = (c:Enemy) => c.y + .27*Math.abs(c.x-harbor.ship.x)
        - (Math.sign(c.x-harbor.ship.x)===this.hookSide ? 180 : 0);
      const claw = this.claws.map(a=>a.part)
        .filter(c=>c.parent && c.x>78 && c.x<822 && c.y>126 && c.y<570)
        .sort((a,b)=>reach(b)-reach(a))[0];
      if (claw) {
        enable(claw,true);
        claw.data.shotArmor = .46;
        this.hookSide = Math.sign(claw.x-harbor.ship.x);
        harbor.cast(this,claw);
      }
    }
    this.holdChain();
    harbor.tug(this);
  }

  private shoot(x:number,y:number,a:number,speed:number,style:BulletStyle,canPin=false) {
    const {w,harbor} = this;
    if (x<22||x>878||y<55||y>1140||w.bulletCount()>=Math.round(96*w.difficulty.count)) return;
    // 长身会穿过整个战场。贴身穿过时不在玩家判定心上生弹。
    if (Math.hypot(w.player.x-x,w.player.y-y)<Math.max(105,speed*.62)) return;
    if (this.move==='tail' && (this.active||this.warning) && Math.abs(x-this.gap)<115) return;
    if (canPin && this.pin()) return;
    w.shoot(x,y,a,speed,{life:5.7,...style,update:harbor.block});
  }

  // 久停才把一枚旋纸换成直针。预告圈和针尖同取出手时的旧位，针飞行至少一秒。
  private pin() {
    const {w,still,move} = this, p = w.player;
    if (this.phase>2 || w.t-still.at<2.5 || this.tether || move==='tether') return false;
    const tail = move==='tail';
    // 龙尾只在缝外同列点名，不横穿青色缺口。盘身和断路留出整段躲缝时间。
    if (tail) {
      if (Math.abs(p.x-this.gap)<230 || !this.warning && !this.active) return false;
    } else if (this.active || this.warning && (move==='wall'||move==='coil')) return false;
    let from:Enemy|undefined, distance=Infinity;
    for (const b of this.bodies) {
      if (b.alpha<=.55 || b.x<22 || b.x>878 || b.y<55 || b.y>=900) continue;
      if (tail && Math.abs(p.x-b.x)>110) continue;
      const d = Math.hypot(b.x-p.x,b.y-p.y);
      if(d<=210 || d>=distance) continue;
      // 藏在桥里或贴着桥背的龙节不能点名。飞离龙身后，针仍可被掩体挡下。
      const step=Math.min(1,76/d);
      if(this.harbor.coverOnLine(b.x,b.y,b.x+(p.x-b.x)*step,b.y+(p.y-b.y)*step)) continue;
      from=b; distance=d;
    }
    if (!from) return false;
    const speed = Math.min(distance-20,470);
    const bullet=w.shoot(from.x,from.y,w.aim(from.x,from.y),speed,
      {shape:'needle',color:'red',size:16,life:5.7,update:this.harbor.block});
    this.pinMark={x:p.x,y:p.y,bullet,flight:bullet.flightId,travel:distance/bullet.speed};
    w.fx.charge(p.x,p.y,43,.64*w.difficulty.warn,[1.6,.15,.1]);
    w.sfx('warning',{vol:.35});
    still.at = w.t+.75;
    return true;
  }

  private barrage() {
    const {w,phase,head:h,move,harbor} = this;
    if (this.shadow||this.tether?.stagger||this.perch?.state==='fall'||w.t-this.phaseAt<.72) return;
    if (this.gripAt && !this.reboundAt && move==='claw') return;
    const now = w.t, ship = harbor.ship;
    const breath=move==='fire' && (this.warning||this.active);
    if(this.perch) this.breath?.tick();
    if(breath || move==='fire' && this.age<this.wind) {
      if(breath) this.breath?.tick();
      this.nextSpiral=now+.32;
      this.nextFan=now+.68;
    }
    const busy = this.tether || this.active || !!this.perch;
    const rate = w.difficulty.count * (busy ? .42 : phase===1 ? .69 : .86);
    if (now >= this.nextSpiral) {
      this.nextSpiral = now+.13/rate;
      const n = this.spiralStep++;
      const b = this.bodies[n%10];
      if (b.alpha>.55 && b.y<900 && !(phase===4 && this.exposed)) {
        for (const side of [0,PI])
          this.shoot(b.x,b.y,n*.57+side,118+phase*7,{shape:'rice',color:n%2?'gold':'amber',size:10,angVel:.38}, side===0);
        if (!busy && (phase>=2 || n%2===0))
          this.shoot(b.x,b.y,w.aim(b.x,b.y)+Math.sin(n*.65)*.2,175,{shape:'needle',color:'red',size:11});
      }
    }
    if (!busy && now>=this.nextFan) {
      const m = h.anchor('mouth');
      const a = w.aim(m.x,m.y);
      this.nextFan = now+2.17/w.difficulty.aggression;
      const gap = this.spiralStep%3-1;
      const n = Math.round(4+2*w.difficulty.intelligence);
      for (let i=-n;i<=n;i++) if (Math.abs(i-gap)>1)
        this.shoot(m.x,m.y,a+i*.135,158+phase*10,{shape:'flame',color:'amber',size:13});
    }
    if (this.active && move==='tail' && now>=this.nextEmber && !(phase===4 && this.exposed)) {
      this.nextEmber = now+.21/w.difficulty.aggression;
      for (const s of [-1,0,1]) this.shoot(this.tail.x,this.tail.y,PI/2+s*.52,57,{shape:'star',color:'amber',size:10});
    }
    if (harbor.durability && w.frameNo%9===0) {
      // 云梭替玩家拦下碰到船身的符纸。护甲耗尽就停下，断链后修复。
      for (const b of w.bullets.list) if (!b.dead && Math.hypot(b.x-ship.x,b.y-ship.y)<40) {
        b.dead = true;
        harbor.hurt(1);
        break;
      }
    }
  }

  protected override findPeak() { return this.harbor.peaks.perchable(this.head.x); }

  protected override carry(dy:number) {
    const s=this.spine;
    for (const v of s.path) v.y+=dy;
    for (const v of s.p) v.y+=dy;
    for (const v of s.q) v.y+=dy;
  }

  protected override seize(peak:Peak) {
    const {w}=this;
    this.seenSlash=w.brush.released;
    w.player.ink=Math.max(w.player.ink,.42);
    this.harbor.peaks.hold(peak,this.phase===3?105:85,(amount,x,y)=>{
      peak.hitAt=w.t; peak.hitX=x; peak.hitY=y;
      w.fx.burst(x,y,2,110,[1.1,.9,.5],.3);
      if (this.harbor.peaks.wear(peak,amount,x)) this.topple(peak);
    });
    this.head.data.paperPen=(left:boolean)=>[clamp(peak.x+(left?-185:185),12,888),peak.y+48];
  }

  private seenSlash:readonly number[]=[];
  /** 一笔横贯山腰。石峰只剩一半时直接断，否则先砍出一道大口子。 */
  private slash() {
    const {w,perch:p}=this;
    const stroke=w.brush.released;
    if (!p || p.state==='fall') { this.seenSlash=stroke; return; }
    if (stroke===this.seenSlash) return;
    this.seenSlash=stroke;
    const {peak}=p;
    let left=Infinity, right=-Infinity;
    for (let i=2;i<stroke.length;i+=2) {
      if (Math.abs(stroke[i+1]-peak.y-20)>120) continue;
      left=Math.min(left,stroke[i],stroke[i-2]); right=Math.max(right,stroke[i],stroke[i-2]);
    }
    if (Math.min(right,peak.x+90)-Math.max(left,peak.x-90)<105) return;
    peak.hitAt=w.t; peak.hitX=peak.x; peak.hitY=peak.y+40;
    w.sfx('boss:paper_cut');
    w.fx.impulse(right-left>0?5:-5,2);
    w.fx.burst(peak.x,peak.y+30,24,260,[1.9,1.3,.5],.6);
    if (this.harbor.peaks.wear(peak,peak.maxHp*.52,left<peak.x-60?peak.x-1:peak.x+1)) this.topple(peak);
  }

  private topple(peak:Peak) {
    const {w,head:h}=this;
    this.breath?.cut();
    this.strikeDragon(210,'counter');
    this.expose(3.9,'断峰 · 追龙首');
    h.data.paperPen=undefined;
    h.flash=.6;
    w.clearBullets(true);
    w.sfx('boss:paper_roar',{pan:(peak.x-450)/600});
    w.fx.shake(.45);
    w.player.ink=Math.min(1,w.player.ink+.2);
  }

  protected override leap(peak:Peak) {
    this.head.data.paperPen=undefined;
    this.harbor.peaks.shatter(peak);
    this.w.sfx('rush',{pan:(peak.x-450)/600});
  }

  private guidance() {
    const {head:h,move,phase,harbor} = this;
    const perch=this.perch, breath=this.breathing;
    if (harbor.chain?.cut===Infinity) h.data.hudHint = '横划锁链，或射爪救云梭';
    else if (perch?.state==='fall') h.data.hudHint = '山峰断了，趁它摔下来打龙首';
    else if (perch?.state==='hold' && breath && breath.inhale>.25 && breath.sweep<=1) h.data.hudHint = '飞到山峰后面躲火';
    else if (perch) h.data.hudHint = '打它脚下的山峰，或横划一笔斩断';
    else if (this.gripAt && !this.reboundAt && move==='claw') h.data.hudHint = '向外飞，挣开龙爪';
    else if ((this.warning||this.active) && move==='tail') h.data.hudHint =
      Math.abs(this.w.player.x-this.gap)<=75 ? '已避开龙尾 · 提防敌弹' : '避开龙尾，飞入青线间';
    else if (this.passage) h.data.hudHint = this.passage.crossed ? '已穿鳞 · 避开红鳞' :
      this.w.player.ink<1 ? '避开红鳞，穿青缝回墨' : '避开红鳞，穿青缝得分';
    else if (this.warning && move==='claw') h.data.hudHint = '横划红绳，或飞出爪印';
    else if (this.shadow) h.data.hudHint = '纸龙潜云 · 离开原位';
    else if ((this.warning||this.active) && (move==='cloud'||move==='bite')) h.data.hudHint = '飞出朱线，避开龙口';
    else if (this.breath?.feeding) h.data.hudHint = '破印截焰，或飞进两股火之间';
    else if (h.frame===2) h.data.hudHint = '龙口张开 · 瞄准金颊';
    else if (this.exposed) h.data.hudHint = phase===4 ? '火星已熄 · 追打金色龙首' : '护鳞已破 · 追打金色龙首';
    else if (phase===4) h.data.hudHint = this.w.t-this.phaseAt>48 ? '击破夺宝 · 撑过也能学招' : '击破发光朱印 · 熄火消弹';
    else if (this.tether?.stagger) h.data.hudHint = '断钩 · 追打龙首';
    else h.data.hudHint = '打碎龙身朱印 · 消弹破鳞';
  }

  private fight() {
    const {w} = this;
    const {player:p} = w, mark = this.still, pin = this.pinMark;
    if (pin && (pin.bullet.dead || pin.flight!==pin.bullet.flightId || pin.bullet.age>=pin.travel ||
      Math.hypot(p.x-pin.x,p.y-pin.y)>80)) this.pinMark=undefined;
    if (this.phase<=2 && (!p.alive || p.invuln>0 || p.bombT>0 || w.brush.active ||
      Math.hypot(p.x-mark.x,p.y-mark.y)>24)) {
      mark.x=p.x; mark.y=p.y; mark.at=Math.max(mark.at,w.t);
    }
    const warning = this.warning, plunge=this.plunge;
    super.tick(w.dt);
    this.slash();
    if(!plunge && this.plunge>0) w.sfx('rush',{pan:(this.target.x-450)/620});
    this.pose(w.dt);
    this.harbor.tick();
    const swept=this.perch && this.breathing && this.breathing.sweep>=0 && this.breathing.sweep<=1;
    if(swept) {
      const id=this.round*100+this.perch!.volley;
      if(this.breath?.round!==id) { this.breath=new PaperBreath(this,id); this.flare(); }
    } else if(this.move==='fire' && (this.warning||this.active)) {
      if(this.breath?.round!==this.round) {
        this.breath=new PaperBreath(this,this.round);
        if(this.phase<=2) this.flare();
      }
      if(this.breath.stopped) this.head.frame=1;
    }
    this.exposure();
    this.crossScales();
    this.hands();
    if (this.warning && !warning) w.sfx(this.move==='cloud'?'boss:paper_wind':'warning',{vol:.48});
    if ((this.active || this.perch) && this.attackRound!==this.round) {
      this.attackRound = this.round;
      if (this.move!=='tether') w.journal.event('出招 · '+this.head.data.action);
      if (this.move==='bite'||this.move==='cloud'||this.move==='wall') w.sfx('rush');
    }
    this.guidance();
    this.barrage();
  }

  private quiet() {
    const {head:h,w} = this;
    this.enabled = this.shadow = false;
    this.breath=undefined;
    this.pinMark = undefined;
    this.passage = undefined;
    this.unthread();
    this.harbor.cut(this,false);
    this.tether = null;
    this.gripAt = this.reboundAt = 0;
    this.opening = [];
    h.frame = 0;
    h.data.hudHint = undefined;
    for (const p of [h,...this.bodies,this.tail,...this.claws.map(c=>c.part)]) {
      enable(p,false);
      p.data.danger = p.data.warning = false;
      p.data.burnUntil = 0;
      p.data.shotArmor = p.data.sealHp = p.data.relayAt = undefined;
      p.tint = [1,1,1];
      p.glow = 0;
      if (p.parent || p===h) p.alpha = 1;
    }
    if (this.perch) { this.harbor.peaks.release(this.perch.peak); this.perch=null; }
    this.head.data.paperPen=undefined;
    // 未拆掉的爪在收卷后仍随龙游动，保留实际战损。
    if (h.hp>0) w.clearBullets(false);
  }

  override recoil() {
    super.recoil();
    this.expose(1.64,'断钩 · 追龙首');
  }

  private *enter(start:number):Co {
    const {w,head:h,harbor} = this;
    h.stop();
    h.data.action = '破卷而出';
    w.sfx('boss:paper_wind');
    if (start===1) sayLine(w,'M1-PD-IN');
    const begin=w.t, duration=start===1?4.38:2.25;
    let sound=0;
    for (;;) {
      // 在点睛处按笔，离纸后加速。总长和回到战场的最后一弯保持不变。
      const time=clamp((w.t-begin)/duration,0,1);
      const hold=start===1 ? .094*smooth(time/.314)*smooth((.76-time)/.446) : 0;
      const k=this.releaseT=time-hold;
      if (start===1) {
        // 点睛、破卷、擦镜、回旋。先让墨迹蓄住，抬首时实际关节逐节离开纸面。
        const path=clamp((k-.177)/.823,0,1);
        const [a,z,x0,y0,x1,y1,x2,y2,x3,y3]=path<.47
          ? [0,.47,607,427,500,498,326,641,164,483]
          : path<.72 ? [.47,.72,164,483,19,336,96,135,351,149]
          : [.72,1,351,149,578,160,687,343,820,280];
        const q=(path-a)/(z-a), p=1-q;
        const cubic=(x:number,y:number,l:number,m:number)=>p*p*p*x+3*p*p*q*y+3*p*q*q*l+q*q*q*m;
        const slope=(x:number,y:number,l:number,m:number)=>p*p*(y-x)+2*p*q*(l-y)+q*q*(m-l);
        h.x=cubic(x0,x1,x2,x3); h.y=cubic(y0,y1,y2,y3);
        h.angle=Math.atan2(slope(y0,y1,y2,y3),slope(x0,x1,x2,x3))-PI/2;
        if(!sound && k>=.094) { sound++; w.sfx('brush_start',{pan:.29,vol:.82}); }
        if(sound===1 && k>=.119) { sound++; w.sfx('seal',{vol:.56}); }
        if(sound===2 && k>=.196) { sound++; w.sfx('boss:paper_roar',{pan:.12}); }
      } else {
        const a=k*PI;
        h.x=-190+1010*k;
        h.y=280+151*Math.sin(a);
        h.angle=Math.atan2(151*PI*Math.cos(a),1010)-PI/2;
      }
      this.pose(w.dt);
      harbor.tick();
      if (k>=1) break;
      yield;
    }
  }

  shed?:{at:number;x:number;y:number;side:number};

  loosen() {
    const {w,head:h}=this;
    const side=h.x>450 ? -1 : 1;
    this.shed={at:w.t,x:h.x,y:h.y,side};
    // 破令自带撕卷与接人声，换招时把这一声放轻。
    w.sfx('boss:paper_fold',{vol:1,pan:(h.x-450)/590});
    w.fx.impulse(side*2,4);
    for(const [i,p] of [h,...this.bodies].entries()) p.data.relayAt=w.t+i*.065;
  }

  private *settle():Co {
    // 既有阶段切换会等待 1.2 秒。利用这段时间收招盘身，尾巴仍跟随头部。
    const {w,head:h} = this;
    while (this.burning<0) {
      if (!this.enabled && this.phase>0) {
        const shed=this.shed;
        if(shed) {
          const k=smooth((w.t-shed.at)/1.2);
          const lift=Math.sin(PI*Math.sqrt(k));
          const side=shed.side;
          h.x=shed.x+(450-side*139-shed.x)*k+side*102*lift;
          h.y=shed.y+(268-shed.y)*k-(w.brush.reducedMotion?35:119)*lift;
          h.angle+=angleDiff(h.angle,-side*(lift*.87-.22*k))*Math.min(1,7*w.dt);
        }
        this.pose(w.dt);
        this.harbor.tick();
      }
      yield;
    }
  }

  private *phaseFight(phase:number):Co {
    const {w,head:h} = this;
    // 钩船会改变出击爪的血量上限，须在它选爪之前记录前一招留下的损伤。
    w.chapterPath.paper = {
      durability:this.harbor.durability, tint:[...this.harbor.ship.tint],
      clawHp:this.claws.map(a=>a.fallen===Infinity ? a.part.hp : 0),
    };
    this.shed=undefined;
    this.begin(phase);
    this.attackRound = -1;
    this.openedAt = -10;
    this.phaseAt = w.t;
    this.exposedUntil = 0;
    this.still = {x:w.player.x,y:w.player.y,at:w.t};
    this.nextSpiral = w.t+.72;
    this.nextFan = w.t+1.2;
    h.data.phaseIndex = phase;
    if (phase===2) {
      // 钩船震响时接回断桥的管弦声，展卷后退到丝弦，留出听落印的空间。
      w.music('raid', .62);
      // 第一帧就确定出击爪，避免上个动作收尾的雷先伤龙身又反噬一次。
      this.harbor.nextHook = w.t;
      for (const a of this.claws) a.part.data.paperOwner = h;
    }
    if (phase===3) {
      w.music('raid', .8);
    }
    if (phase===4) {
      w.music('ashes', .48);
      w.sfx('boss:paper_open');
    }
    try {
      for (;;) {
        this.fight();
        yield;
      }
    } finally {
      this.quiet();
    }
  }

  private *burn():Co {
    const {w,head:h,harbor} = this;
    h.data.action = '纸身烧尽';
    h.hp = 0;
    w.sfx('boss:paper_burn');
    const begin = {x:h.x,y:h.y,angle:h.angle};
    const shipStart={x:harbor.ship.x,y:harbor.ship.y};
    const parts = [this.tail,...this.bodies.slice().reverse(),h];
    let last = 0;
    for (;;) {
      const age = w.t-this.burning;
      const k = smooth(age/1.35);
      h.x = begin.x+(450-begin.x)*k;
      const bow=Math.sin(PI*smooth((age-.93)/1.19));
      h.y = begin.y+(302-begin.y)*k+bow*54;
      h.angle = begin.angle+angleDiff(begin.angle,0)*k+bow*.53;
      this.pose(w.dt);
      // 先让被救下的云梭从侧面穿出峡谷，空出江心给最后一折纸。
      const depart=smooth(age/2.22);
      harbor.ship.x=shipStart.x+(shipStart.x<450?-155:155)*Math.sin(PI*depart);
      harbor.ship.y=shipStart.y-(shipStart.y+139)*depart;
      harbor.ship.angle=(shipStart.x<450?-1:1)*.31*Math.sin(PI*2*depart);
      for (const [i,p] of parts.entries()) {
        const t = clamp((age-i*.176)/(p===h ? .49 : .39),0,1);
        if (t===0) continue;
        p.glow = 1.6*t;
        p.tint = [1+1.4*t,1-.38*t,1-.8*t];
        p.alpha = 1-smooth((t-.6)/.4);
        p.data.curl = t;
        if (t>=1 && i===last) {
          last++;
          w.fx.burst(p.x,p.y,p===h?34:7,143,[1.91,.96,.21]);
          if (p===h) {
            w.sfx('boss:paper_gift');
            w.fx.impulse(0,3);
          }
        }
      }
      if(age>=3.81 && last===parts.length) {
        ++last;
        w.sfx('move:paper_decoy',{vol:.81,pan:(w.player.x-450)/630});
        w.fx.burst(w.player.x-39,w.player.y+45,15,110,[1.9,1.32,.41],.45);
      }
      if (age>=4.27) break;
      yield;
    }
  }

  // 火尽时收卷返巡。逆着来路仰头钻回云中，尾节沿真实关节跟上，留住未打掉的血量。
  private *withdraw():Co {
    const {w,head:h,harbor} = this;
    const {x,y} = h, side = x<450 ? 1 : -1;
    const parts = [h,...this.bodies,this.tail];
    h.data.action = '收卷返巡';
    w.sfx('boss:paper_wind',{vol:.72});
    w.say('纸龙','平静','朱印淡了。明早再来巡桥。',2.4);
    for (;;) {
      const age = w.t-this.burning;
      const k = smooth(age/2.15);
      const arc = w.brush.reducedMotion ? .25 : 1;
      h.x = x+(450-x)*k+side*Math.sin(k*PI)*214*arc;
      h.y = y+57*arc*Math.sin(Math.PI*clamp(age/.8,0,1))-(y+150)*smooth((age-.29)/1.78);
      h.angle += angleDiff(h.angle,PI-side*.65*Math.cos(k*PI))*Math.min(1,w.dt*5);
      this.pose(w.dt);
      for (let i=0;i<parts.length;i++) {
        const p = parts[i], out = age-i*.056;
        p.glow = 0;
        p.frame = 0;
        const shade = smooth(out/.43);
        p.tint = [1-.55*shade,1-.38*shade,1-.29*shade];
        p.alpha = 1-smooth((out-.78)/.84);
      }
      harbor.ship.y -= w.dt*(64+130*k);
      if (age>=2.27) break;
      yield;
    }
  }

  *play():Co {
    const {head:h,w} = this;
    const start = h.data.startPhase ?? 1;
    h.data.phaseResults = [];
    const saved = start>1 ? w.chapterPath.paper : undefined;
    if (saved) {
      this.harbor.durability = saved.durability;
      this.harbor.ship.tint = [...saved.tint];
    }
    for (const [i,a] of this.claws.entries()) {
      if (saved) a.part.hp = saved.clawHp[i];
      if (a.part.hp>0) continue;
      a.fallen = w.t-2;
      a.part.parent = null;
      a.part.alpha = 0;
    }
    try {
      yield* this.enter(start);
      h.run(this.settle());
      for (let n=start;n<=4;n++) {
        if (n===1) sayLine(w,'M1-PD-ROLL');
        if (n===2) {
          const pilot = this.harbor.ship.data.crew[0];
          const practice = w.testOptions?.checkpoint==='SERPENT';
          if (!practice && pilot>0) w.say('墨鸢','着急',CREW_ROLES[pilot]+'驾云梭去接人了，快帮他解开锁链！',3);
          else hailCloudShip(w,practice);
        }
        const broken = yield* w.phase(h,{
          name:'纸龙 · '+PAPER_PHASES[n-1], hp:[1560,1690,2450,2080][n-1],time:[54,63,60,72][n-1],
        },()=>this.phaseFight(n));
        h.data.phaseResults.push({phase:n,broken});
        if (n===3) w.chapterPath.cloudShip = { armor:this.harbor.durability, release:broken ? 'free' : 'delayed' };
        if (n===4) h.data.bossResult = broken ? 'broken' : 'survived';
      }
      // 保留录制脚本读取的离场时钟和结算入口，两条路线由实际末段结果区分。
      this.burning = w.t;
      h.data.paperBurned = true;
      if (w.chapterPath.cloudShip) w.chapterPath.cloudShip.armor = this.harbor.durability;
      if (h.data.bossResult==='broken') yield* this.burn();
      else yield* this.withdraw();
    } finally {
      h.data.cue = h.data.paperPen = h.data.paperCastTarget = undefined;
      this.harbor.dispose();
      for (const c of h.children) w.remove(c);
    }
  }
}

export const Serpent:EnemyDef = {
  name:'纸龙',sprite:'pd-head',hp:1,score:30000,drops:['p','bomb'],noCollide:true,
  hits:[[0,51,43]],boss:{name:'纸龙',phases:4},
  *ai(e,g) { yield* new PaperBattle(g as World,e).play(); },
};

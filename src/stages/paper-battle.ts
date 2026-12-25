// 画卷纸龙。挂件共享龙头的阶段血量，纸爪、封条和大印可单独拆除。
import { chant, shout } from './shouts';
import { clamp, angleDiff, segDist2 } from '../core/math';
import type { DamageSource } from '../types';
import type { Enemy, EnemyDef } from '../game/enemy';
import type { World } from '../game/world';
import type { Co } from '../game/api';
import type { Bullet, BulletStyle } from '../game/bullets';
import { lineSeconds, sayLine } from './dialogue1';
import { PaperPearl } from './paper-pearl';
import { PaperMotion } from './paper-motion';
import { paperSpine, type PaperSpine } from './paper-spine';
import { PaperHarbor, crossesChain } from './paper-harbor';
import type { Peak } from './paper-peaks';

export const PAPER_PHASES = ['守关', '夺船', '盘柱', '失控'] as const;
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

/** 画里那颗巨大的龙头：位置、放大倍数，和它空着的两只眼。 */
const ASLEEP = {x:450,y:560,zoom:3};
export const EYES = [{x:361,y:541},{x:540,y:541}];
/** 醒来后飞过的路，[秒, x, y]。先压到镜头前，再绕着玩家盘旋，远近从巨头一路收到战斗里的大小。 */
const RISE = [[1.45,450,560],[2,452,640],[2.6,330,770],[3.2,150,640],[3.75,150,400],[4.4,370,240],[5.1,650,290],
  [5.8,760,500],[6.4,600,660],[7,370,590],[7.6,220,400],[8.3,390,265],[9,640,300],[9.7,740,470],[10.4,590,590],[11.1,380,500],[11.8,300,330]];

export class PaperBattle extends PaperMotion {
  readonly spine:PaperSpine = {path:[],p:[],q:[],len:[],fin:0,last:0,ang:[],av:[],beat:0,amp:0};
  readonly claws:Claw[];
  readonly harbor:PaperHarbor;
  readonly pearl = new PaperPearl(this);
  private nextSpiral = 0;
  private nextFan = 0;
  private nextNeedle = 0;
  private spiralStep = 0;
  private attackRound = -1;
  private hitFrame = -1;
  private high = {ink:0, blue:0, companion:0};
  private nextBurn = 0;
  private phaseAt = 0;
  private exposedUntil = 0;
  get exposed() { return this.w.t < this.exposedUntil; }

  // 断了钩索或腕绳，趁龙首亮金时追击。已有破口可续，但不叠倍率。
  private expose(seconds:number, action:string) {
    const {head:h,w} = this;
    if (!this.exposed) {
      w.journal.event(action);
      w.fx.burst(h.x,h.y,9,156,[2,1.42,.36],.36);
    }
    this.exposedUntil = Math.max(this.exposedUntil,w.t+seconds);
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
  /** 长卷摊开了多少。 */
  unroll = 0;
  /** 等玩家点睛的时刻，负数是还没轮到。 */
  askAt = -1;
  /** 点睛以后过了几秒，-1 是还在画里睡着。直达后面几段时它早就醒了。 */
  woke = 99;
  /** 点的是哪只眼。 */
  dotted = 0;
  /** 离镜头多近，1 是战斗里的大小。 */
  loom = 1;
  /** 打完了，它认出了人。 */
  calm = false;
  burning = -1;

  constructor(w:World, h:Enemy) {
    const harbor = new PaperHarbor(w);
    const bodies = Array.from({length:10},()=>w.attach(h,part('pd-body'),[0,0],{followRot:false})).reverse();
    super(w,h,bodies,w.attach(bodies[9],{...part('pd-tail'),hits:[[0,-28,42],[0,8,46],[0,40,36]]},'tail'));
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
  // 返回这一击自己扣的血。途中打爆珠子、压塌石柱另记作反制，不能再算到子弹头上。
  private hurt(p:Enemy,amount:number,source:DamageSource,x:number,y:number):number {
    const {w,head:h} = this;
    if (!this.enabled || this.shadow || h.hp<=0) return 0;
    if (this.hitFrame!==w.frameNo) {
      this.hitFrame = w.frameNo;
      this.high.ink = this.high.blue = this.high.companion = 0;
    }
    // 盘在峰上时，打在龙身上的力也压进脚下的石头。
    const {perch}=this;
    if (perch && perch.state!=='fall' && this.harbor.peaks.wear(perch.peak,amount*.22,x)) this.topple(perch.peak);
    // 火团绕到龙头背后时，对准了照样打得到。
    this.pearl.press(p===h ? -9 : this.bodies.indexOf(p),amount,x);
    // 迎着珠子扑下来时，正面的火力能把它顶住。
    if (p===h && this.drive?.kind==='chase') this.shove = Math.min(1.5,this.shove+amount*.045);
    // 纸鳞处处能打，头上更疼。自己打出来的破洞一直是弱点，它缓不过来时全身都软。
    const soft = this.stunned;
    if (p===h) amount *= soft ? 1.6 : this.exposed ? 1.24 : h.frame===2 ? 1 : this.tether ? .31 : .5;
    else amount *= p.data.tearAt!==undefined ? soft ? 1.2 : .8 : soft ? .62 : .27;
    if (source==='ink' || source==='blue' || source==='companion') {
      const high = this.high[source];
      this.high[source] = Math.max(high,amount);
      amount -= high;
    }
    if (amount<=0) return 0;
    const before = h.hp;
    this.strikeDragon(amount);
    const paid = before-h.hp;
    if (p!==h) p.hp = h.hp;
    if (source==='red' && w.t>=this.nextBurn) {
      this.nextBurn = w.t+.1;
      p.data.burnUntil = w.t+1.6;
      w.fx.burst(x,y,4,81,[1.9,.68,.18],.32);
    }
    return paid;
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

  private shove = 0;
  /** 尾梢这一下扫过的面，画挥痕用。x、y 是尾尖，ix、iy 是尾根。 */
  readonly smear:{x:number;y:number;ix:number;iy:number;t:number}[] = [];
  private trail?:{x:number;y:number}[];

  /** 抽尾巴。一帧能走上百像素，按扫过的面逐段判，不会从石柱或机体上跳过去。 */
  private lash() {
    const {w,bodies,harbor:{peaks}} = this, p = w.player;
    const parts = [this.tail,bodies[9],bodies[8],bodies[7],bodies[6],bodies[5],bodies[4]];
    const now = parts.map((e,i)=>{ const q = e.local(0,i?0:34); return {x:q.x,y:q.y}; });
    if (!this.trail) {
      this.smear.length = 0;
      w.sfx('boss:paper_swift',{pan:(this.tail.x-450)/620});
      w.sfx('rush',{vol:.9,pan:(this.tail.x-450)/620});
      w.fx.impulse(-this.dir*7,-3);
    }
    const was = this.trail ?? now, {o} = this.tailPivot(), cover = peaks.onLine(o.x,o.y,p.x,p.y);
    this.trail = now;
    this.smear.push({x:now[0].x,y:now[0].y,ix:now[4].x,iy:now[4].y,t:w.t});
    const steps = Math.max(1,Math.ceil(Math.hypot(now[0].x-was[0].x,now[0].y-was[0].y)/30));
    for (let n=1;n<=steps;n++) {
      const at = now.map((q,i)=>({x:was[i].x+(q.x-was[i].x)*n/steps,y:was[i].y+(q.y-was[i].y)*n/steps}));
      for (let i=0;i<3;i++) {
        const peak = peaks.touch(at[i].x,at[i].y,i?36:60);
        if (!peak) continue;
        // 第三段起，它瞄好的那根会被整根抽飞，砸向玩家这一刻的位置。
        if (peak!==cover && peak===this.ammo) {
          this.ammo = undefined;
          peaks.fling(peak,p.x,p.y);
          w.journal.event('抽飞石柱');
          w.moves.hitstop(.05);
          w.fx.shake(.35);
          w.sfx('boss_part',{vol:.8,pan:(peak.x-450)/620});
          continue;
        }
        peaks.shatter(peak,at[i].x);
        // 只有替玩家挡着的那根柱子拦得住尾巴，蹭到别的直接扫碎，尾巴继续往下抽。
        if (peak!==cover) { w.fx.impulse(this.dir*9,3); w.fx.shake(.16); continue; }
        for (let j=0;j<this.spine.av.length;j++) this.spine.av[j] *= -.3;
        w.journal.event('甩尾撞柱');
        this.slam(peak.x,peak.y,.75);
        return;
      }
      for (let i=1;i<at.length;i++) if (p.alive && segDist2(p.x,p.y,at[i-1].x,at[i-1].y,at[i].x,at[i].y)<(i===1?34:27)**2) {
        w.sweepHit(parts[i-1],p.x,p.y,24);
        break;
      }
    }
    if (!this.swept()) return;
    for (let j=0;j<this.spine.av.length;j++) this.spine.av[j] *= .3;
    this.slam(now[0].x,now[0].y,1);
    // 失控以后，砸下去的地方溅出一圈火星。
    if (this.phase===4) for (let i=0;i<14;i++)
      this.shoot(clamp(now[0].x,40,860),clamp(now[0].y,60,1000),i*PI/7,i%2?70:112,{shape:'star',color:'amber',size:10});
  }

  /** 尾巴抽实了：全场顿一下，镜头顺着甩的方向猛偏，水雾炸开。 */
  private slam(x:number, y:number, power:number) {
    const {w} = this, pan = (x-450)/620;
    x = clamp(x,30,870); y = clamp(y,40,1160);
    this.limp = true;
    w.moves.hitstop(.085*power);
    w.fx.shake(.55*power);
    w.fx.impulse(this.dir*24*power,9);
    w.fx.shockwave(x,y,300*power,13,.5);
    w.fx.push(x,y,this.dir*900,120,150);
    w.fx.ink(x,y,120*power,.7);
    w.fx.burst(x,y,46,620,[.82,.95,.92],.75);
    w.fx.burst(x+this.dir*40,y,18,340,[1.5,.95,.4],.55);
    w.sfx('explode_m',{vol:.9*power,pan});
    w.sfx('boss_part',{vol:.8*power,pan});
  }

  private exposure() {
    const {w,head:h,phase,bodies} = this;
    const jaw = this.active && (this.move==='bite'||this.move==='cloud');
    const sweep = this.active && this.move==='tail' && !this.limp;
    const wall = this.active && this.move==='wall';
    const armed = !this.shadow;
    enable(h,armed);
    h.def.noCollide = !(jaw || wall);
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
    h.glow = 0;
    if (this.stunned && armed) h.tint = [1.25,.94,.86];
    else if (this.exposed && armed) {
      h.glow = .6+.24*Math.sin(w.t*14);
      h.tint = [1.47,1.14,.84];
    } else if (armed && phase<=3 && h.frame!==2) h.tint = [.72,.86,1];
    // 横拦时整条身子都伤人，甩尾时只有后半截。没有哪一节会凭空变透明。
    bodies.forEach((b,i)=>{
      const danger = armed && (wall || sweep && i>=4);
      b.data.danger = danger;
      b.contact = sweep ? 'sweep' : 'scales';
      b.frame = 0;
      b.glow = 0;
      enable(b,armed);
      b.def.noCollide = !danger;
      if (wall) this.harbor.crash(b.x,b.y,36);
    });
    enable(this.tail,armed);
    this.tail.def.noCollide = !sweep;
    if (sweep) this.lash(); else this.trail = undefined;
    if (wall) this.harbor.crash(h.x,h.y,65);
    if (jaw && (this.pounce?.fly ?? 0)>.1) {
      const at = h.anchor('mouth');
      // 起飞的地方就挨着山不算，得是扑到半路迎面撞上。
      if (Math.hypot(at.x-this.launch.x,at.y-this.launch.y)>150) {
        const peak = this.harbor.crash(at.x,at.y,18);
        if (peak) this.ram(peak);
      }
    }
  }

  /** 扑过头，一头扎进山里。 */
  private ram(peak:Peak) {
    const {w,head:h} = this;
    this.force('stuck',2.7);
    this.strikeDragon(120,'counter');
    this.harbor.release();
    h.flash = .7;
    w.journal.event('扑空撞柱');
    w.clearBullets(true);
    w.fx.impulse(0,16);
    w.fx.shake(.5);
    w.fx.shockwave(peak.x,peak.y,240,10,.5);
    w.sfx('boss_part');
    w.sfx('boss:paper_roar',{pan:(h.x-450)/600,vol:.7});
  }

  // ------------------------------------------------------------ 龙珠

  /** 肚里的火被打爆，或者摔下来把珠子呛了出来。torn 是被撕开的那一节。 */
  spilled(torn:number) {
    const {w,head:h,pearl} = this;
    if (torn>=0) {
      this.bodies[torn].data.tearAt = w.t;
      for (let i=0;i<=torn;i++) this.bodies[i].data.relayAt = w.t+.044*(torn-i);
      if (this.perch) this.harbor.peaks.release(this.perch.peak);
      h.data.perchPen = undefined;
      this.strikeDragon(190,'counter');
      this.force('reel');
      w.journal.event('打爆肚火');
    } else w.journal.event('摔出龙珠');
    this.harbor.release();
    this.shove = 0;
    h.flash = .7;
    w.clearBullets(true);
    w.sfx('boss:paper_cut',{pan:(pearl.x-450)/620});
    w.sfx('boss:paper_roar',{pan:(h.x-450)/600});
    w.fx.explosion(pearl.x,pearl.y,'l');
    w.fx.shockwave(pearl.x,pearl.y,260,9,.5);
    w.fx.burst(pearl.x,pearl.y,34,300,[2.1,1.1,.25],.8);
    w.fx.shake(.4);
    // 珠子一出来，锣鼓就催着两边去抢。
    if (h.hp>0) w.sfx('boss:paper_chase',{pan:(pearl.x-450)/900});
  }

  /** 玩家抢到：珠子里的火替朱雀放一次大招，不耗泼墨。 */
  seized() {
    const {w,pearl} = this, p = w.player;
    if (w.brush.active) w.brush.interrupt();
    this.force('reel');
    this.strikeDragon(130,'counter');
    w.journal.event('夺珠');
    w.mantra.start();
    const cast = w.mantra.cast;
    if (cast) { cast.power *= 1.5; cast.guided ??= this.head; }
    p.invuln = Math.max(p.invuln,3.6);
    w.fx.impulse(0,-18);
    w.fx.shockwave(pearl.x,pearl.y,300,10,.5);
    w.fx.burst(pearl.x,pearl.y,40,340,[2.2,1.5,.4],.7);
    w.clearBullets(true);
    this.unleashed++;
  }
  /** 双方各抢到几次，回归脚本读它。 */
  unleashed = 0;
  gulped = 0;

  /** 纸龙抢到：一口吞回去，马上就喷。 */
  swallowed() {
    this.gulped++;
    this.w.journal.event('珠子被吞');
    this.w.sfx('boss:paper_grab',{pan:(this.head.x-450)/620});
    this.w.fx.burst(this.head.x,this.head.y,24,220,[2,.7,.15],.5);
    this.roar();
  }

  /** 红绳把珠子拽回来了，接着打。 */
  reclaimed() {
    this.head.data.relayAt = this.w.t;
    this.w.sfx('boss:paper_hook',{vol:.5});
    if (this.enabled && this.drive) this.start();
  }

  roar() {
    const {perch} = this;
    if (perch && perch.state!=='fall') this.leap(perch.peak);
    this.start('roar');
  }

  /** 吸气走到几成、火喷没喷出来。 */
  get inferno() {
    if (!this.enabled || this.move!=='roar' || this.age<this.wind || this.tired) return null;
    return {load:clamp((this.age-this.wind)/this.warn,0,1),blast:this.active};
  }

  /** 喷完火以后身上的余热，1 到 0。 */
  get cooling() {
    return this.enabled && this.tired ? 1-smooth((this.age-this.wind-this.warn-this.strike)/1.9) : 0;
  }

  private scorched = -1;
  private chantRound = -1;
  private chantAt = -Infinity;
  private breath?: (t:number)=>void;
  private regrown = -1;
  private quaked = -1;
  private blaze() {
    const {w,harbor:{peaks}} = this, fire = this.inferno, m = this.head.anchor('mouth');
    if (this.move==='roar' && this.quaked!==this.round) {
      this.quaked = this.round;
      peaks.quake(this.launch.y+155,w.player.x,this.phase===4?1:2);
      w.sfx('boss:paper_roar',{pan:(this.head.x-450)/600});
    }
    // 炉膛越烧越旺，火星从鳞缝里往外迸。喷完以后嘴角和破洞冒烟。
    if (fire && w.frameNo%(fire.blast?2:3)===0) {
      const i = Math.floor(w.rng.next()*10), p = this.bodies[i], lit = fire.blast || fire.load*13.5>10-i;
      if (lit && p.y>30) w.fx.burst(p.x,p.y,fire.blast?4:3,fire.blast?260:150,[2.1,.85,.16],.55);
      if (!fire.blast && w.frameNo%12===0) w.fx.shake(.05+.1*fire.load);
    }
    if (this.cooling>0 && w.frameNo%6===0) {
      const holes = this.bodies.filter(b=>b.data.tearAt!==undefined), at = [m,...holes][Math.floor(w.rng.next()*(holes.length+1))];
      w.fx.burst(at.x,at.y,3,70,[.16,.15,.17],1.1);
    }
    // 「龙火」跟着吸气喊，重字「焚江」落在开喷那一刻。
    if (fire && this.chantRound!==this.round) {
      this.chantRound = this.round;
      this.breath = w.t-this.chantAt<24 ? undefined : chant(w,'long-fire',this.warn);
      if (this.breath) this.chantAt = w.t;
    }
    if (fire) this.breath?.(this.age-this.wind);
    if (fire?.blast) {
      if (this.scorched!==this.round) {
        this.scorched = this.round;
        w.clearBullets(false);
        w.sfx('boss:fire_breath');
        w.fx.impulse(0,14);
        const cover = peaks.shelters(m.y);
        for (const k of peaks.list) if (k.brokenAt===Infinity) {
          // 替人挡着的这几根越烧越裂。贴在嘴边的挡不住，当场轰碎，不然它会替整条江把火挡掉。
          if (cover.includes(k)) peaks.wear(k,k.hp*.72);
          else if (k.y<=m.y+165) peaks.shatter(k,m.x);
        }
      }
      // 火快停的时候，全场石柱由近到远一根根塌掉。
      if (this.progress>.93) for (const k of peaks.list) k.razeAt ??= w.t+Math.hypot(k.x-m.x,k.y-m.y)/2400;
      if (w.frameNo%5===0) w.fx.shake(.16);
      for (const k of peaks.list) if (k.brokenAt===Infinity && w.frameNo%4===0) {
        const d = Math.hypot(k.x-m.x,k.y-m.y)||1;
        w.fx.burst(k.x-(k.x-m.x)/d*k.rx*.8,k.y-(k.y-m.y)/d*k.ry*.8,3,240,[2,.9,.2],.35);
      }
      // 整条江都是火，只有山背后没有。
      const p = w.player;
      if (p.alive && this.progress>.07 && this.progress<.92 && p.y>m.y-10 && !peaks.onLine(m.x,m.y,p.x,p.y)) p.onFatalHit();
    }
    // 江面空一会儿，让人看清楚都没了，再顶起新的一批。
    if (this.tired && this.regrown!==this.round && this.age>this.wind+this.warn+this.strike+1.3) {
      this.regrown = this.round;
      peaks.regrow(this.head.x,this.phase===4?2:3);
    }
    peaks.want = this.move==='roar' || this.perch?.state==='hold' ? 14 : this.perch || this.pearl.state==='loose' ? 34 : 56;
  }

  /** 云梭这会儿该去哪。它躲在哪座山后面，玩家也看得见。 */
  private berth() {
    const {harbor:{peaks,ship},pearl} = this;
    if (this.move==='roar' && !this.tired) {
      const m = {x:this.launch.x,y:this.launch.y+80};
      const k = peaks.shelters(m.y).sort((a,b)=>Math.abs(a.x-ship.x)-Math.abs(b.x-ship.x))[0];
      if (!k) return;
      const d = Math.hypot(k.x-m.x,k.y-m.y)||1;
      return {x:k.x+(k.x-m.x)/d*(k.rx+46),y:Math.min(1120,k.y+(k.y-m.y)/d*(k.ry+40))};
    }
    if (pearl.state==='loose') return {x:clamp(pearl.x,110,790),y:clamp(pearl.y+250,700,1080)};
  }

  /** 珠子掉在外头：先疼得打滚，缓过来就去抢。 */
  private pursue() {
    const {w,pearl,drive} = this;
    if (pearl.state!=='loose') return;
    if (drive?.kind!=='chase') {
      if (pearl.age<(this.perch ? 2.1 : 1.45)) return;
      this.force('chase');
    }
    this.shove = Math.max(0,this.shove-w.dt*1.5);
    const d = this.drive!;
    d.x = pearl.x; d.y = pearl.y;
    d.speed = [0,255,300,350,400][this.phase]*(.8+.2*w.difficulty.aggression)*(1-this.shove);
    if (this.shove>.7 && w.frameNo%5===0) w.fx.burst(this.head.x,this.head.y+50,3,190,[2,1.3,.5],.3);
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

  /** 扑下来前那一小会儿，引绳绷直了才割得断。 */
  get taut() { return this.move==='claw' && this.warning && (this.age-this.wind)/this.warn>.55; }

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
    w.brush.landed();
    if (!this.taut) {
      // 绳子还松着，刀口打滑。
      w.fx.burst(line[12],line[13],6,90,[.9,.8,.7],.3);
      w.sfx('boss:paper_fold',{vol:.6});
      return;
    }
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
    if (ready && w.t>=harbor.nextHook && !harbor.chain && !harbor.captive && !this.shadow && !this.tether &&
        !this.drive && !this.perch && this.move!=='roar' && this.pearl.state==='home') {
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

  private shoot(x:number,y:number,a:number,speed:number,style:BulletStyle) {
    const {w,harbor} = this;
    if (x<22||x>878||y<55||y>1140||w.bulletCount()>=Math.round(96*w.difficulty.count)) return;
    // 长身会穿过整个战场。贴身穿过时不在玩家判定心上生弹。
    if (Math.hypot(w.player.x-x,w.player.y-y)<Math.max(105,speed*.62)) return;
    w.shoot(x,y,a,speed,{life:5.7,...style,update:harbor.block});
  }

  private barrage() {
    const {w,phase,head:h,move,harbor} = this;
    // 争珠和喷火的时候不撒弹，场上只有一件要紧事。
    if (this.shadow||this.stunned||this.drive||move==='roar'||w.t-this.phaseAt<.72) return;
    if (this.gripAt && !this.reboundAt && move==='claw') return;
    const now = w.t, ship = harbor.ship;
    // 一层层往上加：守关只有扇弹，养火时换成旋弹；夺船两种一起来；盘柱多了瞄人的直针；失控后甩尾也撒火星。
    const nursing = this.pearl.state==='belly' || !!this.tether, rate = w.difficulty.count;
    if ((nursing || phase>=2) && (!this.active || phase>=3) && now>=this.nextSpiral) {
      this.nextSpiral = now+[0,.33,.27,.22,.17][phase]*(nursing ? 1 : 1.5)/rate;
      const n = this.spiralStep++, b = this.bodies[n%10];
      if (b.y<900) for (const side of phase>=3 ? [0,PI*2/3,PI*4/3] : [0,PI])
        this.shoot(b.x,b.y,n*.57+side,104+phase*15,{shape:'rice',color:n%2?'gold':'amber',size:10,angVel:.38});
    }
    if ((!nursing || phase>=2) && !this.active && now>=this.nextFan) {
      const m = h.anchor('mouth');
      const a = w.aim(m.x,m.y);
      this.nextFan = now+[0,2.4,2.1,1.8,1.45][phase]/w.difficulty.aggression;
      const gap = this.round%3-1;
      const n = Math.round(2+phase+2*w.difficulty.intelligence);
      for (let i=-n;i<=n;i++) if (Math.abs(i-gap)>1)
        this.shoot(m.x,m.y,a+i*.135,138+phase*22,{shape:'flame',color:'amber',size:13});
    }
    if (phase>=3 && now>=this.nextNeedle) {
      this.nextNeedle = now+(phase===4 ? 1.15 : 1.6)/w.difficulty.aggression;
      const b = this.bodies[2+this.spiralStep%6];
      if (b.y<800) for (const i of phase===4 ? [-1,0,1] : [0,1])
        this.shoot(b.x,b.y,w.aim(b.x,b.y)+i*.09,235+20*(phase-3),{shape:'needle',color:'red',size:12});
    }
    // 云梭船身厚，碰上来的符纸都被它挡掉。
    if (!harbor.captive && w.frameNo%5===0)
      for (const b of w.bullets.list) if (!b.dead && !b.hard && Math.hypot(b.x-ship.x,b.y-ship.y)<46) b.dead = true;
  }

  protected override get current() { return this.harbor.peaks.speed; }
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
    this.harbor.peaks.hold(peak,105,(amount,x,y)=>{
      peak.hitAt=w.t; peak.hitX=x; peak.hitY=y;
      w.fx.burst(x,y,2,110,[1.1,.9,.5],.3);
      // 正对着火团打，前面隔着柱子也透得过去。
      this.pearl.press(-9,amount,x);
      if (this.harbor.peaks.wear(peak,amount,x)) this.topple(peak);
    });
    this.head.data.perchPen=(left:boolean)=>[clamp(peak.x+(left?-185:185),12,888),peak.y+48];
  }

  // 盘紧的一瞬石屑往下掉，柱子晃一下，裂口跟着张开。
  protected override gripped(peak:Peak) {
    const {w}=this;
    peak.hitAt=w.t; peak.hitX=peak.x; peak.hitY=peak.y;
    this.harbor.peaks.wear(peak,peak.maxHp*.12);
    w.sfx('boss:paper_grab',{pan:(peak.x-450)/600});
    w.fx.impulse(0,6);
    // 手边没有能甩的，就从江底震出一根。
    if (!this.harbor.peaks.list.some(k=>k.brokenAt===Infinity && !k.held && k.y>330 && k.y<930)) this.harbor.peaks.sprout(peak.x<450?675:225,760);
    for(const side of [-1,1]) for(let i=0;i<3;i++)
      w.fx.burst(peak.x+side*peak.rx*.9,peak.y-60+i*70,6,130,[.95,.86,.7],.7);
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
    w.brush.landed();
    peak.hitAt=w.t; peak.hitX=peak.x; peak.hitY=peak.y+40;
    w.sfx('boss:paper_cut');
    w.fx.impulse(right-left>0?5:-5,2);
    w.fx.burst(peak.x,peak.y+30,24,260,[1.9,1.3,.5],.6);
    if (this.harbor.peaks.wear(peak,peak.maxHp*.52,left<peak.x-60?peak.x-1:peak.x+1)) this.topple(peak);
  }

  // 键盘和手柄起笔就落在离自己最近的石柱上，推方向键就能甩。其他更要紧的目标优先。
  private reachPillar() {
    const {w,head:h,harbor:{peaks}} = this, p = w.player;
    const near = peaks.list.filter(k=>k.brokenAt===Infinity && !k.held && k.y>330 && k.y<1050 && peaks.grown(k)===1)
      .sort((a,b)=>Math.hypot(a.x-p.x,a.y-p.y)-Math.hypot(b.x-p.x,b.y-p.y))[0];
    this.handy = this.pearl.state==='loose' || this.move==='roar' && !this.tired ? undefined : near;
    h.data.pillarPen = this.handy && (()=>[clamp(this.handy!.x,12,888),this.handy!.y]);
  }
  /** 手边最近、能甩的那根。 */
  handy?:Peak;

  private topple(peak:Peak) {
    const {w,head:h}=this;
    this.strikeDragon(150,'counter');
    this.pearl.spill(false);
    this.exposedUntil = w.t+3.9;
    w.journal.event('断峰');
    h.data.perchPen=undefined;
    h.flash=.6;
    w.clearBullets(true);
    w.sfx('boss:paper_roar',{pan:(peak.x-450)/600});
    w.fx.shake(.45);
    w.player.ink=Math.min(1,w.player.ink+.2);
  }

  protected override leap(peak:Peak) {
    this.head.data.perchPen=undefined;
    this.harbor.peaks.shatter(peak);
    this.w.sfx('rush',{pan:(peak.x-450)/600});
  }

  /** 这一笔划过了哪根石柱，会甩到龙的哪一截。松手前后用同一个算法，看到的就是打到的。 */
  pick(pts:readonly number[]) {
    const {harbor:{peaks,chain},pearl,head:h} = this;
    // 抢珠、断链时笔另有用处；龙吸气时柱子要留着躲。
    if (!this.enabled || pts.length<6 || pearl.state==='loose' || this.move==='roar' && !this.tired) return;
    if (chain?.hooked && chain.cut===Infinity && crossesChain(pts,chain.line)) return;
    const n = pts.length, dx = pts[n-2]-pts[0], dy = pts[n-1]-pts[1];
    if (Math.hypot(dx,dy)<60) return;
    let peak:Peak|undefined;
    for (let i=2;i<n && !peak;i+=2) peak = peaks.onLine(pts[i-2],pts[i-1],pts[i],pts[i+1]);
    if (!peak || peak.y<40 || peaks.grown(peak)<1) return;
    const angle = Math.atan2(dy,dx);
    let target:Enemy|undefined, best = Infinity;
    for (const p of [h,...this.bodies]) {
      if (p.x<20 || p.x>880 || p.y<60 || p.y>1150) continue;
      const off = Math.abs(angleDiff(angle,Math.atan2(p.y-peak.y,p.x-peak.x)));
      const score = off*420+Math.hypot(p.x-peak.x,p.y-peak.y);
      if (off<.85 && score<best) { best = score; target = p; }
    }
    return {peak,angle,target};
  }

  /** 甩出去几根、砸中几根。 */
  hurled = 0;
  smashed = 0;
  private seenThrow:readonly number[] = [];
  private volley() {
    const {w,harbor:{peaks},head:h} = this, stroke = w.brush.released;
    if (stroke!==this.seenThrow) {
      this.seenThrow = stroke;
      const back = this.parried(stroke), hit = back ? undefined : this.pick(stroke);
      if (back || hit) w.brush.landed();
      if (back) {
        // 迎着飞来的石柱划一笔，劈回去。
        Object.assign(back.shot!,{foe:undefined,target:h,at:w.t,spin:-back.shot!.spin});
        this.returned++;
        w.journal.event('劈回石柱');
        w.fx.shockwave(back.x,back.y,190,8,.4);
        w.fx.impulse(0,-9);
        w.sfx('boss:paper_cut',{pan:(back.x-450)/620});
      } else if (hit) {
        this.hurled++;
        peaks.hurl(hit.peak,hit.angle,hit.target);
        w.journal.event('甩石柱');
      }
    }
    for (const s of [...peaks.shots]) {
      if (s.shot!.foe) {
        const p = w.player;
        if (p.alive && Math.hypot(p.x-s.x,(p.y-s.y)*.8)<74) { p.onFatalHit(); peaks.shatter(s,p.x); }
        continue;
      }
      const at = [h,...this.bodies].find(p=>Math.hypot(p.x-s.x,p.y-s.y)<(p===h?92:70));
      if (!at || w.t-s.shot!.at<.08) continue;
      peaks.shatter(s,at.x);
      this.smash(at,s);
    }
  }

  returned = 0;
  parried(pts:readonly number[]) {
    const p = this.w.player;
    // 得等它飞近了再出手。
    for (const s of this.harbor.peaks.shots) if (s.shot!.foe && Math.hypot(s.x-p.x,s.y-p.y)<340)
      for (let i=2;i<pts.length;i+=2) if (segDist2(s.x,s.y,pts[i-2],pts[i-1],pts[i],pts[i+1])<95**2) return s;
  }

  /** 尾巴瞄上的那根石柱。蓄势时就标出来。 */
  ammo?:Peak;
  private aimed = -1;
  private load() {
    if (this.move!=='tail' || !this.warning && !this.active || this.harbor.peaks.list.every(k=>k!==this.ammo)) this.ammo = undefined;
    // 要被抽走的那根先松动，根上不停掉渣。
    if (this.ammo && this.w.frameNo%7===0) this.w.fx.burst(this.ammo.x,this.ammo.y+110,5,150,[.8,.72,.55],.5);
    if (this.phase<3 || this.move!=='tail' || !this.warning || this.aimed===this.round || this.age<this.wind+.12) return;
    this.aimed = this.round;
    const {w,harbor:{peaks}} = this, {o,root} = this.tailPivot(), pl = w.player;
    const near = (k:{x:number;y:number}) => { const d = Math.hypot(k.x-o.x,k.y-o.y); return d>230 && d<500 && k.y>o.y+90; };
    this.ammo = peaks.list.filter(k=>k.brokenAt===Infinity && !k.held && k.y<930 && peaks.grown(k)===1 && near(k) && k!==peaks.onLine(o.x,o.y,pl.x,pl.y))
      .sort((a,b)=>Math.hypot(a.x-pl.x,a.y-pl.y)-Math.hypot(b.x-pl.x,b.y-pl.y))[0];
    if (!this.ammo) {
      // 够不着现成的，就从江底震一根出来。
      const side = pl.x>o.x ? -1 : 1, a = root+side*.55;
      this.ammo = peaks.sprout(clamp(o.x+Math.sin(a)*380,130,770),clamp(o.y+Math.cos(a)*380,470,820));
    }
  }

  /** 石柱砸在身上。肚里有火就把火砸散大半，正在出招就打断。 */
  private smash(at:Enemy,s:Peak) {
    const {w,head:h,pearl,perch} = this;
    this.smashed++;
    w.journal.event('石柱砸中');
    this.strikeDragon(85,'counter');
    this.harbor.release();
    h.flash = .6; at.flash = .8;
    w.clearBullets(true);
    w.fx.explosion(s.x,s.y,'l');
    w.fx.shockwave(s.x,s.y,230,9,.5);
    w.fx.shake(.4);
    w.sfx('boss_part',{pan:(s.x-450)/620});
    w.sfx('boss:paper_roar',{vol:.6,pan:(h.x-450)/600});
    if (perch?.state==='hold') { if (this.harbor.peaks.wear(perch.peak,perch.peak.maxHp*.4,s.x)) { this.topple(perch.peak); return; } }
    if (pearl.state==='belly') pearl.press(-9,pearl.maxHp*.32,s.x);
    else if (this.warning && (this.move==='bite'||this.move==='cloud'||this.move==='tail'||this.move==='wall')) this.force('reel',1.7);
  }

  private fight() {
    const {w} = this;
    const warning = this.warning, plunge=this.plunge;
    super.tick(w.dt);
    this.slash();
    this.load();
    this.volley();
    this.reachPillar();
    if(!plunge && this.plunge>0) w.sfx('rush',{pan:(this.target.x-450)/620});
    this.pose(w.dt);
    this.harbor.tick(this.berth());
    // 盘稳了，或者游开了，肚里的火就点着往嘴边走。
    if (this.perch?.state==='hold' || this.move==='brew' && this.active) {
      if (this.pearl.state==='home') this.pearl.kindle();
    }
    this.pearl.tick();
    this.pursue();
    this.blaze();
    this.exposure();
    this.hands();
    if (this.warning && !warning) w.sfx(this.move==='roar'?'boss:inhale':this.move==='bite'||this.move==='claw'?'boss:paper_open':'boss:paper_wind',this.move==='roar'?{vol:.9,lead:this.warn/this.paceMul}:{vol:.48});
    if ((this.active || this.perch) && this.attackRound!==this.round) {
      this.attackRound = this.round;
      if (this.move!=='tether') w.journal.event('出招 · '+this.head.data.action);
      if (this.move==='bite'||this.move==='cloud'||this.move==='wall') w.sfx('rush');
      if (this.move==='bite') shout(w,'long-bite',40);
    }
    // 打法全靠动作、光和声音看出来，血条下不出提示。
    this.head.data.hudHint = '';
    this.barrage();
  }

  private quiet() {
    const {head:h,w} = this;
    this.enabled = this.shadow = false;
    this.handy = this.ammo = undefined;
    h.data.pillarPen = h.data.perchPen = undefined;
    this.pearl.recall();
    this.harbor.peaks.want = 56;
    this.unthread();
    this.harbor.cut(this,false);
    this.tether = null;
    this.gripAt = this.reboundAt = 0;
    h.frame = 0;
    h.data.hudHint = undefined;
    for (const p of [h,...this.bodies,this.tail,...this.claws.map(c=>c.part)]) {
      enable(p,false);
      p.data.danger = p.data.warning = false;
      p.data.burnUntil = 0;
      p.data.shotArmor = p.data.relayAt = undefined;
      p.tint = [1,1,1];
      p.glow = 0;
      if (p.parent || p===h) p.alpha = 1;
    }
    if (this.perch) { this.harbor.peaks.release(this.perch.peak); this.perch=null; }
    this.drive = null;
    this.head.data.paperPen=undefined;
    // 未拆掉的爪在收卷后仍随龙游动，保留实际战损。
    if (h.hp>0) w.clearBullets(false);
  }

  override recoil() {
    super.recoil();
    this.expose(1.64,'断钩 · 追龙首');
  }

  /** 长卷摊开，画里只有一颗巨大的龙头，一动不动，眼睛是空的。玩家点上眼睛它才活过来。 */
  private *dotEyes():Co {
    const {w,head:h,harbor} = this;
    h.data.action = '画中沉睡';
    this.woke = -1;
    this.releaseT = .02;
    this.loom = ASLEEP.zoom;
    Object.assign(h,{x:ASLEEP.x,y:ASLEEP.y,angle:0});
    harbor.peaks.halted = true;
    // 画里的龙还睡着，心跳一直响到有人点上眼睛。
    w.music('paper-sleep',.6);
    w.audio.prepareMusic?.('paper');
    // 笔尖一落下就在离得近的那只眼上。
    h.data.paperPen = (left:boolean) => { const e = EYES[left?1:0]; return [e.x,e.y]; };
    let seen = w.brush.released, asked = false, next = w.t+1.4;
    for (;;) {
      this.unroll = Math.min(1,this.unroll+w.dt/1.3);
      if (this.askAt<0 && w.t>=next) {
        if (asked) this.askAt = w.t;
        else { asked = true; next = w.t+(sayLine(w,'PD-S1') ? lineSeconds('PD-S1')+.2 : 0); }
      }
      w.player.ink = Math.max(w.player.ink,.5);
      this.sleep();
      harbor.tick({x:150,y:1085});
      // 碰到眼睛就算点上，不必等松手，也不必划出一笔。
      const fresh = w.brush.released!==seen;
      seen = w.brush.released;
      const eye = this.unroll<1 ? -1 : this.touched(w.brush.active ? w.brush.pts : fresh ? seen : []);
      if (eye>=0) { this.dotted = eye; break; }
      // 一直没动手，就由小满自己落这一笔。
      if (this.askAt>=0 && w.t-this.askAt>12) break;
      yield;
    }
    // 这一笔已经用在眼睛上，不再化成火墙或剑气。
    w.brush.interrupt();
    h.data.paperPen = undefined;
    this.askAt = -1;
    this.unroll = 1;
  }

  private touched(pts:readonly number[]) {
    return EYES.findIndex(e=>{
      for (let i=0;i<pts.length;i+=2) {
        const j = Math.max(0,i-2);
        if (segDist2(e.x,e.y,pts[j],pts[j+1],pts[i],pts[i+1])<88**2) return true;
      }
      return false;
    });
  }

  /** 画里只有头，身子还没有。 */
  private sleep() {
    this.pose(0);
    for (const p of [...this.bodies,this.tail]) p.alpha = 0;
  }

  /** 眼睛亮了：颜色漫过整张脸，一声吼把画震裂，身子一节节从头后面生出来，边盘旋边收到战斗里的大小。 */
  private *rouse():Co {
    const {w,head:h,harbor} = this, begin = w.t, calm = w.brush.reducedMotion;
    const beat = (at:number) => { const t = w.t-begin; return t>=at && t-w.dt<at; };
    h.data.action = '破卷而出';
    w.sfx('seal',{vol:.8});
    w.sfx('brush_start',{vol:.7});
    w.fx.impulse(0,3);
    // 声音先收住，只剩两声心跳，静一下，全奏在 1.46 秒直接砸下来，龙同时冲出画卷。
    w.music(null,.1);
    w.sfx('boss:paper_wake');
    for (;;) {
      const t = this.woke = w.t-begin;
      if (beat(.24)) w.sfx('seal',{vol:.5});
      if (beat(.5)) w.sfx('boss:paper_open');
      if (beat(1.12)) {
        w.sfx('boss:paper_roar');
        w.fx.shake(calm?.2:.7);
        w.fx.impulse(0,18);
        w.fx.shockwave(450,620,620,16,.8);
        harbor.peaks.halted = false;
      }
      if (beat(1.46)) w.music('paper',.04);
      if (beat(2.3)) w.sfx('rush',{pan:-.4});
      if (beat(2)) shout(w,'long-1');
      if (beat(4.3)) sayLine(w,'PD-SHOCK');
      // 先往后吸一口气，吼的时候猛地顶到镜头前，然后越飞越远。
      const gulp = smooth((t-.62)*2.2)*smooth((1.3-t)*7), lunge = smooth((t-1.12)*7)*smooth((2-t)*1.6);
      this.loom = 1+(ASLEEP.zoom-1)*(1-smooth((t-1.5)/2.7))**1.15+(calm?0:.3*lunge-.12*gulp);
      if (t<RISE[0][0]) { h.x = ASLEEP.x; h.y = ASLEEP.y-(calm?0:26*gulp-34*lunge); h.angle = 0; }
      else {
        let i = 0;
        while (i<RISE.length-2 && t>=RISE[i+1][0]) i++;
        const a = RISE[Math.max(0,i-1)], b = RISE[i], c = RISE[i+1], d = RISE[Math.min(RISE.length-1,i+2)];
        const q = clamp((t-b[0])/(c[0]-b[0]),0,1);
        const run = (k:1|2) => .5*(2*b[k]+(c[k]-a[k])*q+(2*a[k]-5*b[k]+4*c[k]-d[k])*q*q+(3*b[k]-a[k]-3*c[k]+d[k])*q**3);
        const go = (k:1|2) => .5*(c[k]-a[k]+2*(2*a[k]-5*b[k]+4*c[k]-d[k])*q+3*(3*b[k]-a[k]-3*c[k]+d[k])*q*q);
        const settle = smooth((t-RISE[0][0])*2.5);
        h.x = run(1); h.y = run(2)+(calm?0:34*lunge*(1-settle));
        h.angle += angleDiff(h.angle,Math.atan2(go(2),go(1))-PI/2)*(1-Math.exp(-w.dt*9*settle));
      }
      this.pose(t<1.1?0:w.dt);
      // 身子从颈后往尾巴一节节现形，先是墨影，再透出颜色。
      for (const [i,p] of [...this.bodies,this.tail].entries()) {
        const k = smooth((t-1.35-i*.15)/.5), tone = smooth((t-1.6-i*.15)/.55);
        p.alpha = k;
        p.tint = [.1+.9*tone,.13+.87*tone,.17+.83*tone];
        if (k>0 && k<1 && w.frameNo%3===0) w.fx.burst(p.x,p.y,2,120,tone>.3?[1.8,.9,.25]:[.05,.06,.08],.5);
      }
      harbor.tick();
      this.releaseT = clamp(t/4.9,0,1);
      // 身子收好、话也说完了就开打。
      if (t>6) break;
      yield;
    }
    for (const p of [...this.bodies,this.tail]) { p.alpha = 1; p.tint = [1,1,1]; }
    this.loom = this.releaseT = 1;
    this.woke = 99;
  }

  private *enter(start:number):Co {
    const {w,head:h,harbor} = this;
    h.stop();
    if (start===1) { yield* this.dotEyes(); yield* this.rouse(); return; }
    h.data.action = '破卷而出';
    w.sfx('boss:paper_wind');
    this.unroll = 1;
    const begin = w.t, from = this.releaseT;
    for (;;) {
      const k = this.releaseT = clamp(from+(w.t-begin)/2.25,0,1), a = k*PI;
      h.x=-190+1010*k;
      h.y=280+151*Math.sin(a);
      h.angle=Math.atan2(151*PI*Math.cos(a),1010)-PI/2;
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
    shout(w,'long-2');
    // 这一段的配乐收住，过门接过去，1.2 秒那一记全奏正好是下一段的第一拍。
    w.music(null,.38);
    w.sfx((['boss:paper_turn2','boss:paper_turn3','boss:paper_turn4'] as const)[this.phase-1] ?? 'boss:paper_turn4');
    w.fx.impulse(side*2,4);
    for(const [i,p] of [h,...this.bodies].entries()) p.data.relayAt=w.t+i*.065;
  }

  private *settle():Co {
    // 既有阶段切换会等待 1.2 秒。利用这段时间收招盘身，尾巴仍跟随头部。
    const {w,head:h} = this;
    while (this.burning<0) {
      if (!this.enabled && this.phase>0 && !this.calm) {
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
        this.pearl.tick();
      }
      yield;
    }
  }

  private *phaseFight(phase:number):Co {
    const {w,head:h} = this;
    // 钩船会改变出击爪的血量上限，须在它选爪之前记录前一招留下的损伤。
    w.chapterPath.paper = {
      clawHp:this.claws.map(a=>a.fallen===Infinity ? a.part.hp : 0),
    };
    // 上一段是打破的，鼓已经滚到这里，新曲直接起；拖到时间到的，两曲慢慢交叠。
    const cut = this.shed ? .05 : .6;
    this.shed=undefined;
    this.begin(phase);
    this.attackRound = -1;
    this.phaseAt = w.t;
    this.exposedUntil = 0;
    this.nextSpiral = w.t+.72;
    this.nextFan = w.t+1.2;
    this.nextNeedle = w.t+2;
    h.data.phaseIndex = phase;
    // 越往后，落笔时场上慢得越少。
    h.data.brushPace = [0,.25,.36,.48,.6][phase];
    if (phase===2) {
      w.music('paper-hook', cut);
      // 第一帧就确定出击爪，避免上个动作收尾的雷先伤龙身又反噬一次。
      this.harbor.nextHook = w.t;
      for (const a of this.claws) a.part.data.paperOwner = h;
    }
    if (phase===3) {
      w.music('paper-pillar', cut);
    }
    if (phase===4) {
      w.music('ashes', cut);
      w.sfx('boss:paper_open');
    }
    const next = (['paper-hook','paper-pillar','ashes'] as const)[phase-1];
    if (next) w.audio.prepareMusic?.(next);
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
    w.sfx('boss:paper_burn',{vol:.7});
    w.sfx('boss:fire_breath',{vol:.8});
    const begin = {x:h.x,y:h.y,angle:h.angle};
    const shipStart={x:harbor.ship.x,y:harbor.ship.y};
    const parts = [this.tail,...this.bodies.slice().reverse(),h];
    let last = 0, gifted = false;
    for (;;) {
      const age = w.t-this.burning;
      // 这段录音起得慢，提前放，响起来正好是龙头烧尽那一下。
      if (!gifted && age>=(parts.length-1)*.176+.49-.45) { gifted = true; w.sfx('boss:paper_gift'); }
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
          if (p===h) w.fx.impulse(0,3);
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

  /** 身上的红绳断了，它停下来认出人。珠子这时才是给的。 */
  private *reconcile(broken:boolean):Co {
    const {w,head:h,harbor} = this, {x,y,angle} = h, begin = w.t;
    this.calm = true;
    h.data.action = '认出来了';
    // 红绳一断，急战曲收住，龙的主题慢下来唱最后一遍。
    w.music(null,.3);
    w.sfx('boss:paper_calm');
    harbor.release();
    harbor.peaks.want = 40;
    let said = false, given = false;
    for (;;) {
      const t = w.t-begin, k = smooth(t/1.6);
      h.x = x+(450-x)*k+24*Math.sin(t*1.1)*k;
      h.y = y+(370-y)*k+13*Math.sin(t*1.9)*k;
      h.angle = angle+angleDiff(angle,.1*Math.sin(t*1.3))*k;
      this.pose(w.dt);
      harbor.tick();
      this.pearl.tick();
      if (t>.9 && !said) { said = true; shout(w,'long-end'); }
      if (t>4 && !given) { given = true; sayLine(w,'PD-WIN'); this.pearl.give(); }
      if (t>7) break;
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
        const broken = yield* w.phase(h,{
          name:'纸龙 · '+PAPER_PHASES[n-1], hp:[2500,2800,3700,3300][n-1],time:[54,63,60,72][n-1],
        },()=>this.phaseFight(n));
        h.data.phaseResults.push({phase:n,broken});
        if (n===3) w.chapterPath.cloudShip = { armor:this.harbor.durability, release:broken ? 'free' : 'delayed' };
        if (n===4) h.data.bossResult = broken ? 'broken' : 'survived';
      }
      // 保留录制脚本读取的离场时钟和结算入口，两条路线由实际末段结果区分。
      h.data.paperBurned = true;
      const won = h.data.bossResult==='broken';
      yield* this.reconcile(won);
      this.burning = w.t;
      if (w.chapterPath.cloudShip) w.chapterPath.cloudShip.armor = this.harbor.durability;
      if (won) yield* this.burn();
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

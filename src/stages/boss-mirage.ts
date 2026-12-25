// 蜃 · 藏灯。一条守珠子的龙，住在一只会咬合的巨贝里，壳里关着船家的船。
// 它关着船，是怕天城来抓人。珠子是它的命根子：一笔打飞，它丢下什么都要去追，后颈就露出来了。
// 四段：护珠、海市（雾里的假龙没有倒影，弹也打不着）、合壳（推东西卡住壳口）、醒梦（壳碎，船浮上来）。
import { shout } from './shouts';
import type { DamageSource } from '../types';
import type { Co } from '../game/api';
import type { Enemy, EnemyDef } from '../game/enemy';
import type { World } from '../game/world';
import type { Bullet, BulletColor, BulletStyle } from '../game/bullets';
import type { Renderer } from '../gl/renderer';
import { bossHp } from '../core/ops';
import { HARBOR, LAGOON } from '../art/bosses/mirage';
import { Glide, PI, Strokes, TAU, clamp01, mix, shareHealth, slam, smooth, sweep, turn, type BossActor } from './boss-kit';
import { Eel, LINKS } from './boss-mirage-body';
import { drawMirage, drawNear, type Pose } from './boss-mirage-draw';
import { AJAR, AWAY, TEETH, gape as opening, lip } from './boss-mirage-shell';
import { BossScore } from './boss-score';
import { fly, shatter, type Shard } from './boss-mirage-shard';
import { Sea, TALL, type Pearl, type Prop, type Struck, type Tower } from './boss-mirage-sea';

export const MIRAGE_PHASES=['护珠','海市','合壳','醒梦'] as const;
const HP=[1600,2850,1400,3100], TIME=[44,46,47,50];
const bead=(radius:number):EnemyDef=>({sprite:'boss-mirage-soft',hp:1,radius,noCollide:true,score:0});
/** 身上的命中点：第几节、多大。第一个是后颈。 */
const BEADS=[[2,54],[6,50],[10,46],[14,40],[19,32]] as const;
/** 关在壳里的船，前四条在上壳后头，后两条在下壳后头。 */
const CAGE=[[112,82],[312,64],[588,64],[788,82],[240,1130],[660,1130]] as const;

/** 雾里变出来的另一条龙。没有倒影，弹从身上穿过去，扑到人身上就散成雾。 */
export interface Phantom { eel:Eel; pose:Pose; glide:Glide; show:number; glow:number; goal:[number,number]; aim?:number; pierced:number; seed:number; busy:boolean }
interface Jet { x:number; y:number; angle:number; length:number; load:number; power:number }

const still=():Pose=>({x:450,y:-260,vx:0,vy:0,angle:0,yaw:0,pitch:0,scale:1,depth:0,gape:0,calm:0,fright:0,flash:0});

export class MirageBattle implements BossActor {
  ready=false;
  readonly eel=new Eel();
  readonly sea:Sea;
  readonly pose=still();
  readonly beads:Enemy[];
  private readonly glide=new Glide(9);
  private readonly strokes:Strokes;
  phase=0;

  // ---- 画面读的
  /** 盖住关卡背景的程度、雾、暗、龙显形的程度。 */
  veil=0; haze=.3; dusk=0; show=0;
  mood:[number,number,number]=[.9,.94,.97];
  /** 天光灌进来几成，水面从壳里的青换成外头的清晨。 */
  dawn=0; sky=0;
  /** 壳张多开、铰链绷多紧、裂了几处、裂缝里漏多少光。 */
  phi=AWAY; strain=0; crack=0; leak=0;
  burstAt=1e9; burstPhi=.4; shards:Shard[]=[];
  /** 嘴里和眼里的光。 */
  glare=0;
  /** 破绽还剩几秒；后颈露着几成。 */
  soft=0; nape=0;
  /** 身子缩在上壳里，头从壳缝里探出来。 */
  tucked=0; poke=false;
  /** 两只前爪扣住珠子几成；笔划在爪子上时攥得更紧。 */
  grip=0; squeeze=0;
  /** 收场盖过来的水汽。 */
  steam=0;
  jet?:Jet;
  ghosts:Phantom[]=[];
  /** 笔尖正碰着的那一件。 */
  eyed?:object;
  get x() { return this.pose.x; }
  get y() { return this.pose.y; }
  get placed() { return this.eel.placed; }

  // ---- 招式写的
  private goal:[number,number]=[450,-260];
  private aimed?:number;
  private gapeTo=0; private glareTo=0; private depthTo=0; private scaleTo=1;
  private quick=7;
  /** 这会儿身子碰着人就伤人：头和前几节，或者整条。 */
  private danger:'none'|'head'|'whole'='none';
  private was:{x:number;y:number}[]=[];
  /** 被打断的缘由，正在走的招式看到它就收手。 */
  private broken?:'struck'|'rammed'|'parried'|'loose';
  /** 壳在动的时候不接受打断，合完再说。 */
  private busy=false;
  /** 叼着珠子扑过来，或者缠着人的时候，划它一下能打断。 */
  private biting=false; private lunging=false; private wrapping=false;
  private chasing=false;
  /** 这趟追珠从什么时候开始的，途中砸中过它没有。 */
  private chaseAt=-1; private hurtOnce=false;
  /** 珠子连着被打飞了几回。吃够亏它就改用爪子护着，clutch 是扣到什么时候。 */
  private knocks=0; private clutch=0;
  /** 正在放第几招。每发弹都记着自己是哪一招放的，打断时只收那一招的弹。 */
  private cast=0; private lashAt=0; private sprayAt=0; private dripAt=0; private drips=0;
  private springing=false;
  private opened=false;
  private trail:{pts:readonly number[];at:number}={pts:[],at:-9};
  private nextShot=0; private shots=0;
  private said=new Set<string>();
  private queue:{who:string;text:string;sec:number}[]=[];
  private talkUntil=0;

  private readonly score:BossScore;
  constructor(readonly w:World, readonly e:Enemy) {
    this.score=new BossScore(w,'boss-shen','shen');
    this.sea=new Sea(w);
    this.strokes=new Strokes(w);
    e.data.actor=this; e.data.staged=true;
    e.def.noCollide=true;
    this.beads=BEADS.map(([,r])=>{ const b=w.attach(e,bead(r),[0,0],{followRot:false}); b.data.staged=true; b.data.contentRole='part'; return b; });
    shareHealth(w,e,[e,...this.beads],(p,_x,_y,source)=>this.rate(p,source));
    void w.r.pictures.load(LAGOON); void w.r.pictures.load(HARBOR);
    this.sea.onStrike=p=>this.struck(p);
    this.sea.onRam=t=>this.rammed(t);
    this.arm(false);
  }

  // ================================================================ 受伤与破绽

  private rate(p:Enemy,source:DamageSource) {
    if(!this.ready || this.pose.depth>.5 && !this.poke) return 0;
    if(this.poke) return p===this.e ? 1.45 : 0;
    // 大招是一整片，少算一点，免得一次打穿一段。
    const wide=source==='companion'?.8:1, open=this.soft>0;
    if(p===this.beads[0] && this.nape>.4) return 1.7*wide;
    if(this.chasing) return (p===this.e?1:.75)*wide;
    return (p===this.e ? open?1.35:.62 : open?.75:.3)*wide;
  }
  private arm(on:boolean) { for(const p of [this.e,...this.beads]) p.invulnerable=p.data.decorative=!on; }
  private wound(amount:number) {
    const {w,e}=this;
    if(!this.ready || e.hp<=0) return;
    amount*=w.diff.hp*bossHp(w.diffId);
    w.journal.hit('counter',Math.min(amount,e.hp));
    e.hp=Math.max(0,e.hp-amount);
    for(const b of this.beads) b.hp=e.hp;
    this.pose.flash=.7;
  }
  private stagger(why:NonNullable<MirageBattle['broken']>,seconds:number) {
    this.broken=why; this.soft=Math.max(this.soft,seconds);
    this.biting=this.lunging=this.wrapping=false; this.danger='none'; this.jet=undefined;
    this.recall();
  }
  /** 收掉正在放的这一招的弹，先前放出去的照飞。 */
  private recall() { for(const b of this.w.bullets.list) if(!b.dead && b.data.cast===this.cast) this.w.bulletToGold(b); }
  /** 珠子撞在它身上。 */
  private struck(p:Pearl) {
    const {w}=this;
    if(!this.ready || this.pose.depth>.5 || this.poke) return false;
    const a=Math.atan2(p.vy,p.vx);
    slam(w,p.x,p.y,.9,{dirX:Math.cos(a),dirY:Math.sin(a),color:[1.3,1.5,1.5],sound:'boss:pearl'});
    w.sfx('boss:cry_shen',{vol:.75,pan:(this.x-450)/600});
    w.journal.event('珠子砸中蜃');
    // 弹开到一边去，它晃一晃还得接着追。
    const side=p.x<this.x?-1:1;
    p.vx=side*(260+Math.abs(p.vx)*.3); p.vy=Math.abs(p.vy)*.5+200; p.state='float'; p.at=w.t;
    // 同一趟里反复砸，它就有防备了。
    const again=this.hurtOnce;
    this.hurtOnce=true;
    this.stagger('struck',again?.7:2);
    this.wound(again?50:180);
    return true;
  }
  private rammed(t:Tower) {
    const {w}=this;
    if(!this.ready || this.pose.depth>.5) return false;
    this.sea.smash(t);
    slam(w,t.x,t.y,.9,{dirX:Math.sign(this.x-t.x),dirY:-1,color:[1.4,1.3,.9],sound:'explode_l'});
    w.sfx('boss:cry_shen',{vol:.8,pan:(this.x-450)/600});
    w.journal.event('真楼撞上蜃');
    this.stagger('rammed',2.6);
    this.wound(220);
    return true;
  }
  /** 被打得张了嘴，珠子掉出来。 */
  private spill() {
    const {sea}=this, p=sea.pearl;
    if(!p || p.state!=='held' || this.grip>.5) return;
    sea.toss(p,this.x<450?690:210,Math.min(800,this.y+300),.75,120);
  }

  // ================================================================ 说话

  private say(lines:[string,string,number][]) { for(const [who,text,sec] of lines) this.queue.push({who,text,sec}); }
  private get talking() { return this.queue.length>0 || this.w.t<this.talkUntil; }
  private talk() {
    const {w}=this;
    if(w.t<this.talkUntil || !this.queue.length) return;
    const l=this.queue.shift()!;
    w.caption(l.who,l.text,l.sec+.15);
    this.talkUntil=w.t+l.sec+.2;
  }

  // ================================================================ 每帧

  private *live():Co { for(;;) { this.tick(); yield; } }

  private tick() {
    const {w,sea,pose,e}=this, dt=w.dt;
    this.talk();
    if(!(dt>0)) return;
    this.soft=Math.max(0,this.soft-dt);
    this.nape+=((this.chasing?1:0)-this.nape)*(1-Math.exp(-dt*6));
    const g=this.glide.to(this.goal[0],this.goal[1],dt);
    this.move(pose,g,this.aimed,this.quick,dt);
    pose.gape+=(this.gapeTo-pose.gape)*(1-Math.exp(-dt*(this.gapeTo>pose.gape?7:24)));
    pose.depth+=(this.depthTo-pose.depth)*(1-Math.exp(-dt*(this.depthTo>pose.depth?6:15)));
    pose.scale+=(this.scaleTo-pose.scale)*(1-Math.exp(-dt*9));
    pose.fright+=((this.soft>0||this.chasing?1.4:0)-pose.fright)*(1-Math.exp(-dt*5));
    pose.flash=Math.max(0,pose.flash-dt*2.6);
    const held=sea.pearl?.state==='held', hold=w.t<this.clutch && !!sea.pearl && (held || sea.pearl.state==='nest');
    this.grip+=((hold?1:0)-this.grip)*(1-Math.exp(-dt*(hold?9:5))); this.squeeze=Math.max(0,this.squeeze-dt*2.4);
    if(sea.pearl) sea.pearl.locked=hold;
    this.glare+=(this.glareTo-this.glare)*(1-Math.exp(-dt*8));
    this.eel.sway+=((this.soft>0?.45:1)-this.eel.sway)*(1-Math.exp(-dt*3));
    this.eel.tick(pose.x,pose.y,pose.angle,pose.scale,pose.depth,w.t,dt);
    this.pin();
    this.shadows(dt);
    this.litter();
    this.drizzle();
    sea.tick(this.ready && pose.depth<.5 && this.show>.6 ? {x:pose.x,y:pose.y+10,r:88} : undefined);
    if(sea.pearl?.state==='held') { const s=Math.sin(pose.angle), c=Math.cos(pose.angle); const far=(82+48*smooth(this.grip))*pose.scale; sea.pearl.x=pose.x-s*far; sea.pearl.y=pose.y+c*far; sea.pearl.z=0; }
    // 假楼一碰就散。
    if(w.player.alive) for(const k of sea.towers) if(!k.real && sea.grown(k)>.8 && Math.hypot(k.x-w.player.x,k.y-w.player.y)<74) sea.dispel(k);
    this.touching();
    this.swell();
    this.brushed();
    e.data.brushPace=[.25,.25,.36,.47,.58][this.phase];
  }

  /** 碎壳落回水面，大的砸起一片，小的点一下。 */
  private litter() {
    const {w,sea}=this, t=w.t-this.burstAt;
    if(!this.shards.length) return;
    for(const s of this.shards) if(!s.wet && t>=s.land) {
      s.wet=true;
      const {x,y}=fly(s,t);
      if(x<-20||x>920||y<-20||y>1220) continue;
      sea.splash(x,y,.35+.95*s.heft);
      if(s.heft>.45) w.sfx('boss:bridge_splash',{take:2,vol:.3+.4*s.heft,pan:(x-450)/600});
    }
    if(t>4) this.shards=[];
  }

  /** 假龙自己游自己的。自机的弹打到身上直接穿过去，只搅得它身子晃。 */
  private shadows(dt:number) {
    const {w}=this;
    for(const p of this.ghosts) {
      if(!p.busy) { p.goal=this.hover(w.t*.92+p.seed,p.seed>4?330:300); p.goal[0]=mix(p.goal[0],p.seed>4?190:710,.6); p.show=Math.min(1,p.show+dt*1.3); }
      p.pose.gape+=((p.glow>.8?1:.05)-p.pose.gape)*(1-Math.exp(-dt*8));
      this.move(p.pose,p.glide.to(p.goal[0],p.goal[1],dt),p.aim,7,dt);
      p.eel.tick(p.pose.x,p.pose.y,p.pose.angle,1,0,w.t,dt);
      p.pierced=Math.max(0,p.pierced-dt*2.6);
      for(const s of w.player['shots']) if(!s.dead && Math.abs(s.x-p.pose.x)<84 && Math.abs(s.y-p.pose.y)<70) {
        p.pierced=Math.min(1,p.pierced+.16);
        if(w.frameNo%3===0) w.fx.burst(s.x,s.y,2,90,[.6,.8,.85],.3);
      }
    }
  }

  private move(p:Pose,g:Glide,aim:number|undefined,quick:number,dt:number) {
    p.x=g.x; p.y=g.y;
    p.vx+=(g.vx-p.vx)*(1-Math.exp(-dt*7)); p.vy+=(g.vy-p.vy)*(1-Math.exp(-dt*7));
    const lean=Math.max(-.6,Math.min(.6,-p.vx*.0011));
    const to=aim===undefined ? lean : Math.max(-1.25,Math.min(1.25,turn(PI/2,aim)));
    p.angle+=turn(p.angle,to)*(1-Math.exp(-dt*quick));
    p.yaw+=(Math.max(-.62,Math.min(.62,p.vx*.0014))-p.yaw)*(1-Math.exp(-dt*6));
    p.pitch+=(Math.max(-.42,Math.min(.42,p.vy*.0009))-p.pitch)*(1-Math.exp(-dt*6));
  }

  /** 命中点跟着身子走。挂接坐标由世界坐标反推，换算和 syncToParent 对得上。 */
  private pin() {
    const {e,pose,eel}=this;
    e.x=pose.x; e.y=pose.y+8; e.angle=pose.angle; e.scaleX=e.scaleY=pose.scale;
    const hidden=!this.ready || pose.depth>.5&&!this.poke;
    if(hidden!==!!e.data.decorative) this.arm(!hidden);
    this.beads.forEach((b,i)=>{
      const r=eel.at(BEADS[i][0]), dx=r.x-e.x, dy=r.y-e.y;
      b.offX=(dx*e.cosA+dy*e.sinA)/e.scaleX; b.offY=(-dx*e.sinA+dy*e.cosA)/e.scaleY;
      b.x=r.x; b.y=r.y; b.maxHp=e.maxHp; b.hp=e.hp;
    });
  }

  private touching() {
    const {w,eel,pose}=this;
    if(this.danger==='none' || pose.depth>.4) { this.was=[]; return; }
    const s=Math.sin(pose.angle), c=Math.cos(pose.angle);
    const now=[{x:pose.x-s*42,y:pose.y+c*42},{x:pose.x,y:pose.y},eel.at(1),eel.at(3)];
    if(this.danger==='whole') for(let k=5;k<LINKS-1;k+=2) now.push(eel.at(k));
    if(this.was.length===now.length) sweep(w,this.e,this.was,now,this.danger==='whole'?36:44);
    this.was=now.map(p=>({x:p.x,y:p.y}));
  }

  /** 浪拍过来。只有挡在上游的东西身后是静水。 */
  private swell() {
    const {w,sea}=this, p=w.player;
    for(const v of sea.waves) {
      if(p.alive && Math.abs(v.y+10-p.y)<24 && sea.lee(v,p.x)>.5) w.sweepHit(this.e,p.x,p.y,24);
      if(w.frameNo%3===0) { const x=w.fx.rng.next()*900; if(sea.lee(v,x)>.5) sea.splash(x,v.y,.34); }
      // 挡浪的东西正面溅得最高。
      if(w.frameNo%2===0) for(const s of sea.solid) if(Math.abs(v.y-s.y+30)<46) sea.splash(s.x+(w.fx.rng.next()-.5)*s.r*1.6,s.y-20,1);
    }
  }

  // ================================================================ 落笔

  private brushed() {
    const {w,sea}=this, now=w.brush.active ? sea.touch(w.brush.pts) : undefined;
    this.eyed=now ? 'pearl' in now ? now.pearl : 'tower' in now ? now.tower : now.prop : undefined;
    const taken=this.strokes.take();
    if(taken) this.trail={pts:[...taken],at:w.t};
    // 墨还没干的那一笔也算拦在路上。
    const wet=w.brush.active && w.brush.pts.length>=8 ? w.brush.pts : w.t-this.trail.at<1.1 ? this.trail.pts : undefined, pts=taken ?? (this.lunging ? wet : undefined);
    if(!pts) return;
    const near=(x:number,y:number,r:number)=>{ for(let i=0;i<pts.length;i+=2) if(Math.hypot(pts[i]-x,pts[i+1]-y)<r) return true; return false; };
    // 迎面拦一笔就行，它自己会撞上来，不必等松手。
    if(this.biting && near(this.x,this.y+40,this.lunging?120:150)) { w.sign(pts); this.parry('截下嘴里的珠子'); return; }
    if(!taken) return;
    if(this.wrapping) for(let k=0;k<LINKS-2;k++) { const r=this.eel.at(k); if(near(r.x,r.y,r.wide*.5+10)) { w.brush.landed(); this.parry('划开缠上来的身子'); return; } }
    for(const g of [...this.ghosts]) if(near(g.pose.x,g.pose.y,100)) { w.brush.landed(); this.fade(g); w.journal.event('划散假龙'); return; }
    const q=sea.pearl;
    if(q?.locked && near(q.x,q.y-10,84)) {
      // 爪子扣着，笔划上去只崩出火星。
      this.squeeze=1; w.brush.landed();
      w.sfx('boss:jaws',{vol:.8,pan:(q.x-450)/600}); w.sfx('slash',{vol:.5,pan:(q.x-450)/600});
      w.fx.burst(q.x,q.y-10,22,330,[1.7,1.35,.6],.45); w.fx.shake(.12);
      w.journal.event('爪子扣着珠子，没拨动');
      return;
    }
    const hit=sea.touch(pts);
    if(hit) { w.sign(pts); this.push(hit); }
  }

  private parry(what:string) {
    const {w}=this;
    slam(w,this.x,this.y+70,.85,{dirY:-1,color:[1.5,1.4,1],sound:'slash'});
    w.sfx('boss:cry_shen',{vol:.8,pan:(this.x-450)/600});
    w.journal.event(what);
    w.player.invuln=Math.max(w.player.invuln,.8);
    this.stagger('parried',2.6);
    this.wound(200);
    this.goal=[mix(this.x,450,.3),Math.max(210,this.y-190)]; this.glide.cut();
    this.spill();
  }

  private push(hit:Struck) {
    const {w,sea}=this;
    if('pearl' in hit) {
      sea.launch(hit.pearl,hit.angle);
      w.journal.event('打飞珠子'); this.knocks++;
      if(this.phase===0) this.opened=true;
      if(this.ready) this.broken??='loose';
    } else if('tower' in hit) {
      const k=hit.tower;
      if(k.real) { sea.slideTower(k,hit.angle,this.ready && this.pose.depth<.5 ? {x:this.x,y:this.y} : undefined); w.journal.event('推动真楼'); }
      else { sea.dispel(k); w.journal.event('划散假楼'); }
    } else { sea.shove(hit.prop,hit.angle); w.journal.event(hit.prop.kind==='coral'?'推动珊瑚石柱':'推动沉船'); }
  }

  pen(left:boolean):[number,number]|undefined {
    const {sea,w}=this, p=w.player;
    if(this.biting) return [mix(this.x,p.x,.4)+(left?120:-120),mix(this.y,p.y,.4)];
    const near=<T extends {x:number;y:number}>(list:T[])=>list.sort((a,b)=>Math.hypot(a.x-p.x,a.y-p.y)-Math.hypot(b.x-p.x,b.y-p.y))[0];
    const props=near(sea.props.filter(b=>b.state==='float'));
    if(this.phase===3 && props) return [props.x,props.y];
    const q=sea.pearl;
    if(q && !q.spat && !q.locked && (q.state==='float' || q.state==='nest' && (sea.clam?.lid ?? 0)>.55)) return [q.x,q.y-10];
    const tower=near(sea.towers.filter(k=>k.real&&!k.shot&&k.goneAt===Infinity));
    if(tower) return [tower.x,tower.y+10];
    return this.phase===1 && props ? [props.x,props.y] : undefined;
  }

  // ================================================================ 弹

  private shoot(x:number,y:number,a:number,speed:number,style:BulletStyle,near=false) {
    const {w}=this;
    if(x<12||x>888||y<30||y>1150||w.bulletCount()>=Math.round([70,72,88,96,112][this.phase]*w.difficulty.count)) return;
    if(!near && Math.hypot(w.player.x-x,w.player.y-y)<Math.max(110,speed*.55)) return;
    w.shoot(x,y,a,speed,{life:7,color:'magenta',...style,update:this.screen}).data.cast=this.cast;
  }
  /** 真东西截得住弹；假楼让弹打几下就散了。 */
  private readonly screen=(b:Bullet,dt:number)=>{
    const {sea,w}=this;
    for(const s of sea.solid) if((b.x-s.x)**2+(b.y-s.y)**2<(s.r*.86)**2) {
      if((b.x-b.vx*dt-s.x)**2+(b.y-b.vy*dt-s.y)**2<(s.r*.7)**2) continue;
      if(s.tower) s.tower.hitAt=w.t;
      w.fx.burst(b.x,b.y,4,130,[1.1,1.3,1.3],.3);
      return false;
    }
    for(const k of sea.towers) if(!k.real && k.goneAt===Infinity && w.t-k.hitAt>.12 && Math.abs(b.x-k.x)<64 && Math.abs(b.y-k.y)<70) { k.hitAt=w.t; if(++k.hits>4) sea.dispel(k); }
  };
  private mouth() { const {pose}=this; return {x:pose.x-Math.sin(pose.angle)*80*pose.scale,y:pose.y+Math.cos(pose.angle)*80*pose.scale}; }
  /** 扇贝一样的一扇弹，中间几道棱空着。 */
  private scallop(n:number,spread:number,speed:number,gap:number) {
    const {w}=this, m=this.mouth(), a=w.aim(m.x,m.y), c:BulletColor[]=['violet','magenta'];
    for(let i=-n;i<=n;i++) if(Math.abs(i-gap)>1) this.shoot(m.x,m.y,a+i*spread/n,speed*(1-.16*Math.abs((i+n)%4-2)/2),{shape:'orb',color:c[Math.abs(i)%2],size:11});
    w.sfx('boss:pearl',{vol:.4,pan:(m.x-450)/600});
  }
  /** 旋：张嘴吐出几条转着的水珠臂，臂与臂之间的空当跟着转，人顺着转就行。 */
  private *whirl(arms:number,sec:number,dir:number):Co {
    this.cast++;
    const {w}=this;
    let a=w.rng.next()*TAU, beat=0;
    this.gapeTo=.7; this.glareTo=.6;
    yield* this.swim(.45,()=>this.hover(w.t,225));
    yield* this.swim(sec,(_,t)=>{
      if(w.t>=this.nextShot) {
        this.nextShot=w.t+.135/w.difficulty.count; a+=dir*.21; beat++;
        const m=this.mouth();
        for(let i=0;i<arms;i++) this.shoot(m.x,m.y,a+i*TAU/arms,138+14*Math.sin(beat*.5),{shape:'orb',color:i%2?'magenta':'violet',size:11});
        if(beat%5===0) w.sfx('boss:pearl',{vol:.3,pan:(m.x-450)/600});
      }
      return [450+120*Math.sin(t*1.1),225];
    });
    this.gapeTo=this.glareTo=0;
  }
  /** 从海市起，它游到哪儿鳍尖都在掉花瓣，跟正在放哪一招无关，打断了也照样往下落。 */
  private drizzle() {
    const {w,eel}=this, every=[0,0,.11,.24,.09][this.phase];
    if(!every || !this.ready || this.busy || this.soft>0 || this.pose.depth>.5 || w.t<this.dripAt) return;
    this.dripAt=w.t+every/w.difficulty.count;
    const k=3+(this.drips++*7)%19, side=this.drips%2?1:-1, r=eel.at(k), cast=this.cast;
    this.cast=-1;
    this.shoot(r.x+side*r.nx*56,r.y+side*r.ny*56,PI/2-(r.x-450)*.0008+(w.rng.next()-.5)*.7,92+7*this.phase,{shape:'petal',color:'violet',size:12});
    this.cast=cast;
  }
  /** 边游边从鳍尖上抖落的花瓣弹。 */
  private shed(every:number,speed:number) {
    const {w,eel}=this;
    if(w.t<this.nextShot) return;
    this.nextShot=w.t+every/w.difficulty.count;
    const k=[4,10,16,21][this.shots++%4], side=this.shots%2?1:-1, r=eel.at(k), x=r.x+side*r.nx*56, y=r.y+side*r.ny*56;
    this.shoot(x,y,PI/2+(x-450)*.0011+(w.rng.next()-.5)*.5,speed,{shape:'petal',color:'violet',size:12});
  }

  // ================================================================ 招式的零件

  /** sec 秒里每帧算一次目标。被打断就提前收。 */
  private *swim(sec:number,f:(k:number,t:number)=>[number,number]|void):Co {
    this.glide.cut();
    const at=this.w.t;
    for(;;) {
      const t=this.w.t-at, k=clamp01(t/sec), g=f(k,t);
      if(g) this.goal=g;
      if(k>=1 || this.broken) return;
      yield;
    }
  }
  private hover(t:number,y=225):[number,number] { return [450+205*Math.sin(t*.62),y+38*Math.sin(t*1.24+.6)]; }
  private rest() { this.gapeTo=this.glareTo=0; this.aimed=undefined; this.quick=7; this.danger='none'; this.biting=this.lunging=this.wrapping=this.chasing=false; this.depthTo=0; this.scaleTo=1; this.jet=undefined; }
  /** 游回上面，绕一个弧，不走直线。 */
  private *home(sec=1.1,x=450,y=235):Co {
    const sx=this.x, sy=this.y, side=sx<450?-1:1;
    yield* this.swim(sec,k=>{ const e=smooth(k); if(this.phase>1) this.shed(.16-.02*this.phase,116+8*this.phase); return [mix(sx,x,e)+side*130*Math.sin(e*PI),mix(sy,y,e)]; });
  }

  /** 咬：脖子往后一缩，盯着人，忽然窜下来合嘴。 */
  private *bite(quick=1):Co {
    this.cast++;
    const {w,sea}=this, from={x:this.x,y:this.y}, p=w.player;
    const wind=[0,.85,.76,.68,.78][this.phase]*quick*w.difficulty.warn;
    let tx=p.x, ty=p.y;
    this.gapeTo=1; this.glareTo=1; this.quick=9;
    w.sfx('boss:inhale',{vol:.8,lead:wind,pan:(this.x-450)/600});
    yield* this.swim(wind,k=>{
      if(k<.72) { tx=mix(tx,p.x,.4); ty=mix(ty,p.y,.4); }
      if(this.phase===4 && k>.2) this.biting=true;
      const a=Math.atan2(ty-from.y,tx-from.x), back=130*Math.sin(smooth(k)*PI*.5);
      this.aimed=a;
      if(w.frameNo%3===0) { const m=this.mouth(), q=w.fx.rng.next()*TAU; w.r.partHigh.emitRaw(m.x+Math.cos(q)*90,m.y+Math.sin(q)*90,-Math.cos(q)*230,-Math.sin(q)*230,.36,0,0,4,1,0,0,.6,1.2,1.2,.8,.4,1,1,1); }
      return [from.x-Math.cos(a)*back+26*Math.sin(k*17)*(k*.4),from.y-Math.sin(a)*back*.8];
    });
    if(this.broken) return this.rest();
    const sx=this.x, sy=this.y, far=Math.hypot(tx-sx,ty-sy)+40, a=Math.atan2(ty-sy,tx-sx);
    const ex=Math.min(850,Math.max(50,sx+Math.cos(a)*far)), ey=Math.min(1080,sy+Math.sin(a)*far);
    this.danger='head'; this.lunging=this.phase===4;
    w.sfx('rush',{pan:(sx-450)/600});
    yield* this.swim(Math.max(.24,far/2300),k=>{
      const e=k*k*(2.2-1.2*k);
      if(w.frameNo%2===0) sea.splash(this.x,this.y+40,.5);
      return [mix(sx,ex,e)+Math.sin(k*PI)*46*Math.sign(450-sx||1),mix(sy,ey,e)];
    });
    if(this.broken) return this.rest();
    this.gapeTo=0;
    w.sfx('boss:jaws',{pan:(ex-450)/600});
    slam(w,this.x,this.y+50,.7,{dirX:Math.cos(a),dirY:Math.sin(a),color:[.8,1.4,1.4],sound:'boss:surf'});
    sea.splash(this.x,this.y+50,1.7);
    if(this.phase>=2) { const m=this.mouth(), n=this.phase*4; for(let i=0;i<n;i++) this.shoot(m.x,m.y,i*TAU/n+.16,132,{shape:'orb',color:'violet',size:11}); }
    yield* this.swim(.1,()=>undefined);
    this.danger='none'; this.biting=this.lunging=false; this.glareTo=.1; this.soft=Math.max(this.soft,[0,1.2,1.05,.95,.85][this.phase]);
    // 咬空了，头在水面上顿一下，才慢慢抬起来。
    const hx=this.x, hy=this.y;
    yield* this.swim([0,1.05,.9,.8,.7][this.phase],k=>[hx+14*Math.sin(k*9),hy-24*smooth(k)]);
    this.rest();
  }

  /** 缠：长身绕着人游一圈半，越收越紧。头和尾之间总有个缺口。最后一段可以一笔划开。 */
  private *coil():Co {
    this.cast++;
    const {w}=this, p=w.player, cx=Math.min(560,Math.max(340,p.x)), cy=Math.min(840,Math.max(640,p.y-20));
    const from=Math.atan2(this.y-cy,this.x-cx), dir=this.x<cx?-1:1, sx=this.x, sy=this.y, R0=350, R1=[0,235,215,205,185][this.phase];
    w.sfx('boss:surf',{vol:.8,pan:(sx-450)/600});
    yield* this.swim(.8,k=>[mix(sx,cx+Math.cos(from)*R0,smooth(k)),mix(sy,cy+Math.sin(from)*R0,smooth(k))]);
    if(this.broken) return this.rest();
    this.danger='whole'; this.glareTo=.6; this.wrapping=this.phase===4;
    yield* this.swim(3.5-.1*this.phase,k=>{
      const a=from+dir*TAU*1.42*k, R=mix(R0,R1,smooth(k*1.1));
      if(w.t>=this.nextShot && this.phase>=2) {
        this.nextShot=w.t+(.22-.02*this.phase)/w.difficulty.count;
        const r=this.eel.at(3+this.shots++%5*4);
        this.shoot(r.x,r.y,Math.atan2(cy-r.y,cx-r.x)+(this.shots%3-1)*.5,88,{shape:'petal',color:'violet',size:12});
      }
      return [cx+Math.cos(a)*R*1.08,cy+Math.sin(a)*R];
    });
    this.rest();
    if(!this.broken) yield* this.home(1.2);
  }

  /** 潜：整条沉进水里，水面上只剩它的影子追着人。影子停住、水鼓起来，再从底下顶出来。 */
  private *dive():Co {
    this.cast++;
    const {w,sea}=this, p=w.player, sx=this.x, sy=this.y;
    this.gapeTo=.2; this.glareTo=.5;
    yield* this.swim(.5,k=>[sx,sy-46*Math.sin(k*PI*.7)]);
    if(this.broken) return this.rest();
    this.depthTo=1; this.scaleTo=.86;
    sea.splash(this.x,this.y+40,1.8); w.sfx('boss:bridge_splash',{take:2,pan:(this.x-450)/600});
    let x=this.x, y=this.y+60;
    yield* this.swim([0,1.7,1.6,1.4,1.25][this.phase],()=>{
      const d=Math.hypot(p.x-x,p.y-y)||1, v=Math.min(d,640*w.dt);
      x+=(p.x-x)/d*v; y+=(Math.min(1040,p.y)-y)/d*v;
      if(w.frameNo%9===0) sea.ripple(this.x,this.y,.5);
      return [x,y];
    });
    if(this.broken) return this.rest();
    // 停住了。水面鼓起来，气泡往上冒。
    const bx=this.x, by=this.y;
    w.sfx('boss:surf',{vol:.9,pan:(bx-450)/600});
    this.glareTo=1.6; this.gapeTo=1;
    yield* this.swim(.64*w.difficulty.warn,k=>{
      if(w.frameNo%5===0) sea.ripple(bx,by,.6+1.1*k);
      if(w.frameNo%2===0) w.r.partHigh.emitRaw(bx+(w.fx.rng.next()-.5)*150,by+(w.fx.rng.next()-.5)*80,0,-70,.5,1,0,5,11,0,0,.7,1.2,1.2,.7,.2,.5,.5,5);
      return [bx,by];
    });
    if(this.broken) return this.rest();
    this.depthTo=0; this.scaleTo=1.42; this.danger='head'; this.pose.depth=.38;
    slam(w,bx,by,1,{dirY:-1,color:[.8,1.5,1.5],sound:'boss:cry_shen'});
    w.sfx('boss:wave',{take:1,pan:(bx-450)/600});
    sea.splash(bx,by,2.6);
    if(p.alive && Math.hypot(p.x-bx,p.y-by)<98) w.sweepHit(this.e,p.x,p.y,40);
    const n=[0,12,14,16,18][this.phase], turnBy=w.rng.next();
    for(let i=0;i<n;i++) if(i%6!==0) this.shoot(bx,by,(i+turnBy)*TAU/n,150,{shape:'orb',size:12,color:i%2?'magenta':'violet'},true);
    yield* this.swim(.3,k=>[bx,by-70*smooth(k)]);
    this.scaleTo=1; this.danger='none'; this.gapeTo=0; this.glareTo=.1; this.soft=Math.max(this.soft,1.15);
    yield* this.swim(.9,k=>[bx+18*Math.sin(k*7),by-70-20*k]);
    this.rest();
    if(!this.broken) yield* this.home(1);
  }

  /** 大浪。先把水往嘴里吸，再一口吐出来推到底。贝、石柱、真楼、船后头才有静水。 */
  private *tide(n:number,fierce=false):Co {
    this.cast++;
    const {w,sea}=this, sx=this.x, sy=this.y;
    this.gapeTo=1; this.glareTo=1.5;
    w.sfx('boss:inhale',{pan:(this.x-450)/600,lead:1.2*w.difficulty.warn});
    if(sea.clam) sea.clam.want=0;
    yield* this.swim(1.2*w.difficulty.warn,(k,t)=>{
      const m=this.mouth();
      if(w.frameNo%2===0) { const a=w.fx.rng.next()*PI, d=240+320*w.fx.rng.next(); w.r.partHigh.emitRaw(m.x+Math.cos(a)*d,m.y+Math.sin(a)*d,-Math.cos(a)*d*1.7,-Math.sin(a)*d*1.7,.55,0,0,5,1.5,0,0,.6,1.1,1.1,.8,.3,.9,.9,1); }
      return [mix(sx,450,smooth(k))+4*Math.sin(t*50)*k,mix(sy,190,smooth(k))-40*smooth(k*1.4-.4)];
    });
    this.gapeTo=.3;
    // 喊出口的那一下让它自己响，浪头不再叠兽吼。
    const said=fierce && shout(w,'shen-wave')>0;
    for(let i=0;i<n && !this.broken;i++) {
      w.sfx('boss:wave',{take:1,vol:1}); if(i || !said) w.sfx('boss:cry_shen',{vol:.6});
      slam(w,450,this.y+90,.75,{color:[.7,1.4,1.4],sound:'explode_m'});
      sea.waves.push({y:this.y+70,speed:[0,350,380,400,430][this.phase]*(fierce?1.12:1),at:w.t,power:1});
      w.journal.event('掀大浪');
      if(fierce) this.scallop(5+this.phase,1.25,146,i%3-1);
      yield* this.swim(i+1<n?1.5:fierce?1.7:2.1,(k,t)=>{ if(fierce || this.phase>1) this.shed(.2-.025*this.phase,150); return [450+60*Math.sin(t*1.4),190+90*Math.sin(clamp01(k*3)*PI)]; });
    }
    if(sea.clam) sea.clam.want=1;
    this.rest();
  }

  /** 珠子没了：先懵一下，再丢下一切去追。追的时候背对着人，后颈的鬃分开，露出一块亮的。 */
  private *fetch():Co {
    const {w,sea}=this, why=this.broken;
    this.broken=undefined;
    this.rest();
    if(this.chaseAt<0) this.chaseAt=w.t;
    if(this.y<-20 || this.y>1000) yield* this.home(.6);
    if(why!=='loose') {
      const sx=this.x, sy=this.y;
      this.gapeTo=.5;
      yield* this.swim(Math.min(1.7,this.soft),(k,t)=>[sx+(450-sx)*.3*k+30*Math.sin(t*2.3)*(1-k),sy+(270-sy)*.4*smooth(k)+44*Math.sin(clamp01(t*2.2)*PI)]);
    }
    if(this.broken==='struck' || this.broken==='parried') return yield* this.fetch();
    this.broken=undefined;
    const p=sea.pearl;
    if(!p || p.state==='nest' || p.state==='held') { this.chaseAt=-1; this.hurtOnce=false; return this.rest(); }
    if(!shout(w,'shen-mine',18)) w.sfx('boss:cry_shen',{vol:.7,pan:(this.x-450)/600});
    this.gapeTo=.55; this.glide.cut(); this.chasing=true;
    const at=this.chaseAt;
    this.cast++; this.lashAt=w.t+.35; this.sprayAt=w.t+.15;
    let x=this.x, y=this.y;
    for(;;) {
      const t=w.t-at, speed=[0,250,285,315,350][this.phase]*(.45+.75*clamp01(t/3)+.35*Math.max(0,t-5)), dx=p.x-x, dy=p.y-70-y, d=Math.hypot(dx,dy)||1, v=Math.min(d,speed*w.dt);
      x+=dx/d*v+Math.cos(t*4.2)*46*w.dt; y+=dy/d*v;
      this.goal=[x,y]; this.aimed=Math.atan2(p.y-this.y,p.x-this.x);
      // 急得一路掉鳞片。
      this.shed(.13-.012*this.phase,118+8*this.phase);
      this.lash(); this.spray();
      if(p.state!=='fly' && p.state!=='toss' && Math.hypot(p.x-this.x,p.y-70-this.y)<54 || t>13) break;
      if(this.broken && this.broken!=='loose') return yield* this.fetch();
      this.broken=undefined;
      yield;
    }
    p.state='held'; p.arc=undefined; p.spat=false; this.chaseAt=-1; this.hurtOnce=false;
    this.gapeTo=0;
    w.sfx('boss:jaws',{vol:.8,pan:(this.x-450)/600});
    w.fx.burst(p.x,p.y,20,200,[1,1.4,1.4],.5);
    w.journal.event('蜃叼回珠子');
    // 叼着往回走，后颈还露着。
    const c=sea.clam;
    yield* this.home(1.25,c?c.x:450,c?c.y-88:225);
    this.chasing=false; this.broken=undefined;
    const wary=this.knocks>=2;
    if(c) {
      sea.settleIn(p); yield* this.swim(.4,()=>undefined);
      if(wary) yield* this.guardPearl(); else { c.want=0; w.sfx('boss:jaws',{vol:.5,pan:(c.x-450)/600}); }
      yield* this.home(.6,450,200);
    } else if(wary && this.phase===4) { this.clutch=w.t+7; this.knocks=0; w.journal.event('用爪护住珠子'); }
    this.rest();
    if(this.phase===3) { yield* this.whirl(4,1.7,this.x<450?1:-1); return; }
    yield* this.tide(this.phase===4?3:2,true);
  }

  /** 连着被打飞几回，它学乖了：两只前爪伸进贝里把珠子扣死，趴在上头朝四面吐水珠。松爪以前拨不动。 */
  private *guardPearl():Co {
    const {w,sea}=this, c=sea.clam!, sx=this.x, sy=this.y, sec=4.6+.4*this.phase;
    this.knocks=0; this.clutch=w.t+sec; this.chasing=false; this.cast++;
    c.want=1;
    w.sfx('boss:jaws',{pan:(c.x-450)/600}); w.sfx('boss:cry_shen',{vol:.6,pan:(c.x-450)/600});
    w.journal.event('用爪护住珠子');
    let a=w.rng.next()*TAU, beat=0, fan=w.t+1.3;
    const dir=this.x<w.player.x?1:-1;
    this.glareTo=.7;
    yield* this.swim(sec,(k,t)=>{
      const e=smooth(t/.7);
      this.gapeTo=.45+.25*Math.sin(t*7);
      if(t>.7 && w.t>=this.nextShot) {
        this.nextShot=w.t+.2/w.difficulty.count; a+=dir*.23; beat++;
        const m=this.mouth(), arms=2+Math.min(2,this.phase);
        for(let i=0;i<arms;i++) this.shoot(m.x,m.y,a+i*TAU/arms,132,{shape:'orb',color:i%2?'magenta':'violet',size:11});
      }
      if(w.t>fan) { fan=w.t+1.5; this.scallop(5,1,150,beat%3-1); }
      return [mix(sx,c.x+26*Math.sin(t*1.7),e),mix(sy,c.y-168+8*Math.sin(t*2.6),e)];
    });
    this.clutch=0; this.glareTo=this.gapeTo=0;
    w.sfx('boss:pearl',{vol:.5,pan:(c.x-450)/600});
  }
  /** 甩：追着追着尾巴一抽，一把鳞片朝人甩过来。 */
  private lash() {
    const {w,eel}=this;
    if(w.t<this.lashAt) return;
    this.lashAt=w.t+(1.25-.13*this.phase)/w.difficulty.count;
    const p=w.player, r=eel.at([15,19,11][this.shots++%3]), n=2+Math.ceil(this.phase/2), a=Math.atan2(p.y-r.y,p.x-r.x);
    if(r.x<10||r.x>890||r.y<30) return;
    for(let i=-n;i<=n;i++) this.shoot(r.x,r.y,a+i*.17,172-9*Math.abs(i),{shape:'needle',color:'magenta',size:13});
    w.fx.burst(r.x,r.y,12,260,[1.4,1,1.5],.4);
    w.sfx('boss:wingbeat',{take:1,vol:.45,pan:(r.x-450)/600});
  }
  /** 身子左右扫，朝外的那一侧泼起一排水花。 */
  private spray() {
    const {w,sea,eel}=this;
    if(w.t<this.sprayAt) return;
    this.sprayAt=w.t+(.5-.05*this.phase)/w.difficulty.count;
    const k=[5,9,13,17][this.shots++%4], r=eel.at(k), side=Math.cos(eel.phase(k))>0?1:-1, a=Math.atan2(r.ny*side,r.nx*side);
    const x=r.x+r.nx*side*r.wide*.5, y=r.y+r.ny*side*r.wide*.5;
    for(let i=-1;i<=1;i++) this.shoot(x,y,a+i*.34,112+16*(i&1),{shape:'orb',color:'violet',size:11});
    sea.splash(x,y,.7);
  }

  /** 走一轮招式，中途被打断就去追珠子，回来接下一轮。 */
  private *act(co:Co):Co {
    this.broken=undefined;
    for(;;) {
      if(this.broken && !this.busy) { co.return(undefined); this.busy=false; yield* this.fetch(); return; }
      if(co.next().done) { if(this.broken) yield* this.fetch(); return; }
      yield;
    }
  }

  // ================================================================ 一、护珠

  private *guarding():Co {
    const {sea,w}=this;
    this.nest();
    sea.prop('coral',165,650); sea.prop('coral',735,690,{at:w.t+.15});
    let n=0;
    for(;;) yield* this.act(this.guard(n++));
  }
  /** 珠子放在当中的贝里。 */
  private nest() {
    const {sea,w}=this;
    sea.clam??={x:450,y:480,at:w.t-1,goneAt:Infinity,lid:1,want:1};
    sea.clam.want=1;
    const p=sea.pearl ?? sea.jewel(450,476,'nest');
    if(p.state!=='nest') { p.spat=false; sea.settleIn(p); }
  }
  private *guard(n:number):Co {
    this.cast++;
    const {w}=this;
    // 绕着珠子转一圈，一路抖鳞片。
    const from=Math.atan2(this.y-400,this.x-450), dir=n%2?1:-1, sx=this.x, sy=this.y;
    yield* this.swim(3.3,k=>{
      const a=from+dir*TAU*.95*smooth(k), e=smooth(k*4);
      this.shed(.17,128);
      return [mix(sx,450+Math.cos(a)*270,e),mix(sy,400+Math.sin(a)*200,e)];
    });
    if(!this.broken) yield* this.home(.8);
    if(this.broken) return;
    this.scallop(6,1.15,150,n%3-1);
    yield* this.swim(.7,()=>this.hover(w.t));
    this.scallop(6,1.15,150,1-n%3);
    yield* this.swim(.7,()=>this.hover(w.t));
    yield* this.bite(); if(this.broken) return;
    yield* this.home(1); if(this.broken) return;
    if(n%2===0) yield* this.dive();
    else { yield* this.bite(.9); if(!this.broken) yield* this.home(.9); if(!this.broken) yield* this.tide(1); }
  }

  // ================================================================ 二、海市

  private *market():Co {
    const {sea,w}=this;
    sea.sink('coral');
    this.nest();
    // 先吐一大口雾，雾里走出别的龙。
    this.gapeTo=1; w.sfx('boss:inhale',{lead:1.3}); w.sfx('boss:wingbeat',{vol:.6});
    yield* this.swim(1.3,(k,t)=>{
      const m=this.mouth();
      if(w.frameNo%2===0) sea.mist(m.x+(w.fx.rng.next()-.5)*60,m.y+30,3,330);
      return [450+260*Math.sin(t*2.6),210+20*Math.sin(k*9)];
    });
    this.gapeTo=0;
    let n=0;
    for(;;) { this.town(n); yield* this.act(this.street(n++)); }
  }
  /** 升起一条街。真楼两座，假楼一两座。 */
  private town(n:number) {
    const {sea,w}=this;
    sea.clearTowers();
    const spots=[[[190,640],[710,640],[450,770]],[[180,740],[450,680],[720,740]],[[250,650],[650,700],[120,800],[780,820]]][n%3];
    const first=Math.floor(w.rng.next()*spots.length);
    spots.forEach((_,i)=>{ const [x,y]=spots[(i+first)%spots.length]; sea.tower(x,y,i<2,.4+.12*i); });
    w.sfx('boss:wave',{vol:.8}); w.sfx('boss:light_street',{vol:.7});
    this.conjure(n?2:1);
  }
  private conjure(count:number) {
    const {w,sea}=this;
    for(let i=this.ghosts.length;i<count;i++) {
      const pose=still(), eel=new Eel(), glide=new Glide(9), seed=this.ghosts.some(g=>g.seed>4)?2.2:5.1, x=seed>4?150:750;
      pose.x=x; pose.y=190; eel.place(x,190,seed>4?-.6:.6); glide.place(x,190);
      sea.mist(x,190,26,200);
      this.ghosts.push({eel,pose,glide,show:0,glow:.15,goal:[x,190],pierced:0,seed,busy:false});
      w.sfx('boss:paper_open',{vol:.5,pan:(x-450)/600});
    }
  }
  /** 假龙散成一团雾。 */
  private fade(g:Phantom) {
    const {sea,w}=this;
    this.ghosts=this.ghosts.filter(q=>q!==g);
    for(let k=0;k<LINKS;k+=2) { const r=g.eel.at(k); sea.mist(r.x,r.y,3,90); }
    sea.mist(g.pose.x,g.pose.y,24,170);
    w.sfx('boss:bridge_splash',{take:2,vol:.8,pan:(g.pose.x-450)/600});
  }
  private *street(n:number):Co {
    const {w}=this;
    if(this.y>330) yield* this.home(.9);
    yield* this.swim(1.2,()=>this.hover(w.t,215)); if(this.broken) return;
    this.scallop(7,1.25,155,n%3-1);
    yield* this.pounce(); if(this.broken) return;
    yield* this.home(.9); if(this.broken) return;
    yield* this.spout(n%2?1:-1); if(this.broken) return;
    yield* this.rain(n%2?-1:1); if(this.broken) return;
    this.conjure(n?2:1);
    yield* this.swim(.9,()=>this.hover(w.t,215)); if(this.broken) return;
    yield* this.pounce(); if(this.broken) return;
    yield* this.home(.9);
    if(!this.broken && n) yield* this.coil();
  }
  /** 几条龙先后扑下来。假的扑到身上只是一团雾，真的水里有影子。 */
  private *pounce():Co {
    const {w}=this, fakes=[...this.ghosts], turnAt=Math.floor(w.rng.next()*(fakes.length+1));
    for(let i=0;i<=fakes.length;i++) {
      if(i===turnAt) yield* this.bite();
      else { const g=fakes[i>turnAt?i-1:i]; if(g && this.ghosts.includes(g)) { this.e.run(this.haunt(g)); yield* this.swim(.7,()=>this.hover(w.t,215)); } }
      if(this.broken) return;
    }
  }
  private *haunt(g:Phantom):Co {
    const {w}=this, p=w.player, sx=g.pose.x, sy=g.pose.y, t0=w.t;
    let tx=p.x, ty=p.y;
    g.busy=true; g.glide.cut();
    while(w.t-t0<.6) { const k=(w.t-t0)/.6, a=Math.atan2(ty-sy,tx-sx); tx=mix(tx,p.x,.3); ty=mix(ty,p.y,.3); g.aim=a; g.glow=.4+.8*k; g.goal=[sx-Math.cos(a)*110*smooth(k),sy-Math.sin(a)*90*smooth(k)]; yield; }
    const bx=g.pose.x, by=g.pose.y, t1=w.t, T=.36;
    w.sfx('rush',{vol:.6,pan:(bx-450)/600});
    g.glide.cut();
    while(w.t-t1<T) { const k=(w.t-t1)/T, e=k*k; g.goal=[mix(bx,tx,e),mix(by,ty,e)]; yield; }
    if(this.ghosts.includes(g)) this.fade(g);
  }

  /** 横穿天顶，鳞片一排排直落。真楼底下是干的，假楼几下就给打散了。 */
  private *rain(dir:number):Co {
    this.cast++;
    const {w}=this, sx=this.x, sy=this.y;
    yield* this.swim(.8,k=>[mix(sx,450-dir*470,smooth(k)),mix(sy,150,smooth(k))]);
    if(this.broken) return;
    w.sfx('boss:wingbeat',{pan:-dir*.7});
    let row=0;
    yield* this.swim(3.2,k=>{
      if(w.t>=this.nextShot) {
        this.nextShot=w.t+.18/w.difficulty.count;
        const c=row++%3;
        for(let i=0;i<LINKS;i+=3) {
          const r=this.eel.at(i+c), col=Math.round(r.x/50);
          if(r.x>20 && r.x<880 && r.depth<.3 && (col+row)%4!==0) this.shoot(col*50,r.y+34,PI/2,250,{shape:'needle',size:13},w.player.y-r.y>240);
        }
        if(row%4===0) w.sfx('enemy_shot',{vol:.4,pan:(this.x-450)/600});
      }
      return [450-dir*470+dir*940*k,150+34*Math.sin(k*TAU*1.5)];
    });
    if(!this.broken) yield* this.home(.8,450+dir*120,215);
  }

  /** 水柱：嘴边先滴出一缕细水，再喷成一柱慢慢扫过去。撞上真楼就断，假楼一冲就散。 */
  private *spout(dir:number):Co {
    this.cast++;
    const {w,sea}=this, sx=this.x, sy=this.y, p=w.player;
    this.gapeTo=1; this.glareTo=1.8;
    w.sfx('boss:inhale',{pan:(this.x-450)/600,lead:1.15*w.difficulty.warn});
    const start=PI/2+dir*1.02, T=2.7-.15*(this.phase-2);
    const j:Jet=this.jet={x:sx,y:sy,angle:start,length:0,load:0,power:0};
    const lay=()=>{
      const m=this.mouth(); j.x=m.x; j.y=m.y; this.aimed=j.angle;
      // 自家的贝就在嘴边，水从它上头过去。
      const s=sea.occluded(m.x,m.y,m.x+Math.cos(j.angle)*1500,m.y+Math.sin(j.angle)*1500,j.load<1?0:10);
      j.length=s?s.far+14:1500;
      return s;
    };
    yield* this.swim(1.15*w.difficulty.warn,(k,t)=>{ j.load=.98*k; lay(); return [mix(sx,450,smooth(k))+3*Math.sin(t*46)*k,mix(sy,180,smooth(k))]; });
    if(this.broken) return this.rest();
    j.load=1;
    w.sfx('boss:wave',{take:1,vol:1.1}); w.sfx('boss:paper_stream',{vol:.6}); w.fx.impulse(0,-10); w.fx.shake(.3);
    w.journal.event('喷水柱');
    yield* this.swim(T,k=>{
      j.power=Math.min(1,k*9)*Math.min(1,(1-k)*8);
      j.angle=start-dir*2.04*smooth(k*.9+.05);
      const s=lay(), cx=Math.cos(j.angle), cy=Math.sin(j.angle);
      if(s) {
        if(s.tower) s.tower.hitAt=w.t;
        if(w.frameNo%2===0) { w.fx.burst(j.x+cx*j.length,j.y+cy*j.length,5,380,[.9,1.4,1.4],.4); sea.splash(j.x+cx*j.length,j.y+cy*j.length,.7); }
      }
      for(const q of sea.towers) if(!q.real && Math.abs(-(q.x-j.x)*cy+(q.y-j.y)*cx)<60 && (q.x-j.x)*cx+(q.y-j.y)*cy<j.length) sea.dispel(q);
      if(w.frameNo%7===0) w.fx.shake(.07);
      if(w.frameNo%2===0) { const u=w.fx.rng.next(); sea.splash(j.x+cx*j.length*u,j.y+cy*j.length*u,.5); }
      const dx=p.x-j.x, dy=p.y-j.y, along=dx*cx+dy*cy, off=Math.abs(-dx*cy+dy*cx);
      if(p.alive && j.power>.5 && along>20 && along<j.length && off<20+14*along/900) w.sweepHit(this.e,p.x,p.y,24);
      return [450+20*Math.sin(k*9),180-14*j.power];
    });
    this.jet=undefined; this.gapeTo=.2; this.glareTo=0; this.soft=Math.max(this.soft,1.2);
    const hx=this.x, hy=this.y;
    yield* this.swim(1,k=>[hx+16*Math.sin(k*8),hy+46*smooth(k)]);
    this.rest();
  }

  // ================================================================ 三、合壳

  private *closing():Co {
    const {sea,w}=this;
    for(const g of [...this.ghosts]) this.fade(g);
    sea.clearTowers(); sea.waves.length=0; sea.sink();
    if(sea.clam && sea.clam.goneAt===Infinity) sea.clam.goneAt=w.t;
    const p=sea.pearl ?? sea.jewel(this.x,this.y,'held');
    p.state='held'; p.arc=undefined;
    let n=0;
    for(;;) yield* this.act(this.clamp(n++));
  }
  private *clamp(n:number):Co {
    const {w,sea}=this;
    // 石柱和沉船从两侧壳唇的豁口里浮上来。那儿夹不到，得推到当中去。
    const got=(k:Prop['kind'])=>sea.props.find(b=>b.kind===k && b.state!=='caged' && b.state!=='leave' && b.state!=='sink');
    const c0=got('coral'), b0=got('boat'), l=c0 ? c0.x<450?828:72 : b0 ? b0.x<450?72:828 : n%2?72:828;
    if(!c0) sea.prop('coral',900-l,560);
    if(!b0) sea.prop('boat',l,650,{lit:0,size:.94});
    if(this.y>330) yield* this.home(.9);
    if(sea.pearl && sea.pearl.state!=='held') yield* this.collect(); if(this.broken) return;
    yield* this.skip(); if(this.broken) return;
    yield* this.bite(.95); if(this.broken) return;
    yield* this.home(.8); if(this.broken) return;
    // 开始合。铰链一声一声地响，壳唇从两头压过来。
    this.busy=true; this.cast++;
    const T=5*w.difficulty.warn, sx=this.x, sy=this.y, from=this.phi;
    this.glareTo=.7;
    w.journal.event('开始合壳'); shout(w,'shen-close');
    let creak=0, drip=0, prop:Prop|undefined, pearl=false;
    yield* this.press(T,k=>{
      const e=k*k*(.55+.45*k);
      this.phi=from*(1-e); this.strain=.25+.4*k;
      this.goal=[mix(sx,450,smooth(k*2)),mix(sy,150,smooth(k*2))-140*smooth(k*1.6-.5)];
      if(k*7>creak) { creak++; w.sfx('boss:hinge',{vol:.55+.4*k,pan:creak%2?-.5:.5}); w.fx.shake(.08+.1*k); }
      if(w.t>=this.nextShot) {
        this.nextShot=w.t+(.34-.08*k)/w.difficulty.count;
        const x=TEETH[drip%5], side=drip++%2?1:-1, y=lip(x,this.phi,side);
        this.shoot(x,y+side*16,side*PI/2+(w.rng.next()-.5)*.5,104,{shape:'orb',color:'violet',size:12});
        this.shoot(900-x,y+side*16,side*PI/2+(w.rng.next()-.5)*.5,104,{shape:'orb',size:12});
      }
      // 两侧豁口里夹不着，推到当中才咬得住。
      for(const b of sea.props) if(b.state==='float' && Math.abs(b.x-450)<300) {
        // 壳唇顶着东西一起走，直到两头都咬住。
        const half=TALL[b.kind]*b.size/2, top=lip(b.x,this.phi,1)+half, low=lip(b.x,this.phi,-1)-half;
        if(top>=low) { prop=b; return true; }
        b.y=Math.min(low,Math.max(top,b.y));
      }
      const q=sea.pearl;
      if(q && q.state!=='held' && Math.abs(q.x-450)<300) {
        const half=TALL.pearl/2, top=lip(q.x,this.phi,1)+half, low=lip(q.x,this.phi,-1)-half;
        if(top>=low) { pearl=true; return true; }
        q.y=Math.min(low,Math.max(top,q.y));
      }
      return false;
    });
    if(prop || pearl) yield* this.jammed(prop); else yield* this.crush();
    this.busy=false;
    if(this.broken) return;
    yield* (n%2?this.coil():this.dive());
    if(this.broken) return;
    yield* this.whirl(4,2.2,n%2?1:-1);
  }

  /** 没人碰珠子，它自己去把珠子衔起来。 */
  private *collect():Co {
    const {w,sea}=this, p=sea.pearl!, sx=this.x, sy=this.y;
    this.gapeTo=.6;
    yield* this.swim(1,k=>[mix(sx,p.x,smooth(k)),mix(sy,p.y-74,smooth(k))]);
    if(this.broken) return this.rest();
    p.state='held'; p.arc=undefined; this.gapeTo=0;
    w.sfx('boss:jaws',{vol:.6,pan:(this.x-450)/600});
    yield* this.home(1);
  }

  /** 壳动的时候不管别的，只认撑住了没有。 */
  private *press(sec:number,f:(k:number)=>boolean):Co {
    const at=this.w.t;
    this.glide.cut();
    for(;;) {
      const k=clamp01((this.w.t-at)/sec);
      if(f(k)) return;
      this.shoulder();
      if(k>=1) return;
      yield;
    }
  }
  /** 壳唇碰到人就推着人走，只有合死那一下才夹人。 */
  private shoulder() {
    const p=this.w.player, top=lip(p.x,this.phi,1)+18, low=lip(p.x,this.phi,-1)-18;
    if(top<low) p.y=Math.min(low,Math.max(top,p.y));
  }

  /** 卡住了。壳咬得咯咯响，咬合处崩出裂缝；它从壳缝里探出头来啃，正好打。 */
  private *jammed(b?:Prop):Co {
    const {w,sea}=this, q=sea.pearl!, at0=b ?? q, y0=()=>(lip(at0.x,this.phi,1)+lip(at0.x,this.phi,-1))/2;
    if(b) { b.state='prop'; b.at=w.t; b.vx=b.vy=0; } else { q.vx=q.vy=0; }
    const phi=this.phi, x=Math.min(700,Math.max(200,at0.x+(at0.x<450?1:-1)*270)), hold=b?4.8:3.2, from=this.crack;
    this.strain=1;
    this.recall();
    slam(w,at0.x,y0(),.85,{dirY:0,color:[1.5,1.2,.6],sound:'explode_m'});
    w.sfx(b?.kind==='boat'?'plank':'boss_part',{pan:(at0.x-450)/600});
    w.journal.event(b?b.kind==='coral'?'石柱卡住巨壳':'沉船卡住巨壳':'珠子卡住巨壳');
    this.wound(230);
    this.poke=true; this.tucked=1; this.aimed=undefined; this.depthTo=0;
    this.gapeTo=.8; this.soft=hold;
    this.glide.place(x,400); this.pose.x=x; this.pose.y=400; this.pose.angle=0;
    const at=w.t;
    for(;;) {
      const t=w.t-at, k=clamp01(t/hold);
      this.phi=phi+.012*Math.sin(t*23)*(1-k);
      this.strain=1-.3*k; this.crack=Math.min(3,from+smooth(t*1.6)); this.leak=.35*smooth(t*2)*(1-.5*k);
      at0.y+=(y0()-at0.y)*.3;
      this.goal=[x+20*Math.sin(t*3.1),mix(400,y0()-86,smooth(t*2.4))+12*Math.sin(t*5.3)];
      if(w.frameNo%32===0) { w.sfx('boss:hinge',{vol:.6,pan:(at0.x-450)/600}); w.fx.shake(.1); w.fx.burst(at0.x+(w.fx.rng.next()-.5)*150,at0.y+(w.fx.rng.next()<.5?-70:70),6,200,[1.4,1.2,.7],.4); }
      if(t>1.4 && w.frameNo%48===0) this.scallop(4,.95,130,9);
      this.shoulder();
      if(k>=1) break;
      yield;
    }
    this.poke=false; this.soft=0; this.leak=.12;
    this.glide.place(450,60); this.pose.x=450; this.pose.y=60; this.goal=[450,150]; this.eel.place(450,60,0);
    w.sfx('boss:hinge'); w.fx.impulse(0,-10);
    if(b?.kind==='coral') {
      // 石柱给咬断了。
      sea.props=sea.props.filter(o=>o!==b);
      w.fx.explosion(b.x,b.y,'m','fire'); w.fx.burst(b.x,b.y,40,420,[1.5,.6,.45],.8); w.sfx('boss_part',{pan:(b.x-450)/600}); sea.splash(b.x,b.y+50,1.5);
    } else if(b) sea.sail(b);
    yield* this.reopen(1);
  }

  /** 没卡住：唇碰唇。只有两侧的豁口还留着空当。 */
  private *crush():Co {
    const {w}=this, p=w.player;
    this.phi=0; this.strain=0;
    slam(w,450,600,1,{dirY:1,color:[1.2,1.3,1.3],sound:'explode_l'});
    w.sfx('boss:jaws'); w.sfx('boss:hinge');
    for(let i=0;i<9;i++) w.fx.burst(60+i*98,600,12,420,[1,1.3,1.3],.6);
    w.journal.event('巨壳合死');
    if(p.alive && opening(p.x,0)<70) w.sweepHit(this.e,p.x,p.y,30);
    yield* this.press(.7,()=>false);
    yield* this.reopen(1.2);
  }
  private *reopen(sec:number):Co {
    const from=this.phi;
    yield* this.press(sec,k=>{ this.phi=mix(from,AJAR,smooth(k)); this.strain*=.94; this.goal=[450,mix(100,235,smooth(k*1.4-.4))]; return false; });
    this.tucked=0; this.rest();
  }

  /** 气急了，把珠子朝人吐过来，打水漂似的跳两下，最后滚到边上的豁口里。 */
  private *skip():Co {
    this.cast++;
    const {w,sea}=this, p=w.player, sx=this.x, sy=this.y, q=sea.pearl;
    if(!q || q.state!=='held') return;
    this.gapeTo=1; this.glareTo=1.5;
    w.sfx('boss:inhale',{vol:.9,lead:.75*w.difficulty.warn,pan:(this.x-450)/600});
    let a=PI/2;
    yield* this.swim(.75*w.difficulty.warn,k=>{ a=Math.atan2(p.y-this.y,p.x-this.x); this.aimed=a; return [sx-Math.cos(a)*90*smooth(k),sy-Math.sin(a)*70*smooth(k)]; });
    if(this.broken) return this.rest();
    const m=this.mouth(), reach=Math.min(980,Math.hypot(p.x-m.x,p.y-m.y)+150);
    q.x=m.x; q.y=m.y; q.spat=true;
    this.gapeTo=.2;
    w.sfx('boss:pearl',{pan:(m.x-450)/600}); w.sfx('rush',{vol:.7,pan:(m.x-450)/600});
    for(let i=1;i<=3;i++) {
      if(i<3) sea.toss(q,Math.min(810,Math.max(90,m.x+Math.cos(a)*reach*i/2)),Math.min(1000,m.y+Math.sin(a)*reach*i/2),.46,90);
      else sea.toss(q,q.x<450?66:834,Math.min(860,Math.max(760,q.y)),.5,60);
      yield* this.swim(i<3?.47:.51,(_,t)=>{ if(p.alive && q.z<74 && Math.hypot(p.x-q.x,p.y-q.y)<50) w.sweepHit(this.e,p.x,p.y,40); return [sx,sy+36*Math.sin(clamp01(t*3)*PI)]; });
      if(this.broken || q.arc) break;
      slam(w,q.x,q.y,.42,{color:[1.1,1.4,1.4],sound:'boss:pearl'});
      w.sfx('boss:bridge_splash',{take:2,vol:.6,pan:(q.x-450)/600});
      sea.splash(q.x,q.y,1.4);
      for(let j=0;j<9;j++) this.shoot(q.x,q.y,j*TAU/9+i*.4,118,{shape:'orb',color:'violet',size:11},true);
    }
    q.spat=false;
    this.rest();
  }

  // ================================================================ 四、醒梦

  private *waking():Co {
    const {sea,w}=this;
    if(this.dawn<.5) yield* this.bursting();
    if(!sea.pearl) sea.jewel(this.x,this.y,'held');
    shout(w,'shen-rage');
    let n=0;
    for(;;) yield* this.act(this.rage(n++));
  }

  /** 壳撑到了头：先黑下来，裂缝越爬越多，天光从缝里往外挤；然后整只壳炸开，船一条条浮出水面。 */
  private *bursting():Co {
    const {w,sea}=this, from=this.phi;
    this.ready=false; this.arm(false); this.busy=true;
    sea.sink(); sea.waves.length=0; w.clearBullets(true);
    if(sea.pearl) { sea.pearl.state='held'; sea.pearl.arc=undefined; sea.pearl.spat=false; }
    const c0=this.crack, d0=this.dusk;
    let creak=0;
    yield* this.press(1.9,k=>{
      this.phi=mix(from,.4,smooth(k*1.15)); this.strain=.4+.6*k;
      this.crack=mix(c0,4,smooth(k)); this.leak=smooth(k*1.1-.1); this.dusk=mix(d0,.85,smooth(k*1.6));
      this.goal=[450,mix(200,20,smooth(k*1.5))]; this.show=1-smooth(k*2-.9);
      if(k*9>creak) { creak++; w.sfx('boss:hinge',{vol:.6+.4*k,pan:creak%2?-.4:.4}); w.fx.shake(.1+.25*k); w.fx.burst(150+600*w.fx.rng.next(),w.fx.rng.next()<.5?330:870,8,240,[1.6,1.35,.8],.5); }
      return false;
    });
    this.burstAt=w.t; this.burstPhi=this.phi; this.shards=shatter(this.phi,()=>w.fx.rng.next()); this.phi=AWAY; this.strain=this.crack=this.leak=0;
    slam(w,450,600,1,{dirY:-1,color:[1.6,1.4,.9],sound:'explode_l'});
    w.sfx('boss_part'); w.sfx('boss:bronze',{vol:.8}); w.sfx('boss:light_street'); w.sfx('boss:wave',{take:1});
    w.fx.flash(.5); w.fx.shockwave(450,600,950,22,1.3); w.moves.hitstop(.1); w.fx.shake(.7);
    w.journal.event('巨壳碎裂');
    // 关着的船先沉一下，再从碎壳底下冒上来。
    sea.props=sea.props.filter(b=>b.kind!=='boat');
    const fleet=this.berths();
    const at=w.t;
    let up=0, back=false;
    for(;;) {
      const t=w.t-at;
      this.dawn=smooth(t/.5); this.sky=smooth(t*2.2)*(1-.78*smooth((t-1.8)/2)); this.dusk=.85*(1-smooth(t/.9)); this.haze=mix(.3,.16,smooth(t));
      while(up<fleet.length && t>.55+up*.26) { const [x,y,size]=fleet[up++]; sea.prop('boat',x,y,{size,lit:0}); w.sfx('boss:boat_free',{vol:.5,pan:(x-450)/600}); }
      sea.props.forEach((b,i)=>{ if(b.kind==='boat' && b.state==='float') b.lit=Math.min(1,b.lit+w.dt*(1.1-.08*i)); });
      if(t>2.5 && !back) {
        back=true;
        this.glide.place(450,120); this.pose.x=450; this.pose.y=120; this.eel.place(450,120,0); this.pose.depth=.9; this.depthTo=0; this.glide.cut();
        sea.splash(450,210,2.4); slam(w,450,200,.8,{color:[.8,1.4,1.4],sound:'boss:cry_shen'}); w.sfx('boss:wave',{take:1,vol:.7});
      }
      if(back) { this.show=smooth((t-2.5)*3); this.goal=[450,mix(120,235,smooth((t-2.5)*1.2))]; }
      if(t>=3.6) break;
      yield;
    }
    this.show=1; this.busy=false; this.broken=undefined; this.rest();
    this.ready=true; this.arm(true);
  }
  /** 浮上来的船停在哪：两条在当中能挡浪，其余靠边。 */
  private berths():[number,number,number][] { return [[235,650,.92],[665,720,.92],[84,430,.66],[816,460,.66],[80,900,.7],[822,960,.7]]; }

  private *rage(n:number):Co {
    const {w,sea}=this;
    if(this.y>340) yield* this.home(.8);
    const p=sea.pearl;
    if(p && p.state!=='held') { this.broken='loose'; return; }
    // 挡浪的船漂远了就慢慢划回来。
    yield* this.swim(n?.4:1,()=>this.hover(w.t,215)); if(this.broken) return;
    this.scallop(8,1.3,168,n%3-1);
    yield* this.bite(); if(this.broken) return;
    yield* this.home(.75); if(this.broken) return;
    yield* this.whirl(6,2.6,n%2?1:-1); if(this.broken) return;
    yield* this.coil(); if(this.broken) return;
    if(n%2) yield* this.dive(); else yield* this.spout(w.player.x<450?1:-1);
    if(this.broken) return;
    this.scallop(9,1.4,172,1-n%3);
    yield* this.bite(.85); if(this.broken) return;
    yield* this.home(.75); if(this.broken) return;
    yield* this.tide(2);
  }

  // ================================================================ 开场、换段、收场

  private cage() { for(const [x,y] of CAGE) this.sea.prop('boat',x,y,{state:'caged',size:.62,lit:.55}); }

  /** 平静的水面，当中一只贝，贝里一颗珠子。玩家拨它一下，才知道是谁的。 */
  private *prologue():Co {
    const {w,sea}=this;
    w.music(null,.9);
    this.haze=.5; this.dusk=.12;
    this.cage();
    sea.clam={x:450,y:480,at:w.t-1,goneAt:Infinity,lid:1,want:1};
    const p=sea.jewel(450,476,'nest'), began=w.t;
    this.say([['墨鸢','丢了的船都在这儿，叫也没人应。',2.6],['小满','贝里有颗珠子，我拨一下看看。',2.4]]);
    let ask=Infinity;
    for(;;) {
      const t=w.t-began;
      this.veil=smooth(t/1.2);
      w.player.ink=Math.max(w.player.ink,.6);
      if(!this.talking && ask===Infinity) ask=w.t;
      if(this.opened) break;
      // 等久了，小满自己拨。
      if(w.t-ask>6) { sea.launch(p,-PI/2+.5); this.opened=true; break; }
      yield;
    }
    this.veil=1; this.queue.length=0;
    const at=w.t;
    this.score.prepare(1);
    while(w.t-at<.8) yield;
    // 水底下一道长影追着珠子过去，顶出水面，一口叼住。两片壳从天边和脚底扣过来，停在半空。
    w.sfx('boss:cry_shen',{vol:.9}); w.sfx('boss:hinge'); w.fx.shake(.4);
    const sx=p.x<450?820:80;
    this.glide.place(sx,900); this.pose.x=sx; this.pose.y=900; this.pose.depth=this.depthTo=1; this.eel.place(sx,900,PI*.8);
    const t1=w.t;
    let up=false, shut=false;
    this.gapeTo=1;
    for(;;) {
      const t=w.t-t1, k=smooth(t/1.15);
      this.show=smooth(t*3);
      this.phi=t<1.25?mix(AWAY,.75,smooth(t/1.25)**1.5):mix(.75,AJAR,smooth((t-1.4)/1.3));
      this.strain=t<1.3?.5:0;
      if(t>1.2 && !shut) { shut=true; w.sfx('boss:hinge'); }
      this.haze=mix(.5,.2,smooth(t/2)); this.dusk=mix(.12,0,smooth(t/2));
      if(p.state!=='held') this.goal=[mix(sx,p.x,k),mix(900,p.y-74,k)];
      if(t>1.1 && !up) {
        up=true; this.score.play(1); this.depthTo=0; this.pose.depth=.5; this.scaleTo=1.3; p.state='held'; p.arc=undefined; this.gapeTo=0;
        w.sfx('boss:wave',{take:1}); slam(w,p.x,p.y,.9,{dirY:-1,color:[.8,1.5,1.5],sound:'boss:wave'}); w.sfx('boss:jaws'); sea.splash(p.x,p.y+30,2.6);
        this.glide.cut();
      }
      if(up) { if(t>1.7) this.scaleTo=1; const e=smooth((t-1.1)/1.5); this.goal=[mix(this.goal[0],450+150*Math.sin(t*1.6),e*.12),mix(this.goal[1],392,e*.12)]; }
      if(t>2.8) break;
      yield;
    }
    sea.settleIn(p); sea.clam.want=0;
    this.talkUntil=w.t+shout(w,'shen-1')+.3;
    this.say([['蜃','船放出去，天城就要来抓人！我不放！',2.8]]);
    this.glide.cut();
    const t2=w.t;
    while(this.talking || w.t-t2<1) { const [x,y]=this.hover(w.t-t2+2.5); this.goal=[x,y]; this.gapeTo=Math.sin(w.t*9)>0?.4:.1; yield; }
    this.gapeTo=0;
  }

  /** 从某一段直接起练：场面补齐，龙从上面游进来。 */
  private *arrive(n:number):Co {
    const {w,sea}=this;
    this.veil=1; this.haze=.2; this.phi=n===4?AWAY:AJAR; this.show=1; this.opened=true; this.phase=n;
    if(n===4) { this.dawn=1; this.sky=.22; for(const [x,y,size] of this.berths()) sea.prop('boat',x,y,{size,state:'float'}); }
    else this.cage();
    this.pose.depth=this.depthTo=0;
    this.glide.place(180,-220); this.pose.x=180; this.pose.y=-220; this.eel.place(180,-220,0);
    if(n>2) sea.jewel(180,-150,'held');
    const at=w.t;
    while(w.t-at<1.35) { const k=smooth((w.t-at)/1.35); this.goal=[mix(180,520,k)+90*Math.sin(k*PI),mix(-220,235,k)]; yield; }
  }

  /** 打掉一段：身子一软，往后翻开，水面跟着荡一圈。 */
  loosen() {
    const {w,sea}=this;
    this.score.turn(this.phase);
    this.chaseAt=-1; this.hurtOnce=false; this.knocks=0; this.clutch=0;
    this.quiet();
    this.soft=1.2; this.pose.flash=.8;
    w.sfx('boss:cry_shen',{pan:(this.x-450)/600}); w.sfx('boss:wave',{take:1,vol:.7});
    w.fx.shockwave(this.x,this.y,420,14,.7); w.fx.burst(this.x,this.y,40,420,[1.1,1.4,1.4],.8); w.fx.impulse(0,-10);
    sea.waves.length=0;
    this.glide.cut(); this.goal=[mix(this.x,450,.4),Math.min(300,Math.max(190,this.y-70))];
  }
  private quiet() {
    this.rest(); this.broken=undefined; this.busy=false; this.strain=0;
    for(const g of [...this.ghosts]) this.fade(g);
    if(this.poke) { this.poke=false; this.tucked=0; this.glide.place(450,150); this.pose.x=450; this.pose.y=150; this.goal=[450,200]; this.eel.place(450,150,0); }
    this.tucked=0;
    for(const b of this.sea.props) if(b.state==='prop') { b.state='float'; b.at=this.w.t; }
    if(this.sea.pearl) this.sea.pearl.spat=false;
    if(this.phi<AJAR) this.springing=true;
  }
  /** 换段时壳要是还合着，自己弹开；各段的光和雾慢慢换过去。 */
  private *easing():Co {
    const look=[[.92,.96,.98,.2,0],[.92,.96,.98,.2,0],[.86,.92,.95,.5,.06],[.8,.84,.92,.2,.2],[.98,1,.98,.14,0]] as const;
    for(;;) {
      const {dt}=this.w;
      if(this.springing) { this.phi=Math.min(AJAR,this.phi+dt*1.1); if(this.phi>=AJAR) this.springing=false; }
      if(this.phase>0 && !this.busy) {
        const l=look[this.phase], k=1-Math.exp(-dt*1.2);
        for(let i=0;i<3;i++) this.mood[i]+=(l[i]-this.mood[i])*k;
        this.haze+=(l[3]-this.haze)*k; this.dusk+=(l[4]-this.dusk)*k;
      }
      yield;
    }
  }

  private *fight(n:number):Co {
    const {w}=this;
    this.phase=n; this.nextShot=w.t+.6; this.broken=undefined;
    this.e.data.phaseIndex=n;
    this.ready=true; this.arm(true);
    this.score.play(n);
    try { yield* [this.guarding,this.market,this.closing,this.waking][n-1].call(this); }
    finally { this.ready=false; this.arm(false); this.quiet(); }
  }

  *play():Co {
    const {w,e}=this, start=e.data.startPhase ?? 1;
    e.run(this.live()); e.run(this.easing());
    if(start===1) yield* this.prologue(); else yield* this.arrive(start);
    let won=false;
    for(let n=start;n<=4;n++) won=yield* w.phase(e,{name:'蜃 · '+MIRAGE_PHASES[n-1],hp:HP[n-1],time:TIME[n-1]},()=>this.fight(n));
    e.data.bossResult=won?'broken':'survived';
  }

  /** 收场。它还想把船拢住，看见船上灯都点着、人都好好的，慢慢松开了身子。 */
  *farewell(won:boolean):Co {
    const {w,sea,e}=this;
    won=won && e.data.bossResult!=='survived';
    this.quiet(); this.arm(false); this.ready=false; this.phase=0; this.springing=false; this.phi=AWAY; this.crack=0;
    sea.waves.length=0; sea.clearTowers(); this.queue.length=0;
    const boats=sea.props.filter(b=>b.kind==='boat' && b.state!=='leave' && b.state!=='sink');
    for(const [x,y,size] of this.berths().slice(boats.length)) boats.push(sea.prop('boat',x,y,{size}));
    const p=sea.pearl ?? sea.jewel(this.x,this.y,'held');
    p.state='held'; p.arc=undefined;
    if(won) this.score.finish(); else w.music('clear',1.2);
    this.glide.cut();
    // 护着当中那条船盘成一圈。灯一盏盏亮起来，它抬头看。
    const cx=450, cy=480, sx=this.x, sy=this.y, hug=sea.prop('boat',cx,cy,{size:.86,lit:0});
    let freed=-1;
    boats.push(hug);
    for(const b of boats) b.lit=Math.min(b.lit,.25);
    this.say(won ? [
      ['小满','你看，人都好好的，一个也没少。',2.8],
      ['蜃','那你带他们走吧，珠子也给你。',3],
    ] : [
      ['蜃','我没力气了……船你带走吧。',3],
    ]);
    this.talkUntil=w.t+(won ? shout(w,'shen-end')+.4 : 0);
    const t0=w.t;
    let gift=false, chime=Infinity;
    while(this.talking || w.t-t0<4) {
      // 绕着船游大半圈，慢下来，身子圈着船，头从底下探上来看；看清了，才松开身子游到一边。
      const t=w.t-t0, a=-PI/2-3.45*smooth(t/5.2)-.12*Math.sin(t*.7), join=smooth(t/1.2), R=mix(250,222,smooth(t/4));
      if(freed<0 && t>5 && !this.queue.length) freed=w.t;
      const off=freed<0?0:smooth((w.t-freed)/2.4), hx=cx+Math.cos(a)*R*1.05, hy=cy+Math.sin(a)*R*.92+7*Math.sin(t*1.5);
      const tx=mix(hx,680,off)-150*Math.sin(off*PI)*(1-off), ty=mix(hy,360,off);
      this.goal=[mix(sx,tx,join),mix(sy,ty,join)];
      this.pose.calm+=(smooth((t-(won?4.4:2))/1.6)-this.pose.calm)*.06;
      this.soft=this.pose.calm>.5?0:9; this.glareTo=0; this.eel.sway=.35;
      this.sky=mix(this.sky,.3,.02); this.dawn=Math.min(1,this.dawn+w.dt);
      this.mood=[mix(this.mood[0],.98,.03),mix(this.mood[1],1,.03),mix(this.mood[2],.98,.03)]; this.haze+=(.14-this.haze)*.03; this.dusk*=.96;
      boats.forEach((b,i)=>{ if(t>.6+i*.42) { if(b.lit<.3) w.sfx('boss:light_street',{vol:.3,pan:(b.x-450)/600}); b.lit=Math.min(1,b.lit+w.dt*1.5); } });
      if(won && !gift && !this.queue.length && w.t>this.talkUntil-2.4) {
        gift=true; chime=w.t+.35;
        sea.toss(p,w.player.x,w.player.y-20,1.15,160,()=>{
          w.fx.burst(w.player.x,w.player.y-20,34,260,[1.6,1.6,1.3],.7); w.fx.shockwave(w.player.x,w.player.y,170,7,.5);
          sea.pearl=undefined;
        });
      }
      if(w.t>=chime) { chime=Infinity; w.sfx('boss:paper_gift'); }
      this.tick();
      yield;
    }
    // 船往上游走了，它沉回水里，水面还给灯河。
    w.sfx('boss:bridge_splash',{vol:.7}); w.sfx('ending_oars',{vol:.7});
    const x=this.x, y=this.y, t1=w.t;
    this.glide.cut();
    while(w.t-t1<4.6) {
      const t=w.t-t1, k=Math.min(1,t/2.5);
      boats.forEach((b,i)=>{ const go=Math.max(0,t-.1*i); b.state='caged'; b.y-=go*go*2.6; if(w.frameNo%14===i) sea.ripple(b.x,b.y+50,.7); });
      this.depthTo=smooth(t/1.3); this.goal=[x,y+30*k];
      this.show=1-smooth((t-.9)/.9);
      // 晨雾从四面漫过来，把水面整个盖住，底下换回灯河，雾再慢慢散开。
      this.steam=smooth((t-.7)/1.7)*(1-smooth((t-3)/1.5));
      if(t>2.7) this.veil=0;
      this.sky*=.97;
      this.tick();
      yield;
    }
    this.veil=0; this.steam=0;
    w.r.pictures.free(LAGOON); w.r.pictures.free(HARBOR);
  }

  // ================================================================ 画

  draw(r:Renderer) { drawMirage(r,this); }
  front(r:Renderer) { drawNear(r,this); }
}

export const Mirage:EnemyDef={
  name:'蜃',sprite:'boss-mirage-spirit',hp:1,score:80000,noCollide:true,drops:['p','bomb'],
  boss:{name:'蜃 · 藏灯',phases:4,music:'boss-shen'},
  *ai(e,g) { yield* new MirageBattle(g as World,e).play(); },
};

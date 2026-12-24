// 铜鼓和雷。雷找最近的铜：云底垂下来的电先劈最近的鼓，再跳到近处的下一面，最多跳两次。
// 画面上的细电须和落雷时的判定读同一条链，鼓被推到哪，雷就去哪。
import type { Bullet, BulletStyle } from '../game/bullets';
import type { World } from '../game/world';
import { segDist2 } from '../core/math';
import { TAU, clamp01, touchStroke } from './boss-kit';

export const DRUM_R=80;
/** 雷能跳多远。 */
export const LEAP=335;
/** 雷要跳进他胸口，鼓得靠得更近。他踱过来也够不着，要人推。 */
export const CHEST_LEAP=290;
/** 鼓能把多远的雷吸过去：追人的重雷，和成排的雷。 */
const CHASE_PULL=235, WALL_PULL=185;
const DRAG=2.3;

export class Drum {
  vx=0; vy=0;
  /** 鼓面朝哪边歪，和歪过去的速度。推得越急歪得越厉害，然后自己晃回来。 */
  tx=0; ty=0; private wx=0; private wy=0;
  spin=0; vs=0;
  /** 离云面多高。被抓起、被砸进云里时用。 */
  z=0;
  heat=0; coolUntil=0; struckAt=-9;
  /** 敌方打过来的鼓撞得死人，速度掉下来或被玩家拨开就不算。 */
  foe=false;
  /** 被一笔拨回去的飞鼓，到这个时刻之前砸中他算重击。 */
  returnUntil=-9;
  held=false;
  /** 刚脱手的鼓从他头顶飞出来，这会儿不和身体、云边相撞。 */
  freeUntil=-9;
  pushedAt=-9; movedAt=0;
  /** 踢过来又被拨回去的鼓，震哑了，这一轮不再接雷网。 */
  mute=false;
  /** 鼓面还在震，几圈弹按拍子依次散出去。 */
  readonly rings:{at:number;n:number;speed:number;turn:number;style:BulletStyle}[]=[];
  constructor(public x:number,public y:number,public hx:number,public hy:number,readonly bornAt:number,readonly seed:number) {}
  get speed() { return Math.hypot(this.vx,this.vy); }
  kick(vx:number,vy:number,t:number) {
    this.vx=vx; this.vy=vy; this.movedAt=t;
    this.wx+=vx*.012; this.wy+=vy*.012; this.vs+=(vx-vy*.3)*.006;
  }
  tick(dt:number) {
    const e=Math.exp(-DRAG*dt), s=Math.min(dt,1/30);
    this.x+=this.vx*dt; this.y+=this.vy*dt; this.vx*=e; this.vy*=e;
    this.wx+=((this.vx*.0011-this.tx)*70-this.wx*5.5)*s; this.wy+=((this.vy*.0011-this.ty)*70-this.wy*5.5)*s;
    this.tx+=this.wx*s; this.ty+=this.wy*s;
    this.vs*=Math.exp(-1.1*dt); this.spin+=this.vs*dt;
    this.heat*=Math.exp(-dt*1.5);
    if(this.foe && this.speed<230) this.foe=false;
  }
}

/** 笔拨到了什么。 */
export interface Pushed { drum:Drum; dx:number; dy:number; returned:boolean }

export class DrumField {
  list:Drum[]=[];
  constructor(private readonly w:World,private readonly chest:()=>{x:number;y:number}) {}

  add(x:number,y:number,at=this.w.t) {
    const d=new Drum(x,y,x,y,at,this.w.rng.next()*TAU);
    this.list.push(d);
    return d;
  }

  /** 这一笔碰到的每面鼓都顺着运笔方向推出去。 */
  stroke(pts:readonly number[]):Pushed[] {
    const {w}=this, n=pts.length, out:Pushed[]=[];
    for(const d of this.list) {
      if(d.held) continue;
      const hit=touchStroke(pts,d.x,d.y,DRUM_R+(d.foe?36:18));
      if(!hit) continue;
      let dx=pts[n-2]-pts[0], dy=pts[n-1]-pts[1], l=Math.hypot(dx,dy);
      if(l<24) { dx=hit.dx; dy=hit.dy; l=1; }
      dx/=l; dy/=l;
      const returned=d.foe, c=this.chest(), hx=c.x-d.x, hy=c.y-d.y, hl=Math.hypot(hx,hy)||1;
      // 大致朝着他拨就算数，鼓会冲着胸口去。
      if(returned && dx*hx/hl+dy*hy/hl>.6) { dx=hx/hl; dy=hy/hl; }
      if(returned) { d.returnUntil=w.t+1.3; d.freeUntil=-9; }
      const power=returned ? Math.max(1150,hl*2.9) : Math.min(800,Math.max(520,360+hit.length*1.5));
      d.foe=false; d.pushedAt=w.t;
      d.kick(dx*power,dy*power,w.t);
      w.sfx('boss:bronze',{vol:.7,pan:(d.x-450)/620});
      w.fx.burst(d.x-dx*60,d.y-dy*60,14,240,[1.7,1.1,.4],.45);
      w.fx.push(d.x,d.y,dx*700,dy*700,110);
      w.fx.impulse(dx*4,dy*4);
      out.push({drum:d,dx,dy,returned});
    }
    return out;
  }

  /** 鼓面震开一圈弹。turn 让前后两圈错开半格。 */
  ring(d:Drum,n:number,speed:number,delay=0,turn=0,style:BulletStyle={}) {
    d.rings.push({at:this.w.t+delay,n,speed,turn,style});
  }

  tick(floor:number) {
    const {w,list}=this, dt=w.dt;
    for(const d of list) {
      if(!d.held) d.tick(dt); else { d.vx=d.vy=0; d.movedAt=w.t; d.heat*=Math.exp(-dt); }
      for(const r of d.rings) if(r.at<=w.t) this.sound(d,r);
      if(d.rings.length) d.rings.splice(0,d.rings.length,...d.rings.filter(r=>r.at>w.t));
      if(d.held) continue;
      d.z*=Math.exp(-dt*6);
      // 撞到场边弹回来，闷响一声。
      const bx=d.x<92?92:d.x>808?808:d.x, by=d.y<floor && w.t>d.freeUntil?floor:d.y>1050?1050:d.y;
      if(bx!==d.x) { if(Math.abs(d.vx)>150) this.clang(d,.5); d.x=bx; d.vx*=-.55; }
      if(by!==d.y) { if(Math.abs(d.vy)>150) this.clang(d,.5); d.y=by; d.vy*=-.55; }
      // 放着不管就慢慢漂回原处，不会一直堆在他胸口。
      if(w.t-d.movedAt>4.2) {
        const dx=d.hx-d.x, dy=d.hy-d.y, l=Math.hypot(dx,dy);
        if(l>6) { const v=Math.min(46,l*.6); d.x+=dx/l*v*dt; d.y+=dy/l*v*dt; }
      }
    }
    for(let i=0;i<list.length;i++) for(let j=0;j<i;j++) {
      const a=list[i], b=list[j]; if(a.held || b.held || a.mute && w.t<a.returnUntil || b.mute && w.t<b.returnUntil) continue;
      const dx=a.x-b.x, dy=a.y-b.y, l=Math.hypot(dx,dy)||1, gap=DRUM_R*2-l;
      if(gap<=0) continue;
      const nx=dx/l, ny=dy/l, v=(a.vx-b.vx)*nx+(a.vy-b.vy)*ny;
      a.x+=nx*gap*.5; a.y+=ny*gap*.5; b.x-=nx*gap*.5; b.y-=ny*gap*.5;
      if(v<0) {
        a.vx-=v*nx; a.vy-=v*ny; b.vx+=v*nx; b.vy+=v*ny;
        a.movedAt=b.movedAt=w.t;
        if(v<-160) this.clang(a,.8);
      }
    }
  }

  clang(d:Drum,power:number) {
    const {w}=this;
    w.sfx('boss:bronze',{vol:.6*power,pan:(d.x-450)/620});
    w.fx.shockwave(d.x,d.y,150*power,6*power,.35);
    w.fx.burst(d.x,d.y,Math.round(14*power),240,[1.8,1.2,.4],.4);
    d.vs+=(w.rng.next()-.5)*6*power;
  }

  private sound(d:Drum,r:Drum['rings'][number]) {
    const {w}=this, n=Math.max(4,Math.round(r.n*w.difficulty.count)), p=w.player;
    d.heat=Math.max(d.heat,.5);
    d.z-=10;
    w.sfx('boss:drum',{vol:.62,pan:(d.x-450)/620});
    w.fx.shockwave(d.x,d.y,170,6,.4);
    for(let i=0;i<n;i++) {
      const a=(i+r.turn)/n*TAU+Math.PI/2, x=d.x+Math.cos(a)*88, y=d.y+Math.sin(a)*80;
      if(p.alive && Math.hypot(p.x-x,p.y-y)<72) continue;
      this.shot(x,y,a,r.speed,{shape:'orb',color:'amber',size:9,...r.style});
    }
  }

  shot(x:number,y:number,a:number,speed:number,style:BulletStyle) {
    if(x<-20||x>920||y<-20||y>1200) return;
    this.w.shoot(x,y,a,speed,{life:8,...style,update:this.block});
  }

  /** 铜鼓挡弹。躲在鼓后面是安全的，只是雷也会来找它。 */
  block=(b:Bullet)=>{
    for(const d of this.list) if(b.age>.12 && (b.x-d.x)**2+((b.y-d.y)*1.1)**2<66*66) {
      this.w.fx.burst(b.x,b.y,2,90,[1.5,1,.4],.2);
      return false;
    }
  };
}

export interface Node { x:number; y:number; drum?:Drum; chest?:boolean; ship?:boolean }
/** 云底垂下来的一条电，先试探，时候到了才劈实。 */
export interface Hunt {
  rx:number; ry:number; at:number; dur:number; power:number;
  /** 电蛇的尖，追着眼下最近的铜走。 */
  tx:number; ty:number;
  aim?:Drum; ship:boolean; chain:Node[]; seed:number;
}
/** 劈实以后留下的雷，明灭几下再散。 */
export interface Strike { nodes:Node[]; from?:{x:number;y:number}; at:number; power:number; seed:number; hurts:boolean; /** 看上去多粗，不管判定。 */ glow?:number }
/** 从天上直落的一道。附近有鼓就被鼓引走。 */
export interface Drop {
  x:number; y:number; at:number; warn:number; node:Node; done:boolean; seed:number;
  /** chase 是擂鼓叫来的重雷，跟着玩家找落点；wall 是一排排扫过来的雷。两种都会从鼓上跳进他胸口。 */
  kind?:'chase'|'wall';
  /** 喊着「来！」劈下来的第一道。落点和躲法跟别的一样，只是声光大一号。 */
  first?:boolean;
}

export class Storm {
  hunts:Hunt[]=[];
  strikes:Strike[]=[];
  drops:Drop[]=[];
  /** 万雷时机身也是铜。 */
  shipCounts=false;
  constructor(private readonly w:World,private readonly drums:DrumField,private readonly chest:()=>{x:number;y:number}) {}

  hunt(rx:number,dur:number,power=1):Hunt {
    const {w}=this;
    const h:Hunt={rx,ry:-24,at:w.t,dur,power,tx:rx,ty:20,ship:false,chain:[],seed:w.rng.next()*99};
    this.hunts.push(h);
    w.sfx('boss:pearl',{vol:.32,pan:(rx-450)/620});
    return h;
  }

  private nearest(x:number,y:number,skip:readonly Node[],reach:number,wide=1):Node|undefined {
    let best:Node|undefined, far=reach;
    for(const d of this.drums.list) {
      if(d.held || d.coolUntil>this.w.t || skip.some(n=>n.drum===d)) continue;
      const l=Math.hypot((d.x-x)*wide,d.y-y);
      if(l<far) { far=l; best={x:d.x,y:d.y,drum:d}; }
    }
    return best;
  }

  /** 从 first 开始往近处的铜跳。胸口那面鼓也是铜。 */
  leap(first:Node,times=2):Node[] {
    const out=[first], c=this.chest();
    for(let n=0;n<times;n++) {
      const at=out[out.length-1];
      const next=this.nearest(at.x,at.y,out,LEAP), l=next ? Math.hypot(next.x-at.x,next.y-at.y) : Infinity;
      if(Math.hypot(c.x-at.x,c.y-at.y)<Math.min(CHEST_LEAP,l)) { out.push({x:c.x,y:c.y,chest:true}); break; }
      if(!next) break;
      out.push(next);
    }
    return out;
  }

  tick(onStrike:(h:Hunt)=>void,onDrop:(d:Drop,chain:Node[])=>void) {
    const {w}=this, p=w.player;
    for(const h of [...this.hunts]) {
      let to=this.nearest(h.rx,h.ry,[],Infinity,1.35);
      h.ship=false;
      if(this.shipCounts && p.alive && (!to || Math.hypot((p.x-h.rx)*1.35,p.y-h.ry)<Math.hypot((to.x-h.rx)*1.35,to.y-h.ry))) {
        to={x:p.x,y:p.y,ship:true}; h.ship=true;
      }
      to??={x:h.rx,y:640};
      if(to.drum!==h.aim) {
        // 换了目标，尖端甩过去，噼啪一声。
        if(h.aim) { w.sfx('boss:pearl',{vol:.4,pan:(to.x-450)/620}); w.fx.burst(h.tx,h.ty,6,160,[1.2,1,2.2],.25); }
        h.aim=to.drum;
      }
      const k=1-Math.exp(-w.dt*(5+8*clamp01((w.t-h.at)/h.dur)));
      h.tx+=(to.x-h.tx)*k; h.ty+=(to.y-h.ty)*k;
      h.chain=to.drum ? this.leap(to) : [to];
      if(w.t-h.at<h.dur) continue;
      this.hunts=this.hunts.filter(q=>q!==h);
      onStrike(h);
    }
    for(const s of this.strikes) if(s.hurts && w.t-s.at<.2 && p.alive) {
      const pts=s.from ? [s.from,...s.nodes] : s.nodes, r=17*s.power+p.hitR;
      let hit=false;
      for(let i=1;i<pts.length && !hit;i++) hit=segDist2(p.x,p.y,pts[i-1].x,pts[i-1].y,pts[i].x,pts[i].y)<r*r;
      for(const n of s.nodes) if(n.drum && Math.hypot(n.x-p.x,n.y-p.y)<98) hit=true;
      if(s.nodes[s.nodes.length-1].ship) hit ||= Math.hypot(p.x-s.nodes[s.nodes.length-1].x,p.y-s.nodes[s.nodes.length-1].y)<40;
      if(hit) { p.onFatalHit(); s.hurts=false; }
    }
    this.strikes=this.strikes.filter(s=>w.t-s.at<.6);
    for(const d of this.drops) {
      if(d.done || w.t<d.at) continue;
      // 重雷先跟着人走，最后半秒落点就定了。
      if(d.kind==='chase' && p.alive && d.warn-(w.t-d.at)>.5) { const k=1-Math.exp(-w.dt*9); d.x+=(p.x-d.x)*k; d.y+=(p.y-d.y)*k; }
      const near=this.nearest(d.x,d.y,[],d.kind==='wall' ? WALL_PULL : d.kind ? CHASE_PULL : 215);
      d.node=near ?? {x:d.x,y:d.y};
      if(w.t-d.at<d.warn) continue;
      d.done=true;
      if(d.kind) { onDrop(d,near ? this.leap(near,1) : [d.node]); continue; }
      this.strikes.push({nodes:[{...d.node,drum:undefined}],from:undefined,at:w.t,power:.8,seed:d.seed,hurts:false});
      w.sfx('thunder',{vol:.34,pan:(d.node.x-450)/620});
      w.fx.burst(d.node.x,d.node.y,10,260,[1.3,1.1,2.4],.35);
      if(near?.drum) near.drum.heat=Math.min(1,near.drum.heat+.5);
      const r=near ? 100 : 50;
      if(p.alive && Math.hypot(p.x-d.node.x,p.y-d.node.y)<r) p.onFatalHit();
    }
    this.drops=this.drops.filter(d=>w.t-d.at<d.warn+.35);
  }

  clear() { this.hunts=[]; this.drops=[]; this.shipCounts=false; }
}

// 蜃的水面。上面有它的珠子、珊瑚石柱、楼和船。真东西有倒影、挡得住浪和弹；雾里变出来的假楼一碰就散。
// 能挡浪、能截弹、能撑壳、会投影的都是同一份数据，看见它挡在前面，它就真的挡得住。
import type { World } from '../game/world';
import { PI, TAU, clamp01, mix, smooth, touchStroke, turn } from './boss-kit';

export interface Pearl {
  x:number; y:number;
  /** 离水面多高。倒影在水下同样深的地方。 */
  z:number;
  vx:number; vy:number; roll:number;
  state:'nest'|'fly'|'float'|'held'|'toss';
  at:number;
  arc?:{x:number;y:number;tx:number;ty:number;sec:number;high:number;nest?:boolean;then?:()=>void};
  /** 蜃自己吐出来打人的，这时笔碰不到它。 */
  spat?:boolean;
  /** 被爪子扣着，拨不动。 */
  locked?:boolean;
  bounced:number;
  last:{x:number;y:number};
}
/** 推得动的大件：珊瑚石柱和船。 */
export interface Prop {
  kind:'coral'|'boat';
  x:number; y:number; vx:number; vy:number; size:number;
  /** caged 是关在壳里的船，只露半截。 */
  state:'caged'|'rise'|'float'|'prop'|'leave'|'sink';
  at:number; seed:number;
  /** 灯点着几成。 */
  lit:number;
}
export interface Tower {
  x:number; y:number; real:boolean; at:number; seed:number;
  goneAt:number; hitAt:number; hits:number;
  shot?:{vx:number;vy:number;at:number};
}
export interface Clam { x:number; y:number; at:number; goneAt:number; lid:number; want:number }
export interface Wave { y:number; speed:number; at:number; power:number }
export interface Ripple { x:number; y:number; at:number; power:number }
export type Struck={pearl:Pearl;angle:number}|{tower:Tower;angle:number}|{prop:Prop;angle:number};

const RISE=.9;
const TOWER_R=78, CLAM_R=98;
/** 撑壳时各有多高。 */
export const TALL={coral:176,boat:158,pearl:96} as const;

export class Sea {
  pearl?:Pearl;
  props:Prop[]=[];
  towers:Tower[]=[];
  clam?:Clam;
  waves:Wave[]=[];
  ripples:Ripple[]=[];
  onStrike?:(p:Pearl)=>boolean;
  onRam?:(t:Tower)=>boolean;
  constructor(private readonly w:World) {}

  // ------------------------------------------------------------ 珠子

  jewel(x:number,y:number,state:Pearl['state']):Pearl {
    return this.pearl={x,y,z:26,vx:0,vy:0,roll:0,state,at:this.w.t,bounced:0,last:{x,y}};
  }
  toss(p:Pearl,tx:number,ty:number,sec:number,high:number,then?:()=>void,nest=false) {
    p.state='toss'; p.at=this.w.t; p.arc={x:p.x,y:p.y,tx,ty,sec,high,then,nest};
  }
  /** 放回贝里。 */
  settleIn(p:Pearl) { const c=this.clam; if(c) this.toss(p,c.x,c.y-4,.34,50,undefined,true); }

  mist(x:number,y:number,n:number,spread:number) {
    const {w}=this;
    for(let i=0;i<n;i++) {
      const a=w.fx.rng.next()*TAU, v=spread*(.4+w.fx.rng.next()), s=26+34*w.fx.rng.next();
      w.r.partLow.emitRaw(x+Math.cos(a)*18,y+Math.sin(a)*12,Math.cos(a)*v,Math.sin(a)*v*.6-22,1.1,2.2,0,s*.6,s*1.7,a,.4,.24,.28,.3,.32,.08,.09,.1,0);
    }
  }
  splash(x:number,y:number,power:number) {
    const {w}=this, n=Math.round(16*power);
    for(let i=0;i<n;i++) {
      const a=-PI/2+(w.fx.rng.next()-.5)*2.3, v=(190+330*w.fx.rng.next())*power, s=3+4*w.fx.rng.next();
      w.r.partHigh.emitRaw(x+(w.fx.rng.next()-.5)*50*power,y,Math.cos(a)*v*.8,Math.sin(a)*v,.75,.6,760,s,s*.4,0,0,.75,1.05,1.05,.9,.2,.5,.55,1);
    }
    w.fx.push(x,y,0,-260*power,60+50*power);
    this.ripple(x,y,power);
  }
  ripple(x:number,y:number,power=1) {
    if(this.ripples.length>26) this.ripples.shift();
    this.ripples.push({x,y,at:this.w.t,power});
    this.w.r.water?.drop(x,y,15+13*Math.min(2,power),4.2*Math.min(1.8,power),.18*power);
  }

  // ------------------------------------------------------------ 石柱、船、楼、贝

  prop(kind:Prop['kind'],x:number,y:number,o:Partial<Prop>={}):Prop {
    const p:Prop={kind,x,y,vx:0,vy:0,size:1,state:'rise',at:this.w.t,seed:this.w.fx.rng.next()*TAU,lit:kind==='boat'?1:0,...o};
    this.props.push(p);
    return p;
  }
  tower(x:number,y:number,real:boolean,delay=0):Tower {
    const t:Tower={x,y,real,at:this.w.t+delay,seed:this.w.fx.rng.next()*TAU,goneAt:Infinity,hitAt:-9,hits:0};
    this.towers.push(t);
    return t;
  }
  grown(o:{at:number;goneAt:number}) { const t=this.w.t; return smooth((t-o.at)/RISE)*(1-smooth((t-o.goneAt)/.8)); }
  dispel(t:Tower) {
    if(t.goneAt!==Infinity) return;
    const {w}=this;
    t.goneAt=w.t;
    w.sfx('boss:bridge_splash',{take:2,vol:.6,pan:(t.x-450)/600});
    this.mist(t.x,t.y-40,34,170); this.mist(t.x,t.y+40,20,120);
  }
  smash(t:Tower) {
    const {w}=this;
    this.towers=this.towers.filter(q=>q!==t);
    w.fx.explosion(t.x,t.y,'l','cyan');
    w.fx.burst(t.x,t.y,44,460,[1.5,1.25,.6],.8);
    w.sfx('boss_part',{pan:(t.x-450)/600}); w.sfx('plank',{vol:.8,pan:(t.x-450)/600});
    this.splash(t.x,t.y+70,1.6);
  }
  sink(kind?:Prop['kind']) { for(const p of this.props) if((!kind || p.kind===kind) && p.state!=='caged' && p.state!=='leave' && p.state!=='sink') { p.state='sink'; p.at=this.w.t; } }
  sail(p:Prop) { if(p.state!=='leave') { p.state='leave'; p.at=this.w.t; p.vy=40; } }
  clearTowers() { for(const o of this.towers) if(o.goneAt===Infinity) o.goneAt=this.w.t; }

  /** 靠边看热闹的小船不算，免得把浪挡光了。 */
  get solid():{x:number;y:number;r:number;tower?:Tower}[] {
    const out:{x:number;y:number;r:number;tower?:Tower}[]=[];
    for(const t of this.towers) if(t.real && !t.shot && this.grown(t)>.6) out.push({x:t.x,y:t.y+20,r:TOWER_R,tower:t});
    for(const b of this.props) if((b.state==='float' || b.state==='prop') && b.size>.8) out.push({x:b.x,y:b.y,r:(b.kind==='boat'?86:72)*b.size});
    if(this.clam && this.grown(this.clam)>.6) out.push({x:this.clam.x,y:this.clam.y,r:CLAM_R});
    return out;
  }
  /** 从 (x,y) 到 (tx,ty) 之间最先挡住的那件，离起点多远。 */
  occluded(x:number,y:number,tx:number,ty:number,pad=0) {
    const dx=tx-x, dy=ty-y, l=Math.hypot(dx,dy)||1;
    let best:{far:number;tower?:Tower}|undefined;
    for(const s of this.solid) {
      const along=((s.x-x)*dx+(s.y-y)*dy)/l, off=Math.abs((s.x-x)*dy-(s.y-y)*dx)/l, r=s.r+pad;
      if(off>=r || along<=0) continue;
      const far=along-Math.sqrt(r*r-off*off);
      if(far<l && far>0 && (!best || far<best.far)) best={far,tower:s.tower};
    }
    return best;
  }
  /** 浪头在 x 这一处还剩多高。挡在上游的东西身后是一条静水。 */
  lee(wave:Wave,x:number) {
    let k=1;
    for(const s of this.solid) if(s.y<wave.y+30) k=Math.min(k,smooth((Math.abs(x-s.x)-s.r*.95)/26));
    return k;
  }

  // ------------------------------------------------------------ 落笔

  /** 这一笔最先碰到什么。松手前后都用它，亮起来的就是会动的那一件。 */
  touch(pts:readonly number[]):Struck|undefined {
    const n=pts.length;
    if(n<6) return;
    const first=(x:number,y:number,r:number)=>{
      if(!touchStroke(pts,x,y,r)) return 1e9;
      for(let i=0;i<n;i+=2) if(Math.hypot(pts[i]-x,pts[i+1]-y)<r+14) return i;
      return 0;
    };
    let best=1e9, hit:{pearl:Pearl}|{tower:Tower}|{prop:Prop}|undefined;
    const p=this.pearl;
    if(p && !p.spat && !p.locked && (p.state==='nest' && (this.clam?.lid ?? 1)>.55 || p.state==='float')) { best=first(p.x,p.y-p.z,80); if(best<1e9) hit={pearl:p}; }
    for(const t of this.towers) if(!t.shot && t.goneAt===Infinity && this.grown(t)>.8) {
      const i=Math.min(first(t.x,t.y+30,70),first(t.x,t.y-50,60));
      if(i<best) { best=i; hit={tower:t}; }
    }
    for(const b of this.props) if(b.state==='float') {
      const i=first(b.x,b.y,78*b.size);
      if(i<best) { best=i; hit={prop:b}; }
    }
    if(!hit) return;
    const from=Math.min(best,n-4);
    let dx=pts[n-2]-pts[from], dy=pts[n-1]-pts[from+1];
    // 收笔就停在它身上时，按整笔的方向算。
    if(Math.hypot(dx,dy)<50) { dx=pts[n-2]-pts[0]; dy=pts[n-1]-pts[1]; }
    if(Math.hypot(dx,dy)<36) return;
    return {...hit,angle:Math.atan2(dy,dx)};
  }

  /** 珠子顺着笔的方向飞出去，碰到边上弹回来。 */
  launch(p:Pearl,angle:number) {
    const {w}=this;
    Object.assign(p,{state:'fly',at:w.t,vx:Math.cos(angle)*900,vy:Math.sin(angle)*900,arc:undefined,bounced:0,last:{x:p.x,y:p.y}});
    w.sfx('boss:pearl',{vol:1,pan:(p.x-450)/600}); w.sfx('brush_release',{vol:.5});
    w.fx.shockwave(p.x,p.y,210,9,.4);
    w.fx.burst(p.x,p.y,26,360,[1.2,1.5,1.6],.5);
    w.fx.impulse(Math.cos(angle)*7,Math.sin(angle)*7);
    this.splash(p.x,p.y,.9);
  }
  shove(b:Prop,angle:number) {
    const {w}=this;
    b.vx=Math.cos(angle)*860; b.vy=Math.sin(angle)*860;
    this.splash(b.x,b.y+50,1.2);
    w.sfx('boss:wave',{take:1,vol:.8,pan:(b.x-450)/600}); w.sfx('plank',{vol:.6,pan:(b.x-450)/600});
    w.fx.impulse(Math.cos(angle)*7,Math.sin(angle)*7);
  }
  /** 推一把真楼，它贴着水面滑出去，撞上蜃就碎。 */
  slideTower(t:Tower,angle:number,target?:{x:number;y:number}) {
    const {w}=this;
    if(target) { const to=Math.atan2(target.y-t.y,target.x-t.x); if(Math.abs(turn(angle,to))<.8) angle=to; }
    t.shot={vx:Math.cos(angle)*330,vy:Math.sin(angle)*330,at:w.t};
    w.sfx('boss:wave',{take:1,vol:.9,pan:(t.x-450)/600}); w.sfx('rush',{vol:.7,pan:(t.x-450)/600});
    w.fx.impulse(Math.cos(angle)*7,Math.sin(angle)*7);
    this.splash(t.x,t.y+80,1.3);
  }

  // ------------------------------------------------------------ 每帧

  tick(target?:{x:number;y:number;r:number}) {
    const {w}=this, dt=w.dt, t=w.t;
    this.ripples=this.ripples.filter(r=>t-r.at<1.5);
    if(this.clam) { this.clam.lid+=(this.clam.want-this.clam.lid)*(1-Math.exp(-dt*7)); if(t-this.clam.goneAt>.8) this.clam=undefined; }
    this.towers=this.towers.filter(k=>t-k.goneAt<.8);
    if(this.pearl) this.roll(this.pearl,dt,target);
    for(const k of [...this.towers]) this.slide(k,dt,target);
    for(const b of [...this.props]) this.drift(b,dt);
    for(const v of this.waves) v.y+=v.speed*dt;
    this.waves=this.waves.filter(v=>v.y<1330);
  }

  private roll(p:Pearl,dt:number,target?:{x:number;y:number;r:number}) {
    const {w}=this;
    if(p.state==='held') return;
    if(p.arc) {
      const a=p.arc, k=clamp01((w.t-p.at)/a.sec), e=smooth(k);
      p.x=mix(a.x,a.tx,e); p.y=mix(a.y,a.ty,e); p.z=26+a.high*Math.sin(k*PI);
      this.trace(p);
      if(k>=1) {
        p.arc=undefined; p.at=w.t; p.z=26; p.state=a.nest?'nest':'float';
        this.ripple(p.x,p.y+30,1.1);
        a.then?.();
      }
      return;
    }
    if(p.state==='nest') { if(this.clam) { p.x=this.clam.x; p.y=this.clam.y-4; } p.z=20+3*Math.sin(w.t*2.2); return; }
    if(p.state==='float') {
      const drag=Math.exp(-dt*1.6);
      p.vx*=drag; p.vy*=drag;
      p.x+=p.vx*dt; p.y+=p.vy*dt;
      p.z+=(24+7*Math.sin(w.t*2.4)-p.z)*(1-Math.exp(-dt*6));
      this.wall(p,.6); this.trace(p);
      return;
    }
    const age=w.t-p.at, drag=Math.exp(-dt*.55);
    p.vx*=drag; p.vy*=drag;
    p.x+=p.vx*dt; p.y+=p.vy*dt; p.z=34; p.roll+=p.vx*dt*.02;
    this.trace(p);
    if(target && age>.1 && Math.hypot(target.x-p.x,target.y-p.y)<target.r+40 && this.onStrike?.(p)) return;
    if(this.wall(p,.82)) p.bounced++;
    if(age>1.7 || p.bounced>3) { p.state='float'; p.at=w.t; p.vx*=.5; p.vy*=.5; }
  }
  private wall(p:Pearl,keep:number) {
    const {w}=this, x=p.x, y=p.y;
    p.x=Math.min(842,Math.max(58,p.x)); p.y=Math.min(1060,Math.max(130,p.y));
    if(p.x===x && p.y===y) return false;
    if(p.x!==x) p.vx=-p.vx*keep;
    if(p.y!==y) p.vy=-p.vy*keep;
    if(Math.hypot(p.vx,p.vy)>120) {
      w.sfx('boss:pearl',{vol:.8,pan:(p.x-450)/600});
      w.fx.burst(p.x,p.y,14,240,[1.2,1.3,1.4],.4);
      w.fx.impulse(p.x!==x?(p.vx>0?5:-5):0,p.y!==y?(p.vy>0?5:-5):0);
    }
    return true;
  }
  private trace(p:Pearl) {
    const gone=Math.hypot(p.x-p.last.x,p.y-p.last.y);
    if(gone<34) return;
    p.last={x:p.x,y:p.y};
    this.ripple(p.x,p.y+34,.7+Math.min(.6,gone/120));
    if(p.state==='fly') {
      this.splash(p.x,p.y+20,.45);
      for(const s of this.w.bullets.list) if(!s.dead && !s.hard && Math.hypot(s.x-p.x,s.y-p.y)<110) this.w.bulletToGold(s);
    }
  }

  private slide(t:Tower,dt:number,target?:{x:number;y:number;r:number}) {
    const {w}=this, s=t.shot;
    if(!s) return;
    if(Math.hypot(s.vx,s.vy)<1050) { s.vx*=1+dt*2.6; s.vy*=1+dt*2.6; }
    if(target) {
      const a=Math.atan2(s.vy,s.vx), d=turn(a,Math.atan2(target.y-t.y,target.x-t.x));
      if(Math.abs(d)<1.1) { const b=a+Math.sign(d)*Math.min(Math.abs(d),dt*2.8), v=Math.hypot(s.vx,s.vy); s.vx=Math.cos(b)*v; s.vy=Math.sin(b)*v; }
    }
    t.x+=s.vx*dt; t.y+=s.vy*dt;
    if(w.frameNo%4===0) this.ripple(t.x,t.y+95,1);
    if(w.frameNo%3===0) this.splash(t.x,t.y+90,.4);
    for(const b of w.bullets.list) if(!b.dead && !b.hard && Math.hypot(b.x-t.x,b.y-t.y)<105) w.bulletToGold(b);
    if(target && Math.hypot(target.x-t.x,target.y-t.y)<target.r+78 && this.onRam?.(t)) return;
    if(t.x<-60 || t.x>960 || t.y<-40 || t.y>1260 || w.t-s.at>1.6) this.smash(t);
  }

  private drift(b:Prop,dt:number) {
    const {w}=this, age=w.t-b.at;
    if(b.state==='rise' && age>.95) {
      b.state='float'; b.at=w.t;
      this.splash(b.x,b.y+50,1.5*b.size);
      w.sfx('boss:bridge_splash',{take:2,pan:(b.x-450)/600});
    }
    if(b.state==='float') {
      const drag=Math.exp(-dt*2.1), v=Math.hypot(b.vx,b.vy);
      b.vx*=drag; b.vy*=drag;
      b.x=Math.min(838,Math.max(62,b.x+b.vx*dt)); b.y=Math.min(1080,Math.max(240,b.y+b.vy*dt));
      if(v>90 && w.frameNo%5===0) { this.ripple(b.x,b.y+60,.9); this.splash(b.x,b.y+56,.4); }
      else if(w.frameNo%80===0) this.ripple(b.x,b.y+60,.5);
    }
    if(b.state==='leave') {
      b.vy=Math.min(330,b.vy+190*dt); b.y+=b.vy*dt; b.x+=(b.x<450?-1:1)*46*dt;
      if(w.frameNo%12===0) this.ripple(b.x,b.y+40,.8);
      if(b.y>1320) this.props=this.props.filter(q=>q!==b);
    }
    if(b.state==='sink' && age>.9) this.props=this.props.filter(q=>q!==b);
  }
}

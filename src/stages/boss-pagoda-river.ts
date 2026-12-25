// 宝塔脚下的河：漂着的塔檐、被钩的灯船、铁链、水浪和灯。
// 灯和遮挡物只有这一份，战场拿去画光和影，玩家有没有被照到也从这里算。
import type { World } from '../game/world';
import type { Bullet } from '../game/bullets';
import type { ArenaLamp } from '../gl/arena';
import { PK } from '../gl/particles';
import { PI, clamp01, mix, turn } from './boss-kit';
import type { V3 } from './boss-pagoda-tower';

/** 一截漂檐。能挡光、挡箭，一笔能推走。 */
export interface Eave {
  x:number; y:number; z:number; vx:number; vy:number;
  size:number; angle:number; spin:number; seed:number;
  /** 还剩几面瓦，每挡一轮齐射掉一面。 */
  hp:number;
  state:'fly'|'float'|'shot'|'sink';
  at:number; from:V3; to:{x:number;y:number}; time:number;
  sunk:number; tilt:number; roll:number; lit:number; flash:number;
  /** 被推出去以后追着谁。 */
  aim?:()=>{x:number;y:number}|undefined;
  volley:number;
}
export interface Boat {
  x:number; y:number; angle:number; seed:number; scale:number; alpha:number; lamp:number; jolt:number;
  state:'drift'|'tow'|'free'|'help'|'leave'|'rest';
  at:number; side:number; slip:number; next:number;
}
export interface Chain {
  /** moor 是钩住了岸，hold 是钩在哪儿。 */
  side:number; state:'rest'|'cast'|'tow'|'snap'|'moor'; at:number; hold?:V3;
  /** 临时从塔肚子里放出来的那一条，收回去就不见了。 */
  spare?:boolean;
  line:V3[]; strain:number; open:number; size:number; alpha:number; grip?:number;
  swing:number; vs:number; boat?:Boat; hits:number; from:V3;
}
interface Ring { x:number; y:number; r:number; power:number; speed:number; push:number; last:number }

/** 点到线段的距离平方，顺带给出走到了几成。 */
function near(x:number,y:number,ax:number,ay:number,bx:number,by:number) {
  const ex=bx-ax, ey=by-ay, l=ex*ex+ey*ey, u=l>0 ? clamp01(((x-ax)*ex+(y-ay)*ey)/l) : 0;
  return {d:Math.hypot(x-ax-ex*u,y-ay-ey*u),u};
}

export class River {
  eaves:Eave[]=[];
  boats:Boat[]=[];
  chains:Chain[];
  rings:Ring[]=[];
  cones:ArenaLamp[]=[];
  lamps:ArenaLamp[]=[];
  blockers:{x:number;y:number;r:number}[]=[];
  travelled=0;
  speed=70;
  /** 甩出去的檐撞上了什么，由战斗逻辑接手。 */
  onHit?:(e:Eave)=>boolean;
  private drops=0;

  constructor(private readonly w:World) {
    this.chains=[-1,1].map(side=>this.link(side));
  }
  private link(side:number):Chain { return {side,state:'rest',at:0,line:[],strain:0,open:0,size:.8,alpha:1,swing:0,vs:0,hits:0,from:{x:0,y:0,z:0}}; }
  /** 塔门里再放一条链子出来。 */
  spare() {
    const k=this.chains.find(c=>c.spare) ?? {...this.link(0),spare:true,alpha:0};
    if(!this.chains.includes(k)) this.chains.push(k);
    return k;
  }

  radius(e:Eave) { return e.size*(e.hp>=3 ? 1.5 : e.hp===2 ? 1.2 : .92); }
  /** 站得住、能挡东西的檐。 */
  get cover() { return this.eaves.filter(e=>e.state==='float' && e.y<1120); }

  /** 从塔上掉下来一截，落在 x、y。 */
  drop(from:V3,x:number,y:number,time=1.05):Eave {
    const {w}=this, e:Eave={x:from.x,y:from.y,z:from.z,vx:0,vy:0,size:64,angle:(w.rng.next()-.5)*.3,spin:0,seed:w.rng.next()*6.28,hp:3,
      state:'fly',at:w.t,from:{...from},to:{x,y},time,sunk:0,tilt:0,roll:0,lit:0,flash:.6,volley:-1};
    this.eaves.push(e);
    w.fx.burst(from.x,from.y,20,260,[.5,.9,.85],.6);
    w.fx.burst(from.x,from.y,10,200,[1.6,1.1,.4],.5);
    w.sfx('boss_part',{vol:.7,pan:(from.x-450)/620});
    return e;
  }

  wave(x:number,y:number,speed:number,push:number,power=1.2) {
    if(this.rings.length>=7) this.rings.shift();
    this.rings.push({x,y,r:40,power,speed,push,last:0});
  }

  /** 这一点有没有被塔灯照到。算法和战场着色器里画影子的那一段一致。 */
  lit(x:number,y:number) {
    for(const l of this.cones) {
      const dx=x-l.x, dy=y-l.y, r=Math.hypot(dx,dy);
      if(r>l.radius || Math.abs(turn(l.angle!,Math.atan2(dy,dx)))>l.spread!*.86) continue;
      if(!this.shaded(l,x,y)) return true;
    }
    return false;
  }
  shaded(l:{x:number;y:number},x:number,y:number) {
    for(const b of this.blockers) {
      const bx=b.x-l.x, by=b.y-l.y, reach=Math.hypot(bx,by);
      if(reach<b.r*1.02) continue;
      const ux=bx/reach, uy=by/reach, along=(x-l.x)*ux+(y-l.y)*uy, off=Math.abs((y-l.y)*ux-(x-l.x)*uy);
      if(along>reach+b.r*.1 && off<b.r*along/reach*.97) return b;
    }
  }

  /** 漂檐挡弹。按这一帧走过的线段查，快箭也穿不过去。 */
  readonly block=(b:Bullet,dt:number)=>{
    for(const e of this.eaves) {
      if(e.state==='fly' || e.state==='sink') continue;
      const r=this.radius(e)*.92;
      if(near(e.x,e.y,b.x-b.vx*dt,b.y-b.vy*dt,b.x,b.y).d>r) continue;
      // 从檐背后往外打的不拦，只拦迎面来的。
      if((e.x-b.x)*b.dx+(e.y-b.y)*b.dy<-r*.8) continue;
      const {w}=this;
      if(w.frameNo%2===0 || b.speed>330) w.fx.burst(b.x,b.y,3,130,[1.5,1.05,.4],.28);
      const volley=b.data.volley;
      if(volley!==undefined && volley!==e.volley) { e.volley=volley; this.chip(e); }
      return false;
    }
  };

  /** 挨完一轮齐射，掉一面瓦。第三轮就沉。 */
  chip(e:Eave) {
    const {w}=this;
    e.hp--; e.flash=1; e.vy+=70;
    w.sfx('boss:bridge_break',{vol:.4,pan:(e.x-450)/620});
    w.fx.burst(e.x,e.y,18,250,[.4,.8,.78],.6);
    w.fx.burst(e.x,e.y,8,190,[1.6,1.1,.4],.5);
    if(e.hp<=0) this.sink(e);
  }
  sink(e:Eave) {
    if(e.state==='sink') return;
    e.state='sink'; e.at=this.w.t;
    this.w.sfx('boss:bridge_splash',{vol:.5,pan:(e.x-450)/620});
    this.wave(e.x,e.y,190,0,.5);
  }
  /** 撞碎：不留在水面上。 */
  smash(e:Eave) {
    const {w}=this;
    this.eaves=this.eaves.filter(k=>k!==e);
    w.fx.burst(e.x,e.y,34,420,[.45,.85,.82],.8);
    w.fx.burst(e.x,e.y,20,300,[1.8,1.2,.4],.6);
  }

  spray(x:number,y:number,n:number,speed:number) {
    const {fx,r}=this.w;
    for(let i=0;i<n;i++) {
      const a=fx.rng.range(-PI,0), v=fx.rng.range(.3,1)*speed;
      r.partHigh.emitRaw(x+fx.rng.range(-50,50),y+fx.rng.range(-14,14),Math.cos(a)*v,Math.sin(a)*v*1.2,fx.rng.range(.35,.75),1,900,fx.rng.range(2,5),.6,0,0,.42,.62,.7,.75,.2,.34,.42,PK.Dot);
    }
  }

  tick(tower:{x:number;y:number},dt:number) {
    const {w}=this;
    this.travelled+=this.speed*dt;
    for(const r of this.rings) { r.last=r.r; r.r+=r.speed*dt; r.power*=Math.exp(-dt*.95); }
    this.rings=this.rings.filter(r=>r.r<1150 && r.power>.05);
    for(const e of [...this.eaves]) this.float(e,tower,dt);
    for(const o of [...this.boats]) this.sail(o,dt);
    this.rain(dt);
  }

  private float(e:Eave,tower:{x:number;y:number},dt:number) {
    const {w}=this, t=w.t-e.at;
    e.flash=Math.max(0,e.flash-dt*4);
    e.lit+=((this.cones.some(l=>Math.abs(turn(l.angle!,Math.atan2(e.y-l.y,e.x-l.x)))<l.spread!) ? 1 : 0)-e.lit)*Math.min(1,dt*7);
    if(e.state==='fly') {
      const k=clamp01(t/e.time);
      e.x=mix(e.from.x,e.to.x,k); e.y=mix(e.from.y,e.to.y,k*k*.4+k*.6); e.z=mix(e.from.z,0,k)+260*Math.sin(k*PI);
      e.tilt=1.1*Math.sin(k*PI*2)*(1-k); e.roll=1.4*(1-k)*Math.sin(k*9); e.angle+=dt*2.4*(1-k);
      if(k>=1) {
        e.state='float'; e.at=w.t; e.z=0; e.tilt=e.roll=0; e.vx=(e.to.x-e.from.x)*.12; e.vy=40;
        this.wave(e.x,e.y,260,0,.9); this.spray(e.x,e.y,26,420);
        w.sfx('boss:bridge_splash',{vol:.75,pan:(e.x-450)/620});
        w.fx.shake(.12);
      }
      return;
    }
    if(e.state==='sink') {
      e.sunk=clamp01(t/.9); e.y+=this.speed*.4*dt; e.tilt=.5*e.sunk;
      if(e.sunk>=1) this.eaves=this.eaves.filter(k=>k!==e);
      return;
    }
    if(e.state==='shot') {
      const target=e.aim?.(), v=Math.min(1350,560+1500*t), a=target ? Math.atan2(target.y-e.y,target.x-e.x) : Math.atan2(e.vy,e.vx);
      e.vx=Math.cos(a)*v; e.vy=Math.sin(a)*v;
      e.x+=e.vx*dt; e.y+=e.vy*dt; e.angle+=e.spin*dt; e.tilt=.35*Math.sin(t*9);
      this.spray(e.x-e.vx*.05,e.y-e.vy*.05,3,260);
      w.fx.push(e.x,e.y,e.vx*.5,e.vy*.5,80);
      for(const b of w.bullets.list) if(!b.dead && !b.hard && Math.hypot(b.x-e.x,b.y-e.y)<95) w.bulletToGold(b);
      if(this.onHit?.(e)) { this.smash(e); return; }
      if(t>1.3 || e.x<20 || e.x>880 || e.y<60 || e.y>1180) { e.state='float'; e.at=w.t; e.aim=undefined; e.vx*=.25; e.vy*=.25; }
      return;
    }
    // 顺水往下漂。推过以后靠水的阻力慢慢停下。
    const drag=Math.exp(-dt*1.15);
    e.vx*=drag; e.vy=30+(e.vy-30)*drag;
    for(const r of this.rings) {
      const d=Math.hypot(e.x-r.x,e.y-r.y);
      if(r.push && d>r.last && d<=r.r) {
        e.vx+=(e.x-r.x)/d*r.push; e.vy+=(e.y-r.y)/d*r.push; e.roll=.3;
        this.spray(e.x,e.y,8,240);
      }
    }
    e.roll*=Math.exp(-dt*2.5);
    e.x+=e.vx*dt; e.y+=e.vy*dt;
    e.angle+=(e.vx*.0011-Math.atan2(Math.sin(e.angle),Math.cos(e.angle))*1.1)*dt*2;
    if(e.x<118) { e.x=118; e.vx=Math.abs(e.vx)*.45; } else if(e.x>782) { e.x=782; e.vx=-Math.abs(e.vx)*.45; }
    // 塔底和别的檐都推得开它，不会叠在一起。
    const dx=e.x-tower.x, dy=(e.y-tower.y)*1.5, d=Math.hypot(dx,dy);
    if(d<255) { e.vx+=dx/(d||1)*300*dt; e.vy+=dy/(d||1)*300*dt; }
    for(const o of this.eaves) if(o!==e && o.state==='float') {
      const ox=e.x-o.x, oy=e.y-o.y, l=Math.hypot(ox,oy)||1;
      if(l<205) { e.vx+=ox/l*(205-l)*4*dt; e.vy+=oy/l*(205-l)*4*dt; }
    }
    if(Math.hypot(e.vx,e.vy)>190) { this.spray(e.x,e.y,1,170); this.onHit?.(e); }
    if(e.y>1290) this.eaves=this.eaves.filter(k=>k!==e);
  }

  // ------------------------------------------------------------ 灯船

  /** 一艘灯船从下游漂进来。 */
  launch(side:number):Boat {
    const b:Boat={x:450+side*262,y:1290,angle:-side*.12,seed:this.w.rng.next()*6,scale:1,alpha:1,lamp:.9,jolt:0,state:'drift',at:this.w.t,side,slip:0,next:0};
    this.boats.push(b);
    return b;
  }
  /** 直接停在岸边帮忙的船，直达后面几段和带着金印来的时候用。 */
  station(side:number) {
    const b=this.launch(side);
    b.state='free'; b.x=450+side*340; b.y=1180;
    return b;
  }
  /** 靠边的船位，同一边来了第二艘就停在前一艘上游。 */
  post(b:Boat) {
    const n=this.boats.filter(o=>o.side===b.side && (o.state==='free'||o.state==='help')).indexOf(b);
    return {x:450+b.side*(352-6*n),y:1010-165*n};
  }

  private sail(o:Boat,dt:number) {
    const {w}=this, t=w.t-o.at;
    o.jolt=Math.max(0,o.jolt-dt*1.6);
    if(o.state==='drift') { const v=250*Math.max(.12,1-t/2.6); o.y-=v*dt; }
    else if(o.state==='free' || o.state==='help') {
      const p=this.post(o), dx=p.x-o.x, dy=p.y+10*Math.sin(w.t*.9+o.seed)-o.y, d=Math.hypot(dx,dy), v=Math.min(260,d*1.6);
      if(d>1) { o.x+=dx/d*v*dt; o.y+=dy/d*v*dt; }
      const head=d>40 ? Math.atan2(dy,dx)+PI/2 : -o.side*.45;
      o.angle+=turn(o.angle,head)*Math.min(1,dt*2.6);
      o.lamp+=(1.25-o.lamp)*Math.min(1,dt*2);
      if(o.state==='free' && d<40) { o.state='help'; o.at=w.t; o.next=w.t+1.2; }
    } else if(o.state==='leave') { o.y-=(60+t*120)*dt; o.angle*=1-dt*2; }
    if(o.y<-200 || o.y>1400 || o.alpha<=0) this.boats=this.boats.filter(k=>k!==o);
  }

  // ------------------------------------------------------------ 铁链

  /** 链身从 a 到 b 往下坠 sag 像素，绷紧以后带一点颤。 */
  span(k:Chain,a:V3,b:V3,sag:number,n=14) {
    const L=Math.hypot(b.x-a.x,b.y-a.y)||1, tx=-(b.y-a.y)/L, ty=(b.x-a.x)/L, t=this.w.t;
    k.line.length=n+1;
    for(let i=0;i<=n;i++) {
      const u=i/n, s=Math.sin(u*PI), hum=k.strain*3.4*Math.sin(t*46+u*17)*s;
      k.line[i]={x:mix(a.x,b.x,u)+tx*hum+sag*.3*s*k.side,y:mix(a.y,b.y,u)+ty*hum+sag*s,z:mix(a.z,b.z,u)+22*s};
    }
  }
  /** 笔迹或漂檐碰到绷着的链子没有。 */
  crossed(k:Chain,pts:readonly number[],r=16) {
    for(let i=2;i<pts.length;i+=2) for(let j=1;j<k.line.length;j++) {
      const a=k.line[j-1], b=k.line[j], ax=pts[i-2], ay=pts[i-1], bx=pts[i], by=pts[i+1];
      const d=(px:number,py:number,qx:number,qy:number,rx:number,ry:number)=>(qx-px)*(ry-py)-(qy-py)*(rx-px);
      if(d(ax,ay,bx,by,a.x,a.y)*d(ax,ay,bx,by,b.x,b.y)<0 && d(a.x,a.y,b.x,b.y,ax,ay)*d(a.x,a.y,b.x,b.y,bx,by)<0) return {x:(a.x+b.x)/2,y:(a.y+b.y)/2};
      if(near(a.x,a.y,ax,ay,bx,by).d<r) return {x:a.x,y:a.y};
    }
  }
  touching(k:Chain,x:number,y:number,r:number) {
    for(let j=2;j<k.line.length;j++) if(near(x,y,k.line[j-1].x,k.line[j-1].y,k.line[j].x,k.line[j].y).d<r) return true;
    return false;
  }

  // ------------------------------------------------------------ 雨

  private rain(dt:number) {
    const {w}=this, {fx,r}=w, rng=fx.rng;
    this.drops+=dt*560*fx.density;
    for(;this.drops>=1;this.drops--) {
      const x=rng.range(-40,1040), y=rng.range(-80,1100), v=rng.range(1150,1500), end=y+v*.17;
      // 雨丝穿过光柱时是金的，在影子里就暗下去。
      const hot=this.lit(x-20,y+60), c=hot ? [3.4,2.3,1.1] : [.4,.53,.64];
      r.partHigh.emitRaw(x,y,-v*.16,v,.24,0,0,hot?4.6:3,hot?4.6:3,0,0,c[0],c[1],c[2],hot?.95:.6,c[0],c[1],c[2],PK.Spark);
      if(this.drops%3>=1 || end>=1200) continue;
      const size=rng.range(7,13);
      // 有显卡水面时雨点真的砸在水上，荡开的圈会互相穿过去。
      if(r.water?.live) r.water.drop(x-30,end,size*.95,size*.2);
      else r.partLow.emitRaw(x-30,end,0,0,.38,0,0,1.5,size,0,0,c[0]*.6,c[1]*.75,c[2]*.9,.5,c[0]*.3,c[1]*.4,c[2]*.5,PK.Ring,.18);
    }
  }

  /** 把这一刻的灯和遮挡物交给战场。 */
  light(lens:{x:number;y:number},angles:readonly number[],spread:number,beam:number,heat:number,extra:{x:number;y:number;r:number}[],base:{x:number;y:number;glow:number}) {
    this.cones.length=0; this.lamps.length=0; this.blockers.length=0;
    if(beam>.35) for(const a of angles) this.cones.push({x:lens.x,y:lens.y,radius:1500,angle:a,spread,color:[(2.3+.9*heat)*beam,(1.6-1.2*heat)*beam,(.72-.67*heat)*beam]});
    this.lamps.push(...this.cones);
    if(base.glow>.02) this.lamps.push({x:base.x,y:base.y+30,radius:330,color:[1.5*base.glow,.6*base.glow,.12*base.glow]});
    for(const o of this.boats) if(o.lamp>.05 && this.lamps.length<8) {
      const k=o.lamp*o.alpha, c=Math.cos(o.angle), n=Math.sin(o.angle);
      this.lamps.push({x:o.x-n*62,y:o.y+c*62,radius:o.state==='help'?290:190,color:[1.5*k,.6*k,.12*k]});
    }
    for(const e of this.eaves) if((e.state==='float' || e.state==='shot') && this.blockers.length<10) this.blockers.push({x:e.x,y:e.y,r:this.radius(e)});
    this.blockers.push(...extra.slice(0,12-this.blockers.length));
  }

  /** 这一刻的动静推给显卡水面：水浪、漂檐、船、塔基。 */
  stir(tower:{x:number;y:number},stand:number) {
    const s=this.w.r.water;
    if(!s.live) return;
    // 推得动檐的那圈浪带着白沫，浪头走到哪，檐就在那时被推。
    for(const r of this.rings) s.ring(r.x,r.y,r.r,r.push?15:12,(r.push?150:85)*Math.min(1.3,r.power),r.push?4.5*r.power:1.2*r.power);
    for(const e of this.eaves) {
      if(e.state==='fly') continue;
      const w=this.radius(e), k=1-e.sunk;
      s.hull(e,e.x,e.y+e.size*.24,w*1.02,e.size*.55,e.angle,7*k,.3);
      if(e.state==='float') s.stone(e.x,e.y+e.size*.16,w*.86,e.size*.34,e.angle);
      s.press(e.x,e.y+e.size*.42,w,e.size*.3,e.angle,70*Math.sin(this.w.t*11+e.seed)*k,.7*k);
    }
    for(const o of this.boats) s.hull(o,o.x,o.y,21*o.scale,80*o.scale,o.angle,6*o.alpha,.5);
    if(stand>.5) {
      const t=this.w.t;
      s.stone(tower.x,tower.y+22,128,74);
      s.press(tower.x,tower.y+26,156,96,0,17*Math.sin(t*9.5)+9*Math.sin(t*4.3),.7);
    }
  }

  dispose() { this.eaves.length=this.boats.length=this.rings.length=0; }
}

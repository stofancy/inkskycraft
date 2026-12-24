// 首领共用的底子：接入世界与渲染的约定，以及重击、余势、认笔、共享血量这几件每个首领都要做的事。
// 招式、场景物件和演出写在各自的首领文件里。
import type { Renderer } from '../gl/renderer';
import type { DamageSource, Sfx } from '../types';
import type { HitKind } from '../game/combat-log';
import type { Enemy } from '../game/enemy';
import type { World } from '../game/world';
import type { Co } from '../core/tasks';

/**
 * 挂在首领本体的 data.actor 上。有它的首领由自己画战场和身体，
 * 世界不再给它画贴图、投影、段名字幕、血条旁提示和「撑过攻势」。
 */
export interface BossActor {
  /** false 时玩家不会自动开火，开场与结尾用。 */
  ready:boolean;
  /** true 时双方停火，泼墨和招式也收住，手里只留一支笔。终局演出用。 */
  truce?:boolean;
  /**
   * 每个绘制帧调一次，在普通敌机之前。写 r.arena 指定战场，用 r.relief / r.ground / r.air 画身体和场景物件。
   * 只读战斗状态，不改；暂停时也会反复调用。
   */
  draw(r:Renderer):void;
  /** 玩家和敌弹之后再画的东西，如近处的雾、掠过镜头的翅膀。 */
  front?(r:Renderer):void;
  /** 键盘和手柄起笔的位置：[x, y, 起笔要离开多远]。left 是玩家正往左推。 */
  pen?(left:boolean):[number,number]|[number,number,number]|undefined;
  /** 打掉一段后的脱力反应，代替通用的爆炸和闪白。 */
  loosen?():void;
  /** 全部打完后的收场，代替通用的连环爆炸。won 为假表示拖过了时限。演完由世界移除本体。 */
  farewell?(won:boolean):Co;
}

export const PI=Math.PI, TAU=PI*2;
export const clamp01=(v:number)=>v<0?0:v>1?1:v;
export const smooth=(v:number)=>{ v=clamp01(v); return v*v*(3-2*v); };
export const mix=(a:number,b:number,k:number)=>a+(b-a)*k;
/** b 相对 a 的最短转角。 */
export const turn=(a:number,b:number)=>Math.atan2(Math.sin(b-a),Math.cos(b-a));

/**
 * 换招不瞬移。每帧把招式算出的目标位置交给 to()，招式切换那一帧调 cut()，
 * 旧招的位置和速度会平滑地并进新招，约 0.4 秒收干净。
 */
export class Glide {
  x=0; y=0; vx=0; vy=0;
  private lx=NaN; private ly=NaN;
  private ox=0; private oy=0; private ovx=0; private ovy=0;
  private turned=false;
  constructor(private readonly stiff=11) {}
  place(x:number,y:number) { this.x=this.lx=x; this.y=this.ly=y; this.vx=this.vy=this.ox=this.oy=this.ovx=this.ovy=0; this.turned=false; }
  cut() { this.turned=true; }
  to(x:number,y:number,dt:number) {
    if(!(dt>0)) return this;
    if(Number.isNaN(this.lx)) { this.place(x,y); return this; }
    if(this.turned) {
      this.ox=this.x+this.vx*dt-x; this.oy=this.y+this.vy*dt-y;
      this.ovx=this.vx; this.ovy=this.vy;
      this.turned=false;
    } else {
      const w=this.stiff, e=Math.exp(-w*dt), cx=this.ovx+w*this.ox, cy=this.ovy+w*this.oy;
      this.ox=(this.ox+cx*dt)*e; this.ovx=(this.ovx-w*cx*dt)*e;
      this.oy=(this.oy+cy*dt)*e; this.ovy=(this.ovy-w*cy*dt)*e;
    }
    const nx=x+this.ox, ny=y+this.oy;
    this.vx=(nx-this.x)/dt; this.vy=(ny-this.y)/dt;
    this.x=nx; this.y=ny; this.lx=x; this.ly=y;
    return this;
  }
}

/** 笔迹离一个圆最近的地方。dx、dy 是那一处的运笔方向（单位向量）。 */
export interface Touch { x:number; y:number; dx:number; dy:number; distance:number; length:number }
export function touchStroke(pts:readonly number[],x:number,y:number,r:number):Touch|undefined {
  let best:Touch|undefined, length=0;
  for(let i=2;i<pts.length;i+=2) {
    const ax=pts[i-2], ay=pts[i-1], ex=pts[i]-ax, ey=pts[i+1]-ay, l=Math.hypot(ex,ey);
    length+=l;
    if(l<.01) continue;
    const u=clamp01(((x-ax)*ex+(y-ay)*ey)/(l*l)), px=ax+ex*u, py=ay+ey*u, d=Math.hypot(x-px,y-py);
    if(d<=r && (!best || d<best.distance)) best={x:px,y:py,dx:ex/l,dy:ey/l,distance:d,length:0};
  }
  if(best) best.length=length;
  return best;
}

/** 每次收笔只认一回。每帧调 take()，刚收的那一笔返回点列，其余时候返回 undefined。 */
export class Strokes {
  private seen:readonly number[];
  constructor(private readonly w:World) { this.seen=w.brush.released; }
  take():readonly number[]|undefined {
    const pts=this.w.brush.released;
    if(pts===this.seen) return;
    this.seen=pts;
    return pts.length>=4 ? pts : undefined;
  }
}

/** 砸实了：顿帧、震屏、冲击波、墨和火星、两层声音。power 1 是整个身体砸下来，.4 是小件碰撞。 */
export function slam(w:World,x:number,y:number,power:number,o:{dirX?:number;dirY?:number;color?:[number,number,number];sound?:Sfx;take?:number}={}) {
  const pan=(x-450)/620, dx=o.dirX??0, dy=o.dirY??1;
  x=Math.min(870,Math.max(30,x)); y=Math.min(1160,Math.max(40,y));
  w.moves.hitstop(.085*power);
  w.fx.shake(.55*power);
  w.fx.impulse(dx*24*power,dy*13*power);
  w.fx.shockwave(x,y,300*power,13,.5);
  w.fx.push(x,y,dx*900,dy*500,150);
  w.fx.ink(x,y,120*power,.7);
  w.fx.burst(x,y,Math.round(46*power),620,o.color??[.82,.95,.92],.75);
  w.fx.burst(x,y,Math.round(18*power),340,[1.5,.95,.4],.55);
  w.sfx(o.sound??'explode_m',{vol:.9*power,pan,take:o.take});
  // 每次都叠零件碎裂，听多了就只剩这一声。只留给真正的重击。
  if(power>=.75) w.sfx('boss_part',{vol:.55*power,pan});
}

/** 扫过去的东西打不打得到玩家。上一帧和这一帧之间补足步子，挥得再快也不会穿过去。 */
export function sweep(w:World,owner:Enemy,was:{x:number;y:number}[],now:{x:number;y:number}[],r:number) {
  const p=w.player;
  if(!p.alive || was.length!==now.length) return false;
  let far=0;
  for(let i=0;i<now.length;i++) far=Math.max(far,Math.hypot(now[i].x-was[i].x,now[i].y-was[i].y));
  const steps=Math.max(1,Math.ceil(far/Math.max(12,r)));
  for(let n=1;n<=steps;n++) {
    const k=n/steps;
    let ax=0, ay=0;
    for(let i=0;i<now.length;i++) {
      const bx=mix(was[i].x,now[i].x,k), by=mix(was[i].y,now[i].y,k);
      const ex=bx-ax, ey=by-ay, l2=ex*ex+ey*ey;
      const u=i && l2>0 ? clamp01(((p.x-ax)*ex+(p.y-ay)*ey)/l2) : 1;
      if(Math.hypot(p.x-(i?ax+ex*u:bx),p.y-(i?ay+ey*u:by))<r) { w.sweepHit(owner,p.x,p.y,r); return true; }
      ax=bx; ay=by;
    }
  }
  return false;
}

/**
 * 几个可打的部位共用本体一条血。rate 按部位和当下破绽给倍率，返回 0 就是打不动。
 * 同一帧里同一种来源打中多个部位，只算最疼的那一下。
 */
export function shareHealth(w:World,body:Enemy,parts:readonly Enemy[],rate:(part:Enemy,x:number,y:number,source:DamageSource)=>number) {
  let frame=-1;
  const high=new Map<DamageSource,number>();
  for(const p of parts) {
    p.phaseLock=true;
    p.data.paperOwner=p===body ? undefined : body;
    p.data.applyDamage=(amount:number,source:DamageSource,x:number,y:number,_kind?:HitKind)=>{
      if(body.dead || body.hp<=0) return 0;
      amount*=rate(p,x,y,source);
      if(frame!==w.frameNo) { frame=w.frameNo; high.clear(); }
      if(source==='ink' || source==='blue' || source==='companion') {
        const top=high.get(source)??0;
        high.set(source,Math.max(top,amount));
        amount-=top;
      }
      if(!(amount>0)) return 0;
      const before=body.hp;
      body.hp=Math.max(0,before-amount);
      for(const q of parts) if(q!==body) { q.maxHp=body.maxHp; q.hp=body.hp; }
      return before-body.hp;
    };
  }
}

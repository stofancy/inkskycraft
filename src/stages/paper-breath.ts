// 每簇火舌都跟随一枚实弹。被云桥、墨墙挡掉的部分会留下真正可穿过的断口。
import type { Bullet } from '../game/bullets';
import type { PaperBattle } from './paper-battle';
import { segDist2 } from '../core/math';

interface Ember { bullet:Bullet; id:number }
export function liveEmber({bullet,id}:Ember) {
  return !bullet.dead && bullet.flightId===id;
}

export class PaperBreath {
  readonly jets:{angle:number; path:Ember[]}[];
  private next = 0;
  stopped = false;

  /** 盘在峰上时只吐一股横扫的火，躲到别的峰后面就烧不到。没有峰可躲时换成中间留缝的两股。 */
  readonly sweeping:boolean;

  constructor(readonly owner:PaperBattle, readonly round:number) {
    this.sweeping=!!owner.perch && owner.harbor.peaks.shelter(owner.head.y);
    if(owner.perch) {
      const axis=owner.sweepAngle(this.sweeping?0:.5), width=this.sweeping?.028:.19;
      this.jets=[{angle:axis-width,path:[]},{angle:axis+width,path:[]}];
      return;
    }
    const axis=owner.fireAxis, width=owner.phase===4?.148:.174;
    this.jets=[{angle:axis-width,path:[]},{angle:axis+width,path:[]}];
  }

  get feeding() {
    const b=this.owner;
    if(b.move==='perch') return !!b.breathing && b.breathing.sweep>=0 && b.breathing.sweep<=1 && !this.stopped;
    return b.move==='fire' && b.round===this.round && (b.active||b.warning) && !this.stopped;
  }

  cut() {
    this.stopped=true;
    const {w,head:h}=this.owner;
    for(const jet of this.jets) for(const q of jet.path) if(liveEmber(q)) w.bulletToGold(q.bullet);
    h.frame=1;
    const m=h.anchor('mouth');
    w.fx.burst(m.x,m.y,24,183,[1.68,.53,.1],.45);
    w.sfx('boss:paper_wind',{vol:.86,pan:(m.x-450)/620});
  }

  /** 横扫的火是连成一片的。相邻两簇火舌之间也烧人，中间被山挡断的地方不算。 */
  touches(x:number,y:number) {
    if(!this.sweeping || this.stopped) return false;
    for(const {path} of this.jets) for(let i=1;i<path.length;i++) {
      const a=path[i-1], b=path[i];
      if(!liveEmber(a) || !liveEmber(b)) continue;
      const p=a.bullet, q=b.bullet;
      if(Math.hypot(p.x-q.x,p.y-q.y)<96 && segDist2(x,y,p.x,p.y,q.x,q.y)<(this.owner.w.player.hitR+p.radius)**2) return true;
    }
    return false;
  }

  tick() {
    if(this.touches(this.owner.w.player.x,this.owner.w.player.y)) this.owner.w.player.onFatalHit();
    const {w,head:h,harbor,perch}=this.owner;
    const p=perch ? this.owner.breathing?.sweep ?? 0 : this.owner.progress;
    if(!this.feeding || !perch && !this.owner.active || w.t<this.next) return;
    const {x,y}=h.anchor('mouth');
    if(!this.next) {
      w.sfx('boss:paper_stream',{pan:(x-450)/620});
    }
    // 先聚后散。两道焰心的间隔不随弹速改变，转向之后也能按预告避开。
    const speed=this.sweeping?520:408;
    this.next=w.t+.056/w.difficulty.speed;
    if(w.bulletCount()+2>96*w.difficulty.count || Math.hypot(w.player.x-x,w.player.y-y)<162) return;
    for(const [i,jet] of this.jets.entries()) {
      if(this.sweeping) jet.angle=this.owner.sweepAngle(p)+(i?.028:-.028);
      const angle=jet.angle+.011*Math.sin(14*p+3*i);
      const bullet=w.shoot(x,y,angle,speed,{life:4.5,shape:'ember',color:'amber',
        size:20+4*Math.sin(p*Math.PI),update:harbor.block});
      jet.path.push({bullet,id:bullet.flightId});
    }
  }
}

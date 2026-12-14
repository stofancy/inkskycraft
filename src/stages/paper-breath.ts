// 每簇火舌都跟随一枚实弹。被云桥、墨墙挡掉的部分会留下真正可穿过的断口。
import type { Bullet } from '../game/bullets';
import type { PaperBattle } from './paper-battle';

interface Ember { bullet:Bullet; id:number }
export function liveEmber({bullet,id}:Ember) {
  return !bullet.dead && bullet.flightId===id;
}

export class PaperBreath {
  readonly jets:{angle:number; path:Ember[]}[];
  private next = 0;
  stopped = false;

  constructor(readonly owner:PaperBattle, readonly round:number) {
    const axis=owner.fireAxis, width=owner.phase===4?.148:.174;
    this.jets=[{angle:axis-width,path:[]},{angle:axis+width,path:[]}];
  }

  get feeding() {
    const b=this.owner;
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

  tick() {
    const {w,head:h,harbor,progress:p}=this.owner;
    if(!this.feeding || !this.owner.active || w.t<this.next) return;
    const {x,y}=h.anchor('mouth');
    if(!this.next) {
      w.sfx('roar',{pan:(x-450)/620});
      w.sfx('boss:paper_burn',{vol:.75});
    }
    // 先聚后散。两道焰心的间隔不随弹速改变，转向之后也能按预告避开。
    const speed=408;
    this.next=w.t+.056/w.difficulty.speed;
    if(w.bulletCount()+2>96*w.difficulty.count || Math.hypot(w.player.x-x,w.player.y-y)<162) return;
    for(const [i,jet] of this.jets.entries()) {
      const angle=jet.angle+.011*Math.sin(14*p+3*i);
      const bullet=w.shoot(x,y,angle,speed,{life:4.5,shape:'ember',color:'amber',
        size:20+4*Math.sin(p*Math.PI),update:harbor.block});
      jet.path.push({bullet,id:bullet.flightId});
    }
  }
}

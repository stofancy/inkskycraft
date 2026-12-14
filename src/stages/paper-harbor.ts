// 云梭随朱雀留出的航道飞行。浮岛和桥面挡住纸龙的弹，龙头、爪和甩尾可撞碎掩体。
import type { Enemy } from '../game/enemy';
import type { G } from '../game/api';
import type { World } from '../game/world';
import type { Bullet } from '../game/bullets';
import { clamp, approach, segDist2, segIntersect } from '../core/math';
import type { PaperMotion } from './paper-motion';

interface Cover {
  part:Enemy; x:number; y:number; rx:number; ry:number; at:number;
  hitAt:number; brokenAt:number; hitX:number; hitY:number;
}
interface Chain {
  claw:Enemy;
  at:number;
  hooked:boolean;
  counter:boolean;
  cut:number;
  tow:number;
  tension:number;
  line:number[];
}

// 两翼各撑一回青帆。船甲不足一半时，用余下桥板补一面。
export const cloudWings = (armor:number) => armor>=50 ? 2 : 1;
export const canopyWidth = (age:number) => 109*Math.sin(Math.PI/2*clamp(age/.74,0,1));
export function underCanopy(p:G['player'], x:number, y:number, age:number) {
  return p.alive && p.y>y+55 && Math.abs(p.x-x)<=canopyWidth(age);
}
export const CREW_ROLES = ['工头','老翁','少年'] as const;

// 桥工按过桥时的红、绿、蓝衣辨认。旧进度只记人数，仍按原来的过桥顺序登船。
export function cloudCrew(g:G) {
  const landed = g.chapterPath.bridgeCrew ?? (1<<g.rescued)-1;
  return [0,1,2].filter(i=>landed&(1<<i));
}

export function crossesChain(points:readonly number[],line:readonly number[]) {
  if (points.length < 4) return false;
  const x = points[0], y = points[1];
  let reach = false, hit = false;
  for (let i=2;i<points.length;i+=2) {
    if (Math.hypot(points[i]-x,points[i+1]-y)>48) reach = true;
    if (!hit) for (let j=2;j<line.length;j+=2) {
      if (segIntersect(points[i-2],points[i-1],points[i],points[i+1],line[j-2],line[j-1],line[j],line[j+1])>=0 ||
          segDist2(points[i],points[i+1],line[j-2],line[j-1],line[j],line[j+1])<15*15) {
        hit = true;
        break;
      }
    }
    if (reach && hit) return true;
  }
  return false;
}

export class PaperHarbor {
  readonly ship:Enemy;
  readonly kites:Enemy[];
  covers:Cover[] = [];
  chain:Chain | null = null;
  durability = 100;
  blocked = 0;
  private nextCover = Infinity;
  private mirrored = false;
  private seen:readonly number[];
  nextHook = 0;
  private lastX = 260;
  private lastY = 935;

  constructor(private w:World) {
    this.ship = this.prop('pd-ship',257,1220);
    this.ship.data.crew = cloudCrew(w);
    this.kites = [-1,1].map(()=>this.prop('e_kite',0,0,.72));
    this.seen = w.brush.released;
    this.terrain();
  }

  private prop(sprite:string,x:number,y:number,scale=1) {
    const e = this.w.spawn({sprite,hp:1,invulnerable:true,noCollide:true},x,y);
    e.data.decorative = true;
    e.data.contentRole = 'prop';
    e.scaleX = e.scaleY = scale;
    return e;
  }

  private terrain() {
    const specs = [[152,497,1,67,82],[736,651,1.12,78,88],[207,900,.79,55,70],[606,401,.93,166,35]];
    this.covers = specs.map(([cx,y,scale,rx,ry],i)=>{
      const x = this.mirrored ? 900-cx : cx;
      const part = this.prop(i===3?'pd-bridge':'pd-island',x,-135,scale);
      part.def.ground = true;
      part.mirror = i%2 === 1;
      part.data.paperCover=true;
      part.tint = i===3 ? [.88,.9,.91] : [.73,.84,.81];
      return {part,x,y,rx,ry,at:this.w.t+i*.12,hitAt:-Infinity,brokenAt:Infinity,hitX:x,hitY:y};
    });
    this.mirrored = !this.mirrored;
    this.nextCover = Infinity;
  }

  // 敌弹移位后执行，按这帧实际走过的线段检查，不会从桥下漏过去。
  block = (b:Bullet,dt:number) => {
    for (const c of this.covers) {
      if (c.part.dead || c.part.y < c.y-1) continue;
      const x = (b.x-c.x)/c.rx, y = (b.y-c.y)/c.ry;
      if (segDist2(0,0,x,y,x-b.vx*dt/c.rx,y-b.vy*dt/c.ry) >= 1) continue;
      const w=this.w;
      if (++this.blocked===1) {
        w.ui.popup(c.x,Math.max(150,c.y-c.ry-22),c.part.def.sprite==='pd-bridge' ? '悬桥挡弹' : '浮岛挡弹','chain');
      }
      c.hitAt=w.t; c.hitX=b.x; c.hitY=b.y;
      w.fx.burst(b.x,b.y,3,70,[.42,1.5,1.45],.25);
      return false;
    }
  };

  crash(x:number,y:number,r:number) {
    const w = this.w;
    for (const c of this.covers) {
      if (c.part.dead || c.part.y < c.y-1 || ((x-c.x)/(c.rx+r))**2+((y-c.y)/(c.ry+r))**2 >= 1) continue;
      // 这一帧就能从断口飞过。崩落残片只读最后一次接触点，不再拦弹。
      c.brokenAt=w.t;
      c.hitX=clamp(x,c.x-c.rx*.86,c.x+c.rx*.86);
      c.hitY=clamp(y,c.y-c.ry,c.y+c.ry);
      w.remove(c.part);
      w.fx.burst(c.hitX,c.hitY,33,240,[.9,.85,.69]);
      w.fx.shockwave(c.hitX,c.hitY,175,5,.47);
      const bridge=c.part.def.sprite==='pd-bridge';
      w.sfx(bridge?'explode_m':'explode_s',{pan:(c.hitX-450)/570});
      if (this.covers.every(v=>v.part.dead)) this.nextCover = w.t+3;
    }
  }

  entrance(h:Enemy,k:number) {
    for (const [i,p] of this.kites.entries()) {
      const side=i?1:-1, span=152+158*Math.sin(k*Math.PI)**2;
      p.x=h.x+side*span*h.cosA+span*.66*h.sinA;
      p.y=h.y+side*span*h.sinA-span*.66*h.cosA;
      p.angle=h.angle+Math.PI+side*.4;
      p.alpha = clamp((1-k)*4,0,1);
    }
  }

  tick() {
    const {ship,w} = this;
    if (w.t > this.nextCover) this.terrain();
    for (const c of this.covers) {
      const t = clamp((w.t-c.at)/2.65,0,1);
      c.part.y = c.y-(135+c.y)*(1-t)**3;
    }
    const c = this.chain;
    if (c && c.cut === Infinity && c.hooked) {
      const dx = c.claw.x-ship.x, dy = c.claw.y-ship.y;
      const len = Math.hypot(dx,dy)||1;
      const step = Math.min(len,(45+32*c.tension)*w.dt);
      ship.x += step*dx/len;
      ship.y += step*dy/len;
      c.tow = Math.min(1,c.tow+w.dt/(6.6*w.difficulty.warn));
    } else {
      const {player:p} = w;
      this.lastX = approach(this.lastX,clamp(p.x*.6-32,105,670),3.7,w.dt);
      this.lastY = approach(this.lastY,clamp(p.y*.52+386,715,1060),3.7,w.dt);
      ship.x = approach(ship.x,this.lastX,3.5,w.dt);
      ship.y = approach(ship.y,this.lastY,3.5,w.dt);
      if (c && w.t-c.cut>.6) this.chain = null;
    }
    ship.angle = Math.sin(w.t*2)*.04;
  }

  hurt(amount:number) {
    if (!this.durability) return;
    const wings = cloudWings(this.durability);
    this.durability = Math.max(0,this.durability-amount);
    if (cloudWings(this.durability)<wings)
      this.w.ui.popup(clamp(this.ship.x,172,728),this.ship.y-70,'船甲受损 · 剩一面帆','info');
    this.ship.flash = amount>1 ? .8 : .27;
    this.ship.tint = this.durability ? [1,.8,.76] : [.7,.58,.55];
    this.w.fx.burst(this.ship.x,this.ship.y,amount>1 ? 22 : 5,155,[1.8,.58,.22]);
    if (amount>1 || !this.durability) this.w.sfx('counter_fail');
  }

  repair(amount:number, byStamp = false) {
    const before = this.durability;
    this.durability = Math.min(100,before+amount);
    this.ship.tint = [1,1,1];
    const restored = cloudWings(this.durability)>cloudWings(before);
    if (restored || byStamp) {
      const text = restored ? '补好船甲 · 两面青帆' : '圈印补甲 +' + (this.durability-before);
      this.w.ui.popup(clamp(this.ship.x,172,728),this.ship.y-70,text,'chain');
    }
    this.w.fx.shockwave(this.ship.x,this.ship.y,115,5,.42);
  }

  cast(f:PaperMotion,claw:Enemy) {
    const {w,ship} = this;
    // 钩住时露出较脆的爪尖。即使只有一级朱炮也有足够时间移到它下方并射断。
    claw.maxHp = 43;
    claw.hp = Math.min(claw.hp,claw.maxHp);
    this.seen = w.brush.released;
    this.chain = {claw,at:w.t,hooked:false,counter:false,cut:Infinity,tow:0,tension:0,line:[]};
    w.player.ink = Math.max(.5,w.player.ink);
    f.hook(claw,ship);
    f.head.data.paperPen = (left:boolean) => {
      const path = this.chain!.line;
      return [clamp(path[12]+(left?137:-137),12,888),path[13]];
    };
  }

  tug(f:PaperMotion) {
    const c = this.chain;
    if (!c || c.cut !== Infinity) return;
    const {ship,w} = this, claw = c.claw;
    const reach = clamp((w.t-c.at)/.65,0,1);
    if (reach===1 && !c.hooked) {
      c.hooked = true;
      w.journal.event('钩住云梭');
      w.sfx('boss:paper_hook');
      w.fx.burst(ship.x,ship.y,15,120,[1.5,.68,.25]);
    }
    c.tension = f.tether?.tension ?? 0;
    for (let i=0;i<=12;i++) {
      const u = i/12*reach;
      c.line[2*i] = claw.x+(ship.x-claw.x)*u + Math.sin(u*Math.PI)*3*c.tension*Math.sin(w.t*33);
      c.line[2*i+1] = claw.y+(ship.y-claw.y)*u + 155*u*(1-u)*(1-c.tension);
    }
    const stroke = w.brush.released;
    const cut = stroke !== this.seen && crossesChain(stroke,c.line);
    this.seen = stroke;
    // 挂钩必须由真实交互解开。追着龙首开火、灼烧和连带伤害不再替玩家割断绳索。
    if (cut || claw.hp<=0) this.cut(f,true);
    else if (c.tow>=1) {
      this.hurt(28);
      this.cut(f,false);
    }
  }

  cut(f:PaperMotion,won:boolean) {
    const c = this.chain;
    if (!c || c.cut!==Infinity) return;
    const w = this.w;
    c.cut = w.t;
    f.head.data.paperPen = undefined;
    this.nextHook = w.t+5.65;
    w.journal.event(won ? c.claw.hp<=0 ? '破爪松钩' : '横断锁链' : '云梭受损');
    if (won) {
      f.recoil();
      w.clearBullets(true);
      w.sfx('boss:paper_cut',{take:1});
      w.fx.burst(c.line[12],c.line[13],26,185,[1.8,1.4,.6]);
      this.repair(10);
    }
    f.unhook();
  }

  dispose() {
    for (const e of [this.ship,...this.kites,...this.covers.map(c=>c.part)]) this.w.remove(e);
  }
}

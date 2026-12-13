// 查封令和大印都是实物。名字可逐个射断，也可横划除名。圈印只破当次追击。
import { clamp, extractLoops, lerp, pointInPoly } from '../core/math';
import type { Enemy } from '../game/enemy';
import type { World } from '../game/world';

type Point = { x:number; y:number };
const X = 450, TOP = 259;
export const ROW_HALF = 82;
const tagY = (i:number) => TOP + 108 + i * 62;
const smooth = (t:number) => t * t * (3 - 2 * t);

interface Row {
  name:string;
  part:Enemy;
  burnedAt:number;
}

// 线段截到这一行的高度内再量横向覆盖，触控快速划过、左右手反向划都有效。
export function strikesRow(y:number, pts:readonly number[]) {
  let left = Infinity, right = -Infinity;
  for (let i = 2; i < pts.length; i += 2) {
    const a = pts[i-2], b = pts[i], dy = pts[i+1] - pts[i-1];
    if (Math.min(pts[i-1],pts[i+1]) > y + 22 || Math.max(pts[i-1],pts[i+1]) < y - 22) continue;
    const t1 = dy ? clamp((y - 22 - pts[i-1])/dy,0,1) : 0;
    const t2 = dy ? clamp((y + 22 - pts[i-1])/dy,0,1) : 1;
    left = Math.min(left,lerp(a,b,t1),lerp(a,b,t2));
    right = Math.max(right,lerp(a,b,t1),lerp(a,b,t2));
  }
  return Math.min(X+ROW_HALF,right) - Math.max(X-ROW_HALF,left) >= ROW_HALF * 1.12;
}

export class PaperRegister {
  readonly scroll:Enemy;
  readonly rows:Row[];
  readonly start:number;
  private seen:readonly number[];
  private next:number;
  stamp:Enemy | null = null;
  private stampAt = 0;
  private order = 1;
  lit = -1;
  goal:Point = {x:X,y:900};
  progress = 0;
  landed = false;
  private trail: (Point & {at:number})[] = [];
  get left() { return this.rows.filter(r=>!Number.isFinite(r.burnedAt)).length; }

  constructor(readonly w:World, readonly head:Enemy, readonly ship:Enemy, readonly hitShip:(amount:number)=>void) {
    this.start = w.t;
    this.next = w.t + 1.4;
    this.seen = w.brush.released;
    this.scroll = w.spawn({sprite:'pd-scroll', hp:1, noCollide:true, invulnerable:true},X,TOP+143);
    this.scroll.data.decorative = true;
    this.rows = ['云梭','朱雀'].map((name,i) => {
      const part = w.spawn({sprite:'pd-register',hp:128,radius:23,noCollide:true},X,tagY(i));
      part.phaseLock = true;
      part.data.contentRole = 'part';
      part.data.paperOwner = head;
      part.data.brushRadius = 2;
      part.data.name = name;
      return {part,name,burnedAt:Infinity};
    });
    head.data.paperPen = (left:boolean) => {
      const row = this.rows.find(r=>!Number.isFinite(r.burnedAt));
      return [X+(left?108:-108), row?.part.y ?? tagY(0)];
    };
    head.data.objective = true;
    head.maxHp = head.hp = this.rows.reduce((total,r)=>total+r.part.maxHp,0);
    w.player.ink = Math.max(.8,w.player.ink);
  }

  private throwStamp() {
    const {w,head} = this;
    // 先找尚未除名的人。划掉哪一行，哪一路压印随之解除。
    this.lit = this.rows[this.order].part.hp > 0 ? this.order : 1-this.order;
    this.order = 1-this.lit;
    this.stampAt = w.t;
    this.trail.length = 0;
    this.progress = 0;
    this.landed = false;
    this.stamp = w.spawn({sprite:'pd-stamp', hp:61, noCollide:true},head.x,head.y);
    this.stamp.phaseLock = true;
    this.stamp.data.contentRole = 'part';
    this.stamp.data.start = {x:head.x,y:head.y};
    head.data.stampHit = this.stamp;
    w.sfx('warning',{vol:.55});
  }

  private clearStamp(counter:boolean) {
    const {w,stamp} = this;
    if (!stamp) return;
    if (counter) {
      w.fx.explosion(stamp.x,stamp.y,'m','fire');
      w.fx.burst(stamp.x,stamp.y,24,210,[1.8,.9,.25]);
      w.fx.shockwave(stamp.x,stamp.y,170,7,.42);
      w.sfx('boss_part');
      w.clearBullets(true);
    }
    w.remove(stamp);
    this.stamp = this.head.data.stampHit = null;
    this.lit = -1;
    this.next = w.t + 2.25;
  }

  private attack(stamp:Enemy) {
    const {w,ship} = this;
    if (stamp.hp <= 0 || this.rows[this.lit].part.hp <= 0) {
      this.clearStamp(true);
      return;
    }
    const age = w.t-this.stampAt;
    const center = this.lit === 1 ? w.player : ship;
    const lock = 1.25, warn = 1.45 * w.difficulty.warn;
    if (age < lock) this.goal = {x:center.x,y:center.y};
    const k = smooth(clamp(age/.67,0,1)), start = stamp.data.start;
    this.progress = clamp((age-lock)/warn,0,1);
    const drop = smooth(clamp((age-lock-warn)/.18,0,1));
    stamp.x = lerp(start.x,this.goal.x,k);
    stamp.y = lerp(start.y,Math.max(90,this.goal.y-113),k);
    stamp.y = lerp(stamp.y,this.goal.y,drop);
    stamp.scaleX = stamp.scaleY = 1.22 - drop * .26;
    stamp.angle = (1-k)*1.8;
    this.trail.push({x:stamp.x,y:stamp.y,at:w.t});
    while (this.trail[0].at < w.t - .55) this.trail.shift();
    const elapsed = age-lock-warn-.18;
    if (elapsed < 0) return;
    if (!this.landed) {
      this.landed = true;
      w.sfx('boss:paper_stamp');
      w.fx.impulse(0,8);
      w.fx.shockwave(stamp.x,stamp.y,230,9,.55);
      w.fx.burst(stamp.x,stamp.y,25,185,[1.7,.53,.21]);
      if (this.lit === 0 && Math.hypot(stamp.x-ship.x,stamp.y-ship.y)<94) this.hitShip(25);
    }
    // 大印只在落地瞬间有撞击，决死和回看沿用正常机体判定。
    stamp.def.noCollide = this.lit !== 1 || elapsed >= .14;
    if (elapsed > .14) {
      stamp.alpha = clamp(1-(elapsed-.14)/.45,0,1);
      stamp.data.decorative = true;
      if (!stamp.alpha) this.clearStamp(false);
    }
  }

  tick(armed:boolean) {
    const {w,head} = this;
    const stroke = w.brush.released;
    if (stroke !== this.seen) {
      this.seen = stroke;
      const loops = extractLoops(stroke,1500,120);
      if (this.stamp && loops.some(poly=>this.trail.some(p=>pointInPoly(p.x,p.y,poly)))) this.clearStamp(true);
      if (!loops.length) for (const {part} of this.rows)
        if (part.hp > 0 && strikesRow(part.y,stroke)) part.hp = 0;
    }
    if (!w.brush.active) w.player.ink = Math.max(w.player.ink,.42);
    let cut = false;
    for (const row of this.rows) {
      const p = row.part;
      if (p.hp <= 0 && !Number.isFinite(row.burnedAt)) {
        p.data.decorative = true;
        row.burnedAt = w.t;
        w.fx.burst(p.x,p.y,21,130,[1.7,.87,.25]);
        cut = true;
      }
      if (p.hp <= 0) {
        const curl = clamp((w.t-row.burnedAt)/.72,0,1);
        p.scaleX = 1-curl;
        p.x = X - ROW_HALF * curl;
        p.alpha = 1-curl;
      }
    }
    if (cut) w.sfx('boss:paper_cut',{take:2});
    head.hp = this.rows.reduce((total,r)=>total+r.part.hp,0);
    head.data.hudHint = '横划或射掉名字 · 剩 ' + this.left + ' 行';
    if (!this.left) head.data.paperPen = undefined;
    if (!armed) this.clearStamp(false);
    else if (this.stamp) this.attack(this.stamp);
    else if (w.t >= this.next && this.left) this.throwStamp();
  }

  dispose() {
    this.clearStamp(false);
    this.head.data.objective = false;
    this.head.data.paperPen = undefined;
    for (const row of this.rows) this.w.remove(row.part);
    this.w.remove(this.scroll);
  }
}

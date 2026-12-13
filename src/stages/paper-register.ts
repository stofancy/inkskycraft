// 横划或射断名字可除名。圈住悬空的官印能截下当次追击，把印上的金箔贴回云梭。
import { clamp, extractLoops, lerp, pointInPoly } from '../core/math';
import type { Enemy } from '../game/enemy';
import type { World } from '../game/world';
import { CREW_ROLES, type PaperHarbor } from './paper-harbor';

type Point = { x:number; y:number };
const X = 450, TOP = 259;
export const ROW_HALF = 82, STAMP_RADIUS = 80;
const FLIGHT = .67;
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
  returning: (Point & {part:Enemy; at:number; repair:boolean}) | null = null;
  get ship() { return this.harbor.ship; }
  private stampAt = 0;
  releasedAt = Infinity;
  get swift() { return this.releasedAt < Infinity && !this.stampAt; }
  get tearProgress() { return clamp((this.w.t-this.releasedAt)/.72,0,1); }
  get tearing() { return this.w.t>=this.releasedAt && this.tearProgress<1; }
  // 召出神兽前仍能看见名签。神兽出手时只在确实撕令的瞬间叠画卷轴。
  get present() { return this.tearing || this.left>0 && !this.w.mantra.cast?.released; }
  private order = 1;
  private loosenedUntil = 0;
  get loosened() { return this.w.t < this.loosenedUntil; }
  lit = -1;
  goal:Point = {x:X,y:900};
  progress = 0;
  landed = false;
  private trail: (Point & {at:number})[] = [];
  get left() { return Number(this.rows[0].burnedAt===Infinity) + Number(this.rows[1].burnedAt===Infinity); }
  get hoverX() {
    const side=this.stamp?.data.side;
    return side ? clamp(this.goal.x+side*154,96,804) : this.goal.x;
  }
  get hoverY() { return Math.max(90,this.goal.y-(this.lit===1 ? 144 : 113)); }
  get canTrace() { return !!this.stamp && !this.landed && this.w.t-this.stampAt>=FLIGHT; }

  private get hint() {
    if (!this.left) return;
    if (this.rows[0].part.data.shotArmor === undefined) return '横划或射掉名字 · 剩 ' + this.left + ' 行';
    if (this.loosened) return '封绳已断 · 射击名字';
    if (!this.canTrace) return '横划名字，或打碎官印';
    const action = this.harbor.durability<100 ? '圈印补甲' : '圈印回墨';
    const device = this.w.input.device;
    if (device==='touch') return action + ' · 横划除名';
    return (device==='gamepad' ? '原地按住 RT ' : '原地按住 C ') + action;
  }

  constructor(readonly w:World, readonly head:Enemy, readonly harbor:PaperHarbor) {
    this.start = w.t;
    this.next = w.t + 1.4;
    this.seen = w.brush.released;
    this.scroll = w.spawn({sprite:'pd-scroll', hp:1, noCollide:true, invulnerable:true},X,TOP+143);
    this.scroll.data.decorative = true;
    const pilot = CREW_ROLES[this.ship.data.crew[0]];
    this.rows = [pilot ? '云梭·'+pilot : '云梭','朱雀'].map((name,i) => {
      const part = w.spawn({sprite:'pd-register',hp:128,radius:23,noCollide:true},X,tagY(i));
      part.phaseLock = true;
      part.data.contentRole = 'part';
      part.data.paperOwner = head;
      part.data.shotArmor = .22;
      part.data.brushRadius = 2;
      part.data.name = name;
      return {part,name,burnedAt:Infinity};
    });
    head.data.paperPen = (left:boolean) => {
      // 印离开卷面后，单独按住画笔就能描一圈。带方向起笔仍按原来的顺序横划名字。
      if (this.stamp && this.canTrace && !w.input.axisX && !w.input.axisY)
        return [clamp(this.stamp.x,STAMP_RADIUS,900-STAMP_RADIUS),this.stamp.y-STAMP_RADIUS,STAMP_RADIUS];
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
    // 追朱雀的印从侧面悬起，避免不动时机头的自动火力先替玩家打碎。
    this.stamp.data.start = {x:head.x,y:head.y};
    this.stamp.data.side = this.lit===1 ? (w.player.x>450 ? -1 : 1) : 0;
    head.data.stampHit = this.stamp;
    w.sfx('warning',{vol:.55});
  }

  private clearStamp(outcome:'break'|'catch'|'expire') {
    const {w,stamp} = this;
    if (!stamp) return;
    // 划掉被追的名字也会撤印。只有拦截官印本身才绷断两道封绳。
    if (outcome === 'catch' || outcome === 'break' && stamp.hp <= 0 && !this.landed) {
      this.loosenedUntil = w.t + 2.25;
      for (const {part} of this.rows) if (part.hp > 0) {
        w.fx.burst(part.x,part.y,9,128,[1.75,1.24,.45]);
      }
    }
    if (outcome==='catch') {
      // 圈中时笔锋可能已经将大印打到零血。原印转为无碰撞的饰件，杜绝再被子弹或泼墨选中。
      stamp.data.decorative = stamp.invulnerable = stamp.def.noCollide = true;
      stamp.tint = [.52,1.95,1.75];
      this.returning = {part:stamp,x:stamp.x,y:stamp.y,at:w.t,repair:this.harbor.durability<100};
      w.fx.burst(stamp.x,stamp.y,18,145,[.54,1.85,1.42]);
    } else if (outcome==='break') {
      w.fx.explosion(stamp.x,stamp.y,'m','fire');
      w.fx.burst(stamp.x,stamp.y,24,210,[1.8,.9,.25]);
      w.fx.shockwave(stamp.x,stamp.y,170,7,.42);
      w.sfx('boss_part');
    }
    if (outcome!=='catch') w.remove(stamp);
    if (outcome!=='expire') w.clearBullets(true);
    this.stamp = this.head.data.stampHit = null;
    this.lit = -1;
    this.next = w.t + 2.25;
  }

  private returnStamp() {
    const r = this.returning;
    if (!r) return;
    const {w} = this, {part:p,repair} = r, dest = repair ? this.ship : w.player;
    const k = smooth(clamp((w.t-r.at)/.52,0,1));
    const arc = w.brush.reducedMotion ? 0 : Math.sin(k*Math.PI);
    p.x = lerp(r.x,dest.x,k) + (r.x>450 ? -41 : 41)*arc;
    p.y = lerp(r.y,dest.y,k) - 105*arc;
    p.angle = 1.2*arc;
    p.scaleX = p.scaleY = 1.15-.95*Math.sqrt(k);
    p.alpha = 1-.6*k;
    if (k<1) return;
    w.remove(p);
    this.returning = null;
    if (repair) this.harbor.repair(25,true);
    else {
      w.player.ink = Math.min(1,w.player.ink+.25);
      w.ui.popup(clamp(dest.x,142,758),dest.y-80,'圈印回墨','chain');
    }
    w.sfx(repair ? 'plank' : 'item_ink',{pan:(dest.x-450)/550});
    w.fx.burst(dest.x,dest.y,21,123,[.58,1.72,1.35]);
  }

  private attack(stamp:Enemy) {
    const {w,ship} = this;
    if (stamp.hp <= 0 || this.rows[this.lit].part.hp <= 0) {
      this.clearStamp('break');
      return;
    }
    const age = w.t-this.stampAt;
    const side = stamp.data.side;
    const center = this.lit === 1 ? w.player : ship;
    const lock = 1.25, warn = 1.45 * w.difficulty.warn;
    if (age < lock) this.goal = {x:center.x,y:center.y};
    const k = smooth(clamp(age/FLIGHT,0,1)), start = stamp.data.start;
    this.progress = clamp((age-lock)/warn,0,1);
    const drop = smooth(clamp((age-lock-warn)/.18,0,1));
    stamp.x = lerp(lerp(start.x,this.hoverX,k),this.goal.x,drop);
    stamp.y = lerp(start.y,this.hoverY,k);
    // 飞到印下能打满正面，侧面的雷弧仍有伤害。被追的名签、云梭和圈印另行处理。
    const aligned = Math.abs(w.player.x-stamp.x)<70;
    stamp.data.shotArmor = !side ? (age < FLIGHT ? .45 : 1)
      : age < FLIGHT ? .3 : aligned ? 1.25 : .38;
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
      if (this.lit === 0 && Math.hypot(stamp.x-ship.x,stamp.y-ship.y)<94) this.harbor.hurt(25);
    }
    // 大印只在落地瞬间有撞击，决死和回看沿用正常机体判定。
    stamp.def.noCollide = this.lit !== 1 || elapsed >= .14;
    if (elapsed > .14) {
      stamp.alpha = clamp(1-(elapsed-.14)/.45,0,1);
      stamp.data.decorative = true;
      if (!stamp.alpha) this.clearStamp('expire');
    }
  }

  tick(armed:boolean) {
    const {w,head} = this;
    const stroke = w.brush.released;
    if (stroke !== this.seen) {
      this.seen = stroke;
      const loops = extractLoops(stroke,1500,120);
      if (this.stamp && loops.some(poly=>this.trail.some(p=>pointInPoly(p.x,p.y,poly))))
        this.clearStamp(this.landed ? 'break' : 'catch');
      if (!loops.length) for (const {part} of this.rows)
        if (part.hp > 0 && strikesRow(part.y,stroke)) part.hp = 0;
    }
    if (!w.brush.active) w.player.ink = Math.max(w.player.ink,.42);
    let cut = false;
    for (const [index,row] of this.rows.entries()) {
      const p = row.part;
      // 悬印追谁，哪条绳就松一分。截印后两条一起松开。横划、大招和停火补救保留原判定。
      p.data.shotArmor = !armed ? undefined : this.loosened ? .72 : this.lit === index ? .4 : .22;
      // 停火补救保留原血量。紫电在底边也能锁到最后一行，无须另拾追踪矢。
      p.data.freeLock = !armed;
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
    if (cut && !this.left) {
      this.releasedAt = w.t;
      if (this.swift) {
        w.sfx('boss:paper_swift');
        w.say(this.ship.data.crew[0]===0 ? '工头' : '墨鸢','得意','印还没落，令就撕了！给你留壶墨！',2.6);
        w.ui.popup(clamp(this.ship.x,172,728),this.ship.y-74,'抢先撕令 · 云梭备墨','chain');
      }
      w.fx.shockwave(X,TOP+143,206,5,.42);
    }
    if (cut && !this.swift) w.sfx('boss:paper_cut',{take:2});
    if (this.releasedAt < Infinity) {
      // 令撕成两半后，船签与人签各回原主。泼墨期间仍由场内精灵完成归还。
      const k = smooth(this.tearProgress), arc = w.brush.reducedMotion ? .16 : 1;
      this.scroll.alpha = Math.max(0,1-k*24);
      for (let i=0;i<2;i++) {
        const p = this.rows[i].part, dest = i ? w.player : this.ship;
        const turn = i ? 1 : -1;
        p.x = lerp(X,dest.x,k) + arc*turn*132*Math.sin(k*Math.PI);
        p.y = lerp(tagY(i),dest.y,k) - arc*67*Math.sin(k*Math.PI);
        p.angle = arc*turn*(.08+k*2.2);
        p.scaleX = p.scaleY = 1-k*.72;
        p.alpha = clamp((1-k)*4,0,1);
      }
    }
    head.hp = this.rows.reduce((total,r)=>total+r.part.hp,0);
    this.returnStamp();
    if (!armed) this.clearStamp('expire');
    else if (this.stamp) this.attack(this.stamp);
    else if (w.t >= this.next && this.left) this.throwStamp();
    head.data.hudHint = this.hint;
    if (!this.left) head.data.paperPen = undefined;
  }

  dispose() {
    this.clearStamp('expire');
    if (this.returning) {
      this.w.remove(this.returning.part);
      this.returning = null;
    }
    this.head.data.objective = false;
    this.head.data.paperPen = undefined;
    for (const row of this.rows) this.w.remove(row.part);
    this.w.remove(this.scroll);
  }
}

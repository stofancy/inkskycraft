// 横划或射断名字可除名。圈住悬空的官印能截下当次追击，把印上的金箔贴回云梭。
import { angleDiff, clamp, extractLoops, lerp, pointInPoly } from '../core/math';
import { INK_DRY, type Enemy } from '../game/enemy';
import type { DamageSource } from '../types';
import type { World } from '../game/world';
import type { HitKind } from '../game/combat-log';
import { CREW_ROLES, type PaperHarbor } from './paper-harbor';

type Point = { x:number; y:number };
const X = 450, TOP = 259;
export const ROW_HALF = 82, STAMP_RADIUS = 80;
const SCROLL_H = 286, STAMP_LIFT = 144, STEP = 154;
const FLIGHT = .85, LOCK = 1.25, UNFOLD = .19;
// 每行内外各两结。射碎从右到左松一结，圈印能解一对。末笔留给玩家。
export const ROW_HP = 188;
const TAG = .25, KNOT = (1-TAG)/4;
const knotSide = (count:number) => count%2 ? -1 : 1;
export function knots(p:Enemy) {
  return p.data.shotArmor===undefined ? 0 : Math.max(0, Math.ceil((p.hpFrac-TAG)/KNOT));
}
const tagY = (i:number) => TOP + 108 + i * 62;
const smooth = (t:number) => t * t * (3 - 2 * t);

interface Row {
  name:string;
  part:Enemy;
  burnedAt:number;
  wetUntil:number;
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
  private recoilAt = -Infinity;
  get raising() {
    return this.stamp || !this.left ? 0 : smooth(clamp(1-(this.next-this.w.t)/.76,0,1));
  }
  get stagger() {
    return Math.sin(Math.PI*clamp((this.w.t-this.recoilAt)/.61,0,1));
  }
  get sealPoint() {
    const d=this.raising;
    return this.head.local(0,-18+d*86);
  }

  // 龙先收颈衔印，顿首时放出；空中被夺印后，昂首抖开鬃角。
  command() {
    const {w,head:h,stamp}=this, t=w.t-this.start;
    const lift=this.raising;
    const aim=stamp ?? (this.order===1?w.player:this.ship);
    const bow=stamp?Math.sin(Math.PI*clamp((w.t-this.stampAt)/.48,0,1)):0;
    const recoil=this.stagger;
    const a=(t-1.34)*.763;
    const x=450+(294-42*bow+24*recoil)*Math.cos(a);
    const y=337-184*Math.sin(a)-62*lift+63*bow+35*(stamp?this.progress:0)-55*recoil;
    const follow=1-Math.exp(-w.dt*9.7);
    h.x+=(x-h.x)*follow; h.y+=(y-h.y)*follow;
    const look=Math.atan2(h.x-aim.x,Math.max(155,aim.y-h.y));
    h.angle+=angleDiff(h.angle,look+Math.cos(a)*.6*recoil)*follow;
    h.frame=lift>.45 || bow>.1 || recoil>.1 ? 2:1;
  }
  releasedAt = Infinity;
  counters = 0;
  private missed = false;
  get swift() { return this.releasedAt < Infinity && this.counters>=2 && !this.missed; }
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
    const {x}=this.goal;
    if (this.lit!==1) return x;
    if (this.hoverY < TOP-STAMP_RADIUS || this.hoverY > TOP+SCROLL_H+STAMP_RADIUS)
      return x+(x>X ? -STEP : STEP);
    // 与卷面同高时在近岸展印。留出整圈的边距、名签的横划与回锋空间，
    // 从靠岸半边向内展，另一半向外展，保证至少 84 的侧移距离。
    const fromEdge=Math.min(x,900-x), inner=X-ROW_HALF-120;
    const lane=fromEdge<(STAMP_RADIUS+inner)/2
      ? Math.min(fromEdge+STEP,inner) : clamp(fromEdge-STEP,STAMP_RADIUS,inner);
    return x>X ? 900-lane : lane;
  }
  get hoverY() { return Math.max(90,this.goal.y-(this.lit===1 ? STAMP_LIFT : 113)); }
  get canTrace() { return !!this.stamp && !this.landed && this.w.t-this.stampAt>=FLIGHT; }

  // 只在红圈已经锁定且玩家仍在圈内时引导横移。绕到另一侧后不要又把人引回落点。
  get interceptDirection() {
    if (this.lit!==1 || this.progress<=0 || this.progress>=.84 || !this.canTrace) return 0;
    const p=this.w.player;
    if (Math.hypot(p.x-this.goal.x,p.y-this.goal.y)>104 || this.stamp?.data.front) return 0;
    return Math.sign(this.hoverX-this.goal.x);
  }

  get canDraw() { return this.w.brush.active || this.w.player.ink>=this.w.progression.brushMods.minInk; }
  get focus() {
    return this.rows.find(r=>r.part.hp>0 && !knots(r.part)) ??
      this.rows.find(r=>r.part.hp>0 && this.w.t>=r.wetUntil) ?? this.rows.find(r=>r.part.hp>0);
  }

  private get hint() {
    if (!this.left) return;
    const {w} = this;
    if (!this.canDraw) {
      if (!this.canTrace) return '墨尽 · 开火射穿名签';
      return this.lit===1 && !this.progress ? '红圈停后飞到印下' : '墨尽 · 飞到印下射击';
    }
    if (this.rows[0].part.data.shotArmor === undefined) return '横划或射掉名字 · 剩 ' + this.left + ' 行';
    const device = w.input.device;
    const key = device==='touch' ? '' : device==='gamepad' ? 'RT' : 'C';
    if (this.canTrace) {
      if (this.interceptDirection && !w.brush.active) return key ? '飞到印下开火，或按住 '+key+' 圈印' : '飞到印下开火，或圈住大印';
      const action = this.harbor.durability<100 ? '圈印补甲' : '圈印回墨';
      return key ? '原地按住 '+key+' '+action : action+' · 或射碎大印';
    }
    const focus = this.focus;
    if (focus && !knots(focus.part)) return (key ? key+' + → ' : '')+'横划除名，或开火';
    if (this.counters===1 && !this.missed) return '再截一印 · 圈印解双结';
    return (key ? key+' + → ' : '')+'横划削绳 · 圈印解双结';
  }

  constructor(readonly w:World, readonly head:Enemy, readonly harbor:PaperHarbor) {
    this.start = w.t;
    this.next = w.t + 1.4;
    this.seen = w.brush.released;
    this.scroll = w.spawn({sprite:'pd-scroll', hp:1, noCollide:true, invulnerable:true},X,TOP+SCROLL_H/2);
    this.scroll.data.decorative = true;
    const pilot = CREW_ROLES[this.ship.data.crew[0]];
    this.rows = [pilot ? '云梭·'+pilot : '云梭','朱雀'].map((name,i) => {
      const part = w.spawn({sprite:'pd-register',hp:ROW_HP,radius:23,noCollide:true},X,tagY(i));
      part.phaseLock = true;
      part.data.contentRole = 'part';
      part.data.paperOwner = head;
      part.data.shotArmor = .2;
      const row = {part,name,burnedAt:Infinity,wetUntil:0};
      // 大圈同时罩住两行时只磨损封绳，不能绕过截印。泼墨仍由纸龙锁定单行。
      part.data.applyDamage = (amount:number,source:DamageSource,_x:number,_y:number,kind:HitKind) => {
        // 朱痕未干时再叠墨只能磨绳。抢在落印前泼墨仍能撕整行，射击不受湿纸影响。
        const scrape = source==='ink' && knots(part) && (kind!=='mantra' || w.t<row.wetUntil);
        part.hp -= amount * (scrape ? .09 : 1);
      };
      part.data.brushRadius = 2;
      part.data.name = name;
      return row;
    });
    head.data.paperPen = (left:boolean) => {
      // 印离开卷面后，单独按住画笔就能描一圈。带方向起笔仍按原来的顺序横划名字。
      if (this.stamp && this.canTrace && !w.input.axisX && !w.input.axisY)
        return [clamp(this.stamp.x,STAMP_RADIUS,900-STAMP_RADIUS),this.stamp.y-STAMP_RADIUS,STAMP_RADIUS];
      const row = this.focus;
      return [X+(left?108:-108), row?.part.y ?? tagY(0)];
    };
    head.data.objective = true;
    head.data.combatTargets = this.rows.map(r=>r.part);
    head.maxHp = head.hp = this.rows.reduce((total,r)=>total+r.part.maxHp,0);
    w.journal?.objective(head.maxHp);
    w.player.ink = Math.max(.8,w.player.ink);
  }

  private throwStamp() {
    const {w,head} = this;
    // 先找尚未除名的人。划掉哪一行，哪一路压印随之解除。
    const origin=this.sealPoint;
    this.lit = this.rows[this.order].part.hp > 0 ? this.order : 1-this.order;
    this.order = 1-this.lit;
    // 只随新印给一次描圈的机会。连续空划不会再从卷轴上取墨。
    if (!w.brush.active) w.player.ink = Math.max(w.player.ink,.3);
    this.stampAt = w.t;
    w.journal?.event(this.lit ? '官印追朱雀' : '官印压云梭');
    this.trail.length = 0;
    this.progress = 0;
    this.landed = false;
    this.stamp = w.spawn({sprite:'pd-stamp', hp:61, noCollide:true},origin.x,origin.y);
    this.stamp.angle=head.angle;
    w.sfx('boss:paper_open',{pan:(origin.x-450)/490,vol:.76});
    w.fx.burst(origin.x,origin.y,12,126,[1.7,.46,.16],.32);
    this.stamp.phaseLock = true;
    // 飞出时的官印会穿过名册，削绳的直笔不应在这里顺带击破官印。圈印仍是立即拦截。
    const seal = this.stamp;
    seal.data.applyDamage = (damage:number, source:DamageSource, _x:number, _y:number, kind:HitKind) => {
      // 举印时它会遮住名签。横斩和回锋留在卷上，描圈仍由印迹判定，泼墨与返矢各走原判定。
      if (kind==='ink' && this.lit===1 && !seal.data.front && w.t-this.stampAt<LOCK+UNFOLD) return;
      // 墨墙送回的返矢同样会自动找印。未转到印面前只伤边框，圈住本体仍直接夺印。
      const open=this.canTrace && (this.lit===0 || seal.data.front);
      seal.hp -= source==='ink' ? damage*(open ? .24:.05) : damage;
    };
    this.stamp.data.contentRole = 'part';
    // 追朱雀的印先举过头顶，等落点锁定再横移。
    this.stamp.data.start = {...origin,a:head.angle};
    this.track(this.stamp);
    head.data.stampHit = this.stamp;
    w.sfx('warning',{vol:.55});
  }

  private clearStamp(outcome:'break'|'catch'|'expire') {
    const {w,stamp} = this;
    if (!stamp) return;
    // 划掉被追的名字也会撤印。只有拦截官印本身才同时解开两行的朱结。
    if (outcome === 'catch' || outcome === 'break' && stamp.hp <= 0 && !this.landed) {
      this.counters++;
      this.recoilAt=w.t;
      w.sfx('boss:paper_cut',{pan:(stamp.x-450)/640});
      w.fx.burst(w.player.x,w.player.y-45,9,105,[.51,1.69,1.29],.36);
      this.loosenedUntil = w.t + 2.25;
      w.journal?.event(outcome==='catch' ? '圈夺官印' : '击碎官印');
      const count = outcome==='catch' ? 2 : 1;
      for (const {part} of this.rows) if (knots(part)) {
        const tied = knots(part);
        const before = part.hp;
        part.hp = Math.max(TAG*part.maxHp,before-count*KNOT*part.maxHp);
        w.journal?.hit('counter',before-part.hp);
        for (let n=tied;n>knots(part);n--)
          w.fx.burst(part.x+knotSide(n)*78,part.y,10,143,[1.75,1.24,.45]);
      }
    }
    if (outcome==='catch') {
      // 圈中时笔锋可能已经将大印打到零血。原印转为无碰撞的饰件，杜绝再被子弹或泼墨选中。
      stamp.data.decorative = stamp.invulnerable = stamp.def.noCollide = true;
      stamp.tint = [.52,1.95,1.75];
      this.returning = {part:stamp,x:stamp.x,y:stamp.y,at:w.t,repair:this.harbor.durability<100};
      w.fx.burst(stamp.x,stamp.y,18,145,[.54,1.85,1.42]);
    } else if (outcome==='break' && stamp.hp>0) {
      // 先烧掉被追的名字会撤令。没有截到印，不能误播夺印炸裂、加固或回墨。
      if (!this.landed) w.journal?.event('除名撤印');
      w.fx.burst(stamp.x,stamp.y,12,162,[1.56,1.12,.61]);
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
    // 趁绳松能横划，松绳尚未结束，下一枚印就已经离手。
    this.next = w.t + (this.landed ? 1.42 : 1.95);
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

  private track(stamp:Enemy) {
    const target=this.lit===1 ? this.w.player : this.ship;
    this.goal.x=target.x;
    this.goal.y=target.y;
    stamp.data.side=Math.sign(this.hoverX-target.x);
  }

  private attack(stamp:Enemy) {
    const {w,ship} = this;
    if (stamp.hp <= 0 || this.rows[this.lit].part.hp <= 0) {
      this.clearStamp('break');
      return;
    }
    const age = w.t-this.stampAt;
    const side = this.lit === 1;
    if (age < LOCK) this.track(stamp);
    // 近身时印会移得更远。按集中飞行速度补上多走的路程，保留一级正射的窗口。
    const extra=Math.max(0,Math.abs(this.hoverX-this.goal.x)-STEP);
    const warn = 1.45 * w.difficulty.warn + extra/200;
    const k = smooth(clamp(age/FLIGHT,0,1)), start = stamp.data.start;
    this.progress = clamp((age-LOCK)/warn,0,1);
    // 悬停时留出红圈的位置。锁定后再侧移展印，贴边换位也有完整的一条射线。
    const unfold = side ? smooth(clamp((age-LOCK)/UNFOLD,0,1)) : 1;
    const drop = smooth(clamp((age-LOCK-warn)/.18,0,1));
    const hover = lerp(this.goal.x,this.hoverX,unfold);
    stamp.x = lerp(lerp(start.x,hover,k),this.goal.x,drop);
    stamp.y = lerp(start.y,Math.max(90,this.hoverY-90*(1-unfold)),k);
    // 随名签打出去的追踪矢和雷弧能碰到侧印，但只擦过印边。飞到印下才能命中正面。
    // 砸落的最后几帧印会扫回红圈，留在落点不动不算瞄准。
    const front=age>=FLIGHT && !drop && w.player.y>stamp.y && Math.abs(w.player.x-stamp.x)<70 &&
      (!side || (age>=LOCK && Math.abs(this.goal.x-w.player.x)>70));
    stamp.data.front=front;
    // 普通难度，等红圈停再横移，一级三色到位后才开火也能在落印前打碎它。
    stamp.data.shotArmor = !side ? (age < FLIGHT ? .45 : 1)
      : age < FLIGHT ? .15 : front ? 4.4 : .16;
    stamp.y = lerp(stamp.y,this.goal.y,drop);
    stamp.scaleX = stamp.scaleY = 1+.22*k-drop*.26;
    stamp.angle = (1-k)*start.a+Math.sin(k*Math.PI)*.36;
    stamp.data.tumble=Math.sin(Math.PI*k);
    stamp.data.drop=drop;
    this.trail.push({x:stamp.x,y:stamp.y,at:w.t});
    while (this.trail[0].at < w.t - .55) this.trail.shift();
    const elapsed = age-LOCK-warn-.18;
    if (elapsed < 0) return;
    if (!this.landed) {
      this.landed = this.missed = true;
      this.rows[this.lit].wetUntil = w.t + INK_DRY;
      w.journal?.event(this.lit ? '官印落地' : '官印落船');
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
    if (!armed && this.left) this.missed = true;
    const stroke = w.brush.released;
    if (stroke !== this.seen) {
      this.seen = stroke;
      const loops = extractLoops(stroke,1500,120);
      if (this.stamp && loops.some(poly=>this.trail.some(p=>pointInPoly(p.x,p.y,poly))))
        this.clearStamp(this.landed ? 'break' : 'catch');
      if (!loops.length) for (const row of this.rows) {
        const p = row.part;
        if (p.hp<=0 || !strikesRow(p.y,stroke)) continue;
        const before = p.hp;
        if (!armed || !knots(p)) p.hp = 0;
        else {
          // 名签的整条横线都算命中，包括贴边没碰到中心点的笔。朱痕未干时换行更快。
          const fresh = w.t>=row.wetUntil;
          const side = knotSide(knots(p));
          // 截印拉松绳头后，一划能剪进绳芯。只在卷面上反复划，仍可逐行磨开。
          p.hp -= fresh ? (this.loosened ? 12 : 6) : 1;
          if (fresh) row.wetUntil = w.t + INK_DRY;
          w.fx.burst(p.x+side*78,p.y,fresh ? 10 : 3,104,[1.66,.82,.33]);
          if (fresh) w.sfx('boss:paper_cut',{take:1,vol:.56});
        }
        w.journal?.hit('ink',before-Math.max(0,p.hp));
      }
    }
    let cut = false;
    for (const [index,row] of this.rows.entries()) {
      const p = row.part;
      // 朱结尽断后露出签纸。悬印追谁，哪条绳就松一分。
      p.data.shotArmor = !armed ? undefined : !knots(p) ? .86 : this.loosened ? .2 : this.lit === index ? .17 : .135;
      // 停火补救保留原血量。紫电在底边也能锁到最后一行，无须另拾追踪矢。
      p.data.freeLock = !armed;
      if (p.hp <= 0 && !Number.isFinite(row.burnedAt)) {
        p.data.decorative = true;
        row.burnedAt = w.t;
        w.journal?.event(index ? '朱雀除名' : '云梭除名');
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
        w.say(this.ship.data.crew[0]===0 ? '工头' : '墨鸢','得意','官印都拦下了！给你留壶墨！',2.6);
        w.ui.popup(clamp(this.ship.x,172,728),this.ship.y-74,'抢先撕令 · 云梭备墨','chain');
      }
      w.fx.shockwave(X,TOP+SCROLL_H/2,206,5,.42);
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
    this.head.data.combatTargets = undefined;
    this.head.data.paperPen = undefined;
    for (const row of this.rows) this.w.remove(row.part);
    this.w.remove(this.scroll);
  }
}

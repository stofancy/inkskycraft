// 百灯竞渡。灯阵跟着配乐走，每 4.5 秒（十二拍）一组。执笔、顿帧和中弹只会放慢敌机和弹幕。
import { KOI_SCALE } from '../art/festival';
import type { Difficulty } from '../core/difficulty';
import { clamp, dist2, segDist2, TAU } from '../core/math';
import type { Co } from '../core/tasks';
import { RS } from '../gl/ribbons';
import type { Enemy } from './enemy';
import type { World } from './world';

export interface RaceRecord {
  groups: number[];
  lit: number;
  score: number;
}
export interface RaceResult {
  run: RaceRecord;
  best?: RaceRecord;
  flown: number;
  caught: number;
  previous: number[];
  finished: boolean;
  ranked: boolean;
}

const key = (diff: Difficulty) => 'inksky.race.v1.' + diff;
const SECONDS = 4.5, GROUPS = 20;
/** 灯收完后留给曲子末尾重音的时间。 */
const TAIL = 1.4;
/** 配乐这么久还没起来，或半路卡住这么久，就停掉它按秒表走。 */
const PATIENCE = 4;
export const KOI_BONUS = 8888;
export const KOI_WINDOW = 3 / SECONDS;
function readRecord(v: unknown): RaceRecord | undefined {
  const x = v as RaceRecord;
  if (x && Number.isSafeInteger(x.score) && x.score >= 0 && Array.isArray(x.groups) && x.groups.length === GROUPS &&
      x.groups.every(n => Number.isInteger(n) && n >= 0 && n <= 5) &&
      x.lit === x.groups.reduce((a, b) => a + b, 0)) return x;
}

export function raceRecords(diff: Difficulty): {best?: RaceRecord; last?: RaceRecord} {
  try {
    const book = JSON.parse(localStorage.getItem(key(diff)) ?? '{}');
    return {best:readRecord(book.best), last:readRecord(book.last)};
  } catch { return {}; }
}

type Point = { x:number; y:number };
interface Lamp extends Point { tx:number; ty:number; taken:number }

const h = [0,0,0,0,0], uphill = [2,1,0,-1,-2], valley = [-2,0,2,0,-2];
const turn = [0,-1,-2,-1,0], arch = [1,-1,-2,-1,1], wave = [0,-1,0,1,0];
// 横向间距、中心高度、相对高度。五阵一段，先直线、折返，再迎着扇弹穿弧。
const COURSE: readonly [number, number, number[]][] = [
  [100,910,h], [112,750,turn], [132,720,uphill], [122,650,wave], [146,760,arch],
  [143,650,uphill], [136,780,valley], [140,660,wave], [110,635,arch], [165,660,h],
  [135,640,valley], [126,740,uphill], [160,670,turn], [142,630,wave], [158,710,arch],
  [155,620,uphill], [134,640,valley], [143,660,wave], [164,630,uphill], [172,690,arch],
];

export class LanternRace {
  readonly groups = Array(GROUPS).fill(0) as number[];
  readonly previous: number[];
  readonly total = GROUPS * SECONDS;
  elapsed = 0;
  index = -1;
  lit = 0;
  flown = 0;
  caught = 0;
  koi?: Point & { start: number; side: number; height: number; u: number };
  lamps: Lamp[] = [];
  private solo = false;
  private stalled = 0;
  private heard: number | 'waiting' = 'waiting';
  private wake: (Point & { t:number; bloom:boolean })[] = [];
  private last?: RaceRecord;
  private lastRecord?: RaceRecord;

  constructor(private w: World) {
    const {last, best} = raceRecords(w.diffId);
    this.last = last;
    this.previous = last?.groups ?? [];
    this.lastRecord = best;
    w.bg(0, .16); w.bg(1, .5); w.bg(2, .18);
    w.scrollSpeed(85);
    w.player.ink = 1;
    w.player.power = 3;
    this.newGroup(0);
  }

  get finished() { return this.elapsed >= this.total; }
  get left() { return Math.max(0, this.total - this.elapsed); }
  get current() { return this.groups[this.index]; }
  get progress() { return Math.min(1, this.elapsed / SECONDS - this.index); }
  get perfect() { return this.current === 5; }

  private newGroup(index: number) {
    const w = this.w, side = index % 2 ? -1 : 1;
    this.index = index;
    this.koi = undefined;
    const [spacing,y,curve] = COURSE[index];
    this.lamps = curve.map((level,i) => ({
      x:450, y:-110, taken:-1, tx:450 + (i-2)*spacing + (index%3-1) * (index ? 46 : 0),
      ty:y + level * (index < 5 ? 65 : 91) * side,
    }));
    if (!index) return;
    const chapter = Math.floor(index / 5), big = index % 5 === 4;
    w.scrollSpeed(95 + chapter * 28, 1);
    const n = big ? 3 : chapter < 1 ? 1 : 2;
    for (let i = 0; i < n; i++) {
      const d = n === 1 ? side : i === 0 ? -1 : i === 1 ? 1 : 0;
      const leader = big && d === 0;
      const e = w.spawn({
        sprite: leader ? 'e_lampboat' : ['e_moth','e_paperray','e_mirrorfish','e_belleel'][chapter],
        hp:leader ? 150 : 24 + 8 * chapter, score: leader ? 4000 : 550, anim:9,
        drops:leader ? 'p' : undefined,
      },450+d*370,-68);
      e.run(this.patrol(e,d,chapter));
    }
  }

  private *patrol(e: Enemy, side: number, chapter: number): Co {
    const w = this.w, group = this.index;
    yield* e.moveTo(450+side*263,side ? 170 : 119,.78);
    // 先固定朝向再放弹。提早截停领舟可消去整片环形火力。
    for (let i=0; i<1+chapter; i++) {
      const aim = w.aim(e.x,e.y);
      w.fx.charge(e.x,e.y,36,.4,[1.25,.4,1.52]);
      yield* w.wait(.4);
      // 灯阵已经换了就不再放弹，飞出去。
      if (this.index !== group || this.finished) break;
      if (side) w.fan(e.x,e.y,aim,3+chapter*2,1.12,236+chapter*36,{shape:'rice',color:'magenta',size:13});
      else w.ring(e.x,e.y,28,275,{shape:'orb',color:'violet',size:12},i*.25);
      w.audio.sfx('enemy_shot',{vol:.36});
      // 两架各守一边，最后也隔着一个机身。
      yield* e.moveBy(-side*Math.min(65,195/(1+chapter)),18,.46);
    }
    yield* e.moveBy(side*170,-380,.86,'inQuad');
    w.remove(e);
  }

  /** 下一刻的灯阵时间。小偏差慢慢靠拢，差得多就直接对上，只会等，不会倒退。 */
  private follow(dt: number) {
    const next = this.elapsed + dt;
    if (this.solo) return next;
    const song = this.w.audio.songTime?.('race');
    if (song === undefined) { this.solo = true; return next; }
    this.stalled = song === 'waiting' || song === this.heard ? this.stalled + dt : 0;
    this.heard = song;
    if (this.stalled > PATIENCE) {
      this.w.audio.music(null, .3);
      this.solo = true;
      return next;
    }
    if (song === 'waiting') return this.elapsed;
    const off = song - next;
    return Math.max(this.elapsed, Math.abs(off) > .1 ? song : next + off * .1);
  }

  /** 灯河走完。收住敌弹，让曲子落下最后一下再结算。 */
  private close() {
    const w = this.w;
    this.koi = undefined;
    for (const l of this.lamps) if (l.taken < 0) l.taken = this.total;
    w.clearBullets(false);
    w.player.invuln = Math.max(w.player.invuln, TAIL + .2);
  }

  /** 返回是否该结算。 */
  tick(dt: number) {
    const was = this.finished;
    this.elapsed = this.follow(dt);
    if (this.left < 1e-8) this.elapsed = Math.max(this.total, this.elapsed);
    while (this.elapsed / SECONDS - this.index >= 1 && this.index < GROUPS-1) this.newGroup(this.index+1);
    if (this.finished && !was) this.close();
    const u = this.progress, p = this.w.player;
    // 先乘浪冲到目标高度，留出一段能读懂阵形的平稳航路，错过的灯随水漂走。
    const travel = 1 - Math.pow(1-clamp(u/.26,0,1),3), leave = Math.max(0,(u-.86)/.14)**2;
    for (let i=0;i<5;i++) {
      const l = this.lamps[i];
      if (l.taken>=0) continue;
      l.x = 450 + (l.tx-450)*(.5+.5*travel) + 10*Math.sin(u*TAU+i*.41);
      l.y = -100 + (l.ty+100)*travel + 13*Math.cos(u*TAU+i) + leave*910;
      if (p.alive && dist2(l.x,l.y,p.x,p.y) <= 76**2) this.take(l,true);
    }
    const fish = this.koi;
    if (fish && this.elapsed >= fish.start) {
      // 逆水跃向对岸。三秒内点亮整阵才出鱼，始终给玩家留至少一秒追赶。
      const u = fish.u = clamp((this.elapsed - fish.start) / ((this.index + 1) * SECONDS - fish.start), 0, 1);
      fish.x = 450 + fish.side * 640 * (u - .5);
      fish.y = 835 - 4 * fish.height * u * (1 - u);
      if (p.alive && p.entering <= 0 && dist2(fish.x, fish.y, p.x, p.y) < 85 ** 2) {
        this.caught++;
        this.koi = undefined;
        const {x, y} = fish;
        this.w.addScore(KOI_BONUS);
        this.w.fx.burst(x, y, 18, 210, [2, 1.45, .4], .5);
        this.w.fx.shockwave(x, y, 200, 4, .36);
        this.w.audio.sfx('item_ink', {pan: (x-450)/550, vol: .76});
        this.w.ui.popup(clamp(x, 175, 725), y-94, '锦鲤  +' + KOI_BONUS.toLocaleString('en-US'), 'chain');
      }
    }
    while (this.wake.length && this.elapsed-this.wake[0].t > .65) this.wake.shift();
    return this.elapsed >= this.total + TAIL;
  }

  penOrigin(left: boolean): [number,number] | undefined {
    for (let i=0;i<5;i++) {
      const l = this.lamps[left ? 4-i : i];
      if (l.taken<0 && l.y > 0 && l.y < 1200) return [l.x+(left ? 36 : -36),l.y];
    }
  }

  // 只收笔锋擦过的灯。松手重新判断会漏掉移动中的灯，静止笔尖则不能等灯自己撞上来。
  sweep(ax:number,ay:number,bx:number,by:number) {
    const lit = this.lit;
    for (const l of this.lamps) {
      if (l.taken<0 && segDist2(l.x,l.y,ax,ay,bx,by) <= 49**2) this.take(l,false);
    }
    return this.lit > lit;
  }

  private take(l: Lamp, flown:boolean) {
    const w = this.w;
    l.taken = this.elapsed;
    this.lit++;
    this.groups[this.index]++;
    if (flown) {
      this.flown++;
      w.player.ink = Math.min(1,w.player.ink+.06);
    }
    w.addChain(flown ? 5 : 2);
    w.addScore(Math.round((flown ? 2000 : 1000) * w.multiplier));
    this.wake.push({x:l.x,y:l.y,t:this.elapsed,bloom:this.perfect});
    w.fx.burst(l.x,l.y,12,125,[1.75,1.23,.46],.5);
    if (this.perfect) {
      if (this.progress <= KOI_WINDOW) {
        const side = w.player.x < 450 ? -1 : 1;
        this.koi = { start: this.elapsed + .22, side, height: 264 + this.index % 3 * 55, u: 0, x: 450 - side * 320, y: 835 };
      }
      w.addScore(10000);
      w.clearBullets(true);
      w.bg(2, .18+.82*this.lit/100, .65);
      w.fx.shockwave(l.x,l.y,410,7,.56);
      w.ui.popup(l.x, l.y-62, '五灯齐明  +10,000', 'chain');
      w.audio.sfx('festival', {take: (this.index+1)%5===0 ? 3 : this.index%2+1});
    } else {
      w.audio.sfx('lamp',{pan:(l.x-450)/600});
    }
  }

  draw() {
    const r=this.w.r, frame=Math.floor(this.elapsed*8);
    for (let i=0;i<5;i++) {
      const a=this.lamps[i], b=this.lamps[i-1];
      if (a.taken>=0) continue;
      if (b && b.taken<0) r.ribbonMid.line(a.x,a.y,b.x,b.y,2.5,RS.Glow,1.5,.92,.24,.62);
      const pulse=1+.055*Math.sin(this.elapsed*5+i);
      r.items.push(r.atlas.get('festival_lamp'), a.x,a.y,.09*Math.sin(this.elapsed*3+i),
        pulse,pulse,(frame+i)%6,0,1.05,1,1,1,1);
    }
    const fish = this.koi;
    if (fish && this.elapsed >= fish.start) {
      const {x,y,u,side,height} = fish;
      const turn = Math.atan2(4 * height * (2*u-1), 640);
      const size = KOI_SCALE * (.74 + u * (1-u) * 1.38);
      const alpha = Math.min(1, u * 18 + .25, (1-u) * 14 + .12);
      // 水下影子保持在水面。尾迹贴着刚游过的弧线，靠岸时缩回。
      r.shadows.push(r.atlas.get('festival_koi'),x,835,0,side*size,size,frame%8,0,0,1,1,1,.6*alpha);
      let px=x, py=y;
      for (let i=1;i<=9;i++) {
        const k = Math.max(0,u-i*.022);
        const qx=450+side*640*(k-.5), qy=835-4*height*k*(1-k);
        if (qx===px) break;
        r.ribbonMid.line(px,py,qx,qy,4+2*(10-i),RS.Glow,1.25,.82,.23,alpha*(10-i)*.076);
        px=qx; py=qy;
      }
      r.items.push(r.atlas.get('festival_koi'), x, y, turn*side, side*size, size, frame%8, 0, 1.5, 1, 1, 1, alpha);
    }
    for (const a of this.wake) {
      const u=clamp((this.elapsed-a.t)/.65,0,1), f=1-(1-u)**2;
      const px=a.x+(this.w.player.x-a.x)*f, py=a.y+(this.w.player.y-a.y)*f-120*Math.sin(f*Math.PI);
      r.items.push(r.atlas.get('festival_wisp'),px,py,0,1,1,frame%6,0,1.4,1,1,1,1-u);
      if (a.bloom) r.air.push(r.atlas.get('festival_bloom'),a.x,a.y,0,1+u,1+u,frame%6,0,1,1,1,1,1-u);
    }
  }

  result(ranked:boolean): RaceResult {
    const run = {groups:this.groups.slice(),lit:this.lit,score:this.w.score};
    const best = this.lastRecord;
    if (ranked) {
      const improves = !best || run.lit>best.lit || (run.lit===best.lit && run.score>best.score);
      try { localStorage.setItem(key(this.w.diffId),JSON.stringify({last:this.finished?run:this.last,best:improves?run:best})); } catch { /* 隐私模式 */ }
    }
    return {run,best,flown:this.flown,caught:this.caught,previous:this.previous,finished:this.finished,ranked};
  }
}

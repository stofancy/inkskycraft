// 九阵试锋。每域两道敌阵、一场对决。只抽阵容与先手，画面粒子和前一局的随机数不参与抽阵。
import type { Difficulty } from '../core/difficulty';
import { clamp, extractLoops, pointInPoly, Rng } from '../core/math';
import { Scope, type Co } from '../core/tasks';
import { lionDance } from '../stages/nine-lion';
import { koiDance } from '../stages/nine-koi';
import { sunDance } from '../stages/nine-sun';
import { retreat } from '../stages/retreat';
import { mountainEncounter, STAGE1_ENCOUNTERS } from '../stages/stage1';
import { riverEncounter, STAGE2_ENCOUNTERS } from '../stages/stage2';
import { skyEncounter, STAGE3_ENCOUNTERS } from '../stages/stage3';
import type { Enemy, EnemyDef } from './enemy';
import type { World } from './world';
import { lessonFor, NINE_ARTS, type Borrowed } from './nine-arts';

const realms = [
  { name:'晓山', guard:'醒狮', sprite:'guard_lion', hp:470, time:20, dance:lionDance, music:'raid',
    ranks:[[[2,'伞阵'],[6,'龟甲'],[8,'飞舰']],[[11,'双炮'],[17,'三环'],[18,'铜铃']]] },
  { name:'灯河', guard:'照水鲤', sprite:'guard_koi', hp:580, time:22, dance:koiDance, music:'stage2',
    ranks:[[[6,'交叉'],[8,'货船'],[10,'蟹钳']],[[16,'镜鱼'],[17,'纸伞'],[18,'蛛网']]] },
  { name:'云垣', guard:'金乌', sprite:'guard_sun', hp:765, time:25, dance:sunDance, music:'stage3',
    ranks:[[[0,'战鼓'],[1,'风帆'],[2,'飞鸢']],[[3,'重舰'],[7,'磁环'],[19,'天秤']]] },
] as const;

export function nineRoute(seed:number) {
  const deck = new Rng(seed);
  return realms.map(({ranks,name,guard})=>({
    name, guard,
    waves:ranks.map(list=>deck.pick<readonly [number,string]>(list)),
    side:deck.next() < .5 ? -1 : 1,
  }));
}

// 两位阵主各取第二支编队的传招。行列与选牌共用同一份次序。
function studyPair(route:ReturnType<typeof nineRoute>) {
  return route.slice(0,2).map(leg=>lessonFor(leg.waves[1][1])!);
}

function pairSlot([lion,koi]:ReturnType<typeof studyPair>):number {
  return NINE_ARTS.indexOf(lion)*3 + (NINE_ARTS.indexOf(koi)-3);
}

export function studySlot(seed:number):number {
  return pairSlot(studyPair(nineRoute(seed)));
}

/** 同招换阵时保留前两位阵主的传招，三域头阵都换一支编队。 */
export function studySeed(slot:number,from:number,previous?:number):number {
  if (!Number.isInteger(slot) || slot<0 || slot>=9) throw RangeError('招谱格号越界');
  let seed=Number.isInteger(from) ? (from%10000+10000)%10000 : 0;
  const prior=previous===undefined ? undefined : nineRoute(previous);
  for (let i=0;i<10000;i++,seed=(seed+1)%10000) {
    const route=nineRoute(seed);
    if (pairSlot(studyPair(route))!==slot) continue;
    if (!prior || route.every((leg,i)=>leg.waves[0][0]!==prior[i].waves[0][0])) return seed;
  }
  throw Error('没有对应的九阵阵号');
}

/** 三域都换掉第二支编队，这样三位阵主也各有一招会变。 */
export function freshPlate(previous?: number): number {
  let seed = Math.floor(Math.random()*10000);
  if (previous === undefined) return seed;
  const old = nineRoute(previous);
  for (let n=0;n<10000;n++,seed=(seed+1)%10000) {
    if (nineRoute(seed).every((leg,i) => leg.waves[1][0]!==old[i].waves[1][0])) return seed;
  }
  return seed;
}

export interface NineScore {
  seed:number;
  marks:boolean[];
  gold:boolean[];
  score:number;
}
export interface StudyMark { seed:number; gold:boolean }
interface NineBook {
  best?:NineScore;
  last?:NineScore;
  study:(StudyMark|null)[];
}
export interface NineResult {
  study:(StudyMark|null)[];
  inscribed:boolean;
  saved:boolean;
  contact?:number;
  run:NineScore;
  best?:NineScore;
  previous?:NineScore;
  shortfall?:number;
  improved:boolean;
  ranked:boolean;
  graze:number;
  chain:number;
}
export const seals = (run:NineScore) => run.marks.filter(Boolean).length;
export const gilded = (run:NineScore) => run.gold.filter(Boolean).length;
export function betterRun(run:NineScore,best?:NineScore):boolean {
  if (!best) return true;
  const rank = seals(run)-seals(best) || gilded(run)-gilded(best) || run.score-best.score;
  return rank > 0;
}
export const plate = (seed:number) => String(seed).padStart(4,'0');
const key = (diff:Difficulty) => 'inksky.nine.v1.' + diff;
function readScore(v?:NineScore): NineScore | undefined {
  if (v && Number.isInteger(v.seed) && v.seed >= 0 && v.seed < 10000 &&
      Number.isSafeInteger(v.score) && v.score >= 0 && Array.isArray(v.marks) &&
      v.marks.length <= 9 && v.marks.every(b=>typeof b==='boolean'))
    return {seed:v.seed,marks:v.marks,score:v.score,
      gold:[0,1,2].map(i=>!!v.marks[i*3+2] && v.gold?.[i]===true)};
}

function readBook(diff:Difficulty):NineBook|undefined {
  let raw;
  try { raw=localStorage.getItem(key(diff)); }
  catch { return; } // 无法读取时，结算也不应用空册覆盖旧记录。
  let book:Partial<NineBook>|undefined;
  try { book=JSON.parse(raw??'{}'); } catch { /* 损坏的存档按空册处理 */ }
  const study=Array.from({length:9},(_,slot)=>{
    const mark=Array.isArray(book?.study) ? book.study[slot] : null;
    if (!mark || !Number.isInteger(mark.seed) || mark.seed<0 || mark.seed>=10000 ||
        typeof mark.gold!=='boolean' || studySlot(mark.seed)!==slot) return null;
    return {seed:mark.seed,gold:mark.gold};
  });
  return {best:readScore(book?.best),last:readScore(book?.last),study};
}

export function nineRecords(diff:Difficulty):NineBook {
  return readBook(diff) ?? {study:Array(9).fill(null)};
}

// 领队倒下时，追击溃散的僚机和直接收令都能得印。令牌本身不能被火力吃掉。
export interface CommandSeal { x:number; y:number; r:number; from:number; until:number }

export class NineRun {
  readonly route: ReturnType<typeof nineRoute>;
  private readonly lessons:ReturnType<typeof studyPair>;
  readonly marks:boolean[] = [];
  readonly gold=[false,false,false];
  countered=false;
  index = 0;
  quota = 0;
  defeated = 0;
  done = false;
  contact = 0;
  private streak = 0;
  private shortfall?:number;
  private dropped?:CommandSeal;
  private drawing?:{pts:number[]; count:number; ready:boolean};
  /** 开局带的泼墨，阵亡复飞也只补到这个数。 */
  readonly bombs:number;
  constructor(private w:World, readonly seed:number) {
    this.route = nineRoute(seed);
    this.lessons=studyPair(this.route);
    w.player.power = 3;
    w.player.missile = 1;
    w.player.ink = 1;
    // 连战不带主线道具和接力。泼墨留给最难应付的两阵。
    w.player.bombs = this.bombs = w.diffId === 'easy' ? 3 : 2;
  }

  /** 取实际击破的阵主，守过时限仍能用原有三张牌。 */
  get lesson() {
    if (this.index%3!==2 || this.index===8 || !this.marks[this.index]) return;
    return this.lessons[Math.floor(this.index/3)];
  }

  // 只记本阵所授的招式。多道笔锋或一次消掉多发弹都只点亮一位。
  recordContact(form:Borrowed['form']) {
    if (form===this.lessons[0].form) this.contact |= 1;
    if (form===this.lessons[1].form) this.contact |= 2;
  }

  defeat(e:Enemy) {
    if (!this.quota || this.marks.length>this.index) return;
    this.defeated++;
    if (this.defeated>=this.quota || this.countered) return;
    const key=e.def.sprite;
    if (key!=='e_drum' && key!=='e_bellboat' && key!=='e_junk') return;
    this.dropped={x:clamp(e.x,110,790),y:clamp(e.y,130,850),r:84,from:this.w.t,until:this.w.t+2.7};
    if (this.w.brush.active) this.startStroke(this.w.brush.pts);
  }

  private orderFor(pts:number[]) {
    if (this.countered || this.defeated>=this.quota || !this.dropped) return;
    if (this.w.t<this.dropped.until || this.drawing?.pts===pts) return this.dropped;
  }

  get order() { return this.orderFor(this.w.brush.pts); }

  // 倒计时内起笔就能画完这一笔。松手、取消后画笔会替换整条点列，新的一笔不能续期。
  startStroke(pts:number[]) {
    this.drawing=this.order ? {pts,count:0,ready:false} : undefined;
  }

  get orderReady() {
    const o=this.order, d=this.drawing;
    if (!o || !d || d.pts!==this.w.brush.pts) return false;
    if (d.count!==d.pts.length) {
      d.count=d.pts.length;
      d.ready=extractLoops(d.pts).some(loop=>pointInPoly(o.x,o.y,loop));
    }
    return d.ready;
  }

  collectOrder(pts:number[],loops:number[][]) {
    const o=this.orderFor(pts);
    this.drawing=undefined;
    if (!o || !loops.some(loop=>pointInPoly(o.x,o.y,loop))) return;
    this.countered=true;
    this.w.fx.shockwave(o.x,o.y,196,5,.42);
  }

  get hud() {
    return {wave:this.index+1, quota:this.quota, defeated:this.defeated, order:!!this.order, contact:this.contact,
      seals:this.marks.filter(Boolean).length, countered:this.countered, gold:this.gold.filter(Boolean).length};
  }

  private award(success:boolean) {
    const w = this.w;
    if (!success && !this.marks.includes(false) && this.quota) this.shortfall=this.quota-this.defeated;
    this.marks.push(success);
    this.streak = success ? this.streak+1 : 0;
    if (success) {
      const golden = this.countered && !this.quota;
      w.addScore(this.streak * 2500 + (golden ? 12500 : 0));
      w.sfx('counter_success',{vol:.58});
      w.ui.popup(450,420,golden ? '夺得金印' : this.countered ? '收令 · 夺印' : this.streak===1 ? '得印' : '连得 ' + this.streak + ' 印','chain');
    } else w.ui.popup(450,420,this.index===8 ? '未得印' : '失印 · 下一阵','info');
  }

  private *formation(zone:number, id:number, side:number):Co {
    const w = this.w;
    if (!zone) yield* mountainEncounter(w,id);
    else if (zone===1) {
      const wave = STAGE2_ENCOUNTERS[id];
      if (!('formation' in wave)) throw Error('灯河连战必须选普通阵型');
      yield* riverEncounter(w,wave,side);
    } else {
      const wave = STAGE3_ENCOUNTERS[id];
      if (!('formation' in wave)) throw Error('云垣连战必须选普通阵型');
      yield* skyEncounter(w,wave,id);
    }
  }

  private *squad(zone:number, id:number, side:number):Co {
    const w = this.w;
    const group = [STAGE1_ENCOUNTERS,STAGE2_ENCOUNTERS,STAGE3_ENCOUNTERS][zone][id];
    const count = Math.round(group.bodies*w.difficulty.enemyCount);
    this.countered = false;
    this.quota = Math.floor(count/2)+1;
    this.defeated = 0;
    let ended = false;
    const wave = this.formation(zone,id,side);
    // 领队招来的跟随攻击有独立协程。下阵入场前一并收走，防止追击跨场。
    const scope = new Scope(w.root);
    scope.run((function* () { yield* wave; ended = true; })());
    yield* w.until(()=>this.countered || (ended && !this.order));
    scope.cancel();
    this.dropped=this.drawing=undefined;
    this.award(this.countered || this.defeated >= this.quota);
    w.clearThreats(false);
    yield* retreat(w,.24);
    yield* w.wait(.64);
  }

  private *duel(zone:number, side:number):Co {
    const w = this.w, lord = realms[zone];
    // 直接读取上一阵的编队，换阵和复战都不单独掷骰子。
    const rank=this.route[zone].waves[1][1];
    this.quota = this.defeated = 0;
    let won = false;
    this.countered = false;
    const counter = () => {
      if (this.countered) return;
      this.countered = true;
      w.ui.popup(450,420,'破招 · 击破得金印','chain');
    };
    const guard:EnemyDef = {
      sprite:lord.sprite,hp:lord.hp,radius:zone===1 ? 68 : 76,score:18000,
      hits:zone===2 ? [[-85,0,38],[85,0,38]] : zone===1 ? [[0,-62,28],[0,63,29]] : [[0,69,35]],
      boss:{name:lord.guard+' · '+rank,phases:1}, noCollide:zone!==0, invulnerable:true,
      *ai(e,g) {
        e.data.decorative = true;
        yield* e.moveTo(450,260,1.16,'outCubic');
        e.data.decorative = e.invulnerable = false;
        won = yield* g.phase(e, {hp:lord.hp,time:lord.time}, () => lord.dance(g,e,side,counter,rank));
        if (!won) {
          // 守过时限可以继续。阵主保住印退场，不播放击破或结算掉落。
          e.data.decorative = e.invulnerable = true;
          yield* e.moveTo(450+side*420,-245,.73,'inQuad');
          g.remove(e);
        }
      },
    };
    w.sfx('warning',{vol:.62});
    yield* w.boss(guard,450,-152,{warning:false,music:false});
    this.gold[zone] = won && this.countered;
    this.award(won);
    yield* w.wait(.75);
  }

  *play():Co {
    const w = this.w, p = w.player;
    for (const [zone,leg] of this.route.entries()) {
      const realm = realms[zone];
      w.stageIndex = zone+1;
      w.r.setBackground('stage'+w.stageIndex);
      w.music(realm.music,.7);
      w.scrollSpeed(78+zone*20);
      w.bg(0,.48+.15*zone); w.bg(1,.66); w.bg(2,.45);
      for (let i=0;i<3;i++) {
        this.index = zone*3+i;
        w.currentCheckpoint = 'NINE'+(this.index+1);
        w.stageName = realm.name + ' · ' + (i===2 ? realm.guard : leg.waves[i][1]);
        if (i===2) yield* this.duel(zone,leg.side);
        else yield* this.squad(zone,leg.waves[i][0],i ? -leg.side : leg.side);
      }
      if (zone===2) break;
      yield* w.until(()=>!w.mantra.cast && p.alive && !p.deathbombT);
      p.power = Math.max(p.power,zone===0 ? 4 : 6);
      p.missile = Math.max(p.missile,zone+1);
      p.ink = 1;
      yield* w.growthChoice(zone+1);
    }
    this.done = true;
  }

  result():NineResult {
    const w = this.w;
    const book=readBook(w.diffId);
    const {last,best}=book??{};
    let study:NineBook['study']=book?.study??Array(9).fill(null);
    let inscribed=false,saved=false;
    const contact=this.lessons.every(a=>w.progression.has(a.id)) ? this.contact : undefined;
    const run = {seed:this.seed,marks:this.marks.slice(),gold:this.gold.slice(),score:w.score};
    const improved = betterRun(run,best);
    if (w.ranked && book) {
      const next=study.slice();
      const slot=pairSlot(this.lessons);
      const gold=seals(run)===9 && gilded(run)===3;
      if (this.done && contact===3 &&
          (!study[slot] || (gold && !study[slot].gold))) {
        next[slot]={seed:this.seed,gold};
      }
      try {
        localStorage.setItem(key(w.diffId),JSON.stringify({last:run,best:improved?run:best,study:next}));
        saved=true;
        inscribed=next[slot]!==study[slot];
        study=next;
      } catch { /* 私密窗口仍可在结算页同阵再战 */ }
    }
    const previous=last?.seed===this.seed ? last : undefined;
    return {run,best,previous,study,inscribed,saved,contact,shortfall:this.shortfall,improved,ranked:w.ranked,graze:w.graze,chain:w.maxChain};
  }
}

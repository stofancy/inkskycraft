import type { Renderer } from '../gl/renderer';
import type { HudState } from '../types';
import { castNine, drawGift, NINE_ARTS, type Borrowed } from './nine-arts';
import { RS } from '../gl/ribbons';
import { OPS } from '../core/ops';
import { drawWaterWard } from './focus';
import type { World } from './world';
import { brushImpact, cutPower, salvoTarget, type Cut, type Enemy } from './enemy';
import { clamp, extractLoops, segDist2, pointInPoly, polyBounds, type PolyBounds } from '../core/math';

export type DamageSource = 'red' | 'blue' | 'purple' | 'ink' | 'companion' | 'neutral';
export type CombatWorld = World;
export interface Talent { id: string; name: string; route: string; description: string; requires?: string; requiresAny?: string[]; exclusive?: string; preview: string; icon: string; max: number }

export const TALENTS: Talent[] = [
  { id: 'R1', name: '双路火羽', route: '朱 · 扫射', description: '双翼齐射。按住集中收拢火羽，一轮三羽同中一敌，炸出金花追加伤害。', preview: 'split', icon: '羽', max: 1 },
  { id: 'B1', name: '偏转光束', route: '青 · 贯穿', description: '按住集中，横移斜扫。0.6 秒内换靶保留蓄力，金芯亮起时增伤两成。', preview: 'beam', icon: '光', max: 1 },
  { id: 'T1', name: '定点落雷', route: '雷 · 追猎', description: '墨鸢沿首道雷弧缚住远敌。首雷优先追击标记，落雷追加一次重击。', preview: 'mark', icon: '雷', max: 1 },
  { id: 'W1', name: '回笔再斩', route: '执笔 · 斩', description: '划线穿过敌群。收笔后，金锋沿原路倒斩一遍。与留圈封敌二选一。', preview: 'echo', icon: '笔', exclusive: 'W2', max: 1 },
  { id: 'W2', name: '留圈封敌', route: '执笔 · 封', description: '留圈 4 秒，困住杂兵，每半秒灼伤圈内敌人。首领收甲时灼伤减轻。与回笔再斩二选一。', preview: 'seal', icon: '圈', exclusive: 'W1', max: 1 },
  { id: 'I1', name: '随行墨池', route: '泼墨 · 突进', description: '泼墨后，墨池跟随你 6 秒，灼伤靠近的敌人。', preview: 'poolMoving', icon: '池', exclusive: 'I2', max: 1 },
  { id: 'I2', name: '定点墨池', route: '泼墨 · 埋伏', description: '泼墨时在前方放下大墨池，灼伤经过的敌人，持续 8 秒。', preview: 'poolFixed', icon: '池', exclusive: 'I1', max: 1 },
  { id: 'Q1', name: '前锋阵', route: '伙伴 · 进攻', description: '射击召来墨鸢减速标记，赤燕优先追击标记敌人。', preview: 'front', icon: '阵', exclusive: 'Q2', max: 1 },
  { id: 'Q2', name: '两翼阵', route: '伙伴 · 护航', description: '险弹逼近时老盾挡住六发普通弹。墨量低于四成时，算盘送墨。', preview: 'wings', icon: '阵', exclusive: 'Q1', max: 1 },
  { id: 'R4', name: '穿心火羽', route: '朱 · 进阶', description: '每 2 秒，火羽引出一道朱火，穿过命中的敌人，直劈后排。', preview: 'ember', icon: '羽', requires: 'R1', max: 1 },
  { id: 'B4', name: '凝光为盾', route: '青 · 进阶', description: '集中光束命中后，在脚下留下 1 秒消弹阵。每 3 秒一次。', preview: 'beamWard', icon: '光', requires: 'B1', max: 1 },
  { id: 'T4', name: '雷击增伤', route: '雷 · 进阶', description: '每 2 秒连锁三敌，贯穿沿途敌人。首击引雷，后续命中伤害更高。', preview: 'chain', icon: '雷', requires: 'T1', max: 1 },
  { id: 'W4', name: '重墨', route: '执笔 · 进阶', description: '回笔再追加一斩，或使留圈的灼伤频率翻倍。', preview: 'echoDouble', icon: '笔', requiresAny: ['W1', 'W2'], max: 1 },
  { id: 'W3', name: '一笔揽星', route: '执笔 · 收集', description: '收笔命中、封敌或清弹，立刻牵引全场掉落物。', preview: 'ink', icon: '星', requiresAny: ['W1', 'W2'], max: 1 },
  { id: 'I4', name: '墨海留白', route: '泼墨 · 进阶', description: '墨池吞掉闯入的普通弹。泼墨护体结束后，池内仍可避弹。', preview: 'poolClear', icon: '池', requiresAny: ['I1', 'I2'], max: 1 },
  { id: 'Q4', name: '同心', route: '伙伴 · 进阶', description: '前锋阵追击波及周围敌人，或使两翼阵每挡一弹补墨 3%。', preview: 'frontSplash', icon: '阵', requiresAny: ['Q1', 'Q2'], max: 1 },
];

// 主线抽选、演武和存档校验仍只用 TALENTS。九阵传招只加入已学招式的查表。
const ALL_ARTS: Talent[] = [...TALENTS,...NINE_ARTS];
const TALENT_MAP = new Map<string, Talent>(ALL_ARTS.map((t) => [t.id, t]));
const RING_N = 32;
const ringScratch = new Float32Array((RING_N + 1) * 2);

interface Field { x: number; y: number; r: number; t: number; damage: number; clear: boolean; source: DamageSource; follow?: boolean; pin?: boolean }
// 每次扫过独立记命中，避免折返时同一目标被同一次斩击反复结算。
interface Echo {
  cut?: Cut;
  gift?: Borrowed;
  follow?: boolean;
  pts: number[]; t: number; duration: number; damage: number; seen: Set<Enemy>;
  length: number; distance: number; next: number; x: number; y: number; color: [number, number, number]; style: RS;
}
interface Circle { pts: number[]; bb: PolyBounds; t: number; interval: number; seen: Set<Enemy> }

export class Progression {
  brushLevel = 1; bombLevel = 1; brushXP = 0; bombXP = 0;
  pendingChoices = 0; offers: Talent[] = []; readonly talents = new Map<string, number>();
  fields: Field[] = [];
  private echoes: Echo[] = [];
  private choicesClaimed = new Set<string>();
  private pastOffers: { weapon: string; ids: string[] }[] = [];
  private signals = new Map<string, { timer: number; triggers: number }>();
  private circles: Circle[] = [];
  private readonly circleBurnAt = new WeakMap<Enemy, number>();
  private readonly pinHits = new Set<Enemy>();
  private time = 0;

  constructor(readonly w: CombatWorld) {}

  learned() { return ALL_ARTS.filter(t=>this.has(t.id)); }

  rank(id: string): number { return this.talents.get(id) ?? 0; }
  has(id: string): boolean { return this.rank(id) > 0; }

  get brushMods() {
    return {
      // 只留五个操作时没墨也能落笔，推机关和救人用得上。灯阵比的就是省墨，照旧。
      minInk: OPS.on && !this.w.race ? 0 : Math.max(0.15, 0.25 - this.brushLevel * 0.012),
      costScale: Math.max(0.62, 1 - this.brushLevel * 0.045) * (this.has('W4') ? 0.85 : 1),
      maxTime: 3.2 + (this.brushLevel - 1) * 0.2,
      width: 18 + (this.brushLevel - 1) * 2,
      sealDuration: 2.8,
      damageScale: 1 + (this.brushLevel - 1) * 0.12,
    };
  }

  get bombMods() {
    return { grade: Math.min(3, this.bombLevel - 1), damageScale: (1 + (this.bombLevel - 1) * 0.1) * (this.has('I4') ? 1.15 : 1) };
  }

  resetRun(): void {
    this.brushLevel = this.bombLevel = 1;
    this.brushXP = this.bombXP = 0;
    this.pendingChoices = 0;
    this.offers = [];
    this.pastOffers = [];
    this.talents.clear();
    this.choicesClaimed.clear();
    this.signals.clear();
    this.resetStage();
  }

  resetStage(): void {
    this.circles.length = 0;
    for (const s of this.signals.values()) s.timer = 0;
    this.fields.length = 0;
    this.echoes.length = 0;
  }

  captureGrowth() {
    const { brushLevel, bombLevel, brushXP, bombXP, pendingChoices } = this;
    return {
      brushLevel, bombLevel, brushXP, bombXP, pendingChoices,
      talents: [...this.talents], claimed: [...this.choicesClaimed],
      offers: this.offers.map(t => t.id), past: structuredClone(this.pastOffers),
      signals: [...this.signals].map(([id, s]) => ({id, triggers:s.triggers})),
    };
  }

  restoreGrowth(data: ReturnType<Progression['captureGrowth']>) {
    this.resetRun();
    const {brushLevel, bombLevel, brushXP, bombXP, pendingChoices} = data;
    Object.assign(this, {brushLevel, bombLevel, brushXP, bombXP, pendingChoices});
    for (const [id, rank] of data.talents) this.talents.set(id, rank);
    this.offers = data.offers.map(id => this.describe(TALENT_MAP.get(id)!));
    this.pastOffers = structuredClone(data.past);
    this.choicesClaimed = new Set(data.claimed);
    for (const {id,triggers} of data.signals) this.signals.set(id,{timer:0,triggers});
  }

  grant(kind: 'combat' | 'brush' | 'bomb' | 'companion', amount = 1): void {
    if (!Number.isFinite(amount) || amount <= 0 || this.w.rules.bare) return;
    if (kind === 'brush') {
      this.brushXP += amount;
      while (this.brushLevel < 5 && this.brushXP >= this.brushLevel * 24) {
        this.brushXP -= this.brushLevel * 24;
        this.brushLevel++;
        this.w.audio.sfx('skill_unlock', { vol: 0.7 });
      }
    }
    if (kind === 'bomb') {
      this.bombXP += amount;
      while (this.bombLevel < 5 && this.bombXP >= this.bombLevel * 12) {
        this.bombXP -= this.bombLevel * 12;
        this.bombLevel++;
        this.w.audio.sfx('skill_unlock', { vol: 0.7 });
      }
    }
    if (this.pendingChoices && !this.offers.length) this.offerTalents();
  }

  private eligible(t: Talent): boolean {
    return !this.has(t.id)
      && (!t.requires || this.has(t.requires))
      && (!t.requiresAny || t.requiresAny.some((id) => this.has(id)))
      && (!t.exclusive || !this.has(t.exclusive));
  }

  claimChoice(chapter: number, slot: number): boolean {
    const key = `${chapter}:${slot}`;
    if (this.choicesClaimed.has(key) || !TALENTS.some((t) => this.eligible(t))) return false;
    this.choicesClaimed.add(key);
    this.pendingChoices++;
    return true;
  }

  offerTalents(): Talent[] {
    if (this.pendingChoices && this.offers.length) return this.offers;
    const eligible = new Map(TALENTS.filter(t => this.eligible(t)).map(t => [t.id, t]));
    const color = this.w.player.weapon === 'red' ? 'R1' : this.w.player.weapon === 'blue' ? 'B1' : 'T1';
    const cards: Talent[] = [];
    const take = (id: string) => {
      const t = eligible.get(id);
      if (t && cards.length < 3) { cards.push(this.describe(t)); eligible.delete(id); }
    };
    if (!this.talents.size) {
      take('W1'); take('W2'); take(color);
    } else {
      const past = this.pastOffers;
      const last = (id: string) => past.findLastIndex(row => row.ids.includes(id));
      // 不计首轮。连续两次放过的支路让位一轮，刚换的武器仍可立刻入手。
      const fresh = (id: string) => eligible.has(id) && (
        past.length < 3 || (id === color && past.at(-1)!.weapon !== this.w.player.weapon) ||
        !past.at(-1)!.ids.includes(id) || !past.at(-2)!.ids.includes(id)
      );
      const oldest = (a: string, b: string) => last(a) - last(b);
      // 进阶优先照顾新学的一式；错过的进阶仍会回来。
      const upgrades = [...eligible.keys()].filter(id => id.endsWith('4')).sort(oldest);
      if (upgrades.length) take(upgrades[0]);

      // 当前武器已成型时，给回斩配追击、给留圈配定点墨池。搭配只占一格。
      const pairings = this.has('W2') ? ['I2', 'I1', 'Q2', 'Q1'] : ['Q1', 'Q2', 'I1', 'I2'];
      const match = [color, 'W1', 'W2', ...pairings, 'W3'].find(fresh);
      if (match) take(match);

      // 最后一格先发没见过的支路，再按上次出现的轮次轮换。还有空位就并排展示互斥选项。
      const paths = ['Q1', 'Q2', 'I1', 'I2', 'W1', 'W2', 'W3', 'R1', 'B1', 'T1'].filter(fresh).sort(oldest);
      const other = (match && TALENT_MAP.get(match)?.exclusive) ?? eligible.get(paths[0])?.exclusive;
      if (cards.length < 2 && other && fresh(other)) take(other);
      for (const id of [...paths, ...upgrades, ...eligible.keys()]) take(id);
    }
    const lesson=this.w.nine?.lesson;
    if (lesson) {
      // 首轮保留一张笔法和当前主炮，次轮保留进阶和搭配。不要求玩家为传招多抢一道金印。
      if (!this.talents.size) {
        if (lesson.form==='bells') cards[0]=cards[1];
        cards[0]={...cards[0],description:cards[0].description.replace(/与.+二选一。$/,'')};
        cards[1]=cards[2];
      }
      cards[2]=lesson;
    }
    this.offers = cards;
    return this.offers;
  }

  /** 选择与回看共用已学分支的实际效果。 */
  describe(t: Talent): Talent {
    if (t.id === 'W4') return this.has('W1')
      ? { ...t, description: '金锋倒斩后再向前冲一次。一笔可斩同一敌人三次。' }
      : { ...t, preview: 'sealDouble', description: '圈内敌人每秒受四次灼伤。先破甲，趁首领露出破绽再烧。' };
    if (t.id === 'Q4') return this.has('Q1')
      ? { ...t, description: '赤燕追击命中后，冲击波同时打击周围敌人。' }
      : { ...t, preview: 'wingsInk', description: '老盾每挡一发普通弹，立刻补墨 3%。' };
    return t;
  }

  choose(id: string): boolean {
    if (!this.pendingChoices || !this.offers.some((t) => t.id === id)) return false;
    // 打开成长、看牌和无效点击不消耗轮换；重试按入幕时的记录还原。
    this.pastOffers.push({ weapon: this.w.player.weapon, ids: this.offers.map(t => t.id) });
    this.talents.set(id, 1);
    this.pendingChoices--;
    this.offers = [];
    this.signals.set(id, { timer: 0, triggers: 0 });
    this.w.audio.sfx('skill_unlock', { vol: 0.85 });
    return true;
  }

  trigger(id: string, duration = 1.5): boolean {
    if (!this.has(id)) return false;
    let s = this.signals.get(id);
    if (!s) { s = { timer: 0, triggers: 0 }; this.signals.set(id, s); }
    if (s.timer > 0) return false;
    s.timer = duration;
    s.triggers++;
    return true;
  }

  timesUsed(id: string): number { return this.signals.get(id)?.triggers ?? 0; }

  passiveHud() {
    const out: NonNullable<HudState['passives']> = [];
    for (const id of this.talents.keys()) {
      const t = TALENT_MAP.get(id)!;
      const s = this.signals.get(id);
      const gesture='lion' in t ? (t.lion ? '换色' : '收笔') : undefined;
      out.push({ id, name: t.name, icon: t.icon, timer: s?.timer ?? 0, triggers: s?.triggers ?? 0, gesture });
    }
    return out;
  }

  primaryScale(source: DamageSource): number {
    const p = this.w.player;
    if (source === 'blue' && this.has('B4')) {
      if (p.focus && this.trigger('B4', 3)) this.addField(p.x, p.y, 104, 1, 0, true, 'blue');
      return 1.15;
    }
    return source === 'purple' && this.has('T4') ? 1.15 : 1;
  }

  // 从命中的那一翼瞄准后排。若一直沿中线劈，横移到两列之间时会整轮落空。
  onFeatherHit(target: Enemy): void {
    const p = this.w.player;
    if (!p.alive || !this.trigger('R4', 2)) return;
    const y = p.y - 24;
    const slope = clamp((target.x - p.x) / Math.max(1, y - target.y), -1, 1);
    this.sweep([p.x, y, p.x + slope * (y + 40), -40], 0, .2, 7 + p.power * .55, [2, .38, .08], RS.Brush);
  }

  onThunderHit(head: Enemy): void {
    if (!this.trigger('T4', 2)) return;
    const p = this.w.player;
    const hull = salvoTarget(head);
    const targets = this.w.enemies.filter(e => this.w.targetable(e) && salvoTarget(e) !== hull);
    const path = [p.x, p.y - 24, head.x, head.y];
    for (let i = 0; i < 2 && targets.length; i++) {
      const x = path[path.length - 2], y = path[path.length - 1];
      const distance = (e: Enemy) => (e.x - x) ** 2 + (e.y - y) ** 2;
      targets.sort((a, b) => distance(a) - distance(b));
      const next = targets.shift()!;
      path.push(next.x, next.y);
      const struck = salvoTarget(next);
      for (let j = targets.length - 1; j >= 0; j--) if (salvoTarget(targets[j]) === struck) targets.splice(j, 1);
    }
    this.sweep(path, 0, .18, 24, [1.15, .55, 2], RS.Bolt);
  }

  private sweep(pts: number[], delay: number, duration: number, damage: number, color: Echo['color'], style = RS.Calligraphy,
    options:Pick<Echo,'cut'|'gift'|'follow'> = {}): void {
    const {cut,gift,follow}=options;
    let length = 0;
    for (let i = 2; i < pts.length; i += 2) length += Math.hypot(pts[i] - pts[i - 2], pts[i + 1] - pts[i - 1]);
    if (!length) return;
    this.echoes.push({ pts, cut, gift, follow, t: -delay, duration, damage, seen: gift?.seen ?? new Set(), length, distance: 0, next: 2, x: pts[0], y: pts[1], color, style });
  }

  private availableLesson(lion:boolean) {
    const w=this.w, p=w.player, run=w.nine;
    if (!run || !p.alive || p.entering>0 || p.deathbombT || p.bombT || w.mantra.cast || run.marks.length>run.index) return;
    return NINE_ARTS.find(a=>a.lion===lion && this.has(a.id) && !this.signals.get(a.id)?.timer);
  }

  // 换色借狮招，收笔借鲤招。每轮各自冷却，整组只算一次命中，重叠也不能反复削掉同一管血。
  borrow(stroke?:number[]) {
    const w=this.w, p=w.player, run=w.nine;
    const art=this.availableLesson(stroke===undefined);
    if (!run || !art || !this.trigger(art.id,3)) return;
    const gift:Borrowed={form:art.form,wave:run.index,cleared:0,seen:new Set()};
    const color:Echo['color']=art.lion ? [2,1.18,.24] : [.35,1.92,1.72];
    castNine(art.form,p.x,p.y-30,stroke??[],(points,delay,seconds,follow)=>{
      this.sweep(points,delay,seconds,18,color,RS.Trail,{gift,follow});
    });
    w.sfx(art.lion?'lamp':'boss:bridge_splash',{vol:.56,pan:(p.x-450)/520});
  }

  onBrushRelease(pts: number[], hits = 0, erased = 0, sealed = 0, loops?: number[][], cut?: Cut): void {
    if (this.w.nine && pts.length>=4) this.borrow(pts);
    const effective = hits + sealed + Math.min(8, erased * 0.15);
    if (effective > 0) {
      this.grant('brush', effective * 2);
      if (this.has('W3')) {
        for (const item of this.w.items.list) if (!item.dead) item.homing = true;
        this.trigger('W3');
      }
    }
    if (pts.length < 4 || !(this.has('W1') || this.has('W2'))) return;
    loops ??= extractLoops(pts);
    const double = this.has('W4');
    if (this.has('W1') && !loops.length) {
      const reverse: number[] = [];
      for (let i = pts.length - 2; i >= 0; i -= 2) reverse.push(pts[i], pts[i + 1]);
      const damage = 70 * this.brushMods.damageScale;
      this.sweep(reverse, 0.16, 0.39, damage, [2.2, 1.26, 0.26], RS.Calligraphy, { cut });
      if (double) this.sweep(pts.slice(), 0.62, 0.34, damage, [2.2, 0.64, 0.15], RS.Calligraphy, { cut });
      this.trigger('W1');
    } else if (this.has('W2') && loops.length) {
      for (const poly of loops) {
        const ring = [...poly, poly[0], poly[1]];
        this.circles.push({ pts: ring, bb: polyBounds(poly), t: 0, interval: double ? 0.25 : 0.5, seen: new Set() });
      }
      this.trigger('W2');
    } else return;
    if (double) this.trigger('W4');
  }

  onBomb(): void {
    let targets = 0, threats = 0;
    for (const e of this.w.enemies) if (this.w.targetable(e)) targets++;
    for (const b of this.w.bullets.list) if (!b.dead && !b.hard) threats++;
    if (targets || threats) this.grant('bomb', Math.min(8, targets * 2 + threats * 0.08));
    if (this.has('I1') || this.has('I2')) {
      const follow = this.has('I1');
      this.addField(this.w.player.x, Math.max(100, this.w.player.y - (follow ? 70 : 300)),
        follow ? 150 : 200, follow ? 6 : 8, 42 * this.bombMods.damageScale, this.has('I4'));
      this.fields[this.fields.length - 1].follow = follow;
      this.trigger(follow ? 'I1' : 'I2');
    }
    if (this.has('I4')) this.trigger('I4');
  }

  addField(x: number, y: number, r: number, duration: number, damage = 0, clear = true, source: DamageSource = 'ink'): void {
    this.fields.push({ x, y, r, t: duration, damage, clear, source });
    if (this.fields.length > 24) this.fields.shift();
  }

  addSealPin(x: number, y: number): void {
    const old = this.fields.find(f => f.pin && f.x === x && f.y === y);
    if (old) { old.t = 4; return; }
    this.addField(x, y, 140, 4, 26);
    this.fields[this.fields.length - 1].pin = true;
  }

  draw(r: Renderer): void {
    // 收笔前就能瞄准另一侧。预览和击中的路线来自同一笔，冷却期间不显示虚影。
    if (this.w.nine && this.w.brush.active && this.w.brush.hasStroke) {
      const art = this.availableLesson(false);
      if (art) castNine(art.form, this.w.player.x, this.w.player.y-30, this.w.brush.pts, points => {
        // 执笔时山水褪色，用深色墨边和亮浪头对抗爆烟，避免依赖颜色。
        r.ribbonMid.strip(points, 13, RS.InkHalo, .07, .21, .21, .98);
        r.ribbonMid.strip(points, 8, RS.Surf, .34, 1.16, 1.1, .9);
        const i=points.length-2;
        const angle=Math.atan2(points[i]-points[i-2], points[i-1]-points[i+1]);
        drawGift(r, art.form, points[i], points[i+1], angle, 0, .84, true);
      });
    }
    for (let fi = 0; fi < this.fields.length; fi++) {
      const f = this.fields[fi];
      if (f.source === 'blue' && f.clear && !f.damage) {
        drawWaterWard(r, f.x, f.y, f.r, f.t, this.w.brush.reducedMotion);
        continue;
      }
      for (let i = 0; i <= RING_N; i++) {
        const a = (i / RING_N) * 6.2831853;
        ringScratch[i * 2] = f.x + Math.cos(a) * f.r;
        ringScratch[i * 2 + 1] = f.y + Math.sin(a) * f.r;
      }
      const fade = Math.min(1, f.t * 3);
      r.ribbonMid.strip(ringScratch, 7, RS.InkHalo, 0.3, 0.6, 0.7, 0.72 * fade);
      if (f.clear) r.ribbonMid.strip(ringScratch, 3, RS.Glow, 0.22, 1.4, 1.2, 0.74 * fade);
    }
    for (const c of this.circles) {
      const pulse = 1 - (c.t % c.interval) / c.interval;
      const fade = Math.min(1, (4 - c.t) * 3);
      r.ribbonMid.strip(c.pts, 6 + pulse * 9, RS.InkHalo, 0.12, 0.06, 0.12, fade * 0.72);
      r.ribbonMid.strip(c.pts, 2 + pulse * 3, RS.Glow, 2, 0.4, 0.16, (0.6 + pulse * 0.4) * fade);
    }
    for (const e of this.echoes) {
      if (e.t <= 0) continue;
      const alpha = Math.min(1, (e.duration + 0.18 - e.t) / 0.18);
      r.ribbonMid.strip(e.pts, 9, e.style, ...e.color, 0.72 * alpha, e.next / 2);
      const j = e.next - 2;
      if (e.next < e.pts.length) r.ribbonMid.line(e.pts[j], e.pts[j + 1], e.x, e.y, 9, e.style, ...e.color, 0.72 * alpha);
      if (e.gift) {
        const k=Math.min(e.next,e.pts.length-2);
        const angle=Math.atan2(e.pts[k]-e.pts[k-2],e.pts[k-1]-e.pts[k+1]);
        drawGift(r,e.gift.form,e.x,e.y,angle,e.t,alpha,this.w.brush.reducedMotion);
      } else if (e.style === RS.Calligraphy) r.bullets.add(e.x, e.y, e.t * 8, 22, 4, ...e.color, alpha, 1, 0.1);
      else r.impact.feather(e.x, e.y, Math.atan2(e.x - e.pts[j], e.pts[j + 1] - e.y), 28, e.style === RS.Brush ? 'red' : 'purple', alpha);
    }
  }

  update(dt: number): void {
    const prevTick = Math.floor(this.time * 12);
    this.time += dt;
    const glowPulse = Math.floor(this.time * 12) !== prevTick;
    for (const s of this.signals.values()) if (s.timer > 0) s.timer = Math.max(0, s.timer - dt);

    // 留圈原地压缩 + AABB 粗筛
    let cw = 0;
    for (let i = 0; i < this.circles.length; i++) {
      const c = this.circles[i];
      const prev = c.t;
      c.t = Math.min(4, c.t + dt);
      const beat = Math.floor((c.t + 1e-8) / c.interval);
      const ticks = beat - Math.floor((prev + 1e-8) / c.interval);
      const at = this.time - dt - prev + beat * c.interval;
      const bb = c.bb;
      for (const e of this.w.enemies) {
        if (e.x < bb.minX || e.x > bb.maxX || e.y < bb.minY || e.y > bb.maxY) continue;
        if ((!ticks && c.seen.has(e)) || !this.w.targetable(e) || !pointInPoly(e.x, e.y, c.pts)) continue;
        if (!c.seen.has(e)) {
          c.seen.add(e);
          if (!e.phaseLock && !e.def.boss && !e.parent?.phaseLock) e.sealed = Math.max(e.sealed, 4 - c.t);
        }
        // 圈可交叠和补画。以实际节拍计时，重叠处每个敌人仍只受每秒两次（重墨四次）灼伤。
        if (ticks && at - (this.circleBurnAt.get(e) ?? -Infinity) >= c.interval - 1e-8) {
          this.circleBurnAt.set(e, at);
          // 落印和拆件仍算主动破招。留在地上的墨火每跳看一次本体的甲，开甲当拍就能烧到破绽。
          const guard = e.def.boss && !e.data.charging && e.data.shotArmor < 1 ? e.data.shotArmor : 1;
          this.w.damage(e, ticks * 22 * this.brushMods.damageScale * brushImpact(e) * guard, e.x, e.y, true, 'ink');
          this.w.fx.hit(e.x, e.y, guard < 1 ? [.36, .85, 1.2] : [1.7, .35, .15], guard < 1 ? 2 : 3);
        }
      }
      if (c.t < 4) this.circles[cw++] = c;
    }
    this.circles.length = cw;

    // 定影针之间只取一次灼伤，仍可和留圈、泼墨池配合。
    let fw = 0;
    for (let i = 0; i < this.fields.length; i++) {
      const f = this.fields[i];
      f.t -= dt;
      if (f.t > 0) {
        if (f.follow) { f.x = this.w.player.x; f.y = this.w.player.y - 70; }
        if (f.damage) {
          for (let j = 0; j < this.w.enemies.length; j++) {
            const e = this.w.enemies[j];
            if (!this.w.targetable(e) || (f.pin && this.pinHits.has(e))) continue;
            const dx = e.x - f.x, dy = e.y - f.y, rr = f.r + e.radius;
            if (dx * dx + dy * dy >= rr * rr) continue;
            if (f.pin) this.pinHits.add(e);
            // 定点与随行墨池铺场、消弹，不能用一次落池持续磨光整管首领血。
            const pool = f.follow !== undefined;
            const scale = salvoTarget(e).def.boss ? (pool ? .22 : .42) : 1;
            this.w.damage(e, f.damage * dt * scale, e.x, e.y, true, f.source, pool ? 'mantra' : f.source);
          }
        }
        if (f.clear) {
          const fr2 = f.r * f.r;
          const bl = this.w.bullets.list;
          for (let j = 0; j < bl.length; j++) {
            const b = bl[j];
            if (b.dead || b.hard) continue;
            const dx = b.x - f.x, dy = b.y - f.y;
            if (dx * dx + dy * dy < fr2) { b.dead = true; this.w.fx.gold(b.x, b.y); }
          }
        }
        if (glowPulse) {
          if (f.source === 'blue') this.w.fx.glowSplat(f.x, f.y, f.r*.72, [.009,.028,.034]);
          else this.w.fx.glowSplat(f.x, f.y, f.r, [.02,.06,.08]);
        }
        this.fields[fw++] = f;
      }
    }
    this.fields.length = fw;
    this.pinHits.clear();

    // 按真实笔长推进，让稀疏和密集采样的笔锋速度一致。跨帧经过的线段都要判定。
    let ew = 0;
    const width = this.brushMods.width + 12;
    for (const e of this.echoes) {
      if (e.gift && (e.gift.wave!==this.w.nine?.index || !this.w.player.alive)) continue;
      e.t += dt;
      if (e.t > 0 && e.next < e.pts.length) {
        if (e.follow) {
          // 铜铃第二响取这时的机位，方向键横移或触屏拖动都能改变第二路。
          e.pts[0]=e.pts[2]=e.x=this.w.player.x;
          e.pts[1]=e.y=this.w.player.y-30;
          e.length=e.y-e.pts[3];
          e.follow=false;
          this.w.sfx('lamp',{vol:.46,pan:(e.x-450)/520});
        }
        if (e.t <= dt && !e.gift && e.style !== RS.Bolt) this.w.audio.sfx('slash', { vol: 0.45 });
        const end = e.length * clamp(e.t / e.duration, 0, 1);
        while (e.next < e.pts.length && e.distance < end) {
          const dx = e.pts[e.next] - e.x, dy = e.pts[e.next + 1] - e.y;
          const d = Math.hypot(dx, dy), step = Math.min(end - e.distance, d);
          const x = e.x + dx * (step / (d || 1)), y = e.y + dy * (step / (d || 1));
          // 自动附伤按同一轮射击处理。手画的回笔保留逐件拆解和穿甲。
          const brush = e.style === RS.Calligraphy;
          if (e.gift && e.gift.cleared<4) {
            for (const b of this.w.bullets.list) {
              if(b.dead || b.hard || b.warning || segDist2(b.x,b.y,e.x,e.y,x,y)>(b.radius+20)**2) continue;
              this.w.bulletToGold(b);
              if (b.dead) this.w.nine?.recordContact(e.gift.form);
              if(++e.gift.cleared===4)break;
            }
          }
          for (const target of this.w.enemies) {
            const key = brush ? target : salvoTarget(target);
            if (e.seen.has(key) || !this.w.targetable(target)) continue;
            if (segDist2(target.x, target.y, e.x, e.y, x, y) > (target.radius + width) ** 2) continue;
            const chain = e.style === RS.Bolt;
            const first = chain && !e.seen.size;
            e.seen.add(key);
            const power = e.cut ? cutPower(target,this.w.t,e.cut) : 1;
            const damage = brush ? e.damage * power * brushImpact(target) * (salvoTarget(target).def.boss ? .6 : 1) : first ? 12 : e.gift && key.def.boss ? 9 : e.damage;
            const hp=target.hp;
            this.w.damage(target, damage, target.x, target.y, true, brush ? 'ink' : 'neutral',
              brush ? 'ink' : chain ? 'purple' : e.gift ? 'neutral' : 'red');
            if (e.gift && target.hp<hp) this.w.nine?.recordContact(e.gift.form);
            this.w.fx.hit(target.x, target.y, e.color, chain && !first ? 10 : 6);
            if (chain && e.seen.size === 2) this.w.audio.sfx('thunder', { vol: .28 });
          }
          e.x = x;
          e.y = y;
          e.distance += step;
          if (step < d) break;
          e.next += 2;
        }
      }
      if (e.t < e.duration + 0.18) this.echoes[ew++] = e;
    }
    this.echoes.length = ew;
  }
}

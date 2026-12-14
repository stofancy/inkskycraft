import type { World } from './world';
import type { Enemy } from './enemy';
import type { Difficulty } from '../core/difficulty';
import type { WeaponColor } from '../types';
import { causes } from './impact';

export const hitNames = {
  red: '火羽', blue: '光束', purple: '雷弧', missile: '追踪矢', ink: '笔墨',
  companion: '伙伴', mantra: '泼墨', burn: '灼烧', counter: '反击', mechanism: '机关', neutral: '其他',
  disarm: '拆件', relief: '援雷',
} as const;
export type HitKind = keyof typeof hitNames;
const pairNames = new Map([['hammer','雷锤'],['eye','鲲眼'],['fin','鱼鳍'],['wing','鹏翼']]);
export interface CombatKit {
  weapon: WeaponColor;
  power: number;
  missile: number;
  brush: number;
  bomb: number;
  lives: number;
  bombs: number;
  talents: string[];
  crew: string[];
  crewLevels?: Record<string, number>;
}
export interface BarLog {
  boss: string;
  phase: number;
  name: string;
  hp: number;
  remaining: number;
  offer?: boolean;
  bypassed?: number;
  seconds: number;
  inputSeconds: number;
  result: 'active' | 'broken' | 'survived' | 'cut' | 'left';
  recovery?: { inputSeconds: number; result: 'active' | 'completed' | 'left' };
  damage: Partial<Record<HitKind, number>>;
  events: { at: number; label: string }[];
  kit: CombatKit;
}
export interface CombatLog {
  id: string;
  revision: string;
  dropSeed?: number;
  started: number;
  difficulty: Difficulty;
  mode: string;
  stage: number;
  checkpoint: string;
  status: 'active' | 'left' | 'lost' | 'won' | 'restart';
  inputSeconds: number;
  kills: number;
  hits: number;
  casts: number;
  changes: { at: number; label: string }[];
  bars: BarLog[];
  kit: CombatKit;
}

// 只收本机数值和局内标签。没有逐帧输入、录音、联网或跨存档标识。
const KEY = 'inksky.combat.v1', KEEP = 6, LIMIT = 2_000_000;
const revision = typeof __INK_REVISION__ === 'string' ? __INK_REVISION__ : 'longmen';
declare const __INK_REVISION__: string;
const hundredth = (n: number) => Math.round(n * 100) / 100;
const school = { red: '朱火', blue: '青水', purple: '紫雷' };
let currentId: string | undefined;
let memory: CombatLog[] = [];
let persistent = true;
let cachedRaw: string | null | undefined;

function valid(run: CombatLog): boolean {
  const short = (s: unknown) => typeof s === 'string' && s.length <= 180;
  const kit = (k: CombatKit) => k && short(k.weapon) && Object.hasOwn(school, k.weapon)
    && [k.power, k.missile, k.brush, k.bomb, k.lives, k.bombs].every(Number.isFinite)
    && [k.talents, k.crew].every(a => Array.isArray(a) && a.length <= 80 && a.every(short))
    && (k.crewLevels === undefined || (k.crewLevels && typeof k.crewLevels === 'object' &&
      !Array.isArray(k.crewLevels) && Object.values(k.crewLevels).every(Number.isFinite)));
  const notes = (a: CombatLog['changes']) => Array.isArray(a) && a.length <= 160
    && a.every(n => n && Number.isFinite(n.at) && short(n.label));
  return run && short(run.id) && short(run.revision) && short(run.mode) && short(run.checkpoint)
    && ['easy','normal','hard'].includes(run.difficulty) && ['active','won','lost','restart','left'].includes(run.status)
    && [run.started,run.stage,run.inputSeconds,run.kills,run.hits,run.casts].every(Number.isFinite)
    && Math.abs(run.started) < 8.64e15 && kit(run.kit) && notes(run.changes)
    && Array.isArray(run.bars) && run.bars.length <= 60 && run.bars.every(b => b && short(b.boss) && short(b.name)
      && [b.phase,b.hp,b.remaining,b.seconds,b.inputSeconds].every(Number.isFinite) && kit(b.kit)
      && (b.offer === undefined || typeof b.offer === 'boolean')
      && (b.bypassed === undefined || Number.isFinite(b.bypassed))
      && ['active','broken','survived','cut','left'].includes(b.result) && notes(b.events)
      && (b.recovery === undefined || (b.result === 'survived' && b.recovery &&
        Number.isFinite(b.recovery.inputSeconds) && b.recovery.inputSeconds >= 0 &&
        ['active','completed','left'].includes(b.recovery.result)))
      && b.damage && typeof b.damage === 'object' && !Array.isArray(b.damage)
      && Object.keys(b.damage).every(k => Object.hasOwn(hitNames,k))
      && Object.values(b.damage).every(n => Number.isFinite(n) && n >= 0));
}

// 保存时仍核对其他标签页的写入，内容相同就复用上次通过校验的记录。
function recent() {
  if (!persistent) return memory;
  let raw;
  try { raw = localStorage.getItem(KEY); }
  catch { persistent = false; return memory; }
  if (raw === cachedRaw) return memory;
  cachedRaw = raw;
  memory = [];
  if (raw && raw.length <= LIMIT) {
    try {
      const rows = JSON.parse(raw);
      if (Array.isArray(rows)) memory = rows.filter(valid).slice(0, KEEP);
    } catch { /* 损坏的战报不影响游戏进度。 */ }
  }
  return memory;
}

export function readCombatLogs(): { runs: CombatLog[]; persistent: boolean } {
  const runs = structuredClone(recent());
  for (const run of runs) if (run.status === 'active' && run.id !== currentId) {
    run.status = 'left';
    for (const bar of run.bars) {
      if (bar.result === 'active') bar.result = 'left';
      if (bar.recovery?.result === 'active') bar.recovery.result = 'left';
    }
  }
  // 旧版把择印结束的 1 点占位值记成了伤害。只修正读取副本。
  for (const run of runs) for (const bar of run.bars) if (bar.name === '三垣择一' && !bar.offer) {
    bar.offer = true;
    bar.hp = bar.remaining = 0;
    bar.damage = {};
  }
  return { runs, persistent };
}

function loadout(w: World): CombatKit {
  const {player: p, progression: g, companions: c} = w;
  const team = c.team.filter(v=>!c.testSelection || c.testSelection.has(v.kind));
  return {
    weapon:p.weapon, power:p.power, missile:p.missile, brush:g.brushLevel, bomb:g.bombLevel,
    lives:p.lives, bombs:p.bombs, talents:g.learned().map(t=>t.id),
    crew:team.map(v=>v.name), crewLevels:Object.fromEntries(team.map(v=>[v.name, v.level])),
  };
}

// 输入秒数包含执笔慢放、顿帧和决死。战斗秒数与首领血条同钟。
export class CombatJournal {
  private run?: CombatLog;
  private bar?: BarLog;
  private boss?: Enemy;
  private elapsed = 0;
  private at = 0;
  private inputAt = 0;
  private nextSave = 0;
  private lastAction = '';
  private stageKills = 0;
  private partHits = new Map<Enemy, BarLog['damage']>();
  private readonly w: World;
  constructor(w: World) { this.w = w; }

  start(mode: string) {
    this.finish('restart');
    const w = this.w;
    const started = Date.now();
    // 不能消耗战斗或演出的随机数序列。
    currentId = started.toString(36) + '-' + Math.round(performance.now() * 1000).toString(36);
    this.elapsed = this.stageKills = 0;
    this.run = { id:currentId, revision, dropSeed:w.items.seed, started, mode, difficulty:w.diffId, status:'active',
      inputSeconds:0, stage:w.stageIndex, checkpoint:'', kills:0, hits:0, casts:0,
      kit:loadout(w), bars:[], changes:[] };
    this.save();
  }

  stage(mode: string) {
    if (!this.run || this.run.mode !== mode) this.start(mode);
    else {
      this.stageKills = this.run.kills;
      this.note('进入' + this.w.stageName);
      this.save();
    }
  }

  // 只有前台动画帧会补入限步丢掉的时间，逐步演练仍使用传入的 dt。
  addFrameDelay(seconds: number) {
    if (this.run && this.w.player.alive && this.w.player.entering <= 0) this.elapsed += seconds;
  }

  tick(dt: number) {
    if (!this.run) return;
    // tick 在当帧输入之前，上一帧结束发生的变化归到上一帧。
    this.trackKit();
    this.elapsed += dt;
    if (this.bar) {
      const action = this.boss?.data.action;
      if (action && typeof action === 'string' && action !== this.lastAction) this.event(this.lastAction = action);
    }
    if (this.elapsed >= this.nextSave) this.save();
  }

  private trackKit() {
    if (!this.run) return;
    const {player:p,progression:g,companions:c} = this.w, k=this.run.kit;
    if (p.weapon !== k.weapon) {
      this.note('换色 · ' + school[p.weapon]);
      k.weapon = p.weapon;
    }
    if (p.power !== k.power || p.missile !== k.missile || g.bombLevel !== k.bomb || g.brushLevel !== k.brush) {
      this.note('火力 ' + p.power + ' · 矢 ' + p.missile + ' · 笔力 ' + g.brushLevel + ' · 泼墨 ' + g.bombLevel);
      k.power = p.power;
      k.missile = p.missile;
      k.brush = g.brushLevel;
      k.bomb = g.bombLevel;
    }
    for (const member of c.team) {
      if (!k.crewLevels || k.crewLevels[member.name] === undefined || k.crewLevels[member.name] === member.level) continue;
      this.note(member.name + '升至 ' + member.level + ' 级');
      k.crewLevels[member.name] = member.level;
    }
  }

  open(boss: Enemy, name: string) {
    if (!this.run) return;
    this.close('left');
    this.trackKit();
    this.at = this.w.t;
    this.inputAt = this.elapsed;
    this.lastAction = '';
    this.boss = boss;
    this.bar = { boss:boss.def.boss?.name ?? boss.def.name ?? boss.def.sprite, phase:boss.data.phase, name,
      hp:boss.maxHp, remaining:boss.hp, seconds:0, inputSeconds:0, kit:loadout(this.w), result:'active',
      events:[], damage:{} };
    if (boss.data.offer) {
      this.bar.offer = true;
      this.bar.hp = this.bar.remaining = 0;
    }
    this.run.bars.push(this.bar);
    if (this.run.bars.length > 60) this.run.bars.shift();
    this.save();
  }

  objective(hp: number) {
    if (this.bar) this.bar.remaining = this.bar.hp = hp;
  }

  event(label: string) {
    const bar = this.bar;
    if (!bar) return;
    if (bar.events.length === 100) bar.events.shift();
    bar.events.push({at:hundredth(this.w.t-this.at),label});
  }

  note(label: string) {
    const run = this.run;
    if (!run) return;
    if (run.changes.length === 160) run.changes.shift();
    run.changes.push({at:hundredth(this.elapsed),label});
    this.event(label);
  }

  lostLife() {
    if (this.run) this.run.hits++;
    const hit = this.w.lastImpact;
    this.note(hit ? '失去一命 · ' + causes[hit.contact ?? hit.kind][0] : '失去一命');
  }

  cast(rescue: boolean) {
    if (this.run) this.run.casts++;
    this.note(school[this.w.player.weapon] + (rescue ? ' · 决死泼墨' : ' · 泼墨'));
  }

  // 雷鼓、三垣各阵眼和水路锁具按各自血量折算到主血条。未登记的挂件不算。
  hitPart(part: Enemy, kind: HitKind, amount: number) {
    const parts: Enemy[] | undefined = this.boss?.data.combatTargets;
    if (!this.bar || !(amount > 0)) return;
    if (parts?.includes(part)) {
      const total = parts.reduce((n,p) => n + p.maxHp, 0);
      if (total > 0) this.hit(kind, amount * this.bar.hp / total);
    } else if (part.parent === this.boss && (pairNames.has(part.data.bodyPhase) || part.data.bodyPhase === 'sparrow')) {
      // 独立部件的损伤只进明细，拆掉时再按实际反噬记入主血条。
      let hits = this.partHits.get(part);
      if (!hits) this.partHits.set(part, hits = {});
      hits[kind] = (hits[kind] ?? 0) + amount;
    }
  }

  breakPart(part: Enemy, loss: number) {
    const sparrow = part.data.bodyPhase === 'sparrow';
    const name = sparrow ? part.data.weakLabel : pairNames.get(part.data.bodyPhase);
    if (!name || !this.bar || part.parent !== this.boss || !(loss > 0)) return;
    // 实际掉多少记多少，不把整条血按最后一击归给某一把武器。
    const hits = this.partHits.get(part);
    const detail = hits ? (Object.keys(hits) as HitKind[]).map(k=>hitNames[k]+' '+hundredth(hits[k]!)).join('、') : '';
    this.partHits.delete(part);
    // 铜雀在 onDeath 里调用 World.damage，已经扣过一次。其余双侧部件直接改写本体血量。
    if (!sparrow) this.hit('disarm',loss);
    this.event('拆掉'+name+' · 本体扣 '+hundredth(loss)+(detail ? ' · 部件受伤 '+detail : ''));
  }

  hit(kind: HitKind, amount: number) {
    const b = this.bar;
    if (!b || b.offer || !(amount > 0)) return;
    b.damage[kind] = (b.damage[kind] ?? 0) + amount;
  }

  close(result: BarLog['result']) {
    const b = this.bar;
    if (!b) return;
    this.trackKit();
    this.snapshot();
    b.result = result;
    for (const k of Object.keys(b.damage) as HitKind[]) b.damage[k] = hundredth(b.damage[k]!);
    this.partHits.clear();
    this.bar = this.boss = undefined;
    this.save();
  }

  // 阶段已经结算。只另计补救实操，保留限时结束时的余血和各来源。
  beginRecovery() {
    const bar = this.run?.bars.at(-1);
    if (bar?.result !== 'survived' || bar.recovery) return;
    const recovery: NonNullable<BarLog['recovery']> = { inputSeconds:0, result:'active' };
    bar.recovery = recovery;
    this.inputAt = this.elapsed;
    this.save();
    return () => {
      if (recovery.result !== 'active') return;
      recovery.inputSeconds = hundredth(this.elapsed - this.inputAt);
      recovery.result = 'completed';
      this.save();
    };
  }

  private snapshot() {
    if (!this.bar || !this.boss) return;
    const b = this.bar;
    b.inputSeconds = hundredth(this.elapsed - this.inputAt);
    b.seconds = hundredth(this.w.t - this.at);
    if (b.offer) return;
    const parts: Enemy[] | undefined = this.boss.data.combatTargets;
    if (parts) {
      // 同步读取部件，避开主血条晚一帧更新和塔链向上取整。封锁时未打掉的余量单列。
      const scale = b.hp / parts.reduce((n,p) => n + p.maxHp, 0);
      let live = 0, bypassed = 0;
      for (const p of parts) {
        if (p.dead) bypassed += Math.max(0,p.hp);
        else live += Math.max(0,p.hp);
      }
      b.remaining = hundredth(live * scale);
      if (bypassed > 0) b.bypassed = hundredth(bypassed * scale);
      return;
    }
    b.remaining = hundredth(Math.max(0,this.boss.hp));
    // 铜雀卸翼、破印等关卡事件会直接改动主血条，不经过普通的命中结算。
    if (b.result === 'active' && !this.boss.data.objective) {
      const other = b.hp - b.remaining - Object.values(b.damage).reduce((n,v)=>n+v,0);
      if (other > .05) this.hit('mechanism',other);
    }
  }

  save() {
    const r = this.run;
    if (!r) return;
    this.trackKit();
    this.snapshot();
    const recovery = r.bars.at(-1)?.recovery;
    if (recovery?.result === 'active') {
      recovery.inputSeconds = hundredth(this.elapsed - this.inputAt);
      if (r.status !== 'active') recovery.result = 'left';
    }
    this.nextSave = this.elapsed + 5;
    r.kit = loadout(this.w);
    r.stage = this.w.stageIndex;
    r.checkpoint = this.w.currentCheckpoint;
    r.inputSeconds = hundredth(this.elapsed);
    // 回援重置了场上的击破数，但已结算的本幕成绩仍然有效。
    if (!this.w.returnTrip) r.kills = Math.max(r.kills, this.stageKills + this.w.kills);
    memory = [r, ...recent().filter(prev=>prev.id!==r.id)].slice(0,KEEP);
    if (persistent) {
      try {
        const raw = JSON.stringify(memory);
        if (raw.length > LIMIT) { persistent = false; return; }
        if (raw === cachedRaw) return;
        localStorage.setItem(KEY,raw);
        cachedRaw = raw;
      }
      catch { persistent = false; }
    }
  }

  finish(status: CombatLog['status']) {
    if (!this.run) return;
    this.run.status = status;
    if (this.bar) this.close('left');
    else this.save();
    this.run = undefined;
    currentId = undefined;
  }
}

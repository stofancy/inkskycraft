import type { World } from './world';
import type { Enemy } from './enemy';
import type { Difficulty } from '../core/difficulty';
import type { WeaponColor } from '../types';

export type HitKind = WeaponColor | 'missile' | 'ink' | 'companion' | 'mantra' | 'burn' | 'counter' | 'neutral';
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
}
export interface BarLog {
  boss: string;
  phase: number;
  name: string;
  hp: number;
  remaining: number;
  seconds: number;
  inputSeconds: number;
  result: 'active' | 'broken' | 'survived' | 'cut' | 'left';
  damage: Partial<Record<HitKind, number>>;
  events: { at: number; label: string }[];
  kit: CombatKit;
}
export interface CombatLog {
  id: string;
  revision: string;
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
const KEY = 'inksky.combat.v1', KEEP = 6;
const revision = typeof __INK_REVISION__ === 'string' ? __INK_REVISION__ : 'longmen';
declare const __INK_REVISION__: string;
const hundredth = (n: number) => Math.round(n * 100) / 100;
const school = { red: '朱火', blue: '青水', purple: '紫雷' };
let currentId: string | undefined;
let memory: CombatLog[] = [];
let persistent = true;

function valid(run: CombatLog): boolean {
  const short = (s: unknown) => typeof s === 'string' && s.length <= 180;
  const kit = (k: CombatKit) => k && Object.hasOwn(school, k.weapon)
    && [k.power, k.missile, k.brush, k.bomb, k.lives, k.bombs].every(Number.isFinite)
    && [k.talents, k.crew].every(a => Array.isArray(a) && a.length <= 80 && a.every(short));
  const notes = (a: CombatLog['changes']) => Array.isArray(a) && a.length <= 160
    && a.every(n => n && Number.isFinite(n.at) && short(n.label));
  return run && short(run.id) && short(run.revision) && short(run.mode) && short(run.checkpoint)
    && ['easy','normal','hard'].includes(run.difficulty) && ['active','won','lost','restart','left'].includes(run.status)
    && [run.started,run.stage,run.inputSeconds,run.kills,run.hits,run.casts].every(Number.isFinite)
    && Math.abs(run.started) < 8.64e15 && kit(run.kit) && notes(run.changes)
    && Array.isArray(run.bars) && run.bars.length <= 60 && run.bars.every(b => b && short(b.boss) && short(b.name)
      && [b.phase,b.hp,b.remaining,b.seconds,b.inputSeconds].every(Number.isFinite) && kit(b.kit)
      && ['active','broken','survived','cut','left'].includes(b.result) && notes(b.events)
      && b.damage && Object.keys(b.damage).every(k => ['red','blue','purple','missile','ink','companion','mantra','burn','counter','neutral'].includes(k))
      && Object.values(b.damage).every(Number.isFinite));
}

function recent() {
  if (persistent) {
    try {
      const raw = localStorage.getItem(KEY);
      if (raw && raw.length <= 2_000_000) {
        try {
          const rows = JSON.parse(raw);
          if (Array.isArray(rows)) return rows.filter(valid).slice(0, KEEP) as CombatLog[];
        } catch { /* 单独丢弃损坏的战报，进度另存。 */ }
      }
      return [];
    } catch { persistent = false; }
  }
  return memory;
}

export function readCombatLogs(): { runs: CombatLog[]; persistent: boolean } {
  const runs = structuredClone(recent());
  for (const run of runs) if (run.status === 'active' && run.id !== currentId) {
    run.status = 'left';
    for (const bar of run.bars) if (bar.result === 'active') bar.result = 'left';
  }
  return { runs, persistent };
}

function loadout(w: World): CombatKit {
  const {player: p, progression: g, companions: c} = w;
  return {
    weapon:p.weapon, power:p.power, missile:p.missile, brush:g.brushLevel, bomb:g.bombLevel,
    lives:p.lives, bombs:p.bombs, talents:g.learned().map(t=>t.id),
    crew:c.team.filter(v=>!c.testSelection || c.testSelection.has(v.kind)).map(v=>v.name),
  };
}

// 输入秒数只在 World.tick 走动，包含执笔慢放、顿帧和决死。战斗秒数与首领血条同钟。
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
  constructor(private readonly w: World) {}

  start(mode: string) {
    this.finish('restart');
    const w = this.w;
    const started = Date.now();
    // 不能消耗战斗或演出的随机数序列。
    currentId = started.toString(36) + '-' + Math.round(performance.now() * 1000).toString(36);
    this.elapsed = this.stageKills = 0;
    this.run = { id:currentId, revision, started, mode, difficulty:w.diffId, status:'active',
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

  tick(dt: number) {
    if (!this.run) return;
    this.elapsed += dt;
    if (this.bar) {
      const action = this.boss?.data.action;
      if (action && typeof action === 'string' && action !== this.lastAction) this.event(this.lastAction = action);
    }
    const {player:p,progression:g} = this.w, k=this.run.kit;
    if (p.power !== k.power || p.missile !== k.missile || g.bombLevel !== k.bomb || g.brushLevel !== k.brush) {
      this.note('火力 ' + p.power + ' · 矢 ' + p.missile + ' · 笔力 ' + g.brushLevel + ' · 泼墨 ' + g.bombLevel);
      this.run.kit = loadout(this.w);
    }
    if (this.elapsed >= this.nextSave) this.save();
  }

  open(boss: Enemy, name: string) {
    if (!this.run) return;
    this.close('left');
    this.at = this.w.t;
    this.inputAt = this.elapsed;
    this.lastAction = '';
    this.boss = boss;
    this.bar = { boss:boss.def.boss?.name ?? boss.def.name ?? boss.def.sprite, phase:boss.data.phase, name,
      hp:boss.maxHp, remaining:boss.hp, seconds:0, inputSeconds:0, kit:loadout(this.w), result:'active',
      events:[], damage:{} };
    this.run.bars.push(this.bar);
    if (this.run.bars.length > 60) this.run.bars.shift();
    this.save();
  }

  objective(hp: number) {
    if (this.bar) this.bar.remaining = this.bar.hp = hp;
  }

  event(label: string) {
    const bar = this.bar;
    if (bar && bar.events.length < 100) bar.events.push({at:hundredth(this.w.t-this.at),label});
  }

  note(label: string) {
    const run = this.run;
    if (!run) return;
    if (run.changes.length < 160) run.changes.push({at:hundredth(this.elapsed),label});
    this.event(label);
  }

  lostLife() {
    if (this.run) this.run.hits++;
    this.note('失去一命');
  }

  cast(rescue: boolean) {
    if (this.run) this.run.casts++;
    this.note(school[this.w.player.weapon] + (rescue ? ' · 决死泼墨' : ' · 泼墨'));
  }

  hit(kind: HitKind, amount: number) {
    const b = this.bar;
    if (!b || !(amount > 0)) return;
    b.damage[kind] = (b.damage[kind] ?? 0) + amount;
  }

  close(result: BarLog['result']) {
    const b = this.bar;
    if (!b) return;
    this.snapshot();
    b.result = result;
    for (const k of Object.keys(b.damage) as HitKind[]) b.damage[k] = hundredth(b.damage[k]!);
    this.bar = this.boss = undefined;
    this.save();
  }

  private snapshot() {
    if (!this.bar || !this.boss) return;
    const b = this.bar;
    b.inputSeconds = hundredth(this.elapsed - this.inputAt);
    b.seconds = hundredth(this.w.t - this.at);
    b.remaining = hundredth(Math.max(0,this.boss.hp));
    // 铜雀卸翼、破印等关卡事件会直接改动主血条，不经过普通的命中结算。
    if (b.result === 'active' && !this.boss.data.objective) {
      const other = b.hp - b.remaining - Object.values(b.damage).reduce((n,v)=>n+v,0);
      if (other > .05) this.hit('neutral',other);
    }
  }

  save() {
    const r = this.run;
    if (!r) return;
    this.snapshot();
    this.nextSave = this.elapsed + 5;
    r.kit = loadout(this.w);
    r.stage = this.w.stageIndex;
    r.checkpoint = this.w.currentCheckpoint;
    r.inputSeconds = hundredth(this.elapsed);
    r.kills = this.stageKills + this.w.kills;
    const runs = [r, ...recent().filter(prev=>prev.id!==r.id)].slice(0,KEEP);
    if (persistent) {
      try { localStorage.setItem(KEY,JSON.stringify(runs)); return; }
      catch { persistent = false; }
    }
    memory = runs;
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

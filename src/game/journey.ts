import type { Difficulty } from '../core/difficulty';
import type { World } from './world';
import { TALENTS } from './progression';
import { SHOP_GOODS } from './shop';
import { ACTIVE_MOVES } from './moves';

/** 只在正式局结算后保存。读档与战败重试共用同一份入幕数据。 */
export interface Journey {
  next: 1 | 2;
  saved: number[];
  start: ReturnType<World['captureStageStart']>;
}

const key = (d: Difficulty) => 'inksky.journey.v1.' + d;
export const GOALS = [3, 4, 5] as const;
// 配画、对白和拟音都指向最早仍需回援的一幕，全部完成时返回 0。
export function unfinishedStage(saved: readonly number[]): number {
  return GOALS.findIndex((n,i) => (saved[i] ?? 0) < n) + 1;
}

const number = (n: number, max = Number.MAX_SAFE_INTEGER) => Number.isFinite(n) && n >= 0 && n <= max;
const int = (n: number, max?: number) => Number.isInteger(n) && number(n, max);
const level = (n: number, max: number) => int(n, max) && n > 0;
const weapon = (s: string) => s === 'red' || s === 'blue' || s === 'purple';
const talent = (s: string) => TALENTS.some(t => t.id === s);
const item = (s: string) => SHOP_GOODS.some(g => g.id === s);

// 不将 JSON 整体写进战场对象。缺字段、资源已换代或数值损坏时保留原记录，允许从头玩。
function valid({next, saved, start: s}: Journey): boolean {
  const {growth:g, bag, stats} = s;
  const a = bag.state;
  return (next === 1 || next === 2) && Array.isArray(saved) && saved.length === 3
    && int(saved[0],GOALS[0]) && int(saved[1], next === 1 ? 0 : GOALS[1]) && saved[2] === 0
    && (s.paperBond === undefined || (typeof s.paperBond.spentAt === 'string' && s.paperBond.spentAt.length <= 32))
    && (s.signatures === undefined || (Array.isArray(s.signatures) && s.signatures.length === 3
      && s.signatures.every(p => Array.isArray(p) && p.length <= 192 && p.length % 2 === 0
        && p.every(v => Number.isFinite(v) && Math.abs(v) <= 8192))))
    && int(s.score) && int(s.medalIdx,8) && int(s.extendIdx,3)
    && int(s.lives,99) && int(s.bombs,7) && level(s.power,8) && weapon(s.weapon)
    && int(s.missile,4) && number(s.ink,1) && int(s.total) && int(s.combos)
    && (s.lastId === '' || ACTIVE_MOVES.some(m => m.id === s.lastId))
    && s.team.length === 4 && s.team.every(m => level(m.level,3) && int(m.xp) && int(m.effective))
    && [stats.damage,stats.blocked,stats.bound,stats.ink].every(v => number(v))
    && level(g.brushLevel,5) && level(g.bombLevel,5) && number(g.brushXP) && number(g.bombXP)
    && int(g.pendingChoices,9) && g.talents.every(t => Array.isArray(t) && talent(t[0]) && t[1] === 1)
    && g.claimed.every(v => typeof v === 'string' && /^[123]:[0-9]+$/.test(v))
    && g.offers.every(talent) && g.past.every(p => weapon(p.weapon) && p.ids.every(talent))
    && g.signals.every(p => talent(p.id) && int(p.triggers))
    && int(bag.credits) && (bag.saved === undefined || item(bag.saved)) && bag.previous.every(item)
    && [a.inkReserve,a.wardCharges,a.returnCharges,a.sealCharges,a.rushCharges,a.assistCharges,a.purchases]
      .every(v => int(v)) && number(a.magnetSeconds);
}

export function readJourney(d: Difficulty): Journey | undefined {
  try {
    const raw = localStorage.getItem(key(d));
    if (raw) {
      const data: Journey = JSON.parse(raw);
      if (valid(data)) return data;
    }
  } catch { /* 存储被禁用，或格式损坏 */ }
}

export function saveJourney(d: Difficulty, record: Journey): boolean {
  try {
    if (!valid(record)) return false;
    localStorage.setItem(key(d), JSON.stringify(record));
    return true;
  } catch { return false; }
}

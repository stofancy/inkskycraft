import type { Difficulty } from './difficulty';
import { DEFAULT_SETTINGS, type Settings } from '../types';

const KEY = 'inksky.settings.v1';
const HI_KEY = 'inksky.hiscore.v1';

export function loadSettings(): Settings {
  try {
    const raw = localStorage.getItem(KEY);
    // 旧版关闭单键后 JSON 会省略 quickMove。已有设置按原选择读取，新玩家才随设备切换。
    if (raw) return { ...DEFAULT_SETTINGS, quickMove: undefined, ...JSON.parse(raw) };
  } catch { /* 隐私模式等 */ }
  return { ...DEFAULT_SETTINGS };
}

export function saveSettings(s: Settings): void {
  try { localStorage.setItem(KEY, JSON.stringify(s)); } catch { /* 忽略 */ }
}

const recordKey = (d?: Difficulty) => d ? HI_KEY + '.' + d : HI_KEY;

export function loadHiScore(d?: Difficulty): number {
  try {
    const v = Number(localStorage.getItem(recordKey(d)));
    return Number.isSafeInteger(v) && v > 0 ? v : 0;
  } catch { return 0; }
}

export function saveHiScore(v: number, difficulty: Difficulty): void {
  // 保留旧版的全难度最高分，未知难度的旧成绩不塞进任一新榜。
  try {
    for (const d of [difficulty, undefined]) {
      if (v > loadHiScore(d)) localStorage.setItem(recordKey(d), String(Math.floor(v)));
    }
  } catch { /* 本局仍可继续 */ }
}

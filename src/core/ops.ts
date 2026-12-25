import type { Difficulty } from './difficulty';

/** 「只留五个操作」对比版：慢飞、画、泼墨、闪避、绝技。网址带 `?ops=5` 才开，用来试玩哪些机制可以砍。 */
export const OPS = {
  on: typeof location !== 'undefined' && new URLSearchParams(location.search).get('ops') === '5',
  /** 只留重炮，打首领变慢，普通难度的首领血量乘上它补回来。 */
  bossHp: .88,
};

export const bossHp = (id: Difficulty) => OPS.on && id === 'normal' ? OPS.bossHp : 1;

/** 界面上写的键名。 */
export const BOMB_KEY = OPS.on ? '右键' : 'X';
export const CYCLE_KEY = OPS.on ? 'Q' : 'V';
export const CANNON_KEY = OPS.on ? 'E' : 'G';

/** 暂停页和操作说明的按键表：[动作, 键鼠, 手柄]。 */
export const OPS_KEYS: [string, string, string][] = [
  ['移动', 'WASD / 方向键', '左摇杆 / 十字键'],
  ['慢飞', '按住空格', 'LT'],
  ['泼墨', '鼠标右键 / X', 'B（东） / RB'],
  ['一笔', '鼠标左键 / C', '右摇杆 / RT 描圈'],
  ['闪避', 'Shift', 'LB'],
  ['绝技', 'E', 'R3'],
  ['换色', 'Q / 1-3', 'Y（北）'],
  ['暂停', 'Esc', 'Start'],
];

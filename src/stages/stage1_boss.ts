// 第一章的两场首领：纸龙和铜雀。
import type { Enemy } from '../game/enemy';
import type { G } from '../game/api';

export { Serpent } from './paper-battle';
export { Sparrow } from './boss-sparrow';

// 纸龙放走的云梭。绘制模块按这份数据画它张了几面帆、被谁拦着。
type Sail = { at: number; warn: number; stopY: number; rebound?: boolean };
export interface CloudEscort {
  ship: NonNullable<G['chapterPath']['cloudShip']>;
  guards: number;
  pull?: { index: number; at: number };
  guard?: Sail & { pillar: Enemy };
  counter?: Sail & { core: Enemy; x: number; charge: number };
}

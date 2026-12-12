// 演武沿用关卡检查点和本局成长。招式 ID 与正式选牌共用。
import type { CompanionKind } from './companion';
import { waveCheckpoint } from '../stages/checkpoints';
import { STAGE2_ENCOUNTERS } from '../stages/stage2';
import { STAGE3_ENCOUNTERS } from '../stages/stage3';

export interface TestRunOptions {
  chapter: number;
  checkpoint: string;
  bossPhase: number;
  god: boolean;
  fullInk: boolean;
  fullBombs: boolean;
  brushPower: number;
  bombLevel: number;
  companions: CompanionKind[];
  passives: string[];
}
export function defaultTestOptions(): TestRunOptions {
  return { chapter: 1, checkpoint: 'start', bossPhase: 1, god: false, fullInk: false, fullBombs: false,
    brushPower: 1, bombLevel: 1, companions: [], passives: [] };
}

const river = {
  rope: ['断缆救舟', '一笔划过紫缆'], ferry: ['两岸引航', '停在光圈里'],
  riverSeal: ['封印救舟', '画圈封住锁芯'], pursuit: ['破网接应', '清掉追兵，靠近灯舟'],
};
const storm = {
  single: ['入阵引雷', '进入青线，变红后撤离'], fork: ['双线择雷', '选一侧引雷'],
  link: ['两柱相连', '一笔连起双柱'], relay: ['左右接雷', '先左后右，各引一次'],
  seal: ['画圈引雷', '圈住金芯，横移避雷'],
};
// 关卡调换波次后，练习仍指向同一艘船、同一道雷。
export const PRACTICE_MISSIONS = [
  [
    { id: 'RAID', title: '迎战吞桥兽', hint: '护送三位桥工' },
    { id: 'BRIDGE', title: '落笔成桥', hint: '连起断桥两岸' },
    { id: 'BRUSH', title: '运笔三式', hint: '斩锁、封弹、画桥' },
  ],
  STAGE2_ENCOUNTERS.flatMap((wave, i) => 'mission' in wave
    ? [{ id: waveCheckpoint(i * 2), title: river[wave.mission][0], hint: river[wave.mission][1] }] : []),
  STAGE3_ENCOUNTERS.flatMap((wave, i) => 'storm' in wave
    ? [{ id: waveCheckpoint(i * 2), title: storm[wave.storm][0], hint: storm[wave.storm][1] }] : []),
];

// 演武的两幅射路图与实战共用分路、夹角、光束宽度和连雷目标数。
import { deg } from '../core/math';
import type { WeaponColor } from '../types';

export const WEAPON_CYCLE: readonly WeaponColor[] = ['red', 'blue', 'purple'];
// 每级加厚中羽，新羽从外侧加入。原有射线保持原位，避免升级令准星落空。
export const RED_COUNT = [3, 3, 5, 5, 7, 7, 9, 11];
export const RED_ANGLES = [0, 5, 11, 19, 26, 32].map(deg);
export const WING_ANGLES = [.35, 4.2, 10.5, 13.5, 16.5, 20, 24, 28, 32, 36, 40].map(deg);
export const FOCUS_SPREAD = .62;
export const THUNDER_N = [1, 1, 2, 2, 3, 3, 4, 5];
export const BEAM_LOCK = .55;
export const beamRadius = (power: number) => 7 + power * 2.2;

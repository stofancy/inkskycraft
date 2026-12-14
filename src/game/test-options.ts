// 演武沿用关卡检查点和本局成长。招式 ID 与正式选牌共用。
import type { WeaponColor } from '../types';
import type { CompanionKind } from './companion';
import { TEST_CHECKPOINTS, waveCheckpoint } from '../stages/checkpoints';
import { STAGE1_ENCOUNTERS } from '../stages/stage1';
import { Chariot, Crane, Gunship } from '../stages/stage1_enemies';
import { LanternFox, ShieldKite, SwordShuttle } from '../stages/stage1_extra';
import { STAGE2_ENCOUNTERS } from '../stages/stage2';
import type { STAGE2_ENEMIES } from '../stages/stage2_enemies';
import { STAGE3_ENCOUNTERS } from '../stages/stage3';

export interface TestRunOptions {
  chapter: number;
  checkpoint: string;
  bossPhase: number;
  god: boolean;
  fullInk: boolean;
  fullBombs: boolean;
  paperDecoy?: boolean;
  reply?: import('./reply-drill').ReplyId;
  weapon: WeaponColor;
  power: number;
  missile: number;
  brushPower: number;
  bombLevel: number;
  companions: CompanionKind[];
  passives: string[];
}
export function defaultTestOptions(): TestRunOptions {
  return { chapter: 1, checkpoint: 'start', bossPhase: 1, god: false, fullInk: false, fullBombs: false,
    weapon: 'red', power: 1, missile: 0, brushPower: 1, bombLevel: 1, companions: [], passives: [] };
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

const mountainLeaders: Record<string, string> = {
  e_kite: '铜筝', e_turtle: '铜龟', e_inksnail: '墨蜗', e_arraydisc: '阵盘',
  e_sealbee: '印蜂', e_bellboat: '钟舟', e_bridgebreaker: '桥吊',
};
const riverLeaders: Record<keyof typeof STAGE2_ENEMIES, string> = {
  paperray: '纸鳐', rotor: '旋翼', lantern: '花灯', lampboat: '灯船', junk: '货船',
  taxcrab: '税蟹', netspider: '网蛛', mirrorfish: '镜鱼', umbrellaguest: '伞客',
  belleel: '铃鳗', moth: '飞蛾', tideshuttle: '潮梭',
};

// index 是去掉别名后的遭遇序号。直达时没有上一波留下的滚石、桥工或灯舟。
/** 失手时按关卡实际报出的检查点定位。第一幕的旧 E 编号不等于波次序号。 */
export function lossPractice(chapter: number, checkpoint: string, phase: number) {
  const entries = TEST_CHECKPOINTS[chapter];
  const point = entries?.find(p => p.id === checkpoint && !p.alias);
  if (!point) return;
  const bossPhase = Math.max(1, Math.min(point.phases ?? 1, phase));
  const options = { ...defaultTestOptions(), chapter, checkpoint, bossPhase };
  if (point.phases) return { options, name: point.label.split(' · ')[0] + ' 第' + bossPhase + '阶段' };
  if (checkpoint === 'RAID') return { options, name: '吞桥兽' };
  const waves = entries.filter(p => !p.alias && /^[WE]\d+$/.test(p.id));
  const name = practiceWaveName(chapter, waves.indexOf(point));
  if (name) return { options, name };
}

export function practiceWaveName(chapter: number, index: number): string {
  if (chapter === 1) {
    const wave = STAGE1_ENCOUNTERS[index];
    if (!wave) return '';
    const { formation, leader, main, escort } = wave;
    if (formation === 'gate') return '横斩双炮';
    if (formation === 'rank') return wave.chapter ? '斩断车轴' : '拦截车队';
    if (formation === 'relay') return '供墨双炮';
    if (formation === 'tow') return '三炮封路';
    if (formation === 'cross') return '双筝交错';
    if (formation === 'hoist') return '滚石破盾';
    if (formation === 'shield') return '盾翼关';
    if (leader === Gunship) return '供墨炮车';
    if (leader === ShieldKite) return main === SwordShuttle ? '盾翼剑梭' : '盾翼夹击';
    if (leader === LanternFox) return '灯狐齐射';
    if (leader === Chariot) return escort === Crane ? '纸鹤护车' : '战车横扫';
    return mountainLeaders[leader.sprite] + { fan: '扇阵', pincer: '夹击', sweep: '横扫' }[formation];
  }
  if (chapter === 2) {
    const wave = STAGE2_ENCOUNTERS[index];
    if (!wave) return '';
    if ('mission' in wave) return river[wave.mission][0];
    if ('fork' in wave) return { mouth: '分水口两岸', bend: '河湾网蛛', exit: '镜鱼守口' }[wave.fork];
    if ('haul' in wave) return { cast: '货船拦江', turn: '税蟹转弯', return: '网蛛回航', out: '灯船出弯' }[wave.haul];
    if ('chase' in wave && wave.prize) return { p: '金门火力', missile: '金门追踪弹', bomb: '金门泼墨' }[wave.prize];
    const head = riverLeaders[wave.leader ?? wave.main];
    if ('chase' in wave) return head + '追逐';
    if (wave.formation === 'lantern') return '莲灯借火';
    if (wave.leader === 'lantern') return wave.lock ? '双灯点名' : '双灯合围';
    if (wave.lock) return head + '伏击';
    return head + { shoal: '列阵', cross: '交错', bank: '守岸', wake: '追浪' }[wave.formation];
  }
  if (chapter === 3) {
    const wave = STAGE3_ENCOUNTERS[index];
    if (!wave) return '';
    if ('storm' in wave) return storm[wave.storm][0];
    return {
      pair: wave.leader.name === 'drum' ? '战鼓齐射' : '雷鳐蓄电',
      stairs: wave.wings[0].name === 'lancer' ? '云帆枪骑' : '云帆剑鹤',
      pincer: wave.leader.name === 'kite' ? '铜筝夹击' : '磁环吸弹',
      vanguard: '双炮重舰', pitch: '反弹金雷', bank: '金雷折返',
      wake: '云网左路', web: '云网右路', sail: '云网借风',
      coil: '磁环蓄弹', gate: '双炮让道', sunrise: '日轮初升', scales: '天秤金线',
      ray: '雷鳐锁定', sunset: '日轮西沉', drum: '击破战鼓',
    }[wave.formation];
  }
  return '';
}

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

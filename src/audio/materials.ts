// 音乐、配音与分层音效素材目录。全部采用相对路径以兼容 base: './' 部署。
import type { MusicId } from '../types';

export interface MusicSpec { file: string; rate: number; loop: boolean; score?: boolean }

export const MUSIC_FILES = { title: 'title', stage1: 'stage1', boss: 'boss' } as const;

/** score 曲目按需演奏原创曲谱，仅在曲谱加载失败时使用对应的流式音轨。 */
export const MUSIC_MAP: Record<MusicId, MusicSpec> = {
  title: { file: 'title', rate: 1.0, loop: true },
  stage1: { file: 'stage1', rate: 1.0, loop: true },
  stage2: { score: true, file: 'stage1', rate: 0.92, loop: true },
  stage3: { score: true, file: 'boss', rate: 0.95, loop: true },
  boss: { file: 'boss', rate: 1.0, loop: true },
  finalboss: { score: true, file: 'boss', rate: 1.04, loop: true },
  clear: { file: 'title', rate: 1.06, loop: false },
  gameover: { file: 'title', rate: 0.84, loop: false },
  ending: { file: 'title', rate: 1.0, loop: true },
};

export const VOICE_EVENTS: Record<string, string[]> = {
  'move:guard': ['xiaoman-guard'],
  'move:cut': ['xiaoman-cut'],
  'move:dash': ['xiaoman-dash'],
  'move:assist': ['xiaoman-assist'],
  'move:counter': ['xiaoman-counter'],
  'companion:chiyan': ['chiyan-attack', 'chiyan-hit'],
  'companion:laodun': ['laodun-shield', 'laodun-block'],
  'companion:moyuan': ['moyuan-bind', 'moyuan-hit'],
  'companion:suanpan': ['suanpan-supply', 'suanpan-buff'],
  'boss:tongque': ['tongque-intro'],
};

/** 核心旧目录音效（保留导出以兼容 audio-preview 工具）。 */
export const SFX_FILES = [
  'shot_red', 'shot_blue', 'shot_purple',
  'hit', 'hit_red', 'hit_blue', 'hit_purple', 'hit_armor',
  'explode_s', 'explode_m', 'explode_l', 'explode_boss',
  'item', 'bomb', 'graze', 'warning', 'slash', 'seal', 'menu_ok', 'menu_back',
] as const;

/** 扩展高保真采样（接入 public/audio/sfx/new/ 与 roll.ogg）。 */
export const EXTRA_SFX_URLS: Record<string, string> = {
  boss_phase: 'audio/sfx/new/boss_phase.ogg',
  boss_part: 'audio/sfx/new/boss_part.ogg',
  brush_start: 'audio/sfx/new/brush_start.ogg',
  brush_loop: 'audio/sfx/new/brush_loop.ogg',
  brush_release: 'audio/sfx/new/brush_release.ogg',
  bullet_time: 'audio/sfx/new/bullet_time.ogg',
  player_die: 'audio/sfx/new/player_die.ogg',
  extend: 'audio/sfx/new/extend.ogg',
  menu_move: 'audio/sfx/new/menu_move.ogg',
  powerup: 'audio/sfx/new/item_power.ogg',
  medal: 'audio/sfx/new/item_medal.ogg',
  item_bomb: 'audio/sfx/new/item_bomb.ogg',
  item_ink: 'audio/sfx/new/item_ink.ogg',
  bomb_red: 'audio/sfx/new/bomb_red.ogg',
  bomb_blue: 'audio/sfx/new/bomb_blue.ogg',
  bomb_purple: 'audio/sfx/new/bomb_purple.ogg',
  counter_success: 'audio/sfx/new/counter_success.ogg',
  counter_fail: 'audio/sfx/new/counter_fail.ogg',
  skill_unlock: 'audio/sfx/new/skill_unlock.ogg',
  weapon_change: 'audio/sfx/roll.ogg',
};

export interface MaterialItem { id: string; url: string; bus: 'music' | 'sfx' | 'voice' }

export const SFX_MATERIALS: MaterialItem[] = [
  ...SFX_FILES.map((id) => ({ id, url: `audio/sfx/${id}.ogg`, bus: 'sfx' as const })),
  ...Object.entries(EXTRA_SFX_URLS).map(([id, url]) => ({ id, url, bus: 'sfx' as const })),
  ...Object.values(VOICE_EVENTS).flat().map((id) => ({ id, url: `audio/voice/${id}.ogg`, bus: 'voice' as const })),
];

export const MUSIC_MATERIALS: MaterialItem[] = Object.values(MUSIC_FILES).map((id) => ({
  id: `music:${id}`,
  url: `audio/music/${id}.ogg`,
  bus: 'music' as const,
}));

export const MATERIALS: MaterialItem[] = [...MUSIC_MATERIALS, ...SFX_MATERIALS];

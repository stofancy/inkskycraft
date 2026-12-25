// 长曲在切换时流式播放，短音和角色语音共用解码缓存。
import type { MusicId, Sfx } from '../types';
import { SHOUTS, type ShoutId } from '../stages/shouts';

interface Track { name: string; bpm: number; loop: boolean; dawnInterlude?: boolean }
export const MUSIC_MAP: Record<MusicId, Track> = {
  title: { name: '墨空', bpm: 84, loop: true },
  stage1: { name: '晓山返笔', bpm: 116, loop: true },
  stage1b: { name: '晓山护航', bpm: 134, loop: true },
  'paper-sleep': { name: '画中沉睡', bpm: 60, loop: true, dawnInterlude: true },
  paper: { name: '破卷 · 纸龙巡检', bpm: 144, loop: true, dawnInterlude: true },
  'paper-hook': { name: '锁江 · 纸龙钩船', bpm: 150, loop: true, dawnInterlude: true },
  'paper-pillar': { name: '折山 · 纸龙甩柱', bpm: 156, loop: true, dawnInterlude: true },
  ashes: { name: '逆鳞 · 纸龙失控', bpm: 162.5, loop: true, dawnInterlude: true },
  raid: { name: '吞桥兽', bpm: 134, loop: true, dawnInterlude: true },
  race: { name: '百灯竞渡', bpm: 160, loop: false },
  stage2: { name: '灯河还名', bpm: 130, loop: true },
  stage3: { name: '云垣断律', bpm: 132, loop: true },
  stage4: { name: '天门航道', bpm: 138, loop: true },
  boss: { name: '挣门 · 铜雀', bpm: 140, loop: true },
  'boss-tongque-2': { name: '开屏 · 铜雀', bpm: 146, loop: true },
  'boss-tongque-3': { name: '折翼 · 铜雀', bpm: 152, loop: true },
  'boss-tongque-4': { name: '熔炉 · 铜雀', bpm: 162, loop: true },
  'boss-ta': { name: '探灯 · 锁名塔', bpm: 132, loop: true },
  'boss-ta-2': { name: '钩船 · 锁名塔', bpm: 138, loop: true },
  'boss-ta-3': { name: '转塔 · 锁名塔', bpm: 146, loop: true },
  'boss-ta-4': { name: '倒塔 · 锁名塔', bpm: 156, loop: true },
  'boss-shen': { name: '换珠 · 蜃', bpm: 138, loop: true },
  'boss-shen-2': { name: '海市 · 蜃', bpm: 144, loop: true },
  'boss-shen-3': { name: '合壳 · 蜃', bpm: 152, loop: true },
  'boss-shen-4': { name: '醒梦 · 蜃', bpm: 162, loop: true },
  // 雷公的落雷和抡锤按这几个速度对拍，换曲子要重量。
  'boss-leigong': { name: '试鼓 · 雷公', bpm: 138, loop: true },
  'boss-leigong-2': { name: '掷锤 · 雷公', bpm: 144, loop: true },
  'boss-leigong-3': { name: '连鼓 · 雷公', bpm: 152, loop: true },
  'boss-leigong-4': { name: '万雷 · 雷公', bpm: 160, loop: true },
  'boss-kun': { name: '破云 · 鲲', bpm: 132, loop: true },
  'boss-kun-2': { name: '负城 · 鲲', bpm: 138, loop: true },
  'boss-kun-3': { name: '吸海 · 鲲', bpm: 146, loop: true },
  'boss-kun-4': { name: '拔钉 · 鲲', bpm: 158, loop: true },
  'boss-peng': { name: '鹏展巨翼', bpm: 162, loop: true },
  'boss-peng-2': { name: '鹏翼遮日', bpm: 162, loop: true },
  finalboss: { name: '鹏断律', bpm: 162, loop: true },
  clear: { name: '归舟', bpm: 126, loop: false },
  gameover: { name: '失约', bpm: 96, loop: false },
  ending: { name: '山河旧约', bpm: 93, loop: true },
};

export const VOICE_EVENTS: Record<string, string[]> = {
  'line:bridge': ['xiaoman-bridge'],
  'line:cross': ['xiaoman-cross'],
  'line:clear': ['xiaoman-clear'],
  'line:return': ['xiaoman-return'],
  'line:tow': ['worker-tow'],
  'move:guard': ['xiaoman-guard', 'hey'],
  'move:cut': ['xiaoman-cut', 'hey'],
  'move:dash': ['xiaoman-dash', 'hey'],
  'move:assist': ['xiaoman-assist'],
  'move:counter': ['xiaoman-counter', 'hey'],
  'companion:chiyan': ['chiyan-attack', 'chiyan-hit'],
  'companion:laodun': ['laodun-shield', 'laodun-block'],
  'companion:moyuan': ['moyuan-bind'],
  'companion:suanpan': ['suanpan-supply', 'suanpan-buff'],
  // 三色大招。最后一个「敕」是开火的口令，每次都要喊到，不能拿短的顶替。
  'shout:ult-red': ['ult-red'], 'shout:ult-blue': ['ult-blue'], 'shout:ult-purple': ['ult-purple'],
  'shout:cannon-red': ['cannon-red'],
  'shout:cannon-blue': ['cannon-blue'],
  'shout:cannon-purple': ['cannon-purple'],
  'shout:deathbomb': ['deathbomb'],
  'grunt:xiaoman-hey': ['hey', 'laugh'], 'grunt:xiaoman-huh': ['huh'], 'grunt:xiaoman-hm': ['hm'],
  'grunt:chiyan-hey': ['grunt-chiyan-hey'], 'grunt:chiyan-hm': ['grunt-chiyan-hm'],
  'grunt:laodun-hey': ['grunt-laodun-hey'], 'grunt:laodun-huh': ['grunt-laodun-huh'], 'grunt:laodun-hm': ['grunt-laodun-hm'],
  'grunt:moyuan-hey': ['grunt-moyuan-hey'], 'grunt:moyuan-huh': ['grunt-moyuan-huh'], 'grunt:moyuan-hm': ['grunt-moyuan-hm'],
  'grunt:suanpan-hey': ['grunt-suanpan-hey'], 'grunt:suanpan-huh': ['grunt-suanpan-huh'],
  'grunt:zhangmen-hey': ['grunt-zhangmen-hey'], 'grunt:zhangmen-hm': ['grunt-zhangmen-hm'],
  'grunt:gongtou-hey': ['grunt-gongtou-hey'],
  ...Object.fromEntries((Object.keys(SHOUTS) as ShoutId[]).map(id => [`shout:${id}`, [id]])),
};

export const TAKES = {
  shot_red: 4, shot_blue: 4, shot_purple: 4, missile: 3, hit: 4, hit_blue: 4, hit_purple: 4, hit_armor: 4, ricochet: 4,
  salvo: 2, fracture: 2, bronze: 2, hinge: 2, pearl: 2, surf: 2, thunder_drum: 2, wingbeat: 2, lion: 2, jaws: 1,
  explode_s: 4, explode_m: 3, explode_l: 3, explode_boss: 1, slash: 3, graze: 3, item: 3,
  brush_start: 2, brush_release: 2, brush_loop: 1, menu_move: 2, menu_ok: 1, menu_back: 1,
  lamp: 3, festival: 3,
  guard: 1, counter: 1, assist: 1, decoy: 1,
  bridge_break: 1, paper_swift: 1, cloud_tow: 1, boat_free: 1, light_street: 1,
  join_wings: 1, return_names: 1, bind_sky: 1,
  mantra_start: 1, mantra_hit: 5, mantra_finale: 1, bomb_red: 1, bomb_blue: 1, bomb_purple: 1,
  paper_roar: 1, paper_stream: 1, paper_fold: 1, paper_gift: 1,
  paper_wind: 1, paper_open: 2, paper_grab: 1, paper_hook: 1, paper_cut: 2, paper_stamp: 1, paper_burn: 1, paper_turn2: 1, paper_turn3: 1, paper_turn4: 1, paper_calm: 1, paper_chase: 1, paper_wake: 1,
  leigong_turn2: 1, leigong_turn3: 1, leigong_turn4: 1, leigong_calm: 1, tongque_turn2: 1, tongque_turn3: 1, tongque_turn4: 1, tongque_calm: 1, ta_turn2: 1, ta_turn3: 1, ta_turn4: 1, ta_calm: 1, shen_turn2: 1, shen_turn3: 1, shen_turn4: 1, shen_calm: 1, kun_turn2: 1, kun_turn3: 1, kun_turn4: 1, kun_calm: 1,
  metamorph_dive: 1, metamorph_wings: 1, ending_oars: 1,
  // 首领与战斗
  thunder: 3, thunder_strike: 1, quake: 1, phoenix: 1, dragon: 1, thunder_charge: 1, cannon: 2, fire_breath: 2, fire_burst: 2, cry_sparrow: 2, cry_shen: 2, cry_leigong: 2, cry_kun: 2,
  cry_peng: 2, bell_toll: 1, chain_shoot: 2, arrows: 2, gale: 2, wave: 2, heavy_swing: 2, metal_slam: 2, suction: 1, collapse: 2,
  water: 2, roar: 1, plank: 1, rush: 1, roll: 1, seal: 1, warning: 1, safe: 3, counter_success: 1,
  counter_fail: 1, boss_break: 2, stage_clear: 1, rescue_slow: 1, skill_get: 1, bomb_get: 1, bomb: 1, extend: 1, laser_charge: 2, laser_fire: 2, bullet_time: 1, medal: 3,
} as const;

export type Clip = keyof typeof TAKES;
// 同一个出招事件可以同时带动作声和配音。只给有独立拟音的事件登记实录。
export type Effect = Exclude<Sfx, `move:${string}` | `companion:${string}` | `boss:${string}` | `line:${string}` | `shout:${string}` | `grunt:${string}`>
  | 'move:dash' | 'move:cut' | 'move:guard' | 'move:counter' | 'move:assist' | 'move:deathbomb' | 'move:paper_decoy'
  | 'boss:cloud_tow' | 'boss:boat_free' | 'boss:light_street' | 'boss:bridge_break' | 'boss:bridge_splash'
  | `boss:${'leigong' | 'tongque' | 'ta' | 'shen' | 'kun'}_${'turn2' | 'turn3' | 'turn4' | 'calm'}`
  | 'boss:join_wings' | 'boss:return_names' | 'boss:bind_sky'
  | 'boss:bronze' | 'boss:hinge' | 'boss:pearl' | 'boss:surf'
  | 'boss:thunder_strike' | 'boss:quake' | 'boss:thunder_charge' | 'boss:fire_breath' | 'boss:fire_burst' | 'boss:cry_sparrow' | 'boss:cry_shen' | 'boss:cry_leigong' | 'boss:cry_kun' | 'boss:cry_peng'
  | 'boss:bell_toll' | 'boss:chain_shoot' | 'boss:arrows' | 'boss:gale' | 'boss:wave' | 'boss:heavy_swing' | 'boss:metal_slam' | 'boss:suction' | 'boss:collapse'
  | 'boss:lion' | 'boss:drum' | 'boss:wingbeat' | 'boss:inhale' | 'boss:jaws'
  | `boss:${Extract<Clip, `paper_${string}`>}`;
export const EFFECTS: Record<Effect, Clip> = {
  shot_red: 'shot_red', shot_blue: 'shot_blue', shot_purple: 'shot_purple', missile: 'missile',
  hit: 'hit', hit_red: 'hit', hit_blue: 'hit_blue', hit_purple: 'hit_purple', hit_armor: 'hit_armor', hit_weak: 'paper_cut',
  explode_s: 'explode_s', explode_m: 'explode_m', explode_l: 'explode_l', explode_boss: 'explode_boss',
  graze: 'graze', item: 'item', item_bomb: 'bomb_get', item_ink: 'water', medal: 'medal',
  powerup: 'extend', weapon_change: 'slash',
  'move:dash': 'graze', 'move:cut': 'slash', 'move:deathbomb': 'rescue_slow',
  'move:guard': 'guard', 'move:counter': 'counter', 'move:assist': 'assist', 'move:paper_decoy': 'decoy',
  mantra_start: 'mantra_start', mantra_hit: 'mantra_hit', mantra_finale: 'mantra_finale',
  mantra_swell: 'metamorph_dive', mantra_drop: 'water', mantra_metal: 'ricochet', mantra_thunder: 'thunder',
  mantra_phoenix: 'phoenix', mantra_dragon: 'dragon', mantra_storm: 'thunder_strike',
  bomb: 'bomb', bomb_red: 'bomb_red', bomb_blue: 'bomb_blue', bomb_purple: 'bomb_purple',
  'boss:paper_roar': 'paper_roar', 'boss:paper_stream': 'paper_stream',
  'boss:paper_fold': 'paper_fold', 'boss:paper_gift': 'paper_gift',
  'boss:paper_wind': 'paper_wind', 'boss:paper_open': 'paper_open', 'boss:paper_grab': 'paper_grab',
  'boss:paper_hook': 'paper_hook', 'boss:paper_cut': 'paper_cut', 'boss:paper_stamp': 'paper_stamp',
  'boss:paper_burn': 'paper_burn', 'boss:paper_turn2': 'paper_turn2', 'boss:paper_turn3': 'paper_turn3', 'boss:paper_turn4': 'paper_turn4', 'boss:paper_calm': 'paper_calm', 'boss:paper_chase': 'paper_chase', 'boss:paper_wake': 'paper_wake',
  'boss:leigong_turn2': 'leigong_turn2', 'boss:leigong_turn3': 'leigong_turn3', 'boss:leigong_turn4': 'leigong_turn4', 'boss:leigong_calm': 'leigong_calm',
  'boss:tongque_turn2': 'tongque_turn2', 'boss:tongque_turn3': 'tongque_turn3', 'boss:tongque_turn4': 'tongque_turn4', 'boss:tongque_calm': 'tongque_calm',
  'boss:ta_turn2': 'ta_turn2', 'boss:ta_turn3': 'ta_turn3', 'boss:ta_turn4': 'ta_turn4', 'boss:ta_calm': 'ta_calm',
  'boss:shen_turn2': 'shen_turn2', 'boss:shen_turn3': 'shen_turn3', 'boss:shen_turn4': 'shen_turn4', 'boss:shen_calm': 'shen_calm',
  'boss:kun_turn2': 'kun_turn2', 'boss:kun_turn3': 'kun_turn3', 'boss:kun_turn4': 'kun_turn4', 'boss:kun_calm': 'kun_calm',
  'boss:paper_swift': 'paper_swift', 'boss:cloud_tow': 'cloud_tow',
  'boss:boat_free': 'boat_free', 'boss:light_street': 'light_street',
  'boss:bridge_break': 'bridge_break', 'boss:bridge_splash': 'water',
  'boss:join_wings': 'join_wings', 'boss:return_names': 'return_names', 'boss:bind_sky': 'bind_sky',
  'boss:bronze': 'bronze', 'boss:hinge': 'hinge', 'boss:pearl': 'pearl', 'boss:surf': 'surf',
  'boss:thunder_strike': 'thunder_strike', 'boss:quake': 'quake', 'boss:thunder_charge': 'thunder_charge', 'boss:fire_breath': 'fire_breath', 'boss:fire_burst': 'fire_burst', 'boss:cry_sparrow': 'cry_sparrow', 'boss:cry_shen': 'cry_shen', 'boss:cry_leigong': 'cry_leigong',
  'boss:cry_kun': 'cry_kun', 'boss:cry_peng': 'cry_peng', 'boss:bell_toll': 'bell_toll', 'boss:chain_shoot': 'chain_shoot', 'boss:arrows': 'arrows', 'boss:gale': 'gale',
  'boss:wave': 'wave', 'boss:heavy_swing': 'heavy_swing', 'boss:metal_slam': 'metal_slam', 'boss:suction': 'suction', 'boss:collapse': 'collapse',
  'boss:lion': 'lion', 'boss:drum': 'thunder_drum', 'boss:wingbeat': 'wingbeat', 'boss:inhale': 'suction', 'boss:jaws': 'jaws',
  brush_start: 'brush_start', brush_release: 'brush_release', bullet_time: 'bullet_time',
  slash: 'slash', seal: 'seal', roar: 'roar', ricochet: 'ricochet', rush: 'rush', roll: 'roll',
  lamp: 'lamp', festival: 'festival',
  metamorph_dive: 'metamorph_dive', metamorph_wings: 'metamorph_wings', ending_oars: 'ending_oars',
  plank: 'plank', safe: 'safe', counter_success: 'counter_success', counter_fail: 'counter_fail',
  skill_unlock: 'skill_get', player_die: 'explode_l', extend: 'extend', warning: 'warning',
  menu_move: 'menu_move', menu_ok: 'menu_ok', menu_back: 'menu_back',
  enemy_shot: 'salvo', enemy_shot_big: 'cannon', laser_charge: 'laser_charge',
  laser_fire: 'laser_fire', thunder: 'thunder', boss_phase: 'boss_break', boss_part: 'fracture',
  stage_clear: 'stage_clear',
};

/** 战场上一直在的风和水。配乐一换就知道飞到了哪里，环境声跟着换。没写的场合不放。 */
export type Place = 'amb_mountain' | 'amb_river' | 'amb_lantern' | 'amb_sea' | 'amb_storm' | 'amb_cloud' | 'amb_heights'
  | 'amb_bridge' | 'amb_court' | 'amb_tower' | 'amb_abyss';
export const AMBIENCE: Partial<Record<MusicId, Place>> = {
  title: 'amb_mountain', stage1: 'amb_mountain', stage1b: 'amb_mountain', raid: 'amb_bridge', 'paper-sleep': 'amb_mountain', paper: 'amb_mountain', 'paper-hook': 'amb_mountain', 'paper-pillar': 'amb_mountain', ashes: 'amb_mountain',
  boss: 'amb_court', 'boss-tongque-2': 'amb_court', 'boss-tongque-3': 'amb_court', 'boss-tongque-4': 'amb_court',
  'boss-ta': 'amb_tower', 'boss-ta-2': 'amb_tower', 'boss-ta-3': 'amb_tower', 'boss-ta-4': 'amb_tower',
  stage2: 'amb_river', ending: 'amb_river',
  race: 'amb_lantern',
  'boss-shen': 'amb_sea', 'boss-shen-2': 'amb_sea', 'boss-shen-3': 'amb_sea', 'boss-shen-4': 'amb_sea',
  stage3: 'amb_cloud', stage4: 'amb_cloud',
  'boss-leigong': 'amb_storm', 'boss-leigong-2': 'amb_storm', 'boss-leigong-3': 'amb_storm', 'boss-leigong-4': 'amb_storm',
  'boss-kun': 'amb_abyss', 'boss-kun-2': 'amb_abyss', 'boss-kun-3': 'amb_abyss', 'boss-kun-4': 'amb_abyss',
  'boss-peng': 'amb_heights', 'boss-peng-2': 'amb_heights', finalboss: 'amb_heights',
};

export const MUSIC_IDS = Object.keys(MUSIC_MAP) as MusicId[];
export const SFX_IDS = Object.keys(EFFECTS) as Effect[];
export const MUSIC_MATERIALS = MUSIC_IDS.map(id => ({
  id: `music:${id}`, url: `audio/music/${id}.ogg`, bus: 'music' as const,
}));
// 加载和播放共用录音名。连射、命中每帧都可能来请求，避免每次重新拼字符串。
export const TAKE_IDS = Object.fromEntries(Object.entries(TAKES).map(([key, count]) =>
  [key, Array.from({ length: count }, (_, i) => `${key}_${i + 1}`)])) as Record<Clip, string[]>;
export const SFX_MATERIALS = [
  ...[...Object.values(TAKE_IDS).flat(), ...new Set(Object.values(AMBIENCE))].map(id => ({ id, url: `audio/sfx/organic/${id}.ogg`, bus: 'sfx' as const })),
  ...[...new Set(Object.values(VOICE_EVENTS).flat())].map(id => ({ id, url: `audio/voice/${id}.ogg`, bus: 'voice' as const })),
];

/** 音效下载的先后：3 是开头就要用的，2 是一开打就要用的，1 是每种声音的第一声，0 和 -1 是轮换录音和尾声。 */
export function soundRank(id: string): number {
  if (/^(menu_|xiaoman-bridge|bridge_break_|water_1)/.test(id)) return 3;
  if (/^(xiaoman-(cross|clear|return)|plank_|safe_|counter_fail_|laser_|roar_|brush_)/.test(id)) return 2;
  if (/^(grunt-|hey$|huh$|hm$|laugh$)/.test(id)) return 2;
  // 连射时先备好三色、命中和击破的第一声，再补齐轮换录音。
  if (/^(shot_\w+|hit|hit_\w+|explode_[sml])_1$/.test(id) || id === 'paper_cut_2' || id === 'missile_1') return 2;
  if (id.startsWith('mantra_hit_')) return 1; // 五个落字按顺序连用。
  if (/^(ending_oars|cloud_tow|paper_swift|boat_free|light_street|join_wings|return_names|bind_sky)_/.test(id)) return -1;
  return id.endsWith('_1') ? 1 : 0;
}

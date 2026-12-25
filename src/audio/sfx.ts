import type { Clip, Effect } from './materials';

interface Cue {
  /** 同类事件共用一个节流时钟。 */
  group?: string;
  gap: number;
  /** 成串拾取等只响第一声，等请求停下后才能再次触发。 */
  rest?: number;
  /** 多份录音响度不同的动作，按实际播到的 take 调整。 */
  gain: number | number[];
  foreground?: boolean;
  /** 该盖过人声的一下：喊话时别的动作声都退后，它照原样响。 */
  over?: boolean;
  focus?: [hold: number, depth: number, source?: 'spell'];
  trim?: [offset: number, hold: number];
}

const pickups = { group: 'pickup', gap: .38, rest: .22, gain: .48 };
const release: Cue = { group: 'bomb', gap: .6, gain: .63, foreground: true, focus: [1.32, .32, 'spell'] };
// 一笔收卷与普通封印共用节流，避免圈住核心时再敲一次锣。
const finale: Cue = { group: 'seal', gap: .24, gain: .81, foreground: true, focus: [.83, .38] };
// 失控时十余节纸身接连脱落，保留大破和每一字的起音，纸屑只作远景。
const cinders: Cue = { gap:.49, gain:.21 };
const burningUnderSpell: Cue = { gap: 2.8, gain: .36, foreground: true, focus: [2.23, .46, 'spell'] };
const hit: Cue = { group: 'hit', gap: .17, gain: 1.77 };
const cues: Record<Clip, Cue> = {
  // 红羽跟齐射，水束和雷弧每两次脉冲接一段。持续开火与命中都只按实际发声计时。
  shot_red: { gap: .083, gain: .5 },
  shot_blue: { gap: .23, gain: .73 },
  shot_purple: { gap: .2, gain: .58 },
  // 两翼追踪矢共用一次掠风，跟着实际齐射出声。
  missile: { gap: .7, gain: .8 },
  hit, hit_blue: hit, hit_purple: hit,
  hit_armor: { gap: .26, gain: 1.5 },
  // 常规齐射退到中景。部件断裂、槌落和鲸口闭合，跟随实际出手，保持清晰的起音。
  salvo: { gap: .47, gain: .29 },
  fracture: { gap: .4, gain: .52, foreground: true, focus: [.32, .62] },
  bronze: { gap: .32, gain: .72, foreground: true },
  hinge: { gap: .51, gain: .8, foreground: true },
  pearl: { gap: .37, gain: .69, foreground: true },
  surf: { gap: .36, gain: .62, foreground: true },
  thunder_drum: { gap: .41, gain: .78, foreground: true, focus: [.37, .54] },
  lion: { gap: .45, gain: .74, foreground: true },
  wingbeat: { gap: .35, gain: .77, foreground: true },
  // 首领的嗓子：一次只叫一声，叫的时候别的声音让一让。
  cry_sparrow: { gap: 1.4, gain: .62, foreground: true, focus: [.7, .55] },
  cry_shen: { gap: 1.7, gain: .7, foreground: true, focus: [.8, .55] },
  cry_leigong: { gap: 1.6, gain: .72, foreground: true, focus: [.8, .52] },
  cry_kun: { gap: 2.2, gain: .78, foreground: true, focus: [1, .55] },
  cry_peng: { gap: 1.7, gain: .7, foreground: true, focus: [.9, .52] },
  fire_breath: { gap: 1.8, gain: .86, foreground: true, focus: [1.5, .46] },
  fire_burst: { gap: .6, gain: .7, foreground: true },
  thunder: { gap: .4, gain: .74, foreground: true },
  thunder_strike: { gap: .8, gain: 1.25, foreground: true, over: true },
  quake: { gap: 1.4, gain: .8, foreground: true, over: true },
  phoenix: { gap: 1.2, gain: 1.2, foreground: true, over: true },
  dragon: { gap: 1.2, gain: 1.1, foreground: true, over: true },
  thunder_charge: { gap: 1.2, gain: .66, foreground: true },
  cannon: { gap: .34, gain: .6, foreground: true },
  bell_toll: { gap: 2, gain: .8, foreground: true, focus: [.9, .5] },
  chain_shoot: { gap: .4, gain: .74, foreground: true, focus: [.3, .6] },
  arrows: { gap: .3, gain: .42 },
  gale: { gap: .8, gain: .6, foreground: true },
  wave: { gap: .7, gain: .7, foreground: true },
  heavy_swing: { gap: .24, gain: .7, foreground: true },
  metal_slam: { gap: .3, gain: .8, foreground: true, focus: [.35, .58] },
  suction: { gap: .8, gain: .62, foreground: true },
  collapse: { gap: .6, gain: .74, foreground: true, focus: [.5, .56] },
  jaws: { gap: .8, gain: .74, foreground: true, focus: [.33, .57] },
  explode_s: { gap: .16, gain: .6 },
  explode_m: { gap: .24, gain: .78 },
  explode_l: { gap: .4, gain: .86, foreground: true, focus: [.4, .6] },
  explode_boss: { gap: .8, gain: .82, foreground: true, focus: [.62, .43] },
  brush_start: { gap: .12, gain: .47, foreground: true },
  brush_release: { gap: .13, gain: .49, foreground: true },
  brush_loop: { gap: 0, gain: .38, foreground: true },
  bullet_time: { gap: .72, gain: .38 },
  slash: { gap: .2, gain: .61, foreground: true },
  roll: { gap: .08, gain: .76, foreground: true },
  seal: { gap: .24, gain: .81, foreground: true, focus: [.4, .44] },
  join_wings: finale, return_names: finale, bind_sky: finale,
  guard: { gap: .22, gain: .71, foreground: true },
  counter: { gap: .25, gain: .64, foreground: true },
  assist: { gap: .5, gain: .73, foreground: true, focus: [.28, .64] },
  decoy: { gap: .65, gain: .91, foreground: true, focus: [.63, .32] },
  warning: { gap: .7, gain: .8, foreground: true, focus: [.75, .32] },
  bomb: { gap: .6, gain: .79, foreground: true, focus: [.65, .28] },
  bomb_red: release, bomb_blue: release, bomb_purple: release,
  // 收掉起笔的鼓尾。第二笔录音偏轻，末字居中且和扫弦同拍，留出旋律的位置。
  mantra_start: { gap: .6, gain: .4, foreground: true, focus: [1.17, .34, 'spell'], trim: [0, .19] },
  mantra_hit: { gap: .075, gain: [.52, .64, .63, .66, .48], foreground: true },
  mantra_finale: { gap: .6, gain: .54, foreground: true },
  paper_roar: { gap: 1.7, gain: .98, foreground: true, focus: [1.32, .47] },
  paper_stream: { gap: 1.4, gain: .91, foreground: true, focus: [1.17, .52] },
  paper_fold: { gap: .52, gain: .83, foreground: true, focus: [.5, .48] },
  paper_gift: { gap: 1.7, gain: .98, foreground: true, focus: [1.27, .56] },
  paper_wind: { gap: .62, gain: .68, foreground: true },
  paper_open: { gap: .55, gain: .72, foreground: true },
  paper_grab: { gap: .38, gain: .75, foreground: true, focus: [.24, .58] },
  paper_hook: { gap: .6, gain: .81, foreground: true, focus: [.47, .46] },
  paper_cut: { group: 'boss:paper_cut', gap: .18, gain: .83, foreground: true, focus: [.25, .57] },
  paper_swift: { group: 'boss:paper_swift', gap: .62, gain: .97, foreground: true, focus: [.4, .43] },
  bridge_break: { gap: .8, gain: .87, foreground: true },
  cloud_tow: { gap: .71, gain: .76, foreground: true, focus: [.35, .55] },
  boat_free: { group: 'boss:boat_free', gap: .52, gain: .87, foreground: true, focus: [.54, .47] },
  light_street: { gap: .63, gain: .83, foreground: true, focus: [.6, .48] },
  paper_stamp: { gap: .52, gain: .76, foreground: true, focus: [.37, .47] },
  // 三次换段的过门、认出人时的收尾，抢珠时的急急风。它们接着配乐走，不压低乐队。
  paper_turn2: { gap: 1.5, gain: .9, foreground: true },
  paper_turn3: { gap: 1.5, gain: .9, foreground: true },
  paper_turn4: { gap: 1.5, gain: .9, foreground: true },
  paper_calm: { gap: 3, gain: .9, foreground: true },
  leigong_turn2: { gap: 1.5, gain: .9, foreground: true },
  leigong_turn3: { gap: 1.5, gain: .9, foreground: true },
  leigong_turn4: { gap: 1.5, gain: .9, foreground: true },
  leigong_calm: { gap: 3, gain: .9, foreground: true },
  tongque_turn2: { gap: 1.5, gain: .9, foreground: true },
  tongque_turn3: { gap: 1.5, gain: .9, foreground: true },
  tongque_turn4: { gap: 1.5, gain: .9, foreground: true },
  tongque_calm: { gap: 3, gain: .9, foreground: true },
  ta_turn2: { gap: 1.5, gain: .9, foreground: true },
  ta_turn3: { gap: 1.5, gain: .9, foreground: true },
  ta_turn4: { gap: 1.5, gain: .9, foreground: true },
  ta_calm: { gap: 3, gain: .9, foreground: true },
  shen_turn2: { gap: 1.5, gain: .9, foreground: true },
  shen_turn3: { gap: 1.5, gain: .9, foreground: true },
  shen_turn4: { gap: 1.5, gain: .9, foreground: true },
  shen_calm: { gap: 3, gain: .9, foreground: true },
  kun_turn2: { gap: 1.5, gain: .9, foreground: true },
  kun_turn3: { gap: 1.5, gain: .9, foreground: true },
  kun_turn4: { gap: 1.5, gain: .9, foreground: true },
  kun_calm: { gap: 3, gain: .9, foreground: true },
  paper_chase: { gap: 3, gain: .74, foreground: true },
  // 点上眼睛后的最后两声心跳，第二声就是龙吼。
  paper_wake: { gap: 3, gain: .86, foreground: true },
  // 焚身的纸声从尾烧到额印，留出小龙出印的扫弦。
  paper_burn: { gap: 2.8, gain: .79, foreground: true, focus: [2.23, .46] },
  graze: { gap: .36, rest: .19, gain: .54 },
  medal: { ...pickups, gain: .32 }, item: pickups, water: pickups,
  counter_success: { gap: .44, gain: .62, foreground: true, focus: [.23, .58] },
  counter_fail: { gap: .45, gain: .59, foreground: true, focus: [.25, .47] },
  extend: { gap: .55, gain: .6, foreground: true },
  boss_break: { gap: .7, gain: .7, foreground: true },
  stage_clear: { gap: 1, gain: .62, foreground: true },
  rescue_slow: { gap: .4, gain: .81, foreground: true },
  skill_get: { gap: .55, gain: .6, foreground: true },
  bomb_get: { ...pickups, gain: .55 },
  roar: { gap: 1, gain: .83, foreground: true, focus: [.58, .5] },
  ricochet: { gap: .26, rest: .16, gain: .48, foreground: true },
  rush: { gap: .7, gain: .82, foreground: true, focus: [.36, .48] },
  lamp: { gap: .105, gain: .34, foreground: true }, festival: { gap: .8, gain: .54, foreground: true },
  metamorph_dive: { gap: 1, gain: .72, foreground: true, focus: [.66, .56] },
  metamorph_wings: { gap: 1, gain: .82, foreground: true, focus: [1, .46] },
  ending_oars: { gap: 4.7, gain: .42 },
  safe: { gap: .22, gain: .86, foreground: true, focus: [.32, .44] },
  plank: { gap: .32, gain: .79, foreground: true, focus: [.32, .5] },
  menu_move: { gap: .085, gain: .37, foreground: true },
  menu_ok: { gap: .12, gain: .57, foreground: true },
  menu_back: { gap: .12, gain: .51, foreground: true },
  laser_charge: { gap: .5, gain: .62, foreground: true, focus: [.32, .5] },
  laser_fire: { gap: .4, gain: .62, foreground: true, focus: [.45, .62] },
};

// 共享录音也需区分危险预警与背景动作，避免敌方的密集攻击压掉玩家反馈。
const overrides: Partial<Record<Effect, Cue>> = {
  // 露金时每隔一段才撕一次纸，真正断索时仍让给前景声。
  hit_weak: { group: 'hit_weak', gap: .65, gain: 1.19 },
  'boss:bridge_splash': { group: 'boss:bridge_splash', gap: .55, gain: .98, foreground: true },
  // 落字与拾取、挡弹共用音源，不能互相吞掉提示。
  mantra_swell: { group: 'mantra_swell', gap: .6, gain: .3, foreground: true, focus: [1.17, .34, 'spell'], trim: [0, .32] },
  mantra_drop: { group: 'mantra_drop', gap: .15, gain: .39, foreground: true, trim: [0, .23] },
  mantra_metal: { group: 'mantra_metal', gap: .15, gain: .34, foreground: true },
  mantra_thunder: { group: 'mantra_thunder', gap: .6, gain: .36, foreground: true },
  weapon_change: { gap: .2, gain: .39, foreground: true },
  powerup: { group: 'powerup', gap: .75, gain: .45, foreground: true },
  // 破招以筝扫弦接住爆裂声，危险预警的长锣仍能独立起音。
  boss_phase: { group: 'boss_phase', gap: .7, gain: .65, foreground: true, focus: [.38, .46] },
  enemy_shot: { group: 'enemy', gap: .54, gain: .15 },
  'move:dash': { group: 'move:dash', gap: .23, gain: 1, foreground: true },
  // 决死最短只有 400 毫秒。越过预警的鼓点直接敲锣，收短余响给泼墨或坠机。
  'move:deathbomb': { group: 'move:deathbomb', gap: .4, gain: .81, foreground: true, over: true, focus: [.32, .25] },
  player_die: { group: 'death', gap: .55, gain: .88, foreground: true, focus: [.73, .29] },
  thunder: { group: 'thunder', gap: .46, gain: .8, foreground: true },
};

// 同一动作保留结果音。光束蓄力仍须独立预警。
const cutOutcomes: Effect[] = ['boss:paper_cut', 'boss:paper_swift', 'boss:boat_free'];
export const yieldTo: Partial<Record<Effect, Effect[]>> = {
  brush_release: ['plank', 'festival', 'seal', ...cutOutcomes],
  slash: ['seal', ...cutOutcomes],
  hit_weak: cutOutcomes,
  'move:cut': cutOutcomes,
  counter_success: ['seal', 'boss:boat_free'],
  laser_fire: ['thunder'],
};

/** 蓄力录音从开头到最响处的秒数。换录音要重量一遍。 */
export const SWELL: Partial<Record<Clip, number>> = { suction: 1, laser_charge: .82, thunder_charge: 1 };

export class SoundDirector {
  private heard = new Map<string, number>();
  private requested = new Map<string, number>();

  cue(id: Effect, key: Clip, now: number): Cue | undefined {
    const spec = key === 'explode_s' && now - (this.heard.get('paper_burn') ?? -Infinity) < 4.3 ? cinders
      : key === 'paper_burn' && now - Math.max(this.heard.get('mantra_start') ?? -Infinity,
        this.heard.get('mantra_swell') ?? -Infinity) < 1.7 ? burningUnderSpell
      : overrides[id] ?? cues[key];
    const group = spec.group ?? key;
    if (spec.rest) {
      const last = this.requested.get(group) ?? -Infinity;
      this.requested.set(group, now);
      if (now - last < spec.rest) return;
    }
    if (now - (this.heard.get(group) ?? -Infinity) < spec.gap) return;
    if (yieldTo[id]?.some(other => now - (this.heard.get(other) ?? -Infinity) < .09)) return;
    this.heard.set(group, now);
    return spec;
  }
}

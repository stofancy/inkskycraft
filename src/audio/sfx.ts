import type { Clip, Effect } from './materials';

interface Cue {
  /** 同类事件共用一个节流时钟。 */
  group?: string;
  gap: number;
  /** 连射或成串的撞击，等声音断开一段时间后才能再次触发。 */
  rest?: number;
  gain: number;
  foreground?: boolean;
  focus?: [hold: number, depth: number];
}

const shot = { gap: .28, rest: .32, gain: .55 };
const impact = { gap: .27, rest: .19, gain: .66 };
const pickups = { group: 'pickup', gap: .38, rest: .22, gain: .48 };
const cues: Record<Clip, Cue> = {
  shot_red: shot, shot_blue: shot, shot_purple: shot,
  hit: impact, hit_armor: impact,
  explode_s: { gap: .18, gain: .38 },
  explode_m: { gap: .21, gain: .51 },
  explode_l: { gap: .32, gain: .62 },
  explode_boss: { gap: .8, gain: .82, foreground: true, focus: [.62, .43] },
  brush_start: { gap: .12, gain: .47, foreground: true },
  brush_release: { gap: .13, gain: .49, foreground: true },
  brush_loop: { gap: 0, gain: .38, foreground: true },
  bullet_time: { gap: .72, gain: .38 },
  slash: { gap: .2, gain: .61, foreground: true },
  seal: { gap: .24, gain: .81, foreground: true, focus: [.4, .44] },
  warning: { gap: .7, gain: .8, foreground: true, focus: [.75, .32] },
  bomb: { gap: .6, gain: .79, foreground: true, focus: [.65, .28] },
  graze: { gap: .36, rest: .19, gain: .54 },
  medal: { ...pickups, gain: .32 }, item: pickups, water: pickups,
  counter_success: { gap: .44, gain: .62, foreground: true, focus: [.23, .58] },
  counter_fail: { gap: .45, gain: .59, foreground: true, focus: [.25, .47] },
  extend: { gap: .55, gain: .6, foreground: true },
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
  laser_charge: { gap: .42, gain: .83, foreground: true, focus: [.32, .5] },
  laser_fire: { gap: .27, gain: .65, foreground: true },
};

// 共享录音也需区分危险预警与背景动作，避免敌方的密集攻击压掉玩家反馈。
const overrides: Partial<Record<Effect, Cue>> = {
  powerup: { group: 'powerup', gap: .75, gain: .45, foreground: true },
  enemy_shot: { group: 'enemy', gap: .5, rest: .35, gain: .14 },
  enemy_shot_big: { group: 'enemy', gap: .5, rest: .35, gain: .28 },
  missile: { group: 'missile', gap: 1.08, rest: .74, gain: .32 },
  player_die: { group: 'death', gap: .55, gain: .88, foreground: true, focus: [.73, .29] },
  thunder: { group: 'thunder', gap: .46, gain: .8, foreground: true },
};

// 同一动作保留结果音。光束蓄力仍须独立预警。
export const yieldTo: Partial<Record<Effect, Effect[]>> = {
  brush_release: ['plank', 'festival', 'seal'],
  counter_success: ['seal'],
  laser_fire: ['thunder'],
};

export class SoundDirector {
  private heard = new Map<string, number>();
  private requested = new Map<string, number>();

  cue(id: Effect, key: Clip, now: number): Cue | undefined {
    const spec = overrides[id] ?? cues[key];
    const group = spec.group ?? key;
    const last = this.requested.get(group) ?? -Infinity;
    this.requested.set(group, now);
    if (spec.rest && now - last < spec.rest) return;
    if (now - (this.heard.get(group) ?? -Infinity) < spec.gap) return;
    if (yieldTo[id]?.some(other => now - (this.heard.get(other) ?? -Infinity) < .09)) return;
    this.heard.set(group, now);
    return spec;
  }
}

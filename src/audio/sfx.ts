// 互动音效合成器、缺失采样的回退音与复音上限。
import { V, env, ar, mtof, focusCue, type Graph, type Out } from './engine';
import type { Sfx } from '../types';

interface P { v: number; pitch: number; pan: number }
type Fn = (G: Graph, o: Out, t: number, p: P) => void;

interface TOpt { f: number; f2?: number; dur: number; type?: OscillatorType; vol: number; a?: number; wet?: number; lp?: number; lp2?: number; q?: number; at?: number; sweep?: number; pan?: number }
function tone(G: Graph, o: Out, t0: number, p: P, x: TOpt) {
  const t = t0 + (x.at ?? 0);
  const s = new V(G.ctx, o, G, x.pan ?? p.pan);
  const f = x.f * p.pitch;
  const os = s.osc(x.type ?? 'sine', f, t);
  if (x.f2) os.frequency.exponentialRampToValueAtTime(Math.max(20, x.f2 * p.pitch), t + (x.sweep ?? x.dur));
  const g = s.gain(0); env(g.gain, t, x.a ?? 0.004, x.vol * p.v, t + x.dur);
  if (x.lp) {
    const l = s.filt('lowpass', x.lp, x.q ?? 0.8);
    if (x.lp2) l.frequency.exponentialRampToValueAtTime(x.lp2, t + x.dur);
    os.connect(l); l.connect(g);
  } else os.connect(g);
  s.send(g, x.wet ?? 0); s.end(t + x.dur + 0.03);
}
interface NOpt { f: number; f2?: number; dur: number; vol: number; type?: BiquadFilterType; q?: number; a?: number; wet?: number; at?: number; pan?: number }
function noise(G: Graph, o: Out, t0: number, p: P, x: NOpt) {
  const t = t0 + (x.at ?? 0);
  const s = new V(G.ctx, o, G, x.pan ?? p.pan);
  const n = s.noise(t);
  const fl = s.filt(x.type ?? 'bandpass', x.f * p.pitch, x.q ?? 1);
  if (x.f2) fl.frequency.exponentialRampToValueAtTime(x.f2 * p.pitch, t + x.dur);
  const g = s.gain(0);
  if ((x.a ?? 0.002) > 0.05) ar(g.gain, t, x.a!, x.vol * p.v, x.dur * 0.7, x.dur * 0.3); else env(g.gain, t, x.a ?? 0.002, x.vol * p.v, t + x.dur);
  n.connect(fl); fl.connect(g); s.send(g, x.wet ?? 0); s.end(t + x.dur + 0.03);
}
function notes(G: Graph, o: Out, t: number, p: P, ms: number[], gap: number, x: Partial<TOpt>) {
  ms.forEach((m, i) => tone(G, o, t, p, { f: mtof(m), dur: 0.3, vol: 0.2, ...x, at: i * gap }));
}

const FX: Partial<Record<Sfx, Fn>> = {
  roar: (G, o, t, p) => {
    // 双声带先绷紧再下坠，喉部颤动叠在张口时的短促气声上。
    const s = new V(G.ctx, o, G, p.pan);
    const throat = s.filt('lowpass', 350 * p.pitch, 1.6);
    throat.frequency.setValueAtTime(350 * p.pitch, t);
    throat.frequency.exponentialRampToValueAtTime(1080 * p.pitch, t + 0.18);
    throat.frequency.exponentialRampToValueAtTime(210 * p.pitch, t + 0.87);
    for (const f of [58, 83]) {
      const x = s.osc('sawtooth', f * p.pitch, t);
      x.frequency.exponentialRampToValueAtTime(f * 1.86 * p.pitch, t + 0.14);
      x.frequency.exponentialRampToValueAtTime(f * 0.71 * p.pitch, t + 0.84);
      x.connect(throat);
    }
    const rasp = s.gain(0.72), tremolo = s.gain(0.28), body = s.gain(0);
    s.osc('sine', 26, t).connect(tremolo).connect(rasp.gain);
    ar(body.gain, t, 0.08, 0.21 * p.v, 0.32, 0.57);
    throat.connect(rasp).connect(body);
    s.send(body, 0.12);
    s.end(t + 0.92);
    noise(G, o, t, p, { f: 1250, f2: 290, q: 1.2, a: 0.08, dur: 0.56, vol: 0.16, at: 0.07 });
    tone(G, o, t, p, { f: 118, f2: 46, dur: 0.75, vol: 0.24, at: 0.11 });
  },
  ricochet: (G, o, t, p) => {
    // 先碰笔锋，随即向上弹开。连续拦弹时给下一击留出间隙。
    tone(G, o, t, p, { f: 430, f2: 265, dur: 0.042, vol: 0.16, a: 0.001, type: 'triangle' });
    tone(G, o, t, p, { f: 890, f2: 1750, sweep: 0.033, dur: 0.135, vol: 0.145, at: 0.006 });
    tone(G, o, t, p, { f: 2430, dur: 0.067, vol: 0.047, a: 0.001 });
  },
  rush: (G, o, t, p) => {
    noise(G, o, t, p, { f: 360, f2: 4200, q: 1.2, a: 0.07, dur: 0.24, vol: 0.21 });
    notes(G, o, t, p, [50, 57, 62, 69, 74], 0.032, { type: 'triangle', dur: 0.31, vol: 0.19, wet: 0.09 });
    tone(G, o, t, p, { f: 178, f2: 55, sweep: 0.16, dur: 0.55, at: 0.13, vol: 0.32 });
    noise(G, o, t, p, { f: 2450, f2: 430, dur: 0.44, at: 0.14, vol: 0.19, q: 0.7 });
  },
  plank: (G, o, t, p) => {
    // 木榫接连咬合，最后一声落在桥墩上。
    [355, 429, 512].forEach((f, i) => {
      const at = i * 0.064;
      tone(G, o, t, p, { f, f2: f * 0.79, type: 'triangle', dur: 0.16, a: 0.001, vol: 0.23, at });
      noise(G, o, t, p, { f: f * 3.3, q: 2.2, dur: 0.086, vol: 0.26, at });
    });
    tone(G, o, t, p, { f: 152, f2: 89, dur: 0.28, vol: 0.25, at: 0.13 });
  },
  safe: (G, o, t, p) => {
    // 一人一枚清铃。基音和泛音一起随 pitch 升高。
    const f = mtof(74);
    tone(G, o, t, p, { f, dur: 0.64, vol: 0.235, wet: 0.16 });
    tone(G, o, t, p, { f: f * 2.006, dur: 0.40, vol: 0.09, a: 0.002 });
    tone(G, o, t, p, { f: f * 3.48, dur: 0.11, vol: 0.055, a: 0.001 });
  },
  shot_red: (G, o, t, p) => {
    tone(G, o, t, p, { f: 640, f2: 310, dur: 0.065, vol: 0.10, type: 'triangle', lp: 2100 });
    tone(G, o, t, p, { f: 1320, f2: 1140, dur: 0.085, vol: 0.038, wet: 0.025 });
    noise(G, o, t, p, { f: 2300, f2: 1100, dur: 0.04, vol: 0.065, q: 1.8 });
  },
  shot_blue: (G, o, t, p) => {
    tone(G, o, t, p, { f: 880, f2: 850, dur: 0.17, vol: 0.085, a: 0.025, wet: 0.045 });
    tone(G, o, t, p, { f: 1760, f2: 1700, dur: 0.145, vol: 0.035, a: 0.018 });
    noise(G, o, t, p, { f: 1050, f2: 790, dur: 0.10, vol: 0.021, q: 3, a: 0.015 });
  },
  shot_purple: (G, o, t, p) => {
    tone(G, o, t, p, { f: 230, f2: 920, dur: 0.035, vol: 0.085, type: 'triangle', lp: 1800 });
    tone(G, o, t, p, { f: 980, f2: 740, dur: 0.085, vol: 0.050, at: 0.018, wet: 0.025 });
    tone(G, o, t, p, { f: 1440, dur: 0.06, vol: 0.028, at: 0.038 });
    noise(G, o, t, p, { f: 3200, dur: 0.022, vol: 0.050, q: 3 });
  },
  missile: (G, o, t, p) => {
    noise(G, o, t, p, { f: 500, f2: 2600, dur: 0.28, vol: 0.13, type: 'lowpass', a: 0.06 });
    tone(G, o, t, p, { f: 110, f2: 220, dur: 0.22, vol: 0.06, type: 'sawtooth', lp: 500 });
  },
  hit: (G, o, t, p) => {
    noise(G, o, t, p, { f: 2200, dur: 0.04, vol: 0.14, q: 1.5 });
    tone(G, o, t, p, { f: 520, f2: 300, dur: 0.045, vol: 0.09, type: 'triangle' });
  },
  hit_armor: (G, o, t, p) => {
    tone(G, o, t, p, { f: 1530, dur: 0.115, vol: 0.105, a: 0.001, wet: 0.025 });
    tone(G, o, t, p, { f: 1530 * 1.47, dur: 0.075, vol: 0.052, a: 0.001 });
    tone(G, o, t, p, { f: 930, f2: 720, dur: 0.045, vol: 0.048, at: 0.022, type: 'triangle' });
  },
  explode_s: (G, o, t, p) => { noise(G, o, t, p, { f: 150, dur: 0.28, vol: 0.4, type: 'lowpass' }); noise(G, o, t, p, { f: 1800, f2: 450, dur: 0.22, vol: 0.2, q: 0.5 }); },
  explode_m: (G, o, t, p) => { noise(G, o, t, p, { f: 170, dur: 0.55, vol: 0.5, type: 'lowpass' }); noise(G, o, t, p, { f: 2000, f2: 350, dur: 0.4, vol: 0.3, q: 0.5 }); },
  explode_l: (G, o, t, p) => { noise(G, o, t, p, { f: 190, dur: 0.9, vol: 0.6, type: 'lowpass' }); noise(G, o, t, p, { f: 1800, f2: 250, dur: 0.7, vol: 0.3, q: 0.5 }); },
  explode_boss: (G, o, t, p) => { for (let i = 0; i < 4; i++) { noise(G, o, t, p, { f: 160, dur: 1.1, vol: 0.35, type: 'lowpass', at: i * 0.3 }); noise(G, o, t, p, { f: 2200, f2: 400, dur: 0.5, vol: 0.2, at: i * 0.3, q: 0.5 }); } },
  graze: (G, o, t, p) => noise(G, o, t, p, { f: 2600, dur: 0.065, vol: 0.08, q: 0.5, a: 0.01 }),
  item: (G, o, t, p) => { noise(G, o, t, p, { f: 1700, dur: 0.1, vol: 0.16, q: 0.65 }); noise(G, o, t, p, { f: 2900, dur: 0.08, vol: 0.09, at: 0.045, q: 0.8 }); },
  powerup: (G, o, t, p) => { noise(G, o, t, p, { f: 850, f2: 2100, dur: 0.35, vol: 0.18, a: 0.035, q: 0.6 }); },
  weapon_change: (G, o, t, p) => noise(G, o, t, p, { f: 500, f2: 2300, dur: 0.23, vol: 0.18, a: 0.035, q: 0.7 }),
  medal: (G, o, t, p) => { noise(G, o, t, p, { f: 2100, dur: 0.12, vol: 0.18, q: 0.8 }); noise(G, o, t, p, { f: 1200, dur: 0.2, vol: 0.08, at: 0.06 }); },
  bomb: (G, o, t, p) => { noise(G, o, t, p, { f: 850, f2: 1900, dur: 0.18, vol: 0.18, a: 0.035, q: 0.6 }); noise(G, o, t, p, { f: 180, dur: 1.1, vol: 0.6, type: 'lowpass', at: 0.11 }); noise(G, o, t, p, { f: 1700, f2: 300, dur: 0.6, vol: 0.3, at: 0.11, q: 0.5 }); },
  brush_start: (G, o, t, p) => { noise(G, o, t, p, { f: 250, f2: 1100, dur: 0.55, vol: 0.2, a: 0.25, q: 0.9, wet: 0.35 }); tone(G, o, t, p, { f: 220, f2: 150, dur: 0.5, vol: 0.12, wet: 0.3 }); },
  brush_release: (G, o, t, p) => {
    noise(G, o, t, p, { f: 850, f2: 2500, dur: 0.11, vol: 0.13, q: 1.7 });
    notes(G, o, t, p, [62, 69, 74], 0.032, { dur: 0.14, vol: 0.09, type: 'triangle', wet: 0.08 });
    tone(G, o, t, p, { f: 160, f2: 74, dur: 0.34, vol: 0.21, at: 0.09 });
  },
  slash: (G, o, t, p) => { noise(G, o, t, p, { f: 1500, f2: 7500, dur: 0.14, vol: 0.28, q: 1.4, wet: 0.15 }); tone(G, o, t, p, { f: 2000, f2: 1800, dur: 0.25, vol: 0.06, at: 0.05, wet: 0.3 }); },
  seal: (G, o, t, p) => {
    tone(G, o, t, p, { f: 98, f2: 51, dur: 0.30, vol: 0.34 });
    noise(G, o, t, p, { f: 750, dur: 0.065, vol: 0.12, type: 'lowpass' });
    [1, 1.47, 2.56].forEach((r, i) => tone(G, o, t, p, { f: 260 * r, dur: 0.72 - i * 0.14, vol: 0.085 / (1 + i * 0.65), at: 0.025, a: 0.002, wet: 0.13 }));
    tone(G, o, t, p, { f: 520, f2: 390, dur: 0.12, vol: 0.035, at: 0.13 });
  },
  player_die: (G, o, t, p) => {
    tone(G, o, t, p, { f: 700, f2: 50, dur: 1.0, vol: 0.2, type: 'sawtooth', lp: 2500, lp2: 200 });
    noise(G, o, t, p, { f: 3000, f2: 150, dur: 1.1, vol: 0.4, type: 'lowpass', wet: 0.4 });
    tone(G, o, t, p, { f: 95, f2: 28, dur: 1.0, vol: 0.5 });
  },
  extend: (G, o, t, p) => notes(G, o, t, p, [60, 64, 67, 72], 0.075, { dur: 0.35, vol: 0.15, type: 'triangle', wet: 0.2 }),
  warning: (G, o, t, p) => { for (let i = 0; i < 4; i++) noise(G, o, t, p, { f: i % 2 ? 900 : 450, dur: 0.22, vol: 0.22, q: 1.4, at: i * 0.3, a: 0.012 }); },
  menu_move: (G, o, t, p) => noise(G, o, t, p, { f: 1100, dur: 0.045, vol: 0.08, q: 0.6 }),
  menu_ok: (G, o, t, p) => { noise(G, o, t, p, { f: 1000, dur: 0.07, vol: 0.12, q: 0.6 }); noise(G, o, t, p, { f: 1700, dur: 0.1, vol: 0.08, at: 0.06, q: 0.6 }); },
  menu_back: (G, o, t, p) => noise(G, o, t, p, { f: 750, dur: 0.12, vol: 0.1, q: 0.6, a: 0.015 }),
  laser_charge: (G, o, t, p) => {
    tone(G, o, t, p, { f: 140, f2: 1500, dur: 1.1, vol: 0.14, type: 'sawtooth', lp: 500, lp2: 5000, a: 0.9, wet: 0.2 });
    tone(G, o, t, p, { f: 70, f2: 420, dur: 1.1, vol: 0.2, a: 0.9 });
    noise(G, o, t, p, { f: 800, f2: 6000, dur: 1.1, vol: 0.07, a: 0.9, q: 2 });
  },
  laser_fire: (G, o, t, p) => {
    tone(G, o, t, p, { f: 180, f2: 150, dur: 0.9, vol: 0.2, type: 'sawtooth', lp: 4500, lp2: 700, a: 0.01, wet: 0.2 });
    tone(G, o, t, p, { f: 184, f2: 154, dur: 0.9, vol: 0.14, type: 'square', lp: 3000, lp2: 600 });
    noise(G, o, t, p, { f: 3500, f2: 900, dur: 0.9, vol: 0.14, q: 0.8, wet: 0.2 });
    tone(G, o, t, p, { f: 60, f2: 40, dur: 0.6, vol: 0.3 });
  },
  thunder: (G, o, t, p) => {
    noise(G, o, t, p, { f: 6000, f2: 900, dur: 0.16, vol: 0.32, type: 'highpass' });
    noise(G, o, t, p, { f: 900, f2: 70, dur: 2.2, vol: 0.5, type: 'lowpass', a: 0.06, wet: 0.5, at: 0.05, pan: 0 });
    tone(G, o, t, p, { f: 55, f2: 30, dur: 1.8, vol: 0.4, at: 0.1 });
  },
  boss_phase: (G, o, t, p) => {
    noise(G, o, t, p, { f: 2200, f2: 700, dur: 0.08, vol: 0.15, q: 1.7 });
    tone(G, o, t, p, { f: 170, f2: 65, dur: 0.22, vol: 0.27 });
    [1, 1.47, 2.56].forEach((r, i) => tone(G, o, t, p, { f: 210 * r, dur: 0.25 - i * 0.045, vol: 0.085 / (1 + i * 0.6), at: 0.18, wet: 0.045 }));
    tone(G, o, t, p, { f: 105, f2: 56, dur: 0.42, vol: 0.24, at: 0.46 });
    notes(G, o, t + 0.46, p, [57, 64], 0.07, { dur: 0.36, vol: 0.060, wet: 0.10 });
  },
  stage_clear: (G, o, t, p) => {
    notes(G, o, t, p, [60, 64, 67, 72, 76], 0.09, { dur: 0.45, vol: 0.14, type: 'triangle', wet: 0.25 });
  },
};

/** gap: 同 id 最小间隔(秒)；max: 同时发声数上限。 */
export const SFX_LIMITS: Partial<Record<Sfx, {
  gap: number; max: number; life: number;
  /** 前景事件独立保留发声机会。focus 指定背景衰减时长和增益。 */
  foreground?: boolean; focus?: [number, number];
}>> = {
  roar: { gap: 1, max: 1, life: 0.94, foreground: true, focus: [0.46, 0.55] },
  ricochet: { gap: 0.072, max: 2, life: 0.14, foreground: true },
  rush: { gap: 0.5, max: 1, life: 0.68, foreground: true, focus: [0.35, 0.38] },
  plank: { gap: 0.24, max: 1, life: 0.41, foreground: true, focus: [0.22, 0.43] },
  safe: { gap: 0.06, max: 3, life: 0.64, foreground: true, focus: [0.2, 0.36] },
  shot_red: { gap: 0.075, max: 2, life: 0.115 }, shot_blue: { gap: 0.10, max: 2, life: 0.20 }, shot_purple: { gap: 0.085, max: 2, life: 0.12 },
  hit_red: { gap: 0.035, max: 4, life: 0.08 }, hit_blue: { gap: 0.035, max: 4, life: 0.08 }, hit_purple: { gap: 0.035, max: 4, life: 0.08 },
  missile: { gap: 0.09, max: 3, life: 0.3 }, hit: { gap: 0.035, max: 4, life: 0.08 }, hit_armor: { gap: 0.05, max: 3, life: 0.15 },
  graze: { gap: 0.042, max: 3, life: 0.07 },
  explode_s: { gap: 0.095, max: 2, life: 0.62 }, explode_m: { gap: 0.12, max: 2, life: 0.85 }, explode_l: { gap: 0.18, max: 2, life: 1.2 },
  explode_boss: { gap: 0.45, max: 1, life: 2.5 },
  item: { gap: 0.05, max: 3, life: 0.4 }, item_bomb: { gap: 0.06, max: 2, life: 0.5 }, item_ink: { gap: 0.06, max: 2, life: 0.5 },
  medal: { gap: 0.04, max: 3, life: 0.45 }, powerup: { gap: 0.1, max: 2, life: 0.8 },
  slash: { gap: 0.05, max: 3, life: 0.3 }, seal: { gap: 0.1, max: 2, life: 1.5 },
  menu_move: { gap: 0.03, max: 2, life: 0.06 },
  thunder: { gap: 0.3, max: 2, life: 2.3 }, laser_charge: { gap: 0.5, max: 1, life: 1.2 }, laser_fire: { gap: 0.3, max: 2, life: 1 },
  boss_phase: { gap: 0.3, max: 1, life: 1.05 }, boss_part: { gap: 0.18, max: 2, life: 0.7 },
  bomb: { gap: 0.5, max: 1, life: 1.85 }, bomb_red: { gap: 0.5, max: 1, life: 1.85 }, bomb_blue: { gap: 0.5, max: 1, life: 1.85 }, bomb_purple: { gap: 0.5, max: 1, life: 1.85 },
  brush_release: { gap: 0.13, max: 2, life: 0.48 }, bullet_time: { gap: 0.25, max: 1, life: 0.8 },
  counter_success: { gap: 0.15, max: 2, life: 0.6 }, counter_fail: { gap: 0.2, max: 1, life: 0.4 },
  skill_unlock: { gap: 0.2, max: 2, life: 0.8 },
  warning: { gap: 1, max: 1, life: 1.3 },
};

const BOOST: Partial<Record<Sfx, number>> = {
  shot_red: 1.35, shot_blue: 1.35, shot_purple: 1.3, hit: 1.6, graze: 1.6,
  slash: 1.4, menu_move: 1.4, hit_armor: 1.3, missile: 1.3, brush_start: 1.4,
};

export function playSfx(G: Graph, id: Sfx, t: number, opts?: { pan?: number; vol?: number; pitch?: number }) {
  const finite = (v: number | undefined, f: number, a: number, b: number) => Math.max(a, Math.min(b, Number.isFinite(v) ? v! : f));
  const p: P = { v: finite(opts?.vol, 1, 0, 2) * (BOOST[id] ?? 1), pitch: finite(opts?.pitch, 1, 0.25, 4), pan: finite(opts?.pan, 0, -1, 1) };
  if (!p.v) return;
  const cue = SFX_LIMITS[id];
  if (cue?.focus) focusCue(G, t, ...cue.focus);
  const danger = id === 'warning' || id === 'laser_charge' || id === 'laser_fire';
  const accent = id === 'boss_phase' || id === 'bomb' || id === 'seal' || id === 'brush_release';
  if (danger || accent) focusCue(G, t, danger ? (id === 'warning' ? 1.25 : 1.1) : id === 'bomb' ? 1.0 : 0.6, danger ? 0.23 : 0.53);
  const important = cue?.foreground || danger || accent || id === 'player_die' || id === 'graze' || id.startsWith('menu_');
  (FX[id] ?? FX.hit!)(G, important ? G.sfxOut : G.combatOut, t, p);
}

export const SFX_IDS = Object.keys(FX) as Sfx[];

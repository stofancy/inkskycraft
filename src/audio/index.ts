// 实时素材音频入口：剥离离线合成乐器，加入全局复音上限、原地数组清理、setSlowmo 脏检查与执笔速率调制。
import type { BeatInfo, GameAudio, MusicId, Sfx } from '../types';
import { buildGraph, type Graph } from './engine';
import { playSfx, SFX_LIMITS } from './sfx';
import { SampleAudio } from './samples';
import { MUSIC_CUES } from './music-cues';
import { isP4Sfx, isNewSfx, MUSIC_CONTEXT } from './materials';

export type MaterialAudio = GameAudio & { diagnostics(): SampleAudio | null };

const MAX_GLOBAL_VOICES = 28;
const CRITICAL_SFX = new Set<string>([
  'warning', 'seal', 'bomb', 'bomb_red', 'bomb_blue', 'bomb_purple',
  'player_die', 'boss_phase', 'explode_boss', 'extend',
  'menu_move', 'menu_ok', 'menu_back', 'brush_start', 'brush_release',
  'counter_success', 'counter_fail', 'skill_unlock',
]);

export function createAudio(): MaterialAudio {
  let G: Graph | null = null;
  let samples: SampleAudio | null = null;
  let ctx: AudioContext | null = null;
  let vols = { master: 0.8, music: 0.7, sfx: 0.9, voice: 0.8 };
  let slow = -1;
  let pending: { id: MusicId | null; fade: number } | null = null;
  const last: Record<string, number> = {};
  const live: Record<string, number[]> = {};
  const globalLive: number[] = [];
  let initP: Promise<void> | null = null;

  const compactTimes = (arr: number[], now: number): number => {
    let w = 0;
    for (let i = 0; i < arr.length; i++) if (arr[i] > now) arr[w++] = arr[i];
    arr.length = w;
    return w;
  };

  const applyVols = () => {
    if (!G) return;
    const t = G.ctx.currentTime;
    G.master.gain.setTargetAtTime(0.9 * vols.master, t, 0.03);
    G.musicIn.gain.setTargetAtTime(0.2 * vols.music, t, 0.03);
    G.sfxIn.gain.setTargetAtTime(0.85 * vols.sfx, t, 0.03);
    G.heroBus.gain.setTargetAtTime(0.85 * vols.sfx, t, 0.03);
    samples?.volumes(vols.music, vols.voice);
  };

  const startMusic = (id: MusicId | null, fade: number) => {
    if (!G || !ctx) return;
    samples?.music(id, fade);
  };

  const api: MaterialAudio = {
    diagnostics: () => samples,
    init() {
      if (initP) { ctx?.resume(); return initP; }
      initP = (async () => {
        const AC = window.AudioContext || (window as unknown as { webkitAudioContext: typeof AudioContext }).webkitAudioContext;
        ctx = new AC({ latencyHint: 'interactive' });
        G = buildGraph(ctx);
        samples = new SampleAudio(G);
        applyVols();
        if (ctx.state === 'suspended') { try { await ctx.resume(); } catch { /* 需要手势 */ } }
        document.addEventListener('visibilitychange', () => {
          if (document.hidden) samples?.stopSfx('brush_loop');
          else if (ctx?.state === 'suspended') void ctx.resume();
        });
        window.addEventListener('blur', () => samples?.stopSfx('brush_loop'));
        window.addEventListener('pointerup', (e) => { if (e.button === 2) samples?.stopSfx('brush_loop'); });
        await samples.load();
        if (pending) { const p = pending; pending = null; api.music(p.id, p.fade); }
      })();
      return initP;
    },
    async prepareMusic(chapter, bossesReady = false) {
      await api.init();
      await samples?.prepareChapter(chapter);
      if (bossesReady) await samples?.musicReady();
    },
    sfx(id: Sfx, opts) {
      if (!G || !ctx) return;
      if (ctx.state === 'suspended') void ctx.resume();
      const now = ctx.currentTime;
      const isCrit = CRITICAL_SFX.has(id) || id.startsWith('boss:') || id.startsWith('companion:');
      const lim = isP4Sfx(id) ? undefined : SFX_LIMITS[id];
      if (lim) {
        if (now - (last[id] ?? -9) < lim.gap) return;
        const l = (live[id] ??= []);
        if (compactTimes(l, now) >= lim.max) return;
        if (!isCrit && compactTimes(globalLive, now) >= MAX_GLOBAL_VOICES) return;
        l.push(now + lim.life);
        globalLive.push(now + lim.life);
        last[id] = now;
      } else if (!isCrit && compactTimes(globalLive, now) >= MAX_GLOBAL_VOICES) {
        return;
      }
      try {
        if (samples?.sfx(id, opts)) return;
        if (isP4Sfx(id) || isNewSfx(id)) { samples?.silence(id); return; }
        const fallback = id.startsWith('move:') ? (id === 'move:guard' ? 'seal' : 'slash') : id.startsWith('companion:') ? 'item' : id.startsWith('boss:') ? 'warning' : id.startsWith('hit_') && id !== 'hit_armor' ? 'hit' : id;
        samples?.fallback(id, fallback);
        playSfx(G, fallback as Sfx, now + 0.005, opts);
      } catch { /* 忽略 */ }
    },
    stopSfx(id) { samples?.stopSfx(id); },
    setBrushLoop(active, speed = 0) {
      if (!G || !ctx) return;
      if (active && ctx.state === 'suspended') void ctx.resume();
      samples?.setBrushLoop(active, speed);
    },
    prefetchDialogue(lines) { samples?.dialogue.prefetch(lines); },
    playDialogue(id, text) { return samples?.playDialogue(id, text) ?? null; },
    stopDialogue() { samples?.dialogue.stop(); },
    music(id, fadeSec = 1) {
      if (!G) { pending = { id, fade: fadeSec }; return; }
      const chapter = id ? MUSIC_CONTEXT[id] : undefined;
      if (chapter !== undefined) void samples?.prepareChapter(chapter);
      startMusic(id, fadeSec);
    },
    setSlowmo(a) {
      const clamped = Math.max(0, Math.min(1, a));
      if (Math.abs(clamped - slow) < 0.004) return;
      slow = clamped;
      if (!G) return;
      const t = G.ctx.currentTime;
      const top = Math.min(20000, G.ctx.sampleRate * 0.45);
      G.lp.frequency.setTargetAtTime(top * Math.pow(900 / top, slow), t, 0.08);
      G.revOut.gain.setTargetAtTime(0.5 + 0.6 * slow, t, 0.1);
      G.det.offset.setTargetAtTime(-130 * slow, t, 0.1);
      samples?.setSlowmo(slow);
    },
    setVolumes(m, mu, s, v) { vols = { master: m, music: mu, sfx: s, voice: v }; applyVols(); },
    beat(): BeatInfo {
      if (G && ctx && samples?.playing) {
        const track = samples.playing, bpm = MUSIC_CUES[track.id].bpm;
        const beat = (ctx.currentTime - track.started) * bpm / 60 % 4;
        return { beat, phase: beat % 1, bpm };
      }
      return { beat: 0, phase: 0, bpm: 100 };
    },
  };
  return api;
}

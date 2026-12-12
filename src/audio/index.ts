// 素材音频入口：流式 BGM + 全套高保真 SFX/语音 + 双总线子弹时间混音。
// 离线合成工具（playEv/scheduleSteps/makeSongOut）独立导出，Vite 自动 Tree-Shake 出主游戏包。
import type { BeatInfo, GameAudio, MusicId, Sfx } from '../types';
import { buildGraph, type Graph } from './engine';
import { playSfx, SFX_LIMITS } from './sfx';
import { SampleAudio } from './samples';

export { playEv, scheduleSteps, makeSongOut } from './offline';

/** 轻量曲目 BPM 常量表，避免主游戏打包 354 行离线曲谱 songs.ts。 */
const SONG_BPM: Record<MusicId, number> = {
  title: 72,
  stage1: 110,
  stage2: 96,
  stage3: 132,
  boss: 140,
  finalboss: 150,
  clear: 100,
  gameover: 60,
  ending: 84,
};

const MAX_GLOBAL_VOICES = 28;

export function createAudio(): GameAudio & { diagnostics(): SampleAudio | null } {
  let G: Graph | null = null;
  let samples: SampleAudio | null = null;
  let wanted: MusicId | null = null;
  let ctx: AudioContext | null = null;
  let vols = { master: 0.8, music: 0.7, sfx: 0.9 };
  let slow = -1;
  let pending: { id: MusicId | null; fade: number } | null = null;
  const last: Record<string, number> = {};
  const live: Record<string, number[]> = {};
  const globalLive: number[] = [];
  let initP: Promise<void> | null = null;

  const applyVols = () => {
    if (!G) return;
    const t = G.ctx.currentTime;
    G.master.gain.setTargetAtTime(0.9 * vols.master, t, 0.03);
    G.musicIn.gain.setTargetAtTime(0.2 * vols.music, t, 0.03);
    G.sfxIn.gain.setTargetAtTime(0.85 * vols.sfx, t, 0.03);
    G.heroBus.gain.setTargetAtTime(vols.sfx, t, 0.03);
    G.sfxWet.gain.setTargetAtTime(vols.sfx, t, 0.03);
    samples?.setMusicVolume(vols.music);
  };

  const startMusic = (id: MusicId | null, fade: number) => {
    if (!G || !ctx) return;
    if (!id) { samples?.stopMusic(fade); return; }
    if (!samples?.music(id, fade)) samples?.silence(`music:${id}`);
  };

  const api: GameAudio & { diagnostics(): SampleAudio | null } = {
    diagnostics: () => samples,
    init() {
      if (initP) {
        if (ctx?.state === 'suspended') void ctx.resume();
        samples?.resumeMusic();
        return initP;
      }
      initP = (async () => {
        const AC = window.AudioContext || (window as unknown as { webkitAudioContext: typeof AudioContext }).webkitAudioContext;
        ctx = new AC({ latencyHint: 'interactive' });
        G = buildGraph(ctx);
        samples = new SampleAudio(G);
        applyVols();
        if (ctx.state === 'suspended') { try { await ctx.resume(); } catch { /* 需要用户手势 */ } }
        document.addEventListener('visibilitychange', () => {
          if (!document.hidden && ctx?.state === 'suspended') void ctx.resume();
        });
        // BGM 为流式播放，首曲零等待立刻启动
        if (pending) { startMusic(pending.id, pending.fade); pending = null; }
        else if (wanted) startMusic(wanted, 0.6);
        await samples.load();
      })();
      return initP;
    },
    sfx(id: Sfx, opts) {
      if (!G || !ctx) return;
      if (ctx.state === 'suspended') void ctx.resume();
      const now = ctx.currentTime;

      // 清理全局活跃声部，控制总复音上限
      let gw = 0;
      for (let i = 0; i < globalLive.length; i++) if (globalLive[i] > now) globalLive[gw++] = globalLive[i];
      globalLive.length = gw;

      const lim = SFX_LIMITS[id];
      const priority = id === 'player_die' || id === 'warning' || id === 'seal' || id === 'extend' || id.startsWith('bomb') || id.startsWith('menu_') || id.startsWith('move:');
      if (!priority && globalLive.length >= MAX_GLOBAL_VOICES) return;

      if (lim) {
        if (now - (last[id] ?? -9) < lim.gap) return;
        const l = (live[id] ??= []);
        let lw = 0;
        for (let i = 0; i < l.length; i++) if (l[i] > now) l[lw++] = l[i];
        l.length = lw;
        if (l.length >= lim.max) return;
        l.push(now + lim.life);
        last[id] = now;
        globalLive.push(now + Math.min(lim.life, 0.45));
      } else {
        globalLive.push(now + 0.35);
      }

      try {
        if (samples?.sfx(id, opts)) return;
        const fallback =
          id.startsWith('move:') ? (id === 'move:guard' ? 'seal' : 'slash')
          : id.startsWith('companion:') ? 'item'
          : id.startsWith('boss:') ? 'warning'
          : id.startsWith('bomb_') ? 'bomb'
          : id === 'item_bomb' || id === 'item_ink' ? 'item'
          : id === 'counter_success' ? 'seal'
          : id === 'counter_fail' ? 'menu_back'
          : id === 'skill_unlock' ? 'extend'
          : id === 'boss_part' ? 'explode_m'
          : id === 'bullet_time' ? 'brush_start'
          : id.startsWith('hit_') && id !== 'hit_armor' ? 'hit'
          : id;
        samples?.fallback(id, fallback);
        playSfx(G, fallback as Sfx, now + 0.005, opts);
      } catch { /* 忽略 */ }
    },
    music(id, fadeSec = 1) {
      wanted = id;
      if (!G) { pending = { id, fade: fadeSec }; return; }
      if (id && samples?.playing?.id === id) return;
      startMusic(id, fadeSec);
    },
    setSlowmo(a) {
      const clamped = Math.max(0, Math.min(1, a));
      // 脏检查：避免每帧 60Hz × 3 次无效 AudioParam 调度
      if (Math.abs(clamped - slow) < 0.004) return;
      slow = clamped;
      if (!G) return;
      const t = G.ctx.currentTime;
      const top = Math.min(20000, G.ctx.sampleRate * 0.45);
      G.lp.frequency.setTargetAtTime(top * Math.pow(820 / top, slow), t, 0.08);
      G.revOut.gain.setTargetAtTime(0.42 + 0.65 * slow, t, 0.1);
      G.det.offset.setTargetAtTime(-130 * slow, t, 0.1);
      samples?.setSlowmo(slow);
    },
    setBrushLoop(active, speed = 0) {
      samples?.setBrushLoop(active, speed);
    },
    setVolumes(m, mu, s) { vols = { master: m, music: mu, sfx: s }; applyVols(); },
    beat(): BeatInfo {
      if (G && ctx && samples?.playing) {
        const track = samples.playing, bpm = SONG_BPM[track.id] ?? 110;
        const beat = ((ctx.currentTime - track.started) * bpm) / 60 % 4;
        return { beat, phase: beat % 1, bpm };
      }
      return { beat: 0, phase: 0, bpm: 100 };
    },
  };
  return api;
}

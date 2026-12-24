import type { GameAudio, Mood, MusicId } from '../types';
import { DEFAULT_SETTINGS } from '../types';
import { buildGraph, updateFocus, type Graph } from './engine';
import { MUSIC_MAP } from './materials';
import { SampleAudio } from './samples';

export function createAudio(): GameAudio & { diagnostics(): SampleAudio | null } {
  let ctx: AudioContext | null = null;
  let graph: Graph | null = null;
  let samples: SampleAudio | null = null;
  let loading: Promise<void> | undefined;
  let pending: { id: MusicId | null; fade: number } | null = null;
  let mood: Mood = 'full';
  let musicPaused = false;
  let { masterVol, musicVol, sfxVol, voiceEnabled } = DEFAULT_SETTINGS;
  let slow = 0;

  function applyVolumes() {
    if (!graph) return;
    const t = graph.ctx.currentTime;
    graph.master.gain.setTargetAtTime(.94 * masterVol, t, .02);
    graph.musicIn.gain.setTargetAtTime(musicVol, t, .02);
    graph.heroBus.gain.setTargetAtTime(sfxVol, t, .02);
    graph.sfxIn.gain.setTargetAtTime(sfxVol * (1 - .45 * slow), t, .035);
    // 音效调小时同步减轻对配乐的压低，包含正在播放的长提示。
    const duck = Math.min(1, sfxVol / DEFAULT_SETTINGS.sfxVol);
    if (duck !== graph.musicDuck) {
      graph.musicDuck = duck;
      if (t < graph.mixUntil) updateFocus(graph);
    }
  }

  function pause() {
    samples?.pauseMusic();
    if (ctx && ctx.state !== 'closed') void ctx.suspend();
  }
  function resume() {
    if (document.hidden) return;
    if (ctx?.state === 'suspended') void ctx.resume().catch(() => {});
    if (!musicPaused) samples?.resumeMusic();
  }

  return {
    diagnostics: () => samples,
    init() {
      if (loading) {
        resume();
        return loading;
      }
      const AC = window.AudioContext || (window as unknown as { webkitAudioContext: typeof AudioContext }).webkitAudioContext;
      ctx = new AC({ latencyHint: 'interactive' });
      graph = buildGraph(ctx);
      samples = new SampleAudio(graph);
      applyVolumes();
      document.addEventListener('visibilitychange', () => document.hidden ? pause() : resume());
      window.addEventListener('pagehide', pause);
      window.addEventListener('pageshow', resume);
      if (document.hidden) pause();
      else resume();
      samples.mood(mood);
      if (pending) samples.music(pending.id, pending.fade);
      if (musicPaused) samples.pauseMusic();
      pending = null;
      return loading = samples.load();
    },
    sfx(id, opts) {
      if (!samples || document.hidden || sfxVol <= 0 || (opts?.vol ?? 1) <= 0) return;
      if (ctx?.state === 'suspended') resume();
      samples.sfx(id, opts, voiceEnabled);
    },
    music(id, fade = 1) {
      musicPaused = false;
      if (!samples) pending = { id, fade };
      else samples.music(id, fade);
    },
    prepareMusic(id) { samples?.prepareMusic(id); },
    mood(next) {
      mood = next;
      samples?.mood(next);
    },
    setMusicPaused(paused) {
      // 暂停菜单可继续发声。切回标签页、再次解锁音频都要保留菜单的暂停状态。
      musicPaused = paused;
      if (paused) samples?.pauseMusic();
      else samples?.resumeMusic();
    },
    setSlowmo(amount) {
      const v = Math.max(0, Math.min(1, amount));
      if (!graph || Math.abs(v - slow) < .004) return;
      slow = v;
      const t = graph.ctx.currentTime;
      const top = Math.min(20000, graph.ctx.sampleRate * .45);
      graph.lp.frequency.setTargetAtTime(top * Math.pow(1500 / top, slow), t, .07);
      graph.sfxIn.gain.setTargetAtTime(sfxVol * (1 - .45 * slow), t, .035);
    },
    setBrushLoop(active, speed = 0) {
      samples?.setBrushLoop(active, speed);
    },
    playDialogue(id, text) {
      if (!samples || document.hidden || !voiceEnabled) return null;
      if (ctx?.state === 'suspended') resume();
      return samples.playDialogue(id, text, voiceEnabled);
    },
    prefetchDialogue(lines) {
      samples?.prefetchDialogue(lines, voiceEnabled);
    },
    stopDialogue() {
      samples?.stopDialogue();
    },
    setVolumes(m, mu, s, voices = voiceEnabled) {
      masterVol = m;
      musicVol = mu;
      sfxVol = s;
      if (voiceEnabled && !voices) samples?.stopVoice();
      voiceEnabled = voices;
      applyVolumes();
    },
    beat() {
      const track = samples?.playing;
      if (!track) return { beat: 0, phase: 0, bpm: 100 };
      const bpm = MUSIC_MAP[track.id].bpm;
      const beat = (track.deck.el.currentTime * bpm) / 60 % 4;
      return { beat, phase: beat % 1, bpm };
    },
  };
}

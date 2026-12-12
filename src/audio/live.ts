import type { BeatInfo, MusicId } from '../types';
import type { Graph } from './engine';
import { scheduleSteps } from './offline';
import { getSong } from './songs';

/** 只预排约 220 毫秒内的十六分音符，用音频时钟对齐鼓点与画面。 */
export function playScore(G: Graph, id: MusicId, fade: number, slow: number) {
  const c = G.ctx, song = getSong(id);
  const gain = c.createGain();
  gain.connect(G.musicIn);
  const started = c.currentTime;
  gain.gain.setValueAtTime(0, started);
  gain.gain.linearRampToValueAtTime(id === 'stage2' ? 1.3 : 0.86, started + Math.max(0.04, fade));

  // 拨弦余音落在附点八分音符上。回声和直达声一起淡出，服从音乐音量与低通。
  const echo = c.createDelay(1), send = c.createGain();
  echo.delayTime.value = 45 / song.bpm;
  send.gain.value = 0.44;
  send.connect(echo).connect(gain);
  const out = { dry: gain, wet: send, det: G.det };

  let step = 0, next = started + 0.02;
  let rate = 1 - 0.18 * slow;
  const clock: { step: number; t: number; end: number }[] = [];
  function schedule() {
    if (c.state !== 'running') return;
    const now = c.currentTime;
    // 页面恢复或主线程卡顿后，从下一音继续，避免同时补发多个鼓点。
    if (next < now) next = now + 0.015;
    while (clock.length > 1 && clock[1].t <= now) clock.shift();
    while (next < now + 0.22) {
      const end = scheduleSteps(G, out, song, step, step + 1, next, rate);
      clock.push({ step, t: next, end });
      next = end;
      if (++step === song.steps) step = song.loopStart;
    }
  }
  schedule();
  const timer = window.setInterval(schedule, 50);
  return {
    id, started,
    setSlowmo(amount: number) { rate = 1 - 0.18 * amount; },
    beat(): BeatInfo {
      const now = c.currentTime;
      const tick = clock.find(x => x.end > now) ?? clock.at(-1);
      if (!tick) return { beat: 0, phase: 0, bpm: song.bpm };
      const length = tick.end - tick.t;
      const progress = Math.max(0, Math.min(1, (now - tick.t) / length));
      const beat = ((tick.step + progress) / 4) % 4;
      return { beat, phase: beat % 1, bpm: 15 / length };
    },
    stop(duration: number) {
      clearInterval(timer);
      const now = c.currentTime;
      gain.gain.cancelAndHoldAtTime(now);
      gain.gain.linearRampToValueAtTime(0, now + duration);
      window.setTimeout(() => {
        send.disconnect();
        echo.disconnect();
        gain.disconnect();
      }, duration * 1000 + 50);
    },
  };
}

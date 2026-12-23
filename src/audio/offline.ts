// 离线合成工具专用入口：从实时主包 index.ts 拆离，确保 15 个离线乐器声部不进入游戏主 bundle。
import { mtof, kick, taiko, tom, snare, clap, hat, wood, cymb, gong, bass, pad, lead, pluck, koto, type Graph, type Out, type LeadKind } from './engine';
import type { Ev, Song } from './songs';

export function playEv(G: Graph, o: Out, e: Ev, t: number, sd: number) {
  const h = () => Math.random() * 0.010;
  switch (e.k) {
    case 'kick': kick(G, o, t, e.v); break;
    case 'snare': snare(G, o, t, e.v); break;
    case 'clap': clap(G, o, t, e.v); break;
    case 'hat': hat(G, o, t, e.v); break;
    case 'ohat': hat(G, o, t, e.v, true); break;
    case 'taiko': taiko(G, o, t, e.v); break;
    case 'tom': tom(G, o, t, e.v); break;
    case 'wood': wood(G, o, t, e.v); break;
    case 'cymb': cymb(G, o, t, e.v); break;
    case 'gong': gong(G, o, t, e.v, mtof((e.n ?? 36) + 12)); break;
    case 'bass': bass(G, o, t, e.n!, (e.d ?? 1) * sd * 0.9, e.v, 'pluck'); break;
    case 'bassS': bass(G, o, t, e.n!, (e.d ?? 4) * sd * 0.95, e.v, 'sub'); break;
    case 'pad': pad(G, o, t, e.ns!, (e.d ?? 16) * sd, e.v); break;
    case 'pluck': pluck(G, o, t + h(), e.n!, e.v, 'pluck'); break;
    case 'bell': pluck(G, o, t + h(), e.n!, e.v, 'bell'); break;
    case 'koto': koto(G, o, t + (e.o ?? 0) + h(), e.n!, e.v); break;
    default:
      if (e.k.startsWith('lead:')) lead(G, o, t + h(), e.n!, (e.d ?? 2) * sd, e.v, e.k.slice(5) as LeadKind);
  }
}

/** 调度 [s0, s1) 步（离线渲染与实时调度共用）；t 为 s0 对应时间。返回 s1 对应时间。 */
export function scheduleSteps(G: Graph, o: Out, song: Song, s0: number, s1: number, t: number, rate = 1): number {
  const sd = 60 / song.bpm / 4 / rate;
  for (let s = s0; s < s1; s++) {
    const evs = song.ev[s];
    const tt = t + (s % 2 === 1 ? song.sw * sd : 0);
    for (const e of evs) playEv(G, o, e, tt, sd);
    t += sd;
  }
  return t;
}

export function makeSongOut(G: Graph): { out: Out; gain: GainNode; dispose: () => void } {
  G.ensureDelay();
  const c = G.ctx;
  const gain = c.createGain(); gain.gain.value = 1; gain.connect(G.musicIn);
  const wet = c.createGain(); wet.gain.value = 0.55; wet.connect(G.musicWetFocus);
  const dly = c.createGain(); dly.gain.value = 0.6; dly.connect(G.musicDelayFocus);
  return { out: { dry: gain, wet, dly, det: G.det }, gain, dispose: () => { gain.disconnect(); wet.disconnect(); dly.disconnect(); } };
}

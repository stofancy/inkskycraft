// 只混合录音。战场、配乐和动作提示各自控音量，执笔仅收暗远景。
export interface Graph {
  ctx: BaseAudioContext;
  musicIn: GainNode;
  musicFocus: GainNode;
  combatFocus: GainNode;
  sfxIn: GainNode;
  heroBus: GainNode;
  master: GainNode;
  lp: BiquadFilterNode;
  mixUntil: number;
  mixDepth: number;
  musicDuck: number;
}

export function buildGraph(ctx: BaseAudioContext): Graph {
  const master = ctx.createGain();
  const musicIn = ctx.createGain(), musicFocus = ctx.createGain();
  const combatFocus = ctx.createGain(), sfxIn = ctx.createGain(), heroBus = ctx.createGain();
  const lp = ctx.createBiquadFilter();
  lp.type = 'lowpass';
  lp.frequency.value = Math.min(20000, ctx.sampleRate * 0.45);
  lp.Q.value = -3;

  // 保留乐队原有的强弱与打击乐起音。只对齐奏、爆炸重叠的峰值做限制。
  const limiter = ctx.createDynamicsCompressor();
  limiter.threshold.value = -5;
  limiter.knee.value = 4;
  limiter.ratio.value = 14;
  limiter.attack.value = .002;
  limiter.release.value = .16;
  musicIn.connect(musicFocus).connect(limiter);
  combatFocus.connect(sfxIn).connect(lp).connect(limiter);
  heroBus.connect(limiter);
  limiter.connect(master).connect(ctx.destination);
  return { ctx, master, musicIn, musicFocus, combatFocus, sfxIn, heroBus, lp, mixUntil: 0, mixDepth: 1, musicDuck: 1 };
}

/** 台词、危险和反制出现时，压低战场声，乐队只轻退一层。 */
export function focusCue(g: Graph, hold: number, depth: number): void {
  const t = g.ctx.currentTime;
  const active = t < g.mixUntil;
  g.mixDepth = active ? Math.min(g.mixDepth, depth) : depth;
  g.mixUntil = Math.max(g.mixUntil, t + hold);
  const dip = (p: AudioParam, level: number) => {
    // 只用平滑的目标值，连续提示也能从当前增益接上。
    p.cancelScheduledValues(t);
    p.setTargetAtTime(level, t, .014);
    p.setTargetAtTime(1, g.mixUntil, .13);
  };
  dip(g.combatFocus.gain, g.mixDepth);
  dip(g.musicFocus.gain, 1 - .4 * (1 - g.mixDepth) * g.musicDuck);
}

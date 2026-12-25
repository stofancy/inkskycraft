// 只混合录音。战场、配乐和动作提示各自控音量，执笔仅收暗远景。
type Focus = 'action' | 'voice' | 'shout' | 'spell';
/** 喊话时配乐收 5 分贝，密集的战斗声收 6 分贝。收得再多，喊完放开时会听出一下抽动。 */
const SHOUT = { music: .56, battle: .5 };

export interface Graph {
  ctx: BaseAudioContext;
  musicIn: GainNode;
  musicFocus: GainNode;
  combatFocus: GainNode;
  sfxIn: GainNode;
  heroBus: GainNode;
  master: GainNode;
  lp: BiquadFilterNode;
  focus: Record<Focus, { until: number; depth: number }>;
  readonly mixUntil: number;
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
  const idle = () => ({ until: 0, depth: 1 });
  const focus = { action: idle(), voice: idle(), shout: idle(), spell: idle() };
  return {
    ctx, master, musicIn, musicFocus, combatFocus, sfxIn, heroBus, lp, focus, musicDuck: 1,
    get mixUntil() { return Math.max(focus.action.until, focus.voice.until, focus.shout.until, focus.spell.until); },
  };
}

/** 大招收住远处的爆炸，保留乐队。对白和操作提示才需要配乐让位。 */
export function focusCue(g: Graph, hold: number, depth: number, source: Focus = 'action'): void {
  const t = g.ctx.currentTime;
  const cue = g.focus[source];
  cue.depth = t < cue.until && hold > 0 ? Math.min(cue.depth, depth) : depth;
  cue.until = hold > 0 ? Math.max(cue.until, t + hold) : t;
  updateFocus(g);
}

/** 按各自结束时间恢复。短口令说完就还给乐队，关配音也不会提前放大泼墨中的爆炸声。 */
export function updateFocus(g: Graph): void {
  const t = g.ctx.currentTime;
  const { action, voice, shout, spell } = g.focus;
  const battle = g.combatFocus.gain, music = g.musicFocus.gain;
  battle.cancelScheduledValues(t);
  music.cancelScheduledValues(t);
  for (let at = t; at < Infinity;) {
    const prompt = Math.min(at < action.until ? action.depth : 1, at < voice.until ? voice.depth : 1);
    const ramp = at === t ? .014 : .13;
    const said = at < shout.until ? SHOUT : { music: 1, battle: 1 };
    battle.setTargetAtTime(Math.min(prompt, said.battle, at < spell.until ? spell.depth : 1), at, ramp);
    music.setTargetAtTime(Math.min(1 - .4 * (1 - prompt) * g.musicDuck, said.music), at, ramp);
    at = Math.min(action.until > at ? action.until : Infinity, voice.until > at ? voice.until : Infinity,
      shout.until > at ? shout.until : Infinity,
      spell.until > at ? spell.until : Infinity);
  }
}

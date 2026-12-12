import { EFFECTS, MUSIC_MAP, MUSIC_MATERIALS, SFX_MATERIALS, TAKES, VOICE_EVENTS, type Effect } from './materials';
import { focusCue, type Graph } from './engine';
import { SoundDirector, yieldTo } from './sfx';
import type { MusicId, Sfx, SoundOptions } from '../types';
import { publicURL } from '../core/assets';

interface Deck {
  el: HTMLAudioElement;
  gain: GainNode;
  stopTimer?: number;
}

type State = 'idle' | 'loading' | 'ready' | 'failed';
const clamp = (x: number, lo: number, hi: number) => Math.max(lo, Math.min(hi, x));

/** 配乐原速流式播放。所有短音取自录音，暂未加载的声音直接跳过。 */
export class SampleAudio {
  readonly status: Record<string, State> = {};
  readonly log: { event: string; material: string; time: number }[] = [];
  private director = new SoundDirector();
  private buffers = new Map<string, AudioBuffer>();
  private decks = new Map<MusicId, Deck>();
  private track: { deck: Deck; id: MusicId } | null = null;
  private voice?: AudioBufferSourceNode;
  private brush?: { src: AudioBufferSourceNode; gain: GainNode };
  private sequence: Record<string, number> = {};
  private lastVoice = -10;
  private lastCompanion = -10;
  private backgroundCount = 0;

  constructor(private G: Graph) {
    for (const m of MUSIC_MATERIALS) this.status[m.id] = 'idle';
  }

  async load() {
    // 开头的交互先就绪，避免几十个请求同时和第一首长曲抢带宽。
    const queue = SFX_MATERIALS.slice().sort((a, b) => priority(b.id) - priority(a.id));
    function priority(key: string) {
      return /^(menu_|roar_|brush_|shot_red_)/.test(key) ? 2 : key.endsWith('_1') ? 1 : 0;
    }
    const worker = async () => {
      for (let m = queue.shift(); m; m = queue.shift()) {
        this.status[m.id] = 'loading';
        try {
          const r = await fetch(publicURL(m.url));
          if (!r.ok) throw Error(String(r.status));
          this.buffers.set(m.id, await this.G.ctx.decodeAudioData(await r.arrayBuffer()));
          this.status[m.id] = 'ready';
        } catch {
          this.status[m.id] = 'failed';
        }
      }
    };
    await Promise.all(Array.from({ length: 6 }, worker));
  }

  private record(event: string, material: string) {
    this.log.push({ event, material, time: this.G.ctx.currentTime });
    if (this.log.length > 120) this.log.shift();
  }

  private deckFor(id: MusicId): Deck {
    const existing = this.decks.get(id);
    if (existing) return existing;
    const material = MUSIC_MATERIALS.find(m => m.id === 'music:' + id)!;
    const el = new Audio();
    el.preload = 'auto';
    el.crossOrigin = 'anonymous';
    el.loop = MUSIC_MAP[id].loop;
    this.status[material.id] = 'loading';
    el.addEventListener('canplay', () => { this.status[material.id] = 'ready'; });
    el.addEventListener('error', () => { this.status[material.id] = 'failed'; });
    el.src = publicURL(material.url);
    const ctx = this.G.ctx as AudioContext;
    const gain = ctx.createGain();
    gain.gain.value = 0;
    ctx.createMediaElementSource(el).connect(gain).connect(this.G.musicIn);
    const deck = { el, gain };
    this.decks.set(id, deck);
    return deck;
  }

  get playing() { return this.track; }

  music(id: MusicId | null, fade: number) {
    // 竞渡重试要从头播放，哪怕同一首曲子正停在暂停页。
    if (id && id !== 'race' && this.track?.id === id && !this.track.deck.el.ended) return;
    const old = this.track?.deck;
    const t = this.G.ctx.currentTime;
    const dur = Math.max(.04, fade);
    this.track = null;
    if (old) {
      old.gain.gain.cancelScheduledValues(t);
      old.gain.gain.setTargetAtTime(0, t, dur / 4);
      old.stopTimer = window.setTimeout(() => {
        if (this.track?.deck !== old) old.el.pause();
      }, (dur + .1) * 1000);
    }
    if (!id) return;
    const deck = this.deckFor(id);
    clearTimeout(deck.stopTimer);
    // 护送结束后续上晓山的乐句，避免重播刚听过的开头。
    const resumeStage = id === 'stage1' && old === this.decks.get('raid') && old !== undefined;
    if (!resumeStage) deck.el.currentTime = 0;
    deck.gain.gain.cancelScheduledValues(t);
    deck.gain.gain.setValueAtTime(0, t);
    deck.gain.gain.linearRampToValueAtTime(1, t + dur);
    this.track = { deck, id };
    this.resumeMusic();
    this.record('music:' + id, 'music:' + id);
  }

  pauseMusic() {
    for (const { el } of this.decks.values()) el.pause();
  }

  resumeMusic() {
    const el = this.track?.deck.el;
    if (!document.hidden && el?.paused && !el.ended && !el.error) {
      void el.play().catch(() => { /* 首次交互后重试 */ });
    }
  }

  /** 笔停时纸面安静。只有实际移动才逐渐带出摩擦声。 */
  setBrushLoop(active: boolean, speed: number) {
    const { ctx, heroBus } = this.G;
    const t = ctx.currentTime;
    if (!active) {
      if (!this.brush) return;
      const { src, gain } = this.brush;
      this.brush = undefined;
      gain.gain.setTargetAtTime(0, t, .023);
      src.stop(t + .13);
      return;
    }
    if (!this.brush) {
      const b = this.buffers.get('brush_loop_1');
      if (!b) return;
      const src = ctx.createBufferSource(), gain = ctx.createGain();
      src.buffer = b;
      src.loop = true;
      gain.gain.value = 0;
      src.connect(gain).connect(heroBus);
      src.onended = () => { src.disconnect(); gain.disconnect(); };
      src.start();
      this.brush = { src, gain };
    }
    // 竞渡靠每次触灯的声音指路，连续运笔的纸面摩擦退到后面。
    const level = this.track?.id === 'race' ? .14 : .42;
    this.brush.gain.gain.setTargetAtTime(level * clamp(speed / 670, 0, 1), t, .025);
  }

  private speak(id: string, variants: string[], level: number) {
    const { ctx, heroBus } = this.G;
    const t = ctx.currentTime;
    const companion = id.startsWith('companion:');
    if (companion) {
      if (this.voice || t < this.G.mixUntil || t - this.lastCompanion < 10 || t - this.lastVoice < 4) return;
    } else if (!id.startsWith('boss:') && t - this.lastCompanion > .05 && (this.voice || t - this.lastVoice < 2)) return;
    const n = this.sequence[id] ?? 0;
    const key = variants[n % variants.length];
    const b = this.buffers.get(key);
    if (!b) return;
    this.sequence[id] = n + 1;
    this.lastVoice = t;
    if (companion) this.lastCompanion = t;
    this.voice?.stop();
    const src = ctx.createBufferSource(), gain = ctx.createGain();
    src.buffer = b;
    gain.gain.value = level * (companion ? .74 : .88);
    src.connect(gain).connect(heroBus);
    this.voice = src;
    src.onended = () => {
      src.disconnect();
      gain.disconnect();
      if (this.voice === src) this.voice = undefined;
    };
    src.start();
    focusCue(this.G, Math.min(1.8, b.duration), .38);
    this.record(id, key);
  }

  sfx(id: Sfx, opts: SoundOptions = {}) {
    const level = clamp(opts.vol ?? 1, 0, 2);
    if (!Number.isFinite(level) || level <= 0) return;
    const voices = VOICE_EVENTS[id];
    if (voices) return this.speak(id, voices, level);
    const effect = id as Effect, at = this.G.ctx.currentTime;
    // 落印有时排在收笔之后。次要声音等本轮动作处理完，仍按触发时间判断，避免慢帧漏掉叠声。
    if (yieldTo[effect]) queueMicrotask(() => this.playEffect(effect, level, opts, at));
    else this.playEffect(effect, level, opts, at);
  }

  private playEffect(id: Effect, level: number, opts: SoundOptions, at: number) {
    const key = EFFECTS[id];
    if (!key) return;
    const { ctx } = this.G;
    const cue = this.director.cue(id, key, at);
    if (!cue || (!cue.foreground && this.backgroundCount >= 8)) return;
    const count = TAKES[key];
    const n = opts.take ? opts.take - 1 : this.sequence[key] ?? 0;
    // 只允许同一种声音的另一条录音补位。
    for (let i = 0; i < count; i++) {
      const index = (n + i) % count;
      const take = key + '_' + (index + 1);
      const b = this.buffers.get(take);
      if (!b) continue;
      this.sequence[key] = index + 1;
      const src = ctx.createBufferSource(), gain = ctx.createGain();
      src.buffer = b;
      gain.gain.value = level * cue.gain;
      src.connect(gain);
      const dest = cue.foreground ? this.G.heroBus : this.G.combatFocus;
      const pan = opts.pan && Number.isFinite(opts.pan) ? ctx.createStereoPanner() : null;
      if (pan) {
        pan.pan.value = clamp(opts.pan!, -.85, .85);
        gain.connect(pan).connect(dest);
      } else gain.connect(dest);
      if (!cue.foreground) this.backgroundCount++;
      src.onended = () => {
        if (!cue.foreground) this.backgroundCount--;
        src.disconnect();
        gain.disconnect();
        pan?.disconnect();
      };
      if (cue.focus) focusCue(this.G, ...cue.focus);
      src.start();
      this.record(id, take);
      break;
    }
  }
}

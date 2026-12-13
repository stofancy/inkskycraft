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

interface Track { deck: Deck; id: MusicId }

type State = 'idle' | 'loading' | 'ready' | 'failed';
const clamp = (x: number, lo: number, hi: number) => Math.max(lo, Math.min(hi, x));

/** 配乐原速流式播放。音效和配音只播放音频文件，暂未加载的声音直接跳过。 */
export class SampleAudio {
  readonly status: Record<string, State> = {};
  readonly log: { event: string; material: string; time: number }[] = [];
  private director = new SoundDirector();
  private buffers = new Map<string, AudioBuffer>();
  private decks = new Map<MusicId, Deck>();
  private track: Track | null = null;
  private pending?: Track & { fade: number };
  private readonly actionBus: GainNode;
  private voice?: AudioBufferSourceNode;
  private voiceGain?: GainNode;
  private brush?: { src: AudioBufferSourceNode; gain: GainNode };
  private oars?: { src: AudioBufferSourceNode; gain: GainNode };
  private sequence: Record<string, number> = {};
  private lastVoice = -10;
  private lastCompanion = -10;
  private backgroundCount = 0;

  constructor(private G: Graph) {
    this.actionBus = G.ctx.createGain();
    this.actionBus.connect(G.heroBus);
    for (const m of MUSIC_MATERIALS) this.status[m.id] = 'idle';
  }

  async load() {
    // 开头的交互先就绪，避免几十个请求同时和第一首长曲抢带宽。
    const queue = SFX_MATERIALS.slice().sort((a, b) => priority(b.id) - priority(a.id));
    function priority(key: string) {
      if (key === 'xiaoman-bridge') return 3;
      if (key === 'xiaoman-cross') return 2;
      if (key.startsWith('mantra_hit_')) return 1; // 五个落字按顺序连用。
      if (key === 'ending_oars_1') return -1;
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
    el.oncanplay = () => { this.status[material.id] = 'ready'; };
    el.onplaying = () => {
      const next = this.pending;
      if (next?.deck.el === el && !el.paused) this.crossfade(next, next.fade);
    };
    el.onerror = () => {
      this.status[material.id] = 'failed';
      if (this.pending?.deck.el === el) this.pending = undefined;
    };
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
    if (id === 'title') this.stopVoice();
    // 提前离开「循声寻舟」时收住水声，即使尾声配乐还没加载完。
    if (this.oars && id !== 'ending') {
      const t = this.G.ctx.currentTime;
      this.oars.gain.gain.setTargetAtTime(0, t, .045);
      this.oars.src.stop(t + .26);
      this.oars = undefined;
    }
    if (this.pending) {
      if (this.pending.id === id) return this.resumeMusic();
      const { id: stale, deck } = this.pending;
      this.pending = undefined;
      // 菜单中迅速改选时停止旧下载，避免占用带宽或稍后抢播。
      const el = deck.el;
      el.oncanplay = el.onplaying = el.onerror = null;
      el.removeAttribute('src');
      el.load();
      deck.gain.disconnect();
      this.decks.delete(stale);
      this.status['music:' + stale] = 'idle';
    }
    // 竞渡重试要从头播放，哪怕同一首曲子正停在暂停页。
    if (id && id !== 'race' && this.track?.id === id && !this.track.deck.el.ended) return this.resumeMusic();
    if (!id) return this.crossfade(null, fade);
    const deck = this.deckFor(id);
    if (deck.el.error) return;
    clearTimeout(deck.stopTimer);
    // 护送结束后续上晓山的乐句，避免重播刚听过的开头。
    if (!(id === 'stage1' && this.track?.id === 'raid')) deck.el.currentTime = 0;
    // 首次加载的曲目先静音起播。旧曲保持原音量，直到浏览器真正开始播放新曲。
    // 离线渲染的录音已全数解码，直接在当前音频帧交接。
    if (this.status['music:' + id] === 'loading') {
      this.pending = { deck, id, fade };
      this.resumeMusic();
    } else this.crossfade({ deck, id }, fade);
  }

  private crossfade(next: Track | null, fade: number) {
    const old = this.track?.deck;
    const t = this.G.ctx.currentTime;
    const dur = Math.max(.04, fade);
    this.pending = undefined;
    this.track = next;
    if (old && old !== next?.deck) {
      const gain = old.gain.gain;
      gain.cancelAndHoldAtTime?.(t) ?? gain.cancelScheduledValues(t);
      gain.setTargetAtTime(0, t, dur / 4);
      old.stopTimer = window.setTimeout(() => {
        if (this.track?.deck !== old) old.el.pause();
      }, (dur + .1) * 1000);
    }
    if (!next) return;
    const { deck, id } = next;
    deck.gain.gain.cancelScheduledValues(t);
    deck.gain.gain.setValueAtTime(0, t);
    deck.gain.gain.linearRampToValueAtTime(1, t + dur);
    this.resumeMusic();
    this.record('music:' + id, 'music:' + id);
  }

  pauseMusic() {
    for (const { el } of this.decks.values()) el.pause();
  }

  resumeMusic() {
    if (document.hidden) return;
    for (const song of [this.track, this.pending]) {
      const el = song?.deck.el;
      if (el?.paused && !el.ended && !el.error) void el.play().catch(() => { /* 首次交互后重试 */ });
    }
  }

  /** 笔停时纸面安静。只有实际移动才逐渐带出摩擦声。 */
  setBrushLoop(active: boolean, speed: number) {
    const { ctx } = this.G;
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
      src.connect(gain).connect(this.actionBus);
      src.onended = () => { src.disconnect(); gain.disconnect(); };
      src.start();
      this.brush = { src, gain };
    }
    // 竞渡靠每次触灯的声音指路，连续运笔的纸面摩擦退到后面。
    const level = (this.pending ?? this.track)?.id === 'race' ? .14 : .42;
    this.brush.gain.gain.setTargetAtTime(level * clamp(speed / 670, 0, 1), t, .025);
  }

  stopVoice() {
    if (!this.voice) return;
    const t = this.G.ctx.currentTime;
    this.voiceGain?.gain.setTargetAtTime(0, t, .004);
    this.voice.stop(t + .025);
    this.voice = undefined;
    this.voiceGain = undefined;
    this.actionBus.gain.cancelScheduledValues(t);
    this.actionBus.gain.setTargetAtTime(1, t, .025);
    // 关配音或离开战场后，别让被打断的台词继续压低配乐和战场音。
    if (t < this.G.mixUntil) {
      this.G.mixUntil = t;
      for (const bus of [this.G.musicFocus, this.G.combatFocus]) {
        bus.gain.cancelScheduledValues(t);
        bus.gain.setTargetAtTime(1, t, .025);
      }
    }
  }

  private speak(id: string, variants: string[], level: number) {
    const { ctx, heroBus } = this.G;
    const t = ctx.currentTime;
    const companion = id.startsWith('companion:');
    const line = id.startsWith('line:');
    if (companion) {
      if (this.voice || t < this.G.mixUntil || t - this.lastCompanion < 10 || t - this.lastVoice < 4) return;
    } else if (!line && !id.startsWith('boss:') && t - this.lastCompanion > .05 && (this.voice || t - this.lastVoice < 4)) return;
    const n = this.sequence[id] ?? 0;
    const key = variants[n % variants.length];
    const b = this.buffers.get(key);
    if (!b) return;
    this.sequence[id] = n + 1;
    this.lastVoice = t;
    if (companion) this.lastCompanion = t;
    // 剧情台词跟随场上事件，遇到还未念完的短口令时先淡出旧声。
    if (this.voice) this.stopVoice();
    const src = ctx.createBufferSource(), gain = ctx.createGain();
    src.buffer = b;
    gain.gain.value = level * (companion ? .74 : line ? 1 : .88);
    // 只给整句对白留空间。过桥时兽吼仍在，鲲说完最后一个字再放开入水声。
    if (line) {
      const p = this.actionBus.gain;
      p.cancelScheduledValues(t);
      p.setTargetAtTime(.53, t, .038);
      p.setTargetAtTime(1, t + Math.max(.1, b.duration - .2), .1);
    }
    src.connect(gain).connect(heroBus);
    this.voice = src;
    this.voiceGain = gain;
    src.onended = () => {
      src.disconnect();
      gain.disconnect();
      if (this.voice === src) {
        this.voice = undefined;
        this.voiceGain = undefined;
      }
    };
    src.start();
    focusCue(this.G, Math.min(line ? 3 : 1.8, b.duration), line ? .27 : .38);
    this.record(id, key);
  }

  sfx(id: Sfx, opts: SoundOptions = {}, voiceEnabled = true) {
    const level = clamp(opts.vol ?? 1, 0, 2);
    if (!Number.isFinite(level) || level <= 0) return;
    const voices = VOICE_EVENTS[id];
    if (voiceEnabled && voices) this.speak(id, voices, level);
    const effect = id as Effect, at = this.G.ctx.currentTime;
    // 落印有时排在收笔之后。次要声音等本轮动作处理完，仍按触发时间判断，避免慢帧漏掉叠声。
    if (yieldTo[effect]) queueMicrotask(() => this.playEffect(effect, level, opts, at));
    else this.playEffect(effect, level, opts, at);
  }

  private playEffect(id: Effect, level: number, opts: SoundOptions, at: number) {
    const key = EFFECTS[id];
    if (!key) return;
    const { ctx } = this.G;
    const count = TAKES[key];
    const n = opts.take ? opts.take - 1 : this.sequence[key] ?? 0;
    // 只允许同一种声音的另一条录音补位。
    for (let i = 0; i < count; i++) {
      const index = (n + i) % count;
      const take = key + '_' + (index + 1);
      const b = this.buffers.get(take);
      if (!b) continue;
      // 缺录音时不占用发声间隔，否则连射会一直把刚就绪的第一声挡住。
      const cue = this.director.cue(id, key, at);
      if (!cue || (!cue.foreground && this.backgroundCount >= 8)) return;
      this.sequence[key] = index + 1;
      const src = ctx.createBufferSource(), gain = ctx.createGain();
      src.buffer = b;
      gain.gain.value = level * cue.gain;
      if (cue.trim) gain.gain.setTargetAtTime(0, ctx.currentTime + cue.trim[1], .065);
      src.connect(gain);
      // 决死倒计时不会等剧情台词说完，短锣绕过对白对动作声的衰减。
      const dest = id === 'move:deathbomb' ? this.G.heroBus : cue.foreground ? this.actionBus : this.G.combatFocus;
      const pan = opts.pan && Number.isFinite(opts.pan) ? ctx.createStereoPanner() : null;
      if (pan) {
        pan.pan.value = clamp(opts.pan!, -.85, .85);
        gain.connect(pan).connect(dest);
      } else gain.connect(dest);
      if (id === 'ending_oars') this.oars = { src, gain };
      if (!cue.foreground) this.backgroundCount++;
      src.onended = () => {
        if (this.oars?.src === src) this.oars = undefined;
        if (!cue.foreground) this.backgroundCount--;
        src.disconnect();
        gain.disconnect();
        pan?.disconnect();
      };
      if (cue.focus) focusCue(this.G, ...cue.focus);
      src.start(0, cue.trim?.[0] ?? 0);
      this.record(id, take);
      break;
    }
  }
}

import { AMBIENCE, EFFECTS, MUSIC_MAP, MUSIC_MATERIALS, SFX_MATERIALS, TAKE_IDS, VOICE_EVENTS, type Effect, type Place } from './materials';
import { focusCue, type Graph } from './engine';
import { SoundDirector, SWELL, yieldTo } from './sfx';
import { DialogueVoice } from './dialogue-voice';
import type { DialogueVoiceState, MusicId, Sfx, SoundOptions } from '../types';
import { publicURL } from '../core/assets';

interface Deck {
  el: HTMLAudioElement;
  source: MediaElementAudioSourceNode;
  gain: GainNode;
  stopTimer?: number;
}

interface Track { deck: Deck; id: MusicId }

type State = 'idle' | 'loading' | 'ready' | 'failed';
const clamp = (x: number, lo: number, hi: number) => Math.max(lo, Math.min(hi, x));
const TRIM_FADE = .065;

// 每四分之一段取一次正弦。两首曲子的总能量在交接时接近平稳，切歌中途再切也能接住当前音量。
const FADE = [0, .382683, .707107, .92388, 1];
function fadeDeck(gain: AudioParam, enter: boolean, t: number, duration: number) {
  const from = gain.value;
  gain.cancelScheduledValues(t);
  gain.setValueAtTime(from, t);
  for (let step = 1; step <= 4; step++) {
    const level = enter ? from + (1 - from) * FADE[step] : from * FADE[4 - step];
    gain.linearRampToValueAtTime(level, t + duration * step / 4);
  }
}

/** 配乐原速流式播放。音效和配音只播放音频文件，暂未加载的声音直接跳过。 */
export class SampleAudio {
  readonly status: Record<string, State> = {};
  readonly log: { event: string; material: string; time: number }[] = [];
  private director = new SoundDirector();
  private buffers = new Map<string, AudioBuffer>();
  private decks = new Map<MusicId, Deck>();
  private track: Track | null = null;
  private pending?: Track & { fade: number };
  private prepared?: MusicId;
  /** 正在收尾的旧曲到这一刻静下来，新曲等到这时再起。 */
  private quietAt = 0;
  private held = false;
  private readonly actionBus: GainNode;
  private voice?: AudioBufferSourceNode;
  private voiceGain?: GainNode;
  private dialogueVoice?: DialogueVoice;
  private brush?: { src: AudioBufferSourceNode; filter: BiquadFilterNode; gain: GainNode; pressure: number };
  private ambience?: { clip: Place; src: AudioBufferSourceNode; gain: GainNode };
  private place?: Place;
  private oars?: { src: AudioBufferSourceNode; gain: GainNode };
  private sequence: Record<string, number> = {};
  private lastVoice = -10;
  private lastCompanion = -10;

  constructor(private G: Graph) {
    this.actionBus = G.ctx.createGain();
    this.actionBus.connect(G.heroBus);
    for (const m of MUSIC_MATERIALS) this.status[m.id] = 'idle';
  }

  async load() {
    // 开头的交互先就绪，避免几十个请求同时和第一首长曲抢带宽。
    const queue = SFX_MATERIALS.slice().sort((a, b) => priority(b.id) - priority(a.id));
    function priority(key: string) {
      if (/^(menu_|xiaoman-bridge|bridge_break_|water_1)/.test(key)) return 3;
      if (/^(xiaoman-(cross|clear|return)|plank_|safe_|counter_fail_|laser_|roar_|brush_)/.test(key)) return 2;
      // 连射时先备好三色、命中和击破的第一声，再补齐轮换录音。
      if (/^(shot_\w+|hit|hit_\w+|explode_[sml])_1$/.test(key) || key === 'paper_cut_2') return 2;
      if (key.startsWith('mantra_hit_')) return 1; // 五个落字按顺序连用。
      if (/^(ending_oars|cloud_tow|paper_swift|boat_free|light_street|join_wings|return_names|bind_sky)_/.test(key)) return -1;
      return key.endsWith('_1') ? 1 : 0;
    }
    const worker = async () => {
      for (let m = queue.shift(); m; m = queue.shift()) {
        this.status[m.id] = 'loading';
        try {
          const r = await fetch(publicURL(m.url));
          if (!r.ok) throw Error(String(r.status));
          this.buffers.set(m.id, await this.G.ctx.decodeAudioData(await r.arrayBuffer()));
          this.status[m.id] = 'ready';
          // 进关时风水声可能还没下载完，好了再接上。
          if (this.place && m.id === this.place && this.track && !this.track.deck.el.paused) this.setAmbience(this.place);
        } catch {
          this.status[m.id] = 'failed';
        }
      }
    };
    await Promise.all(Array.from({ length: 6 }, worker));
  }

  private ensureDialogue(enabled: boolean): DialogueVoice {
    if (!this.dialogueVoice) {
      this.dialogueVoice = new DialogueVoice(
        this.G.ctx, this.G.heroBus, enabled,
        playing => focusCue(this.G, playing ? 12 : 0, playing ? .46 : 1, 'voice'),
        (event, material) => this.record(event, material),
      );
    } else this.dialogueVoice.setEnabled(enabled);
    return this.dialogueVoice;
  }

  playDialogue(id: string, text: string, enabled = true): DialogueVoiceState | null {
    return this.ensureDialogue(enabled).play(id, text);
  }

  prefetchDialogue(lines: readonly { id: string; text: string }[], enabled = true): void {
    this.ensureDialogue(enabled).prefetch(lines);
  }

  stopDialogue(): void {
    this.dialogueVoice?.stop();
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
      if (next?.deck.el === el && !el.paused) this.enter(next);
    };
    const ctx = this.G.ctx as AudioContext;
    const gain = ctx.createGain();
    gain.gain.value = 0;
    const source = ctx.createMediaElementSource(el);
    source.connect(gain).connect(this.G.musicIn);
    const deck = { el, gain, source };
    this.decks.set(id, deck);
    el.onerror = () => {
      // 仅丢弃坏掉的播放器。旧曲继续响，同一场景下次进入时可恢复。
      if (this.pending?.deck === deck) this.pending = undefined;
      if (this.track?.deck === deck) this.track = null;
      this.releaseDeck(id, deck);
      this.releaseIdleDecks();
      this.status[material.id] = 'failed';
    };
    el.src = publicURL(material.url);
    return deck;
  }

  private releaseDeck(id: MusicId, deck: Deck) {
    const { el, source, gain } = deck;
    clearTimeout(deck.stopTimer);
    el.oncanplay = el.onplaying = el.onerror = null;
    el.pause();
    el.removeAttribute('src');
    el.load();
    source.disconnect();
    gain.disconnect();
    this.decks.delete(id);
    this.status['music:' + id] = 'idle';
  }

  private get inDawnInterlude() {
    const song = this.track ?? this.pending;
    return song && MUSIC_MAP[song.id].dawnInterlude;
  }

  private releaseIdleDecks() {
    // 断桥和纸龙战后回到原乐句。离线混音用的是预解码缓存，无媒体播放器可回收。
    for (const [id, deck] of this.decks) {
      if (!deck.source || deck.stopTimer !== undefined || deck === this.track?.deck || deck === this.pending?.deck || id === this.prepared) continue;
      if (id === 'stage1' && this.inDawnInterlude) continue;
      this.releaseDeck(id, deck);
    }
  }

  get playing() { return this.track; }

  songTime(id: MusicId) {
    if (this.pending?.id === id) return 'waiting';
    const el = this.track?.id === id ? this.track.deck.el : undefined;
    return el && !el.ended && !el.error ? el.currentTime : undefined;
  }

  /** 风声、水声循环垫在战斗底下，喊话时和战斗声一起让开。暂停时收住。 */
  private setAmbience(clip: Place | undefined) {
    if (this.ambience?.clip === clip) return;
    const { ctx } = this.G, t = ctx.currentTime, old = this.ambience;
    this.ambience = undefined;
    if (old) {
      old.gain.gain.setTargetAtTime(0, t, .4);
      old.src.stop(t + 2.4);
    }
    const b = clip && this.buffers.get(clip);
    if (!clip || !b) return;
    const src = ctx.createBufferSource(), gain = ctx.createGain();
    src.buffer = b;
    src.loop = true;
    gain.gain.value = 0;
    gain.gain.setTargetAtTime(1, t, .6);
    src.connect(gain).connect(this.G.combatFocus);
    src.onended = () => { src.disconnect(); gain.disconnect(); };
    src.start();
    this.ambience = { clip, src, gain };
  }

  prepareMusic(id: MusicId) {
    this.prepared = id;
    this.deckFor(id);
  }

  music(id: MusicId | null, fade: number) {
    // 先收旧曲再起新曲时，预先下载的那首要留到真正起播。
    if (id) this.prepared = undefined;
    // 首领登场前收掉配乐，人还在原地，风声水声接着响。
    if (id) this.place = AMBIENCE[id];
    this.setAmbience(this.place);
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
      if (stale !== id) this.releaseDeck(stale, deck);
    }
    // 竞渡重试要从头播放，哪怕同一首曲子正停在暂停页。
    if (id && id !== 'race' && this.track?.id === id && !this.track.deck.el.ended) return this.resumeMusic();
    if (!id) return this.crossfade(null, fade);
    const deck = this.deckFor(id);
    if (deck.el.error) return;
    const t = this.G.ctx.currentTime, back = deck.stopTimer !== undefined && !deck.el.paused;
    clearTimeout(deck.stopTimer);
    deck.stopTimer = undefined;
    // 刚收到一半又切回来，从当前音量接着响。竞渡仍从头起。
    if (back && id !== 'race') return this.crossfade({ deck, id }, fade);
    // 断桥护送或纸龙巡检结束后，接回晓山的乐句。
    if (!(id === 'stage1' && this.inDawnInterlude)) deck.el.currentTime = 0;
    // 两首曲子速度和调都不同，叠着响会打架。旧曲马上收，静下来新曲再从第一拍进，没下载完也不拖着旧曲。
    // 贴着动作的硬切（首领换段、龙冲出画卷）旧曲早已收完，当场就进。
    const cut = fade <= .1, out = cut ? .04 : Math.min(fade, .4);
    if (this.track) this.crossfade(null, out);
    else if (this.quietAt > t + out) this.hush(out);
    if (cut) this.quietAt = t;
    if (this.status['music:' + id] !== 'loading' && this.quietAt <= t) return this.enter({ deck, id, fade });
    const next = this.pending = { deck, id, fade };
    if (this.quietAt <= t) return this.resumeMusic();
    window.setTimeout(() => {
      if (this.pending !== next || this.held) return;
      if (this.status['music:' + id] === 'loading') this.resumeMusic();
      else this.enter(next);
    }, (this.quietAt - t) * 1000);
  }

  /** 新曲从头起要听得到第一拍，从半句接回来的慢慢浮出来。 */
  private enter({ deck, id, fade }: Track & { fade: number }) {
    this.crossfade({ deck, id }, deck.el.currentTime > .3 ? fade : Math.min(fade, .1));
  }

  /** 还在慢慢收的旧曲提前收完。 */
  private hush(dur: number) {
    const t = this.G.ctx.currentTime;
    for (const deck of this.decks.values()) if (deck.stopTimer !== undefined) this.retire(deck, t, dur);
  }

  private retire(deck: Deck, t: number, dur: number) {
    clearTimeout(deck.stopTimer);
    fadeDeck(deck.gain.gain, false, t, dur);
    this.quietAt = t + dur;
    deck.stopTimer = window.setTimeout(() => {
      deck.stopTimer = undefined;
      if (this.track?.deck !== deck) deck.el.pause();
      this.releaseIdleDecks();
    }, (dur + .1) * 1000);
  }

  private crossfade(next: Track | null, fade: number) {
    const old = this.track?.deck;
    const t = this.G.ctx.currentTime;
    const dur = Math.max(.04, fade);
    this.pending = undefined;
    this.track = next;
    if (old && old !== next?.deck) this.retire(old, t, dur);
    if (!next) return;
    const { deck, id } = next;
    fadeDeck(deck.gain.gain, true, t, dur);
    this.resumeMusic();
    this.record('music:' + id, 'music:' + id);
  }

  pauseMusic() {
    this.held = true;
    this.setAmbience(undefined);
    for (const { el } of this.decks.values()) el.pause();
  }

  resumeMusic() {
    if (document.hidden) return;
    this.held = false;
    this.setAmbience(this.place);
    // 旧曲还没静下来时，等着的那首先不起。
    for (const song of [this.track, this.G.ctx.currentTime >= this.quietAt - .02 ? this.pending : undefined]) {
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
    const pressure = Number.isFinite(speed) ? clamp(speed / 920, 0, 1) : 0;
    if (!this.brush) {
      if (!pressure) return;
      const b = this.buffers.get('brush_loop_1');
      if (!b) return;
      const src = ctx.createBufferSource(), gain = ctx.createGain(), filter = ctx.createBiquadFilter();
      src.buffer = b;
      src.loop = true;
      filter.type = 'lowpass';
      filter.frequency.value = 1800;
      filter.Q.value = -3;
      gain.gain.value = 0;
      src.connect(filter).connect(gain).connect(this.actionBus);
      src.onended = () => { src.disconnect(); filter.disconnect(); gain.disconnect(); };
      src.start();
      this.brush = { src, filter, gain, pressure: 0 };
    }
    // 慢描可听见贴纸的沙声，快划才放出笔锋的高频。停笔必须完全安静，乐队保持原速。
    const brush = this.brush;
    if (pressure === brush.pressure || (pressure > 0 && brush.pressure > 0 && Math.abs(pressure - brush.pressure) < .015)) return;
    brush.pressure = pressure;
    brush.filter.frequency.setTargetAtTime(1800 + 9400 * pressure, t, .034);
    // 竞渡靠每次触灯的声音指路，连续运笔的纸面摩擦退到后面。
    const level = (this.pending ?? this.track)?.id === 'race' ? .16 : .52;
    brush.gain.gain.setTargetAtTime(level * Math.sqrt(pressure), t, .025);
  }

  stopVoice() {
    this.dialogueVoice?.stop();
    if (!this.voice) return;
    const t = this.G.ctx.currentTime;
    this.voiceGain?.gain.setTargetAtTime(0, t, .004);
    this.voice.stop(t + .025);
    this.voice = undefined;
    this.voiceGain = undefined;
    this.actionBus.gain.cancelScheduledValues(t);
    this.actionBus.gain.setTargetAtTime(1, t, .025);
    focusCue(this.G, 0, 1, 'voice');
    focusCue(this.G, 0, 1, 'shout');
  }

  private voiceRank = 0;
  private lastGrunt: Record<string, number> = {};

  private speak(id: string, variants: string[], level: number, pan: number, clip?: SoundOptions['clip']) {
    const { ctx, heroBus } = this.G;
    const t = ctx.currentTime;
    const companion = id.startsWith('companion:');
    const shout = id.startsWith('shout:'), line = shout || id.startsWith('line:');
    const grunt = id.startsWith('grunt:');
    // 同一时刻只有一个人说话。自机大招压过首领，首领压过口令，语气声谁也不压。
    const rank = /^shout:(ult|cannon|deathbomb)/.test(id) ? 4 : line ? 3 : companion ? 1 : grunt ? 0 : 2;
    if (this.voice && this.voiceRank > rank) return;
    if (grunt) {
      if (this.voice || t < this.G.mixUntil || t - this.lastVoice < 2.5 || t - (this.lastGrunt[id.split('-')[0]] ?? -99) < 7) return;
      this.lastGrunt[id.split('-')[0]] = t;
    } else if (companion) {
      if (this.voice || t < this.G.mixUntil || t - this.lastCompanion < 10 || t - this.lastVoice < 4) return;
    } else if (!line && t - this.lastCompanion > .05 && (this.voice || t - this.lastVoice < 4)) return;
    // 一条口令暂时不可用时，仍可轮到同一动作的另一条。剧情对白不能拿别句补。
    const first = this.sequence[id] ?? 0;
    let n = first;
    while (n < first + variants.length && !this.buffers.has(variants[n % variants.length])) n++;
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
    gain.gain.value = level * (line ? 1 : .88);
    // 口令半秒就说完，后面是山谷回声，战斗声不用一直让着。
    const { from = 0, to = b.duration, said = Math.min(line ? Infinity : .7, b.duration - .2) } = clip ?? {};
    if (from) { gain.gain.setValueAtTime(0, t); gain.gain.linearRampToValueAtTime(level, t + .008); }
    // 下一拍会从这里接着喊。战场被执笔放慢时它来得晚，这一拍先收干净，别漏出下一个字头。
    if (to < b.duration) gain.gain.setTargetAtTime(0, t + to - from, .008);
    // 口令与出招常在同帧，起音后让开第一个字。整句对白留到尾字再放开动作声。
    const p = this.actionBus.gain;
    p.cancelScheduledValues(t);
    p.setTargetAtTime(line ? .5 : .74, t, .038);
    p.setTargetAtTime(1, t + Math.max(.1, said - from), .1);
    src.connect(gain);
    // 伙伴从出手的一翼喊话。对白和主角口令留在中间，避免触屏横持时偏到单侧。
    const side = companion ? ctx.createStereoPanner() : null;
    if (side) {
      // 单声道经等功率声像器居中时每侧约低 3 dB。与直接居中的主角口令对齐。
      if (b.numberOfChannels === 1) gain.gain.value *= Math.SQRT2;
      side.pan.value = Number.isFinite(pan) ? clamp(pan, -.42, .42) : 0;
      gain.connect(side).connect(heroBus);
    } else gain.connect(heroBus);
    this.voice = src;
    this.voiceRank = rank;
    this.voiceGain = gain;
    src.onended = () => {
      src.disconnect();
      gain.disconnect();
      side?.disconnect();
      if (this.voice === src) {
        this.voice = undefined;
        this.voiceGain = undefined;
      }
    };
    src.start(0, from, to - from + .05);
    // 两拍之间不放开配乐，免得一收一放地喘。
    if (shout) focusCue(this.G, (to < b.duration ? to + .05 : said) - from, 1, 'shout');
    else if (!grunt) focusCue(this.G, line ? Math.min(3, b.duration) : said + .2, line ? .27 : .38, 'voice');
    this.record(id, key);
  }

  sfx(id: Sfx, opts: SoundOptions = {}, voiceEnabled = true) {
    const level = clamp(opts.vol ?? 1, 0, 2);
    if (!Number.isFinite(level) || level <= 0) return;
    const voices = VOICE_EVENTS[id];
    if (voiceEnabled && voices) this.speak(id, voices, level, opts.pan ?? 0, opts.clip);
    const effect = id as Effect, at = this.G.ctx.currentTime;
    // 落印有时排在收笔之后。次要声音等本轮动作处理完，仍按触发时间判断，避免慢帧漏掉叠声。
    if (yieldTo[effect]) queueMicrotask(() => this.playEffect(effect, level, opts, at));
    else this.playEffect(effect, level, opts, at);
  }

  private playEffect(id: Effect, level: number, opts: SoundOptions, at: number) {
    const key = EFFECTS[id];
    if (!key) return;
    const { ctx } = this.G;
    const takes = TAKE_IDS[key];
    const n = opts.take ? opts.take - 1 : this.sequence[key] ?? 0;
    // 只允许同一种声音的另一条录音补位。
    for (let i = 0; i < takes.length; i++) {
      const index = (n + i) % takes.length;
      const take = takes[index];
      const b = this.buffers.get(take);
      if (!b) continue;
      // 缺录音时不占用发声间隔，否则连射会一直把刚就绪的第一声挡住。
      const cue = this.director.cue(id, key, at);
      if (!cue) return;
      this.sequence[key] = index + 1;
      const src = ctx.createBufferSource(), gain = ctx.createGain();
      src.buffer = b;
      gain.gain.value = level * (typeof cue.gain === 'number' ? cue.gain : cue.gain[index]);
      if (cue.trim) gain.gain.setTargetAtTime(0, ctx.currentTime + cue.trim[1], TRIM_FADE);
      // 蓄力声：时间短就从录音中段切入，时间长就晚些起，最响处总落在出手那一刻，随即收住。
      const { lead } = opts, swell = SWELL[key], t0 = ctx.currentTime;
      if (lead && swell) {
        const peak = gain.gain.value, start = t0 + Math.max(0, lead - swell);
        gain.gain.setValueAtTime(0, t0);
        gain.gain.setValueAtTime(0, start);
        gain.gain.linearRampToValueAtTime(peak, start + .06);
        gain.gain.setTargetAtTime(0, Math.max(start + .06, t0 + lead), .05);
      }
      src.connect(gain);
      // 决死倒计时不会等剧情台词说完，炸雷和凤鸣要接得住那一声喊，都绕过人声对动作声的衰减。
      const dest = cue.over ? this.G.heroBus : cue.foreground ? this.actionBus : this.G.combatFocus;
      // 明确传入中心位置也走等功率声像，避免目标掠过正中时突然响 3 dB。
      const pan = Number.isFinite(opts.pan) ? ctx.createStereoPanner() : null;
      if (pan) {
        pan.pan.value = clamp(opts.pan!, -.85, .85);
        gain.connect(pan).connect(dest);
      } else gain.connect(dest);
      if (id === 'ending_oars') this.oars = { src, gain };
      src.onended = () => {
        if (this.oars?.src === src) this.oars = undefined;
        src.disconnect();
        gain.disconnect();
        pan?.disconnect();
      };
      if (cue.focus) focusCue(this.G, ...cue.focus);
      // 淡出六个时间常数后，提前结束已听不见的尾音。
      if (cue.trim) src.start(0, cue.trim[0], cue.trim[1] + 6 * TRIM_FADE);
      else if (lead && swell) {
        src.start(t0 + Math.max(0, lead - swell), Math.max(0, swell - lead));
        src.stop(t0 + lead + .3);
      } else src.start();
      this.record(id, take);
      break;
    }
  }
}

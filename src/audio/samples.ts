import { MUSIC_MAP, MUSIC_MATERIALS, SFX_MATERIALS, VOICE_EVENTS } from './materials';
import { focusCue, type Graph } from './engine';
import type { MusicId } from '../types';
import type { playScore } from './live';
import { publicURL } from '../core/assets';

/** 英雄/清冽通道音效：子弹时间绕过低通滤波，保持破空明晰质感。 */
const HERO_SFX = new Set([
  'warning', 'brush_start', 'brush_release', 'bullet_time', 'slash', 'seal',
  'counter_success', 'counter_fail', 'skill_unlock', 'extend', 'boss_phase',
  'bomb', 'bomb_red', 'bomb_blue', 'bomb_purple', 'weapon_change',
]);

/** 需要微音高与微力度抖动的连发音效，消除机械疲劳感。 */
const HUMANIZE_SFX = new Set([
  'shot_red', 'shot_blue', 'shot_purple', 'hit', 'hit_red', 'hit_blue', 'hit_purple', 'hit_armor',
  'explode_s', 'explode_m',
]);

/** 小爆炸本身长达 620 ms，密集击破时给笔锋、反弹和救援铃留出空间。 */
const SAMPLE_GAIN: Record<string, number> = {
  explode_s: 0.38, explode_m: 0.48, explode_l: 0.62, explode_boss: 0.75,
  hit: 0.75, hit_red: 0.75, hit_blue: 0.75, hit_purple: 0.75, hit_armor: 0.75,
  brush_release: 0.73, bullet_time: 0.7, seal: 0.82,
};

interface StreamDeck {
  file: string;
  el: HTMLAudioElement;
  src: MediaElementAudioSourceNode;
  gain: GainNode;
  stopTimer: number;
}

/**
 * 采样音频引擎：
 * - 长 BGM 走流式 HTMLAudioElement + MediaElementAudioSourceNode（0 MB 常驻全量 PCM，秒开，支持子弹时间实时降调/降速 + 统一总线低通/侧链 ducking）；
 * - 短 SFX / 语音并发解码加载，按英雄总线与世界总线分流；
 * - 执笔循环音随运笔速率实时调制滤波与音高。
 */
export class SampleAudio {
  readonly status: Record<string, 'idle' | 'loading' | 'ready' | 'failed'> = {};
  readonly log: { event: string; material: string; time: number }[] = [];
  private buffers = new Map<string, AudioBuffer>();
  private decks = new Map<string, StreamDeck>();
  private musicBus: GainNode;
  private voiceBus: GainNode;
  private track: { deck: StreamDeck; id: MusicId; baseRate: number; started: number } | null = null;
  private score: ReturnType<typeof playScore> | null = null;
  private pendingScore: { id: MusicId } | null = null;
  private voice: AudioBufferSourceNode | null = null;
  private brushLoop: { src: AudioBufferSourceNode; bp: BiquadFilterNode; gain: GainNode } | null = null;
  private sequence: Record<string, number> = {};
  private lastVoice = -10;
  private lastCompanionVoice = -10;
  private slowmo = 0;

  constructor(private G: Graph) {
    // 接入统一 G.musicFocus -> G.lp 总线，使子弹时间低通与 focusCue 闪避全部对采样 BGM 生效
    this.musicBus = G.ctx.createGain();
    this.musicBus.connect(G.musicFocus);
    // 角色语音走英雄总线，子弹时间与密集战斗中依旧清亮
    this.voiceBus = G.ctx.createGain();
    this.voiceBus.connect(G.heroBus);
    this.setMusicVolume(0.7);
    for (const m of MUSIC_MATERIALS) this.status[m.id] = 'idle';
  }

  private getDeck(file: string): StreamDeck | null {
    const existing = this.decks.get(file);
    if (existing) return existing;
    const ctx = this.G.ctx;
    if (!(ctx instanceof AudioContext)) return null;
    const material = MUSIC_MATERIALS.find(m => m.id === `music:${file}`);
    if (!material) return null;
    const el = new Audio();
    el.preload = 'auto';
    el.crossOrigin = 'anonymous';
    // 关闭保调：子弹时间降低 playbackRate 时自然压低音高，获得真实磁带/水墨沉降感
    const anyEl = el as HTMLAudioElement & { preservesPitch?: boolean; webkitPreservesPitch?: boolean; mozPreservesPitch?: boolean };
    anyEl.preservesPitch = false;
    anyEl.webkitPreservesPitch = false;
    anyEl.mozPreservesPitch = false;
    this.status[material.id] = 'loading';
    el.addEventListener('canplay', () => { this.status[material.id] = 'ready'; }, { once: true });
    el.addEventListener('error', () => { this.status[material.id] = 'failed'; });
    el.src = publicURL(material.url);
    const src = ctx.createMediaElementSource(el);
    const gain = ctx.createGain();
    gain.gain.value = 0;
    src.connect(gain);
    gain.connect(this.musicBus);
    const deck: StreamDeck = { file, el, src, gain, stopTimer: 0 };
    this.decks.set(file, deck);
    return deck;
  }

  /** 仅加载短 SFX 与语音（总计 ~8 MB，百毫秒完成，完全不阻塞首曲与交互）。 */
  async load(): Promise<void> {
    await Promise.all(SFX_MATERIALS.map(async (m) => {
      this.status[m.id] = 'loading';
      try {
        const r = await fetch(publicURL(m.url));
        if (!r.ok) throw new Error(`${r.status}`);
        const buffer = await this.G.ctx.decodeAudioData(await r.arrayBuffer());
        this.buffers.set(m.id, buffer);
        this.status[m.id] = 'ready';
      } catch {
        this.status[m.id] = 'failed';
      }
    }));
  }

  setMusicVolume(music: number): void {
    this.musicBus.gain.setTargetAtTime(0.68 * music, this.G.ctx.currentTime, 0.03);
  }

  /** 子弹时间平滑压低 BGM 速度与音高（1.0 -> 0.82）。 */
  setSlowmo(amount: number): void {
    this.slowmo = amount;
    this.score?.setSlowmo(amount);
    if (!this.track) return;
    const targetRate = this.track.baseRate * (1 - 0.18 * amount);
    if (Math.abs(this.track.deck.el.playbackRate - targetRate) > 0.004) {
      this.track.deck.el.playbackRate = targetRate;
    }
  }

  /** 执笔循环擦纸音：随运笔速度实时调节滤波、音高与响度。 */
  setBrushLoop(active: boolean, speed = 0): void {
    const ctx = this.G.ctx;
    const t = ctx.currentTime;
    if (!active) {
      const cur = this.brushLoop;
      if (!cur) return;
      this.brushLoop = null;
      cur.gain.gain.cancelAndHoldAtTime(t);
      cur.gain.gain.setTargetAtTime(0.0001, t, 0.04);
      setTimeout(() => {
        try { cur.src.stop(); } catch { /* */ }
        cur.src.disconnect();
        cur.bp.disconnect();
        cur.gain.disconnect();
      }, 180);
      return;
    }
    if (!this.brushLoop) {
      const buf = this.buffers.get('brush_loop');
      if (!buf) return;
      const src = ctx.createBufferSource();
      src.buffer = buf;
      src.loop = true;
      const bp = ctx.createBiquadFilter();
      bp.type = 'bandpass';
      bp.frequency.value = 1100;
      bp.Q.value = 0.85;
      const gain = ctx.createGain();
      gain.gain.setValueAtTime(0.0001, t);
      gain.gain.setTargetAtTime(0.18, t, 0.05);
      src.connect(bp);
      bp.connect(gain);
      gain.connect(this.G.heroBus);
      src.start(t);
      this.brushLoop = { src, bp, gain };
    }
    const bl = this.brushLoop;
    const norm = Math.min(1, speed / 750);
    bl.src.playbackRate.setTargetAtTime(0.85 + norm * 0.55, t, 0.04);
    bl.bp.frequency.setTargetAtTime(950 + norm * 2300, t, 0.04);
    bl.gain.gain.setTargetAtTime(0.12 + norm * 0.34, t, 0.04);
  }

  silence(event: string): void { this.record(event, 'silence'); }
  fallback(event: string, material: string): void { this.record(event, `synth:${material}`); }

  private duck(duration: number, depth: number): void {
    focusCue(this.G, this.G.ctx.currentTime, duration, depth);
  }

  private record(event: string, material: string): void {
    this.log.push({ event, material, time: this.G.ctx.currentTime });
    if (this.log.length > 120) this.log.shift();
  }

  stopMusic(fade: number): void {
    const duration = Math.max(0.04, fade);
    this.pendingScore = null;
    this.score?.stop(duration);
    this.score = null;
    const old = this.track;
    if (!old) return;
    this.track = null;
    const t = this.G.ctx.currentTime;
    const { deck } = old;
    if (deck.stopTimer) clearTimeout(deck.stopTimer);
    deck.gain.gain.cancelAndHoldAtTime(t);
    deck.gain.gain.linearRampToValueAtTime(0, t + duration);
    deck.stopTimer = window.setTimeout(() => {
      deck.stopTimer = 0;
      if (this.track?.deck !== deck) deck.el.pause();
    }, Math.ceil(duration * 1000) + 40);
  }

  music(id: MusicId, fade: number): boolean {
    if (this.playing?.id === id || this.pendingScore?.id === id) return true;
    if (!MUSIC_MAP[id]?.score) return this.stream(id, fade);
    this.stopMusic(fade);
    const request = { id };
    this.pendingScore = request;
    void import('./live').then(({ playScore }) => {
      if (this.pendingScore !== request) return;
      this.score = playScore(this.G, id, fade, this.slowmo);
      this.pendingScore = null;
      this.record(`music:${id}`, `score:${id}`);
    }).catch(() => {
      if (this.pendingScore !== request) return;
      this.pendingScore = null;
      if (!this.stream(id, fade)) this.silence(`music:${id}`);
    });
    return true;
  }

  private stream(id: MusicId, fade: number): boolean {
    const spec = MUSIC_MAP[id];
    if (!spec) return false;
    if (this.track?.id === id) return true;
    const deck = this.getDeck(spec.file);
    if (!deck) return false;
    const sameDeck = this.track?.deck === deck;
    if (!sameDeck) this.stopMusic(fade);
    if (deck.stopTimer) { clearTimeout(deck.stopTimer); deck.stopTimer = 0; }
    const t = this.G.ctx.currentTime;
    const dur = Math.max(0.04, fade);
    deck.el.loop = spec.loop;
    deck.el.playbackRate = spec.rate * (1 - 0.18 * this.slowmo);
    if (!sameDeck) deck.el.currentTime = 0;
    if (!document.hidden) void deck.el.play().catch(() => { /* 等待首次用户手势后再播 */ });
    deck.gain.gain.cancelAndHoldAtTime(t);
    const level = spec.file === 'title' ? 1 : 0.85;
    if (!sameDeck) deck.gain.gain.setValueAtTime(fade > 0.04 ? 0 : level, t);
    deck.gain.gain.linearRampToValueAtTime(level, t + dur);
    this.track = { deck, id, baseRate: spec.rate, started: t };
    this.record(`music:${id}`, `music:${spec.file}`);
    return true;
  }

  pauseMusic(): void {
    for (const deck of this.decks.values()) deck.el.pause();
  }

  /** 页面恢复或首次用户手势后，仅续播当前曲目。 */
  resumeMusic(): void {
    const cur = this.track;
    if (!document.hidden && cur && cur.deck.el.paused) void cur.deck.el.play().catch(() => {});
  }

  get playing() { return this.score ?? this.track; }

  sfx(id: string, opts?: { vol?: number; pan?: number; pitch?: number }): boolean {
    const finite = (x: number | undefined, fallback: number, min: number, max: number) =>
      Math.max(min, Math.min(max, Number.isFinite(x) ? x! : fallback));
    const level = finite(opts?.vol, 1, 0, 2);
    const voiceIds = VOICE_EVENTS[id];
    if (voiceIds) {
      const t = this.G.ctx.currentTime;
      const isComp = id.startsWith('companion:');
      // 同一招会同时触发伙伴和主角的台词，优先让主角说完。
      if (isComp) {
        if (this.voice || t < this.G.mixUntil || t - this.lastCompanionVoice < 10 || t - this.lastVoice < 4) return true;
      } else if (!id.startsWith('boss:') && t - this.lastCompanionVoice > 0.05 && (this.voice || t - this.lastVoice < 2)) {
        return true;
      }
      const n = this.sequence[id] ?? 0, key = voiceIds[n % voiceIds.length], b = this.buffers.get(key);
      if (!b) return false;
      this.sequence[id] = n + 1;
      this.lastVoice = t;
      if (isComp) this.lastCompanionVoice = t;
      if (this.voice) { try { this.voice.stop(); } catch { /* 已结束 */ } }
      const s = this.G.ctx.createBufferSource();
      s.buffer = b;
      this.voiceBus.gain.setValueAtTime((isComp ? 0.74 : 0.9) * level, t);
      s.connect(this.voiceBus);
      s.start(t);
      this.voice = s;
      s.onended = () => { s.disconnect(); if (this.voice === s) this.voice = null; };
      if (!isComp) this.duck(Math.min(1.6, b.duration), 0.64);
      this.record(id, key);
      return true;
    }

    const b = this.buffers.get(id);
    if (!b) return false;
    const c = this.G.ctx;
    const s = c.createBufferSource();
    const gain = c.createGain();
    const jitterPitch = HUMANIZE_SFX.has(id) ? 1 + (Math.random() - 0.5) * 0.08 : 1;
    const jitterVol = HUMANIZE_SFX.has(id) ? 1 + (Math.random() - 0.5) * 0.1 : 1;
    const hero = HERO_SFX.has(id) || id.startsWith('menu_');
    const vol = level * jitterVol * (SAMPLE_GAIN[id] ?? 1);
    const panVal = finite(opts?.pan, 0, -1, 1);

    s.buffer = b;
    s.playbackRate.value = finite(opts?.pitch, 1, 0.25, 4) * jitterPitch;
    gain.gain.value = vol;

    const dst = hero ? this.G.heroBus : this.G.combatFocus;
    s.connect(gain);
    if (Math.abs(panVal) > 0.02) {
      const pan = c.createStereoPanner();
      pan.pan.value = panVal;
      gain.connect(pan);
      pan.connect(dst);
      s.onended = () => { s.disconnect(); gain.disconnect(); pan.disconnect(); };
    } else {
      gain.connect(dst);
      s.onended = () => { s.disconnect(); gain.disconnect(); };
    }

    if (id === 'warning') this.duck(Math.min(2.0, b.duration), 0.3);
    else if (vol > 0 && (id === 'counter_success' || id === 'counter_fail' || id === 'extend')) {
      this.duck(id === 'counter_fail' ? 0.17 : 0.35, 0.48);
    }
    else if (id === 'bomb' || id === 'bomb_red' || id === 'bomb_blue' || id === 'bomb_purple' || id === 'seal' || id === 'boss_phase') {
      this.duck(0.65, 0.62);
    }
    s.start();
    this.record(id, id);
    return true;
  }
}

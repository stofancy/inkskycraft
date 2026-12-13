// 独立素材总线：BGM 全量改为 HTMLAudioElement 流式播放（0 MB 全量 PCM 解码、进章零阻塞），
// 接入 musicFocus 侧链闪避与子弹时间真实降调降速；SFX 支持连发人性化、零声相免 Panner、动态执笔循环与独立伙伴语音冷却。
import { MATERIALS, MUSIC_FILES, MUSIC_CHAPTERS, MUSIC_RESIDENT, VOICE_EVENTS } from './materials';
import { MUSIC_CUES } from './music-cues';
import { focusCue, type Graph } from './engine';
import { DialogueVoice } from './dialogue-voice';
import type { MusicId } from '../types';

interface StreamTrack {
  el: HTMLAudioElement;
  src: MediaElementAudioSourceNode;
  gain: GainNode;
  file: string;
  id: MusicId;
  started: number;
  fadeTimer: number | null;
}

const MUSIC_URL = new Map<string, string>(
  MATERIALS.filter((m) => m.bus === 'music').map((m) => [m.id, m.url]),
);

const HUMANIZE_SFX = new Set([
  'shot_red', 'shot_blue', 'shot_purple',
  'hit', 'hit_red', 'hit_blue', 'hit_purple', 'hit_armor',
  'workship_hit', 'mantra_hit', 'explode_s', 'explode_m',
]);

const HERO_SFX = new Set([
  'warning', 'seal', 'slash', 'brush_start', 'brush_release', 'brush_loop',
  'bomb', 'bomb_red', 'bomb_blue', 'bomb_purple',
  'swap_red', 'swap_blue', 'swap_purple', 'roll',
  'counter_success', 'counter_fail', 'skill_unlock', 'extend', 'bullet_time',
  'player_die', 'boss_phase',
]);

function setPreservesPitch(el: HTMLAudioElement, v: boolean): void {
  const a = el as HTMLAudioElement & { preservesPitch?: boolean; mozPreservesPitch?: boolean; webkitPreservesPitch?: boolean };
  if ('preservesPitch' in a) a.preservesPitch = v;
  if ('mozPreservesPitch' in a) a.mozPreservesPitch = v;
  if ('webkitPreservesPitch' in a) a.webkitPreservesPitch = v;
}

function finite(x: number | undefined, fallback: number, min: number, max: number): number {
  return Math.max(min, Math.min(max, Number.isFinite(x) ? x! : fallback));
}

export class SampleAudio {
  readonly status: Record<string, 'loading' | 'ready' | 'failed'> = {};
  readonly log: { event: string; material: string; time: number }[] = [];
  private loops = new Map<string, AudioBufferSourceNode>();
  private buffers = new Map<string, AudioBuffer>();
  private loads = new Map<string, Promise<void>>();
  private streams = new Map<string, StreamTrack>();
  private allowedMusic = new Set<string>();
  private fading = new Set<StreamTrack>();
  private wanted: MusicId | null = null;
  private ambient: MusicId = 'title';
  private chapter = 0;
  private slowmo = 0;
  onMusic: ((id: MusicId | null, fade: number) => void) | null = null;
  private musicBus: GainNode;
  private voiceBus: GainNode;
  private track: StreamTrack | null = null;
  private voice: AudioBufferSourceNode | null = null;
  private sequence: Record<string, number> = {};
  private lastVoice = -10;
  private lastCompanionVoice = -10;
  private musicVolume = 0.7;
  private duckUntil = 0;
  private duckDepth = 1;
  private dialoguePlaying = false;
  private brushLoop: { src: AudioBufferSourceNode; filter: BiquadFilterNode; gain: GainNode } | null = null;
  readonly dialogue: DialogueVoice;

  constructor(private G: Graph) {
    // BGM 走 musicFocus（接通 focusCue 侧链闪避并受世界低通控制），语音走独立 voiceIn（绕过低通保持清晰）
    this.musicBus = G.ctx.createGain();
    this.musicBus.connect(G.musicFocus);
    this.voiceBus = G.ctx.createGain();
    this.voiceBus.connect(G.voiceIn);
    this.dialogue = new DialogueVoice(
      G.ctx,
      this.voiceBus,
      !(Number(new URLSearchParams(location.search).get('flowspeed') ?? 1) > 1),
      (playing) => { this.dialoguePlaying = playing; this.applyMusicVolume(); },
      (event, material) => this.record(event, material),
    );
    this.volumes(0.7, 0.8);
  }

  async load() {
    // 仅解码短小 SFX 与战斗语音（总计 ~7 MB）；23 首 BGM 全走流式按需播放，0 MB 全量 PCM 解码
    await Promise.all([
      ...MATERIALS.filter((m) => m.bus !== 'music').map((m) => this.loadMaterial(m.id)),
      this.prepareChapter(0),
    ]);
  }

  private loadMaterial(id: string): Promise<void> {
    if (this.buffers.has(id)) return Promise.resolve();
    const pending = this.loads.get(id); if (pending) return pending;
    const m = MATERIALS.find((x) => x.id === id); if (!m || m.bus === 'music') return Promise.resolve();
    this.status[id] = 'loading';
    const work = (async () => {
      try {
        const r = await fetch(m.url); if (!r.ok) throw new Error(`${r.status}`);
        const buffer = await this.G.ctx.decodeAudioData(await r.arrayBuffer());
        this.buffers.set(id, buffer);
        this.status[id] = 'ready';
      } catch {
        this.status[id] = 'failed';
      } finally {
        this.loads.delete(id);
      }
    })();
    this.loads.set(id, work);
    return work;
  }

  /** 流式 BGM 章节切换：零阻塞、零全量 PCM 解码，仅标记本章曲目就绪并释放非本章闲置流。 */
  prepareChapter(chapter: number): Promise<void> {
    const group = MUSIC_CHAPTERS[chapter as keyof typeof MUSIC_CHAPTERS];
    if (!group) return Promise.resolve();
    this.dialogue.stop();
    this.dialogue.prefetch([]);
    this.chapter = chapter;
    const ids = [...MUSIC_RESIDENT, ...group.core, ...group.bosses];
    this.allowedMusic = new Set(ids.map((id) => `music:${MUSIC_FILES[id]}`));
    for (const key of this.allowedMusic) {
      if (MUSIC_URL.has(key) && this.status[key] !== 'failed') this.status[key] = 'ready';
    }
    this.ambient = group.core[0];
    this.releaseUnused();
    return Promise.resolve();
  }

  async musicReady(): Promise<void> {
    return;
  }

  private releaseUnused() {
    const retained = new Set(
      [this.ambient, this.track?.id, ...[...this.fading].map((t) => t.id)]
        .filter((id): id is MusicId => !!id)
        .map((id) => `music:${MUSIC_FILES[id]}`),
    );
    for (const [key, slot] of this.streams) {
      if (!this.allowedMusic.has(key) && !retained.has(key)) {
        if (slot.fadeTimer !== null) { clearTimeout(slot.fadeTimer); slot.fadeTimer = null; }
        slot.el.pause();
        if (slot.el.readyState >= 1) slot.el.currentTime = 0;
      }
    }
    for (const key of Object.keys(this.status)) {
      if (key.startsWith('music:') && !this.allowedMusic.has(key) && !retained.has(key)) {
        delete this.status[key];
      }
    }
  }

  get decodedMusic() {
    // 流式播放下常驻 PCM 占用为 0 MB；仍上报当前允许章内的曲目列表供诊断查看
    const ids = [...this.allowedMusic].map((k) => k.slice(6));
    return { ids, seconds: 0, mb48000: 0 };
  }

  volumes(music: number, voice: number) {
    this.musicVolume = music;
    this.applyMusicVolume();
    this.voiceBus.gain.setTargetAtTime(0.85 * voice, this.G.ctx.currentTime, 0.03);
  }

  private applyMusicVolume() {
    const t = this.G.ctx.currentTime;
    const dialogueDepth = this.dialoguePlaying ? Math.pow(10, -6 / 20) : 1;
    this.musicBus.gain.cancelAndHoldAtTime(t);
    this.musicBus.gain.setTargetAtTime(0.65 * this.musicVolume * Math.min(dialogueDepth, t < this.duckUntil ? this.duckDepth : 1), t, this.dialoguePlaying ? 0.04 : 0.25);
    if (t < this.duckUntil) this.musicBus.gain.setTargetAtTime(0.65 * this.musicVolume * dialogueDepth, this.duckUntil, 0.25);
  }

  /** 子弹时间真实降调降速：直接调节流式 BGM playbackRate（已关闭 preservesPitch）。 */
  setSlowmo(slow: number) {
    this.slowmo = slow;
    const rate = Math.max(0.5, 1 - 0.18 * slow);
    if (this.track) this.track.el.playbackRate = rate;
    for (const old of this.fading) old.el.playbackRate = rate;
  }

  silence(event: string) { this.record(event, 'silence'); }
  fallback(event: string, material: string) { this.record(event, `synth:${material}`); }

  private duck(duration: number, depth: number) {
    const t = this.G.ctx.currentTime;
    this.duckDepth = t < this.duckUntil ? Math.min(depth, this.duckDepth) : depth;
    this.duckUntil = Math.max(this.duckUntil, t + duration);
    this.applyMusicVolume();
    focusCue(this.G, t, duration, depth);
  }

  private record(event: string, material: string) {
    this.log.push({ event, material, time: this.G.ctx.currentTime });
    if (this.log.length > 120) this.log.shift();
  }

  private ensureStream(id: MusicId): StreamTrack | null {
    const file = MUSIC_FILES[id as keyof typeof MUSIC_FILES];
    const key = `music:${file}`;
    const url = MUSIC_URL.get(key);
    if (!url) return null;
    const cached = this.streams.get(key);
    if (cached) {
      cached.id = id;
      return cached;
    }
    const el = new Audio();
    el.crossOrigin = 'anonymous';
    el.preload = 'auto';
    el.src = url;
    setPreservesPitch(el, false);
    const src = (this.G.ctx as AudioContext).createMediaElementSource(el);
    const gain = this.G.ctx.createGain();
    gain.gain.value = 0;
    src.connect(gain);
    gain.connect(this.musicBus);
    const slot: StreamTrack = { el, src, gain, file, id, started: 0, fadeTimer: null };
    el.addEventListener('error', () => { this.status[key] = 'failed'; });
    el.addEventListener('canplay', () => { this.status[key] = 'ready'; });
    el.addEventListener('ended', () => {
      if (this.track === slot && !el.loop) {
        this.track = null;
        if (this.wanted && ['warning', 'boss-clear', 'interlude'].includes(slot.id)) {
          this.playMusic(this.ambient, 0.5);
        }
        this.releaseUnused();
      }
    });
    this.streams.set(key, slot);
    if (this.status[key] !== 'failed') this.status[key] = 'ready';
    return slot;
  }

  stopMusic(fade: number) {
    const old = this.track; if (!old) return;
    const t = this.G.ctx.currentTime, duration = Math.max(0.03, fade);
    if (old.fadeTimer !== null) { clearTimeout(old.fadeTimer); old.fadeTimer = null; }
    old.gain.gain.cancelScheduledValues(t);
    old.gain.gain.setValueAtTime(old.gain.gain.value, t);
    old.gain.gain.linearRampToValueAtTime(0, t + duration);
    this.fading.add(old);
    this.track = null;
    old.fadeTimer = window.setTimeout(() => {
      old.fadeTimer = null;
      this.fading.delete(old);
      if (this.track !== old) {
        old.el.pause();
        old.el.currentTime = 0;
      }
      this.releaseUnused();
    }, Math.ceil(duration * 1000) + 30);
  }

  music(id: MusicId | null, fade: number): void {
    this.wanted = id;
    if (!id) { this.stopMusic(fade); this.onMusic?.(null, fade); return; }
    const key = `music:${MUSIC_FILES[id]}`;
    this.allowedMusic.add(key);
    const group = MUSIC_CHAPTERS[this.chapter as keyof typeof MUSIC_CHAPTERS];
    if (group && (group.core as readonly MusicId[]).includes(id)) this.ambient = id;
    this.playMusic(id, fade);
  }

  private playMusic(id: MusicId, fade: number): boolean {
    const slot = this.ensureStream(id);
    if (!slot) return false;
    if (this.track === slot && this.track.id === id && !slot.el.paused) return true;
    const prev = this.track;
    if (prev && prev !== slot) this.stopMusic(fade);
    if (slot.fadeTimer !== null) { clearTimeout(slot.fadeTimer); slot.fadeTimer = null; }
    this.fading.delete(slot);

    const t = this.G.ctx.currentTime;
    const duration = Math.max(0.03, fade);
    slot.id = id;
    slot.el.loop = MUSIC_CUES[id].loop;
    slot.el.playbackRate = Math.max(0.5, 1 - 0.18 * this.slowmo);
    if (prev !== slot || !slot.el.loop) {
      try { slot.el.currentTime = 0; } catch { /* 尚未加载元数据 */ }
    }
    slot.gain.gain.cancelScheduledValues(t);
    slot.gain.gain.setValueAtTime(fade > 0.03 ? 0 : 1, t);
    slot.gain.gain.linearRampToValueAtTime(1, t + duration);
    slot.started = t;
    this.track = slot;
    void slot.el.play().catch(() => { /* 无手势或快速切曲中止忽略 */ });
    this.record(`music:${id}`, `music:${slot.file}`);
    this.onMusic?.(id, fade);
    return true;
  }

  get playing() { return this.track; }

  playDialogue(id: string, text: string) {
    if (this.voice) { try { this.voice.stop(); } catch { /* */ } this.voice = null; }
    return this.dialogue.play(id, text);
  }

  /** 动态执笔行笔循环音：走 heroBus（子弹时间不清浑），随鼠标运笔速度实时调制滤频、音高与音量，停笔平滑淡出。 */
  setBrushLoop(active: boolean, speed = 0): void {
    const c = this.G.ctx, t = c.currentTime;
    if (!active) {
      if (!this.brushLoop) return;
      const cur = this.brushLoop;
      this.brushLoop = null;
      cur.gain.gain.cancelScheduledValues(t);
      cur.gain.gain.setValueAtTime(Math.max(0.0001, cur.gain.gain.value), t);
      cur.gain.gain.linearRampToValueAtTime(0.0001, t + 0.05);
      try { cur.src.stop(t + 0.06); } catch { /* */ }
      this.record('stop:brush_loop', 'brush_loop');
      return;
    }
    const b = this.buffers.get('brush_loop');
    if (!b) return;
    if (!this.brushLoop) {
      const src = c.createBufferSource();
      src.buffer = b;
      src.loop = true;
      const filter = c.createBiquadFilter();
      filter.type = 'bandpass';
      filter.frequency.value = 1200;
      filter.Q.value = 0.75;
      const gain = c.createGain();
      gain.gain.setValueAtTime(0.0001, t);
      src.connect(filter);
      filter.connect(gain);
      gain.connect(this.G.heroBus);
      src.onended = () => { src.disconnect(); filter.disconnect(); gain.disconnect(); };
      src.start(t);
      this.brushLoop = { src, filter, gain };
      this.record('brush_loop', 'brush_loop');
    }
    const norm = Math.max(0, Math.min(1, speed / 950));
    const cur = this.brushLoop;
    cur.filter.frequency.setTargetAtTime(750 + norm * 2850, t, 0.04);
    cur.src.playbackRate.setTargetAtTime(0.84 + norm * 0.5, t, 0.04);
    cur.gain.gain.setTargetAtTime(0.14 + norm * 0.62, t, 0.04);
  }

  stopSfx(id: string) {
    if (id === 'brush_loop') {
      this.setBrushLoop(false);
    }
    const source = this.loops.get(id);
    if (source) {
      this.loops.delete(id);
      try { source.stop(); } catch { /* */ }
      this.record(`stop:${id}`, id);
    }
  }

  sfx(id: string, opts?: { vol?: number; pan?: number; pitch?: number }): boolean {
    const voiceIds = VOICE_EVENTS[id];
    if (voiceIds) {
      if (!this.dialogue.enabled || this.dialogue.active) return true;
      const t = this.G.ctx.currentTime;
      const isComp = id.startsWith('companion:');
      if (isComp) {
        if (t - this.lastCompanionVoice < 2.6) return true;
      } else {
        if (t - this.lastVoice < 0.3) return true;
      }
      const n = this.sequence[id] ?? 0, key = voiceIds[n % voiceIds.length], b = this.buffers.get(key);
      if (!b) return false;
      this.sequence[id] = n + 1;
      if (isComp) this.lastCompanionVoice = t;
      else this.lastVoice = t;
      if (this.voice) { try { this.voice.stop(); } catch { /* 已结束 */ } }
      const s = this.G.ctx.createBufferSource(); s.buffer = b; s.connect(this.voiceBus); s.start(t);
      this.voice = s; s.onended = () => { s.disconnect(); if (this.voice === s) this.voice = null; };
      this.duck(b.duration, 0.55);
      this.record(id, key);
      return true;
    }

    if (id === 'brush_loop') {
      if (this.brushLoop) return true;
      this.setBrushLoop(true, 320);
      return !!this.brushLoop;
    }

    const b = this.buffers.get(id); if (!b) return false;
    const c = this.G.ctx, s = c.createBufferSource(), gain = c.createGain();
    let pitch = finite(opts?.pitch, 1, 0.25, 4);
    let vol = finite(opts?.vol, 1, 0, 2);
    if (HUMANIZE_SFX.has(id)) {
      pitch *= 0.96 + Math.random() * 0.08;
      vol *= 0.92 + Math.random() * 0.14;
    }
    const panVal = finite(opts?.pan, 0, -1, 1);
    s.buffer = b;
    s.playbackRate.value = pitch;
    gain.gain.value = vol;

    const dst = HERO_SFX.has(id) || id.startsWith('menu_') ? this.G.heroBus : this.G.combatFocus;
    s.connect(gain);
    if (Math.abs(panVal) > 0.01) {
      const pan = c.createStereoPanner();
      pan.pan.value = panVal;
      gain.connect(pan);
      pan.connect(dst);
      s.onended = () => { s.disconnect(); gain.disconnect(); pan.disconnect(); };
    } else {
      gain.connect(dst);
      s.onended = () => { s.disconnect(); gain.disconnect(); };
    }

    if (id === 'warning') this.duck(b.duration, 0.3);
    else if (id === 'bomb' || id.startsWith('bomb_') || id === 'seal') this.duck(0.6, 0.65);
    s.start();
    this.record(id, id);
    return true;
  }
}

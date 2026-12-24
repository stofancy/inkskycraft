// CHROME_PATH=... node tools/render-mix.mjs 事件.json 输出.wav http://127.0.0.1:15745/
// 输入为 {duration,events:[{t,id,opts?}, ...]}，时间单位为秒。@music、@mood、@slow、@brush
// 的 args 是对应游戏调用的参数。@music 可带 offset，指定这次切入录音的播放位置。
// media.mjs 加 --tail 时预留最长录音「循声寻舟」及淡出的空间，按实际响起的片段裁切。
import { readFile, writeFile } from 'node:fs/promises';
import { resolve } from 'node:path';
import puppeteer from 'puppeteer-core';

const args = process.argv.slice(2);
const tail = args.at(-1) === '--tail';
if (tail) args.pop();
const [input, output, base = 'http://127.0.0.1:15745/'] = args;
if (!input || !output || resolve(input) === resolve(output) || args.length > 3) {
  throw Error('用法：node tools/render-mix.mjs 输入.json 输出.wav [本机 Vite URL] [--tail]');
}
const url = new URL(base);
if (url.protocol !== 'http:' || !['127.0.0.1', 'localhost', '[::1]'].includes(url.hostname)) {
  throw Error('仅支持本机 Vite 开发服务');
}
// 开发回归用菜单的真实录音检查从事件调度到 WAV 的整条路径。
const { duration, events } = input === '--check' ? {duration:1.25,events:[{t:.1,id:'menu_ok'}]}
  : JSON.parse(await readFile(input, 'utf8'));
const rate = 48000;
const frames = Math.round(duration * rate) + (tail ? 6 * rate : 0);
if (!Number.isFinite(duration) || duration <= 0 || !Array.isArray(events) || frames < 1 || 36 + frames * 4 > 0xffffffff) {
  throw Error('事件文件缺少有效的 duration 或 events');
}
for (const [i, e] of events.entries()) {
  if (!Number.isFinite(e?.t) || e.t < 0 || e.t > duration || typeof e.id !== 'string') {
    throw Error(`事件 ${i} 的时间或 id 无效：${JSON.stringify(e)}`);
  }
}

const wav = Buffer.alloc(44 + frames * 4);
wav.write('RIFF');
wav.writeUInt32LE(wav.length - 8, 4);
wav.write('WAVEfmt ', 8);
wav.writeUInt32LE(16, 16);
wav.writeUInt16LE(1, 20);
wav.writeUInt16LE(2, 22);
wav.writeUInt32LE(rate, 24);
wav.writeUInt32LE(rate * 4, 28);
wav.writeUInt16LE(4, 32);
wav.writeUInt16LE(16, 34);
wav.write('data', 36);
wav.writeUInt32LE(frames * 4, 40);

const browser = await puppeteer.launch({
  executablePath: process.env.CHROME_PATH ?? process.env.PUPPETEER_EXECUTABLE_PATH ?? '/usr/bin/google-chrome',
  headless: true, pipe: true, protocolTimeout: 300000,
  args: ['--no-first-run', '--disable-background-networking', '--autoplay-policy=no-user-gesture-required'],
});
try {
  const page = await browser.newPage();
  await page.setRequestInterception(true);
  page.on('request', req => new URL(req.url()).origin === url.origin ? req.continue() : req.abort());
  // 直接打开同源模块，避免启动整个游戏和 Vite 的热更新。
  const response = await page.goto(url.origin + '/src/audio/index.ts');
  if (!response?.ok()) throw Error('无法读取本机 Vite 游戏音频模块');
  let cursor = 44;
  await page.exposeFunction('appendPCM', chunk => {
    const bytes = Buffer.from(chunk, 'base64');
    if (cursor + bytes.length > wav.length) throw Error('PCM 超出视频时长');
    cursor += bytes.copy(wav, cursor);
  });
  const stats = await page.evaluate(async ({ frames, rate, events }) => {
    const { createAudio } = await import('/src/audio/index.ts');
    const { MOODS, MUSIC_MAP, MUSIC_MATERIALS, EFFECTS, VOICE_EVENTS } = await import('/src/audio/materials.ts');
    const { publicURL } = await import('/src/core/assets.ts');
    const tracks = new Set();
    const requested = {}, heard = {};
    for (const [i, e] of events.entries()) {
      const args = e.args;
      const bad = () => { throw Error(`事件 ${i} 无效：${JSON.stringify(e)}`); };
      if (e.id.startsWith('@') && !Array.isArray(args)) bad();
      switch (e.id) {
        case '@music':
          if (args[0] !== null && !Object.hasOwn(MUSIC_MAP, args[0])) bad();
          if (args.length > 2 || (args[1] != null && !Number.isFinite(args[1]))) bad();
          if (e.offset != null && (!args[0] || !Number.isFinite(e.offset) || e.offset < 0)) bad();
          if (args[0]) tracks.add(args[0]);
          break;
        case '@mood':
          if (!Object.hasOwn(MOODS, args[0]) || args.length > 1) bad();
          break;
        case '@slow':
          if (args.length !== 1 || !Number.isFinite(args[0])) bad();
          break;
        case '@brush':
          if (typeof args[0] !== 'boolean' || args.length > 2 || (args[1] != null && !Number.isFinite(args[1]))) bad();
          break;
        default:
          if (!Object.hasOwn(EFFECTS, e.id) && !Object.hasOwn(VOICE_EVENTS, e.id)) bad();
      }
      requested[e.id] = (requested[e.id] ?? 0) + 1;
    }

    const ctx = new OfflineAudioContext(2, frames, rate);
    const resume = ctx.resume.bind(ctx);
    ctx.resume = async () => {}; // 手势解锁不能提前推进离线时钟。
    const audio = createAudio();
    const Original = window.AudioContext;
    try {
      window.AudioContext = function () { return ctx; };
      await audio.init();
    } finally {
      window.AudioContext = Original;
    }
    const samples = audio.diagnostics();
    const failed = Object.keys(samples.status).filter(id => samples.status[id] === 'failed');
    if (failed.length) throw Error('录音加载失败：' + failed.join(', '));
    const record = samples.record.bind(samples);
    const voices = new Set();
    let soundEnd = 0;
    samples.record = (id, name) => {
      heard[id] = (heard[id] ?? 0) + 1;
      const clip = samples.buffers.get(name);
      if (clip) soundEnd = Math.max(soundEnd, ctx.currentTime + clip.duration);
      if (VOICE_EVENTS[id]?.includes(name)) voices.add(name);
      record(id, name);
    };

    // OfflineAudioContext 不支持 MediaElementAudioSourceNode。仅替换播放器，
    // 选曲、淡入淡出、护送后续播和各总线增益仍由 SampleAudio 和原混音器处理。
    const starts = [];
    let seek;
    for (const id of tracks) {
      const material = MUSIC_MATERIALS.find(m => m.id === 'music:' + id);
      const r = await fetch(publicURL(material.url));
      if (!r.ok) throw Error(`读取 ${material.url} 失败，HTTP ${r.status}`);
      const buffer = await ctx.decodeAudioData(await r.arrayBuffer());
      const gain = ctx.createGain();
      gain.gain.value = 0;
      gain.connect(samples.G.musicIn);
      const loop = MUSIC_MAP[id].loop;
      let source, position = 0, started = 0;
      const el = {
        get currentTime() {
          const t = position + (source ? ctx.currentTime - started : 0);
          return loop ? t % buffer.duration : Math.min(t, buffer.duration);
        },
        set currentTime(t) { this.pause(); position = seek ?? t; },
        get ended() { return !loop && this.currentTime >= buffer.duration; },
        get paused() { return !source || this.ended; },
        pause() {
          if (!source) return;
          position = this.currentTime;
          source.stop();
          source = undefined;
        },
        play() {
          position = this.currentTime;
          started = ctx.currentTime;
          source = ctx.createBufferSource();
          source.buffer = buffer;
          source.loop = loop;
          source.connect(gain);
          source.start(started, position);
          starts.push({ id, t: started, offset: position, loop });
          return Promise.resolve();
        },
      };
      samples.decks.set(id, { el, gain });
      samples.status[material.id] = 'ready';
    }

    // 每个 Web Audio 量子只暂停一次。同一量子按输入时序处理，保留完整事件流。
    const blocks = [];
    const schedule = (frame, fn) => { (blocks[Math.floor(frame / 128)] ??= []).push(fn); };
    function music(e) {
      const [id, fade] = e.args;
      const { setTimeout, clearTimeout } = window;
      try {
        // 淡出后的停播定时器也使用音频时钟，快速切回同一曲时可以撤销。
        window.setTimeout = (fire, ms) => {
          const timer = { fire };
          const frame = (ctx.currentTime + ms / 1000) * rate;
          if (frame < frames) schedule(frame, () => timer.fire?.());
          return timer;
        };
        window.clearTimeout = timer => { if (timer) timer.fire = null; };
        seek = e.offset;
        if (seek != null) samples.decks.get(id).el.currentTime = seek;
        audio.music(id, fade ?? undefined);
        if (seek != null) samples.resumeMusic(); // 同曲显式跳转时 music() 会提前返回。
      } finally {
        seek = undefined;
        window.setTimeout = setTimeout;
        window.clearTimeout = clearTimeout;
      }
    }
    function dispatch(e) {
      switch (e.id) {
        case '@music': return music(e);
        case '@mood': return audio.mood(...e.args);
        case '@slow': return audio.setSlowmo(...e.args);
        case '@brush': return audio.setBrushLoop(...e.args);
        default: return audio.sfx(e.id, e.opts ?? undefined);
      }
    }
    for (const e of events.sort((a, b) => a.t - b.t)) {
      schedule(Math.min(frames - 1, e.t * rate), () => dispatch(e));
    }
    let render;
    for (let block = 0; block < blocks.length; block++) {
      if (!blocks[block]) continue;
      if (block) {
        const paused = ctx.suspend(block * 128 / rate);
        if (render) await resume();
        else render = ctx.startRendering();
        await paused;
      }
      for (const fn of blocks[block]) fn();
    }
    if (render) await resume();
    const result = await (render ?? ctx.startRendering());

    // 不归一化、不另加包络。分块回传 16 位小端 PCM，避免整段音频在 CDP 中多次复制。
    const left = result.getChannelData(0), right = result.getChannelData(1);
    const bytes = new Uint8Array(32768);
    const view = new DataView(bytes.buffer);
    let peak = 0, power = 0, clipped = 0, used = 0;
    function sample(v) {
      const abs = Math.abs(v);
      if (abs > 1) clipped++;
      peak = Math.max(peak, abs);
      power += v * v;
      view.setInt16(used, Math.round(Math.max(-32768, Math.min(32767, v * 32768))), true);
      used += 2;
    }
    for (let i = 0; i < frames; i++) {
      sample(left[i]);
      sample(right[i]);
      if (used === bytes.length || i === frames - 1) {
        await window.appendPCM(btoa(String.fromCharCode(...bytes.subarray(0, used))));
        used = 0;
      }
    }
    if (!Number.isFinite(peak)) throw Error('混音结果含非有限数值');
    const dB = v => (20 * Math.log10(v)).toFixed(2);
    return { requested, heard, starts, soundEnd, voices: [...voices],
      peakDBFS: dB(peak), rmsDBFS: dB(Math.sqrt(power / (frames * 2))), clipped };
  }, { frames, rate, events });
  if (cursor !== wav.length) throw Error('PCM 长度不完整');
  if (input === '--check' && (stats.heard.menu_ok !== 1 || !Number.isFinite(+stats.peakDBFS) || stats.clipped))
    throw Error('应听到一次无削波的菜单录音 ' + JSON.stringify(stats));
  await writeFile(output, wav);
  console.log(JSON.stringify({ output, duration: frames / rate, rate, channels: 2, events: events.length, ...stats }));
} finally {
  await browser.close();
}

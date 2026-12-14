// 软件光栅化有时需要数百毫秒一帧。以 60 Hz 推演游戏、界面和音乐，按成片时钟取帧。
import assert from 'node:assert/strict';
import { mkdir, writeFile } from 'node:fs/promises';
import { basename, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import puppeteer from 'puppeteer-core';
import { runnerImport } from 'vite';

export async function record(setup, maxSeconds = 45, options) {
  const keyframes = process.argv.includes('--keyframes');
  const dry = process.argv.includes('--dry');
  const compact = process.argv.includes('--compact');
  const [out, url = 'http://127.0.0.1:4173/'] = process.argv.slice(2).filter(v => !v.startsWith('--'));
  if (!out) throw new Error('请指定录制目录');
  await mkdir(out, {recursive: true});
  const browser = await recordingBrowser();
  try {
    const page = await browser.newPage();
    const viewport = compact ? {width:960,height:720} : {width:1280,height:960};
    const errors = await prepareRecording(page, url, viewport, {dry});
    await page.evaluate(setup, options);
    const client = await page.createCDPSession();
    const stride = dry ? 2400 : keyframes ? 36 : compact ? 3 : 2;
    const mode = dry ? 'dry' : keyframes ? 'keyframes' : compact ? 'compact' : 'standard';
    const capture = { mode, ...viewport, script: basename(process.argv[1], '.mjs'), offline: url.startsWith('file:'),
      fps: dry || keyframes ? 0 : 60 / stride, frames: 0, ticks: [] };
    let previous = 0;
    for (let n = 0; ; n++) {
      // 部分场景提前截断一步，护桥则成对推演。每帧都对齐下一个取样点，避免音画累计漂移。
      const budget = capture.fps ? (n + 1) * stride - previous : stride;
      const {done, end} = await page.evaluate(s => window.recorder.capture(s), budget);
      if (done && end === previous) break; // 竞渡在下一次检查时才报告结束
      assert.ok(end > previous, '录制脚本未推进游戏时钟');
      previous = end;
      if (!dry) {
        const {data} = await client.send('Page.captureScreenshot', {
          format: 'jpeg', quality: 94, fromSurface: true, optimizeForSpeed: true,
        });
        const name = String(keyframes ? end : n).padStart(4, '0') + '.jpg';
        await writeFile(join(out, name), Buffer.from(data, 'base64'));
        capture.frames++;
        if (keyframes) capture.ticks.push(end);
        if (!(n % 90)) console.log(n, new Date().toISOString());
      }
      if (done) break;
      if (end >= maxSeconds * 60) throw Error('录制超时，最后一段尚未完成');
    }
    const result = await page.evaluate(() => window.recorder.result());
    console.log({...result, events: result.events.length}, errors);
    result.capture = capture;
    await writeFile(join(out, 'events.json'), JSON.stringify(result));
    assert.deepEqual(errors, []);
    assert.equal(result.errors, 0);
    assert.equal(result.difficulty, 'normal');
    return result;
  } finally {
    await browser.close();
  }
}

export function recordingBrowser() {
  return puppeteer.launch({
    executablePath: process.env.CHROME_PATH ?? process.env.PUPPETEER_EXECUTABLE_PATH ?? '/usr/bin/google-chrome',
    headless: true, pipe: true, protocolTimeout: 60000,
    args: ['--no-first-run', '--use-angle=swiftshader', '--enable-unsafe-swiftshader',
      '--ignore-gpu-blocklist', '--autoplay-policy=no-user-gesture-required', '--disable-background-timer-throttling',
      '--disable-backgrounding-occluded-windows'],
  });
}

export async function prepareRecording(page, url, viewport, {dry = false, seed} = {}) {
  const materials = fileURLToPath(new URL('../src/audio/materials.ts', import.meta.url));
  const {module: {MUSIC_MAP}} = await runnerImport(materials, {configFile: false});
  if (url.startsWith('file:')) await page.setOfflineMode(true);
  const errors = [];
  page.on('pageerror', e => errors.push(e.message));
  page.on('console', m => {
    if (m.type() === 'error' || /INVALID_OPERATION|INVALID_FRAMEBUFFER/.test(m.text())) errors.push(m.text());
  });
  await page.setViewport(viewport);
  // 从首页开始由录制器掌管帧时钟，避免软件光栅化的标题页预先塞满渲染队列。
  await page.evaluateOnNewDocument(seed => {
    if (seed !== undefined) Math.random = () => ((seed = (1664525 * seed + 1013904223) >>> 0) / 4294967296);
    window.savedRAF = requestAnimationFrame.bind(window);
    window.requestAnimationFrame = fn => window.__game ? 0 : window.savedRAF(fn);
  }, seed);
  await page.goto(url, {timeout:60000});
  await page.waitForFunction(() => window.__game?.state === 'title', {polling:75,timeout:90000});
  await page.evaluate(install, {music: MUSIC_MAP, dry});
  return errors;
}

// 以下函数在页面内执行。setup 只负责定义 advance(步数上限) 和 stats()，场景可提前结束这一批。
async function install({music, dry}) {
  window.requestAnimationFrame = window.savedRAF;
  delete window.savedRAF;
  await document.fonts.ready;
  const g = window.__game, w = g.world;
  g.r.setQuality('high');
  g.r.setRenderScale(1);
  const events = [], marks = [];
  let frame = 0, filmed = 0, recording = true;
  const clock = () => frame / 60;    // 包含各段入场的游戏时钟
  const time = () => filmed / 60;    // 去掉入场的成片时钟
  const epoch = performance.now(), timers = new Map(), startTimes = new WeakMap();
  let timerId = -1;
  performance.now = () => epoch + clock() * 1000;
  function timer(fn, ms, repeat, args) {
    const id = --timerId;
    timers.set(id, {fn, args, repeat, ms, at: performance.now() + ms});
    return id;
  }
  window.setTimeout = (fn, ms = 0, ...args) => timer(fn, ms, false, args);
  window.setInterval = (fn, ms, ...args) => timer(fn, Math.max(1, ms), true, args);
  const clear = window.clearTimeout;
  window.clearInterval = window.clearTimeout = id => id < 0 ? timers.delete(id) : clear(id);
  function tick() {
    g.input.poll();
    g.update(1 / 60);
    frame++;
    const now = performance.now();
    for (const [id, job] of timers) {
      while (job.at <= now && timers.has(id)) {
        if (job.repeat) job.at += job.ms;
        else timers.delete(id);
        job.fn(...job.args);
      }
    }
    if (recording) filmed++;
  }
  function syncAnimations() {
    const now = performance.now();
    for (const anim of document.getAnimations()) {
      if (anim.playState === 'finished') continue;
      if (!startTimes.has(anim)) {
        startTimes.set(anim, now);
        anim.pause();
      }
      const elapsed = now - startTimes.get(anim);
      anim.currentTime = elapsed;
      if (elapsed >= anim.effect.getComputedTiming().endTime) anim.finish();
    }
  }

  let track = null, since = 0, stage1Resume = 0, slow = 0;
  const emit = e => { if (recording) events.push({t: time(), ...e}); };
  w.audio.sfx = (id, opts) => emit({id, opts});
  w.audio.music = (id, fade) => {
    if (track === id) return;
    // 同 SampleAudio.music：吞桥兽登场时，原曲在淡出结束 0.1 秒后暂停，打完续播。
    if (track === 'stage1' && (id === 'raid' || id === 'paper')) stage1Resume = clock() - since + (fade ?? 1) + .1;
    since = clock() - ((track === 'raid' || track === 'paper') && id === 'stage1' ? stage1Resume : 0);
    track = id;
    emit({id: '@music', args: [id, fade]});
  };
  w.audio.setBrushLoop = (...args) => emit({id: '@brush', args});
  w.audio.setSlowmo = amount => {
    if (amount !== slow) emit({id: '@slow', args: [amount]});
    slow = amount;
  };
  w.audio.beat = () => {
    const bpm = music[track]?.bpm ?? 100;
    const beat = (clock() - since) * bpm / 60 % 4;
    return {beat, bpm, phase: beat % 1};
  };
  function preroll(enter, steps, reached) {
    const previous = track, elapsed = clock() - since;
    recording = false;
    enter();
    for (let i = 0; i < steps; i++) {
      tick();
      if (i % 10 === 0) syncAnimations();
      if (reached?.()) break;
    }
    recording = true;
    // 同一首曲子跨镜头连续播放，换曲时跳到实际入场的位置。
    if (previous === track) since = clock() - elapsed;
    else emit({id: '@music', args: [track, .35], offset: track ? clock() - since : undefined});
    emit({id: '@slow', args: [slow]});
  }

  window.recorder = {
    tick, time, marks, preroll, syncAnimations,
    get frame() { return filmed; },
    get track() { return track; },
    key: (code, down) => dispatchEvent(new KeyboardEvent(down ? 'keydown' : 'keyup', {code})),
    async capture(stride) {
      const done = this.advance(stride);
      if (!dry) {
        // 固定步进可能在一次调用内完成切幕，给异步纹理留出加载时间，不改变游戏时钟。
        if (g.r.landscape) {
          await g.r.landscape.decode();
          if (!g.r.panoramaReady) throw Error('全景尚未上传 ' + g.r.bgId);
        }
        g.render();
        syncAnimations();
      }
      return {done, end: filmed};
    },
    result() {
      return {duration: time(), events, marks, ...this.stats(), difficulty: w.diffId, errors: g.r.gl.getError()};
    },
  };
}

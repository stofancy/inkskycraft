// 录制普通难度一个新周目的护桥战。只代按输入，照常计算碰撞、消耗、伤害和救援。
// node tools/record-battle.mjs 输出目录 [预览 URL] [--dry]。输出 30fps 帧序列和 render-mix 事件。
import puppeteer from 'puppeteer-core';
import { mkdir, writeFile } from 'node:fs/promises';
import { join } from 'node:path';
import assert from 'node:assert/strict';

const dry = process.argv.includes('--dry');
const [out, url = 'http://127.0.0.1:4173/'] = process.argv.slice(2).filter(v => v !== '--dry');
if (!out) throw new Error('请指定录制目录');
await mkdir(out, {recursive: true});
const browser = await puppeteer.launch({
  executablePath: process.env.CHROME_PATH ?? process.env.PUPPETEER_EXECUTABLE_PATH ?? '/usr/bin/google-chrome',
  headless: true, pipe: true, protocolTimeout: 60000,
  args: ['--no-first-run', '--use-angle=swiftshader', '--enable-unsafe-swiftshader',
    '--ignore-gpu-blocklist', '--autoplay-policy=no-user-gesture-required', '--disable-background-timer-throttling',
    '--disable-backgrounding-occluded-windows'],
});
try {
  const page = await browser.newPage();
  const errors = [];
  page.on('pageerror', e => errors.push(e.message));
  page.on('console', m => { if (m.type() === 'error' || /INVALID_OPERATION|INVALID_FRAMEBUFFER/.test(m.text())) errors.push(m.text()); });
  await page.setViewport({width: 1280, height: 960});
  await page.goto(url);
  await page.waitForFunction(() => window.__game?.state === 'title', {timeout: 90000});
  await page.evaluate(async () => {
    const raf = window.requestAnimationFrame;
    const last = new Promise(resolve => raf(resolve));
    window.requestAnimationFrame = () => 0;
    await last;
    window.requestAnimationFrame = raf;
    await document.fonts.ready;
    const g = window.__game, w = g.world;
    g.r.setQuality('high');
    g.r.setRenderScale(1);
    const events = [], marks = [], clocks = {};
    let frame = 0, arriving = -1, exit = -1, seq = 0, start = -1, slow = 0;
    const t = () => frame / 60;
    // 软件光栅化有时需要数百毫秒一帧。让界面倒计时、逐字对白和 CSS 动效跟随同一个游戏时钟。
    const epoch = performance.now(), timers = new Map(), startTimes = new WeakMap();
    let timerId = -1;
    performance.now = () => epoch + t() * 1000;
    function timer(fn, ms, repeat, args) {
      const id = --timerId;
      timers.set(id, {fn, args, repeat, ms, at: performance.now() + ms});
      return id;
    }
    window.setTimeout = (fn, ms = 0, ...args) => timer(fn, ms, false, args);
    window.setInterval = (fn, ms, ...args) => timer(fn, Math.max(1, ms), true, args);
    const clear = window.clearTimeout;
    window.clearInterval = window.clearTimeout = id => id < 0 ? timers.delete(id) : clear(id);
    function tickUI() {
      const now = performance.now();
      for (const [id, job] of timers) {
        while (job.at <= now && timers.has(id)) {
          if (job.repeat) job.at += job.ms;
          else timers.delete(id);
          job.fn(...job.args);
        }
      }
    }
    function syncAnimations() {
      const now = performance.now();
      for (const anim of document.getAnimations()) {
        if (anim.playState === 'finished') continue;
        if (!startTimes.has(anim)) {
          startTimes.set(anim, now);
          anim.pause();
        }
        const time = now - startTimes.get(anim);
        anim.currentTime = time;
        if (time >= anim.effect.getComputedTiming().endTime) anim.finish();
      }
    }
    let track = null, since = 0;
    w.audio.sfx = (id, opts) => events.push({t: t(), id, opts});
    w.audio.music = (id, fade) => {
      if (track) clocks[track] = (clocks[track] ?? 0) + t() - since;
      track = id;
      since = t();
      events.push({t: t(), id: '@music', args: [id, fade]});
    };
    w.audio.setBrushLoop = (...args) => events.push({t: t(), id: '@brush', args});
    w.audio.setSlowmo = amount => {
      if (amount !== slow) events.push({t: t(), id: '@slow', args: [amount]});
      slow = amount;
    };
    w.audio.beat = () => {
      const bpm = {title: 72, stage1: 116, raid: 132}[track] ?? 100;
      const beat = ((clocks[track] ?? 0) + t() - since) * bpm / 60 % 4;
      return {beat, bpm, phase: beat % 1};
    };
    w.audio.music('title', 1.5);
    const key = (code, down) => dispatchEvent(new KeyboardEvent(down ? 'keydown' : 'keyup', {code}));
    const strokes = [
      [1.52, .94, u => [231 + 441*u, 756 - 54*Math.sin(u*Math.PI)]],
      [4.56, .47, u => [70 + 762*u, 550 - 17*Math.sin(u*Math.PI)]],
      [7.53, .56, u => [795 - u*663, 513 + 23*Math.sin(u*Math.PI)]],
      [9.36, 1, u => [445 + 201*Math.sin(Math.PI*2*u), 220 + 172*Math.cos(Math.PI*2*u)]],
    ];
    const step = () => {
      if (frame === 120) key('Enter', true);
      if (frame === 122) key('Enter', false);
      // 在山口横划拆炮，随后让同一局的火力带入断桥。
      if (frame === 218) key('KeyC', true);
      if (frame === 227) key('ArrowRight', true);
      if (frame === 268) {
        key('ArrowRight', false);
        key('KeyC', false);
      }
      if (frame === 316) marks.push(['破关', t(), w.player.power]);
      const s = w.bridge;
      if (s) {
        if (arriving < 0) {
          arriving = frame;
          marks.push(['出现', t()]);
        }
        const f = frame - arriving;
        if (f === 98 || f === 392) key('ArrowLeft', true);
        if (f === 116 || f === 412) key('ArrowLeft', false);
        if (f === 222) key('ArrowRight', true);
        if (f === 254) key('ArrowRight', false);
        const stroke = strokes[seq];
        if (stroke && s.time >= stroke[0]) {
          const [, duration, point] = stroke;
          if (start < 0) {
            if (w.brush.pointerDown(1, ...point(0))) {
              start = frame;
              marks.push(['落笔', t(), s.time, w.player.ink]);
            }
          } else {
            const u = Math.min(1, (frame - start)/(60*duration));
            w.brush.pointerMove(1, ...point(u), u === 1);
            if (u === 1) { start = -1; seq++; }
          }
        }
      } else if (arriving >= 0 && exit < 0) {
        marks.push(['结束', t()]);
        exit = frame;
      }
      g.input.poll();
      g.update(1 / 60);
      frame++;
      tickUI();
    };
    window.advanceBattle = (dry) => {
      do {
        step(); step();
      } while (dry && frame < 2400 && (exit < 0 || frame - exit < 120));
      if (!dry) { g.render(); syncAnimations(); }
      return exit >= 0 && frame - exit >= 120;
    };
    window.battleResult = () => ({
      duration: t(), events, marks, state: g.state, difficulty: w.diffId, saved: w.rescued,
      returned: w.riposte.count, lives: w.player.lives, errors: g.r.gl.getError(),
    });
  });
  const client = await page.createCDPSession();
  for (let n = 0; n < 1200; n++) {
    const done = await page.evaluate(dry => window.advanceBattle(dry), dry);
    if (dry) break;
    const {data} = await client.send('Page.captureScreenshot', {format:'jpeg', quality:94, fromSurface:true, optimizeForSpeed:true});
    await writeFile(join(out, String(n).padStart(4,'0') + '.jpg'), Buffer.from(data,'base64'));
    if (!(n % 90)) console.log(n, new Date().toISOString());
    if (done) break;
  }
  const result = await page.evaluate(() => window.battleResult());
  console.log({...result, events: result.events.length}, errors);
  await writeFile(join(out, 'events.json'), JSON.stringify(result));
  assert.deepEqual(errors, []);
  assert.equal(result.errors, 0);
  assert.equal(result.difficulty, 'normal');
  assert.equal(result.marks[0][2], 2, '开局应斩断双炮并接到火力');
  assert.equal(result.saved, 3);
  assert.equal(result.lives, 3);
  assert.equal(result.state, 'growth');
} finally {
  await browser.close();
}

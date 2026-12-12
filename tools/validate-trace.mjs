// 普通演武，保留碰撞和墨耗。只用执笔键或模拟的标准手柄扳机走锁芯、雷芯和三幕收尾。
import assert from 'node:assert/strict';
import { mkdirSync } from 'node:fs';
import puppeteer from 'puppeteer-core';

const out = process.argv[3];
if (out) mkdirSync(out, {recursive: true});
const browser = await puppeteer.launch({
  executablePath: process.env.CHROME_PATH ?? '/usr/bin/google-chrome', headless: true, pipe: true,
  args: ['--use-angle=swiftshader', '--enable-unsafe-swiftshader', '--ignore-gpu-blocklist'],
});
try {
  const page = await browser.newPage(), errors = [];
  page.on('pageerror', e => errors.push(e.message));
  await page.setViewport({width: 1024, height: 768});
  await page.evaluateOnNewDocument(() => {
    const raf = requestAnimationFrame.bind(window);
    window.requestAnimationFrame = f => window.__game ? 0 : raf(f);
  });
  await page.goto(process.argv[2] ?? 'http://127.0.0.1:5173/');
  await page.waitForFunction(() => window.__game?.state === 'title', {polling: 50, timeout: 60000});
  await page.evaluate(() => {
    const g = window.__game, w = g.world;
    g.input.onFirstGesture = null;
    const pad = {connected: true, mapping: 'standard', axes: [0, 0], buttons: Array.from({length:17}, () => ({value:0, pressed:false}))};
    Object.defineProperty(navigator, 'getGamepads', {value: () => [pad]});
    window.play = (chapter, checkpoint, bossPhase, padMode) => {
      g.toTitle();
      g.onTestStart({chapter, checkpoint, bossPhase, god:false, fullInk:false, fullBombs:false,
        brushPower:1, bombLevel:1, companions:[], passives:[]});
      const tick = () => { g.input.poll(); g.update(1 / 60); };
      let target;
      for (let i = 0; i < 900; i++) {
        tick();
        target = w.trial ?? w.enemies.find(n => !n.dead && (n.data.cue === 'riverSeal' || n.data.storm === 'seal'))?.data;
        if (target && w.player.entering <= 0) break;
      }
      if (!target) throw Error('未进入画圈阶段 ' + checkpoint);
      const key = (code, down) => dispatchEvent(new KeyboardEvent(down ? 'keydown' : 'keyup', {code}));
      const press = down => {
        if (padMode) pad.buttons[7].value = +down;
        else key('KeyC', down);
      };
      window.draw = (frames, held, right = false) => {
        press(held);
        if (right) key('ArrowRight', true);
        for (let i = 0; i < frames; i++) tick();
        if (right) key('ArrowRight', false);
        return {checkpoint, ready:!!target.ready, sealed:w.brush.sealed, saved:w.rescued, tracing:w.brush.tracing,
          n:w.brush.pts.length, device:g.input.device, ink:w.player.ink, released:w.brush.released.length,
          discharged:target.weakWeapon==='red', pressed:w.brush.active};
      };
    };
  });
  const step = (...args) => page.evaluate(args => window.draw(...args), args);
  for (const pad of [false, true]) {
    for (const level of [[2,'W39',1],[3,'W45',1],[1,'SPARROW',6],[2,'MIRAGE',6],[3,'PENG',3]]) {
      const id = level[1];
      await page.evaluate(args => window.play(...args), [...level, pad]);
      const start = await step(1, false);
      const half = await step(38, true);
      assert.ok(half.tracing && half.n > 20 && !half.ready, JSON.stringify(half));
      assert.equal(half.device, pad ? 'gamepad' : 'keyboard');
      const end = await step(62, true);
      assert.ok(end.ready && end.n > half.n && end.ink < start.ink, JSON.stringify(end));
      assert.equal(end.sealed + end.saved + end.released, 0, '未松手就完成了 ' + id);
      if (out && pad === (id==='PENG')) {
        await page.evaluate(async () => {
          window.__game.render();
          await document.fonts.ready;
          for (const a of document.getAnimations()) if (a.effect?.getTiming().iterations !== Infinity) a.finish();
        });
        await page.screenshot({path:out + '/' + id + '.jpg'});
      }
      const result = await step(6, false);
      console.log(JSON.stringify(result));
      assert.ok(result.released === end.n && !result.pressed);
      assert.ok(id==='W39' ? result.saved===1 : id==='W45' ? result.discharged : result.sealed===1, id);
    }
  }
  await page.evaluate(() => play(2,'W39',1,false));
  const ink = (await step(1,false)).ink;
  const timeout = await step(200,true);
  assert.ok(!timeout.pressed && !timeout.saved && !timeout.released && timeout.ink>=ink);
  await step(2,false);
  const early = await step(26,true);
  assert.ok(early.tracing && !early.ready);
  assert.equal((await step(3,false)).saved,0);
  const manual = await step(25,true,true);
  assert.ok(manual.pressed && !manual.tracing && !manual.ready);
  assert.equal((await step(3,false)).saved,0);
  assert.deepEqual(errors, []);
} finally { await browser.close(); }

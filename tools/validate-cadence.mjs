// node tools/validate-cadence.mjs [本地预览 URL]
// 给真实游戏循环提供可重放的 rAF 时间戳。绘制、流体计算和按键处理仍走游戏代码。
import assert from 'node:assert/strict';
import puppeteer from 'puppeteer-core';

const browser = await puppeteer.launch({
  executablePath: process.env.CHROME_PATH ?? process.env.PUPPETEER_EXECUTABLE_PATH ?? '/usr/bin/google-chrome',
  headless: true, pipe: true,
  args: ['--use-angle=swiftshader', '--enable-unsafe-swiftshader', '--ignore-gpu-blocklist', '--no-first-run'],
});
try {
  const page = await browser.newPage();
  const errors = [];
  page.on('pageerror', error => errors.push(error.message));
  await page.setViewport({width: 640, height: 480});
  await page.evaluateOnNewDocument(() => {
    const raf = window.requestAnimationFrame.bind(window);
    window.framesToRun = [];
    window.requestAnimationFrame = f => window.__game ? framesToRun.push(f) : raf(f);
  });
  await page.goto(process.argv[2] ?? 'http://127.0.0.1:4173/');
  await page.waitForFunction(() => window.__game?.state === 'title' && framesToRun.length, {polling: 50, timeout: 60000});
  const report = await page.evaluate(() => {
    const g = window.__game, w = g.world, r = g.r, gl = r.gl;
    const update = g.update.bind(g), render = g.render.bind(g), fluid = r.fluid.step.bind(r.fluid);
    let now = performance.now() + 300, steps = 0, paints = 0, draws = 0, sim = 0;
    performance.now = () => now;
    g.update = dt => { steps++; update(dt); };
    g.render = () => { paints++; render(); };
    r.fluid.step = dt => { sim += dt; fluid(dt); };
    for (const name of ['drawArrays', 'drawElements', 'drawArraysInstanced', 'drawElementsInstanced']) {
      const draw = gl[name].bind(gl);
      gl[name] = (...args) => { draws++; draw(...args); };
    }
    const check = (ok, msg) => { if (!ok) throw Error(msg); };
    const run = ms => {
      now += ms;
      const pending = framesToRun.splice(0);
      check(pending.length, '主循环中断');
      for (const cb of pending) cb(now);
    };
    const key = (code, pressed) => dispatchEvent(new KeyboardEvent(pressed ? 'keydown' : 'keyup', {code}));
    const tap = code => { key(code, true); key(code, false); };
    const step = 1000 / 60;
    // 战场资源还没下载完时标题已经在动，第一次推进是补上前面积下的时间，从下一帧开始数。
    run(0);
    check(paints === 1 && w.time > 0, '标题动画没有推进');
    steps = paints = 0;
    run(step / 2);
    run(step / 2);
    check(paints === 1 && steps === 1 && sim === 0, '标题高刷去重错误');
    tap('Enter');
    run(step);
    check(g.state === 'playing', '标题键盘开始失败');
    g.toTitle();
    g.onTestStart({chapter: 2, checkpoint: 'W03', bossPhase: 1, god: true, fullInk: false, fullBombs: false,
      brushPower: 1, bombLevel: 1, companions: [], passives: []});
    const tick = () => { g.input.poll(); g.update(1 / 60); };
    for (let i = 0; i < 98; i++) tick();
    g.render();
    check(g.state === 'playing' && w.stageIndex === 2, '第二幕演武未启动');

    const results = [];
    for (const [hz, count] of [[120, 6], [144, 12], [60, 3], [30, 3], [16, 4], [64, 16]]) {
      const t = w.time;
      steps = paints = draws = sim = 0;
      for (let i = 0; i < count; i++) {
        const s = steps, d = draws;
        run(1000 / hz);
        check(steps > s || draws === d, hz + ' Hz 空帧重复绘制');
      }
      const elapsed = w.time - t;
      const expected = count * 60 / hz;
      const row = {hz, count, steps, paints, draws, worldMs: elapsed * 1000, fluidMs: sim * 1000};
      check(steps === expected && paints === Math.min(count, expected) && draws > 0 &&
        Math.abs(sim - elapsed) < 1e-8 && Math.abs(elapsed - count / hz) < 1e-8, JSON.stringify(row));
      results.push(row);
    }
    tap('Digit2');
    run(step / 2);
    check(w.player.weapon !== 'blue', '空帧提前消耗按键');
    run(step / 2);
    check(w.player.weapon === 'blue', '高刷短按丢失');
    tap('Escape');
    run(step);
    check(g.state === 'paused' && document.querySelector('.pause-panel'), '暂停失败');
    const paused = w.time;
    sim = 0;
    now += 300; // 菜单入场锁
    key('ArrowDown', true);
    run(step * 2);
    key('ArrowDown', false);
    check(document.querySelector('.pause-panel [data-action=retry-practice].on'), '暂停菜单无法移动');
    tap('Escape');
    run(step);
    check(g.state === 'playing' && w.time === paused && !sim, '暂停解除或时钟错误');

    steps = paints = sim = 0;
    r.setRenderScale(.75);
    run(step / 2);
    check(!steps && !sim && paints === 1 && r.canvas.width === 480, '缩放后未立即重绘或流体误走');
    Object.defineProperty(document, 'hidden', {configurable: true, value: true});
    document.dispatchEvent(new Event('visibilitychange'));
    run(5000);
    check(!steps && paints === 1, '后台仍在更新或绘制');
    delete document.hidden;
    document.dispatchEvent(new Event('visibilitychange'));
    run(5000);
    check(!steps && !sim && paints === 2, '恢复前台追帧');
    run(step);
    check(steps === 1 && Math.abs(sim - 1 / 60) < 1e-8, '恢复后未正常推进');
    run(1000);
    check(steps === 5, '前台卡顿应最多追四步');

    // 录制器直接两次 update 后输出一帧。慢放随每一步改变，重复截图不应多推流体。
    w.dramaSlow = 1;
    const t = w.time;
    sim = 0;
    tick(); tick(); g.render(); g.render();
    check(sim > 0 && sim < 2 / 60 && Math.abs(sim - (w.time - t)) < 1e-8, '录制慢放与流体步长不符');
    // 切到并排应用但游戏仍可见。失焦期间不能走战斗时钟，回焦后等玩家主动继续。
    const beforeBlur = w.playTime;
    Object.defineProperty(document, 'hasFocus', { configurable: true, value: () => false });
    dispatchEvent(new Event('blur'));
    run(step);
    run(1500);
    check(g.state === 'paused' && w.playTime === beforeBlur, '失焦后仍在战斗');
    delete document.hasFocus;
    dispatchEvent(new Event('focus'));
    run(step); run(300);
    check(g.state === 'paused' && w.playTime === beforeBlur, '回焦时战斗自行开始');
    tap('Escape'); run(step); run(step);
    check(g.state === 'playing' && w.playTime > beforeBlur, '主动继续后未恢复');
    check(gl.getError() === gl.NO_ERROR, 'WebGL 错误');
    return results;
  });
  assert.deepEqual(errors, []);
  console.table(report.map(row => ({...row, worldMs: +row.worldMs.toFixed(2), fluidMs: +row.fluidMs.toFixed(2)})));
} finally {
  await browser.close();
}

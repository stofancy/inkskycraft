// 键盘与标准手柄交接。切换真实标签页，固定 60 Hz 推进游戏，不改战机、技能和牌面数据。
import assert from 'node:assert/strict';
import { setTimeout as delay } from 'node:timers/promises';
import puppeteer from 'puppeteer-core';

const url = new URL(process.argv[2] ?? 'http://127.0.0.1:5173/');
url.search = '?stage=2&diff=normal';
const browser = await puppeteer.launch({
  executablePath: process.env.CHROME_PATH ?? '/usr/bin/google-chrome', headless: true, pipe: true,
  args: ['--use-angle=swiftshader', '--enable-unsafe-swiftshader', '--ignore-gpu-blocklist'],
});
try {
  const page = await browser.newPage(), errors = [];
  page.on('pageerror', e => errors.push(e.message));
  await page.setViewport({ width: 1024, height: 768 });
  await page.setRequestInterception(true);
  page.on('request', req => new URL(req.url()).pathname.endsWith('/@vite/client')
    ? req.respond({ contentType: 'text/javascript', body: 'export {};' }) : req.continue());
  await page.goto(url.href);
  await page.waitForFunction(() => window.__game?.state === 'playing', { timeout: 60000 });
  await page.evaluate(async () => {
    const frame = new Promise(resolve => requestAnimationFrame(resolve));
    window.requestAnimationFrame = () => 0;
    await frame;
    const pad = { id: 'standard', index: 0, connected: true, mapping: 'standard', axes: [0, 0],
      buttons: Array.from({ length: 17 }, () => ({ pressed: false, value: 0 })) };
    Object.defineProperty(navigator, 'getGamepads', { value: () => [pad] });
    window.tick = (n, controls) => {
      if (controls) {
        const [x, y, ...buttons] = controls;
        pad.axes = [x, y];
        pad.buttons.forEach((b, i) => { b.pressed = buttons.includes(i); b.value = +b.pressed; });
      }
      const g = window.__game, w = g.world, i = g.input;
      for (let j = 0; j < n; j++) { i.poll(); g.update(1 / 60); }
      return {
        state: g.state, device: i.device, ax: i.axisX, ay: i.axisY, x: w.player.x, t: w.t,
        bombs: w.player.bombs, drawing: w.brush.active, last: w.moves.lastId,
        selected: document.querySelector('.scr.on:not([aria-hidden]) .on')?.textContent,
      };
    };
  });
  const step = (n = 1, controls) => page.evaluate((n, c) => tick(n, c), n, controls);
  const neutral = [0, 0];
  async function practice() {
    await page.evaluate(() => {
      const g = window.__game;
      g.toTitle();
      g.onTestStart({ chapter: 2, checkpoint: 'W01', bossPhase: 1, god: true,
        fullInk: false, fullBombs: false, brushPower: 1, brushMethods: [], bombLevel: 1, companions: [], passives: [] });
    });
    return step(72, neutral);
  }
  async function tap(control) {
    if (typeof control === 'string') await page.keyboard.press(control);
    await step(1, typeof control === 'number' ? [0, 0, control] : neutral);
    return step(1, neutral);
  }

  // 摇杆轻微左偏时仍能用键盘和十字键向右飞。回中后允许小幅修正。
  const fresh = await practice();
  assert.equal((await step(2, [-.28, 0])).ax, 0);
  await page.keyboard.down('ArrowRight');
  const right = await step(10);
  assert.ok(right.x > fresh.x && right.device === 'keyboard' && right.ax === 1);
  await page.keyboard.up('ArrowRight');
  assert.equal((await step()).ax, 0);
  assert.equal((await step(2, [-.36, 0, 15])).ax, 1);
  assert.equal((await step(1, [-.36, 0])).ax, 0);
  await step(1, neutral);
  assert.ok((await step(2, [-.7, 0])).ax < 0);
  assert.ok((await step(2, [-.25, 0])).ax < 0);

  // 反向急停以最后按下的键为准，松开后仍能接回最初方向。两个方向同帧按下保持中立。
  await step(1, neutral);
  assert.equal((await step(1, [0, 0, 14, 15])).ax, 0);
  assert.equal((await step(1, [0, 0, 15])).ax, 1);
  assert.equal((await step(4, [0, 0, 14, 15])).ax, -1);
  assert.equal((await step(1, [0, 0, 15])).ax, 1);
  assert.equal((await step(1, [0, 0, 13])).ay, 1);
  assert.equal((await step(2, [0, 0, 12, 13])).ay, -1);
  assert.equal((await step(1, [0, 0, 13])).ay, 1);
  await step(1, neutral);
  for (const key of ['KeyA', 'KeyD', 'ArrowLeft']) await page.keyboard.down(key);
  assert.equal((await step()).ax, -1);
  await page.keyboard.up('ArrowLeft');
  assert.equal((await step()).ax, 1);
  await page.keyboard.up('KeyD');
  assert.equal((await step()).ax, -1);
  await page.keyboard.up('KeyA');
  await step(1, neutral);

  // RT 执笔时切出。后台按 B、推摇杆，切回来不能扣泼墨或提交刚才那一笔。
  const held = await step(5, [-.4, 0, 7]);
  assert.equal(held.drawing, true);
  const other = await browser.newPage();
  await other.bringToFront();
  assert.equal(await page.evaluate(() => document.hidden), true);
  await step(0, [.8, 0, 1]);
  await page.bringToFront();
  await other.close();
  const back = await step(14);
  assert.equal(back.bombs, held.bombs);
  assert.equal(back.x, held.x);
  assert.equal(back.drawing, false);
  await step(1, neutral);
  assert.equal((await tap(1)).bombs, held.bombs - 1, '回中后必须能再次按 B');

  // 暂停键也能继续。菜单内重新按下的 B 只返回，不引爆。练习重开不继承按键。
  await practice();
  for (const [pause, resume] of [['p', 'p'], [9, 9], ['Escape', 1]]) {
    const stopped = await tap(pause);
    assert.equal(stopped.state, 'paused');
    await delay(260);
    const playing = await tap(resume);
    assert.equal(playing.state, 'playing');
    assert.equal(playing.bombs, stopped.bombs);
  }
  const stopped = await tap(9);
  await delay(260);
  assert.match((await tap(13)).selected, /重试本段/);
  const retry = await tap(0);
  assert.ok(retry.state === 'playing' && retry.t < stopped.t && !retry.drawing);

  // 手柄从暂停页调整演武行装。主炮行向左绕到雷弧，向上两次可直接到换装重试。
  await tap(9); await delay(260);
  await tap(13);
  assert.match((await tap(13)).selected, /换装重试/);
  assert.match((await tap(0)).selected, /主炮.*火羽/);
  assert.match((await tap(14)).selected, /主炮.*雷弧/);
  await tap(13);
  assert.match((await tap(15)).selected, /火力.*二级/);
  await tap(12); await tap(12);
  assert.match((await tap(12)).selected, /换装重试/);
  assert.equal((await tap(0)).state,'playing');
  assert.deepEqual(await page.evaluate(()=>{
    const w=__game.world;return [w.currentCheckpoint,w.player.weapon,w.player.power,w.player.missile];
  }),['W01','purple',2,0],'手柄换装必须重回同一段');

  // 键盘刚按上，再用手柄向右 + R3，不能把两套输入拼成飞身追击。
  await practice();
  await page.keyboard.down('ArrowUp');
  await step(5);
  await page.keyboard.up('ArrowUp');
  await step(2);
  await step(4, [1, 0]);
  assert.notEqual((await step(1, [1, 0, 11])).last, 'dash');
  await practice();
  await step(5, [0, -1]);
  await step(2, neutral);
  await step(4, [1, 0]);
  assert.equal((await step(1, [1, 0, 11])).last, 'dash', '同一手柄的方向指令仍应有效');

  // 跨入成长页时持续按住飞行方向。松开、重新按下后，菜单内长按仍然能连选。
  for (const gamepad of [false, true]) {
    await practice();
    const steer = async down => {
      if (!gamepad) await page.keyboard[down ? 'down' : 'up']('ArrowRight');
      return step(2, gamepad && down ? [1, 0] : neutral);
    };
    await steer(true);
    await page.evaluate(() => {
      const w = window.__game.world;
      w.root.run(w.growthChoice(1));
    });
    assert.equal((await step()).state, 'growth');
    await delay(265);
    const first = (await step()).selected;
    assert.ok(first);
    await delay(420);
    assert.equal((await step()).selected, first, '走位方向误选了下一张牌');
    await steer(false);
    const second = (await steer(true)).selected;
    assert.notEqual(second, first);
    await delay(420);
    assert.notEqual((await step()).selected, second, '当前菜单长按应能连选');
    await steer(false);
  }
  // 嵌入游戏的宿主页可以单独禁用手柄权限，键盘仍要正常响应。
  const embedded = await page.evaluate(() => {
    const frame = document.createElement('iframe');
    frame.allow = "gamepad 'none'";
    document.body.append(frame);
    const target = frame.contentWindow;
    try {
      const input = new window.__game.input.constructor(target);
      target.dispatchEvent(new target.KeyboardEvent('keydown', { code: 'ArrowRight' }));
      input.poll();
      return input.axisX;
    } finally { frame.remove(); }
  });
  assert.equal(embedded, 1);
  assert.deepEqual(errors, []);
  console.log('键盘、模拟手柄、前后台切换、暂停、重试、成长选牌通过');
} finally {
  await browser.close();
}

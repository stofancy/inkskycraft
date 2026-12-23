// node tools/validate-lifeline.mjs [预览 URL 或单文件路径] [可选截图目录]
// 普通新游戏，第一球故意不挡。用鼠标、键盘、触屏事件与模拟标准手柄救人，沿用战斗内的时钟和判定。
import assert from 'node:assert/strict';
import { mkdirSync } from 'node:fs';
import { pathToFileURL } from 'node:url';
import puppeteer from 'puppeteer-core';

const source = process.argv[2] ?? 'http://127.0.0.1:5173/';
const url = /^(file|https?):/.test(source) ? new URL(source) : pathToFileURL(source);
const out = process.argv[3];
if (out) mkdirSync(out, { recursive: true });
const browser = await puppeteer.launch({
  executablePath: process.env.CHROME_PATH ?? '/usr/bin/google-chrome',
  headless: true, pipe: true,
  args: ['--use-angle=swiftshader', '--enable-unsafe-swiftshader', '--ignore-gpu-blocklist'],
});
try {
  const page = await browser.newPage(), errors = [];
  page.on('pageerror', e => errors.push(e.message));
  await page.setViewport({ width: 390, height: 844, isMobile: true, hasTouch: true });
  if (url.protocol === 'file:') await page.setOfflineMode(true);
  await page.goto(url.href);
  await page.waitForFunction(() => window.__game?.state === 'title', { timeout: 60000 });
  await page.evaluate(async () => {
    const raf = window.requestAnimationFrame.bind(window);
    window.nextFrame = () => new Promise(resolve => raf(resolve));
    const frame = window.nextFrame();
    window.requestAnimationFrame = () => 0;
    await frame;
    await document.fonts.ready;
    const g = window.__game, w = g.world;
    window.tick = (n = 1) => {
      for (let i = 0; i < n; i++) { g.input.poll(); g.update(1 / 60); }
    };
    window.start = () => {
      g.toTitle(); g.onStart();
      for (let i = 0; i < 760 && !w.bridge; i++) tick();
    };
  });
  const tick = n => page.evaluate(n => window.tick(n), n);
  const shot = async name => {
    if (!out) return;
    await page.evaluate(async () => { __game.render(); await nextFrame(); });
    await page.screenshot({ path: out + '/' + name + '.png' });
  };
  for (const device of ['timeout', 'mouse', 'last-second', 'keyboard', 'gamepad', 'touch']) {
    await page.emulateMediaFeatures([{ name: 'prefers-reduced-motion', value: device === 'keyboard' ? 'reduce' : 'no-preference' }]);
    await page.evaluate(() => start());
    await tick(15);
    if (device === 'timeout') await shot('00-approach');
    await tick(10);
    if (device === 'timeout') await shot('01-break');
    assert.equal(await page.evaluate(() => __game.world.bridge.beast.y > 300), device !== 'keyboard',
      '减少动态效果时收起开场俯冲');
    await tick(22);
    if (device === 'timeout') await shot('01b-collapse');
    await tick(48);
    if (device === 'timeout') await shot('02-wait');
    const rect = await page.evaluate(() => __game.r.playCss);
    const at = (x, y) => [rect.x + x * rect.w / 900, rect.y + y * rect.h / 1200];
    const stroke = async (x, y, x2, y2, midpoint) => {
      await page.mouse.move(...at(x, y));
      await page.mouse.down();
      if (midpoint) await page.mouse.move(...at(...midpoint));
      await page.mouse.move(...at(x2, y2));
      await page.mouse.up();
    };
    // 平桥的旧笔迹已划过两端，不能自动触发之后的救援。另测拱桥与下弯的桥。
    const midpoint = device === 'keyboard' ? [478, 638] : device === 'gamepad' ? [478, 882] : undefined;
    await stroke(235, 760, 800, 760, midpoint);
    if (out && device === 'timeout') {
      await tick(119); await shot('02b-warning');
      await tick(85); await shot('02c-fire');
    }
    const line = await page.evaluate(() => {
      const w = __game.world;
      for (let i = 0; i < 480 && w.bridge && !w.bridge.lifeline; i++) tick();
      tick(33);
      return w.bridge?.lifeline;
    });
    assert.equal(line?.worker, 0, '第一人失足，应保留补救窗口');
    const { x, y, toX, toY } = line;
    if (midpoint) assert.ok(device === 'keyboard' ? y < 700 : y > 760, '握灯点跟随坡面');
    if (device === 'timeout') {
      await shot('03-slip');
      await stroke(x, y, x + 97, y);
      await tick(5);
      assert.ok(await page.evaluate(() => __game.world.bridge.lifeline), '只碰一端不能救人');
      await tick(87); await shot('03b-dropped');
      await tick(21);
      await stroke(x, y, toX, toY);
      await tick(8);
      assert.ok(await page.evaluate(() => __game.world.bridge.retreat[0]), '超时后不能追记');
      // 迟到的那一笔救不回第一人，但留在桥面的朱火会烧掉第二颗火球，后两人照常过桥。
      await tick(520);
      assert.deepEqual(await page.evaluate(() => [__game.world.rescued, __game.world.chapterPath.bridgeCrew]),
        [2, 6], '失足的第一人不能算获救');
      console.log(device, '过期笔迹、单端和迟到均无效，失足的人没有登岸');
      continue;
    }
    if (device === 'last-second') {
      await page.evaluate(until => {
        const b = __game.world.bridge;
        for (let i = 0; i < 160 && until - b.time > .1; i++) tick();
      }, line.until);
      await page.mouse.move(...at(toX, toY));
      await page.mouse.down();
      await page.mouse.move(...at(toX + (x - toX) * .6, y));
      await tick(10);
      const hold = await page.evaluate(() => __game.world.bridge.lifeline);
      assert.ok(hold?.straining && hold.contacts === 2 && hold.tension > .5 && !hold.ready,
        '倒拉过半只延时，不自动救人');
      await shot('03c-grip');
      await page.evaluate(until => {
        const b = __game.world.bridge;
        for (let i = 0; i < 160 && b.time < until + .04; i++) tick();
      }, line.until);
      assert.equal(await page.evaluate(() => __game.world.bridge.lifeline?.until), hold.until,
        '只延一次，过了原期限仍可松手');
      await page.mouse.move(...at(x, y));
      await page.mouse.up();
    } else if (device === 'keyboard') {
      await page.keyboard.down('c'); await tick(2);
      await page.keyboard.down('ArrowRight'); await tick(23);
      await page.keyboard.up('ArrowRight'); await tick(1);
      assert.ok(await page.evaluate(() => __game.world.bridge.lifeline?.ready), '按住只预览');
      await page.keyboard.up('c');
    } else if (device === 'gamepad') {
      assert.ok(await page.evaluate(() => {
        const pad = { connected: true, axes: [0, 0], buttons: Array.from({ length: 17 }, () => ({ pressed: false, value: 0 })) };
        Object.defineProperty(navigator, 'getGamepads', { configurable: true, value: () => [pad] });
        try {
          pad.buttons[7].value = .95;
          tick(2);
          pad.axes[0] = -1;
          tick(24);
          return __game.input.device === 'gamepad' && __game.world.bridge.lifeline?.ready;
        } finally {
          pad.axes[0] = pad.buttons[7].value = 0;
          tick();
          delete navigator.getGamepads;
        }
      }), '扳机先按，左推从右岸拉回');
    } else if (device === 'touch') {
      const touch = await page.touchscreen.touchStart(...at(x, y));
      await tick(2);
      assert.equal(await page.evaluate(() => __game.world.bridge.lifeline?.contacts), 1, '只抓住桥工手里的灯');
      await touch.move(...at(toX, toY));
      await tick(2);
      assert.ok(await page.evaluate(() => __game.world.bridge.lifeline?.ready));
      await shot('04-preview');
      await touch.end();
    } else await stroke(toX, toY, x, y);
    await tick(2);
    assert.deepEqual(await page.evaluate(() => {
      const w = __game.world;
      return [!!w.bridge.retreat[0]?.line?.pulledAt, !w.bridge.lifeline, w.rescued, w.chapterPath.bridgeCrew];
    }), [true, true, 0, 0], device + ' 接住后仍要走到岸上');
    if (device === 'touch') {
      await tick(24); await shot('05-pull');
      await page.evaluate(() => {
        const bridge = __game.world.bridge;
        for (let i = 0; i < 160 && !bridge.attack; i++) tick();
      });
      await stroke(90, 535, 820, 535);
      await tick(270); await shot('06-arrival');
    }
    await tick(520);
    const result = await page.evaluate(() => [__game.state, __game.world.rescued, __game.world.chapterPath.bridgeCrew]);
    assert.deepEqual(result, device === 'touch' ? ['growth', 3, 7] : ['growth', 2, 5], device + ' 上岸者和人数');
    console.log(device, result);
  }
  assert.deepEqual(errors, []);
} finally { await browser.close(); }

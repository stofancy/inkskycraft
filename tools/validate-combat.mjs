// 固定 60 Hz 复测暂停返回、决死泼墨和第三幕卸甲。支持开发服务和构建预览。
import assert from 'node:assert/strict';
import puppeteer from 'puppeteer-core';

const browser = await puppeteer.launch({
  executablePath: process.env.CHROME_PATH ?? '/usr/bin/google-chrome', headless: true, pipe: true,
  args: ['--use-angle=swiftshader'],
});
try {
  const page = await browser.newPage();
  await page.goto(new URL('?stage=1', process.argv[2] ?? 'http://127.0.0.1:5173/').href);
  await page.waitForFunction(() => {
    const error = document.querySelector('body > pre');
    if (error) throw Error(error.textContent);
    return window.__game?.state === 'playing';
  });
  await page.evaluate(async () => {
    const g = window.__game;
    const lastFrame = new Promise(resolve => requestAnimationFrame(resolve));
    window.requestAnimationFrame = () => 0;
    await lastFrame;
    g.world.resetStage();
    window.tick = () => { g.input.poll(); g.update(1 / 60); };
  });

  for (const back of ['KeyX', 'GamepadB']) {
    await page.keyboard.press('Escape');
    await page.evaluate(() => { tick(); tick(); });
    assert.equal(await page.evaluate(() => __game.state), 'paused');
    await new Promise(resolve => setTimeout(resolve, 250)); // 等菜单解锁
    if (back === 'KeyX') await page.keyboard.press('KeyX');
    const result = await page.evaluate(back => {
      const p = __game.world.player, before = p.bombs;
      const button = { pressed: back === 'GamepadB', value: 0 };
      Object.defineProperty(navigator, 'getGamepads', { configurable: true,
        value: () => [{ connected: true, axes: [0, 0], buttons: [null, button] }] });
      tick();
      button.pressed = false;
      tick();
      return [__game.state, before - p.bombs, p.bombT];
    }, back);
    assert.deepEqual(result, ['playing', 0, 0], back);
  }

  // 用实际键盘映射输入 ↙ · ↘ ↖ · ↗，每次回中持续两帧。
  for (const keys of [['Down', 'Left'], [], ['Down', 'Right'], ['Up', 'Left'], [], ['Up', 'Right']]) {
    for (const key of keys) await page.keyboard.down('Arrow' + key);
    await page.evaluate(() => { tick(); tick(); });
    for (const key of keys) await page.keyboard.up('Arrow' + key);
  }
  await page.keyboard.press('KeyF');
  assert.equal(await page.evaluate(() => { tick(); return __game.world.moves.lastId; }), 'guard');

  const deaths = await page.evaluate(() => {
    const w = __game.world, p = w.player;
    function hit(bombs, rescue) {
      w.resetStage();
      p.reset(true);
      p.invuln = 0; p.power = 4; p.weapon = 'blue'; p.missile = 2; p.bombs = bombs;
      const lives = p.lives;
      w.shoot(p.x, p.y, 0, 0);
      tick();
      if (bombs ? !(p.deathbombT > 0) : p.alive) throw Error('中弹判定或决死窗口错误');
      const initialDrops = w.items.list.length;
      if (rescue) {
        window.dispatchEvent(new KeyboardEvent('keydown', { code: 'KeyX' }));
        window.dispatchEvent(new KeyboardEvent('keyup', { code: 'KeyX' }));
      }
      for (let i = 0; i < 42; i++) tick();
      return { initialDrops, alive: p.alive, lost: lives - p.lives, bombs: p.bombs, power: p.power,
        weapon: p.weapon, missile: p.missile, noMiss: w.noMiss, drops: w.items.list.map(i => i.kind) };
    }
    return [hit(3, true), hit(3, false), hit(0, false)];
  });
  const died = { alive: false, lost: 1, power: 2, weapon: 'blue', missile: 1, noMiss: false, drops: ['p', 'weapon'] };
  assert.deepEqual(deaths, [
    { initialDrops: 0, alive: true, lost: 0, bombs: 2, power: 4, weapon: 'blue', missile: 2, noMiss: true, drops: [] },
    { ...died, initialDrops: 0, bombs: 3 },
    { ...died, initialDrops: 2, bombs: 0 },
  ]);

  const damage = await page.evaluate(() => {
    const g = window.__game, w = g.world;
    function mouthDamage(breakArmor) {
      g.toTitle();
      g.onTestStart({ chapter: 3, checkpoint: 'KUN', bossPhase: 3, companions: [], passives: [], god: true });
      for (let i = 0; i < 720 && w.bossE?.children.length !== 3; i++) tick();
      const boss = w.bossE;
      if (boss?.children.length !== 3) throw Error('未进入鲲的三垣撤签阶段');
      for (const node of boss.children.slice(breakArmor ? 0 : 1)) {
        w.damage(node, 500, node.x, node.y, true, 'purple');
      }
      for (let i = 0; i < 3000 && boss.data.bodyPhase !== 'mouth'; i++) tick();
      if (boss.data.bodyPhase !== 'mouth' || !!boss.data.armorBroken !== breakArmor) throw Error('撤签结果异常');
      const hp = boss.hp;
      w.damage(boss, 100, boss.x, boss.y, true, 'red');
      return hp - boss.hp;
    }
    return [mouthDamage(false), mouthDamage(true)];
  });
  assert.deepEqual(damage, [85, 100]);
  console.log({ pause: ['KeyX', 'GamepadB'], deaths, damage });
} finally {
  await browser.close();
}

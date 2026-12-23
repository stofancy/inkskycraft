// node tools/validate-deathbomb.mjs [本地服务地址] [截图目录]
import assert from 'node:assert/strict';
import { mkdirSync } from 'node:fs';
import puppeteer from 'puppeteer-core';

const out = process.argv[3];
if (out) mkdirSync(out, { recursive: true });
const browser = await puppeteer.launch({
  executablePath: process.env.CHROME_PATH ?? '/usr/bin/google-chrome', headless: true, pipe: true,
  args: ['--use-angle=swiftshader', '--enable-unsafe-swiftshader', '--ignore-gpu-blocklist'],
});
try {
  const page = await browser.newPage(), errors = [];
  page.on('pageerror', e => errors.push(e.message));
  const init = async (touch = false) => {
    await page.setViewport(touch ? { width: 390, height: 844, isMobile: true, hasTouch: true }
      : { width: 1440, height: 900 });
    await page.goto(new URL('?stage=1&diff=normal', process.argv[2] ?? 'http://127.0.0.1:5173/').href);
    await page.waitForFunction(() => window.__game?.state === 'playing', { timeout: 90000 });
    if (touch) await page.waitForSelector('.touch-deck:not([hidden])');
    await page.evaluate(async () => {
      const request = requestAnimationFrame.bind(window);
      window.frame = () => new Promise(request);
      window.requestAnimationFrame = () => 0;
      await frame();
      const g = window.__game, w = g.world, p = w.player;
      const sfx = w.audio.sfx.bind(w.audio);
      window.sounds = [];
      w.audio.sfx = (id, opts) => {
        if (/^(player_die|explode_l|mantra_start|mantra_swell|bomb_.*)$/.test(id)) sounds.push(id);
        sfx(id, opts);
      };
      window.tick = (n = 1) => {
        for (let i = 0; i < n; i++) { g.input.poll(); g.update(1 / 60); }
        return {
          state: g.state, pending: p.deathbombT, alive: p.alive, lives: p.lives, bombs: p.bombs,
          invuln: p.invuln, weapon: p.weapon, power: p.power, missile: p.missile, noMiss: w.noMiss,
          time: w.t, x: p.x, y: p.y, device: g.input.device, shots: w.bullets.list.filter(b => !b.dead).length,
          drops: w.items.list.map(i => i.kind), sounds,
        };
      };
      window.hit = ({ diff='normal', bombs=2, lives=0, power=4, x=450, y=900 } = {}) => {
        w.resetStage();
        w.setDifficulty(diff);
        p.reset(true);
        Object.assign(p, { lives, bombs, x, y, invuln: 0, power, weapon: 'blue', missile: 2 });
        sounds.length = 0;
        w.shoot(x, y, 0, 0, { hard: true });
        return tick();
      };
    });
  };
  const step = (n = 1) => page.evaluate(n => tick(n), n);
  const hit = opts => page.evaluate(opts => window.hit(opts), opts);
  async function shot(name) {
    if (!out) return;
    await page.evaluate(async () => { await frame(); window.__game.render(); await frame(); });
    await page.screenshot({ path: out + '/' + name + '.png' });
  }
  await init();

  // 先用鹏的实战激光击中机心。停住时改变方向，按 X 后应仍从原地反击。
  await page.evaluate(() => {
    const g = window.__game;
    g.toTitle();
    g.onTestStart({ chapter: 3, checkpoint: 'PENG', bossPhase: 2, god: false, fullInk: false,
      fullBombs: false, companions: [], passives: [], brushPower: 1, bombLevel: 1 });
    for (let i = 0; i < 300 && !g.world.enemies.some(e => e.data.cue === 'arrayEye'); i++) tick();
  });
  await page.keyboard.down('ArrowLeft');
  await step(13);
  await page.keyboard.up('ArrowLeft');
  const start = await page.evaluate(() => {
    for (let i = 0; i < 360 && !window.__game.world.player.deathbombT; i++) tick();
    return tick(0);
  });
  assert.equal(start.pending, .5);
  assert.ok(start.shots > 0);
  await shot('impact');
  await page.keyboard.down('ArrowRight');
  const frozen = await step(14);
  await page.keyboard.up('ArrowRight');
  assert.deepEqual({ ...frozen, pending: .5 }, start);
  await shot('clock');
  await step(10);
  await page.keyboard.press('x');
  const saved = await step();
  assert.deepEqual([saved.x, saved.y, saved.lives, saved.bombs, saved.shots, saved.noMiss, saved.sounds],
    [start.x, start.y, start.lives, start.bombs - 1, 0, true, ['mantra_start']]);
  await step(12);
  await shot('saved');

  // 最后一架，最后一帧。重复碰撞不得重开计时或产生第二份掉落。
  for (const [diff, frames] of [['easy', 36], ['normal', 30], ['hard', 24]]) {
    const before = await hit({ diff });
    assert.equal(before.pending, frames / 60);
    await step(frames - 1);
    const last = await page.evaluate(() => { window.__game.world.player.onFatalHit(); return tick(0); });
    assert.ok(last.pending > 0 && last.pending <= 1/60 + 1e-6);
    assert.deepEqual({ ...last, pending: before.pending }, before);
    await page.keyboard.press('x');
    const s = await step();
    assert.deepEqual([s.state, s.alive, s.lives, s.bombs, s.power, s.missile, s.weapon, s.noMiss, s.drops, s.sounds],
      ['playing', true, 0, 1, 4, 2, 'blue', true, [], ['mantra_swell']]);
    assert.ok(s.invuln > 3 && !s.pending);
  }

  // 执笔途中中弹，撤回未落下的一笔。此时不能再用指针绕过定帧出招。
  const brush = await page.evaluate(() => {
    const { brush: b, player: p } = window.__game.world;
    const ink = p.ink;
    window.__game.world.mantra.clear();
    p.invuln = 0;
    if (!b.pointerDown(1, 150, 320)) throw Error('未开始执笔');
    b.pointerMove(1, 570, 320);
    window.__game.world.shoot(p.x, p.y, 0, 0);
    tick();
    return [b.active, p.ink >= ink, b.pointerDown(2, 100, 100), p.deathbombT];
  });
  assert.deepEqual(brush, [false, true, false, .4]);
  await page.keyboard.press('Escape');
  const paused = await step(60);
  assert.deepEqual([paused.state, paused.pending], ['paused', .4]);
  await page.evaluate(() => window.__game.onResume());
  await page.keyboard.press('k');
  const back = await step();
  assert.deepEqual([back.state, back.pending, back.alive, back.bombs], ['playing', 0, true, 0]);

  // 仍在第三幕。四级保住，五级只丢一点，六级掉两件。
  assert.equal(await page.evaluate(() => window.__game.world.stageIndex), 3);
  const empty = await hit({ lives: 1, bombs: 0 });
  assert.deepEqual([empty.pending, empty.alive, empty.lives, empty.noMiss, empty.sounds], [0, false, 0, false, ['player_die']]);
  assert.deepEqual([empty.power, empty.missile, empty.drops], [4, 1, []]);
  const single = await hit({ lives: 1, bombs: 0, power: 5 });
  assert.deepEqual([single.power, single.drops], [4, ['p']]);
  const failed = await hit({ lives: 1, power: 6 });
  assert.deepEqual(failed.drops, []);
  const loss = await step(30);
  assert.deepEqual([loss.pending, loss.alive, loss.lives, loss.power, loss.missile, loss.drops, loss.sounds],
    [0, false, 0, 4, 1, ['p', 'weapon'], ['player_die']]);
  const revived = await step(85);
  assert.deepEqual([revived.sounds, revived.alive, revived.power], [['player_die'], true, 4]);
  await page.keyboard.down('ArrowUp');
  await step(178);
  await page.keyboard.up('ArrowUp');
  const reclaimed = await step(38);
  assert.deepEqual([reclaimed.power, reclaimed.drops, reclaimed.weapon], [6, [], 'blue'], '捡回两件恢复原级和原色');

  // 射击与确认、泼墨与返回共用按钮。超时及其后的连按不能自动选中续关或放弃。
  await hit({ power: 2 });
  await step(29);
  await page.keyboard.press('z');
  assert.equal((await step()).state, 'continue');
  await page.keyboard.press('x');
  assert.equal((await step()).state, 'continue');
  await page.evaluate(() => window.__game.onContinue(true));
  const resumed = await step(65);
  assert.deepEqual([resumed.state, resumed.bombs, resumed.pending, resumed.sounds], ['playing', 3, 0, ['player_die']]);
  assert.deepEqual([resumed.power, resumed.drops], [2, []], '低级续关不凭空升级');

  await page.evaluate(() => {
    window.buttons = [null, { pressed: false }, null, { pressed: true }];
    Object.defineProperty(navigator, 'getGamepads', { configurable: true,
      value: () => [{ connected: true, axes: [0, 0], buttons }] });
    tick();
    buttons[3].pressed = false;
  });
  const pad = await hit({ x: 28, y: 60 });
  assert.equal(pad.device, 'gamepad');
  await step(17);
  await shot('gamepad');
  await page.evaluate(() => { buttons[1].pressed = true; });
  assert.deepEqual((await step(4)).sounds, ['mantra_swell']);

  await init(true);
  const touch = await hit({ x: 842, y: 1130 });
  assert.equal(touch.device, 'touch');
  await step(12);
  await shot('touch');
  await page.tap('[data-touch=bomb]');
  const tap = await step(2);
  assert.deepEqual([tap.state, tap.lives, tap.bombs, tap.pending, tap.sounds], ['playing', 0, 1, 0, ['mantra_swell']]);
  await hit();
  const rect = await page.evaluate(async () => {
    await frame(); window.__game.render(); await frame();
    return window.__game.r.playCss;
  });
  await page.touchscreen.tap(rect.x + rect.w / 2, rect.y + rect.h * .3);
  assert.equal((await step()).bombs, 2, '题签以外误触泼墨');
  await page.touchscreen.tap(rect.x + rect.w * .44, rect.y + rect.h * .6);
  assert.deepEqual((await step()).sounds, ['mantra_swell'], '点击题签救命');
  assert.deepEqual(errors, []);
  console.log('决死泼墨通过，实战激光、三档末帧、空库存、超时重生、续关、手柄与触控');
} finally {
  await browser.close();
}

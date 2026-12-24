// node tools/validate-direct-moves.mjs [本地预览 URL]。真实键盘和双指触屏事件，手柄使用标准 Gamepad 接口模拟。
import assert from 'node:assert/strict';
import puppeteer from 'puppeteer-core';

const browser = await puppeteer.launch({
  executablePath: process.env.CHROME_PATH ?? process.env.PUPPETEER_EXECUTABLE_PATH ?? '/usr/bin/google-chrome',
  headless: true, pipe: true, args: ['--use-angle=swiftshader', '--enable-unsafe-swiftshader', '--ignore-gpu-blocklist'],
});
try {
  const page = await browser.newPage(), keys = page.keyboard;
  const errors = [];
  page.on('pageerror', e => errors.push(e.message));
  await page.setViewport({width: 390, height: 844, hasTouch: true, isMobile: true});
  await page.goto(process.argv[2] ?? 'http://127.0.0.1:4173/');
  await page.waitForFunction(() => window.__game?.state === 'title', {timeout: 60000});
  await page.evaluate(() => {
    const g = window.__game;
    g.onSettingsChange({...g.settings, quickMove: 'dash', autoFire: false});
    g.onTestStart({chapter: 1, checkpoint: 'W11', bossPhase: 1, brushPower: 1, bombLevel: 1, companions: ['chiyan'], passives: []});
    g.world.root.cancel();
  });
  await page.waitForSelector('[data-touch="move"]', {visible: true});
  await page.evaluate(async () => {
    // 只接管帧时钟。输入采集、世界更新、受击和技能花费都走游戏原路径。
    const done = new Promise(resolve => requestAnimationFrame(resolve));
    window.requestAnimationFrame = () => 0;
    await done;
  });
  const reset = (settings = {}) => page.evaluate(({x = 450, y = 900, ink = 1, enemy = false, quickMove = 'auto'}) => {
    const g = window.__game, w = g.world, p = w.player;
    w.moves.resetRun(); w.bullets.clear(); w.enemies = []; w.companions.resetStage();
    w.moves.quickChoice = quickMove;
    p.reset(false);
    Object.assign(p, {x, y, ink, invuln: 0, bombs: 0});
    if (enemy) w.spawn({sprite: 'e_hornet', hp: 500, noCollide: true}, 450, 650);
  }, settings);
  const tick = (n = 1) => page.evaluate(n => {
    const g = window.__game, {moves: m, player: p} = g.world;
    for (let i = 0; i < n; i++) { g.input.poll(); g.update(1 / 60); }
    return {id: m.lastId, total: m.total, ink: p.ink, feedback: m.feedback, damage: m.lastDamage,
      x: p.x, y: p.y, invuln: p.invuln, alive: p.alive, distance: m.lastDistance, weapon: p.weapon,
      cooldown: m.hud.moves.find(x => x.id === 'dash').cooldown};
  }, n);
  const press = async key => { await keys.press(key); return tick(); };
  const near = (a, b) => assert.ok(Math.abs(a - b) < 1e-5, a + ' ≠ ' + b);
  const paid = (s, id, ink) => {
    assert.equal(s.id, id, JSON.stringify(s)); assert.equal(s.total, 1);
    near(s.ink, ink);
  };

  await reset({quickMove: 'dash'});
  const center = id => page.$eval('[data-touch=' + id + ']', el => {
    const b = el.getBoundingClientRect();
    return [b.x + b.width / 2, b.y + b.height / 2];
  });
  const [x, y] = await center('stick');
  const stick = await page.touchscreen.touchStart(x, y);
  await stick.move(x - 36, y);
  await tick(12); // 战机先追上手指，再按拖过的方向突进
  const button = await page.touchscreen.touchStart(...await center('move'));
  await button.end(); await stick.end();
  const touch = await tick();
  paid(touch, 'dash', .85);
  near((await tick(18)).x, touch.x - 160);

  await reset({quickMove: 'dash'});
  await page.evaluate(() => {
    window.pad = {connected: true, axes: [.5, 0], buttons: Array.from({length: 17}, (_, i) => ({pressed: i === 2}))};
    Object.defineProperty(navigator, 'getGamepads', {configurable: true, value: () => [window.pad]});
  });
  const pad = await tick();
  paid(pad, 'dash', .85);
  await page.evaluate(() => { delete navigator.getGamepads; });
  near((await tick(18)).x, pad.x + 160);

  // 持续按住 5 秒以上，浏览器发重复 keydown，冷却完也不能自行再冲。
  await reset({quickMove: 'cut'});
  await keys.down('ArrowRight'); await keys.down('KeyQ');
  const first = await tick();
  paid(first, 'dash', .85); near(first.cooldown, 5);
  await keys.up('ArrowRight');
  assert.match((await press('Digit5')).feedback, /冷却/);
  await press('Digit2');
  const end = await tick(13);
  near(end.x, first.x + 160); near(end.y, 900); near(end.distance, 160);
  assert.equal(end.weapon, 'blue'); assert.equal(end.damage, 0);
  assert.ok(end.invuln > 0 && end.invuln <= .12);
  await tick(300); await keys.down('KeyQ');
  assert.equal((await tick()).total, 1);
  await keys.up('KeyQ');
  assert.equal((await press('KeyQ')).total, 2);
  near((await tick(18)).y, 740);

  // 提前 6 帧按键，松手后照原方向只冲一次。不能跨暂停，也不能被旧输入夺走新出招。
  const almostReady = async () => {
    await reset();
    await press('KeyQ');
    const early = await tick(293);
    assert.ok(early.cooldown > .11 && early.cooldown < .12);
    await keys.down('ArrowRight'); await keys.press('KeyQ'); await keys.up('ArrowRight');
    const queued = await tick();
    assert.equal(queued.total, 1); near(queued.x, 450);
    assert.ok(queued.ink >= early.ink, '排队阶段不得扣墨');
  };
  await almostReady();
  assert.equal((await tick(5)).total, 1);
  const replay = await tick(24);
  assert.equal(replay.total, 2); near(replay.x, 610); near(replay.y, 740);
  await almostReady();
  await press('Digit4');
  const superseded = await tick(25);
  assert.equal(superseded.total, 2); assert.equal(superseded.id, 'cut'); near(superseded.x, 450);
  await almostReady();
  const pause = () => page.evaluate(() => {
    const g = window.__game;
    g.onPause();
    for (let j = 0; j < 180; j++) { g.input.poll(); g.update(1 / 60); }
    g.onResume();
  });
  await pause();
  assert.equal((await tick(25)).total, 1);

  // 暂停看招式表三秒后仍可用免费追击。临近失效时提前护身，超时绝不改成付费。
  const protect = () => page.evaluate(() => {
    const w = window.__game.world;
    w.paperDecoy.learn(); w.paperDecoy.enter('SPARROW');
    if (!w.paperDecoy.intercept()) throw Error('替身未展开');
    return w.hud(60).paperDecoyLeft;
  });
  await reset({ink: 0});
  near(await protect(), 1);
  await tick(12);
  const left = await page.evaluate(() => window.__game.world.hud(60).paperDecoyLeft);
  await pause();
  near(await page.evaluate(() => window.__game.world.hud(60).paperDecoyLeft), left);
  const free = await press('KeyQ');
  assert.equal(free.total, 1); assert.ok(free.ink < .01);
  await reset();
  await protect();
  await tick(138);
  await press('KeyE');
  await tick(8);
  await page.evaluate(() => window.__game.world.shoot(450, 820, 0, 0));
  const unpaid = await tick(3);
  assert.equal(unpaid.total, 0); near(unpaid.ink, 1);
  await page.evaluate(() => { window.__game.world.paperDecoy.leave(); });

  // 同帧松开方向和出招也要保住方向。斜向与直向总路程相同。
  await reset();
  await keys.down('KeyA'); await keys.down('KeyS'); await keys.press('Digit5');
  await keys.up('KeyA'); await keys.up('KeyS');
  paid(await tick(), 'dash', .85);
  const diag = await tick(18);
  near(diag.x, 450 - 160 * Math.SQRT1_2); near(diag.y, 900 + 160 * Math.SQRT1_2);

  // 在设置里固定追击后，F 也按当前方向闪身。对向键同时按住，后按方向优先。
  await reset({quickMove: 'dash'});
  await keys.down('ArrowRight'); await keys.down('ArrowLeft');
  const fixed = await press('KeyF');
  paid(fixed, 'dash', .85);
  await keys.up('ArrowLeft'); await keys.up('ArrowRight');
  near((await tick(18)).x, fixed.x - 160);

  await reset({y: 54});
  const blocked = await press('KeyQ');
  assert.match(blocked.feedback, /边缘/);
  assert.deepEqual([blocked.total, blocked.cooldown, blocked.invuln, blocked.ink], [0, 0, 0, 1]);
  await keys.down('KeyS');
  paid(await press('KeyQ'), 'dash', .85);
  await keys.up('KeyS');
  await reset({ink: .13});
  assert.match((await press('KeyQ')).feedback, /墨不足/);
  assert.equal((await tick()).total, 0);

  await reset({enemy: true, quickMove: 'dash'});
  await keys.press('Digit4'); await keys.press('KeyU');
  const cut = await tick();
  paid(cut, 'cut', .88); assert.equal(cut.damage, 55);
  await reset();
  const empty = await press('Digit6');
  assert.equal(empty.total, 0); near(empty.ink, 1);
  await reset({enemy: true});
  paid(await press('Digit6'), 'assist', .75);
  await reset();
  paid(await press('Digit7'), 'counter', .90);
  await reset();
  await page.evaluate(() => window.__game.world.shoot(450, 820, 0, 0));
  await keys.press('KeyQ'); await keys.press('KeyE');
  paid(await tick(), 'guard', .82);

  // 擦过机心的弹必须还在圈内。一次反弹多枚只退一次，免墨、硬弹和离圈均无额外收益。
  const graze = async (hard = false) => {
    await page.evaluate(hard => {
      const w = window.__game.world;
      for (const x of [428, 472]) w.shoot(x, 900, 0, 0, {hard});
    }, hard);
    return tick();
  };
  const guardState = () => page.evaluate(() => {
    const w = window.__game.world, hud = w.hud(60);
    return [hud.guardInRange, hud.guardRefund, w.bullets.list.filter(b => !b.dead && b.grazed).length];
  });
  await reset({ink: .5});
  const grazed = await graze();
  assert.deepEqual(await guardState(), [true, true, 2]);
  const reversal = await press('KeyE');
  paid(reversal, 'guard', grazed.ink + .012 / 60 - .09);
  assert.match(reversal.feedback, /返墨/);
  assert.deepEqual(await guardState(), [false, false, 0]);
  await reset({ink: .5});
  await graze(true);
  assert.deepEqual((await guardState()).slice(0, 2), [false, false]);
  await reset({ink: .5});
  await graze();
  await page.evaluate(() => { for (const b of window.__game.world.bullets.list) b.y -= 240; });
  assert.deepEqual(await guardState(), [false, false, 2]);
  await reset({ink: .5});
  const beforeFree = await graze();
  await protect();
  assert.deepEqual(await guardState(), [true, false, 2]);
  paid(await press('KeyE'), 'guard', beforeFree.ink + .012 / 60);
  await page.evaluate(() => window.__game.world.paperDecoy.leave());

  // 搓招按住末方向时继续向前冲，结束后恢复正常碰撞。
  await reset();
  await keys.down('ArrowUp'); await tick(2); await keys.up('ArrowUp'); await tick(2);
  await keys.down('ArrowRight');
  const combo = await press('KeyF');
  paid(combo, 'dash', .85);
  await keys.up('ArrowRight');
  await page.evaluate(() => {
    const w = window.__game.world;
    w.shoot(w.player.x, w.player.y - 160, 0, 0, {hard: true});
  });
  const landing = await tick(16);
  near(landing.x, combo.x); near(landing.y, combo.y - 160); assert.equal(landing.alive, true);
  assert.equal((await tick(12)).alive, false);
  assert.deepEqual(errors, []);
  console.log('已验证 Q、4～7、E 抢占、连按、墨量、斜向闪身、撞边、短暂无敌、搓招向前、标准手柄和双指触屏。');
} finally { await browser.close(); }

// 普通新局。用浏览器键鼠事件和标准手柄接口桩，直接检查执笔、焦点和火力归属。
import puppeteer from 'puppeteer-core';
import assert from 'node:assert/strict';
import { mkdirSync } from 'node:fs';

const dir = process.argv[3];
if (dir) mkdirSync(dir, { recursive: true });
const browser = await puppeteer.launch({
  executablePath: process.env.CHROME_PATH ?? '/usr/bin/google-chrome', headless: true, pipe: true,
  args: ['--use-angle=swiftshader', '--enable-unsafe-swiftshader', '--ignore-gpu-blocklist'],
});
try {
  const page = await browser.newPage();
  const errors = [];
  page.on('pageerror', e => errors.push(e.message));
  await page.setViewport({ width: 1440, height: 900 });
  const url = new URL(process.argv[2] ?? 'http://127.0.0.1:5173/');
  await page.goto(url.href);
  const ready = () => page.waitForFunction(() => window.__game?.state === 'title', { timeout: 90000 });
  await ready();
  await page.evaluate(async () => {
    const next = requestAnimationFrame.bind(window);
    window.requestAnimationFrame = () => 0;
    window.frame = () => new Promise(resolve => next(resolve));
    await frame();
    const g = window.__game, w = g.world;
    window.tick = (n = 1) => {
      for (let i = 0; i < n; i++) { g.input.poll(); g.update(1 / 60); }
    };
    window.start = () => {
      g.toTitle();
      g.onStart();
      for (let i = 0; i < 650 && !w.bridge; i++) tick();
      while (w.bridge && w.bridge.time < 1.1) tick();
    };
    window.snapshot = () => ({
      x: w.player.x, y: w.player.y, active: w.brush.active,
      pen: w.brush.pts.slice(-2), start: w.brush.pts.slice(0, 2), ink: w.player.ink,
      released: w.brush.released.length, built: w.bridge?.plan.resolved >= 0,
      assisted: w.bridge?.plan.assisted, rescued: w.rescued, t: w.bridge?.time,
      lives: w.player.lives, hp: w.bridge?.beast.hp, mode: g.state,
      device: g.input.device, auto: w.player.autoFire, power: w.player.power, weapon: w.player.weapon,
    });
    start();
  });
  const step = n => page.evaluate(n => { tick(n); return snapshot(); }, n);
  const begin = () => page.evaluate(() => { start(); return snapshot(); });
  const keys = async (down, ...codes) => {
    for (const code of codes) await page.keyboard[down ? 'down' : 'up'](code);
  };
  const shot = async name => {
    if (!dir) return;
    await page.evaluate(async () => { await frame(); window.__game.render(); await frame(); });
    await page.screenshot({ path: dir + '/' + name + '.png' });
  };
  const initial = await step(1);
  assert.ok(initial.auto && initial.power === 1, '新局默认连射，跳过双炮不领奖励');
  for (const [margin, dy, left] of [[-72, 0, 0], [74, 0, 0], [46, 25, 0], [80, 0, 2]]) {
    const guns = await page.evaluate(([margin, dy]) => {
      const g = window.__game, w = g.world;
      g.toTitle(); g.onStart(); tick(98);
      const pair = w.enemies.filter(e => e.data.cue === 'gate');
      const y = pair[0].y + dy;
      w.brush.pointerDown(7, 275 + margin, y);
      w.brush.pointerMove(7, 625 - margin, y, true);
      tick(2);
      return pair.filter(e => !e.dead).length;
    }, [margin, dy]);
    assert.equal(guns, left, '双炮演示和金圈边缘判定应一致，端点到炮心 ' + margin);
  }
  for (const dir of ['ArrowRight','ArrowLeft']) {
    await page.evaluate(()=>{const g=window.__game;g.toTitle();g.onStart();tick(98);});
    const guns = () => page.evaluate(()=>__game.world.enemies.filter(e=>!e.dead&&e.data.cue==='gate').length);
    assert.equal(await guns(),2);
    await shot('gate');
    await keys(true,'c');await step(9);
    await keys(true,dir);await step(41);
    await shot('gate-ready');
    await keys(false,dir,'c');
    await step(6);
    assert.equal(await guns(),0,'横笔松手应同时斩断双炮');
    await shot('gate-reward');
    const powered=await step(48);
    assert.equal(powered.power,2);
    assert.equal(powered.lives,initial.lives);
  }
  await begin();
  await keys(true, 'c', 'ArrowRight');
  let s = await step(20);
  assert.deepEqual(s.start, [235, 760]);
  assert.ok(s.pen[0] > 450 && s.x === initial.x && s.y === initial.y, '首帧即交出方向');
  await shot('pen');
  await page.keyboard.press('Escape');
  s = await step(1);
  assert.ok(!s.active && !s.released && !s.built && s.ink === initial.ink && s.mode === 'paused', '暂停撤笔并退墨');
  await keys(false, 'ArrowRight', 'c');
  await step(2);
  await page.evaluate(() => window.__game.onResume());
  assert.equal((await step(2)).active, false);
  await keys(true, 'c', 'ArrowRight', 'Space');
  s = await step(20);
  assert.ok(s.pen[0] > 305 && s.pen[0] < 330, '按住集中可细画');
  await page.evaluate(() => dispatchEvent(new Event('blur')));
  await keys(false, 'Space', 'ArrowRight', 'c');
  s = await step(2);
  assert.ok(!s.active && !s.released && !s.built && s.ink === initial.ink, '失焦不提交');
  const r = await page.evaluate(() => window.__game.r.playCss);
  const point = (x, y) => page.mouse.move(r.x + x * r.w / 900, r.y + y * r.h / 1200);
  // 用真实按下取得指针捕获，模拟浏览器把一次快折笔压到同一帧内。
  await point(235, 760);
  await page.mouse.down();
  const turn = await page.evaluate(() => {
    const w = window.__game.world, r = w.r.playCss, canvas = document.getElementById('gl');
    const pointerId = w.brush.pointer;
    const sample = (x,y) => new PointerEvent('pointermove', { pointerId, pointerType: 'mouse', buttons: 1,
      clientX: r.x + r.w * x / 900, clientY: r.y + r.h * y / 1200 });
    const event = sample(665,760);
    Object.defineProperty(event, 'getCoalescedEvents', {value: () => [sample(450,614), sample(665,760)]});
    canvas.dispatchEvent(event);
    const pts = w.brush.pts;
    const minY = Math.min(...pts.filter((_, i) => i % 2));
    canvas.dispatchEvent(new PointerEvent('pointercancel', {pointerId}));
    return [minY, w.brush.active, w.player.ink];
  });
  await page.mouse.up();
  assert.ok(Math.abs(turn[0]-614) < 2 && !turn[1] && turn[2] === initial.ink, '快折笔应保留中途拐点，取消应退墨');
  await point(235, 760);
  await page.mouse.down();
  await keys(true, 'ArrowRight');
  await point(455, 705);
  s = await step(13);
  assert.ok(s.active && s.x > initial.x + 75, '鼠标拖画时仍可飞行');
  await keys(false, 'ArrowRight');
  await point(665, 760);
  await page.mouse.up();
  assert.ok((await step(2)).built, '鼠标落笔');
  await page.keyboard.press('3');
  assert.equal((await step(2)).weapon, 'purple');
  const pickup = await page.evaluate(() => {
    const w = window.__game.world, p = w.player, before = p.power;
    const crystal = w.items.spawn('weapon', p.x, p.y);
    crystal.age = 1.8;
    tick(2);
    return [crystal.dead, p.weapon, p.power - before];
  });
  assert.deepEqual(pickup, [true, 'purple', 1], '水晶只升级火力');
  for (const gamepad of [false, true]) {
    const init = await begin();
    if (gamepad) await page.evaluate(() => {
      window.pad = { connected: true, mapping: 'standard', axes: [0, 0, 0, 0], buttons: Array.from({ length: 17 }, () => ({ pressed: false, value: 0 })) };
      Object.defineProperty(navigator, 'getGamepads', { value: () => [pad], configurable: true });
      tick(6); // 右摇杆先回中才认
    });
    const draw = async (frames, left) => {
      if (gamepad) {
        await page.evaluate(left => { pad.axes[2] = left ? -1 : 1; pad.axes[3] = .12; }, left);
      } else await keys(true, 'c', left ? 'ArrowLeft' : 'ArrowRight');
      const moving = await step(frames);
      assert.equal(moving.device, gamepad ? 'gamepad' : 'keyboard');
      assert.equal(moving.x, init.x);
      assert.equal(moving.y, init.y);
      assert.ok(moving.active);
      if (gamepad) await page.evaluate(() => { pad.axes[2] = pad.axes[3] = 0; });
      else await keys(false, 'c', left ? 'ArrowLeft' : 'ArrowRight');
      return step(gamepad ? 6 : 2);
    };
    s = await draw(37, gamepad);
    assert.ok(s.built && !s.assisted);
    let interceptions = 0;
    while (s.t !== undefined && s.t < 17 && s.mode === 'playing') {
      const action = await page.evaluate(() => {
        const w = window.__game.world;
        for (let i = 0; i < 120 && w.bridge; i++) {
          const a = w.bridge.attack;
          if (a && a.elapsed < .2) return true;
          tick();
        }
        return false;
      });
      if (action) {
        if (++interceptions > 6) throw Error('反复停在同一发预警');
        s = await draw(38, false);
        await step(20);
      }
      s = await step(1);
    }
    console.log(s.device, { saved: s.rescued, lives: s.lives, interceptions });
    assert.deepEqual([s.rescued, s.lives], [3, init.lives]);
    if (gamepad) {
      // 弹一下右摇杆就斩断双炮，左摇杆照常飞行；单按 RT 描完整圈；X 平时出招、弹到身边改为护身。
      const pad = await page.evaluate(() => {
        const g = __game, w = g.world, p = w.player, set = (axes, ...on) => {
          pad.axes = axes; pad.buttons.forEach((b, i) => { b.pressed = on.includes(i); b.value = +b.pressed; });
        };
        g.toTitle(); g.onStart(); set([0,0,0,0]); tick(98);
        const pair = w.enemies.filter(e => e.data.cue === 'gate'), x = p.x;
        set([-1,0,1,0]); tick(5); const live = w.brush.active;
        set([-1,0,0,0]); tick(24);
        const flick = { live, cut: pair.filter(e => e.dead).length, moved: x - p.x, still: w.brush.active };
        g.toTitle(); g.onTestStart({ chapter: 2, checkpoint: 'PAGODA', bossPhase: 2, god: true, fullInk: true, fullBombs: false,
          brushPower: 1, brushMethods: [], bombLevel: 1, companions: [], passives: [] });
        set([0,0,0,0]); for (let i = 0; i < 1500 && !(w.fightingBoss && p.entering <= 0 && !g.ui.dialogueActive()); i++) tick();
        tick(60); const from = p.x;
        set([.8,0,0,0], 7); tick(95);
        const pts = w.brush.pts, ring = { tracing: w.brush.tracing, gap: Math.hypot(pts[0] - pts.at(-2), pts[1] - pts.at(-1)), flew: p.x - from };
        set([0,0,0,0]); tick(30);
        p.ink = 1; w.bullets.list.length = 0; set([0,0,0,0], 2); tick(2); const cut = w.moves.lastId;
        set([0,0,0,0]); tick(30); w.shoot(p.x, p.y - 86, 0, 0); set([0,0,0,0], 2); tick(2); const guard = w.moves.lastId;
        const uses = () => Object.values(w.skills.stats.uses).reduce((a, b) => a + b, 0), used = uses();
        set([0,0,0,0]); tick(30); set([0,0,0,0], 11); tick(2); set([0,0,0,0]); tick(2);
        return { flick, ring, cut, guard, skill: uses() - used };
      });
      console.log(JSON.stringify(pad));
      assert.ok(pad.flick.live && !pad.flick.still && pad.flick.moved > 60);
      assert.ok(pad.ring.tracing && pad.ring.gap < 12 && pad.ring.flew > 60);
      assert.deepEqual([pad.cut, pad.guard, pad.skill], ['cut', 'guard', 1]);
      await page.evaluate(() => { delete navigator.getGamepads; });
    }
  }
  await page.evaluate(() => {
    const g = window.__game;
    g.onSettingsChange({ ...g.settings, autoFire: false });
  });
  await page.reload();
  await ready();
  assert.equal(await page.evaluate(() => window.__game.world.player.autoFire), false, '保留主动关闭的设置');
  assert.deepEqual(errors, []);
  console.log('独立笔尖、细画、失焦、暂停、鼠标与移动并行、武器归属、手柄和连射设置通过');
} finally {
  await browser.close();
}

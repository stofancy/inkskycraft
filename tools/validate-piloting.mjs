// 三幕实战。仅用演武入口定位关卡，之后只经浏览器键盘输入，按 60 Hz 步进。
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
  const page = await browser.newPage();
  const errors = [];
  page.on('pageerror', e => errors.push(e.message));
  await page.setViewport({ width: 1440, height: 900 });
  await page.goto(process.argv[2] ?? 'http://127.0.0.1:15746/');
  await page.waitForFunction(() => window.__game?.state === 'title', { timeout: 90000 });
  await page.evaluate(async () => {
    const next = requestAnimationFrame.bind(window);
    window.requestAnimationFrame = () => 0;
    window.frame = () => new Promise(resolve => next(resolve));
    await frame();
    const g = window.__game, w = g.world;
    window.advance = (n = 1) => {
      for (let i = 0; i < n; i++) { g.input.poll(); g.update(1 / 60); }
      const e = w.enemies.find(n => !n.dead && n.data.cue);
      const d = e?.data, s = w.trial, b = w.brush;
      return {
        cue: d?.cue, storm: d?.storm, boarding: d?.boarding, step: d?.step, side: d?.side,
        ready: s?.ready ?? d?.ready, color: d?.weakWeapon, lines: d?.lines,
        trial: s?.kind, resolved: s?.resolved, assisted: s?.assisted, sealed: b.sealed,
        active: b.active, start: b.pts.slice(0, 2), pen: b.pts.slice(-2),
        x: w.player.x, y: w.player.y, alive: w.player.alive, lives: w.player.lives,
        shots: w.bullets.list.filter(b => !b.dead).length, rescued: w.rescued,
        checkpoint: w.currentCheckpoint, bombs: w.player.bombs, missile: w.player.missile,
        crew: d?.run?.crew.length, lamps: d?.run?.lamps.length, prize: d?.run?.result,
        remaining: d?.remaining, mode: g.state, t: w.real, device: g.input.device,
      };
    };
  });

  const step = n => page.evaluate(n => advance(n), n);
  let name;
  async function shot(tag) {
    if (!out) return;
    await page.evaluate(async () => { await frame(); window.__game.render(); await frame(); });
    await page.screenshot({ path: out + '/' + name + '-' + tag + '.png' });
  }
  async function until(check, reason, limit = 180) {
    let s = await step(0);
    for (let i = 0; i < limit && !check(s); i += 3) s = await step(3);
    assert.ok(check(s), reason);
    return s;
  }
  const R = 'ArrowRight', L = 'ArrowLeft', U = 'ArrowUp', D = 'ArrowDown';
  async function hold(frames, ...keys) {
    for (const key of keys) await page.keyboard.down(key);
    try { return await step(frames); }
    finally { for (const key of keys) await page.keyboard.up(key); }
  }

  // 先按 C，留出找方向的时间。整个手势期间战机位置应当不变。
  async function draw(segments, check) {
    const pos = await step(0);
    await page.keyboard.down('c');
    try {
      assert.equal((await step(6)).active, true, '按 C 未起笔');
      for (const [frames, ...keys] of segments) await hold(frames, ...keys);
      const before = await step(4);
      await shot('held');
      assert.equal(before.active, true, '尚未松开 C 已经收笔');
      assert.deepEqual([before.x, before.y], [pos.x, pos.y], '运笔期间机身移动');
      check?.(before);
    } finally {
      await page.keyboard.up('c');
    }
    const after = await step(3);
    assert.equal(after.active, false);
    return after;
  }
  // 从锁芯上方向两边绕行。各角留有停顿，无需手指同时落键。
  const loop = (a = R, b = L) => [[11, a], [3], [21, D], [3], [22, b], [3], [21, U], [3], [11, a]];
  const ready = s => assert.equal(s.ready, true, '合笔后未提示松手');
  const saved = () => until(s => s.rescued === 1, '未记入救援');

  async function run(chapter, id, cue, action, phase = 1, extra = '') {
    name = chapter + '-' + id + extra;
    try {
      const start = await page.evaluate(({ chapter, id, phase }) => {
        const g = window.__game;
        g.toTitle();
        g.onTestStart({ chapter, checkpoint: id, bossPhase: phase, god: false, fullInk: false,
          fullBombs: false, brushPower: 1, brushMethods: [], bombGrowth: {}, companions: [], passives: [] });
        const s = advance();
        if (g.world.currentCheckpoint !== id || g.world.debugAuto) throw new Error('检查点或自动演示状态错误');
        return s;
      }, { chapter, id, phase });
      await until(s => s.cue === cue || s.trial === cue, '目标没有出现', 960);
      // 故意让追兵和雷阵守卫先射一轮，再开始操作。
      const initial = await step(cue === 'lightning' ? 186 : cue === 'pursuit' ? 135 : 85);
      await shot('start');
      assert.equal(initial.rescued, 0);
      await action(initial);
      const end = await step(0);
      assert.equal(end.device, 'keyboard');
      assert.equal(end.alive, true);
      assert.equal(end.lives, start.lives, '操作中损失生命');
      await shot('done');
      console.log(name, '通过', '起手场上敌弹', initial.shots, '耗时', (end.t - initial.t).toFixed(2));
    } catch (error) {
      const state = await step(0);
      await shot('failed');
      errors.push(name + ' ' + error.message + ' ' + JSON.stringify(state));
    }
  }

  for (const keys of [[D],[U],[R],[L],[R,U]]) await run(1, 'BRUSH', 'cut', async () => {
    const result = await draw([[28, ...keys]], ready);
    assert.ok(result.resolved >= 0 && !result.assisted, '划穿锁芯应解锁');
  }, 1, '-' + keys.join('-'));
  for (const dir of [D, U]) await run(2, 'W07', 'rope', async () => {
    await hold(12, 'c');
    assert.equal((await step(3)).cue, 'rope', '只按 C 不能自动断缆');
    await draw([[25, dir]], s => assert.equal(s.color, 'blue', '垂直切缆未命中'));
    await saved();
  }, 1, '-' + dir);
  for (const dir of [L, R]) await run(2, 'W23', 'ferry', async () => {
    const entering = await hold(41, dir, U);
    assert.equal(entering.side, dir === L ? -1 : 1);
    await saved();
  }, 1, '-' + dir);
  await run(2, 'W39', 'riverSeal', async () => {
    await draw(loop(), ready);
    await saved();
  });
  for (const dir of [L, R]) await run(2, 'W55', 'pursuit', async () => {
    await draw([[40, dir]]);
    const clear = await until(s => s.boarding, '横划未击落追兵', 12);
    assert.equal(clear.rescued, 0, '清网后还要飞到船边接应');
    await shot('board');
    await hold(37, U);
    await saved();
    if (dir === L) {
      // 连打到河口，验证获救的那艘船真的跟过来了，途中没有保送或补命。
      await until(s => s.checkpoint === 'W57', '接应后没有遭遇拦截者');
      await hold(35, D); await step(230); await hold(45, L);
      await step(300); await hold(45, R);
      const finale = await until(s => s.cue === 'lanternRun', '河灯未出现', 420);
      assert.equal(finale.crew, 1);
      const incoming = await step(47);
      await shot('convoy');
      const crossing = await hold(36, R, U);
      assert.equal(crossing.lamps, 2);
      assert.ok(crossing.shots < incoming.shots, '接灯未消弹');
      await step(10); await hold(78, L, U);
      assert.equal((await step(3)).missile, finale.missile + 1);
      assert.equal((await step(0)).rescued, 1);
    }
  }, 1, '-' + dir);
  for (const prize of ['bomb','missile','miss']) await run(2, 'W63', 'lanternRun', async initial => {
    assert.equal(initial.crew, 0);
    if (prize !== 'miss') {
      assert.equal((await hold(36, L, U)).lamps, 2);
      await shot('fork');
      if (prize === 'bomb') await hold(33, U);
      else { await hold(55, R); await hold(49, U); }
    }
    const end = await until(s => s.prize, '未结算接灯');
    assert.equal(end.prize, prize);
    assert.equal(end.bombs, initial.bombs + Number(prize === 'bomb'));
    assert.equal(end.missile, initial.missile + Number(prize === 'missile'));
    assert.equal(end.rescued, 0, '接灯不能虚增救援数');
    await shot('prize');
    await until(s => s.checkpoint === 'MIRAGE', '灯阵没有退场');
  }, 1, '-' + prize);

  async function lure(dir, frames, x) {
    const armed = await hold(frames, dir);
    assert.equal(armed.color, 'red', '未引下雷');
    assert.deepEqual(armed.lines, [x]);
    await hold(28, dir === R ? L : R);
  }
  const storm = (id, type, perform, dir) => run(3, id, 'lightning', async s => {
    assert.equal(s.storm, type);
    await perform();
    await saved();
  }, 1, dir ? '-' + dir : '');
  await storm('W11', 'single', () => lure(R, 29, 650));
  for (const dir of [L, R]) {
    await storm('W17', 'fork', () => lure(dir, 31, dir === L ? 230 : 670), dir);
    await storm('W23', 'link', async () => {
      const linked = await draw([[35, dir]], ready);
      assert.equal(linked.color, 'red');
      assert.deepEqual(linked.lines, [250, 650]);
    }, dir);
  }
  await storm('W31', 'relay', async () => {
    await lure(L, 31, 230);
    await until(s => s.step === 2, '右雷未出现');
    await lure(R, 34, 670);
  });
  await storm('W45', 'seal', async () => {
    const armed = await draw(loop(L, R), ready);
    assert.equal(armed.color, 'red');
    await hold(22, R);
  });
  for (const [chapter, id, phase] of [[2, 'MIRAGE', 6], [3, 'PENG', 3]]) {
    await run(chapter, id, 'boss', async s => {
      assert.equal(s.resolved, -1);
      const sealed = await draw(loop(), ready);
      assert.ok(sealed.resolved >= 0 && !sealed.assisted, '封印未由玩家完成');
      await until(state => !state.trial, '封印后未结束');
      assert.equal((await step(0)).sealed, s.sealed + 1);
    }, phase);
  }
  if (errors.length) throw new Error(errors.join('\n'));
} finally {
  await browser.close();
}

// 演武纸龙。走实际关卡和输入路径，不改敌人血量，也不强制跳阶段。
// node tools/validate-paper.mjs [本地预览地址或离线 HTML 文件]
import assert from 'node:assert/strict';
import { pathToFileURL } from 'node:url';
import puppeteer from 'puppeteer-core';

const browser = await puppeteer.launch({
  executablePath: process.env.CHROME_PATH ?? '/usr/bin/google-chrome', headless: true, pipe: true,
  args: ['--use-angle=swiftshader', '--enable-unsafe-swiftshader', '--ignore-gpu-blocklist'],
});
try {
  const page = await browser.newPage(), errors = [];
  const source = process.argv[2] ?? 'http://127.0.0.1:5173/';
  const url = /^(https?|file):/.test(source) ? new URL(source) : pathToFileURL(source);
  if (url.protocol === 'file:') await page.setOfflineMode(true);
  page.on('pageerror', e => errors.push(e.message));
  page.on('console', m => {
    if (m.type() === 'error' || /图片加载失败|INVALID_OPERATION|INVALID_FRAMEBUFFER/.test(m.text())) errors.push(m.text().slice(0,180));
  });
  await page.goto(url.href, {timeout: 60000});
  await page.waitForFunction(() => window.__game?.state === 'title', {timeout: 60000});
  const result = await page.evaluate(async () => {
    const raf = requestAnimationFrame.bind(window);
    window.requestAnimationFrame = () => 0;
    await new Promise(resolve => raf(resolve));
    const g = window.__game, w = g.world, p = w.player;
    g.input.onFirstGesture = null;
    const dragon = () => w.bossE?.data.paperBattle;
    function step(frames = 1) {
      for (let i = 0; i < frames; i++) {
        g.input.poll();
        g.update(1 / 60);
      }
    }
    function check(ok, message) {
      if (!ok) throw Error(message + ' @ ' + w.t.toFixed(2) + 's，第' + dragon()?.phase + '段');
    }
    function until(test, message, max = 300) {
      for (let i = 0; i < max && !test(); i++) step();
      check(test(), message);
    }
    function start(bossPhase, diff = 'normal', bombLevel = 1) {
      g.toTitle();
      w.setDifficulty(diff);
      g.onTestStart({chapter: 1, checkpoint: 'SERPENT', bossPhase, god: true,
        brushPower: 1, bombLevel, companions: [], passives: []});
      p.autoFire = false;
      until(() => dragon()?.phase === bossPhase, '无法直达该段');
      return dragon();
    }
    function hold(frames, ...codes) {
      for (const code of codes) dispatchEvent(new KeyboardEvent('keydown', {code}));
      step(frames);
      for (const code of codes) dispatchEvent(new KeyboardEvent('keyup', {code}));
      step(4);
    }
    function draw(path) {
      check(w.brush.pointerDown(1, ...path(0)), '无法落笔');
      for (let i = 1; i <= 32; i++) w.brush.pointerMove(1, ...path(i / 32), i === 32);
      step(4);
    }

    // 用一整次施放覆盖多个真实分件，防止回旋、落雷或余波再次拆掉下一目标。
    const casts = [];
    for (const [diff, weapon, level] of [['normal','red',1], ['hard','blue',3], ['easy','purple',5]]) {
      for (const phase of [2, 3]) {
        const b = start(phase, diff, level);
        const hook = b.harbor.chain;
        p.setWeapon(weapon, false);
        hold(1, 'KeyX');
        check(w.mantra.cast?.color === weapon, '未发动' + weapon);
        until(() => !w.mantra.cast, '大招未结束', 360);
        step(4);
        check(dragon() === b && b.phase === phase && b.head.hp > 0, '一次大招跳过整段');
        if (phase === 2) {
          check(b.claws.filter(a => a.part.hp <= 0).length === 1, '大招未单独拆掉出击爪');
          check(hook?.cut < Infinity && hook.counter && hook.claw.hp <= 0 && b.harbor.durability > 90, '大招未解救云梭');
        } else check(b.register?.left === 1, '一次大招应拆掉一行名字');
        casts.push({phase, diff, weapon, level, hp: b.head.hp});
      }
    }

    const patrol = start(1);
    until(() => patrol.move === 'claw' && patrol.warning, '首段缺少拍爪预警');
    for (const route of ['keyboard', 'pointer', 'shoot']) {
      const b = start(2);
      until(() => b.harbor.chain?.hooked, '未实际钩到云梭');
      const link = b.harbor.chain;
      if (route === 'keyboard') hold(21, 'KeyC', 'ArrowRight');
      if (route === 'pointer') draw(t => [link.line[12] + 120 - 240*t, link.line[13]]);
      if (route === 'shoot') {
        const dx = link.claw.x - p.x;
        hold(Math.round(Math.abs(dx) / 7), dx > 0 ? 'ArrowRight' : 'ArrowLeft');
        p.autoFire = true;
        until(() => link.cut < Infinity, '移到爪下仍未能射断钩爪');
      }
      check(link.cut < Infinity && b.tether?.stagger > 0, route + '未让纸龙松爪后仰');
    }

    const order = start(3), r = order.register;
    until(() => r.stamp && r.progress > .1, '缺少落印预警');
    const {x, y} = r.stamp;
    draw(t => [x + 95*Math.cos(t*2*Math.PI), y + 95*Math.sin(t*2*Math.PI)]);
    check(!r.stamp && r.left === 2, '圈大印应只解除本次追击');
    hold(21, 'KeyC', 'ArrowLeft');
    check(r.left === 1, '横划应只消掉对应名字');
    until(() => !order.enabled, '查封令到时未能停火', 1250);
    check(r.left === 1 && !r.stamp && !w.bulletCount(), '停火后必须保留剩余目标');
    p.autoFire = true;
    until(() => order.phase === 4, '停火后无法用射击补救', 1200);

    const last = start(4);
    until(() => last.burning >= 0, '失控超时未撤走', 1200);
    check(!w.enemies.some(e => w.targetable(e)), '烧解阶段仍有锁定目标');
    check(last.head.data.bossResult === 'survived', '停火等待不应得到大破奖励');
    until(() => w.inheriting, '离场后未传授纸替身', 240);
    check(!!w.paperDecoy.bond, '纸替身未学会');
    until(() => !w.bossE, '传招演出未结束', 180);
    step();
    check(!w.enemies.some(e => e.info.id.startsWith('pd-')), '离场后仍残留纸龙部件');
    return casts;
  });
  assert.deepEqual(errors, []);
  console.log(JSON.stringify({casts: result, cut: ['keyboard', 'pointer', 'shoot'], sealed: true, withdrew: true, learned: true}));
} finally {
  await browser.close();
}

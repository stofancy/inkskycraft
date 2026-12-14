// P0-10：真实键盘闭环产出封印，检查实际渲染参数、减少动态效果、生命周期及两种尺寸阶段截图。
// 用法：node tools/validate-seal-motion.mjs [dev 服务 URL] [输出目录] [--motion-only]
// 世界更新冻结后只定位已有战果印章的年龄；性能样本保持完整 render，印章年龄按帧推进。
import puppeteer from 'puppeteer-core';
import assert from 'node:assert/strict';
import { mkdirSync, writeFileSync } from 'node:fs';
const base = process.argv[2] ?? 'http://127.0.0.1:5174/';
const out = process.argv[3] ?? '.shots/p0-10/seal';
mkdirSync(out, { recursive: true });
const browser = await puppeteer.launch({ executablePath: process.env.CHROME_PATH ?? '/usr/bin/google-chrome', headless: true, pipe: true,
  args: [...(process.env.SHOT_NOVK ? ['--use-angle=swiftshader', '--enable-unsafe-swiftshader'] : ['--use-angle=vulkan', '--enable-features=Vulkan']),
    '--ignore-gpu-blocklist', '--autoplay-policy=no-user-gesture-required'] });
const report = { base, cases: [], performance: [], errors: [] };
try {
  const page = await browser.newPage(); page.on('pageerror', e => report.errors.push(e.message));
  await page.goto('about:blank'); await new Promise(r => setTimeout(r, 2000));
  for (const [width, height] of [[1600, 900], [900, 1200]]) {
    for (const reduced of [false, true]) {
      await page.setViewport({ width, height });
      await page.emulateMediaFeatures([{ name: 'prefers-reduced-motion', value: reduced ? 'reduce' : 'no-preference' }]);
      await page.goto(`${base}?stage=1`, { waitUntil: 'load' });
      await page.waitForFunction(() => window.__game?.state === 'playing'); await page.evaluate(() => document.fonts.ready);
      await page.evaluate(() => {
        const g = window.__game, w = g.world;
        // 世界已固定步进，手动在四个采样点完整绘制，避免每次键盘事件都把同一帧再次提交给 GPU。
        // 同时接管输入轮询。否则浏览器帧会在两次键盘事件之间消耗起笔，慢机器上甚至超过缓冲时限。
        const poll = g.input.poll.bind(g.input);
        g.input.poll = () => {};
        window.stepSeal = () => { poll(); w.tick(1 / 60); };
        window.drawSealFrame = g.render.bind(g);
        g.render = () => {};
        g.update = () => {}; w.resetStage(); w.root.cancel(); w.enemies = []; w.bullets.clear();
        w.player.entering = 0; w.player.ink = 1; w.player.x = 520; w.player.y = 620; w.player.autoFire = false;
        window.sealTarget = w.spawn({ sprite: 'e_arraydisc', hp: 45, noCollide: true }, 450, 620);
      });
      await page.keyboard.down('c');
      // 执笔后方向键控制笔尖，战机留在起点。每 6 帧画 70 像素。
      for (const [key, count] of [['ArrowUp',6],['ArrowLeft',12],['ArrowDown',12],['ArrowRight',12],['ArrowUp',6]]) {
        await page.keyboard.down(key);
        await page.evaluate(n => {
          while (n--) window.stepSeal();
        }, count);
        await page.keyboard.up(key);
      }
      await page.keyboard.up('c');
      const result = await page.evaluate(async () => {
        const g = window.__game, w = g.world, brush = w.brush;
        window.stepSeal();
        const stamp = brush.stamps[0];
        if (!stamp) throw new Error('真实闭环未产生印章');
        const { CURVES } = await import('/src/ui/motion.ts');
        const add = g.r.top.add.bind(g.r.top);
        g.r.top.add = (id, params) => { if (id === 'fx_seal') window.sealDraw = { ...params }; add(id, params); };
        const samples = [];
        for (let i = 0; i <= 460; i++) {
          stamp.t = i / 1000; g.r.top.clear(); g.r.ribbonTop.clear(); brush.draw(g.r, w.real);
          const ratio = window.sealDraw.sx / stamp.scale;
          const curve = CURVES.spring(i / 460);
          samples.push({ age: stamp.t, ratio, curve });
        }
        return { sealed: brush.sealed, targetDead: window.sealTarget.dead, reduced: stamp.reduced, baseScale: stamp.scale,
          angleDegrees: stamp.rot * 180 / Math.PI, samples };
      });
      assert.ok(result.sealed >= 1); assert.equal(result.targetDead, true); assert.equal(result.reduced, reduced);
      assert.ok(Math.abs(result.angleDegrees) <= 3);
      assert.ok(result.samples.every(s => s.ratio >= .96 - 1e-9 && s.ratio <= 1.04 + 1e-9));
      if (reduced) assert.ok(result.samples.every(s => s.ratio === 1));
      else { assert.ok(Math.abs(result.samples[0].ratio - 1.04) < 1e-9); assert.equal(result.samples.at(-1).ratio, 1); assert.ok(result.samples.some(s => s.ratio < 1)); }
      const phases = [];
      for (const [name, age] of [['entry', .06], ['spring', .12], ['hold', .46], ['exit', 1.4]]) {
        const drawn = await page.evaluate(age => {
          const g = window.__game; g.world.brush.stamps[0].t = age; window.sealDraw = null; window.drawSealFrame();
          if (!window.sealDraw || g.r.gl.getError()) throw Error('未能正常绘制落印');
          return window.sealDraw;
        }, age);
        assert.ok(drawn.alpha > 0); if (reduced) assert.equal(drawn.flash, 0);
        phases.push({ name, age, ...drawn });
        await page.screenshot({ path: `${out}/${width}x${height}-${reduced ? 'reduced' : 'normal'}-${name}.png` });
      }
      assert.equal(phases[0].alpha, .46); assert.ok(Math.abs(phases[2].alpha - .92) < 1e-9);
      assert.ok(phases[3].alpha < phases[2].alpha);
      // 偏好按新战果记录；已有印章继续本次时间轴。
      await page.emulateMediaFeatures([{ name: 'prefers-reduced-motion', value: reduced ? 'no-preference' : 'reduce' }]);
      assert.equal(await page.evaluate(() => window.__game.world.brush.stamps[0].reduced), reduced);
      await page.evaluate(() => { const b = window.__game.world.brush; b.stamps[0].t = 1.59; b.update(.02); });
      assert.equal(await page.evaluate(() => window.__game.world.brush.stamps.length), 0);
      const placements = await page.evaluate(() => {
        const w = window.__game.world, b = w.brush, p = w.player;
        p.x = 450; p.y = 945;
        const circle = (x, y, hp, locked = false) => {
          w.enemies = []; b.clear(); p.ink = 1;
          const e = w.spawn({ sprite: 'e_chariot', hp, noCollide: true, invulnerable: locked }, x, y);
          if (locked) { e.data.cue = 'arrayEye'; e.y += 42; }
          if (!b.pointerDown(1, x, y + 66)) throw Error('无法起笔');
          for (let i = 1; i <= 24; i++) {
            const angle = i * Math.PI / 12;
            b.pointerMove(1, x + 66 * Math.sin(angle), y + 66 * Math.cos(angle), i === 24);
          }
          return { x: e.x, y: e.y, dead: e.dead, locked, stamp: { ...b.stamps[0] } };
        };
        const records = [circle(450, 420, 400, true), circle(78, 155, 400), circle(817, 1108, 400), circle(450, 420, 45)];
        b.clear(); w.enemies = [];
        return records;
      });
      for (const { x, y, dead, locked, stamp: s } of placements) {
        const half = s.scale * 128;
        assert.ok(s.x >= half && s.x <= 900 - half && s.y >= 86 + half && s.y <= 1200 - half);
        const distance = Math.max(Math.abs(s.x - x), Math.abs(s.y - y));
        if (dead) assert.ok(distance < 1 && s.scale > .5, '清场后保留圈心原尺寸落印');
        else assert.ok(distance - half >= 88, '落印不压住弱点或待开放的阵眼');
        if (locked) assert.ok(Math.abs(s.x - x) > 108 + half || Math.abs(s.y - y - 112) > 24 + half, '偏心圈保留射击提示');
      }
      assert.deepEqual(placements.map(p => p.dead), [false, false, false, true]);
      report.cases.push({ viewport: [width, height], ...result, phases, placements, lifecycleRemoved: true });
    }
    if (process.argv.includes('--motion-only')) continue;
    await page.evaluate(() => { window.__game.render = window.drawSealFrame; });
    await page.emulateMediaFeatures([{ name: 'prefers-reduced-motion', value: 'no-preference' }]);
    const performanceSamples = await page.evaluate(async () => {
      const g = window.__game, brush = g.world.brush, render = g.render.bind(g);
      const stamp = { x: 450, y: 620, t: 0, scale: .6, rot: 0, reduced: false };
      const result = []; let costs = [];
      g.render = () => { const start = performance.now(); render(); costs.push(performance.now() - start); };
      const run = (animated, count) => new Promise(resolve => {
        let n = 0, last = 0; const intervals = []; costs = [];
        const frame = now => {
          if (last) intervals.push(now - last); last = now;
          stamp.t = animated ? (n % 96) / 60 : .46; brush.stamps = [stamp];
          if (++n < count) requestAnimationFrame(frame); else {
            const stats = values => { const sorted = [...values].sort((a, b) => a - b); return { count: values.length, mean: values.reduce((a, b) => a + b, 0) / values.length,
              p95: sorted[Math.floor(sorted.length * .95)], over33ms: values.filter(v => v > 33.3).length }; };
            resolve({ animated, raf: stats(intervals), renderCpu: stats(costs) });
          }
        }; requestAnimationFrame(frame);
      });
      await run(false, 120);
      for (const animated of [false, true, true, false]) result.push(await run(animated, 180));
      g.render = render; brush.stamps = []; return result;
    });
    report.performance.push({ viewport: [width, height], samples: performanceSamples });
  }
  assert.deepEqual(report.errors, []);
  writeFileSync(`${out}/validation.json`, JSON.stringify(report, null, 2));
  console.log(JSON.stringify({ cases: report.cases.length, performanceViewports: report.performance.length, errors: report.errors, out }));
} finally { await browser.close(); }

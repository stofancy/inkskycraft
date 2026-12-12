// P0-08 集成验收：真实 World.say 转发、演出与出招反馈同屏、Boss/QTE、菜单恢复。
// 用法：node tools/validate-integration.mjs [服务 URL] [输出目录]
// 战斗画面由真实游戏绘制；Boss/QTE 的 HUD 固定为验收样本，便于检查布局。
import puppeteer from 'puppeteer-core';
import assert from 'node:assert/strict';
import { mkdirSync, writeFileSync } from 'node:fs';
const base = process.argv[2] ?? 'http://127.0.0.1:5174/';
const out = process.argv[3] ?? '.shots/p0-08/integration';
mkdirSync(out, { recursive: true });
const browser = await puppeteer.launch({
  executablePath: process.env.PUPPETEER_EXECUTABLE_PATH ?? '/usr/bin/google-chrome',
  headless: true, pipe: true,
  args: [...(process.env.SHOT_NOVK ? ['--use-angle=swiftshader', '--enable-unsafe-swiftshader'] : ['--use-angle=vulkan', '--enable-features=Vulkan']),
    '--ignore-gpu-blocklist', '--autoplay-policy=no-user-gesture-required', '--no-first-run'],
});
const delay = ms => new Promise(resolve => setTimeout(resolve, ms));
const report = { base, checks: [], geometry: [], errors: [] };
try {
  const page = await browser.newPage();
  page.on('pageerror', error => report.errors.push(error.message));
  // 软件渲染使用游戏内的高画质和半分辨率选项，DOM 和视口尺寸保持不变。
  if (process.env.SHOT_NOVK) await page.evaluateOnNewDocument(() => {
    if (location.protocol === 'http:' || location.protocol === 'https:') localStorage.setItem('inksky.settings.v1', JSON.stringify({ quality: 'high', renderScale: 0.5 }));
  });
  await delay(2000);
  await page.setViewport({ width: 1600, height: 900 });
  await page.goto(`${base}?stage=0&god=1&autofire=1`, { waitUntil: 'networkidle0' });
  await page.waitForFunction(() => window.__game?.state === 'playing');
  await delay(1600);
  await page.evaluate(() => {
    // 反复改变同一局游戏的宽高，验证实时调整窗口后的布局。
    const w = window.__game.world;
    w.tick = () => {};
    window.integrationHud = w.hud(60);
    Object.assign(window.integrationHud, { stageName: '晓山返笔', score: 122350, ink: .65, inkReady: true, lives: 5, bombs: 3, ripostes: 24 });
    w.hud = () => window.integrationHud;
  });
  for (const [width, height] of [[1600, 900], [1440, 900], [1024, 768], [900, 1200]]) {
    console.log(`HUD ${width} × ${height}`);
    await page.setViewport({ width, height });
    const forwarded = await page.evaluate(() => {
      const g = window.__game, w = g.world, ui = w.ui;
      window.integrationHud.boss = null;
      window.integrationHud.challenge = null;
      const original = ui.say, calls = [], actor = { name: '曜雀', portrait: '/art/companions/yaoque.png', expressions: { 急切: '/art/companions/qingli.png' } };
      ui.say = (...args) => { calls.push(args); original(...args); };
      w.say(actor, '急切', '跟紧我，前面有伏兵。');
      w.say(actor, '坚定', '守住前方，准备出招。', 15);
      ui.say = original;
      return { defaultDuration: calls[0][3], explicitDuration: calls[1][3], actorPreserved: calls[0][0] === actor, expression: calls[0][1] };
    });
    assert.deepEqual(forwarded, { defaultDuration: 4, explicitDuration: 15, actorPreserved: true, expression: '急切' });
    report.checks.push(`${width}: World.say 参数与默认时长`);
    for (const kind of ['presentation', 'boss-qte']) {
      await page.evaluate(kind => {
        const w = window.__game.world, ui = w.ui, hs = window.integrationHud;
        hs.activeMoves.feedback = kind === 'presentation' ? '回墨护身！' : '出招暂不可用';
        if (kind === 'presentation') {
          Object.assign(hs, { rescued: 1, charge: .5, rush: 0 });
          ui.stageCard(1, '晓山返笔', '一笔连起两岸，护送三人过桥。', 15);
          ui.notice('弱点暴露 · 攻击核心', 15);
        } else {
          Object.assign(hs, { rescued: 3, charge: 0, rush: .8 });
          ui.warning('铜雀', '小心它的双翼');
          hs.boss = { name: '铜雀', hp: .75, phasesLeft: 3, timer: 42, hint: '集中攻击核心' };
          hs.challenge = { action: 'focus', title: '核心反制', hint: '看准时机，保持移动。', duration: 5, remaining: 4, result: null, elapsed: 1 };
        }
      }, kind);
      await delay(800);
      const geometry = await page.evaluate(kind => {
        const rect = selector => {
          const e = document.querySelector(selector);
          if (!e) return null;
          const r = e.getBoundingClientRect();
          return { x: r.x, y: r.y, right: r.right, bottom: r.bottom, width: r.width, height: r.height, visibility: getComputedStyle(e).visibility };
        };
        return {
          viewport: [innerWidth, innerHeight], kind, play: rect('.play'),
          feedback: rect('.move-feedback-card'), feedbackText: document.querySelector('.move-feedback-card')?.textContent,
          dialogue: rect('.communication'), chapter: rect(kind === 'presentation' ? '.card' : '.warn'), notice: rect('.battle-notice'),
          left: rect('.host.l .hud'), right: rect('.host.r .hud'), score: rect('.score .digits'),
          ink: rect('.ink-value'), inkText: document.querySelector('.ink-value')?.textContent,
          rescue: rect('.rescue-count'), lit: document.querySelectorAll('.rescue .lantern.lit').length,
          charge: rect('.charge'), chargeText: document.querySelector('.charge')?.textContent,
          riposte: rect('.riposte'), ricochetText: document.querySelector('.riposte')?.textContent,
          lives: rect('[data-k="lives"]'), bombs: rect('[data-k="bombs"]'), weapon: rect('.loadout .wseal'),
          boss: kind === 'boss-qte' ? rect('.boss') : null, qte: kind === 'boss-qte' ? rect('.qte') : null,
          rows: document.querySelectorAll('.active-move,.active-moves').length,
        };
      }, kind);
      const overlaps = (a, b) => a && b && Math.min(a.right, b.right) > Math.max(a.x, b.x) && Math.min(a.bottom, b.bottom) > Math.max(a.y, b.y);
      assert.equal(geometry.rows, 0, '实战不常驻出招表');
      assert.equal(geometry.inkText, '65%');
      assert.equal(geometry.feedbackText, kind === 'presentation' ? '回墨护身！' : '出招暂不可用');
      assert.equal(geometry.lit, kind === 'presentation' ? 1 : 3);
      assert.equal(geometry.chargeText, kind === 'presentation' ? '蓄势 6 / 12' : '追击 4.0 秒');
      assert.equal(geometry.ricochetText, '反击 24 枚');
      const hud = ['left', 'right', 'score', 'ink', 'lives', 'bombs', 'weapon', 'charge', 'rescue', 'riposte'];
      const side = ['dialogue', 'chapter', 'notice', 'feedback'];
      for (const name of [...hud, ...side]) {
        const r = geometry[name];
        assert.ok(r && r.width > 0 && r.height > 0 && r.visibility === 'visible', `${width} ${name} 不可见`);
        assert.ok(r.x >= 0 && r.y >= 0 && r.right <= width && r.bottom <= height, `${width} ${name} 超出窗口`);
        if (width > height) assert.ok(!overlaps(geometry.play, r), `宽屏 ${name} 进入游戏区`);
        else assert.ok(r.bottom <= geometry.play.y + geometry.play.height * .25, `竖屏 ${name} 进入中央战斗区`);
      }
      for (const name of ['dialogue', 'chapter', 'notice', 'left', 'right', 'boss', 'qte']) {
        assert.ok(!overlaps(geometry.feedback, geometry[name]), `反馈与 ${name} 重叠 ${width}`);
      }
      for (const name of ['weapon', 'riposte', 'ink']) {
        assert.ok(!overlaps(geometry.dialogue, geometry[name]), `对白与 ${name} 重叠 ${width}`);
      }
      if (kind === 'boss-qte') {
        assert.ok(geometry.qte?.height > 0 && geometry.boss?.height > 0, 'Boss 和 QTE 可见');
        for (const name of ['left', 'right', 'boss']) assert.ok(!overlaps(geometry.qte, geometry[name]), `QTE 与 ${name} 重叠`);
      }
      report.geometry.push(geometry); report.checks.push(`${width}: ${kind} 演出、出招反馈、HUD 分区`);
      await page.screenshot({ path: `${out}/${width}x${height}-${kind}.png` });
    }
    await page.keyboard.press('Escape');
    await page.waitForSelector('.scr .pkeys', { visible: true });
    assert.equal(await page.evaluate(() => window.__game.state), 'paused');
    assert.equal(await page.$eval('.moves-dock', e => getComputedStyle(e).visibility), 'hidden');
    assert.equal(await page.$$eval('.presentation-dock .motion-glyph', glyphs => glyphs.some(e => e.checkVisibility({ visibilityProperty: true }))), false, '暂停后对白文字仍然可见');
    assert.match(await page.$eval('.scr .pkeys', e => e.textContent), /护身E/);
    await delay(450);
    await page.screenshot({ path: `${out}/${width}x${height}-pause.png` });
    await page.click('.scr .mi[aria-expanded="false"]');
    await page.waitForSelector('.scr .move-book', { visible: true });
    assert.equal(await page.$$eval('.scr .move-entry strong', entries => entries.filter(e => e.textContent.startsWith('主动')).length), 5);
    await delay(350);
    await page.screenshot({ path: `${out}/${width}x${height}-book.png` });
    await page.keyboard.press('Escape');
    await page.waitForFunction(() => window.__game.state === 'paused' && document.querySelector('.scr .move-book')?.hidden);
    await page.keyboard.press('Escape');
    await page.waitForFunction(() => window.__game.state === 'playing' && document.querySelector('.move-feedback-card.on'));
    assert.equal(await page.$eval('.moves-dock', e => getComputedStyle(e).visibility), 'visible');
    // 同一帧检查单独隐藏 HUD 的路径，避免下一帧 render 自动恢复造成竞争。
    const hidden = await page.evaluate(() => {
      const ui = window.__game.ui;
      ui.hud(window.integrationHud, false);
      const visibility = getComputedStyle(document.querySelector('.moves-dock')).visibility;
      ui.hud(window.integrationHud, true);
      return visibility;
    });
    assert.equal(hidden, 'hidden');
    assert.equal(await page.$eval('.moves-dock', e => getComputedStyle(e).visibility), 'visible');
    await page.evaluate(() => { window.integrationHud.activeMoves.feedback = ''; });
    await page.waitForSelector('.move-feedback-card', { hidden: true });
    report.checks.push(`${width}: 菜单、HUD 隐藏与恢复`);
  }
  for (const [width, height, stage, rescued] of [[1440, 900, 1, 3], [1024, 768, 2, 2], [900, 1200, 3, 0]]) {
    await page.setViewport({ width, height });
    await page.evaluate(() => window.__game.toTitle());
    await delay(800);
    const title = await page.$$eval('.scr:not([aria-hidden]) .title-menu .ml', labels => labels.map(e => e.textContent));
    assert.ok(title.includes('测 试') && title[0] === '开 始');
    await page.screenshot({ path: `${out}/${width}x${height}-title.png` });
    if (width === 1024) {
      await page.evaluate(() => [...document.querySelectorAll('.scr:not([aria-hidden]) .mi')].find(e => e.textContent.includes('操作说明')).click());
      await page.waitForSelector('.brush-lessons', { visible: true });
      await delay(450);
      await page.screenshot({ path: `${out}/${width}x${height}-howto.png` });
      // 让鼠标停在成长页进阶菜单将要出现的地方。
      await page.mouse.move(width / 2, height * .73);
      await page.evaluate(() => window.__game.world.onMilestone('成长 一'));
      await page.waitForSelector('.choice-grid', { visible: true });
      await delay(600);
      assert.equal(await page.$$eval('.choice-card[data-route] .choice-route', entries => entries.length), 3);
      assert.ok(await page.$('.choice-card:first-child.on'), '静止的指针不会抢走默认焦点');
      await page.screenshot({ path: `${out}/${width}x${height}-growth.png` });
      await page.hover('.choice-card:nth-child(2)');
      assert.ok(await page.$('.choice-card:nth-child(2).on'), '实际移动鼠标会切换选项');
      report.checks.push('核心操作与首次流派选择');
    }
    await page.evaluate(({ stage, rescued }) => {
      const g = window.__game;
      g.state = 'results';
      g.ui.screen('results', { results: { stage, rescued, stageName: ['晓山返笔', '灯河还名', '云垣断律'][stage - 1],
        ripostes: 43, score: 153240, bonus: 50000, kills: 86, graze: 9, sealed: 12, maxChain: 7, noMiss: true } });
    }, { stage, rescued });
    await page.waitForSelector('.scr .rnext.on');
    await delay(400);
    const result = await page.$eval('.res', e => ({
      saved: e.querySelectorAll('.lantern.lit').length, total: e.querySelectorAll('.lantern').length,
      score: e.querySelector('.tot .rv').textContent, ripostes: e.textContent.includes('反击弹数43'), overflow: e.scrollHeight > e.clientHeight + 1,
    }));
    assert.deepEqual(result, { saved: rescued, total: stage + 2, score: '203,240', ripostes: true, overflow: false });
    await page.screenshot({ path: `${out}/${width}x${height}-results.png` });
    report.checks.push(`${width}: 标题入口、支援进度与总分`);
  }
  assert.deepEqual(report.errors, []);
  writeFileSync(`${out}/validation.json`, JSON.stringify(report, null, 2));
  console.log(JSON.stringify({ checks: report.checks.length, errors: report.errors, out }));
} finally { await browser.close(); }

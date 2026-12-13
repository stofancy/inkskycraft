// 用正式游戏的结算、尾声与输入处理，指定各幕成果以覆盖不同归途。
// 用法：node tools/validate-ending.mjs [开发服务 URL] [截图目录]
import assert from 'node:assert/strict';
import { mkdirSync, writeFileSync } from 'node:fs';
import puppeteer from 'puppeteer-core';

const base = process.argv[2] ?? 'http://127.0.0.1:5173/';
const out = process.argv[3] ?? '.shots/ending';
mkdirSync(out, { recursive: true });
const browser = await puppeteer.launch({
  executablePath: process.env.CHROME_PATH ?? '/usr/bin/google-chrome',
  headless: true, pipe: true,
  args: ['--use-angle=swiftshader', '--enable-unsafe-swiftshader', '--ignore-gpu-blocklist', '--no-first-run'],
});
const delay = ms => new Promise(resolve => setTimeout(resolve, ms));
const report = { checks: [], errors: [] };
try {
  const page = await browser.newPage();
  page.on('pageerror', e => report.errors.push(e.message));
  await page.setViewport({ width: 1440, height: 900 });
  await page.goto(base, { waitUntil: 'load' });
  await page.waitForFunction(() => window.__game?.state === 'title', { timeout: 90000 });
  await page.evaluate(() => document.fonts.ready);
  // 退场会留下带 aria-hidden 的克隆屏。快速回到尾声时它仍可见，但不能操作。
  const current = '.scr.on.end-screen:not([aria-hidden])';
  const active = current + ' .end:not([inert]) ';
  const cases = [
    [1440, 900, [3, 4, 5], '万家灯火', 'Enter'],
    [1024, 768, [2, 2, 1], '提灯再渡', 'Escape'],
    [900, 1200, [3, 2, 5], '循声寻舟', 'click'],
    [390, 844, [3, 4, 3], '灯照下城', 'pad'],
    [1440, 900, [0, 0, 0], '提灯再渡', 'KeyZ'],
  ];
  for (const [width, height, saved, title, key] of cases) {
    await page.setViewport({ width, height });
    await page.emulateMediaFeatures([{ name: 'prefers-reduced-motion', value: key === 'pad' ? 'reduce' : 'no-preference' }]);
    const score = await page.evaluate(saved => {
      const g = window.__game;
      g.onStart();
      if (innerWidth === 390 || innerWidth === 1024) {
        g.world.signatures = [[208,338,450,399,670,369], [], [454,345,565,464,455,568,311,462,450,345]];
      }
      for (const [i, n] of saved.entries()) {
        g.world.recordRescue(n);
        g.toResults(g.stages[i]);
        g.onResultsDone();
      }
      return g.world.score;
    }, saved);
    await page.waitForSelector(active + '.end-art', { visible: true, timeout: 5000 });
    await page.$eval(active + '.end-art', e => e.decode());
    await delay(1300);
    const actual = await page.$eval(current, e => {
      const link = e.querySelector('a');
      const rects = [...e.querySelectorAll('h1,.end-story,.end-credits,.end-record,.go,.end-hint,.end-score')].map(node => node.getBoundingClientRect());
      return {
        title: e.querySelector('h1').textContent,
        art: e.querySelector('.end-art').currentSrc,
        counts: [...e.querySelectorAll('.end-record li')].map(row => row.querySelectorAll('.lantern.lit').length),
        score: e.querySelector('.end-score b').textContent, href: link.href, target: link.target,
        credits: e.querySelector('.end-credits p').textContent,
        overflow: e.scrollWidth > e.clientWidth + 1 || e.scrollHeight > e.clientHeight + 1 ||
          rects.some(r => r.bottom > innerHeight + 1 || r.right > innerWidth + 1 || r.top < 0 || r.left < 0),
      };
    });
    await page.screenshot({ path: out + '/' + width + 'x' + height + '-' + saved.join('') + '.png' });
    assert.equal(actual.title, title);
    const art = { 万家灯火: 'homecoming', 提灯再渡: 'bridge', 循声寻舟: 'boat', 灯照下城: 'city' }[title];
    assert.equal(actual.art, new URL('art/epilogue/' + art + '.webp', base).href);
    assert.deepEqual(actual.counts, saved);
    assert.equal(actual.score, score.toLocaleString('en-US'));
    assert.equal(actual.href, new URL('audio/credits.html', base).href);
    assert.equal(actual.target, '_blank');
    assert.match(actual.credits, /Musopen · Czech National Symphony Orchestra · RafaelCaro · xserra/);
    assert.equal(actual.overflow, false, width + ' 视口文字越界');
    if (width === 1024 || width === 390) {
      for (const input of ['keyboard','pointer']) {
        if (input === 'keyboard') {
          await page.keyboard.press('ArrowRight');
          await page.waitForSelector(active + '.view-scroll.on',{timeout:3500});
          await page.keyboard.press('Enter');
        } else await page.click(active + '.view-scroll');
        await page.waitForSelector(current + ' .keepsake button:first-child:enabled',{timeout:5000});
        const view = await page.$eval(current + ' .keepsake',pane=>{
          const paper = pane.querySelector('.paper');
          const footer = pane.querySelector('footer').getBoundingClientRect();
          paper.scrollLeft = paper.scrollWidth;
          return [paper.scrollLeft > 0, footer.bottom <= innerHeight && footer.right <= innerWidth];
        });
        assert.deepEqual(view,[width === 390,true]);
        if (input === 'keyboard') {
          await page.screenshot({path:out+'/album-'+width+'.png'});
          await page.keyboard.press('Escape');
        } else await page.click(current + ' .keepsake button:last-child');
        await page.waitForSelector(active + '.view-scroll.on',{timeout:3500});
        assert.equal(await page.evaluate(()=>window.__game.state),'ending');
      }
    } else assert.equal(await page.$(active + '.view-scroll'), null);
    if (key === 'Enter') {
      await page.keyboard.press('ArrowLeft');
      await page.waitForSelector(active + '.end-credits.on');
      await page.keyboard.press('ArrowRight');
      await page.waitForSelector(active + '.go.on');
    }
    if (key === 'click') await page.click(active + '.go');
    else if (key === 'pad') {
      // 收卷后焦点留在「看画卷」。用十字键移回「返回标题」再按 A，直接按 A 会再次展卷。
      const press = index => page.evaluate(index => {
        const buttons = Array.from({ length: 17 }, (_, i) => ({ pressed: i === index, value: i === index ? 1 : 0 }));
        Object.defineProperty(navigator, 'getGamepads', { configurable: true, value: () => [{ connected: true, mapping: 'standard', axes: [0, 0], buttons }] });
      },index);
      await press(14);
      await page.waitForSelector(active + '.go.on',{timeout:3500});
      await press(0);
    }
    else await page.keyboard.press(key);
    await page.waitForFunction(() => window.__game.state === 'title' && document.querySelector('.ik > .scr:not([aria-hidden]) .title-menu'), { timeout: 5000 });
    if (key === 'pad') await page.evaluate(() => { delete navigator.getGamepads; });
    report.checks.push({ width, height, saved, title, key });
  }
  const restarted = await page.evaluate(() => {
    const g = window.__game, ui = g.ui;
    const run = checkpoint => {
      g.toTitle();
      g.onTestStart({ chapter: 2, checkpoint, bossPhase: 1, god: true, companions: [], passives: [] });
      g.input.poll();
      g.update(1 / 60);
    };
    run('W55');
    g.world.recordRescue();
    ui.say('老盾', '平静', '救出 1/4 艘灯舟。', 10);
    ui.notice('旧消息', 10);
    ui.warning('旧首领', '旧提示');
    ui.popup(450, 550, '旧分数', 'score');
    run('W01');
    const stale = document.querySelector('.presentation-dock').textContent.includes('救出 1/4') ||
      !!document.querySelector('.battle-notice,.warn,.pop[style*="display: block"]');
    const saved = g.world.rescued, checkpoint = g.world.currentCheckpoint;
    run('start');
    for (let i = 0; i < 170; i++) g.update(1 / 60);
    g.render();
    return { stale, saved, checkpoint, dialogue: document.querySelector('.dialogue-text')?.textContent };
  });
  assert.deepEqual(restarted, { stale: false, saved: 0, checkpoint: 'W01', dialogue: '听见橹声了。左岸还有一船人。' });
  report.checks.push(restarted);
  await page.evaluate(() => { window.__game.toTitle(); window.__game.toEnding(); });
  await page.waitForSelector(active + '.end-credits a', { visible: true });
  const opened = browser.waitForTarget(t => t.url() === new URL('audio/credits.html', base).href, { timeout: 5000 });
  await page.click(active + '.end-credits a');
  await opened;
  assert.equal(await page.evaluate(() => window.__game.state), 'ending');
  report.checks.push('署名链接另开标签，保留尾声');
  assert.deepEqual(report.errors, []);
  console.log(JSON.stringify(report));
} finally {
  writeFileSync(out + '/validation.json', JSON.stringify(report, null, 2));
  await browser.close();
}

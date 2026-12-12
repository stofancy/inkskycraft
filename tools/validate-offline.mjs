// npm run offline && node tools/validate-offline.mjs [单文件 HTML 路径]
import assert from 'node:assert/strict';
import { tmpdir } from 'node:os';
import { join, resolve } from 'node:path';
import { pathToFileURL } from 'node:url';
import puppeteer from 'puppeteer-core';

const url = pathToFileURL(resolve(process.argv[2] ?? join(tmpdir(), 'inksky-offline.html'))).href;
const browser = await puppeteer.launch({
  executablePath: process.env.CHROME_PATH ?? process.env.PUPPETEER_EXECUTABLE_PATH ?? '/usr/bin/google-chrome',
  headless: true, pipe: true, args: ['--use-angle=swiftshader', '--enable-unsafe-swiftshader', '--ignore-gpu-blocklist'],
});

try {
  const page = await browser.newPage(), errors = [];
  await page.setOfflineMode(true);
  page.on('pageerror', e => errors.push(e.message));
  page.on('request', r => {
    if (r.url() !== url && !/^(blob|data):/.test(r.url())) errors.push(r.url().slice(0,150));
  });
  page.on('console', m => {
    if (m.type() === 'error' || /图片加载失败|音频初始化失败/.test(m.text())) errors.push(m.text().slice(0,150));
  });

  async function title() {
    await page.waitForFunction(() => window.__game?.state === 'title', { timeout: 45000 });
    return page.evaluate(async () => {
      const ms = Math.round(performance.now());
      await document.fonts.ready;
      await Promise.all([...document.images].map(img => img.decode()));
      const fonts = [...document.fonts].filter(f => f.status === 'loaded').map(f => f.family);
      if (navigator.onLine || !['InkskyFangsong', 'InkskyNumbers'].every(f => fonts.includes(f))) throw Error('离线字体未就绪');
      return ms;
    });
  }
  await page.goto(url);
  const boot = await title();
  await page.mouse.click(12, 12);
  await page.evaluate(() => window.__game.audio.init());

  // 第一幕在署名前播放，后两幕从署名页回来再首次播放。
  async function stage(chapter) {
    await page.evaluate(chapter => {
      const g = window.__game;
      g.toTitle();
      g.onTestStart({ chapter, checkpoint: 'W03', companions: [], passives: [] });
    }, chapter);
    await page.waitForFunction(id => {
      const track = window.__game.audio.diagnostics().playing;
      return track?.id === id && track.deck.el.currentTime > 0 && !track.deck.el.paused;
    }, { timeout: 15000 }, 'stage' + chapter);
    return page.evaluate(() => window.__game.audio.diagnostics().playing.deck.el.src);
  }
  const first = await stage(1);
  assert.match(first, /^blob:/);
  const expected = await page.evaluate(() => {
    const g = window.__game;
    g.toTitle();
    g.ui.screen('ending', { savedByStage: [3,4,5] });
    return document.querySelectorAll('[id^="audio/music/"]').length;
  });
  const opened = browser.waitForTarget(t => t.type() === 'page' && t.url().startsWith('blob:'));
  await page.click('.end-credits a');
  const credits = await (await opened).page();
  await credits.setOfflineMode(true);
  await credits.waitForFunction(() => document.readyState === 'complete' && document.querySelector('a.track'));
  const clips = await credits.evaluate(async () => {
    const links = document.querySelectorAll('a.track');
    for (const link of links) {
      if (!link.href.startsWith('data:audio/ogg;base64,')) throw Error(link.textContent);
      const audio = new Audio();
      audio.preload = 'metadata';
      await new Promise((ok, fail) => {
        audio.onloadedmetadata = () => audio.duration > 0 ? ok() : fail(Error(link.textContent));
        audio.onerror = () => fail(Error(link.textContent));
        audio.src = link.href;
      });
    }
    return links.length;
  });
  assert.equal(clips, expected);
  await credits.click('a.track');
  await credits.waitForFunction(() => document.querySelector('audio')?.currentTime > 0);
  await credits.close();
  await page.bringToFront();
  await stage(2);
  await stage(3);
  assert.equal(await stage(1), first, '重复进关时应复用录音');
  const retained = await page.evaluate(() =>
    [...document.querySelectorAll('[id^="audio/music/"][data-url]')].filter(n => n.firstChild).map(n => n.id));
  assert.deepEqual(retained, [], '录音及署名页都已生成后应释放原始文本');
  assert.deepEqual(await page.evaluate(() =>
    Object.entries(window.__game.audio.diagnostics().status).filter(([,state]) => state === 'failed')), []);

  await page.evaluate(() => window.__game.onDifficultyChange('easy'));
  await page.reload();
  const reload = await title();
  assert.equal(await page.evaluate(() => window.__game.world.diffId), 'easy');
  assert.deepEqual(errors, []);
  console.log({boot, reload, clips});
} finally {
  await browser.close();
}

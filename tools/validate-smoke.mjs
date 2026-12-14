// node tools/validate-smoke.mjs [预览 URL、file: URL 或单文件路径] [独立输出目录]
// 走正常开局，所有操作用浏览器键鼠。只读取场景、战场坐标和播放器诊断，不接管游戏循环。
import assert from 'node:assert/strict';
import { mkdir, mkdtemp, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join, resolve } from 'node:path';
import { pathToFileURL } from 'node:url';
import puppeteer from 'puppeteer-core';

const [source = 'http://127.0.0.1:5173/', output] = process.argv.slice(2);
const url = /^(?:https?|file):/i.test(source) ? new URL(source) : pathToFileURL(source);
const offline = url.protocol === 'file:';
const out = output ? resolve(output) : await mkdtemp(join(tmpdir(), 'inksky-smoke-'));
await mkdir(out, { recursive: true });
const start = performance.now();
const elapsed = () => Math.round(performance.now() - start);
const report = { ok: false, source, steps: [], errors: [] };
const step = name => report.steps.push({ name, ms: elapsed() });
const problem = message => report.errors.push(String(message).slice(0, 500));
const screen = '.scr.on:not([aria-hidden])';
const title = screen + ' .title-menu';
const pause = screen + ' .pause-panel';
let browser, page;

try {
  step('加载游戏入口');
  assert.equal(url.search, '', '请使用未附加调试参数的正常入口');
  browser = await puppeteer.launch({
    executablePath: process.env.CHROME_PATH ?? process.env.PUPPETEER_EXECUTABLE_PATH ?? '/usr/bin/google-chrome',
    headless: true, pipe: true, defaultViewport: { width: 1024, height: 640 },
    ignoreDefaultArgs: ['--mute-audio'],
    args: ['--use-angle=swiftshader', '--enable-unsafe-swiftshader', '--ignore-gpu-blocklist'],
  });
  page = await browser.newPage();
  page.setDefaultTimeout(12000);
  page.on('pageerror', problem);
  page.on('console', m => {
    if (m.type() === 'error' || /WebGL 上下文丢失|图片加载失败|音频初始化失败/.test(m.text())) problem(m.text());
  });
  if (offline) {
    await page.setOfflineMode(true);
    page.on('request', r => {
      if (r.url() !== url.href && !/^(blob|data):/.test(r.url())) problem('离线包额外请求 ' + r.url());
    });
  }
  const shot = name => page.screenshot({ path: join(out, name + '.png') });
  const menu = async (selector, state, label, timeout = 12000) => {
    await page.waitForFunction((selector, state) => {
      const panel = document.querySelector(selector);
      return document.querySelector('body > pre') || (window.__game?.state === state &&
        panel?.getBoundingClientRect().height > 0 && Number(getComputedStyle(panel).opacity) > .95);
    }, { timeout }, selector, state);
    const button = selector + ' .mi:first-child';
    const text = await page.$eval(button + ' .ml', e => e.innerText.replace(/\s/g, ''));
    assert.equal(text, label);
    return button;
  };
  const response = await page.goto(url.href, { waitUntil: 'domcontentloaded', timeout: 60000 });
  if (!offline) assert.ok(response?.ok(), '入口 HTTP ' + response?.status());
  const play = await menu(title, 'title', '开始', 60000);
  await page.$eval(screen + ' .ttl img.ch', img => img.decode());
  await shot('01-title');

  step('点击开始，进入第一幕');
  await page.click(play);
  await page.waitForFunction(() => window.__game.state === 'playing' &&
    document.querySelector('.host:not(.off) [data-k="stageNo"]')?.innerText === '第一幕' &&
    document.querySelector('[data-k="weaponName"]')?.innerText === '火羽');
  const { x, field } = await page.evaluate(() => ({
    x: window.__game.world.player.x, field: window.__game.r.playCss,
  }));

  step('切到光束并向右飞行');
  await page.keyboard.press('2');
  await page.keyboard.down('ArrowRight');
  try {
    await page.waitForFunction(x => window.__game.world.player.x >= x + 42 &&
      document.querySelector('[data-k="weaponName"]')?.innerText === '光束', {}, x);
  } finally { await page.keyboard.up('ArrowRight'); }
  report.flight = await page.evaluate(() => {
    const p = window.__game.world.player;
    return { x: p.x, weapon: p.weapon };
  });
  assert.equal(report.flight.weapon, 'blue');

  step('在战场拖画，松开留下墨墙');
  const move = x => page.mouse.move(field.x + field.w * x / 900, field.y + field.h * 760 / 1200);
  await move(235);
  await page.mouse.down();
  try {
    await move(665);
    await page.waitForFunction(() => window.__game.world.brush.active);
  } finally { await page.mouse.up(); }
  await page.waitForFunction(() => {
    const { brush, riposte } = window.__game.world;
    return !brush.active && brush.released.at(-2) - brush.released[0] > 400 && riposte.hasWalls;
  });

  step('检查画面和手势解锁后的实播配乐');
  // 读取浏览器已合成的战场中央，避开左右 HUD 及 WebGL 提交后清空的绘图缓冲。
  const png = Buffer.from(await shot('02-flight')).toString('base64');
  report.contrast = await page.evaluate(async (png, rect) => {
    const img = new Image();
    img.src = 'data:image/png;base64,' + png;
    await img.decode();
    const c = new OffscreenCanvas(32, 32).getContext('2d');
    c.drawImage(img, rect.x, rect.y + rect.h * .4, rect.w, rect.h * .5, 0, 0, 32, 32);
    const px = c.getImageData(0, 0, 32, 32).data;
    let low = 255, high = 0;
    for (let i = 0; i < px.length; i += 4) {
      const light = (px[i] + 2 * px[i + 1] + px[i + 2]) / 4;
      low = Math.min(low, light);
      high = Math.max(high, light);
    }
    return high - low;
  }, png, field);
  assert.ok(report.contrast > 12, '战场画面近乎纯色');
  await page.waitForFunction(() => {
    const audio = window.__game.audio.diagnostics(), song = audio?.playing;
    return audio?.G.ctx.state === 'running' && ['stage1', 'raid'].includes(song?.id) &&
      !song.deck.el.paused && song.deck.el.currentTime > 0;
  });
  report.music = await page.evaluate(() => window.__game.audio.diagnostics().playing.id);

  step('暂停，确认战斗停止推进');
  await page.keyboard.press('Escape');
  const resume = await menu(pause, 'paused', '继续');
  const paused = await page.evaluate(() => {
    const w = window.__game.world;
    return { time: w.time, real: w.real };
  });
  await shot('03-pause');
  await page.waitForFunction(real => window.__game.world.real > real + .05, {}, paused.real);
  assert.equal(await page.evaluate(() => window.__game.world.time), paused.time, '暂停期间仍在推进战斗');

  step('点击继续，确认战斗恢复');
  await page.click(resume);
  await page.waitForFunction(t => window.__game.state === 'playing' && window.__game.world.time > t &&
    document.querySelector('.host:not(.off) .hud-pause')?.offsetWidth, {}, paused.time);
  step('再次暂停并二次确认回到标题');
  await page.click('.hud-pause');
  await menu(pause, 'paused', '继续');
  const quit = pause + ' [data-action="quit"]';
  await page.click(quit);
  assert.equal(await page.$eval(quit + ' .ml', el => el.innerText), '再按一次确认');
  await page.click(quit);
  await menu(title, 'title', '开始');
  assert.deepEqual(report.errors, [], '浏览器报告了错误');
  report.ok = true;
} catch (error) {
  process.exitCode = 1;
  report.failure = { step: report.steps.at(-1).name, message: String(error.stack ?? error).slice(0, 1800) };
  if (page && !page.isClosed()) {
    await page.screenshot({ path: join(out, 'failure.png') }).catch(problem);
    report.failure.screen = await page.evaluate(() => {
      const visible = document.querySelector('body > pre') ?? document.querySelector('.scr.on:not([aria-hidden])') ??
        document.querySelector('#ui');
      return { state: window.__game?.state, text: visible?.innerText.slice(0, 500) };
    }).catch(problem);
  }
  console.error('冒烟检查未通过', report.failure, report.errors);
} finally {
  await browser?.close();
  report.ms = elapsed();
  await writeFile(join(out, 'report.json'), JSON.stringify(report, null, 2) + '\n');
  console.log(report.ok ? '冒烟检查通过' : '失败记录已保存', report.ms + 'ms', out);
}

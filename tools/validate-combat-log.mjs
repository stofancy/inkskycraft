// node tools/validate-combat-log.mjs [本地预览 URL 或离线 HTML] [截图目录]
// 独立浏览器存档。演武无敌，固定 60 Hz，只省掉交火过程中的绘制，不改血量和日志。
import assert from 'node:assert/strict';
import { mkdir, mkdtemp, readFile, readdir, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { setTimeout as delay } from 'node:timers/promises';
import { pathToFileURL } from 'node:url';
import puppeteer from 'puppeteer-core';

const [source = 'http://127.0.0.1:5173/', out] = process.argv.slice(2);
const url = /^(https?|file):/.test(source) ? new URL(source) : pathToFileURL(source);
if (out) await mkdir(out, { recursive: true });
const browser = await puppeteer.launch({
  executablePath: process.env.CHROME_PATH ?? '/usr/bin/google-chrome', pipe: true,
  args: ['--use-angle=swiftshader', '--enable-unsafe-swiftshader', '--ignore-gpu-blocklist'],
});
const dir = await mkdtemp(join(tmpdir(), 'inksky-combat-'));
try {
  const page = await browser.newPage(), errors = [];
  const cdp = await page.createCDPSession();
  await cdp.send('Browser.setDownloadBehavior', { behavior: 'allow', downloadPath: dir });
  page.on('pageerror', e => errors.push(e.message));
  page.on('request', r => {
    if (r.method() !== 'GET' || /inksky\.combat|inputSeconds|%22damage%22/.test(r.url())) errors.push(r.method() + ' ' + r.url().slice(0, 100));
  });
  if (url.protocol === 'file:') await page.setOfflineMode(true);
  const live = '.scr.on:not([aria-hidden]) ';
  const action = id => live + '[data-action="' + id + '"]';
  const click = id => page.click(action(id));
  const records = () => page.evaluate(() => JSON.parse(localStorage.getItem('inksky.combat.v1') ?? '[]'));
  const title = () => page.waitForFunction(() => window.__game?.state === 'title' &&
    document.querySelector('.scr.on:not([aria-hidden]) .title-menu'), { timeout: 60000 });
  const shot = async name => {
    await page.waitForFunction(() => !document.querySelector('.scr[aria-hidden]'));
    if (out) await page.screenshot({ path: join(out, name + '.png') });
  };
  await page.setViewport({ width: 1024, height: 600 });
  await page.goto(url.href, { timeout: 60000 });
  await title();
  assert.deepEqual(await records(), []);

  const actual = await page.evaluate(() => {
    const g = window.__game, w = g.world;
    g.input.onFirstGesture = null;
    g.onTestStart({ chapter: 1, checkpoint: 'SERPENT', bossPhase: 1, god: true,
      weapon: 'red', power: 6, missile: 2, brushPower: 1, bombLevel: 1, companions: ['laodun'], passives: [] });
    const step = () => { g.input.poll(); g.update(1 / 60); };
    const press = code => {
      dispatchEvent(new KeyboardEvent('keydown', { code }));
      step();
      dispatchEvent(new KeyboardEvent('keyup', { code }));
    };
    const until = ratio => {
      for (let i = 0; i < 1800; i++) {
        step();
        const head = w.bossE;
        if (head?.data.paperBattle?.phase === 1 && head.hp > 0 && head.hp <= head.maxHp * ratio) return head;
      }
      throw Error('纸龙首段未达到目标余血比例 ' + ratio);
    };
    until(.95);
    press('KeyX');
    const head = until(.2);
    press('Digit2');
    press('Escape');
    return { hp: head.maxHp, remaining: head.hp, time: w.t, state: g.state };
  });
  assert.equal(actual.state, 'paused');
  await click('combat-log');
  await shot('01-paused');
  const scroll = live + '.log-scroll';
  assert.match(await page.$eval(scroll, el => el.innerText), /巡检/);
  await page.hover(scroll);
  await page.mouse.wheel({ deltaY: 480 });
  await page.waitForFunction(s => document.querySelector(s).scrollTop > 0, {}, scroll);
  await shot('02-events');
  await click('export-log');
  const download = async started => {
    const name = 'inksky-' + started + '.json';
    for (let i = 0; i < 100 && !(await readdir(dir)).includes(name); i++) await delay(50);
    return JSON.parse(await readFile(join(dir, name), 'utf8'));
  };
  const [saved] = await records();
  const run = await download(saved.started);
  assert.deepEqual(run, saved);
  assert.equal(run.casts, 1);
  assert.ok(run.revision && (await page.$eval(scroll, el => el.innerText)).includes('版本'));
  assert.equal(run.kit.weapon, 'blue');
  assert.ok(run.changes.some(e => e.label.includes('换色')));
  assert.equal(run.bars.length, 1);
  const [bar] = run.bars;
  assert.equal(bar.phase, 1);
  assert.equal(bar.kit.weapon, 'red');
  assert.equal(bar.kit.crewLevels['老盾'], 1);
  assert.ok(bar.events.some(e => e.label.includes('换色')));
  assert.equal(bar.hp, actual.hp);
  assert.ok(Math.abs(bar.remaining - actual.remaining) < .01);
  const damage = Object.values(bar.damage).reduce((sum, n) => sum + n, 0);
  assert.ok(Math.abs(damage - (actual.hp - actual.remaining)) < .1, JSON.stringify(bar));
  assert.ok(bar.damage.red > 0 && bar.damage.mantra > 0 && bar.events.some(e => e.label.includes('泼墨')));
  assert.ok(bar.inputSeconds > 0 && bar.seconds > 0 && bar.kit.power === 6);
  assert.equal(await page.evaluate(() => __game.world.t), actual.time, '浏览记录时战斗仍在推进');

  await click('log-back');
  await page.waitForSelector(action('combat-log') + '.on');
  await click('retry-practice');
  await page.waitForFunction(() => __game.state === 'playing');
  await page.keyboard.press('Escape');
  await page.waitForSelector(action('quit'));
  // 一次发送双击。软件渲染首帧阻塞时，分两次定位可能跨过 2.5 秒的确认窗口。
  await page.click(action('quit'), { count: 2 });
  assert.equal(await page.evaluate(() => __game.state), 'title', '暂停双击退出后应回到标题');
  await title();
  const history = await records();
  assert.deepEqual(history.map(r => r.status), ['left', 'restart']);
  assert.equal(history[1].id, saved.id);
  assert.deepEqual(history[1].kit, saved.kit, '重试时上一局装备被重置覆盖');
  assert.equal(history[1].bars[0].seconds, bar.seconds);

  // 启用触屏会重载页面，同一浏览器上下文保留两局存档。
  await page.setViewport({ width: 320, height: 568, isMobile: true, hasTouch: true });
  await title();
  assert.deepEqual(await records(), history);
  await page.tap(live + '.title-menu ::-p-text(设 置)');
  await page.waitForSelector(live + '.settings-panel');
  await page.tap(action('combat-log'));
  await page.tap(action('log-older'));
  await shot('03-touch');
  assert.match(await page.$eval(scroll, el => el.innerText), /巡检/);
  assert.equal(await page.$eval(live + '.combat-log', el => {
    const body = el.querySelector('.log-scroll');
    return el.scrollWidth <= el.clientWidth + 1 && body.scrollWidth <= body.clientWidth + 1 &&
      parseFloat(getComputedStyle(body).fontSize) >= 14 && body.clientHeight > 160 &&
      [...el.querySelectorAll('button')].every(b => b.offsetHeight >= 44 && b.getBoundingClientRect().right <= innerWidth);
  }), true, '窄屏出现横向裁切或字号、按钮不足');
  await rm(join(dir, 'inksky-' + saved.started + '.json'));
  await page.tap(action('export-log'));
  assert.deepEqual(await download(saved.started), history[1], '换局后应导出选中局');
  await page.tap(action('log-newer'));
  assert.ok(await page.$eval(action('log-newer'), b => b.disabled));
  await page.tap(action('log-back'));
  await page.waitForSelector(live + '.settings-panel');
  // 从收尾封印起练没有单独血条。随后停在查封令超时一秒，验证触屏上能区分两个时段。
  await page.evaluate(() => {
    const g = window.__game, w = g.world;
    const opts = { bossPhase:3, god:true, weapon:'red', power:6, missile:2, brushPower:1, bombLevel:1,
      companions:[], passives:[] };
    const step = () => { g.input.poll(); g.update(1/60); };
    g.applySettings({ ...g.settings, autoFire:false });
    g.onTestStart({ ...opts, chapter:3, checkpoint:'PENG' });
    for (let i=0; i<900 && w.bossE?.data.phase !== 3; i++) step();
    if (w.bossE?.data.phase !== 3) throw Error('未进入天城封印');
    g.onQuitToTitle();
    g.onTestStart({ ...opts, chapter:1, checkpoint:'SERPENT' });
    for (let i=0; i<900 && !w.bossPhaseLimit; i++) step();
    for (let i=0; i<2400 && w.bossPhaseLimit; i++) step();
    for (let i=0; i<60; i++) step();
    g.onPause();
  });
  await page.waitForSelector(action('combat-log'));
  await page.tap(action('combat-log'));
  await shot('04-touch-recovery');
  const timed = (await records())[0].bars[0];
  assert.equal(timed.result, 'survived');
  assert.deepEqual(timed.recovery, { result:'active', inputSeconds:1 });
  const details = await page.$eval(scroll, el => el.innerText);
  for (const label of ['补救中', '限时内实操', '超时余血', '补救另用 1.00 秒', '限时内伤害'])
    assert.ok(details.includes(label), label);
  await page.tap(action('log-older'));
  assert.match(await page.$eval(scroll, el => el.innerText), /封印不单独计时/);
  // 用固定记录单测十秒边界、筛选与跳转。战斗实测在上方完成，不把测试记录用作战斗结果。
  await page.tap(action('log-back'));
  const fixture = { ...saved, id:'fixed', started:saved.started+1, status:'won', bars:[
    { ...bar, result:'broken', inputSeconds:10, remaining:0, damage:{red:bar.hp} },
    { ...bar, phase:2, name:'钩船', result:'broken', inputSeconds:10.01, remaining:0 },
    { ...bar, phase:3, name:'查封令', result:'cut', inputSeconds:4, remaining:0 },
    { ...bar, phase:4, name:'失控', result:'left', inputSeconds:3 },
    { ...bar, phase:1, boss:'衡天 · 鲲', name:'北冥开眼', result:'broken', inputSeconds:5, remaining:0, damage:{disarm:bar.hp} },
    { ...bar, phase:3, boss:'衡天 · 鲲', name:'三垣择一', result:'broken', offer:true, inputSeconds:2, remaining:0 },
    { ...bar, boss:'衡天 · 鹏', name:'鹏断律', result:'broken', bypassed:12, inputSeconds:4, remaining:0 },
  ] };
  await page.evaluate(run => localStorage.setItem('inksky.combat.v1',JSON.stringify([run])),fixture);
  await page.tap(action('combat-log'));
  const filter = i => action('log-filter') + ':nth-child(' + i + ')';
  await page.tap(filter(2));
  assert.deepEqual(await page.$$eval(live+'.log-fast button', els=>els.map(e=>e.querySelector('strong').textContent)),
    ['5.00 秒','10.00 秒']);
  await page.tap(live+'.log-fast button:nth-child(2)');
  assert.ok(await page.$eval(scroll, el=>Math.abs(el.getBoundingClientRect().top-
    el.querySelectorAll('section')[1].getBoundingClientRect().top)<2),'点速破后没有定位到对应段');
  await page.tap(filter(3));
  assert.equal(await page.$$eval(live+'.log-summary button',els=>els.length),4);
  await page.tap(live+'.log-summary button:first-child');
  const top = await page.$eval(scroll, el=>el.getBoundingClientRect().top);
  assert.ok(await page.$eval(live+'.log-scroll section:last-child',(e,y)=>Math.abs(e.getBoundingClientRect().top-y)<2 &&
    e.querySelector('h3').innerText.includes('巡检'),top),'分段跳转顺序错误');
  await page.tap(action('export-log'));
  assert.deepEqual(await download(fixture.started),fixture,'筛选后应导出完整一局');
  await page.keyboard.press('v');
  await page.waitForSelector(filter(4)+'[aria-pressed=true]');
  assert.ok(await page.$eval(scroll,el=>el.scrollTop===0 && el.innerText.includes('北冥开眼') && !el.innerText.includes('巡检')));
  await page.evaluate(() => {
    const pad={ connected:true, axes:[0,0], buttons:Array.from({length:17},()=>({pressed:false,value:0})) };
    Object.defineProperty(navigator,'getGamepads',{ configurable:true, value:()=>[pad] });
    window.__game.input.poll();
    pad.buttons[3].pressed=true;
    pad.buttons[3].value=1;
  });
  await page.waitForSelector(filter(5)+'[aria-pressed=true]');
  assert.match(await page.$eval(scroll,el=>el.innerText), /鹏断律/);
  assert.deepEqual(errors, []);
  console.log('已验证纸龙首段实扣血、暂停导出、重试、刷新、筛选与触屏换局', { actual, damage, sources: bar.damage });
} finally {
  await browser.close();
  await rm(dir, { recursive: true, force: true });
}

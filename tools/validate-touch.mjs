// node tools/validate-touch.mjs [开发服务 URL] [截图目录]
import assert from 'node:assert/strict';
import { mkdirSync, writeFileSync } from 'node:fs';
import puppeteer from 'puppeteer-core';

const base = process.argv[2] ?? 'http://127.0.0.1:5173/';
const out = process.argv[3] ?? '.shots/touch';
mkdirSync(out, {recursive:true});
const browser = await puppeteer.launch({
  executablePath: process.env.CHROME_PATH ?? '/usr/bin/google-chrome',
  headless: true, pipe: true,
  args: ['--use-angle=swiftshader', '--enable-unsafe-swiftshader', '--ignore-gpu-blocklist', '--no-first-run'],
});
const report = { checks: [], errors: [] };
try {
  const page = await browser.newPage();
  page.on('pageerror', e => report.errors.push(e.message));
  const cdp = await page.createCDPSession();
  const viewport = (width, height) => page.setViewport({width, height, hasTouch:true, isMobile:true});
  const frame = () => page.evaluate(() => new Promise(done => requestAnimationFrame(() => requestAnimationFrame(done))));
  const shot = name => page.screenshot({path:out + '/' + name + '.png'});
  const center = (id, selector = '[data-touch="' + id + '"]') => page.$eval(selector, el => {
    const r = el.getBoundingClientRect();
    return {x:Math.round(r.x + r.width/2), y:Math.round(r.y + r.height/2)};
  });
  let serial = 0;
  const dispatch = (type, ...points) => {
    if (type === 'touchStart') serial += 2;
    return cdp.send('Input.dispatchTouchEvent', {
      type, touchPoints: points.map((p,i) => ({id:serial+i, ...p})),
    });
  };
  const tap = async id => {
    await dispatch('touchStart', await center(id));
    await dispatch('touchEnd');
    await frame();
  };
  const clear = async () => {
    await frame();
    const state = await page.evaluate(() => {
      const {input,world} = window.__game;
      return { x:input.axisX, y:input.axisY, held:[...input.cur], brush:world.brush.active,
        marks:document.querySelectorAll('.touch-deck .held').length };
    });
    assert.deepEqual(state,{x:0,y:0,held:[],brush:false,marks:0});
  };
  const layout = async (width, height) => {
    await viewport(width,height);
    if (width !== 390) await page.evaluate(()=>{
      window.__game.world.ui.say('小满','坚定','桥塌了！炮台后面还困着三个人！',10);
    });
    await frame();
    const failures = await page.evaluate(() => {
      const checks = [];
      const rect = selector => document.querySelector(selector).getBoundingClientRect();
      const play = rect('.play'), r = window.__game.r;
      if (Math.abs(play.width-r.playCss.w) > 1 || Math.abs(play.top-r.playCss.y) > 1 ||
          Math.abs(r.playPx.y - play.top * devicePixelRatio * r.renderScale) > 1) checks.push('画幅偏移');
      const overlap = (a,b) => Math.min(a.right,b.right) > Math.max(a.left,b.left)+1 && Math.min(a.bottom,b.bottom) > Math.max(a.top,b.top)+1;
      for (const el of document.querySelectorAll('[data-touch]')) {
        const b = el.getBoundingClientRect();
        if (!b.width) continue;
        if (innerWidth < innerHeight && (b.height < 44 || b.width < 44)) checks.push('触点过小 ' + el.dataset.touch);
        if (b.left < -1 || b.top < -1 || b.right > innerWidth+1 || b.bottom > innerHeight+1) checks.push('出界 '+el.dataset.touch);
        for (const zone of ['.play','.presentation-dock','.moves-dock','.ink','.loadout','.stock','.digits']) {
          if (overlap(b,rect(zone))) checks.push(el.dataset.touch + ' 覆盖 ' + zone);
        }
      }
      return checks;
    });
    await shot(width + 'x' + height + (await page.$eval('.touch-deck',e=>e.classList.contains('manual'))?'-manual':''));
    assert.deepEqual(failures,[],width+'×'+height+' '+failures.join('、'));
    report.checks.push(width+'×'+height+' 操作区独立');
  };

  await viewport(390,844);
  if (process.env.SHOT_NOVK) await page.evaluateOnNewDocument(()=>{
    if (location.protocol.startsWith('http')) localStorage.setItem('inksky.settings.v1',JSON.stringify({renderScale:.5,quality:'high'}));
  });
  await page.goto(base+'?stage=1&god=1&skip=10',{waitUntil:'load'});
  await page.waitForSelector('.touch-deck:not([hidden])',{timeout:90000});
  await page.evaluate(() => document.fonts.ready);
  await layout(390,844);
  await page.waitForFunction(() => window.__game.world.player.firing);
  assert.equal(await page.$eval('[data-touch=shoot]', e => e.clientWidth),0);
  report.checks.push('自动射击');
  const stick = await center('stick');
  const at = await page.evaluate(() => {
    const g=window.__game, r=g.r.playCss, p=g.world.player;
    return { x:r.x+p.x*r.w/900, y:r.y+p.y*r.h/1200, startX:p.x, startY:p.y };
  });
  const pen = {x:Math.round(at.x), y:Math.round(at.y)};
  const right = {...stick,x:stick.x+36};
  await dispatch('touchStart',stick,pen);
  await dispatch('touchMove',right,{x:pen.x+60,y:pen.y-80});
  await frame();
  const first = await page.evaluate(() => {
    const g=window.__game,b=g.world.brush;
    return { active:b.active, axis:g.input.axisX, x:g.world.player.x, points:b.pts.slice() };
  });
  assert.ok(first.active && first.axis > .9 && first.x > at.startX,JSON.stringify(first));
  assert.ok(Math.hypot(first.points[0]-at.startX,first.points[1]-at.startY)<4);
  assert.ok(first.points.length>=4);
  await shot('dual');
  await dispatch('touchCancel');
  await clear();
  report.checks.push('双触点独立飞行、画墨、取消');
  await dispatch('touchStart',stick,pen);
  await dispatch('touchMove',right,{x:pen.x-50,y:pen.y-50});
  await frame();
  await dispatch('touchEnd');
  await clear();
  assert.ok(await page.evaluate(()=>window.__game.world.brush.released.length>0));
  report.checks.push('松手落墨');

  const weapon = await page.evaluate(()=>window.__game.world.player.weapon);
  await tap('weapon');
  assert.notEqual(await page.evaluate(()=>window.__game.world.player.weapon),weapon);
  await dispatch('touchStart',stick,await center('focus'));
  await dispatch('touchMove',right,await center('focus'));
  await frame();
  assert.ok(await page.evaluate(()=>window.__game.world.player.focus && window.__game.input.axisX>.9));
  await page.evaluate(()=>window.dispatchEvent(new Event('blur')));
  await clear();
  await dispatch('touchEnd');
  await clear();
  report.checks.push('换色、集中、失焦清理');

  await dispatch('touchStart',stick,pen);
  await dispatch('touchMove',right,{x:pen.x+45,y:pen.y-45});
  await frame();
  assert.ok(await page.evaluate(()=>window.__game.world.brush.active && window.__game.input.axisX>.9));
  const foreground = await browser.newPage();
  await foreground.bringToFront();
  assert.ok(await page.evaluate(()=>document.hidden));
  await page.bringToFront();
  await clear();
  await dispatch('touchEnd');
  await foreground.close();
  report.checks.push('切到后台并返回，飞行与画笔均停止');

  await page.evaluate(()=>{
    const g=window.__game;
    g.world.player.ink=1;
    g.onSettingsChange({...g.settings,quickMove:'cut'});
  });
  await tap('guard');
  assert.equal(await page.evaluate(()=>window.__game.world.moves.lastId),'guard');
  await dispatch('touchStart',await center('move'));
  await frame();
  assert.ok(await page.evaluate(()=>window.__game.input.down('move') && window.__game.world.moves.lastId==='cut'));
  await dispatch('touchEnd');
  await clear();
  const bombs=await page.evaluate(()=>window.__game.world.player.bombs);
  await tap('bomb');
  assert.equal(await page.evaluate(()=>window.__game.world.player.bombs),bombs-1);
  report.checks.push('护身、招式、泼墨');

  await dispatch('touchStart',stick,await center('pause'));
  await page.waitForSelector('.pause-panel',{visible:true});
  await dispatch('touchEnd');
  await clear();
  assert.equal(await page.$eval('.touch-deck',e=>e.hidden),true);
  await page.evaluate(()=>{const g=window.__game;g.onSettingsChange({...g.settings,autoFire:false})});
  await frame();await shot('pause');
  await page.tap('.pause-panel .mi:first-child');
  await page.waitForSelector('[data-touch=shoot]',{visible:true});
  await dispatch('touchStart',await center('shoot'));
  await frame();
  assert.ok(await page.evaluate(()=>window.__game.world.player.firing));
  await dispatch('touchEnd');
  await clear();
  assert.ok(await page.evaluate(()=>!window.__game.world.player.firing));
  report.checks.push('暂停释放、点击继续、手动射击');
  for (const [w,h] of [[320,568],[375,667],[568,320],[844,390],[900,1200],[390,844]]) await layout(w,h);
  await page.keyboard.press('ArrowLeft');
  await frame();
  assert.ok(await page.$eval('.touch-deck',e=>e.hidden));
  assert.equal(await page.evaluate(()=>window.__game.r.playCss.y),162);
  report.checks.push('切回键盘恢复全画幅');
  for (const [width,height] of [[1024,768],[1440,900]]) {
    await viewport(width,height);
    await frame();
    assert.equal(await page.evaluate(()=>window.__game.r.playCss.y),0);
    await shot('keyboard-'+width);
  }
  report.checks.push('键盘模式横屏布局');
  assert.deepEqual(report.errors,[]);
} finally {
  writeFileSync(out+'/validation.json', JSON.stringify(report,null,2));
  console.log(JSON.stringify(report));
  await browser.close();
}

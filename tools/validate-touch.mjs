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
  // 开发时重建字体也会触发整页刷新，令正在派发的触点失去接收页面。
  await page.setRequestInterception(true);
  page.on('request', req => new URL(req.url()).pathname.endsWith('/@vite/client')
    ? req.respond({ contentType: 'text/javascript', body: 'export {};' }) : req.continue());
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
    }, {timeout:10000});
  };
  const tap = async id => {
    await dispatch('touchStart', await center(id));
    await dispatch('touchEnd');
    await frame();
  };
  const clear = async () => {
    await frame();
    // 拖动还剩一小段没追上，等战机停到手指要去的地方。
    await page.waitForFunction(() => !window.__game.input.axisX && !window.__game.input.axisY, {timeout:5000});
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
          // 左手拖动区是透明的，铺在对白下面，只有按键不能盖住别的东西。
          if (el.dataset.touch !== 'stick' && overlap(b,rect(zone))) checks.push(el.dataset.touch + ' 覆盖 ' + zone);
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
    if (location.protocol.startsWith('http')) localStorage.setItem('inksky.settings.v1',JSON.stringify({renderScale:.5,quality:'high',quickMove:'auto'}));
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
    return { active:b.active, x:g.world.player.x, points:b.pts.slice() };
  });
  assert.ok(first.active && first.x > at.startX + 20,JSON.stringify(first));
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
  const slow = await page.evaluate(()=>window.__game.world.player.x);
  await dispatch('touchMove',{...right,x:right.x+30},await center('focus'));
  await frame();
  assert.ok(await page.evaluate(x=>window.__game.world.player.focus && window.__game.world.player.x>x,slow));
  await page.evaluate(()=>window.dispatchEvent(new Event('blur')));
  await clear();
  await dispatch('touchEnd');
  await clear();
  report.checks.push('换色、集中、失焦清理');

  await dispatch('touchStart',stick,pen);
  await dispatch('touchMove',right,{x:pen.x+45,y:pen.y-45});
  await frame();
  assert.ok(await page.evaluate(()=>window.__game.world.brush.active));
  const foreground = await browser.newPage();
  await foreground.bringToFront();
  assert.ok(await page.evaluate(()=>document.hidden));
  await page.bringToFront();
  await clear();
  await dispatch('touchEnd');
  await foreground.close();
  report.checks.push('切到后台并返回，飞行与画笔均停止');

  const live = '.scr:not([aria-hidden]) ';
  const panel = live + '.control-panel';
  const row = async label => {
    const rows = await page.$$(panel + ' .mi');
    const labels = await page.$$eval(panel + ' .mi .ml',els=>els.map(el=>el.textContent.replace(/\s/g,'')));
    const target = rows[labels.indexOf(label)];
    assert.ok(target,'找不到'+label);
    await target.tap();
    await frame();
  };
  // 后台切换若先收到 blur 并绘制了一帧，会停在暂停页。这时按键已隐藏，提示仍是上一笔的状态。
  if (await page.evaluate(()=>window.__game.state==='paused')) {
    await page.waitForSelector(panel+'.pause-panel',{visible:true});
    await row('继续');
    await clear();
  }
  assert.equal(await page.evaluate(()=>window.__game.state),'playing');
  await page.waitForSelector('.touch-deck:not([hidden])',{visible:true});
  await page.waitForFunction(()=>{window.__game.world.bullets.list.length=0;return document.querySelector('[data-touch=move] b').textContent==='破阵';},{timeout:5000}); // 首次触屏默认单键破阵
  await page.evaluate(()=>{
    const w=window.__game.world;
    w.player.ink=1;
    w.shoot(w.player.x,w.player.y-86,0,0);
  });
  await page.waitForFunction(()=>window.__game.world.hud(60).guardInRange,{timeout:5000});
  await frame();
  assert.deepEqual(await page.$eval('[data-touch=move]',el=>[...el.children].map(n=>n.textContent)),['护身','可反击'],'弹到身边时招式键变成护身');
  await shot('guard-ready');
  await tap('move');
  assert.equal(await page.evaluate(()=>window.__game.world.moves.lastId),'guard');
  await page.waitForFunction(()=>{window.__game.world.bullets.list.length=0;return document.querySelector('[data-touch=move] b').textContent==='破阵';},{timeout:5000}); // 反弹后同一键恢复出招
  await dispatch('touchStart',await center('move'));
  await frame();
  assert.ok(await page.evaluate(()=>window.__game.input.down('move') && window.__game.world.moves.lastId==='cut'));
  await dispatch('touchEnd');
  await clear();
  assert.equal(await page.$eval('[data-touch=move]',el=>el.dataset.state),'cool');
  await shot('move-cooldown');
  const bombs=await page.evaluate(()=>window.__game.world.player.bombs);
  await tap('bomb');
  assert.equal(await page.evaluate(()=>window.__game.world.player.bombs),bombs-1);
  report.checks.push('护身、招式、泼墨');
  // 左手正往左拖，右手点闪避，顺着拖动方向冲。
  const dodge = await center('roll'), from = await page.evaluate(()=>[window.__game.world.player.x,window.__game.world.roll.charges]);
  await dispatch('touchStart',stick);
  const dragged = {id:serial,...stick,x:stick.x-30};
  await cdp.send('Input.dispatchTouchEvent',{type:'touchMove',touchPoints:[dragged]});
  await cdp.send('Input.dispatchTouchEvent',{type:'touchStart',touchPoints:[dragged,{id:serial+1,...dodge}]});
  await dispatch('touchEnd');
  await frame();
  await page.waitForFunction(()=>!window.__game.world.roll.active,{timeout:5000});
  const rolled = await page.evaluate(()=>{const w=window.__game.world;return [w.player.x,w.roll.charges,Object.values(w.skills.stats.uses).reduce((a,b)=>a+b,0)];});
  assert.ok(rolled[0]<from[0]-250 && rolled[1]<from[1]+1,JSON.stringify([from,rolled]));
  await tap('skill');
  await page.waitForFunction(n=>Object.values(window.__game.world.skills.stats.uses).reduce((a,b)=>a+b,0)===n,{timeout:5000},rolled[2]+1);
  report.checks.push('闪避沿拖动方向冲出，绝技一键一招');

  await dispatch('touchStart',stick,await center('pause'));
  await page.waitForSelector('.pause-panel',{visible:true});
  await dispatch('touchEnd');
  await clear();
  assert.equal(await page.$eval('.touch-deck',e=>e.hidden),true);
  const back = async () => { await page.tap(panel+' .sheet-back'); await frame(); };
  const checkPage = async (name, width, selector) => {
    await page.waitForSelector(panel + selector,{visible:true,timeout:5000});
    await page.evaluate(sel => Promise.all(document.querySelector(sel).getAnimations().map(a=>a.finished)),panel);
    const data = await page.$eval(panel, e => {
      const shown = sel => [...e.querySelectorAll(sel)].filter(n=>n.offsetWidth);
      return {
        text:e.innerText,
        overflow:e.scrollWidth-e.clientWidth,
        height:Math.min(...shown('.mi,.sheet-back').map(n=>n.offsetHeight)),
        font:Math.min(...shown('.mi,.quick-info,.how .k,.move-entry small,.move-legend,.pfoot')
          .map(n=>parseFloat(getComputedStyle(n).fontSize))),
      };
    });
    await shot(name+'-'+width);
    assert.doesNotMatch(data.text,/WASD|键鼠|Esc|Enter|手柄|F \/ U|R3|Shift/);
    assert.ok(data.overflow<=1 && data.height>=44 && data.font>=14,JSON.stringify(data));
    return data.text;
  };
  const swipe = async (pt,dx,dy) => {
    await dispatch('touchStart',pt);
    for (let i=1;i<=6;i++) await dispatch('touchMove',{x:pt.x+dx*i/6,y:pt.y+dy*i/6});
    await dispatch('touchEnd');
    await frame();
  };
  for (const [width,height] of [[390,844],[320,568],[568,320]]) {
    await viewport(width,height);
    await frame();
    await checkPage('pause',width,'.pause-panel');
    if (width===390) {
      const previous = await page.evaluate(()=>window.__game.settings.quickMove);
      await row('单键出招');
      assert.notEqual(await page.evaluate(()=>window.__game.settings.quickMove),previous);
      assert.match(await page.$eval(panel+' .quick-info',el=>el.innerText),/点「追击」.*耗墨/);
    }
    await row('设置');
    await checkPage('settings',width,'.settings-panel');
    if (width===390) {
      assert.equal(await page.evaluate(()=>window.__game.settings.voiceEnabled),true);
      await row('配音');
      assert.equal(await page.evaluate(()=>JSON.parse(localStorage.getItem('inksky.settings.v1')).voiceEnabled),false);
      await row('配音');
      assert.equal(await page.evaluate(()=>window.__game.settings.voiceEnabled),true);
      await row('自动射击');
      assert.equal(await page.evaluate(()=>window.__game.settings.autoFire),false);
      const slider = await center(null,panel+' .mi:nth-child(6) .sl');
      await swipe(slider,-34,0);
      assert.ok(await page.evaluate(()=>window.__game.settings.masterVol < .5));
    } else if (width===320) {
      const original = await page.evaluate(()=>window.__game.settings.masterVol);
      await swipe(await center(null,panel+' .mi:nth-child(6) .sl'),0,-130);
      assert.ok(await page.$eval(panel,e=>e.scrollTop>0));
      assert.equal(await page.evaluate(()=>window.__game.settings.masterVol),original);
    }
    await back();
    await row('操作说明');
    assert.match(await checkPage('how',width,'.wide .how'),/按住「射击」/);
    await row('进阶出招表');
    assert.match(await checkPage('advanced',width,'.book-open'),/点「追击」使出飞身追击/);
    await swipe({x:width/2,y:height-70},0,-150);
    assert.ok(await page.$eval(panel,e=>e.scrollTop>0));
    await back();
    await page.waitForSelector(panel+'.wide .how',{visible:true,timeout:5000});
    await back();
    await page.waitForSelector(panel+'.pause-panel',{visible:true,timeout:5000});
    report.checks.push(width+'×'+height+' 触控暂停、设置、出招表滑动与逐级返回');
  }
  await viewport(390,844);
  await page.keyboard.press('ArrowDown');
  await page.waitForSelector('.play > '+live+'.pause-panel .pkeys .kr',{visible:true,timeout:5000});
  assert.match(await page.$eval(panel+' .pkeys',el=>el.innerText),/WASD/);
  await page.touchscreen.tap(2,2);
  await page.waitForSelector('.touch-sheet:not([aria-hidden]) .pause-panel',{visible:true,timeout:5000});
  assert.match(await page.$eval(panel+' .pkeys',el=>el.innerText),/按住「射击」/);
  report.checks.push('触控设置生效，切回键盘再触摸恢复提示');
  await shot('pause');
  await row('继续');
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
} catch (error) {
  if (!report.errors.length) report.errors.push(error.message);
  throw error;
} finally {
  writeFileSync(out+'/validation.json', JSON.stringify(report,null,2));
  console.log(JSON.stringify(report));
  await browser.close();
}

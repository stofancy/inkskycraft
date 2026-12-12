// node tools/validate-quick.mjs [预览 URL] [截图目录]。从设置真正落盘，刷新后进入战斗再暂停换招。
import assert from 'node:assert/strict';
import { mkdir } from 'node:fs/promises';
import puppeteer from 'puppeteer-core';

const [base = 'http://127.0.0.1:4173/', out] = process.argv.slice(2);
if (out) await mkdir(out, {recursive:true});
const browser = await puppeteer.launch({
  executablePath:process.env.CHROME_PATH ?? process.env.PUPPETEER_EXECUTABLE_PATH ?? '/usr/bin/google-chrome',
  pipe:true, headless:true, args:['--use-angle=swiftshader','--enable-unsafe-swiftshader','--ignore-gpu-blocklist'],
});
try {
  const page = await browser.newPage();
  const errors = [];
  page.on('pageerror', e => errors.push(e.message));
  const wait = ms => new Promise(resolve => setTimeout(resolve, ms));
  const shot = async name => {
    if (!out) return;
    await page.evaluate(async () => {
      await document.fonts.ready;
      await window.redraw();
    });
    await page.screenshot({path:out+'/'+name+'.png'});
  };
  const enter = async () => {
    if (page.url() !== base) await page.goto(base); else await page.reload();
    await page.waitForFunction(()=>window.__game?.state==='title', {timeout:60000});
    await page.evaluate(async () => {
      const raf = requestAnimationFrame.bind(window);
      const frame = () => new Promise(r => raf(r));
      window.requestAnimationFrame = () => 0;
      await frame();
      const g = window.__game;
      window.redraw = async () => {await frame();g.render();await frame();};
      window.tick = n => {for(let i=0;i<n;i++){g.input.poll();g.update(1/60);}};
    });
    await wait(360);
  };
  const tick = n => page.evaluate(n=>window.tick(n), n);
  const tap = async key => {
    await page.keyboard.down(key);await tick(4);
    await page.keyboard.up(key);await tick(3);
  };
  const state = () => page.evaluate(() => {
    const g=window.__game, w=g.world;
    return {scene:g.state,quick:g.settings.quickMove, selected:w.moves.hud.quickId, last:w.moves.lastId, total:w.moves.total,
      guard:w.moves.hud.moves.find(m=>m.id==='guard').cooldown, armed:w.moves.hud.guardPending,
      stop:w.moves.hitstopRemaining, returned:w.riposte.count, invuln:w.player.invuln,
      label:document.querySelector('.scr:not([aria-hidden]) .quick-row .ms')?.textContent,
      feedback:w.moves.feedback, ink:w.player.ink};
  });
  const row = '.scr:not([aria-hidden]) .quick-row';
  await page.setViewport({width:1440,height:900});
  await enter();
  await page.click('.title-menu ::-p-text(设 置)');
  await wait(480);
  assert.equal((await state()).label,'关');
  await page.click(row);
  assert.equal((await state()).quick,'cut');
  await shot('settings');
  await enter();
  assert.equal((await state()).quick,'cut','刷新后应保留单键出招设置');
  await tap('Enter');await tick(95);
  assert.equal((await state()).scene,'playing');
  // 有效的突进指令仍应使出单键招式，移动不会挪用技能键。
  await tap('ArrowUp');await tap('ArrowRight');await tap('KeyF');
  assert.equal((await state()).last,'cut');
  await tap('KeyU');
  assert.match((await state()).feedback,/冷却/);
  await shot('cooldown');
  await page.evaluate(()=>{
    const w=window.__game.world;
    w.clearBullets(false);
    w.shoot(w.player.x,w.player.y-86,0,0,{hard:true});
  });
  const before=await state();
  await page.keyboard.down('KeyE');
  await tick(1);
  const pending=await state();
  assert.equal(pending.armed,true,'只有硬弹时只显示预判圈');
  assert.equal(pending.stop,0,'空护身不能触发顿帧');
  assert.ok(pending.ink>=before.ink && pending.invuln<=before.invuln);
  await page.keyboard.up('KeyE');
  await tick(18);
  const missed=await state();
  assert.equal(missed.armed,false);
  assert.ok(missed.ink>=before.ink && missed.invuln<=before.invuln);
  assert.equal(missed.guard,0);
  assert.equal(missed.stop,0);
  assert.equal(missed.returned,before.returned);
  assert.equal(missed.total,before.total);
  assert.match(missed.feedback,/不耗墨/);
  const incoming=()=>page.evaluate(()=>{
    const w=window.__game.world;
    w.shoot(w.player.x,w.player.y-86,0,0);
  });
  await tap('KeyE');
  await page.evaluate(()=>{window.__game.world.player.ink=.1;});
  await incoming();await tick(15);
  assert.equal((await state()).total,before.total,'预判期间墨量下降，不得透支反弹');
  await page.evaluate(()=>{const w=window.__game.world;w.clearBullets(false);w.player.ink=1;});
  await tap('KeyE');
  await incoming();await tick(1);
  assert.equal((await state()).returned,before.returned+1);
  assert.equal((await state()).guard,6);
  assert.ok(Math.abs((await state()).ink-.82)<.001);
  assert.equal((await state()).last,'guard','护身独立于单键设置');
  await tap('Escape');await wait(440);
  assert.equal((await state()).scene,'paused');
  await page.click(row);
  assert.equal((await state()).quick,'dash');
  await tap('ArrowRight');
  assert.equal((await state()).quick,'assist');
  for (const [width,height] of [[1440,900],[1024,768],[390,844]]) {
    await page.setViewport({width,height});
    await wait(180);
    await shot('pause-'+width);
    const fits=await page.$eval(row,e=>e.scrollWidth<=e.clientWidth+1&&e.getBoundingClientRect().bottom<=innerHeight);
    assert.ok(fits,'出招选项不应越界 '+width);
  }
  await tap('ArrowLeft');
  assert.equal((await state()).quick,'dash');
  await tap('Escape');
  assert.equal((await state()).scene,'playing');
  // 通过标准手柄接口按 R3，墨不足时不能绕过扣费。
  await page.evaluate(()=>{
    const g=window.__game;
    g.world.player.ink=0;
    window.pad = {connected:true, mapping:'standard', axes:[0,0],buttons:Array.from({length:17},()=>({pressed:false,value:0}))};
    Object.defineProperty(navigator,'getGamepads',{configurable:true,value:()=>[window.pad]});
    window.r3 = () => {
      window.pad.buttons[11].pressed=true;window.tick(3);
      window.pad.buttons[11].pressed=false;window.tick(3);
    };
    window.r3();
  });
  assert.match((await state()).feedback,/墨不足/);
  await page.evaluate(()=>{window.__game.world.player.ink=1;window.r3();});
  const last = await state();
  assert.equal(last.last,'dash');assert.equal(last.total,3);
  assert.ok(last.ink<.9);
  await tap('Escape');await wait(430);
  await page.click(row);await page.click(row);await page.click(row);
  assert.equal((await state()).quick,undefined);
  assert.equal((await state()).label,'关');
  await tap('Escape');
  await tap('ArrowDown');await tap('ArrowLeft');await tap('KeyF');
  assert.equal((await state()).last,'counter','关闭单键后方向指令恢复');

  // 旧存档关单键后不写 quickMove 字段。即使此时切换触屏也必须保留方向指令。
  await page.setViewport({width:390,height:844,hasTouch:true,isMobile:true});
  await enter();
  assert.equal(await page.evaluate(()=>window.__game.input.device),'touch');
  assert.equal((await state()).selected,undefined);
  await page.evaluate(()=>localStorage.removeItem('inksky.settings.v1'));
  await enter();
  assert.equal((await state()).selected,'cut','无存档首次触控应默认破阵');
  await page.evaluate(()=>{const g=window.__game;g.onSettingsChange({...g.settings,masterVol:.54});});
  await enter();
  assert.equal((await state()).selected,'cut','仅改音量仍按设备给出默认招式');
  await tap('ArrowDown');
  assert.equal((await state()).selected,undefined,'切回键盘默认方向指令');
  await page.evaluate(()=>{
    const pad={connected:true,mapping:'standard',axes:[.8,0],buttons:[]};
    Object.defineProperty(navigator,'getGamepads',{configurable:true,value:()=>[pad]});
    window.tick(1);
    delete navigator.getGamepads;
  });
  assert.equal(await page.evaluate(()=>window.__game.input.device),'gamepad');
  assert.equal((await state()).selected,undefined,'标准手柄默认方向指令');
  await page.touchscreen.tap(2,2);await tick(1);
  assert.equal((await state()).selected,'cut');
  await page.evaluate(()=>{const g=window.__game;g.onSettingsChange({...g.settings,quickMove:'dash'});});
  await enter();
  assert.equal((await state()).selected,'dash','已有单键选择刷新后仍优先于触屏默认值');
  assert.deepEqual(errors,[]);
  console.log('已验证新旧存档、触屏与键盘手柄切换、按键优先级、冷却、墨量、护身预判、暂停换招、标准手柄 R3、关闭后方向指令和三种宽度');
} finally { await browser.close(); }

// node tools/validate-mantra.mjs [预览 URL 或离线 HTML 文件]
// 三色五级共 15 次演武，保留正常受伤、消耗和暂停。检查游戏真正送进绘制队列的分件。
import assert from 'node:assert/strict';
import { resolve } from 'node:path';
import { pathToFileURL } from 'node:url';
import puppeteer from 'puppeteer-core';

const source = process.argv[2] ?? 'http://127.0.0.1:4173/';
const url = /^(https?|file):/.test(source) ? new URL(source) : pathToFileURL(resolve(source));
const browser = await puppeteer.launch({
  executablePath: process.env.CHROME_PATH ?? process.env.PUPPETEER_EXECUTABLE_PATH ?? '/usr/bin/google-chrome',
  headless:true, pipe:true, protocolTimeout:120000,
  args:['--use-angle=swiftshader','--enable-unsafe-swiftshader','--ignore-gpu-blocklist'],
});
try {
  const page = await browser.newPage(), errors = [];
  await page.setViewport({width:1024,height:768});
  if (url.protocol === 'file:') await page.setOfflineMode(true);
  page.on('pageerror',e=>errors.push(e.message.slice(0,180)));
  page.on('response',r=>{if (r.status() >= 400) errors.push(r.url().slice(0,150));});
  page.on('console',m=>{if (m.type()==='error'||/INVALID_OPERATION|INVALID_FRAMEBUFFER|图片加载失败/.test(m.text())) errors.push(m.text().slice(0,180));});
  await page.goto(url.href);
  await page.waitForFunction(()=>window.__game?.state === 'title',{timeout:60000});
  const result = await page.evaluate(async () => {
    const raf = window.requestAnimationFrame;
    const last = new Promise(resolve => raf(resolve));
    window.requestAnimationFrame = () => 0;
    await last;
    window.requestAnimationFrame = raf;
    const g = window.__game, w = g.world, p = w.player, r = w.r, s = r.spell;
    const check = (ok, message) => { if (!ok) throw Error(message); };
    await s.loaded;
    check(s.sprites.ready && s.ultTex.length===3 && s.masks.length===3, '神兽、立绘、落字未全部加载');
    let frame = 0;
    g.input.onFirstGesture = null;
    const epoch = performance.now();
    performance.now = () => epoch + frame * 1000 / 60;
    const tick = (n=1) => { for(let i=0; i<n; i++) { frame++; g.input.poll(); g.update(1/60); } };
    const key = code => {
      dispatchEvent(new KeyboardEvent('keydown',{code})); tick();
      dispatchEvent(new KeyboardEvent('keyup',{code})); tick();
    };
    const start = (bombLevel, bossPhase=1) => {
      g.toTitle();
      check(!w.mantra.cast && !p.bombT && r.mantraDim===1, '重开时还有上一场泼墨残留');
      g.onTestStart({chapter:3,checkpoint:'KUN',bossPhase,bombLevel,brushPower:1,
        companions:[],passives:[],god:false,fullInk:false,fullBombs:false});
      tick(134);
    };
    const scenes = [], colors = ['red','blue','purple'];
    const art = new Set();
    const draw = s.sprites.draw.bind(s.sprites);
    s.sprites.draw = (...args) => {
      for (const sprite of s.sprites.list) if (sprite.alpha > .05) art.add(sprite.tex);
      return draw(...args);
    };
    for (const level of [1,2,3,4,5]) for (const [idx,color] of colors.entries()) {
      art.clear();
      start(level);
      key('Digit'+(idx+1));
      key('KeyX');
      const cast = w.mantra.cast, grade = Math.min(3,level-1);
      check(cast?.color===color && w.hud(60).casting===color && p.bombs===2, '泼墨颜色或消耗错误 '+color);
      check(cast.grade===grade && Math.abs(cast.power-(.9+.1*level))<1e-6, '形态或增伤档位错误 '+level);
      tick(20);
      if (level===1) {
        const age = cast.age;
        g.onPause(); tick(30);
        check(g.state==='paused' && cast.age===age, '暂停期间大招仍在走时');
        g.onResume();
        key('Digit'+((idx+1)%3+1));
        key('KeyX');
        check(w.mantra.cast===cast && cast.color===color && p.bombs===2, '切色后覆盖了施放中的泼墨');
      }
      let painted = false;
      for (let i=0; i<320 && w.mantra.cast; i++) {
        tick();
        if (!painted && cast.age>1.71) { g.render(); painted=true; }
      }
      check(painted && !p.bombT && !w.mantra.cast && r.mantraDim===1 && !w.hud(60).casting, '收招残留 '+color);
      check(cast.landed.every(Boolean) && cast.released && cast.finished && p.lives===3 && p.bombs===2, '五字未落全或重复扣费');
      check(art.has(['phoenix','azure','purple-gua'][idx]), color+' 实际绘制缺少神兽或卦象 '+[...art]);
      if (color==='red') {
        check(cast.feathers.length===(grade===3?16:6+grade*2) && cast.feathers.every(q=>q.tip===1),
          '火羽在途中消失或被截断 '+level);
      }
      if (color==='red') check(cast.attacks.length===(grade>=2?2:1) && cast.rained===(grade===3),'火羽未按档位折返或洒落');
      if (color==='blue') check(art.has('loong'), '青龙只剩头部');
      if (color==='blue') check(cast.attacks.length===grade+1,'青龙折返次数不符');
      if (color==='purple') check(art.has('drum') && art.has('purple-taiji'), '雷阵缺少双龙铜环或太极');
      if (color==='purple') check(cast.lightningRound===grade+2,'八卦落雷次数不符');
      scenes.push([level,color,cast.attacks.length,cast.lightningRound]);
    }
    start(1,3);
    for (let i=0; i<300 && !w.bossE?.data.offer; i++) tick();
    check(w.bossE?.data.offer && w.bombBlocked, '未进入三垣择印');
    key('KeyX'); tick(12);
    check(!w.mantra.cast && p.bombs===3, '择印时误扣泼墨');
    start(1); key('KeyX'); tick(60); g.render(); start(1);
    g.render(); r.gl.finish();
    return {scenes, gl:r.gl.getError(), difficulty:w.diffId};
  });
  assert.equal(result.gl,0);
  assert.equal(result.difficulty,'normal');
  assert.equal(result.scenes.length,15);
  assert.deepEqual(errors,[]);
  console.log('三色五级泼墨、绘制、暂停、收招、择印保护、切换演武通过', result.scenes.length);
} finally { await browser.close(); }

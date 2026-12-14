// 真实首领入场时序。收卷后才允许进入第一阶段，练习后续招式不重复首招提示。
import assert from 'node:assert/strict';
import { mkdir } from 'node:fs/promises';
import { setTimeout as delay } from 'node:timers/promises';
import puppeteer from 'puppeteer-core';

const [base = 'http://127.0.0.1:5173/', out] = process.argv.slice(2);
if (out) await mkdir(out,{recursive:true});
const browser = await puppeteer.launch({
  executablePath: process.env.CHROME_PATH ?? '/usr/bin/google-chrome', headless:true, pipe:true,
  args:['--use-angle=swiftshader','--enable-unsafe-swiftshader','--ignore-gpu-blocklist'],
});
try {
  const page = await browser.newPage(), errors = [];
  page.on('pageerror', e => errors.push(e.message));
  page.on('response', r => { if (r.status() >= 400) errors.push(r.url()); });
  await page.setViewport({width:1440,height:900});
  await page.goto(base);
  await page.waitForFunction(() => window.__game?.state === 'title',{timeout:90000});
  await page.evaluate(async()=>{
    const last = new Promise(resolve => requestAnimationFrame(resolve));
    window.requestAnimationFrame = () => 0;
    await last;
    const g = __game, w = g.world;
    window.step = (n=1) => { for (let i=0;i<n;i++) {g.input.poll();g.update(1/60);} };
    window.enter = (checkpoint, phase) => {
      g.toTitle();
      g.onTestStart({chapter:['SPARROW','MIRAGE','KUN'].indexOf(checkpoint)+1,checkpoint,
        bossPhase:phase,god:false,companions:[],passives:[]});
      for (let i=0; i<100 && !w.arrival && !w.bossE; i++) step();
    };
  });
  for (const [width,height] of [[1440,900],[1024,768],[390,844],[320,568],[568,320]]) {
    await page.setViewport({width,height});
    await delay(130);
    for (const id of ['SPARROW','MIRAGE','KUN']) {
      const result=await page.evaluate(async id=>{
        const g=__game,w=g.world;
        enter(id,1);
        if (w.arrival?.id!==id) throw Error('进场缺失 '+id);
        step(45);
        g.render();
        await document.fonts.ready;
        const reveal=document.querySelector('.guardian-reveal');
        const rect=reveal.querySelector('.guardian-copy').getBoundingClientRect();
        return {left:rect.left,right:rect.right,id:reveal.dataset.id,opacity:getComputedStyle(reveal).opacity};
      },id);
      assert.equal(result.id,id);
      assert.equal(result.opacity,'1');
      assert.ok(result.left>=0 && result.right<width);
      await delay(155);
      if (out) await page.screenshot({path:out+'/'+id+'-'+width+'.jpg',quality:93});
      const phase = await page.evaluate(()=>{
        const g=__game,w=g.world, reveal=document.querySelector('.guardian-reveal');
        step(32);
        g.render();
        if(!w.bossE || !reveal.dataset.id) throw Error('入场与收卷没有重合');
        step(40);
        g.render();
        if(reveal.dataset.id || w.bossPhaseLimit || w.bulletCount()) throw Error('未在攻击前收卷');
        for (let i=0; i<120 && !w.bossPhaseLimit; i++) step();
        return w.bossPhaseLimit ? w.t : Infinity;
      });
      assert.ok(phase > 1.94 && phase < 3.6,id+' 首招 '+phase);
      if (width===1440) console.log(id,phase);
      assert.ok(await page.evaluate(id=>{
        enter(id,2); __game.render();
        return !!__game.world.bossE && !document.querySelector('.guardian-reveal').dataset.id;
      },id));
    }
  }
  assert.deepEqual(errors,[]);
  console.log('三幕首领五种布局、首招时间、收卷与演武分流通过');
} finally { await browser.close(); }

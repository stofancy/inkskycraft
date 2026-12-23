// 在普通流程内安排一次斜向来弹和一次激光，验证失手回看不影响继续、设置或暂停恢复。
import puppeteer from 'puppeteer-core';
import assert from 'node:assert/strict';
import { mkdirSync } from 'node:fs';
import { setTimeout as delay } from 'node:timers/promises';
const [base='http://127.0.0.1:5173/',out] = process.argv.slice(2);
if (out) mkdirSync(out,{recursive:true});
const b=await puppeteer.launch({executablePath:process.env.CHROME_PATH ?? '/usr/bin/google-chrome',pipe:true,
  args:['--use-angle=swiftshader','--enable-unsafe-swiftshader','--ignore-gpu-blocklist']});
try {
  const page=await b.newPage(), errors=[];
  page.on('pageerror',e=>errors.push(e.message));
  const click=action=>page.click('.scr.on:not([aria-hidden]) [data-action="'+action+'"]');
  const snap=async label=>{
    await delay(290);
    await page.evaluate(()=>{__game.input.poll();__game.ui.menuInput(__game.input);});
    if(out)await page.screenshot({path:out+'/'+label+'.jpg',quality:94});
  };
  for(const [width,height,kind] of [[1440,900,'bullet'],[1024,768,'laser'],[390,844,'hard'],[844,390,'body']]) {
    await page.setViewport({width,height,hasTouch:width<900});
    await page.emulateMediaFeatures([{name:'prefers-reduced-motion',value:kind==='hard'?'reduce':'no-preference'}]);
    await page.goto(base);
    await page.waitForFunction(()=>window.__game?.state==='title',{timeout:60000});
    const data=await page.evaluate(async type=>{
      const last=new Promise(r=>requestAnimationFrame(r));
      window.requestAnimationFrame=()=>0;
      await last;
      const g=__game,w=g.world,p=w.player;
      const tick=()=>{g.input.poll();g.update(1/60)};
      window.fall=(lives,bombs=0)=>{
        p.lives=lives; p.bombs=bombs; p.invuln=p.bombT=p.entering=0;
        p.x=370; p.y=805;
        if(type==='laser') w.laser(370,125,Math.PI/2,{warn:.72,duration:1.4,width:25,color:'red'});
        else if(type==='body')w.spawn({sprite:'e_chariot',hp:5000,radius:35},245,666,e=>{e.vx=150;e.vy=167;});
        else w.shoot(230,655,Math.atan2(150,140),328,{hard:type==='hard',shape:'orb',color:'red'});
        for(let i=0;i<119&&p.alive;i++)tick();
        if(p.alive)throw Error('未命中 '+type);
        if(lives>0)for(let i=0;i<35;i++)tick();
        g.render();
        const m=w.lastImpact;
        return {samples:m?.points.length,kind:m?.kind,state:g.state};
      };
      g.onStart(); tick();
      if(type==='laser'){
        const pad={connected:true,axes:[],buttons:[]};
        navigator.getGamepads=()=>[pad];
        pad.buttons[4]={pressed:true};
        g.input.poll();
        pad.buttons=[];
      }
      p.autoFire=false;
      return fall(1, {bullet:3,laser:1,hard:5,body:0}[type]);
    },kind);
    assert.equal(data.state,'playing');
    await snap(kind+'-mark');
    assert.equal(await page.$eval('#ink-guide',e=>e.hidden),false);
    await page.evaluate(()=>{__game.onPause();__game.render();});
    assert.equal(data.kind,kind);
    assert.ok(data.samples>5,'采样帧不足 '+JSON.stringify(data));
    await snap(kind+'-menu');
    await click('impact');
    await snap(kind+'-pause');
    assert.equal(await page.$eval('.impact-map',e=>e.dataset.kind),kind);
    const advice=await page.$eval('.impact-tip',e=>e.textContent);
    if(kind==='body')assert.doesNotMatch(advice,/自救|复飞/);
    else {
      assert.match(advice,{bullet:/按 X 泼墨自救.*复飞至少 3 发/,laser:/按 B 泼墨自救.*复飞补到 3 发/,
        hard:/点泼墨自救.*复飞保留 5 发/}[kind]);
      if(kind==='hard'){
        await page.keyboard.press('Shift');
        await snap(kind+'-keyboard');
        assert.match(await page.$eval('.impact-tip',e=>e.textContent),/按 X 泼墨自救/,'减弱动效时也应跟随输入设备');
      }
    }
    await click('impact-back');
    await delay(280);
    assert.equal(await page.$eval('[data-action="impact"].on',e=>e.textContent),'失手回看');
    const hit=await page.evaluate(()=>{
      const g=__game; g.onResume(); g.world.player.respawn();
      return fall(0);
    });
    assert.equal(hit.state,'continue');
    await snap(kind+'-continue');
    const metrics=await page.evaluate(()=>{
      const s=document.querySelector('.scr.on:not([aria-hidden])');
      const map=s.querySelector('.impact-map'), cv=map.querySelector('canvas');
      const c=cv.getContext('2d');
      return {width:map.clientWidth, height:map.clientHeight, crop:s.scrollWidth-s.clientWidth,
        painted:new Set(c.getImageData(0,0,cv.width,cv.height).data).size,lines:map.querySelector('.impact-tip').clientHeight};
    });
    console.log(width,height,data,metrics);
    assert.ok(metrics.crop<2&&metrics.painted>35&&metrics.width>100);
    await click('finish');
    await snap(kind+'-over');
    assert.equal(await page.$eval('.scr.on:not([aria-hidden]) .impact-map',e=>e.dataset.kind),kind);
  }
  assert.deepEqual(errors,[]);
} finally {await b.close();}

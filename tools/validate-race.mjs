// 竞渡从标题进入，实按键盘飞行和收灯，停表、重开、完赛及主线纪录隔离。
import assert from 'node:assert/strict';
import {mkdirSync} from 'node:fs';
import {setTimeout as delay} from 'node:timers/promises';
import puppeteer from 'puppeteer-core';
const url = process.argv[2] ?? 'http://127.0.0.1:5173/';
const out = process.argv[3] ?? '.shots/race';
mkdirSync(out,{recursive:true});
const browser=await puppeteer.launch({
  executablePath: process.env.CHROME_PATH ?? '/usr/bin/google-chrome',headless:true,pipe:true,
  args:['--use-angle=swiftshader','--enable-unsafe-swiftshader','--ignore-gpu-blocklist','--autoplay-policy=no-user-gesture-required'],
});
const errors=[];
try {
  for (const mobile of [false,true]) {
    const page=await browser.newPage();
    page.on('pageerror',e=>errors.push(e.message));
    page.on('response',r=>{ if(r.status()>=400) errors.push(r.url()); });
    const viewport=mobile ? {width:390,height:844,hasTouch:true,isMobile:true} : {width:1440,height:900};
    const shot=async name=>{
      await page.evaluate(()=>paint());
      await delay(260);
      await page.screenshot({path:out+'/'+viewport.width+'-'+name+'.png'});
    };
    await page.setViewport(viewport);
    await page.goto(url);
    await page.waitForFunction(()=>window.__game?.state==='title',{timeout:60000});
    await page.evaluate(async()=>{
      const done=new Promise(r=>requestAnimationFrame(r));
      let loop;
      window.requestAnimationFrame=fn=>{ if(!loop) loop=fn; return 0; };
      window.paint=()=>loop(performance.now());
      await done;
      // 逐步快进时配乐仍按真实时间放，这里让灯阵走自己的秒表。
      __game.audio.songTime=()=>undefined;
      window.advance=(n=1)=>{for(let i=0;i<n;i++){__game.input.poll();__game.update(1/60);}};
      window.raceState=()=>{
        const {world:w,state}=__game,r=w.race;
        return {state,lit:r?.lit,group:r?.index,flown:r?.flown,lives:w.player.lives,
          caught:r?.caught,fish:r?.koi && { ...r.koi },x:w.player.x,y:w.player.y,
          high:w.hiScore,left:r?.left,progress:r?.progress,score:w.score,ink:w.player.ink};
      };
    });
    const state=()=>page.evaluate(()=>raceState());
    const step=n=>page.evaluate(n=>advance(n),n);
    const key=async (key,n)=>{await page.keyboard.down(key);await step(n);await page.keyboard.up(key);await step(1);};
    const press=async sel=>{
      const old = await page.evaluate(()=>__game.state+document.querySelector('.scr.on:not([aria-hidden])')?.className);
      if (mobile) { await page.tap(sel); await delay(170); }
      else await page.click(sel);
      await page.waitForFunction(old=>__game.state+document.querySelector('.scr.on:not([aria-hidden])')?.className!==old,
        {polling:50,timeout:4000},old);
    };
    const title='.scr.on:not([aria-hidden]) .title-menu .mi:last-child';
    const start='.scr.on.race-panel:not([aria-hidden]) nav button:first-child';
    const back='.scr.on.race-panel:not([aria-hidden]) nav button:last-child';
    await delay(750);
    await shot('title');
    const high=(await state()).high;
    const stored=()=>page.evaluate(()=>JSON.parse(localStorage.getItem('inksky.race.v1.normal')));
    const kept=(await stored())?.last;
    await press(title);
    await shot('start');
    await press(start);await shot("launch");await step(95);
    assert.equal((await state()).state,'playing');
    await shot('flight');
    await key('Escape',1);
    const pause=await state();
    assert.equal(pause.state,'paused');
    await step(90);
    assert.equal((await state()).left,pause.left);
    await page.evaluate(()=>__game.onResume());
    if (!mobile) {
      await page.keyboard.down('c');
      await key('ArrowRight',42);
      await page.keyboard.up('c');
      await step(1);
    } else {
      const drag=await page.evaluate(()=>{
        const {playCss:p}=__game.r;
        return [p.x+170*p.w/900,p.y+910*p.h/1200,p.x+735*p.w/900];
      });
      await page.touchscreen.touchStart(drag[0],drag[1]);
      await page.touchscreen.touchMove(drag[2],drag[1]);
      await page.touchscreen.touchEnd();
      await step(2);
    }
    console.log('首阵',viewport.width,await state());
    assert.equal((await state()).lit,5);
    await shot('perfect');
    const mark=await state();
    assert.ok(mark.fish && mark.caught===0);
    await step(26);
    await shot('koi');
    for(let tries=0;tries<34;tries++) {
      const {fish,x,y}=await state();
      if(!fish)break;
      const dx=fish.x-x,dy=fish.y-y;
      const keys=[];
      if(Math.abs(dx)>18)keys.push(dx>0?'ArrowRight':'ArrowLeft');
      if(Math.abs(dy)>18)keys.push(dy>0?'ArrowDown':'ArrowUp');
      for(const k of keys)await page.keyboard.down(k);
      await step(4);
      for(const k of keys)await page.keyboard.up(k);
    }
    const landed=await state();
    assert.equal(landed.caught,1);
    assert.equal(landed.lit,5);
    assert.equal(landed.score-mark.score,8888);
    await shot('catch');
    await step(1180);
    await shot('mid');
    await step(4600);
    const end=await state();
    console.log('保持中线',end);
    assert.equal(end.state,'results');
    assert.equal(end.high,high);
    await shot('result');
    const prev=await stored();
    assert.ok(prev.best.lit>=end.lit);
    assert.deepEqual(prev.last,kept,'半路撞毁的一局不当作上局对照');
    await press(start);
    console.log("重开",await state());
    await step(94);
    assert.equal((await state()).group,0);
    assert.equal((await state()).lit,0);
    assert.equal((await state()).caught,0);
    await key('ArrowUp',18);
    await key('ArrowLeft',32);
    assert.ok((await state()).flown>=2);
    // 逐阵穿灯，不修改生命、墨量或时间。镜头中确实能飞接，也能用实笔画逐盏收。
    const run=await page.evaluate(()=>{
      const w=__game.world,p=w.player;
      let picked=-1,used=0;
      for(let i=0;i<6100 && __game.state==='playing';i++) {
        const r=w.race;
        if (r.progress>.31 && r.index!==picked && p.alive && p.entering<=0 && p.ink>.24) {
          const route=r.lamps.filter(l=>l.taken<0);
          if(route.length && w.brush.pointerDown(7,route[0].x-54,route[0].y)) {
            used++;picked=r.index;
            for(const l of route) w.brush.pointerMove(7,l.x,l.y);
            const last=route.at(-1);
            w.brush.pointerMove(7,last.x+16,last.y,true);
          }
        }
        advance();
      }
      return {...raceState(),used,groups:w.race.groups};
    });
    console.log('主动接灯',run);
    assert.equal(run.state,'results');
    assert.ok(run.lit>20);
    assert.equal(run.high,high);
    assert.equal((await stored()).best.lit,Math.max(run.lit,prev.best.lit));
    await shot('improved');
    await press(back);
    assert.equal((await state()).state,'title');
    assert.equal((await state()).lit,undefined);
    await page.close();
  }
  assert.deepEqual(errors,[]);
} finally {await browser.close();}

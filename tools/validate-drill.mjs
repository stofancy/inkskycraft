// 主线用关卡的检查点直接生成遭遇，在机心放一枚硬弹。随后用战败页和暂停页的按钮转入演武。
import assert from 'node:assert/strict';
import { mkdirSync } from 'node:fs';
import { setTimeout as delay } from 'node:timers/promises';
import puppeteer from 'puppeteer-core';

const [base='http://127.0.0.1:5173/',out] = process.argv.slice(2);
if (out) mkdirSync(out,{recursive:true});
const browser = await puppeteer.launch({
  executablePath: process.env.CHROME_PATH ?? '/usr/bin/google-chrome', headless:true, pipe:true,
  args:['--use-angle=swiftshader','--enable-unsafe-swiftshader','--ignore-gpu-blocklist'],
});
try {
  const page = await browser.newPage(), errors = [];
  page.on('pageerror', e => errors.push(e.message));
  await page.evaluateOnNewDocument(()=>{
    const raf = requestAnimationFrame.bind(window);
    window.requestAnimationFrame = cb => window.__game ? 0 : raf(cb);
  });
  await page.setViewport({width:1440,height:900,hasTouch:true});
  await page.goto(base);
  await page.waitForFunction(()=>window.__game?.state==='title',{polling:50,timeout:60000});
  await page.evaluate(()=>{
    const g=window.__game, w=g.world, p=w.player;
    g.input.onFirstGesture=null;
    window.tick=(n=1)=>{for(let i=0;i<n;i++){g.input.poll();g.update(1/60);}};
    window.enter=(act,point,phase)=>{
      g.onStart();
      if(act>1) g.startStage(act-1);
      w.checkpointTarget=point;
      for (let i=0;i<4200;i++){
        tick();
        if(w.currentCheckpoint===point && w.activeBossPhase===phase && (phase===1 || w.bossE))break;
        p.invuln=1;
      }
      if(w.currentCheckpoint!==point || w.activeBossPhase!==phase) throw Error('未进入指定遭遇 '+w.currentCheckpoint+' '+w.activeBossPhase);
      w.score=0; w.addScore(98765); w.rescued=w.arrivedWith.rescued=1; w.companions.team[0].level=2;
      w.progression.talents.set('R1',1);
      w.shop.state.returnCharges=2;
      Object.assign(p,{weapon:'blue',power:7,missile:3,entering:0,invuln:0,bombT:0,lives:0,bombs:0});
      w.shoot(p.x,p.y,0,0,{hard:true}); tick(); g.render();
      if(g.state!=='continue')throw Error('未击中 '+g.state);
      g.onContinue(false);
      return document.querySelector('.scr.on:not([aria-hidden]) .loss-progress span')?.textContent;
    };
    window.inspect=()=>{
      tick();
      return [g.state, w.currentCheckpoint, w.activeBossPhase, p.weapon,p.power,p.missile,p.lives,p.bombs,w.rescued,
        w.progression.has('R1'),w.shop.state.returnCharges,w.companions.team[0].level,w.score,w.hiScore];
    };
  });
  const snapshot = () => page.evaluate(() => {
    const {'inksky.combat.v1': combat, ...saves} = {...localStorage};
    return {saves, records: JSON.parse(combat ?? '[]')};
  });
  for(const [width,height,stage,id,phase,name] of [
    [1440,900,1,'W15',1,'墨蜗横扫'],[1024,768,1,'E06',1,'盾翼关'],
    [390,844,2,'W39',1,'封印救舟'],[568,320,1,'RAID',1,'吞桥兽'],
    [320,568,3,'PENG',2,'鹏 第2阶段'],
  ]) {
    await page.setViewport({width,height,hasTouch:true});
    const text=await page.evaluate(args=>window.enter(...args),[stage,id,phase]);
    assert.equal(text,name);
    await delay(330);
    if(out)await page.screenshot({path:out+'/'+id+'.jpg'});
    const before=await snapshot();
    assert.equal(before.records[0]?.mode, '主线');
    assert.equal(before.records[0].status, 'lost');
    const bounds=await page.evaluate(()=>{
      const buttons=[...document.querySelectorAll('.scr.on:not([aria-hidden]) .loss-menu .mi')];
      return buttons.map(el=>{
        const b=el.getBoundingClientRect();
        return b.left>=0 && b.right<=innerWidth+1 && b.top>=0 && b.bottom<=innerHeight+1 &&
          b.height>=44 && el.scrollWidth<=el.clientWidth+1;
      });
    });
    assert.deepEqual(bounds,[true,true,true],id+' 按钮越界');
    const click=async action=>{
      const selector='.scr.on:not([aria-hidden]) [data-action="'+action+'"]';
      if(width>=900) await page.click(selector);
      else await page.tap(selector);
    };
    await click('drill');
    const setup=await page.evaluate(()=>window.inspect());
    console.log(width,id,text,setup);
    assert.deepEqual(setup,['playing',id,phase,'blue',7,3,3,3,1,true,2,2,0,98765]);
    await page.evaluate(()=>{
      const g=__game;
      g.world.addScore(8_000_000); g.world.player.power=1;
      g.world.shop.state.returnCharges=0;
      g.onPause();
    });
    await delay(300);
    assert.equal(await page.$('.scr.on:not([aria-hidden]) [data-action="edit-practice"]'), null, '失手练习沿用主线记录');
    await click('retry-practice');
    assert.deepEqual(await page.evaluate(()=>window.inspect()),setup);
    // 结束演武先回到那张战败页，本幕还能重试，再返回才到标题。
    assert.deepEqual(await page.evaluate(()=>{
      __game.onQuitToTitle();
      const page=[__game.state,...[...document.querySelectorAll('.scr.on:not([aria-hidden]) .loss-menu .mi')].map(el=>el.dataset.action)];
      __game.onQuitToTitle();
      return [...page,__game.state];
    }),['gameover','retry-stage','drill','title','title']);
    const after=await snapshot();
    assert.deepEqual(after.saves,before.saves,'练习篡改主线进度或最高分');
    // 战斗记录应新增两次重练，不能把这两场的装备或得分写回刚才失手的主线。
    assert.deepEqual(after.records.slice(0,2).map(r=>[r.mode,r.status]),
      [['重练','left'],['重练','restart']]);
    const story=log=>log.records.filter(r=>r.mode==='主线');
    assert.deepEqual(story(after),story(before),'练习篡改或挤掉主线战报');
    assert.equal(new Set(after.records.map(r=>r.id)).size,after.records.length);
  }
  assert.deepEqual(errors,[]);
} finally { await browser.close(); }

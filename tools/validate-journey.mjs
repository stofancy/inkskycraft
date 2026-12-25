// 与战败重试共用入幕数据，关页重进后核对加分、同伴、救援及未消费的补给。
import assert from 'node:assert/strict';
import { mkdir } from 'node:fs/promises';
import { setTimeout as delay } from 'node:timers/promises';
import puppeteer from 'puppeteer-core';

const [base='http://127.0.0.1:5173/', out] = process.argv.slice(2);
const key = 'inksky.journey.v1.normal';
if (out) await mkdir(out, {recursive:true});
const browser = await puppeteer.launch({
  executablePath: process.env.CHROME_PATH ?? '/usr/bin/google-chrome', headless:true, pipe:true,
  args:['--use-angle=swiftshader','--enable-unsafe-swiftshader','--ignore-gpu-blocklist'],
});
try {
  const page = await browser.newPage(), errors=[];
  page.on('pageerror', e => errors.push(e.message));
  const scr = '.scr.on:not([aria-hidden]) ';
  const title = scr + '.title-menu ';
  const act = selector => page.click(selector);
  const ready = async () => {
    await page.waitForFunction(() => window.__game?.state === 'title', {timeout:90000});
    await page.evaluate(() => document.fonts.ready);
    await delay(550);
  };
  const shot = async tag => {
    if (out) await page.screenshot({path:out+'/'+tag+'.jpg', quality:91});
  };
  const stored = () => page.evaluate(key => JSON.parse(localStorage.getItem(key)),key);
  const check = async saved => {
    await page.waitForFunction(() => __game.state==='playing');
    const read = await page.evaluate(() => JSON.parse(JSON.stringify({
      saved:__game.savedByStage, start:__game.restoreStage, next:__game.stageIdx,
    })));
    assert.deepEqual(read,saved);
  };
  await page.setViewport({width:1440,height:900});
  await page.goto(base);
  await ready();
  await act(title+'.mi');
  await page.waitForFunction(() => __game.state==='playing');
  const seed = await page.evaluate(() => {
    const g=__game, w=g.world, p=w.progression;
    w.rescued=2;
    w.paperDecoy.learn();
    w.paperDecoy.bond.spentAt='SPARROW';
    w.signatures[0]=[218,430,450,467,678,436];
    w.addScore(900000);
    Object.assign(w.player,{weapon:'purple',power:7,ink:.72,missile:3,bombs:5,lives:2});
    Object.assign(w.companions.team[1],{level:2,xp:2,effective:4});
    for (const boss of ['纸龙','铜雀']) { w.inkScore.award(boss); w.inkScore.choose('purple'); }
    w.skills.cannonCharges=2;
    w.shop.credits=4;
    w.shop.state.returnCharges=2;
    for (let i=1;i<=3;i++) {
      p.claimChoice(1,i);
      if (!p.choose(p.offerTalents()[0].id)) throw Error('未能选招');
    }
    g.toResults(g.stages[0]);
    return JSON.parse(JSON.stringify(w.captureStageStart()));
  });
  const first=await stored();
  assert.deepEqual(first,{start:seed,saved:[2,0,0],next:1});
  assert.equal(seed.lives,3);
  assert.equal(seed.score,1200000);
  assert.deepEqual(seed.inkScore,{levels:{red:0,blue:0,purple:2},awarded:['纸龙','铜雀']});
  assert.equal(seed.skills.charges,2);
  await page.reload();
  await ready();
  await shot('title-1440');
  await page.keyboard.press('Enter',{delay:80});
  await page.waitForSelector(scr+'.journey-sheet');
  await delay(410);
  await shot('journey-1440');
  await page.keyboard.press('Enter',{delay:80});
  await check(first);
  await page.evaluate(() => {
    const g=__game,w=g.world,p=w.progression;
    w.rescued=4;
    w.signatures[1]=[430,298,440,481,452,564];
    w.addScore(1840000);
    w.companions.team[1].level=3;
    for (let i=1;i<=3;i++) {
      p.claimChoice(2,i);
      if (!p.choose(p.offerTalents()[0].id)) throw Error('未能选招');
    }
    g.toResults(g.stages[1]);
    g.onQuitToTitle();
  });
  const second=await stored();
  assert.equal(second.next,2);
  assert.deepEqual(second.saved,[2,4,0]);
  assert.deepEqual(second.start.paperBond,{spentAt:'SPARROW'});
  assert.deepEqual(second.start.signatures,[[218,430,450,467,678,436],[430,298,440,481,452,564],[]]);
  assert.equal(second.start.growth.talents.length,6);
  assert.equal(second.start.extendIdx,2);
  for (const [width,height] of [[1024,768],[768,1024],[320,568],[568,320],[390,844]]) {
    await page.setViewport({width,height});
    await delay(480);
    await shot('title-'+width);
    const bounds = await page.evaluate(root => {
      const r=s=>document.querySelector(root+s).getBoundingClientRect();
      return [r('.title-menu .mi:last-child').bottom,r('.hint').top];
    },scr);
    assert.ok(bounds[0] < bounds[1],width+': 菜单底部 '+bounds);
    await act(title+'.mi');
    await page.waitForSelector(scr+'.journey-sheet');
    await delay(420);
    await shot('journey-'+width);
    const rect = await page.evaluate(root => {
      const q=document.querySelector(root+'nav').getBoundingClientRect();
      return [q.left,q.right,q.bottom];
    },scr);
    assert.ok(rect[0]>=0 && rect[1]<=width && rect[2]<=height,width+': 继续按钮 '+rect);
    if (width!==390) await act(scr+'nav button:last-child');
  }
  await act(scr+'nav button');
  await check(second);
  await page.evaluate(()=>__game.onQuitToTitle());
  await delay(450);
  await act(title+'.mi:nth-child(2)');
  assert.deepEqual(await page.evaluate(()=>[__game.world.diffId,__game.world.hiScore]),['hard',0]);
  await act(title+'.mi');
  assert.equal(await page.evaluate(()=>__game.stageIdx),0);
  await page.evaluate(()=>{
    const g=__game;
    g.world.addScore(100);
    g.onQuitToTitle();
    g.onDifficultyChange('normal');
    g.onRaceStart();
    g.world.addScore(10000000);
    g.onQuitToTitle();
    g.onTestStart({chapter:1,checkpoint:'start',bossPhase:1,god:true,fullInk:true,fullBombs:true,
      brushPower:5,bombLevel:5,companions:[],passives:[]});
    g.toResults(g.stages[0]);
    g.onResultsDone();
  });
  assert.deepEqual(await stored(),second);
  assert.equal(await page.evaluate(()=>__game.world.hiScore),second.start.score);
  await delay(400);
  await act(title+'.mi');
  await delay(400);
  await act(scr+'nav button:nth-child(2)');
  assert.equal(await page.evaluate(()=>__game.stageIdx),0);
  assert.deepEqual(await stored(),second,'刚开始新游戏时须保留先前记录');
  await page.evaluate(()=>__game.onQuitToTitle());
  // 仍接受没有纸替身、笔迹和墨谱的旧档。不补画假的墨迹，墨谱按胜过的首领补回。
  const legacy = structuredClone(second);
  delete legacy.start.signatures;
  delete legacy.start.paperBond;
  delete legacy.start.inkScore;
  delete legacy.start.skills;
  await page.evaluate((k,save)=>{
    localStorage.setItem(k, JSON.stringify(save));
    __game.onStart();
    __game.onQuitToTitle();
  },key,legacy);
  await act(title+'.mi');
  await page.waitForSelector(scr+'.journey-sheet');
  await act(scr+'nav button');
  assert.deepEqual(await page.evaluate(()=>[__game.stageIdx,__game.world.signatures,!!__game.world.paperDecoy.bond,
    __game.world.inkScore.levels]),[2,[[],[],[]],false,{red:0,blue:0,purple:3}]);
  await page.evaluate(()=>__game.onQuitToTitle());
  for (const corrupt of ['{',JSON.stringify({...second,start:{...seed,team:[]}}),
    JSON.stringify({...second,start:{...seed,paperBond:{spentAt:25}}}),
    JSON.stringify({...second,start:{...seed,inkScore:{levels:{red:9},awarded:[]}}}),
    JSON.stringify({...second,start:{...seed,signatures:[[1,2,3],[],[]]}}),
    JSON.stringify({...second,start:{...seed,growth:{...seed.growth,talents:[['gone',1]]}}})]) {
    await page.evaluate((key,bad)=>{
      const g=__game;
      localStorage.setItem(key,bad);
      g.onStart();
      g.onQuitToTitle();
      document.querySelector('.scr.on:not([aria-hidden]) .title-menu .mi').click();
    },key,corrupt);
    assert.deepEqual(await page.evaluate(()=>[__game.state,__game.stageIdx]),['playing',0]);
    await page.evaluate(()=>__game.onQuitToTitle());
  }
  await page.evaluate((key,data)=>localStorage.setItem(key,JSON.stringify(data)),key,second);
  await page.goto(base+'?god=1');
  await ready();
  await act(title+'.mi');
  await page.evaluate(()=>__game.toResults(__game.stages[0]));
  assert.deepEqual(await stored(),second);
  assert.deepEqual(errors,[]);
  console.log('二三幕重开、同伴与行装、计分加命、难度分档、演武竞渡与调试隔离、数据损坏回退通过');
} finally { await browser.close(); }

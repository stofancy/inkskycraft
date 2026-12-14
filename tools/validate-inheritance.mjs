// node tools/validate-inheritance.mjs [预览 URL 或离线 HTML] [截图目录]
// 同一次纸龙离场进入铜雀，检查实际中弹、出招、按键复用和读档。
import assert from 'node:assert/strict';
import {mkdir} from 'node:fs/promises';
import {pathToFileURL} from 'node:url';
import puppeteer from 'puppeteer-core';
const source = process.argv[2] ?? 'http://127.0.0.1:5173/', out = process.argv[3];
const url = /^(https?|file):/.test(source) ? new URL(source) : pathToFileURL(source);
const browser = await puppeteer.launch({
  executablePath:process.env.CHROME_PATH ?? '/usr/bin/google-chrome',headless:true,pipe:true,
  args:['--use-angle=swiftshader','--enable-unsafe-swiftshader','--ignore-gpu-blocklist'],
});
try {
  if (out) await mkdir(out,{recursive:true});
  const page = await browser.newPage(), errors = [];
  page.on('pageerror', e=>errors.push(e.message));
  page.on('console',m=>{ if (m.type()==='error' || /INVALID_OPERATION|INVALID_FRAMEBUFFER/.test(m.text())) errors.push(m.text()); });
  if (url.protocol==='file:') await page.setOfflineMode(true);
  await page.evaluateOnNewDocument(()=>{
    const raf = requestAnimationFrame.bind(window);
    window.requestAnimationFrame = fn => window.__game ? 0 : raf(fn);
  });
  await page.goto(url.href,{timeout:60000});
  await page.waitForFunction(()=>window.__game?.state==='title',{polling:60,timeout:60000});
  await page.evaluate(async () => {
    await document.fonts.ready;
    const g=window.__game, w=g.world, p=w.player;
    g.input.onFirstGesture=null;
    let clock=performance.now();
    performance.now=()=>clock;
    window.step=(n=1)=>{
      for (let i=0;i<n;i++) { clock+=1000/60; g.input.poll(); g.update(1/60); }
    };
    window.until=(end,limit=900)=>{
      while (!end() && limit-- > 0) step();
      if (!end()) throw Error('超时 '+[g.state,w.currentCheckpoint,w.t.toFixed(2),w.paperDecoy.state]);
    };
    window.press=code=>{
      dispatchEvent(new KeyboardEvent('keydown',{code}));
      dispatchEvent(new KeyboardEvent('keyup',{code}));
      step();
    };
    window.hit=()=>{
      p.invuln=0;
      w.bullets.spawn(p.x,p.y,0,1,{hard:true});
      step();
    };
    g.onTestStart({chapter:1,checkpoint:'SERPENT',bossPhase:4,god:false,
      brushPower:1,bombLevel:1,companions:[],passives:[]});
    p.autoFire=false;
    until(()=>w.bossE?.data.paperBattle?.phase===4);
    w.checkpointTarget='SPARROW';
    Object.assign(w.testOptions,{checkpoint:'SPARROW',bossPhase:1});
    // 全程不开枪，遇到致命一击才用有限的泼墨。不能靠站桩等到传招，也不能跳过末段计时。
    const dragon=w.bossE, start=w.t, limit=w.bossPhaseLimit;
    for(let f=0; f<60*(limit+22) && dragon.data.paperBattle.burning<0 && g.state!=='gameover';f++) {
      if(p.deathbombT>0 && p.bombs) press('KeyX');
      else step();
    }
    if (dragon.data.bossResult!=='survived' || dragon.hp<=0 || w.t-start<limit-.03)
      throw Error('停火没有保留纸龙返巡 '+[g.state,w.t,dragon.hp,p.lives]);
    until(()=>w.inheriting,240);
    step(42);
    if (!w.paperDecoy.bond || w.brush.pointerDown(1,450,650)) throw Error('传招状态有误');
    g.render();
  });
  async function shot(name,width,height) {
    if (!out) return;
    await page.setViewport({width,height});
    await page.evaluate(()=>{const g=window.__game;g.r.resize();g.render();});
    await new Promise(resolve=>setTimeout(resolve,250));
    await page.screenshot({path:out+'/'+name+'.png'});
  }
  await shot('inherit-1440',1440,900);
  await shot('inherit-390',390,844);
  const first=await page.evaluate(()=>{
    const g=window.__game,w=g.world,p=w.player;
    until(()=>w.paperDecoy.state==='ready' && !w.arrivalActive && w.bossE.age>.6);
    if (w.currentCheckpoint!=='SPARROW') throw Error('护符提前展开');
    press('KeyQ');
    step(26);
    const before=w.moves.total;
    const lives=p.lives,bombs=p.bombs;
    p.ink=0;
    hit();
    step(12);
    return [w.paperDecoy.state,before,p.lives===lives,p.bombs===bombs,w.moves.hud.moves.every(m=>!m.cost&&!m.cooldown)];
  });
  assert.deepEqual(first,['active',1,true,true,true]);
  await shot('decoy-390',390,844);
  await shot('decoy-1024',1024,768);
  const checks=await page.evaluate(()=>{
    const g=window.__game,w=g.world,p=w.player,m=w.moves;
    const check=(ok,what)=>{if (!ok) throw Error(what+' '+[w.t,p.bombs,p.ink,m.feedback,w.paperDecoy.state]);};
    press('KeyQ');
    check(m.total===2 && m.lastId==='dash' && p.ink<.02 && w.paperDecoy.state==='spent','无墨追击失败');
    step(23); press('KeyQ');
    check(m.total===2,'反复享用替身');
    // 第一击可以在零库存下被替身拦截。第二击要验证决死窗口，先按实战规则拾取一枚泼墨。
    if(!p.bombs) {
      w.items.spawn('bomb',p.x,p.y);
      step(2);
    }
    const bombs=p.bombs;
    check(bombs>0,'决死前未能拾取泼墨');
    hit();
    check(p.deathbombT>0,'替身已消耗，第二击应进入决死');
    press('KeyX');
    check(p.bombs===bombs-1 && p.bombT>0 && p.alive,'决死输入失败');
    const before=w.captureStageStart();
    w.newGame(); w.resetStage();
    check(!w.paperDecoy.bond,'新游戏残留替身');
    w.restoreStageStart(before);
    w.paperDecoy.enter('SPARROW');
    check(w.paperDecoy.state==='spent','同一首领复练重复发放');
    w.paperDecoy.enter('MIRAGE');
    check(w.paperDecoy.state==='ready','下一位首领未获得替身');
    w.newGame(); w.resetStage(); p.reset(false);
    p.entering=0; p.bombs=3;
    const q=w.challenge({action:'bomb',duration:3});
    q.next();
    press('KeyX');
    check(q.next().value===true,'反制没有生效');
    step(2); press('KeyX'); step(13);
    check(p.bombs===3 && !p.bombT,'连按反制误扣泼墨');
    press('KeyX');
    check(p.bombs===2 && p.bombT>0,'松开后正常泼墨失败');
    w.newGame(); w.resetStage();
    const tag=w.spawn({sprite:'pd-register',radius:2,hp:200,hits:[[110,0,27]]},450,450);
    for (let i=0;i<8;i++) {
      tag.angle=i*Math.PI/4;
      const x=450+Math.cos(tag.angle)*128,y=450+Math.sin(tag.angle)*128;
      check(w.shotHit(x,y,1)===tag && w.shotHit(x,y+12,1,x,y-12)===tag,'名牌边缘漏判 '+i);
    }
    g.toTitle();
    g.onTestStart({chapter:1,checkpoint:'SPARROW',bossPhase:6,god:true,companions:[],passives:[]});
    p.autoFire=false;
    until(()=>w.bossPhaseLimit>0);
    until(()=>w.trial?.finale==='wings',Math.ceil(60*w.bossPhaseLimit)+180);
    check(w.bossE.data.exhausted && !w.bossE.data.brokePhase,'停火不应触发击破');
    const kills=w.kills, score=w.score;
    dispatchEvent(new KeyboardEvent('keydown',{code:'KeyC'}));
    step(78);
    check(w.trial.ready && w.trial.resolved<0,'接翼过早提交');
    dispatchEvent(new KeyboardEvent('keyup',{code:'KeyC'}));
    until(()=>!w.bossE);
    check(w.stageSealed && w.kills===kills && w.score-score===2500,'护送误发击杀奖励');
    return ['纸龙传招','实弹拦截','零墨接招','只挡一次','决死泼墨','复练快照','连按反制','八向名牌','停火接翼'];
  });
  console.log(checks);
  assert.deepEqual(errors,[]);
} finally {
  await browser.close();
}

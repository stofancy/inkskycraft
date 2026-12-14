// 普通演武，保留碰撞和墨耗。只用执笔键或模拟的标准手柄扳机走锁芯、雷芯和三幕收尾。
import assert from 'node:assert/strict';
import { mkdirSync } from 'node:fs';
import puppeteer from 'puppeteer-core';

const out = process.argv[3];
if (out) mkdirSync(out, {recursive: true});
const browser = await puppeteer.launch({
  executablePath: process.env.CHROME_PATH ?? '/usr/bin/google-chrome', headless: true, pipe: true,
  args: ['--use-angle=swiftshader', '--enable-unsafe-swiftshader', '--ignore-gpu-blocklist'],
});
try {
  const page = await browser.newPage(), errors = [];
  page.on('pageerror', e => errors.push(e.message));
  await page.setViewport({width: 1024, height: 768});
  await page.evaluateOnNewDocument(() => {
    const raf = requestAnimationFrame.bind(window);
    window.requestAnimationFrame = f => window.__game ? 0 : raf(f);
  });
  await page.goto(process.argv[2] ?? 'http://127.0.0.1:5173/');
  await page.waitForFunction(() => window.__game?.state === 'title', {polling: 50, timeout: 60000});
  await page.evaluate(() => {
    const g = window.__game, w = g.world;
    g.input.onFirstGesture = null;
    const pad = {connected: true, mapping: 'standard', axes: [0, 0], buttons: Array.from({length:17}, () => ({value:0, pressed:false}))};
    Object.defineProperty(navigator, 'getGamepads', {value: () => [pad]});
    window.play = (chapter, checkpoint, bossPhase, padMode) => {
      g.toTitle();
      g.onTestStart({chapter, checkpoint, bossPhase, god:false, fullInk:false, fullBombs:false,
        brushPower:1, bombLevel:1, companions:[], passives:[]});
      const tick = () => { g.input.poll(); g.update(1 / 60); };
      let target, frames = 900;
      // 铜雀的返光仍是实战，停火或击破后才进入接翼。其他四处直达描画。
      if (checkpoint==='SPARROW') {
        while (!w.bossPhaseLimit && frames-->0) tick();
        if (!w.bossPhaseLimit) throw Error('未进入铜雀返光');
        const p = w.player;
        frames = Math.ceil(60*(w.bossPhaseLimit+p.startLives*p.deathbombWindow))+180;
      }
      while (frames-->0) {
        tick();
        target = w.trial ?? w.enemies.find(n => !n.dead && (n.data.cue === 'riverSeal' || n.data.storm === 'seal'))?.data;
        if (target && w.player.entering <= 0) break;
      }
      if (!target || w.player.entering>0)
        throw Error('未进入画圈阶段 '+[checkpoint,g.state,w.t,w.bossPhaseT,w.player.lives]);
      if (checkpoint==='SPARROW' && target.finale!=='wings') throw Error('铜雀末笔未进入接翼');
      const key = (code, down) => dispatchEvent(new KeyboardEvent(down ? 'keydown' : 'keyup', {code}));
      const press = down => {
        if (padMode) pad.buttons[7].value = +down;
        else key('KeyC', down);
      };
      window.draw = (frames, held, right = false) => {
        press(held);
        if (right) key('ArrowRight', true);
        for (let i = 0; i < frames; i++) tick();
        if (right) key('ArrowRight', false);
        return {checkpoint, ready:!!target.ready, sealed:w.brush.sealed, saved:w.rescued, tracing:w.brush.tracing,
          n:w.brush.pts.length, device:g.input.device, ink:w.player.ink, released:w.brush.released.length,
          discharged:target.weakWeapon==='red', pressed:w.brush.active};
      };
    };
  });
  // 真实执笔键、扳机和方向。普通射击保持开启，不能靠角色走进安全点触发圈封。
  const counter = (chapter,checkpoint,bossPhase,padMode,action='hold') => page.evaluate(args=>{
    const [chapter,checkpoint,bossPhase,padMode,action]=args;
    const g=window.__game,w=g.world,p=w.player;
    const pad=navigator.getGamepads()[0];
    g.toTitle();
    g.onTestStart({chapter,checkpoint,bossPhase,god:false,fullInk:false,fullBombs:false,
      brushPower:1,bombLevel:1,companions:[],passives:[]});
    p.autoFire=true;
    const tick=(n=1)=>{while(n-->0){g.input.poll();g.update(1/60);}};
    const key=(code,on)=>dispatchEvent(new KeyboardEvent(on?'keydown':'keyup',{code}));
    const brush=on=>{if(padMode)pad.buttons[7].value=+on;else key('KeyC',on);};
    const steer=dx=>{
      if(padMode)pad.axes[0]=dx;
      else key(checkpoint==='PAGODA'?'ArrowLeft':'ArrowRight',!!dx);
    };
    const wait=(test,max=720)=>{
      while(!test()&&max-->0)tick();
      if(!test())throw Error([checkpoint,action,w.t,w.hud(60).boss?.hint].join(' '));
    };
    if(padMode)pad.buttons[6].value=1;else key('ShiftLeft',true);
    tick(2);
    if(padMode)pad.buttons[6].value=0;else key('ShiftLeft',false);
    wait(()=>w.bossPhaseLimit);
    const b=w.bossE;
    let parts;
    if(checkpoint==='SPARROW'){
      parts=b.data.latches;
      wait(()=>parts.every(n=>Math.abs(n.x-b.x)<6));
      if(action==='late')tick(22);
    }else if(checkpoint==='KUN'){
      wait(()=>b.children.some(n=>n.data.cue==='finWave'));
      parts=[b.children.find(n=>n.data.cue==='finWave')];
    }else{
      const side=checkpoint==='PAGODA'?-1:1;
      const n=b.data.parts.find(n=>(n.x-450)*side>100);
      if(!n)throw Error('目标锁未生成 '+checkpoint);
      parts=[n];
      steer(side);tick(33);steer(0);tick(2);
    }
    if(action==='minimum')p.ink=w.progression.brushMods.minInk;
    const before=w.hud(60).boss?.hint;
    const ink=p.ink;
    if(action==='manual')steer(1);
    brush(true);tick(23);
    if(action==='manual')steer(0);
    const half=w.hud(60).boss?.hint, tracing=w.brush.tracing;
    if(action!=='early'&&action!=='manual')tick(49);
    if(action==='late')wait(()=>Math.abs(parts[0].x-b.x)>120,80);
    const ready=w.hud(60).boss?.hint, device=g.input.device;
    const down=parts.some(n=>n.dead||n.data.lastSealedAt!=null);
    brush(false);tick(5);
    return {checkpoint,device,before,half,ready,tracing,down,spent:p.ink<ink,after:w.brush.active,
      feedback:w.hud(60).boss?.hint,
      touched:parts.filter(n=>n.data.lastSealedAt!=null).length,dead:parts.filter(n=>n.dead).length,
      bank:b.data.bank??b.data.dock,hurt:!p.alive||!!p.deathbombT||p.lives<p.startLives};
  },[chapter,checkpoint,bossPhase,padMode,action]);

  const step = (...args) => page.evaluate(args => window.draw(...args), args);
  for (const pad of [false, true]) {
    for (const level of [[2,'W39',1],[3,'W45',1],[1,'SPARROW',6],[2,'MIRAGE',6],[3,'PENG',3]]) {
      const id = level[1];
      await page.evaluate(args => window.play(...args), [...level, pad]);
      const start = await step(1, false);
      const half = await step(38, true);
      assert.ok(half.tracing && half.n > 20 && !half.ready, JSON.stringify(half));
      assert.equal(half.device, pad ? 'gamepad' : 'keyboard');
      const end = await step(62, true);
      assert.ok(end.ready && end.n > half.n && end.ink < start.ink, JSON.stringify(end));
      assert.equal(end.sealed + end.saved + end.released, 0, '未松手就完成了 ' + id);
      if (out && pad === (id==='PENG')) {
        await page.evaluate(async () => {
          window.__game.render();
          await document.fonts.ready;
          for (const a of document.getAnimations()) if (a.effect?.getTiming().iterations !== Infinity) a.finish();
        });
        await page.screenshot({path:out + '/' + id + '.jpg'});
      }
      const result = await step(6, false);
      console.log(JSON.stringify(result));
      assert.ok(result.released === end.n && !result.pressed);
      assert.ok(id==='W39' ? result.saved===1 : id==='W45' ? result.discharged : result.sealed===1, id);
    }
  }
  await page.evaluate(() => play(2,'W39',1,false));
  const ink = (await step(1,false)).ink;
  const timeout = await step(200,true);
  assert.ok(!timeout.pressed && !timeout.saved && !timeout.released && timeout.ink>=ink);
  await step(2,false);
  const early = await step(26,true);
  assert.ok(early.tracing && !early.ready);
  assert.equal((await step(3,false)).saved,0);
  const manual = await step(25,true,true);
  assert.ok(manual.pressed && !manual.tracing && !manual.ready);
  assert.equal((await step(3,false)).saved,0);
  for (const pad of [false,true]) {
    for(const level of [[1,'SPARROW',5],[2,'PAGODA',1],[2,'MIRAGE',3],[3,'KUN',2]]){
      const result=await counter(...level,pad);
      const {checkpoint,device,half,ready,tracing,down,spent,after,touched,dead,bank,hurt}=result;
      console.log(device,checkpoint,result.before,half,ready,touched);
      assert.equal(device,pad?'gamepad':'keyboard');
      assert(result.before?.includes(pad?'RT':'C'),JSON.stringify(result));
      assert(tracing&&!down&&spent&&!after&&!hurt&&half?.includes('按住')&&ready?.includes('松手圈住'),JSON.stringify(result));
      assert.equal(touched,checkpoint==='SPARROW'?2:1);
      if(checkpoint==='KUN')assert.match(result.feedback,/截住了/);
      else assert.equal(dead,touched);
      if(checkpoint==='PAGODA')assert.equal(bank,-1);
      if(checkpoint==='MIRAGE')assert.equal(bank,1);
    }
    const minimum=await counter(1,'SPARROW',5,pad,'minimum');
    assert(minimum.touched===2 && !minimum.down && minimum.ready?.includes('松手'),JSON.stringify(minimum));
    for(const action of ['early','manual','late']){
      const result=await counter(1,'SPARROW',5,pad,action);
      assert.equal(result.tracing,action!=='manual');
      assert.equal(result.touched,0,JSON.stringify(result));
      if(action==='late')assert.match(result.ready,/离圈/);
    }
  }
  assert.deepEqual(errors, []);
} finally { await browser.close(); }

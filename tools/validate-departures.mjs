// 三幕从演武最后阶段进入：手绘封印后检查实际角色去向、奖励、声音和战场残留。
import assert from 'node:assert/strict';
import { mkdirSync } from 'node:fs';
import puppeteer from 'puppeteer-core';

const out = process.argv[3] ?? '.shots/departures';
mkdirSync(out, {recursive:true});
const errors = [];
const browser = await puppeteer.launch({
  executablePath: process.env.CHROME_PATH ?? '/usr/bin/google-chrome', headless:true, pipe:true,
  args:['--use-angle=swiftshader','--enable-unsafe-swiftshader','--ignore-gpu-blocklist'],
});
try {
  const page = await browser.newPage();
  page.on('pageerror', e => errors.push(e.message));
  await page.setViewport({width:1024,height:768});
  await page.goto(process.argv[2] ?? 'http://127.0.0.1:5173/');
  await page.waitForFunction(() => window.__game?.state === 'title', {timeout:60000});
  await page.evaluate(async () => {
    const last = new Promise(resolve => requestAnimationFrame(resolve));
    window.requestAnimationFrame = () => 0;
    await last;
    const g = window.__game, w = g.world;
    window.step = (n=1) => { for(let i=0;i<n;i++){g.input.poll();g.update(1/60);} };
    const drop = w.drop.bind(w);
    w.drop = (...args) => { window.trace.drops.push(args); return drop(...args); };
    w.audio.sfx = id => window.trace.sfx.push(id);
    w.audio.music = id => window.trace.tracks.push(id);
    window.blank = () => { window.trace = {sfx:[],drops:[],tracks:[]}; };
  });
  for(const [chapter,checkpoint,bossPhase,score] of [[1,'SPARROW',6,100000],[2,'MIRAGE',6,80000],[3,'PENG',3,200000]]) {
    const started = await page.evaluate(({chapter,checkpoint,bossPhase})=>{
      const g = window.__game, w = g.world;
      blank();
      g.toTitle();
      // 收笔演出要求主动击破。沿用演武可选装备，圈住第一排返光再追打胸核。
      const sparrow = checkpoint === 'SPARROW';
      g.onTestStart({chapter,checkpoint,bossPhase,god:true,fullInk:true,companions:[],passives:[],
        ...(sparrow ? {weapon:'purple',power:5,missile:2} : {})});
      if (sparrow) {
        for (let i=0;i<900 && !w.fightingBoss;i++) step();
        step(124);
        w.brush.pointerDown(1,355,389);
        for (let i=1;i<=26;i++) {
          const a = 2*Math.PI*i/26;
          w.brush.pointerMove(1,355+89*Math.sin(a),478-89*Math.cos(a),i===26);
          step();
        }
      }
      for(let i=0;i<3600 && w.trial?.kind!=='boss';i++) step();
      if(!w.trial) throw Error('未见落印目标 ' + w.currentCheckpoint);
      if(w.bossE.data.exhausted) throw Error('铜雀仅耗尽，未击破返光');
      const {x,y} = w.trial;
      blank();
      w.brush.pointerDown(1,x,y+137);
      for(let i=1;i<=60;i++){
        const t = Math.PI*i/30;
        w.brush.pointerMove(1,x+150*Math.sin(t),y+137*Math.cos(t),i===60);
        step();
      }
      if(w.trial?.resolved<0) throw Error(w.trial.hint);
      window.guardian=w.bossE;
      const before = w.score, kills = w.kills;
      let frames=0;
      while(++frames<=480 && !trace.tracks.includes('clear')) step();
      g.render();
      return {frames,reward:w.score-before,kills:w.kills-kills,x:guardian.x,y:guardian.y,parts:guardian.children.filter(c=>!c.dead).length};
    },{chapter,checkpoint,bossPhase});
    console.log({checkpoint,started});
    assert.ok(started.frames<480);
    assert.ok(started.reward>=score);
    assert.equal(started.kills,1);
    assert.ok(started.parts>=2);
    for (let i=0;i<4;i++) {
      const pos=await page.evaluate(i=>{
        const g=window.__game;
        if(i>0) step(34);
        g.render();
        return [guardian.x,guardian.y,guardian.alpha,guardian.scaleY];
      },i);
      if (i===2) {
        if (chapter===1) assert.ok(pos[0]<started.x-50);
        if (chapter===2) assert.ok(pos[1]>started.y && pos[3]<.8);
        if (chapter===3) assert.ok(pos[1]<started.y);
      }
      await page.screenshot({path:out+'/'+checkpoint+'-'+i+'.png'});
    }
    const result=await page.evaluate(()=>{
      const g=window.__game,w=g.world;
      step(92);
      const lingering = [guardian,...guardian.children].filter(e=>!e.dead||w.enemyById.has(e.id));
      const result={...trace,lingering:lingering.length,bullets:w.bulletCount(),boss:!!w.bossE};
      step(235);
      return {...result,state:g.state};
    });
    console.log(result);
    assert.equal(result.lingering,0);
    assert.equal(result.bullets,0);
    assert.equal(result.boss,false);
    assert.equal(result.state,'results');
    // 铜雀保留一次火力成长，第二个掉落改为金印。两者都只在腾空前结算一次。
    assert.deepEqual(result.drops.map(d=>d[0]),chapter===1?['p','medal']:[]);
    assert.deepEqual(result.sfx.filter(id=>/^(explode|boss_part|enemy_shot|laser|shot_|missile)/.test(id)),[]);
  }
  assert.deepEqual(errors,[]);
} finally {
  await browser.close();
}

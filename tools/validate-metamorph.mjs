// 只重放鲲的末段和鹏的首段。每 0.15 秒绘一帧，检查水声、翼声、甲壳、起手目标和重开。
import puppeteer from 'puppeteer-core';
import assert from 'node:assert/strict';
import { mkdirSync } from 'node:fs';
const out=process.argv[3];
if (out) mkdirSync(out,{recursive:true});
const browser=await puppeteer.launch({
  executablePath:process.env.CHROME_PATH ?? '/usr/bin/google-chrome', headless:true, pipe:true,
  args:['--use-angle=swiftshader','--enable-unsafe-swiftshader','--ignore-gpu-blocklist'],
});
try {
  const p=await browser.newPage(), errors=[];
  p.on('pageerror',e=>errors.push(e.message));
  await p.setViewport({width:1280,height:960});
  await p.goto(process.argv[2] ?? 'http://127.0.0.1:5173/');
  await p.waitForFunction(()=>window.__game?.state==='title',{timeout:60000});
  await p.evaluate(async()=>{
    const raf=requestAnimationFrame.bind(window);
    window.requestAnimationFrame=()=>0;
    await new Promise(r=>raf(r));
    const g=window.__game,w=g.world;
    window.play=(checkpoint)=>{
      g.toTitle();
      g.onTestStart({chapter:3,checkpoint,bossPhase:checkpoint==='KUN'?4:1,companions:[],passives:[],god:true});
      w.player.autoFire=false;
    };
    window.sounds=[];
    w.audio.sfx=(id)=>{if(id.startsWith('metamorph'))sounds.push([id,w.bossE?.data.metamorph?.elapsed]);};
    window.step=(n)=>{for(let i=0;i<n;i++){g.input.poll();g.update(1/60);}};
    window.tideFrame=async (ticks)=>{
      step(ticks);
      if(w.bossE?.data.metamorph) {
        const prop=w.enemies.find(e=>!e.dead && !e.data.decorative && !e.invulnerable);
        if(prop)throw Error('转场时仍有可锁定部件 '+prop.info.id);
      }
      g.render();await new Promise(r=>raf(r));
      const b=w.bossE,m=b?.data.metamorph;
      return {at:m?.elapsed,phase:b?.data.phase,level:w.currentCheckpoint,gl:g.r.gl.getError(),
        fins:m?.fins.length,wings:m?.wings.length,
        parts:w.enemies.filter(e=>!e.dead && e.info.id==='b_peng_wing' && !e.invulnerable && !e.data.decorative).length,
        shell:w.enemies.some(e=>!e.dead && e.data.kunShell)};
    };
    play('KUN');
    for(let i=0;i<480 && w.bossPhaseLimit===0;i++)step(1);
    if(!w.bossPhaseLimit)throw Error('未能进入鲲末段');
    w.damage(w.bossE,3000);
    for(let i=0;i<210 && !w.bossE?.data.metamorph;i++)step(1);
  });
  const timeline=[];
  for(let i=0;i<=26;i++) {
    const state=await p.evaluate(ticks=>tideFrame(ticks),i?9:0);
    assert.equal(state.gl,0);
    timeline.push(state);
    if(out)await p.screenshot({path:out+'/'+String(i).padStart(2,'0')+'.jpg',quality:94});
  }
  const sounds=await p.evaluate(()=>window.sounds);
  console.log({at:timeline.map(s=>s.at?.toFixed(2)),sounds,first:timeline[0],last:timeline.at(-1)});
  assert.deepEqual(sounds.map(s=>s[0]),['metamorph_dive','metamorph_wings']);
  for(let i=1;i<24;i++)assert.ok(Math.abs(timeline[i].at-timeline[i-1].at-.15)<.05);
  assert.equal(timeline[0].fins,2);
  assert.equal(timeline[16].wings,2);
  assert.equal(timeline.at(-1).level,'PENG');
  assert.equal(timeline.at(-1).parts,2);
  assert.equal(timeline.at(-1).shell,false);
  const single=await p.evaluate(async()=>{play('PENG');return tideFrame(109);});
  assert.ok(single.parts===2&&!single.shell&&single.at===undefined);
  assert.deepEqual(errors,[]);
} finally {await browser.close();}

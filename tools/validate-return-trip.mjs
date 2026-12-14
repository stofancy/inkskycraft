// 从真实结算回援。分别验证护桥、指定灯舟及五道引雷，失败与放弃皆不得伤及主线成绩。
import assert from 'node:assert/strict';
import { mkdir } from 'node:fs/promises';
import { setTimeout as delay } from 'node:timers/promises';
import puppeteer from 'puppeteer-core';
const [base='http://127.0.0.1:5173/', out] = process.argv.slice(2);
if (out) await mkdir(out,{recursive:true});
const browser = await puppeteer.launch({headless:true,pipe:true,
  executablePath:process.env.CHROME_PATH ?? '/usr/bin/google-chrome',
  args:['--use-angle=swiftshader','--enable-unsafe-swiftshader','--ignore-gpu-blocklist']});
try {
  const page=await browser.newPage(),errors=[];
  page.on('pageerror',e=>errors.push(e.message));
  await page.setViewport({width:1024,height:768});
  await page.goto(base);
  await page.waitForFunction(()=>window.__game?.state==='title',{timeout:90000});
  await page.evaluate(async()=>{
    const last=new Promise(r=>requestAnimationFrame(r));
    window.requestAnimationFrame=()=>0;
    await last;
    const g=__game,w=g.world;
    window.report=stage=>{
      if(stage===1) {
        g.onStart();
        w.recordRescue(1);
        w.shop.credits=5;
        w.shop.state.wardCharges=1;
        w.companions.team[1].xp=1;
        w.player.power=5;
      }else g.onResultsDone();
      if(stage===2) {
        for (const key of ['W07','W39']) { w.checkpoint(key);w.recordRescue(); }
      }
      w.addScore(809700);
      g.toResults(g.stages[stage-1]);
    };
    window.untilReport=(control=true)=>{
      if(!w.returnTrip) throw Error('未进入回援');
      const id=w.returnTrip.visit.id;
      const stroke=pts=>{
        if(!w.brush.pointerDown(1,...pts[0]))return;
        for(let i=1;i<pts.length;i++)w.brush.pointerMove(1,...pts[i],i===pts.length-1);
      };
      const circle=(x,y)=>stroke(Array.from({length:33},(_,i)=>[x+108*Math.cos(i*Math.PI/16),y+108*Math.sin(i*Math.PI/16)]));
      const steer=(x,y)=>{
        const a=x-w.player.x,b=y-w.player.y,m=Math.max(12,Math.hypot(a,b));
        g.input.axisX=a/m;g.input.axisY=b/m;
      };
      for(let f=0;f<2200 && g.state==='playing';f++){
        g.input.poll();
        const raid=w.bridge;
        if(control&&raid) {
          if (raid.waiting && raid.time>.8) stroke([[235,760],[665,760]]);
          const track=raid.attack?.track;
          const b=track && w.bullets.list.find(b=>!b.dead&&b.update===track);
          if(b && b.age>.21) stroke([[b.x-90,b.y],[b.x+90,b.y]]);
        }
        const cue=w.enemies.find(e=>!e.dead && e.data.cue);
        if(control&&cue) {
          const {x,y,data:d}=cue;
          if(d.cue==='ferry')steer(240,850);
          if(d.cue==='pursuit'){
            if(d.boarding)steer(x,y);
            else if(w.t>1.6 && w.t<1.65)stroke([[785,374],[115,374]]);
          }
          if(d.cue==='lightning') {
            if(d.weakWeapon==='red')steer(d.storm==='link'?450:x+(x<450?161:-161),900);
            else if(d.storm==='link')stroke([[250,560],[650,560]]);
            else if(d.storm==='seal')circle(x,y);
            else steer(x,900);
          }
        }
        g.update(1/60);
      }
      if(g.state!=='results')throw Error(id+' 未回结算 '+g.state);
      return id;
    };
    window.snapshot=()=>JSON.stringify([w.captureStageStart(),w.hiScore]);
    window.report(1);
  });
  const active='.scr.on:not([aria-hidden]) ';
  const click=async s=>{
    await delay(360);
    await page.click(active+s);
  };
  const image=async name=>{
    if(out)await page.screenshot({path:out+'/'+name+'.jpg',quality:93});
  };
  const snap=()=>page.evaluate(()=>snapshot());
  const saved=()=>page.evaluate(()=>[...__game.savedByStage]);
  const journey=()=>page.evaluate(()=>JSON.parse(localStorage.getItem('inksky.journey.v1.normal')));
  await delay(600);
  await image('before');
  const first=await snap();
  await click('.rejoin');
  await page.evaluate(()=>untilReport(false));
  assert.deepEqual(await saved(),[1,0,0]);
  assert.equal(await snap(),first);
  await click('.rejoin');
  await page.keyboard.press('Escape',{delay:45});
  await page.evaluate(()=>{const g=__game;g.input.poll();g.update(1/60);});
  await click('[data-action="stop-trip"]');
  assert.equal(await snap(),first);
  assert.deepEqual(await saved(),[1,0,0]);
  for(const [stage,route] of [[1,['RAID']],[2,['W23','W55']],[3,['W11','W17','W23','W31','W45']]]){
    if(stage!==1)await page.evaluate(stage=>report(stage),stage);
    const score=await snap();
    if(stage===2) {
      await page.setViewport({width:320,height:568});
      await delay(710);
      await image('ferry');
    }
    for (const [i,id] of route.entries()){
      await click('.rejoin');
      const which=await page.evaluate(()=>untilReport());
      console.log(which,await saved());
      assert.equal(which,id);
      assert.equal((await saved())[stage-1],stage===1?3:stage===2?3+i:1+i);
      assert.equal(await snap(),score);
      if(stage<3)assert.deepEqual((await journey()).saved,await saved());
    }
    assert.equal(await page.$(active+'.rejoin'),null);
    await delay(400);
    await image('done'+stage);
  }
  await page.evaluate(()=>__game.onResultsDone());
  assert.equal(await page.$eval(active+'.end h1',e=>e.textContent),'万家灯火');
  assert.deepEqual(errors,[]);
  console.log('回援失败/放弃保留，完成补入结局与入幕记录，奖励不重复');
} finally {await browser.close();}

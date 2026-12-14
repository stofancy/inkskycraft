// 用正式碰撞和收笔结算验证连笔。敌弹与掉落放在指定位置，排除 AI 的随机偏移。
import puppeteer from 'puppeteer-core';
import assert from 'node:assert/strict';
import { mkdirSync } from 'node:fs';
const out = process.argv[3];
if (out) mkdirSync(out, {recursive:true});
const browser = await puppeteer.launch({
  executablePath: process.env.CHROME_PATH ?? '/usr/bin/google-chrome', headless: true, pipe: true,
  args: ['--use-angle=swiftshader','--enable-unsafe-swiftshader','--ignore-gpu-blocklist'],
});
try {
  const page = await browser.newPage(), errors = [];
  page.on('pageerror', error => errors.push(error.message));
  await page.setViewport({width:1440,height:900});
  await page.goto(process.argv[2] ?? 'http://127.0.0.1:5173/');
  await page.waitForFunction(() => window.__game?.state==='title', {timeout:60000});
  const test = await page.evaluate(async () => {
    const last = new Promise(r => requestAnimationFrame(r));
    window.requestAnimationFrame = () => 0; await last; await document.fonts.ready;
    const g=__game,w=g.world,p=w.player;
    g.onStart(); w.resetStage(); p.autoFire=false; p.ink=1;
    window.step=(n=1)=>{for(let i=0;i<n;i++){g.input.poll();g.update(1/60);}};
    window.stroke = (pts) => {
      if (!w.brush.pointerDown(4,...pts[0])) throw Error('无法执笔');
      for(let k=1;k<pts.length;k++) w.brush.pointerMove(4,...pts[k],k===pts.length-1);
    };
    // 同一擦身距离，无敌和硬弹都不计连笔。普通弹即便停留多帧也只算一次。
    w.shoot(p.x+17,p.y,0,0,{hard:true});
    w.shoot(p.x-17,p.y,0,0);
    step(2);
    const invulnerable=[w.graze,w.chain,w.score];
    w.bullets.clear();
    p.invuln=0;
    w.shoot(p.x+17,p.y,0,0,{hard:true});
    step(3);
    const hard=[w.graze,w.chain,w.score,w.grazeBurst.feathers];
    w.shoot(p.x-17,p.y,0,0);
    step(12);
    const graze=[w.graze,w.chain,w.score];
    w.bullets.clear();
    w.shoot(450,410,0,0);
    w.shoot(450,410,0,0,{hard:true});
    const missile=w.items.spawn('missile',220,410), stray=w.items.spawn('p',810,390);
    stroke([[120,410],[650,410]]);
    const slash=[w.chain,w.riposte.count,missile.reeled,stray.homing];
    const stamp=w.items.spawn('medal',654,671);
    for(let i=0;i<4;++i) w.shoot(630+i*14,658,0,0);
    stroke(Array.from({length:29},(_,i)=>[654+106*Math.cos(i*Math.PI/14),671+92*Math.sin(i*Math.PI/14)]));
    const seal=[w.chain,w.brush.sealed,w.riposte.count,stamp.reeled];
    step(11); g.render();
    return {invulnerable,hard,graze,slash,seal};
  });
  assert.deepEqual(test,{invulnerable:[0,0,0],hard:[0,0,0,0],graze:[1,1,20],slash:[2,1,true,false],seal:[10,4,5,true]});
  if (out) await page.screenshot({path:out+'/line.png'});
  assert.deepEqual(await page.evaluate(()=>{
    const w=__game.world;
    step(61); __game.render();
    return [w.chain,w.player.missile,w.player.power,w.hud(60).medalValue,document.querySelector('[data-k=streak]').textContent];
  }),[15,1,1,200,'15 连笔']);
  assert.deepEqual(await page.evaluate(()=>{
    const w=__game.world;
    step(180); __game.render();
    return [w.chain,w.maxChain,w.multiplier,document.querySelector('[data-k=chainClock]').hidden];
  }),[0,15,1,true]);
  for (const [width,height] of [[1440,900],[1024,768],[390,844],[320,568]]) {
    await page.setViewport({width,height});
    const clip = await page.evaluate(()=>{
      const g=__game,w=g.world;
      w.addChain(1000); g.r.resize(); g.render();
      const a=document.querySelector('.host.l .score .lbl').getBoundingClientRect();
      const b=document.querySelector('.host.r .ink').getBoundingClientRect();
      return a.width>0 && (a.right > b.left || a.left < 0 || a.top < 0);
    });
    assert.equal(clip,false,'连笔文字被裁剪或遮挡墨量 '+width);
    if (out) await page.screenshot({path:out+'/status-'+width+'.png'});
  }
  assert.deepEqual(await page.evaluate(()=>{
    const w=__game.world;
    w.player.bombs=w.player.invuln=0; w.player.die();
    const loss=w.chain;
    w.resetStage();
    return [loss,w.maxChain,w.chain];
  }),[0,0,0]);
  assert.deepEqual(errors,[]);
  console.log('近身擦弹只记一次，硬弹不被拦截。远程收印、笔触牵物、连笔期限与四种视口通过。');
} finally { await browser.close(); }

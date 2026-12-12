// 真实鼠标和键盘输入，固定 60 Hz 逻辑步进。无自动射击、无代画。
import puppeteer from 'puppeteer-core';
import assert from 'node:assert/strict';
import { mkdirSync } from 'node:fs';

// 软件渲染环境可用 --no-shots 代替截图目录，仍执行全部输入和状态断言。
const out = process.argv[3] === '--no-shots' ? null : process.argv[3] ?? '.shots/ink';
if (out) mkdirSync(out, {recursive:true});
const browser = await puppeteer.launch({
  executablePath: process.env.CHROME_PATH ?? '/usr/bin/google-chrome', headless:true, pipe:true,
  args:['--use-angle=swiftshader','--enable-unsafe-swiftshader','--ignore-gpu-blocklist'],
});
try {
  const page = await browser.newPage();
  const errors = [];
  page.on('pageerror', e => errors.push(e.message));
  page.on('console', m => { if(m.type()==='error') errors.push(m.text()); });
  await page.setViewport({width:1440,height:900});
  await page.goto(new URL('?stage=1&diff=normal',process.argv[2] ?? 'http://127.0.0.1:5173/').href);
  await page.waitForFunction(() => window.__game?.state === 'playing', {timeout:60000});
  await page.evaluate(async () => {
    const frame = new Promise(resolve=>requestAnimationFrame(resolve));
    window.requestAnimationFrame = () => 0;
    await frame;
    const g=window.__game;
    window.tick = (frames=1) => {
      for(let i=0;i<frames;i++){g.input.poll();g.update(1/60);}
    };
  });
  const tick = frames => page.evaluate(n=>window.tick(n),frames);
  const startAt = (chapter,checkpoint,bossPhase=1) => page.evaluate(({chapter,checkpoint,bossPhase})=>{
    const g=window.__game;
    const practice=checkpoint==='BRUSH'||checkpoint==='BRIDGE';
    g.toTitle();g.onTestStart({chapter,checkpoint,bossPhase,god:!practice,fullInk:!practice,fullBombs:false,
      brushPower:1,brushMethods:[],bombGrowth:{},companions:[],passives:[]});
    tick();
    if (g.world.currentCheckpoint!==checkpoint) throw new Error('未进入检查点 '+checkpoint);
  },{chapter,checkpoint,bossPhase});
  const move=async (key,frames)=>{
    await page.keyboard.down(key);await tick(frames);await page.keyboard.up(key);
  };
  const state = () => page.evaluate(() => {
    const g=window.__game,w=g.world,s=w.trial;
    return {scene:s?.kind,attempts:s?.attempts,done:s?.resolved>=0,assisted:s?.assisted,
      x:s?.x,y:s?.y,reverse:s?.reverse,active:w.brush.active,ready:s?.ready,
      ink:w.player.ink,bombs:w.player.bombs,phase:g.state,successes:w.contentStats.successes,
      failures:w.contentStats.failures,points:s?.stroke.length,minY:s?.stroke.filter((_,i)=>i%2).reduce((a,b)=>Math.min(a,b),1200),
      rescued:w.rescued,sealed:w.brush.sealed,bullets:w.bullets.list.filter(b=>!b.dead).length};
  });
  async function shot(name) {
    if (out) {
      await page.evaluate(()=>window.__game.render());
      await page.screenshot({path:out+'/'+name+'.png'});
    }
    console.log(name);
  }
  const pointer = async (x,y) => {
    const r=await page.evaluate(()=>window.__game.r.playCss);
    await page.mouse.move(r.x+x*r.w/900, r.y+y*r.h/1200);
  };
  const stroke = async (pts,hold=false) => {
    await pointer(...pts[0]); await page.mouse.down();
    for(const p of pts.slice(1)) await pointer(...p);
    if(!hold) await page.mouse.up();
  };
  const ring = (x,y,r=118) => Array.from({length:33},(_,i)=>[x+Math.sin(i*Math.PI/16)*r,y+Math.cos(i*Math.PI/16)*r]);
  await startAt(1,'BRUSH');
  await page.keyboard.down('z');
  await tick(720);
  await shot('01-lock');
  assert.equal((await state()).scene,'cut');
  await tick(660);
  assert.equal((await state()).done,false,'只开火或等待不得解锁');
  await page.keyboard.up('z');
  await stroke([[450,650]]);
  assert.equal((await state()).attempts,1);
  await stroke([[260,840],[620,480]]);
  assert.equal((await state()).done,true,'两帧间快速甩笔也能斩锁');
  await tick(20); await shot('02-break');
  await tick(165);
  await shot('03-seal');
  assert.equal((await state()).scene,'seal');
  await stroke(ring(155,470,85));
  assert.equal((await state()).done,false);
  assert.equal((await state()).bullets,11);
  await stroke(ring(450,610),true);
  await tick(2);
  assert.equal((await state()).ready,true);
  assert.equal((await state()).done,false);
  await page.mouse.up();
  await tick(5);
  assert.equal((await state()).bullets,0);
  assert.equal((await state()).sealed,11);
  await tick(120);await shot('04-bridge');
  assert.equal((await state()).scene,'bridge');
  await stroke([[235,760],[440,730]]);
  assert.equal((await state()).attempts,1);
  assert.equal((await state()).ink,1);
  await shot('05-retry');
  await tick(205);
  await stroke([[665,760],[500,700]],true);
  await tick(2); await shot('06-drag');
  await pointer(340,712);await pointer(235,760);
  await tick(2);await shot('07-release');
  assert.equal((await state()).ready,true);
  await page.mouse.up();
  const before=await state();
  assert.ok(before.done && before.reverse && before.points>10 && before.minY<718);
  await tick(38);await shot('08-build');
  await tick(185);await shot('09-cross');
  await tick(170);await shot('10-safe');
  assert.equal((await state()).bombs,before.bombs+1);
  assert.equal((await state()).successes,3);
  await tick(240); assert.equal((await state()).phase,'growth');

  await page.setViewport({width:1024,height:768});
  await startAt(1,'BRIDGE');
  await move('ArrowLeft',31);await move('ArrowUp',42);
  await shot('11-small');
  await stroke([[235,760],[400,700]],true);
  await page.keyboard.press('Escape');await tick(2);await page.mouse.up();
  assert.equal((await state()).phase,'paused');
  await page.evaluate(()=>window.__game.onResume());await tick(2);
  assert.equal((await state()).active,false);
  assert.equal((await state()).attempts,0);
  await page.keyboard.down('c');await tick(2);await page.keyboard.down('ArrowRight');await tick(62);
  await page.keyboard.up('ArrowRight');await page.keyboard.up('c');await tick(2);
  const keyboard=await state();
  assert.ok(keyboard.done && !keyboard.reverse && !keyboard.assisted,'键盘横向渡桥');
  await tick(200);await shot('12-keyboard');

  // 从斩封桥练习入口开始，纯键盘连续解锁和封弹。
  await startAt(1,'BRUSH');
  await page.keyboard.down('z');await tick(720);await page.keyboard.up('z');
  await page.keyboard.down('c');await tick(2);
  await move('ArrowUp',80);
  await page.keyboard.up('c');await tick(2);
  assert.equal((await state()).done,true);
  await tick(155);
  assert.equal((await state()).scene,'seal');
  await page.keyboard.down('c');await tick(2);
  for (const [dir,n] of [['Right',20],['Down',40],['Left',40],['Up',40],['Right',20]]) {
    await move('Arrow'+dir,n);
  }
  await page.keyboard.up('c');await tick(2);
  assert.equal((await state()).sealed,11);
  await tick(100);
  assert.equal((await state()).scene,'bridge');
  const stock=(await state()).bombs;
  await move('x',2);await tick(610);
  assert.equal((await state()).done,false,'求助入口出现前的按键不能提前代笔');
  await move('x',2);await tick(390);
  const help=await state();
  assert.ok(help.assisted && help.done && help.successes===2);
  assert.equal(help.bombs,stock,'代笔既不消耗泼墨，也不能拿到亲自搭桥的补给');

  for(const [chapter,checkpoint,bossPhase] of [[1,'SPARROW',6],[2,'MIRAGE',6],[3,'PENG',3]]) {
    await startAt(chapter,checkpoint,bossPhase);
    await page.evaluate(()=>{
      for(let i=0;i<2400 && !window.__game.world.trial;i++)tick();
      tick(30);
    });
    await shot('13-'+checkpoint);
    const core=await state();
    assert.equal(core.scene,'boss');
    await page.keyboard.down('z');await page.keyboard.down('c');await tick(3);await page.keyboard.up('c');await tick(300);
    await page.keyboard.up('z');
    assert.equal((await state()).done,false);
    await tick(700);
    assert.equal((await state()).failures,1);
    assert.equal((await state()).scene,'boss');
    await stroke(ring(core.x,core.y));
    assert.equal((await state()).done,true);
    await tick(120);
    assert.equal((await state()).scene,undefined);
    assert.equal((await state()).sealed,core.sealed+1,'终章封住免疫伤害的核心，也应恰好计一次封印');
  }
  // 两帧之间划过缆绳也应救出真船。引雷必须进线、撤出、雷击。
  await startAt(2,'W07');await tick(69);
  await shot('14-boat');
  await stroke([[260,620],[260,740]]);
  await tick(10);
  assert.equal(await page.evaluate(()=>window.__game.world.enemies.find(e=>e.def.sprite==='s2_rescueboat')?.vy),315);
  assert.equal((await state()).rescued,1);
  await shot('15-cast-off');
  await startAt(3,'W11');await tick(69);
  await shot('16-lightning');
  await page.keyboard.down('ArrowRight');await tick(20);
  assert.equal(await page.evaluate(()=>window.__game.world.enemies.find(e=>e.def.sprite==='s3_pillar')?.data.weakWeapon),'blue');
  await tick(9);await page.keyboard.up('ArrowRight');
  assert.equal(await page.evaluate(()=>window.__game.world.enemies.find(e=>e.def.sprite==='s3_pillar')?.data.weakWeapon),'red');
  await shot('17-charged');
  await page.keyboard.down('ArrowLeft');await tick(25);await page.keyboard.up('ArrowLeft');
  await page.evaluate(()=>{
    const w=window.__game.world;
    for(let i=0;i<140 && w.enemies.some(e=>e.def.sprite==='s3_pillar' && !e.dead);i++) tick();
  });
  assert.ok(await page.evaluate(()=>window.__game.world.items.list.some(i=>i.kind==='ink')));
  assert.equal((await state()).rescued,1);
  await shot('18-discharged');
  assert.deepEqual(errors,[]);
  console.log('斩锁、圈弹、断桥、求助、键鼠、暂停、三首领重试、救舟、引雷通过');
} finally {
  await browser.close();
}

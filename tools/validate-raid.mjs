// 真实鼠标和键盘触发救援，固定 60 Hz 步进。开场沿用默认连射，隔离反击伤害时单独关掉。
import puppeteer from 'puppeteer-core';
import assert from 'node:assert/strict';
import { mkdirSync } from 'node:fs';

const out = process.argv[3] === '--no-shots' ? null : process.argv[3] ?? '.shots/raid';
if (out) mkdirSync(out, { recursive: true });
const browser = await puppeteer.launch({
  executablePath: process.env.CHROME_PATH ?? '/usr/bin/google-chrome', headless:true, pipe:true,
  args:['--use-angle=swiftshader','--enable-unsafe-swiftshader','--ignore-gpu-blocklist'],
});
try {
  const page = await browser.newPage(), errors = [];
  page.on('pageerror', e => errors.push(e.message));
  page.on('console', m => { if (m.type()==='error' || /INVALID_OPERATION|INVALID_FRAMEBUFFER/.test(m.text())) errors.push(m.text()); });
  await page.setViewport({width:1440,height:900});
  await page.goto(new URL('?stage=1&diff=normal',process.argv[2] ?? 'http://127.0.0.1:5173/').href);
  await page.waitForFunction(() => window.__game?.state === 'playing', {timeout:60000});
  await page.evaluate(async () => {
    const requestFrame = window.requestAnimationFrame.bind(window);
    window.nextFrame = () => new Promise(resolve => requestFrame(resolve));
    const frame = window.nextFrame();
    window.requestAnimationFrame = () => 0;
    await frame;
    await document.fonts.ready;
    const g = window.__game;
    window.tick = (frames=1) => {
      for(let i=0;i<frames;i++){g.input.poll();g.update(1/60);}
    };
    window.start = () => {
      g.toTitle(); g.onStart();
      for (let i=0;i<650 && !g.world.bridge;i++) tick();
    };
    start();
  });
  const tick = n => page.evaluate(n=>window.tick(n),n);
  const go = t => page.evaluate(t=>{
    const w=window.__game.world;
    for(let i=0;i<2700 && w.bridge && w.bridge.time<t;i++)tick();
  },t);
  // 读取实际画到题签上的文字，避免只验证墙在场、遗漏松手后仍在催玩家重画的问题。
  const hint = () => page.evaluate(() => {
    const g = window.__game;
    const ctx = document.getElementById('ink-guide').getContext('2d');
    const fill = ctx.fillText;
    // 纠错在第一行，求助和撤离倒数另起一行。两行都要真实绘出并分别校验。
    const lines = [];
    ctx.fillText = (s,x,y,...args) => {
      if (x === 450 && y >= 866) lines.push(s);
      fill.call(ctx,s,x,y,...args);
    };
    try { g.inkGuide.render(g.world, true); } finally { ctx.fillText = fill; }
    return lines.join('\n');
  });
  const state = () => page.evaluate(()=>{
    const g=window.__game, w=g.world, b=w.bridge;
    return {phase:g.state, t:b?.time.toFixed(2), training:!!w.trial, hp:b?.beast.hp.toFixed(1),
      lost:b?.retreat.filter(Boolean).length, saved:w.rescued, ink:w.player.ink.toFixed(2), lives:w.player.lives,
      returned:w.riposte.count, rush:w.riposte.rush, built:b?.plan.resolved>=0, reverse:b?.plan.reverse,
      returning:b?.returning, exposed:b?.exposed,
      target:b?.attack?.worker, x:w.player.x, y:w.player.y};
  });
  const shot = async (name, layout = false) => {
    if (!out && !layout) return;
    // 等视口切换触发的 resize 完成。否则画布可能在提交场景后、截图之前被清空。
    await page.evaluate(async()=>{
      await window.nextFrame();
      window.__game.render();
      await window.nextFrame();
    });
    if (out) await page.screenshot({path:out+'/'+name+'.png'});
    console.log(name,JSON.stringify(await state()));
  };
  const draw = async pts => {
    const r=await page.evaluate(()=>window.__game.r.playCss);
    for(const [i,[x,y]] of pts.entries()) {
      await page.mouse.move(r.x+x*r.w/900, r.y+y*r.h/1200);
      if(!i) await page.mouse.down();
    }
    await page.mouse.up();
  };
  const move = async (x,y) => {
    const r=await page.evaluate(()=>window.__game.r.playCss);
    await page.mouse.move(r.x+x*r.w/900, r.y+y*r.h/1200);
  };
  assert.equal((await state()).training,false);
  await page.keyboard.down('z');
  await go(1.6); await shot('01-raid', true); // 首次绘制创建提示层
  const bridge = async () => {
    await draw([[230,760],[385,757]]);
    assert.equal((await state()).built,false,'半笔不能建桥');
    await draw([[675,760],[525,718],[405,697],[222,760]]);
  };
  await bridge();
  assert.equal((await state()).reverse,true);
  await go(3.45); await shot('02-warning');
  await go(4.9); await shot('03-fireball');
  await page.evaluate(()=>{ window.firingPaw=__game.world.bridge.attack.source; });
  await draw([[72,550],[830,550]]);
  await go(5.25); await shot('03b-rebound');
  assert.equal((await state()).returning,true,'原火球必须沿弧线飞回去');
  assert.equal(await page.evaluate(()=>firingPaw.dead),false,'回敬尚未命中');
  await go(5.8); await shot('04-wall');
  assert.equal(await page.evaluate(()=>firingPaw.dead),true,'必须击破发射火球的那只爪');
  assert.equal((await state()).saved,0,'到岸以前不计分');
  assert.match(await hint(),/等.*红线/,'断爪后不能催玩家圈即将被旧墙接住的紫弹');
  await go(6.6);
  assert.match(await hint(),/横划红线/,'第一球的旧墙来不及挡第二球');
  await move(788,520); await page.mouse.down();
  await move(190,520);
  assert.match(await hint(),/松手/,'反向划过也能提示松手');
  await page.mouse.up();
  assert.match(await hint(),/已就位/,'蓄力时落笔应立即确认墨墙');
  await tick(10);
  assert.equal(await page.evaluate(()=>__game.world.bridge.attack?.ward),'shield','留墙后桥工应撑伞');
  await shot('04b-ready');
  await go(7.5); assert.match(await hint(),/已就位/);
  await go(7.95); assert.match(await hint(),/已就位/,'发射过渡不应重复提示横划');
  await go(8.75); await shot('05-return');
  assert.equal((await state()).returning,true,'第二发火球应飞回兽口');
  await go(9.4);
  assert.equal((await state()).exposed,true,'火球击中兽口后应破甲');
  assert.match(await hint(),/破甲/,'不再有火球时应立即指向已暴露的兽口');
  await draw([[330,635],[865,635]]);
  await go(12.6); await shot('06-safe');
  await go(15);
  const guarded = await state();
  await page.keyboard.up('z');
  console.log('guarded',guarded);
  assert.equal(guarded.phase,'growth');
  assert.equal(guarded.saved,3);
  assert.ok(guarded.returned>=12);
  // 退场动画期间上一张面板仍在 DOM 里，操作只针对当前面板。
  const active = '.scr.on:not([aria-hidden="true"]) ';
  const retryBridge = active + '[data-action="retry-bridge"]';
  const outcome = () => page.$eval(active + '.rest-title', el=>el.textContent);
  assert.match(await outcome(),/3 \/ 3.*三人平安过桥.*三根供墨桩/);
  assert.equal(await page.$(retryBridge),null,'全员上岸后不再推荐重来');
  await page.evaluate(()=>start());
  await page.keyboard.down('z');
  await go(1.6); await bridge();
  await go(10.6); await shot('07-retreat');
  await go(10.95);
  assert.match(await hint(),/圈住紫弹/,'最后一轮火球结束后还有成簇的扇弹可圈');
  await go(12.26);
  assert.match(await hint(),/圈住紫弹/,'不能只闪现半秒就换目标');
  await go(15); await page.keyboard.up('z');
  const unguarded = await state();
  console.log('unguarded',unguarded);
  // 拱桥那一笔自身也是墨墙，会挡住几枚紫弹。后续横划才足以护住整队。
  assert.ok(unguarded.saved < guarded.saved && unguarded.returned>0 && unguarded.returned<12);
  assert.equal(unguarded.lives,guarded.lives);
  assert.match(await outcome(),/1 \/ 3.*还有两人等你.*一根供墨桩/);
  await shot('07b-one-home');
  // 看提示的时间不该改变桥工命运，桥没通时自动连射也不该提前杀死吞桥兽。
  for (const delay of [1.4, 3.6, 5.5, 12]) {
    await page.evaluate(()=>start());
    const hp = (await state()).hp;
    await go(delay);
    const waiting = await state();
    assert.equal(waiting.target,undefined);
    assert.equal(waiting.lost,0);
    assert.equal(waiting.hp,hp);
    assert.equal(waiting.built,false);
    if (delay===5.5) await shot('late-read');
    await draw([[235,760],[665,760]]);
    await go(delay + .98);
    assert.equal((await state()).target,undefined,'第一位桥工上桥前不应出现火球预警');
    await go(delay + 1.65);
    assert.equal((await state()).target,0);
    await go(delay + 13.5);
    const result = await state();
    assert.equal(result.saved,unguarded.saved,'搭桥快慢不应改变只搭不挡的结果');
    assert.equal(result.lives,unguarded.lives);
    console.log('读完提示再起笔', delay, result.saved, result.lives);
  }
  // 竖屏、全键盘。低难度下看见预警立刻落笔，墙也要等得到火球。
  await page.setViewport({width:900,height:1200});
  await page.evaluate(()=>{ window.__game.world.setDifficulty('easy'); start(); });
  const fly = async (code,n) => {
    await page.keyboard.down(code); await tick(n);
    await page.keyboard.up(code); await tick(1);
  };
  await fly('ArrowUp',41); await fly('ArrowLeft',31);
  await page.keyboard.down('c'); await tick(1); await fly('ArrowRight',62);
  await page.keyboard.up('c'); await tick(2);
  assert.equal((await state()).built,true,'方向键应能从左至右搭桥');
  await go(3.55); await shot('08-keyboard', true); // 横竖屏切换后同步指针坐标
  const [x,y]=await page.evaluate(()=>{
    const a=window.__game.world.bridge.firePath;
    return [(a.x0+a.x)/2,(a.y0+a.y)/2];
  });
  await move(x-24,y); await page.mouse.down(); await move(x+24,y);
  assert.match(await hint(),/再往前划/,'划得太短应提示继续运笔');
  await page.mouse.up();
  assert.match(await hint(),/横划红线/,'短笔不成墙');
  await draw([[x-140,y],[x+140,y]]);
  assert.match(await hint(),/已就位/,'简单难度按箭头位置提前留墙也应立即确认');
  await go(7.15); assert.equal((await state()).lost,0,'按箭头位置提前留墙也能救人');

  // 单独圈住扇弹，确认金色追击直接打入口心。泼墨清火球只解围，不能凭空触发回敬。
  await page.evaluate(()=>{
    const w=__game.world;
    w.setDifficulty('normal'); w.player.autoFire=false; start();
  });
  await go(1.35);
  await draw([[230,760],[665,760]]);
  await go(3.15);
  const [fx,fy,base]=await page.evaluate(()=>{
    const w=__game.world, beast=w.bridge.beast;
    const fan=w.bullets.list.filter(b=>!b.dead && b.data.bridgeFan===beast.id);
    const center=fan[Math.floor(fan.length/2)];
    return [center.x,center.y,beast.hp];
  });
  await draw(Array.from({length:33},(_,i)=>[fx+107*Math.cos(i*Math.PI/16),fy+107*Math.sin(i*Math.PI/16)]));
  await go(3.8); await shot('08b-core');
  assert.equal((await state()).exposed,true);
  assert.ok(base-Number((await state()).hp)>=26,'圈住扇弹应击中兽口');
  await go(4.9);
  assert.equal(await page.evaluate(()=>!!__game.world.bridge.attack?.track),true);
  const count=(await state()).returned;
  await page.keyboard.down('x'); await tick(2); await page.keyboard.up('x');
  assert.equal((await state()).target,undefined,'泼墨应清除火球');
  assert.equal((await state()).returning,false);
  assert.equal((await state()).returned,count,'泼墨不能计为墨墙反击');

  // 收笔和按住不放是两个结果。真拖画接火，球能在湿墨上停一拍，其余战斗时钟照走。
  for(const release of [true,false]) {
    await page.evaluate(()=>{
      const w=__game.world;
      w.setDifficulty('normal'); start(); w.player.autoFire=false;
    });
    await go(1.35);
    await move(235,760); await page.mouse.down(); await move(490,710); await tick(6);
    assert.equal((await state()).built,false,'悬梯跟手，松手前不成桥');
    if(release) await shot('09-draft');
    await move(665,760); await page.mouse.up();
    await go(4.5);
    const y=await page.evaluate(()=>{
      const a=__game.world.bridge.firePath;
      return a.y0+(a.y-a.y0)*.22;
    });
    await move(82,y); await page.mouse.down(); await move(812,y);
    await tick(5);
    assert.equal(await page.evaluate(()=>__game.world.bridge.attack?.ward),'aim','划过弹道，先支起伞骨');
    assert.match(await hint(),/按住接球.*松手留墙/,'交点有效就要提示两种选择');
    if(release) await shot('09a-aim');
    const catchAt=await page.evaluate(()=>{
      const b=__game.world.bridge;
      for(let i=0;i<250&&b.attack&&b.attack.ward!=='caught';i++) tick();
      if(b.attack?.ward==='caught') return [b.firePath.x0,b.firePath.y0,b.time];
    });
    assert.ok(catchAt,'球到笔尖时出现收笔窗口');
    assert.match(await hint(),/接住了.*松手反击/,'球已停在墨线上时应提示主动反击');
    await tick(14);
    const held=await page.evaluate(()=>{
      const p=__game.world.bridge.firePath;
      return [p.x0,p.y0];
    });
    assert.ok(Math.hypot(held[0]-catchAt[0],held[1]-catchAt[1])<.01,'湿墨应兜住火球');
    if(release) {
      await shot('09b-caught');
      await page.mouse.up();
      assert.ok(await page.evaluate(()=>__game.world.bridge.returningWithWings),'趁热提笔才会展翼');
      assert.match(await hint(),/展翼反击/);
      await tick(21); await shot('09c-wings');
    } else {
      await go(catchAt[2]+.34);
      assert.ok(await page.evaluate(y=>__game.world.bridge.firePath?.y0>y,catchAt[1]),'超时后火球继续落向桥工');
      assert.equal((await state()).returning,false,'一直按住不能自动回击');
      assert.doesNotMatch(await hint(),/按住接球|松手反击/,'错过后不能再诱导玩家等同一颗球');
      await page.mouse.up();
      assert.equal(await page.evaluate(()=>__game.world.bridge.returningWithWings),false,'迟到的普通拦截不展翼');
    }
  }

  // 静止目标隔离斩、封、护身和返墨，防止重复结算、穿透硬弹和跨关残留。
  await page.evaluate(()=>{
    const w=window.__game.world;
    w.setDifficulty('normal');
    window.setup=()=>{
      w.resetStage(); w.player.reset(true); w.player.autoFire=false; w.player.ink=1;
      w.companions.setTestSelection([]);
      window.dummy=w.spawn({sprite:'b_devourer',hp:2000,noCollide:true},450,260);
      window.baseHp=dummy.hp;
      w.shoot(450,660,0,0);
      w.shoot(450,660,0,0,{hard:true});
    };
    setup();
  });
  const damage = async () => {
    await tick(45);
    return page.evaluate(()=>{
      const w=window.__game.world;
      return [baseHp-dummy.hp,w.riposte.count,w.bullets.list.filter(b=>b.hard&&!b.dead).length];
    });
  };
  await draw([[280,660],[610,660]]);
  assert.deepEqual(await damage(),[13,1,1]);
  await page.evaluate(()=>setup());
  await draw(Array.from({length:33},(_,i)=>[450+110*Math.sin(i*Math.PI/16),660+110*Math.cos(i*Math.PI/16)]));
  assert.deepEqual(await damage(),[26,1,1]);
  await page.evaluate(()=>setup());
  // 圈心偏移 24 像素。弹心位于小圈内，笔锋也擦到了同一发弹。
  await draw(Array.from({length:17},(_,i)=>[474+36*Math.sin(i*Math.PI/8),660+36*Math.cos(i*Math.PI/8)]));
  assert.deepEqual(await damage(),[26,1,1],'小圈封弹不能降格成普通横斩，也不能伤到硬弹');
  assert.equal(await page.evaluate(()=>__game.world.brush.sealed),1);
  await page.evaluate(()=>{
    const w=window.__game.world;
    for(let i=0;i<6;i++) w.shoot(w.player.x+i*5,w.player.y-86,0,0);
  });
  assert.equal(await page.evaluate(()=>__game.world.hud(60).guardInRange),true);
  await fly('ArrowUp',4); await fly('ArrowRight',4);
  await page.keyboard.press('e'); await tick(1);
  assert.equal(await page.evaluate(()=>__game.world.moves.lastId),'guard','闪避方向匹配突进时 E 仍护身');
  const rush=await state();
  assert.equal(rush.returned,7);
  assert.equal(rush.ink,'1.00');
  assert.ok(rush.rush>4.9,'近身拦截六枚触发返墨');
  await tick(330);
  assert.equal((await state()).rush,0);
  await page.evaluate(()=>setup());
  assert.equal((await state()).returned,0);
  assert.equal(await page.evaluate(()=>window.__game.world.riposte.charge),0);

  const pad=await page.evaluate(()=>{
    const g=window.__game,w=g.world;
    const buttons=Array.from({length:16},(_,i)=>({value:i===10?1:0,pressed:i===10}));
    w.shoot(w.player.x,w.player.y-86,0,0);
    Object.defineProperty(navigator,'getGamepads',{configurable:true,value:()=>[{connected:true,buttons,axes:[0,0]}]});
    const before=w.moves.total;
    tick();
    delete navigator.getGamepads;
    return [w.moves.lastId,w.moves.total-before,w.moves.hud.moves[0].cooldown];
  });
  assert.deepEqual(pad.slice(0,2),['guard',1],'模拟 L3 应单独护身');
  assert.ok(Math.abs(pad[2]-6)<1e-6,'护身冷却六秒');

  await page.evaluate(()=>{
    const g=window.__game;
    g.toTitle(); g.onStart();
    for(let i=0;i<600 && g.world.t<4.57;i++)tick();
  });
  await page.keyboard.press('x');
  assert.equal(await page.evaluate(()=>{
    tick();
    const w=__game.world, active=w.player.bombT>0;
    for(let i=0;i<80&&!w.bridge;i++)tick();
    return active && !!w.bridge && w.player.bombT===0;
  }),true,'开场泼墨不能延迟搭桥');
  await draw([[235,760],[665,760]]);
  assert.equal((await state()).built,true,'断桥出现当帧可以落笔');

  // 求助必须主动按键。全程不画时撤离，不能自动画桥或计为获救。
  await page.evaluate(()=>{
    const g=window.__game;
    g.toTitle(); g.onTestStart({chapter:1,checkpoint:'RAID',god:false,passives:[],companions:[]}); tick();
  });
  await go(30.5);
  assert.equal((await state()).built,false);
  assert.equal((await state()).lost,3);
  assert.equal((await state()).saved,0);
  await go(45);
  assert.equal((await state()).phase,'growth');
  assert.equal((await state()).saved,0);
  assert.match(await outcome(),/0 \/ 3.*退回左岸/);
  await page.click(retryBridge);
  await tick(3);
  assert.equal(await page.evaluate(()=>__game.testRun?.checkpoint),'RAID','演武重试不可进入主线');
  assert.equal((await state()).phase,'playing');
  assert.ok(await page.evaluate(()=>__game.world.bridge?.waiting));
  await page.evaluate(()=>start());
  await go(15);
  await draw([[423,389],[427,390]]);
  const correction=await hint();
  assert.match(correction,/一盏灯/,'误点空白仍给出重画提示');
  assert.match(correction,/X.*搭桥.*1 秒后撤离/,'重画提示下仍应显示求助与原倒数');
  assert.ok(await page.evaluate(()=>__game.world.bridge.withdrawIn<=1.01),'误点空白不能拖长静候');
  await shot('08c-blank');
  await go(16.1);
  assert.equal((await state()).lost,3,'误点空白后仍按时撤离');
  await go(22);
  assert.equal((await state()).phase,'growth');
  assert.match(await outcome(),/0 \/ 3.*退回左岸/);
  await shot('08c-retry');
  assert.equal((await page.$eval(retryBridge,el=>el.textContent)).trim(),'从开场重试');
  await page.click(retryBridge);
  assert.deepEqual(await page.evaluate(()=>{
    const g=__game,w=g.world;
    return [g.state, w.stageIndex,w.score, w.rescued,w.progression.pendingChoices,w.progression.offers.length,w.testOptions];
  }),['playing',1,0,0,0,0,null],'重开不能继承空过的第一张牌或已取得分数');
  await tick(440);
  assert.ok(await page.evaluate(()=>__game.world.bridge?.waiting),'重开后再次进入护桥');
  await draw([[421,389],[530,391]]);
  assert.ok(await page.evaluate(()=>__game.world.bridge.withdrawIn>29),'实际拖笔但没碰到灯也可重试');
  await tick(70);
  await draw([[423,389],[427,390]]);
  assert.ok(await page.evaluate(()=>__game.world.bridge.withdrawIn<29),'空点不能刷新已有的重试时间');
  await page.evaluate(()=>start());
  await go(1.4);
  const stock=()=>page.evaluate(()=>__game.world.player.bombs);
  const bombs=await stock();
  await page.keyboard.press('x');await tick(2);
  assert.equal((await state()).built,false,'不能在求助出现前接桥');
  assert.equal(await stock(),bombs);
  await draw([[235,760],[246,760]]);
  assert.equal(await page.evaluate(()=>__game.world.bridge.plan.attempts),1,'只点一下灯也应反馈');
  assert.ok(await page.evaluate(()=>__game.world.bridge.withdrawIn>29),'触灯后留足重试时间');
  await draw([[235,760],[381,760]]);
  assert.deepEqual(await page.evaluate(()=>{
    const w=__game.world;
    return [w.bridge.plan.canAssist, w.riposte.walls.length, w.player.ink];
  }),[true,0,1],'失手重画不留下假墙也不扣墨');
  await shot('assist');
  await page.keyboard.press('x');await tick(12);
  assert.equal((await state()).built,true,'两次失手后可以求助');
  assert.equal(await stock(),bombs,'求助不得消耗泼墨');
  assert.equal((await state()).saved,0,'代画桥不直接算作获救');
  console.log('键盘搭桥、预警拦截、斩封伤害、硬弹、近身护身、返墨、代笔均通过');
  // 用刚才两局的真实救援数直达铜雀，不开火。只有来援的桥工能拆桩。
  await page.setViewport({width:1440,height:900});
  for (const crew of [0, unguarded.saved, guarded.saved]) {
    await page.evaluate(crew => {
      const g=window.__game,w=g.world;
      g.toTitle();
      g.onTestStart({chapter:1,checkpoint:'SPARROW',bossPhase:2,passives:[],companions:[]});
      w.recordRescue(crew);
      for (let i=0;i<800 && !w.enemies.some(e=>e.data.weakLabel==='供墨桩');i++) tick();
      tick(38);
    },crew);
    if(crew===3) {
      if (out) await new Promise(resolve=>setTimeout(resolve,850)); // 等工头说完，保持战场逻辑定格
      await shot('09-support');
    }
    await tick(104);
    const support=await page.evaluate(()=>{
      const w=window.__game.world;
      return {hp:w.bossE.hpFrac,pillars:w.liveEnemies().filter(e=>e.data.weakLabel==='供墨桩').length};
    });
    assert.equal(support.pillars,3-crew);
    assert.ok(Math.abs(support.hp-(1-.17*crew))<1e-6);
    console.log('铜雀回援',crew,support);
  }
  // 笔尖上限走现实时间，球走战斗时间。中段接住时已接近收笔上限，不能替玩家自动反击。
  const timing = await page.evaluate(() => {
    const g = window.__game, w = g.world, p = w.player, results = [];
    for (const hz of [30, 60, 120]) for (const depth of [.22, .5, .9]) {
      const step = () => { p.invuln = 1; g.input.poll(); g.update(1 / hz); };
      const until = test => {
        for (let i = 0; i < 15 * hz; i++) { if (test()) return; step(); }
        throw Error('接球时序超时 ' + hz + ' / ' + depth);
      };
      w.setDifficulty('normal');
      g.toTitle(); g.onStart(); p.autoFire = false;
      until(() => w.bridge && w.bridge.time >= 1.35);
      const b = w.bridge;
      w.brush.pointerDown(1, 235, 760);
      w.brush.pointerMove(1, 490, 710);
      for (let i = 0; i < hz * .1; i++) step();
      w.brush.pointerMove(1, 665, 760, true);
      until(() => b.attack?.track && b.firePath);
      for (let i = 0; i < hz * .28; i++) step();
      const path = b.firePath, y = path.y0 + (path.y - path.y0) * depth;
      w.brush.pointerDown(1, 72, y);
      w.brush.pointerMove(1, 835, y);
      const line = w.riposte.previewWall(w.brush.pts, path);
      const offered = !!(line?.ready && b.canCatch(path, line.u));
      until(() => !b.attack || b.attack.ward === 'caught');
      let held = 0;
      while (b.attack?.ward === 'caught' && held < 2 * hz) { step(); held++; }
      results.push({hz, depth, offered, seconds: held / hz, wings: b.returningWithWings});
      w.brush.cancelPointer(1);
    }
    return results;
  });
  for (const {hz,depth,offered,seconds,wings} of timing) {
    assert.equal(offered, depth < .9, '接球预告 ' + hz + ' / ' + depth);
    assert.ok(offered ? seconds > .85 && seconds < 1.05 : seconds === 0, '实战收笔时间 ' + hz + ' / ' + depth);
    assert.equal(wings, false, '按住不放不能自动展翼');
  }
  assert.deepEqual(errors,[]);
} finally { await browser.close(); }

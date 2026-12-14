// 真实敌弹擦身和按键边沿。不要靠设置充能数验证投射、换色、重置与保留。
import assert from 'node:assert/strict';
import {runnerImport} from 'vite';
import {prepareRecording, recordingBrowser} from './record-game.mjs';

await checkWarnings();
if (process.argv.includes('--world-only')) process.exit(0);

const browser = await recordingBrowser();
try {
  const page = await browser.newPage();
  const errors = await prepareRecording(page, process.argv[2] ?? 'http://127.0.0.1:5173/',
    {width:1440,height:900},{seed:1745,dry:true});
  const result = await page.evaluate(() => {
    const g = window.__game, w = g.world, p = w.player, art = w.grazeBurst;
    const {tick,key} = window.recorder;
    const step = n=>{for(let i=0;i<n;i++) tick();};
    const focus = down=>{ key('ShiftLeft',down); tick(); };
    const check = (ok,label)=>{ if(!ok) throw Error(label+' '+[g.state,w.graze,art.feathers,p.focus,w.t]); };
    g.onTestStart({chapter:1,checkpoint:'W07',bossPhase:1,god:false,fullInk:false,fullBombs:false,
      brushPower:1,bombLevel:1,companions:[],passives:[]});
    const reset = () => {
      w.resetStage();
      w.newGame();
      w.companions.setTestSelection([]);
      Object.assign(p,{x:450,y:970,autoFire:false,invuln:0,entering:0});
      check(!art.feathers&&!art.ready,'新一场留着旧羽');
    };
    const tank = (x,y,shield=false) => w.spawn({sprite:'e_chariot',hp:200,noCollide:true,invulnerable:shield},x,y);
    const pass = (x,y,hard=false)=>w.bullets.spawn(x,y,Math.PI/2,3,{color:'cyan',shape:'rice',hard});
    function load() {
      focus(true);
      pass(470,965); step(8);
      check(w.graze===1 && art.feathers===1,'同一枚重复擦弹');
      pass(430,970); pass(472,974); step(3);
      check(w.graze===3 && art.feathers===3 && p.focus,'持续集中时偷放回锋');
      focus(false);
    }
    const trials=[];
    for(const [i,color] of ['red','blue','purple'].entries()) {
      reset();
      const targets = color==='red' ? [tank(450,510),tank(294,510),tank(606,510)]
        : color==='blue' ? [tank(450,710),tank(450,539),tank(450,355,true),tank(450,160)]
        : [tank(450,690),tank(610,634),tank(728,442),tank(540,329),tank(302,371)];
      load();
      key('Digit'+(i+1),true); tick(); key('Digit'+(i+1),false); tick();
      check(art.ready&&p.weapon===color,'换色丢失蓄力');
      const label=w.hud(60);
      check(label.grazeReady && !label.focusing && label.feathers===3,'满羽提示不匹配');
      const live=pass(450,836), hard=pass(451,829,true);
      focus(true);
      check(!art.feathers&&!art.ready,'新按集中未发射');
      step(48);
      focus(false);
      const hits=targets.map(e=>Math.round((e.maxHp-e.hp)*100)/100);
      check(w.bullets.list.includes(hard),'清掉硬弹');
      check(w.bullets.list.includes(live)===(color==='purple'),'消弹范围错误');
      check(p.bombs===p.startBombs && p.lives===p.startLives,'误扣泼墨或生命');
      trials.push({color,hits});
    }

    reset();
    load();
    focus(true); focus(false);
    check(art.feathers===3&&!art.ready,'空场消耗金羽');
    const n=tank(450,550);
    w.challengeState={action:'focus',duration:2,remaining:2,elapsed:0,result:null};
    focus(true); focus(false);
    check(art.feathers===3 && n.hp===n.maxHp,'按集中反制误放回锋');
    w.challengeState=null;
    key('KeyC',true); focus(true);
    check(w.brush.active && art.feathers===3,'同时执笔和集中误耗金羽');
    key('KeyC',false); focus(false);
    w.resetStage();
    check(!art.feathers,'切幕没收掉蓄力');
    return trials;
  });
  assert.deepEqual(result.map(r=>r.hits),[[30,30,30],[46,46,0,0],[32,25,25,25,0]]);
  assert.deepEqual(errors,[]);
  console.log(JSON.stringify(result));
} finally {
  await browser.close();
}

// node tools/validate-graze.mjs --world-only。逐帧走正式关卡、手绘收笔和碰撞，隔离绘制和声音。
async function checkWarnings() {
  globalThis.WebGL2RenderingContext = {};
  globalThis.matchMedia = () => ({matches:false});
  const entry = 'grazeWarnings';
  const {module:{World,ALL_SPRITES,STAGE1,Pagoda,skyEncounter,STAGE3_ENCOUNTERS}} = await runnerImport(entry,{
    configFile:false, plugins:[{
      name:entry, resolveId:id=>id===entry ? entry : null,
      load:id=>id===entry ? `
        export {World} from '/src/game/world.ts';
        export {ALL_SPRITES} from '/src/art/index.ts';
        export {STAGE1} from '/src/stages/stage1.ts';
        export {Pagoda} from '/src/stages/stage2_boss.ts';
        export {skyEncounter,STAGE3_ENCOUNTERS} from '/src/stages/stage3.ts';
      ` : null,
    }],
  });
  const sprites = new Map(ALL_SPRITES.map(s=>[s.id,s]));
  const quiet = new Proxy({}, {get:()=>()=>{}});
  const renderer = new Proxy({
    atlas:{get:id=>({id,radius:0,anchors:{},...sprites.get(id),frames:[{}],maskR:0})},
    bgParams:Array.from({length:4},()=>[0,0,0,0]), post:{shake:[0,0],waves:[]},
  }, {get:(o,k)=>o[k]??quiet});
  const input = {device:'keyboard',axisX:0,axisY:0,down:()=>false,pressed:()=>false,consume:()=>{},weaponPick:()=>null};
  const w = new World(renderer,quiet,quiet,input), p = w.player;
  w.setDifficulty('normal');
  function start(stage,x,y) {
    w.stageIndex = stage;
    w.newGame();
    w.resetStage();
    w.companions.setTestSelection([]);
    Object.assign(p,{x,y,autoFire:false,invuln:0,entering:0,bombs:0});
  }
  function step(n=1,x=0,y=0) {
    input.axisX=x; input.axisY=y;
    while(n-- > 0) w.tick(1/60);
  }
  function until(test,n=240) {
    while(!test() && n-- > 0) step();
    assert.ok(test(), '未到达 '+test);
  }
  function safe(label) {
    const hud=w.hud(60);
    assert.ok(p.alive && !p.deathbombT && !w.graze && !hud.feathers && !hud.guardInRange && !hud.guardRefund,label);
  }
  function slash() {
    assert.ok(w.brush.pointerDown(1,410,950));
    for (let x=430;x<=490;x+=20) w.brush.pointerMove(1,x,950,x===490);
  }

  start(1,450,970);
  w.bullets.spawn(450,950,Math.PI/2,210,{shape:'rice',hard:true});
  step();
  safe('硬弹误给擦弹奖励或误报可反弹');
  slash();
  until(()=>!p.alive,6);
  assert.equal(w.lastImpact?.kind,'hard');

  // age 恰好等于 delay 也仍在预警。横划可清掉预警弹，起飞后同一笔才有近身反击收益。
  for (const live of [false,true]) {
    start(1,450,970);
    const target=w.spawn({sprite:'e_chariot',hp:200,noCollide:true},450,700);
    const b=w.bullets.spawn(450,950,Math.PI/2,120,{delay:.05});
    step(3);
    assert.equal(b.age,b.delay);
    safe('预警结束边界提前擦弹');
    if (live) {
      step();
      assert.equal(w.graze,1);
      assert.ok(w.hud(60).guardRefund,'起飞擦弹未提示护身返墨');
    }
    const chain=w.chain;
    slash();
    assert.ok(b.dead,'横划未清弹');
    assert.ok(w.items.list.some(it=>it.kind==='gold'),'横划消弹未化金');
    assert.deepEqual([w.riposte.count,w.riposte.charge,w.chain-chain],live?[1,2,2]:[0,0,0]);
    step(36);
    assert.equal(target.hp<target.maxHp,live,'预警和实弹的返矢伤害不符');
  }

  // 回身反击只能拦一发。更近的预警弹不能抢走拦截，导致实弹穿过。
  start(1,450,970);
  const warning=w.shoot(450,955,Math.PI/2,100,{delay:.4});
  const incoming=w.bullets.spawn(450,930,Math.PI/2,250);
  input.movePick=()=>({id:'counter',axisX:0,axisY:0});
  input.pressed=k=>k==='move';
  step();
  input.pressed=()=>false;
  assert.ok(incoming.dead && !warning.dead,'回身反击未优先拦下实弹');

  // 留白护符等到第一帧真危险才消耗，不能在预警期浪费，也不能晚于受击。
  start(1,450,970);
  w.shop.state.wardCharges=1;
  const threat=w.bullets.spawn(p.x,p.y,Math.PI/2,120,{delay:.05});
  step(3);
  assert.equal(w.shop.state.wardCharges,1,'预警提前消耗了留白护符');
  step();
  assert.ok(p.alive && p.invuln>0 && threat.dead && !w.shop.state.wardCharges,'留白护符未及时拦下贴身实弹');

  // 塔链光束亮起时，重叠的米弹仍在预警。贴住光束端点会被击中，稍往上可等米弹起飞再擦。
  function tower(y) {
    start(2,228,y);
    w.root.run(w.boss(Pagoda,450,-180,{warning:false,startPhase:1,music:false}));
    until(()=>w.bullets.list.length);
    const fan=w.bullets.list[0];
    assert.ok(fan.age<fan.delay && w.bullets.list.length>1);
    return fan;
  }
  tower(393);
  assert.equal(w.lastImpact?.kind,'laser','塔链实线光束与预警米弹的判定混淆');
  const fan=tower(377);
  until(()=>fan.age+1/60>fan.delay,30);
  safe('塔链蓄势时误给金羽');
  step();
  assert.ok(fan.age>fan.delay && w.graze>0,'塔链米弹起飞后不能擦');

  // 穿过正在旋收的磁环后停在出射线上，只有起飞后的紫珠能命中。
  start(3,450,490);
  w.root.run(skyEncounter(w,STAGE3_ENCOUNTERS[7],7));
  step(); step(26,-1); step(9); step(24,0,-1);
  const ring=w.bullets.list.filter(b=>b.age<b.delay);
  assert.ok(ring.some(b=>Math.hypot(p.x-b.x,p.y-b.y)<p.hitR+b.radius),'未穿过旋收中的紫珠');
  safe('磁环蓄势时误伤或误擦');
  until(()=>!p.alive,40);
  assert.ok(ring.some(b=>b.dead && b.age>b.delay) && w.lastImpact?.kind==='bullet','磁环发射后未命中');

  // 晓山原始起点。贴近左炮口，看到预警再横移，站定则应吃到第一发。
  for (const dodge of [false,true]) {
    start(1,450,1050);
    w.root.run(STAGE1.script(w));
    step(25,-1); step(97,0,-1);
    until(()=>w.bullets.list.length,30);
    const shot=w.bullets.list.find(b=>Math.hypot(p.x-b.x,p.y-b.y)<p.hitR+b.radius);
    assert.ok(shot && shot.age<shot.delay,'贴脸炮口没有预警');
    assert.ok(w.bullets.list.some(b=>b.x>450 && !b.delay),'远侧炮台也被延迟');
    step(6);
    safe('左炮未留出反应时间');
    step(Math.ceil((shot.delay-shot.age)*60)+2,dodge?1:0);
    assert.equal(p.alive,dodge,'左炮预警后应能横移避开，站定应中弹');
    if (!dodge) assert.equal(w.lastImpact?.kind,'bullet');
  }
}

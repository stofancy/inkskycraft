// node tools/validate-nine-patterns.mjs。单独跑阵主阶段，保留射击、圈封和擦弹，跳过绘制与像素掩模。
import assert from 'node:assert/strict';
import { runnerImport } from 'vite';

globalThis.WebGL2RenderingContext = {};
globalThis.matchMedia = () => ({ matches: false });
const name = 'ninePatterns';
const { module: { FEEL, World, ALL_SPRITES, BULLET_SHAPES, NineRun, betterRun, nineRoute, freshPlate, nineRecords, studySlot, studySeed } } = await runnerImport(name, {
  configFile: false, plugins: [{
    name, resolveId: id => id === name ? name : null,
    load: id => id !== name ? null : `
      export { BULLET_SHAPES } from '/src/gl/bullets.ts';
      export { FEEL } from '/src/core/feel.ts';
      export { World } from '/src/game/world.ts';
      export { ALL_SPRITES } from '/src/art/index.ts';
      export { NineRun, betterRun, nineRoute, freshPlate, nineRecords, studySlot, studySeed } from '/src/game/nine-run.ts';
    `,
  }],
});
const sprites = new Map(ALL_SPRITES.map(s => [s.id, s]));
const quiet = new Proxy({}, { get: () => () => {} });
const renderer = new Proxy({
  atlas: { get: id => ({ id, radius: 0, anchors: {}, ...sprites.get(id), frames: [{}], maskR: 0 }) },
  bgParams: Array.from({ length: 4 }, () => [0, 0, 0, 0]), post: { shake: [0, 0], waves: [] },
}, { get: (o, k) => o[k] ?? quiet });
console.error = (...args) => { throw args.find(a => a instanceof Error) ?? Error(args.join(' ')); };

function start(zone, sprite, seed=1745, difficulty='normal') {
  const input = { axisX: 0, axisY: 0, down: () => false, pressed: () => false, consume: () => false, weaponPick: () => null };
  const w = new World(renderer, quiet, quiet, input);
  w.setDifficulty(difficulty);
  w.newGame();
  w.resetStage();
  Object.assign(w.player, { x: 450, y: 980, entering: 0, invuln: 30, ink: 1, autoFire: false });
  const run = w.nine = new NineRun(w,seed);
  run.index = 3*zone + 2;
  w.stageIndex = zone + 1;
  w.root.run(run.duel(zone,run.route[zone].side));
  const tick = () => w.tick(1 / 60);
  function until(test) {
    const end=w.t+10;
    while (!test() && w.t<end) tick();
    assert(test(), sprite + ' ' + test);
  }
  until(() => w.bossPhaseLimit);
  const e = w.bossE;
  assert(e.phaseLock && e.def.sprite === sprite);
  // 首帧检查阶段自身的清理，不能等后续首领退场把镜像、光束一并移除。
  function cancel() {
    assert(w.fx.chargers.length > 0, sprite + ' 应在蓄力中打断');
    w.damage(e, e.hp, e.x, e.y, true, 'ink');
    const end = w.t + 3; // 比最长的落光预告多留一拍
    while (w.t < end) {
      tick();
      assert(!w.bossPhaseLimit && !w.bulletCount() && !w.lasers.length, sprite);
      assert(!e.onFeather && !e.data.tell && !e.data.cue && !e.data.charging && !e.data.hudHint && e.data.shotArmor === undefined, sprite);
      assert.equal(w.fx.chargers.length, 0, sprite + ' 取消后应立即停止蓄力');
      assert(w.liveEnemies().every(n => n === e), sprite);
    }
  }
  return { w, e, until, tick, cancel };
}

function drawSeal(w, e) {
  const { x, y } = e;
  assert(w.brush.pointerDown(1, x - 60, y - 60));
  w.brush.pointerMove(1, x + 60, y - 60);
  w.brush.pointerMove(1, x + 60, y + 60);
  w.brush.pointerMove(1, x - 60, y + 60);
  w.brush.pointerMove(1, x - 60, y - 60, true);
}

for (const action of ['取消', '破招', '放行']) {
  const stop = action === '破招';
  {
    const { w, e, until, cancel } = start(0, 'guard_lion');
    until(() => e.data.charging);
    if (action === '取消') cancel();
    else {
      if (stop) drawSeal(w, e);
      until(() => e.data.shotArmor > 1);
      assert.equal(w.nine.countered, stop, '圈狮触发金印');
      assert.equal(e.y < 450, stop, '圈狮头应截住下扑');
      assert.equal(w.bullets.list.some(b => b.age <= w.dt && b.y > 600), !stop, '只在未躲开扑咬时追加金球');
    }
  }
  {
    const { w, e, until, cancel } = start(1, 'guard_koi');
    Object.assign(w.player, { power: 4, missile: 1 });
    until(() => e.children.some(n => n.frame === 1));
    const echo = e.children.find(n => n.frame === 1), first = w.bulletCount();
    assert(first > 0 && echo.x + e.x === 900);
    if (action === '取消') cancel();
    else {
      if (stop) {
        w.player.setWeapon('blue');
        w.input.down = key => key === 'focus';
        Object.assign(w.player, { x: echo.x, autoFire: true });
      }
      until(() => e.data.shotArmor > 1);
      assert(echo.dead);
      assert.equal(w.nine.countered, stop, '碎影触发金印');
      assert.equal(echo.hp <= 0, stop, '紫影应由集中射击打碎，未打碎则正常离场');
      assert.equal(w.bulletCount() > first, !stop, '击碎紫影应取消第二扇');
    }
  }
  {
    const { w, e, until, tick, cancel } = start(2, 'guard_sun');
    Object.assign(w.player, { x: 590, power: 6, missile: 2, invuln: 0 });
    w.player.setWeapon('red');
    until(() => w.lasers.length === 3);
    assert(w.grazeBurst.ready && w.lasers.every(l => l.t < l.o.warn));
    if (action === '取消') cancel();
    else if (stop) {
      w.input.pressed = key => key === 'focus';
      tick();
      w.input.pressed = () => false;
      until(() => e.data.shotArmor > 1);
      assert(w.nine.countered && !e.onFeather, '三羽击中日蚀应触发金印且不能重复结算');
      assert(!w.grazeBurst.feathers && !w.lasers.length && e.hp < e.maxHp);
      assert(w.player.alive && !w.player.deathbombT);
    } else {
      until(() => w.lastImpact?.kind === 'laser');
      assert(!w.nine.countered && !e.onFeather);
    }
  }
  console.log('九阵试锋', action, '醒狮、照水鲤、金乌通过');
}

// 键盘或手柄按住执笔，不推摇杆，沿范本落圈也能抓住两位阵主的破绽。
for(const [zone,sprite] of [[0,'guard_lion'],[1,'guard_koi']]) {
  const {w,e,tick,until}=start(zone,sprite);
  until(()=>zone ? e.data.tell?.echo && !e.data.tell.echo.dead : e.data.charging);
  w.input.pressed=w.input.down=k=>k==='brush';
  tick();
  w.input.pressed=()=>false;
  assert(w.brush.tracing);
  for(let i=0;i<67;i++)tick();
  w.input.down=()=>false;
  tick();
  until(()=>w.nine.countered);
  assert(!w.brush.active);
}

// 普通射击、圈封也能打停日蚀，但只有三羽反击才能领这枚金印。
{
  const {w,e,until} = start(2,'guard_sun');
  until(()=>e.data.charging);
  w.damage(e,31,e.x,e.y,true,'ink');
  until(()=>e.data.shotArmor>1);
  assert(!w.nine.countered && !e.onFeather && !w.fx.chargers.length);
}
// 虚线就是横移门槛。贴边或贴身站桩不能因落点夹取、没有追球而得金。
for (const [x, y, dx, gold, ball] of [
  [450,980,74,false,true], [450,980,-75,true,false], [450,980,91,true,false],
  [450,790,0,false,false], [26,980,0,false,true], [874,980,0,false,true],
]) {
  const {w,e,until,tick} = start(0,'guard_lion');
  Object.assign(w.player,{x,y});
  until(()=>e.data.charging);
  assert.equal(e.data.tell.half,75);
  // 按平飞速度一帧帧挪过去，最后不足一帧的用摇杆小步补齐。
  const step=FEEL.fly/60;
  for (let left=Math.abs(dx); left>0; left-=step) {
    w.input.axisX=Math.sign(dx)*Math.min(1,left/step);
    tick();
  }
  w.input.axisX=0;
  assert(Math.abs(w.player.x-x-dx)<1e-6);
  until(()=>e.data.shotArmor>1);
  assert.equal(w.nine.countered,gold);
  assert.equal(e.data.hudHint.startsWith('扑空了'),gold);
  assert.equal(w.bullets.list.some(b=>b.age<=w.dt && b.y>600),ball);
}

// 在第一颗绣球的正下方不动。醒狮锁在旧列，复飞机自动回中，不能借此领金。
{
  const {w,e,until}=start(0,'guard_lion');
  const p=w.player;
  Object.assign(p,{x:658,y:800,invuln:0});
  until(()=>!p.alive);
  assert.equal(e.data.tell?.x,658);
  until(()=>e.data.shotArmor>1);
  assert(p.alive && p.entering>0 && p.x===450 && !w.input.axisX);
  assert(!w.nine.countered && !e.data.hudHint.startsWith('扑空了'));
  w.damage(e,e.hp,e.x,e.y,true,'ink');
  until(()=>w.nine.marks.length);
  assert.equal(w.nine.gold[0],false);
}

// 抬头之前、抬头时的致死圈封都要给金。落地后才圈中不能补发。
for (const when of ['换桩','抬头','起扑','落地']) {
  const {w,e,until} = start(0,'guard_lion');
  until(()=>e.data.tell?.kind==='lion');
  if (when==='抬头') until(()=>e.data.charging);
  if (when==='起扑') until(()=>!e.data.tell);
  if (when==='落地') until(()=>e.data.shotArmor>1);
  w.damage(e,e.hp-50,e.x,e.y,true,'ink');
  drawSeal(w,e);
  assert.equal(e.hp,0);
  until(()=>w.nine.marks.length);
  assert.equal(w.nine.gold[0],when==='换桩'||when==='抬头',when+'致死圈封');
}
console.log('醒狮横移边界、贴身与贴边、致死圈封通过');
// 前一支编队会改变每位阵主的弹路。用真实阵号覆盖两侧先手。
for (const difficulty of ['easy','normal','hard']) {
  for (const seed of [20,424,38,9999]) {
    const {w,e,until}=start(0,'guard_lion',seed,difficulty);
    const leg=w.nine.route[0], rank=leg.waves[1][1];
    assert(e.def.boss.name.endsWith(rank));
    until(()=>w.bulletCount()>0);
    const shots=w.bullets.list.filter(b=>!b.dead);
    if (rank==='三环') {
      assert.equal(shots.length,3);
      assert(shots.every(b=>BULLET_SHAPES[b.shape]==='ring' && Math.abs(b.vx)<1e-6));
      assert(shots.every(b=>Math.abs(b.x-(450+leg.side*120))>=119));
    } else {
      assert.equal(rank,'铜铃');
      assert.equal(shots.length,1);
      w.player.x=260;
      until(()=>w.bullets.list.some(b=>BULLET_SHAPES[b.shape]==='big' && Math.abs(b.x-260)<1));
    }
    until(()=>e.data.charging);
    drawSeal(w,e);
    until(()=>w.nine.countered);
  }
  for (const seed of [0,20,38,424]) for (const cut of [false,true]) {
    const {w,e,until}=start(1,'guard_koi',seed,difficulty);
    const rank=w.nine.route[1].waves[1][1];
    assert(e.def.boss.name.endsWith(rank));
    until(()=>e.data.tell?.echo);
    const echo=e.data.tell.echo;
    if (cut) drawSeal(w,echo);
    until(()=>e.data.shotArmor>1);
    assert.equal(w.nine.countered,cut);
    until(()=>e.data.hudHint==='准备换岸');
    const shots=w.bullets.list.filter(b=>!b.dead);
    if (rank==='纸伞') {
      assert.equal(shots.filter(b=>BULLET_SHAPES[b.shape]==='needle').length,cut?0:2);
      assert.equal(shots.filter(b=>b.angVel && BULLET_SHAPES[b.shape]==='petal').length,4);
    } else {
      assert.equal(rank,'蛛网');
      assert.equal(shots.filter(b=>BULLET_SHAPES[b.shape]==='ring').length,cut?3:6);
    }
  }
  for (const seed of [0,2,38,424]) for (const action of ['换位','不动','撤招']) {
    const {w,e,until,tick,cancel}=start(2,'guard_sun',seed,difficulty);
    const leg=w.nine.route[2], rank=leg.waves[1][1];
    assert(e.def.boss.name.endsWith(rank));
    until(()=>e.data.charging);
    w.damage(e,31,e.x,e.y,true,'ink');
    until(()=>e.data.tell?.kind==='coil' || e.data.tell?.kind==='gate');
    const p=w.player;
    p.invuln=0;
    if (action==='撤招') {cancel();continue;}
    if (rank==='重舰') {
      const first=e.data.tell;
      assert.equal(first.x,450);
      assert.deepEqual(w.lasers.map(l=>l.x),[350,550]);
      until(()=>e.data.tell?.kind==='gate' && e.data.tell!==first);
      const gap=450+leg.side*100;
      assert.equal(e.data.tell.x,gap);
      assert.deepEqual(w.lasers.filter(l=>!l.dead).map(l=>l.x),[gap-100,gap+100]);
      if (action==='换位') {
        w.input.axisX=leg.side;
        for(let i=0;i<14;i++)tick();
        w.input.axisX=0;
      }
      until(()=>!e.data.tell || p.deathbombT>0);
    } else {
      assert.equal(rank,'磁环');
      const spin=w.bullets.list.filter(b=>b.delay>0);
      assert(spin.length>=3 && spin.every(b=>b.age<b.delay));
      if (action==='换位') {
        drawSeal(w,e);
        tick();tick();
        assert(spin.every(b=>b.dead) && !w.nine.countered);
      } else until(()=>p.deathbombT>0 || !p.alive);
    }
    assert.equal(!p.alive || p.deathbombT>0,action==='不动',rank+' '+difficulty+' '+action);
  }
}
console.log('三档变阵通过，左右三环、双响换位、破影截针断网、双炮移缝、圈断磁环和撤招');
const plain={seed:9,marks:[true,true,true],gold:[false,false,false],score:20000};
const rare={...plain,gold:[true,false,false],score:2};
assert(betterRun(rare,plain) && !betterRun(plain,rare));
assert(betterRun({...plain,marks:[...plain.marks,true]},rare));
assert(betterRun({...rare,score:3},rare) && !betterRun(rare,rare));
globalThis.localStorage={getItem:()=>JSON.stringify({best:{...plain,marks:[false,true,'false']},last:{...plain,gold:[true,true,true]}})};
assert.deepEqual(nineRecords('normal'),{last:{...plain,gold:rare.gold},best:undefined,study:Array(9).fill(null)});
globalThis.localStorage={getItem:()=>{throw Error('禁用存储')}};
assert.deepEqual(nineRecords('normal'),{study:Array(9).fill(null)});
const formations=new Set();
for(let seed=0;seed<10000;seed++) {
  const a=nineRoute(seed), b=nineRoute(freshPlate(seed));
  const slot=studySlot(seed);
  assert.equal(studySeed(slot,seed),seed);
  const other=studySeed(slot,seed+1,seed);
  assert.equal(studySlot(other),slot);
  assert.ok(nineRoute(other).every((leg,i)=>leg.waves[0][0]!==a[i].waves[0][0]),'同招换阵头阵未变 '+seed);
  for (const [zone,leg] of a.entries()) {
    if (leg.waves[1][0]===b[zone].waves[1][0]) throw Error('阵主没有换招 '+seed);
    for(const [id] of leg.waves) formations.add(zone+'-'+id);
  }
}
assert.equal(formations.size,18);
console.log('三种破招及计分排序、全部一万组阵号换阵、18 个可选阵型、损坏记录回退通过');

// 借招使用正式选牌、换色和收笔。分段试打不让别的武器或伙伴帮忙命中。
const learned=new Set();
for (const seed of [1745,38,0,20]) {
  const input={axisX:0,axisY:0,down:()=>false,pressed:()=>false,consume:()=>false,weaponPick:()=>null};
  const w=new World(renderer,quiet,quiet,input);
  w.newGame();w.resetStage();
  const n=w.nine=new NineRun(w,seed), p=w.player, moves=w.progression;
  const step=count=>{for(let i=0;i<count;i++)moves.update(1/60);};
  Object.assign(p,{x:450,y:1000,entering:0,autoFire:false});
  for (let zone=0;zone<2;zone++) {
    w.stageIndex=zone+1;
    n.index=zone*3+2;
    n.marks.push(true,true,false);
    assert.equal(n.lesson,undefined,'超时只能选常规招式');
    n.marks[n.index]=true;
    const rank=n.route[zone].waves[1][1], gift=n.lesson;
    assert.ok(gift.route.endsWith(rank));
    assert.ok(moves.claimChoice(zone+1,zone+1));
    const cards=moves.offerTalents();
    assert.equal(cards.length,3);
    assert.equal(new Set(cards.map(t=>t.id)).size,3);
    assert.equal(cards[2],gift);
    assert.ok(moves.choose(gift.id));
    assert.equal(moves.learned().at(-1).id,gift.id);
    learned.add(gift.id);
    n.index++;

    const boss=w.spawn({sprite:'e_chariot',hp:400,radius:86,boss:{name:'试阵',phases:1}},450,700);
    // 给镜鱼布一笔只占左岸的墨，右岸的目标只能由反照打到。
    const pts=gift.form==='twin'?[112,680,150,680,198,680,258,680]:[255,830,385,830,515,830,645,830];
    const preview=path=>{
      const lines=[];
      w.brush.active=true;w.brush.pts=path;
      try{
        moves.draw({atlas:renderer.atlas,player:quiet,ribbonMid:{strip:p=>lines.push(p)}});
      }finally{w.brush.active=false;w.brush.pts=[];}
      return lines;
    };
    if(zone){
      assert.equal(preview(pts.slice(0,6)).length,0,'点触不该预告传招');
      const guide=preview(pts);
      assert.ok(guide.length>0,'成笔后应当能瞄准鱼影');
      if(gift.form==='twin')assert.deepEqual(guide[0],[788,680,750,680,702,680,642,680]);
      assert.equal(moves.timesUsed(gift.id),0,'预览不应抢先用掉传招');
    }
    const [x,y]=gift.form==='brocade'?[450,210]:gift.form==='twin'?[700,680]:gift.form==='parasol'?[645,799]:[450,700];
    boss.x=x;boss.y=y;
    const balls=Array.from({length:7},(_,i)=>{
      const b=w.bullets.spawn(x,y,0,0,{color:'red',shape:'orb',hard:i===0,delay:i===1?2:0});
      b.age=.2;
      return b;
    });
    const fire=()=>{
      if(!zone)p.setWeapon(p.weapon==='red'?'blue':'red');
      else moves.onBrushRelease(pts);
    };
    fire();fire();
    assert.equal(moves.timesUsed(gift.id),1,'连按透支 '+gift.name);
    step(18);
    if(gift.form==='bells'){
      p.x=720;
      const lane=w.spawn({sprite:'e_lancer',hp:80},720,520);
      step(33);
      assert.ok(lane.hp<lane.maxHp,'第二响未跟随横移');
      p.x=450;
    }
    step(63);
    if(zone)assert.equal(preview(pts).length,0,'冷却中不预告锦鲤');
    assert.equal(boss.maxHp-boss.hp,9,'同一轮只命中首领一次 '+gift.name);
    assert.equal(n.contact,zone?3:1);
    assert.equal(balls.filter(b=>b.dead).length,4,'消弹须共享四发上限 '+gift.name);
    assert.ok(!balls[0].dead && !balls[1].dead,'不能抹掉硬弹或预备弹');
    step(160);
    fire();
    assert.equal(moves.timesUsed(gift.id),2);
    n.index++;
    step(80);
    assert.equal(boss.maxHp-boss.hp,9,'不可跨阵伤害');
    w.remove(boss);
    w.clearThreats(false);
  }
  step(160);
  n.contact=0;
  p.setWeapon(p.weapon==='red'?'blue':'red');
  moves.onBrushRelease([100,120,250,120,320,140,352,160]);
  step(83);
  assert.equal(n.contact,0,'空放两招不能入谱');
  for(const t of moves.learned()) assert.equal(moves.timesUsed(t.id),3);
  const slot=studySlot(seed);
  const store=new Map();
  const read=k=>store.get(k)??null;
  const save=(k,v)=>store.set(k,v);
  globalThis.localStorage={getItem:read,setItem:save};
  w.ranked=true;w.setDifficulty('normal');
  n.contact=3;
  assert.equal(n.result().inscribed,false,'未打完九阵');
  n.done=true;n.marks.push(true,true,true);
  n.contact=1;
  assert.equal(n.result().inscribed,false,'只命中一招');
  n.contact=3;
  globalThis.localStorage.setItem=()=>{throw Error('只读')};
  assert.equal(n.result().inscribed,false,'写入失败不报入谱');
  globalThis.localStorage.setItem=save;
  assert.equal(n.result().inscribed,true);
  assert.deepEqual(nineRecords('normal').study[slot],{seed,gold:false});
  assert.equal(nineRecords('hard').study[slot],null);
  n.gold.fill(true);
  globalThis.localStorage.getItem=()=>{throw Error('不可读')};
  assert.equal(n.result().inscribed,false);
  globalThis.localStorage.getItem=read;
  assert.deepEqual(nineRecords('normal').study[slot],{seed,gold:false},'读失败不能覆盖');
  assert.equal(n.result().inscribed,true);
  n.gold.fill(false);
  assert.equal(n.result().inscribed,false);
  assert.deepEqual(nineRecords('normal').study[slot],{seed,gold:true},'金印不能降级');
  w.newGame();w.resetStage();
  assert.equal(moves.learned().length,0,'回到主线应收走阵主招式');
  assert.ok(moves.claimChoice(1,1));
  assert.ok(!moves.offerTalents().some(t=>t.id.startsWith('nine-')));
}
assert.equal(learned.size,6);
console.log('六招传承、三秒冷却、第二响换线、鱼影预告与落点、四弹上限与主线隔离通过');

// 9999 的三支编队都能直接收令。先只打领队，不补击溃散的僚机。
for(const [index,sprite] of [[1,'e_bellboat'],[3,'e_junk'],[6,'e_drum']]) {
  for(const action of ['圈令','令外落笔','过期','击破过半','压线起笔','取消重画']){
    const input={axisX:0,axisY:0,down:()=>false,pressed:()=>false,consume:()=>false,weaponPick:()=>null};
    const w=new World(renderer,quiet,quiet,input);
    w.setDifficulty('normal');w.newGame();w.resetStage();
    Object.assign(w.player,{x:450,y:1020,entering:0,invuln:60,autoFire:false});
    const n=w.nine=new NineRun(w,9999);
    const zone=Math.floor(index/3);
    w.stageIndex=zone+1;n.index=index;
    n.marks.push(...Array(index).fill(true));
    const [id]=n.route[zone].waves[index%3];
    w.root.run(n.squad(zone,id,n.route[zone].side));
    const captain=()=>w.enemies.find(e=>!e.dead && e.def.sprite===sprite && e.y>=108);
    for(let i=0;i<260&&!captain();i++)w.tick(1/60);
    const e=captain();
    assert.ok(e,sprite+' 没有入场');
    w.damage(e,9999,e.x,e.y,true,'purple');
    const order=n.order;
    assert.equal(n.defeated,1);
    assert.ok(order,sprite+' 缺少令牌');
    if(action==='圈令')drawSeal(w,order);
    if(action==='压线起笔'||action==='取消重画'){
      const {x,y,r}=order;
      while(w.t<order.until-.035)w.tick(1/60);
      assert.ok(w.brush.pointerDown(1,x,y-r));
      for(let i=1;i<=24;i++){
        w.brush.pointerMove(1,x+r*Math.sin(i*Math.PI/12),y-r*Math.cos(i*Math.PI/12));
        w.tick(1/60);
      }
      assert.ok(w.t>order.until && n.orderReady,'压线起笔仍应显示松手提示');
      if(action==='取消重画'){
        w.brush.interrupt();
        assert.equal(n.order,undefined,'取消后不能重复延长收令时间');
        drawSeal(w,order);
      }else w.brush.pointerMove(1,x,y-r,true);
    }
    if(action==='令外落笔')drawSeal(w,{x:450,y:825});
    let expired=false;
    for(let i=0;i<700&&n.marks.length===index;i++){
      if(action==='击破过半' && n.defeated<n.quota){
        const a=w.enemies.find(a=>!a.dead&&a.data.contentRole==='normal'&&!a.parent&&w.targetable(a));
        if(a)w.damage(a,9999,a.x,a.y,true,'purple');
        if(n.defeated>=n.quota)assert.equal(n.order,undefined);
      }
      w.tick(1/60);
      if(action==='过期' && !expired && w.t>order.until){
        expired=true;
        assert.equal(n.order,undefined);
        drawSeal(w,order);
      }
    }
    const captured=action==='圈令'||action==='压线起笔';
    assert.equal(n.marks[index],captured||action==='击破过半',sprite+' '+action);
    assert.equal(n.countered,captured);
    assert.equal(n.gold.some(Boolean),false,'普通阵不能算阵主的金印');
    if(captured)assert.ok(n.defeated<n.quota && w.player.ink<1,'需实际耗墨夺印');
    if(action==='过期')assert.ok(expired);
    for(let i=0;i<180;i++)w.tick(1/60);
    assert.equal(n.marks.length,index+1);
    assert.equal(n.order,undefined);
    assert.ok(!w.enemies.some(e=>!e.dead && e.data.contentRole==='normal'),'收令后不能续刷后排');
  }
}
console.log('钟舟、货船、战鼓的圈令、圈外、过期、压线起笔、取消重画、追击过半与撤阵清理通过');

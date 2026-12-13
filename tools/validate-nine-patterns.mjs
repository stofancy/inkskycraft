// node tools/validate-nine-patterns.mjs。单独跑阵主阶段，保留射击、圈封和擦弹，跳过绘制与像素掩模。
import assert from 'node:assert/strict';
import { runnerImport } from 'vite';

globalThis.WebGL2RenderingContext = {};
globalThis.matchMedia = () => ({ matches: false });
const name = 'ninePatterns';
const { module: { World, ALL_SPRITES, BULLET_SHAPES, NineRun, betterRun, nineRoute, freshPlate, nineRecords } } = await runnerImport(name, {
  configFile: false, plugins: [{
    name, resolveId: id => id === name ? name : null,
    load: id => id !== name ? null : `
      export { BULLET_SHAPES } from '/src/gl/bullets.ts';
      export { World } from '/src/game/world.ts';
      export { ALL_SPRITES } from '/src/art/index.ts';
      export { NineRun, betterRun, nineRoute, freshPlate, nineRecords } from '/src/game/nine-run.ts';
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

function sealLion(w, e) {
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
      if (stop) sealLion(w, e);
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
  // 普通速度每帧 7 像素。边界用摇杆小步补齐，91 像素对应方向键按住 13 帧。
  for (let left=Math.abs(dx); left>0; left-=7) {
    w.input.axisX=Math.sign(dx)*Math.min(1,left/7);
    tick();
  }
  w.input.axisX=0;
  assert.equal(w.player.x,x+dx);
  until(()=>e.data.shotArmor>1);
  assert.equal(w.nine.countered,gold);
  assert.equal(e.data.hudHint.startsWith('扑空了'),gold);
  assert.equal(w.bullets.list.some(b=>b.age<=w.dt && b.y>600),ball);
}

// 抬头之前、抬头时的致死圈封都要给金。落地后才圈中不能补发。
for (const when of ['换桩','抬头','起扑','落地']) {
  const {w,e,until} = start(0,'guard_lion');
  until(()=>e.data.tell?.kind==='lion');
  if (when==='抬头') until(()=>e.data.charging);
  if (when==='起扑') until(()=>!e.data.tell);
  if (when==='落地') until(()=>e.data.shotArmor>1);
  w.damage(e,e.hp-70,e.x,e.y,true,'ink');
  sealLion(w,e);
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
    sealLion(w,e);
    until(()=>w.nine.countered);
  }
  for (const seed of [0,20,38,424]) for (const cut of [false,true]) {
    const {w,e,until}=start(1,'guard_koi',seed,difficulty);
    const rank=w.nine.route[1].waves[1][1];
    assert(e.def.boss.name.endsWith(rank));
    until(()=>e.data.tell?.echo);
    const echo=e.data.tell.echo;
    if (cut) sealLion(w,echo);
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
        sealLion(w,e);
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
assert.deepEqual(nineRecords('normal'),{last:{...plain,gold:rare.gold},best:undefined});
globalThis.localStorage={getItem:()=>{throw Error('禁用存储')}};
assert.deepEqual(nineRecords('normal'),{});
const formations=new Set();
for(let seed=0;seed<10000;seed++) {
  const a=nineRoute(seed), b=nineRoute(freshPlate(seed));
  for (const [zone,leg] of a.entries()) {
    if (leg.waves[1][0]===b[zone].waves[1][0]) throw Error('阵主没有换招 '+seed);
    for(const [id] of leg.waves) formations.add(zone+'-'+id);
  }
}
assert.equal(formations.size,18);
console.log('三种破招及计分排序、全部一万组阵号换阵、18 个可选阵型、损坏记录回退通过');

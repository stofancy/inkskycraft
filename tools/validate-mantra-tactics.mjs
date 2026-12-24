// node tools/validate-mantra-tactics.mjs
// 同一套五只铜风筝，只替换航路。保留实际血量、护甲和难度系数。真实关卡与美术另测。
import assert from 'node:assert/strict';
import { runnerImport } from 'vite';

globalThis.WebGL2RenderingContext = {};
globalThis.matchMedia = () => ({ matches: false });
const { module: { World } } = await runnerImport('/src/game/world.ts', { configFile: false });
const { module: { Kite, Chariot } } = await runnerImport('/src/stages/stage1_enemies.ts', { configFile: false });
const quiet = new Proxy({}, { get: () => () => {} });
const renderer = new Proxy({
  post: { shake: [0, 0], waves: [] },
  atlas: { get: id => ({ id, radius: id === 'e_kite' ? 14 : 34, anchors: {}, frames: [{}], maskR: 0 }) },
  bgParams: Array.from({ length: 4 }, () => [0, 0, 0, 0]),
}, { get: (o, k) => o[k] ?? quiet });
const input = {
  device: 'keyboard', axisX: 0, axisY: 0,
  down: () => false, pressed: () => false, consume: () => false, weaponPick: () => null,
};

function practice(weapon, level = 1) {
  const w = new World(renderer, quiet, quiet, input);
  w.setDifficulty('normal');
  w.newGame();
  w.resetStage();
  Object.assign(w.player, { x: 450, y: 1050, entering: 0, invuln: 0, autoFire: false, bombs: 3, ink: 1 });
  w.player.setWeapon(weapon);
  w.progression.bombLevel = level;
  return w;
}

function unit(w, def, x, y, role = 'normal') {
  return w.spawn({ ...def, ai: undefined, drops: undefined }, x, y, e => { e.data.contentRole = role; });
}

const colors = ['red', 'blue', 'purple'];
const formations = [
  ['row', 'red', [[82, 276], [266, 309], [450, 270], [634, 300], [818, 284]]],
  ['column', 'blue', [[433, 100], [465, 292], [430, 484], [469, 676], [452, 868]]],
  ['scattered', 'purple', [[64, 440, 75], [245, 840, -82], [450, 211, 65], [640, 631, -73], [822, 374, -75]]],
];

function clearTime(fleet, color, level, hz) {
  const w = practice(color, level);
  for (const [x, y, vx = 0] of fleet) Object.assign(unit(w, Kite, x, y), { vx, vy: 35 });
  w.player.bomb();
  const cast = w.mantra.cast;
  let cleared = 0;
  for (let i = 1; i < 6 * hz && w.mantra.cast; i++) {
    w.tick(1 / hz);
    if (!cleared && w.kills === fleet.length) cleared = i / hz;
  }
  assert.equal(w.player.bombs, 2);
  assert.equal(w.player.lives, 3);
  assert.ok(cast.finished && !w.mantra.cast && cast.landed.every(Boolean) && cleared);
  return +cleared.toFixed(2);
}

const rows = [];
for (const hz of [60, 30]) {
  for (const level of [1, 2, 3, 4, 5]) {
    for (const [formation, expected, fleet] of formations) {
      const times = Object.fromEntries(colors.map(c => [c, clearTime(fleet, c, level, hz)]));
      const tag = [hz, level, formation, JSON.stringify(times)].join(' ');
      for (const c of colors) if (c !== expected) assert.ok(times[expected] < times[c], tag);
      rows.push({ hz, level, formation, ...times });
    }
  }
}
console.table(rows);

function stroke(w, points) {
  assert.ok(w.brush.pointerDown(1, ...points[0]));
  points.slice(1).forEach(([x, y], i) => w.brush.pointerMove(1, x, y, i === points.length - 2));
  assert.ok(!w.brush.active);
}
const shapes = {
  red: [[470, 680], [790, 680]],
  blue: [[650, 540], [650, 820]],
  purple: Array.from({ length: 33 }, (_, i) => [650 + 96 * Math.cos(i * Math.PI / 16), 680 + 96 * Math.sin(i * Math.PI / 16)]),
};
function ticks(w, count) { for (let i = 0; i < count; i++) w.tick(1 / 60); }
function firstHit(w, expected, linked = false) {
  const hp = expected.hp;
  w.player.bomb();
  assert.equal(w.hud(60).strokeLink, undefined);
  ticks(w, 9);
  assert.equal(w.mantra.cast.landed[0], linked); // 0.15 秒只有接招已落首字
  ticks(w, 8);
  assert.deepEqual(w.mantra.cast.glyphs[0].aim, [expected.x, expected.y]);
  assert.ok(expected.hp < hp - 15 * Chariot.armor);
}

for (const [color, shape] of Object.entries(shapes)) {
  // 异色落笔后仍能看见换色提示。暂停时 Game.idle 仅推进背景实钟，回到战斗后还剩半窗。
  const w = practice(colors[(colors.indexOf(color) + 1) % 3]);
  unit(w, Chariot, 250, 200);
  const target = unit(w, Chariot, 650, 680);
  stroke(w, shape);
  assert.deepEqual(w.hud(60).strokeLink, { color, remaining: 1 });
  ticks(w, 24);
  w.moves.hitstop(.06);
  ticks(w, 3); // 这三帧也消耗接招窗口
  const before = w.hud(60).strokeLink;
  assert.ok(Math.abs(before.remaining - .5) < 1e-6);
  w.real += 3;
  assert.deepEqual(w.hud(60).strokeLink, before);
  w.player.setWeapon(color);
  firstHit(w, target, true);

  for (const mode of ['guided', 'other', 'dry', 'reset', 'miss', 'destroyed', 'mission', 'boss']) {
    const w = practice(color);
    let automatic = unit(w, Chariot, 250, 200);
    const target = unit(w, Chariot, 650, 680);
    if (mode === 'mission') target.data.linkTo = automatic.id;
    stroke(w, shape);
    assert.ok(target.hp < automatic.hp && target.hp > 0);
    if (mode === 'guided') {
      w.player.bombs = 1;
      target.vx = 106;
      ticks(w, 44);
      target.vx = 0;
    }
    if (mode === 'boss') automatic.def.boss = { name: '首领', phases: 1 };
    if (mode === 'other') w.player.setWeapon(colors[(colors.indexOf(color) + 1) % 3]);
    if (mode === 'dry') ticks(w, 56);
    if (mode === 'miss') stroke(w, [[450, 970], [800, 970]]);
    if (mode === 'destroyed') w.kill(target);
    if (mode === 'reset') {
      w.resetStage();
      automatic = unit(w, Chariot, 250, 200);
    }
    if (mode !== 'guided' && mode !== 'other') assert.equal(w.hud(60).strokeLink, undefined, mode);
    firstHit(w, mode === 'guided' ? target : automatic, mode === 'guided');
  }
}

// 同场另一侧还有一辆血量更高的战车。先用短笔标记列中的战车，等墨干再泼作对照。
// 四只铜风筝都在原笔迹以外，只有接上的字能在化形前把这一列扫空。
function openingHits(color, wait) {
  const w = practice(color);
  unit(w, Chariot, 155, 160);
  const target = unit(w, Chariot, 450, 580);
  if (color === 'purple') {
    stroke(w, shapes.purple.map(([x, y]) => [x - 200, y - 100]));
  } else {
    const point = d => color === 'red' ? [450 + d, 580] : [450, 580 + d];
    for (const d of [-340, -170, 170, 340]) unit(w, Kite, ...point(d));
    stroke(w, [point(-84), point(84)]);
  }
  assert.ok(!target.dead && !w.kills);
  ticks(w, wait);
  w.player.bomb();
  // 紫微要等第五字跟着「敕」落下才够打倒战车，数到落字之后、第一轮落雷之前。
  ticks(w, color === 'purple' ? 74 : 59);
  assert.ok(color === 'purple' ? w.mantra.cast.landed[4] && !w.mantra.cast.lightningRound : !w.mantra.cast.released);
  return w.kills;
}
for (const color of colors) {
  assert.equal(openingHits(color, 12), color === 'purple' ? 1 : 4);
  assert.equal(openingHits(color, 60), 0);
}

// 紫微五字从落点向外引雷。近处机关、挂件、护送目标和远处敌机只吃起手墨浪。
{
  const w = practice('purple');
  const target = unit(w, Chariot, 650, 680);
  const far = unit(w, Kite, 250, 680);
  const part = unit(w, Kite, 650, 875, 'part');
  const prop = unit(w, Kite, 465, 680, 'prop');
  const linked = unit(w, Kite, 475, 630);
  linked.data.linkTo = target.id;
  const second = unit(w, Kite, 445, 530);
  const first = unit(w, Kite, 455, 805);
  stroke(w, shapes.purple);
  w.player.bomb();
  ticks(w, 59);
  const arcs = w.mantra.cast.glyphs.map(g => g.arc).filter(Boolean);
  assert.deepEqual(arcs, [[first.x, first.y], [second.x, second.y]]);
  for (const e of [first, second]) assert.equal(e.maxHp - e.hp, (15 + 20) * Kite.armor);
  for (const e of [far, part, prop, linked]) assert.equal(e.maxHp - e.hp, 15 * Kite.armor);
}

// 在封印中重新圈一次可以续封，但不能拿上次重击过的目标引雷。
{
  const w = practice('purple');
  const automatic = unit(w, Chariot, 250, 200);
  const target = unit(w, Chariot, 650, 680);
  stroke(w, shapes.purple);
  const hp = target.hp;
  ticks(w, 6);
  stroke(w, shapes.purple);
  assert.equal(target.hp, hp);
  firstHit(w, automatic);
}

// 五字的横纵延伸不能打到机关和挂件，中间的主目标也只能吃一次。
for (const color of ['red', 'blue']) {
  const w = practice(color);
  const [x, y] = color === 'red' ? [250, 400] : [450, 200];
  const center = unit(w, Chariot, 450, 400);
  const prop = unit(w, Kite, x, y, 'prop');
  const part = unit(w, Kite, 900 - x, 800 - y, 'part');
  const hp = center.hp;
  const sideHp = prop.hp;
  firstHit(w, center);
  assert.equal(hp - center.hp, (15 + 20) * Chariot.armor);
  assert.equal(sideHp - prop.hp, 15 * Kite.armor);
  assert.equal(part.hp, prop.hp);
}
console.log('三色五级、横纵追击、圈封引雷、异色提示、暂停续接、过期回退、单次命中和部件保护通过');

// 起手选散射或集中，松键后不改招。多道火羽实际穿过同一个目标时，本轮只扣一次血。
for (const hz of [30,60]) for (const focus of [false,true]) for (const x of [50,450,850]) {
  const w = practice('red', 3);
  w.player.x = x;
  w.player.focus = focus;
  const target = unit(w, {...Chariot,hp:9000}, 655, 269);
  const hits = [];
  const apply = w.damage.bind(w);
  w.damage = (...args) => {
    if (args[0]===target && args[6]==='mantra' && args[1] === (focus ? 32 : 24)*1.2) hits.push(args[1]);
    return apply(...args);
  };
  w.player.bomb();
  const c = w.mantra.cast;
  for (let i=0; i<5*hz && c.age<2.36; i++) w.tick(1/hz);
  const tips = c.feathers.map(q=>q.x+q.vx-q.turn);
  assert.equal(c.focused,focus);
  assert.equal(tips.length,10);
  assert.ok(c.feathers.every(q=>q.tip===1));
  if (focus) {
    assert.ok(tips.every(tx=>Math.abs(tx-target.x)<24));
    assert.ok(c.featherHit.has(target));
    assert.equal(hits.length,1);
  } else {
    assert.ok(Math.max(...tips)-Math.min(...tips)>820);
    assert.equal(hits.length,c.featherHit.has(target)?1:0);
  }
}
console.log('火羽在左右边线和中路分别散射、收束，30/60 帧多羽同靶只扣一次血');

// 从场边、上方、中线放青龙。每个转身有完整的命中窗口，出屏和入水都在护身结束之前。
const { module:{ dragonRoute } }=await runnerImport('/src/game/mantra-dragon.ts',{configFile:false});
for (let grade=0;grade<4;grade++) for (const x of [336,450,564]) for (const y of [628,895]) {
  for (const aim of [30,380,450,658,870]) {
    const {route,cuts}=dragonRoute(x,y,aim,grade);
    assert.equal(cuts.length,grade+1);
    assert.ok(cuts.at(-1)<1.68 && cuts.every((t,i)=>t-(cuts[i-1]??0)>.15));
    for (const cut of cuts.slice(0,-1)) {
      const p=route.at(cut);
      assert.ok(p.x>75 && p.x<825 && p.y>100 && p.y<1100);
      assert.ok(Math.abs(route.atDistance(p.d).t-cut)<1e-6);
    }
  }
}
for (const hz of [30,60]) {
  const w=practice('blue',1);
  const target=unit(w,{...Chariot,hp:10000},450,225);
  const prop=unit(w,{...Chariot,hp:10000},448,223,'prop');
  w.player.bomb();
  while(w.mantra.cast.age<1.445) w.tick(1/hz);
  const loot=w.items.spawn('ink',449,205), far=w.items.spawn('ink',36,180);
  let sealed=false;
  for (let i=0;i<hz*.7;i++) {
    w.tick(1/hz);
    if (target.sealed>0) sealed=true;
    assert.equal(prop.sealed,0);
  }
  assert.ok(sealed && loot.reeled && !far.reeled);
}
console.log('青龙场内换道，压住沿途敌机并回收近处掉落，远处物品及机关不受牵引');

// 同一轮只让雷弧落到时才扣血。第一个蓄势者左侧两架紧挨，溅射也不能抢走下一跳。
for (const hz of [60,30]) for (const level of [1,3,5]) {
  const w=practice('purple', level);
  const units=[[234,161],[211,161],[370,360],[555,193],[768,234],[830,450],[119,480],[440,724]]
    .map(([x,y])=>unit(w,{...Chariot,hp:4000},x,y));
  units[1].data.charging=true;
  w.player.bomb();
  const c=w.mantra.cast, hits=[];
  const apply=w.damage.bind(w);
  w.damage=(...args)=>{
    if (c.lightningRound && !c.finished && args[6]==='mantra' && args[1]===40*c.power) {
      hits.push({i:units.indexOf(args[0]), round:c.lightningRound, at:c.age, time:c.thunder.at});
    }
    return apply(...args);
  };
  while (w.mantra.cast) w.tick(1/hz);
  assert.equal(hits.length,8*(c.grade+2));
  for (let round=1;round<=c.grade+2;round++) {
    const row=hits.filter(v=>v.round===round);
    assert.equal(new Set(row.map(v=>v.i)).size,8);
    if (round===5) {
      assert.ok(row.every(v=>v.at===row[0].at));
    } else {
      assert.equal(row[0].i,1);
      assert.equal(row[1].i,0);
      assert.ok(row.every((v,i)=>v.at>=v.time+.022*i-1e-5 && v.at<v.time+.022*i+1/hz+.001));
    }
  }
}
console.log('八卦按落雷先后逐架扣血，溅射不截跳、蓄势处优先，收阵雷柱与分叉只计一次');

// 同一段化形以不同帧率推演。每帧铺一行浓墨会让高帧率的画面发黑。
const { module: { Rng } } = await runnerImport('/src/core/math.ts', {configFile: false});
for (const color of colors) {
  const counts = [];
  for (const hz of [30, 60, 120]) {
    const w = practice(color);
    let strokes = 0, curved = 0;
    const row = [];
    const random = Math.random, rng = new Rng(1745);
    renderer.fluid = { splat(s) { if (s.ink && s.vy < 0) row.push(s.y); } };
    try {
      Math.random = () => rng.next();
      w.player.bomb();
      while (w.mantra.cast?.age < 1.7) {
        row.length = 0;
        w.tick(1 / hz);
        if (row.length < 3) continue;
        strokes += row.length;
        if (Math.max(...row) - Math.min(...row) > 60) curved++;
      }
    } finally { delete renderer.fluid; Math.random = random; }
    assert.ok(curved >= 24 && strokes < 480, [color, hz, curved, strokes].join(' '));
    counts.push(strokes);
  }
  assert.ok(Math.min(...counts) > Math.max(...counts) * .88);
}
console.log('三系化形在 30、60、120 帧下保留起伏，落墨总量稳定');

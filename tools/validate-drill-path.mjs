// node tools/validate-drill-path.mjs。走失手页和暂停页回调，核对重练时实际生成的船、阵眼和水道。
// 仅跳到指定遭遇、练习期间防止意外死亡、用最后一枚硬弹触发失手。选路与破招都走移动或画笔。
import assert from 'node:assert/strict';
import { build } from 'vite';

const entry = 'drill-path';
const [{ output }] = await build({
  configFile: false, logLevel: 'error', define: {'import.meta.url': JSON.stringify(import.meta.url)},
  build: { write: false, lib: {entry, formats: ['es'], fileName: 'drill'} },
  plugins: [{ name: entry, resolveId: id => id.endsWith('/' + entry) ? entry : null, load: id => id !== entry ? null : `
    export { Game } from '/src/game/game.ts';
    export { defaultTestOptions } from '/src/game/test-options.ts';
    export { DEFAULT_SETTINGS } from '/src/types.ts';
    export { ALL_SPRITES } from '/src/art/index.ts';
  ` }],
});
globalThis.WebGL2RenderingContext = {};
globalThis.matchMedia = () => ({matches: false});
globalThis.document = {createElement: () => ({})}; // 失手页预留的战场底片
const { Game, defaultTestOptions, DEFAULT_SETTINGS, ALL_SPRITES } =
  await import('data:text/javascript;base64,' + Buffer.from(output[0].code).toString('base64'));
const sprites = new Map(ALL_SPRITES.map(s => [s.id, s]));
const quiet = new Proxy({}, {get: () => () => {}});
// 保留真实精灵挂点，跳过 GPU 绘制及逐像素掩模。
const renderer = new Proxy({
  atlas: {get: id => ({id, radius: 0, anchors: {}, ...sprites.get(id), frames: [{}], maskR: 0})},
  bgParams: Array.from({length: 4}, () => [0, 0, 0, 0]), post: {shake: [0, 0], waves: []},
  setQuality() {}, setRenderScale() {}, setBackground() {},
}, {get: (obj, key) => obj[key] ?? quiet});
let menu;
const ui = new Proxy({screen(_name, data) { menu = data; }}, {get: (obj, key) => obj[key] ?? (() => {})});
const input = {device: 'keyboard', axisX: 0, axisY: 0, down: () => false, pressed: () => false, consume: () => false, weaponPick: () => null};
const game = new Game(renderer, quiet, ui, input, {...DEFAULT_SETTINGS, autoFire: false}, {diff: 'normal'});
const w = game.world, p = w.player;
const cue = name => w.liveEnemies().find(n => n.data.cue === name);
const stop = () => { input.axisX = input.axisY = 0; };
const tick = () => { p.invuln = 1; game.update(1/60); };
function until(test, limit = 1800) {
  while (!test() && limit-- > 0) {
    if (game.state === 'growth') game.onChoice(menu.choices.find(c => !c.disabled)?.id ?? 'skip');
    assert.equal(game.state, 'playing');
    tick();
  }
  assert.ok(test(), `${w.currentCheckpoint} 第${w.activeBossPhase}阶段 ${w.t.toFixed(1)}秒 等待 ${test}`);
}

function enter(chapter, checkpoint) {
  stop();
  game.toTitle();
  game.onStart();
  game.startStage(chapter - 1);
  w.checkpointTarget = checkpoint;
}

function circle({x, y}, radius = 90) {
  assert(w.brush.pointerDown(1, x, y-radius), '起笔失败');
  for (let i = 1; i <= 24; i++) {
    const a = i*Math.PI/12;
    w.brush.pointerMove(1, x+radius*Math.sin(a), y-radius*Math.cos(a), i === 24);
    tick();
  }
}

// 场上选择、失手重练、暂停重试三次都须看见同一结果。
function drill(check, beforeLoss) {
  stop();
  check();
  beforeLoss?.();
  Object.assign(p, {invuln: 0, lives: 0, bombs: 0});
  w.shoot(p.x, p.y, 0, 0, {hard: true});
  game.update(1/60);
  assert.equal(game.state, 'continue');
  game.onContinue(false);
  menu.loss.practice();
  check();
  game.onPause();
  menu.retryPractice();
  check();
}

function saveBoat() {
  enter(2, 'W39');
  until(() => cue('riverSeal') && !p.entering);
  circle(cue('riverSeal'));
  until(() => w.currentCheckpoint === 'W41');
  assert.equal(w.rescued, 1);
}
const fleet = path => w.liveEnemies().filter(n => n.data.riverPath === path);

saveBoat();
drill(() => {
  const escorts = () => w.liveEnemies().filter(n => n.data.escortTarget);
  until(() => escorts().length);
  assert.equal(w.currentCheckpoint, 'W41');
  assert.equal(w.rescued, 1);
  assert.equal(escorts().length, 1);
  const boat = escorts()[0];
  assert(boat.x > 450);
  const target = boat.data.escortTarget;
  assert.equal(boat.data.cue, 'castOff', '金鸢演出未启用');
  assert(Number.isFinite(boat.data.savedAt));
  assert.equal(target.data.enemyType, 'mirrorfish');
  until(() => target.dead, 90);
  assert.equal(target.lastDamageSource, 'ink', '未开火时船工应代为击破领队');
});

saveBoat();
drill(() => {
  until(() => cue('fork') && fleet('mouth').length >= 2);
  assert.equal(w.currentCheckpoint, 'W43');
  assert.equal(w.rescued, 1);
  assert.equal(cue('fork').data.passage.side, 1);
  assert(fleet('mouth').every(n => n.x < 450), '右岸应当留给获救的灯舟');
});

for (const [side, checkpoint, lane] of [[1, 'W45', 'shelter'], [-1, 'W47', 'bounty']]) {
  saveBoat();
  until(() => cue('fork'));
  input.axisX = side;
  until(() => (p.x-450)*side > 200);
  stop();
  until(() => w.currentCheckpoint === checkpoint);
  drill(() => {
    until(() => fleet(lane).length >= 2);
    assert.equal(w.currentCheckpoint, checkpoint);
    assert.equal(w.rescued, 1);
    if (lane === 'shelter') assert(fleet(lane).every(n => n.x < 450));
    else assert(fleet(lane).some(n => n.data.cue === 'bounty'));
  });
}
console.log('灯舟接应、右岸选路、青灯与金灯通过');

// 先破哪侧铰链决定迎潮船，先破哪座楼锁决定下一阶段的缆绳。两次故意选相反的岸。
function strike(n) {
  for (let i = 0; i < 6 && !n.dead && n.hp > 0; i++) {
    // 印记未消时在同一部位重复画圈只消耗墨量。
    until(() => n.dead || n.hp <= 0 || (!n.invulnerable && !p.entering &&
      (w.stageIndex!==2 || !w.fightingBoss || n.data.charging || n.data.volley) &&
      p.ink >= Math.max(.22, w.progression.brushMods.minInk) && !(n.data.sealImpactUntil > w.t)));
    if (n.dead || n.hp <= 0) break;
    circle(n, 78);
  }
  assert(n.dead || n.hp <= 0, n.def.sprite + '未击破');
}
for (const shore of [1, -1]) {
  enter(2, 'MIRAGE');
  until(() => w.bossE?.data.pearl && !w.bossE.data.pearl.invulnerable);
  strike(w.bossE.data.pearl);
  for (const [kind, order] of [['hinge', [shore, -shore]], ['lock', [-shore, shore, 0]]]) {
    until(() => w.bossE.data.partType === kind);
    for (const side of order) {
      const part = () => w.bossE.data.parts.find(n => !n.dead && Math.sign(n.x-450) === side);
      until(part);
      strike(part());
    }
    strike(w.bossE.data.axle);
  }
  until(() => cue('tide'));
  if (shore === 1) {
    drill(() => {
      until(() => cue('tide'));
      assert.equal(w.activeBossPhase, 4);
      assert.equal(cue('tide').x, 450+225*shore);
      assert.equal(w.bossE.data.dock, -shore);
    });
  } else {
    until(() => !w.bossE.data.pearl.invulnerable);
    strike(w.bossE.data.pearl);
    drill(() => {
      until(() => cue('rope'));
      assert.equal(w.activeBossPhase, 5);
      assert.equal(cue('rope').data.boatX, 450-245*shore);
    });
  }
}
console.log('蜃迎潮、放舟分岸通过');

// 在鲲身上取印，经过化鹏，再亲手断翼。只断左翼时应保留右侧反击，不能重练时两翼一齐补回。
const signs = () => w.liveEnemies().filter(n => n.data.skySeal != null);
const wings = () => w.liveEnemies().filter(n => n.def.sprite === 'b_peng_wing');
function breakWing(wing) {
  // 圈住翼根截风，移到亮翼下持续开火。只画固定次数的圈会依赖碰巧接到的返矢。
  const down = input.down;
  try {
    input.down = key => key === 'shoot' || key === 'focus';
    const start = w.real;
    while (!wing.dead && w.activeBossPhase === 1 && w.real - start < 40) {
      const dx = wing.x - p.x;
      input.axisX = Math.abs(dx) > 12 ? Math.sign(dx) : 0;
      if (p.ink >= Math.max(.22, w.progression.brushMods.minInk) && !(wing.data.sealImpactUntil > w.t)) circle(wing, 52);
      else tick();
    }
  } finally {
    stop();
    input.down = down;
  }
  assert(wing.dead && wing.hp <= 0, '鹏断律结束前未能击破' + (wing.mirror ? '右' : '左') + '翼，余血 ' + wing.hp);
}
for (const [seal, count] of [[2, 2], [1, 1]]) {
  enter(3, 'KUN');
  until(() => w.bossE?.data.offer, 3600);
  const sign = w.liveEnemies().find(n => n.data.sign === seal);
  circle(sign);
  until(() => signs().length);
  until(() => w.currentCheckpoint === 'PENG' && wings().some(n => !n.invulnerable), 3000);
  for (let i = 0; i < count; i++) breakWing(wings()[0]);
  until(() => cue('arrayEye'), 2400);
  drill(() => {
    until(() => cue('arrayEye'));
    assert.equal(w.currentCheckpoint, 'PENG');
    assert.equal(w.activeBossPhase, 2);
    assert.deepEqual(signs().map(n => n.data.skySeal), [seal]);
    assert.equal(w.bossE.data.firstNode, seal);
    assert.deepEqual(wings().map(n => n.mirror), count === 2 ? [] : [true]);
    assert.equal(cue('arrayEye').data.openRadius, 440);
  });
}
console.log('鲲取印、鹏断单翼与双翼通过');

// 退出失手演武再从菜单直达。第 3 幕与独立终战入口（4）共享雷线、开锁及退后射击提示。
function direct(chapter, checkpoint, bossPhase = 2) {
  game.toTitle();
  stop();
  game.onTestStart({...defaultTestOptions(), chapter, checkpoint, bossPhase});
  until(() => w.currentCheckpoint === checkpoint);
  assert.equal(w.stageIndex, chapter);
  assert.equal(w.rescued, 0);
  assert.equal(signs().length, 0);
}
function flyTo(n) {
  const dx = n.x-p.x, dy = n.y-p.y, length = Math.max(1, Math.hypot(dx, dy));
  input.axisX = dx/length;
  input.axisY = dy/length;
}
const hint = () => w.hud(60).boss?.hint;
for (const chapter of [3, 4]) {
  direct(chapter, 'KUN');
  until(() => cue('lightning'));
  assert.match(hint(), /飞入青线.*鱼鳍/);
  flyTo(cue('lightning'));
  until(() => cue('lightning')?.data.weakWeapon === 'red');
  assert.match(hint(), /横移出红线/);
  direct(chapter, 'PENG');
  until(() => cue('arrayEye'));
  assert.equal(wings().length, 2);
  assert.equal(cue('arrayEye').data.openRadius, 335);
  assert.match(hint(), /飞过金线.*左阵眼/);
  flyTo(cue('arrayEye'));
  until(() => !cue('arrayEye').invulnerable);
  assert.match(hint(), /已开.*退后射击/);
}
console.log('第三幕与独立终战提示、恢复初始状态通过');

// 落笔搭桥，桥工上岸后直达铜雀。等援船离场，每名获救的桥工应拉走一根桩。
enter(1, 'RAID');
until(() => w.bridge && !p.entering);
assert(w.brush.pointerDown(1, 235, 760));
w.brush.pointerMove(1, 665, 760, true);
until(() => !w.bridge);
const crew = w.rescued;
assert(crew > 0);
w.checkpointTarget = 'SPARROW';
until(() => w.currentCheckpoint === 'SPARROW');
const pillars = () => w.liveEnemies().filter(n => n.data.weakLabel === '供墨桩');
drill(() => {
  // 不开火等开屏自然收招（42 秒），再等供墨桩落位。
  until(() => pillars().length === 3, 55 * 60);
  until(() => !w.liveEnemies().some(n => n.data.towing));
  assert.equal(w.rescued, crew);
  assert.equal(pillars().length, 3-crew);
  assert(Math.abs(w.bossE.hpFrac - (1-.17*crew)) < 1e-6);
});

// 铜雀开屏先拆左翼、横划伤右翼，等到尾剑阶段。失手前新拆的右翼应在重练时恢复到开招残血。
const sparrowWings = () => w.liveEnemies().filter(n => n.def.sprite === 'b_sparrow_wing');
enter(1, 'SPARROW');
until(() => sparrowWings().some(n => !n.invulnerable));
strike(sparrowWings()[0]);
const right = sparrowWings()[0];
until(() => p.ink >= w.progression.brushMods.minInk);
assert(w.brush.pointerDown(1, right.x-55, right.y));
w.brush.pointerMove(1, right.x+55, right.y, true);
tick();
const residual = right.hp;
assert(right.mirror && residual > 0 && residual < right.maxHp);
until(() => w.activeBossPhase === 4, (42 + 40 + 42 + 15) * 60);
drill(() => {
  until(() => cue('swordSweep'));
  assert.equal(w.activeBossPhase, 4);
  assert.deepEqual(sparrowWings().map(n => [n.mirror, n.hp]), [[true, residual]]);
  assert(cue('swordSweep').data.sweep.end < 0, '断掉的左翼不应再向左挥剑');
}, () => strike(sparrowWings()[0]));
direct(1, 'SPARROW', 4);
until(() => cue('swordSweep'));
assert.equal(sparrowWings().length, 2);
assert(sparrowWings().every(n => n.hp === n.maxHp));
assert(cue('swordSweep').data.sweep.end > 0);
console.log('铜雀桥工拆桩、残翼、挥剑方向和独立演武通过');

// 打下第一招伸来的爪。第二招应改用其他爪钩船，第三招保留此前拖船造成的损伤。
const dragon = () => w.bossE?.data.paperBattle;
for (const phase of [2, 3]) {
  enter(1, 'SERPENT');
  until(() => dragon()?.warning && dragon().claw);
  const index = dragon().claws.findIndex(a => a.part === dragon().claw);
  circle(dragon().claw, 78);
  until(() => dragon()?.phase === 2, Math.ceil((w.bossPhaseLimit+4)*60));
  if (phase === 3) {
    // 错过前两次钩船，之后横划截链。全程放任拖拽会沉到零甲，无法再验证重练回滚。
    const harbor = dragon().harbor;
    until(() => harbor.durability <= 44);
    until(() => {
      if (dragon()?.phase === 3) return true;
      const c = harbor.chain;
      if (c?.hooked && c.cut === Infinity) {
        const [x,y] = c.line.slice(12,14);
        assert(w.brush.pointerDown(1, x-140, y+15));
        w.brush.pointerMove(1, x+140, y-15, true);
      }
      return false;
    }, Math.ceil((w.bossPhaseLimit+4)*60));
  }
  const {durability, ship} = dragon().harbor;
  const tint = [...ship.tint];
  if (phase === 3) assert(durability > 0 && durability < 100, '先漏钩再截链应留有受损的船甲');
  drill(() => {
    until(() => dragon()?.phase === phase);
    const {harbor, claws} = dragon();
    assert.equal(harbor.durability, durability);
    assert.deepEqual(harbor.ship.tint, tint);
    if (phase === 2) {
      assert.equal(claws[index].part.parent, null);
      assert.equal(claws.filter(a => a.part.parent).length, 3);
      until(() => harbor.chain?.hooked);
      assert.notEqual(harbor.chain.claw, claws[index].part);
    }
  }, () => {
    // 让这招再伤一次船甲，重练不能取失手那一刻的耐久。
    until(() => dragon().harbor.durability < durability, 800);
    assert.equal(dragon().phase, phase);
  });
}
direct(1, 'SERPENT');
until(() => dragon()?.phase === 2);
assert.equal(dragon().harbor.durability, 100);
assert(dragon().claws.every(a => a.part.parent));
console.log('纸龙落爪、钩船与查封令船甲和独立演武通过');

// 金灯两岸可以任意漏一枚。故意不射塔心，分清落印造成的伤害和少掉的水幕。
for (const mask of [0, 1, 2, 3]) {
  enter(2, 'W43');
  until(() => cue('fork') && !p.entering);
  input.axisX = 1;
  until(() => p.x > 660);
  stop();
  until(() => w.currentCheckpoint === 'W45');
  for (let i = 0; i < 2; i++) {
    until(() => cue('bounty')?.age > .65);
    if (mask & (1 << i)) circle(cue('bounty'), 52);
    until(() => w.currentCheckpoint === (i ? 'PAGODA' : 'W47'));
  }
  const seals = (mask & 1) + (mask >> 1);
  assert.equal(w.chapterPath.riverSeals ?? 0, seals);
  until(() => w.bossE?.data.partType === 'chain');
  const parts = w.bossE.data.parts;
  // 先解右链选岸。回墨恰好错过预警时，等下一次开锁或停火再补圈。
  for (const n of [parts[1], parts[0], parts[2]]) {
    for (let attempt = 0; attempt < 3 && !n.dead; attempt++) {
      until(() => n.dead || ((n.data.charging || !w.fightingBoss) && p.ink >= w.progression.brushMods.minInk));
      if (!n.dead) circle(n, 52);
    }
    assert.ok(n.dead, '塔链仍未打开 '+n.data.tier);
  }
  strike(w.bossE.data.axle);
  until(() => cue('tide'));
  assert.equal(cue('tide').x, 675);
  until(() => {
    input.axisX=Math.max(-1,Math.min(1,(675-p.x)/7));
    input.axisY=Math.max(-1,Math.min(1,(835-p.y)/7));
    return Math.hypot(p.x-675,p.y-835)<20;
  });
  stop();
  until(() => w.activeBossPhase === 3 && !w.bossE.data.parts[0]?.invulnerable);
  const heart = w.bossE.data.parts[0], started = w.t;
  // 塔心横移 .82 秒后开瓣。等第二波发出，在塔心换岸前计数。
  until(() => w.t >= started + .82 + .98*w.difficulty.warn + .52);
  assert(Math.abs(heart.hpFrac - (1 - .2 * seals)) < .002);
  assert.equal(w.bullets.list.length, (2 - seals) * Math.round(8 * w.difficulty.count));
}
console.log('零印、左右单印和双印削塔通过');

// 获救者转掌右岸水道。第二枚从拿到到过阵只入账一次，复练不得重复累计。
saveBoat();
until(() => cue('fork'));
assert.equal(w.chapterPath.riverLamp, 1);
input.axisX = -1;
until(() => p.x < 239);
stop();
until(() => cue('bounty')?.age > .65);
assert(cue('riverEscort').data.lampBearer);
circle(cue('bounty'), 58);
until(() => w.currentCheckpoint === 'W47' && cue('bounty')?.age > .65);
drill(() => {
  until(() => cue('bounty')?.age > .65);
  assert.equal(w.chapterPath.riverSeals, 1);
  assert(cue('riverEscort').data.lampBearer);
  circle(cue('bounty'), 58);
  until(() => cue('riverEscort')?.data.crossing.taken);
  assert.equal(w.chapterPath.riverSeals, 1);
});
until(() => w.currentCheckpoint === 'PAGODA');
assert.equal(w.chapterPath.riverSeals, 2);
assert.equal(w.chapterPath.riverLamp, 1);
console.log('右岸举灯人、夺印重练通过');

// 同一笔有无友印的结果不同。对手蓄力出现之前的旧笔、划偏的笔都不能触发反击。
function chooseAlly(index) {
  direct(3, 'KUN', 3);
  until(() => w.bossE?.data.offer, 720);
  const sign = w.liveEnemies().find(n => n.data.sign === index);
  if (sign) circle(sign, 75);
  until(() => cue('sealDuel'));
}
function deflect(offset) {
  const n = cue('sealDuel');
  assert(w.brush.pointerDown(1, n.x-131, n.y+offset));
  w.brush.pointerMove(1, n.x+127, n.y+offset, true);
  tick();
  until(() => !cue('sealDuel'));
  return !!n.data.volley.counterAt;
}
for (const id of [undefined, 0, 1, 2]) {
  chooseAlly(id);
  const before = w.bossE.hp;
  assert.equal(deflect(0), id !== undefined);
  if (id !== undefined) {
    assert(w.bossE.hp < before);
    assert(w.lasers.every(l => l.dead));
  }
}
chooseAlly(0);
assert.equal(deflect(140), false);
until(() => w.lasers.some(l => !l.dead));
until(() => !w.lasers.some(l => !l.dead));
// 收口后、下一轮印出现前就起笔，让整笔跨过亮印时刻。
until(() => w.bossE.data.gulp === undefined);
assert(!cue('sealDuel'));
assert(w.brush.pointerDown(1, 330, 430));
until(() => cue('sealDuel'));
const duel = cue('sealDuel');
assert(w.brush.active);
w.brush.pointerMove(1, 575, 430, true);
until(() => !cue('sealDuel'));
assert(!duel.data.volley.counterAt);
console.log('三种友印与无印、划偏、提前出招通过');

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
  setQuality() {}, setRenderScale() {}, setBackground() {}, release() {},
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

// 退出失手演武再从菜单直达，不带入刚才的战果。
function direct(chapter, checkpoint, bossPhase = 2) {
  game.toTitle();
  if (game.state === 'gameover') game.toTitle(); // 重练结束先回到战败页，再退一次才到标题
  stop();
  game.onTestStart({...defaultTestOptions(), chapter, checkpoint, bossPhase});
  until(() => w.currentCheckpoint === checkpoint);
  assert.equal(w.stageIndex, chapter);
  assert.equal(w.rescued, 0);
}
// 龙爪现在不在招式表里，由脚本点一次。打下伸来的爪，下一段应改用其他爪钩船。云梭没有船甲，重练时总是自由身。
const dragon = () => w.bossE?.data.paperBattle;
{
  const phase = 2;
  enter(1, 'SERPENT');
  // 开场对白加上小满自己落笔，最长约 36 秒。
  until(() => dragon()?.enabled, 2800);
  dragon().start('claw');
  until(() => dragon().warning && dragon().claw, 300);
  const index = dragon().claws.findIndex(a => a.part === dragon().claw);
  circle(dragon().claw, 78);
  until(() => dragon()?.phase === 2, Math.ceil((w.bossPhaseLimit+4)*60));
  drill(() => {
    until(() => dragon()?.phase === phase);
    const {harbor, claws} = dragon();
    assert(!harbor.captive, '重练时云梭还被抓着');
    assert(!claws[index].part.parent, '打断的爪又长回来了');
    assert.equal(claws.filter(a => a.part.parent).length, 3);
    until(() => harbor.chain?.hooked);
    assert(harbor.chain.claw !== claws[index].part, '用断爪抓船');
  }, () => {
    // 放任它把云梭抓走，重练时船应该回来了。
    until(() => dragon().harbor.captive, 1500);
    assert.equal(dragon().phase, phase);
  });
}
direct(1, 'SERPENT');
until(() => dragon()?.phase === 2, 2800);
assert(!dragon().harbor.captive);
assert(dragon().claws.every(a => a.part.parent));
console.log('纸龙落爪、夺船和独立演武通过');

// 金灯两岸可以任意漏一枚，拿到几枚就带几枚进宝塔。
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
}
console.log('零印、左右单印和双印通过');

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

process.exit(); // 构建工具还留着一分钟的定时器

// node tools/validate-shore-wing.mjs。普通演武，关闭自动开火，实走移动、画笔与战斗结算。跟船实测时撤掉保护。
// 直接从蜃的第二段和鲲的第三段开始，避免其他章节的成长和同伴追击掩盖反击的效果。
import assert from 'node:assert/strict';
import { build } from 'vite';

const entry = 'shore-wing';
const [{ output }] = await build({
  configFile: false, logLevel: 'error', define: {'import.meta.url': JSON.stringify(import.meta.url)},
  build: { write: false, lib: {entry, formats: ['es'], fileName: 'shore-wing'} },
  plugins: [{ name: entry, resolveId: id => id.endsWith('/' + entry) ? entry : null, load: id => id !== entry ? null : `
    export { Game } from '/src/game/game.ts';
    export { defaultTestOptions } from '/src/game/test-options.ts';
    export { DEFAULT_SETTINGS } from '/src/types.ts';
    export { ALL_SPRITES } from '/src/art/index.ts';
  ` }],
});
globalThis.WebGL2RenderingContext = {};
globalThis.matchMedia = () => ({matches: false});
globalThis.document = {createElement: () => ({})};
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
const input = {device: 'keyboard', axisX: 0, axisY: 0, down: () => false, pressed: () => false, consume: () => false, weaponPick: () => null};
const game = new Game(renderer, quiet, quiet, input, {...DEFAULT_SETTINGS, autoFire: false}, {diff: 'normal'});
const w = game.world, p = w.player;
const cue = name => w.liveEnemies().find(n => n.data.cue === name);
const stop = () => { input.axisX = input.axisY = 0; };
const tick = () => { p.invuln = 1; game.update(1/60); };
function until(test, limit = 1800) {
  for (let i = 0; i <= limit; i++) {
    if (test()) return;
    assert.equal(game.state, 'playing');
    tick();
  }
  assert.fail(`${w.currentCheckpoint} 第${w.activeBossPhase}阶段 ${w.t.toFixed(1)}秒 等待 ${test}`);
}

function phase(chapter, checkpoint, bossPhase) {
  stop();
  game.toTitle();
  game.onTestStart({...defaultTestOptions(), chapter, checkpoint, bossPhase});
  p.autoFire = false;
}

function circle({x, y}, radius = 90) {
  assert(w.brush.pointerDown(1, x, y-radius), '起笔失败');
  for (let i = 1; i <= 24; i++) {
    const a = i*Math.PI/12;
    w.brush.pointerMove(1, x+radius*Math.sin(a), y-radius*Math.cos(a), i === 24);
    tick();
  }
}

function strike(n) {
  for (let i = 0; i < 6 && !n.dead && n.hp > 0; i++) {
    // 印记未消时在同一部位重复画圈只消耗墨量。
    until(() => n.dead || n.hp <= 0 || (!n.invulnerable && !p.entering &&
      p.ink >= Math.max(.22, w.progression.brushMods.minInk) && !(n.data.sealImpactUntil > w.t)));
    if (n.dead || n.hp <= 0) break;
    circle(n, 78);
  }
  assert(n.dead || n.hp <= 0, n.def.sprite + '未击破');
}

function line(x, y, x2, y2) {
  assert(w.brush.pointerDown(1, x, y), '起笔失败');
  w.brush.pointerMove(1, x2, y2, true);
  tick();
}

function headFor(x) {
  const axis = distance => Math.max(-1, Math.min(1, distance / (420/60)));
  input.axisX = axis(x-p.x);
  input.axisY = axis(835-p.y);
}

function landing(shore, dock, wait = 0, openMiddle = false) {
  phase(2, 'MIRAGE', 2);
  // 满编船队负责第四段反潮，免去此处圈珠的残墨伤害，便于单独测量撞击。
  w.rescued = 4;
  until(() => w.bossE?.data.partType === 'hinge');
  const body = w.bossE.data;
  const hit = side => strike(body.parts.find(n => !n.dead && Math.sign(n.x-450) === side));
  hit(shore);
  hit(-shore);
  until(() => body.partType === 'lock');
  const [west, middle, east] = body.parts;
  if (openMiddle) hit(0);
  if (wait) {
    const at = w.t;
    until(() => w.t - at >= wait);
    assert(middle.dead, '中楼应已打开');
    assert(!west.dead && !east.dead && !body.dockChosen, '满编援船须把两岸选择留给玩家');
  }
  hit(dock);
  assert(body.dockChosen, '必须是玩家开锁选岸');
  until(() => cue('tide'));
  assert((dock < 0 ? east : west).data.byBoat, '选岸后应有援船打开剩下的一侧');
  assert.equal(body.shellExit, shore);
  assert.equal(body.dock, dock);
  assert.equal(cue('tide').x, 450+225*shore);
  until(() => {
    const ring = cue('tide');
    if (!ring) return true;
    headFor(ring.x);
    return false;
  }, 360);
  stop();
  until(() => cue('rope'));
  const x = (cue('rope').data.boatX+450)/2;
  line(x, 542, x, 762);
  until(() => body.landing);
  assert.equal(body.landing.sameBank, dock === shore);
  assert(Math.abs(body.pearl.hpFrac-.68) < .001, '断缆应先撞掉 32% 珠壳');
  return body;
}

for (const shore of [-1, 1]) {
  const dock = -shore;
  const {landing: path, pearl} = landing(shore, dock, 4, shore < 0);
  const before = pearl.hpFrac;
  for (let i = 0; i < 108; i++) {
    headFor(450+shore*235);
    tick();
  }
  assert.equal(path.rammedAt, undefined, '停在原岸不应触发撞击');
  assert.equal(pearl.hpFrac, before);
  assert(w.bullets.list.length > 0, '等待首轮弹幕');
  let pulling = false, cleared = false;
  for (let i = 0; i < 264; i++) {
    headFor(450+dock*231);
    tick();
    if (path.pull > 0 && path.pull < 1) pulling = true;
    if (path.rammedAt && !w.bullets.list.length) cleared = true;
  }
  assert(pulling && path.rammedAt && path.pull === 1, '横过河心应拉珠撞船');
  assert(cleared, '撞击应清掉已经发出的敌弹');
  assert(Math.abs(before-pearl.hpFrac-.23) < .001, '只结算一次撞击');
}

// 斜弹的交点、两岸的绿带边缘和离开绿带的对照。最后一趟等敌方停火再选，验证超时补救。
for (const x of [335, 565, 174, 408, 492, 726, 450]) {
  const side = x > 450 ? 1 : -1, shelter = x !== 450;
  const {landing: path} = landing(side, side, shelter ? 0 : 21);
  until(() => {
    headFor(x);
    return p.x === x && p.y === 835;
  }, 60);
  stop();
  if (shelter) {
    until(() => path.guarding, 60); // 船仍在靠岸，等绿带移到机心再开始计时。
    p.invuln = 0;
  }
  let stopped = false;
  const at = w.t;
  for (let i = 0; i < 480; i++) {
    const incoming = w.bullets.list.slice();
    if (shelter) {
      game.update(1/60);
      assert(path.guarding && p.alive && !p.deathbombT && !p.invuln,
        `跟船 (${x},835) 第 ${(w.t-at).toFixed(2)} 秒失去保护或中弹`);
    } else tick();
    if (path.hitAt === w.t && incoming.some(b => b.dead)) stopped = true;
  }
  assert(w.t-at >= 7);
  assert.equal(stopped, shelter, '只有跟船时船篷才会挡弹');
  assert.equal(path.rammedAt, undefined);
}

const wings = () => w.liveEnemies().filter(n => n.def.sprite === 'b_peng_wing');
function chooseSeal(take = true) {
  phase(3, 'KUN', 3);
  until(() => w.bossE?.data.offer);
  if (take) circle(w.liveEnemies().find(n => n.data.sign === 1), 66);
  until(() => w.currentCheckpoint === 'PENG' && cue('sealDuel'), 4500);
  assert.equal(w.chapterPath.skySeal, take ? 1 : undefined);
}

function counter(dir) {
  const n = cue('sealDuel'), boss = w.bossE, before = boss.hp;
  if (dir) line(n.x-dir*108, n.y, n.x+dir*108, n.y);
  else circle(n, 71);
  until(() => n.dead || n.data.pinned);
  return {damage: before-boss.hp, wing: wings().find(x => x.data.pin === n), seal: n};
}

for (const dir of [-1, 1]) {
  chooseSeal();
  const {damage, wing, seal} = counter(dir);
  assert.equal(damage, 0, '投翼不应同时伤及本体');
  assert(wing && wing.mirror === (dir > 0), '敌印必须落在笔锋指向的一翼');
  assert(wing.hpFrac < 1);
  assert.equal(wings().find(n => n !== wing).hpFrac, 1);
  // 鹏先用左翼。封左须消掉这一拍，封右须留下印记且不影响左翼。
  let beams = 0;
  until(() => {
    beams = Math.max(beams, w.lasers.filter(b => !b.dead && b.o.follow?.data.bodyPhase === 'wing').length);
    return cue('sealDuel');
  }, 360);
  assert.equal(beams, dir < 0 ? 0 : 2);
  assert.equal(seal.dead, dir < 0);
  counter(dir);
  assert(wing.dead && seal.dead && !wing.data.pin, '连续两次投向同侧应断翼并回收印记');
  assert.equal(wings().length, 1);
  until(() => cue('sealDuel'));
  assert(counter(dir).damage > 0, '投向已断的一侧应改为反击本体');
  until(() => cue('arrayEye'));
  assert.deepEqual(w.chapterPath.brokenWings, [dir < 0, dir > 0]);
}

chooseSeal();
const loop = counter(0);
assert(loop.damage > 0 && !loop.wing, '圈印应直接反击本体');
chooseSeal(false);
const miss = counter(-1);
assert(!miss.wing && wings().every(wing => wing.hpFrac === 1), '未夺印不能横投');
assert(miss.seal.data.volley.counterAt == null && w.bullets.list.length > 0, '未夺印时敌印仍应正常出招');
console.log('蜃延迟选岸、双向拉珠、六点跟船无伤及鹏左右投印、断翼继承、圈印、未夺印均通过。');

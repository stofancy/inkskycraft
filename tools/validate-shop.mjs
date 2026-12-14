// node tools/validate-shop.mjs。在内存中加载商店、墨池与反击，省去浏览器和渲染器。
import assert from 'node:assert/strict';
import { build } from 'vite';

const [{ output }] = await build({
  configFile: false, logLevel: 'error',
  plugins: [{
    name: 'shop-check', enforce: 'pre',
    transform(code, id) {
      if (id.endsWith('/src/game/shop.ts')) return code + "\nexport { Progression } from './progression'; export { Riposte } from './riposte';";
    },
  }],
  build: { write: false, minify: false, lib: { entry: 'src/game/shop.ts', formats: ['es'], fileName: 'shop' } },
});
globalThis.WebGL2RenderingContext = {};
const { ShopSystem, SHOP_GOODS, Progression, Riposte } =
  await import('data:text/javascript;base64,' + Buffer.from(output[0].code + '\n//# sourceURL=shop-check.mjs').toString('base64'));

function setup(talents = ['W1']) {
  const player = { x: 450, y: 850, alive: true, hitR: 3, ink: .6, invuln: 0, bombT: 0,
    power: 3, missile: 1, bombs: 3, lives: 3, weapon: 'purple' };
  const noop = () => {};
  const world = { stageIndex: 1, player, trial: null, brush: { active: false },
    enemies: [], targetable: e => !e.dead && !e.invulnerable, companions: { canPursue: () => true, supply: () => true },
    items: { list: [] }, bullets: { list: [] }, nearestEnemy: () => world.enemies[0],
    damage(e, n) { e.hp -= n; }, audio: { sfx: noop }, sfx: noop, ui: { popup: noop },
    fx: { shockwave: noop, gold: noop, glowSplat: noop, burst: noop } };
  world.riposte = new Riposte(world);
  const progression = new Progression(world);
  progression.brushLevel = progression.bombLevel = 2;
  for (const id of talents) progression.talents.set(id, 1);
  const shop = new ShopSystem(world, progression, world.companions);
  return { world, player, progression, shop };
}

const checked = new Set();
function buy(shop, id) {
  const offer = shop.offers.find(g => g.id === id);
  assert.ok(offer, id);
  const balance = shop.credits;
  assert.equal(shop.purchase(id), true);
  assert.equal(shop.purchase(id), false);
  assert.equal(shop.credits, balance - offer.cost);
  assert.equal(offer.count, 0);
  checked.add(id);
}

// 真实六次访问，每站仅带走一件。只花券，不改选色或清空背包。
{
  const { shop, world, player } = setup();
  const shelves = new Set(), balances = [];
  for (const id of [-1, 0, 2.3, 5, NaN]) assert.deepEqual(shop.offerChapter(id), []);
  assert.equal(shop.credits, 0);
  for (const stage of [1, 2, 3]) {
    const bag = shop.carried;
    world.stageIndex = stage;
    shop.resetStage();
    assert.deepEqual(shop.carried, bag);
    for (const chapter of [2, 4]) {
      const goods = shop.offerChapter(chapter);
      const ids = goods.map(g => g.id);
      assert.equal(new Set(ids).size, 3);
      assert.ok(goods.every(g => g.reason && g.description));
      shelves.add(ids.join());
      balances.push(shop.credits);
      assert.equal(shop.offerChapter(chapter), goods);
      assert.equal(shop.offerChapter(4), goods);
      assert.equal(shop.credits, balances.at(-1));
      assert.equal(shop.purchase('switch-seal'), false);
      const item = goods.filter(g => g.cost <= shop.credits).sort((a, b) => b.cost - a.cost)[0];
      buy(shop, item.id);
      assert.deepEqual(shop.offerChapter(2), []);
      assert.equal(player.weapon, 'purple');
    }
  }
  assert.equal(shelves.size, 6);
  assert.equal(shop.state.purchases, 6);
  assert.deepEqual(balances, [3, 2, 3, 3, 4, 2]);
  shop.resetRun();
  assert.deepEqual(shop.carried, []);
  assert.equal(shop.state.purchases, 0);
  assert.equal(shop.credits, 0);
}

// 连续保留的上限为 6 券。不能靠重入或乱序访问重复领券。
{
  const { shop } = setup();
  shop.offerChapter(2);
  shop.skip();
  shop.offerChapter(4);
  shop.skip();
  shop.resetStage();
  shop.offerChapter(2);
  assert.equal(shop.credits, 6);
}

// 买不起的组合留到下一站。升级不清空已有经验。储墨匣只在真正缺墨、收笔后触发一次。
{
  const { shop, progression: g, player: p, world: w } = setup();
  g.brushXP = 17;
  assert.equal(shop.offerChapter(2)[0].id, 'return-scroll');
  assert.equal(shop.purchase('brush-kit'), false);
  shop.skip();
  assert.equal(shop.credits, 3);
  shop.offerChapter(4);
  assert.equal(shop.credits, 5);
  buy(shop, 'brush-kit');
  assert.deepEqual([g.brushLevel, g.brushXP], [3, 17]);
  shop.resetStage();
  p.ink = .2;
  w.brush.active = true;
  shop.update(1);
  assert.equal(p.ink, .2);
  w.brush.active = false;
  shop.update(1);
  assert.equal(p.ink, 1);
  p.ink = .2;
  shop.update(1);
  assert.equal(p.ink, .2);
  assert.deepEqual(shop.carried, []);
}

const line = [350, 500, 550, 500];
const circle = [370, 410, 530, 410, 530, 590, 370, 590];
{
  const { shop, player, world } = setup();
  shop.offerChapter(2);
  buy(shop, 'return-scroll');
  shop.onBrushRelease(line, 0, 0, 0, []);
  assert.equal(shop.state.returnCharges, 3);
  for (let i = 0; i < 3; i++) {
    player.ink = .5;
    shop.onBrushRelease(line, 1, 0, 0, []);
    assert.equal(player.ink, .8);
  }
  assert.deepEqual(shop.carried, []);
  world.stageIndex = 3;
  shop.resetStage();
  shop.offerChapter(2);
  buy(shop, 'burst-seal');
  world.enemies.push({ x: 450, y: 500, hp: 400, radius: 15 });
  shop.onBrushRelease(line, 0, 1, 0, []);
  shop.onBrushRelease(line, 1, 0, 0, []);
  assert.equal(shop.state.rushCharges, 1);
  assert.equal(player.ink, 1);
  for (let i = 0; i < 60; i++) world.riposte.update(1 / 60);
  assert.ok(world.enemies[0].hp < 400);
}

{
  const { shop, progression: g, world: w } = setup(['W2']);
  assert.equal(shop.offerChapter(2)[0].id, 'seal-pin');
  buy(shop, 'seal-pin');
  shop.onBrushRelease(line, 1, 0, 0, []);
  w.trial = {};
  shop.onBrushRelease(circle, 0, 0, 1, [circle]);
  assert.equal(shop.state.sealCharges, 2);
  w.trial = null;
  shop.onBrushRelease(circle, 0, 0, 0, [circle]);
  w.enemies.push({ x: 450, y: 500, hp: 90, radius: 18, def: {}, data: {} });
  w.bullets.list.push({ x: 450, y: 500 });
  g.update(.5);
  assert.equal(w.enemies[0].hp, 77);
  assert.ok(w.bullets.list[0].dead);
  assert.equal(shop.state.sealCharges, 1);
}

// 满级、满库存、无伙伴下仍有三件不同的货。临时升满时，结账会拦掉无效采购。
{
  const { world: w, player: p, progression: g, shop } = setup(['W3']);
  shop.offerChapter(2);
  Object.assign(p, { missile: 4, power: 8, bombs: 7 });
  g.brushLevel = g.bombLevel = 5;
  w.companions.canPursue = () => false;
  assert.equal(shop.purchase('arrow-kit'), false);
  assert.equal(shop.credits, 3);
  shop.skip();
  for (const stage of [1, 2, 3]) {
    w.stageIndex = stage;
    if (stage > 1) shop.resetStage();
    for (const chapter of stage === 1 ? [4] : [2, 4]) {
      const goods = shop.offerChapter(chapter);
      assert.equal(new Set(goods.map(g => g.id)).size, 3);
      assert.ok(goods.every(g => ['ink-cache', 'return-scroll', 'seal-pin', 'blank-charm', 'burst-seal', 'heart-knot'].includes(g.id)));
      buy(shop, goods.find(g => g.cost <= shop.credits).id);
    }
  }
}

// 观察升级、计时、合击失败重试和护符消耗。
for (const [stage, chapter, id] of [[1, 2, 'arrow-kit'], [1, 4, 'heart-knot'], [2, 2, 'forge'], [2, 4, 'bomb-kit'],
  [2, 2, 'magnet-spool'], [2, 4, 'partner-supply']]) {
  const { shop, world: w, progression: g, player: p } = setup([]);
  w.stageIndex = stage;
  shop.credits = 3;
  shop.offerChapter(chapter);
  buy(shop, id);
  shop.resetStage();
  if (id === 'arrow-kit') assert.equal(p.missile, 2);
  if (id === 'forge') assert.deepEqual([p.power, p.missile], [4, 2]);
  if (id === 'bomb-kit') assert.deepEqual([p.bombs, g.bombLevel], [5, 3]);
  if (id === 'magnet-spool') {
    w.items.list.push({ x: 30, y: 30 });
    shop.update(.5);
    assert.ok(w.items.list[0].homing);
    assert.equal(shop.state.magnetSeconds, 59.5);
  }
  if (id === 'partner-supply') {
    const close = { x: 450, y: 620, hp: 25, def: {} };
    const boss = { x: 450, y: 190, hp: 400, def: { boss: {} } };
    const wing = { x: 280, y: 240, hp: 60, def: {}, parent: boss };
    const hinge = { x: 280, y: 290, hp: 70, def: {}, parent: wing };
    w.enemies.push(boss, wing, hinge);
    const called = [];
    w.companions.supply = (_, target) => { called.push(target); return false; };
    shop.update(1);
    assert.deepEqual(called, [], '远处未命中的首领不能触发');
    w.lastWeaponTarget = boss;
    boss.invulnerable = true;
    shop.update(1);
    assert.deepEqual(called, [], '无敌阶段保留补给');
    boss.invulnerable = false;
    shop.update(1);
    w.lastWeaponTarget = wing;
    shop.update(1);
    p.thunderLock = hinge;
    shop.update(1);
    p.thunderLock = undefined;
    assert.deepEqual(called, [boss, wing, hinge], '命中首领部件时追打对应部件，紫电跟随首雷');
    assert.equal(shop.state.assistCharges, 1);
    w.enemies.push(close);
    w.lastWeaponTarget = null;
    w.companions.supply = () => false;
    shop.update(1);
    assert.equal(shop.state.assistCharges, 1);
    w.companions.supply = (_, target) => { called.push(target); return true; };
    shop.update(1);
    assert.equal(shop.state.assistCharges, 0);
    shop.update(1);
    assert.deepEqual(called, [boss, wing, hinge, close], '空闲伙伴接敌后只消耗一次');
  }
  if (id === 'heart-knot') {
    assert.equal(p.lives, 4);
    w.bullets.list.push({ x: 450, y: 850, radius: 6 }, { x: 480, y: 850, radius: 6, hard: true });
    p.invuln = .1;
    shop.interceptWard();
    assert.equal(shop.state.wardCharges, 1);
    p.invuln = 0;
    shop.interceptWard();
    assert.equal(shop.state.wardCharges, 0);
    assert.equal(p.invuln, 1);
    assert.ok(w.bullets.list[0].dead && !w.bullets.list[1].dead);
  }
  assert.equal(p.weapon, 'purple');
}
assert.deepEqual(checked, new Set(SHOP_GOODS.map(g => g.id)));
console.log('三幕六店通过，已采购并检查 ' + checked.size + ' 种货物。');

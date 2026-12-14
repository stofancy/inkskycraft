// node tools/validate-boss-waves.mjs。复查贴身接潮、引雷时的预警、弹道和伤害。
import assert from 'node:assert/strict';
import { build } from 'vite';

const entry = 'boss-waves';
const [{ output }] = await build({
  configFile: false, logLevel: 'error', define: {'import.meta.url': JSON.stringify(import.meta.url)},
  build: { write:false, lib:{entry, formats:['es'], fileName:'waves'} },
  plugins: [{ name:entry, resolveId: id => id.endsWith('/'+entry) ? entry : null, load: id => id !== entry ? null : `
    export { World } from '/src/game/world.ts';
    export { Mirage, Pagoda } from '/src/stages/stage2_boss.ts';
    export { Leigong } from '/src/stages/stage3_leigong.ts';
    export { RIVER_BOSSES } from '/src/art/lamp-river.ts';
    export { LEIGONG_SPRITES } from '/src/art/leigong.ts';
  ` }],
});
globalThis.WebGL2RenderingContext = {};
globalThis.matchMedia = () => ({ matches:false });
const { World, Mirage, Pagoda, Leigong, RIVER_BOSSES, LEIGONG_SPRITES } =
  await import('data:text/javascript;base64,' + Buffer.from(output[0].code).toString('base64'));
const sprites = new Map([...RIVER_BOSSES, ...LEIGONG_SPRITES].map(s => [s.id, s]));
const quiet = new Proxy({}, {get: () => () => {}});
const renderer = new Proxy({
  atlas: {get: id => ({id, radius:0, anchors:{}, ...sprites.get(id), frames:[{}], maskR:0})},
  bgParams: Array.from({length:4}, () => [0,0,0,0]), post: {shake:[0,0], waves:[]},
}, {get: (o, k) => o[k] ?? quiet});
const input = {axisX:0, axisY:0, pressed:()=>false, down:()=>false, consume:()=>false};
const w = new World(renderer, quiet, quiet, input);
const p = w.player;
const cue = name => w.enemies.find(n => !n.dead && n.data.cue === name);
const tick = (n = 1) => { while(n--) w.tick(1 / 60); };
function until(test, n = 600) {
  while (!test() && n-- > 0) tick();
  assert.ok(test(), w.t.toFixed(2) + ' ' + test);
}
function begin(def, diff, startPhase = def === Mirage ? 4 : 2) {
  w.setDifficulty(diff);
  w.newGame();
  w.resetStage();
  p.entering = p.invuln = p.bombs = input.axisX = 0;
  p.autoFire = false;
  w.root.run(w.boss(def, 450, -180, {warning:false, startPhase}));
}

for (const diff of ['easy','normal','hard']) {
  for (const def of [Pagoda, Mirage]) {
    begin(def, diff);
    until(() => cue('tide'));
    const { target } = cue('tide').data;
    p.x = target.x; p.y = target.y - 2;
    until(() => cue('tide')?.data.ebb);
    const { start, warn, angles } = cue('tide').data.ebb;
    assert.equal(w.bulletCount(), 0);
    until(() => w.bulletCount(), 90);
    assert.ok(w.t - start >= warn && warn >= .8);
    assert.equal(w.bulletCount(), angles.length);
    for (const a of [...angles, Math.PI / 2]) assert.ok(w.bullets.list.some(b => Math.abs(b.angle - a) < 1e-5));
    tick(130);
    assert.ok(p.lives === p.startLives && p.alive && !target.invulnerable && !target.parent.data.tideTurned);

    // 固定中央弹与预告一致。留在线上会中弹，预警结束前移动四帧就能闪开。
    for (const dodge of [true, false]) {
      begin(def, diff);
      until(() => cue('tide')?.data.ebb);
      const n = cue('tide').data.target;
      p.x = n.x; p.y = n.y + 230;
      tick(31);
      if (dodge) { input.axisX = 1; tick(4); input.axisX = 0; }
      until(() => !p.alive || w.bullets.list.some(b => b.y > p.y + 30), 240);
      assert.equal(p.alive, dodge);
    }

    begin(def, diff);
    w.rescued = 4;
    until(() => cue('tide'));
    const boat = cue('tide'), body = w.bossE;
    p.x = boat.x; p.y = boat.y + 155;
    until(() => body.data.tideTurned, 120);
    assert.ok(p.alive && body.hp === 0 && !w.bulletCount());
  }

  for (const dodge of [true, false]) {
    begin(Leigong, diff);
    until(() => cue('drumBeat'));
    const drum = cue('drumBeat'), { start, warn } = drum.data.beat;
    p.x = drum.x; p.y = drum.y + 2;
    until(() => w.bulletCount());
    assert.ok(w.t - start >= warn - 1/60 && warn >= .62);
    until(() => cue('lightning'));
    assert.equal(w.bulletCount(), 4 * Math.round(7 * w.difficulty.count));
    assert.ok(p.lives === p.startLives && p.alive && w.bullets.list.every(b => b.dx * (b.x - drum.x) > 0));
    until(() => cue('lightning')?.data.weakWeapon === 'red');
    if (dodge) { input.axisX = 1; tick(21); input.axisX = 0; }
    until(() => !p.alive || drum.hp < drum.maxHp, 150);
    assert.equal(p.alive, dodge);
    if (!dodge) assert.equal(w.lastImpact?.kind, 'laser');
  }
  // 抬锤和选边同时发生，非致命援雷只有选对锤才截招。选错边必须仍能观察到落锤和紫雷。
  for (const intercept of [true, false]) {
    begin(Leigong, diff, 1);
    w.recordRescue(3);
    until(() => cue('stormAid') && w.lasers.length);
    const beam = w.lasers[0], raised = beam.o.follow;
    const other = w.enemies.find(n => n !== raised && n.def.sprite === 'm_leigong_hammer');
    assert.ok(raised.frame && !other.frame && raised.x < other.x);
    const target = intercept ? raised : other;
    p.x = target.x; p.y = 800;
    until(() => !cue('stormAid'));
    assert.ok(!target.dead && target.hp < target.maxHp);
    if (intercept) {
      until(() => beam.dead, 4);
      assert.ok(!beam.firedSfx && w.bossE.data.hudHint.includes('援雷截锤'));
      until(() => !raised.frame);
      assert.equal(w.bulletCount(), 0);
    } else {
      until(() => cue('hammerFork'));
      assert.ok(beam.firedSfx && raised.hp === raised.maxHp);
      until(() => w.bulletCount() > 0);
    }
    assert.ok(p.alive && p.lives === p.startLives);
  }
  console.log(diff, '退潮、四舟反潮、援雷截锤与错手、引雷撤离、落雷命中通过');
}

// node tools/validate-sparrow.mjs。固定对胸输出比较破招收益，不估算实战命中率。无绘制、像素掩模和受击。
import assert from 'node:assert/strict';
import { runnerImport } from 'vite';

globalThis.WebGL2RenderingContext = {};
globalThis.matchMedia = () => ({ matches: false });
const entry = 'sparrowProbe';
const { module: { World, Sparrow, ALL_SPRITES } } = await runnerImport(entry, {
  configFile: false, plugins: [{
    name: entry, resolveId: id => id === entry ? entry : null,
    load: id => id === entry ? `
      export { World } from '/src/game/world.ts';
      export { Sparrow } from '/src/stages/stage1_boss.ts';
      export { ALL_SPRITES } from '/src/art/index.ts';
    ` : null,
  }],
});
const sprites = new Map(ALL_SPRITES.map(s => [s.id, s]));
const quiet = new Proxy({}, { get: () => () => {} });
const renderer = new Proxy({
  atlas: { get: id => ({ id, radius: 0, anchors: {}, ...sprites.get(id), frames: [{}], maskR: 0 }) },
  bgParams: Array.from({ length: 4 }, () => [0, 0, 0, 0]), post: { shake: [0, 0], waves: [] },
}, { get: (o, k) => o[k] ?? quiet });
const input = { device: 'keyboard', axisX: 0, axisY: 0, down: () => false, pressed: () => false, consume: () => false, weaponPick: () => null };

function run(phase, dps, counter = false, armor = 0) {
  const w = new World(renderer, quiet, quiet, input);
  w.setDifficulty('normal');
  w.newGame();
  w.resetStage();
  w.currentCheckpoint = 'SPARROW';
  if (phase === 2 && counter) w.recordRescue(3);
  if (armor) w.chapterPath.cloudShip = { armor, release: 'free' };
  Object.assign(w.player, { x: 450, y: 925, entering: 0, invuln: 999, autoFire: false, ink: 1 });
  w.root.run(w.boss(Sparrow, 450, -230, { warning: false, startPhase: phase, music: false }));
  let frames = 0, hp = 1, wasOpen = false, opened = false, waves = 0;
  for (let i = 0; i < 1500; i++) {
    w.tick(1 / 60);
    const b = w.bossE;
    if (!w.bossPhaseLimit || w.activeBossPhase !== phase) {
      if (!frames) continue;
      if (b.data.phaseCursor === phase) assert.equal(b.data.shotArmor, undefined);
      if (counter && dps) assert(opened, '破招没露出红心');
      if (phase === 6 && !dps) assert(waves >= 2);
      return { time: frames / 60, hp };
    }
    frames++;
    if (phase === 6 && !dps && b.data.shotArmor > 1 && !wasOpen) {
      const beak = b.anchor('beak');
      const aim = w.aim(beak.x, beak.y);
      const fresh = w.bullets.list.filter(e => !e.dead && e.age < .7);
      assert(fresh.length > 2);
      assert.equal(fresh.filter(e => Math.abs(e.angle - aim) < .01).length,
        waves++ % 2 ? 0 : 2, '返光应交替瞄准旧机位和让出中缝');
    }
    wasOpen = b.data.shotArmor > 1;
    opened ||= wasOpen;
    if (counter) {
      // 部件按一次基础圈伤单独结算。诱撞与回援通过改变机位触发。
      if (frames === 70 && [1, 4, 5].includes(phase)) {
        for (const e of b.children) {
          if (e.invulnerable || (e.def.sprite === 'b_sparrow_wing') !== (phase === 1)) continue;
          w.damage(e, 160, e.x, e.y, true, 'ink');
        }
      }
      const sail = w.liveEnemies().find(e => e.data.cloudEscort)?.data.cloudEscort.counter;
      if (sail) w.player.x = sail.x;
      if (phase === 3) {
        const post = w.liveEnemies().find(e => e.def.sprite === 's2_node');
        if (post) w.player.x = post.data.weakWeapon === 'red' ? 450 : post.x;
      }
      if (phase === 6 && frames === 126) {
        // 在鸟喙下圈回飞出的两排紫弹，笔画不接触胸核。
        assert(w.brush.pointerDown(1, 220, 404));
        w.brush.pointerMove(1, 490, 404);
        w.brush.pointerMove(1, 490, 550);
        w.brush.pointerMove(1, 220, 550);
        w.brush.pointerMove(1, 220, 404, true);
        assert(w.riposte.count > 0);
      }
    }
    if (dps) w.damage(b, dps / 60, b.x, b.y, true, 'neutral');
    hp = b.hpFrac;
  }
  throw Error('守晨未完成第 ' + phase + ' 段');
}

for (let phase = 1; phase <= 6; phase++) {
  const steady = run(phase, 75), active = run(phase, 75, true), low = run(phase, 25, true);
  const timeout = run(phase, 0);
  console.log(phase, '持续射击、主动破招、低配破招、超时', [steady, active, low, timeout].map(s => s.time.toFixed(2)));
  assert(steady.hp === 0 && active.hp === 0 && low.hp === 0 && timeout.hp === 1);
  assert(active.time < steady.time && steady.time < timeout.time);
}
for (const [armor, hp] of [[0, .49], [49, .41], [50, .33]]) {
  assert(Math.abs(run(2, 0, true, armor).hp - hp) < 1e-6, '三人拆桩或余帆回击伤害异常');
}

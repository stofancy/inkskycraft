// node tools/probe-paper.mjs。测纸龙各段的出手机会，不推断玩家行为概率。
// 无敌、固定站位、静音、停用绘制和像素掩模。正式碰撞另跑 validate-paper.mjs。
import { build } from 'vite';
import assert from 'node:assert/strict';

const entry = 'paper-tests';
const [{ output }] = await build({
  configFile: false, logLevel: 'error', define: { 'import.meta.url': JSON.stringify(import.meta.url) },
  build: { write: false, lib: { entry, formats: ['es'], fileName: 'test' } },
  plugins: [{ name: entry, resolveId: id => id.endsWith('/' + entry) ? entry : null, load: id => id !== entry ? null : `
    export { World } from '/src/game/world.ts';
    export { Serpent } from '/src/stages/stage1_boss.ts';
    export { ALL_SPRITES } from '/src/art/index.ts';` }],
});
globalThis.WebGL2RenderingContext = {};
globalThis.matchMedia = () => ({ matches: false });
const { World, Serpent, ALL_SPRITES } = await import('data:text/javascript;base64,' + Buffer.from(output[0].code).toString('base64'));
const defs = new Map(ALL_SPRITES.map(s => [s.id, s]));
const quiet = new Proxy({}, { get: () => () => {} });
const renderer = new Proxy({
  post: { shake: [0, 0], waves: [] },
  atlas: { get: id => ({ id, radius: 0, anchors: {}, ...defs.get(id), frames: [{}], maskR: 0 }) },
  bgParams: Array.from({ length: 4 }, () => [0, 0, 0, 0]),
}, { get: (o, k) => o[k] ?? quiet });

function sample(phase, level, difficulty, weapon, offset, x, y, combo) {
  const pressed = new Set();
  const input = {
    device: 'keyboard', axisX: 0, axisY: 0, down: () => false, weaponPick: () => null,
    pressed: key => pressed.has(key), consume: key => pressed.delete(key),
  };
  const w = new World(renderer, quiet, quiet, input);
  w.setDifficulty(difficulty);
  w.newGame();
  w.resetStage();
  w.currentCheckpoint = 'SERPENT';
  Object.assign(w.player, { x, y, entering: 0, invuln: 999, autoFire: combo, power: combo ? 4 : 1, bombs: 3 });
  w.player.setWeapon(weapon);
  w.progression.bombLevel = level;
  if (combo) for (const id of ['I2', 'I4']) w.progression.talents.set(id, 1);
  w.root.run(w.boss(Serpent, 450, -100, { warning: false, startPhase: phase, music: false }));
  let cast = 0, seen = false, stamp = false, broken = false, activated = false;
  for (let n = 0; n < 900; n++) {
    // 本轮无警告的入场在 2.28 秒。保留负偏移以检查提前泼墨的余波。
    if (!cast && w.t >= 2.28 + offset) {
      cast = w.t;
      pressed.add('bomb');
    }
    w.tick(1 / 60);
    pressed.clear();
    activated ||= !!w.mantra.cast;
    const battle = w.bossE?.data.paperBattle;
    if (battle?.phase === phase) {
      seen = true;
      stamp ||= !!battle.register?.stamp;
      broken ||= w.bossE.hp <= 0;
    }
    if (cast && !w.mantra.cast && w.t > cast + .1 && w.t > 5) break;
  }
  assert.ok(activated && seen, '必须实际出招且进入指定阶段');
  return { broken, beforeStamp: phase === 3 && broken && !stamp };
}

for (const combo of [false, true]) {
  for (const phase of combo ? [2, 3] : [2, 3, 4]) {
    const stats = { combo, phase, samples: 0, red: 0, blue: 0, purple: 0, beforeStamp: 0, positions: {} };
    for (const level of combo ? [5] : [1, 2, 3, 5])
    for (const diff of ['normal', 'easy', 'hard'])
    for (const weapon of ['red', 'blue', 'purple'])
    for (const offset of [-1, -.5, -.2, 0, .1, .5])
    for (const x of [450, 760])
    for (const y of combo ? [1050, 680] : [1050]) {
      const result = sample(phase, level, diff, weapon, offset, x, y, combo);
      stats.samples++;
      if (result.broken) stats[weapon]++;
      if (result.beforeStamp) {
        stats.beforeStamp++;
        const key = [x, y].join(',');
        stats.positions[key] = (stats.positions[key] ?? 0) + 1;
      }
    }
    console.log(JSON.stringify(stats));
  }
}

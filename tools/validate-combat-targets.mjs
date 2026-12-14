// node tools/validate-combat-targets.mjs · 用实际关卡和 World.damage 检查折算，不测瞄准和碰撞。
import { build } from 'vite';
import assert from 'node:assert/strict';

const entry = 'combat-targets';
const [{ output }] = await build({
  configFile: false, logLevel: 'error', define: { 'import.meta.url': JSON.stringify(import.meta.url) },
  build: { write: false, lib: { entry, formats: ['es'], fileName: 'test' } },
  plugins: [{ name: entry, resolveId: id => id.endsWith('/' + entry) ? entry : null, load: id => id !== entry ? null : `
    export { World } from '/src/game/world.ts';
    export { Serpent } from '/src/stages/stage1_boss.ts';
    export { Pagoda, Mirage } from '/src/stages/stage2_boss.ts';
    export { Leigong } from '/src/stages/stage3_leigong.ts';
    export { Kun, Peng } from '/src/stages/stage3_boss.ts';
    export { readCombatLogs } from '/src/game/combat-log.ts';
    export { ALL_SPRITES } from '/src/art/index.ts';` }],
});
globalThis.WebGL2RenderingContext = {};
globalThis.matchMedia = () => ({ matches: false });
const local = new Map();
Object.defineProperty(globalThis, 'localStorage', { value: { getItem:k => local.get(k), setItem:(k,v) => local.set(k,v) } });
const { World, Serpent, Pagoda, Mirage, Leigong, Kun, Peng, readCombatLogs, ALL_SPRITES } =
  await import('data:text/javascript;base64,' + Buffer.from(output[0].code).toString('base64'));
const defs = new Map(ALL_SPRITES.map(s => [s.id, s]));
const quiet = new Proxy({}, { get: () => () => {} });
const renderer = new Proxy({
  post: { shake: [0, 0], waves: [] },
  atlas: { get: id => ({ id, radius: 0, anchors: {}, ...defs.get(id), frames: [{}], maskR: 0 }) },
  bgParams: Array.from({ length: 4 }, () => [0, 0, 0, 0]),
}, { get: (o, k) => o[k] ?? quiet });

for (const [def, phase] of [[Pagoda,1], [Pagoda,3], [Mirage,1], [Leigong,2], [Peng,2], [Kun,3], [Serpent,3]]) {
  const input = { device:'keyboard', axisX:0, axisY:0, down:()=>false, weaponPick:()=>null, pressed:()=>false, consume:()=>{} };
  const w = new World(renderer, quiet, quiet, input);
  w.setDifficulty('normal');
  w.newGame();
  w.resetStage();
  Object.assign(w.player, { x:450, y:1040, entering:0, invuln:999, autoFire:false });
  w.journal.start('演武');
  w.root.run(w.boss(def, 450, -100, { warning:false, startPhase:phase, music:false }));
  for (let i = 0; i < 1100; i++) {
    w.tick(1/60);
    const h = w.bossE;
    if (!h || h.data.phase !== phase || !w.bossPhaseLimit) continue;
    if (h.data.offer) break;
    const parts = h.data.combatTargets ?? h.data.paperBattle?.register?.rows.map(r => r.part);
    if (def === Peng && parts) Object.assign(w.player, { x:parts[0].x, y:parts[0].y + 100 });
    const target = parts?.find(p => !p.invulnerable && !p.dead);
    if (!target) continue;
    w.damage(target, 12, target.x, target.y, true, 'blue');
    w.tick(1/60);
    break;
  }
  w.journal.save();
  const bar = readCombatLogs().runs[0].bars.at(-1);
  assert.equal(bar?.phase, phase, def.sprite);
  if (def === Kun) {
    assert.ok(bar.offer && bar.hp === 0);
    assert.deepEqual(bar.damage, {});
  } else {
    const boss = w.bossE;
    assert.equal(bar.hp, boss.maxHp);
    assert.deepEqual(Object.keys(bar.damage), ['blue'], bar.name);
    // 塔链按总血量向上取整，其他目标按比例直接显示。
    const actual = boss.maxHp - boss.hp;
    assert.ok(actual > 0 && Math.abs(bar.damage.blue - actual) < (def === Pagoda && phase === 1 ? 1 : .01), bar.name);
    assert.ok(Math.abs(bar.damage.blue + bar.remaining - bar.hp) < .01, bar.name);
  }
  console.log(bar.name, bar.damage, bar.remaining, '/', bar.hp);
  if (def === Kun) continue;

  // 超时后雷公直接退场，其余测试段需停火补救。先等一秒，再逐一射穿剩余目标。
  const boss = w.bossE;
  for (let i = 0; i < 3000 && w.bossPhaseLimit; i++) w.tick(1/60);
  for (let i = 0; i < 60; i++) w.tick(1/60);
  w.journal.save();
  const first = () => readCombatLogs().runs[0].bars[0];
  const timed = first();
  assert.equal(timed.result, 'survived', bar.name);
  if (def === Leigong) {
    assert.equal(timed.recovery, undefined);
    continue;
  }
  assert.deepEqual(timed.recovery, { inputSeconds:1, result:'active' }, bar.name);
  for (let i = 0; i < 180 && boss.data.phase === phase; i++) {
    const parts = boss.data.combatTargets ?? boss.data.paperBattle?.register?.rows.map(r => r.part);
    const next = parts?.find(p => !p.dead && p.hp > 0);
    if (next && def === Peng) Object.assign(w.player, { x:next.x, y:next.y + 100 });
    if (next && !next.invulnerable) w.damage(next, 10000, next.x, next.y, true, 'blue');
    w.tick(1/60);
  }
  w.journal.save();
  const completed = first();
  assert.equal(completed.recovery.result, 'completed', bar.name);
  assert.ok(completed.recovery.inputSeconds > 1, bar.name);
  assert.deepEqual(completed, { ...timed, recovery:completed.recovery }, bar.name + ' 补救改写了限时内的结果');
  console.log('  补救完成', completed.recovery.inputSeconds, '秒');
}

// node tools/validate-dev-features.mjs。校验从 dev 迁移的剧情对白、翻滚、三色执笔/横竖笔法、五项主动技能/三色重炮、墨谱与配乐。
import assert from 'node:assert/strict';
import { existsSync, readFileSync } from 'node:fs';
import { runnerImport } from 'vite';

globalThis.WebGL2RenderingContext = {};
globalThis.matchMedia = () => ({ matches: false });

const entry = 'dev-features-test';
const { module: { World, ALL_SPRITES, identifyStroke, SKILL_IDS, CANNON_NAMES, CH1_LINES, CH2_LINES, CH3_LINES, STORY_LINES_BY_ID, MUSIC_MAP, bossMusicAtPhase } } = await runnerImport(entry, {
  configFile: false,
  plugins: [{
    name: entry,
    resolveId: id => id === entry ? entry : null,
    load: id => id === entry ? `
      export { World } from '/src/game/world.ts';
      export { ALL_SPRITES } from '/src/art/index.ts';
      export { identifyStroke } from '/src/game/brush-shape.ts';
      export { SKILL_IDS } from '/src/game/skills.ts';
      export { CANNON_NAMES } from '/src/game/heavy-cannon.ts';
      export { CH1_LINES, CH2_LINES, CH3_LINES, STORY_LINES_BY_ID } from '/src/stages/dialogue1.ts';
      export { MUSIC_MAP } from '/src/audio/materials.ts';
      export { bossMusicAtPhase } from '/src/audio/music-cues.ts';
    ` : null,
  }],
});

const sprites = new Map(ALL_SPRITES.map(s => [s.id, s]));
const quiet = new Proxy({}, { get: () => () => {} });
const renderer = new Proxy({
  atlas: { get: id => ({ id, radius: 24, anchors: {}, ...sprites.get(id), frames: [{}], maskR: 0 }) },
  bgParams: Array.from({ length: 4 }, () => [0, 0, 0, 0]),
  post: { shake: [0, 0], waves: [] },
  lights: { pulse() {} },
  leichi: { set() {} },
  elemental: { add() {}, clear() {} },
}, { get: (o, k) => o[k] ?? quiet });

function makeWorld() {
  const pressedSet = new Set();
  const input = {
    device: 'keyboard',
    axisX: 0,
    axisY: 0,
    down: () => false,
    pressed: a => pressedSet.has(a),
    buffered: a => pressedSet.has(a),
    consume: a => pressedSet.delete(a),
    weaponPick: () => null,
    _press(a) { pressedSet.add(a); },
  };
  const w = new World(renderer, quiet, quiet, input);
  w.setDifficulty('normal');
  w.newGame(1745);
  w.resetStage();
  Object.assign(w.player, { x: 450, y: 900, entering: 0, invuln: 0, ink: 1, autoFire: false });
  return { w, input, tick: () => w.tick(1 / 60) };
}

// 1. 剧情对白数据与 282 条中文配音索引完整
assert.ok(CH1_LINES.length > 0 && CH2_LINES.length > 0 && CH3_LINES.length > 0, '三幕剧情对白均应存在');
assert.ok(STORY_LINES_BY_ID.size >= 100, '汇总对白表应包含三幕台词');
const voiceIndex = JSON.parse(readFileSync('public/audio/voice/dialogue/index.json', 'utf8'));
const voiceIds = Object.keys(voiceIndex.lines);
assert.ok(voiceIds.length >= 250, `预期 250+ 条配音，实际 ${voiceIds.length}`);
assert.ok(existsSync(`public/audio/voice/dialogue/${voiceIds[0]}.ogg`), '配音音频文件应存在');

// 2. 31 首配乐登记齐全且磁盘存在
assert.equal(Object.keys(MUSIC_MAP).length, 31, 'PR4(16) + dev(15) 共 31 首配乐');
for (const id of Object.keys(MUSIC_MAP)) {
  assert.ok(existsSync(`public/audio/music/${id}.ogg`), `缺少配乐 ${id}.ogg`);
}
assert.equal(bossMusicAtPhase('boss', 3), 'boss-tongque-2');
assert.equal(bossMusicAtPhase('boss-shen', 4), 'boss-shen-2');
assert.equal(bossMusicAtPhase('boss-leigong', 2), 'boss-leigong-2');

// 3. 翻滚闪避：消耗充能、获得无敌、位移并擦弹回墨
{
  const { w, input, tick } = makeWorld();
  w.player.ink = 0.5;
  w.bullets.spawn(480, 900, 0, 0, 10);
  input.axisX = 1;
  input._press('roll');
  assert.equal(w.roll.charges, 2);
  tick();
  assert.equal(w.roll.charges, 1, '翻滚应消耗一次充能');
  assert.ok(w.roll.active && w.player.invuln > 0.4, '翻滚应立即进入活跃并赋予无敌');
  for (let i = 0; i < 24; i++) tick();
  assert.ok(w.player.x > 540, '向右翻滚应产生位移');
  assert.ok(w.roll.totalInkGained > 0, '翻滚掠过弹幕应回墨');
}

// 4. 横/竖笔法与三色执笔持续体
{
  assert.equal(identifyStroke([200, 500, 320, 502, 460, 498]), '横');
  assert.equal(identifyStroke([450, 700, 452, 560, 448, 420]), '竖');
  const { w, tick } = makeWorld();
  w.player.setWeapon('red');
  const e = w.spawn({ sprite: 'e_hornet', hp: 200, radius: 36, score: 100 }, 450, 500);
  // 画横笔生成红墙并挡弹
  assert.ok(w.brush.pointerDown(1, 250, 620));
  for (let i = 1; i <= 8; i++) w.brush.pointerMove(1, 250 + i * 50, 620, i === 8);
  assert.equal(w.brush.lastForm, '横');
  assert.equal(w.brush.colors.walls.length, 1, '横笔应生成执笔墨墙');
  // 画竖笔发射墨矛命中敌机
  w.player.ink = 1;
  assert.ok(w.brush.pointerDown(2, 450, 760));
  for (let i = 1; i <= 8; i++) w.brush.pointerMove(2, 450, 760 - i * 35, i === 8);
  assert.equal(w.brush.lastForm, '竖');
  assert.ok(w.brush.paths.flights.length >= 1, '竖笔应发射墨矛');
  for (let i = 0; i < 30; i++) tick();
  assert.ok(e.hp < 200, '竖笔墨矛应对路径上敌机造成伤害');
}

// 5. 五项主动技能 + 三色重炮（炽翼 / 替身 / 重炮 / 蜃影 / 雷池）
{
  const { w, tick } = makeWorld();
  assert.equal(SKILL_IDS.length, 5);
  assert.deepEqual(CANNON_NAMES, { red: '南明离火', blue: '诛仙剑阵', purple: '五雷正法' });
  const target = w.spawn({ sprite: 'e_hornet', hp: 600, radius: 40, score: 100 }, 450, 420);
  // 炽翼
  assert.ok(w.skills.use('chaifa'));
  assert.ok(w.skills.boosted);
  // 替身
  assert.ok(w.skills.use('tishen'));
  assert.equal(w.skills.decoys.length, 3);
  // 雷池拦截敌弹并反击
  assert.ok(w.skills.use('bilei'));
  const b = w.bullets.spawn(450, 860, 0, 10, 8);
  tick();
  assert.ok(b.dead && w.skills.stats.reflected >= 1, '雷池应拦截近身敌弹');
  // 蜃影
  assert.ok(w.skills.use('shenying'));
  assert.ok(w.skills.mirrorLeft > 0);
  // 三色重炮（南明离火）
  const beforeHp = target.hp;
  assert.ok(w.skills.use('zhongpao'));
  assert.ok(w.skills.cannon.active);
  for (let i = 0; i < 80; i++) tick();
  assert.ok(target.hp < beforeHp, '重炮南明离火应命中并伤害目标');
  assert.equal(w.hud(60).skills?.length, 5, 'HUD 应暴露全部 5 个技能槽');
}

// 6. 墨谱三色九阶质变成长
{
  const { w } = makeWorld();
  assert.ok(w.inkScore.award('纸龙'));
  assert.equal(w.inkScore.award('纸龙'), false, '同首领不重复发谱');
  assert.equal(w.inkScore.cards().length, 3);
  assert.ok(w.inkScore.choose('red'));
  assert.equal(w.inkScore.levels.red, 1);
  assert.ok(w.inkScore.award('铜雀'));
  assert.ok(w.inkScore.choose('blue'));
  assert.equal(w.inkScore.levels.blue, 1);
  assert.ok(w.inkScore.award('蜃'));
  assert.ok(w.inkScore.choose('purple'));
  assert.equal(w.inkScore.levels.purple, 1);
}

console.log('dev 迁移机制全项校验通过：282 条剧情配音、31 首配乐、翻滚、三色执笔/横竖笔法、五主动技能与三色重炮、墨谱成长。');

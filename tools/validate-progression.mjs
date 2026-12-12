// node tools/validate-progression.mjs。按正式流程走九轮三选一，重试后从同一位置取另一张牌。
import assert from 'node:assert/strict';
import { build } from 'vite';

const [{ output }] = await build({
  configFile: false, logLevel: 'error',
  build: { write: false, lib: { entry: 'src/game/progression.ts', formats: ['es'], fileName: 'progression' } },
});
globalThis.WebGL2RenderingContext = {};
const { Progression, TALENTS } = await import('data:text/javascript;base64,' + Buffer.from(output[0].code).toString('base64'));
const colors = { red: 'R1', blue: 'B1', purple: 'T1' };
const player = { weapon: 'red' };
const p = new Progression({ player, audio: { sfx() {} } });
let paths = 0;
const first = new Set(), compared = new Set();

function inspect(weapons, rows = []) {
  const i = rows.length;
  if (i === 9) { paths++; return; }
  const weapon = weapons[i % weapons.length];
  const claim = () => {
    player.weapon = weapon;
    assert.ok(p.claimChoice(Math.floor(i/3) + 1, i%3 + 1));
    return p.offerTalents().map(t => t.id);
  };
  const saved = structuredClone(p.captureGrowth());
  const cards = claim();
  const roots = [...p.talents.keys()];
  const possible = TALENTS.filter(t => !p.has(t.id) && (!t.exclusive || !p.has(t.exclusive)) &&
    (!t.requires || p.has(t.requires)) && (!t.requiresAny || t.requiresAny.some(id => p.has(id))));
  assert.equal(new Set(cards).size, 3);
  assert.equal(cards.length, 3);
  assert.ok(cards.every(id => possible.some(t => t.id === id)));
  if (!i) assert.deepEqual(cards, ['W1', 'W2', colors[weapon]]);
  if (possible.some(t => t.id.endsWith('4'))) assert.ok(cards[0].endsWith('4'));
  const prior = roots.at(-1);
  if (prior && /[12]$/.test(prior)) assert.equal(cards[0], prior[0] + '4', '刚拿到的流派应能立即进阶');
  if (i && weapon !== weapons[(i-1) % weapons.length] && !p.has(colors[weapon])) {
    assert.ok(cards.includes(colors[weapon]), '换色应能拿到对应武器');
  }
  if (i === 1 && ['W1', 'W2'].includes(roots[0])) {
    assert.ok(cards.includes('Q1'));
    first.add(roots[0]);
  }
  if (i === 2 && roots[1] === 'W4') {
    assert.ok(cards.includes('Q1') && cards.includes('Q2'), '优先重墨后可直接比较两种阵型');
    compared.add(roots[0]);
  }
  if (i >= 3 && weapons.length === 1) {
    for (const id of ['Q1', 'Q2']) {
      assert.ok(!cards.includes(id) || !rows.at(-1).includes(id) || !rows.at(-2).includes(id), '阵型不应连发三轮');
    }
  }
  if (i === 8) {
    const shown = new Set([...rows.flat(), ...cards]);
    for (const t of possible) assert.ok(shown.has(t.id), '九轮从未见到可选招式 ' + t.id);
  }
  for (const id of cards) {
    p.restoreGrowth(saved);
    assert.deepEqual(claim(), cards, '重试不应改变三张牌的内容和顺序');
    assert.ok(!p.claimChoice(Math.floor(i/3) + 1, i%3 + 1));
    assert.ok(p.choose(id));
    if (i%3 === 2) p.resetStage();
    inspect(weapons, [...rows, cards]);
  }
  p.restoreGrowth(saved);
}

for (const weapon of Object.keys(colors)) inspect([weapon]);
inspect(Object.keys(colors));
assert.equal(paths, 4 * 3 ** 9);
assert.deepEqual([...first], ['W1','W2']);
assert.deepEqual([...compared], ['W1','W2']);

// 模拟读回尚未确认的三张牌。重复打开、点错和选另一种阵都不能污染下一次回退。
player.weapon = 'red';
for (const [i, id] of ['W2','W4'].entries()) {
  assert.ok(p.claimChoice(1, i + 1));
  p.offerTalents();
  assert.ok(p.choose(id));
}
assert.ok(p.claimChoice(1, 3));
const options = p.offerTalents().map(t => t.id);
const pending = JSON.stringify(p.captureGrowth());
for (const id of ['Q1','Q2']) {
  p.restoreGrowth(JSON.parse(pending));
  assert.deepEqual(p.offerTalents().map(t => t.id), options);
  assert.ok(!p.choose('W1'));
  assert.equal(JSON.stringify(p.captureGrowth()), pending);
  assert.ok(p.choose(id));
  assert.ok(p.claimChoice(2, 1));
  const [upgrade] = p.offerTalents();
  assert.equal(upgrade.id, 'Q4');
  assert.equal(upgrade.preview, id === 'Q1' ? 'frontSplash' : 'wingsInk');
}
console.log('三种主武器及逐轮换色，已验证', paths, '条九轮成长路径，含重试与跨幕轮换');

// node tools/validate-combat-storage.mjs  · 只使用进程内的假存储，重新加载模块模拟刷新。
import assert from 'node:assert/strict';
import { build } from 'vite';

const key = 'inksky.combat.v1';
let raw = null, quota = false, blocked = false;
Object.defineProperty(globalThis, 'localStorage', { value: {
  getItem(k) {
    assert.equal(k, key);
    if (blocked) throw new DOMException('禁止访问', 'SecurityError');
    return raw;
  },
  setItem(k, value) {
    assert.equal(k, key);
    if (quota) throw new DOMException('空间不足', 'QuotaExceededError');
    raw = value;
  },
} });
const [{ output }] = await build({
  configFile: false, publicDir: false, logLevel: 'error',
  build: { write: false, lib: { entry: 'src/game/combat-log.ts', formats: ['es'], fileName: 'combat-log' } },
});
const load = name => import('data:text/javascript;base64,' + Buffer.from(output[0].code + '\n// ' + name).toString('base64'));
const world = {
  items:{seed:1745}, t: 0, kills: 0, stageIndex: 1, currentCheckpoint: 'SERPENT', diffId: 'normal',
  player: { alive:true, entering:0, weapon: 'red', power: 4, missile: 1, lives: 3, bombs: 2 },
  progression: { brushLevel: 1, bombLevel: 1, learned: () => [{ id: 'W1' }] },
  companions: { team: [{ name: '赤燕', kind: 'chiyan', level: 1 }, { name: '墨鸢', kind: 'moyuan', level: 2 }],
    testSelection: new Set(['chiyan']) },
};
const { CombatJournal, readCombatLogs } = await load('play');
const log = new CombatJournal(world);
const boss = { def: { name: '纸龙' }, data: { phase: 1 }, hp: 500, maxHp: 500 };
log.start('演武');
log.open(boss, '巡检');
world.t = 3;
log.tick(5);
world.player.weapon = 'blue';
world.progression.brushLevel++;
world.companions.team[0].level++;
boss.hp = 395;
log.hit('red', 100);
log.save();
const [run] = readCombatLogs().runs;
const [bar] = run.bars;
assert.equal(run.dropSeed,1745);
assert.deepEqual(bar.kit.crewLevels, { 赤燕: 1 });
assert.deepEqual(run.kit.crewLevels, { 赤燕: 2 });
assert.equal(run.kit.weapon, 'blue');
assert.deepEqual([bar.seconds, bar.inputSeconds, bar.damage.mechanism], [3, 5, 5]);
assert.deepEqual(bar.events.map(e => e.label), run.changes.map(e => e.label));
assert.deepEqual(run.changes.map(e => e.at), [5, 5, 5]);
assert.deepEqual(bar.events.map(e => e.at), [3, 3, 3]);
const reload = await load('reload');
const [stale] = reload.readCombatLogs().runs;
assert.deepEqual([stale.status, stale.bars[0].result], ['left', 'left']);
assert.equal(readCombatLogs().runs[0].status, 'active');

log.close('left');
const last = () => readCombatLogs().runs[0].bars.at(-1);
function objective(name, hp, parts) {
  boss.data = { phase: 2, objective: true, combatTargets: parts };
  boss.hp = boss.maxHp = hp;
  log.open(boss, name);
}
const heart = { maxHp: 500, hp: 500 };
objective('取回原契', 500, [heart]);
heart.hp -= 100;
log.hitPart(heart, 'mechanism', 100);
log.hitPart({}, 'ink', 100); // 虚珠和其他挂件不能进入实珠血量。
heart.hp -= 40;
log.hitPart(heart, 'blue', 40);
log.save();
log.close('survived');
assert.deepEqual(last().damage, { mechanism: 100, blue: 40 });
assert.equal(last().remaining, 360, '等待结束不能清空机关余血');

const recovered = log.beginRecovery();
log.tick(2);
log.save();
assert.deepEqual(last().recovery, { inputSeconds:2, result:'active' });
assert.equal(reload.readCombatLogs().runs[0].bars.at(-1).recovery.result, 'left');
log.tick(1);
recovered();
assert.deepEqual(last().recovery, { inputSeconds:3, result:'completed' });
assert.equal(last().remaining, 360);
assert.deepEqual(last().damage, { mechanism:100, blue:40 });

const eyes = Array.from({ length: 3 }, () => ({ maxHp: 145, hp: 145 }));
objective('三垣逆转', 900, eyes);
eyes[0].hp = -80;
eyes[0].dead = true;
log.hitPart(eyes[0], 'red', 145);
eyes[1].hp /= 2;
log.hitPart(eyes[1], 'mantra', 72.5);
log.save();
assert.deepEqual(last().damage, { red: 300, mantra: 150 });
assert.equal(last().remaining, 450);
log.close('left');

const chain = { maxHp: 120, hp: 120 };
objective('拆链', 240, [chain]);
chain.hp = 90;
log.hitPart(chain, 'purple', 30);
chain.dead = true;
log.close('cut');
assert.deepEqual(last().damage, { purple: 60 });
assert.equal(last().bypassed, 180);
assert.equal(last().remaining, 0);

objective('查封令', 256);
boss.hp = 128;
log.hit('ink', 128);
log.save();
log.close('left');
assert.deepEqual(last().damage, { ink: 128 });
boss.data = { offer: {}, phase: 4 };
boss.hp = boss.maxHp = 1;
log.open(boss, '三垣择一');
boss.hp = 0;
log.close('broken');
assert.equal(last().offer, true);
assert.deepEqual(last().damage, {});
assert.equal(last().hp, 0);
world.kills = 85;
log.save();
world.returnTrip = {};
world.kills = 1;
log.save();
world.returnTrip = undefined;
world.kills = 0;
log.save();
world.stageIndex = 2;
world.stageName = '灯河';
log.stage('演武');
world.kills = 5;
log.finish('restart');
assert.equal(readCombatLogs().runs[0].kills, 90, '回援后丢失上一幕的击破数');
// 10 Hz 前台每帧追四步，仍应记录完整的 12 秒实操，战斗时钟只走 8 秒。
log.start('演武');
objective('低帧', 500);
for (let i = 0; i < 120; i++) {
  log.addFrameDelay(1/10 - 4/60);
  for (let j = 0; j < 4; j++) { world.t += 1/60; log.tick(1/60); }
}
world.player.entering = 1;
log.addFrameDelay(2);
world.player.entering = 0;
world.player.alive = false;
log.addFrameDelay(2);
world.player.alive = true;
log.close('survived');
assert.deepEqual([last().inputSeconds, last().seconds], [12, 8]);
const abandoned = log.beginRecovery();
log.tick(.75);
log.finish('restart');
abandoned();
assert.deepEqual(last().recovery, { inputSeconds:.75, result:'left' });
for (let i = 1; i <= 6; i++) {
  log.start('演武 ' + i);
  log.finish('left');
}
const records = JSON.parse(raw);
assert.deepEqual(records.map(r => r.mode), ['演武 6', '演武 5', '演武 4', '演武 3', '演武 2', '演武 1']);
const parse = JSON.parse;
let parses = 0;
try {
  JSON.parse = (...args) => { parses++; return parse(...args); };
  log.start('主线');
  for (let i = 0; i < 10; i++) log.tick(5);
  assert.equal(parses, 0, '同一页的周期保存重复解析了旧局');
  raw = JSON.stringify([records[0], { ...records[1], id: '另一页' }]);
  log.save();
  assert.equal(parses, 1);
  assert.equal(readCombatLogs().runs[2].id, '另一页');
} finally { JSON.parse = parse; }

// 单条损坏不应拖累其他局。旧版记录可能没有伙伴等级。
const legacy = { ...run, kit: { ...run.kit, crewLevels: undefined } };
raw = JSON.stringify([null, { ...run, kit: { ...run.kit, weapon: { toString: 0 } } },
  { ...run, bars: [{ ...bar, damage: [] }] }, { ...run, bars: [{ ...bar, result:'survived', recovery:{} }] }, legacy]);
assert.deepEqual(readCombatLogs().runs.map(r => r.id), [run.id]);
for (raw of ['bad JSON', '{}', ' '.repeat(2_000_001)]) assert.deepEqual(readCombatLogs().runs, []);
log.save();
const lastGood = raw;
quota = true;
log.note('存储已满后继续记录');
log.save();
assert.equal(raw, lastGood);
assert.equal(readCombatLogs().persistent, false);
assert.equal(readCombatLogs().runs[0].changes.at(-1).label, '存储已满后继续记录');
assert.equal((await load('disk')).readCombatLogs().runs[0].status, 'left');
blocked = true;
const privatePage = await load('private');
new privatePage.CombatJournal(world).start('演武');
assert.equal(privatePage.readCombatLogs().persistent, false);
assert.equal(privatePage.readCombatLogs().runs[0].mode, '演武');
console.log('通过：机关扣血与折算、封解和选印、战斗与实操计时、换色和成长、刷新、六局上限、缓存与跨页、损坏数据、写满与禁用存储。');

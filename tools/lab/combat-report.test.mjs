import test from 'node:test';
import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';
import { combatReport, reportInputs } from '../combat-report.mjs';

const kit = {
  weapon:'red', power:4, missile:2, brush:2, bomb:1, lives:2, bombs:1,
  talents:['R1','W4'], crew:['老盾'], crewLevels:{ 老盾:2 },
};
const bar = {
  boss:'纸龙', phase:1, name:'纸龙 · 巡检', hp:250, remaining:0, inputSeconds:10, seconds:8.6,
  result:'broken', damage:{ blue:50, red:200 }, events:[{ at:3.3, label:'换色 · 青水' }], kit,
};
const run = {
  id:'local', started:1700000000000, revision:'123abcd-dirty', mode:'演武 · 无敌', stage:1, checkpoint:'SERPENT',
  difficulty:'normal', status:'restart', inputSeconds:47, kills:3, hits:0, casts:1,
  bars:[bar], changes:[{ at:17.4, label:'习得 · 重墨' }], kit:{ ...kit, weapon:'blue', power:6 },
};
const report = (...bars) => combatReport({ ...run, bars });
const json = JSON.stringify(run);

test('单局按开段装备、实操和战斗双时钟对照，来源按伤害降序', () => {
  const s = report(bar);
  assert.match(s, /123abcd-dirty.*演武 · 无敌.*普通.*重开/);
  assert.match(s, /纸龙 · 第 1 段 巡检.*实操 10.00 秒.*战斗 8.60 秒.*击破【速破】/);
  assert.match(s, /开段.*火羽 4 级.*双路火羽（R1）.*老盾 2 级/);
  assert.match(s, /已记来源.*火羽 200（80.0%）.*光束 50（20.0%）/);
  assert.match(s, /段内战斗时间.*3.30 秒 换色/);
  assert.match(s, /记录时装备.*光束 6 级/);
  assert.match(s, /17.40 秒.*习得 · 重墨/);
  assert.doesNotMatch(s, /计账偏差/);
});

test('慢动作、机关解围、封解绕过、选印、放弃、暂停和超时不算速破', () => {
  const s = report(...[
    { inputSeconds:10.01 }, { inputSeconds:0 }, { result:'survived' }, { result:'active' },
    { result:'cut', bypassed:100, damage:{ mechanism:150 } }, { result:'left' },
    { name:'三垣择一', hp:1, damage:{ neutral:1 } }, { offer:true }, { remaining:1 }, { bypassed:60 },
  ].map(b => ({ ...bar, ...b })));
  assert.doesNotMatch(s, /速破|其他 1（/);
  assert.match(s, /实扣 150 .*机关绕过 100.*\n.*机关 150（100.0%）/);
  assert.match(s, /已取印（不计伤害）/);
  for (const label of ['机关解围', '超时撑过', '中断', '交战中']) assert.ok(s.includes(label));
});

test('按实扣与已记合计核对偏差，容许逐项四舍五入', () => {
  const check = damage => report({ ...bar, damage });
  assert.doesNotMatch(check({ red:125.01, missile:125 }), /计账偏差/);
  assert.match(check({ red:200 }), /计账偏差.*少 50/);
  assert.match(check({ red:260 }), /计账偏差.*多 10/);
  assert.match(check({}), /计账偏差.*少 250/);
  assert.match(report({ ...bar, remaining:240, bypassed:20 }), /超过总血量/);
});

test('旧版缺失字段保留未知，不据战斗秒数补实操时间', () => {
  const s = combatReport({ ...run, revision:'longmen', changes:undefined, kit:undefined,
    bars:[{ ...bar, events:undefined, inputSeconds:undefined, kit:{ ...kit, crewLevels:undefined, talents:['OLD'] } }] });
  assert.match(s, /版本 未知/);
  assert.match(s, /实操 未知/);
  assert.match(s, /所学 OLD · 同行 老盾/);
  assert.doesNotMatch(s, /速破|undefined|NaN/);
  assert.match(report(), /尚无首领/);
});

test('单份损坏不阻断多文件，不暴露文件路径、错误原文或终端控制序列', () => {
  const file = '/home/private/report.json';
  const rows = reportInputs([file, 'bad', 'missing', '-'], path => {
    if (path === 'bad') return json.slice(0,-2);
    if (path === 'missing') throw Error(file);
    return path === 0 ? '\uFEFF' + json : json;
  });
  assert.match(rows[0].text, /第 1 份/);
  assert.match(rows[1].error, /第 2 份.*JSON/);
  assert.match(rows[2].error, /第 3 份无法读取/);
  assert.match(rows[3].text, /第 4 份/);
  assert.doesNotMatch(JSON.stringify(rows), /private/);
  const odd = report({ ...bar, events:[null,{ at:1, label:'泼墨\x1b[31m' }], damage:{ constructor:250 } });
  assert.doesNotMatch(odd, /\x1b|function|NaN/);
  for (const b of [null, { ...bar, boss:file }, { ...bar, hp:'250' }, { ...bar, damage:[] },
    { ...bar, damage:{ red:-1 } }, { ...bar, offer:'no' }, { ...bar, result:'__proto__' }]) {
    assert.throws(() => report(b), /字段异常/);
  }
  for (const r of [null, [], {}, { ...run, bars:'bad' }]) assert.throws(() => combatReport(r), /单局战斗记录/);
});

test('命令行从标准输入读取，截断退出码为 1', () => {
  const cli = fileURLToPath(new URL('../combat-report.mjs', import.meta.url));
  const runCLI = input => spawnSync(process.execPath, [cli], { input, encoding:'utf8' });
  const ok = runCLI(json);
  assert.equal(ok.status, 0);
  assert.match(ok.stdout, /【速破】/);
  const bad = runCLI('{"private":');
  assert.equal(bad.status, 1);
  assert.match(bad.stderr, /JSON/);
  assert.doesNotMatch(bad.stderr, /private|\.mjs/);
});

test('超时补救另计实操，保持限时内余血和伤害，无补救的离场不加时', () => {
  const timed = { ...bar, result:'survived', remaining:50, damage:{red:200} };
  for (const [result, label] of [['completed','补救完成'], ['left','补救中断'], ['active','补救中']]) {
    const s = report({ ...timed, recovery:{ result, inputSeconds:3.25 } });
    assert.match(s, /限时内实操 10.00 秒.*超时撑过/);
    assert.ok(s.includes('停火后' + label + '　另用实操 3.25 秒'));
    assert.match(s, /限时内实扣 200 .*余血 50/);
    assert.doesNotMatch(s, /速破|计账偏差/);
  }
  assert.doesNotMatch(report(timed), /补救/);
  assert.match(report(), /封印不单独计时/);
  assert.throws(() => report({ ...timed, recovery:{ result:'active', inputSeconds:-1 } }));
  assert.throws(() => report({ ...bar, recovery:{ result:'completed', inputSeconds:2 } }));
});

test('保留纸龙拉钩、截印和拆件归因，装备没有改变的阶段也能追溯', () => {
  const events = ['钩住云梭','横断锁链','官印落船','拆掉雷锤 · 本体扣 411.4 · 部件受伤 笔墨 63.49、援雷 42.27']
    .map((label, i) => ({ at:i / 2, label }));
  const s = combatReport({ ...run, dropSeed:3918500348, bars:[{ ...bar, events }] });
  assert.match(s, /掉落种子 3918500348/);
  assert.match(s, /段内战斗时间　0.00 秒 钩住云梭\s+0.50 秒 横断锁链\s+1.00 秒 官印落船\s+1.50 秒 拆掉雷锤.*援雷 42.27/);
  assert.doesNotMatch(s, /计账偏差/);
});

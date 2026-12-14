// node tools/combat-report.mjs [战斗记录.json ...]，无参数或 - 从标准输入读一局。
import { readFileSync } from 'node:fs';
import { pathToFileURL } from 'node:url';

const sources = { red:'火羽', blue:'光束', purple:'雷弧', missile:'追踪矢', ink:'笔墨',
  companion:'伙伴', mantra:'泼墨', burn:'灼烧', counter:'反击', mechanism:'机关', neutral:'其他', disarm:'拆件', relief:'援雷' };
// 保留导出时的招式编号，跨版本比较时不依赖本地构建或游戏运行时。
const arts = {
  R1:'双路火羽', B1:'偏转光束', T1:'定点落雷', W1:'回笔再斩', W2:'留圈封敌', I1:'随行墨池',
  I2:'定点墨池', Q1:'前锋阵', Q2:'两翼阵', R4:'穿心火羽', B4:'凝光为盾', T4:'雷击增伤',
  W4:'重墨', W3:'一笔揽星', I4:'墨海留白', Q4:'同心', 'nine-brocade':'双狮戏珠',
  'nine-rings':'三环开道', 'nine-bells':'双响追风', 'nine-twin':'照水分身', 'nine-parasol':'青伞翻浪', 'nine-cross':'双鲤织波',
};
const results = { active:'交战中', broken:'击破', survived:'超时撑过', cut:'机关解围', left:'中断' };
const recoveries = { active:'补救中', completed:'补救完成', left:'补救中断' };
const statuses = { active:'进行中', left:'退出', lost:'墨尽', won:'胜利', restart:'重开' };
const difficulties = { easy:'简单', normal:'普通', hard:'困难' };
const usage = '用法　node tools/combat-report.mjs 记录.json [更多记录.json ...]\n无参数或 - 从标准输入读取一局。每份输入须为游戏导出的单局 JSON。';

// 只输出已知字段。文件名、原文、终端控制字符和读取异常都不回显。
const object = v => v !== null && typeof v === 'object' && !Array.isArray(v);
const text = v => typeof v === 'string' && v.length <= 180 && !/[\p{Cc}\p{Cf}\p{Zl}\p{Zp}\\/]/u.test(v);
const number = v => Number.isFinite(v) && v >= 0 && v <= Number.MAX_SAFE_INTEGER;
const fmt = n => Number(n.toFixed(2)).toString();
const time = n => number(n) ? n.toFixed(2) + ' 秒' : '未知';
const name = (map, key) => text(key) && Object.hasOwn(map, key) ? map[key] : '未知';
const notes = list => Array.isArray(list) ? list.filter(n => object(n) && number(n.at) && text(n.label)) : [];

function kit(k) {
  if (!object(k)) return '未记录';
  const level = v => number(v) ? fmt(v) : '?';
  const stats = [name(sources, k.weapon) + ' ' + level(k.power) + ' 级', '追踪矢 ' + level(k.missile),
    '笔力 ' + level(k.brush), '泼墨 ' + level(k.bomb) + ' 级'];
  if (Number.isInteger(k.lives)) stats.push('余命 ' + k.lives);
  if (number(k.bombs)) stats.push('余墨弹 ' + k.bombs);
  if (Array.isArray(k.talents) && k.talents.length) stats.push('所学 ' + k.talents.filter(text).map(id =>
    Object.hasOwn(arts, id) ? arts[id] + '（' + id + '）' : id).join('、'));
  if (Array.isArray(k.crew) && k.crew.length) stats.push('同行 ' + k.crew.filter(text).map(n => {
    const rank = k.crewLevels?.[n];
    return number(rank) ? n + ' ' + rank + ' 级' : n;
  }).join('、'));
  return stats.join(' · ');
}

function phase(b, index) {
  if (!object(b) || !text(b.boss) || !b.boss || !Number.isInteger(b.phase) || b.phase < 1 ||
      !text(b.name) || !text(b.result) || !Object.hasOwn(results, b.result) || !number(b.seconds) ||
      (b.inputSeconds !== undefined && !number(b.inputSeconds)) ||
      (b.recovery !== undefined && (b.result !== 'survived' || !object(b.recovery) ||
        !number(b.recovery.inputSeconds) || !text(b.recovery.result) || !Object.hasOwn(recoveries, b.recovery.result))) ||
      (b.offer !== undefined && typeof b.offer !== 'boolean')) throw Error('第 ' + index + ' 段字段异常');
  const title = b.name.startsWith(b.boss + ' · ') ? b.name.slice(b.boss.length + 3) : b.name;
  const heading = b.boss + ' · 第 ' + b.phase + ' 段 ' + title +
    (b.recovery ? '　限时内实操 ' : '　实操 ') + time(b.inputSeconds) + '　战斗 ' + time(b.seconds);
  if (b.offer || b.name === '三垣择一') {
    const choice = b.result === 'broken' ? '已取印' : b.result === 'active' ? '选印中' : '未取印';
    return [heading + '　' + choice + '（不计伤害）'];
  }
  const bypass = b.bypassed === undefined ? 0 : b.bypassed;
  if (!number(b.hp) || !number(b.remaining) || !number(bypass) || !object(b.damage) ||
      !Object.values(b.damage).every(number)) throw Error('第 ' + index + ' 段伤害字段异常');
  const actual = b.hp - b.remaining - bypass;
  const hits = Object.entries(b.damage).filter(([, n]) => n > 0).sort((a, b) => b[1] - a[1]);
  const total = hits.reduce((sum, [, n]) => sum + n, 0);
  const fast = b.result === 'broken' && b.inputSeconds > 0 && b.inputSeconds <= 10 &&
    b.hp > 0 && b.remaining === 0 && !bypass;
  const lines = [heading + '　' + results[b.result] + (fast ? '【速破】' : ''), '  开段　' + kit(b.kit)];
  if (b.recovery) lines.push('  停火后' + recoveries[b.recovery.result] + '　另用实操 ' + time(b.recovery.inputSeconds));
  lines.push((b.recovery ? '  限时内实扣 ' : '  实扣 ') + (actual >= 0 ? fmt(actual) : '异常') + ' / ' + fmt(b.hp) + '　余血 ' + fmt(b.remaining) +
    (bypass ? '　机关绕过 ' + fmt(bypass) + '（不计伤害）' : ''));
  if (hits.length) lines.push('  已记来源　' + hits.map(([kind,n]) =>
    name(sources, kind) + ' ' + fmt(n) + '（' + (100*n/total).toFixed(1) + '%）').join('　'));
  // 结段时各来源、余血、绕过量分别保留两位小数。
  const delta = total - actual;
  if (actual < 0) lines.push('  【计账偏差】余血与绕过量之和超过总血量');
  else if (Math.abs(delta) > .005 * (hits.length + 2) + 1e-8)
    lines.push('  【计账偏差】来源合计 ' + fmt(total) + '，比实扣' + (delta > 0 ? '多 ' : '少 ') + fmt(Math.abs(delta)));
  // 与游戏内的时间线一致。拆件和截招经常决定战斗长度，不能只保留升级和泼墨。
  const events = notes(b.events).slice(-100);
  if (events.length) {
    if (events.length === 100) lines.push('  （仅列最近 100 条事件）');
    for (const [i,n] of events.entries())
      lines.push((i ? '　　　　　　　' : '  段内战斗时间　') + time(n.at) + ' ' + n.label);
  }
  return lines;
}

/** @param {import('../src/game/combat-log.ts').CombatLog} run */
export function combatReport(run) {
  if (!object(run) || !Array.isArray(run.bars) || run.bars.length > 60 ||
      !text(run.mode) || !run.mode || !text(run.status) || !Object.hasOwn(statuses, run.status))
    throw Error('需要游戏导出的单局战斗记录');
  const revision = text(run.revision) && run.revision && run.revision !== 'longmen' ? run.revision : '未知';
  const lines = ['墨空 · 战斗记录　版本 ' + revision + '　' + run.mode + ' · ' + name(difficulties, run.difficulty) +
    (number(run.stage) ? ' · 第 ' + run.stage + ' 幕' : '') + '　' + statuses[run.status]];
  const stats = ['全局实操 ' + time(run.inputSeconds)];
  if (text(run.checkpoint) && run.checkpoint) stats.unshift(run.checkpoint);
  if (number(run.started) && run.started < 8.64e15) stats.unshift(new Date(run.started).toLocaleString('zh-CN', { hour12:false }));
  for (const [key, label] of [['kills','击破'], ['hits','掉命'], ['casts','泼墨']])
    if (number(run[key])) stats.push(label + ' ' + run[key]);
  if (Number.isInteger(run.dropSeed) && run.dropSeed >= 0 && run.dropSeed <= 0xffffffff)
    stats.push('掉落种子 ' + run.dropSeed);
  lines.push(stats.join('　'));
  for (const [i, bar] of run.bars.entries()) lines.push('', ...phase(bar, i+1));
  if (!run.bars.length) lines.push('尚无首领血条记录。收尾封印不单独计时。');
  lines.push('', '记录时装备　' + kit(run.kit));
  const changes = notes(run.changes).filter(n => /习得|购入|火力|升至|进入|续关/.test(n.label));
  if (changes.length) {
    lines.push('成长与进程 · 全局实操时间' + (run.changes.length >= 160 ? '（仅保留最近 160 条事件）' : ''));
    for (const n of changes) lines.push('  ' + time(n.at) + '　' + n.label);
  }
  return lines.join('\n');
}

export function reportInputs(args, read = readFileSync) {
  return (args.length ? args : ['-']).map((file, i) => {
    const label = '第 ' + (i+1) + ' 份';
    let raw, run;
    try { raw = read(file === '-' ? 0 : file, 'utf8'); }
    catch { return { error: label + '无法读取' }; }
    try { run = JSON.parse(raw.replace(/^\uFEFF/, '')); }
    catch { return { error: label + '不是完整的 JSON，请重新导出' }; }
    try { return { text: label + '　' + combatReport(run) }; }
    catch (e) { return { error: label + '　' + e.message }; }
  });
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  const args = process.argv.slice(2);
  if (args.includes('--help') || (!args.length && process.stdin.isTTY)) console.log(usage);
  else for (const item of reportInputs(args)) {
    if (item.error) { console.error(item.error); process.exitCode = 1; }
    else console.log(item.text + '\n');
  }
}

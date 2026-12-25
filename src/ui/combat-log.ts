import { CYCLE_KEY } from '../core/ops';
import { DIFFS } from '../core/difficulty';
import { readCombatLogs, hitNames as source, type BarLog, type CombatKit, type CombatLog, type HitKind } from '../game/combat-log';
import { TALENTS } from '../game/progression';
import { NINE_ARTS } from '../game/nine-arts';
import type { InputState, UIEvents } from '../types';
import { bindMenuTap } from './touch';
import { TEST_CHECKPOINTS } from '../stages/checkpoints';

const arts = new Map([...TALENTS, ...NINE_ARTS].map(t => [t.id, t.name]));
const result = { active: '交战中', broken: '击破', survived: '撑过', cut: '解围', left: '中断' };
const status = { active: '进行中', left: '退出', lost: '墨尽', won: '胜利', restart: '重开' };
const seconds = (n: number) => n.toFixed(2) + ' 秒';
const points = (n: number) => n.toLocaleString('zh-CN', { maximumFractionDigits: 1 });

// 包括招式名在内的本机记录均按纯文本显示。
function add<K extends keyof HTMLElementTagNameMap>(parent: HTMLElement, tag: K, cls = '', text = '') {
  const node = document.createElement(tag);
  node.className = cls;
  node.textContent = text;
  parent.append(node);
  return node;
}

function kit(parent: HTMLElement, k: CombatKit, label: string) {
  const line = add(parent, 'div', 'log-kit');
  add(line, 'b', '', label);
  add(line, 'span', '', source[k.weapon] + ' ' + k.power + ' 级　追踪矢 ' + k.missile + ' 阶　笔力 ' + k.brush +
    ' 级　泼墨 ' + k.bomb + ' 级　余命 ' + k.lives + '　余墨弹 ' + k.bombs);
  if (k.talents.length) add(line, 'p', '', '所学　' + k.talents.map(id => arts.get(id) ?? id).join('、'));
  if (k.crew.length) add(line, 'p', '', '同行　' + k.crew.map(name => {
    const level = k.crewLevels?.[name];
    return typeof level === 'number' ? name + ' ' + level + ' 级' : name;
  }).join('、'));
}

function timeline(parent: HTMLElement, events: BarLog['events']) {
  const list = add(parent, 'div', 'log-timeline');
  for (const event of events) {
    add(list, 'time', '', seconds(event.at));
    add(list, 'span', '', event.label);
  }
}

function phaseTitle(bar: BarLog) {
  return bar.name.startsWith(bar.boss + ' · ') ? bar.name.slice(bar.boss.length + 3) : bar.name;
}

// 与 combat-report 的速破条件一致。拆机关、跳过和取印不能算火力打穿。
function fastBreak(b: BarLog) {
  return b.result === 'broken' && !b.offer && !b.bypassed && b.hp > 0 &&
    b.remaining === 0 && b.inputSeconds > 0 && b.inputSeconds <= 10;
}

function shortName(boss: string) {
  const [name, title] = boss.split(' · ');
  return name === '衡天' && title ? title : name;
}

function leadingSource(b: BarLog) {
  const hits = Object.entries(b.damage);
  const total = hits.reduce((sum, [,n]) => sum + n, 0);
  if (!total) return '';
  const [kind,n] = hits.reduce((best,hit) => hit[1] > best[1] ? hit : best);
  return (source[kind as HitKind] ?? kind) + ' ' + Math.round(n / total * 100) + '%';
}

function phaseResult(bar: BarLog) {
  if (fastBreak(bar)) return '速破';
  if (bar.recovery) return { active:'补救中', completed:'补救完成', left:'补救中断' }[bar.recovery.result];
  if (!bar.offer) return result[bar.result];
  return bar.result === 'active' ? '选印中' : bar.result === 'broken' ? '已取印' : '未取印';
}

function segment(parent: HTMLElement, bar: BarLog) {
  const section = add(parent, 'section');
  const head = add(section, 'h3');
  add(head, 'span', '', bar.boss + ' · 第 ' + bar.phase + ' 段　' + phaseTitle(bar));
  add(head, 'b', '', phaseResult(bar));
  const times = add(section, 'div', 'log-times');
  add(times, 'strong', '', (bar.recovery ? '限时内实操 ' : '实操 ') + seconds(bar.inputSeconds));
  add(times, 'span', '', '战斗 ' + seconds(bar.seconds));
  if (bar.offer) {
    add(times, 'span', '', '选印不计伤害');
    return section;
  }
  add(times, 'span', '', (bar.recovery ? '超时余血 ' : '余血 ') + points(bar.remaining) + ' / ' + points(bar.hp));

  if (bar.recovery) add(section, 'p', 'log-key', '停火后补救另用 ' + seconds(bar.recovery.inputSeconds) + '，已计入本局实操。');
  if (bar.bypassed) add(section, 'p', 'log-key', '封住机关时剩余的 ' + points(bar.bypassed) + ' 点血量不计入伤害。');
  const damage = Object.entries(bar.damage).filter(([, n]) => n > 0).sort((a, b) => b[1] - a[1]);
  const total = damage.reduce((sum, [, n]) => sum + n, 0);
  add(section, 'h4', '', (bar.recovery ? '限时内伤害　' : '本段伤害　') + (total ? points(total) + ' · 各来源占比' : '暂无伤害'));
  const rows = add(section, 'div', 'log-damage');
  for (const [kind, n] of damage) {
    add(rows, 'span', '', source[kind as HitKind] ?? kind);
    const stroke = add(add(rows, 'div'), 'i');
    stroke.style.width = n / total * 100 + '%';
    add(rows, 'span', '', points(n));
    add(rows, 'span', '', (n / total * 100).toFixed(1) + '%');
  }
  kit(section, bar.kit, '开段');
  if (bar.events.length) {
    add(section, 'h4', '', '本段招式与事件 · 按战斗时间' + (bar.events.length >= 100 ? '（最近 100 条）' : ''));
    timeline(section, bar.events);
  }
  return section;
}

type LogView = { label:string; bars:BarLog[]; fast?:boolean };

function display(parent: HTMLElement, run: CombatLog, view: LogView) {
  const visible = view.bars, filtered = visible !== run.bars;
  const stamp = new Date(run.started).toLocaleString('zh-CN', { hour12: false });
  const header = add(parent, 'header');
  const mode = run.mode + ' · ' + DIFFS[run.difficulty].name;
  add(header, 'b', '', mode + ' · ' + (filtered ? view.label : '第 ' + run.stage + ' 幕'));
  const version = run.revision === 'longmen' ? '版本号未知' : '版本 ' + run.revision.replace(/-dirty$/, '（含本地改动）');
  if (filtered) add(header, 'span', '', version);
  else {
    add(header, 'span', '', stamp + '　' + status[run.status]);
    const where = TEST_CHECKPOINTS[run.stage]?.find(cp => cp.id===run.checkpoint)?.label.split(' · ')[0];
    add(parent, 'p', 'log-key', version + (where ? '　' + where : ''));
    const stats = add(parent, 'div', 'log-times');
    for (const entry of ['实操 ' + seconds(run.inputSeconds), '击破 ' + run.kills, '掉命 ' + run.hits, '泼墨 ' + run.casts + ' 次'])
      add(stats, 'span', '', entry);
  }
  if (run.bars.length) {
    if (!filtered) add(parent, 'p', 'log-key', '实操按实际操作时长计，不含暂停。战斗按首领计时，慢动作时走得更慢。');
    const details = new Map<BarLog, HTMLElement>();
    const jump = (box: HTMLElement, bar: BarLog) => {
      const cell = add(box, 'button');
      cell.type = 'button';
      cell.onclick = () => {
        const section = details.get(bar)!;
        parent.scrollTop += section.getBoundingClientRect().top - parent.getBoundingClientRect().top;
      };
      bindMenuTap(cell);
      return cell;
    };
    if (view.fast) {
      add(parent, 'h4', '', '按实操用时 · 点选查看伤害与出招');
      const list = add(parent, 'div', 'log-fast');
      const ordered = [...visible].sort((a,b) => a.inputSeconds - b.inputSeconds);
      for (const bar of ordered) {
        const row = jump(list, bar);
        const boss = shortName(bar.boss), title = phaseTitle(bar);
        add(row, 'span', '', title.startsWith(boss) ? title : boss + ' · ' + title);
        add(row, 'strong', '', seconds(bar.inputSeconds));
        add(row, 'span', '', leadingSource(bar));
      }
      for (const bar of ordered) details.set(bar, segment(parent, bar));
      return;
    }
    // 按遭遇分组，同一首领重试时重新计列，避免混淆两次交战的用时。
    for (let end = run.bars.length; end > 0;) {
      let start = end - 1;
      while (start > 0 && run.bars[start - 1].boss === run.bars[start].boss &&
        run.bars[start - 1].phase < run.bars[start].phase) start--;
      // 先分组再筛选，防止两次重试被拼成一场。保留原来的阶段序号。
      const bars = run.bars.slice(start, end).filter(bar => visible.includes(bar));
      if (bars.length > 1) {
        add(parent, 'h4', '', (filtered ? '' : bars[0].boss + ' · ') + '各段实操用时 · 点选查看');
        const summary = add(parent, 'div', 'log-summary');
        for (const bar of bars) {
          const cell = jump(summary, bar);
          add(cell, 'span', '', phaseTitle(bar) || '第 ' + bar.phase + ' 段');
          add(cell, 'strong', '', seconds(bar.inputSeconds));
          add(cell, 'span', '', phaseResult(bar) + (bar.recovery ? ' +' + seconds(bar.recovery.inputSeconds) : ''));
          if (!bar.offer && Object.keys(bar.damage).length) add(cell, 'small', '', leadingSource(bar));
        }
      }
      for (const bar of bars.reverse()) details.set(bar, segment(parent, bar));
      end = start;
    }
  } else add(parent, 'p', 'log-key', '本局尚无首领血条记录。收尾封印不单独计时。');
  if (filtered) return;
  const end = add(parent, 'section');
  kit(end, run.kit, '本局');
  if (run.changes.length) {
    add(end, 'h4', '', '本局历程 · 按实操时间' + (run.changes.length >= 160 ? '（最近 160 条）' : ''));
    timeline(end, run.changes);
  }
}

function download(run: CombatLog) {
  const a = document.createElement('a');
  a.download = 'inksky-' + Number(run.started) + '.json';
  a.href = URL.createObjectURL(new Blob([JSON.stringify(run, null, 2)], { type: 'application/json' }));
  document.body.append(a);
  a.click();
  a.remove();
  setTimeout(() => URL.revokeObjectURL(a.href), 30000);
}

export function combatLogPanel(root: HTMLElement, sound: UIEvents['onMenuSound'], back: () => void) {
  const { runs, persistent } = readCombatLogs();
  let index = 0;
  const panel = add(root, 'div', 'panel combat-log');
  const top = add(panel, 'div', 'log-top');
  function button(parent: HTMLElement, action: string, label: string, click: () => void) {
    const b = add(parent, 'button', '', label);
    b.type = 'button';
    b.dataset.action = action;
    b.onclick = click;
    bindMenuTap(b);
    return b;
  }
  button(top, 'log-back', '返回', () => { sound('back'); back(); });
  add(top, 'h2', '', '战斗记录');
  const save = button(top, 'export-log', '导出 JSON', () => { sound('ok'); download(runs[index]); });
  const nav = add(panel, 'div', 'log-nav');
  const older = button(nav, 'log-older', '← 较早', () => select(1));
  const page = add(nav, 'span');
  const newer = button(nav, 'log-newer', '较新 →', () => select(-1));
  const filters = add(panel, 'div', 'log-filters');
  filters.setAttribute('role', 'group');
  filters.setAttribute('aria-label', '筛选首领战');
  filters.hidden = true;
  const content = add(panel, 'div', 'log-scroll');
  const foot = add(panel, 'footer');
  add(foot, 'div', '', persistent ? '仅存本机最近 6 局，不上传' : '仅本页可用，刷新前请导出。记录不上传');
  const hint = add(foot, 'div');
  let deviceName: InputState['device'] = 'keyboard';
  function device(d: InputState['device']) {
    deviceName = d;
    const switchKey = d === 'gamepad' ? 'Y' : CYCLE_KEY;
    const filterHint = filters.hidden ? '' : switchKey + ' 筛选　';
    hint.textContent = !runs.length ? '' : d === 'touch' ? '上下滑动翻阅' :
      '← → 换局　↑ ↓ 翻阅　' + filterHint + (d === 'gamepad' ? 'A 导出　B 返回' : 'Enter 导出　Esc 返回');
  }

  function showRun(run: CombatLog) {
    const full = run.bars;
    const choices: LogView[] = [{ label:'全部', bars:full }];
    const fast = full.filter(fastBreak);
    if (fast.length) choices.push({ label:'十秒内击破', bars:fast, fast:true });
    const bosses = [...new Set(full.map(b => b.boss))];
    if (bosses.length > 1) for (const boss of bosses) {
      choices.push({ label:shortName(boss), bars:full.filter(b => b.boss === boss) });
    }
    const show = (i: number) => {
      content.replaceChildren();
      content.scrollTop = 0;
      display(content, run, choices[i]);
      for (const [j, el] of Array.from(filters.children).entries()) el.setAttribute('aria-pressed', String(j === i));
      filters.children[i]?.scrollIntoView({ block:'nearest', inline:'nearest' });
    };
    filters.replaceChildren();
    filters.hidden = choices.length === 1;
    if (!filters.hidden) {
      choices.forEach(({label,bars},i) => button(filters, 'log-filter', label + ' ' + bars.length, () => {
        sound('move');
        show(i);
      }));
    }
    device(deviceName);
    show(0);
  }
  function select(delta: number) {
    if (!runs[index + delta]) return;
    index += delta;
    if (delta) sound('move');
    older.disabled = index === runs.length - 1;
    newer.disabled = index === 0;
    page.textContent = (index ? '往期' : '最近') + '　' + (index + 1) + ' / ' + runs.length;
    showRun(runs[index]);
  }
  if (runs.length) select(0);
  else {
    nav.remove();
    save.disabled = true;
    add(content, 'p', 'log-empty', '还没有战斗记录。开局后，可在暂停菜单查看本局。');
  }
  return {
    device,
    select,
    filter: () => {
      const current = filters.querySelector('[aria-pressed=true]');
      const next = current?.nextElementSibling ?? filters.firstElementChild;
      if (next instanceof HTMLButtonElement) next.click();
    },
    exportRun: () => save.click(),
    scroll: (dir: number) => { content.scrollTop += dir * content.clientHeight * .65; },
  };
}

export const COMBAT_LOG_CSS = /* css */ `
.scr.log-screen{position:absolute;z-index:20;background:radial-gradient(ellipse at top,#19292bea,#070808f2)}
.panel.combat-log{width:min(94%,850px);height:min(94%,980px);max-height:none;overflow:hidden;padding:1em 1.45em;
  display:flex;flex-direction:column;gap:.45em;font-size:clamp(16px,2vh,20px);line-height:1.6;
  font-variant-numeric:tabular-nums;background:linear-gradient(165deg,#202523,#11100efc 46%,#13100cfb)}
.combat-log .log-top,.combat-log .log-nav{display:grid;grid-template-columns:1fr auto 1fr;align-items:center;text-align:center}
.combat-log h2{font:1.65em var(--font-title);letter-spacing:.16em;padding-left:.16em}
.combat-log button{font:inherit;min-height:44px;min-width:4em;padding:0 .6em;color:var(--gold);border:1px solid #dcb75e66;
  justify-self:start;background:#dcb75e08;cursor:pointer;touch-action:manipulation}
.combat-log button:last-child{justify-self:end}
.combat-log button:disabled{opacity:.4;cursor:default}
.combat-log button:enabled:is(:hover,:focus-visible,:active){background:#dcb75e23;border-color:var(--gold)}
.combat-log .log-nav{color:var(--paper2);border-top:1px solid #dcb75e45;border-bottom:1px solid #dcb75e45}
.combat-log .log-nav button{border:none;background:none}
.log-filters:not([hidden]){display:flex;flex-shrink:0;overflow-x:auto;touch-action:pan-x;overscroll-behavior-x:contain;
  scrollbar-width:thin;scrollbar-color:var(--gold2) transparent}
.combat-log .log-filters button{flex:1 0 auto;white-space:nowrap;min-width:3.4em;border:0;border-bottom:2px solid transparent;
  color:var(--paper2);background:none;padding:0 .65em}
.combat-log .log-filters button[aria-pressed=true]{color:var(--gold);border-color:var(--gold);background:#dcb75e19}
.log-scroll{flex:1;overflow:auto;overscroll-behavior:contain;touch-action:pan-y;scrollbar-width:thin;scrollbar-color:var(--gold2) transparent;
  padding:.35em .6em;overflow-wrap:anywhere}
.combat-log header,.combat-log h3,.log-times{display:flex;flex-wrap:wrap;align-items:baseline;justify-content:space-between;gap:.1em .75em}
.combat-log header b,.combat-log h4,.log-kit b{color:var(--gold);font-weight:400}
.combat-log header span,.log-key,.combat-log footer,.log-timeline time{color:var(--paper2)}
.combat-log section{border-top:1px solid #dcb75e42;margin-top:.8em;padding-top:.7em}
.combat-log h3{font-size:1.15em;letter-spacing:.045em}
.combat-log h3 b{font-size:.84em;font-weight:400;border:1px solid #e26c51;color:#ffb692;padding:0 .45em;letter-spacing:.13em}
.log-summary{display:grid;grid-template-columns:repeat(auto-fit,minmax(7em,1fr));background:#769c9114}
.log-scroll button{width:100%;min-width:0;border:none;color:inherit;background:none;overflow-wrap:anywhere}
.log-scroll .log-summary button{display:flex;flex-direction:column;align-items:center;padding:.35em;border-left:1px solid #769c9166}
.log-scroll :is(.log-summary,.log-fast) strong{color:#a2ead6;font-weight:400}
.log-summary span:nth-child(3),.log-fast span:last-child{color:var(--paper2);font-size:.93em}
.log-summary small{color:var(--gold);font-size:.91em}
.log-scroll .log-fast button{display:grid;grid-template-columns:1fr auto 7em;align-items:center;text-align:left;
  gap:.5em;padding:.3em .55em;border-bottom:1px solid #769c9140}
.log-fast button:nth-child(odd){background:#769c9114}
.log-fast span:last-child{text-align:right}
.log-times{justify-content:flex-start;margin:.24em 0}
.log-times strong{font-size:1.15em;color:#a2ead6;font-weight:400}
.combat-log h4,.log-kit{margin-top:.55em}
.log-kit b{margin-right:1em}
.log-damage{display:grid;grid-template-columns:auto 1fr auto 4em;gap:0 .8em;align-items:center}
.log-damage div{background:#dcb75e21;height:.38em}
.log-damage i{display:block;height:100%;min-width:1px;background:linear-gradient(90deg,#946b35,#ffdc8c)}
.log-damage span:not(:nth-child(4n+1)){text-align:right}
.log-timeline{display:grid;grid-template-columns:auto 1fr;gap:.15em 1em}
.log-timeline time{text-align:right}
.log-empty{text-align:center;padding:12vh 1em}
.combat-log footer{border-top:1px solid #dcb75e45;padding-top:.4em;font-size:.93em;text-align:center}
@media(max-width:580px),(max-height:520px){
  .panel.combat-log{width:97%;height:97%;padding:.5em .7em;gap:.2em;font-size:16px}
  .panel.combat-log::before,.panel.combat-log::after{display:none}
  .combat-log h2{font-size:1.17em;letter-spacing:.08em}
  .combat-log button{padding:0 .25em;min-width:3.25em;font-size:15px}
  .log-scroll{padding:.2em .15em}
  .log-damage{column-gap:.5em}
  .log-summary:has(>:nth-child(4)){grid-template-columns:repeat(2,minmax(0,1fr))}
  .log-scroll .log-fast button{grid-template-columns:1fr auto 5.7em;gap:.28em;padding:.3em .15em}
  .combat-log footer{font-size:14px;line-height:1.4}
}
@media(max-height:520px) and (min-width:560px){
  .panel.combat-log{display:grid;grid-template-columns:1.2fr 1fr;grid-template-rows:auto 1fr auto;column-gap:1em}
  .combat-log .log-nav{border:none}
  .panel.combat-log:has(.log-filters:not([hidden])){grid-template-rows:auto auto 1fr auto}
  .log-filters,.log-scroll,.combat-log footer{grid-column:1/-1;min-width:0}
  .combat-log footer{display:flex;justify-content:space-around}
}`;

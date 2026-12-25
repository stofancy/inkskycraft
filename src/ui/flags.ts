// 试旗的开关面板。摆在战场外的左侧栏，窄屏收成一个小签，点开才展开。
import { FLAG_KINDS, SEGMENTS, type FlagArena, type FlagKind, type FlagLevels, type FlagSide } from '../game/flag-arena';

const NAME: Record<FlagKind, string> = { bend: '弯', split: '裂', blast: '炸', fire: '火' };
const GRADE = ['关', '一', '二', '三'];
const SIDES: FlagSide[] = ['foe', 'own'];

function set(levels: FlagLevels): string {
  return FLAG_KINDS.filter(k => levels[k]).map(k => NAME[k] + GRADE[levels[k]]).join(' ') || '没开';
}

export function flagsPanel(host: HTMLElement, root: HTMLElement) {
  const el = document.createElement('section');
  el.className = 'flags-panel';
  el.innerHTML = `<button type="button" class="flags-fold" data-act="fold">试旗</button><div class="flags-body">
 <table class="flags-kinds"><thead><tr><th></th><th>敌人</th><th>自己</th></tr></thead><tbody>${FLAG_KINDS.map((k, i) => `<tr><th>${NAME[k]}</th>${SIDES.map((s, j) =>
    `<td><button type="button" data-act="${s}" data-kind="${k}"><b></b><kbd>${i + 1 + j * 4}</kbd></button></td>`).join('')}</tr>`).join('')}</tbody></table>
 <table class="flags-hits"><thead><tr><th>段</th>${Array.from({ length: SEGMENTS }, (_, i) => `<th>${i + 1}</th>`).join('')}<th>共</th></tr></thead>
 <tbody>${['本轮', '上轮'].map(n => `<tr><th>${n}</th>${'<td></td>'.repeat(SEGMENTS + 1)}</tr>`).join('')}</tbody></table>
 <p class="flags-then"></p>
 <div class="flags-blind"><p></p><div class="flags-picks">${FLAG_KINDS.map((k, i) => `<button type="button" data-act="pick" data-kind="${k}">${NAME[k]}<kbd>${i + 1}</kbd></button>`).join('')}</div>
 <div class="flags-ask"><button type="button" data-act="one"></button><button type="button" data-act="two">盲猜两样<kbd>0</kbd></button></div></div></div>`;
  host.append(el);
  const all = <T extends HTMLElement>(q: string) => Array.from(el.querySelectorAll<T>(q));
  const levels = all<HTMLButtonElement>('.flags-kinds button'), picks = all<HTMLButtonElement>('.flags-picks button');
  const [now, last] = all('.flags-hits tbody tr').map(tr => Array.from(tr.querySelectorAll('td')));
  const heads = all('.flags-hits thead th').slice(1, -1);
  const then = el.querySelector<HTMLElement>('.flags-then')!, ask = el.querySelector<HTMLElement>('.flags-blind p')!;
  const [one, two] = all<HTMLButtonElement>('.flags-ask button');
  let arena: FlagArena | null = null, key = '';

  function act(name: string, kind?: FlagKind) {
    if (name === 'fold') { el.classList.toggle('open'); return; }
    if (!arena) return;
    const phase = arena.blind?.phase;
    if (name === 'pick') arena.pick(kind!);
    else if (name === 'one') { if (phase === 'ask' || phase === 'shown') arena.reveal(); else arena.startBlind(1); }
    else if (name === 'two') arena.startBlind(2);
    else arena.toggle(name as FlagSide, kind!);
    paint();
  }
  // 不让按钮拿走焦点，否则接下来按空格慢飞会连带点它。
  el.addEventListener('pointerdown', e => { e.preventDefault(); e.stopPropagation(); });
  el.addEventListener('click', e => {
    const b = (e.target as HTMLElement).closest<HTMLButtonElement>('button');
    if (b && !b.disabled) act(b.dataset.act!, b.dataset.kind as FlagKind | undefined);
  });
  // 数字键平时直选武器和招式，试旗里都用不上，在它们之前截下。
  window.addEventListener('keydown', e => {
    if (!arena || e.ctrlKey || e.altKey || e.metaKey || !/^Digit\d$/.test(e.code)) return;
    e.preventDefault();
    e.stopImmediatePropagation();
    if (e.repeat) return;
    const n = Number(e.code.slice(5));
    if (n === 9) act('one');
    else if (n === 0) act('two');
    else if (n <= 4 && arena.blind?.phase === 'ask') act('pick', FLAG_KINDS[n - 1]);
    else act(SIDES[n > 4 ? 1 : 0], FLAG_KINDS[(n - 1) % 4]);
  }, true);

  function paint() {
    if (!arena) return;
    const a = arena, b = a.blind, phase = b?.phase;
    levels.forEach((btn, i) => {
      const side = SIDES[i % 2], kind = FLAG_KINDS[i >> 1], hidden = side === 'foe' && !!b;
      const level = hidden ? phase === 'shown' && b!.kinds.includes(kind) ? 2 : 0 : a.levels[side][kind];
      btn.disabled = hidden;
      btn.classList.toggle('on', level > 0);
      btn.firstElementChild!.textContent = hidden && phase !== 'shown' ? '？' : GRADE[level];
    });
    const sum = (s: typeof a.now) => s.reduce((n, v) => n + v.hits, 0);
    now.forEach((td, i) => { td.textContent = i === SEGMENTS ? String(sum(a.now)) : a.now[i] ? String(a.now[i].hits) : ''; });
    last.forEach((td, i) => { td.textContent = !a.last.length ? '' : String(i === SEGMENTS ? sum(a.last) : a.last[i].hits); });
    heads.forEach((th, i) => th.classList.toggle('on', i === a.segment));
    const before = a.last[a.segment];
    then.innerHTML = before ? `上轮第 ${a.segment + 1} 段<br>敌人 ${before.hidden ? '盲猜' : set(before.foe)}<br>自己 ${set(before.own)}` : '';
    el.classList.toggle('asking', phase === 'ask' || phase === 'shown');
    ask.textContent = phase === 'ask' ? `这一轮敌人带的是哪${b!.kinds.length === 1 ? '一' : '两'}样？`
      : phase === 'shown' ? (b!.right ? '猜对了，是' : '没猜中，是') + b!.kinds.map(k => NAME[k]).join('和')
      : phase === 'fight' ? `敌人带了${b!.kinds.length === 1 ? '一' : '两'}样，打完这轮来猜` : a.guesses.all ? `猜过 ${a.guesses.all} 回，对了 ${a.guesses.right} 回` : '';
    picks.forEach((btn, i) => {
      btn.classList.toggle('on', !!b?.picks.has(FLAG_KINDS[i]));
      btn.classList.toggle('hit', phase === 'shown' && b!.kinds.includes(FLAG_KINDS[i]));
      btn.disabled = phase !== 'ask';
    });
    one.innerHTML = (phase === 'ask' ? '揭晓' : phase === 'shown' ? '接着打' : phase === 'fight' ? '不猜了' : '盲猜一样') + '<kbd>9</kbd>';
    one.disabled = phase === 'ask' && b!.picks.size < b!.kinds.length;
    two.hidden = !!b;
  }

  return (next: FlagArena | null | undefined, compact: boolean) => {
    const on = !!next;
    if (on !== !!arena || next !== arena) { arena = next ?? null; key = ''; root.classList.toggle('flags', on); }
    if (!arena) return;
    el.classList.toggle('narrow', compact);
    const b = arena.blind;
    const k = [arena.round, arena.segment, arena.totalHits, arena.now.length, b?.phase, b?.kinds.join(), arena.last.length].join('/');
    if (k !== key) { key = k; paint(); }
  };
}

export const FLAGS_CSS = `
.flags-panel{display:none;pointer-events:auto;font-family:var(--font-body);font-size:clamp(14px,17h,21px);line-height:1.45;color:var(--paper)}
.ik.flags .flags-panel{display:block}
.ik.flags .rescue,.ik.flags .partners,.ik.flags .quick-status,.ik.flags .skill-dock,.ik.flags .mis,.ik.flags [data-k=switchKey],.ik.flags .moves-dock,.ik.flags .score{display:none}
.flags-panel table{border-collapse:collapse;width:100%;table-layout:fixed}
.flags-panel th{font-weight:400;color:var(--gold);padding:0}
.flags-panel button{font:inherit;color:var(--paper);background:#0c1214b0;border:1px solid #dcb75e55;border-radius:0;cursor:pointer;touch-action:manipulation;
  height:max(30px,1.9em);padding:0 .5em;display:flex;align-items:center;justify-content:center;gap:.5em;width:100%}
.flags-panel button:hover:not(:disabled){border-color:var(--gold)}
.flags-panel button.on{background:#a12f1b;border-color:#ffba74}
.flags-panel button.hit{box-shadow:0 0 0 2px #ffd98a}
.flags-panel button:disabled{cursor:default;color:var(--paper2)}
.flags-panel button[hidden]{display:none}
.flags-panel kbd{font:.76em/1 var(--font-number);color:var(--gold);opacity:.8}
.flags-panel button.on kbd{color:#ffe3b0}
.flags-kinds th:first-child{width:2.2em;text-align:left;font-size:1.25em;color:var(--paper)}
.flags-kinds thead th{padding-bottom:.25em}
.flags-kinds td{padding:.16em 0 .16em .4em}
.flags-hits{margin-top:1.1em;font-variant-numeric:tabular-nums;text-align:center}
.flags-hits th:first-child{width:2.7em;text-align:left}
.flags-hits td,.flags-hits thead th{font-family:var(--font-number)}
.flags-hits thead th:first-child,.flags-hits thead th:last-child{font-family:inherit}
.flags-hits thead th.on{color:var(--ink);background:var(--gold)}
.flags-hits tbody tr:last-child{color:var(--paper2)}
.flags-then{min-height:4.4em;margin-top:.5em!important;color:var(--paper2);font-size:.92em}
.flags-blind{margin-top:.5em;padding-top:.6em;border-top:1px solid #dcb75e44}
.flags-blind p{min-height:1.5em}
.flags-picks{display:none;grid-template-columns:repeat(4,1fr);gap:.35em;margin:.35em 0}
.asking .flags-picks{display:grid}
.flags-ask{display:flex;gap:.4em;margin-top:.35em}
.flags-fold{display:none!important}
/* 窄屏两侧没有空处，平时只留一个小签，展开时才盖住一角。 */
.host.c .flags-panel{position:absolute;left:0;top:4.4em;width:min(17em,60vw);font-size:max(13px,18u);text-shadow:none}
.narrow .flags-fold{display:flex!important;width:4.4em!important}
.narrow .flags-body{display:none}
.narrow.open .flags-body,.narrow.asking .flags-body{display:block;margin-top:.4em;padding:.7em;background:#0b1013e6;border:1px solid #dcb75e55}
.banded .host.c .hud:has(.flags-panel){justify-content:flex-start}
`;

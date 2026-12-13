import { DIFFS, type Difficulty } from '../core/difficulty';
import { NINE_ARTS } from '../game/nine-arts';
import { nineRoute, plate, studySeed, studySlot, type StudyMark } from '../game/nine-run';
import { passivePreview } from './passive-preview';

// 一行一门狮招，一列一门鲤招。只换阵号，不预先发牌或修改战斗状态。
export function nineStudy(scr: HTMLElement, difficulty: Difficulty, start: number, study: (StudyMark | null)[], reduced: boolean) {
  const initial = studySlot(start);
  const seeds = study.map((mark, i) => i === initial ? start : mark?.seed ?? studySeed(i, start));
  const lions = NINE_ARTS.slice(0, 3), carp = NINE_ARTS.slice(3);
  const paired = study.filter(Boolean).length, gold = study.filter(m => m?.gold).length;
  const stamp = (slot: number) => {
    const mark = study[slot];
    const name = lions[Math.floor(slot / 3)].name + '与' + carp[slot % 3].name;
    const status = mark?.gold ? '描金' : mark ? '已入谱' : '待练';
    return `<button type="button" aria-label="${name}，${status}" data-pair="${slot}" class="${mark?.gold ? 'gilded' : mark ? 'recorded' : ''}"><i>${mark?.gold ? '金' : mark ? '印' : ''}</i></button>`;
  };
  scr.classList.add('study-open');
  scr.innerHTML = `<section class="study">
    <header><h2>九阵招谱</h2><span>${DIFFS[difficulty].name}　入谱 <b>${paired}</b> / 9　描金 <b>${gold}</b></span></header>
    <div class="pair-sheet">
      <div>
        <div class="pair-grid" role="group" aria-label="横看醒狮，竖看照水鲤">
          <small>狮 × 鲤</small>${carp.map(t=>'<strong>'+t.name+'</strong>').join('')}
          ${lions.map((t,i)=>'<strong>'+t.name+'</strong>'+[0,1,2].map(j=>stamp(3*i+j)).join('')).join('')}
        </div>
        <div class="pair-result" aria-live="polite"></div>
      </div>
      <div class="pair-study"></div>
    </div>
    <p>击败醒狮和照水鲤，都选第三张牌。两招各命中或消弹，打完九阵入谱。九印三金可描金。</p>
    <nav><button type="button">开阵</button><button type="button">同招换阵</button><button type="button">返回九阵</button></nav>
  </section>`;
  const cells = Array.from(scr.querySelectorAll<HTMLButtonElement>('[data-pair]'));
  const labels = Array.from(scr.querySelectorAll('.pair-grid strong'));
  const notes = scr.querySelector<HTMLElement>('.pair-study')!;
  const outcome = scr.querySelector<HTMLElement>('.pair-result')!;
  const [enter, change, back] = Array.from(scr.querySelectorAll<HTMLButtonElement>('nav button'));
  let slot = -1;
  function route() {
    const seed = seeds[slot], mark = study[slot];
    const route = nineRoute(seed);
    const state = mark?.gold ? '已描金' : mark ? '已入谱' : '待练';
    outcome.innerHTML = `<b>阵号 ${plate(seed)}</b><span>${state}　${route.map(x=>x.waves[0][1]).join(' · ')}</span>`;
    enter.textContent = '开阵 ' + plate(seed);
  }
  function select(next: number) {
    if (next === slot) return;
    slot = next;
    const row = Math.floor(slot / 3), col = slot % 3;
    for (const [i, b] of cells.entries()) b.setAttribute('aria-pressed', String(slot === i));
    labels.forEach((b,i)=>b.classList.toggle('chosen', i === row + 3 || i === col));
    notes.innerHTML = [lions[row], carp[col]].map(t =>
      `<div class="pair-art">${passivePreview(t.form, t.icon, reduced)}<div><b>${t.name}</b><p>${t.action}</p></div></div>`
    ).join('');
    route();
  }
  select(initial);
  return { cells, enter, change, back, select, initial, get seed() { return seeds[slot]; },
    shuffle() { seeds[slot] = studySeed(slot, seeds[slot] + 1, seeds[slot]); route(); } };
}

export const NINE_STUDY_CSS = `
.scr.nine-panel.study-open{align-items:center;justify-content:safe center;
  background:linear-gradient(90deg,#071419f1 8%,#071419ce 52%,#071419a8),url('art/panoramas/nine.webp') 50% 12%/cover no-repeat;
  font-size:clamp(14px,min(1.6vw,2.35vh),22px)}
.nine-panel .study{width:min(90vw,51em);margin:1.35em 0;text-align:left}
.nine-panel .study header{justify-content:space-between;border-bottom:1px solid #edcb8275;gap:0;padding-bottom:.58em}
.nine-panel .study header:before{display:none}
.nine-panel .study h2{font-size:2.12em;letter-spacing:.12em;margin:0}
.nine-panel .study header span{font-size:.98em;letter-spacing:.04em;border:none}
.nine-panel .study header b{font:600 1.38em var(--font-number)}
.pair-sheet{display:grid;grid-template-columns:1.02fr 1fr;gap:2.4em;align-items:center;margin:1.1em 0}
.pair-grid{display:grid;grid-template-columns:repeat(4,minmax(0,1fr));gap:.4em;align-items:center;text-align:center}
.pair-grid small,.pair-grid strong{font-weight:400;letter-spacing:.04em;color:#c2d6d0;white-space:nowrap;font-size:.95em}
.pair-grid small{color:#bdad93;font-size:.85em}
.pair-grid strong.chosen{color:#ffe1a0}
.pair-grid button{position:relative;display:grid;place-items:center;min-width:0;height:max(45px,3.7em)}
.pair-grid button i{font:1.32em/1 var(--font-title);color:#87c5bb;border:1px solid #9cb6ad80;
  width:1.58em;height:1.58em;display:grid;place-items:center}
.pair-grid button:not(.recorded,.gilded) i{width:.58em;height:.58em;transform:rotate(45deg)}
.pair-grid button[aria-pressed=true]:not(.recorded,.gilded) i{background:#ffda92;border-color:#ffda92;outline:1px solid #ffd798;outline-offset:3px;box-shadow:0 0 .6em #ff9c3eb0}
.pair-grid button.recorded i{background:#1e423d;border-color:#75bea8;color:#b4f1d7;transform:rotate(-5deg)}
.pair-grid button.gilded i{border:2px solid #ffcb68;background:#873416;color:#ffe2a8;transform:rotate(-5deg)}
.nine-panel .pair-grid button[aria-pressed=true]{background:#a83921a6;border-color:#ffcc83}
.nine-panel .pair-grid button.on,.nine-panel.study-open button:focus-visible{outline:2px solid #fff6d6;outline-offset:1px}
.pair-result{display:flex;gap:.5em;justify-content:space-between;align-items:baseline;border-top:1px solid #e9d1a964;margin-top:.7em;padding-top:.54em}
.pair-result b{font-weight:400;color:#f4cc87;letter-spacing:.07em}
.pair-result span{font-size:.9em;color:#c5dcd3}
.pair-study{display:grid;gap:1em}
.pair-art{display:grid;grid-template-columns:43% 1fr;align-items:center;gap:1em}
.pair-art b{font:500 1.35em/1.38 var(--font-title);letter-spacing:.08em;color:#ffcc7b}
.pair-art+.pair-art b{color:#9be1c9}
.nine-panel .pair-art p{font-size:.94em;letter-spacing:.02em;line-height:1.65;text-wrap:pretty}
.pair-art .passive-preview{background:#05161cb3;border:1px solid #c8995555;padding:0;height:auto}
.pair-art .passive-preview>span{display:none}
.pair-art .passive-preview svg{width:100%;height:auto;aspect-ratio:8/5}
.nine-panel .study>p{letter-spacing:.03em;line-height:1.7;color:#f2e4cd;margin-top:1em;text-wrap:balance}
.nine-panel .study nav{gap:1em;margin-top:1em}
.nine-panel .study nav button{max-width:12em;min-width:0}
.nine-panel .study button{-webkit-tap-highlight-color:transparent}
@media(max-aspect-ratio:1/1),(max-width:775px){
 .scr.nine-panel.study-open{font-size:clamp(13px,min(3.8vw,1.98vh),18px);background-position:center,75% 20%}
 .nine-panel .study{max-width:29em;margin:.88em 0}
 .nine-panel .study header{justify-content:space-between}
 .nine-panel .study h2{font-size:1.64em}
 .nine-panel .study header span{font-size:.87em;padding:0}
 .pair-sheet{grid-template-columns:minmax(0,1fr);gap:.7em;margin:.64em 0}
 .pair-grid{gap:.32em}
 .pair-grid button{height:max(44px,3.1em)}
 .pair-grid strong{font-size:.93em}
 .pair-study{gap:.52em}
 .pair-art{grid-template-columns:33% 1fr;gap:.8em}
 .pair-result{margin-top:.54em;padding-top:.38em}
 .pair-result span{font-size:.84em}
 .pair-art b{font-size:1.18em}
 .nine-panel .pair-art p,.nine-panel .study>p{font-size:.94em;line-height:1.56}
 .nine-panel .study>p{margin-top:.5em}
 .nine-panel .study nav{gap:.48em;margin-top:.65em}
}
@media(orientation:landscape) and (max-width:775px){
 .scr.nine-panel.study-open{font-size:12px}
 .nine-panel .study{max-width:50em;margin:.55em 0;width:94vw}
 .pair-sheet{grid-template-columns:1fr 1fr;gap:1.2em}
 .pair-art{grid-template-columns:38% 1fr}
 .pair-grid button{height:44px}
 .pair-result{font-size:.93em}
 .nine-panel .study>p{line-height:1.43;margin-top:.36em}
}
@media(max-height:670px){
 .nine-panel .study nav{position:sticky;bottom:0;background:#0b171be8;padding:.4em 0}
 .pair-grid button{scroll-margin-block-end:55px}
}
`;

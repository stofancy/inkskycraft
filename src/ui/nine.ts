import type { HudState } from '../types';
import { OPS } from '../core/ops';
import { DIFFS, type Difficulty } from '../core/difficulty';
import { freshPlate, gilded, nineRecords, nineRoute, plate, seals, studySlot, type NineResult } from '../game/nine-run';

const fmt = (score:number) => score.toLocaleString('en-US');

const counters = ['横移引扑或圈封醒狮','在紫影回击前击碎它',OPS.on ? '横移避开金乌的日蚀' : '三羽回击金乌的日蚀'];
export function nineGoal(s:NonNullable<HudState['nine']>, both = false) {
  const won = s.quota && s.defeated>=s.quota;
  const count = s.quota ? s.countered ? '收令 <b>得印</b>' : won ? '达标 <b>'+s.defeated+' 架</b>' : '击破 <b>'+s.defeated+' / '+s.quota+'</b>'
    : '阵印 <b>'+s.seals+' / 9</b>';
  const pair = ['换色出狮招，收笔出鲤招','狮招已中，收笔出鲤招','鲤招已中，换色出狮招','狮招、鲤招都已命中'];
  const tip = s.order ? '或圈住令牌得印' : s.quota && both ? pair[s.contact] : s.quota ? '已得 ' + s.seals + ' 印 · ' + s.gold + ' 金'
    : s.countered ? '破招 · 击破得金印' : counters[Math.floor((s.wave-1)/3)];
  return '<div class="rescue-count'+(won?' nine-met':'')+'">'+count+'</div><div class="rescue-effect">'+tip+'</div>';
}

// 只拿同一阵号的上一局作对照。换阵后的全局纪录仍注明来源阵号。
function comparison({run,previous,best,improved,ranked,saved}:NineResult):string {
  if (!ranked) return '调试局不计入纪录';
  if (!saved) return '本机未能保存纪录和招谱';
  const record=improved && seals(run)>0;
  if (previous && previous.marks.length) {
    const stamp=seals(run)-seals(previous), gold=gilded(run)-gilded(previous);
    const value=stamp || gold || run.score-previous.score;
    const diff=fmt(Math.abs(value))+(stamp?' 印':gold?' 金':' 分');
    return (record?'新纪录　':'')+(value ? '比上回'+(value>0?'多 ':'少 ')+diff : '与上回持平');
  }
  if (record) return '新纪录　阵号 '+plate(run.seed);
  return best ? '最佳 '+plate(best.seed)+'　'+seals(best)+' 印 · '+gilded(best)+' 金 · '+fmt(best.score)+' 分'
    : '依次比阵印、金印和得分';
}

function rematch({run,shortfall,contact,saved}:NineResult):string {
  const miss=run.marks.indexOf(false);
  if (miss>=0) {
    const leg=nineRoute(run.seed)[Math.floor(miss/3)];
    return '第'+(miss+1)+'阵 · '+(shortfall ? leg.waves[miss%3][1]+'还差 '+shortfall+' 架'
      : '限时击败'+leg.guard);
  }
  if (run.marks.length<9) return '遇险时泼墨自救，保住连印';
  const gold=run.gold.indexOf(false);
  if (gold>=0) return '金印 · '+counters[gold];
  if (saved && contact!==undefined && contact!==3)
    return ['两招落空 · 贴近敌阵再换色、收笔','鲤招落空 · 收笔前让鱼影穿过敌阵','狮招落空 · 对准来敌再换色'][contact];
  return '';
}

export function ninePanel(scr:HTMLElement, diff:Difficulty, result?:NineResult, initial?:number) {
  const {last,best,study} = result ? {last:result.run,best:result.best,study:result.study} : nineRecords(diff);
  const run = result?.run;
  const count = run ? seals(run) : 0;
  const gold = run ? gilded(run) : 0;
  const title = !run ? '九阵试锋' : count===9 ? (gold===3 ? '三金九印' : '九印齐聚') : run.marks.length===9 ? '九阵已过' : '折戟第' + (run.marks.length+1) + '阵';
  const tip = result ? rematch(result) : '';
  const award = result?.inscribed ? (study[studySlot(result.run.seed)]?.gold ? '招谱描金' : '新招入谱') + ' · ' +
    study.filter(Boolean).length + ' / 9' : '';
  scr.classList.add('nine-panel');
  scr.innerHTML = `<section>
    <header>连战　·　${DIFFS[diff].name}<span>阵号 ${run ? plate(run.seed) : '<input aria-label="四位阵号" type="text" inputmode="numeric" maxlength="4" autocomplete="off" spellcheck="false">'}</span><button type="button" class="study-link" aria-label="打开九阵招谱">招谱 ${study.filter(Boolean).length}/9</button></header>
    <h2>${title}</h2>
    ${run ? `<p><b>${count}</b> / 9 印　${gold} 金　${fmt(run.score)} 分<br>擦弹 ${result.graze} 次　最高连击 ${result.chain}</p>`
      : '<p>击破过半得印，限时击败阵主。<br>阵主随前阵变招，先破招再夺金。</p>'}
    <div class="nine-route"></div>
    <aside>${result ? comparison(result) : ''}${award?'<em>'+award+'</em>':''}${tip?'<div>'+tip+'</div>':''}</aside>
    <nav><button>${run?'同阵再战':'开　阵'}</button><button>${run?'换阵再战':'换一阵'}</button><button>返回标题</button></nav>
  </section>`;
  const [enter,change,back] = Array.from(scr.querySelectorAll<HTMLButtonElement>('nav button'));
  const book = scr.querySelector<HTMLButtonElement>('.study-link')!;
  const chart = scr.querySelector<HTMLElement>('.nine-route')!;
  const code = scr.querySelector('header input') as HTMLInputElement | null;
  let seed = run?.seed ?? initial ?? last?.seed ?? freshPlate();
  function draw() {
    if (code && document.activeElement!==code) code.value = plate(seed);
    const history=run ?? (best?.seed===seed ? best : last?.seed===seed ? last : undefined);
    if (!run) {
      const r=history ?? best;
      const source=r===best ? (history?'本阵最佳':'最佳 '+plate(best?.seed ?? 0)) : '上回';
      scr.querySelector('aside')!.textContent=r && r.marks.length
        ? source+'　'+seals(r)+' 印 · '+gilded(r)+' 金 · '+fmt(r.score)+' 分'
        : '依次比阵印、金印和得分';
    }
    chart.innerHTML = nineRoute(seed).map(({waves,name,guard},zone)=>{
      const rows = [waves[0][1],waves[1][1],guard].map((label,i)=>{
        const mark = history?.marks[zone*3+i];
        const rare = i===2 && history?.gold[zone];
        const state = mark===undefined ? '' : rare ? 'won gilt' : mark ? 'won' : 'lost';
        return `<span class="${state}"><i aria-label="${mark===undefined?'待战':rare?'金印':mark?'得印':'失印'}"></i>${label}</span>`;
      });
      return '<div><strong>'+name+'</strong>'+rows.join('')+'</div>';
    }).join('');
    if (!run) enter.textContent = last?.seed===seed ? '同阵再战' : '开　阵';
  }
  if (code) {
    let saved=seed;
    code.addEventListener('focus',()=>{saved=seed;code.select();});
    code.addEventListener('keydown',event=>{
      // 数字键也能切色和放招，输入阵号时不要把它们带入战斗。
      event.stopPropagation();
      if (event.key==='Escape') {seed=saved; code.blur();draw();}
      else if (event.key==='Enter') {code.blur();enter.click();}
    });
    code.addEventListener('input',()=>{
      code.value=code.value.replace(/[^0-9]/g,'').slice(0,4);
      seed=code.value ? Number(code.value) : saved;
      draw();
    });
    code.addEventListener('blur',()=>{code.value=plate(seed);});
  }
  draw();
  return {enter,change,back,book,study,get seed(){return seed;},shuffle(){seed=freshPlate(seed);if(!run)draw();}};
}

export const NINE_CSS = `
.scr.nine-panel{position:absolute;z-index:20;overflow:auto;touch-action:pan-y;justify-content:safe center;align-items:flex-start;
  background:linear-gradient(90deg,#07141999,#0714196e 32%,transparent 47%),#09171c url('art/panoramas/nine.webp') 50% 12%/cover no-repeat;
  color:#faeacb;font:400 min(1.44vw,2.45vh)/1.75 var(--font-body)}
.nine-panel section{width:21em;margin:3vh 0 3vh 5.6vw;text-align:left;text-shadow:0 1px 6px #08171e}
.nine-panel header{color:#ffcd83;font-size:.94em;letter-spacing:.15em;display:flex;align-items:center;gap:.9em}
.nine-panel .study-link{flex:none;min-height:44px;height:2.6em;padding:0 .68em;
  border-color:#eeb76e9e;background:#311a13b5;color:#ffdd8f;white-space:nowrap;letter-spacing:.08em}
.nine-panel .study-link:after{content:' ›';font-size:1.2em}
.nine-panel header .study-link{margin-left:auto}
.nine-panel header{white-space:nowrap}
.nine-panel header span{font-size:.9em;letter-spacing:.08em;border-left:1px solid #ffd99a78;padding-left:1em;line-height:1.1}
.nine-panel input{font:500 1.14em/1.25 var(--font-number);letter-spacing:.1em;text-align:center;
  color:#ffdda1;width:4em;padding:.2em;background:#0618207d;border:0;border-bottom:1px solid #eab668aa;user-select:text}
.nine-panel input:focus{outline:1px solid #fbc479}
.nine-panel aside em{display:inline-block;font-style:normal;font-size:.9em;color:#ffdf8f;letter-spacing:.02em;margin-left:.75em}
.nine-panel aside div{color:#b4e8d7;font-size:.9em}
.rescue-count.nine-met,.rescue-count.nine-met b{color:#a5f1cb}
.nine-panel h2{font:600 3.55em/1.35 var(--font-title);letter-spacing:.095em;margin:.08em 0 .24em;color:#ffe1aa}
.nine-panel p,.nine-panel aside{padding:0;margin:0;letter-spacing:.065em}
.nine-panel p b{font:500 2em/1 var(--font-number);color:#ffce77}
.nine-route{display:grid;margin:1.28em 0 .86em;gap:.5em;padding:1em 0;border-block:1px solid #f5d09854;
  background:linear-gradient(90deg,#08202a00,#0c1c2277,#091d2400)}
.nine-route div{display:grid;grid-template-columns:1fr 1.35fr 1.35fr 1.42fr;align-items:center}
.nine-route strong{color:#a3d5cd;letter-spacing:.11em;font-weight:500}
.nine-route span{font-size:.93em;color:#ebdecc;display:flex;align-items:center;gap:.48em;white-space:nowrap}
.nine-route span:last-child{color:#ffcd7d}
.nine-route i{width:.45em;height:.45em;border:1px solid #ffe09b99;transform:rotate(45deg);box-sizing:border-box}
.nine-route span:last-child i{width:.75em;height:.75em;border-color:#e7ab5c;outline:1px solid #ecac5f80;outline-offset:2px}
.nine-route .won i{background:#8de2cf;box-shadow:0 0 .45em #77c5bc}
.nine-route .gilt i{background:#ffcf69;box-shadow:0 0 .7em #eda23f}
.nine-route span.won:not(.gilt) i{outline-color:#70bca6;border-color:#b8f0dc}
.nine-route span.lost i{border:1px solid #dc956a90;background:linear-gradient(90deg,transparent 36%,#ed9673 36% 64%,transparent 64%);outline:0}
.nine-route span.lost{color:#d9b7a8}
.nine-panel aside{color:#f1cf98;font-size:.91em}
.nine-panel nav{display:flex;gap:.6em;margin-top:1.3em}
.nine-panel button{flex:1;cursor:pointer;touch-action:manipulation;color:inherit;font:inherit;font-size:.95em;letter-spacing:.05em;
  height:max(45px,3.15em);border:1px solid #f9ca847a;background:#0a1c21c9;padding:0}
.nine-panel button.on{background:#a12f1b;border-color:#ffba74;box-shadow:inset 0 0 .2em #ffac4f66;color:#fff4db}
@media(max-aspect-ratio:13/10){
  .scr.nine-panel{font-size:min(1.87vw,2.45vh);background-position:36% top}
  .nine-panel section{margin-left:4.5vw}
}
@media(orientation:landscape) and (max-height:540px){
  .scr.nine-panel{font-size:min(2.16vw,3.72vh);line-height:1.46;background-image:linear-gradient(90deg,#071419ec,#071419aa 43%,transparent 67%),url('art/panoramas/nine.webp')}
  .nine-panel section{margin-left:4.5vw}
  .nine-panel h2{font-size:2.75em;line-height:1.2;margin:0 0 .14em}
  .nine-panel p b{font-size:1.48em}
  .nine-panel input{font-size:16px}
  .nine-route{margin:.65em 0 .44em;padding:.46em 0;gap:.24em}
  .nine-panel nav{margin-top:.64em}
}
@media(orientation:portrait){
  .scr.nine-panel{font-size:min(4.1vw,2.12vh);justify-content:flex-start;align-items:center;
    background:linear-gradient(transparent 20%,#09171c 39%),url('art/panoramas/nine.webp') 94% 0/auto 39% no-repeat,#09171c}
  .nine-panel section{width:21em;margin:33vh 0 3vh;text-align:center}
  .nine-panel header{justify-content:center;gap:.72em}
  .nine-panel input{font-size:max(16px,1.12em)}
  .nine-panel h2{font-size:3em;margin:0 0 .18em}
}
@media(orientation:portrait) and (max-height:650px){
  .nine-panel section{margin-top:30vh}
  .nine-panel nav{margin-top:.82em}
}
`;

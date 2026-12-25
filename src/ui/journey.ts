import { DIFFS, type Difficulty } from '../core/difficulty';
import type { Journey } from '../game/journey';
import { TALENTS } from '../game/progression';

export function journeyPanel(screen: HTMLElement, diff: Difficulty, journey: Journey) {
  const {next, saved, start:s} = journey;
  const storm = next > 1, ended = next === 3;
  const talents = s.growth.talents.map(([id]) => TALENTS.find(t => t.id === id)!.name);
  const weapon = {red:'朱火', blue:'青束', purple:'紫电'}[s.weapon];
  const mission = '桥工 ' + saved[0] + ' / 3' + (storm ? '　·　灯舟 ' + saved[1] + ' / 4' : '') + (ended ? '　·　雷光 ' + saved[2] + ' / 5' : '');
  screen.classList.add('journey', storm ? 'storm' : 'river');
  screen.innerHTML = '<section class="journey-sheet">'+
    '<header>' + DIFFS[diff].name + '　·　' + (ended ? '三幕已完' : storm ? '第三幕' : '第二幕') + '</header>'+
    '<h1>' + (ended ? '尾声' : storm ? '云垣断律' : '灯河还名') + '</h1>'+
    '<p>' + mission + '</p>'+
    '<article><div><small>' + (ended ? '最终得分' : '入幕得分') + '</small><strong>' + s.score.toLocaleString('en-US') + '</strong></div>'+
    '<div><small>' + weapon + '</small>' + s.power + ' 级</div><div><small>余命</small>' + s.lives + '</div>'+
    '<div><small>泼墨</small>' + s.bombs + '</div></article>'+
    '<p class="journey-arts">' + (talents.length ? talents.join('　') : ended ? '' : '同伴与行囊一同带入') + '</p>'+
    '<nav><button>' + (ended ? '观看尾声' : '继续旅程') + '</button><button>从头开始</button><button>返回标题</button></nav>'+
    '<footer>从头开始后，打通第一幕才会覆盖这份进度。</footer></section>';
  return screen.querySelectorAll('button');
}

export const JOURNEY_CSS = `
.scr.journey{position:absolute;z-index:20;overflow:auto;touch-action:pan-y;justify-content:safe center;
  color:#fef0d8;text-align:center;background:#06131d center/cover no-repeat;
  text-shadow:0 2px 6px #03080e;font:500 clamp(14px,min(2.56vw,2.68vh),30px)/1.4 var(--font-body)}
.journey.river{background-image:linear-gradient(#03111c0c,#01131e16 41%,#03131e8a 85%),url('art/panoramas/stage2-river.webp')}
.journey.storm{background-image:linear-gradient(#2114160c,#21161929 41%,#1a1114b5 85%),url('art/panoramas/stage3-storm.webp')}
.journey-sheet{width:min(93vw,34em);padding:1em 0}
.journey-sheet header{font-size:1.1em;color:#ffcf83;letter-spacing:.28em}
.journey-sheet h1{font:500 3.45em/1.3 var(--font-title);letter-spacing:.2em;padding-left:.2em;margin:.05em 0 .1em}
.journey-sheet p{margin:0;letter-spacing:.08em}
.journey-sheet article{display:grid;grid-template-columns:2fr 1fr 1fr 1fr;margin:3.8em 0 0;
  padding:.85em .5em;background:linear-gradient(90deg,transparent,#04131cd6 13%,#04131cd6 87%,transparent);
  border-block:1px solid;border-image:linear-gradient(90deg,transparent,#ffd873,transparent) 1}
.journey-sheet article div{font:500 1.28em/1.36 var(--font-number),var(--font-body)}
.journey-sheet article small{display:block;font:500 .72em/1.6 var(--font-body);color:#ffd591;letter-spacing:.16em}
.journey-sheet strong{font-size:1.12em;font-weight:500}
.journey-sheet .journey-arts{margin:.85em auto 1.8em;line-height:1.75;text-wrap:balance;word-break:keep-all}
.journey-sheet nav{display:flex;gap:.55em}
.journey-sheet button{flex:1;border:1px solid #d3b37288;background:#05141f99;font:inherit;letter-spacing:.08em;
  color:inherit;min-height:max(46px,3.1em);cursor:pointer}
.journey-sheet button.on{background:linear-gradient(115deg,#862715,#b33820 55%,#85251b);border-color:#ffdb94}
.journey-sheet footer{margin-top:1.2em;font-size:max(.78em,12px);color:#dfd0b8}
.title-menu .resume-stamp{color:#ffdb8e;white-space:nowrap;font-size:.84em;letter-spacing:.14em}
.title-menu .local-best{font:500 .72em/1 var(--font-number),var(--font-body);letter-spacing:.06em;
  position:absolute;top:-1.85em;left:3.7em;color:#f5d398;text-shadow:0 1px 3px #121116}
@media(max-aspect-ratio:11/10){
  .title-menu{top:53%;gap:.14em}
  .title-menu .local-best{top:-1.44em}
  .journey-sheet{font-size:clamp(14px,3.78vw,23px)}
  .journey-sheet article{margin-top:min(6em,12vh)}
  .journey-sheet .journey-arts{margin:1.2em auto 2.2em}
}
@media(max-aspect-ratio:2/3){.title-menu{top:55%}}
@media(max-aspect-ratio:2/3),(max-height:540px) and (min-aspect-ratio:11/10){
  .title-menu .local-best,.tsub.with-record .motto{display:none}
  .tsub.with-record::before{content:attr(data-record);background:none;letter-spacing:.13em;width:auto;height:auto}
  .tsub.with-record::after{display:none}
}
@media(max-height:540px) and (min-aspect-ratio:11/10){
  .journey-sheet{padding:.4em 0}
  .journey-sheet h1{font-size:2.1em}
  .journey-sheet article{margin-top:.65em;padding:.35em 0}
  .journey-sheet .journey-arts{margin:.5em auto}
  .journey-sheet footer{margin-top:.5em}
}
`;

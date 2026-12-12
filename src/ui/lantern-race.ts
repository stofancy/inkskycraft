import { drawFestivalLamp } from '../art/festival';
import { DIFFS, type Difficulty } from '../core/difficulty';
import { KOI_BONUS, KOI_WINDOW, raceRecords, type LanternRace, type RaceResult } from '../game/lantern-race';

type Ctx = CanvasRenderingContext2D;

export function drawRaceHud(c: Ctx, race: LanternRace) {
  c.save();
  c.translate(450, 64);
  const dark = c.createLinearGradient(-370,0,370,0);
  dark.addColorStop(0,'#03141d00'); dark.addColorStop(.14,'#04121af2');
  dark.addColorStop(.86,'#04121af2'); dark.addColorStop(1,'#03141d00');
  c.fillStyle = dark;
  c.fillRect(-370,-48,740,94);
  c.fillStyle = '#ffe5a6';
  c.font = '600 39px InkskyNumbers, serif';
  c.textAlign = 'right';
  c.fillText(String(race.lit),-197,-3);
  c.font = '30px InkskyNumbers, serif';
  c.fillStyle = '#e6d8be';
  c.textAlign = 'left';
  c.fillText('/100',-190,-2);
  c.textAlign = 'center';
  c.fillStyle = race.left<=10 ? '#ffc19b' : '#ffeecc';
  c.font = '600 39px InkskyNumbers, serif';
  const t = Math.ceil(race.left);
  c.fillText(Math.floor(t/60)+':'+String(t%60).padStart(2,'0'),201,-3);
  for (let i=0; i<5; i++) {
    const x = 49*(i-2);
    c.beginPath(); c.ellipse(x,-4,14,16,0,0,Math.PI*2);
    c.strokeStyle = '#dab778'; c.lineWidth = 2; c.stroke();
    if (i<race.current) { c.fillStyle='#ffd16b'; c.fill(); }
  }
  c.fillStyle = race.perfect ? '#6ce1be' : '#ffba59';
  const width = 550 * (1-race.progress);
  c.fillRect(-width*.5,38,width,4);
  // 金线还在时集齐五灯，会跃出一尾锦鲤。
  if (!race.perfect && race.progress < KOI_WINDOW) {
    c.fillStyle = '#fff3b8';
    const span = 550 * (KOI_WINDOW - race.progress);
    c.fillRect(-span*.5,36,span,8);
  }
  const hint = race.koi && !race.caught ? '飞过去接锦鲤  +' + KOI_BONUS.toLocaleString('en-US') :
    race.index===0 && !race.perfect ? '飞过或划过，收齐五盏灯' : '';
  if (hint) {
    c.fillStyle = dark;
    c.fillRect(-370,54,740,58);
    c.font = '36px InkskyFangsong, serif';
    c.fillStyle = '#ffebc9';
    c.fillText(hint,0,82);
  }
  c.restore();
}

function tally(c:Ctx, groups:number[], previous:number[]) {
  for (let i=0; i<groups.length; i++) {
    const x=28+i*36, h=groups[i]*13;
    c.fillStyle='#dcbe7e39';
    c.fillRect(x-8,9,16,65);
    c.fillStyle=groups[i]===5?'#ffd386':'#7ecabe';
    c.fillRect(x-8,74-h,16,h);
    if (previous.length) {
      c.fillStyle='#fff3da';
      c.fillRect(x-12,72-previous[i]*13,24,4);
    }
    if (i===0 || (i+1)%5===0) {
      c.fillStyle='#dac7a6'; c.font='24px InkskyNumbers, serif'; c.textAlign='center';
      c.fillText(String(i+1),x,108);
    }
  }
}

export function racePanel(scr: HTMLElement, diff: Difficulty, result?: RaceResult) {
  const best=result?result.best:raceRecords(diff).best;
  const run=result?.run;
  const record=run && (!best || run.lit>best.lit || run.lit===best.lit && run.score>best.score);
  const note=best ? best.lit+' 盏 · '+best.score.toLocaleString()+' 分' : '未留纪录';
  const title = !result ? '百灯竞渡' : !result.finished ? '竞渡中断' : result.run.lit === 100 ? '百灯齐明' : '抵达终点';
  const text = result ?
    '<h3><b>'+result.run.lit+'</b> / 100 盏</h3>'+
    '<p>飞接 '+result.flown+' 盏　锦鲤 '+result.caught+' 尾　'+result.run.score.toLocaleString()+' 分</p>' :
    '<p>飞过花灯，或用笔划过灯身。<br>五盏齐明清屏，飞接双倍得分。</p>'+
    '<p>三秒内收齐，飞去接锦鲤。<br>先比收灯数，同数再比得分。</p>';
  scr.classList.add('race-panel');
  scr.innerHTML = '<section><small>灯河　·　'+DIFFS[diff].name+'　·　90 秒</small><h2>'+title+'</h2>'+
    text+'<canvas width="740" height="120"></canvas>'+
    '<aside>'+(result ? '金柱为满灯'+(result.previous.length?'　白线为上局':'') : '二十组灯阵，每组四秒半')+'</aside>'+
    '<p class="race-best">'+(result&&!result.ranked?'调试局不计入纪录':result && record && result.run.lit ? '新纪录　'+result.run.lit+' 盏 · '+result.run.score.toLocaleString()+' 分' : '最佳　'+note)+'</p>'+
    '<nav><button>'+ (result?'再来一局':'启　程')+'</button><button>返回标题</button></nav></section>';
  const c = scr.querySelector('canvas')!.getContext('2d')!;
  if (result) tally(c,result.run.groups,result.previous);
  else {
    c.strokeStyle='#eebe71'; c.lineWidth=2; c.beginPath();
    for(let i=0;i<5;i++) c.lineTo(64+153*i,48+Math.sin(i*Math.PI/4)*23);
    c.stroke();
    for(let i=0;i<5;i++) drawFestivalLamp(c,64+153*i,48+Math.sin(i*Math.PI/4)*23,67,i);
  }
  const buttons=Array.from(scr.querySelectorAll('button'));
  for (const el of buttons) {
    // 某些触屏在连续划笔后只派发轻触，缺少合成 click。松手仍在原按钮内才确认，滚动和拖出可取消。
    let start: Touch | undefined;
    el.addEventListener('touchstart', e => { start=e.touches.length===1 ? e.touches[0] : undefined; }, {passive:true});
    el.addEventListener('touchend', e => {
      if (!start || e.changedTouches[0]?.identifier!==start.identifier) return;
      const {clientX:x,clientY:y}=e.changedTouches[0];
      const moved=Math.hypot(x-start.clientX,y-start.clientY);
      start=undefined;
      e.preventDefault();
      if (moved<12 && document.elementFromPoint(x,y)===el) el.click();
    }, {passive:false});
  }
  return buttons;
}

export const RACE_CSS=`
.scr.race-panel{position:absolute;z-index:20;isolation:isolate;overflow:auto;touch-action:pan-y;justify-content:safe center;
  align-items:flex-start;color:#f9e6bc;background:#081522 url('art/opening/festival.webp') 55% center/cover no-repeat;
  font:400 min(1.55vw,2.45vh)/1.75 var(--font-body)}
.race-panel section{width:40%;padding:4vh 0 4vh 6vw;box-sizing:border-box;text-align:left}
.race-panel h2,.race-panel h3,.race-panel p,.race-panel nav{padding:0;margin:0 0 1em}
.race-panel small{color:#f5c981;font-size:.97em;letter-spacing:.2em}
.race-panel h2{font:600 3.5em/1.45 var(--font-title);letter-spacing:.12em;margin:.08em 0 .38em}
.race-panel h3{font-size:1.3em;line-height:1.4;font-weight:400;margin:0}
.race-panel h3 b{font:500 2em/1.15 var(--font-title);color:#ffe093}
.race-panel canvas{display:block;width:95%;height:auto}
.race-panel aside{font-size:.84em;color:#c1c9c5;margin:.4em 0 1.7em}
.race-panel .race-best{color:#e6c48d;font-size:.94em}
.race-panel nav{display:flex;gap:.8em;margin:0}
.race-panel button{flex:1;background:#07161ec9;border:1px solid #f0c68288;color:inherit;font:inherit;letter-spacing:.1em;
  height:max(48px,3.1em);cursor:pointer;touch-action:manipulation}
.race-panel button.on{background:#f5d69a;color:#281805;border-color:#ffe6b5}
@media(max-aspect-ratio:13/10) {
  .scr.race-panel{font-size:min(2vw,2.4vh);background-position:40% center}
  .race-panel section{width:49%;padding-left:5vw}
}
@media(orientation:portrait) {
  .scr.race-panel{background:linear-gradient(transparent 18%,#081522 42%),url('art/opening/festival.webp') 95% top/auto 41% no-repeat,#081522;
    font-size:clamp(14px,min(4.1vw,2.12vh),26px)}
  .race-panel section{width:100%;padding:32vh 8vw 4vh;text-align:center}
  .race-panel canvas{margin:auto;width:min(72vw,42vh)}
  .race-panel h2{font-size:2.45em;margin:0 0 .18em}
  .race-panel p,.race-panel aside{margin:0 0 .65em}
}
@media(max-height:540px) and (orientation:landscape) {
  .scr.race-panel{font-size:max(12px,min(2.4vw,3.25vh));background-position:center}
  .race-panel section{padding:3vh 3vw;width:51%;background:linear-gradient(90deg,#081522dd 76%,transparent)}
  .race-panel h2{font-size:2em;margin:0}
  .race-panel p,.race-panel aside{margin:0 0 .4em}
  .race-panel canvas{width:80%}
}
`;

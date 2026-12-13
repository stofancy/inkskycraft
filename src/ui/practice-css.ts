// 演武以三幅竖画选幕。常用练习直达，行装和招式另页展开。
export const PRACTICE_CSS = /* css */ `
.scr.practice-screen{position:absolute;z-index:20;overflow:auto;justify-content:safe center;
  background:linear-gradient(110deg,#09141ed4,#10171df5),url('art/panoramas/stage1-dawn.webp') center/cover}
.practice-panel{flex:none;width:min(91vw,126vh,1380px);font-size:clamp(14px,min(1.85vh,1.5vw),22px);
  line-height:1.45;padding:1.2em 0;--line:#d5b5785c;--lit:#ffdc97}
.practice-panel header,.practice-actions{display:flex;align-items:center;gap:1.8em;border-block-end:1px solid var(--line)}
.practice-panel header{padding-bottom:1em;margin-bottom:1.5em}
.practice-panel h1{font:600 2.7em/1.2 var(--font-title);letter-spacing:.2em;white-space:nowrap}
.practice-panel header p{color:#dfd6c2;letter-spacing:.08em}
.practice-panel h2{display:flex;align-items:center;gap:.9em;font-size:.94em;letter-spacing:.26em;
  color:var(--lit);padding:.15em 0 .4em}
.practice-panel h2::after{content:"";height:1px;background:linear-gradient(90deg,var(--line),transparent);flex:1}
.practice-panel .mi+h2{margin-top:1.2em}
.practice-content{display:grid;grid-template-columns:1.2fr 1fr;gap:3.1em}
.practice-panel .mi{font-size:1.16em;letter-spacing:.09em;min-height:2.21em;gap:.52em;padding:.12em .66em;cursor:pointer;color:#ebdfc6}
.practice-panel .mi .ms{color:#c4bcad;font-size:.82em;letter-spacing:.05em;opacity:1;text-align:right}
.practice-panel .mi.on{color:#ffedcb;background:linear-gradient(90deg,#aa371ead,transparent)}
.practice-panel .mi.on .ms,.practice-panel .mi[aria-pressed=true] .ms{color:var(--lit)}
.practice-panel .mi.on::after{display:none}
.practice-panel .mi .mk{height:.35em;width:.35em;background:#ffd694;box-shadow:none}
.practice-panel .mi[aria-pressed=true] .mk{transform:rotate(45deg) scale(1)}
.practice-panel .practice-step{display:grid;place-items:center;cursor:pointer;color:#f8d499;border:0;
  background:none;font:400 1.38em/1 var(--font-title);min-width:1.36em;height:1.4em}
.practice-step:hover{background:#cbb17726}
.practice-list .ms:has(+.practice-step){min-width:6em;text-align:center}
.practice-scenes{display:flex;gap:1em;min-height:28em}
.practice-scenes .mi{flex:1;isolation:isolate;flex-direction:column;justify-content:flex-end;border:1px solid #dac38866;
  box-shadow:0 1.2em 1.7em #03060c47;overflow:hidden;padding-bottom:1.6em;color:#ffeac7;
  background:linear-gradient(0deg,#0c171fdd,transparent 70%);text-shadow:0 1px 5px #0d0c0a;transition:flex .32s}
.practice-scenes .mi::before{position:absolute;content:"";inset:0;z-index:-1;background:center/cover;opacity:.81;transition:opacity .3s}
.practice-scenes .mi[data-practice=stage-1]::before{background-image:url('art/panoramas/stage1-dawn.webp')}
.practice-scenes .mi[data-practice=stage-2]::before{background-image:url('art/panoramas/stage2-river.webp')}
.practice-scenes .mi[data-practice=stage-3]::before{background-image:url('art/panoramas/stage3-storm.webp')}
.practice-scenes .mi .ml{writing-mode:vertical-rl;letter-spacing:.36em;flex:none;font:600 1.47em/1.35 var(--font-title)}
.practice-scenes .mi .ms{order:-1;letter-spacing:.12em;font-size:.75em;color:#fff1ce}
.practice-scenes .mi .mk{display:none}
.practice-scenes .mi[aria-pressed=true]{flex:1.28;border-color:#e9bc67}
.practice-scenes .mi[aria-pressed=true]::before,.practice-scenes .mi.on::before{opacity:1}
.practice-scenes .mi[aria-pressed=true]::after{display:block;content:"";position:absolute;inset:.26em;pointer-events:none;
  border:1px solid #f2d7937a;background:linear-gradient(0deg,#130f0bd9,transparent 58%);height:auto;z-index:-1}
.practice-scenes .mi.on{outline:2px solid var(--lit);outline-offset:3px}
.practice-actions{margin-top:1.4em;padding:.85em 0;justify-content:space-between;border-block:1px solid var(--line)}
.practice-actions .mi{gap:1.15em}.practice-actions .mi:first-child .ml{color:var(--lit)}
.practice-panel .hint{position:static;margin-top:1.4em;opacity:1;font-size:.87em;letter-spacing:.08em;color:#cebea3}
.practice-panel.gear{width:min(88vw,94vh,1010px)}
.practice-panel.gear .practice-content{grid-template-columns:1fr 1fr;row-gap:1.25em;
  grid-template-areas:"levels mates" "assists mates" "spell spell"}
.practice-panel .levels{grid-area:levels}
.practice-panel .assists{grid-area:assists}
.practice-panel .mates{grid-area:mates}
.practice-panel .mantra-book{grid-area:spell;margin-top:0}
.practice-note{color:#d2cab8;padding:.35em 1.8em .85em}
.practice-panel.talents .practice-content{grid-template-columns:repeat(2,1fr);gap:.37em 1.7em}
.practice-panel.talents .mi:not([data-practice=back]){display:grid;grid-template-columns:auto 1fr auto;gap:.18em .65em;
  border-bottom:1px solid var(--line);padding:.42em}
.practice-panel.talents .mi .mk{grid-row:span 2;width:2em;height:2em;transform:none;background:none;display:grid;place-items:center}
.practice-panel.talents .mi img{width:100%}
.practice-panel.talents .mi p{font-size:.76em;letter-spacing:0;color:#c8c1b1;grid-column:2/4}
.practice-panel.talents .mi[aria-pressed=true]{background-color:#597c6e45;color:#ffda96}
.practice-panel.talents>.mi{width:fit-content;margin:1em auto 0}
@media(max-aspect-ratio:1/1),(max-width:740px){
  .practice-panel,.practice-panel.gear{font-size:clamp(13px,3.1vw,18px);width:90vw}
  .practice-panel.route{padding-block:.7em}
  .practice-content,.practice-panel.gear .practice-content,.practice-panel.talents .practice-content{grid-template-columns:1fr;gap:1.3em}
  .practice-scenes{min-height:0;height:clamp(10em,16vh,15em);gap:.65em}
  .practice-scenes .mi{padding:.8em .1em}.practice-scenes .mi .ml{font-size:1.17em;letter-spacing:.15em}
  .practice-panel header{gap:1em;margin-bottom:1.1em}
  .practice-panel header h1{font-size:2.1em}.practice-panel header p{font-size:.94em}
  .practice-panel .mi{min-height:2.56em}.practice-panel .mi+h2{margin-top:.5em}
  .practice-panel .mi .ms{font-size:.85em}
  .practice-panel.gear .practice-content{grid-template-areas:"levels" "spell" "assists" "mates";gap:.7em}
  .practice-panel :is(.assists,.mates){display:grid;grid-template-columns:repeat(2,1fr);gap:.1em .55em}
  .practice-panel .assists{grid-template-columns:repeat(3,1fr)}
  .practice-panel :is(.assists,.mates) h2{grid-column:1/-1}
  .practice-panel :is(.assists,.mates) .mi{font-size:1.06em;letter-spacing:0;min-height:44px;padding:.25em;gap:.26em}
  .practice-panel .practice-note{grid-column:1/-1;padding:0;margin-top:-.1em}
  .practice-panel .practice-list .mi:has(.practice-step){gap:.24em;padding:.1em}
  .practice-panel .practice-list .ms:has(+.practice-step){min-width:5.1em}
  .practice-panel .practice-step{min-width:42px;height:42px}
  .practice-actions{gap:.25em;margin-top:.75em;padding:.5em 0}.practice-actions .mi{gap:.4em;padding:.1em;min-height:3em}
  .practice-actions .mi:first-child{display:grid;grid-template-columns:auto 1fr;row-gap:0}
  .practice-actions .mi:first-child .ms{grid-column:2;text-align:left;font-size:.8em;letter-spacing:0}
  .practice-panel .hint{font-size:.88em;letter-spacing:0;line-height:1.8;margin-top:.85em}
}
@media(max-width:740px) and (orientation:landscape){
  .practice-panel.gear{font-size:13px;width:94vw}
  .practice-panel.gear header{margin-bottom:.6em;padding-bottom:.5em}
  .practice-panel.gear .practice-content{grid-template-columns:minmax(14em,.8fr) 1fr;
    grid-template-areas:"levels spell" "assists spell" "mates mates";gap:.6em 1.6em}
  .practice-panel .assists{grid-template-columns:1fr}
  .practice-panel .mates{grid-template-columns:repeat(4,1fr)}
  .practice-panel .levels .ms:has(+.practice-step){min-width:3.4em}
  .practice-panel .mantra-book{padding-top:0;border:0}
}
@media(pointer:coarse){.practice-panel .hint{display:none}}
`;

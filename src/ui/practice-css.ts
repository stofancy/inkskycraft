// 演武以三幅竖画选幕。常用练习直达，行装和招式另页展开。
export const PRACTICE_CSS = /* css */ `
.scr.practice-screen{position:absolute;z-index:20;overflow:auto;touch-action:pan-y;justify-content:safe center;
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
.practice-panel.gear{width:min(92vw,119vh,1270px);padding-block:.8em}
.practice-panel.gear header{padding-bottom:.7em;margin-bottom:1em}
.practice-panel.gear .practice-content{grid-template-columns:1.15fr .8fr 1fr;gap:1em 2.55em;
  grid-template-areas:"levels assists mates" "study study study" "spell spell spell"}
.practice-panel.gear .practice-actions{margin-top:.7em;padding:.56em 0}
.practice-panel.gear .hint{margin-top:.9em}
.practice-panel .levels .ms:has(+.practice-step){min-width:3.3em;text-align:center}
.practice-panel .levels .mi{padding-inline:.4em;gap:.4em}
.practice-panel .mi[data-practice=apply]{color:var(--lit);background-color:#8f311c69}
.firing-preview{grid-area:study;display:grid;align-items:center;grid-template-columns:1fr 1fr 1.5fr;
  border-top:1px solid var(--line);padding-top:.8em;gap:1em}
.firing-preview figure{margin:0;display:flex;align-items:center;gap:.35em}
.firing-preview svg{width:9.4em;max-width:66%;background:radial-gradient(ellipse,#15566151 0%,transparent 75%)}
.firing-preview figcaption{color:#ddd0b1;letter-spacing:.06em;font-size:.93em}
.firing-preview b{color:var(--lit);font-size:1.14em;letter-spacing:.08em}
.firing-preview p{margin:.35em 0 0;line-height:1.56;color:#decfbb;text-wrap:balance}
.practice-panel .practice-note{letter-spacing:0;padding:.35em .65em .85em}
.practice-panel .levels{grid-area:levels}
.practice-panel .assists{grid-area:assists}
.practice-panel .mates{grid-area:mates}
.practice-panel .mantra-book{grid-area:spell;margin-top:0}
.practice-note{color:#d2cab8}
.practice-actions .mi[data-practice=replies]{color:#98ecdf;white-space:nowrap}
.reply-book header b{margin-left:auto;color:var(--lit);font-weight:400;font-size:1.16em;letter-spacing:.1em}
.reply-note{font-size:1.17em;line-height:1.7;color:#ede1c4;margin:0 0 1.4em;text-wrap:balance}
.reply-note.passed{color:#9df0d4}.reply-note.missed{color:#ffc09b}
.reply-list{display:grid;grid-template-columns:repeat(4,1fr);gap:1.2em}
.reply-card{cursor:pointer;background:linear-gradient(180deg,#102a32a6,#0d1c22);border-block:1px solid var(--line);
  padding:1em .8em 1.4em;min-width:0}
.reply-card.on{outline:2px solid var(--lit);outline-offset:3px;
  background:linear-gradient(180deg,#1940529c,#581e17d9)}
.reply-card svg{width:100%;display:block;margin-bottom:1em;overflow:visible}
.reply-card h2{font-size:1.42em;letter-spacing:.08em;gap:.48em;white-space:nowrap}
.reply-card h2::after{display:none}
.reply-card i{width:1.55em;line-height:1.55em;text-align:center;color:var(--lit);border:1px solid #dcad69a6;font-size:.78em;font-style:normal}
.reply-card em{margin-left:auto;transform:rotate(-7deg);padding:.05em .22em;border:2px solid #edac80;background:#932f24;
  font-size:.83em;color:#ffeacb;font-style:normal}
.reply-card p{line-height:1.7;font-size:1.05em;color:#e0d7bf;text-wrap:balance}
.reply-book .practice-actions .hint{margin:0;white-space:normal;text-align:right}
@media(max-width:899px),(max-aspect-ratio:1/1){
  .reply-list{grid-template-columns:repeat(2,1fr);gap:1.1em}
  .reply-card{padding:.65em .7em .85em}
  .reply-card h2{font-size:1.25em}.reply-card p{font-size:1.03em}
  .reply-card svg{margin:0 auto .65em;max-width:240px}
}
@media(max-width:560px){
  .reply-book header p{display:none}
  .reply-book .reply-note{font-size:1.1em;min-height:3.4em;margin:0 0 .82em}
  .reply-book .practice-actions{flex-wrap:wrap}
  .reply-book .practice-actions .hint{flex-basis:100%;text-align:left}
}
@media(max-width:370px){
  .reply-card h2{font-size:1.12em}.reply-card{padding:.45em}
  .reply-list{gap:.8em}
}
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
  .practice-panel.gear .practice-content{grid-template-areas:"levels" "study" "assists" "mates" "spell";gap:.7em}
  .firing-preview{grid-template-columns:repeat(2,minmax(0,1fr));gap:.6em}
  .firing-preview figure{flex-direction:column}
  .firing-preview svg{max-width:94%;width:10em}
  .firing-preview div{grid-column:1/-1;text-align:center}
  .firing-preview p{margin:.25em auto 0}
  .practice-panel.gear .practice-actions{position:sticky;bottom:0;background:#0d1820;z-index:1;gap:.2em}
  .practice-panel.gear .practice-list .mi{scroll-margin-block-end:5em}
  .practice-panel.gear .practice-actions .mi{min-height:44px;font-size:1.07em;letter-spacing:.03em}
  .practice-panel :is(.assists,.mates){display:grid;grid-template-columns:repeat(2,1fr);gap:.1em .55em}
  .practice-panel .assists{grid-template-columns:repeat(2,1fr)}
  .practice-panel :is(.assists,.mates) h2{grid-column:1/-1}
  .practice-panel :is(.assists,.mates) .mi{font-size:1.06em;letter-spacing:0;min-height:44px;padding:.25em;gap:.26em}
  .practice-panel .practice-note{grid-column:1/-1;padding:0;margin-top:-.1em}
  .practice-panel .practice-list .mi:has(.practice-step){gap:.24em;padding:.1em}
  .practice-panel .practice-list .ms:has(+.practice-step){min-width:5.1em}
  .practice-panel .practice-step{min-width:42px;height:42px}
  .practice-actions{gap:.25em;margin-top:.75em;padding:.5em 0}.practice-actions .mi{gap:.4em;padding:.1em;min-height:3em}
  .practice-actions .mi:first-child{display:grid;grid-template-columns:auto 1fr;row-gap:0}
  .practice-actions .mi:first-child .ms{grid-column:2;text-align:left;font-size:.8em;letter-spacing:0}
  .practice-panel.route .practice-actions{position:relative;padding:.18em 0 1.55em}
  .practice-panel.route .practice-actions .mi{font-size:1.08em;letter-spacing:.04em;gap:.28em}
  .practice-panel.route .practice-actions .mi:first-child{display:flex;position:static}
  .practice-panel.route .practice-actions .mi:first-child .ms{position:absolute;bottom:.22em;left:.9em;white-space:normal}
  .practice-panel .hint{font-size:.88em;letter-spacing:0;line-height:1.8;margin-top:.85em}
}
@media(max-width:740px) and (orientation:landscape){
  .practice-panel.gear{font-size:13px;width:94vw}
  .practice-panel.gear header{margin-bottom:.6em;padding-bottom:.5em}
  .practice-panel.gear .practice-content{grid-template-columns:minmax(16em,.9fr) 1.1fr;
    grid-template-areas:"levels study" "assists mates" "spell spell";gap:.8em 1.5em}
  .practice-panel :is(.assists,.mates){grid-template-columns:1fr}
  .practice-panel .levels .ms:has(+.practice-step){min-width:3.4em}
}
@media(pointer:coarse){.practice-panel .hint{display:none}}
`;

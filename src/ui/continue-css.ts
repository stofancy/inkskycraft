/** 续关与战败共用失手时的战场图。地图只缩放，标记相对原战场定位。 */
export const CONTINUE_CSS = /* css */ `
.scr.loss-screen{position:absolute;z-index:20;overflow:auto;overscroll-behavior:contain;justify-content:safe center;
  background:linear-gradient(95deg,#07121970,#080d10e6 55%,#080d10bc),linear-gradient(transparent 62%,#0d0a08af),
  var(--loss-art) center/cover no-repeat,#0a1115}
.scr.loss-screen[aria-hidden]{display:none}
.loss-sheet{width:47em;max-width:92%;display:grid;grid-template-columns:17em 1fr;column-gap:3em;row-gap:1.12em;
  align-items:center;font-size:clamp(14px,min(1.77vw,2.5vh),30px);color:var(--paper);text-shadow:0 .1em .3em #000a}
.loss-map{grid-row:1/5;align-self:center;min-width:0}
.loss-frame{position:relative;aspect-ratio:3/4;background:#191918 var(--loss-art) center/cover;
  box-shadow:0 0 0 1px var(--gold),0 0 0 5px #151412,0 0 0 6px #dcb75e73,0 1em 3em #000a}
.loss-frame canvas{width:100%;height:100%;display:block}
.loss-frame:has(.loss-point)::before,.loss-frame:has(.loss-point)::after{content:"";position:absolute;opacity:.8;
  filter:drop-shadow(1px 1px 1px #0007)}
.loss-frame::before{left:0;top:var(--hit-y);width:100%;border-top:1px dashed #ffecc1}
.loss-frame::after{top:0;left:var(--hit-x);height:100%;border-left:1px dashed #ffecc1}
.loss-point{position:absolute;z-index:1;top:var(--hit-y);left:var(--hit-x);transform:translate(-50%,-50%);
  width:1.8em;aspect-ratio:1;border-radius:50%;border:2px solid #ffe199;background:#65120a90;box-shadow:0 0 0 2px #841f14,0 1px 6px #000}
.loss-point::before{content:"";position:absolute;inset:18%;border:1px solid #ffe6b7;background:var(--red);transform:rotate(45deg)}
.loss-map figcaption{display:flex;justify-content:space-between;margin-top:1.2em;font-size:.88em;letter-spacing:.14em;
  color:#e6dcc8}
.loss-map figcaption b{font-weight:700;color:#ffdd97}
.scr.impact-screen{position:absolute;z-index:20;gap:2vh;padding:2vh 0}
.impact-closeup{position:relative;aspect-ratio:3/4;width:min(76vw,54vh,540px);background:var(--black,#111a20);
  box-shadow:0 0 0 1px var(--gold),0 0 0 5px #151412,0 0 0 6px #dcb75e73}
.impact-screen .menu.h{margin:0;font-size:clamp(18px,2.7vh,32px)}
.impact-screen .menu .mi{font-size:inherit;color:var(--paper);letter-spacing:.18em;min-height:44px;cursor:pointer}
.impact-screen .menu .mi.on::after{display:none}
.impact-map{position:absolute;inset:0;container-type:inline-size;isolation:isolate;
  background:radial-gradient(ellipse,#102026b5,#031018f7 93%);color:#fff1ce}
.impact-map canvas{display:block;width:100%;height:100%}
.impact-legend,.impact-tip{position:absolute;inset-inline:0;text-align:center;font:600 max(13px,6.2cqw)/1.2 var(--font-title)}
.impact-legend{top:5.2%;display:flex;justify-content:space-evenly;letter-spacing:.15em}
.impact-legend span::before{display:inline-block;content:"";width:.7em;height:.7em;background:#ff7659;
  margin-right:.5em;transform:rotate(45deg);box-shadow:0 0 12px #ff765978}
.impact-legend span:first-child::before{background:#8effed;border-radius:50%;box-shadow:0 0 12px #87ffe978}
.impact-tip{bottom:4.2%;font-size:clamp(12px,7.1cqw,30px);letter-spacing:.03em}
@container (max-width:128px){.impact-tip{bottom:3%;font-size:10px}}
.loss-head{position:relative;isolation:isolate;display:flex;flex-direction:column;align-items:flex-start;justify-content:center;gap:.62em}
.loss-head img{position:absolute;right:-1em;bottom:-.9em;z-index:-1;width:11.5em;
  mask-image:linear-gradient(#000 70%,transparent);filter:drop-shadow(0 .4em .7em #0005)}
.loss-stage{letter-spacing:.16em;color:#f6d895}
.loss-title{display:flex;align-items:center;gap:.75em}
.loss-head h1{font:900 3em/1.17 var(--font-title);letter-spacing:.12em;filter:url(#ik-rough-s)}
.loss-head .rec{font-size:1em;width:1.65em;height:3.8em;border-radius:2px;box-shadow:none}
.loss-progress{display:flex;flex-wrap:wrap;gap:.25em .85em;font-size:.93em;line-height:1.35;letter-spacing:.04em;color:#e0d6bc}
.loss-progress span{white-space:nowrap}
.loss-body{border-top:1px solid #bd9a5980}
.loss-marks{display:flex;align-items:center;justify-content:space-between;padding:1em 0 .8em;color:#ded4bf}
.loss-marks b{display:block;margin-top:.12em;font:600 2em/1.15 var(--font-number);font-variant-numeric:tabular-nums;color:var(--paper)}
.loss-hi{text-align:right}
.loss-hi b{font-size:1.3em;color:#ffdf9a}
.loss-time{display:flex;align-items:center;gap:.4em;color:#f5d793}
.loss-time .cnt{position:relative;width:3.5em;aspect-ratio:1}
.cnt svg{width:100%;height:100%;transform:rotate(-90deg);fill:none;stroke-width:9}
.cnt .rg{stroke:currentColor;stroke-linecap:round;transition:stroke-dashoffset .25s linear}
.cnt .rb{stroke:#fff1be26}
.cnt .cn{position:absolute;inset:0;display:grid;place-items:center;font-size:1.7em;font-weight:700}
.loss-time:has(.low){color:#ff9b80}
.loss-terms{line-height:1.65;letter-spacing:.04em;text-wrap:balance}
.loss-terms strong{color:#ffad91;white-space:nowrap}
.loss-terms p+p{color:#ffd998}
.loss-terms svg{width:1.2em;vertical-align:-.2em;margin-left:.2em}
.loss-sheet .menu.h{margin:0;gap:.9em}
.loss-sheet .menu.h .mi{flex:1;min-height:46px;justify-content:center;gap:0;letter-spacing:.1em;font-size:1.14em;
  padding:.65em .2em;color:var(--paper);border:1px solid #d7b56d94;background:#100c0aa6;touch-action:manipulation}
.loss-menu .mi .ml{flex:none}
.loss-sheet .menu.h:has([data-action="drill"]){gap:.48em}
.loss-sheet .menu.h:has([data-action="drill"]) .mi{font-size:1.03em;letter-spacing:.035em}
.loss-sheet .menu.h:has([data-action="drill"]) .mi.on .mk{display:none}
.loss-menu .mi .mk,.loss-hint:empty{display:none}
.loss-sheet .menu.h .mi.on{background:linear-gradient(110deg,#a43827,#6c2217);border-color:#eac583;color:#fff4d9}
.loss-sheet .menu.h .mi.on .mk{display:block;position:absolute;left:1em;width:.35em;height:.35em;background:#ffdb93;box-shadow:none}
.loss-screen .loss-hint{position:static;opacity:1;line-height:1.4;letter-spacing:.03em;font-size:max(12px,.8em);color:#ccc1aa}

@media(max-width:760px) and (orientation:landscape),(max-height:560px) and (orientation:landscape){
  .loss-sheet{font-size:clamp(14px,min(2.55vw,4.2vh),19px);width:93%;max-width:51em;grid-template-columns:min(27vw,53vh) 1fr;gap:.52em 2.1em;padding-block:.5em}
  .loss-map figcaption{font-size:13px;letter-spacing:.05em}
  .loss-head{gap:.25em}
  .loss-head h1{font-size:2em}
  .loss-head img{width:7em;bottom:-.45em;right:0}
  .loss-head .rec{display:block;text-align:center;line-height:1.55;width:4em;height:1.65em}
  .loss-stage,.loss-terms{letter-spacing:.02em}
  .loss-marks{padding:.45em 0}
  .loss-marks b{font-size:1.35em}
  .loss-time .cnt{width:2.75em}
  .loss-time .cn{font-size:1.35em}
  .loss-terms{line-height:1.45}
  .loss-terms p{display:inline}
  .loss-terms svg{display:none}
  .loss-sheet .menu.h .mi{padding:.36em .12em;letter-spacing:.05em}
  .loss-sheet .menu.h .mi.on .mk{display:none}
}
@media(orientation:portrait){
  .loss-screen{background-position:center}
  .loss-sheet{width:min(88vw,63vh);max-width:580px;font-size:clamp(15px,min(4.35vw,2.54vh),23px);
    grid-template-columns:42% 1fr;gap:1.15em 7%;padding-block:1em}
  .loss-map{grid-row:auto}
  .loss-map figcaption{font-size:max(13px,.8em);letter-spacing:.03em}
  .loss-point{width:1.28em}
  .loss-head{align-self:stretch;justify-content:flex-end;gap:.32em}
  .loss-head img{position:static;align-self:center;margin:-.6em 0;width:auto;height:min(37vw,24vh,193px)}
  .loss-head h1{font-size:1.98em;letter-spacing:.05em}
  .loss-stage,.loss-progress{font-size:max(13px,.86em);letter-spacing:.02em}
  .loss-head .rec{display:block;text-align:center;line-height:1.55;width:4em;height:1.65em}
  .loss-marks{padding:.8em 0}
  .loss-marks b{font-size:1.55em}
  .loss-hi b{font-size:1.25em}
  .loss-time .cnt{width:2.85em}
  .loss-time .cn{font-size:1.35em}
  .loss-body,.loss-menu,.loss-hint{grid-column:1/-1}
  .loss-terms{letter-spacing:0}
  .loss-sheet .menu.h .mi{letter-spacing:.05em}
  .loss-sheet .menu.h .mi.on .mk{display:none}
}
`;

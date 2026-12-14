// 章间选招用整幅画卷。卡片按视口高度缩放，手机竖屏改为逐行阅读。
export const REST_CSS = /* css */ `
.scr.rest-screen{position:absolute;z-index:20;overflow:auto;align-items:center;justify-content:safe center;
  background:linear-gradient(#091b25a8,#15201ebd 33%,#080f12ba 75%,#07151de6),url('art/rest/lake.webp') center/cover}
.panel.rest-panel{display:flex;flex-direction:column;align-items:stretch;width:min(93vw,122vh,1250px);
  max-height:none;overflow:visible;flex:none;padding:1.2em 0;border:0;box-shadow:none;background:none;
  font-size:clamp(13px,min(1.87vh,1.6vw),20px)}
.rest-panel::before,.rest-panel::after{display:none}
.rest-title{text-align:center;position:relative;color:#fff5dc;text-shadow:0 2px 8px #0a1113}
.rest-kicker{font-size:.92em;color:#f9da99;letter-spacing:.2em;display:flex;justify-content:center;align-items:center;gap:1em}
.rest-kicker::before,.rest-kicker::after{content:"";width:5.2em;height:1px;background:linear-gradient(90deg,transparent,#e9c577)}
.rest-kicker::after{transform:rotate(180deg)}
.rest-title h1,.inventory-title{font:600 2.75em/1.2 var(--font-title);letter-spacing:.21em;padding-left:.21em;margin:.24em 0}
.rest-title p{letter-spacing:.1em;color:#fff2d8;font-size:1em}
.rest-title .credit{position:absolute;right:0;bottom:.1em;display:flex;align-items:center;gap:.46em;font-weight:600;color:#ffe09d}
.credit b{font:600 1.85em var(--font-number);color:#fff3d1}
.relic{display:inline-grid;place-items:center}
.relic>i{grid-area:1/1;display:block;width:2.6em;aspect-ratio:1;background:url('art/rest/relics.webp') no-repeat;background-size:400% 300%;filter:drop-shadow(0 3px 4px #0009)}
.choice-grid{display:grid;grid-template-columns:repeat(3,minmax(0,1fr));gap:1.4em;margin:2.1em 0 1.25em}
.choice-card{--route:#e5c080;cursor:pointer;position:relative;border:1px solid #ead5a16b;padding:1.2em 1.6em 1.6em;
  display:flex;flex-direction:column;text-align:left;min-height:22em;
  color:var(--paper);background:linear-gradient(145deg,#172523f7,#0b161be8 60%,#0d1619f5);
  box-shadow:0 .8em 1.8em #0c151650;transition:border-color .17s,box-shadow .17s}
.choice-card[data-route="醒狮"]{--route:#ffc366}.choice-card[data-route="照水鲤"]{--route:#68ead6}
.choice-card[data-route="朱"]{--route:#ffa37c}.choice-card[data-route="青"]{--route:#91ddf3}
.choice-card[data-route="雷"]{--route:#dcbbff}.choice-card[data-route="伙伴"],.choice-card[data-route="守备"]{--route:#a1e0c8}
.choice-card::before,.choice-card::after{content:"";pointer-events:none;position:absolute}
.choice-card::before{inset:.32em;border:1px solid #c8b6743d}
.choice-card::after{height:.82em;width:.82em;bottom:-.45em;left:calc(50% - .4em);transform:rotate(45deg);background:#141f20;border:1px solid #cbb276a8}
.choice-card.on{border-color:var(--route);background:linear-gradient(152deg,#323c34f7,#142924f9 50%,#162220f7);
  box-shadow:0 0 0 1px var(--route),0 .55em 1.8em #091317a3}
.choice-card.on::after{background:#be4325;border-color:#ffdf8e;box-shadow:0 0 .8em #ffb86199}
.choice-card.on::before{border-color:#edd49e82}
.choice-head{display:flex;justify-content:space-between;align-items:center;gap:.6em;min-height:2.35em;margin-bottom:.55em}
.choice-route,.choice-cost{color:var(--route);letter-spacing:.13em}
.choice-sigil img{display:block;width:2.35em;height:2.35em}
.choice-card strong{color:#ffefd0;font:600 1.75em/1.35 var(--font-title);letter-spacing:.12em}
.choice-card p{font-size:1em;color:#eddfc4;line-height:1.75;margin:.85em 0 .35em}
.choice-card .passive-preview,.supply-art{height:8.2em;display:grid;place-items:center;margin-top:.75em;padding:0 0 .6em;
  border-bottom:1px solid #dbc48c45;background:radial-gradient(ellipse closest-side,#daecdf0d,transparent)}
.choice-card .passive-preview svg{width:100%;height:7.4em}
.choice-card .passive-preview>span{display:none}
.supply-art .relic>i{width:7.1em}.supply-art .relic>i:not(:only-child){width:5.8em}
.supply-art .relic>i:first-child:not(:only-child){margin-right:3.3em;margin-bottom:1.2em}
.supply-art .relic>i+i{margin-left:3.3em;margin-top:1.2em}
.choice-state{margin-top:auto;padding-top:.75em;color:var(--route);font-size:.91em;letter-spacing:.05em}
.choice-card.unavailable{background:#16191aee;border-style:dashed}
.choice-card.unavailable .relic{opacity:.68;filter:saturate(.53)}
.choice-card.unavailable strong,.choice-card.unavailable p{color:#c1baa8}.choice-card.unavailable .choice-state{color:#ffb59b}
.panel .menu.rest-menu{display:flex;flex-direction:row;justify-content:center;gap:2em;flex-wrap:wrap;margin:0}
.rest-panel .rest-menu .mi{font-size:1.06em;padding:.53em 1.4em;gap:.8em;color:#e9dfca;letter-spacing:.12em}
.rest-panel .rest-menu .ms{font-size:.82em;letter-spacing:.06em;margin-left:.7em;color:#f3ddad}
.rest-panel .rest-menu .mi.on{color:#ffdb90}
.rest-panel .pfoot{font-size:max(14px,.86em);margin-top:.9em;opacity:1;color:#e3d8bf;letter-spacing:.06em}
.inventory-book[hidden]{display:none}
.inventory-book{padding:1.45em 1.65em;max-height:69vh;overflow:auto;overscroll-behavior:contain;
  background:#0d191df7;border:1px solid #ba9c58aa;scrollbar-width:thin;scrollbar-color:#9b8059 #121813}
.inventory-active .rest-title,.inventory-active .choice-grid,.inventory-active .ph1,.inventory-active .pause-scene,
.inventory-active .pkeys,.inventory-active .pline,.inventory-active .mi:not([data-action="inventory"]){display:none}
.inventory-active .inventory-book{order:-1}
.inventory-title{font-size:1.9em;text-align:center;color:#ffedc3;margin:0 0 .65em}
.inventory-stats,.inventory-supply{display:flex;gap:.7em 1.4em;flex-wrap:wrap;align-items:center;justify-content:center;color:#ffe7bd}
.inventory-grid{display:grid;grid-template-columns:repeat(2,minmax(0,1fr));margin:1em 0;gap:0 1.6em}
.inventory-grid article{display:flex;align-items:flex-start;gap:.8em;border-top:1px solid #e6bd6b42;padding:.65em 0}
.inventory-grid small{display:inline-block;margin-left:.9em;color:#abddc9;font-size:.82em;white-space:nowrap}
.inventory-grid b{font-size:1.1em;color:#f4d48e}.inventory-grid p{font-size:.9em;line-height:1.48;color:#ded6c3;margin-top:.3em}
.inventory-grid i{width:2.4em;text-align:center;color:#f6d08a;font-size:1em}.inventory-grid img{width:2.4em;vertical-align:middle}
.inventory-empty{grid-column:1/-1;text-align:center;padding:.6em}
.inventory-supply{border-top:1px solid #e6bd6b42;padding-top:.85em;color:#aadbc9}.inventory-supply b{color:#efc377}
/* 掌中名册只占用本局所学的滚动区，收起入口始终留在下方。 */
.inventory-crew{container-type:inline-size;margin-top:1.1em;border-top:1px solid #e6bd6b42;padding-top:1em}
.inventory-crew>h2{color:#ffedc3;font:600 1.35em/1.3 var(--font-title);letter-spacing:.14em}
.inventory-crew>p{font-size:.92em;color:#d7ccb4;line-height:1.55;margin:.32em 0}
.crew-list{display:grid;grid-template-columns:repeat(2,minmax(0,1fr));column-gap:1.55em}
@container(max-width:32em){.crew-list{grid-template-columns:1fr}}
.crew-member{display:grid;grid-template-columns:3.55em 1fr;gap:.25em .75em;align-items:center;
  border-top:1px solid #e6bd6b36;padding:.75em 0}
.crew-member img{grid-row:1/3;width:100%;aspect-ratio:1;object-fit:contain;background:radial-gradient(ellipse at 50% 65%,#c5925540,transparent 72%)}
.crew-name,.crew-progress,.crew-marks{display:flex;align-items:center}
.crew-name{gap:.55em;color:#e5d9c0}
.crew-name b{font:700 1.2em var(--font-title);letter-spacing:.08em;color:#fff0c9}
.crew-name span{font-size:.9em;letter-spacing:.06em}
.crew-name strong{margin-left:auto;color:#ffcc73}
.crew-progress{font-size:.92em;line-height:1.45;color:#b4dcd4;white-space:nowrap}
.crew-marks{margin:0 .6em 0 auto;gap:.28em}
.crew-marks i{display:block;width:.58em;height:.58em;transform:rotate(45deg);border:1px solid #b8a379}
.crew-marks i.lit{border-color:#ffe7ae;background:#ffcb7b}
.crew-skill{grid-column:1/-1;display:flex;gap:.7em;font-size:.93em;color:#cfc9bc;line-height:1.5}
.crew-skill b{flex:none;font-weight:400;color:#ddbd84}
.crew-skill.learned{color:#ffedd0}.crew-skill.learned b{color:#a9e2c8}

.panel.inventory-active{display:flex;flex-direction:column}
.panel.inventory-active .inventory-book{min-height:0;touch-action:pan-y}
.panel.inventory-active .menu,.panel.inventory-active .pfoot{flex:none}
.panel.rest-panel.inventory-active{max-height:96vh;padding:.6em 0;font-size:clamp(15px,1.9vh,20px)}
.panel.inventory-active .rest-menu{margin-top:.65em}
.panel.inventory-active .rest-menu .mi{min-height:44px}
.panel.pause-panel.inventory-active{width:min(94%,860u);padding:20u;font-size:clamp(14px,21u,22px)}
.pause-panel.inventory-active .menu{margin-top:12u}
.pause-panel.inventory-active .mi{font-size:1.15em;justify-content:center}
.panel.inventory-active .pfoot,.touch-sheet .panel.inventory-active .pfoot{
  margin:.5em 0 0;padding:0;font-size:max(13px,.86em);letter-spacing:.05em;line-height:1.5;opacity:1;color:#e3d8bf}
@media(max-width:730px),(max-height:560px){
  .panel.rest-panel.inventory-active{width:94vw}
}
@media (max-width:730px) and (orientation:portrait){
  .panel.rest-panel{font-size:clamp(13px,3.45vw,17px);width:91vw}
  .rest-title h1{font-size:2em}.rest-title p{font-size:.92em}.rest-title .credit{top:1.1em;bottom:auto}
  .credit .relic{display:none}.credit b{font-size:1.2em}
  .choice-grid{grid-template-columns:1fr;gap:.85em;margin:1.2em 0 .75em}
  .choice-card{padding:1em 1.45em;display:grid;grid-template-columns:1fr 33%;gap:0 .7em;min-height:0}
  .choice-head{min-height:0;margin:0 0 .2em;font-size:.9em}
  .choice-sigil{display:none}.choice-card strong{font-size:1.3em}
  .choice-card p{grid-column:1;margin:.35em 0 0;line-height:1.5}
  .choice-card .passive-preview,.choice-card .supply-art{grid-column:2;grid-row:1/5;align-self:center;border-bottom:0;margin:0;width:100%;font-size:.85em}
  .choice-state{padding-top:.45em}.choice-card::after{height:.6em;width:.6em;bottom:-.35em}
  .panel .menu.rest-menu{gap:.1em}.rest-panel .rest-menu .mi{font-size:.96em;padding:.5em .75em}
  .inventory-book{padding:1.15em}.inventory-grid{grid-template-columns:1fr}
}
@media(max-height:560px) and (orientation:landscape){
  .panel.rest-panel{width:95vw;font-size:11px}.choice-grid{gap:.75em;margin:1em 0}
  .rest-title h1{font-size:2em}.choice-card{min-height:0;padding:.9em 1.25em}
  .choice-card .passive-preview,.supply-art{height:6em}.choice-card .passive-preview svg,.supply-art .relic>i{height:5.5em;width:auto}
}
`;

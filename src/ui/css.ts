// UI 样式。写法约定：`24u` = 24 * 游戏区缩放(--u)，`24h` = 24 * HUD 缩放(--hu)。
import { CONTINUE_CSS } from './continue-css';
import { MANTRA_CSS } from './mantra';
import { REST_CSS } from './rest-css';
import { PRACTICE_CSS } from './practice-css';
import { FONT_CSS } from './fonts';

const RAW = /* css */ `
.passive-preview{position:relative;border-bottom:1px solid #d8ba6933;padding:8u 0;height:150u}
.passive-preview>span{font-size:12u;color:var(--paper2)}
.passive-preview svg{display:block;width:100%;height:120u}
.passive-preview text{font:12px var(--f);text-anchor:middle;fill:#eee6d2;stroke:none}
.preview-sway{transform-origin:120px 105px;animation:preview-sway 2.5s ease-in-out infinite alternate}
@keyframes preview-sway{from{transform:rotate(-14deg)}to{transform:rotate(14deg)}}
.passive-dock{display:flex;flex-wrap:wrap;gap:8h}
.passive-icon{display:grid;place-items:center;width:25h;height:25h;border:1px solid var(--gold2);border-radius:50%;color:var(--gold)}
.passive-icon img{width:100%;height:100%;object-fit:contain}
.passive-status[data-gesture]{display:flex;align-items:center;width:100%;gap:.48em;font-size:.96em;letter-spacing:.025em;white-space:nowrap}
.passive-status.connected .passive-icon{position:relative;color:#fce4a9;background:#663019}
.passive-status.connected .passive-icon:after{content:'';position:absolute;right:-4h;bottom:-2h;width:10h;height:5h;
  border-left:3h solid #9fffda;border-bottom:3h solid #9fffda;transform:rotate(-45deg);filter:drop-shadow(0 0 2h #061924)}
.passive-status[data-gesture]>small{margin-left:auto;color:var(--gold);font-size:.95em}
.passive-status[data-gesture="收笔"]>small{color:#94ffe4}
.host.c .ink[data-koi]::after{content:attr(data-koi);position:absolute;left:-.32em;top:-.12em;font-size:.78em;line-height:1.55;min-width:1.55em;text-align:center;border-radius:1em;background:#122a2e;color:#efe6c7;border:1px solid #749d9c}
.host.c .ink[data-koi="鲤"]::after{color:#062728;background:#86f4df;border-color:#c1feee}
.passive-status{opacity:.65}.passive-status.triggered{opacity:1;filter:drop-shadow(0 0 4h #d8ba6988)}
@media(prefers-reduced-motion:reduce){.preview-sway{animation:none}}

.ik{position:absolute;inset:0;pointer-events:none;overflow:hidden;color:var(--paper);
  --f:var(--font-body);
  --paper:#efe6d2;--paper2:#b3a88f;--gold:#dcb75e;--gold2:#8d7333;--red:#e2452f;--red2:#a9241a;--ink:#0b0908;--ink2:#17120f;
  --u:1;--hu:1;font-family:var(--f);user-select:none;-webkit-user-select:none;text-rendering:optimizeLegibility}
.ik *{box-sizing:border-box;margin:0;padding:0}
.ik svg.defs{position:absolute;width:0;height:0}
.rehearsal{position:absolute;inset:0;z-index:30;opacity:.004;will-change:opacity}

/* 字体角色：标题书写感、正文阅读、数字整齐排列；占位家族由配置生成。 */
.ttl,.c-t,.w-name,.ph1,.big,.stage .sm,.res .rh .n,.end h1,.wseal,.chapter-seal,.warning-seal{font-family:var(--font-title)}
.digits,.mv,.gv,.bn .tm,.cnt .cn,.rr .rv,.qte-clock b,.sv{font-family:var(--font-number);font-variant-numeric:tabular-nums}
/* ---------- HUD 宿主 ---------- */
.host{position:absolute;transition:opacity .35s;display:flex;justify-content:center;align-items:flex-start;padding-top:60h}
.host.off{opacity:0}
/* 舷侧留白放飞行键与暂停，指针只在按钮上截取。触屏用下方操作区。 */
.flight-controls{position:absolute;top:max(4px,10h);width:min(calc(100% - 32px),max(150px,var(--column-width)));
  display:flex;align-items:center;justify-content:space-between;container-type:inline-size;
  font-size:clamp(12px,16h,18px);color:var(--paper);white-space:nowrap;text-shadow:0 1px 3px #000}
.flight-controls[hidden],.host.c .flight-controls,.host.off .flight-controls,.presentation-hidden .flight-controls{display:none}
.hud-pause{display:flex;align-items:center;gap:.48em;background:none;border:0;cursor:pointer;pointer-events:auto;
  min-height:max(30px,38h);font:inherit;color:var(--paper);text-shadow:inherit;touch-action:manipulation}
.hud-pause::before{content:"";width:.22em;height:.85em;border-inline:.18em solid var(--gold)}
@container(max-width:145px){.hud-pause::before{display:none}}
.hud-pause span{font-family:var(--font-number);color:var(--gold)}
.hud-pause:hover,.hud-pause:focus-visible{color:#ffdd95;text-shadow:0 0 .9em #ffb552}
.host.r:not(.c):has(.flight-controls:not([hidden])){padding-top:max(42px,60h)}
.hud{display:flex;flex-direction:column;gap:22h;width:var(--column-width);text-shadow:0 1px 3px #000c;
  font-size:clamp(12px,16h,20px);color:var(--paper2);font-variant-numeric:tabular-nums}
.lbl{font-size:14h;letter-spacing:.32em;color:var(--gold);display:flex;align-items:baseline;gap:8h;white-space:nowrap}
.hud .lbl,.stage .sn{font-size:inherit;color:var(--gold);letter-spacing:.24em}
.stage{transition:opacity .45s}
.ik:has(.cardl .card) .stage{opacity:0}
.stage .sn{display:flex;align-items:center;gap:18h}
.stage .sn span+span{font-size:.88em;color:var(--paper2);border-left:1px solid var(--gold2);padding-left:18h}
.stage .sm{font-size:39h;letter-spacing:.1em;line-height:1.3;margin-top:8h;color:var(--paper)}
.score .lbl{margin-bottom:6h;gap:16h;color:var(--paper2)}
.hud .score{position:relative}
.chain-clock{position:absolute;left:0;bottom:-.42em;width:min(100%,10em);height:max(2px,.16em);background:#d2ab6230}
.chain-clock i{display:block;height:100%;transform-origin:left;transform:scaleX(var(--left));background:linear-gradient(90deg,#ad6435,#ffe2a3)}
.chain-clock.fading i{background:#f76d47}
.host.c .chain-clock{bottom:-.15em}
.host.c .score .lbl [data-k=streak]{letter-spacing:0}
.digits{display:flex;font-size:35h;line-height:1.05;font-weight:700;color:var(--paper);text-shadow:0 1px 3px #000}
.d{display:inline-block;width:.64em;text-align:center}
.d.z{opacity:.25}
.mv{font-size:21h;font-weight:600;line-height:1;color:var(--gold);letter-spacing:0}
.mv small{font-size:.75em;margin-right:2h}
.mv.hot{color:#ffd76a;text-shadow:0 0 14h #ff9a3a90,0 1px 3px #000}
.fps{font-size:12px;color:var(--paper2);font-family:var(--font-number)}
.rescue{padding:8h 0 14h}
.rescue-count{display:flex;gap:16h;align-items:baseline;font-size:1.12em;color:var(--paper);letter-spacing:.08em}
.rescue-count b{font:600 1.2em var(--font-number);color:var(--gold)}
.lanterns{display:flex;align-items:flex-start;gap:11h;margin:8h 0 7h;color:var(--gold)}
.lantern{height:52h;opacity:.46}.lantern:nth-child(even){margin-top:5h}
.lantern.lit{opacity:1;color:#ffda92;filter:drop-shadow(0 0 6h #e2452f80)}
.lit .silk{fill:var(--red2)}
.rescue-effect{font-size:.95em}
.host:not(.c) .field-goal{flex-direction:column;gap:.45em}
.field-goal strong{color:var(--gold);font-weight:normal;white-space:nowrap}
.host:not(.c) .field-goal strong{height:1.45em;font-size:1.24em;letter-spacing:.12em}
.field-record{display:flex;align-items:center;gap:.56em;white-space:nowrap;color:var(--paper2);letter-spacing:.04em}
.host:not(.c) .field-record{font-size:.9em}
.host:not(.c) .field-record span::before{content:'已'}
.field-record b{color:var(--paper);letter-spacing:0}
.field-record .lanterns{margin:0;gap:.18em}
.field-record .lantern{height:1.5em;margin:0}
.path-record{color:#f6d497;letter-spacing:.04em;white-space:nowrap;font-size:.92em}
.host.c .path-record span,.host.c .field-goal strong:not(:empty)~.path-record{display:none}
.host.c .field-goal strong:empty{display:none}
.host.c .field-record{font-size:.9em;gap:.25em}
.host.c .long-goal .field-record{gap:.18em;letter-spacing:0;font-size:.84em}
.host.c .long-goal strong{letter-spacing:0}
.rescue:empty,.riposte:empty{display:none}
.inkrow{position:relative;display:flex;align-items:center;flex-direction:column;gap:7h;width:100%}
.ink{position:relative;width:232h;height:232h;display:flex;align-items:center;justify-content:center;flex-direction:column;gap:6h}
.ink svg{position:absolute;inset:0;width:100%;height:100%;color:var(--gold);overflow:visible}
.ink>div{position:relative;text-shadow:0 1px 3px #080e0d,0 0 6px #080e0d}
.ink [data-k="arc"]{transition:stroke-dashoffset .14s linear}
.ink-value{font:700 51h/1.1 var(--font-number);font-variant-numeric:tabular-nums;color:var(--paper)}
.ink-state{font:700 22h/1.25 var(--font-title);color:var(--paper2);letter-spacing:.12em}
.ready .ink-state{color:#ffdb80}
.charge{font-size:1em;color:var(--paper)}
.rushing .ink svg{color:#f26847;filter:drop-shadow(0 0 4h #db3922aa)}
.rushing .ink-state,.rushing .charge{color:#ff9e74;font-weight:700}
.brush-keys{line-height:1.6;text-wrap:balance;text-align:center}
.brush-keys.refund{color:#9fffe0}
.riposte{font-size:1.1em;letter-spacing:.12em;color:var(--gold)}
.stock{display:grid;gap:12h;margin:10h 0 0 28h}
.stock>div,.loadout{display:flex;align-items:center;gap:16h}
.stock>div>span{letter-spacing:.14em;white-space:nowrap}
.stock sup{margin-left:.18em;letter-spacing:0;color:var(--gold);font:600 .8em var(--font-number)}
.stock-action{display:none}
/* 无触控按键的竖屏，把当前动作放回库存这一行，给战场和对白留足原来的空间。 */
.host.c:not(.touch-input) [data-k=stockLabel]{display:none}
.host.c:not(.touch-input) .stock-action{display:inline-block;color:var(--spell);font-size:.94em}
.stock:has(.mantra-cue.free) .stock-action{color:#98f5d2}
.stock:has(.mantra-cue.inactive) .stock-action{color:var(--paper2)}
.decoy:not([hidden]){display:flex;gap:.25em;align-items:center;color:#ffe0a3;white-space:nowrap}
.decoy svg{width:1.45em;height:1.35em}
.decoy small{font-size:.91em}
.decoy[data-state=spent]{color:var(--paper2)}
.decoy[data-state=spent] svg{opacity:.6;clip-path:polygon(0 0,50% 0,34% 66%,55% 47%,39% 100%,52% 100%,70% 38%,48% 54%,63% 0,100% 0,100% 100%,0 100%)}
.decoy[data-state=active]{color:#96ffd4}
.stock>div:has(.decoy:not([hidden])){gap:.38em}
.host.c .decoy small,.touch-wings .decoy small{display:none}
.host.c .decoy svg{width:1.2em}
.host.c .stock>div:has(.decoy:not([hidden])){gap:.26em}
.ik:not(.rescuing) .host.c:not(.touch-input) .stock>div:has(.decoy:not([hidden])[data-state=active])>span,
.host.c:not(.touch-input) .decoy[data-state=active] svg{display:none}
.host.c:not(.touch-input) .decoy[data-state=active] small{display:block}
.icons{display:flex;flex-wrap:wrap;gap:4h;min-height:24h;align-items:center}
.icons svg{width:23h;height:23h;filter:drop-shadow(0 1px 2px #000a)}
.icons b{font-size:18h;color:var(--gold)}
.loadout{gap:22h;padding:10h 0;margin-left:30h}
.weapon{color:var(--paper);letter-spacing:.16em;font-size:1.18em}
.wseal{width:52h;height:52h;display:flex;align-items:center;justify-content:center;font-size:36h;font-weight:900;color:var(--paper);
  background:var(--wc);border-radius:4h;position:relative;text-shadow:none;filter:url(#ik-seal);box-shadow:0 0 0 2px var(--ink),0 0 0 3px var(--wc);transition:background .2s,box-shadow .2s}
.wseal::after{content:"";position:absolute;inset:4h;border:1.5px solid #0006;border-radius:2h}
.wseal[data-feathers]:not([data-feathers="0"])::before{content:"";position:absolute;top:101%;left:43%;width:14%;height:14%;
  background:#ffda7c;transform:skew(-18deg);border:1px solid #6e371c;box-sizing:border-box}
.wseal[data-feathers="2"]::before{box-shadow:-.42em 0 #ffda7c}
.wseal[data-feathers="3"]::before{box-shadow:-.42em 0 #ffda7c,.42em 0 #ffda7c}
.loadout .weapon small.lit{color:#ffe196;white-space:nowrap}
.w-red{--wc:#d8382a}.w-blue{--wc:#1f9fc0}.w-purple{--wc:#8f5be8}
.lat{display:flex;gap:5h;margin-top:9h}
.lat i{width:13h;height:5h;background:#ffffff30;transition:background .2s}
.lat i.on{background:var(--wc)}
.mis{font-size:.9em;margin-top:6h}.mis b{font-family:var(--font-number);margin-left:6h}
.partners{display:grid;gap:6h;line-height:1.4;color:var(--paper)}
.partners:empty,.passive-dock:empty,.skill-dock:empty,.fps:empty{display:none}
.skill-dock{display:grid;grid-template-columns:repeat(2,minmax(0,1fr));gap:4h 6h;margin-top:4h}
.skill-chip{display:flex;align-items:center;gap:5h;padding:3h 6h;border:1px solid #ffffff22;border-radius:3h;background:#100f0cb8;font-size:12h;color:var(--paper2);line-height:1.2}
.skill-chip kbd{font-family:var(--font-number);font-size:11h;color:var(--gold);padding:0 3h;border:1px solid #dcb75e55;border-radius:2h}
.skill-chip[hidden],.skill-chip kbd[hidden]{display:none}
.skill-chip b{font-weight:600;color:var(--paper);flex:1;white-space:nowrap;overflow:hidden;text-overflow:ellipsis}
.skill-chip small{font-family:var(--font-number);font-size:11h;opacity:.85}
.skill-chip.ready{border-color:#dcb75e66}
.skill-chip.active{border-color:#83d6bc;background:#133932cc;color:#fff}
.host.c .skill-dock{display:none}

/* 竖屏侧栏收进左右上角，中间保留演出位置。 */
.host.c{padding:0;display:block}
.host.c.l::before{content:"";position:absolute;inset:0 0 auto;height:200u;background:linear-gradient(#050908c9,transparent)}
.host.c .hud{position:absolute;top:12u;width:auto;gap:8u;font-size:20u;color:var(--paper)}
.host.c.l .hud{left:16u}.host.c.r .hud{right:16u;align-items:flex-end}
.host.c .stage,.host.c .score .lbl,.host.c .partners,.host.c .passive-dock,.host.c .lanterns,
.host.c .ink-state,.host.c .rescue-effect,.host.c .brush-keys,.host.c .loadout>div+div{display:none}
.host.c .digits{font-size:30u}.host.c .fps{font-size:16u}
.host.c .score{order:-1}.host.c .rescue{padding:0}
.host.c .rescue-count{font-size:18u;gap:10u}
.host.c .inkrow{align-items:flex-end;gap:0}
.host.c .ink{width:106u;height:106u;gap:2u}
.host.c .ink-value{font-size:27u;margin:0}
.host.c .charge{font-size:14u}.host.c .riposte{position:absolute;top:12u;right:108u;font-size:15u;letter-spacing:0;width:90u;text-align:center;text-wrap:balance}
.host.c .stock{gap:2u;width:156u;margin:0}.host.c .stock>div{justify-content:flex-end;gap:8u}
.compact:not(.banded) .host.c .stock{width:194u}
.host.c .stock>div>span{letter-spacing:0}
.host.c .icons{gap:2u;justify-content:flex-end}.host.c .icons svg{width:23u;height:23u}
.host.c .loadout{position:absolute;right:133u;top:51u;padding:0}.host.c .wseal{width:36u;height:36u;font-size:25u}

/* 暂停页按键与战斗出招反馈 */
.kr{display:flex;justify-content:space-between;align-items:baseline;gap:10h;font-size:14h;line-height:1.85;color:var(--paper2);transition:color .2s}
.ka{letter-spacing:.2em;white-space:nowrap}
.kk{color:var(--paper);white-space:nowrap;opacity:.85;font-size:.92em}
.moves-dock{position:absolute;z-index:12;pointer-events:none;color:var(--gold);text-shadow:0 1px 3px #000}
.moves-dock.off,.presentation-hidden .moves-dock{visibility:hidden}
.move-feedback-card{display:none;font-size:clamp(14px,18h,22px);line-height:1.5;border-left:2px solid var(--gold);padding:4h 10h;background:linear-gradient(90deg,#15120fe8,transparent)}
.move-feedback-card.on{display:block}
.compact .move-feedback-card{font-size:18u;line-height:1.2;padding-block:3u;background:#15120fcc;text-wrap:balance}
/* 暂停按键表 */
.pkeys{margin:18u 0 0;padding:12u 18u;border-top:1px solid var(--gold2);border-bottom:1px solid #8d733360;display:grid;grid-template-columns:1fr 1fr;column-gap:40u}
.pkeys .kr{font-size:19u;line-height:1.9}
.pkeys .kr.kb{color:var(--paper2)}
.pkeys .ka{color:var(--gold)}
.mi .tg[data-d=easy]{color:#8fc9a0}.mi .tg[data-d=hard]{color:var(--red)}

/* ---------- 游戏区覆盖层 ---------- */
.play{position:absolute;overflow:hidden;container-type:size}
.play>div{position:absolute}
.fx,.cardl,.warnl,.capl,.boss{inset:0;pointer-events:none}
.shoutl{position:absolute;inset:0;pointer-events:none;z-index:4;overflow:hidden}
.shout{position:absolute;left:0;right:0;top:27%;display:flex;flex-direction:column;align-items:center;gap:2u;padding:14u 0 18u;isolation:isolate;color:#fff3da;text-shadow:0 2u 6u #000,0 0 2u #000}
.shout .ink-brush{position:absolute;inset:-34u -2% -30u;background:url('art/ui/ink-brush-v2.png') center/100% 100% no-repeat;opacity:.86;z-index:-1}
.shout-who{font-size:23u;letter-spacing:.3em;margin-right:-.3em;color:#f3cf8a}
.shout-text{font-family:var(--font-title);font-size:66u;font-weight:900;letter-spacing:.06em;line-height:1.15;white-space:nowrap}
.shout-text .motion-glyph{display:inline-block}
.scr{inset:0;pointer-events:none;display:flex;flex-direction:column;align-items:center;justify-content:center;font-size:calc(var(--u)*1px)}
.scr.on{pointer-events:auto;}
.scr.dim{background:radial-gradient(ellipse at center,#100c0ae0 0%,#080505f2 100%)}
.scr.ttl-bg{position:absolute;z-index:20;display:block;overflow:hidden;--dusk:#101e2c;background:var(--dusk)}

.pop{position:absolute;left:0;top:0;white-space:nowrap;font-weight:700;pointer-events:none;will-change:transform,opacity;
  transform:translate(-50%,-50%);font-size:22u;text-shadow:0 1px 3px #000,0 0 8u #000a;display:none;line-height:1}
.pop.score{color:var(--paper);font-size:22u}
.pop.sealCount{color:#fff1bf;background:#511b15dc;border:1u solid #f5bc72a6;border-radius:3u;
  font:800 29u/1.06 var(--font-number);padding:1u 7u 3u;text-shadow:0 1u 2u #340e0a}
.pop.graze{color:#bff6ff;font-size:15u;font-weight:600;opacity:.9}
.pop.info{color:var(--paper);font-size:26u;letter-spacing:.1em}
.pop.chain{color:#ffd76a;font-size:30u;font-weight:900;font-style:italic;text-shadow:0 0 12u #ff9a3a80,0 2px 3px #000}
.pop.extend{color:#ffe08a;font-size:38u;font-weight:900;letter-spacing:.12em;text-shadow:0 0 16u #ffbf4080,0 2px 4px #000}
.pop.seal{color:var(--red);font-size:74u;font-weight:900;letter-spacing:.06em;
  text-shadow:0 0 2px #fff8,0 0 18u #ff3a1f95,0 0 36u #a9241a80,0 3px 4px #000}

/* Boss 血条 */
.boss{top:26u;bottom:auto;height:60u;padding:0 40u;opacity:0}
.boss.on{opacity:1}
.boss.c2{top:10u;height:46u}

.bn{display:flex;align-items:baseline;gap:14u;font-size:22u;letter-spacing:.24em;color:var(--paper);text-shadow:0 1px 4px #000}
.bn .ph{margin-left:auto;display:flex;gap:7u;align-items:center}
.bn [data-k=bshort]{display:none}
.compact .bn [data-k=bshort],.touch-wings .bn [data-k=bshort]{display:inline}
.compact .bn [data-k=bname],.touch-wings .bn [data-k=bname]{display:none}
.bn .ph i{width:11u;height:11u;transform:rotate(45deg);background:var(--red);box-shadow:0 0 6u var(--red);border:1px solid #fff5}
.bn .tm{font-size:24u;letter-spacing:0;color:var(--gold);min-width:2.2em;text-align:right;font-weight:700}
.bar{margin-top:8u;height:12u;position:relative;background:#0009;border:1.5px solid var(--gold2);box-shadow:0 0 0 1px #000a,0 2px 8u #000a;overflow:hidden}
.bar b{position:absolute;inset:0;transform-origin:left;transform:scaleX(1)}
.bar .tr{background:linear-gradient(90deg,#ffd88a,#fff2d0);opacity:.92}
.bar .hp{background:linear-gradient(90deg,#a9241a,#f0503a 70%,#ffd0a0)}
.bar::after{content:"";position:absolute;inset:0;background:repeating-linear-gradient(90deg,#0000 0 calc(10% - 1px),#000a calc(10% - 1px) 10%)}



/* ---------- 菜单 / 面板 ---------- */
/* 标题画随视窗铺开。保持 3:2 原画坐标，桥灯、前景和人物共用裁切。 */
.ttlwrap{isolation:isolate;position:relative;width:100%;height:100%;font-size:min(1.52vw,2.45vh);--side:5vw}
.opening-art{position:absolute;z-index:-2;pointer-events:none;width:max(100vw,150vh);aspect-ratio:3/2;top:0;left:26%;transform:translateX(-26%)}
.opening-art img{width:100%;height:100%;display:block}
.scroll-cover .eye-light{position:absolute;left:54.3%;top:38.4%;width:8%;aspect-ratio:1;translate:-50% -50%;background:radial-gradient(#ffd9709c,#ff892348 20%,transparent 70%);animation:bridge-fire 2.8s ease-in-out infinite alternate}
.bridge-flame{position:absolute;left:30.9%;top:38.5%;width:5%;aspect-ratio:1;translate:-50% -50%;background:radial-gradient(#fff9bd 1%,#ffa43877 18%,#ff6f1900 66%);animation:bridge-fire 2.1s ease-in-out infinite alternate}
.bridge-flame:nth-of-type(2){left:35%;top:40%;animation-delay:-1.7s}
.bridge-flame:nth-of-type(3){left:38%;top:42%;width:4%;animation-delay:-.5s}
@keyframes bridge-fire{from{opacity:.35;transform:scale(.66)}to{opacity:.95;transform:scale(1.25)}}
.autumn-leaf{position:absolute;width:1.2%;fill:#b64827;opacity:0;animation:valley-wind linear infinite}
.autumn-leaf:nth-of-type(3n){width:1.7%;fill:#df743d}
.autumn-leaf:nth-of-type(even){width:.85%;fill:#e2994e}
@keyframes valley-wind{
  0%{opacity:0;transform:rotate(55deg)}
  15%{opacity:.75}
  42%{transform:translate(-9vw,8vh) rotate(-35deg) scaleY(.36)}
  70%{opacity:.85;transform:translate(-17vw,11vh) rotate(-145deg)}
  100%{opacity:0;transform:translate(-25vw,26vh) rotate(-230deg) scaleY(.38)}
}
.title-brand{position:absolute;left:calc(var(--side) - 1.7em);top:11%;width:17.2em}
.ttl{font-size:inherit}
.ttl .ch{display:block;width:100%;aspect-ratio:2}
.tseal{position:absolute;left:96%;top:49%}
.tseal .inkseal{font-size:.86em;line-height:1.15;width:1.7em;height:2.9em;background:#b83824;box-shadow:none;border-radius:.14em}
.tseal .inkseal::after{inset:.15em;border:.08em solid #f2c396aa;border-radius:.1em}
.inkseal{display:flex;flex-direction:column;align-items:center;justify-content:center;background:var(--red2);color:var(--paper);font-weight:900;
  width:70u;height:110u;border-radius:5u;font-size:44u;line-height:1.15;filter:url(#ik-seal);box-shadow:0 0 0 2px #0008,0 0 24u #e2452f60;transform:rotate(3deg);position:relative}
.inkseal::after{content:"";position:absolute;inset:5u;border:2px solid #0005;border-radius:3u}
.tsub{display:flex;white-space:nowrap;align-items:center;justify-content:center;gap:1em;font:500 1em/1.4 var(--font-body);letter-spacing:.65em;color:#f5d197}
.tsub::before,.tsub::after{content:"";width:3.6em;height:1px;background:linear-gradient(90deg,transparent,#e6ba78)}
.tsub::after{margin-left:-.65em;transform:scaleX(-1)}
.menu{display:flex;flex-direction:column;gap:6u;margin-top:96u;min-width:380u}

.menu.h{flex-direction:row;gap:30u;margin-top:34u;min-width:0}
.mi{position:relative;display:flex;align-items:center;gap:16u;padding:10u 34u 10u 26u;cursor:pointer;font-size:38u;letter-spacing:.34em;color:var(--paper2);
  transition:color .15s,background .15s,transform .15s;text-shadow:0 2px 6u #000}
.mi .mk{width:14u;height:14u;background:var(--red);transform:rotate(45deg) scale(0);transition:transform .18s cubic-bezier(.3,1.6,.5,1);flex:none;box-shadow:0 0 10u var(--red)}
.mi .ml{flex:1;padding:0;white-space:nowrap}
.mi .ms{font-size:.5em;letter-spacing:.2em;color:var(--paper2);opacity:.7}
.mi.on{color:var(--paper);background:linear-gradient(90deg,#e2452f38,#0000 92%)}
.mi.on .mk{transform:rotate(45deg) scale(1)}
.mi.on::after{content:"";position:absolute;left:26u;right:0;bottom:2u;height:2px;background:linear-gradient(90deg,var(--gold),#0000)}
.menu.h .mi{padding:10u 30u;background:none;border:1.5px solid #dcb75e50}
.menu.h .mi.on{background:linear-gradient(#e2452f30,#e2452f10);border-color:var(--gold);transform:none}
.menu.h .mi::after{display:none}
.menu.h .mi .ml{padding:0}
.hint{position:absolute;bottom:46u;left:0;right:0;text-align:center;font-size:19u;letter-spacing:.2em;color:var(--paper2);opacity:.75;text-shadow:0 1px 3px #000}
.hint b{color:var(--gold);font-weight:700;margin:0 2u}
.foot{position:absolute;bottom:16u;left:0;right:0;text-align:center;font-size:14u;letter-spacing:.3em;color:var(--paper2);opacity:.4}

.panel{position:relative;width:660u;padding:44u 54u 34u;background:linear-gradient(#17120ff0,#0b0908f4);border:1px solid var(--gold2);
  box-shadow:0 0 0 5u #0b0908,0 0 0 6u #8d733380,0 20u 60u #000c;}
.panel::before,.panel::after{content:"";position:absolute;width:30u;height:30u;border:2px solid var(--gold)}
.panel::before{left:6u;top:6u;border-right:0;border-bottom:0}
.panel::after{right:6u;bottom:6u;border-left:0;border-top:0}
.ph1{font-size:54u;font-weight:900;letter-spacing:.5em;padding-left:.5em;text-align:center;color:var(--paper);filter:url(#ik-rough-s);margin-bottom:6u}
.pline{height:2px;background:linear-gradient(90deg,#0000,var(--gold),#0000);margin:12u 0 20u}
.panel .menu{min-width:0;margin-top:0}
.panel .mi{font-size:34u}
.quick-status{color:var(--paper2);font-size:.96em;line-height:1.55;text-wrap:balance}
.quick-status.ready{color:var(--gold)}
.quick-status:empty,.host.c .quick-status{display:none}
.quick-row{display:grid;grid-template-columns:auto 1fr auto;row-gap:4u}
.quick-row .ms{font-size:.76em;letter-spacing:.06em;color:var(--gold);opacity:1}
.quick-picker{display:flex;align-items:center}
.quick-step{width:1.35em;height:1em;border:none;background:none;font:inherit;color:var(--paper2);cursor:pointer;display:grid;place-items:center}
.quick-step::before{content:"";width:.31em;height:.31em;border-top:1.5px solid;border-left:1.5px solid;transform:rotate(-45deg)}
.quick-step:last-child::before{transform:rotate(135deg)}
.quick-step:hover,.quick-step:focus-visible{color:#ffe4a2}
.touch-sheet .quick-step{width:36px;height:40px}
.quick-info{grid-column:2/-1;min-height:2.8em;font-size:19u;line-height:1.4;letter-spacing:.025em;color:var(--paper2)}
.book-open .quick-info{display:none}
.title-menu{width:13.4em;position:absolute;top:43%;left:var(--side);min-width:0;margin:0;gap:.1em}
.title-menu .mi{height:2.48em;padding:0 1.2em 0 1.6em;gap:.86em;font:500 1em/1.4 var(--font-body);letter-spacing:.22em;color:#dfd4bf;isolation:isolate}
.title-menu .mi .mk{width:.42em;height:.42em;background:#ffe1a3;box-shadow:none;transition:transform .2s ease-out}
.title-menu .mi:first-child{height:3.5em}
.title-menu .mi:first-child .ml{font:500 1.75em/1.4 var(--font-title);letter-spacing:.27em}
.title-menu .mi.on{color:#fff3dc;background:none}
.title-menu .mi.on::after{display:none}
.title-menu .mi::before{content:"";position:absolute;inset:-10% 0 -10% -6%;z-index:-1;mask:url('art/ui/ink-brush-v2.png') 50%/100% 100% no-repeat;background:linear-gradient(90deg,#c6321b,#9c241ad9 65%,#97180c24);transform:scaleX(0);transform-origin:left;opacity:0;transition:transform .28s ease-out,opacity .18s}
.title-menu .mi.on::before{transform:scaleX(1);opacity:1}
.title-menu .mi.on .ml{transform:translateX(.22em)}
.title-menu .ml{transition:transform .22s ease-out}
.title-menu .mi.duel-stage{gap:.4em;padding-right:.25em}
.duel-stage .practice-step{background:none;border:0;cursor:pointer;color:#f8d499;font:1.45em/1.4 serif;width:1.2em;padding:0}
.duel-stage .ms{margin-left:0;color:#fbd599;opacity:1;font-size:.9em;min-width:3.45em;letter-spacing:.1em;text-align:center}
.title-menu .mi.st .tg{font-size:.85em;letter-spacing:.16em}
.title-menu .mi.st.on .tg{color:#ffe1a3}
.ttl-bg .hint{bottom:5%;left:5.5vw;right:auto;text-align:left;letter-spacing:.09em;font-size:clamp(12px,min(1.02vw,1.65vh),24px);color:#dbcab0;opacity:.95}
@media(min-aspect-ratio:11/10) and (max-height:540px){
  .title-menu{font-size:min(2.2vw,2.95vh);top:39%;gap:.05em}
  .title-menu .mi{height:2.12em}
  .title-menu .mi:first-child{height:3.15em}
}
@media(max-aspect-ratio:11/10){
  .ttlwrap{font-size:min(2.8vw,2.38vh);--side:6vw}
  .opening-art{width:max(100vw,85vh);left:58%;transform:translateX(-58%)}
  .ttlwrap::before{content:"";position:absolute;inset:0;z-index:-1;background:linear-gradient(transparent 34%,var(--dusk) 56%)}
  .ttlwrap::after{content:"";position:absolute;inset:0;z-index:-1;background:url('art/opening/dawn.webp') left bottom/max(180vw,150vh) auto no-repeat;opacity:.23;mask:linear-gradient(transparent 54%,#000 90%)}
  .dragon-title::after{background-image:url('art/opening/scroll-dragon.webp');background-position:right bottom}
  .title-brand{top:63%;left:var(--side);width:40vw}
  .title-menu{left:auto;right:var(--side);top:54%}
  .title-menu .mi{height:2.1em}
  .title-menu .mi:first-child{height:3.15em}
  .ttl-bg .hint{left:0;right:0;text-align:center;bottom:4%;font-size:min(3.25vw,1.65vh)}
}
@media(max-aspect-ratio:2/3){
  .ttlwrap{font-size:min(4.45vw,2.18vh)}
  .ttlwrap::after{background-position:26% bottom}
  .title-brand{width:13em;left:calc(50% - 6.5em);top:38%}
  .tsub{font-size:.82em}
  .title-menu{left:calc(50% - 6.7em);top:56%}
  .ttl-bg .hint{font-size:min(3.75vw,1.78vh)}
}
@media(pointer:coarse) and (min-aspect-ratio:11/10) and (max-height:540px),
       (pointer:coarse) and (max-aspect-ratio:2/3) and (max-height:700px){
  .ttlwrap .title-menu{display:grid;grid-template-columns:1fr 1fr;width:20em;gap:0 .25em;font-size:min(2.2vw,3.8vh)}
  .title-menu .mi{height:3.1em;padding:0 .8em;gap:.55em}
  .title-menu .mi:first-child{grid-column:1/-1;width:11em}
}
@media(pointer:coarse) and (max-aspect-ratio:2/3) and (max-height:700px){
  .ttlwrap .title-menu{font-size:min(4.4vw,2.85vh);left:calc(50% - 10em)}
  .title-menu .mi:first-child{margin:auto}
}
@media(pointer:coarse) and (min-aspect-ratio:11/10) and (max-height:540px){
  .dragon-title .scroll-cover{left:18%;transform:translateX(-18%)}
  .dragon-title .scroll-cover::after{content:"";position:absolute;inset:0;background:linear-gradient(90deg,#011522b3 23%,transparent 44%)}
  .dragon-title .title-menu{left:3vw}
}
@media(pointer:coarse) and (max-height:700px){
  .ttlwrap .duel-stage{padding-inline:0;gap:.08em;letter-spacing:0}
  .duel-stage .practice-step{width:1em}
}
.pause-panel{background:linear-gradient(180deg,#191812ed,#0a0a09f7)}
.pause-scene{text-align:center;color:var(--gold);font-size:21u;letter-spacing:.14em;margin-top:8u}
.book-open .pause-scene{display:none}
.pause-panel:not(.book-open) .mi.on{background:url('art/ui/ink-brush-v2.png') 50% 50%/100% 115% no-repeat}
.pause-panel:not(.book-open) .mi.on::after{display:none}
.st{font-size:27u;letter-spacing:.2em;padding-block:9u}
.st .ml{flex:1;padding:0}
.sl{flex:1;height:26u;position:relative;cursor:ew-resize;touch-action:none;display:flex;align-items:center}
.sl::before{content:"";position:absolute;left:0;right:0;height:5u;background:#ffffff1c;border-radius:3u}
.sl-f{position:absolute;left:0;height:5u;background:linear-gradient(90deg,var(--red2),var(--red));border-radius:3u;box-shadow:0 0 8u #e2452f80}
.sl-k{position:absolute;width:16u;height:16u;margin-left:-8u;background:var(--gold);transform:rotate(45deg);border:2px solid #0b0908;top:5u}
.sv{width:3.6em;text-align:right;font-size:.86em;letter-spacing:.06em;color:var(--gold);font-weight:700}
.st .tg{margin-left:auto;font-size:.95em;letter-spacing:.3em;color:var(--gold);font-weight:700}
.st .tg.off{color:var(--paper2);opacity:.6}
.pfoot{margin-top:22u;text-align:center;font-size:17u;letter-spacing:.18em;color:var(--paper2);opacity:.7}
.pfoot b{color:var(--gold)}

.how{display:grid;grid-template-columns:auto 1fr 1fr;column-gap:26u;row-gap:9u;font-size:22u;letter-spacing:.06em;align-items:baseline}
.how .hh{color:var(--gold);letter-spacing:.3em;font-size:17u;border-bottom:1px solid var(--gold2);padding-bottom:6u;margin-bottom:2u}
.how .k{color:var(--paper);white-space:nowrap}.how .a{color:var(--gold);font-weight:700;letter-spacing:.14em;white-space:nowrap}
.how .g{color:var(--paper2)}
.brush-lessons{display:grid;gap:10u;margin:18u 0;padding:16u 0;border-block:1px solid #8d733390}
.brush-lessons>div{display:flex;align-items:center;gap:20u;color:var(--paper);font-size:22u;line-height:1.6}
.brush-lessons b{flex:none;font:700 42u/1.25 var(--font-title);width:56u;text-align:center;background:var(--red2);color:var(--paper);filter:url(#ik-seal)}
.panel.wide{width:760u}

/* 结算 */
.scr.result-screen{position:absolute;z-index:20;overflow:auto;touch-action:pan-y;justify-content:safe center;
  background:radial-gradient(ellipse at 42% 44%,#1615108c,#0a0c0efa),var(--result-art) center/cover,#101619}
.res.panel{width:min(94vw,1160px);max-height:none;overflow:visible;flex:none;display:grid;align-items:center;
  grid-template-columns:minmax(0,1.65fr) minmax(0,1fr);gap:1em 2em;padding:2em;
  font-size:clamp(14px,min(2.35vw,3.8vh),22px);background:linear-gradient(135deg,#241e16eb,#0b0e10f7)}
.res .ledger{grid-column:2;grid-row:1/4;min-width:0}
.mission-result{display:flex;flex-direction:column;align-items:center;gap:.34em;text-align:center}
.mission-result b{font:700 1.68em/1.24 var(--font-title);letter-spacing:.08em;color:var(--paper)}
.mission-result.full b{color:#ffe4a1}
.mission-result p{font-size:max(13px,.86em);color:#d4c5aa;line-height:1.4;text-wrap:balance}
.result-scroll{position:relative;width:100%;aspect-ratio:3;margin-bottom:.7em;overflow:hidden;display:grid;place-items:center;
  mask:linear-gradient(90deg,transparent,#000 4% 96%,transparent)}
.result-scroll .lanterns{gap:.75em;margin:0}.result-scroll .lanterns .lantern{height:2.8em}
.result-scroll img{position:absolute;inset:0;width:100%;height:100%}
.result-scroll .relit{mask:linear-gradient(90deg,#000 91%,transparent) left center no-repeat}
.result-scroll>i.lantern{position:absolute;translate:-50% -50%;width:17%;height:auto;aspect-ratio:1;margin:0;opacity:0;filter:none}
.result-scroll>i.lantern.lit{opacity:.4;background:radial-gradient(#fff6b3,#ff9a383d 44%,transparent 70%);mix-blend-mode:screen}
.res .rh{display:flex;align-items:center;gap:.9em;justify-content:center;white-space:nowrap}
.res .rh .t{font-size:max(13px,.86em);letter-spacing:.25em;color:var(--gold)}
.res .rh .n{font-size:2.65em;line-height:1.25;font-weight:900;letter-spacing:.14em;filter:url(#ik-rough-s)}
.rr{display:flex;align-items:center;justify-content:space-between;height:2.35em;border-bottom:1px solid #dcb75e28;
  letter-spacing:.14em;opacity:0}
.rr.on{opacity:1;transform:none}
.rr .rl{color:var(--paper2)}
.rr .rv{font-weight:700;color:var(--paper);font-variant-numeric:tabular-nums;letter-spacing:.06em;min-width:4em;text-align:right}
.rr.tot{border-bottom:0;border-top:2px solid var(--gold);margin-top:.32em;font-size:1.12em}
.rr.tot .rv{color:var(--gold);font-size:1.25em}
.rr .stampx{display:inline-block;color:#ff755e;border:1px solid var(--red);padding:0 .5em;border-radius:2px;font-size:max(.85em,13px);line-height:1.25;transform:rotate(-4deg);letter-spacing:.15em}
.rr .none{color:var(--paper2);opacity:.6}
.rnext{justify-self:center;width:min(100%,14em);min-height:max(48px,2.65em);font:inherit;font-weight:700;letter-spacing:.24em;
  color:var(--gold);cursor:pointer;border:1px solid var(--gold2);background:#dcb75e0d;touch-action:manipulation}
.report-controls{display:flex;justify-content:center;gap:.54em;flex-wrap:wrap}
.can-return .rnext{flex:1;letter-spacing:.03em;text-wrap:balance;padding:0 .14em}
.can-return small{display:block;width:100%;text-align:center;font-size:max(12px,.76em);line-height:1.3;color:#e5d5b9}
.rnext.on{background:linear-gradient(100deg,#7f271c,#a93523 45%,#7f271c);color:var(--paper);border-color:#e9b863}
.rnext:hover,.rnext:focus-visible{filter:brightness(1.26)}
@media(max-height:560px) and (orientation:landscape){
  .res.panel{padding:.7em 1em;column-gap:1.35em;row-gap:.4em;grid-template-columns:minmax(0,1.3fr) minmax(0,1fr)}
  .res .rh .n{font-size:1.9em}.res .rh{gap:.4em}.mission-result b{font-size:1.26em}
  .res .result-scroll{width:min(100%,87vh);margin-bottom:0}
  .rr{height:1.95em}.rr.tot{margin-top:.15em}
}
@media(orientation:portrait),(max-width:510px){
  .res.panel{grid-template-columns:minmax(0,1fr);width:min(94vw,72vh,640px);padding:1em;font-size:clamp(14px,min(4.6vw,2.53vh),22px);row-gap:.8em}
  .res .ledger{grid-row:auto;grid-column:auto}.res .rh{gap:.46em}.res .rh .n{font-size:1.95em}
  .res .result-scroll{margin-bottom:.28em}
  .mission-result b{font-size:1.35em}
  .rr{height:clamp(1.65em,3.6vh,2.15em)}
  .rnext{width:100%}
}

/* 尾声用画幅和视口排版，右侧远山留给题字，窄屏在画下接续。 */
.scr.end-screen{position:absolute;z-index:20;background:#101e29;overflow:auto;display:block}
.end{position:relative;min-height:100%;display:grid;align-items:center;isolation:isolate;
  font-size:clamp(15px,min(1.42vw,2.55vh),30px);line-height:1.6;color:var(--paper);text-shadow:0 2px 5px #0b1627}
.end-art,.end::before{position:absolute;inset:0;width:100%;height:100%;z-index:-2;object-fit:cover;object-position:37% 18%}
.end::before{content:"";z-index:-1;background:linear-gradient(90deg,transparent 42%,#081727b8 64%,#071626eb),
  linear-gradient(transparent 74%,#081522c9)}
.end-copy{width:min(35vw,26em);margin:3em 4.5vw 3em auto}
.end-heading{display:flex;align-items:center;gap:.8em}
.end h1{font-size:3.55em;line-height:1.35;color:#fff3d4;font-weight:900;letter-spacing:.06em;filter:url(#ik-rough-s)}
.end .inkseal{font-size:.87em;width:1.65em;height:3em;border-radius:2px;text-shadow:none}
.end .inkseal::after{inset:2px;border:1px solid #4a0b0a80}
.end-story{margin:1em 0 1.65em;letter-spacing:.06em;line-height:1.9}
.end-story b{display:block;margin-left:-.55em;font-size:1.27em;font-weight:500;color:#fff6e3}
.end-record{list-style:none;border-block:1px solid #f3ce8954;padding:.68em 0}
.end-record li{display:flex;gap:1em;align-items:center;min-height:2.4em}
.end-record b{font-weight:500;letter-spacing:.22em;color:#f1cf87}
.end .lanterns{gap:.36em;margin:0 0 0 auto}.end .lantern{height:1.64em;margin:0}
.end-score{display:flex;align-items:baseline;gap:1em;letter-spacing:.18em;margin:1.25em 0;color:#e6d7be}
.end-score b{font:500 1.65em var(--font-number);letter-spacing:.04em;color:#f6d591}
.end .go{display:block;border:0;cursor:pointer;font:700 1.3em/2 var(--font-title);letter-spacing:.26em;
  color:var(--paper);padding:0 1.5em 0 .15em;background:transparent}
.end .go::before{content:"";display:inline-block;width:.42em;height:.42em;margin:0 .65em .15em 0;transform:rotate(45deg);background:currentColor;opacity:0}
.end .go.on,.end .go:hover{color:#ffe3a0;background:url('art/ui/ink-brush-v2.png') center / 100% 100% no-repeat}
.end .go.on::before{opacity:1}
.end-hint,.end-credits p{font-size:max(12px,.68em);letter-spacing:.05em;color:#d7d8d2}
.end-hint{margin-top:1em}
.end-credits{position:absolute;left:3vw;bottom:4vh;max-width:52vw;cursor:pointer}
.end-credits a{color:var(--paper);font-size:max(14px,.86em);letter-spacing:.15em;text-decoration:none;line-height:2.2}
.end-credits:is(.on,:hover) a{color:#ffe3a0;text-decoration:underline;text-underline-offset:.32em}
.end :is(button,a):focus-visible{outline:2px solid var(--gold);outline-offset:4px}
@media(max-aspect-ratio:11/10){
  .end{font-size:clamp(14px,min(3.85vw,1.9vh),28px);display:flex;flex-direction:column;justify-content:flex-end}
  .end-art{height:60%;object-position:36% 24%}
  .end-art[data-scene="city"]{height:51%;object-position:24% 16%;mask-image:linear-gradient(#000 79%,transparent)}
  .end::before{background:linear-gradient(transparent 30%,#0b1d2a77 40%,#0e1e2bf5 56%,#101e29 62%)}
  .end-copy,.end-credits{width:min(86vw,25em);margin:0 auto}
  .end-copy{padding-top:min(39vh,66vw)}
  .end-heading{gap:.6em}.end h1{font-size:3em}
  .end-story{margin:.35em 0 .9em;line-height:1.65}
  .end-score{margin:.7em 0}.end-record li{min-height:2.1em}
  .end-hint{margin-top:.35em}
  .end-credits{position:static;max-width:none;margin:1em auto 1.2em}
}

.panel.wide.book-open .how,.panel.wide.book-open .brush-lessons,.panel.wide.gallery-open .how,.panel.wide.gallery-open .brush-lessons{display:none}
/* 三垣成长与反制：墨骨铜金框架 */

.panel{max-height:calc(1120 * var(--u) * 1px);overflow-y:auto;scrollbar-width:thin;scrollbar-color:var(--gold2) #0b0908}
.move-book{margin-top:14u;padding:14u;border:1px solid #9b805942;background:#090e12ce}
.move-book[hidden],.art-gallery[hidden]{display:none}
.move-legend{font-size:14u;color:var(--gold);line-height:1.6;margin-bottom:12u}
.move-grid{display:grid;grid-template-columns:1fr 1fr;gap:9u 18u}
.move-entry{display:flex;flex-direction:column;gap:4u;padding:7u 0;border-bottom:1px solid #9c855d26}
.move-entry kbd{font:500 1em/1.3 var(--font-number);color:#b6ead9;border:1px solid #7eab9d66;border-radius:3px;letter-spacing:0;margin-left:.78em;padding:0 .34em}
.touch-sheet .move-entry kbd{display:none}
.move-entry strong{font-size:19u;color:var(--paper);letter-spacing:.08em}.move-entry span{font-size:15u;color:#e6c57f;line-height:1.4}.move-entry small{font-size:13u;color:#bcb5a6;line-height:1.4}
.art-gallery{margin-top:20u;display:grid;grid-template-columns:1.3fr 1fr;gap:16u}.art-gallery figure{min-width:0}.art-gallery img{width:100%;max-height:420u;object-fit:contain;border:1px solid #b69a5f55;background:#0b0b12}.art-gallery figcaption{font-size:14u;line-height:1.6;color:var(--paper2);margin-top:8u}
.panel.wide{padding:28u 30u;width:820u}.panel.wide .ph1{font-size:40u}.panel.wide .how{font-size:22u;column-gap:18u;row-gap:10u}.panel.wide .mi{font-size:24u}
.panel:has(.pkeys){width:660u;padding:44u 54u 34u}.panel:has(.pkeys) .ph1{font-size:54u}.panel:has(.pkeys) .mi{font-size:34u}
.panel.book-open:has(.pkeys){width:820u;padding:20u 30u}
.panel.book-open .pkeys,.panel.book-open:has(.pkeys) .ph1,.panel.book-open:has(.pkeys) .pline{display:none}
.panel.book-open:has(.pkeys) .mi{font-size:23u;padding-block:3u}
.panel.book-open:has(.pkeys) .pfoot{margin-top:10u}
.panel.book-open:not(.rest-panel) .move-grid{row-gap:6u}
.panel.book-open:not(.rest-panel) .move-entry{gap:2u;padding:4u 0}
.panel.book-open:not(.rest-panel) .move-entry span{font-size:19u;color:var(--gold)}
.panel.book-open:not(.rest-panel) .move-entry small,.panel.book-open:not(.rest-panel) .move-legend{font-size:max(11px,16u);line-height:1.35}
.combo-banner{top:166u;left:50%;transform:translateX(-50%);padding:8u 22u;border:1px solid #dcb75e66;background:#101015e8;color:#f4cd7e;font-size:23u;letter-spacing:.15em;opacity:0;pointer-events:none;white-space:nowrap}.combo-banner.on{opacity:1}
.qte{top:156u;left:130u;right:130u;display:flex;gap:18u;align-items:center;padding:15u 18u;border:1px solid #d9ba7590;border-left:4px solid var(--gold);background:linear-gradient(120deg,#121d20f5,#171116f5);opacity:0;pointer-events:none;box-shadow:0 8u 24u #0008}.qte.on{opacity:1}.qte-copy{flex:1;min-width:0}.qte-title{font-size:18u;color:var(--gold);letter-spacing:.14em}.qte-action{font-size:25u;line-height:1.4;font-weight:700;margin:5u 0}.qte-hint{font-size:16u;color:#eee2c7;line-height:1.45}.qte-note{font-size:13u;color:#aaa999;margin-top:5u}.qte-clock{width:75u;height:75u;position:relative;flex:none}.qte-clock svg{width:100%;height:100%;transform:rotate(-90deg);fill:none;stroke-width:3}.qte-track{stroke:#ffffff25}.qte-ring{stroke:#f3d18a;stroke-dasharray:100;stroke-linecap:round}.qte-clock b{position:absolute;inset:0;display:grid;place-items:center;font-size:26u;font-variant-numeric:tabular-nums;color:#ffe1a0}.qte.urgent{border-color:#e6a08a}.qte.urgent .qte-ring{stroke:#eea88a}
.boss-target{font-size:max(14px,17u);color:#efd6a2;line-height:1.4;padding:7u 10u;background:#0a0d12df;border-left:2px solid var(--gold);margin-top:7u;width:fit-content;max-width:100%;letter-spacing:.06em}.boss-target:empty{display:none}

.qte{z-index:10}
.move-entry .move-conditions{color:#d1bf99;font-variant-numeric:tabular-nums}
/* 演出边签：宽屏独立侧栏，窄屏顶部三行。尺寸采用 CSS 像素保证可读性。 */
.presentation-dock{position:absolute;pointer-events:none;z-index:12;display:grid;grid-template-rows:60px minmax(0,1fr) 32px;gap:4px;color:var(--paper)}
.presentation-hidden .presentation-dock{display:none}
.presentation-dock>div{position:relative;min-width:0;inset:auto}
.presentation-dock .cardl,.presentation-dock .warnl{grid-row:1;grid-column:1}
.presentation-dock .capl{grid-row:2}.presentation-dock .noticel{grid-row:3}

.card,.warn{height:100%;display:flex;align-items:center;gap:12px;padding:0;background:none;border:0;position:relative;isolation:isolate;text-shadow:0 1px 3px #000;}
.card .ink-brush,.warn .ink-brush{position:absolute;inset:-16px -20px;background:url('art/ui/ink-brush-v1.png') center/100% 100% no-repeat;pointer-events:none;z-index:-1}
.chapter-seal,.warning-seal{width:30px;height:36px;border:1px solid #cb4836;color:#ef6f55;display:grid;place-items:center;flex:none;font-size:24px;font-weight:900;filter:url(#ik-seal)}
.chapter-copy,.warning-copy{min-width:0}.c-no,.w-en{font-size:12px;letter-spacing:.15em;color:var(--gold);margin-bottom:3px}
.c-t,.w-name{font-size:27px;font-weight:900;letter-spacing:.08em;line-height:1.2;overflow-wrap:anywhere}
.c-s,.w-sub{font-size:14px;line-height:1.4;color:var(--paper2);margin-top:4px}
.warn .ink-brush{background-image:url('art/ui/ink-brush-v2.png')}.w-en{color:#f28c70}
.communication{display:flex;align-items:center;gap:14px;height:100%;padding:0;border:0;position:relative;isolation:isolate}
.communication::before{content:"";position:absolute;inset:-20px -38px;background:radial-gradient(ellipse at 60% 50%,#141311ef 15%,#11110fc9 45%,transparent 74%);z-index:-1;pointer-events:none}
.portrait{position:relative;flex:none;width:96px;height:148px;display:grid;place-items:center;color:#88745a;overflow:hidden}
.ik:not(.compact) .communication::before{right:calc(-1 * var(--column-gutter))}
.ik:not(.compact) .portrait{position:absolute;right:calc(24px - var(--column-gutter));top:12px;width:128px;height:170px}
.ik:not(.compact) .communication-copy{padding-right:84px}
.portrait svg{width:100%;height:100%;opacity:.85}.portrait img{position:absolute;inset:0;width:100%;height:100%;object-fit:contain;object-position:center bottom}
.communication-copy{min-width:0;flex:1}.speaker{display:flex;align-items:center;flex-wrap:wrap;gap:4px 10px;margin-bottom:8px}.speaker b{font-size:22px;color:var(--gold);letter-spacing:.1em}.speaker span{font-size:20px;color:var(--paper2)}
.dialogue-text{font-size:22px;line-height:1.6;min-height:70px;line-break:strict;overflow-wrap:normal;text-wrap:balance;text-shadow:0 1px 3px #000}
.dialogue-unit{display:inline-block;white-space:nowrap}
.speech-signal{position:absolute;left:var(--speech-x);top:var(--speech-y);width:3px;height:64px;background:linear-gradient(transparent,#ecd69b,transparent);box-shadow:0 0 8px #dcb75e30;pointer-events:none}
.battle-notice{padding:4px 0;background:linear-gradient(90deg,#15120fcc,transparent);font-size:17px;line-height:24px;color:#f4dc9e}
.presentation-dock .combo-banner{position:absolute;inset:0;transform:none;padding:4px 0;font-size:17px;line-height:24px;letter-spacing:.06em;border:0;background:linear-gradient(90deg,#15120fcc,transparent)}
.noticel:has(.battle-notice) .combo-banner{visibility:hidden}
/* 侧栏窄时把立绘放在说话人旁边，正文独占整行。 */
@media(max-aspect-ratio:3/2),(max-height:820px){
  .ik:not(.compact) .portrait{top:8px;right:0;width:52px;height:60px}
  .ik:not(.compact) .communication-copy{padding:0}
  .ik:not(.compact) .speaker{padding-right:54px;min-height:48px;gap:2px 6px}
  .ik:not(.compact) .speaker b{font-size:18px}.ik:not(.compact) .speaker span{font-size:14px}
  .ik:not(.compact) .dialogue-text{font-size:16px;line-height:1.5;min-height:96px}
  .ik:not(.compact) .c-t,.ik:not(.compact) .w-name{font-size:20px}
  .ik:not(.compact) .c-s,.ik:not(.compact) .w-sub{font-size:12px}
  .ik:not(.compact) .battle-notice,.ik:not(.compact) .combo-banner{font-size:14px;letter-spacing:0}
}
@media(max-height:560px){
  .ik:not(.compact):not(.touch-wings) .presentation-dock{grid-template-rows:44px minmax(0,1fr) 28px}
  .ik:not(.compact) .dialogue-text{font-size:13px;min-height:0;line-height:1.4}
  .ik:not(.compact) .speaker{padding:0;min-height:0;margin-bottom:3px}
  .ik:not(.compact) .portrait,.ik:not(.compact) .c-s,.ik:not(.compact) .w-sub{display:none}
}
.compact .presentation-dock{grid-template-rows:44u 92u 30u;gap:4u}
.compact .card,.compact .warn,.compact .communication{gap:10u}
.compact .communication::before{inset:-20u -12u}
.compact .chapter-seal,.compact .warning-seal{width:28u;height:33u;font-size:20u}
.compact .chapter-copy,.compact .warning-copy{display:flex;gap:8u;align-items:baseline;flex-wrap:wrap}
.compact .c-no,.compact .w-en{font-size:14u;margin:0}.compact .c-t,.compact .w-name{font-size:22u}.compact .c-s,.compact .w-sub{font-size:16u;margin:0}
.compact .portrait{width:74u;height:92u}.compact .speaker{margin:0 0 2u;gap:10u}
.compact .speaker b{font-size:21u}.compact .speaker span{font-size:18u}.compact .dialogue-text{font-size:22u;line-height:1.35;min-height:0}
.compact .battle-notice,.compact .presentation-dock .combo-banner{padding:2u 0;font-size:20u;line-height:26u}
.compact .boss.c2{top:192u}
.compact .qte{top:306u}

/* 手机上方的山影承载状态；有第三行余量时，首领血条接替章名与救援说明。 */
.banded .host.c,.banded .presentation-dock,.banded .moves-dock{font-size:var(--band-font)}
.banded .host.c.l::before{display:none}
.banded .host.c .hud{font-size:inherit;top:0;height:100%;justify-content:center;gap:.36em}
.banded.boss-room .host.c .hud{padding-bottom:2.4em}
.banded .host.c.l .hud{left:.85em;right:.85em;align-items:flex-start}
.banded .host.c .score .lbl{display:flex;gap:1.2em;letter-spacing:.1em;font-size:.84em;margin-bottom:.2em}
.banded .host.c .mv{font-size:1.15em}
.banded .host.c .digits{font-size:1.54em}
.banded .host.c .rescue-count{font-size:.93em;gap:.5em}
.banded .host.c .rescue-count b{font-size:1.16em}
.banded .host.c .long-goal{gap:.32em}
.banded .host.c .fps{position:absolute;top:.45em;left:10.2em;font-size:.68em}
.banded .host.c.r .hud{right:.8em;display:grid;grid-template-columns:6.6em 5.8em;column-gap:.7em;align-content:center;align-items:center}
.banded .host.c .stock{gap:.1em;width:auto}
.banded .host.c .stock>div{justify-content:start;gap:.45em;font-size:.86em;line-height:1.45}
.banded .host.c:not(.touch-input) .stock>div{gap:.2em}
.banded .host.c .icons{gap:0;min-height:0}
.banded .host.c .icons svg{width:1.15em;height:1.15em}
.banded .host.c .icons b{font-size:1em}
.banded .host.c .loadout{position:static;justify-self:start;gap:.6em;margin:0}
.banded .host.c .loadout>div+div{display:block}
.banded .host.c .loadout .mis{display:none}
.banded .host.c .wseal{width:1.45em;height:1.45em;font-size:1.03em}
.banded .host.c .weapon{font-size:.83em}
.banded .host.c .lat{margin-top:.25em;gap:.1em}
.banded .host.c .lat i{width:.35em;height:.2em}
.banded .host.c .inkrow{grid-area:1/2/3/3;align-items:center;justify-content:center}
.banded .host.c .ink{width:5.25em;height:5.25em}
.banded .host.c .ink-value{font-size:1.43em}
.banded .host.c .charge{font-size:.7em;letter-spacing:0}
.banded .host.c .riposte{position:static;width:auto;font-size:.8em;line-height:1}
.boss-room .host.c .inkrow:has(.riposte:not(:empty)) .ink{width:4.85em;height:4.85em}
.banded:not(.boss-room) .host.c.r .hud:has(.riposte:not(:empty)) .loadout>div+div{display:none}
.banded:not(.boss-room) .host.c .riposte{position:absolute;inset:auto auto .58em -6.42em;white-space:nowrap}
.boss-room:not(.bs) .host.c .stage,.boss-room:not(.bs) .host.c .rescue-effect{display:flex;position:absolute;bottom:.6em;align-items:center;height:1.5em;font-size:.85em;color:var(--paper2)}
.boss-room .host.c .stage .sm{font-size:1.05em;margin:0 0 0 .6em}
.boss-room .host.c .stage .sn span+span{display:none}
.boss-room .host.c .rescue-effect{right:0}
.banded .boss.c2{position:absolute;padding:0 .85em;font-size:var(--band-font);height:auto;display:grid;grid-template-columns:1fr auto;align-items:center;gap:.22em .6em}
.banded:not(.boss-room) .host .boss.c2{top:calc(100% + 2px);left:50%;translate:-50% 0;width:min(100vw,max(100%,420px));
  font-size:max(13px,var(--band-font));padding:.24em .55em;gap:.18em .4em}
@media(max-height:540px){
  .touch-wings .boss{top:0;padding:4px 6px;height:auto;background:linear-gradient(#091117c9,transparent)}
  .touch-wings .bn{font-size:12px;letter-spacing:0;gap:5px}
  .touch-wings .bn .ph{gap:3px}.touch-wings .bn .ph i{width:5px;height:5px}
  .touch-wings .bn .tm{font-size:13px}.touch-wings .boss .bar{height:5px;margin-top:2px}
  .touch-wings .boss-target{margin-top:3px;font-size:13px;padding:1px 5px;line-height:1.22}
}
@media(max-width:360px){
  .banded:not(.boss-room) .host .boss.c2{padding-inline:7px;grid-template-columns:1fr}
  .banded:not(.boss-room) .host .boss-target{justify-self:center;max-width:100%;border:0;padding:0}
}
.boss-room .host .boss.c2{top:auto;bottom:.48em}
.banded .bn{font-size:max(12px,.87em);letter-spacing:0;gap:.42em;white-space:nowrap}
.banded .bn .ph{gap:.3em}
.banded .bn .ph i{width:.4em;height:.4em}
.banded .bn .tm{font-size:1em}
.banded .boss .bar{grid-row:2;grid-column:1/-1;margin:0;height:.4em}
.banded .boss-target{font-size:max(13px,.93em);text-wrap:balance;max-width:12em;letter-spacing:0;background:none;color:#ffda92;padding:0 0 0 .55em;margin:0;text-shadow:0 1px 3px #000}
.banded .qte{top:3.1em;left:4%;right:4%;font-size:var(--band-font);padding:.55em 1em}
.boss-room .qte{top:.6em}
.banded .qte-copy{display:grid;grid-template-columns:auto 1fr;align-items:baseline;column-gap:.85em}
.banded .qte-title,.banded .qte-hint{font-size:.85em;letter-spacing:.04em}
.banded .qte-action{font-size:1.07em;margin:0}
.banded .qte-note{grid-area:2/1;font-size:.76em;margin:0}
.banded .qte-clock{width:3em;height:3em}
.banded .qte-clock b{font-size:1.12em}

/* 下幅留给同行者与临时反馈，角色单页不超过 24 字。 */
.banded .presentation-dock{grid-template-rows:auto minmax(0,1fr) auto;gap:0;text-shadow:0 1px 3px #000}
.banded .presentation-dock::before{content:"";position:absolute;inset:0 -.85em;background:linear-gradient(#080e13aa,#0c0f10cd);pointer-events:none}
.banded .card,.banded .warn,.banded .communication{gap:.55em}
.banded .card,.banded .warn{height:1.7em}
.banded .chapter-seal,.banded .warning-seal{font-size:.92em;width:1.22em;height:1.38em}
.banded .chapter-copy,.banded .warning-copy{flex-wrap:nowrap;gap:.55em}
.banded .c-no,.banded .w-en,.banded .c-s,.banded .w-sub{font-size:.76em;letter-spacing:0}
.banded .c-t,.banded .w-name{font-size:1em;white-space:nowrap}
.banded .communication::before{display:none}
.banded .portrait{height:100%;max-height:6.2em;width:4.8em}.banded .portrait img{object-position:center}
.banded .speaker{gap:.55em}
.banded .speaker b{font-size:1em}
.banded .speaker span{font-size:.8em}
.banded .dialogue-text{font-size:1em;line-height:1.4;text-wrap:pretty}
.banded .presentation-dock .noticel{padding-bottom:.24em}
.banded .battle-notice,.banded .presentation-dock .combo-banner,.banded .move-feedback-card{font-size:.84em;line-height:1.45;padding:0;background:none}
.banded .presentation-dock .combo-banner{position:static;white-space:normal}
.banded .combo-banner:not(.on),.banded .noticel:has(.battle-notice) .combo-banner{display:none}
.banded:has(.move-feedback-card.on) .noticel{width:52%;min-height:1.65em}
.banded .move-feedback-card{border:0;text-align:right}
.banded:not(.boss-room) .card,.banded:not(.boss-room) .warn{height:1.35em}
/* 首领名牌已接手报幕，小屏不再同时摆两遍名字。 */
.banded.bs:not(.boss-room) .warnl,.touch-wings.bs .warnl{display:none}
.banded:not(.boss-room) .speaker{display:inline-flex;margin:0 .55em 0 0}
.banded:not(.boss-room) .dialogue-text{display:inline;line-height:1.15}
.banded:not(.boss-room) .portrait{width:3.7em}
.banded:not(.boss-room) .boss.c2{background:linear-gradient(#121313f5,#121313b8)}
.banded .presentation-dock .communication-copy{font-size:max(13px,1em)}
.banded .presentation-dock .battle-notice,.banded .moves-dock .move-feedback-card{font-size:max(11px,.84em);line-height:1.25}
@media(max-width:360px){
  .banded .speaker span{display:none}
  .banded .presentation-dock .communication{line-height:1.2}
  .banded .presentation-dock .communication-copy{font-size:14px}
  .banded .cardl:not(:empty)~.capl .communication-copy,.banded:not(.bs) .warnl:not(:empty)~.capl .communication-copy{font-size:12px}
}

.motion-glyph{display:inline-block;white-space:pre;transform-origin:center}
/* 暂停式立绘剧情对白（dev 迁移） */
.story-dialogue{position:absolute;inset:0;z-index:24;pointer-events:auto;cursor:pointer}
.story-dialogue[hidden]{display:none}
.story-shade{position:absolute;inset:0;background:rgba(0,0,0,.4)}
.story-faces{position:absolute;left:0;right:0;bottom:280u;height:660u;overflow:hidden;pointer-events:none}
.story-portrait{position:absolute;bottom:0;width:470u;height:650u;object-fit:contain;object-position:bottom;filter:drop-shadow(0 8u 14u #000a);transition:filter .25s,opacity .25s}
.story-portrait img,.story-portrait svg{width:100%;height:100%;object-fit:contain;object-position:bottom}
.story-portrait.side-0{left:-40u}.story-portrait.side-1{right:-40u}
.story-portrait.dimmed{filter:brightness(.35) saturate(.45);opacity:.65}
.story-portrait.speaking{animation:story-pop .3s ease-out both}
.story-portrait.side-1.speaking{animation-name:story-pop-right}
.story-box{position:absolute;left:24u;right:24u;bottom:22u;height:270u;padding:20u 28u 16u;border-top:2u solid #b49557;border-bottom:1u solid #756344;background:linear-gradient(110deg,#151511f5,#1f211bf5);box-shadow:0 -12u 38u #0006}
.story-speaker small{font-family:var(--font-body);font-size:20u;letter-spacing:.04em;color:var(--paper2);margin-left:16u}
.story-speaker{font-family:var(--font-title);font-size:30u;letter-spacing:.12em;color:var(--gold);height:46u}
.story-text{font-family:var(--font-body);font-size:28u;line-height:1.65;letter-spacing:0;height:139u;color:var(--paper);white-space:pre-wrap;line-break:strict;overflow:hidden;text-shadow:0 1u 3u #000}
.story-text.overflowing{overflow-y:auto;scrollbar-width:thin}
.story-footer{display:flex;align-items:center;gap:20u;padding-top:10u;font-size:18u;color:var(--paper2)}
.story-next{color:var(--gold);flex:1}.story-skip{font-size:16u}
@media(pointer:coarse){.story-skip{font-size:max(14px,16u);padding:14px 16px;margin:-14px -16px}}
.story-dialogue.memory .story-portrait{filter:sepia(.6) saturate(.45)}
.story-dialogue.memory .story-portrait.dimmed{filter:sepia(.6) brightness(.35)}
@keyframes story-pop{from{opacity:0;transform:translateX(-80u)}to{opacity:1;transform:none}}
@keyframes story-pop-right{from{opacity:0;transform:translateX(80u)}to{opacity:1;transform:none}}
@media(prefers-reduced-motion:reduce){.ik *{transition:none!important;animation:none!important}.story-portrait.speaking{animation:none}}

`;

export const CSS = FONT_CSS + (RAW + REST_CSS + PRACTICE_CSS + CONTINUE_CSS + MANTRA_CSS).replace(/(?<![\w#.-])(-?\d*\.?\d+)([uh])(?![\w-])/g, (_m, n, k) => `calc(${n} * var(--${k === 'u' ? 'u' : 'hu'}) * 1px)`);

import { clamp } from '../core/math';
import type { HudState } from '../types';

const scenes = {
  PAPER: ['传招', '纸替身', '纸龙', '每场首领战挡一击　随后一招免墨'],
  SPARROW: ['晓山', '铜雀', '守晨', '打断翼根，让翼炮停火'],
  MIRAGE: ['灯河', '蜃', '藏灯', '瞄准双波纹里的实珠'],
  KUN: ['云垣', '鲲', '衡天', '击破一只眼，停掉一侧光柱'],
};

/** 以关卡时钟揭画。暂停、慢动作与低帧率下都在首领接近前收卷。 */
export function showGuardian(host: HTMLElement, cue: HudState['arrival']) {
  if (!cue) {
    if (host.dataset.id) {
      delete host.dataset.id;
      host.replaceChildren();
    }
    return;
  }
  const {id, progress:t} = cue;
  if (host.dataset.id !== id) {
    host.dataset.id = id;
    const [place, name, role, tip] = scenes[id];
    host.innerHTML = '<section><div class="guardian-paint"></div><i></i><div class="guardian-copy">'+
      '<header>'+place+'　·　'+role+'</header><h2>'+name+'</h2><p>'+tip+'</p></div></section>';
  }
  const enter = (1 - Math.min(1, t * 6)) ** 3;
  const out = clamp((t - .76) / .24, 0, 1);
  host.style.setProperty('--glint', String(Math.sin(Math.PI * clamp((t - .13) * 2.6, 0, 1))));
  host.style.setProperty('--cover', String(Math.min(1, t * 10, (1 - t) * 5)));
  host.style.setProperty('--fold', (enter * 100).toFixed(2) + '%');
  host.style.setProperty('--lift', (out * out * 100).toFixed(2) + '%');
}

export const GUARDIAN_CSS = `
.guardian-reveal{position:absolute;inset:0;z-index:8;pointer-events:none;display:grid;place-items:center;
  --accent:#ffc35d;--row:.6%;--eye-x:53.9%;--eye-y:51%;opacity:var(--cover,0);
  background:linear-gradient(#03060673,#030608dd 52%,#03060735)}
.guardian-reveal:not([data-id]){display:none}
.guardian-reveal[data-id=MIRAGE]{--accent:#92f2eb;--row:50%;--eye-x:57.9%;--eye-y:38%}
.guardian-reveal[data-id=KUN]{--accent:#ffd170;--row:99.25%;--eye-x:56.7%;--eye-y:44.5%}
.guardian-reveal section{position:relative;width:min(100vw,184vh);aspect-ratio:3.06;overflow:hidden;isolation:isolate;
  box-shadow:0 0 5vw #000;clip-path:inset(0 var(--fold) var(--lift) 0);container-type:inline-size}
.guardian-paint{position:absolute;inset:0;background:linear-gradient(90deg,#040e17ed 0%,#08131eb0 17%,transparent 47%),
  url('art/panoramas/guardians.webp') center var(--row)/100% 306%;border-block:1px solid #f4c16b99}
.guardian-reveal i{position:absolute;left:var(--eye-x);top:var(--eye-y);width:26%;height:1.6%;transform:translate(-50%,-50%);
  background:linear-gradient(90deg,transparent,var(--accent),white,var(--accent),transparent);mix-blend-mode:screen;
  filter:blur(.12cqw);opacity:var(--glint)}
.guardian-reveal i:after{content:"";position:absolute;left:23%;top:50%;width:54%;aspect-ratio:1;
  transform:translateY(-50%);background:radial-gradient(white 0%,var(--accent) 8%,transparent 62%);opacity:.64}
.guardian-copy{position:absolute;left:7%;top:50%;transform:translateY(-50%);text-shadow:0 .15em .35em #000,0 .05em .1em #000}
.guardian-copy header{font:500 1.7cqw var(--font-body);letter-spacing:.23em;color:var(--accent);white-space:nowrap}
.guardian-copy h2{font:500 10cqw/1.28 var(--font-title);color:#ffefd2;letter-spacing:.16em}
.guardian-copy p{padding-top:.6em;font-size:1.68cqw;letter-spacing:.076em;color:#fff0d3;border-top:1px solid #edcb7788}
@media(max-aspect-ratio:11/10){
  .guardian-reveal section{width:134vw;left:-3vw;justify-self:start;overflow:hidden}
  .guardian-copy{left:6.6%}
  .guardian-copy header{font-size:2.5cqw}.guardian-copy h2{font-size:11.2cqw;line-height:1.15}
  .guardian-copy p{font-size:2.57cqw;letter-spacing:0}
}
.guardian-reveal[data-id=PAPER]{--accent:#ffda8c;--eye-x:49.9%;--eye-y:48.6%;z-index:15}
.guardian-reveal[data-id=PAPER] i{width:1%;height:3%;border-radius:50%;background:#ffdf83;
  left:calc(var(--eye-x) + var(--glint) * 3%);box-shadow:0 0 1.4cqw .4cqw #ffae42}
.guardian-reveal[data-id=PAPER] i:after{width:680%;left:-290%}
.guardian-reveal[data-id=PAPER] .guardian-paint{background:linear-gradient(0deg,#160d0bf5,transparent 33%),url('art/panoramas/inheritance.webp') center/cover}
.guardian-reveal[data-id=PAPER] .guardian-copy{left:3.5%;right:3.5%;bottom:5%;top:auto;transform:none;display:flex;align-items:center;gap:1.4cqw}
.guardian-reveal[data-id=PAPER] .guardian-copy header{font-size:1.5cqw;letter-spacing:.18em}
.guardian-reveal[data-id=PAPER] .guardian-copy h2{font:600 3.95cqw/1.2 var(--font-body);letter-spacing:.08em}
.guardian-reveal[data-id=PAPER] .guardian-copy p{font-size:1.91cqw;letter-spacing:.12em;padding:0;border:none;margin-left:auto}
@media(max-aspect-ratio:11/10){
  .guardian-reveal[data-id=PAPER]{--eye-x:46%}
  .guardian-reveal[data-id=PAPER] section{width:100vw;left:0;aspect-ratio:1.72}
  .guardian-reveal[data-id=PAPER] .guardian-paint{background-size:100% 100%,auto 100%;background-position:55% center}
  .guardian-reveal[data-id=PAPER] .guardian-copy{justify-content:center;flex-direction:column;bottom:3%;gap:.3cqw}
  .guardian-reveal[data-id=PAPER] .guardian-copy header{display:none}
  .guardian-reveal[data-id=PAPER] .guardian-copy h2{font-size:6cqw}
  .guardian-reveal[data-id=PAPER] .guardian-copy p{font-size:3.45cqw;margin-left:0;letter-spacing:.05em}
}
@media(prefers-reduced-motion:reduce){
  .guardian-reveal section{clip-path:none}
  .guardian-reveal i{display:none}
}
`;

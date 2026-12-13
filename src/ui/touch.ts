import type { Input } from '../core/input';
import type { Action, HudState } from '../types';
import { bombAction, spellTitle } from './mantra';

const BUTTONS = [
  ['shoot', '射击'], ['weapon', '换色'], ['focus', '集中'], ['pause', '暂停'],
  ['move', '招式'], ['guard', '护身'], ['bomb', '泼墨'],
] as const;

/** 触屏战斗区很窄，直接在按键上显示招式与能否使用。 */
export function bindTouchMoves(root: HTMLElement) {
  const move = root.querySelector<HTMLButtonElement>('[data-touch=move]');
  const guard = root.querySelector<HTMLButtonElement>('[data-touch=guard]');
  const bomb = root.querySelector<HTMLButtonElement>('[data-touch=bomb]');
  if (!move || !guard || !bomb) return;
  type Move = NonNullable<HudState['activeMoves']>['moves'][number];
  function paint(key: HTMLButtonElement, label: string, hint: string, state: string) {
    if (key.firstElementChild!.textContent !== label) key.firstElementChild!.textContent = label;
    if (key.lastElementChild!.textContent !== hint) key.lastElementChild!.textContent = hint;
    if (key.dataset.state !== state) key.dataset.state = state;
  }
  return (hud: HudState, picked?: Move, shield?: Move) => {
    function show(key: HTMLButtonElement, m: Move, label: string) {
      if (m.cooldown > 0) return paint(key, label, (Math.ceil(m.cooldown * 10) / 10).toFixed(1) + '秒', 'cool');
      if (!m.available) return paint(key, label, '未就绪', 'off');
      if (hud.ink < m.cost) return paint(key, label, '墨不足', 'off');
      if (m.id !== 'guard') return paint(key, label, '墨' + Math.round(m.cost * 100) + '%', 'ready');
      if (hud.activeMoves?.guardPending) return paint(key, label, '接弹中', 'ready');
      if (hud.guardInRange) return paint(key, label, '可反击', 'near');
      paint(key, label, '等来弹', 'wait');
    }
    if (picked) show(move, picked, picked.name.slice(-2));
    else paint(move, '招式', '按指令', 'wait');
    if (shield) show(guard, shield, '护身');
    const action = bombAction(hud);
    const color = hud.casting ?? hud.weapon;
    if (bomb.dataset.spell !== color) bomb.dataset.spell = color;
    if (action === '请老盾') paint(bomb, '请老盾', '不耗泼墨', 'near');
    else if (action === '反制') paint(bomb, '泼墨', '免费反制', 'near');
    else if (action === '泼墨中') paint(bomb, spellTitle(color).slice(-2), action, 'off');
    else if (action === '泼墨') paint(bomb, '泼墨', spellTitle(color).slice(-2) + '·' + (hud.growth?.bomb ?? 1) + '级', 'armed');
    else paint(bomb, '泼墨', action, 'off');
  };
}

/** 左手从落指处起算摇杆，其他手指各自持有一个控件。战场上的落笔由画布接管。 */
export class TouchControls {
  private readonly deck: HTMLElement;
  private readonly stick: HTMLElement;
  private readonly buttons = new Map<number, HTMLButtonElement>();
  private stickId: number | null = null;
  private originX = 0;
  private originY = 0;
  private active = false;
  bottom = 0;

  constructor(private root: HTMLElement, private input: Input) {
    const style = document.createElement('style');
    style.textContent = CSS;
    this.deck = document.createElement('div');
    this.deck.className = 'touch-deck';
    this.deck.hidden = true;
    this.deck.innerHTML = `
      <div class="touch-steer" aria-label="滑动飞行" data-touch="stick">
        <div class="touch-rose"><i></i></div><span>滑动飞行</span>
      </div>
      <div class="touch-keys">${BUTTONS.map(([id, label]) =>
        `<button type="button" data-touch="${id}">${id === 'move' || id === 'guard' || id === 'bomb' ? `<b>${label}</b><small></small>` : label}</button>`).join('')}</div>`;
    root.append(style, this.deck);
    this.stick = this.deck.querySelector('.touch-steer')!;
    this.deck.addEventListener('pointerdown', this.press);
    this.deck.addEventListener('pointermove', this.slide);
    this.deck.addEventListener('pointerup', this.release);
    this.deck.addEventListener('lostpointercapture', this.release);
    this.deck.addEventListener('pointercancel', this.release);
    this.deck.addEventListener('contextmenu', e => e.preventDefault());
  }

  sync(playing: boolean, autoFire: boolean): boolean {
    const active = playing && this.input.device === 'touch';
    if (this.active === active) return false;
    if (!active) this.clear();
    this.active = active;
    this.deck.hidden = !active;
    this.deck.classList.toggle('manual', !autoFire);
    return true;
  }

  layout(w: number, h: number) {
    const wings = this.active && w >= h && (w - h * .75) / 2 >= 150;
    this.root.classList.toggle('touch-wings', wings);
    const deckHeight = Math.min(112, Math.max(104, h * .15), h * .32);
    this.deck.style.setProperty('--deck-height', deckHeight + 'px');
    if (wings) this.deck.style.setProperty('--wing', (w - h * .75) / 2 + 'px');
    this.bottom = this.active && !wings ? deckHeight : 0;
    const margin = this.bottom ? Math.min(122, h * .19, Math.max(68, h * .115)) : 0;
    return { bottom: this.bottom, margin };
  }

  private press = (e: PointerEvent) => {
    if (!this.active || e.button !== 0) return;
    const target = (e.target as Element).closest<HTMLElement>('[data-touch]');
    if (!target || target.classList.contains('held')) return;
    e.preventDefault();
    target.setPointerCapture(e.pointerId);
    target.classList.add('held');
    if (target === this.stick) {
      this.stickId = e.pointerId;
      this.originX = e.clientX;
      this.originY = e.clientY;
    } else if (target instanceof HTMLButtonElement) {
      this.buttons.set(e.pointerId, target);
      this.input.touchButton(target.dataset.touch as Action, true);
    }
  };

  private slide = (e: PointerEvent) => {
    if (this.stickId !== e.pointerId) return;
    const x = e.clientX - this.originX, y = e.clientY - this.originY;
    const dist = Math.hypot(x, y);
    const gain = dist <= 4 ? 0 : Math.min(1, (dist - 4) / 25) / dist;
    this.steer(x * gain, y * gain);
    // 手指推过满舵后，反向滑动仍只需一个摇杆半径。
    if (dist > 29) {
      this.originX = e.clientX - x * 29 / dist;
      this.originY = e.clientY - y * 29 / dist;
    }
  };

  private steer(x: number, y: number) {
    this.input.steerTouch(x, y);
    this.stick.style.setProperty('--dx', x * 18 + 'px');
    this.stick.style.setProperty('--dy', y * 18 + 'px');
  }

  private release = (e: PointerEvent) => {
    if (this.stickId === e.pointerId) {
      this.stickId = null;
      this.stick.classList.remove('held');
      this.steer(0, 0);
    }
    const button = this.buttons.get(e.pointerId);
    if (!button) return;
    this.buttons.delete(e.pointerId);
    button.classList.remove('held');
    this.input.touchButton(button.dataset.touch as Action, false, e.type !== 'pointerup');
  };

  clear() {
    if (!this.active) return;
    this.input.clearTouch();
    this.stickId = null;
    this.stick.classList.remove('held');
    this.steer(0, 0);
    for (const button of this.buttons.values()) button.classList.remove('held');
    this.buttons.clear();
  }
}

const CSS = /* css */ `
/* 触控菜单独立于 3:4 战场。横屏可在正文上滑动，标题和返回按钮始终在视口内。 */
.scr.touch-sheet{position:absolute;z-index:20;font-size:16px}
.touch-sheet .panel.control-panel{width:min(580px,100% - 24px);max-height:calc(100% - 24px);
  padding:0 16px 12px;isolation:isolate;overflow:auto;overscroll-behavior:contain;touch-action:pan-y;scroll-padding-block:64px 8px}
.touch-sheet .panel.control-panel::before,.touch-sheet .panel.control-panel::after,.touch-sheet .pline{display:none}
.touch-sheet .panel.control-panel .ph1{position:sticky;top:0;z-index:2;filter:none;padding:13px 64px;margin:0 -16px 10px;
  font-size:22px;line-height:28px;letter-spacing:.14em;background:#1a1814;border-bottom:1px solid var(--gold2)}
.touch-sheet .sheet-back{position:absolute;inset:0 auto 0 0;min-width:68px;font:16px var(--font-body);color:var(--gold);
  border:none;background:none;cursor:pointer}
.touch-sheet .sheet-back::before{content:'‹ ';font-family:serif}
.touch-sheet .sheet-back:active{background:#e5bd6130}
.touch-sheet .pause-panel:not(.book-open) .sheet-back{display:none}
.touch-sheet .panel.pause-panel.inventory-active{padding:8px;font-size:15px}
.touch-sheet .inventory-grid{grid-template-columns:1fr}
.touch-sheet .inventory-book{padding:12px}
.touch-sheet .pause-scene{font-size:14px;margin:0 0 8px}
.touch-sheet .panel.control-panel .mi{min-height:46px;padding:4px 8px;gap:5px 10px;font-size:17px;line-height:1.4;letter-spacing:.1em}
.touch-sheet .panel.control-panel .mi.on{background:linear-gradient(90deg,#ac752e42,#ac752e0c)}
.touch-sheet .mi.on::after{display:none}
.touch-sheet .mi .mk{width:7px;height:7px}
.touch-sheet .mi .ms{font-size:14px;letter-spacing:.04em;opacity:1}
.touch-sheet .quick-row .ms{font-size:15px}
.touch-sheet .quick-info{min-height:0;font-size:14px;line-height:1.5;letter-spacing:.02em}
.touch-sheet .st .ml{flex:none}
.touch-sheet .sl{height:38px;touch-action:pan-y}
.touch-sheet .sl::before,.touch-sheet .sl-f{height:4px}
.touch-sheet .sl-k{width:14px;height:14px;top:12px;margin-left:-7px}
.touch-sheet .sv{font-size:14px}
.touch-sheet .pkeys,.touch-sheet .pfoot{margin-top:10px;padding:10px 5px;font-size:14px;line-height:1.6;letter-spacing:.02em;color:var(--paper2)}
.touch-sheet .pkeys{grid-template-columns:1fr;border-bottom:0}
.touch-sheet .pfoot:empty{display:none}
.touch-sheet .panel.control-panel .how{grid-template-columns:auto 1fr;font-size:16px;line-height:1.45;letter-spacing:.01em;gap:10px 14px}
.touch-sheet .how .k{white-space:normal}
.touch-sheet .brush-lessons{margin:16px 0;padding:16px 0;gap:12px}
.touch-sheet .brush-lessons>div{gap:16px;font-size:15px;line-height:1.55}
.touch-sheet .brush-lessons b{width:32px;font-size:24px}
.touch-sheet .panel.control-panel:is(.book-open,.gallery-open) .ph1{display:block;font-size:0}
.touch-sheet .panel.control-panel:is(.book-open,.gallery-open) .ph1::after{content:'进阶出招表';font-size:20px;letter-spacing:.1em}
.touch-sheet .panel.control-panel.gallery-open .ph1::after{content:'三垣图鉴'}
.touch-sheet .panel.control-panel:is(.book-open,.gallery-open)>.menu{display:none}
.touch-sheet .move-book{margin:0;padding:0;background:none;border:0}
.touch-sheet .panel.control-panel.book-open .move-legend{font-size:15px;line-height:1.55;margin:0 0 8px}
.touch-sheet .move-grid,.touch-sheet .art-gallery{grid-template-columns:1fr;gap:10px}
.touch-sheet .panel.control-panel.book-open .move-entry{gap:4px;padding:8px 0}
.touch-sheet .move-entry strong{font-size:17px}
.touch-sheet .panel.control-panel.book-open .move-entry span{font-size:16px}
.touch-sheet .panel.control-panel.book-open .move-entry small,.touch-sheet .art-gallery figcaption{font-size:14px;line-height:1.45}
.touch-sheet .art-gallery img{max-height:none}
@media(max-height:460px){
  .touch-sheet .control-panel .ph1::before{content:'上下滑动';position:absolute;right:12px;top:13px;
    color:var(--paper2);font:14px/28px var(--font-body);letter-spacing:0}
}

.touch-deck{position:absolute;inset:auto 0 0;height:var(--deck-height);display:flex;align-items:stretch;justify-content:space-between;
  z-index:14;pointer-events:none;touch-action:none;background:linear-gradient(0deg,#080d0ff2,#152324dc);border-top:1px solid #dcb75e66;
  font-size:clamp(14px,4vw,20px);max-width:780px;margin-inline:auto;-webkit-touch-callout:none}
.touch-deck[hidden]{display:none}
.ik.banded:has(.touch-deck:not([hidden])) .communication-copy{text-wrap:balance}
.touch-steer,.touch-keys{pointer-events:auto;touch-action:none}
.touch-steer{width:35%;display:grid;place-content:center;justify-items:center;gap:3px;position:relative}
.touch-steer span{color:#f1d198;font-size:.82em;letter-spacing:.12em;line-height:1}
.touch-rose{position:relative;width:min(68px,calc(var(--deck-height) - 26px));aspect-ratio:1;border:1px solid #dcb75e84;border-radius:50%;
 background:radial-gradient(#e3ba6029 20%,transparent 65%),repeating-conic-gradient(#dcb75e99 0deg 3deg,transparent 3deg 45deg);display:grid;place-items:center}
.touch-rose::before{content:"";position:absolute;inset:4px;border-radius:50%;background:#112022;border:1px solid #dcb75e3d}
.touch-rose i{width:40%;aspect-ratio:1;border-radius:50%;border:1px solid #f8d59b;background:#ab3424;box-shadow:inset 0 0 0 3px #7d281f;
  transform:translate(var(--dx,0),var(--dy,0));transition:transform .12s ease-out}
.touch-steer.held i{transition:none;background:var(--red)}
.touch-keys{width:65%;padding:5px 7px 6px 1px;display:grid;gap:4px;grid-template-columns:repeat(3,1fr);grid-template-rows:1fr 1fr}
.touch-keys button{font:inherit;color:var(--paper);touch-action:none;border:1px solid #c2ab7659;border-radius:3px;
  background:linear-gradient(#c5ac7426,#a6884f0a);letter-spacing:.04em;-webkit-tap-highlight-color:transparent}
.touch-keys button[data-state=armed]{background:color-mix(in srgb,var(--spell) 20%,#0d1013);color:#fff3da;border-color:var(--spell)}
.touch-keys button[data-state=armed] small{color:var(--spell)}
.touch-keys button[data-state]{padding:0;line-height:1.1;white-space:nowrap}
.touch-keys button[data-state] small{display:block;margin-top:2px;font-size:clamp(10px,3vw,13px);letter-spacing:0;color:#d9c9a6}
.touch-keys button[data-state=ready]{color:#ffe1a7;border-color:var(--gold2);background:linear-gradient(#a570393d,#a6884f12)}
.touch-keys button[data-state=near]{background:#155745;color:#e0fff2;border-color:#8cfad0;box-shadow:inset 0 0 9px #77f0b33b}
.touch-keys button[data-state=near] small{color:#9fffe0}
.touch-keys button:is([data-state=off],[data-state=cool]){color:#aaa897;background:#121a1d}
.touch-keys button[data-state=cool] small{font-variant-numeric:tabular-nums;color:#ffd697}
.touch-keys button[data-state].held small{color:inherit}
.touch-keys button[data-touch=pause]{color:var(--paper2);font-size:.88em}
.touch-keys button.held{color:#261208;background:#edcd8a;border-color:var(--paper)}
.touch-keys [data-touch=shoot]{display:none}
.touch-deck.manual .touch-keys{grid-template-columns:repeat(4,1fr)}
.touch-deck.manual [data-touch=shoot]{display:block;grid-row:1/3;color:var(--gold)}
.touch-deck.manual [data-touch=shoot].held{color:#261208}
.touch-wings .touch-deck{background:none;border:0;max-width:none;font-size:clamp(13px,2vw,19px)}
.touch-wings .touch-steer,.touch-wings .touch-keys{width:min(320px,var(--wing));padding:4px;gap:3px}
.touch-wings .touch-keys{background:#0e1516cd}
@media(max-width:660px){
  .touch-wings .touch-keys button[data-state] small{font-size:11px}
  /* 手动射击占一列，给最长的「不耗泼墨」预留位置，切换施放状态不挪动其他按键。 */
  .touch-wings .touch-deck.manual .touch-keys{grid-template-columns:repeat(3,1fr) minmax(46px,1fr)}
}
@media(max-height:600px){
  .touch-wings .host{padding-top:10px}
  .touch-wings .quick-status{font-size:11px;line-height:1.15}
  .touch-wings .hud{gap:7px}
  .touch-wings .lanterns,.touch-wings .rescue-effect,.touch-wings .brush-keys,.touch-wings .partners,.touch-wings .passive-dock{display:none}
  .touch-wings .rescue,.touch-wings .loadout{padding:0}
  .touch-wings .rescue-count{white-space:nowrap;gap:.45em;font-size:13px}
  .touch-wings .presentation-dock{grid-template-rows:34px 82px 20px}
  .ik.touch-wings:not(.compact) :is(.card,.warn){gap:6px}
  .ik.touch-wings:not(.compact) :is(.c-no,.w-en){display:none}
  .ik.touch-wings:not(.compact) :is(.chapter-seal,.warning-seal){width:23px;height:26px;font-size:17px}
  .ik.touch-wings:not(.compact) :is(.c-t,.w-name){font-size:16px;letter-spacing:.03em}
  .ik.touch-wings:not(.compact) .dialogue-text{font-size:13px;min-height:0;line-height:1.3}
  .ik.touch-wings:not(.compact) .speaker{min-height:0;padding:0;margin:0}
  .ik.touch-wings:not(.compact) .portrait,.touch-wings .c-s,.touch-wings .w-sub{display:none}
}
@media(max-height:380px){
  .touch-wings .host .stage,.touch-wings .score .lbl,.touch-wings .quick-status{display:none}
  .touch-wings .host .stock,.touch-wings .host .loadout{margin-block:0}
}
@media(max-height:350px){
  .touch-wings .field-record{display:none}
  .touch-wings .host.l .hud{gap:1px}
}
`;

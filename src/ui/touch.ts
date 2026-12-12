import type { Input } from '../core/input';
import type { Action } from '../types';

const BUTTONS = [
  ['shoot', '射击'], ['weapon', '换色'], ['focus', '集中'], ['pause', '暂停'],
  ['move', '招式'], ['guard', '护身'], ['bomb', '泼墨'],
] as const;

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
        `<button type="button" data-touch="${id}">${label}</button>`).join('')}</div>`;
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
.touch-keys button[data-touch=bomb]{background:#842b22;color:#ffe6b6;border-color:#c8614b}
.touch-keys button[data-touch=guard]{color:#ffe1a7;border-color:var(--gold2)}
.touch-keys button[data-touch=pause]{color:var(--paper2);font-size:.88em}
.touch-keys button.held{color:#261208;background:#edcd8a;border-color:var(--paper)}
.touch-keys [data-touch=shoot]{display:none}
.touch-deck.manual .touch-keys{grid-template-columns:repeat(4,1fr)}
.touch-deck.manual [data-touch=shoot]{display:block;grid-row:1/3;color:var(--gold)}
.touch-deck.manual [data-touch=shoot].held{color:#261208}
.touch-wings .touch-deck{background:none;border:0;max-width:none;font-size:clamp(13px,2vw,19px)}
.touch-wings .touch-steer,.touch-wings .touch-keys{width:min(320px,var(--wing));padding:4px;gap:3px}
.touch-wings .touch-keys{background:#0e1516cd}
@media(max-height:600px){
  .touch-wings .host{padding-top:10px}
  .touch-wings .quick-status{font-size:11px;line-height:1.15}
  .touch-wings .hud{gap:7px}
  .touch-wings .lanterns,.touch-wings .rescue-effect,.touch-wings .brush-keys,.touch-wings .partners,.touch-wings .passive-dock{display:none}
  .touch-wings .rescue,.touch-wings .loadout{padding:0}
  .touch-wings .rescue-count{white-space:nowrap;gap:.45em;font-size:13px}
  .touch-wings .presentation-dock{grid-template-rows:34px 82px 20px}
  .ik.touch-wings:not(.compact) .dialogue-text{font-size:13px;min-height:0;line-height:1.3}
  .ik.touch-wings:not(.compact) .speaker{min-height:0;padding:0;margin:0}
  .ik.touch-wings:not(.compact) .portrait,.touch-wings .c-s,.touch-wings .w-sub{display:none}
}
@media(max-height:380px){
  .touch-wings .host .stage,.touch-wings .score .lbl,.touch-wings .quick-status{display:none}
  .touch-wings .host .stock,.touch-wings .host .loadout{margin-block:0}
}
`;

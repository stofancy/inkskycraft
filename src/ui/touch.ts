import type { Input } from '../core/input';
import type { Action, HudState } from '../types';
import { actionWindow, spellAim, spellTitle, type BombCue } from './mantra';
import { GRAZE_ART } from '../game/graze';

// 连续画墨后浏览器可能不再合成 click。只确认同一指尖在原按钮内的短按，滑动、拖出和多指均取消。
export function bindMenuTap(el: HTMLElement) {
  let start: Touch | undefined;
  el.addEventListener('touchstart', e => {
    start = e.touches.length === 1 ? e.touches[0] : undefined;
  }, { passive: true });
  el.addEventListener('touchmove', e => {
    const t = e.touches[0];
    if (!start || e.touches.length !== 1 || t.identifier !== start.identifier
      || Math.hypot(t.clientX-start.clientX, t.clientY-start.clientY) >= 12) start = undefined;
  }, { passive: true });
  el.addEventListener('touchcancel', () => { start = undefined; }, { passive: true });
  el.addEventListener('touchend', e => {
    const from = start, to = e.changedTouches[0];
    start = undefined;
    if (!e.cancelable) return; // 由浏览器处理滚动等默认手势
    e.preventDefault();
    if (!from || e.touches.length || to?.identifier !== from.identifier) return;
    const { clientX: x, clientY: y } = to;
    if (Math.hypot(x-from.clientX, y-from.clientY) < 12 && el.contains(document.elementFromPoint(x,y))) el.click();
  }, { passive: false });
}

// 右手拇指管六个键，闪避在最靠边的拐角。暂停不在战斗里用，单独放到上方。
const BUTTONS = [
  ['shoot', '射击'], ['weapon', '换色'], ['skill', '绝技'], ['focus', '集中'],
  ['move', '招式'], ['bomb', '泼墨'], ['roll', '闪避'],
] as const;

/** 触屏战斗区很窄，直接在按键上显示招式与能否使用。 */
export function bindTouchMoves(root: HTMLElement) {
  const move = root.querySelector<HTMLButtonElement>('[data-touch=move]');
  const skill = root.querySelector<HTMLButtonElement>('[data-touch=skill]');
  const roll = root.querySelector<HTMLButtonElement>('[data-touch=roll]');
  const bomb = root.querySelector<HTMLButtonElement>('[data-touch=bomb]');
  const focus = root.querySelector<HTMLButtonElement>('[data-touch=focus]');
  const weapon = root.querySelector<HTMLButtonElement>('[data-touch=weapon]');
  if (!move || !skill || !roll || !bomb || !focus || !weapon) return;
  type Move = NonNullable<HudState['activeMoves']>['moves'][number];
  function button(key: HTMLButtonElement) {
    const title = key.firstElementChild!, note = key.lastElementChild!;
    let lastLabel = title.textContent, lastHint = note.textContent, lastState: string;
    return (label: string, hint: string, state: string) => {
      if (lastLabel !== label) title.textContent = lastLabel = label;
      if (lastHint !== hint) note.textContent = lastHint = hint;
      if (lastState !== state) key.dataset.state = lastState = state;
    };
  }
  const moveKey = button(move), focusKey = button(focus), skillKey = button(skill), rollKey = button(roll);
  const bombKey = button(bomb), weaponKey = button(weapon);
  return (hud: HudState, cue: BombCue, picked?: Move, shield?: Move) => {
    const freeMove = hud.paperDecoy === 'active' && !cue.rescue;
    function show(paint: typeof moveKey, m: Move, label: string) {
      if (m.cooldown > 0) return paint(label, (Math.ceil(m.cooldown * 10) / 10).toFixed(1) + '秒', 'cool');
      if (!m.available) return paint(label, '未就绪', 'off');
      if (hud.ink < m.cost) return paint(label, '墨不足', 'off');
      if (m.id !== 'guard') return freeMove ? paint(label, '下招免墨', 'near') : paint(label, '墨' + Math.round(m.cost * 100) + '%', 'ready');
      if (hud.activeMoves?.guardPending) return paint(label, '接弹中', 'ready');
      if (hud.guardInRange) return paint(label, freeMove ? '免墨反弹' : hud.guardRefund ? '反弹返墨' : '可反击', 'near');
      paint(label, '等来弹', 'wait');
    }
    // 弹到身边时同一个键变成护身，按下就反弹。
    if (shield && (hud.guardInRange || hud.activeMoves?.guardPending)) show(moveKey, shield, '护身');
    else if (picked) show(moveKey, picked, picked.name.slice(-2));
    else moveKey('招式', '按指令', 'wait');
    actionWindow(move, freeMove && (hud.guardInRange || picked?.available) ? hud.paperDecoyLeft : undefined);
    const art = hud.skills?.find(s => s.next);
    skill.hidden = !art;
    if (art) skillKey(art.name, art.ready ? '就绪' : Math.ceil(art.cooldown) + '秒', art.ready ? 'ready' : 'cool');
    const rolls = hud.rollCharges ?? 0;
    rollKey('闪避', rolls ? '剩 ' + rolls + ' 次' : '恢复中', rolls ? 'ready' : 'off');
    const { action, color, link, swap, rescue } = cue;
    if (bomb.dataset.spell !== color) bomb.dataset.spell = color;
    const counter = !rescue && hud.challenge?.action === 'focus';
    if (counter) focusKey('集中', focus.classList.contains('held') ? '松开再按' : '按下反制', 'near');
    else if (hud.grazeReady) focusKey('集中', hud.focusing ? '松开再按' : '放' + GRAZE_ART[hud.weapon], 'armed');
    else focusKey('集中', hud.feathers ? '金羽 ' + hud.feathers + '/3' : '按住慢飞', 'normal');
    if (swap) {
      if (weapon.dataset.spell !== link!.color) weapon.dataset.spell = link!.color;
      weaponKey(cue.switchTo, cue.steps > 1 ? '点两次' : cue.follow, 'armed');
    } else {
      const lion=hud.nine && hud.passives?.find(p=>p.gesture==='换色');
      if (lion) weaponKey('换色',lion.timer>0?'狮招 '+Math.ceil(lion.timer)+'秒':lion.name,lion.timer>0?'normal':'ready');
      else weaponKey('换色','','normal');
    }
    if (rescue) bombKey('泼墨', cue.again ? '松开再点' : '立即自救', 'urgent');
    else if (cue.free) bombKey(action, cue.again ? '松开再点' : '不耗泼墨', 'near');
    else if (action === '泼墨中') bombKey(spellTitle(color).slice(-2), action, 'off');
    else if (action === '泼墨' && link && !swap) bombKey(cue.follow, '泼墨·1发', 'armed');
    else if (action === '泼墨') bombKey('泼墨', spellTitle(color).slice(-2) + '·' + spellAim[color], swap ? 'normal' : 'armed');
    else bombKey('泼墨', cue.name, 'off');
    actionWindow(weapon, swap ? link?.remaining : undefined);
    actionWindow(bomb, rescue ? hud.deathbomb : !swap ? link?.remaining : undefined);
  };
}

/** 左手在左下整片区域相对拖动，战机跟着手指走；其他手指各自持有一个控件。战场上的落笔由画布接管。 */
export class TouchControls {
  private readonly deck: HTMLElement;
  private readonly stick: HTMLElement;
  private readonly buttons = new Map<number, HTMLButtonElement>();
  private stickId: number | null = null;
  private originX = 0;
  private originY = 0;
  /** 手指挪一个像素，战机走多少战场单位。 */
  private rate = 3.8;
  private active = false;
  private manual = false;
  bottom = 0;

  /** joystick 为真时改回旧的浮动摇杆，只用来在真机上对比手感。 */
  constructor(private root: HTMLElement, private input: Input, private joystick = false) {
    const style = document.createElement('style');
    style.textContent = CSS;
    this.deck = document.createElement('div');
    this.deck.className = 'touch-deck';
    this.deck.hidden = true;
    this.deck.innerHTML = `
      <div class="touch-steer" aria-label="滑动飞行" data-touch="stick">
        <div class="touch-rose" aria-hidden="true"><i></i></div><span>滑动飞行</span>
      </div>
      <div class="touch-keys">${BUTTONS.map(([id, label]) =>
        `<button type="button" data-touch="${id}">${id === 'shoot' ? label : `<b>${label}</b><small></small>`}</button>`).join('')}</div>
      <button type="button" class="touch-pause" data-touch="pause" aria-label="暂停"></button>`;
    root.append(style, this.deck);
    this.stick = this.deck.querySelector('.touch-steer')!;
    this.deck.addEventListener('pointerdown', this.press);
    this.deck.addEventListener('pointermove', this.slide);
    this.deck.addEventListener('pointerup', this.release);
    this.deck.addEventListener('lostpointercapture', this.release);
    this.deck.addEventListener('pointercancel', this.release);
    this.deck.addEventListener('contextmenu', e => e.preventDefault());
    // iOS 从屏幕左缘起手会触发返回上一页，正好和左手飞行撞上。
    this.deck.addEventListener('touchstart', e => { if (e.cancelable) e.preventDefault(); }, { passive: false });
  }

  sync(playing: boolean, autoFire: boolean): boolean {
    const active = playing && this.input.device === 'touch';
    if (this.active === active && (!active || this.manual === !autoFire)) return false;
    if (!active) this.clear();
    this.active = active;
    this.manual = !autoFire;
    this.deck.hidden = !active;
    this.deck.classList.toggle('manual', this.manual);
    return true;
  }

  layout(w: number, h: number) {
    const side = (w - h * .75) / 2;
    const wings = this.active && w >= h && side >= 150;
    this.root.classList.toggle('touch-wings', wings);
    this.root.classList.toggle('manual-wing', wings && side < 193 && this.manual);
    const deckHeight = Math.min(112, Math.max(104, h * .15), h * .32);
    this.deck.style.setProperty('--deck-height', deckHeight + 'px');
    if (wings) this.deck.style.setProperty('--wing', side + 'px');
    this.bottom = this.active && !wings ? deckHeight : 0;
    const margin = this.bottom ? Math.min(122, h * .19, Math.max(68, h * .115)) : 0;
    return { bottom: this.bottom, margin };
  }

  /** 画幅定下来以后，把左手的拖动区铺满战场以外的左下角。 */
  place(play: { x: number; y: number; w: number; h: number }, h: number) {
    // 手机上约 1.6 倍跟手，小屏也能一把划过半个战场；平板屏大，倍率跟着战场宽度收一点。
    this.rate = Math.min(3.8, 900 / play.w * 2.2);
    this.deck.style.setProperty('--fly-height', (this.bottom ? h - play.y - play.h : h) + 'px');
    // 竖屏放在得分下方，横屏放在左翼顶角，都不压战场。
    if (this.bottom) {
      const column = this.root.querySelector('.stock')?.getBoundingClientRect();
      if (column?.width) this.deck.style.setProperty('--pause-left', column.left - 48 - this.deck.getBoundingClientRect().left + 'px');
    }
    this.deck.style.setProperty('--pause-top', (this.bottom ? play.y - Math.max(18, play.w * .049) - 40 : 6) - h + this.deck.offsetHeight + 'px');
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
    if (!this.joystick) {
      const dx = e.clientX - this.originX, dy = e.clientY - this.originY;
      this.originX = e.clientX; this.originY = e.clientY;
      this.input.dragTouch(dx * this.rate, dy * this.rate);
      const far = Math.max(8, Math.hypot(dx, dy));
      this.point(dx / far, dy / far);
      return;
    }
    const x = e.clientX - this.originX, y = e.clientY - this.originY;
    const dist = Math.hypot(x, y);
    // 中心附近给拇指留出微调余量；从搓招方向阈值起保持原行程和满舵速度。
    const tilt = Math.max(0, Math.min(1, (dist - 4) / 25));
    const speed = tilt < .35 ? tilt * (.5 + tilt / .7) : tilt;
    const gain = dist ? speed / dist : 0;
    this.steer(x * gain, y * gain);
    // 手指推过满舵后，反向滑动仍只需一个摇杆半径。
    if (dist > 29) {
      this.originX = e.clientX - x * 29 / dist;
      this.originY = e.clientY - y * 29 / dist;
    }
  };

  private steer(x: number, y: number) {
    this.input.steerTouch(x, y);
    this.point(x, y);
  }

  private point(x: number, y: number) {
    this.stick.style.setProperty('--dx', x * 18 + 'px');
    this.stick.style.setProperty('--dy', y * 18 + 'px');
    this.stick.classList.toggle('steering', !!(x || y));
    if (x || y) this.stick.style.setProperty('--heading', Math.atan2(y, x) + 'rad');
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
.touch-steer,.touch-keys,.touch-pause{pointer-events:auto;touch-action:none}
.touch-steer{position:absolute;left:0;bottom:0;width:35%;height:var(--fly-height);display:grid;place-content:end center;justify-items:center;gap:3px;
  padding-bottom:max(6px,calc(var(--deck-height) / 2 - 47px));box-sizing:border-box}
.touch-pause{position:absolute;left:var(--pause-left,27%);top:var(--pause-top);width:44px;height:44px;background:none;border:0}
.touch-pause::before{content:"";position:absolute;inset:7px;border:1px solid #c2ab7659;border-radius:3px;background:#0e1516a8}
.touch-pause::after{content:"";position:absolute;left:18px;top:15px;width:2px;height:14px;border-inline:3px solid var(--paper);box-sizing:content-box}
.touch-pause.held::before{background:#edcd8a}
.touch-steer span{color:#f1d198;font-size:.82em;letter-spacing:.12em;line-height:1}
.touch-rose{position:relative;width:min(68px,calc(var(--deck-height) - 26px));aspect-ratio:1;border:1px solid #dcb75e84;border-radius:50%;
 background:repeating-conic-gradient(from -2deg,#dcb75eae 0deg 4deg,transparent 4deg 45deg);display:grid;place-items:center}
.touch-rose::before{content:"";position:absolute;inset:5px;border-radius:50%;background:#112022;border:1px solid #dcb75e62}
.touch-rose i{display:grid;place-items:center;width:40%;aspect-ratio:1;border-radius:50%;border:1px solid #f8d59b;background:#922f22;box-shadow:inset 0 0 0 2px #6d231c;
  transform:translate(var(--dx,0),var(--dy,0));transition:transform .12s ease-out}
.touch-rose i::after{content:"";width:68%;height:68%;background:var(--paper);clip-path:polygon(50% 4%,65% 46%,100% 77%,56% 64%,50% 100%,44% 64%,0 77%,35% 46%)}
.touch-steer.steering .touch-rose::after{content:"";position:absolute;inset:-6px;transform:rotate(var(--heading));
  background:#ffe1a7;clip-path:polygon(90% 38%,100% 50%,90% 62%,94% 50%)}
.touch-steer.held i{transition:none;background:var(--red)}
.touch-keys{width:65%;margin-left:auto;padding:5px 7px 6px 1px;box-sizing:border-box;display:grid;gap:4px;grid-template-columns:1fr 1fr 1.15fr;grid-template-rows:1fr 1fr}
.touch-keys button{font:inherit;color:var(--paper);touch-action:none;border:1px solid #c2ab7659;border-radius:3px;
  background:linear-gradient(#c5ac7426,#a6884f0a);letter-spacing:.04em;-webkit-tap-highlight-color:transparent}
.touch-keys button[data-state=armed]{background:color-mix(in srgb,var(--spell) 20%,#0d1013);color:#fff3da;border-color:var(--spell)}
.touch-keys button[data-state]{padding:0;line-height:1.1;white-space:nowrap}
.touch-keys button[data-state] small{display:block;margin-top:2px;font-size:clamp(10px,3vw,13px);letter-spacing:0;color:#d9c9a6}
.touch-keys button[data-state=armed] small{color:var(--spell)}
.touch-keys button[data-state] small:empty{display:none}
.touch-keys [data-touch=weapon][data-state=normal] b{font-weight:inherit}
.touch-keys button[data-state=ready]{color:#ffe1a7;border-color:var(--gold2);background:linear-gradient(#a570393d,#a6884f12)}
.touch-keys button[data-state=near]{background:#155745;color:#e0fff2;border-color:#8cfad0;box-shadow:inset 0 0 9px #77f0b33b}
.touch-keys button[data-state=near] small{color:#9fffe0}
.touch-keys button[data-state=urgent],.touch-keys button[data-state=urgent].held{background:#a42719;color:var(--paper);border:2px solid #ffdf97}
.touch-keys button[data-state=urgent] small{color:#ffe0a6;font-weight:bold}
.touch-keys button:is([data-state=off],[data-state=cool]){color:#aaa897;background:#121a1d}
.touch-keys button[data-state=cool] small{font-variant-numeric:tabular-nums;color:#ffd697}
.touch-keys button[data-state].held small{color:inherit}
.touch-keys button[data-touch=roll]{border-width:2px}
.touch-keys button[data-touch=skill] b{font-size:.92em;letter-spacing:0}
.touch-keys button[hidden]{display:block;visibility:hidden}
.touch-keys button.held{color:#261208;background:#edcd8a;border-color:var(--paper)}
.touch-keys [data-touch=shoot]{display:none}
.touch-deck.manual .touch-keys{grid-template-columns:repeat(4,1fr)}
.touch-deck.manual [data-touch=shoot]{display:block;grid-row:1/3;color:var(--gold)}
.touch-deck.manual [data-touch=shoot].held{color:#261208}
.touch-wings .touch-deck{background:none;border:0;max-width:none;font-size:clamp(13px,2vw,19px)}
.touch-wings .touch-keys{width:min(320px,var(--wing));padding:4px 4px 8px;gap:3px}
.touch-wings .touch-steer{width:var(--wing)}
.touch-wings .digits{width:max-content}
.touch-wings .touch-pause{left:calc(var(--wing) - 58px)}
.touch-wings .touch-keys{background:#0e1516cd}
@media(max-width:660px){
  .touch-wings .touch-keys button[data-state] small{font-size:10px}
}
/* 四列放不下 44px 触点时，手动射击独占上排，其他按钮仍在原位。 */
.manual-wing .touch-deck.manual .touch-keys{align-self:end;grid-template-columns:repeat(3,1fr);grid-template-rows:repeat(3,44px)}
.manual-wing .touch-deck.manual [data-touch=shoot]{grid-row:1;grid-column:1/-1}
.manual-wing .host.r{padding-top:4px}
.manual-wing .host.r .hud,.manual-wing .host.r .stock{gap:2px}
.manual-wing .host.r .inkrow{flex-direction:row;justify-content:center;gap:4px}
.manual-wing .host.r .ink{height:min(20vh,84px);width:min(20vh,84px);flex:none}
.manual-wing .host.r .ink-state{display:none}
.manual-wing .host.r .charge{font-size:10px}
.manual-wing .host.r .riposte{font-size:12px;text-wrap:balance}
.manual-wing .move-feedback-card{font-size:12px;line-height:1.28}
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

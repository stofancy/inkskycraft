import type { Action, InputState, MoveId, WeaponColor } from '../types';
import { FEEL } from './feel';
import { OPS } from './ops';

const KEYMAP: Record<string, Action[]> = {
  ArrowUp: ['up'], KeyW: ['up'],
  ArrowDown: ['down'], KeyS: ['down'],
  ArrowLeft: ['left'], KeyA: ['left'],
  ArrowRight: ['right'], KeyD: ['right'],
  KeyZ: ['shoot', 'confirm'], KeyJ: ['shoot', 'confirm'], Space: ['focus', 'confirm'], Enter: ['confirm'],
  KeyX: ['bomb', 'back'], KeyK: ['bomb'],
  KeyC: ['brush'], KeyL: ['brush'],
  KeyV: ['weapon'], Tab: ['weapon'],
  KeyE: ['guard'], KeyF: ['move'], KeyU: ['move'], KeyR: ['roll'],
  KeyT: ['skill1'], KeyY: ['skill2'], KeyG: ['skill3'], KeyH: ['skill4'], KeyB: ['skill5'],
  ShiftLeft: ['roll'], ShiftRight: ['roll'],
  Escape: ['pause', 'back'], KeyP: ['pause'], Backspace: ['back'],
};

/** 只留五个操作：E 放重炮，Q 换色，其余招式键都空着。鼠标右键另在构造函数里接。 */
if (OPS.on) {
  for (const k of ['KeyK', 'KeyL', 'KeyV', 'Tab', 'KeyR', 'KeyF', 'KeyU', 'KeyT', 'KeyY', 'KeyG', 'KeyH', 'KeyB', 'KeyP']) delete KEYMAP[k];
  KEYMAP.KeyE = ['skill3'];
  KEYMAP.KeyQ = ['weapon'];
}

const DIRECT_WEAPON: Record<string, WeaponColor> = {
  Digit1: 'red', Digit2: 'blue', Digit3: 'purple',
};

type MoveShortcut = Exclude<MoveId, 'guard'>;
const DIRECT_MOVE: Record<string, MoveShortcut> = OPS.on ? {} : {
  KeyQ: 'dash', Digit4: 'cut', Digit5: 'dash', Digit6: 'assist', Digit7: 'counter',
};
interface MovePress { id?: MoveShortcut; axisX: number; axisY: number }

const ACTIONS: Action[] = [
  'up', 'down', 'left', 'right', 'shoot', 'bomb', 'brush', 'focus', 'weapon', 'move', 'guard', 'roll',
  'skill1', 'skill2', 'skill3', 'skill4', 'skill5', 'skill', 'pause', 'confirm', 'back',
];

/** 按标准手柄键位编号排列。 */
const PAD_MAP: readonly (readonly Action[])[] = [
  ['shoot', 'confirm'], ['bomb', 'back'], ['move'], ['weapon'],
  ['roll'], ['bomb'], ['focus'], ['brush'],
  ['back'], ['pause'], ['guard'], ['skill'],
  ['up'], ['down'], ['left'], ['right'],
];
const DPAD = 0xf000;
interface PadState { held: number; blocked: number; moving: boolean; centerStick: boolean; x: number; y: number; nib: Nib }

/** 弹一下右摇杆也画足这么多步，约合战场宽度的四分之一。 */
const FLICK_STEPS = 17;
/** 摇杆回中满这么多步才算收笔，来回涂划经过中心时不断笔。 */
const LIFT_STEPS = 5;

/** 右摇杆当笔。推出去落笔，回中收笔。按每秒 60 步计时，与模拟同步。 */
class Nib {
  drawing = false;
  x = 0;
  y = 0;
  private armed = false;
  private idle = 0;
  private steps = 0;

  /** 返回是否刚刚落笔。 */
  step(sx: number, sy: number, sync: boolean): boolean {
    const mag = Math.hypot(sx, sy), pushed = mag > .35;
    this.idle = pushed ? 0 : this.idle + 1;
    if (sync) { this.drawing = this.armed = false; this.x = this.y = 0; return false; }
    if (this.idle >= LIFT_STEPS) this.armed = true;
    const fresh = !this.drawing && this.armed && mag > .55;
    if (fresh) { this.drawing = true; this.armed = false; this.steps = 0; }
    if (this.drawing) this.steps++;
    if (pushed) {
      // 往正方向轻轻吸一点，拇指推歪十度也能画出平直的横笔；转圈仍然连贯。
      const angle = Math.atan2(sy, sx), a = angle - .16 * Math.sin(4 * angle);
      const k = Math.min(1, (mag - .2) / .7) ** 1.3;
      this.x = Math.cos(a) * k;
      this.y = Math.sin(a) * k;
    } else if (this.drawing && this.steps < FLICK_STEPS) {
      const m = Math.hypot(this.x, this.y) || 1;
      this.x /= m; this.y /= m;
    } else {
      this.x = this.y = 0;
      if (this.idle >= LIFT_STEPS) this.drawing = false;
    }
    return fresh;
  }
}

/** 整速飞行每步多远，拖动量按它折成方向输入。 */
const FLY_STEP = FEEL.fly / 60;

/** 十字键从反向切回时沿用仍按着的键。同帧收到两个相反方向时没有先后，保持中立。 */
function padAxis(held: number, fresh: number, last: number): number {
  if (held !== 3) return held === 1 ? -1 : held === 2 ? 1 : 0;
  return fresh === 0 ? last : fresh === 1 ? -1 : fresh === 2 ? 1 : 0;
}

/** 键盘、触屏和手柄统一输入，含方向冲突处理、120ms 输入缓冲与武器、招式直选。 */
export class Input implements InputState {
  private keys = new Set<string>();
  private cur = new Set<Action>();
  private prev = new Set<Action>();
  /** 两次 poll 之间按下又松开的键也要记一次 pressed。 */
  private tapped = new Set<Action>();
  private pressedNow = new Set<Action>();
  /** 最近按下时间戳（performance.now() ms），支撑输入缓冲。 */
  private pressedAt = new Map<Action, number>();
  /** 1/2/3 直选武器边沿触发。 */
  private queuedWeapon: WeaponColor | null = null;
  private directWeapon: WeaponColor | null = null;
  private queuedMove?: MovePress;
  private directMove?: MovePress;
  resetSerial = 0;
  axisX = 0;
  axisY = 0;
  device: InputState['device'] = 'keyboard';
  private touchHeld = new Set<Action>();
  private touchTaps = new Set<Action>();
  private touchMove?: MovePress;
  private touchX = 0;
  private touchY = 0;
  /** 手指拖过、战机还没追上的距离，战场单位。 */
  private dragX = 0;
  private dragY = 0;
  private readonly glance = { axisX: 0, axisY: 0 };
  private dragHeading = { x: 0, y: 0, age: Infinity };
  pen: { x: number; y: number } | undefined;
  private pads: (PadState | undefined)[] = [];
  private refocusing = false;
  private padDenied = false;
  /** 任意按键的首次回调（用于解锁音频）。 */
  onFirstGesture: (() => void) | null = null;

  constructor(private readonly target: Window = window) {
    if (target.navigator?.maxTouchPoints && target.matchMedia('(pointer: coarse)').matches) this.device = 'touch';
    target.addEventListener('keydown', (e) => {
      // 忽略浏览器快捷键组合（Ctrl/Alt/Meta），避免阻断刷新/截图等系统操作
      if (e.ctrlKey || e.altKey || e.metaKey) return;
      const acts = KEYMAP[e.code];
      const dw = DIRECT_WEAPON[e.code];
      const move = DIRECT_MOVE[e.code];
      if (acts || dw || move) e.preventDefault();
      if (e.repeat) return;
      if (acts || dw || move) this.use('keyboard');
      if (dw) this.queuedWeapon = dw;
      // 直选和出招键共用一次 move 边沿。记下按键当时的方向，快速松开也不会变成向前冲。
      if (move) this.tapped.add('move');
      if (move || (acts?.includes('move') && !this.queuedMove)) {
        this.queuedMove = { id: move, axisX: 0, axisY: 0 };
        this.readKeyboard(this.queuedMove);
      }
      if (acts) {
        this.keys.add(e.code);
        for (const a of acts) this.tapped.add(a);
      }
      this.gesture();
    });
    target.addEventListener('keyup', (e) => this.keys.delete(e.code));
    const release = () => {
      this.keys.clear();
      this.tapped.clear();
      this.cur.clear();
      this.prev.clear();
      this.pressedNow.clear();
      this.pressedAt.clear();
      this.queuedWeapon = this.directWeapon = null;
      this.queuedMove = this.directMove = undefined;
      this.axisX = this.axisY = 0;
      this.clearTouch();
      this.refocusing = true;
    };
    target.addEventListener('blur', release);
    target.addEventListener('pagehide', release);
    target.document.addEventListener('visibilitychange', () => { if (target.document.hidden) release(); });
    target.addEventListener('pointerdown', e => {
      if (e.pointerType === 'touch') this.use('touch');
      this.gesture();
    });
    if (OPS.on) {
      // 左键按着时，右键不会另发 pointerdown，mousedown 照发。
      target.addEventListener('mousedown', e => {
        if (e.button !== 2) return;
        this.use('keyboard');
        this.tapped.add('bomb');
      });
      target.addEventListener('contextmenu', e => e.preventDefault());
    }
  }

  private use(device: InputState['device']) {
    if (device !== this.device) {
      this.device = device;
      this.resetSerial++; // 换设备时，上一套方向序列不能参与新设备的出招。
    }
  }

  private gamepads() {
    if (this.padDenied) return;
    try { return this.target.navigator.getGamepads?.(); }
    catch (error) {
      // 嵌入页可能禁止 Gamepad API。仍需让键盘和触控逐帧更新。
      if ((error as DOMException)?.name !== 'SecurityError') throw error;
      this.padDenied = true;
    }
  }

  steerTouch(x: number, y: number) {
    this.touchX = x; this.touchY = y;
  }

  /** 相对拖动：手指挪多少，战机就跟多少，停手即停。 */
  dragTouch(dx: number, dy: number) {
    this.dragX += dx; this.dragY += dy;
    // 追不上的部分丢掉，免得手指停了战机还在滑。
    const late = Math.hypot(this.dragX, this.dragY) / FEEL.dragDebt;
    if (late > 1) { this.dragX /= late; this.dragY /= late; }
    const h = this.dragHeading, keep = h.age > 15 ? 0 : .75;
    h.x = h.x * keep + dx; h.y = h.y * keep + dy; h.age = 0;
  }

  get heading() { return this.device === 'touch' && this.dragHeading.age <= 15 ? this.dragHeading : undefined; }

  touchButton(action: Action, held: boolean, cancel = false) {
    if (held) {
      this.touchHeld.add(action);
      this.touchTaps.add(action);
      const from = this.heading;
      if (action === 'move') this.touchMove = { axisX: from?.x ?? this.touchX, axisY: from?.y ?? this.touchY };
    } else {
      this.touchHeld.delete(action);
      if (cancel) { this.touchTaps.delete(action); this.consume(action); }
    }
  }

  clearTouch() {
    for (const a of this.touchHeld) { this.cur.delete(a); this.consume(a); }
    this.touchHeld.clear();
    this.touchTaps.clear();
    if (this.touchX || this.touchY || this.dragX || this.dragY) this.axisX = this.axisY = 0;
    this.steerTouch(0, 0);
    this.dragX = this.dragY = 0;
    this.dragHeading.age = Infinity;
    this.resetSerial++;
  }

  private gesture(): void {
    if (this.onFirstGesture) {
      const f = this.onFirstGesture;
      this.onFirstGesture = null;
      f();
    }
  }

  private readKeyboard(axes: { axisX: number; axisY: number }, held?: Set<Action>): void {
    // Set 保持按下顺序。松开第三个方向键后还原前一个键，兼容 A、D 与方向键混用。
    axes.axisX = axes.axisY = 0;
    for (const k of this.keys) {
      for (const a of KEYMAP[k]) {
        held?.add(a);
        if (a === 'left') axes.axisX = -1;
        else if (a === 'right') axes.axisX = 1;
        else if (a === 'up') axes.axisY = -1;
        else if (a === 'down') axes.axisY = 1;
      }
    }
  }

  /** 只看此刻的方向，不动按下沿、拖动余量和手柄状态。规则与 poll 相同。 */
  steer(out: { x: number; y: number }): void {
    this.readKeyboard(this.glance);
    let x = this.glance.axisX, y = this.glance.axisY;
    if (this.touchX || this.touchY) { x = this.touchX; y = this.touchY; }
    const drag = Math.hypot(this.dragX, this.dragY);
    if (drag) {
      const k = Math.min(1, FEEL.drag / drag) / FLY_STEP;
      out.x = this.dragX * k; out.y = this.dragY * k;
      return;
    }
    if (!x && !y && this.device === 'gamepad') {
      // 十字键沿用上次读到的，摇杆重新读一遍。
      x = this.axisX; y = this.axisY;
      const pads = this.pads.some(p => p?.moving) ? this.gamepads() : undefined;
      if (pads) for (let i = 0; i < pads.length; i++) {
        const gp = pads[i];
        if (!gp?.connected || !this.pads[i]?.moving) continue;
        const sx = gp.axes[0] ?? 0, sy = gp.axes[1] ?? 0, mag = Math.hypot(sx, sy), k = mag > .22 ? Math.min(1, (mag - .22) / .7) / mag : 0;
        x = sx * k; y = sy * k;
      }
    }
    const m = Math.max(1, Math.hypot(x, y));
    out.x = x / m; out.y = y / m;
  }

  poll(): void {
    const tmp = this.prev;
    this.prev = this.cur;
    this.cur = tmp;
    this.cur.clear();
    this.readKeyboard(this, this.cur);
    let ax = this.axisX, ay = this.axisY;

    if (this.touchX || this.touchY) { ax = this.touchX; ay = this.touchY; }
    this.dragHeading.age++;
    const drag = Math.hypot(this.dragX, this.dragY);
    if (drag) {
      const step = Math.min(1, FEEL.drag / drag);
      ax = this.dragX * step / FLY_STEP; ay = this.dragY * step / FLY_STEP;
      this.dragX *= 1 - step; this.dragY *= 1 - step;
    }
    for (const a of this.touchHeld) this.cur.add(a);
    for (const a of this.touchTaps) this.tapped.add(a);
    // 双指同时松开时仍按点招式那一刻的摇杆方向出手。触控被取消时没有 tap。
    this.directMove = this.queuedMove ?? (this.touchTaps.has('move') ? this.touchMove : undefined);
    this.queuedMove = this.touchMove = undefined;
    this.touchTaps.clear();

    let nib: Nib | undefined;
    const pads = this.gamepads();
    if (pads) {
      const sync = this.refocusing;
      if (sync && !this.target.document.hidden && this.target.document.hasFocus()) this.refocusing = false;
      const steering = !!(ax || ay);
      this.pads.length = pads.length;
      for (let pi = 0; pi < pads.length; pi++) {
        const gp = pads[pi];
        if (!gp || !gp.connected) { this.pads[pi] = undefined; continue; }
        const state = this.pads[pi] ??= { held: 0, blocked: 0, moving: false, centerStick: false, x: 0, y: 0, nib: new Nib() };
        let held = 0;
        const btns = gp.buttons;
        for (let mi = 0; mi < PAD_MAP.length; mi++) {
          const btn = btns[mi];
          if (btn && (btn.pressed || btn.value > 0.4)) held |= 1 << mi;
        }
        // 失焦期间按下的键，回到前台后必须松开才能再次触发。其他键仍可用。
        if (sync) state.blocked = held;
        if (steering) state.blocked |= held & DPAD;
        state.blocked &= held;
        held &= ~state.blocked;
        const added = held & ~state.held;
        let fresh = !!added;
        state.x = padAxis(held >> 14 & 3, added >> 14 & 3, state.x);
        state.y = padAxis(held >> 12 & 3, added >> 12 & 3, state.y);
        state.held = held;
        for (let mi = 0; mi < PAD_MAP.length; mi++) if (held & (1 << mi)) {
          for (const a of PAD_MAP[mi]) this.cur.add(a);
        }

        const sx = gp.axes[0] ?? 0, sy = gp.axes[1] ?? 0;
        const mag = Math.hypot(sx, sy);
        // 先回中再接管。十字键、键盘和触屏给出的明确方向优先于摇杆残偏。
        if (mag <= .3) state.centerStick = false;
        else if (sync || steering || (held & DPAD)) state.centerStick = true;
        const moving = !sync && !steering && !(held & DPAD) && !state.centerStick && mag > (state.moving ? .22 : .3);
        if (moving) {
          if (!state.moving) fresh = true;
          const k = Math.min(1, (mag - 0.22) / 0.7) / mag;
          ax = sx * k;
          ay = sy * k;
          if (sx < -0.5) this.cur.add('left');
          if (sx > 0.5) this.cur.add('right');
          if (sy < -0.5) this.cur.add('up');
          if (sy > 0.5) this.cur.add('down');
        } else {
          if (held & 0xc000) ax = state.x;
          if (held & 0x3000) ay = state.y;
        }
        state.moving = moving;
        // 只有一根摇杆的手柄没有第三、四轴，按住 RT 时沿用左摇杆运笔。
        if (gp.mapping === 'standard' && gp.axes.length >= 4) {
          if (state.nib.step(gp.axes[2], gp.axes[3], sync)) fresh = true;
          if (state.nib.drawing) this.cur.add('brush');
          if (!nib || fresh || state.nib.drawing) nib = state.nib;
        }
        if (fresh) { this.use('gamepad'); this.gesture(); }
      }
    }
    this.pen = this.device === 'gamepad' ? nib : undefined;
    const m2 = ax * ax + ay * ay;
    if (m2 > 1 && !drag) { const inv = 1 / Math.sqrt(m2); ax *= inv; ay *= inv; }
    this.axisX = ax;
    this.axisY = ay;

    this.directWeapon = this.queuedWeapon;
    this.queuedWeapon = null;

    const now = performance.now();
    this.pressedNow.clear();
    for (let i = 0; i < ACTIONS.length; i++) {
      const a = ACTIONS[i];
      if ((this.cur.has(a) && !this.prev.has(a)) || this.tapped.has(a)) {
        this.pressedNow.add(a);
        this.pressedAt.set(a, now);
      }
    }
    for (const a of this.tapped) this.cur.add(a);
    this.tapped.clear();
  }

  down(a: Action): boolean { return this.cur.has(a); }
  pressed(a: Action): boolean { return this.pressedNow.has(a); }

  /** 输入缓冲：最近 windowMs 毫秒内是否按下过动作 a（默认 120ms）。 */
  buffered(a: Action, windowMs = 120): boolean {
    if (this.pressedNow.has(a)) return true;
    const t = this.pressedAt.get(a);
    return t !== undefined && performance.now() - t <= windowMs;
  }

  /** 消费掉当前帧 pressed 与缓冲记录。 */
  consume(a: Action): void {
    this.pressedNow.delete(a);
    this.pressedAt.delete(a);
  }

  /** 本帧是否按下了 1/2/3 直选武器键。 */
  weaponPick(): WeaponColor | null {
    return this.directWeapon;
  }

  movePick(): MovePress | undefined {
    return this.directMove;
  }
}

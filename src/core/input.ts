import type { Action, InputState, MoveId, WeaponColor } from '../types';

const KEYMAP: Record<string, Action[]> = {
  ArrowUp: ['up'], KeyW: ['up'],
  ArrowDown: ['down'], KeyS: ['down'],
  ArrowLeft: ['left'], KeyA: ['left'],
  ArrowRight: ['right'], KeyD: ['right'],
  KeyZ: ['shoot', 'confirm'], KeyJ: ['shoot', 'confirm'], Space: ['shoot', 'confirm'], Enter: ['confirm'],
  KeyX: ['bomb', 'back'], KeyK: ['bomb'],
  KeyC: ['brush'], KeyL: ['brush'],
  KeyV: ['weapon'], Tab: ['weapon'],
  KeyE: ['guard'], KeyF: ['move'], KeyU: ['move'],
  ShiftLeft: ['focus'], ShiftRight: ['focus'],
  Escape: ['pause', 'back'], KeyP: ['pause'], Backspace: ['back'],
};

const DIRECT_WEAPON: Record<string, WeaponColor> = {
  Digit1: 'red', Digit2: 'blue', Digit3: 'purple',
};

type MoveShortcut = Exclude<MoveId, 'guard'>;
const DIRECT_MOVE: Record<string, MoveShortcut> = {
  KeyQ: 'dash', Digit4: 'cut', Digit5: 'dash', Digit6: 'assist', Digit7: 'counter',
};
interface MovePress { id?: MoveShortcut; axisX: number; axisY: number }

const ACTIONS: Action[] = ['up', 'down', 'left', 'right', 'shoot', 'bomb', 'brush', 'focus', 'weapon', 'move', 'guard', 'pause', 'confirm', 'back'];

/** 按标准手柄键位编号排列。 */
const PAD_MAP: readonly (readonly Action[])[] = [
  ['shoot', 'confirm'], ['bomb', 'back'], ['brush'], ['weapon'],
  ['focus'], ['brush'], ['focus'], ['brush'],
  ['back'], ['pause'], ['guard'], ['move'],
  ['up'], ['down'], ['left'], ['right'],
];
const DPAD = 0xf000;
interface PadState { held: number; blocked: number; moving: boolean; centerStick: boolean }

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
  /** Last-Input-Priority SOCD：后按的对向方向优先，松开回退到仍按住的原方向。 */
  private lastH: -1 | 1 = 1;
  private lastV: -1 | 1 = 1;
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
        this.readKeyboard(new Set(), this.queuedMove);
      }
      if (acts) {
        this.keys.add(e.code);
        for (let i = 0; i < acts.length; i++) {
          const a = acts[i];
          this.tapped.add(a);
          if (a === 'left') this.lastH = -1;
          else if (a === 'right') this.lastH = 1;
          else if (a === 'up') this.lastV = -1;
          else if (a === 'down') this.lastV = 1;
        }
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

  touchButton(action: Action, held: boolean, cancel = false) {
    if (held) {
      this.touchHeld.add(action);
      this.touchTaps.add(action);
      if (action === 'move') this.touchMove = { axisX: this.touchX, axisY: this.touchY };
    } else {
      this.touchHeld.delete(action);
      if (cancel) { this.touchTaps.delete(action); this.consume(action); }
    }
  }

  clearTouch() {
    for (const a of this.touchHeld) { this.cur.delete(a); this.consume(a); }
    this.touchHeld.clear();
    this.touchTaps.clear();
    if (this.touchX || this.touchY) this.axisX = this.axisY = 0;
    this.steerTouch(0, 0);
    this.resetSerial++;
  }

  private gesture(): void {
    if (this.onFirstGesture) {
      const f = this.onFirstGesture;
      this.onFirstGesture = null;
      f();
    }
  }

  private readKeyboard(held: Set<Action>, axes: { axisX: number; axisY: number }): void {
    for (const k of this.keys) {
      const acts = KEYMAP[k];
      if (acts) for (let i = 0; i < acts.length; i++) held.add(acts[i]);
    }
    // Last-Input-Priority SOCD：同时按住左右/上下时取后按方向，彻底消除急停锁死
    const L = held.has('left'), R = held.has('right');
    const U = held.has('up'), D = held.has('down');
    axes.axisX = L && R ? this.lastH : R ? 1 : L ? -1 : 0;
    axes.axisY = U && D ? this.lastV : D ? 1 : U ? -1 : 0;
  }

  poll(): void {
    const tmp = this.prev;
    this.prev = this.cur;
    this.cur = tmp;
    this.cur.clear();
    this.readKeyboard(this.cur, this);
    let ax = this.axisX, ay = this.axisY;

    if (this.touchX || this.touchY) { ax = this.touchX; ay = this.touchY; }
    for (const a of this.touchHeld) this.cur.add(a);
    for (const a of this.touchTaps) this.tapped.add(a);
    // 双指同时松开时仍按点招式那一刻的摇杆方向出手。触控被取消时没有 tap。
    this.directMove = this.queuedMove ?? (this.touchTaps.has('move') ? this.touchMove : undefined);
    this.queuedMove = this.touchMove = undefined;
    this.touchTaps.clear();

    const pads = this.gamepads();
    if (pads) {
      const sync = this.refocusing;
      if (sync && !this.target.document.hidden && this.target.document.hasFocus()) this.refocusing = false;
      const steering = !!(ax || ay);
      this.pads.length = pads.length;
      for (let pi = 0; pi < pads.length; pi++) {
        const gp = pads[pi];
        if (!gp || !gp.connected) { this.pads[pi] = undefined; continue; }
        const state = this.pads[pi] ??= { held: 0, blocked: 0, moving: false, centerStick: false };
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
        let fresh = !!(held & ~state.held);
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
          if (held & (1 << 14)) ax = -1;
          if (held & (1 << 15)) ax = 1;
          if (held & (1 << 12)) ay = -1;
          if (held & (1 << 13)) ay = 1;
        }
        state.moving = moving;
        if (fresh) { this.use('gamepad'); this.gesture(); }
      }
    }
    const m = Math.hypot(ax, ay);
    if (m > 1) { ax /= m; ay /= m; }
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

import type { Action, InputState, WeaponColor } from '../types';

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

const ACTIONS: Action[] = ['up', 'down', 'left', 'right', 'shoot', 'bomb', 'brush', 'focus', 'weapon', 'move', 'guard', 'pause', 'confirm', 'back'];

/** 外提手柄映射表，消除每帧数组分配。 */
const PAD_MAP: readonly (readonly [number, readonly Action[]])[] = [
  [0, ['shoot', 'confirm']], [1, ['bomb', 'back']], [2, ['brush']], [3, ['weapon']],
  [7, ['brush']], [6, ['focus']], [4, ['focus']], [5, ['brush']],
  [9, ['pause']], [8, ['back']], [10, ['guard']], [11, ['move']],
  [12, ['up']], [13, ['down']], [14, ['left']], [15, ['right']],
];

/** 键盘 + 手柄统一输入：含 Last-Input-Priority SOCD、120ms 输入缓冲与 1/2/3 直选武器。 */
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
  resetSerial = 0;
  axisX = 0;
  axisY = 0;
  device: InputState['device'] = 'keyboard';
  private touchHeld = new Set<Action>();
  private touchTaps = new Set<Action>();
  private touchX = 0;
  private touchY = 0;
  /** 任意按键的首次回调（用于解锁音频）。 */
  onFirstGesture: (() => void) | null = null;

  constructor(target: Window = window) {
    if (target.navigator?.maxTouchPoints && target.matchMedia('(pointer: coarse)').matches) this.device = 'touch';
    target.addEventListener('keydown', (e) => {
      // 忽略浏览器快捷键组合（Ctrl/Alt/Meta），避免阻断刷新/截图等系统操作
      if (e.ctrlKey || e.altKey || e.metaKey) return;
      const acts = KEYMAP[e.code];
      const dw = DIRECT_WEAPON[e.code];
      if (acts || dw) e.preventDefault();
      if (e.repeat) return;
      if (dw) {
        this.queuedWeapon = dw;
        this.device = 'keyboard';
        this.gesture();
        return;
      }
      this.keys.add(e.code);
      if (acts) {
        for (let i = 0; i < acts.length; i++) {
          const a = acts[i];
          this.tapped.add(a);
          if (a === 'left') this.lastH = -1;
          else if (a === 'right') this.lastH = 1;
          else if (a === 'up') this.lastV = -1;
          else if (a === 'down') this.lastV = 1;
        }
      }
      this.device = 'keyboard';
      this.gesture();
    });
    target.addEventListener('keyup', (e) => this.keys.delete(e.code));
    target.addEventListener('blur', () => {
      this.keys.clear();
      this.tapped.clear();
      this.pressedAt.clear();
      this.queuedWeapon = null;
      this.resetSerial++;
    });
    target.addEventListener('pointerdown', e => {
      if (e.pointerType === 'touch') this.device = 'touch';
      this.gesture();
    });
  }

  steerTouch(x: number, y: number) {
    this.touchX = x; this.touchY = y;
  }

  touchButton(action: Action, held: boolean, cancel = false) {
    if (held) {
      this.touchHeld.add(action);
      this.touchTaps.add(action);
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

  poll(): void {
    const tmp = this.prev;
    this.prev = this.cur;
    this.cur = tmp;
    this.cur.clear();
    for (const k of this.keys) {
      const acts = KEYMAP[k];
      if (acts) for (let i = 0; i < acts.length; i++) this.cur.add(acts[i]);
    }
    // Last-Input-Priority SOCD：同时按住左右/上下时取后按方向，彻底消除急停锁死
    const L = this.cur.has('left'), R = this.cur.has('right');
    const U = this.cur.has('up'), D = this.cur.has('down');
    let ax = L && R ? this.lastH : R ? 1 : L ? -1 : 0;
    let ay = U && D ? this.lastV : D ? 1 : U ? -1 : 0;

    if (this.touchX || this.touchY) { ax = this.touchX; ay = this.touchY; }
    for (const a of this.touchHeld) this.cur.add(a);
    for (const a of this.touchTaps) this.tapped.add(a);
    this.touchTaps.clear();

    const pads = navigator.getGamepads ? navigator.getGamepads() : null;
    if (pads) {
      for (let pi = 0; pi < pads.length; pi++) {
        const gp = pads[pi];
        if (!gp || !gp.connected) continue;
        let any = false;
        const btns = gp.buttons;
        for (let mi = 0; mi < PAD_MAP.length; mi++) {
          const [idx, acts] = PAD_MAP[mi];
          const btn = btns[idx];
          if (btn && (btn.pressed || btn.value > 0.4)) {
            any = true;
            for (let ai = 0; ai < acts.length; ai++) this.cur.add(acts[ai]);
          }
        }
        const sx = gp.axes[0] ?? 0, sy = gp.axes[1] ?? 0;
        const mag = Math.hypot(sx, sy);
        if (mag > 0.22) {
          any = true;
          const k = Math.min(1, (mag - 0.22) / 0.7) / mag;
          ax = sx * k;
          ay = sy * k;
          if (sx < -0.5) this.cur.add('left');
          if (sx > 0.5) this.cur.add('right');
          if (sy < -0.5) this.cur.add('up');
          if (sy > 0.5) this.cur.add('down');
        } else {
          if (btns[14]?.pressed) ax = -1;
          if (btns[15]?.pressed) ax = 1;
          if (btns[12]?.pressed) ay = -1;
          if (btns[13]?.pressed) ay = 1;
        }
        if (any) { this.device = 'gamepad'; this.gesture(); }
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
}

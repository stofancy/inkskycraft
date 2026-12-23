// 键盘 + 鼠标 + 手柄统一输入：Last-Input-Priority SOCD、忽略 Ctrl/Alt/Meta 组合键、120ms 输入缓冲、零分配手柄映射与光标脏检查。
import type { Action, InputState } from '../types';

const KEYMAP: Record<string, Action[]> = {
  ArrowUp: ['up'], KeyW: ['up'],
  ArrowDown: ['down'], KeyS: ['down'],
  ArrowLeft: ['left'], KeyA: ['left'],
  ArrowRight: ['right'], KeyD: ['right'],
  Digit1: ['skill1'], Digit2: ['skill2'], Digit3: ['skill3'], Digit4: ['skill4'], Digit5: ['skill5'],
  KeyQ: ['companionQ'], KeyE: ['companionE'], KeyR: ['companionR'],
  Space: ['brush'], KeyF: ['bomb'], Enter: ['confirm'],
  ShiftLeft: ['roll'], ShiftRight: ['roll'],
  Escape: ['pause', 'back'], Backspace: ['back'],
};

const PAD_MAP: readonly [number, readonly Action[]][] = [
  [0, ['shoot', 'confirm']], [1, ['bomb', 'back']], [2, ['brush']], [3, ['weapon']],
  [7, ['brush']], [6, ['focus']], [4, ['focus']], [5, ['brush']],
  [9, ['pause']], [8, ['back']], [11, ['move']],
  [12, ['up']], [13, ['down']], [14, ['left']], [15, ['right']],
];

const ACTIONS: Action[] = [
  'up', 'down', 'left', 'right', 'shoot', 'bomb', 'brush', 'focus', 'weapon', 'move',
  'skill1', 'skill2', 'skill3', 'skill4', 'skill5', 'companionQ', 'companionE', 'companionR', 'roll',
  'pause', 'confirm', 'back',
];

export class Input implements InputState {
  onKey: ((code: string) => void) | null = null;
  private brushBlocked = false;
  private cursor: HTMLDivElement | null = null;
  private cursorPosition = { x: 0, y: 0 };
  private lastPenVisible: boolean | null = null;
  private lastPenX = NaN;
  private lastPenY = NaN;
  private lastPenColor = '';
  setCursorColor(color: string): void {
    if (this.lastPenColor !== color && this.cursor) {
      this.lastPenColor = color;
      this.cursor.style.setProperty('--pen-color', color);
    }
  }
  blockBrushUntilRelease(): void { this.brushBlocked = true; this.pointerSamples.length = 0; this.consume('brush'); }
  private keys = new Set<string>();
  private cur = new Set<Action>();
  private prev = new Set<Action>();
  private tapped = new Set<Action>();
  private pressedNow = new Set<Action>();
  private pressedAt = new Map<Action, number>();
  private lastX: -1 | 1 = 1;
  private lastY: -1 | 1 = 1;
  resetSerial = 0;
  /** 所有键盘/鼠标按下次数；自动重复和长按不累计。 */
  pressSerial = 0;
  pointer = { x: 450, y: 600, inside: false };
  pointerSamples: number[] = [];
  private mouse = new Set<Action>();
  private refreshSurface: (() => void) | null = null;
  axisX = 0;
  axisY = 0;
  device: 'keyboard' | 'gamepad' = 'keyboard';
  /** 任意按键的首次回调（用于解锁音频）。 */
  onFirstGesture: (() => void) | null = null;

  constructor(target: Window = window) {
    target.addEventListener('keydown', (e) => {
      // 忽略带系统修饰键的组合键（防止吞掉 Ctrl+R / Cmd+R 刷新或浏览器快捷键）
      if (e.ctrlKey || e.altKey || e.metaKey) return;
      const acts = KEYMAP[e.code];
      if (acts) e.preventDefault();
      if (e.repeat) return;
      if (this.keys.has(e.code)) return;
      this.pressSerial++;
      this.keys.add(e.code);
      if (acts) {
        for (let i = 0; i < acts.length; i++) {
          const a = acts[i];
          if (a === 'left') this.lastX = -1;
          else if (a === 'right') this.lastX = 1;
          else if (a === 'up') this.lastY = -1;
          else if (a === 'down') this.lastY = 1;
          this.tapped.add(a);
        }
      }
      if (e.code === 'Space') {
        this.pointerSamples.length = 0;
        if (this.pointer.inside) this.pointerSamples.push(this.pointer.x, this.pointer.y);
      }
      this.onKey?.(e.code);
      this.device = 'keyboard';
      this.gesture();
    });
    target.addEventListener('keyup', (e) => this.keys.delete(e.code));
    target.addEventListener('blur', () => {
      this.keys.clear(); this.tapped.clear(); this.mouse.clear(); this.pressedAt.clear();
      this.pointerSamples.length = 0; this.pointer.inside = false; this.resetSerial++;
    });
    target.addEventListener('pointerdown', () => this.gesture());
    target.addEventListener('mousedown', () => { this.pressSerial++; });
  }

  /** Canvas 的 CSS 战场矩形同时供渲染和鼠标定位使用。 */
  bindCanvas(canvas: HTMLCanvasElement, rect: () => { x: number; y: number; w: number; h: number }, playing: () => boolean): void {
    const pen = document.createElement('div');
    pen.className = 'pen-cursor';
    pen.innerHTML = '<svg viewBox="0 0 36 36"><path d="M3 33 L10 12 L25 3 L33 11 L24 26 Z" fill="var(--pen-color)" stroke="#111" stroke-width="5" stroke-linejoin="round"/><path d="M3 33 L10 12 L25 3 L33 11 L24 26 Z" fill="var(--pen-color)" stroke="white" stroke-width="2" stroke-linejoin="round"/><path d="M3 33 L18 18 M10 12 L24 26" stroke="#111" stroke-width="2"/><circle cx="18" cy="18" r="2" fill="white"/></svg>';
    Object.assign(pen.style, { position: 'fixed', width: '36px', height: '36px', pointerEvents: 'none', zIndex: '45', filter: 'drop-shadow(0 0 5px var(--pen-color))' });
    document.body.appendChild(pen);
    this.cursor = pen;
    this.refreshSurface = () => {
      if (!playing()) { this.mouse.clear(); this.pointer.inside = false; }
      const vis = this.pointer.inside;
      if (vis !== this.lastPenVisible) {
        this.lastPenVisible = vis;
        canvas.style.cursor = vis ? 'none' : 'auto';
        pen.hidden = !vis;
      }
      if (vis) {
        const px = this.cursorPosition.x - 3, py = this.cursorPosition.y - 33;
        if (px !== this.lastPenX) { this.lastPenX = px; pen.style.left = px + 'px'; }
        if (py !== this.lastPenY) { this.lastPenY = py; pen.style.top = py + 'px'; }
      }
    };
    const locate = (e: MouseEvent) => {
      this.cursorPosition.x = e.clientX;
      this.cursorPosition.y = e.clientY;
      const r = rect(), x = ((e.clientX - r.x) * 900) / r.w, y = ((e.clientY - r.y) * 1200) / r.h;
      this.pointer.x = x < 0 ? 0 : x > 900 ? 900 : x;
      this.pointer.y = y < 0 ? 0 : y > 1200 ? 1200 : y;
      const inside = playing() && x >= 0 && x <= 900 && y >= 0 && y <= 1200;
      this.pointer.inside = inside;
      if (inside !== this.lastPenVisible) {
        this.lastPenVisible = inside;
        canvas.style.cursor = inside ? 'none' : 'auto';
        pen.hidden = !inside;
      }
    };
    const locateButton = (e: MouseEvent) => {
      if (!this.pointer.inside || Math.floor(this.cursorPosition.x) !== e.clientX || Math.floor(this.cursorPosition.y) !== e.clientY) locate(e);
    };
    window.addEventListener('pointermove', (e) => {
      const wasInside = this.pointer.inside, wasBrush = this.mouse.has('brush');
      locate(e);
      if (playing()) {
        if (e.buttons & 1) this.mouse.add('shoot'); else this.mouse.delete('shoot');
        if (e.buttons & 2) this.mouse.add('brush'); else this.mouse.delete('brush');
      }
      const held = this.mouse.has('brush') || this.keys.has('Space');
      if (!this.brushBlocked && this.pointer.inside && held) {
        if (!wasInside || (!wasBrush && this.mouse.has('brush'))) { this.pointerSamples.length = 0; this.tapped.add('brush'); }
        this.pointerSamples.push(this.pointer.x, this.pointer.y);
      }
    });
    canvas.addEventListener('mousedown', (e) => {
      locateButton(e); if (!this.pointer.inside) return;
      const action = e.button === 0 ? 'shoot' : e.button === 2 ? 'brush' : e.button === 1 ? 'weapon' : null;
      if (!action) return;
      e.preventDefault(); this.device = 'keyboard'; this.gesture(); this.tapped.add(action);
      if (action !== 'weapon') this.mouse.add(action);
      if (action === 'brush') { this.pointerSamples.length = 0; this.pointerSamples.push(this.pointer.x, this.pointer.y); }
    });
    window.addEventListener('mouseup', (e) => { locateButton(e); this.mouse.delete(e.button === 0 ? 'shoot' : e.button === 2 ? 'brush' : 'weapon'); });
    window.addEventListener('pointerout', (e) => { if (!e.relatedTarget) { this.mouse.clear(); this.pointer.inside = false; if (this.lastPenVisible !== false) { this.lastPenVisible = false; canvas.style.cursor = 'auto'; pen.hidden = true; } } });
    canvas.addEventListener('contextmenu', (e) => e.preventDefault());
  }

  private gesture(): void {
    if (this.onFirstGesture) {
      const f = this.onFirstGesture;
      this.onFirstGesture = null;
      f();
    }
  }

  refreshPointer(): void { this.refreshSurface?.(); }

  poll(): void {
    this.refreshPointer();
    const tmp = this.prev;
    this.prev = this.cur;
    this.cur = tmp;
    this.cur.clear();
    for (const k of this.keys) {
      const acts = KEYMAP[k];
      if (acts) for (let i = 0; i < acts.length; i++) this.cur.add(acts[i]);
    }
    for (const a of this.mouse) this.cur.add(a);
    if (this.brushBlocked) {
      if (!this.keys.has('Space') && !this.mouse.has('brush')) this.brushBlocked = false;
      this.cur.delete('brush');
      this.tapped.delete('brush');
    }
    // Last-Input-Priority SOCD：对向同时按下不抵消归零，优先采用最后按下的方向
    const hasL = this.cur.has('left'), hasR = this.cur.has('right');
    const hasU = this.cur.has('up'), hasD = this.cur.has('down');
    let ax = hasL && hasR ? this.lastX : hasR ? 1 : hasL ? -1 : 0;
    let ay = hasU && hasD ? this.lastY : hasD ? 1 : hasU ? -1 : 0;

    const pads = navigator.getGamepads ? navigator.getGamepads() : [];
    for (let pi = 0; pi < pads.length; pi++) {
      const gp = pads[pi];
      if (!gp || !gp.connected) continue;
      const btns = gp.buttons;
      let any = false;
      for (let mi = 0; mi < PAD_MAP.length; mi++) {
        const [idx, acts] = PAD_MAP[mi];
        const btn = btns[idx];
        if (btn && (btn.pressed || btn.value > 0.4)) {
          any = true;
          for (let j = 0; j < acts.length; j++) this.cur.add(acts[j]);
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
        if (btns[14]?.pressed || (btns[14]?.value ?? 0) > 0.4) ax = -1;
        if (btns[15]?.pressed || (btns[15]?.value ?? 0) > 0.4) ax = 1;
        if (btns[12]?.pressed || (btns[12]?.value ?? 0) > 0.4) ay = -1;
        if (btns[13]?.pressed || (btns[13]?.value ?? 0) > 0.4) ay = 1;
      }
      if (any) { this.device = 'gamepad'; this.gesture(); }
    }
    const m2 = ax * ax + ay * ay;
    if (m2 > 1) { const inv = 1 / Math.sqrt(m2); ax *= inv; ay *= inv; }
    this.axisX = ax;
    this.axisY = ay;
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
    if (this.cur.has('brush')) { this.cur.delete('shoot'); this.pressedNow.delete('shoot'); }
  }

  down(a: Action): boolean {
    return this.cur.has(a);
  }
  pressed(a: Action): boolean {
    return this.pressedNow.has(a);
  }
  /** 120ms 输入缓冲：允许略早于冷却/硬直结束按键并在窗口内生效。 */
  buffered(a: Action, windowMs = 120): boolean {
    if (this.pressedNow.has(a)) return true;
    const t = this.pressedAt.get(a);
    return t !== undefined && performance.now() - t <= windowMs;
  }
  /** 消费掉某个 pressed 与其缓冲记录，避免同一帧或重复响应。 */
  consume(a: Action): void {
    this.pressedNow.delete(a);
    this.pressedAt.delete(a);
  }
}

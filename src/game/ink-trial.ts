import { clamp, dist2, extractLoops, pointInPoly } from '../core/math';
import type { Enemy } from './enemy';
import type { World } from './world';

export type Rescue = 'cut' | 'seal' | 'bridge';
export const BANKS = [235, 665] as const;
export const DECK = 760;
const PROMPTS = {
  cut: ['劈开铜锁', '锁链挡住了去路，划过红色锁芯'],
  seal: ['护住桥工', '圈住正中的紫色弹心，弹群就会化金'],
  bridge: ['搭桥救人', '三人困在左岸，一笔连起两盏灯'],
} as const;

// 只截取两岸之间的一段，允许越过灯点、从右起笔、起笔带尾巴。
// 桥面按横向前进取样，保留原笔迹的起伏并把两端固定在桥墩上。
function deckPath(pts: number[], start: number, end: number): number[] {
  const low = Math.min(start, end), high = Math.max(start, end);
  const step = start < end ? 2 : -2;
  const path = [BANKS[0], DECK];
  for (let i = start; i >= low && i <= high; i += step) {
    const x = pts[i];
    if (x < path[path.length - 2] + 6 || x >= BANKS[1]) continue;
    const limit = Math.min(80, (x - BANKS[0]) * .65, (BANKS[1] - x) * .65);
    path.push(x, DECK + clamp(pts[i + 1] - DECK, -limit, limit));
  }
  path.push(BANKS[1], DECK);
  return path;
}

/** 预判和收笔共用同一判定。只有收笔能改变场景，按键和倒计时都不能交卷。 */
export class InkTrial {
  elapsed = 0;
  resolved = -1;
  idle = 0;
  attempts = 0;
  assisted = false;
  ready = false;
  bank = -1;
  reverse = false;
  stroke: number[] = [];
  hint = '';
  errorUntil = 0;
  private lastLength = 0;
  private lastX = 0;
  private lastY = 0;
  private left = -1;
  private right = -1;

  constructor(
    readonly kind: Rescue | 'boss',
    readonly title: string,
    readonly instruction: string,
    readonly target?: Enemy,
  ) {}

  get x() { return this.target?.x ?? 450; }
  get y() { return this.target?.y ?? (this.kind === 'cut' ? 650 : this.kind === 'bridge' ? DECK : 610); }
  get canAssist() { return !this.target && (this.elapsed > 10 || this.attempts >= 2); }
  get crossing() { return this.kind === 'bridge' ? clamp((this.resolved - 1.25) / 5, 0, 1) : 0; }
  get construction() { return clamp(this.resolved / 1.25, 0, 1); }

  begin() {
    this.idle = this.lastLength = this.errorUntil = 0;
    this.left = this.right = -1;
    this.bank = -1;
    this.ready = false;
    this.hint = '';
  }

  inspect(w: World, pts: number[]) {
    if (this.lastLength === pts.length && this.lastX === this.x && this.lastY === this.y) return;
    this.lastLength = pts.length;
    this.lastX = this.x;
    this.lastY = this.y;
    const oldBank = this.bank, wasReady = this.ready;
    if (this.kind === 'bridge') {
      this.left = this.right = -1;
      for (let i = 0; i < pts.length; i += 2) {
        if (this.left < 0 && dist2(pts[i], pts[i + 1], BANKS[0], DECK) < 66 ** 2) this.left = i;
        if (this.right < 0 && dist2(pts[i], pts[i + 1], BANKS[1], DECK) < 66 ** 2) this.right = i;
      }
      this.bank = this.left >= 0 ? 0 : this.right >= 0 ? 1 : -1;
      this.ready = this.left >= 0 && this.right >= 0;
      if (oldBank < 0 && this.bank >= 0) w.sfx('menu_move', { pan: this.bank ? .5 : -.5 });
      this.hint = this.bank < 0 ? '从任意一盏灯起笔' : this.bank ? '右岸亮了，连到左岸' : '左岸亮了，连到右岸';
    } else if (this.kind === 'cut') {
      // 轨迹须穿过锁芯且向外延伸，点一下或只碰到边缘都不算斩。
      let hit = false, entered = false;
      for (let i = 0; i < pts.length; i += 2) {
        const d = dist2(pts[i], pts[i + 1], this.x, this.y);
        if (d < 65 ** 2) entered = true;
        if (entered && d > 95 ** 2 && dist2(pts[i], pts[i + 1], pts[0], pts[1]) > 135 ** 2) hit = true;
      }
      this.ready = hit;
      this.hint = entered ? '穿过锁芯，继续向外划' : '让笔尖穿过红色锁芯';
    } else {
      const loops = extractLoops(pts);
      this.ready = loops.some(poly => pointInPoly(this.x, this.y, poly));
      this.hint = loops.length ? '圈偏了，把发光的中心围进去' : '绕回起笔点，把圈合上';
    }
    if (this.ready) {
      this.hint = this.kind === 'bridge' ? '松开，铺桥' : this.kind === 'cut' ? '松开，断锁' : '松开，落印';
      if (!wasReady) w.sfx('menu_move', { take: 2 });
    }
  }

  submit(w: World, pts: number[]) {
    if (this.resolved >= 0) return false;
    this.inspect(w, pts);
    this.idle = 0;
    if (!this.ready) {
      this.attempts++;
      this.errorUntil = this.elapsed + 3.2;
      if (this.kind === 'bridge' && this.bank >= 0) this.hint = '只点亮一岸，重画一笔连起两灯';
      else if (pts.length < 6) this.hint = '按住再拖动，画完才松手';
      w.player.ink = 1;
      w.sfx('counter_fail', { vol: .6 });
      return false;
    }
    if (this.kind === 'bridge') {
      this.reverse = this.right < this.left;
      this.stroke = deckPath(pts, this.left, this.right);
    }
    this.finish(w);
    return true;
  }

  private finish(w: World) {
    this.resolved = 0;
    w.sfx(this.kind === 'bridge' ? 'plank' : 'counter_success');
    if (this.kind === 'cut') {
      w.fx.shake(.3);
      w.sfx('slash');
    }
    if (this.kind === 'seal' && this.assisted) w.clearBullets(false);
  }

  tick(w: World, dt: number) {
    this.elapsed += dt;
    if (this.resolved >= 0) {
      const previous = this.resolved;
      this.resolved += dt;
      if (this.kind === 'bridge') {
        if (previous < 1.25 && this.resolved >= 1.25) w.sfx('menu_move', { take: 2 });
        if (previous < 6.25 && this.resolved >= 6.25) {
          if (!this.assisted && w.player.bombs < 7) w.player.bombs++;
          w.sfx('extend');
        }
      }
      return;
    }
    if (w.brush.active) {
      this.inspect(w, w.brush.pts);
      return;
    }
    this.idle += dt;
    if ((this.canAssist && w.input.pressed('bomb')) || (w.debugAuto && this.elapsed > .9)) {
      w.input.consume('bomb');
      this.assisted = true;
      this.stroke = [235, DECK, 450, DECK - 42, 665, DECK];
      this.finish(w);
    }
  }
}

export function rescueTrial(kind: Rescue) {
  const [title, instruction] = PROMPTS[kind];
  return new InkTrial(kind, title, instruction);
}

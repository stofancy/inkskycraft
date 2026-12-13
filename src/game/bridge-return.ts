import { clamp, lerp } from '../core/math';
import type { Renderer } from '../gl/renderer';
import { RS } from '../gl/ribbons';
import type { Bullet } from './bullets';
import type { Enemy } from './enemy';

const N = 28;
const points = new Float32Array(2 * N);
const widths = new Float32Array(N);
const sweep = new Float32Array(26);

// 火沿爪甲向发射点收束。爪子先抬再劈，火种随爪尖走，离手后只在球的后方拖出尾焰。
export function drawEmbers(r: Renderer, x: number, y: number, dx: number, dy: number,
  age: number, winding: number, reduced: boolean) {
  const distance = Math.max(1, Math.hypot(dx, dy));
  const ux = dx / distance, uy = dy / distance;
  const lit = winding >= 0;
  const length = Math.min(116, 45 + 208 * age);
  const opacity = lit ? Math.min(1, winding * 6) : .87;
  for (const side of [-1, 1]) {
    for (let i = 0; i < N; i++) {
      const u = i / (N - 1), behind = (1 - u) * length;
      const sway = reduced ? 0 : Math.sin(10 * u - 12 * age) * (1 - u);
      if (lit) {
        // 向内盘卷，始终在爪尖或口中留出发亮的火核。
        const angle = u * 3.15 + (reduced ? 0 : age * 4) + side * 1.41;
        const radius = (66 - 21 * winding) * (1 - .71 * u) + 5 * sway;
        points[2 * i] = x + radius * Math.cos(angle);
        points[2 * i + 1] = y + radius * Math.sin(angle) * .82;
      } else {
        const weave = side * 17 * (1 - u) + sway * 10;
        points[2 * i] = x - ux * behind + uy * weave;
        points[2 * i + 1] = y - uy * behind - ux * weave;
      }
      widths[i] = (lit ? 8 + 7 * winding : 22) * u * (1 + sway * .22);
    }
    r.ribbonMid.strip(points, widths, RS.AuraFire, 1, .26, .01, opacity);
  }
}

/** 三道旋转金箍只在回敬落点或张开的兽口出现。 */
export function drawBreach(r: Renderer, x: number, y: number, radius: number, t: number) {
  for (let i = 0; i < 3; i++) {
    for (let j = 0; j <= 12; j++) {
      const a = t * 2.5 + i * Math.PI * 2 / 3 + j * .102;
      sweep[2 * j] = x + Math.cos(a) * radius;
      sweep[2 * j + 1] = y + Math.sin(a) * radius;
    }
    r.ribbonMid.strip(sweep, 8, RS.InkHalo, .02, .25, .24, .96);
    r.ribbonMid.strip(sweep, 4, RS.Glow, 2.1, 1.45, .33);
  }
}

/** 复制火球的外观和拦截位置。池中原弹可立即复用，不再参与飞行和判伤。 */
export class BridgeReturn {
  age = 0;
  readonly duration: number;
  private readonly x: number;
  private readonly y: number;
  private readonly size: number;
  private readonly shape: number;
  private readonly seed: number;
  private readonly bend: number;

  constructor(b: Bullet, readonly source: Enemy, readonly mouth: boolean) {
    this.x = b.x;
    this.y = b.y;
    this.size = b.size;
    this.shape = b.shape;
    this.seed = b.seed;
    const distance = Math.hypot(this.tx - b.x, this.ty - b.y);
    this.duration = clamp(.44 + distance / 1560, .55, .82);
    // 向场内绕弧，近身格挡也要有一段清楚可见的回旋。
    this.bend = (b.x < 450 ? 1 : -1) * clamp(.34 * distance, 82, 158);
  }

  get tx() { return this.source.x; }
  get ty() { return this.source.y + (this.mouth ? this.source.info.anchors.core[1] : 0); }

  draw(r: Renderer) {
    const t = Math.min(1, this.age / this.duration);
    const end = t * (.24 + .76 * t);
    const start = Math.max(0, end - .66);
    const tx = this.tx, ty = this.ty;
    drawBreach(r, tx, ty, 100 - t * 56, this.age);
    // 喷溅出的青墨裹着金线收紧，最后三分之一加速撞回原发射部位。
    for (let i = 0; i < N; i++) {
      const k = i / (N - 1), u = lerp(start, end, k);
      points[2 * i] = lerp(this.x, tx, u) + this.bend * 4 * u * (1 - u);
      points[2 * i + 1] = lerp(this.y, ty, u) - 44 * Math.sin(u * Math.PI);
      widths[i] = Math.sqrt(k) * (27 + 4 * Math.sin(13 * k - 23 * this.age));
    }
    r.ribbonMid.strip(points, widths, RS.InkHalo, .02, .25, .22);
    r.ribbonMid.strip(points, widths, RS.Trail, .11, 1.85, 1.32);
    const j = points.length - 2, x = points[j], y = points[j + 1];
    const angle = Math.atan2(y - points[j - 1], x - points[j - 2]);
    for (let i = 0; i < N; i++) {
      const k = i / (N - 1);
      points[2 * i] += 13 * Math.sin(10 * k - 18 * t) * Math.sin(k * Math.PI);
      widths[i] = 6 * k;
    }
    r.ribbonMid.strip(points, widths, RS.Glow, 2.1, 1.3, .24);
    r.bullets.add(x, y, angle, this.size * 1.47, 4, .1, 1.9, 1.55, this.age + .14, .8, this.seed);
    r.bullets.add(x, y, angle, this.size, this.shape, 2.05, 1.13, .18, this.age + .14, 1, this.seed, 510);
  }
}

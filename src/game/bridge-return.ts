import { clamp, lerp, segDist2 } from '../core/math';
import type { Renderer } from '../gl/renderer';
import { RS } from '../gl/ribbons';
import type { Bullet } from './bullets';
import type { Enemy } from './enemy';
import type { World } from './world';

const N = 28;
const WING_TRAIL = .54;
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

// 火球压住未干的笔迹时，先在两边聚墨，提笔那一刻舒展成一对燕翼。
// 翼根从火核背后起，外侧四片飞羽错开翻腕，朝向始终沿回弹弧线的切线。
export function drawPinions(r: Renderer, x: number, y: number, angle: number, span: number,
  phase: number, reduced: boolean) {
  const dx = Math.cos(angle), dy = Math.sin(angle);
  const flap = reduced ? 0 : Math.sin(phase);
  for (const side of [-1, 1]) {
    for (let j = 3; j >= 0; j--) {
      for (let i = 0; i <= 9; i++) {
        const u = i / 9;
        const across = side * span * (.15 + (.85 - j * .108) * u);
        const back = span * (.14 + u * u * (WING_TRAIL - .14 + j * (.089 + flap * .065)) - Math.sin(u * Math.PI) * (.29 - j * .08));
        points[2 * i] = x - dx * back - dy * across;
        points[2 * i + 1] = y - dy * back + dx * across;
        widths[i] = span * (.013 + (1 - u) * .074 + Math.sin(u * Math.PI) * .056);
      }
      r.ribbonMid.strip(points, widths, RS.InkHalo, .014, .21, .18, .95, 10);
      for (let i = 0; i <= 9; i++) widths[i] *= .55;
      if (j === 0) r.ribbonMid.strip(points, widths, RS.Glow, 1.82, 1.05, .32, .94, 10);
      else r.ribbonMid.strip(points, widths, RS.Trail, .08, 1.74 - j * .24, 1.33 - j * .12, .94, 10);
    }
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
  readonly wings: boolean;
  private lastX: number;
  private lastY: number;

  constructor(b: Bullet, readonly source: Enemy, readonly mouth: boolean, direction = 0) {
    this.x = this.lastX = b.x;
    this.y = this.lastY = b.y;
    this.size = b.size;
    this.shape = b.shape;
    this.seed = b.seed;
    const distance = Math.hypot(this.tx - b.x, this.ty - b.y);
    this.duration = clamp(.44 + distance / 1560, .55, .82);
    this.wings = direction !== 0;
    // 普通拦截向场内绕弧。提笔回击跟着实际笔势向左或向右兜，终点仍锁定原来的爪或口。
    const side = direction || (b.x < 450 ? 1 : -1);
    const mid = (this.x + this.tx) / 2;
    this.bend = clamp(side * clamp(.34 * distance, 82, 158), 76 - mid, 824 - mid);
  }

  get tx() { return this.source.x; }
  get ty() { return this.source.y + (this.mouth ? this.source.info.anchors.core[1] : 0); }
  private get t() { return Math.min(1, this.age / this.duration); }
  private get span() { return 36 + 55 * Math.sin(this.t * Math.PI); }
  private get head() { return this.t * (.24 + .76 * this.t); }
  private xAt(tx: number, u: number) { return lerp(this.x, tx, u) + this.bend * 4 * u * (1 - u); }
  private yAt(ty: number, u: number) { return lerp(this.y, ty, u) - 44 * Math.sin(u * Math.PI); }
  private get angle() {
    const dx = this.tx - this.x + this.bend * 4 * (1 - 2 * this.head);
    const dy = this.ty - this.y - 44 * Math.PI * Math.cos(Math.PI * this.head);
    return Math.atan2(dy, dx);
  }

  advance(dt: number, w: World, owner: number) {
    this.age += dt;
    if (!this.wings) return;
    const x = this.xAt(this.tx, this.head), y = this.yAt(this.ty, this.head);
    // 火核沿弧扫过，两翅向后展开。前方未接触的扇弹、别处的弹和硬弹照常飞。
    const angle = this.angle, span = this.span;
    const dx = Math.cos(angle) * span, dy = Math.sin(angle) * span;
    const tailX = x - dx * WING_TRAIL, tailY = y - dy * WING_TRAIL;
    for (const b of w.bullets.list) {
      if (b.dead || b.hard || b.data.bridgeFan !== owner) continue;
      const pad = (span * .27 + b.radius) ** 2;
      if (segDist2(b.x, b.y, this.lastX, this.lastY, x, y) <= (this.size + b.radius) ** 2 ||
          segDist2(b.x, b.y, x, y, tailX - dy, tailY + dx) <= pad ||
          segDist2(b.x, b.y, x, y, tailX + dy, tailY - dx) <= pad) w.bulletToGold(b);
    }
    this.lastX = x;
    this.lastY = y;
  }

  draw(r: Renderer, reduced: boolean) {
    const t = this.t;
    const end = this.head;
    const start = Math.max(0, end - .66);
    const tx = this.tx, ty = this.ty;
    drawBreach(r, tx, ty, 100 - t * 56, this.age);
    // 喷溅出的青墨裹着金线收紧，最后三分之一加速撞回原发射部位。
    for (let i = 0; i < N; i++) {
      const k = i / (N - 1), u = lerp(start, end, k);
      points[2 * i] = this.xAt(tx, u);
      points[2 * i + 1] = this.yAt(ty, u);
      widths[i] = Math.sqrt(k) * (27 + 4 * Math.sin(13 * k - 23 * this.age));
    }
    r.ribbonMid.strip(points, widths, RS.InkHalo, .02, .25, .22);
    r.ribbonMid.strip(points, widths, RS.Trail, .11, 1.85, 1.32);
    const j = points.length - 2, x = points[j], y = points[j + 1];
    const angle = this.angle;
    for (let i = 0; i < N; i++) {
      const k = i / (N - 1);
      points[2 * i] += 13 * Math.sin(10 * k - 18 * t) * Math.sin(k * Math.PI);
      widths[i] = 6 * k;
    }
    r.ribbonMid.strip(points, widths, RS.Glow, 2.1, 1.3, .24);
    if (this.wings) drawPinions(r, x, y, angle, this.span, t * Math.PI * 4, reduced);
    r.bullets.add(x, y, angle, this.size * 1.47, 4, .1, 1.9, 1.55, this.age + .14, .8, this.seed);
    r.bullets.add(x, y, angle, this.size, this.shape, 2.05, 1.13, .18, this.age + .14, 1, this.seed, 510);
  }
}

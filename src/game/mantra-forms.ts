// 八卦阵的卦位与分叉雷弧。
import { RS, type RibbonBatch } from '../gl/ribbons';
import { clamp, smoothstep } from '../core/math';
import type { WeaponColor } from '../types';

export interface FormPose {
  cx: number;
  cy: number;
  R: number;
  /** 施法真实秒、释放进度 0..1、整体透明。 */
  T: number;
  tau: number;
  alpha: number;
  /** 八卦圈旋转角。 */
  rot?: number;
}

export function guaPos(p: FormPose, k: number, extra = 0): [number, number] {
  const a = (p.rot ?? 0) + (k * Math.PI) / 4 - Math.PI / 2,
    r = p.R + extra;
  return [p.cx + Math.cos(a) * r, p.cy + Math.sin(a) * r];
}

// strip 同步拷入顶点缓冲。各条笔迹依次提交，弧线和卦环可共用临时点列。
const stroke = new Float32Array(2 * 65);
const widths = new Float32Array(65);

/** 一笔接泼墨的落点。横、竖两组笔锋或两瓣环线，留空中间的机体。 */
export function drawStrokeLock(
  b: RibbonBatch, color: WeaponColor, x: number, y: number, radius: number, remaining: number,
): void {
  const alpha = smoothstep(0, .2, remaining);
  const ring = color === 'purple';
  const style = color === 'red' ? RS.AuraFire : ring ? RS.SparkBolt : RS.WaterBody;
  for (const side of [-1, 1]) {
    const n = ring ? 16 : 6;
    for (let i = 0; i <= n; i++) {
      const u = 2 * i / n - 1;
      const along = ring ? radius * Math.cos(1.32 * u) : radius + 19 * Math.abs(u);
      const across = ring ? radius * Math.sin(1.32 * u) : 28 * u;
      stroke[2 * i] = x + side * (color === 'blue' ? across : along);
      stroke[2 * i + 1] = y + side * (color === 'blue' ? along : across);
      widths[i] = 2 + (ring ? 4 : 8) * (1 - u * u);
    }
    b.strip(stroke, ring ? 9 : 13, RS.Calligraphy, .04, .01, .03, alpha, n + 1);
    b.strip(stroke, widths, style, 1, 1, 1, alpha, n + 1);
  }
}

/** 字与落点之间留一缕墨，命中时沿实际击中的横排、纵列洇开。 */
export function drawSealStrike(
  b: RibbonBatch, color: WeaponColor, index: number,
  from: [number, number], aim: [number, number], span: [number, number] | undefined, t: number, reduced: boolean,
): void {
  if (t < -.11 || t >= .22) return;
  const [x, y] = aim;
  const style = color === 'red' ? RS.AuraFire : color === 'blue' ? RS.WaterBody : RS.SparkBolt;
  const dx = x - from[0], dy = y - from[1];
  const travel = smoothstep(-.11, 0, t);
  const tail = smoothstep(0, .13, t);
  if (reduced && t < .13) {
    b.line(from[0], from[1], x, y, 4, style, 1, 1, 1, .55 * travel * (1 - tail));
  } else if (travel > tail) {
    const n = 16;
    for (let i = 0; i <= n; i++) {
      const u = i / n, f = tail + (travel - tail) * u;
      const curve = Math.sin(Math.PI * f) * (index % 2 ? .12 : -.12);
      stroke[2 * i] = from[0] + dx * f - dy * curve;
      stroke[2 * i + 1] = from[1] + dy * f + dx * curve;
      widths[i] = (index === 4 ? 12 : 8) * Math.sqrt(u);
    }
    b.strip(stroke, widths, style, 1, 1, 1, .78 * (1 - tail), n + 1);
  }
  if (!span || t < 0) return;
  const across = color === 'red';
  const f = clamp(t / .22, 0, 1);
  const a = 1 - f * f;
  const n = 24;
  for (let i = 0; i <= n; i++) {
    const u = i / n;
    const along = span[0] - 80 + (span[1] - span[0] + 160) * u;
    const off = reduced ? 0 : Math.sin((u * 4 + f) * Math.PI + index) * (4 + f * 6);
    stroke[2 * i] = across ? along : x + off;
    stroke[2 * i + 1] = across ? y + off : along;
    widths[i] = (index === 4 ? 44 : 34) * Math.sqrt(Math.sin(Math.PI * u)) * a;
  }
  b.strip(stroke, widths, RS.Calligraphy, across ? 1.45 : .02, .18, across ? .05 : .7, a, n + 1);
  for (let i = 0; i <= n; i++) widths[i] *= .42;
  b.strip(stroke, widths, style, 1, 1, 1, .94 * a, n + 1);
}

/** 连起八个卦位的金边与墨线。收阵时边线先于太极退去。 */
export function drawBaguaFrame(b: RibbonBatch, p: FormPose): void {
  const a = p.alpha * smoothstep(110, 225, p.R);
  if (a < .01) return;
  for (const outer of [true, false]) {
    const n = outer ? 8 : 48;
    const radius = p.R * (outer ? 1.32 : .72);
    for (let i = 0; i <= n; i++) {
      const angle = (p.rot ?? 0) + Math.PI * 2 * i / n + (outer ? Math.PI / 8 : 0);
      stroke[i * 2] = p.cx + radius * Math.cos(angle);
      stroke[i * 2 + 1] = p.cy + radius * Math.sin(angle);
    }
    b.strip(stroke, outer ? 8 : 6, RS.InkHalo, .22, .04, .33, .9 * a, n + 1);
    b.strip(stroke, outer ? 2.3 : 1.8, RS.Glow, 2.8, 1.7, .52, a, n + 1);
  }
}

// 宽辉光内嵌雷芯；分叉同样有厚度，几何末端收尖。
function mantraBolt(b: RibbonBatch, n: number, width: number, alpha: number): void {
  for (let i = 0; i <= n; i++) {
    widths[i] = width * (i === n ? .08 : .5 + .5 * Math.abs(Math.sin(i * 2.7)));
  }
  b.strip(stroke, widths, RS.MantraLightning, 1.05, .18, 2.25, alpha, n + 1);
}

const hash = (n: number): number => {
  const x = Math.sin(n * 127.1 + 311.7) * 43758.5453;
  return x - Math.floor(x);
};

/** 天雷从屏顶、引雷从亮起的卦位落向目标。垂直于雷弧加抖动，两端始终接住。 */
export function drawThunder(
  b: RibbonBatch, tx: number, ty: number, seed: number, T: number, alpha: number, from?: [number, number],
): void {
  if (alpha <= 0.01) return;
  const frame = Math.floor(T * 30), n = 14;
  const x0 = from?.[0] ?? tx + (hash(seed * 7.3) - .5) * 80;
  const y0 = from?.[1] ?? -40;
  const dx = tx - x0, dy = ty - y0, len = Math.hypot(dx, dy);
  if (len < 32) return;
  const ux = dx / len, uy = dy / len;
  for (let i = 0; i <= n; i++) {
    const t = i / n,
      j = (hash(seed * 31 + i * 5.7 + frame * 13.1) - 0.5) * 2;
    const amp = Math.min(46, len * .1) * j * Math.sin(Math.PI * t);
    stroke[i * 2] = x0 + dx * t + uy * amp;
    stroke[i * 2 + 1] = y0 + dy * t - ux * amp;
  }
  mantraBolt(b, n, from ? 18 : 30, alpha);
  b.strip(stroke, from ? 4 : 7, RS.Lightning, 1, 1, 1, alpha, n + 1);
  // 主干已经进顶点缓冲，可以原地描分叉。
  const bi = 5 + Math.floor(hash(seed + frame) * 5),
    sd = hash(seed * 3 + frame) < 0.5 ? -1 : 1;
  stroke[0] = stroke[bi * 2];
  stroke[1] = stroke[bi * 2 + 1];
  const step = Math.min(40, len * .06);
  for (let i = 1; i <= 5; i++) {
    const off = step * (sd * i * .7 + (hash(seed + i + frame * 3) - .5) * .6);
    stroke[2 * i] = stroke[0] + ux * step * i + uy * off;
    stroke[2 * i + 1] = stroke[1] + uy * step * i - ux * off;
  }
  mantraBolt(b, 5, from ? 8 : 12, alpha * .8);
}

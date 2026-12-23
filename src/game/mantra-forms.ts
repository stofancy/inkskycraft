// 画笔追击、五字结印和神兽的轨迹。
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
  /** 阵盘绕横轴俯仰。落雷、外框和接触点都从同一张盘上取。 */
  pitch?: number;
}

export function guaPos(p: FormPose, k: number, extra = 0): [number, number] {
  const a = (p.rot ?? 0) + (k * Math.PI) / 4 - Math.PI / 2,
    r = p.R + extra;
  return [p.cx + Math.cos(a) * r, p.cy + Math.sin(a) * r*Math.cos(p.pitch??0)];
}

// strip 同步拷入顶点缓冲。各条笔迹依次提交，弧线和卦环可共用临时点列。
const stroke = new Float32Array(2 * 65);
const widths = new Float32Array(65);
const TRAIL_INK: Record<WeaponColor, [number, number, number]> = {
  red: [.07, .01, .006], blue: [.004, .03, .045], purple: [.03, .008, .06],
};

// 火与水的着色器自带颜色。减少动态效果时用静态紫光代替逐帧闪动的电弧。
function strokeStyle(color: WeaponColor, compact: boolean): RS {
  if (color === 'red') return RS.AuraFire;
  if (color === 'blue') return RS.WaterBody;
  return compact ? RS.Glow : RS.SparkBolt;
}

/** 五字收拢时每字至多三条线，共用点列和宽度，避开化形瞬间的临时数组。 */
export function drawGlyphTrail(
  b: RibbonBatch, color: WeaponColor, tr: number[][], T: number, scale: number, alpha: number, compact: boolean,
): void {
  const n = tr.length, limit = compact ? 0 : 1;
  const style = strokeStyle(color, compact);
  for (let off = -limit; off <= limit; off++) {
    for (let k = 0; k < n; k++) {
      const f = k / (n - 1);
      const wob = off ? Math.sin(k * .9 + T * 25 + off * 2) * 9 * (1 - f) * off : 0;
      stroke[2 * k] = tr[k][0] + wob;
      stroke[2 * k + 1] = tr[k][1] + wob * .4;
      widths[k] = (off === 0 ? 39 : 15) * f * scale;
    }
    if (!off) {
      b.strip(stroke, widths, RS.InkArrow, ...TRAIL_INK[color], .6 * alpha, n);
      for (let i = 0; i < n; i++) widths[i] /= 1.5;
    }
    b.strip(stroke, widths, style, 1.5, .4, 2.5, alpha, n);
  }
}

/** 回潮时三道水线先后向中心收卷，外缘留白沫，内缘散开。 */
export function drawWhirlpool(b: RibbonBatch, x: number, y: number, T: number, u: number, fade: number): void {
  if (fade*u<=0) return;
  for (let i=0; i<3; i++) {
    for (let k=0; k<=42; k++) {
      const s=k/42, a=i*Math.PI*2/3+T*4.2-s*4.87;
      const r=(72+295*s+14*Math.sin(4*a+T*4))*(1.12-.31*u);
      stroke[2*k]=x+Math.cos(a)*r;
      stroke[2*k+1]=y+Math.sin(a)*r;
      widths[k]=(22+16*Math.cos(a*2.84))*Math.sin(Math.PI*s)**.47;
    }
    b.strip(stroke,widths,RS.Surf,.035,.43,.65,.76*smoothstep(0,.55,u)*fade,43);
  }
}

/** 横、竖两组笔锋或两瓣环线。对色时合拢点亮，彩墨随剩余时间缩短，墨底保留完整轮廓。 */
export function drawStrokeLock(
  b: RibbonBatch, color: WeaponColor, x: number, y: number, body: number, remaining: number,
  matched: boolean, reduced: boolean, opacity = 1,
): void {
  const alpha = opacity * smoothstep(0, .1, remaining);
  if (alpha <= .01) return;
  const ring = color === 'purple';
  const radius = body + (ring ? 26 : 48) + (matched ? 0 : 14);
  const style = strokeStyle(color, reduced);
  const n = ring ? 20 : 10;
  const end = Math.ceil(n * remaining), cut = end - n * remaining;
  for (let side = -1; side <= 1; side += 2) {
    for (let i = 0; i <= n; i++) {
      const u = 2 * i / n - 1;
      const along = ring ? radius * Math.cos(1.32 * u) : radius + 19 * Math.abs(u);
      const across = ring ? radius * Math.sin(1.32 * u) : 28 * u;
      stroke[2 * i] = x + side * (color === 'blue' ? across : along);
      stroke[2 * i + 1] = y + side * (color === 'blue' ? along : across);
      widths[i] = 2 + (ring ? 4 : 8) * (1 - u * u);
    }
    b.strip(stroke, ring ? 9 : 13, RS.Calligraphy, .04, .01, .03, alpha, n + 1);
    // 最后一段截到当前时刻，避免倒计时在角上整段跳动。
    if (remaining < 1) {
      b.strip(stroke, widths, style, 1, .4, 2, alpha * .22, n + 1);
      const j = end * 2;
      stroke[j] += (stroke[j - 2] - stroke[j]) * cut;
      stroke[j + 1] += (stroke[j - 1] - stroke[j + 1]) * cut;
    }
    b.strip(stroke, widths, style, 1, .4, 2, alpha * (matched ? 1 : .55), end + 1);
  }
}

/** 字与落点之间留一缕墨，命中时沿实际击中的横排、纵列洇开。 */
export function drawSealStrike(
  b: RibbonBatch, color: WeaponColor, index: number,
  from: [number, number], aim: [number, number], span: [number, number] | undefined, t: number, reduced: boolean,
): void {
  if (t < -.11 || t >= .22) return;
  const [x, y] = aim;
  const style = strokeStyle(color, reduced);
  const dx = x - from[0], dy = y - from[1];
  const travel = smoothstep(-.11, 0, t);
  const tail = smoothstep(0, .13, t);
  if (reduced && t < .13) {
    b.line(from[0], from[1], x, y, 4, style, 1, .4, 2, .55 * travel * (1 - tail));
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
  const center = across ? x : y;
  const spread = reduced ? 1 : 1 - .65 * (1 - clamp(t / .07, 0, 1)) ** 3;
  const n = 24;
  for (let i = 0; i <= n; i++) {
    const u = i / n;
    const along = center + (span[0] - 80 - center + (span[1] - span[0] + 160) * u) * spread;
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
      stroke[i * 2 + 1] = p.cy + radius * Math.sin(angle)*Math.cos(p.pitch??0);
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
  b: RibbonBatch, tx: number, ty: number, seed: number, T: number, alpha: number, from?: [number, number], power=1,
): void {
  if (alpha <= 0.01) return;
  const frame = Math.floor(T * 14);
  const x0 = from?.[0] ?? tx + (hash(seed * 7.3) - .5) * 80;
  const y0 = from?.[1] ?? -40;
  const dx = tx - x0, dy = ty - y0, len = Math.hypot(dx, dy);
  if (len < 32) return;
  const ux = dx / len, uy = dy / len;
  const n=clamp(Math.ceil(len/18),10,54);
  const size=(from ? 15 : 23)*power;
  // 粗折线在整次放电内保持，细枝沿着它重新击穿。观众能追到同一条电弧的去向。
  for (let i=0; i<=n; i++) {
    const t=i/n, s=seed*31+i*5.7;
    const j=.53*Math.sin(t*12+seed*4.3)+.25*Math.cos(t*27+seed*2.65)+
      .56*(hash(s)-.5)+.34*(hash(s+frame*13.1)-.5);
    const d=Math.min(60,len*.112)*j*Math.sin(Math.PI*t);
    stroke[2*i]=x0+dx*t+uy*d;
    stroke[2*i+1]=y0+dy*t-ux*d;
  }
  mantraBolt(b,n,size,alpha);
  b.strip(stroke,size*.146,RS.Lightning,1.08,.76,1.38,alpha,n+1);
  // 短弧只分一支。长弧从起点向外分叉，下一次取点始终落在第七个点之后。
  const count=clamp(Math.ceil(len/275),1,5);
  for(let k=0;k<count;k++) {
    const bi=Math.floor((.26+k*.55/count)*n);
    const fx=stroke[bi*2],fy=stroke[bi*2+1];
    const sign=hash(seed*3+k)<.5 ? -1 : 1, step=Math.min(32,len*.045);
    for(let i=0;i<=6;i++){
      const off=step*(sign*i*.69+(hash(i+seed*2+k*31+frame)-.5)*(i?1:0));
      const t=step*i*(.64+.26*Math.sin(k*7+seed));
      stroke[2*i]=fx+ux*t+uy*off;
      stroke[2*i+1]=fy+uy*t-ux*off;
    }
    mantraBolt(b,6,size*.39,alpha*.77);
  }
}

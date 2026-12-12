// 鲲下潜时的浪脊与鹏振翅后卷出的翎羽。与本体共用变身时钟，所有笔触画在玩家和敌弹之下。
import { clamp, Rng, TAU } from '../core/math';
import type { World } from '../game/world';
import { PK } from '../gl/particles';
import { RS, type RibbonBatch } from '../gl/ribbons';

const pts = new Float32Array(65 * 2), widths = new Float32Array(65);
const sat = (n: number) => clamp(n, 0, 1);

// 只在逻辑步进越过动作帧时投放。专用随机序列与画质不会改变下一阶段弹道。
export function tideBeat(w: World, before: number, t: number) {
  if (before < 1.15 && t >= 1.15) {
    w.sfx('metamorph_dive');
    const rng = new Rng(1429);
    for (const side of [-1, 1]) {
      for (let i=0; i<156*w.fx.density; i++) {
        const u = rng.next(), x = 450 + side*(58 + u*157);
        const y = 462 - 86*u*u + rng.range(-12, 12);
        const spray = i % 3;
        const vx = side * rng.range(140, 535), vy = -rng.range(115, 412);
        const delay = u*.43 + rng.range(0,.16);
        if (spray) {
          w.r.partHigh.emitRaw(x, y, vx, vy, rng.range(.45,.94), 1.9, 813, rng.range(2,6), .3, 0, 0,
            .67, 1.43, 1.55, .82, .16, .54, .95, PK.Dot, delay);
        } else {
          w.r.partLow.emitRaw(x, y, vx, vy, 1.14, 1.2, 630, rng.range(7,23), 3, 0, 2,
            .02, .14, .18, .87, .04, .08, .13, PK.Ink, delay);
        }
      }
    }
  }
  if (before < 2.28 && t >= 2.28) {
    w.sfx('metamorph_wings');
    const rng = new Rng(2977);
    for (const side of [-1, 1]) for (let i=0; i<94*w.fx.density; i++) {
      const k = rng.next(), x = 450 + side*(96 + k*204);
      w.r.partHigh.emitRaw(x, 350 - k*70, side*rng.range(90,290), rng.range(-225,50), rng.range(.58,1.22),
        1.7, 525, rng.range(2,7), .4, i, rng.range(-9,9), 2.1, 1.53, .5, .94, 1, .32, .06, PK.Leaf, .36*k);
    }
  }
}

function crest(r: RibbonBatch, side: number, v: number, layer: number) {
  if (v <= 0 || v >= 1) return;
  const y = 441 + 20*layer, drag = 1-(1-v)**2;
  const alpha = sat(v*8)*sat((1-v)*2.4);
  for (let i=0; i<=64; i++) {
    const u = i/64, a = u*TAU;
    const ripple = Math.sin(a*2+v*6+layer)*3.2;
    // 浪向外翻卷，白沫沿着抛物线回落。
    const x = 63 + u*(135 + drag*247) + 110*drag;
    const fall = v*v*175;
    const curve = Math.sin(u*Math.PI) * (8 + 66*drag);
    const peak = (145+layer*10)*Math.sin(Math.PI*v) * u*u;
    pts[i*2] = 450 + side*(x-67*Math.sin(u*Math.PI)*v-79*u**8*drag);
    pts[i*2+1] = y + curve + fall - peak + ripple - u**4*61;
    widths[i] = side*Math.sin(Math.PI*u)**.56*(53-11*layer)*(1-.41*v);
  }
  r.strip(pts, widths, RS.Surf, .055, .61, .72, alpha);
}

function molt(r: RibbonBatch, side: number, i: number, t: number) {
  const f = t - 2.19 - i*.063;
  if (f <= 0 || f >= 1.04) return;
  const alpha = sat(f*9)*sat((1.04-f)*2.2);
  const angle = side*(f*(i%2 ? 2.7 : -1.64) + i*1.384);
  const x = 450 + side*(107 + i*27 + 291*f - 103*f*f);
  const y = 352 - i*22 + 16*Math.sin(i*3.57) - (i%3*85)*f + 360*f*f;
  const cs = Math.cos(angle), sn = Math.sin(angle);
  const span = 44 + 8*(i%4);
  for (let j=0; j<=10; j++) {
    const u = j*.1, a = span*(u-.5), b = 26*u*(1-u);
    pts[2*j] = x + a*cs - b*sn;
    pts[2*j+1] = y + a*sn + b*cs;
    widths[j] = (7 + i%3*2)*Math.sin(Math.PI*u)*(.8+.24*Math.cos(f*7+i));
  }
  r.strip(pts, widths, RS.Calligraphy, 2.5, 1.33, .39, alpha, 11);
  r.strip(pts, 2, RS.Glow, 1.78, 1.37, .63, alpha, 11);
}

export function turningTide(r: RibbonBatch, t: number) {
  for (const side of [-1, 1]) {
    for (let layer=0; layer<3; layer++) crest(r, side, (t-1.08-layer*.18)/1.22, layer);
    for (let i=0; i<7; i++) molt(r, side, i, t);
  }
}

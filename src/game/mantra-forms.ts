// 八卦阵的卦位与分叉雷弧。
import { RS, type RibbonBatch } from '../gl/ribbons';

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

// 宽辉光内嵌雷芯；分叉同样有厚度，几何末端收尖。
function mantraBolt(b: RibbonBatch, pts: number[], width: number, alpha: number): void {
  b.strip(
    pts,
    Array.from(
      { length: pts.length / 2 },
      (_, i) => width * (i === pts.length / 2 - 1 ? 0.08 : 0.5 + 0.5 * Math.abs(Math.sin(i * 2.7))),
    ),
    RS.MantraLightning,
    1.05,
    0.18,
    2.25,
    alpha,
  );
}

const hash = (n: number): number => {
  const x = Math.sin(n * 127.1 + 311.7) * 43758.5453;
  return x - Math.floor(x);
};

/** 一道天雷：自屏顶劈到 (tx,ty)，折线按 30 帧/秒重新抖动。 */
export function drawThunder(b: RibbonBatch, tx: number, ty: number, seed: number, T: number, alpha: number): void {
  if (alpha <= 0.01) return;
  const frame = Math.floor(T * 30),
    n = 14,
    pts: number[] = [];
  const x0 = tx + (hash(seed * 7.3) - 0.5) * 80;
  for (let i = 0; i <= n; i++) {
    const t = i / n,
      j = (hash(seed * 31 + i * 5.7 + frame * 13.1) - 0.5) * 2;
    const amp = 46 * Math.sin(Math.PI * Math.min(1, t * 1.05));
    pts.push(x0 + (tx - x0) * t + j * amp, -40 + (ty + 40) * t);
  }
  mantraBolt(b, pts, 30, alpha);
  b.strip(pts, 7, RS.Lightning, 1, 1, 1, alpha);
  // 一条分叉
  const bi = 5 + Math.floor(hash(seed + frame) * 5),
    sd = hash(seed * 3 + frame) < 0.5 ? -1 : 1;
  const br: number[] = [pts[bi * 2], pts[bi * 2 + 1]];
  for (let i = 1; i <= 5; i++) br.push(br[0] + sd * i * 28 + (hash(seed + i + frame * 3) - 0.5) * 24, br[1] + i * 40);
  mantraBolt(b, br, 12, alpha * 0.8);
}

// 三色贴身、环绕与尾迹工具（dev 迁移）；全部为实时几何和粒子，敌弹由 Renderer 在其上层绘制。
import { RS, type RibbonBatch } from '../gl/ribbons';
import type { WeaponColor } from '../types';

const RING_SCRATCH = new Float32Array(98);

export const AURA_COLORS: Record<WeaponColor, [number, number, number]> = {
  red: [1.8, 0.32, 0.045],
  purple: [0.75, 0.26, 1.7],
  blue: [0.08, 1.05, 0.92],
};

export function auraLine(
  batch: RibbonBatch,
  points: ArrayLike<number>,
  width: number,
  color: readonly number[],
  alpha = 0.55,
  style: RS = RS.Glow,
  count = points.length >> 1,
): void {
  if (count < 2) return;
  batch.strip(points, width, style, color[0], color[1], color[2], alpha, count);
  if (style === RS.Glow || style === RS.Trail) {
    batch.strip(points, Math.max(0.7, width * 0.22), RS.SparkBolt, color[0], color[1], color[2], alpha * 0.72, count);
  }
}

export function auraRing(
  batch: RibbonBatch,
  x: number,
  y: number,
  rx: number,
  ry: number,
  color: readonly number[],
  alpha = 0.5,
  phase = 0,
  width = 2,
): void {
  const step = (Math.PI * 2) / 48;
  for (let i = 0; i <= 48; i++) {
    const a = i * step + phase;
    RING_SCRATCH[i * 2] = x + Math.cos(a) * rx;
    RING_SCRATCH[i * 2 + 1] = y + Math.sin(a) * ry;
  }
  auraLine(batch, RING_SCRATCH, width, color, alpha, RS.Glow, 49);
}

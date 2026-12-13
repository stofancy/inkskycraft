// 振翅、尾羽轨迹与朱雀分片共用姿态。
import { smoothstep } from '../core/math';

export interface BirdPose {
  /** 心口位置与横纵缩放（翼展 630 单位时 sx=sy=1）。 */
  cx: number;
  cy: number;
  sx: number;
  sy: number;
  /** 成形进度 0..1。 */
  build: number;
  /** 振翅角（弧度，正为向下）。 */
  flap: number;
  time: number;
  alpha: number;
  /** 火尾长度倍率（释放冲出时拉长）。 */
  tail?: number;
  /** 整体朝向（弧度，0 头朝上，顺时针为正）。 */
  rot?: number;
}
export const WING_SPAN = 630;
const FEATHERS = 12;

/** 局部坐标（心口为原点，y 向下）换算成屏幕坐标。 */
export function birdPoint(p: BirdPose, lx: number, ly: number): [number, number] {
  const x = lx * p.sx,
    y = ly * p.sy;
  if (!p.rot) return [p.cx + x, p.cy + y];
  const cs = Math.cos(p.rot),
    sn = Math.sin(p.rot);
  return [p.cx + x * cs - y * sn, p.cy + x * sn + y * cs];
}

/** 结印时五个字落点：朱 雀 离 火 敕（局部坐标）。 */
export const BIRD_TARGETS: [number, number][] = [
  [-170, -95],
  [0, -128],
  [170, -95],
  [0, 175],
  [0, 0],
];

function featherLocal(k: number, i: number, s: number, flap: number, time: number): [number, number] {
  const t = i / (FEATHERS - 1);
  const a = ((-30 + 105 * Math.pow(t, 0.9)) * Math.PI) / 180 + flap * (1 - 0.45 * t);
  const L = 140 + 200 * Math.pow(1 - t, 0.8);
  let x = k * 36 + k * Math.cos(a) * L * s;
  let y = -28 + Math.sin(a) * L * s;
  y += 60 * s * s * (0.4 + 0.6 * (1 - t));
  const c = smoothstep(0.72, 1, s);
  x -= k * 26 * c * c;
  y += 46 * c * c;
  y += Math.sin(s * 6 + time * 10 + i * 0.9) * 6 * s;
  return [x, y];
}

/** 翼尖局部坐标，供火星发射使用。 */
export function wingTip(k: number, flap: number, time: number): [number, number] {
  return featherLocal(k, 0, 1, flap, time);
}

/** 先垫一层暗红墨烟（正常混合压暗背景），再叠三层火焰（暗红边、橙、白黄芯）。 */
export function tailPoint(p: BirdPose, t: number, s: number, off = 0): [number, number] {
  const deg = [-15, 0, 15][t],
    len = [280, 350, 280][t] * (p.tail ?? 1),
    ph = [0, 1.7, 3.1][t];
  const r = (deg * Math.PI) / 180;
  const sway =
    Math.sin(s * 7 * Math.sqrt(p.tail ?? 1) - p.time * 8 + ph) * 22 * s +
    Math.sin(s * 19 - p.time * 14 + off * 2.1 + ph) * 6 * s;
  const spread = off * 12 * s;
  return birdPoint(p, 40 * Math.sin(r) + Math.sin(r) * len * s + sway + spread, 40 + Math.cos(r) * len * s);
}

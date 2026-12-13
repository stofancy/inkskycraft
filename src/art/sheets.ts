import { artURL, spriteFrames } from './images';
import type { SpriteDef, SpriteSheet } from './types';

// 正式角色都是中心对齐的 4×4 循环动画。完整 sheet.json 包括切图诊断和逐帧数据，
// 由 tools/validate-art-load.mjs 在本地核对，首屏不必把这些报告当作脚本下载。
export function bindActorSheet(def: SpriteDef, directory: string, fps: number, poses?: readonly number[]): void {
  const draw = def.draw, frames = def.frames ?? 1;
  if (draw && frames > 1) def.draw = (ctx, frame) => draw(ctx, poses?.[frame] ?? frame % frames);
  def.sheet = { image: `art/${directory}/sheet.png`, columns: 4, rows: 4, count: 16, fps, mode: 'loop' };
  def.frames = def.sheet.count;
  def.pivot = [0, 0];
  delete def.image;
  delete def.imageScale;
  delete def.glow; // 旧画法的发光层与正式分镜轮廓不同。
}

/** 非碰撞贴图上各帧共同的透明边。保留画面大小、中心和挂点，不把空白上传到显卡。 */
export function trimActor(def: SpriteDef, trimX: number, trimY: number): void {
  const sheet = def.sheet!;
  sheet.trimX = trimX;
  sheet.trimY = trimY;
  const sx = 1 - trimX * 2 / 256, sy = 1 - trimY * 2 / 256;
  def.radius ??= Math.min(def.w,def.h)*.4;
  def.w *= sx;
  def.h *= sy;
  const fallback = def.draw;
  if (fallback) def.draw = (ctx,frame) => {
    ctx.save(); ctx.scale(sx,sy); fallback(ctx,frame); ctx.restore();
  };
}

/** 读取 sheet.mjs 的产物，保留元数据帧率、循环方式、关键帧与锚点。 */
export async function loadSheetSprite(id: string, directory: string, w: number, h = w): Promise<SpriteDef> {
  if (!Number.isFinite(w) || !Number.isFinite(h) || w <= 0 || h <= 0) throw new Error('精灵尺寸无效');
  const response = await fetch(artURL(`${directory}/sheet.json`));
  if (!response.ok) throw new Error(`分镜元数据读取失败：${directory} (${response.status})`);
  const m = await response.json();
  if (!Array.isArray(m.frameSize) || m.frameSize.length !== 2 || m.frameSize.some((v: number) => !Number.isFinite(v) || v <= 0)
    || !Array.isArray(m.anchorPixel) || m.anchorPixel.length !== 2 || m.anchorPixel.some((v: number) => !Number.isFinite(v))) throw new Error('分镜锚点元数据无效');
  const sheet: SpriteSheet = { image: `${directory}/sheet.png`, columns: m.columns, rows: m.rows, count: m.count,
    fps: m.fps, mode: m.mode, events: m.events };
  const def: SpriteDef = { id, w, h, sheet,
    pivot: [(m.anchorPixel[0] / m.frameSize[0] - .5) * w, (m.anchorPixel[1] / m.frameSize[1] - .5) * h],
    anchors: { root: [0, 0] }, radius: 0 };
  spriteFrames(def);
  return def;
}

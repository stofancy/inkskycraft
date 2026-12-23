import { publicURL } from '../core/assets';
import type { SpriteDef } from './types';

export type SpriteImages = Map<string, HTMLImageElement>;

/** 从模块所在的应用根目录加载，预览页和相对子路径部署共用。 */
export function artURL(path: string): string {
  if (!/^\/?art\//.test(path) || path.split('/').includes('..')) throw new Error(`资产路径须位于 public/art：${path}`);
  return publicURL(path);
}

export async function loadSpriteImages(defs: SpriteDef[], onProgress?: (p: number) => void): Promise<SpriteImages> {
  const paths = new Set<string>();
  for (const def of defs) {
    const count = spriteFrames(def);
    if (def.sheet) paths.add(def.sheet.image);
    else if (typeof def.image === 'string') paths.add(def.image);
    else if (def.image) for (const path of def.image.slice(0, count)) paths.add(path);
  }
  const images: SpriteImages = new Map();
  let done = 0;
  await Promise.all([...paths].map(async path => {
    // 小于原帧一半时 ImageBitmap 的采样与 img 不同，会改变透明边缘的碰撞遮罩。
    const image = new Image();
    // 浏览器默认只让十来张普通图片同时下，一百多张会排队好几秒。
    image.fetchPriority = 'high';
    try {
      image.src = artURL(path);
      await image.decode();
      images.set(path, image);
    } catch (error) {
      console.warn(`图片加载失败，使用绘制回退：${path}`, error);
    }
    onProgress?.(++done / paths.size);
  }));
  return images;
}

/** 烘焙与精灵预览共用图片来源和回退规则。画布原点仍为矩形中心。 */
export function drawSprite(ctx: CanvasRenderingContext2D, def: SpriteDef, frame: number, images: SpriteImages): void {
  const sheet = def.sheet;
  const path = sheet?.image ?? (typeof def.image === 'string' ? def.image : def.image?.[frame % def.image.length]);
  const image = path ? images.get(path) : undefined;
  const scale = def.imageScale?.[frame] ?? 1;
  if (image && sheet) {
    const index = ((Math.floor(frame) % sheet.count) + sheet.count) % sheet.count;
    const col = index % sheet.columns, row = Math.floor(index / sheet.columns);
    const x0 = Math.round(col * image.width / sheet.columns), x1 = Math.round((col + 1) * image.width / sheet.columns);
    const y0 = Math.round(row * image.height / sheet.rows), y1 = Math.round((row + 1) * image.height / sheet.rows);
    const dx = sheet.trimX ?? 0, dy = sheet.trimY ?? 0;
    ctx.drawImage(image, x0 + dx, y0 + dy, x1 - x0 - 2 * dx, y1 - y0 - 2 * dy, -def.w * scale / 2, -def.h * scale / 2, def.w * scale, def.h * scale);
  } else if (image && def.articulate) def.articulate(ctx, image, frame);
  else if (image) ctx.drawImage(image, -def.w * scale / 2, -def.h * scale / 2, def.w * scale, def.h * scale);
  else if (def.draw) def.draw(ctx, frame);
  else {
    ctx.fillStyle = '#ff00ff';
    ctx.fillRect(-def.w / 2, -def.h / 2, def.w, def.h);
    ctx.fillStyle = '#141414';
    ctx.fillRect(-def.w / 4, -def.h / 4, def.w / 2, def.h / 2);
  }
}

export function spriteFrames(def: SpriteDef): number {
  if (def.sheet) {
    const s = def.sheet;
    if (def.image || !Number.isInteger(s.columns) || s.columns < 1 || !Number.isInteger(s.rows) || s.rows < 1
      || !Number.isInteger(s.count) || s.count < 1 || s.count > s.columns * s.rows
      || !Number.isFinite(s.fps) || s.fps <= 0 || !['loop', 'once', 'pingpong'].includes(s.mode)
      || (def.frames !== undefined && def.frames !== s.count)) throw new Error(`精灵 ${def.id} 分镜元数据无效`);
    return s.count;
  }
  return def.frames ?? (Array.isArray(def.image) ? def.image.length : 1);
}

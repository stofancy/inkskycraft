import { ALL_SPRITES } from '../../src/art/index';
import { drawSprite, loadSpriteImages, spriteFrames } from '../../src/art/images';
import { bridgeLandscape, drawBridgeAnchor, drawBridgeLamp, drawPorterTorso } from '../../src/art/rescue-bridge';
import type { SpriteDef } from '../../src/art/types';

const MASK_CELL = 4;
const MASK_ALPHA = 90;

export interface BakedSpriteMeta {
  id: string;
  w: number;
  h: number;
  scale: number;
  frames: number;
  frameW: number;
  frameH: number;
  pivot: [number, number];
  anchors: Record<string, [number, number]>;
  radius: number;
  hasGlow: boolean;
  maskW: number;
  maskH: number;
  maskR: number;
  playback?: {
    fps: number;
    mode: string;
    count: number;
  };
}

export interface BakeResult {
  meta: BakedSpriteMeta;
  albedoPng: string;
  glowPng?: string;
  maskBase64: string;
}

function bytesToBase64(bytes: Uint8Array): string {
  let s = '';
  for (let i = 0; i < bytes.length; i++) s += String.fromCharCode(bytes[i]);
  return btoa(s);
}

function bakeMaskFromCanvas(
  ctx: CanvasRenderingContext2D,
  def: SpriteDef,
  frames: number,
  frameW: number,
  frameH: number,
): { maskW: number; maskH: number; maskR: number; mask: Uint8Array } {
  const maskW = Math.max(1, Math.ceil(def.w / MASK_CELL));
  const maskH = Math.max(1, Math.ceil(def.h / MASK_CELL));
  const mask = new Uint8Array(maskW * maskH);
  const pivot = def.pivot ?? [0, 0];
  let r2 = 0;
  const sx = frameW / def.w;
  const sy = frameH / def.h;

  for (let f = 0; f < frames; f++) {
    const img = ctx.getImageData(f * frameW, 0, frameW, frameH);
    const { data, width } = img;
    for (let cj = 0; cj < maskH; cj++) {
      const y0 = Math.max(0, Math.round(frameH / 2 + (-def.h / 2 + cj * MASK_CELL) * sy));
      const y1 = Math.min(frameH, Math.max(y0 + 1, Math.round(frameH / 2 + (-def.h / 2 + (cj + 1) * MASK_CELL) * sy)));
      const fy = Math.max(
        Math.abs(-def.h / 2 + cj * MASK_CELL - pivot[1]),
        Math.abs(-def.h / 2 + (cj + 1) * MASK_CELL - pivot[1]),
      );
      for (let ci = 0; ci < maskW; ci++) {
        if (mask[cj * maskW + ci]) continue;
        const x0 = Math.max(0, Math.round(frameW / 2 + (-def.w / 2 + ci * MASK_CELL) * sx));
        const x1 = Math.min(frameW, Math.max(x0 + 1, Math.round(frameW / 2 + (-def.w / 2 + (ci + 1) * MASK_CELL) * sx)));
        let solid = false;
        for (let y = y0; y < y1 && !solid; y++) {
          for (let x = x0, k = (y * width + x0) * 4 + 3; x < x1; x++, k += 4) {
            if (data[k] >= MASK_ALPHA) {
              solid = true;
              break;
            }
          }
        }
        if (!solid) continue;
        mask[cj * maskW + ci] = 1;
        const fx = Math.max(
          Math.abs(-def.w / 2 + ci * MASK_CELL - pivot[0]),
          Math.abs(-def.w / 2 + (ci + 1) * MASK_CELL - pivot[0]),
        );
        r2 = Math.max(r2, fx * fx + fy * fy);
      }
    }
  }
  return { maskW, maskH, maskR: Math.sqrt(r2), mask };
}

async function bakeSprites(ids: string[] | null, scale = 2): Promise<{
  sprites: BakeResult[];
  extras: Record<string, string>;
}> {
  const wanted = ids ? new Set(ids) : null;
  const defs = wanted ? ALL_SPRITES.filter(d => wanted.has(d.id)) : ALL_SPRITES;
  const images = await loadSpriteImages(defs);
  const results: BakeResult[] = [];

  for (const def of defs) {
    const frames = spriteFrames(def);
    const frameW = Math.max(2, Math.ceil(def.w * scale));
    const frameH = Math.max(2, Math.ceil(def.h * scale));
    const c = document.createElement('canvas');
    c.width = frameW * frames;
    c.height = frameH;
    const ctx = c.getContext('2d', { willReadFrequently: true })!;
    ctx.imageSmoothingEnabled = true;
    ctx.imageSmoothingQuality = 'high';

    for (let f = 0; f < frames; f++) {
      ctx.save();
      ctx.beginPath();
      ctx.rect(f * frameW, 0, frameW, frameH);
      ctx.clip();
      ctx.translate(f * frameW + frameW / 2, frameH / 2);
      ctx.scale(frameW / def.w, frameH / def.h);
      drawSprite(ctx, def, f, images);
      ctx.restore();
    }

    const maskInfo = bakeMaskFromCanvas(ctx, def, frames, frameW, frameH);
    const albedoPng = c.toDataURL('image/png').split(',')[1];

    let glowPng: string | undefined;
    if (def.glow) {
      const gc = document.createElement('canvas');
      gc.width = frameW * frames;
      gc.height = frameH;
      const gctx = gc.getContext('2d')!;
      gctx.imageSmoothingEnabled = true;
      gctx.imageSmoothingQuality = 'high';
      for (let f = 0; f < frames; f++) {
        gctx.save();
        gctx.beginPath();
        gctx.rect(f * frameW, 0, frameW, frameH);
        gctx.clip();
        gctx.translate(f * frameW + frameW / 2, frameH / 2);
        gctx.scale(frameW / def.w, frameH / def.h);
        def.glow(gctx, f);
        gctx.restore();
      }
      glowPng = gc.toDataURL('image/png').split(',')[1];
    }

    results.push({
      meta: {
        id: def.id,
        w: def.w,
        h: def.h,
        scale,
        frames,
        frameW,
        frameH,
        pivot: def.pivot ?? [0, 0],
        anchors: def.anchors ?? {},
        radius: def.radius ?? Math.min(def.w, def.h) * 0.32,
        hasGlow: Boolean(glowPng),
        maskW: maskInfo.maskW,
        maskH: maskInfo.maskH,
        maskR: Number(maskInfo.maskR.toFixed(2)),
        playback: def.sheet
          ? { fps: def.sheet.fps, mode: def.sheet.mode, count: def.sheet.count }
          : undefined,
      },
      albedoPng,
      glowPng,
      maskBase64: bytesToBase64(maskInfo.mask),
    });
  }

  // Bake rescue bridge art assets directly from src/art/rescue-bridge.ts
  const extras: Record<string, string> = {};
  const landscape = bridgeLandscape();
  extras['bridge_landscape.png'] = landscape.toDataURL('image/png').split(',')[1];

  // Bank lanterns (left/right x unlit/lit)
  for (const [name, bx, lit] of [
    ['bridge_anchor_left.png', 235, false],
    ['bridge_anchor_left_lit.png', 235, true],
    ['bridge_anchor_right.png', 665, false],
    ['bridge_anchor_right_lit.png', 665, true],
  ] as const) {
    const ac = document.createElement('canvas');
    ac.width = 240;
    ac.height = 240;
    const actx = ac.getContext('2d')!;
    actx.save();
    actx.translate(120 - bx, 130 - 760);
    drawBridgeAnchor(actx, bx, 760, lit, 0.2);
    actx.restore();
    extras[name] = ac.toDataURL('image/png').split(',')[1];
  }

  // Three distinct bridge workers (idle/walk torso + lantern)
  for (let i = 0; i < 3; i++) {
    const wc = document.createElement('canvas');
    wc.width = 96;
    wc.height = 128;
    const wctx = wc.getContext('2d')!;
    wctx.save();
    wctx.translate(48, 86);
    wctx.scale(1.6, 1.6);
    drawPorterTorso(wctx, i, 0, 1);
    drawBridgeLamp(wctx, 11, -18, 18, i * 0.3, false);
    wctx.restore();
    extras[`bridge_worker_${i}.png`] = wc.toDataURL('image/png').split(',')[1];
  }

  return { sprites: results, extras };
}

(window as unknown as { __bakeGodotAssets: typeof bakeSprites }).__bakeGodotAssets = bakeSprites;

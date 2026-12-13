// 把 SpriteDef 烘焙进分页 albedo TEXTURE_2D_ARRAY 与独立紧凑 glow TEXTURE_2D_ARRAY：
// 1. 同源分镜家族共享 UV 与比例重采样遮罩；2. PNG 帧按源像素尺寸封顶防超采样爆显存；
// 3. glow 独立紧凑装箱（直省 ~98% 发光显存）；4. 非敌机与全部 glow 直传 canvas 零 getImageData 回读。
import type { SpriteDef } from '../art/types';
import { drawSprite, loadSpriteImages, spriteFrames } from '../art/images';
import type { GL } from './util';

export interface GlowRect { layer: number; u0: number; v0: number; u1: number; v1: number }
export interface SpriteFrame { layer: number; u0: number; v0: number; u1: number; v1: number; glow?: GlowRect }
export interface SpriteInfo {
  id: string;
  w: number;
  h: number;
  pivot: [number, number];
  frames: SpriteFrame[];
  anchors: Record<string, [number, number]>;
  radius: number;
  glow: boolean;
  /** 粗粒度碰撞遮罩：格边长 MASK_CELL 逻辑单位，行优先，多帧取并集。 */
  mask: Uint8Array;
  maskW: number;
  maskH: number;
  /** 实心格到精灵中心的最大距离（逻辑单位）。 */
  maskR: number;
  maskSize?: [number, number];
  maskPivot?: [number, number];
}

export const MASK_CELL = 4;
// 低端/老 WebGL2 驱动对单张大型 2D Array 显存块敏感，按页拆分保稳定。
export const ATLAS_PAGE_LAYERS = 2;

const NO_MASK_PREFIX = [
  'letter_', 'sky_', 'fx_', 'player', 'companion_', 'joint_',
  'skill_part_', 'heavy_', 'paper_decoy', 'item_', 'story_', 'pd-scan-guide', '__missing',
];

function needsMask(def: SpriteDef): boolean {
  if (def.maskSource) return true;
  const id = def.id;
  for (let i = 0; i < NO_MASK_PREFIX.length; i++) {
    if (id.startsWith(NO_MASK_PREFIX[i])) return false;
  }
  return true;
}

/** 从已按 2× 遮罩分辨率（每逻辑 2px）降采样的微型缓冲合并碰撞遮罩，将回读字节压缩 16×~64×。 */
function bakeMaskDownsampled(info: SpriteInfo, data: Uint8ClampedArray, bw: number, bh: number): void {
  const { maskW, maskH, mask } = info;
  const [w, h] = info.maskSize ?? [info.w, info.h];
  const [px, py] = info.maskPivot ?? info.pivot;
  // 2×2 子像素采样对应 1 个 MASK_CELL(4px) 逻辑格；降采样阈值 20 贴合原单像素 alpha>=90 边缘判定
  const ALPHA_THRESH = 20;
  for (let cj = 0; cj < maskH; cj++) {
    const y0 = Math.min(bh - 1, cj * 2);
    const y1 = Math.min(bh, y0 + 2);
    for (let ci = 0; ci < maskW; ci++) {
      if (mask[cj * maskW + ci]) continue;
      const x0 = Math.min(bw - 1, ci * 2);
      const x1 = Math.min(bw, x0 + 2);
      let solid = false;
      for (let y = y0; y < y1 && !solid; y++) {
        for (let x = x0, k = (y * bw + x0) * 4 + 3; x < x1; x++, k += 4) {
          if (data[k] >= ALPHA_THRESH) { solid = true; break; }
        }
      }
      if (!solid) continue;
      mask[cj * maskW + ci] = 1;
      const fx = Math.max(Math.abs(-w / 2 + ci * MASK_CELL - px), Math.abs(-w / 2 + (ci + 1) * MASK_CELL - px));
      const fy = Math.max(Math.abs(-h / 2 + cj * MASK_CELL - py), Math.abs(-h / 2 + (cj + 1) * MASK_CELL - py));
      info.maskR = Math.max(info.maskR, Math.hypot(fx, fy));
    }
  }
}

/** 按比例重采样共享同源分镜的碰撞遮罩（免去重复绘制和像素回读）。 */
function remapMask(dst: SpriteInfo, src: SpriteInfo): void {
  const { maskW, maskH, mask } = dst;
  const [w, h] = dst.maskSize ?? [dst.w, dst.h];
  const [px, py] = dst.maskPivot ?? dst.pivot;
  const sw = src.maskW, sh = src.maskH, sm = src.mask;
  if (!sw || !sh) return;
  for (let cj = 0; cj < maskH; cj++) {
    const sy = Math.min(sh - 1, Math.floor(((cj + 0.5) / maskH) * sh));
    for (let ci = 0; ci < maskW; ci++) {
      const sx = Math.min(sw - 1, Math.floor(((ci + 0.5) / maskW) * sw));
      if (!sm[sy * sw + sx]) continue;
      mask[cj * maskW + ci] = 1;
      const fx = Math.max(Math.abs(-w / 2 + ci * MASK_CELL - px), Math.abs(-w / 2 + (ci + 1) * MASK_CELL - px));
      const fy = Math.max(Math.abs(-h / 2 + cj * MASK_CELL - py), Math.abs(-h / 2 + (cj + 1) * MASK_CELL - py));
      dst.maskR = Math.max(dst.maskR, Math.hypot(fx, fy));
    }
  }
}

const MISSING: SpriteDef = {
  id: '__missing',
  w: 40,
  h: 40,
  draw(ctx) {
    ctx.fillStyle = '#ff00ff';
    ctx.fillRect(-20, -20, 40, 40);
    ctx.strokeStyle = '#000';
    ctx.lineWidth = 3;
    ctx.beginPath();
    ctx.moveTo(-20, -20); ctx.lineTo(20, 20); ctx.moveTo(20, -20); ctx.lineTo(-20, 20);
    ctx.stroke();
  },
};

interface PackJob {
  def: SpriteDef;
  frame: number;
  kind: 'albedo' | 'glow';
  pw: number;
  ph: number;
  drawW: number;
  drawH: number;
  x: number;
  y: number;
  layer: number;
}

function packJobs(jobs: PackJob[], maxTex: number, groupScenery = false): { texSize: number; layers: number } {
  if (!jobs.length) return { texSize: 16, layers: 1 };
  // 背景景物（sky_*）优先连续装入同一物理页，消除多页交替导致的景物层数十次 drawCall 拆分
  if (groupScenery) {
    jobs.sort((a, b) => {
      const sa = a.def.id.startsWith('sky_') ? 0 : 1;
      const sb = b.def.id.startsWith('sky_') ? 0 : 1;
      return sa !== sb ? sa - sb : b.ph - a.ph;
    });
  } else {
    jobs.sort((a, b) => b.ph - a.ph);
  }
  let maxDim = 0, area = 0;
  for (let i = 0; i < jobs.length; i++) {
    const j = jobs[i];
    if (j.pw > maxDim) maxDim = j.pw;
    if (j.ph > maxDim) maxDim = j.ph;
    area += j.pw * j.ph;
  }
  let texSize = 256;
  while (texSize < maxTex && (texSize < maxDim || texSize * texSize < area * 1.35)) texSize <<= 1;
  texSize = Math.min(texSize, maxTex);
  let layer = 0, x = 0, y = 0, rowH = 0;
  for (let i = 0; i < jobs.length; i++) {
    const j = jobs[i];
    if (j.pw > texSize || j.ph > texSize) throw new Error(`精灵 ${j.def.id} 超出图集尺寸`);
    if (x + j.pw > texSize) { x = 0; y += rowH; rowH = 0; }
    if (y + j.ph > texSize) { layer++; x = 0; y = 0; rowH = 0; }
    j.x = x; j.y = y; j.layer = layer;
    x += j.pw;
    if (j.ph > rowH) rowH = j.ph;
  }
  return { texSize, layers: layer + 1 };
}

export class Atlas {
  readonly map = new Map<string, SpriteInfo>();
  albedo!: WebGLTexture;
  glow!: WebGLTexture;
  readonly pages: { albedo: WebGLTexture; glow: WebGLTexture }[] = [];
  private warned = new Set<string>();

  constructor(readonly gl: GL) {}

  /** 烘焙全部精灵。scale = 纹理像素/逻辑单位。onProgress(0..1)。 */
  async build(defs: SpriteDef[], scale: number, onProgress?: (p: number) => void): Promise<void> {
    const gl = this.gl;
    const PAD = 8;
    const list = [...defs.filter((d) => !d.id.startsWith('preview_')), MISSING];
    const images = await loadSpriteImages([...list, ...list.flatMap((def) => def.maskSource ? [def.maskSource] : [])]);

    // 按同源分镜家族去重：仅烘焙一次，同族其余敌机共享图集 UV 并按比例重采样碰撞遮罩
    const sheetCanonical = new Map<string, SpriteDef>();
    const aliases: { def: SpriteDef; canonical: SpriteDef }[] = [];
    const uniqueDefs: SpriteDef[] = [];
    for (const def of list) {
      const sh = def.sheet;
      const key = sh && !def.glow && !def.maskSource && images.has(sh.image)
        ? `${sh.image}|${sh.columns}|${sh.rows}|${sh.count}|${def.imageFilter ?? ''}|${def.textureScale ?? ''}`
        : '';
      if (key) {
        const canon = sheetCanonical.get(key);
        if (canon) { aliases.push({ def, canonical: canon }); continue; }
        sheetCanonical.set(key, def);
      }
      uniqueDefs.push(def);
    }

    const albJobs: PackJob[] = [];
    const glowJobs: PackJob[] = [];
    for (const def of uniqueDefs) {
      const n = spriteFrames(def);
      if (!Number.isInteger(n) || n < 1) throw new Error(`精灵 ${def.id} 帧数无效`);
      const density = Math.max(scale, def.textureScale ?? scale);
      let drawW = Math.ceil(def.w * density);
      let drawH = Math.ceil(def.h * density);
      // PNG 分镜/静图不超越源像素尺寸放大，避免超采样白占数倍显存
      if (def.sheet) {
        const img = images.get(def.sheet.image);
        if (img) {
          drawW = Math.min(drawW, Math.ceil(img.width / def.sheet.columns));
          drawH = Math.min(drawH, Math.ceil(img.height / def.sheet.rows));
        }
      } else if (typeof def.image === 'string') {
        const img = images.get(def.image);
        if (img) {
          drawW = Math.min(drawW, img.width);
          drawH = Math.min(drawH, img.height);
        }
      }
      drawW = Math.max(1, drawW);
      drawH = Math.max(1, drawH);
      const pw = drawW + PAD * 2, ph = drawH + PAD * 2;
      for (let f = 0; f < n; f++) {
        albJobs.push({ def, frame: f, kind: 'albedo', pw, ph, drawW, drawH, x: 0, y: 0, layer: 0 });
        if (def.glow) glowJobs.push({ def, frame: f, kind: 'glow', pw, ph, drawW, drawH, x: 0, y: 0, layer: 0 });
      }
    }

    const maxTex = Math.min(gl.getParameter(gl.MAX_TEXTURE_SIZE) as number, 4096);
    const albPack = packJobs(albJobs, maxTex, true);
    const glowPack = packJobs(glowJobs, maxTex, false);

    const aniso = gl.getExtension('EXT_texture_filter_anisotropic');
    const mk = (size: number, depth: number) => {
      const t = gl.createTexture()!;
      const levels = Math.floor(Math.log2(size)) + 1;
      gl.bindTexture(gl.TEXTURE_2D_ARRAY, t);
      gl.texStorage3D(gl.TEXTURE_2D_ARRAY, levels, gl.SRGB8_ALPHA8, size, size, depth);
      gl.texParameteri(gl.TEXTURE_2D_ARRAY, gl.TEXTURE_MIN_FILTER, gl.LINEAR_MIPMAP_LINEAR);
      gl.texParameteri(gl.TEXTURE_2D_ARRAY, gl.TEXTURE_MAG_FILTER, gl.LINEAR);
      gl.texParameteri(gl.TEXTURE_2D_ARRAY, gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE);
      gl.texParameteri(gl.TEXTURE_2D_ARRAY, gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE);
      if (aniso) gl.texParameterf(gl.TEXTURE_2D_ARRAY, aniso.TEXTURE_MAX_ANISOTROPY_EXT, 4);
      return t;
    };

    for (const page of this.pages) gl.deleteTexture(page.albedo);
    if (this.glow) gl.deleteTexture(this.glow);
    this.pages.length = 0;

    // glow 独立紧凑装箱，全图集共享同一张极小 2D Array（通常仅 1024²/2048²×1，立省 ~98% 发光显存）
    this.glow = mk(glowPack.texSize, glowPack.layers);
    for (let first = 0; first < albPack.layers; first += ATLAS_PAGE_LAYERS) {
      const depth = Math.min(ATLAS_PAGE_LAYERS, albPack.layers - first);
      this.pages.push({ albedo: mk(albPack.texSize, depth), glow: this.glow });
    }
    this.albedo = this.pages[0].albedo;
    this.map.clear();

    const makeInfo = (def: SpriteDef): SpriteInfo => {
      const collision = def.maskSource ?? def;
      const useMask = needsMask(def);
      const mw = useMask ? Math.ceil(collision.w / MASK_CELL) : 0;
      const mh = useMask ? Math.ceil(collision.h / MASK_CELL) : 0;
      return {
        id: def.id,
        w: def.w,
        h: def.h,
        pivot: def.pivot ?? [0, 0],
        frames: [],
        anchors: def.anchors ?? {},
        radius: def.radius ?? Math.min(def.w, def.h) * 0.4,
        glow: !!def.glow,
        mask: new Uint8Array(mw * mh),
        maskW: mw,
        maskH: mh,
        maskR: 0,
        maskSize: [collision.w, collision.h],
        maskPivot: collision.pivot ?? [0, 0],
      };
    };

    const canvas = document.createElement('canvas');
    const ctx = canvas.getContext('2d', { willReadFrequently: true })!;
    let maskCanvas: HTMLCanvasElement | null = null;
    let maskCtx: CanvasRenderingContext2D | null = null;

    const restoreUploadState = () => {
      gl.pixelStorei(gl.UNPACK_PREMULTIPLY_ALPHA_WEBGL, true);
      gl.pixelStorei(gl.UNPACK_FLIP_Y_WEBGL, false);
    };
    restoreUploadState();

    const allJobs = [...albJobs, ...glowJobs];
    let last = performance.now();

    for (let i = 0; i < allJobs.length; i++) {
      const j = allJobs[i];
      if (canvas.width < j.pw || canvas.height < j.ph) {
        canvas.width = Math.max(canvas.width, j.pw);
        canvas.height = Math.max(canvas.height, j.ph);
      }
      let info = this.map.get(j.def.id);
      if (!info) {
        info = makeInfo(j.def);
        this.map.set(j.def.id, info);
      }

      const sx = j.drawW / j.def.w;
      const sy = j.drawH / j.def.h;
      ctx.setTransform(1, 0, 0, 1, 0, 0);
      ctx.globalAlpha = 1;
      ctx.globalCompositeOperation = 'source-over';
      ctx.filter = 'none';
      ctx.clearRect(0, 0, j.pw, j.ph);
      if (j.kind === 'glow') { ctx.fillStyle = '#000'; ctx.fillRect(0, 0, j.pw, j.ph); }
      ctx.save();
      ctx.setTransform(sx, 0, 0, sy, j.pw / 2, j.ph / 2);
      ctx.beginPath();
      ctx.rect(-j.def.w / 2, -j.def.h / 2, j.def.w, j.def.h);
      ctx.clip();
      try {
        if (j.kind === 'albedo') drawSprite(ctx, j.def, j.frame, images);
        else j.def.glow!.call(j.def, ctx, j.frame);
      } catch (e) {
        console.error(`精灵 ${j.def.id} 绘制失败`, e);
      }
      ctx.restore();

      const targetTex = j.kind === 'albedo' ? this.pages[Math.floor(j.layer / ATLAS_PAGE_LAYERS)].albedo : this.glow;
      const targetLayer = j.kind === 'albedo' ? j.layer % ATLAS_PAGE_LAYERS : j.layer;
      gl.bindTexture(gl.TEXTURE_2D_ARRAY, targetTex);

      // 全部精灵（含敌机与发光）直接从 Canvas 上传 GPU，零全分辨率像素回读
      gl.pixelStorei(gl.UNPACK_ROW_LENGTH, canvas.width);
      gl.texSubImage3D(gl.TEXTURE_2D_ARRAY, 0, j.x, j.y, targetLayer, j.pw, j.ph, 1, gl.RGBA, gl.UNSIGNED_BYTE, canvas);

      const needBake = j.kind === 'albedo' && !j.def.maskSource && info.maskW > 0;
      if (needBake) {
        // 降采样到 2× 遮罩分辨率（每逻辑格 2×2 像素），回读数据量缩小 16×~64×
        const bw = info.maskW * 2, bh = info.maskH * 2;
        if (!maskCanvas) {
          maskCanvas = document.createElement('canvas');
          maskCtx = maskCanvas.getContext('2d', { willReadFrequently: true })!;
        }
        if (maskCanvas.width < bw || maskCanvas.height < bh) {
          maskCanvas.width = Math.max(maskCanvas.width, bw);
          maskCanvas.height = Math.max(maskCanvas.height, bh);
        }
        maskCtx!.setTransform(1, 0, 0, 1, 0, 0);
        maskCtx!.clearRect(0, 0, bw, bh);
        maskCtx!.drawImage(canvas, PAD, PAD, j.drawW, j.drawH, 0, 0, bw, bh);
        bakeMaskDownsampled(info, maskCtx!.getImageData(0, 0, bw, bh).data, bw, bh);
      }

      if (j.kind === 'albedo' && j.frame === 0 && j.def.maskSource) {
        const source = j.def.maskSource;
        const bw = info.maskW * 2, bh = info.maskH * 2;
        const msx = bw / source.w, msy = bh / source.h;
        if (!maskCanvas) {
          maskCanvas = document.createElement('canvas');
          maskCtx = maskCanvas.getContext('2d', { willReadFrequently: true })!;
        }
        if (maskCanvas.width < bw || maskCanvas.height < bh) {
          maskCanvas.width = Math.max(maskCanvas.width, bw);
          maskCanvas.height = Math.max(maskCanvas.height, bh);
        }
        const mFrames = spriteFrames(source);
        for (let frame = 0; frame < mFrames; frame++) {
          maskCtx!.setTransform(1, 0, 0, 1, 0, 0);
          maskCtx!.clearRect(0, 0, bw, bh);
          maskCtx!.save();
          maskCtx!.setTransform(msx, 0, 0, msy, bw / 2, bh / 2);
          maskCtx!.beginPath();
          maskCtx!.rect(-source.w / 2, -source.h / 2, source.w, source.h);
          maskCtx!.clip();
          drawSprite(maskCtx!, source, frame, images);
          maskCtx!.restore();
          bakeMaskDownsampled(info, maskCtx!.getImageData(0, 0, bw, bh).data, bw, bh);
        }
      }

      if (j.kind === 'albedo') {
        const inv = 1 / albPack.texSize;
        const prev = info.frames[j.frame];
        info.frames[j.frame] = {
          layer: j.layer,
          u0: (j.x + PAD) * inv,
          v0: (j.y + PAD) * inv,
          u1: (j.x + j.pw - PAD) * inv,
          v1: (j.y + j.ph - PAD) * inv,
          glow: prev?.glow,
        };
      } else {
        const inv = 1 / glowPack.texSize;
        const fr = info.frames[j.frame];
        if (fr) {
          fr.glow = {
            layer: j.layer,
            u0: (j.x + PAD) * inv,
            v0: (j.y + PAD) * inv,
            u1: (j.x + j.pw - PAD) * inv,
            v1: (j.y + j.ph - PAD) * inv,
          };
        }
      }

      if (performance.now() - last > 30) {
        gl.pixelStorei(gl.UNPACK_ROW_LENGTH, 0);
        gl.pixelStorei(gl.UNPACK_PREMULTIPLY_ALPHA_WEBGL, false);
        onProgress?.(i / allJobs.length);
        await new Promise((r) => setTimeout(r, 0));
        restoreUploadState();
        last = performance.now();
      }
    }

    // 注册同源分镜别名（零显存额外开销 + 比例重采样碰撞遮罩）
    for (const { def, canonical } of aliases) {
      const canonInfo = this.map.get(canonical.id);
      if (!canonInfo) continue;
      const info = makeInfo(def);
      info.frames = canonInfo.frames;
      if (info.maskW > 0) remapMask(info, canonInfo);
      this.map.set(def.id, info);
    }

    gl.pixelStorei(gl.UNPACK_ROW_LENGTH, 0);
    gl.pixelStorei(gl.UNPACK_PREMULTIPLY_ALPHA_WEBGL, false);
    canvas.width = canvas.height = 0;
    if (maskCanvas) maskCanvas.width = maskCanvas.height = 0;

    for (const page of this.pages) {
      gl.bindTexture(gl.TEXTURE_2D_ARRAY, page.albedo);
      gl.generateMipmap(gl.TEXTURE_2D_ARRAY);
    }
    gl.bindTexture(gl.TEXTURE_2D_ARRAY, this.glow);
    gl.generateMipmap(gl.TEXTURE_2D_ARRAY);
    onProgress?.(1);
  }

  get(id: string): SpriteInfo {
    const s = this.map.get(id);
    if (s) return s;
    if (!this.warned.has(id)) {
      this.warned.add(id);
      console.warn(`缺少精灵: ${id}`);
    }
    return this.map.get('__missing')!;
  }

  has(id: string): boolean {
    return this.map.has(id);
  }
}

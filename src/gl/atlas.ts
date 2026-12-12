// 把 SpriteDef 烘焙进两张独立装箱的 TEXTURE_2D_ARRAY（albedo + 紧凑 glow）：
// 1. 同 sheet.image 家族共享图集 UV（立省 112 帧）；2. PNG 帧不超原图分辨率放大；
// 3. glow 独立紧凑装箱（VRAM 降 70%+）；4. 仅敌机按需抽帧 bakeMask，其余直传 canvas 零 getImageData 回读。
import type { SpriteDef } from '../art/types';
import { drawSprite, loadSpriteImages, spriteFrames } from '../art/images';
import type { GL } from './util';

interface GlowRect { layer: number; u0: number; v0: number; u1: number; v1: number }
interface SpriteFrame { layer: number; u0: number; v0: number; u1: number; v1: number; glow?: GlowRect }
export interface SpriteInfo {
  id: string;
  w: number;
  h: number;
  pivot: [number, number];
  frames: SpriteFrame[];
  anchors: Record<string, [number, number]>;
  radius: number;
  glow: boolean;
  sheet?: SpriteDef['sheet'];
  mask: Uint8Array;
  maskW: number;
  maskH: number;
  maskR: number;
}

export const MASK_CELL = 4;
const MASK_ALPHA = 90;

function bakeMask(info: SpriteInfo, data: Uint8ClampedArray, pw: number, ph: number, sx: number, sy: number): void {
  const { maskW, maskH, w, h, mask } = info;
  for (let cj = 0; cj < maskH; cj++) {
    const y0 = Math.max(0, Math.round(ph / 2 + (-h / 2 + cj * MASK_CELL) * sy));
    const y1 = Math.min(ph, Math.max(y0 + 1, Math.round(ph / 2 + (-h / 2 + (cj + 1) * MASK_CELL) * sy)));
    for (let ci = 0; ci < maskW; ci++) {
      if (mask[cj * maskW + ci]) continue;
      const x0 = Math.max(0, Math.round(pw / 2 + (-w / 2 + ci * MASK_CELL) * sx));
      const x1 = Math.min(pw, Math.max(x0 + 1, Math.round(pw / 2 + (-w / 2 + (ci + 1) * MASK_CELL) * sx)));
      let solid = false;
      for (let y = y0; y < y1 && !solid; y++) {
        for (let x = x0, k = (y * pw + x0) * 4 + 3; x < x1; x++, k += 4) {
          if (data[k] >= MASK_ALPHA) { solid = true; break; }
        }
      }
      if (!solid) continue;
      mask[cj * maskW + ci] = 1;
      const fx = Math.max(Math.abs(-w / 2 + ci * MASK_CELL - info.pivot[0]), Math.abs(-w / 2 + (ci + 1) * MASK_CELL - info.pivot[0]));
      const fy = Math.max(Math.abs(-h / 2 + cj * MASK_CELL - info.pivot[1]), Math.abs(-h / 2 + (cj + 1) * MASK_CELL - info.pivot[1]));
      info.maskR = Math.max(info.maskR, Math.hypot(fx, fy));
    }
  }
}

/** 按比例重采样共享同源分镜的碰撞遮罩（免去重复绘制和像素回读）。 */
function remapMask(dst: SpriteInfo, src: SpriteInfo): void {
  const { maskW, maskH, w, h, mask } = dst;
  const sw = src.maskW, sh = src.maskH, sm = src.mask;
  for (let cj = 0; cj < maskH; cj++) {
    const sy = Math.min(sh - 1, Math.floor((cj + 0.5) / maskH * sh));
    for (let ci = 0; ci < maskW; ci++) {
      const sx = Math.min(sw - 1, Math.floor((ci + 0.5) / maskW * sw));
      if (!sm[sy * sw + sx]) continue;
      mask[cj * maskW + ci] = 1;
      const fx = Math.max(Math.abs(-w / 2 + ci * MASK_CELL - dst.pivot[0]), Math.abs(-w / 2 + (ci + 1) * MASK_CELL - dst.pivot[0]));
      const fy = Math.max(Math.abs(-h / 2 + cj * MASK_CELL - dst.pivot[1]), Math.abs(-h / 2 + (cj + 1) * MASK_CELL - dst.pivot[1]));
      dst.maskR = Math.max(dst.maskR, Math.hypot(fx, fy));
    }
  }
}

const MISSING: SpriteDef = {
  id: '__missing', w: 40, h: 40,
  draw(ctx) {
    ctx.fillStyle = '#ff00ff'; ctx.fillRect(-20, -20, 40, 40);
    ctx.strokeStyle = '#000'; ctx.lineWidth = 3;
    ctx.beginPath(); ctx.moveTo(-20, -20); ctx.lineTo(20, 20); ctx.moveTo(20, -20); ctx.lineTo(-20, 20); ctx.stroke();
  },
};

interface PackJob {
  def: SpriteDef; frame: number; kind: 'albedo' | 'glow';
  pw: number; ph: number; drawW: number; drawH: number;
  x: number; y: number; layer: number;
}

function packJobs(jobs: PackJob[], maxTex: number): { texSize: number; layers: number } {
  if (!jobs.length) return { texSize: 16, layers: 1 };
  jobs.sort((a, b) => b.ph - a.ph);
  let maxDim = 0, area = 0;
  for (const j of jobs) { maxDim = Math.max(maxDim, j.pw, j.ph); area += j.pw * j.ph; }
  // 根据实际所需面积选择最小 2 次幂贴图边长，避免 glow 少量贴图白占 4096²
  let texSize = 512;
  while (texSize < maxTex && (texSize < maxDim || texSize * texSize < area * 1.35)) texSize <<= 1;
  texSize = Math.min(texSize, maxTex);
  let layer = 0, x = 0, y = 0, rowH = 0;
  for (const j of jobs) {
    if (j.pw > texSize || j.ph > texSize) throw new Error(`精灵 ${j.def.id} 超出图集尺寸`);
    if (x + j.pw > texSize) { x = 0; y += rowH; rowH = 0; }
    if (y + j.ph > texSize) { layer++; x = 0; y = 0; rowH = 0; }
    j.x = x; j.y = y; j.layer = layer;
    x += j.pw;
    rowH = Math.max(rowH, j.ph);
  }
  return { texSize, layers: layer + 1 };
}

export class Atlas {
  readonly map = new Map<string, SpriteInfo>();
  albedo!: WebGLTexture;
  glow!: WebGLTexture;
  private warned = new Set<string>();

  // 独立图集默认保留所有遮罩。主游戏可按碰撞需求筛选，避免无用的像素回读。
  constructor(readonly gl: GL, private readonly needsMask: (id: string) => boolean = () => true) {}

  async build(defs: SpriteDef[], scale: number, onProgress?: (p: number) => void): Promise<void> {
    const gl = this.gl;
    const PAD = 8;
    const list = [...defs.filter((d) => !d.id.startsWith('preview_')), MISSING];
    const images = await loadSpriteImages(list);

    // 按 sheet.image 去重：同源分镜家族仅烘焙一次，其余同族敌机共享 UV 与比例遮罩
    const sheetCanonical = new Map<string, SpriteDef>();
    const aliases: { def: SpriteDef; canonical: SpriteDef }[] = [];
    const uniqueDefs: SpriteDef[] = [];
    for (const def of list) {
      const sh = def.sheet;
      const key = sh && !def.glow && images.has(sh.image) ? `${sh.image}|${sh.columns}|${sh.rows}|${sh.count}` : '';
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
      let targetW = Math.ceil(def.w * scale);
      let targetH = Math.ceil(def.h * scale);
      // PNG 分镜/图片不超越源像素尺寸放大（防止 256px 源图在 4K 屏膨胀 9 倍占显存）
      if (def.sheet) {
        const img = images.get(def.sheet.image);
        if (img) {
          targetW = Math.min(targetW, Math.ceil(img.width / def.sheet.columns));
          targetH = Math.min(targetH, Math.ceil(img.height / def.sheet.rows));
        }
      } else if (typeof def.image === 'string') {
        const img = images.get(def.image);
        if (img) { targetW = Math.min(targetW, img.width); targetH = Math.min(targetH, img.height); }
      }
      const pw = targetW + PAD * 2, ph = targetH + PAD * 2;
      for (let f = 0; f < n; f++) {
        albJobs.push({ def, frame: f, kind: 'albedo', pw, ph, drawW: targetW, drawH: targetH, x: 0, y: 0, layer: 0 });
        if (def.glow) glowJobs.push({ def, frame: f, kind: 'glow', pw, ph, drawW: targetW, drawH: targetH, x: 0, y: 0, layer: 0 });
      }
    }

    const maxTex = Math.min(gl.getParameter(gl.MAX_TEXTURE_SIZE) as number, 4096);
    const albPack = packJobs(albJobs, maxTex);
    const glowPack = packJobs(glowJobs, maxTex);

    const mk = (size: number, layers: number) => {
      const t = gl.createTexture()!;
      const levels = Math.floor(Math.log2(size)) + 1;
      gl.bindTexture(gl.TEXTURE_2D_ARRAY, t);
      gl.texStorage3D(gl.TEXTURE_2D_ARRAY, levels, gl.SRGB8_ALPHA8, size, size, layers);
      gl.texParameteri(gl.TEXTURE_2D_ARRAY, gl.TEXTURE_MIN_FILTER, gl.LINEAR_MIPMAP_LINEAR);
      gl.texParameteri(gl.TEXTURE_2D_ARRAY, gl.TEXTURE_MAG_FILTER, gl.LINEAR);
      gl.texParameteri(gl.TEXTURE_2D_ARRAY, gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE);
      gl.texParameteri(gl.TEXTURE_2D_ARRAY, gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE);
      const aniso = gl.getExtension('EXT_texture_filter_anisotropic');
      if (aniso) gl.texParameterf(gl.TEXTURE_2D_ARRAY, aniso.TEXTURE_MAX_ANISOTROPY_EXT, 4);
      return t;
    };
    this.albedo = mk(albPack.texSize, albPack.layers);
    this.glow = mk(glowPack.texSize, glowPack.layers);

    // 预建全部 SpriteInfo（含独立条目）
    for (const def of uniqueDefs) {
      const masked = this.needsMask(def.id);
      const mw = masked ? Math.ceil(def.w / MASK_CELL) : 0;
      const mh = masked ? Math.ceil(def.h / MASK_CELL) : 0;
      this.map.set(def.id, {
        id: def.id, w: def.w, h: def.h, pivot: def.pivot ?? [0, 0], frames: [], anchors: def.anchors ?? {},
        radius: def.radius ?? Math.min(def.w, def.h) * 0.4, glow: !!def.glow, sheet: def.sheet,
        mask: new Uint8Array(mw * mh), maskW: mw, maskH: mh, maskR: 0,
      });
    }

    const canvas = document.createElement('canvas');
    // 已按高度降序排好，直接以最大尺寸初始化画布，全程零重建
    let maxW = 16, maxH = 16;
    for (const j of albJobs) { if (j.pw > maxW) maxW = j.pw; if (j.ph > maxH) maxH = j.ph; }
    canvas.width = maxW; canvas.height = maxH;
    const ctx = canvas.getContext('2d', { willReadFrequently: true })!;

    gl.pixelStorei(gl.UNPACK_PREMULTIPLY_ALPHA_WEBGL, true);
    gl.pixelStorei(gl.UNPACK_FLIP_Y_WEBGL, false);
    const totalJobs = albJobs.length + glowJobs.length;
    let done = 0;
    let last = performance.now();

    const runBatch = async (jobs: PackJob[], tex: WebGLTexture, texSize: number) => {
      gl.bindTexture(gl.TEXTURE_2D_ARRAY, tex);
      for (let i = 0; i < jobs.length; i++) {
        const j = jobs[i];
        const info = this.map.get(j.def.id)!;
        const sx = j.drawW / j.def.w, sy = j.drawH / j.def.h;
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

        // 按需回读做碰撞遮罩（16 帧分镜每 4 帧抽样 1 次并集），其余直传 canvas 零回读
        const doMask = j.kind === 'albedo' && info.maskW > 0 && (j.def.frames && j.def.frames >= 8 ? j.frame % 4 === 0 : true);
        if (doMask) {
          const img = ctx.getImageData(0, 0, j.pw, j.ph);
          gl.texSubImage3D(gl.TEXTURE_2D_ARRAY, 0, j.x, j.y, j.layer, j.pw, j.ph, 1, gl.RGBA, gl.UNSIGNED_BYTE, img);
          bakeMask(info, img.data, j.pw, j.ph, sx, sy);
        } else {
          gl.texSubImage3D(gl.TEXTURE_2D_ARRAY, 0, j.x, j.y, j.layer, j.pw, j.ph, 1, gl.RGBA, gl.UNSIGNED_BYTE, canvas);
        }

        const u0 = (j.x + PAD) / texSize, v0 = (j.y + PAD) / texSize;
        const u1 = (j.x + j.pw - PAD) / texSize, v1 = (j.y + j.ph - PAD) / texSize;
        if (j.kind === 'albedo') {
          info.frames[j.frame] = { layer: j.layer, u0, v0, u1, v1 };
        } else {
          info.frames[j.frame].glow = { layer: j.layer, u0, v0, u1, v1 };
        }
        done++;
        if (performance.now() - last > 28) {
          onProgress?.(done / totalJobs);
          await new Promise((r) => setTimeout(r, 0));
          // 让出期间旧图集可能被渲染器绑定，先恢复当前上传目标。
          gl.bindTexture(gl.TEXTURE_2D_ARRAY, tex);
          last = performance.now();
        }
      }
    };

    await runBatch(albJobs, this.albedo, albPack.texSize);
    await runBatch(glowJobs, this.glow, glowPack.texSize);

    // 绑定同族别名（共享已烘焙 UV，按各自逻辑尺寸快速映射碰撞遮罩）
    for (const { def, canonical } of aliases) {
      const src = this.map.get(canonical.id)!;
      const masked = this.needsMask(def.id);
      const mw = masked ? Math.ceil(def.w / MASK_CELL) : 0;
      const mh = masked ? Math.ceil(def.h / MASK_CELL) : 0;
      const info: SpriteInfo = {
        id: def.id, w: def.w, h: def.h, pivot: def.pivot ?? [0, 0], frames: src.frames, anchors: def.anchors ?? {},
        radius: def.radius ?? Math.min(def.w, def.h) * 0.4, glow: false, sheet: def.sheet,
        mask: new Uint8Array(mw * mh), maskW: mw, maskH: mh, maskR: 0,
      };
      if (mw > 0 && src.maskW > 0) remapMask(info, src);
      this.map.set(def.id, info);
    }

    gl.pixelStorei(gl.UNPACK_PREMULTIPLY_ALPHA_WEBGL, false);
    for (const t of [this.albedo, this.glow]) {
      gl.bindTexture(gl.TEXTURE_2D_ARRAY, t);
      gl.generateMipmap(gl.TEXTURE_2D_ARRAY);
    }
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
}

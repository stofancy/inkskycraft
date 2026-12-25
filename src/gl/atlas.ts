// 把 SpriteDef 烘焙进两张独立装箱的 TEXTURE_2D_ARRAY（albedo + 紧凑 glow）：
// 同源分镜共享 UV，PNG 不超源分辨率放大。只回读需要碰撞遮罩的帧，同列相邻帧合并上传。
import type { SpriteDef } from '../art/types';
import { drawSprite, loadSpriteImages, spriteFrames, type SpriteImages } from '../art/images';
import type { GL } from './util';
import { ATLAS_LOD, ATLAS_PAD as PAD, packAtlas, type AtlasRect } from './atlas-pack';

interface GlowRect { layer: number; u0: number; v0: number; u1: number; v1: number }
interface SpriteFrame { layer: number; u0: number; v0: number; u1: number; v1: number; glow?: GlowRect; mask?: Uint8Array }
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

function bakeMask(info: SpriteInfo, image: ImageData, job: PackJob, offsetY: number): void {
  const { drawW: pw, drawH: ph } = job;
  const { data, width } = image;
  const sx = pw / info.w, sy = ph / info.h;
  const { maskW, maskH, w, h } = info;
  // 张开的扇面和收起的扇面分别挡弹。只有关节分镜需要各存一份，粗筛沿用各帧并集。
  const mask = job.def.articulate ? new Uint8Array(info.mask.length) : info.mask;
  if (mask !== info.mask) info.frames[job.frame].mask = mask;
  let r2 = info.maskR ** 2;
  for (let cj = 0; cj < maskH; cj++) {
    const y0 = Math.max(0, Math.round(ph / 2 + (-h / 2 + cj * MASK_CELL) * sy));
    const y1 = Math.min(ph, Math.max(y0 + 1, Math.round(ph / 2 + (-h / 2 + (cj + 1) * MASK_CELL) * sy)));
    const fy = Math.max(Math.abs(-h / 2 + cj * MASK_CELL - info.pivot[1]), Math.abs(-h / 2 + (cj + 1) * MASK_CELL - info.pivot[1]));
    for (let ci = 0; ci < maskW; ci++) {
      if (mask[cj * maskW + ci]) continue;
      const x0 = Math.max(0, Math.round(pw / 2 + (-w / 2 + ci * MASK_CELL) * sx));
      const x1 = Math.min(pw, Math.max(x0 + 1, Math.round(pw / 2 + (-w / 2 + (ci + 1) * MASK_CELL) * sx)));
      let solid = false;
      for (let y = y0; y < y1 && !solid; y++) {
        for (let x = x0, k = ((y + offsetY + PAD) * width + x0 + PAD) * 4 + 3; x < x1; x++, k += 4) {
          if (data[k] >= MASK_ALPHA) { solid = true; break; }
        }
      }
      if (!solid) continue;
      info.mask[cj * maskW + ci] = mask[cj * maskW + ci] = 1;
      const fx = Math.max(Math.abs(-w / 2 + ci * MASK_CELL - info.pivot[0]), Math.abs(-w / 2 + (ci + 1) * MASK_CELL - info.pivot[0]));
      r2 = Math.max(r2, fx * fx + fy * fy);
    }
  }
  info.maskR = Math.sqrt(r2);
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

interface PackJob extends Required<AtlasRect> {
  def: SpriteDef; frame: number;
  drawW: number; drawH: number;
  glow?: GlowRect;
}

/** 进度条里下载图片占的份额，其余是烘焙。 */
const LOAD = .8;

export class Atlas {
  readonly map = new Map<string, SpriteInfo>();
  albedo!: WebGLTexture;
  glow!: WebGLTexture;
  private warned = new Set<string>();
  private glowFrames: PackJob[] = [];
  private glowScale = 0;
  private requestedScale = 0;
  private changingGlow?: Promise<void>;

  /** 图片全部下完、开始烘焙时叫一声。 */
  onFetched?: () => void;

  // 独立图集默认保留所有遮罩。主游戏可按碰撞需求筛选，避免无用的像素回读。
  constructor(readonly gl: GL, private readonly needsMask: (id: string) => boolean = () => true) {}

  async build(defs: SpriteDef[], scale: number, onProgress?: (p: number) => void, glowScale = scale): Promise<void> {
    const list = [...defs.filter((d) => !d.id.startsWith('preview_')), MISSING];
    const images = await loadSpriteImages(list, p => onProgress?.(p * LOAD));
    this.onFetched?.();

    // 按 sheet.image 去重：同源分镜家族仅烘焙一次，其余同族敌机共享 UV 与比例遮罩
    const sheetCanonical = new Map<string, SpriteDef>();
    const aliases: { def: SpriteDef; canonical: SpriteDef }[] = [];
    const uniqueDefs: SpriteDef[] = [];
    for (const def of list) {
      const sh = def.sheet;
      const key = sh && !def.glow && images.has(sh.image)
        ? `${sh.image}|${sh.columns}|${sh.rows}|${sh.count}|${sh.trimX ?? 0}|${sh.trimY ?? 0}|${def.albedoScale ?? 1}` : '';
      if (key) {
        const canon = sheetCanonical.get(key);
        if (canon) { aliases.push({ def, canonical: canon }); continue; }
        sheetCanonical.set(key, def);
      }
      uniqueDefs.push(def);
    }

    const masks = new Set(list.filter(d => d.albedoScale !== 0 && this.needsMask(d.id)).map(d => d.id));
    const albJobs: PackJob[] = [];
    this.glowFrames = [];
    for (const def of uniqueDefs) {
      const n = spriteFrames(def);
      if (!Number.isInteger(n) || n < 1) throw new Error(`精灵 ${def.id} 帧数无效`);
      let targetW = Math.ceil(def.w * scale);
      let targetH = Math.ceil(def.h * scale);
      // PNG 分镜/图片不超越源像素尺寸放大（防止 256px 源图在 4K 屏膨胀 9 倍占显存）
      if (def.sheet) {
        const img = images.get(def.sheet.image);
        if (img) {
          const dx = def.sheet.trimX ?? 0, dy = def.sheet.trimY ?? 0;
          if (!Number.isInteger(dx) || dx < 0 || dx * 2 >= Math.floor(img.width / def.sheet.columns)
            || !Number.isInteger(dy) || dy < 0 || dy * 2 >= Math.floor(img.height / def.sheet.rows)) {
            throw new Error(`精灵 ${def.id} 裁切超出分镜`);
          }
          targetW = Math.min(targetW, Math.ceil(img.width / def.sheet.columns) - dx * 2);
          targetH = Math.min(targetH, Math.ceil(img.height / def.sheet.rows) - dy * 2);
        }
      }
      const detail = scale * (def.albedoScale ?? 1);
      for (let f = 0; f < n; f++) {
        // 序列帧可各有不同的源尺寸。纯发光图块的透明底色只占一个像素和周围的留白。
        const path = typeof def.image === 'string' ? def.image : def.image?.[f % def.image.length];
        const img = path && images.get(path);
        const maxW = img ? Math.min(targetW, img.width) : targetW;
        const maxH = img ? Math.min(targetH, img.height) : targetH;
        // 有近景的独立分件可超出常规战场尺寸，仍以原图像素为上限。分镜继续受单格限制。
        const drawW = Math.min(img ? img.width : targetW, Math.max(1, Math.ceil(def.w * detail)));
        const drawH = Math.min(img ? img.height : targetH, Math.max(1, Math.ceil(def.h * detail)));
        const mask = masks.has(def.id) && (!!def.articulate || n < 8 || f % 4 === 0);
        albJobs.push({ def, frame: f, kind: mask ? 'masked' : 'albedo', pw: drawW + PAD * 2, ph: drawH + PAD * 2, drawW, drawH, x: 0, y: 0, layer: 0 });
        if (def.glow) this.glowFrames.push({ def, frame: f, kind: 'glow', pw: maxW + PAD * 2, ph: maxH + PAD * 2, drawW: maxW, drawH: maxH, x: 0, y: 0, layer: 0 });
      }
    }

    // 预建全部 SpriteInfo（含独立条目）
    for (const def of uniqueDefs) {
      const masked = masks.has(def.id);
      const mw = masked ? Math.ceil(def.w / MASK_CELL) : 0;
      const mh = masked ? Math.ceil(def.h / MASK_CELL) : 0;
      this.map.set(def.id, {
        id: def.id, w: def.w, h: def.h, pivot: def.pivot ?? [0, 0], frames: [], anchors: def.anchors ?? {},
        radius: def.radius ?? Math.min(def.w, def.h) * 0.4, glow: !!def.glow, sheet: def.sheet,
        mask: new Uint8Array(mw * mh), maskW: mw, maskH: mh, maskR: 0,
      });
    }

    const total = albJobs.length + this.glowFrames.length;
    this.albedo = await this.upload(albJobs, images, n => onProgress?.(LOAD + (1 - LOAD) * n / total));
    this.requestedScale = glowScale;
    await this.updateGlow(n => onProgress?.(LOAD + (1 - LOAD) * (albJobs.length + n) / total));

    // 绑定同族别名（共享已烘焙 UV，按各自逻辑尺寸快速映射碰撞遮罩）
    for (const { def, canonical } of aliases) {
      const src = this.map.get(canonical.id)!;
      const masked = masks.has(def.id);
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

    onProgress?.(1);
  }

  /** 只重绘程序化的发光层。主体纹理、碰撞遮罩和场上实体缓存的 SpriteInfo 保持不变。 */
  setGlowScale(scale: number): Promise<void> {
    this.requestedScale = scale;
    if (this.changingGlow) return this.changingGlow;
    if (scale === this.glowScale) return Promise.resolve();
    return this.changingGlow = this.refreshGlow();
  }

  private async refreshGlow(): Promise<void> {
    try {
      while (this.requestedScale !== this.glowScale) await this.updateGlow();
    } finally {
      this.changingGlow = undefined;
    }
  }

  private async updateGlow(progress?: (n: number) => void): Promise<void> {
    const scale = this.requestedScale;
    const jobs = this.glowFrames.map(j => {
      const detail = j.def.softGlow ? Math.min(1, scale) : scale;
      const drawW = Math.min(j.drawW, Math.ceil(j.def.w * detail));
      const drawH = Math.min(j.drawH, Math.ceil(j.def.h * detail));
      return { ...j, drawW, drawH, pw: drawW + PAD * 2, ph: drawH + PAD * 2 };
    });
    const tex = await this.upload(jobs, new Map(), progress);
    // 连续切档只保留最后一次请求，整张纹理和 UV 一起换，避免半幅串图。
    if (scale !== this.requestedScale) {
      this.gl.deleteTexture(tex);
      return;
    }
    for (const j of jobs) this.map.get(j.def.id)!.frames[j.frame].glow = j.glow;
    if (this.glow) this.gl.deleteTexture(this.glow);
    this.glow = tex;
    this.glowScale = scale;
  }

  private allocate(jobs: PackJob[]) {
    const gl = this.gl;
    const maxTex = Math.min(gl.getParameter(gl.MAX_TEXTURE_SIZE) as number, 4096);
    const maxLayers = gl.getParameter(gl.MAX_ARRAY_TEXTURE_LAYERS) as number;
    const layout = packAtlas(jobs, maxTex, maxLayers);
    const { width, height, layers } = layout;
    const t = gl.createTexture();
    if (!t) throw new Error('无法分配精灵图集');
    gl.bindTexture(gl.TEXTURE_2D_ARRAY, t);
    // 再向下采样会把相邻精灵混到同一纹素。显式投影 LOD 也必须遵守此边界。
    gl.texStorage3D(gl.TEXTURE_2D_ARRAY, ATLAS_LOD + 1, gl.SRGB8_ALPHA8, width, height, layers);
    // 切档时新旧图集短暂共存。分配失败时保留旧图，避免把空纹理换上来。
    if (this.glow && !gl.getTexParameter(gl.TEXTURE_2D_ARRAY, gl.TEXTURE_IMMUTABLE_FORMAT)) {
      gl.deleteTexture(t);
      throw new Error('无法分配发光图集');
    }
    gl.texParameteri(gl.TEXTURE_2D_ARRAY, gl.TEXTURE_MAX_LEVEL, ATLAS_LOD);
    gl.texParameteri(gl.TEXTURE_2D_ARRAY, gl.TEXTURE_MIN_FILTER, gl.LINEAR_MIPMAP_LINEAR);
    gl.texParameteri(gl.TEXTURE_2D_ARRAY, gl.TEXTURE_MAG_FILTER, gl.LINEAR);
    gl.texParameteri(gl.TEXTURE_2D_ARRAY, gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE);
    gl.texParameteri(gl.TEXTURE_2D_ARRAY, gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE);
    const aniso = gl.getExtension('EXT_texture_filter_anisotropic');
    if (aniso) gl.texParameterf(gl.TEXTURE_2D_ARRAY, aniso.TEXTURE_MAX_ANISOTROPY_EXT, 4);
    return { ...layout, tex: t };
  }

  private async upload(jobs: PackJob[], images: SpriteImages, progress?: (n: number) => void): Promise<WebGLTexture> {
    const gl = this.gl;
    const { width, height, tex } = this.allocate(jobs);
    // 暂存画布的面积不超过最大单帧所需的宽和高，不分配一整层的 CPU 副本。
    const canvas = document.createElement('canvas');
    let maxW = 0, maxH = 0;
    for (const j of jobs) { maxW = Math.max(maxW, j.pw); maxH = Math.max(maxH, j.ph); }
    canvas.width = maxW;
    canvas.height = maxH;
    const ctx = canvas.getContext('2d', { willReadFrequently: true })!;

    gl.pixelStorei(gl.UNPACK_PREMULTIPLY_ALPHA_WEBGL, true);
    gl.pixelStorei(gl.UNPACK_FLIP_Y_WEBGL, false);
    let last = performance.now();

    try {
      gl.bindTexture(gl.TEXTURE_2D_ARRAY, tex);
      jobs.sort((a, b) => b.pw - a.pw || a.layer - b.layer || a.x - b.x || a.y - b.y);
      for (let i = 0; i < jobs.length;) {
        const start = i, first = jobs[i];
        // 按宽度递减分批。宽度减半时把节省的暂存面积留给同列合批，保持画布和回读峰值。
        if (first.pw * 2 <= canvas.width) {
          canvas.width = first.pw;
          canvas.height = Math.min(height, Math.floor(maxW * maxH / canvas.width));
        }
        let end = i + 1, rows = first.ph;
        while (end < jobs.length) {
          const next = jobs[end];
          if (next.kind !== first.kind || next.layer !== first.layer || next.x !== first.x || next.pw !== first.pw
            || next.y !== first.y + rows || rows + next.ph > canvas.height) break;
          rows += next.ph;
          end++;
        }
        if (first.kind === 'glow') {
          ctx.fillStyle = '#000';
          ctx.fillRect(0, 0, first.pw, rows);
        } else ctx.clearRect(0, 0, first.pw, rows);

        for (; i < end; i++) {
          const j = jobs[i], y = j.y - first.y;
          const info = this.map.get(j.def.id)!;
          const sx = j.drawW / j.def.w, sy = j.drawH / j.def.h;
          // 网格取整多出的空间只放在右侧和底部，原图中心与像素边界保持不变。
          ctx.save();
          ctx.beginPath();
          ctx.rect(PAD, y + PAD, j.drawW, j.drawH);
          ctx.clip();
          ctx.setTransform(sx, 0, 0, sy, PAD + j.drawW / 2, y + PAD + j.drawH / 2);
          try {
            if (j.kind === 'glow') j.def.glow!.call(j.def, ctx, j.frame);
            else if (j.def.albedoScale !== 0) drawSprite(ctx, j.def, j.frame, images);
          } catch (e) {
            console.error(`精灵 ${j.def.id} 绘制失败`, e);
          }
          ctx.restore();

          const u0 = (j.x + PAD) / width, v0 = (j.y + PAD) / height;
          const u1 = (j.x + PAD + j.drawW) / width, v1 = (j.y + PAD + j.drawH) / height;
          const frame = { layer: j.layer, u0, v0, u1, v1 };
          if (j.kind !== 'glow') info.frames[j.frame] = frame;
          else j.glow = frame;
        }
        // 同批遮罩共享一次回读，并将同一份像素直接交给 WebGL。
        const image = first.kind === 'masked' ? ctx.getImageData(0, 0, first.pw, rows) : null;
        if (image) {
          for (let k = start; k < end; k++) {
            const j = jobs[k];
            bakeMask(this.map.get(j.def.id)!, image, j, j.y - first.y);
          }
        }
        gl.texSubImage3D(gl.TEXTURE_2D_ARRAY, 0, first.x, first.y, first.layer, first.pw, rows, 1, gl.RGBA, gl.UNSIGNED_BYTE, image ?? canvas);
        if (performance.now() - last > (progress ? 28 : 6)) {
          progress?.(i);
          gl.pixelStorei(gl.UNPACK_PREMULTIPLY_ALPHA_WEBGL, false);
          await new Promise((r) => setTimeout(r, 0));
          gl.pixelStorei(gl.UNPACK_PREMULTIPLY_ALPHA_WEBGL, true);
          // 让出期间旧图集可能被渲染器绑定，先恢复当前上传目标。
          gl.bindTexture(gl.TEXTURE_2D_ARRAY, tex);
          last = performance.now();
        }
      }
      gl.generateMipmap(gl.TEXTURE_2D_ARRAY);
      return tex;
    } catch (error) {
      gl.deleteTexture(tex);
      throw error;
    } finally {
      gl.pixelStorei(gl.UNPACK_PREMULTIPLY_ALPHA_WEBGL, false);
    }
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

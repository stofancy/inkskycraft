// 真言字形遮罩图集：可分离 1D 高斯最大卷积 + 异步分片烘焙 + 上传后释放 CPU 大画布 + 零分配实例提交。
import { Program, type GL } from './util';
import { MantraWriting } from './mantra-writing';
import { MantraVolumes } from './mantra-volumes';
import { PLAY_W, PLAY_H, type WeaponColor } from '../types';
import { AURA_COLORS } from '../game/aura';
import { publicURL } from '../core/assets';

interface MantraManifest { defaultSequences: Record<string, string[]>; entries: { id: string; text: string; filename: string }[] }
const indexes = import.meta.glob('/public/art/lettering/mantra/index.json', { eager: true, import: 'default' });
const manifest = Object.values(indexes)[0] as MantraManifest;
export const MANTRA_KEYS: Record<WeaponColor, string[]> = { purple: manifest.defaultSequences['雷'], red: manifest.defaultSequences['朱'], blue: manifest.defaultSequences['青'] };
const KEYS = [...MANTRA_KEYS.purple, ...MANTRA_KEYS.red, ...MANTRA_KEYS.blue];
const KEY_INDEX = new Map<string, number>(KEYS.map((k, i) => [k, i]));
// 预计算可分离高斯衰减权重 exp(-d²/2.4)（d = 0, 1, 2），避免 3,900 万次 Math.exp
const W0 = 1.0, W1 = Math.exp(-1 / 2.4), W2 = Math.exp(-4 / 2.4);

const VS = `#version 300 es
layout(location=0) in vec2 corner;
layout(location=1) in vec4 pos;
layout(location=2) in vec4 style;
layout(location=3) in vec4 tint;
layout(location=4) in vec2 fx;
out vec2 uv;out vec4 col;out vec2 effects;flat out float layer;flat out float cell;flat out float rimScale;
void main(){vec2 q=corner*pos.z;float c=cos(pos.w),s=sin(pos.w);q=mat2(c,s,-s,c)*q;q.y*=.86;
 vec2 p=pos.xy+q+vec2(-1.8,2.7)*style.y;
 gl_Position=vec4(p.x/${PLAY_W.toFixed(1)}*2.-1.,1.-p.y/${PLAY_H.toFixed(1)}*2.,0,1);
 uv=(corner+.5+vec2(mod(style.x,8.),floor(style.x/8.)))/vec2(8.,3.);col=tint;effects=fx;layer=style.y;cell=style.x;rimScale=style.z;}
`;
const FS = `#version 300 es
precision highp float;uniform sampler2D mask;
in vec2 uv;in vec4 col;in vec2 effects;flat in float layer;flat in float cell;flat in float rimScale;out vec4 o;
void main(){vec4 texel=texture(mask,uv);float a=texel.a;if(a<.04)discard;
 float distance=texel.r*32.;
 float rim=1.-smoothstep(0.,max(.1,fwidth(distance)*2.*rimScale),distance);
 vec3 hue=col.rgb/max(max(col.r,col.g),col.b);
 vec3 c=layer>0.?mix(vec3(.004,.003,.002),hue,.3)*.065:vec3(.027,.023,.019);
 if(layer==0.){
  vec3 inner=mix(hue*1.3,vec3(1.7,1.65,1.5),smoothstep(.45,.85,texel.g));
  c=mix(c,inner,texel.g*.9);
  c=mix(c,col.rgb*1.15,rim);
 }
 c=mix(c,vec3(2.),effects.x);
 if(effects.y>0.){vec2 q=fract(uv*vec2(8.,3.)*9.);a*=smoothstep(.015,.08,min(q.x,q.y));}
 a*=col.a;o=vec4(c*a,a);}
`;

export interface MantraGlyph { key: string; x: number; y: number; size: number; rot: number; alpha: number; color: WeaponColor; flash?: boolean; fracture?: number; rim?: number; ghost?: boolean }

export class MantraGlyphs {
  private prog: Program;
  private vao: WebGLVertexArrayObject;
  private instances: WebGLBuffer;
  private texture: WebGLTexture;
  private canvas: HTMLCanvasElement;
  private ctx: CanvasRenderingContext2D;
  private count = 0;
  private data = new Float32Array(512 * 14);
  readonly writing: MantraWriting;
  readonly volumes: MantraVolumes;
  source = 'loading';
  readonly errors: string[] = [];

  constructor(readonly gl: GL) {
    this.writing = new MantraWriting(gl);
    this.volumes = new MantraVolumes(gl);
    this.prog = new Program(gl, VS, FS);
    this.vao = gl.createVertexArray()!;
    this.instances = gl.createBuffer()!;
    this.texture = gl.createTexture()!;
    this.canvas = document.createElement('canvas');
    this.canvas.width = 2048;
    this.canvas.height = 768;
    this.ctx = this.canvas.getContext('2d')!;
    gl.bindVertexArray(this.vao);
    const quad = gl.createBuffer()!;
    gl.bindBuffer(gl.ARRAY_BUFFER, quad);
    gl.bufferData(gl.ARRAY_BUFFER, new Float32Array([-.5, -.5, .5, -.5, -.5, .5, -.5, .5, .5, -.5, .5, .5]), gl.STATIC_DRAW);
    gl.enableVertexAttribArray(0);
    gl.vertexAttribPointer(0, 2, gl.FLOAT, false, 8, 0);
    gl.bindBuffer(gl.ARRAY_BUFFER, this.instances);
    gl.bufferData(gl.ARRAY_BUFFER, this.data.byteLength, gl.DYNAMIC_DRAW);
    for (const [loc, n, offset] of [[1, 4, 0], [2, 4, 4], [3, 4, 8], [4, 2, 12]]) {
      gl.enableVertexAttribArray(loc);
      gl.vertexAttribPointer(loc, n, gl.FLOAT, false, 56, offset * 4);
      gl.vertexAttribDivisor(loc, 1);
    }
    gl.bindVertexArray(null);
    this.upload();
    void this.load();
  }

  private upload(): void {
    const gl = this.gl;
    gl.bindTexture(gl.TEXTURE_2D, this.texture);
    gl.pixelStorei(gl.UNPACK_FLIP_Y_WEBGL, 0);
    gl.pixelStorei(gl.UNPACK_PREMULTIPLY_ALPHA_WEBGL, 0);
    gl.pixelStorei(gl.UNPACK_ROW_LENGTH, 0);
    gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, gl.RGBA, gl.UNSIGNED_BYTE, this.canvas);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.LINEAR);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, gl.LINEAR);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE);
  }

  private async load(): Promise<void> {
    try {
      const images = await Promise.all(KEYS.map(async (id) => {
        const entry = manifest.entries.find((e) => e.id === id);
        if (!entry) throw Error('真言字图缺少 ' + id);
        const img = new Image();
        img.src = publicURL('art/lettering/mantra/' + entry.filename);
        await img.decode();
        return img;
      }));
      // 复用单张 256×256 离屏画布与复用的浮点缓冲，并按时间片让出主线程防阻塞首屏
      const cell = document.createElement('canvas');
      cell.width = cell.height = 256;
      const cellCtx = cell.getContext('2d', { willReadFrequently: true })!;
      const dist = new Float32Array(256 * 256);
      const ridge = new Float32Array(256 * 256);
      const horiz = new Float32Array(256 * 256);
      let sliceStart = performance.now();

      for (let i = 0; i < images.length; i++) {
        cellCtx.clearRect(0, 0, 256, 256);
        cellCtx.drawImage(images[i], 0, 0, 256, 256);
        const image = cellCtx.getImageData(0, 0, 256, 256);
        this.writing.load(KEYS[i], image);
        const data = image.data;

        for (let k = 0; k < 65536; k++) {
          dist[k] = data[k * 4 + 3] > 24 ? 1000 : 0;
          ridge[k] = 0;
        }
        // 八邻域 Chamfer 距离场（2 趟扫描）
        for (let y = 1; y < 255; y++) {
          const row = y * 256;
          for (let x = 1; x < 255; x++) {
            const k = row + x;
            let v = dist[k];
            const a = dist[k - 1] + 1; if (a < v) v = a;
            const b = dist[k - 256] + 1; if (b < v) v = b;
            const c = dist[k - 257] + 1.414; if (c < v) v = c;
            const d = dist[k - 255] + 1.414; if (d < v) v = d;
            dist[k] = v;
          }
        }
        for (let y = 254; y > 0; y--) {
          const row = y * 256;
          for (let x = 254; x > 0; x--) {
            const k = row + x;
            let v = dist[k];
            const a = dist[k + 1] + 1; if (a < v) v = a;
            const b = dist[k + 256] + 1; if (b < v) v = b;
            const c = dist[k + 257] + 1.414; if (c < v) v = c;
            const d = dist[k + 255] + 1.414; if (d < v) v = d;
            dist[k] = v;
          }
        }
        for (let y = 2; y < 254; y++) {
          const row = y * 256;
          for (let x = 2; x < 254; x++) {
            const k = row + x, d = dist[k];
            if (d < 2) continue;
            const a1 = dist[k - 1], b1 = dist[k + 1];
            const a2 = dist[k - 256], b2 = dist[k + 256];
            const a3 = dist[k - 255], b3 = dist[k + 255];
            const a4 = dist[k - 257], b4 = dist[k + 257];
            if ((d >= a1 && d >= b1 && d > (a1 < b1 ? a1 : b1) + 0.2)
              || (d >= a2 && d >= b2 && d > (a2 < b2 ? a2 : b2) + 0.2)
              || (d >= a3 && d >= b3 && d > (a3 < b3 ? a3 : b3) + 0.2)
              || (d >= a4 && d >= b4 && d > (a4 < b4 ? a4 : b4) + 0.2)) {
              ridge[k] = 1;
            }
          }
        }
        // 可分离 1D max 卷积（数学上与 5×5 max(ridge * exp(-(dx²+dy²)/2.4)) 完全等价，0 次 Math.exp）
        for (let y = 0; y < 256; y++) {
          const row = y * 256;
          for (let x = 0; x < 256; x++) {
            const k = row + x;
            let m = ridge[k] * W0;
            if (x >= 1) { const v = ridge[k - 1] * W1; if (v > m) m = v; }
            if (x < 255) { const v = ridge[k + 1] * W1; if (v > m) m = v; }
            if (x >= 2) { const v = ridge[k - 2] * W2; if (v > m) m = v; }
            if (x < 254) { const v = ridge[k + 2] * W2; if (v > m) m = v; }
            horiz[k] = m;
          }
        }
        for (let y = 0; y < 256; y++) {
          const row = y * 256;
          for (let x = 0; x < 256; x++) {
            const k = row + x;
            let m = horiz[k] * W0;
            if (y >= 1) { const v = horiz[k - 256] * W1; if (v > m) m = v; }
            if (y < 255) { const v = horiz[k + 256] * W1; if (v > m) m = v; }
            if (y >= 2) { const v = horiz[k - 512] * W2; if (v > m) m = v; }
            if (y < 254) { const v = horiz[k + 512] * W2; if (v > m) m = v; }
            const p = k * 4;
            const rd = dist[k] * (255 / 32);
            data[p] = rd > 255 ? 255 : rd;
            data[p + 1] = m * 255;
            data[p + 2] = 0;
          }
        }
        cellCtx.putImageData(image, 0, 0);
        this.ctx.drawImage(cell, (i & 7) * 256, (i >> 3) * 256);

        if (performance.now() - sliceStart > 12) {
          await new Promise((r) => setTimeout(r, 0));
          sliceStart = performance.now();
        }
      }

      cell.width = cell.height = 0;
      this.upload();
      // 上传至 GPU 后立刻释放 2048×768 CPU 像素画布（省 ~6 MB 常驻内存）
      this.canvas.width = this.canvas.height = 0;
      this.writing.flushAndRelease();
      this.source = 'formal';
    } catch (e) {
      this.errors.push(String(e));
      console.error('真言字形加载失败', e);
    }
  }

  add(g: MantraGlyph): void {
    const key = KEY_INDEX.get(g.key);
    if (key === undefined) return;
    const color = AURA_COLORS[g.color];
    const D = this.data;
    const rim = g.rim ?? 1, flash = g.flash ? 1 : 0, frac = g.fracture ?? 0;
    for (let layer = g.ghost ? 0 : 11; layer >= 0; layer--) {
      if (this.count >= 512) return;
      const o = this.count++ * 14;
      D[o] = g.x; D[o + 1] = g.y; D[o + 2] = g.size; D[o + 3] = g.rot;
      D[o + 4] = key; D[o + 5] = layer; D[o + 6] = rim; D[o + 7] = 0;
      D[o + 8] = color[0]; D[o + 9] = color[1]; D[o + 10] = color[2]; D[o + 11] = g.alpha;
      D[o + 12] = flash; D[o + 13] = frac;
    }
  }

  draw(): void {
    this.volumes.draw();
    this.writing.draw();
    if (!this.count) return;
    const gl = this.gl;
    this.prog.use().tex('mask', this.texture);
    gl.bindVertexArray(this.vao);
    gl.bindBuffer(gl.ARRAY_BUFFER, this.instances);
    gl.bufferSubData(gl.ARRAY_BUFFER, 0, this.data, 0, this.count * 14);
    gl.drawArraysInstanced(gl.TRIANGLES, 0, 6, this.count);
    gl.bindVertexArray(null);
    this.count = 0;
  }

  clear(): void {
    this.count = 0;
    this.writing.clear();
    this.volumes.clear();
  }
}

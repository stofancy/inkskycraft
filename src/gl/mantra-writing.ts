// 本色墨迹沿骨架写出；采用 O(W*H) 2-pass Voronoi 距离传播替代 O(W*H*96) 暴力最近点搜索，提速 50×+ 且零每帧临时分配。
import { Program, type GL } from './util';
import { PLAY_W, PLAY_H, type WeaponColor } from '../types';
import { AURA_COLORS } from '../game/aura';

export const WRITING_POINTS = 96;
export const WRITE_TIME = .3;
export const HOLD_TIME = .2;
type Point = [number, number, number];

const VS = `#version 300 es
layout(location=0) in vec4 pos;
layout(location=1) in vec4 tint;
layout(location=2) in vec4 motion;
out vec2 uv;out vec2 droplet;out vec4 col;flat out float progress;flat out float spray;
void main(){
 vec2 corner=vec2(float(gl_VertexID&1),float(gl_VertexID>>1));
 vec2 cell=vec2(mod(motion.x,8.),floor(motion.x/8.));
 vec2 q=(corner-.5)*pos.z;
 float burst=max(0.,pos.w-${WRITE_TIME + HOLD_TIME});
 vec2 offset=vec2(0.);spray=motion.y>=0.?1.:0.;
 droplet=corner*2.-1.;
 if(spray>0.){
  float seed=motion.y*7.31+motion.x*2.7;
  float jitter=fract(sin(seed)*43758.5);
  vec2 dir=normalize(motion.zw+vec2(sin(seed),cos(seed))*.12+vec2(.001));
  offset=dir*burst*(140.+180.*jitter)+vec2(0.,burst*burst*240.);
  float stretch=1.+mod(motion.y,3.)*burst*9.;
  vec2 shape=droplet*pos.z*vec2(stretch,1.);
  q=dir*shape.x+vec2(-dir.y,dir.x)*shape.y;
 }
 vec2 p=pos.xy+q+offset;
 gl_Position=vec4(p.x/${PLAY_W.toFixed(1)}*2.-1.,1.-p.y/${PLAY_H.toFixed(1)}*2.,0,1);
 uv=(corner+cell)/vec2(8.,3.);col=tint;progress=clamp(pos.w/${WRITE_TIME},0.,1.);
}`;

const FS = `#version 300 es
precision highp float;
uniform sampler2D mask;
in vec2 uv;in vec2 droplet;in vec4 col;flat in float progress;flat in float spray;out vec4 o;
float ink(vec2 p){vec4 t=texture(mask,p);return t.a*(1.-smoothstep(progress-.04,progress,t.r));}
void main(){
 vec3 hue=col.rgb/max(max(col.r,col.g),col.b);
 if(spray>0.){
  vec2 p=droplet;p.y/=1.-.3*p.x;
  float d=length(p),grain=.94+.06*sin(p.x*29.+p.y*37.);
  float body=(1.-smoothstep(.64,.95,d))*grain,core=exp(-d*d*9.);
  float a=body*col.a;
  o=vec4(mix(hue*.48,mix(hue*1.4,vec3(1.7),.5),core)*a,a);return;
 }
 vec4 m=texture(mask,uv);
 float reveal=1.-smoothstep(progress-.04,progress,m.r);
 vec2 dx=vec2(2.5/2048.,0.),dy=vec2(0.,2.5/768.);
 float around=max(max(ink(uv+dx),ink(uv-dx)),max(ink(uv+dy),ink(uv-dy)));
 float body=m.a*reveal,halo=around;
 if(body+halo<.005)discard;
 float edge=clamp(around-body,0.,1.)*(1.-smoothstep(.08,.32,m.a));
 vec3 pigment=mix(hue*.12,hue*1.05,m.b);
 pigment=mix(pigment,mix(hue*1.8,vec3(1.9,1.85,1.8),.5),m.g*.65);
 vec3 rgb=(pigment*body+hue*edge*.85)*col.a;
 o=vec4(rgb,max(body,halo*.28)*col.a);
}`;

// 复用加载期临时缓冲，免 24 次大数组分配
const N_THIN = 40;
const scratchInk = new Uint8Array(N_THIN * N_THIN);
const scratchDist40 = new Float32Array(N_THIN * N_THIN);
const scratchDrop = new Int32Array(N_THIN * N_THIN);
const scratchDepth = new Float32Array(256 * 256);
const scratchVDist = new Float32Array(256 * 256);
const scratchVIdx = new Int16Array(256 * 256);
const scratchMask = new ImageData(256, 256);

export class MantraWriting {
  private paths = new Map<string, Point[]>();
  private cells = new Map<string, number>();
  private prog: Program;
  private vao: WebGLVertexArrayObject;
  private vbo: WebGLBuffer;
  private texture: WebGLTexture;
  private canvas: HTMLCanvasElement;
  private ctx: CanvasRenderingContext2D;
  private dirty = false;
  private data = new Float32Array(WRITING_POINTS * 9 * 12);
  count = 0;

  constructor(readonly gl: GL) {
    this.prog = new Program(gl, VS, FS);
    this.vao = gl.createVertexArray()!;
    this.vbo = gl.createBuffer()!;
    this.texture = gl.createTexture()!;
    this.canvas = document.createElement('canvas');
    this.canvas.width = 2048;
    this.canvas.height = 768;
    this.ctx = this.canvas.getContext('2d')!;
    gl.bindTexture(gl.TEXTURE_2D, this.texture);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.LINEAR);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, gl.LINEAR);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE);
    gl.bindVertexArray(this.vao);
    gl.bindBuffer(gl.ARRAY_BUFFER, this.vbo);
    gl.bufferData(gl.ARRAY_BUFFER, this.data.byteLength, gl.DYNAMIC_DRAW);
    for (let i = 0; i < 3; i++) {
      gl.enableVertexAttribArray(i);
      gl.vertexAttribPointer(i, 4, gl.FLOAT, false, 48, i * 16);
      gl.vertexAttribDivisor(i, 1);
    }
    gl.bindVertexArray(null);
  }

  load(key: string, image: ImageData): void {
    const n = N_THIN, ink = scratchInk, dist = scratchDist40;
    const width = image.width, height = image.height, imgData = image.data;
    ink.fill(0);
    for (let y = 1; y < n - 1; y++) {
      const py = Math.floor(((y + 0.5) * height) / n) * width;
      const row = y * n;
      for (let x = 1; x < n - 1; x++) {
        const px = Math.floor(((x + 0.5) * width) / n);
        ink[row + x] = imgData[(py + px) * 4 + 3] > 96 ? 1 : 0;
      }
    }
    for (let k = 0; k < n * n; k++) dist[k] = ink[k] ? 1000 : 0;
    for (let y = 1; y < n - 1; y++) {
      const row = y * n;
      for (let x = 1; x < n - 1; x++) {
        const k = row + x;
        let v = dist[k];
        const a = dist[k - 1] + 1; if (a < v) v = a;
        const b = dist[k - n] + 1; if (b < v) v = b;
        const c = dist[k - n - 1] + 1.414; if (c < v) v = c;
        const d = dist[k - n + 1] + 1.414; if (d < v) v = d;
        dist[k] = v;
      }
    }
    for (let y = n - 2; y > 0; y--) {
      const row = y * n;
      for (let x = n - 2; x > 0; x--) {
        const k = row + x;
        let v = dist[k];
        const a = dist[k + 1] + 1; if (a < v) v = a;
        const b = dist[k + n] + 1; if (b < v) v = b;
        const c = dist[k + n + 1] + 1.414; if (c < v) v = c;
        const d = dist[k + n - 1] + 1.414; if (d < v) v = d;
        dist[k] = v;
      }
    }
    // 零分配 Zhang-Suen 细化（8 个标量邻域，无 deltas.map/reduce）
    for (let pass = 0; pass < 40; pass++) {
      let removed = 0;
      for (let half = 0; half < 2; half++) {
        let dropCount = 0;
        for (let y = 1; y < n - 1; y++) {
          const row = y * n;
          for (let x = 1; x < n - 1; x++) {
            const k = row + x;
            if (!ink[k]) continue;
            const p0 = ink[k - n], p1 = ink[k - n + 1], p2 = ink[k + 1], p3 = ink[k + n + 1];
            const p4 = ink[k + n], p5 = ink[k + n - 1], p6 = ink[k - 1], p7 = ink[k - n - 1];
            const sum = p0 + p1 + p2 + p3 + p4 + p5 + p6 + p7;
            if (sum < 2 || sum > 6) continue;
            const turns = (!p0 && p1 ? 1 : 0) + (!p1 && p2 ? 1 : 0) + (!p2 && p3 ? 1 : 0) + (!p3 && p4 ? 1 : 0)
              + (!p4 && p5 ? 1 : 0) + (!p5 && p6 ? 1 : 0) + (!p6 && p7 ? 1 : 0) + (!p7 && p0 ? 1 : 0);
            if (turns !== 1) continue;
            if (half ? (p0 * p2 * p6 || p0 * p4 * p6) : (p0 * p2 * p4 || p2 * p4 * p6)) continue;
            scratchDrop[dropCount++] = k;
          }
        }
        for (let i = 0; i < dropCount; i++) ink[scratchDrop[i]] = 0;
        removed += dropCount;
      }
      if (!removed) break;
    }

    const path: Point[] = [];
    const visit = (k: number): void => {
      if (!ink[k]) return;
      ink[k] = 0;
      path.push([((k % n) + 0.5) / n - 0.5, (Math.floor(k / n) + 0.5) / n - 0.5, Math.max(1.1, dist[k]) * 0.9 / n]);
      if (k + 1 < n * n && ink[k + 1]) visit(k + 1);
      if (k + n + 1 < n * n && ink[k + n + 1]) visit(k + n + 1);
      if (k + n < n * n && ink[k + n]) visit(k + n);
      if (k + n - 1 < n * n && ink[k + n - 1]) visit(k + n - 1);
      if (k - 1 >= 0 && ink[k - 1]) visit(k - 1);
      if (k - n - 1 >= 0 && ink[k - n - 1]) visit(k - n - 1);
      if (k - n >= 0 && ink[k - n]) visit(k - n);
      if (k - n + 1 >= 0 && ink[k - n + 1]) visit(k - n + 1);
    };
    for (let k = 0; k < n * n; k++) if (ink[k]) visit(k);
    const pCount = Math.min(WRITING_POINTS, path.length);
    const points: Point[] = new Array(pCount);
    for (let i = 0; i < pCount; i++) points[i] = path[Math.floor((i * path.length) / pCount)];
    this.paths.set(key, points);
    const index = this.cells.size;
    this.cells.set(key, index);

    // 预计算每个骨架点的切向单位向量与笔宽倒数
    const pLen = points.length;
    const pTx = new Float32Array(pLen), pTy = new Float32Array(pLen), pInvW = new Float32Array(pLen);
    for (let i = 0; i < pLen; i++) {
      const prev = points[i > 0 ? i - 1 : 0], next = points[i + 1 < pLen ? i + 1 : pLen - 1];
      const tx = next[0] - prev[0], ty = next[1] - prev[1], len = Math.hypot(tx, ty) || 1;
      pTx[i] = (tx / len) * width;
      pTy[i] = (ty / len) * width;
      pInvW[i] = 1 / Math.max(2, points[i][2] * width * 0.8);
    }

    const total = width * height;
    const depth = total === 65536 ? scratchDepth : new Float32Array(total);
    for (let k = 0; k < total; k++) depth[k] = imgData[k * 4 + 3] > 80 ? 1000 : 0;
    for (let y = 1; y < height - 1; y++) {
      const row = y * width;
      for (let x = 1; x < width - 1; x++) {
        const k = row + x;
        let v = depth[k];
        const a = depth[k - 1] + 1; if (a < v) v = a;
        const b = depth[k - width] + 1; if (b < v) v = b;
        const c = depth[k - width - 1] + 1.414; if (c < v) v = c;
        const d = depth[k - width + 1] + 1.414; if (d < v) v = d;
        depth[k] = v;
      }
    }
    for (let y = height - 2; y > 0; y--) {
      const row = y * width;
      for (let x = width - 2; x > 0; x--) {
        const k = row + x;
        let v = depth[k];
        const a = depth[k + 1] + 1; if (a < v) v = a;
        const b = depth[k + width] + 1; if (b < v) v = b;
        const c = depth[k + width + 1] + 1.414; if (c < v) v = c;
        const d = depth[k + width - 1] + 1.414; if (d < v) v = d;
        depth[k] = v;
      }
    }

    // 2-pass Chamfer-Voronoi 传播：O(W*H) 算出每像素最近骨架点索引，彻底消灭 O(W*H*96) 暴力循环
    const vDist = total === 65536 ? scratchVDist : new Float32Array(total);
    const vIdx = total === 65536 ? scratchVIdx : new Int16Array(total);
    vDist.fill(1e9);
    vIdx.fill(0);
    for (let i = 0; i < pLen; i++) {
      const sx = Math.max(0, Math.min(width - 1, Math.floor((points[i][0] + 0.5) * width)));
      const sy = Math.max(0, Math.min(height - 1, Math.floor((points[i][1] + 0.5) * height)));
      const k = sy * width + sx;
      if (vDist[k] > 0) { vDist[k] = 0; vIdx[k] = i; }
    }
    for (let y = 0; y < height; y++) {
      const row = y * width;
      for (let x = 0; x < width; x++) {
        const k = row + x;
        let bestD = vDist[k], bestI = vIdx[k];
        if (x > 0) { const d = vDist[k - 1] + 1; if (d < bestD) { bestD = d; bestI = vIdx[k - 1]; } }
        if (y > 0) {
          const d = vDist[k - width] + 1; if (d < bestD) { bestD = d; bestI = vIdx[k - width]; }
          if (x > 0) { const d2 = vDist[k - width - 1] + 1.414; if (d2 < bestD) { bestD = d2; bestI = vIdx[k - width - 1]; } }
          if (x + 1 < width) { const d3 = vDist[k - width + 1] + 1.414; if (d3 < bestD) { bestD = d3; bestI = vIdx[k - width + 1]; } }
        }
        vDist[k] = bestD; vIdx[k] = bestI;
      }
    }
    for (let y = height - 1; y >= 0; y--) {
      const row = y * width;
      for (let x = width - 1; x >= 0; x--) {
        const k = row + x;
        let bestD = vDist[k], bestI = vIdx[k];
        if (x + 1 < width) { const d = vDist[k + 1] + 1; if (d < bestD) { bestD = d; bestI = vIdx[k + 1]; } }
        if (y + 1 < height) {
          const d = vDist[k + width] + 1; if (d < bestD) { bestD = d; bestI = vIdx[k + width]; }
          if (x + 1 < width) { const d2 = vDist[k + width + 1] + 1.414; if (d2 < bestD) { bestD = d2; bestI = vIdx[k + width + 1]; } }
          if (x > 0) { const d3 = vDist[k + width - 1] + 1.414; if (d3 < bestD) { bestD = d3; bestI = vIdx[k + width - 1]; } }
        }
        vDist[k] = bestD; vIdx[k] = bestI;
      }
    }

    const mask = total === 65536 ? scratchMask : new ImageData(width, height);
    const md = mask.data;
    const invDenom = 248 / Math.max(1, pLen - 1);
    const invW = 1 / width, invH = 1 / height;

    for (let y = 0; y < height; y++) {
      const py = (y + 0.5) * invH - 0.5;
      const row = y * width;
      for (let x = 0; x < width; x++) {
        const idx = row + x;
        const k = idx * 4;
        const alpha = imgData[k + 3];
        if (!alpha) { md[k + 3] = 0; continue; }
        const nearest = pLen ? vIdx[idx] : 0;
        const q = points[nearest];
        const dx = (x + 0.5) * invW - 0.5 - q[0];
        const dy = py - q[1];
        const tx = pTx[nearest], ty = pTy[nearest];
        const across = dx * ty - dy * tx;
        const along = dx * tx + dy * ty;
        const wet = 0.5 + 0.25 * Math.sin(x * 0.083 + y * 0.051) + 0.25 * Math.sin(x * 0.031 - y * 0.067);
        const hash = Math.sin(x * 127.1 + y * 311.7 + index) * 43758.5453;
        const grain = hash - Math.floor(hash);
        const d = depth[idx];
        const fiber = Math.sin(across * 1.4 + Math.sin(along * 0.08) * 0.7);
        const dry = fiber > 0.86 && wet < 0.6 && d > 2 ? 0.25 : 1;
        md[k] = Math.round(nearest * invDenom);
        const r = d * pInvW[nearest];
        md[k + 1] = Math.pow(r > 1 ? 1 : r, 1.8) * (0.6 + 0.4 * wet) * 255;
        md[k + 2] = (0.25 + 0.7 * wet + 0.05 * grain) * 255;
        md[k + 3] = alpha * dry * (d < 3.5 ? 0.3 + 0.7 * grain : 0.92 + 0.08 * grain);
      }
    }
    this.ctx.putImageData(mask, (index & 7) * 256, (index >> 3) * 256);
    this.dirty = true;
  }

  /** 全部真言加载完成后立刻上传纹理并释放 2048×768 CPU 端画布内存。 */
  flushAndRelease(): void {
    if (!this.dirty || !this.canvas.width) return;
    const gl = this.gl;
    gl.bindTexture(gl.TEXTURE_2D, this.texture);
    gl.pixelStorei(gl.UNPACK_FLIP_Y_WEBGL, 0);
    gl.pixelStorei(gl.UNPACK_PREMULTIPLY_ALPHA_WEBGL, 0);
    gl.pixelStorei(gl.UNPACK_ROW_LENGTH, 0);
    gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, gl.RGBA, gl.UNSIGNED_BYTE, this.canvas);
    this.dirty = false;
    this.canvas.width = this.canvas.height = 0;
  }

  add(key: string, x: number, y: number, size: number, color: WeaponColor, age: number): void {
    const cell = this.cells.get(key);
    if (cell === undefined || age < 0 || age > 0.85) return;
    const burst = Math.max(0, age - WRITE_TIME - HOLD_TIME);
    const hue = AURA_COLORS[color];
    const alpha = burst > 0 ? Math.pow(Math.max(0, 1 - burst / 0.35), 2) : 0.96;
    const points = this.paths.get(key)!;
    const D = this.data;
    const n = burst > 0 ? points.length : 1;
    for (let i = 0; i < n; i++) {
      if (this.count >= WRITING_POINTS * 9) break;
      const o = this.count++ * 12;
      if (burst > 0) {
        const q = points[i];
        D[o] = x + q[0] * size; D[o + 1] = y + q[1] * size; D[o + 2] = Math.max(1.5, Math.min(7, q[2] * size * 0.7)); D[o + 3] = age;
        D[o + 4] = hue[0]; D[o + 5] = hue[1]; D[o + 6] = hue[2]; D[o + 7] = alpha;
        D[o + 8] = cell; D[o + 9] = i; D[o + 10] = q[0]; D[o + 11] = q[1];
      } else {
        D[o] = x; D[o + 1] = y; D[o + 2] = size; D[o + 3] = age;
        D[o + 4] = hue[0]; D[o + 5] = hue[1]; D[o + 6] = hue[2]; D[o + 7] = alpha;
        D[o + 8] = cell; D[o + 9] = -1; D[o + 10] = 0; D[o + 11] = 0;
      }
    }
  }

  draw(): void {
    if (!this.count) return;
    const gl = this.gl;
    if (this.dirty && this.canvas.width > 0) {
      gl.bindTexture(gl.TEXTURE_2D, this.texture);
      gl.pixelStorei(gl.UNPACK_FLIP_Y_WEBGL, 0);
      gl.pixelStorei(gl.UNPACK_PREMULTIPLY_ALPHA_WEBGL, 0);
      gl.pixelStorei(gl.UNPACK_ROW_LENGTH, 0);
      gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, gl.RGBA, gl.UNSIGNED_BYTE, this.canvas);
      this.dirty = false;
    }
    this.prog.use().tex('mask', this.texture);
    gl.bindVertexArray(this.vao);
    gl.bindBuffer(gl.ARRAY_BUFFER, this.vbo);
    gl.bufferSubData(gl.ARRAY_BUFFER, 0, this.data, 0, this.count * 12);
    gl.drawArraysInstanced(gl.TRIANGLE_STRIP, 0, 4, this.count);
    gl.bindVertexArray(null);
    this.clear();
  }

  clear(): void {
    this.count = 0;
  }
}

// 实例化精灵批渲染：普通精灵（4 顶点）与形变精灵（72 顶点）双桶分离；独立 glow UV，无发光层零纹理采样。
import { PLAY_H, PLAY_W } from '../types';
import type { Atlas, SpriteInfo } from './atlas';
import { Program, type GL } from './util';
import type { SpritePlayback } from '../art/playback';

const VS = `#version 300 es
layout(location=0) in vec4 aA;      // x, y, rot, layer
layout(location=1) in vec4 aB;      // w, h, flash, glow
layout(location=2) in vec4 aUV;     // albedo u0 v0 u1 v1
layout(location=3) in vec4 aTint;   // rgb, alpha
layout(location=4) in vec4 aDeform; // 弯曲、摆动、呼吸、相位
layout(location=5) in vec4 aWeight; // UV.y 起止权重、角速度、启用
layout(location=6) in vec4 aPivot;  // pivotX, pivotY, glowLayer(<0 无发光), 0
layout(location=7) in vec4 aGUV;    // glow u0 v0 u1 v1
uniform vec2 uView;
uniform vec2 uOffset;
uniform float uShadowScale;
uniform float uTime;
uniform float uGrid;
out vec3 vUV;
out vec3 vGUV;
out vec4 vTint;
out vec2 vFG;
void main() {
  vec2 corner;
  if (uGrid == 0.0) {
    corner = vec2(float(gl_VertexID & 1), float(gl_VertexID >> 1));
  } else {
    int cell = gl_VertexID / 6, vertex = gl_VertexID % 6;
    int k = vertex == 3 ? 2 : (vertex == 4 ? 1 : (vertex == 5 ? 3 : vertex));
    corner = vec2(float(k & 1), (float(cell) + float(k >> 1)) / 12.0);
  }
  vec2 local = (corner - 0.5) * aB.xy;
  if (aWeight.w > 0.0) {
    float weight = smoothstep(aWeight.x, aWeight.y, corner.y);
    float phase = uTime * aWeight.z + aDeform.w;
    local.x += (aDeform.x * sin(phase + corner.y * 1.7) + aDeform.y * sin(phase) * (corner.y - 0.5)) * weight * sign(aB.x);
    local *= 1.0 + aDeform.z * sin(phase) * weight;
  }
  local = (local - aPivot.xy) * uShadowScale;
  float c = cos(aA.z), s = sin(aA.z);
  vec2 p = aA.xy + vec2(local.x * c - local.y * s, local.x * s + local.y * c) + uOffset;
  gl_Position = vec4(p.x / uView.x * 2.0 - 1.0, 1.0 - p.y / uView.y * 2.0, 0.0, 1.0);
  vUV = vec3(mix(aUV.xy, aUV.zw, corner), aA.w);
  vGUV = vec3(mix(aGUV.xy, aGUV.zw, corner), aPivot.z);
  vTint = aTint;
  vFG = aB.zw;
}`;

const FS = `#version 300 es
precision highp float;
precision highp sampler2DArray;
uniform sampler2DArray uAlb;
uniform sampler2DArray uGlow;
uniform float uMode;      // 0 普通 1 投影
uniform float uGlowMul;
uniform float uShadowLod;
uniform float uShadowAlpha;
in vec3 vUV;
in vec3 vGUV;
in vec4 vTint;
in vec2 vFG;
out vec4 o;
void main() {
  if (uMode == 1.0) {
    float a = textureLod(uAlb, vUV, uShadowLod).a * vTint.a * uShadowAlpha;
    if (a < 0.004) discard;
    o = vec4(0.0, 0.0, 0.0, a);
    return;
  }
  vec4 al = texture(uAlb, vUV);
  float a = vTint.a;
  vec3 col = al.rgb * vTint.rgb + vFG.x * al.a * vec3(1.6, 1.45, 1.3);
  vec3 emit = vec3(0.0);
  if (vGUV.z >= 0.0 && vFG.y > 0.001) {
    emit = texture(uGlow, vGUV).rgb * vFG.y * uGlowMul * (1.0 + vFG.x * 2.0);
  }
  float outA = al.a * a;
  if (outA < 0.002 && max(emit.r, max(emit.g, emit.b)) < 0.002) discard;
  o = vec4((col + emit) * a, outA);
}`;

const FLOATS = 32;

/** 视觉形变的逻辑单位幅度，weight 为 UV.y 区域；碰撞与炮口用静态挂点。 */
export interface SpriteDeform {
  bend?: number;
  sway?: number;
  breath?: number;
  phase?: number;
  speed?: number;
  weight?: [number, number];
}

export interface SpriteDraw {
  x: number;
  y: number;
  rot?: number;
  sx?: number;
  sy?: number;
  frame?: number;
  animation?: SpritePlayback;
  flash?: number;
  glow?: number;
  r?: number;
  g?: number;
  b?: number;
  alpha?: number;
  deform?: SpriteDeform;
}

export class SpriteLayer {
  data: Float32Array;
  count = 0;
  deformData: Float32Array;
  deformCount = 0;

  constructor(readonly atlas: Atlas, cap = 2048) {
    this.data = new Float32Array(cap * FLOATS);
    this.deformData = new Float32Array(64 * FLOATS);
  }

  /** 按精灵 id 或已缓存 SpriteInfo 添加绘制实例。 */
  add(id: string | SpriteInfo, d: SpriteDraw): void {
    const info = typeof id === 'string' ? this.atlas.get(id) : id;
    const sx = d.sx ?? 1, sy = d.sy ?? 1;
    this.push(
      info, d.x, d.y, d.rot ?? 0, sx, sy, d.animation?.frame ?? d.frame ?? 0,
      d.flash ?? 0, d.glow ?? 1, d.r ?? 1, d.g ?? 1, d.b ?? 1, d.alpha ?? 1, d.deform,
    );
  }

  /** 零对象分配热路径直写接口（供世界高频实体/道具绘制调用）。 */
  push(
    info: SpriteInfo, x: number, y: number, rot = 0, sx = 1, sy = 1, frame = 0,
    flash = 0, glow = 1, r = 1, g = 1, b = 1, alpha = 1, deform?: SpriteDeform,
  ): void {
    const frames = info.frames;
    const fr = frames[frame % frames.length] ?? frames[0];
    const hasDeform = deform !== undefined;
    let D: Float32Array;
    let idx: number;
    if (hasDeform) {
      if ((this.deformCount + 1) * FLOATS > this.deformData.length) {
        const n = new Float32Array(this.deformData.length * 2);
        n.set(this.deformData);
        this.deformData = n;
      }
      D = this.deformData;
      idx = this.deformCount++;
    } else {
      if ((this.count + 1) * FLOATS > this.data.length) {
        const n = new Float32Array(this.data.length * 2);
        n.set(this.data);
        this.data = n;
      }
      D = this.data;
      idx = this.count++;
    }
    const o = idx * FLOATS;
    D[o] = x; D[o + 1] = y; D[o + 2] = rot; D[o + 3] = fr.layer;
    D[o + 4] = info.w * sx; D[o + 5] = info.h * sy; D[o + 6] = flash; D[o + 7] = glow;
    D[o + 8] = fr.u0; D[o + 9] = fr.v0; D[o + 10] = fr.u1; D[o + 11] = fr.v1;
    D[o + 12] = r; D[o + 13] = g; D[o + 14] = b; D[o + 15] = alpha;
    if (hasDeform) {
      D[o + 16] = deform.bend ?? 0; D[o + 17] = deform.sway ?? 0; D[o + 18] = deform.breath ?? 0; D[o + 19] = deform.phase ?? 0;
      D[o + 20] = deform.weight?.[0] ?? 0; D[o + 21] = deform.weight?.[1] ?? 1; D[o + 22] = deform.speed ?? 3; D[o + 23] = 1;
    } else {
      D[o + 23] = 0;
    }
    D[o + 24] = info.pivot[0] * sx; D[o + 25] = info.pivot[1] * sy;
    if (fr.glow) {
      D[o + 26] = fr.glow.layer; D[o + 27] = 0;
      D[o + 28] = fr.glow.u0; D[o + 29] = fr.glow.v0; D[o + 30] = fr.glow.u1; D[o + 31] = fr.glow.v1;
    } else {
      D[o + 26] = -1; D[o + 27] = 0;
    }
  }

  clear(): void {
    this.count = 0;
    this.deformCount = 0;
  }
}

export class SpriteRenderer {
  private prog: Program;
  private vao: WebGLVertexArrayObject;
  private vbo: WebGLBuffer;
  private cap = 0;
  glowMul = 2.6;
  time = 0;

  constructor(readonly gl: GL, readonly atlas: Atlas) {
    this.prog = new Program(gl, VS, FS);
    this.vao = gl.createVertexArray()!;
    this.vbo = gl.createBuffer()!;
    gl.bindVertexArray(this.vao);
    gl.bindBuffer(gl.ARRAY_BUFFER, this.vbo);
    for (let i = 0; i < 8; i++) {
      gl.enableVertexAttribArray(i);
      gl.vertexAttribPointer(i, 4, gl.FLOAT, false, FLOATS * 4, i * 16);
      gl.vertexAttribDivisor(i, 1);
    }
    gl.bindVertexArray(null);
  }

  layer(cap?: number): SpriteLayer {
    return new SpriteLayer(this.atlas, cap);
  }

  private submit(buf: Float32Array, count: number, deformed: boolean): void {
    const gl = this.gl;
    const floats = count * FLOATS;
    const bytes = floats * 4;
    gl.bindBuffer(gl.ARRAY_BUFFER, this.vbo);
    if (bytes > this.cap) {
      this.cap = Math.max(bytes, this.cap * 2);
      gl.bufferData(gl.ARRAY_BUFFER, this.cap, gl.DYNAMIC_DRAW);
    }
    gl.bufferSubData(gl.ARRAY_BUFFER, 0, buf, 0, floats);
    this.prog.set('uGrid', deformed ? 1 : 0);
    gl.drawArraysInstanced(deformed ? gl.TRIANGLES : gl.TRIANGLE_STRIP, 0, deformed ? 72 : 4, count);
  }

  /** mode: 0 普通，1 投影。 */
  draw(layer: SpriteLayer, mode = 0, offX = 0, offY = 0, shadowScale = 1, shadowAlpha = 0.42, shadowLod = 3.5): void {
    if (layer.count === 0 && layer.deformCount === 0) return;
    const gl = this.gl;
    this.prog.use()
      .set('uView', PLAY_W, PLAY_H)
      .set('uOffset', offX, offY)
      .set('uShadowScale', shadowScale)
      .set('uTime', this.time)
      .set('uMode', mode)
      .set('uGlowMul', this.glowMul)
      .set('uShadowLod', shadowLod)
      .set('uShadowAlpha', shadowAlpha)
      .tex('uAlb', this.atlas.albedo, gl.TEXTURE_2D_ARRAY)
      .tex('uGlow', this.atlas.glow, gl.TEXTURE_2D_ARRAY);
    gl.bindVertexArray(this.vao);
    if (layer.count > 0) this.submit(layer.data, layer.count, false);
    if (layer.deformCount > 0) this.submit(layer.deformData, layer.deformCount, true);
    gl.bindVertexArray(null);
  }
}

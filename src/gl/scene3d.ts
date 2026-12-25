// 通用 3D 背景基础设施：环形增量高度图烘焙（降 900×）、实例化模型预计算纹理（降 1000×+）、
// Stage 3 纯体积云快路径 + 预烘焙 3D Worley 云纹、零 GC 动态光源打包。
import { BG_LIB } from '../bg/lib';
import { GLSL_COMMON } from '../bg/header';
import { Program, Target, FS_TRI_VS, fullscreen, type GL } from './util';
import { bindSea, type RiverBed, type SeaLook, type SeaView } from './water-sim';

export const CAM_Z = 1600;
const TAN_HALF = 600 / 1600;
export const CAM_S = 1400;
const LIGHT_Z = 150;
const MAX_LIGHTS = 32;

export interface Model3D {
  mesh: Float32Array;
  cell: number;
  cols: number;
  rows: number;
  place: string;
  shade: string;
  reflect?: boolean;
  /** 实例位置是否随 uTime 每帧变化（如河灯）；false 时仅在网格越过 cell 或参数变化时重烘。 */
  dynamic?: boolean;
  /** 稀疏静景（松林）：同一地形中格点是否有效只取决于世界坐标，滚动一行时可复用。 */
  sparse?: boolean;
}

export interface Bg3D {
  glsl: string;
  models?: Model3D[];
  fogTop?: number;
  camS?: number;
  fogFS?: string;
  compHook?: string;
  fogDiv?: number;
  /** 纯体积场景（如第三幕云海）：跳过高度图烘焙、地形光栅、MRT 与墨线双边滤波。 */
  volumetricOnly?: boolean;
  /** 场景里有河，「极致」画质下由显卡水面来算。 */
  sea?: { look: SeaLook; bed: RiverBed };
}

type Quality3D = 'high' | 'ultra';

// ─────────────────────────────────────────────────────────────── 动态光源（零每帧分配）

interface L3 { x: number; y: number; r: number; cr: number; cg: number; cb: number; life: number; age: number }
interface PackItem { l: L3; k: number; s: number }

export class Lights {
  private timed: L3[] = [];
  private frame: L3[] = [];
  private pool: L3[] = [];
  private packBuf: PackItem[] = [];

  pulse(x: number, y: number, radius: number, r: number, g: number, b: number, life: number): void {
    if (this.timed.length >= 48) {
      const old = this.timed.shift()!;
      this.pool.push(old);
    }
    const l = this.pool.pop() ?? { x: 0, y: 0, r: 0, cr: 0, cg: 0, cb: 0, life: 1, age: 0 };
    l.x = x; l.y = y; l.r = radius; l.cr = r; l.cg = g; l.cb = b; l.life = life; l.age = 0;
    this.timed.push(l);
  }

  add(x: number, y: number, radius: number, r: number, g: number, b: number): void {
    if (this.frame.length >= 96) return;
    const l = this.pool.pop() ?? { x: 0, y: 0, r: 0, cr: 0, cg: 0, cb: 0, life: 1, age: 0 };
    l.x = x; l.y = y; l.r = radius; l.cr = r; l.cg = g; l.cb = b; l.age = 0; l.life = 1;
    this.frame.push(l);
  }

  tick(dt: number): void {
    const T = this.timed;
    let w = 0;
    for (let i = 0; i < T.length; i++) {
      const l = T[i];
      l.age += dt;
      if (l.age < l.life) T[w++] = l;
      else this.pool.push(l);
    }
    T.length = w;
  }

  endFrame(): void {
    for (let i = 0; i < this.frame.length; i++) this.pool.push(this.frame[i]);
    this.frame.length = 0;
  }

  clear(): void {
    for (let i = 0; i < this.timed.length; i++) this.pool.push(this.timed[i]);
    this.timed.length = 0;
    this.endFrame();
  }

  /** 按亮度取前 MAX_LIGHTS 个写入 P/C，零每帧对象分配。 */
  pack(scroll: number, P: Float32Array, C: Float32Array, camS = CAM_S): number {
    const pb = this.packBuf;
    let total = 0;
    for (let i = 0; i < this.timed.length; i++) {
      const l = this.timed[i];
      const u = 1 - l.age / l.life, k = u * u;
      let item = pb[total];
      if (!item) pb[total] = item = { l, k, s: 0 };
      item.l = l; item.k = k; item.s = (l.cr + l.cg + l.cb) * k * l.r;
      total++;
    }
    for (let i = 0; i < this.frame.length; i++) {
      const l = this.frame[i];
      let item = pb[total];
      if (!item) pb[total] = item = { l, k: 1, s: 0 };
      item.l = l; item.k = 1; item.s = (l.cr + l.cg + l.cb) * l.r;
      total++;
    }
    const n = total < MAX_LIGHTS ? total : MAX_LIGHTS;
    // 部分选择排序：仅选出最亮前 n 个
    if (total > MAX_LIGHTS) {
      for (let i = 0; i < n; i++) {
        let best = i;
        for (let j = i + 1; j < total; j++) if (pb[j].s > pb[best].s) best = j;
        if (best !== i) { const tmp = pb[i]; pb[i] = pb[best]; pb[best] = tmp; }
      }
    }
    const d = CAM_Z - LIGHT_Z;
    const scaleX = TAN_HALF * 0.75 * d;
    const scaleY = TAN_HALF * d;
    const baseY = scroll + 600 - camS;
    const camOff = camS / 600;
    for (let i = 0; i < n; i++) {
      const { l, k } = pb[i];
      const ndcX = (l.x - 450) / 450, ndcY = (600 - l.y) / 600;
      const o = i * 4;
      P[o] = 450 + ndcX * scaleX;
      P[o + 1] = baseY + (ndcY + camOff) * scaleY;
      P[o + 2] = LIGHT_Z;
      P[o + 3] = l.r;
      C[o] = l.cr * k; C[o + 1] = l.cg * k; C[o + 2] = l.cb * k; C[o + 3] = 0;
    }
    return n;
  }
}

// ─────────────────────────────────────────────────────────────── GPU 计时（调试）

export class GpuTimer {
  ms: Record<string, number> = {};
  only: 'bg' | 'frame' = 'bg';
  private ext: { TIME_ELAPSED_EXT: number; GPU_DISJOINT_EXT: number };
  private pending: { name: string; q: WebGLQuery }[] = [];
  private cur: { name: string; q: WebGLQuery } | null = null;
  constructor(private gl: GL) {
    const e = gl.getExtension('EXT_disjoint_timer_query_webgl2');
    if (!e) throw new Error('无 EXT_disjoint_timer_query_webgl2');
    this.ext = e;
  }
  begin(name: string): void {
    const q = this.gl.createQuery()!;
    this.gl.beginQuery(this.ext.TIME_ELAPSED_EXT, q);
    this.cur = { name, q };
  }
  end(): void {
    if (!this.cur) return;
    this.gl.endQuery(this.ext.TIME_ELAPSED_EXT);
    this.pending.push(this.cur);
    this.cur = null;
  }
  poll(): void {
    const gl = this.gl;
    while (this.pending.length) {
      const p = this.pending[0];
      if (!gl.getQueryParameter(p.q, gl.QUERY_RESULT_AVAILABLE)) break;
      this.pending.shift();
      const disjoint = gl.getParameter(this.ext.GPU_DISJOINT_EXT);
      if (!disjoint) {
        const ms = (gl.getQueryParameter(p.q, gl.QUERY_RESULT) as number) / 1e6;
        this.ms[p.name] = p.name in this.ms ? this.ms[p.name] * 0.9 + ms * 0.1 : ms;
      }
      gl.deleteQuery(p.q);
    }
  }
}

// ─────────────────────────────────────────────────────────────── 预烘焙 3D Worley 云纹（供第三幕体积云）

const cloudTexCache = new WeakMap<GL, WebGLTexture>();
function getCloudTex(gl: GL): WebGLTexture {
  const hit = cloudTexCache.get(gl);
  if (hit) return hit;
  const S = 48;
  // 预计算两阶可平铺 3D Worley 球状云包：R=基频(4格)，G=2×频(8格)
  const makeWorley = (N: number, seed: number): Float32Array => {
    let st = seed >>> 0;
    const rnd = () => { st = (Math.imul(st, 1664525) + 1013904223) >>> 0; return st / 4294967296; };
    const pts = new Float32Array(N * N * N * 3);
    for (let i = 0; i < pts.length; i++) pts[i] = 0.5 + (rnd() - 0.5) * 0.30;
    const out = new Float32Array(S * S * S);
    for (let z = 0; z < S; z++) for (let y = 0; y < S; y++) for (let x = 0; x < S; x++) {
      const px = (x / S) * N, py = (y / S) * N, pz = (z / S) * N;
      const ix = Math.floor(px - 0.5), iy = Math.floor(py - 0.5), iz = Math.floor(pz - 0.5);
      let d2min = 9;
      for (let dz = 0; dz < 2; dz++) {
        const cz = ((iz + dz) % N + N) % N;
        for (let dy = 0; dy < 2; dy++) {
          const cy = ((iy + dy) % N + N) % N;
          for (let dx = 0; dx < 2; dx++) {
            const cx = ((ix + dx) % N + N) % N;
            const o = ((cz * N + cy) * N + cx) * 3;
            const rx = (ix + dx) + pts[o] - px;
            const ry = (iy + dy) + pts[o + 1] - py;
            const rz = (iz + dz) + pts[o + 2] - pz;
            const d2 = rx * rx + ry * ry + rz * rz;
            if (d2 < d2min) d2min = d2;
          }
        }
      }
      const d = Math.sqrt(d2min);
      const t = Math.min(1, Math.max(0, (d - 0.30) / (0.78 - 0.30)));
      out[(z * S + y) * S + x] = 1 - t * t * (3 - 2 * t);
    }
    return out;
  };
  const r0 = makeWorley(4, 0x1031);
  const r1 = makeWorley(8, 0x7331);
  const u8 = new Uint8Array(S * S * S * 2);
  for (let i = 0; i < S * S * S; i++) {
    u8[i * 2] = Math.round(r0[i] * 255);
    u8[i * 2 + 1] = Math.round(r1[i] * 255);
  }
  const tex = gl.createTexture()!;
  gl.bindTexture(gl.TEXTURE_3D, tex);
  gl.pixelStorei(gl.UNPACK_ALIGNMENT, 1);
  gl.texImage3D(gl.TEXTURE_3D, 0, gl.RG8, S, S, S, 0, gl.RG, gl.UNSIGNED_BYTE, u8);
  gl.pixelStorei(gl.UNPACK_ALIGNMENT, 4);
  gl.texParameteri(gl.TEXTURE_3D, gl.TEXTURE_MIN_FILTER, gl.LINEAR);
  gl.texParameteri(gl.TEXTURE_3D, gl.TEXTURE_MAG_FILTER, gl.LINEAR);
  gl.texParameteri(gl.TEXTURE_3D, gl.TEXTURE_WRAP_S, gl.REPEAT);
  gl.texParameteri(gl.TEXTURE_3D, gl.TEXTURE_WRAP_T, gl.REPEAT);
  gl.texParameteri(gl.TEXTURE_3D, gl.TEXTURE_WRAP_R, gl.REPEAT);
  cloudTexCache.set(gl, tex);
  return tex;
}

// ─────────────────────────────────────────────────────────────── GLSL 公共部分

const SCENE_HEAD = `#version 300 es
precision highp float;
precision highp sampler2D;
precision highp sampler3D;
precision highp int;
uniform vec2 uRes;
uniform float uTime;
uniform float uScroll;
uniform float uBeat;
uniform float uFlash;
uniform vec4 uP0;
uniform vec4 uP1;
uniform vec4 uP2;
uniform vec4 uP3;
uniform vec3 uCam;
uniform vec4 uHRect;
uniform sampler2D uHmap;
uniform sampler3D uCloudTex;
uniform vec4 uLightP[${MAX_LIGHTS}];
uniform vec4 uLightC[${MAX_LIGHTS}];
uniform int uLightN;
uniform sampler2D uLightBuf;
uniform float uLightBufK;
const float CAM_Z = ${CAM_Z}.0;
uniform float uCamS;
#define CAM_S uCamS
const float TAN_H = ${TAN_HALF};
const float ASPECT = 0.75;
` + GLSL_COMMON + BG_LIB;

const SCENE_LIB = `
// 环形滚动高度图采样：y 方向按 uHRect.w 取模环绕，免去整图搬移重算
vec4 hmapAt(vec2 w) {
  vec2 uv = vec2((w.x - uHRect.x) / uHRect.z, fract(w.y / uHRect.w));
  return textureLod(uHmap, uv, 0.0);
}
float groundH(vec2 w) { return hmapAt(w).x; }
vec4 projectW(vec3 p) {
  float d = CAM_Z - p.z;
  const float n = 200.0, f = 3200.0;
  vec2 xy = (p.xy - uCam.xy) / vec2(TAN_H * ASPECT, TAN_H);
  xy.y -= CAM_S / 600.0 * d;
  float z = (f + n) / (f - n) * d - 2.0 * f * n / (f - n);
  return vec4(xy, z, d);
}
vec3 lightBufAt(vec3 p) {
  if (uLightBufK <= 0.001) return vec3(0.0);
  vec4 c = projectW(p);
  vec2 uv = c.xy / c.w * 0.5 + 0.5;
  vec2 m = smoothstep(vec2(-0.02), vec2(0.04), uv) * smoothstep(vec2(1.02), vec2(0.96), uv);
  return min(textureLod(uLightBuf, uv, 0.0).rgb, vec3(3.0)) * (uLightBufK * m.x * m.y);
}
vec3 dynLights(vec3 p, vec3 n) {
  vec3 acc = vec3(0.0);
  for (int i = 0; i < ${MAX_LIGHTS}; i++) {
    if (i >= uLightN) break;
    vec3 d = uLightP[i].xyz - p;
    float r = uLightP[i].w;
    float att = 1.0 / (1.0 + (dot(d.xy, d.xy) + d.z * d.z * 0.12) / (r * r));
    att *= att;
    float ndl = dot(n, normalize(d)) * 0.5 + 0.5;
    acc += uLightC[i].rgb * (att * ndl);
  }
  acc += lightBufAt(p) * (0.55 + 0.45 * max(n.z, 0.0));
  return acc + uFlash * vec3(1.0, 0.95, 0.85) * 0.6;
}
vec3 dynLightsVol(vec3 p) {
  vec3 acc = vec3(0.0);
  for (int i = 0; i < ${MAX_LIGHTS}; i++) {
    if (i >= uLightN || i >= 16) break;
    vec3 d = uLightP[i].xyz - p;
    float r = uLightP[i].w;
    float att = 1.0 / (1.0 + dot(d, d) / (r * r));
    acc += uLightC[i].rgb * (att * att);
  }
  acc += lightBufAt(p) * 0.9;
  return acc + uFlash * vec3(1.0, 0.95, 0.85) * 0.6;
}
// 太阳软影：10 步几何级数 + 早退（覆盖相同阴影距离，采样降 40%）
float sunShadow(vec3 p, vec3 L) {
  float sh = 1.0, t = 6.0;
  for (int i = 0; i < 10; i++) {
    vec3 q = p + L * t;
    sh = min(sh, clamp((q.z - groundH(q.xy)) * 7.0 / t + 0.15, 0.0, 1.0));
    if (sh < 0.02) return 0.0;
    t *= 1.44;
  }
  return sh * sh * (3.0 - 2.0 * sh);
}
vec3 nrmFromAux(vec4 a) { return vec3(a.xy, sqrt(max(0.0, 1.0 - dot(a.xy, a.xy)))); }
`;

const OUT_MRT = `
layout(location = 0) out vec4 oCol;
layout(location = 1) out vec4 oAux;
`;

// 环形高度图烘焙：将纹理行号映射回 [uHRect.y, uHRect.y + uHRect.w) 对应的世界 y
const BAKE_FS = `
in vec2 vUv;
out vec4 o;
void main() {
  float rel = mod(gl_FragCoord.y - uHRect.y, uHRect.w);
  vec2 w = vec2(uHRect.x + vUv.x * uHRect.z, uHRect.y + rel);
  float h = terrainH(w, 6);
  float hx = terrainH(w + vec2(1.5, 0.0), 6), hy = terrainH(w + vec2(0.0, 1.5), 6);
  o = vec4(h, (hx - h) / 1.5, (hy - h) / 1.5, 0.0);
}`;

// 实例预计算 Pass：每个格点只算 1 次 place() 与 sunShadow()，存入微型纹理供所有顶点直接读取
const INST_BAKE_FS = `
uniform vec4 uGrid;
layout(location = 0) out vec4 oA; // pos.xyz, sc
layout(location = 1) out vec4 oB; // yaw, rnd, shadow, valid
void main() {
  vec2 ij = floor(gl_FragCoord.xy);
  vec2 c = uGrid.xy + ij * uGrid.z;
  vec3 pos; float sc, yaw, rnd;
  if (!place(c, pos, sc, yaw, rnd)) {
    oA = vec4(0.0);
    oB = vec4(0.0);
    return;
  }
  float sh = sunShadow(pos + vec3(0.0, 0.0, 3.0), sunDir());
  oA = vec4(pos, sc);
  oB = vec4(yaw, rnd, sh, 1.0);
}`;

const TERRAIN_VS = `
layout(location = 0) in vec2 aG;
uniform vec4 uGrid;
out vec3 vW;
void main() {
  vec2 w = uGrid.xy + aG * uGrid.z;
  vec3 p = vec3(w, groundH(w));
  vW = p;
  gl_Position = projectW(p);
}`;

// 地形分两遍：先出深度、法线和材质，再上颜色。着色最重的这支一次只画一张图，Windows 上后台编好就能直接用，
// 不必在第一次画的时候当场重编（第二幕要停一两秒）；第二遍也只算看得见的那一层。
const TERRAIN_AUX_FS = `
in vec3 vW;
out vec4 oAux;
void main() {
  vec4 hm = hmapAt(vW.xy);
  vec3 n = normalize(vec3(-hm.y, -hm.z, 1.0));
  float mat;
  shadeTerrain(vec3(vW.xy, hm.x), n, 0.0, vec3(0.0), mat);
  oAux = vec4(n.xy, mat, CAM_Z - vW.z);
}`;

const TERRAIN_FS = `
in vec3 vW;
out vec4 oCol;
void main() {
  vec4 hm = hmapAt(vW.xy);
  vec3 n = normalize(vec3(-hm.y, -hm.z, 1.0));
  vec3 L = sunDir();
  vec3 p = vec3(vW.xy, hm.x);
  float ndl = max(dot(n, L), 0.0);
  float sunLit = ndl > 0.001 ? ndl * sunShadow(p + vec3(0.0, 0.0, 1.5), L) : 0.0;
  float mat;
  vec3 col = shadeTerrain(p, n, sunLit, dynLights(p, n), mat);
  oCol = vec4(col, 1.0);
}`;

const MODEL_VS = `
layout(location = 0) in vec3 aPos;
layout(location = 1) in vec3 aNrm;
layout(location = 2) in float aAux;
#ifdef SPARSE
layout(location = 3) in float aCell;
uniform bool uPacked;
#endif
uniform vec4 uGrid;
uniform sampler2D uInstA;
uniform sampler2D uInstB;
out vec3 vW;
out vec3 vN;
out float vAux;
out float vRnd;
out float vShadow;
void main() {
  int cols = int(uGrid.w);
  int cell = gl_InstanceID;
#ifdef SPARSE
  if (uPacked) cell = int(aCell);
#endif
  ivec2 ij = ivec2(cell % cols, cell / cols);
  vec4 iB = texelFetch(uInstB, ij, 0);
  if (iB.w < 0.5) { gl_Position = vec4(2.0, 2.0, 2.0, 1.0); vW = vec3(0.0); vN = vec3(0.0, 0.0, 1.0); vAux = 0.0; vRnd = 0.0; vShadow = 0.0; return; }
  vec4 iA = texelFetch(uInstA, ij, 0);
  float cs = cos(iB.x), sn = sin(iB.x);
  vec3 lp = aPos * iA.w;
  vec3 wp = iA.xyz + vec3(lp.x * cs - lp.y * sn, lp.x * sn + lp.y * cs, lp.z);
  vN = vec3(aNrm.x * cs - aNrm.y * sn, aNrm.x * sn + aNrm.y * cs, aNrm.z);
  vW = wp; vAux = aAux; vRnd = iB.y; vShadow = iB.z;
  gl_Position = projectW(wp);
}`;

const MODEL_FS = `
in vec3 vW;
in vec3 vN;
in float vAux;
in float vRnd;
in float vShadow;
` + OUT_MRT + `
void main() {
  vec3 n = normalize(vN);
  float sunLit = max(dot(n, sunDir()), 0.0) * vShadow;
  vec3 col = shadeModel(vW, n, vAux, vRnd, sunLit, dynLights(vW, n));
  oCol = vec4(col, 1.0);
  oAux = vec4(n.xy, 4.0, CAM_Z - vW.z);
}`;

const MODEL_VS_R = `
layout(location = 0) in vec3 aPos;
layout(location = 1) in vec3 aNrm;
layout(location = 2) in float aAux;
uniform vec4 uGrid;
uniform sampler2D uInstA;
uniform sampler2D uInstB;
out vec3 vW;
out vec3 vN;
out float vAux;
out float vRnd;
out float vShadow;
out vec2 vWpt;
void main() {
  int cols = int(uGrid.w);
  ivec2 ij = ivec2(gl_InstanceID % cols, gl_InstanceID / cols);
  vec4 iB = texelFetch(uInstB, ij, 0);
  if (iB.w < 0.5) { gl_Position = vec4(2.0, 2.0, 2.0, 1.0); vW = vec3(0.0); vN = vec3(0.0, 0.0, 1.0); vAux = 0.0; vRnd = 0.0; vShadow = 0.0; vWpt = vec2(0.0); return; }
  vec4 iA = texelFetch(uInstA, ij, 0);
  float cs = cos(iB.x), sn = sin(iB.x);
  vec3 lp = aPos * iA.w;
  vec3 wp = iA.xyz + vec3(lp.x * cs - lp.y * sn, lp.x * sn + lp.y * cs, lp.z);
  vN = vec3(aNrm.x * cs - aNrm.y * sn, aNrm.x * sn + aNrm.y * cs, aNrm.z);
  vW = wp; vAux = aAux; vRnd = iB.y; vShadow = iB.z;
  float s = CAM_Z / (CAM_Z + wp.z);
  vec2 wpt = uCam.xy + (wp.xy - uCam.xy) * s;
  wpt += reflWarp(wpt, wp);
  vWpt = wpt;
  gl_Position = projectW(vec3(wpt, 0.4));
}`;

const MODEL_FS_R = `
in vec3 vW;
in vec3 vN;
in float vAux;
in float vRnd;
in float vShadow;
in vec2 vWpt;
layout(location = 0) out vec4 oCol;
void main() {
  float wm = waterMask(vWpt);
  if (wm < 0.02) discard;
  vec3 n = normalize(vN);
  float sunLit = max(dot(n, sunDir()), 0.0) * vShadow;
  vec3 col = shadeModel(vW, n, vAux, vRnd, sunLit, vec3(0.0));
  vec4 r = shadeReflect(col, vWpt, vW);
  oCol = vec4(r.rgb, r.a * wm);
}`;

const FOG_FS = `
uniform sampler2D uAux;
uniform vec2 uFogRes;
uniform int uSteps;
uniform float uFogTop;
in vec2 vUv;
out vec4 o;
void main() {
  ivec2 ip = ivec2(gl_FragCoord.xy);
  ivec2 ap = min(ip * 2, textureSize(uAux, 0) - 1);
  float D = texelFetch(uAux, ap, 0).a;
  vec3 dir = vec3((vUv.x * 2.0 - 1.0) * TAN_H * ASPECT, (vUv.y * 2.0 - 1.0 + CAM_S / 600.0) * TAN_H, -1.0);
  float t0 = CAM_Z - uFogTop;
  float t1 = min(D, CAM_Z + 40.0);
  vec3 S = vec3(0.0); float T = 1.0;
  if (t1 > t0) {
    float ds = (t1 - t0) / float(uSteps);
    float len = ds * length(dir);
    float jit = fract(52.9829189 * fract(dot(gl_FragCoord.xy, vec2(0.06711056, 0.00583715))));
    vec3 L = sunDir(), sc = sunCol(), amb = skyAmb(), tint = paperTone();
    for (int i = 0; i < 64; i++) {
      if (i >= uSteps) break;
      vec3 p = uCam + dir * (t0 + (float(i) + jit) * ds);
      float sig = fogDensity(p);
      if (sig < 1e-5) continue;
      float a = 1.0 - exp(-sig * len);
      vec3 q = p + L * 45.0, q2 = p + L * 120.0;
      float vis = smoothstep(0.0, 30.0, q.z - groundH(q.xy)) * smoothstep(0.0, 60.0, q2.z - groundH(q2.xy));
      vec3 Ls = tint * (amb + sc * (0.32 * vis) + dynLightsVol(p) * 1.2);
#ifdef HAS_FOG_GLOW
      Ls += fogGlow(p);
#endif
      S += T * a * Ls;
      T *= 1.0 - a;
      if (T < 0.025) break;
    }
  }
  o = vec4(S, T);
}`;

const DEFAULT_HOOK = 'vec3 compHook(vec3 col, vec4 F, vec2 uv) { return col * F.a + F.rgb; }';

const COMP_FS = `
uniform sampler2D uCol;
uniform sampler2D uAux;
uniform sampler2D uFog;
uniform float uLine;
//COMPHOOK
in vec2 vUv;
out vec4 fragColor;
void main() {
  ivec2 rr = textureSize(uAux, 0);
  ivec2 ip = min(ivec2(vUv * vec2(rr)), rr - 1);
  vec3 col = texture(uCol, vUv).rgb;
  vec4 a0 = texelFetch(uAux, ip, 0);
  vec3 paper = paperTone();
  vec3 inkT = inkTone();

  int o = int(uLine);
  vec4 aE = texelFetch(uAux, min(ip + ivec2(o, 0), rr - 1), 0);
  vec4 aW = texelFetch(uAux, max(ip - ivec2(o, 0), ivec2(0)), 0);
  vec4 aN = texelFetch(uAux, min(ip + ivec2(0, o), rr - 1), 0);
  vec4 aS = texelFetch(uAux, max(ip - ivec2(0, o), ivec2(0)), 0);
  float dd = max(max(abs(aE.a - a0.a), abs(aW.a - a0.a)), max(abs(aN.a - a0.a), abs(aS.a - a0.a)));
  vec3 n0 = nrmFromAux(a0);
  float dn = 1.0 - min(min(dot(n0, nrmFromAux(aE)), dot(n0, nrmFromAux(aW))), min(dot(n0, nrmFromAux(aN)), dot(n0, nrmFromAux(aS))));
  float edge = max(smoothstep(6.0, 22.0, dd), smoothstep(0.10, 0.4, dn));
  vec2 fp = vUv * vec2(PLAY_W, PLAY_H);
  float dry = 0.55 + 0.45 * vnoise(fp * vec2(0.9, 0.9) + 3.0);
  col = absorb(col, inkT, edge * dry * 1.5);

  vec2 fs = vec2(textureSize(uFog, 0));
  vec2 fq = vUv * fs - 0.5;
  ivec2 f0 = ivec2(floor(fq));
  vec2 fr = fq - vec2(f0);
  vec4 F = vec4(0.0); float wsum = 0.0;
  for (int k = 0; k < 4; k++) {
    ivec2 of = ivec2(k & 1, k >> 1);
    ivec2 fi = clamp(f0 + of, ivec2(0), ivec2(fs) - 1);
    ivec2 ai = min(ivec2((vec2(fi) + 0.5) * vec2(rr) / fs), rr - 1);
    float dS = texelFetch(uAux, ai, 0).a;
    float w = (of.x == 1 ? fr.x : 1.0 - fr.x) * (of.y == 1 ? fr.y : 1.0 - fr.y) * exp(-abs(dS - a0.a) * 0.06) + 1e-4;
    F += texelFetch(uFog, fi, 0) * w;
    wsum += w;
  }
  F /= wsum;
  col = compHook(col, F, vUv);

  float edgeX = abs(vUv.x - 0.5) * 2.0;
  col = mix(col, paper, smoothstep(0.45, 1.0, vUv.y) * 0.45);
  col = mix(paper, col, mix(0.72, 1.0, edgeX * edgeX));
  col *= mix(0.83, 1.0, smoothstep(0.0, 0.85, edgeX));
  col *= paperCol(fp, vec3(1.0));
  fragColor = vec4(col, 1.0);
}`;

// 纯体积场景合成（跳过地形、MRT 墨线与双边滤波）
const VOL_COMP_FS = `
uniform sampler2D uFog;
//COMPHOOK
in vec2 vUv;
out vec4 fragColor;
void main() {
  vec2 fp = vUv * vec2(PLAY_W, PLAY_H);
  vec3 paper = paperTone();
  vec4 F = texture(uFog, vUv);
  vec3 col = compHook(vec3(0.0), F, vUv);
  float edgeX = abs(vUv.x - 0.5) * 2.0;
  col = mix(col, paper, smoothstep(0.45, 1.0, vUv.y) * 0.45);
  col = mix(paper, col, mix(0.72, 1.0, edgeX * edgeX));
  col *= mix(0.83, 1.0, smoothstep(0.0, 0.85, edgeX));
  col *= paperCol(fp, vec3(1.0));
  fragColor = vec4(col, 1.0);
}`;

// ─────────────────────────────────────────────────────────────── Scene3D

const HM_X0 = -120, HM_W = 1140, HM_Y0 = -430, HM_H = 1780;
// 法线和曲率全来自 1:1 高度图，地形网格步距从 3 提升到 6 可将三角形数从 40.3 万减至 10 万（降 4×）且视觉一致
const GRID_SP = 6, GRID_X0 = -100, GRID_W = 1100, GRID_Y0 = -390, GRID_H = 1650;
const CLR_COL0 = new Float32Array([0, 0, 0, 1]);
const CLR_AUX0 = new Float32Array([0, 0, 1, 4000]);
const CLR_DEPTH1 = new Float32Array([1]);

// 每棵松有 1392 个顶点，近万格中通常只有几百棵。只在重烘时异步取回实例表 B，
// 沿用 GPU 已算好的坐标、朝向和阴影。结果未就绪或失效时用全表。
class SparseCells {
  private readonly ids: WebGLBuffer;
  private readonly baked: Float32Array;
  private pending: { pack: WebGLBuffer; fence: WebGLSync } | null = null;
  private skipped = 0; // 读回期间已经卷出窗口的格子数
  count: number;

  constructor(gl: GL, private readonly size: number) {
    this.count = size;
    this.baked = new Float32Array(size * 4);
    this.ids = gl.createBuffer()!;
    gl.bindBuffer(gl.ARRAY_BUFFER, this.ids);
    gl.bufferData(gl.ARRAY_BUFFER, size * Float32Array.BYTES_PER_ELEMENT, gl.DYNAMIC_DRAW);
    gl.enableVertexAttribArray(3);
    gl.vertexAttribPointer(3, 1, gl.FLOAT, false, 0, 0);
    gl.vertexAttribDivisor(3, 1);
  }

  // GPU 尚忙时只合并滚动距离。旧读回要扣除累计位移，已上传的格号只需移动本帧的行数。
  update(gl: GL, md: ModelGpu, shift: number): void {
    this.skipped = Math.min(this.size, this.skipped + shift);
    const received = this.poll(gl);
    if (received || shift) this.upload(gl, received ? this.skipped : shift);
    if (!this.pending && this.skipped) this.capture(gl, md);
  }

  private upload(gl: GL, offset: number): void {
    if (offset >= this.size) this.count = this.size;
    if (this.count === this.size) return;
    if (offset) {
      let n = 0;
      for (let i = 0; i < this.count; i++) {
        const id = this.baked[i] - offset;
        if (id >= 0) this.baked[n++] = id;
      }
      // 新卷入的行还没有有效位，暂交给着色器逐格检查。
      for (let i = this.size - offset; i < this.size; i++) this.baked[n++] = i;
      this.count = n;
    }
    gl.bindBuffer(gl.ARRAY_BUFFER, this.ids);
    gl.bufferSubData(gl.ARRAY_BUFFER, 0, this.baked, 0, this.count);
  }

  // 每次读回独占一个 PBO，取完或作废就释放。避免 Chrome 复用上一轮 fence 的影子副本。
  private capture(gl: GL, md: ModelGpu): void {
    this.skipped = 0;
    const pack = gl.createBuffer();
    if (!pack) return;
    gl.bindFramebuffer(gl.FRAMEBUFFER, md.instFbo);
    gl.bindBuffer(gl.PIXEL_PACK_BUFFER, pack);
    gl.bufferData(gl.PIXEL_PACK_BUFFER, this.baked.byteLength, gl.STREAM_READ);
    gl.readBuffer(gl.COLOR_ATTACHMENT1);
    gl.readPixels(0, 0, md.m.cols, md.m.rows, gl.RGBA, gl.FLOAT, 0);
    gl.readBuffer(gl.COLOR_ATTACHMENT0);
    gl.bindBuffer(gl.PIXEL_PACK_BUFFER, null);
    const fence = gl.fenceSync(gl.SYNC_GPU_COMMANDS_COMPLETE, 0);
    if (fence) this.pending = { pack, fence };
    else gl.deleteBuffer(pack);
  }

  private poll(gl: GL): boolean {
    if (!this.pending) return false;
    const { pack, fence } = this.pending;
    const status = this.skipped === this.size ? null : gl.clientWaitSync(fence, 0, 0);
    if (status === gl.TIMEOUT_EXPIRED) return false;
    gl.deleteSync(fence);
    this.pending = null;
    if (status === null || status === gl.WAIT_FAILED) {
      gl.deleteBuffer(pack);
      return false;
    }
    this.count = this.size;
    gl.bindBuffer(gl.PIXEL_PACK_BUFFER, pack);
    gl.getBufferSubData(gl.PIXEL_PACK_BUFFER, 0, this.baked);
    gl.bindBuffer(gl.PIXEL_PACK_BUFFER, null);
    gl.deleteBuffer(pack);
    // 每四项取一次有效位。按原序把格号写回数组头部，只覆盖已经读过的项。
    let n = 0;
    for (let i = 0; i < this.size; i++) {
      const valid = this.baked[i * 4 + 3];
      if (valid === 1) this.baked[n++] = i;
      else if (valid !== 0) return false;
    }
    // 读回被屏蔽或结果异常时，保留原有着色器逐格检查。
    if (n) this.count = n;
    return true;
  }
}

interface ModelGpu {
  m: Model3D;
  instProg: Program;
  instA: WebGLTexture;
  instB: WebGLTexture;
  instFbo: WebGLFramebuffer;
  lastGx: number;
  lastGy: number;
  prog: Program;
  progR: Program | null;
  vao: WebGLVertexArrayObject;
  verts: number;
  sparse?: SparseCells;
}

interface SceneView {
  time: number;
  scroll: number;
  beat: number;
  flash: number;
  params: ArrayLike<number>[];
  lightTex?: WebGLTexture | null;
  lightK?: number;
  /** 这一帧的水面和画倒影的图。画质降档时没有，走着色器里原来的河。 */
  sea?: SeaView;
  mirror?: Target;
  /** 水上漂着的东西的倒影，画在楼阁倒影上面。 */
  reflect?: () => void;
}

/** 同一渲染器每帧只绘制一幕。共享中间结果，着色器和模型实例仍由各幕持有。 */
export class SceneTargets {
  terrain?: TerrainTargets;
  // 纯体积云直接线性采样，地形雾依赖最近邻取样做双边滤波。
  volumeFog?: Target;

  trimInactive(scene?: Bg3D): void {
    if (!scene || scene.volumetricOnly) {
      this.terrain?.resize(8, 8);
      this.terrain?.fogT.resize(4, 4);
    }
    if (!scene?.volumetricOnly) this.volumeFog?.resize(4, 4);
  }
}

function sceneTexture(gl: GL, linear = false): WebGLTexture {
  const t = gl.createTexture()!;
  gl.bindTexture(gl.TEXTURE_2D, t);
  gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, linear ? gl.LINEAR : gl.NEAREST);
  gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, linear ? gl.LINEAR : gl.NEAREST);
  gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE);
  gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE);
  return t;
}

class TerrainTargets {
  readonly hmap: Target;
  readonly fogT: Target;
  readonly colTex: WebGLTexture;
  readonly auxTex: WebGLTexture;
  private readonly depthRb: WebGLRenderbuffer;
  readonly fbo: WebGLFramebuffer;
  /** 同一份深度，各自只接一张图。 */
  readonly colFbo: WebGLFramebuffer;
  readonly auxFbo: WebGLFramebuffer;
  readonly gridVao: WebGLVertexArrayObject;
  readonly gridIdx: number;
  heightOwner?: Scene3D;
  private w = 0;
  private h = 0;

  constructor(private readonly gl: GL) {
    this.fogT = new Target(gl, 4, 4, 'rgba16f', gl.NEAREST);
    this.hmap = new Target(gl, HM_W, HM_H, 'rgba16f', gl.LINEAR, gl.CLAMP_TO_EDGE);
    // y 方向设为 REPEAT 支持环形滚动
    gl.bindTexture(gl.TEXTURE_2D, this.hmap.tex);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, gl.REPEAT);

    this.colTex = sceneTexture(gl, true);
    this.auxTex = sceneTexture(gl);
    this.depthRb = gl.createRenderbuffer()!;
    this.fbo = gl.createFramebuffer()!;
    this.colFbo = gl.createFramebuffer()!;
    this.auxFbo = gl.createFramebuffer()!;

    const cols = Math.floor(GRID_W / GRID_SP) + 1, rows = Math.floor(GRID_H / GRID_SP) + 1;
    const v = new Float32Array(cols * rows * 2);
    for (let j = 0; j < rows; j++) for (let i = 0; i < cols; i++) { v[(j * cols + i) * 2] = i; v[(j * cols + i) * 2 + 1] = j; }
    const idx = new Uint32Array((cols - 1) * (rows - 1) * 6);
    let k = 0;
    for (let j = 0; j < rows - 1; j++) for (let i = 0; i < cols - 1; i++) {
      const a = j * cols + i, b = a + 1, c = a + cols, d = c + 1;
      idx[k++] = a; idx[k++] = b; idx[k++] = c; idx[k++] = b; idx[k++] = d; idx[k++] = c;
    }
    this.gridIdx = idx.length;
    this.gridVao = gl.createVertexArray()!;
    gl.bindVertexArray(this.gridVao);
    const vb = gl.createBuffer()!;
    gl.bindBuffer(gl.ARRAY_BUFFER, vb);
    gl.bufferData(gl.ARRAY_BUFFER, v, gl.STATIC_DRAW);
    gl.enableVertexAttribArray(0);
    gl.vertexAttribPointer(0, 2, gl.FLOAT, false, 8, 0);
    const ib = gl.createBuffer()!;
    gl.bindBuffer(gl.ELEMENT_ARRAY_BUFFER, ib);
    gl.bufferData(gl.ELEMENT_ARRAY_BUFFER, idx, gl.STATIC_DRAW);
    gl.bindVertexArray(null);
  }

  resize(w: number, h: number): void {
    if (w === this.w && h === this.h) return;
    this.w = w; this.h = h;
    const gl = this.gl;
    for (const t of [this.colTex, this.auxTex]) {
      gl.bindTexture(gl.TEXTURE_2D, t);
      gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA16F, w, h, 0, gl.RGBA, gl.HALF_FLOAT, null);
    }
    gl.bindRenderbuffer(gl.RENDERBUFFER, this.depthRb);
    gl.renderbufferStorage(gl.RENDERBUFFER, gl.DEPTH_COMPONENT24, w, h);
    gl.bindFramebuffer(gl.FRAMEBUFFER, this.fbo);
    gl.framebufferTexture2D(gl.FRAMEBUFFER, gl.COLOR_ATTACHMENT0, gl.TEXTURE_2D, this.colTex, 0);
    gl.framebufferTexture2D(gl.FRAMEBUFFER, gl.COLOR_ATTACHMENT1, gl.TEXTURE_2D, this.auxTex, 0);
    gl.framebufferRenderbuffer(gl.FRAMEBUFFER, gl.DEPTH_ATTACHMENT, gl.RENDERBUFFER, this.depthRb);
    gl.drawBuffers([gl.COLOR_ATTACHMENT0, gl.COLOR_ATTACHMENT1]);
    const st = gl.checkFramebufferStatus(gl.FRAMEBUFFER);
    for (const [fbo, tex] of [[this.colFbo, this.colTex], [this.auxFbo, this.auxTex]]) {
      gl.bindFramebuffer(gl.FRAMEBUFFER, fbo);
      gl.framebufferTexture2D(gl.FRAMEBUFFER, gl.COLOR_ATTACHMENT0, gl.TEXTURE_2D, tex, 0);
      gl.framebufferRenderbuffer(gl.FRAMEBUFFER, gl.DEPTH_ATTACHMENT, gl.RENDERBUFFER, this.depthRb);
    }
    gl.bindFramebuffer(gl.FRAMEBUFFER, null);
    if (st !== gl.FRAMEBUFFER_COMPLETE) throw new Error('Scene3D 帧缓冲不完整 0x' + st.toString(16));
  }
}

export class Scene3D {
  private gl: GL;
  private bake: Program | null = null;
  private terrain: Program | null = null;
  private terrainAux: Program | null = null;
  private fog: Program;
  private comp: Program;
  private targets?: TerrainTargets;
  private fogT!: Target;
  private cloudTex: WebGLTexture;
  private w = 0;
  private h = 0;
  private models: ModelGpu[] = [];
  private lightP = new Float32Array(MAX_LIGHTS * 4);
  private lightC = new Float32Array(MAX_LIGHTS * 4);
  private hasReflect = false;
  private lastHy = 0;
  private lastP1y = NaN;
  private lastP1z = NaN;
  private lastP1w = NaN;
  scale: number;
  fogSteps: number;
  camS: number;

  constructor(gl: GL, readonly def: Bg3D, quality: Quality3D, private readonly shared = new SceneTargets()) {
    this.gl = gl;
    this.camS = def.camS ?? CAM_S;
    this.scale = quality === 'ultra' ? 1 : 0.75;
    this.fogSteps = quality === 'ultra' ? 20 : 12;
    this.cloudTex = getCloudTex(gl);
    const pre = SCENE_HEAD + SCENE_LIB + def.glsl;

    this.fog = new Program(gl, FS_TRI_VS, pre + (def.fogFS ?? FOG_FS));

    if (def.volumetricOnly) {
      this.comp = new Program(gl, FS_TRI_VS, pre + VOL_COMP_FS.replace('//COMPHOOK', def.compHook ?? DEFAULT_HOOK));
      return;
    }

    this.bake = new Program(gl, FS_TRI_VS, pre + BAKE_FS);
    this.terrain = new Program(gl, pre + TERRAIN_VS, pre + TERRAIN_FS);
    this.terrainAux = new Program(gl, pre + TERRAIN_VS, pre + TERRAIN_AUX_FS);
    this.comp = new Program(gl, FS_TRI_VS, pre + COMP_FS.replace('//COMPHOOK', def.compHook ?? DEFAULT_HOOK));
    for (const m of def.models ?? []) {
      const instProg = new Program(gl, FS_TRI_VS, pre + m.place + INST_BAKE_FS);
      const instA = sceneTexture(gl);
      gl.bindTexture(gl.TEXTURE_2D, instA);
      gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA32F, m.cols, m.rows, 0, gl.RGBA, gl.FLOAT, null);
      const instB = sceneTexture(gl);
      gl.bindTexture(gl.TEXTURE_2D, instB);
      gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA16F, m.cols, m.rows, 0, gl.RGBA, gl.HALF_FLOAT, null);
      const instFbo = gl.createFramebuffer()!;
      gl.bindFramebuffer(gl.FRAMEBUFFER, instFbo);
      gl.framebufferTexture2D(gl.FRAMEBUFFER, gl.COLOR_ATTACHMENT0, gl.TEXTURE_2D, instA, 0);
      gl.framebufferTexture2D(gl.FRAMEBUFFER, gl.COLOR_ATTACHMENT1, gl.TEXTURE_2D, instB, 0);
      gl.drawBuffers([gl.COLOR_ATTACHMENT0, gl.COLOR_ATTACHMENT1]);
      gl.bindFramebuffer(gl.FRAMEBUFFER, null);

      const prog = new Program(gl, pre + (m.sparse ? '\n#define SPARSE\n' : '') + MODEL_VS, pre + m.shade + MODEL_FS);
      const progR = m.reflect ? new Program(gl, pre + MODEL_VS_R, pre + m.shade + MODEL_FS_R) : null;
      if (progR) this.hasReflect = true;
      const vao = gl.createVertexArray()!;
      gl.bindVertexArray(vao);
      const buf = gl.createBuffer()!;
      gl.bindBuffer(gl.ARRAY_BUFFER, buf);
      gl.bufferData(gl.ARRAY_BUFFER, m.mesh, gl.STATIC_DRAW);
      gl.enableVertexAttribArray(0); gl.vertexAttribPointer(0, 3, gl.FLOAT, false, 28, 0);
      gl.enableVertexAttribArray(1); gl.vertexAttribPointer(1, 3, gl.FLOAT, false, 28, 12);
      gl.enableVertexAttribArray(2); gl.vertexAttribPointer(2, 1, gl.FLOAT, false, 28, 24);
      const sparse = m.sparse ? new SparseCells(gl, m.cols * m.rows) : undefined;
      gl.bindVertexArray(null);
      this.models.push({ m, instProg, instA, instB, instFbo, lastGx: NaN, lastGy: NaN, prog, progR, vao, sparse, verts: m.mesh.length / 7 });
    }
  }

  setQuality(q: Quality3D): void {
    this.scale = q === 'ultra' ? 1 : 0.75;
    this.fogSteps = q === 'ultra' ? 20 : 12;
    this.w = 0; this.h = 0;
  }

  resize(playW: number, playH: number): void {
    const w = Math.max(8, Math.round(playW * this.scale)), h = Math.max(8, Math.round(playH * this.scale));
    this.w = w; this.h = h;
    const fd = this.def.fogDiv ?? 2;
    if (this.def.volumetricOnly) {
      this.fogT = this.shared.volumeFog ??= new Target(this.gl, 4, 4, 'rgba16f', this.gl.LINEAR);
    } else {
      this.targets = this.shared.terrain ??= new TerrainTargets(this.gl);
      this.targets.resize(w, h);
      this.fogT = this.targets.fogT;
    }
    this.fogT.resize(Math.ceil(w / fd), Math.ceil(h / fd));
  }

  private common(p: Program, v: SceneView, n: number, withLights = true): void {
    p.use().set('uRes', this.w, this.h).set('uTime', v.time).set('uScroll', v.scroll).set('uBeat', v.beat).set('uFlash', v.flash)
      .set('uP0', v.params[0]).set('uP1', v.params[1]).set('uP2', v.params[2]).set('uP3', v.params[3])
      .set('uCam', 450, v.scroll + 600 - this.camS, CAM_Z).set('uCamS', this.camS)
      .set('uHRect', HM_X0, this.hy, HM_W, HM_H)
      .tex('uCloudTex', this.cloudTex, this.gl.TEXTURE_3D);
    if (this.targets) p.tex('uHmap', this.targets.hmap.tex);
    if (this.def.sea) {
      if (v.sea) bindSea(p, v.sea);
      // 没有水面时也别让采样单元留着正在写的图。
      else p.set('uSeaOn', 0).tex('uSeaField', null).tex('uSeaCaustic', null).tex('uSeaMirror', null);
    }
    if (withLights) {
      p.set('uLightP', this.lightP).set('uLightC', this.lightC).set('uLightN', n)
        .set('uLightBufK', v.lightTex ? (v.lightK ?? 1) : 0)
        .tex('uLightBuf', v.lightTex ?? null);
    }
  }
  private hy = 0;

  /** 增量烘焙环形高度图：正常滚动每帧仅重算新卷入的 Δy（1–3 行），静止时 0 Pass。 */
  private updateHeightmap(v: SceneView): boolean {
    const gl = this.gl;
    const p1 = v.params[1];
    const p1z = p1[2], p1w = p1[3];
    const p1Changed = p1z !== this.lastP1z || p1w !== this.lastP1w;
    const delta = this.hy - this.lastHy;
    // 另一幕可能在相同滚动位置绘制过，只有最后写入的场景能复用环形缓存。
    const targets = this.targets!;
    const full = targets.heightOwner !== this || p1Changed || Math.abs(delta) >= HM_H - 8;
    if (!full && delta === 0) return false;
    targets.hmap.bind();
    this.common(this.bake!, v, 0, false);
    if (full) {
      fullscreen(gl);
    } else {
      // 仅重绘新滚动进入窗口的扫描行带（支持前进与后退）
      const startW = delta > 0 ? this.lastHy + HM_H : this.hy;
      const rows = Math.abs(delta) + 2; // +2 行覆盖相邻梯度偏移 (+1.5)
      const r0 = ((startW % HM_H) + HM_H) % HM_H;
      gl.enable(gl.SCISSOR_TEST);
      if (r0 + rows <= HM_H) {
        gl.scissor(0, r0, HM_W, rows);
        fullscreen(gl);
      } else {
        const first = HM_H - r0;
        gl.scissor(0, r0, HM_W, first);
        fullscreen(gl);
        gl.scissor(0, 0, HM_W, rows - first);
        fullscreen(gl);
      }
      gl.disable(gl.SCISSOR_TEST);
    }
    targets.heightOwner = this;
    this.lastHy = this.hy;
    this.lastP1z = p1z;
    this.lastP1w = p1w;
    return full;
  }

  /** 水面倒影，画到当前绑定的目标上。 */
  private reflect(v: SceneView): void {
    const gl = this.gl;
    gl.enable(gl.BLEND);
    gl.blendFuncSeparate(gl.SRC_ALPHA, gl.ONE_MINUS_SRC_ALPHA, gl.ONE, gl.ONE_MINUS_SRC_ALPHA);
    for (let i = 0; i < this.models.length; i++) {
      const md = this.models[i];
      if (!md.progR) continue;
      this.common(md.progR, v, 0, false);
      md.progR.set('uGrid', md.lastGx, md.lastGy, md.m.cell, md.m.cols).tex('uInstA', md.instA).tex('uInstB', md.instB);
      gl.bindVertexArray(md.vao);
      gl.drawArraysInstanced(gl.TRIANGLES, 0, md.verts, md.m.cols * md.m.rows);
    }
    gl.disable(gl.BLEND);
  }

  render(out: Target, v: SceneView, lights: Lights): void {
    const gl = this.gl;
    const nl = lights.pack(v.scroll, this.lightP, this.lightC, this.camS);
    gl.disable(gl.BLEND);

    if (this.def.volumetricOnly) {
      this.fogT.bind();
      this.common(this.fog, v, nl, true);
      this.fog.set('uFogRes', this.fogT.w, this.fogT.h).set('uSteps', this.fogSteps).set('uFogTop', this.def.fogTop ?? 560);
      fullscreen(gl);

      out.bind();
      this.common(this.comp, v, nl, false);
      this.comp.tex('uFog', this.fogT.tex);
      fullscreen(gl);
      return;
    }

    const targets = this.targets!;
    this.hy = Math.floor(v.scroll) + HM_Y0;
    const p1y = v.params[1][1];
    const p1yChanged = p1y !== this.lastP1y;
    this.lastP1y = p1y;

    // 1. 环形增量高度图（绝大多数帧仅 1–2 行，暂停 0 Pass）
    const fullHmap = this.updateHeightmap(v);

    // 1.5 更新需要重烘的模型实例表（非 dynamic 模型每 14–120 像素滚过边界时才重算一次）
    for (let i = 0; i < this.models.length; i++) {
      const md = this.models[i];
      const c = md.m.cell;
      const gx = Math.floor(GRID_X0 / c) * c;
      const gy = Math.floor((v.scroll + GRID_Y0) / c) * c;
      let shift = 0;
      if (md.m.dynamic || fullHmap || p1yChanged || gx !== md.lastGx || gy !== md.lastGy) {
        gl.bindFramebuffer(gl.FRAMEBUFFER, md.instFbo);
        gl.viewport(0, 0, md.m.cols, md.m.rows);
        this.common(md.instProg, v, 0, false);
        md.instProg.set('uGrid', gx, gy, c, md.m.cols);
        fullscreen(gl);
        if (md.sparse) {
          const rows = !md.m.dynamic && !fullHmap && !p1yChanged && gx === md.lastGx && gy > md.lastGy
            ? Math.round((gy - md.lastGy) / c) : md.m.rows;
          shift = rows * md.m.cols;
        }
        md.lastGx = gx;
        md.lastGy = gy;
      }
      md.sparse?.update(gl, md, shift);
    }

    // 1.8 有显卡水面时倒影先单独画好，画水的时候再按浪错开着取。
    if (this.hasReflect && v.mirror) {
      gl.bindFramebuffer(gl.FRAMEBUFFER, v.mirror.fbo);
      gl.viewport(0, 0, v.mirror.w, v.mirror.h);
      this.reflect(v);
      v.reflect?.();
      gl.disable(gl.BLEND);
    }

    // 2. 光栅化（地形开启背面剔除）
    gl.bindFramebuffer(gl.FRAMEBUFFER, targets.fbo);
    gl.viewport(0, 0, this.w, this.h);
    gl.clearBufferfv(gl.COLOR, 0, CLR_COL0);
    gl.clearBufferfv(gl.COLOR, 1, CLR_AUX0);
    gl.depthMask(true);
    gl.clearBufferfv(gl.DEPTH, 0, CLR_DEPTH1);
    gl.enable(gl.DEPTH_TEST);
    gl.depthFunc(gl.LESS);
    gl.enable(gl.CULL_FACE);
    gl.cullFace(gl.BACK);

    const gy = Math.floor((v.scroll + GRID_Y0) / GRID_SP) * GRID_SP;
    gl.bindVertexArray(targets.gridVao);
    for (const [prog, fbo] of [[this.terrainAux!, targets.auxFbo], [this.terrain!, targets.colFbo]] as const) {
      gl.bindFramebuffer(gl.FRAMEBUFFER, fbo);
      this.common(prog, v, nl, true);
      prog.set('uGrid', GRID_X0, gy, GRID_SP, 0);
      gl.drawElements(gl.TRIANGLES, targets.gridIdx, gl.UNSIGNED_INT, 0);
      gl.depthFunc(gl.LEQUAL);
    }
    gl.depthFunc(gl.LESS);
    gl.disable(gl.CULL_FACE);

    if (this.hasReflect && !v.mirror) {
      gl.depthMask(false);
      this.reflect(v);
      gl.depthMask(true);
    }
    gl.bindFramebuffer(gl.FRAMEBUFFER, targets.fbo);
    for (let i = 0; i < this.models.length; i++) {
      const md = this.models[i];
      this.common(md.prog, v, nl, true);
      md.prog.set('uGrid', md.lastGx, md.lastGy, md.m.cell, md.m.cols).tex('uInstA', md.instA).tex('uInstB', md.instB);
      gl.bindVertexArray(md.vao);
      const size = md.m.cols * md.m.rows;
      const count = md.sparse?.count ?? size;
      if (md.sparse) md.prog.set('uPacked', count < size ? 1 : 0);
      gl.drawArraysInstanced(gl.TRIANGLES, 0, md.verts, count);
    }
    gl.bindVertexArray(null);
    gl.disable(gl.DEPTH_TEST);

    // 3. 体积雾（半分辨率）
    this.fogT.bind();
    this.common(this.fog, v, nl, true);
    this.fog.set('uFogRes', this.fogT.w, this.fogT.h).set('uSteps', this.fogSteps).set('uFogTop', this.def.fogTop ?? 240)
      .tex('uAux', targets.auxTex);
    fullscreen(gl);

    // 4. 合成到 out
    out.bind();
    this.common(this.comp, v, 0, false);
    this.comp.set('uLine', Math.max(1, Math.round((this.h / 1200) * 0.55)))
      .tex('uCol', targets.colTex).tex('uAux', targets.auxTex).tex('uFog', this.fogT.tex);
    fullscreen(gl);
  }
}

// 扭折的三维雷刃：预分配 Float32Array 零对象分配 + 共享 DepthTarget，无每帧 bufferData/getParameter。
import { PLAY_H, PLAY_W } from '../types';
import { DepthTarget, FS_TRI_VS, Program, Target, fullscreen, type GL } from './util';

const STRIDE = 10;
const VS = `#version 300 es
layout(location=0) in vec3 aPos;
layout(location=1) in vec3 aNormal;
layout(location=2) in vec4 aData;
out vec3 vNormal;
out vec4 vData;
void main(){
  float w = 1.0 - aPos.z / 900.0;
  gl_Position = vec4(aPos.x / ${PLAY_W / 2}.0, -aPos.y / ${PLAY_H / 2}.0, -aPos.z / 230.0 * w, w);
  vNormal = aNormal;
  vData = aData;
}`;
const FS = `#version 300 es
precision highp float;
in vec3 vNormal;
in vec4 vData;
uniform float uTime;
out vec4 o;
void main(){
  vec3 N = normalize(vNormal);
  if (!gl_FrontFacing) N = -N;
  float side = vData.y;
  float core = exp(-side * side * 48.0);
  float lit = max(0.0, dot(N, vec3(-0.54186, -0.29556, 0.78816)));
  float rim = pow(1.0 - abs(N.z), 2.0);
  float flow = 0.72 + 0.28 * sin(vData.x * 0.075 - uTime * 30.0);
  float fiber = pow(max(0.0, sin(vData.x * 0.26 - side * 14.0 - uTime * 48.0)), 8.0);
  vec3 violet = mix(vec3(0.11, 0.025, 0.32), vec3(0.65, 0.12, 1.2), lit);
  vec3 gold = vec3(2.4, 1.25, 0.29) * (0.65 + lit * 0.6);
  vec3 col = violet * (0.75 + rim * 0.75) + gold * core * 0.85;
  col += vec3(2.2, 1.95, 1.35) * core * flow * (0.6 + lit * 0.7);
  col += vec3(0.35, 0.10, 0.65) * fiber * (1.0 - core);
  float a = clamp(vData.z, 0.0, 1.0);
  col *= mix(1.0, 0.72, vData.w);
  o = vec4(col * a, a);
}`;
const COMPOSITE = `#version 300 es
precision highp float;
uniform sampler2D uTex;
in vec2 vUv;
out vec4 o;
void main(){ o = texture(uTex, vUv); }`;

// 截面四点（扁菱）与对应的 side 标记
const RX = [1, 0, -1, 0];
const RY = [0, 0.36, 0, -0.36];
const SIDES = [1, 0, -1, 0];

// 模块级复用工作数组（避免每帧分配对象）
let wCen = new Float32Array(256 * 3);
let wRng = new Float32Array(256 * 12);
let wLen = new Float32Array(256);

function ensureScratch(n: number): void {
  if (n <= wLen.length) return;
  let cap = wLen.length;
  while (cap < n) cap *= 2;
  wCen = new Float32Array(cap * 3);
  wRng = new Float32Array(cap * 12);
  wLen = new Float32Array(cap);
}

export class ThunderSystem {
  private buf = new Float32Array(4096 * STRIDE);
  private count = 0; // 顶点数
  private gpuCap = 0;
  private prog: Program;
  private composite: Program;
  private vao: WebGLVertexArrayObject;
  private vbo: WebGLBuffer;
  private dt: DepthTarget;

  constructor(readonly gl: GL, sharedDepthTarget?: DepthTarget) {
    this.prog = new Program(gl, VS, FS);
    this.composite = new Program(gl, FS_TRI_VS, COMPOSITE);
    this.dt = sharedDepthTarget ?? new DepthTarget(gl);
    this.vao = gl.createVertexArray()!;
    this.vbo = gl.createBuffer()!;
    gl.bindVertexArray(this.vao);
    gl.bindBuffer(gl.ARRAY_BUFFER, this.vbo);
    gl.enableVertexAttribArray(0); gl.vertexAttribPointer(0, 3, gl.FLOAT, false, 40, 0);
    gl.enableVertexAttribArray(1); gl.vertexAttribPointer(1, 3, gl.FLOAT, false, 40, 12);
    gl.enableVertexAttribArray(2); gl.vertexAttribPointer(2, 4, gl.FLOAT, false, 40, 24);
    gl.bindVertexArray(null);
  }

  private ensureBuf(extraVerts: number): void {
    const need = (this.count + extraVerts) * STRIDE;
    if (need <= this.buf.length) return;
    let cap = this.buf.length;
    while (cap < need) cap *= 2;
    const next = new Float32Array(cap);
    next.set(this.buf);
    this.buf = next;
  }

  private tri(
    ax: number, ay: number, az: number, ua: number, sa: number,
    bx: number, by: number, bz: number, ub: number, sb: number,
    cx: number, cy: number, cz: number, uc: number, sc: number,
    alpha: number, br: number,
  ): void {
    const ux = bx - ax, uy = by - ay, uz = bz - az;
    const vx = cx - ax, vy = cy - ay, vz = cz - az;
    let nx = uy * vz - uz * vy, ny = uz * vx - ux * vz, nz = ux * vy - uy * vx;
    const il = 1 / (Math.hypot(nx, ny, nz) || 1);
    nx *= il; ny *= il; nz *= il;
    const D = this.buf;
    let o = this.count * STRIDE;
    D[o] = ax; D[o + 1] = ay; D[o + 2] = az; D[o + 3] = nx; D[o + 4] = ny; D[o + 5] = nz; D[o + 6] = ua; D[o + 7] = sa; D[o + 8] = alpha; D[o + 9] = br; o += 10;
    D[o] = bx; D[o + 1] = by; D[o + 2] = bz; D[o + 3] = nx; D[o + 4] = ny; D[o + 5] = nz; D[o + 6] = ub; D[o + 7] = sb; D[o + 8] = alpha; D[o + 9] = br; o += 10;
    D[o] = cx; D[o + 1] = cy; D[o + 2] = cz; D[o + 3] = nx; D[o + 4] = ny; D[o + 5] = nz; D[o + 6] = uc; D[o + 7] = sc; D[o + 8] = alpha; D[o + 9] = br;
    this.count += 3;
  }

  /** pts 为屏幕 x/y；逐点反投影保留枪口、命中与分叉的位置。 */
  path(pts: ArrayLike<number>, width: number | ArrayLike<number>, alpha: number, phase: number, branch = false): void {
    const n = Math.floor(pts.length / 2);
    if (n < 2 || alpha <= 0) return;
    ensureScratch(n);
    this.ensureBuf(((n - 1) * 8 + 8) * 3);
    const len = Math.hypot(pts[pts.length - 2] - pts[0], pts[pts.length - 1] - pts[1]);
    const zMax = Math.min(branch ? 28 : 90, len * 0.23);
    const invN1 = 1 / (n - 1);
    wLen[0] = 0;
    for (let i = 0; i < n; i++) {
      const t = i * invN1;
      const z = Math.sin(Math.PI * t) * zMax * (Math.sin(t * Math.PI * 3.6 + phase) * 0.72 + Math.sin(t * Math.PI * 7 + phase * 0.7) * 0.28);
      const w = 1 - z / 900;
      const co = i * 3;
      wCen[co] = (pts[i * 2] - PLAY_W / 2) * w;
      wCen[co + 1] = (pts[i * 2 + 1] - PLAY_H / 2) * w;
      wCen[co + 2] = z;
      if (i) wLen[i] = wLen[i - 1] + Math.hypot(pts[i * 2] - pts[i * 2 - 2], pts[i * 2 + 1] - pts[i * 2 - 1]);
    }
    const rScale = branch ? 1.05 : 1.65;
    const isNumW = typeof width === 'number';
    for (let i = 0; i < n; i++) {
      const t = i * invN1;
      const c0 = Math.max(0, i - 1) * 3, c1 = Math.min(n - 1, i + 1) * 3, ci = i * 3;
      let tx = wCen[c1] - wCen[c0], ty = wCen[c1 + 1] - wCen[c0 + 1], tz = wCen[c1 + 2] - wCen[c0 + 2];
      const tl = 1 / (Math.hypot(tx, ty, tz) || 1);
      tx *= tl; ty *= tl; tz *= tl;
      let sx = -ty, sy = tx;
      const sl = 1 / (Math.hypot(sx, sy) || 1);
      sx *= sl; sy *= sl;
      let ux = -tz * sy, uy = tz * sx, uz = tx * sy - ty * sx;
      const ul = 1 / (Math.hypot(ux, uy, uz) || 1);
      ux *= ul; uy *= ul; uz *= ul;
      const ang = phase * 0.27 + t * 6.5 + Math.sin(t * 11 + phase) * 0.65;
      const ca = Math.cos(ang), sa = Math.sin(ang);
      const ax = sx * ca + ux * sa, ay = sy * ca + uy * sa, az = uz * sa;
      const bx = -sx * sa + ux * ca, by = -sy * sa + uy * ca, bz = uz * ca;
      const cx = wCen[ci], cy = wCen[ci + 1], cz = wCen[ci + 2];
      const rad = (isNumW ? (width as number) : (width as ArrayLike<number>)[i]) * rScale * (1 - cz / 900);
      const ro = i * 12;
      for (let k = 0; k < 4; k++) {
        const rx = RX[k], ry = RY[k];
        const ko = ro + k * 3;
        wRng[ko] = cx + rad * (ax * rx + bx * ry);
        wRng[ko + 1] = cy + rad * (ay * rx + by * ry);
        wRng[ko + 2] = cz + rad * (az * rx + bz * ry);
      }
    }
    const br = branch ? 1 : 0;
    for (let i = 1; i < n; i++) {
      const r0 = (i - 1) * 12, r1 = i * 12, l0 = wLen[i - 1], l1 = wLen[i];
      for (let k = 0; k < 4; k++) {
        const nk = (k + 1) & 3;
        const a = r0 + k * 3, b = r0 + nk * 3, c = r1 + k * 3, d = r1 + nk * 3;
        this.tri(wRng[a], wRng[a + 1], wRng[a + 2], l0, SIDES[k], wRng[b], wRng[b + 1], wRng[b + 2], l0, SIDES[nk], wRng[c], wRng[c + 1], wRng[c + 2], l1, SIDES[k], alpha, br);
        this.tri(wRng[b], wRng[b + 1], wRng[b + 2], l0, SIDES[nk], wRng[d], wRng[d + 1], wRng[d + 2], l1, SIDES[nk], wRng[c], wRng[c + 1], wRng[c + 2], l1, SIDES[k], alpha, br);
      }
    }
    for (let cap = 0; cap < 2; cap++) {
      const i = cap === 0 ? 0 : n - 1;
      const ci = i * 3, ro = i * 12, li = wLen[i];
      for (let k = 0; k < 4; k++) {
        const nk = (k + 1) & 3, a = ro + k * 3, b = ro + nk * 3;
        this.tri(wCen[ci], wCen[ci + 1], wCen[ci + 2], li, 0, wRng[a], wRng[a + 1], wRng[a + 2], li, SIDES[k], wRng[b], wRng[b + 1], wRng[b + 2], li, SIDES[nk], alpha, br);
      }
    }
  }

  draw(time: number, scene: Target): void {
    if (!this.count) return;
    const gl = this.gl;
    this.dt.ensure(scene.w, scene.h);
    gl.disable(gl.BLEND);
    gl.enable(gl.DEPTH_TEST);
    gl.depthFunc(gl.LESS);
    gl.depthMask(true);
    gl.clearDepth(1);
    this.dt.target.bind([0, 0, 0, 0]);
    gl.clear(gl.DEPTH_BUFFER_BIT);
    const floats = this.count * STRIDE;
    const bytes = floats * 4;
    gl.bindBuffer(gl.ARRAY_BUFFER, this.vbo);
    if (bytes > this.gpuCap) {
      this.gpuCap = Math.max(bytes, this.gpuCap * 2);
      gl.bufferData(gl.ARRAY_BUFFER, this.gpuCap, gl.DYNAMIC_DRAW);
    }
    gl.bufferSubData(gl.ARRAY_BUFFER, 0, this.buf, 0, floats);
    this.prog.use().set('uTime', time);
    gl.bindVertexArray(this.vao);
    gl.drawArrays(gl.TRIANGLES, 0, this.count);
    gl.bindVertexArray(null);
    gl.disable(gl.DEPTH_TEST);
    gl.depthMask(false);
    scene.bind();
    gl.enable(gl.BLEND);
    gl.blendFunc(gl.ONE, gl.ONE_MINUS_SRC_ALPHA);
    this.composite.use().tex('uTex', this.dt.target.tex);
    fullscreen(gl);
    gl.bindVertexArray(null);
  }

  records() { return { data: this.buf, count: this.count }; }
  clear(): void { this.count = 0; }
}

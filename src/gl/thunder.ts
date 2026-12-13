// 扭折的三维雷刃：预分配 Float32Array 零对象分配 + 共享 DepthTarget，无每帧 bufferData / GL 状态查询。
import { PLAY_H, PLAY_W } from '../types';
import { DepthTarget, FS_TRI_VS, Program, Target, fullscreen, type GL } from './util';

const VS = `#version 300 es
layout(location=0) in vec3 aP;
layout(location=1) in vec3 aN;
layout(location=2) in vec4 aM; // len, side, alpha, branch
out vec3 vN; out vec4 vM;
void main() {
  float inv = 1.0 / (1.0 - aP.z / 900.0);
  vec2 s = vec2(aP.x * inv + ${PLAY_W / 2}.0, aP.y * inv + ${PLAY_H / 2}.0);
  gl_Position = vec4(s.x / ${PLAY_W / 2}.0 - 1.0, 1.0 - s.y / ${PLAY_H / 2}.0, -aP.z / 500.0, 1.0);
  vN = aN; vM = aM;
}`;

const FS = `#version 300 es
precision highp float;
uniform float uTime;
in vec3 vN; in vec4 vM;
out vec4 o;
void main() {
  vec3 n = normalize(vN);
  float side = abs(vM.y);
  float light = max(dot(n, normalize(vec3(-0.45, -0.35, 0.82))), 0.0);
  float rim = pow(1.0 - abs(n.z), 2.4);
  float ridge = smoothstep(0.68, 0.99, side);
  float core = 1.0 - smoothstep(0.0, 0.34, side);
  float pulse = 0.85 + 0.25 * sin(vM.x * 0.055 - uTime * 22.0);
  vec3 base = mix(vec3(0.08, 0.02, 0.16), vec3(0.55, 0.14, 0.96), light * 0.78 + rim * 0.45);
  vec3 gold = vec3(1.55, 1.05, 0.32) * ridge * (0.4 + 0.85 * light);
  vec3 hot = vec3(1.85, 1.65, 2.35) * core * pulse * (1.0 - vM.w * 0.28);
  vec3 c = (base + gold + hot) * vM.z;
  o = vec4(c, vM.z * (0.68 + 0.32 * max(core, ridge)));
}`;

const COMP = `#version 300 es
precision highp float; uniform sampler2D uTex; in vec2 vUv; out vec4 o;
void main() { o = texture(uTex, vUv); }`;

const SIDES = [1, 0, -1, 0];
const RX = [1, 0, -1, 0];
const RY = [0, 0.36, 0, -0.36];

export class ThunderSystem {
  private prog: Program;
  private composite: Program;
  private vao: WebGLVertexArrayObject;
  private vbo: WebGLBuffer;
  private target: DepthTarget;
  private buf = new Float32Array(16384);
  private floats = 0;
  private gpuCap = 0;
  private cx = new Float32Array(256);
  private cy = new Float32Array(256);
  private cz = new Float32Array(256);
  private lens = new Float32Array(256);
  private rx = new Float32Array(256 * 4);
  private ry = new Float32Array(256 * 4);
  private rz = new Float32Array(256 * 4);

  constructor(readonly gl: GL, sharedDepth?: DepthTarget) {
    this.prog = new Program(gl, VS, FS);
    this.composite = new Program(gl, FS_TRI_VS, COMP);
    this.target = sharedDepth ?? new DepthTarget(gl, 'rgba16f');
    this.vao = gl.createVertexArray()!;
    this.vbo = gl.createBuffer()!;
    gl.bindVertexArray(this.vao);
    gl.bindBuffer(gl.ARRAY_BUFFER, this.vbo);
    for (const [loc, size, offset] of [[0, 3, 0], [1, 3, 12], [2, 4, 24]] as const) {
      gl.enableVertexAttribArray(loc);
      gl.vertexAttribPointer(loc, size, gl.FLOAT, false, 40, offset);
    }
    gl.bindVertexArray(null);
  }

  private ensureScratch(n: number): void {
    if (n <= this.cx.length) return;
    const cap = Math.max(n, this.cx.length * 2);
    this.cx = new Float32Array(cap);
    this.cy = new Float32Array(cap);
    this.cz = new Float32Array(cap);
    this.lens = new Float32Array(cap);
    this.rx = new Float32Array(cap * 4);
    this.ry = new Float32Array(cap * 4);
    this.rz = new Float32Array(cap * 4);
  }

  private ensureBuf(need: number): void {
    if (this.floats + need <= this.buf.length) return;
    let cap = this.buf.length * 2;
    while (cap < this.floats + need) cap *= 2;
    const next = new Float32Array(cap);
    next.set(this.buf);
    this.buf = next;
  }

  private emitTri(
    ax: number, ay: number, az: number, bx: number, by: number, bz: number, cx: number, cy: number, cz: number,
    ua: number, ub: number, uc: number, sa: number, sb: number, sc: number, alpha: number, br: number,
  ): void {
    const ux = bx - ax, uy = by - ay, uz = bz - az;
    const vx = cx - ax, vy = cy - ay, vz = cz - az;
    let nx = uy * vz - uz * vy, ny = uz * vx - ux * vz, nz = ux * vy - uy * vx;
    const nl = Math.hypot(nx, ny, nz) || 1;
    nx /= nl; ny /= nl; nz /= nl;
    let o = this.floats;
    const D = this.buf;
    D[o++] = ax; D[o++] = ay; D[o++] = az; D[o++] = nx; D[o++] = ny; D[o++] = nz; D[o++] = ua; D[o++] = sa; D[o++] = alpha; D[o++] = br;
    D[o++] = bx; D[o++] = by; D[o++] = bz; D[o++] = nx; D[o++] = ny; D[o++] = nz; D[o++] = ub; D[o++] = sb; D[o++] = alpha; D[o++] = br;
    D[o++] = cx; D[o++] = cy; D[o++] = cz; D[o++] = nx; D[o++] = ny; D[o++] = nz; D[o++] = uc; D[o++] = sc; D[o++] = alpha; D[o++] = br;
    this.floats = o;
  }

  /** pts 为屏幕 x/y；逐点反投影保留枪口、命中与分叉的位置。 */
  path(pts: ArrayLike<number>, width: number | ArrayLike<number>, alpha: number, phase: number, branch = false): void {
    const n = Math.floor(pts.length / 2);
    if (n < 2 || alpha <= 0) return;
    this.ensureScratch(n);
    this.ensureBuf(((n - 1) * 8 + 8) * 30);

    const cx = this.cx, cy = this.cy, cz = this.cz, lens = this.lens;
    const rx = this.rx, ry = this.ry, rz = this.rz;
    const totalLen = Math.hypot(pts[(n - 1) * 2] - pts[0], pts[(n - 1) * 2 + 1] - pts[1]);
    const amp = Math.min(branch ? 28 : 90, totalLen * 0.23);
    const invN = 1 / (n - 1);
    lens[0] = 0;
    for (let i = 0; i < n; i++) {
      const t = i * invN;
      const z = Math.sin(Math.PI * t) * amp * (Math.sin(t * Math.PI * 3.6 + phase) * 0.72 + Math.sin(t * Math.PI * 7 + phase * 0.7) * 0.28);
      const w = 1 - z / 900;
      cx[i] = (pts[i * 2] - PLAY_W / 2) * w;
      cy[i] = (pts[i * 2 + 1] - PLAY_H / 2) * w;
      cz[i] = z;
      if (i) lens[i] = lens[i - 1] + Math.hypot(pts[i * 2] - pts[i * 2 - 2], pts[i * 2 + 1] - pts[i * 2 - 1]);
    }
    const wMul = branch ? 1.05 : 1.65;
    for (let i = 0; i < n; i++) {
      const t = i * invN;
      const i0 = i > 0 ? i - 1 : 0, i1 = i + 1 < n ? i + 1 : n - 1;
      let tx = cx[i1] - cx[i0], ty = cy[i1] - cy[i0], tz = cz[i1] - cz[i0];
      const tl = Math.hypot(tx, ty, tz) || 1;
      tx /= tl; ty /= tl; tz /= tl;
      let sx = -ty, sy = tx;
      const sl = Math.hypot(sx, sy) || 1;
      sx /= sl; sy /= sl;
      let ux = -tz * sy, uy = tz * sx, uz = tx * sy - ty * sx;
      const ul = Math.hypot(ux, uy, uz) || 1;
      ux /= ul; uy /= ul; uz /= ul;
      const angle = phase * 0.27 + t * 6.5 + Math.sin(t * 11 + phase) * 0.65;
      const ca = Math.cos(angle), sa = Math.sin(angle);
      const ax = sx * ca + ux * sa, ay = sy * ca + uy * sa, az = uz * sa;
      const bx = -sx * sa + ux * ca, by = -sy * sa + uy * ca, bz = uz * ca;
      const rad = (typeof width === 'number' ? width : width[i]) * wMul * (1 - cz[i] / 900);
      const base = i * 4, px = cx[i], py = cy[i], pz = cz[i];
      for (let k = 0; k < 4; k++) {
        const ox = RX[k], oy = RY[k];
        rx[base + k] = px + rad * (ax * ox + bx * oy);
        ry[base + k] = py + rad * (ay * ox + by * oy);
        rz[base + k] = pz + rad * (az * ox + bz * oy);
      }
    }
    const br = branch ? 1 : 0;
    for (let i = 1; i < n; i++) {
      const b0 = (i - 1) * 4, b1 = i * 4, u0 = lens[i - 1], u1 = lens[i];
      for (let k = 0; k < 4; k++) {
        const nk = (k + 1) & 3;
        const ia = b0 + k, ib = b0 + nk, ic = b1 + k, id = b1 + nk;
        this.emitTri(rx[ia], ry[ia], rz[ia], rx[ib], ry[ib], rz[ib], rx[ic], ry[ic], rz[ic], u0, u0, u1, SIDES[k], SIDES[nk], SIDES[k], alpha, br);
        this.emitTri(rx[ib], ry[ib], rz[ib], rx[id], ry[id], rz[id], rx[ic], ry[ic], rz[ic], u0, u1, u1, SIDES[nk], SIDES[nk], SIDES[k], alpha, br);
      }
    }
    for (let e = 0; e < 2; e++) {
      const i = e === 0 ? 0 : n - 1, b = i * 4, u = lens[i];
      for (let k = 0; k < 4; k++) {
        const nk = (k + 1) & 3;
        this.emitTri(cx[i], cy[i], cz[i], rx[b + k], ry[b + k], rz[b + k], rx[b + nk], ry[b + nk], rz[b + nk], u, u, u, 0, SIDES[k], SIDES[nk], alpha, br);
      }
    }
  }

  draw(time: number, scene: Target): void {
    if (!this.floats) return;
    const gl = this.gl;
    this.target.ensure(scene.w, scene.h);
    gl.disable(gl.BLEND); gl.disable(gl.CULL_FACE);
    gl.enable(gl.DEPTH_TEST); gl.depthFunc(gl.LESS);
    this.target.bindClear();
    const bytes = this.floats * 4;
    gl.bindBuffer(gl.ARRAY_BUFFER, this.vbo);
    if (bytes > this.gpuCap) {
      this.gpuCap = Math.max(bytes, this.gpuCap * 2);
      gl.bufferData(gl.ARRAY_BUFFER, this.gpuCap, gl.DYNAMIC_DRAW);
    }
    gl.bufferSubData(gl.ARRAY_BUFFER, 0, this.buf, 0, this.floats);
    this.prog.use().set('uTime', time);
    gl.bindVertexArray(this.vao);
    gl.drawArrays(gl.TRIANGLES, 0, this.floats / 10);
    gl.bindVertexArray(null);
    gl.disable(gl.DEPTH_TEST); gl.depthMask(false);
    scene.bind();
    gl.enable(gl.BLEND); gl.blendFunc(gl.ONE, gl.ONE_MINUS_SRC_ALPHA);
    this.composite.use().tex('uTex', this.target.tex);
    fullscreen(gl);
    gl.bindVertexArray(null);
  }

  clear(): void { this.floats = 0; }
}

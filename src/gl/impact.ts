// 局部毁伤、羽刃与武器装甲：预分配 Float32Array 零 GC 标量直写，复用 VBO bufferSubData。
import { PLAY_H, PLAY_W } from '../types';
import { Program, type GL, type Target } from './util';

const STRIDE = 10;
const VS = `#version 300 es
layout(location=0) in vec3 aP;
layout(location=1) in vec3 aN;
layout(location=2) in vec4 aC;
out vec3 N; out vec4 C;
void main(){ gl_Position=vec4(aP.x/${PLAY_W / 2}.0-1.0,1.0-aP.y/${PLAY_H / 2}.0,aP.z/1000.0,1.0); N=aN; C=aC; }`;
const FS = `#version 300 es
precision highp float;
in vec3 N; in vec4 C; out vec4 o;
void main(){
  vec3 n=normalize(N);
  float d=max(dot(n,vec3(-0.48795,-0.39036,0.78072)),0.0);
  float s=pow(max(dot(n,vec3(-0.23836,-0.19069,0.95346)),0.0),48.0);
  vec3 c=C.rgb*(0.32+1.05*d)+vec3(0.455,0.301,0.133)*s;
  o=vec4(c*C.a,C.a);
}`;

export class ImpactSystem {
  private p: Program;
  private vao: WebGLVertexArrayObject;
  private vbo: WebGLBuffer;
  private buf = new Float32Array(4096 * STRIDE);
  private count = 0; // 顶点数
  private gpuCap = 0;

  constructor(readonly gl: GL) {
    this.p = new Program(gl, VS, FS);
    this.vao = gl.createVertexArray()!;
    this.vbo = gl.createBuffer()!;
    gl.bindVertexArray(this.vao);
    gl.bindBuffer(gl.ARRAY_BUFFER, this.vbo);
    gl.enableVertexAttribArray(0); gl.vertexAttribPointer(0, 3, gl.FLOAT, false, 40, 0);
    gl.enableVertexAttribArray(1); gl.vertexAttribPointer(1, 3, gl.FLOAT, false, 40, 12);
    gl.enableVertexAttribArray(2); gl.vertexAttribPointer(2, 4, gl.FLOAT, false, 40, 24);
    gl.bindVertexArray(null);
  }

  clear(): void { this.count = 0; }

  private ensure(extraVerts: number): void {
    const need = (this.count + extraVerts) * STRIDE;
    if (need <= this.buf.length) return;
    let cap = this.buf.length;
    while (cap < need) cap *= 2;
    const next = new Float32Array(cap);
    next.set(this.buf);
    this.buf = next;
  }

  private tri(
    ax: number, ay: number, az: number,
    bx: number, by: number, bz: number,
    cx: number, cy: number, cz: number,
    cr: number, cg: number, cb: number, alpha: number,
  ): void {
    this.ensure(3);
    const ux = bx - ax, uy = by - ay, uz = bz - az;
    const vx = cx - ax, vy = cy - ay, vz = cz - az;
    let nx = uy * vz - uz * vy, ny = uz * vx - ux * vz, nz = ux * vy - uy * vx;
    const il = 1 / (Math.hypot(nx, ny, nz) || 1);
    nx *= il; ny *= il; nz *= il;
    const D = this.buf;
    let o = this.count * STRIDE;
    D[o] = ax; D[o + 1] = ay; D[o + 2] = az; D[o + 3] = nx; D[o + 4] = ny; D[o + 5] = nz; D[o + 6] = cr; D[o + 7] = cg; D[o + 8] = cb; D[o + 9] = alpha; o += 10;
    D[o] = bx; D[o + 1] = by; D[o + 2] = bz; D[o + 3] = nx; D[o + 4] = ny; D[o + 5] = nz; D[o + 6] = cr; D[o + 7] = cg; D[o + 8] = cb; D[o + 9] = alpha; o += 10;
    D[o] = cx; D[o + 1] = cy; D[o + 2] = cz; D[o + 3] = nx; D[o + 4] = ny; D[o + 5] = nz; D[o + 6] = cr; D[o + 7] = cg; D[o + 8] = cb; D[o + 9] = alpha;
    this.count += 3;
  }

  private line(ax: number, ay: number, bx: number, by: number, w: number, cr: number, cg: number, cb: number, alpha: number): void {
    const d = Math.hypot(bx - ax, by - ay) || 1;
    const dx = -(by - ay) / d * w, dy = (bx - ax) / d * w;
    this.tri(ax + dx, ay + dy, -2, bx + dx, by + dy, -2, ax - dx, ay - dy, -2, cr, cg, cb, alpha);
    this.tri(bx + dx, by + dy, -2, bx - dx, by - dy, -2, ax - dx, ay - dy, -2, cr, cg, cb, alpha);
  }

  feather(x: number, y: number, angle: number, size: number, palette: 'red' | 'blue' | 'purple' = 'red', alpha = 1): void {
    const cr = palette === 'red' ? 0.82 : palette === 'blue' ? 0.04 : 0.33;
    const cg = palette === 'red' ? 0.09 : palette === 'blue' ? 0.55 : 0.055;
    const cb = palette === 'red' ? 0.022 : palette === 'blue' ? 0.44 : 0.55;
    const cs = Math.cos(angle), sn = Math.sin(angle);
    const tipX = x + size * sn, tipY = y - size * cs;
    const tailX = x - size * 0.6 * sn, tailY = y + size * 0.6 * cs;
    const lX = x - size * 0.21 * cs - size * 0.08 * sn, lY = y - size * 0.21 * sn + size * 0.08 * cs;
    const rX = x + size * 0.21 * cs - size * 0.08 * sn, rY = y + size * 0.21 * sn + size * 0.08 * cs;
    const ridgeX = x + size * 0.05 * sn, ridgeY = y - size * 0.05 * cs;
    const hX = x - size * 0.035 * cs - size * 0.04 * sn, hY = y - size * 0.035 * sn + size * 0.04 * cs;
    this.tri(tipX, tipY, 0, lX, lY, 0, ridgeX, ridgeY, -4, cr, cg, cb, alpha);
    this.tri(lX, lY, 0, tailX, tailY, 0, ridgeX, ridgeY, -4, cr * 0.58, cg * 0.58, cb * 0.58, alpha);
    this.tri(tipX, tipY, 0, ridgeX, ridgeY, -4, rX, rY, 0, cr * 1.3, cg * 1.3, cb * 1.3, alpha);
    this.tri(ridgeX, ridgeY, -4, tailX, tailY, 0, rX, rY, 0, 0.58, 0.27, 0.055, alpha);
    this.tri(tipX, tipY, 0, hX, hY, -4.2, ridgeX, ridgeY, -4, 1.15, 0.51, 0.12, alpha);
  }

  armor(x: number, y: number, power: number, palette: 'red' | 'blue' | 'purple', yaw: number, alpha = 1, flare = 0, pulse = 0): void {
    const pairs = Math.ceil(power / 2);
    // 火羽随齐射张开，光束收拢，雷弧振翅。甲片绕机心随动。
    const sn = Math.sin(yaw), cs = Math.cos(yaw);
    const open = flare + pulse * (palette === 'blue' ? -.52 : palette === 'red' ? 1 : .66);
    for (let i = 0; i < pairs; i++) {
      const spread = 19 + i * 3.5 + open * 3;
      const sz = (12 + i * 1.5) * (1 + flare * .16 + pulse * .1);
      const a = Math.PI - (.38 + i * .14 + open * .32);
      const back = 9 + i * 2 + pulse * 2;
      const cx = x - sn * back, cy = y + cs * back;
      this.feather(cx - spread * cs, cy - spread * sn, yaw - a, sz, palette, alpha);
      this.feather(cx + spread * cs, cy + spread * sn, yaw + a, sz, palette, alpha);
    }
    const front = 23 + flare * 3 - pulse * 3;
    this.feather(x + sn * front, y - cs * front, yaw, 10 + power * .55 + pulse * 2, palette, alpha);
  }

  scar(x: number, y: number, angle: number, size: number, palette: 'red' | 'blue' | 'purple' | 'ink' | 'companion' | 'neutral', heat: number, alpha: number): void {
    const cr = palette === 'blue' ? 0.018 : palette === 'purple' ? 0.17 + heat * 0.5 : palette === 'red' ? 0.22 + heat * 0.9 : 0.035;
    const cg = palette === 'blue' ? 0.23 + heat * 0.4 : palette === 'purple' ? 0.035 : palette === 'red' ? 0.055 + heat * 0.17 : 0.025;
    const cb = palette === 'blue' ? 0.18 + heat * 0.35 : palette === 'purple' ? 0.24 + heat * 0.65 : palette === 'red' ? 0.018 : 0.02;
    const cs = Math.cos(angle), sn = Math.sin(angle);
    this.tri(
      x - size * cs + 1.5 * sn, y - size * sn - 1.5 * cs, 0,
      x + size * cs, y + size * sn, 0,
      x - 3 * sn, y + 3 * cs, -1,
      0.025, 0.018, 0.015, alpha,
    );
    this.tri(
      x - size * 0.9 * cs + 0.4 * sn, y - size * 0.9 * sn - 0.4 * cs, -1,
      x + size * 0.88 * cs - 0.4 * sn, y + size * 0.88 * sn + 0.4 * cs, -1,
      x - size * 0.15 * cs - 1.2 * sn, y - size * 0.15 * sn + 1.2 * cs, -2,
      cr, cg, cb, alpha,
    );
    if (palette === 'purple') {
      this.tri(
        x, y, -1,
        x + size * 0.3 * cs + size * 0.5 * sn, y + size * 0.3 * sn - size * 0.5 * cs, -1,
        x + size * 0.2 * cs + size * 0.15 * sn, y + size * 0.2 * sn - size * 0.15 * cs, -2,
        cr, cg, cb, alpha,
      );
    } else if (palette === 'blue') {
      this.tri(
        x - size * 0.2 * cs, y - size * 0.2 * sn, -1,
        x - size * 0.4 * cs + size * 0.4 * sn, y - size * 0.4 * sn - size * 0.4 * cs, -1,
        x - size * 0.05 * cs + size * 0.23 * sn, y - size * 0.05 * sn - size * 0.23 * cs, -3,
        cr, cg, cb, alpha,
      );
    }
  }

  /** 青玉裂片、朱色笔芒、紫色折雷；拒伤用灰金断弧，寿命与范围均短促。 */
  hit(x: number, y: number, source: 'red' | 'blue' | 'purple' | 'ink' | 'companion' | 'neutral', age: number, blocked: boolean, alpha = 1): void {
    const duration = blocked ? 0.22 : 0.18;
    if (age < 0 || age >= duration) return;
    const t = age / duration, fade = (1 - t) * alpha;
    if (blocked) {
      const r = 10 + t * 7;
      for (let i = 0; i < 12; i++) {
        if (i % 4 === 3) continue;
        const a = i * Math.PI / 6, b = a + 0.31;
        this.line(x + Math.cos(a) * r, y + Math.sin(a) * r, x + Math.cos(b) * r, y + Math.sin(b) * r, 1.1, 0.72, 0.62, 0.37, fade);
      }
      return;
    }
    if (source === 'purple') {
      for (let s = -1; s <= 1; s += 2) {
        const x1 = x + s * 9, y1 = y - 5;
        const x2 = x + s * 5, y2 = y - 11;
        const x3 = x + s * (16 + 9 * t), y3 = y - 16;
        const x4 = x + s * 13, y4 = y - 23 - 5 * t;
        this.line(x, y, x1, y1, 1.4, 1.15, 0.22, 2, fade);
        this.line(x1, y1, x2, y2, 1.4, 1.15, 0.22, 2, fade);
        this.line(x2, y2, x3, y3, 1.4, 1.15, 0.22, 2, fade);
        this.line(x3, y3, x4, y4, 1.4, 1.15, 0.22, 2, fade);
      }
      this.line(x, y, x + 5, y + 12 + 7 * t, 1.2, 0.85, 0.16, 1.6, fade);
    } else if (source === 'blue') {
      const r = 6 + t * 16;
      for (let i = 0; i < 4; i++) {
        const a = i * Math.PI / 2 + 0.35, ca = Math.cos(a), sa = Math.sin(a);
        const cx = x + ca * r, cy = y + sa * r;
        const p0x = cx - 5 * ca + 2 * sa, p0y = cy - 5 * sa - 2 * ca;
        const p1x = cx + 7 * ca, p1y = cy + 7 * sa;
        const p2x = cx - 4 * sa, p2y = cy + 4 * ca;
        const p3x = cx + 3 * sa, p3y = cy - 3 * ca;
        this.tri(p0x, p0y, 0, p1x, p1y, 0, p2x, p2y, -3, 0.05, 1.15, 0.9, fade);
        this.tri(p0x, p0y, 0, p3x, p3y, -1, p1x, p1y, 0, 0.32, 1.9, 1.55, fade);
      }
    } else {
      const cr = source === 'red' ? 1.85 : 0.3, cg = source === 'red' ? 0.20 : 0.16, cb = source === 'red' ? 0.04 : 0.05;
      const len = 15 + 10 * t;
      for (let i = 0; i < 5; i++) {
        const a = i * Math.PI * 2 / 5 - 0.8, ca = Math.cos(a), sa = Math.sin(a);
        this.tri(
          x + 3 * ca + 1.8 * sa, y + 3 * sa - 1.8 * ca, -2,
          x + len * ca, y + len * sa, -2,
          x + 7 * ca - 2.6 * sa, y + 7 * sa + 2.6 * ca, -2,
          cr, cg, cb, fade,
        );
        this.tri(
          x + 3 * ca + 0.4 * sa, y + 3 * sa - 0.4 * ca, -2,
          x + len * 0.8 * ca, y + len * 0.8 * sa, -2,
          x + 6 * ca - 0.5 * sa, y + 6 * sa + 0.5 * ca, -2,
          2, 0.65, 0.16, fade * 0.8,
        );
      }
    }
  }

  /** 在当前已绑定的 scene 上直接绘制（调用时 BLEND=ONE/ONE_MINUS_SRC_ALPHA、DEPTH_TEST=false）。 */
  draw(_time: number, _scene: Target): void {
    if (!this.count) return;
    const gl = this.gl;
    const floats = this.count * STRIDE;
    const bytes = floats * 4;
    this.p.use();
    gl.bindVertexArray(this.vao);
    gl.bindBuffer(gl.ARRAY_BUFFER, this.vbo);
    if (bytes > this.gpuCap) {
      this.gpuCap = Math.max(bytes, this.gpuCap * 2);
      gl.bufferData(gl.ARRAY_BUFFER, this.gpuCap, gl.DYNAMIC_DRAW);
    }
    gl.bufferSubData(gl.ARRAY_BUFFER, 0, this.buf, 0, floats);
    gl.drawArrays(gl.TRIANGLES, 0, this.count);
    gl.bindVertexArray(null);
  }
}

// 局部毁伤、羽刃与武器装甲：预分配 Float32Array 零 GC 标量直写，复用 VBO bufferSubData 消除每帧 bufferData 重分配。
import { PLAY_H, PLAY_W } from '../types';
import { Program, type GL, type Target } from './util';

const VS = `#version 300 es
layout(location=0) in vec3 aP;
layout(location=1) in vec3 aN;
layout(location=2) in vec4 aC;
out vec3 N; out vec4 C;
void main(){ gl_Position=vec4(aP.x/${PLAY_W / 2}.0-1.0,1.0-aP.y/${PLAY_H / 2}.0,aP.z/1000.0,1.0); N=aN; C=aC; }`;

const FS = `#version 300 es
precision highp float;
in vec3 N; in vec4 C; out vec4 o;
void main(){ vec3 n=normalize(N); float d=max(dot(n,normalize(vec3(-0.5,-0.4,0.8))),0.0); float s=pow(max(dot(n,normalize(vec3(-0.25,-0.2,1.0))),0.0),48.0); vec3 c=C.rgb*(0.32+1.05*d)+vec3(0.65,0.43,0.19)*s*0.7; o=vec4(c*C.a,C.a); }`;

export class ImpactSystem {
  private p: Program;
  private vao: WebGLVertexArrayObject;
  private vbo: WebGLBuffer;
  private buf = new Float32Array(16384);
  private floats = 0;
  private gpuCap = 0;

  constructor(readonly gl: GL) {
    this.p = new Program(gl, VS, FS);
    this.vao = gl.createVertexArray()!;
    this.vbo = gl.createBuffer()!;
    gl.bindVertexArray(this.vao);
    gl.bindBuffer(gl.ARRAY_BUFFER, this.vbo);
    for (let i = 0; i < 3; i++) {
      gl.enableVertexAttribArray(i);
      gl.vertexAttribPointer(i, i === 2 ? 4 : 3, gl.FLOAT, false, 40, i === 2 ? 24 : i * 12);
    }
    gl.bindVertexArray(null);
  }

  clear(): void { this.floats = 0; }

  private ensure(need: number): void {
    if (this.floats + need <= this.buf.length) return;
    let cap = this.buf.length * 2;
    while (cap < this.floats + need) cap *= 2;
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
    this.ensure(30);
    const ux = bx - ax, uy = by - ay, uz = bz - az;
    const vx = cx - ax, vy = cy - ay, vz = cz - az;
    let nx = uy * vz - uz * vy, ny = uz * vx - ux * vz, nz = ux * vy - uy * vx;
    const l = Math.hypot(nx, ny, nz) || 1;
    nx /= l; ny /= l; nz /= l;
    let o = this.floats;
    const D = this.buf;
    D[o++] = ax; D[o++] = ay; D[o++] = az; D[o++] = nx; D[o++] = ny; D[o++] = nz; D[o++] = cr; D[o++] = cg; D[o++] = cb; D[o++] = alpha;
    D[o++] = bx; D[o++] = by; D[o++] = bz; D[o++] = nx; D[o++] = ny; D[o++] = nz; D[o++] = cr; D[o++] = cg; D[o++] = cb; D[o++] = alpha;
    D[o++] = cx; D[o++] = cy; D[o++] = cz; D[o++] = nx; D[o++] = ny; D[o++] = nz; D[o++] = cr; D[o++] = cg; D[o++] = cb; D[o++] = alpha;
    this.floats = o;
  }

  private line(ax: number, ay: number, bx: number, by: number, w: number, cr: number, cg: number, cb: number, fade: number): void {
    const d = Math.hypot(bx - ax, by - ay) || 1;
    const dx = -((by - ay) / d) * w, dy = ((bx - ax) / d) * w;
    this.tri(ax + dx, ay + dy, -2, bx + dx, by + dy, -2, ax - dx, ay - dy, -2, cr, cg, cb, fade);
    this.tri(bx + dx, by + dy, -2, bx - dx, by - dy, -2, ax - dx, ay - dy, -2, cr, cg, cb, fade);
  }

  feather(x: number, y: number, angle: number, size: number, palette: 'red' | 'blue' | 'purple' = 'red', alpha = 1): void {
    const cr = palette === 'red' ? 0.82 : palette === 'blue' ? 0.04 : 0.33;
    const cg = palette === 'red' ? 0.09 : palette === 'blue' ? 0.55 : 0.055;
    const cb = palette === 'red' ? 0.022 : palette === 'blue' ? 0.44 : 0.55;
    const cs = Math.cos(angle), sn = Math.sin(angle);
    const tipX = x + size * sn, tipY = y - size * cs;
    const tailX = x - size * 0.6 * sn, tailY = y + size * 0.6 * cs;
    const lx = x - size * 0.21 * cs - size * 0.08 * sn, ly = y - size * 0.21 * sn + size * 0.08 * cs;
    const rx = x + size * 0.21 * cs - size * 0.08 * sn, ry = y + size * 0.21 * sn + size * 0.08 * cs;
    const rgX = x + size * 0.05 * sn, rgY = y - size * 0.05 * cs;
    const glX = x - size * 0.035 * cs - size * 0.04 * sn, glY = y - size * 0.035 * sn + size * 0.04 * cs;
    this.tri(tipX, tipY, 0, lx, ly, 0, rgX, rgY, -4, cr, cg, cb, alpha);
    this.tri(lx, ly, 0, tailX, tailY, 0, rgX, rgY, -4, cr * 0.58, cg * 0.58, cb * 0.58, alpha);
    this.tri(tipX, tipY, 0, rgX, rgY, -4, rx, ry, 0, cr * 1.3, cg * 1.3, cb * 1.3, alpha);
    this.tri(rgX, rgY, -4, tailX, tailY, 0, rx, ry, 0, 0.58, 0.27, 0.055, alpha);
    this.tri(tipX, tipY, 0, glX, glY, -4.2, rgX, rgY, -4, 1.15, 0.51, 0.12, alpha);
  }

  armor(x: number, y: number, power: number, palette: 'red' | 'blue' | 'purple', bank: number, alpha = 1): void {
    const n = Math.ceil(power / 2);
    for (let i = 0; i < n; i++) {
      this.feather(x - (13 + i * 4), y + 12 + i * 5, -(0.38 + i * 0.1) + bank * 0.15, 8 + i * 1.2, palette, alpha);
      this.feather(x + (13 + i * 4), y + 12 + i * 5, (0.38 + i * 0.1) + bank * 0.15, 8 + i * 1.2, palette, alpha);
    }
    this.feather(x, y - 9, bank * 0.08, 10 + power * 0.55, palette, alpha);
  }

  scar(x: number, y: number, angle: number, size: number, palette: 'red' | 'blue' | 'purple' | 'ink' | 'companion' | 'neutral', heat: number, alpha: number): void {
    let cr: number, cg: number, cb: number;
    if (palette === 'blue') { cr = 0.018; cg = 0.23 + heat * 0.4; cb = 0.18 + heat * 0.35; }
    else if (palette === 'purple') { cr = 0.17 + heat * 0.5; cg = 0.035; cb = 0.24 + heat * 0.65; }
    else if (palette === 'red') { cr = 0.22 + heat * 0.9; cg = 0.055 + heat * 0.17; cb = 0.018; }
    else { cr = 0.035; cg = 0.025; cb = 0.02; }
    const cs = Math.cos(angle), sn = Math.sin(angle);
    const px = (a: number, b: number) => x + a * cs - b * sn;
    const py = (a: number, b: number) => y + a * sn + b * cs;
    this.tri(px(-size, -1.5), py(-size, -1.5), 0, px(size, 0), py(size, 0), 0, px(0, 3), py(0, 3), -1, 0.025, 0.018, 0.015, alpha);
    this.tri(px(-size * 0.9, -0.4), py(-size * 0.9, -0.4), -1, px(size * 0.88, 0.4), py(size * 0.88, 0.4), -1, px(-size * 0.15, 1.2), py(-size * 0.15, 1.2), -2, cr, cg, cb, alpha);
    if (palette === 'purple') this.tri(x, y, -1, px(size * 0.3, -size * 0.5), py(size * 0.3, -size * 0.5), -1, px(size * 0.2, -size * 0.15), py(size * 0.2, -size * 0.15), -2, cr, cg, cb, alpha);
    if (palette === 'blue') this.tri(px(-size * 0.2, 0), py(-size * 0.2, 0), -1, px(-size * 0.4, -size * 0.4), py(-size * 0.4, -size * 0.4), -1, px(-size * 0.05, -size * 0.23), py(-size * 0.05, -size * 0.23), -3, cr, cg, cb, alpha);
  }

  /** 青玉裂片、朱色笔芒、紫色折雷；拒伤用灰金断弧，寿命与范围均短促。 */
  hit(x: number, y: number, source: 'red' | 'blue' | 'purple' | 'ink' | 'companion' | 'neutral', age: number, blocked: boolean, alpha = 1): void {
    const duration = blocked ? 0.22 : 0.18;
    if (age < 0 || age >= duration) return;
    const t = age / duration, fade = (1 - t) * alpha;
    if (blocked) {
      const r = 10 + t * 7;
      for (let i = 0; i < 12; i++) {
        if ((i & 3) === 3) continue;
        const a = i * (Math.PI / 6), b = a + 0.31;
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
        const a = i * (Math.PI / 2) + 0.35, cs = Math.cos(a), sn = Math.sin(a);
        const cx = x + cs * r, cy = y + sn * r;
        const ax = cx - 5 * cs + 2 * sn, ay = cy - 5 * sn - 2 * cs;
        const bx = cx + 7 * cs, by = cy + 7 * sn;
        const dx = cx - 4 * sn, dy = cy + 4 * cs;
        const ex = cx + 3 * sn, ey = cy - 3 * cs;
        this.tri(ax, ay, 0, bx, by, 0, dx, dy, -3, 0.05, 1.15, 0.9, fade);
        this.tri(ax, ay, 0, ex, ey, -1, bx, by, 0, 0.32, 1.9, 1.55, fade);
      }
    } else {
      const cr = source === 'red' ? 1.85 : 0.3, cg = source === 'red' ? 0.20 : 0.16, cb = source === 'red' ? 0.04 : 0.05;
      const len = 15 + 10 * t;
      for (let i = 0; i < 5; i++) {
        const a = i * ((Math.PI * 2) / 5) - 0.8, cs = Math.cos(a), sn = Math.sin(a);
        this.tri(x + 3 * cs + 1.8 * sn, y + 3 * sn - 1.8 * cs, -2, x + len * cs, y + len * sn, -2, x + 7 * cs - 2.6 * sn, y + 7 * sn + 2.6 * cs, -2, cr, cg, cb, fade);
        this.tri(x + 3 * cs + 0.4 * sn, y + 3 * sn - 0.4 * cs, -2, x + len * 0.8 * cs, y + len * 0.8 * sn, -2, x + 6 * cs - 0.5 * sn, y + 6 * sn + 0.5 * cs, -2, 2, 0.65, 0.16, fade * 0.8);
      }
    }
  }

  draw(_time: number, scene: Target): void {
    if (!this.floats) return;
    const gl = this.gl;
    scene.bind();
    gl.enable(gl.BLEND);
    gl.blendFunc(gl.ONE, gl.ONE_MINUS_SRC_ALPHA);
    gl.disable(gl.DEPTH_TEST);
    gl.disable(gl.CULL_FACE);
    this.p.use();
    gl.bindVertexArray(this.vao);
    gl.bindBuffer(gl.ARRAY_BUFFER, this.vbo);
    const bytes = this.floats * 4;
    if (bytes > this.gpuCap) {
      this.gpuCap = Math.max(bytes, this.gpuCap * 2);
      gl.bufferData(gl.ARRAY_BUFFER, this.gpuCap, gl.DYNAMIC_DRAW);
    }
    gl.bufferSubData(gl.ARRAY_BUFFER, 0, this.buf, 0, this.floats);
    gl.drawArrays(gl.TRIANGLES, 0, this.floats / 10);
    gl.bindVertexArray(null);
  }
}

// 局部毁伤、羽刃：预分配 Float32Array 零 GC 标量直写，复用 VBO bufferSubData。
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

  records() { return { data: this.buf, count: this.count }; }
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
    const dx = (by - ay) / d * w, dy = -(bx - ax) / d * w;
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
    const hX = x - size * 0.082 * cs - size * 0.04 * sn, hY = y - size * 0.082 * sn + size * 0.04 * cs;
    this.tri(tipX, tipY, 0, lX, lY, 0, ridgeX, ridgeY, -4, cr, cg, cb, alpha);
    this.tri(lX, lY, 0, tailX, tailY, 0, ridgeX, ridgeY, -4, cr * 0.58, cg * 0.58, cb * 0.58, alpha);
    this.tri(tipX, tipY, 0, ridgeX, ridgeY, -4, rX, rY, 0, cr * 1.3, cg * 1.3, cb * 1.3, alpha);
    this.tri(ridgeX, ridgeY, -4, tailX, tailY, 0, rX, rY, 0, 0.58, 0.27, 0.055, alpha);
    this.tri(tipX, tipY, 0, hX, hY, -4.2, ridgeX, ridgeY, -4, 1.44, .77, .18, alpha);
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

  /** 弹开时只有护面上的灰金弧。穿透则从切口抛出碎玉、熔丝或折雷。 */
  hit(x: number, y: number, source: 'red' | 'blue' | 'purple' | 'ink' | 'companion' | 'neutral',
      age: number, blocked: boolean, alpha = 1, seed = 0, reduced = false): void {
    const duration = blocked ? .22 : .18;
    if (age < 0 || age >= duration) return;
    const t = age / duration, fade = (1 - t * t) * alpha;
    const flight = (1 - Math.exp(-3.6 * t)) * (reduced ? .52 : 1);
    if (blocked) {
      const r = 11 + flight * 6;
      for (let i = -5; i < 5; i++) {
        const a = i * .235 + Math.sin(seed) * .24, b = a + .235;
        const edge = 1 - Math.abs(i + .5) / 5;
        this.line(x + Math.sin(a)*r, y + Math.cos(a)*r, x + Math.sin(b)*r, y + Math.cos(b)*r,
          .55 + edge * 1.25, 1.6, 1.36, .78, fade * edge);
      }
      return;
    }
    const jade = source === 'blue', electric = source === 'purple', hot = source === 'red';
    const r = jade ? .06 : electric ? 1.36 : hot ? 2.7 : .4;
    const g = jade ? 1.56 : electric ? .26 : hot ? .45 : .19;
    const b = jade ? 1.17 : electric ? 2.5 : .045;
    // 同一机体连续受击时，各次抛射方向与速度有别。
    const bank = .43 * Math.sin(seed * 4.2);
    for (let i = 0; i < (electric ? 3 : 6); i++) {
      const v = .5 + .5 * Math.sin(seed * 39 + i * 28.74);
      const angle = bank + (electric ? (i - 1) * 1.03 : (i - 2.5) * .73) + .51 * (v - .5);
      const ca = Math.sin(angle), sa = -Math.cos(angle);
      const dist = 3 + flight * (electric ? 16 + 36*v : 18 + 49*v);
      const curl = t * t * (electric ? 3 : 12) * Math.sin(4*i + seed);
      const cx = x + ca * dist + curl, cy = y + sa * dist + t*t*(jade ? 22 : 14);
      if (electric) {
        let px = x, py = y;
        for (let j = 1; j <= 4; j++) {
          const bend = (j % 2 ? -1 : 1) * (3 + 3 * v) * (1 - j * .18);
          const qx = x + (cx-x) * j * .25 + sa*bend, qy = y + (cy-y) * j * .25 - ca*bend;
          this.line(px, py, qx, qy, 2.5 - .37*j, r, g, b, fade);
          this.line(px, py, qx, qy, .87 - .14*j, 3.2, 2.1, 3.8, fade);
          px = qx; py = qy;
        }
        continue;
      }
      const len = (jade ? 5 + 5*v : 12 + 15*v) * (1 - .75*t);
      const width = jade ? 3.7 + Math.sin(age * 48 + i) * 1.7 : 1.4 + v;
      const ax = cx - len*ca, ay = cy - len*sa;
      const bx = cx + len*.6*ca, by = cy + len*.6*sa;
      this.tri(ax, ay, 0, bx, by, 0, cx - width*sa, cy + width*ca, -2, r, g, b, fade);
      this.tri(ax, ay, 0, cx + width*.65*sa, cy - width*.65*ca, -1, bx, by, 0,
        jade ? .81 : 2.85, jade ? 2.4 : 1.46, jade ? 1.9 : .38, fade);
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

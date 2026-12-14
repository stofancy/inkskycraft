// 实体爆炸碎片：复用共享 DepthTarget，消除每帧 12 次 GL 同步查询与矩阵临时分配。
import { PLAY_H, PLAY_W } from '../types';
import type { ExplosionPalette } from '../game/api';
import { PK, type ParticleSystem } from './particles';
import { DepthTarget, FS_TRI_VS, Program, Target, fullscreen, type GL } from './util';

const MAX = 256, STRIDE = 13;
const VS = `#version 300 es
layout(location=0) in vec3 aPos;
layout(location=1) in vec3 aNormal;
layout(location=2) in vec3 aLocal;
layout(location=3) in vec4 aInfo;
out vec3 vNormal;
out vec3 vWorld;
out vec3 vLocal;
flat out vec4 vInfo;
void main() {
  float w = 1050.0 - aPos.z;
  float near = 100.0, far = 4000.0;
  gl_Position = vec4(aPos.x * 2100.0 / ${PLAY_W.toFixed(1)}, aPos.y * 2100.0 / ${PLAY_H.toFixed(1)},
    (far + near) / (far - near) * w - 2.0 * far * near / (far - near), w);
  vNormal = aNormal; vWorld = aPos; vLocal = aLocal; vInfo = aInfo;
}`;
const FS = `#version 300 es
precision highp float;
uniform vec3 uSun;
uniform vec3 uSunCol;
uniform vec3 uAmb;
in vec3 vNormal;
in vec3 vWorld;
in vec3 vLocal;
flat in vec4 vInfo;
out vec4 o;
float hash(vec2 p) { return fract(sin(dot(p, vec2(127.1,311.7))) * 43758.5453); }
void main() {
  if (hash(floor(gl_FragCoord.xy)) > vInfo.z) discard;
  vec3 N = normalize(vNormal), V = normalize(vec3(0.0,0.0,1050.0) - vWorld);
  vec3 L = normalize(uSun), H = normalize(L + V);
  float mat = vInfo.x, age = vInfo.y;
  vec3 base = vec3(0.022,0.028,0.033);
  float rough = 0.34;
  if (mat > 0.5 && mat < 1.5) { base = vec3(0.24,0.085,0.032); rough = 0.4; }
  if (mat > 1.5 && mat < 2.5) { base = vec3(0.52,0.31,0.075); rough = 0.23; }
  if (mat > 2.5) { base = vec3(0.055,0.19,0.17); rough = 0.47; }
  if(vInfo.w > 2.5 && vInfo.w < 3.5) {base=mat > 0.5 ? vec3(0.09,0.47,0.36) : vec3(0.015,0.12,0.09);rough=0.12;}
  if(vInfo.w > 3.5) {base=mat > 0.5 ? vec3(0.48,0.25,0.055) : vec3(0.085,0.02,0.15);rough=0.27;}
  // Charred paper, lacquer and the bright torn edge catch light at different rates.
  if (vInfo.w < 0.5) {
    base = mat < 0.5 ? vec3(0.033,0.024,0.018) : mat < 1.5 ? vec3(0.68,0.42,0.19) : vec3(0.82,0.43,0.085);
    rough = 0.86;
  }
  float grain = hash(floor(vLocal.xy * 4.0));
  float scratch = pow(0.5 + 0.5 * sin(vLocal.x * 13.7 + sin(vLocal.y * 0.6)), 24.0);
  base *= 0.74 + grain * 0.4;
  base = mix(base, vec3(0.45,0.27,0.1), scratch * 0.15);
  float nl = max(dot(N,L),0.0), nv = max(dot(N,V),0.0);
  float nh = max(dot(N,H),0.0);
  float fres = pow(1.0-nv,5.0);
  float spec = pow(nh, mix(145.0,24.0,rough)) * (2.2 + 4.5 * (1.0-rough));
  vec3 specCol = mat < 0.5 ? vec3(0.52,0.62,0.68) : mix(base,vec3(1.0,0.9,0.63),0.4);
  vec3 lit = base * (uAmb * (0.55 + 0.4 * max(N.y,0.0)) + uSunCol * nl * 1.8);
  lit += specCol * uSunCol * spec + specCol * fres * 0.16;
  float cut = step(0.5,mat) * (1.0-step(2.5,mat));
  vec3 heat = vInfo.w > 1.5 ? vec3(2.8,0.49,0.065) : vec3(1.7,0.32,0.045);
  if(vInfo.w > 2.5) heat=vInfo.w < 3.5 ? vec3(0.08,1.3,0.8) : vec3(1.0,0.13,1.7);
  float charEdge = smoothstep(0.35, 0.82, abs(vLocal.x) * 0.13 + 0.42 * grain);
  lit += heat * (exp(-age * 9.0) * (0.36 + cut) + charEdge * exp(-age * 3.5) * 0.83);
  lit += vec3(0.045,0.08,0.11) * pow(1.0-nv,2.0);
  o = vec4(lit,1.0);
}`;
const COMP = `#version 300 es
precision highp float;
uniform sampler2D uTex;
in vec2 vUv;
out vec4 o;
void main() { o = texture(uTex,vUv); }`;

type V3 = [number, number, number];
interface Piece {
  t0: number; life: number;
  ox: number; oy: number; oz: number;
  vx: number; vy: number; vz: number;
  rx: number; ry: number; rz: number;
  sx: number; sy: number; sz: number;
  mesh: Float32Array; scale: number; palette: number;
}

/** 预生成 16 种单位尺寸碎片模板（覆盖 3/4/5 边形与 4 种表面材质组合），彻底免去爆炸瞬间反复构造 mesh 数组。 */
function buildTemplate(seed: number, material: number): Float32Array {
  let state = seed >>> 0;
  const rnd = () => { state = (Math.imul(state, 1664525) + 1013904223) >>> 0; return state / 4294967296; };
  const shape = rnd(), n = shape < 0.45 ? 3 : shape < 0.88 ? 4 : 5;
  const thickness = 0.12 + rnd() * 0.1;
  const rings: V3[][] = [[], [], [], []];
  const stretch = n === 5 ? 0.42 + rnd() * 0.3 : 0.18 + rnd() * 0.3;
  const tilt = (rnd() - 0.5) * thickness * 0.9;
  const giltEdge = rnd() < 0.38 ? Math.floor(rnd() * n) : -1;
  for (let i = 0; i < n; i++) {
    const angle = i / n * Math.PI * 2 + (rnd() - 0.5) * 0.32;
    const radius = 0.65 + rnd() * 0.48;
    const x = Math.cos(angle) * radius, y = Math.sin(angle) * radius * stretch;
    rings[0].push([x * 0.96, y * 0.96, thickness * 0.5 + x * tilt]);
    rings[1].push([x, y, thickness * 0.27 + x * tilt]);
    rings[2].push([x * 0.96, y * 0.96, -thickness * 0.32]);
    rings[3].push([x * 0.94, y * 0.94, -thickness * 0.5]);
  }
  const data: number[] = [];
  const tri = (a: V3, b: V3, c: V3, mat: number) => {
    const abx = b[0] - a[0], aby = b[1] - a[1], abz = b[2] - a[2];
    const acx = c[0] - a[0], acy = c[1] - a[1], acz = c[2] - a[2];
    const nx = aby * acz - abz * acy, ny = abz * acx - abx * acz, nz = abx * acy - aby * acx;
    const il = 1 / (Math.hypot(nx, ny, nz) || 1);
    data.push(a[0], a[1], a[2], nx * il, ny * il, nz * il, mat);
    data.push(b[0], b[1], b[2], nx * il, ny * il, nz * il, mat);
    data.push(c[0], c[1], c[2], nx * il, ny * il, nz * il, mat);
  };
  const top: V3 = [0, 0, thickness * 0.5], bottom: V3 = [0, 0, -thickness * 0.5];
  for (let i = 0; i < n; i++) {
    const j = (i + 1) % n;
    tri(top, rings[0][i], rings[0][j], material);
    tri(bottom, rings[3][j], rings[3][i], 0);
    for (let r = 0; r < 3; r++) {
      const mat = r === 0 && i === giltEdge ? 2 : r === 2 ? 0 : 1;
      tri(rings[r][i], rings[r + 1][i], rings[r + 1][j], mat);
      tri(rings[r][i], rings[r + 1][j], rings[r][j], mat);
    }
  }
  return new Float32Array(data);
}

const TEMPLATES: Record<number, Float32Array[]> = {
  0: Array.from({ length: 8 }, (_, i) => buildTemplate(0x1357 + i * 7919, 0)),
  1: Array.from({ length: 6 }, (_, i) => buildTemplate(0x2468 + i * 7919, 1)),
  3: Array.from({ length: 4 }, (_, i) => buildTemplate(0x3579 + i * 7919, 3)),
};

function travel(age: number): number {
  return (1 - Math.exp(-2.65 * age)) / 2.65;
}

export class DebrisSystem {
  sun: V3 = [-0.78, 0.12, 0.48];
  sunCol: V3 = [1.0, 0.98, 0.92];
  amb: V3 = [0.62, 0.64, 0.68];
  private prog: Program;
  private comp: Program;
  private dt: DepthTarget;
  private vao: WebGLVertexArrayObject;
  private vbo: WebGLBuffer;
  private pieces: Piece[] = [];
  private data = new Float32Array(MAX * 120 * STRIDE);

  constructor(readonly gl: GL, sharedDepthTarget?: DepthTarget) {
    this.prog = new Program(gl, VS, FS);
    this.comp = new Program(gl, FS_TRI_VS, COMP);
    this.dt = sharedDepthTarget ?? new DepthTarget(gl);
    this.vao = gl.createVertexArray()!;
    this.vbo = gl.createBuffer()!;
    gl.bindVertexArray(this.vao);
    gl.bindBuffer(gl.ARRAY_BUFFER, this.vbo);
    gl.bufferData(gl.ARRAY_BUFFER, this.data.byteLength, gl.DYNAMIC_DRAW);
    const sizes = [3, 3, 3, 4], offsets = [0, 3, 6, 9];
    for (let i = 0; i < 4; i++) {
      gl.enableVertexAttribArray(i);
      gl.vertexAttribPointer(i, sizes[i], gl.FLOAT, false, STRIDE * 4, offsets[i] * 4);
    }
    gl.bindVertexArray(null);
  }

  spawn(time: number, x: number, y: number, scale: number, count: number, seed: number, palette: ExplosionPalette,
    low?: ParticleSystem, high?: ParticleSystem, reduced = false): void {
    let state = (Math.floor(seed * 4294967296) ^ 0x91a7) >>> 0;
    const rnd = () => { state = (Math.imul(state, 1664525) + 1013904223) >>> 0; return state / 4294967296; };
    const s = Math.max(0.25, Math.min(5, scale)), amount = Math.max(0, Math.min(MAX, Math.round(count)));
    const sqs = Math.sqrt(s), sp75 = Math.pow(s, 0.75);
    const pal = palette === 'cyan' ? 3 : palette === 'violet' ? 4 : palette === 'fire' ? 2 : palette === 'ink' ? 0 : 1;
    for (let i = 0; i < amount; i++) {
      const large = s > 2 && i < Math.min(2, amount);
      const tier = large ? 1.65 : i < amount * 0.35 ? 1.05 : 0.62;
      const size = (4 + rnd() * 5) * sp75 * tier;
      const angle = (seed + i * .381966 + (rnd() - .5) * .115) * Math.PI * 2;
      const speed = (345 + rnd() * 530) * sqs / Math.sqrt(tier) * (reduced ? .46 : 1);
      const material = rnd() < (palette === 'ink' ? .53 : .24) ? 1 : palette === 'neon' && rnd() < 0.16 ? 3 : 0;
      const bank = TEMPLATES[material];
      this.pieces.push({
        t0: time, life: .76 + rnd() * .83,
        ox: x - PLAY_W / 2, oy: PLAY_H / 2 - y, oz: (rnd() - 0.5) * 18 * s,
        vx: Math.cos(angle) * speed, vy: Math.sin(angle) * speed, vz: (rnd() - 0.35) * 240 * sqs,
        rx: rnd() * 6.28, ry: rnd() * 6.28, rz: rnd() * 6.28,
        sx: (rnd() - 0.5) * 11, sy: (rnd() - 0.5) * 13, sz: (rnd() - 0.5) * 9,
        mesh: bank[Math.floor(rnd() * bank.length)], scale: size, palette: pal,
      });
      if (low && high && !reduced && i < Math.min(6, amount * .42)) {
        this.trail(this.pieces[this.pieces.length - 1], low, high);
      }
    }
    if (this.pieces.length > MAX) this.pieces.splice(0, this.pieces.length - MAX);
  }

  /** 沿碎片的投影轨迹预埋燃点。火星携带惯性，较慢的炭烟留下弯曲的断痕。 */
  private trail(p: Piece, low: ParticleSystem, high: ParticleSystem): void {
    const jade = p.palette === 3, thunder = p.palette === 4;
    const r = jade ? .2 : thunder ? 1.3 : 2.7, g = jade ? 1.7 : thunder ? .34 : .87, b = jade ? 1.2 : thunder ? 2 : .14;
    for (let j = 0; j < 7; j++) {
      const t = .032 + .017 * j, drag = travel(t);
      const perspective = 1050 / (1050 - p.oz - p.vz * drag + 36 * t * t);
      const x = PLAY_W / 2 + (p.ox + p.vx * drag) * perspective;
      const y = PLAY_H / 2 - (p.oy + p.vy * drag - 92 * t * t) * perspective;
      const radius = p.scale * (2.2 - .14 * j);
      low.emitRaw(x, y, p.vx * .045, -p.vy * .045, .34, 4, -95, radius, 1.55 * radius,
        p.rz, p.sz, .055, .029, .017, .84, .038, .037, .04, PK.SmokeShape, t);
      high.emitRaw(x, y, p.vx * .22, -p.vy * .22, .096, 3, -60, radius * .91, 2,
        p.rz, p.sy, r, g, b, .46, r * .38, g * .18, b * .12, PK.Spark, t);
    }
  }

  clear(): void { this.pieces.length = 0; }

  /** 绘制后自动恢复到 scene + BLEND(ONE, ONE_MINUS_SRC_ALPHA) + DEPTH_TEST=false，免去 12 次 GL 同步查询。 */
  draw(time: number, scene: Target): void {
    const P = this.pieces;
    let write = 0;
    for (let i = 0; i < P.length; i++) {
      const p = P[i], age = time - p.t0;
      if (age < p.life && age > -0.5) P[write++] = p;
    }
    P.length = write;
    if (!write) return;
    const D = this.data;
    let offset = 0;
    for (let pi = 0; pi < write; pi++) {
      const p = P[pi], age = time - p.t0;
      if (age < 0) continue;
      const drag = travel(age);
      const cx0 = p.ox + p.vx * drag, cy0 = p.oy + p.vy * drag - 92 * age * age, cz0 = p.oz + p.vz * drag - 36 * age * age;
      const rx = p.rx + p.sx * age, ry = p.ry + p.sy * age, rz = p.rz + p.sz * age;
      const cx = Math.cos(rx), sx = Math.sin(rx), cy = Math.cos(ry), sy = Math.sin(ry), cz = Math.cos(rz), sz = Math.sin(rz);
      const m0 = cz * cy, m1 = cz * sy * sx - sz * cx, m2 = cz * sy * cx + sz * sx;
      const m3 = sz * cy, m4 = sz * sy * sx + cz * cx, m5 = sz * sy * cx - cz * sx;
      const m6 = -sy, m7 = cy * sx, m8 = cy * cx;
      const fade = Math.min(1, Math.max(0, (p.life - age) * 2));
      const M = p.mesh, sc = p.scale, pal = p.palette;
      for (let i = 0; i < M.length; i += 7) {
        const lx = M[i] * sc, ly = M[i + 1] * sc, lz = M[i + 2] * sc;
        const nx = M[i + 3], ny = M[i + 4], nz = M[i + 5];
        D[offset++] = cx0 + m0 * lx + m1 * ly + m2 * lz;
        D[offset++] = cy0 + m3 * lx + m4 * ly + m5 * lz;
        D[offset++] = cz0 + m6 * lx + m7 * ly + m8 * lz;
        D[offset++] = m0 * nx + m1 * ny + m2 * nz;
        D[offset++] = m3 * nx + m4 * ny + m5 * nz;
        D[offset++] = m6 * nx + m7 * ny + m8 * nz;
        D[offset++] = lx; D[offset++] = ly; D[offset++] = lz;
        D[offset++] = M[i + 6]; D[offset++] = age; D[offset++] = fade; D[offset++] = pal;
      }
    }
    if (!offset) return;
    const gl = this.gl;
    this.dt.ensure(scene.w, scene.h);
    this.dt.target.bind([0, 0, 0, 0]);
    gl.depthMask(true);
    gl.clearDepth(1);
    gl.clear(gl.DEPTH_BUFFER_BIT);
    gl.enable(gl.DEPTH_TEST);
    gl.depthFunc(gl.LESS);
    gl.disable(gl.BLEND);
    this.prog.use().set('uSun', this.sun).set('uSunCol', this.sunCol).set('uAmb', this.amb);
    gl.bindVertexArray(this.vao);
    gl.bindBuffer(gl.ARRAY_BUFFER, this.vbo);
    gl.bufferSubData(gl.ARRAY_BUFFER, 0, D, 0, offset);
    gl.drawArrays(gl.TRIANGLES, 0, offset / STRIDE);
    gl.disable(gl.DEPTH_TEST);
    gl.depthMask(false);
    scene.bind();
    gl.enable(gl.BLEND);
    gl.blendFunc(gl.ONE, gl.ONE_MINUS_SRC_ALPHA);
    this.comp.use().tex('uTex', this.dt.target.tex);
    fullscreen(gl);
    gl.bindVertexArray(null);
  }
}

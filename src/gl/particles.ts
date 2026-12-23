// 无状态 GPU 粒子：分块活跃区间裁剪（只提交存活块，消除百万死粒子顶点空转）+ 标量零分配 emitRaw。
import { PLAY_H, PLAY_W } from '../types';
import { Program, type GL } from './util';

export enum PK {
  Flame = 9,       // 非对称火舌
  SmokeShape = 10, // 化形时翻卷的墨雾
  BrushWake = 11,  // 随落字向外掠开的回锋
  Dot = 0,     // 柔光点（加色）
  Spark = 1,   // 沿速度拉长的火花（加色）
  Ink = 2,     // 墨滴（混合，暗色）
  Leaf = 4,    // 金箔碎片（加色，旋转闪烁）
  Ring = 5,    // 扩散环（加色）
  Petal = 6,   // 花瓣（混合）
  Shard = 7,   // 碎片（混合）
  Ember = 8,   // 余烬（加色，抖动）
}

const VS = `#version 300 es
layout(location=0) in vec4 aA; // x0 y0 vx vy
layout(location=1) in vec4 aB; // t0 life drag grav
layout(location=2) in vec4 aC; // size0 size1 rot0 spin
layout(location=3) in vec4 aD; // color0 rgba
layout(location=4) in vec4 aE; // color1 rgb, kind
uniform float uTime;
uniform vec2 uView;
out vec2 vQ;
out vec4 vCol;
flat out float vKind;
flat out float vSeed;
out float vU;
void main() {
  float t = uTime - aB.x;
  float life = aB.y;
  if (t < 0.0 || t > life || life <= 0.0) { gl_Position = vec4(2.0, 2.0, 2.0, 1.0); return; }
  float u = t / life;
  float k = aB.z;
  float e = exp(-k * t);
  float f = k > 0.0001 ? (1.0 - e) / k : t;
  vec2 g = vec2(0.0, aB.w);
  vec2 pos = aA.xy + aA.zw * f + 0.5 * g * t * t;
  vec2 vel = aA.zw * e + g * t;
  float size = mix(aC.x, aC.y, u);
  float kind = aE.w;
  vec2 corner = vec2(float(gl_VertexID & 1), float(gl_VertexID >> 1)) * 2.0 - 1.0;
  vec2 local;
  if (kind == 1.0) {
    float sp = length(vel);
    vec2 dir = sp > 0.001 ? vel / sp : vec2(1.0, 0.0);
    float len = size + sp * 0.05;
    local = dir * corner.x * len + vec2(-dir.y, dir.x) * corner.y * size * 0.35;
  } else {
    float r = aC.z + aC.w * t;
    float c = cos(r), s = sin(r);
    vec2 q = corner * size;
    if (kind == 4.0) q.x *= 0.55 + 0.45 * sin(r * 2.3);
    local = vec2(q.x * c - q.y * s, q.x * s + q.y * c);
  }
  if (kind == 8.0) pos += vec2(sin(t * 13.0 + float(gl_InstanceID)), cos(t * 11.0 + float(gl_InstanceID) * 1.7)) * 2.0;
  vec2 p = pos + local;
  gl_Position = vec4(p.x / uView.x * 2.0 - 1.0, 1.0 - p.y / uView.y * 2.0, 0.0, 1.0);
  vQ = corner;
  vec3 col = mix(aD.rgb, aE.rgb, u);
  float a = aD.a;
  if (kind == 5.0 || kind == 11.0) a *= 1.0 - u;
  else if (kind == 2.0) a *= (1.0 - smoothstep(0.55, 1.0, u)) * smoothstep(0.0, 0.06, u);
  else a *= (1.0 - u * u);
  vCol = vec4(col, a);
  vKind = kind;
  vSeed = fract(float(gl_InstanceID) * 0.61803398875);
  vU = u;
}`;

const FS = `#version 300 es
precision highp float;
in vec2 vQ;
in vec4 vCol;
flat in float vKind;
flat in float vSeed;
in float vU;
uniform vec3 uSun;
uniform vec3 uSunCol;
uniform vec3 uAmb;
out vec4 o;
void main() {
  float r = length(vQ);
  int k = int(vKind + 0.5);
  float a;
  vec3 extra = vec3(0.0);
  vec3 shard = vec3(0.0);
  bool add = (k == 0 || k == 1 || k == 4 || k == 5 || k == 8 || k == 11);
  if (k == 0 || k == 8) a = exp(-r * r * 5.0);
  else if (k == 1) {
    float along = vQ.x * 0.5 + 0.5;
    a = pow(along, 1.7) * exp(-vQ.y * vQ.y * mix(14.0, 5.0, along)) * (1.0 - smoothstep(0.85, 1.0, abs(vQ.x)));
    float head = exp(-((vQ.x - 0.7) * (vQ.x - 0.7) * 20.0 + vQ.y * vQ.y * 14.0));
    extra = vec3(1.0, 0.9, 0.7) * head * 1.7 * vCol.a * (1.0 - vU * vU);
  } else if (k == 2) {
    float ang = atan(vQ.y, vQ.x);
    float edge = 0.72 + 0.14 * sin(ang * 3.0 + vSeed * 30.0) + 0.08 * sin(ang * 7.0 + vSeed * 50.0);
    a = (1. - smoothstep(edge - 0.18, edge, r)) * (0.75 + 0.25 * smoothstep(0.0, edge, r));
  } else if (k == 11) {
    // 两道笔腹浓、收尾枯的弧线错开扫出。只在笔缘算细丝，不给落笔中心蒙一层光。
    if (r < .53 || r > .99) discard;
    float t = atan(vQ.y, vQ.x) + vSeed * 6.28 - vU * .88;
    float bend = sin(3.*t + vU*2.)*.043 + sin(7.*t - vU)*.018;
    float q = r - .79 + bend + .007*sin(t*27. + 2.*vU);
    float load = smoothstep(-.45, .94, cos(t*2. + bend*8.) + sin(t*5.)*.24);
    float taper = .012 + .063*load;
    float split = sin(267.*q + sin(t*9.) + 11.*bend);
    float hair = smoothstep(-.8, .7, split + load*.9);
    float body = (1.-smoothstep(.0, taper, abs(q))) * (.26+.74*hair);
    float echo = (1.-smoothstep(.0, .022, abs(q+.083-.018*sin(t*4.)))) * smoothstep(-.55,.9,sin(t*3.));
    float mist = (1.-smoothstep(.0,.14,abs(q+.035)))*.16;
    a = (1.-smoothstep(.89,.99,r)) * ((1.25*body+mist)*load + .54*echo);
    extra = vec3(.9,.76,.5) * smoothstep(.33,.95,a) * vCol.a;
  } else if (k == 9 || k == 10) {
    vec2 q = vQ;
    float t = vU*3.0 + vSeed*45.0;
    q.x += sin(q.y*5.0 + t)*.12;
    float angle = atan(q.y, q.x);
    float r0 = .68 + .09*sin(angle*4.0+t) + .07*cos(angle*7.0-t);
    if (k == 9) {
      q.x *= 1.45 + .55*q.y;
      a = 1.0 - smoothstep(.05, r0, length(q));
      extra = vec3(1.3, .66, .10)*a*a*vCol.a;
    } else a = (1.0 - smoothstep(.06, r0+.16, length(q)))*.8;
  } else if (k == 4) {
    vec2 q = abs(vQ);
    a = step(q.x, 0.9) * step(q.y, 0.9) * (0.6 + 0.4 * sin(vU * 40.0 + vSeed * 20.0));
  } else if (k == 5) a = exp(-pow((r - 0.85) * 9.0, 2.0));
  else if (k == 6) {
    vec2 q = vQ;
    float petal = length(vec2(q.x * 1.6, q.y + 0.25 * q.x * q.x)) - 0.6 - 0.15 * q.y;
    a = 1. - smoothstep(-0.05, 0.05, petal);
  } else {
    float aa = atan(vQ.y, vQ.x);
    float rad = 0.62 + 0.22 * sin(aa * 3.0 + vSeed * 40.0) + 0.1 * sin(aa * 5.0 + vSeed * 17.0);
    a = 1. - smoothstep(-0.05, 0.05, r - rad);
    float tum = vSeed * 50.0 + vU * (9.0 + 8.0 * vSeed);
    vec3 n = normalize(vec3(vQ.x * 0.9 + sin(vSeed * 9.0) * 0.25, -vQ.y * 0.9 + cos(vSeed * 7.0) * 0.25, 0.55));
    float c1 = cos(tum), s1 = sin(tum), c2 = cos(tum * 0.7), s2 = sin(tum * 0.7);
    n = vec3(n.x, n.y * c1 - n.z * s1, n.y * s1 + n.z * c1);
    n = vec3(n.x * c2 - n.z * s2, n.y, n.x * s2 + n.z * c2);
    float dif = max(dot(n, uSun), 0.0);
    float spec = pow(max(dot(n, normalize(uSun + vec3(0.0, 0.0, 1.0))), 0.0), 26.0);
    float hot = pow(1.0 - vU, 3.0);
    shard = vCol.rgb * (uAmb * 0.55 + uSunCol * dif * 1.6) + vec3(1.0, 0.92, 0.8) * spec * 0.9
          + vec3(2.0, 0.62, 0.13) * hot * (0.55 + 0.45 * dif);
  }
  a *= vCol.a;
  if (a < 0.002 && max(extra.r, max(extra.g, extra.b)) < 0.002) discard;
  if (k == 7) o = vec4(shard * a, a);
  else o = add ? vec4(vCol.rgb * a + extra, 0.0) : vec4(vCol.rgb * a, a);
}`;

const FLOATS = 20;
const STRIDE = FLOATS * 4;
const BUCKET = 1024;

export interface ParticleSpec {
  x: number; y: number;
  vx?: number; vy?: number;
  life: number;
  drag?: number;
  grav?: number;
  size: number;
  sizeEnd?: number;
  rot?: number;
  spin?: number;
  r: number; g: number; b: number; a?: number;
  r1?: number; g1?: number; b1?: number;
  kind: PK;
  delay?: number;
}

export class ParticleSystem {
  private prog: Program;
  private vao: WebGLVertexArrayObject;
  private vbo: WebGLBuffer;
  private staging: Float32Array;
  private stagingEnd: Float32Array;
  private bucketEnd: Float32Array;
  // 桶内有效范围 [lo, hi)。重开只清截止时间，VBO 里还留着上一局的粒子。
  private lo: Uint16Array;
  private hi: Uint16Array;
  private pending = 0;
  private head = 0;
  private lastOffset = 0;
  time = 0;
  sun: [number, number, number] = [-0.78, 0.12, 0.48];
  sunCol: [number, number, number] = [1, 0.98, 0.92];
  amb: [number, number, number] = [0.62, 0.64, 0.68];

  constructor(readonly gl: GL, public capacity = 65536) {
    // 对齐到 BUCKET 整数倍
    this.capacity = Math.max(BUCKET, Math.ceil(capacity / BUCKET) * BUCKET);
    this.bucketEnd = new Float32Array(this.capacity / BUCKET);
    this.bucketEnd.fill(-1);
    this.lo = new Uint16Array(this.bucketEnd.length);
    this.hi = new Uint16Array(this.bucketEnd.length);
    this.prog = new Program(gl, VS, FS);
    this.vao = gl.createVertexArray()!;
    this.vbo = gl.createBuffer()!;
    this.staging = new Float32Array(8192 * FLOATS);
    this.stagingEnd = new Float32Array(8192);
    gl.bindVertexArray(this.vao);
    gl.bindBuffer(gl.ARRAY_BUFFER, this.vbo);
    gl.bufferData(gl.ARRAY_BUFFER, this.capacity * STRIDE, gl.DYNAMIC_DRAW);
    for (let i = 0; i < 5; i++) {
      gl.enableVertexAttribArray(i);
      gl.vertexAttribPointer(i, 4, gl.FLOAT, false, STRIDE, i * 16);
      gl.vertexAttribDivisor(i, 1);
    }
    gl.bindVertexArray(null);
  }

  setCapacity(capacity: number): void {
    const gl = this.gl;
    const n = Math.max(1, Math.ceil(capacity / BUCKET));
    const old = this.bucketEnd, lo = this.lo, hi = this.hi;
    if (n === old.length) return;
    const next = gl.createBuffer()!;
    gl.bindBuffer(gl.COPY_READ_BUFFER, this.vbo);
    gl.bindBuffer(gl.COPY_WRITE_BUFFER, next);
    gl.bufferData(gl.COPY_WRITE_BUFFER, n * BUCKET * STRIDE, gl.DYNAMIC_DRAW);
    // 保留写指针前最近的一圈槽位。指针可能落在桶中间，首尾两段需分别迁移。
    this.bucketEnd = new Float32Array(n).fill(-1);
    this.lo = new Uint16Array(n).fill(BUCKET);
    this.hi = new Uint16Array(n);
    const start = this.head - Math.min(old.length, n) * BUCKET;
    for (let i = Math.floor(start / BUCKET); i * BUCKET < this.head; i++) {
      const src = (i + old.length) % old.length;
      if (old[src] < this.time) continue;
      const from = Math.max(lo[src], start - i * BUCKET);
      const to = Math.min(hi[src], this.head - i * BUCKET);
      if (from >= to) continue;
      const dst = (i + n) % n;
      gl.copyBufferSubData(gl.COPY_READ_BUFFER, gl.COPY_WRITE_BUFFER,
        (src * BUCKET + from) * STRIDE, (dst * BUCKET + from) * STRIDE, (to - from) * STRIDE);
      this.bucketEnd[dst] = Math.max(this.bucketEnd[dst], old[src]);
      this.lo[dst] = Math.min(this.lo[dst], from);
      this.hi[dst] = Math.max(this.hi[dst], to);
    }
    gl.bindBuffer(gl.COPY_READ_BUFFER, null);
    gl.bindBuffer(gl.COPY_WRITE_BUFFER, null);
    gl.bindVertexArray(this.vao);
    gl.deleteBuffer(this.vbo);
    gl.bindVertexArray(null);
    this.vbo = next;
    this.lastOffset = -1; // 换了缓冲，即便仍从第零个槽位绘制也要重设属性指针。
    this.capacity = n * BUCKET;
    this.head %= this.capacity;
    if (this.stagingEnd.length > this.capacity) {
      this.staging = this.staging.slice(0, this.capacity * FLOATS);
      this.stagingEnd = this.stagingEnd.slice(0, this.capacity);
      this.pending = Math.min(this.pending, this.capacity);
    }
  }

  emit(p: ParticleSpec): void {
    this.emitRaw(
      p.x, p.y, p.vx ?? 0, p.vy ?? 0, p.life, p.drag ?? 0, p.grav ?? 0,
      p.size, p.sizeEnd ?? p.size, p.rot ?? 0, p.spin ?? 0,
      p.r, p.g, p.b, p.a ?? 1, p.r1 ?? p.r, p.g1 ?? p.g, p.b1 ?? p.b, p.kind, p.delay ?? 0,
    );
  }

  /** 零对象分配热路径发射。 */
  emitRaw(
    x: number, y: number, vx: number, vy: number, life: number, drag: number, grav: number,
    size: number, sizeEnd: number, rot: number, spin: number,
    r: number, g: number, b: number, a: number, r1: number, g1: number, b1: number, kind: PK, delay = 0,
  ): void {
    if ((this.pending + 1) * FLOATS > this.staging.length) {
      if (this.staging.length >= this.capacity * FLOATS) return;
      const n = new Float32Array(this.staging.length * 2);
      n.set(this.staging);
      this.staging = n;
      const ne = new Float32Array(this.stagingEnd.length * 2);
      ne.set(this.stagingEnd);
      this.stagingEnd = ne;
    }
    const idx = this.pending++;
    const o = idx * FLOATS, D = this.staging;
    const t0 = this.time + delay;
    D[o] = x; D[o + 1] = y; D[o + 2] = vx; D[o + 3] = vy;
    D[o + 4] = t0; D[o + 5] = life; D[o + 6] = drag; D[o + 7] = grav;
    D[o + 8] = size; D[o + 9] = sizeEnd; D[o + 10] = rot; D[o + 11] = spin;
    D[o + 12] = r; D[o + 13] = g; D[o + 14] = b; D[o + 15] = a;
    D[o + 16] = r1; D[o + 17] = g1; D[o + 18] = b1; D[o + 19] = kind;
    this.stagingEnd[idx] = t0 + life;
  }

  reset(): void {
    this.pending = 0;
    this.head = 0;
    this.bucketEnd.fill(-1);
  }

  private upload(): void {
    if (!this.pending) return;
    const gl = this.gl;
    gl.bindBuffer(gl.ARRAY_BUFFER, this.vbo);
    const total = Math.min(this.pending, this.capacity);
    let n = total, src = 0;
    const B = this.bucketEnd, SE = this.stagingEnd;
    while (n > 0) {
      const chunk = Math.min(n, this.capacity - this.head);
      gl.bufferSubData(gl.ARRAY_BUFFER, this.head * STRIDE, this.staging, src * FLOATS, chunk * FLOATS);
      // 按写入区间更新截止时间。已过期或整桶覆盖时，旧区间可以直接丢掉。
      for (let i = 0; i < chunk;) {
        const slot = this.head + i;
        const b = Math.floor(slot / BUCKET), lo = slot % BUCKET;
        const count = Math.min(chunk - i, BUCKET - lo);
        const fresh = B[b] < this.time || count === BUCKET;
        this.lo[b] = fresh ? lo : Math.min(this.lo[b], lo);
        this.hi[b] = fresh ? lo + count : Math.max(this.hi[b], lo + count);
        let end = fresh ? -1 : B[b];
        for (let j = src + i; j < src + i + count; j++) if (SE[j] > end) end = SE[j];
        B[b] = end;
        i += count;
      }
      this.head = (this.head + chunk) % this.capacity;
      src += chunk;
      n -= chunk;
    }
    this.pending = 0;
  }

  draw(): void {
    this.upload();
    const B = this.bucketEnd, nb = B.length, now = this.time;
    // 快速检查是否有任何存活桶
    let first = -1;
    for (let b = 0; b < nb; b++) {
      if (B[b] >= now) { first = b; break; }
    }
    if (first < 0) return;
    const gl = this.gl;
    this.prog.use().set('uTime', now).set('uView', PLAY_W, PLAY_H).set('uSun', this.sun).set('uSunCol', this.sunCol).set('uAmb', this.amb);
    gl.bindVertexArray(this.vao);
    // 合并连续活跃桶，仅绘制活跃区间
    let b = first;
    while (b < nb) {
      if (B[b] < now) { b++; continue; }
      const start = b * BUCKET + this.lo[b];
      b++;
      while (b < nb && B[b] >= now && this.hi[b - 1] === BUCKET && this.lo[b] === 0) b++;
      const count = (b - 1) * BUCKET + this.hi[b - 1] - start;
      if (start !== this.lastOffset) {
        gl.bindBuffer(gl.ARRAY_BUFFER, this.vbo);
        for (let i = 0; i < 5; i++) gl.vertexAttribPointer(i, 4, gl.FLOAT, false, STRIDE, start * STRIDE + i * 16);
        this.lastOffset = start;
      }
      gl.drawArraysInstanced(gl.TRIANGLE_STRIP, 0, 4, count);
    }
    gl.bindVertexArray(null);
  }
}

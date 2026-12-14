// 半分辨率体积烟火。球内积分，密度与受光复用同一份三维噪声。
import { PLAY_H, PLAY_W } from '../types';
import type { ExplosionPalette } from '../game/api';
import type { StormDraw } from './spell';
import { Program, Target, FS_TRI_VS, fullscreen, type GL } from './util';

const MAX_FIREBALLS = 32;
const QH = 1.95;

const VS = `#version 300 es
layout(location=0) in vec4 aA;  // x y R t0
layout(location=1) in vec4 aB;  // dur seed ink power
layout(location=2) in vec4 aC;  // steps palette - -
uniform vec2 uView;
out vec2 vQ;
flat out vec4 vA;
flat out vec4 vB;
flat out vec4 vC;
void main() {
  vec2 corner = vec2(float(gl_VertexID & 1), float(gl_VertexID >> 1)) * 2.0 - 1.0;
  vec2 p = aA.xy + corner * aA.z * ${QH.toFixed(2)};
  gl_Position = vec4(p.x / uView.x * 2.0 - 1.0, 1.0 - p.y / uView.y * 2.0, 0.0, 1.0);
  vQ = corner;
  vA = aA; vB = aB; vC = aC;
}`;

const FS = `#version 300 es
precision highp float;
precision highp sampler3D;
uniform sampler3D uNoise;
uniform float uTime;
uniform vec3 uSun;
uniform vec3 uSunCol;
uniform vec3 uAmb;
in vec2 vQ;
flat in vec4 vA;
flat in vec4 vB;
flat in vec4 vC;
out vec4 o;

vec3 heatCol(float T, float ink) {
  if (vC.y > 0.5 && vC.y < 1.5) {
    vec3 jade = mix(vec3(0.008, 0.16, 0.12), vec3(0.045, 1.2, 0.85), smoothstep(0.12, 0.8, T));
    return mix(jade, vec3(0.55, 2.0, 1.6), smoothstep(0.9, 1.4, T));
  }
  if (vC.y > 1.5) return mix(vec3(0.13, 0.008, 0.28), vec3(1.1, 0.12, 1.8), smoothstep(0.1, 0.85, T)) + vec3(1.5, 0.8, 0.13) * smoothstep(1.0, 1.6, T);
  vec3 c = vec3(0.42, 0.015, 0.003) * smoothstep(0.04, 0.25, T);
  c = mix(c, vec3(1.55, 0.16, 0.012), smoothstep(0.22, 0.62, T));
  c = mix(c, vec3(2.4, 0.79, 0.09), smoothstep(0.60, 0.94, T));
  c = mix(c, vec3(3.4, 2.45, 1.05), smoothstep(1.02, 1.36, T));
  vec3 vermilion = mix(vec3(1.3, 0.055, 0.008) * smoothstep(0.04, 0.6, T), vec3(2.4, 0.72, 0.09), smoothstep(0.72, 1.28, T));
  return mix(c, vermilion, ink * 0.30);
}

void main() {
  float age = uTime - vA.w;
  float u = age / vB.x;
  if (u < 0.0 || u >= 1.0) discard;
  float seed = vB.y, ink = vB.z;
  vec3 origin = fract(seed * vec3(7.31, 3.17, 5.53));
  // 爆心骤然扩张，外缘减速后烟气开始抬升。
  float front = 1.0 - exp(-23.0 * age);
  float smoke = smoothstep(0.075, 0.55, u);
  float lift = smoothstep(0.085, 1.0, u);
  float radius = 0.19 + 0.74 * front + 0.18 * smoke;
  vec2 drift = vec2((seed - 0.5) * 0.55, 0.61) * lift;
  vec2 p = (vec2(vQ.x, -vQ.y) * ${QH.toFixed(2)} - drift) / radius;
  p.y *= mix(1.07, 0.90, smoke);
  float r2 = dot(p, p);
  if (r2 >= 1.82) discard;
  float zh = sqrt(1.82 - r2);
  int steps = int(vC.x);
  float ds = 2.0 * zh / float(steps);
  float jitter = fract(52.9829189 * fract(dot(gl_FragCoord.xy, vec2(0.06711056, 0.00583715))));
  vec3 albedo = mix(vec3(0.175,0.138,0.113), vec3(0.094,0.092,0.091), ink);
  if (vC.y > 0.5) albedo = vC.y < 1.5 ? vec3(0.054,0.14,0.122) : vec3(0.126,0.071,0.162);
  float heat = 1.0 - smoothstep(0.022, 0.48, u);
  float erosion = 0.31 * smoothstep(0.23, 0.96, u);
  vec3 sum = vec3(0.0);
  float trans = 1.0;
  // 边缘的灰烬先冷却。让浓烟沿纵深成团，光从烟团间的缝隙穿出。
  vec3 q0 = origin + vec3(0.0,-u * 0.43,age * 0.14);
  vec2 eddy = texture(uNoise, q0 + vec3(p * 0.63,0.12)).rg - 0.5;
  vec2 curls = texture(uNoise, q0 + vec3(p * 2.31 + eddy * 0.46,0.14)).rg - 0.5;
  float ash = dot(eddy, vec2(1.76,1.2)) + dot(curls, vec2(0.82,0.53));
  float crust = smoothstep(-0.13,0.46,ash + r2 * 0.43 - 0.21) * front;

  for (int i = 0; i < 20; ++i) {
    if (i >= steps) break;
    vec3 w = vec3(p, zh - (float(i) + jitter) * ds);
    vec3 q = q0 + w * 0.52;
    vec2 billow = texture(uNoise, q).rg - 0.5;
    vec2 folds = texture(uNoise, q * 3.83 + billow.r * 0.26 - vec3(0.0, u, 0.0)).rg - 0.5;
    float d = length(w);
    float shape = 0.82 - d + ash * 0.28 + dot(billow,vec2(0.83,0.51)) + dot(folds,vec2(0.43,0.2));
    float rho = smoothstep(-0.045,0.17,shape - erosion) * (0.74 + billow.g * 0.44);
    if (rho < 0.004) continue;
    float a = 1.0 - exp(-rho * ds * (4.0 + 3.8 * crust));
    float shadow = texture(uNoise, q + uSun * 0.115).r - 0.5;
    float sun = clamp(0.26 + dot(w,uSun) * 0.58 + (billow.r-shadow) * 2.5,0.0,1.0);
    vec3 soot = albedo * (uAmb * 0.43 + uSunCol * sun * sun * 1.84);
    float temperature = heat * max(0.0, 2.0 - d * 1.97 - billow.g * 1.38 + folds.r * 1.39
      + 0.76 * (1.0-front) - 0.34 * smoke - 1.74 * crust);
    vec3 flame = heatCol(temperature, ink) * vB.w * smoothstep(0.01,0.18,temperature);
    sum += trans * a * (soot + flame);
    trans *= 1.0 - a;
    if (trans < 0.025) break;
  }
  float fade = (1.0 - smoothstep(0.32, 0.99, u)) * (1.0 - 0.27 * smoke);
  o = vec4(sum, 1.0 - trans) * fade;
}`;

const COMP = `#version 300 es
precision highp float;
uniform sampler2D uTex;
in vec2 vUv;
out vec4 o;
void main() { o = texture(uTex, vUv); }`;

// 八卦阵的雷云与爆烟共用体噪声和半分辨率缓冲。云环随阵眼收卷，亮边追随亮起的卦位。
const STORM = `#version 300 es
precision highp float;
precision highp sampler3D;
uniform sampler3D uNoise;
uniform vec4 uCloud;
uniform vec3 uSpin;
in vec2 vUv;
out vec4 o;
void main(){
  vec2 p=(vec2(vUv.x,1.-vUv.y)*vec2(${PLAY_W.toFixed(1)},${PLAY_H.toFixed(1)})-uCloud.xy)/uCloud.z;
  float d=length(p);
  if(d<.42||d>1.68){o=vec4(0);return;}
  float t=uSpin.x, phi=1.36*d-.95*t;
  vec2 q=mat2(cos(phi),sin(phi),-sin(phi),cos(phi))*p;
  vec2 a=texture(uNoise,vec3(.53*q,.26*t)).rg;
  vec2 b=texture(uNoise,vec3(q*.94+.43*a,.47*t+.4)).rg;
  vec2 c=texture(uNoise,vec3(q*3.8-.34*b,.63*t)).rg;
  float f=dot(a,vec2(.39,.16))+dot(b,vec2(.19,.135))+dot(c,vec2(.083,.042));
  float density=f-.35-1.26*pow(abs(d-1.03+.2*(b.y-.5)),2.);
  float vapor=smoothstep(-.15,.32,density);
  float rim=exp(-110.*pow(abs(density-.062),2.));
  float light=dot(p/d,vec2(cos(uSpin.y),sin(uSpin.y)));
  float flash=uSpin.z*(.32+.95*smoothstep(.25,1.,light));
  vec3 color=mix(vec3(.008,.0015,.022),vec3(.071,.024,.158),.42+f*.47);
  color+=vec3(.13,.068,.222)*rim*(.81+c.g);
  color+=vec3(.46,.203,1.08)*flash*(rim*.72+c.x*.33);
  color+=vec3(.76,.48,.23)*pow(rim,3.)*smoothstep(.59,.83,c.y)*(.45+flash);
  float alpha=vapor*.89*uCloud.w*smoothstep(.42,.75,d)*(1.-smoothstep(1.38,1.68,d));
  o=vec4(color*alpha,alpha);
}`;

interface Ball { x: number; y: number; R: number; t0: number; dur: number; seed: number; ink: number; power: number; steps: number; palette: number }

/** 预打包 48³ RG8 可平铺 3D 噪声（R=宽频，G=2× 卷云频，单次采样抵两次，启动快 2.4×）。 */
function makeNoise(gl: GL): WebGLTexture {
  const S = 48;
  const cells = [4, 8, 16];
  const lat: Float32Array[] = [];
  let s = 12345;
  const rnd = () => { s = (Math.imul(s, 1664525) + 1013904223) >>> 0; return s / 4294967296; };
  for (const c of cells) { const a = new Float32Array(c * c * c); for (let i = 0; i < a.length; i++) a[i] = rnd(); lat.push(a); }
  const W = [0.56, 0.3, 0.14];
  const f = new Float32Array(S * S * S);
  let mn = 1e9, mx = -1e9;
  const sm = (t: number) => t * t * (3 - 2 * t);
  for (let z = 0; z < S; z++) for (let y = 0; y < S; y++) for (let x = 0; x < S; x++) {
    let v = 0;
    for (let o = 0; o < 3; o++) {
      const c = cells[o], a = lat[o];
      const fx = (x / S) * c, fy = (y / S) * c, fz = (z / S) * c;
      const x0 = Math.floor(fx), y0 = Math.floor(fy), z0 = Math.floor(fz);
      const tx = sm(fx - x0), ty = sm(fy - y0), tz = sm(fz - z0);
      const x1 = (x0 + 1) % c, y1 = (y0 + 1) % c, z1 = (z0 + 1) % c;
      const g = (i: number, j: number, k: number) => a[(k * c + j) * c + i];
      const l = (a0: number, a1: number, t: number) => a0 + (a1 - a0) * t;
      const v0 = l(l(g(x0, y0, z0), g(x1, y0, z0), tx), l(g(x0, y1, z0), g(x1, y1, z0), tx), ty);
      const v1 = l(l(g(x0, y0, z1), g(x1, y0, z1), tx), l(g(x0, y1, z1), g(x1, y1, z1), tx), ty);
      v += W[o] * l(v0, v1, tz);
    }
    const i = (z * S + y) * S + x;
    f[i] = v;
    if (v < mn) mn = v;
    if (v > mx) mx = v;
  }
  const inv = 255 / (mx - mn || 1);
  const u8 = new Uint8Array(S * S * S * 2);
  for (let z = 0; z < S; z++) for (let y = 0; y < S; y++) for (let x = 0; x < S; x++) {
    const i = (z * S + y) * S + x;
    // G 通道存 2 倍频偏置采样
    const x2 = (x * 2 + 10) % S, y2 = (y * 2 + 5) % S, z2 = (z * 2 + 25) % S;
    const i2 = (z2 * S + y2) * S + x2;
    u8[i * 2] = Math.round((f[i] - mn) * inv);
    u8[i * 2 + 1] = Math.round((f[i2] - mn) * inv);
  }
  const t = gl.createTexture()!;
  gl.bindTexture(gl.TEXTURE_3D, t);
  gl.pixelStorei(gl.UNPACK_ALIGNMENT, 1);
  gl.texImage3D(gl.TEXTURE_3D, 0, gl.RG8, S, S, S, 0, gl.RG, gl.UNSIGNED_BYTE, u8);
  gl.pixelStorei(gl.UNPACK_ALIGNMENT, 4);
  gl.texParameteri(gl.TEXTURE_3D, gl.TEXTURE_MIN_FILTER, gl.LINEAR);
  gl.texParameteri(gl.TEXTURE_3D, gl.TEXTURE_MAG_FILTER, gl.LINEAR);
  gl.texParameteri(gl.TEXTURE_3D, gl.TEXTURE_WRAP_S, gl.REPEAT);
  gl.texParameteri(gl.TEXTURE_3D, gl.TEXTURE_WRAP_T, gl.REPEAT);
  gl.texParameteri(gl.TEXTURE_3D, gl.TEXTURE_WRAP_R, gl.REPEAT);
  return t;
}

export class FireballSystem {
  private prog: Program;
  private storm: Program;
  private comp: Program;
  private vao: WebGLVertexArrayObject;
  private vbo: WebGLBuffer;
  private noise: WebGLTexture;
  private target: Target;
  private balls: Ball[] = [];
  private data = new Float32Array(MAX_FIREBALLS * 12);
  sun: [number, number, number] = [-0.78, 0.12, 0.48];
  sunCol: [number, number, number] = [1.0, 0.98, 0.92];
  amb: [number, number, number] = [0.62, 0.64, 0.68];
  quality = 1;
  /** 0.5× 分辨率双线性上采样，面积降 4× 且火烟柔和无锯齿。 */
  scale = 0.5;

  constructor(readonly gl: GL) {
    this.prog = new Program(gl, VS, FS);
    this.storm = new Program(gl, FS_TRI_VS, STORM);
    this.comp = new Program(gl, FS_TRI_VS, COMP);
    this.noise = makeNoise(gl);
    this.target = new Target(gl, 8, 8, 'rgba16f');
    this.vao = gl.createVertexArray()!;
    this.vbo = gl.createBuffer()!;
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

  resize(playW: number, playH: number): void {
    this.target.resize(Math.max(16, playW * this.scale), Math.max(16, playH * this.scale));
  }

  spawn(time: number, x: number, y: number, R: number, dur: number, seed: number, ink = 0, power = 1, palette: ExplosionPalette = 'fire'): void {
    if (this.balls.length >= MAX_FIREBALLS) this.balls.shift();
    const steps = Math.max(8, Math.min(20, Math.round((9 + R * .075) * this.quality)));
    this.balls.push({ x, y, R, t0: time, dur, seed, ink, power, steps, palette: palette === 'cyan' ? 1 : palette === 'violet' ? 2 : 0 });
  }

  clear(): void { this.balls.length = 0; }

  forEachGlow(time: number, fn: (x: number, y: number, radius: number, r: number, g: number, b: number) => void): void {
    const B = this.balls;
    for (let i = 0; i < B.length; i++) {
      const b = B[i];
      const u = (time - b.t0) / b.dur;
      if (u < 0 || u >= 1) continue;
      if (u >= .56) continue;
      const h = Math.exp(-u * 5.8) * b.power;
      const rad = b.R * (0.9 + 0.8 * Math.min(1, u * 3));
      if (b.palette === 1) fn(b.x, b.y, rad, 0.12 * h, 1.0 * h, 0.72 * h);
      else if (b.palette === 2) fn(b.x, b.y, rad, 0.7 * h, 0.16 * h, 1.1 * h);
      else if (b.ink) fn(b.x, b.y, rad, 0.7 * h, 0.112 * h, 0.028 * h);
      else fn(b.x, b.y, rad, 2.2 * h, 0.9 * h, 0.22 * h);
    }
  }

  draw(time: number, scene: Target, sky:StormDraw|null): void {
    const B = this.balls;
    let w = 0;
    for (let i = 0; i < B.length; i++) {
      const b = B[i], dt = time - b.t0;
      if (dt < b.dur && dt > -0.5) B[w++] = b;
    }
    B.length = w;
    if (!w && !sky) return;
    const D = this.data;
    let n = 0;
    for (let i = 0; i < w; i++) {
      const b = B[i];
      if (time < b.t0) continue;
      const o = n++ * 12;
      D[o] = b.x; D[o + 1] = b.y; D[o + 2] = b.R; D[o + 3] = b.t0;
      D[o + 4] = b.dur; D[o + 5] = b.seed; D[o + 6] = b.ink; D[o + 7] = b.power;
      D[o + 8] = w > 10 ? 8 : b.steps; D[o + 9] = b.palette; D[o + 10] = 0; D[o + 11] = 0;
    }
    if (!n && !sky) return;
    const gl = this.gl;
    this.target.bind([0, 0, 0, 0]);
    gl.enable(gl.BLEND);
    gl.blendFunc(gl.ONE, gl.ONE_MINUS_SRC_ALPHA);
    if (sky) {
      this.storm.use().tex('uNoise',this.noise,gl.TEXTURE_3D)
        .set('uCloud',sky.x,sky.y,sky.r,sky.alpha).set('uSpin',sky.age,sky.angle,sky.flash);
      fullscreen(gl);
    }
    if (n) {
      gl.bindBuffer(gl.ARRAY_BUFFER, this.vbo);
      gl.bufferSubData(gl.ARRAY_BUFFER, 0, D, 0, n * 12);
      this.prog.use().set('uView', PLAY_W, PLAY_H).set('uTime', time).set('uSun', this.sun).set('uSunCol', this.sunCol).set('uAmb', this.amb).tex('uNoise', this.noise, gl.TEXTURE_3D);
      gl.bindVertexArray(this.vao);
      gl.drawArraysInstanced(gl.TRIANGLE_STRIP, 0, 4, n);
      gl.bindVertexArray(null);
    }
    scene.bind();
    this.comp.use().tex('uTex', this.target.tex);
    fullscreen(gl);
  }
}

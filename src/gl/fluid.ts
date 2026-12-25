// 全屏 GPU 墨流体。墨与光独立休眠，同时活跃时共用一次注入和一次平流。
import { PLAY_H, PLAY_W } from '../types';
import { DoubleTarget, FS_TRI_VS, Program, Target, fullscreen, type GL } from './util';

const HEAD = `#version 300 es
precision highp float;
in vec2 vUv;
layout(location=0) out vec4 o;
`;

const advect = (dual = false) => HEAD + (dual ? '#define DUAL_DYE\nlayout(location=1) out vec4 glow;\n' : '') + `
uniform sampler2D uVel;
uniform sampler2D uSrc;
#ifdef DUAL_DYE
uniform sampler2D uGlow;
uniform float uGlowDecay;
#endif
uniform vec2 uWorld;
uniform vec2 uDrift;
uniform float uDt;
uniform float uDecay;
uniform float uClampA;
void main() {
  vec2 vel = texture(uVel, vUv).xy + uDrift;
  vec2 c = vUv - uDt * vel / uWorld;
  vec4 v = texture(uSrc, c) * uDecay;
  if (uClampA > 0.5 && v.a > 1.0) v /= v.a;
  o = v;
#ifdef DUAL_DYE
  glow = texture(uGlow, c) * uGlowDecay;
#endif
}`;

const CURL = HEAD + `
uniform sampler2D uVel;
uniform vec2 uTexel;
void main() {
  float L = texture(uVel, vUv - vec2(uTexel.x, 0.0)).y;
  float R = texture(uVel, vUv + vec2(uTexel.x, 0.0)).y;
  float T = texture(uVel, vUv + vec2(0.0, uTexel.y)).x;
  float B = texture(uVel, vUv - vec2(0.0, uTexel.y)).x;
  o = vec4(0.5 * (R - L - T + B), 0.0, 0.0, 1.0);
}`;

const VORT = HEAD + `
uniform sampler2D uVel;
uniform sampler2D uCurl;
uniform vec2 uTexel;
uniform float uCurlK;
uniform float uDt;
void main() {
  float L = texture(uCurl, vUv - vec2(uTexel.x, 0.0)).x;
  float R = texture(uCurl, vUv + vec2(uTexel.x, 0.0)).x;
  float T = texture(uCurl, vUv + vec2(0.0, uTexel.y)).x;
  float B = texture(uCurl, vUv - vec2(0.0, uTexel.y)).x;
  float C = texture(uCurl, vUv).x;
  vec2 f = 0.5 * vec2(abs(T) - abs(B), abs(R) - abs(L));
  f /= length(f) + 1e-4;
  f *= uCurlK * C;
  f.y = -f.y;
  vec2 v = texture(uVel, vUv).xy + f * uDt;
  o = vec4(clamp(v, -3000.0, 3000.0), 0.0, 1.0);
}`;

const DIV = HEAD + `
uniform sampler2D uVel;
uniform vec2 uTexel;
void main() {
  float L = texture(uVel, vUv - vec2(uTexel.x, 0.0)).x;
  float R = texture(uVel, vUv + vec2(uTexel.x, 0.0)).x;
  float T = texture(uVel, vUv + vec2(0.0, uTexel.y)).y;
  float B = texture(uVel, vUv - vec2(0.0, uTexel.y)).y;
  o = vec4(0.5 * (R - L + T - B), 0.0, 0.0, 1.0);
}`;

const PRESSURE = HEAD + `
uniform sampler2D uP;
uniform sampler2D uDiv;
uniform vec2 uTexel;
void main() {
  float L = texture(uP, vUv - vec2(uTexel.x, 0.0)).x;
  float R = texture(uP, vUv + vec2(uTexel.x, 0.0)).x;
  float T = texture(uP, vUv + vec2(0.0, uTexel.y)).x;
  float B = texture(uP, vUv - vec2(0.0, uTexel.y)).x;
  float d = texture(uDiv, vUv).x;
  o = vec4((L + R + B + T - d) * 0.25, 0.0, 0.0, 1.0);
}`;

const SCALE = HEAD + `
uniform sampler2D uSrc;
uniform float uK;
void main() { o = texture(uSrc, vUv) * uK; }`;

const GRADSUB = HEAD + `
uniform sampler2D uP;
uniform sampler2D uVel;
uniform vec2 uTexel;
uniform float uDamp;
void main() {
  float L = texture(uP, vUv - vec2(uTexel.x, 0.0)).x;
  float R = texture(uP, vUv + vec2(uTexel.x, 0.0)).x;
  float T = texture(uP, vUv + vec2(0.0, uTexel.y)).x;
  float B = texture(uP, vUv - vec2(0.0, uTexel.y)).x;
  vec2 v = texture(uVel, vUv).xy - 0.5 * vec2(R - L, T - B);
  o = vec4(v * uDamp, 0.0, 1.0);
}`;

const SPLAT_VS = `#version 300 es
layout(location=0) in vec4 aA; // x y (uv), radius(单位), mode
layout(location=1) in vec4 aB; // vx vy (单位/秒, y 向上), -, -
layout(location=2) in vec4 aC; // 墨 rgba（预乘）
layout(location=3) in vec4 aD; // 光 rgb, -
uniform vec2 uWorld;
out vec2 vD;
flat out vec4 vB;
flat out vec4 vC;
flat out vec4 vDd;
flat out float vR;
flat out float vMode;
void main() {
  vec2 corner = vec2(float(gl_VertexID & 1), float(gl_VertexID >> 1)) * 2.0 - 1.0;
  float ext = aA.z * 2.6;
  vec2 uv = aA.xy + corner * ext / uWorld;
  gl_Position = vec4(uv * 2.0 - 1.0, 0.0, 1.0);
  vD = corner * ext;
  vB = aB; vC = aC; vDd = aD; vR = aA.z; vMode = aA.w;
}`;

const SPLAT_FS = `#version 300 es
precision highp float;
in vec2 vD;
flat in vec4 vB;
flat in vec4 vC;
flat in vec4 vDd;
flat in float vR;
flat in float vMode;
uniform int uTarget; // 0 速度 1 墨 2 光 3 墨和光
layout(location=0) out vec4 o;
layout(location=1) out vec4 glow;
void main() {
  float g = exp(-dot(vD, vD) / (vR * vR));
  if (g < 0.003) discard;
  if (uTarget == 0) {
    vec2 v = vMode > 0.5 ? normalize(vD + 1e-4) * vB.x : vB.xy;
    o = vec4(v * g, 0.0, 0.0);
  } else if (uTarget == 2) {
    o = vec4(vDd.rgb * g, 0.0);
  } else {
    o = vC * g;
    if (uTarget == 3) glow = vec4(vDd.rgb * g, 0.0);
  }
}`;

const COMPOSITE = HEAD + `
uniform sampler2D uInk;
uniform sampler2D uGlow;
uniform vec2 uTexel;
uniform float uOpacity;
uniform float uGlowMul;
float h(vec2 p) { vec3 p3 = fract(vec3(p.xyx) * 0.1031); p3 += dot(p3, p3.yzx + 33.33); return fract((p3.x + p3.y) * p3.z); }
void main() {
  vec4 ink = texture(uInk, vUv);
  float a = ink.a;
  vec3 glow = texture(uGlow, vUv).rgb * uGlowMul;
  if (a < 0.002) {
    if (max(glow.r, max(glow.g, glow.b)) < 0.002) discard;
    o = vec4(glow, 0.0);
    return;
  }
  vec2 t = uTexel * 1.5;
  float gx = texture(uInk, vUv + vec2(t.x, 0.0)).a - texture(uInk, vUv - vec2(t.x, 0.0)).a;
  float gy = texture(uInk, vUv + vec2(0.0, t.y)).a - texture(uInk, vUv - vec2(0.0, t.y)).a;
  float edge = clamp(length(vec2(gx, gy)) * 4.0, 0.0, 1.0);
  float grain = h(floor(vUv / uTexel * 2.0)) * 0.25 + 0.875;
  float A = clamp((a * 0.85 + edge * 0.45 * smoothstep(0.02, 0.2, a)) * grain * uOpacity, 0.0, 0.9);
  vec3 pig = ink.rgb / max(a, 1e-3);
  o = vec4(pig * A + glow, A);
}`;

const FLOATS = 16;

export interface Splat {
  x: number; y: number;
  r: number;
  vx?: number; vy?: number;
  radial?: boolean;
  ink?: [number, number, number, number];
  glow?: [number, number, number];
}

export class Fluid {
  private vel: DoubleTarget;
  private pres: DoubleTarget;
  private div: Target;
  private curl: Target;
  ink: DoubleTarget;
  glow: DoubleTarget;
  private pAdvect: Program;
  private pDyes: Program;
  private dyePairs: { ink: Target; glow: Target; fbo: WebGLFramebuffer }[] = [];
  private pCurl: Program;
  private pVort: Program;
  private pDiv: Program;
  private pPres: Program;
  private pScale: Program;
  private pGrad: Program;
  private pSplat: Program;
  private pComp: Program;
  private splatVao: WebGLVertexArrayObject;
  private splatVbo: WebGLBuffer;
  private splats = new Float32Array(4096 * FLOATS);
  private nSplats = 0;
  private hasVelSplat = false;
  private hasInkSplat = false;
  private hasGlowSplat = false;
  /** 活跃度追踪：能量归零后自动休眠跳过全部 Pass。 */
  private velEnergy = 0;
  private inkEnergy = 0;
  private glowEnergy = 0;
  simW = 0; simH = 0; dyeW = 0; dyeH = 0;
  curlK = 18;
  iterations = 14;
  drift = 40;
  inkDecay = 0.3;
  glowDecay = 2.2;
  velDamp = 0.6;
  opacity = 1;

  private grid(quality: 'high' | 'ultra'): void {
    const [sw, dw] = quality === 'ultra' ? [192, 675] : [128, 450];
    this.iterations = quality === 'ultra' ? 14 : 10;
    this.simW = sw; this.simH = Math.round(sw * 4 / 3);
    this.dyeW = dw; this.dyeH = Math.round(dw * 4 / 3);
  }

  constructor(readonly gl: GL, quality: 'high' | 'ultra') {
    this.grid(quality);
    const L = gl.LINEAR;
    this.vel = new DoubleTarget(gl, this.simW, this.simH, 'rg16f', L);
    this.pres = new DoubleTarget(gl, this.simW, this.simH, 'r16f', gl.NEAREST);
    this.div = new Target(gl, this.simW, this.simH, 'r16f', gl.NEAREST);
    this.curl = new Target(gl, this.simW, this.simH, 'r16f', gl.NEAREST);
    this.ink = new DoubleTarget(gl, this.dyeW, this.dyeH, 'rgba16f', L);
    this.glow = new DoubleTarget(gl, this.dyeW, this.dyeH, 'rgba16f', L);
    for (const t of [this.vel, this.pres, this.ink, this.glow]) { t.read.bind([0, 0, 0, 0]); t.write.bind([0, 0, 0, 0]); }
    this.pAdvect = new Program(gl, FS_TRI_VS, advect());
    this.pDyes = new Program(gl, FS_TRI_VS, advect(true));
    this.pCurl = new Program(gl, FS_TRI_VS, CURL);
    this.pVort = new Program(gl, FS_TRI_VS, VORT);
    this.pDiv = new Program(gl, FS_TRI_VS, DIV);
    this.pPres = new Program(gl, FS_TRI_VS, PRESSURE);
    this.pScale = new Program(gl, FS_TRI_VS, SCALE);
    this.pGrad = new Program(gl, FS_TRI_VS, GRADSUB);
    this.pSplat = new Program(gl, SPLAT_VS, SPLAT_FS);
    this.pComp = new Program(gl, FS_TRI_VS, COMPOSITE);
    this.splatVao = gl.createVertexArray()!;
    this.splatVbo = gl.createBuffer()!;
    gl.bindVertexArray(this.splatVao);
    gl.bindBuffer(gl.ARRAY_BUFFER, this.splatVbo);
    gl.bufferData(gl.ARRAY_BUFFER, this.splats.byteLength, gl.DYNAMIC_DRAW);
    for (let i = 0; i < 4; i++) {
      gl.enableVertexAttribArray(i);
      gl.vertexAttribPointer(i, 4, gl.FLOAT, false, FLOATS * 4, i * 16);
      gl.vertexAttribDivisor(i, 1);
    }
    gl.bindVertexArray(null);
    gl.bindFramebuffer(gl.FRAMEBUFFER, null);
  }

  setQuality(quality: 'high' | 'ultra'): void {
    const gl = this.gl;
    this.grid(quality);
    if (this.simW === this.vel.read.w) return;
    // 暂停中改档也保留当前墨迹。先用空闲的一侧接收缩放结果，再调整另一侧。
    const resize = (t: DoubleTarget, w: number, h: number) => {
      t.write.resize(w, h);
      gl.bindFramebuffer(gl.READ_FRAMEBUFFER, t.read.fbo);
      gl.bindFramebuffer(gl.DRAW_FRAMEBUFFER, t.write.fbo);
      gl.blitFramebuffer(0, 0, t.read.w, t.read.h, 0, 0, w, h, gl.COLOR_BUFFER_BIT, t.read.filter);
      t.swap();
      t.write.resize(w, h);
    };
    resize(this.vel, this.simW, this.simH);
    resize(this.pres, this.simW, this.simH);
    this.div.resize(this.simW, this.simH);
    this.curl.resize(this.simW, this.simH);
    resize(this.ink, this.dyeW, this.dyeH);
    resize(this.glow, this.dyeW, this.dyeH);
  }

  splat(s: Splat): void {
    if (this.nSplats >= 4096) return;
    const o = this.nSplats++ * FLOATS, D = this.splats;
    D[o] = s.x / PLAY_W; D[o + 1] = 1 - s.y / PLAY_H; D[o + 2] = s.r; D[o + 3] = s.radial ? 1 : 0;
    const vx = s.vx ?? 0, vy = s.radial ? 0 : -(s.vy ?? 0);
    D[o + 4] = vx; D[o + 5] = vy; D[o + 6] = 0; D[o + 7] = 0;
    if (vx !== 0 || vy !== 0) { this.hasVelSplat = true; this.velEnergy = 1; }
    if (s.ink) {
      const a = s.ink[3];
      D[o + 8] = s.ink[0] * a; D[o + 9] = s.ink[1] * a; D[o + 10] = s.ink[2] * a; D[o + 11] = a;
      if (a > 0) { this.hasInkSplat = true; this.inkEnergy = 1; }
    } else {
      D[o + 8] = D[o + 9] = D[o + 10] = D[o + 11] = 0;
    }
    if (s.glow) {
      D[o + 12] = s.glow[0]; D[o + 13] = s.glow[1]; D[o + 14] = s.glow[2]; D[o + 15] = 0;
      if (s.glow[0] > 0 || s.glow[1] > 0 || s.glow[2] > 0) { this.hasGlowSplat = true; this.glowEnergy = 1; }
    } else {
      D[o + 12] = D[o + 13] = D[o + 14] = D[o + 15] = 0;
    }
  }

  clear(): void {
    for (const t of [this.vel, this.pres, this.ink, this.glow]) { t.read.bind([0, 0, 0, 0]); t.write.bind([0, 0, 0, 0]); }
    this.nSplats = 0;
    this.hasVelSplat = this.hasInkSplat = this.hasGlowSplat = false;
    this.velEnergy = this.inkEnergy = this.glowEnergy = 0;
  }

  // 两对纹理可独立交换，最多四种配对。只复用原纹理，切换分辨率后附件仍然有效。
  private bindDyes(ink: Target, glow: Target): void {
    const gl = this.gl;
    gl.viewport(0, 0, ink.w, ink.h);
    for (const pair of this.dyePairs) {
      if (pair.ink === ink && pair.glow === glow) {
        gl.bindFramebuffer(gl.FRAMEBUFFER, pair.fbo);
        return;
      }
    }
    const fbo = gl.createFramebuffer()!;
    gl.bindFramebuffer(gl.FRAMEBUFFER, fbo);
    gl.framebufferTexture2D(gl.FRAMEBUFFER, gl.COLOR_ATTACHMENT0, gl.TEXTURE_2D, ink.tex, 0);
    gl.framebufferTexture2D(gl.FRAMEBUFFER, gl.COLOR_ATTACHMENT1, gl.TEXTURE_2D, glow.tex, 0);
    gl.drawBuffers([gl.COLOR_ATTACHMENT0, gl.COLOR_ATTACHMENT1]);
    this.dyePairs.push({ ink, glow, fbo });
  }

  step(dt: number): void {
    if (dt <= 0) return;
    if (!this.nSplats && this.velEnergy <= 0.002 && this.inkEnergy <= 0.002 && this.glowEnergy <= 0.002) return;
    const gl = this.gl;
    gl.disable(gl.BLEND);
    const tx = 1 / this.simW, ty = 1 / this.simH;
    // 注入（只对实际有数据的目标执行）
    if (this.nSplats) {
      gl.bindBuffer(gl.ARRAY_BUFFER, this.splatVbo);
      gl.bufferSubData(gl.ARRAY_BUFFER, 0, this.splats, 0, this.nSplats * FLOATS);
      gl.enable(gl.BLEND);
      gl.blendFunc(gl.ONE, gl.ONE);
      this.pSplat.use().set('uWorld', PLAY_W, PLAY_H);
      gl.bindVertexArray(this.splatVao);
      if (this.hasVelSplat) {
        this.vel.read.bind();
        this.pSplat.set('uTarget', 0);
        gl.drawArraysInstanced(gl.TRIANGLE_STRIP, 0, 4, this.nSplats);
      }
      if (this.hasInkSplat || this.hasGlowSplat) {
        const both = this.hasInkSplat && this.hasGlowSplat;
        if (both) this.bindDyes(this.ink.read, this.glow.read);
        else (this.hasInkSplat ? this.ink : this.glow).read.bind();
        this.pSplat.set('uTarget', both ? 3 : this.hasInkSplat ? 1 : 2);
        gl.drawArraysInstanced(gl.TRIANGLE_STRIP, 0, 4, this.nSplats);
      }
      gl.bindVertexArray(null);
      gl.disable(gl.BLEND);
      this.nSplats = 0;
      this.hasVelSplat = this.hasInkSplat = this.hasGlowSplat = false;
    }
    // 速度场求解（仅在有速度能量时运行）
    if (this.velEnergy > 0.002) {
      this.pCurl.use().set('uTexel', tx, ty).tex('uVel', this.vel.read.tex);
      this.curl.bind(); fullscreen(gl);

      this.pVort.use().set('uTexel', tx, ty).set('uCurlK', this.curlK).set('uDt', dt).tex('uVel', this.vel.read.tex).tex('uCurl', this.curl.tex);
      this.vel.write.bind(); fullscreen(gl);
      this.vel.swap();

      this.pDiv.use().set('uTexel', tx, ty).tex('uVel', this.vel.read.tex);
      this.div.bind(); fullscreen(gl);

      this.pScale.use().set('uK', 0.8).tex('uSrc', this.pres.read.tex);
      this.pres.write.bind(); fullscreen(gl);
      this.pres.swap();

      this.pPres.use().set('uTexel', tx, ty).tex('uDiv', this.div.tex);
      for (let i = 0; i < this.iterations; i++) {
        if (i === 0) {
          this.pPres.tex('uP', this.pres.read.tex);
          this.pres.write.bind(); fullscreen(gl);
        } else {
          // 循环内纹理单元仍指向 uP，空 VAO 和等尺寸视口不变。只交换读纹理与写目标。
          gl.bindTexture(gl.TEXTURE_2D, this.pres.read.tex);
          gl.bindFramebuffer(gl.FRAMEBUFFER, this.pres.write.fbo);
          gl.drawArrays(gl.TRIANGLES, 0, 3);
        }
        this.pres.swap();
      }

      const damp = Math.exp(-this.velDamp * dt);
      this.pGrad.use().set('uTexel', tx, ty).set('uDamp', damp).tex('uP', this.pres.read.tex).tex('uVel', this.vel.read.tex);
      this.vel.write.bind(); fullscreen(gl);
      this.vel.swap();

      this.pAdvect.use().set('uWorld', PLAY_W, PLAY_H).set('uDt', dt).set('uDrift', 0, 0).set('uDecay', 1).set('uClampA', 0)
        .tex('uVel', this.vel.read.tex).tex('uSrc', this.vel.read.tex);
      this.vel.write.bind(); fullscreen(gl);
      this.vel.swap();
      this.velEnergy *= damp;
      if (this.velEnergy <= 0.002) this.velEnergy = 0;
    }
    // 两者共用同一速度和回溯位置，仍分别衰减；只有墨的 alpha 需要归一化。
    const ink = this.inkEnergy > 0.002, glow = this.glowEnergy > 0.002;
    if (ink || glow) {
      const dInk = ink ? Math.exp(-this.inkDecay * dt) : 1;
      const dGlow = glow ? Math.exp(-this.glowDecay * dt) : 1;
      const primary = ink ? this.ink : this.glow;
      const p = ink && glow ? this.pDyes : this.pAdvect;
      p.use().set('uWorld', PLAY_W, PLAY_H).set('uDt', dt).set('uDrift', 0, -this.drift).tex('uVel', this.vel.read.tex)
        .set('uDecay', ink ? dInk : dGlow).set('uClampA', ink ? 1 : 0).tex('uSrc', primary.read.tex);
      if (ink && glow) {
        p.set('uGlowDecay', dGlow).tex('uGlow', this.glow.read.tex);
        this.bindDyes(this.ink.write, this.glow.write);
      } else primary.write.bind();
      fullscreen(gl);
      if (ink) {
        this.ink.swap();
        this.inkEnergy *= dInk;
        if (this.inkEnergy <= 0.002) { this.inkEnergy = 0; this.ink.read.bind([0, 0, 0, 0]); }
      }
      if (glow) {
        this.glow.swap();
        this.glowEnergy *= dGlow;
        if (this.glowEnergy <= 0.002) { this.glowEnergy = 0; this.glow.read.bind([0, 0, 0, 0]); }
      }
    }
  }

  /** 把墨与光合成进当前绑定的目标；无墨无光时直接跳过全屏合成。 */
  composite(_time: number, glowMul = 1): void {
    if (this.inkEnergy <= 0.002 && this.glowEnergy <= 0.002) return;
    this.pComp.use()
      .set('uTexel', 1 / this.dyeW, 1 / this.dyeH)
      .set('uOpacity', this.opacity)
      .set('uGlowMul', glowMul)
      .tex('uInk', this.ink.read.tex)
      .tex('uGlow', this.glow.read.tex);
    fullscreen(this.gl);
  }
}

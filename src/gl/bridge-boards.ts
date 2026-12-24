// 桥板、梁和坠落的残木。每块都是有厚度的木头实例，带深度和多重采样单独画一遍，再合到河景上。
import { NOISE_GLSL, LIGHT_GLSL, type SceneLight } from './scene-light';
import { Program, type GL } from './util';

// 只覆盖断口上下这一片，按屏幕像素开缓冲。
const X0 = 170, Y0 = 600, W = 560, H = 420;

const VS = `#version 300 es
layout(location=0) in vec4 aPos;  // 中心、透明度
layout(location=1) in vec4 aX;    // 横轴、长
layout(location=2) in vec4 aY;    // 竖轴、厚
layout(location=3) in vec4 aMat;  // 宽、种子、余热、墨湿
layout(location=4) in float aKind;
uniform vec4 uBox;
out vec3 vL, vN, vW;
flat out vec3 vSize;
flat out vec4 vMat;
flat out vec2 vInfo;
flat out int vFace;
const vec3 C[8] = vec3[8](vec3(-1,-1,-1),vec3(1,-1,-1),vec3(1,1,-1),vec3(-1,1,-1),vec3(-1,-1,1),vec3(1,-1,1),vec3(1,1,1),vec3(-1,1,1));
const int I[36] = int[36](0,1,2,0,2,3, 4,6,5,4,7,6, 0,4,5,0,5,1, 3,2,6,3,6,7, 0,3,7,0,7,4, 1,5,6,1,6,2);
const vec3 N[6] = vec3[6](vec3(0,0,-1),vec3(0,0,1),vec3(0,-1,0),vec3(0,1,0),vec3(-1,0,0),vec3(1,0,0));
void main() {
  vec3 size = vec3(aX.w, aY.w, aMat.x) * .5;
  vec3 z = cross(aX.xyz, aY.xyz);
  mat3 m = mat3(aX.xyz, aY.xyz, z);
  vL = C[I[gl_VertexID]] * size;
  vN = m * N[gl_VertexID / 6];
  vec3 p = aPos.xyz + m * vL;
  vW = p;
  // 略微俯视：越靠外的一侧越低，两头朝桥心收一点。
  vec2 s = vec2(450. + (p.x - 450.) * (1. + (p.z - 23.) * .0009), p.y + p.z * .45);
  gl_Position = vec4((s.x - uBox.x) / uBox.z * 2. - 1., 1. - (s.y - uBox.y) / uBox.w * 2., -(p.z * .9 - p.y * .45) / 900., 1.);
  vSize = size; vMat = aMat; vInfo = vec2(aPos.w, aKind);
  vFace = gl_VertexID / 12;
}`;

const FS = `#version 300 es
precision highp float;
in vec3 vL, vN, vW;
flat in vec3 vSize;
flat in vec4 vMat;
flat in vec2 vInfo;
flat in int vFace; // 0 朝外的两面，1 上下，2 板头两侧
uniform vec4 uBurn; // 火球要落的地方：位置、半径、火候
uniform float uTime;
out vec4 o;
${NOISE_GLSL}
${LIGHT_GLSL}
void main() {
  vec3 n = normalize(vN), q = abs(vL / vSize);
  float seed = vMat.y;
  bool top = vFace == 1, end = vFace == 0;
  // 木纹顺着板长走，板头露出年轮，侧面是锯开的直纹。
  vec2 g = top ? vec2(vL.x, vL.z) : end ? vec2(vL.x, vL.y) : vec2(vL.y, vL.z);
  float warp = noise(vec2(g.x * .16 + seed * 9., g.y * .045 + seed)) * 5.;
  float ring = .5 + .5 * sin((g.x * 1.05 + warp) * 1.9);
  float pore = noise(vec2(g.x * 3.4 + seed * 31., g.y * .16));
  if (end) {
    float rr = length(vec2(vL.x * .75 - (seed - .5) * 9., vL.y + 9.)) + noise(vL.xy * .5 + seed) * 1.6;
    ring = .5 + .5 * sin(rr * 2.6); pore = noise(vL.xy * 1.7 + seed * 7.);
  }
  vec3 wood = mix(vec3(.185, .096, .046), vec3(.40, .235, .118), .30 + .5 * seed);
  wood = mix(wood, vec3(.30, .245, .180), .35 * smoothstep(.45, 1., fract(seed * 7.7)));
  wood *= .60 + .30 * ring + .42 * pore;
  float crack = smoothstep(.70, .80, noise(vec2(g.x * 1.1 + seed * 40., g.y * .055 + seed * 3.)));
  if (top) wood *= 1. - .62 * crack;
  if (end) wood *= .82;
  bool beam = vInfo.y > .5;
  if (beam) {
    float worn = smoothstep(.52, .8, noise(vec2(vW.x * .11, vL.y * .6 + 3.)));
    wood = mix(vec3(.235, .022, .010), wood * .7, worn * .7) * (.7 + .5 * pore);
  }
  // 倒棱：板边磨圆了，迎光的一道发亮，背光的一道沉下去。
  vec3 left = (1. - q) * vSize;
  float rim = top ? min(left.x, left.z) : end ? min(left.x, left.y) : min(left.y, left.z);
  float worn = 1. - smoothstep(.0, 1.25, rim);
  vec3 l = normalize(vec3(-.52, -.70, .49));
  float sun = max(0., dot(n, l)), sky = .5 - .5 * n.y;
  vec3 lit = wood * (vec3(.36, .41, .43) * (.35 + .75 * sky) + vec3(1.62, 1.36, .98) * sun);
  lit += wood * vec3(.10, .17, .16) * max(0., n.y);
  lit += worn * (n.y < -.3 ? vec3(.44, .33, .19) : vec3(.10, .06, .03)) * (.35 + sun) * (beam ? .4 : 1.);
  if (top && !beam) {
    // 两头各一颗铁钉，钉帽有一点高光。
    vec2 nail = vec2(vL.x + (seed - .5) * 3., abs(vL.z) - vSize.z + 6.5);
    float d = length(nail);
    lit = mix(lit, vec3(.022, .021, .022) + vec3(.55, .50, .42) * smoothstep(1.1, .2, length(nail + vec2(.5, .6))), 1. - smoothstep(1.2, 1.9, d));
  }
  if (beam && end) {
    float d = length(vL.xy * vec2(1., 1.));
    lit = mix(lit, vec3(.46, .27, .085) * (.5 + 1.3 * smoothstep(2.2, 0., length(vL.xy + vec2(.8, .9)))), 1. - smoothstep(1.7, 2.5, d));
  }
  // 板子是从墨里翻出来的：刚落位时还湿着黑，墨退进木缝，缝口留一线凉下去的金。
  float wet = vMat.w, soak = smoothstep(wet * 1.3 - .30, wet * 1.3, fbm(g * vec2(.22, .10) + seed * 5.) + .12);
  lit = mix(lit * .13 + vec3(.010, .012, .013) + vec3(.13, .15, .15) * pow(sun, 6.), lit, soak);
  vec2 below = vec2(vW.x, vW.y + vW.z * .45);
  lit += lit * sceneLight(below) * 1.1 + wood * sceneLight(below) * .16;
  float heat = vMat.z;
  lit += vec3(1.9, .82, .11) * heat * (worn * 1.0 + crack * .8 * float(top) + .05);
  // 火球快到时，它要砸的几块板先从木缝里烧红。
  if (uBurn.w > .001) {
    float k = uBurn.w * exp(-dot(below - uBurn.xy, below - uBurn.xy) / (uBurn.z * uBurn.z));
    float vein = smoothstep(.62 - .22 * k, .86, noise(vec2(g.x * .9 + seed * 11., g.y * .13 + uTime * .25)) + .22 * noise(g * .9 + uTime));
    lit *= 1. - .62 * k;
    lit += k * (vec3(1.9, .50, .03) * (vein + worn * .55) + vec3(.16, .014, .002)) * (.8 + .4 * noise(vec2(uTime * 7., seed * 9.)));
  }
  o = vec4(lit, 1.) * vInfo.x;
}`;

const COPY_VS = `#version 300 es
uniform vec4 uBox;
uniform vec2 uView;
out vec2 vUv;
void main() {
  vUv = vec2(float(gl_VertexID & 1), float(gl_VertexID >> 1));
  vec2 p = uBox.xy + vec2(vUv.x, 1. - vUv.y) * uBox.zw;
  gl_Position = vec4(p.x / uView.x * 2. - 1., 1. - p.y / uView.y * 2., 0., 1.);
}`;
const COPY_FS = `#version 300 es
precision highp float;
in vec2 vUv;
uniform sampler2D uTex;
uniform float uAlpha;
out vec4 o;
void main() { o = texture(uTex, vUv) * uAlpha; }`;

const FLOATS = 17;

export class BridgeBoards {
  private data = new Float32Array(128 * FLOATS);
  private count = 0;
  private bytes = 0;
  private readonly prog: Program;
  private readonly copy: Program;
  private readonly vao: WebGLVertexArrayObject;
  private readonly vbo: WebGLBuffer;
  private buffers?: { multi: WebGLFramebuffer; color: WebGLRenderbuffer; depth: WebGLRenderbuffer; fbo: WebGLFramebuffer; tex: WebGLTexture; w: number; h: number; samples: number };
  readonly burn = [0, 0, 1, 0];

  constructor(private readonly gl: GL) {
    this.prog = new Program(gl, VS, FS);
    this.copy = new Program(gl, COPY_VS, COPY_FS);
    this.vao = gl.createVertexArray()!;
    this.vbo = gl.createBuffer()!;
    gl.bindVertexArray(this.vao);
    gl.bindBuffer(gl.ARRAY_BUFFER, this.vbo);
    for (let i = 0; i < 5; i++) {
      gl.enableVertexAttribArray(i);
      gl.vertexAttribPointer(i, i < 4 ? 4 : 1, gl.FLOAT, false, FLOATS * 4, i * 16);
      gl.vertexAttribDivisor(i, 1);
    }
    gl.bindVertexArray(null);
  }

  /** 长沿桥走，宽朝外。turn 是画面内的转角，tumble 是绕长边的翻滚，单位弧度。 */
  add(x: number, y: number, z: number, long: number, thick: number, wide: number, turn: number, tumble: number,
    seed: number, heat = 0, wet = 0, alpha = 1, beam = false) {
    if ((this.count + 1) * FLOATS > this.data.length) {
      const next = new Float32Array(this.data.length * 2);
      next.set(this.data); this.data = next;
    }
    const D = this.data, o = this.count++ * FLOATS;
    const c = Math.cos(turn), s = Math.sin(turn), ct = Math.cos(tumble), st = Math.sin(tumble);
    D[o] = x; D[o + 1] = y; D[o + 2] = z; D[o + 3] = alpha;
    D[o + 4] = c; D[o + 5] = s; D[o + 6] = 0; D[o + 7] = long;
    D[o + 8] = -s * ct; D[o + 9] = c * ct; D[o + 10] = st; D[o + 11] = thick;
    D[o + 12] = wide; D[o + 13] = seed; D[o + 14] = heat; D[o + 15] = wet;
    D[o + 16] = beam ? 1 : 0;
  }

  private target(scale: number, samples: number) {
    const gl = this.gl, w = Math.ceil(W * scale), h = Math.ceil(H * scale);
    if (this.buffers && this.buffers.w === w && this.buffers.h === h && this.buffers.samples === samples) return this.buffers;
    this.free();
    const color = gl.createRenderbuffer()!, depth = gl.createRenderbuffer()!, multi = gl.createFramebuffer()!;
    gl.bindRenderbuffer(gl.RENDERBUFFER, color);
    gl.renderbufferStorageMultisample(gl.RENDERBUFFER, samples, gl.RGBA16F, w, h);
    gl.bindRenderbuffer(gl.RENDERBUFFER, depth);
    gl.renderbufferStorageMultisample(gl.RENDERBUFFER, samples, gl.DEPTH_COMPONENT24, w, h);
    gl.bindRenderbuffer(gl.RENDERBUFFER, null);
    gl.bindFramebuffer(gl.FRAMEBUFFER, multi);
    gl.framebufferRenderbuffer(gl.FRAMEBUFFER, gl.COLOR_ATTACHMENT0, gl.RENDERBUFFER, color);
    gl.framebufferRenderbuffer(gl.FRAMEBUFFER, gl.DEPTH_ATTACHMENT, gl.RENDERBUFFER, depth);
    const tex = gl.createTexture()!, fbo = gl.createFramebuffer()!;
    gl.activeTexture(gl.TEXTURE0);
    gl.bindTexture(gl.TEXTURE_2D, tex);
    gl.texStorage2D(gl.TEXTURE_2D, 1, gl.RGBA16F, w, h);
    for (const [k, v] of [[gl.TEXTURE_MIN_FILTER, gl.LINEAR], [gl.TEXTURE_MAG_FILTER, gl.LINEAR],
      [gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE], [gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE]]) gl.texParameteri(gl.TEXTURE_2D, k, v);
    gl.bindFramebuffer(gl.FRAMEBUFFER, fbo);
    gl.framebufferTexture2D(gl.FRAMEBUFFER, gl.COLOR_ATTACHMENT0, gl.TEXTURE_2D, tex, 0);
    return this.buffers = { multi, color, depth, fbo, tex, w, h, samples };
  }

  /** 桥散场后把缓冲还回去，后面的关卡不替它占显存。 */
  free() {
    const b = this.buffers, gl = this.gl;
    if (!b) return;
    gl.deleteFramebuffer(b.multi); gl.deleteFramebuffer(b.fbo);
    gl.deleteRenderbuffer(b.color); gl.deleteRenderbuffer(b.depth);
    gl.deleteTexture(b.tex);
    this.buffers = undefined;
  }

  /** scale 是每个战场单位的像素数。画完把帧缓冲交还给 back。 */
  flush(back: { bind(): void }, view: readonly [number, number], scale: number, samples: number, time: number, alpha: number, light: SceneLight) {
    if (!this.count) return;
    const gl = this.gl, b = this.target(scale, samples), size = this.count * FLOATS * 4;
    // 合成时纹素要正好对上屏幕像素，起点取整。
    const box = [Math.round(X0 * scale) / scale, Math.round(Y0 * scale) / scale, b.w / scale, b.h / scale];
    gl.bindFramebuffer(gl.FRAMEBUFFER, b.multi);
    gl.viewport(0, 0, b.w, b.h);
    gl.clearColor(0, 0, 0, 0);
    gl.enable(gl.DEPTH_TEST);
    gl.depthMask(true);
    gl.depthFunc(gl.LEQUAL);
    gl.clear(gl.COLOR_BUFFER_BIT | gl.DEPTH_BUFFER_BIT);
    gl.disable(gl.BLEND);
    gl.bindBuffer(gl.ARRAY_BUFFER, this.vbo);
    this.bytes = Math.max(this.bytes, size);
    gl.bufferData(gl.ARRAY_BUFFER, this.bytes, gl.STREAM_DRAW);
    gl.bufferSubData(gl.ARRAY_BUFFER, 0, this.data, 0, this.count * FLOATS);
    this.prog.use().set('uBox', box).set('uTime', time).set('uBurn', this.burn);
    light.apply(this.prog);
    gl.bindVertexArray(this.vao);
    gl.drawArraysInstanced(gl.TRIANGLES, 0, 36, this.count);
    gl.bindVertexArray(null);
    gl.disable(gl.DEPTH_TEST);
    gl.bindFramebuffer(gl.READ_FRAMEBUFFER, b.multi);
    gl.bindFramebuffer(gl.DRAW_FRAMEBUFFER, b.fbo);
    gl.blitFramebuffer(0, 0, b.w, b.h, 0, 0, b.w, b.h, gl.COLOR_BUFFER_BIT, gl.NEAREST);
    gl.invalidateFramebuffer(gl.READ_FRAMEBUFFER, [gl.COLOR_ATTACHMENT0, gl.DEPTH_ATTACHMENT]);
    back.bind();
    gl.enable(gl.BLEND);
    this.copy.use().set('uBox', box).set('uView', view).set('uAlpha', alpha).tex('uTex', b.tex);
    gl.bindVertexArray(null);
    gl.drawArrays(gl.TRIANGLE_STRIP, 0, 4);
    gl.bindTexture(gl.TEXTURE_2D, null);
    this.count = 0;
  }
}

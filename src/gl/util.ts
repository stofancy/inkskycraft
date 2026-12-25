// WebGL2 基础工具：着色器程序、渲染目标、全屏三角形。

export type GL = WebGL2RenderingContext;

/** 全屏三角形顶点着色器（无需顶点缓冲，需绑定空 VAO）。vUv: (0,0)=左下。 */
export const FS_TRI_VS = `#version 300 es
out vec2 vUv;
void main() {
  vec2 p = vec2(float((gl_VertexID << 1) & 2), float(gl_VertexID & 2));
  vUv = p;
  gl_Position = vec4(p * 2.0 - 1.0, 0.0, 1.0);
}`;

function annotate(src: string, log: string): string {
  const lines = src.split('\n');
  const out: string[] = [log];
  const re = /ERROR: \d+:(\d+)/g;
  let m: RegExpExecArray | null;
  const seen = new Set<number>();
  while ((m = re.exec(log))) {
    const ln = +m[1];
    if (seen.has(ln)) continue;
    seen.add(ln);
    for (let i = Math.max(1, ln - 2); i <= Math.min(lines.length, ln + 1); i++) {
      out.push(`${i === ln ? '>>' : '  '} ${i}: ${lines[i - 1]}`);
    }
  }
  return out.join('\n');
}

function compileShader(gl: GL, type: number, src: string): WebGLShader {
  const s = gl.createShader(type)!;
  gl.shaderSource(s, src);
  gl.compileShader(s);
  return s;
}

function checkShader(gl: GL, s: WebGLShader): void {
  if (gl.getShaderParameter(s, gl.COMPILE_STATUS)) return;
  const log = gl.getShaderInfoLog(s) || '', src = gl.getShaderSource(s) ?? '';
  const lost = gl.isContextLost() ? '（上下文已丢失）' : '';
  throw new Error(`着色器编译失败${lost}:\n${annotate(src, log)}\n--- 源码开头 ---\n${src.slice(0, 300)}`);
}

type UInfo = {
  loc: WebGLUniformLocation; type: number; unit?: number;
  a?: number; b?: number; c?: number; d?: number;
};

const activeProg = new WeakMap<GL, WebGLProgram | null>();

/** 建好后先交给显卡驱动在后台编译，第一次用到时才收尾。没编完就用会等它，所以提前建、过一会儿再用。 */
export class Program {
  readonly prog: WebGLProgram;
  private u = new Map<string, UInfo>();
  private shaders?: [WebGLShader, WebGLShader];
  /** 一次画两张图。 */
  readonly paired: boolean;

  constructor(readonly gl: GL, vs: string, fs: string) {
    this.paired = /layout\s*\(\s*location\s*=\s*1\s*\)\s*out\b/.test(fs);
    const p = gl.createProgram()!;
    const v = compileShader(gl, gl.VERTEX_SHADER, vs);
    const f = compileShader(gl, gl.FRAGMENT_SHADER, fs);
    gl.attachShader(p, v);
    gl.attachShader(p, f);
    gl.linkProgram(p);
    this.shaders = [v, f];
    this.prog = p;
    waiting.push(this);
  }

  /** 驱动编完了没有。不支持查询的浏览器一律算好了。 */
  get compiled(): boolean {
    const ext = this.shaders && this.gl.getExtension('KHR_parallel_shader_compile');
    return !ext || this.gl.isContextLost() || !!this.gl.getProgramParameter(this.prog, ext.COMPLETION_STATUS_KHR);
  }

  finish(): void {
    if (!this.shaders) return;
    const gl = this.gl, p = this.prog, shaders = this.shaders;
    this.shaders = undefined;
    if (!gl.getProgramParameter(p, gl.LINK_STATUS)) {
      for (const s of shaders) checkShader(gl, s);
      throw new Error('程序链接失败: ' + gl.getProgramInfoLog(p));
    }
    for (const s of shaders) gl.deleteShader(s);
    const n = gl.getProgramParameter(p, gl.ACTIVE_UNIFORMS) as number;
    let unit = 0;
    gl.useProgram(p);
    activeProg.set(gl, p);
    for (let i = 0; i < n; i++) {
      const info = gl.getActiveUniform(p, i)!;
      const name = info.name.replace(/\[0\]$/, '');
      const loc = gl.getUniformLocation(p, info.name)!;
      const isSampler = info.type === gl.SAMPLER_2D || info.type === gl.SAMPLER_2D_ARRAY || info.type === gl.SAMPLER_3D;
      if (isSampler) {
        gl.uniform1i(loc, unit);
        this.u.set(name, { loc, type: info.type, unit: unit++ });
      } else {
        this.u.set(name, { loc, type: info.type });
      }
    }
  }

  use(): this {
    if (this.shaders) this.finish();
    if (activeProg.get(this.gl) !== this.prog) {
      this.gl.useProgram(this.prog);
      activeProg.set(this.gl, this.prog);
    }
    return this;
  }

  /** 零分配设置 uniform：标量/2-4 元直传，数组传 ArrayLike。未使用的 uniform 静默忽略。 */
  set(name: string, a: number | ArrayLike<number>, b?: number, c?: number, d?: number): this {
    if (this.shaders) this.finish();
    const info = this.u.get(name);
    if (!info) return this;
    const gl = this.gl;
    // 单个向量按分量记值，不能比较数组引用（相机、光照和震屏会就地修改）。
    if (typeof a !== 'number' && (
      (a.length === 2 && info.type === gl.FLOAT_VEC2) ||
      (a.length === 3 && info.type === gl.FLOAT_VEC3) ||
      (a.length === 4 && info.type === gl.FLOAT_VEC4)
    )) {
      b = a[1]; c = a.length >= 3 ? a[2] : undefined; d = a.length === 4 ? a[3] : undefined;
      a = a[0];
    }
    if (typeof a === 'number') {
      // uniform 值随 program 保留。只缓存本程序的值，纹理绑定仍逐次设置。
      if (Object.is(a, info.a) && Object.is(b, info.b) && Object.is(c, info.c) && Object.is(d, info.d)) return this;
      switch (info.type) {
        case gl.FLOAT: gl.uniform1f(info.loc, a); break;
        case gl.FLOAT_VEC2: gl.uniform2f(info.loc, a, b!); break;
        case gl.FLOAT_VEC3: gl.uniform3f(info.loc, a, b!, c!); break;
        case gl.FLOAT_VEC4: gl.uniform4f(info.loc, a, b!, c!, d!); break;
        case gl.INT: case gl.BOOL: gl.uniform1i(info.loc, a | 0); break;
        default: throw new Error(`uniform ${name} 类型不支持标量 set()`);
      }
      info.a = a; info.b = b; info.c = c; info.d = d;
      return this;
    }
    // 传入整组 uniform 时也会覆盖第一个元素。
    info.a = undefined;
    switch (info.type) {
      case gl.FLOAT: gl.uniform1fv(info.loc, a as Float32List); break;
      case gl.FLOAT_VEC2: gl.uniform2fv(info.loc, a as Float32List); break;
      case gl.FLOAT_VEC3: gl.uniform3fv(info.loc, a as Float32List); break;
      case gl.FLOAT_VEC4: gl.uniform4fv(info.loc, a as Float32List); break;
      case gl.INT: case gl.BOOL: gl.uniform1iv(info.loc, a as Int32List); break;
      case gl.FLOAT_MAT3: gl.uniformMatrix3fv(info.loc, false, a as Float32List); break;
      case gl.FLOAT_MAT4: gl.uniformMatrix4fv(info.loc, false, a as Float32List); break;
      default: throw new Error(`uniform ${name} 类型不支持 set()，采样器请用 tex()`);
    }
    return this;
  }

  /** 绑定纹理到采样器 uniform（单元索引已在构造期绑定）。 */
  tex(name: string, tex: WebGLTexture | null, target: number = this.gl.TEXTURE_2D): this {
    if (this.shaders) this.finish();
    const info = this.u.get(name);
    if (!info || info.unit === undefined) return this;
    const gl = this.gl;
    gl.activeTexture(gl.TEXTURE0 + info.unit);
    gl.bindTexture(target, tex);
    return this;
  }
}

const waiting: Program[] = [];

/**
 * Windows 上 Chrome 在后台只按「画一张图」编译。一次画两张图的，要等第一次真画才重编，地形那支要停三四百毫秒。
 * 载入时先往小图上画一笔，免得停在开战那一刻。
 */
async function drawPair(gl: GL): Promise<void> {
  const fbo = gl.createFramebuffer();
  gl.bindFramebuffer(gl.FRAMEBUFFER, fbo);
  const pair = [gl.COLOR_ATTACHMENT0, gl.COLOR_ATTACHMENT1].map(slot => {
    const tex = gl.createTexture();
    gl.activeTexture(gl.TEXTURE0);
    gl.bindTexture(gl.TEXTURE_2D, tex);
    gl.texStorage2D(gl.TEXTURE_2D, 1, gl.RGBA16F, 1, 1);
    gl.bindTexture(gl.TEXTURE_2D, null);
    gl.framebufferTexture2D(gl.FRAMEBUFFER, slot, gl.TEXTURE_2D, tex, 0);
    return tex;
  });
  gl.drawBuffers([gl.COLOR_ATTACHMENT0, gl.COLOR_ATTACHMENT1]);
  gl.viewport(0, 0, 1, 1);
  gl.disable(gl.BLEND);
  fullscreen(gl);
  gl.bindFramebuffer(gl.FRAMEBUFFER, null);
  gl.deleteFramebuffer(fbo);
  for (const tex of pair) gl.deleteTexture(tex);
  // 等这一支编完再往下走，浏览器能在两支之间换一口气，几次停顿不会连成一次。
  const done = gl.fenceSync(gl.SYNC_GPU_COMMANDS_COMPLETE, 0);
  gl.flush();
  if (!done) return;
  do await new Promise(next => setTimeout(next, 4));
  while (!gl.isContextLost() && gl.getSyncParameter(done, gl.SYNC_STATUS) !== gl.SIGNALED);
  gl.deleteSync(done);
}

/**
 * 把后台编好的程序逐个收尾，谁先编好先收谁，都没好就等着，不占住画面。只在还没开始画的载入阶段调用。
 * 要预画的先挑：重编占的是另一条线，趁别的还在后台编就做掉，载入不用多等。
 */
export async function finishPrograms(): Promise<void> {
  let since = performance.now();
  while (waiting.length) {
    let i = waiting.findIndex(p => p.paired && p.compiled);
    if (i < 0) i = waiting.findIndex(p => p.compiled);
    if (i < 0) {
      await new Promise(done => setTimeout(done, 16));
      since = performance.now();
      continue;
    }
    const [p] = waiting.splice(i, 1);
    p.finish();
    if (p.paired) {
      p.use();
      await drawPair(p.gl);
      since = performance.now();
    }
    if (performance.now() - since < 6) continue;
    await new Promise(done => setTimeout(done, 0));
    since = performance.now();
  }
}

type TargetFormat = 'rgba16f' | 'rgba8' | 'rg16f' | 'r16f' | 'rgba32f';

const FORMATS: Record<TargetFormat, [number, number, number]> = {
  rgba16f: [WebGL2RenderingContext.RGBA16F, WebGL2RenderingContext.RGBA, WebGL2RenderingContext.HALF_FLOAT],
  rgba32f: [WebGL2RenderingContext.RGBA32F, WebGL2RenderingContext.RGBA, WebGL2RenderingContext.FLOAT],
  rgba8: [WebGL2RenderingContext.RGBA8, WebGL2RenderingContext.RGBA, WebGL2RenderingContext.UNSIGNED_BYTE],
  rg16f: [WebGL2RenderingContext.RG16F, WebGL2RenderingContext.RG, WebGL2RenderingContext.HALF_FLOAT],
  r16f: [WebGL2RenderingContext.R16F, WebGL2RenderingContext.RED, WebGL2RenderingContext.HALF_FLOAT],
};

/** 单纹理渲染目标。 */
export class Target {
  tex: WebGLTexture;
  fbo: WebGLFramebuffer;
  w = 0;
  h = 0;
  constructor(
    readonly gl: GL, w: number, h: number,
    readonly format: TargetFormat = 'rgba16f',
    readonly filter: number = WebGL2RenderingContext.LINEAR,
    readonly wrap: number = WebGL2RenderingContext.CLAMP_TO_EDGE,
  ) {
    this.tex = gl.createTexture()!;
    this.fbo = gl.createFramebuffer()!;
    this.resize(w, h);
  }
  resize(w: number, h: number): void {
    w = Math.max(1, Math.round(w));
    h = Math.max(1, Math.round(h));
    if (w === this.w && h === this.h) return;
    const gl = this.gl;
    this.w = w;
    this.h = h;
    const [ifmt, fmt, type] = FORMATS[this.format];
    gl.bindTexture(gl.TEXTURE_2D, this.tex);
    gl.texImage2D(gl.TEXTURE_2D, 0, ifmt, w, h, 0, fmt, type, null);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, this.filter);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, this.filter);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, this.wrap);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, this.wrap);
    gl.bindFramebuffer(gl.FRAMEBUFFER, this.fbo);
    gl.framebufferTexture2D(gl.FRAMEBUFFER, gl.COLOR_ATTACHMENT0, gl.TEXTURE_2D, this.tex, 0);
    gl.bindFramebuffer(gl.FRAMEBUFFER, null);
  }
  bind(clear?: [number, number, number, number]): void {
    const gl = this.gl;
    gl.bindFramebuffer(gl.FRAMEBUFFER, this.fbo);
    gl.viewport(0, 0, this.w, this.h);
    if (clear) {
      gl.clearColor(clear[0], clear[1], clear[2], clear[3]);
      gl.clear(gl.COLOR_BUFFER_BIT);
    }
  }
}

/** 带 DEPTH24 的共享离屏渲染目标（供 debris 与 thunder 复用，避免重复占用全分辨率 FBO）。 */
export class DepthTarget {
  readonly target: Target;
  readonly depth: WebGLRenderbuffer;
  private dw = 0;
  private dh = 0;
  constructor(readonly gl: GL) {
    this.target = new Target(gl, 8, 8, 'rgba16f');
    this.depth = gl.createRenderbuffer()!;
  }
  ensure(w: number, h: number): void {
    if (this.dw === w && this.dh === h) return;
    const gl = this.gl;
    this.target.resize(w, h);
    gl.bindRenderbuffer(gl.RENDERBUFFER, this.depth);
    gl.renderbufferStorage(gl.RENDERBUFFER, gl.DEPTH_COMPONENT24, w, h);
    gl.bindFramebuffer(gl.FRAMEBUFFER, this.target.fbo);
    gl.framebufferRenderbuffer(gl.FRAMEBUFFER, gl.DEPTH_ATTACHMENT, gl.RENDERBUFFER, this.depth);
    gl.bindRenderbuffer(gl.RENDERBUFFER, null);
    gl.bindFramebuffer(gl.FRAMEBUFFER, null);
    this.dw = w;
    this.dh = h;
  }
}

/** 乒乓双缓冲（流体模拟等）。 */
export class DoubleTarget {
  read: Target;
  write: Target;
  constructor(gl: GL, w: number, h: number, format: TargetFormat, filter?: number, wrap?: number) {
    this.read = new Target(gl, w, h, format, filter, wrap);
    this.write = new Target(gl, w, h, format, filter, wrap);
  }
  swap(): void {
    const t = this.read;
    this.read = this.write;
    this.write = t;
  }
}

const emptyVaoMap = new WeakMap<GL, WebGLVertexArrayObject>();
/** 画全屏三角形（使用 FS_TRI_VS）。 */
export function fullscreen(gl: GL): void {
  let vao = emptyVaoMap.get(gl);
  if (!vao) {
    vao = gl.createVertexArray()!;
    emptyVaoMap.set(gl, vao);
  }
  gl.bindVertexArray(vao);
  gl.drawArrays(gl.TRIANGLES, 0, 3);
}

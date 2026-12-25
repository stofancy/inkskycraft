// 战机专用的轻量网格批次。机身、翼骨和飘带由 art/fighter.ts 算好屏幕坐标与明暗再写进来，
// 自机、残影、替身、蜃影共用一次提交。画在自机子弹和爆烟之上、敌弹之下。
import { PLAY_H, PLAY_W } from '../types';
import type { Atlas, SpriteInfo } from './atlas';
import { Program, type GL } from './util';

const VS = `#version 300 es
layout(location=0) in vec4 aPos;   // 屏幕 xy，图集 uv
layout(location=1) in vec4 aLook;  // 图集层（<0 为程序光点）、闪白、墨影、水影
layout(location=2) in vec4 aTint;  // 明暗后的颜色、透明度
layout(location=3) in vec4 aCloth; // 机体坐标 st、燃烧、破碎
uniform vec2 uView;
uniform vec2 uShift;
out vec2 vUV;
out vec4 vLook, vTint, vCloth;
void main() {
  vec2 p = aPos.xy + uShift.xy;
  gl_Position = vec4(p.x / uView.x * 2. - 1., 1. - p.y / uView.y * 2., 0., 1.);
  vUV = aPos.zw; vLook = aLook; vTint = aTint; vCloth = aCloth;
}`;

const FS = `#version 300 es
precision highp float;
precision highp sampler2DArray;
uniform sampler2DArray uAlb;
uniform float uTime, uShade;
in vec2 vUV;
in vec4 vLook, vTint, vCloth;
out vec4 o;
float h(vec2 p){ vec3 q=fract(p.xyx*vec3(.1031,.1130,.1379)); q+=dot(q,q.yzx+33.3); return fract((q.x+q.y)*q.z); }
float vn(vec2 p){
  vec2 i=floor(p), f=fract(p); f=f*f*(3.-2.*f);
  return mix(mix(h(i),h(i+vec2(1,0)),f.x),mix(h(i+vec2(0,1)),h(i+1.),f.x),f.y);
}
void main() {
  float lift = vLook.x;
  if (lift < -.5) {
    // 灵核、炮口用的软光点，中心最亮，外缘归零。
    if (uShade > 0.) discard;
    float d = dot(vUV, vUV);
    if (d > 1.) discard;
    float g = (1.-d)*(1.-d);
    // 外圈带一点遮盖，纸色透上来就不会把红光冲成粉色。
    o = vec4(vTint.rgb * (g*g*1.5 + g*.4) * vTint.a, min(.9, g*1.5) * vTint.a);
    return;
  }
  vec3 at = vec3(vUV, lift);
  if (uShade > 0.) {
    float a = textureLod(uAlb, at, 3.).a * vTint.a * uShade * (1.-max(vLook.z,vLook.w)); // 残影和水影没有影子
    o = vec4(0., 0., 0., a);
    return;
  }
  vec4 a = texture(uAlb, at);
  vec2 st = vCloth.xy;
  float burn = vCloth.z, torn = vCloth.w;
  float edge = 1. - smoothstep(.5, .96, textureLod(uAlb, at, 2.).a);
  if (torn > 0.) {
    // 纸从边上和纤维处撕开，断口露白。
    float fibre = .62*vn(st*.16) + .26*vn(st*.43+7.) + .12*vn(st*vec2(1.3,.5)) - edge*.12;
    float cut = fibre - torn;
    if (cut < 0.) discard;
    edge = max(edge, 1. - smoothstep(.0, .05, cut));
  }
  vec3 c = a.rgb * vTint.rgb;
  // 轮廓压一道墨边，象牙白的羽尖落在宣纸和云上也分得开；同时把漆色提浓一点。
  c = max(vec3(0.), mix(vec3(dot(c, vec3(.3,.59,.11))), c, 1.08)) * .9;
  c = mix(c, vec3(.055,.022,.018) * a.a, edge * .62);
  if (burn > 1.) {
    // 火羽：借飞羽的轮廓，内部全是往羽尖蹿的火舌。底色压到深朱，落在宣纸上才像火。
    float rise = vn(vec2(st.x*.052 - uTime*3.4, st.y*.13 + uTime*.9));
    float lick = vn(vec2(st.x*.12 - uTime*6.1, st.y*.27 + rise*2.2));
    float heat = rise*.55 + lick*.5 + .22*(1.-smoothstep(10., 62., st.x));
    float body = a.a * smoothstep(.36, .52, heat);
    vec3 fire = mix(vec3(.42,.012,.004), vec3(1.05,.17,.012), smoothstep(.42,.62,heat));
    fire = mix(fire, vec3(1.35,.66,.10), smoothstep(.62,.80,heat));
    float al = body * vTint.a;
    if (al < .004) discard;
    o = vec4(fire*al, al*.96);
    return;
  }
  if (vLook.z > 0.) {
    // 墨影：只留原画的明暗，焦墨为主，淡处透一点纸色。
    float tone = dot(a.rgb, vec3(.3,.59,.11)) / max(.06, a.a);
    float wash = tone + .22*(vn(st*.21)-.5);
    vec3 inked = mix(vec3(.010,.010,.014), vec3(.20,.19,.18), smoothstep(.12,.95,wash));
    // vTint 在墨影里只染边缘，机翼内部始终是墨。
    inked += vTint.rgb * edge * .85 + vTint.rgb * smoothstep(.45,1.,tone) * .10;
    c = mix(c, inked * a.a, vLook.z);
  }
  if (vLook.w > 0.) {
    // 水影：青白边光，内部是流动的折光。
    float tone = dot(a.rgb, vec3(.3,.59,.11)) / max(.06, a.a);
    float flow = vn(st*vec2(.09,.2) + vec2(uTime*.7, -uTime*2.4));
    float line = pow(max(0., 1.-abs(flow-.5)*7.), 2.);
    vec3 wet = vec3(.05,.30,.42) + tone*vec3(.30,.80,.95) + line*vec3(.35,.75,.85) + edge*vec3(.6,1.25,1.4);
    c = mix(c, wet * a.a, vLook.w);
    a.a *= mix(1., .62 + .3*edge + .1*line, vLook.w);
    c *= mix(1., .82, vLook.w);
  }
  if (burn > 0.) {
    // 火从翼根往羽尖走，羽脊的暗部保留，免得整片糊成光。
    float tongue = vn(vec2(st.x*.10 - uTime*3.6, st.y*.24));
    float lick = vn(vec2(st.x*.23 - uTime*7.1, st.y*.47 + tongue*2.));
    float hot = clamp(burn * (.25 + 1.5*tongue*lick*1.6) - .1, 0., 1.);
    vec3 ember = mix(vec3(.80,.075,.008), vec3(1.4,.72,.12), smoothstep(.5,1.,hot));
    c = mix(c, ember * a.a, hot * .78);
  }
  c += a.a * vLook.y * vec3(1.6,1.45,1.3);
  float alpha = a.a * vTint.a;
  if (alpha < .003) discard;
  o = vec4(c * vTint.a, alpha);
}`;

const STRIDE = 16;

/** 一架机此刻的材质。各部件写点时共用。 */
export interface FighterInk { flash: number; ink: number; water: number; torn: number; alpha: number }

export class FighterMesh {
  private readonly prog: Program;
  private readonly vao: WebGLVertexArrayObject;
  private readonly vbo: WebGLBuffer;
  private readonly ibo: WebGLBuffer;
  private data = new Float32Array(4096 * STRIDE);
  private index = new Uint16Array(4096 * 6);
  private count = 0;
  private length = 0;
  private frame!: SpriteInfo['frames'][number];

  constructor(private readonly gl: GL, readonly atlas: Atlas) {
    this.prog = new Program(gl, VS, FS);
    this.vao = gl.createVertexArray()!;
    this.vbo = gl.createBuffer()!;
    this.ibo = gl.createBuffer()!;
    gl.bindVertexArray(this.vao);
    gl.bindBuffer(gl.ARRAY_BUFFER, this.vbo);
    gl.bindBuffer(gl.ELEMENT_ARRAY_BUFFER, this.ibo);
    for (let i = 0; i < 4; i++) {
      gl.enableVertexAttribArray(i);
      gl.vertexAttribPointer(i, 4, gl.FLOAT, false, STRIDE * 4, i * 16);
    }
    gl.bindVertexArray(null);
  }

  /** 开一块 columns×rows 的网格，随后按行写满 (columns+1)*(rows+1) 个 point。 */
  patch(sprite: SpriteInfo, frame: number, columns: number, rows: number): void {
    const first = this.count, wide = columns + 1;
    this.reserve(wide * (rows + 1), columns * rows * 6);
    this.frame = sprite.frames[frame % sprite.frames.length];
    const ix = this.index;
    for (let j = 0; j < rows; j++) for (let i = 0; i < columns; i++) {
      const k = first + j * wide + i;
      ix[this.length++] = k; ix[this.length++] = k + 1; ix[this.length++] = k + wide;
      ix[this.length++] = k + 1; ix[this.length++] = k + wide + 1; ix[this.length++] = k + wide;
    }
  }

  point(x: number, y: number, u: number, v: number, look: FighterInk,
    r: number, g: number, b: number, s: number, t: number, burn = 0, alpha = 1): void {
    const d = this.data, f = this.frame;
    let i = this.count++ * STRIDE;
    d[i++] = x; d[i++] = y; d[i++] = f.u0 + (f.u1 - f.u0) * u; d[i++] = f.v0 + (f.v1 - f.v0) * v;
    d[i++] = f.layer; d[i++] = look.flash; d[i++] = look.ink; d[i++] = look.water;
    d[i++] = r; d[i++] = g; d[i++] = b; d[i++] = look.alpha * alpha;
    d[i++] = s; d[i++] = t; d[i++] = burn; d[i] = look.torn;
  }

  /** 加色软光点，用于灵核和炮口。 */
  spark(x: number, y: number, rx: number, ry: number, r: number, g: number, b: number, a: number): void {
    this.reserve(4, 6);
    const first = this.count, D = this.data;
    for (let k = 0; k < 4; k++) {
      const u = (k & 1) * 2 - 1, v = (k >> 1) * 2 - 1;
      let i = this.count++ * STRIDE;
      D[i++] = x + u * rx; D[i++] = y + v * ry; D[i++] = u; D[i++] = v;
      D[i++] = -1; D[i++] = 0; D[i++] = 0; D[i++] = 0;
      D[i++] = r; D[i++] = g; D[i++] = b; D[i++] = a;
      D[i++] = 0; D[i++] = 0; D[i++] = 0; D[i] = 0;
    }
    const ix = this.index;
    ix[this.length++] = first; ix[this.length++] = first + 1; ix[this.length++] = first + 2;
    ix[this.length++] = first + 1; ix[this.length++] = first + 3; ix[this.length++] = first + 2;
  }

  private reserve(vertices: number, indices: number): void {
    if ((this.count + vertices) * STRIDE > this.data.length) {
      const next = new Float32Array((this.count + vertices) * 2 * STRIDE);
      next.set(this.data); this.data = next;
    }
    if (this.length + indices > this.index.length) {
      const next = new Uint16Array((this.length + indices) * 2);
      next.set(this.index); this.index = next;
    }
  }

  /** 先于爆烟调用一次，把影子铺在地面上；同时上传本帧顶点。 */
  shadow(cfg: readonly number[], time: number): void {
    if (!this.length) return;
    const gl = this.gl;
    gl.bindVertexArray(this.vao);
    gl.bindBuffer(gl.ARRAY_BUFFER, this.vbo);
    gl.bufferData(gl.ARRAY_BUFFER, this.data, gl.STREAM_DRAW, 0, this.count * STRIDE);
    gl.bufferData(gl.ELEMENT_ARRAY_BUFFER, this.index, gl.STREAM_DRAW, 0, this.length);
    this.submit(this.length, time, cfg[0], cfg[1], cfg[2]);
    gl.bindVertexArray(null);
  }

  draw(time: number): void {
    if (this.length) {
      this.gl.bindVertexArray(this.vao);
      this.submit(this.length, time, 0, 0, 0);
      this.gl.bindVertexArray(null);
    }
  }

  records() { return { data: this.data, count: this.count }; }
  clear(): void { this.count = this.length = 0; }

  private submit(n: number, time: number, x: number, y: number, shade: number): void {
    const gl = this.gl;
    this.prog.use().set('uView', PLAY_W, PLAY_H).set('uShift', x, y).set('uTime', time % 600).set('uShade', shade)
      .tex('uAlb', this.atlas.albedo, gl.TEXTURE_2D_ARRAY);
    gl.drawElements(gl.TRIANGLES, n, gl.UNSIGNED_SHORT, 0);
  }
}

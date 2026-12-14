// 神兽的鳞、羽、阵盘沿飞行姿态投影。雾和火墙沿用四角面。
import { PLAY_H, PLAY_W } from '../types';
import { Program, type GL } from './util';

import { publicURL } from '../core/assets';
import { BOMB_TEXTURES, type BombTex, bombPath } from '../art/mantra';

/** 图集列行数；未列出的是单图。 */
const ATLAS: Partial<Record<BombTex, [number, number]>> = { phoenix: [2, 2], loong: [2, 2], 'zhu-feathers': [2, 2], 'purple-gua': [4, 2] };
const TILED: BombTex[] = ['zhu-wall', 'blue-strip'];

export interface BombSprite {
  tex: BombTex;
  x: number;
  y: number; // 锚点的世界坐标
  w: number;
  h: number; // 世界尺寸
  ax?: number;
  ay?: number; // 锚点在贴图内的位置 0..1（默认 .5,.5）
  rot?: number;
  flip?: boolean;
  alpha: number;
  cell?: number; // 2x2 图集的格号
  glow?: number; // 额外加亮
  wob?: number; // 火焰扭动强度
  scroll?: number; // 横向滚动（火墙）
  seed?: number;
  clip?: number; // 只画贴图上方 clip 比例（头颈）
  top?: boolean; // 画在敌弹之上
  reveal?: number; // 显现进度 0..1（沿笔画推进的遮罩）
  revMode?: 1 | 2; // 1：翼，从右缘翼根向左；2：身，从胸口向头尾
  xwin?: [number, number]; // 只画贴图横向这一段（软边）
  dome?: number; // 凸起高度，单位与战场相同
  bank?: number; // 零件自身纵轴的扭转
  pitch?: number; // 绕场景横轴的俯仰，与阵盘和卦位共用
}

// 材质在动，光源固定在头顶偏左。背光处留冷边，正面让釉面的高光掠过。
const SHADING = `
vec3 metal(vec3 pigment,float opacity,vec3 pos,float heat){
  vec3 n=cross(dFdy(pos),dFdx(pos));
  n*=inversesqrt(max(dot(n,n),.000001));
  if(n.z<0.) n=-n;
  vec3 sun=normalize(vec3(-.43,-.67,.79));
  float direct=max(0.,dot(n,sun));
  float edge=pow(1.-max(n.z,0.),2.);
  float highlight=pow(max(0.,dot(n,normalize(sun+vec3(0.,0.,1.)))),24.);
  return pigment*(vec3(.52,.56,.68)+vec3(.79,.71,.55)*direct)
       +opacity*(vec3(1.,.89,.6)*highlight*(.24+.24*heat)+vec3(.18,.48,.68)*edge*.54);
}`;

const VS = `#version 300 es
uniform vec4 uP;   // x y w h
uniform vec4 uQ;   // ax ay rot flip
uniform vec4 uC;   // 图集：u0 v0 du dv
uniform vec4 uModel; // 边分段数、拱高、绕主轴翻转、阵面倾角
out vec2 vUV;
out vec3 vPos;
void main(){
  int id=gl_VertexID;
  vec2 c=vec2(float(id&1),float(id>>1));
  if(uModel.x>0.){
    int n=int(uModel.x),j=id/6,k=id%6;
    vec2 d=vec2(k==1||k==4||k==5?1.:0.,k==2||k==3||k==5?1.:0.);
    c=(vec2(j%n,j/n)+d)/uModel.x;
  }
  vec2 l=(c-uQ.xy)*uP.zw; if(uQ.w>.5)l.x=-l.x;
  vec2 q=2.*c-1.;
  float h=uModel.y*max(0.,1.-dot(q,q));
  float bank=uModel.z;
  vec2 xz=vec2(l.x*cos(bank)+h*sin(bank),h*cos(bank)-l.x*sin(bank));
  l.x=xz.x;
  float cs=cos(uQ.z),sn=sin(uQ.z);
  vec2 pos=vec2(l.x*cs-l.y*sn,l.x*sn+l.y*cs);
  float ca=cos(uModel.w),sa=sin(uModel.w);
  vec2 p=uP.xy+vec2(pos.x,pos.y*ca-xz.y*sa);
  vPos=vec3(p,pos.y*sa+xz.y*ca);
  gl_Position=vec4(p.x/${PLAY_W.toFixed(1)}*2.-1.,1.-p.y/${PLAY_H.toFixed(1)}*2.,0,1);
  vUV=uC.xy+c*uC.zw;
}`;
const FS = `#version 300 es
precision highp float;
in vec2 vUV;uniform sampler2D uTex;
in vec3 vPos;
uniform vec4 uModel;
uniform vec4 uE; // alpha glow wob time
uniform vec4 uC; // 图集边界
uniform vec4 uF; // 横向滚动 seed 平铺
uniform float uClip;uniform float uMode;uniform vec4 uW; // reveal mode xa xb
out vec4 o;
${SHADING}
float hash(vec2 p){vec3 p3=fract(vec3(p.xyx)*.1031);p3+=dot(p3,p3.yzx+33.33);return fract((p3.x+p3.y)*p3.z);}
float noise(vec2 p){vec2 i=floor(p),f=fract(p);vec2 u=f*f*(3.-2.*f);return mix(mix(hash(i),hash(i+vec2(1,0)),u.x),mix(hash(i+vec2(0,1)),hash(i+vec2(1,1)),u.x),u.y);}
void main(){
  vec2 st=(vUV-uC.xy)/uC.zw;
  float lu=st.x;
  float wb=uE.z;
  vec2 d=vec2(noise(vec2(lu*7.,st.y*7.)+vec2(uE.w*1.6,uF.y))-.5,noise(vec2(lu*7.+9.,st.y*7.)-vec2(0.,uE.w*2.2+uF.y))-.5)*wb;
  st+=d;
  if(uF.z>.5)st.x+=uF.x;
  if(uC.z<1. || uC.w<1.)st=clamp(st,vec2(.007),vec2(.993));
  vec2 uv=uC.xy+st*uC.zw;
  vec4 t=texture(uTex,uv);
  float la=max(t.a,.001);
  float l=dot(t.rgb/la,vec3(.3,.59,.11));
  // 按亮度重新上色：深绛红 → 朱红 → 橙 → 白黄
  vec3 r=mix(vec3(.10,.0,.012),vec3(.62,.05,.03),smoothstep(.0,.5,l));
  r=mix(r,vec3(1.05,.26,.06),smoothstep(.45,.75,l));
  r=mix(r,vec3(1.4,.85,.4),smoothstep(.8,.97,l));
  vec3 c=(uMode>.5?r*t.a:t.rgb)*(1.+uE.y);
  // 卦爻保留手绘的飞白。深色釉面上只让爻与细窄的刻边吃金光。
  if (uMode<-.5) {
    float band=(1.-smoothstep(.24,.61,l))*smoothstep(.28,.87,la);
    float chisel=clamp(.48+4.2*(l-texture(uTex,uv-vec2(.0005,.0013)).r),0.,1.);
    vec3 jade=mix(vec3(.017,.004,.042),vec3(.29,.084,.45),.36*l+.64*chisel);
    vec3 gold=mix(vec3(.83,.31,.052),vec3(1.55,1.23,.53),chisel+.20*sin(st.y*17.+st.x*2.));
    float energy=uE.y;
    c=mix(jade,gold,band)*(1.+energy)+vec3(.5,.27,1.85)*energy*(.86-.61*band);
    c*=t.a;
  }
  float flick=uMode>.5 ? .92+.08*sin(uE.w*18.+uF.y*7.+lu*5.) : 1.;
  float cl=uClip>0.?1.-smoothstep(uClip-.06,uClip,vUV.y):1.;
  if(uW.y>.5){
    float cv=uW.y<1.5?(1.-vUV.x):abs(vUV.y-.22)*1.25;
    float nz=noise(vUV*9.+uF.y*3.);
    float f=uW.x*1.25-cv+(nz-.5)*.18;
    float m=smoothstep(0.,.08,f);
    float front=exp(-pow(f/.07,2.))*(1.-smoothstep(.97,1.,uW.x));
    cl*=m;
    c+=vec3(1.5,.7,.2)*front*t.a*1.2;
  }
  if(uW.w>uW.z)cl*=smoothstep(uW.z-.02,uW.z+.06,vUV.x)*(1.-smoothstep(uW.w-.06,uW.w+.02,vUV.x));
  if(uModel.x>0.)c=metal(c,t.a,vPos,uE.y);
  o=vec4(c*flick*uE.x*cl,t.a*uE.x*cl);
}`;

/** 带状网格：沿脊线铺贴图。每个脊点两个顶点（x y u v alpha），v 为 0 和 1。 */
export interface BombStrip {
  tex: BombTex;
  data: Float32Array;
  count: number;
  glow?: number;
  top?: boolean;
  arch: number;
  sweep: number;
  twist: number;
}
// 每个实例读取相邻的两根翼骨或脊节。六道弦向截面共用原先的边缘顶点，边缝不脱节。
const SVS = `#version 300 es
layout(location=0) in vec4 a0;layout(location=1) in float al0;
layout(location=2) in vec4 b0;layout(location=3) in float bl0;
layout(location=4) in vec4 a1;layout(location=5) in float al1;
layout(location=6) in vec4 b1;layout(location=7) in float bl1;
uniform vec4 profile;
out vec2 vUV;out float vA;out vec3 vPos;
void main(){
  float end=float(gl_VertexID&1);
  float u=(float(gl_InstanceID)+end)/profile.w;
  float v=float(gl_VertexID>>1)/6.;
  vec4 a=mix(a0,a1,end),b=mix(b0,b1,end),s=mix(a,b,v);
  float camber=4.*v*(1.-v);
  float z=profile.x*camber+profile.y*u*u+profile.z*u*(v-.5);
  vec2 p=s.xy+(b.xy-a.xy)*(.00075*profile.z*u*camber);
  vPos=vec3(p,z);
  gl_Position=vec4(p.x/${PLAY_W.toFixed(1)}*2.-1.,1.-p.y/${PLAY_H.toFixed(1)}*2.,0,1);
  vUV=s.zw;vA=mix(mix(al0,al1,end),mix(bl0,bl1,end),v);
}`;
const SFS = `#version 300 es
precision highp float;
in vec2 vUV;in float vA;in vec3 vPos;uniform sampler2D uTex;uniform float uG;out vec4 o;
${SHADING}
void main(){
  vec4 t=texture(uTex,vUV);
  o=vec4(metal(t.rgb*(1.+uG),t.a,vPos,uG),t.a)*vA;
}`;

export class BombSprites {
  private sprog: Program;
  private svao: WebGLVertexArrayObject;
  private svbo: WebGLBuffer;
  private strips: BombStrip[] = [];
  private prog: Program;
  private vao: WebGLVertexArrayObject;
  private tex = new Map<BombTex, WebGLTexture>();
  private list: BombSprite[] = [];
  readonly loaded: Promise<void>;
  constructor(readonly gl: GL) {
    this.prog = new Program(gl, VS, FS);
    this.vao = gl.createVertexArray()!;
    this.sprog = new Program(gl, SVS, SFS);
    this.svao = gl.createVertexArray()!;
    this.svbo = gl.createBuffer()!;
    gl.bindVertexArray(this.svao);
    gl.bindBuffer(gl.ARRAY_BUFFER, this.svbo);
    gl.bufferData(gl.ARRAY_BUFFER, 4 * 5 * 2 * 64, gl.DYNAMIC_DRAW);
    for(let i=0;i<8;i++) {
      gl.enableVertexAttribArray(i);
      gl.vertexAttribPointer(i,i%2 ? 1 : 4,gl.FLOAT,false,40,20*(i>>1)+16*(i%2));
      gl.vertexAttribDivisor(i,1);
    }
    gl.bindVertexArray(null);
    this.loaded = Promise.all(BOMB_TEXTURES.map(async f => {
      const img = new Image();
      img.src = publicURL(bombPath(f));
      await img.decode();
      const t = gl.createTexture()!;
      gl.bindTexture(gl.TEXTURE_2D, t);
      gl.pixelStorei(gl.UNPACK_PREMULTIPLY_ALPHA_WEBGL, true);
      gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, gl.RGBA, gl.UNSIGNED_BYTE, img);
      gl.pixelStorei(gl.UNPACK_PREMULTIPLY_ALPHA_WEBGL, false);
      gl.generateMipmap(gl.TEXTURE_2D);
      gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.LINEAR_MIPMAP_LINEAR);
      gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, gl.LINEAR);
      gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, TILED.includes(f) ? gl.REPEAT : gl.CLAMP_TO_EDGE);
      gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE);
      this.tex.set(f, t);
    })).then(() => {});
  }
  /** 全部贴图已就位。 */
  get ready(): boolean {
    return this.tex.size === BOMB_TEXTURES.length;
  }
  add(s: BombSprite): void {
    if (s.alpha > 0.01) this.list.push(s);
  }
  addStrip(s: BombStrip): void {
    if (s.count >= 2) this.strips.push(s);
  }
  clear(): void {
    this.list.length = 0;
    this.strips.length = 0;
  }
  private drawStrips(top: boolean): void {
    const gl = this.gl, strips = this.strips;
    let keep = 0, texture: WebGLTexture | undefined;
    for (let i = 0; i < strips.length; i++) {
      const st = strips[i];
      if (!!st.top !== top) {
        strips[keep++] = st;
        continue;
      }
      const t = this.tex.get(st.tex);
      if (!t) continue;
      if (!texture) {
        gl.bindVertexArray(this.svao);
        gl.bindBuffer(gl.ARRAY_BUFFER, this.svbo);
        this.sprog.use();
      }
      if (texture !== t) {
        texture = t;
        this.sprog.tex('uTex', t);
      }
      gl.bufferSubData(gl.ARRAY_BUFFER, 0, st.data, 0, st.count * 10);
      this.sprog.set('uG', st.glow ?? 0).set('profile',st.arch,st.sweep,st.twist,st.count-1);
      gl.drawArraysInstanced(gl.TRIANGLE_STRIP,0,14,st.count-1);
    }
    strips.length = keep;
    if (texture) gl.bindVertexArray(null);
  }
  draw(time: number, top = false): void {
    if (!this.strips.length && !this.list.length) return;
    const gl = this.gl, list = this.list, p = this.prog;
    gl.enable(gl.BLEND);
    gl.blendFunc(gl.ONE, gl.ONE_MINUS_SRC_ALPHA);
    if (this.strips.length) this.drawStrips(top);
    // 前后层原地保序分流。只在本次绘制中复用相邻火羽、卦位的纹理绑定。
    let keep = 0, texture: WebGLTexture | undefined;
    for (let i = 0; i < list.length; i++) {
      const s = list[i];
      if (!!s.top !== top) {
        list[keep++] = s;
        continue;
      }
      const t = this.tex.get(s.tex);
      if (!t) continue;
      if (!texture) {
        gl.bindVertexArray(this.vao);
        p.use();
      }
      if (texture !== t) {
        texture = t;
        p.tex('uTex', t).set('uMode', s.tex.startsWith('zhu') ? 1 : s.tex==='purple-gua' ? -1 : 0);
      }
      const cell = s.cell ?? -1,
        at = ATLAS[s.tex],
        atlas = !!at && cell >= 0;
      const cols = at ? at[0] : 1,
        rows = at ? at[1] : 1;
      const du = atlas ? 1 / cols : 1,
        dv = atlas ? 1 / rows : 1,
        u0 = atlas ? (cell % cols) * du : 0,
        v0 = atlas ? Math.floor(cell / cols) * dv : 0;
      p.set(
        'uW',
        s.reveal ?? 1,
        s.reveal === undefined ? 0 : (s.revMode ?? 1),
        s.xwin ? s.xwin[0] : 0,
        s.xwin ? s.xwin[1] : 0,
      )
        .set('uClip', s.clip ?? 0)
        .set('uP', s.x, s.y, s.w, s.h)
        .set('uQ', s.ax ?? 0.5, s.ay ?? 0.5, s.rot ?? 0, s.flip ? 1 : 0)
        .set('uC', u0, v0, du, dv)
        .set('uE', s.alpha, s.glow ?? 0, s.wob ?? 0.012, time)
        .set('uF', s.scroll ?? 0, s.seed ?? 0, TILED.includes(s.tex) ? 1 : 0, 0);
      const n=s.dome ? (s.w>245 ? 16 : 8) : 0;
      p.set('uModel',n,s.dome??0,s.bank??0,s.pitch??0);
      if(n)gl.drawArrays(gl.TRIANGLES,0,n*n*6);
      else gl.drawArrays(gl.TRIANGLE_STRIP,0,4);
    }
    list.length = keep;
    if (texture) gl.bindVertexArray(null);
  }
}

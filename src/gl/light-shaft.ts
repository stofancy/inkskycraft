// 会拐弯的光束。整条折线在一个着色器里一次画完：芯、鞘、流动的焰丝和光尘共用同一段弧长，
// 拐角处不会露出两条带子的接缝。先在石板上铺一层反光，再画光束本身，热浪折射取当前画面。
import { PLAY_H, PLAY_W } from '../types';
import { Program, Target, type GL } from './util';

export interface ShaftView {
  /** 折线，[x0, y0, x1, y1, …]，和判定用的是同一份。 */
  pts: readonly number[];
  /** 每个拐点那面镜子的走向，和 pts 的第 1、2、…个点对应。 */
  bends: readonly number[];
  /** 0～.35 是一缕弱光，1 是烧人的光。 */
  power: number;
  t: number;
  /** 0 金光，1 发红的炉火。 */
  heat: number;
  /** 最后一个点是不是打在身体上。 */
  burning: boolean;
  /** 汇光的细丝，每五个数一根：起点、终点、亮度。 */
  threads: readonly number[];
}

const SEGS = 14, JOINTS = 7;
const smooth = (v: number) => { v = Math.max(0, Math.min(1, v)); return v * v * (3 - 2 * v); };

const NOISE = `
float hash(vec2 p){ vec3 a=fract(p.xyx*vec3(.1031,.103,.0973)); a+=dot(a,a.yzx+33.33); return fract((a.x+a.y)*a.z); }
float wash(vec2 p){
  vec2 i=floor(p), f=fract(p); f=f*f*(3.-2.*f);
  return mix(mix(hash(i),hash(i+vec2(1,0)),f.x),mix(hash(i+vec2(0,1)),hash(i+1.),f.x),f.y);
}`;

const VS = `#version 300 es
uniform vec4 box;
out vec2 p;
void main(){
  p=mix(box.xy,box.zw,vec2(float(gl_VertexID&1),float(gl_VertexID>>1)));
  gl_Position=vec4(p.x/${PLAY_W}.*2.-1.,1.-p.y/${PLAY_H}.*2.,0.,1.);
}`;

const HEAD = `#version 300 es
precision highp float;
in vec2 p;
uniform vec4 seg[${SEGS}];
// 起点弧长、长度、是不是细丝、亮度。
uniform vec4 info[${SEGS}];
uniform vec4 joint[${JOINTS}];
uniform vec4 mood; // 时间、烧人的程度、弱光的程度、炉火
uniform vec3 counts;
out vec4 o;
${NOISE}`;

/** 石板上的反光：乘在底图上，所以石缝和纹路还在。 */
const GROUND = HEAD + `
void main(){
  float t=mood.x, full=mood.y, weak=mood.z, glow=0., dusk=0.;
  // 光束悬在半空，落在地上的亮带要往下错开一点。
  vec2 q=p-vec2(9.,30.);
  for(int i=0;i<int(counts.x);i++){
    if(info[i].z>.5) continue;
    vec2 a=seg[i].xy, u=(seg[i].zw-a)/info[i].y, r=q-a;
    float al=dot(r,u), side=dot(r,vec2(-u.y,u.x)), d=length(r-u*clamp(al,0.,info[i].y));
    if(d>230.) continue;
    float s=info[i].x+al;
    // 焰丝晃动时投到地上的明暗条，顺着光的方向走。
    float net=wash(vec2(s*.016-t*4.2,side*.035)), fine=wash(vec2(s*.05-t*7.,side*.09+net*2.));
    float k=exp(-d*d/1500.)*(.35+1.3*net*fine*2.)+exp(-d*d/7000.)*.22;
    glow=max(glow,k*full+exp(-d*d/420.)*.22*weak);
    dusk=max(dusk,exp(-d*d/16000.)*full+exp(-d*d/1800.)*.35*weak);
  }
  for(int i=0;i<int(counts.y);i++){
    vec2 v=(q-joint[i].xy)*vec2(1.,1.35); float d=length(v);
    glow+=exp(-d*d/4200.)*joint[i].w*(.6*full+.15*weak)*(.7+.6*wash(vec2(atan(v.y,v.x+.001)*3.,t*5.)));
  }
  // 乘在底图上：先把近旁压暗，再添琥珀色的光，蓝不添，浅石板才不会糊成一片白。
  vec3 tone=mix(vec3(1.05,.50,.06),vec3(1.1,.30,.0),mood.w);
  o=vec4(vec3(1.)-vec3(.34,.38,.40)*dusk+tone*glow,1.);
}`;

const FS = HEAD + `
uniform sampler2D scene;
uniform float refracts;
void main(){
  float t=mood.x, full=mood.y, weak=mood.z, heat=mood.w;
  float core=0., sheath=0., fibre=0., halo=0., dim=0., mote=0., thread=0., haze=0.;
  for(int i=0;i<int(counts.x);i++){
    vec2 a=seg[i].xy, u=(seg[i].zw-a)/info[i].y, r=p-a;
    float L=info[i].y, al=dot(r,u), side=dot(r,vec2(-u.y,u.x)), cl=clamp(al,0.,L), d=length(r-u*cl);
    if(d>170.) continue;
    float s=info[i].x+cl, k=info[i].w;
    float ends=smoothstep(0.,46.,cl)*smoothstep(0.,46.,L-cl);
    if(info[i].z<.5 && full>0.){
      float f=full*k;
      float slow=wash(vec2(s*.011-t*4.6,side*.045)), fast=wash(vec2(s*.034-t*10.5,side*.13+slow*2.6));
      // 芯的边缘只抖两三个像素，伤人的宽度始终看得准。
      core=max(core,(1.-smoothstep(7.5,14.5,d+(fast-.5)*5.+(1.-f)*13.))*step(.001,f));
      float skin=max(0.,d-9.);
      sheath=max(sheath,exp(-skin*skin/190.)*(.35+1.1*fast)*f);
      // 裹着芯往前窜的焰丝，越往外越稀。
      float twist=side+(slow-.5)*34.;
      float ridge=1.-abs(2.*wash(vec2(s*.0125-t*6.4,twist*.085+3.))-1.);
      float fine=1.-abs(2.*wash(vec2(s*.03-t*9.,twist*.17+slow*3.))-1.);
      fibre=max(fibre,(pow(max(0.,ridge),7.)*1.1+pow(max(0.,fine),9.)*.7)*exp(-skin/19.)*f);
      halo=max(halo,exp(-d/25.)*(.45+.9*slow)*f);
      dim=max(dim,exp(-d*d/7800.)*f);
      haze=max(haze,exp(-max(0.,d-14.)/46.)*f);
      // 光尘。两层格子，近芯的快，外面的慢。
      for(int n=0;n<2;n++){
        float cell=n==0 ? 34. : 52.;
        vec2 g=vec2(s-t*(n==0 ? 620. : 260.)*(.8+.4*hash(vec2(float(i),float(n)))),side)/cell+float(n)*7.3, id=floor(g);
        vec2 at=vec2(hash(id),hash(id+31.7))*.7+.15;
        float seen=step(.56,hash(id+9.1)), q=length((fract(g)-at)*cell*vec2(n==0 ? .38 : .7,1.));
        mote=max(mote,seen*exp(-q*q/(n==0 ? 2.6 : 2.))*exp(-d/(n==0 ? 34. : 52.))*(.6+.4*sin(t*17.+id.x*5.))*f);
      }
    }
    if(info[i].z>.5 || weak>0.){
      float f=(info[i].z>.5 ? 1. : weak)*k, seed=info[i].z*float(i)*3.7;
      // 细细一缕，自己会飘，两头拴在镜子和铜雀身上。
      float sway=(sin(s*.0115-t*1.9+seed)*3.6+sin(s*.0247+t*1.3+seed*2.)*1.8)*ends;
      float other=(sin(s*.0163-t*2.6+seed+2.)*6.5+sin(s*.007+t*.9)*3.)*ends;
      float e=abs(side-sway), e2=abs(side-other), out1=al<0.||al>L ? 1e3 : 0.;
      float run=pow(max(0.,.5+.5*sin(s*.045-t*13.)),3.);
      thread=max(thread,f*exp(-out1)*(exp(-e*e/2.4)*(.5+.8*run)+exp(-e2*e2/1.1)*.22*(.4+run)+exp(-e/6.)*.16));
      dim=max(dim,exp(-d*d/420.)*.42*f);
      vec2 g=vec2(s-t*88.,side)/27.+seed, id=floor(g), at=vec2(hash(id),hash(id+17.))*.7+.15;
      float q=length((fract(g)-at)*27.);
      mote=max(mote,step(.5,hash(id+3.))*exp(-q*q/1.6)*exp(-d/15.)*(.5+.5*sin(t*6.+id.x*9.))*f*.55);
    }
  }
  // 拐点：光在镜面上摊开，沿着镜面拉出一道亮线，往外迸细芒。
  float flare=0., burst=0.;
  for(int i=0;i<int(counts.y);i++){
    vec2 v=p-joint[i].xy; float d=length(v), th=joint[i].z, k=joint[i].w;
    if(d>150.) continue;
    float along=dot(v,vec2(cos(th),sin(th))), off=dot(v,vec2(-sin(th),cos(th))), a=atan(v.y,v.x+.001);
    float big=full*k, small=weak*k;
    float rays=pow(wash(vec2(a*4.8+float(i)*9.,t*3.2)),3.)*1.8+pow(wash(vec2(a*11.,t*5.+4.)),5.)*2.;
    burst+=big*(1.5*exp(-d*d/420.)+rays*exp(-d/25.)+.9*exp(-abs(off)/2.8)*exp(-abs(along)/31.));
    burst+=small*(.95*exp(-d*d/46.)+.5*exp(-abs(off)/1.1)*exp(-abs(along)/13.)+.32*exp(-abs(along)/1.1)*exp(-abs(off)/9.));
    flare+=(big*.42+small*.06)*exp(-d/34.);
    dim=max(dim,exp(-d*d/9000.)*big);
    haze=max(haze,exp(-d/60.)*big);
  }
  // 落点：熔开的一圈，边上往外卷火。
  if(counts.z>.5){
    vec2 v=p-joint[${JOINTS - 1}].xy; float d=length(v), a=atan(v.y,v.x+.001), k=joint[${JOINTS - 1}].w*max(full,weak*.6);
    float tongue=wash(vec2(a*2.6,t*4.-d*.06))*.65+wash(vec2(a*7.,t*7.-d*.11))*.35;
    burst+=k*(1.1*exp(-d*d/170.)+smoothstep(.34,.8,tongue)*exp(-d/27.)*2.);
    flare+=k*.5*exp(-d/30.);
    haze=max(haze,exp(-d/60.)*k);
  }
  vec3 white=mix(vec3(2.2,1.72,.98),vec3(2.,1.15,.36),heat), gold=mix(vec3(1.05,.43,.02),vec3(1.1,.25,.01),heat), ember=mix(vec3(.60,.15,.004),vec3(.62,.075,.0),heat);
  // 先是白热的芯，外面一层琥珀，再外面是暗红的余温。颜色靠盖住底色，不靠往浅底上加白。
  float skin=clamp(sheath*(1.-core),0.,1.), warm=clamp(halo*.66+flare*.55,0.,.66);
  vec3 lit=ember*warm*(1.-skin)*(1.-core)+gold*skin*1.05+white*core*(1.-.08*sin(t*50.));
  lit+=mix(gold,white,.2)*fibre*(1.-core)*1.05+white*mote*.9+mix(gold,white,.6)*min(burst,2.2)*.9+gold*flare*.18;
  // 弱光偏青白，和烧人的白金一眼分得开。
  lit+=vec3(1.25,1.5,.95)*thread;
  float cover=clamp(max(max(core,skin*.92),max(max(warm*1.2,.34*dim),min(.85,burst*.6))),0.,1.);
  if(refracts>.5 && haze>.02){
    // 热气往上窜，把后面的石板和羽毛晃得发虚。芯里看不到背景，不用折。
    vec2 w=vec2(wash(p*.055+vec2(0.,t*4.2))+.5*wash(p*.13+vec2(3.,t*7.)),wash(p*.055+vec2(9.,t*4.6))+.5*wash(p*.13+vec2(5.,t*7.)))-.75;
    vec2 uv=(p+w*11.*haze)/vec2(${PLAY_W}.,${PLAY_H}.);
    o=vec4(lit+textureLod(scene,vec2(uv.x,1.-uv.y),0.).rgb*(1.-cover),1.);
    return;
  }
  o=vec4(lit,cover);
}`;

export class LightShaft {
  view?: ShaftView;
  private readonly beam: Program;
  private readonly floor: Program;
  private copy?: Target;
  private readonly seg = new Float32Array(SEGS * 4);
  private readonly info = new Float32Array(SEGS * 4);
  private readonly joint = new Float32Array(JOINTS * 4);
  private readonly box = [0, 0, 0, 0];
  private segs = 0; private joints = 0; private hit = 0;
  private full = 0; private weak = 0;

  constructor(private readonly gl: GL) {
    this.beam = new Program(gl, VS, FS);
    this.floor = new Program(gl, VS, GROUND);
  }

  /** 每帧先调一次，把折线摊成着色器要的数组。返回有没有东西要画。 */
  prepare(): boolean {
    const v = this.view, { seg, info, joint, box } = this;
    this.segs = this.joints = this.hit = 0;
    if (!v) return false;
    const full = this.full = smooth((v.power - .35) / .55), n = v.pts.length / 2;
    this.weak = Math.min(1, v.power / .3) * (1 - full);
    let total = 0;
    for (let i = 1; i < n; i++) total += Math.hypot(v.pts[i * 2] - v.pts[i * 2 - 2], v.pts[i * 2 + 1] - v.pts[i * 2 - 1]);
    box[0] = box[1] = 1e9; box[2] = box[3] = -1e9;
    const grow = (x: number, y: number) => { box[0] = Math.min(box[0], x); box[1] = Math.min(box[1], y); box[2] = Math.max(box[2], x); box[3] = Math.max(box[3], y); };
    let s = 0;
    const put = (ax: number, ay: number, bx: number, by: number, from: number, thread: number, k: number) => {
      const l = Math.hypot(bx - ax, by - ay);
      if (l < 1 || this.segs >= SEGS) return;
      const o = this.segs++ * 4;
      seg[o] = ax; seg[o + 1] = ay; seg[o + 2] = bx; seg[o + 3] = by;
      info[o] = from; info[o + 1] = l; info[o + 2] = thread; info[o + 3] = k;
      grow(ax, ay); grow(bx, by);
    };
    if (v.power > .01) for (let i = 1; i < n; i++) {
      const ax = v.pts[i * 2 - 2], ay = v.pts[i * 2 - 1];
      let bx = v.pts[i * 2], by = v.pts[i * 2 + 1], l = Math.hypot(bx - ax, by - ay);
      if (i === 1) {
        // 出口处也有一小团，光像是从喙里喷出来的。
        joint[0] = ax; joint[1] = ay; joint[2] = Math.atan2(by - ay, bx - ax) + Math.PI / 2; joint[3] = .4; this.joints = 1;
      }
      // 打在身上的那一段停在皮面，不盖住底下烧红的东西。
      if (i === n - 1 && v.burning && l > 60) { bx -= (bx - ax) / l * 20; by -= (by - ay) / l * 20; l -= 20; }
      put(ax, ay, bx, by, s, 0, 1);
      s += l;
      if (i < n - 1 && this.joints < JOINTS - 1) {
        const o = this.joints++ * 4;
        joint[o] = bx; joint[o + 1] = by; joint[o + 2] = v.bends[i - 1] ?? 0; joint[o + 3] = 1;
      } else if (i === n - 1 && v.burning) {
        const o = (JOINTS - 1) * 4;
        joint[o] = bx; joint[o + 1] = by; joint[o + 3] = 1; this.hit = 1;
      }
    }
    for (let i = 0; i + 4 < v.threads.length; i += 5) put(v.threads[i], v.threads[i + 1], v.threads[i + 2], v.threads[i + 3], i * 37, 1, v.threads[i + 4]);
    if (!this.segs) return false;
    const pad = full > 0 ? 230 : 90;
    box[0] = Math.max(0, box[0] - pad); box[1] = Math.max(0, box[1] - pad);
    box[2] = Math.min(PLAY_W, box[2] + pad); box[3] = Math.min(PLAY_H, box[3] + pad + 30);
    return box[2] > box[0] && box[3] > box[1];
  }

  /** 给弹光缓冲补一份，雾和石板跟着亮。 */
  forEachBeam(add: (ax: number, ay: number, bx: number, by: number, r: number, g: number, b: number, a: number) => void) {
    const { seg, info, full } = this;
    if (full > 0) for (let i = 0; i < this.segs; i++) if (!info[i * 4 + 2]) add(seg[i * 4], seg[i * 4 + 1], seg[i * 4 + 2], seg[i * 4 + 3], 1.6, .85, .3, .8 * full);
  }

  private feed(p: Program) {
    const v = this.view!;
    return p.use().set('box', this.box).set('seg', this.seg).set('info', this.info).set('joint', this.joint)
      .set('mood', v.t, this.full, this.weak, v.heat).set('counts', this.segs, this.joints, this.hit);
  }

  ground() {
    if (!this.segs) return;
    const gl = this.gl;
    gl.enable(gl.BLEND);
    gl.blendFunc(gl.ZERO, gl.SRC_COLOR);
    this.feed(this.floor);
    quad(gl);
    gl.blendFunc(gl.ONE, gl.ONE_MINUS_SRC_ALPHA);
  }

  draw(scene: Target, fine: boolean) {
    if (!this.segs) return;
    const gl = this.gl, bend = fine && this.full > 0;
    if (bend) {
      this.copy ??= new Target(gl, scene.w, scene.h, 'rgba16f');
      this.copy.resize(scene.w, scene.h);
      // 只拷光束扫到的那一块。
      const [x0, y0, x1, y1] = this.box, kx = scene.w / PLAY_W, ky = scene.h / PLAY_H;
      const l = Math.max(0, Math.floor(x0 * kx) - 24), r = Math.min(scene.w, Math.ceil(x1 * kx) + 24), b = Math.max(0, Math.floor((PLAY_H - y1) * ky) - 24), t = Math.min(scene.h, Math.ceil((PLAY_H - y0) * ky) + 24);
      gl.bindFramebuffer(gl.READ_FRAMEBUFFER, scene.fbo);
      gl.bindFramebuffer(gl.DRAW_FRAMEBUFFER, this.copy.fbo);
      gl.blitFramebuffer(l, b, r, t, l, b, r, t, gl.COLOR_BUFFER_BIT, gl.NEAREST);
      scene.bind();
    }
    gl.enable(gl.BLEND);
    gl.blendFunc(gl.ONE, gl.ONE_MINUS_SRC_ALPHA);
    this.feed(this.beam).set('refracts', bend ? 1 : 0).tex('scene', bend ? this.copy!.tex : null);
    quad(gl);
  }
  clear() { this.view = undefined; this.segs = 0; }
}

let empty: WebGLVertexArrayObject | undefined, owner: GL | undefined;
/** 四个角都由 gl_VertexID 算，不用顶点缓冲。 */
export function quad(gl: GL) {
  if (owner !== gl) { empty = gl.createVertexArray()!; owner = gl; }
  gl.bindVertexArray(empty!);
  gl.drawArrays(gl.TRIANGLE_STRIP, 0, 4);
  gl.bindVertexArray(null);
}

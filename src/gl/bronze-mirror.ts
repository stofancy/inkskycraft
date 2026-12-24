// 磨亮的铜镜。镜子里照的是上一帧真正画出来的战场：镜面朝哪儿，就看见哪儿的铜雀、战机和天。
// 铜框、锤纹、转动时滑过去的高光、从光斑往外烧红再熔穿，都在着色器里算，不用贴图。
import { PLAY_H, PLAY_W } from '../types';
import { quad } from './light-shaft';
import { Program, Target, type GL } from './util';

export interface MirrorView {
  /** 镜心，横竖两根半轴（像素）。 */
  x: number; y: number; ux: number; uy: number; vx: number; vy: number;
  /** 镜面朝向，看到的是离镜心 reach 远的那一片。 */
  nx: number; ny: number; reach: number;
  t: number; alpha: number;
  /** 有没有光照着，0～1，烧人的光可以到 2。 */
  lit: number;
  /** 烧热的范围和现在有多烫。范围不会退，温度会。 */
  burn: number; heat: number;
  /** 从光斑往外熔穿的程度。 */
  melt: number;
  /** 光斑在镜面上的位置，单位是半轴。 */
  spotX: number; spotY: number;
  seed: number;
}

const VS = `#version 300 es
uniform vec4 place, axes;
out vec2 q, at;
void main(){
  q=(vec2(float(gl_VertexID&1),float(gl_VertexID>>1))*2.-1.)*1.42;
  at=place.xy+axes.xy*q.x+axes.zw*q.y;
  gl_Position=vec4(at.x/${PLAY_W}.*2.-1.,1.-at.y/${PLAY_H}.*2.,0.,1.);
}`;

const FS = `#version 300 es
precision highp float;
in vec2 q, at;
uniform vec4 place, axes;
uniform vec4 look;  // 镜面朝向 xy，看多远，时间
uniform vec4 fire;  // 照着、烧热范围、温度、熔穿
uniform vec4 mark;  // 光斑 xy，种子，镜里有没有画面
uniform sampler2D world;
out vec4 o;
float hash(vec2 p){ vec3 a=fract(p.xyx*vec3(.1031,.103,.0973)); a+=dot(a,a.yzx+33.33); return fract((a.x+a.y)*a.z); }
float wash(vec2 p){
  vec2 i=floor(p), f=fract(p); f=f*f*(3.-2.*f);
  return mix(mix(hash(i),hash(i+vec2(1,0)),f.x),mix(hash(i+vec2(0,1)),hash(i+1.),f.x),f.y);
}
/** 铜面朝 n 时映出来的天光：上面是冷天，下面是石板，当中一条暗。 */
vec3 sky(vec3 n){
  float h=-n.y*.8+n.z*.25;
  vec3 c=mix(vec3(.07,.05,.035),vec3(.50,.47,.42),smoothstep(.02,.62,h));
  return mix(c,vec3(.22,.17,.12),smoothstep(-.15,-.7,h));
}
void main(){
  float t=look.w, lit=fire.x, melt=fire.w;
  mat2 M=mat2(axes.xy,axes.zw), I=inverse(M);
  // 烧软以后边缘往下淌。
  vec2 s=q;
  s.y-=melt*.32*smoothstep(-.2,1.,s.y)*(.4+wash(vec2(s.x*4.+mark.z,2.)));
  float r=length(s), rr=max(r,.001);
  vec2 dir=s/rr;
  vec2 grad=dir.x*vec2(I[0][0],I[1][0])+dir.y*vec2(I[0][1],I[1][1]);
  float slope=length(grad), d=(1.-r)/slope;
  vec2 out2=grad/slope;
  // 侧壁：镜子有一指厚，往朝向的反面拖出去。
  vec2 back=I*vec2(-look.x*13.,6.5);
  float along=clamp(dot(s,back)/max(dot(back,back),1e-4),0.,1.);
  float edge=(1.-length(s-back*along))/slope;
  if(edge<-1.) discard;
  vec2 px=M*(s-mark.xy);
  float far=length(px);
  vec3 L=normalize(vec3(-.54,-.63,.66)), V=vec3(0.,0.,1.), H=normalize(L+V);
  vec3 face=normalize(vec3(look.xy*.62,1.));
  float grit=wash(at*.35+mark.z), patch_=wash(s*3.1+mark.z)*.6+wash(s*7.3+mark.z)*.4;
  vec3 c; float solid=1.;
  if(d<0.){
    // 只看得见侧壁。中间一道凹槽。
    vec3 n=normalize(vec3(out2,.25));
    float groove=smoothstep(.12,.0,abs(along-.55));
    c=vec3(.40,.25,.10)*(.35+.9*max(0.,dot(n,L)))+vec3(.9,.62,.28)*pow(max(0.,dot(n,H)),16.)*.8;
    c*=(1.-.55*groove)*(1.-.35*along);
    c+=vec3(1.3,.55,.12)*lit*.12;
    solid=smoothstep(-1.,.6,edge);
  } else {
    const float W=15.5;
    float x=d/W;
    if(x<1.){
      // 铜框：外圈一道圆棱，中间一圈乳钉，里圈再一道细棱压住镜面。
      float a=atan(s.y,s.x), turns=28., cell=(fract(a/6.2831853*turns)-.5)*6.2831853/turns/slope*rr;
      float outer=clamp((x-.17)/.17,-1.,1.), inner=clamp((x-.88)/.12,-1.,1.);
      vec3 n=vec3(0.,0.,1.);
      if(x<.34) n=vec3(out2*-outer*.95,.45);
      else if(x>.76) n=vec3(out2*-inner*.95,.5);
      else {
        vec2 k=vec2(cell,(x-.55)*W)/2.9; float b=length(k);
        vec2 side=vec2(-out2.y,out2.x);
        n=b<1. ? vec3((side*k.x-out2*k.y)*.9,.55) : vec3((side*(wash(vec2(a*60.,x*9.))-.5))*.5,1.);
      }
      n=normalize(n+vec3(face.xy*.55,0.));
      float dig=(x>.34 && x<.76 ? 1. : 0.);
      vec3 metal=mix(vec3(.88,.54,.15),vec3(.42,.25,.09),dig*.8);
      // 凹处长着铜绿，棱上磨得发亮。
      float green=dig*smoothstep(.35,.7,patch_)*(1.-min(1.,lit*.7));
      metal=mix(metal,vec3(.17,.42,.36),green*.75);
      c=metal*(sky(n)*1.55+.42*pow(max(0.,dot(n,L)),2.));
      c+=vec3(1.25,.98,.58)*pow(max(0.,dot(n,H)),26.)*1.05*(1.-green);
      c*=mix(.62,1.,smoothstep(0.,.1,x))*(1.-.55*smoothstep(.06,.0,abs(x-.36))-.55*smoothstep(.06,.0,abs(x-.75)));
      c=c*(1.+.42*lit)+vec3(1.3,.62,.12)*lit*(.05+.55*pow(max(0.,dot(n,normalize(vec3(mark.xy-s,.8)))),5.));
    } else {
      // 镜面微微鼓起，上面留着一锤一锤敲出来的浅坑。
      vec2 f=s/(1.-W*slope);
      vec2 g=s*6.2+mark.z; vec2 id=floor(g), dent=vec2(0.); float near=9.;
      for(int j=-1;j<=1;j++) for(int i=-1;i<=1;i++){
        vec2 h=id+vec2(i,j), v=h+vec2(hash(h),hash(h+7.7))-g; float l=dot(v,v);
        if(l<near){ near=l; dent=v; }
      }
      vec3 n=normalize(face+vec3(f*.34+dent*.045+(vec2(wash(at*.09),wash(at*.09+9.))-.5)*.05,0.));
      // 照出来的地方：顺着镜面朝向看过去，左右是反的。
      vec2 lens=f*(.74+.30*dot(f,f))+dent*.02;
      vec2 seen=place.xy+look.xy*look.z+vec2(-lens.x*225.,lens.y*255.-120.);
      vec2 uv=vec2(seen.x/${PLAY_W}.,1.-seen.y/${PLAY_H}.);
      float lost=max(max(-uv.x,uv.x-1.),max(-uv.y,uv.y-1.));
      vec3 echo=textureLod(world,clamp(uv,.004,.996),1.2).rgb;
      echo=clamp(echo,0.,4.);
      echo=mix(echo,vec3(.42,.46,.52),max(smoothstep(-.03,.05,lost),1.-mark.w));
      float gray=dot(echo,vec3(.25,.6,.15));
      // 铜面吃掉蓝，亮的更亮、暗的更暗，才像金属。
      vec3 tone=mix(vec3(gray),echo,.72)*vec3(1.16,.88,.56);
      tone=pow(max(tone,0.),vec3(1.55))*1.25;
      float dull=smoothstep(.45,.75,patch_)*.35+.2;
      vec3 rest=tone*.74+vec3(.07,.05,.025);
      rest=mix(rest,vec3(.13,.17,.12)+rest*.45,dull*.55);
      c=mix(rest,tone*1.18+vec3(.10,.06,.02),min(1.,lit));
      // 车磨过的圆铜面，高光是一对对顶的扇形，镜子一转就跟着扫。
      float a=atan(f.y,f.x), sweep=look.x*2.1-.7+.10*sin(t*.8+mark.z);
      float fan=pow(abs(cos(a-sweep)),30.)+.55*pow(abs(cos(a-sweep-1.05)),60.);
      fan*=smoothstep(.02,.4,length(f))*(.75+.5*wash(vec2(length(f)*46.,3.)));
      c+=vec3(1.05,.82,.50)*fan*(.11+.30*min(1.,lit));
      c+=vec3(1.3,1.1,.75)*pow(max(0.,dot(n,H)),70.)*.5;
      // 光照着的时候，亮纹从光斑往外一圈圈荡，整面镜子都醒着。
      float ripple=pow(max(0.,.5+.5*sin(far*.19-t*9.)),6.)*exp(-far/52.);
      c+=vec3(1.4,.86,.28)*lit*(.24*ripple+.5*exp(-far*far/620.));
      c*=.62+.38*smoothstep(1.02,.80,length(f));
      c*=1.-.6*smoothstep(3.5,0.,d-W);
    }
    solid=smoothstep(-.6,.9,d);
  }
  // 烧红从光斑往外走，前沿一道亮熔线，里面的铜面像烧稠的汤。
  float wob=(wash(at*.055+mark.z)-.5)*30.+(wash(at*.16-vec2(0.,t*.5))-.5)*13.;
  float front=fire.y*104.-6.+wob-far;
  if(fire.y>.01){
    float in_=smoothstep(-5.,9.,front), temp=fire.z*clamp(.30+front/58.,0.,1.);
    float boil=wash(at*.07+vec2(t*.4,-t*.9))*.6+wash(at*.17+vec2(-t*.7,-t*1.6))*.4;
    // 凉下来以后留一圈回火的蓝紫色。
    vec3 cooled=c*mix(vec3(.62,.50,.46),vec3(.52,.50,.74),smoothstep(26.,0.,abs(front-10.)));
    c=mix(c,cooled,in_*.85);
    // 面上结一层暗壳，壳缝里透出底下的金红。
    float seam=1.-abs(2.*wash(at*.075+vec2(t*.25,-t*.5)+boil*1.6)-1.), vein=pow(max(0.,seam),5.);
    vec3 glow=mix(vec3(.30,.035,.008),vec3(1.05,.15,.01),smoothstep(.25,.75,boil))*temp+vec3(2.4,1.05,.16)*vein*temp*1.25+vec3(1.4,.8,.2)*pow(temp,6.)*.5;
    c=mix(c,c*.22+glow,in_*min(1.,fire.z*1.25)*.94);
    c+=vec3(2.6,.95,.16)*exp(-abs(front)*.36)*fire.z*.85;
    if(melt>0.){
      float hole=melt*150.-14.+wob*1.3-far;
      if(hole>0.) discard;
      c+=vec3(3.,1.5,.4)*exp(hole*.17);
    }
  }
  float alpha=place.z*solid;
  o=vec4(max(c,0.),1.)*alpha;
}`;

export class BronzeMirrors {
  private readonly prog: Program;
  private readonly echo: Target;
  private fresh = false;
  private used = false;

  constructor(private readonly gl: GL) {
    this.prog = new Program(gl, VS, FS);
    this.echo = new Target(gl, 4, 4, 'rgba16f');
    gl.bindTexture(gl.TEXTURE_2D, this.echo.tex);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.LINEAR_MIPMAP_LINEAR);
  }

  draw(m: MirrorView) {
    if (m.alpha <= .01) return;
    this.used = true;
    this.prog.use().set('place', m.x, m.y, m.alpha, 0).set('axes', m.ux, m.uy, m.vx, m.vy)
      .set('look', m.nx, m.ny, m.reach, m.t).set('fire', m.lit, m.burn, m.heat, m.melt)
      .set('mark', m.spotX, m.spotY, m.seed, this.fresh ? 1 : 0).tex('world', this.fresh ? this.echo.tex : null);
    quad(this.gl);
  }

  /** 整帧画完以后留一张缩小的，给下一帧的镜子照。没有镜子就不留。 */
  capture(scene: Target, fine: boolean) {
    const gl = this.gl;
    if (!this.used) { this.fresh = false; return; }
    this.used = false;
    const h = fine ? 960 : 480, w = Math.round(h * scene.w / scene.h);
    if (this.echo.w !== w || this.echo.h !== h) {
      this.echo.resize(w, h);
      gl.bindTexture(gl.TEXTURE_2D, this.echo.tex);
      gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.LINEAR_MIPMAP_LINEAR);
    }
    gl.bindFramebuffer(gl.READ_FRAMEBUFFER, scene.fbo);
    gl.bindFramebuffer(gl.DRAW_FRAMEBUFFER, this.echo.fbo);
    gl.blitFramebuffer(0, 0, scene.w, scene.h, 0, 0, w, h, gl.COLOR_BUFFER_BIT, gl.LINEAR);
    gl.activeTexture(gl.TEXTURE0);
    gl.bindTexture(gl.TEXTURE_2D, this.echo.tex);
    gl.generateMipmap(gl.TEXTURE_2D);
    gl.bindFramebuffer(gl.FRAMEBUFFER, null);
    this.fresh = true;
  }
}

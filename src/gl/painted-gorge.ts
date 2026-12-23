// 卷中山河。最远的山水随视点移，云雾另走，近处墨浪由龙首划开。
import { FS_TRI_VS, Program, fullscreen, type GL } from './util';
import type { Atlas } from './atlas';

export interface GorgeView {
  t:number;
  x:number; y:number;
  entrance:number;
  flame:number;
  dive:number;
  opacity:number;
  tremor:number;
  /** 江面走过的路程，单位为战场像素。 */
  travel:number;
}

const FS=`#version 300 es
precision highp float;
precision highp sampler2DArray;
in vec2 vUv;
uniform sampler2DArray sheets;
uniform sampler2D sparks;
uniform vec4 river, xuan, state;
uniform vec3 dragon;
uniform float page, sheet, lit, tremor, travel;
out vec4 color;
float hash(vec2 p){
  vec3 a=fract(p.xyx*vec3(.1031,.103,.0973));
  a+=dot(a,a.yzx+33.33);
  return fract((a.x+a.y)*a.z);
}
float wash(vec2 p){
  vec2 i=floor(p), f=fract(p);
  f=f*f*(3.-2.*f);
  return mix(mix(hash(i),hash(i+vec2(1,0)),f.x),mix(hash(i+vec2(0,1)),hash(i+1.),f.x),f.y);
}
float cloud(vec2 p){
  mat2 r=mat2(1.73,1.17,-1.17,1.73);
  float c=.55*wash(p); p=r*p;
  c+=.27*wash(p); p=r*p;
  return c+.13*wash(p)+.05*wash(r*p);
}
void main(){
  vec2 uv=vec2(vUv.x,1.-vUv.y);
  float t=state.x, intro=state.y, fire=state.z, rush=state.w;
  vec2 d=(uv-dragon.xy)*vec2(.75,1.);
  float dist=length(d);
  float front=max(0.,1.-dist/.45);
  vec2 wind=vec2(.024*t,-.107*t-travel*9.);
  vec2 p=(uv-.5)*vec2(4.,6.)+wind;
  float curl=cloud(p+vec2(0.,.031*t));
  float veil=cloud(p*1.7+vec2(-.32*t,curl*1.8)-d*front*rush*4.);
  float scale=.908+.048*smoothstep(.25,.84,intro)-.038*rush;
  vec2 q=(uv-.5)*scale*vec2(1.,.889)+.5;
  q+=vec2(.012*sin(t*.33),.043*cos(t*.22))+.018*(dragon.xy-.5);
  q+=d*front*front*(.24*rush+.14*tremor);
  // 画心首尾相接往下卷。接口两侧各留一段叠画，山形在云里换过去。
  float roll=fract(q.y-travel), join=smoothstep(.80,1.,roll);
  // 接口处坐标跳变，梯度要取自未折回的坐标，否则会采到最模糊的一层，露出横线。
  vec2 span=(river.zw-river.xy)*vec2(1.,.80), gx=dFdx(q)*span, gy=dFdy(q)*span;
  float x=clamp(q.x,.004,.996);
  vec3 col=textureGrad(sheets,vec3(mix(river.xy,river.zw,vec2(x,clamp(roll*.80+.16,.004,.996))),page),gx,gy).rgb;
  if(join>0.) col=mix(col,textureGrad(sheets,vec3(mix(river.xy,river.zw,vec2(x,clamp((roll-1.)*.80+.16,.004,.996))),page),gx,gy).rgb,join);
  vec3 cool=vec3(.044,.18,.217);
  float mist=smoothstep(.32,.95,veil)*(.34+.66*curl);
  col=col*(.86-.33*veil)+cool*mist*.8+vec3(.009,.014,.021);
  col+=vec3(.013,.082,.075)*front*(.9+2.*rush)*curl;
  float near=pow(max(0.,1.-abs(dist-.17)*10.),3.);
  col+=vec3(.42,.18,.047)*mist*(rush*near+tremor*front);
  if(fire>0.){
    float w=fire*smoothstep(.25,.93,curl+.15*veil+.12*uv.y);
    col=mix(col,col.bgr*vec3(1.04,.41,.54)+vec3(.07,.005,.001),w*.91);
    col+=vec3(.42,.064,.008)*w*smoothstep(.66,.92,veil);
  }
  if(lit>0.) col+=texture(sparks,vUv).rgb*lit*(.14+.66*mist);
  // 宣纸沿笔触绽裂。飞白、湿边与金线沿同一个不规则的断口行进。
  if(intro<.54){
    float line=.62-.39*uv.x+.032*sin(uv.x*8.);
    float f=wash(uv*vec2(147.,87.))+.55*wash(uv*vec2(611.,376.));
    float ripple=(cloud(uv*vec2(19.,9.))-.5)*.14+(f-.72)*.028;
    float cut=abs(uv.y-line+ripple)-smoothstep(.17,.51,intro)*1.16;
    float along=abs(.66-uv.x);
    float tip=max(-.35,intro-.151)*5.1;
    float edge=cut+.56*max(0.,along-tip);
    edge=max(edge,along-tip+.27*cut+ripple*.87);
    vec3 stock=texture(sheets,vec3(mix(xuan.xy,xuan.zw,uv),sheet)).rgb;
    float soak=smoothstep(.0,.34,edge-(curl-.6)*.22);
    vec3 ink=vec3(.006,.015,.027);
    vec3 leaf=mix(ink,stock*vec3(.78,.81,.84),soak);
    leaf=mix(stock*.91,leaf,smoothstep(.12,.18,intro));
    leaf+=vec3(1.2,.54,.065)*max(0.,1.-abs(edge-.01)*110.)*(.3+.9*f);
    float a=smoothstep(-.009,.002,edge);
    col=mix(col,leaf,a)+vec3(1.4,.56,.13)*exp(-abs(edge)*67.);
  }
  vec2 c=uv-.5;
  col*=clamp(1.12-.92*dot(c,c),.57,1.);
  float open=smoothstep(.0,.102,intro)*dragon.z;
  color=vec4(col*open,open);
}`;

export class PaintedGorge {
  private readonly program:Program;
  constructor(private gl:GL, private atlas:Atlas) {
    this.program=new Program(gl,FS_TRI_VS,FS);
  }
  draw(v:GorgeView, sparks:WebGLTexture|null, strength:number) {
    const river=this.atlas.get('pd-gorge').frames[0], stock=this.atlas.get('pd-xuan').frames[0];
    this.program.use()
      .tex('sheets',this.atlas.albedo,this.gl.TEXTURE_2D_ARRAY)
      .tex('sparks',sparks)
      .set('river',river.u0,river.v0,river.u1,river.v1).set('page',river.layer)
      .set('xuan',stock.u0,stock.v0,stock.u1,stock.v1).set('sheet',stock.layer)
      .set('state',v.t,v.entrance,v.flame,v.dive)
      .set('dragon',v.x/900,v.y/1200,v.opacity)
      .set('lit',sparks?strength:0).set('tremor',v.tremor).set('travel',v.travel/1200*.62);
    fullscreen(this.gl);
  }
}

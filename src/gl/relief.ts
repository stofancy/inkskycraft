// 有厚度的折面零件。与精灵共享图集和投影坐标，按关节的遮挡顺序一次提交。
import type { Atlas, SpriteInfo } from './atlas';
import { Program, type GL, type Target, type DepthTarget } from './util';
import { PLAY_W, PLAY_H } from '../types';

const VS = `#version 300 es
layout(location=0) in vec3 pos;
layout(location=1) in vec3 uv;
layout(location=2) in vec4 tint;
layout(location=3) in vec4 lamp;
layout(location=4) in vec4 sheet;
layout(location=5) in vec4 emission;
uniform vec2 size;
out vec3 p, tex;
out vec4 color, light;
out vec4 paper;
out vec4 glow;
void main(){
  p=pos; tex=uv; color=tint; light=lamp; paper=sheet;
  glow=emission;
  gl_Position=vec4((pos.xy/size*2.-1.)*vec2(1.,-1.),clamp(-pos.z/1800.,-.998,.998),1.);
}`;

const FS = `#version 300 es
precision highp float;
precision highp sampler2DArray;
uniform sampler2DArray atlas;
uniform sampler2DArray lights;
uniform bool volume;
uniform float imprint;
uniform vec4 dye, sketch, plain;
uniform float sketchPage, plainPage;
uniform vec4 source;
uniform vec4 bounce;
uniform vec4 pointLight[2], hue[2];
in vec3 p, tex;
in vec4 color, light;
in vec4 paper;
in vec4 glow;
out vec4 o;
float grain(vec2 p){
  vec3 a=fract(p.xyx*vec3(.1031,.11369,.13787));
  a+=dot(a,a.yzx+19.19);
  return fract((a.x+a.y)*a.z);
}
float fibrous(vec2 p){
  vec2 i=floor(p), f=fract(p); f=f*f*(3.-2.*f);
  return mix(mix(grain(i),grain(i+vec2(1,0)),f.x),mix(grain(i+vec2(0,1)),grain(i+1.),f.x),f.y);
}
void main(){
  // 光沿着正在翻起的甲片流动。背面翻到镜头前时让它吃到冷色反光。
  vec3 n=normalize(cross(dFdy(p),dFdx(p)));
  float side=n.z<0. ? .64:1.;
  n*=sign(n.z);
  vec3 l=normalize(vec3(-.54,-.63,.66));
  float sun=max(0.,dot(n,l));
  float rim=pow(1.-clamp(n.z,0.,1.),2.);
  float spec=pow(max(0.,dot(n,normalize(l+vec3(0.,0.,1.)))),22.);
  vec4 a=texture(atlas,tex);
  // 转动的纸偶有两张按五官对准的投影。只给需要过渡的面额外取样。
  if(glow.w<0. && paper.w>.5) {
    // 脊上的画从颈贯到尾，青墨只吃进宣纸。保留纸鳞本身的折边和纤维。
    vec3 scroll=texture(atlas,glow.xyz).rgb;
    float dye=1.-smoothstep(.15,.811,dot(scroll,vec3(.18,.72,.10)));
    a.rgb*=1.-dye*(-glow.w)*vec3(1.,.851,.714);
  } else if(glow.w<0.) {
    vec4 b=texture(atlas,glow.xyz);
    // 近颊、眉骨和鬃尖按朝向分别转入视野。覆盖同一折面时保留一层清楚的墨线。
    float approach=-glow.w;
    float slope=clamp(.76*(paper.y-.51)+.12*n.x,-.34,.34);
    float mixK=smoothstep(.46,.54,approach+slope);
    float edge=smoothstep(.16,.84,approach+.13*(b.a-a.a));
    a=mix(a,b,mix(mixK,edge,abs(a.a-b.a)));
  }
  if(a.a<(volume?.065:.006)) discard;
  vec3 lit=a.rgb*color.rgb*(vec3(.52,.59,.72)+sun*vec3(.83,.69,.51))*side;
  lit+=a.a*(vec3(1.,.77,.42)*spec*.20+vec3(.28,.51,.67)*rim*.32);
  if(volume){
    // 纸背透暖光，低处接峡谷的青色反光。保留金箔边缘，纤维不能像金属一样整面发亮。
    float graze=pow(clamp(1.-n.z,0.,1.),3.); // 归一化误差会让 n.z 略大于 1，负底数的 pow 会出坏像素
    float rimGold=max(0.,dot(n.xy,vec2(-.84,-.54)));
    lit=a.rgb*color.rgb*(vec3(.49,.59,.71)+vec3(.92,.82,.69)*sun);
    lit+=a.a*(graze*(vec3(.065,.22,.27)+vec3(1.32,.63,.16)*rimGold)+.12*spec);
  }
  if(paper.w>.5){
    // 金边的纸鳞蒙在竹篾上。稀疏的篾条透过纸背，腹侧向墨青过渡。
    vec2 uv=paper.xy;
    float width=abs(uv.y-.5);
    float shade=smoothstep(.18,.39,width);
    float blue=smoothstep(.31,.35,width);
    float fillet=1.-smoothstep(.005,.022,abs(width-.324));
    float span=uv.x-.39*width*width;
    float rib=abs(fract(3.*span+.5)-.5);
    float notch=1.-smoothstep(.022,.105,rib);
    float rim=1.-smoothstep(.0,.018,abs(rib-.06));
    float truss=abs(fract(uv.y*6.+.47+uv.x*.08)-.5);
    float splint=1.-smoothstep(.021,.071,truss);
    float knot=min(uv.x,1.-uv.x);
    float thread=1.-smoothstep(.008,.026,knot);
    float cord=1.-smoothstep(.003,.012,abs(knot-.023));
    float lantern=smoothstep(.08,.41,rib)*max(0.,1.-width*2.39);
    float depth=1.-smoothstep(-115.,68.,p.z);
    lit*=mix(vec3(1.,.993,.96),vec3(.079,.24,.305),blue);
    lit*=1.-depth*vec3(.28,.13,.053);
    lit*=1.-.22*shade-.34*notch-.094*splint;
    lit+=a.a*(fillet*.61+rim*.16)*vec3(1.,.57,.18)*(.43+.76*sun);
    lit+=a.a*vec3(.27,.108,.021)*lantern*(1.-.77*splint);
    lit=mix(lit,vec3(.51,.047,.014)*(.25+sun)*a.a,thread*.87);
    lit+=vec3(1.01,.61,.24)*cord*.64*sun*a.a;
    if(paper.w>1.) {
      vec2 q=uv-.5;
      float cut=paper.w-1.;
      // 一端顺纸纹斜撕，近看可见长短纤维。洞后还有独立深度的横箍和篾条。
      q.y+=q.x*.19+.019*sin(q.x*21.);
      float fibers=.109*fibrous(q*vec2(32.,7.))+.036*fibrous(q*vec2(107.,39.));
      float edge=length(q*vec2(.57,1.))-.301*cut+fibers;
      if(edge<0.) discard;
      lit*=mix(vec3(.31,.11,.049),vec3(1.),smoothstep(.003,.065,edge));
      lit+=a.a*vec3(1.34,.51,.12)*(1.-smoothstep(.001,.014,edge));
    }
  }
  lit+=a.a*(light.rgb+light.a*vec3(1.2,1.04,.86));
  // 卷中的原印和离纸后的立体造型共用骨架。眼睛与朱砂印最先见色。
  if (volume && imprint>0.) {
    float val=dot(a.rgb,vec3(.24,.64,.12))/max(.067,a.a);
    float tone=smoothstep(.11,.91,val+.13*(grain(p.xy)-.43));
    vec3 print=mix(vec3(.018,.017,.021),vec3(.70,.66,.57),tone);
    // 正脸另有一张没点睛的墨稿，和彩稿同位。其余纸面直接去色。
    vec2 at=(tex.xy-plain.xy)/(plain.zw-plain.xy);
    if(plainPage>=0. && abs(tex.z-plainPage)<.5 && min(at.x,at.y)>=0. && max(at.x,at.y)<=1.) {
      vec4 s=texture(atlas,vec3(mix(sketch.xy,sketch.zw,at),sketchPage));
      print=mix(print,s.rgb/max(.05,s.a)*(.66+.34*sun),smoothstep(.2,.8,s.a));
    }
    // 颜料顺着纸纹往外洇，前沿有一圈湿亮的金。
    float reach=dye.z-length(p.xy-dye.xy)+90.*(fibrous(p.xy*.021)-.5)+34.*(fibrous(p.xy*.09)-.5);
    float wet=smoothstep(-6.,46.,reach);
    lit=mix(print*a.a,lit,wet);
    lit+=a.a*dye.w*vec3(1.5,.72,.16)*exp(-abs(reach-14.)*.045);
    if(imprint>1.) {
      // 卷中那一笔从左尾扎向右首。先显焦墨，再把淡处的纸纹晕出来。
      float front=(2.-imprint)*1.77-.31;
      float bleed=front-.00092*p.x+.00048*p.y-.22*val-.27*fibrous(p.xy*.031);
      if(bleed<.04) discard;
      lit*=.5+.5*smoothstep(.02,.32,bleed);
    }
  }
  // 关节上的灯、眼、炮口使用和底色同一个曲面。限在轮廓内，外面的光晕交给泛光。
  if(glow.w>0.) lit+=texture(lights,glow.xyz).rgb*glow.w*a.a;
  if(source.w>0.) {
    // 技能扫过时，金属的高光随来光方向移动。背向光源的一侧保留暗部。
    vec3 ray=vec3(source.xy-p.xy,143.-p.z);
    float fall=max(0.,1.-dot(ray,ray)*source.z);
    vec3 dir=normalize(ray);
    float bright=max(0.,dot(n,dir));
    float glint=pow(max(0.,dot(n,normalize(dir+vec3(0.,0.,1.)))),14.);
    lit+=bounce.rgb*(a.rgb*(.26+bright*.92)+a.a*(.12*bright+glint*.5+rim*.28))*source.w*fall*fall;
  }
  // 火舌和弹着点更靠近甲面。用实际折面的高度和朝向保留光斑内的明暗。
  for(int i=0;i<2;i++){
    vec4 lamp=pointLight[i];
    if(lamp.w<=0.) continue;
    vec2 offset=lamp.xy-p.xy;
    float fall=1.-dot(offset,offset)*lamp.z;
    if(fall<=0.) continue;
    vec3 dir=normalize(vec3(offset,max(22.,126.-p.z)));
    float diffuse=max(0.,dot(n,dir));
    float shine=pow(max(0.,dot(n,normalize(dir+vec3(0.,0.,1.)))),19.);
    lit+=hue[i].rgb*lamp.w*fall*fall*
      (a.rgb*(.16+.94*diffuse)+a.a*(.08*diffuse+.43*shine+.2*rim));
  }
  if(paper.z>0.){
    // 火先沿纸缝撕开，再烧到两侧。纤维坐标固着在翻起的纸面上。
    vec2 q=paper.xy;
    float fire=abs(q.x-.5)*.7+q.y*.38+fibrous(q*vec2(7.,4.))*.21+
      fibrous(q*vec2(24.,39.))*.09-paper.z*1.11;
    if(fire<0.) discard;
    lit*=mix(vec3(.22,.11,.08),vec3(1.),smoothstep(.024,.146,fire));
    lit+=a.a*(vec3(3.3,.8,.08)*exp(-21.*fire)+vec3(2.2,1.9,.63)*exp(-83.*fire));
  }
  o=vec4(lit,a.a)*color.a;
}`;

const STRIDE=22;

/** 在每个格点写入零件坐标、纸面高度和自发光。坐标原点与挂点一致。 */
export class Relief {
  private readonly prog:Program;
  private readonly vao:WebGLVertexArrayObject;
  private readonly vbo:WebGLBuffer;
  private readonly ibo:WebGLBuffer;
  private data=new Float32Array(2304*STRIDE);
  private indices=new Uint16Array(2304*6);
  private count=0;
  private length=0;
  private ox=0; private oy=0; private zoom=1;
  private x=0; private y=0; private cs=1; private sn=0; private scale=1; private ash=0; private vellum=0;
  private sx=1; private sy=1; private glow=0;
  private lx=0; private ly=0; private fall=0; private cast=0;
  private lr=0; private lg=0; private lb=0;
  private spots=new Float32Array(8);
  private hues=new Float32Array(8);
  private fracture?:{age:number; direction:number; id:number; index:number};
  private frame!:SpriteInfo['frames'][number];
  private second?:SpriteInfo['frames'][number];
  private mix=0;
  private r=1; private g=1; private b=1; private a=1; private flash=0;

  private imprint=0;
  private stain=[0,0,0,0];
  private sketch?:[SpriteInfo['frames'][number],SpriteInfo['frames'][number]];
  private readonly inserts:{at:number; draw:()=>void}[]=[];
  private first3d=0;
  private end3d=0;
  private below=0;
  private sent=false;
  constructor(private gl:GL, readonly atlas:Atlas, private depth:DepthTarget) {
    this.prog=new Program(gl,VS,FS);
    this.vao=gl.createVertexArray()!;
    this.vbo=gl.createBuffer()!;
    this.ibo=gl.createBuffer()!;
    gl.bindVertexArray(this.vao);
    gl.bindBuffer(gl.ARRAY_BUFFER,this.vbo);
    gl.bindBuffer(gl.ELEMENT_ARRAY_BUFFER,this.ibo);
    for(const [location,n,offset] of [[0,3,0],[1,3,3],[2,4,6],[3,4,10],[4,4,14],[5,4,18]]) {
      gl.enableVertexAttribArray(location);
      gl.vertexAttribPointer(location,n,gl.FLOAT,false,STRIDE*4,offset*4);
    }
    gl.bindVertexArray(null);
  }

  /** 一段共享深度的关节。其余纸面仍按画家顺序画，近身时远侧龙爪会被胸腹遮住。 */
  volume(draw:()=>void,imprint=0) {
    this.imprint=imprint;
    if(!imprint) this.sketch=undefined;
    this.first3d=this.length;
    draw();
    this.end3d=this.length;
  }

  /** 画到这里时换别的着色器画一样东西，前后遮挡照常。volume 里面不能插。 */
  insert(draw:()=>void) { this.inserts.push({at:this.length,draw}); }

  /** 水里的倒影，要排在这一帧所有零件前面。它们画到水面的倒影图上，由水波打碎，不直接出现在画面里。 */
  mirror(draw:()=>void) { if(!this.length) { draw(); this.below=this.length; } }

  /** 把倒影画到已经绑好的目标上。 */
  reflect() {
    if(!this.below) return;
    this.ready();
    this.gl.drawElements(this.gl.TRIANGLES,this.below,this.gl.UNSIGNED_SHORT,0);
    this.gl.bindVertexArray(null);
  }

  /** 墨稿从 (x,y) 开始上色，radius 以内已经着色。ink 与 paint 是同位的两张原画。 */
  dye(x:number,y:number,radius:number,edge:number,ink:SpriteInfo['frames'][number],paint:SpriteInfo['frames'][number]) {
    this.stain=[x,y,radius,edge]; this.sketch=[ink,paint];
  }

  focus(x:number,y:number,zoom:number) {
    this.ox=x; this.oy=y; this.zoom=zoom;
  }

  illuminate(x:number,y:number,radius:number,power:number,r:number,g:number,b:number) {
    if(power<=this.cast) return;
    this.lx=x; this.ly=y; this.fall=1/(radius*radius); this.cast=power;
    this.lr=r; this.lg=g; this.lb=b;
  }

  /** 两翼同时受击时各留一个光源。单侧只保留当帧最强的火光，避免连射叠成白片。 */
  spill(x:number,y:number,radius:number,power:number,r:number,g:number,b:number) {
    const i=x<PLAY_W*.5 ? 0 : 4, p=this.spots, h=this.hues;
    const strength=power*Math.max(r,g,b);
    if(strength<=h[i+3]) return;
    p[i]=x; p[i+1]=y; p[i+2]=1/(radius*radius); p[i+3]=power;
    h[i]=r; h[i+1]=g; h[i+2]=b; h[i+3]=strength;
  }

  pose(x:number,y:number,angle:number,scale:number, tint:readonly number[], alpha:number,flash:number,ash=0,scaleY=scale,glow=0,vellum=0) {
    this.second=undefined;
    this.vellum=vellum;
    this.x=this.ox+(x-this.ox)*this.zoom; this.y=this.oy+(y-this.oy)*this.zoom;
    this.sx=scale*this.zoom; this.sy=scaleY*this.zoom;
    this.scale=Math.min(Math.abs(this.sx),Math.abs(this.sy)); this.ash=ash;
    this.cs=Math.cos(angle); this.sn=Math.sin(angle);
    this.glow=glow;
    this.r=tint[0]; this.g=tint[1]; this.b=tint[2]; this.a=alpha; this.flash=flash;
  }

  /** 临时复用断件前的曲面和材质。飞羽、挂灯独立抛出，整块翼甲沿不规则接缝裂开。 */
  detach(age:number,direction:number,id:number,shape:()=>void) {
    this.fracture={age,direction,id,index:0};
    shape();
    this.fracture=undefined;
  }

  grid(sprite:SpriteInfo,frame:number,columns:number,rows:number,vertex:(u:number,v:number)=>void) {
    const fall=this.fracture;
    if(!fall) { this.patch(sprite,frame,columns,rows,vertex); return; }
    const loose=columns<=8;
    const nx=loose ? 1 : columns>18 ? 4 : 2, ny=loose ? 1 : 2;
    for(let j=0;j<ny;j++) for(let i=0;i<nx;i++) {
      const first=this.count;
      this.patch(sprite,frame,Math.ceil(columns/nx),Math.ceil(rows/ny),(u,v)=>{
        const a=(i+u)/nx, b=(j+v)/ny;
        // 相邻断口用同一个原始纹理坐标，第一帧没有裂隙。两次剪切都固定外缘。
        const s=loose ? a : a+a*(1-a)*(.18*Math.sin(14*b+5*a)+.068*Math.sin(31*b));
        vertex(s,loose ? b : b+.32*b*(1-b)*Math.sin(21*s+3*b));
      });
      this.tumble(first,fall.age,fall.direction,fall.id+fall.index++*2.39996,loose);
    }
  }

  private tumble(first:number,t:number,side:number,seed:number,loose:boolean) {
    const d=this.data, end=this.count*STRIDE;
    let x=0,y=0,z=0;
    for(let i=first*STRIDE;i<end;i+=STRIDE) { x+=d[i]; y+=d[i+1]; z+=d[i+2]; }
    const n=this.count-first;
    x/=n; y/=n; z/=n;
    const spin=Math.sin(seed), tilt=Math.cos(seed*1.53);
    const reach=loose ? (1-Math.exp(-2.3*t))*.44 : t;
    const dx=(side*(127+69*tilt)+(x-this.x)*.8+58*spin)*reach;
    const dy=(spin*159-117+(y-this.y)*1.13)*reach+(loose?355:676)*t*t;
    const roll=t*(spin*5+1.13)*side, pitch=t*(tilt*6+3);
    const sn=Math.sin(roll), cs=Math.cos(roll), sp=Math.sin(pitch), cp=Math.cos(pitch);
    for(let i=first*STRIDE;i<end;i+=STRIDE) {
      const rx=d[i]-x, ry=d[i+1]-y, rz=d[i+2]-z;
      const up=ry*cp-rz*sp;
      d[i]=x+dx+rx*cs-up*sn; d[i+1]=y+dy+rx*sn+up*cs; d[i+2]=z+ry*sp+rz*cp;
    }
  }

  private patch(sprite:SpriteInfo, frame:number, columns:number, rows:number, vertex:(u:number,v:number)=>void) {
    const total=this.count+(columns+1)*(rows+1);
    if(total*STRIDE>this.data.length) {
      const vertices=new Float32Array(total*2*STRIDE), indices=new Uint16Array(total*12);
      vertices.set(this.data); indices.set(this.indices);
      this.data=vertices; this.indices=indices;
    }
    this.frame=sprite.frames[frame];
    const ix=this.indices;
    for(let j=0;j<=rows;j++) for(let i=0;i<=columns;i++) {
      const k=this.count;
      vertex(i/columns,j/rows);
      if(!i||!j) continue;
      const t=k-columns-1;
      ix[this.length++]=t-1; ix[this.length++]=t; ix[this.length++]=k;
      ix[this.length++]=t-1; ix[this.length++]=k; ix[this.length++]=k-1;
    }
  }

  // 共用自发光通道投第二层原画。角度贴图和贯穿龙身的山水都取自同一图集。
  project(sprite:SpriteInfo,frame:number,weight:number) {
    this.second=sprite.frames[frame];
    this.mix=weight;
  }

  point(u:number,v:number,x:number,y:number,z:number, red=0,green=0,blue=0, altU=0,altV=0, shade=1) {
    const d=this.data, f=this.frame;
    let i=this.count++*STRIDE;
    x*=this.sx; y*=this.sy;
    d[i++]=this.x+x*this.cs-y*this.sn; d[i++]=this.y+x*this.sn+y*this.cs;
    d[i++]=z*this.scale;
    d[i++]=f.u0+(f.u1-f.u0)*u; d[i++]=f.v0+(f.v1-f.v0)*v; d[i++]=f.layer;
    d[i++]=this.r*shade; d[i++]=this.g*shade; d[i++]=this.b*shade; d[i++]=this.a;
    d[i++]=red; d[i++]=green; d[i++]=blue; d[i++]=this.flash;
    d[i++]=u; d[i++]=v; d[i++]=this.ash; d[i++]=this.vellum;
    const g=f.glow, s=this.second;
    if(s) {
      d[i++]=s.u0+(s.u1-s.u0)*altU; d[i++]=s.v0+(s.v1-s.v0)*altV;
      d[i++]=s.layer; d[i]=-this.mix;
    } else if(g && this.glow>0) {
      d[i++]=g.u0+(g.u1-g.u0)*u; d[i++]=g.v0+(g.v1-g.v0)*v; d[i++]=g.layer;
      d[i]=this.glow;
    } else d[i+3]=0;
  }

  draw(scene:Target) {
    const {inserts}=this;
    if(!this.length) { for(const n of inserts) n.draw(); return; }
    // 开头的倒影只画进水面，正片从它后面开始。
    const gl=this.gl, start=this.below;
    this.ready();
    this.sent=false;
    let next=0;
    const run=(from:number,to:number)=>{
      while(next<inserts.length && inserts[next].at<=to) {
        const n=inserts[next++];
        if(n.at>from) gl.drawElements(gl.TRIANGLES,n.at-from,gl.UNSIGNED_SHORT,from*2);
        from=Math.max(from,n.at);
        n.draw();
        this.prog.use().tex('atlas',this.atlas.albedo,gl.TEXTURE_2D_ARRAY).tex('lights',this.atlas.glow,gl.TEXTURE_2D_ARRAY);
        gl.bindVertexArray(this.vao);
      }
      if(to>from) gl.drawElements(gl.TRIANGLES,to-from,gl.UNSIGNED_SHORT,from*2);
    };
    const a=this.first3d, b=this.end3d;
    if(b>a) {
      run(start,a);
      // 与碎片和雷电共用同尺寸深度缓冲。直接写当前 HDR 场景，省掉一次全屏拷贝。
      this.depth.ensure(scene.w,scene.h);
      scene.bind();
      gl.framebufferRenderbuffer(gl.FRAMEBUFFER,gl.DEPTH_ATTACHMENT,gl.RENDERBUFFER,this.depth.depth);
      gl.depthMask(true);
      gl.clearDepth(1);
      gl.clear(gl.DEPTH_BUFFER_BIT);
      gl.enable(gl.DEPTH_TEST);
      gl.depthFunc(gl.LEQUAL);
      this.prog.set('volume',1).set('imprint',this.imprint);
      if(this.imprint>0) {
        const [s,p]=this.sketch??[];
        this.prog.set('dye',this.stain[0],this.stain[1],this.stain[2],this.stain[3]).set('plainPage',p?.layer??-1);
        if(s && p) this.prog.set('sketch',s.u0,s.v0,s.u1,s.v1).set('sketchPage',s.layer).set('plain',p.u0,p.v0,p.u1,p.v1);
      }
      gl.drawElements(gl.TRIANGLES,b-a,gl.UNSIGNED_SHORT,a*2);
      this.prog.set('volume',0);
      gl.disable(gl.DEPTH_TEST);
      gl.depthMask(false);
      gl.framebufferRenderbuffer(gl.FRAMEBUFFER,gl.DEPTH_ATTACHMENT,gl.RENDERBUFFER,null);
    }
    run(Math.max(b,start),this.length);
    gl.bindVertexArray(null);
  }

  records() { return {data:this.data, count:this.count}; }
  /** 整段龙身烧光时 volume 那一段可以是空的，也要清掉，否则后面每帧都会少画开头这些面。 */
  clear() {
    this.length=this.count=this.inserts.length=this.below=this.first3d=this.end3d=0;
    this.douse();
  }

  /** 选好着色器和贴图，这一帧的顶点只传一次。 */
  private ready() {
    const gl=this.gl;
    this.prog.use().set('size',PLAY_W,PLAY_H).tex('atlas',this.atlas.albedo,gl.TEXTURE_2D_ARRAY)
      .tex('lights',this.atlas.glow,gl.TEXTURE_2D_ARRAY)
      .set('source',this.lx,this.ly,this.fall,this.cast)
      .set('bounce',this.lr,this.lg,this.lb,1)
      .set('pointLight',this.spots).set('hue',this.hues);
    gl.bindVertexArray(this.vao);
    if(this.sent) return;
    this.sent=true;
    gl.bindBuffer(gl.ARRAY_BUFFER,this.vbo);
    gl.bufferData(gl.ARRAY_BUFFER,this.data,gl.STREAM_DRAW,0,this.count*STRIDE);
    gl.bufferData(gl.ELEMENT_ARRAY_BUFFER,this.indices,gl.STREAM_DRAW,0,this.length);
  }

  private douse() {
    this.cast=this.spots[3]=this.spots[7]=this.hues[3]=this.hues[7]=0;
  }
}

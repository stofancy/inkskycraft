// 首领的手绘战场：一张底图，加上会动的云水、分层雾、看得见的灯和实物投下的影子。
// 灯和遮挡物都由战斗逻辑给出，玩家看到的明暗就是判定用的明暗。
import { FS_TRI_VS, Program, fullscreen, type GL } from './util';
import { publicURL } from '../core/assets';
import { SEA_GLSL, bindSea, type SeaLook, type SeaView } from './water-sim';

export interface ArenaLamp {
  x:number; y:number; radius:number;
  /** 线性颜色，1 左右是普通灯，3 以上会泛光。 */
  color:readonly [number,number,number];
  /** 给了 spread（弧度，半角）就是朝 angle 照的光锥，不给就是四面照的灯。 */
  angle?:number; spread?:number;
}
export interface ArenaView {
  /** public/ 下的底图路径，2:3 竖图。 */
  image:string;
  /** 正在换进来的第二张底图。mix 0～1，沿云纹化开。 */
  next?:string; mix?:number;
  t:number;
  /** 0 露出原来的关卡背景，1 完全盖住。 */
  opacity?:number;
  /** 底图往下卷过的像素。 */
  scroll?:number;
  /** 镜头平移（像素）与放大，做视差和近景。 */
  shiftX?:number; shiftY?:number; zoom?:number;
  /** 环境亮度，乘在底图上。[1,1,1] 是原画，[.3,.36,.5] 是雨夜。 */
  ambient?:readonly [number,number,number];
  /** 云海翻涌的像素幅度，用在云、烟上。 */
  billow?:number;
  /** 水面晃动与反光强度 0～1。 */
  water?:number;
  /** 这片水的脾气。「极致」画质下由显卡水面来算，water、rings 只在低一档画质下用。 */
  sea?:SeaLook;
  /** 雾量 0～1、颜色、飘动速度（像素/秒）。 */
  fog?:number; fogColor?:readonly [number,number,number]; windX?:number; windY?:number;
  /** 画面烧热的程度 0～1。 */
  heat?:number;
  lamps?:readonly ArenaLamp[];
  /** 挡光的圆。每盏灯都会在它们背后留下影子。 */
  blockers?:readonly { x:number; y:number; r:number }[];
  /** 往外推的水波或云浪。有显卡水面时画面不用它，由战斗逻辑往水里推。 */
  rings?:readonly { x:number; y:number; r:number; power:number }[];
}

export const LAMPS=8, BLOCKERS=12, RINGS=8;

const FS=`#version 300 es
precision highp float;
in vec2 vUv;
uniform sampler2D image, following, sparks;
uniform vec4 view;
uniform vec4 frame;
uniform vec4 mood;
uniform vec4 fogTint;
uniform vec3 ambient;
uniform vec2 wind;
uniform float lit;
uniform vec4 lampAt[${LAMPS}], lampHue[${LAMPS}];
uniform vec4 blocker[${BLOCKERS}], ring[${RINGS}];
uniform vec3 counts;
out vec4 color;
${SEA_GLSL}
float hash(vec2 p){ vec3 a=fract(p.xyx*vec3(.1031,.103,.0973)); a+=dot(a,a.yzx+33.33); return fract((a.x+a.y)*a.z); }
float wash(vec2 p){
  vec2 i=floor(p), f=fract(p); f=f*f*(3.-2.*f);
  return mix(mix(hash(i),hash(i+vec2(1,0)),f.x),mix(hash(i+vec2(0,1)),hash(i+1.),f.x),f.y);
}
float cloud(vec2 p){
  mat2 r=mat2(1.73,1.17,-1.17,1.73);
  float c=.55*wash(p); p=r*p; c+=.27*wash(p); p=r*p;
  return c+.13*wash(p)+.05*wash(r*p);
}
vec3 plate(sampler2D s, vec2 p){
  // 底图首尾相接往下卷，接口处叠画一段。梯度取未折回的坐标，免得采出一条横线。
  vec2 q=p/vec2(900.,1350.);
  vec2 gx=dFdx(q), gy=dFdy(q);
  float x=clamp(q.x,.003,.997), roll=fract(q.y), join=smoothstep(.86,1.,roll);
  vec3 c=textureGrad(s,vec2(x,.12+roll*.88),gx,gy*.88).rgb;
  if(join>0.) c=mix(c,textureGrad(s,vec2(x,.12+(roll-1.)*.88),gx,gy*.88).rgb,join);
  return c;
}
// 底图里画死的水纹，在水面上用低一级的图抹平，只留水色和深浅。
vec3 pool(sampler2D s, vec2 p, float soft){
  vec2 q=p/vec2(900.,1350.);
  float x=clamp(q.x,.003,.997), roll=fract(q.y), join=smoothstep(.86,1.,roll);
  vec2 gx=vec2(soft/900.,0.), gy=vec2(0.,soft/1350.);
  vec3 c=vec3(0.);
  for(int i=0;i<4;i++){
    vec2 o=(vec2(float(i&1),float(i>>1))-.5)*soft/vec2(900.,1350.);
    vec3 a=textureGrad(s,vec2(x,.12+roll*.88)+o,gx,gy).rgb;
    if(join>0.) a=mix(a,textureGrad(s,vec2(x,.12+(roll-1.)*.88)+o,gx,gy).rgb,join);
    c+=a;
  }
  return c*.25;
}
void main(){
  vec2 p=vec2(vUv.x*900.,(1.-vUv.y)*1200.);
  float t=view.x, billow=mood.x, water=mood.y, fog=fogTint.w, heat=mood.z;
  vec2 q=(p-vec2(450.,600.))/frame.z+vec2(450.,600.)+frame.xy;
  vec2 bend=vec2(0.);
  float crest=0.;
  for(int i=0;i<int(counts.z);i++){
    vec2 d=p-ring[i].xy; float r=length(d), k=(r-ring[i].z)/26.;
    float w=exp(-k*k)*ring[i].w;
    bend+=d/max(r,1.)*w*k*-15.;
    crest+=w*max(0.,1.-abs(k-.35)*1.6);
  }
  if(billow>0.){
    vec2 a=q*.0042+wind*t*.0042;
    bend+=(vec2(cloud(a+vec2(0.,t*.05)),cloud(a+vec2(7.3,-t*.04)))-.5)*billow;
  }
  float glint=0.;
  vec4 sea=vec4(0.); vec3 up=vec3(0.,0.,1.); vec2 ink=vec2(0.); float wet=0., net=1.;
  if(uSeaOn>.5) { sea=seaAt(p); up=seaNormal(sea.xy); bend=sea.xy*uSeaLook.z*.55; }
  else if(water>0.){
    vec2 a=q*vec2(.017,.043);
    float h1=wash(a+vec2(t*.42,-t*.7)), h2=wash(a*2.3+vec2(-t*.8,t*.6)), h3=wash(a*5.1+vec2(t*1.1,t*.9));
    bend+=(vec2(h1,h2)-.5)*9.*water;
    glint=pow(max(0.,1.-abs(h1+h2*.7+h3*.5-1.1)*3.),10.)*smoothstep(.42,.75,wash(q*.008+t*.1))*water;
  }
  vec2 at=q+bend-vec2(0.,view.y)+vec2(0.,75.);
  vec3 col=plate(image,at);
  if(view.w>0.){
    float edge=cloud(p*.006)*.7+wash(p*.05)*.12+p.y/1200.*.18;
    float k=smoothstep(edge-.08,edge+.08,view.w*1.16-.08);
    col=mix(col,plate(following,at),k);
    col+=vec3(.55,.78,.7)*(1.-abs(k*2.-1.))*.35*step(.001,k)*step(k,.999);
  }
  if(uSeaOn>.5){
    vec3 still=pool(image,at,17.);
    if(view.w>0.) still=mix(still,pool(following,at,17.),smoothstep(.3,.7,view.w));
    // 泛青的是水，石头、珊瑚和屋檐照旧。
    wet=smoothstep(-.01,.05,min(still.g,still.b)-still.r)*smoothstep(-.03,.03,min(col.g,col.b)-col.r);
    net=seaCaustic(p+bend);
    float shoal=smoothstep(.04,.34,dot(still,vec3(.2,.5,.3)));
    ink=seaInk(sea.xy,1.);
    vec3 body=mix(col,still,.80*uSeaLook.y+.12)*(1.+.85*ink.x);
    body*=1.+uSeaLook.x*(.25+.75*shoal)*(min(net,3.2)-.92);
    col=mix(col,body,wet);
  }
  vec2 fp=p*.0034+wind*t*.0034;
  float curl=cloud(fp*1.3+bend*.004), veil=cloud(fp*2.1+vec2(curl*1.6,-t*.02));
  float mist=smoothstep(.36,.9,veil*.62+curl*.5)*fog;
  // 灯：先算有多少光真的照到这里，影子和雾里的光柱用同一个结果。
  vec3 light=vec3(0.), shaft=vec3(0.), lampGleam=vec3(0.), depths=vec3(0.);
  for(int i=0;i<int(counts.x);i++){
    vec4 L=lampAt[i], H=lampHue[i];
    vec2 d=p-L.xy; float r=length(d), fall=max(0.,1.-r/L.z);
    if(fall<=0.) continue;
    float k=fall*fall;
    if(H.w>0.){
      float a=abs(atan(sin(atan(d.y,d.x)-L.w),cos(atan(d.y,d.x)-L.w)));
      k=(1.-smoothstep(H.w*.72,H.w,a))*(.35+.65*fall)*smoothstep(0.,24.,r);
    }
    if(k<=.001) continue;
    for(int j=0;j<int(counts.y);j++){
      vec3 B=blocker[j].xyz; vec2 b=B.xy-L.xy;
      float reach=length(b);
      if(reach<B.z*1.02) continue;
      vec2 u=b/reach; float along=dot(d,u), off=abs(dot(d,vec2(-u.y,u.x)));
      float wide=B.z*along/reach;
      k*=1.-.93*(1.-smoothstep(wide*.86,wide*1.06+3.,off))*smoothstep(reach-B.z*.2,reach+B.z*.35,along);
    }
    light+=H.rgb*k; shaft+=H.rgb*k*(H.w>0. ? 1. : .35);
    if(wet>0.){
      // 灯在浪面上碎成一片片，朝灯的浪坡才亮。
      float s=smoothstep(.12,.8,seaGlint(up,SEA_EYE,vec3(-d,H.w>0. ? 210. : 60.),H.w>0. ? 24. : 34.));
      lampGleam+=H.rgb*k*s;
      if(H.w>0.){
        // 光柱进了水：从灯那头放射出去的一条条亮纹，随水波摆动，越深越散。
        float a=atan(d.y+sea.y*60.,d.x+sea.x*60.);
        float ray=wash(vec2(a*58.,t*.35))*.6+wash(vec2(a*143.+4.,-t*.5))*.4;
        depths+=H.rgb*k*smoothstep(.35,.85,ray)*(.5+.5*min(net,2.5));
      }
    }
  }
  col*=ambient;
  col+=col/max(ambient,vec3(.12))*light*.8;
  col=mix(col,fogTint.rgb*(ambient*.8+light*.35+.08),mist*.72);
  col+=shaft*(.045+.16*mist+.05*veil);
  if(wet>0.){
    float F=seaFresnel(up,SEA_EYE);
    vec3 sky=uSeaSky*mix(1.5,.5,smoothstep(.1,.95,reflect(-SEA_EYE,up).z));
    // 倒影按坡度错开着取，浪一过就碎。
    vec4 m=texture(uSeaMirror,vUv+vec2(sea.x*62./900.,-sea.y*46./1200.));
    float keep=clamp(.84-.9*abs(sea.y)+.4*F,.3,1.)*wet;
    col=mix(col,sky*(ambient+light*.25),F*wet);
    col=col*(1.-m.a*keep)+m.rgb*keep*min(vec3(1.),ambient*1.25+light*.3);
    col+=(lampGleam*vec3(.30,.31,.30)+depths*vec3(.055,.085,.085))*wet;
    col+=(sky*ambient*.55+light*uSeaSky*.5)*ink.y*wet;
    vec2 fq=vec2(p.x,p.y-uSeaDrift);
    float grain=.6*wash(fq*vec2(.16,.22))+.4*wash(fq*.43);
    float foam=smoothstep(.40,.95,sea.z*(.45+.95*grain))*wet;
    col=mix(col,vec3(.56,.74,.74)*(ambient*.95+light*.5),foam*.72);
  }
  col+=(ambient*.55+light)*glint*vec3(.5,.6,.62)*.5;
  col+=crest*(ambient*.35+light*.6+.05)*vec3(.7,.95,.96);
  if(heat>0.){
    float w=heat*smoothstep(.28,.92,curl+.15*veil+.14*vUv.y);
    col=mix(col,col.bgr*vec3(1.04,.41,.5)+vec3(.07,.006,.001),w*.85);
    col+=vec3(.42,.07,.01)*w*smoothstep(.62,.92,veil);
  }
  if(lit>0.) col+=texture(sparks,vUv).rgb*lit*(.16+.6*mist+.4*glint+wet*.35*smoothstep(.03,.25,sea.y));
  vec2 c=vUv-.5;
  col*=clamp(1.1-.8*dot(c,c),.6,1.);
  color=vec4(col*view.z,view.z);
}`;

/** 首领底图用到时才下载，用完可以放掉，不进常驻图集。 */
export class Pictures {
  private readonly map=new Map<string,{tex:WebGLTexture; ready:boolean; wait:Promise<void>}>();
  constructor(private readonly gl:GL) {}
  load(path:string):Promise<void> { return this.entry(path).wait; }
  get(path:string):WebGLTexture|undefined { const e=this.entry(path); return e.ready ? e.tex : undefined; }
  free(path:string) {
    const e=this.map.get(path);
    if(e) { this.gl.deleteTexture(e.tex); this.map.delete(path); }
  }
  private entry(path:string) {
    let e=this.map.get(path);
    if(e) return e;
    const gl=this.gl, tex=gl.createTexture()!, image=new Image();
    e={tex,ready:false,wait:Promise.resolve()};
    this.map.set(path,e);
    const made=e;
    e.wait=new Promise(done=>{
      image.onload=()=>{
        if(this.map.get(path)===made && !gl.isContextLost()) {
          gl.bindTexture(gl.TEXTURE_2D,tex);
          gl.pixelStorei(gl.UNPACK_FLIP_Y_WEBGL,false);
          gl.pixelStorei(gl.UNPACK_PREMULTIPLY_ALPHA_WEBGL,false);
          gl.texImage2D(gl.TEXTURE_2D,0,gl.SRGB8_ALPHA8,gl.RGBA,gl.UNSIGNED_BYTE,image);
          gl.generateMipmap(gl.TEXTURE_2D);
          gl.texParameteri(gl.TEXTURE_2D,gl.TEXTURE_MIN_FILTER,gl.LINEAR_MIPMAP_LINEAR);
          gl.texParameteri(gl.TEXTURE_2D,gl.TEXTURE_WRAP_S,gl.CLAMP_TO_EDGE);
          gl.texParameteri(gl.TEXTURE_2D,gl.TEXTURE_WRAP_T,gl.CLAMP_TO_EDGE);
          made.ready=true;
        }
        done();
      };
      image.onerror=()=>{ console.warn('战场底图加载失败',path); this.map.delete(path); done(); };
      image.src=publicURL(path);
    });
    return e;
  }
}

export class Arena {
  private readonly program:Program;
  private readonly lampAt=new Float32Array(LAMPS*4);
  private readonly lampHue=new Float32Array(LAMPS*4);
  private readonly blocks=new Float32Array(BLOCKERS*4);
  private readonly waves=new Float32Array(RINGS*4);
  constructor(private readonly gl:GL, readonly pictures:Pictures) {
    this.program=new Program(gl,FS_TRI_VS,FS);
  }
  /** 底图还没到时不画，露出关卡原背景。 */
  covers(v:ArenaView) { return (v.opacity??1)>=1 && !!this.pictures.get(v.image); }
  draw(v:ArenaView, sparks:WebGLTexture|null, strength:number, sea:SeaView) {
    const image=this.pictures.get(v.image);
    if(!image) return;
    const following=v.next ? this.pictures.get(v.next) : undefined;
    const {lampAt,lampHue,blocks,waves}=this;
    const lamps=v.lamps??[], blockers=v.blockers??[], rings=v.rings??[];
    const nl=Math.min(LAMPS,lamps.length), nb=Math.min(BLOCKERS,blockers.length), nr=v.sea && sea.on ? 0 : Math.min(RINGS,rings.length);
    for(let i=0;i<nl;i++) {
      const l=lamps[i], o=i*4;
      lampAt[o]=l.x; lampAt[o+1]=l.y; lampAt[o+2]=Math.max(1,l.radius); lampAt[o+3]=l.angle??0;
      lampHue[o]=l.color[0]; lampHue[o+1]=l.color[1]; lampHue[o+2]=l.color[2]; lampHue[o+3]=l.spread??0;
    }
    for(let i=0;i<nb;i++) { const b=blockers[i], o=i*4; blocks[o]=b.x; blocks[o+1]=b.y; blocks[o+2]=b.r; }
    for(let i=0;i<nr;i++) { const r=rings[i], o=i*4; waves[o]=r.x; waves[o+1]=r.y; waves[o+2]=r.r; waves[o+3]=r.power; }
    const amb=v.ambient??[1,1,1], fog=v.fogColor??[.5,.62,.66];
    this.program.use();
    bindSea(this.program,sea);
    if(!v.sea) this.program.set('uSeaOn',0);
    this.program
      .tex('image',image).tex('following',following??image).tex('sparks',sparks)
      .set('view',v.t,v.scroll??0,v.opacity??1,following ? v.mix??0 : 0)
      .set('frame',v.shiftX??0,v.shiftY??0,v.zoom??1,0)
      .set('mood',v.billow??0,v.water??0,v.heat??0,0)
      .set('fogTint',fog[0],fog[1],fog[2],v.fog??0)
      .set('ambient',amb[0],amb[1],amb[2])
      .set('wind',v.windX??0,v.windY??0)
      .set('lit',sparks?strength:0)
      .set('counts',nl,nb,nr)
      .set('lampAt',lampAt).set('lampHue',lampHue).set('blocker',blocks).set('ring',waves);
    fullscreen(this.gl);
  }
}

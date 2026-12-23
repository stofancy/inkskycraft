// 三维件的上色方式：明暗按水墨分层，暗部偏冷，纸能透出肚里的灯，外轮廓是一圈浓淡不匀的墨线。
// 活动部位（下颚、指节、背甲、尾扇、碎石）都在顶点里弯折，同一件模型不必拆开。
import * as THREE from 'three';
import type { Model, Part } from './models';

/** 同一件模型的状态。改这里的值就行，不重新编译。 */
export interface Zone {
  flash: { value: number };
  /** 肚里灯火的亮度。石峰上是裂纹。 */
  core: { value: number };
  burn: { value: number };
  heat: { value: number };
  ghost: { value: number };
  tint: { value: THREE.Color };
  seed: { value: number };
  /** 弯折量，各部位自己解释。 */
  bend: { value: THREE.Vector4 };
}
export const zone = (seed = 0): Zone => ({
  flash: { value: 0 }, core: { value: 0 }, burn: { value: 0 }, heat: { value: 0 }, ghost: { value: 0 },
  tint: { value: new THREE.Color(1, 1, 1) }, seed: { value: seed }, bend: { value: new THREE.Vector4() },
});

/** 全身共用：时间、墨稿程度（开场还在纸上）、墨线粗细。 */
export const shared = { time: { value: 0 }, print: { value: 0 }, line: { value: 1.6 } };

const NOISE = `
float dHash(vec3 p){ p=fract(p*vec3(.1031,.11369,.13787)); p+=dot(p,p.yzx+19.19); return fract((p.x+p.y)*p.z); }
float dNoise(vec3 p){ vec3 i=floor(p),f=fract(p); f=f*f*(3.-2.*f);
  return mix(mix(mix(dHash(i),dHash(i+vec3(1,0,0)),f.x),mix(dHash(i+vec3(0,1,0)),dHash(i+vec3(1,1,0)),f.x),f.y),
    mix(mix(dHash(i+vec3(0,0,1)),dHash(i+vec3(1,0,1)),f.x),mix(dHash(i+vec3(0,1,1)),dHash(i+1.),f.x),f.y),f.z); }
`;

/** 每个部位怎么弯。p 是骨架坐标里的点：z 朝前，y 朝背脊。cut 大于 0 的地方在张开时裁掉。 */
const BEND: Record<Part, string> = {
  // x 下颚，y 鬃张开，z 鬃的摆动，w 鬃向后倒。
  head: `
    float j=smoothstep(-8.,-14.,p.y+.24*(p.z-29.))*smoothstep(4.,34.,p.z);
    if(j>0.){ vec2 q=p.yz-vec2(-6.,24.); float a=dBend.x*j, c=cos(a), s=sin(a); p.yz=vec2(-6.,24.)+vec2(q.x*c-q.y*s,q.x*s+q.y*c); }
    float r=length(p.xy), m=smoothstep(58.,118.,r)*(1.-j);
    float wave=sin(dTime*4.1-r*.052+p.y*.03+sign(p.x)*.8);
    p.xy*=1.+m*(.10*dBend.y+.018*wave);
    p.x+=m*(dBend.z*30.);
    p.z+=m*(-46.*dBend.w+24.*dBend.y+7.*wave);`,
  // x 背甲掀开，y 侧甲张开，z 摆动相位。
  body: `
    float d=smoothstep(7.,11.,p.y)*smoothstep(40.,36.,abs(p.x))*smoothstep(40.,33.,abs(p.z));
    if(dBend.x>.001){
      float g=sign(p.x)*35., a=-sign(p.x)*dBend.x*1.75*step(.5,d); vec2 q=p.xy-vec2(g,8.);
      p.xy=vec2(g,8.)+vec2(q.x*cos(a)-q.y*sin(a),q.x*sin(a)+q.y*cos(a));
      dCut=min(1.,4.*d*(1.-d))+step(.5,d)*smoothstep(3.2,1.2,abs(q.x+g));
    }
    float w=smoothstep(39.,52.,abs(p.x));
    p.x+=sign(p.x)*w*(15.*dBend.y); p.y+=w*(16.*dBend.y+3.2*sin(dTime*5.2+dBend.z)); `,
  // x 握紧，y 张开。以掌心为圆心向下卷。
  claw: `
    vec2 q=p.xz-vec2(0.,34.); float r=length(q), k=max(0.,r-25.);
    if(k>0. && p.z>14.){ vec2 u=q/r; float a=k*(.0125*dBend.x-.0035*dBend.y), l=a==0.?k:sin(a)/a*k, h=a==0.?0.:(1.-cos(a))/a*k;
      float y=p.y; p.xz=vec2(0.,34.)+u*(25.+l-y*sin(a)); p.y=y*cos(a)-h; }`,
  arm: '',
  // x 展开，y 惯性偏摆，z 起伏。
  tail: `
    float k=smoothstep(40.,250.,p.z), a=atan(p.x,p.z)*(1.+dBend.x)*1.+dBend.y*k*1.1+.05*sin(dTime*3.3-p.z*.02); float r=length(p.xz);
    if(p.z>30.){ float e=smoothstep(30.,60.,p.z); a=mix(atan(p.x,p.z),a,e); p.x=r*sin(a); p.z=r*cos(a); }
    p.y+=k*k*(26.*sin(dTime*2.9-p.x*.02)*dBend.z+10.);`,
  // x 碎开后的秒数，y 倒向哪边。
  peak: `
    if(dBend.x>0.){ float t=dBend.x, h=fract(shard.w*7.3), a=t*(2.+5.*h)*(h>.5?1.:-1.); vec3 q=p-shard.xyz; q*=max(0.,1.-dShell*2.4*t)*(1.-.25*min(1.,t));
      q.xy=mat2(cos(a),sin(a),-sin(a),cos(a))*q.xy; a*=.7; q.yz=mat2(cos(a),sin(a),-sin(a),cos(a))*q.yz;
      vec3 o=normalize(vec3(shard.x,shard.y*.4+30.,shard.z)+.01);
      float e=1.-exp(-t*2.6);
      p=shard.xyz+q+o*e*(70.+120.*shard.w)+vec3(dBend.y*90.*e,0.,60.*e)-vec3(0.,1.,.55)*250.*t*t; }`,
};
const VARY = 'varying vec3 dLocal; varying vec3 dWorld; varying float dCut;\n';
const bender = (part: Part) => `uniform vec4 dBend; uniform float dTime;${part === 'peak' ? 'attribute vec4 shard; uniform float dShell;' : ''}
vec3 dDeform(vec3 p){ ${BEND[part]} return p; }\n`;
const uniforms = (z: Zone) => ({
  dFlash: z.flash, dCore: z.core, dBurn: z.burn, dHeat: z.heat, dGhost: z.ghost, dSeed: z.seed, dTint: z.tint, dBend: z.bend,
  dTime: shared.time, dPrint: shared.print, dLine: shared.line,
});
const PARS = VARY + 'uniform float dFlash,dCore,dBurn,dHeat,dGhost,dSeed,dTime,dPrint; uniform vec3 dTint;' + NOISE;
const DISSOLVE = `
  if(dCut>.5) discard;
  float dFire=9.;
  if(dBurn>0.){ vec3 q=dLocal*.031+dSeed*7.;
    dFire=dNoise(q)*.62+dNoise(q*3.7)*.27+dNoise(q*11.)*.11-dBurn*1.22+.1; if(dFire<0.) discard; }
  if(dPrint>1.){
    // 卷中那一笔从左尾扎向右首。
    vec2 q=vec2(dWorld.x+450.,600.-dWorld.y);
    if((2.-dPrint)*1.77-.31-.00092*q.x+.00048*q.y-.27*dNoise(vec3(q*.031,1.))-.1<.04) discard;
  }`;
/** 直射光分两层晕开，边界由纸纹打散。背光处仍留体积。 */
const WASH = THREE.ShaderChunk.lights_physical_pars_fragment.replace('vec3 irradiance = dotNL * directLight.color;', `
  float wash=dotNL+.13*(dNoise(dLocal*.11)-.5)+.06*(dNoise(dLocal*.6)-.5);
  float tone=.30*smoothstep(-.02,.20,wash)+.42*smoothstep(.28,.48,wash)+.28*smoothstep(.66,.96,wash);
  vec3 irradiance = mix(dotNL,tone,.55) * directLight.color;`)
  // 高光仍按真实夹角算，分层只作用在漫反射上。
  .replace(/directSpecular \+= irradiance/g, 'directSpecular += dotNL * directLight.color');

function shape(s: THREE.WebGLProgramParametersWithUniforms, part: Part) {
  s.vertexShader = VARY + bender(part).replace('vec3 dDeform', 'vec3 dDeform') + s.vertexShader
    // 法线跟着弯折走：沿表面取两个近点，一起弯过去再叉乘。
    .replace('#include <beginnormal_vertex>', `#include <beginnormal_vertex>
      dCut=0.; vec3 dt1=normalize(cross(objectNormal,abs(objectNormal.y)<.9?vec3(0.,1.,0.):vec3(1.,0.,0.))), dt2=cross(objectNormal,dt1);
      vec3 dp0=dDeform(position); float dKeep=dCut;
      objectNormal=normalize(cross(dDeform(position+dt1*.4)-dp0,dDeform(position+dt2*.4)-dp0)+objectNormal*1e-5); dCut=dKeep;`)
    .replace('#include <begin_vertex>', 'vec3 transformed=dp0; dLocal=position;')
    .replace('#include <project_vertex>', '#include <project_vertex>\ndWorld=(modelMatrix*vec4(transformed,1.)).xyz;');
}

function relic(z: Zone, part: Part) {
  return (s: THREE.WebGLProgramParametersWithUniforms) => {
    Object.assign(s.uniforms, uniforms(z));
    shape(s, part);
    s.fragmentShader = PARS + s.fragmentShader.replace('void main() {', 'void main() {' + DISSOLVE)
      .replace('#include <lights_physical_pars_fragment>', WASH)
      .replace('#include <map_fragment>', `#include <map_fragment>
        // 模型自带的颜色稍褪，再按材质把纸推亮、铁压黑、朱漆提纯。
        float luma=dot(diffuseColor.rgb,vec3(.3,.59,.11)), hue=max(max(diffuseColor.r,diffuseColor.g),diffuseColor.b)-min(min(diffuseColor.r,diffuseColor.g),diffuseColor.b);
        float paperM=smoothstep(.24,.46,luma)*smoothstep(.62,.30,hue/max(.001,max(diffuseColor.r,.05)));
        float redM=smoothstep(.10,.28,diffuseColor.r-1.7*diffuseColor.g)*step(diffuseColor.b,diffuseColor.r*.5);
        diffuseColor.rgb=mix(diffuseColor.rgb,diffuseColor.rgb*vec3(1.12,1.07,.98)+.03,paperM);
        diffuseColor.rgb=mix(diffuseColor.rgb,vec3(diffuseColor.r*1.25,diffuseColor.g*.6,diffuseColor.b*.5),redM);`)
      .replace('#include <roughnessmap_fragment>', `#include <roughnessmap_fragment>
        roughnessFactor=mix(clamp(roughnessFactor,.36,.85),.88,paperM);`)
      .replace('#include <metalnessmap_fragment>', '#include <metalnessmap_fragment>\nmetalnessFactor*=1.-paperM;')
      .replace('#include <opaque_fragment>', `
        outgoingLight*=dTint;
        float grazing=1.-abs(dot(normalize(vNormal),normalize(vViewPosition)));
        float veil=.45+.55*dNoise(dLocal*.07+vec3(0.,0.,dTime*-.9));
        // 灯火从宣纸里透出来，也从铜件之间的暗缝里漏出来。
        float seam=smoothstep(.085,.012,luma)*(1.-paperM);
        vec3 lamp=mix(vec3(1.25,.50,.10),vec3(1.7,.32,.05),dHeat);
        outgoingLight+=lamp*dCore*(paperM*diffuseColor.rgb*${part === 'head' ? '.05' : '.17'}*veil*(1.-.4*grazing)+seam*${part === 'head' ? '.07' : '.16'}*veil);
        outgoingLight+=vec3(.55,.80,.82)*pow(grazing,3.5)*.16;
        ${part === 'head' ? `
        // 琥珀眼珠自己发光。
        float eye=smoothstep(10.5,6.5,length(vec2(abs(dLocal.x)-30.,(dLocal.y-39.)*1.25)))*(1.-paperM)*smoothstep(33.,40.,dLocal.z);
        eye*=smoothstep(.10,.34,diffuseColor.r-diffuseColor.b*2.)*smoothstep(.75,.55,diffuseColor.g/max(.01,diffuseColor.r));
        outgoingLight+=vec3(3.4,1.35,.18)*eye*(.6+dCore*1.6);
        // 喉咙深处的炉火。
        float throat=smoothstep(23.,6.,length(vec2(dLocal.x,(dLocal.y+38.)*.8)))*smoothstep(44.,8.,dLocal.z)*(1.-paperM);
        float churn=dNoise(vec3(dLocal.xy*.12+vec2(0.,-dTime*3.),dTime*2.));
        outgoingLight+=mix(vec3(1.8,.35,.03),vec3(5.,3.1,1.2),smoothstep(.35,.75,churn))*throat*dHeat*1.5;` : ''}
        // 越低的身段越沉进峡谷的青雾里，前后两圈龙身才分得开。
        float sink=smoothstep(40.,-170.,dWorld.z);
        outgoingLight=mix(outgoingLight,outgoingLight*vec3(.40,.60,.68)+vec3(.006,.026,.032),sink*.82);
        if(dBurn>0.) outgoingLight=outgoingLight*mix(vec3(.16,.09,.07),vec3(1.),smoothstep(.02,.20,dFire))
          +vec3(5.2,1.25,.14)*exp(-26.*max(0.,dFire))+vec3(2.6,2.1,.8)*exp(-90.*max(0.,dFire));
        outgoingLight+=dFlash*(vec3(1.25,1.02,.72)*(.3+diffuseColor.rgb));
        if(dPrint>0.){
          // 还没离开纸面时，它只是一幅白描：纸色留白，暗部是墨，朱漆先见红。
          float l=dot(outgoingLight,vec3(.3,.6,.1)), t=smoothstep(.05,.62,l+.16*(dNoise(dWorld*.21)-.5));
          vec3 pic=mix(mix(vec3(.035,.030,.033),vec3(.80,.63,.43),t),vec3(.62,.07,.025),.8*redM);
          outgoingLight=mix(outgoingLight,pic,clamp(dPrint,0.,1.));
        }
        diffuseColor.a=1.;
        #include <opaque_fragment>
        gl_FragColor*=1.-dGhost;`);
  };
}

function rock(z: Zone, shell: number) {
  return (s: THREE.WebGLProgramParametersWithUniforms) => {
    Object.assign(s.uniforms, uniforms(z), { dShell: { value: shell } });
    shape(s, 'peak');
    s.fragmentShader = PARS + 'uniform vec4 dBend;\n' + s.fragmentShader
      .replace('#include <lights_physical_pars_fragment>', WASH)
      .replace('#include <map_fragment>', `#include <map_fragment>
        float luma=dot(diffuseColor.rgb,vec3(.3,.59,.11));
        // 石青石绿：灰白的地方染成苔色，朝天的面更绿，石壁更青。
        float pale=smoothstep(.16,.42,luma)*smoothstep(.45,.15,(max(diffuseColor.r,diffuseColor.g)-diffuseColor.b)/max(.02,max(diffuseColor.r,diffuseColor.g)));
        diffuseColor.rgb=mix(diffuseColor.rgb*vec3(.95,1.12,1.14)*1.25,mix(vec3(.10,.27,.19),vec3(.42,.50,.36),smoothstep(.3,.8,luma)),pale*.8);
        // 松针压成深青，不抢弹色。
        float leaf=smoothstep(.02,.12,diffuseColor.g-max(diffuseColor.r,diffuseColor.b));
        diffuseColor.rgb=mix(diffuseColor.rgb,vec3(.05,.16,.125)*(.45+2.2*luma),leaf*.85);`)
      .replace('#include <opaque_fragment>', `
        // 裂纹先是黑的，越深越透出烧红的石心。
        vec3 q=dLocal*.026+dSeed; q+=.55*(dNoise(q*2.3)-.5);
        float vein=min(abs(dNoise(q)-.5),abs(dNoise(q*1.9+7.)-.5)*1.3), wide=.004+.030*dCore;
        float crack=smoothstep(wide,wide*.35,vein)*smoothstep(.02,.2,dCore);
        outgoingLight=mix(outgoingLight,vec3(.012,.010,.012),smoothstep(wide*2.2,wide*.8,vein)*min(1.,dCore*3.)*.85);
        outgoingLight+=vec3(3.6,1.05,.16)*crack*dHeat*(.55+.45*sin(dTime*7.+dLocal.y*.06))*dCore;
        outgoingLight+=dFlash*vec3(.9,.62,.34)*(.25+diffuseColor.rgb);
        // 山脚化进江雾，不露出切平的底。
        float mist=dBend.x>0. ? 1.-smoothstep(1.0,1.7,dBend.x) : smoothstep(-330.,-150.,dLocal.y+34.*(dNoise(vec3(dLocal.xz*.03,dTime*.25))-.5));
        float haze=smoothstep(-20.,-290.,dLocal.y);
        outgoingLight=mix(outgoingLight,vec3(.155,.250,.262),haze*.62*step(dBend.x,0.));
        diffuseColor.a=1.;
        #include <opaque_fragment>
        gl_FragColor=vec4(gl_FragColor.rgb*mist,mist)*(1.-dGhost);`);
  };
}

const depthMaterial = (z: Zone, part: Part, shell = 1) => {
  const m = new THREE.MeshDepthMaterial({ depthPacking: THREE.RGBADepthPacking });
  m.onBeforeCompile = s => {
    Object.assign(s.uniforms, uniforms(z), { dShell: { value: shell } });
    s.vertexShader = 'varying float dCut;' + bender(part) + s.vertexShader.replace('#include <begin_vertex>', 'dCut=0.; vec3 transformed=dDeform(position);');
    s.fragmentShader = 'varying float dCut;\n' + s.fragmentShader.replace('void main() {', 'void main() { if(dCut>.5) discard;');
  };
  m.customProgramCacheKey = () => 'mokong-depth-' + part;
  return m;
};

/** 一件模型挂上自己的状态。所有同类件共用贴图与着色程序。 */
export function mount(model: Model, part: Part, z: Zone): THREE.Group {
  const g = new THREE.Group(), stone = part === 'peak';
  const m = new THREE.MeshStandardMaterial({ map: model.map, roughnessMap: model.rough, metalnessMap: stone ? null : model.rough, roughness: 1, metalness: stone ? 0 : 1, side: THREE.DoubleSide });
  if (stone) { m.blending = THREE.NoBlending; }
  m.onBeforeCompile = stone ? rock(z, 1) : relic(z, part);
  m.customProgramCacheKey = () => 'mokong-' + part;
  const mesh = new THREE.Mesh(model.geometry, m);
  mesh.castShadow = mesh.receiveShadow = true; mesh.frustumCulled = false;
  mesh.customDepthMaterial = depthMaterial(z, part);
  g.add(mesh);
  if (stone) return g;
  const ink = new THREE.MeshBasicMaterial({ side: THREE.BackSide });
  ink.onBeforeCompile = s => {
    Object.assign(s.uniforms, uniforms(z));
    s.vertexShader = VARY + 'uniform float dLine,dSeed;' + NOISE + bender(part) + s.vertexShader
      .replace('#include <begin_vertex>', 'dCut=0.; vec3 transformed=dDeform(position); dLocal=position;')
      .replace('#include <project_vertex>', `
        vec3 vn=normalize(normalMatrix*normal);
        vec4 mvPosition=modelViewMatrix*vec4(transformed,1.);
        mvPosition.xyz+=vn*dLine*(.42+1.15*dNoise(position*.047+dSeed));
        gl_Position=projectionMatrix*mvPosition;
        dWorld=(modelMatrix*vec4(position,1.)).xyz;`);
    s.fragmentShader = PARS + s.fragmentShader.replace('void main() {', 'void main() {' + DISSOLVE).replace('#include <opaque_fragment>', `
        outgoingLight=mix(vec3(.030,.021,.019),vec3(.012,.011,.015),dPrint)+vec3(2.6,.7,.09)*exp(-19.*max(0.,dFire))*step(.001,dBurn);
        diffuseColor.a=1.;
        #include <opaque_fragment>
        gl_FragColor*=1.-dGhost;`);
  };
  ink.customProgramCacheKey = () => 'mokong-ink-' + part;
  const hull = new THREE.Mesh(model.hull, ink);
  hull.frustumCulled = false;
  g.add(hull);
  return g;
}

/** 山体崩开后的实心石块，平时不画。 */
export function rubble(z: Zone, geometry: THREE.BufferGeometry): THREE.Mesh {
  const m = new THREE.MeshStandardMaterial({ color: 0x3a4f4c, roughness: .95, flatShading: true });
  m.onBeforeCompile = rock(z, 0);
  m.customProgramCacheKey = () => 'mokong-rubble';
  const mesh = new THREE.Mesh(geometry, m);
  mesh.castShadow = mesh.receiveShadow = true; mesh.frustumCulled = false; mesh.visible = false;
  mesh.customDepthMaterial = depthMaterial(z, 'peak', 0);
  return mesh;
}

/** 掀开背甲后露出来的炉心。 */
export function furnace(z: Zone) {
  const m = new THREE.MeshBasicMaterial();
  m.onBeforeCompile = s => {
    Object.assign(s.uniforms, uniforms(z));
    s.vertexShader = 'varying vec3 dLocal; varying vec3 dView;\n' + s.vertexShader.replace('#include <begin_vertex>', '#include <begin_vertex>\ndLocal=position; dView=normalize(normalMatrix*normal);');
    s.fragmentShader = 'varying vec3 dLocal; varying vec3 dView; uniform float dCore,dTime,dPrint,dSeed;' + NOISE + s.fragmentShader.replace('#include <opaque_fragment>', `
      vec2 g=dLocal.xz*.055+vec2(dSeed,-dTime*1.7);
      float churn=dNoise(vec3(g*2.1,dTime*1.3))*.6+dNoise(vec3(g*5.3,dTime*2.1))*.4;
      outgoingLight=mix(vec3(1.6,.42,.05),vec3(4.6,3.0,1.3),smoothstep(.30,.66,churn+.25*dView.z))*(.25+1.0*dCore)*(1.-min(1.,dPrint));
      #include <opaque_fragment>`);
  };
  m.customProgramCacheKey = () => 'mokong-furnace';
  return m;
}

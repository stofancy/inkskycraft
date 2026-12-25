// 动态光带：每段一个四角实例；拐点共享法线，光源仍按中心线记录。
import { PLAY_H, PLAY_W } from '../types';
import { Program, type GL } from './util';
import { CONTACT_FS } from './contact';

export enum RS {
  AuraFire = 11,     // 朱雀羽流
  Lightning = 12,    // 雷芯
  InkArrow = 14,     // 法字飞行的墨底
  MantraLightning = 18,
  SparkBolt = 20,
  WaterBody = 21,
  Writing = 22,    // 玩家运笔与纸上余墨
  InkWall = 23,    // 保留原笔锋的接弹墨墙
  InkDrop = 24,    // 起笔积墨与散点
  InkWash = 25,    // 宣纸渗墨
  Contact = 26,    // 受击点的短促火舌、水花和电离
  DragonFire = 28, // 纸龙吐息，实弹之间的焰舌与蓄势时的火线
  InkFire = 29,    // 朱笔留下的火墨：焦墨里一线熔金，两侧窜小火
  Current = 27,    // 青光束的流纹与浪脊
  Beam = 0,        // 激光（加色）
  Wall = 1,        // 招式描金
  Brush = 2,       // 招式朱砂飞白
  Trail = 3,       // 拖尾（加色，沿 u 渐隐）
  Warn = 4,        // 预警虚线（加色）
  InkTrail = 5,    // 墨色拖尾（混合）
  Bolt = 6,        // 雷主干：飞白干笔断续（加色）
  Glow = 7,        // 纯软辉光（加色）
  Calligraphy = 8, // 朱墨笔锋：沿程飞白，实色混合
  Surf = 10,       // 水浪：湿墨与碎白沫
  InkHalo = 9,     // 湿墨环：纤维边与向外渗化
}

const VS = `#version 300 es
layout(location=0) in vec4 aStart; // 起点左、右两角
layout(location=1) in vec4 aEnd;   // 终点左、右两角
layout(location=2) in vec4 aC;     // rgba
layout(location=3) in vec4 aPath;  // 起止弧长、样式、全长
uniform vec2 uView;
out vec2 vUV;
out vec4 vCol;
flat out float vStyle;
out float vLen;
void main() {
  bool start = gl_VertexID < 2;
  bool left = (gl_VertexID & 1) == 0;
  vec4 pair = start ? aStart : aEnd;
  vec2 p = left ? pair.xy : pair.zw;
  gl_Position = vec4(p.x / uView.x * 2.0 - 1.0, 1.0 - p.y / uView.y * 2.0, 0.0, 1.0);
  vUV = vec2(start ? aPath.x : aPath.y, left ? -1.0 : 1.0);
  vCol = aC;
  vStyle = aPath.z;
  vLen = aPath.w;
}`;

const FS = `#version 300 es
precision highp float;
in vec2 vUV;
in vec4 vCol;
flat in float vStyle;
in float vLen;
uniform float uTime;
out vec4 o;
float hash(vec2 p) { vec3 p3 = fract(vec3(p.xyx) * 0.1031); p3 += dot(p3, p3.yzx + 33.33); return fract((p3.x + p3.y) * p3.z); }
float noise(vec2 p) { vec2 i = floor(p), f = fract(p); vec2 u = f * f * (3.0 - 2.0 * f);
  return mix(mix(hash(i), hash(i + vec2(1, 0)), u.x), mix(hash(i + vec2(0, 1)), hash(i + vec2(1, 1)), u.x), u.y); }
${CONTACT_FS}
void main() {
  float v = vUV.y;
  float u = vUV.x;
  int s = int(vStyle + 0.5);
  vec3 c = vCol.rgb;
  float A = vCol.a;
  if (s == 28) {
    // 焰心向外喷出，烟的速度较慢。笔程补上被消掉的那一段，断口两端的焰纹继续往前走。
    float t=c.r, x=u+abs(c.b), side=c.g;
    float advect=.017*x-7.3*t;
    vec2 p=vec2(advect+side*19., v*2.24);
    float gust=noise(p*.82+vec2(t*1.8,side));
    float curl=noise(p*vec2(1.53,2.75)+2.4*gust+vec2(-1.3*t,.8*t));
    float fiber=noise(p*vec2(3.9,8.3)+curl*3.+vec2(2.6*t,0.));
    float flow=.63*(gust-.5)+.38*(curl-.5);
    float q=v+flow*min(1.,x*.009);
    float cover=1.-smoothstep(.79,1.,abs(v));
    if(c.b<0.) {
      // 吐息之前，烟丝往龙口收，亮线固定在实弹路径上。
      float spark=pow(max(0.,sin(.046*x+13.*t+side)),8.);
      float wick=exp(-abs(v)*24.);
      float veil=exp(-abs(q)*5.)*(.3+.7*curl);
      float glint=exp(-abs(q-.29*side)*46.)*fiber;
      float a=A*cover*(wick+.37*veil+glint*.76);
      vec3 gold=vec3(1.65,.27,.045)+vec3(1.1,.83,.26)*(spark+glint);
      o=vec4(gold*a,a*.83);
    } else {
      float taper=smoothstep(0.,27.,u)*smoothstep(0.,49.,vLen-u);
      float edge=abs(q)+.29*(.5-fiber)+.28*(.5-curl)+.32*(1.-taper);
      float hot=1.-smoothstep(.04,.49,edge);
      float tongue=1.-smoothstep(.27,.68,edge);
      float smoke=(1.-smoothstep(.38,.96,edge))*.83;
      float spark=smoothstep(.72,.91,fiber)*smoothstep(.41,.75,curl);
      float seam=exp(-abs(edge-.49)*28.)*(.44+.8*fiber);
      vec3 burn=mix(vec3(.019,.012,.019),vec3(1.08,.049,.002),tongue);
      burn+=vec3(1.63,.71,.03)*(hot+seam*.79+spark*1.81);
      burn+=vec3(.67,.88,.42)*pow(hot,4.);
      float a=A*cover*clamp(smoke+spark+.33*tongue,0.,1.);
      o=vec4(burn*a,a);
    }
  } else if (s == 29) {
    // 色槽传入纸纹偏移、余下的火候、是否首尾相接。带子留了三倍宽，多出来的给火舌。
    float x = u + c.r, live = c.g;
    float ends = max(c.b, smoothstep(0., 52., u) * smoothstep(0., min(96., vLen * .42) + .01, vLen - u));
    float q = v * 3. - (noise(vec2(x * .013, 3.)) - .5) * .7, side = q < 0. ? 0. : 41.;
    float fibre = noise(vec2(x * .034, q * 5.5)), tooth = noise(vec2(x * .30, q * 6.));
    float r = (.50 + .34 * noise(vec2(x * .024, 8.))) * (.10 + .90 * ends);
    float soot = (1. - smoothstep(r - .10, r + .10, abs(q) + (tooth - .5) * .34)) * smoothstep(.12, .42, fibre + .7 * (r - abs(q)));
    // 火从墨缝里往外窜。两侧各烧各的，每处的火势自己涨落，不沿全长连成等宽的带子。
    float t = uTime * 3.4, gust = noise(vec2(x * .019 - uTime * .8, 5. + side));
    float roll = noise(vec2(x * .042 + side + t * .4, abs(q) * 1.9 - t));
    float lick = noise(vec2(x * .12 + side - t * .5 + roll * 2.2, abs(q) * 3.2 - t * 1.9));
    float reach = (.16 + 1.9 * smoothstep(.42, .90, gust)) * (.4 + .6 * live) * ends + .02;
    float e = abs(q) / reach + (roll - .5) * 1.1 + (lick - .5) * .9;
    float flame = (1. - smoothstep(.40, .74, e)) * live, heart = (1. - smoothstep(-.10, .30, e)) * live;
    // 笔芯里一线熔金，断断续续，顺着笔路一阵阵地亮。
    float vein = abs(q + (noise(vec2(x * .036, 1.)) - .5) * .9 + (noise(vec2(x * .13, 4.)) - .5) * .22);
    float melt = smoothstep(.30, .58, noise(vec2(x * .052, 12.)) + .25 * (gust - .3)) * ends;
    float pulse = .40 + 1.3 * pow(noise(vec2(x * .030 - uTime * 3.2, 2.)), 2.);
    float gold = exp(-pow(vein / (.035 + .075 * gust), 2.)) * melt, glow = exp(-vein * 7.) * melt;
    vec3 fire = mix(vec3(.62, .045, .004), vec3(1.25, .30, .014), smoothstep(.72, .20, e));
    fire = mix(fire, vec3(1.75, .78, .085), heart);
    float cover = (1. - smoothstep(.84, 1., abs(v))) * A;
    float a = max(soot * .94, flame * .86);
    vec3 col = mix(vec3(.012, .009, .009), fire, flame) * a;
    col += (vec3(2.2, .98, .13) * gold * 1.2 + vec3(.80, .15, .008) * glow * .5) * pulse * live;
    o = vec4(col * cover, a * cover);
  } else if (s == 27) {
    // 水束以枪口为原点。长波向上推进，浓墨绕过光芯，蓄满后才汇成完整的金色细线。
    float x = u*.023 - c.r*12.;
    float grain = noise(vec2(x*.62,v*6. + x*.32));
    float swirl = .16*sin(x*.64) + .24*(grain-.5);
    float across = v + swirl;
    float water = noise(vec2(x*.41 + grain,across*3.6));
    float edge = abs(across) + .31*(water-.5);
    float ridge = exp(-27.*abs(across-.57+.32*water));
    float crest = exp(-38.*abs(across+.29+.35*(grain-.4)));
    float ivory = smoothstep(.6,.92,water+.4*grain);
    float core = exp(-v*v*(18.+24.*c.g));
    float a = A*(1.-smoothstep(.39,.89,edge))*(1.-smoothstep(.76,1.,abs(v)));
    vec3 jade = mix(vec3(.003,.044,.074), vec3(.025,.57,.48), water*water);
    vec3 wave = jade + vec3(.43,.95,.74)*ridge + vec3(.66,1.13,.94)*crest*ivory;
    vec3 bright = wave + vec3(.065,.81,.64)*core*(.55+.36*grain+.22*c.b);
    o = vec4(bright*a, a*(.76+.16*ivory));
  } else if (s == 26) {
    o = contactLight(vec2(2.*u/max(vLen,1.) - 1., v), c, A);
  } else if (s == 25) {
    float x = u + c.r;
    // 两层流痕在纸纤维处断续。水的外沿比饱墨走得更远，干后留下不完整的墨线。
    float swirl = noise(vec2(x * .016, v * 2.)) - .5;
    vec2 p = vec2(x * .053, v * 3.3 + .67 * swirl);
    float fibre = noise(p * vec2(4., 5.));
    float tooth = hash(floor(vec2(x * .65, v * 46.)));
    float water = .52 * noise(p) + .28 * fibre + .2 * tooth;
    float tip = smoothstep(0., min(67., vLen * .4), vLen-u);
    float reach = abs(v + .12 + .28 * swirl) + .35 * (.5 - water);
    float edge = (.34 + .11*c.g + .24*water + .19*swirl) * (.23 + .77*tip);
    float seam = 1. - smoothstep(.0, .085, abs(reach - edge));
    float wet = 1. - smoothstep(.09, edge + .22, reach);
    float a = (.61 * wet + .43 * seam * water) * A * tip;
    a *= (.48 + .66 * water) * (1. - smoothstep(.79, .98, abs(v)));
    vec3 tint = mix(vec3(.29,.32,.30), vec3(.018,.041,.048), .75*wet+.24*seam);
    o = vec4(tint * a, a);
  } else if (s == 22 || s == 23) {
    // u 为笔程，v 沿法线。色槽传入纸纹偏移、洇开量和试炼接通标志。
    // 不用帧时间或总长驱动噪声，拖画和成墙时已落下的毛束都留在原处。
    float x = u + c.r;
    float load = 1. - smoothstep(8., 89., u);
    float lift = 1. - smoothstep(0., min(74., .46 * vLen) + .01, vLen - u);
    float drag = noise(vec2(x * .011, 5.3)) - .5;
    float turn = noise(vec2(x * .027, 2.4)) - .5;
    float radius = (.49 + .08 * load + .26 * drag + .12 * turn) * (1. - .94 * lift);
    float offset = (.19 * turn + .21 * drag + .09 * lift) * (1. - lift);
    float across = (v - offset) / radius;
    float bundle = noise(vec2(x * .014, across * 3.1 + turn));
    float hair = noise(vec2(x * .031, across * 8. + bundle + .63 * turn));
    float paper = noise(vec2(x * .20, v * 7.));
    float grain = hash(floor(vec2(x * .76, v * 29.)));
    float border = abs(v - offset) - radius + .17 * (.5 - bundle)
                  + .10 * (.5 - paper) + .05 * (.5 - grain);
    float dry = smoothstep(.18, .86, abs(across + .21 + .56*turn)) * (1. - .86 * load);
    float strand = noise(vec2(x * .019, 11. * across + .72 * bundle + .69 * turn));
    float gaps = smoothstep(.31, .63, .42*hair + .33*bundle + .25*strand + .11*(grain-.5));
    float streak = smoothstep(.7, .98, strand + .21*(hair-.5)) * smoothstep(23., 136., u);
    float ink = (1. - smoothstep(-.045, .028, border)) * mix(1., gaps, dry) * (1.-.68*streak);
    // 水先渗入纸纤维，墨粒停在毛束和水痕边缘。淡纸色衬出暗景中的断锋。
    float spread = (.14 + .22 * paper + .16 * c.g) * (1. - .87 * lift);
    float wet = 1. - smoothstep(-.04, spread, border);
    float rim = smoothstep(.04, .14, border) * (1. - smoothstep(.14, .33, border)) * (1. - lift) * paper;
    float alpha = ink + (1. - ink) * (.34 * wet + .21 * rim) * (1. - .7 * dry);
    alpha *= A * (1. - smoothstep(.85, 1., abs(v))) * smoothstep(0., 4., vLen - u);
    vec3 soot = mix(vec3(.008,.011,.012), vec3(.085,.119,.116),
                    smoothstep(.35, 1., across + .4 * (1. - bundle)) * (.52 + .48 * paper));
    vec3 pigment = mix(vec3(.69,.64,.48), soot, max(ink, .79 * wet));
    if (s == 23 || c.b > .5) {
      // 墨墙的矿色附着在断毫、飞白之间，保留本色的墨骨。接通试炼的提示更亮。
      float moss = noise(vec2(x*.028 + .37*hair, 6.5 + .46*across));
      float trace = smoothstep(.21,.75,.5*moss + .32*hair + .18*paper);
      float edge = smoothstep(.12,.77,-across + .39*turn);
      float vein = abs(across + .45 - .50*turn - .39*(bundle-.5));
      float flakes = smoothstep(.44,.68,.38*moss+.24*hair+.23*strand+.15*grain);
      float gold = (1. - smoothstep(.01,.06+.14*paper,vein)) * flakes;
      float flash = s == 23 ? 1. - c.g : 1.;
      pigment += vec3(.026,.32,.23) * (.22 + trace) * edge * ink * (.73 + .68*flash);
      pigment += vec3(1.58,1.02,.34) * gold * (.82+.43*flash);
    }
    o = vec4(pigment * alpha, alpha);
  } else if (s == 24) {
    vec2 q = vec2(2. * u / vLen - 1., v);
    float p = noise(q * 3. + c.r);
    float threads = .7 * noise(q * 9. + c.r) + .3 * hash(floor(q * 29.) + c.r);
    float d = length(q) + .32 * (p - .5) + .24 * (threads - .5);
    float ink = 1. - smoothstep(.47 - .11 * c.g, .66 - .08 * c.g, d);
    float fade = (1. - smoothstep(.89,.99,length(q)));
    float rim = 1. - smoothstep(.0, .085, abs(d - .7 - .07*c.g));
    float a = A * (ink + (.32 + .13*c.g) * (1.-ink) * (1.-smoothstep(.37, .99, d)) + .21*rim) * fade;
    o = vec4(mix(vec3(.10,.135,.13), vec3(.008,.011,.012), ink) * a, a);
  } else if(s == 21){
    float av = abs(v);
    float flow = noise(vec2(u * .035 - uTime * 6., v * 2.5 + uTime * .7)) * .6 + noise(vec2(u * .1 - uTime * 11., v * 5.)) * .4;
    float edge = .84 + .1 * flow;
    float al = (1.0 - smoothstep(edge - .1, edge, av)) * A;
    vec3 w = mix(vec3(.01,.12,.2), vec3(.06,.7,1.0), smoothstep(.15, .7, flow + (1.0 - av) * .35));
    w += vec3(.5,1.4,1.6) * pow(smoothstep(.55, .9, flow), 2.0) * .9;
    float foam = smoothstep(edge - .28, edge - .04, av) * (.4 + .6 * flow);
    w = mix(w, vec3(1.8,2.4,2.5), foam * .8);
    w += vec3(.9,1.8,2.0) * exp(-v * v * 28.) * .45;
    o = vec4(w * al, al);
  } else if(s == 20){
    float t = clamp(u / max(vLen, 1.0), 0.0, 1.0);
    float fq = floor(uTime * 32.0);
    float env = sin(3.14159 * clamp(t, 0.0, 1.0));
    float z1 = (noise(vec2(u * .32 + fq * 5.1, fq)) - .5) * 1.7 * env;
    float z2 = (noise(vec2(u * .3 + fq * 3.7 + 9.0, fq * 1.3)) - .5) * 1.7 * env;
    float core = exp(-v * v * 110.0);
    float f1 = exp(-pow((v - z1) * 9.0, 2.0)), f2 = exp(-pow((v - z2) * 9.0, 2.0));
    float dk = exp(-v * v * 2.2) * .5 * A * (.3 + .7 * env);
    vec3 emit = (vec3(3.1,2.8,3.5) * core + vec3(1.4,.45,2.6) * (f1 + f2) * .95) * A * (.4 + .6 * env);
    o = vec4(vec3(.06,.015,.12) * dk + emit, dk);
  } else if(s == 18){
    float n=noise(vec2(u*.05-uTime*8.,v*4.));
    float glow=exp(-v*v*3.5),body=exp(-v*v*9.0),core=exp(-v*v*100.0);
    vec3 light=c*(glow*.18+body*(.28+n*.35))+vec3(3.0,2.9,3.2)*core*1.3;
    o=vec4(light*A,glow*A*.18);
  } else if (s == 12) {
    float core = exp(-v * v * 30.0);
    float glow = exp(-v * v * 2.5);
    o = vec4((c * glow * 1.4 + vec3(1.0) * core * 2.5) * A, 0.0);
  } else if (s == 14) {
    float a = (1.0 - smoothstep(0.72, 1.0, abs(v))) * A;
    o = vec4(c * a, a);
  } else if (s == 11) {
    float n = noise(vec2(u*.08-uTime*13.,v*5.));
    float av=abs(v),edge=.80+.12*n;
    float alpha=(1.-smoothstep(edge,edge+.08,av))*A;
    vec3 flame=mix(vec3(.25,.014,.003),vec3(.85,.165,.039),1.-smoothstep(.55,.82,av));
    flame=mix(flame,vec3(1.,.54,.10),1.-smoothstep(.20,.57,av));
    flame=mix(flame,vec3(1.8,1.72,1.35),1.-smoothstep(.03,.23+n*.1,av));
    o=vec4(flame*alpha,alpha);
  } else if (s == 0) {
    float n = noise(vec2(u * 0.03 - uTime * 14.0, v * 2.0)) * 0.5 + noise(vec2(u * 0.08 - uTime * 25.0, v * 5.0)) * 0.5;
    float core = exp(-v * v * 14.0);
    float body = exp(-v * v * 3.0) * (0.6 + 0.6 * n);
    vec3 col = c * body * 1.6 + vec3(1.0, 1.0, 0.95) * core * 2.2;
    o = vec4(col * A, 0.0);
  } else if (s == 1 || s == 2) {
    // 毛锋沿弧长分束，起笔重、末尾轻。固定纸面纹理，只让墙内的金线流动。
    float grain = noise(vec2(u * .021, 4.7));
    float taper = (.70 + .43 * grain) * (.26 + .74 * smoothstep(0., 29., u));
    taper *= .12 + .88 * smoothstep(0., min(66., vLen * .4), vLen - u);
    float across = v / taper + .29 * (grain - .5);
    float av = abs(across);
    float bristle = noise(vec2(u * .016, across * 13.));
    float edge = .69 + .18 * grain + .11 * noise(vec2(u * .14, 2.));
    float fill = 1. - smoothstep(edge - .11, edge, av);
    float dry = smoothstep(.1, .58, av) * smoothstep(0., 100., u);
    float alpha = fill * A * mix(1., smoothstep(.32, .56, bristle), dry);
    float wash = smoothstep(-.26, .42, across + .38 * (bristle - .5));
    vec3 base = s == 1 ? vec3(.005,.017,.022) : vec3(.27,.015,.006);
    vec3 pigment = mix(base, c, wash * (.55 + .45 * bristle));
    if (s == 1) {
      float vein = 1. - smoothstep(.025, .14, abs(across + .28 - .32 * grain));
      pigment += vec3(1.8,1.22,.26) * vein * (.65 + .35 * sin(u * .034 - uTime * 6.));
    }
    o = vec4(pigment * alpha, alpha);
  } else if (s == 10) {
    // 浪花只扭动色带，不让高频波纹扭折三角网。+v 朝上，沿法线铺开白沫。
    float foam = noise(vec2(u*.073,v*3.1));
    float stipple = noise(vec2(u*.28,v*13.));
    float d = v + (foam-.5)*.33 + (stipple-.5)*.17;
    float a = smoothstep(-.94,-.26,d) * (1.-smoothstep(.64,.9,d)) * A;
    float lap = smoothstep(.16,.56,d+(stipple-.5)*.5);
    vec3 water = mix(vec3(.006,.053,.10), c, (.49+.51*foam)*smoothstep(-.65,.29,d));
    vec3 white = vec3(1.02,1.58,1.45) * (.66+.34*stipple);
    o = vec4(mix(water,white,lap)*a,a);
  } else if (s == 8 || s == 9) {
    float along = u / max(vLen, 1.0);
    float av = abs(v);
    float fibers = noise(vec2(u * 0.038, v * 18.0));
    float grain = noise(vec2(u * 0.19, v * 7.0));
    float edge = 0.73 + fibers * 0.20;
    float body = 1.0 - smoothstep(edge - 0.13, edge + 0.06, av);
    float bleed = smoothstep(edge - 0.12, edge, av) * (1.0 - smoothstep(edge, 1.0, av)) * 0.20;
    if (s == 8) {
      float dry = smoothstep(0.12, 0.75, along);
      body *= mix(1.0, smoothstep(0.37, 0.55, fibers), dry * 0.98);
      body *= 0.85 + grain * 0.15;
      vec3 pigment = mix(vec3(0.018, 0.014, 0.012), c, smoothstep(-0.3, 0.8, v) * 0.88);
      float a = (body * 0.91 + bleed) * A;
      o = vec4(pigment * a, a);
    } else {
      float islands = 0.72 + 0.28 * noise(vec2(u * 0.04, 7.0));
      float a = (body * 0.78 + bleed * 1.6) * islands * A;
      vec3 pigment = mix(vec3(0.012, 0.024, 0.023), c, grain * 0.22);
      o = vec4(pigment * a, a);
    }
  } else if (s == 3) {
    float fade = clamp(u / max(vLen, 1.0), 0.0, 1.0);
    float a = exp(-v * v * 3.0) * fade * fade;
    o = vec4(c * a * A, 0.0);
  } else if (s == 4) {
    float dash = step(0.5, fract(u * 0.04 - uTime * 3.0));
    float a = exp(-v * v * 8.0) * (0.35 + 0.65 * dash);
    o = vec4(c * a * A, 0.0);
  } else if (s == 6) {
    float av = abs(v);
    float fq = floor(uTime * 24.0);
    float fib = noise(vec2(u * 0.05 + fq * 3.1, v * 7.0 + fq));
    float gap = noise(vec2(u * 0.11 + fq * 1.7, fq * 0.37));
    float m = smoothstep(0.34, 0.58, fib * 0.65 + gap * 0.45 + (1.0 - av) * 0.32);
    float edge = smoothstep(1.0, 0.55, av + 0.25 * noise(vec2(u * 0.2, fq)));
    o = vec4(c * m * edge * 2.0 * A, 0.0);
  } else if (s == 7) {
    float glow = exp(-v * v * 2.2);
    o = vec4(c * glow * A, 0.0);
  } else {
    float fade = clamp(u / max(vLen, 1.0), 0.0, 1.0);
    float a = smoothstep(1.0, 0.3, abs(v)) * fade * A;
    o = vec4(c * a, a);
  }
}`;

const FLOATS = 16;
const BEAM_FLOATS = 8; // ax, ay, bx, by, r, g, b, a
let scratchLens = new Float32Array(1024);
const scratchMovePts = new Float32Array(97 * 2);
const scratchMoveW = new Float32Array(97);
const scratchMoveW2 = new Float32Array(97);

export class RibbonBatch {
  data = new Float32Array(4096 * FLOATS);
  count = 0; // 线段数
  /** 记录本帧发射的发光光带（Beam / Bolt），供 3D 场景直接采集动态光而无需扫全量顶点。 */
  beams = new Float32Array(256 * BEAM_FLOATS);
  beamCount = 0;

  private ensure(extraSegments: number): void {
    const need = (this.count + extraSegments) * FLOATS;
    if (need <= this.data.length) return;
    let cap = this.data.length;
    while (cap < need) cap *= 2;
    const n = new Float32Array(cap);
    n.set(this.data);
    this.data = n;
  }

  private addBeam(ax: number, ay: number, bx: number, by: number, r: number, g: number, b: number, a: number): void {
    if (a < 0.3) return;
    const need = (this.beamCount + 1) * BEAM_FLOATS;
    if (need > this.beams.length) {
      const n = new Float32Array(this.beams.length * 2);
      n.set(this.beams);
      this.beams = n;
    }
    const o = this.beamCount++ * BEAM_FLOATS, B = this.beams;
    B[o] = ax; B[o + 1] = ay; B[o + 2] = bx; B[o + 3] = by;
    B[o + 4] = r; B[o + 5] = g; B[o + 6] = b; B[o + 7] = a;
  }

  private quad(
    pLx: number, pLy: number, pRx: number, pRy: number, pU: number,
    Lx: number, Ly: number, Rx: number, Ry: number, U: number,
    r: number, g: number, b: number, a: number, style: number, total: number,
  ): void {
    const D = this.data, o = this.count++ * FLOATS;
    D[o] = pLx; D[o + 1] = pLy; D[o + 2] = pRx; D[o + 3] = pRy;
    D[o + 4] = Lx; D[o + 5] = Ly; D[o + 6] = Rx; D[o + 7] = Ry;
    D[o + 8] = r; D[o + 9] = g; D[o + 10] = b; D[o + 11] = a;
    D[o + 12] = pU; D[o + 13] = U; D[o + 14] = style; D[o + 15] = total;
  }

  /** 折线光带（零分配复用 scratchLens）。 */
  strip(pts: ArrayLike<number>, width: number | ArrayLike<number>, style: RS, r: number, g: number, b: number, a = 1, pointCount = pts.length >> 1): void {
    const n = pointCount;
    if (n < 2) return;
    if (n > scratchLens.length) scratchLens = new Float32Array(n * 2);
    this.ensure(n - 1);
    let total = 0;
    scratchLens[0] = 0;
    for (let i = 1; i < n; i++) {
      total += Math.hypot(pts[i * 2] - pts[i * 2 - 2], pts[i * 2 + 1] - pts[i * 2 - 1]);
      scratchLens[i] = total;
    }
    const isNumW = typeof width === 'number';
    const trackBeam = style === RS.Beam || style === RS.Bolt;
    let pLx = 0, pLy = 0, pRx = 0, pRy = 0, pU = 0;
    for (let i = 0; i < n; i++) {
      const i0 = i > 0 ? i - 1 : 0, i1 = i < n - 1 ? i + 1 : n - 1;
      let dx = pts[i1 * 2] - pts[i0 * 2], dy = pts[i1 * 2 + 1] - pts[i0 * 2 + 1];
      const d = Math.hypot(dx, dy) || 1;
      dx /= d; dy /= d;
      const w = isNumW ? (width as number) : (width as ArrayLike<number>)[i];
      const x = pts[i * 2], y = pts[i * 2 + 1];
      const Lx = x - dy * w, Ly = y + dx * w, Rx = x + dy * w, Ry = y - dx * w;
      const U = scratchLens[i];
      if (i > 0) {
        this.quad(pLx, pLy, pRx, pRy, pU, Lx, Ly, Rx, Ry, U, r, g, b, a, style, total);
        if (trackBeam) this.addBeam(pts[(i - 1) * 2], pts[(i - 1) * 2 + 1], x, y, r, g, b, a);
      }
      pLx = Lx; pLy = Ly; pRx = Rx; pRy = Ry; pU = U;
    }
  }

  /** 零分配直线段光带。 */
  line(x0: number, y0: number, x1: number, y1: number, width: number, style: RS, r: number, g: number, b: number, a = 1): void {
    const dx = x1 - x0, dy = y1 - y0;
    const len = Math.hypot(dx, dy);
    if (len < 1e-4) return;
    this.ensure(1);
    const nx = (-dy / len) * width, ny = (dx / len) * width;
    this.quad(x0 + nx, y0 + ny, x0 - nx, y0 - ny, 0, x1 + nx, y1 + ny, x1 - nx, y1 - ny, len, r, g, b, a, style, len);
    if (style === RS.Beam || style === RS.Bolt) this.addBeam(x0, y0, x1, y1, r, g, b, a);
  }

  /** 主动招式的笔触（零分配复用 scratch 缓冲）。 */
  move(id: 'cut' | 'guard', x: number, y: number, age: number): void {
    const alpha = Math.min(1, Math.max(0, (0.65 - age) / 0.22));
    if (id === 'cut') {
      const travel = Math.min(1, age / 0.11);
      const ageK = Math.min(1, age / 0.025);
      for (let i = 0; i <= 40; i++) {
        const t = i / 40, u = t * travel;
        scratchMovePts[i * 2] = x + 12 * Math.sin(u * Math.PI) - 6 * u;
        scratchMovePts[i * 2 + 1] = y - 14 - 416 * u;
        scratchMoveW[i] = (i === 40 ? 0 : (28 + 25 * Math.exp(-u * 10)) * Math.pow(1 - t, 0.58)) * Math.sqrt(Math.min(1, t / 0.07)) * ageK;
      }
      this.strip(scratchMovePts, scratchMoveW, RS.Calligraphy, 0.92, 0.11, 0.035, alpha, 41);
    } else {
      const radius = 80 + 75 * Math.min(1, age / 0.2), wet = Math.min(1, age / 0.4);
      const extMul = 1.5 + wet;
      for (let i = 0; i <= 96; i++) {
        const a = i * Math.PI / 48;
        const r = radius + 2.8 * Math.sin(a * 7) + 1.8 * Math.sin(a * 13);
        scratchMovePts[i * 2] = x + Math.cos(a) * r;
        scratchMovePts[i * 2 + 1] = y + Math.sin(a) * r;
        const w = (5 + wet * 7) * (1 + 0.24 * Math.sin(a * 5) + 0.15 * Math.cos(a * 9));
        scratchMoveW[i] = w;
        scratchMoveW2[i] = w * extMul;
      }
      this.strip(scratchMovePts, scratchMoveW, RS.InkHalo, 0.045, 0.16, 0.14, alpha, 97);
      if (wet > 0.25) this.strip(scratchMovePts, scratchMoveW2, RS.InkHalo, 0.02, 0.035, 0.03, alpha * 0.18, 97);
    }
  }

  /** 遍历已记录的发光光带线段（O(beamCount) 直读，替代全量顶点扫描）。 */
  forEachBeam(fn: (ax: number, ay: number, bx: number, by: number, r: number, g: number, b: number, a: number) => void): void {
    const B = this.beams;
    for (let i = 0; i < this.beamCount; i++) {
      const o = i * BEAM_FLOATS;
      fn(B[o], B[o + 1], B[o + 2], B[o + 3], B[o + 4], B[o + 5], B[o + 6], B[o + 7]);
    }
  }

  records() { return this; }
  clear(): void {
    this.count = 0;
    this.beamCount = 0;
  }
}

export class RibbonRenderer {
  private prog: Program;
  private vao: WebGLVertexArrayObject;
  private vbo: WebGLBuffer;
  private cap = 0;

  constructor(readonly gl: GL) {
    this.prog = new Program(gl, VS, FS);
    this.vao = gl.createVertexArray()!;
    this.vbo = gl.createBuffer()!;
    gl.bindVertexArray(this.vao);
    gl.bindBuffer(gl.ARRAY_BUFFER, this.vbo);
    for (let i = 0; i < 4; i++) {
      gl.enableVertexAttribArray(i);
      gl.vertexAttribPointer(i, 4, gl.FLOAT, false, FLOATS * 4, i * 16);
      gl.vertexAttribDivisor(i, 1);
    }
    gl.bindVertexArray(null);
  }

  draw(batch: RibbonBatch, time: number): void {
    if (!batch.count) return;
    const gl = this.gl;
    const bytes = batch.count * FLOATS * 4;
    gl.bindBuffer(gl.ARRAY_BUFFER, this.vbo);
    if (bytes > this.cap) {
      this.cap = Math.max(bytes, this.cap * 2);
      gl.bufferData(gl.ARRAY_BUFFER, this.cap, gl.DYNAMIC_DRAW);
    }
    gl.bufferSubData(gl.ARRAY_BUFFER, 0, batch.data, 0, batch.count * FLOATS);
    this.prog.use().set('uView', PLAY_W, PLAY_H).set('uTime', time);
    gl.bindVertexArray(this.vao);
    gl.drawArraysInstanced(gl.TRIANGLE_STRIP, 0, 4, batch.count);
    gl.bindVertexArray(null);
  }
}

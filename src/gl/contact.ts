// 在光带批次内绘制真实接触点。正 y 沿着弹道向上。以碰撞时的相位推进，暂停时不闪烁。
// c.r 为材质（-1 擦甲、0 弹开、1 火、2 水、3 雷、4 墨，弱点命中加 4），c.g 为每击扰动，c.b 为生存进度。
export const CONTACT_FS = `
vec4 contactLight(vec2 q, vec3 c, float alpha) {
  bool weak = c.x>4.5;
  if (weak) c.x -= 4.;
  float seed = c.y, t = c.z;
  float outflow = 1. - (1.-t)*(1.-t)*(1.-t);
  float decay = 1.-smoothstep(.08, 1., t);
  float flash = 1.-smoothstep(.0,.58,t);
  float ca = sin(seed*8.)*.39, cs = sqrt(1.-ca*ca);
  q = mat2(cs,ca,-ca,cs)*q;
  float rr = dot(q,q);
  if (rr>.99) return vec4(0.);
  float radius = sqrt(rr);
  vec2 drag = q*vec2(4.4,3.8) - vec2(0.,1.9*outflow);
  float cloud = noise(drag + seed);
  float ridge = noise(drag*2.7 + vec2(seed, cloud*1.2));
  float dust = noise(q*27.5 + vec2(0.,-t*4.) + seed);
  float turbulence = .51*cloud + .31*ridge + .18*dust;
  float speed = .4 + .6*outflow;
  vec2 p = q / speed;
  // 迎弹面的热晕与冲击锥。墨缘在亮纸面也保留接触点的轮廓。
  float r = length(p*vec2(1.02,.9)) + .34*(.5-turbulence);
  float paper = (1.-smoothstep(.09,.58,r))*(.6+.4*dust);
  float core = exp(-rr*102.) * (1.-.92*t);
  vec3 color, spray;
  float flare;
  if (c.x<-.5) {
    // 鳞面接住大半力道。青白的细屑沿鳞缘向两侧擦过，受力处留下小切口。
    float lip = abs(p.y + .13 - .56*p.x*p.x - .22*(ridge-.5));
    float skim = exp(-27.*lip) * (1.-smoothstep(.32,.9,abs(p.x)));
    float glint = 1.-smoothstep(.0,.31,abs(abs(p.x)-.52*outflow));
    color = vec3(.28,.88,.99);
    flare = .46*exp(-rr*40.) + .92*skim;
    spray = vec3(2.41,2.12,1.5) * skim * (glint + smoothstep(.24,.71,dust));
    core *= .33;
    paper *= .57;
  } else if (c.x<.5) {
    // 拒伤时火光向两边滑开，没有穿入甲片的白炽核心。
    float arc=abs(p.y+.32-.86*p.x*p.x);
    float side=exp(-31.*arc)*exp(-p.x*p.x*3.);
    color = vec3(1.,.86,.62);
    flare = .15*exp(-rr*19.)+.83*side;
    spray = color*side*ridge;
    core *= .1;
  } else if (c.x<1.5) {
    color = vec3(2.1,.39,.04);
    // 撞穿处先亮白，火舌沿弹道伸进机体，炭烟最后散开。
    vec2 flame = p - vec2((ridge-.5)*.18,.29*speed);
    float tongue = length(flame * vec2(1.76,.85)) + .62*(.5-turbulence);
    float fire = 1.-smoothstep(-.03,.44,tongue);
    float slit = exp(-abs(q.y-.1*q.x)*76.)*exp(-q.x*q.x*5.);
    flare = exp(-rr*11.) + 1.25*fire;
    spray = vec3(2.2,1.28,.38)*(fire*fire+.56*slit)*(.38+.62*flash);
  } else if (c.x<2.5) {
    color = vec3(.015,1.04,.86);
    // 水花向两侧翻卷，浪尖先白后青。碎玉由独立运动的粒子接过去。
    vec2 jet = vec2(abs(p.x),p.y);
    float sheet = abs(jet.y - jet.x*(1.04-1.52*jet.x) - .28*(ridge-.5));
    float fan = exp(-sheet*12.) * (1.-smoothstep(.23,.94,jet.x));
    float crest = 1.-smoothstep(.004,.066,abs(r-.52));
    float foam = (fan + .5*crest) * smoothstep(.18,.78,turbulence);
    flare = .9*exp(-rr*11.) + 1.4*foam;
    spray = vec3(.87,1.56,1.5) * (foam+.37*exp(-rr*39.));
  } else if (c.x<3.5) {
    color = vec3(1.04,.17,2.1);
    float zig = abs(q.x-.46*q.y+.26*(ridge-.5)+.049*(dust-.5));
    float ion = exp(-zig*39.) * exp(-q.y*q.y*3.);
    flare = 1.13*exp(-rr*14.) + .45*paper + ion;
    spray = vec3(1.8,1.27,2.4)*(.68*ion+.28*exp(-rr*31.));
  } else {
    color = vec3(1.38,.66,.18);
    flare = .67*exp(-rr*17.);
    spray = color * paper * (.41+cloud);
    core *= .72;
  }
  float veil = paper * (.76-.34*flash);
  float a = alpha * decay * (1.-smoothstep(.72,.99,radius));
  vec3 hot = color * flare * (.24+.76*flash) + spray + vec3(3.7,3.2,2.6)*core;
  if (weak) {
    // 沿撕开的裂口透出金光，底层仍能看清出手的是哪一系。
    float crack = abs(q.y-.4*q.x-.12*(ridge-.5));
    float torn = exp(-76.*crack) * (1.-smoothstep(.19,.81,abs(p.x)));
    hot += vec3(3.4,2.1,.42) * (torn*(.31+ridge) + .42*exp(-rr*9.)) * (.37+.63*flash);
  }
  return vec4((hot + vec3(.026,.017,.014)*veil)*a, veil*a);
}`;

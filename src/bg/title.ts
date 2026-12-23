import type { BgDef } from './header';

/**
 * 主画面的底色，加载与翻开次级菜单时露出。题字、断桥与灯火由整屏 UI 负责。
 * uP0.x 霞光亮度，uP0.y 谷雾浓度，uP0.z 水平视差。
 */
export const BG_TITLE: BgDef = {
  id: 'title',
  scale: 0.5,
  tint: 0x516681,
  params: { p0: [0.8, 0.6, 0, 0] },
  frag: `
void main() {
  vec2 p = vec2((vUv.x - .5) * uRes.x / uRes.y, vUv.y);
  float light = length(p - vec2(-.13, .72));
  vec3 col = mix(hexc(0x768099), hexc(0x172536), smoothstep(.5, 1., p.y));
  col += hexc(0xf89158) * uP0.x * (.36 * exp(-light * 4.) + .7 * (1. - smoothstep(.039, .042, light)));
  float mist = vnoise(vec2(p.x * 4. + uTime * .03, p.y * 28.)) * uP0.y;
  for (int i = 0; i < 3; ++i) {
    float depth = float(i) * .5;
    float x = p.x + depth * uP0.z * .02;
    float ridge = .45 - .4 * depth + .36 * abs(x) + .20 * fbm(vec2(6. * x, 8. * depth), 3);
    vec3 ink = mix(hexc(0x37485d), hexc(0x0b1725), depth);
    ink += hexc(0x5f7385) * mist * smoothstep(ridge - .25, ridge, p.y);
    col = mix(col, ink, 1. - smoothstep(ridge - .003, ridge + .003, p.y));
  }
  fragColor = vec4(col, 1.);
}
`,
};

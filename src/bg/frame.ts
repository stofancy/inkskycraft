import { BG_LIB } from './lib';

/**
 * 边框：游戏区两侧装饰面板（uPlay 为游戏区矩形，像素）。
 * 跳过游戏区内部 65%+ 像素的昂贵 fbm；直绘屏幕时通过 FRAME_SRGB 补齐 Neutral 色调映射 + sRGB 编码。
 */
export const FRAME_FRAG = BG_LIB + `
#ifdef FRAME_SRGB
uniform sampler2D uLandscape;
uniform float uPainted;
#endif
void main() {
  vec2 px = vUv * uRes;
  float xl = uPlay.x, xr = uPlay.x + uPlay.z;
#ifdef FRAME_SRGB
  if (px.x > xl + 1.0 && px.x < xr - 1.0 && px.y > uPlay.y + 1.0 && px.y < uPlay.y + uPlay.w - 1.0) discard;
#endif
  float u = uPlay.w / 1200.0;
  vec2 lp = px / max(u, 1e-3);
  // 触控画幅可能四边都有留白，中间列继续绘制山水和上下金边。
  bool vertical = xl < 1.0 || (uPlay.y > 1.0 && px.x >= xl && px.x <= xr);
  float dEdge = vertical ? max(uPlay.y - px.y, px.y - uPlay.y - uPlay.w)
                         : max(xl - px.x, px.x - xr);
  float du = dEdge / max(u, 1e-3);
  float height = px.y < uPlay.y ? uPlay.y : uRes.y - uPlay.y - uPlay.w;
  float panelW = max(vertical ? height : xl, 1.0);
  float s = clamp(dEdge / panelW, 0.0, 1.0);

  vec2 cloud = lp * vec2(.0045,.003) + vec2(4.0,4.0 - uTime * .025);
  float mist = smoothstep(.28,.82, .67 * vnoise(cloud) + .33 * vnoise(2.0 * cloud + 5.0));

  vec3 col;
  float fib = 0.0;
#ifdef FRAME_SRGB
  if (uPainted > .5) {
    // 分别取画卷两端，较窄的侧栏也能看到渔舟和灯塔。极宽屏限制裁切量。
    vec2 uv = vec2(vUv.x, 1.0 - vUv.y);
    if (vertical) {
      float k = (1.0 - s) * .24;
      uv.y = px.y < uPlay.y ? 1.0 - k : k;
    } else {
      float span = clamp(panelW / uRes.y / 1.6, .218, .41);
      uv.x = (1.0 - s) * span;
      if (px.x > xr) uv.x = 1.0 - uv.x;
    }
    vec3 art = texture(uLandscape, uv).rgb;
    // 画中灯火在下缘。计分、提示、对白下方留深色墨洗。
    float light = vertical ? .77 : .62 + .26 * smoothstep(.62,.94,uv.y);
    light *= .42 + .58 * smoothstep(.04,.21,s);
    light += .05 * mist + .12 * min(uFlash, 1.0);
    col = srgb(art * light) + vec3(.006,.007,.009) + mist * .006;
  } else
#endif
  {
    col = mix(hexc(0x100e10), hexc(0x070607), smoothstep(0.0, 1.0, s));
    fib = vnoise(lp * vec2(0.8, 0.05)) * 0.6 + vnoise(lp * vec2(2.4, 0.12)) * 0.4;
    col *= 0.75 + 0.5 * fib;
    col += vec3(0.012) * vnoise(lp * 1.9);
    col += (uTint * .9 + vec3(.012,.011,.010)) * mist * .18 * (1.0 - .5 * s);
  }

  vec3 gold = hexc(0xc9a24a);
  if (du > 14.0 && du < 46.0) {
#ifdef FRAME_SRGB
    if (uPainted > .5) fib = vnoise(lp * vec2(0.8, 0.05)) * 0.6 + vnoise(lp * vec2(2.4, 0.12)) * 0.4;
#endif
    float band = smoothstep(14.0, 18.0, du) * smoothstep(46.0, 42.0, du);
    vec2 c = vec2((fract((vertical ? lp.x : lp.y) / 26.0) - 0.5) * 2.0, (du - 30.0) / 13.0);
    float cheb = max(abs(c.x), abs(c.y));
    float lines = smoothstep(0.10, 0.02, abs(cheb - 0.86)) + smoothstep(0.10, 0.02, abs(cheb - 0.52)) + smoothstep(0.12, 0.02, abs(cheb - 0.16));
    col += gold * lines * band * 0.055 * (0.7 + 0.6 * fib);
    col *= 1.0 - band * 0.25 * step(0.9, cheb);
  }

  if (dEdge <= 0.0) {
    col = vec3(0.004);
  } else if (dEdge < 140.0 * u) {
    float pulse = 1.0 + 0.35 * pow(1.0 - uBeat, 3.0);
    float w1 = 1.6 * u, w2 = 0.9 * u;
    float g1 = smoothstep(w1, w1 * 0.4, abs(dEdge - 4.0 * u));
    float g2 = smoothstep(w2, w2 * 0.4, abs(dEdge - 10.0 * u));
    float gl = exp(-max(dEdge - 4.0 * u, 0.0) / (16.0 * u)) * 0.5;
    vec3 goldL = hexc(0xe0b95a) * (0.55 + 0.45 * vnoise(vec2(lp.y * 0.08, 3.0)));
    col += (goldL * g1 * 0.55 + gold * g2 * 0.22 + gold * gl * 0.05) * pulse;
  }
#ifdef FRAME_SRGB
  col = linearToSrgb(tonemapNeutral(max(col, vec3(0.0))));
#endif
  fragColor = vec4(col, 1.0);
}`;

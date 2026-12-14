import type { BgDef } from './header';
import type { Bg3D } from '../gl/scene3d';

/**
 * 第三幕 · 云海雷。P0 控制风暴、云量、城市显现和雷光。
 * P1 控制风速、引雷点亮的街数 (0…5)、坠落和停坠进度。
 * 浮城复用云海的合成通道，位于体积云之前、敌机和弹幕之后。
 */
const GLSL = `
vec3 sunDir() { return normalize(vec3(-0.55, -0.45, 0.75)); }
vec3 paperTone() { return mix(mix(hexc(0x9f91a5), hexc(0x667299), uP0.x), hexc(0xf6d8ac), uP1.w); }
vec3 inkTone() { return mix(hexc(0x453352), hexc(0x192442), uP0.x * (1.0 - uP1.w)); }

float cloudCover() { return mix(0.30, 0.64, uP0.y) + 0.07 * uP0.x; }
// 以累计滚动距离驱动云影。风速改变时只有短程的阵风偏移，避免整片云按累计时间跳位。
float wind() { return 8.0 * uTime + 0.12 * uScroll + 5.0 * uP1.x * sin(uTime * 0.78); }
const float Z_BASE = -330.0;

// 单/双次硬件 3D 纹理采样替代原 24 邻格循环，云团饱满度与柔和度一致且片元开销暴降 10×+
float cloudD(vec3 p, int oct, out float h) {
  h = 0.0;
  float storm = uP0.x;
  vec2 w = p.xy + vec2(wind() + 0.15 * p.z, 0.0);
  float cov = fbm(w * vec2(0.0027, 0.0044) + 3.0, 2) + 0.06;
  float c = smoothstep(1.0 - cloudCover() - 0.12, 1.0 - cloudCover() + 0.08, cov);
  if (c <= 0.0) return 0.0;
  float tw = smoothstep(0.52 - 0.10 * storm, 0.78, vnoise(w * 0.0042 + 9.0) * 0.6 + (oct >= 2 ? vnoise(w * 0.0095) : 0.5) * 0.4);
  float Ht = 260.0 + 130.0 * storm + tw * (220.0 + 180.0 * storm);
  float zb = Z_BASE + 40.0 * vnoise(w * 0.004);
  h = (p.z - zb) / max(Ht, 1.0);
  if (h < 0.0 || h > 1.0) return 0.0;
  float prof = smoothstep(0.0, 0.14, h) * (1.0 - smoothstep(0.82, 1.0, h));
  float b = prof * c;
  if (b < 0.06) return 0.0;
  // 云团和撕碎的边缘沿不同方向取样，避免飞行途中两组纹理周期重合。
  vec3 pn = vec3(mat2(0.8, 0.6, -0.6, 0.8) * w, p.z);
  vec2 w01 = texture(uCloudTex, pn * 0.00165).rg;
  float q = w01.r * 0.41 + (oct >= 2 ? w01.g * 0.32 : 0.16) + (oct >= 3 ? texture(uCloudTex, vec3(w, p.z) * 0.0049 + 0.31).r * 0.27 : 0.135);
  q = clamp((q - 0.5) * 1.6 + 0.5, 0.0, 1.0);
  float d = b - (1.0 - q) * (0.35 + 0.65 * h) - 0.02;
  return clamp(d * 3.4 - 0.12, 0.0, 1.0);
}

const float B_TOP = 470.0, B_BOT = -330.0;
vec2 boltState() {
  float t8 = floor(uTime * 0.48), ph = fract(uTime * 0.48);
  float r8 = hash21(vec2(t8, 3.0));
  float autoF = step(0.30, r8) * smoothstep(0.08, 0.51, uP0.x) * 0.29 * (1.0 - uP1.w)
    * smoothstep(0.0, 0.04, ph) * (1.0 - smoothstep(0.04, 0.26, ph));
  float f = max(uFlash, autoF);
  return vec2(f, uFlash > autoF ? floor(uTime * 4.0) : t8);
}
// 远雷沿外缘落在浮城背后，中央留给玩家引出的青线和敌方实雷。
vec2 boltRoot(float seed) {
  float u = hash21(vec2(seed, 11.0));
  float x = 450.0 + (u < 0.5 ? -1.0 : 1.0) * (277.0 + 66.0 * fract(u * 2.0));
  return vec2(x, uScroll + 538.0 + 364.0 * hash21(vec2(seed, 13.0)));
}
vec2 boltXY(float u, float seed) {
  vec2 r = boltRoot(seed);
  float j = (vnoise(vec2(u * 7.0, seed)) - 0.5) * 90.0 + (vnoise(vec2(u * 23.0 + 5.0, seed + 2.0)) - 0.5) * 34.0;
  float j2 = (vnoise(vec2(u * 6.0 + 9.0, seed + 4.0)) - 0.5) * 60.0;
  return r + vec2(j, j2);
}
float boltZ(float u) { return mix(B_TOP, B_BOT, u); }
vec2 forkXY(float u, float seed, float k, out float u0) {
  u0 = 0.25 + 0.30 * hash21(vec2(seed, 21.0 + k * 7.0));
  float sg = hash21(vec2(seed, 31.0 + k)) < 0.5 ? -1.0 : 1.0;
  float du = u - u0;
  vec2 o = vec2(sg * du * 520.0, (hash21(vec2(seed, 41.0 + k)) - 0.5) * du * 260.0);
  o += (vec2(vnoise(vec2(u * 17.0 + k * 3.0, seed + 8.0)), vnoise(vec2(u * 15.0, seed + 12.0 + k))) - 0.5) * 46.0;
  return boltXY(u0, seed) + o;
}
float segD3(vec3 p, vec3 a, vec3 b) { vec3 pa = p - a, ba = b - a; return length(pa - ba * clamp(dot(pa, ba) / dot(ba, ba), 0.0, 1.0)); }
float boltDist(vec3 p, vec3 a0, vec3 a1, vec3 a2) { return min(segD3(p, a0, a1), segD3(p, a1, a2)); }
vec2 boltScr(vec3 p) { vec4 c = projectW(p); return (c.xy / c.w * 0.5 + 0.5) * vec2(PLAY_W, PLAY_H); }
`;

const FOG = `
uniform int uSteps;
uniform float uFogTop;
in vec2 vUv;
out vec4 o;
float ign(vec2 p) { return fract(52.9829189 * fract(dot(p, vec2(0.06711056, 0.00583715)))); }
float hg(float mu, float g) { float g2 = g * g; return (1.0 - g2) / (4.0 * PI * pow(1.0 + g2 - 2.0 * g * mu, 1.5)); }

void main() {
  vec3 dir = vec3((vUv.x * 2.0 - 1.0) * TAN_H * ASPECT, (vUv.y * 2.0 - 1.0 + CAM_S / 600.0) * TAN_H, -1.0);
  float dl = length(dir);
  vec3 V = dir / dl, L = sunDir();
  float storm = uP0.x;
  vec2 bs = boltState();
  float flash = bs.x, seed = bs.y;
  float mu = dot(V, L);
  float phase = 0.55 + 1.6 * hg(mu, 0.55) + 0.9 * pow(max(mu, 0.0), 8.0);
  float jit = ign(gl_FragCoord.xy);
  vec3 ba0 = vec3(0.0), ba1 = vec3(0.0), ba2 = vec3(0.0);
  if (flash > 0.02) {
    ba0 = vec3(boltXY(0.0, seed), B_TOP);
    ba1 = vec3(boltXY(0.5, seed), 0.5 * (B_TOP + B_BOT));
    ba2 = vec3(boltXY(1.0, seed), B_BOT);
  }
  float T = 1.0, Bacc = 0.0, Eacc = 0.0, Ldir = 0.0;

  // 前景稀云（z 760..920）
  {
    const int NN = 4;
    float t0 = CAM_Z - 920.0, ds = 160.0 / float(NN);
    for (int i = 0; i < NN; i++) {
      float t = t0 + (float(i) + jit) * ds;
      vec3 p = uCam + dir * t;
      vec2 w = p.xy + vec2(1.65 * wind(), 0.0);
      float n = fbm(w * 0.0042 + vec2(p.z * 0.002, 17.0), 2);
      float dn = smoothstep(0.50 - 0.04 * storm, 0.82, n) * (0.05 + 0.10 * storm);
      float a = 1.0 - exp(-dn * 0.006 * ds * dl);
      Bacc += T * a * 0.945;
      T *= 1.0 - a;
    }
  }

  // 主云海
  {
    float zTop = mix(240.0, 550.0, storm);
    float t0 = CAM_Z - zTop, t1 = CAM_Z - (Z_BASE - 50.0);
    int N = min(40, uSteps * 2);
    float ds = (t1 - t0) / float(N);
    float len = ds * dl;
    float sig = mix(0.018, 0.025, storm);
    for (int i = 0; i < 40; i++) {
      if (i >= N) break;
      float t = t0 + (float(i) + jit) * ds;
      vec3 p = uCam + dir * t;
      float h;
      float dn = cloudD(p, 3, h);
      if (dn < 0.004) continue;
      float a = 1.0 - exp(-dn * sig * len);
      float tau = 0.0, sh;
      tau += cloudD(p + L * 16.0, 2, sh) * 1.4;
      tau += cloudD(p + L * 60.0, 1, sh) * 3.0;
      tau += cloudD(p + L * 140.0, 1, sh) * 4.5;
      tau *= sig * 24.0;
      float sunE = exp(-tau) + 0.30 * exp(-0.25 * tau);
      float amb = 0.04 + 0.26 * smoothstep(0.0, 1.0, h);
      float B = (sunE * phase * 1.35 + amb + 0.7 * (1.0 - dn) * exp(-tau)) * mix(0.45, 1.0, smoothstep(0.0, 0.25, h));
      float E = 0.0;
      if (flash > 0.02) {
        float bd = boltDist(p, ba0, ba1, ba2);
        E = flash * 2.0 / (1.0 + bd * bd / (150.0 * 150.0));
        B += E * 0.9;
      }
      vec3 dl3 = dynLightsVol(p) - uFlash * vec3(1.0, 0.95, 0.85) * 0.6;
      B += dot(dl3, vec3(0.33)) * 0.9;
      float wB = T * a;
      Bacc += wB * B;
      Eacc += wB * E;
      Ldir += wB * sunE;
      T *= 1.0 - a;
      if (T < 0.01) break;
    }
  }

  float cov = 1.0 - T;
  float Bavg = Bacc / max(cov, 1e-3);
  float Eavg = Eacc / max(cov, 1e-3);
  vec2 fp = vUv * vec2(PLAY_W, PLAY_H);
  float D = 1.0 - smoothstep(0.44, 1.33, Bavg);
  D = clamp(D + 0.07 * storm * (1.0 - Eavg), 0.0, 1.0);
  D *= 1.0 - 0.8 * sat1(Eavg * 0.9);
  float q = (D + 0.10 * (vnoise(fp * 0.03 + 3.0) - 0.5)) * 3.0;
  float blockD = (floor(q) + smoothstep(0.30, 0.70, fract(q))) / 3.0;
  D = mix(D, clamp(blockD, 0.0, 1.0), 0.2);
  // 利用现有体积积分的透光量给云镶边；云底青黛，侧光由杏金过渡到冷银。
  float lit = smoothstep(0.78, 1.26, Ldir / max(cov, 1e-3));
  vec3 rim = mix(hexc(0xffac66), hexc(0xabb6ed), storm * (1.0 - uP1.w));
  vec3 c = mix(inkTone(), paperTone(), 1.0 - D);
  c += rim * lit * (0.35 + 0.20 * T);
  c += hexc(0xd0c4ff) * Eavg * 0.35;
  c += hexc(0xc08cff) * uP0.w * 0.10 * (1.0 - uBeat) * cov;
  o = vec4(c * cov, T);
}`;

const HOOK = `
float segD(vec2 p, vec2 a, vec2 b) { vec2 pa = p - a, ba = b - a; return length(pa - ba * clamp(dot(pa, ba) / max(dot(ba, ba), 1e-4), 0.0, 1.0)); }

// 每片元只落在一条街上。五街的灯数、坠城深度和停坠进度由关卡传入。
// 已经引下的雷托起对应的街区，余下街区继续下坠、倾斜、剥落。
float streetHeight(float i) {
  float held = sat1(uP1.y - i);
  float fall = uP1.z * (1.0 - held * 0.72);
  return 468.0 - abs(i - 2.0) * 18.0 - 149.0 * fall + 28.0 * uP1.w
    + (3.0 + fall * 7.0) * sin(1.3 * uTime + 2.0 * i);
}

vec3 floatingCity(vec3 sky, vec2 fp) {
  if (fp.y > 696.0) return sky;
  float i = floor(fp.x / 180.0);
  float held = sat1(uP1.y - i), peace = uP1.w;
  // 停坠后余晖会照亮全城，只有送到的雷才能点亮整条街的灯。
  float danger = uP1.z * (1.0 - held), lit = held * (0.80 + 0.20 * peace);
  float base = streetHeight(i);
  float x = fp.x - 180.0 * i - 90.0, a = abs(x);
  float slope = sign(i - 2.3) * danger * 0.14;
  float y = fp.y - base + slope * x;
  float distanceToCenter = abs(i - 2.0);
  float levels = 4.0 - distanceToCenter;
  float gleam = 0.95 + 0.05 * sin(3.0 * uTime + i);
  vec3 ink = hexc(0x211d34), stone = hexc(0x624357), gold = hexc(0xffac4a);
  vec3 amber = mix(hexc(0xb58464), hexc(0xffde78) * 1.40, lit * gleam);
  float approach = max(max(uP0.z, uP1.z), peace);
  float opacity = 0.87 + 0.08 * approach + 0.05 * lit;
  vec3 c = sky;
  // 云光在屋脊后散开，托举的金丝从下城沿岩根上行。
  vec2 glow = vec2(x, y - 21.0) / vec2(88.0, 94.0);
  float light = exp(-dot(glow,glow)) * (1.0 - smoothstep(55.0,90.0,a));
  float ignite = 4.0 * held * (1.0 - held);
  c += (gold * (0.10 + 0.41 * lit + ignite) + hexc(0xff7046) * 0.29 * danger) * light;
  if (y < 0.0) {
    float depth = -y, fade = 1.0 - smoothstep(65.0, 286.0, depth);
    if (held > 0.0) {
      float pulse = fract(depth * 0.0065 + uTime * 0.85);
      float phase = depth * 0.032 + uTime * 1.4 + i;
      float center = x - (4.0 + depth * 0.075) * sin(phase);
      float strand = abs(center) - (3.0 + depth * 0.065) * (1.0 + sin(phase * 1.45));
      float beam = 0.28 * exp(-abs(center) * 0.05) + exp(-abs(strand) * 0.56) * (0.5 + pulse);
      c += mix(hexc(0x89fff0), gold, 0.62 + 0.38 * peace)
         * beam * fade * held * (0.65 + 0.70 * uP1.z + ignite);
    }
    if (danger > 0.0) {
      float col = floor(x / 19.0);
      float seed = hash21(vec2(i, col));
      float fall = fract(uTime * (0.58 + 0.30 * seed) + seed);
      vec2 flake = vec2(mod(x, 19.0) - 6.0 - 6.0 * seed, depth - 20.0 - fall * fall * 225.0);
      float chip = 1.0 - smoothstep(2.0, 3.5, abs(flake.x) + abs(flake.y) * 0.52);
      c = mix(c, mix(ink, gold, seed), chip * danger * (1.0 - fall) * 0.8);
    }
    if (depth > 134.0) return c;
    // 峭壁以干笔和竖向皴纹破边。
    float grain = vnoise(vec2(x * 0.16, y * 0.034 + 41.0 * i));
    float edge = 125.0 - a * 1.44 - 42.0 * grain + 22.0 * sin(x * 0.11 + i);
    vec3 rock = mix(ink, stone, grain * 0.75 + x * 0.003);
    rock += gold * lit * (smoothstep(0.72, 0.98, grain) * 0.35 + 0.16 * exp(-depth * 0.07));
    c = mix(c, rock, opacity * smoothstep(0.0, 2.0, min(edge+y, 74.0-a)) * (1.0 - smoothstep(32.0,128.0,depth)));
  }

  // 相邻街区共用悬索端点，哪一街先被雷托起，索桥就朝哪一边抬高。
  if (a > 50.0 && abs(i + sign(x) - 2.0) <= 2.0) {
    float u = (a - 50.0) / 80.0;
    float next = i + sign(x);
    float slopeB = sign(next - 2.3) * uP1.z * (1.0 - sat1(uP1.y - next)) * 0.14;
    float bridge = mix(base - sign(x) * slope * 50.0, streetHeight(next) + sign(x) * slopeB * 50.0, u);
    float dy = fp.y - bridge + u * (1.0 - u) * 67.0;
    if (abs(dy) < 2.0 || abs(dy - 9.0) < 0.8 ||
        (dy > 0.0 && dy < 9.0 && mod(a, 8.0) < 1.3)) c = mix(c, ink, opacity);
  }
  if (a < 72.0 && abs(y + 4.0) < 8.0) {
    bool slit = mod(a + 2.0, 10.0) < 3.7 && abs(y + 6.0) < 2.5;
    c = mix(c, abs(y) < 1.2 || (slit && held > 0.5) ? amber : ink, opacity);
  }
  if (y < 0.0 || y > 148.0) return c;

  // 近檐压住上层立柱，两边偏殿共用飞檐、格窗与灯笼的笔法。
  float tower = abs(x - y * slope);
  bool side = tower > 33.0 && y < 31.0;
  float tier = side ? 0.0 : min(levels - 1.0, floor(y / 27.0));
  float width = side ? 20.0 : 45.0 - 4.5 * tier;
  float local = side ? abs(tower - 53.0) : tower;
  float t = local / width, h = y - 27.0 * tier;
  float lip = 15.0 + 6.5 * t*t*t*t;
  float ridge = lip + 3.5 + (side ? 7.5 : 15.0) * (1.0 - t) * (1.0 - t);
  if (t < 0.67 && h < lip) {
    bool pane = h > 2.0 && h < 12.0 && mod(local + 2.0, 8.0) > 3.0;
    vec3 frame = t > 0.57 ? hexc(0x87392d) : ink;
    c = mix(c, pane ? mix(stone, amber, lit) : frame, opacity);
  } else if (t <= 1.0 && h >= lip && h <= ridge) {
    float tile = mod(local * 1.1, 5.0);
    vec3 roof = mix(ink, hexc(0x508083), tile < 1.4 ? 0.67 : 0.21);
    c = mix(c, h - lip < 1.5 ? amber : roof, opacity);
  }
  float top = y - levels * 27.0;
  if (tower < 1.5 && top > 0.0 && top < 25.0)
    c = mix(c, ink, opacity);
  if (tower + abs(top - 14.0) * 0.75 < 5.0)
    c = mix(c, amber, opacity);
  float lamp = length(vec2(local - width * 0.82, (h - 12.0) * 0.68));
  if (lamp < 8.0) {
    c = mix(c, mix(hexc(0x87312e), gold, lit), opacity * (1.0 - smoothstep(2.0, 3.1, lamp)));
    c += gold * lit * exp(-lamp * 0.38);
  }
  return c;
}

vec3 abyss(vec2 uv) {
  float storm = uP0.x;
  vec3 dir = vec3((uv.x * 2.0 - 1.0) * TAN_H * ASPECT, (uv.y * 2.0 - 1.0 + CAM_S / 600.0) * TAN_H, -1.0);
  vec3 p = uCam + dir * (CAM_Z + 950.0);
  float n = fbm(p.xy * 0.0017 + vec2(wind() * 0.0009, 40.0), 3);
  float D = mix(1.1, 0.7, smoothstep(0.38, 0.68, n)) * (1.0 - 0.05 * storm) + 0.15 * storm;
  vec3 c = absorb(paperTone(), inkTone(), D * mix(0.62, 1.45, storm));
  vec2 sun = vec2(0.22, 0.86);
  float g = exp(-length((uv - sun) * vec2(0.75, 1.0)) * 2.4);
  c += hexc(0xffad6b) * g * 0.56 * (1.0 - storm) * (0.78 + uP0.z * 0.22);
  c += hexc(0xffd795) * (1.0 - smoothstep(0.037, 0.044, length((uv - sun) * vec2(0.75, 1.0)))) * 0.5 * (1.0 - storm);
  c += hexc(0x9a78ff) * (1.0 - uv.y) * 0.05 * storm;
  return c;
}

vec3 compHook(vec3 col, vec4 F, vec2 uv) {
  vec2 fp = uv * vec2(PLAY_W, PLAY_H);
  vec2 fo = 1.2 / vec2(textureSize(uFog, 0));
  vec4 fR = texture(uFog, uv + vec2(fo.x, 0.0));
  vec4 fL = texture(uFog, uv - vec2(fo.x, 0.0));
  vec4 fU = texture(uFog, uv + vec2(0.0, fo.y));
  vec4 fD = texture(uFog, uv - vec2(0.0, fo.y));
  F = (F * 4.0 + fR + fL + fU + fD) * 0.125;
  vec3 c = abyss(uv) * F.a + F.rgb;

  // 复用 4 邻域双线性采样直接勾云（免去原 12-tap 循环与死代码 lu）
  vec2 outw = vec2(fR.a - fL.a, fU.a - fD.a);
  float g = length(outw);
  float dry = 0.5 + 0.5 * vnoise(fp * 0.9 + 3.0);
  float litSide = smoothstep(0.1, 0.6, dot(outw / (g + 1e-4), vec2(-0.90618, 0.42288)));
  float edge = smoothstep(0.09, 0.45, g) * dry;
  c = absorb(c, inkTone(), edge * (1.0 - litSide) * 0.34);
  c += mix(hexc(0xffbe8c), hexc(0x849ac5), uP0.x) * litSide * edge * 0.32;

  vec2 bs = boltState();
  float flash = bs.x;
  if (flash > 0.03) {
    float seed = bs.y;
    vec2 bb0 = boltScr(vec3(boltXY(0.0, seed), B_TOP));
    vec2 bb1 = boltScr(vec3(boltXY(0.5, seed), 0.5 * (B_TOP + B_BOT)));
    vec2 bb2 = boltScr(vec3(boltXY(1.0, seed), B_BOT));
    vec2 blo = min(bb0, min(bb1, bb2)) - vec2(260.0, 90.0), bhi = max(bb0, max(bb1, bb2)) + vec2(260.0, 90.0);
    if (all(greaterThan(fp, blo)) && all(lessThan(fp, bhi))) {
      float dmin = 1e4;
      vec2 sp = bb0;
      for (int i = 1; i <= 14; i++) {
        float u = float(i) / 14.0;
        vec2 sq = boltScr(vec3(boltXY(u, seed), boltZ(u)));
        dmin = min(dmin, segD(fp, sp, sq));
        sp = sq;
      }
      float dfk = 1e4;
      for (int k = 0; k < 2; k++) {
        float u0; forkXY(0.5, seed, float(k), u0);
        vec2 s0 = vec2(0.0);
        for (int i = 0; i <= 5; i++) {
          float u = u0 + float(i) / 5.0 * 0.38;
          float uu;
          vec2 sq = boltScr(vec3(forkXY(u, seed, float(k), uu), boltZ(u)));
          if (i > 0) dfk = min(dfk, segD(fp, s0, sq));
          s0 = sq;
        }
      }
      float I = sat1((flash - 0.03) * 2.5) * smoothstep(140.0, 310.0, abs(fp.x - 450.0));
      float core = (1.0 - smoothstep(0.6, 3.2, dmin)) + 0.7 * (1.0 - smoothstep(0.4, 2.2, dfk));
      float halo = exp(-dmin * 0.045) * 0.55 + exp(-dfk * 0.06) * 0.25;
      float vis = mix(1.0, 0.55, sat1((1.0 - F.a) * 1.2));
      c += hexc(0xc4b4ff) * halo * I * 0.9 * vis;
      c = mix(c, hexc(0xfce2f8), sat1(core) * I * vis);
    }
  }
  // 落印时风暴散开，一轮红日从城墙后升起。日轮和云影都留在弹幕下层。
  if (uP1.w > 0.0) {
    vec2 sun = fp - vec2(450.0, 384.0 + 279.0 * uP1.w);
    float r = length(sun);
    float mist = smoothstep(-111.0, 8.0, sun.y + 27.0 * vnoise(sun * vec2(0.01, 0.07)));
    c = mix(c, hexc(0xff7246), uP1.w * mist * (1.0 - smoothstep(124.0, 127.0, r)) * 0.85);
    c += hexc(0xffac56) * exp(-0.006 * r) * uP1.w * 0.45;
  }
  return floatingCity(c, fp);
}`;

const SCENE: Bg3D = { glsl: GLSL, fogFS: FOG, compHook: HOOK, fogTop: 560, fogDiv: 3, camS: 830, volumetricOnly: true };

export const BG_STAGE3: BgDef = {
  id: 'stage3',
  tint: 0x5a3c8c,
  params: { p0: [0, 0.55, 0, 0], p1: [1, 0, 0, 0] },
  scene3d: SCENE,
};

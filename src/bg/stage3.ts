import type { BgDef } from './header';
import type { Bg3D } from '../gl/scene3d';

/**
 * 第三幕 · 云海雷（纯体积快路径：跳过无用高度图/地形光栅/墨线，用预烘焙 3D Worley 纹理替代 8 邻格循环，移除全部死计算）。
 */
const GLSL = `
vec3 sunDir() { return normalize(vec3(-0.55, -0.45, 0.75)); }
vec3 paperTone() { return mix(hexc(0xf6e2bc), hexc(0xb4b2bc), uP0.x); }
vec3 inkTone() { return mix(hexc(0x4a3f60), hexc(0x24242c), uP0.x) / vec3(0.86); }

float cloudCover() { return mix(0.30, 0.64, uP0.y) + 0.07 * uP0.x; }
float spd() { return uP1.x * (1.0 + 0.5 * uP0.w); }
const float Z_BASE = -330.0;

// 单/双次硬件 3D 纹理采样替代原 24 邻格循环，云团饱满度与柔和度一致且片元开销暴降 10×+
float cloudD(vec3 p, int oct, out float h) {
  h = 0.0;
  float storm = uP0.x;
  vec2 w = p.xy + vec2(uTime * 7.0 * spd(), 0.0);
  float cov = fbm(w * 0.0038 + 3.0, oct >= 2 ? 3 : 2);
  float c = smoothstep(1.0 - cloudCover() - 0.12, 1.0 - cloudCover() + 0.08, cov);
  if (c <= 0.0) return 0.0;
  float tw = smoothstep(0.52 - 0.10 * storm, 0.78, vnoise(w * 0.0042 + 9.0) * 0.6 + (oct >= 2 ? vnoise(w * 0.0095) : 0.5) * 0.4);
  float Ht = 260.0 + 130.0 * storm + tw * (220.0 + 180.0 * storm);
  float zb = Z_BASE + 40.0 * vnoise(w * 0.004);
  h = (p.z - zb) / max(Ht, 1.0);
  if (h < 0.0 || h > 1.0) return 0.0;
  float prof = smoothstep(0.0, 0.14, h) * (1.0 - smoothstep(0.82, 1.0, h));
  float b = prof * (0.30 + 0.70 * c);
  if (b < 0.06) return 0.0;
  vec3 pn = vec3(w, p.z);
  vec2 w01 = texture(uCloudTex, pn * 0.001875).rg;
  float q = w01.r * 0.38 + (oct >= 2 ? w01.g * 0.34 : 0.17) + (oct >= 3 ? texture(uCloudTex, pn * 0.01125 + 0.31).r * 0.28 : 0.14);
  q = clamp((q - 0.5) * 1.6 + 0.5, 0.0, 1.0);
  float d = b - (1.0 - q) * (0.35 + 0.65 * h) - 0.02;
  return clamp(d * 3.4 - 0.12, 0.0, 1.0);
}

const float B_TOP = 470.0, B_BOT = -330.0;
vec2 boltState() {
  float t8 = floor(uTime * 0.9), ph = fract(uTime * 0.9);
  float r8 = hash21(vec2(t8, 3.0));
  float autoF = step(0.30, r8) * smoothstep(0.05, 0.4, uP0.x) * uP1.y * exp(-ph * 7.0) * (0.6 + 0.4 * sin(ph * 60.0));
  float f = max(uFlash, autoF);
  return vec2(f, uFlash > autoF ? floor(uTime * 4.0) : t8);
}
vec2 boltRoot(float seed) { return vec2(150.0 + 600.0 * hash21(vec2(seed, 11.0)), uScroll + 300.0 + 560.0 * hash21(vec2(seed, 13.0))); }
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
      vec2 w = p.xy + vec2(uTime * 11.0 * spd(), 0.0);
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
  float D = 1.0 - smoothstep(0.42, 1.25, Bavg);
  D = clamp(D + 0.22 * storm * (1.0 - Eavg) * smoothstep(0.0, 0.3, D + 0.3), 0.0, 1.0);
  D *= 1.0 - 0.8 * sat1(Eavg * 0.9);
  float q = (D + 0.10 * (vnoise(fp * 0.03 + 3.0) - 0.5)) * 3.0;
  float blockD = (floor(q) + smoothstep(0.30, 0.70, fract(q))) / 3.0;
  D = mix(D, clamp(blockD, 0.0, 1.0), 0.2);
  vec3 paper = paperTone(), inkT = inkTone();
  vec3 c = absorb(paper, inkT, D * mix(1.5, 1.35, storm));
  float lit = clamp(Ldir / max(cov, 1e-3) - 0.5, 0.0, 1.0);
  c *= mix(vec3(1.0), vec3(1.10, 0.98, 0.82), lit * (1.0 - storm));
  c *= 1.0 + storm * 1.6 * (1.0 - D);
  c += hexc(0xd0c4ff) * Eavg * 0.5;
  c += hexc(0xc08cff) * uP0.w * 0.10 * (1.0 - uBeat) * cov;
  o = vec4(c * cov, T);
}`;

const HOOK = `
float segD(vec2 p, vec2 a, vec2 b) { vec2 pa = p - a, ba = b - a; return length(pa - ba * clamp(dot(pa, ba) / max(dot(ba, ba), 1e-4), 0.0, 1.0)); }

float palaceTower(vec2 uv, float cx, float base, float ht, float wid) {
  vec2 p = uv - vec2(cx, base);
  float island = (1.0 - smoothstep(0.0, 0.002, abs(p.x) - wid * 1.9 * clamp(1.0 + p.y * 14.0, 0.0, 1.0)))
    * smoothstep(-0.04, -0.036, p.y) * (1.0 - smoothstep(0.0, 0.002, p.y));
  float body = (1.0 - smoothstep(0.0, 0.002, abs(p.x) - wid))
    * (1.0 - smoothstep(0.0, 0.002, -p.y)) * (1.0 - smoothstep(ht * 0.8, ht * 0.8 + 0.002, p.y));
  float roof = 0.0;
  for (int i = 0; i < 3; i++) {
    float yy = ht * (0.36 + 0.23 * float(i));
    float w = wid * (1.7 - 0.22 * float(i));
    float eave = (1.0 - smoothstep(0.0, 0.002, abs(p.x) - w * (1.0 - clamp((p.y - yy) * 35.0, 0.0, 0.4))))
      * (1.0 - smoothstep(0.0, 0.002, yy - p.y)) * (1.0 - smoothstep(yy + 0.012, yy + 0.014, p.y));
    roof = max(roof, eave);
  }
  float spire = (1.0 - smoothstep(0.0, 0.002, abs(p.x) - 0.002))
    * (1.0 - smoothstep(0.0, 0.002, ht * 0.80 - p.y)) * (1.0 - smoothstep(ht * 1.08, ht * 1.1, p.y));
  return max(max(island, body), max(roof, spire));
}

vec3 abyss(vec2 uv) {
  float storm = uP0.x;
  vec3 dir = vec3((uv.x * 2.0 - 1.0) * TAN_H * ASPECT, (uv.y * 2.0 - 1.0 + CAM_S / 600.0) * TAN_H, -1.0);
  vec3 p = uCam + dir * (CAM_Z + 950.0);
  float n = fbm(p.xy * 0.0017 + vec2(uTime * 0.012 * spd(), 40.0), 4);
  float D = mix(1.1, 0.7, smoothstep(0.38, 0.68, n)) * (1.0 - 0.05 * storm) + 0.15 * storm;
  vec3 c = absorb(paperTone(), inkTone(), D * mix(1.5, 4.5, storm));
  vec2 sun = vec2(0.22, 0.86);
  float g = exp(-length((uv - sun) * vec2(0.75, 1.0)) * 2.4);
  c += hexc(0xffb868) * g * 0.42 * (1.0 - storm) * (0.6 + uP0.z * 0.4);
  c += hexc(0xffd795) * (1.0 - smoothstep(0.037, 0.044, length((uv - sun) * vec2(0.75, 1.0)))) * 0.5 * (1.0 - storm);
  c += hexc(0x9a78ff) * (1.0 - uv.y) * 0.05 * storm;
  if (uP0.z > 0.01 && uv.y > 0.55) {
    float rise = smoothstep(0.0, 1.0, uP0.z);
    float base = 0.69 + rise * 0.08;
    float sway = 0.012 * sin(uScroll * 0.0002);
    float pal = palaceTower(uv, 0.31 + sway, base, 0.082, 0.019);
    pal = max(pal, palaceTower(uv, 0.52 + sway, base + 0.012, 0.13, 0.028));
    pal = max(pal, palaceTower(uv, 0.72 + sway, base - 0.014, 0.095, 0.021));
    vec3 palCol = mix(hexc(0x4c3855), hexc(0x241a3d), storm);
    c = mix(c, palCol, pal * rise * 0.82);
  }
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
  c = absorb(c, inkTone(), smoothstep(0.09, 0.40, g) * litSide * dry * 1.3);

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
      float I = sat1((flash - 0.03) * 2.5);
      float core = (1.0 - smoothstep(0.6, 3.2, dmin)) + 0.7 * (1.0 - smoothstep(0.4, 2.2, dfk));
      float halo = exp(-dmin * 0.045) * 0.55 + exp(-dfk * 0.06) * 0.25;
      float vis = mix(1.0, 0.55, sat1((1.0 - F.a) * 1.2));
      c += hexc(0xc4b4ff) * halo * I * 0.9 * vis;
      c = mix(c, hexc(0xfff8ff) * 1.6, sat1(core) * I * vis);
    }
  }
  return c;
}`;

const SCENE: Bg3D = { glsl: GLSL, fogFS: FOG, compHook: HOOK, fogTop: 560, fogDiv: 3, volumetricOnly: true };

export const BG_STAGE3: BgDef = {
  id: 'stage3',
  tint: 0x5a3c8c,
  params: { p0: [0, 0.55, 0, 0], p1: [1, 1, 0, 0] },
  scene3d: SCENE,
};

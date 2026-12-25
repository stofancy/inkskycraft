// 断桥一景共用的几盏灯：两岸灯笼、成桥时的光头、飞来的火球。山石、桥板、桥工按同一组灯受光。
import type { Program } from './util';

export const LIGHTS = 4;

export const NOISE_GLSL = `
float hash(vec2 p) { vec3 q = fract(vec3(p.xyx) * .1031); q += dot(q, q.yzx + 33.33); return fract((q.x + q.y) * q.z); }
float noise(vec2 p) { vec2 i = floor(p), f = fract(p); f = f * f * (3. - 2. * f);
  return mix(mix(hash(i), hash(i + vec2(1, 0)), f.x), mix(hash(i + vec2(0, 1)), hash(i + vec2(1, 1)), f.x), f.y); }
float fbm(vec2 p) { return noise(p) * .55 + noise(p * 2.13 + 5.7) * .29 + noise(p * 4.37 + 1.3) * .16; }`;

export const LIGHT_GLSL = `
uniform vec4 uLamp[${LIGHTS}];  // 位置、半径
uniform vec4 uLampCol[${LIGHTS}];
vec3 sceneLight(vec2 p) {
  vec3 s = vec3(0.);
  for (int i = 0; i < ${LIGHTS}; i++) {
    float k = max(0., 1. - length((p - uLamp[i].xy) * vec2(1., 1.15)) / max(uLamp[i].z, 1.));
    s += uLampCol[i].rgb * k * k;
  }
  return s;
}`;

export class SceneLight {
  private readonly at = new Float32Array(LIGHTS * 4);
  private readonly col = new Float32Array(LIGHTS * 4);
  set(i: number, x: number, y: number, radius: number, r: number, g: number, b: number, k = 1) {
    const o = i * 4;
    this.at[o] = x; this.at[o + 1] = y; this.at[o + 2] = radius;
    this.col[o] = r * k; this.col[o + 1] = g * k; this.col[o + 2] = b * k;
  }
  apply(p: Program) { p.set('uLamp', this.at).set('uLampCol', this.col); }
}

// 渲染总调度：共享 DepthTarget、按需+后台预编译背景、修复边框 sRGB 与玩家三色火力动态光影联动。
import { ALL_SPRITES } from '../art/index';
import type { SpriteDef } from '../art/types';
import { bridgeLandscape, type Retreats } from '../art/rescue-bridge';
import { BG_HEADER, FRAME_HEADER, type BgDef, type Vec4 } from '../bg/header';
import { BACKGROUNDS, FRAME_FRAG } from '../bg/index';
import { publicURL } from '../core/assets';
import { PLAY_H, PLAY_W, type Rect, type Settings } from '../types';
import { Atlas } from './atlas';
import { BulletRenderer } from './bullets';
import { DebrisSystem } from './debris';
import { FireballSystem } from './fireball';
import { Fluid } from './fluid';
import { LightBuffer } from './lightbuf';
import { ParticleSystem } from './particles';
import { Post } from './post';
import { RibbonBatch, RibbonRenderer } from './ribbons';
import { River, type RiverFrame } from './river';
import { GpuTimer, Lights, Scene3D } from './scene3d';
import { SpriteRenderer, type SpriteLayer } from './sprites';
import { ThunderSystem } from './thunder';
import { ImpactSystem } from './impact';
import { InkBursts } from './ink-bursts';
import { SpellLayer } from './spell';
import { MoveTitles } from './move-titles';
import { TONEMAP_GLSL } from './tonemap';
import { DepthTarget, FS_TRI_VS, Program, Target, fullscreen, type GL } from './util';

const PANORAMAS: Record<string, string> = {
  stage1: 'stage1-dawn', stage2: 'stage2-river', stage3: 'stage3-storm',
};
const PARTICLES = { high: 32768, ultra: 65536 };

const SUN: Record<string, { dir: [number, number, number]; col: [number, number, number]; amb: [number, number, number]; shadow: [number, number, number, number] }> = {
  stage1: { dir: norm3(-0.78, 0.12, 0.48), col: [1.0, 0.98, 0.92], amb: [0.62, 0.64, 0.68], shadow: [26, 40, 0.42, 3.5] },
  stage2: { dir: norm3(-0.5, -0.35, 0.72), col: [0.55, 0.68, 1.0], amb: [1.1, 1.3, 1.8], shadow: [16, 30, 0.30, 3.8] },
  stage3: { dir: norm3(-0.55, -0.45, 0.75), col: [1.0, 1.0, 1.0], amb: [0.6, 0.6, 0.6], shadow: [18, 34, 0.14, 4.5] },
  title: { dir: norm3(-0.78, 0.12, 0.48), col: [1.0, 0.98, 0.92], amb: [0.5, 0.5, 0.5], shadow: [26, 40, 0.42, 3.5] },
};
function norm3(x: number, y: number, z: number): [number, number, number] {
  const l = Math.hypot(x, y, z);
  return [x / l, y / l, z / l];
}

interface BgProgs { def: BgDef; bg: Program | null; fg: Program | null; s3: Scene3D | null }

const COPY = `#version 300 es
precision highp float; uniform sampler2D uTex; in vec2 vUv; out vec4 o; void main(){ o = vec4(texture(uTex, vUv).rgb, 1.0); }`;

export class Renderer {
  readonly gl: GL;
  readonly atlas: Atlas;
  sprites!: SpriteRenderer;
  bullets!: BulletRenderer;
  ribbons!: RibbonRenderer;
  fluid!: Fluid;
  post!: Post;
  partLow!: ParticleSystem;
  partHigh!: ParticleSystem;
  fireballs!: FireballSystem;
  debris!: DebrisSystem;
  thunder!: ThunderSystem;
  impact!: ImpactSystem;
  inkBursts!: InkBursts;
  moveTitles!: MoveTitles;
  spell!: SpellLayer;
  mantraDim = 1;
  mantraShake: [number, number] = [0, 0];
  fluidReal = false;
  private lastFluidReal = 0;
  private mantraWash!: Program;
  lightBuf!: LightBuffer;
  lightBufK = 0.65;
  shotLight: [number, number, number] = [1.0, 0.42, 0.28];

  ground!: SpriteLayer;
  shadows!: SpriteLayer;
  air!: SpriteLayer;
  player!: SpriteLayer;
  items!: SpriteLayer;
  top!: SpriteLayer;
  ribbonMid = new RibbonBatch();
  ribbonTop = new RibbonBatch();

  /** 玩家子弹发出的屏幕光斑缓存（每帧由 Player.draw 写入，供 3D 场景弹光与枪口光采集）。 */
  private shotPos = new Float32Array(512);
  private shotPosN = 0;

  readonly lights = new Lights();
  timer: GpuTimer | null = null;
  startTimer(only: 'bg' | 'frame'): GpuTimer {
    this.timer = new GpuTimer(this.gl);
    this.timer.only = only;
    return this.timer;
  }
  quality: 'high' | 'ultra' = 'ultra';
  private texScale = 1;
  private compactGlow = false;
  private lastReal = 0;
  private lastTime = 0;
  scene!: Target;
  private bgTarget!: Target;
  private river?: River;
  private riverFrame?: RiverFrame;
  private copy!: Program;
  private frameProg!: Program;
  private panorama!: WebGLTexture;
  private landscape?: HTMLImageElement;
  private panoramaReady = false;
  private bgs = new Map<string, BgProgs>();
  bgId = 'title';
  bgParams: Vec4[] = [[0, 0, 0, 0], [0, 0, 0, 0], [0, 0, 0, 0], [0, 0, 0, 0]];
  tint: [number, number, number] = [0.6, 0.05, 0.02];
  private shadowCfg: [number, number, number, number] = [26, 40, 0.42, 3.5];

  playPx: Rect = { x: 0, y: 0, w: 1, h: 1 };
  playCss: Rect = { x: 0, y: 0, w: 1, h: 1 };
  renderScale = 1;
  onResize: (() => void) | null = null;
  /** 触控时缩进画幅，逻辑坐标、指针与渲染仍共用 playCss。 */
  playInsets?: (w: number, h: number) => { bottom: number; margin: number };

  constructor(readonly canvas: HTMLCanvasElement) {
    const gl = canvas.getContext('webgl2', {
      alpha: false, antialias: false, depth: false, stencil: false,
      premultipliedAlpha: true, preserveDrawingBuffer: false, powerPreference: 'high-performance',
    });
    if (!gl) throw new Error('需要 WebGL2');
    if (!gl.getExtension('EXT_color_buffer_float')) throw new Error('需要 EXT_color_buffer_float');
    gl.getExtension('EXT_float_blend');
    gl.getExtension('OES_texture_float_linear');
    this.gl = gl;
    this.atlas = new Atlas(gl, id => /^(e|b|m|s2|s3|pipeline)_/.test(id) || /^pd-(head|body|claw|tail|register|stamp)$/.test(id));
  }

  gpuName(): string {
    const gl = this.gl;
    const ext = gl.getExtension('WEBGL_debug_renderer_info');
    return String(ext ? gl.getParameter(ext.UNMASKED_RENDERER_WEBGL) : gl.getParameter(gl.RENDERER));
  }

  /** 注册本帧玩家投射物光源位置（供 3D 地形/水面/云海交互光影使用）。 */
  addShotLight(x: number, y: number): void {
    if (this.shotPosN * 2 + 2 > this.shotPos.length) {
      const next = new Float32Array(this.shotPos.length * 2);
      next.set(this.shotPos);
      this.shotPos = next;
    }
    const o = this.shotPosN++ * 2;
    this.shotPos[o] = x;
    this.shotPos[o + 1] = y;
  }

  async init(settings: Settings, onProgress: (p: number) => void, extraSprites?: SpriteDef[]): Promise<void> {
    const gl = this.gl;
    this.renderScale = settings.renderScale;
    this.quality = settings.quality;
    const pxPerUnit = (window.innerHeight * (window.devicePixelRatio || 1)) / PLAY_H;
    this.texScale = Math.min(2.5, Math.max(1.25, Math.ceil(pxPerUnit * 4) / 4));
    // 高像素密度触屏的柔光以战场逻辑分辨率绘制；机体、题字和碰撞仍用原精度。
    this.compactGlow = navigator.maxTouchPoints > 0 && matchMedia('(pointer: coarse)').matches && devicePixelRatio >= 2;
    const defs = extraSprites?.length ? [...ALL_SPRITES, ...extraSprites] : ALL_SPRITES;
    await this.atlas.build(defs, this.texScale, (p) => onProgress(p * 0.85), this.glowScale());
    this.sprites = new SpriteRenderer(gl, this.atlas);
    this.bullets = new BulletRenderer(gl);
    this.ribbons = new RibbonRenderer(gl);
    const ultra = settings.quality === 'ultra';
    this.fluid = new Fluid(gl, settings.quality);
    this.post = new Post(gl);
    this.partLow = new ParticleSystem(gl, PARTICLES[this.quality]);
    this.partHigh = new ParticleSystem(gl, PARTICLES[this.quality] * 2);
    this.fireballs = new FireballSystem(gl);
    const sharedDepth = new DepthTarget(gl);
    this.debris = new DebrisSystem(gl, sharedDepth);
    this.thunder = new ThunderSystem(gl, sharedDepth);
    this.impact = new ImpactSystem(gl);
    this.fireballs.quality = ultra ? 1 : 0.75;
    this.fireballs.scale = 0.5;
    this.lightBuf = new LightBuffer(gl);
    this.ground = this.sprites.layer();
    this.shadows = this.sprites.layer();
    this.air = this.sprites.layer();
    this.player = this.sprites.layer(64);
    this.items = this.sprites.layer();
    this.top = this.sprites.layer(64);
    this.inkBursts = new InkBursts(this.sprites.layer(128));
    this.spell = new SpellLayer(gl);
    this.moveTitles = new MoveTitles(this.sprites.layer(1));
    this.mantraWash = new Program(
      gl,
      FS_TRI_VS,
      `#version 300 es
precision highp float;uniform float dim;out vec4 o;void main(){o=vec4(vec3(dim),1.);}`,
    );
    this.copy = new Program(gl, FS_TRI_VS, COPY);
    // 主游戏边框直接绘制到默认 sRGB 缓冲，补齐 Neutral 色调映射 + sRGB 编码
    this.frameProg = new Program(gl, FS_TRI_VS, FRAME_HEADER + '#define FRAME_SRGB\n' + TONEMAP_GLSL + FRAME_FRAG);
    this.panorama = gl.createTexture()!;
    gl.bindTexture(gl.TEXTURE_2D, this.panorama);
    gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA8, 1, 1, 0, gl.RGBA, gl.UNSIGNED_BYTE, null);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.LINEAR);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE);
    this.scene = new Target(gl, 4, 4, 'rgba16f');
    this.bgTarget = new Target(gl, 4, 4, 'rgba16f');
    onProgress(0.92);
    // 仅先编译标题背景，其余 3D 关卡背景在空闲时逐个分帧预编译，大幅缩短首屏启动卡顿
    this.bgProgs('title');
    this.resize();
    window.addEventListener('resize', () => this.resize());
    await this.spell.loaded;
    onProgress(1);
    const rest = Object.keys(BACKGROUNDS).filter((id) => id !== 'title');
    const warm = () => {
      const next = rest.shift();
      if (!next) return;
      this.bgProgs(next);
      if (next === this.bgId) this.resizeBg();
      setTimeout(warm, 80);
    };
    setTimeout(warm, 200);
  }

  private bgProgs(id: string): BgProgs {
    let p = this.bgs.get(id);
    if (!p) {
      const def = BACKGROUNDS[id] ?? BACKGROUNDS.title;
      // 跟随第一关背景预绘山石，避免吞桥兽出场时同步生成整幅山水。
      if (id === 'stage1') bridgeLandscape();
      p = {
        def,
        bg: def.frag ? new Program(this.gl, FS_TRI_VS, BG_HEADER + def.frag) : null,
        fg: def.fg ? new Program(this.gl, FS_TRI_VS, BG_HEADER + def.fg) : null,
        s3: def.scene3d ? new Scene3D(this.gl, def.scene3d, this.quality) : null,
      };
      this.bgs.set(id, p);
      // 高档只预热其他幕着色器，等入场再分配大幅的颜色、法线与深度缓冲。
      if (this.quality === 'ultra' && this.playPx.w > 1) p.s3?.resize(this.playPx.w, this.playPx.h);
    }
    return p;
  }

  setBackground(id: string): void {
    if (id !== this.bgId) {
      if (this.quality === 'high') this.bgs.get(this.bgId)?.s3?.resize(8, 8);
      // 三幕共用一张纹理，切关时丢弃旧请求。加载中和离线时保留纸墨底。
      this.panoramaReady = false;
      this.landscape = undefined;
      if (PANORAMAS[id]) {
        const image = this.landscape = new Image();
        image.decoding = 'async';
        image.src = publicURL('art/panoramas/' + PANORAMAS[id] + '.webp');
        image.decode().then(() => {
          if (this.landscape !== image) return;
          const gl = this.gl;
          gl.bindTexture(gl.TEXTURE_2D, this.panorama);
          gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA8, gl.RGBA, gl.UNSIGNED_BYTE, image);
          this.landscape = undefined;
          this.panoramaReady = true;
        }).catch(() => { /* 沿用纸墨底 */ });
      }
    }
    this.riverFrame = undefined;
    this.river?.reset();
    this.bgId = id;
    const sun = SUN[id] ?? SUN.stage1;
    this.shadowCfg = sun.shadow;
    this.fireballs.sun = sun.dir;
    this.fireballs.sunCol = sun.col;
    this.fireballs.amb = sun.amb;
    this.debris.sun = sun.dir;
    this.debris.sunCol = sun.col;
    this.debris.amb = sun.amb;
    this.partLow.sun = sun.dir; this.partLow.sunCol = sun.col; this.partLow.amb = sun.amb;
    this.partHigh.sun = sun.dir; this.partHigh.sunCol = sun.col; this.partHigh.amb = sun.amb;
    const def = this.bgProgs(id).def;
    const P = def.params ?? {};
    this.bgParams = [
      [...(P.p0 ?? [0, 0, 0, 0])] as Vec4, [...(P.p1 ?? [0, 0, 0, 0])] as Vec4,
      [...(P.p2 ?? [0, 0, 0, 0])] as Vec4, [...(P.p3 ?? [0, 0, 0, 0])] as Vec4,
    ];
    const t = def.tint ?? 0xd8391f;
    this.tint = [Math.pow(((t >> 16) & 255) / 255, 2.2), Math.pow(((t >> 8) & 255) / 255, 2.2), Math.pow((t & 255) / 255, 2.2)];
    this.resizeBg();
  }

  private glowScale(): number {
    return this.compactGlow && this.quality === 'high' ? 1 : this.texScale;
  }

  setQuality(q: 'high' | 'ultra'): void {
    if (q === this.quality) return;
    this.quality = q;
    this.fluid.setQuality(q);
    this.partLow.setCapacity(PARTICLES[q]);
    this.partHigh.setCapacity(PARTICLES[q] * 2);
    if (this.compactGlow) this.atlas.setGlowScale(this.glowScale()).catch(e => console.warn('发光图集保留原精度', e));
    this.fireballs.quality = q === 'ultra' ? 1 : 0.75;
    this.fireballs.scale = 0.5;
    this.fireballs.resize(this.playPx.w, this.playPx.h);
    for (const [id, p] of this.bgs) {
      if (q === 'high' && id !== this.bgId) p.s3?.resize(8, 8);
      p.s3?.setQuality(q);
    }
    this.resizeBg();
  }

  setRenderScale(s: number): void {
    this.renderScale = s;
    this.resize();
  }

  resize(): void {
    const dpr = (window.devicePixelRatio || 1) * this.renderScale;
    const cssW = window.innerWidth, cssH = window.innerHeight;
    const cw = Math.max(1, Math.round(cssW * dpr)), ch = Math.max(1, Math.round(cssH * dpr));
    if (this.canvas.width !== cw || this.canvas.height !== ch) {
      this.canvas.width = cw;
      this.canvas.height = ch;
    }
    const inset = this.playInsets?.(cssW, cssH);
    const available = cssH - (inset?.bottom ?? 0);
    let ph = available - 2 * (inset?.margin ?? 0), pw = ph * 0.75;
    if (pw > cssW) { pw = cssW; ph = pw / 0.75; }
    this.playCss = { x: (cssW - pw) / 2, y: (available - ph) / 2, w: pw, h: ph };
    this.playPx = {
      x: Math.round(this.playCss.x * dpr), y: Math.round(this.playCss.y * dpr),
      w: Math.round(pw * dpr), h: Math.round(ph * dpr),
    };
    this.scene.resize(this.playPx.w, this.playPx.h);
    this.post.resize(this.playPx.w, this.playPx.h);
    this.fireballs?.resize(this.playPx.w, this.playPx.h);
    this.lightBuf?.resize(this.playPx.w, this.playPx.h);
    this.resizeBg();
    this.onResize?.();
  }

  private resizeBg(): void {
    if (!this.bgTarget) return;
    const P = this.bgProgs(this.bgId);
    // 3D 场景直接合成到 scene；临时背景纹理只用于需要放大的平面背景。
    if (P.s3) {
      P.s3.resize(this.playPx.w, this.playPx.h);
      return;
    }
    const s = P.def.scale ?? 1;
    this.bgTarget.resize(this.playPx.w * s, this.playPx.h * s);
  }

  private setBgUniforms(p: Program, w: number, h: number, time: number, scroll: number, beat: number, flash: number): void {
    p.use().set('uRes', w, h).set('uTime', time).set('uScroll', scroll).set('uBeat', beat).set('uFlash', flash)
      .set('uP0', this.bgParams[0]).set('uP1', this.bgParams[1]).set('uP2', this.bgParams[2]).set('uP3', this.bgParams[3]);
  }

  /** 只在当前帧的背景上铺开峡谷，交给后续战斗层和镜头统一处理。 */
  drawRiver(time: number, progress: number, crossing: number, stroke: readonly number[], reverse: boolean,
    retreat: Retreats, alpha: number, warning?: RiverFrame['warning']): void {
    this.riverFrame = { time, progress, crossing, stroke, reverse, retreat, alpha, warning };
  }

  render(time: number, real: number, scroll: number, beat: number, bgFlash: number): void {
    const gl = this.gl;
    const P = this.bgProgs(this.bgId);
    this.partLow.time = time;
    this.partHigh.time = time;
    this.sprites.time = time;

    const tm = this.timer;
    if (tm && tm.only === 'frame') tm.begin('frame');
    // 世界时钟已包含慢放、顿帧和暂停。一次绘制可合并多步，录制跳帧时也限制单次平流距离。
    const fluidDt = this.fluidReal ? Math.min(real - this.lastFluidReal, 1 / 30) : Math.min(time - this.lastTime, 4 / 60);
    this.lastFluidReal = real;
    this.lastTime = time;
    if (fluidDt > 0 && this.bgId !== 'title') this.fluid.step(fluidDt);

    // 1. 背景
    gl.disable(gl.BLEND);
    if (tm && tm.only === 'bg') tm.begin('bg');
    if (P.s3) {
      this.collectLights(real);
      const hasLightBuf = this.buildLightBuf(time);
      P.s3.render(this.scene, {
        time, scroll, beat, flash: bgFlash, params: this.bgParams,
        lightTex: hasLightBuf ? this.lightBuf.target.tex : null, lightK: this.lightBufK,
      }, this.lights);
      this.lights.endFrame();
    } else {
      const scaled = (P.def.scale ?? 1) !== 1;
      const bgT = scaled ? this.bgTarget : this.scene;
      bgT.bind();
      this.setBgUniforms(P.bg!, bgT.w, bgT.h, time, scroll, beat, bgFlash);
      fullscreen(gl);
      if (scaled) {
        this.scene.bind();
        this.copy.use().tex('uTex', this.bgTarget.tex);
        fullscreen(gl);
      }
    }
    if (tm && tm.only === 'bg') tm.end();

    this.scene.bind();
    gl.enable(gl.BLEND);
    gl.blendFunc(gl.ONE, gl.ONE_MINUS_SRC_ALPHA);
    if (this.riverFrame) {
      this.river ??= new River(gl);
      this.river.draw(this.riverFrame);
      this.riverFrame = undefined;
    } else {
      this.river?.reset();
    }
    const S = this.sprites;
    // 先压暗背景；随后绘制的战斗对象、亮芯、敌弹保持本身亮度。
    if (this.mantraDim < 1) {
      this.scene.bind();
      gl.enable(gl.BLEND);
      gl.blendFunc(gl.ZERO, gl.SRC_COLOR);
      this.mantraWash.use().set('dim', this.mantraDim);
      fullscreen(gl);
      gl.blendFunc(gl.ONE, gl.ONE_MINUS_SRC_ALPHA);
    }
    const sh = this.shadowCfg;
    // 2. 地面 → 3. 各幕太阳匹配投影 → 4. 墨流体 → 5. 低层粒子
    S.draw(this.ground);
    S.draw(this.shadows, 1, sh[0], sh[1], 0.92, sh[2], sh[3]);
    if (this.bgId !== 'title') this.fluid.composite(time, 1.6);
    this.partLow.draw();
    // 6. 空中敌机 → 7. 碎片/火球/墨爆 → 8. 玩家与光带 → 9. 道具
    S.draw(this.air);
    this.debris.draw(time, this.scene);
    this.fireballs.draw(time, this.scene);
    this.inkBursts.draw(time);
    S.draw(this.inkBursts.layer);
    this.inkBursts.layer.clear();
    this.ribbons.draw(this.ribbonMid, time);
    this.thunder.draw(time, this.scene);
    S.draw(this.player);
    this.impact.draw(time, this.scene);
    S.draw(this.items);
    // 10. 前景（云、雨）
    if (P.fg) {
      this.setBgUniforms(P.fg, this.scene.w, this.scene.h, time, scroll, beat, bgFlash);
      fullscreen(gl);
    }
    // 11. 高层粒子 → 12. 题字/敌弹 → 13. 一笔与敌方激光 → 14. 印章
    if (this.fluidReal) {
      this.spell.drawBack(real);
      this.spell.drawGlyphs(real);
    }
    this.partHigh.draw();
    this.moveTitles.draw(real);
    S.draw(this.moveTitles.layer);
    this.moveTitles.layer.clear();
    this.bullets.draw(time, this.post);
    this.ribbons.draw(this.ribbonTop, time);
    if (this.fluidReal) this.spell.drawTop(real);
    S.draw(this.top);
    gl.disable(gl.BLEND);

    // 边框（仅绘制左右两侧，跳过游戏区内部 65% 像素）与游戏区后处理
    gl.bindFramebuffer(gl.FRAMEBUFFER, null);
    gl.viewport(0, 0, this.canvas.width, this.canvas.height);
    const pp = this.playPx;
    const flipY = this.canvas.height - pp.y - pp.h;
    if (pp.x > 0 || flipY > 0) {
      this.frameProg.use().set('uRes', this.canvas.width, this.canvas.height)
        .tex('uLandscape', this.panorama).set('uPainted', this.panoramaReady ? 1 : 0)
        .set('uPlay', pp.x, flipY, pp.w, pp.h).set('uTime', real).set('uBeat', beat).set('uTint', this.tint).set('uFlash', bgFlash * 0.3);
      fullscreen(gl);
    }
    this.post.render(this.scene, real, pp.x, flipY, pp.w, pp.h);

    this.ground.clear();
    this.shadows.clear();
    this.air.clear();
    this.player.clear();
    this.items.clear();
    this.top.clear();
    this.ribbonMid.clear();
    this.ribbonTop.clear();
    this.thunder.clear();
    this.impact.clear();
    this.bullets.clear();
    this.shotPosN = 0;
    if (tm) { if (tm.only === 'frame') tm.end(); tm.poll(); }
  }

  /** 弹光缓冲：收集敌弹、玩家三色火力、光束、火球投射到 3D 场景的柔光。 */
  private buildLightBuf(time: number): boolean {
    const LB = this.lightBuf;
    const B = this.bullets, BD = B.data;
    for (let i = 0; i < B.count; i++) {
      const o = i * 12, a = BD[o + 9] * 0.5;
      LB.blob(BD[o], BD[o + 1], BD[o + 3] * 3.4 + 10, BD[o + 5] * a, BD[o + 6] * a, BD[o + 7] * a);
    }
    const sp = this.shotPos, sl = this.shotLight;
    const sr = sl[0] * 0.36, sg = sl[1] * 0.36, sb = sl[2] * 0.36;
    for (let i = 0; i < this.shotPosN; i++) {
      LB.blob(sp[i * 2], sp[i * 2 + 1], 48, sr, sg, sb);
    }
    const pushBeam = (ax: number, ay: number, bx: number, by: number, r: number, g: number, b: number, a: number) => {
      LB.seg(ax, ay, bx, by, 72, r * a * 0.5, g * a * 0.5, b * a * 0.5);
    };
    this.ribbonMid.forEachBeam(pushBeam);
    this.ribbonTop.forEachBeam(pushBeam);
    this.fireballs.forEachGlow(time, (x, y, r, cr, cg, cb) => LB.blob(x, y, r * 1.6, cr * 0.25, cg * 0.25, cb * 0.25));
    return LB.flush();
  }

  /** 推进衰减光，并从光束与玩家火力推出动态 3D 点光源。 */
  private collectLights(real: number): void {
    const L = this.lights;
    L.tick(Math.min(0.1, Math.max(0, real - this.lastReal)));
    this.lastReal = real;
    const addBeams = (b: RibbonBatch, k: number): void => {
      b.forEachBeam((ax, ay, bx, by, r, g, bl, a) => {
        const len = Math.hypot(bx - ax, by - ay);
        const n = Math.min(6, Math.max(1, Math.round(len / 240)));
        for (let i = 0; i < n; i++) {
          const u = (i + 0.5) / n;
          L.add(ax + (bx - ax) * u, ay + (by - ay) * u, 150, r * a * k, g * a * k, bl * a * k);
        }
      });
    };
    addBeams(this.ribbonMid, 0.25);
    addBeams(this.ribbonTop, 0.35);
    // 玩家最靠近枪口的两发子弹产生随武器变色的枪口光
    const sp = this.shotPos, sl = this.shotLight;
    let y1 = -1e9, x1 = 0, y2 = -1e9, x2 = 0;
    for (let i = 0; i < this.shotPosN; i++) {
      const x = sp[i * 2], y = sp[i * 2 + 1];
      if (y > y1) { y2 = y1; x2 = x1; y1 = y; x1 = x; } else if (y > y2) { y2 = y; x2 = x; }
    }
    if (y1 > -1e8) L.add(x1, y1, 130, sl[0] * 0.48, sl[1] * 0.48, sl[2] * 0.48);
    if (y2 > -1e8) L.add(x2, y2, 110, sl[0] * 0.30, sl[1] * 0.30, sl[2] * 0.30);
  }
}

export { PLAY_W, PLAY_H };

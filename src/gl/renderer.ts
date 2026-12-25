// 渲染总调度：共享 DepthTarget、按需+后台预编译背景、修复边框 sRGB 与玩家三色火力动态光影联动。
import { ALL_SPRITES } from '../art/index';
import type { SpriteDef } from '../art/types';
import { BG_HEADER, FRAME_HEADER, type BgDef, type Vec4 } from '../bg/header';
import { BACKGROUNDS, FRAME_FRAG, PANORAMAS } from '../bg/index';
import { bitmap } from '../core/preload';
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
import { GpuTimer, Lights, Scene3D, SceneTargets } from './scene3d';
import { SpriteRenderer, type SpriteLayer } from './sprites';
import { Relief } from './relief';
import { FighterMesh } from './fighter-mesh';
import { PaintedGorge, type GorgeView } from './painted-gorge';
import { Arena, Pictures, type ArenaView } from './arena';
import { LightShaft } from './light-shaft';
import { BronzeMirrors } from './bronze-mirror';
import { Water, type SeaScene } from './water-sim';
import { ThunderSystem } from './thunder';
import { LeichiSystem } from './leichi';
import { Carry } from './carry';
import { ElementalVfx } from './elemental-vfx';
import { ImpactSystem } from './impact';
import { InkBursts } from './ink-bursts';
import { SpellLayer } from './spell';
import { MoveTitles } from './move-titles';
import { TONEMAP_GLSL } from './tonemap';
import { DepthTarget, FS_TRI_VS, Program, Target, finishPrograms, fullscreen, type GL } from './util';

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
  relief!: Relief;
  fighters!: FighterMesh;
  private gorge!: PaintedGorge;
  gorgeView?: GorgeView;
  /** 首领自己的手绘战场。首领每帧写一次，画完清空。 */
  arena?: ArenaView;
  pictures!: Pictures;
  private arenas!: Arena;
  /** 显卡水面，只在「极致」画质下开着。 */
  water!: Water;
  /** 只在水里看得见的倒影，跟着水波碎开。 */
  mirror!: SpriteLayer;
  bullets!: BulletRenderer;
  ribbons!: RibbonRenderer;
  fluid!: Fluid;
  post!: Post;
  partLow!: ParticleSystem;
  partHigh!: ParticleSystem;
  fireballs!: FireballSystem;
  debris!: DebrisSystem;
  /** 会拐弯的光束。首领每帧写 shaft.view，画完清空。 */
  shaft!: LightShaft;
  mirrors!: BronzeMirrors;
  thunder!: ThunderSystem;
  leichi!: LeichiSystem;
  elemental!: ElementalVfx;
  impact!: ImpactSystem;
  inkBursts!: InkBursts;
  moveTitles!: MoveTitles;
  spell!: SpellLayer;
  mantraDim = 1;
  mantraShake: [number, number] = [0, 0];
  fluidReal = false;
  private lastFluidReal = 0;
  private mantraWash!: Program;
  private lightBuf!: LightBuffer;
  lightBufK = 0.65;
  shotLight: [number, number, number] = [1.0, 0.42, 0.28];

  ground!: SpriteLayer;
  shadows!: SpriteLayer;
  air!: SpriteLayer;
  player!: SpriteLayer;
  items!: SpriteLayer;
  top!: SpriteLayer;
  ribbonInk = new RibbonBatch();
  ribbonMid = new RibbonBatch();
  ribbonTop = new RibbonBatch();

  /** 高刷屏两步之间的补画。 */
  readonly carry = new Carry();
  /** 这一步画的东西还留在各批次里，等下一步开始前再清。 */
  private held = false;
  private lightTex: WebGLTexture | null = null;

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
  get lastFrameTime() { return this.lastTime; }
  scene!: Target;
  private bgTarget!: Target;
  private sharedDepth!: DepthTarget;
  private river!: River;
  private riverFrame?: RiverFrame;
  private copy!: Program;
  private frameProg!: Program;
  private panorama!: WebGLTexture;
  private landscape?: Promise<ImageBitmap>;
  private panoramaReady = false;
  private bgs = new Map<string, BgProgs>();
  private readonly sceneTargets = new SceneTargets();
  bgId = 'title';
  bgParams: Vec4[] = [[0, 0, 0, 0], [0, 0, 0, 0], [0, 0, 0, 0], [0, 0, 0, 0]];
  tint: [number, number, number] = [0.6, 0.05, 0.02];
  private shadowCfg: [number, number, number, number] = [26, 40, 0.42, 3.5];

  playPx: Rect = { x: 0, y: 0, w: 1, h: 1 };
  playCss: Rect = { x: 0, y: 0, w: 1, h: 1 };
  renderScale = 1;
  onResize: (() => void) | null = null;
  /** 战场资源是否备齐。标题菜单先于它打开，此前只有画幅尺寸可用。 */
  ready = false;
  /** 泼墨贴图还在路上。开战不等它，只是暂不响应泼墨键。 */
  mantraLoading = true;
  /** 图集的图片下完了，后面只剩烘焙。 */
  onFetched?: () => void;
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
    this.atlas = new Atlas(gl, id => /^(e|b|m|s2|s3|pipeline)_/.test(id) || /^pd-(head|body|claw|tail|register|stamp)$/.test(id) || /^boss-/.test(id));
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

  async init(onProgress: (p: number) => void, extraSprites?: SpriteDef[]): Promise<void> {
    const gl = this.gl;
    window.addEventListener('resize', () => this.resize());
    const pxPerUnit = (window.innerHeight * (window.devicePixelRatio || 1)) / PLAY_H;
    this.texScale = Math.min(2.5, Math.max(1.25, Math.ceil(pxPerUnit * 4) / 4));
    // 高像素密度触屏的柔光以战场逻辑分辨率绘制；机体、题字和碰撞仍用原精度。
    this.compactGlow = navigator.maxTouchPoints > 0 && matchMedia('(pointer: coarse)').matches && devicePixelRatio >= 2;
    const defs = extraSprites?.length ? [...ALL_SPRITES, ...extraSprites] : ALL_SPRITES;
    this.atlas.onFetched = () => this.onFetched?.();
    // 各关背景的着色器最费时，趁下载和烘焙图集的工夫让驱动在后台编。
    this.water = new Water(gl);
    this.water.enabled = this.quality === 'ultra';
    for (const id of ['title', ...Object.keys(BACKGROUNDS)]) this.bgProgs(id);
    const scenes = finishPrograms();
    await this.atlas.build(defs, this.texScale, (p) => onProgress(p * 0.85), this.glowScale());
    this.sprites = new SpriteRenderer(gl, this.atlas);
    const sharedDepth = this.sharedDepth = new DepthTarget(gl);
    this.relief = new Relief(gl, this.atlas, sharedDepth);
    this.fighters = new FighterMesh(gl, this.atlas);
    this.gorge = new PaintedGorge(gl, this.atlas);
    this.pictures = new Pictures(gl);
    this.arenas = new Arena(gl, this.pictures);
    this.bullets = new BulletRenderer(gl);
    this.ribbons = new RibbonRenderer(gl);
    const ultra = this.quality === 'ultra';
    this.fluid = new Fluid(gl, this.quality);
    this.post = new Post(gl);
    this.partLow = new ParticleSystem(gl, PARTICLES[this.quality]);
    this.partHigh = new ParticleSystem(gl, PARTICLES[this.quality] * 2);
    this.fireballs = new FireballSystem(gl);
    this.debris = new DebrisSystem(gl, sharedDepth);
    this.shaft = new LightShaft(gl);
    this.mirrors = new BronzeMirrors(gl);
    this.thunder = new ThunderSystem(gl, sharedDepth);
    this.leichi = new LeichiSystem(gl);
    this.elemental = new ElementalVfx(gl);
    this.impact = new ImpactSystem(gl);
    this.fireballs.quality = ultra ? 1 : 0.75;
    this.fireballs.scale = 0.5;
    this.ground = this.sprites.layer();
    this.mirror = this.sprites.layer(32);
    this.shadows = this.sprites.layer();
    this.air = this.sprites.layer();
    this.player = this.sprites.layer(64);
    this.items = this.sprites.layer();
    this.top = this.sprites.layer(64);
    this.inkBursts = new InkBursts(this.sprites.layer(128));
    this.spell = new SpellLayer(gl);
    this.watchBatches();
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
    // 标题背景不接收弹光，这里只备程序，进三维场景才放大。
    this.lightBuf = new LightBuffer(gl);
    this.scene = new Target(gl, 4, 4, 'rgba16f');
    this.bgTarget = new Target(gl, 4, 4, 'rgba16f');
    onProgress(0.92);
    // 断桥的山石烘一次要一阵，也在载入时做完，开打后不再占主线程。
    this.river = new River(gl, this);
    await scenes;
    await finishPrograms();
    this.ready = true;
    this.resize();
    this.setBackground(this.bgId);
    // 等待期间可能在设置里换过画质。
    if (this.compactGlow) await this.atlas.setGlowScale(this.glowScale());
    this.spell.loaded.then(() => { this.mantraLoading = false; }, e => console.warn('泼墨贴图加载失败', e));
    onProgress(1);
  }

  private bgProgs(id: string): BgProgs {
    let p = this.bgs.get(id);
    if (!p) {
      const def = BACKGROUNDS[id] ?? BACKGROUNDS.title;
      p = {
        def,
        bg: def.frag ? new Program(this.gl, FS_TRI_VS, BG_HEADER + def.frag) : null,
        fg: def.fg ? new Program(this.gl, FS_TRI_VS, BG_HEADER + def.fg) : null,
        s3: def.scene3d ? new Scene3D(this.gl, def.scene3d, this.quality, this.sceneTargets) : null,
      };
      this.bgs.set(id, p);
      // 高档只预热其他幕着色器，等入场再分配大幅的颜色、法线与深度缓冲。
      if (this.quality === 'ultra' && this.playPx.w > 1) p.s3?.resize(this.playPx.w, this.playPx.h);
      if (def.scene3d?.sea) this.water?.warm(def.scene3d.sea.bed);
    }
    return p;
  }

  setBackground(id: string): void {
    if (!this.ready) { this.bgId = id; return; }
    if (id !== this.bgId) {
      // 三幕共用一张纹理，切关时丢弃旧请求。加载中和离线时保留纸墨底。
      this.panoramaReady = false;
      this.landscape = undefined;
      if (PANORAMAS[id]) {
        const wait = this.landscape = bitmap('art/panoramas/' + PANORAMAS[id] + '.webp', 'none');
        wait.then(image => {
          if (this.landscape !== wait) return image.close();
          const gl = this.gl;
          gl.bindTexture(gl.TEXTURE_2D, this.panorama);
          gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA8, gl.RGBA, gl.UNSIGNED_BYTE, image);
          image.close();
          this.landscape = undefined;
          this.panoramaReady = true;
        }).catch(() => { /* 沿用纸墨底 */ });
      }
    }
    this.riverFrame = undefined;
    this.river.reset();
    this.water.reset();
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
    if (!this.ready) return;
    this.water.enabled = q === 'ultra';
    this.fluid.setQuality(q);
    this.partLow.setCapacity(PARTICLES[q]);
    this.partHigh.setCapacity(PARTICLES[q] * 2);
    if (this.compactGlow) this.atlas.setGlowScale(this.glowScale()).catch(e => console.warn('发光图集保留原精度', e));
    this.fireballs.quality = q === 'ultra' ? 1 : 0.75;
    this.fireballs.scale = 0.5;
    this.fireballs.resize(this.playPx.w, this.playPx.h);
    for (const p of this.bgs.values()) p.s3?.setQuality(q);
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
    if (!this.ready) { this.onResize?.(); return; }
    this.scene.resize(this.playPx.w, this.playPx.h);
    this.sharedDepth?.ensure(this.playPx.w, this.playPx.h);
    this.post.resize(this.playPx.w, this.playPx.h);
    this.water?.resize(this.playPx.w, this.playPx.h);
    this.elemental?.resize(this.playPx.w, this.playPx.h);
    this.fireballs?.resize(this.playPx.w, this.playPx.h);
    this.resizeBg();
    this.onResize?.();
  }

  private resizeBg(): void {
    if (!this.bgTarget) return;
    const P = this.bgProgs(this.bgId);
    if (this.quality === 'high') this.sceneTargets.trimInactive(P.def.scene3d);
    // 3D 场景直接合成到 scene；临时背景纹理只用于需要放大的平面背景。
    if (P.s3) {
      P.s3.resize(this.playPx.w, this.playPx.h);
      this.lightBuf.resize(this.playPx.w, this.playPx.h);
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
  drawRiver(frame: RiverFrame): void { this.riverFrame = frame; }

  private watchBatches(): void {
    const g = this.carry;
    for (const layer of [this.ground, this.shadows, this.air, this.player, this.items, this.top]) {
      g.watch(layer, { stride: 32, at: [0, 1], turn: 2, mark: [3, 8, 9] });
    }
    for (const ribbon of [this.ribbonInk, this.ribbonMid, this.ribbonTop]) g.watch(ribbon, { stride: 16, at: [0, 1, 2, 3, 4, 5, 6, 7], mark: [14] });
    g.watch(this.bullets, { stride: 12, at: [0, 1], turn: 2, mark: [4] });
    g.watch(this.relief, { stride: 22, at: [0, 1], mark: [14, 15] });
    g.watch(this.fighters, { stride: 16, at: [0, 1], mark: [12, 13] });
    g.watch(this.thunder, { stride: 10, at: [0, 1] });
    g.watch(this.impact, { stride: 10, at: [0, 1] });
  }

  /** 首领战场的卷动和镜头也按上一步的快慢往前推。 */
  settleViews(): void {
    this.carry.view('arena', this.arena, { t: .1, scroll: 28, shiftX: 28, shiftY: 28, zoom: .05 });
    this.carry.view('gorge', this.gorgeView, { t: .1, x: 28, y: 28, travel: .05, tremor: .1, dive: .1 });
  }

  /**
   * time、real、scroll 是逻辑时刻。lead 是此刻比它超前多少，只用来画，不推进任何模拟。
   * again 表示两步之间的补画：墨流、水面、灯光沿用这一步的结果，批次原样再交一次。
   */
  render(time: number, real: number, scroll: number, beat: number, bgFlash: number,
    lead?: { phase: number; time: number; real: number; scroll: number }, again = false): void {
    const gl = this.gl;
    const P = this.bgProgs(this.bgId);
    const clock = time;

    const tm = this.timer;
    if (tm && tm.only === 'frame') tm.begin('frame');
    // 世界时钟已包含慢放、顿帧和暂停。一次绘制可合并多步，录制跳帧时也限制单次平流距离。
    const fluidDt = again ? 0 : this.fluidReal ? Math.min(real - this.lastFluidReal, 1 / 30) : Math.min(time - this.lastTime, 4 / 60);
    if (!again) this.lastFluidReal = real;
    const seaDt = time - this.lastTime;
    this.lastTime = time;
    if (fluidDt > 0 && this.bgId !== 'title') this.fluid.step(fluidDt);
    const beam = this.shaft.prepare();
    if (P.s3 && !again) this.lightTex = this.collectLights(time, real);
    if (lead) { time += lead.time; real += lead.real; scroll += lead.scroll; }
    this.partLow.time = this.partHigh.time = this.sprites.time = time;

    // 1. 背景
    gl.disable(gl.BLEND);
    if (tm && tm.only === 'bg') tm.begin('bg');
    const paper=lead && this.gorgeView ? this.carry.ahead<GorgeView>('gorge',lead.phase) ?? this.gorgeView : this.gorgeView;
    const arena=lead && this.arena ? this.carry.ahead<ArenaView>('arena',lead.phase) ?? this.arena : this.arena;
    const valley=(paper && paper.entrance>=.102 && paper.opacity===1) || (arena && this.arenas.covers(arena));
    if (P.s3) {
      const { lightTex } = this;
      const bed = P.def.scene3d?.sea;
      const from = this.arena, wet: SeaScene | undefined = from?.sea ? { look: from.sea, id: from.image, scroll: from.scroll ?? 0 }
        : bed && !valley ? { look: bed.look, id: this.bgId, scroll: scroll - (lead?.scroll ?? 0), river: { bed: bed.bed, p0: this.bgParams[0], p1: this.bgParams[1] } } : undefined;
      let sea = again ? undefined : this.water.advance(wet, seaDt, clock);
      if (lead && wet) sea = this.water.hold((arena?.sea ? (arena.scroll ?? 0) - wet.scroll : lead.scroll) + (wet.look.flow ?? 0) * lead.time);
      sea ??= this.water.hold(0);
      if (!valley) {
        const mirror = sea.on && bed ? this.water.mirror() : undefined;
        P.s3.render(this.scene, {
          time, scroll, beat, flash: bgFlash, params: this.bgParams,
          lightTex, lightK: this.lightBufK, sea, mirror, reflect: this.reflect,
        }, this.lights);
      }
      if (paper) {
        this.scene.bind();
        if (!valley) {
          gl.enable(gl.BLEND);
          gl.blendFunc(gl.ONE,gl.ONE_MINUS_SRC_ALPHA);
        }
        this.gorge.draw(paper,lightTex,this.lightBufK);
      }
      if (arena) {
        if (sea.on && arena.sea) {
          this.water.mirror();
          this.reflect();
        }
        this.scene.bind();
        gl.enable(gl.BLEND);
        gl.blendFunc(gl.ONE,gl.ONE_MINUS_SRC_ALPHA);
        this.arenas.draw(arena,lightTex,this.lightBufK,sea);
      }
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
      this.river.draw(this.riverFrame);
    } else {
      this.river.reset();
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
    if (beam) this.shaft.ground();
    // 2. 地面 → 3. 各幕太阳匹配投影 → 4. 墨流体 → 5. 低层粒子
    S.draw(this.ground);
    S.draw(this.shadows, 1, sh[0], sh[1], 0.92, sh[2], sh[3]);
    this.fighters.shadow(sh, real);
    if (this.bgId !== 'title') this.fluid.composite(time, 1.6);
    this.partLow.draw();
    // 6. 空中敌机 → 7. 碎片/火球/墨爆 → 8. 玩家与光带 → 9. 道具
    this.elemental.draw(this.scene, true);
    this.relief.draw(this.scene);
    S.draw(this.air);
    if (this.riverFrame) this.river.front();
    // 落笔在机甲表面，破裂的纸屑、火芯和来弹会盖过墨迹。仍在手里的笔留在最上层。
    this.ribbons.draw(this.ribbonInk, time);
    this.debris.draw(time, this.scene);
    this.fireballs.draw(time, this.scene, this.spell.storm);
    this.inkBursts.draw(time);
    S.draw(this.inkBursts.layer);
    this.inkBursts.layer.clear();
    this.elemental.draw(this.scene, false);
    // 光束压在首领和战场上，战机、子弹和敌弹都画在它后面，始终看得清。
    if (beam) this.shaft.draw(this.scene, this.quality === 'ultra');
    this.ribbons.draw(this.ribbonMid, time);
    this.thunder.draw(time, this.scene);
    S.draw(this.player);
    this.fighters.draw(real);
    this.impact.draw(time, this.scene);
    S.draw(this.items);
    // 10. 前景（云、雨）
    if (P.fg && !paper && !arena) {
      this.setBgUniforms(P.fg, this.scene.w, this.scene.h, time, scroll, beat, bgFlash);
      fullscreen(gl);
    }
    // 11. 高层粒子 → 12. 题字/敌弹 → 13. 一笔与敌方激光 → 14. 印章
    if (this.fluidReal) {
      this.spell.drawBack();
      this.spell.drawGlyphs(real);
    }
    this.partHigh.draw();
    this.moveTitles.draw(real);
    S.draw(this.moveTitles.layer);
    this.moveTitles.layer.clear();
    this.leichi.draw();
    this.bullets.draw(time, this.post);
    this.ribbons.draw(this.ribbonTop, time);
    if (this.riverFrame) this.river.over();
    if (this.fluidReal) this.spell.drawTop(real);
    S.draw(this.top);
    gl.disable(gl.BLEND);
    if (!again) this.mirrors.capture(this.scene, this.quality === 'ultra');

    // 居中取整后可能只有右侧或上方剩一个像素，四边都要检查。
    const pp = this.playPx;
    const cw = this.canvas.width, ch = this.canvas.height;
    const flipY = ch - pp.y - pp.h;
    if (pp.x > 0 || pp.y > 0 || pp.w < cw || pp.h < ch) {
      gl.bindFramebuffer(gl.FRAMEBUFFER, null);
      gl.viewport(0, 0, cw, ch);
      this.frameProg.use().set('uRes', cw, ch)
        .tex('uLandscape', this.panorama).set('uPainted', this.panoramaReady ? 1 : 0)
        .set('uPlay', pp.x, flipY, pp.w, pp.h).set('uTime', real).set('uBeat', beat).set('uTint', this.tint).set('uFlash', bgFlash * 0.3);
      // 仅光栅化留白条带，跳过中间主战场像素的无效片元与 discard。
      gl.enable(gl.SCISSOR_TEST);
      if (pp.x > 0) { gl.scissor(0, 0, pp.x, ch); fullscreen(gl); }
      const rx = pp.x + pp.w;
      if (rx < cw) { gl.scissor(rx, 0, cw - rx, ch); fullscreen(gl); }
      if (flipY > 0) { gl.scissor(pp.x, 0, pp.w, flipY); fullscreen(gl); }
      const ty = flipY + pp.h;
      if (ty < ch) { gl.scissor(pp.x, ty, pp.w, ch - ty); fullscreen(gl); }
      gl.disable(gl.SCISSOR_TEST);
    }
    this.post.render(this.scene, real, pp.x, flipY, pp.w, pp.h);
    // 两帧之间的事件仍按逻辑时刻发射粒子。
    this.partLow.time = this.partHigh.time = clock;
    this.held = true;
    if (!this.carry.on) this.release();
    if (tm) { if (tm.only === 'frame') tm.end(); tm.poll(); }
  }

  /** 清掉上一步画的东西。必须赶在下一步逻辑之前：逻辑里也会往批次添灯光。 */
  release(): void {
    if (!this.held) return;
    this.held = false;
    this.arena = this.gorgeView = this.riverFrame = undefined;
    this.lights.endFrame();
    this.spell.clear();
    this.leichi.clear();
    this.relief.clear();
    this.fighters.clear();
    this.ground.clear();
    this.mirror.clear();
    this.shadows.clear();
    this.air.clear();
    this.player.clear();
    this.items.clear();
    this.top.clear();
    this.ribbonInk.clear();
    this.ribbonMid.clear();
    this.ribbonTop.clear();
    this.shaft.clear();
    this.thunder.clear();
    this.elemental.clear();
    this.impact.clear();
    this.bullets.clear();
    this.shotPosN = 0;
  }

  // 每条光束只遍历一次，同时写入屏幕柔光与场景点光源。回调在渲染器构造时创建。
  private beamLights(k: number) {
    return (ax: number, ay: number, bx: number, by: number, r: number, g: number, b: number, a: number) => {
      this.lightBuf.seg(ax, ay, bx, by, 72, r * a * 0.5, g * a * 0.5, b * a * 0.5);
      const len = Math.hypot(bx - ax, by - ay);
      const n = Math.min(6, Math.max(1, Math.round(len / 240)));
      for (let i = 0; i < n; i++) {
        const u = (i + 0.5) / n;
        this.lights.add(ax + (bx - ax) * u, ay + (by - ay) * u, 150, r * a * k, g * a * k, b * a * k);
      }
    };
  }
  private readonly midLight = this.beamLights(0.25);
  private readonly topLight = this.beamLights(0.35);
  private readonly fireLight = (x: number, y: number, r: number, cr: number, cg: number, cb: number) => {
    this.lightBuf.blob(x, y, r * 1.6, cr * 0.25, cg * 0.25, cb * 0.25);
    this.relief.spill(x, y, 110 + r * 1.28, .72, cr, cg, cb);
  };

  /** 水里的倒影，画到当前绑定的倒影图上。 */
  private readonly reflect = () => {
    const gl = this.gl;
    gl.enable(gl.BLEND);
    gl.blendFunc(gl.ONE, gl.ONE_MINUS_SRC_ALPHA);
    this.relief.reflect();
    this.sprites.draw(this.mirror);
  };

  private collectLights(time: number, real: number): WebGLTexture | null {
    const L = this.lights;
    L.tick(Math.min(0.1, Math.max(0, real - this.lastReal)));
    this.lastReal = real;
    const LB = this.lightBuf;
    const B = this.bullets, BD = B.data;
    for (let i = 0; i < B.count; i++) {
      const o = i * 12, a = Math.min(1, BD[o + 9]) * 0.5; // 大于 1 的是敌弹的样子编号
      LB.blob(BD[o], BD[o + 1], BD[o + 3] * 3.4 + 10, BD[o + 5] * a, BD[o + 6] * a, BD[o + 7] * a);
    }
    const sp = this.shotPos, sl = this.shotLight;
    const sr = sl[0] * 0.36, sg = sl[1] * 0.36, sb = sl[2] * 0.36;
    // 玩家最靠近枪口的两发子弹产生随武器变色的枪口光
    let y1 = -1e9, x1 = 0, y2 = -1e9, x2 = 0;
    for (let i = 0; i < this.shotPosN; i++) {
      const x = sp[i * 2], y = sp[i * 2 + 1];
      LB.blob(x, y, 48, sr, sg, sb);
      if (y > y1) { y2 = y1; x2 = x1; y1 = y; x1 = x; } else if (y > y2) { y2 = y; x2 = x; }
    }
    this.ribbonMid.forEachBeam(this.midLight);
    this.ribbonTop.forEachBeam(this.topLight);
    this.shaft.forEachBeam(this.topLight);
    this.fireballs.forEachGlow(time, this.fireLight);
    if (y1 > -1e8) L.add(x1, y1, 130, sl[0] * 0.48, sl[1] * 0.48, sl[2] * 0.48);
    if (y2 > -1e8) L.add(x2, y2, 110, sl[0] * 0.30, sl[1] * 0.30, sl[2] * 0.30);
    return LB.flush() ? LB.target.tex : null;
  }
}

export { PLAY_W, PLAY_H };

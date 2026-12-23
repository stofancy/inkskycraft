// 三维纸龙的骨架与灯光。输入战场坐标（x 向右、y 向下、z 朝镜头），输出一张与二维场景同一构图的画面。
// 离镜头近的部件会变大，但中心始终落在战场给定的位置，命中判定不受透视影响。
import * as THREE from 'three';
import { PLAY_H, PLAY_W } from '../../types';
import { Program, FS_TRI_VS, fullscreen, type GL, type Target } from '../util';
import type { Glare } from '../relief';
import { boulders, type Models } from './models';
import { furnace, mount, rubble, shared, zone, type Zone } from './paint';

const CAM = 1500;
/** 龙身节数。模型首尾套接，节距比模型本身短。 */
export const SEGMENTS = 14;
const SEG_R = 44, SEG_L = 86, PEAKS = 7;
const V = THREE.Vector3;
const clamp = (v: number, a = 0, b = 1) => Math.max(a, Math.min(b, v));
const mix = (a: number, b: number, k: number) => a + (b - a) * k;
export const smooth = (v: number) => { const t = clamp(v); return t * t * (3 - 2 * t); };

/** 欠阻尼弹簧。铰链、鬃甲、尾扇都有一点收不住的余势。 */
export class Spring {
  v = 0;
  constructor(public x = 0, private readonly k = 120, private readonly c = 11) {}
  to(goal: number, dt: number) {
    const n = Math.max(1, Math.ceil(dt * 120)), h = dt / n;
    for (let i = 0; i < n; i++) { this.v += ((goal - this.x) * this.k - this.v * this.c) * h; this.x += this.v * h; }
    return this.x;
  }
}

class Segment {
  readonly node = new THREE.Group();
  readonly zone: Zone;
  readonly heart: THREE.Mesh;
  readonly open = new Spring(0, 210, 15);
  readonly flare = new Spring(0, 90, 9);
  constructor(models: Models, i: number) {
    this.zone = zone(i * 1.37 + 1);
    this.heart = new THREE.Mesh(new THREE.CapsuleGeometry(17, 40, 6, 16).rotateX(Math.PI / 2), furnace(this.zone));
    this.heart.position.y = 6; this.heart.frustumCulled = false;
    this.node.add(mount(models.body, 'body', this.zone), this.heart);
  }
}

class Arm {
  readonly root = new THREE.Group();
  readonly zone: Zone;
  readonly upper: THREE.Object3D; readonly fore: THREE.Object3D; readonly hand: THREE.Object3D;
  readonly grip = new Spring(.25, 170, 14);
  constructor(models: Models, i: number) {
    this.zone = zone(40 + i);
    this.upper = mount(models.arm, 'arm', this.zone); this.fore = mount(models.arm, 'arm', this.zone);
    this.hand = mount(models.claw, 'claw', this.zone);
    this.root.add(this.upper, this.fore, this.hand);
  }
}

class Rock {
  readonly zone: Zone;
  readonly node: THREE.Object3D;
  readonly stones: THREE.Mesh;
  constructor(models: Models, stones: THREE.BufferGeometry, i: number) {
    this.zone = zone(90 + i);
    this.node = mount(models.peak, 'peak', this.zone);
    this.node.add(this.stones = rubble(this.zone, stones));
    this.node.visible = false;
  }
}
/** 石峰的样子。damage 是裂到几成，broken 是碎开后的秒数。 */
/** 山轴朝镜头倾斜的角度。盘在山上的龙身按同一个斜面绕圈。 */
export const TILT = .68;
export interface PeakState { x: number; y: number; size: number; spin: number; damage: number; hot: number; flash: number; broken: number; push: number; seed: number }

/** 金须：一串质点，头端跟着吻部，其余靠惯性。 */
class Whisker {
  private readonly p: THREE.Vector3[] = [];
  private readonly q: THREE.Vector3[] = [];
  readonly mesh: THREE.Mesh;
  private readonly pos: Float32Array; private readonly nor: Float32Array;
  static readonly N = 22; static readonly S = 5;
  constructor(mat: THREE.Material) {
    const { N, S } = Whisker, g = new THREE.BufferGeometry(), index: number[] = [];
    this.pos = new Float32Array(N * S * 3); this.nor = new Float32Array(N * S * 3);
    g.setAttribute('position', new THREE.BufferAttribute(this.pos, 3).setUsage(THREE.DynamicDrawUsage));
    g.setAttribute('normal', new THREE.BufferAttribute(this.nor, 3).setUsage(THREE.DynamicDrawUsage));
    for (let i = 1; i < N; i++) for (let k = 0; k < S; k++) {
      const a = (i - 1) * S + k, b = (i - 1) * S + (k + 1) % S, c = a + S, d = b + S;
      index.push(a, b, d, a, d, c);
    }
    g.setIndex(index);
    this.mesh = new THREE.Mesh(g, mat);
    this.mesh.frustumCulled = false; this.mesh.castShadow = true;
  }
  tick(root: THREE.Vector3, out: THREE.Vector3, up: THREE.Vector3, back: THREE.Vector3, t: number, dt: number, side: number, size: number) {
    const { N, S } = Whisker, L = 7.4 * size, { p, q } = this;
    if (!p.length || p[0].distanceTo(root) > 260) {
      p.length = q.length = 0;
      for (let i = 0; i < N; i++) { const v = root.clone().addScaledVector(out, i * L); p.push(v); q.push(v.clone()); }
    }
    const damp = Math.pow(.93, dt * 60), a = new V();
    for (let i = 1; i < N && dt > 0; i++) {
      const v = i / N;
      a.copy(p[i]).sub(q[i]).multiplyScalar(damp); q[i].copy(p[i]);
      const wave = Math.sin(t * 3.1 - v * 6.5 + side), push = dt * dt;
      p[i].add(a).addScaledVector(out, push * (1900 * (1 - v) ** 3 + 900 * wave * v)).addScaledVector(back, push * (300 + 900 * v)).addScaledVector(up, push * (420 * (1 - v) + 800 * Math.cos(t * 2.3 - v * 7)));
    }
    p[0].copy(root); q[0].copy(root);
    for (let k = 0; k < 7; k++) for (let i = 1; i < N; i++) {
      a.copy(p[i]).sub(p[i - 1]);
      const d = a.length() || 1, m = (d - L) / d;
      if (i > 1) { p[i].addScaledVector(a, -m * .5); p[i - 1].addScaledVector(a, m * .5); } else p[i].addScaledVector(a, -m);
    }
    const tan = new V(), x = new V(), y = new V();
    for (let i = 0; i < N; i++) {
      tan.copy(p[Math.min(N - 1, i + 1)]).sub(p[Math.max(0, i - 1)]).normalize();
      x.set(-tan.y, tan.x, 0).normalize(); y.crossVectors(tan, x);
      const r = (2.5 * (1 - i / N) ** .7 + .5) * size;
      for (let k = 0; k < S; k++) {
        const w = k / S * Math.PI * 2, o = (i * S + k) * 3, c = Math.cos(w), s = Math.sin(w);
        for (const [j, e] of (['x', 'y', 'z'] as const).entries()) {
          this.nor[o + j] = x[e] * c + y[e] * s; this.pos[o + j] = p[i][e] + this.nor[o + j] * r;
        }
      }
    }
    this.mesh.geometry.attributes.position.needsUpdate = this.mesh.geometry.attributes.normal.needsUpdate = true;
  }
}

export interface Joint { x: number; y: number; z: number; radius: number; roll: number }
export interface SegState { open: number; torn: number; heat: number; core: number; flash: number; burn: number; ghost: number; flare: number; tint: readonly number[] }
export interface HeadState {
  x: number; y: number; z: number; angle: number; pitch: number; yaw: number; roll: number; size: number;
  jaw: number; fire: number; eyes: number; flare: number; flash: number; burn: number; ghost: number; tint: readonly number[];
}
export interface ArmState {
  sx: number; sy: number; sz: number; wx: number; wy: number; wz: number; side: number; size: number;
  angle: number; pitch: number; grip: number; spread: number; heat: number; flash: number; burn: number; ghost: number; visible: boolean; tint: readonly number[];
}

const FS = `#version 300 es
precision highp float;
uniform sampler2D tex; uniform vec2 drop; uniform float opacity, shade;
in vec2 vUv; out vec4 o;
void main(){
  vec4 c=texture(tex,vUv);
  // 整条龙投在云海上的影子。取样越散，离云海越远。
  float s=0.;
  for(int i=0;i<12;i++){ float a=float(i)*2.39996, r=sqrt(float(i)+.5)*.0042; s+=texture(tex,vUv+drop+vec2(cos(a),sin(a)*.75)*r).a; }
  s*=shade/12.;
  o=vec4(c.rgb,c.a+(1.-c.a)*s)*opacity;
}`;

export class DragonStage {
  private readonly three: THREE.WebGLRenderer;
  private readonly scene = new THREE.Scene();
  private readonly camera = new THREE.PerspectiveCamera(Math.atan(PLAY_H / 2 / CAM) * 360 / Math.PI, PLAY_W / PLAY_H, 300, 2300);
  private target?: THREE.WebGLRenderTarget;
  private readonly blit: Program;
  private readonly sun = new THREE.DirectionalLight(0xffe6c4, 2.9);
  private readonly fill = new THREE.HemisphereLight(0x6fa6bd, 0x14303c, .55);
  private readonly back = new THREE.DirectionalLight(0x7fc4d4, .8);
  private readonly lamps = Array.from({ length: 4 }, () => new THREE.PointLight(0xffffff, 0, 0, 1.1));
  readonly segments: Segment[] = [];
  readonly arms: Arm[] = [];
  readonly rocks: Rock[] = [];
  readonly head: THREE.Object3D;
  readonly headZone = zone(.5);
  readonly tailZone = zone(77);
  private readonly tail: THREE.Object3D;
  private readonly mane = new Spring(0, 95, 8.5);
  private readonly fan = new Spring(0, 70, 7);
  private readonly whiskers: Whisker[];
  private pending = false;
  private opacity = 1; private shade = .5;
  private lastAngle = 0; private readonly swing = new Spring(0, 60, 7);
  private readonly prev = { x: 0, y: 0 };
  private zoom = { x: 0, y: 0, k: 1 };
  readonly mouth = new V(); 

  constructor(private readonly gl: GL, canvas: HTMLCanvasElement, models: Models) {
    this.three = new THREE.WebGLRenderer({ canvas, context: gl, antialias: false, alpha: false });
    this.three.autoClear = false;
    this.three.setPixelRatio(1);
    this.three.outputColorSpace = THREE.LinearSRGBColorSpace;
    this.three.shadowMap.enabled = true;
    this.three.shadowMap.type = THREE.PCFShadowMap;
    this.camera.position.set(0, 0, CAM);
    this.sky();
    const s = this.sun;
    s.position.set(-800, 560, 560); s.castShadow = true;
    s.shadow.mapSize.set(2048, 2048); s.shadow.bias = -.0006; s.shadow.normalBias = 1.6; s.shadow.radius = 2.4;
    Object.assign(s.shadow.camera, { left: -720, right: 720, top: 760, bottom: -760, near: 100, far: 2200 });
    this.back.position.set(520, -640, 160);
    this.scene.add(s, s.target, this.fill, this.back, ...this.lamps);

    for (let i = 0; i < SEGMENTS; i++) { const seg = new Segment(models, i); this.segments.push(seg); this.scene.add(seg.node); }
    for (let i = 0; i < 4; i++) { const a = new Arm(models, i); this.arms.push(a); this.scene.add(a.root); }
    const stones = boulders(models.peak);
    for (let i = 0; i < PEAKS; i++) { const a = new Rock(models, stones, i); this.rocks.push(a); this.scene.add(a.node); }
    this.head = mount(models.head, 'head', this.headZone);
    this.tail = mount(models.tail, 'tail', this.tailZone);
    const gold = new THREE.MeshStandardMaterial({ color: 0xd09a48, roughness: .3, metalness: 1 });
    this.whiskers = [0, 1].map(() => new Whisker(gold));
    this.scene.add(this.head, this.tail, ...this.whiskers.map(w => w.mesh));
    this.blit = new Program(gl, FS_TRI_VS, FS);
    this.restore();
  }

  /** 铜件反射的环境：上方一片暖天光，两侧是峡谷的青影。 */
  private sky() {
    const s = new THREE.Scene(), g = new THREE.SphereGeometry(10, 24, 16);
    s.add(new THREE.Mesh(g, new THREE.ShaderMaterial({ side: THREE.BackSide,
      vertexShader: 'varying vec3 d; void main(){ d=position; gl_Position=projectionMatrix*modelViewMatrix*vec4(position,1.); }',
      fragmentShader: `varying vec3 d; void main(){ vec3 n=normalize(d);
        vec3 c=mix(vec3(.006,.018,.024),vec3(.055,.085,.095),smoothstep(-.3,.9,n.z));
        c+=vec3(3.4,2.6,1.6)*smoothstep(.84,.95,dot(n,normalize(vec3(-.62,.42,.66))));
        c+=vec3(1.9,1.35,.8)*smoothstep(.10,.06,abs(n.x*.5+n.y*.8-.30))*smoothstep(.0,.5,n.z);
        c+=vec3(.55,.85,.9)*smoothstep(.90,.95,dot(n,normalize(vec3(.75,-.5,.35))));
        gl_FragColor=vec4(c,1.); }` })));
    const pm = new THREE.PMREMGenerator(this.three);
    this.scene.environment = pm.fromScene(s, .02).texture;
    this.scene.environmentIntensity = 1;
    pm.dispose(); g.dispose();
  }

  /** three 的状态缓存与游戏自己的渲染器互不知情，进出都要归位。 */
  private restore() {
    const gl = this.gl;
    this.three.resetState();
    gl.bindVertexArray(null);
    gl.disable(gl.CULL_FACE); gl.disable(gl.DEPTH_TEST); gl.disable(gl.SCISSOR_TEST); gl.disable(gl.STENCIL_TEST);
    gl.disable(gl.SAMPLE_ALPHA_TO_COVERAGE); gl.disable(gl.POLYGON_OFFSET_FILL);
    gl.depthMask(false); gl.colorMask(true, true, true, true); gl.frontFace(gl.CCW);
    gl.enable(gl.BLEND); gl.blendEquation(gl.FUNC_ADD); gl.blendFunc(gl.ONE, gl.ONE_MINUS_SRC_ALPHA);
    gl.pixelStorei(gl.UNPACK_FLIP_Y_WEBGL, false); gl.pixelStorei(gl.UNPACK_PREMULTIPLY_ALPHA_WEBGL, false);
    gl.pixelStorei(gl.UNPACK_ALIGNMENT, 4); gl.pixelStorei(gl.UNPACK_COLORSPACE_CONVERSION_WEBGL, gl.BROWSER_DEFAULT_WEBGL);
    gl.clearColor(0, 0, 0, 0); gl.activeTexture(gl.TEXTURE0);
  }

  /** 战场坐标转世界坐标。z 越高越靠近镜头，横纵先反向收一点，投影后正好落回原处。 */
  place(x: number, y: number, z: number, out = new V()) {
    const { zoom: q } = this, k = (CAM - z) / CAM;
    x = q.x + (x - q.x) * q.k; y = q.y + (y - q.y) * q.k;
    return out.set((x - PLAY_W / 2) * k, (PLAY_H / 2 - y) * k, z);
  }

  begin(time: number, print: number, zoom: { x: number; y: number; k: number }, opacity: number, shade: number) {
    this.zoom = zoom; this.opacity = opacity; this.shade = shade; this.pending = true;
    shared.time.value = time; shared.print.value = print; shared.line.value = 2.0 * Math.sqrt(zoom.k);
  }

  private static readonly m = new THREE.Matrix4();
  private orient(o: THREE.Object3D, forward: THREE.Vector3, up: THREE.Vector3) {
    const z = forward.clone().normalize(), x = new V().crossVectors(up, z).normalize(), y = new V().crossVectors(z, x);
    o.quaternion.setFromRotationMatrix(DragonStage.m.makeBasis(x, y, z));
  }

  private paint(z: Zone, s: { flash: number; burn: number; ghost: number; tint: readonly number[] }, core: number, heat: number) {
    z.flash.value = s.flash; z.burn.value = s.burn; z.ghost.value = s.ghost; z.core.value = core; z.heat.value = heat;
    z.tint.value.setRGB(s.tint[0], s.tint[1], s.tint[2]);
  }

  pose(dt: number, t: number, h: HeadState, joints: readonly Joint[], states: readonly SegState[], arms: readonly ArmState[], tail: { spread: number; lag: number; burn: number; flash: number; heat: number; ghost: number; tint: readonly number[] }) {
    const k = this.zoom.k, P = joints.map(j => this.place(j.x, j.y, j.z * k));
    const n = SEGMENTS, f = new V(), up = new V(), side = new V(), Z = new V(0, 0, 1);
    for (let i = 0; i < n; i++) {
      const s = this.segments[i], q = states[i], a = P[i], b = P[i + 1], ja = joints[i], jb = joints[i + 1];
      f.copy(a).sub(b);
      const len = f.length(), r = (ja.radius + jb.radius) * .5 * k;
      const roll = (ja.roll + jb.roll) * .5;
      side.crossVectors(Z, f).normalize();
      up.copy(Z).multiplyScalar(Math.cos(roll)).addScaledVector(side, Math.sin(roll));
      s.node.position.copy(a).add(b).multiplyScalar(.5);
      this.orient(s.node, f, up);
      s.node.scale.set(r / SEG_R, r / SEG_R, Math.max(.35 * r / SEG_R, len / SEG_L));
      s.node.visible = q.ghost < .97 && q.burn < 1;
      this.paint(s.zone, q, q.core, q.heat);
      const open = s.open.to(q.open, dt);
      s.heart.visible = open > .02 || q.burn > 0;
      s.zone.bend.value.set(clamp(open + q.torn * .25, 0, 1.15), s.flare.to(q.flare, dt), -i * .62, 0);
    }

    // 龙首。俯仰直接改变脸朝镜头的程度：蓄势后仰，扑咬压低。
    const angle = h.angle + h.yaw, fx = -Math.sin(angle), fy = -Math.cos(angle), cp = Math.cos(h.pitch), sp = Math.sin(h.pitch);
    f.set(fx * cp, fy * cp, sp); up.set(-fx * sp, -fy * sp, cp);
    side.crossVectors(up, f).normalize();
    up.multiplyScalar(Math.cos(h.roll)).addScaledVector(side, Math.sin(h.roll));
    this.place(h.x, h.y, h.z * k, this.head.position);
    this.orient(this.head, f, up);
    this.head.scale.setScalar(h.size * k);
    this.head.visible = h.ghost < .97 && h.burn < 1;
    this.paint(this.headZone, h, h.eyes, h.fire);
    const turn = Math.atan2(Math.sin(angle - this.lastAngle), Math.cos(angle - this.lastAngle));
    this.lastAngle = angle;
    const lag = this.swing.to(dt > 0 ? clamp(turn / dt * .13, -.75, .75) : 0, dt);
    const speed = dt > 0 ? Math.min(1, Math.hypot(h.x - this.prev.x, h.y - this.prev.y) / dt / 900) : 0;
    this.prev.x = h.x; this.prev.y = h.y;
    this.headZone.bend.value.set((h.jaw - .7) * .5 + .03 * Math.sin(t * 2.6), h.flare, -lag, this.mane.to(speed, dt));
    this.head.updateMatrixWorld(true);
    const out = new V(), back = f.clone().negate();
    this.whiskers.forEach((w, i) => {
      const m = i ? 1 : -1, root = this.head.localToWorld(new V(m * 22, -4, 78));
      out.copy(side).multiplyScalar(m).addScaledVector(f, .35).normalize();
      w.tick(root, out, up, back, t, dt, m, h.size * k);
      w.mesh.visible = this.head.visible && h.burn < .3;
    });
    this.head.localToWorld(this.mouth.set(0, -36, 40));

    // 四臂。肩、肘、腕两段解出弯折，够不着时外套从套管里伸出去。
    for (let i = 0; i < this.arms.length; i++) {
      const s = arms[i], a = this.arms[i];
      a.root.visible = s.visible && s.ghost < .97 && s.burn < 1;
      if (!a.root.visible) continue;
      this.paint(a.zone, s, s.heat, 0);
      const S = this.place(s.sx, s.sy, s.sz * k), W = this.place(s.wx, s.wy, s.wz * k), d = W.clone().sub(S), dist = Math.max(1, d.length());
      const size = s.size * k, L = Math.max(62 * size, dist * .53), bend = Math.sqrt(Math.max(0, L * L - dist * dist / 4));
      side.crossVectors(d, Z).normalize().multiplyScalar(-s.side).addScaledVector(Z, .55).normalize();
      const E = S.clone().add(W).multiplyScalar(.5).addScaledVector(side, bend);
      for (const [o, from, to] of [[a.upper, S, E], [a.fore, E, W]] as const) {
        f.copy(to).sub(from);
        o.position.copy(from); up.copy(Z).addScaledVector(side, .35);
        this.orient(o, f, up);
        o.scale.set(size, size, f.length() / 62);
      }
      const hx = -Math.sin(s.angle), hy = -Math.cos(s.angle), c = Math.cos(s.pitch), q = Math.sin(s.pitch);
      f.set(hx * c, hy * c, q); up.set(-hx * q, -hy * q, c);
      a.hand.position.copy(W); this.orient(a.hand, f, up); a.hand.scale.setScalar(size * 1.08);
      a.zone.bend.value.set(a.grip.to(s.grip, dt), s.spread, 0, 0);
    }

    // 尾扇。
    const e = P[n], e0 = P[n - 1];
    f.copy(e).sub(e0).normalize();
    this.tail.position.copy(e);
    side.crossVectors(Z, f).normalize();
    up.copy(Z).multiplyScalar(Math.cos(joints[n].roll)).addScaledVector(side, Math.sin(joints[n].roll));
    this.orient(this.tail, f, up);
    this.tail.scale.setScalar(joints[n].radius / 25 * k);
    this.tail.visible = tail.burn < 1 && tail.ghost < .97;
    this.paint(this.tailZone, tail, tail.heat, tail.heat);
    this.tailZone.bend.value.set(.55 * tail.spread - .25, this.fan.to(tail.lag, dt), 1, 0);
  }

  /** 石峰斜立在江面上：峰顶朝镜头，山身往画面下方落进雾里。 */
  peaks(list: readonly PeakState[]) {
    const k = this.zoom.k;
    this.rocks.forEach((r, i) => {
      const p = list[i];
      r.node.visible = !!p;
      if (!p) return;
      r.stones.visible = p.broken > 0; r.node.children[0].visible = p.broken < .5;
      this.place(p.x, p.y, 0, r.node.position);
      r.node.rotation.set(TILT, p.spin, 0, 'XYZ');
      r.node.scale.setScalar(p.size * k);
      r.zone.seed.value = p.seed; r.zone.flash.value = p.flash; r.zone.core.value = p.damage; r.zone.heat.value = p.hot;
      r.zone.bend.value.set(p.broken, p.push, 0, 0);
    });
  }

  /** 特效给出的几处强光直接照在模型上，近处的铜边和纸面会各自反光。 */
  light(l: readonly Glare[]) {
    this.lamps.forEach((p, i) => {
      const s = l[i];
      p.intensity = 0;
      if (!s || s.power <= 0) return;
      this.place(s.x, s.y, 0, p.position); p.position.z = s.z;
      p.color.setRGB(s.r, s.g, s.b);
      p.distance = s.radius * 1.9; p.decay = 1; p.intensity = s.power * 210;
    });
  }

  draw(scene: Target) {
    if (!this.pending) return;
    this.pending = false;
    const q = Math.min(1, 2200 / scene.h), w = Math.max(2, Math.round(scene.w * q)), h = Math.max(2, Math.round(scene.h * q));
    if (!this.target) this.target = new THREE.WebGLRenderTarget(w, h, { type: THREE.HalfFloatType, samples: 4, colorSpace: THREE.LinearSRGBColorSpace });
    else if (this.target.width !== w || this.target.height !== h) this.target.setSize(w, h);
    this.three.resetState();
    this.three.setRenderTarget(this.target);
    this.three.setClearColor(0, 0);
    this.three.clear(true, true, false);
    this.three.render(this.scene, this.camera);
    this.three.setRenderTarget(null);
    const tex = (this.three.properties.get(this.target.texture) as { __webglTexture: WebGLTexture }).__webglTexture;
    this.restore();
    scene.bind();
    this.blit.use().tex('tex', tex).set('drop', -.030, .036).set('opacity', this.opacity).set('shade', this.shade);
    fullscreen(this.gl);
  }

  /** 载入时就把所有着色程序和贴图准备好，第一眼见到龙时不卡。 */
  async warm() {
    this.three.resetState();
    // 显卡不支持并行编译时直接编译，省去 three 的轮询和提示。
    if (this.three.extensions.has('KHR_parallel_shader_compile')) await this.three.compileAsync(this.scene, this.camera).catch(() => {});
    else this.three.compile(this.scene, this.camera);
    this.restore();
  }
}

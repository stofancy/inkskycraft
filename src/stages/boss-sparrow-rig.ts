// 铜雀的身子。关节各有一根弹簧，招式只给目标姿势，过冲、滞后和余振由弹簧带出来。
// 门上的浮雕、战斗里的铜雀和砸在地上的断翼都用这一套网格。
import type { Renderer } from '../gl/renderer';
import type { SpriteInfo } from '../gl/atlas';
import type { World } from '../game/world';
import { RS } from '../gl/ribbons';
import { BODY, TAIL_EYES, WING } from '../art/bosses/sparrow';
import { PI, clamp01, mix, smooth } from './boss-kit';

/** 战斗里身体的大小。门上的浮雕再放大 1.6 倍。 */
export const SCALE = 1.15;
const clampSwing = (a: number) => Math.max(-.7, Math.min(.7, a));
export type V3 = [number, number, number];

export class Spring {
  v = 0; want: number;
  constructor(public x: number, private readonly k = 120, private readonly d = 15) { this.want = x; }
  set(x: number) { this.x = this.want = x; this.v = 0; }
  step(dt: number) {
    for (let left = dt; left > 0; left -= 1 / 120) {
      const h = Math.min(left, 1 / 120);
      this.v += ((this.want - this.x) * this.k - this.v * this.d) * h;
      this.x += this.v * h;
    }
  }
}

/** 一只翅膀的姿势。flap 正数是翼尖抬向镜头，sweep 正数是整翼往后上方举，open 是羽片张开多少。 */
export interface WingShape { flap: number; sweep: number; open: number; lag: number; wave: number }
const FAN = .45;

/** 翼面上一点：贴图坐标 → 以翼根为原点的立体坐标，都按右翼算。 */
export function wingPoint(px: number, py: number, w: WingShape): V3 {
  const r = Math.hypot(px, py), a = Math.atan2(py, px), R = r / 230, k = smooth((r - 45) / 60);
  const turned = a + k * (FAN - a) * (1 - w.open) - w.sweep * (.4 + .6 * smooth(r / 90));
  const x = r * Math.cos(turned), y = r * Math.sin(turned);
  const f = w.flap * (.35 + .65 * R) + w.lag * R * R;
  return [x * Math.cos(f), y - 14 * Math.sin(f) * R, x * Math.sin(f) + 13 * (1 - k) + k * 4 * Math.sin(w.wave + a * 7) * R];
}

export class SparrowRig {
  x = 450; y = -260;
  /** 身子在屏幕平面里转多少，0 是头朝下。 */
  readonly angle = new Spring(0, 90, 13);
  readonly roll = new Spring(0, 70, 11);
  readonly pitch = new Spring(0, 80, 12);
  readonly head = new Spring(0, 130, 12);
  readonly crest = new Spring(0, 60, 6);
  readonly fan = new Spring(.45, 70, 9);
  readonly fanSize = new Spring(.92, 80, 9);
  readonly fanSway = new Spring(0, 45, 6);
  readonly wings = [-1, 1].map(() => ({
    flap: new Spring(0, 150, 14), sweep: new Spring(0, 110, 13), open: new Spring(1, 90, 12), lag: new Spring(0, 60, 7),
    /** 还长在身上。 */
    on: true,
    /** 令锁还没烧断。 */
    locked: true,
  }));
  /** 离镜头多近。门上浮雕是 1.6。 */
  loom = 1;
  /** 离地多高，只影响影子。 */
  lift = 1;
  heat = 0;
  gem = 0;
  eyes = 1;
  /** 两把大铜锁各烧到多红，1 是快断了。 */
  readonly lockHeat = [0, 0];
  readonly swing = [new Spring(0, 60, 3), new Spring(0, 60, 3)];
  pearl = 1;
  pearlHeat = 0;
  /** 羽眼亮了多少。 */
  mirrors = 0;
  /** 每只羽眼单独亮多少，吐弹前挨个点起来。 */
  readonly eyeLit = [0, 0, 0, 0, 0, 0, 0];
  flash = 0;
  tint: [number, number, number] = [1, 1, 1];
  alpha = 1;
  /** 钉在门上时不呼吸。 */
  alive = 1;
  /** 扇翅的快慢和幅度，由招式给。 */
  beatRate = 3.4; beatSize = .3;
  beat = 0;
  t = 0;
  private lastX = 450; private lastY = -260;
  vx = 0; vy = 0;

  update(dt: number) {
    if (!(dt > 0)) return;
    this.t += dt;
    this.beat += dt * this.beatRate;
    const k = 1 - Math.exp(-dt * 12);
    this.vx += ((this.x - this.lastX) / dt - this.vx) * k; this.vy += ((this.y - this.lastY) / dt - this.vy) * k;
    this.lastX = this.x; this.lastY = this.y;
    const v = Math.max(-900, Math.min(900, this.vx)), vy = Math.max(-900, Math.min(900, this.vy));
    this.crest.want = -v * .02 - this.head.v * 3;
    this.fanSway.want = -v * .0006;
    for (const w of this.wings) w.lag.want = -w.flap.v * .055 - vy * .0004;
    for (const s of [this.angle, this.roll, this.pitch, this.head, this.crest, this.fan, this.fanSize, this.fanSway]) s.step(dt);
    // 仰得再厉害也看得见正脸，不会压成一条。
    if (Math.abs(this.pitch.x) > .8) { this.pitch.x = .8 * Math.sign(this.pitch.x); this.pitch.v *= -.2; }
    for (const [i, s] of this.swing.entries()) { s.want = clampSwing(-v * .0012 - this.wings[i].flap.v * .02); s.step(dt); }
    for (const n of this.eyeLit.keys()) this.eyeLit[n] *= Math.exp(-dt * 2.6);
    for (const w of this.wings) for (const s of [w.flap, w.sweep, w.open, w.lag]) s.step(dt);
  }

  /** 从画面外换个地方再出来，不算运动。 */
  jump(x: number, y: number) { this.x = this.lastX = x; this.y = this.lastY = y; this.vx = this.vy = 0; }

  /** 两翼一起给姿势；one 只给一侧。 */
  wing(flap: number, sweep: number, open = 1, one?: number) {
    for (const [i, w] of this.wings.entries()) if (one === undefined || i === one) { w.flap.want = flap; w.sweep.want = sweep; w.open.want = open; }
  }

  shape(i: number): WingShape {
    const w = this.wings[i], limp = w.locked ? 1 : .35;
    return { flap: w.flap.x + this.alive * limp * this.beatSize * Math.sin(this.beat), sweep: w.sweep.x + this.alive * .07 * limp * Math.sin(this.beat + 1.1),
      open: w.open.x, lag: w.lag.x - this.alive * limp * this.beatSize * .7 * Math.cos(this.beat), wave: this.beat * 1.3 + i * 2 };
  }

  get size() { return SCALE * this.loom; }

  /** 身体坐标系里的点先转头、再侧倾、再前后俯仰，最后做一点透视。 */
  private place(x: number, y: number, z: number): V3 {
    const cr = Math.cos(this.roll.x), sr = Math.sin(this.roll.x), cp = Math.cos(this.pitch.x), sp = Math.sin(this.pitch.x);
    const ax = x * cr + z * sr, az = -x * sr + z * cr;
    const ay = y * cp - az * sp, bz = y * sp + az * cp, p = 1 + bz / 1050;
    return [ax * p, ay * p, bz];
  }

  private skin(lx: number, ly: number): V3 {
    const nod = smooth((ly - 26) / 46), up = smooth((-ly - 58) / 90);
    const across = clamp01(1 - (lx / 86) ** 2);
    let z = 36 * Math.sqrt(across) + 20 * nod * Math.sqrt(across);
    // 锁眼往里凹，喙往前探。
    const hole = Math.hypot(lx, ly);
    if (hole < 40) z -= 15 * smooth((40 - hole) / 14);
    z += 24 * smooth((ly - 92) / 46);
    const a = this.head.x * nod, dy = ly - 26, c = Math.cos(a), s = Math.sin(a);
    return [lx * (nod ? c : 1) - (nod ? dy * s : 0) + this.crest.x * up, nod ? 26 + dy * c + lx * s : ly, z];
  }

  /** 身体上一点在屏幕上的位置。 */
  at(lx: number, ly: number): { x: number; y: number } {
    return this.world(this.place(...this.skin(lx, ly)));
  }
  private world([x, y]: V3) {
    const c = Math.cos(this.angle.x), s = Math.sin(this.angle.x), k = this.size;
    return { x: this.x + (x * c - y * s) * k, y: this.y + (x * s + y * c) * k };
  }
  wingAt(i: number, px: number, py: number) {
    const [x, y, z] = wingPoint(px, py, this.shape(i)), side = i ? 1 : -1;
    return this.world(this.place(side * (BODY.shoulder[0] + x), BODY.shoulder[1] + y, z));
  }
  lockAt(i: number) { return this.wingAt(i, WING.lock[0], WING.lock[1]); }
  gemAt() { return this.at(BODY.gem[0], BODY.gem[1]); }
  /** 光从喙里吐出来，不从自己身上压过去，弹回来烧到哪儿就看得清。 */
  mouthAt() { return this.at(BODY.beak[0], BODY.beak[1] - 8); }

  private fanPoint(px: number, py: number): V3 {
    const r = Math.hypot(px, py) * this.fanSize.x, R = r / 132, a = Math.atan2(px, -py) * this.fan.x + this.fanSway.x * R + this.alive * .02 * Math.sin(this.t * 2.1 + px * .03) * R;
    return this.place(BODY.tail[0] + r * Math.sin(a), BODY.tail[1] - r * Math.cos(a), -26 + 22 * R * R * (this.fanSize.x - .6));
  }
  eyeAt(n: number) { const [x, y] = TAIL_EYES[n]; return this.world(this.fanPoint(x, y)); }

  /** 画整只铜雀。shade 不为空时画成贴在门上的剪影。 */
  draw(r: Renderer, shade?: readonly [number, number, number]) {
    const m = r.relief, tint = shade ?? this.tint, solid = !shade, S = this.size, h = this.heat;
    const lay = (info: SpriteInfo, nx: number, ny: number, glow: number, place: (lx: number, ly: number) => V3, hot = 1, lamp?: (lx: number, ly: number) => number) => {
      m.pose(this.x, this.y, this.angle.x, S, tint, this.alpha, solid ? this.flash : 0, 0, S, solid ? glow : 0);
      const { w, h: hh, pivot: [ox, oy] } = info;
      m.grid(info, 0, nx, ny, (u, v) => {
        const lx = (u - .5) * w - ox, ly = (v - .5) * hh - oy, [x, y, z] = place(lx, ly);
        // 烧热从胸口往外传，羽尖最后红。
        const near = clamp01(1.15 - Math.hypot(x, y) / 260), q = solid ? h * hot * (.35 + .65 * near) * (.82 + .18 * Math.sin(this.t * 7 + lx * .05 + ly * .04)) : 0;
        const e = lamp && solid ? lamp(lx, ly) : 0;
        m.point(u, v, x, y, z, q * .5 + e * .75, q * .1 + e * 1.15, q * .012 + e * .45);
      });
    };
    const paint = () => {
      lay(r.atlas.get('boss-sparrow-tail'), 20, 10, this.mirrors * 2.2, (x, y) => this.fanPoint(x, y), .8, (x, y) => {
        let e = 0;
        for (const [n, [ex, ey]] of TAIL_EYES.entries()) if (this.eyeLit[n] > .02) e += this.eyeLit[n] * Math.exp(-((x - ex) ** 2 + (y - ey) ** 2) / 260);
        return e;
      });
      const wing = r.atlas.get('boss-sparrow-wing');
      for (const i of [0, 1]) {
        const w = this.wings[i];
        if (!w.on) continue;
        const shape = this.shape(i), side = i ? 1 : -1;
        lay(wing, 14, 14, 0, (x, y) => {
          const [a, b, c] = wingPoint(x, y, shape);
          return this.place(side * (BODY.shoulder[0] + a), BODY.shoulder[1] + b, c + 6);
        });
      }
      lay(r.atlas.get('boss-sparrow-body'), 14, 22, (this.eyes + this.gem) * .8, (x, y) => this.place(...this.skin(x, y)));
      if (this.pearl > 0 && solid) {
        const info = r.atlas.get('pd-pearl'), size = 57 * this.pearl, warm = this.pearlHeat;
        m.pose(this.x, this.y, this.angle.x, S, [1, 1, 1], 1, 0);
        m.grid(info, 0, 4, 4, (u, v) => {
          const [x, y, z] = this.place((u - .5) * size, (v - .5) * size, 36);
          m.point(u, v, x, y, z, .16 + warm * .9, .13 + warm * .5, .1 + warm * .15);
        });
      }
      if (solid) for (const i of [0, 1]) if (this.wings[i].on && this.wings[i].locked) this.padlock(r, i);
    };
    if (shade) paint(); else m.volume(paint);
  }

  /** 翼根上挂的大铜锁。锁梁穿过翅膀，跟着身子晃。 */
  private padlock(r: Renderer, i: number) {
    const p = this.lockAt(i), h = this.lockHeat[i], k = this.size * 1.12, info = r.atlas.get('boss-sparrow-lock');
    r.relief.pose(p.x, p.y, this.swing[i].x + .03 * Math.sin(this.t * 60) * h, k, [1 + h * .9, 1 - h * .3, 1 - h * .88], this.alpha, this.flash * .5);
    r.relief.grid(info, 0, 5, 6, (u, v) => {
      const x = (u - .5) * info.w, y = (v - .5) * info.h;
      // 锁梁先红，再往锁身上烧。
      const q = clamp01(h * 1.7 - v * .7) * (.85 + .15 * Math.sin(this.t * 9 + y * .2));
      r.relief.point(u, v, x, y, 92 + 14 * Math.cos((u - .5) * PI), q * .42 + q * q * q * .3, q * .1 + q * q * q * .24, 0);
    });
  }

  /** 投在地上的影子，抬得越高离身子越远、越淡。 */
  shadow(r: Renderer) {
    const d = this.lift * 46, a = this.alpha * (.62 - .2 * this.lift), S = this.size, ang = this.angle.x;
    if (a <= 0) return;
    r.shadows.push(r.atlas.get('boss-sparrow-body'), this.x + d * .7, this.y + d, ang, S * Math.cos(this.roll.x), S * .96, 0, 0, 0, 1, 1, 1, a);
    for (const i of [0, 1]) if (this.wings[i].on) {
      const s = this.shape(i), side = i ? 1 : -1, root = this.world(this.place(side * BODY.shoulder[0], BODY.shoulder[1], 0));
      r.shadows.push(r.atlas.get('boss-sparrow-wing'), root.x + d * .7, root.y + d, ang - side * s.sweep, S * side * Math.max(.15, Math.cos(s.flap)), S * (.55 + .45 * s.open), 0, 0, 0, 1, 1, 1, a);
    }
  }

  /** 铜锁上系的红绸，烧断了就没了。 */
  silk(r: Renderer) {
    const pts = new Float32Array(18), wide = new Float32Array(9);
    for (const i of [0, 1]) if (this.wings[i].on && this.wings[i].locked) {
      const p = this.lockAt(i), side = i ? 1 : -1, k = this.size;
      for (const n of [0, 1]) {
        let x = p.x, y = p.y, a = PI / 2 - side * (.35 + n * .5) - Math.max(-1.1, Math.min(1.1, this.vx * .0022));
        for (let j = 0; j < 9; j++) {
          pts[j * 2] = x; pts[j * 2 + 1] = y;
          wide[j] = (6.5 - j * .55) * k;
          a += (.24 * Math.sin(this.t * (3.1 + n) - j * .8 + i * 2 + n * 3) + (this.vy > 60 ? (a > PI / 2 ? .1 : -.1) : 0)) * this.alive;
          x += Math.cos(a) * 11 * k; y += Math.sin(a) * 11 * k * Math.max(.2, 1 - clamp01(this.vy / 700) * 1.2);
        }
        r.ribbonInk.strip(pts, wide, RS.Calligraphy, .62, .06, .035, .9 * this.alpha);
      }
    }
  }

  /** 七只羽眼各牵一缕光，汇到胸口的龙珠上，再从喙里吐出去。 */
  gather(w: World, out: number[], k: number) {
    if (k <= 0) return;
    const g = this.at(0, 0);
    for (let n = 0; n < 7; n++) {
      const p = this.eyeAt(n), q = clamp01(k * 1.7 - Math.abs(n - 3) * .12);
      if (q > 0) out.push(p.x, p.y, mix(p.x, g.x, smooth(q)), mix(p.y, g.y, smooth(q)), .75 * q);
    }
    if (w.frameNo % 3 === 0) w.fx.burst(g.x, g.y, 1 + Math.round(k * 2), 90 + 90 * k, [1.8, 1.4, .5], .3);
  }
}

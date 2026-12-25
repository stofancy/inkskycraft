// 朱雀的动作。每帧读一次飞行、翻滚、技能的状态，算出翅膀、机身和飘带的姿势。
// 只管画面，不改位置和判定。同一帧里残影、替身、自机共用算好的 pose。
import { approach, clamp, smoothstep } from '../core/math';
import { TAILS, TAIL_N, fighterPoint, newPose, wingTip, type FighterPose } from '../art/zhuque';
import type { World } from './world';

/** 一次扇翅：前 .38 下扑，后面慢慢抬。返回 1（最高）到 -1（最低）。 */
function beat(phase: number): number {
  const p = phase - Math.floor(phase);
  return p < .38 ? Math.cos(Math.PI * p / .38) : -Math.cos(Math.PI * (p - .38) / .62);
}
/** 抬翅时收腕，减少迎风。 */
function gather(phase: number): number {
  const p = phase - Math.floor(phase);
  return p < .38 ? 0 : Math.sin(Math.PI * (p - .38) / .62);
}
const pulse = (t: number, rise: number, fall: number) => clamp(t / rise, 0, 1) * clamp((fall - t) / (fall - rise), 0, 1);

const WAKE = 12;

export class FighterRig {
  pose: FighterPose = newPose();
  /** 两侧翼尖最近的轨迹，新点在末尾。翻滚和急转时画成拖线。 */
  readonly wakeL = new Float32Array(WAKE * 2);
  readonly wakeR = new Float32Array(WAKE * 2);
  /** 拖线浓度。 */
  wake = 0;
  private at = -1;
  private lastX = 0; private lastY = 0;
  private vx = 0; private vy = 0;
  private phase = 0;
  /** 双翼收拢的程度，集中时的尾焰跟着它收放。 */
  fold = 0;
  private brush = 0; private dash = 0; private dashYaw = 0; private dashBack = 0;
  private boost = 0; private charge = 0; private hurt = 0; private bomb = 0; private pool = 0; private entry = 0;
  private settle = true;

  constructor(private readonly w: World) {}

  /** 复飞、换关、传送后重接飘带。 */
  reset(): void { this.settle = true; this.at = -1; }

  update(time: number): FighterPose {
    const pose = this.pose;
    if (time === this.at) return pose;
    const w = this.w, p = w.player, S = w.skills, roll = w.roll;
    const dt = this.at < 0 || time < this.at ? 1 / 60 : Math.min(.05, time - this.at);
    this.at = time;
    const mx = p.x - this.lastX, my = p.y - this.lastY;
    if (this.settle || mx * mx + my * my > 160 * 160) { this.snap(p.x, p.y); this.vx = this.vy = 0; }
    else {
      this.vx = approach(this.vx, clamp(mx / dt / 420, -1.8, 1.8), 15, dt);
      this.vy = approach(this.vy, clamp(my / dt / 420, -1.8, 1.8), 13, dt);
    }
    const still = w.brush.reducedMotion;
    const ahead = clamp(-this.vy, 0, 1.2), astern = clamp(this.vy, 0, 1.2);

    // 各种动作的权重，进出都有过渡。
    const drawing = w.brush.active, cast = w.mantra.cast, gun = S.cannon.gesture, dash = w.moves.dashing;
    this.fold = approach(this.fold, p.focus && !drawing ? 1 : 0, 14, dt);
    this.brush = approach(this.brush, drawing ? 1 : 0, 13, dt);
    this.boost = approach(this.boost, S.boosted ? 1 : 0, S.boosted ? 9 : 5, dt);
    this.charge = approach(this.charge, gun.charge, 24, dt);
    this.hurt = approach(this.hurt, p.deathbombT > 0 ? 1 : 0, p.deathbombT > 0 ? 40 : 8, dt);
    this.bomb = approach(this.bomb, cast && p.bombT > 0 ? 1 : 0, 9, dt);
    this.pool = approach(this.pool, S.shieldLeft > 0 ? 1 : 0, 10, dt);
    this.entry = approach(this.entry, p.entering > .28 ? 1 : 0, p.entering > .28 ? 30 : 11, dt);
    if (dash) {
      this.dash = approach(this.dash, 1, 40, dt);
      // 往后闪时机头不掉转，改成双翼前掀急刹。
      this.dashBack = Math.max(0, dash.dy);
      this.dashYaw = clamp(Math.atan2(dash.dx, Math.max(.45, -dash.dy)) * .8, -1.05, 1.05) * (1 - this.dashBack * .7);
    } else this.dash = approach(this.dash, 0, 9, dt);

    // 扇翅。前冲多滑翔，后退和炽翼扇得急。
    const calm = Math.max(this.fold * .75, this.brush * .7, this.charge, this.hurt, this.entry, this.dash);
    this.phase += dt * (still ? .5 : 1.45 + ahead * .55 + astern * 1.5 + this.boost * 1.1 - this.fold * .3 + this.bomb * .2);
    const amp = (.36 - ahead * .15 + astern * .16 + this.boost * .12 + this.bomb * .2) * (1 - calm) * (still ? .3 : 1);
    const inner = beat(this.phase), outer = beat(this.phase - .12), tip = beat(this.phase - .23), fold = gather(this.phase - .06);

    pose.x = p.x; pose.y = p.y; pose.time = time;
    pose.yaw = p.yaw; pose.roll = p.bank * .62; pose.scale = 1;
    pose.stretch = 1 + .16 * this.dash * (1 - this.dashBack) + ahead * .03;

    // 开火后坐。红弹一发一顿，青光持续微颤，紫雷跟着电弧抖。
    const kick = p.muzzle;
    pose.y += kick * (p.weapon === 'red' ? 2.2 : 1) + gun.kick * 15;

    // 翻滚：有左右输入就绕机身轴滚一整圈，原地按则收翼缩身、水平旋一圈。
    const u = roll.progress;
    let lag = 0, tuck = 0, open = 0;
    if (roll.active) {
      const turn = 2 * Math.PI * u, dir = roll.turn;
      if (roll.spot) {
        tuck = clamp(u * 7, 0, 1) * clamp((1 - u) * 4, 0, 1);
        pose.yaw += dir * turn;
        pose.scale = 1 - .1 * tuck;
      } else {
        // 翻滚时迎向镜头、双翼全开，看得清是一整圈。
        open = Math.min(1, Math.sin(Math.PI * u) * 2.2);
        pose.roll = pose.roll * u + dir * turn;
        pose.scale = 1 + .16 * open;
        lag = dir * .5 * Math.sin(Math.PI * u);
      }
    }

    const nib = w.brush.pts, nx = nib.length ? nib[nib.length - 2] - p.x : 0;
    pose.yaw += this.brush * clamp(nx / 700, -.28, .28) + this.dash * this.dashYaw;
    pose.roll += this.brush * clamp(nx / 420, -.5, .5) + this.dash * this.dashYaw * .1
      + this.hurt * (.55 + .12 * Math.sin(time * 57));

    // 雷池、泼墨：先把双翼高举，再猛地压下去撑开。
    const slam = (t: number, up: number, down: number) => t < up ? smoothstep(0, up, t) : t < down ? 1 - 1.55 * smoothstep(up, down, t) : -.55 * Math.exp(-(t - down) * 4);
    const poolAge = S.shieldLeft > 0 ? S.shieldAge : 9, bombAge = cast ? cast.age : 9;
    const stamp = .95 * this.pool * slam(poolAge, .09, .2) + 1.05 * this.bomb * slam(bombAge, .3, .52);
    const flare = p.entering > 0 ? pulse(.28 - p.entering, .08, .28) : p.flare * .5;

    for (let i = 0; i < 2; i++) {
      const side = i ? 1 : -1, W = pose.wings[i], low = side * p.bank;
      W.lift = .10 + amp * inner + astern * .26 + stamp + flare * .5
        + this.brush * .42 - this.dash * .12 * (1 - this.dashBack) + this.dash * this.dashBack * .5 + gun.kick * .5 + this.fold * .12;
      W.bend = amp * (1.55 * outer - .55 * inner) + stamp * .4 + side * lag + astern * .1 - ahead * .06
        + this.hurt * (.5 + .3 * Math.sin(time * 43 + side));
      W.curl = amp * 1.0 * tip + side * lag * .5 + .12 - this.fold * .1;
      const closed = Math.max(this.fold, tuck * 1.12, this.entry * 1.15, this.dash * (1 - this.dashBack) * 1.2) * (1 - open);
      W.sweep = -.15 + ahead * .20 - astern * .14 + amp * fold * .30 + Math.max(0, low) * .10
        + closed * .60 - (flare + this.pool * .5 + this.bomb * .6) * .16 + this.brush * .12 + this.boost * -.06
        - this.charge * .78 + gun.kick * .85 - this.dash * this.dashBack * .5 + this.hurt * .35 + kick * .05;
      W.wrist = -.03 + ahead * .24 - astern * .10 + amp * fold * 1.05 + Math.max(0, low) * .12 + Math.abs(lag) * .3
        + closed * .74 - (flare + this.pool * .5 + this.bomb * .6) * .12 + this.brush * .22
        - this.charge * .98 + gun.kick * .35 + this.hurt * .55;
    }
    pose.fire = this.boost;
    // 青光束的蓄力直接亮在灵核上。
    pose.core = .75 + .2 * Math.sin(time * 3.1) + p.aimCharge * 1.1 + this.charge * 1.3 + this.fold * .35;

    this.flow(pose, dt, mx, my, time, still);
    this.trace(pose, roll.active ? 1 : this.dash > .2 ? .9 : clamp(Math.abs(p.bank) * 1.5 - .75, 0, .55), dt);
    this.lastX = p.x; this.lastY = p.y;
    this.settle = false;
    return pose;
  }

  /** 飘带：每个节点追着前一个节点该在的方向，越靠梢越慢，所以急转时整条甩开。 */
  private flow(pose: FighterPose, dt: number, mx: number, my: number, time: number, still: boolean) {
    const T = pose.tails, gather = 1 - .62 * Math.max(this.fold, this.entry, this.dash) , ahead = clamp(-this.vy, 0, 1), astern = clamp(this.vy, 0, 1);
    const open = gather * (1 - ahead * .45 + astern * .35);
    for (let i = 0; i < TAILS.length; i++) {
      const tail = TAILS[i], first = i * TAIL_N * 2;
      let [x, y] = fighterPoint(pose, tail.x, tail.y);
      T[first] = x; T[first + 1] = y;
      for (let j = 1; j < TAIL_N; j++) {
        const o = first + j * 2, v = j / (TAIL_N - 1);
        // 先往外撇，再收回来朝下，和原画的长尾一样是个缓 S 形。
        const shape = tail.out * open * (.42 + 1.75 * v * (1 - v) * 1.5 - .62 * v * v);
        const wave = still ? 0 : (.05 + .27 * v) * Math.sin(time * 5.1 - j * .62 + tail.phase) + .1 * v * Math.sin(time * 8.7 - j * .9 + tail.phase * 2);
        const a = shape + wave - pose.yaw * .55;
        const seg = tail.seg * (1 + this.dash * .25), tx = x + Math.sin(a) * seg, ty = y + Math.cos(a) * seg;
        // 随机身带走一部分位移，剩下的留在原处，就是甩动。
        let nx = T[o] + mx * .5, ny = T[o + 1] + my * (my > 0 ? .86 : .5);
        const k = 1 - Math.exp(-dt * (30 - 17 * v));
        nx += (tx - nx) * k; ny += (ty - ny) * k;
        const dx = nx - x, dy = ny - y, len = Math.hypot(dx, dy) || 1, keep = clamp(len, seg * .82, seg * 1.06) / len;
        x += dx * keep; y += dy * keep;
        T[o] = x; T[o + 1] = y;
      }
    }
  }

  private trace(pose: FighterPose, strength: number, dt: number) {
    this.wake = strength > this.wake ? strength : approach(this.wake, strength, 9, dt);
    for (const [side, path] of [[-1, this.wakeL], [1, this.wakeR]] as const) {
      const [x, y] = wingTip(pose, side);
      path.copyWithin(0, 2);
      // 旧点随气流往后退，直飞时也收成一条细线。
      for (let i = 0; i < WAKE - 1; i++) path[i * 2 + 1] += 150 * dt;
      path[WAKE * 2 - 2] = x; path[WAKE * 2 - 1] = y;
    }
  }

  private snap(x: number, y: number) {
    const T = this.pose.tails, fresh = newPose(x, y).tails;
    T.set(fresh);
    const [lx, ly] = [x - 55, y + 10], [rx, ry] = [x + 55, y + 10];
    for (let i = 0; i < WAKE; i++) {
      this.wakeL[i * 2] = lx; this.wakeL[i * 2 + 1] = ly + (WAKE - i) * 3;
      this.wakeR[i * 2] = rx; this.wakeR[i * 2 + 1] = ry + (WAKE - i) * 3;
    }
    this.lastX = x; this.lastY = y;
  }
}

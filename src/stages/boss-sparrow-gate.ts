// 铜雀关的大门：两扇会往里开的铜门、门上的铜绿，以及铜雀从门上剥下来、最后把门推开这两场戏。
import type { Renderer } from '../gl/renderer';
import type { Co } from '../game/api';
import { RELIEF } from '../art/bosses/sparrow';
import { PI, clamp01, mix, slam, smooth, touchStroke } from './boss-kit';
import type { SparrowBattle } from './boss-sparrow';
import type { SparrowRig } from './boss-sparrow-rig';

const W = 900, H = 1350, LEFT = 39, RIGHT = 861;
/** 门扇上缘的拱线，图上量的。拱线以上是天，开门时不跟着转。 */
const ARCH: [number, number][] = [[39, 188], [88, 168], [158, 132], [264, 84], [316, 66], [404, 40], [450, 2]];
function arch(x: number) {
  if (x > 450) x = 900 - x;
  for (let i = 1; i < ARCH.length; i++) if (x <= ARCH[i][0]) {
    const [ax, ay] = ARCH[i - 1], [bx, by] = ARCH[i];
    return mix(ay, by, clamp01((x - ax) / (bx - ax)));
  }
  return 2;
}

/** 铜门在镜头里的样子。 */
export class Gate {
  /** 0 看不见，1 站在门前。 */
  show = 0;
  /** 往下滑进来时离就位还差多少。 */
  drop = 0;
  /** 退到远处去的程度。 */
  away = 0;
  /** 往前穿过去的程度。 */
  through = 0;
  open = 0;
  /** 铜绿褪了多少，0 是原样。 */
  bare = 0;
  /** 浮雕剥走以后门上留下的印子。 */
  scar = 0;
  /** 门缝里透出来的光。 */
  seam = 0;

  draw(r: Renderer) {
    if (this.show <= 0) return;
    const m = r.relief, info = r.atlas.get('boss-sparrow-gate'), far = 1 / (1 + 2.6 * this.away) * (1 + 1.5 * this.through ** 1.6);
    const ox = 450, oy = 560, cy = oy - this.away * 640 + this.through * 60 - this.drop;
    const fade = this.show * (1 - smooth((this.away - .4) / .45)) * (1 - smooth((this.through - .5) / .5));
    const dim = 1 - .35 * this.away;
    m.pose(ox, cy, 0, far, [dim, dim, dim * 1.02], fade, 0);
    const put = (x: number, y: number, z: number, glow = 0) => {
      const p = 1 / (1 - z / 1100);
      m.point(x / W, y / H, (x - ox) * p, (y - oy) * p, z * .2, glow * 1.1, glow * .75, glow * .3, 0, 0, 1 + z / 1700);
    };
    // 门柱和天。
    for (const [a, b] of [[0, LEFT], [RIGHT, W]]) m.grid(info, 0, 1, 1, (u, v) => put(mix(a, b, u), v * H, 0));
    if (this.open > 0) m.grid(info, 0, 24, 1, (u, v) => { const x = mix(LEFT, RIGHT, u); put(x, v * arch(x), 0); });
    // 两扇门绕着外侧的门轴往里转。
    for (const side of [-1, 1]) {
      const hinge = side < 0 ? LEFT : RIGHT, a = this.open * 1.28, c = Math.cos(a), s = Math.sin(a);
      m.grid(info, 0, 12, 12, (u, v) => {
        const x = mix(hinge, 450, u), top = this.open > 0 ? arch(x) : 0, y = mix(top, H, v), d = x - hinge;
        const p = 1 / (1 + Math.abs(d) * s / 900), gx = hinge + d * c;
        const lit = this.seam * Math.exp(-(1 - u) * 9) + this.open * .16 * u;
        m.point(x / W, y / H, (gx - ox) * p, (y - oy) * p, -Math.abs(d) * s * .4, lit * 1.2, lit * .9, lit * .45, 0, 0, 1 - .45 * this.open * (1 - u * .5));
      });
    }
  }

  /** 盖在浮雕上的铜绿，从锁眼往外一圈圈烧掉，边上走着金光。 */
  patina(r: Renderer) {
    if (this.show <= 0 || this.bare <= 0 || this.bare >= 1 || this.away > 0) return;
    const m = r.relief, info = r.atlas.get('boss-sparrow-relief');
    for (const f of [0, 1]) {
      const span = f ? RELIEF.down : RELIEF.up;
      m.pose(RELIEF.x, RELIEF.y - this.drop, 0, 1, [1, 1, 1], 1, 0, .001 + this.bare * 1.12);
      m.grid(info, f, 8, 8, (u, v) => {
        const k = v * RELIEF.up;
        if (k > span) m.point(u, span / RELIEF.up, (u - .5) * RELIEF.w, (f ? 1 : -1) * span, 0);
        else m.point(u, v, (u - .5) * RELIEF.w, (f ? 1 : -1) * k, 0);
      });
    }
  }
}

/** 铜雀贴在门上的姿势，和门上的浮雕对得上。 */
export function pinned(rig: SparrowRig, drop: number) {
  rig.x = RELIEF.x; rig.y = RELIEF.y - drop;
  rig.loom = 1.6; rig.lift = 0; rig.alive = 0; rig.eyes = 0; rig.gem = .2; rig.pearl = 0;
  for (const s of [rig.angle, rig.roll, rig.head, rig.crest, rig.fanSway]) s.set(0);
  rig.pitch.set(.12); rig.fan.set(.96); rig.fanSize.set(1.04);
  for (const w of rig.wings) { w.flap.set(-.55); w.sweep.set(.06); w.open.set(1); w.lag.set(0); }
}

const beatAt = (at: number, t: number, dt: number) => t >= at && t - dt < at;

/** 送珠开门。玩家一笔把龙珠拨进锁眼，铜绿褪去，铜雀从门上一翼一翼挣下来。 */
export function* awaken(b: SparrowBattle): Co {
  const { w, rig, gate, pearl } = b, p = w.player;
  b.e.data.action = '门上的铜雀';
  gate.show = 1; gate.drop = 1400;
  w.music(null, 1.2);
  w.sfx('boss:hinge', { vol: .4 });
  const lines: [string, string, number][] = [
    ['小满', '铜雀关到了。门上这只铜鸟，胸口空着的洞跟龙珠一样大。', 3.3],
    ['掌门', '小满，把珠子收好。这道门是我下令锁的，今天谁也不能过。', 3.4],
    ['小满', '师父，后面还有好几船人等着过关呢，我得把门打开。', 3.1],
  ];
  let begin = w.t, line = 0, next = begin + 1.3, flown = 0;
  let seen = w.brush.released, hold = -1;
  const home = { x: 450, y: 720 };
  pearl.show = 0; pearl.x = p.x; pearl.y = p.y - 30;
  b.pen_ = left => [Math.max(12, Math.min(888, pearl.x + (left ? 70 : -70))), pearl.y + 20];
  for (;;) {
    const t = w.t - begin;
    gate.drop = 1400 * (1 - smooth(t / 1.7)) ** 1.4;
    b.floor = smooth((t - 1.2) / .5);
    pinned(rig, gate.drop);
    if (line < lines.length && w.t >= next) { const l = lines[line++]; w.caption(...l); next = w.t + l[2] + .15; }
    if (t > 1.2) {
      // 珠子从机头前浮起来，停在门和飞机之间，正对着锁眼。
      pearl.show = smooth((t - 1.2) / .6);
      const k = 1 - Math.exp(-w.dt * 2.6);
      pearl.x += (home.x + 9 * Math.sin(t * 1.3) - pearl.x) * k; pearl.y += (home.y + 14 * Math.sin(t * 2.1) - pearl.y) * k;
      pearl.heat = .25 + .2 * Math.sin(t * 5);
      if (w.frameNo % 6 === 0) w.fx.burst(pearl.x, pearl.y, 2, 110, [1.6, 1.1, .35], .6);
      w.player.ink = Math.max(p.ink, .5);
      if (hold < 0 && Math.hypot(pearl.x - home.x, pearl.y - home.y) < 60) hold = w.t;
    }
    const fresh = w.brush.released !== seen;
    seen = w.brush.released;
    const stroke = w.brush.active ? w.brush.pts : fresh ? seen : [];
    if (hold > 0 && stroke.length >= 4 && touchStroke(stroke, pearl.x, pearl.y, 95)) { w.journal.event('送珠入门'); break; }
    // 一直不动手，珠子自己认得路。话没说完就先等一等。
    if (hold > 0 && w.t - hold > 6 && line === lines.length) break;
    yield;
  }
  w.brush.interrupt();
  b.pen_ = undefined;
  begin = w.t;
  const start = { x: pearl.x, y: pearl.y };
  w.sfx('boss:pearl', { vol: .9 });
  w.fx.impulse(0, -8);
  while (flown < 1) {
    flown = clamp01((w.t - begin) / .5);
    const q = flown ** 2.2;
    pearl.x = mix(start.x, RELIEF.x, q); pearl.y = mix(start.y, RELIEF.y, q) + 34 * Math.sin(q * PI);
    pearl.heat = .5 + flown; pearl.size = mix(1, 1.06, q);
    pinned(rig, gate.drop);
    w.fx.burst(pearl.x, pearl.y + 12, 3, 150, [1.7, 1.3, .5], .35);
    yield;
  }
  // 入锁：咔哒一声，金光沿着铜纹走开。
  begin = w.t;
  pearl.show = 0;
  slam(w, RELIEF.x, RELIEF.y, .42, { dirY: -1, sound: 'boss:bronze', color: [1.8, 1.3, .4] });
  w.sfx('boss:hinge');
  const cry: [string, string, number][] = [
    ['铜雀', '快躲开！我翅膀上还挂着掌门的两把锁，锁不开，我就停不下来！', 3.6],
    ['小满', '你忍着点，我来把那两把锁弄断。', 2.6],
  ];
  line = 0; next = begin + 1.5;
  for (;;) {
    const t = w.t - begin, dt = w.dt, free = smooth((t - 3.35) / .5);
    if (t < 3.2) pinned(rig, gate.drop);
    rig.pearl = 1; rig.pearlHeat = .8 * Math.exp(-t) + .2;
    gate.bare = clamp01(t / 2.1);
    gate.seam = .5 * smooth((t - .3) / .5) * (1 - smooth((t - 2.4) / .8));
    const front = t / 2.1;
    if (front < 1 && w.frameNo % 2 === 0) for (let i = 0; i < 3; i++) {
      const a = w.rng.next() * PI * 2, q = front * (300 + 160 * Math.abs(Math.cos(a)));
      w.fx.burst(RELIEF.x + Math.cos(a) * q, RELIEF.y + Math.sin(a) * q * .8, 2, 90, [2, 1.2, .3], .5);
    }
    if (beatAt(.8, t, dt)) w.sfx('boss:bronze', { vol: .5 });
    if (beatAt(1.7, t, dt)) { rig.eyes = 1.6; w.sfx('boss:hinge', { vol: .8 }); w.music('boss', .5); }
    if (t > 1.7) { rig.eyes = 1 + .8 * Math.exp(-(t - 1.7) * 3); rig.gem = .6; }
    // 先挣左翼，再挣右翼，最后整个身子掀下来。
    for (const i of [0, 1]) {
      const at = 2.15 + i * .5, k = smooth((t - at) / .22);
      if (t > at - .35) {
        const strain = clamp01((t - at + .35) / .35) * (1 - k);
        rig.wings[i].flap.x = mix(-.55, .75, k) + .05 * strain * Math.sin(t * 62);
        rig.wings[i].flap.set(rig.wings[i].flap.x);
      }
      if (beatAt(at + .05, t, dt)) {
        const q = rig.wingAt(i, 150, 40);
        gate.scar = Math.max(gate.scar, .5);
        w.sfx('boss:bronze', { pan: i ? .5 : -.5 }); w.fx.shake(.3); w.fx.impulse(i ? 7 : -7, 3);
        w.fx.burst(q.x, q.y, 26, 320, [1.1, .95, .6], .8);
        for (let n = 0; n < 6; n++) w.fx.ink(q.x + (n - 3) * 34, q.y + 30, 22, .35, [.12, .16, .14]);
      }
    }
    if (t > 3.2) {
      rig.alive = smooth((t - 3.3) / .4);
      const out = clamp01((t - 3.35) / 1.75), settle = smooth((out - .3) / .7);
      // 先猛地扑到镜头前，再退回去落进战斗的位置。
      rig.loom = 1.6 + .34 * Math.sin(Math.min(1, out * 2.6) * PI) * (w.brush.reducedMotion ? .3 : 1) - .6 * settle;
      rig.x = RELIEF.x; rig.y = RELIEF.y + 120 * Math.sin(Math.min(1, out * 1.8) * PI) + 7 * settle;
      rig.lift = free; rig.beatRate = 7; rig.beatSize = .55;
      rig.pitch.want = 0; rig.fan.want = .5; rig.fanSize.want = .92;
      rig.wing(.1, .1);
      gate.scar = 1;
      gate.away = smooth((t - 4.1) / 1.5);
    }
    if (beatAt(3.4, t, dt)) {
      slam(w, RELIEF.x, RELIEF.y + 80, 1, { sound: 'explode_m', color: [1.6, 1.2, .5] });
      w.sfx('boss:wingbeat'); w.sfx('boss:cry_sparrow', { vol: .35 });
      w.fx.push(450, 620, 0, 900, 260);
    }
    if (beatAt(4.3, t, dt)) w.sfx('boss:wingbeat', { vol: .8 });
    rig.update(dt);
    if (line < cry.length && w.t >= next) { const l = cry[line++]; w.caption(...l); next = w.t + l[2] + .1; }
    if (t > 5.75 && line === cry.length && w.t >= next - .8) break;
    yield;
  }
  gate.show = 0;
  rig.beatRate = 3.4; rig.beatSize = .3;
}

/** 收场。令锁断了，它飞回门前，自己把门推开，送一根铜羽。 */
export function* openGate(b: SparrowBattle, won: boolean): Co {
  const { w, rig, gate, plumes } = b, p = w.player;
  b.e.data.action = won ? '铜锁熔断' : '令火烧尽';
  const begin = w.t, from = { x: rig.x, y: rig.y };
  const lines: [string, string, number][] = won ? [
    ['铜雀', '锁断了，我的翅膀又听我自己的了。小满，谢谢你。', 3],
    ['小满', '疼不疼？等我回来，请赤燕给你修翅膀。', 2.6],
    ['铜雀', '不急。门我来推，你叫后面的船都跟上。', 2.8],
    ['铜雀', '这根羽毛你带着，往后的路黑，它能照着光。', 3],
  ] : [
    ['铜雀', '珠子里的火烧完了，我也打不动了，你们趁现在过去吧。', 3.2],
    ['小满', '那你怎么跟掌门交代？', 2],
    ['铜雀', '我就说没拦住。这根羽毛你带着，路上黑，能照个亮。', 3.2],
  ];
  let line = 0, next = begin + .8;
  for (const i of [0, 1]) {
    const k = rig.wings[i];
    if (!k.locked || !k.on) continue;
    if (won) {
      const q = rig.lockAt(i);
      w.fx.burst(q.x, q.y, 34, 380, [2.4, .5, .15], .8); w.fx.shockwave(q.x, q.y, 170, 7, .4);
      b.shedLock(i);
    }
    k.locked = false;
  }
  for (const m of plumes) if (m.state !== 'gone') { m.state = 'melt'; m.at = w.t; }
  b.slab.hide = w.t;
  w.sfx(won ? 'boss:bronze' : 'boss:hinge');
  w.music('boss-clear', .8);
  gate.away = 1; gate.open = 0; gate.bare = 1; gate.scar = 1; gate.drop = 0; gate.through = 0; gate.show = 1;
  let pushed = -1, gift = -1, giftFrom = { x: 0, y: 0 };
  for (;;) {
    const t = w.t - begin, dt = w.dt, fall = smooth(t / .9), back = smooth((t - 1.6) / 1.6);
    b.calm = smooth(t / 1.4);
    rig.heat *= Math.exp(-dt * 1.6); rig.flash *= Math.exp(-dt * 5);
    rig.pearlHeat = .3 + .2 * Math.sin(t * 3); rig.tint = [1, 1, 1];
    // 先往下一沉，扇两下稳住；门从远处迎上来。
    gate.away = 1 - back;
    const face = smooth((t - 3.3) / 1.1);
    rig.x = mix(from.x, 450, fall); rig.y = mix(from.y, 330, fall) + 60 * Math.sin(fall * PI) + mix(0, 330, face);
    rig.loom = 1 + .12 * back; rig.lift = .6;
    rig.angle.want = PI * face; rig.head.want = face > .1 ? 0 : .2 * Math.sin(t * 2);
    rig.fan.want = .7; rig.fanSize.want = 1;
    if (pushed < 0) { rig.beatRate = 4 + 3 * face; rig.beatSize = .4; rig.wing(.1, face * .2); }
    if (t > 4.6 && pushed < 0) {
      // 退半步，一头顶在门缝上。
      const k = clamp01((t - 4.6) / .75), q = k < .55 ? -smooth(k / .55) * .22 : -.22 + 1.22 * ((k - .55) / .45) ** 2;
      rig.y += -150 * q; rig.wing(k < .55 ? .7 : -.5, k < .55 ? .3 : -.5);
      if (k >= 1) {
        pushed = w.t;
        slam(w, 450, 430, .9, { dirY: -1, sound: 'boss:bronze', color: [2, 1.6, .7] });
        w.sfx('boss:hinge'); w.fx.flash(.16, [1, .93, .75]);
        for (let i = 0; i < 9; i++) w.fx.push(450, 300 + i * 90, 0, 420, 120);
      }
    }
    if (pushed > 0) {
      const k = clamp01((w.t - pushed) / 2.6);
      gate.open = smooth(k) * .92 + .08 * smooth(k * 5);
      gate.seam = 1 - .6 * k;
      b.floor = 1 - smooth(k * 2.2);
      rig.y += -150 - 60 * smooth(k * 1.4); rig.wing(.15, .5 - .3 * k); rig.beatRate = 6; rig.beatSize = .5;
      if (w.frameNo % 3 === 0 && k < .8) w.fx.burst(450 + (w.rng.next() - .5) * 700 * k, 200 + w.rng.next() * 800, 2, 130, [1.5, 1.25, .7], .8);
      if (gift < 0 && line === lines.length) {
        gift = w.t; giftFrom = rig.wingAt(1, 120, 40);
        w.sfx('boss:paper_gift');
      }
      const lift = gift > 0 ? clamp01((w.t - gift - .4) / 2) : 0;
      if (lift > 0) { rig.y -= 760 * lift * lift; rig.loom *= 1 - .45 * lift; gate.through = smooth((w.t - gift - .9) / 1.7); b.floor = 0; }
    }
    if (gift > 0) {
      const k = clamp01((w.t - gift) / 1.3), q = smooth(k), a = (w.t - gift) * 3.2;
      b.gift = { x: mix(giftFrom.x, p.x + 54 * Math.cos(a), q), y: mix(giftFrom.y, p.y - 34 + 26 * Math.sin(a), q) - 90 * Math.sin(k * PI), a: a + PI / 2 };
      if (beatAt(1.3, w.t - gift, dt)) { w.sfx('item'); w.fx.burst(p.x, p.y - 30, 20, 160, [1.6, 1.7, .8], .6); }
      if (w.t - gift > 2.7) break;
    }
    rig.update(dt);
    if (line < lines.length && w.t >= next) { const l = lines[line++]; w.caption(...l); next = w.t + l[2] + .15; }
    b.tidy();
    yield;
  }
  gate.show = 0; b.floor = 0; rig.alpha = 0;
}

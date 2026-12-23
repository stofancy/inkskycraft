// 把纸龙的战斗状态翻成三维姿态。判定点仍由战斗骨架给出，这里只决定高度、翻滚、开合和发力。
import { clamp, angleDiff } from '../core/math';
import type { PaperBattle } from '../stages/paper-battle';
import { SEGMENTS, Spring, smooth, type ArmState, type DragonStage, type HeadState, type Joint, type PeakState, type SegState } from '../gl/dragon/rig';
import { relayLight } from './dragon-skin';

const hermite = (a: number, b: number, c: number, d: number, t: number) =>
  b + .5 * t * (c - a + t * (2 * a - 5 * b + 4 * c - d + t * (3 * (b - c) + d - a)));

/**
 * 龙身遇到石峰时的高低。盘峰时按山腰的斜面绕圈，下半圈压在山前，上半圈藏到山后，越往尾越低；
 * 平时飞过石峰，前半身从峰顶翻过去，后半身有的从山后穿出来。
 */
function heave(b: PaperBattle, x: number, y: number, z: number, s: number, t: number) {
  const { perch } = b;
  let out = z;
  for (const p of b.harbor.peaks.list) {
    if (p.brokenAt !== Infinity) continue;
    const dx = x - p.x, dy = y - p.y, d = Math.hypot(dx, dy);
    if (d > 260) continue;
    const near = smooth((250 - d) / 95);
    if (perch?.peak === p) {
      const ring = dy * 1.02 - 12 * Math.max(0, s - 1.5) + 34 + 6 * Math.sin(s - t * 1.7);
      out += (ring - out) * near;
    } else {
      const over = s < 5 || p.kind === 1;
      out += ((over ? Math.max(out, 96) : Math.min(out, dy < 20 ? -96 : out)) - out) * near;
    }
  }
  return out;
}

const peaks: PeakState[] = [];
function posePeaks(stage: DragonStage, b: PaperBattle, t: number) {
  peaks.length = 0;
  for (const p of b.harbor.peaks.list) {
    const age = t - p.brokenAt, hurt = 1 - p.hp / p.maxHp;
    peaks.push({ x: p.x, y: p.y, size: p.size, spin: p.kind * .42 - .42 + .15 * Math.sin(p.seed), damage: age >= 0 ? 1 : .05 + .95 * hurt, hot: p.held ? 1 : hurt > .4 ? .6 : .15,
      flash: Math.max(0, .6 - (t - p.hitAt) * 4), broken: Math.max(0, age), push: p.push, seed: p.seed });
  }
  stage.peaks(peaks);
}

/** 每场战斗一份，记住铰链和目光的余势。 */
class Mood {
  last = -1;
  readonly yaw = new Spring(0, 42, 9);
  readonly pitch = new Spring(1.1, 70, 11);
  readonly rise = new Spring(0, 60, 11);
  readonly jaw = new Spring(0, 260, 18);
  readonly roll = new Spring(0, 40, 8);
  readonly recoil = new Spring(0, 160, 10);
  readonly spread = new Spring(0, 60, 8);
  seen = 0;
}
const moods = new WeakMap<PaperBattle, Mood>();
const joints: Joint[] = [], segs: SegState[] = [], arms: ArmState[] = [];

export function poseDragon(stage: DragonStage, b: PaperBattle, t: number, motion: number) {
  let m = moods.get(b);
  if (!m) moods.set(b, m = new Mood());
  const dt = m.last < 0 ? 0 : clamp(t - m.last, 0, .05);
  m.last = t;
  const h = b.head, w = b.w, pts = b.spine.p, n = b.bodies.length;
  const base = Math.max(.01, h.alpha);
  const warn = b.warning ? clamp((b.age - b.wind) / b.warn, 0, 1) : 0, active = b.active, p = b.progress, move = b.move;

  // 龙身：从颈到尾越来越低，近处的一圈压过远处的一圈。行波沿身体往后传，转弯时向内侧倾。
  for (let i = 0; i <= SEGMENTS; i++) {
    const s = i / SEGMENTS * n, k = Math.min(n - 1, Math.floor(s)), v = s - k;
    const a = pts[k - 1] ?? h, q = pts[k], c = pts[k + 1], d = pts[k + 2] ?? c;
    const j = joints[i] ??= { x: 0, y: 0, z: 0, radius: 0, roll: 0 };
    j.x = hermite(a.x, q.x, c.x, d.x, v); j.y = hermite(a.y, q.y, c.y, d.y, v);
    const loose = smooth(s * .5);
    j.z = 128 - 17 * s + (26 + 24 * motion) * Math.sin(s * .92 - b.spine.beat + 1.1) * loose;
    j.z = heave(b, j.x, j.y, j.z, s, t);
    j.radius = (50 - 25 * Math.pow(s / n, 1.55)) * (1 + .02 * motion * Math.cos(s * 2.2 - t * 3));
  }
  for (let i = 0; i <= SEGMENTS; i++) {
    const a = joints[Math.max(0, i - 2)], c = joints[i], d = joints[Math.min(SEGMENTS, i + 2)];
    const bend = angleDiff(Math.atan2(c.y - a.y, c.x - a.x), Math.atan2(d.y - c.y, d.x - c.x));
    const lean = i > 1 && i < SEGMENTS - 1 ? clamp(bend * .72, -.62, .62) : 0;
    c.roll = lean + .42 * motion * Math.sin(i * .66 - b.spine.beat);
  }
  const breathing = b.breathing, inhale = breathing && breathing.sweep < 0 ? breathing.inhale : 0;
  const wind = b.breath?.feeding && b.warning || inhale > 0, charge = inhale || warn;
  for (let i = 0; i < SEGMENTS; i++) {
    const at = Math.min(n - 1, Math.floor(i / SEGMENTS * n)), e = b.bodies[at], d = e.data;
    const live = b.enabled && d.paperOpen && d.sealHp > 0 && (b.phase < 4 || d.hot);
    const hint = b.enabled && d.warning;
    const age = t - (d.tearAt ?? -100), torn = d.tearAt !== undefined && !live;
    const curl = d.curl || 0, hot = b.phase === 4 && b.enabled ? d.heat ?? 0 : 0, danger = d.danger && b.enabled ? 1 : 0;
    // 吸气时火从尾巴往头上走，喷出前一路点亮灯节。
    const draw = wind ? 1 - smooth(Math.abs(at - 9.5 + 11 * charge) * .42) : 0;
    const pulse = .5 + .5 * Math.sin(i * .5 - t * 2.4);
    const s = segs[i] ??= { open: 0, torn: 0, heat: 0, core: 0, flash: 0, burn: 0, ghost: 0, flare: 0, tint: [1, 1, 1] };
    s.open = live ? 1 : hint ? .28 + .10 * Math.sin(t * 30) : 0;
    s.torn = torn ? clamp(age / .1, 0, 1) : 0;
    s.heat = clamp(hot + danger * .8, 0, 1);
    s.core = .06 + .20 * pulse + (live ? 1.25 : 0) + hot * 1.3 + danger * .9 + relayLight(e, t) * 1.8 + draw * 1.9 + (torn ? .5 * Math.max(0, 1 - age * .8) : 0) + curl;
    s.flash = e.flash * .5;
    s.burn = curl;
    s.ghost = curl > 0 ? 0 : clamp(1 - e.alpha / base, 0, 1) * .8;
    s.flare = (live ? .8 : 0) + danger * .9 + (b.exposed ? .4 : 0) + (hint ? .3 : 0) + h.flash * .3;
    s.tint = e.tint;
  }

  // 龙首：先仰起再压下。扑咬前整颗头冲镜头抬高，落下时变小、变快，重量才看得见。
  const entry = b.releaseT;
  const roar = smooth((entry - .23) * 7) * smooth((.62 - entry) * 8);
  const lunge = move === 'bite' || move === 'cloud';
  // pitch 越大脸越正对镜头，越小越贴着飞行方向。平时半侧，威吓和喷火时整张脸压过来。
  let pitch = 1.10, rise = 0, jaw = .12 + .06 * Math.sin(t * 1.3), fire = .12;
  const perch = b.perch;
  if (b.enabled && lunge && (warn || active)) {
    // 仰起张口，扑出时压平身子，咬到的一瞬合嘴，再带着猎物往上一提。
    const q = b.pounce!, bite = q.held ? smooth(q.held * 16) : 0;
    pitch = active ? mix(1.40, .46, smooth(q.fly * 2)) + .62 * smooth((q.held - .1) * 3) : 1.10 + .30 * q.coil;
    rise = active ? 210 * (1 - smooth(q.fly * 1.15)) - 45 * bite + 95 * smooth((q.held - .15) * 2.4) : 210 * q.coil;
    jaw = active ? 1.15 * (1 - bite) + .10 * bite * Math.abs(Math.sin(q.held * 19)) : smooth(warn * 1.7);
    fire = .45 * jaw;
  } else if (b.enabled && move === 'fire' && (warn || active)) {
    pitch = active ? 1.10 : 1.10 + .28 * Math.sin(Math.PI * Math.min(1, warn * 1.08));
    rise = active ? 10 : 100 * smooth(warn * 1.4);
    jaw = active ? .92 + .10 * Math.sin(t * 27) : .18 + .55 * smooth((warn - .35) * 1.7);
    fire = active ? 1 : smooth(warn);
  } else if (perch?.state === 'hold' && breathing) {
    const blow = breathing.sweep >= 0 && breathing.sweep <= 1;
    pitch = blow ? 1.12 : 1.10 + .28 * inhale;
    rise = blow ? 20 : 90 * inhale;
    jaw = blow ? .95 + .10 * Math.sin(t * 27) : .12 + .5 * smooth((inhale - .3) * 1.6);
    fire = blow ? 1 : .12 + .88 * inhale;
  } else if (perch?.state === 'climb') {
    pitch = .86; rise = 40;
  } else if (b.enabled && move === 'claw' && (warn || active)) {
    pitch = 1.05 - .5 * b.plunge; rise = 60 * warn - 40 * b.plunge; jaw = .35 * b.plunge;
  }
  if (roar) { pitch = 1.1; jaw = Math.max(jaw, roar); fire = Math.max(fire, roar * .8); }
  if (b.exposed) { jaw = Math.max(jaw, .55 + .12 * Math.sin(t * 9)); pitch = 1.15; }
  if (b.tether?.stagger || perch?.state === 'fall') { pitch = 1.3 + .12 * Math.sin(t * 7); jaw = .9; fire = .3; }
  const curl = h.data.curl || 0;
  if (curl > 0) { jaw = Math.max(jaw, .6); fire = 1; }
  // 目光跟着玩家，出招时锁死在招式方向上。
  const pl = w.player, aim = Math.atan2(pl.y - h.y, pl.x - h.x) - Math.PI / 2;
  const locked = roar > 0 || lunge && (warn > .3 || active) || move === 'fire' && (warn > 0 || active) || !!perch || !b.enabled;
  const yaw = m.yaw.to(locked ? 0 : clamp(angleDiff(h.angle, aim), -.62, .62), dt);
  if (h.flash > m.seen + .2) m.recoil.v += (h.hitDirX || (Math.random() - .5)) * 1.7;
  m.seen = h.flash;
  const kick = m.recoil.to(0, dt), turn = angleDiff(h.angle, b.bodies[0].angle);
  const breathe = Math.sin(t * 2.1) * motion;
  const head: HeadState = {
    x: h.x + h.hitDirX * h.hitShake * .6, y: h.y, z: 186 + m.rise.to(rise * motion, dt) + 8 * breathe,
    angle: h.angle, yaw: yaw + kick * .35, pitch: m.pitch.to(pitch, dt) + .035 * breathe,
    roll: m.roll.to(clamp(-turn * .62, -.72, .72), dt) + kick * .5 + .05 * Math.sin(t * 1.7) * motion,
    size: 1.16, jaw: clamp(m.jaw.to(jaw, dt), 0, 1.15), fire,
    eyes: (.35 + .15 * Math.sin(t * 6.6) + .8 * fire + (b.warning ? .5 : 0) + relayLight(h, t) * 1.5) * smooth((entry - .125) * 32),
    flare: clamp(fire * .8 + (b.exposed ? .9 : 0) + warn * .5 + roar, 0, 1.4),
    flash: h.flash * .42, burn: curl, ghost: 0, tint: h.tint,
  };

  // 四爪。扑击时先举到镜头前，再砸下去：同一只爪从大变小，落地那一下最实。
  b.claws.forEach(({ part: c, side, fallen }, i) => {
    const s = arms[i] ??= { sx: 0, sy: 0, sz: 0, wx: 0, wy: 0, wz: 0, side: 1, size: 1, angle: 0, pitch: 0, grip: 0, spread: 0, heat: 0, flash: 0, burn: 0, ghost: 0, visible: true, tint: [1, 1, 1] };
    const parent = c.parent, wrist = c.local(0, -31);
    const strike = b.enabled && move === 'claw' && b.claw === c && !!parent;
    const tow = b.harbor.chain?.claw === c && b.harbor.chain.cut === Infinity;
    const home = joints[i < 2 ? 1 : 11];
    const back = b.reboundAt ? smooth((t - b.reboundAt) / .52) : 0;
    const load = strike ? smooth(b.age / b.wind) * (1 - back) : 0, slam = strike ? b.plunge : 0;
    const grab = strike && b.landedAt ? smooth((t - b.landedAt + .05) / .16) * (1 - back) : 0;
    s.visible = c.alpha > .02 && !c.dead;
    s.side = side; s.size = c.scaleX * (.80 + (strike ? .34 * load : 0)); s.angle = c.angle;
    s.wx = wrist.x; s.wy = wrist.y;
    if (parent) {
      const shoulder = parent.local(side * 19, i < 2 ? 4 : 0);
      s.sx = shoulder.x; s.sy = shoulder.y; s.sz = home.z - 8;
    } else { s.sx = wrist.x - side * 34; s.sy = wrist.y - 44; s.sz = 60; }
    s.wz = home.z - 34 + 34 * Math.sin(b.spine.beat - (i < 2 ? 1 : 7) * .92 + side * 1.2 + 1.2) * motion + (tow ? 60 : 0);
    if (strike) s.wz += (330 * motion * load * (1 - slam) ** 1.4 + (205 - s.wz) * slam);
    // 扑咬时两只前爪向前张开，咬住后往回抱。
    const reach = i < 2 && b.pounce ? (b.pounce.coil * -.35 + 1.35 * smooth(b.pounce.fly * 1.6)) * (1 - smooth(b.pounce.held * 5)) : 0;
    if (reach && !tow) {
      s.wx += (-Math.sin(h.angle) * 78 + side * Math.cos(h.angle) * 26) * reach; s.wy += (Math.cos(h.angle) * 78 + side * Math.sin(h.angle) * 26) * reach; s.wz += 62 * Math.max(0, reach);
    }
    s.pitch = strike ? mix(-.15, .34 * load * (1 - slam) - .30 * grab, load) : -.22 + .12 * Math.sin(t * 2.2 + i);
    s.grip = grab ? .95 : strike ? .05 : tow ? 1 : .34 + .10 * Math.sin(t * 1.9 + i * 1.7);
    s.spread = strike ? load * (1 - grab) : Math.max(0, reach);
    s.heat = strike ? .3 + 1.5 * load : tow ? 1 : 0;
    s.flash = c.flash * .5; s.burn = parent?.data.curl || 0; s.tint = c.tint;
    s.ghost = fallen === Infinity ? clamp(1 - c.alpha * (parent?.alpha ?? 1) / base, 0, 1) * .8 : 1 - c.alpha;
  });

  const T = b.tail, sweep = move === 'tail' && b.enabled && (b.warning || active);
  const spread = m.spread.to(sweep ? 1 : b.exposed ? .5 : .25, dt);
  stage.pose(dt, t, head, joints, segs, arms, {
    spread, lag: clamp(T.offRot, -.9, .9), burn: T.data.curl || 0, flash: T.flash * .5, tint: T.tint,
    heat: sweep ? .5 + warn : .1, ghost: clamp(1 - T.alpha / base, 0, 1) * .8,
  });
  posePeaks(stage, b, t);
  return { x: h.x, y: h.y };
}
const mix = (a: number, b: number, k: number) => a + (b - a) * k;

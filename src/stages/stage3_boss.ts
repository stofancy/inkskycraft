// 第三幕 · 鲲鹏。双眼决定吸口，双鳍决定风力，首破的一印一直随玩家飞到天城。
import type { Co, G, Laser } from '../game/api';
import type { Enemy, EnemyDef } from '../game/enemy';
import { clamp, Ease, extractLoops, lerp, pointInPoly } from '../core/math';
import { PI } from './stage3_enemies';
import { FIN_WAVE, stormSupport, strikePart } from './stage3_storm';
import { activate, cast, chooseSign, enemyTurn, heldSign, mark, Node, sign, unpinWing } from './stage3_seals';
import { dive, takeFlight } from './stage3_metamorph';

const Eye: EnemyDef = { sprite: 'b_kun_eye', hp: 355, weakScale: 3.8, score: 2500, noCollide: true, drops: 'ink' };
const Fin: EnemyDef = {
  sprite: 'b_kun_fin', hp: 935, score: 3000, noCollide: true, drops: 'ink',
  deform: { sway: 5, breath: .016, speed: 2.1, weight: [.15, 1] },
};
const Wing: EnemyDef = {
  sprite: 'b_peng_wing', hp: 945, armor: .8, score: 5000, noCollide: true, drops: 'ink',
  deform: { sway: 6, breath: .02, speed: 2.6, weight: [.15, 1] },
};

function pair(g: G, body: Enemy, def: EnemyDef, socket: string, color: string, label: string, phase: string) {
  const parts: Enemy[] = [];
  const part: EnemyDef = {
    ...def,
    onDeath(n) {
      unpinWing(g,n);
      n.data.gazeBeam?.kill();
      g.fx.shockwave(n.x, n.y, 315, 9, .55);
      g.clearBullets();
      if (parts.every(p => p.dead)) body.hp = 0;
      else body.hp = Math.max(0, body.hp - body.maxHp * (phase === 'wing' ? .29 : .36));
    },
  };
  for (const mirror of [false, true]) {
    const n = mark(g.attach(body, part, socket, { mirror }), color, label, phase);
    n.data.armorBroken = body.data.armorBroken;
    parts.push(n);
  }
  return parts;
}

function raise(g: G, parts: Enemy[], angle: number, sec: number) {
  for (const n of parts) if (!n.dead) g.fork(n.tween('offRot', n.mirror ? -angle : angle, sec));
}

// 每只眼负责一边。先看见瞳孔收紧，再有吸力和光柱，破眼可即时打断光柱。
function* gaze(g: G, body: Enemy): Co {
  const eyes = pair(g, body, Eye, 'eyeL', 'red', '断眼停光', 'eye');
  body.invulnerable = false;
  const aim = '火羽打亮眼，出光前横移';
  body.data.weakLabel = aim;
  for (const n of eyes) {
    n.tint = [.62, .81, .94];
    // 眼甲的收益在截断光柱。大圈可以磨损两侧，精准落笔才抵消这一道光。
    n.data.sealScale = (loops: number[][]) => {
      const both = eyes.some(e => e !== n && !e.dead && loops.some(poly => pointInPoly(e.x, e.y, poly)));
      if (n.data.gazeBeam && !both) {
        n.data.gazeBeam.kill();
        n.data.cutBeam = n.data.gazeBeam;
        return .45;
      }
      return .16;
    };
  }
  yield* g.phase(body, { hp: 1540, time: 27, name: '北冥开眼' }, function* () {
    // 正面打进睁开的眼甲，留出侧身错开光柱的余量。偏在中路的锁雷仍会磨损眼甲。
    body.shotWindows = eyes;
    body.data.cue = 'whaleGaze';
    g.fork((function* (): Co {
      try {
        for (;;) {
          for (const n of eyes) if (!n.dead) {
            // 贴脸时眼睑合拢。拉开距离正对瞳孔、或一笔截光，才能露出眼底。
            const close = g.player.y < n.y + 325 && !n.data.stunned;
            const aimed = n.data.aimed = !close && Math.abs(g.player.x - n.x) < 76;
            n.data.shotArmor = n.data.stunned ? 1.4
              : n.data.gazeBeam ? (aimed ? 1.58 : .33)
              : (aimed ? .56 : .16);
            if (n.data.gazeBeam && !n.data.cutBeam) {
              n.scaleY += ((close ? .56 : 1.12) - n.scaleY) * Math.min(1, 14 * g.dt);
              body.data.weakLabel = close ? '后退开眼，或圈亮眼截光' : '单圈亮眼截光，或横移';
            }
          }
          yield;
        }
      } finally {
        body.shotWindows = body.data.cue = undefined;
        for (const n of eyes) n.data.gazeBeam = n.data.cutBeam = undefined;
      }
    })());
    for (let i = 0; ; i++) {
      const eye = eyes[i % 2];
      if (eye.dead) {
        yield* g.wait(.75);
        continue;
      }
      body.data.weakLabel = aim;
      eye.data.charging = true;
      eye.data.dodgeAt = Infinity;
      eye.glow = 3;
      eye.tint = [1.18, 1.4, 1.34];
      const d = eye.mirror ? 1 : -1;
      const other = eyes[1 - i % 2];
      const alone = other.dead;
      // 独眼改从中路探头，向外吐珠，空出内侧回追的航道。
      // 先翻身，迎敌的一侧眼睑才张开。光束存续期间保持这一姿势。
      eye.scaleY = .3;
      g.fork(eye.tween('scaleY', 1.12, .62, 'inOutQuad'));
      g.fork(body.tween('angle', d * (alone ? .11 : -.16), .62));
      yield* body.moveTo(450 + d * (alone ? -48 : 55), alone ? 225 : 186, .66, 'inOutSine');
      if (eye.dead) continue;
      const warn = 1.2 * g.difficulty.warn;
      // 激光在生成帧已经推进一步，横移箭头与实际光柱使用同一只时钟。
      eye.data.dodgeAt = g.t + warn - g.dt - .52;
      g.fx.charge(eye.x, eye.y, 88, warn, [.25, 1.55, 2]);
      g.journal?.event(eye.mirror ? '右眼聚光' : '左眼聚光');
      const beam = g.laser(eye.x, eye.y, PI / 2, { warn: 1.2, duration: .55, width: 24, color: 'cyan', follow: eye });
      body.data.weakLabel = '单圈亮眼截光，或横移';
      g.force({ x: eye.x, y: 745, radius: 520, strength: 83, duration: 1.2, mode: 'attract', source:beam });
      eye.data.gazeBeam = beam;
      yield* g.until(() => eye.dead || eye.data.cutBeam === beam, warn);
      eye.data.gazeBeam = undefined;
      body.data.weakLabel = aim;
      if (!eye.dead && eye.data.cutBeam === beam) {
        eye.data.cutBeam = undefined;
        g.fx.clearCharges();
        g.sfx('counter_success');
        g.fx.shockwave(eye.x, eye.y, 147, 6, .36);
        body.data.weakLabel = '光柱已断 · 追亮眼';
        g.journal?.event('圈眼截光');
        eye.data.dodgeAt = Infinity;
        eye.data.stunned = true;
        g.fork(eye.tween('scaleY', 1.18, .17, 'outBack'));
        g.fork(body.tween('angle', d * .06, .4, 'outBack'));
        g.fork(body.moveBy(-d * 36, -49, .38, 'outCubic'));
        yield* g.until(() => eye.dead, .72);
        eye.data.stunned = false;
        eye.scaleY = 1;
        eye.data.charging = false;
        eye.glow = 1;
        eye.tint = [.62, .81, .94];
        yield* g.wait(.48);
        continue;
      }
      if (!eye.dead) {
        g.journal?.event('出招 · 鲲眼光柱');
        // 一眼竖扫，另一眼在吸力结束后记住机位，吐出一枚先停后快的金环。
        // 拆掉任一只眼就永久解开夹击。贴身时不从暗处出弹。
        if (!other.dead && g.player.flight && g.player.y > other.y + 240) {
          g.shoot(other.x, other.y, g.aim(other.x,other.y), 335,
            { shape: 'ring', color: 'gold', size: 23, delay: .23, accel: 105, maxSpeed: 510 });
        }
        g.fan(eye.x, eye.y, PI / 2 + d * (alone ? -.48 : .31), 7, .37, 174, { color: 'cyan', shape: 'rice' });
        eye.data.charging = false;
        eye.glow = 1;
        eye.tint = [.62, .81, .94];
        yield* g.wait(.6);
        g.fork(eye.tween('scaleY', 1, .23));
        g.fork(body.moveTo(450, 129, .56, 'inOutSine'));
        g.fork(body.tween('angle', 0, .51));
      }
      yield* g.wait(.84 / g.difficulty.aggression);
    }
  });
  body.data.mouthSide = eyes[0].dead === eyes[1].dead ? 0 : eyes[0].dead ? 1 : -1;
  for (const n of eyes) if (!n.dead) g.remove(n);
  // 收眼、沉肩再抬头。让破眼那一轮泼墨随沉肩收势，避免余伤瞬间抹掉两鳍。
  const turn = Math.max(.58, g.player.bombT);
  g.fork(body.tween('angle', 0, turn));
  yield* body.moveTo(450, 142, turn * .55);
  yield* body.moveTo(450, 177, turn * .45, 'inOutQuad');
}

// 预警直接跟随炮口发出的射线，打断、破翼或转阶段时同步撤下。
function* wingWarning(g: G, body: Enemy, beams: Laser[], charge: number): Co {
  body.data.cue = 'wingSalvo';
  const salvo = body.data.salvo = { beams, elapsed: 0, charge };
  try {
    // 光束在发出当帧就累计一次 dt，执笔慢放也需与它同帧结束预警。
    while ((salvo.elapsed += g.dt) < charge && beams.some(b => !b.dead)) yield;
  } finally {
    body.data.cue = body.data.salvo = undefined;
  }
}

// 两侧同时起势。金环沿用机位选边，落雷打断一侧；可以提前圈住另一侧，让它也哑火。
function* opening(g: G, body: Enemy, parts: Enemy[], kind: '鳍' | '翼'): Co {
  const wing = kind === '翼', start = g.t;
  const warn = g.rescued ? 2.05 : 1.48;
  const charge = warn * g.difficulty.warn;
  const firstWave = .8 * g.difficulty.warn;
  body.data.weakLabel = wing ? '圈翼或射断，避开红线' : '圈鳍或射断，中路避浪';
  const attacks = parts.map(n => {
    n.glow = 2.4;
    const beams = wing ? ['gun1', 'gun3'].map(anchor => {
      const p = n.anchor(anchor);
      return g.laser(p.x, p.y, PI / 2, { warn, duration: .42, width: 13, color: 'red', follow: n, anchor });
    }) : [];
    if (!wing) g.fx.charge(n.x, n.y, 78, firstWave, [.28, 1.45, 2]);
    return { n, beams, stopped: false };
  });
  if (wing) g.fork(wingWarning(g, body, attacks.flatMap(a => a.beams), charge));
  raise(g, parts, wing ? .17 : .25, .57);
  function stop(part: Enemy) {
    const a = attacks.find(a => a.n === part);
    if (!a || a.stopped) return;
    a.stopped = true;
    g.journal?.event('截住' + (part.mirror ? '右' : '左') + kind);
    for (const beam of a.beams) beam.kill();
    part.glow = 1;
    g.fork(part.tween('offRot', part.mirror ? .19 : -.19, Math.max(.26, start + .58 - g.t)));
    g.fx.shockwave(part.x, part.y, 215, 7, .45);
    g.sfx('counter_success');
    body.data.weakLabel = (part.mirror ? '右' : '左') + kind + '已打断';
  }
  g.fork(stormSupport(g, parts, wing ? '鹏翼' : '鱼鳍', stop));
  let wake = false;
  while (g.t - start < charge + (wing ? .46 : 0)) {
    for (const { n, stopped } of attacks) {
      if (!stopped && !n.dead && n.data.lastSealedAt >= start) stop(n);
    }
    // 两股先行的小浪把中路让出来。援雷落下会清掉小浪，未被拦下的鳍才拍第二轮。
    if (!wing && !wake && g.t - start >= firstWave) {
      wake = true;
      for (const { n, stopped } of attacks) if (!stopped && !n.dead) {
        g.fan(n.x, n.y, PI / 2, 5, .53, 176, { shape: 'petal', color: 'cyan' });
        g.fx.charge(n.x, n.y, 94, charge - (g.t - start), [.28, 1.45, 2]);
      }
    }
    yield;
  }
  const striking = attacks.filter(a => !a.stopped && !a.n.dead);
  if (striking.length) g.sfx(wing ? 'boss:wingbeat' : 'boss:surf', {
    pan: striking.length === 2 ? 0 : striking[0].n.mirror ? .48 : -.48,
  });
  for (const { n, beams } of striking) {
    n.glow = 1;
    const d = n.mirror ? 1 : -1;
    g.fork(n.tween('offRot', d * .2, .23, 'inQuad'));
    g.fx.impulse?.(0, 5);
    // 尾羽沿预告的两条红线落下。站在两线之间或中路的玩家，直到屏底仍有空隙。
    if (wing) {
      for (const beam of beams) g.fan(beam.x, beam.y, PI / 2, 4, .14, 222, { shape: 'petal', color: 'amber' });
    } else g.fan(n.x, n.y, PI / 2, 8, .54, 222, { shape: 'petal', color: 'cyan' });
  }
  yield* g.wait(.28);
  raise(g, parts, 0, .38);
  yield* g.wait(.4);
}

// 只在抬鳍时读一次高度，浪尖穿过当时高度的中线，始终留出鳍下的通道。
// 过弦的切线比弦方向少半个圆心角。挪动整排浪尖，避免额外补一弹把间隙挤死。
function crest(g: G, n: Enemy) {
  const { speed, turn, angle, spread, count } = FIN_WAVE;
  const rays = Math.round(count * g.difficulty.count);
  const step = spread / (rays - 1);
  let first = angle - spread / 2, lead = -1;
  if (g.difficulty.intelligence) {
    const dx = Math.abs(n.x - 450), dy = Math.max(310, g.player.y - n.y);
    const tangent = Math.atan2(dx, dy) - Math.asin(Math.hypot(dx, dy) * turn / (2 * speed));
    lead = clamp(Math.round((tangent - first) / step), 0, rays - 1);
    first = clamp(tangent - lead * step, .09, .19);
  }
  return { angles: Array.from({ length: rays }, (_, i) => first + i * step), lead };
}

function* fins(g: G, body: Enemy): Co {
  const fins = pair(g, body, Fin, 'finL', 'blue', '引雷卸鳍', 'fin');
  yield* g.phase(body, { hp: 1300, time: 26, name: '双鳍掀潮' }, function* () {
    // 中路可以避浪，移到鳍下才能正面打进鳍甲。援雷、引雷和圈封不受鳍甲影响。
    g.fork((function* (): Co {
      body.data.weakLabel = '圈鳍截浪，飞到鳍下强攻';
      for (;;) {
        for (const n of fins) if (!n.dead) {
          const aligned = Math.abs(g.player.x - n.x) < 105;
          const armor = n.data.exposed ? 2.2 : aligned ? (n.data.cue ? 1.25 : .73) : .43;
          if (n.data.shotArmor === armor) continue;
          n.data.shotArmor = armor;
          n.tint = armor >= 1 ? [1.26, 1.34, 1.16] : [.64, .8, .94];
        }
        yield;
      }
    })());
    yield* opening(g, body, fins, '鳍');
    body.data.weakLabel = '鳍下强攻，或引雷';
    for (let i = 0; ; i++) {
      const n = fins[i % 2];
      if (n.dead) {
        yield* g.wait(.6);
        continue;
      }
      // 双鳍齐拍时中路避浪，单鳍翻起时浪尖转向河心，鳍下留给玩家引雷。
      const d = n.mirror ? 1 : -1;
      // 鲲身先倾向出力侧，随后锁住肩轴。中路弧浪和引雷柱都从这一个姿势取位。
      const solo = fins[1 - i % 2].dead;
      // 断鳍后从对岸翻身，健鳍探到河心，浪尖改由近处卷回。
      g.fork(body.tween('angle', d * (solo ? -.17 : .105), .4));
      yield* body.moveTo(450 + d * (solo ? -109 : 38), solo ? 218 : 153, .46, 'inOutSine');
      if (n.dead) continue;
      const start = g.t;
      n.glow = 2.4;
      body.data.weakLabel = '圈亮鳍截浪，或去鳍下引雷';
      n.data.cue = 'finWave';
      const wave = n.data.wave = { start, side: d, ...crest(g, n) };
      // 收笔这一帧就收起浪线并回弹，不能继续招呼玩家再圈一次。
      const stopped = () => n.data.lastSealedAt >= start;
      try {
        for (const motion of [n.tween('offRot', -d * .25, .65), n.tween('offRot', d * .16, .25, 'inQuad')]) {
          for (const step of motion) {
            yield step;
            if (stopped()) break;
          }
          if (stopped()) break;
        }
      } finally {
        n.data.cue = n.data.wave = undefined;
        body.data.weakLabel = '鳍下强攻，或引雷';
      }
      if (n.dead) continue;
      if (!stopped()) {
        g.fx.impulse?.(0, 5);
        g.journal?.event('出招 · 翻鳍');
        g.sfx('boss:surf', { pan: d * .48 });
      }
      for (let j = 0; j < (solo ? 3 : 2) && !n.dead && !stopped(); j++) {
        g.fan(n.x, n.y, PI / 2 + d * (solo ? .94 - .21 * j : .7), 6, solo ? .54 : .83, 165 + 25 * j, { shape: 'petal', color: 'cyan' });
        yield* g.wait(.22);
      }
      if (n.dead) continue;
      const cut = stopped();
      if (cut) {
        g.sfx('counter_success');
        g.fx.shockwave(n.x, n.y, 190, 7, .42);
        body.data.weakLabel = '浪已截，引雷震裂鳍甲';
        g.journal?.event('圈鳍截浪');
        yield* n.tween('offRot', d * .47, .34, 'outBack');
      } else {
        const { speed, turn } = FIN_WAVE;
        for (const [i, angle] of wave.angles.entries()) {
          g.shoot(n.x, n.y, PI / 2 + d * angle, speed, {
            shape: 'crystal', size: 16, color: i === wave.lead ? 'white' : 'cyan',
            angVel: d * turn * g.difficulty.speed,
          });
        }
        yield* g.wait(.22);
      }
      if (n.dead) continue;
      n.glow = 1;
      yield* n.tween('offRot', 0, .35);
      if (!n.dead) {
        const hit = yield* strikePart(g, n);
        // 圈停浪尖才有墨迹导雷，引雷时新画的圈不能追认上一次截浪。
        if (cut && hit && !n.dead) {
          g.journal?.event('截浪引雷');
          g.fx.shockwave(n.x, n.y, 238, 6, .48);
          g.damage(n, n.maxHp * .24, n.x, n.y, true, 'ink', 'mechanism');
        }
        if (hit && !n.dead) {
          g.fork(n.tween('offRot', d * .58, .34, 'outBack'));
          n.data.exposed = true;
          body.data.weakLabel = '雷卸鳍甲，追打亮鳍';
          n.glow = 2.3;
          yield* g.until(() => n.dead, .85);
        }
        g.fork(body.tween('angle', 0, .43));
        yield* body.moveTo(450, 177, .48, 'inOutSine');
        n.data.exposed = false;
        n.glow = 1;
        if (hit && !n.dead) g.fork(n.tween('offRot', 0, .31));
      }
      yield* g.wait(.3 / g.difficulty.aggression);
    }
  });
  body.data.finBreaks = fins.filter(n => n.dead).length;
  for (const n of fins) if (!n.dead) g.remove(n);
  g.fork(body.tween('angle', 0, .38));
  yield* body.moveTo(450, 177, .42);
}

// 吸口跟随玩家一次，抬头时锁死。第一次没走脱，下一口仍有机会逆风破招。
function* swallow(g: G, body: Enemy, ally?: Enemy): Co {
  const fins = body.data.finBreaks ?? 0;
  const side = body.data.mouthSide ?? 0;
  for (let i = 0; ; i++) {
    body.data.shotArmor = .58;
    yield* enemyTurn(g, body, ally, i, 290);
    const x = Math.max(126, Math.min(774, g.player.x));
    const flight = g.player.flight;
    body.data.weakLabel = '逆风横移，挣脱红线';
    const warn = 1.55 * g.difficulty.warn;
    const beam = g.laser(x, 455, PI / 2, { warn: 1.55, duration: .42, width: 46, color: 'red' });
    try {
      g.fx.charge(x, 455, 110, warn, [1.9, .54, .21]);
      g.sfx('boss:inhale', { pan: (x - 450) / 630 });
      if (!body.data.suppressed) {
        const power = (132 - fins * 34) * (body.data.escaped ? .45 : 1);
        g.force({ x, y: 680, radius: 810, strength: power, duration: warn, mode: 'attract' });
      }
      const tilt = side * .16;
      const jaw = body.info.anchors.mouth[1];
      // 先向后仰，最后三成时间合到红线上。口、吸力、伤害都只认锁定时的列。
      const start = g.t - g.dt, fromX = body.x, fromY = body.y;
      body.data.shotArmor = 1;
      for (;;) {
        const u = Math.min(1, (g.t - start) / warn);
        const reach = Ease.inOutSine(Math.min(1, u / .8));
        body.data.gulp = Ease.outQuad(u);
        body.angle = tilt * reach;
        body.x = lerp(fromX, x + jaw * Math.sin(tilt), reach);
        body.y = lerp(fromY, 455 - jaw * Math.cos(tilt), u ** 4) - 69 * Math.sin(PI * u);
        if (u === 1) break;
        yield;
      }
      g.journal?.event('出招 · 吞天');
      g.sfx('boss:jaws', { pan: (x - 450) / 530 });
      if (flight > 0 && g.player.flight === flight && Math.abs(g.player.x - x) > 115) {
        body.data.escaped = true;
        beam.kill();
        body.data.shotArmor = 1.85;
        body.data.weakLabel = '吸口反噬，追打鲸口';
        g.journal?.event('挣脱吸口');
        g.sfx('counter_success');
        g.fx.shockwave(x, 455, 275, 9, .55);
        g.damage(body, body.maxHp * .22, x, 455, false, 'ink', 'mechanism');
        g.clearBullets();
        yield* body.moveBy(0, 44, .34, 'outBack');
        yield* g.wait(.37);
      } else {
        body.data.weakLabel = '再躲一次';
        g.fan(x, 455, PI / 2, 9, 1.64, 158, { color: 'amber', shape: 'crystal' });
        // 光柱锁在旧机位，连余辉散尽之前鲸口也留在同一落点。
        yield* g.until(() => beam.dead);
      }
      const close = g.t;
      g.fork(body.tween('angle', 0, .54));
      for (const step of body.moveTo(450, 139, .61, 'inOutSine')) {
        body.data.gulp = Math.max(0, 1 - (g.t - close) / .34);
        yield step;
      }
    } finally {
      body.data.gulp = body.data.shotArmor = undefined;
      beam.kill();
    }
    yield* g.wait(.66 / g.difficulty.aggression);
  }
}

export const Kun: EnemyDef = {
  sprite: 'b_kun_body', hp: 1, armor: .85, score: 60000, noCollide: true, hits: [[0, 288, 65]],
  boss: { name: '衡天 · 鲲', phases: 4, music: 'kun' },
  *ai(e, g) {
    const start = e.data.startPhase ?? 1;
    e.invulnerable = true;
    yield* e.moveTo(450, 150, 1.72);
    if (start <= 1) yield* gaze(g, e);
    // 部件露出时让子弹穿过背后的鲸身，避免光束和追踪弹被无敌外壳吸走。
    e.invulnerable = e.data.decorative = true;
    if (start <= 2) yield* fins(g, e);
    if (start <= 3) yield* chooseSign(g, e);
    const ally = heldSign(g);
    activate(g, e, ally);
    e.invulnerable = e.data.decorative = false;
    e.data.weakWeapon = 'blue';
    e.data.bodyPhase = 'mouth';
    e.data.weakLabel = '守住空隙，击破吸口';
    yield* g.phase(e, { hp: 1010, time: 25, name: '吞天' }, () => swallow(g, e, ally));

    yield* dive(g, e, Fin);
  },
};

/** 一笔是否圈住给定点。与实战圈封共用闭环提取。 */
export function strokeEncloses(pts: readonly number[], px: number, py: number): boolean {
  return extractLoops(pts, 1500, 120).some(poly => pointInPoly(px, py, poly));
}

// 一侧失去升力，肩轴先掉下去，另一翼再上扬。只有这段失衡能正面追打胸甲。
function* bank(g: G, body: Enemy, w: Enemy, other: Enemy): Co {
  const d = w.mirror ? 1 : -1;
  body.data.shotArmor = 1.65;
  body.glow = 1.9;
  if (!w.dead) {
    g.fork(w.tween('offRot', d * .51, .31, 'outQuad'));
    if (w.data.pin) {
      // 印与翼同绕肩轴，不能随身子下坠就滑出翼面。
      const pin: Enemy = w.data.pin;
      g.fork(pin.tween('offY', w.offY + 74, .31, 'outQuad'));
      g.fork(pin.tween('offX', w.offX + d * 132, .31, 'outQuad'));
    }
  }
  raise(g, [other], .3, .55);
  g.fork(body.tween('angle', d * .23, .4, 'outBack'));
  yield* body.moveTo(450 + d * 56, 398, .4, 'outCubic');
  yield* g.wait(.56);
  unpinWing(g, w);
  body.data.shotArmor = .62;
  body.glow = 1;
}

// 鹏翼扇出的风把人推向中路。风刃与印诀错拍，折翼后对应一拍变为进攻窗口。
function* wingbeat(g: G, body: Enemy, wings: Enemy[], ally?: Enemy): Co {
  body.data.weakWeapon = 'red';
  body.invulnerable = false;
  body.data.shotArmor = .62;
  for (const w of wings) w.data.shotArmor = .54;
  yield* opening(g, body, wings, '翼');
  body.data.weakLabel = '断翼，打开一侧风路';
  // 鲲先用一印，化鹏后先使另一印。
  yield* enemyTurn(g, body, ally, 1, 174);
  for (let k = 0; ; k++) {
    const w = wings[k % 2], other = wings[1 - k % 2];
    const d = w.mirror ? 1 : -1;
    const side = d < 0 ? '左翼' : '右翼';
    if (w.dead || w.data.pin) {
      body.data.weakLabel = side + (w.dead ? '已断，追打胸甲' : '被封，追打胸甲');
      yield* bank(g, body, w, other);
    } else {
      // 提肩时先折另一翼。两道红线在振翅前锁定，追着亮翼画圈可卸掉这阵风。
      const start = g.t;
      const stopped = () => w.dead || w.data.lastSealedAt >= start;
      const sweep = other.dead || k % 4 >= 2;
      body.data.weakLabel = side + (sweep ? '掠过中路，圈翼截击' : '蓄风，圈翼截击');
      w.data.shotArmor = 1.57;
      w.tint = [1.42, 1.14, .86];
      w.glow = 2.25;
      // 第二轮起收翼掠过中路，羽根压低、风向朝外。另一翼已断就只能用这一式。
      g.fork(body.tween('angle', d * (sweep ? .24 : -.13), .61));
      raise(g, [w], sweep ? .64 : .34, .62);
      raise(g, [other], -.29, .52);
      yield* body.moveTo(450 + d * (sweep ? -128 : 54), sweep ? 382 : 295, .68, 'inOutSine');
      if (!stopped()) {
        const beams = ['gun1', 'gun3'].map(at => {
          const p = w.anchor(at);
          return g.laser(p.x, p.y, PI / 2, { warn: 1.12, duration: .38, width: 14, color: 'red', follow: w, anchor: at });
        });
        const warn = 1.12 * g.difficulty.warn;
        g.fork(wingWarning(g, body, beams, warn));
        if (!body.data.suppressed) {
          g.force({ x: w.x, y: 745, radius: 425, mode: 'wind', vx: sweep ? d : -d,
            strength: 87, duration: warn, source: beams[0] });
        }
        yield* g.until(stopped, warn + .44);
        for (const beam of beams) beam.kill();
      }
      if (stopped()) {
        body.data.weakLabel = side + (w.dead ? '已断，追打胸甲' : '被压住，追打胸甲');
        if (!w.dead) {
          g.journal?.event('圈翼截风');
          g.sfx('counter_success');
          g.fx.shockwave(w.x, w.y, 175, 6, .4);
          g.damage(w, w.maxHp * .11, w.x, w.y, true, 'ink', 'mechanism');
        }
        yield* bank(g, body, w, other);
      } else {
        // 收拢的翼尖向下抽，长羽在下拍触底才飞出，身体借力升高。
        g.fork(body.tween('angle', d * .085, .25));
        g.fork(body.moveBy(d * (sweep ? 125 : -58), sweep ? -110 : -45, .26, 'inQuad'));
        yield* w.tween('offRot', d * .39, .27, 'inQuad');
        if (!w.dead) {
          w.syncToParent();
          const p = w.anchor('gun2');
          g.journal?.event(sweep ? '出招 · 掠空' : '出招 · 振翼');
          g.sfx('boss:wingbeat', { pan: d * .57 });
          g.fan(p.x, p.y, PI / 2 + d * (sweep ? -.45 : .36), 8, .95, 171,
            { shape: 'petal', color: 'amber', angVel: sweep ? d * .2 : 0 });
          g.fx.impulse?.(0, 5);
        }
      }
      w.data.shotArmor = .54;
      w.tint = [1, 1, 1];
      w.glow = 1;
    }
    raise(g, wings, 0, .48);
    g.fork(body.tween('angle', 0, .48));
    yield* body.moveTo(450, 303, .5);
    yield* enemyTurn(g, body, ally, k, 174);
    yield* g.wait(.83 / g.difficulty.aggression);
  }
}

function* arrayPressure(g: G, node: Enemy, wing?: Enemy): Co {
  const side = Math.sign(node.offX);
  let retreated = false;
  for (;;) {
    const interval = 1.42 / g.difficulty.aggression;
    const warn = .74 * g.difficulty.warn;
    const ready = wing && !wing.dead;
    if (ready) raise(g, [wing], .19, interval - warn - .04);
    yield* g.until(() => node.dead, ready ? interval - warn : interval);
    if (node.dead) return;
    if (wing && !wing.dead) {
      const p = wing.anchor('gun2');
      // 先锁旧机位。难度只增减两侧的陪射，瞄准的那一发始终打向预警线。
      const aim = g.aim(p.x, p.y);
      node.data.wingAim = { ...p, aim, start: g.t, warn };
      try {
        g.fx.charge(p.x, p.y, 42, warn, [1.5, .78, .26]);
        yield* g.until(() => node.dead, warn);
        if (node.dead) return;
        raise(g, [wing], -.24, .28);
        const pairs = Math.round(2 * g.difficulty.count);
        for (let i = -pairs; i <= pairs; i++) {
          g.shoot(p.x, p.y, aim + i * .5 / pairs, 142, { shape: 'rice', color: 'amber' });
        }
      } finally {
        node.data.wingAim = undefined;
      }
    }
    yield* cast(g, node);
    if (node.dead) return;
    // 边阵眼第一轮回击后向中阵靠拢，已开过的锁不再合上。友印保住的阵眼不会后撤。
    if (side && !retreated && !node.invulnerable) {
      retreated = true;
      if (node.parent) node.parent.data.weakLabel = '阵眼移位，追着打';
      g.fork(node.tween('offY', 192, .75, 'inOutSine'));
      yield* node.tween('offX', side * 116, .75, 'inOutSine');
      if (node.dead) return;
      node.glow = 3.2;
      node.data.shotArmor = 1.4;
      g.fx.shockwave(node.x, node.y, 112, 4, .31);
    }
  }
}

// 入圈即开锁。上一枚破解时战机已经在圈里，也要挪一步或重新画圈。
function* unlockEye(g: G, n: Enemy): Co {
  const { x, y } = g.player;
  const pending = g.brush.active ? g.brush.pts : undefined;
  let seen = g.brush.released;
  for (;;) {
    const p = g.player, stroke = g.brush.released;
    const fresh = stroke !== seen && stroke !== pending;
    seen = stroke;
    n.data.inRing = p.alive && Math.hypot(p.x - n.x, p.y - n.y) < n.data.openRadius;
    if (n.data.inRing && Math.hypot(p.x - x, p.y - y) >= 18) return;
    if (p.alive && fresh && strokeEncloses(stroke, n.x, n.y)) return;
    yield;
  }
}

// 贴近或圈住一次就能永久打开该阵眼，随后可以退到下方射击。携带的印不再攻击。
function* openArray(g: G, body: Enemy, wings: Enemy[], ally?: Enemy): Co {
  const places = ['左', '右', '中'];
  const nodes = [-235, 235, 0].map((x, i) => {
    const n = sign(g.attach(body, { ...Node, hp: 418, armor: .82 }, [x, 252]), i);
    n.data.bodyPhase = 'ally';
    n.data.armorBroken = body.data.armorBroken;
    n.data.weakLabel = n.data.weakWeapon = undefined;
    n.alpha = .3;
    n.invulnerable = n.data.decorative = true;
    return n;
  });
  body.data.finalLock = nodes[nodes.length - 1];
  let index = 0;
  function* expose(recovery: boolean): Co {
    for (; index < nodes.length; index++) {
      const n = nodes[index];
      const friendly = index === body.data.firstNode;
      const wing = wings[index];
      const label = places[index] + '阵眼';
      n.alpha = 1;
      n.data.weakLabel = label;
      n.data.weakWeapon = ['red', 'blue', 'purple'][index];
      n.data.cue = 'arrayEye';
      // 封闭的阵眼也接子弹，命中时走现有的挡弹火花。其余两枚仍让子弹穿过。
      n.data.decorative = false;
      if (recovery) {
        // 靠近战机但不自动开锁。机心飞到阵眼下方即可同时解锁和开火。
        n.data.recovery = true;
        n.data.shotArmor = undefined;
        n.def.armor = 2.8;
        g.fork(n.tween('offX', Math.sign(n.offX) * 190, .48));
        g.fork(n.tween('offY', 388, .48, 'outCubic'));
      }
      if (!friendly && n.invulnerable) {
        body.data.weakLabel = '靠近' + label;
        n.glow = 1.6;
        g.fx.charge(n.x, n.y, 90, .9, n.tint);
        if (!recovery) g.fork(arrayPressure(g, n, wing));
        n.data.windGap = !recovery && wing?.dead;
        n.data.openRadius = recovery ? 310 : n.data.windGap ? 440 : 335;
        yield* unlockEye(g, n);
      }
      // 停火补救会从尚未击破的这一枚继续，已打开的阵眼无需再解锁、再发动友印。
      if (n.invulnerable && !n.dead) {
        n.data.openHint = friendly ? '友印开锁，射击' : '已开，可退后射击';
        if (friendly) n.data.allyLink = ally;
        n.data.openedAt = g.t;
        n.glow = 2.6;
        n.invulnerable = false;
        g.sfx('counter_success', { vol: .65 });
        g.fx.shockwave(n.x, n.y, 240, 5, .45);
        activate(g, body, ally);
      }
      body.data.weakLabel = '射破' + label + (recovery ? ' · 剩 ' + (nodes.length - index) + ' 枚' : '');
      // 每枚仍占总血量三分之一，但第一发命中就应看到总血条下降。
      while (!n.dead) {
        body.hp = body.maxHp * (2 - index + n.hpFrac) / 3;
        yield;
      }
      if (wing && !wing.dead) raise(g, [wing], -.46, .48);
      body.hp = body.maxHp * (2 - index) / 3;
      g.player.ink = Math.min(1, g.player.ink + .32);
      g.clearBullets();
      g.fx.shockwave(n.x, n.y, 380, 9, .55);
    }
  }
  body.data.combatTargets = nodes;
  body.data.objective = true;
  const broken = yield* g.phase(body, { hp: 1254, time: 34, name: '三垣逆转' }, () => expose(false));
  if (!broken) {
    const finishRecovery = g.journal?.beginRecovery();
    // 超时保留击破进度并停止出招，空过整段也要亲手射穿城锁。
    body.invulnerable = true;
    g.caption('墨鸢', '风停了。飞进金圈或圈住阵眼，再开火！', 3);
    yield* expose(true);
    finishRecovery?.();
  }
  body.data.combatTargets = undefined;
  body.data.objective = false;
}

function* bindCity(g: G, body: Enemy, wings: Enemy[]): Co {
  body.data.finalStroke = true;
  body.data.phase = 3;
  body.data.bodyPhase = 'seal';
  body.data.weakWeapon = undefined;
  body.data.weakLabel = '圈住金心';
  // 折断的翅膀留下焦黑翼根，也会被这一笔拽住，避免双翼已破时落印无物可缚。
  const remnants = wings.map(w => {
    if (!w.dead) return w;
    const stub = g.attach(body, { ...Wing, invulnerable: true }, 'wingL', { mirror: w.mirror });
    stub.data.decorative = true;
    stub.scaleX = .46;
    stub.scaleY = .7;
    stub.tint = [.47, .4, .44];
    stub.glow = .55;
    return stub;
  });
  const core = mark(g.attach(body, { ...Node, invulnerable: true }, 'core'), 'purple', '墨金核心', 'final');
  const chest = core.offY;
  core.data.decorative = true;
  core.data.wings = remnants;
  core.glow = 2.6;
  core.tint = [1.9, 1.34, .41];
  g.fx.charge(450, 530, 132, .87, core.tint);
  raise(g, remnants, .18, .8);
  g.fork(body.moveTo(450, 250, .84));
  g.fork(core.tween('scaleX', 2, .87, 'outBack'));
  g.fork(core.tween('scaleY', 2, .87, 'outBack'));
  yield* core.tween('offY', 280, .87);

  // sealTarget 在落印后保留画面 1.35 秒。有效笔迹提交的当帧收紧双翼，与画面上的墨线同步。
  let bound = false;
  function bind() {
    bound = true;
    body.hp = 0;
    body.data.weakLabel = '天城停坠';
    g.bg(7, 1, 1.15);
    g.bg(6, 0, 1.15);
    g.scrollSpeed(0, 1.15);
    g.fx.shockwave(core.x, core.y, 615, 13, .82);
    for (const w of remnants) {
      const d = w.mirror ? 1 : -1;
      g.fork(w.tween('offX', d * 79, .98, 'inOutCubic'));
      g.fork(w.tween('offY', 92, .98, 'inOutCubic'));
      g.fork(w.tween('offRot', d * .73, .98));
      w.tint = [1.5, 1.13, .54];
    }
  }
  for (;;) {
    const previous = g.brush.released;
    let pending = true;
    g.fork((function* (): Co {
      // sealTarget 入场会清空上一笔，空数组也换了引用。只有验过的收笔才有坐标。
      yield* g.until(() => !pending || (g.brush.released !== previous && g.brush.released.length > 0));
      if (pending) bind();
    })());
    const sealed = yield* g.sealTarget(core, '一笔封天', '圈住金心，缚住鹏翼，托住天城');
    pending = false;
    if (sealed) break;
    g.caption('墨鸢', '把金心围在圈里，回到起笔处松手。', 2);
    g.fx.charge(core.x, core.y, 100, .88, core.tint);
    yield* g.wait(.9);
  }
  if (!bound) bind();
  g.say('小满', '坚定', '这道天律，我撤了。往后三垣一起供墨。', 2.8);
  core.data.weakWeapon = core.data.weakLabel = undefined;
  g.fork(core.tween('offRot', 2 * PI, .54, 'inQuad'));
  yield* core.tween('offY', chest, .54, 'inQuad');
  g.fx.impulse?.(0, -9);
  g.fx.burst(core.x, core.y, 58, 235, core.tint);
  g.bg(3, 0, 2.4);
  g.remove(core);
  // 金心归位，托城的两翼从束缚姿态展开，留到腾空后再一起离场。
  for (const w of remnants) {
    const d = w.mirror ? 1 : -1;
    w.data.weakWeapon = w.data.weakLabel = undefined;
    w.invulnerable = w.data.decorative = true;
    g.fork(w.tween('offX', d * 90, .86));
    g.fork(w.tween('offY', 10, .86));
    g.fork(w.tween('offRot', -d * .34, .86));
    g.fork(w.tween('scaleX', 1, .86));
    g.fork(w.tween('scaleY', 1, .86));
  }
  yield* body.moveBy(0, 52, .9, 'outCubic');
}

export const Peng: EnemyDef = {
  sprite: 'b_peng_body', hp: 1, armor: .8, score: 200000, noCollide: true, hits: [[0, 140, 55]],
  boss: { name: '衡天 · 鹏', phases: 3, music: 'finalboss', departure: 'lift' },
  *ai(e, g) {
    const start = e.data.startPhase ?? 1;
    const ally = start <= 2 ? heldSign(g) : undefined;
    activate(g, e, ally);
    e.invulnerable = true;
    e.x = 450;
    e.y = 316;
    const wings = pair(g, e, Wing, 'wingL', 'red', '断翼削风', 'wing');
    for (const [i, w] of wings.entries()) {
      w.invulnerable = true;
      if (start >= 2 && g.chapterPath.brokenWings?.[i]) g.remove(w);
    }
    // 每道援雷点亮一条街，空缺处保持黑暗。无援时最后一笔仍能止住下坠。
    g.bg(7, 0);
    g.bg(6, 1, 1.5);
    g.bg(5, g.rescued, 1.5);
    const m = g.liveEnemies().find(n => n.data.kunShell)?.data.kunShell;
    if (m) {
      yield* takeFlight(g, m, e, wings);
      for (const w of wings) mark(w, 'red', '断翼削风', 'wing');
    } else {
      // 演武直达鹏的任一招，保留原来的短入场。
      for (const w of wings) {
        if (w.dead) continue;
        w.scaleX = .48;
        w.offRot = w.mirror ? -.22 : .22;
        g.fork(w.tween('scaleX', 1, .82, 'outBack'));
      }
      g.fx.shockwave(450, 362, 505, 14, .8);
      e.scaleY = .78;
      yield* e.tween('scaleY', 1, .86, 'outBack');
      raise(g, wings, 0, .6);
      yield* e.moveTo(450, 303, .65);
    }
    if (start <= 1) {
      for (const w of wings) w.invulnerable = false;
      yield* g.phase(e, { hp: 2020, time: 39, name: '鹏断律' }, () => wingbeat(g, e, wings, ally));
    }
    e.data.shotArmor = undefined;
    e.glow = 1;
    for (const w of wings) {
      w.data.shotArmor = undefined;
      w.tint = [1, 1, 1];
      w.glow = 1;
    }
    e.data.brokenWings = g.chapterPath.brokenWings = wings.map(w => w.dead);
    e.invulnerable = e.data.decorative = true;
    e.data.weakWeapon = undefined;
    for (const w of wings) {
      unpinWing(g,w);
      w.invulnerable = w.data.decorative = true;
      w.data.weakLabel = w.data.weakWeapon = undefined;
      w.glow = 1;
    }
    raise(g, wings, 0, .46);
    g.fork(e.tween('angle', 0, .46));
    yield* e.moveTo(450, 303, .5);
    g.say('小满', g.rescued ? '坚定' : '着急', g.rescued ? `看，下面有 ${g.rescued} 条街在托着天城！` : '天城在往下掉！', 2.1);
    if (start <= 2) yield* openArray(g, e, wings, ally);
    if (ally) g.remove(ally);
    yield* bindCity(g, e, wings);
  },
};

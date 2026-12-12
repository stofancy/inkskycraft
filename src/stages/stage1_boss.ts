// 第一幕 · 晓山返笔：中 Boss「纸龙」与 Boss「铜雀」。
import type { Co, G, PhaseOpts } from '../game/api';
import type { Enemy, EnemyDef } from '../game/enemy';
import { sayLine } from './dialogue1';

const PI = Math.PI;

// ============================================================ 中 Boss · 纸龙

const SEG_N = 12;        // 身体节数
const SEG_GAP = 62;      // 相邻节弧长间距
const SEG_FIRST = 78;    // 头到第一节的弧长

/** 普通龙节掉勋章，朱签额外清屏并反伤龙头。 */
const SerpentSeg: EnemyDef = { sprite: 'm_serpent_seg', hp: 50, score: 300, armor: 0.85, drops: 'medal', explosion: 's' };
const SerpentTail: EnemyDef = { sprite: 'm_serpent_tail', hp: 80, score: 500, armor: 0.85, drops: 'medal', explosion: 's' };

export const Serpent: EnemyDef = {
  name: '纸龙', sprite: 'm_serpent_head', hp: 1, score: 30000, drops: ['p', 'bomb'], explosion: 'l',
  boss: { name: '纸龙', phases: 2 },
  *ai(e, g) {
    const start = e.data.startPhase ?? 1;
    // 头部轨迹历史（扁平 [x, y, cumArc]）：单趟二分/倒序推进采样，将 13 节 × 3 采样从 O(39*N) 降至 O(N)
    const trailX: number[] = [e.x];
    const trailY: number[] = [e.y];
    const trailArc: number[] = [0];
    const parts: Enemy[] = [];
    const edict: EnemyDef = {
      ...SerpentSeg, sprite: 'm_serpent_edict', score: 1200, drops: 'ink',
      onDeath(s) {
        g.fx.shockwave(s.x, s.y, 315, 9, .6);
        g.clearBullets();
        if (!e.invulnerable) g.damage(e, e.maxHp * .2, s.x, s.y, false, 'ink');
        g.caption('', '朱签已断 · 清弹', 1.5);
      },
    };
    let traveled = 0;
    const arcOf = (i: number) => (i < SEG_N ? SEG_FIRST + i * SEG_GAP : SEG_FIRST + (SEG_N - 1) * SEG_GAP + 78);

    // 单趟游标采样：按距头弧长递增顺序查询，复用上次索引 idx
    let curIdx = 0;
    const sampleAt = (distFromHead: number): [number, number] => {
      const targetArc = traveled - distFromHead;
      if (targetArc <= trailArc[0]) return [trailX[0], trailY[0]];
      while (curIdx > 0 && trailArc[curIdx - 1] > targetArc) curIdx--;
      if (curIdx <= 0) return [trailX[0], trailY[0]];
      const a0 = trailArc[curIdx - 1], a1 = trailArc[curIdx];
      const k = a1 > a0 ? (targetArc - a0) / (a1 - a0) : 0;
      return [trailX[curIdx - 1] + (trailX[curIdx] - trailX[curIdx - 1]) * k, trailY[curIdx - 1] + (trailY[curIdx] - trailY[curIdx - 1]) * k];
    };

    e.run((function* (): Co {
      let lx = e.x, ly = e.y;
      for (;;) {
        yield;
        const dx = e.x - lx, dy = e.y - ly, d = Math.hypot(dx, dy);
        if (d >= 2) {
          traveled += d;
          trailX.push(e.x);
          trailY.push(e.y);
          trailArc.push(traveled);
          if (trailX.length > 700) { trailX.splice(0, 120); trailY.splice(0, 120); trailArc.splice(0, 120); }
          const tgt = Math.atan2(dy, dx) - PI / 2;
          let da = tgt - e.angle;
          da = Math.atan2(Math.sin(da), Math.cos(da));
          e.angle += da * Math.min(1, g.dt * 12);
          lx = e.x; ly = e.y;
        }
        while (parts.length <= SEG_N && traveled >= arcOf(parts.length)) {
          const i = parts.length;
          const def = i === SEG_N ? SerpentTail : i % 4 === 1 ? edict : SerpentSeg;
          const s = g.spawn(def, e.x, e.y, part => { part.data.contentRole = 'prop'; });
          s.data.serp = true;
          if (def === edict) {
            s.data.edict = true;
            s.data.weakWeapon = 'red';
            s.data.weakLabel = '朱签';
            s.glow = 2;
          }
          parts.push(s);
        }
        curIdx = trailX.length - 1;
        for (let i = 0; i < parts.length; i++) {
          const s = parts[i];
          if (s.dead) continue;
          s.invulnerable = e.invulnerable;
          const a = arcOf(i);
          const [fx, fy] = sampleAt(Math.max(0, a - 16));
          const [px, py] = sampleAt(a);
          const [bx, by] = sampleAt(a + 16);
          s.x = px; s.y = py;
          s.angle = Math.atan2(fy - by, fx - bx) - PI / 2;
        }
      }
    })());
    e.data.parts = parts;

    // 三枚朱签各自维持一排封路弹。击破时整排熄灭，断节会保留到盘龙阶段。
    const intact = () => parts.filter(s => !s.dead);
    e.invulnerable = true;
    yield* e.moveTo(450, 215, 1.6, 'outQuad');
    sayLine(g, 'M1-PD-IN');
    e.invulnerable = false;
    if (start <= 1) {
      e.data.weakLabel = '拆红签 · 清弹伤龙';
      yield* g.phase(e, { hp: 560, time: 19, name: '封桥令 · 打断发红的龙节' }, function* (): Co {
        g.fork((function* (): Co {
          yield* g.wait(1);
          for (;;) {
            const seals = intact().filter(s => s.data.edict && s.y > 0);
            for (const s of seals) g.fx.charge(s.x, s.y, 44, .65, [1.5, .35, .1]);
            yield* g.wait(.65);
            for (const s of seals) {
              if (s.dead) continue;
              // 把纸符排成一道下落的短墙，可绕开、横斩或整簇圈回。
              for (let i = -2; i <= 2; i++) {
                g.shoot(s.x + i * 33, s.y, PI / 2, 165, { shape: 'petal', color: 'magenta', size: 10 });
              }
            }
            const mouth = e.anchor('mouth');
            g.fan(mouth.x, mouth.y, g.aim(mouth.x, mouth.y), 3, .48, 200, { shape: 'rice', color: 'cyan' });
            yield* g.wait(1.9 / g.difficulty.aggression);
          }
        })());
        for (let t = 0; ; t += g.dt) {
          e.x = 450 + 310 * Math.sin(.95 * t);
          e.y = 215 + 135 * Math.sin(1.9 * t);
          yield;
        }
      });
    }

    e.data.weakLabel = '断节处没有飞弹';
    sayLine(g, 'M1-PD-ROLL', { spaced: true });
    yield* g.phase(e, { hp: 620, time: 21, name: '盘龙阵 · 从断节处穿过弹环' }, function* (): Co {
      const cx = 450, cy = 365, radius = 248;
      yield* e.moveTo(cx, cy - radius, .85);
      g.fork((function* (): Co {
        yield* g.wait(1.1);
        for (;;) {
          // 弹道沿龙身向外扩散，不把断节留下的空位重新均分。
          for (const s of intact()) s.glow = 2.5;
          yield* g.wait(.6);
          for (const s of intact()) {
            const angle = Math.atan2(s.y - cy, s.x - cx);
            s.glow = s.data.edict ? 2 : 1;
            for (const speed of [130, 175]) {
              g.shoot(s.x, s.y, angle, speed, { shape: 'orb', color: 'magenta', size: 10 });
            }
          }
          yield* g.wait(.55);
          const m = e.anchor('mouth');
          const force = intact().some(s => s.data.edict) ? 5 : 3;
          g.fan(m.x, m.y, g.aim(m.x, m.y), force, .85, 195, { shape: 'flame', color: 'amber' });
          yield* g.wait(1.35 / g.difficulty.aggression);
        }
      })());
      for (let angle = -PI / 2; ; angle += 1.18 * g.dt) {
        e.x = cx + radius * Math.cos(angle);
        e.y = cy + radius * Math.sin(angle);
        yield;
      }
    });
    for (const s of intact()) {
      g.fx.explosion(s.x, s.y, 's');
      g.remove(s);
    }
  },
};

// ============================================================ 守晨 · 铜雀六诀
interface SparrowParts {
  body: Enemy;
  wings: Enemy[];
  tail: Enemy;
  core: Enemy;
}

function breakPart(part: Enemy, g: G, fraction: number) {
  const body = part.parent;
  if (!body || body.invulnerable || body.hp <= 0) return;
  g.fx.shockwave(part.x, part.y, 190, 7, .5);
  g.damage(body, body.maxHp * fraction, part.x, part.y, false, 'ink');
}

const Wing: EnemyDef = {
  sprite: 'b_sparrow_wing', hp: 145, score: 6000, drops: 'ink', explosion: 'l',
  bone: { rot: { amplitude: .045, period: 2.2, ease: 'inOutSine' } },
  deform: { sway: .032, breath: .014, speed: 2.4, weight: [.2, 1] },
  onDeath(wing, g) {
    breakPart(wing, g, .24);
    g.fx.burst(wing.x, wing.y, 34, 220, [1.7, .98, .27]);
    g.clearBullets();
  },
};
const Pillar: EnemyDef = {
  sprite: 'e_arraydisc', hp: 74, score: 800, noCollide: true, drops: 'ink',
  onDeath: (p, g) => breakPart(p, g, .17),
};
const Latch: EnemyDef = {
  sprite: 's2_node', hp: 80, score: 800, noCollide: true, drops: 'ink',
  onDeath(p, g) {
    breakPart(p, g, .28);
    g.clearBullets();
    if (p.parent) p.parent.data.weakLabel = p.parent.children.some(e => e !== p && !e.dead && e.def === Latch)
      ? '圈住剩下的锁扣' : '胸甲已开';
  },
};
const SwordHilt: EnemyDef = {
  sprite: 'e_swordshuttle', hp: 100, score: 1200, noCollide: true, drops: 'medal',
  onDeath(p, g) { breakPart(p, g, .32); g.fx.burst(p.x, p.y, 28, 175, [1.5, .6, .17]); },
};
function mark(part: Enemy, color: string, label: string, parent?: Enemy): Enemy {
  part.data.contentRole = 'prop';
  part.data.weakWeapon = color;
  part.data.weakLabel = label;
  part.data.linkTo = parent?.id;
  return part;
}

function heart(core: Enemy, frame: 0 | 1 | 2) {
  core.frame = frame; // 青金、蓄力琥珀、碎甲红心
  core.glow = frame === 0 ? 1.1 : 2.4;
}

function spread(g: G, wings: Enemy[], angle: number, scale: number, seconds: number) {
  for (const w of wings) if (!w.dead) {
    g.fork(w.tween('offRot', w.mirror ? -angle : angle, seconds));
    g.fork(w.tween('scaleX', scale, seconds));
  }
}

// 绕背穿弹和贴边换位都留有空当。久留时抖落三根金羽，只追旧机位，横移或画墙都能避开。
function* guardBack(g: G, tail: Enemy): Co {
  const warn = 1.1 * g.difficulty.warn;
  try {
    for (;;) {
      for (let held = 0; held < 1; ) {
        const p = g.player;
        // 俯冲只扫到距岸 95 的位置，两岸的狭缝给足两秒调整。
        const dwell = p.y < 380 ? .8 : Math.abs(p.x - 450) > 355 ? 2.2 : 0;
        held = p.alive && dwell ? held + g.dt / dwell : 0;
        yield;
      }
      const { x, y } = g.player;
      tail.glow = 2.6;
      tail.data.cue = 'featherRain';
      tail.data.rain = { x, y, start: g.t, warn };
      g.sfx('laser_charge', { pan: (x - 450) / 500 });
      yield* g.wait(warn);
      tail.data.cue = undefined;
      tail.glow = 1;
      g.sfx('enemy_shot_big');
      for (const dx of [0, -20, 20]) {
        g.shoot(x + dx, dx ? -45 : -18, PI / 2, 415, { shape: 'petal', color: 'amber', size: 16 });
      }
      yield* g.wait(1.25 / g.difficulty.aggression);
    }
  } finally {
    tail.data.cue = undefined;
    tail.glow = 1;
  }
}

// 先教玩家看哪侧展翼，再让两翼同时封路。被拆的那侧此后整场都留空。
function* wingVolley(g: G, { body, wings, core, tail }: SparrowParts): Co {
  body.data.weakLabel = '断翼停炮';
  for (let k = 0; ; k++) {
    const side = k % 3;
    const active = wings.filter((w, i) => !w.dead && (i === side || side === 2));
    const tilt = side === 0 ? 1 : side === 1 ? -1 : 0;
    const charge = .72 * g.difficulty.warn;
    heart(core, active.length ? 1 : 2);
    g.fork(body.tween('angle', tilt * .12, charge));
    g.fork(tail.tween('offRot', -tilt * .38, charge));
    spread(g, active, .26, 1.06, charge);
    for (const w of active) w.glow = 2.8;
    yield* body.moveTo(450 - tilt * 75, active.length ? 272 : 325, charge);
    if (side === 2) {
      // 双侧光束只在翼炮收稳后锁线，开火前不再移动。
      for (const w of active) if (!w.dead) {
        for (const anchor of ['gun1', 'gun3']) {
          const m = w.anchor(anchor);
          g.laser(m.x, m.y, PI / 2, { warn: 1, duration: .5, width: 12, color: 'amber', follow: w, anchor });
        }
      }
      if (active.length) yield* g.wait(g.difficulty.warn + .55);
    }
    for (const w of active) if (!w.dead) {
      const dir = w.mirror ? 1 : -1;
      g.sfx('enemy_shot_big', { pan: dir * .55 });
      for (const anchor of ['gun1', 'gun2', 'gun3']) {
        const m = w.anchor(anchor);
        g.fx.burst(m.x, m.y, 6, 95, [1.5, .7, .2], .3);
        // 相邻三束平行飞羽，向中路合拢，抬笔返弹或向空侧横移。
        g.fan(m.x, m.y, PI / 2 + dir * .27, 4, .27, 240, { shape: 'petal', color: 'amber', size: 10 });
      }
      w.glow = 1;
    }
    if (!active.length) {
      const beak = body.anchor('beak');
      g.fan(beak.x, beak.y, PI / 2, 5, 1, 130, { shape: 'orb', color: 'magenta' });
    }
    spread(g, active, -.22, .93, .25);
    g.fork(body.tween('angle', 0, .42));
    g.fork(body.moveBy(0, -38, .32, 'outCubic'));
    heart(core, 0);
    yield* g.wait(.42);
    spread(g, wings, 0, 1, .4);
    yield* g.wait(.77 / g.difficulty.aggression);
  }
}

// 每位获救的桥工拉走一根供墨桩。玩家抢先击破的桩不重复结算。
function* cutSupply(g: G, { body, core }: SparrowParts): Co {
  const pillars = [-240, 240, 0].map(dx => mark(g.attach(body, Pillar, [dx, 215]), 'purple', '供墨桩', body));
  let boat: Enemy | undefined;
  try {
    if (g.rescued > 0) {
      boat = g.spawn({ sprite: 's2_rescueboat', hp: 1, invulnerable: true, noCollide: true }, -100, 625,
        b => { b.data.contentRole = 'prop'; b.data.decorative = true; b.data.towing = true; });
      g.say('工头', '得意', '小满，轮到我们拉你一把了！', 2.5);
      boat.glow = 2;
      const crew = pillars.slice(0, g.rescued);
      for (const p of crew) {
        p.data.linkTo = boat.id;
        p.data.weakWeapon = 'blue';
      }
      yield* boat.moveTo(138, 625, .62);
      for (const p of crew) {
        if (p.dead) continue;
        p.glow = 2.6;
        g.sfx('plank', { pan: (p.x - 450) / 500 });
        g.fork(boat.moveBy(-16, 9, .27));
        g.fork(p.tween('offX', p.offX + (boat.x - p.x) * .4, .27, 'inQuad'));
        yield* p.tween('offY', 300, .27, 'inQuad');
        if (!p.dead) g.damage(p, p.maxHp, p.x, p.y, false, 'ink');
      }
      yield* boat.moveTo(-120, 700, .66, 'inQuad');
      g.remove(boat);
    }
    while (pillars.some(p => !p.dead)) {
      for (const p of pillars) if (!p.dead) {
        p.glow = 2.3;
        g.laser(p.x, p.y, PI / 2, { warn: 1.05, duration: .52, width: 15, color: 'amber', follow: p });
      }
      yield* g.wait(1.05 * g.difficulty.warn + .55);
      for (const p of pillars) if (!p.dead) {
        p.glow = 1;
        g.fan(p.x, p.y, PI / 2, 5, .65, 165, { shape: 'orb', color: 'magenta' });
      }
      yield* g.wait(1.25 / g.difficulty.aggression);
    }
    heart(core, 2);
    body.data.weakLabel = '供墨中断';
    g.fx.shockwave(core.x, core.y, 330, 8, .5);
    yield* body.moveBy(0, 76, .5, 'outBack');
    for (;;) {
      yield* g.wait(1.65);
      g.fan(body.x, body.y + 150, PI / 2, 5, .65, 135, { color: 'magenta', shape: 'orb' });
    }
  } finally {
    if (boat && !boat.dead) g.remove(boat);
    for (const p of pillars) if (!p.dead) g.remove(p);
  }
}

// 青线给出诱饵位置。瞄准后锁死玩家旧位置，见红再横移。失手时留在原侧再试。
function* baitDive(g: G, { body, wings, core, tail }: SparrowParts): Co {
  sayLine(g, 'M1-TQ-DIVE');
  let x = 235;
  for (;;) {
    const post = g.spawn({ sprite: 's2_node', hp: 1, invulnerable: true, noCollide: true }, x, 610,
      n => { n.data.contentRole = 'prop'; n.data.decorative = true; });
    post.glow = 2.5;
    post.scaleX = post.scaleY = 1.4;
    post.data.weakWeapon = 'blue';
    body.data.weakLabel = '飞到青桩下方';
    const guide = g.laser(x, post.y, PI / 2, { warn: 5, duration: .1, width: 6, color: 'cyan', follow: post });
    let attack: ReturnType<G['laser']> | undefined;
    try {
      heart(core, 0);
      spread(g, wings, .26, 1.08, .65);
      g.fork(body.tween('angle', 0, .55));
      g.fork(tail.tween('scaleX', 1.24, .6));
      yield* body.moveTo(450, 294, .66);
      const aligned = () => g.player.alive && Math.abs(g.player.x - x) <= 70;
      let held = 0;
      for (let t = 0; t < 1.65 * g.difficulty.warn; t += g.dt) {
        if (aligned()) {
          if (!held) {
            g.sfx('menu_move');
            g.fx.shockwave(x, post.y, 120, 5, .4);
            post.tint = [1.7, 1.28, .55];
          }
          held += g.dt;
          if (held >= .28) break;
        } else if (held) {
          held = 0;
          post.tint = [1, 1, 1];
        }
        yield;
      }
      guide.kill();
      const hit = aligned();
      const route = Math.max(95, Math.min(805, g.player.x));
      body.data.weakLabel = '横移！';
      heart(core, 1);
      post.data.weakWeapon = hit ? 'red' : 'blue';
      const warn = 1.05 * g.difficulty.warn;
      attack = g.laser(route, 250, PI / 2, { warn: 1.05, duration: .45, width: 25, color: 'red' });
      g.fx.charge(route, 285, 90, warn, [1.6, .38, .15]);
      spread(g, wings, .48, .5, warn);
      g.fork(tail.tween('scaleX', .36, warn));
      yield* body.moveTo(route, 231, warn);
      // 鸟喙撞向桩顶。红线仍指向旧机位，临门一闪才有反击距离。
      const beak = body.info.anchors.beak[1];
      yield* body.moveTo(hit ? x : route, post.y - beak, .34, 'inQuad');
      spread(g, wings, -.35, .9, .24);
      g.fx.impulse?.(0, 9);
      if (hit) {
        heart(core, 2);
        g.sfx('counter_success');
        g.fx.shockwave(x, post.y, 410, 14, .64);
        g.fx.burst(x, post.y, 44, 250, [.25, 1.5, 1.7]);
        g.remove(post);
        g.clearBullets();
        g.damage(body, body.maxHp * .42, x, post.y, false, 'ink');
        g.drop('ink', x, 715);
        body.data.weakLabel = '撞晕 · 反击';
        g.fork(body.tween('angle', x < 450 ? .24 : -.24, .35, 'outBack'));
        yield* body.moveBy(0, -50, .34, 'outBack');
        yield* g.wait(1.75);
        x = 900 - x;
      } else {
        heart(core, 0);
        body.data.weakLabel = '再引一次';
        g.fx.shockwave(route, post.y, 175, 6, .38);
        g.fan(route, post.y, PI / 2, 9, 1.6, 180, { shape: 'crystal', color: 'amber' });
        yield* g.wait(.88);
      }
    } finally {
      guide.kill();
      attack?.kill();
      if (!post.dead) g.remove(post);
    }
  }
}

// 尾羽翻到胸前，柄、扇骨和光刃绕同一支点旋转。断翼侧挥空，断柄立即停刀。
function* swordSweep(g: G, { body, wings, tail, core }: SparrowParts): Co {
  const hilt = mark(g.attach(body, SwordHilt, [0, 198]), 'red', '剑柄', body);
  hilt.scaleX = hilt.scaleY = 1.4;
  const arm = 72;
  const pose = (angle: number) => {
    tail.offRot = PI + angle;
    hilt.offRot = angle;
    hilt.offX = -Math.sin(angle) * arm;
    hilt.offY = tail.offY + Math.cos(angle) * arm;
  };
  try {
    for (let k = 0; !hilt.dead; k++) {
      const wing = wings[k % 2];
      if (!wing.dead) {
        wing.glow = 2.6;
        heart(core, 1);
        const end = wing.mirror ? -.92 : .92;
        // 从边缘退到中线另一侧需约 1.06 秒。先亮出整片扫区，给换边留出反应时间。
        const windup = 1.45, warn = windup * g.difficulty.warn;
        const duration = .94;
        const beam = g.laser(hilt.x, hilt.y, PI / 2, { warn: windup, duration, width: 16, color: 'amber', follow: hilt });
        body.data.hudHint = end > 0 ? '剑扫左侧，往右躲' : '剑扫右侧，往左躲';
        hilt.data.cue = 'swordSweep';
        hilt.data.sweep = { arm, end, warn, start: g.t - g.dt };
        for (let t = 0; t < warn + duration && !hilt.dead && !wing.dead; t += g.dt) {
          const travel = Math.max(0, (t - warn) / duration);
          const angle = end * travel * travel;
          pose(angle);
          beam.angle = PI / 2 + angle;
          yield;
        }
        body.data.hudHint = hilt.data.cue = undefined;
        wing.glow = 1;
        beam.kill();
        for (let t = 0; t < .42 && !hilt.dead; t += g.dt) {
          pose((beam.angle - PI / 2) * (1 - t / .42) ** 2);
          yield;
        }
        pose(0);
      } else {
        g.fan(body.x, hilt.y, PI / 2, 5, 1.3, 150, { shape: 'petal', color: 'magenta' });
        yield* g.wait(.72);
      }
      heart(core, 0);
      if (!hilt.dead) yield* g.wait(.72 / g.difficulty.aggression);
    }
    heart(core, 2);
    body.data.weakLabel = '剑势已断';
    g.fork(tail.tween('scaleY', .35, .26));
    yield* tail.tween('offY', body.info.anchors.tail[1], .42);
    for (;;) {
      g.fan(body.x, body.y + 155, PI / 2, 5, 1.5, 145, { shape: 'petal', color: 'magenta' });
      yield* g.wait(1.8);
    }
  } finally {
    body.data.hudHint = undefined;
    if (!hilt.dead) g.remove(hilt);
  }
}

// 锁扣收拢时可一笔封双扣，错过则向外展开、留下中缝，下一轮还有机会。
function* pairedLocks(g: G, { body, core }: SparrowParts): Co {
  const locks = [-1, 1].map(side => mark(g.attach(body, Latch, [side * 214, 210]), 'purple', '锁扣', body));
  try {
    const interval = 1.25 * g.difficulty.warn;
    for (let k = 0; locks.some(l => !l.dead); k++) {
      heart(core, 1);
      for (let t = 0; t < interval && locks.some(l => !l.dead); t += g.dt) {
        const angle = (k + .5 * t / interval) * PI;
        core.offRot = angle;
        for (const [i, lock] of locks.entries()) if (!lock.dead) {
          const side = i ? 1 : -1;
          lock.offX = side * 214 * Math.cos(angle);
          lock.offY = 216 + side * 49 * Math.sin(angle);
          lock.glow = 1 + 1.6 * t / interval;
        }
        yield;
      }
      if (locks.every(l => l.dead)) break;
      g.fx.charge(body.x, body.y + 216, 92, .48, [1.4, .34, 1.25]);
      yield* g.wait(.5);
      for (const [i, lock] of locks.entries()) if (!lock.dead) {
        const side = (k % 2 === i) ? 1 : -1;
        g.fan(lock.x, lock.y, PI / 2 + side * .61, 9, .9, 156, {
          shape: 'petal', color: 'magenta', angVel: side * .045, life: 7,
        });
        g.fork(lock.tween('offX', side * 214, .55, 'outCubic'));
        g.fork(lock.tween('offY', 210, .55));
      }
      yield* g.wait(.8);
    }
    heart(core, 2);
    body.data.weakLabel = '胸甲已开';
    g.fx.burst(core.x, core.y, 36, 230, [1.55, 1.1, .34]);
    for (;;) {
      yield* g.wait(1.9);
      g.fan(body.x, body.y + 150, PI / 2, 3, .8, 140, { shape: 'orb', color: 'magenta' });
    }
  } finally {
    for (const lock of locks) if (!lock.dead) g.remove(lock);
  }
}

// 最后一轮用两道同向弹浪收束。可以看缝躲，也可以迎上去圈住整团反击。
function* finalVolley(g: G, { body, wings, core }: SparrowParts): Co {
  for (let k = 0; ; k++) {
    heart(core, 1);
    spread(g, wings, .3, 1.04, .7);
    yield* body.moveTo(k % 2 ? 545 : 355, 245, .8);
    const beak = body.anchor('beak');
    const aim = g.aim(beak.x, beak.y);
    g.fx.charge(beak.x, beak.y, 80, .58, [1.5, .3, .95]);
    yield* g.wait(.6);
    spread(g, wings, -.25, .87, .32);
    g.sfx('enemy_shot_big');
    for (const speed of [210, 155]) {
      g.fan(beak.x, beak.y, aim, 11, 1.45, speed, { shape: 'orb', color: 'magenta', size: 11 });
      yield* g.wait(.24);
    }
    heart(core, 2);
    yield* g.wait(.65 / g.difficulty.aggression);
  }
}

export const Sparrow: EnemyDef = {
  name: '守晨', sprite: 'b_sparrow_body', hp: 1, score: 100000, explosion: 'xl', drops: ['p', 'p'],
  hits: [[0, 48, 32]], boss: { name: '铜雀 · 守晨', phases: 6, departure: 'flight' },
  *ai(e, g) {
    const start = e.data.startPhase ?? 1;
    const wings = [false, true].map(mirror =>
      mark(g.attach(e, Wing, 'wingL', { mirror }), 'red', mirror ? '右翼炮' : '左翼炮'));
    const tail = g.attach(e, {
      sprite: 'b_sparrow_tail', hp: 1, invulnerable: true, noCollide: true,
      deform: { sway: .045, speed: 3, weight: [.1, 1] },
    }, 'tail');
    const core = g.attach(e, { sprite: 'b_sparrow_core', hp: 1, invulnerable: true, noCollide: true }, 'core');
    // 胸核与尾羽只负责演出，雷弧和贯穿光束瞄准可受伤的部位。
    core.data.decorative = tail.data.decorative = true;
    const parts = { body: e, wings, tail, core };
    const phase = (opts: PhaseOpts, attack: (g: G, parts: SparrowParts) => Co) =>
      g.phase(e, opts, function* () {
        g.fork(guardBack(g, tail));
        yield* attack(g, parts);
      });
    const tailRoot = tail.offY;
    e.invulnerable = true;
    for (const wing of wings) {
      wing.invulnerable = true;
      wing.offRot = wing.mirror ? -.85 : .85;
      wing.scaleX = .54;
    }
    yield* e.moveTo(450, 278, 1.05);
    spread(g, wings, -.18, 1, .53);
    g.fx.shockwave(e.x, e.y, 305, 7, .55);
    yield* e.moveTo(450, 225, .55);
    e.invulnerable = false;
    for (const wing of wings) wing.invulnerable = false;
    if (start === 1) {
      sayLine(g, 'M1-TQ-IN');
      e.data.weakWeapon = 'red';
      yield* phase({ hp: 570, time: 16, name: '铜翼开屏' }, wingVolley);
    }
    if (start <= 2) {
      heart(core, 0);
      for (const w of wings) w.glow = 1;
      spread(g, wings, .08, 1, .5);
      g.fork(tail.tween('offRot', 0, .5));
      g.fork(e.tween('angle', 0, .5));
      yield* e.moveTo(450, 225, .55);
      e.data.weakWeapon = 'purple';
      e.data.weakLabel = '断桩停火';
      yield* phase({ hp: 590, time: 14, name: '三桩封渡' }, cutSupply);
    }
    if (start <= 3) {
      e.data.weakWeapon = 'blue';
      yield* phase({ hp: 630, time: 18, name: '俯冲' }, baitDive);
    }
    if (start <= 4) {
      sayLine(g, 'M1-TQ-STRIP', { spaced: true });
      spread(g, wings, .18, 1, .65);
      g.fork(e.tween('angle', 0, .55));
      g.fork(tail.tween('scaleX', .32, .45));
      g.fork(tail.tween('scaleY', 1.25, .72));
      g.fork(tail.tween('offY', 126, .72));
      g.fork(tail.tween('offRot', PI, .72));
      yield* e.moveTo(450, 235, .76);
      e.data.weakWeapon = 'red';
      e.data.weakLabel = '断柄停刀';
      yield* phase({ hp: 610, time: 15, name: '尾剑横江' }, swordSweep);
    }
    if (start <= 5) {
      sayLine(g, 'M1-TQ-SHY', { spaced: true });
      for (const w of wings) w.glow = 1;
      spread(g, wings, 0, 1, .55);
      g.fork(tail.tween('offRot', 0, .55));
      g.fork(tail.tween('offY', tailRoot, .55));
      g.fork(tail.tween('scaleX', 1, .55));
      g.fork(tail.tween('scaleY', 1, .55));
      yield* e.moveTo(450, 245, .58);
      e.data.weakWeapon = 'purple';
      e.data.weakLabel = '双扣合拢时画圈';
      yield* phase({ hp: 570, time: 14, name: '旧友解甲' }, pairedLocks);
    }
    e.data.weakWeapon = 'purple';
    e.data.weakLabel = '圈住紫弹反击';
    yield* phase({ hp: 390, time: 11, name: '返光' }, finalVolley);

    // 胸核从原挂点脱出。重画时保留同一枚齿轮，射击无法代替闭环。
    e.invulnerable = true;
    e.data.weakWeapon = e.data.weakLabel = undefined;
    for (const w of wings) {
      w.invulnerable = true;
      w.data.weakWeapon = w.data.weakLabel = undefined;
    }
    heart(core, 2);
    spread(g, wings, -.24, .86, .6);
    yield* e.moveTo(450, 230, .45);
    const chest = core.offY;
    mark(core, 'purple', '返光核', e);
    g.fork(core.tween('offRot', core.offRot + PI, .8, 'outCubic'));
    g.fx.charge(core.x, e.y + 225, 100, .8, [.35, 1.2, 1.4]);
    yield* core.tween('offY', 225, .8, 'outCubic');
    while (!(yield* g.sealTarget(core, '归晨一笔', '圈住返光核，让晨光回到铜雀胸口'))) {
      sayLine(g, 'M1-TQ-RETRY', { repeat: true });
      g.fx.charge(core.x, core.y, 90, 1, [.35, 1.2, 1.4]);
      yield* g.wait(1);
    }
    e.hp = 0;
    core.data.weakWeapon = core.data.weakLabel = undefined;
    heart(core, 1);
    g.fork(core.tween('offRot', core.offRot + PI, .5, 'inQuad'));
    yield* core.tween('offY', chest, .5, 'inQuad');
    heart(core, 0);
    g.fx.shockwave(core.x, core.y, 430, 12, .7);
    g.fx.burst(core.x, core.y, 42, 215, [1.7, 1.1, .35]);
    g.bg(0, 0, 3);
    g.bg(2, 1, 3);
    // 被拆过的翼炮保持缺损，晨光在断口生出一对半透明的光羽。
    const renewed = wings.map(w => {
      if (!w.dead) return w;
      const feather = g.attach(e, Wing, 'wingL', { mirror: w.mirror });
      feather.invulnerable = feather.data.decorative = true;
      feather.alpha = 0;
      feather.scaleX = .18;
      feather.tint = [1.9, 1.4, .72];
      feather.glow = 2.2;
      g.fork(feather.tween('alpha', .76, .6));
      return feather;
    });
    spread(g, renewed, .38, 1.03, .65);
    yield* g.wait(.65);
    sayLine(g, 'M1-END');
  },
};

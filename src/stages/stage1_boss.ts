// 第一幕 · 晓山返笔：中 Boss「纸龙」与 Boss「铜雀」。
import type { Co, G, PhaseOpts } from '../game/api';
import type { Bullet } from '../game/bullets';
import type { Enemy, EnemyDef } from '../game/enemy';
import { sayLine } from './dialogue1';
import { canopyWidth, cloudCrew, cloudWings, underCanopy } from './paper-harbor';

const PI = Math.PI;

export { Serpent } from './paper-battle';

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
  g.damage(body, body.maxHp * fraction, part.x, part.y, false, 'ink', 'disarm');
}

const Wing: EnemyDef = {
  sprite: 'b_sparrow_wing', hp: 145, score: 6000, drops: 'ink', explosion: 'l',
  bone: { rot: { amplitude: .045, period: 2.2, ease: 'inOutSine' } },
  deform: { sway: .032, breath: .014, speed: 2.4, weight: [.2, 1] },
  onDeath(wing, g) {
    // 开屏拆翼可重创胸甲。已转入其他招式时仍能削弱后续尾剑，但不能再领开屏的整段反击。
    breakPart(wing, g, wing.parent?.data.phase === 1 ? .24 : .08);
    g.fx.burst(wing.x, wing.y, 34, 220, [1.7, .98, .27]);
    g.clearBullets();
  },
};
const Pillar: EnemyDef = {
  sprite: 'e_arraydisc', hp: 74, score: 800, noCollide: true, drops: 'ink',
  onDeath: (p, g) => breakPart(p, g, .17),
};
const Latch: EnemyDef = {
  sprite: 's2_node', hp: 80, score: 800, noCollide: true, sealBreak:true, drops: 'ink',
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
  if (part.def.onDeath) part.data.bodyPhase = 'sparrow';
  part.data.weakWeapon = color;
  part.data.weakLabel = label;
  part.data.linkTo = parent?.id;
  return part;
}

function heart(core: Enemy, frame: 0 | 1 | 2) {
  core.frame = frame; // 青金、蓄力琥珀、碎甲红心
  core.glow = frame === 0 ? 1.1 : 2.4;
}

// 青甲、蓄势和红心与实际受击同步。圈画、拆件、诱撞和借光都走墨伤，不吃甲也不重复放大。
function chest(core: Enemy, frame: 0 | 1 | 2, scale: number, hint: string) {
  const body = core.parent!;
  heart(core, frame);
  body.data.shotArmor = scale;
  body.data.weakLabel = hint;
  body.tint = scale < 1 ? [.74, .92, 1.12] : scale > 1 ? [1.22, .95, .82] : [1, 1, 1];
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
  for (let k = 0; ; k++) {
    const side = k % 3;
    const active = wings.filter((w, i) => !w.dead && (i === side || side === 2));
    const tilt = side === 0 ? 1 : side === 1 ? -1 : 0;
    const charge = .72 * g.difficulty.warn;
    if (active.length) chest(core, 1, .56, '收甲 · 断翼停炮');
    else chest(core, 2, 1.45, '断翼露心 · 反击');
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
      g.journal?.event(w.mirror ? '出招 · 右翼炮' : '出招 · 左翼炮');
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
    chest(core, 2, active.some(w => !w.dead) ? 1.08 : 1.45, '收翼 · 打红心');
    yield* g.wait(.42);
    spread(g, wings, 0, 1, .4);
    yield* g.wait(.77 / g.difficulty.aggression);
  }
}

// 查封令上获释的云梭会再来。桥工拉走供墨桩，船甲决定能张几面帆。
type Sail = { at: number; warn: number; stopY: number; rebound?: boolean };
export interface CloudEscort {
  ship: NonNullable<G['chapterPath']['cloudShip']>;
  guards: number;
  pull?: { index: number; at: number };
  guard?: Sail & { pillar: Enemy };
  counter?: Sail & { core: Enemy; x: number; charge: number };
}

function* depart(g: G, boat: Enemy): Co {
  const left = boat.x < 450;
  g.fork(boat.tween('angle', left ? -.58 : .58, .42));
  yield* boat.moveTo(left ? -128 : 1028, 790, .76, 'inQuad');
  g.remove(boat);
}

function* intercept(g:G, boat:Enemy, escort:CloudEscort): Co {
  const guard = escort.guard ?? escort.counter;
  if (!guard) return;
  const {x,y} = boat, dx = ('pillar' in guard ? guard.pillar.x : guard.x)-x;
  const bank = Math.max(-.65, Math.min(.65, dx/500));
  // 玩家半途打掉全部供墨桩时立即转入返航，不让旧航线和返航同时推船。
  while (escort.guard===guard || escort.counter===guard) {
    const t = Math.min(1,(g.t-guard.at)/.68), k = t*t*(3-2*t);
    boat.x = x + dx*k;
    boat.y = y + (guard.stopY+88-y)*k;
    boat.angle = Math.sin(t*PI)*bank;
    if (t===1) break;
    yield;
  }
}

// 全救或抢先断供后，玩家可继续在中路射击，也可短暂偏航到帆下，把余光合到铜雀胸口。
// 与开甲和后续弹幕并行，未跟船也能照常拾墨。切阶段时由本招的协程作用域一并收走。
function* returnLight(g:G, boat:Enemy, escort:CloudEscort, body:Enemy, core:Enemy): Co {
  const left = g.player.x<=450;
  const sail: NonNullable<CloudEscort['counter']> = {
    core, at:g.t, x:left ? 250 : 650, stopY:593, warn:2.05*g.difficulty.warn, charge:0,
  };
  escort.counter = sail;
  body.data.hudHint = left ? '飞到左侧青帆下，合力回击' : '飞到右侧青帆下，合力回击';
  g.fork(intercept(g,boat,escort));
  while (g.t-sail.at < sail.warn) {
    const age = g.t-sail.at;
    const joined = age>=.65 && underCanopy(g.player,sail.x,sail.stopY,age);
    sail.charge = joined ? Math.min(1,sail.charge+g.dt/.32) : 0;
    if (sail.charge===1) {
      const power = escort.guards;
      sail.warn = age;
      sail.rebound = true;
      body.data.hudHint = power===2 ? '双帆合击' : '青帆回击';
      boat.flash = .55;
      g.sfx('ricochet',{pan:left ? -.4 : .4});
      g.fx.shockwave(boat.x,sail.stopY,152,6,.38);
      yield* g.wait(.5);
      escort.guards = 0;
      g.sfx('counter_success');
      g.fx.burst(core.x,core.y,22*power,194,[.73,1.86,1.5]);
      g.fx.shockwave(core.x,core.y,100+72*power,7,.46);
      g.journal?.event(power===2 ? '双帆合击' : '青帆回击');
      g.damage(body,body.maxHp*.08*power,core.x,core.y,false,'ink','counter');
      break;
    }
    yield;
  }
  escort.counter = undefined;
  body.data.hudHint = undefined;
  yield* depart(g,boat);
}

// 每位获救的桥工拉走一根供墨桩。玩家抢先击破的桩不重复结算。
function* cutSupply(g: G, { body, core }: SparrowParts): Co {
  chest(core, 0, .55, '收甲 · 断桩停火');
  const pillars = [-240, 240, 0].map(dx => mark(g.attach(body, Pillar, [dx, 215]), 'purple', '供墨桩', body));
  // 对着桩头抢攻，或等光柱结束后回到原列。偏离桩位的追踪弹只能擦伤铜套。
  g.fork((function* (): Co {
    while (pillars.some(n => !n.dead)) {
      for (const n of pillars) if (!n.dead) {
        const exposed = Math.abs(n.x-g.player.x) < 84;
        n.data.shotArmor = exposed ? 1 : n.glow > 2 ? .6 : .35;
        n.tint = exposed ? [1.3, 1.12, .84] : [.86, .93, 1.05];
      }
      yield;
    }
  })());
  const empty = () => pillars.every(p => p.dead);
  const ship = g.chapterPath.cloudShip;
  // 船甲尽失也能用桥板补一面盾。只在本阶段消耗，失手复练从原来的余甲开始。
  const escort: CloudEscort | undefined = ship && { ship, guards: cloudWings(ship.armor) };
  // 上一轮的桩弹可能早已越过帆顶。云梭换列时，展开的帆影也要把它们扫净。
  const sweep = (b: Bullet) => {
    const guard = escort?.guard ?? escort?.counter;
    if (!guard || b.y < guard.stopY - b.radius || ('pillar' in guard && guard.pillar.dead)) return;
    const x = 'pillar' in guard ? guard.pillar.x : guard.x;
    if (Math.abs(b.x-x) > canopyWidth(g.t-guard.at)) return;
    g.fx.burst(b.x,b.y,6,68,[.43,1.85,1.65],.27);
    return false;
  };
  let boat: Enemy | undefined;
  try {
    if (g.rescued > 0 || escort) {
      boat = g.spawn({ sprite: escort ? 'pd-ship' : 's2_rescueboat', hp: 1, invulnerable: true, noCollide: true }, -100, 625,
        b => { b.data.contentRole = 'prop'; b.data.decorative = true; b.data.towing = true; });
      if (escort) {
        boat.scaleX = boat.scaleY = 1.4;
        boat.data.cue = 'paper';
        boat.data.cloudEscort = escort;
        boat.data.crew = cloudCrew(g);
        if (escort.guards===1) boat.tint = [1,.8,.76];
        const actor = boat.data.crew[0]===0 ? '工头' : '墨鸢';
        if (escort.guards===1 && g.rescued<3) g.say(actor,'得意','船甲破了，借桥板再替你挡一道光！',2.5);
        else if (g.rescued) g.say(actor,'得意','小满，云梭回来了！一人一根，拉！',2.5);
        else g.say('墨鸢','得意','云梭来接你了！哪道光离你近，我挡哪道！',2.5);
        if (g.rescued < 3) body.data.hudHint = '靠近一列，云梭替你挡光';
      } else g.say('工头', '得意', '小满，轮到我们拉你一把了！', 2.5);
      boat.glow = 2;
      const crew = pillars.slice(0, g.rescued);
      for (const p of crew) {
        p.data.linkTo = boat.id;
        p.data.weakWeapon = 'blue';
      }
      if (escort && crew.length) g.sfx('boss:cloud_tow',{pan:-.55});
      yield* boat.moveTo(138, 625, escort && !crew.length ? 1.05 : .62);
      if (escort?.ship.release === 'swift') g.drop('ink',boat.x+72,boat.y+32);
      for (const [index,p] of crew.entries()) {
        if (p.dead) continue;
        if (escort) escort.pull = {index,at:g.t};
        p.glow = 2.6;
        g.sfx('plank', { pan: (p.x - 450) / 500 });
        g.fork(boat.moveBy(-16, 9, .27));
        g.fork(p.tween('offX', p.offX + (boat.x - p.x) * .4, .27, 'inQuad'));
        yield* p.tween('offY', 300, .27, 'inQuad');
        if (!p.dead) {
          g.journal?.event('桥工拔桩');
          g.damage(p, p.maxHp, p.x, p.y, false, 'ink', 'mechanism');
        }
      }
      if (escort) {
        escort.pull = undefined;
        boat.data.towing = false;
      } else {
        yield* boat.moveTo(-120, 700, .66, 'inQuad');
        g.remove(boat);
      }
    }
    while (!empty()) {
      const warn = 1.05 * g.difficulty.warn;
      let sheltered: Enemy | undefined;
      if (boat && escort?.guards) {
        // 每一轮以预警开始的机位为准。锁定后的光线与碰撞共用真实终点。
        for (const p of pillars) if (!p.dead && (!sheltered ||
          Math.abs(p.x-g.player.x) < Math.abs(sheltered.x-g.player.x))) sheltered = p;
        if (sheltered) {
          const stopY = sheltered.y + 153;
          escort.guard = { pillar:sheltered, at:g.t, warn, stopY };
          body.data.hudHint = '飞进青帆下的光影，回击供墨桩';
          g.fork(intercept(g,boat,escort));
        }
      }
      const guard = escort?.guard;
      for (const p of pillars) if (!p.dead) {
        p.glow = 2.3;
        const length = guard?.pillar===p ? guard.stopY-p.y : 1600;
        g.laser(p.x, p.y, PI / 2, { length, warn: 1.05, duration: .52, width: 15, color: 'amber', follow: p });
      }
      if (boat && escort && guard) {
        yield* g.until(() => guard.pillar.dead,warn);
        if (!guard.pillar.dead) {
          escort.guards--;
          // 云梭自会遮光。发射时玩家也在帆下，合力把那一束打回去。
          guard.rebound = underCanopy(g.player,guard.pillar.x,guard.stopY,g.t-guard.at);
          body.data.hudHint = guard.rebound ? '借光回击' : '挡住了';
          g.sfx(guard.rebound ? 'ricochet' : 'plank',{pan:(boat.x-450)/510});
          g.fx.burst(boat.x,guard.stopY,18,145,[.43,1.85,1.65]);
          g.fx.shockwave(boat.x,guard.stopY,132,5,.38);
          boat.flash = .5;
        } else body.data.hudHint = undefined;
        yield* g.until(empty,guard.at+warn+.55-g.t);
        if (guard.rebound && !guard.pillar.dead) {
          const p = guard.pillar;
          g.fx.burst(p.x,p.y,17,133,[.56,1.68,1.34],.32);
          g.journal?.event('借光回击供墨桩');
          g.damage(p,p.maxHp*.38,p.x,p.y+23,false,'ink','counter');
        }
        escort.guard = undefined;
        body.data.hudHint = escort.guards && pillars.filter(p=>!p.dead).length>1 ? '再挡一次，横移选一列' : undefined;
        if (!escort.guards) g.fork(depart(g,boat));
      } else yield* g.until(empty,warn+.55);
      for (const p of pillars) if (!p.dead) {
        p.glow = 1;
        if (p!==sheltered) g.fan(p.x, p.y, PI / 2, 5, .65, 165, {
          shape: 'orb', color: 'magenta', update: escort?.guards ? sweep : undefined,
        });
      }
      yield* g.until(empty,1.25 / g.difficulty.aggression);
    }
    body.data.hudHint = undefined;
    if (boat && escort?.guards && !boat.dead) {
      g.drop('ink',boat.x,boat.y+86);
      g.fork(returnLight(g,boat,escort,body,core));
    }
    chest(core, 2, 1.15, '供墨中断 · 打红心');
    g.fx.shockwave(core.x, core.y, 330, 8, .5);
    yield* body.moveBy(0, 76, .5, 'outBack');
    for (;;) {
      yield* g.wait(1.65);
      g.fan(body.x, body.y + 150, PI / 2, 5, .65, 135, { color: 'magenta', shape: 'orb' });
    }
  } finally {
    body.data.hudHint = undefined;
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
    const invite = x < 450 ? '飞进左侧青带，等红线' : '飞进右侧青带，等红线';
    chest(core, 0, .52, invite);
    // 引雀的青带是站位，只有锁定旧机位后才有激光。两侧边线和实际判定共用宽度。
    post.data.cue = 'divePost';
    post.data.reach = 70;
    post.data.hold = 0;
    let attack: ReturnType<G['laser']> | undefined;
    try {
      spread(g, wings, .26, 1.08, .65);
      g.fork(body.tween('angle', 0, .55));
      g.fork(tail.tween('scaleX', 1.24, .6));
      yield* body.moveTo(450, 294, .66);
      const aligned = () => g.player.alive && Math.abs(g.player.x - x) <= post.data.reach;
      let held = 0;
      for (let t = 0; t < 1.65 * g.difficulty.warn; t += g.dt) {
        if (aligned()) {
          if (!held) {
            g.sfx('menu_move');
            g.fx.shockwave(x, post.y, 120, 5, .4);
            post.tint = [1.7, 1.28, .55];
            body.data.weakLabel = '稳住，等红线';
          }
          held += g.dt;
          post.data.hold = Math.min(1, held / .28);
          if (post.data.hold >= 1) break;
        } else if (held) {
          post.data.hold = held = 0;
          post.tint = [1, 1, 1];
          body.data.weakLabel = invite;
        }
        yield;
      }
      const hit = aligned();
      const route = Math.max(95, Math.min(805, g.player.x));
      chest(core, 1, .52, hit ? '引住了，闪出红线' : '偏了，闪出红线');
      post.data.weakWeapon = hit ? 'red' : 'blue';
      const warn = 1.05 * g.difficulty.warn;
      attack = g.laser(route, 250, PI / 2, { warn: 1.05, duration: .45, width: 25, color: 'red' });
      post.data.diveBeam = attack;
      post.data.launchAt = g.t + warn;
      g.fx.charge(route, 285, 90, warn, [1.6, .38, .15]);
      spread(g, wings, .48, .5, warn);
      g.fork(tail.tween('scaleX', .36, warn));
      yield* body.moveTo(route, 231, warn);
      g.journal?.event('出招 · 俯冲');
      // 鸟喙撞向桩顶。红线仍指向旧机位，临门一闪才有反击距离。
      const beak = body.info.anchors.beak[1];
      yield* body.moveTo(hit ? x : route, post.y - beak, .34, 'inQuad');
      post.data.cue = undefined;
      spread(g, wings, -.35, .9, .24);
      g.fx.impulse?.(0, 9);
      if (hit) {
        chest(core, 2, 1.7, '撞晕 · 打红心');
        g.sfx('counter_success');
        g.fx.shockwave(x, post.y, 410, 14, .64);
        g.fx.burst(x, post.y, 44, 250, [.25, 1.5, 1.7]);
        g.remove(post);
        g.clearBullets();
        g.journal?.event('诱敌撞桩');
        g.damage(body, body.maxHp * .42, x, post.y, false, 'ink', 'counter');
        g.drop('ink', x, 715);
        g.fork(body.tween('angle', x < 450 ? .24 : -.24, .35, 'outBack'));
        yield* body.moveBy(0, -50, .34, 'outBack');
        yield* g.wait(1.75);
        x = 900 - x;
      } else {
        chest(core, 0, 1, '再引一次');
        g.fx.shockwave(route, post.y, 175, 6, .38);
        g.fan(route, post.y, PI / 2, 9, 1.6, 180, { shape: 'crystal', color: 'amber' });
        yield* g.wait(.88);
      }
    } finally {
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
      // 挥剑侧断翼时，剑柄也失去掩护。蓄力时瞄准剑柄仍可用一笔提前截断。
      hilt.data.shotArmor = wing.dead ? 1 : .35;
      if (!wing.dead) {
        wing.glow = 2.6;
        chest(core, 1, .58, '收甲 · 打剑柄');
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
        hilt.data.shotArmor = 1;
        chest(core, 2, 1.2, '收剑 · 打剑柄或红心');
        for (let t = 0; t < .42 && !hilt.dead; t += g.dt) {
          pose((beam.angle - PI / 2) * (1 - t / .42) ** 2);
          yield;
        }
        pose(0);
      } else {
        g.journal?.event('断翼 · 尾剑挥空');
        chest(core, 2, 1.35, '挥空 · 打剑柄或红心');
        g.fan(body.x, hilt.y, PI / 2, 5, 1.3, 150, { shape: 'petal', color: 'magenta' });
        yield* g.wait(.72);
      }
      if (!hilt.dead) yield* g.wait(.72 / g.difficulty.aggression);
    }
    chest(core, 2, 1.38, '剑势已断 · 打红心');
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

// 双扣换边时，一扣沿途落珠封住中线，另一扣到外侧才开扇。拆掉任一扣就断掉整排。
function* openLocks(g: G, [fan, row]: Enemy[], gap: number): Co {
  const count = Math.round(9 * g.difficulty.count);
  const clear = (lock: Enemy) => Math.hypot(lock.x - g.player.x, lock.y - g.player.y) > 120;
  g.sfx('enemy_shot_big', { pan: -gap * .3 });
  // 贴身处不出弹。先慢后快，给下一次横移留出时间。
  for (let t = 0, i = 0; i < count; i++) {
    for (; t < .55 * i / (count - 1); t += g.dt) yield;
    if (row.dead || fan.dead) return;
    if (clear(row)) g.shoot(row.x, row.y, PI / 2, 250,
      { shape: 'petal', size: 13, color: 'magenta', accel: 110 });
  }
  if (clear(fan)) g.fan(fan.x, fan.y, PI / 2 - gap * .45, 9, .9, 280,
    { shape: 'petal', size: 11, color: 'magenta' });
}

function* pairedLocks(g: G, { body, core }: SparrowParts): Co {
  const locks = [-1, 1].map(side => mark(g.attach(body, Latch, [side * 214, 210]), 'purple', '锁扣', body));
  try {
    const interval = 1.25 * g.difficulty.warn;
    chest(core, 1, .56, '双扣合拢时画圈');
    for (let k = 0; locks.some(l => !l.dead); k++) {
      // 本轮合拢中途拆扣，剩下的一扣等下一轮才独自出招。
      const paired = locks.every(l => !l.dead);
      body.data.latches = locks;
      for (let t = 0; t < interval && locks.some(l => !l.dead); t += g.dt) {
        const angle = (k + .5 * t / interval) * PI;
        core.offRot = angle;
        for (const [i, lock] of locks.entries()) if (!lock.dead) {
          const side = i ? 1 : -1;
          lock.offX = side * 214 * Math.cos(angle);
          lock.offY = 216 + side * 49 * Math.sin(angle);
          const near = Math.abs(lock.offX) < 75;
          lock.glow = 1 + 1.6 * t / interval;
          lock.data.shotArmor = near ? .86 : .32;
          lock.tint = near ? [1.42, 1.08, .74] : [.75, .81, 1.2];
        }
        yield;
      }
      if (locks.every(l => l.dead)) break;
      const gap = k % 2 ? -1 : 1;
      if (locks.every(l => !l.dead)) {
        g.journal?.event('双扣合拢');
        for (const lock of locks) lock.offX = 0;
        body.data.weakLabel = gap > 0 ? '圈双扣 · 中线偏右躲' : '圈双扣 · 中线偏左躲';
      }
      g.fx.charge(body.x, body.y + 216, 92, .48, [1.4, .34, 1.25]);
      yield* g.until(() => locks.every(l => l.dead), .5);
      // 扣子已向两侧离开。已画的一笔照常判定，新起笔不要再指向空处。
      body.data.latches = undefined;
      if (locks.every(l => !l.dead)) body.data.weakLabel = gap > 0 ? '中线偏右躲' : '中线偏左躲';
      for (const [i, lock] of locks.entries()) if (!lock.dead) {
        const side = i ? -gap : gap;
        lock.data.shotArmor = .32;
        lock.tint = [.75, .81, 1.2];
        g.fork(lock.tween('offX', side * 214, .55, paired ? 'linear' : 'outCubic'));
        g.fork(lock.tween('offY', 210, .55));
        if (!paired) {
          g.fan(lock.x, lock.y, PI / 2 + side * .61, 9, .9, 156, {
            shape: 'petal', color: 'magenta', angVel: side * .045, life: 7,
          });
        }
      }
      if (locks.every(l => !l.dead)) g.fork(openLocks(g, locks, gap));
      yield* g.until(() => locks.every(l => l.dead), .8);
    }
    chest(core, 2, 1.35, '胸甲已开 · 打红心');
    g.fx.burst(core.x, core.y, 36, 230, [1.55, 1.1, .34]);
    for (;;) {
      yield* g.wait(1.9);
      g.fan(body.x, body.y + 150, PI / 2, 3, .8, 140, { shape: 'orb', color: 'magenta' });
    }
  } finally {
    body.data.latches = undefined;
    for (const lock of locks) if (!lock.dead) g.remove(lock);
  }
}

// 第一轮追旧机位，第二轮分流让出中缝。快慢两排共用预警时的方向，可以一笔圈回。
function* finalVolley(g: G, { body, wings, core }: SparrowParts): Co {
  for (let k = 0; ; k++) {
    const split = k % 2 === 1;
    chest(core, 1, .62, '收甲 · 圈住紫弹反击');
    spread(g, wings, .3, 1.04, .7);
    yield* body.moveTo(k % 2 ? 545 : 355, 245, .8);
    const beak = body.anchor('beak');
    const aim = g.aim(beak.x, beak.y);
    body.data.weakLabel = split ? '留在中缝 · 圈弹反击' : '横移 · 圈弹反击';
    for (const dx of split ? [-42, 42] : [0]) {
      g.fx.charge(beak.x + dx, beak.y, split ? 44 : 80, .58, [1.5, .3, .95]);
    }
    yield* g.wait(.6);
    spread(g, wings, -.25, .87, .32);
    g.sfx('enemy_shot_big');
    g.journal?.event(split ? '出招 · 分流返光' : '出招 · 追身返光');
    const orb = { shape: 'orb', color: 'magenta', size: 11 } as const;
    for (const speed of [210, 155]) {
      // 单独发射中线弹，防止难度折算后扇弹变偶数，原地不动反而躲过整招。
      if (!split) g.shoot(beak.x, beak.y, aim, speed, orb);
      for (const side of [-1, 1]) {
        g.fan(beak.x, beak.y, aim + side * (split ? .56 : .44), 5, .56, speed, orb);
      }
      yield* g.wait(.24);
    }
    chest(core, 2, 1.35, '返光 · 打红心');
    yield* g.wait(1.05 / g.difficulty.aggression);
  }
}

export const Sparrow: EnemyDef = {
  name: '守晨', sprite: 'b_sparrow_body', hp: 1, score: 100000, explosion: 'xl', drops: ['p', 'medal'],
  hits: [[0, 48, 32]], boss: { name: '铜雀 · 守晨', phases: 6, departure: 'flight' },
  *ai(e, g) {
    const start = e.data.startPhase ?? 1;
    const wings = [false, true].map(mirror =>
      mark(g.attach(e, Wing, 'wingL', { mirror }), 'red', mirror ? '右翼炮' : '左翼炮'));
    if (start > 1) for (const [i, wing] of wings.entries()) {
      wing.hp = g.chapterPath.sparrowWingHp?.[i] ?? wing.hp;
      if (wing.hp === 0) g.remove(wing); // 保留左右索引，断翼侧的尾剑仍挥空，不再结算击破。
    }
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
        // 只记开招时的残血。此招内新拆的翼要留给重练时再打。
        g.chapterPath.sparrowWingHp = wings.map(w => w.dead ? 0 : w.hp);
        g.fork(guardBack(g, tail));
        try {
          yield* attack(g, parts);
        } finally {
          // 击破和超时都会取消阶段协程，下一招与交心演出不沿用上一次收甲。
          e.data.shotArmor = undefined;
          e.tint = [1, 1, 1];
        }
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
      yield* phase({ hp: 700, time: 23, name: '铜翼开屏' }, wingVolley);
    }
    if (start <= 2) {
      heart(core, 0);
      for (const w of wings) w.glow = 1;
      spread(g, wings, .08, 1, .5);
      g.fork(tail.tween('offRot', 0, .5));
      g.fork(e.tween('angle', 0, .5));
      yield* e.moveTo(450, 225, .55);
      e.data.weakWeapon = 'purple';
      yield* phase({ hp: 735, time: 20, name: '三桩封渡' }, cutSupply);
    }
    if (start <= 3) {
      e.data.weakWeapon = 'blue';
      yield* phase({ hp: 710, time: 22, name: '俯冲' }, baitDive);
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
      yield* phase({ hp: 790, time: 21, name: '尾剑横江' }, swordSweep);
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
      yield* phase({ hp: 745, time: 18, name: '旧友解甲' }, pairedLocks);
    }
    e.data.weakWeapon = 'purple';
    e.data.finalLock = e;
    const broken = yield* phase({ hp: 546, time: 19, name: '返光' }, finalVolley);
    e.data.exhausted = !broken;

    // 胸核从原挂点脱出。重画时保留同一枚齿轮。
    e.data.finalStroke = true;
    e.invulnerable = true;
    e.data.weakWeapon = e.data.weakLabel = undefined;
    for (const w of wings) {
      w.invulnerable = true;
      w.data.weakWeapon = w.data.weakLabel = undefined;
    }
    if (broken) {
      heart(core, 2);
      spread(g, wings, -.24, .86, .6);
      yield* e.moveTo(450, 230, .45);
    } else {
      // 撑过最后一轮时，两翼先垂落，小满接住自行停摆的铜雀。
      heart(core, 0);
      spread(g, wings, -.72, .62, .8);
      g.say('铜雀', '平静', '飞不动了……接我一程吧。', 2.6);
      yield* e.moveTo(450, 301, .78);
    }
    const chest = core.offY;
    mark(core, 'purple', '返光核', e);
    g.fork(core.tween('offRot', core.offRot + PI, .8, 'outCubic'));
    g.fx.charge(core.x, e.y + 225, broken ? 100 : 58, .8, [.35, 1.2, 1.4]);
    yield* core.tween('offY', 225, .8, 'outCubic');
    while (!(yield* g.sealTarget(core, '接翼归晨', '横过金心，让两翼重新相连'))) {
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
    if (broken) g.fx.shockwave(core.x, core.y, 430, 12, .7);
    g.fx.burst(core.x, core.y, broken ? 42 : 14, broken ? 215 : 120, [1.7, 1.1, .35]);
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

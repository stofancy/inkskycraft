// 第一幕 · 晓山返笔：中 Boss「纸龙」与 Boss「铜雀」。
import type { Co, G, PhaseOpts } from '../game/api';
import type { HitKind } from '../game/combat-log';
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
  pose: { load: number; kick: number; side: number; windTime: number };
}

// 齿轮上弦，出手时松脱。断件让棘轮反转，按战斗时钟回弹，换招不带入余力。
function wind(parts: SparrowParts, side: number, duration: number) {
  const { pose } = parts;
  pose.load = 0;
  pose.side = side;
  pose.windTime = duration;
}

function release(parts: SparrowParts, kick = 1) {
  parts.pose.windTime = 0;
  parts.pose.load = 0;
  parts.pose.kick = kick;
}

function* ratchet(g: G, { pose, body, core }: SparrowParts): Co {
  for (;;) {
    if (pose.windTime) pose.load = Math.min(1, pose.load + g.dt / pose.windTime);
    pose.kick = Math.sign(pose.kick) * Math.max(0, Math.abs(pose.kick) - g.dt * 2.35);
    // 双扣直接由机心带动，单独控制转角。
    if (body.data.phase !== 5 || core.frame === 2) core.offRot += g.dt * (.42 + 4 * pose.load + 9 * pose.kick);
    yield;
  }
}

function breakPart(part: Enemy, g: G, fraction: number) {
  const body = part.parent;
  if (!body || body.invulnerable || body.hp <= 0) return;
  const pose = body.data.sparrowPose;
  if (pose) pose.kick = -1;
  g.fx.shockwave(part.x, part.y, 190, 7, .5);
  g.damage(body, body.maxHp * fraction, part.x, part.y, false, 'ink', 'disarm');
}

const Wing: EnemyDef = {
  sprite: 'b_sparrow_wing', hp: 145, score: 6000, drops: 'ink', explosion: 'l',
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
      g.sfx('boss:bronze');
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

// 断供、断柄或开锁后，胸甲无法再合。侧身挣扎时只剩喙下短扇，落回中路可追击。
function* struggle(g: G, parts: SparrowParts, count: number): Co {
  const { body, wings, tail } = parts;
  for (let k = 0; ; k++) {
    const side = k % 2 ? -1 : 1;
    yield* g.wait(.82 / g.difficulty.aggression);
    wind(parts, side, .65);
    spread(g, wings, .28, .88, .57);
    g.fork(tail.tween('offRot', -.46 * side, .68));
    g.fork(body.tween('angle', side * .21, .57));
    yield* body.moveTo(450 + side * 112, 265, .65, 'inOutQuad');
    const beak = body.anchor('beak');
    release(parts);
    g.sfx('boss:bronze', { pan: side * .27, vol: .64 });
    g.fan(beak.x, beak.y, PI / 2 + side * .18, count, 1.15, 155, { shape: 'petal', color: 'magenta' });
    spread(g, wings, -.38, 1, .21);
    g.fork(body.tween('angle', 0, .35));
    g.fork(tail.tween('offRot', 0, .6));
    yield* body.moveBy(0, -50, .25, 'outCubic');
    spread(g, wings, 0, 1, .5);
    yield* body.moveTo(450, 304, .59, 'inOutQuad');
  }
}

// 翼根先提起再压下，三节羽炮从根到尖依次出膛。击断后未出膛的炮和锁线一起熄灭。
function* wingVolley(g: G, parts: SparrowParts): Co {
  const { body, wings, core, tail } = parts;
  for (let k = 0; ; k++) {
    const all = wings.filter(w => !w.dead);
    if (!all.length) {
      chest(core, 2, 1.45, '双翼尽断 · 打红心');
      yield* struggle(g, parts, 5);
      return;
    }
    const both = k % 3 === 2;
    const next = wings[k % 3];
    const active = both ? all : [next.dead ? all[0] : next];
    const side = active.length === 2 ? 0 : active[0].mirror ? 1 : -1;
    const stopped = () => active.every(w => w.dead);
    const charge = .95 * g.difficulty.warn;
    chest(core, 1, .44, '收甲 · 断翼停炮');
    wind(parts, side, charge);
    for (const w of active) {
      w.glow = 2.8;
      w.data.shotArmor = 1.14;
    }
    g.sfx('laser_charge', { pan: side * .55, vol: .52 });
    spread(g, active, .54, .88, charge * .69);
    spread(g, all.filter(w => !active.includes(w)), -.3, .83, charge);
    g.fork(body.tween('angle', -side * .22, charge * .65));
    g.fork(tail.tween('offRot', side * .56, charge));
    yield* body.moveTo(450 + side * 64, 232, charge * .69, 'inOutQuad');
    spread(g, active, .06, 1.06, charge * .31);
    g.fork(body.tween('angle', side * .09, charge * .31));
    yield* body.moveTo(450 + side * 76, 312, charge * .31, 'inQuad');
    if (both && !stopped()) {
      for (const w of active) if (!w.dead) {
        for (const anchor of ['gun1', 'gun3']) {
          const m = w.anchor(anchor);
          g.laser(m.x, m.y, PI / 2, { warn: 1, duration: .5, width: 12, color: 'amber', follow: w, anchor });
        }
      }
      yield* g.until(stopped, g.difficulty.warn + .55);
    }
    release(parts, stopped() ? -1 : 1);
    for (const anchor of ['gun1', 'gun2', 'gun3']) {
      if (stopped()) break;
      if (anchor === 'gun1') g.sfx('boss:bronze', { pan: side * .55 });
      for (const w of active) if (!w.dead) {
        const dir = w.mirror ? 1 : -1;
        if (anchor === 'gun1') g.journal?.event(w.mirror ? '出招 · 右翼炮' : '出招 · 左翼炮');
        const m = w.anchor(anchor);
        g.fx.burst(m.x, m.y, 8, 125, [1.5, .7, .2], .3);
        g.fan(m.x, m.y, PI / 2 + dir * .27, 4, .27, 240, { shape: 'petal', color: 'amber', size: 10 });
      }
      yield* g.wait(.11);
    }
    for (const w of active) {
      w.glow = 1;
      w.data.shotArmor = undefined;
    }
    spread(g, wings, stopped() ? -.62 : .44, .87, .24);
    g.fork(body.tween('angle', stopped() ? -side * .32 : 0, .28));
    g.fork(tail.tween('offRot', -side * .24, .46));
    chest(core, 2, stopped() ? 1.45 : 1.08, stopped() ? '断翼露心 · 反击' : '收翼 · 打红心');
    yield* body.moveBy(-side * 62, stopped() ? -98 : -62, .31, 'outCubic');
    spread(g, wings, 0, 1, .48);
    g.fork(body.tween('angle', 0, .54));
    yield* body.moveTo(450, 287, .58);
    yield* g.wait(.61 / g.difficulty.aggression);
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
function* cutSupply(g: G, parts: SparrowParts): Co {
  const { body, wings, core, tail } = parts;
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
      wind(parts, 0, .62);
      spread(g, wings, .42, .9, .56);
      g.fork(tail.tween('scaleX', 1.27, .58));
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
      // 两肩起落压动供墨桩。光柱与帆的终点锁定期间，机身保持在原列。
      wind(parts, 0, warn);
      spread(g, wings, .55, .86, warn);
      g.fork(tail.tween('scaleX', 1.36, warn));
      g.fork((function* (): Co {
        yield* g.until(empty, warn);
        if (empty()) return;
        release(parts);
        spread(g, wings, -.36, 1.02, .22);
        g.fork(tail.tween('scaleX', .62, .38));
        g.journal?.event('出招 · 三桩落光');
      })());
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
    release(parts, -1);
    spread(g, wings, -.54, .8, .32);
    g.fork(tail.tween('scaleX', 1, .4));
    chest(core, 2, 1.15, '供墨中断 · 打红心');
    g.fx.shockwave(core.x, core.y, 330, 8, .5);
    yield* body.moveBy(0, 76, .5, 'outBack');
    yield* struggle(g, parts, 5);
  } finally {
    body.data.hudHint = undefined;
    if (boat && !boat.dead) g.remove(boat);
    for (const p of pillars) if (!p.dead) g.remove(p);
  }
}

// 青线给出诱饵位置。瞄准后锁死玩家旧位置，见红再横移。失手时留在原侧再试。
function* baitDive(g: G, parts: SparrowParts): Co {
  const { body, wings, core, tail } = parts;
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
      const side = x < 450 ? -1 : 1;
      spread(g, wings, .42, 1.04, .65);
      g.fork(tail.tween('offRot', side * .55, .64));
      g.fork(body.tween('angle', -side * .2, .55));
      g.fork(tail.tween('scaleX', 1.24, .6));
      yield* body.moveTo(450 - side * 82, 252, .66, 'inOutQuad');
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
      wind(parts, Math.sign(route - 450), warn);
      g.fork(body.tween('angle', 0, warn * .84));
      g.fork(tail.tween('offRot', 0, warn));
      spread(g, wings, .88, .58, warn);
      g.fork(tail.tween('scaleX', .36, warn));
      yield* body.moveTo(route, 195, warn);
      release(parts);
      g.sfx('metamorph_dive', { pan: (route - 450) / 510, vol: .67 });
      g.journal?.event('出招 · 俯冲');
      // 鸟喙撞向桩顶。红线仍指向旧机位，临门一闪才有反击距离。
      const beak = body.info.anchors.beak[1];
      yield* body.moveTo(hit ? x : route, post.y - beak, .34, 'inQuad');
      post.data.cue = undefined;
      spread(g, wings, -.35, .9, .24);
      g.fx.impulse?.(0, 9);
      if (hit) {
        release(parts, -1);
        g.fork(tail.tween('scaleX', 1.36, .35, 'outBack'));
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
        spread(g, wings, -.61, .71, .63);
        g.fork(tail.tween('offRot', side * .45, .75));
        yield* body.moveBy(-side * 54, 45, 1.45, 'inOutQuad');
        yield* g.wait(.3);
        x = 900 - x;
      } else {
        chest(core, 0, 1, '再引一次');
        g.fx.shockwave(route, post.y, 175, 6, .38);
        g.fan(route, post.y, PI / 2, 9, 1.6, 180, { shape: 'crystal', color: 'amber' });
        g.fork(body.tween('angle', side * .31, .46));
        yield* body.moveBy(0, -82, .54);
        yield* g.wait(.34);
      }
    } finally {
      attack?.kill();
      if (!post.dead) g.remove(post);
    }
  }
}

// 尾羽翻到胸前，柄、扇骨和光刃绕同一支点旋转。断翼侧挥空，断柄立即停刀。
function* swordSweep(g: G, parts: SparrowParts): Co {
  const { body, wings, core, tail } = parts;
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
        const dir = wing.mirror ? 1 : -1;
        wing.glow = 2.6;
        chest(core, 1, .58, '收甲 · 打剑柄');
        const end = wing.mirror ? -.92 : .92;
        // 从边缘退到中线另一侧需约 1.06 秒。先亮出整片扫区，给换边留出反应时间。
        const windup = 1.45, warn = windup * g.difficulty.warn;
        const duration = .94;
        wind(parts, dir, warn);
        spread(g, [wing], .57, .83, warn);
        spread(g, [wings[(k + 1) % 2]], -.29, 1.02, warn);
        const startY = body.y;
        const beam = g.laser(hilt.x, hilt.y, PI / 2, { warn: windup, duration, width: 16, color: 'amber', follow: hilt });
        body.data.hudHint = end > 0 ? '剑扫左侧，往右躲' : '剑扫右侧，往左躲';
        hilt.data.cue = 'swordSweep';
        hilt.data.sweep = { arm, end, warn, start: g.t - g.dt };
        for (let t = 0; t < warn + duration && !hilt.dead && !wing.dead; t += g.dt) {
          const travel = Math.max(0, (t - warn) / duration);
          // 只在剑仍连着尾轴时前压，破招当帧停止平移。
          body.y = t < warn ? 202 + (startY - 202) * (1 - t / warn) ** 2
            : 202 + 61 * (1 - Math.max(0, 1 - travel * 2.2) ** 3);
          if (travel > 0 && parts.pose.windTime) {
            release(parts);
            g.sfx('slash', { pan: dir * .58 });
            g.journal?.event(dir < 0 ? '出招 · 左扫' : '出招 · 右扫');
            spread(g, wings, -.42, 1, .32);
          }
          const angle = end * travel * travel;
          pose(angle);
          beam.angle = PI / 2 + angle;
          yield;
        }
        body.data.hudHint = hilt.data.cue = undefined;
        wing.glow = 1;
        beam.kill();
        if (hilt.dead || wing.dead) release(parts, -1);
        spread(g, wings, 0, 1, .43);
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
        const side = wing.mirror ? 1 : -1;
        wind(parts, side, .34);
        for (let t = 0; t < .72 && !hilt.dead; t += g.dt) {
          if (t >= .34 && parts.pose.windTime) {
            release(parts, -1);
            g.fx.burst(hilt.x, hilt.y, 9, 98, [1.5, .72, .26], .24);
            g.fan(hilt.x, hilt.y, PI / 2, 5, 1.3, 150, { shape: 'petal', color: 'magenta' });
          }
          pose(-side * .52 * Math.sin(PI * t / .72));
          yield;
        }
        pose(0);
      }
      if (!hilt.dead) yield* g.wait(.72 / g.difficulty.aggression);
    }
    chest(core, 2, 1.38, '剑势已断 · 打红心');
    release(parts, -1);
    spread(g, wings, -.55, .84, .32);
    g.fork(tail.tween('scaleY', .35, .26));
    g.fork(tail.tween('offRot', 0, .44));
    yield* tail.tween('offY', body.info.anchors.tail[1], .46);
    yield* struggle(g, parts, 5);
  } finally {
    body.data.hudHint = undefined;
    if (!hilt.dead) g.remove(hilt);
  }
}

// 双扣换边时，一扣沿途落珠封住中线，另一扣到外侧才开扇。拆掉任一扣就断掉整排。
function* openLocks(g: G, [fan, row]: Enemy[], gap: number): Co {
  const count = Math.round(9 * g.difficulty.count);
  const clear = (lock: Enemy) => Math.hypot(lock.x - g.player.x, lock.y - g.player.y) > 120;
  g.sfx('boss:bronze', { pan: -gap * .3 });
  // 贴身处不出弹。先慢后快，给下一次横移留出时间。
  // 一羽落在上一轮留下的安全列，简单模式减少总数时仍需换边。
  const crossing = 90 / 214;
  for (let t = 0, i = 0; i < count; i++) {
    const at = i === Math.round((count - 1) * crossing) ? crossing : i / (count - 1);
    for (; t < .55 * at; t += g.dt) yield;
    if (row.dead || fan.dead) return;
    if (clear(row)) g.shoot(row.x, row.y, PI / 2, 250,
      { shape: 'petal', size: 13, color: 'magenta', accel: 110 });
  }
  if (clear(fan)) g.fan(fan.x, fan.y, PI / 2 - gap * .45, 9, .9, 280,
    { shape: 'petal', size: 11, color: 'magenta' });
}

function* pairedLocks(g: G, parts: SparrowParts): Co {
  const { body, wings, core, tail } = parts;
  const locks = [-1, 1].map(side => mark(g.attach(body, Latch, [side * 214, 210]), 'purple', '锁扣', body));
  try {
    const interval = 1.25 * g.difficulty.warn;
    const gearStart = core.offRot;
    chest(core, 1, .56, '双扣合拢时画圈');
    for (let k = 0; locks.some(l => !l.dead); k++) {
      // 本轮合拢中途拆扣，剩下的一扣等下一轮才独自出招。
      const paired = locks.every(l => !l.dead);
      wind(parts, k % 2 ? -1 : 1, interval);
      spread(g, wings, -.58, .57, interval);
      g.fork(tail.tween('scaleX', 1.41, interval));
      g.fork(body.moveTo(450, 232, interval, 'inOutQuad'));
      body.data.latches = locks;
      for (let t = 0; t < interval && locks.some(l => !l.dead); t += g.dt) {
        const angle = (k + .5 * t / interval) * PI;
        core.offRot = gearStart + angle;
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
      if (locks.every(l => l.dead)) break;
      release(parts, paired && locks.some(l => l.dead) ? -1 : 1);
      g.fork(core.tween('offRot', gearStart + (k + 1) * PI, .55));
      spread(g, wings, .36, 1.06, .26);
      g.fork(tail.tween('scaleX', .71, .42));
      g.fork(body.moveTo(450, 276, .36));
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
    release(parts, -1);
    spread(g, wings, -.45, .81, .31);
    g.fork(tail.tween('scaleX', 1, .46));
    yield* struggle(g, parts, 3);
  } finally {
    body.data.latches = undefined;
    for (const lock of locks) if (!lock.dead) g.remove(lock);
  }
}

// 第一轮追旧机位，第二轮分流让出中缝。快慢两排共用预警时的方向，可以一笔圈回。
function* finalVolley(g: G, parts: SparrowParts): Co {
  const { body, wings, core, tail } = parts;
  // 只有飞回来的金矢真正撞上胸甲，才会把下一拍反压回去。擦到翼尖照常扣翼血。
  let returned = false;
  body.data.applyDamage = (amount: number, _source: string, _x: number, _y: number, kind: HitKind) => {
    body.hp -= amount;
    if (kind === 'counter') returned = true;
  };
  try {
    for (let k = 0; ; k++) {
      const split = k % 2 === 1;
      chest(core, 1, .62, '收甲 · 圈住紫弹反击');
      const side = split ? 1 : -1;
      wind(parts, side, 1.4);
      spread(g, wings, split ? .44 : -.52, split ? 1.04 : .72, .7);
      g.fork(body.tween('angle', 0, .67));
      g.fork(tail.tween('scaleX', split ? .54 : 1.3, .7));
      g.fork(tail.tween('offRot', -side * .58, .72));
      yield* body.moveTo(k % 2 ? 545 : 355, 245, .8);
      const beak = body.anchor('beak');
      const aim = g.aim(beak.x, beak.y);
      body.data.weakLabel = split ? '留在中缝 · 圈弹反击' : '横移 · 圈弹反击';
      for (const dx of split ? [-42, 42] : [0]) {
        g.fx.charge(beak.x + dx, beak.y, split ? 44 : 80, .58, [1.5, .3, .95]);
      }
      yield* g.wait(.6);
      release(parts);
      spread(g, wings, split ? -.52 : .48, split ? .72 : 1.02, .32);
      g.fork(tail.tween('offRot', side * .33, .5));
      g.sfx('boss:bronze');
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
      g.fork(body.tween('angle', side * .23, .31));
      yield* body.moveBy(side * 43, -54, .3);
      yield* g.until(() => returned, .83 / g.difficulty.aggression);
      if (returned) {
        release(parts, -1);
        chest(core, 2, 1.65, '返光倒转 · 追红心');
        g.journal?.event('金矢逆转机心');
        g.sfx('counter_success');
        g.fx.shockwave(core.x, core.y, 198, 6, .46);
        spread(g, wings, -.62, .76, .32);
        g.fork(body.tween('angle', -side * .31, .36, 'outBack'));
        yield* body.moveTo(450, 342, .62, 'outBack');
        yield* g.wait(.87);
        returned = false;
      }
    }
  } finally {
    body.data.applyDamage = undefined;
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
    const pose = e.data.sparrowPose = { load: 0, kick: 0, side: 0, windTime: 0 };
    const parts = { body: e, wings, tail, core, pose };
    const phase = (opts: PhaseOpts, attack: (g: G, parts: SparrowParts) => Co) =>
      g.phase(e, opts, function* () {
        // 只记开招时的残血。此招内新拆的翼要留给重练时再打。
        g.chapterPath.sparrowWingHp = wings.map(w => w.dead ? 0 : w.hp);
        g.fork(guardBack(g, tail));
        g.fork(ratchet(g, parts));
        try {
          yield* attack(g, parts);
        } finally {
          // 击破和超时都会取消阶段协程，下一招与交心演出不沿用上一次收甲。
          release(parts, 0);
          pose.side = 0;
          for (const w of wings) w.data.shotArmor = undefined;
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
      yield* phase({ hp: 1460, time: 42, name: '铜翼开屏' }, wingVolley);
    }
    if (start <= 2) {
      heart(core, 0);
      for (const w of wings) w.glow = 1;
      spread(g, wings, .08, 1, .5);
      g.fork(tail.tween('offRot', 0, .5));
      g.fork(e.tween('angle', 0, .5));
      yield* e.moveTo(450, 225, .55);
      e.data.weakWeapon = 'purple';
      yield* phase({ hp: 1550, time: 40, name: '三桩封渡' }, cutSupply);
    }
    if (start <= 3) {
      e.data.weakWeapon = 'blue';
      yield* phase({ hp: 1640, time: 42, name: '俯冲' }, baitDive);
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
      yield* phase({ hp: 1520, time: 44, name: '尾剑横江' }, swordSweep);
    }
    if (start <= 5) {
      sayLine(g, 'M1-TQ-SHY', { spaced: true });
      for (const w of wings) w.glow = 1;
      spread(g, wings, 0, 1, .55);
      g.fork(e.tween('angle', 0, .48));
      g.fork(tail.tween('offRot', 0, .55));
      g.fork(tail.tween('offY', tailRoot, .55));
      g.fork(tail.tween('scaleX', 1, .55));
      g.fork(tail.tween('scaleY', 1, .55));
      yield* e.moveTo(450, 245, .58);
      e.data.weakWeapon = 'purple';
      yield* phase({ hp: 1420, time: 38, name: '旧友解甲' }, pairedLocks);
    }
    e.data.weakWeapon = 'purple';
    e.data.finalLock = e;
    const broken = yield* phase({ hp: 1310, time: 39, name: '返光' }, finalVolley);
    e.data.exhausted = !broken;

    // 胸核从原挂点脱出。重画时保留同一枚齿轮。
    e.data.finalStroke = true;
    e.invulnerable = true;
    e.data.weakWeapon = e.data.weakLabel = undefined;
    for (const w of wings) {
      w.invulnerable = true;
      w.data.weakWeapon = w.data.weakLabel = undefined;
    }
    g.fork(e.tween('angle', 0, .43));
    g.fork(tail.tween('offRot', 0, .45));
    g.fork(tail.tween('scaleX', 1, .46));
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

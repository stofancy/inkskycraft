import type { Co, G } from '../game/api';
import type { Enemy } from '../game/enemy';
import { clearShot, STAGE2_ENEMIES } from './stage2_enemies';
import type { Escort } from './stage2_rescue';

type Kind = keyof typeof STAGE2_ENEMIES;
export interface HaulWave {
  haul: 'cast' | 'turn' | 'return' | 'out';
  bodies: number;
  main: Kind;
  leader: Kind;
}
export interface Haul {
  side: number;
  endX: number;
  prize: 'missile' | 'bomb';
  timeLeft: number;
  sweep: number;
  lineY: number;
  caught: number;
}
export const FLOAT_RADIUS = 42;

// 两个弯道各有一对前锋。第一弯交叉掠射，出弯时沿两岸下压，打破灯船即可消弹。
function* broadside(g: G, e: Enemy, dir: number, turn: boolean): Co {
  e.glow = 2;
  yield* g.wait(.46 * g.difficulty.warn);
  e.glow = 1;
  if (e.data.decorative || !clearShot(e, g)) return;
  g.shoot(e.x, e.y, Math.PI/2 + dir * (turn ? .5 : -.15), 304, {
    shape: turn ? 'crystal' : 'rice', color: turn ? 'cyan' : 'amber', size: 11, life: 4,
  });
}

// 两翼贴水入场，船头已经在江面上。起飞后直穿对岸，不等上一只离场才放下一只。
function launch(g: G, wave: HaulWave, side: number, casting: boolean) {
  const count = Math.round(wave.bodies * g.difficulty.quantity);
  return Array.from({ length: count }, (_, i) => {
    const kind = i ? wave.main : wave.leader;
    const dir = i % 2 ? side : -side;
    const row = Math.floor((i - 1) / 2);
    const x = i ? 450 + dir * (392 + row * 26) : 450 + (casting ? 0 : side * 238);
    const y = i ? 323 - row * 50 : 178;
    return g.spawn({ ...STAGE2_ENEMIES[kind], ai: undefined }, x, y, e => {
      e.data.contentRole = 'normal';
      e.data.enemyType = kind;
      if (i) {
        if (kind === 'belleel') e.scaleX = e.scaleY = .74;
        e.vx = -dir * (casting ? 178 : 330);
        e.vy = (casting ? 74 : 125) + dir * 32;
        e.angle = Math.atan2(-e.vx, e.vy);
        if (!casting && row === 0) e.run(broadside(g, e, dir, wave.haul === 'turn'));
      } else {
        e.scaleX = e.scaleY = 1.35;
        e.data.weakWeapon = casting ? 'purple' : 'red';
        e.vy = e.def.ground ? 0 : 72;
      }
    });
  });
}

// 船工守住一头，机翼把另一头带过江。松弛时索在水下，绷紧后整张网向上游卷起。
function* cast(g: G, boat: Enemy, side: number, fleet: Enemy[], returning: boolean): Co {
  const duration = (returning ? 2.15 : 2.65) * g.difficulty.warn;
  const net: Haul = {
    side, endX: 450 - side * 218, prize: returning ? 'bomb' : 'missile',
    timeLeft: 1, sweep: 0, lineY: 642, caught: 0,
  };
  // 船工重新放网时捞走上个弯道的残弹，第二次横渡仍可按原路线进行。
  if (returning) g.clearBullets(false);
  boat.data.cue = 'haul';
  boat.data.net = net;
  boat.mirror = side > 0;
  boat.run(boat.moveTo(450 + side * 336, net.lineY, .5));
  const bank = side < 0 ? '右' : '左';
  g.caption('青璃', returning ? '再拉一网！这回捞泼墨！' : `船工拉住了！带着索头飞到${bank}岸！`, duration);
  const start = g.t;
  while (g.t - start < duration) {
    net.timeLeft = 1 - (g.t - start) / duration;
    if (g.player.alive && (g.player.x - net.endX) * side <= FLOAT_RADIUS) {
      g.sfx('counter_success');
      g.clearBullets(true);
      g.drop(net.prize, g.player.x, g.player.y);
      g.fx.shockwave(net.endX, net.lineY, 225, 5, .42);
      const release = g.t;
      do {
        net.sweep = Math.min(1, (g.t - release) / .62);
        net.lineY = 642 - 578 * net.sweep;
        for (const n of fleet) if (!n.dead && n.y >= net.lineY && Math.abs(n.x - 450) <= 415) {
          g.damage(n, n.hp, n.x, n.y, true, 'ink');
          net.caught++;
        }
        yield;
      } while (net.sweep < 1);
      break;
    }
    yield;
  }
  // 得失提示随船过弯，不拦住下一个入口。
  if (!net.sweep) g.caption('青璃', returning ? '索滑脱了，靠岸避开追船！' : '索松了！下个弯道再来！', 1.8);
  net.timeLeft = 0;
  boat.run((function*(): Co {
    yield* g.wait(.61);
    if (boat.data.net === net) boat.data.cue = boat.data.net = undefined;
  })());
}

export function* haul(g: G, wave: HaulWave, escort?: Escort): Co {
  const { haul } = wave;
  const casting = haul === 'cast' || haul === 'return';
  const side = haul === 'cast' && escort ? escort.side : g.player.x < 450 ? -1 : 1;
  const start = g.t;
  const fleet = launch(g, wave, side, casting);
  const boat = escort?.boat;
  if (casting && boat) {
    yield* cast(g, boat, side, fleet, haul === 'return');
    boat.mirror = side > 0;
    if (haul === 'return') {
      boat.vy = 275;
      boat.run(boat.tween('alpha', 0, 1));
    } else boat.run(boat.moveTo(450, 585, 1));
  } else {
    // 拦截船在两队之间交叉冲出。预警指向此刻的机位，打掉船头即可收掉光束。
    const head = fleet[0];
    g.laser(head.x, head.y, g.aim(head.x, head.y), {
      follow: head, warn: 1.46, duration: .35, width: 12, color: 'red',
    });
  }
  yield* g.until(() => fleet.every(n => n.dead) || g.t - start >= 3.4, 3.4);
  for (const n of fleet) if (!n.dead) {
    n.data.decorative = true;
    n.run((function*(): Co {
      yield* n.tween('alpha', 0, .31);
      g.remove(n);
    })());
  }
  if (boat && haul === 'out') g.remove(boat);
}

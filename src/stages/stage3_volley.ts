import type { Co, G } from '../game/api';
import type { Enemy, EnemyDef } from '../game/enemy';

export const CATCH_RADIUS = 92;
export interface Bolt {
  side: number;
  bank: boolean;
  progress: number;
  arc: { x: number; y: number }[];
  hitAt?: number;
}

// 云蛛斜掷，雷鳐那一球会先撞云壁再反弹。预告线和雷珠共用轨迹。
export function boltPath(bolt: Bolt, t: number) {
  const dx = bolt.bank ? 230 - 665 * Math.abs(t - .26) : 270 * Math.sin(t * 2.08);
  return { x: 450 + bolt.side * dx, y: 265 + 905 * t };
}

export function* returnBolt(g: G, bank: boolean, count: number, leader: EnemyDef,
  wings: [EnemyDef, EnemyDef], index: number): Co {
  const side = (g.player.x < 450 ? 1 : -1) * (bank ? -1 : 1);
  const bolt: Bolt = { bank, side, progress: 0, arc: [] };
  const origin = boltPath(bolt, 0);
  const ball = g.spawn({ sprite: 's3_node', hp: 1, noCollide: true }, origin.x, origin.y, e => {
    e.data.contentRole = 'prop';
    e.data.decorative = true;
    e.data.cue = 'bolt';
    e.data.bolt = bolt;
    e.alpha = 0;
  });
  const group = Array.from({ length: count }, (_, i) => {
    const dir = i % 2 ? side : -side;
    const rank = Math.floor((i - 1) / 2);
    // 尾队稍后从云外切入，截住球时仍有可以反击的活目标。
    const tail = i >= count - 2;
    const x = i ? 450 + dir * (tail ? 569 : 405 + 38 * rank) : origin.x;
    const y = i ? 392 - rank * 86 : 195;
    return g.spawn({ ...(i ? wings[(i - 1) % 2] : leader), ai: undefined }, x, y, e => {
      e.data.contentRole = 'normal';
      e.data.encounter = index;
      e.data.formation = bank ? 'bank' : 'pitch';
      e.vx = -dir * (tail ? 131 : i ? 155 + 32 * rank : 114);
      e.vy = i ? 52 + dir * 21 : 69;
    });
  });
  // 已经放出的雷击只认起手那一刻的机位，接金雷或横移都能化解。
  const time = bank ? 2.25 : 2.5;
  const beam = g.laser(origin.x, origin.y, g.aim(origin.x, origin.y), {
    warn: time, duration: .29, width: 13, color: 'red',
  });
  const duration = time * g.difficulty.warn;
  const start = g.t;
  g.caption('朱雀', bank ? '金雷会折返！迎上去，或躲开红线。' : '飞进金雷，把它反弹回去！', duration);
  while (g.t - start < duration) {
    bolt.progress = (g.t - start) / duration;
    const { x, y } = boltPath(bolt, bolt.progress);
    ball.x = x; ball.y = y;
    if (g.player.alive && Math.hypot(g.player.x - x, g.player.y - y) <= CATCH_RADIUS) {
      bolt.hitAt = g.t;
      beam.kill();
      g.player.ink = Math.min(1, g.player.ink + .25);
      g.sfx('counter_success');
      g.fx.shockwave(x, y, 260, 5, .5);
      for (const n of group) if (!n.dead) {
        bolt.arc.push({ x: n.x, y: n.y });
        g.damage(n, n.hp, n.x, n.y, true, 'ink');
      }
      g.drop('medal', g.player.x, g.player.y);
      yield* g.wait(.46);
      break;
    }
    yield;
  }
  if (bolt.hitAt === undefined) {
    bolt.progress = 1;
    g.fx.burst(ball.x, ball.y, 18, 120, [1.5, .96, .36]);
    yield* g.wait(.3);
  }
  beam.kill();
  g.remove(ball);
  for (const n of group) if (!n.dead) n.vel(-Math.PI / 2 + (n.x < 450 ? -.9 : .9), 570);
}

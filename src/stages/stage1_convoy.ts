import { segDist2 } from '../core/math';
import type { Co, G } from '../game/api';
import type { Enemy, EnemyDef } from '../game/enemy';
import { Convoy } from './stage1_enemies';

const Y = 355, GAP = 148, BRAKE = .98;
export const PHOTO_FALL = 2.3;
const Hauler: EnemyDef = {
  ...Convoy, ai: undefined, hp: 198,
  // 车轮和正面装甲都能中弹。并排的两枚轮毂抵在一起，朱炮中线也能打到。
  hits: [[-59, 0, 17], [59, 0, 17]], radius: 40,
};

export interface ConvoyCue {
  axle?: { left: number; right: number; y: number; cars: Enemy[]; at: number };
  wreck?: { at: number; cut: boolean; x: number[]; dir: number };
  photo?: { at: number; x: number; y: number; endX: number; endY: number };
}

function* salvage(g: G, p: NonNullable<ConvoyCue['photo']>): Co {
  yield* g.wait(PHOTO_FALL);
  g.drop('ink', p.endX, p.endY);
}

// 轴端只有一枚固定销，比中间两车共用的接头更容易撞松。
export function hubLoad(e: Enemy) {
  return Math.min(1, (1 - e.hpFrac) / (e.data.outer ? .1 : .28));
}

// 同一笔穿过两辆车的轮毂就能折断整根轴。落笔预览也调用这里。
export function crossesHub(e: Enemy, pts: readonly number[]) {
  for (let i = 2; i < pts.length; i += 2) {
    if (segDist2(e.x, e.y, pts[i - 2], pts[i - 1], pts[i], pts[i + 1]) <= 42 ** 2) return true;
  }
  return false;
}

function* overturn(g: G, d: ConvoyCue, cars: Enemy[], dir: number, cut: boolean): Co {
  const at = g.t, source = cars[0];
  d.wreck = { at, cut, x: cars.map(e => e.x), dir };
  if (!d.photo) {
    d.photo = { at, x: source.x, y: source.y, endX: source.x < 450 ? 178 : 722, endY: Y + 295 };
    g.fork(salvage(g, d.photo));
  }
  g.sfx(cut ? 'slash' : 'boss_part');
  g.fx.impulse?.(0, cut ? -6 : 5);
  g.fx.shockwave(source.x, Y, 170, 5, .38);
  // 断轴从起笔一侧依次倾覆。连撞则等前车撞到下一辆才动。
  const lanes = cars.map((car, i) => {
    car.data.decorative = true;
    return { car, x: car.x, delay: i * (cut ? .075 : .16) };
  });
  while (cars.some(e => !e.dead)) {
    for (const { car, x, delay } of lanes) {
      const time = g.t - at - delay;
      if (time < 0 || car.dead) continue;
      const t = Math.min(1, time / .4);
      car.x = x + dir * (cut ? 32 * t : 127 * (1 - (1 - t) ** 2));
      car.y = Y + 102 * t * t - (cut ? 45 : 24) * Math.sin(t * Math.PI);
      car.angle = dir * t * (cut ? 2.68 : 1.92);
      car.scaleY = Math.max(.3, Math.abs(Math.cos(t * Math.PI)));
      if (time < g.dt) {
        g.fx.burst(x, Y, 12, 167, [2, 1.35, .45], .34);
        if (!cut && delay) g.sfx('plank', { pan: (x - 450) / 540, vol: .72 });
      }
      if (t === 1) {
        car.data.armorBroken = true;
        g.damage(car, car.hp, car.x, car.y, true, 'ink');
      }
    }
    yield;
  }
}

function* rank(g: G, d: ConvoyCue, index: number, size: number, rear: boolean): Co {
  const start = g.t;
  const cars = Array.from({ length: size }, (_, lane) => {
    const x = 450 + (lane - (size - 1) / 2) * GAP;
    return g.spawn(Hauler, x, -76, e => {
      e.data.contentRole = 'normal';
      e.data.encounter = index;
      e.data.weakWeapon = 'red';
      e.data.rear = rear;
      e.data.outer = lane === 0 || lane === size - 1;
      if (rear) e.hp = e.maxHp = 138;
    });
  });
  // 两排同轨刹停。车队受标记或圈封时仍由同一根轴牵引。
  while (g.t < start + BRAKE) {
    const t = (g.t - start) / BRAKE;
    for (const e of cars) if (!e.dead) e.y = Y - (Y + 76) * (1 - t) ** 2;
    yield;
  }
  for (const e of cars) if (!e.dead) {
    e.y = Y;
    g.fx.burst(e.x, Y, 8, 110, [1.7, .81, .32], .23);
  }
  const at = g.t;
  d.wreck = undefined;
  d.axle = { at, left: cars[0].x - 70, right: cars[size - 1].x + 70, y: Y, cars };
  g.sfx('plank');
  let seen = g.brush.released;
  while (g.t - at < 1.96) {
    const stroke = g.brush.released;
    const hit = stroke !== seen ? cars.filter(e => crossesHub(e, stroke)) : [];
    seen = stroke;
    const cut = hit.length >= 2;
    if (cut) g.brush.landed();
    // 入场时的自动射击总会先打中间。给玩家看清提示、移到两侧的时间。
    const first = cars.findIndex(e => e.dead ||
      (!g.brush.active && g.t - at >= (e.data.outer ? .94 : 1.51) && hubLoad(e) >= 1));
    if (cut || first >= 0) {
      d.axle = undefined;
      // 从外侧撞能推倒全排。打中间只撞开一边，另一边能还击。
      const dir = (cut ? stroke[0] < stroke[stroke.length - 2] : first < size / 2) ? 1 : -1;
      const train = cars.filter((_, i) => cut || (i - first) * dir >= 0);
      yield* overturn(g, d, dir > 0 ? train : train.reverse(), dir, cut);
      break;
    }
    yield;
  }
  if (d.axle?.cars === cars) d.axle = undefined;
  const escape = cars.filter(e => !e.dead);
  if (!escape.length) return;
  for (const e of escape) {
    const bay = e.anchor('bay');
    g.shoot(bay.x, bay.y, rear ? g.aim(bay.x, bay.y) : Math.PI / 2, 200, { shape: 'crystal', color: 'amber' });
  }
  // 放走车队也能追上纸龙，由墨鸢去找原片。
  const leave = g.t;
  const lanes = escape.map(e => e.x);
  while (g.t - leave < .89) {
    const t = (g.t - leave) / .89;
    for (const [i, e] of escape.entries()) if (!e.dead) {
      const dir = lanes[i] < 450 ? -1 : 1;
      e.x = lanes[i] + dir * 590 * t * t;
      e.y = Y + 184 * t;
      e.angle = -dir * t * 1.4;
    }
    yield;
  }
  for (const e of escape) g.remove(e);
}

export function* armoredConvoy(g: G, index: number, count: number): Co {
  // 演出在车队全灭后还要留一会，单独挂在不可碰撞的道具上。
  const packet = g.spawn({ sprite: 'fx_seal', hp: 1, noCollide: true, invulnerable: true }, 450, Y, e => {
    e.alpha = 0;
    e.data.decorative = true;
    e.data.contentRole = 'prop';
    e.data.cue = 'convoy';
  });
  const d: ConvoyCue = packet.data;
  const front = Math.ceil(count / 2);
  g.player.ink = Math.max(.74, g.player.ink);
  g.fork(rank(g, d, index, front, false));
  yield* g.wait(2.17);
  yield* rank(g, d, index, count - front, true);
  if (d.photo) yield* g.wait(Math.max(0, d.photo.at + PHOTO_FALL - g.t));
  g.remove(packet);
}

// 醒狮踩桩。起跳时收头，落桩时点头。每次起跳只取一次落点。
import { clamp } from '../core/math';
import type { Co, G } from '../game/api';
import { signal } from '../art/nine-guide';
import type { Enemy } from '../game/enemy';

function* jump(g: G, e: Enemy, x: number, y: number, height: number, sec: number): Co {
  const sx = e.x, sy = e.y;
  for (let t = 0; t < sec; t += g.dt) {
    const u = t / sec;
    e.x = sx + (x - sx) * u * u * (3 - 2 * u);
    e.y = sy + (y - sy) * u - height * 4 * u * (1 - u);
    e.angle = .18 * Math.sign(x - sx) * Math.sin(2 * Math.PI * u);
    yield;
  }
  e.x = x;
  e.y = y;
  e.angle = 0;
  g.sfx('plank', { pan: (x - 450) / 500, vol: .62 });
  g.fx.burst(x, y + 76, 14, 136, [1.6, .83, .18]);
}

export function* lionDance(g: G, e: Enemy, side: number, counter:()=>void): Co {
  e.stop();
  const glow = e.glow;
  try {
    for (;; side = -side) {
      e.data.hudHint = '抛绣球，横移引开';
      e.data.shotArmor = .72;
      e.frame = 0;
      e.glow = glow;
      yield* jump(g, e, 450 + side * 208, 286, 76, .56);
      const x = e.x, y = e.y + 72, aim = g.aim(x, y);
      const prep = .5 * g.difficulty.warn;
      e.frame = 1;
      g.fx.charge(x, y, 63, prep, [1.9, .56, .13]);
      yield* g.wait(prep);
      e.frame = 2;
      if (g.player.y > y + 155) {
        g.sfx('enemy_shot_big', { vol: .6 });
        g.shoot(x, y, aim, 305, { shape: 'big', color: 'amber', size: 23 });
      }
      yield* g.wait(.22);

      // 凌空换桩，落地时两串彩纸向外散开，留出正对狮头的射击线。
      e.frame = 0;
      e.data.hudHint = '彩纸分开，钻中间';
      e.data.shotArmor = 1;
      yield* jump(g, e, 450 - side * 168, 318, 145, .84);
      g.fx.shockwave(e.x, e.y + 68, 144, 4, .35);
      if (g.player.y > e.y + 238) {
        for (const d of [-1, 1]) {
          g.fan(e.x + d * 49, e.y + 66, Math.PI / 2 - d * .39, 3, .4, 227,
            { shape: 'petal', color: 'red', life: 5.7 });
        }
      }
      yield* g.wait(.32);

      // 狮头半宽 96，贴边锁位时仍把原地机心留在警戒线内。
      const lane = clamp(g.player.x, 96, 804), half = 75;
      const mark = e.data.lastSealedAt;
      const warn = .9 * g.difficulty.warn;
      e.data.hudHint = '横移躲咬，或圈狮头';
      signal(e, { kind: 'lion', x: lane, half, from: g.t, until: g.t + .6 + warn });
      try {
        yield* jump(g, e, lane, 302, 92, .6);
        e.frame = 1;
        e.data.charging = true;
        e.data.shotArmor = .64;
        if (e.data.lastSealedAt === mark) {
          g.fx.charge(lane, 655, 77, warn, [1.8, .38, .12]);
          for (const frame of e.moveBy(0, -54, warn, 'outQuad')) {
            if (e.data.lastSealedAt !== mark) break;
            yield frame;
          }
        }
      } finally {
        // 换桩或抬头时一笔致死也算破招，起扑后的圈封不再补记。
        if (e.data.lastSealedAt !== mark) counter();
        signal(e);
        e.data.charging = false;
      }
      e.frame = 2;
      const stopped = e.data.lastSealedAt !== mark;
      if (stopped) {
        g.fx.clearCharges();
        g.sfx('counter_success');
        yield* e.moveBy(0, 58, .16);
      } else {
        g.sfx('rush', { vol: .62 });
        yield* e.moveTo(lane, 586, .37, 'inQuad');
      }
      // 诱它扑空就没有追球，能立刻回中。贴身时只保留机体碰撞。
      const outside = Math.abs(g.player.x - lane) >= half;
      const caught = !stopped && !outside && g.player.y > 835;
      const evaded = !stopped && outside && g.player.alive;
      if (evaded) counter();
      if (caught) g.shoot(lane, 655, Math.PI / 2, 360, { shape: 'big', size: 19, color: 'gold' });
      e.data.hudHint = stopped ? '封住了，打狮口' : evaded ? '扑空了，打狮口'
        : caught ? '闪过金球，打狮口' : '横移出线，引它扑空';
      e.data.shotArmor = caught ? 1.05 : 1.65;
      e.glow = 2.3;
      g.fx.shockwave(e.x, e.y + 70, 165, 6, .38);
      g.fx.burst(e.x, e.y + 65, 24, 170, [1.9, 1.25, .3]);
      yield* e.moveBy(0, -42, stopped ? 1.9 : 1.38, 'outQuad');
    }
  } finally {
    e.frame = e.angle = 0;
    e.glow = glow;
    e.data.shotArmor = e.data.hudHint = e.data.charging = undefined;
  }
}

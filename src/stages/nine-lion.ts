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

// 双炮保留原来的绣球和两侧彩纸。
function* brocadeBall(g: G, e: Enemy, side: number): Co {
  e.data.hudHint = '抛绣球，横移引开';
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
}

// 三环同时压下来。金环占住旧机位，紫环留一宽一窄两口，狮头跳到宽口上方。
function* threeRings(g: G, e: Enemy, side: number): Co {
  const x = clamp(g.player.x, 32, 868);
  const d = x < 280 ? 1 : x > 620 ? -1 : side;
  const gap = x + d * 120;
  // 贴边时把窄口放到远端，避免第三只环落到屏外。
  const near = x - d * 104;
  const posts = [x, x + d * 240, near < 32 || near > 868 ? x + d * 344 : near];
  const y = 425, speed = 510;
  const prep = .68 * g.difficulty.warn, fall = (1230 - y) / (speed * g.difficulty.speed);
  e.data.hudHint = '三环，躲进青箭间';
  signal(e, { kind: 'gate', x: gap, from: g.t, until: g.t + .48 + prep + fall });
  try {
    yield* jump(g, e, clamp(x, 112, 788), 296, 65, .48);
    e.frame = 1;
    for (const px of posts) g.fx.charge(px, y, 48, prep, px === x ? [2, .84, .2] : [1.5, .32, 1.6]);
    yield* e.moveBy(0, -72, prep, 'inOutQuad');
    e.frame = 2;
    e.data.shotArmor = 1;
    if (g.player.alive && g.player.y > y + 175) {
      g.sfx('enemy_shot_big', { vol: .62 });
      for (const px of posts) {
        g.shoot(px, y, Math.PI / 2, speed, { shape: 'ring', color: px === x ? 'gold' : 'magenta', size: 30 });
      }
    }
    yield* jump(g, e, gap, 306, 72, .64);
    e.frame = 0;
    // 三环过底再锁定扑咬列，避免引扑时要横穿同一排环。
    yield* e.moveBy(0, -36, fall - .64, 'outQuad');
  } finally {
    signal(e);
  }
}

// 铜铃两响各记一次机位。第一响快落，第二响蓄得更久，留出折返时间。
function* bellBeats(g: G, e: Enemy, side: number): Co {
  const first = clamp(g.player.x, 32, 868), y = 420;
  e.data.hudHint = '一响横移，二响折返';
  for (const beat of [0, 1]) {
    const x = beat ? clamp(g.player.x, 32, 868) : first;
    const prep = (beat ? .75 : .55) * g.difficulty.warn, speed = beat ? 560 : 650;
    e.frame = 1;
    g.fx.charge(x, y, 62, prep, [2, .82, .18]);
    yield* jump(g, e, clamp(x + (beat ? -side : side) * 65, 112, 788), 298, beat ? 110 : 55, prep);
    e.frame = 2;
    g.sfx('boss:bronze', { pan: (x - 450) / 500, vol: .8 });
    g.fx.shockwave(x, y, 92, 3, .32);
    if (g.player.alive && g.player.y > y + 175) {
      g.shoot(x, y, Math.PI / 2, speed, { shape: 'big', color: beat ? 'gold' : 'amber', size: 26 });
    }
    e.data.shotArmor = 1;
    if (beat) e.data.hudHint = Math.abs(first - x) > 60 ? '二响，折回原位' : '二响，横移躲球';
    // 首球经过半场再记第二次站位。末球越过底边才提示横移引扑。
    const fall = ((beat ? 1230 : 900) - y) / (speed * g.difficulty.speed);
    yield* e.moveBy(0, -35, .22, 'outQuad');
    e.frame = 0;
    yield* e.moveBy(0, -43, fall - .22, 'inOutQuad');
  }
}

export function* lionDance(g: G, e: Enemy, side: number, counter: () => void, rank?: string): Co {
  const opening = rank === '三环' ? threeRings : rank === '铜铃' ? bellBeats : brocadeBall;
  e.stop();
  const glow = e.glow;
  try {
    for (;; side = -side) {
      e.data.shotArmor = .72;
      e.frame = 0;
      e.glow = glow;
      yield* opening(g, e, side);

      // 狮头半宽 96，贴边锁位时仍把原地机心留在警戒线内。
      const lane = clamp(g.player.x, 96, 804), half = 75;
      const flight = g.player.flight;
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
        g.sfx('boss:lion', { pan: (lane - 450) / 530 });
        yield* e.moveTo(lane, 586, .37, 'inQuad');
        g.sfx('boss:jaws', { pan: (lane - 450) / 530 });
      }
      // 诱它扑空就没有追球，能立刻回中。贴身时只保留机体碰撞。
      const outside = Math.abs(g.player.x - lane) >= half;
      const caught = !stopped && !outside && g.player.y > 835;
      const evaded = !stopped && outside && flight > 0 && g.player.flight === flight;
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

// 封印完成后，守护者带着原来的骨骼和挂点离场。
import { clamp, TAU } from '../core/math';
import type { Co } from '../core/tasks';
import { PK } from '../gl/particles';
import type { Enemy, EnemyDef } from './enemy';
import type { World } from './world';

type Departure = NonNullable<NonNullable<EnemyDef['boss']>['departure']>;

function ease(x: number) {
  const k = clamp(x, 0, 1);
  return k * k * (3 - 2 * k);
}

// 涟漪贴着水面扩开，水线上的白沫稍晚出现，盖住收拢的贝壳。
function wake(w: World, x: number, y: number) {
  w.fx.shockwave(x, y, 342, 5, 1.1);
  for (let i = 0; i < 3; ++i) {
    const n = Math.round((115 - 20 * i) * w.fx.density);
    for (let j = 0; j < n; ++j) {
      const a = TAU * j / n, c = Math.cos(a), s = Math.sin(a);
      w.r.partHigh.emitRaw(x + c * 50, y + s * 13, c * 395, s * 91, 1.44, 1.05, 0,
        w.fx.rng.range(3, 7), 1, a, 0, .48, 1.52, 1.56, .91, .2, .6, .88, PK.Dot, .22 * i);
    }
  }
}

export function* returnGuardian(w: World, body: Enemy, kind: Departure): Co {
  const x = body.x, y = body.y, dive = kind === 'dive', lift = kind === 'lift';
  const tired = kind === 'flight' && body.data.exhausted;
  const parts = [body, ...body.children.filter(e => !e.dead)].map(e => {
    e.stop();
    e.invulnerable = e.data.decorative = true;
    e.data.weakWeapon = e.data.weakLabel = undefined;
    e.sealed = e.hitShake = e.flash = 0;
    return {e, sx: e.scaleX, sy: e.scaleY, alpha: e.alpha, angle: e.offRot, wing: e.def.sprite.endsWith('_wing')};
  });
  const duration = lift ? 2.65 : 2.3;
  let elapsed = 0, release = false, dust = 0;
  while (elapsed < duration) {
    const t = elapsed / duration, rise = ease((t - .21) / .79);
    const bow = Math.sin(Math.PI * ease(t / .58));
    if (dive) {
      body.y = y - 26 * bow + 118 * rise;
    } else if (lift) {
      body.y = y + 44 * bow - 326 * rise;
    } else if (tired) {
      // 余力只够滑翔。先向下沉，迎着新生的光羽缓缓爬升。
      const bank = ease(t / .77);
      body.x = x - 236 * bank + 95 * rise;
      body.y = y + 48 * bow - 426 * rise;
      body.angle = 2.84 * bank;
    } else {
      // 朝下俯冲、侧倾回旋，掉头向右上方飞出画面。
      const turn = ease(t / .72);
      body.x = x - 158 * turn + 336 * rise * rise;
      body.y = y + 183 * Math.sin(Math.PI * turn) - 398 * rise * rise;
      body.angle = Math.PI * turn + .43 * rise;
    }
    const scale = dive ? 1 - .75 * rise : 1 + .05 * bow - (lift ? .94 : .8) * rise;
    const alpha = 1 - ease((t - (dive ? .32 : .64)) / .34);
    for (const {e, sx, sy, alpha: base, angle, wing} of parts) {
      e.scaleX = sx * scale;
      e.scaleY = sy * scale * (dive ? 1 - .68 * rise : 1);
      e.alpha = base * alpha;
      const side = e.mirror ? 1 : -1;
      if (wing) {
        const beat = tired ? .43 * Math.sin(t * TAU) : Math.sin(t * TAU * (lift ? 1.65 : 2.4));
        e.offRot = angle * (1 - rise) + side * .38 * beat;
        e.scaleX *= 1 - .26 * Math.max(beat, 0);
      } else if (e.def.sprite.endsWith('_shell')) {
        e.offRot = angle + side * .68 * ease(t * 2.4);
        e.alpha += (1 - base) * bow * alpha;
      }
    }
    if (!release && t >= .26) {
      release = true;
      w.audio.sfx(dive ? 'item_ink' : tired ? 'boss:paper_wind' : 'rush', {vol: dive ? .94 : .62});
      if (dive) wake(w, x, y + 88);
      else if (!tired) w.fx.shockwave(body.x, body.y, 480, 5, .92);
    }
    if (release && !dive && t < .89) {
      dust += w.dt * w.fx.density * (lift ? 150 : tired ? 28 : 90);
      while (dust >= 1) {
        dust--;
        const side = w.fx.rng.range(-1, 1);
        const px = lift ? x + side * 398 : body.x + side * scale * 216;
        const py = lift ? w.fx.rng.range(460, 1110) : body.y;
        w.r.partHigh.emitRaw(px, py, side * (lift ? -104 : 122), lift ? -w.fx.rng.range(320, 675) : 188,
          1.55, .4, lift ? -34 : 84, 5, 2, side, 5 * side, 1.8, 1.1, .32, .95, 1.2, .56, .11, lift ? PK.Ember : PK.Leaf);
      }
    }
    yield;
    elapsed += w.dt;
  }
}

export interface Writ {
  kind: 'deed' | 'pledge';
  x: number;
  y: number;
  t: number;
}

/** 塔心裂开或鼓心落地后才交卷。转入下一波前，收卷追到纸鸢此刻的位置。 */
export function* deliverWrit(w: World, body: Enemy, page: Writ): Co {
  const tower = page.kind === 'deed', x = body.x, y = body.y;
  const side = x < 450 ? -1 : 1;
  const parts = [body, ...body.children.filter(c => !c.dead)];
  for (const c of parts) {
    c.stop();
    c.invulnerable = c.data.decorative = true;
    c.data.cue = c.data.weakWeapon = c.data.weakLabel = undefined;
    c.hitShake = c.sealed = c.flash = 0;
  }
  body.data.cue = 'writ';
  w.sfx(tower ? 'boss:hinge' : 'boss:drum', { pan: (page.x-450)/590, vol: .86 });
  if (!tower) w.caption('雷公', '看原签。下城出墨，只为救急。', 2.5);
  w.fx.shockwave(page.x, page.y, 230, 7, .48);
  w.fx.burst(page.x, page.y, 28, 185, [1.7,1.2,.58]);
  let opened = false, stamped = false;
  for (let elapsed = 0; elapsed < 2.8; elapsed += w.dt) {
    const t = page.t = elapsed / 2.8;
    const bow = Math.sin(Math.PI * ease(t / .49));
    const leave = ease((t - .31) / .5);
    if (tower) {
      body.y = y - 39 * bow + 135 * leave;
      body.scaleY = 1 - .42 * leave;
    } else {
      body.x = x + side * (218 * leave - 32 * bow);
      body.y = y + 53 * bow - 526 * leave;
      body.angle = side * (.38 * leave - .11 * bow);
      body.scaleX = body.scaleY = 1 - .42 * leave;
    }
    for (const c of parts) c.alpha = 1 - ease((t - .36) / .44);
    if (!opened && t >= .12) {
      opened = true;
      w.sfx('boss:paper_deed', { take: 1 });
    }
    if (!stamped && t >= .46) {
      stamped = true;
      w.sfx('boss:paper_deed', { take: 2 });
      if (tower) wake(w,x,y+130);
    }
    yield;
  }
  w.sfx(tower ? 'boss:boat_free' : 'boss:light_street', {pan:(w.player.x-450)/590, vol:.76});
  w.fx.burst(w.player.x, w.player.y, 27, 132, [1.52,1.24,.63]);
  w.journal.note(tower ? '收回灯河原契' : '接过雷公原签');
}

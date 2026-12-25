// 铜道。搬山猿手里的石头独立受击，猿先倒下时保留原物，滚进下一队。
import type { Co, G } from '../game/api';
import type { Enemy, EnemyDef } from '../game/enemy';

type Wave = { bodies: number; leader: EnemyDef; main: EnemyDef; escort: EnemyDef };

function deploy(g: G, index: number, def: EnemyDef, x: number, y: number) {
  return g.spawn(def, x, y, e => {
    e.data.contentRole = 'normal';
    e.data.encounter = index;
  });
}

// 侧翼随领队一起入场。领队倒下就撤，避免增援在玩家已经解决机关后排队进场。
function escorts(g: G, index: number, wave: Wave, flank: boolean) {
  const n = Math.round(wave.bodies*g.difficulty.enemyCount) - 1;
  return Array.from({ length: n }, (_, i) => {
    const def = i%3 === 1 ? wave.escort : wave.main;
    const x = flank ? 472 + 352*i/(n-1) : 90 + 720*i/(n-1);
    const y = flank ? 175 + 98*(i%2) : 295 - Math.abs(450-x)*.39;
    const wing = deploy(g, index, { ...def, ai: undefined, face: undefined }, x, -34 - i%2*66);
    wing.data.weakWeapon = def.name === 'swordshuttle' ? 'red' : 'blue';
    wing.run(wing.moveTo(x, y, .72 + .08*(i%3)));
    return wing;
  });
}

function* retreat(g: G, team: Enemy[]): Co {
  for (const e of team) {
    if (e.dead) continue;
    e.scope.cancel();
    e.data.decorative = true;
    e.data.weakWeapon = undefined;
    e.vel(e.x < 450 ? -2.4 : -.74, 480);
    g.fork(e.tween('angle', e.angle + (e.x < 450 ? -1.3 : 1.3), .42));
    g.fork(e.tween('alpha', 0, .42));
  }
  yield* g.wait(.42);
  for (const e of team) g.remove(e);
}

// 成长刚补满墨时，把墨珠留在前方供下一笔牵回。缺墨时直接飞到机头。
const Stone: EnemyDef = {
  sprite: 'e_inkstone', hp: 52, score: 100,
  onDeath(stone, g) {
    const { x, y } = stone;
    const lead = g.player.ink > .9 ? 180 : 0;
    g.fx.burst(x, y, 18, 192, [1.7,1,.27], .45);
    g.spawn({
      sprite: 'item_ink', hp: 1,
      *ai(e, g) {
        while (e.age < .62) {
          const t = e.age/.62;
          e.scaleX = e.scaleY = 2.45 - 1.45*t;
          e.x = x + (g.player.x-x)*t - Math.sin(t*Math.PI)*72;
          e.y = y + (Math.max(80, g.player.y-lead)-y)*t*t;
          yield;
        }
        g.drop('ink', e.x, e.y);
        g.remove(e);
      },
    }, x, y, e => { e.data.decorative = true; });
  },
};

export function* carryStone(g: G, index: number, wave: Wave): Generator<unknown, Enemy | undefined> {
  // 同一笔同时圈住两者时，优先认作击猿。石头脱手即不再吃第二段笔伤。
  const ape = deploy(g, index, {
    ...wave.leader,
    onDeath() {
      if (rock.dead || rock.data.falling) return;
      rock.data.cue = undefined;
      rock.data.decorative = rock.invulnerable = true;
    },
  }, 112, 162);
  ape.scaleX = ape.scaleY = 1.93;
  ape.data.brushRadius = 45;
  ape.data.weakWeapon = 'red';
  const rock = g.spawn(Stone, ape.x, ape.y);
  rock.data.contentRole = 'prop';
  rock.data.cue = 'stoneChoice';
  rock.data.ape = ape;
  // 一滴墨能回复四分之一。按入场时的空位推荐，落笔耗墨时不换边。
  rock.data.aimApe = g.player.ink > .75;
  rock.data.brushRadius = 51;
  rock.scaleX = rock.scaleY = 1.42;
  const team = escorts(g, index, wave, true);
  const start = g.t, windup = .68*g.difficulty.warn;
  let t = 0, aim = 0, fired = false;
  while (g.t-start < 4.75 && !rock.dead && !rock.data.decorative) {
    if (!ape.sealed) t += g.dt;
    const enter = 1 - Math.max(0, 1-t/.9)**3;
    const draw = Math.min(1, Math.max(0, (t-1.3)/windup));
    if (!fired && t >= 1.3) {
      fired = true;
      aim = Math.max(-.62, Math.min(.62, g.aim(ape.x, ape.y) - Math.PI/2));
      for (const wing of team) if (!wing.dead && !wing.sealed && wing.y > 190) {
        g.shoot(wing.x, wing.y, g.aim(wing.x, wing.y), 220, { shape: 'rice', color: 'cyan' });
      }
    }
    ape.x = 112 + enter*115;
    ape.y = 162 + enter*148 + Math.sin(t*5)*6 - Math.sin(draw*Math.PI)*34;
    ape.angle = -.97 + (aim+.97)*draw*draw;
    if (!rock.data.falling) {
      rock.x = ape.x - ape.sinA*92;
      rock.y = ape.y + ape.cosA*92;
      rock.angle = -.12 + .16*Math.sin(t*4);
      rock.glow = .7 + draw*1.5;
      if (draw === 1) {
        rock.data.cue = undefined;
        rock.data.falling = true;
        rock.vel(aim+Math.PI/2, 510*g.difficulty.speed);
        g.sfx('rush');
      }
    } else {
      rock.angle += g.dt*8;
      rock.vx -= Math.sin(aim)*g.dt*270;
      rock.vy += Math.cos(aim)*g.dt*270;
      if (rock.y > 1260) break;
    }
    yield;
  }
  g.fork(retreat(g, [ape,...team]));
  if (!rock.dead && rock.data.decorative) return rock;
  g.remove(rock);
}

// 脱手后沿铜道落地、弹起，撞飞盾翼。若玩家抢先点杀盾翼，滚石继续冲过空阵。
function* roll(g: G, rock: Enemy, shield: Enemy): Co {
  const {x,y} = rock, start = g.t;
  const floor = 482;
  g.sfx('rush');
  let bounced = false;
  while (g.t-start < .74) {
    const k = (g.t-start)/.74;
    rock.x = x + (shield.x-102-x)*k;
    rock.y = k < .62 ? y + (floor-y)*(k/.62)**2 : floor - 42*Math.sin(Math.PI*(k-.62)/.38);
    rock.angle += g.dt*9;
    if (k >= .62 && !bounced) {
      bounced = true;
      g.fx.burst(rock.x, floor+48, 15, 178, [1.6,1,.46], .32);
      g.fx.impulse?.(0,4);
      g.sfx('plank');
    }
    yield;
  }
  const contact = shield.x-102;
  if (!shield.dead) {
    shield.scope.cancel();
    shield.data.decorative = true;
    shield.data.weakWeapon = undefined;
    g.fx.impulse?.(9,-3);
    g.fx.shockwave(contact+50, floor, 173, 5, .34);
    g.fx.burst(contact+50, floor, 24, 340, [2,1.3,.5]);
    g.sfx('boss:bronze', { pan: (contact - 450) / 540 });
  }
  const sx = shield.x, sy = shield.y;
  for (let t = 0; t < .4; t += g.dt) {
    shield.angle += g.dt*12;
    shield.x = sx + t*455;
    shield.y = sy - t*615 + t*t*705;
    rock.x = contact + t*610;
    rock.y = floor - t*190 + t*t*720;
    rock.angle += g.dt*10;
    rock.alpha = Math.min(1, 3-t*7.5);
    yield;
  }
  g.damage(shield, shield.hp, shield.x, shield.y, true, 'ink');
  g.remove(rock);
}

export function* shieldPass(g: G, index: number, wave: Wave, rock?: Enemy): Co {
  const shield = deploy(g, index, { ...wave.leader, ai: undefined }, 828, 210);
  shield.data.weakWeapon = 'red';
  shield.data.brushRadius = 47;
  shield.angle = rock ? Math.PI/2 : 0;
  shield.scaleX = shield.scaleY = 1.65;
  shield.run(shield.moveTo(rock ? 652 : 450, 482, .63));
  const plate = g.spawn({ sprite: 'fx_copper_guard', hp: 1 }, shield.x, shield.y, e => {
    e.data.decorative = true;
    e.scaleX = e.scaleY = 1.46;
  });
  plate.run((function*() {
    while (!shield.dead && !shield.data.decorative) {
      plate.x = shield.x - shield.sinA*26;
      plate.y = shield.y + shield.cosA*26;
      plate.angle = shield.angle;
      yield;
    }
    g.remove(plate);
  })());
  const team = escorts(g, index, wave, false);
  if (rock) {
    yield* roll(g, rock, shield);
    g.clearBullets(true);
  } else {
    yield* g.until(() => shield.dead, .7);
    if (!shield.dead && !shield.sealed) {
      const warn = .72*g.difficulty.warn;
      g.fx.charge(shield.x, shield.y, 28, warn, [1,.55,.2]);
      yield* g.until(() => shield.dead, warn);
      if (!shield.dead && !shield.sealed) {
        g.fan(shield.x, shield.y+46, g.aim(shield.x, shield.y+46), 4, .92, 265, { shape: 'crystal', color: 'amber' });
        yield* g.until(() => shield.dead, 1.35);
      }
    }
  }
  g.fork(retreat(g, [shield,...team]));
}

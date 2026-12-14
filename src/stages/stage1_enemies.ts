// 第一幕 · 墨山晓：普通敌人定义（杂兵、纸鹤、风筝、铜龟、炮台、战车）。
// 颜色约定：cyan = 自机狙 / 快弹；magenta = 慢速花瓣、圆弹（适合画圈）；amber = 炮塔 / 战车的水晶弹。
import type { EnemyDef } from '../game/enemy';

const PI = Math.PI;

/** 杂兵：沿 data.angle 方向直线飞行，途中朝玩家打 burst 发，然后转向离场。 */
export const Hornet: EnemyDef = {
  sprite: 'e_hornet', hp: 14, score: 200, face: 'move',
  *ai(e, g) {
    const d = e.data;
    const sp: number = d.speed ?? 250;
    e.vel(d.angle ?? PI / 2, sp);
    yield* g.wait(d.fireAt ?? 0.75);
    const burst: number = d.burst ?? 1;
    for (let i = 0; i < burst && d.fire !== false; i++) {
      const m = e.anchor('muzzle');
      g.shoot(m.x, m.y, g.aim(m.x, m.y), 200 + g.rank * 50, { shape: 'rice', color: 'cyan' });
      yield* g.wait(0.14);
    }
    const side: number = d.turn ?? (e.x < 450 ? 1 : -1);
    // 只转过一个弯。持续旋转会在屏幕里兜圈，下一批到场后仍不退。
    for (let t = 0; t < 1.02; t += g.dt) {
      // 齐射后挨打，向外上翻一次，兜回原来的进攻方向。蓝束打中翼根就翻不起来。
      if (d.bank && e.hp < e.maxHp) {
        d.bank = false;
        if (e.lastDamageSource !== d.weakWeapon) {
          const heading = Math.atan2(e.vy, e.vx);
          const outward = e.x < 180 ? 1 : e.x > 720 ? -1 : -side;
          for (let u = 0; u < .48; u += g.dt) {
            const arc = PI * u / .48;
            e.vx = outward * 380 * Math.sin(arc);
            e.vy = -360 * Math.cos(arc);
            yield;
          }
          e.vel(heading, sp);
        }
      }
      e.vel(Math.atan2(e.vy, e.vx) - side * 1.5 * g.dt, sp);
      yield;
    }
  },
};

/** 运甲车在同一路口分两排刹停。前车能扛一笔，后车来得及撞进先前留下的圈。 */
export const Convoy: EnemyDef = {
  sprite: 'e_chariot', hp: 122, armor: .9, score: 1300, explosion: 'm',
  *ai(e, g) {
    const rear = e.data.rear;
    yield* e.moveTo(e.x, 355, 1.05, 'outQuad');
    const bay = e.anchor('bay');
    const hold = rear ? 1.8 : 1.4;
    g.fx.charge(bay.x, bay.y, 33, hold, [1.8, .82, .18]);
    yield* g.wait(hold);
    // 前排压两翼，后排才瞄准玩家原来的位置。
    if (!rear && Math.abs(e.x - 450) < 40) {
      g.fan(bay.x, bay.y, PI / 2, 3, .4, 190, { shape: 'crystal', color: 'amber' });
    } else {
      g.shoot(bay.x, bay.y, rear ? g.aim(bay.x, bay.y) : PI / 2, rear ? 180 : 215, { shape: 'crystal', color: 'amber' });
    }
    // 从两侧散开，露出下一排。放过车队也能继续前进。
    const dir = e.x < 450 ? -1 : 1;
    yield* e.moveBy(dir * 128, 130, .72);
    e.vx = dir * 355;
    e.vy = 55;
  },
};

/** 纸鹤：从侧面滑入编队位置（data.slot），悬停撒慢速圆弹环，然后向侧面离场。 */
export const Crane: EnemyDef = {
  sprite: 'e_crane', hp: 20, score: 400,
  *ai(e, g) {
    const d = e.data;
    const [sx, sy] = d.slot as [number, number];
    yield* e.moveTo(sx, sy, d.enter ?? 1.7, 'outQuad');
    yield* g.wait(d.fireAt ?? 0.3);
    const volleys: number = d.volleys ?? 3;
    for (let k = 0; k < volleys; k++) {
      const m = e.anchor('muzzle');
      const n = 9 + Math.round(g.rank * 3);
      g.ring(m.x, m.y, n, 125 + g.rank * 30, { shape: 'orb', color: 'magenta' }, k * 0.2 + (e.x < 450 ? 0 : 0.17));
      if (k === 1) g.shoot(m.x, m.y, g.aim(m.x, m.y), 190, { shape: 'rice', color: 'cyan' });
      yield* g.wait((d.gap ?? 1.0) / g.difficulty.aggression);
    }
    yield* g.wait(0.3);
    e.vel(e.x < 450 ? PI : 0, 190);
    e.vy = -60;
  },
};

/** 铜风筝（中型）：单筝留花环，双筝交替放出弯向两翼的扇面。 */
export const Kite: EnemyDef = {
  sprite: 'e_kite', hp: 70, score: 1500, armor: 0.85, drops: 'medal', explosion: 'm',
  *ai(e, g) {
    const d = e.data;
    const dir: number = d.dir ?? 1;
    const y0 = e.y;
    e.vx = dir * (d.speed ?? 120);
    yield* g.wait(0.8);
    let t = 0;
    for (let i = 0; i < 4; i++) {
      // 边飞边缓慢起伏
      const until = t + .95;
      while (t < until) { e.y = y0 + 26 * Math.sin(t * 1.5); t += g.dt; yield; }
      const m = e.anchor('muzzle');
      if (d.cross) {
        // 两翼轮流出手。向内飞一段再往回卷，击破一侧会留下完整的一拍空档。
        if ((i % 2 === 0) === (dir > 0)) {
          g.fan(m.x, m.y, PI / 2 - dir * .48, 6, .82, 158, {
            shape: 'petal', color: 'magenta', angVel: dir * .18, life: 6.8,
          });
        }
      } else if (i % 2 === 0) {
        g.ring(m.x, m.y, 9 + Math.round(g.rank * 3), 114, {
          shape: 'petal', color: 'magenta', angVel: dir * .25, life: 6,
        }, i * .31);
      } else {
        g.fan(m.x, m.y, g.aim(m.x, m.y), 3, .32, 210, { shape: 'rice', color: 'cyan' });
      }
    }
  },
};

/** 铜龟炮塔（部件）：朝玩家扇形晶弹。 */
export const TurtleGun: EnemyDef = {
  sprite: 'e_turtle_gun', hp: 30, score: 600, ground: true, face: 'player',
  *ai(e, g) {
    yield* g.wait(1.2);
    for (;;) {
      const m = e.anchor('muzzle');
      g.fan(m.x, m.y, g.aim(m.x, m.y), 3, 0.4, 190 + g.rank * 30, { shape: 'crystal', color: 'amber' });
      yield* g.wait((1.7 - g.rank * 0.3) / g.difficulty.aggression);
    }
  },
};
/** 山径上的铜龟（地面，随卷轴移动）。 */
export const Turtle: EnemyDef = {
  sprite: 'e_turtle', hp: 85, score: 1000, ground: true, armor: 0.7,
  *ai(e, g) {
    g.attach(e, TurtleGun, 'turret');
  },
};

/** 山体炮台（地面）：两连发自机狙。 */
export const Turret: EnemyDef = {
  sprite: 'e_turret', hp: 65, score: 500, ground: true, face: 'player',
  *ai(e, g) {
    yield* g.wait(0.8 + (e.data.delay ?? 0));
    for (;;) {
      for (let i = 0; i < 2; i++) {
        if (e.data.disabled) { yield* g.wait(.3); continue; }
        const m = e.anchor('muzzle');
        g.shoot(m.x, m.y, g.aim(m.x, m.y), 215 + g.rank * 30, { shape: 'crystal', color: 'amber' });
        yield* g.wait(0.16);
      }
      yield* g.wait((1.9 - g.rank * 0.3) / g.difficulty.aggression);
    }
  },
};

/** 移动炮车。先拆两边的炮或者直接击破车身，余下的挂炮随车一起爆开。 */
export const Gunship: EnemyDef = {
  sprite: 'e_chariot', hp: 205, score: 3000, armor: .9, explosion: 'l', drops: 'ink',
  *ai(e, g) {
    e.data.weakWeapon = 'purple';
    e.data.weakLabel = '供墨车';
    for (const side of [-1, 1]) {
      const gun = g.attach(e, Turret, [side * 112, 36], { followRot: false });
      gun.data.delay = side < 0 ? .8 : .4;
      gun.data.linkTo = e.id;
      gun.data.weakWeapon = 'red';
      gun.run(gun.tween('offX', side * 180, 1.2));
    }
    yield* e.moveTo(235, 255, 1.2, 'outQuad');
    yield* e.moveTo(665, 390, 3.25, 'inOutQuad');
    e.vx = 260;
    e.vy = -55;
  },
};

// 可单独拆的伸缩炮架。两炮同时拆掉，车身失甲并掉一份墨。
const Outrigger: EnemyDef = {
  sprite: 'e_turtle_gun', hp: 52, score: 350, noCollide: true,
  onDeath(gun, g) {
    const car = gun.parent!;
    if (car.dead || car.children.some(n => !n.dead)) return;
    car.data.armorBroken = true;
    g.fx.shockwave(car.x, car.y, 170, 5, .42);
    g.drop('ink', car.x, car.y);
  },
};

/** 横扫时两边各打一条弹轨。纸鹤护车改为在旧机位交叉，提前引开交点就能贴车反击。 */
export const Chariot: EnemyDef = {
  sprite: 'e_chariot', hp: 260, score: 4000, armor: .85, drops: ['medal', 'medal'], explosion: 'l',
  *ai(e, g) {
    const guns = [-1, 1].map(side => {
      const gun = g.attach(e, Outrigger, [side * 26, 34], { followRot: false });
      gun.data.weakWeapon = 'red';
      gun.data.linkTo = e.id;
      gun.data.brushRadius = 26;
      gun.run(gun.tween('offX', side * 144, .78));
      return gun;
    });
    const side = Math.sign(e.x - 450) || 1;
    yield* e.moveTo(450 + side * 170, 232, .8);
    for (let pass = 0; pass < 2; pass++) {
      const warn = .73 * g.difficulty.warn;
      const { x, y } = g.player;
      for (const gun of guns) {
        if (gun.dead || gun.sealed) continue;
        const angle = e.data.crossfire ? Math.atan2(Math.max(260, y - gun.y), x - gun.x) : PI / 2;
        gun.angle = angle - PI / 2;
        const m = gun.anchor('muzzle');
        g.fx.charge(m.x, m.y, 30, warn, [.2, 1, 1.25]);
      }
      yield* g.wait(warn);
      if (guns.every(n => n.dead)) break;
      const sweep = pass ? side : -side;
      if (!e.data.crossfire) e.run(e.moveBy(sweep * 340, 48, 1.12));
      const taps = 2 + Math.round(2 * g.difficulty.intelligence);
      for (let k = 0; k < taps; k++) {
        for (const gun of guns) {
          if (gun.dead || gun.sealed) continue;
          const m = gun.anchor('muzzle');
          g.shoot(m.x, m.y, gun.angle + PI / 2, 245, { shape: 'rice', color: 'cyan' });
        }
        yield* g.wait(k + 1 === taps ? .22 : .96 / (taps - 1));
      }
      if (e.data.crossfire && !pass) yield* e.moveBy(sweep * 340, 60, .76);
    }
    e.vel(-PI / 2, 210);
  },
};

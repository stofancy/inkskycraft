import type { Co, G } from '../game/api';
import type { Enemy, EnemyDef } from '../game/enemy';
import { PI } from './stage3_enemies';
import { stormSupport, strikePart } from './stage3_extra';
import { mark } from './stage3_seals';

const DRUM_TIME = 29;
const DRUM_HP = 990;

// 金雷先沿锤柄劈下，着地才取一次机位。紫雷沿扇骨散开，空出原先的雷柱供回身追打。
function* hammerFork(g: G, body: Enemy, h: Enemy): Co {
  const echo = h.data.bodyPhase === 'drum', start = g.t;
  const { x, y } = h, down = PI / 2;
  const clear = () => g.player.alive && g.player.y >= y + 190;
  if (!clear()) {
    yield* g.wait(.46);
    return;
  }
  const aim = g.aim(x, y);
  const rays = [aim - .46, aim, aim + .46].filter(a => {
    const angle = Math.abs(a - down);
    return angle > .14 && angle < 1.22;
  });
  const warn = (echo ? .96 : .68) * g.difficulty.warn;
  body.data.hudHint = echo ? '圈鼓截紫雷，或避开紫线' : '避开紫线，雷停回锤下';
  h.data.cue = 'hammerFork';
  h.data.fork = { x, y, start: g.t, warn, rays, aim };
  try {
    g.fx.charge(x, y, 64, warn, [1.42, .38, 1.8]);
    yield* g.until(() => h.dead || (echo && h.data.lastSealedAt >= start), warn);
  } finally {
    h.data.cue = h.data.fork = undefined;
  }
  if (h.dead) return;
  if (echo && h.data.lastSealedAt >= start) {
    g.fx.clearCharges();
    g.journal?.event('圈鼓截雷');
    g.sfx('counter_success');
    g.fx.shockwave(h.x, h.y, 177, 6, .4);
    body.data.hudHint = '雷震鼓心，追打亮处';
    h.data.shotArmor = 2.2;
    h.tint = [1.5, 1.26, .84];
    g.fork(h.tween('offRot', h.offRot + PI, .55, 'outBack'));
    yield* g.until(() => h.dead, .85);
    return;
  }
  if (!clear()) return;
  if (echo) g.journal?.event('出招 · 鼓心返雷');
  g.sfx('boss:drum', { vol: .66, pan: (x - 450) / 450 });
  for (const a of rays) {
    if (a === aim) g.shoot(x, y, a, 510, { shape: 'big', color: 'magenta', size: 20 });
    else {
      for (const delay of [0, .16])
        g.shoot(x, y, a, 460, { shape: 'crystal', color: 'violet', size: 16, delay });
    }
  }
}

// 断锤、截招或转阶段都要一起撤掉预警。援雷命中未举起的一侧只有伤害。
function* swing(g: G, body: Enemy, h: Enemy, restX: number, restY: number, warn: number, stopped: () => boolean): Co {
  const side = Math.sign(restX);
  const charge = warn * g.difficulty.warn - .2;
  g.fx.charge(h.x, h.y, 80, charge, [1.6, .75, .22]);
  const beam = g.laser(h.x, h.y, PI / 2, { warn, duration: .38, width: 17, color: 'amber', follow: h });
  let interrupted = false;
  try {
    yield* g.until(() => h.dead || stopped(), charge);
    interrupted = stopped();
    if (h.dead) return;
    g.fork(h.tween('offX', restX, .2, 'inQuad'));
    g.fork(h.tween('offY', restY, .2, 'inQuad'));
    g.fork(h.tween('offRot', 0, .2, 'inQuad'));
    if (interrupted) {
      g.fx.clearCharges();
      g.sfx('counter_success', { vol: .6 });
      g.fork(body.tween('angle', side * .14, .35, 'outBack'));
      g.fork(body.moveBy(-side * 50, -38, .31, 'outCubic'));
    } else {
      yield* body.moveBy(0, 93, .2, 'inQuad');
      if (h.dead) return;
      // 挂点同步在本帧协程之后。先落锤再取紫雷与震波的起点。
      h.offX = restX;
      h.offY = restY;
      h.syncToParent();
      g.journal?.event('出招 · 雷锤');
      g.sfx('boss:drum', { pan: side * .44 });
      g.fx.impulse?.(0, 7);
      g.fx.shockwave(h.x, h.y, 162, 5, .4);
      yield* hammerFork(g, body, h);
    }
  } finally {
    beam.kill();
  }
  if (h.dead) return;
  if (!interrupted) body.data.hudHint = '回到锤下追打';
  g.fx.burst(h.x, h.y, 12, 105, [1.65, .85, .3]);
  yield* g.until(() => h.dead, .86);
}

// 先看哪只锤在抬，再听落锤。断锤后该拍留空，两锤皆断立即进入鼓心。
function* hammerBeat(g: G, body: Enemy): Co {
  const pair: Enemy[] = [];
  const hammer: EnemyDef = {
    sprite: 'm_leigong_hammer', hp: 325, noCollide: true, score: 3000, drops: 'ink',
    onDeath(n) {
      g.fx.shockwave(n.x, n.y, 255, 8, .5);
      if (n.frame) {
        g.fx.clearCharges();
        g.sfx('counter_success', { vol: .6 });
      }
      g.clearBullets();
      if (pair.every(h => h.dead)) body.hp = 0;
      else body.hp = Math.max(0, body.hp - body.maxHp * .45);
    },
  };
  for (const socket of ['hammerL', 'hammerR']) {
    const h = g.attach(body, hammer, socket);
    h.data.decorative = true;
    pair.push(h);
  }
  yield* body.moveTo(450, 225, 1.1);
  for (const h of pair) {
    h.data.decorative = false;
    mark(h, 'red', '断锤停侧击', 'hammer');
    h.tint = [.65, .74, .88];
  }
  body.data.hudHint = '打断亮起的锤';
  yield* g.phase(body, { hp: 880, time: 22, name: '雷公双锤' }, function* () {
    // 收锤护身，举锤露出锤柄。落雷时让出竖线，雷息后仍有一拍可追打。
    g.fork((function* (): Co {
      try {
        while (true) {
          body.data.shotArmor = pair.some(h => h.dead) ? .85 : .61;
          for (const h of pair) {
            const aligned = Math.abs(g.player.x - h.x) < 66;
            h.data.shotArmor = h.frame ? (aligned ? 1.72 : .58) : (aligned ? .68 : .35);
          }
          yield;
        }
      } finally {
        body.data.shotArmor = undefined;
        for (const h of pair) h.data.shotArmor = undefined;
      }
    })());
    // 援雷和第一锤同时蓄势。选中抬起的锤即使没打碎也能截住这一击。
    let stopped: Enemy | undefined;
    g.fork(stormSupport(g, pair, '雷锤', target => {
      if (target.frame) {
        stopped = target;
        body.data.hudHint = '援雷截锤，追打亮处';
        g.journal?.event('援雷截锤');
      }
    }));
    body.invulnerable = false;
    for (let i = 0; ; i++) {
      const h = pair[i % 2];
      if (h.dead) {
        yield* g.wait(.8);
        continue;
      }
      const d = i % 2 ? 1 : -1;
      const guard = pair[1 - i % 2];
      const raisedAt = g.t;
      const restX = h.offX, restY = h.offY, tilt = -d * (guard.dead ? .31 : .21);
      // 抵消抬臂后机体倾斜带来的横移，落锤和预警始终在同一条竖线上。
      const aid = g.rescued > 0 && i === 0;
      g.journal?.event(d < 0 ? '左锤抬起' : '右锤抬起');
      body.data.hudHint = aid ? '引雷劈亮锤，或横移避开' : '圈亮锤截击，或横移避雷';
      h.tint = [1.36, 1.12, .78];
      h.frame = 1;
      h.glow = 2.7;
      // 另一手抱锤护胸，独臂时改用更深的侧倾压锤。
      if (!guard.dead) {
        g.fork(guard.tween('offX', -d * 82, .54));
        g.fork(guard.tween('offRot', d * .65, .55));
      }
      g.fork(h.tween('offX', restX - 62 * Math.tan(tilt), .52, 'outCubic'));
      g.fork(h.tween('offY', restY - 62, .52, 'outCubic'));
      g.fork(h.tween('offRot', -tilt, .48));
      g.fork(body.tween('angle', tilt, .56));
      yield* body.moveTo(450 + d * 26, 220, .6);
      const intercepted = () => {
        if (!stopped && h.data.lastSealedAt >= raisedAt) {
          stopped = h;
          body.data.hudHint = '圈住雷锤，追打亮处';
          g.journal?.event('圈锤截击');
        }
        return stopped === h;
      };
      if (!h.dead) yield* swing(g, body, h, restX, restY, aid ? 1.55 : 1, intercepted);
      if (!guard.dead) {
        g.fork(guard.tween('offX', -restX, .46));
        g.fork(guard.tween('offRot', 0, .46));
      }
      if (h.dead) {
        g.fork(body.tween('angle', d * .19, .26, 'outBack'));
        yield* body.moveBy(-d * 58, -42, .31, 'outCubic');
      }
      stopped = undefined;
      body.data.hudHint = '打断亮起的锤';
      h.frame = 0;
      h.tint = [.65, .74, .88];
      h.glow = 1;
      g.fork(body.tween('angle', 0, .46));
      yield* body.moveTo(450, 225, .48);
      yield* g.wait(.5 / g.difficulty.aggression);
    }
  });
  body.data.brokenHammers = pair.map(h => h.dead);
  for (const h of pair) if (!h.dead) {
    g.fx.burst(h.x, h.y, 9, 120, [1.6, .75, .22]);
    g.remove(h);
  }
}

// 鼓槌先在两侧蓄力。两拍都从鼓缘向外发射，中路留给贴近鼓心、准备引雷的玩家。
function* doubleBeat(g: G, drum: Enemy): Co {
  const rims = [1, -1].map(d => ({
    x: drum.x - d * 32, y: drum.y + 15,
    aim: PI / 2 + d * .74, spread: .86, bend: d * .055,
  }));
  drum.data.cue = 'drumBeat';
  try {
    for (let k = 0; k < 2; k++) {
      // 首拍来自鼓面，第二拍由两锤回击。沿用上一段实际断掉的那一侧。
      const sides = k ? rims.filter((_, i) => !drum.parent?.data.brokenHammers?.[i]) : rims;
      if (!sides.length) break;
      const warn = k ? .38 : .62 * g.difficulty.warn;
      drum.data.beat = { sides, start: g.t, warn };
      drum.glow = 2.6;
      yield* g.wait(warn);
      if (drum.dead) return;
      drum.glow = 1;
      g.journal?.event(k ? '出招 · 回锤' : '出招 · 鼓震');
      drum.scaleX = 1.24;
      drum.scaleY = .81;
      g.fork(drum.tween('scaleX', 1, .32, 'outBack'));
      g.fork(drum.tween('scaleY', 1, .32, 'outBack'));
      drum.offY = 184;
      g.fork(drum.tween('offY', 175, .31, 'outBack'));
      g.fx.shockwave(drum.x, drum.y, 128, 5, .4);
      g.sfx('boss:drum', { take: k + 1 });
      for (const side of sides) g.fan(side.x, side.y, side.aim, 7, side.spread, 144 + k * 32,
        { color: 'magenta', shape: 'orb', angVel: side.bend, life: 6 });
    }
  } finally {
    drum.data.beat = drum.data.cue = undefined;
    drum.glow = 1;
  }
  yield* g.wait(.38);
}

export const Leigong: EnemyDef = {
  sprite: 'm_leigong', hp: 1, score: 30000, noCollide: true, drops: ['1up', 'ink'],
  boss: { name: '雷公 · 原签审判', phases: 2 },
  *ai(e, g) {
    e.invulnerable = true;
    for (const mirror of [false, true]) {
      const sash = g.attach(e, { sprite: 'fx_leigong_sash', hp: 1, noCollide: true, invulnerable: true,
        deform: { bend: 9, sway: 18, speed: 4, phase: mirror ? 1 : 0, weight: [.1, 1] } }, 'sash', { mirror });
      sash.data.decorative = true;
    }
    const drum = g.attach(e, { sprite: 'm_leigong_drum', hp: DRUM_HP, noCollide: true, score: 4000,
      onDeath() { e.hp = 0; g.clearBullets(); } }, 'core');
    const restY = drum.offY;
    // 胸前铜鼓先随甲入场，鼓座打开前不拦截射击。
    drum.invulnerable = drum.data.decorative = true;
    drum.scaleX = drum.scaleY = .63;
    drum.glow = 0;
    drum.tint = [.50, .43, .44];
    if ((e.data.startPhase ?? 1) <= 1) yield* hammerBeat(g, e);
    else yield* e.moveTo(450, 225, 1.1);
    e.invulnerable = e.data.decorative = true;
    e.tint = [.74, .73, .85];
    mark(drum, 'purple', '鼓心', 'drum');
    drum.tint = [1, 1, 1];
    drum.glow = 1;
    e.data.hudHint = '撤退前射鼓心，或引雷';
    g.fork(e.tween('angle', 0, .55));
    g.fork(e.moveTo(450, 222, .53));
    g.fork(drum.tween('scaleX', 1, .66, 'outBack'));
    g.fork(drum.tween('scaleY', 1, .66, 'outBack'));
    g.fork(drum.tween('offRot', PI, .66));
    yield* drum.tween('offY', 175, .66, 'outBack');
    drum.invulnerable = drum.data.decorative = false;
    // 未松开的鼓面将笔力弹开，落雷或截住返雷才把鼓心完全露出来。
    drum.data.sealScale = () => drum.data.shotArmor > 1 ? .95 : .48;
    e.data.combatTargets = [drum];
    e.data.objective = true;
    const broken = yield* g.phase(e, { hp: DRUM_HP, time: DRUM_TIME, name: '鼓心原签' }, function* () {
      g.fork((function* (): Co {
        yield* g.wait(DRUM_TIME - 5);
        g.caption('墨鸢', '雷公要撤了，快打鼓心！', 2.6);
      })());
      g.fork((function* (): Co {
        while (!drum.dead) { e.hp = e.maxHp * drum.hpFrac; yield; }
      })());
      try {
        for (let i = 0; ; i++) {
          // 两击蓄雷时鼓面收紧。枪弹仍能磨损，接引的雷和画笔直接命中鼓心。
          e.data.hudHint = e.data.brokenHammers?.every(Boolean) ? '双锤已断，一拍后引雷' : '两拍后引雷，横移避开';
          drum.data.shotArmor = .3;
          drum.tint = [.74, .68, .92];
          yield* doubleBeat(g, drum);
          // 移到另一侧后，从新鼓座向旧机位返雷。紫雷结束再给玩家青线。
          if (i > 0 && !drum.dead) {
            yield* hammerFork(g, e, drum);
            drum.data.shotArmor = .3;
            drum.tint = [.74, .68, .92];
          }
          if (drum.dead) return;
          const struck = yield* strikePart(g, drum);
          if (drum.dead) return;

          // 雷劈中鼓座会让它定在原地。错过接雷时，鼓座带着破绽摆向另一侧。
          e.data.hudHint = struck ? '雷破鼓面，打鼓心' : '鼓心移位，追着打';
          drum.data.shotArmor = struck ? 1.7 : .8;
          drum.tint = [1.45, 1.12, .8];
          drum.glow = 2;
          g.fx.shockwave(drum.x, drum.y, 165, 4, .34);
          const bank = i % 2 ? 600 : 300;
          if (!struck) g.fork(e.moveTo(bank, 222, .88, 'inOutQuad'));
          yield* drum.tween('offY', 240, .32, 'outBack');
          yield* g.wait(.68);
          g.fork(drum.tween('offRot', drum.offRot + PI, .8));
          g.fork(drum.tween('offY', 175, .72, 'inOutQuad'));
          if (struck) yield* e.moveTo(bank, 222, .85, 'inOutQuad');
          else yield* g.wait(.85);
        }
      } finally {
        drum.data.shotArmor = undefined;
        drum.tint = [1, 1, 1];
        drum.glow = 1;
      }
    });
    e.data.combatTargets = undefined;
    e.data.objective = false;
    if (broken) {
      e.data.writ = {kind:'pledge', x:drum.x, y:drum.y, t:0};
      return;
    }

    // 鼓还在就带签撤走。整机静默离场，保留已经打下的锤，跳过首领击破与掉落。
    drum.invulnerable = drum.data.decorative = true;
    drum.data.weakLabel = drum.data.weakWeapon = undefined;
    drum.glow = 0;
    g.caption('雷公', '原签我带走了！', 1.8);
    g.fork(drum.tween('scaleX', .63, .46));
    g.fork(drum.tween('scaleY', .63, .46));
    yield* drum.tween('offY', restY, .46, 'inQuad');
    const side = e.x < 450 ? -1 : 1;
    g.fork(e.tween('angle', side * .32, .78));
    yield* e.moveTo(e.x + side * 165, -250, 1.34, 'inQuad');
    g.remove(e);
  },
};

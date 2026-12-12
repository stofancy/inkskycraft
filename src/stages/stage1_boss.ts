// 第一幕 · 晓山返笔：中 Boss「纸龙」与 Boss「铜雀」。
import type { Co, G } from '../game/api';
import type { Enemy, EnemyDef } from '../game/enemy';
import { sayLine } from './dialogue1';

const PI = Math.PI;

// ============================================================ 中 Boss · 纸龙

const SEG_N = 12;        // 身体节数
const SEG_GAP = 62;      // 相邻节弧长间距
const SEG_FIRST = 78;    // 头到第一节的弧长

/** 普通龙节掉勋章，朱签额外清屏并反伤龙头。 */
const SerpentSeg: EnemyDef = { sprite: 'm_serpent_seg', hp: 50, score: 300, armor: 0.85, drops: 'medal', explosion: 's' };
const SerpentTail: EnemyDef = { sprite: 'm_serpent_tail', hp: 80, score: 500, armor: 0.85, drops: 'medal', explosion: 's' };

export const Serpent: EnemyDef = {
  name: '纸龙', sprite: 'm_serpent_head', hp: 1, score: 30000, drops: ['p', 'bomb'], explosion: 'l',
  boss: { name: '纸龙', phases: 2 },
  *ai(e, g) {
    const start = e.data.startPhase ?? 1;
    // 头部轨迹历史（扁平 [x, y, cumArc]）：单趟二分/倒序推进采样，将 13 节 × 3 采样从 O(39*N) 降至 O(N)
    const trailX: number[] = [e.x];
    const trailY: number[] = [e.y];
    const trailArc: number[] = [0];
    const parts: Enemy[] = [];
    const edict: EnemyDef = {
      ...SerpentSeg, score: 1200, drops: 'ink',
      onDeath(s) {
        g.fx.shockwave(s.x, s.y, 315, 9, .6);
        g.clearBullets();
        if (!e.invulnerable) g.damage(e, e.maxHp * .2, s.x, s.y, false, 'ink');
        g.caption('', '朱签已断 · 清弹', 1.5);
      },
    };
    let traveled = 0;
    const arcOf = (i: number) => (i < SEG_N ? SEG_FIRST + i * SEG_GAP : SEG_FIRST + (SEG_N - 1) * SEG_GAP + 78);

    // 单趟游标采样：按距头弧长递增顺序查询，复用上次索引 idx
    let curIdx = 0;
    const sampleAt = (distFromHead: number): [number, number] => {
      const targetArc = traveled - distFromHead;
      if (targetArc <= trailArc[0]) return [trailX[0], trailY[0]];
      while (curIdx > 0 && trailArc[curIdx - 1] > targetArc) curIdx--;
      if (curIdx <= 0) return [trailX[0], trailY[0]];
      const a0 = trailArc[curIdx - 1], a1 = trailArc[curIdx];
      const k = a1 > a0 ? (targetArc - a0) / (a1 - a0) : 0;
      return [trailX[curIdx - 1] + (trailX[curIdx] - trailX[curIdx - 1]) * k, trailY[curIdx - 1] + (trailY[curIdx] - trailY[curIdx - 1]) * k];
    };

    e.run((function* (): Co {
      let lx = e.x, ly = e.y;
      for (;;) {
        yield;
        const dx = e.x - lx, dy = e.y - ly, d = Math.hypot(dx, dy);
        if (d >= 2) {
          traveled += d;
          trailX.push(e.x);
          trailY.push(e.y);
          trailArc.push(traveled);
          if (trailX.length > 700) { trailX.splice(0, 120); trailY.splice(0, 120); trailArc.splice(0, 120); }
          const tgt = Math.atan2(dy, dx) - PI / 2;
          let da = tgt - e.angle;
          da = Math.atan2(Math.sin(da), Math.cos(da));
          e.angle += da * Math.min(1, g.dt * 12);
          lx = e.x; ly = e.y;
        }
        while (parts.length <= SEG_N && traveled >= arcOf(parts.length)) {
          const i = parts.length;
          const def = i === SEG_N ? SerpentTail : i % 4 === 1 ? edict : SerpentSeg;
          const s = g.spawn(def, e.x, e.y, part => { part.data.contentRole = 'prop'; });
          s.data.serp = true;
          if (def === edict) {
            s.data.edict = true;
            s.data.weakWeapon = 'red';
            s.data.weakLabel = '朱签';
            s.tint = [1.7, .52, .37];
            s.glow = 2;
          }
          parts.push(s);
        }
        curIdx = trailX.length - 1;
        for (let i = 0; i < parts.length; i++) {
          const s = parts[i];
          if (s.dead) continue;
          s.invulnerable = e.invulnerable;
          const a = arcOf(i);
          const [fx, fy] = sampleAt(Math.max(0, a - 16));
          const [px, py] = sampleAt(a);
          const [bx, by] = sampleAt(a + 16);
          s.x = px; s.y = py;
          s.angle = Math.atan2(fy - by, fx - bx) - PI / 2;
        }
      }
    })());
    e.data.parts = parts;

    // 三枚朱签各自维持一排封路弹。击破时整排熄灭，断节会保留到盘龙阶段。
    const intact = () => parts.filter(s => !s.dead);
    e.invulnerable = true;
    yield* e.moveTo(450, 215, 1.6, 'outQuad');
    sayLine(g, 'M1-PD-IN');
    e.invulnerable = false;
    if (start <= 1) {
      e.data.weakLabel = '拆红签 · 清弹伤龙';
      yield* g.phase(e, { hp: 560, time: 19, name: '封桥令 · 打断发红的龙节' }, function* (): Co {
        g.fork((function* (): Co {
          yield* g.wait(1);
          for (;;) {
            const seals = intact().filter(s => s.data.edict && s.y > 0);
            for (const s of seals) g.fx.charge(s.x, s.y, 44, .65, [1.5, .35, .1]);
            yield* g.wait(.65);
            for (const s of seals) {
              if (s.dead) continue;
              // 把纸符排成一道下落的短墙，可绕开、横斩或整簇圈回。
              for (let i = -2; i <= 2; i++) {
                g.shoot(s.x + i * 33, s.y, PI / 2, 165, { shape: 'petal', color: 'magenta', size: 10 });
              }
            }
            const mouth = e.anchor('mouth');
            g.fan(mouth.x, mouth.y, g.aim(mouth.x, mouth.y), 3, .48, 200, { shape: 'rice', color: 'cyan' });
            yield* g.wait(1.9 / g.difficulty.aggression);
          }
        })());
        for (let t = 0; ; t += g.dt) {
          e.x = 450 + 310 * Math.sin(.95 * t);
          e.y = 215 + 135 * Math.sin(1.9 * t);
          yield;
        }
      });
    }

    e.data.weakLabel = '断节处没有飞弹';
    sayLine(g, 'M1-PD-ROLL', { spaced: true });
    yield* g.phase(e, { hp: 620, time: 21, name: '盘龙阵 · 从断节处穿过弹环' }, function* (): Co {
      const cx = 450, cy = 365, radius = 248;
      yield* e.moveTo(cx, cy - radius, .85);
      g.fork((function* (): Co {
        yield* g.wait(1.1);
        for (;;) {
          // 弹道沿龙身向外扩散，不把断节留下的空位重新均分。
          for (const s of intact()) s.glow = 2.5;
          yield* g.wait(.6);
          for (const s of intact()) {
            const angle = Math.atan2(s.y - cy, s.x - cx);
            s.glow = s.data.edict ? 2 : 1;
            for (const speed of [130, 175]) {
              g.shoot(s.x, s.y, angle, speed, { shape: 'orb', color: 'magenta', size: 10 });
            }
          }
          yield* g.wait(.55);
          const m = e.anchor('mouth');
          const force = intact().some(s => s.data.edict) ? 5 : 3;
          g.fan(m.x, m.y, g.aim(m.x, m.y), force, .85, 195, { shape: 'flame', color: 'amber' });
          yield* g.wait(1.35 / g.difficulty.aggression);
        }
      })());
      for (let angle = -PI / 2; ; angle += 1.18 * g.dt) {
        e.x = cx + radius * Math.cos(angle);
        e.y = cy + radius * Math.sin(angle);
        yield;
      }
    });
    for (const s of intact()) {
      g.fx.explosion(s.x, s.y, 's');
      g.remove(s);
    }
  },
};

// ============================================================ 守晨 · 铜雀六诀
function breakPart(part: Enemy, g: G, fraction: number) {
  const body = part.parent;
  if (!body || body.invulnerable || body.hp <= 0) return;
  g.fx.shockwave(part.x, part.y, 190, 7, .5);
  g.damage(body, body.maxHp * fraction, part.x, part.y, false, 'ink');
}

const Wing: EnemyDef = {
  sprite: 'b_sparrow_wing', hp: 145, score: 6000, drops: 'ink', explosion: 'l',
  bone: { rot: { amplitude: .085, period: 2.2, ease: 'inOutSine' } },
  deform: { sway: .032, breath: .014, speed: 2.4, weight: [.2, 1] },
  onDeath(wing, g) {
    breakPart(wing, g, .24);
    g.caption('', wing.mirror ? '右翼已断 · 右侧翼炮停火' : '左翼已断 · 左侧翼炮停火', 1.7);
  },
};
const Pillar: EnemyDef = {
  sprite: 'e_arraydisc', hp: 74, score: 800, noCollide: true, drops: 'ink',
  onDeath: (p, g) => breakPart(p, g, .17),
};
const Latch: EnemyDef = {
  sprite: 's2_node', hp: 80, score: 800, noCollide: true, drops: 'ink',
  onDeath(p, g) { breakPart(p, g, .28); g.clearBullets(); },
};
const SwordHilt: EnemyDef = {
  sprite: 'e_swordshuttle', hp: 100, score: 1200, noCollide: true, drops: 'medal',
  onDeath(p, g) { breakPart(p, g, .32); g.caption('', '剑柄已断 · 扫射中止', 2); },
};
function mark(part: Enemy, color: string, label: string, parent: Enemy): Enemy {
  part.data.contentRole = 'prop';
  part.data.weakWeapon = color;
  part.data.weakLabel = label;
  part.data.linkTo = parent.id;
  return part;
}

// 每位获救的桥工拉走一根供墨桩。缆绳拉紧后把桩从铜雀身上扯下来。
function* cutSupply(g: G, e: Enemy): Co {
  const crew = g.rescued;
  const pillars = [-240, 240, 0].map(dx => mark(g.attach(e, Pillar, [dx, 215]), 'purple', '供墨桩', e));
  let boat: Enemy | undefined;
  try {
    if (crew > 0) {
      boat = g.spawn({ sprite: 's2_rescueboat', hp: 1, invulnerable: true, noCollide: true }, -100, 610,
        b => { b.data.contentRole = 'prop'; b.data.decorative = true; });
      g.say('工头', '得意', '小满！你救下的桥工来拔桩了！', 2.5);
      boat.glow = 2;
      for (const p of pillars.slice(0, crew)) {
        p.data.linkTo = boat.id;
        p.data.weakWeapon = 'blue';
      }
      yield* boat.moveTo(122, 610, .65);
      // 留给玩家先开火的机会，已拆的桩不会再结算一遍。
      for (const p of pillars.slice(0, crew)) {
        if (p.dead) continue;
        g.fork(p.tween('offX', p.offX - 70, .22, 'inQuad'));
        yield* p.tween('offY', 278, .22, 'inQuad');
        if (!p.dead) g.damage(p, p.maxHp, p.x, p.y, false, 'ink');
      }
      yield* boat.moveTo(-120, 690, .8, 'inQuad');
      g.remove(boat);
    }
    for (;;) {
      const live = pillars.filter(p => !p.dead);
      e.data.weakLabel = live.length ? '供墨桩 × ' + live.length : '供墨已断 · 攻击胸口';
      if (live.length) {
        for (const p of live) {
          g.laser(p.x, p.y, PI / 2, { warn: 1.1, duration: .6, width: 16, color: 'amber', follow: p });
        }
      } else {
        g.fan(e.x, e.y + 150, PI / 2, 5, .7, 110, { color: 'magenta', shape: 'orb' });
      }
      yield* g.wait(2.7 / g.difficulty.aggression);
    }
  } finally {
    if (boat && !boat.dead) g.remove(boat);
    for (const p of pillars) if (!p.dead) g.remove(p);
  }
}

// 玩家把锁定线引向青桩后横移，铜雀会一头撞上去。打完一轮才换边。
function* baitDive(g: G, e: Enemy): Co {
  sayLine(g, 'M1-TQ-DIVE');
  for (let turn = 0; ; turn++) {
    const x = turn % 2 ? 665 : 235;
    const post = g.spawn({ sprite: 's2_node', hp: 1, invulnerable: true, noCollide: true }, x, 608,
      n => { n.data.contentRole = 'prop'; n.data.decorative = true; });
    post.glow = 2.8;
    post.scaleX = post.scaleY = 1.4;
    post.data.weakWeapon = 'blue';
    e.data.weakLabel = '飞到青桩正下方';
    const guide = g.laser(x, post.y, PI / 2, { warn: 5, duration: .1, width: 6, color: 'cyan', follow: post });
    let attack: ReturnType<G['laser']> | undefined;
    try {
      g.fx.charge(x, post.y, 100, 2, [.2, 1.4, 1.5]);
      g.fork(e.moveTo(450, 185, .85));
      const aligned = () => g.player.alive && g.player.y >= post.y && Math.abs(g.player.x - x) <= 82;
      let ready = false;
      for (let t = 0; t < 2.05; t += g.dt) {
        if (aligned() !== ready) {
          ready = !ready;
          post.tint = ready ? [1.7, 1.28, .55] : [1, 1, 1];
          e.data.weakLabel = ready ? '已对准 · 见红再闪' : '飞到青桩正下方';
          if (ready) {
            g.sfx('menu_move');
            g.fx.shockwave(x, post.y, 115, 4, .45);
          }
        }
        yield;
      }
      guide.kill();
      const hit = aligned();
      const route = hit ? x : Math.max(115, Math.min(785, g.player.x));
      e.data.weakLabel = '红线锁定 · 横移躲开';
      attack = g.laser(route, 250, PI / 2, { warn: 1.1, duration: .48, width: 23, color: 'red' });
      yield* e.moveTo(route, 185, 1.1 * g.difficulty.warn);
      yield* e.moveTo(route, 460, .36, 'inQuad');
      if (hit) {
        g.fx.shockwave(x, post.y, 380, 12, .6);
        g.fx.burst(x, post.y, 38, 200, [.25, 1.5, 1.7]);
        g.fx.shake(.3);
        g.remove(post);
        g.damage(e, e.maxHp * .42, x, 608, false, 'ink');
        g.clearBullets();
        g.drop('ink', x, 710);
        e.data.weakLabel = '撞桩！趁现在反击';
        g.caption('', '铜雀撞晕了，打它胸口！', 2);
        yield* g.wait(2.2);
      } else {
        g.fan(route, 615, PI / 2, 7, 1.7, 165, { shape: 'crystal', color: 'amber' });
        e.data.weakLabel = '下次让红线对准青桩';
        yield* g.wait(1.1);
      }
    } finally {
      guide.kill();
      attack?.kill();
      if (!post.dead) g.remove(post);
    }
  }
}

export const Sparrow: EnemyDef = {
  name: '守晨', sprite: 'b_sparrow_body', hp: 1, score: 100000, explosion: 'xl', drops: ['p', 'p'],
  hits: [[0, 48, 32]], boss: { name: '铜雀 · 守晨', phases: 6 },
  *ai(e, g) {
    const start = e.data.startPhase ?? 1;
    const wings = [false, true].map(mirror =>
      mark(g.attach(e, Wing, 'wingL', { mirror }), 'red', mirror ? '右翼炮' : '左翼炮', e));
    const tail = g.attach(e, {
      sprite: 'b_sparrow_tail', hp: 1, invulnerable: true, noCollide: true,
      deform: { sway: .045, speed: 3, weight: [.1, 1] },
    }, 'tail');
    const core = g.attach(e, { sprite: 'b_sparrow_core', hp: 1, invulnerable: true, noCollide: true }, 'core');
    const center = () => wings[0].dead === wings[1].dead ? 450 : wings[0].dead ? 540 : 360;
    e.invulnerable = true;
    for (const wing of wings) wing.invulnerable = true;
    yield* e.moveTo(450, 225, 1.7);
    e.invulnerable = false;
    for (const wing of wings) wing.invulnerable = false;
    if (start === 1) {
      sayLine(g, 'M1-TQ-IN');
      e.data.weakWeapon = 'red';
      e.data.weakLabel = '拆一翼，停一侧炮';
      yield* g.phase(e, { hp: 570, time: 17, name: '封锁铜道 · 击破一侧翼炮' }, function* (): Co {
        for (let k = 0; ; k++) {
          const wing = wings[k % 2];
          if (!wing.dead) {
            const side = wing.mirror ? 1 : -1;
            for (const anchor of ['gun1', 'gun2', 'gun3']) {
              const m = wing.anchor(anchor);
              g.laser(m.x, m.y, PI / 2, { warn: 1, duration: .55, width: 9, color: 'amber', follow: wing, anchor });
            }
            yield* g.wait(1.1 * g.difficulty.warn + .55);
            yield* e.moveTo(450 + side * 80, 225, .7);
          } else {
            yield* e.moveTo(center(), 310, .6);
            g.fan(e.x, e.y + 150, PI / 2, 5, .55, 135, { shape: 'orb', color: 'magenta' });
            yield* g.wait(1.25);
          }
        }
      });
    }
    if (start <= 2) {
      yield* e.moveTo(450, 225, .55);
      e.data.weakWeapon = 'purple';
      e.data.weakLabel = '断桩停火';
      yield* g.phase(e, { hp: 590, time: 16, name: '封道三桩 · 打掉一根，开出一路' }, () => cutSupply(g, e));
    }
    if (start <= 3) {
      e.data.weakWeapon = 'blue';
      yield* g.phase(e, { hp: 630, time: 18, name: '俯冲 · 把红线引到青桩上' }, () => baitDive(g, e));
    }
    if (start <= 4) {
      sayLine(g, 'M1-TQ-STRIP');
      for (const w of wings) if (!w.dead) g.fork(w.tween('offRot', w.mirror ? -.25 : .25, .8, 'outBack'));
      g.fork(tail.tween('scaleX', .38, .8, 'outBack'));
      g.fork(tail.tween('scaleY', 1.55, .8, 'outBack'));
      yield* e.moveTo(center(), 225, .8);
      const hilt = mark(g.attach(e, SwordHilt, [0, 190]), 'red', '剑柄', e);
      hilt.scaleX = hilt.scaleY = 1.42;
      e.data.weakWeapon = 'red';
      e.data.weakLabel = '打断剑柄';
      yield* g.phase(e, { hp: 610, time: 16, name: '尾羽化剑 · 打断剑柄，截住扫射' }, function* (): Co {
        for (let k = 0; ; k++) {
          if (!hilt.dead) {
            // 剑锋从中线扫向一侧。缺翼侧没有支撑，扫不到那一边。
            const wing = wings[k % 2];
            const sweep = wing.dead ? 0 : (wing.mirror ? -.53 : .53);
            g.laser(hilt.x, hilt.y, PI / 2, {
              warn: 1, duration: .78, width: 16, color: 'amber', follow: hilt, sweep: sweep / g.difficulty.warn,
            });
            yield* g.wait(g.difficulty.warn + .85);
          } else {
            e.data.weakLabel = '剑柄已断 · 攻击胸口';
            g.fan(e.x, e.y + 155, PI / 2, 5, 1.55, 150, { shape: 'petal', color: 'magenta' });
            yield* g.wait(1.55);
          }
          yield* e.moveTo(center(), k % 2 ? 225 : 295, .6);
        }
      });
      if (!hilt.dead) g.remove(hilt);
    }
    if (start <= 5) {
      sayLine(g, 'M1-TQ-SHY', { spaced: true });
      yield* e.moveTo(450, 230, .5);
      const latches = [-1, 1].map(side => mark(g.attach(e, Latch, [side * 205, 185]), 'purple', '锁扣', e));
      e.data.weakWeapon = 'purple';
      e.data.weakLabel = '打掉锁扣 · 清弹';
      yield* g.phase(e, { hp: 570, time: 15, name: '旧友解甲 · 击破锁扣清弹' }, function* (): Co {
        // 两个锁扣绕过胸口交错，靠拢时可以一笔圈住两个。
        let next = 0;
        for (let t = 0; ; t += g.dt) {
          const a = t * .98;
          for (let i = 0; i < 2; i++) {
            const latch = latches[i];
            if (latch.dead) continue;
            const side = i ? 1 : -1;
            latch.offX = side * 205 * Math.cos(a);
            latch.offY = 223 + side * 55 * Math.sin(a);
            if (t >= next) g.ring(latch.x, latch.y, 9, 108, {
              shape: 'orb', color: 'magenta', angVel: side * .16, life: 7,
            }, a);
          }
          if (t >= next) {
            next = t + 1.85 / g.difficulty.aggression;
            if (latches.every(n => n.dead)) {
              e.data.weakLabel = '胸甲已开';
              core.glow = 2.5;
              g.fan(e.x, e.y + 150, PI / 2, 3, .8, 125, { shape: 'orb', color: 'magenta' });
            }
          }
          yield;
        }
      });
      for (const latch of latches) if (!latch.dead) g.remove(latch);
    }
    e.data.weakWeapon = 'purple';
    e.data.weakLabel = '圈住紫弹，反击胸口';
    core.glow = 2.4;
    yield* g.phase(e, { hp: 390, time: 12, name: '归晨一笔 · 迎击最后一轮弹雨' }, function* (): Co {
      for (let k = 0; ; k++) {
        g.fx.charge(e.x, e.y + 100, 80, .75, [1.5, .3, .95]);
        yield* g.wait(.75);
        g.fan(e.x, e.y + 148, g.aim(e.x, e.y + 148), 9, 1.24, 170, { shape: 'orb', color: 'magenta', size: 12 });
        yield* e.moveTo(k % 2 ? 555 : 345, 245, 1.3);
      }
    });
    yield* e.moveTo(450, 230, .45);
    // 将胸口原有的齿轮拉出。重画时保留同一枚齿轮，射击无法代替闭环。
    e.invulnerable=true;
    e.data.weakWeapon=e.data.weakLabel=undefined;
    for(const w of wings){
      w.invulnerable=true;
      w.data.weakWeapon=w.data.weakLabel=undefined;
    }
    const chest=core.offY;
    mark(core,'purple','返光核',e);
    core.glow=2.4;
    g.fork(core.tween('offRot',PI,.8,'outCubic'));
    g.fx.charge(core.x,e.y+225,100,.8,[.35,1.2,1.4]);
    yield* core.tween('offY',225,.8,'outCubic');
    while(!(yield* g.sealTarget(core,'归晨一笔','圈住返光核，让晨光回到铜雀胸口'))){
      sayLine(g,'M1-TQ-RETRY',{repeat:true});
      g.fx.charge(core.x,core.y,90,1,[.35,1.2,1.4]);
      yield* g.wait(1);
    }

    core.data.weakWeapon=core.data.weakLabel=undefined;
    core.tint=[1.6,1.1,.45];
    g.fork(core.tween('offRot',2*PI,.5,'inQuad'));
    yield* core.tween('offY',chest,.5,'inQuad');
    e.data.bodyPhase='dawn';
    g.fx.shockwave(core.x,core.y,430,12,.7);
    g.fx.burst(core.x,core.y,42,215,[1.7,1.1,.35]);
    g.bg(0,0,3);g.bg(2,1,3);
    for(const w of wings)if(!w.dead){
      const side=w.mirror?1:-1;
      g.fork(w.tween('offX',side*315,.8,'outCubic'));
      g.fork(w.tween('offRot',side*.9,.8));
      g.fork(w.tween('alpha',0,.8,'inQuad'));
    }
    g.fork(tail.tween('offY',-285,.8));
    yield* tail.tween('alpha',0,.8);
    for(const w of wings)if(!w.dead)g.remove(w);
  },
};

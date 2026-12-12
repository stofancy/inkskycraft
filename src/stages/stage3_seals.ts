// 鲲鹏共用三垣。首破的一枚跟着玩家飞过化身演出，其余两枚留给衡天施招。
import type { Co, G } from '../game/api';
import type { Enemy, EnemyDef } from '../game/enemy';
import { PI } from './stage3_enemies';

export const Node: EnemyDef = { sprite: 's3_node', hp: 105, score: 1400, noCollide: true };
const signs = [
  { name: '卸甲', color: 'red', tint: [2, .48, .3], line: '鲲鹏的甲裂了，直击本体和双翼！' },
  { name: '回墨', color: 'blue', tint: [.35, 1.7, 2], line: '它每次出招，青印都会替你回墨。' },
  { name: '压阵', color: 'purple', tint: [1.65, .47, 1.85], line: '紫印会压住风，每轮替你扫一次弹。' },
] as const;

export function mark(n: Enemy, weapon: string, label: string, phase: string) {
  n.data.contentRole = 'part';
  n.data.weakWeapon = weapon;
  n.data.weakLabel = label;
  n.data.bodyPhase = phase;
  n.data.linkTo = n.parent?.id;
  return n;
}

export function sign(n: Enemy, i: number) {
  const kind = signs[i];
  n.data.sign = i;
  n.tint = [...kind.tint];
  n.scaleX = n.scaleY = 1.55;
  return mark(n, kind.color, kind.name, 'revoke');
}

function* followPlayer(n: Enemy, g: G): Co {
  n.scaleX = n.scaleY = .75;
  n.glow = 2;
  for (;;) {
    const t = Math.min(1, g.dt * 10);
    n.x += (g.player.x + (g.player.x > 820 ? -48 : 48) - n.x) * t;
    n.y += (g.player.y + 24 - n.y) * t;
    n.angle += g.dt;
    yield;
  }
}

// 玩家贴身的小印是两个首领之间唯一需要延续的实体，直接进入鹏的检查点时没有它。
export function* chooseSign(g: G, body: Enemy): Co {
  const nodes: Enemy[] = [];
  function closeOffer() {
    for (const n of nodes) {
      n.invulnerable = n.data.decorative = true;
      n.data.weakLabel = n.data.weakWeapon = undefined;
      n.data.bodyPhase = 'hostile';
    }
  }
  const def: EnemyDef = {
    ...Node,
    onDeath(n) {
      // 同一笔圈中多枚、全屏泼墨或同帧溅射时，只有最先受到致命伤的一枚能转手。
      body.data.firstNode = n.data.sign;
      closeOffer();
      const ally = g.spawn({ ...Node, invulnerable: true, ai: followPlayer }, n.x, n.y, a => {
        a.data.contentRole = 'prop';
        a.data.decorative = true;
        a.data.skySeal = n.data.sign;
        a.tint = n.tint;
      });
      g.fx.burst(n.x, n.y, 30, 180, ally.tint);
      g.sfx('counter_success');
      g.clearBullets();
      body.hp = 0;
    },
  };
  body.data.weakLabel = '先破一印，余印归敌';
  for (let i = 0; i < 3; i++) {
    const n = sign(g.attach(body, def, [(i - 1) * 245, 400]), i);
    // 展签时让自动射击穿过。玩家能提前飞到选定的一侧。
    n.data.decorative = true;
    n.alpha = .62;
    nodes.push(n);
  }
  body.data.offer = true;
  yield* g.phase(body, { hp: 1, time: 14, name: '三垣择一' }, function* () {
    // 主动提笔可以提前选印。
    yield* g.until(() => g.brush.active, 1.9);
    for (const n of nodes) {
      n.data.decorative = false;
      n.alpha = 1;
      n.glow = 2;
      g.fx.charge(n.x, n.y, 65, .42, n.tint);
    }
    for (let k = 0; ; k++) {
      yield* g.wait(1.4 / g.difficulty.aggression);
      const n = nodes[k % 3];
      g.fan(n.x, n.y, g.aim(n.x, n.y), 5, .9, 135, { color: n.tint, shape: 'crystal' });
    }
  });
  body.data.offer = false;
  const first = body.data.firstNode;
  if (first != null) g.caption(['曜雀', '青璃', '墨鸢'][first], signs[first].line, 2.8);
  else {
    closeOffer();
    g.caption('衡天', '三枚印都还在我手里。', 2.4);
  }
  for (const n of nodes) if (!n.dead) {
    g.fork(n.tween('offX', n.offX * .28, .62, 'inQuad'));
    g.fork(n.tween('offY', 210, .62, 'inQuad'));
    g.fork(n.tween('alpha', 0, .62, 'inQuad'));
  }
  yield* g.wait(.65);
  for (const n of nodes) if (!n.dead) g.remove(n);
}

export function heldSign(g: G) {
  return g.liveEnemies().find(n => n.data.skySeal != null);
}

export function activate(g: G, body: Enemy, ally?: Enemy) {
  const i = ally?.data.skySeal;
  body.data.firstNode = i;
  body.data.armorBroken = i === 0;
  body.data.suppressed = i === 2;
  if (!ally) return;
  g.fx.burst(ally.x, ally.y, 12, 85, ally.tint, .36);
  if (i === 1) g.player.ink = Math.min(1, g.player.ink + .36);
  if (i === 2) g.clearBullets();
}

// 红印劈出双刃，中间可以穿行。青印追旧位，紫印向两边卷起，正下方留缝。
export function* cast(g: G, n: Enemy): Co {
  n.glow = 3;
  g.fx.charge(n.x, n.y, 65, .72, n.tint);
  const aim = g.aim(n.x, n.y);
  if (n.data.sign === 0) {
    for (const d of [-1, 1]) {
      g.laser(n.x, n.y, PI / 2 + d * .29, { warn: 1.1, duration: .43, width: 16, color: 'red', follow: n });
    }
    yield* g.until(() => n.dead, 1.1 * g.difficulty.warn + .45);
  } else {
    yield* g.until(() => n.dead, .72 * g.difficulty.warn);
    if (n.dead) return;
    g.sfx('enemy_shot_big');
    for (const d of [-1, 1]) {
      if (n.data.sign === 1) {
        g.fan(n.x, n.y, aim, 7, .9, 190 + d * 44, { shape: 'rice', size: 10, color: 'cyan' });
      } else {
        g.fan(n.x, n.y, PI / 2 + d * .7, 8, .92, 165, {
          shape: 'petal', color: 'magenta', angVel: d * .1, life: 6,
        });
      }
    }
  }
  n.glow = 1;
}

// 失去的招式会从轮转中永久消失。显出原本的印色和出招位置后才发动。
export function* enemyTurn(g: G, body: Enemy, ally: Enemy | undefined, turn: number, y: number): Co {
  activate(g, body, ally);
  const ids = [0, 1, 2].filter(i => i !== body.data.firstNode);
  const n = sign(g.attach(body, { ...Node, invulnerable: true }, [0, y]), ids[turn % ids.length]);
  n.data.decorative = true;
  n.data.bodyPhase = 'hostile';
  n.data.weakLabel = n.data.weakWeapon = undefined;
  try {
    yield* cast(g, n);
    yield* n.tween('alpha', 0, .27);
  } finally {
    g.remove(n);
  }
}

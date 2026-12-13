// 鲲鹏共用三垣。亲取的一枚跟着玩家飞过化身演出，其余两枚留给衡天施招。
import { extractLoops, pointInPoly, segDist2 } from '../core/math';
import type { Co, G } from '../game/api';
import type { Enemy, EnemyDef } from '../game/enemy';
import { PI } from './stage3_enemies';

export const Node: EnemyDef = { sprite: 's3_node', hp: 105, score: 1400, noCollide: true };
const signs = [
  { name: '卸甲', benefit: '破甲增伤', color: 'red', tint: [2, .48, .3], line: '鲲鹏的甲裂了，直击本体和双翼！' },
  { name: '回墨', benefit: '每轮补墨', color: 'blue', tint: [.35, 1.7, 2], line: '它每次出招，青印都会替你回墨。' },
  { name: '压阵', benefit: '挡风清弹', color: 'purple', tint: [1.65, .47, 1.85], line: '紫印会压住风，每轮替你扫一次弹。' },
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

export const SIGN_RADIUS = 89;

export interface SignOffer {
  focus?: Enemy;
  progress: number;
  prompt: string;
}

// 一次只取一印。预览时首尾靠拢便显示圈内目标，松手时按实战规则检查所有闭环。
function inkTargets(nodes: Enemy[], pts: readonly number[], released: boolean) {
  const closed = pts.length >= 8 && Math.hypot(pts[0] - pts.at(-2)!, pts[1] - pts.at(-1)!) <= 120;
  const loops = released ? extractLoops(pts) : closed ? [pts] : [];
  return nodes.filter(n => {
    if (loops.some(loop => pointInPoly(n.x, n.y, loop))) return true;
    for (let i = 2; i < pts.length; i += 2) {
      if (segDist2(n.x, n.y, pts[i - 2], pts[i - 1], pts[i], pts[i + 1]) <= SIGN_RADIUS ** 2) return true;
    }
    return false;
  });
}

function* takeSign(g: G, body: Enemy, nodes: Enemy[], cue: SignOffer): Co {
  const p = g.player, brush = g.brush;
  const startX = p.x, startY = p.y;
  let x = p.x, y = p.y, moved = false, retry = 0;
  // 上一招提起的笔即使在展印后才松手，也不能替玩家选印。
  const carried = brush.active ? brush.pts : undefined;
  let seen = brush.released;
  for (;;) {
    const stroke = brush.released;
    const fresh = stroke !== seen && stroke !== carried;
    seen = stroke;
    const drawing = brush.active && brush.pts !== carried;
    const targets = fresh ? inkTargets(nodes, stroke, true) : drawing ? inkTargets(nodes, brush.pts, false) : [];
    const still = Math.hypot(p.x - x, p.y - y) <= 30 * g.dt;
    x = p.x;
    y = p.y;
    // 展印前已经停在光圈里时，需要再移一下。飞越光圈不会触发。
    if (Math.hypot(x - startX, y - startY) >= 32) moved = true;
    const pilot = p.alive && !brush.active && !fresh
      ? nodes.find(n => Math.hypot(x - n.x, y - n.y) <= SIGN_RADIUS) : undefined;
    const focus = pilot ?? (targets.length === 1 ? targets[0] : undefined);
    if (focus !== cue.focus) {
      if (focus) g.sfx('menu_move');
      cue.focus = focus;
      cue.progress = 0;
    }
    cue.progress = pilot && moved && still ? Math.min(1, cue.progress + g.dt / .65) : 0;
    if (focus && (fresh || cue.progress === 1)) {
      const i = focus.data.sign;
      body.data.firstNode = i;
      body.data.weakLabel = signs[i].name + '归你';
      cue.prompt = signs[i].name + '印随行';
      g.chapterPath.skySeal = i;
      carrySign(g, i, focus.x, focus.y);
      g.fx.burst(focus.x, focus.y, 30, 180, focus.tint);
      g.fx.shockwave(focus.x, focus.y, 175, 6, .46);
      g.sfx('counter_success');
      g.remove(focus);
      for (const n of nodes) n.alpha = .48;
      body.hp = 0;
      return;
    }
    if (fresh) {
      retry = g.t + 1.5;
      g.player.ink = Math.max(.55, g.player.ink);
    }
    if (drawing) {
      if (targets.length > 1) cue.prompt = '划到多印了，再选一枚';
      else cue.prompt = focus ? '松手取' + focus.data.weakLabel + '印' : '只划一印，或圈住它';
    } else if (pilot) {
      cue.prompt = moved ? '停稳取' + pilot.data.weakLabel + '印，移开取消' : '在圈内挪一步，再停稳';
    } else {
      cue.prompt = g.t < retry ? '一笔只取一印，再试一次' : '飞入光圈停稳，或划过一印';
    }
    for (const n of nodes) {
      n.alpha = focus && n !== focus ? .48 : 1;
      n.glow = n === focus ? 3 : 1;
    }
    yield;
  }
}

// 三枚印只响应战机停驻和玩家亲笔，不接流弹、伙伴、招式或泼墨的伤害。
export function* chooseSign(g: G, body: Enemy): Co {
  const cue: SignOffer = { progress: 0, prompt: '' };
  const nodes = signs.map((kind, i) => {
    const n = sign(g.attach(body, { ...Node, invulnerable: true }, [(i - 1) * 268, 475]), i);
    n.data.decorative = true;
    n.data.benefit = kind.benefit;
    n.data.weakWeapon = undefined;
    return n;
  });
  body.data.offer = cue;
  body.data.weakLabel = '夺一印随行，余印归敌';
  g.player.ink = Math.max(.65, g.player.ink);
  g.clearBullets();
  yield* g.phase(body, { hp: 1, time: 14, name: '三垣择一' }, () => takeSign(g, body, nodes, cue));
  body.data.offer = false;
  const first = body.data.firstNode;
  if (first != null) g.caption(['曜雀', '青璃', '墨鸢'][first], signs[first].line, 2.8);
  else g.caption('衡天', '三枚印都还在我手里。', 2.4);
  for (const n of nodes) if (!n.dead) {
    n.data.bodyPhase = 'hostile';
    n.data.weakLabel = undefined;
    g.fork(n.tween('offX', n.offX * .28, .62, 'inQuad'));
    g.fork(n.tween('offY', 210, .62, 'inQuad'));
    g.fork(n.tween('alpha', 0, .62, 'inQuad'));
  }
  yield* g.wait(.65);
  for (const n of nodes) if (!n.dead) g.remove(n);
}

function carrySign(g: G, i: number, x: number, y: number) {
  return g.spawn({ ...Node, invulnerable: true, ai: followPlayer }, x, y, a => {
    a.data.contentRole = 'prop';
    a.data.decorative = true;
    a.data.skySeal = i;
    a.tint = [...signs[i].tint];
  });
}

export function heldSign(g: G) {
  const current = g.liveEnemies().find(n => n.data.skySeal != null);
  const i = g.chapterPath.skySeal;
  if (current || i == null) return current;
  return carrySign(g, i, g.player.x + 48, g.player.y + 24);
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

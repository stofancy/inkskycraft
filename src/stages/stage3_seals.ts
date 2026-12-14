// 鲲鹏共用三垣。亲取的一枚跟着玩家飞过化身演出，其余两枚留给衡天施招。
import { extractLoops, pointInPoly, segDist2 } from '../core/math';
import type { Co, G, Laser } from '../game/api';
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

// 选印时的缩影、出手前的空隙与真正的弹道共用角度。
export const SIGN_ATTACK = {
  blades: .29, fan: .9, rays: 7, petal: .7, petals: 8, speed: 165, spread: .92, turn: .1, echo: .42,
} as const;

export interface SignVolley {
  at: number;
  duration: number;
  aim: number;
  ally?: Enemy;
  counterAt?: number;
}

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

// 化鹏后，横划方向决定把截住的敌印掷向哪一翼。短笔、纵划、画圈或该翼已断，仍反击本体。
function deflectTo(n: Enemy, stroke: readonly number[]) {
  const x = stroke.at(-2)!, dx = x - stroke[0], dy = stroke.at(-1)! - stroke[1];
  if (Math.abs(dx) < 96 || Math.abs(dx) < Math.abs(dy) || (stroke[0] - n.x) * (x - n.x) > 0) return;
  if (extractLoops(stroke).some(loop => pointInPoly(n.x, n.y, loop))) return;
  return n.parent?.children.find(p => p.data.bodyPhase === 'wing' && p.mirror === (dx > 0) && !p.dead && !p.invulnerable);
}

export function unpinWing(g: G, wing: Enemy) {
  const pin: Enemy | undefined = wing.data.pin;
  if (!pin) return;
  g.remove(pin);
  wing.data.pin = undefined;
}

// 直接把刚才正蓄力的那枚印钉在翼面上，不额外生成敌机或掉落。再次击中同一翼会破翼。
function* pinWing(g: G, n: Enemy, wing: Enemy): Generator<unknown, boolean, unknown> {
  const body = n.parent!, side = wing.mirror ? 1 : -1;
  const from = n.offY, dx = wing.x - body.x, dy = wing.y - body.y;
  const start = g.t;
  n.data.cue = n.data.linkTo = undefined;
  for (;;) {
    const u = Math.min(1, (g.t - start) / .34);
    n.offX = dx * u;
    n.offY = from + (dy - from) * u - Math.sin(Math.PI * u) * 74;
    n.offRot = side * PI * u;
    n.scaleX = n.scaleY = 1.55 - .36 * u;
    if (u === 1) break;
    yield;
  }
  if (wing.dead) return false;
  unpinWing(g, wing);
  g.fx.burst(wing.x, wing.y, 17, 156, n.tint);
  g.fx.shockwave(wing.x, wing.y, 176, 5, .45);
  g.sfx('boss_part', {pan: side * .63, vol: .75});
  g.damage(wing, wing.maxHp * .75, wing.x, wing.y, true, 'ink');
  if (!wing.dead) {
    n.glow = 1.6;
    n.data.pinned = true;
    n.data.bodyPhase = 'wingSeal';
    wing.data.pin = n;
  }
  return true;
}

// 只有从鲲手里亲自夺印才能反制。必须在敌印出现后起笔，不能用上一笔连挡两次。
function* windup(g: G, n: Enemy, volley: SignVolley, beams: Laser[]): Co {
  const { brush } = g;
  const pending = brush.active ? brush.pts : undefined;
  let seen = brush.released;
  while (!n.dead && g.t < volley.at + volley.duration) {
    const stroke = brush.released;
    if (volley.ally && stroke !== seen && stroke !== pending && g.player.alive && inkTargets([n], stroke, true).length) {
      volley.counterAt = g.t;
      for (const beam of beams) beam.kill();
      const wing = deflectTo(n, stroke);
      if (n.parent) n.parent.data.hudHint = wing ? (wing.mirror ? '封右翼' : '封左翼') : '敌印已破，追击本体';
      g.sfx('counter_success');
      g.fx.burst(volley.ally.x, volley.ally.y, 10, 90, volley.ally.tint);
      yield* g.wait(SIGN_ATTACK.echo);
      if (n.dead || !n.parent) return;
      g.fx.shockwave(n.x, n.y, 196, 5, .43);
      if (wing && !wing.dead && (yield* pinWing(g,n,wing))) return;
      g.damage(n.parent, n.parent.maxHp * .09, n.x, n.y, true, 'ink', 'mechanism');
      return;
    }
    seen = stroke;
    yield;
  }
}

// 红印劈出双刃，中间可以穿行。青印追旧位，紫印向两边卷起，正下方留缝。
export function* cast(g: G, n: Enemy, ally?: Enemy): Co {
  n.glow = 3;
  const hostile = n.data.bodyPhase === 'hostile';
  const red = n.data.sign === 0;
  const warn = red ? 1.1 : hostile ? 1.02 : .72;
  const duration = warn * g.difficulty.warn;
  const aim = g.aim(n.x, n.y);
  const beams: Laser[] = [];
  if (red) {
    for (const d of [-1, 1]) {
      beams.push(g.laser(n.x, n.y, PI / 2 + d * SIGN_ATTACK.blades, { warn, duration: .43, width: 16, color: 'red', follow: n }));
    }
  }
  if (hostile) {
    const volley: SignVolley = { at: g.t, aim, duration, ally };
    n.data.cue = 'sealDuel';
    n.data.volley = volley;
    yield* windup(g, n, volley, beams);
    n.data.cue = undefined;
    if (volley.counterAt != null) return;
  } else {
    // 阵眼阶段仍由原有开锁方式中断，不可划一笔直接消除。
    g.fx.charge(n.x, n.y, 65, .72, n.tint);
    yield* g.until(() => n.dead, duration);
  }
  if (n.dead) return;
  if (red) yield* g.until(() => n.dead, .45);
  else {
    g.sfx('enemy_shot_big');
    for (const d of [-1, 1]) {
      if (n.data.sign === 1) {
        g.fan(n.x, n.y, aim, SIGN_ATTACK.rays, SIGN_ATTACK.fan, 190 + d * 44, { shape: 'rice', size: 10, color: 'cyan' });
      } else {
        g.fan(n.x, n.y, PI / 2 + d * SIGN_ATTACK.petal, SIGN_ATTACK.petals, SIGN_ATTACK.spread, SIGN_ATTACK.speed, {
          shape: 'petal', color: 'magenta', angVel: d * SIGN_ATTACK.turn, life: 6,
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
  const hint = body.data.hudHint;
  body.data.hudHint = ['双刃之间有空隙', '青扇锁定，横移避开', '花瓣外卷，中间可过'][n.data.sign];
  if (ally && body.children.some(p => !p.dead && p.data.bodyPhase === 'wing'))
    body.data.hudHint = '横划封同侧翼，圈印击心';
  try {
    yield* cast(g, n, ally);
    if (!n.data.pinned) yield* n.tween('alpha', 0, .27);
  } finally {
    body.data.hudHint = hint;
    if (!n.data.pinned) g.remove(n);
  }
}

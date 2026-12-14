import type { Co, G } from '../game/api';
import type { Enemy, EnemyDef } from '../game/enemy';

// 雷公退场后，三张网让出左、右、左三条航路。最后一条正对接力引雷的左柱。
const passes = {
  wake: { left: 0, right: 300, leader: 605, release: 110, warn: 1.5, speed: 400 },
  web:  { left: 580, right: 808, leader: 230, release: -120, warn: 1.4, speed: 430 },
  sail: { left: 124, right: 336, leader: 660, release: 224, warn: 1.2, speed: 470 },
};
export type WebPass = keyof typeof passes;
export interface CloudWeb {
  left: number;
  right: number;
  leader: Enemy;
  warning: boolean;
  opened: number;
}

// 护卫从两侧逐对切入，越过领队后向上翻飞，把网下的缺口留给玩家。
function* escort(e: Enemy, side: number, rank: number): Co {
  const x = 450 + side * (rank % 2 ? 120 : 300);
  yield* e.moveTo(x, 145, .55);
  yield* e.moveTo(450 + side * 55, 285, .65, 'inOutQuad');
  e.vel(-Math.PI / 2 - side * .8, 490);
}

export function* cloudWeb(g: G, kind: WebPass, count: number, leader: EnemyDef,
  wings: [EnemyDef, EnemyDef], index: number): Co {
  const pass = passes[kind], dir = Math.sign(pass.release);
  const group: Enemy[] = [];
  function spawn(def: EnemyDef, x: number) {
    const n = g.spawn({ ...def, ai: undefined }, x, -45, e => {
      e.data.contentRole = 'normal';
      e.data.encounter = index;
      e.data.formation = kind;
    });
    group.push(n);
    return n;
  }
  const anchor = spawn(leader, pass.leader);
  anchor.run(anchor.moveTo(pass.leader, 246, .7));
  anchor.data.weakWeapon = kind === 'web' ? 'purple' : 'blue';
  const web: CloudWeb = { left: pass.left, right: pass.right, leader: anchor, warning: true, opened: 0 };
  const y = 388, span = (1220 - y) / pass.speed;
  const knot = g.spawn({ sprite: 's3_node', hp: 1, noCollide: true }, dir > 0 ? web.right : web.left, y, e => {
    e.data.contentRole = 'prop';
    e.data.decorative = true;
    e.data.cue = 'cloudWeb';
    e.data.web = web;
    e.scaleX = e.scaleY = .7;
  });
  const opts = { warn: pass.warn, duration: span, length: 900, width: 16, color: 'magenta' } as const;
  const left = web.left ? g.laser(web.left, y, Math.PI, opts) : null;
  const right = g.laser(web.right, y, 0, opts);
  // 与光束同帧起算。两段网共用提示的端点，击破只向外松开，原有安全区始终有效。
  const delay = pass.warn * g.difficulty.warn;
  let broken = -1;
  try {
    for (let t = g.dt; t < delay + span; t += g.dt) {
      const rank = Math.floor((group.length - 1) / 2);
      if (group.length < count && t >= .25 + rank * .42) {
        const side = group.length % 2 ? -dir : dir;
        const wing = spawn(wings[(group.length - 1) % 2], 450 + side * 360);
        wing.run(escort(wing, side, rank));
      }
      if (t >= delay + span - .7 && anchor.vy === 0 && !anchor.dead) anchor.vel(-Math.PI / 2, 540);
      if (anchor.dead && broken < 0) {
        broken = t;
        g.fx.burst(knot.x, knot.y, 14, 145, [.4, 1.5, 1]);
        g.sfx('slash');
      }
      web.opened = broken < 0 ? 0 : Math.min(1, (t - broken) / .36);
      knot.x = (dir > 0 ? pass.right : pass.left) + pass.release * web.opened;
      if (dir > 0) web.right = knot.x;
      else web.left = knot.x;
      if (web.warning && t >= delay) {
        web.warning = false;
        // 鲸尾和云帆只在网下助推，保持在缺口内的战机不会被吹出。
        if (kind !== 'web') g.force({ mode:'wind', x:780, y:880, radius:420, vx:-1, vy:0, strength:100, duration:.85 });
      }
      knot.y = right.y = y + Math.max(0, t - delay) * pass.speed;
      right.x = web.right;
      if (left) { left.x = web.left; left.y = knot.y; }
      yield;
    }
  } finally {
    left?.kill();
    right.kill();
    g.remove(knot);
    for (const n of group) g.remove(n);
  }
}

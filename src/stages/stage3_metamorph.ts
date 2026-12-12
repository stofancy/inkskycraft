// 鲲化鹏。前后两首领各自管配乐、战斗和检查点，换甲动作共用一条时间轴。
import { clamp, Ease, lerp } from '../core/math';
import type { Co, G } from '../game/api';
import type { Enemy, EnemyDef } from '../game/enemy';

export interface Metamorph {
  elapsed: number;
  kun: Enemy;
  fins: Enemy[];
  peng?: Enemy;
  wings: Enemy[];
}

function beat(t: number, start: number, end: number) {
  return Ease.inOutSine(clamp((t - start) / (end - start), 0, 1));
}

// 先把肩鳍从水下翻出来。吞天会在任意位置、倾角结束，接住上一帧的姿势再回中。
export function* dive(g: G, body: Enemy, fin: EnemyDef): Co {
  body.data.weakLabel = body.data.weakWeapon = undefined;
  body.data.bodyPhase = 'transform';
  body.invulnerable = body.data.decorative = true;
  g.sfx('line:city');
  g.caption('衡天', '我一松手，整座城都会掉下去！', 3);
  // 鲲的战斗实体由 g.boss 自动收走。独立的甲壳和鳍留给下一段，始终画在鹏身后面。
  const shell = g.spawn({ sprite: body.def.sprite, hp: 1, invulnerable: true, noCollide: true }, body.x, body.y);
  shell.data.contentRole = 'prop';
  shell.data.decorative = true;
  body.alpha = body.glow = 0;
  const fins = [false, true].map(mirror => {
    const n = g.attach(shell, { sprite: fin.sprite, hp: 1, invulnerable: true, noCollide: true }, 'finL', { mirror });
    n.data.decorative = true;
    return n;
  });
  const m: Metamorph = { elapsed: 0, kun: shell, fins, wings: [] };
  body.data.metamorph = m;
  for (;;) {
    const t = m.elapsed, center = beat(t, 0, .67), dip = beat(t, .67, 1.27);
    shell.x = lerp(body.x, 450, center);
    shell.y = lerp(body.y, 143, center) + 39 * dip;
    shell.angle = body.angle * (1 - center);
    const lift = beat(t, .35, 1.1);
    for (const n of fins) {
      const side = n.mirror ? 1 : -1;
      n.offRot = side * (.68 - 1.04 * lift + .2 * beat(t, 1.1, 1.27));
      n.scaleX = .16 + lift * .84;
      n.scaleY = .78 + lift * .22;
      n.glow = 1 + lift * 1.8;
      n.alpha = beat(t, .35, .64);
    }
    if (t >= 1.27) break;
    yield;
    if (t < 1.22 && t + g.dt >= 1.22) g.fx.shockwave(450, 462, 380, 9, .65);
    m.elapsed += g.dt;
  }
  // 仅本场仍在屏上的甲壳能接续。直接演武和重开都没有此对象。
  shell.data.kunShell = m;
}

// 鲲、鹏各自的天城在原画中分别为 (0,34) × 1、(0,-68) × .65。
// 换甲时把两座城的塔尖和底梁精确重合，甲壳收进鹏身后再把尾部卷入云下。
function bodyPose(t: number, kun: Enemy, peng: Enemy) {
  const dive = beat(t, 1.27, 2.02), rise = beat(t, 2.06, 2.68);
  const drive = beat(t, 2.89, 3.25), settle = beat(t, 3.25, 3.56);
  const cityY = 216 + 55 * dive - 36 * rise - 30 * drive + 30 * settle;
  const fold = beat(t, 2.06, 2.34);
  kun.scaleX = 1 - .35 * dive;
  kun.scaleY = kun.scaleX * (1 - .65 * fold);
  kun.y = cityY - 34 * kun.scaleY;
  kun.alpha = 1 - fold;
  peng.scaleX = peng.scaleY = kun.scaleX / .65;
  peng.x = 450;
  peng.y = cityY + 68 * peng.scaleY;
  // 额甲卡合时只给三四帧余辉，避免鲸口与双目长时间重叠。
  peng.alpha = beat(t, 1.917, 1.98);
}

function unfold(t: number, kun: Enemy, peng: Enemy, fin: Enemy, wing: Enemy) {
  const side = wing.mirror ? 1 : -1;
  const fold = beat(t, 1.27, 1.73), spread = beat(t, 2.18, 2.84);
  const drive = beat(t, 2.84, 3.18), settle = beat(t, 3.18, 3.56);
  // 甲片向内合拢，盖住鲸口。肩锁拉开时，鹏的双目从金甲下露出。
  const close = beat(t, 1.63, 1.95) - beat(t, 1.97, 2.42);
  const [ax, ay] = peng.info.anchors.wingL;
  wing.offX = side * lerp(-ax, 9, close);
  wing.offY = ay + 58 * close;
  wing.offRot = side * (.72 - .98 * spread + .53 * drive - .27 * settle);
  wing.scaleX = .78 + .22 * spread - .04 * (drive - settle);
  wing.scaleY = .74 + .26 * spread + .06 * (drive - settle);
  wing.alpha = beat(t, 1.73, 1.93);
  wing.glow = 1 + 1.8 * (1 - spread);

  // 两副铰链根部不同，换羽以画中的蓝色轴心为准。此时鲸身已经转正。
  fin.offRot = side * (-.16 + .88 * fold);
  const [x, y] = kun.info.anchors.finL;
  fin.offX = fin.mirror ? -x : x;
  fin.offY = y;
  wing.syncToParent();
  fin.syncToParent();
  fin.offX += (wing.x - fin.x) * fold / kun.scaleX;
  fin.offY += (wing.y - fin.y) * fold / kun.scaleY;
  fin.alpha = 1 - beat(t, 1.93, 2.08);
}

export function* takeFlight(g: G, m: Metamorph, body: Enemy, wings: Enemy[]): Co {
  m.peng = body;
  m.wings = wings;
  body.data.metamorph = m;
  body.data.decorative = true;
  for (const wing of wings) {
    wing.data.decorative = true;
    wing.data.weakLabel = wing.data.weakWeapon = undefined;
  }
  try {
    while (m.elapsed < 3.6) {
      const t = m.elapsed;
      m.elapsed = Math.min(3.6, t + g.dt);
      bodyPose(m.elapsed, m.kun, body);
      wings.forEach((w, i) => unfold(m.elapsed, m.kun, body, m.fins[i], w));
      if (t < 2.52 && m.elapsed >= 2.52) {
        g.fx.shockwave(450, body.y + 40, 505, 12, .8);
        g.fx.impulse?.(0, 6);
      }
      if (m.elapsed < 3.6) yield;
    }
  } finally {
    g.remove(m.kun);
    body.data.metamorph = undefined;
  }
  body.data.decorative = false;
  for (const wing of wings) wing.data.decorative = false;
}

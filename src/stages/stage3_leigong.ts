import type { Co, G } from '../game/api';
import type { Enemy, EnemyDef } from '../game/enemy';
import { PI } from './stage3_enemies';
import { stormSupport, strikePart } from './stage3_extra';
import { mark, Node } from './stage3_seals';

// 先看哪只锤在抬，再听落锤。断锤后该拍留空，两锤皆断立即进入鼓心。
function* hammerBeat(g: G, body: Enemy): Co {
  const pair: Enemy[] = [];
  const hammer: EnemyDef = {
    ...Node, hp: 165, score: 3000, drops: 'ink',
    onDeath(n) {
      g.fx.shockwave(n.x, n.y, 255, 8, .5);
      g.clearBullets();
      if (pair.every(h => h.dead)) body.hp = 0;
      else body.hp = Math.max(0, body.hp - body.maxHp * .45);
    },
  };
  for (const socket of ['hammerL', 'hammerR']) {
    const h = mark(g.attach(body, hammer, socket), 'red', '断锤停侧击', 'hammer');
    h.scaleX = h.scaleY = 1.55;
    pair.push(h);
  }
  body.data.weakLabel = '打断亮起的锤';
  yield* g.phase(body, { hp: 880, time: 22, name: '雷公双锤' }, function* () {
    yield* stormSupport(g, pair, '雷锤');
    body.invulnerable = false;
    for (let i = 0; ; i++) {
      const h = pair[i % 2];
      if (h.dead) {
        yield* g.wait(.8);
        continue;
      }
      const d = i % 2 ? 1 : -1;
      h.glow = 2.7;
      g.fork(body.tween('angle', -d * .21, .56));
      yield* body.moveTo(450 + d * 85, 220, .6);
      if (h.dead) continue;
      const x = h.x;
      g.fx.charge(x, h.y, 80, .88, [1.6, .75, .22]);
      const beam = g.laser(x, h.y, PI / 2, { warn: 1, duration: .38, width: 17, color: 'amber', follow: h });
      yield* g.until(() => h.dead, g.difficulty.warn - .2);
      if (h.dead) continue;
      yield* body.moveBy(0, 93, .2, 'inQuad');
      if (h.dead) continue;
      g.sfx('thunder');
      g.fx.impulse?.(0, 7);
      g.fx.shockwave(h.x, h.y, 162, 5, .4);
      // 雷柱两边的飞钉延迟一拍，玩家能先闪开，再决定是回身圈弹还是追打锤心。
      for (const dir of [-1, 1]) {
        g.fan(h.x, h.y, PI / 2 + dir * .53, 5, .51, 180, { color: 'amber', shape: 'needle', delay: .23 });
      }
      yield* g.wait(.46);
      beam.kill();
      h.glow = 1;
      g.fork(body.tween('angle', 0, .46));
      yield* body.moveTo(450, 225, .48);
      yield* g.wait(.5 / g.difficulty.aggression);
    }
  });
  for (const h of pair) if (!h.dead) g.remove(h);
}

export const Leigong: EnemyDef = {
  sprite: 'm_leigong', hp: 1, score: 30000, noCollide: true, drops: ['1up', 'ink'],
  boss: { name: '雷公 · 原签审判', phases: 2 },
  *ai(e, g) {
    e.invulnerable = true;
    yield* e.moveTo(450, 225, 1.1);
    if ((e.data.startPhase ?? 1) <= 1) yield* hammerBeat(g, e);
    e.invulnerable = e.data.decorative = true;
    const drum = mark(g.attach(e, { sprite: 'e_drum', hp: 270, noCollide: true, score: 4000,
      onDeath() { e.hp = 0; g.clearBullets(); } }, 'core'), 'purple', '鼓心', 'drum');
    drum.invulnerable = true;
    e.data.weakLabel = '射鼓心，或把雷引回来';
    g.fork(e.tween('angle', 0, .55));
    g.fork(e.moveTo(450, 222, .53));
    g.fork(drum.tween('scaleX', 1.58, .66, 'outBack'));
    g.fork(drum.tween('scaleY', 1.58, .66, 'outBack'));
    yield* drum.tween('offY', 175, .66, 'outBack');
    drum.invulnerable = false;
    const broken = yield* g.phase(e, { hp: 720, time: 21, name: '鼓心原签' }, function* () {
      g.fork((function* (): Co {
        while (!drum.dead) { e.hp = e.maxHp * drum.hpFrac; yield; }
      })());
      for (let i = 0; ; i++) {
        // 两记鼓点向外推开弹浪，把中线让给引雷者。
        for (let k = 0; k < 2; k++) {
          g.fx.shockwave(drum.x, drum.y, 128, 5, .4);
          g.sfx('enemy_shot_big');
          for (const d of [-1, 1]) g.fan(drum.x, drum.y, PI / 2 + d * .74, 7, .86, 144 + k * 32,
            { color: 'magenta', shape: 'orb', angVel: d * .055, life: 6 });
          yield* g.wait(.38);
        }
        yield* strikePart(g, drum);
        if (drum.dead) return;
        g.fork(drum.tween('offRot', (i + 1) * PI, .8));
        yield* e.moveTo(i % 2 ? 565 : 335, 222, .85);
      }
    });
    if (!drum.dead) g.remove(drum);
    g.caption('雷公', broken ? '看原签。下城出墨，只为救急。' : '下城出墨，原只为救急啊。', 2.4);
  },
};

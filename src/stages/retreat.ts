import type { Co, G } from '../game/api';

// 附身激光只在发射者移除时熄灭。原机和子件当帧退场，留下无行为、无碰撞的短暂残影。
export function* retreat(g: G, duration: number): Co {
  const fleet = g.liveEnemies().filter(e => e.data.contentRole === 'normal');
  const trails = fleet.map(n => {
    g.remove(n);
    const { sprite, ground, anim, deform } = n.def;
    return g.spawn({ sprite, ground, anim, deform, hp: 1, noCollide: true, invulnerable: true }, n.x, n.y, e => {
      e.data.contentRole = 'prop';
      e.data.decorative = true;
      e.scaleX = n.scaleX;
      e.scaleY = n.scaleY;
      e.angle = n.angle;
      e.mirror = n.mirror;
      e.age = n.age;
      e.alpha = n.alpha;
      e.tint = n.tint;
      e.run(e.tween('alpha', 0, duration));
    });
  });
  if (trails.length) {
    yield* g.wait(duration);
    for (const e of trails) g.remove(e);
  }
  g.clearBullets(false);
}

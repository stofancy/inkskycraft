// 把场上的动静交给显卡水面：战机的气流压着水走，船划出尾波，爆炸砸出一圈浪。只影响画面。
import type { Renderer } from '../gl/renderer';
import type { SpriteInfo } from '../gl/atlas';

interface Afloat {
  x: number; y: number; vx: number; vy: number; angle: number; radius: number; mirror?: boolean; alpha: number;
  scaleX: number; scaleY: number; info: SpriteInfo; frame: number; dead: boolean;
  def: { sprite: string; ground?: boolean };
  data: { staged?: unknown };
}
interface Flyer { x: number; y: number; alive: boolean; sprite: SpriteInfo }

/** 漂在河上的：多宽、多长、压多深。船都是侧着画的，水线在图的下沿。 */
const HULLS: Record<string, readonly [number, number, number, number]> = {
  s2_rescueboat: [62, 20, 5, 34], e_lampboat: [44, 18, 4, 22], e_junk: [40, 62, 5, 0], e_taxcrab: [46, 40, 4, 0],
};

export function feedWater(r: Renderer, player: Flyer, enemies: readonly Afloat[], river: boolean): void {
  const w = r.water;
  if (!w.live) return;
  if (player.alive) {
    // 气流落在机尾下方，往前冲得越快尾波越长。
    w.hull(player, player.x, player.y + 62, 30, 34, 0, 2.6);
    for (const s of [-1, 1]) w.press(player.x + s * 30, player.y + 66, 20, 30, 0, 5);
    if (river) r.mirror.push(player.sprite, player.x, player.y + 92, 0, .94, -.8, 1, 0, 0, .42, .55, .6, .34, { sway: 5, speed: 3, weight: [0, 1] });
  }
  for (const e of enemies) {
    if (e.dead || e.data.staged || e.y < -80 || e.y > 1290) continue;
    const h = HULLS[e.def.sprite];
    if (h) {
      const k = Math.abs(e.scaleX), y = e.y + h[3] * k;
      w.hull(e, e.x, y, h[0] * k, h[1] * k, h[3] ? 0 : e.angle, h[2] * e.alpha, .5);
      if (h[3] && river) r.mirror.push(e.info, e.x, e.y + e.info.h * .84 * k, 0, e.scaleX * (e.mirror ? -1 : 1), -e.scaleY * .8, e.frame, 0, 0, .6, .7, .74, .55 * e.alpha);
    } else if (river && !e.def.ground && e.radius < 70) {
      // 低飞的只带起一点风。
      w.hull(e, e.x, e.y + 34, e.radius * .7, e.radius * .7, 0, .9);
    }
  }
}

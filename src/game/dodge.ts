import { clamp, segDist2 } from '../core/math';
import { PLAY_H, PLAY_W } from '../types';
import type { World } from './world';

/** 落地起，到保护结束后还来得及自己挪开为止。单位秒，按下闪避为 0。 */
const TIMES = [.22, .45, .65, .9];
const AIMED = [0, 20, -20, 40, -40, 60, -60].map(d => d * Math.PI / 180);
const AROUND = Array.from({ length: 12 }, (_, i) => i * Math.PI / 6);
/** 离弹这么远就算宽敞，再远不加分。 */
const ROOMY = 46;

/**
 * 替玩家挑闪避的落点。方向键给大致方向，左右各偏 60 度以内、一到两个机身远，找接下来不会有弹、光柱和敌机经过的空处。
 * 没按方向就在四周找，原地安全便不动。
 */
export function pickLanding(w: World, dx: number, dy: number): { x: number; y: number } {
  const p = w.player, scale = w.timeScale, aimed = !!(dx || dy), heading = Math.atan2(dy, dx);
  // 每颗弹在几个时刻的位置，连成折线。
  const paths: number[] = [];
  for (const b of w.bullets.list) {
    if (b.dead || Math.abs(b.x - p.x) > 900 || Math.abs(b.y - p.y) > 900) continue;
    paths.push(b.radius + p.hitR);
    for (const at of TIMES) {
      const t = Math.max(0, at * scale - Math.max(0, b.delay - b.age));
      const speed = b.accel ? clamp(b.speed + b.accel * t / 2, b.minSpeed, b.maxSpeed) : b.speed;
      const a = b.angle + b.angVel * t / 2;
      paths.push(b.x + Math.cos(a) * speed * t, b.y + Math.sin(a) * speed * t);
    }
  }
  const room = (x: number, y: number): number => {
    if (w.bodyAt(x, y, p.hitR + 16, .4 * scale)) return -40;
    let gap = ROOMY;
    const size = 1 + TIMES.length * 2;
    for (let i = 0; i < paths.length; i += size) for (let k = 0; k < TIMES.length - 1; k++) {
      const o = i + 1 + k * 2;
      // 第一段还在保护里，只怕落在弹堆上看着危险，放宽一点。
      const d = Math.sqrt(segDist2(x, y, paths[o], paths[o + 1], paths[o + 2], paths[o + 3])) - paths[i] + (k ? 0 : 14);
      if (d < gap) gap = d;
    }
    for (const l of w.lasers) {
      if (l.dead || l.fading) continue;
      for (const at of TIMES) {
        const t = l.t + at * scale;
        if (t < l.o.warn || t > l.o.warn + l.o.duration) continue;
        const a = l.angle + (l.o.sweep ?? 0) * at * scale;
        const d = Math.sqrt(segDist2(x, y, l.x, l.y, l.x + Math.cos(a) * l.o.length, l.y + Math.sin(a) * l.o.length));
        gap = Math.min(gap, d - l.o.width * .6 - p.hitR);
      }
    }
    return gap;
  };

  let best = { x: p.x, y: p.y }, top = -Infinity;
  const consider = (angle: number, far: number, turn: number) => {
    const x = clamp(p.x + Math.cos(angle) * far, 40, PLAY_W - 40), y = clamp(p.y + Math.sin(angle) * far, 60, PLAY_H - 60);
    const gone = Math.hypot(x - p.x, y - p.y), gap = room(x, y);
    // 先保证不挨打，再求宽敞，最后才讲究方向和远近。
    const score = (gap <= 2 ? gap / 40 - 3 : gap / ROOMY * 1.6)
      - (aimed ? .5 * (turn / (Math.PI / 3)) ** 2 + Math.abs(gone - 125) / 420 : gone / 300);
    if (score > top) { top = score; best = { x, y }; }
  };
  if (aimed) for (const far of [125, 160, 90, 195]) for (const turn of AIMED) consider(heading + turn, far, turn);
  else {
    consider(0, 0, 0);
    for (const far of [70, 110, 150]) for (const a of AROUND) consider(a, far, 0);
  }
  return best;
}

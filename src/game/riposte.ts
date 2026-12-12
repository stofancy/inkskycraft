import { dist2, segDist2, segIntersect, type polyBounds } from '../core/math';
import type { Renderer } from '../gl/renderer';
import { PK } from '../gl/particles';
import { RS } from '../gl/ribbons';
import { PLAY_H } from '../types';
import type { Bullet } from './bullets';
import type { Enemy } from './enemy';
import type { World } from './world';

interface Wall { pts: number[]; box: ReturnType<typeof polyBounds>; left: number; sill?: number[] }
interface Dart {
  x: number; y: number; target: Enemy; age: number; angle: number; power: number; curve: number;
  core: boolean;
}

/** 笔迹与剩余弹道的第一个交点，只用于绘制预告。 */
export function strokeCrossing(pts: readonly number[], x0: number, y0: number, x: number, y: number) {
  let first = Infinity;
  for (let j = 2; j < pts.length; j += 2) {
    const u = segIntersect(x0, y0, x, y, pts[j - 2], pts[j - 1], pts[j], pts[j + 1]);
    if (u >= 0 && u < first) first = u;
  }
  return first;
}

/** 留笔挡弹。反射物只取敌弹坐标，原弹回池后仍可追敌。 */
export class Riposte {
  count = 0;
  charge = 0;
  rush = 0;
  private nextShot = 0;
  private readonly walls: Wall[] = [];
  private readonly darts: Dart[] = [];

  constructor(private readonly w: World) {}

  clearShots() {
    this.walls.length = this.darts.length = 0;
  }

  reset() {
    this.clearShots();
    this.count = this.charge = this.rush = this.nextShot = 0;
  }

  wall(pts: number[], box: Wall['box']) {
    if (Math.hypot(box.maxX - box.minX, box.maxY - box.minY) < 60) return false;
    if (this.walls.length === 2) this.walls.shift();
    // 预警出现时立刻横划，墨墙要能等到最慢难度的火球飞到红线中点。
    const raid = this.w.bridge;
    // 搭桥这一笔还要等吞桥兽现身。让横跨桥面的墨墙接住第一排紫弹，在第一颗火球之前消退。
    const life = !raid ? 1.6 : raid.plan.resolved === 0 ? 3.65 : 2.8;
    // 搭桥的描金沿桥板下缘走。实际接弹仍用原笔迹和包围盒。
    const sill = raid?.plan.resolved === 0 ? raid.plan.stroke.map((v, i) => i % 2 ? v + 23 : v) : undefined;
    this.walls.push({ pts, box, left: life, sill });
    return true;
  }

  private launch(x: number, y: number, power: number, core?: Enemy) {
    const target = core ?? this.w.nearestEnemy(x, y, PLAY_H);
    if (!target) return;
    const curve = this.darts.length % 2 ? .85 : -.85;
    this.darts.push({ x, y, age: 0, angle: -Math.PI / 2, target, power, curve, core: !!core });
  }

  catch(b: Bullet, sealed = false, ripple = false) {
    if (b.dead || b.hard) return;
    const w = this.w, p = w.player;
    if (w.trial) { w.bulletToGold(b); return; }
    const returned = w.bridge?.returnFireball(b);
    if (b.dead) return;
    // 只在笔画和墨墙的接触处激起水纹，护身和圈封沿用各自动画。
    if (ripple) w.r.partHigh.emitRaw(b.x, b.y, 0, 0, returned ? .42 : .24, 0, 0,
      18, returned ? 100 : 54, 0, 0, 2.1, 1.5, .36, 1, .15, 1.76, 1.34, PK.Ring);
    w.bulletToGold(b);
    this.count++;
    const close = dist2(b.x, b.y, p.x, p.y) < 120 ** 2;
    w.addChain(sealed || close ? 2 : 1);
    if (!returned) {
      const beast = w.bridge?.beast;
      const fan = beast && b.data.bridgeFan === beast.id;
      // 横墙主防御，闭环把扇弹变成集中攻向口心的金色流星。
      this.launch(b.x, b.y, sealed ? 26 : fan ? 6 : 13, sealed && fan ? beast : undefined);
      w.sfx('ricochet', { pan: (b.x - 450) / 600 });
    }
    if (this.rush > 0) return;
    this.charge += close ? 2 : 1;
    if (this.charge < 12) return;
    this.charge = 0;
    this.rush = 5;
    this.nextShot = 0;
    p.ink = 1;
    w.fx.shockwave(p.x, p.y, 260, 8, .44);
    w.ui.popup(p.x, p.y - 80, '返墨 · 追击五秒', 'chain');
    w.sfx('rush');
  }

  update(dt: number) {
    const w = this.w, p = w.player;
    for (let i = this.walls.length - 1; i >= 0; i--) {
      const wall = this.walls[i], { box, pts } = wall;
      wall.left -= dt;
      if (wall.left <= 0) { this.walls.splice(i, 1); continue; }
      for (const b of w.bullets.list) {
        if (b.dead || b.hard) continue;
        const pad = b.radius + 12;
        if (b.x < box.minX - pad || b.x > box.maxX + pad || b.y < box.minY - pad || b.y > box.maxY + pad) continue;
        for (let j = 2; j < pts.length; j += 2) {
          if (segDist2(b.x, b.y, pts[j - 2], pts[j - 1], pts[j], pts[j + 1]) <= pad * pad) {
            this.catch(b, false, true);
            w.progression.grant('brush', .3);
            break;
          }
        }
      }
    }
    if (this.rush > 0) {
      this.rush = Math.max(0, this.rush - dt);
      this.nextShot = Math.max(0, this.nextShot - dt);
      if (this.nextShot <= 0 && p.alive) {
        this.nextShot = .15;
        this.launch(p.x + 34 * Math.sin(this.rush * 20), p.y, 14);
      }
    }
    let keep = 0;
    for (const d of this.darts) {
      d.age += dt;
      if (d.age > 1.6) continue;
      if (d.core && (d.target !== w.bridge?.beast || w.bridge.ending)) continue;
      if (!w.targetable(d.target) || d.target.hp <= 0) {
        if (d.core) continue;
        const next = w.nearestEnemy(d.x, d.y, PLAY_H);
        if (!next || next.hp <= 0) continue;
        d.target = next;
      }
      const dx = d.target.x - d.x, dy = d.target.y + (d.core ? d.target.info.anchors.core[1] : 0) - d.y;
      const distance = Math.hypot(dx, dy), step = dt * Math.min(1550, 700 + 1700 * d.age);
      if (distance <= step + (d.core ? 19 : d.target.radius * .55)) {
        if (d.core) w.bridge?.openCore();
        w.damage(d.target, d.power, d.x, d.y, true, 'ink');
        w.fx.burst(d.x, d.y, 4, 110, [.4, 2, 1.4], .18);
        continue;
      }
      d.angle = Math.atan2(dy, dx) + d.curve * Math.max(0, 1 - d.age * 4);
      d.x += Math.cos(d.angle) * step;
      d.y += Math.sin(d.angle) * step;
      this.darts[keep++] = d;
    }
    this.darts.length = keep;
  }

  // 火球离爪后路线才固定。只给到时仍有墨的交点打标记，命中由 update 的接触判定负责。
  wallCrossing(ball: Bullet, x: number, y: number, flight: number) {
    let first = Infinity;
    for (const { pts, left, sill } of this.walls) {
      if (sill) continue;
      const u = strokeCrossing(pts, ball.x, ball.y, x, y);
      if (u < first && u * (flight - ball.age) < left) first = u;
    }
    return first;
  }

  draw(r: Renderer) {
    const raid = this.w.bridge, attack = raid?.attack;
    const ball = attack?.track && this.w.bullets.list.find(b => !b.dead && b.update === attack.track);
    for (const { pts, left, sill } of this.walls) {
      let a = Math.min(1, left * (raid ? 1.25 : 3));
      if (sill) {
        r.ribbonTop.strip(sill, 6, RS.Wall, .018, .49, .36, a * .8);
        continue;
      }
      // 旧墨等不到下一球到达，预警时就淡成细痕。紫弹仍能触发余下的墨。
      if (attack) {
        const u = strokeCrossing(pts, ball?.x ?? attack.source.x, ball?.y ?? attack.source.y + 86, attack.x, attack.y);
        const launch = Math.max(0, attack.windup - attack.elapsed);
        const flight = attack.flight - (ball?.age ?? 0);
        if (left <= launch || (u <= 1 && left <= launch + u * flight)) a *= Math.max(.12, 1 - attack.elapsed * 3);
      }
      r.ribbonTop.strip(pts, raid ? 5 + 13 * a : 12 + 6 * a, RS.Wall, .018, .49, .36, a);
    }
    for (const { x, y, angle, age, power, core } of this.darts) {
      const width = power > 20 ? 9 : 6;
      const tx = Math.cos(angle), ty = Math.sin(angle);
      r.ribbonTop.line(x - 66 * tx, y - 66 * ty, x, y, width, RS.Trail, .23, 1.8, 1.42, .85);
      if (core) r.bullets.add(x, y, angle, 13, 7, 2.1, 1.45, .23, age, 1, .5);
      else r.bullets.add(x, y, angle, width, 2, .72, 2, 1.38, age, 1, .5);
    }
  }
}

import { dist2, extractLoops, polyBounds, segDist2, segIntersect } from '../core/math';
import type { Renderer } from '../gl/renderer';
import { PK } from '../gl/particles';
import { RS } from '../gl/ribbons';
import { inkStroke } from '../gl/ink-stroke';
import { PLAY_H } from '../types';
import type { Bullet } from './bullets';
import type { FirePath } from './bridge-raid';
import { salvoTarget, type Enemy } from './enemy';
import type { World } from './world';

interface Wall { pts: number[]; speeds: number[]; pools?: number[]; box: ReturnType<typeof polyBounds>; left: number; life: number; sill?: number[] }
interface Dart {
  x: number; y: number; target: Enemy; age: number; angle: number; power: number; curve: number;
  core: boolean;
}

const WALL_LIFE = 2.8;
const longEnough = (box: Wall['box']) => Math.hypot(box.maxX - box.minX, box.maxY - box.minY) >= 60;

/** 笔迹与剩余弹道的第一个交点，只用于绘制预告。 */
function strokeCrossing(pts: readonly number[], { x0, y0, x, y }: FirePath) {
  let first = Infinity;
  for (let j = 2; j < pts.length; j += 2) {
    const u = segIntersect(x0, y0, x, y, pts[j - 2], pts[j - 1], pts[j], pts[j + 1]);
    if (u >= 0 && u < first) first = u;
  }
  return first;
}

function reaches(path: FirePath, u: number, left: number) {
  // 真正挡弹时球心距笔迹约 34px。预告只借其中 24px，留出发射和碰撞跨帧的误差。
  const distance = Math.max(1, Math.hypot(path.x - path.x0, path.y - path.y0));
  return path.delay + Math.max(0, u - 24 / distance) * path.flight + .04 < left;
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

  wall(pts: number[], box: Wall['box'], speeds: number[], pools?: number[]) {
    if (!longEnough(box)) return false;
    if (this.walls.length === 2) this.walls.shift();
    // 预警出现时立刻横划，墨墙要能等到最慢难度的火球飞到弹道中点。
    const raid = this.w.bridge;
    // 搭桥这一笔还要等吞桥兽现身。让横跨桥面的墨墙接住第一排紫弹，在第一颗火球之前消退。
    const life = !raid ? 1.6 : raid.plan.resolved === 0 ? 3.65 : WALL_LIFE;
    // 搭桥的描金沿桥板下缘走。实际接弹仍用原笔迹和包围盒。
    const sill = raid?.plan.resolved === 0 ? raid.plan.stroke.map((v, i) => i % 2 ? v + 23 : v) : undefined;
    this.walls.push({ pts, speeds, pools, box, life, left: life, sill });
    return true;
  }

  private launch(x: number, y: number, power: number, core?: Enemy, rush=false) {
    const target = core ?? this.w.nearestEnemy(x, y, PLAY_H);
    if (!target) return;
    if (!core && this.w.fightingBoss && !this.w.bridge && salvoTarget(target).def.boss) {
      // 返矢靠飞行蓄势，贴着出弹口铺墙可消弹，却不能将整排新生弹瞬间灌回首领。
      const flight = Math.max(0, Math.hypot(target.x-x,target.y-y)-target.radius);
      const near = dist2(x,y,this.w.player.x,this.w.player.y) < 120**2;
      power *= rush ? .27 : near ? 1 : .1 + Math.min(1,flight/430)*.65;
    }
    const curve = this.darts.length % 2 ? .85 : -.85;
    this.darts.push({ x, y, age: 0, angle: -Math.PI / 2, target, power, curve, core: !!core });
  }

  /** 只从被笔锋接住的那一发起算。火焰熄灭、倒影折返，都不能递归叠追击。 */
  private link(b: Bullet) {
    const volley=b.counter, w=this.w;
    if (!volley || volley.kind==='drum') return;
    if (volley.kind==='coil') { w.reply?.caught(volley); return; }
    const mirror=volley.kind==='mirror';
    let linked=false;
    for (const other of w.bullets.list) {
      if (other.dead || other.counter!==volley || other.hard || other.warning) continue;
      w.bulletToGold(other);
      if (mirror) this.launch(other.x,other.y,13);
      w.fx.shockwave(other.x,other.y,54,2,.2);
      w.fx.burst(other.x,other.y,6,115,mirror ? [.4,1.5,1.8] : [1.8,1,.36]);
      linked=true;
    }
    if (linked) {
      w.reply?.linked(volley.kind);
      const y=b.y+(b.y<160 || b.y>w.player.y+60 ? 59 : -59);
      w.ui.popup(Math.min(780,Math.max(120,b.x)),Math.min(1130,y),
        mirror?'双瓣回击':'灯火尽熄','chain','ink:pair');
    }
  }

  catch(b: Bullet, sealed = false, ripple = false) {
    if (b.dead || b.hard) return;
    const w = this.w, p = w.player;
    if (w.trial || b.warning) {
      if (w.reply && b.counter?.kind==='coil') w.reply.early=true;
      w.bulletToGold(b);
      return;
    }
    const returned = w.bridge?.returnFireball(b);
    if (b.dead) return;
    // 只在笔画和墨墙的接触处激起水纹，护身和圈封沿用各自动画。
    if (ripple) w.r.partHigh.emitRaw(b.x, b.y, 0, 0, returned ? .42 : .24, 0, 0,
      18, returned ? 100 : 54, 0, 0, 2.1, 1.5, .36, 1, .15, 1.76, 1.34, PK.Ring);
    w.bulletToGold(b);
    const close = dist2(b.x, b.y, p.x, p.y) < 120 ** 2;
    // 出手时截弹只化金。它飞出后再接才算反击，冒险近身接弹仍然有效。
    if (w.fightingBoss && !w.bridge && !close && b.age - b.delay < .22) return;
    this.count++;
    w.addChain(sealed || close ? 2 : 1);
    if (!returned) {
      const beast = w.bridge?.beast;
      const fan = beast && b.data.bridgeFan === beast.id;
      // 横墙主防御，闭环把扇弹变成集中攻向口心的金色流星。
      this.launch(b.x, b.y, sealed ? 26 : fan ? 6 : 13, sealed && fan ? beast : undefined);
      if (b.counter) this.link(b);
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
            if (!b.warning) w.progression.grant('brush', .3);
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
        this.launch(p.x + 34 * Math.sin(this.rush * 20), p.y, 14, undefined, true);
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
        w.damage(d.target, d.power, d.x, d.y, true, 'ink', 'counter');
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

  get hasWalls() { return this.walls.length > 0; }

  // 与收笔一致，短笔、闭环不能留墙。划得太靠近桥面时，可继续按住等火球靠近。
  previewWall(pts: readonly number[], path: FirePath) {
    const u = strokeCrossing(pts, path);
    if (!Number.isFinite(u)) return;
    if (pts.length < 8 || !longEnough(polyBounds(pts))) return 'short';
    if (extractLoops(pts).length) return 'loop';
    return { u, ready: reaches(path, u, WALL_LIFE) };
  }

  // 只给到时仍有墨的交点打标记，命中由 update 的接触判定负责。
  wallCrossing(path: FirePath) {
    let first = Infinity;
    for (const { pts, left, sill } of this.walls) {
      if (sill) continue;
      const u = strokeCrossing(pts, path);
      if (u < first && reaches(path, u, left)) first = u;
    }
    return first;
  }

  draw(r: Renderer) {
    const raid = this.w.bridge, path = raid?.firePath;
    for (const { pts, speeds, pools, left, life, sill } of this.walls) {
      let a = Math.min(1, left * (raid ? 1.25 : 3));
      if (sill) {
        // 桥下的余墨还能挡弹，只留一线暗青，不盖住桥板。
        r.ribbonTop.strip(sill, 2.4, RS.Glow, .03, .46, .34, a * .5);
        continue;
      }
      // 旧墨等不到下一球到达，预警时就淡成细痕。紫弹仍能触发余下的墨。
      if (path && raid?.attack) {
        const u = strokeCrossing(pts, path);
        if (left <= path.delay || (u <= 1 && !reaches(path, u, left))) a *= Math.max(.12, 1 - raid.attack.elapsed * 3);
      }
      inkStroke(r.ribbonInk, pts, speeds, a, Math.min(1, (life - left) * 2.4), true, false, pools);
    }
    for (const { x, y, angle, age, power, core } of this.darts) {
      const width = power > 20 ? 9 : power < 5 ? 3 : 6;
      const tx = Math.cos(angle), ty = Math.sin(angle);
      r.ribbonTop.line(x - 66 * tx, y - 66 * ty, x, y, width, RS.Trail, .23, 1.8, 1.42, .85);
      if (core) r.bullets.add(x, y, angle, 13, 7, 2.1, 1.45, .23, age, 1, .5);
      else r.bullets.add(x, y, angle, width, 2, .72, 2, 1.38, age, 1, .5);
    }
  }
}

// 擦身借来的三枚金羽。集中键只认新按下的一次，持续慢飞时可以留着等破绽。
import { OPS } from '../core/ops';
import { clamp, segDist2 } from '../core/math';
import type { Renderer } from '../gl/renderer';
import { RS } from '../gl/ribbons';
import type { WeaponColor } from '../types';
import { makeBolt, type Bolt } from './bolt';
import { salvoTarget, type Enemy } from './enemy';
import type { World } from './world';

export const GRAZE_ART = { red:'燎原', blue:'破浪', purple:'引电' } as const;
const QUOTA = 3;

interface Plume {
  x: number; y: number;
  dx: number; dy: number;
  start: number;
  end: number;
  cleared: number;
}

interface Stroke {
  color: WeaponColor;
  t: number;
  x: number; y: number;
  strikeAt: number; strikeX: number; strikeY: number;
  rays: Plume[];
  arcs: { at: number; bolt: Bolt }[];
  seen: Set<Enemy>;
}

export class GrazeBurst {
  feathers = 0;
  private stroke?: Stroke;
  private taught = false;
  constructor(private w: World) {}

  reset() {
    this.feathers = 0;
    this.taught = false;
    this.stroke = undefined;
  }

  private get free() {
    const w = this.w, p = w.player;
    return p.alive && p.entering <= 0 && !p.deathbombT && !p.bombT && !w.mantra.cast
      && !w.bombBlocked && !w.challengeState && !w.brush.active && !w.bridge && !w.race;
  }

  collect(drum = false) {
    const w = this.w, p = w.player;
    // 回信里的「擦鼓星」专练这一招，留着才过得去。
    if (OPS.on && !w.reply) return;
    if (this.feathers >= QUOTA || this.stroke || !this.free) return;
    this.feathers = drum ? QUOTA : this.feathers + 1;
    if (drum && w.reply?.id==='drum') w.reply.primed=true;
    if (this.feathers === QUOTA) {
      w.fx.shockwave(p.x, p.y, 66, 2, .24);
      w.sfx('ricochet', {vol:.4});
      if (!this.taught || drum) {
        this.taught = true;
        w.ui.popup(clamp(p.x,165,735), p.y > 240 ? p.y-108 : p.y+112,
          drum ? '鼓星满羽 · 点集中' : '三羽齐 · 点集中回击', 'chain');
      }
    }
  }

  get ready() {
    if (this.feathers < QUOTA || !this.free) return false;
    for (const n of this.w.enemies) if (n.hp > 0 && this.w.targetable(n)) return true;
    return false;
  }

  private launch() {
    const w = this.w, p = w.player, color = p.weapon, {x,y} = p.gun('gun');
    this.feathers = 0;
    if (w.reply?.primed) w.reply.passed=true;
    const rays: Plume[] = [];
    if (color === 'red') {
      for (let i = -4; i <= 4; i++) {
        const k = i/4;
        rays.push({x,y,dx:k*1260,dy:-1950+Math.abs(k)*470,start:Math.abs(k)*.074,end:.49,cleared:0});
      }
    } else if (color === 'blue') rays.push({x,y,dx:0,dy:-2450,start:0,end:.54,cleared:0});
    this.stroke = {color,t:0,x,y,rays,arcs:[],seen:new Set(),strikeAt:-1,strikeX:0,strikeY:0};
    w.sfx(color === 'purple' ? 'thunder' : color === 'red' ? 'slash' : 'rush', {vol:.65});
    p.triggerFlare();
    w.fx.shockwave(x,y,96,4,.22);
    w.addChain(1);
  }

  // 一轮只在首个有效命中处收羽。护盾拦截仍用断弧，不响金石声。
  private strike(s: Stroke, x: number, y: number) {
    if (s.strikeAt >= 0) return;
    s.strikeAt = s.t;
    s.strikeX = x;
    s.strikeY = y;
    this.w.sfx('mantra_metal', {vol:.76, pan:clamp((x - 450)/450,-.8,.8)});
  }

  // 扇形的每支羽尖挡一发，青锋沿窄直线破四发并贯穿。硬弹和激光保留。
  private fly(s: Stroke, ray: Plume, dt: number) {
    const w = this.w, age = s.t-ray.start, blue = s.color === 'blue';
    if (age <= 0 || age-dt >= ray.end) return;
    const step = Math.min(ray.end,age) - Math.max(0,age-dt);
    const {x,y} = ray;
    ray.x += ray.dx*step;
    ray.y += ray.dy*step;
    const width = blue ? 32 : 15;
    let first: Enemy | undefined;
    let hx = 0, hy = -Infinity;
    // 由近到远。护盾实际截断锋面，碰撞后的尾迹也停在同一点。
    for (;;) {
      first = undefined;
      hy = -Infinity;
      for (const e of w.enemies) {
        if (e.hp <= 0 || !w.targetable(e,true) || s.seen.has(salvoTarget(e))) continue;
        if (w.hitSegment(e,x,y,ray.x,ray.y,width) && w.hitY > hy) {
          first = e;
          hx = w.hitX;
          hy = w.hitY;
        }
      }
      if (!first) break;
      if (!first.invulnerable) {
        s.seen.add(salvoTarget(first));
        first.onFeather?.();
        this.strike(s,hx,hy);
      }
      w.damage(first,blue ? 46 : 30,hx,hy,true,'ink');
      if (!blue || first.invulnerable) {
        ray.x = hx;
        ray.y = hy;
        ray.end = age;
        break;
      }
    }
    const quota = blue ? 4 : 1;
    if (ray.cleared >= quota) return;
    for (const b of w.bullets.list) {
      if (b.dead || b.hard || b.warning || segDist2(b.x,b.y,x,y,ray.x,ray.y) > (b.radius+width)**2) continue;
      w.bulletToGold(b);
      if (++ray.cleared === quota) break;
    }
  }

  // 每一跳重新找活目标。前一个目标已离场时，雷从上次的实际落点出发。
  private jump(s: Stroke) {
    const w = this.w, n = s.arcs.length;
    if (n >= 4 || s.t > .43 || (n && s.t-s.arcs[n-1].at < .105)) return;
    let target: Enemy | undefined, best = n ? 520**2 : Infinity;
    for (const e of w.enemies) {
      if (e.hp <= 0 || !w.targetable(e) || s.seen.has(salvoTarget(e))) continue;
      const d = (e.x-s.x)**2+(e.y-s.y)**2;
      if (d < best) { target=e; best=d; }
    }
    if (!target) return;
    const {x,y} = target;
    s.seen.add(salvoTarget(target));
    s.arcs.push({at:s.t,bolt:makeBolt(s.x,s.y,x,y,12,2)});
    s.x=x; s.y=y;
    target.onFeather?.();
    this.strike(s,x,y);
    w.damage(target,n ? 25 : 32,x,y,true,'ink');
    w.fx.shockwave(x,y,64,3,.22);
  }

  update(dt: number, press: boolean) {
    if (press && this.ready && !this.w.brush.steering) this.launch();
    const s = this.stroke;
    if (!s) return;
    if (!this.free || (s.t += dt) > .7) { this.stroke = undefined; return; }
    if (s.color === 'purple') this.jump(s);
    else for (const ray of s.rays) this.fly(s,ray,dt);
  }

  draw(r: Renderer) {
    const p = this.w.player;
    r.carry.own();
    if (this.feathers && this.free) {
      // 三枚短羽贴在机尾，不围住判定点。攒满后朝前翻转。
      const full = this.feathers === QUOTA;
      for (let i=0; i<this.feathers; i++) {
        const d = i===0 ? 0 : i===1 ? -1 : 1;
        const x=p.x+d*19, y=p.y+47-6*Math.abs(d);
        r.impact.feather(x,y,d*.44+(full ? 0 : Math.PI),full ? 13 : 10,p.weapon,.95);
        if (full) r.ribbonMid.line(x,y+7,x+d*5,y-11,3,RS.Trail,2,1.45,.31,.94);
      }
    }
    r.carry.match('graze');
    const s = this.stroke;
    if (!s) return;
    const t = (s.t - s.strikeAt) / .16;
    if (t < 1 && (s.strikeX-p.x)**2 + (s.strikeY-p.y)**2 > 90**2) {
      const reach = this.w.brush.reducedMotion ? 24 : 14 + 32*(1-t)**2;
      for (let i = -1; i <= 1; i++) {
        const a = i * .91, dx = Math.sin(a), dy = -Math.cos(a);
        const x = s.strikeX + dx*reach, y = s.strikeY + dy*reach;
        r.ribbonMid.line(x+dx*25,y+dy*25,x-dx*10,y-dy*10,6,RS.Trail,2,1.38,.27,1-t);
        r.impact.feather(x,y,a+Math.PI,19,s.color,1-t);
      }
    }
    for (const {bolt,at} of s.arcs) {
      const a = 1-(s.t-at)/.27;
      if (a<=0) continue;
      r.thunder.path(bolt.trunk.pts,bolt.trunk.w,a,at);
      for (const b of bolt.branches) r.thunder.path(b.pts,b.w,a*.72,at,true);
    }
    for (const ray of s.rays) {
      const age = s.t-ray.start;
      const a = Math.min(1,(ray.end+.13-age)/.13);
      if (age<=0 || a<=0) continue;
      const {x,y,dx,dy} = ray, angle = Math.atan2(dx,-dy);
      const trail = Math.min(age,ray.end,.118);
      const tx = x-dx*trail, ty = y-dy*trail;
      if (s.color === 'blue') {
        r.ribbonMid.line(tx,ty,x,y,20,RS.Wall,.03,.86,1.35,a*.8);
        for (const d of [-1,1]) {
          r.ribbonMid.line(tx+d*30,ty,x,y,6,RS.Trail,.41,1.86,1.72,a);
          r.impact.feather(x+d*14,y+13,-d*.31,43,'blue',a);
        }
      } else {
        r.ribbonMid.line(tx,ty,x,y,9,RS.Brush,1.95,.36,.07,a*.94);
      }
      r.ribbonMid.line(tx,ty,x,y,3,RS.Trail,1.95,1.52,.51,a);
      r.impact.feather(x,y,angle,s.color==='blue'?56:36,s.color,a);
    }
  }
}

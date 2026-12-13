import { clamp, TAU } from '../core/math';
import type { Renderer } from '../gl/renderer';
import type { HudState } from '../types';
import type { World } from './world';

const FREE_SECONDS = 2.4;

export interface PaperBond {
  /** 最近一次展开替身的首领。复练同一场的后续招式时不可凭空再领。 */
  spentAt: string;
}

/** 纸龙把自己折成护身符。一场首领战只挡一次，随后可用一次无消耗的主动招式。 */
export class PaperDecoy {
  bond?: PaperBond;
  private encounter = '';
  private blockedAt = -Infinity;
  private used = false;
  private x = 0;
  private y = 0;
  private side = 1;

  constructor(private readonly w: World) {}

  resetStage() {
    this.encounter = '';
    this.blockedAt = -Infinity;
    this.used = false;
  }

  learn() { this.bond = { spentAt: '' }; }
  enter(id: string) {
    this.resetStage();
    if (this.bond && id !== 'SERPENT') this.encounter = id;
  }
  leave() { this.encounter = ''; }

  get freeMoveLeft() {
    if (this.used || !this.encounter) return 0;
    return clamp(1 - (this.w.playTime - this.blockedAt) / FREE_SECONDS, 0, 1);
  }
  get freeMove() { return this.freeMoveLeft > 0; }
  get shielding() {
    return this.encounter ? clamp(Math.min(this.w.player.invuln, 1.45 - (this.w.playTime - this.blockedAt)) / .38, 0, 1) : 0;
  }
  spendMove() { this.used = true; }
  get state(): HudState['paperDecoy'] {
    if (!this.bond || !this.encounter) return undefined;
    if (this.freeMove) return 'active';
    return this.bond.spentAt === this.encounter ? 'spent' : 'ready';
  }

  intercept(): boolean {
    if (!this.bond || this.state !== 'ready') return false;
    const w = this.w, p = w.player;
    this.blockedAt = w.playTime;
    this.bond.spentAt = this.encounter;
    this.x = p.x; this.y = p.y;
    this.side = p.x < 450 ? 1 : -1;
    p.invuln = Math.max(p.invuln, 1.45);
    p.triggerFlare();
    w.moves.resetInput();
    w.dramaSlow = Math.max(w.dramaSlow, .39);
    w.sfx('move:paper_decoy', { pan: (p.x - 450) / 610 });
    w.fx.burst(p.x, p.y, 16, 338, [1.9,1.24,.58]);
    w.fx.shockwave(p.x,p.y,138,5,.33);
    w.ui.popup(clamp(p.x,184,716),p.y > 290 ? p.y-172 : p.y+164,'纸替身 · 下一招免墨','chain');
    return true;
  }

  /** 龙首、灯节、四爪与尾梢都沿弧线排布，龙首始终朝向运动方向。 */
  draw(r: Renderer) {
    const state = this.state;
    const w = this.w, p = w.player;
    if (!state || !p.alive || w.mantra.cast || w.trial || w.arrivalActive) return;
    const age = w.playTime - this.blockedAt;
    const reduced = w.brush.reducedMotion;
    if (age > 1.16) {
      // 纸符跟在机身尾缘，在集中飞行时让出机心与周边弹道。
      if (state !== 'ready' || p.focus || w.brush.active) return;
      const phi = reduced ? 0 : Math.sin(w.real * 3.6);
      const x = p.x - 39 - p.bank * 9, y = p.y + 45 + phi * 5;
      for (let i = 5; i > 0; i--) {
        const a = phi * .44 + i * .73, h = .144 - .008 * i;
        r.top.add(i === 5 ? 'pd-tail' : 'pd-body', {
          x:x-7*Math.sin(a), y:y+7.6*i, sx:h, sy:h, rot:Math.PI+.49*Math.cos(a), frame:i===5?0:1, alpha:.82,
        });
      }
      r.top.add('pd-head', {x,y,sx:.21,sy:.21,rot:Math.PI+.43 + phi*.1,alpha:.92});
      return;
    }
    const u = clamp(age/1.16,0,1), fade = Math.min(1,(1-u)*3.6);
    const theta = .22 + (reduced ? .38 : 1 - (1-u)**2) * TAU * .96;
    const R = reduced ? 78 : 78 + u*40;
    const sx = this.side, cx = this.x;
    const cy = this.y;
    for (let i=11;i>=0;i--) {
      const a = theta - i * (30 - .36*i) / R;
      const scale = i ? .43 - .011*i : .69;
      const x = cx - sx * R * Math.cos(a), y = cy - R * Math.sin(a) - (reduced ? 0 : 48*u*u);
      const rot = Math.PI + sx * a;
      if (i===3 || i===7) for (const side of [-1,1]) {
        r.top.add('pd-claw', {x:x+side*21*Math.cos(rot), y:y+side*21*Math.sin(rot),
          sx:side*.27, sy:.32, rot:rot+side*.89, alpha:fade*.9});
      }
      r.top.add(!i ? 'pd-head' : i === 11 ? 'pd-tail' : 'pd-body', {
        x,y,rot, frame:i ? +(i % 3 === 0) : 2,
        sx:scale,sy:scale,alpha:fade*(i ? .9 : 1),glow:.42,r:1.1,g:1,b:.94,
      });
    }
  }
}

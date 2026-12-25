import { OPS } from '../core/ops';
import { ward } from '../art/dragon-ward';
import { drawFighter, freeze, type FighterPose } from '../art/zhuque';
import { paperScraps } from '../art/zhuque-fx';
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
  /** 挡弹那一刻本机的姿势，纸替身照着它剪。 */
  private cut?: FighterPose;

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
    if (OPS.on || this.used || !this.encounter) return 0;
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
    this.cut = freeze(p.rig.pose);
    paperScraps(w.r, p.x, p.y, 30, 360);
    p.invuln = Math.max(p.invuln, 1.45);
    p.triggerFlare();
    w.moves.resetInput();
    w.dramaSlow = Math.max(w.dramaSlow, .39);
    w.sfx('move:paper_decoy', { pan: (p.x - 450) / 610 });
    w.fx.burst(p.x, p.y, 16, 338, [1.9,1.24,.58]);
    w.fx.shockwave(p.x,p.y,138,5,.33);
    w.ui.popup(clamp(p.x,184,716),p.y > 290 ? p.y-172 : p.y+164,OPS.on ? '纸替身' : '纸替身 · 下一招免墨','chain');
    return true;
  }

  /** 龙首、纸鳞、四爪与尾梢都沿弧线排布，龙首始终朝向运动方向。 */
  draw(r: Renderer) {
    const state = this.state;
    const w = this.w, p = w.player;
    if (!state || !p.alive || w.mantra.cast || w.trial || w.arrivalActive) return;
    const age = w.playTime - this.blockedAt;
    const reduced = w.brush.reducedMotion;
    if (age > 1.16) {
      // 纸符跟在机身尾缘，在集中飞行时让出机心与周边弹道。
      if (state !== 'ready' || p.focus || w.brush.active) return;
      const now=reduced ? 0 : w.real;
      const x=p.x-39-p.bank*9, y=p.y+45+Math.sin(now*3.6)*5;
      ward(r,now,.105,.92,d=>({
        x:x+Math.sin(7*d-now*4.1)*7, y:y+68*d,
      }));
      return;
    }
    // 一架纸剪的朱雀留在中弹的地方，被弹打得往后退，碎成纸片；本机从它身下飞出去。
    if (this.cut && age < .62) {
      const v=age/.62;
      drawFighter(r,this.cut,{color:p.weapon,x:this.x,y:this.y+(reduced?0:46*v*(2-v)),scale:1.05,ink:1,tint:[1,.90,.72],
        flash:.42*(1-v)+.16,torn:.16+.8*v,alpha:Math.min(1,(1-v)*3)});
    }
    const u = clamp(age/1.16,0,1), fade = Math.min(1,(1-u)*3.6);
    const theta = .22 + (reduced ? .38 : 1 - (1-u)**2) * TAU * .96;
    const R = reduced ? 78 : 78 + u*40;
    const sx = this.side;
    ward(r,reduced ? 0 : w.real,.37+.19*fade,fade,d=>{
      const a=theta-d*4.47;
      const radius=R+Math.sin(12*d+u*6)*9;
      return {x:this.x-sx*radius*Math.cos(a),y:this.y-radius*Math.sin(a)-(reduced?0:48*u*u)};
    });
  }
}

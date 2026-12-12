import type { MoveId } from '../types';
import type { SpriteLayer } from './sprites';

const FRAME: Record<MoveId, number> = { guard: 0, cut: 1, dash: 2, assist: 3, counter: 4 };
/** 招式题字靠近战场左上缘，独立真实时钟与过冲弹性缓动，敌弹层画在其上。 */
export class MoveTitles {
  private current: { id: MoveId; born: number } | null = null;
  constructor(readonly layer: SpriteLayer) {}
  spawn(id: MoveId, real: number): void { this.current = { id, born: real }; }
  clear(): void { this.current = null; this.layer.clear(); }
  get active(): MoveId | null { return this.current?.id ?? null; }
  draw(real: number): void {
    const v = this.current;
    if (!v) return;
    const age = Math.max(0, real - v.born);
    if (age >= 0.95) { this.clear(); return; }
    const u = Math.min(1, age / 0.14);
    // 过冲拍落弹簧：快切落笔带 6% 弹性回弹
    const overshoot = u < 1 ? 1 + 1.9 * Math.pow(u - 1, 3) + 0.9 * Math.pow(u - 1, 2) : 1;
    const exit = Math.max(0, (age - 0.65) / 0.3);
    const alpha = Math.min(1, age / 0.08) * (1 - exit * exit);
    const scale = 0.84 + 0.16 * overshoot - 0.04 * exit;
    const flash = age < 0.12 ? (1 - age / 0.12) * 0.45 : 0;
    const info = this.layer.atlas.get('move_title');
    this.layer.push(info, 175 - 22 * (1 - overshoot), 108 - 10 * exit, -0.045 * (1 - overshoot), scale, scale, FRAME[v.id], flash, 0, 1, 1, 1, alpha);
  }
}

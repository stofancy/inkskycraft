import type { MoveId } from '../types';
import type { SpriteLayer } from './sprites';

const FRAME: Record<MoveId, number> = { guard: 0, cut: 1, dash: 2, assist: 3, counter: 4 };
/** 题字停在出招位置的内侧，给机心、首领目标和后绘制的敌弹让位。 */
export class MoveTitles {
  private current: { id: MoveId; born: number; x: number; y: number } | null = null;
  constructor(readonly layer: SpriteLayer) {}
  spawn(id: MoveId, real: number, x: number, y: number): void {
    this.current = { id, born: real, x: x + (x < 450 ? 174 : -174), y: Math.max(350, Math.min(1120, y + 60)) };
  }
  clear(): void { this.current = null; this.layer.clear(); }
  get active(): MoveId | null { return this.current?.id ?? null; }
  draw(real: number): void {
    const v = this.current;
    if (!v) return;
    const age = Math.max(0, real - v.born);
    if (age >= 0.72) { this.clear(); return; }
    const u = Math.min(1, age / 0.14);
    // 过冲拍落弹簧：快切落笔带 6% 弹性回弹
    const overshoot = u < 1 ? 1 + 1.9 * Math.pow(u - 1, 3) + 0.9 * Math.pow(u - 1, 2) : 1;
    const exit = Math.max(0, (age - 0.46) / 0.26);
    const alpha = Math.min(1, age / 0.08) * (1 - exit * exit);
    const scale = 0.65 + 0.12 * overshoot - 0.04 * exit;
    const flash = age < 0.12 ? (1 - age / 0.12) * 0.45 : 0;
    const info = this.layer.atlas.get('move_title');
    this.layer.push(info, v.x, v.y + 15 * (1 - overshoot) - 26 * exit, -0.045 * (1 - overshoot), scale, scale, FRAME[v.id], flash, 0, 1, 1, 1, alpha);
  }
}

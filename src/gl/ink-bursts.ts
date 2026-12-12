import type { SpriteLayer } from './sprites';

type Size = 's' | 'm' | 'l' | 'xl';
const WIDTH: Record<Size, number> = { s: 125, m: 225, l: 355, xl: 550 };
const DURATION: Record<Size, number> = { s: 0.8, m: 1, l: 1.2, xl: 1.5 };
interface Burst { x: number; y: number; born: number; size: Size; rot: number }

/** 短暂的序列帧批次。世界时钟驱动，暂停不走帧，结束后原地压缩移除，敌弹在其上绘制。 */
export class InkBursts {
  private list: Burst[] = [];
  constructor(readonly layer: SpriteLayer) {}
  get count(): number { return this.list.length; }
  spawn(time: number, x: number, y: number, size: Size, rot = 0): void {
    if (this.list.length >= 128) this.list.shift();
    this.list.push({ x, y, born: time, size, rot });
  }
  draw(time: number): void {
    const L = this.list;
    let w = 0;
    for (let i = 0; i < L.length; i++) {
      const b = L[i];
      const dur = DURATION[b.size];
      const age = time - b.born;
      if (age >= dur) continue;
      L[w++] = b;
      const clamped = age > 0 ? age : 0;
      const scale = WIDTH[b.size] / 256;
      const info = this.layer.atlas.get('fx_ink_burst');
      this.layer.push(info, b.x, b.y, b.rot, scale, scale, Math.min(15, Math.floor((clamped / dur) * 16)), 0, 0);
    }
    L.length = w;
  }
  clear(): void { this.list.length = 0; this.layer.clear(); }
}

import type { SpriteLayer } from './sprites';

type Size = 's' | 'm' | 'l' | 'xl';
const WIDTH: Record<Size, number> = { s: 125, m: 225, l: 355, xl: 550 };
const DURATION: Record<Size, number> = { s: 0.8, m: 1, l: 1.2, xl: 1.5 };
interface Burst { x: number; y: number; born: number; size: Size; rot: number }

/** 短暂的序列帧批次：双指针原地压缩，零 .filter() / .shift() 分配。 */
export class InkBursts {
  private list: Burst[] = [];
  constructor(readonly layer: SpriteLayer) {}
  get count(): number { return this.list.length; }
  spawn(time: number, x: number, y: number, size: Size, rot = 0): void {
    if (this.list.length >= 128) {
      // 环形挤出最旧一条
      const b = this.list[0];
      for (let i = 1; i < this.list.length; i++) this.list[i - 1] = this.list[i];
      b.x = x; b.y = y; b.born = time; b.size = size; b.rot = rot;
      this.list[this.list.length - 1] = b;
      return;
    }
    this.list.push({ x, y, born: time, size, rot });
  }
  draw(time: number): void {
    const list = this.list;
    let w = 0;
    for (let i = 0; i < list.length; i++) {
      const b = list[i], dur = DURATION[b.size], age = time - b.born;
      if (age >= dur) continue;
      list[w++] = b;
      const scale = WIDTH[b.size] / 256;
      const clampedAge = age > 0 ? age : 0;
      this.layer.add('fx_ink_burst', { x: b.x, y: b.y, rot: b.rot, sx: scale, sy: scale, frame: Math.min(15, Math.floor((clampedAge / dur) * 16)), glow: 0 });
    }
    list.length = w;
  }
  clear(): void { this.list.length = 0; this.layer.clear(); }
}

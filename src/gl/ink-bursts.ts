import type { ExplosionPalette } from '../game/api';
import type { SpriteLayer } from './sprites';

type Size = 's' | 'm' | 'l' | 'xl';
const WIDTH: Record<Size, number> = { s: 125, m: 225, l: 355, xl: 550 };
const DURATION: Record<Size, number> = { s: 0.8, m: 1, l: 1.2, xl: 1.5 };
interface Burst { x: number; y: number; born: number; size: Size; rot: number; palette: ExplosionPalette; reduced: boolean }

/** 短暂的序列帧批次。世界时钟驱动，暂停不走帧，结束后原地压缩移除，敌弹在其上绘制。 */
export class InkBursts {
  private list: Burst[] = [];
  constructor(readonly layer: SpriteLayer) {}
  get count(): number { return this.list.length; }
  spawn(time: number, x: number, y: number, size: Size, rot = 0, palette: ExplosionPalette = 'ink', reduced = false): void {
    if (this.list.length >= 128) this.list.shift();
    this.list.push({ x, y, born: time, size, rot, palette, reduced });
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
      if (age < 0) continue;
      // 只取飞墨与收干的部分。爆心由体积火焰负责，避开序列中间完整的花形。
      const u = age / dur, stretch = Math.sin(b.rot * 5);
      const scale = WIDTH[b.size] / 256 * (b.reduced ? .79 : 1);
      const frame = Math.min(15, 8 + Math.floor(8 * Math.sqrt(u)));
      const alpha = Math.min(1, u * 15) * (1 - u) ** 2 * (b.palette === 'ink' ? .63 : .39);
      this.layer.push(this.layer.atlas.get('fx_ink_burst'), b.x, b.y - 14 * scale * u, b.rot,
        scale * (1.04 + stretch * .17), scale * (.91 - stretch * .14), frame,
        0, 0, b.palette === 'fire' ? .95 : .17, .24, .18, alpha);
    }
    L.length = w;
  }
  clear(): void { this.list.length = 0; this.layer.clear(); }
}

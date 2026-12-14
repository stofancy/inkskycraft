// 图块四边各留 8 像素。以 16 像素为网格，缩到第 4 级时，一格正好对应一个纹素。
export const ATLAS_LOD = 4;
export const ATLAS_CELL = 1 << ATLAS_LOD;
export const ATLAS_PAD = ATLAS_CELL / 2;

export interface AtlasRect {
  pw: number; ph: number;
  x: number; y: number; layer: number;
  kind?: 'masked' | 'albedo' | 'glow';
}
interface Column { x: number; y: number; width: number; bottom: number; layer: number }
interface Layout { width: number; height: number; layers: number }

/** 输入包含留白，输出原地写入图集坐标。只沿竖向叠放，不旋转精灵。 */
export function packAtlas(rects: AtlasRect[], maxSize: number, maxLayers: number): Layout {
  const limit = Math.floor(maxSize / ATLAS_CELL) * ATLAS_CELL;
  if (limit < ATLAS_CELL || maxLayers < 1) throw new Error('图集纹理上限过小');
  if (!rects.length) return { width: ATLAS_CELL, height: ATLAS_CELL, layers: 1 };

  let area = 0, tallest = 0, narrowest = limit;
  for (const r of rects) {
    r.pw = Math.ceil(r.pw / ATLAS_CELL) * ATLAS_CELL;
    r.ph = Math.ceil(r.ph / ATLAS_CELL) * ATLAS_CELL;
    if (r.pw > limit || r.ph > limit) throw new Error(`精灵 ${r.pw}×${r.ph} 超出图集上限 ${maxSize}`);
    tallest = Math.max(tallest, r.ph);
    narrowest = Math.min(narrowest, r.pw);
    area += r.pw * r.ph;
  }
  // 同列把要回读遮罩的帧排在一起，避免其他高度的非遮罩帧打断批次。
  rects.sort((a, b) => b.pw - a.pw || Number(b.kind === 'masked') - Number(a.kind === 'masked') || b.ph - a.ph);

  // 宽图先开列，窄图选最贴合的列尾或侧边空洞，给后续高图留下整列。
  function place(height: number, layers: number, commit: boolean): number {
    const columns: Column[] = [];
    const widths = new Array<number>(layers).fill(0);
    for (const r of rects) {
      let col: Column | undefined;
      for (const c of columns) {
        if (c.width < r.pw || c.y + r.ph > c.bottom || (col && c.width >= col.width)) continue;
        col = c;
        if (c.width === r.pw) break;
      }
      if (!col) {
        let layer = 0;
        for (let i = 1; i < layers; i++) if (widths[i] < widths[layer]) layer = i;
        const x = widths[layer];
        if (x + r.pw > limit) return Infinity;
        col = { x, y: 0, width: r.pw, bottom: height, layer };
        columns.push(col);
        widths[layer] += r.pw;
      }
      if (commit) { r.x = col.x; r.y = col.y; r.layer = col.layer; }
      const gap = col.width - r.pw;
      if (gap >= narrowest) {
        columns.push({ x: col.x + r.pw, y: col.y, width: gap, bottom: col.y + r.ph, layer: col.layer });
      }
      col.y += r.ph;
    }
    return Math.max(...widths);
  }

  // 只试有可能容纳总面积的长方形。优先少层，在同层数下按实际占用面积选最省的一档。
  const start = Math.ceil(area / (limit * limit));
  for (let layers = start; layers <= Math.min(maxLayers, rects.length); layers++) {
    let best: Layout | undefined;
    const minHeight = Math.max(tallest, area / (layers * limit));
    for (let height = limit; height >= minHeight; height -= ATLAS_CELL * 2) {
      const width = place(height, layers, false);
      if (width <= limit && (!best || width * height < best.width * best.height)) {
        best = { width, height, layers };
      }
    }
    if (best) {
      place(best.height, layers, true);
      return best;
    }
  }
  throw new Error(`图集超过硬件上限 ${limit}×${limit}×${maxLayers}`);
}

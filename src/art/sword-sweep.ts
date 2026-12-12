import type { Enemy } from '../game/enemy';
import type { World } from '../game/world';

// 铜雀的剑柄和光束绕同一肩轴转。蓄力时画出整片危险区，出刀后仅保留刀锋前方的余弧。
export function drawSwordSweep(c: CanvasRenderingContext2D, w: World, hilt: Enemy) {
  const { arm, end, warn, start } = hilt.data.sweep;
  const t = Math.min(1, (w.t - start) / warn);
  const post = w.r.post, zoom = post.zoom + post.inkMode * .028;
  c.save();
  c.translate(450, 600);
  c.scale(zoom, zoom);
  c.translate(hilt.x - 450 - post.shake[0], hilt.y - 600 - post.shake[1]);
  // 将左右两刀都映射为向左扫。剑柄与肩轴之间的空段不涂色。
  c.scale(Math.sign(end), 1);
  const a = Math.abs(hilt.angle), limit = Math.abs(end);
  c.translate(Math.sin(a) * arm, -Math.cos(a) * arm);
  const down = Math.PI / 2;
  c.beginPath();
  c.arc(0, 0, 1340, down + a, down + limit);
  c.arc(0, 0, arm, down + limit, down + a, true);
  c.closePath();
  const band = c.createRadialGradient(0, 0, arm, 0, 0, 930);
  band.addColorStop(0, '#ffb74860');
  band.addColorStop(.52, '#ff452d42');
  band.addColorStop(1, '#e5372833');
  c.fillStyle = band;
  c.fill();
  c.save();
  c.clip();
  c.rotate(limit);
  c.strokeStyle = '#ffe997';
  c.lineWidth = 7;
  c.setLineDash([16, 11]);
  c.lineDashOffset = -w.t * 55;
  c.beginPath(); c.moveTo(0, arm); c.lineTo(0, 1100); c.stroke();
  if (t < 1) {
    // 细墨纹从中线向危险侧划过，供玩家提前判断速度和转向。
    c.rotate(-limit * (1 - (2 * t % 1) ** 2));
    c.setLineDash([]);
    c.strokeStyle = '#ffe29782';
    c.lineWidth = 4;
    c.beginPath(); c.moveTo(0, arm); c.lineTo(0, 1100); c.stroke();
  }
  c.restore();
  if (t < 1) {
    // 青色箭头留在安全一侧。战机已经到达时让出弹道和机心。
    const safe = (w.player.x - hilt.x) * Math.sign(end) > 50;
    c.translate(113 + 75 * (2 * t % 1), 426);
    for (let i = 0; i < 3; i++) {
      c.globalAlpha = (safe ? .27 : 1) * (i + 1) / 3;
      c.beginPath(); c.moveTo(-17, -23); c.lineTo(5, 0); c.lineTo(-17, 23);
      c.strokeStyle = '#0d2132'; c.lineWidth = 13; c.stroke();
      c.strokeStyle = '#86ffdc'; c.lineWidth = 7; c.stroke();
      c.translate(30, 0);
    }
  }
  c.restore();
}

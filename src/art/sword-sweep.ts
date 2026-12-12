import type { Enemy } from '../game/enemy';
import type { World } from '../game/world';

// 金羽从画幅上沿落下。锁住的是旧航线，机心飞出双线时标记由朱色转青。
export function drawFeatherRain(c: CanvasRenderingContext2D, w: World, tail: Enemy, hilt?: Enemy) {
  const { x, y, start, warn } = tail.data.rain;
  const t = Math.min(1, (w.t - start) / warn);
  const clear = Math.abs(w.player.x - x) > 34;
  const color = clear ? '#8cffdc' : '#ff7852';
  const post = w.r.post, zoom = post.zoom + post.inkMode * .028;
  c.save();
  c.translate(450, 600); c.scale(zoom, zoom);
  c.translate(x - 450 - post.shake[0], -600 - post.shake[1]);
  const height = Math.max(680, y + 254);
  const strip = c.createLinearGradient(0, 0, 0, height);
  strip.addColorStop(0, '#ff421971');
  strip.addColorStop(.65, '#ff561c3a');
  strip.addColorStop(1, '#ff501500');
  c.fillStyle = strip;
  c.fillRect(-34, 0, 68, height);
  const rim = (col: string) => {
    c.strokeStyle = '#401813'; c.lineWidth = 8; c.stroke();
    c.strokeStyle = col; c.lineWidth = 4; c.stroke();
  };
  c.setLineDash([17, 11]); c.lineDashOffset = -t * 140;
  c.beginPath();
  for (const d of [-34, 34]) { c.moveTo(d, 0); c.lineTo(d, height - 160); }
  rim(color);
  c.setLineDash([]);
  const at = y > 240 ? y - 90 : Math.max(166, y + 90);
  c.beginPath(); c.arc(0, at, 73 - 39 * t, 0, Math.PI * 2); rim(color);
  // 圈内落羽给出发射方向，青色箭头只用来引导横移。
  for (const dx of [0, -19, 19]) {
    const h = at + (dx ? -31 : -9) + (2 * t % 1) * 32;
    c.beginPath();
    c.moveTo(dx, h + 11);
    c.quadraticCurveTo(dx - 11, h - 4, dx, h - 25);
    c.quadraticCurveTo(dx + 11, h - 4, dx, h + 11);
    c.fillStyle = '#ffab43'; c.fill();
    c.lineWidth = 3; c.strokeStyle = '#53210b'; c.stroke();
    c.beginPath(); c.moveTo(dx, h - 5); c.lineTo(dx, h - 16);
    c.strokeStyle = '#fffab7'; c.stroke();
  }
  if (!clear) for (const d of [-1, 1]) {
    if (x + d * 96 < 24 || x + d * 96 > 876) continue;
    // 两招同时出现时，不把靠近中线的玩家指回扫剑一侧。
    if (hilt && Math.abs(x - hilt.x) < 132 && d * hilt.data.sweep.end < 0) continue;
    const dx = d * (90 + 18 * (2 * t % 1));
    c.beginPath(); c.moveTo(dx, at - 17); c.lineTo(dx + 18 * d, at); c.lineTo(dx, at + 17);
    rim('#8cffdc');
  }
  c.globalCompositeOperation = 'destination-out';
  c.fillStyle = '#000';
  c.beginPath(); c.arc(w.player.x - x, w.player.y, 30, 0, Math.PI * 2);
  for (const b of w.bullets.list) if (!b.dead) {
    c.moveTo(b.x - x + b.size + 6, b.y); c.arc(b.x - x, b.y, b.size + 6, 0, Math.PI * 2);
  }
  c.fill();
  c.restore();
}

// 铜雀的剑柄和光束绕同一肩轴转。蓄力时画出整片危险区，出刀后仅保留刀锋前方的余弧。
export function drawSwordSweep(c: CanvasRenderingContext2D, w: World, hilt: Enemy) {
  const { arm, end, warn, start } = hilt.data.sweep;
  const t = Math.min(1, (w.t - start) / warn);
  const post = w.r.post, zoom = post.zoom + post.inkMode * .028;
  c.save();
  c.translate(450, 600);
  c.scale(zoom, zoom);
  c.translate(hilt.x - 450 - post.shake[0], hilt.y - 600 - post.shake[1]);
  // 铜柄叠在尾羽上，朱漆护手从两侧扣住可击断的位置，留出中间的光刃和弹道。
  if (Math.hypot(w.player.x - hilt.x, w.player.y - hilt.y) > 80 &&
      !w.bullets.list.some(b => !b.dead && Math.hypot(b.x - hilt.x, b.y - hilt.y) < b.size + 49)) {
    c.save();
    c.rotate(hilt.angle);
    c.lineJoin = c.lineCap = 'round';
    const grip = 17 + 6 * (1 - t);
    c.beginPath();
    for (const side of [-1, 1]) {
      c.moveTo(side * grip, -19);
      c.lineTo(side * (grip + 11), -14);
      c.lineTo(side * (grip + 6), 0);
      c.lineTo(side * (grip + 11), 14);
      c.lineTo(side * grip, 19);
    }
    c.strokeStyle = '#341514'; c.lineWidth = 11; c.stroke();
    c.strokeStyle = '#ff6937'; c.lineWidth = 7; c.stroke();
    c.strokeStyle = '#fff4ad'; c.lineWidth = 3; c.stroke();
    c.restore();
  }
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

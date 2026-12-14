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
  c.translate(-x, 0);
  clearFlight(c, w);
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

// 青带引雀，金环合拢时锁住旧机位。箭头始终指向要飞去的一侧，离开俯冲线就收起。
export function drawDivePost(c: CanvasRenderingContext2D, w: World, node: Enemy) {
  const { reach, hold, diveBeam, launchAt } = node.data;
  const route = diveBeam?.x;
  const post = w.r.post, zoom = post.zoom + post.inkMode * .028;
  const locked = route !== undefined;
  const player = w.player;
  const blue = '#8cfff1', gold = '#ffda78';
  const pulse = w.brush.reducedMotion ? 0 : 6 * Math.sin(12 * w.t);
  c.save();
  c.translate(450, 600);
  c.scale(zoom, zoom);
  c.translate(-450-post.shake[0], -600-post.shake[1]);
  const rim = (color: string, width=4) => {
    c.lineWidth = width+5; c.strokeStyle = '#0e3135de'; c.stroke();
    c.lineWidth = width; c.strokeStyle = color; c.stroke();
  };
  const { x, y } = node;
  if (!locked) {
    const top = Math.min(y, player.y - 65);
    const lane = c.createLinearGradient(x-reach,0,x+reach,0);
    lane.addColorStop(0,'#0a685c94');
    lane.addColorStop(.5,'#48f2c234');
    lane.addColorStop(1,'#0a685c94');
    c.fillStyle = lane;
    c.fillRect(x-reach,top,reach*2,1200-top);
    for (const d of [-1,1]) {
      c.setLineDash([44,15,6,15]);
      c.lineDashOffset = w.brush.reducedMotion ? 0 : w.t*80;
      c.beginPath(); c.moveTo(x+d*reach,top); c.lineTo(x+d*reach,1200);
      rim(hold ? gold : blue, 3);
      c.setLineDash([]);
    }
    c.beginPath(); c.arc(x,y,56,0,Math.PI*2); rim(blue,3);
    if (hold) {
      c.beginPath(); c.arc(x,y,56,-Math.PI/2,(2*hold-.5)*Math.PI);
      rim(gold,9);
    }
  } else if (!diveBeam.dead && w.t < launchAt) {
    // 暖色山壁会吞掉细红线。沿真正的激光预告画朱砂虚线，亮起时让位给光束本身。
    c.save();
    const line = c.createLinearGradient(route, diveBeam.y, route, 1200);
    line.addColorStop(0, '#91381f00'); line.addColorStop(.24, '#a5261580');
    line.addColorStop(1, '#981b1870');
    c.fillStyle = line;
    c.fillRect(route-15,diveBeam.y,30,1200-diveBeam.y);
    c.beginPath(); c.moveTo(route,diveBeam.y); c.lineTo(route,1200);
    c.strokeStyle='#73180d'; c.lineWidth=9; c.stroke();
    c.strokeStyle='#ff5834'; c.lineWidth=6; c.stroke();
    c.setLineDash([36,21]);
    c.lineDashOffset=w.brush.reducedMotion ? 0 : -w.t*190;
    c.strokeStyle='#ffebb3'; c.lineWidth=3; c.stroke();
    c.restore();
  }
  if (locked && node.data.weakWeapon === 'red') {
    // 引到桩上才会出现四个合拢的角。红线已定，跟着战机走的只有提示箭头的高度。
    for (let i=0;i<4;i++) {
      c.save(); c.translate(x,y); c.rotate(i*Math.PI/2);
      c.beginPath(); c.moveTo(-16,-64); c.lineTo(0,-49); c.lineTo(16,-64);
      rim(gold,6); c.restore();
    }
  }
  const gap = locked ? player.x-route : x-player.x;
  const show = locked ? Math.abs(gap)<44 : Math.abs(gap)>reach;
  if (show) {
    // 靠边时往场内指，避免在窄缝之外画箭头。中场开始侧移后就顺着玩家的闪避方向。
    const moving = locked && route>=160 && route<=740 && Math.abs(gap)>12;
    const d = !locked || moving ? Math.sign(gap) : route<450 ? 1 : -1;
    const yy = Math.min(1146, Math.max(136,player.y));
    const origin = locked ? route : player.x;
    for (const step of [0,29]) {
      const offset = locked ? 108+pulse : Math.min(86+pulse,Math.abs(gap)-18);
      const xx = origin + (offset+step)*d;
      c.beginPath(); c.moveTo(xx-17*d,yy-21); c.lineTo(xx,yy); c.lineTo(xx-17*d,yy+21);
      rim(blue,7);
    }
  }
  clearFlight(c, w);
  c.restore();
}

function clearFlight(c: CanvasRenderingContext2D, w: World) {
  c.globalCompositeOperation = 'destination-out';
  c.fillStyle = '#000';
  c.beginPath(); c.arc(w.player.x, w.player.y, 30, 0, Math.PI * 2);
  for (const b of w.bullets.list) if (!b.dead) {
    c.moveTo(b.x + b.size + 6, b.y); c.arc(b.x, b.y, b.size + 6, 0, Math.PI * 2);
  }
  c.fill();
}

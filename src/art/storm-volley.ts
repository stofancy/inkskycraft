import { TAU } from '../core/math';
import type { Enemy } from '../game/enemy';
import type { World } from '../game/world';
import { boltPath, CATCH_RADIUS, type Bolt } from '../stages/stage3_volley';

type Ctx = CanvasRenderingContext2D;
type Label = (x: number, y: number, text: string, color: string) => void;
const gold = '#ffdc76', ice = '#99ffed';

function highlight(c: Ctx, color: string, width: number) {
  c.strokeStyle = '#17283ace'; c.lineWidth = width + 5; c.stroke();
  c.strokeStyle = color; c.lineWidth = width; c.stroke();
}

export function drawBolt(c: Ctx, ball: Enemy, w: World, label: Label) {
  const bolt: Bolt = ball.data.bolt;
  const { x, y } = ball;
  const source = boltPath(bolt, 0);
  c.save();
  c.lineCap = 'round';
  c.lineJoin = 'round';
  if (bolt.progress >= 1) {
    label(450, 465, '落雷 · 躲开红线', '#ffad8b');
  } else if (bolt.hitAt !== undefined) {
    const t = (w.t - bolt.hitAt) / .46;
    c.globalAlpha = 1 - t * t;
    c.beginPath();
    for (const end of [source, ...bolt.arc]) {
      c.moveTo(x, y);
      for (let i = 1; i < 13; i++) {
        const u = i / 13, dx = 22 * Math.sin(i * 8.21 + end.x + w.t * 32);
        c.lineTo(x + (end.x - x) * u + dx, y + (end.y - y) * u - dx * .4);
      }
      c.lineTo(end.x, end.y);
    }
    highlight(c, ice, 5);
    c.strokeStyle = '#fff'; c.lineWidth = 2; c.stroke();
    label(450, 526, '回雷 · 补墨', ice);
  } else {
    // 雷珠离开后，雷眼留在起手位置，红线蓄满之前都能打回去。
    c.save();
    c.translate(source.x, source.y);
    c.rotate(w.real * 2);
    c.beginPath(); c.arc(0, 0, 24, 0, TAU);
    c.fillStyle = '#532433e6'; c.fill(); highlight(c, '#ff8368', 3);
    c.beginPath(); c.arc(0, 0, 33, 0, TAU * bolt.progress);
    highlight(c, '#ff8368', 5);
    c.beginPath(); c.moveTo(-13, 0); c.quadraticCurveTo(0, -18, 13, 0);
    c.quadraticCurveTo(0, 18, -13, 0); c.fillStyle = '#ffcab6'; c.fill();
    c.beginPath(); c.arc(0, 0, 5.5, 0, TAU); c.fillStyle = '#351825'; c.fill();
    c.restore();
    // 轨迹从球后向前压缩，折返时云壁一侧可见转角。
    c.beginPath();
    for (let i = 0; i <= 50; i++) {
      const u = bolt.progress + (1 - bolt.progress) * i / 50;
      const p = boltPath(bolt, u);
      if (!i) c.moveTo(p.x, p.y); else c.lineTo(p.x, p.y);
    }
    c.setLineDash([6, 19]); c.lineDashOffset = -w.real * 57;
    highlight(c, gold, 4); c.setLineDash([]);
    const glow = c.createRadialGradient(x, y, 5, x, y, CATCH_RADIUS);
    glow.addColorStop(0, '#ffda74'); glow.addColorStop(.35, '#cf7527a6');
    glow.addColorStop(.8, '#efb43820'); glow.addColorStop(1, '#ffdd7955');
    c.beginPath(); c.arc(x, y, CATCH_RADIUS, 0, TAU);
    c.fillStyle = glow; c.fill(); highlight(c, gold, 4);
    for (let j = 0; j < 3; j++) {
      c.beginPath();
      const a = w.real * 3 + j * TAU / 3;
      for (let i = 0; i < 10; i++) {
        const r = 23 + i * 5 + 9 * Math.sin(w.real * 17 + i * 15);
        const angle = a + i * .16 + Math.cos(w.real * 31 + i * 15) * .13;
        c.lineTo(x + r * Math.cos(angle), y + r * Math.sin(angle));
      }
      highlight(c, '#fff6b8', 3);
    }
    c.beginPath();
    c.moveTo(x + 9, y - 32); c.lineTo(x - 19, y + 3); c.lineTo(x, y + 3);
    c.lineTo(x - 8, y + 31); c.lineTo(x + 19, y - 3); c.lineTo(x, y - 3);
    c.closePath(); c.fillStyle = '#fff9da'; c.fill();
    c.strokeStyle = '#715136'; c.lineWidth = 3; c.stroke();
    label(x, y - 130, bolt.progress > .73 ? '接雷或躲开红线' : '接金雷 · 反击', gold);
  }
  c.restore();
}

import { clamp, TAU } from '../core/math';
import type { Enemy } from '../game/enemy';
import type { World } from '../game/world';

// 用金圈标明能中断攻势的领队。灯线只连到这轮会开火的僚机。
export function drawCommand(c: CanvasRenderingContext2D, w: World, e: Enemy,
  label: (x: number, y: number, message: string, color: string) => void,
  arrow: (x: number, y: number, angle: number, color: string) => void) {
  const fox = e.data.cue === 'fox', lamp = e.data.cue === 'lanternRank', mark = e.data.mark;
  if (e.y < 55 || e.sealed || e.data.decorative || (mark && mark.elapsed >= mark.warn)) return;
  const drum=e.def.name==='drum' || e.data.formation==='drum';
  const mirror=e.data.cue==='mirrorPair';
  const gold = '#ffdc83', red = '#ff725e', jade = '#8cffbc';
  const post = w.r.post, zoom = post.zoom + post.inkMode * .028;
  c.save();
  c.translate(450, 600); c.scale(zoom, zoom); c.translate(-450 - post.shake[0], -600 - post.shake[1]);
  const stroke = (color: string, width: number) => {
    c.strokeStyle = '#221d2bdc'; c.lineWidth = width + 4; c.stroke();
    c.strokeStyle = color; c.lineWidth = width; c.stroke();
  };
  if (fox && e.data.wings) {
    c.setLineDash([5, 11]); c.lineDashOffset = -w.real * 80;
    c.beginPath();
    for (const n of e.data.wings as Enemy[]) if (!n.dead && !n.sealed) {
      c.moveTo(e.x, e.y);
      c.quadraticCurveTo((e.x + n.x) / 2, Math.min(e.y, n.y) - 64, n.x, n.y);
    }
    stroke(gold, 3);
    c.setLineDash([]);
  } else if (mark) {
    c.setLineDash([14, 15]); c.lineDashOffset = -w.real * 115;
    c.beginPath(); c.moveTo(e.x, e.y); c.lineTo(mark.x, mark.y);
    stroke(red, 3);
    c.setLineDash([]);
    c.beginPath();
    for (let i = 0; i < 4; i++) {
      const a = TAU * i / 4;
      c.moveTo(mark.x + Math.cos(a + .22) * 40, mark.y + Math.sin(a + .22) * 40);
      c.arc(mark.x, mark.y, 40, a + .22, a + TAU / 4 - .22);
    }
    stroke(red, 4);
    if (Math.hypot(w.player.x - mark.x, w.player.y - mark.y) < 48) {
      const distance = 80 + (w.real * 56) % 24;
      if (Math.abs(mark.y - e.y) < Math.abs(mark.x - e.x)) {
        // 抢到领队同一高度时，沿着横向的光束移动仍会受伤。
        if (mark.y > 110) arrow(mark.x, mark.y - distance, -Math.PI / 2, jade);
        if (mark.y < 1090) arrow(mark.x, mark.y + distance, Math.PI / 2, jade);
      } else {
        if (mark.x > 110) arrow(mark.x - distance, mark.y, Math.PI, jade);
        if (mark.x < 790) arrow(mark.x + distance, mark.y, 0, jade);
      }
    }
  }
  c.beginPath();
  c.arc(e.x, e.y, e.radius * e.scaleX + 17, -TAU / 4, TAU * ((mark ? 1 - mark.elapsed / mark.warn : 1) - .25));
  stroke(gold, 4);
  const y = clamp(e.y - e.radius - 55, 64, 1100);
  if (lamp) {
    if (w.player.y > e.y + 240 || Math.abs(w.player.x-e.x)>182) {
      label(e.x,e.y+121,'灭主灯或穿中缝',gold);
      for (const d of [-1,1]) arrow(e.x+d*70,e.y+175,d>0 ? Math.PI : 0,jade);
    }
  } else if (e.y - y > e.radius + 32 && (Math.abs(w.player.x - e.x) > 182 || Math.abs(w.player.y - y) > 90)) {
    const tip = fox ? '接一火灭一排' : drum ? '擦金星得三羽' : mirror ? '接一瓣返双弹' : '击落可打断';
    label(clamp(e.x,142,758), y, tip, mirror ? '#9df5ee' : gold);
  }
  // 临近锁定时仍看得见机心，上一队的来弹也不被题签盖住。
  c.globalCompositeOperation = 'destination-out';
  c.fillStyle = '#000';
  c.beginPath();
  c.arc(w.player.x, w.player.y, 16, 0, TAU);
  for (const b of w.bullets.list) if (!b.dead) {
    c.moveTo(b.x + b.size + 6, b.y);
    c.arc(b.x, b.y, b.size + 6, 0, TAU);
  }
  c.fill();
  c.restore();
}

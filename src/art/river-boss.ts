// 河上提示的外框：跟住镜头缩放和震屏，给敌弹与战机让开。归航的灯舟也在这里画。
import { TAU } from '../core/math';
import type { Enemy } from '../game/enemy';
import type { World } from '../game/world';
import { drawRiverFleet } from './river-fleet';
import { drawBearer } from './river-fork';

type Ctx = CanvasRenderingContext2D;
type Label = Parameters<typeof drawRiverFleet>[3];
type Arrow = Parameters<typeof drawRiverFleet>[4];
const gold = '#ffdc85', ink = '#12222c';

function home(c: Ctx, boat: Enemy, w: World) {
  const t = w.real;
  c.globalAlpha = boat.alpha;
  drawBearer(c,boat,w);
  for (let i = 0; i < 3; i++) {
    const age = (t * .75 + i / 3) % 1;
    c.globalAlpha = (1 - age) * .82 * boat.alpha;
    c.beginPath(); c.ellipse(boat.x, boat.y + 24, 74 + 75 * age, 14 + 38 * age, 0, 0, TAU);
    c.strokeStyle = gold; c.lineWidth = 2.5; c.stroke();
  }
}

export function drawRiverEncounter(c: Ctx, e: Enemy, w: World, marker: Label, arrow: Arrow) {
  const { cue } = e.data;
  const passage = cue === 'fork' || cue === 'riverEscort' || cue === 'riverSeal' || cue === 'castOff';
  if (cue !== 'home' && cue !== 'lanternRun' && !passage)
    return drawRiverFleet(c, e, w, marker, arrow);

  c.save();
  const post = w.r.post, zoom = post.zoom + post.inkMode * .028;
  c.translate(450, 600); c.scale(zoom, zoom); c.translate(-450 - post.shake[0], -600 - post.shake[1]);
  const label: Label = (x, y, message, color) => {
    const near = Math.abs(w.player.x - x) < 185 && Math.abs(w.player.y - y) < 79;
    marker(x, near ? y + 160 : y, message, color);
  };
  if (cue === 'home') home(c, e, w);
  else drawRiverFleet(c, e, w, label, arrow);
  c.globalAlpha = 1;
  // 弹道经过题签、灯舟时保留可见的弹体。
  c.globalCompositeOperation = 'destination-out';
  c.fillStyle = ink; c.beginPath();
  for (const b of w.bullets.list) if (!b.dead) {
    c.moveTo(b.x + b.size + 7, b.y); c.arc(b.x, b.y, b.size + 7, 0, TAU);
  }
  if (passage) {
    c.moveTo(w.player.x + 29, w.player.y);
    c.ellipse(w.player.x, w.player.y, 29, 40, 0, 0, TAU);
  }
  if (cue === 'lanternRun') {
    // 追灯时机身会穿过灯瓣。敌灯从上游切进来，不能被莲灯或题签盖住。
    const p = w.player;
    c.moveTo(p.x + 42, p.y); c.ellipse(p.x, p.y, 42, 48, 0, 0, TAU);
    for (const n of w.enemies) if (!n.dead && n.data.contentRole === 'normal') {
      c.moveTo(n.x + n.radius + 9, n.y); c.arc(n.x, n.y, n.radius + 9, 0, TAU);
    }
  }
  c.fill();
  c.restore();
}

// 第三幕的雷线与云网。操作区一律共用关卡坐标，外圈只演示落笔方向。
import { clamp, lerp, TAU } from '../core/math';
import type { Enemy } from '../game/enemy';
import type { World } from '../game/world';
import { STORM } from '../stages/stage3_storm';
import type { CloudWeb } from '../stages/stage3_web';
import { drawBolt } from './storm-volley';

type Ctx = CanvasRenderingContext2D;
type Label = (x: number, y: number, text: string, color: string) => void;
type Arrow = (x: number, y: number, angle: number, color: string) => void;
const ice = '#76faff', gold = '#ffdc83', red = '#ff9072', jade = '#8cffbc';

function outline(c: Ctx, color: string, width = 4) {
  c.strokeStyle = '#182433dc'; c.lineWidth = width + 5; c.stroke();
  c.strokeStyle = color; c.lineWidth = width; c.stroke();
}

function arc(c: Ctx, x: number, y: number, r: number, color: string, part = 1) {
  c.beginPath();
  c.arc(x, y, r, -TAU / 4, TAU * (part - .25));
  outline(c, color);
}

function clock(remaining: number) {
  return remaining < 3 ? ' ' + Math.ceil(remaining) + '秒' : '';
}

function drawLink(c: Ctx, e: Enemy, w: World, label: Label, arrow: Arrow) {
  const { lines, storm, ready, linked } = e.data;
  const color = ready ? jade : gold;
  const y = e.y, link = storm === 'link', active = w.brush.active;
  const t = w.real % 1.6 / 1.6;
  if (link) {
    for (let i = 0; i < 2; i++) {
      arc(c, lines[i], y, STORM.linkRadius, linked & 1 << i ? jade : ice);
    }
    if (!active) {
      const start = lines[0] + STORM.linkRadius, end = lines[1] - STORM.linkRadius;
      c.setLineDash([10, 15]);
      c.beginPath(); c.moveTo(start, y); c.lineTo(end, y);
      outline(c, gold, 3); c.setLineDash([]);
      arrow(lerp(start, end, t), y, 0, gold);
    }
  } else {
    const a = (t - .25) * TAU;
    if (!active) c.setLineDash([10, 14]);
    arc(c, e.x, y, STORM.sealRadius, color);
    c.setLineDash([]);
    if (!active) arrow(e.x + Math.cos(a) * STORM.sealRadius, y + Math.sin(a) * STORM.sealRadius, a + TAU / 4, color);
  }
  if (active) {
    const p = w.brush.pts;
    c.beginPath();
    for (let i = 0; i < p.length; i += 2) c.lineTo(p[i], p[i + 1]);
    outline(c, color, 5);
    if (!link && p.length > 1) arc(c, p[0], p[1], 15, '#fffbe4');
  }
  const key = w.input.device === 'gamepad' ? 'RT' : 'C';
  const hint = ready ? '松手引雷' : link ? '一笔连两柱' : w.brush.tracing ? '继续按住' :
    active || w.input.device === 'touch' ? '一笔圈住金芯' : '画圈或只按住 ' + key;
  label(450, y - 149, hint + clock(e.data.remaining), color);
}

function drawLanes(c: Ctx, e: Enemy, w: World, label: Label, arrow: Arrow) {
  const { storm, progress, step, remaining } = e.data;
  const lines: number[] = e.data.lines;
  const armed = e.data.weakWeapon === 'red';
  const safe = lines.every(x => Math.abs(w.player.x - x) > STORM.half);
  const color = armed ? red : ice;
  for (const x of lines) {
    // 边线向内收，外缘与进入、退出、落雷伤害判定共用同一半宽。
    const left = x - STORM.half, right = x + STORM.half;
    c.fillStyle = armed ? '#ee190d50' : '#009fba38';
    c.fillRect(left, -60, right - left, 1320);
    for (const d of [-1, 1]) {
      const edge = d < 0 ? left : right - 4;
      c.fillStyle = armed ? '#7a170dea' : '#0a466cee';
      c.fillRect(edge, -60, 4, 1320);
      c.fillStyle = color;
      c.fillRect(edge + 1, -60, 2, 1320);
      if (!armed || !safe) {
        const shift = w.real % .72 * 74;
        arrow(x + d * (armed ? 48 + shift : 112 - shift), clamp(w.player.y - 112, 730, 984),
          (armed ? d : -d) > 0 ? 0 : Math.PI, color);
      }
    }
    if (armed) arc(c, x, e.y, 65, red, progress);
    if (storm === 'fork' && !armed)
      label(x, e.y - 116, (x < 450 ? '左 · 火力' : '右 · 泼墨') + clock(remaining), ice);
  }
  if (armed) {
    const x = lines.length === 2 ? 450 : e.x;
    label(x, e.y - 116, safe ? '已避开 · 等雷落' : '横移出红线', safe ? jade : red);
  } else if (storm !== 'fork') {
    const hint = storm === 'relay' ? (step === 1 ? '先引左雷' : '再接右雷') : '飞入青线';
    label(e.x, e.y - 116, hint + clock(remaining), ice);
  }
  // 以机心判断穿线；机翼仍在红区时也能看到安全反馈。
  arc(c, w.player.x, w.player.y, 6, armed ? (safe ? jade : red) : '#fffbe4');
}

function drawCloudWeb(c: Ctx, knot: Enemy, w: World, label: Label, arrow: Arrow) {
  const { left, right, leader, warning, opened }: CloudWeb = knot.data.web;
  const y = knot.y, x = (left + right) / 2;
  // 菱形网眼贴着实际光束编织，缺口两端不外延。预警时留空，来袭时拉紧。
  function weave(a: number, b: number) {
    if (a === b) return;
    const n = Math.ceil((b - a) / 48), gap = (b - a) / n;
    const h = warning ? 9 + 3 * Math.sin(w.real * 9) : 7;
    c.beginPath();
    for (let i = 0; i < n; i++) {
      const u = a + gap * i;
      c.moveTo(u, y);
      c.lineTo(u + gap / 2, y - h); c.lineTo(u + gap, y);
      c.lineTo(u + gap / 2, y + h); c.closePath();
    }
    outline(c, warning ? '#ff8cec' : '#ffd0f2', 2);
    if (warning && b - a > 240) {
      const drop = 28 + (w.real * 75) % 42;
      for (const t of [.28, .72]) arrow(lerp(a, b, t), y + drop, Math.PI / 2, '#ff9fed');
    }
  }
  weave(0, left);
  weave(right, 900);
  if (warning && !leader.dead && leader.y > 60) {
    c.setLineDash([6, 10]); c.lineDashOffset = -w.real * 75;
    c.beginPath(); c.moveTo(leader.x, leader.y + 48); c.lineTo(knot.x, y - 14);
    outline(c, gold, 2);
    c.setLineDash([]);
    arc(c, leader.x, leader.y, 49, gold);
    label(leader.x, leader.y + 77, '击破可拓宽', gold);
  }
  if (y > w.player.y + 36 || (y > w.player.y - 130 && Math.abs(w.player.x - x) < 70)) return;
  const pulse = (w.real * 60) % 35;
  arrow(x, y + 6 - pulse, -Math.PI / 2, jade);
  arrow(x, y + 38 - pulse, -Math.PI / 2, jade);
  if (y < w.player.y - 154) {
    const hint = w.player.x < left + 26 ? '右移穿网' : w.player.x > right - 26 ? '左移穿网'
      : opened === 1 ? '缺口已扩大' : '从这里穿过';
    label(x, y + 86, hint, jade);
  }
}

export function drawStormCue(c: Ctx, e: Enemy, w: World, drawLabel: Label, arrow: Arrow) {
  c.save();
  const label: Label = (x, y, message, color) => {
    const overPlayer = Math.abs(w.player.y - y) < 82 && Math.abs(w.player.x - x) < 190;
    drawLabel(x, overPlayer ? y - 166 : y, message, color);
  };
  // 对齐战场的镜头缩放和震屏，避免执笔慢放时线条向屏幕中心漂移。
  const post = w.r.post, zoom = post.zoom + post.inkMode * .028;
  c.translate(450, 600); c.scale(zoom, zoom); c.translate(-450 - post.shake[0], -600 - post.shake[1]);
  if (e.data.cue === 'bolt') {
    drawBolt(c, e, w, label);
  } else if (e.data.cue === 'cloudWeb') {
    drawCloudWeb(c, e, w, label, arrow);
  } else if ((e.data.storm === 'link' || e.data.storm === 'seal') && e.data.weakWeapon !== 'red') {
    drawLink(c, e, w, label, arrow);
  } else if (e.data.cue === 'lightning') {
    drawLanes(c, e, w, label, arrow);
  }
  // 提示覆盖目标附近的敌弹时，为弹体留出空隙。
  c.globalCompositeOperation = 'destination-out';
  c.fillStyle = '#000';
  c.beginPath();
  for (const b of w.bullets.list) if (!b.dead) {
    c.moveTo(b.x + b.size + 6, b.y);
    c.arc(b.x, b.y, b.size + 6, 0, TAU);
  }
  c.fill();
  c.restore();
}

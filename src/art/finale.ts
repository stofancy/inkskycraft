import { clamp, TAU } from '../core/math';
import type { InkTrial } from '../game/ink-trial';
import type { World } from '../game/world';

type Ctx = CanvasRenderingContext2D;

// 复原铜雀由外至内的长翎。主羽从铜轴张开，覆羽滞后，在旧翼上留出金心的位置。
function plumage(c: Ctx, x: number, y: number, side: number, t: number, lit: boolean, restored: number) {
  c.save();
  c.translate(x, y);
  c.scale(side, 1);
  const lift = Math.sin(t * 2.5 + .35) * .047;
  c.rotate(-.22 + lift - .37 * restored);
  const light = c.createLinearGradient(-18, 0, 177, -68);
  light.addColorStop(0, '#443022');
  light.addColorStop(.32, lit ? '#af6d20' : '#326367');
  light.addColorStop(.83, lit ? '#ffce67' : '#d1944d');
  light.addColorStop(1, lit ? '#fffdda' : '#ffebac');
  c.lineJoin = 'round';
  for (let i = 0; i < 8; i++) {
    c.save();
    const f = i / 7, length = 179 - f * 53;
    c.rotate(-.68 + .16 * i + (f - .5) * (.12 * lift + restored * .39));
    c.translate(-4, -13 + f * 29);
    c.beginPath();
    c.moveTo(2, 0);
    c.bezierCurveTo(34, -17, length * .67, -14, length, -43 - f * 7);
    c.quadraticCurveTo(length * .79, -6, length * .64, -3);
    c.lineTo(length * .72, -12);
    c.quadraticCurveTo(length * .41, 19, 2, 12);
    c.closePath();
    c.fillStyle = light;
    c.fill();
    c.lineWidth = 2.6;
    c.strokeStyle = '#382113';
    c.stroke();
    c.beginPath();
    c.moveTo(14, 2);
    c.quadraticCurveTo(length * .61, -1, length - 6, -38 - f * 7);
    c.strokeStyle = lit ? '#fff8c6' : '#f4c875';
    c.lineWidth = 1.9;
    c.stroke();
    c.restore();
  }
  c.restore();
}

// 每张令签有一根独立的红绳。沿玩家切痕分成两半，先断绳再飞走。
function edict(c: Ctx, x: number, y: number, side: number, t: number, lit: boolean, cut: number, splitX: number) {
  c.save();
  c.translate(x, y);
  c.rotate(-side * .039 + Math.sin(1.8 * t + side) * .013);
  const half = 149;
  const g = c.createLinearGradient(0, -39, 0, 39);
  g.addColorStop(0, '#a96f37');
  g.addColorStop(.17, '#edc584');
  g.addColorStop(.6, '#fff0c7');
  g.addColorStop(1, '#ca9a53');
  for (const k of [-1, 1]) {
    c.save();
    c.translate(k * cut * 304, -cut * (123 + 18 * side) + 229 * cut * cut);
    c.rotate(k * cut * 1.04);
    c.globalAlpha *= 1 - cut ** 2;
    const offset = splitX - x;
    c.beginPath();
    c.moveTo(0, -46);
    c.lineTo(440*k, -46);
    c.lineTo(440*k, 46);
    c.lineTo(offset + 2, 46);
    for (let i = 4; i >= -4; i--) c.lineTo(offset + Math.sin(i*21 + side) * 6, i * 11);
    c.closePath(); c.clip();
    for (const dy of [-3, 3]) {
      c.beginPath();
      c.moveTo(k * half, dy);
      c.quadraticCurveTo(k * 220, 19 + dy, k * 374, side * 37 + dy);
      c.strokeStyle = dy < 0 ? '#612426' : '#e95032';
      c.lineWidth = 5; c.stroke();
    }
    c.fillStyle = '#4a221b';
    c.fillRect(-half-4, -39, half*2+8, 82);
    c.fillStyle = g;
    c.fillRect(-half, -37, half*2, 74);
    c.lineWidth = 2;
    c.strokeStyle = '#9c3624';
    c.strokeRect(-half + 7, -31, half*2-14, 62);
    c.fillStyle = '#35251a';
    c.font = 'bold 35px InkskyFangsong, serif';
    c.fillText(side < 0 ? '船 家' : '师 父', -69, 0);
    c.fillStyle = lit ? '#275747' : '#a42d1c';
    c.fillRect(26, -25, 99, 50);
    c.fillStyle = '#fff4d2';
    c.font = 'bold 32px InkskyFangsong, serif';
    c.fillText(lit ? '解 禁' : '禁 行', 75, 1);
    c.restore();
  }
  c.restore();
}

function socket(c: Ctx, x: number, y: number, center: boolean, lit: boolean, t: number) {
  c.save();
  c.translate(x, y);
  const r = center ? 47 : 32;
  const gold = lit ? '#86ffe5' : '#ffe497';
  if (!center) {
    c.beginPath(); c.arc(0,0,r,0,TAU);
    c.fillStyle = lit ? '#11483f' : '#492e1c'; c.fill();
  }
  for (const [width,stroke] of [[9,'#261f1a'],[4,gold]] as const) {
    c.beginPath(); c.arc(0,0,r,0,TAU);
    c.lineWidth = width; c.strokeStyle = stroke; c.stroke();
  }
  c.rotate(t * (center ? 1.2 : -.58));
  c.lineWidth = 3;
  for (let i = 0; i < 4; ++i) {
    c.rotate(Math.PI/2);
    c.beginPath(); c.arc(0,0,r+8,.07,1.15); c.stroke();
    if (!center) {
      c.fillStyle = gold;
      c.beginPath(); c.moveTo(0,-22); c.lineTo(7,0); c.lineTo(0,6); c.lineTo(-7,0);
      c.fill();
    }
  }
  c.restore();
}

/** 使用玩家实际收笔路径，光从起笔端沿原路跑到落笔端。 */
function afterglow(c: Ctx, pts: number[], u: number, names: boolean) {
  if (pts.length < 4) return;
  c.save();
  const tail = Math.floor((pts.length / 2 - 1) * u) * 2;
  c.beginPath();
  for (let i = 0; i <= tail; i += 2) c.lineTo(pts[i], pts[i+1]);
  for (const [size, tone] of [[29, names ? '#20e2df50' : '#e9802859'],[10, names ? '#6af7da' : '#ffca57'],[4,'#fffbe2']] as const) {
    c.lineWidth = size; c.strokeStyle = tone; c.stroke();
  }
  c.beginPath(); c.arc(pts[tail],pts[tail+1],11,0,TAU);
  c.fillStyle = '#fff9e7'; c.fill();
  c.restore();
}

function crossingX(pts: number[], x: number, y: number) {
  let min = 1e9, cx = x;
  for (let i = 0; i < pts.length; i += 2) {
    const d = Math.abs(pts[i+1] - y);
    if (d < min) { min = d; cx = pts[i]; }
  }
  return clamp(cx, x-54, x+54);
}

export function drawFinale(c: Ctx, s: InkTrial, w: World) {
  const reduced = w.brush.reducedMotion;
  const done = s.resolved >= 0;
  const names = s.finale === 'names';
  const t = reduced ? 0 : s.elapsed;
  const time = Math.max(0, s.resolved);
  const sweep = clamp(time / .46, 0, 1);
  c.save();
  if (done) c.globalAlpha = clamp((1.34 - time) / .42,0,1);
  for (const i of [0,2]) {
    const [x,y] = s.point(i / 2);
    const side = i - 1;
    const lit = done || (s.contacts & (1 << i)) !== 0;
    const delay = (s.reverse ? i === 0 : i === 2) ? .2 : 0;
    const u = clamp((time - delay) / .85,0,1);
    if (names) {
      const split = s.encircled ? x : crossingX(s.stroke,x,y);
      edict(c,x,y,side,t,lit,reduced ? 0 : u,split);
    } else {
      plumage(c,x,y,side,t,lit,reduced ? 0 : Math.sin(u * Math.PI * .63));
      if (!done) socket(c,x,y,false,lit,t);
    }
  }
  if (!done) socket(c,s.x,s.y,true,!!(s.contacts & 2),t);
  if (done) {
    afterglow(c, s.stroke, reduced ? 1 : sweep, names);
    if (!reduced) {
      c.fillStyle = names ? '#a5fff1' : '#ffd270';
      for (let j = 0; j < 28; j++) {
        const a = j * 2.4;
        const r = 55 + (148 + (j%7)*33) * time;
        const x = s.x + Math.sin(a)*r, y = s.y + Math.cos(a)*r * .52 - time**2 * 99;
        c.beginPath(); c.ellipse(x,y,3,8,a+time,0,TAU); c.fill();
      }
    }
    c.restore();
    return;
  }
  if (!w.brush.active) {
    // 一条完整的节线和一个正在走的笔锋。避免提示把目标盖住。
    c.beginPath();
    for (let i = 0; i <= 32; i++) c.lineTo(...s.point(i/32));
    c.setLineDash([12,15]);
    c.lineWidth = 8; c.strokeStyle = '#271d1de6'; c.stroke();
    c.lineWidth = 4; c.strokeStyle = '#fff2bb'; c.stroke();
    c.setLineDash([]);
    const a = reduced ? .78 : Math.min((s.elapsed % 2.25)/1.65,1);
    const [x,y] = s.point(a), [nx,ny] = s.point(a+.01);
    c.translate(x,y);
    c.rotate(Math.atan2(ny-y,nx-x));
    c.beginPath();
    c.moveTo(-24,-17); c.lineTo(1,0); c.lineTo(-24,17);
    c.strokeStyle = '#16291b'; c.lineWidth = 14; c.stroke();
    c.strokeStyle = '#ffdd7c'; c.lineWidth = 7; c.stroke();
  }
  c.restore();
}

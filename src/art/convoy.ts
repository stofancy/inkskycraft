// 只画车轴、轮毂和散落的原片。车身位置、受击与弹道均由关卡推进。
import type { Enemy } from '../game/enemy';
import type { World } from '../game/world';
import { clamp, TAU } from '../core/math';
import { crossesHub, hubLoad, PHOTO_FALL, type ConvoyCue } from '../stages/stage1_convoy';

type Ctx = CanvasRenderingContext2D;
function caption(c: Ctx, x: number, y: number, words: string, bright = false) {
  c.save();
  c.font = 'bold 29px serif';
  c.textAlign = 'center';
  c.textBaseline = 'middle';
  const w = c.measureText(words).width / 2 + 38;
  const bg = c.createLinearGradient(x - w, y, x + w, y);
  bg.addColorStop(0, '#130e0900'); bg.addColorStop(.12, '#231913ee');
  bg.addColorStop(.88, '#231913ee'); bg.addColorStop(1, '#130e0900');
  c.fillStyle = bg; c.fillRect(x - w, y - 26, 2 * w, 52);
  c.fillStyle = bright ? '#79ffcc' : '#ffe8a5';
  c.fillText(words, x, y);
  c.restore();
}

function wheel(c: Ctx, e: Enemy, touched: boolean, t: number) {
  c.save();
  c.translate(e.x, e.y);
  const ink = '#351d14', glow = touched ? '#65ffd0' : '#ffcc58';
  c.rotate(Math.sin(t * 3) * .12);
  c.beginPath();
  for (let i = 0; i < 48; i++) {
    const a = i * TAU / 48, r = (i + 1) % 4 < 2 ? 25 : 21;
    c.lineTo(Math.cos(a) * r, Math.sin(a) * r);
  }
  c.closePath();
  c.fillStyle = '#b76224'; c.strokeStyle = ink; c.lineWidth = 6; c.stroke(); c.fill();
  c.strokeStyle = '#ffe497'; c.lineWidth = 2; c.stroke();
  c.beginPath(); c.arc(0, 0, 15, 0, TAU);
  c.fillStyle = ink; c.fill(); c.strokeStyle = glow; c.stroke();
  c.fillStyle = glow; c.fillRect(-8, -8, 16, 16);
  c.fillStyle = '#fff2be'; c.fillRect(-6, -7, 12, 3);
  const heat = hubLoad(e);
  if (heat > 0 && !touched) {
    c.beginPath(); c.arc(0, 0, 31, -TAU / 4, TAU * (heat - .25));
    c.lineWidth = 8; c.strokeStyle = ink; c.stroke();
    c.lineWidth = 4; c.strokeStyle = heat < 1 ? '#ff8e48' : '#fff1a3'; c.stroke();
  }
  c.restore();
}

function axle(c: Ctx, w: World, a: NonNullable<ConvoyCue['axle']>) {
  const live = a.cars.filter(e => !e.dead);
  if (!live.length) return;
  const t = w.t - a.at, { y, left, right } = a;
  const touched = live.map(e => w.brush.active && crossesHub(e, w.brush.pts));
  const ready = touched.filter(Boolean).length >= 2;
  c.save();
  const bar = c.createLinearGradient(0, y - 8, 0, y + 8);
  ['#784026', '#fff0a1', '#d58e4c', '#843d1a', '#edb867'].forEach((s, i) => bar.addColorStop(i / 4, s));
  c.lineCap = 'round';
  c.beginPath(); c.moveTo(left + 19, y); c.lineTo(right - 19, y);
  c.lineWidth = 20; c.strokeStyle = '#42200f'; c.stroke();
  c.lineWidth = 15; c.strokeStyle = ready ? '#58f4bc' : bar; c.stroke();
  for (const [i, car] of live.entries()) wheel(c, car, touched[i], t);
  if (!w.brush.active) {
    const x = left + (right - left) * Math.min(1, (t % 1.45) / 1.08);
    c.beginPath(); c.moveTo(x - 18, y - 16); c.lineTo(x, y); c.lineTo(x - 18, y + 16);
    c.lineWidth = 12; c.strokeStyle = '#42200f'; c.stroke();
    c.lineWidth = 6; c.strokeStyle = '#ffffde'; c.stroke();
  }
  caption(c, 450, y - 98, ready ? '松手，断轴！' : '横划铜轴，或集火外侧车轮', ready);
  c.restore();
}

// 桥工举灯时拍下的原片。三张重复的空山照片下面，露出有人的一张。
function photo(c: Ctx, w: World, p: NonNullable<ConvoyCue['photo']>) {
  const age = w.t - p.at;
  if (age > PHOTO_FALL) return;
  const t = clamp(age / .84, 0, 1), side = p.x < 450 ? -1 : 1;
  const x = p.x + (p.endX - p.x) * t;
  const y = p.y + (p.endY - p.y - 85) * t ** 2 - 79 * Math.sin(t * Math.PI)
    + Math.max(0, age - .84) * 85 / (PHOTO_FALL - .84);
  const near = (a: { x: number; y: number }) => Math.abs(a.x - x) < 144 && Math.abs(a.y - y) < 122;
  const occluded = near(w.player) || w.bullets.list.some(b => !b.dead && near(b));
  c.save();
  c.globalAlpha = clamp((PHOTO_FALL - age) / .42, 0, 1) * (occluded ? .28 : 1);
  c.translate(x, y);
  c.rotate(-side * (.13 + (1 - t) ** 2 * 1.75));
  const scale = .3 + .84 * (1 - (1 - t) ** 3);
  c.scale(scale, scale);
  for (let i = -2; i <= 0; i++) {
    c.save(); c.rotate(i * .14); c.translate(i * 7, i * 5);
    c.fillStyle = '#422618'; c.fillRect(-82, -57, 164, 123);
    c.fillStyle = i ? '#d2b575' : '#fff0c3'; c.fillRect(-79, -54, 158, 117);
    c.fillStyle = '#77979a'; c.fillRect(-72, -47, 144, 79);
    // 悬崖、日轮和断木。前景的断桥朝向与开场一致。
    c.fillStyle = '#ffe4a1'; c.beginPath(); c.arc(42, -25, 13, 0, TAU); c.fill();
    c.fillStyle = '#375556'; c.beginPath(); c.moveTo(-72, -18);
    c.lineTo(-58, -34); c.lineTo(-47, -29); c.lineTo(-28, -41);
    c.quadraticCurveTo(6, 6, 24, -17); c.lineTo(58, -5); c.lineTo(72, -22);
    c.lineTo(72, 23); c.lineTo(-72, 23); c.fill();
    c.fillStyle = '#9fb9ae'; c.fillRect(-72, 15, 144, 17);
    c.fillStyle = '#142725'; c.fillRect(-72, 8, 79, 24); c.fillRect(62, 8, 10, 24);
    c.fillRect(4, 9, 21, 5); c.fillRect(46, 8, 22, 5);
    c.fillRect(15, 4, 5, 28); c.fillRect(52, 4, 5, 28);
    c.fillStyle = '#f7c98d'; c.fillRect(-72, 8, 95, 2); c.fillRect(46, 8, 26, 2);
    if (!i) {
      for (const x of [-57, -31, -5]) {
        c.fillStyle = '#131d1c';
        c.beginPath(); c.moveTo(x - 7, 8); c.lineTo(x - 4, -8);
        c.lineTo(x + 4, -8); c.lineTo(x + 7, 8); c.fill();
        c.beginPath(); c.arc(x, -11, 5, 0, TAU); c.fill();
        c.lineWidth = 4; c.strokeStyle = '#131d1c';
        c.beginPath(); c.moveTo(x - 10, -7); c.lineTo(x, 0); c.lineTo(x + 10, -11);
        c.lineTo(x + 10, -24); c.stroke();
        c.fillStyle = '#c9a267'; c.beginPath(); c.moveTo(x - 8, -12);
        c.lineTo(x, -19); c.lineTo(x + 7, -12); c.fill();
        c.shadowColor = '#ffad38'; c.shadowBlur = 9;
        c.fillStyle = '#e76724'; c.fillRect(x + 4, -29, 12, 13);
        c.fillStyle = '#fff3b3'; c.fillRect(x + 6, -27, 8, 9);
        c.shadowBlur = 0;
      }
      c.fillStyle = '#922c1e'; c.font = 'bold 25px serif'; c.fillText('原片', 0, 48);
    }
    c.restore();
  }
  c.restore();
}

export function drawConvoy(c: Ctx, w: World, e: Enemy) {
  const d = e.data as ConvoyCue;
  if (d.axle) axle(c, w, d.axle);
  if (d.wreck && w.t - d.wreck.at < 1.06) {
    const { at, x, dir, cut } = d.wreck;
    // 折断的轮毂朝两侧抛出，撞击时一段接着一段脱落。
    for (const [i, start] of x.entries()) {
      const t = (w.t - at - i * (cut ? .075 : .16)) / .55;
      if (t < 0 || t > 1) continue;
      c.save();
      c.globalAlpha = 1 - t * t;
      c.translate(start - dir * 115 * t, 355 + 350 * t * t - 265 * t);
      c.rotate(dir * 7 * t);
      c.fillStyle = '#462510'; c.fillRect(-27, -6, 54, 12);
      c.fillStyle = '#ffbf61'; c.fillRect(-26, -4, 52, 4);
      c.beginPath(); c.arc(0, 0, 13, 0, TAU); c.fillStyle = '#ac581c'; c.fill();
      c.strokeStyle = '#ffc262'; c.lineWidth = 3; c.stroke();
      c.fillStyle = '#380e05'; c.fillRect(-5, -5, 10, 10);
      c.restore();
    }
    caption(c, 450, 237, cut ? '铜轴斩断' : '连撞！', true);
  }
  if (d.photo) photo(c, w, d.photo);
}

// 第三幕的雷线、援雷与封翼。操作区一律共用关卡坐标，外圈只演示落笔方向。
import { clamp, lerp, TAU } from '../core/math';
import type { Laser } from '../game/api';
import type { Enemy } from '../game/enemy';
import type { InkTrial } from '../game/ink-trial';
import type { World } from '../game/world';
import { FIN_WAVE, STORM } from '../stages/stage3_storm';
import { SIGN_ATTACK, SIGN_RADIUS, type SignVolley } from '../stages/stage3_seals';
import type { CloudWeb } from '../stages/stage3_web';
import { drawBolt } from './storm-volley';
import { drawSignOffer } from './kunpeng';
import { cueClock } from './style';

type Ctx = CanvasRenderingContext2D;
type Label = (x: number, y: number, text: string, color: string) => void;
type Arrow = (x: number, y: number, angle: number, color: string) => void;
const ice = '#76faff', gold = '#ffdc83', red = '#ff9072', jade = '#8cffbc';
const sealColors = [red, ice, '#f7acff'];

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

// 择印时在印下投出一次缩影。真正出招时红印已有两束光刃，青印、紫印分别标出
// 锁定的扇面和卷到两侧的花瓣。只在将要射出的方向上画，保留中间的安全空隙。
function pattern(c: Ctx, n: Enemy, w: World, aim: number, small: boolean) {
  const sign = n.data.sign, color = sealColors[sign];
  if (!small && sign === 0) return;
  const start = SIGN_RADIUS + 11, length = small ? 52 : 285;
  const pulse = (w.t * (small ? 1 : 1.42)) % 1;
  c.save();
  c.translate(n.x,n.y);
  c.lineCap = 'round';
  function ray(angle: number, dir = 0, edge = true) {
    c.save();
    c.rotate(angle);
    const d = start + length*pulse;
    const width = !sign ? 6 : small ? 2.6 : 1.4;
    if (dir) {
      // 花瓣匀速转弯，飞行半径随难度的弹速倍率一起变。只勾两侧边界，保留中间的视野。
      const radius = SIGN_ATTACK.speed*w.difficulty.speed/SIGN_ATTACK.turn;
      if (edge) {
        c.beginPath();
        c.arc(0,dir*radius,radius,dir*(start/radius-Math.PI/2),dir*((start+length)/radius-Math.PI/2),dir<0);
        outline(c,color,width);
      }
      c.translate(radius*Math.sin(d/radius),dir*radius*(1-Math.cos(d/radius)));
      c.rotate(dir*d/radius);
    } else {
      c.beginPath(); c.moveTo(start,0); c.lineTo(start+length,0);
      outline(c,color,width);
      c.translate(d,0);
    }
    c.beginPath();
    if (sign === 2) c.ellipse(0,0,13,6,-.38,0,TAU);
    else {
      c.moveTo(12,0); c.lineTo(-7,sign ? 5 : 9); c.lineTo(-3,0);
      c.lineTo(-7,sign ? -5 : -9); c.closePath();
    }
    c.lineWidth = 3; c.strokeStyle = '#301528'; c.stroke();
    c.fillStyle = color; c.fill();
    c.restore();
  }
  if (sign === 1) {
    const count = Math.round(SIGN_ATTACK.rays*w.difficulty.count);
    for (let i=0;i<count;i++) ray(aim+(i/(count-1)-.5)*SIGN_ATTACK.fan);
  } else for (const d of [-1,1]) {
    if (!sign) ray(Math.PI/2+d*SIGN_ATTACK.blades);
    else {
      const count = small ? 3 : Math.round(SIGN_ATTACK.petals*w.difficulty.count);
      for(let i=0;i<count;i++) {
        const angle = Math.PI/2+d*SIGN_ATTACK.petal+(i/(count-1)-.5)*SIGN_ATTACK.spread;
        ray(angle,d,small || i===0 || i===count-1);
      }
    }
  }
  c.restore();
}

// 一束与所取之印同色的墨痕，一头系着随行的友印，另一头飞向敌印或同色阵眼。
function echo(c: Ctx, ally: Enemy, n: Enemy, u: number) {
  const color = sealColors[ally.data.skySeal];
  const x = lerp(ally.x,n.x,u), y = lerp(ally.y,n.y,u);
  c.save();
  c.beginPath(); c.moveTo(ally.x,ally.y); c.lineTo(x,y);
  outline(c,color,4);
  c.translate(x,y); c.rotate(Math.PI/4);
  c.beginPath(); c.rect(-21,-21,42,42);
  c.fillStyle = '#191d31'; c.fill(); outline(c,color,6);
  c.fillStyle = '#fff9bd'; c.fillRect(-6,-6,12,12);
  c.restore();
}

function duel(c: Ctx, n: Enemy, w: World, label: Label) {
  const { ally, aim, at, duration, counterAt }: SignVolley = n.data.volley;
  const x = n.x + (n.x > 470 ? -225 : 225);
  if (ally && counterAt != null) {
    const u = clamp((w.t-counterAt)/SIGN_ATTACK.echo,0,1);
    echo(c,ally,n,u);
    arc(c,n.x,n.y,SIGN_RADIUS*(1-u)+20,gold);
    label(x,n.y,'友印反击',gold);
    return;
  }
  pattern(c,n,w,aim,false);
  const canStrike = ally && (w.brush.active || w.player.ink >= w.progression.brushMods.minInk);
  const color = sealColors[n.data.sign];
  const remaining = clamp(1-(w.t-at)/duration,0,1);
  const r = canStrike ? SIGN_RADIUS : 53;
  arc(c,n.x,n.y,r,color,remaining);
  if (canStrike) {
    const dx = r+7+12*remaining;
    c.beginPath(); c.moveTo(n.x-dx-19,n.y); c.lineTo(n.x-dx,n.y);
    c.moveTo(n.x+dx,n.y); c.lineTo(n.x+dx+19,n.y); outline(c,gold,5);
  }
  if (canStrike) {
    const prompt = w.input.device === 'touch' ? '划印反击' : w.input.device === 'gamepad' ? 'RT 横划反击' : 'C 横划反击';
    label(x,n.y,prompt,gold);
  } else label(x,n.y,n.data.sign === 1 ? '横移避开' : '穿过中缝',color);
}

// 与背景 streetHeight 的已点亮街区共用坐标。灯火从各自塔尖出发，在选中一侧合成援雷。
function drawAid(c: Ctx, e: Enemy, w: World, arrow: Arrow) {
  const { target, progress, origin } = e.data;
  if (!target || target.dead) return;
  const x = target.x, y = target.y + 58;
  const phase = Math.floor(w.t * 13);
  if (origin) {
    // 五街全亮的余雷从第一处落点传过去，金弧从喙下经过，保留中央靶点。
    const reach = clamp((e.x - origin.x) / (x - origin.x), 0, 1);
    c.save(); c.lineJoin = 'round';
    c.beginPath(); c.moveTo(origin.x, origin.y);
    for (let i = 1; i <= Math.ceil(reach * 24); i++) {
      const f = Math.min(i / 24, reach), arch = Math.sin(Math.PI * f);
      const px = lerp(origin.x, x, f) + 10 * arch * Math.cos(phase + i * 1.9);
      const py = lerp(origin.y, target.y, f) + arch * (240 + 20 * Math.sin(phase + i * 2.55));
      c.lineTo(px, py);
      if (i % 6 === 3) {
        const dx = (x - origin.x) * .05;
        c.lineTo(px + dx, py + 23); c.lineTo(px + dx * 2.3, py + 14);
        c.moveTo(px, py);
      }
    }
    outline(c, gold, 7);
    c.strokeStyle = '#fff9da'; c.lineWidth = 3; c.stroke();
    c.restore();
    return;
  }
  const city = w.r.bgParams[1], fall = city[2] * .28;
  const join = y + 118;
  c.save();
  for (let i = 0; i < w.rescued; i++) {
    const a = 90 + 180 * i, d = Math.abs(i - 2);
    const height = 468 - d * 18 - 149 * fall + 28 * city[3] + (3 + fall * 7) * Math.sin(1.3 * w.time + 2 * i);
    const b = 1200 - height - (4 - d) * 27 - 14;
    // 细线留在街巷上方，亮点沿线向上流动，避开脸部和翼心。
    const cy = b - 95;
    c.globalAlpha = .54;
    c.beginPath(); c.moveTo(a, b);
    c.quadraticCurveTo(a, cy, x, join);
    outline(c, gold, 2);
    c.globalAlpha = 1;
    c.beginPath();
    c.moveTo(a, b - 13); c.lineTo(a + 7, b); c.lineTo(a, b + 7); c.lineTo(a - 7, b); c.closePath();
    c.fillStyle = gold; c.fill();
    const t = (progress * 2.4 + .18 * i) % 1;
    const px = lerp(a, x, t * t), py = lerp(lerp(b, cy, t), lerp(cy, join, t), t);
    c.save(); c.translate(px, py);
    c.rotate(Math.atan2(lerp(cy - b, join - cy, t), (x - a) * t));
    c.beginPath(); c.moveTo(-31, 0); c.lineTo(0, -6); c.lineTo(8, 0); c.lineTo(0, 6); c.closePath();
    c.fill(); c.fillStyle = '#fff9da'; c.fillRect(-8, -2, 11, 4); c.restore();
  }
  c.beginPath();
  for (let i = 0; i <= 8; i++) {
    const offset = i === 0 || i === 8 ? 0 : Math.sin(phase + i * 9) * 11;
    c.lineTo(x + offset, lerp(join, y, i / 8));
  }
  outline(c, gold, 3 + 3 * progress);
  arc(c, x, target.y, 53, gold, progress);
  arrow(x, y, -TAU / 4, gold);
  c.restore();
}

// 眼甲外沿按余量收短。正对亮眼时两片金叶合尖；光柱压下来前再向两侧让开。
function drawGaze(c: Ctx, body: Enemy, w: World, arrow: Arrow) {
  for (const eye of body.shotWindows ?? []) {
    if (eye.dead) continue;
    const { x, y } = eye, open = eye.data.charging;
    c.save();
    if (!open) c.globalAlpha = .56;
    const aligned = eye.data.aimed;
    arc(c,x,y,38,open ? aligned ? gold : red : '#c9d9e4',eye.hpFrac);
    if (open) {
      const dodge = w.t >= eye.data.dodgeAt;
      const gap = dodge ? 78 : aligned ? 49 : 66;
      for (const side of [-1,1]) {
        const right = dodge ? side > 0 : side < 0;
        arrow(x+side*gap,y,right ? 0 : Math.PI,dodge ? ice : aligned ? gold : red);
      }
    }
    c.restore();
  }
}

function drawFinWave(c: Ctx, n: Enemy, w: World) {
  const { start, side, lead, angles } = n.data.wave;
  const t = clamp((w.t - start) / .9, 0, 1);
  const f = FIN_WAVE, r = f.speed / f.turn;
  c.save();
  c.translate(n.x, n.y);
  // 由同一条圆弧取样浪尖。让出鳍下的引雷通道，只勾出半截去势。
  c.scale(-side, 1);
  arc(c, 0, 0, 84, gold, 1 - t);
  for (const [i, a] of angles.entries()) {
    const x = Math.cos(a) * r, y = Math.sin(a) * r;
    const b = a + (100 + (i === lead ? 490 : 266) * t) / r;
    c.globalAlpha = i === lead ? 1 : .75;
    c.beginPath();
    c.arc(x, -y, r, Math.PI - a - 90 / r, Math.PI - b, true);
    outline(c, i === lead ? '#fff8ed' : ice, i === lead ? 5 : 3.5);
    const u = x - Math.cos(b) * r, v = Math.sin(b) * r - y;
    c.beginPath();
    c.ellipse(u, v, 13, 6, Math.PI / 2 - b, 0, TAU);
    outline(c, '#ebffff', 3);
  }
  c.restore();
}

function drawHammerFork(c: Ctx, hammer: Enemy, w: World, arrow: Arrow) {
  const { x, y, rays, start, warn, aim } = hammer.data.fork;
  const t = clamp((w.t - start) / warn, 0, 1);
  const color = t > .76 ? '#ffe3ff' : '#ef98ff';
  c.save();
  c.translate(x, y);
  for (const angle of rays) {
    c.save();
    c.rotate(angle);
    const center = angle === aim;
    const ray = center ? '#ffb2e6' : color;
    c.globalAlpha = center ? 1 : .72 + .24 * t;
    c.setLineDash(center ? [21, 13] : [15, 16]);
    c.lineDashOffset = -68 * t;
    c.beginPath(); c.moveTo(55, 0); c.lineTo(1200, 0);
    outline(c, ray, center ? 5 : 3);
    c.setLineDash([]);
    arrow(80 + 158 * t, 0, 0, ray);
    if (center) arrow(112 + 158 * t, 0, 0, ray);
    c.restore();
  }
  arc(c, 0, 0, 52, color, 1 - t);
  c.restore();
}

function drawDrum(c: Ctx, drum: Enemy, w: World) {
  const { start, warn, sides } = drum.data.beat;
  const t = clamp((w.t - start) / warn, 0, 1);
  for (const { x, y, aim, spread } of sides) {
    const a = aim - spread / 2, b = aim + spread / 2;
    c.beginPath();
    c.moveTo(x, y); c.arc(x, y, 138, a, b); c.closePath();
    c.fillStyle = '#f354bb30'; c.fill();
    c.beginPath();
    c.arc(x, y, 138 - 122 * t, a, b);
    outline(c, t > .72 ? '#fff1d2' : '#ffa2ff', 4);
    arc(c, x, y, 11, '#ffa2ff');
  }
}

function drawSalvo(c: Ctx, body: Enemy, arrow: Arrow) {
  const { beams, elapsed, charge } = body.data.salvo;
  const progress = elapsed / charge;
  c.save();
  for (const beam of beams as Laser[]) {
    if (beam.dead) continue;
    const { x, y } = beam;
    c.fillStyle = '#d2352c38';
    c.fillRect(x - 9, y, 18, 1200 - y);
    arc(c, x, y, 16, red, progress);
    for (let k = 0; k < 2; k++) {
      arrow(x, y + 52 + k * 420 + (progress * 750) % 420, TAU / 4, red);
    }
  }
  c.restore();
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
  if (e.data.linkTo != null) {
    if (!armed) {
      const near = Math.abs(w.player.x - e.x) < 94 && Math.abs(w.player.y - (e.y - 90)) < 90;
      cueClock(c, e.x, near ? e.y + 90 : e.y - 90, remaining, ice);
    } else if (safe) {
      c.beginPath(); c.moveTo(e.x - 19, e.y - 88); c.lineTo(e.x - 5, e.y - 74); c.lineTo(e.x + 22, e.y - 103);
      outline(c, jade, 7);
    }
  } else if (armed) {
    const x = lines.length === 2 ? 450 : e.x;
    label(x, e.y - 116, safe ? '已避开 · 等雷落' : '横移出红线', safe ? jade : red);
  } else if (storm !== 'fork') {
    const hint = storm === 'relay' ? (step === 1 ? '先引左雷' : '再接右雷') : '飞入青线';
    label(e.x, e.y - 116, hint + clock(remaining), ice);
  }
  // 以机心判断穿线；机翼仍在红区时也能看到安全反馈。
  arc(c, w.player.x, w.player.y, 6, armed ? (safe ? jade : red) : '#fffbe4');
}

function drawArrayEye(c: Ctx, eye: Enemy, w: World, label: Label, arrow: Arrow) {
  const { x, y } = eye;
  const radius = eye.data.openRadius ?? 0;
  const shot = eye.data.wingAim;
  if (shot) {
    const t = Math.min(1, (w.t - shot.start) / shot.warn);
    c.save();
    c.translate(shot.x, shot.y); c.rotate(shot.aim);
    c.globalAlpha = .54 + .46 * t;
    arc(c, 0, 0, 44 - 26 * t, gold);
    c.setLineDash([15, 16]); c.lineDashOffset = -t * 93;
    c.beginPath(); c.moveTo(48, 0); c.lineTo(1330, 0);
    outline(c, '#ff7852', 3);
    c.restore();
  }
  if (eye.invulnerable) {
    // 金圈的位置与机心判定一致。只强调朝向战机的一段，箭头始终指向圈内。
    const dx = w.player.x - x, dy = w.player.y - y;
    const a = Math.atan2(dy, dx);
    c.save();
    c.globalAlpha = .58;
    c.setLineDash([17, 12]);
    arc(c, x, y, radius, gold);
    c.restore();
    c.beginPath();
    c.arc(x, y, radius, a - .22, a + .22);
    outline(c, gold, 5);
    // 机头快到金线时，箭头让开战机的位置。
    const r = Math.min(radius - 34, Math.hypot(dx, dy) - 82) - 12 * Math.sin(w.real * 5);
    for (const d of [r, r - 32]) arrow(x + d * Math.cos(a), y + d * Math.sin(a), a + Math.PI, gold);
    arc(c, w.player.x, w.player.y, 6, '#fffbe4');
    // 锁扣放在弹道上方，留出挡弹火花的位置。大圈金线是唯一需要飞过的边界。
    arc(c, x, y, 55, '#fffbe4');
    c.beginPath(); c.arc(x, y - 66, 11, Math.PI, TAU);
    outline(c, gold, 5);
    c.beginPath(); c.roundRect(x - 17, y - 64, 34, 24, 5);
    c.fillStyle = '#473222'; c.fill(); outline(c, gold, 4);
    c.beginPath(); c.moveTo(x, y - 55); c.lineTo(x, y - 49);
    c.strokeStyle = gold; c.lineWidth = 5; c.stroke();
    if (eye.data.inRing || w.brush.active || eye.data.recovery) {
      label(x, y + 123, w.brush.active ? '圈住阵眼' : eye.data.inRing ? '挪一步开锁' : '靠近或画圈开锁', gold);
    } else if (eye.data.windGap) {
      label(x, y + 123, '断翼后金圈扩大', gold);
    }
    return;
  }

  // 友印直接开启。普通印的锁环裂开，留下随实际受伤量缩短的青色血环。
  const age = w.t - eye.data.openedAt;
  if (eye.data.allyLink && age < 1.15) {
    if (age < SIGN_ATTACK.echo) echo(c,eye.data.allyLink,eye,age/SIGN_ATTACK.echo);
    label(x, y + 123, '友印开锁', jade);
  }
  if (radius && eye.data.openHint && age < .45) {
    const t = age / .45;
    c.save();
    c.globalAlpha = 1 - t;
    for (let i = 0; i < 4; i++) {
      const a = i * TAU / 4 + .2 * t;
      c.beginPath(); c.arc(x, y, 55 + t * 86, a, a + 1.25);
      outline(c, gold, 4);
    }
    c.restore();
  }
  arc(c, x, y, 55, jade, eye.hpFrac);
  const dx = 68 + 5 * Math.cos(w.real * 5);
  arrow(x - dx, y, 0, jade);
  arrow(x + dx, y, Math.PI, jade);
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
  if (e.data.bodyPhase === 'revoke') {
    if (e.parent?.data.offer) {
      for (const n of e.parent.children) if (n.data.bodyPhase === 'revoke' && e.parent.data.offer.focus !== n) {
        pattern(c,n,w,Math.PI/2,true);
      }
    }
    drawSignOffer(c, e, w);
  } else if (e.data.cue === 'sealDuel') {
    duel(c,e,w,label);
  } else if (e.data.cue === 'bolt') {
    drawBolt(c, e, w, label);
  } else if (e.data.cue === 'cloudWeb') {
    drawCloudWeb(c, e, w, label, arrow);
  } else if (e.data.cue === 'arrayEye') {
    drawArrayEye(c, e, w, label, arrow);
  } else if (e.data.cue === 'whaleGaze') {
    drawGaze(c, e, w, arrow);
  } else if (e.data.cue === 'finWave') {
    drawFinWave(c, e, w);
  } else if (e.data.cue === 'hammerFork') {
    drawHammerFork(c, e, w, arrow);
  } else if (e.data.cue === 'drumBeat') {
    drawDrum(c, e, w);
  } else if (e.data.cue === 'stormAid' || e.data.cue === 'wingSalvo') {
    const aid = e.data.cue === 'stormAid' ? e : w.enemies.find(n => !n.dead && n.data.cue === 'stormAid');
    if (aid) drawAid(c, aid, w, arrow);
    if (e.data.salvo) drawSalvo(c, e, arrow);
  } else if ((e.data.storm === 'link' || e.data.storm === 'seal') && e.data.weakWeapon !== 'red') {
    drawLink(c, e, w, label, arrow);
  } else if (e.data.cue === 'lightning') {
    drawLanes(c, e, w, label, arrow);
  }
  // 提示覆盖目标附近的敌弹时，为弹体留出空隙。
  c.globalCompositeOperation = 'destination-out';
  c.fillStyle = '#000';
  c.beginPath();
  if (e.data.cue === 'stormAid' || e.data.cue === 'wingSalvo' || e.data.cue === 'drumBeat' ||
      e.data.cue === 'finWave' || e.data.cue === 'hammerFork' || e.data.cue === 'whaleGaze' ||
    e.data.cue === 'sealDuel' || e.data.bodyPhase === 'revoke' || (e.data.cue === 'arrayEye' && !e.invulnerable)) {
    c.arc(w.player.x, w.player.y, 42, 0, TAU);
  }
  for (const b of w.bullets.list) if (!b.dead) {
    c.moveTo(b.x + b.size + 6, b.y);
    c.arc(b.x, b.y, b.size + 6, 0, TAU);
  }
  c.fill();
  c.restore();
}

// 金缚从玩家实际闭环上最靠近两翼的笔触长出，拉紧后收束到翼根。
export function drawWingSeal(c: Ctx, s: InkTrial, pts: readonly number[]) {
  const wings: Enemy[] = s.target?.data.wings;
  if (!wings?.length || pts.length < 6) return;
  const t = s.resolved, reach = clamp(t / .31, 0, 1), wind = clamp((t - .29) / .58, 0, 1);
  c.save();
  c.globalAlpha = clamp((1.35 - t) * 5, 0, 1);
  c.beginPath();
  for (let j = 0; j < pts.length; j += 2) c.lineTo(pts[j], pts[j + 1]);
  outline(c, gold, 6);
  for (const wing of wings) {
    const x = wing.x, y = wing.y, side = x < s.x ? -1 : 1;
    let distance = Infinity, start = 0;
    for (let j = 0; j < pts.length; j += 2) {
      const d = (x - pts[j]) ** 2 + (y - pts[j + 1]) ** 2;
      if (d < distance) { distance = d; start = j; }
    }
    c.beginPath(); c.moveTo(pts[start], pts[start + 1]);
    for (let j = 1; j <= 24; j++) {
      const u = j / 24 * reach;
      const curl = Math.sin(Math.PI * u) * (1 - wind) * 48;
      c.lineTo(lerp(pts[start], x, u) + side * curl, lerp(pts[start + 1], y, u) + curl);
    }
    outline(c, gold, 6);
    if (wind <= 0) continue;
    for (const d of [-1, 1]) {
      c.beginPath();
      c.ellipse(x + 11*d, y + side*8*d, 115 - 39 * wind, 57 - 35 * wind, -side * .93 + d * .18, 0, wind * TAU);
      outline(c, d < 0 ? gold : '#fff4bf', 5);
    }
  }
  c.restore();
}

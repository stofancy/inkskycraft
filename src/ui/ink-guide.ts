// 演出层直接用战场坐标，示范、玩家笔迹和实际判定点始终对齐。
import { drawRescueBridge } from '../art/rescue-bridge';
import { drawInkLock } from '../art/ink-lock';
import { clamp, TAU } from '../core/math';
import { BANKS, DECK, type InkTrial } from '../game/ink-trial';
import type { Enemy } from '../game/enemy';
import type { World } from '../game/world';

type Ctx = CanvasRenderingContext2D;
const gold = '#ffdb80', white = '#fff4d2', ink = '#132920', jade = '#87ffe1';
const success = { cut: '铜锁已断', seal: '紫弹化金', bridge: '桥已接通', boss: '封印落定' };

function circle(c: Ctx, x: number, y: number, r: number, color: string, width = 0) {
  c.beginPath();
  c.arc(x, y, r, 0, TAU);
  if (width) {
    c.strokeStyle = color; c.lineWidth = width; c.stroke();
  } else {
    c.fillStyle = color; c.fill();
  }
}

function text(c: Ctx, label: string, x: number, y: number, size: number, color: string, bold = false) {
  c.font = (bold ? 'bold ' : '') + size + 'px InkskyFangsong, serif';
  c.fillStyle = color;
  c.fillText(label, x, y);
}

// 一笔横墨托住题签，两端留飞白。
function wash(c: Ctx, y: number, h: number, w: number) {
  const shade = c.createLinearGradient(450 - w / 2, 0, 450 + w / 2, 0);
  shade.addColorStop(0, '#11292300');
  shade.addColorStop(.12, '#112923ef');
  shade.addColorStop(.5, '#122123fa');
  shade.addColorStop(.88, '#132a23ed');
  shade.addColorStop(1, '#132a2300');
  c.fillStyle = shade;
  c.fillRect(450 - w / 2, y - h / 2, w, h);
  for (const d of [1, -1]) {
    for (let i = 0; i < 7; i++) {
      c.globalAlpha = .85 - i * .11;
      c.fillRect(450 - w / 2 + Math.sin(i) * 37, y + d * (h / 2 + i * 1.6), w - i * 13, d * 1.2);
    }
  }
  c.globalAlpha = 1;
}

function heading(c: Ctx, s: InkTrial, w: World) {
  const done = s.resolved >= 0, arrived = s.crossing >= 1;
  const title = !done ? s.title : arrived ? '三人平安上岸' :
    s.kind === 'bridge' && s.construction < 1 ? '墨迹成桥' : success[s.kind];
  const y = s.target ? (w.r.playCss.w > innerWidth * .8 ? 790 : 90) : 255;
  wash(c, y, 137, 820);
  const glyph = s.kind === 'cut' ? '斩' : s.kind === 'bridge' ? '渡' : '封';
  const x = 450 - title.length * 23 - 35;
  c.save();
  c.translate(x, y - 26); c.rotate(-.09);
  c.fillStyle = '#c13b26'; c.fillRect(-26, -26, 52, 52);
  c.strokeStyle = '#ffd89b'; c.lineWidth = 1.5; c.strokeRect(-23, -23, 46, 46);
  text(c, glyph, 0, 1, 38, white, true);
  c.restore();
  text(c, title, 483, y - 25, 45, gold, true);
  let line = s.instruction;
  if (done) {
    if (s.assisted) line = '老盾代笔 · ' + (arrived ? '大家都回来了' : '这次我来，你看着桥工');
    else if (arrived) line = '桥工送来补给  ·  泼墨 ' + w.player.bombs + ' / 7';
    else if (s.kind === 'bridge') line = s.construction < 1 ? '木板沿着你的笔迹铺开' : '桥工正在过桥';
    else line = s.kind === 'cut' ? '锁链松了，前面就是断桥' :
      s.kind === 'seal' ? '弹群散了，还得把断桥接上' : '核心归位';
  }
  text(c, line, 450, y + 35, 30, white);
  if (done) return;

  const held = w.brush.active, pad = w.input.device === 'gamepad';
  const error = s.errorUntil > s.elapsed;
  const controls = pad ? '按住 RT 移动摇杆，画完松开' : '按住鼠标拖画   或   按住 C 移动，画完松开';
  const feedback = held || error ? s.hint : controls;
  const low = s.target || s.kind === 'cut' ? 962 : 937;
  wash(c, low, 62, 812);
  text(c, feedback, 450, low + 1, held || error ? 32 : 28,
    held && s.ready ? jade : error ? '#ffb498' : white, true);
  if (!held && s.canAssist) {
    wash(c, low + 68, 40, 540);
    text(c, (pad ? '按 B' : '按 X') + ' 请老盾代笔 · 无奖励', 450, low + 68, 23, gold);
  }
}

function lantern(c: Ctx, x: number, y: number, lit: boolean, t: number) {
  const color = lit ? jade : gold;
  c.save();
  c.translate(x, y);
  c.shadowBlur = 14; c.shadowColor = color;
  circle(c, 0, 0, 31, lit ? '#116855' : '#902919');
  c.shadowBlur = 0;
  circle(c, 0, 0, 31, color, 4);
  circle(c, 0, 0, 41 + Math.sin(t * 5) * 5, color, 2.5);
  c.beginPath();
  c.moveTo(0, -22); c.quadraticCurveTo(-3, -7, -20, 1);
  c.quadraticCurveTo(-3, 6, 0, 22); c.quadraticCurveTo(4, 6, 20, 1);
  c.quadraticCurveTo(4, -6, 0, -22); c.fillStyle = color; c.fill();
  c.restore();
}

function demonstration(c: Ctx, s: InkTrial, active: boolean) {
  const bridge = s.kind === 'bridge', cut = s.kind === 'cut';
  const t = s.elapsed, u = Math.min(1, (t % 2.55) / 2);
  const at = (k: number) => {
    if (bridge) return [BANKS[0] + 430 * k, DECK - 36 * Math.sin(Math.PI * k)];
    if (cut) return [270 + 360 * k, 830 - 360 * k];
    const a = (k + .25) * TAU;
    return [s.x + 135 * Math.cos(a), s.y + 135 * Math.sin(a)];
  };
  c.save();
  c.globalAlpha = active ? .38 : .92;
  c.beginPath();
  for (let i = 0; i <= 80; i++) {
    const [x, y] = at(i / 80);
    c.lineTo(x, y);
  }
  c.setLineDash([13, 14]);
  c.strokeStyle = '#132723dd'; c.lineWidth = 8; c.stroke();
  c.strokeStyle = white; c.lineWidth = 4; c.stroke();
  c.setLineDash([]);
  if (!active) {
    const [x, y] = at(u), [dx, dy] = at(u + .01);
    c.translate(x, y); c.rotate(Math.atan2(dy - y, dx - x));
    c.beginPath();
    c.moveTo(-23, -16); c.lineTo(1, 0); c.lineTo(-23, 16);
    c.strokeStyle = ink; c.lineWidth = 14; c.stroke();
    c.strokeStyle = gold; c.lineWidth = 8; c.stroke();
  }
  c.restore();
  if (bridge) {
    BANKS.forEach((x, i) => lantern(c, x, DECK, active && (s.ready || s.bank === i), t));
  } else if (!cut) {
    if (s.kind === 'seal') {
      circle(c, s.x, s.y, 32, '#8c2786a3');
      circle(c, s.x, s.y, 23, '#ffd3fa', 3);
      circle(c, s.x, s.y, 12, '#fff1ee');
    }
    circle(c, s.x, s.y, 51 + 5 * Math.cos(t * 5), '#ffe598cf', 3);
  }
}

function cursor(c: Ctx, w: World, s: InkTrial) {
  const { pts, active } = w.brush;
  const color = active && s.ready ? jade : gold;
  if (active) {
    c.beginPath();
    for (let i = 0; i < pts.length; i += 2) c.lineTo(pts[i], pts[i + 1]);
    c.lineWidth = 20; c.strokeStyle = s.ready ? '#114839ee' : '#971e11ea'; c.stroke();
    c.lineWidth = 6; c.strokeStyle = color; c.stroke();
    if (s.kind === 'boss' || s.kind === 'seal') circle(c, pts[0], pts[1], 24, white, 4);
  }
  const x = active ? pts[pts.length - 2] : w.player.x;
  const y = active ? pts[pts.length - 1] : w.player.y;
  circle(c, x, y, 12, ink);
  circle(c, x, y, 9, color, 4);
  circle(c, x, y, 3, white);
}

// 实战提示贴在缆绳和雷柱上，只占用目标附近的空间，战机和敌弹保持可见。
function fieldCue(c: Ctx, e: Enemy, w: World) {
  const label = (x: number, y: number, message: string, color: string) => {
    c.save();
    c.translate(x - 450, 0);
    wash(c, y, 46, 292);
    text(c, message, 450, y, 27, color, true);
    c.restore();
  };
  const arrow = (x: number, y: number, angle: number, color: string) => {
    c.save(); c.translate(x, y); c.rotate(angle);
    c.beginPath(); c.moveTo(-15, -11); c.lineTo(0, 0); c.lineTo(-15, 11);
    c.strokeStyle = ink; c.lineWidth = 10; c.stroke();
    c.strokeStyle = color; c.lineWidth = 5; c.stroke();
    c.restore();
  };
  if (e.data.cue === 'rope') {
    const ready = e.data.weakWeapon === 'blue';
    const other = e.data.boatX, dir = Math.sign(other - e.x), x = (e.x + other) / 2;
    const y = e.y, color = ready ? jade : '#e19fff';
    c.beginPath(); c.moveTo(e.x + dir * 25, y); c.lineTo(other - dir * 70, y);
    c.lineWidth = 11; c.strokeStyle = '#371c49'; c.stroke();
    c.lineWidth = 6; c.strokeStyle = color; c.stroke();
    c.save(); c.setLineDash([6, 11]); c.lineDashOffset = -w.real * 20;
    c.lineWidth = 3; c.strokeStyle = white; c.stroke(); c.restore();
    if (!ready) {
      const y0 = y - 66 + (w.real % 1.5) * 88;
      arrow(x, y0, Math.PI / 2, gold);
    }
    label(x, y - 120, ready ? '松手放船' : '划断紫缆', ready ? jade : white);
  } else {
    const armed = e.data.weakWeapon === 'red', color = armed ? '#ff7957' : '#6bf9ff';
    c.fillStyle = armed ? '#d7231844' : '#1ca4bb22';
    c.fillRect(e.x - 18, 0, 36, 1200);
    c.fillStyle = armed ? '#a81813ad' : '#014e6eb8';
    for (const d of [-1,1]) c.fillRect(e.x + d * 18 - 1, 0, 2, 1200);
    const safe = Math.abs(w.player.x - e.x) > 55;
    if (!armed || !safe) {
      for (const d of [-1,1]) {
        const shift = w.real % .8 * 65;
        arrow(e.x + d * (armed ? 50 + shift : 106 - shift), 810,
          (armed ? d : -d) > 0 ? 0 : Math.PI, color);
      }
    }
    label(e.x, e.y - 108, !armed ? '飞入青线' : safe ? '等雷落下' : '横移避雷', color);
  }
}

// 红线指向火球落点，铺桥后的引导留出机体和弹道。
function drawRaid(c: Ctx, w: World) {
  const raid = w.bridge!, s = raid.plan, e = raid.beast, a = raid.attack;
  // 竖屏上沿留给对话和战况，战机飞到下沿时让开。
  const compact = w.r.playCss.w > innerWidth * .8;
  const y = compact && w.player.y < 1070 ? 1150 : 52;
  c.save();
  if (!e.dead && !raid.ending) {
    wash(c, y, 50, 600);
    text(c, '吞桥兽', 292, y, 31, gold, true);
    c.fillStyle = '#513934';
    c.fillRect(370, y - 5, 280, 10);
    c.fillStyle = '#ff8861';
    c.fillRect(370, y - 5, 280 * e.hpFrac, 10);
  }
  if (a) {
    const ball = a.track && w.bullets.list.find(b => !b.dead && b.update === a.track);
    const x0 = ball ? ball.x : a.source.x, y0 = ball ? ball.y : a.source.y + 86;
    const k = clamp(a.elapsed / (a.windup + a.flight), 0, 1);
    c.save();
    c.beginPath();
    c.moveTo(x0, y0); c.lineTo(a.x, a.y);
    c.setLineDash([17, 13]); c.lineDashOffset = -raid.time * 80;
    c.lineWidth = 10; c.strokeStyle = '#521718be'; c.stroke();
    c.lineWidth = 5; c.strokeStyle = '#ff7645'; c.stroke();
    c.setLineDash([]);
    if (ball) circle(c, x0, y0, 34, white, 3);
    circle(c, a.x, a.y, 53 - k * 22, '#61190e', 8);
    circle(c, a.x, a.y, 53 - k * 22, '#ff7246', 4);
    c.beginPath();
    c.arc(a.x, a.y, 29, -TAU / 4, TAU * (k - .25));
    c.lineWidth = 5; c.strokeStyle = '#ffdfad'; c.stroke();
    // 横向飞白提示落笔方向，画笔接手后让出视线。
    if (!w.brush.active && !ball && raid.time < 9) {
      const x = (x0 + a.x) / 2, y = (y0 + a.y) / 2;
      c.translate(x, y);
      c.beginPath(); c.moveTo(-92, 0); c.lineTo(92, 0);
      c.moveTo(67, -16); c.lineTo(92, 0); c.lineTo(67, 16);
      c.strokeStyle = '#122f2b'; c.lineWidth = 13; c.stroke();
      c.strokeStyle = jade; c.lineWidth = 6; c.stroke();
    }
    c.restore();
  }
  const built = s.resolved >= 0, active = w.brush.active;
  if (!built && !raid.ending) demonstration(c, s, active);
  const guide = w.input.device === 'gamepad' ? '按住 RT 移动' : '鼠标拖画或按住 C 移动';
  let hint = '';
  if (raid.ending) hint = w.rescued ? w.rescued + ' 人上岸 · 将回援铜雀战' : '桥工退守左岸';
  else if (!built && ((active && s.bank >= 0) || s.errorUntil > raid.time)) hint = s.hint;
  else if (a) hint = '横划红线留墨墙，挡住火球';
  else if (!built) hint = guide + '，一笔连两灯';
  else if (raid.construction < 1) hint = '木板正在沿笔迹铺开';
  else if (s.resolved < 2.5) hint = '桥通了！护送桥工到右岸';
  else if (!e.dead) hint = '画圈收弹，反打吞桥兽';
  if (hint) {
    const h = Math.abs(w.player.y - 866) < 90 ? 1050 : 866;
    wash(c, h, 53, Math.min(880, hint.length * 34 + 168));
    text(c, hint, 450, h, 32, a ? white : gold, true);
    // 提示层在战场之上，始终露出穿过题签的敌弹。
    c.globalCompositeOperation = 'destination-out';
    for (const b of w.bullets.list) {
      if (!b.dead && Math.abs(b.y - h) < 45 + b.size) circle(c, b.x, b.y, b.size + 8, '#000');
    }
  }
  c.restore();
}

export class InkGuide {
  private ctx?: Ctx;

  render(w: World, playing: boolean) {
    const s = w.trial;
    const cue = playing && !s && w.stageIndex > 1 ? w.enemies.find(e => !e.dead && e.data.cue) : undefined;
    if (!playing || (!s && !cue && !w.bridge)) {
      if (this.ctx) this.ctx.canvas.hidden = true;
      return;
    }
    if (!this.ctx) {
      const layer = document.createElement('canvas');
      layer.id = 'ink-guide';
      layer.style.cssText = 'position:fixed;pointer-events:none';
      w.r.canvas.after(layer);
      this.ctx = layer.getContext('2d')!;
    }
    const c = this.ctx, layer = c.canvas, rect = w.r.playCss;
    layer.hidden = false;
    const scale = clamp(rect.h * devicePixelRatio / 1200, 1, 2);
    if (layer.height !== Math.round(1200 * scale)) {
      layer.width = Math.round(900 * scale);
      layer.height = Math.round(1200 * scale);
      c.setTransform(layer.width / 900, 0, 0, layer.height / 1200, 0, 0);
    }
    Object.assign(layer.style, { left: rect.x+'px', top: rect.y+'px', width: rect.w+'px', height: rect.h+'px' });
    c.clearRect(0, 0, 900, 1200);
    c.textBaseline = 'middle'; c.textAlign = 'center'; c.lineCap = c.lineJoin = 'round';
    if (w.bridge) return drawRaid(c, w);
    if (!s) return fieldCue(c, cue!, w);
    c.fillStyle = s.target ? '#09171344' : '#fae6b51a';
    c.fillRect(0, 0, 900, 1200);
    if (s.kind === 'bridge') drawRescueBridge(c, w.real, s.construction, s.crossing, s.stroke, s.reverse);
    if (s.kind === 'seal') drawRescueBridge(c, w.real, 0, 0, []);
    if (s.kind === 'cut') drawInkLock(c, s.elapsed, s.resolved);
    if (s.resolved < 0) {
      demonstration(c, s, w.brush.active);
    }
    heading(c, s, w);
    if (s.resolved < 0) cursor(c, w, s);
  }
}

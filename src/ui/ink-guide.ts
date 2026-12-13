// 演出层直接用战场坐标，示范、玩家笔迹和实际判定点始终对齐。
import { deckHeight, drawBridgeAnchor, drawRescueBridge, porterX } from '../art/rescue-bridge';
import { hitMark } from './impact-map';
import { NearShots } from './near-shots';
import { drawCommandSeal, drawNineGuide } from '../art/nine-guide';
import { drawRaceHud } from './lantern-race';
import { drawConvoy } from '../art/convoy';
import { drawPaperBattle } from '../art/paper-battle';
import { drawStoneChoice } from '../art/mountain-stone';
import { drawFirstArt, firstArtLesson } from '../art/first-art';
import { drawDivePost, drawFeatherRain, drawSwordSweep } from '../art/sword-sweep';
import { drawCommand } from '../art/command';
import { drawRiverEncounter } from '../art/river-boss';
import { drawInkLock } from '../art/ink-lock';
import { drawFinale } from '../art/finale';
import { drawStormCue, drawWingSeal } from '../art/storm';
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

// 求助和反制都只认新按键，按住上一段的按键不会自动触发。
function callForHelp(w: World) {
  const touch = w.input.device === 'touch';
  const press = w.input.down('bomb') ? (touch ? '松开再点' : '松开再按') : (touch ? '点' : '按');
  return press + (touch ? '「请老盾」' : w.input.device === 'gamepad' ? ' B 请老盾' : ' X 请老盾');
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

function replyLine(c: Ctx, w: World, lane: readonly [number,number,number], ready: boolean, active: boolean) {
  const [x,end,y]=lane;
  c.save();
  c.globalAlpha=active ? .48 : ready ? 1 : .6;
  c.beginPath();
  c.moveTo(x,y); c.lineTo(end,y);
  c.strokeStyle='#122320be'; c.lineWidth=10; c.stroke();
  c.setLineDash([14,11]);
  c.strokeStyle=ready?jade:gold; c.lineWidth=4; c.stroke();
  c.setLineDash([]);
  c.beginPath(); c.moveTo(end-19,y-15); c.lineTo(end,y); c.lineTo(end-19,y+15);
  c.stroke();
  circle(c,x,y,13,ink);
  circle(c,x,y,11,ready?jade:gold,4);
  if (ready && !active && !w.brush.reducedMotion) {
    const t=Math.min(1,(w.real%1.25)*1.25);
    circle(c,x+(end-x)*t,y,6,white);
  }
  c.restore();
}

// 练习线只示范第一轮的落笔位置，实弹、墨墙和擦弹均走主线判定。
function replyCue(c: Ctx, w: World) {
  const d=w.reply!, p=w.player, device=w.input.device;
  const touch=device==='touch', pad=device==='gamepad';
  const compact=w.r.playCss.w>innerWidth*.8;
  const top=compact ? 138 : 78;
  let headline=d.lesson.aim;
  let tip='';
  const lane=d.line;
  if (d.passed) {
    wash(c,top,69,605);
    text(c,d.lesson.won,450,top,36,jade,true);
    return;
  }
  if (lane) {
    const y=lane[2];
    let live=false, waiting=false;
    for(const b of w.bullets.list) {
      if(b.dead || b.counter?.kind!==d.id || b.y>y+25) continue;
      if (b.warning) waiting=true;
      else live=true;
    }
    const active=w.brush.active;
    const ready=live || active;
    if (d.id==='coil') {
      if (d.best) headline='同轮拦住 '+d.best+' / 3';
      else if (waiting && !live) headline='空心先等，飞出再接';
    }
    tip=active ? '横画到箭头，松手留墨墙'
      : touch ? '沿虚线横划，松手留墨墙'
      : pad ? '按住 RT 向右推，画完松开'
      : '鼠标横拖，或按住 C 向右画';
    replyLine(c,w,lane,ready,active);
  } else if (d.primed) {
    headline='三羽已齐';
    tip=(p.focus ? '松开，再按' : '点一下')+(touch?'集中':pad?' LT':' Shift')+' 回击';
  } else {
    const x=476, y=617;
    const near=Math.abs(p.y-y)<58, beside=Math.abs(p.x-450)>15 && Math.abs(p.x-450)<38;
    headline='迎上金星，从旁擦过';
    tip=near ? beside ? '稳住，等金星擦过' : '向右轻挪，机心对准青圈'
      : p.y>y ? '先沿中线往前飞，到青圈旁边' : '稍往后退，靠近青圈';
    c.save();
    c.strokeStyle='#14221edd'; c.lineWidth=9;
    c.beginPath(); c.moveTo(450,926); c.lineTo(450,685);
    c.quadraticCurveTo(450,650,x,y+21); c.stroke();
    c.setLineDash([13,15]); c.lineWidth=3; c.strokeStyle=gold; c.stroke();
    c.setLineDash([]);
    circle(c,x,y,15,ink,8); circle(c,x,y,15,jade,4);
    c.restore();
  }
  wash(c,top,101,700);
  text(c,headline,450,top-20,34,gold,true);
  text(c,tip,450,top+22,29,white,true);
}

function heading(c: Ctx, s: InkTrial, w: World) {
  const done = s.resolved >= 0, arrived = s.crossing >= 1;
  const final = s.target?.data.bodyPhase === 'final';
  const title = !done ? s.title : s.finale === 'wings' ? '双翼重连' : s.finale === 'names' ? '封条已破' :
    final ? '双翼缚定' : arrived ? '三人平安上岸' :
    s.kind === 'bridge' && s.construction < 1 ? '墨迹成桥' : success[s.kind];
  const compact = w.r.playCss.w > innerWidth * .8;
  const y = s.target ? (compact ? (final ? 952 : 790) : 90) : 255;
  wash(c, y, 137, 820);
  const glyph = s.finale === 'wings' ? '接' : s.finale === 'names' ? '还' :
    s.kind === 'cut' ? '斩' : s.kind === 'bridge' ? '渡' : '封';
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
    if (s.finale === 'wings') line = '晨光回到了铜雀胸口';
    else if (s.finale === 'names') line = '船家和师父都能回家了';
    else if (final) line = w.rescued ? '天城停坠 · 下城亮起 ' + w.rescued + ' 条街的灯火' : '天城停住了，云海重见天光';
    else if (s.assisted) line = '老盾代笔 · ' + (arrived ? '大家都回来了' : '这次我来，你看着桥工');
    else if (arrived) line = '桥工送来补给  ·  泼墨 ' + w.player.bombs + ' / 7';
    else if (s.kind === 'bridge') line = s.construction < 1 ? '木板沿着你的笔迹铺开' : '桥工正在过桥';
    else line = s.kind === 'cut' ? '锁链松了，前面就是断桥' :
      s.kind === 'seal' ? '弹群散了，还得把断桥接上' : '核心归位';
  }
  text(c, line, 450, y + 35, 30, white);
  if (done) return;

  const held = w.brush.active, pad = w.input.device === 'gamepad';
  const error = s.errorUntil > s.elapsed;
  const loop = s.kind === 'boss' || s.kind === 'seal';
  const controls = s.linked ? (w.input.device === 'touch' ? '一指沿金线划过，再松手' :
    pad ? '按住 RT，连起三处后松手' : '沿金线拖画，或按住 C，连好再松手') :
    w.input.device === 'touch' ? '在战场上拖画，松手落笔' :
    loop ? (pad ? '松开摇杆，按住 RT 描圈，合拢后松手' : '鼠标画圈，或只按住 C，圈合拢再松手') :
    pad ? '按住 RT，摇杆运笔，画完松开' : '鼠标拖画，或按住 C 用方向键运笔';
  const feedback = w.brush.tracing && !s.ready ? (s.linked ? '继续按住，等金线接通' : '继续按住，等圈合拢') : held || error ? s.hint : controls;
  const low = final && compact ? 1145 : s.target || s.kind === 'cut' ? 962 : 937;
  wash(c, low, 62, 812);
  text(c, feedback, 450, low + 1, held || error ? 32 : 28,
    held && s.ready ? jade : error ? '#ffb498' : white, true);
  if (!held && s.canAssist) {
    wash(c, low + 68, 40, 540);
    text(c, callForHelp(w) + '代笔 · 无奖励', 450, low + 68, 27, gold);
  }
}

// 灯心是实际落笔点。顿笔、走笔、提锋，松开后留一拍给玩家看完整的墨线。
function bridgeStroke(c: Ctx, s: InkTrial, w: World) {
  const { active, reducedMotion } = w.brush;
  const t = reducedMotion ? 1.35 : s.elapsed % 3.15;
  const u = clamp((t - .33) / 1.63, 0, 1);
  const lift = clamp((t - 2.13) / .37, 0, 1);
  const [left, right] = BANKS, span = right - left;
  // 同一条二次曲线的前 u 段，笔尖与墨痕在两头停留时也不会错位。
  const x = left + span * u, y = DECK - 144 * u * (1 - u);
  c.save();
  if (!active) {
    c.beginPath(); c.moveTo(left, DECK); c.quadraticCurveTo(left + span / 2, DECK - 72, right, DECK);
    c.setLineDash([13,14]);
    c.strokeStyle = ink; c.lineWidth = 9; c.stroke();
    c.strokeStyle = white; c.lineWidth = 4; c.stroke();
    c.setLineDash([]);
    c.save();
    c.globalAlpha = clamp((3.1 - t) * 2.6, 0, 1);
    c.beginPath(); c.moveTo(left, DECK); c.quadraticCurveTo(left + span * u / 2, DECK - 72 * u, x, y);
    c.strokeStyle = '#0e2827'; c.lineWidth = 19; c.stroke();
    c.strokeStyle = '#36a993'; c.lineWidth = 11; c.stroke();
    c.strokeStyle = jade; c.lineWidth = 3; c.stroke();
    c.restore();
    c.beginPath(); c.moveTo(443, DECK - 54); c.lineTo(466, DECK - 36); c.lineTo(443, DECK - 18);
    c.strokeStyle = ink; c.lineWidth = 14; c.stroke();
    c.strokeStyle = gold; c.lineWidth = 7; c.stroke();
  }
  BANKS.forEach((bx, i) => drawBridgeAnchor(c, bx, DECK, active && (s.ready || s.bank === i), reducedMotion ? 0 : s.elapsed));
  if (!active && lift < 1) {
    c.translate(x, y - lift * 55); c.rotate(.65);
    c.globalAlpha = 1 - lift;
    c.beginPath(); c.moveTo(0, -33); c.lineTo(0, -107);
    c.strokeStyle = '#1b160e'; c.lineWidth = 19; c.stroke();
    c.strokeStyle = '#c14c2d'; c.lineWidth = 12; c.stroke();
    c.strokeStyle = gold; c.lineWidth = 4; c.stroke();
    c.beginPath(); c.moveTo(-10,-37); c.lineTo(10,-37);
    c.moveTo(-8,-99); c.lineTo(8,-99); c.stroke();
    c.beginPath(); c.moveTo(0,0); c.quadraticCurveTo(-19,-12,-9,-33);
    c.lineTo(9,-33); c.quadraticCurveTo(17,-21,0,0);
    c.strokeStyle = '#17150e'; c.lineWidth = 6; c.stroke();
    c.fillStyle = white; c.fill();
    c.beginPath(); c.moveTo(0,0); c.quadraticCurveTo(-10,-6,-12,-20);
    c.quadraticCurveTo(1,-15,10,-22); c.closePath(); c.fillStyle = '#142b28'; c.fill();
    circle(c, 0, 0, 6, jade, 3);
  }
  c.restore();
}

function demonstration(c: Ctx, s: InkTrial, w: World) {
  if (s.kind === 'bridge') return bridgeStroke(c, s, w);
  const { active, reducedMotion } = w.brush;
  const cut = s.kind === 'cut';
  const t = reducedMotion ? 1.35 : s.elapsed, u = Math.min(1, (t % 2.55) / 2);
  const at = (k: number) => {
    if (cut) return [s.x, s.y + 175 - 350 * k];
    const a = (k - .25) * TAU;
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
  if (!cut) {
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
  if (!active) return;
  const x = pts[pts.length - 2], y = pts[pts.length - 1];
  circle(c, x, y, 12, ink);
  circle(c, x, y, 9, color, 4);
  circle(c, x, y, 3, white);
}

// 双炮是第一次自由落笔。横划经过哪一座就点亮哪一座，直接射掉也能过。
function drawGate(c: Ctx, w: World, gate: Enemy) {
  if (gate.age < .18 || w.player.entering > 0) return;
  const { brush, input } = w;
  const other = w.enemies.find(e => e !== gate && !e.dead && e.data.cue === 'gate');
  const y = gate.y;
  const ring = (tower: Enemy) => {
    const crossed = brush.active && brush.crosses(tower);
    const r = tower.data.brushRadius;
    for (const pass of [0, 1]) {
      c.lineWidth = pass ? 4 : 9;
      c.strokeStyle = pass ? crossed ? jade : gold : ink;
      c.beginPath();
      for (let i = 0; i < 4; i++) {
        const a = i * Math.PI / 2 + .2;
        c.moveTo(tower.x + r * Math.cos(a), y + r * Math.sin(a));
        c.arc(tower.x, y, r, a, a + (crossed ? 1.58 : .97));
      }
      c.stroke();
    }
    return crossed;
  };
  c.save();
  const first = ring(gate);
  const ready = other ? ring(other) && first : first;
  if (other && !brush.active) {
    const x = Math.min(gate.x, other.x) - 72, end = Math.max(gate.x, other.x) + 72;
    // 示范笔迹穿过两座炮台。飞白虚线一直保留完整起点和终点。
    c.setLineDash([10, 12]);
    c.strokeStyle = '#fff0b9ba';
    c.lineWidth = 4;
    c.beginPath(); c.moveTo(x, y); c.lineTo(end, y); c.stroke();
    c.setLineDash([]);
    const tip = x + (end - x) * Math.min(1, (w.real % 1.45) / 1.05);
    for (const pass of [0, 1]) {
      c.lineWidth = pass ? 4 : 9;
      c.strokeStyle = pass ? gold : ink;
      c.beginPath();
      c.moveTo(x, y); c.lineTo(tip, y);
      c.moveTo(tip - 14, y - 10); c.lineTo(tip, y); c.lineTo(tip - 14, y + 10);
      c.stroke();
    }
  }
  const how = input.device === 'touch' ? '手指横划' : input.device === 'gamepad' ? '按住 RT 推摇杆' : '鼠标拖画或按住 C + →';
  const message = ready ? '松手，斩断炮台' : brush.active ? '划过金圈再松手' :
    w.player.ink < w.progression.brushMods.minInk ? '墨不足，避开炮火' : how + (other ? '，横斩双炮' : '，斩余炮');
  wash(c, y - 108, 58, Math.min(850, 212 + message.length * 30));
  text(c, message, 450, y - 108, 32, ready ? jade : white, true);
  c.restore();
}

// 实战提示贴在缆绳和雷柱上，只占用目标附近的空间，战机和敌弹保持可见。
function fieldCue(c: Ctx, e: Enemy, w: World) {
  if (e.data.cue === 'nine') return drawNineGuide(c,w,e);
  if (e.data.cue === 'paper') return drawPaperBattle(c, w, e);
  if (e.data.cue === 'featherRain') {
    const hilt = w.enemies.find(n => !n.dead && n.data.cue === 'swordSweep');
    if (hilt) drawSwordSweep(c, w, hilt);
    return drawFeatherRain(c, w, e, hilt);
  }
  if (e.data.cue === 'swordSweep') return drawSwordSweep(c, w, e);
  if (e.data.cue === 'divePost') return drawDivePost(c, w, e);
  if (e.data.cue === 'convoy') return drawConvoy(c, w, e);
  if (e.data.cue === 'stoneChoice') return drawStoneChoice(c, w, e);
  if (e.data.cue === 'gate') return drawGate(c, w, e);
  const label = (x: number, y: number, message: string, color: string) => {
    c.save();
    c.translate(x - 450, 0);
    wash(c, y, 46, w.stageIndex >= 3 ? 74 + message.length * 28 : 292);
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
  if (e.data.cue === 'fox' || e.data.cue === 'lockOn' || e.data.cue === 'lanternRank' || e.data.cue === 'mirrorPair')
    return drawCommand(c, w, e, label, arrow);
  if (w.stageIndex === 2) {
    drawRiverEncounter(c, e, w, label, arrow);
  } else {
    drawStormCue(c, e, w, label, arrow);
  }
}

// 红线指向火球落点，铺桥后的引导留出机体和弹道。
function drawRaid(c: Ctx, w: World) {
  const raid = w.bridge!, s = raid.plan, e = raid.beast, a = raid.attack;
  // 上下各有 50px 状态栏和 18px 金边时，对话已在画幅外，血条可留在上沿。
  const compact = w.r.playCss.w > innerWidth * .8 && w.r.playCss.y < 68;
  const y = compact && w.player.y < 1070 ? 1150 : 52;
  c.save();
  if (!w.mantra.cast && !e.dead && !raid.ending && s.resolved >= 0) {
    wash(c, y, 50, 600);
    text(c, '吞桥兽', 292, y, 31, gold, true);
    c.fillStyle = '#513934';
    c.fillRect(370, y - 5, 280, 10);
    c.fillStyle = '#ff8861';
    c.fillRect(370, y - 5, 280 * e.hpFrac, 10);
  }
  const path = raid.firePath;
  let covered = false, previewHint = '';
  if (a && path) {
    const { x0, y0 } = path;
    const dx = a.x - x0, dy = a.y - y0;
    const k = clamp(a.elapsed / (a.windup + a.flight), 0, 1);
    c.save();
    // 运笔时镜头会推近，准星和横划引导跟随同一条弹道。
    const post = w.r.post, zoom = post.zoom + post.inkMode * .028;
    c.translate(450, 600); c.scale(zoom, zoom); c.translate(-450 - post.shake[0], -600 - post.shake[1]);
    if (!a.track) {
      // 收爪时的光晕牵到出手点。只有下方的红虚线可拦截。
      c.beginPath(); c.moveTo(a.source.x, a.source.y + 86); c.lineTo(x0, y0);
      c.lineWidth = 6; c.strokeStyle = '#ff6b3444'; c.stroke();
      circle(c, x0, y0, 10 + 3 * Math.sin(raid.time * 12), '#ff743dcc');
      circle(c, x0, y0, 5, '#ffecad');
    }
    c.beginPath();
    c.moveTo(x0, y0); c.lineTo(a.x, a.y);
    c.setLineDash([17, 13]); c.lineDashOffset = -raid.time * 80;
    c.lineWidth = 10; c.strokeStyle = '#521718be'; c.stroke();
    c.lineWidth = 5; c.strokeStyle = '#ff7645'; c.stroke();
    c.setLineDash([]);

    let meet = w.riposte.wallCrossing(path);
    covered = Number.isFinite(meet);
    if (!covered && w.brush.active) {
      const preview = w.riposte.previewWall(w.brush.pts, path);
      if (preview === 'short') previewHint = '再往前划一点';
      else if (preview === 'loop') previewHint = '画圈不留墙，横划红线';
      else if (preview) {
        meet = preview.u;
        previewHint = !preview.ready ? '先按住，等火球靠近' :
          raid.canCatch(path, meet) ? '按住接球，松手留墙' : '划过了，松手留下墨墙';
      }
    }
    if (Number.isFinite(meet)) {
      const x = x0 + dx * meet, y = y0 + dy * meet;
      const r = 17 + Math.sin(w.real * 8) * 3;
      circle(c, x, y, r, ink, 9);
      circle(c, x, y, r, covered ? jade : gold, 5);
    } else {
      // 与 Brush.penOrigin 一样，始终在剩余红线的中点横切。虚线示范区别于已经成形的实线墨墙。
      const x = x0 + dx / 2, y = y0 + dy / 2;
      const dir = w.brush.active && w.brush.pts[0] > x ? -1 : 1;
      const from = clamp(x - dir * 155, 20, 880), to = clamp(x + dir * 155, 20, 880);
      c.save();
      c.globalAlpha = w.brush.active ? .38 : 1;
      c.beginPath(); c.moveTo(from, y); c.lineTo(to, y);
      c.setLineDash([18, 13]); c.lineDashOffset = -w.real * 82;
      c.strokeStyle = '#122f2b'; c.lineWidth = 11; c.stroke();
      c.strokeStyle = jade; c.lineWidth = 5; c.stroke();
      c.setLineDash([]);
      c.beginPath(); c.moveTo(to - dir * 25, y - 16); c.lineTo(to, y); c.lineTo(to - dir * 25, y + 16);
      c.strokeStyle = '#122f2b'; c.lineWidth = 13; c.stroke();
      c.strokeStyle = jade; c.lineWidth = 6; c.stroke();
      c.restore();
    }
    // 末段火球与落点会合，横划虚线给球体和朱灯留白。
    c.globalCompositeOperation = 'destination-out';
    for (const b of w.bullets.list) if (!b.dead) circle(c, b.x, b.y, b.size + 5, '#000');
    for (let i = 0; i < 3; i++) if (!raid.retreat[i]) {
      const x = porterX(i, raid.crossing);
      circle(c, x + 7, deckHeight(s.stroke, x) - 42, 42, '#000');
    }
    circle(c, a.x, a.y, 53 - k * 22, '#000');
    circle(c, w.player.x, w.player.y, 32, '#000');
    c.globalCompositeOperation = 'source-over';
    if (a.track) circle(c, x0, y0, 34, white, 3);
    if (a.ward === 'caught' && a.pocket && w.brush.active) {
      const left = clamp((a.pocket.until - raid.time) / a.pocket.duration, 0, 1);
      circle(c, x0, y0, 43, ink, 10);
      c.beginPath();
      c.arc(x0, y0, 43, -TAU / 4, TAU * (left - .25));
      c.lineWidth = 6; c.strokeStyle = left > .35 ? jade : gold; c.stroke();
    }
    circle(c, a.x, a.y, 53 - k * 22, '#61190e', 8);
    circle(c, a.x, a.y, 53 - k * 22, '#ff7246', 4);
    c.beginPath();
    c.arc(a.x, a.y, 29, -TAU / 4, TAU * (k - .25));
    c.lineWidth = 5; c.strokeStyle = '#ffdfad'; c.stroke();
    c.restore();
  }
  const built = s.resolved >= 0, active = w.brush.active;
  if (raid.openingStrike) { c.restore(); return; }
  if (!built && !raid.ending) demonstration(c, s, w);
  const guide = w.input.device === 'touch' ? '手指在战场向右画' : w.input.device === 'gamepad' ? '按住 RT 向右推摇杆' : '鼠标拖画或按住 C 向右画';
  let hint = '';
  if (raid.ending) hint = !w.rescued ? '桥工退守左岸' :
    w.returnTrip ? '本趟 ' + w.rescued + ' 人上岸' : w.rescued + ' 人上岸 · 将回援铜雀战';
  else if (!built && ((active && s.bank >= 0) || s.errorUntil > raid.time)) hint = s.hint;
  else if (raid.lifeline) hint = raid.lifeline.ready ? '松手，拉起桥工！' : '从桥工手里连到右岸，拉他一把';
  else if (raid.returning) hint = raid.returningWithWings ? '展翼反击！扫开紫弹' : '拦住了！火球正飞回去';
  else if (active && a?.ward === 'caught') hint = '接住了！松手反击';
  else if (covered) hint = '墨墙已就位，等火球撞上来';
  else if (previewHint) hint = previewHint;
  else if (path) hint = active ? '划过红线，松开留下墨墙' : '横划红线，把火球打回去';
  else if (!built) hint = guide + '，一笔连两灯';
  else if (raid.construction < 1) hint = '木板正在沿笔迹铺开';
  else if (s.resolved < 2.5) hint = '桥通了！护送桥工到右岸';
  else if (raid.awaitingAttack) hint = '等下一条红线，再横划';
  else if (raid.exposed) hint = '兽口已破甲，瞄准金环！';
  else if (raid.canSealFan) hint = '圈住紫弹，打破兽口护甲';
  else if (!e.dead) hint = '护送桥工到右岸';
  // 泼墨时仍显示射向桥工的火球路径，暂时收起常驻血条和画笔提示。
  if (hint && (!w.mantra.cast || raid.ending)) {
    const base = raid.lifeline ? 926 : 866;
    const h = Math.abs(w.player.y - base) < 90 ? 1050 : base;
    wash(c, h, 53, Math.min(880, hint.length * 34 + 168));
    text(c, hint, 450, h, 32, covered ? jade : a ? white : gold, true);
    if (!active && raid.canAssist) {
      const ask = callForHelp(w) + '搭桥';
      const time = raid.withdrawIn <= 7 ? ` · ${Math.ceil(raid.withdrawIn)} 秒后撤离` : ' · 不耗泼墨';
      const msg = ask + time;
      wash(c, h + 62, 48, 186 + msg.length * 30);
      text(c, msg, 450, h + 62, 29, white);
    }
    // 提示层在战场之上，始终露出穿过题签的敌弹。
    c.globalCompositeOperation = 'destination-out';
    for (const b of w.bullets.list) {
      if (!b.dead && Math.abs(b.y - h) < 45 + b.size) circle(c, b.x, b.y, b.size + 8, '#000');
    }
  }
  c.restore();
}

// 题签与触控共用坐标。避开机身，贴边中弹时把题签移回画幅内。
function deathbombPosition(w: World) {
  const post = w.r.post, zoom = post.zoom + post.inkMode * .028;
  const x = 450 + (w.player.x - 450 - post.shake[0]) * zoom;
  const y = 600 + (w.player.y - 600 - post.shake[1]) * zoom;
  return { x, y, tx: clamp(x, 256, 644), ty: y < 360 ? y + 178 : y - 178 };
}

// 战场已定格，只有机心的裂纹和余时在走。外沿留出原来的弹路和敌机。
function drawDeathbomb(c: Ctx, w: World) {
  const { player: p, input } = w;
  const left = clamp(p.deathbombT / p.deathbombWindow, 0, 1);
  const { x, y, tx, ty } = deathbombPosition(w);
  const shadow = c.createRadialGradient(x, y, 45, x, y, 335);
  shadow.addColorStop(0, '#a11c1000');
  shadow.addColorStop(.22, '#5f0c0dbd');
  shadow.addColorStop(.58, '#2e09139c');
  shadow.addColorStop(1, '#18091246');
  c.save();
  c.fillStyle = shadow;
  c.fillRect(0, 0, 900, 1200);
  c.save();
  c.translate(x, y);
  // 固定每道裂缝的分叉和飞墨，按剩余时间向外洇开。
  const spread = w.brush.reducedMotion ? 1 : 1 - left ** 5;
  for (let i = 0; i < 9; i++) {
    c.save();
    c.rotate(i * TAU / 9 + .21 * Math.cos(i * 4.5));
    const k = .77 + .29 * Math.sin(i * 4.1);
    c.scale(k * (.88 + .38 * spread), i % 2 ? 1 : -1);
    c.beginPath();
    c.moveTo(56, 1); c.quadraticCurveTo(134, 30, 197, -24);
    c.lineTo(139, -7); c.lineTo(169, -25);
    c.quadraticCurveTo(121, -21, 95, -12); c.closePath();
    c.fillStyle = '#170e14d0'; c.fill();
    for (let j = 0; j < 10; j++) {
      const s = i * 11 + j;
      circle(c, 195 + Math.sin(s * 3.4) * 56, 32 * Math.cos(s * 7.1),
        1 + 6 * k * (1 - j / 10) ** 2, j % 4 ? '#210a11ea' : '#e44022');
    }
    c.beginPath();
    c.moveTo(52, 0); c.lineTo(89, -9); c.lineTo(116, -4);
    c.lineTo(153, -18); c.lineTo(169, -12); c.lineTo(224, -23);
    c.moveTo(116, -4); c.lineTo(141, 18); c.lineTo(138 + k * 44, 25 * k);
    c.strokeStyle = '#bd2012'; c.lineWidth = 5 * k; c.stroke();
    c.strokeStyle = '#ffb07f'; c.lineWidth = 1.7 * k; c.stroke();
    c.restore();
  }
  circle(c, 0, 0, 85, '#260c11', 13);
  const end = (left - .25) * TAU;
  c.beginPath(); c.arc(0, 0, 85, -TAU / 4, end);
  c.strokeStyle = '#ff512e'; c.lineWidth = 9; c.stroke();
  c.strokeStyle = gold; c.lineWidth = 3; c.stroke();
  circle(c, Math.cos(end) * 85, Math.sin(end) * 85, 7, white);
  c.restore();

  c.translate(tx, ty);
  // 左侧藏锋，末梢飞白。夹一线朱砂，与裂纹相接。
  c.lineCap = 'butt';
  for (let i = -14; i <= 14; i++) {
    const d = 3.7 * i;
    c.beginPath();
    c.moveTo(-219 + i + 11 * Math.sin(i * 7), d + 6);
    c.quadraticCurveTo(-38, d - 7, 224 + Math.sin(i * 4) * 31 + i, d - 4);
    c.strokeStyle = Math.abs(i) === 14 ? '#db4621' : '#190e15f4';
    c.lineWidth = Math.abs(i) > 12 ? 2 : 9;
    c.stroke();
  }
  // 机心的余时环超出画面时，让题签上的金线接力计时。
  if (x < 92 || x > 808 || y < 92 || y > 1108) {
    c.beginPath(); c.moveTo(-204, 51); c.lineTo(-204 + left * 408, 51 - left * 8);
    c.strokeStyle = gold; c.lineWidth = 6; c.stroke();
  }
  const touch = input.device === 'touch';
  const held = input.down('bomb');
  const press = touch ? '点' : '按';
  text(c, held ? '再' + press : press, -154, 1, held ? 37 : 42, white, true);
  c.save();
  c.translate(touch ? -53 : -74, -1); c.rotate(-.05);
  const width = touch ? 108 : 69;
  c.fillStyle = '#b32617'; c.fillRect(-width / 2, -34, width, 68);
  c.strokeStyle = '#ffe2a6'; c.lineWidth = 2; c.strokeRect(-width / 2 + 4, -30, width - 8, 60);
  text(c, touch ? '泼墨' : input.device === 'gamepad' ? 'B' : 'X', 0, 3, touch ? 41 : 50, white, true);
  c.restore();
  text(c, touch ? '自救' : '泼墨自救', touch ? 92 : 76, 1, 46, gold, true);
  c.restore();
}

export class InkGuide {
  private ctx?: Ctx;
  private readonly sight = new NearShots();
  private layout?: World['r']['playCss'];

  render(w: World, playing: boolean) {
    this.sight.render(w, playing, this.ctx?.canvas);
    const s = w.trial, rescue = w.player.deathbombT > 0;
    // 收起施法中的操作提示，保留查封令上的名字与撕卷，以及仍在计时的救援与竞渡。
    const cue = playing && !rescue && !s && !w.bridge ? w.enemies.find(e => !e.dead &&
      (!w.mantra.cast || e.data.paperBattle?.register?.present) && (e.data.cue || e.data.bodyPhase === 'revoke') &&
      (e.data.cue !== 'castOff' || e.data.escortTarget || w.t-e.data.savedAt < 1.3)) : undefined;
    // 两排车共用一次示范。出招成功就收起整层，后排入场时不能重新挂出空画布。
    const mark = !w.player.alive && w.player.respawnT>.2 && w.player.respawnT<1.35 && w.lastImpact;
    const teaching = cue?.data.cue === 'firstArt';
    const lesson = teaching ? firstArtLesson(w) : undefined;
    const order=playing && !w.mantra.cast && w.nine?.order;
    const guide = w.brush.interceptGuide;
    const hasCue = teaching ? !!lesson : !!(cue || order || w.reply || guide);
    if (!playing || (!mark && !rescue && !s && !hasCue && !w.bridge && !w.race)) {
      if (this.ctx && !this.ctx.canvas.hidden) this.ctx.canvas.hidden = true;
      return;
    }
    if (!this.ctx) {
      const layer = document.createElement('canvas');
      layer.id = 'ink-guide';
      layer.style.cssText = 'position:fixed;pointer-events:none;touch-action:none';
      // 触屏也能直接点中弹题签。仅认新的落指，拖动已有的摇杆或笔迹不会消耗库存。
      layer.addEventListener('pointerdown', e => {
        if (e.pointerType !== 'touch' || !w.player.deathbombT) return;
        const { tx, ty } = deathbombPosition(w), rect = layer.getBoundingClientRect();
        if (Math.abs((e.clientX - rect.x) * 900 / rect.width - tx) > 245 ||
          Math.abs((e.clientY - rect.y) * 1200 / rect.height - ty) > 64) return;
        e.preventDefault();
        w.input.touchButton('bomb', true);
        w.input.touchButton('bomb', false);
      });
      w.r.canvas.after(layer);
      this.ctx = layer.getContext('2d')!;
    }
    const c = this.ctx, layer = c.canvas, rect = w.r.playCss;
    if (layer.hidden) layer.hidden = false;
    const pointer = rescue && w.input.device === 'touch' ? 'auto' : 'none';
    if (layer.style.pointerEvents !== pointer) layer.style.pointerEvents = pointer;
    const scale = clamp(rect.h * devicePixelRatio / 1200, 1, 2);
    if (layer.height !== Math.round(1200 * scale)) {
      layer.width = Math.round(900 * scale);
      layer.height = Math.round(1200 * scale);
      c.setTransform(layer.width / 900, 0, 0, layer.height / 1200, 0, 0);
    }
    // 渲染器每次重排都会换一份 playCss。动画和倒计时照常逐帧绘制。
    if (this.layout !== rect) {
      this.layout = rect;
      Object.assign(layer.style, { left: rect.x+'px', top: rect.y+'px', width: rect.w+'px', height: rect.h+'px' });
    }
    c.clearRect(0, 0, 900, 1200);
    c.textBaseline = 'middle'; c.textAlign = 'center'; c.lineCap = c.lineJoin = 'round';
    if (w.reply && w.player.alive) return replyCue(c, w);
    if (rescue) return drawDeathbomb(c, w);
    if (mark) {
      if (w.race) drawRaceHud(c,w.race);
      return hitMark(c,mark,w.player.respawnT,w.input.device,rect.w);
    }
    if (w.race) return drawRaceHud(c, w.race);
    if (w.bridge) return drawRaid(c, w);
    if (lesson) return drawFirstArt(c, w, lesson);
    if (!s) {
      if (cue) fieldCue(c, cue, w);
      if (order) drawCommandSeal(c, w, order);
      if (guide) replyLine(c,w,guide,true,false);
      return;
    }
    c.fillStyle = s.target ? '#09171344' : '#fae6b51a';
    c.fillRect(0, 0, 900, 1200);
    if (s.kind === 'bridge') drawRescueBridge(c, w.real, s.construction, s.crossing, s.stroke, s.reverse);
    if (s.kind === 'seal') drawRescueBridge(c, w.real, 0, 0, []);
    if (s.kind === 'cut') drawInkLock(c, s.elapsed, s.resolved);
    if (s.linked) {
      drawFinale(c, s, w);
    } else if (s.resolved < 0) {
      demonstration(c, s, w);
    } else if (s.target?.data.bodyPhase === 'final') {
      drawWingSeal(c, s, w.brush.released);
    }
    heading(c, s, w);
    if (s.resolved < 0) cursor(c, w, s);
  }
}

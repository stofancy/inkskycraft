// 学招后的两排车队。键盘、手柄和示范线共用同一排存活目标，收笔后由招式自身的触发记录撤掉示范。
import { clamp, extractLoops, pointInPoly, TAU } from '../core/math';
import type { World } from '../game/world';

type Ctx = CanvasRenderingContext2D;
const ink = '#192721', gold = '#ffdf82', jade = '#80ffdb';

export function firstArtLesson(w: World) {
  const card = w.progression.passiveHud()[0];
  if (!card || card.triggers || !w.player.alive || w.player.bombT > 0) return;
  const brush = card.id === 'W1' || card.id === 'W2';
  if (brush && !w.brush.active && w.player.ink < w.progression.brushMods.minInk) return;
  if (!brush && (w.brush.active || card.id !== ({ red: 'R1', blue: 'B1', purple: 'T1' })[w.player.weapon])) return;
  // 前车转弯即交给下一排，避免让玩家追着散开的车队画横线。
  const cars = w.enemies.filter(e => !e.dead && e.data.cue === 'firstArt' && e.y >= (brush ? 312 : 135) && e.y <= 360);
  if (!cars.length) return;
  const row = cars.filter(e => e.data.rear === cars[0].data.rear);
  if (card.id === 'B1' && row.length < 2) return;
  const loop = card.id === 'W2';
  const left = row[0].x - 68, right = row[row.length - 1].x + 68;
  const y = row[0].y - (loop ? 90 : 0);
  return { id: card.id, row, left, right, y, loop, brush };
}
type Lesson = NonNullable<ReturnType<typeof firstArtLesson>>;

export function firstArtOrigin(w: World, left: boolean): [number, number] {
  const l = firstArtLesson(w);
  return l?.brush ? [left ? l.right : l.left, l.y] : [w.player.x, w.player.y];
}

function trace(c: Ctx, color: string, width: number) {
  c.lineWidth = width + 5; c.strokeStyle = ink; c.stroke();
  c.lineWidth = width; c.strokeStyle = color; c.stroke();
}

function arrow(c: Ctx, x: number, y: number, a: number) {
  c.save(); c.translate(x, y); c.rotate(a);
  c.beginPath(); c.moveTo(-22, -14); c.lineTo(0, 0); c.lineTo(-22, 14);
  trace(c, '#fff6ce', 6); c.restore();
}

function stroke(c: Ctx, l: Lesson, w: World) {
  const { left, right, y, row, loop } = l;
  const { active, pts } = w.brush;
  const ready = active && pts.length >= 8 && (loop ? extractLoops(pts).some(p => row.some(e => pointInPoly(e.x, e.y, p)))
    : row.every(e => w.brush.crosses(e)) && !extractLoops(pts).length);
  const width = right - left, height = 180;
  c.beginPath();
  if (loop) c.roundRect(left, y, width, height, 24);
  else { c.moveTo(left, y); c.lineTo(right, y); }
  c.setLineDash([10, 13]);
  trace(c, ready ? jade : gold, 3);
  c.setLineDash([]);
  // 反向起笔或手指偏离示范时，闭环对准玩家自己的起点。
  c.beginPath(); c.arc(pts[0] ?? left, pts[1] ?? y, 12, 0, TAU); c.fillStyle = ink; c.fill();
  c.strokeStyle = ready ? jade : gold; c.lineWidth = 5; c.stroke();
  if (ready) return loop ? '松手，留圈封敌' : '松手，金锋原路回斩';
  if (active) return loop ? '画回起点，车要在圈内' : '横划穿过整排车';
  const t = row[0].age - .65;
  const d = clamp(t / (loop ? 1.45 : .86), 0, 1) * (loop ? (width + height) * 2 : width);
  if (d <= width) arrow(c, left + d, y, 0);
  else if (d <= width + height) arrow(c, right, y + d - width, TAU / 4);
  else if (d <= 2 * width + height) arrow(c, right - (d - width - height), y + height, TAU / 2);
  else arrow(c, left, y + 2 * (width + height) - d, -TAU / 4);
  const device = w.input.device;
  const prefix = device === 'touch' ? '一笔' : device === 'gamepad' ? (loop ? '转右摇杆，' : '推右摇杆，') : '拖画或按住 C + ' + (loop ? '→↓←↑ ' : '→ ');
  return prefix + (loop ? '圈住车队' : '横斩车队');
}

function aim(c: Ctx, l: Lesson, w: World) {
  const { id, row } = l, p = w.player;
  const touch = w.input.device === 'touch', pad = w.input.device === 'gamepad';
  const focus = touch ? '集中' : pad ? 'LT' : '空格';
  const fire = p.autoFire ? '' : touch ? '射击 + ' : pad ? 'A + ' : 'Z + ';
  const car = row.reduce((a, b) => Math.abs(a.x - p.x) < Math.abs(b.x - p.x) ? a : b);
  const t = car.age % 1;
  const { x, y } = car;
  if (id === 'B1') {
    const i = row.indexOf(car);
    const next = row[i + 1] ?? row[i - 1];
    const end = next.x - x;
    c.beginPath(); c.moveTo(x, y + 62); c.lineTo(x + t * end, y + 62); trace(c, jade, 4);
    arrow(c, x + t * end, y + 62, end > 0 ? 0 : TAU / 2);
    return '按住 ' + fire + focus + '，横移扫向邻车';
  }
  if (id === 'T1') {
    arrow(c, x, y + 190 - t * 126, -TAU / 4);
    return (p.autoFire ? '' : '按住射击，') + '靠近车队，引雷追击';
  }
  if (id !== 'R1') return;
  for (const side of [-1, 0, 1]) {
    const dx = side * 78;
    c.beginPath(); c.moveTo(x + dx, y + 175); c.lineTo(x + dx * (1 - t), y + 175 - t * 120);
    trace(c, gold, 4);
  }
  arrow(c, x, y + 57, -TAU / 4);
  return '按住 ' + fire + focus + '，瞄准同一辆车';
}

export function drawFirstArt(c: Ctx, w: World, l: Lesson) {
  const p = w.player;
  c.save();
  // 上冲时给机心留空，题签换到另一侧。
  c.beginPath(); c.rect(0, 0, 900, 1200);
  c.moveTo(p.x + 76, p.y); c.arc(p.x, p.y, 76, 0, TAU); c.clip('evenodd');
  const message = l.brush ? stroke(c, l, w) : aim(c, l, w);
  if (message) {
    // 后排到场时，先头车的炮弹正穿过中路。
    const y = Math.abs(p.y - 585) < 110 || (l.row[0].data.rear && Math.abs(p.y - 112) > 110) ? 112 : 585;
    c.font = 'bold 36px InkskyFangsong, serif';
    const width = Math.min(880, c.measureText(message).width + 130);
    const wash = c.createLinearGradient(450 - width / 2, y, 450 + width / 2, y);
    wash.addColorStop(0, '#16262100'); wash.addColorStop(.1, '#162621ec');
    wash.addColorStop(.9, '#162621ec'); wash.addColorStop(1, '#16262100');
    c.fillStyle = wash; c.fillRect(450 - width / 2, y - 33, width, 66);
    c.fillStyle = '#fff1bf'; c.fillText(message, 450, y, width - 94);
  }
  c.restore();
}

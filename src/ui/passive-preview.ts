import { BEAM_LOCK, beamRadius, FOCUS_SPREAD, RED_ANGLES, RED_COUNT, THUNDER_N, WING_ANGLES } from '../game/shot-pattern';
import type { TestRunOptions } from '../game/test-options';

// 小卷轴与战场同向。每张卡片的动作共用一条 SVG 时间轴，移除卡片即停止。
// 坐标用 240 × 150，时间用百分比。静帧单独选取能看清攻击来向和命中结果的位置。
const paper = '#fff1ca', gold = '#ffd578', fire = '#ff8051', jade = '#77ead1', sky = '#91ddf3', violet = '#dcbbff';
const path = (d: string, color: string, w = 2) => `<path d="${d}" stroke="${color}" stroke-width="${w}"/>`;
const shape = (d: string, color: string) => `<path d="${d}" fill="${color}"/>`;
const at = (x: number, y: number, body: string, scale = 1) => `<g transform="translate(${x} ${y}) scale(${scale})">${body}</g>`;
const mirrors = (wing: string) => `${wing}<g transform="scale(-1 1)">${wing}</g>`;

// 两面纸色、翅骨与尾穗在手机的小尺寸上仍有明确轮廓。
const kite = mirrors(
  shape('M0-2L7-8 24-11 19-2 13 1 12 6 6 5 2 12Z', '#ee5940') +
  shape('M2 1L24-11 13 1 6 5 2 12Z', '#ad3029') +
  path('M0-2L7-8 24-11 18-3M2 1L20-9', '#ffb28a', 1.65) +
  path('M4-4Q7-11 12-16', fire, 1.8)
) + shape('M0-8L5-1 0 13-5-1Z', '#682829') + shape('M0-6L3 0 0 7-3 0Z', gold);
const ship = mirrors(
  shape('M0-11L9-1 33 10 22 13 14 10 16 16 5 11 0 4Z', '#268c88') +
  shape('M0-11L10-3 30 7 15 4 7 2 4 7Z', paper) +
  path('M6 3L29 10M10 8L14 13', jade, 1.7) +
  shape('M5 7L10 9 6 20Z', jade)
) + shape('M0-19L6-4 0 14-6-4Z', gold) + shape('M0-10L3-3 0 4-3-3Z', '#1a4540');
const bird = (color: string) => mirrors(shape('M0-8Q5 0 16-5L11 3 5 4 7 11 0 5Z', color)) +
  shape('M0-9L3-1 0 5-3-1Z', paper);
const star = shape('M0-10L3-3 10 0 3 3 0 10-3 3-10 0-3-3Z', gold) + shape('M0-5L3 0 0 5-3 0Z', paper);
const drop = shape('M0-8Q11 5 0 7Q-11 5 0-8', jade) + path('M-2 0L-2 2', paper);
const target = path('M-17-10v-7h9M8-17h9v7M17 10v7h-9M-8 17h-9v-7', violet, 3);
const orb = '<circle r="5" fill="#ee6947" stroke="#ffc993" stroke-width="2"/>';
const pen = '<g transform="rotate(33)">' + shape('M-3-10L-2-29H3L4-10 0-2Z', '#c68843') +
  shape('M-4-11H4Q5-5 0 2Q-6-4-4-11', paper) + path('M-3-14H3', gold, 3) + '</g>';

type Key = [number, number | string];
type Pose = [number, number, number];
class Scene {
  constructor(readonly still: boolean, readonly duration: number) {}

  // 首帧之前和末帧之后各自保持原值。所有轨道独立于页面，不需要全局 id 和帧回调。
  track(name: string, frames: Key[]): string {
    if (this.still) return '';
    const first = frames[0], last = frames[frames.length - 1];
    if (first[0] > 0) frames.unshift([0, first[1]]);
    if (last[0] < 100) frames.push([100, last[1]]);
    const type = name === 'translate' || name === 'scale' || name === 'rotate'
      ? `animateTransform attributeName="transform" type="${name}"` : `animate attributeName="${name}"`;
    return `<${type} keyTimes="${frames.map(f => f[0] / 100).join(';')}" values="${frames.map(f => f[1]).join(';')}" dur="${this.duration}s" repeatCount="indefinite"/>`;
  }

  move(body: string, frames: Pose[], still = 1): string {
    const [, x, y] = frames[still];
    if (this.still) return at(x, y, body);
    return `<g>${this.track('translate', frames.map(([t, x, y]) => [t, x + ' ' + y]))}${body}</g>`;
  }

  show(body: string, start: number, end: number): string {
    if (this.still) return body;
    return `<g>${this.track('opacity', [[start, 0], [start + 2, 1], [end - 3, 1], [end, 0]])}${body}</g>`;
  }

  // 路径沿运笔方向铺开，粗色和细亮芯共用轨迹。
  trace(d: string, color: string, width: number, start: number, end: number): string {
    const draw = this.track('stroke-dashoffset', [[start, 1], [end, 0]]);
    return `<path d="${d}" stroke="${color}" stroke-width="${width}" pathLength="1" stroke-dasharray="1">${draw}</path>`;
  }

  flare(x: number, y: number, t: number, color = gold, size = 1): string {
    if (this.still) return at(x + 13, y + 6, star, size * .8);
    const rays = path('M0-8V-17M8-5L14-9M9 4L17 7M-7 8L-13 15M-8-5L-18-9', color, 3);
    return at(x, y, this.show(`<g>${this.track('scale', [[t, .3], [t + 4, 1], [t + 10, 1.45]])}${rays + star}</g>`, t - 1, t + 10), size);
  }

  // 纸鸢先受击、再裂为两翼。静帧保留目标，避免只剩满天火星。
  break(x: number, y: number, t: number, color = gold, refill = 71): string {
    if (this.still) return at(x, y, kite) + this.flare(x, y, t, color);
    const wings = [-1, 1].map(s => {
      const wing = shape(`M0 0L${20 * s}-9 ${14 * s} 0 ${6 * s} 4Z`, fire);
      return this.move(wing, [[t, x, y], [t + 6, x + s * 9, y - 6], [t + 15, x + s * 19, y + 13]]);
    }).join('');
    const next = Math.max(refill, t + 10);
    const wave = this.move(kite, [[t + 2, x, y], [next, x, y - 30], [next + 10, x, y - 2], [100, x, y]]);
    return `<g>${this.track('opacity', [[t, 1], [t + 2, 0], [next, 0], [next + 9, 1]])}${wave}</g>` +
      this.show(wings, t, t + 15) + this.flare(x, y, t, color, 1.24);
  }
}

function echo(s: Scene, extra: boolean): string {
  const outward = 'M21 82L219 22', back = 'M219 22L21 82';
  const last = extra ? 64 : 45;
  let art = s.show(s.trace(outward, '#479e8d', 10, 8, 33) + s.trace(outward, jade, 3, 8, 33), 5, 94);
  art += s.show(s.move(at(0, 0, pen, .82), [[5, 21, 82], [8, 21, 82], [33, 219, 22], [38, 221, 22]]), 3, 39);
  for (const i of [0, 1, 2]) {
    const x = 54 + i * 66, y = 72 - i * 20;
    art += s.break(x, y, last + (extra ? i : 2 - i) * 6, extra ? fire : gold);
    if (!s.still) {
      art += s.flare(x, y, 34, jade, .8);
      if (extra) art += s.flare(x, y, 45 + (2 - i) * 6, gold, .86);
    }
  }
  const stroke = (reverse: boolean, start: number, color: string) => {
    const d = reverse ? back : outward;
    const blade = shape('M22 0L-6-8-3-2-32 0-3 2-6 8Z', color) + shape('M17 0L-6-2-3 2Z', paper);
    if (s.still) return `<g transform="translate(0 ${reverse ? 16 : -17})">${path(d, color, 3) +
      (reverse ? path('M29 71L21 82 35 87', color, 4) : path('M205 18L219 22 211 34', color, 4))}</g>`;
    const travel: Pose[] = reverse
      ? [[start, 219, 22], [start + 18, 21, 82]]
      : [[start, 21, 82], [start + 18, 219, 22]];
    return s.show(s.trace(d, color, 5, start, start + 18), start, start + 29) +
      s.show(s.move(`<g transform="rotate(${reverse ? 163 : -17})">${blade}</g>`, travel), start - 2, start + 21);
  };
  art += stroke(true, 42, gold);
  if (extra) art += stroke(false, 61, fire);
  return art + at(120, 122, ship);
}

function seal(s: Scene, extra: boolean): string {
  const ring = 'M38 68a82 32 0 1 1 164 0a82 32 0 1 1-164 0';
  const drawing: Pose[] = [[2, 38, 68], [5, 62, 45], [8, 120, 36], [11, 178, 45], [14, 202, 68],
    [17, 178, 91], [20, 120, 100], [23, 62, 91], [26, 38, 68]];
  let art = s.show(s.trace(ring, jade, 5, 2, 26) + s.move(pen, drawing, 0), 0, 31);
  art += s.show(shape(ring, '#973c2f66') + path(ring, fire, 5) +
    path('M49 75Q70 96 125 94M191 59Q164 38 111 41', gold, 2.5), 24, 98);
  for (const side of [-1, 1]) {
    const x = 120 + side * 38, y = 64 + side * 4;
    const from = 120 + side * 83;
    const lock = path('M-21 0Q-21 15-7 17M21 0Q21 15 7 17', gold, 3);
    const incoming = s.move(kite, [[0, from, 14], [26, from, 20], [43, x, y], [46, x, y - 3], [50, x, y],
      [87, x, y], [93, from, 4], [100, from, 14]], 2);
    art += `<g>${s.track('opacity', [[83, 1], [87, 0], [93, 0], [100, 1]])}${incoming}</g>`;
    art += s.show(at(x, y, lock), 42, 87);
    if (s.still) {
      art += path(`M${from} 9L${x + 15 * side} ${y - 19}l${10 * side} -2m${-10 * side} 2v-10`, gold);
      art += at(x + side * 19, y + 9, star, .8);
    } else {
      // 入圈后普通留圈每半秒一跳，重墨每四分之一秒一跳。
      for (let t = 44; t < 85; t += extra ? 6.25 : 12.5) {
        const flame = shape('M-6 4Q-11-5-3-10L-2-5 3-16Q12-1 5 4Z', fire) + shape('M-2 4L2-7 3 4Z', gold);
        art += s.show(s.move(flame, [[t, x + side * 17, y + 13], [t + 7, x + side * 20, y - 4]]), t, t + 7);
      }
      art += s.flare(x, y, 83, fire, 1.17);
    }
  }
  if (extra) art += s.show(path('M30 70a90 38 0 1 1 180 0a90 38 0 1 1-180 0', gold, 2.5), 26, 96);
  return art + at(120, 125, ship);
}

function feathers(s: Scene, pierce: boolean): string {
  // 横移后由散射转集中。每翼三羽收在一只纸鸢上，命中处绽开一朵金花。
  const hitY = pierce ? 56 : 39;
  const refill = pierce ? 76 : 63;
  let art = s.break(93, hitY, 53, gold, refill) + s.break(147, hitY, 48, gold, refill);
  if (pierce) {
    art += s.break(164, 23, 63, fire);
    const d = 'M120 109L173 5';
    art += s.show(s.trace(d, fire, 10, 50, 66) + s.trace(d, paper, 3, 50, 66), 50, 80);
  }
  const streams = [-1, 1].map(side => {
    let wing = '';
    for (let k = 0; k < 3; k++) {
      const dx = side * (9 + k * 3);
      const spread = side * (8 + k * 32);
      const focus = side * (15 + k * 11);
      const d = (x: number) => `M${dx} 109L${x} ${hitY}`;
      const lean = s.track('d', [[14, d(spread)], [37, d(focus)], [67, d(focus)], [94, d(spread)]]);
      wing += `<path d="${d(focus)}" stroke="${k === 1 ? gold : fire}" stroke-width="${k === 1 ? 5 : 3.5}" stroke-dasharray="10 16">
        ${lean}${s.track('stroke-dashoffset', [[0, k * 4], [100, k * 4 - 416]])}</path>`;
    }
    return wing;
  }).join('');
  const salvo = s.show(streams, 1, 60) + at(0, 122, ship);
  art += s.move(salvo, [[0, 81, 0], [14, 81, 0], [32, 113, 0], [39, 120, 0], [73, 120, 0], [96, 81, 0]], 3);
  if (s.still) art += path('M35 122h41l-9-6m9 6-9 6', gold, 3);
  else {
    const petals = Array.from({ length: 6 }, (_, i) => `<g transform="rotate(${60 * i})">${shape('M0-5Q-8-14 0-23Q8-14 0-5', gold)}</g>`).join('');
    for (const [x, t] of [[93, 53], [147, 48]]) {
      art += s.show(at(x, hitY, `<g>${s.track('scale', [[t, .2], [t + 5, .92], [t + 13, 1.18]])}${petals}</g>`), t, t + 13);
    }
  }
  return art;
}

function beam(s: Scene, ward: boolean): string {
  let art = s.break(91, 37, 19, sky) + s.break(165, 38, 34, gold);
  const lance = path('M0 109V9', '#288483', 13) + path('M0 109V9', jade, 9)
    + s.show(path('M0 109V9', gold, 5) + path('M0 109V9', paper, 1.5), 16, 49);
  const tilt = s.still ? 'transform="rotate(10 0 109)"' : '';
  const laser = `<g ${tilt}>${s.track('rotate', [[20, '0 0 109'], [24, '10 0 109'], [35, '10 0 109'], [40, '0 0 109']])}${lance}</g>`;
  art += s.move(s.show(laser, 0, 55) + at(0, 122, ship),
    [[0, 91, 0], [20, 91, 0], [30, 138, 0], [34, 153, 0], [75, 153, 0], [100, 91, 0]], 3);
  if (s.still) art += path('M48 122h63l-9-6m9 6-9 6', sky, 3) + path('M91 108V51', '#ffd57899', 4);
  if (ward) {
    art += s.show('<ellipse cx="91" cy="119" rx="46" ry="25" fill="#286a7759" stroke="#91ddf3" stroke-width="3"/>', 19, 46);
    art += pellets(s, [64, 90, 112], 95, 33, 3);
  }
  return art;
}

function lightning(s: Scene, chain: boolean): string {
  const bolt = (d: string, start: number, end: number, w: number) => s.show(
    s.trace(d, '#a86cf2', w + 4, start, start + 4) + s.trace(d, '#f6e8ff', w, start, start + 4), start, end);
  let art = at(120, 122, ship);
  if (chain) {
    art += s.break(98, 70, 23, violet, 61) + s.break(55, 29, 36, violet, 65) + s.break(181, 42, 49, violet);
    art += bolt('M120 111L103 96 112 92 98 70', 16, 63, 2);
    art += bolt('M98 70L70 58 78 51 55 29', 29, 69, 3);
    art += bolt('M55 29L86 21 103 35 139 26 135 37 181 42', 42, 77, 4);
    if (!s.still) art += s.flare(181, 42, 50, violet, 1.6);
  } else {
    // 首雷锁住远敌，墨鸢缚住同一架，重击从上方劈下。
    art += s.move(at(0, 0, kite, .85), [[0, 180, 21], [35, 180, 37], [53, 174, 74], [80, 180, 50], [100, 180, 21]], 2)
      + s.break(85, 45, 53, violet);
    art += bolt('M120 109L94 86 106 78 78 59 85 45', 6, 59, 3);
    art += s.move(at(0, 0, bird(violet), .85), [[15, 78, 105], [28, 63, 85], [62, 63, 85], [80, 78, 105]]);
    art += s.show(s.trace('M63 82Q41 51 85 45', violet, 2.5, 23, 36), 22, 56);
    art += s.show(at(85, 45, target), 35, 60);
    const strike = 'M108 4L82 23 97 20 85 45';
    art += bolt(strike, 48, 65, 6) + s.show(s.trace(strike, gold, 3, 48, 52), 48, 65);
  }
  return art;
}

// 弹束到达护盾或墨池边缘时熄灭，静帧只画到拦截点。
function pellets(s: Scene, xs: number[], y: number, start: number, gap: number): string {
  return xs.map((x, i) => {
    const t = start + i * gap;
    const ball = shape('M-3 0L0-17 3 0Z', fire) + orb;
    return s.show(s.move(ball, [[t - 23, x, 17], [t - 6, x, y - 18], [t, x, y]]), Math.max(0, t - 23), t + 2)
      + (s.still ? at(x, y, star, .6) : s.flare(x, y, t, jade, .62));
  }).join('');
}

function pool(s: Scene, kind: string): string {
  const follow = kind === 'poolMoving', clear = kind === 'poolClear';
  const water = '<ellipse rx="59" ry="32" fill="#32766a" stroke="#9adac0" stroke-width="2.5"/>' +
    path('M-49-7Q-34-27 1-25M44-13Q62 5 31 15M16 24Q-30 32-47 7', jade, 3) +
    path('M-21 4Q-36-15 4-15Q39-12 23 5Q7 15-3 7', '#0b4444', 6);
  const ink = s.still ? water : `<g>${s.track('scale', [[11, 0], [19, 1], [84, 1], [95, 0]])}${water}</g>`;
  const origin = follow ? 77 : 120;
  const drift: Pose[] = [[0, origin, 0], [26, origin, 0], [60, 155, 0], [79, 155, 0], [100, origin, 0]];
  let art = '';
  if (clear) {
    art += at(120, 93, ink) + pellets(s, [86, 121, 153, 105, 139], 66, 35, 9) + at(120, 116, ship);
  } else {
    const x = follow ? 161 : 120, y = follow ? 77 : 55;
    art += follow ? s.move(at(0, 98, ink), drift, 2) : at(120, 55, ink);
    art += s.move(kite, [[0, x, 1], [31, x, y - 26], [55, x, y], [74, x, y + 10], [100, x, 1]], 2);
    art += s.flare(x, y, 55, fire, .9);
    if (!s.still) art += s.flare(x, y + 8, 68, fire, .8);
    art += s.move(at(0, 123, ship), drift, 2);
    if (s.still) art += path('M53 124h51l-9-6m9 6-9 6', jade, 3);
  }
  return art;
}

function front(s: Scene, splash: boolean): string {
  let art = at(120, 122, ship) + at(178, 91, bird(violet));
  if (splash) {
    art += s.break(63, 46, 68) + s.break(177, 46, 68);
    const ring = '<ellipse rx="66" ry="37" fill="#ff754015" stroke="#ff9967" stroke-width="4"/>';
    art += s.show(at(120, 42, `<g>${s.track('scale', [[54, 0], [70, 1]])}${ring}</g>`), 54, 80);
  }
  art += s.break(120, 42, 54, fire) + s.show(at(120, 42, target), 22, 60);
  art += s.show(s.trace('M120 107V51', gold, 3.5, 5, 15), 5, 26);
  art += s.show(s.trace('M177 88Q176 37 124 42', violet, 3, 14, 24), 14, 41);
  art += s.show(s.trace('M60 91Q62 50 120 42', fire, 5, 33, 54), 33, 68);
  art += s.move(bird(fire), [[0, 60, 91], [33, 60, 91], [43, 76, 61], [54, 120, 42], [71, 91, 85], [87, 60, 91]], 1);
  return art;
}

function wings(s: Scene, recover: boolean): string {
  const shield = path('M45 77Q120 59 195 77', '#387c79', 9) + path('M45 77Q120 59 195 77', jade, 3);
  let art = at(120, 122, ship) + at(120, 88, bird(jade), .78) + at(181, 109, bird(gold)) + s.show(shield, 7, 92);
  const xs = [59, 135, 88, 179, 107, 155];
  art += pellets(s, xs, 70, 28, 8);
  if (recover) {
    for (const [i, x] of xs.entries()) {
      if (s.still && i % 2 === 0) continue;
      const t = 28 + 8 * i;
      art += s.show(s.move(drop, [[t, x, 70], [t + 5, (x + 120) / 2, 91], [t + 11, 120, 122]]), t, t + 13);
    }
  } else {
    art += s.show(s.move(drop, [[60, 181, 109], [71, 150, 101], [82, 120, 121]]), 60, 85);
  }
  return art;
}

function collect(s: Scene): string {
  let art = s.show(s.trace('M40 62L200 28', jade, 5, 5, 25), 2, 47) + s.break(120, 45, 25);
  for (const [x, y] of [[34, 43], [205, 54], [74, 78], [165, 81]]) {
    const d = `M${x} ${y}Q${x} 108 120 122`;
    if (s.still) art += `<path d="${d}" stroke="${gold}" stroke-dasharray="4 5"/>`;
    const collect = s.move(star, [[31, x, y], [46, x, y + 17], [62, 120, 122], [79, x, y - 8], [100, x, y]], 0);
    art += `<g>${s.track('opacity', [[61, 1], [65, 0], [79, 0], [91, 1]])}${collect}</g>`;
  }
  return art + at(120, 122, ship) + (s.still ? '' : s.flare(120, 119, 63, gold, 1.25));
}

// 狮招以战机为起手点，鱼招以笔锋为起手点。静帧同时保留原笔和借招的方向。
function lionArt(s: Scene,kind:'rings'|'brocade'|'bells') {
  const bells=kind==='bells';
  const ring='<circle r="9" fill="#85371e" stroke="#ffe39a" stroke-width="3"/><circle r="3" fill="#fff2ce"/>';
  const lanes=kind==='rings'?[-1,0,1]:[-1,1];
  let art=bells?s.move(ship,[[0,61,126],[24,61,126],[46,179,126],[78,179,126],[100,61,126]],2):at(120,126,ship);
  if(s.still && bells)art+=path('M69 126H136M126 119L137 126L126 133',jade,3);
  for(const d of lanes){
    const x=120+d*59, delay=bells&&d>0?27:0;
    const y=kind==='brocade'?68:31;
    const points:Pose[]=kind==='brocade'
      ? [[20,120+d*10,110],[37,x,68],[53,120,36],[63,120-d*47,5]]
      : [[18+delay,bells?x:120,110],[27+delay,x,86],[50+delay,x,31],[59+delay,x,6]];
    const line=points.map(([,px,py],i)=>(i?'L':'M')+px+' '+py).join('');
    art+=s.show(s.trace(line,gold,3,18+delay,60+delay),16+delay,70+delay);
    art+=s.break(x,y,(kind==='brocade'?37:50)+delay,gold,87);
    art+=s.show(s.move(ring,points,1),16+delay,61+delay);
  }
  return art;
}

function koiArt(s: Scene,kind:'twin'|'parasol'|'cross') {
  const fish=shape('M-8 1Q0-21 8 1Q6 10 0 12Q-6 10-8 1M0 11L9 18L0 16L-9 18Z',jade)+
    path('M-4-2Q0-6 4-2M-5 3Q0 7 5 3',paper,2);
  const pair=kind==='cross', x=pair?194:kind==='parasol'?120:90, y=kind==='twin'?26:101;
  const start=kind==='twin'?26:46;
  const from='M'+start+' 93L'+x+' '+y;
  let art=s.show(s.trace(from,'#b88457',8,6,31)+s.trace(from,gold,3,6,31),4,91);
  art+=s.show(s.move(pen,[[6,start,93],[31,x,y],[39,x+3,y-6]]),4,40);
  for(const d of (kind==='twin'?[1]:[-1,1])){
    const end=kind==='twin'?150:120+d*74, mid=120+d*29;
    const points:Pose[]=kind==='twin'?[[34,214,93],[51,182,60],[64,end,26]]:
      pair?[[34,120-d*74,101],[52,120,63],[68,end,25]]:
      [[34,120,101],[46,mid,43],[58,120+d*53,30],[68,end,45]];
    const line=points.map(([,px,py],i)=>(i?'L':'M')+px+' '+py).join('');
    art+=s.show(s.trace(line,jade,4,34,68),31,90)+s.break(end,points.at(-1)![2],66,jade,88);
    art+=s.show(s.move('<g transform="rotate('+(kind==='twin'?-45:d*48)+')">'+fish+'</g>',points),31,77);
  }
  return at(120,130,ship,.72)+art;
}

const scenes: Record<string, (s: Scene) => string> = {
  rings: s=>lionArt(s,'rings'), brocade: s=>lionArt(s,'brocade'), bells: s=>lionArt(s,'bells'),
  twin: s=>koiArt(s,'twin'), parasol: s=>koiArt(s,'parasol'), cross: s=>koiArt(s,'cross'),
  echo: s => echo(s, false), echoDouble: s => echo(s, true),
  seal: s => seal(s, false), sealDouble: s => seal(s, true),
  split: s => feathers(s, false), ember: s => feathers(s, true),
  beam: s => beam(s, false), beamWard: s => beam(s, true),
  mark: s => lightning(s, false), chain: s => lightning(s, true),
  poolMoving: s => pool(s, 'poolMoving'), poolFixed: s => pool(s, 'poolFixed'), poolClear: s => pool(s, 'poolClear'),
  front: s => front(s, false), frontSplash: s => front(s, true),
  wings: s => wings(s, false), wingsInk: s => wings(s, true), ink: collect,
};

export function passivePreview(kind: string, icon: string, reduced = false): string {
  const duration = kind === 'echo' || kind === 'chain' ? 3.2 : kind === 'split' ? 3.6 : 4;
  const body = scenes[kind]?.(new Scene(reduced, duration)) ?? at(120, 86, ship);
  return `<div class="passive-preview"><span>效果示意 · ${icon}</span><svg viewBox="0 0 240 150" aria-hidden="true" focusable="false"><g fill="none" stroke-linecap="round" stroke-linejoin="round">${body}</g></svg></div>`;
}

// 演武准备。两张小图共用同一组战机位置，方便看清集中前后的变化。
// 只让笔锋沿射路流动，不在菜单中启动战场或另一套帧循环。
export function firingPreview(options: TestRunOptions, reduced: boolean): string {
  const { weapon, power, missile, passives } = options;
  const split = passives.includes('R1'), relay = passives.includes('B1');
  const red = weapon === 'red', blue = weapon === 'blue';
  const count = RED_COUNT[power - 1], targets = THUNDER_N[power - 1];
  const number = red ? '火羽 ' + (split ? count * 2 : count) + ' 路' : blue ? '光束贯穿' : '雷弧锁 ' + targets + ' 敌';
  const note = red ? split ? '松开扫两翼。集中后三羽同中一敌，炸出金花。' : '松开扫两翼。集中收拢火羽，瞄准亮起的弱点。'
    : blue ? relay ? '集中横移，斜扫邻列。短时换靶保留金芯。'
      : '对准同一目标集中 ' + BEAM_LOCK + ' 秒，光芯转金，伤害提高。'
    : targets === 1 ? '飞近才能锁敌。三级起，松开集中能同时追击多敌。' : '飞近后松开集中，分雷打多敌。集中时首雷更强。';
  const s = new Scene(reduced, 1.2);
  function study(focus: boolean) {
    let lines = '', foes = '';
    if (red) {
      const angles = split ? WING_ANGLES : RED_ANGLES;
      const n = split ? count : (count + 1) / 2;
      for (let i = 0; i < n; i++) {
        const dx = (11 + 86 * Math.tan(angles[i])) * (focus ? FOCUS_SPREAD : 1);
        const offset = split ? 1.4 + i * .8 : i * .7;
        const x = i || split ? dx + offset : 0;
        const d = 'M' + offset + ' 94L' + x.toFixed(2) + ' 11';
        const ray = path(d, i ? fire : paper, (i ? 1.75 : 2.8 + power * .18) * (split ? .75 : 1));
        lines += x ? mirrors(ray) : ray;
      }
      lines = '<g transform="translate(108 0)" stroke-dasharray="9 8">' + s.track('stroke-dashoffset', [[0, 0], [100, -68]]) + lines + '</g>';
      for (const side of [-1, 0, 1]) foes += at(108 + side * 53, side ? 37 : 17, kite, .77);
    } else if (blue) {
      const dx = relay && focus ? 14 : 0;
      const d = 'M108 94L' + (108 + dx) + ' 5';
      lines = '<g opacity=".36">' + path(d, sky, beamRadius(power) * .86) + '</g>' + path(d, jade, 3.8);
      if (focus) lines += '<g>' + s.track('opacity', [[0, .2], [46, 1], [90, 1], [100, .2]]) + path(d, gold, 2.5) + '</g>';
      foes = at(108 + dx * .44, 54, kite, .75) + at(108 + dx * .86, 17, kite, .75);
    } else {
      const points = [[108, 60], [68, 35], [149, 30], [32, 14], [186, 59]];
      for (let i = 0; i < targets; i++) {
        const [x, y] = points[i], [from, start] = i === 0 ? [108, 94] : points[0];
        const dx = x - from, dy = y - start;
        const d = 'M' + from + ' ' + start + 'l' + (dx * .33 - 6) + ' ' + (dy * .42 - 4)
          + 'l' + (dx * .18 + 10) + ' ' + (dy * .13 + 5) + 'L' + x + ' ' + y;
        const size = focus && targets > 1 ? i ? 1.6 : 6 : 3.5;
        lines += path(d, violet, size) + path(d, paper, size * .36);
        foes += at(x, y, kite, .64);
      }
      lines = '<g>' + s.track('opacity', [[0,.75],[25,1],[53,.64],[82,1],[100,.75]]) + lines + '</g>';
    }
    let arrows = '';
    for (let i = 0; i < missile; i++) {
      arrows += path('M17 ' + (95 + i * 1.9) + 'Q' + (55 + i * 12) + ' 98 ' + (75 + i * 6) + ' 27', gold, 1.7);
    }
    if (arrows) lines += '<g transform="translate(108 0)" stroke-dasharray="6 22">' +
      s.track('stroke-dashoffset', [[0, 0], [100, -84]]) + mirrors(arrows) + '</g>';
    return '<figure><svg viewBox="0 0 216 125" aria-hidden="true" focusable="false"><g fill="none" stroke-linecap="round" stroke-linejoin="round">' +
      foes + lines + at(108, 101, ship, .86) + '</g></svg><figcaption>' + (focus ? '按住集中' : '松开集中') + '</figcaption></figure>';
  }
  return study(false) + study(true) + '<div><b>' + number + (missile ? ' · 追踪矢 ' + missile * 2 + ' 支' : '') + '</b><p>' + note + '</p></div>';
}

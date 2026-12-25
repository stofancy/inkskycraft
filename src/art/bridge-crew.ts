// 断桥一景里会动的小件：旗、断索、悬索、灯笼、桥工、拉人的绳。全部交给显卡画笔，每帧只提交坐标。
import { clamp, lerp, TAU } from '../core/math';
import type { Shapes, Tone, Vec } from '../gl/shapes';
import { PAL as P } from './style';
import { BREAK_TIME, coats, deckHeight, DECK, ease, GRIP_TIME, HAUL_TIME, LEFT, porterX, RIGHT, shielded, unit,
  type BridgeLifeline, type BridgeWarning, type PorterRetreat } from './rescue-bridge';

export const WARM: Tone = [1.05, .40, .055], TEAL: Tone = [.04, .92, .66], EMBER: Tone = [1.15, .15, .015];
const sun = '#ffdf92';

export function drawFlag(s: Shapes) {
  s.line([[714, 731], [704, 523]], '#4a3422', 5, 1, 3.6);
  s.flag(607, 519, 97, 80);
  s.oval(704, 522, 3.6, 5.4, '#c99a45');
}

/** 旧索断在桥桩上，松脱的一头还在晃。 */
export function drawBrokenCable(s: Shapes, t: number, length: number, right: boolean) {
  if (length <= 0) return;
  const m = right ? -1 : 1, x0 = right ? 686 : 214;
  const snap = 50 * Math.exp(-2.45 * t) * Math.sin(10 * t);
  const sway = Math.sin(t * 2.3 + (right ? 0 : 2)) * 9 + snap;
  const ex = 53 + sway, ey = (126 - Math.abs(snap) * .86) * length;
  const pts: Vec[] = [];
  for (let i = 0; i <= 12; i++) {
    const u = i / 12, b = 2 * u * (1 - u), c = u * u;
    pts.push([x0 + m * (b * 46 + c * ex), 701 + b * 34 * length + c * ey]);
  }
  s.save(); s.alpha *= length;
  s.rope(pts, '#9c8560', 4.2);
  const [x, y] = pts[12];
  for (let j = -2; j <= 2; j++) s.line([[x, y], [x + j * 3.4, y + 13 + 3 * Math.cos(j + t * 3)]], '#8a7350', 1.3, 0, .5);
  s.restore();
}

/** 落水的残木砸开的水圈和溅起的水珠。 */
export function drawSplash(s: Shapes, x: number, y: number, k: number, alpha: number) {
  const a = alpha * (1 - k);
  s.arc(x, y, 9 + k * 62, 1.6, [.62, .66, .58], a * .8, 0, 7, .17, 0, .5);
  s.arc(x, y, 4 + k * 34, 1.2, [.62, .66, .58], a * .5, 0, 7, .17);
  for (let i = 0; i < 5; i++) {
    const rise = k * (1 - k) * (30 + i * 31), dx = (i - 2) * k * 19;
    s.oval(x + dx, y - rise, 1.5, 3.4, '#f4ead0' + Math.round(120 * a).toString(16).padStart(2, '0'), (i - 2) * .3);
  }
}

export function drawWindow(s: Shapes, i: number, age: number, time: number) {
  const light = ease((age + .023) / .045);
  if (!light) return;
  const x = porterX(i, 1), k = light * (.92 + .08 * Math.sin(time * 9 + i * 3));
  s.save(); s.alpha *= light;
  for (let j = 0; j < 5; j++) for (const y of [635, 649, 698]) {
    const h = y === 649 ? 44 : 7, l = x - 11 + j * 10;
    s.quad([l, y], [l + 7, y], [l + 7, y + h], [l, y + h], '#f0b34ccc');
  }
  s.glow(x + 14, 672, 64, 92, WARM, .55 * k);
  // 灯火落在崖脚的水面上，被水纹扯碎。
  for (let j = 0; j < 7; j++) {
    const w = Math.sin(time * 2.4 + j * 4.7 + i);
    s.glow(x - 36 + w * 6, 908 + j * 9, 15 + w * 7, 2.6, WARM, .42 * (1 - j / 8), 0, 1.4);
  }
  s.restore();
}

/** 桥头的灯。没接通时垂到落笔的位置，桥通后收上杆头照路。hoist 从 0 到 1。 */
export function drawBankLamp(s: Shapes, side: -1 | 1, t: number, lit: number, touched: number, hoist: number) {
  const bank = side < 0 ? LEFT : RIGHT, post = bank + side * 21;
  const wind = Math.sin(t * 1.7 + side) * .030 + Math.sin(t * 2.9) * .012;
  // 被笔碰到的一瞬，灯先往后一荡。
  const kick = touched < 2 ? Math.exp(-3.2 * touched) * Math.sin(touched * 13) * .17 * side : 0;
  const swing = (wind + kick) * (1 - .6 * hoist);
  const armX = lerp(bank, post - side * 26, hoist), armY = lerp(668, 632, hoist), drop = lerp(DECK - 668, 34, hoist);
  const size = lerp(32, 20, hoist);
  s.line([[post, 700], [post - side * 1.5, armY - 9]], '#5b3c22', 5.4, 1, 4.2);
  s.line([[post - side * 1.5, armY - 4], [armX - side * 4, armY - 1]], '#5b3c22', 4, 1, 3);
  s.line([[post - side * 1.5, armY + 15], [lerp(post, armX, .55), armY + 1]], '#4a3019', 2.6, 1);
  const x = armX - Math.sin(swing) * drop, y = armY + Math.cos(swing) * drop;
  const top = size * 1.08;
  s.rope([[armX, armY], [x + Math.sin(swing) * top, y - Math.cos(swing) * top]], '#a98f63', 2.1);
  const flick = .93 + .10 * Math.sin(t * 7.3 + side) + .06 * Math.sin(t * 17.1 + side * 2);
  const power = flick * (1 + .9 * Math.exp(-3 * touched));
  const tone: Tone = [lerp(WARM[0], TEAL[0], lit), lerp(WARM[1], TEAL[1], lit), lerp(WARM[2], TEAL[2], lit)];
  s.glow(x, y + 2, size * 4.1, size * 3.9, tone, .34 * power, 0, 2.7);
  s.lantern(x, y, size, lit, bank * .01, power, swing);
  return [x, y, power] as const;
}

/** 栏杆：一排细桩，顶上一根绞绳。桥板落稳之前绳子跟着光头走，落稳后绷一下。 */
export function drawRail(s: Shapes, tops: readonly Vec[], feet: readonly Vec[], front: boolean) {
  const wood = front ? '#7a5230' : '#573a24';
  for (let i = 0; i < feet.length; i++) {
    s.line([feet[i], tops[i + 1]], wood, front ? 3.4 : 2.8, 1, front ? 2.7 : 2.2);
    s.oval(tops[i + 1][0], tops[i + 1][1], front ? 2.7 : 2.2, front ? 2.7 : 2.2, front ? '#d9ab52' : '#9a7434');
  }
  if (tops.length > 1) s.rope(tops, front ? '#c4a873' : '#8f7a55', front ? 3.6 : 3);
}

// 失足者举灯，右岸抛绳。没接通的一段是松的、暗的，笔拉到哪里，绳就亮着绷到哪里。
function lifeline(s: Shapes, tie: BridgeLifeline, t: number, x: number, y: number) {
  const { toX, toY, ready, pulledAt, until, tension, straining } = tie;
  if (pulledAt === undefined && t >= until) return;
  const pulled = pulledAt === undefined ? 0 : unit((t - pulledAt) / HAUL_TIME);
  const lit = ready || pulledAt !== undefined, reverse = tie.contacts === 2;
  const mid = (x + toX) * .5;
  const sag = (y + toY) * .5 + (lit ? Math.sin(pulled * TAU) * 8 : (1 - tension) * (35 + 6 * Math.sin(17 * t)));
  const at = (u: number): Vec => [
    (1 - u) ** 2 * x + 2 * u * (1 - u) * mid + u * u * toX, (1 - u) ** 2 * y + 2 * u * (1 - u) * sag + u * u * toY];
  s.save();
  s.alpha *= unit((1 - pulled) * 3);
  const all = Array.from({ length: 25 }, (_, i) => at(i / 24));
  s.rope(all, lit ? '#d9efcf' : '#c9a765', 5);
  const reach = lit ? 1 : tension;
  if (reach > 0) {
    const live = all.map((_, i) => at(reverse ? 1 - reach * i / 24 : reach * i / 24));
    s.line(live, '#a8ffe6', 2.2);
    for (let i = 0; i < 24; i += 2) s.glow(live[i][0], live[i][1], 21, 15, TEAL, .28);
    const [bx, by] = live[24];
    if (!lit) s.star(bx, by, 26, [.5, 2, 1.5], 1, t);
  } else {
    // 一点亮从桥工手里顺着松绳滑向右岸，看得出该往哪边拉。
    const u = (t * 1.9) % 1, [bx, by] = at(u);
    s.star(bx, by, 22, WARM, .9 * Math.sin(u * Math.PI), t);
  }
  for (const [cx, cy, bit] of [[x, y, 1], [toX, toY, 2]] as const) {
    s.save();
    if (bit === 1) s.alpha *= 1 - ease(pulled * 3);
    const hooked = lit || (tie.contacts & bit) !== 0;
    s.glow(cx, cy, 78, 74, hooked ? TEAL : WARM, .62 + .16 * Math.sin(t * 18));
    s.lantern(cx, cy, 21, hooked ? 1 : 0, bit, 1.35);
    s.restore();
  }
  if (pulledAt === undefined) {
    // 握力只剩这么多：一圈细光往回收，没有底圈。
    s.arc(x, y, 36, straining ? 2.6 : 2, straining ? [2.4, 1.5, .4] : [2.3, .52, .16], 1, -Math.PI / 2, TAU * unit((until - t) / GRIP_TIME));
  }
  s.restore();
}

// 还在试笔时桥工先支起半把油纸伞。墨墙接得住火球，伞面才完全撑开。
function shelter(s: Shapes, open: number, safe: boolean, t: number) {
  s.save();
  s.translate(17, -41);
  s.rotate(-.25 + .1 * (1 - open) + Math.sin(t * 8) * .036);
  const crown = -61 + 9 * (1 - open);
  s.line([[0, 3], [0, crown - 6]], P.ink, 4); s.line([[0, 3], [0, crown - 6]], P.gold, 2, 1);
  const rim = (i: number): Vec => [i * 13 * open, crown + 16 + Math.abs(i) * 2 + 18 * (1 - open)];
  const cap: Vec = [0, crown];
  const colors = safe ? ['#16705d', '#2c9e82', '#56d6ac'] : ['#925121', '#d88430', '#efb44f'];
  for (let i = -4; i < 4; i++) {
    const a = rim(i), b = rim(i + 1);
    const fold: Vec = [(a[0] + b[0]) * .5, (a[1] + b[1]) * .5 - 2.5];
    s.quad(cap, a, fold, b, colors[(Math.abs(i + 1) + 2) % 3]);
    s.line([a, fold, b], P.ink, 2.4);
    s.line([cap, a], '#ffe19b', .9);
    s.line([a, fold, b], safe ? '#beffdd' : sun, 1.4);
  }
  s.line([rim(-4), cap, rim(4)], P.ink, 2.2);
  s.oval(0, crown, 4, 2.6, sun);
  const [x, y] = rim(-4), tail = x - 5 + Math.sin(t * 12) * 4;
  s.line([[x, y], [tail, y + 14]], P.cinnabar, 1.8);
  s.oval(tail, y + 14, 2.5, 3, sun);
  s.restore();
}

// 错过拉绳时桥工抓住桥沿爬回去，手里的灯却坠入江中。这扇窗会一直暗着。
function lostLamp(s: Shapes, tie: BridgeLifeline, elapsed: number) {
  if (elapsed > 1.1) return;
  const fall = unit(elapsed / .63), water = 930;
  const x = tie.x + fall * 34, y = lerp(tie.y, water, fall * fall) - 66 * fall * (1 - fall);
  if (fall < 1) {
    s.glow(x, y, 62, 62, WARM, .8);
    s.lantern(x, y, 20 - 8 * fall, 0, 2, 1.2, fall * 3);
  } else {
    const k = unit((elapsed - .63) / .47);
    drawSplash(s, x, y, k, 1);
    s.glow(x, y, 80, 18, WARM, .9 * (1 - k));
  }
}

export interface TorsoArt { image(s: Shapes, i: number): void }

/** 桥工 i 的一副骨架：过桥、举灯看天、缩身护灯、撑伞、失足攀绳、上岸挂灯。落脚点始终取玩家画出的坡面。 */
export function drawPorter(s: Shapes, art: TorsoArt, i: number, t: number, crossing: number, pts: readonly number[],
  retreat?: PorterRetreat, warning?: BridgeWarning, lowering = 0, tug = 0) {
  const start = porterX(i, 0), finish = porterX(i, 1);
  const tie = retreat?.line;
  const caught = tie?.pulledAt;
  const pulled = caught === undefined ? 0 : unit((t - caught) / HAUL_TIME);
  const failed = !!retreat && (!tie || (caught === undefined && t >= tie.until));
  const elapsed = failed ? t - (tie?.until ?? retreat!.time) : 0;
  const fallen = tie ? ease((t - retreat!.time) / .13) * (1 - ease(elapsed / .21)) * (1 - ease(pulled * 2)) : 0;
  const trapped = !!tie && !failed && caught === undefined;
  const dropped = failed && !!tie;
  if (dropped) lostLamp(s, tie, elapsed);
  const hit = retreat ? porterX(i, retreat.crossing) : start;
  const go = porterX(i, crossing);
  const backSpeed = retreat ? Math.max(198, (hit - start) / Math.max(1, (1 - retreat.crossing) * 10 + .78)) : 0;
  const distance = failed ? Math.max(0, hit - start - backSpeed * Math.max(0, elapsed - .2)) : lerp(hit, go, retreat ? ease(pulled) : 1) - start;
  const x = start + distance - 34 * fallen;
  const deck = deckHeight(pts, x);
  const air = Math.sin(pulled * Math.PI);
  const y = deck + Math.min(87, 868 - deck) * fallen * (1 - .22 * (tie?.tension ?? 0)) - 44 * air;
  const walking = unit(Math.min(distance, finish - x) / 23) * (1 - fallen) * (1 - air);
  const stride = distance * TAU / (failed ? -88 : 74) + i * 1.2;
  const arrival = crossing - .74 - i * .11;
  // 先举灯抬头看火球从哪边来，快到头顶才缩身护住灯。
  const look = warning && !warning.ward ? ease(warning.elapsed / .3) * (1 - ease((warning.elapsed - warning.windup * .92) / .32)) : 0;
  const brace = warning ? Math.max(warning.ward ? ease((warning.elapsed - (warning.wardAt ?? 0)) / .13) : 0,
    ease((warning.elapsed - warning.windup * .92) / .32)) : ease(lowering / .23);
  const protect = failed ? 1 : brace * (1 - unit(air));
  const lift = retreat || warning ? 0 : ease((arrival + .024) / .043) * (1 - protect);
  const release = lift * ease((arrival - .016) / .025);
  const bow = lift * Math.sin(Math.PI * unit((arrival - .036) / .045));
  const salute = i === 1 ? ease((arrival - .044) / .019) * release : 0;
  const duck = failed ? Math.max(unit(elapsed * 12) * unit(2.6 - elapsed * 10), unit((44 - distance) / 44) * unit(elapsed * 6)) : 0;
  const safe = !!warning && shielded(warning);
  const shade = warning?.ward ? ease((warning.elapsed - (warning.wardAt ?? 0)) / .13) : 0;
  const fear = warning && !safe ? Math.sin(warning.elapsed * 12) : 0;
  const sway = Math.sin(3 * t + i * 2.2);
  const idle = (retreat ? 1 - ease(elapsed / .22) : 1) * unit((.02 + i * .11 - crossing) / .02);
  const hail = idle * ease((t - BREAK_TIME - .08) / .52);
  const wave = idle * ease((t - .17) / .44) * (.5 + .5 * Math.sin(t * 4.7 + i * 1.7));
  const flinch = idle * Math.sin(Math.PI * unit((t - BREAK_TIME + .08) / .56));
  const facing = (failed && elapsed > .22 || release > .99 && arrival > .045) ? -1 : 1;
  const scale = [1.32, 1.25, 1.26][i];
  s.save(); s.translate(x, y);
  s.oval(0, deck - y + 1, 20 * (1 - .5 * air), 4, '#0d0806b0', 0, .7);
  s.scale(facing * scale, scale);
  const bounce = walking * Math.cos(stride * 2) * 2 + sway * .6;
  const hip = -27 + bounce + 12 * duck + 5 * protect + 6 * flinch;
  for (const d of [1, -1]) {
    const swing = Math.sin(stride) * d;
    const sx = lerp(d * 7, swing * 14, walking) - d * 7 * fallen * Math.sin(t * 19) - air * (9 + 6 * d);
    const slope = clamp((deckHeight(pts, x + sx * facing * scale) - deck) / scale, -9, 8);
    const sy = slope - walking * Math.max(0, d * Math.cos(stride)) * 10 - air * (6 + d * 4);
    const knee: Vec = [sx * .53 + 4 + duck * 7 + Math.max(0, -sy * .55), hip * .5 + sy * .6 - duck * 7];
    const foot: Vec = [sx, sy - 2];
    s.line([[0, hip], knee, foot], P.ink, 8);
    s.line([[0, hip], knee], P.ink, 11);
    s.line([[0, hip], [knee[0] - 1, knee[1]]], d === 1 ? '#5d4d40' : '#40372f', 6, .6);
    s.line([knee, [sx, sy - 5]], '#c1aa86', 3, .5);
    s.line([foot, [sx + 5, sy - 2]], P.ink, 5);
  }
  const tilt = (failed ? .3 : .13) * walking + .43 * bow + .44 * duck + (safe ? .05 : .23) * protect - .18 * flinch - .14 * fallen - .12 * air + .25 * tug - .30 * look;
  const carryX = lerp(lerp(25 + 3 * Math.sin(stride) * walking - 8 * hail + 16 * tug, 22, protect), 27, look);
  const carryY = lerp(lerp(-53 + walking * 10 + 3 * sway + bounce - 24 * hail - (i === 0 ? 16 : 9) * wave, hip - 8, protect), hip - 51 + 2 * fear, look);
  const lx = lerp(lerp(carryX, tie ? (tie.x - x) / scale : 0, fallen), (16 + 2 * sway) * facing / scale, lift);
  const ly = lerp(lerp(carryY, (tie ? (tie.y - y) / scale : 0), fallen), (640 - deck) / scale, lift);
  const bright = safe ? TEAL : warning ? EMBER : WARM;
  const glow = warning ? 52 + fear * 6 : 40 + lift * 14 + bow * 15 + wave * 8;
  if (!dropped) s.glow(lx, ly - 2, glow, glow, bright, (failed ? .16 : warning ? .60 : .30) + .1 * wave + .15 * lift);
  const arm = (side: number, wrist: Vec) => {
    const shoulder: Vec = [side * 4 + Math.sin(tilt) * 18, hip - Math.cos(tilt) * 18];
    const elbow: Vec = [lerp(shoulder[0], wrist[0], .5) + side * 5, lerp(shoulder[1], wrist[1], .5) + 6];
    s.line([shoulder, elbow, wrist], P.ink, 10);
    s.line([shoulder, elbow], coats[i], 7, .6);
    s.line([elbow, wrist], '#d7ae79', 5, .5);
    s.oval(wrist[0], wrist[1], 3.3, 3.6, P.paper2);
  };
  const swing = Math.sin(stride) * walking * facing;
  const reach = trapped ? 1 : fallen;
  const ask = i === 2 ? wave : unit(wave * .45 + release);
  // 看火球时另一只手搭在额前。
  const handX = lerp(lerp(-12 - 12 * swing + 17 * bow, -14 + Math.sin(t * 11) * 9, ask), 9, look);
  const handY = lerp(lerp(hip + 2 + 4 * swing - 12 * bow, -69, ask), hip - 35, look);
  if (!reach && !salute && !warning?.ward && look < .4 && (protect <= 0 || failed)) arm(-1, [handX, handY]);
  s.save();
  s.translate(0, hip); s.rotate(tilt);
  const scarf: Vec[] = [[-5, -23], [-18, -21 + 4 * sway], [-28, -16 + 6 * Math.sin(t * 6 + i)]];
  s.line(scarf, P.ink, 5.4, 0, 3.6);
  s.line(scarf, i ? P.paper3 : P.cinnabar, 3.7, .4, 2);
  art.image(s, i);
  s.restore();
  if (reach) arm(-1, [lerp(handX, -17, reach), lerp(handY, Math.min(-38, (deck - y + 4) / scale), reach)]);
  if (salute) arm(-1, [lerp(handX, 17, salute), lerp(handY, hip - 13, salute)]);
  if (look >= .4 && !reach) arm(-1, [handX, handY]);

  // 提灯杆挑上檐钩。灯已经挂好时转回望向桥对面，空手招呼仍在半途的人。
  const gripX = lerp(Math.min(lx - 8, 24), lx + 5, lift), gripY = Math.max(-67, ly - 2);
  const lamp = warning ? 12 + .5 * fear : 9.4 + lift * 1.9 + wave * 1.1;
  if (!dropped && release < 1) {
    s.save(); s.alpha *= 1 - release;
    const pole: Vec[] = [[gripX, gripY + 2], [gripX, ly - 18], [lx, ly - 18], [lx, ly - lamp]];
    s.line(pole, P.ink, 3.2); s.line(pole, '#b08a4c', 1.5, .7);
    s.restore();
  }
  const rally = ease((arrival - .046) / .034) * release;
  const palmX = lerp(14 - 5 * bow + 7 * rally, 18, salute);
  const palmY = lerp(hip + 1 - 12 * bow - rally * (25 + 9 * sway), hip - 10, salute);
  arm(1, [lerp(gripX, palmX, release), lerp(gripY, palmY, release)]);
  if (!dropped) {
    s.save();
    if (failed) s.alpha *= 1 - .7 * unit(elapsed * 3);
    s.lantern(lx, ly, lamp, safe ? 1 : 0, i + 1, (failed ? .4 : 1.15) + .5 * lift, .10 * sway + .16 * fear);
    s.restore();
  }
  if (warning?.ward) {
    shelter(s, safe ? .56 + .44 * shade : .22 + .34 * shade, safe, t);
    arm(-1, [17, -41]);
  } else if (protect > 0 && !failed && look < .4) arm(-1, [lerp(handX, lx - 4, protect), lerp(handY, ly + 8, protect)]);
  s.restore();
  if (tie && !failed) lifeline(s, tie, t, x + lx * scale, y + ly * scale);
}

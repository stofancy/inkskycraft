// 「一笔」：执笔后方向输入控制笔尖，鼠标可独立拖画。松开时划线为斩，闭环为封。
import { clamp, closingPoint, dist2, extractLoops, pointInPoly, polyArea, polyBounds, segDist2, TAU } from '../core/math';
import { OPS } from '../core/ops';
import { CURVES } from '../ui/motion';
import { BrushColors } from './brush-colors';
import { BrushPaths } from './brush-paths';
import { identifyStroke, type BrushForm } from './brush-shape';
export type { BrushForm };
import { firstArtOrigin } from '../art/first-art';
import { PK } from '../gl/particles';
import type { Renderer } from '../gl/renderer';
import { RS } from '../gl/ribbons';
import { inkStroke } from '../gl/ink-stroke';
import { brushImpact, cutPower, salvoTarget, type Enemy } from './enemy';
import type { World } from './world';
import type { BossActor } from '../stages/boss-kit';
import { BANKS, DECK } from './ink-trial';
import { PLAY_H, PLAY_W } from '../types';

const INK_PER_UNIT = 1 / 2600;
const STEP = 7;
const HALF_W = 18;

interface Stroke { pts: number[]; spds: number[]; pools?: number[]; t: number; dur: number; dry?: boolean }
/** 没墨的那一段画得这么淡。 */
const DRY = .6;
interface Stamp { x: number; y: number; scale: number; t: number; rot: number; reduced: boolean; brief: boolean }

export class Brush {
  static readonly SLOW = .25;
  active = false;
  pts: number[] = [];
  /** 保留最近一笔，供两次逻辑帧间完成拖画时读取。 */
  released: readonly number[] = [];
  /** 与 pts 逐点对应的运笔速率（px/s），用于速度压感：快细飞白、慢粗浓墨。 */
  private spds: number[] = [];
  /** 只有停笔的采样点存蓄墨量。落在纸上的墨池随同这一笔留下。 */
  private pools: number[] = [];
  private movedAt = 0;
  private t = 0;
  private pointer: number | null = null;
  private sampleTime = 0;
  private nibX = 0;
  private nibY = 0;
  private awaitingDirection = false;
  private guideRadius = 0;
  private intercept?: [number,number,number];
  private startInk = 0;
  /** 这一笔花了多少墨，前多少个点有墨，是否碰到了机关或救援目标。 */
  private spent = 0;
  private wet = Infinity;
  private waived = false;
  private quietIn = 0;
  private graceCooldown = 0;
  private sawWetCut = false;
  private strokes: Stroke[] = [];
  stamps: Stamp[] = [];
  private readonly motionPreference = matchMedia('(prefers-reduced-motion: reduce)');
  get reducedMotion(): boolean { return this.motionPreference.matches; }
  /** 本关封印计数（结算用）。 */
  sealed = 0;

  readonly colors: BrushColors;
  readonly paths: BrushPaths;
  lastForm: BrushForm | null = null;
  constructor(readonly w: World) {
    this.colors = new BrushColors(w);
    this.paths = new BrushPaths(w);
  }

  /** 笔尖的方向。双摇杆手柄用右摇杆，其他情况借用飞行方向。 */
  get aim(): { readonly x: number; readonly y: number } {
    const inp = this.w.input;
    return inp.pen ?? { x: inp.axisX, y: inp.axisY };
  }

  /** 玩家移动先于笔迹更新，按下的首帧也要把方向交给画笔。右摇杆和指针运笔时照常飞行。 */
  get steering(): boolean {
    return this.pointer === null && !this.w.input.pen && (this.active || (this.requested() && this.canStart()));
  }

  private get timeLeft() {
    return (this.w.trial ? 8 : this.w.progression.brushMods.maxTime) - this.t;
  }

  /** 扣除收笔时限后，笔尖还能等待的战斗秒数。 */
  get holdBudget() {
    return Math.max(0, this.timeLeft) * Math.min(Brush.SLOW, this.w.mantra.timeScale);
  }

  /** 墨尽了还能接着画，只推得动机关、救得了人。灯阵比的就是省墨，照旧。 */
  private get lasting() { return OPS.on && !this.w.race; }
  /** 正在画没墨的那一段。时间不再放慢，免得空笔白换慢动作。 */
  get dry() { return this.active && this.lasting && (this.wet < Infinity || this.w.player.ink <= 0); }

  /** 这一笔碰到了首领机关或救援目标，墨全数还回来。画着就碰到的，等收笔再还。 */
  landed(): void {
    if (!OPS.on) return;
    if (this.active) { this.waived = true; return; }
    const p = this.w.player;
    p.ink = Math.min(1, p.ink + this.spent);
    this.spent = 0;
  }

  /** 拦火球、斩追兵要靠笔锋本身，收笔时先认出来，整笔都按有墨算。 */
  private rescues(pts: number[]): boolean {
    const path = this.w.bridge?.firePath;
    if (path) for (let i = 0; i < pts.length; i += 2) {
      if (segDist2(pts[i], pts[i + 1], path.x0, path.y0, path.x, path.y) < 40 ** 2) return true;
    }
    return this.w.enemies.some(e => !e.dead && e.data.cue === 'pursuit' && !e.data.boarding &&
      (e.data.chasers as Enemy[]).some(n => !n.dead && this.crosses(n, pts)));
  }

  private requested(): boolean {
    const inp = this.w.input;
    return inp.pressed('brush') || !!(inp.buffered?.('brush', 110) && inp.down('brush'));
  }

  get interceptGuide() {
    return this.active && this.awaitingDirection && this.pointer===null ? this.intercept : undefined;
  }

  // 只在松开方向后起笔时预览。笔尖在弹道前停住，仍要自己横推和收笔。
  private incomingLine(): [number,number,number] | undefined {
    const {player,bullets}=this.w;
    let nearest: typeof bullets.list[number] | undefined;
    for (const shot of bullets.list) {
      if (!shot.counter || shot.counter.kind==='drum' || shot.dead || shot.warning || shot.hard ||
          shot.dy<.45 || shot.y<85 || shot.y>player.y-125 || (nearest && nearest.y>=shot.y)) continue;
      nearest=shot;
    }
    if (!nearest) return;
    const y=Math.min(player.y-64,nearest.y+110);
    const x=nearest.x+(y-nearest.y)*nearest.dx/nearest.dy;
    if (x<14 || x>886) return;
    const half=nearest.counter?.kind==='coil' ? 176 : 90;
    return [Math.max(12,x-half),Math.min(888,x+half),y];
  }

  // 首笔与场上范本相同，反推摇杆可从另一端落笔。
  private penOrigin(): [number, number, number?] {
    const { trial, bridge, player, enemies } = this.w, aim = this.aim;
    const left = aim.x < 0;
    if (this.active && this.intercept && Math.abs(aim.x)>Math.abs(aim.y)) {
      return [this.intercept[left?1:0],this.intercept[2]];
    }
    this.intercept=undefined;
    const lane=this.w.reply?.line;
    if (lane) return [lane[left?1:0],lane[2]];
    const order=this.w.nine?.order;
    if (order && !aim.x && !aim.y) return [order.x, order.y-order.r, order.r];
    if (trial?.kind === 'bridge' || (bridge && bridge.plan.resolved < 0)) {
      return [BANKS[left ? 1 : 0], DECK];
    }
    if (trial?.kind === 'cut') {
      const len = Math.hypot(aim.x, aim.y);
      return len ? [trial.x - aim.x * 175 / len, trial.y - aim.y * 175 / len] : [trial.x, trial.y + 175];
    }
    if (trial) return [trial.x, trial.y - 135, 135];
    const lamp = this.w.race?.penOrigin(left);
    if (lamp) return lamp;
    const line = bridge?.lifeline;
    if (line) return left ? [line.toX, line.toY] : [line.x, line.y];
    const path = bridge?.firePath;
    if (path) {
      // 起笔跟随火球的剩余弹道，向左推时从右端落笔。
      const x = (path.x0 + path.x) / 2 + (left ? 155 : -155);
      return [clamp(x, 20, PLAY_W - 20), (path.y0 + path.y) / 2];
    }
    const ring = !!this.w.input.pen && !aim.x && !aim.y;
    for (const e of enemies) {
      if (e.dead) continue;
      const d = e.data;
      if (d.cue === 'nine') {
        const target = d.tell?.kind==='lion' || d.tell?.kind==='coil' ? e : d.tell?.echo as Enemy | undefined;
        if (target && !target.dead) return [target.x,target.y-90,90];
      }
      const pen = d.cue === 'paper' && (d.paperPen ?? d.pillarPen ?? d.perchPen);
      if (pen) return pen(left);
      const own = (d.actor as BossActor | undefined)?.pen?.(left);
      // 首领战里单按 RT，圈住自己身边的弹；推着右摇杆才去动机关。
      if (own && (own.length > 2 || !ring)) return own;
      if (d.cue === 'firstArt') return firstArtOrigin(this.w, left);
      if (d.cue === 'convoy' && d.axle) return [left ? d.axle.right : d.axle.left, d.axle.y];
      if (d.cue === 'gate') {
        const other = enemies.find(n => !n.dead && n !== e && n.data.cue === 'gate');
        const x = other && (left ? other.x > e.x : other.x < e.x) ? other.x : e.x;
        return [x + (left ? 72 : -72), e.y];
      }
      if (d.cue === 'rope') return [(e.x + d.boatX) / 2, e.y + (aim.y < 0 ? 135 : -135)];
      if (d.cue === 'riverSeal') return [e.x, e.y - 100, 100];
      if (d.cue === 'pursuit' && !d.boarding) {
        // 两只追兵从左右向中间收网，先清掉一只也能从另一只外沿起笔。
        const live = (d.chasers as Enemy[]).filter(n => !n.dead);
        const first = left ? live.at(-1) : live[0];
        if (first) return [first.x + (left ? 1 : -1) * (first.radius + HALF_W), first.y];
      }
      if (d.cue !== 'lightning' || d.progress > 0) continue;
      if (d.storm === 'link') return [d.lines[left ? 1 : 0], e.y];
      if (d.storm === 'seal') return [e.x, e.y - 100, 100];
    }
    if (!this.active && !aim.x && !aim.y && !this.w.fightingBoss &&
        !this.w.reply && !this.w.race && !this.w.nine && !bridge) {
      this.intercept=this.incomingLine();
      if (this.intercept) return [this.intercept[0],this.intercept[2]];
    }
    return this.w.input.pen ? this.stickOrigin(ring) : [player.x, player.y];
  }

  /** 手柄没有光标。推摇杆时把笔放到目标背后，往哪推就从它身上划过去；单按 RT 则沿一圈走笔。 */
  private stickOrigin(ring: boolean): [number, number, number?] {
    const { player: p, enemies, bullets } = this.w, { x: dx, y: dy } = this.aim;
    if (ring && this.w.fightingBoss) return [p.x, Math.max(20, p.y - 130), 130];
    // 弹已经到跟前时横推，墨墙横在机头前面。
    if (!ring && Math.abs(dx) > Math.abs(dy) * 1.5 && bullets.list.some(b => !b.dead && !b.hard && !b.warning &&
        b.y < p.y && (b.x - p.x) ** 2 + (b.y - p.y) ** 2 < 210 ** 2)) {
      return [clamp(p.x - Math.sign(dx) * 125, 12, PLAY_W - 12), Math.max(20, p.y - 85)];
    }
    let target: Enemy | undefined, best = Infinity;
    for (const e of enemies) {
      if (!this.w.targetable(e) || e.y < 20 || e.y > PLAY_H - 40 || e.x < 0 || e.x > PLAY_W) continue;
      const d = dist2(e.x, e.y, p.x, p.y);
      if (d < best) { best = d; target = e; }
    }
    if (!target) return [p.x, p.y];
    if (ring) {
      const r = clamp(target.radius + 60, 95, 150);
      return [target.x, Math.max(20, target.y - r), r];
    }
    const m = Math.hypot(dx, dy), back = Math.min(120, target.radius + 60);
    return [clamp(target.x - dx / m * back, 12, PLAY_W - 12), clamp(target.y - dy / m * back, 20, PLAY_H - 12)];
  }

  get tracing(): boolean {
    return this.active && this.awaitingDirection && this.guideRadius > 0;
  }

  update(realDt: number): void {
    this.graceCooldown = Math.max(0,this.graceCooldown-realDt);
    const w = this.w, p = w.player, inp = w.input;
    if (!this.active) {
      if (this.requested()) {
        if (this.canStart()) {
          inp.consume?.('brush');
          this.start(...this.penOrigin());
          this.awaitingDirection = !this.aim.x && !this.aim.y;
        } else if (p.alive && inp.pressed('brush')) {
          w.audio.sfx('menu_back', { vol: 0.5 });
        }
      }
    }
    if (this.active) {
      this.t += realDt;
      if (this.pointer === null && inp.down('brush')) {
        const aim = this.aim;
        // 先按住 C 或扳机时只预览默认端点。第一次推方向再定起点，不补一条跨屏笔迹。
        if (this.awaitingDirection && (aim.x || aim.y)) {
          this.awaitingDirection = false;
          if (this.pts.length === 2) {
            const [x, y] = this.penOrigin();
            this.pts[0] = this.nibX = x;
            this.pts[1] = this.nibY = y;
          }
        }
        if (this.tracing) {
          // 按住不推方向才沿范本走笔。笔锋停在起点等松手，中途推方向可从当前笔尖续画。
          const radius = this.guideRadius;
          const a = clamp((this.t - .22) * 720 / radius, 0, TAU);
          this.nibX = this.pts[0] + Math.sin(a) * radius;
          this.nibY = this.pts[1] + (1 - Math.cos(a)) * radius;
        } else {
          const step = (inp.down('focus') ? 260 : inp.pen ? 900 : 700) * realDt;
          this.nibX = clamp(this.nibX + aim.x * step, 8, PLAY_W - 8);
          this.nibY = clamp(this.nibY + aim.y * step, 8, PLAY_H - 8);
        }
        this.append(this.nibX, this.nibY, realDt);
      }
      const dwell = this.t - this.movedAt - .075;
      if (this.active && dwell > 0) {
        this.pools[(this.pts.length >> 1) - 1] = 1 - Math.exp(-dwell * 6.5);
      }
      if (this.quietIn > 0 && (this.quietIn -= realDt) <= 0) w.audio.setBrushLoop?.(true, 0);
      // 球停在笔上时留足主动收笔的时间。超时等球继续飞，不能由自动收笔替玩家展翼。
      const expired = this.timeLeft < 0 && w.bridge?.attack?.ward !== 'caught';
      if (this.tracing && (!p.alive || expired)) this.interrupt();
      else if ((this.pointer === null && !inp.down('brush')) || expired || !p.alive) this.release();
    }
    let sw = 0;
    for (let i = 0; i < this.strokes.length; i++) {
      const s = this.strokes[i];
      s.t += realDt;
      if (s.t < s.dur) this.strokes[sw++] = s;
    }
    this.strokes.length = sw;

    let stw = 0;
    for (let i = 0; i < this.stamps.length; i++) {
      const s = this.stamps[i];
      s.t += realDt;
      if (s.t < (s.brief ? .85 : 1.6)) this.stamps[stw++] = s;
    }
    this.stamps.length = stw;
    this.colors.update(realDt, this.w.dt);
    this.paths.update(this.w.dt);
  }

  private canStart(): boolean {
    const { player: p, progression, trial } = this.w;
    return !this.w.stageSealed && !this.w.inheriting && !this.active && (trial ? trial.resolved < 0 : !this.w.awaitingSeal) && p.alive && p.entering <= 0 &&
      p.deathbombT <= 0 && p.bombT <= 0 && p.ink >= progression.brushMods.minInk;
  }

  pointerDown(id: number, x: number, y: number, time = 0): boolean {
    if (!this.canStart()) return false;
    this.pointer = id;
    this.sampleTime = time;
    this.start(x, y);
    return true;
  }

  pointerMove(id: number, x: number, y: number, end = false, time = 0): void {
    if (this.pointer !== id) return;
    const before = this.pts.length;
    this.append(x, y, time > this.sampleTime ? (time - this.sampleTime) / 1000 : 1 / 60);
    // 过滤掉微小抖动后，压感和摩擦声都从上一个真正落下的点算速度。
    if (this.pts.length !== before) this.sampleTime = time;
    if (end && this.active) this.release();
  }

  cancelPointer(id: number): void {
    if (id === this.pointer) this.interrupt();
  }

  interrupt(): void {
    if (!this.active) return;
    this.w.player.ink = Math.max(this.startInk, this.w.player.ink);
    this.cancel();
  }

  private append(x: number, y: number, dt: number): void {
    const w = this.w, p = w.player;
    const n = this.pts.length;
    const lx = this.pts[n - 2], ly = this.pts[n - 1];
    const d = Math.hypot(x - lx, y - ly);
    const speed = dt > 1e-4 ? d / dt : 0;
    if (d < STEP) return;
    this.movedAt = this.t;
    this.quietIn = .08;
    w.audio.setBrushLoop?.(true, speed);
    // 快速拖画可能只有首尾两个事件，按距离补齐中间的判定点。
    const cost = INK_PER_UNIT * w.progression.brushMods.costScale;
    const free = this.lasting, reach = free ? d : Math.min(d, p.ink / cost);
    const count = Math.ceil(reach / 16);
    const inked = free && this.wet < Infinity ? 0 : Math.min(d, p.ink / cost);
    if (free && this.wet === Infinity && inked < d) this.wet = (n >> 1) + Math.floor(count * inked / d);
    for (let i = 1; i <= count; i++) {
      const f = i / count * reach / d;
      const px = lx + (x - lx) * f, py = ly + (y - ly) * f;
      this.pts.push(px, py);
      this.spds.push(speed);
      // 散墨带着行笔惯性向外飞。沿用上一版的随机采样次数，避免扰动战斗随机序列。
      if (this.pts.length % 6 === 0) {
        const roll = Math.random();
        const spray = (roll < .5 ? -1 : 1) * (150 + Math.abs(roll - .5) * 300);
        const lead = Math.min(165, speed * .15);
        const vx = ((ly - y) * spray + (x - lx) * lead) / d;
        const vy = ((x - lx) * spray + (y - ly) * lead) / d;
        const size = 3 + 7 * roll * roll;
        w.r.partHigh.emitRaw(px, py, vx, vy, .66, 5, 60, size, size * .51, 0, 0,
          .008, .012, .012, .93, .035, .05, .05, PK.Ink);
      }
    }
    this.spent += inked * cost;
    p.ink = Math.max(0, p.ink - (free ? inked : d) * cost);
    // 收到灯的这段墨已经用掉，之后暂停或中断只退剩下那段。
    if (w.race && count && w.race.sweep(lx, ly, this.pts[this.pts.length-2], this.pts[this.pts.length-1])) this.startInk = p.ink;
    if ((p.ink <= 0 && !free) || this.pts.length > 1200) this.release();
  }

  private start(x: number, y: number, guideRadius = 0): void {
    this.w.trial?.begin();
    this.w.bridge?.plan.begin();
    this.active = true;
    this.t = 0;
    this.nibX = x;
    this.nibY = y;
    this.guideRadius = guideRadius;
    this.startInk = this.w.player.ink;
    this.spent = 0;
    this.wet = Infinity;
    this.waived = false;
    this.quietIn = 0;
    this.pts = [x, y];
    this.w.nine?.startStroke(this.pts);
    this.spds = [0];
    this.pools = [];
    this.movedAt = 0;
    this.w.audio.sfx('brush_start', this.w.race ? { vol: .38 } : undefined);
    this.w.audio.sfx('bullet_time', { vol: 0.45 });
    this.w.audio.setBrushLoop?.(true, 0);
  }

  cancel(): void {
    this.intercept=undefined;
    this.quietIn = 0;
    this.pointer = null;
    this.active = false;
    this.pts = [];
    this.spds = [];
    this.pools = [];
    this.w.audio.setBrushLoop?.(false);
  }

  /** 不够成笔的触点既不出招，也不先画出借招的路线。 */
  get hasStroke(): boolean { return this.pts.length >= 8; }

  private release(): void {
    if (!this.active) return;
    this.intercept=undefined;
    this.quietIn = 0;
    this.pointer = null;
    this.active = false;
    this.w.audio.setBrushLoop?.(false);
    const { hasStroke } = this;
    let { pts, spds, pools } = this;
    this.pts = [];
    this.spds = [];
    this.pools = [];
    const trial = this.w.trial;
    if (trial && !trial.submit(this.w, pts)) return;
    const raid = this.w.bridge;
    if (raid?.waiting) {
      // 点灯、短笔也给出重画提示。没有连通两岸的笔迹不能成为战斗墨墙。
      raid.tryBuild(pts);
      if (raid.waiting) return;
      this.landed();
    }
    if (this.waived || trial || (OPS.on && this.rescues(pts))) {
      this.wet = Infinity;
      this.landed();
    }
    if (!hasStroke) return;
    this.released = pts;
    const wet = this.wet * 2 < pts.length ? this.wet : 0;
    if (wet) {
      // 没墨的那一段只留淡痕，不斩敌也不拦弹。
      const from = Math.max(0, wet - 1);
      this.strokes.push({ pts: pts.slice(from * 2), spds: spds.slice(from), t: 0, dur: .5, dry: true });
      if (wet < 4) { this.w.audio.sfx('brush_release', { vol: .4 }); return; }
      pts = pts.slice(0, wet * 2);
      spds = spds.slice(0, wet);
      pools = pools.slice(0, wet);
    }
    this.strokes.push({ pts, spds, pools, t: 0, dur: 0.9 });
    if (trial?.kind === 'bridge' || trial?.kind === 'cut') return;
    this.resolve(pts, spds, pools);
    if (trial?.kind === 'seal') this.w.clearBullets(true);
  }

  /** 运笔预览和松手判定共用整段笔迹，快速甩笔穿过炮台也算命中。 */
  crosses(e: Enemy, pts = this.pts, width = this.w.progression.brushMods.width): boolean {
    const rr = ((e.data.brushRadius ?? e.radius) + width) ** 2;
    for (let i = 2; i < pts.length; i += 2) {
      if (segDist2(e.x, e.y, pts[i - 2], pts[i - 1], pts[i], pts[i + 1]) <= rr) return true;
    }
    return false;
  }

  /** 仍要追打的目标留在圈内。收笔即确定印位，避免印章跟着移动的弱点跳来跳去。 */
  private stampPlacement(cx: number, cy: number, size: number, box: ReturnType<typeof polyBounds>) {
    const { enemies, player, bullets } = this.w;
    const targets = enemies.filter(e => !e.dead && e.hp > 0 && (!e.data.decorative || e.data.weakLabel || e.data.cue));
    const gap = (x: number, y: number) => {
      let space = Math.max(Math.abs(x - player.x), Math.abs(y - player.y)) - 55;
      for (const e of targets) {
        const marked = e.data.weakLabel || e.data.cue;
        const r = clamp(e.radius * Math.max(Math.abs(e.scaleX), Math.abs(e.scaleY)) + 10, marked ? 88 : 40, 112);
        const dx = Math.abs(x - e.x), dy = y - e.y;
        space = Math.min(space, Math.max(dx, Math.abs(dy)) - r);
        // 「射击实珠」等贴在目标下方，圈画偏了也按目标的位置保留空间。
        if (marked) space = Math.min(space, Math.max(dx - 108, Math.abs(dy - 108) - 28));
      }
      return space;
    };
    // 印面半宽 112，留出旋转和弹簧缩放的余量。单纯清场沿用原来的大印。
    const scale = this.w.fightingBoss ? .32 : clamp(size / 256 * 1.2, .35, 1.5);
    if (gap(cx, cy) >= 128 * scale) return { x: cx, y: cy, scale };

    const small = clamp(size / 640, .28, .35), half = 128 * small;
    let best = -Infinity, x = cx, y = cy;
    // 先试圈下角，再试提示下方、上角与更外侧。向上时错开「封 ×N」与顶部血条。
    for (const [dx, dy] of [[100, 90], [75, 140], [145, -90], [175, 215], [220, -165]]) for (const side of [1, -1]) {
      const px = cx + side * Math.max(dx, (box.maxX - box.minX) * .38);
      const py = cy + Math.sign(dy) * Math.max(half + Math.abs(dy), (box.maxY - box.minY) * .38);
      if (px < half || px > PLAY_W - half || py < 86 + half || py > PLAY_H - half) continue;
      const space = gap(px, py);
      if (space > best) { best = space; x = px; y = py; }
      if (space < half) continue;
      if (this.stamps.some(s => Math.max(Math.abs(px - s.x), Math.abs(py - s.y)) < 128 * s.scale + half)) continue;
      if (bullets.list.some(b => !b.dead && Math.max(Math.abs(px - b.x), Math.abs(py - b.y)) < b.radius + half)) continue;
      return { x: px, y: py, scale: small };
    }
    return { x, y, scale: small };
  }

  private resolve(pts: number[], spds: number[], pools: number[]): void {
    const w = this.w;
    const n = pts.length >> 1;
    w.audio.sfx('brush_release');

    const bb = polyBounds(pts);
    const { width: bw, sealDuration } = w.progression.brushMods;
    // 收笔后留出重新接管飞行的时间。连续涂划不能把这一小段护身接成永久无敌。
    const span = Math.hypot(bb.maxX - bb.minX, bb.maxY - bb.minY);
    if (!w.trial && w.player.alive && span >= 120 && !this.graceCooldown) {
      this.graceCooldown = .9;
      w.player.invuln = Math.max(w.player.invuln, .3);
    }

    // ---- 斩：先做笔画总 AABB 粗筛，再逐段检测 ----
    let slashed = 0, erased = 0;
    const hitSet = new Set<Enemy>();
    const enemies = w.enemies;
    for (let ei = 0; ei < enemies.length; ei++) {
      const e = enemies[ei];
      if (!w.targetable(e)) continue;
      const pad = (e.data.brushRadius ?? e.radius) + bw;
      if (e.x + pad < bb.minX || e.x - pad > bb.maxX || e.y + pad < bb.minY || e.y - pad > bb.maxY) continue;
      if (this.crosses(e, pts, bw)) hitSet.add(e);
    }
    const bl = w.bullets.list;
    // ---- 封：使用共享 extractLoops（忽略小毛刺，支持首尾与前段磁吸闭合） ----
    const loops = extractLoops(pts, 1500, 120);
    // 牵回笔下的掉落。现有的「一笔揽星」仍可隔空收走其余道具。
    if (!w.trial) {
      let collected = 0;
      for (const it of w.items.list) {
        if (it.homing || it.dead || it.kind === 'gold') continue;
        const pad = bw + 24;
        if (it.x < bb.minX - pad || it.x > bb.maxX + pad || it.y < bb.minY - pad || it.y > bb.maxY + pad) continue;
        let hit = loops.some(loop => pointInPoly(it.x, it.y, loop));
        for (let i = 2; !hit && i < pts.length; i += 2) {
          hit = segDist2(it.x, it.y, pts[i - 2], pts[i - 1], pts[i], pts[i + 1]) <= pad * pad;
        }
        if (!hit) continue;
        it.homing = it.reeled = true;
        collected++;
        w.r.partHigh.emitRaw(it.x, it.y, 0, 0, .32, 0, 0, 54, 16, 0, 0, .36, 1.7, 1.28, .95, .06, .73, .46, PK.Ring);
      }
      if (collected) w.ui.popup(pts[0], Math.max(55, pts[1] - 55), '收物 ×' + collected, 'info');
    }
    let sealedEnemies = 0, sealedBullets = 0;
    const impacts: { x: number; y: number }[] = [];
    const firstStamp = this.stamps.length;
    for (let li = 0; li < loops.length; li++) {
      const poly = loops[li];
      const area = polyArea(poly);
      if (area < 1500) continue;
      const lbb = polyBounds(poly);
      let cx = 0, cy = 0;
      const m = poly.length >> 1;
      for (let k = 0; k < m; k++) { cx += poly[k * 2]; cy += poly[k * 2 + 1]; }
      cx /= m; cy /= m;

      for (let ei = 0; ei < enemies.length; ei++) {
        const e = enemies[ei];
        if (e.x < lbb.minX || e.x > lbb.maxX || e.y < lbb.minY || e.y > lbb.maxY) continue;
        if (!w.targetable(e) || !pointInPoly(e.x, e.y, poly)) continue;
        hitSet.delete(e);
        // 每个目标在本次封印期内只受一次重击、记一次分。
        e.data.lastSealedAt = w.t;
        const boss = e.phaseLock || !!e.def.boss;
        if (!boss && !e.parent?.phaseLock) e.sealed = Math.max(e.sealed, sealDuration);
        const phase=salvoTarget(e).data.phase;
        if (e.hp <= 0) continue;
        if (e.data.sealImpactUntil > w.t && e.data.sealPhase === phase) continue;
        e.data.sealImpactUntil = w.t + sealDuration;
        e.data.sealPhase = phase;
        sealedEnemies++;
        w.damage(e, (boss ? 260 : 160) * w.progression.brushMods.damageScale * brushImpact(e,true), e.x, e.y, true, 'ink');
      }
      for (let bi = 0; bi < bl.length; bi++) {
        const b = bl[bi];
        if (b.dead || b.hard) continue;
        if (b.x < lbb.minX || b.x > lbb.maxX || b.y < lbb.minY || b.y > lbb.maxY) continue;
        if (!pointInPoly(b.x, b.y, poly)) continue;
        w.riposte.catch(b, true);
        if (!b.warning) sealedBullets++;
      }

      // 重描同一处只落一枚印章。前面逐圈判定，仍能封住重叠区域两侧不同的目标。
      if (impacts.some(p => dist2(cx, cy, p.x, p.y) <= 24 ** 2)) continue;
      impacts.push({ x: cx, y: cy });
      // 印章与重砸演出（严格保持 fx_seal 缩放 [0.96, 1.04] 契约，以光环+冲击波+飞瓣放大气势）
      const size = Math.sqrt(area);
      this.stamps.push({
        ...this.stampPlacement(cx, cy, size, lbb), t: 0, brief: w.fightingBoss,
        rot: (Math.random() - 0.5) * Math.PI / 30, reduced: this.motionPreference.matches,
      });
      w.fx.shockwave(cx, cy, size * 1.15, 15, 0.62);
      w.fx.shake(0.45);
      w.fx.impulse(0, 8);
      w.fx.flash(0.18, [1.0, 0.25, 0.12]);
      // 沿玩家实际笔迹甩出朱砂。印心留空，后续回弹从这里穿过。
      const ringSize = Math.min(size, 320);
      w.r.partHigh.emitRaw(cx, cy, 0, 0, 0.42, 0, 0, ringSize * 0.35, ringSize * 0.95, 0, 0,
        2.2, 0.45, 0.12, 0.36, 1.4, 0.18, 0.05, PK.Ring);
      const grains = Math.min(m, 28, Math.ceil(ringSize / 9));
      for (let i = 0; i < grains; i++) {
        const j = Math.floor(i*m/grains)*2, next = (j+2)%poly.length;
        const x = poly[j], y = poly[j+1], dx = poly[next]-x, dy = poly[next+1]-y;
        const along = (this.reducedMotion ? 18 : 96) / (Math.hypot(dx,dy)||1);
        const spread = this.reducedMotion ? .12 : .68;
        const wet = .5 + .5*Math.sin(1.82*i+cx*.029);
        w.r.fluid.splat({x, y, r: 7 + 11*wet,
          vx: (x-cx)*spread + along*dx, vy: (y-cy)*spread + along*dy,
          ink: [.42,.053,.026,.16+.25*wet], glow: [.09+.08*wet,.038,.012]});
      }
      const pl = w.r.partLow, ph = w.r.partHigh;
      const cnt = Math.round(90 * w.fx.density);
      const spanX = lbb.maxX - lbb.minX, spanY = lbb.maxY - lbb.minY;
      for (let k = 0; k < cnt; k++) {
        const x = lbb.minX + Math.random() * spanX, y = lbb.minY + Math.random() * spanY;
        if (!pointInPoly(x, y, poly)) continue;
        pl.emitRaw(x, y, (Math.random() - 0.5) * 120, -80 - Math.random() * 120,
          1.6, 1.2, 90, 5, 1, Math.random() * 6, 5,
          0.8, 0.08, 0.05, 0.95, 0.8, 0.08, 0.05, PK.Petal);
        ph.emitRaw(x, y, (Math.random() - 0.5) * 200, -150 - Math.random() * 200, 1.1, 2, 0, 3, 0.6, 0, 9,
          2.2, 1.5, 0.4, 1, 2.2, 1.5, 0.4, PK.Leaf);
      }
      w.audio.sfx('seal');
    }
    this.sealed += sealedEnemies + sealedBullets;

    // 闭环内沿同时碰到笔锋的弹也应按封印返击。只斩圈外剩下的弹。
    for (let bi = 0; bi < bl.length; bi++) {
      const b = bl[bi];
      if (b.dead || b.hard) continue;
      const pad = b.radius + bw;
      if (b.x + pad < bb.minX || b.x - pad > bb.maxX || b.y + pad < bb.minY || b.y - pad > bb.maxY) continue;
      const rr = pad * pad;
      for (let i = 0; i < n - 1; i++) {
        if (segDist2(b.x, b.y, pts[i * 2], pts[i * 2 + 1], pts[i * 2 + 2], pts[i * 2 + 3]) < rr) {
          w.riposte.catch(b, false, true);
          if (!b.warning) erased++;
          break;
        }
      }
    }

    // 短划按跨度发力，原地涂墨只做轻伤。跨过 72 单位就能击穿阵眼，回笔继承力度。
    const force = clamp((span - 24) / 48, .1, 1) ** 2;
    const angle = Math.atan2(pts[pts.length-1]-pts[1],pts[pts.length-2]-pts[0]);
    // 同一笔斩中首领左右两翼，比只斩一翼总伤更高。不能在多部件重合处翻数倍。
    let parts=0;
    for (const e of hitSet) if (salvoTarget(e).def.boss) parts++;
    const spread=parts>1 ? 1/Math.sqrt(parts) : 1;
    const cut = {angle, force, spread, struck:new Map<Enemy,number>()};
    let credit = 0;
    for (const e of hitSet) {
      const power = cutPower(e,w.t,cut);
      if (!this.sawWetCut && power < force*spread*.5 && force >= .5) {
        this.sawWetCut = true;
        w.ui.popup(clamp(e.x,210,690),Math.max(162,e.y-110),'等朱痕退去再斩','info');
      }
      if (power >= .15) slashed++;
      credit += power;
      w.damage(e, (e.phaseLock ? 90 : 70) * w.progression.brushMods.damageScale * power * brushImpact(e), e.x, e.y, true, 'ink');
      w.fx.hit(e.x, e.y, [2.6, 0.5, 0.2], power >= .15 ? 10 : 2);
      w.r.fluid.splat({ x: e.x, y: e.y, r: 20, radial: true, vx: 300, ink: [0.02, 0.015, 0.015, 0.6] });
    }
    if (slashed) w.audio.sfx('slash');

    // 拦下的弹已经在 Riposte.catch 按距离与封印计入连笔。
    const bonus = Math.floor(credit * 2) + sealedEnemies * 6;
    w.addChain(bonus);
    if (loops.length && (sealedEnemies || sealedBullets)) {
      // 印和数字一起避让。圈弹反制时，上方正是金矢飞回机心的路线。
      const stamp = this.stamps[firstStamp], count = sealedEnemies + sealedBullets;
      if (stamp && count > 1) {
        const below = stamp.y + 110 * stamp.scale + 15;
        w.ui.popup(stamp.x, below > PLAY_H - 52 ? stamp.y - 110 * stamp.scale - 12 : below, `×${count}`, 'sealCount');
      }
      w.addScore(sealedEnemies * 3000 + sealedBullets * 200);
    }
    if (slashed) w.ui.popup(pts[(n - 1) * 2], pts[(n - 1) * 2 + 1] - 30, `斩 ×${slashed}`, 'chain');
    // 成墙时连同压感交给墨墙，只渲染一份笔迹。
    const madeRiposteWall = !loops.length && !w.trial && w.riposte.wall(pts, bb, spds, pools);
    if (madeRiposteWall) this.strokes.pop();
    w.mantra.aimStroke(pts, hitSet, loops);
    this.lastForm = !loops.length ? identifyStroke(pts) : null;
    // 在常态杂兵战且未触发泼墨接招时，叠加 dev 三色执笔持续体与横/竖笔法（保留首领机制与试炼的精确结算）。
    if (!w.trial && !w.bridge?.waiting && w.rules.colorStroke && !w.fightingBoss && !w.stageSealed && !w.mantra.strokeLink && pts.length >= 4) {
      const cast = this.colors.cast(pts);
      if (this.lastForm === '横') {
        this.colors.wall(pts, cast);
      } else if (this.lastForm === '竖') {
        this.paths.spear(pts, cast);
      } else if (!madeRiposteWall && hitSet.size && cast.color === 'red') {
        for (const e of hitSet) if (!e.dead && !this.colors.boss(e)) this.colors.burn(e, cast);
      } else if (!madeRiposteWall && hitSet.size >= 2 && cast.color === 'purple') {
        const normals = [...hitSet].filter(e => !e.dead && !this.colors.boss(e));
        if (normals.length) this.colors.network(normals, cast);
      }
    }
    w.flags?.stroke(pts);
    // 一笔圈中领队时，当笔也能接住刚落下的令。
    w.nine?.collectOrder(pts,loops);
    w.progression.onBrushRelease(pts, credit, erased + sealedBullets, sealedEnemies, loops, cut);
    w.shop.onBrushRelease(pts, slashed, erased + sealedBullets, sealedEnemies, loops);
    w.combos.record('brushRelease');
    if (sealedEnemies || sealedBullets) w.combos.record('seal');
  }

  draw(r: Renderer, time: number): void {
    const trial = this.w.trial;
    // 试炼的桥景与战斗共用背景层，避免前景画布遮住笔迹、笔杆和紫弹。
    if (trial && trial.kind !== 'cut') {
      const waiting = trial.kind === 'bridge' && trial.resolved < 0, writing = waiting && this.active;
      r.drawRiver({ time, progress: trial.kind === 'bridge' ? trial.construction : 0, crossing: trial.crossing,
        stroke: trial.stroke, reverse: trial.reverse, retreat: [], alpha: 1,
        ink: trial.kind === 'seal' ? undefined : {
          real: time, reduced: this.reducedMotion, settled: Math.max(0, trial.resolved - 1.25),
          lit: [writing && (trial.ready || trial.bank === 0), writing && (trial.ready || trial.bank === 1)],
          pen: writing ? { pts: this.pts, ready: trial.ready } : undefined,
          guide: waiting && !this.active ? { x0: BANKS[0], y0: DECK, x1: BANKS[1], y1: DECK, bow: 36, quick: false } : undefined,
        } });
    }
    for (const s of this.strokes) {
      const u = s.t / s.dur;
      inkStroke(r.ribbonInk, s.pts, s.spds, (1 - u) * (s.dry ? DRY : 1), Math.min(1, u * 4), false, false, s.pools);
    }
    this.colors.draw();
    this.paths.draw();
    for (let i = 0; i < this.stamps.length; i++) {
      const s = this.stamps[i];
      // 首领战落印后提前退去，避开随后抵达的反击和预警。
      const t = clamp(s.t / 0.46, 0, 1);
      const scale = s.scale * (s.reduced ? 1 : clamp(1.04 - 0.04 * CURVES.spring(t), 0.96, 1.04));
      const a = Math.min(1, s.t / 0.12) * Math.min(1, s.brief ? (.85 - s.t) / .34 : (1.6 - s.t) / .5);
      r.top.add('fx_seal', {
        x: s.x, y: s.y, rot: s.rot, sx: scale, sy: scale, alpha: a * 0.92, glow: 1.5,
        flash: s.reduced ? 0 : Math.max(0, 1 - s.t * 8),
      });
    }
  }

  /**
   * 手里正写的这一笔和笔杆，每帧最后画。指针写的，点随事件已经到位；
   * 方向键推的，高刷屏两步之间按 lead（秒）和此刻的方向把笔尖往前补一截。补的点只用来画。
   */
  drawNib(r: Renderer, time: number, lead = 0, axis?: { x: number; y: number }): void {
    if (!this.active) return;
    const inp = this.w.input, { pts } = this;
    let extra = false;
    if (axis && this.pointer === null && !this.awaitingDirection && inp.down('brush')) {
      const aim = inp.pen ?? axis, step = (inp.down('focus') ? 260 : inp.pen ? 900 : 700) * lead;
      const x = clamp(this.nibX + aim.x * step, 8, PLAY_W - 8), y = clamp(this.nibY + aim.y * step, 8, PLAY_H - 8);
      extra = Math.hypot(x - pts[pts.length - 2], y - pts[pts.length - 1]) > .5;
      if (extra) { pts.push(x, y); this.spds.push(this.spds[this.spds.length - 1]); }
    }
    if (this.wet * 2 < pts.length) {
      const { spds, wet } = this, from = wet - 1, ready = this.w.trial?.ready;
      inkStroke(r.ribbonTop, pts.slice(from * 2), spds.slice(from), DRY, 0, false, ready);
      inkStroke(r.ribbonTop, pts.slice(0, wet * 2), spds, 1, 0, false, ready, this.pools);
    } else inkStroke(r.ribbonTop, pts, this.spds, 1, 0, false, this.w.trial?.ready, this.pools);
    if (pts.length >= 12) {
      const anchor = closingPoint(pts);
      if (anchor >= 0) {
        const sx = pts[anchor], sy = pts[anchor + 1];
        const ex = pts[pts.length - 2], ey = pts[pts.length - 1];
        r.bullets.add(sx, sy, 0, 15 + 5 * Math.sin(time * 20), 4, 2.4, 1.5, .35, 1, .85, .3);
        r.ribbonTop.line(ex, ey, sx, sy, 4.5, RS.Warn, 2.3, 1.4, 0.35, 0.75);
      }
    }
    {
      const n = pts.length;
      const x = pts[n - 2], y = pts[n - 1];
      const scale = this.pointer === null ? 1 : .90;
      // 靠近右边缘时逐渐换腕。按住时笔肚压扁，毫尖仍准确指向接触点。
      const press = this.reducedMotion ? 0 : this.pools[(n >> 1) - 1] ?? 0;
      const tilt = .51 - 1.04 * clamp((x - PLAY_W + 166) / 135, 0, 1);
      r.top.add('fx_brush_tip', { x, y, rot: tilt * (1 + .2 * press),
        sx: scale * (1 + .13 * press), sy: scale * (1 - .055 * press) });
    }
    if (extra) { pts.length -= 2; this.spds.pop(); }
  }

  clear(): void {
    this.intercept=undefined;
    this.graceCooldown = 0;
    this.lastForm = null;
    this.colors.clear();
    this.paths.clear();
    this.sawWetCut = false;
    this.pointer = null;
    this.active = false;
    this.pts = [];
    this.spds = [];
    this.pools = [];
    this.released = [];
    this.strokes.length = 0;
    this.stamps.length = 0;
    this.w.audio.setBrushLoop?.(false);
  }
}

// 高刷屏的补画。逻辑每秒走 60 步，World.draw() 也只在有新一步时跑，各批次留着不清。
// 两步之间的每次刷新，把批次里的位置沿上一步的走向往前推到此刻，再交给显卡。逻辑坐标从头到尾不碰。

/**
 * 一批顶点或实例。at 是每条记录里要推的数的位置，按 x、y 成对；turn 是转角的位置。
 * mark 用来认出两步里的同一条。没有 mark 的（雷电每步换形状）只跟着整体走，不逐条对。
 */
export interface Batch { records(): { data: Float32Array; count: number } }
interface Shape { stride: number; at: readonly number[]; turn?: number; mark?: readonly number[] }

/** 每步走得比 FREE 少就照推，超过 JUMP 当作瞬移或猛冲，中间逐渐减弱。猛冲常常说停就停，推过头会弹回来。 */
const FREE = 16, JUMP = 28;
const TURN = .35;

const enum Mode { Still, Move, Match, Own }

const fade = (d: number) => d <= FREE ? 1 : d >= JUMP ? 0 : (JUMP - d) / (JUMP - FREE);
const spin = (a: number) => { const d = a - Math.PI * 2 * Math.round(a / (Math.PI * 2)); return Math.abs(d) > TURN ? 0 : d; };

class Track {
  private readonly wide: number;
  private base = new Float32Array(0);
  private vel = new Float32Array(0);
  private mark = new Float32Array(0);
  private lastBase = new Float32Array(0);
  private lastMark = new Float32Array(0);
  private n = 0;
  constructor(readonly batch: Batch, private readonly shape: Shape) {
    this.wide = shape.at.length + (shape.turn === undefined ? 0 : 1);
  }

  /** 记下这一步的原始位置，上一步的留着配对。 */
  take(): void {
    const { data, count } = this.batch.records(), { stride, at, turn, mark = [] } = this.shape, w = this.wide;
    [this.base, this.lastBase] = [this.lastBase, this.base];
    [this.mark, this.lastMark] = [this.lastMark, this.mark];
    if (this.base.length < count * w) this.base = new Float32Array(count * w * 2);
    if (this.vel.length < count * w) this.vel = new Float32Array(count * w * 2);
    if (this.mark.length < count) this.mark = new Float32Array(count * 2);
    this.n = count;
    this.vel.fill(0, 0, count * w);
    const B = this.base;
    for (let i = 0, o = 0, k = 0; i < count; i++, o += stride) {
      for (let j = 0; j < at.length; j++) B[k++] = data[o + at[j]];
      if (turn !== undefined) B[k++] = data[o + turn];
      let m = 0;
      for (let j = 0; j < mark.length; j++) m = m * 7 + data[o + mark[j]];
      this.mark[i] = m;
    }
  }

  move(a: number, b: number, vx: number, vy: number, vr: number): void {
    const V = this.vel, w = this.wide, pts = this.shape.at.length;
    for (let i = a; i < b; i++) {
      const o = i * w;
      for (let j = 0; j < pts; j += 2) { V[o + j] = vx; V[o + j + 1] = vy; }
      if (w > pts) V[o + pts] = vr;
    }
  }

  /** 件数没变就按顺序一一对应；变了就从头、从尾各对到第一处不同为止，中间新添的留在原地。 */
  match(a: number, b: number, la: number, lb: number, steps: number): void {
    if (!this.shape.mark) return;
    const n = Math.min(b - a, lb - la);
    if (b - a === lb - la) { for (let i = 0; i < n; i++) this.pair(a + i, la + i, steps); return; }
    const M = this.mark, L = this.lastMark;
    let i = 0, j = 0;
    while (i < n && M[a + i] === L[la + i]) { this.pair(a + i, la + i, steps); i++; }
    while (i + j < n && M[b - 1 - j] === L[lb - 1 - j]) { j++; this.pair(b - j, lb - j, steps); }
  }

  private pair(i: number, p: number, steps: number): void {
    const V = this.vel, B = this.base, L = this.lastBase, w = this.wide, pts = this.shape.at.length;
    const o = i * w, q = p * w;
    for (let j = 0; j < pts; j += 2) {
      const dx = (B[o + j] - L[q + j]) / steps, dy = (B[o + j + 1] - L[q + j + 1]) / steps, k = fade(Math.hypot(dx, dy));
      V[o + j] = dx * k; V[o + j + 1] = dy * k;
    }
    if (w > pts) V[o + pts] = spin((B[o + pts] - L[q + pts]) / steps);
  }

  push(a: number, b: number, phase: number, ox: number, oy: number): void {
    const { data } = this.batch.records(), { stride, at, turn } = this.shape, V = this.vel, B = this.base, w = this.wide, pts = at.length;
    b = Math.min(b, this.n);
    for (let i = a; i < b; i++) {
      const o = i * stride, k = i * w;
      for (let j = 0; j < pts; j += 2) {
        data[o + at[j]] = B[k + j] + V[k + j] * phase + ox;
        data[o + at[j + 1]] = B[k + j + 1] + V[k + j + 1] * phase + oy;
      }
      if (turn !== undefined) data[o + turn] = B[k + pts] + V[k + pts] * phase;
    }
  }
}

interface Seen { x: number; y: number; angle: number; id: number; step: number }
interface View { was: Record<string, unknown>; pace: Record<string, number>; step: number }

export class Carry {
  /** 只在高刷屏上打开。关着时下面的调用都直接返回，60 赫兹的画面一个字节也不变。 */
  on = false;
  private readonly tracks: Track[] = [];
  private step = 2;
  private n = 0;
  private modes: Mode[] = [];
  private vx: number[] = [];
  private vy: number[] = [];
  private vr: number[] = [];
  private names: (string | undefined)[] = [];
  private starts: number[] = [];
  private lastStarts: number[] = [];
  private lastNames = new Map<string, number>();
  private seen = new WeakMap<object, Seen>();
  private views = new Map<string, View>();
  private steps = 1;

  watch(batch: Batch, shape: Shape): void { this.tracks.push(new Track(batch, shape)); }

  /** 换场、切后台、刚打开时调用。旧位置全部作废，下一步先按原位画。 */
  forget(): void {
    this.step += 2;
    this.n = 0;
    this.starts.length = 0;
    this.names.length = 0;
    this.lastNames.clear();
    this.views.clear();
  }

  /** World.draw() 开头调用。steps 是离上次画过了几步，0 表示逻辑没动。 */
  begin(steps: number): void {
    if (!this.on) return;
    this.lastNames.clear();
    for (let i = 0; i < this.n; i++) { const name = this.names[i]; if (name) this.lastNames.set(name, i); }
    [this.starts, this.lastStarts] = [this.lastStarts, this.starts];
    this.n = 0;
    this.steps = steps;
    this.step++;
    this.still();
  }

  private open(mode: Mode, vx = 0, vy = 0, vr = 0, name?: string): void {
    const i = this.n++, w = this.tracks.length;
    this.modes[i] = mode; this.vx[i] = vx; this.vy[i] = vy; this.vr[i] = vr; this.names[i] = name;
    for (let t = 0; t < w; t++) this.starts[i * w + t] = this.tracks[t].batch.records().count;
  }

  /** 接下来画的停在原地，例如定格的残影。 */
  still(): void { if (this.on) this.open(Mode.Still); }
  /** 接下来画的跟着这个东西走。id 变了就是对象池里换了一颗，不接着旧位置算。 */
  follow(key: object, id: number, x: number, y: number, angle = 0): void {
    if (!this.on) return;
    let s = this.seen.get(key), vx = 0, vy = 0, vr = 0;
    if (!s) this.seen.set(key, s = { x, y, angle, id, step: 0 });
    else if (s.id === id && s.step === this.step - 1 && this.steps) {
      vx = (x - s.x) / this.steps; vy = (y - s.y) / this.steps; vr = spin((angle - s.angle) / this.steps);
      const k = fade(Math.hypot(vx, vy));
      vx *= k; vy *= k; vr *= k;
    }
    s.x = x; s.y = y; s.angle = angle; s.id = id; s.step = this.step;
    this.open(Mode.Move, vx, vy, vr);
  }
  /** 接下来画的每步走这么多。 */
  drift(vx: number, vy: number): void { if (this.on) this.open(Mode.Move, vx, vy); }
  /** 接下来画的没有统一走向，逐个和上一步同名那段对着算。名字一帧内不能重复。 */
  match(name: string): void { if (this.on) this.open(Mode.Match, 0, 0, 0, name); }
  /** 接下来画的是玩家自己的战机，走向由最新按键决定。 */
  own(): void { if (this.on) this.open(Mode.Own); }

  private end(i: number, t: number, count: number): number {
    return i + 1 < this.n ? this.starts[(i + 1) * this.tracks.length + t] : count;
  }

  /** World.draw() 画完后调用，算好每条记录一步走多少。 */
  settle(): void {
    if (!this.on) return;
    const w = this.tracks.length, { steps } = this;
    for (let t = 0; t < w; t++) {
      const track = this.tracks[t], last = this.counts[t] ?? 0, count = track.batch.records().count;
      track.take();
      for (let i = 0; i < this.n && steps; i++) {
        const a = this.starts[i * w + t], b = this.end(i, t, count);
        if (b <= a) continue;
        if (this.modes[i] === Mode.Move) track.move(a, b, this.vx[i], this.vy[i], this.vr[i]);
        else if (this.modes[i] === Mode.Match) {
          const p = this.lastNames.get(this.names[i]!);
          if (p === undefined) continue;
          track.match(a, b, this.lastStarts[p * w + t], p + 1 < this.lastN ? this.lastStarts[(p + 1) * w + t] : last, steps);
        }
      }
      this.counts[t] = count;
    }
    this.lastN = this.n;
  }
  private counts: number[] = [];
  private lastN = 0;

  /** 推到两步之间的 phase 处（0～1）。ox、oy 是自机相对逻辑位置的偏移。 */
  push(phase: number, ox: number, oy: number): void {
    const w = this.tracks.length;
    for (let i = 0; i < this.n; i++) {
      const own = this.modes[i] === Mode.Own;
      if (this.modes[i] === Mode.Still) continue;
      for (let t = 0; t < w; t++) {
        const a = this.starts[i * w + t], b = this.end(i, t, Infinity);
        if (b > a) this.tracks[t].push(a, b, phase, own ? ox : 0, own ? oy : 0);
      }
    }
  }

  /** 首领自己的战场：底图卷动、镜头平移这些数也往前推。limits 里列出要推的数和一步最多变多少。 */
  view<T extends object>(name: string, now: T | undefined, limits: Partial<Record<keyof T, number>>): void {
    if (!this.on) return;
    if (!now) { this.views.delete(name); return; }
    const old = this.views.get(name), v: View = { was: { ...now } as Record<string, unknown>, pace: {}, step: this.step };
    if (old && old.step === this.step - 1 && this.steps) for (const k in limits) {
      const d = ((now[k] as number) - (old.was[k] as number)) / this.steps;
      if (Math.abs(d) <= limits[k]!) v.pace[k] = d;
    }
    this.views.set(name, v);
  }
  ahead<T extends object>(name: string, phase: number): T | undefined {
    const v = this.views.get(name);
    if (!v) return;
    const out: Record<string, unknown> = { ...v.was };
    for (const k in v.pace) out[k] = v.was[k] as number + v.pace[k] * phase;
    return out as T;
  }
}

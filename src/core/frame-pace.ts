const STEP = 1 / 60;

/**
 * 把一帧的间隔归到最近的整步或半步。60 赫兹屏的帧间隔本就等于一步，时间戳却带零点几毫秒的取整误差
 * （火狐会取整到 1 毫秒），原样累加会走成「一帧不动、下一帧走两步」。省下的误差攒到 4 毫秒再补，长期不快不慢。
 */
export class FrameSnap {
  private drift = 0;
  /** 归整时还欠着没走的秒数，补画时要算进此刻的位置。 */
  get owed(): number { return this.drift; }
  reset(): void { this.drift = 0; }
  take(dt: number): number {
    const near = Math.round(dt / STEP * 2) * STEP / 2;
    if (!near || Math.abs(dt - near) > .0011) return dt;
    this.drift += dt - near;
    if (Math.abs(this.drift) < .004) return near;
    const owed = this.drift;
    this.drift = 0;
    return near + owed;
  }
}

/**
 * 显卡跟不上时画面会在浏览器里排队，按键要晚好几帧才上屏。战斗中连续两秒低于 48 帧就临时降一档画质，
 * 降完不见快，说明瓶颈在别处，还原并不再降。稳住几秒就逐档升回来，免得一次短暂卡顿让画面一直偏糊。
 */
export class DetailEase {
  private level = 0;
  private time = 0;
  private count = 0;
  private slow = 0;
  private settle = 0;
  private before = 0;
  private done = false;
  /** 已经连续顺畅多久，以及多久才敢升一档。升完又卡就等得更久。 */
  private calm = 0;
  private patience = 6;
  private raised = false;
  constructor(private readonly apply: (level: number) => void, private readonly levels: number) {}

  /** 画质没有临时降过。 */
  get full(): boolean { return !this.level; }

  /** 玩家改过画质设置，从新设置重新看。 */
  reset(): void {
    this.level = this.time = this.count = this.slow = this.settle = this.before = this.calm = 0;
    this.patience = 6;
    this.done = this.raised = false;
  }

  /** gap 是两次绘制之间的秒数。 */
  painted(gap: number): void {
    // 载入、切标签页的单次大卡顿不算。
    if (gap > .25 || (this.done && !this.level)) return;
    if ((this.settle -= gap) > 0) return;
    this.time += gap;
    this.count++;
    if (gap > .022) this.slow++;
    if (this.time < 2) return;
    const span = this.time, mean = span / this.count, late = this.slow / this.count;
    this.time = this.count = this.slow = 0;
    if (this.before && mean > this.before * .92) {
      this.done = true;
      this.before = 0;
      this.shift(-1);
      return;
    }
    this.before = 0;
    if (mean > 1 / 48 && late > .4) {
      this.calm = 0;
      if (this.done || this.level >= this.levels) return;
      if (this.raised) this.patience *= 4;
      this.raised = false;
      this.before = mean;
      this.shift(1);
      return;
    }
    this.calm = late < .03 ? this.calm + span : 0;
    if (!this.level || this.calm < this.patience) return;
    this.calm = 0;
    this.raised = true;
    this.shift(-1);
  }

  private shift(by: number): void {
    this.settle = .5;
    this.apply(this.level += by);
  }
}

/**
 * 屏幕快过 70 赫兹时，每次刷新都画。显卡跟不上就先隔一次画一次（144 变 72，仍然均匀），再不行退回每秒 60 次。
 * 开着时不喂 DetailEase，退回 60 以后才由它看要不要降画质，所以不会为了高刷把画面弄糊；画质降过也不再开高刷。
 */
export class HighRefresh {
  /** 0 是老做法，1 是每次刷新都画，2 是隔一次。 */
  every = 0;
  /** 这次刷新轮到画了没有。 */
  due = false;
  private period = 0;
  private gaps: number[] = [];
  /** 离上次画过了多久。 */
  private since = 0;
  private time = 0;
  private count = 0;
  private late = 0;
  private strikes = 0;
  private rest = 0;
  private wait = 20;
  constructor(private readonly allowed: boolean) {}

  /** 载入、切后台、换画质后重新量屏幕。 */
  pause(): void { this.every = this.time = this.count = this.late = this.strikes = this.gaps.length = 0; }
  /** 玩家换了画质，先前跟不上的结论作废。 */
  retry(): void { this.pause(); this.rest = 0; this.wait = 20; }

  /** 每次刷新调用，dt 是离上次刷新的秒数。返回这次该不该按高刷画。 */
  beat(dt: number, ready: boolean): boolean {
    if (!this.allowed) return false;
    this.rest -= dt;
    if (!ready) { if (this.every || this.gaps.length) this.pause(); return false; }
    if (dt <= 0 || dt > .25) return this.every > 0;
    if (!this.every) {
      this.gaps.push(dt);
      if (this.gaps.length < 45) return false;
      // 整画的那几帧会拖长间隔，看最短的几个才知道屏幕多快。
      const sorted = this.gaps.sort((a, b) => a - b), short = sorted[3], steady = sorted[6] < short * 1.15;
      this.gaps.length = 0;
      if (this.rest > 0 || !steady || short > .0145) return false;
      this.period = short;
      this.every = 1;
      this.since = 0;
      return this.due = true;
    }
    this.time += dt;
    this.since += dt;
    this.due = this.since > (this.every - .4) * this.period;
    if (this.due) {
      this.count++;
      if (this.since > (this.every + .6) * this.period) this.late++;
      this.since = 0;
    }
    if (this.time >= 1) {
      const share = this.late / this.count;
      this.strikes = share > .4 ? 2 : share > .15 ? this.strikes + 1 : 0;
      this.time = this.count = this.late = 0;
      if (this.strikes >= 2) {
        this.strikes = 0;
        if (this.every === 1 && this.period * 2 <= .0145) this.every = 2;
        else { this.pause(); this.rest = this.wait; this.wait *= 3; return false; }
      }
    }
    return true;
  }
}

const STEP = 1 / 60;

/**
 * 把一帧的间隔归到最近的整步或半步。60 赫兹屏的帧间隔本就等于一步，时间戳却带零点几毫秒的取整误差
 * （火狐会取整到 1 毫秒），原样累加会走成「一帧不动、下一帧走两步」。省下的误差攒到 4 毫秒再补，长期不快不慢。
 */
export class FrameSnap {
  private drift = 0;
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

/** 固定屏幕方向：数字键盘记法，8=前，2=后，5=松开。只观察输入，不消费移动。 */
export type Direction = 1 | 2 | 3 | 4 | 5 | 6 | 7 | 8 | 9;
export interface Command { sequence: readonly Direction[]; window: number }
export const DIRECTION_ICON: Record<Direction, string> = { 1: '↙', 2: '↓', 3: '↘', 4: '←', 5: '·', 6: '→', 7: '↖', 8: '↑', 9: '↗' };
interface Sample { direction: Direction; time: number }

const DIR_OCTANT = [6, 9, 8, 7, 4, 1, 2, 3] as const;

export function directionFromAxes(x: number, y: number): Direction {
  if (x * x + y * y < 0.1225) return 5;
  const angle = Math.atan2(-y, x);
  return DIR_OCTANT[(Math.round(angle / (Math.PI / 4)) + 8) % 8];
}

/** 每个斜向对应的两个相邻正交方向，用于滚键过渡容错。 */
const DIAG_BETWEEN: Partial<Record<Direction, readonly [Direction, Direction]>> = {
  1: [2, 4],
  3: [2, 6],
  7: [8, 4],
  9: [8, 6],
};

function isTransitionDiag(d: Direction, a: Direction, b: Direction): boolean {
  const pair = DIAG_BETWEEN[d];
  if (!pair) return false;
  return (pair[0] === a && pair[1] === b) || (pair[1] === a && pair[0] === b);
}

/** 只归一到唯一相邻的目标直向，保留指令明确要求的斜向和两直向间的滚键。 */
function commandDirection(d: Direction, seq: readonly Direction[]): Direction {
  const pair = DIAG_BETWEEN[d];
  if (!pair || seq.includes(d)) return d;
  const a = seq.includes(pair[0]), b = seq.includes(pair[1]);
  return a === b ? d : a ? pair[0] : pair[1];
}

export class DirectionBuffer {
  private readonly ring: (Sample | undefined)[] = new Array(32);
  private head = 0;
  private size = 0;
  private last: Direction = 5;

  clear(): void {
    this.head = this.size = 0;
    this.last = 5;
    this.ring.fill(undefined);
  }

  sample(direction: Direction, time: number): void {
    if (direction === this.last) return;
    this.last = direction;
    this.ring[this.head] = { direction, time };
    this.head = (this.head + 1) % this.ring.length;
    this.size = Math.min(this.size + 1, this.ring.length);
  }

  get history(): readonly Sample[] {
    const out: Sample[] = new Array(this.size);
    const len = this.ring.length;
    const base = this.head - this.size + len;
    for (let i = 0; i < this.size; i++) out[i] = this.ring[(base + i) % len]!;
    return out;
  }

  /**
   * 健壮指令匹配：
   * 1. 键盘滚键经过的过渡斜向（如 ↑→ 经过 ↗、←↓→ 经过 ↙/↘、↓← 经过 ↙）自动容错跳过，不再破坏指令；
   * 2. 若玩家仍按住指令最后一个方向，不会因 0.3s 静止而误判超时；
   * 3. 连续相同方向（如 ↓ ↓ ↑ ↑）严格要求中间回中（>= 0.025s）或换向，防长按误触。
   */
  matches(command: Command, now: number): boolean {
    const seq = command.sequence;
    if (!seq.length || this.size === 0) return false;
    const hist = this.history;

    // 整理出按时间顺序的非 5 令牌，记录相邻两令牌之间是否有足够回中停顿
    const tokens: { dir: Direction; time: number; hadNeutral: boolean }[] = [];
    let neutralAt = -1;
    for (let i = 0; i < hist.length; i++) {
      const s = hist[i];
      if (s.direction === 5) {
        if (neutralAt < 0) neutralAt = s.time;
        continue;
      }
      const hadNeutral = neutralAt >= 0 && s.time - neutralAt >= 0.025;
      const dir = commandDirection(s.direction, seq);
      const prev = tokens[tokens.length - 1];
      if (!prev || prev.dir !== dir || hadNeutral) {
        tokens.push({ dir, time: s.time, hadNeutral });
      }
      neutralAt = -1;
    }
    if (tokens.length < seq.length) return false;

    // 从末尾开始反向匹配，允许末尾存在 1 个由松键顺序造成的相邻斜向尾帧
    let endIdx = tokens.length - 1;
    const lastWanted = seq[seq.length - 1];
    if (tokens[endIdx].dir !== lastWanted) {
      // 允许刚松开方向键时多闪过一个邻近斜向（例如 6→9 过渡），仅容忍 1 帧极短尾斜
      const prevWanted = seq.length >= 2 ? seq[seq.length - 2] : lastWanted;
      if (endIdx >= 1 && tokens[endIdx - 1].dir === lastWanted && isTransitionDiag(tokens[endIdx].dir, prevWanted, lastWanted) && now - tokens[endIdx].time <= 0.14) {
        endIdx--;
      } else {
        return false;
      }
    }

    // 末方向时效检查：若当前仍按住末方向则不因静止超时；否则放宽到 0.38s
    const holdingLast = commandDirection(this.last, seq) === lastWanted;
    if (!holdingLast && now - tokens[endIdx].time > 0.38) return false;

    let ti = endIdx;
    let nextTime = tokens[ti].time;
    for (let si = seq.length - 1; si >= 0; si--) {
      const want = seq[si];
      if (si === seq.length - 1) {
        ti--;
        continue;
      }
      const nextWant = seq[si + 1];
      let matched = false;
      // 最多跳过 2 个夹在两相邻指令方向之间的过渡斜向令牌
      for (let skip = 0; skip <= 2 && ti >= 0; skip++, ti--) {
        const tok = tokens[ti];
        if (nextTime - tok.time > 0.55) return false;
        if (tok.dir === want) {
          // 连续同方向指令（如 2, 2）要求两者之间必须存在回中或不同方向隔开
          if (want === nextWant && skip === 0 && !tokens[ti + 1].hadNeutral) continue;
          nextTime = tok.time;
          ti--;
          matched = true;
          break;
        }
        // 只有作为过渡斜向（或相邻斜向抖动）才允许跳过，禁止跳过无关反向输入
        if (!isTransitionDiag(tok.dir, want, nextWant)) return false;
      }
      if (!matched) return false;
    }

    // 整套指令总时间窗检查
    const firstTime = nextTime;
    return now - firstTime <= command.window;
  }

  get icons(): string {
    const out: string[] = [];
    const len = this.ring.length;
    const base = this.head - this.size + len;
    for (let i = 0; i < this.size; i++) {
      const d = this.ring[(base + i) % len]!.direction;
      if (d !== 5) out.push(DIRECTION_ICON[d]);
    }
    return out.slice(-6).join(' ');
  }
}

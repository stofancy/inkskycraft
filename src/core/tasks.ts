// 基于生成器的协程调度：Scope.tick 采用双指针原地压缩，保留 presentationOnly 语义与 Clock.realDt/frame。

export type Co = Generator<unknown, void, unknown>;

/** 全局时钟（由世界每帧更新）。dt 为经过时间缩放后的秒数。 */
export const Clock = {
  dt: 1 / 60,
  t: 0,
  realDt: 1 / 60,
  frame: 0,
};

export class Scope {
  static current: Scope | null = null;
  private tasks: Co[] = [];
  private children: Scope[] = [];
  dead = false;
  /** 暂停时本作用域及子作用域都不推进（封印定身）。 */
  paused = false;
  /** 只播放脚本演出时，允许本作用域中的表现协程继续。 */
  presentation = false;

  constructor(readonly parent?: Scope) {
    if (parent) parent.children.push(this);
  }

  run(co: Co): Co {
    if (!this.dead) this.tasks.push(co);
    return co;
  }

  get idle(): boolean {
    if (this.tasks.length) return false;
    for (let i = 0; i < this.children.length; i++) if (!this.children[i].idle) return false;
    return true;
  }

  cancel(): void {
    if (this.dead) return;
    this.dead = true;
    const ts = this.tasks;
    this.tasks = [];
    for (let i = 0; i < ts.length; i++) {
      try { ts[i].return(undefined); } catch { /* 忽略 */ }
    }
    const ch = this.children;
    this.children = [];
    for (let i = 0; i < ch.length; i++) ch[i].cancel();
  }

  tick(presentationOnly = false): void {
    if (this.dead || this.paused) return;
    const prev = Scope.current;
    Scope.current = this;
    if (!presentationOnly || this.presentation) {
      const ts = this.tasks;
      let w = 0;
      for (let i = 0; i < ts.length; i++) {
        const t = ts[i];
        let done = true;
        try {
          done = !!t.next().done;
        } catch (e) {
          console.error('协程异常', e, (e as Error)?.stack);
        }
        if (this.dead) { Scope.current = prev; return; }
        if (!done) ts[w++] = t;
      }
      ts.length = w;
    }
    Scope.current = prev;
    if (this.dead) return;
    const ch = this.children;
    let cw = 0;
    for (let i = 0; i < ch.length; i++) {
      const c = ch[i];
      c.tick(presentationOnly);
      if (this.dead) return;
      if (!c.dead) ch[cw++] = c;
    }
    ch.length = cw;
  }
}

/** 等待 sec 秒（游戏时间，受子弹时间影响）。 */
export function* wait(sec: number): Co {
  let t = 0;
  while (t < sec) {
    yield;
    t += Clock.dt;
  }
}

/** 等待 n 个逻辑帧。 */
export function* frames(n: number): Co {
  for (let i = 0; i < n; i++) yield;
}

/** 等待条件成立，可选超时（秒）。返回前条件是否成立由调用方自行判断。 */
export function* until(cond: () => boolean, timeout = Infinity): Co {
  let t = 0;
  while (!cond() && t < timeout) {
    yield;
    t += Clock.dt;
  }
}

/** 在当前 Scope 中并行启动一个协程（不等待）。 */
export function fork(co: Co): Co {
  const s = Scope.current;
  if (!s) throw new Error('fork() 必须在协程内调用');
  return s.run(co);
}

/** 并行运行多个协程，全部结束后返回。 */
export function* all(...cos: Co[]): Co {
  const live = cos.slice();
  while (live.length) {
    let w = 0;
    for (let i = 0; i < live.length; i++) {
      if (!live[i].next().done) live[w++] = live[i];
    }
    live.length = w;
    if (w) yield;
  }
}

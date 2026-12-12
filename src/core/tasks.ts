// 基于生成器的协程调度。每次 yield = 等待一个逻辑帧（1/60 秒 × 时间缩放）。
// Scope 形成树：取消父 Scope 会取消其所有任务和子 Scope（敌人死亡、Boss 阶段结束时使用）。

export type Co = Generator<unknown, void, unknown>;

/** 全局时钟（由世界每帧更新）。dt 为经过时间缩放后的秒数。 */
export const Clock = {
  dt: 1 / 60,
};

export class Scope {
  static current: Scope | null = null;
  private tasks: Co[] = [];
  private children: Scope[] = [];
  dead = false;
  /** 暂停时本作用域及子作用域都不推进（封印定身）。 */
  paused = false;

  constructor(readonly parent?: Scope) {
    if (parent) parent.children.push(this);
  }

  run(co: Co): Co {
    if (!this.dead) this.tasks.push(co);
    return co;
  }

  cancel(): void {
    if (this.dead) return;
    this.dead = true;
    const ts = this.tasks;
    this.tasks = [];
    for (let i = 0; i < ts.length; i++) {
      try { ts[i].return(undefined); } catch { /* 忽略 */ }
    }
    const cs = this.children;
    this.children = [];
    for (let i = 0; i < cs.length; i++) cs[i].cancel();
  }

  tick(): void {
    if (this.dead || this.paused) return;
    const prev = Scope.current;
    Scope.current = this;
    const tasks = this.tasks;
    let w = 0;
    for (let i = 0; i < tasks.length; i++) {
      const t = tasks[i];
      let done = true;
      try {
        done = !!t.next().done;
      } catch (e) {
        console.error('协程异常', e);
      }
      if (this.dead) { Scope.current = prev; return; }
      if (!done) tasks[w++] = t;
    }
    tasks.length = w;
    Scope.current = prev;
    if (this.dead) return;
    const children = this.children;
    let cw = 0;
    for (let i = 0; i < children.length; i++) {
      const c = children[i];
      c.tick();
      if (this.dead) return;
      if (!c.dead) children[cw++] = c;
    }
    children.length = cw;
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

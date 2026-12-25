// 分段首领战的配乐：一段一首曲，打破时放过门，收场放收尾。
import type { World } from '../game/world';
import type { Co } from '../game/api';
import type { MusicId } from '../types';
import { bossMusicAtPhase } from '../audio/music-cues';

type Voice = 'leigong' | 'tongque' | 'ta' | 'shen' | 'kun';

// 过门 0 秒是重击，第二击落在换段停顿结束的那一刻，也是下一首的第一拍。雷公、铜雀、锁名塔打破时有顿帧，是 1.3 秒，蜃和鲲是 1.2 秒。

export class BossScore {
  private cut = true;
  constructor(private readonly w: World, private readonly first: MusicId, private readonly voice: Voice) {}

  prepare(n: number) { if (n <= 4) this.w.audio.prepareMusic?.(bossMusicAtPhase(this.first, n)); }

  /** 第 n 段开打。刚放过过门或开场蓄势时从第一拍直接砸进来，撑过时限没有过门，就慢一点交接。 */
  play(n: number) {
    this.w.music(bossMusicAtPhase(this.first, n), this.cut ? .04 : .7);
    this.cut = false;
    this.prepare(n + 1);
  }

  /** 第 n 段被打破。 */
  turn(n: number) {
    this.cut = true;
    this.w.music(null, .38);
    this.w.sfx(`boss:${this.voice}_turn${Math.min(n + 1, 4) as 2 | 3 | 4}`);
  }

  /** 下一段开打前还有一段演出时，新曲不等演出，照样踩着过门的第二击进。 */
  *follow(n: number): Co { yield* this.w.wait(1.2); this.play(n); }

  finish() {
    this.w.music(null, .3);
    this.w.sfx(`boss:${this.voice}_calm`);
  }
}

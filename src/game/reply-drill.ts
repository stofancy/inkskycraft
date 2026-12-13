// 演武借用主线原阵。只有真正触发同排熄火、双瓣折返、鼓星回击或接住同轮磁珠才盖印。
import type { BulletStyle } from './bullets';
import type { World } from './world';

export const REPLIES = {
  fox: { chapter:1, checkpoint:'W27', name:'截灯火', aim:'拦下一团，整排熄灭', won:'接住一火，同排尽熄' },
  mirror: { chapter:2, checkpoint:'W33', name:'返镜瓣', aim:'拦左瓣，送回两支箭', won:'截住一瓣，两箭折返' },
  drum: { chapter:3, checkpoint:'W01', name:'擦鼓星', aim:'擦金星，点集中回击', won:'一星满羽，集中回击' },
  coil: { chapter:3, checkpoint:'W15', name:'破磁环', aim:'一轮接住三枚实弹', won:'拦住磁珠，破开弹扇' },
};
export type ReplyId = keyof typeof REPLIES;
export type ReplyResult = { id: ReplyId; passed: boolean; note: string };
type Ring = Extract<NonNullable<BulletStyle['counter']>, { kind:'coil' }>;

// 这三段是第一排实弹会穿过的位置。笔尖可以往任意方向离开示范线。
const LANES = { fox:[211,410,560], mirror:[180,395,626], coil:[146,516,524] } as const;

export class ReplyDrill {
  passed = false;
  primed = false;
  early = false;
  best = 0;
  private readonly rings = new Map<Ring, number>();
  private shown = 0;
  private elapsed = 0;

  constructor(readonly id: ReplyId) {}

  get lesson() { return REPLIES[this.id]; }
  get line() { return this.id==='drum' ? undefined : LANES[this.id]; }

  linked(kind: 'fox' | 'mirror') {
    if (kind===this.id) this.passed=true;
  }

  caught(ring: Ring) {
    if (this.id!=='coil') return;
    // 前一轮还在下方飞行时，下一轮已经出手。按同一弹扇计数，交错拦也不丢。
    const count=(this.rings.get(ring) ?? 0)+1;
    this.rings.set(ring,count);
    this.best=Math.max(this.best,count);
    if (this.best>=3) this.passed=true;
  }

  private missed(w: World, hit: boolean) {
    if (this.id==='drum') {
      if (this.primed) return '金羽已齐。松开集中，再点一下。';
      if (w.riposte.count) return '先别拦星。让它擦过机心旁边。';
      if (hit) return '碰到了实弹。先往前飞，再让星从身旁过去。';
      return '离金星远了。迎上去，只错开半个机身。';
    }
    if (this.id==='coil') {
      if (this.best) return '一轮接住了 '+this.best+' 枚。把横线再画长一点。';
      if (this.early) return '空心环还没飞出。等圈收紧，再拦实弹。';
    }
    if (w.riposte.count) return this.id==='mirror' ? '等两瓣齐飞，只拦其中一瓣。' : '盯住示范线上的那一排弹。';
    return hit ? '漏了一发。提前横划，松手留下墨墙。' : '沿虚线横划，趁弹还在上方时松手。';
  }

  tick(w: World, dt: number): ReplyResult | undefined {
    if (w.seekingCheckpoint) return;
    this.elapsed+=dt;
    const p=w.player;
    if (this.passed) {
      // 返矢离笔、三羽展开都要留在场上让玩家看完。
      p.invuln=Math.max(p.invuln,.8);
      this.shown+=dt;
      if (this.shown>=.96) return {id:this.id,passed:true,note:this.lesson.won};
    } else {
      // 先让战场标出机心和弹路的交点，再回到刚才那一式。
      if (!p.alive && p.respawnT>.45) return;
      const hit=!p.alive || p.deathbombT>0;
      if (hit || w.currentCheckpoint!==this.lesson.checkpoint || this.elapsed>=8)
        return {id:this.id,passed:false,note:this.missed(w,hit)};
    }
  }
}

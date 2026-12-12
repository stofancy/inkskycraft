import { polyBounds } from '../core/math';
import type { World } from './world';
import type { Progression } from './progression';
import type { WeaponColor } from '../types';

/** Supply is a temporary combat preparation, separate from automatic companion growth. */
export interface ShopCompanions { supply(amount?: number): boolean | void }
export type ShopItemId = 'ink-cache' | 'arrow-kit' | 'partner-supply' | 'blank-charm' | 'switch-seal' | 'magnet-spool' | 'return-scroll' | 'tide-flask' | 'seal-pin' | 'jade-tea';
export interface ShopItem {
  id: ShopItemId; name: string; description: string; cost: number;
  category: '墨术' | '兵装' | '守备'; count: number; state: string;
}
interface Goods extends Omit<ShopItem, 'count' | 'state'> {}
export const SHOP_GOODS: readonly Goods[] = [
  { id: 'ink-cache', name: '储墨匣', description: '墨低于三成时自动补四成，限一次', cost: 2, category: '墨术' },
  { id: 'arrow-kit', name: '改轨矢', description: '追踪矢升一级，最多四级', cost: 2, category: '兵装' },
  { id: 'partner-supply', name: '伙伴补给匣', description: '下次敌人靠近，自动发动一次伙伴合击', cost: 3, category: '兵装' },
  { id: 'blank-charm', name: '留白护符', description: '近身险弹触发清障与半秒护体，一次', cost: 3, category: '守备' },
  { id: 'switch-seal', name: '换招符', description: '主武器轮换一色，立即补墨一成五', cost: 1, category: '兵装' },
  { id: 'magnet-spool', name: '牵星丝', description: '四十五秒内吸附二百二十步内掉落', cost: 2, category: '守备' },
  { id: 'return-scroll', name: '回锋笺', description: '下次命中、清弹或封印收笔补墨二成二', cost: 2, category: '墨术' },
  { id: 'tide-flask', name: '潮生瓶', description: '泼墨补一发，最多七发', cost: 2, category: '墨术' },
  { id: 'seal-pin', name: '定影针', description: '下次画成圈，在每个圈心落下消弹阵', cost: 2, category: '墨术' },
  { id: 'jade-tea', name: '镜水茶', description: '立即补墨二成五，出发护体两秒', cost: 1, category: '守备' },
];
export interface ShopState { inkReserve: number; wardCharges: number; magnetSeconds: number; returnCharges: number; sealCharges: number; purchases: number }

const WEAPON_CYCLE: readonly WeaponColor[] = ['red', 'blue', 'purple'];

/** One chapter visit = one purchase or skip. Score and lives never pay for goods. */
export class ShopSystem {
  credits = 0;
  offers: ShopItem[] = [];
  readonly state: ShopState = { inkReserve: 0, wardCharges: 0, magnetSeconds: 0, returnCharges: 0, sealCharges: 0, purchases: 0 };
  private chapter = 0;
  private visits = new Set<number>();
  private killsAtVisit = 0;
  private grazeAtVisit = 0;
  private assistReady = false;

  constructor(readonly world: World, readonly progression: Progression, readonly companions?: ShopCompanions) {}

  resetRun(): void {
    this.credits = 0;
    this.state.purchases = 0;
    this.resetStage();
  }

  resetStage(): void {
    this.offers = [];
    this.visits.clear();
    this.chapter = 0;
    this.killsAtVisit = 0;
    this.grazeAtVisit = 0;
    this.assistReady = false;
    this.state.inkReserve = 0;
    this.state.wardCharges = 0;
    this.state.magnetSeconds = 0;
    this.state.returnCharges = 0;
    this.state.sealCharges = 0;
  }

  /** chapter is 1..4; repeated or out-of-order callbacks cannot mint supplies. */
  offerChapter(chapter: number): ShopItem[] {
    if (!Number.isInteger(chapter) || chapter < 1 || chapter > 4 || this.visits.has(chapter) || chapter <= this.chapter) return this.offers;
    if (this.offers.length) return this.offers;
    this.chapter = chapter;
    this.visits.add(chapter);
    const accomplished = this.world.kills - this.killsAtVisit >= 12 || this.world.graze - this.grazeAtVisit >= 18;
    this.credits = Math.min(6, this.credits + 2 + (accomplished ? 1 : 0));
    this.killsAtVisit = this.world.kills;
    this.grazeAtVisit = this.world.graze;
    const eligible = SHOP_GOODS.filter((g) => this.available(g.id));
    const offset = ((this.world.stageIndex - 1) * 3 + (chapter - 1) * 3) % Math.max(1, eligible.length);
    const selected: Goods[] = [];
    // 一幕第一次采购提供与所选笔法相配的消耗品，后续采购轮换库存。
    if (this.visits.size === 1) {
      const paired = this.progression.has('W1') ? 'return-scroll' : this.progression.has('W2') ? 'seal-pin' : null;
      const item = eligible.find((g) => g.id === paired);
      if (item) selected.push(item);
    }
    for (let i = 0; i < eligible.length && selected.length < 3; i++) {
      const g = eligible[(offset + i) % eligible.length];
      if (!selected.some((s) => s.category === g.category)) selected.push(g);
    }
    for (let i = 0; i < eligible.length && selected.length < 3; i++) {
      const g = eligible[(offset + i) % eligible.length];
      if (!selected.includes(g)) selected.push(g);
    }
    if (selected.length && !selected.some((g) => g.cost <= this.credits)) {
      const cheap = eligible.find((g) => g.cost <= this.credits);
      if (cheap) selected[selected.length - 1] = cheap;
    }
    this.offers = selected.map((g) => ({ ...g, count: 1, state: g.cost <= this.credits ? '可采购' : '补给不足' }));
    return this.offers;
  }

  private available(id: ShopItemId): boolean {
    const p = this.world.player, s = this.state;
    switch (id) {
      case 'ink-cache': return s.inkReserve === 0;
      case 'arrow-kit': return p.missile < 4;
      case 'partner-supply': return !!this.companions && !this.assistReady && this.world.companions.testSelection?.size !== 0;
      case 'blank-charm': return s.wardCharges === 0;
      case 'magnet-spool': return s.magnetSeconds === 0;
      case 'return-scroll': return s.returnCharges === 0;
      case 'seal-pin': return s.sealCharges === 0;
      case 'tide-flask': return p.bombs < 7;
      case 'jade-tea': return p.ink < 1 || p.invuln < 2;
      default: return true;
    }
  }

  purchase(id: string): boolean {
    const offer = this.offers.find((g) => g.id === id);
    if (!offer || offer.count !== 1 || this.credits < offer.cost || !this.available(offer.id)) return false;
    const p = this.world.player, s = this.state;
    switch (offer.id) {
      case 'ink-cache': s.inkReserve = 0.4; break;
      case 'arrow-kit': p.missile = Math.min(4, p.missile + 1); break;
      case 'partner-supply': this.assistReady = true; break;
      case 'blank-charm': s.wardCharges = 1; break;
      case 'switch-seal':
        p.weapon = WEAPON_CYCLE[(WEAPON_CYCLE.indexOf(p.weapon) + 1) % 3];
        p.ink = Math.min(1, p.ink + 0.15);
        break;
      case 'magnet-spool': s.magnetSeconds = 45; break;
      case 'return-scroll': s.returnCharges = 1; break;
      case 'tide-flask': p.bombs = Math.min(7, p.bombs + 1); break;
      case 'seal-pin': s.sealCharges = 1; break;
      case 'jade-tea': p.ink = Math.min(1, p.ink + 0.25); p.invuln = Math.max(p.invuln, 2); break;
    }
    this.credits -= offer.cost;
    s.purchases++;
    offer.count = 0;
    offer.state = '已采购';
    this.offers = [];
    this.world.audio.sfx('item', { vol: 0.7 });
    return true;
  }

  skip(): void { this.offers = []; }

  /** Run before collision; dt uses real combat time, with no menu time passage. */
  update(dt: number): void {
    if (!Number.isFinite(dt) || dt <= 0) return;
    const w = this.world, p = w.player, s = this.state;
    if (!p.alive) return;
    // 章间通常没有目标，等敌人进入伙伴的追击范围后再兑现合击。
    if (this.assistReady && !p.entering && !w.trial && !w.challengeState) {
      for (const enemy of w.enemies) {
        if (!w.targetable(enemy) || (enemy.x - p.x) ** 2 + (enemy.y - p.y) ** 2 > 360 ** 2) continue;
        if (this.companions!.supply(1) !== false) this.assistReady = false;
        break;
      }
    }
    if (s.inkReserve > 0 && p.ink < 0.3 && !w.brush.active) {
      p.ink = Math.min(1, p.ink + s.inkReserve);
      s.inkReserve = 0;
      w.audio.sfx('item_ink', { vol: 0.7 });
    }
    if (s.magnetSeconds > 0) {
      s.magnetSeconds = Math.max(0, s.magnetSeconds - dt);
      const list = w.items.list;
      for (let i = 0; i < list.length; i++) {
        const it = list[i];
        if (!it.dead && (it.x - p.x) ** 2 + (it.y - p.y) ** 2 <= 48400) it.homing = true;
      }
    }
    if (s.wardCharges > 0 && p.invuln <= 0 && p.bombT <= 0) {
      const bl = w.bullets.list;
      let threatened = false;
      for (let i = 0; i < bl.length; i++) {
        const b = bl[i];
        if (b.dead) continue;
        const rr = b.radius + p.hitR + 22;
        if ((b.x - p.x) ** 2 + (b.y - p.y) ** 2 <= rr * rr) { threatened = true; break; }
      }
      if (threatened) {
        s.wardCharges--;
        p.invuln = 0.5;
        for (let i = 0; i < bl.length; i++) {
          const b = bl[i];
          if (!b.dead && !b.hard && (b.x - p.x) ** 2 + (b.y - p.y) ** 2 < 10000) b.dead = true;
        }
        w.fx.shockwave(p.x, p.y, 100, 6, 0.35);
        w.audio.sfx('counter_success', { vol: 0.75 });
      }
    }
  }

  /** Called only by Brush.resolve after a stroke passes its length gate. */
  onBrushRelease(pts: readonly number[], hits: number, erased: number, sealed: number, loops?: number[][]): void {
    const p = this.world.player, s = this.state;
    if (!p.alive || pts.length < 4) return;
    if (s.returnCharges > 0 && p.ink < 1 && (hits > 0 || erased > 0 || sealed > 0)) {
      s.returnCharges--;
      p.ink = Math.min(1, p.ink + 0.22);
    }
    if (!s.sealCharges) return;
    if (loops?.length) {
      s.sealCharges--;
      for (const poly of loops) {
        const bb = polyBounds(poly);
        this.progression.addField((bb.minX + bb.maxX) / 2, (bb.minY + bb.maxY) / 2, 110, 2);
      }
    } else if (loops === undefined && sealed > 0) {
      s.sealCharges--;
      this.progression.addField(pts[pts.length - 2], pts[pts.length - 1], 110, 2);
    }
  }
}

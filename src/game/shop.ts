import { polyBounds } from '../core/math';
import type { World } from './world';
import type { Progression } from './progression';
import type { CompanionSystem } from './companion';

export type ShopCompanions = Pick<CompanionSystem, 'canPursue' | 'supply'>;

export const SHOP_GOODS = [
  { id: 'ink-cache', name: '储墨匣', description: '墨量低于三成时，自动补满一次。', cost: 2, category: '墨术', reason: '留墨救急' },
  { id: 'return-scroll', name: '回锋笺', description: '墨不足七成时，命中或清弹返三成墨。共 3 次。', cost: 2, category: '墨术', reason: '连续运笔' },
  { id: 'seal-pin', name: '定影针', description: '接下来 2 笔画圈，圈心消弹灼敌 4 秒。', cost: 2, category: '墨术', reason: '封住来路' },
  { id: 'arrow-kit', name: '改轨矢', description: '追踪矢升一级，自动追打侧翼。', cost: 2, category: '兵装', reason: '补两翼火力' },
  { id: 'partner-supply', name: '伙伴补给匣', description: '主武器击中首领或敌人贴近时，伙伴自动合击一次。', cost: 2, category: '兵装', reason: '追打首领' },
  { id: 'blank-charm', name: '留白护符', description: '遇险时清除近身普通弹，护体 1 秒。限一次。', cost: 3, category: '守备', reason: '防近身弹' },
  { id: 'magnet-spool', name: '牵星丝', description: '自动吸取全场掉落，持续 60 秒。', cost: 2, category: '守备', reason: '专心躲弹' },
  { id: 'tide-flask', name: '潮生瓶', description: '补 1 发泼墨，可用来全屏消弹。', cost: 2, category: '墨术', reason: '留一发脱险' },
  { id: 'burst-seal', name: '逐星印', description: '命中或清弹后，补满墨并自动追击 4 秒。共 2 次。', cost: 4, category: '墨术', reason: '收笔追击' },
  { id: 'heart-knot', name: '续命结', description: '多 1 条命。险弹逼近时自动清弹护身一次。', cost: 5, category: '守备', reason: '备战首领' },
  { id: 'brush-kit', name: '龙毫套装', description: '笔力升一级。墨量低于三成时补满一次。', cost: 4, category: '墨术', reason: '笔锋更宽更强' },
  { id: 'bomb-kit', name: '潮生套装', description: '泼墨升一级，立即补 2 发泼墨。', cost: 4, category: '墨术', reason: '强化泼墨' },
  { id: 'forge', name: '锻羽套装', description: '主武器和追踪矢各升一级。', cost: 4, category: '兵装', reason: '补足火力' },
] as const;
export type ShopItemId = typeof SHOP_GOODS[number]['id'];
export interface ShopItem {
  id: ShopItemId; name: string; description: string; cost: number; reason: string;
  category: '墨术' | '兵装' | '守备'; count: number; state: string;
}

// 每幕两站。首站补流派，第二站为接下来的首领留后手。第三栏展示可攒券购买的组合。
const SHELVES: readonly [ShopItemId, ShopItemId, ShopItemId][] = [
  ['arrow-kit', 'blank-charm', 'brush-kit'],
  ['tide-flask', 'partner-supply', 'heart-knot'],
  ['seal-pin', 'magnet-spool', 'forge'],
  ['partner-supply', 'blank-charm', 'bomb-kit'],
  ['ink-cache', 'return-scroll', 'burst-seal'],
  ['tide-flask', 'blank-charm', 'heart-knot'],
];

export interface ShopState {
  inkReserve: number; wardCharges: number; magnetSeconds: number; returnCharges: number;
  sealCharges: number; rushCharges: number; assistCharges: number; purchases: number;
}

const EMPTY: ShopState = {
  inkReserve: 0, wardCharges: 0, magnetSeconds: 0, returnCharges: 0,
  sealCharges: 0, rushCharges: 0, assistCharges: 0, purchases: 0,
};

export class ShopSystem {
  credits = 0;
  offers: ShopItem[] = [];
  readonly state = { ...EMPTY };
  private chapter = 0;
  private visits = new Set<number>();
  private previous: ShopItemId[] = [];
  private saved?: ShopItemId;

  constructor(readonly world: World, readonly progression: Progression, readonly companions?: ShopCompanions) {}

  private remaining(id: ShopItemId): number {
    const s = this.state;
    switch (id) {
      case 'ink-cache': return s.inkReserve;
      case 'blank-charm': return s.wardCharges;
      case 'magnet-spool': return Math.ceil(s.magnetSeconds);
      case 'return-scroll': return s.returnCharges;
      case 'seal-pin': return s.sealCharges;
      case 'burst-seal': return s.rushCharges;
      case 'partner-supply': return s.assistCharges;
      default: return 0;
    }
  }

  get carried(): string[] {
    const out: string[] = [];
    for (const g of SHOP_GOODS) {
      const n = this.remaining(g.id);
      if (n) out.push(g.name + (g.id === 'magnet-spool' ? ` ${n}秒` : n > 1 ? ` ×${n}` : ''));
    }
    return out;
  }

  resetRun(): void {
    this.credits = 0;
    this.previous = [];
    this.saved = undefined;
    Object.assign(this.state, EMPTY);
    this.resetStage();
  }

  resetStage(): void {
    this.offers = [];
    this.visits.clear();
    this.chapter = 0;
  }

  captureBag() {
    return {credits:this.credits, saved:this.saved, previous:[...this.previous], state:{...this.state}};
  }

  restoreBag(data: ReturnType<ShopSystem['captureBag']>) {
    this.credits = data.credits;
    this.saved = data.saved;
    this.previous = [...data.previous];
    for (const key of Object.keys(EMPTY) as (keyof ShopState)[]) this.state[key] = data.state[key];
  }

  private available(id: ShopItemId): boolean {
    const p = this.world.player;
    switch (id) {
      case 'arrow-kit': return p.missile < 4;
      case 'forge': return p.power < 8 && p.missile < 4;
      case 'partner-supply': return !!this.companions?.canPursue();
      case 'tide-flask': return p.bombs < 7;
      case 'bomb-kit': return p.bombs <= 5 && this.progression.bombLevel < 5;
      case 'brush-kit': return this.progression.brushLevel < 5;
      case 'magnet-spool': return !this.progression.has('W3') && this.chapter < 4;
      default: return true;
    }
  }

  private reason(id: ShopItemId, fallback: string): string {
    const p = this.world.player, has = (key: string) => this.progression.has(key);
    if (id === 'return-scroll' && has('W1')) return '回斩续墨';
    if (id === 'seal-pin' && has('W2')) return '留圈加灼伤';
    if ((id === 'tide-flask' || id === 'bomb-kit') && (has('I1') || has('I2'))) return '再铺墨池';
    if (id === 'arrow-kit' && p.weapon === 'red' && has('R1')) return '补双翼空隙';
    if (id === 'forge') return `火力 ${p.power} → ${p.power + 1}`;
    if (id === 'brush-kit') return `笔力 ${this.progression.brushLevel} → ${this.progression.brushLevel + 1}`;
    if (id === 'heart-knot' && p.lives <= 1) return '余命告急';
    if (id === 'ink-cache' && this.world.stageIndex === 3 && this.chapter < 4) return '留墨引雷';
    if (id === 'blank-charm' && this.chapter === 4) return ['防铜雀羽弹', '防蜃的弹幕', '防鲲鹏弹幕'][this.world.stageIndex - 1] ?? fallback;
    return fallback;
  }

  offerChapter(chapter: number): ShopItem[] {
    if (!Number.isInteger(chapter) || chapter < 1 || chapter > 4 || chapter <= this.chapter || this.offers.length) return this.offers;
    this.chapter = chapter;
    this.visits.add(chapter);
    // 正常每幕收入 3 + 2，首站留下的券足够在首领前买续命结。
    this.credits = Math.min(6, this.credits + (this.visits.size === 1 ? 3 : 2));
    const shelf = (this.world.stageIndex - 1) * 2 + (chapter > 2 ? 1 : 0);
    const [main, spare, combo] = SHELVES[shelf] ?? SHELVES[0];
    const has = (id: string) => this.progression.has(id);
    const paired = has('W1') ? 'return-scroll' : has('W2') ? 'seal-pin' : has('I1') || has('I2') ? 'tide-flask' : main;
    const p = this.world.player;
    const goods = SHOP_GOODS.filter(g => this.available(g.id));
    const add = (item: typeof goods[number]) => {
      this.offers.push({ ...item, count: 1, reason: this.reason(item.id, item.reason),
        state: item.cost <= this.credits ? '可采购' : '补给不足' });
    };
    // 优先可用的新货。库存已齐时，按次数叠加可消耗品，不覆盖上一幕的余量。
    const pick = (preferred: ShopItemId[], premium: boolean) => {
      let list = goods.filter(g => (g.cost >= 4) === premium && !this.offers.some(o => o.id === g.id));
      const affordable = list.filter(g => g.cost <= this.credits);
      if (affordable.length) list = affordable;
      const missing = list.filter(g => !this.remaining(g.id));
      if (missing.length) list = missing;
      const fresh = list.filter(g => !this.previous.includes(g.id));
      if (fresh.length) list = fresh;
      const item = preferred.map(id => list.find(g => g.id === id)).find(Boolean) ?? list[0];
      if (item) add(item);
    };
    pick(chapter <= 2 ? [paired, main] : [main, paired], false);
    // 上次为攒券而跳过的组合多留一站。装备途中升满时，换回常规货物。
    const reserved = goods.find(g => g.id === this.saved && g.cost <= this.credits);
    this.saved = undefined;
    if (reserved) add(reserved);
    else pick(p.bombs === 0 ? ['tide-flask', spare] : [spare, 'blank-charm', 'ink-cache'], false);
    pick(p.lives <= 1 ? ['heart-knot', combo] : [combo, 'burst-seal', 'heart-knot'], true);
    this.previous = this.offers.map(g => g.id);
    return this.offers;
  }

  purchase(id: string): boolean {
    const offer = this.offers.find(g => g.id === id);
    if (!offer || offer.count !== 1 || this.credits < offer.cost || !this.available(offer.id)) return false;
    const p = this.world.player, s = this.state;
    switch (offer.id) {
      case 'ink-cache': s.inkReserve++; break;
      case 'arrow-kit': p.missile++; break;
      case 'partner-supply': s.assistCharges++; break;
      case 'blank-charm': s.wardCharges++; break;
      case 'magnet-spool': s.magnetSeconds += 60; break;
      case 'return-scroll': s.returnCharges += 3; break;
      case 'tide-flask': p.bombs++; break;
      case 'seal-pin': s.sealCharges += 2; break;
      case 'burst-seal': s.rushCharges += 2; break;
      case 'heart-knot': p.lives++; s.wardCharges++; break;
      case 'brush-kit': this.progression.brushLevel++; s.inkReserve++; break;
      case 'bomb-kit': this.progression.bombLevel++; p.bombs += 2; break;
      case 'forge': p.power++; p.missile++; break;
    }
    this.credits -= offer.cost;
    s.purchases++;
    offer.count = 0;
    offer.state = '已采购';
    this.offers = [];
    this.world.audio.sfx('item', { vol: 0.7 });
    return true;
  }

  skip(): void {
    if (!this.offers.length) return;
    this.saved = this.offers.find(g => g.cost > this.credits)?.id;
    this.offers = [];
  }

  update(dt: number): void {
    if (!Number.isFinite(dt) || dt <= 0) return;
    const w = this.world, p = w.player, s = this.state;
    if (!p.alive || p.entering > 0 || w.trial || w.challengeState) return;
    if (s.assistCharges > 0 && this.companions?.canPursue()) {
      // 补给站之后常接远距首领。按主武器的命中点追击，平时保留近身救场。
      const last = p.thunderLock ?? w.lastWeaponTarget;
      let root = last;
      while (root?.parent) root = root.parent; // 铜锁挂在蜃壳上，蜃壳才挂在首领身上。
      const target = last && root?.def.boss && last.hp > 0 && w.targetable(last)
        ? last
        : w.enemies.find(e => e.hp > 0 && w.targetable(e) && (e.x - p.x) ** 2 + (e.y - p.y) ** 2 <= 360 ** 2);
      if (target && this.companions.supply(1, target)) {
        s.assistCharges--;
        w.ui.popup(p.x, p.y - 72, '伙伴补给匣 · 合击', 'chain');
      }
    }
    if (s.inkReserve > 0 && p.ink < .3 && !w.brush.active) {
      p.ink = 1;
      s.inkReserve--;
      w.audio.sfx('item_ink', { vol: .7 });
      w.ui.popup(p.x, p.y - 72, '储墨匣 · 满墨', 'info');
    }
    if (s.magnetSeconds > 0 && (w.enemies.length || w.items.list.length)) {
      s.magnetSeconds = Math.max(0, s.magnetSeconds - dt);
      for (const it of w.items.list) if (!it.dead) it.homing = true;
    }
  }

  /** 实弹走完这一步，玩家的反击和墨墙先接，剩下的近身弹才会消耗护符。 */
  interceptWard(): void {
    const w=this.world, p=w.player, s=this.state;
    if (!s.wardCharges || !p.alive || p.entering > 0 || w.trial || w.challengeState ||
        p.invuln > 0 || p.bombT > 0) return;
    const bl = w.bullets.list;
    for (const b of bl) {
      if (b.dead || b.warning) continue;
      const rr = b.radius + p.hitR + 12;
      if ((b.x - p.x) ** 2 + (b.y - p.y) ** 2 > rr * rr) continue;
      s.wardCharges--;
      p.invuln = 1;
      for (const other of bl) {
        if (!other.dead && !other.hard && (other.x - p.x) ** 2 + (other.y - p.y) ** 2 < 160 ** 2) other.dead = true;
      }
      w.fx.shockwave(p.x, p.y, 160, 6, .35);
      w.audio.sfx('counter_success', { vol: .75 });
      w.ui.popup(p.x, p.y - 72, '留白护符 · 护身', 'info');
      break;
    }
  }

  onBrushRelease(pts: readonly number[], hits: number, erased: number, sealed: number, loops?: number[][]): void {
    const w = this.world, p = w.player, s = this.state;
    if (!p.alive || w.trial || pts.length < 4) return;
    if (hits > 0 || erased > 0 || sealed > 0) {
      if (s.rushCharges > 0 && w.riposte.rush <= 0) {
        s.rushCharges--;
        p.ink = 1;
        w.riposte.rush = 4;
        w.fx.shockwave(p.x, p.y, 260, 8, .44);
        w.ui.popup(p.x, p.y - 72, '逐星印 · 追击', 'chain');
        w.sfx('rush');
      } else if (s.returnCharges > 0 && p.ink < .7) {
        s.returnCharges--;
        p.ink += .3;
        w.ui.popup(p.x, p.y - 72, '回锋笺 · 回墨', 'info');
      }
    }
    if (!s.sealCharges) return;
    if (loops?.length) {
      s.sealCharges--;
      for (const poly of loops) {
        const bb = polyBounds(poly);
        this.progression.addSealPin((bb.minX + bb.maxX) / 2, (bb.minY + bb.maxY) / 2);
      }
    } else if (loops === undefined && sealed > 0) {
      s.sealCharges--;
      this.progression.addSealPin(pts[pts.length - 2], pts[pts.length - 1]);
    }
  }
}

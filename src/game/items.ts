// 道具：浮游反弹（P/武器/炸弹等）、下落（金印奖牌）、自动吸附（子弹化成的金）。
import { PLAY_H, PLAY_W, type WeaponColor } from '../types';
import type { ItemKind } from './enemy';
import { Rng } from '../core/math';

export type ItemType = ItemKind | 'gold';

export class Item {
  x = 0; y = 0; vx = 0; vy = 0;
  age = 0;
  dead = false;
  homing = false;
  reeled = false;
  constructor(readonly kind: ItemType) {}
}

const SPRITE: Record<ItemType, string> = {
  p: 'item_p', weapon: 'item_red', bomb: 'item_bomb', missile: 'item_missile', medal: 'item_medal', ink: 'item_ink', '1up': 'item_1up', gold: 'item_medal',
};

export class Items {
  list: Item[] = [];
  // 物品的飞行方向决定能否接住升级。焰羽、笔屑和渲染帧数不能改变它。
  private drops = new Rng();
  seed = 0;
  start(seed: number): void {
    this.seed = seed >>> 0;
    this.drops = new Rng(this.seed);
  }
  /** 奖牌漏接回调。 */
  onMedalMissed: (() => void) | null = null;

  spawn(kind: ItemType, x: number, y: number): Item {
    const it = new Item(kind);
    it.x = x;
    it.y = y;
    if (kind === 'gold') {
      const a = this.drops.next() * 2 * Math.PI;
      const sp = this.drops.range(90,170);
      it.vx = Math.cos(a) * sp;
      it.vy = Math.sin(a) * sp - 70;
    } else if (kind === 'medal') {
      it.vx = this.drops.range(-30,30);
      it.vy = -160;
    } else {
      it.vx = this.drops.range(-70,70);
      it.vy = -180;
    }
    this.list.push(it);
    return it;
  }

  static sprite(it: Item, weapon: WeaponColor): string {
    if (it.kind === 'weapon') return 'item_' + weapon;
    return SPRITE[it.kind];
  }

  /** dt 为游戏时间。magnet=true 时所有道具被吸向玩家。 */
  tick(dt: number, px: number, py: number, playerAlive: boolean, magnet: boolean, onPick: (it: Item) => void): void {
    const L = this.list;
    const dampGold = Math.exp(-3 * dt);
    const dampMedal = Math.exp(-1.5 * dt);
    const steer = 1 - Math.exp(-14 * dt);
    let w = 0;
    for (let i = 0; i < L.length; i++) {
      const it = L[i];
      it.age += dt;
      const dx = px - it.x, dy = py - it.y;
      const d2 = dx * dx + dy * dy;
      if (playerAlive && (it.homing || magnet || d2 < 8100 || (it.kind === 'gold' && it.age > 0.26))) it.homing = true;
      if (it.homing && playerAlive) {
        const d = Math.sqrt(d2) || 1;
        const sp = Math.min(1650, 560 + it.age * 680);
        const tvx = (dx / d) * sp, tvy = (dy / d) * sp;
        // 保留部分初速度形成优雅的向心弧线，近距离直接吸附防绕圈
        const blend = d2 < 6400 ? 1 : steer;
        it.vx += (tvx - it.vx) * blend;
        it.vy += (tvy - it.vy) * blend;
      } else if (it.kind === 'gold') {
        it.vx *= dampGold;
        it.vy *= dampGold;
      } else if (it.kind === 'medal') {
        it.vy = Math.min(110, it.vy + 400 * dt);
        it.vx *= dampMedal;
      } else {
        // 雷电式浮游：先上抛，然后在屏幕内缓慢反弹，8 秒后放行下落
        it.vy = Math.min(90, it.vy + 300 * dt);
        if (it.age < 8) {
          if (it.x < 30 && it.vx < 0) it.vx = Math.abs(it.vx) + 20;
          if (it.x > PLAY_W - 30 && it.vx > 0) it.vx = -Math.abs(it.vx) - 20;
          if (it.y > PLAY_H - 120 && it.vy > 0) it.vy = -120;
          if (Math.abs(it.vx) < 40) it.vx = (it.vx < 0 ? -1 : 1) * 40;
        }
      }
      it.x += it.vx * dt;
      it.y += it.vy * dt;
      const pdx = px - it.x, pdy = py - it.y;
      const pickR = it.kind === 'gold' ? 32 : 40;
      if (playerAlive && pdx * pdx + pdy * pdy < pickR * pickR) {
        it.dead = true;
        onPick(it);
      } else if (it.y > PLAY_H + 40 || it.x < -80 || it.x > PLAY_W + 80) {
        it.dead = true;
        if (it.kind === 'medal') this.onMedalMissed?.();
      }
      if (!it.dead) L[w++] = it;
    }
    L.length = w;
  }

  clear(): void {
    this.list.length = 0;
  }
}

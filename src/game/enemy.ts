// 敌人实体：移动、朝向、部件挂接、受伤、死亡掉落。行为由 EnemyDef.ai 协程驱动。
import { Ease, type EaseName, lerp } from '../core/math';
import { Clock, Scope, type Co } from '../core/tasks';
import type { SpriteInfo } from '../gl/atlas';
import type { MusicId, DamageSource } from '../types';
import type { G } from './api';
import type { Impact } from './impact';
import { oscillate, type BoneAnimation } from '../core/animation';
import type { SpriteDeform } from '../gl/sprites';

export type ItemKind = 'p' | 'weapon' | 'bomb' | 'missile' | 'medal' | 'ink' | '1up';
export type ExplosionSize = 's' | 'm' | 'l' | 'xl';

export interface EnemyDef {
  /** 名字（Boss 血条显示用）。 */
  name?: string;
  /** 精灵 id（见 DESIGN.md 4.B）。 */
  sprite: string;
  hp: number;
  /** 击破得分，默认 hp × 10。 */
  score?: number;
  /** 碰撞半径，默认取精灵建议半径。 */
  radius?: number;
  /** 额外碰撞圆 [dx, dy, r]（精灵本地坐标，随旋转/镜像变换）。 */
  hits?: [number, number, number][];
  /** 地面单位：随地面滚动、画在空中单位之下、无投影、不与玩家机体碰撞。 */
  ground?: boolean;
  /** 伤害倍率（<1 为装甲，命中音效变为金属声），默认 1。 */
  armor?: number;
  /** 用指定颜色命中弱点时的倍率，默认 1.35。 */
  weakScale?: number;
  /** 专门给画圈拆解的机关。圈内重击仍能一次打掉锁扣，擦边短划不享受。 */
  sealBreak?: boolean;
  /** 死亡爆炸规模，默认按 hp 推算。 */
  explosion?: ExplosionSize;
  /** 死亡掉落。 */
  drops?: ItemKind | ItemKind[];
  /** 动画帧率（帧/秒），精灵有多帧时循环播放。 */
  anim?: number;
  /** attach 部件周期骨骼动画，叠加在 offX/offY/offRot 上。 */
  bone?: BoneAnimation;
  /** 仅改变视觉；碰撞沿用静态 alpha 遮罩。 */
  deform?: SpriteDeform;
  /** 自动朝向：'move' 朝移动方向，'player' 朝玩家。默认不自动旋转。 */
  face?: 'move' | 'player';
  /** 不可被伤害。 */
  invulnerable?: boolean;
  /** 不与玩家机体碰撞。 */
  noCollide?: boolean;
  /** Boss 信息：有此项时由 g.boss() 管理阶段血条。 */
  boss?: { name: string; phases: number; music?: MusicId; departure?: 'flight' | 'dive' | 'lift' };
  /** 渲染层（默认 ground → 'ground'，其余 'air'）。 */
  layer?: 'ground' | 'air';
  /** 行为协程。 */
  ai?: (e: Enemy, g: G) => Co;
  /** 死亡回调（被击破时，不含 silent 移除）。 */
  onDeath?: (e: Enemy, g: G) => void;
}

export type TweenProp = 'offX' | 'offY' | 'offRot' | 'scaleX' | 'scaleY' | 'alpha' | 'angle';

let nextId = 1;

/** 同一轮散射落在长身、双翼或挂件上，仍算命中同一个首领。普通编队各自结算。 */
export function salvoTarget(e: Enemy): Enemy {
  if (e.data.paperOwner) return e.data.paperOwner;
  let hull = e;
  while (hull.parent) hull = hull.parent;
  return hull.def.boss ? hull : e;
}

/** 首领的甲面只吃部分普通笔伤。画圈打断、横划断链、引雷等由各机关直接处理。 */
export function brushImpact(e: Enemy, closed = false): number {
  const hull = salvoTarget(e);
  if (!hull.def.boss || (closed && e.def.sealBreak)) return 1;
  // 破绽时落笔更值。瞄准系数只影响枪弹，画笔不要求战机也飞到该列。
  const open = e.data.shotArmor > 1 || e.data.charging;
  // 小机关可以同时切到两三件，还会连带削减本体血量。圈封仍可单点破甲。
  // 精准圈住独立机关，仍可在一次开瓣内断浪或分次卸翼。龙身多节只共用一条本体血条。
  if (closed && e!==hull && !e.data.paperOwner) return open ? .62 : .32;
  if (closed) return open ? .45 : .23;
  if (e===hull) return open ? .34 : .17;
  return open ? .145 : .075;
}

// 同一笔的正斩和两次回锋共享落墨时机。换目标、换阶段或主动抓住新破绽可以立即再斩。
export interface Cut { angle: number; force: number; spread: number; struck: Map<Enemy,number> }
export const INK_DRY = 2.1;

export function wetCut(e:Enemy,t:number) {
  const ink=e.cut;
  if (!ink || ink.until <= t || ink.phase!==salvoTarget(e).data.phase) return;
  if (!ink.open && (e.data.shotArmor>1 || e.data.charging)) return;
  return ink;
}

export function cutPower(e:Enemy,t:number,cut:Cut):number {
  const hull = salvoTarget(e);
  if (!hull.def.boss) return cut.force;
  const prior = cut.struck.get(e);
  if (prior !== undefined) return prior;
  const ink = wetCut(e,t);
  // 小笔试探后补一记长斩，可以补足整笔的伤害。没有「略低于长度门槛就能一直划」的例外。
  const power = ink ? cut.force-.945*Math.min(ink.force,cut.force) : cut.force;
  if (!ink || cut.force > ink.force) {
    e.cut = {angle:cut.angle-e.angle,force:cut.force,until:ink?.until ?? t+INK_DRY,
      phase:hull.data.phase,open:e.data.shotArmor > 1 || !!e.data.charging};
  }
  const share = power*cut.spread;
  cut.struck.set(e,share);
  return share;
}

export class Enemy {
  readonly id = nextId++;
  x = 0;
  y = 0;
  vx = 0;
  vy = 0;
  /** 渲染旋转（弧度，顺时针）。0 = 精灵原始朝向。 */
  angle = 0;
  private _ang = 0;
  private _cos = 1;
  private _sin = 0;
  scaleX = 1;
  scaleY = 1;
  alpha = 1;
  /** 本体颜色倍率（如残骸压暗）。 */
  tint: [number, number, number] = [1, 1, 1];
  /** 发光倍率。 */
  glow = 1;
  /** 动画帧（anim 为 0 时可手动设置）。 */
  frame = 0;
  hp: number;
  maxHp: number;
  age = 0;
  dead = false;
  /** 动态无敌（如护盾阶段）。 */
  invulnerable: boolean;
  /** 被封印剩余秒数（定身、变红）。 */
  sealed = 0;
  cut?: {angle:number;force:number;until:number;phase:number|undefined;open:boolean};
  /** 只在蓄力期间挂载。三羽真正命中时触发，普通射击、圈封和泼墨不能代领。 */
  onFeather?: () => void;
  /** 墨鸢减速倍率，到期由伙伴系统恢复。 */
  companionSpeed = 1;
  flash = 0;
  /** 受击视觉微震与弹性挤压（纯渲染效果，不影响逻辑坐标与判定）。 */
  hitShake = 0;
  squash = 0;
  hitDirX = 0;
  hitDirY = -1;
  radius: number;
  /** 子弹粗筛需要包住分离的爪尖、翼端等额外命中圆。只在生成时算一次。 */
  readonly hitExtent: number;
  readonly info: SpriteInfo;
  readonly scope: Scope;
  /** 脚本用的临时数据。 */
  data: Record<string, any> = {};
  contact?: Impact['contact'];
  /** 挂在甲面上的弱点。只给穿过该弱点的弹道让路，其余弹仍能打中本体。 */
  shotWindows?: readonly Enemy[];
  children: Enemy[] = [];
  parent: Enemy | null = null;
  /** 作为部件时相对父体的本地偏移（父体精灵坐标）。 */
  offX = 0;
  offY = 0;
  /** 作为部件时的附加旋转。 */
  offRot = 0;
  /** 作为部件时是否镜像。 */
  mirror = false;
  /** 是否随父体一起旋转。 */
  followRot = true;
  /** 命名挂接时需要对齐的部件根，坐标相对精灵原点。 */
  jointRoot: [number, number] = [0, 0];
  /** Boss：阶段中血量降到 0 不会死亡，由阶段逻辑处理。 */
  phaseLock = false;
  lastDamageSource: DamageSource = 'neutral';

  constructor(readonly def: EnemyDef, info: SpriteInfo, parentScope: Scope) {
    this.info = info;
    this.hp = this.maxHp = def.hp;
    this.radius = def.radius ?? info.radius;
    let extent = Math.max(this.radius, info.maskR);
    if (def.hits) for (const [x,y,r] of def.hits) extent = Math.max(extent, Math.hypot(x,y) + r);
    this.hitExtent = extent;
    this.invulnerable = !!def.invulnerable;
    this.scope = new Scope(parentScope);
  }

  /** 缓存的 cos(angle) / sin(angle)，仅角度变化时重算。 */
  get cosA(): number {
    if (this._ang !== this.angle) {
      this._ang = this.angle;
      this._cos = Math.cos(this.angle);
      this._sin = Math.sin(this.angle);
    }
    return this._cos;
  }

  get sinA(): number {
    if (this._ang !== this.angle) {
      this._ang = this.angle;
      this._cos = Math.cos(this.angle);
      this._sin = Math.sin(this.angle);
    }
    return this._sin;
  }

  get hpFrac(): number {
    return this.maxHp > 0 ? Math.max(0, this.hp / this.maxHp) : 0;
  }

  /** 在本敌人的作用域内启动协程（敌人死亡时自动取消）。 */
  run(co: Co): Co {
    return this.scope.run(co);
  }

  /** 设置速度（方向角 + 速率）。 */
  vel(angle: number, speed: number): this {
    this.vx = Math.cos(angle) * speed;
    this.vy = Math.sin(angle) * speed;
    return this;
  }

  stop(): this {
    this.vx = this.vy = 0;
    return this;
  }

  /** 平滑移动到 (x,y)，耗时 sec 秒。移动期间忽略速度。 */
  *moveTo(x: number, y: number, sec: number, ease: EaseName = 'outCubic'): Co {
    const sx = this.x, sy = this.y, f = Ease[ease];
    this.vx = this.vy = 0;
    let t = 0;
    while (t < sec && !this.dead) {
      yield;
      t += Clock.dt * this.companionSpeed;
      const k = f(Math.min(1, t / sec));
      this.x = lerp(sx, x, k);
      this.y = lerp(sy, y, k);
    }
  }

  *moveBy(dx: number, dy: number, sec: number, ease: EaseName = 'inOutQuad'): Co {
    yield* this.moveTo(this.x + dx, this.y + dy, sec, ease);
  }

  /** 平滑插值任意数值属性（用于 Boss 部件展开、开壳、化鹏等变身动画）。 */
  *tween(prop: TweenProp, to: number, sec: number, ease: EaseName = 'inOutCubic'): Co {
    const from = this[prop], f = Ease[ease];
    if (sec <= 0) { this[prop] = to; return; }
    let t = 0;
    while (t < sec && !this.dead) {
      yield;
      t += Clock.dt * this.companionSpeed;
      this[prop] = lerp(from, to, f(Math.min(1, t / sec)));
    }
    if (!this.dead) this[prop] = to;
  }

  /** 精灵本地坐标 (lx, ly) → 世界坐标（考虑旋转、缩放、镜像）。 */
  local(lx: number, ly: number): { x: number; y: number } {
    const sx = this.scaleX * (this.mirror ? -1 : 1);
    const px = lx * sx, py = ly * this.scaleY;
    const c = this.cosA, s = this.sinA;
    return { x: this.x + px * c - py * s, y: this.y + px * s + py * c };
  }

  /** 挂点世界坐标。挂点不存在时返回中心并在控制台警告一次。 */
  anchor(name: string): { x: number; y: number } {
    const a = this.info.anchors[name];
    if (!a) {
      if (!this.data['__warn_' + name]) {
        this.data['__warn_' + name] = 1;
        console.warn(`精灵 ${this.info.id} 缺少挂点 ${name}`);
      }
      return { x: this.x, y: this.y };
    }
    return this.local(a[0], a[1]);
  }

  /** 部件相对父体的挂接位置更新（零对象分配）。 */
  syncToParent(): void {
    const p = this.parent;
    if (!p) return;
    const bone = this.def.bone;
    const bx = this.offX + (bone?.x ? oscillate(bone.x, this.age) : 0);
    const by = this.offY + (bone?.y ? oscillate(bone.y, this.age) : 0);
    const psx = p.scaleX * (p.mirror ? -1 : 1);
    const ppx = bx * psx, ppy = by * p.scaleY;
    const pc = p.cosA, ps = p.sinA;
    const wx = p.x + ppx * pc - ppy * ps;
    const wy = p.y + ppx * ps + ppy * pc;
    const rot = this.offRot + (bone?.rot ? oscillate(bone.rot, this.age) : 0);
    if (this.followRot) this.angle = p.angle + rot * (p.mirror ? -1 : 1);
    const jx = this.jointRoot[0], jy = this.jointRoot[1];
    if (jx === 0 && jy === 0) {
      this.x = wx;
      this.y = wy;
      return;
    }
    const sx = this.scaleX * (this.mirror ? -1 : 1);
    const rx = jx * sx, ry = jy * this.scaleY;
    const c = this.cosA, s = this.sinA;
    this.x = wx - (rx * c - ry * s);
    this.y = wy - (rx * s + ry * c);
  }
}

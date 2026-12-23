// 游戏世界：实现关卡接口 G，负责实体更新、碰撞、计分、Boss 阶段、绘制调度。
import { DIFFS, type DiffCfg, type Difficulty } from '../core/difficulty';
import type { Input } from '../core/input';
import { Rng, angleTo, approach, clamp, segDist2 } from '../core/math';
import { Clock, Scope, fork, until, wait, type Co } from '../core/tasks';
import { PK } from '../gl/particles';
import { drawSpirit, stepSpirit } from '../art/nine-spirits';
import { drawDragonRig } from '../art/dragon-rig';
import { bossParts } from '../art/boss-rig';
import type { BossActor } from '../stages/boss-kit';
import { workshopFrame } from '../art/workshop';
import { tideBeat, turningTide } from '../art/turning-tide';
import { RS } from '../gl/ribbons';
import type { Renderer } from '../gl/renderer';
import { SHEETED } from '../art/sprites_ch1_art';
import { PLAY_H, PLAY_W, type DamageSource, type DialogueActor, type GameAudio, type GameUI, type HudState, type MusicId, type Sfx, type SoundOptions } from '../types';
import type { BossOpts, ChallengeOpts, ExplosionPalette, ForceOpts, G, Laser, LaserOpts, PhaseOpts } from './api';
import { InkTrial, rescueTrial, type Rescue } from './ink-trial';
import { BridgeRaid } from './bridge-raid';
import type { ReturnTrip } from './return-trip';
import type { NineRun } from './nine-run';
import type { LanternRace } from './lantern-race';
import { deliverWrit, returnGuardian } from './departure';
import { Riposte } from './riposte';
import { GrazeBurst } from './graze';
import { Brush } from './brush';
import { Bullet, BulletPool, type BulletStyle } from './bullets';
import { MASK_CELL } from '../gl/atlas';
import { Enemy, type EnemyDef, type ItemKind } from './enemy';
import { FxSystem } from './fx';
import { Item, Items } from './items';
import { Mantra } from './mantra';
import { PaperDecoy } from './paper-decoy';
import { Player } from './player';
import { THUNDER_N } from './shot-pattern';
import { CombatJournal, type HitKind } from './combat-log';
import { ImpactHistory, type Impact } from './impact';
import { Progression } from './progression';
import { CompanionSystem } from './companion';
import { ComboSystem } from './combos';
import { ShopSystem } from './shop';
import { Roll } from './roll';
import { INK_NAMES, InkScore } from './ink-score';
import { Skills } from './skills';
import { MoveSystem } from './moves';
import { fieldGoal } from './field-goal';

const MEDALS = [100, 200, 500, 1000, 2000, 3000, 5000, 8000, 10000];
const EXTENDS = [1_000_000, 3_000_000, 6_000_000];
const CHAIN_WINDOW = 2.6;
const LASER_COL: Record<NonNullable<LaserOpts['color']>, [number, number, number]> = {
  cyan: [0.3, 1.4, 1.8], magenta: [1.8, 0.3, 1.3], violet: [1.0, 0.45, 2.0], amber: [2.0, 0.9, 0.2], red: [2.0, 0.25, 0.15], gold: [2.0, 1.4, 0.45],
};

class EnemyLaser implements Laser {
  /** 伤害结束后只留下彩色余光。 */
  get fading() { return this.t > this.o.warn + this.o.duration; }
  private static nextId = 1;
  readonly id = EnemyLaser.nextId++;
  t = 0;
  dead = false;
  firedSfx = false;
  constructor(public x: number, public y: number, public angle: number, readonly o: Required<Omit<LaserOpts, 'follow' | 'anchor'>> & LaserOpts) {}
  kill(): void { this.dead = true; }
}

interface Tween { set: (v: number) => void; from: number; to: number; t: number; dur: number }

export class World implements G {
  testOptions: import('./test-options').TestRunOptions | null = null;
  chapterPath: G['chapterPath'] = {};
  reply?: import('./reply-drill').ReplyDrill;
  checkpointTarget: string | null = null;
  currentCheckpoint = '';
  checkpoint(id: string): boolean {
    if (this.checkpointTarget && this.checkpointTarget !== id) return false;
    this.checkpointTarget = null;
    this.currentCheckpoint = id;
    return true;
  }
  testBossPhase(id: string): number | undefined {
    return this.testOptions?.checkpoint === id ? this.testOptions.bossPhase : undefined;
  }
  get seekingCheckpoint(): boolean { return this.checkpointTarget !== null; }
  readonly journal = new CombatJournal(this);
  readonly rng = new Rng(20260930);
  readonly fx: FxSystem;
  readonly bullets = new BulletPool();
  private readonly impacts = new ImpactHistory();
  lastImpact?: Impact;
  readonly items = new Items();
  readonly player: Player;
  readonly paperDecoy = new PaperDecoy(this);
  readonly mantra: Mantra;
  readonly brush: Brush;
  readonly riposte = new Riposte(this);
  readonly grazeBurst = new GrazeBurst(this);
  rescued = 0;
  readonly rescuedAt = new Set<string>();
  returnTrip?: ReturnTrip;
  bridge: BridgeRaid | null = null;
  trial: InkTrial | null = null;
  /** 每一幕真正收笔的轨迹。只存落印所需的点，不保存输入设备或帧记录。 */
  signatures: number[][] = [[], [], []];
  /** 终幕落印后仍可飞行拾物，不再对已解救的角色发起攻击。 */
  stageSealed = false;
  private arrival?: HudState['arrival'];
  get arrivalActive() { return !!this.arrival; }
  // 接过纸替身、原契或原签时仍可追拾掉落物，停火以免遮住卷面。
  get inheriting() { return this.arrival?.id === 'PAPER' || !!this.bossE?.data.writ; }
  readonly progression: Progression;
  readonly companions: CompanionSystem;
  readonly combos: ComboSystem;
  readonly moves: MoveSystem;
  readonly shop: ShopSystem;
  readonly roll = new Roll(this);
  readonly inkScore = new InkScore();
  readonly skills = new Skills(this);
  onInkScore: (bossName: string) => void = () => {};
  challengeState: (ChallengeOpts & { remaining: number; result: boolean | null; elapsed: number }) | null = null;
  restLabel = '';
  onMilestone: (label: string) => void = () => { this.restLabel = ''; };
  debugAuto = false;
  ranked = true;
  race: LanternRace | null = null;
  nine: NineRun | null = null;
  readonly contentStats = { bodies: 0, types: new Set<string>(), challenges: 0, successes: 0, failures: 0, milestones: 0 };
  enemies: Enemy[] = [];
  private readonly detached: { part:Enemy; at:number; side:number }[] = [];
  readonly closeShots: Bullet[] = [];
  private enemyById = new Map<number, Enemy>();
  private lasers: EnemyLaser[] = [];
  private forces: (ForceOpts & { left: number })[] = [];
  root = new Scope();

  // 时间
  t = 0;
  dt = 1 / 60;
  time = 0;
  real = 0;
  /** 只在实战中按实秒推进。顿帧仍能出招，读菜单和决死冻结不消耗接招时间。 */
  playTime = 0;
  timeScale = 1;
  /** 戏剧性短慢放（如 Boss 击破终爆、化鹏变身），独立于执笔子弹时间。 */
  dramaSlow = 0;
  frameNo = 0;
  scroll = 0;
  private scrollV = 60;
  private tweens: Tween[] = [];
  private bgFlashAmt = 0;

  // 计分与连击
  score = 0;
  hiScore = 0;
  chain = 0;
  private chainT = 0;
  maxChain = 0;
  graze = 0;
  private grazeCombo = 0;
  private grazeComboT = 0;
  private goldSfxT = 0;
  private hitSfxT = 0;
  private medalIdx = 0;
  kills = 0;
  private squadKills = 0;
  noMiss = true;
  private extendIdx = 0;
  private grazeSfxT = 0;
  rank = 0;
  diff: DiffCfg = DIFFS.normal;
  diffId: Difficulty = 'normal';

  // Boss 显示
  private bossE: Enemy | null = null;
  /** 自己画战场和身体的首领。 */
  private get actor(): BossActor | undefined { return this.bossE?.data.actor; }
  get fightingBoss() { return this.bossPhaseLimit > 0; }
  // 放线时纸龙还在近景，等它掠过才自动起枪。手动射击仍由玩家决定。
  get canAutoFire(): boolean {
    const paper = this.bossE?.data.paperBattle;
    const actor = this.actor;
    return this.enemies.length > 0 && (!paper || paper.enabled) && (!actor || actor.ready);
  }
  get activeBossPhase(): number { return this.bossE?.data.phase ?? 1; }
  private releaseBomb = 0;
  /** 辅助动作与泼墨共键。求助或反制后须先松开，快速连按也不扣库存。 */
  get bombLocked() { return this.releaseBomb > 0; }
  get bombBlocked(): boolean {
    return !!(this.trial || this.stageSealed || this.challengeState?.action === 'bomb' || this.bridge?.waiting || this.bridge?.plan.resolved === 0
      || this.transforming || this.bossE?.data.offer || this.awaitingSeal || this.inheriting);
  }
  /** 读最后一个目标本身的血量，覆盖回位、退场、交心和重试。停火后仍有目标就允许补射。 */
  get awaitingSeal(): boolean {
    const phase = this.bossE?.data;
    const lock: Enemy | undefined = phase?.finalLock;
    return !!phase?.paperBurned || !!phase?.finalStroke || !!lock && (lock.dead || lock.hp <= 0);
  }
  get transforming(): boolean { return !!this.bossE?.data.metamorph || !!this.actor?.truce; }
  private bossPhases = 0;
  private bossPhaseT = 0;
  private bossPhaseLimit = 0;

  /** 由 Game 设置。 */
  onGameOver: () => void = () => {};
  stageIndex = 1;
  stageName = '';

  constructor(readonly r: Renderer, readonly audio: GameAudio, readonly ui: GameUI, readonly input: Input) {
    // 画质与绘制频率会改变特效抽样数。亮鳞、掉落等实战随机序列独立。
    this.fx = new FxSystem(r, audio, new Rng(20261001));
    this.player = new Player(this);
    this.mantra = new Mantra(this);
    this.brush = new Brush(this);
    this.progression = new Progression(this);
    this.companions = new CompanionSystem(this, this.progression);
    this.combos = new ComboSystem(this, this.progression, this.companions);
    this.moves = new MoveSystem(this);
    this.shop = new ShopSystem(this, this.progression, this.companions);
    this.items.onMedalMissed = () => { this.medalIdx = 0; };
  }

  // ================================================================ 生命周期

  /** 新关卡开始前重置场景（保留玩家状态与分数）。 */
  resetStage(): void {
    this.impacts.reset();
    this.lastImpact = undefined;
    this.testOptions = null;
    this.reply = undefined;
    this.checkpointTarget = null;
    this.currentCheckpoint = '';
    this.chapterPath = {};
    this.root.cancel();
    this.root = new Scope();
    this.enemies.length = 0;
    this.detached.length = 0;
    this.closeShots.length = 0;
    this.enemyById.clear();
    this.lastWeaponTarget = null;
    this.lasers.length = 0;
    this.forces.length = 0;
    this.bullets.clear();
    this.items.clear();
    this.brush.clear();
    this.mantra.clear();
    this.fx.clear();
    this.tweens.length = 0;
    // 云梭每九帧拦一次弹。上一局多看几帧退场，不能改变重练时的拦截和拾取。
    this.frameNo = 0;
    this.t = 0;
    this.scroll = 0;
    this.scrollV = 60;
    this.dramaSlow = 0;
    this.bossE = null;
    this.stageSealed = false;
    this.arrival = undefined;
    this.paperDecoy.resetStage();
    this.race = this.nine = null;
    this.bossPhaseLimit = this.bossPhaseT = this.bossPhases = 0;
    this.timeScale = 1;
    this.maxChain = this.chain = this.chainT = 0;
    this.kills = 0;
    this.squadKills = 0;
    this.graze = 0;
    this.grazeCombo = this.grazeComboT = 0;
    this.hitSfxT = this.goldSfxT = this.grazeSfxT = 0;
    this.noMiss = true;
    this.brush.sealed = 0;
    this.trial = null;
    this.bridge = null;
    this.rescued = 0;
    this.rescuedAt.clear();
    this.returnTrip = undefined;
    this.riposte.reset();
    this.grazeBurst.reset();
    this.challengeState = null;
    this.releaseBomb = 0;
    this.restLabel = '';
    this.progression.resetStage();
    this.companions.resetStage();
    this.combos.resetStage();
    this.moves.resetStage();
    this.shop.resetStage();
    this.roll.reset();
    this.skills.clearEffects();
    this.contentStats.bodies = this.contentStats.challenges = this.contentStats.successes = this.contentStats.failures = this.contentStats.milestones = 0;
    this.contentStats.types.clear();
    this.r.fluid.clear();
    this.r.partLow.reset();
    this.r.partHigh.reset();
    this.audio.setBrushLoop?.(false);
  }

  setDifficulty(d: Difficulty): void {
    this.diffId = d;
    this.diff = DIFFS[d];
  }
  get difficulty(): DiffCfg { return this.diff; }

  newGame(dropSeed = Math.floor(Math.random() * 0x100000000)): void {
    this.items.start(dropSeed);
    this.signatures = [[], [], []];
    this.paperDecoy.bond = undefined;
    this.impacts.reset();
    this.lastImpact = undefined;
    this.resetScore();
    this.player.startLives = this.diff.lives;
    this.player.startBombs = this.diff.bombs;
    this.player.reset(true);
    this.progression.resetRun();
    this.companions.resetRun();
    this.combos.resetRun();
    this.moves.resetRun();
    this.shop.resetRun();
    this.inkScore.resetRun();
    this.skills.resetRun();
  }

  resetScore(): void {
    this.score = this.chain = this.chainT = this.medalIdx = this.extendIdx = 0;
  }

  /** 只留本幕开局时能从上一幕带来的东西。敌弹、行动和计时由 resetStage 清空。 */
  captureStageStart() {
    const { score, extendIdx, medalIdx } = this;
    const { lives, bombs, power, weapon, missile, ink } = this.player;
    const { total, lastId } = this.moves;
    const team = this.companions.team.map(({level, xp, effective}) => ({level, xp, effective}));
    return {
      score, extendIdx, medalIdx, lives, bombs, power, weapon, missile, ink,
      total, lastId, combos:this.combos.total, team, stats:{ ...this.companions.stats },
      growth:this.progression.captureGrowth(), bag:this.shop.captureBag(),
      signatures:this.signatures.map(p => p.slice()),
      paperBond:this.paperDecoy.bond ? { ...this.paperDecoy.bond } : undefined,
    };
  }

  restoreStageStart(data: ReturnType<World['captureStageStart']>) {
    this.signatures = data.signatures?.map(p => p.slice()) ?? [[], [], []];
    this.paperDecoy.bond = data.paperBond ? { ...data.paperBond } : undefined;
    this.score = data.score;
    this.extendIdx = data.extendIdx;
    this.medalIdx = data.medalIdx;
    const { lives, bombs, power, weapon, missile, ink, total, lastId } = data;
    Object.assign(this.player, { lives, bombs, power, weapon, missile, ink });
    Object.assign(this.moves, { total, lastId });
    this.combos.total = data.combos;
    this.companions.team.forEach((member, i) => {
      const {level,xp,effective} = data.team[i];
      Object.assign(member, { level, xp, effective });
    });
    const {damage, blocked, bound} = data.stats;
    Object.assign(this.companions.stats, { damage, blocked, bound, ink:data.stats.ink });
    this.progression.restoreGrowth(data.growth);
    this.shop.restoreBag(data.bag);
  }

  // ================================================================ 每帧

  tick(realDt: number): void {
    this.journal.tick(realDt);
    const p = this.player;
    if (p.deathbombT > 0) {
      // 决死时只读泼墨输入。保留命中帧，暂停关卡计时、敌弹、拾取和伙伴行动。
      this.dt = Clock.dt = 0;
      p.update(realDt, 0);
      return;
    }
    this.playTime += realDt;
    // 免费动作按下时只允许当前场景读取这次输入。进入下一帧可能已经没有原来的场景。
    if (this.bombBlocked && (this.input.pressed('bomb') || this.input.down('bomb'))) this.releaseBomb = .18;
    else if (this.releaseBomb > 0 && !this.input.down('bomb')) this.releaseBomb = Math.max(0, this.releaseBomb - realDt);
    if (this.releaseBomb > 0 && !this.bombBlocked) this.input.consume('bomb');
    if (this.moves.consumeHitstop(realDt)) {
      this.real += realDt;
      this.dt = 0;
      Clock.dt = 0;
      // 顿帧仍读取射击、换色、执笔与下一条指令，位置与战斗时钟保持不变
      const oldWeapon = p.weapon;
      p.update(0, 0);
      this.mantra.update(realDt);
      if (p.weapon !== oldWeapon) this.combos.record('weaponChange', p.weapon);
      this.brush.update(realDt);
      this.moves.update(realDt, 0);
      this.fx.update(0, realDt, this.real);
      return;
    }
    this.frameNo++;
    // 子弹时间（执笔 0.25x，戏剧慢放 0.35x）
    if (this.dramaSlow > 0) this.dramaSlow = Math.max(0, this.dramaSlow - realDt);
    const target = Math.min(this.mantra.timeScale, this.brush.active ? this.bossE?.data.brushPace ?? Brush.SLOW : this.dramaSlow > 0 ? 0.35 : 1);
    this.timeScale = approach(this.timeScale, target, this.brush.active ? 14 : 7, realDt);
    const slow = this.brush.active ? (1 - this.timeScale) / 0.75 : clamp((1 - this.timeScale) / 0.75, 0, 1) * (this.dramaSlow > 0 ? 0.35 : 1);
    this.audio.setSlowmo(this.brush.active ? (1 - this.timeScale) / 0.75 : 0);
    // 召唤使用自身的背景压暗。执笔、泼墨都减速时仍保留笔迹辨识度。
    this.r.post.inkMode = this.mantra.cast && !this.brush.active ? 0 : slow;
    const dt = realDt * this.timeScale;
    this.dt = dt;
    Clock.dt = dt;
    this.t += dt;
    while (this.detached.length && this.t - this.detached[0].at >= .83) this.detached.shift();
    if (this.arrival && (this.arrival.progress += dt / (this.inheriting ? 2.55 : 1.94)) >= 1) this.arrival = undefined;
    this.time += dt;
    this.real += realDt;
    // 一帧可包含多次战斗更新。所有新粒子和接触痕迹都从命中那一步开始计时。
    this.r.partHigh.time = this.r.partLow.time = this.time;

    // 补间原地压缩
    let twW = 0;
    for (let i = 0; i < this.tweens.length; i++) {
      const tw = this.tweens[i];
      tw.t += dt;
      const k = Math.min(1, tw.t / tw.dur);
      tw.set(tw.from + (tw.to - tw.from) * (k * k * (3 - 2 * k)));
      if (tw.t < tw.dur) this.tweens[twW++] = tw;
    }
    this.tweens.length = twW;
    this.scroll += this.scrollV * dt;
    this.r.fluid.drift = this.scrollV * 0.9;
    if (this.bgFlashAmt > 0) this.bgFlashAmt = Math.max(0, this.bgFlashAmt - realDt * 2.5);

    // 本帧按集中完成场景动作时，留住已攒好的金羽。
    const focusPress = !this.challengeState && !this.trial && this.input.pressed('focus');
    this.trial?.tick(this, realDt);
    this.updateChallenge(realDt);
    this.progression.update(dt);
    this.shop.update(realDt);
    if (this.input.pressed('focus') && !this.challengeState && !this.trial) this.combos.record('focus');

    const oldWeapon = p.weapon;
    this.skills.beginFrame(realDt);
    p.update(realDt, dt);
    this.roll.update(realDt);
    this.skills.update(realDt, dt);
    this.grazeBurst.update(dt, focusPress);

    // 力场原地压缩
    let fW = 0;
    for (let i = 0; i < this.forces.length; i++) {
      const f = this.forces[i];
      f.left -= dt;
      if (f.left > 0 && !f.source?.dead) {
        const dx = f.x - p.x, dy = f.y - p.y, d2 = dx * dx + dy * dy;
        if (p.alive && d2 < f.radius * f.radius && !this.challengeState) {
          const distance = Math.sqrt(d2);
          const k = Math.min(1, f.left * 4) * Math.min(1, (f.radius - distance) / (f.radius * 0.25));
          const sign = f.mode === 'repel' ? -1 : 1;
          const inv = 1 / Math.max(1, distance);
          const vx = f.mode === 'wind' ? f.vx ?? 1 : dx * inv * sign;
          const vy = f.mode === 'wind' ? f.vy ?? 0 : dy * inv * sign;
          p.x = clamp(p.x + vx * f.strength * k * dt, 26, PLAY_W - 26);
          p.y = clamp(p.y + vy * f.strength * k * dt, 50, PLAY_H - 36);
        }
        this.forces[fW++] = f;
      }
    }
    this.forces.length = fW;

    if (p.weapon !== oldWeapon) this.combos.record('weaponChange', p.weapon);
    this.brush.update(realDt);
    if (!this.stageSealed) this.moves.update(realDt, dt);
    if (!this.trial && !this.stageSealed) this.companions.update(dt);
    this.combos.update(dt);
    this.rank = clamp((this.stageIndex - 1) * 0.3 + (p.power - 1) / 7 * 0.25, 0, 1) * this.diff.rank;

    // 协程（关卡脚本 + 敌人 AI）
    this.root.tick();
    const morph = this.bossE?.data.metamorph;
    if (morph) {
      // 鲲与鹏交班时共用同一副甲壳，计时连续，入水与第一下振翅各响一次。
      tideBeat(this, morph.kun.data.tideAt ?? 0, morph.elapsed);
      morph.kun.data.tideAt = morph.elapsed;
    }
    this.bridge?.animate(dt);

    // 敌人更新 + 原地压缩
    const shakeDecay = Math.exp(-18 * realDt);
    const squashDecay = Math.exp(-16 * realDt);
    let eW = 0;
    for (let i = 0; i < this.enemies.length; i++) {
      const e = this.enemies[i];
      if (!e.dead) {
        e.age += dt;
        if (this.nine && e.def.sprite.startsWith('guard_')) stepSpirit(e,dt);
        if (e.flash > 0) e.flash = Math.max(0, e.flash - realDt * 8);
        if (e.hitShake > 0.04) e.hitShake *= shakeDecay; else e.hitShake = 0;
        if (e.squash > 0.002) e.squash *= squashDecay; else e.squash = 0;
        if (e.sealed > 0) {
          e.sealed = Math.max(0, e.sealed - dt);
          e.scope.paused = e.sealed > 0;
        }
        if (e.parent) e.syncToParent();
        else if (e.sealed <= 0) {
          e.x += e.vx * dt * e.companionSpeed;
          e.y += e.vy * dt * e.companionSpeed;
        }
        if (e.def.ground && !e.parent) e.y += this.scrollV * dt;
        if (e.def.face === 'move' && (e.vx || e.vy) && !e.parent) e.angle = Math.atan2(e.vy, e.vx) - Math.PI * 0.5;
        else if (e.def.face === 'player') e.angle = angleTo(e.x, e.y, p.x, p.y) - Math.PI * 0.5;
        const animFps = e.def.anim || e.info.sheet?.fps || (SHEETED.has(e.info.id) ? 10 : 0);
        if (animFps && e.info.frames.length > 1) {
          e.frame = workshopFrame(e,this.t,this.brush.reducedMotion) ?? Math.floor(e.age * animFps) % e.info.frames.length;
        }
        // 离场回收
        if (!e.parent && !e.def.boss && e.age > 1.5) {
          const m = 60 + e.radius;
          if (e.y > PLAY_H + m || e.y < -m - 400 || e.x < -m - 200 || e.x > PLAY_W + m + 200) this.remove(e);
        }
      }
      if (e.dead) this.enemyById.delete(e.id);
      else this.enemies[eW++] = e;
    }
    this.enemies.length = eW;

    this.bullets.tick(dt);
    this.skills.intercept();
    this.updateLasers(dt);
    this.moves.interceptCounter();
    if (!this.trial) this.riposte.update(dt);
    this.bridge?.tick(dt);
    this.shop.interceptWard();
    if (!this.trial) this.collide(realDt);
    if (p.deathbombT > 0) return;

    this.items.tick(dt, p.x, p.y, p.alive, p.alive && p.y < 330, (it) => this.pickup(it));

    if (this.chainT > 0) {
      this.chainT -= dt;
      if (this.chainT <= 0) this.chain = 0;
    }
    if (this.grazeSfxT > 0) this.grazeSfxT -= realDt;
    if (this.hitSfxT > 0) this.hitSfxT -= realDt;
    if (this.goldSfxT > 0) this.goldSfxT -= realDt;
    if (this.grazeComboT > 0) { this.grazeComboT -= realDt; if (this.grazeComboT <= 0) this.grazeCombo = 0; }

    this.fx.update(dt, realDt, this.real);
  }

  // ================================================================ 碰撞

  /** 最近一次 shotHit / hitSegment 命中的位置。 */
  hitX = 0;
  hitY = 0;

  /** 外廓同时包含精灵遮罩、机心和各部件。负缩放或旋转时仍要包住全部落点。 */
  private extent(e: Enemy): number {
    return e.hitExtent * Math.max(Math.abs(e.scaleX), Math.abs(e.scaleY));
  }

  targetable(e: Enemy, includeShield = false): boolean {
    if (e.dead || e.data.decorative || (e.invulnerable && !includeShield)) return false;
    const ext = this.extent(e);
    return e.y > -ext && e.y < PLAY_H + ext && e.x > -ext && e.x < PLAY_W + ext;
  }

  /** 零闭包碰撞圆检测。 */
  private hitCircles(e: Enemy, x: number, y: number, r: number, crScale = 1, trace?: ImpactHistory): boolean {
    const asx = Math.abs(e.scaleX), asy = Math.abs(e.scaleY);
    const radius = e.radius * (asx > asy ? asx : asy) * crScale;
    const cr = radius + r;
    const dx = e.x - x, dy = e.y - y;
    const d2 = dx * dx + dy * dy;
    if (d2 < cr * cr) {
      trace?.mark('body', e.id, e.x, e.y, radius);
      return true;
    }
    trace?.frame?.bodies.add(d2, e.id, e.x, e.y, radius);
    const hits = e.def.hits;
    if (hits) {
      const sx = e.scaleX * (e.mirror ? -1 : 1), sy = e.scaleY;
      const c = e.cosA, s = e.sinA;
      for (let i = 0; i < hits.length; i++) {
        const h = hits[i];
        const px = h[0] * sx, py = h[1] * sy;
        const cx = e.x + px * c - py * s, cy = e.y + px * s + py * c;
        const hx = cx - x, hy = cy - y, hd2 = hx * hx + hy * hy;
        const partR = h[2] * asx * crScale, hr = partR + r;
        if (hd2 < hr * hr) {
          trace?.mark('body', e.id, cx, cy, partR, i + 1);
          return true;
        }
        trace?.frame?.bodies.add(hd2, e.id, cx, cy, partR, i + 1);
      }
    }
    return false;
  }

  /** 世界圆 (x,y,r) 是否碰到敌机精灵的实心格（遮罩，复用缓存 cosA/sinA）。 */
  hitMask(e: Enemy, x: number, y: number, r: number): boolean {
    const info = e.info;
    if (info.maskR <= 0) return false;
    const sx = e.scaleX * (e.mirror ? -1 : 1), sy = e.scaleY;
    const asx = Math.abs(sx), asy = Math.abs(sy);
    if (asx < 1e-3 || asy < 1e-3) return false;
    const dx = x - e.x, dy = y - e.y;
    const R = info.maskR * (asx > asy ? asx : asy) + r;
    if (dx * dx + dy * dy > R * R) return false;
    const c = e.cosA, s = e.sinA;
    const lx = (dx * c + dy * s) / sx + info.pivot[0];
    const ly = (-dx * s + dy * c) / sy + info.pivot[1];
    const rx = r / asx, ry = r / asy;
    const C = MASK_CELL, mw = info.maskW, mh = info.maskH;
    const hw = info.w * 0.5, hh = info.h * 0.5;
    const i0 = Math.max(0, Math.floor((lx - rx + hw) / C));
    const i1 = Math.min(mw - 1, Math.floor((lx + rx + hw) / C));
    const j0 = Math.max(0, Math.floor((ly - ry + hh) / C));
    const j1 = Math.min(mh - 1, Math.floor((ly + ry + hh) / C));
    const m = info.frames[e.frame]?.mask ?? info.mask;
    for (let j = j0; j <= j1; j++) {
      const row = j * mw;
      for (let i = i0; i <= i1; i++) if (m[row + i]) return true;
    }
    return false;
  }

  /** 挥得太快、一帧就跨过机体的部件，由招式自己算扫过的地方，再从这里结算。 */
  sweepHit(e: Enemy, x: number, y: number, r: number): void {
    this.impacts.mark('body', e.id, x, y, r);
    this.impacts.contact = e.contact;
    this.player.onFatalHit(this.impacts);
  }

  /** 命中判定 = 碰撞圆 或 精灵遮罩。 */
  hitShape(e: Enemy, x: number, y: number, r: number): boolean {
    return this.hitCircles(e, x, y, r) || this.hitMask(e, x, y, r);
  }

  /** 线段 a→b 加宽 r 是否碰到敌机（遮罩/圆），命中点（离 a 最近）写入 hitX/hitY。仅在粗筛圆内按 ≤4 步长采样。 */
  hitSegment(e: Enemy, ax: number, ay: number, bx: number, by: number, r: number, ext = this.extent(e)): boolean {
    const R = ext + r;
    const dx = bx - ax, dy = by - ay, L2 = dx * dx + dy * dy;
    if (L2 <= 1e-6) {
      if (this.hitShape(e, ax, ay, r)) { this.hitX = ax; this.hitY = ay; return true; }
      return false;
    }
    const ex = e.x - ax, ey = e.y - ay;
    const tc = (ex * dx + ey * dy) / L2;
    const cx = ax + dx * tc, cy = ay + dy * tc;
    const d2 = (e.x - cx) ** 2 + (e.y - cy) ** 2;
    const R2 = R * R;
    if (d2 > R2) return false;
    const L = Math.sqrt(L2);
    const hc = Math.sqrt(R2 - d2) / L;
    const t0 = tc - hc > 0 ? tc - hc : 0;
    const t1 = tc + hc < 1 ? tc + hc : 1;
    if (t0 > t1) return false;
    const n = Math.max(1, Math.ceil((t1 - t0) * L * 0.25));
    for (let k = 0; k <= n; k++) {
      const t = t0 + ((t1 - t0) * k) / n;
      const x = ax + dx * t, y = ay + dy * t;
      if (this.hitShape(e, x, y, r)) { this.hitX = x; this.hitY = y; return true; }
    }
    return false;
  }

  // 甲面可能比眼睛低一百多像素，交换生成顺序也会先撞甲。只在本轮会碰到甲时
  // 看飞行方向是否对准眼睛。弹仍要飞到眼前，有偏转、目标移动或部件破裂就重判。
  private headsForPart(parts: readonly Enemy[], px: number, py: number, dx: number, dy: number, r: number) {
    const length2 = dx * dx + dy * dy;
    for (const n of parts) {
      if (n.dead || n.data.decorative) continue;
      const x = n.x - px, y = n.y - py;
      const radius = n.radius * Math.max(Math.abs(n.scaleX), Math.abs(n.scaleY)) + r;
      if (x * dx + y * dy > 0
        ? (x * dy - y * dx) ** 2 < radius * radius * length2
        : x * x + y * y < radius * radius) return true;
    }
    return false;
  }

  /**
   * 玩家子弹命中检测（点或线段扫掠 px,py→x,y）：
   * 先对敌机做 AABB + 外接圆投影粗筛（99% 直接跳过），仅命中的交点区间精细采样。
   */
  shotHit(x: number, y: number, r: number, px = x, py = y): Enemy | null {
    const minX = (x < px ? x : px) - r, maxX = (x > px ? x : px) + r;
    const minY = (y < py ? y : py) - r, maxY = (y > py ? y : py) + r;
    let best: Enemy | null = null;
    let bestX = 0, bestY = 0;
    const enemies = this.enemies;
    for (let i = 0; i < enemies.length; i++) {
      const e = enemies[i];
      if (e.dead || e.data.decorative) continue;
      const ext = this.extent(e);
      if (e.x + ext < minX || e.x - ext > maxX || e.y + ext < minY || e.y - ext > maxY) continue;
      if (e.y <= -ext || e.y >= PLAY_H + ext || e.x <= -ext || e.x >= PLAY_W + ext) continue;
      if (this.hitSegment(e, px, py, x, y, r, ext)) {
        if (e.shotWindows && this.headsForPart(e.shotWindows, px, py, x-px, y-py, r)) continue;
        if (!best || (best.def.ground && !e.def.ground)) {
          best = e;
          bestX = this.hitX;
          bestY = this.hitY;
        }
        if (!e.def.ground) break;
      }
    }
    if (best) { this.hitX = bestX; this.hitY = bestY; }
    return best;
  }

  nearestEnemy(x: number, y: number, maxY: number): Enemy | null {
    let best: Enemy | null = null, bd = Infinity;
    const enemies = this.enemies;
    for (let i = 0; i < enemies.length; i++) {
      const e = enemies[i];
      if (!this.targetable(e) || e.y > maxY) continue;
      const d = (e.x - x) ** 2 + (e.y - y) ** 2;
      if (d < bd) { bd = d; best = e; }
    }
    return best;
  }

  private collide(realDt: number): void {
    const p = this.player;
    this.closeShots.length = 0;
    if (!p.alive || p.entering > 0) return;
    const trace = this.impacts;
    trace.step(realDt, p);
    const frame = trace.frame;
    const hr = p.hitR, gr = p.grazeR;
    const bl = this.bullets.list;
    for (let i = 0; i < bl.length; i++) {
      const b = bl[i];
      if (b.dead || b.warning) continue;
      const dx = b.x - p.x, dy = b.y - p.y;
      const d2 = dx * dx + dy * dy;
      const hSum = b.radius + hr;
      if (d2 < 116 ** 2 && this.closeShots.length < 64) this.closeShots.push(b);
      frame?.bullets.add(d2, b.flightId, b.x, b.y, b.radius);
      if (d2 < hSum * hSum) {
        if (p.invuln <= 0 && p.bombT <= 0) {
          b.dead = true;
          trace.mark(b.hard ? 'hard' : 'bullet', b.flightId, b.x, b.y, b.radius);
          p.onFatalHit(trace);
          return;
        }
      } else if (!b.grazed && !b.hard && p.invuln <= 0 && p.bombT <= 0) {
        // 鼓星只在掠过机心后满羽，迎头撞上不会在碰撞前偷领一次回击。
        if (b.counter?.kind === 'drum' && dx*b.dx + dy*b.dy < 0) continue;
        const gSum = b.radius + gr;
        if (d2 < gSum * gSum) {
          b.grazed = true;
          this.graze++;
          this.grazeBurst.collect(b.counter?.kind === 'drum');
          this.grazeCombo++;
          this.grazeComboT = 0.7;
          p.ink = Math.min(1, p.ink + 0.014);
          this.addChain(1);
          this.addScore(20 * this.multiplier);
          const mx = (b.x + p.x) * 0.5, my = (b.y + p.y) * 0.5;
          this.r.partHigh.emitRaw(mx, my, dx * 4.5, dy * 4.5, 0.24, 4, 0, 3.4, 0.4, 0, 0,
            2.2, 2.0, 1.4, 1, 1.2, 0.6, 0.2, PK.Spark);
          this.r.partLow.emitRaw(mx, my, -dx * 5, -dy * 5, 0.26, 2, 0, 3.6, 1.0, 0, 0,
            0.03, 0.025, 0.02, 0.85, 0.02, 0.02, 0.02, PK.Ink);
          if (this.grazeCombo % 5 === 0) this.ui.popup(p.x, p.y - 34, `擦 ×${this.grazeCombo}`, 'graze', 'graze:combo');
          if (this.grazeSfxT <= 0) {
            this.audio.sfx('graze', { vol: 0.42, pan: clamp((p.x / PLAY_W) * 2 - 1, -0.7, 0.7) });
            this.grazeSfxT = 0.055;
          }
        }
      }
    }
    // 机体碰撞
    const enemies = this.enemies;
    for (let i = 0; i < enemies.length; i++) {
      const e = enemies[i];
      if (e.dead || e.def.ground || e.def.noCollide || e.sealed > 0 || !this.targetable(e)) continue;
      if (this.hitCircles(e, p.x, p.y, hr, 0.55, trace)) {
        trace.contact = e.contact;
        p.onFatalHit(trace);
        return;
      }
    }
    // 激光
    const lasers = this.lasers;
    for (let i = 0; i < lasers.length; i++) {
      const l = lasers[i];
      if (l.dead || l.fading) continue;
      const warning = l.t < l.o.warn;
      if (warning && !frame) continue;
      const ex = l.x + Math.cos(l.angle) * l.o.length, ey = l.y + Math.sin(l.angle) * l.o.length;
      const ramp = Math.min(1, (l.t - l.o.warn) / 0.12);
      const radius = l.o.width * 0.6 * ramp, rr = radius + hr;
      const d2 = segDist2(p.x, p.y, l.x, l.y, ex, ey);
      frame?.lasers.add(d2, l.id, l.x, l.y, warning ? -1 : radius, ex, ey);
      if (!warning && d2 < rr * rr) {
        trace.mark('laser', l.id, l.x, l.y, radius, ex, ey);
        p.onFatalHit(trace);
        return;
      }
    }
  }

  // ================================================================ 伤害与击破

  lastWeaponTarget: Enemy | null = null;
  damage(e: Enemy, amount: number, x = e.x, y = e.y, quiet = false, source: DamageSource = 'neutral', kind: HitKind = source): void {
    // 阶段部件归零后还会等到下一帧才退场。同帧追击不能让负血量抵掉另一件。
    if (e.dead || amount <= 0 || (e.phaseLock && e.hp <= 0)) return;
    if (e.invulnerable) { this.fx.onDamage(e, source, x, y, 0, 'block'); return; }
    // 招式中的临时护甲只挡枪弹。画笔反制和机制破甲直接结算。
    const baseArmor = e.def.armor ?? 1;
    const armor = (e.data.armorBroken ? Math.max(baseArmor, 1) : baseArmor)
      * (source === 'ink' ? 1 : (e.data.shotArmor ?? 1));
    const primary = source === 'red' || source === 'blue' || source === 'purple';
    const weak = e.data.weakWeapon === source ? (e.def.weakScale ?? 1.35) : 1;
    const actual = amount * this.progression.primaryScale(source) * armor * weak * (primary ? this.companions.weaknessBonus(e) : 1);
    // 龙身跟本体共用血量。名签等独立目标按各自实扣记账，不能等到下一帧汇总。
    const owner = e.data.paperOwner;
    const pool = owner && !owner.data.combatTargets?.includes(e) ? owner : e;
    const before = pool.hp;
    // 部件自己结算时可报回这一击的实扣，途中触发的机关伤害由它另行记账。
    const own: number | undefined = e.data.applyDamage?.(actual, source, x, y, kind);
    if (!e.data.applyDamage) e.hp -= actual;
    const paid = own ?? Math.max(0, before - Math.max(0, pool.hp));
    if (pool === this.bossE) {
      this.journal.hit(kind, paid);
    } else if (this.bossE?.data.combatTargets || (e.parent && e.data.bodyPhase)) {
      this.journal.hitPart(e, kind, paid);
    }
    if (primary) this.lastWeaponTarget = e;
    e.lastDamageSource = source;
    // 同一束光穿过多节龙身时只在实扣的接触处喷出火星。
    // 纸龙在部件内部才结算开合与露金。看实际倍率，不能把尾刀的溢伤误读成擦甲。
    const force = armor * weak * (e.data.applyDamage && pool.hp > 0 && actual > 0 ? paid/actual : 1);
    const contact = force < .59 ? 'glance' : force >= 1.2 ? 'weak' : 'hit';
    if (paid > 0) this.fx.onDamage(e, source, x, y, paid, contact);
    if (primary && !quiet) this.combos.record('shoot', source);
    if (!paid && e.data.applyDamage) return;
    const big = !!(e.def.boss || e.parent || e.radius > 60);
    // 光束和雷弧逐帧结算。亮点和裂纹由 onDamage 留在接触处，机体保留纸纹和弱点颜色。
    const reduced = this.brush.reducedMotion;
    const continuous = source === 'blue' || source === 'purple';
    const flash = contact === 'glance' ? .05 : contact === 'weak' ? .25 : big ? .12 : continuous ? .16 : .23;
    e.flash = Math.max(e.flash, reduced ? flash*.5 : flash);
    if (!reduced) {
      const kick = (continuous ? .35 : 1) * (contact === 'glance' ? .36 : 1);
      e.hitShake = Math.min(big ? 3.2 : 4.0, e.hitShake + (big ? 1.4 : 2.6)*kick);
      e.squash = Math.min(big ? .055 : .13, e.squash + (big ? .02 : .08)*kick);
    }
    const dx = e.x - x, dy = e.y - y, dl = Math.hypot(dx, dy);
    if (dl > 1) { e.hitDirX = dx / dl; e.hitDirY = dy / dl; }
    if (!quiet && this.hitSfxT <= 0) {
      this.hitSfxT = 0.045;
      const pan = clamp((x / PLAY_W) * 2 - 1, -.8, .8);
      if (contact === 'weak') this.audio.sfx('hit_weak', { vol:.38, take:2, pan });
      else this.audio.sfx(contact === 'glance' ? 'hit_armor' : primary ? `hit_${source}` : 'hit', { vol:.27, pan });
    }
    if (e.hp <= 0) {
      if (e.phaseLock) e.hp = 0;
      else this.kill(e);
    }
  }

  /** 击破（有分数、爆炸、掉落）。 */
  kill(e: Enemy): void {
    if (e.dead) return;
    if (e.parent?.def.boss && !e.parent.dead && !this.brush.reducedMotion) {
      switch(e.def.sprite) {
        case 'b_sparrow_wing': case 'b_peng_wing': case 'b_kun_fin': case 'm_leigong_hammer':
          this.detached.push({part:e,at:this.t,side:e.x<e.parent.x ? -1:1});
      }
    }
    e.dead = true;
    this.enemyById.delete(e.id);
    e.scope.cancel();
    for (let i = 0; i < e.children.length; i++) {
      const c = e.children[i];
      if (!c.dead) { c.lastDamageSource = e.lastDamageSource; this.kill(c); }
    }
    const size = e.def.explosion ?? (e.def.hp >= 400 ? 'l' : e.def.hp >= 60 ? 'm' : 's');
    this.fx.explosion(e.x, e.y, size, this.damagePalette(e.lastDamageSource), this.r.bgId === 'stage1');
    if (e.parent?.def.boss) this.audio.sfx('boss_part', { vol: 0.85, pan: clamp((e.x / PLAY_W) * 2 - 1, -0.8, 0.8) });
    const pts = Math.floor((e.def.score ?? Math.min(e.def.hp * 10, 20000)) * this.multiplier);
    this.addScore(pts);
    this.kills++;
    if (this.nine && !e.parent && e.data.contentRole === 'normal') this.nine.defeat(e);
    if (!this.returnTrip && pts >= 3000) {
      const order=this.nine?.order;
      const x=order && Math.abs(order.x-e.x)<140 ? order.x+(order.x<450 ? 166 : -166) : e.x;
      this.ui.popup(x, e.y - 20, pts.toLocaleString(), 'score');
    }
    // 机群独立计数。炮台、挂件和首领不能占掉本该掉矢的那一次击破。
    if (!e.parent && !e.def.boss && e.data.contentRole === 'normal' && ++this.squadKills % 45 === 0
      && this.player.missile < Math.min(4, this.stageIndex + 1)) this.drop('missile', e.x, e.y);
    this.addChain(1);
    const p = this.player;
    const dx = p.x - e.x, dy = p.y - e.y;
    const close = dx * dx + dy * dy < 40000;
    p.ink = Math.min(1, p.ink + (close ? 0.03 : 0.012));
    if (close && p.alive) {
      // 贴脸击破回墨的视觉飞墨反馈
      for (let i = 0; i < 4; i++) {
        this.r.partHigh.emitRaw(e.x, e.y, dx * 2.4 + this.fx.rng.range(-50, 50), dy * 2.4 + this.fx.rng.range(-50, 50),
          0.32, 1.2, 0, 3.2, 1.0, 0, 0,
          1.9, 0.5, 0.2, 0.9, 0.9, 0.15, 0.05, PK.Dot);
      }
    }
    const drops = e.def.drops ? (Array.isArray(e.def.drops) ? e.def.drops : [e.def.drops]) : [];
    for (let i = 0; i < drops.length; i++) this.drop(drops[i], e.x + this.rng.range(-20, 20), e.y + this.rng.range(-20, 20));
    const parent = e.parent, before = parent?.hp ?? 0;
    try { e.def.onDeath?.(e, this); } catch (err) { console.error(err); }
    if (parent && parent === this.bossE && parent.hp < before) this.journal.breakPart(e,before - parent.hp);
  }

  /** 静默移除（离场或父体消失）。 */
  remove(e: Enemy): void {
    if (e.dead) return;
    e.dead = true;
    this.enemyById.delete(e.id);
    e.scope.cancel();
    for (let i = 0; i < e.children.length; i++) this.remove(e.children[i]);
  }

  private damagePalette(source: DamageSource): ExplosionPalette {
    return source === 'red' ? 'fire' : source === 'blue' ? 'cyan' : source === 'purple' ? 'violet' : source === 'ink' ? 'ink' : 'neon';
  }

  get multiplier(): number {
    return 1 + Math.min(this.chain, 400) * 0.01;
  }

  addChain(n: number): void {
    if (n <= 0 || !this.player.alive) return;
    this.chain += n;
    this.chainT = CHAIN_WINDOW;
    if (this.chain > this.maxChain) this.maxChain = this.chain;
  }

  breakChain(): void {
    this.chain = this.chainT = 0;
  }

  addScore(n: number): void {
    if (this.returnTrip) return;
    this.score += Math.floor(n);
    if (this.ranked && !this.race && !this.nine && !this.testOptions && this.score > this.hiScore) this.hiScore = this.score;
    while (this.extendIdx < EXTENDS.length && this.score >= EXTENDS[this.extendIdx]) {
      this.extendIdx++;
      this.player.lives++;
      this.audio.sfx('extend');
      this.ui.popup(this.player.x, this.player.y - 60, '命 +1', 'extend');
    }
  }

  bulletToGold(b: Bullet): void {
    if (b.dead) return;
    b.dead = true;
    this.fx.gold(b.x, b.y);
    if (this.items.list.length < 600) this.items.spawn('gold', b.x, b.y);
    else this.addScore(100 * this.multiplier);
  }

  private pickup(it: Item): void {
    const p = this.player;
    const a = this.audio;
    const pan = clamp((it.x / PLAY_W) * 2 - 1, -0.7, 0.7);
    switch (it.kind) {
      case 'gold':
        this.addScore(100 * this.multiplier);
        if (this.goldSfxT <= 0) {
          this.goldSfxT = 0.042;
          a.sfx('medal', { vol: 0.35, pan });
        }
        return;
      case 'p':
      case 'weapon': {
        if (p.power < 8) {
          p.power++;
          p.triggerFlare();
          a.sfx('powerup', { pan });
          this.ui.popup(clamp(p.x,164,736),p.y>1040 ? p.y-98 : p.y+84,p.powerGain(),'info','power');
        } else {
          this.addScore(10000);
          if (!this.returnTrip) this.ui.popup(it.x, it.y, '10,000', 'score');
          a.sfx('item', { pan });
        }
        break;
      }
      case 'bomb':
        if (p.bombs < 7) {
          p.bombs++;
          a.sfx('item_bomb', { pan });
          this.ui.popup(it.x, it.y, '泼墨 +1', 'info');
        } else {
          a.sfx('item', { pan });
          this.addScore(10000);
          if (!this.returnTrip) this.ui.popup(it.x, it.y, '泼墨已满 +10,000', 'score');
        }
        break;
      case 'missile':
        if (p.missile < 4) {
          p.missile++;
          a.sfx('powerup', { pan });
          this.ui.popup(clamp(p.x,164,736),p.y>1040 ? p.y-144 : p.y+130,
            p.missile*2+' 支追踪矢 · 分头追敌','info','missile');
        } else {
          this.addScore(10000);
          a.sfx('item', { pan });
          if (!this.returnTrip) this.ui.popup(it.x, it.y, '追踪矢已满 +10,000', 'score');
        }
        break;
      case 'medal': {
        this.addChain(5);
        const v = Math.round(MEDALS[this.medalIdx] * this.multiplier);
        this.medalIdx = Math.min(MEDALS.length - 1, this.medalIdx + 1);
        this.addScore(v);
        a.sfx('medal', { pan });
        if (!this.returnTrip) this.ui.popup(it.x, it.y, '金印 +' + v.toLocaleString(), 'chain', 'medal');
        break;
      }
      case 'ink': p.ink = Math.min(1, p.ink + 0.25); a.sfx('item_ink', { pan }); break;
      case '1up': p.lives++; a.sfx('extend'); this.ui.popup(it.x, it.y, '命 +1', 'extend'); break;
    }
    this.fx.burst(it.x, it.y, 10, 260, [2.0, 1.5, 0.5], 0.4);
  }

  // ================================================================ 激光

  private updateLasers(dt: number): void {
    const lasers = this.lasers;
    let w = 0;
    for (let i = 0; i < lasers.length; i++) {
      const l = lasers[i];
      if (!l.dead) {
        const f = l.o.follow;
        if (f) {
          if (f.dead) { l.dead = true; continue; }
          const p = l.o.anchor ? f.anchor(l.o.anchor) : f;
          l.x = p.x; l.y = p.y;
        }
        l.angle += (l.o.sweep ?? 0) * dt;
        l.t += dt;
        if (!l.firedSfx && l.t >= l.o.warn) { l.firedSfx = true; this.audio.sfx('laser_fire', { vol: 0.7, pan: clamp((l.x / PLAY_W) * 2 - 1, -0.7, 0.7) }); this.fx.shake(0.12); }
        if (l.t > l.o.warn + l.o.duration + 0.25) l.dead = true;
      }
      if (!l.dead) lasers[w++] = l;
    }
    lasers.length = w;
  }

  // ================================================================ 绘制

  draw(): void {
    const r = this.r;
    // 相同战斗时间反复绘制，不再注入封印火星和激光光斑。
    const emitParticles = r.lastFrameTime !== this.time;
    const enemies = this.enemies;
    // 先画掩体，再从龙尾画到龙首与钩爪。官印和名签最前，碰撞与瞄准沿用原骨架。
    const dragon = this.bossE?.data.paperBattle;
    // 掉落物置于活动关节之后，和伤害、掉落、瞄准完全分离。断下的部件只保留不到一秒。
    for (const {part,at,side} of this.detached) {
      const age=this.t-at;
      const alpha=part.alpha*Math.min(1,(.83-age)/.49);
      const sx=part.scaleX*(part.mirror ? -1 : 1);
      r.relief.pose(part.x,part.y,part.angle,sx,part.tint,alpha,Math.max(0,.64-4*age),0,part.scaleY);
      r.relief.detach(age,side,part.id,()=>bossParts[part.def.sprite](r.relief,part,1,at));
    }
    if (dragon) drawDragonRig(r,dragon,this.arrival?.progress ?? 0);
    const actor = this.actor;
    actor?.draw(r);
    for (let i = 0; i < enemies.length; i++) {
      const e = enemies[i];
      if (e.dead) continue;
      // 受击微震 + 弹性挤压仅用于视觉提交，绝不影响逻辑坐标
      const sq = e.squash;
      const sx = e.scaleX * (1 + sq * 0.65) * (e.mirror ? -1 : 1);
      const sy = e.scaleY * (1 - sq * 0.5);
      const ox = e.hitShake > 0 ? Math.sin(this.real * 110 + e.id * 3.1) * e.hitShake + e.hitDirX * e.hitShake * 0.35 : 0;
      const oy = e.hitShake > 0 ? Math.cos(this.real * 97 + e.id * 2.3) * e.hitShake + e.hitDirY * e.hitShake * 0.35 : 0;
      const ex = e.x + ox, ey = e.y + oy;
      const sealed = e.sealed > 0;
      const glow = e.glow * (sealed ? 0.3 : 1);
      const cr = e.tint[0] * (sealed ? 1.3 : 1), cg = e.tint[1] * (sealed ? 0.35 : 1), cb = e.tint[2] * (sealed ? 0.3 : 1);
      if (this.nine && e.def.sprite.startsWith('guard_')) {
        drawSpirit(r,e,ex,ey,sx,sy,cr,cg,cb,glow,this.brush.reducedMotion);
      } else if (e.data.staged) {
        // 由首领自己画，这里只留伤痕。
      } else if (e.def.ground) {
        if (dragon && e.data.paperCover) continue; // 浮岛和悬桥由纸龙场景绘制，断口跟随碰撞。
        r.ground.push(e.info, ex, ey, e.angle, sx, sy, e.frame, e.flash, glow, cr, cg, cb, e.alpha, e.def.deform);
      } else if (!dragon || (e!==dragon.head && e!==dragon.tail && e.def.sprite!=='pd-body' && e.def.sprite!=='pd-claw')) {
        r.shadows.push(e.info, ex, ey, e.angle, sx, sy, e.frame, e.flash, glow, cr, cg, cb, e.alpha, e.def.deform);
        const shape = bossParts[e.def.sprite];
        if (shape) {
          r.relief.pose(ex,ey,e.angle,sx,[cr,cg,cb],e.alpha,e.flash*.6,0,sy,glow*1.75);
          shape(r.relief,e,this.brush.reducedMotion ? .25 : 1,this.t);
        } else r.air.push(e.info, ex, ey, e.angle, sx, sy, e.frame, e.flash, glow, cr, cg, cb, e.alpha, e.def.deform);
      }
      this.fx.drawDamage(e,this.t);
      if (e.data.weakWeapon || e.data.weakLabel) {
        const cr0 = e.data.weakWeapon === 'red' ? 2.3 : e.data.weakWeapon === 'blue' ? 0.18 : 1.4;
        const cg0 = e.data.weakWeapon === 'red' ? 0.4 : e.data.weakWeapon === 'blue' ? 1.7 : 0.5;
        const cb0 = e.data.weakWeapon === 'red' ? 0.12 : 2.0;
        const rr = Math.min(80, e.radius + 12), a = this.real * 1.1;
        for (let j = 0; j < 4; j++) {
          const q = a + j * 1.5707963;
          r.ribbonTop.line(e.x + Math.cos(q) * rr, e.y + Math.sin(q) * rr, e.x + Math.cos(q + 0.35) * rr, e.y + Math.sin(q + 0.35) * rr, 2.4, RS.Warn, cr0, cg0, cb0, 0.85);
        }
        const link = typeof e.data.linkTo === 'number' ? this.enemyById.get(e.data.linkTo) : e.data.linkTo as Enemy | undefined;
        if (link && !link.dead) {
          if (link.data.towing) this.fx.drawTow(link, e);
          else r.ribbonMid.line(e.x, e.y, link.x, link.y, 3.5, RS.Warn, cr0, cg0, cb0, .74);
        }
      }
      if (sealed && emitParticles && this.frameNo % 3 === 0) {
        r.partHigh.emitRaw(e.x + this.fx.rng.range(-e.radius, e.radius), e.y + this.fx.rng.range(-e.radius, e.radius), 0, -40,
          0.6, 0, 0, 2.5, 0.5, 0, 0,
          2.2, 0.3, 0.1, 1, 2.2, 0.3, 0.1, PK.Ember);
      }
    }
    const items = this.items.list;
    for (let i = 0; i < items.length; i++) {
      const it = items[i];
      const gold = it.kind === 'gold';
      if (it.reeled) {
        const k = Math.min(.065, 65 / Math.max(1, Math.hypot(it.vx, it.vy)));
        r.ribbonMid.line(it.x - k * it.vx, it.y - k * it.vy, it.x, it.y, 5, RS.Calligraphy, .38, 1.7, 1.28, .8);
      }
      const s = gold ? 0.42 : 1 + 0.06 * Math.sin(it.age * 8);
      r.items.push(r.atlas.get(Items.sprite(it, this.player.weapon)), it.x, it.y, gold ? it.age * 6 : 0, s, s, 0, 0, 1.2 + 0.4 * Math.sin(it.age * 10), 1, 1, 1, 1);
    }
    // 原地写入 shotLight 避免每帧建数组
    const sl = r.shotLight;
    if (this.player.weapon === 'blue') { sl[0] = 0.3; sl[1] = 0.6; sl[2] = 1.0; }
    else if (this.player.weapon === 'purple') { sl[0] = 0.7; sl[1] = 0.35; sl[2] = 1.0; }
    else { sl[0] = 1.0; sl[1] = 0.42; sl[2] = 0.28; }

    // 传招要从爆烟里穿出来，经过自机时留在机身下面。敌弹仍画在最上层。
    this.progression.draw(r);
    this.roll.draw();
    this.skills.draw();
    this.player.draw(r, this.real);
    this.paperDecoy.draw(r);
    if (!this.trial && !this.stageSealed) this.companions.draw(r, this.real);
    if (!this.stageSealed) this.moves.draw();
    const B = r.bullets;
    const bl = this.bullets.list;
    for (let i = 0; i < bl.length; i++) {
      const b = bl[i];
      B.add(b.x, b.y, b.angle, b.size, b.shape, b.r, b.g, b.b, b.age, 1, b.seed,
        b.speed, b.radius, b.hard, b.warning ? (b.delay-b.age)/b.delay : undefined);
    }
    // 无敌演出期间保留敌方光束的方向，避免白芯遮住神兽。收招前恢复全亮以便预判。
    const cast = this.mantra.cast;
    const laserAlpha = cast ? 1 - .94 * clamp(Math.min(cast.age / .22, this.player.bombT / .55), 0, 1)
      : 1 - .77 * this.paperDecoy.shielding;
    for (let i = 0; i < this.lasers.length; i++) {
      const l = this.lasers[i];
      const c = LASER_COL[l.o.color ?? 'magenta'];
      const ex = l.x + Math.cos(l.angle) * l.o.length, ey = l.y + Math.sin(l.angle) * l.o.length;
      if (l.t < l.o.warn) {
        const k = l.t / l.o.warn;
        r.ribbonTop.line(l.x, l.y, ex, ey, 2 + 3 * k, RS.Warn, c[0], c[1], c[2], (.5 + .5 * k) * laserAlpha);
      } else {
        const ft = l.t - l.o.warn;
        const ramp = Math.min(1, ft / 0.12) * Math.max(0, Math.min(1, (l.o.duration + 0.25 - ft) / 0.25));
        const wdt = l.o.width * ramp;
        const light = l.fading ? .29 * ramp : .9;
        r.ribbonTop.line(l.x, l.y, ex, ey, wdt * 2.2, RS.Beam, c[0], c[1], c[2], light * laserAlpha);
        if (l.fading) continue;
        r.ribbonTop.line(l.x, l.y, ex, ey, wdt * 0.8, RS.Beam, 1.5, 1.5, 1.5, laserAlpha);
        if (emitParticles && wdt > 0 && this.frameNo % 2 === 0) {
          const flare = Math.min(36, wdt * 2);
          r.partHigh.emitRaw(l.x, l.y, 0, 0, 0.1, 0, 0, flare, flare * .48, 0, 0,
            c[0], c[1], c[2], 0.55, c[0], c[1], c[2], PK.Dot);
        }
      }
    }
    if (this.bossE?.data.metamorph) turningTide(r.ribbonMid, this.bossE.data.metamorph.elapsed);
    this.race?.draw();
    this.bridge?.draw();
    this.mantra.draw();
    this.riposte.draw(r);
    this.grazeBurst.draw(r);
    actor?.front?.(r);
    this.brush.draw(r, this.real);
    for (let fi = 0; fi < this.forces.length; fi++) {
      const f = this.forces[fi];
      const sign = f.mode === 'repel' ? -1 : 1;
      for (let i = 0; i < 8; i++) {
        const a = i * 0.78539816, radius = 45 + ((this.time * 90 + i * 25) % 140);
        const ca = Math.cos(a), sa = Math.sin(a);
        const x = f.x + ca * radius, y = f.y + sa * radius;
        const dx = f.mode === 'wind' ? f.vx ?? 1 : -ca * sign;
        const dy = f.mode === 'wind' ? f.vy ?? 0 : -sa * sign;
        r.ribbonMid.line(x, y, x + dx * 22, y + dy * 22, 2, RS.Glow, 0.12, 0.7, 0.65, 0.45);
      }
    }
  }

  private bossHud(): HudState['boss'] {
    const b = this.bossE;
    if (!b || b.dead || b.hp <= 0 || this.trial) return null;
    const active = this.bossPhaseLimit > 0;
    // 登场、换招、封印与退场没有可打的阶段。停火后未拆完的机关仍属原阶段。
    if (!active && !b.data.objective) return null;
    // 首领战的机关指令集中在血条旁。弹道里只画路径、锁扣和最后三秒的计时环。
    let hint = b.data.hudHint ?? b.data.weakLabel;
    if (b.data.tell?.kind==='sun' && this.grazeBurst.feathers===3) {
      hint='三羽已齐，等日蚀再用';
    } else if (active && b.def.sprite === 'b_sparrow_body' && b.data.phase === 1 && b.data.shotArmor < 1 &&
        this.player.weapon === 'purple' && THUNDER_N[this.player.power - 1] > 1) {
      // 收甲时后排常只能锁到一个目标。换色、收翼或断翼后，仍显示本来的破招提示。
      hint = this.player.y > 820 ? '前飞到中场，松开集中'
        : this.player.focus ? '松开集中，连雷断翼' : '连雷断翼，收翼打红心';
    } else if (this.stageIndex === 3 || this.stageIndex === 4) {
      const cue = this.enemies.find(e => !e.dead && (e.data.cue === 'arrayEye' ||
        (e.data.cue === 'lightning' && e.data.linkTo != null)));
      if (cue?.data.cue === 'arrayEye') {
        if (cue.invulnerable) hint = '飞过金线，解锁' + cue.data.weakLabel;
        else if (active && this.t - cue.data.openedAt < 1.5) hint = cue.data.openHint;
      } else if (cue) {
        const target = this.enemies.find(e => e.id === cue.data.linkTo);
        const part = target?.data.bodyPhase === 'fin' ? '鱼鳍' : '鼓心';
        hint = cue.data.weakWeapon === 'red' ? '横移出红线，等雷落' : '飞入青线，或射' + part;
      }
    } else if (this.stageIndex === 2 && this.enemies.some(e => !e.dead && e.data.braces && e.data.weakWeapon === 'blue')) {
      hint = '松手放船';
    }
    const tide=b.data.tide;
    if (tide?.mode==='incoming') hint=tide.progress>0 ? '保持位置，等浪回头' : '停进船后金环';
    return {
      name: b.def.boss?.name ?? b.def.name ?? '',
      hp: b.hpFrac,
      progress: tide?.progress ?? b.data.offer?.progress,
      phasesLeft: this.bossPhases + (active ? 0 : 1),
      timerKind: tide ? 'tide' : this.nine ? 'offer' : b.data.objective ? 'objective' : b.data.offer ? 'offer' : 'survive',
      timer: tide ? tide.remaining : active ? this.bossPhaseLimit - this.bossPhaseT : undefined,
      hint: b.data.actor ? undefined : tide ? hint : this.brush.counterHint(b,hint) ?? hint,
    };
  }

  hud(fps: number): HudState {
    const p = this.player;
    const guard = this.moves.guardOpportunity;
    const finished = this.trial && this.trial.resolved >= 0 ? this.trial : null;
    return {
      nine: this.nine?.hud,
      race: this.race ? {group:this.race.index+1, lit:this.race.lit, previous:this.race.previous[this.race.index]} : undefined,
      rescued: this.rescued, ripostes: this.riposte.count,
      rush: this.riposte.rush / 5, charge: this.riposte.charge / 12,
      feathers: this.grazeBurst.feathers, grazeReady: this.grazeBurst.ready, focusing: p.focus,
      brushResult: finished ? finished.kind === 'bridge' ? '护送过桥' : '已落笔' : undefined,
      score: this.score, hiScore: this.hiScore, lives: Math.max(0, p.lives), bombs: p.bombs,
      ink: p.ink, inkReady: !finished && p.alive && p.entering <= 0 && p.bombT <= 0 && p.ink >= this.progression.brushMods.minInk, power: p.power, weapon: p.weapon, missile: p.missile,
      multiplier: this.multiplier, graze: this.graze, medalValue: MEDALS[this.medalIdx],
      chain: this.chain, chainLeft: Math.max(0, this.chainT / CHAIN_WINDOW),
      stage: this.stageIndex, stageName: this.stageName,
      returnGoal: this.returnTrip?.visit.hint, reply: this.reply?.id,
      // 血条和画笔试炼自带阶段指令，侧栏只留战果。过桥中保留三盏灯和援助说明。
      fieldGoal: this.nine || this.race || this.returnTrip || this.bridge || this.trial?.kind === 'bridge' ? undefined
        : this.bossE || this.trial || this.challengeState || this.arrival ? ''
        : fieldGoal(this.enemies, this.t),
      arrival: this.arrival,
      boss: this.bossHud(),
      brushActive: this.brush.active, fps, difficulty: this.diff.name,
      challenge: this.challengeState,
      companions: this.companions.team
        .filter((s) => this.companions.testSelection === null || this.companions.testSelection.has(s.kind))
        .map((s) => ({ name: s.name, kind: s.kind, role: s.role, active: s.active, count: s.count, level: s.level, xp: s.xp })),
      passives: this.progression.passiveHud(),
      casting: this.mantra.cast?.color,
      lane: this.chapterPath.lane, skySeal: this.chapterPath.skySeal, brokenWings: this.chapterPath.brokenWings,
      riverSeals: this.chapterPath.riverSeals,
      deathbomb: p.deathbombT / p.deathbombWindow,
      paperDecoy: this.paperDecoy.state,
      paperDecoyLeft: this.paperDecoy.freeMoveLeft,
      strokeLink: this.mantra.strokeLink,
      bombLocked: this.bombLocked && !this.bombBlocked,
      bombBlocked: this.bombBlocked || !p.alive || p.entering > 0,
      freeBridge: this.bridge?.waiting ? this.bridge.canAssist : this.trial?.canAssist && this.trial.resolved < 0 ? true : undefined,
      growth: { brush: this.progression.brushLevel, bomb: this.progression.bombLevel, talents: this.progression.talents.size },
      inkScore: this.inkScore.levels,
      skills: this.skills.slots(),
      rollCharges: this.roll.charges,
      guardInRange: !!guard, guardRefund: guard === 'refund', activeMoves: this.moves.hud,
      combo: this.combos.lastTimer > 0 ? this.combos.lastName : '',
    };
  }

  get bgFlashValue(): number { return this.bgFlashAmt; }

  // ================================================================ G 接口

  wait(sec: number): Co { return wait(sec); }
  until(cond: () => boolean, timeout?: number): Co { return until(cond, timeout); }
  fork(co: Co): Co { return fork(co); }

  spawn(def: EnemyDef, x: number, y: number, init?: (e: Enemy) => void): Enemy {
    const e = new Enemy(def, this.r.atlas.get(def.sprite), this.root);
    e.x = x;
    e.y = y;
    this.enemies.push(e);
    this.enemyById.set(e.id, e);
    init?.(e);
    if (!def.boss && e.data.contentRole === 'normal') { this.contentStats.bodies++; this.contentStats.types.add(def.name ?? def.sprite); }
    this.scaleHp(e);
    if (def.ai) e.run(def.ai(e, this));
    return e;
  }

  private scaleHp(e: Enemy): void {
    if (e.maxHp <= 0 || this.diff.hp === 1) return;
    e.maxHp = Math.max(1, Math.round(e.maxHp * this.diff.hp));
    e.hp = Math.max(1, Math.round(e.hp * this.diff.hp));
  }

  attach(parent: Enemy, def: EnemyDef, at: string | [number, number], opts: { mirror?: boolean; rot?: number; followRot?: boolean } = {}): Enemy {
    const e = new Enemy(def, this.r.atlas.get(def.sprite), parent.scope);
    const m = !!opts.mirror;
    let ax: number, ay: number;
    if (typeof at === 'string') {
      const a = parent.info.anchors[at];
      if (!a) console.warn(`精灵 ${parent.info.id} 缺少挂点 ${at}`);
      [ax, ay] = a ?? [0, 0];
      e.jointRoot = e.info.anchors.root ?? [0, 0];
    } else [ax, ay] = at;
    e.offX = m ? -ax : ax;
    e.offY = ay;
    e.mirror = m;
    e.offRot = opts.rot ?? 0;
    e.followRot = opts.followRot ?? true;
    e.parent = parent;
    parent.children.push(e);
    this.scaleHp(e);
    e.syncToParent();
    this.enemies.push(e);
    this.enemyById.set(e.id, e);
    if (def.ai) e.run(def.ai(e, this));
    return e;
  }

  liveEnemies(): readonly Enemy[] {
    return this.enemies.filter((e) => !e.dead);
  }

  *waitClear(timeout = 30): Co {
    yield* until(() => !this.enemies.some((e) => !e.dead && !e.def.ground), timeout);
  }

  // 贴到炮口时，普通直射弹可能在首次绘制前就判中。先锁定原方向，留出移开的时间。
  // 带独立轨迹的招式自行安排蓄势，避免错开编队的动作时钟。
  private atMuzzle(b: Bullet) {
    if (b.speed <= 0 || b.update) return b;
    const p = this.player, wait = .24 * this.diff.warn;
    const near = b.radius + p.hitR + b.speed * wait;
    if (b.delay < wait && (p.x-b.x)**2 + (p.y-b.y)**2 < near*near) {
      b.life += wait - b.delay;
      b.delay = wait;
    }
    return b;
  }

  shoot(x: number, y: number, angle: number, speed: number, style?: BulletStyle): Bullet {
    return this.atMuzzle(this.bullets.spawn(x, y, angle, speed * this.diff.speed, style));
  }

  fan(x: number, y: number, angle: number, count: number, spread: number, speed: number, style?: BulletStyle): Bullet[] {
    const out: Bullet[] = [];
    count = Math.max(1, Math.round(count * this.diff.count));
    speed *= this.diff.speed;
    for (let i = 0; i < count; i++) {
      const a = count === 1 ? angle : angle - spread * 0.5 + (spread * i) / (count - 1);
      out.push(this.atMuzzle(this.bullets.spawn(x, y, a, speed, style)));
    }
    return out;
  }

  ring(x: number, y: number, count: number, speed: number, style?: BulletStyle, offset = 0): Bullet[] {
    const out: Bullet[] = [];
    count = Math.max(1, Math.round(count * this.diff.count));
    speed *= this.diff.speed;
    for (let i = 0; i < count; i++) out.push(this.atMuzzle(this.bullets.spawn(x, y, offset + (i / count) * 6.2831853, speed, style)));
    return out;
  }

  aim(x: number, y: number): number {
    return angleTo(x, y, this.player.x, this.player.y);
  }

  laser(x: number, y: number, angle: number, opts: LaserOpts = {}): Laser {
    const l = new EnemyLaser(x, y, angle, {
      length: 1600, width: 14, warn: 0.8, duration: 1.2, color: 'magenta', sweep: 0, followAngle: false, ...opts,
    });
    l.o.warn *= this.diff.warn;
    this.lasers.push(l);
    this.audio.sfx('laser_charge', { vol: 0.6, pan: clamp((x / PLAY_W) * 2 - 1, -0.7, 0.7) });
    return l;
  }

  clearBullets(toGold = true): void {
    const bl = this.bullets.list;
    for (let i = 0; i < bl.length; i++) {
      const b = bl[i];
      if (b.dead) continue;
      if (toGold) this.bulletToGold(b);
      else {
        b.dead = true;
        this.r.partHigh.emitRaw(b.x, b.y, 0, 0, 0.25, 0, 0, b.size, b.size * 2.5, 0, 0,
          b.r, b.g, b.b, 0.7, b.r, b.g, b.b, PK.Ring);
      }
    }
  }

  /** 整波收场。下一组敌人不能继承上一组的蓄力、牵引或光束。 */
  clearThreats(toGold: boolean): void {
    this.clearBullets(toGold);
    this.fx.clearCharges();
    this.forces.length = 0;
    for (const l of this.lasers) l.kill();
  }

  bulletCount(): number { return this.bullets.list.length; }

  drop(kind: ItemKind, x: number, y: number): void {
    this.items.spawn(kind, clamp(x, 30, PLAY_W - 30), y);
  }

  scrollSpeed(v: number, sec = 0): void {
    if (sec <= 0) { this.scrollV = v; return; }
    this.tweens.push({ set: (x) => (this.scrollV = x), from: this.scrollV, to: v, t: 0, dur: sec });
  }

  bg(index: number, value: number, sec = 0): void {
    const P = this.r.bgParams[index >> 2];
    const c = index & 3;
    if (sec <= 0) { P[c] = value; return; }
    this.tweens.push({ set: (x) => (P[c] = x), from: P[c], to: value, t: 0, dur: sec });
  }

  bgFlash(amount: number): void { this.bgFlashAmt = Math.max(this.bgFlashAmt, amount); }
  music(id: MusicId | null, fade?: number): void { this.audio.music(id, fade); }
  sfx(id: Sfx, opts?: SoundOptions): void { this.audio.sfx(id, opts); }
  card(title: string, subtitle: string): void { this.ui.stageCard(this.stageIndex, title, subtitle); }
  caption(speaker: string, text: string, duration = 3.5): void { this.ui.caption(speaker, text, duration); }
  say(actor: string | DialogueActor, expression: string, text: string, duration = 4): void { if (!this.reply) this.ui.say(actor, expression, text, duration); }

  *growthChoice(slot: number): Co {
    if (!this.progression.claimChoice(this.stageIndex, slot)) return;
    this.clearThreats(true);
    this.restLabel = `成长 ${slot}/3`;
    this.onMilestone(this.restLabel);
    yield* until(() => !this.restLabel);
  }

  *milestone(label: string): Co {
    this.clearThreats(true);
    this.player.ink = Math.min(1, this.player.ink + 0.25);
    this.player.invuln = Math.max(this.player.invuln, 2);
    this.contentStats.milestones++;
    this.restLabel = label;
    this.onMilestone(label);
    yield* until(() => !this.restLabel);
  }

  recordRescue(count = 1): void {
    this.rescued += count;
    if (count > 0) this.rescuedAt.add(this.currentCheckpoint);
    this.addScore(10000 * count);
  }

  *bridgeRaid(): Co {
    this.prepareInk();
    for (const e of this.liveEnemies()) this.remove(e);
    const raid = this.bridge = new BridgeRaid(this);
    try {
      while (!raid.done) yield;
    } finally {
      this.bridge = null;
    }
  }

  *rescue(kind: Rescue): Generator<unknown, boolean, unknown> {
    for (const e of this.liveEnemies()) this.remove(e);
    return yield* this.playTrial(rescueTrial(kind));
  }

  *sealTarget(target: Enemy, title: string, hint: string): Generator<unknown, boolean, unknown> {
    const finale = this.stageIndex === 1 ? 'wings' : this.stageIndex === 2 ? 'names' : 'sky';
    const scene = new InkTrial('boss', title, hint, target, finale);
    const ok = yield* this.playTrial(scene);
    if (ok && !scene.assisted && scene.stroke.length) {
      // 最多存 96 点，均匀取样保留首尾。复练与回援使用开局快照的副本。
      const n = scene.stroke.length / 2, count = Math.min(n, 96), signed: number[] = [];
      for (let i = 0; i < count; i++) {
        const j = 2 * Math.round(i * (n - 1) / Math.max(1, count - 1));
        signed.push(Math.round(scene.stroke[j]), Math.round(scene.stroke[j + 1]));
      }
      this.signatures[Math.min(2, this.stageIndex - 1)] = signed;
    }
    return ok;
  }

  private prepareInk(): void {
    this.clearThreats(false);
    this.brush.clear();
    this.mantra.clear();
    this.player.ink = 1;
    this.riposte.clearShots();
  }

  private *playTrial(scene: InkTrial): Generator<unknown, boolean, unknown> {
    this.prepareInk();
    this.trial = scene;
    if (scene.kind === 'bridge') this.r.fluid.clear();
    this.contentStats.challenges++;
    if (scene.kind === 'seal') {
      this.shoot(scene.x, scene.y, 0, 0, { color: 'magenta', shape: 'big', size: 28 });
      for (let i = 0; i < 10; i++) {
        const a = i * Math.PI / 5;
        this.shoot(scene.x, scene.y, a, 0, {
          color: 'violet', shape: 'big', size: 16,
          update(b) {
            const angle = a + scene.elapsed * .55;
            const radius = 68 + Math.max(0, 1 - scene.elapsed) ** 2 * 275;
            b.x = scene.x + Math.cos(angle) * radius;
            b.y = scene.y + Math.sin(angle) * radius;
          },
        });
      }
    }
    try {
      while (scene.resolved < 0) {
        if (scene.target && scene.idle >= 15 && !this.brush.active) {
          this.contentStats.failures++;
          this.sfx('counter_fail');
          return false;
        }
        yield;
      }
      if (!scene.assisted) {
        this.contentStats.successes++;
        // 终幕核心免疫伤害，画笔的普通圈封统计会跳过它。
        if (scene.target) this.brush.sealed++;
        this.addScore(scene.kind === 'bridge' ? 10000 : 2500);
      }
      const duration = scene.kind === 'bridge' ? 7.5 : scene.kind === 'cut' ? 1.55 : 1.35;
      while (scene.resolved < duration) yield;
      this.player.invuln = Math.max(1, this.player.invuln);
      const success = !scene.assisted || this.debugAuto;
      if (success && scene.kind === 'boss') this.stageSealed = true;
      return success;
    } finally {
      this.trial = null;
      this.brush.cancel();
    }
  }

  *challenge(opts: ChallengeOpts): Generator<unknown, boolean, unknown> {
    if (this.challengeState) return false;
    this.clearThreats(false);
    const state = { ...opts, remaining: opts.duration, result: null as boolean | null, elapsed: 0 };
    this.challengeState = state;
    this.contentStats.challenges++;
    while (state.result === null) yield;
    const ok = state.result;
    this.challengeState = null;
    if (ok) {
      this.contentStats.successes++;
      this.audio.sfx('counter_success', { vol: 0.85 });
      this.fx.burst(this.player.x, this.player.y, 24, 240, [1.5, 1.2, 0.4]);
      this.ui.popup(this.player.x, this.player.y - 55, '反制 · 成', 'seal');
    } else {
      this.contentStats.failures++;
      this.audio.sfx('counter_fail', { vol: 0.7 });
      this.player.ink = Math.max(0.5, this.player.ink);
      this.ui.popup(this.player.x, this.player.y - 55, '退一步 · 寻隙', 'info');
    }
    return ok;
  }

  private updateChallenge(realDt: number): void {
    const s = this.challengeState;
    if (!s || s.result !== null) return;
    s.elapsed += realDt;
    s.remaining = Math.max(0, s.duration - s.elapsed);
    if (this.input.pressed(s.action) || (this.debugAuto && s.elapsed > 0.6)) {
      this.input.consume(s.action);
      s.result = true;
    } else if (s.remaining <= 0) s.result = false;
  }

  force(opts: ForceOpts): void {
    this.forces.push({ ...opts, left: opts.duration });
    this.fx.push(opts.x, opts.y, (opts.vx ?? 0) * opts.strength * 2, (opts.vy ?? 0) * opts.strength * 2, Math.min(150, opts.radius));
  }

  *boss(def: EnemyDef, x: number, y: number, opts: BossOpts = {}): Co {
    const info = def.boss ?? { name: def.name ?? '???', phases: 1 };
    // 指定后半招式的演武直接入阵，避免每次重练都重复首招提示。
    if (opts.warning !== false && (opts.startPhase ?? 1) === 1) {
      if (opts.music !== false) this.audio.music(null, 1);
      const id = this.currentCheckpoint;
      if (id === 'SPARROW' || id === 'MIRAGE' || id === 'KUN') {
        this.clearBullets(false);
        this.arrival = {id, progress:0};
      } else this.ui.warning(info.name, opts.subtitle ?? '');
      this.audio.sfx('warning');
      if (id === 'SPARROW') this.audio.sfx('boss:tongque');
      // 首领下降的前半秒和收卷重合，抵达战位前能看清部件。
      yield* wait(this.arrival ? 1.14 : 2.4);
    }
    if (opts.music !== false) this.audio.music(info.music ?? 'boss', 0.5);
    const e = this.spawn({ ...def, ai: undefined }, x, y);
    e.data.startPhase = Math.max(1, Math.min(info.phases, Math.trunc(opts.startPhase ?? 1)));
    e.data.phase = e.data.startPhase;
    e.data.phaseCursor = e.data.startPhase - 1;
    e.phaseLock = true;
    this.bossE = e;
    this.paperDecoy.enter(this.currentCheckpoint);
    this.bossPhases = info.phases - e.data.startPhase + 1;
    this.bossPhaseT = 0;
    this.bossPhaseLimit = 0;
    let done = !def.ai;
    if (def.ai) {
      const ai = def.ai(e, this);
      e.run((function* () { yield* ai; done = true; })());
    }
    yield* until(() => e.dead || done);
    if (!e.dead) {
      if (opts.transition) { this.remove(e); this.forces.length = 0; for (const l of this.lasers) l.kill(); }
      else {
        if (opts.music !== false) this.audio.music(info.departure ? 'clear' : null, 1);
        yield* this.bossDefeat(e);
      }
    }
    this.paperDecoy.leave();
    this.bossE = null;
  }

  private *bossDefeat(e: Enemy): Co {
    const big = !!this.bossE && (e.maxHp >= 1500 || this.bossPhases > 1);
    e.phaseLock = false;
    e.invulnerable = true;
    this.clearBullets(true);
    for (const l of this.lasers) l.kill();
    e.scope.cancel();
    // 纸龙退让也会传招。只有主动击破才给击杀分、经验和掉落。
    if (e.data.paperBurned) {
      this.remove(e);
      if (e.data.bossResult === 'broken') this.rewardBoss(e);
      this.paperDecoy.learn();
      // 出招中的五字和神兽要完整收势。演出期间仍可移动收取战利品。
      while (this.mantra.cast) yield;
      this.brush.interrupt();
      this.arrival = { id: 'PAPER', progress: 0 };
      this.sfx('extend', { vol: .75 });
      while (this.inheriting) yield;
      return;
    }
    const actor: BossActor | undefined = e.data.actor;
    if (actor?.farewell) {
      this.brush.interrupt();
      this.forces.length = 0;
      while (this.mantra.cast) yield;
      if (e.data.brokePhase) this.rewardBoss(e);
      yield* actor.farewell(!!e.data.brokePhase);
      this.remove(e);
      return;
    }
    if (e.data.writ) {
      this.brush.interrupt();
      while (this.mantra.cast) yield;
      this.rewardBoss(e);
      yield* deliverWrit(this,e,e.data.writ);
      this.remove(e);
      return;
    }
    const departure = e.def.boss?.departure;
    if (departure) {
      // 落印救回的守护者保留原位奖励。尾翎、眼睛等装饰随本体离场，不触发击破连锁。
      this.forces.length = 0;
      // 接翼本身已有救援分，六轮全靠拖过时限不会再记击杀、掉落和首领分。
      if (departure !== 'flight' || e.data.brokePhase) this.rewardBoss(e);
      else this.ui.popup(e.x, e.y + 90, '接翼护送', 'chain');
      yield* returnGuardian(this, e, departure);
      this.remove(e);
      return;
    }
    for (const c of e.children) if (!c.dead) this.kill(c);
    // 连环爆炸：仅视觉抖动（不偏移逻辑位置），终爆前叠加短暂戏剧慢放
    const n = big ? 14 : 6;
    for (let i = 0; i < n; i++) {
      const r = e.radius * 1.1;
      this.fx.explosion(e.x + this.fx.rng.range(-r, r), e.y + this.fx.rng.range(-r, r), i % 3 === 0 ? 'l' : 'm', this.damagePalette(e.lastDamageSource), this.r.bgId === 'stage1');
      e.flash = 1;
      e.hitShake = 9;
      if (i === n - 2 && big) this.dramaSlow = 0.28;
      yield* wait(big ? 0.13 : 0.1);
    }
    this.fx.explosion(e.x, e.y, 'xl', this.damagePalette(e.lastDamageSource), this.r.bgId === 'stage1');
    this.fx.flash(big ? 0.9 : 0.4);
    this.fx.impulse(0, 14);
    this.fx.shockwave(e.x, e.y, 700, 30, 1.2);
    this.r.fluid.splat({ x: e.x, y: e.y, r: 70, radial: true, vx: 1400, ink: [0.015, 0.012, 0.012, 0.9], glow: [1.6, 0.6, 0.2] });
    for (let i = 0; i < 12; i++) {
      const a = (i / 12) * 6.2831853 + this.fx.rng.range(-0.2, 0.2), d = this.fx.rng.range(20, 90), sp = this.fx.rng.range(500, 1100), warm = this.fx.rng.next();
      this.r.fluid.splat({
        x: e.x + Math.cos(a) * d, y: e.y + Math.sin(a) * d, r: this.fx.rng.range(16, 32), vx: Math.cos(a) * sp, vy: Math.sin(a) * sp,
        ink: i % 2 ? [0.015, 0.012, 0.012, 0.8] : undefined, glow: [2.6, 1.0 + warm * 0.8, 0.3 + warm * 0.3],
      });
    }
    const leafCnt = Math.round(200 * this.fx.density);
    for (let i = 0; i < leafCnt; i++) {
      const a = this.fx.rng.next() * 6.2831853, sp = this.fx.rng.range(100, 900);
      this.r.partHigh.emitRaw(e.x, e.y, Math.cos(a) * sp, Math.sin(a) * sp,
        this.fx.rng.range(1, 2.5), 1.5, 60, 3.5, 0.7, 0, 10,
        2.2, 1.5, 0.4, 1, 2.2, 1.5, 0.4, PK.Leaf);
    }
    this.remove(e);
    this.rewardBoss(e);
    try { e.def.onDeath?.(e, this); } catch (err) { console.error(err); }
    yield* wait(1.5);
  }

  private rewardBoss(e: Enemy) {
    // 主线每名首领只结一次墨谱。仅靠拖时间、重打演武或回援都不会重复养成。
    if (e.data.brokePhase && !this.testOptions && !this.nine && !this.returnTrip) {
      this.progression.grant('bomb', 12);
      const bossName = e.def.boss?.name ?? e.def.name ?? '';
      if (this.inkScore.award(bossName)) {
        const pick = ([this.player.weapon, 'red', 'blue', 'purple'] as const).find(c => this.inkScore.levels[c] < 3);
        if (pick && this.inkScore.choose(pick)) {
          this.ui.popup(e.x, Math.max(90, e.y - 60), `墨谱 · ${INK_NAMES[pick]}${this.inkScore.levels[pick]}阶`, 'extend');
          this.onInkScore(bossName);
        }
      }
    }
    const pts = Math.floor((e.def.score ?? 100000) * this.multiplier);
    this.addScore(pts);
    this.ui.popup(e.x, e.y, pts.toLocaleString(), 'score');
    this.kills++;
    const drops = e.def.drops ? (Array.isArray(e.def.drops) ? e.def.drops : [e.def.drops]) : [];
    for (const d of drops) this.drop(d, e.x + this.rng.range(-40, 40), e.y);
  }

  *phase(e: Enemy, opts: PhaseOpts, body: () => Co): Generator<unknown, boolean, unknown> {
    if (e.dead) return false;
    e.data.phaseCursor = (e.data.phaseCursor ?? 0) + 1;
    e.data.phase = e.data.phaseCursor;
    e.maxHp = e.hp = Math.max(1, Math.round(opts.hp * this.diff.hp));
    e.phaseLock = true;
    this.bossPhaseT = 0;
    this.bossPhaseLimit = opts.time ?? 60;
    if (opts.name && !e.data.paperBattle && !e.data.actor) this.ui.caption('', opts.name, 2.5);
    this.journal.open(e, opts.name ?? '');
    const scope = new Scope(e.scope);
    scope.run(body());
    // HUD 与阶段只用这一只战斗时钟，换招等待和停火补救不再继续走秒。
    while (!e.dead && e.hp > 0 && this.bossPhaseT < this.bossPhaseLimit) {
      yield;
      this.bossPhaseT += Clock.dt;
    }
    this.journal.close(e.hp > 0 ? 'survived' : e.data.objective ? 'cut' : 'broken');
    this.bossPhaseLimit = 0;
    scope.cancel();
    this.fx.clearCharges();
    this.forces.length = 0;
    const broken = e.hp <= 0;
    this.bossPhases = Math.max(0, this.bossPhases - 1);
    // 蜃的激光跟随壳下铜锁。连同挂在二级部件上的预警一起收走。
    for (const l of this.lasers) {
      for (let owner = l.o.follow ?? null; owner; owner = owner.parent) {
        if (owner === e) { l.kill(); break; }
      }
    }
    this.clearBullets(broken);
    if (broken) {
      if (!e.data.offer) e.data.brokePhase = true;
      this.player.ink = Math.min(1, this.player.ink + .3);
      this.addScore(15000);
      this.ui.popup(e.x, e.y + 88, '击破 +15,000', 'chain');
    } else if (!e.data.offer && !e.data.paperBattle && !e.data.actor) {
      this.ui.popup(e.x, e.y + 88, e.data.objective ? '敌方停火' : '撑过攻势', 'info');
    }
    if (this.bossPhases > 0 && broken) {
      if(e.data.paperBattle) e.data.paperBattle.loosen();
      else if(e.data.actor?.loosen) e.data.actor.loosen();
      else {
        this.audio.sfx('boss_phase');
        this.fx.explosion(e.x, e.y, 'l');
        this.fx.flash(0.3);
        this.fx.impulse(0, 10);
      }
      e.invulnerable = true;
      yield* wait(e.def.boss?.departure ? .62 : 1.2);
      e.invulnerable = false;
    }
    return broken;
  }
}

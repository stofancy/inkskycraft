// 顶层状态机：标题 → 关卡 → 结算 → 下一关 / 续关 / 结局。
import { OPS } from '../core/ops';
import type { Input } from '../core/input';
import { DIFF_ORDER, loadDifficulty, saveDifficulty, type Difficulty } from '../core/difficulty';
import { saveJourney, topUp, unfinishedStage, type Journey } from './journey';
import { loadHiScore, saveHiScore, saveSettings } from '../core/settings';
import { Clock, wait } from '../core/tasks';
import type { Renderer } from '../gl/renderer';
import { STAGES, TEST_STAGE } from '../stages/index';
import type { StageDef } from '../stages/types';
import type { GameAudio, GameUI, Loadout, ScreenData, Settings, StageResult, UIEvents } from '../types';
import { InkGuide } from '../ui/ink-guide';
import { missedVisits, ReturnTrip } from './return-trip';
import { FlagArena } from './flag-arena';
import { NineRun } from './nine-run';
import { LanternRace } from './lantern-race';
import { World } from './world';
import { plan } from '../core/preload';
import { itinerary, nineRoute, raceRoute } from './itinerary';
import { TEST_CHECKPOINTS } from '../stages/checkpoints';
import { FINAL_TEST_STAGE } from '../stages/stage3';
import { TALENTS } from './progression';
import { defaultTestOptions, lossPractice, type TestRunOptions } from './test-options';
import { REPLIES, ReplyDrill, type ReplyResult } from './reply-drill';
import { WEAPON_CYCLE } from './shot-pattern';
import { ACTIVE_MOVES } from './moves';
import { COMPANION_UPGRADES } from './companion';

type State = 'loading' | 'title' | 'playing' | 'paused' | 'continue' | 'results' | 'gameover' | 'ending' | 'growth';

export interface DebugOpts {
  stage?: number;
  god?: boolean;
  power?: number;
  weapon?: 'red' | 'blue' | 'purple';
  autofire?: boolean;
  bot?: boolean;
  skip?: number;
  /** easy | normal | hard，覆盖已保存的难度。 */
  diff?: string;
}

export class Game implements UIEvents {
  state: State = 'loading';
  readonly world: World;
  private stages: StageDef[];
  private stageIdx = 0;
  private savedByStage = [0, 0, 0];
  private continueT = 0;
  private restoreStage?: ReturnType<World['captureStageStart']>;
  private loss?: ScreenData['loss'];
  private captureLoss = false;
  private previousRecord = 0;
  private restMode: 'talent' | 'shop' = 'talent';
  private hudVisible = false;
  private inkGuide = new InkGuide();
  fps = 60;
  testRun: TestRunOptions | null = null;
  /** 失手处的重练。结束后凭 back 回到原来那张战败页，本幕还能重试。 */
  private drill?: {
    gear: Journey['start']; rescued: number; path: World['chapterPath'];
    back: { stage: number; saved: number[]; restore: Game['restoreStage']; loss: Game['loss']; page: ScreenData };
  };
  private lossPage: ScreenData = {};

  constructor(
    readonly r: Renderer, readonly audio: GameAudio, readonly ui: GameUI, readonly input: Input,
    public settings: Settings, readonly debug: DebugOpts = {},
  ) {
    this.world = new World(r, audio, ui, input);
    this.world.setDifficulty(loadDifficulty(debug.diff));
    this.world.hiScore = loadHiScore(this.world.diffId);
    // 调试器可能在第一帧后清掉开局参数，开局时一次判定。
    this.world.ranked = !(debug.stage !== undefined || debug.god || debug.bot || debug.power || debug.weapon || debug.skip);
    this.world.onGameOver = () => { if (this.world.rules.continues) this.toContinue(); };
    this.world.debugAuto = !!debug.bot;
    this.world.onMilestone = (label) => this.openMilestone(label);
    this.stages = STAGES.length ? STAGES : [TEST_STAGE];
    this.applySettings(settings);
  }

  applySettings(s: Settings): void {
    this.settings = s;
    this.onSettings?.();
    this.audio.setVolumes(s.masterVol, s.musicVol, s.sfxVol, s.voiceEnabled);
    this.world.fx.shakeEnabled = s.screenShake;
    this.world.player.autoFire = !!s.autoFire;
    this.world.moves.quickChoice = s.quickMove;
    this.easeDetail(0);
  }

  /** 设置变动时通知主循环重新观察帧率。 */
  onSettings?: () => void;

  /** 显卡吃力时临时关掉「极致」并逐档缩小渲染尺寸。玩家自己的设置不动。 */
  easeDetail(level: number): void {
    const s = this.settings, quality = level ? 'high' : s.quality, scale = s.renderScale * [1, .85, .7, .55][level];
    this.world.fx.density = quality === 'ultra' ? 2 : 1;
    this.r.setQuality(quality);
    if (Math.abs(this.r.renderScale - scale) > 1e-3) this.r.setRenderScale(scale);
  }

  // ------------------------------------------------------------ UIEvents

  onStart(resume?: Journey): void {
    if (this.state !== 'title') return;
    const w = this.world;
    w.newGame();
    if (!resume || !w.ranked) return this.startStage(0);
    this.previousRecord = w.hiScore;
    this.savedByStage = [...resume.saved];
    this.input.consume('bomb');
    this.input.consume('brush');
    w.restoreStageStart(resume.start);
    // 三幕都已打完，只差看尾声。
    if (resume.next === 3) return this.toEnding();
    this.startStage(resume.next);
  }

  onNineStart(seed: number): void {
    const w = this.world;
    if (this.state !== 'title' && !(w.nine && (this.state === 'paused' || this.state === 'results'))) return;
    if (!Number.isInteger(seed) || seed < 0 || seed > 9999) return;
    w.journal.finish('restart');
    w.newGame(seed);
    w.resetStage();
    plan(nineRoute().all);
    this.restoreStage = this.loss = undefined;
    this.audio.setMusicPaused(false);
    w.stageIndex = 1;
    w.stageName = '九阵试锋';
    w.journal.start('九阵试锋 · ' + String(seed).padStart(4,'0'));
    w.nine = new NineRun(w, seed);
    w.root.run(w.nine.play());
    this.resumeBattle();
  }

  private endNine(nine: NineRun): void {
    const w = this.world;
    this.state = 'results';
    w.brush.interrupt();
    this.audio.setBrushLoop?.(false);
    this.audio.setSlowmo(0);
    this.audio.music(nine.done ? 'clear' : 'gameover', .6);
    if (nine.done) this.audio.sfx('stage_clear');
    w.journal.finish(nine.done ? 'won' : 'lost');
    this.ui.screen('nine', { nine:nine.result(), difficulty:w.diffId });
  }

  /** 试旗：独立的小场子，不记分也不写存档。从暂停页重来时沿用已开的本事。 */
  onFlagsStart(): void {
    const w = this.world, before = w.flags;
    if (this.state !== 'title' && !(before && this.state === 'paused')) return;
    w.journal.finish('restart');
    w.newGame();
    w.resetStage();
    this.restoreStage = this.loss = undefined;
    plan(itinerary(1).all);
    w.stageIndex = 1;
    w.stageName = '试旗';
    this.r.setBackground('stage1');
    w.music('stage1', .7);
    w.companions.setTestSelection([]);
    w.player.power = 4;
    w.flags = w.traits = new FlagArena(w);
    if (before) for (const side of ['foe', 'own'] as const) Object.assign(w.flags.levels[side], before.levels[side]);
    w.root.run(w.flags.play());
    this.resumeBattle();
  }

  onRaceStart(): void {
    const w = this.world;
    if (this.state !== 'title' && !(w.race && (this.state === 'paused' || this.state === 'results'))) return;
    w.journal.finish('restart');
    w.newGame();
    w.resetStage();
    this.restoreStage = this.loss = undefined;
    plan(raceRoute().all);
    w.stageIndex = 2;
    w.stageName = '百灯竞渡';
    this.r.setBackground('stage2');
    // 灯阵按小节排，配乐和开局同一刻起，不等菜单曲收完。
    this.audio.music('race', .08);
    w.journal.start('百灯竞渡');
    w.race = new LanternRace(w);
    this.resumeBattle();
  }

  private endRace(race: LanternRace) {
    const w = this.world;
    this.state = 'results';
    w.brush.cancel();
    this.audio.setSlowmo(0);
    this.audio.music(race.finished ? 'clear' : 'gameover', .5);
    if (race.finished) this.audio.sfx('stage_clear');
    w.journal.finish(race.finished ? 'won' : 'lost');
    this.ui.screen('race', { race: race.result(w.ranked), difficulty:w.diffId });
  }

  onTestStart(options: TestRunOptions): void {
    // 只有演武可以从暂停页换装重试。失手演练必须还原主线的行囊和援手。
    if (this.state === 'paused' && this.testRun && !this.drill && !this.testRun.reply && !options.reply) {
      const { chapter, checkpoint, bossPhase } = this.testRun;
      options = { ...options, chapter, checkpoint, bossPhase };
    } else if (this.state !== 'title') return;
    if (options.reply) {
      if (!Object.hasOwn(REPLIES,options.reply)) return;
      const {chapter,checkpoint}=REPLIES[options.reply];
      options={...defaultTestOptions(),chapter,checkpoint,reply:options.reply};
    }
    const entry = TEST_CHECKPOINTS[options.chapter]?.find((p) => p.id === options.checkpoint);
    if (!entry) return;
    const selected = structuredClone(options);
    selected.bossPhase = Math.max(1, Math.min(entry.phases ?? 1, Math.trunc(selected.bossPhase) || 1));
    const level = (n: number, max = 5, min = 1) => Math.min(max, Math.max(min, Math.trunc(n) || min));
    if (!WEAPON_CYCLE.includes(selected.weapon)) selected.weapon = 'red';
    selected.power = level(selected.power, 8);
    selected.missile = level(selected.missile, 4, 0);
    selected.brushPower = level(selected.brushPower);
    selected.bombLevel = level(selected.bombLevel);
    selected.companions = [...new Set(selected.companions)].filter((k) => ['chiyan', 'laodun', 'moyuan', 'suanpan'].includes(k)).slice(0, 2);
    selected.passives = [...new Set(selected.passives)].filter((id) => TALENTS.some((t) => t.id === id));
    this.testRun = selected;
    this.beginPractice(selected);
  }

  private beginPractice(options: TestRunOptions): void {
    this.world.journal.finish('restart');
    this.world.newGame();
    this.input.consume('bomb');
    this.input.consume('brush');
    this.startStage(options.chapter - 1, options);
  }

  private saveRecord(): void {
    if (this.world.rules.record && this.world.ranked) saveHiScore(this.world.hiScore, this.world.diffId);
  }

  onPause(): void {
    if (this.state !== 'playing') return;
    const w = this.world;
    this.state = 'paused';
    w.journal.save();
    const run = w.nine;
    if (w.race || run) this.audio.setMusicPaused(true);
    w.moves.resetInput();
    w.brush.interrupt();
    this.audio.setBrushLoop?.(false);
    this.ui.screen('pause', {
      settings: this.settings, moves: this.moveCards(), loadout: this.loadout(),
      impact: w.lastImpact, stopTrip: w.returnTrip?.finish,
      retryConfirm: !!run,
      retryLabel: run ? '同阵重开' : w.reply ? '重练本式' : undefined,
      leaveLabel: this.drill ? '结束演武' : undefined,
      practiceGear: this.drill || w.reply ? undefined : this.testRun ?? undefined,
      retryPractice: run ? () => { if (w.nine === run) this.onNineStart(run.seed); }
        : w.race ? () => this.onRaceStart() : w.flags ? () => this.onFlagsStart() : this.testRun ? () => {
        if (this.state === 'paused' && this.testRun) this.beginPractice(this.testRun);
      } : undefined,
    });
    this.audio.sfx('menu_ok');
  }

  onResume(): void {
    if (this.state !== 'paused') return;
    if (this.world.race || this.world.nine) this.audio.setMusicPaused(false);
    this.resumeBattle();
  }

  private resumeBattle(): void {
    // 返回键 X / B 兼作泼墨。休整或暂停期间的输入不能带回下一帧。
    this.input.consume('bomb');
    this.input.consume('brush');
    this.state = 'playing';
    this.ui.screen('none');
  }

  onQuitToTitle(): void {
    this.saveRecord();
    this.toTitle();
  }

  onContinue(yes: boolean): void {
    if (this.state !== 'continue') return;
    if (yes) {
      const w = this.world;
      this.saveRecord();
      this.previousRecord = w.hiScore;
      w.resetScore();
      this.loss = undefined;
      w.player.lives = 2;
      w.journal.note('续关');
      w.player.respawn();
      this.resumeBattle();
      this.audio.sfx('menu_ok');
    } else {
      this.toGameOver();
    }
  }

  onResultsDone(): void {
    if (this.state !== 'results') return;
    if (this.world.rules.next === 'title') { this.toTitle(); return; }
    if (this.stageIdx + 1 < this.stages.length) this.startStage(this.stageIdx + 1);
    else this.toEnding();
  }

  onSettingsChange(s: Settings): void {
    saveSettings(s);
    this.applySettings(s);
  }

  onDifficultyChange(d: Difficulty): void {
    if (!DIFF_ORDER.includes(d)) return;
    this.world.setDifficulty(d);
    this.world.hiScore = loadHiScore(d);
    saveDifficulty(d);
  }

  onMenuSound(kind: 'move' | 'ok' | 'back'): void {
    this.audio.sfx(kind === 'move' ? 'menu_move' : kind === 'ok' ? 'menu_ok' : 'menu_back');
  }

  private loadout(): Loadout {
    const { player, shop, progression, companions } = this.world;
    return {
      weapon: player.weapon, power: player.power, missile: player.missile,
      brush: progression.brushLevel, bomb: progression.bombLevel, credits: shop.credits,
      talents: progression.learned().map(t => ({
        ...progression.describe(t), triggers: progression.timesUsed(t.id),
      })),
      companions: companions.team
        .filter(s => !companions.testSelection || companions.testSelection.has(s.kind))
        .map(({ kind, name, role, level, xp }) => ({ kind, name, role, level, xp, upgrades: COMPANION_UPGRADES[kind] })),
      carried: this.world.paperDecoy.bond ? ['纸替身 · 每场首领战挡一次致命伤' + (OPS.on ? '' : '，随即一招免墨'), ...shop.carried] : shop.carried,
    };
  }

  private openMilestone(label: string): void {
    const w = this.world;
    const brush = ['W1', 'W2'].find(id => w.progression.has(id));
    const uses = brush ? w.progression.timesUsed(brush) : undefined;
    // 首张牌会在车队示范一次。已主动进阶或反复出手，仍优先推荐配套招式和补给。
    const lessonOnly = w.stageIndex === 1 && uses === 1 && w.progression.talents.keys().next().value === brush;
    const tryingBrush = (uses === 0 || lessonOnly) && !w.progression.has('W4') && !w.progression.has('W3');
    if (!label.startsWith('成长 ')) {
      if (w.contentStats.milestones % 2) {
        w.player.ink = 1;
        // 补给站帮落后者追一级。想提前成型仍可以去行商处重铸。
        const catchUp = w.player.power < 1 + w.stageIndex * 2;
        if (catchUp) w.player.power++;
        w.player.triggerFlare();
        w.sfx('powerup');
        w.ui.popup(w.player.x, w.player.y - 60, catchUp ? '满墨 · 火力 +1' : '补给 · 满墨', 'info');
        w.restLabel = '';
        return;
      }
      let goods = w.shop.offerChapter(Math.min(4, w.contentStats.milestones));
      if (this.debug.bot) {
        const affordable = goods.find((g) => g.cost <= w.shop.credits);
        if (affordable) w.shop.purchase(affordable.id);
        else w.shop.skip();
        w.restLabel = '';
        return;
      }
      // 泼墨见底时先找买得起的补给。只调显示顺序，保留货架与下站轮换记录。
      const refill = w.player.bombs === 0 && goods.find(g =>
        (g.id === 'tide-flask' || g.id === 'bomb-kit') && g.cost <= w.shop.credits);
      if (refill) {
        goods = [refill, ...goods.filter(g => g !== refill)];
      } else if (tryingBrush && (goods[0]?.id === 'return-scroll' || goods[0]?.id === 'seal-pin')
          && goods[1]?.cost <= w.shop.credits) {
        goods = [goods[1], goods[0], ...goods.slice(2)];
      }
      this.restMode = 'shop';
      this.state = 'growth';
      w.brush.interrupt();
      this.ui.screen('growth', {
        choiceTitle: '行囊补给',
        choiceHint: '可买一件，余券与未用物品带到下一幕',
        choices: goods.map(g => ({
          id: g.id, name: g.name, description: g.description, cost: g.cost,
          detail: g.category, reason: g.reason, disabled: g.cost > w.shop.credits,
        })),
        loadout: this.loadout(),
      });
      return;
    }
    let talents = w.progression.offerTalents();
    if (this.debug.bot) { if (talents[0]) w.progression.choose(talents[0].id); w.restLabel = ''; return; }
    // 只把候选中已有的当前主炮移到最前。
    if (tryingBrush && talents[0]?.id === 'W4') {
      const weapon = { red: 'R1', blue: 'B1', purple: 'T1' }[w.player.weapon];
      talents = [...talents].sort((a, b) => Number(b.id === weapon) - Number(a.id === weapon));
    }
    this.restMode = 'talent';
    this.state = 'growth';
    // 没画完的笔退墨作废。
    w.brush.interrupt();
    // 这是桥工过岸后玩家第一次能停下来看结果。错过的人仍可在幕末回援。
    const bridge = w.stageIndex === 1 && w.currentCheckpoint === 'RAID';
    const crew = w.rescued;
    const next = w.nine?.route[w.stageIndex];
    const restore = this.restoreStage;
    const drill = this.testRun;
    this.ui.screen('growth', {
      choiceTitle: w.nine ? '九阵试锋 · 已得 ' + w.nine.hud.seals + ' 印' : bridge ? '晓山护桥 · ' + crew + ' / 3' : label,
      choiceHeading: w.nine?.lesson ? w.nine.route[w.stageIndex-1].guard+'传招' : bridge ? ['桥工退回左岸', '还有两人等你', '还有一人等你', '三人平安过桥'][crew] : undefined,
      choiceHint: next ? '火力 '+w.player.power+' 级　下阵 · '+next.waves[0][1]+'、'+next.waves[1][1]+'、'+next.guard
        : !bridge ? '选取一式，本局一直生效'
        : crew ? '桥工会帮你拉走' + ['','一','两','三'][crew] + '根供墨桩，选一式继续'
        : '可以从头再来，也可选招继续，幕末回援。',
      retryStage: bridge && crew < 3 && restore ? () => {
        if (this.state === 'growth' && w.currentCheckpoint === 'RAID' && this.restoreStage === restore)
          this.restartStage(restore);
      } : undefined,
      retryPractice: bridge && crew < 3 && drill ? () => {
        if (this.state === 'growth' && w.currentCheckpoint === 'RAID' && this.testRun === drill)
          this.beginPractice(drill);
      } : undefined,
      choices: talents.map(t => {
        const prior = TALENTS.find(a => w.progression.has(a.id) && (a.id === t.requires || t.requiresAny?.includes(a.id)));
        return {
          id: t.id, name: t.name, description: t.description, detail: t.route,
          preview: t.preview, icon: t.icon,
          reason: t===w.nine?.lesson ? '九阵限定 · 带到终局' : prior && (t.id === 'W4' && uses === 0 ? prior.name + ' · 尚未触发' : '强化「' + prior.name + '」'),
        };
      }),
      loadout: this.loadout(),
    });
  }

  private restartStage(restore: NonNullable<Game['restoreStage']>): void {
    this.previousRecord = this.world.hiScore;
    this.input.consume('bomb');
    this.input.consume('brush');
    this.world.journal.finish('restart');
    topUp(restore, this.world.diffId);
    this.world.restoreStageStart(restore);
    this.startStage(this.stageIdx);
  }

  onChoice(id: string): void {
    if (this.state !== 'growth') return;
    const w = this.world;
    // 成功选择会清空候选项。只在实际学会或购入后回显名称。
    const offer = (this.restMode === 'talent' ? w.progression : w.shop).offers.find(o => o.id === id);
    if (this.restMode === 'talent') {
      if (!w.progression.choose(id)) return;
    } else {
      if (id === 'skip') w.shop.skip();
      else if (!w.shop.purchase(id)) return;
    }
    w.restLabel = '';
    this.resumeBattle();
    if (offer) {
      const label = (this.restMode === 'talent' ? '习得 · ' : '购入 · ') + offer.name;
      w.journal.note(label);
      this.ui.caption('', label, 2.6);
    }
  }

  private moveCards() {
    return [
      ...ACTIVE_MOVES.map((m) => ({ name: `主动 · ${m.name}`, input: `${m.input} + F / U（手柄 X）`, effect: `${m.effect} · 冷却 ${m.cooldown} 秒`, window: m.window, cost: m.cost })),
      ...this.world.combos.moves.map((m) => ({
        name: `被动 · ${m.name}` + (m.talent && !this.world.progression.has(m.talent) ? ' · 天赋' : ''),
        input: m.description.split('：')[0],
        effect: m.description.split('：')[1] ?? m.description,
        window: m.window,
        cost: m.cost,
      })),
    ];
  }

  // ------------------------------------------------------------ 流程

  toTitle(reply?: ReplyResult): void {
    this.world.journal.finish('left');
    // 首次打开时场上还是空的，渲染器也可能没备齐，无需清场。
    if (this.state !== 'loading') this.world.resetStage();
    this.restoreStage = this.loss = undefined;
    if (this.testRun) {
      const back = this.drill?.back;
      this.testRun = null;
      this.drill = undefined;
      this.world.newGame();
      if (back) {
        this.stageIdx = back.stage;
        this.savedByStage = back.saved;
        this.restoreStage = back.restore;
        this.loss = back.loss;
        this.state = 'gameover';
        this.audio.setSlowmo(0);
        this.audio.music('gameover', 1);
        this.lossPage = back.page;
        // 重练失手时正停在另一张战败页，先收掉再换回来。
        this.ui.screen('none');
        this.ui.screen('gameover', back.page);
        return;
      }
    }
    this.state = 'title';
    this.r.setBackground('title');
    this.audio.setSlowmo(0);
    this.audio.music('title', 1.5);
    this.ui.screen(reply ? 'reply' : 'title', { reply, moves: this.moveCards(), settings: this.settings, hiScore: this.world.hiScore, difficulty: this.world.diffId, unranked: !this.world.ranked });
  }

  startStage(i: number, test?: TestRunOptions): void {
    const w = this.world;
    const def = test?.chapter === 4 ? FINAL_TEST_STAGE : this.debug.stage === 0 && !test ? TEST_STAGE : this.stages[i];
    this.stageIdx = i;
    this.loss = undefined;
    plan(itinerary(test?.chapter ?? def.index, test?.checkpoint, test?.bossPhase).all);
    if (i === 0 || test) this.previousRecord = w.hiScore;
    if (i === 0 || test) this.savedByStage.fill(0);
    w.resetStage();
    w.stageIndex = def.index;
    w.stageName = def.name;
    w.player.reset(false);
    this.restoreStage = test ? undefined : w.captureStageStart();
    if (test) {
      w.testOptions = test;
      if (test.reply) {
        w.reply=new ReplyDrill(test.reply);
        w.player.bombs=0;
        // 初始无敌会吞掉困难难度主动迎上去擦的第一颗鼓星。
        w.player.invuln=.75;
      }
      w.checkpointTarget = test.checkpoint === 'start' ? null : test.checkpoint;
      w.scroll = TEST_CHECKPOINTS[test.chapter].find((p) => p.id === test.checkpoint)!.scroll;
      if (this.drill) {
        // 从失手处起练，保留火力、招式、行囊和救援带来的援手。命与泼墨取本难度初始值。
        w.restoreStageStart(this.drill.gear);
        w.rescued = this.drill.rescued;
        w.chapterPath = structuredClone(this.drill.path);
      } else {
        w.player.weapon = test.weapon;
        w.player.power = test.power;
        w.player.missile = test.missile;
        w.companions.setTestSelection(test.companions);
        w.progression.brushLevel = test.brushPower;
        w.progression.bombLevel = test.bombLevel;
        if (test.paperDecoy) w.paperDecoy.learn();
        for (const id of test.passives) w.progression.talents.set(id, 1);
      }
      this.applyDebug();
    }
    if (test) w.journal.start((this.drill ? '重练' : '演武') + (test.god ? ' · 无敌' : '') + (test.fullBombs ? ' · 无限泼墨' : '') + (test.fullInk ? ' · 无限墨' : ''));
    else w.journal.stage(w.ranked ? '主线' : '调试');
    this.r.setBackground(def.bg);
    // 四式每次只练几秒，沿用演武菜单的琴曲，连练时不反复起奏。
    if (!test?.reply) this.audio.music(def.music, 1);
    this.state = 'playing';
    this.ui.screen('none');
    const game = this;
    w.root.run((function* () {
      yield* def.script(w);
      // 守护者离场后，各幕已留出终场对白和收取道具的时间。
      if (!w.stageSealed) yield* wait(2);
      game.toResults(def);
    })());
  }

  private toResults(def: StageDef): void {
    const w = this.world;
    const bonus = (w.noMiss ? 200000 : 0) + w.player.bombs * 20000 + w.maxChain * 500 + w.brush.sealed * 100;
    if (!this.testRun && def.index >= 1 && def.index <= 3) this.savedByStage[def.index - 1] = w.rescued;
    const res: StageResult = {
      stage: def.index, stageName: def.name, score: w.score, kills: w.kills, graze: w.graze,
      rescued: w.rescued, ripostes: w.riposte.count,
      sealed: w.brush.sealed, maxChain: w.maxChain, noMiss: w.noMiss, bonus,
    };
    w.addScore(bonus);
    this.saveRecord();
    if (this.testRun || this.stageIdx + 1 >= this.stages.length) w.journal.finish('won');
    else w.journal.save();
    this.audio.sfx('stage_clear');
    const missed = !this.testRun && w.ranked && !w.debugAuto ? missedVisits(w) : [];
    this.report(res, missed);
  }

  private report(res: StageResult, missed: ReturnType<typeof missedVisits>, returnNote?: string) {
    const w = this.world;
    this.state = 'results';
    this.audio.setSlowmo(0);
    this.audio.music('clear', .5);
    let journeySaved: boolean | undefined;
    if (w.rules.next === 'stage' && !w.debugAuto && w.ranked && (res.stage === 1 || res.stage === 2 || res.stage === 3)) {
      journeySaved = saveJourney(w.diffId, {next:res.stage, saved:this.savedByStage, start:w.captureStageStart()});
    }
    const trip = missed[0];
    this.ui.screen('results', { results:res, journeySaved, returnNote, returnTrip:trip && {
      name:res.stage === 1 ? '护桥' : trip.title, hint:res.stage === 1 ? '连起两盏灯，横划拦火球' : trip.hint,
      go:() => { if (this.state === 'results') this.revisit(res, missed); },
    } });
  }

  /** 回援只补救援结果。出发前已经结算的分数、行囊、伙伴成长和余命全部保留。 */
  private revisit(res: StageResult, missed: ReturnType<typeof missedVisits>) {
    const w = this.world, before = w.captureStageStart(), saved = res.rescued ?? 0;
    const trip = new ReturnTrip(missed[0], () => {
      if (w.returnTrip !== trip) return;
      const gain = Math.max(0, w.rescued - saved);
      w.resetStage();
      w.restoreStageStart(before);
      w.rescued = this.savedByStage[res.stage - 1] = saved + gain;
      if (gain && (res.stage !== 1 || w.rescued === 3)) missed.shift();
      const note = gain ? '回援 +' + gain + '　得分不变' : '已保留原来的救援结果';
      this.report({...res, rescued:w.rescued}, missed, note);
    });
    w.resetStage();
    w.player.reset(false);
    w.player.ink = 1;
    w.returnTrip = trip;
    if (res.stage !== 1) w.rescued = saved;
    this.audio.music(res.stage === 1 ? 'raid' : this.stages[res.stage - 1].music, .5);
    w.root.run(trip.run(w));
    this.resumeBattle();
  }

  private toContinue(): void {
    const w = this.world;
    this.state = 'continue';
    this.continueT = 10;
    this.input.consume('back');
    this.input.consume('confirm');
    const frame = document.createElement('canvas');
    frame.width = 360;
    frame.height = 480;
    this.captureLoss = true;
    const point = lossPractice(w.stageIndex, w.currentCheckpoint, w.activeBossPhase);
    const loss: NonNullable<ScreenData['loss']> = {
      stage: w.stageIndex, stageName: w.stageName, x: w.player.x, y: w.player.y, rescued: w.rescued,
      encounter: point?.name ?? w.hud(this.fps).boss?.name, frame,
    };
    if (point && !this.testRun && w.ranked) {
      const gear = w.captureStageStart(), { rescued } = w.arrivedWith;
      // 首领后几段从这一段起练，前几段打断的爪和锤不再长回来。
      const path = w.activeBossPhase > 1 ? structuredClone(w.chapterPath) : w.arrivedWith.path;
      Object.assign(gear, { score: 0, extendIdx: 0, medalIdx: 0, lives: w.diff.lives, bombs: w.diff.bombs, ink: 1, skills: undefined });
      loss.practice = () => {
        if (this.state !== 'gameover' || this.loss !== loss) return;
        this.drill = { gear, rescued, path, back: {
          stage: this.stageIdx, saved: [...this.savedByStage], restore: this.restoreStage, loss, page: this.lossPage,
        } };
        this.testRun = point.options;
        this.beginPractice(point.options);
      };
    }
    this.loss = loss;
    this.ui.screen('continue', { countdown: 10, loss, impact: w.lastImpact, finalScore: w.score });
  }

  private toGameOver(): void {
    const w = this.world;
    this.saveRecord();
    this.state = 'gameover';
    w.journal.finish('lost');
    this.audio.music('gameover', 1);
    const practice = this.testRun;
    const restore = this.restoreStage;
    this.lossPage = {
      finalScore: w.score, hiScore: w.hiScore, loss: this.loss, impact: w.lastImpact,
      leaveLabel: this.drill ? '结束演武' : undefined,
      newRecord: w.ranked && !practice && w.score > this.previousRecord && w.score >= w.hiScore,
      retryPractice: practice ? () => {
        if (this.state === 'gameover' && this.testRun === practice) this.beginPractice(practice);
      } : undefined,
      retryStage: restore ? () => {
        if (this.state !== 'gameover' || this.restoreStage !== restore) return;
        this.restartStage(restore);
      } : undefined,
    };
    this.ui.screen('gameover', this.lossPage);
  }

  private toEnding(): void {
    const w = this.world;
    this.saveRecord();
    this.state = 'ending';
    this.r.setBackground('title');
    this.audio.music('ending', 2);
    if (unfinishedStage(this.savedByStage) === 2) this.audio.sfx('ending_oars');
    this.ui.screen('ending', { finalScore: w.score, hiScore: w.hiScore, savedByStage: [...this.savedByStage], signatures: w.signatures });
  }

  // ------------------------------------------------------------ 帧

  update(dt: number): void {
    const inp = this.input, w = this.world;
    this.r.release();
    switch (this.state) {
      case 'playing':
        if (this.ui.dialogueActive?.()) {
          this.ui.dialogueTick?.(dt, inp);
          this.idle(dt);
          break;
        }
        if (inp.pressed('pause')) { this.onPause(); break; }
        this.applyDebug();
        w.tick(dt);
        if (w.reply) {
          const result=w.reply.tick(w,dt);
          if (result) this.toTitle(result);
          break;
        }
        if (w.returnTrip && (w.returnTrip.done || w.player.lives < 0)) w.returnTrip.finish();
        if (w.nine && (w.player.lives < 0 || w.nine.done)) this.endNine(w.nine);
        if (w.race && (w.player.lives < 0 || w.race.tick(dt))) this.endRace(w.race);
        break;
      case 'continue':
        this.continueT -= dt;
        this.ui.screen('continue', { countdown: Math.max(0, Math.ceil(this.continueT)) });
        if (this.continueT <= 0) this.toGameOver();
        this.idle(dt);
        break;
      case 'title':
      case 'ending':
        this.idle(dt, 18);
        break;
      default:
        this.idle(dt);
    }
    this.ui.menuInput(inp);
  }

  /** 非游戏状态：只推进时间让背景和特效继续动。 */
  private idle(dt: number, scroll = 0): void {
    const w = this.world;
    w.moves.resetInput();
    w.player.halt();
    w.real += dt;
    w.time += dt * (this.state === 'paused' || this.state === 'growth' ? 0 : 1);
    w.scroll += scroll * dt;
    Clock.dt = 0;
    w.fx.update(0, dt, w.real);
    w.timeScale = 1;
    this.r.post.inkMode = 0;
    this.audio.setSlowmo(0);
    this.audio.setBrushLoop?.(false);
  }

  private applyDebug(): void {
    const d = this.debug, p = this.world.player;
    if (this.testRun?.god || (!this.testRun && d.god)) p.invuln = Math.max(p.invuln, 1);
    if (this.testRun?.fullInk) p.ink = 1;
    if (this.testRun?.fullBombs) p.bombs = 7;
    if (d.power) { p.power = d.power; d.power = 0; }
    if (d.weapon) { p.weapon = d.weapon; d.weapon = undefined; }
  }

  private readonly pace = { time: 0, real: 0, scroll: 0 };
  private readonly drawn = { time: 0, real: 0, scroll: 0, bg: '' };
  private readonly lead = { phase: 0, time: 0, real: 0, scroll: 0 };
  /** 此刻比逻辑超前 phase 步，时钟和卷轴照上一步的快慢往前推。 */
  private advance(phase: number, dt: number) {
    const { lead, pace, world: w } = this, k = w.moves.hitstopRemaining > 0 || w.player.deathbombT > 0 ? 0 : phase;
    w.carryTo(phase, dt);
    lead.phase = k; lead.time = pace.time * k; lead.real = pace.real * phase; lead.scroll = pace.scroll * k;
    return lead;
  }

  /** 高刷屏两步之间补画：不跑逻辑，不重排画面，只把上一步的东西推到此刻再交给显卡。 */
  carry(phase: number, dt: number): void {
    const w = this.world;
    this.r.render(w.time, w.real, w.scroll, this.audio.beat().phase, w.bgFlashValue, this.advance(phase, dt), true);
  }

  /** steps 是离上次画过了几步逻辑，phase 是此刻比最后一步超前多少，只有高刷屏会给。 */
  render(steps = 0, phase = 0, dt = 0): void {
    const w = this.world;
    this.r.release();
    const playing = this.state === 'playing' || this.state === 'paused' || this.state === 'continue' || this.state === 'results' || this.state === 'growth';
    const { carry } = this.r, d = this.drawn;
    if (carry.on) {
      const near = (v: number, most: number) => steps && Math.abs(v) <= most * steps ? v / steps : 0;
      if (d.bg !== this.r.bgId) { carry.forget(); w.lead.reset(); }
      this.pace.time = near(w.time - d.time, .02); this.pace.real = near(w.real - d.real, .02); this.pace.scroll = near(w.scroll - d.scroll, 40);
      d.time = w.time; d.real = w.real; d.scroll = w.scroll; d.bg = this.r.bgId;
      carry.begin(steps);
    }
    if (playing) w.draw();
    if (carry.on) { this.r.settleViews(); carry.settle(); }
    const beat = this.audio.beat();
    this.r.render(w.time, w.real, w.scroll, beat.phase, w.bgFlashValue, carry.on ? this.advance(phase, dt) : undefined);
    if (this.captureLoss && this.loss?.frame) {
      // 合成后立即截取一次战场，不需要为正常帧开启 preserveDrawingBuffer。
      const f = this.loss.frame, rect = this.r.playPx;
      f.getContext('2d')?.drawImage(this.r.canvas, rect.x, rect.y, rect.w, rect.h, 0, 0, f.width, f.height);
      this.captureLoss = false;
    }
    this.inkGuide.render(w, this.state === 'playing');
    const showHud = this.state === 'playing' || this.state === 'continue';
    if (showHud || this.hudVisible) {
      this.hudVisible = showHud;
      this.ui.hud(w.hud(this.fps), showHud);
    }
  }
}

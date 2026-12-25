// 模块间共享契约。改动前先与主代理确认。

/** 逻辑游戏区尺寸（单位），y 轴向下，原点在左上角。 */
export const PLAY_W = 900;
export const PLAY_H = 1200;

export type WeaponColor = 'red' | 'blue' | 'purple';
export type DamageSource = WeaponColor | 'ink' | 'companion' | 'neutral';
export type MoveId = 'guard' | 'cut' | 'dash' | 'assist' | 'counter';

// ---------------------------------------------------------------- 输入

export type Action =
  | 'up' | 'down' | 'left' | 'right'
  | 'shoot' | 'bomb' | 'brush' | 'focus' | 'weapon' | 'move' | 'guard' | 'roll'
  | 'skill1' | 'skill2' | 'skill3' | 'skill4' | 'skill5' | 'skill'
  | 'pause' | 'confirm' | 'back';

export interface InputState {
  /** 当前是否按住。 */
  down(a: Action): boolean;
  /** 本帧刚按下（边沿触发）。 */
  pressed(a: Action): boolean;
  /** 可选：消费输入缓冲。 */
  consume?(a: Action): void;
  /** 模拟摇杆或方向键合成的轴，-1..1。触屏拖动跟手时可以超过 1。 */
  readonly axisX: number;
  readonly axisY: number;
  /** 只看此刻按着哪个方向，不消费任何输入。高刷屏在两步之间补画自机时用。 */
  steer?(out: { x: number; y: number }): void;
  /** 双摇杆手柄的笔尖方向，由右摇杆给出。有它时左摇杆只管飞行；没有时执笔借用飞行方向。 */
  readonly pen?: { readonly x: number; readonly y: number };
  /** 触屏刚才往哪边拖。手指停住后短暂保留，供闪避和突进取方向。 */
  readonly heading?: { readonly x: number; readonly y: number };
  /** 最近一次使用的设备，用于 UI 显示按键提示。 */
  readonly device: 'keyboard' | 'gamepad' | 'touch';
}

// ---------------------------------------------------------------- 设置

export interface Settings {
  /** 渲染分辨率相对 devicePixelRatio 的比例，0.5..1.5。 */
  renderScale: number;
  /** 特效档位。 */
  quality: 'high' | 'ultra';
  screenShake: boolean;
  /** 出现敌人时自动连射。 */
  autoFire?: boolean;
  /** auto 随输入设备切换。未指定表示沿用方向指令。护身始终有独立按键。 */
  quickMove?: Exclude<MoveId, 'guard'> | 'auto';
  masterVol: number; // 0..1
  musicVol: number;  // 0..1
  sfxVol: number;    // 0..1
  voiceEnabled: boolean;
  showFps: boolean;
}

export const DEFAULT_SETTINGS: Settings = {
  renderScale: 1,
  quality: 'ultra',
  screenShake: true,
  autoFire: true,
  quickMove: 'auto',
  masterVol: 0.8,
  musicVol: 0.7,
  sfxVol: 0.8,
  voiceEnabled: true,
  showFps: false,
};

// ---------------------------------------------------------------- HUD / UI

export interface BossHud {
  name: string;
  /** 当前阶段剩余血量 0..1。 */
  hp: number;
  /** 剩余阶段数（含当前阶段）。 */
  phasesLeft: number;
  /** 到时分别为变阵、收走未夺取的印。 */
  timerKind: 'survive' | 'offer';
  /** 当前战斗倒计时。 */
  timer?: number;
  hint?: string;
}

export interface HudState {
  lane?: 'shelter' | 'bounty' | 'open';
  riverSeals?: number;
  deathbomb?: number;
  bombLocked?: boolean;
  paperDecoy?: 'ready' | 'spent' | 'active';
  /** 替身免墨、笔画接招的实际剩余时间占比。 */
  paperDecoyLeft?: number;
  strokeLink?: { color: WeaponColor; remaining: number };
  returnGoal?: string;
  reply?: import('./game/reply-drill').ReplyId;
  /** 场上当前可做的事。空串只展示战果，未提供时沿用救援面板。 */
  fieldGoal?: string;
  arrival?: { id: 'PAPER'; progress: number };
  nine?: import('./game/nine-run').NineRun['hud'];
  flags?: import('./game/flag-arena').FlagArena | null;
  race?: { group: number; lit: number; previous?: number };
  rescued?: number;
  ripostes?: number;
  rush?: number;
  charge?: number;
  score: number;
  hiScore: number;
  lives: number;
  bombs: number;
  /** 墨量 0..1。 */
  ink: number;
  /** 墨量是否足够发动一笔。 */
  inkReady: boolean;
  guardInRange?: boolean;
  guardRefund?: boolean;
  /** 主武器等级 1..8。 */
  power: number;
  weapon: WeaponColor;
  /** 副武器（追踪墨矢）等级 0..4。 */
  missile: number;
  /** 连击倍率，1.0 起。 */
  multiplier: number;
  chain?: number;
  chainLeft?: number;
  graze: number;
  /** 擦弹攒下的金羽。满三枚时，在战斗中重新按下集中反击。 */
  feathers?: number;
  grazeReady?: boolean;
  focusing?: boolean;
  /** 当前金印奖牌面值。 */
  medalValue: number;
  stage: number;
  stageName: string;
  boss: BossHud | null;
  brushActive: boolean;
  brushResult?: string;
  fps: number;
  /** 当前难度名（简单/普通/困难）。 */
  difficulty: string;
  companions?: { name: string; level: number; xp: number; kind?:string; role?:string; active?:number; count?:number }[];
  passives?: { id:string; name:string; icon:string; timer:number; triggers:number; gesture?:'换色'|'收笔' }[];
  casting?: WeaponColor;
  freeBridge?: boolean;
  bombBlocked?: boolean;
  growth?: { brush: number; bomb: number; talents: number };
  inkScore?: Record<WeaponColor, number>;
  skills?: SkillSlot[];
  rollCharges?: number;
  combo?: string;
  activeMoves?: { feedback: string; history: string; quickId?: string; guardPending?: boolean; moves: { id: string; name: string; input: string; cost: number; cooldown: number; available: boolean }[] };
  challenge?: { title: string; hint: string; action: 'bomb' | 'focus'; remaining: number; duration: number } | null;
}

export interface SkillSlot {
  id: string;
  name: string;
  key: string;
  icon: string;
  cooldown: number;
  cooldownMax: number;
  ready: boolean;
  /** 手柄和触屏的「绝技」键下一个放它。 */
  next: boolean;
  visible: boolean;
  active: number;
  value?: string;
  fill?: number;
  unlocking?: boolean;
}

export interface StageResult {
  rescued?: number;
  ripostes?: number;
  stage: number;
  stageName: string;
  score: number;
  kills: number;
  graze: number;
  sealed: number;     // 被封印的敌人与子弹总数
  maxChain: number;
  noMiss: boolean;
  bonus: number;      // 结算加分
}

export type ScreenName =
  | 'none' | 'title' | 'pause' | 'settings' | 'continue'
  | 'test' | 'reply' | 'race' | 'nine' | 'gameover' | 'results' | 'ending' | 'loading' | 'growth';

export interface ChoiceCard {
  id: string; name: string; description: string; detail?: string; reason?: string;
  cost?: number; disabled?: boolean; preview?: string; icon?: string;
}

export interface Loadout {
  weapon: WeaponColor; power: number; missile: number;
  brush: number; bomb: number; credits: number;
  talents: { id: string; name: string; description: string; icon: string; triggers?: number }[];
  companions?: { kind: string; name: string; role: string; level: number; xp: number; upgrades: readonly string[] }[];
  carried: string[];
}

export interface ScreenData {
  signatures?: readonly number[][];
  race?: import('./game/lantern-race').RaceResult;
  nine?: import('./game/nine-run').NineResult;
  reply?: import('./game/reply-drill').ReplyResult;
  retryLabel?: string;
  /** 离开键的文字。从失手处重练时，离开是回到战败页。 */
  leaveLabel?: string;
  retryPractice?: () => void;
  /** 重开会清掉整局，要再按一次确认。 */
  retryConfirm?: boolean;
  practiceGear?: import('./game/test-options').TestRunOptions;
  retryStage?: () => void;
  impact?: import('./game/impact').Impact;
  loss?: {
    stage: number; stageName: string; x: number; y: number; rescued: number;
    encounter?: string; practice?: () => void; frame?: HTMLCanvasElement;
  };
  newRecord?: boolean;
  results?: StageResult;
  journeySaved?: boolean;
  returnTrip?: { name: string; hint: string; go: () => void };
  returnNote?: string;
  stopTrip?: () => void;
  unranked?: boolean;
  /** continue 画面倒计时秒数。 */
  countdown?: number;
  finalScore?: number;
  savedByStage?: number[];
  hiScore?: number;
  settings?: Settings;
  /** 标题画面当前难度。 */
  difficulty?: 'easy' | 'normal' | 'hard';
  /** loading 进度 0..1。 */
  progress?: number;
  choices?: ChoiceCard[];
  choiceTitle?: string;
  choiceHeading?: string;
  choiceHint?: string;
  loadout?: Loadout;
  moves?: { name: string; input: string; effect: string; window?: number; cost?: number }[];
}

export type PopupKind = 'score' | 'seal' | 'sealCount' | 'extend' | 'graze' | 'info' | 'chain';

/** UI 回调给游戏的事件。 */
export interface UIEvents {
  onStart(resume?: import('./game/journey').Journey): void;
  onRaceStart?(): void;
  onNineStart?(seed: number): void;
  onFlagsStart?(): void;
  /** 停在标题页或某个玩法的说明页，下一步多半从这里开局。 */
  onBrowse?(page: 'title' | 'race' | 'nine'): void;
  onTestStart?(options: import('./game/test-options').TestRunOptions): void;
  onPause?(): void;
  onResume(): void;
  onQuitToTitle(): void;
  onContinue(yes: boolean): void;
  onResultsDone(): void;
  onSettingsChange(s: Settings): void;
  onDifficultyChange(d: 'easy' | 'normal' | 'hard'): void;
  onChoice?(id: string): void;
  onDialogueSound?(): void;
  onDialogueStop?(): void;
  /** 让音频播放菜单音效。 */
  onMenuSound(kind: 'move' | 'ok' | 'back'): void;
}

export interface Rect { x: number; y: number; w: number; h: number }

export interface DialogueVoiceState {
  id: string;
  state: 'loading' | 'playing' | 'ended' | 'stopped' | 'silent';
}

/** 通讯角色；某表情没有立绘时使用 portrait。 */
export interface DialogueActor {
  name: string;
  identity?: string;
  portrait?: string;
  expressions?: Record<string, string>;
}

/** 由 src/ui 实现。 */
export interface GameUI {
  mount(root: HTMLElement, events: UIEvents): void;
  /** 视口变化时调用。playRect 为游戏区在页面上的 CSS 像素矩形。 */
  layout(playRect: Rect, viewport: { w: number; h: number }): void;
  /** 每帧调用；实现内部自行节流 DOM 写入。 */
  hud(state: HudState, visible: boolean): void;
  screen(name: ScreenName, data?: ScreenData): void;
  /** 每帧调用，处理菜单导航（仅在菜单画面有效）。 */
  menuInput(input: InputState): void;
  stageCard(stage: number, title: string, subtitle: string): void;
  warning(bossName: string, subtitle: string): void;
  /** 在游戏区坐标 (x,y) 处弹出文字。 */
  popup(x: number, y: number, text: string, kind: PopupKind, mergeKey?:string): void;
  /** 弹出对话/剧情字幕，duration 秒。 */
  caption(speaker: string, text: string, duration: number): void;
  /** 战场中央的喊话大字，一拍一拍砸出来。at 是这一拍在第几秒，Infinity 是等 shoutBeat 叫它。 */
  shout?(speaker: string, beats: readonly { text: string; at: number }[], duration: number): void;
  /** 喊到第 n 拍了，把那几个字砸出来。 */
  shoutBeat?(n: number): void;
  /** 角色通讯，duration 秒；省略时为 4 秒。 */
  say(actor: string | DialogueActor, expression: string, text: string, duration?: number): void;
  /** 暂停式立绘剧情对白面板（dev 迁移）。 */
  dialogue?(actor: DialogueActor, expression: string, text: string, lineId: string, memory: boolean, onDone: () => void, onSkip: () => void): void;
  /** 载入时把战斗里的界面先悄悄画一遍，返回撤掉它的函数。 */
  rehearse?(): () => void;
  dialogueClose?(): void;
  dialogueTick?(dt: number, input: InputState): void;
  dialogueActive?(): boolean;
}

// ---------------------------------------------------------------- 音频

export type Sfx =
  | 'shot_red' | 'shot_blue' | 'shot_purple' | 'missile'
  | 'hit' | 'hit_armor' | 'hit_weak' | 'hit_red' | 'hit_blue' | 'hit_purple'
  | `move:${string}` | `companion:${string}` | `boss:${string}` | `shout:${string}` | `grunt:${string}`
  | 'explode_s' | 'explode_m' | 'explode_l' | 'explode_boss'
  | 'graze' | 'item' | 'item_bomb' | 'item_ink' | 'powerup' | 'weapon_change' | 'medal'
  | 'mantra_start' | 'mantra_hit' | 'mantra_finale'
  | 'mantra_swell' | 'mantra_drop' | 'mantra_metal' | 'mantra_thunder'
  | 'mantra_phoenix' | 'mantra_dragon' | 'mantra_storm'
  | 'bomb' | 'bomb_red' | 'bomb_blue' | 'bomb_purple'
  | 'brush_start' | 'brush_release' | 'bullet_time' | 'slash' | 'seal'
  | 'roar' | 'ricochet' | 'rush' | 'roll' | 'plank' | 'safe' | 'lamp' | 'festival'
  | 'metamorph_dive' | 'metamorph_wings' | 'ending_oars'
  | `line:${'bridge' | 'cross' | 'clear' | 'return' | 'tow'}`
  | 'counter_success' | 'counter_fail' | 'skill_unlock'
  | 'player_die' | 'extend' | 'warning'
  | 'menu_move' | 'menu_ok' | 'menu_back'
  | 'enemy_shot' | 'enemy_shot_big' | 'laser_charge' | 'laser_fire' | 'thunder'
  | 'boss_phase' | 'boss_part' | 'stage_clear'
  | `move:${MoveId}`;

export type MusicId =
  | 'title' | 'stage1' | 'stage1b' | 'stage2' | 'stage3' | 'stage4'
  | 'raid' | 'paper-sleep' | 'paper' | 'paper-hook' | 'paper-pillar' | 'ashes' | 'race'
  | 'boss' | `boss-tongque-${2 | 3 | 4}` | 'boss-ta' | `boss-ta-${2 | 3 | 4}` | 'boss-shen' | `boss-shen-${2 | 3 | 4}`
  | 'boss-leigong' | `boss-leigong-${2 | 3 | 4}` | 'boss-kun' | `boss-kun-${2 | 3 | 4}` | 'boss-peng' | 'boss-peng-2' | 'finalboss'
  | 'clear' | 'gameover' | 'ending';

export interface BeatInfo {
  /** 当前小节内的拍位置（整数拍 + 小数）。 */
  beat: number;
  /** 当前拍内相位 0..1。 */
  phase: number;
  bpm: number;
}

export interface SoundOptions {
  pan?: number; vol?: number; take?: number;
  /** 喊话的一拍：从录音第 from 秒放到 to 秒，不写 to 就放到尾。said 是话音落下的时刻，别的声音让路到那时为止。 */
  clip?: { from: number; to?: number; said: number };
  /** 蓄力声专用：几秒后出手。录音最响处会落在那一刻，随即收住。 */
  lead?: number;
}

/** 由 src/audio 实现。 */
export interface GameAudio {
  /** 首次用户手势时调用。可重复调用。 */
  init(): Promise<void>;
  sfx(id: Sfx, opts?: SoundOptions): void;
  /** 切换音乐，null 为停止。 */
  music(id: MusicId | null, fadeSec?: number): void;
  /** 提前下载下一首，切过去时第一拍不迟到。 */
  prepareMusic?(id: MusicId): void;
  setMusicPaused(paused: boolean): void;
  /** 一笔（子弹时间）强度 0..1：收暗战场声，保留乐队和前景动作。 */
  setSlowmo(amount: number): void;
  /** 执笔循环音效：active=false 停止，speed 为笔尖速率（像素/秒）。 */
  setBrushLoop?(active: boolean, speed?: number): void;
  /** 剧情对白中文配音（dev 282 条实录对白）。 */
  playDialogue?(id: string, text: string): DialogueVoiceState | null;
  prefetchDialogue?(lines: readonly { id: string; text: string }[]): void;
  stopDialogue?(): void;
  setVolumes(master: number, music: number, sfx: number, voiceEnabled?: boolean): void;
  beat(): BeatInfo;
  /** 这首曲子放到第几秒。还没起来是 waiting，放不出来或已经放完是 undefined。 */
  songTime?(id: MusicId): number | 'waiting' | undefined;
}

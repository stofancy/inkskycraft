// 墨空 UI：纯 DOM + CSS。入口 createUI()。时序要求见 tools/ui-preview.ts 顶部与最终报告。
import { BOMB_KEY, CYCLE_KEY, OPS, OPS_KEYS } from '../core/ops';
import { DIFFS, DIFF_ORDER, type Difficulty } from '../core/difficulty';
import { publicURL } from '../core/assets';
import type { directEntry } from '../game/direct';
import { facePath, PASSIVE_IMG_IDS, EPILOGUE_ART } from './illustrations';
import { DEFAULT_SETTINGS } from '../types';
import type {
  Action, DialogueActor, GameUI, HudState, InputState, PopupKind, Rect, ScreenData, ScreenName, Settings, StageResult, UIEvents, WeaponColor,
} from '../types';
import { Motion, CURVES, MOTION } from './motion';
import { createDialogue } from './dialogue';
import { CSS } from './css';
import { combatLogPanel, COMBAT_LOG_CSS } from './combat-log';
import { impactMap } from './impact-map';
import { GOALS, readJourney, unfinishedStage, type Journey } from '../game/journey';
import { loadHiScore } from '../core/settings';
import { GUARDIAN_CSS, showGuardian } from './guardian';
import { KEEPSAKE_CSS, paintJourney, downloadJourney } from './keepsake';
import { journeyPanel, JOURNEY_CSS } from './journey';
import { nineGoal, ninePanel, NINE_CSS } from './nine';
import { flagsPanel, FLAGS_CSS } from './flags';
import { REPLIES, type ReplyId, type ReplyResult } from '../game/reply-drill';
import { replyGuide } from './reply-guide';
import { nineStudy, NINE_STUDY_CSS } from './nine-study';
import { racePanel, RACE_CSS } from './lantern-race';
import { RESULT_SCENES, revealResults } from './results-art';
import { relic } from './relics';
import { firingPreview, passivePreview } from './passive-preview';
import { WEAPON_CYCLE } from '../game/shot-pattern';
import { TALENTS } from '../game/progression';
import { TEST_CHECKPOINTS } from '../stages/checkpoints';
import { PAPER_PHASES } from '../stages/paper-battle';
import { defaultTestOptions, PRACTICE_MISSIONS, practiceWaveName } from '../game/test-options';
import { COMBO_MOVES } from '../game/combos';
import { GRAZE_ART } from '../game/graze';
import { ACTIVE_MOVES, quickMoveFor } from '../game/moves';
import { bindMenuTap, bindTouchMoves } from './touch';
import { actionWindow, bombCue, mantraBook, spellAim, spellControls, spellTitle } from './mantra';

const CN = ['', '一', '二', '三', '四', '五', '六', '七', '八', '九'];
const esc = (s: string) => s.replace(/[&<>"]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' })[c]!);
const passiveIcon = (id: string, label: string) =>
  PASSIVE_IMG_IDS.has(id) ? `<img src="${publicURL('art/icons/passives/' + id + '.png')}" alt="${esc(label)}">` : esc(label);
const fmt = (n: number) => Math.round(n).toLocaleString('en-US');

function h(tag: string, cls = '', html = '', parent?: Element): HTMLElement {
  const e = document.createElement(tag);
  if (cls) e.className = cls;
  if (html) e.innerHTML = html;
  parent?.appendChild(e);
  return e;
}

const DEFS = `<svg class="defs" xmlns="http://www.w3.org/2000/svg"><defs>
<filter id="ik-rough" x="-10%" y="-10%" width="120%" height="120%" color-interpolation-filters="sRGB">
 <feTurbulence type="fractalNoise" baseFrequency="0.02 0.03" numOctaves="3" seed="7" result="n"/>
 <feDisplacementMap id="ik-dm" in="SourceGraphic" in2="n" scale="10" xChannelSelector="R" yChannelSelector="G" result="d"/>
 <feGaussianBlur in="d" stdDeviation="4" result="b"/>
 <feColorMatrix in="b" type="matrix" values="1 0 0 0 0 0 1 0 0 0 0 0 1 0 0 0 0 0 .3 0" result="halo"/>
 <feMerge><feMergeNode in="halo"/><feMergeNode in="d"/></feMerge>
</filter>
<filter id="ik-rough-s" x="-10%" y="-10%" width="120%" height="120%" color-interpolation-filters="sRGB">
 <feTurbulence type="fractalNoise" baseFrequency="0.05 0.07" numOctaves="2" seed="3" result="n"/>
 <feDisplacementMap id="ik-dms" in="SourceGraphic" in2="n" scale="4" xChannelSelector="R" yChannelSelector="G"/>
</filter>
<filter id="ik-seal" x="-5%" y="-5%" width="110%" height="110%" color-interpolation-filters="sRGB">
 <feTurbulence type="fractalNoise" baseFrequency="0.09" numOctaves="3" seed="11" result="n"/>
 <feDisplacementMap in="SourceGraphic" in2="n" scale="1.2" xChannelSelector="R" yChannelSelector="G" result="d"/>
 <feColorMatrix in="n" type="matrix" values="0 0 0 0 0  0 0 0 0 0  0 0 0 0 0  0 0 0 -2 2.15" result="m"/>
 <feComposite in="d" in2="m" operator="in"/>
</filter>
</defs></svg>`;

const ICON_LIFE = '<svg viewBox="0 0 24 24"><g fill="#d8382a" stroke="#dcb75e" stroke-width=".9" stroke-linejoin="round"><path d="M11.500 14.500C10.500 18 7.500 18.500 7 22.800 10.200 21 11.600 19 12 16.500 12.400 19 13.800 21 17 22.800 16.500 18.500 13.500 18 12.500 14.500Z"/><path d="M13 7.500C16.500 5 20.500 5.800 23.200 11 20.800 10.400 19 11.600 17 13.200 15.800 12.400 14.300 12.300 12.500 13ZM11 7.500C7.500 5 3.500 5.800.8 11 3.200 10.400 5 11.600 7 13.200 8.200 12.400 9.700 12.300 11.500 13Z"/><path d="M12 1.200 14.200 8.500 12 17 9.800 8.500Z"/></g><circle cx="12" cy="9" r="1.500" fill="#7fe0ea"/></svg>';
const ICON_BOMB = '<svg viewBox="0 0 24 24"><path d="M12 1.500C12 1.500 4.500 10.500 4.500 15.500a7.500 7.500 0 0 0 15 0C19.500 10.500 12 1.500 12 1.500Z" fill="#14100e" stroke="#dcb75e" stroke-width="1.300"/><path d="M8.500 15a3.500 3.500 0 0 0 2.500 3.400" stroke="#efe6d2" stroke-width="1.400" fill="none" stroke-linecap="round" opacity=".7"/></svg>';

// 砚池水位对应笔墨。外圈逐格蓄势，十二格齐时倒计追击。
const INK_SVG = `<svg viewBox="0 0 220 220" fill="none" aria-hidden="true">
 <defs><clipPath id="ik-well"><circle cx="110" cy="110" r="87"/></clipPath>
  <linearGradient id="ik-tide" x2="0" y2="1">
   <stop stop-color="#245956"/><stop offset=".46" stop-color="#133932"/><stop offset="1" stop-color="#102422"/>
  </linearGradient></defs>
 <circle cx="110" cy="110" r="97" fill="#100f0c" opacity=".74"/>
 <g clip-path="url(#ik-well)">
  <g data-k="inkTide">
   <path fill="url(#ik-tide)" d="M20 1Q54 -9 105 0T202 -1V194H20Z"/>
   <path stroke="#83d6bc" opacity=".52" stroke-width="2.8" d="M20 1Q54 -9 105 0T202 -1"/>
   <path stroke="#519486" opacity=".56" stroke-width="2" d="M20 9Q72 -2 112 7T202 5M136 17Q160 21 188 13"/>
  </g>
 </g>
 <path fill="currentColor" opacity=".34" d="M115 17C70 10 21 55 21 111C22 159 56 197 111 198C171 200 208 150 198 92C194 59 161 27 133 23C194 36 222 89 200 149C181 207 96 227 44 180C6 147 -1 79 43 38C67 17 95 9 115 17Z"/>
 <path stroke="currentColor" opacity=".48" d="M151 204C101 222 46 202 20 158M17 152Q12 144 10 125M72 24Q119 3 171 39M176 43Q203 66 204 101"/>
 <circle data-k="arc" pathLength="100" stroke-dasharray="100" stroke-dashoffset="100" stroke-width="8" stroke="currentColor" cx="110" cy="110" r="96" transform="rotate(-90 110 110)"/>
 <path fill="none" stroke="#221a10" stroke-width="10" stroke-dasharray="1 29" pathLength="360" d="M110 14a96 96 0 1 1 0 192a96 96 0 1 1 0 -192"/>
 <circle cx="110" cy="110" r="88" stroke="currentColor" opacity=".95" stroke-width="4" pathLength="360" stroke-dasharray="1 29"/>
 <g fill="currentColor"><path d="M99 13l10 -7 8 7-8 7Z"/><circle cx="33" cy="43" r="2"/><circle cx="37" cy="36" r="1.4"/><circle cx="13" cy="139" r="3"/></g>
</svg>`;

const DECOY = `<svg viewBox="0 0 30 26" aria-hidden="true">
 <path fill="currentColor" d="m1 6 12 4 7-9-1 10 9-5-5 11-6-1-4 9-3-9-6-2z"/>
 <path d="m3 8 10 6 6-3-2 5m-7 0 3-2v10m10-7-3-3 6-6" fill="none" stroke="#5c3723" stroke-width="1.4"/>
</svg>`;

function pathRecord(s: HudState) {
  if (s.returnGoal || s.race || s.nine) return '';
  if (s.stage === 2) {
    if (s.fieldGoal === '横移选水道') return '<span>青灯避弹 · 金灯夺印</span>';
    if (s.lane === 'shelter') return '青灯<span> · 单岸避弹</span>';
    // 前一波夺到的印到下一处检查点才写入战果。入塔前看当场动作，首领战再报总数。
    if (s.lane === 'bounty') return s.boss ? `<span>金灯 · </span>夺印 ×${s.riverSeals ?? 0}` : '金灯<span> · 夺印破塔</span>';
  }
  return '';
}

const MISSIONS: Record<number, { goal: string; record: string; max: number; aid: string; full: string }> = {
  1: { goal: '护送过桥', record: '过桥', max: GOALS[0], aid: '每救一人可拔一根供墨桩', full: '三人平安过桥' },
  2: { goal: '解救灯舟', record: '救舟', max: GOALS[1], aid: '救下的船工会帮你断链', full: '四艘灯舟脱险' },
  3: { goal: '引雷', record: '蓄雷', max: GOALS[2], aid: '蓄下的雷能帮你破甲', full: '五道雷点亮下城' },
};

function lanterns(lit: number, max: number): string {
  return `<div class="lanterns" aria-hidden="true">${Array.from({ length: max }, (_, i) => `<svg class="lantern${i < lit ? ' lit' : ''}" viewBox="0 0 32 54" stroke="currentColor" stroke-width="1.5" fill="none">
    <path d="M16 0v8M9 9h14v3H9zM9 38h14v3H9zM16 41v11M13 44v5M19 44v5"/>
    <path class="silk" d="M10 12C1 14 1 35 10 38H22C31 35 31 14 22 12Z"/>
    <path d="M13 12Q6 25 13 38M19 12Q26 25 19 38M16 12v26" opacity=".6"/>
  </svg>`).join('')}</div>`;
}

// 灯火随原画裁切，前景枫叶沿江风飘向断桥。
function titleArt(paper: boolean): string {
  if (paper) return `<div class="opening-art scroll-cover" aria-hidden="true">
    <img src="${publicURL('art/opening/scroll-dragon.webp')}" alt="" fetchpriority="high" draggable="false">
    <i class="eye-light"></i>
  </div>`;
  const leaves = Array.from({ length: 8 }, (_, i) =>
    `<svg class="autumn-leaf" style="left:${63 + i * 5}%;top:${43 + i % 3 * 11}%;animation-delay:-${i * 2.7}s;animation-duration:${11 + i % 4 * 2}s" viewBox="0 0 30 24">
      <path d="M2 22Q6 16 10 15L4 13L7 11L4 6L13 10L17 1L18 6L24 2L21 9L28 10L23 13L26 16L16 16L20 21L10 16Q6 17 2 22Z"/>
      <path fill="none" stroke="#562615" stroke-width=".7" d="M10 16L22 5M13 13L22 12M13 13L8 9"/>
    </svg>`).join('');
  return `<div class="opening-art" aria-hidden="true">
    <img src="${publicURL('art/opening/dawn.webp')}" alt="" fetchpriority="high" draggable="false">
    <i class="bridge-flame"></i><i class="bridge-flame"></i><i class="bridge-flame"></i>
    ${leaves}
  </div>`;
}

// 按键表：[动作, 键盘, 手柄]，暂停与操作说明共用
const KEYS: [string, string, string][] = OPS.on ? OPS_KEYS : [
  ['移动', 'WASD / 方向键', '左摇杆 / 十字键'],
  ['射击', 'Z / J', 'A（南）'],
  ['泼墨', 'X / K', 'B（东） / RB'],
  ['一笔', 'C / L', '右摇杆 / RT 描圈'],
  ['护身', 'E', 'X（西） / L3'],
  ['闪避', 'Shift / R', 'LB'],
  ['绝技', 'T Y G H B', 'R3 依次放'],
  ['集中', '按住空格', 'LT'],
  ['换色', 'V / Tab / 1-3', 'Y（北）'],
  ['暂停', 'Esc / P', 'Start'],
];
const keyRows = (g: boolean) => KEYS.map(([a, k, p], i) => `<div class="kr${i === 3 ? ' kb' : ''}"><span class="ka">${a}</span><span class="kk">${g ? p : k}</span></div>`).join('');
const MOVE_KEYS = { guard: 'E', cut: '4', dash: 'Q / 5', assist: '6', counter: '7' };

interface Row { el: HTMLElement; disabled?: boolean; activate?: () => void; adjust?: (d: number) => void; preview?: () => void }

class Digits {
  private spans: HTMLElement[] = [];
  private s = '';
  constructor(private el: HTMLElement, private min: number) {}
  set(n: number): void {
    const str = String(Math.max(0, Math.floor(n))).padStart(this.min, '0');
    if (str === this.s) return;
    if (str.length !== this.s.length) {
      this.el.textContent = '';
      this.spans = [...str].map(() => h('span', 'd', '', this.el));
      this.s = ' '.repeat(str.length);
    }
    const first = str.search(/[1-9]/);
    const z = first < 0 ? str.length - 1 : first;
    for (let i = 0; i < str.length; i++) {
      const sp = this.spans[i];
      if (str[i] !== this.s[i]) sp.textContent = str[i];
      const isz = i < z;
      if (sp.classList.contains('z') !== isz) sp.classList.toggle('z', isz);
    }
    this.s = str;
  }
}

export type { DialogueActor } from '../types';
export interface PresentationUI {
  say(actor: string | DialogueActor, expression: string, text: string, duration?: number): void;
  notice(text: string, duration?: number): void;
  stageCard(stage: number, title: string, subtitle: string, duration?: number): void;
}
export function createUI(paperEdition = false, direct?: ReturnType<typeof directEntry>): GameUI & PresentationUI {
  const motion = new Motion();
  let ev: UIEvents;
  let ik: HTMLElement;
  let play: HTMLElement;
  let hostL: HTMLElement, hostR: HTMLElement;
  let challengeEl: HTMLElement, comboEl: HTMLElement;
  let dock: HTMLElement, noticeL: HTMLElement;
  let movesDock: HTMLElement, moveFeedbackEl: HTMLElement;
  let guardians: HTMLElement;
  let fx: HTMLElement, shoutL: HTMLElement, cardL: HTMLElement, warnL: HTMLElement, capL: HTMLElement, bossEl: HTMLElement, scr: HTMLElement;
  let hint: HTMLElement | null = null;
  let settings: Settings = { ...DEFAULT_SETTINGS };
  let vp = { w: 900, h: 1200 };
  let pr: Rect = { x: 0, y: 0, w: 900, h: 1200 };
  let compact = false;
  let u = 1;
  let device: InputState['device'] = 'keyboard';
  let touchMoves: ReturnType<typeof bindTouchMoves>;
  const selectedMove = () => quickMoveFor(settings.quickMove, device);
  let curDiff: Difficulty = 'normal';
  let screenData: ScreenData = {};
  let baseData: ScreenData = {};
  let challengeState: HudState['challenge'] = null;
  let pilotInput: InputState | undefined;
  let storyDlg: ReturnType<typeof createDialogue> | null = null;

  // ------------------------------------------------ HUD
  const R: Record<string, HTMLElement> = {};
  let scoreD: Digits;
  let scoreDisp = 0;
  const prev: Record<string, unknown> = {};
  let hudVis = true;
  let flagPanel: ReturnType<typeof flagsPanel>;
  /** Boss 延迟扣血条 JS 状态机（彻底修复连射重置 CSS delay 卡死问题）。 */
  let bossTrail = 1;
  let bossTrailHold = 0;
  let lastHudAt = 0;
  const passiveSlots: { id: string; el: HTMLElement; triggers: number; active: boolean }[] = [];
  const skillNodes: { el: HTMLElement; name: HTMLElement; state: HTMLElement; key: string; ready: boolean; active: boolean; text: string }[] = [];

  function buildHud() {
    hostL = h('div', 'host l', '', ik);
    hostR = h('div', 'host r', '', ik);
    hostL.innerHTML = `<div class="hud">
 <div class="stage"><div class="sn"><span data-k="stageNo"></span><span data-k="diff"></span></div><div class="sm" data-k="stageName"></div></div>
 <div class="rescue" data-k="rescue"></div>
 <div class="score"><div class="lbl"><span data-k="streak">得分</span><span class="mv" data-k="mult"></span></div>
  <div class="digits" data-k="score"></div><div class="chain-clock" data-k="chainClock" aria-hidden="true"><i></i></div></div>
 <div class="fps" data-k="fps"></div></div>`;
    hostR.innerHTML = `<div class="flight-controls" data-k="flightControls">
  <span data-k="flyKey"></span><button type="button" class="hud-pause">暂停 <span data-k="pauseKey"></span></button>
 </div>
 <div class="hud">
 <div class="inkrow" data-k="inkrow">
  <div class="ink" data-k="ink">${INK_SVG}
    <div class="ink-state" data-k="inkState"></div><div class="ink-value" data-k="inkValue"></div>
    <div class="charge" data-k="charge"></div></div>
  <div class="brush-keys" data-k="brushKey"></div>
  <div class="riposte" data-k="riposte"></div>
 </div>
 <div class="stock"><div><span>生命</span><div class="icons" role="img" data-k="lives"></div>
   <div class="decoy" data-k="decoy" role="status" hidden>${DECOY}<small data-k="decoyLabel"></small></div></div>
  <div><span data-k="stockLabel">泼墨<sup data-k="stockLevel"></sup></span><span class="stock-action" data-k="stockAction" role="status"></span><div class="icons" role="img" data-k="bombs"></div></div>
  <div class="mantra-cue" data-k="mantra" aria-live="polite" aria-atomic="true"><kbd data-k="mantraKey"></kbd><b data-k="mantraName"></b><small data-k="mantraGrade"></small></div></div>
 <div class="loadout"><div class="wseal w-red" data-k="wseal">朱</div>
  <div><div class="weapon"><span data-k="weaponName"></span><small data-k="switchKey"></small></div><div class="lat" role="img" data-k="lat">${'<i></i>'.repeat(8)}</div>
   <div class="mis" data-k="mis">追踪弹 <b data-k="missiles"></b></div></div></div>
 <div class="partners" data-k="partners"></div>
 <div class="quick-status" data-k="quick"></div>
 <div class="skill-dock" data-k="skillDock"></div>
 <div class="passive-dock" data-k="passiveDock"></div></div>`;
    flagPanel = flagsPanel(hostL.querySelector('.hud')!, ik);
    challengeEl.ariaHidden = 'true';
    challengeEl.innerHTML = `<div class="qte-copy"><div class="qte-title" data-k="qteTitle"></div>
 <div class="qte-action" data-k="qteAction" role="status"></div><div class="qte-hint" data-k="qteHint"></div>
 <div class="qte-note" data-k="qteNote"></div></div>
 <div class="qte-clock"><svg viewBox="0 0 80 80"><circle class="qte-track" cx="40" cy="40" r="34"/>
 <circle class="qte-ring" data-k="qteRing" cx="40" cy="40" r="34" pathLength="100"/></svg><b data-k="qteText"></b></div>`;
    for (const e of ik.querySelectorAll<HTMLElement>('[data-k]')) R[e.dataset.k!] = e;
    R.flightControls.querySelector('button')!.addEventListener('click', () => ev.onPause?.());
    movesDock = h('div', 'moves-dock off', '', ik);
    moveFeedbackEl = h('div', 'move-feedback-card', '', movesDock);
    moveFeedbackEl.setAttribute('aria-live', 'polite');
    scoreD = new Digits(R.score, 1);
    // boss
    bossEl.innerHTML = `<div class="bn"><span data-k="bname"></span><span data-k="bshort"></span><span class="ph" data-k="bph"></span><span class="tm" data-k="btm"></span></div>
 <div class="bar"><b class="tr" data-k="btr"></b><b class="hp" data-k="bhp"></b></div><div class="boss-target" data-k="btarget"></div>`;
    for (const e of bossEl.querySelectorAll<HTMLElement>('[data-k]')) R[e.dataset.k!] = e;
  }

  function setText(k: string, v: string) {
    if (prev[k] !== v) { prev[k] = v; R[k].textContent = v; }
  }
  function iconRow(k: string, n: number, svg: string) {
    if (prev[k] === n) return;
    prev[k] = n;
    R[k].setAttribute('aria-label', String(n));
    R[k].innerHTML = n > 3 ? `${svg}<b>×${n}</b>` : n > 0 ? svg.repeat(n) : '<b>—</b>';
  }
  function toggle(k: string, el: HTMLElement, cls: string, on: boolean) {
    const key = k + cls;
    if (prev[key] !== on) { prev[key] = on; el.classList.toggle(cls, on); }
  }

  function setHudVisible(visible: boolean) {
    if (visible === hudVis) return;
    hudVis = visible;
    hostL.classList.toggle('off', !visible);
    hostR.classList.toggle('off', !visible);
    movesDock.classList.toggle('off', !visible);
    if (!visible) {
      showGuardian(guardians, undefined);
      motion.clear(challengeEl); motion.clear(comboEl); motion.clear(bossEl); motion.clear(moveFeedbackEl);
      prev.moveFeedback = null; prev.challengeOn = false; prev.comboOn = false; prev.boss = false;
      challengeState = null;
      challengeEl.ariaHidden = 'true';
      toggle('hud', ik, 'casting', false);
      toggle('hud', ik, 'rescuing', false);
      ik.classList.remove('challenging', 'bs');
      challengeEl.classList.remove('on'); comboEl.classList.remove('on'); moveFeedbackEl.classList.remove('on'); bossEl.classList.remove('on');
    }
  }

  function hud(s: HudState, visible: boolean) {
    const wasVis = hudVis;
    setHudVisible(visible);
    flagPanel(visible ? s.flags : null, compact);
    if (!visible) return;
    const nowMs = performance.now();
    const dt = lastHudAt > 0 ? Math.min(0.1, (nowMs - lastHudAt) / 1000) : 1 / 60;
    lastHudAt = nowMs;

    showGuardian(guardians, s.arrival);
    setText('diff', s.difficulty);
    if (prev.inkReady !== s.inkReady) {
      prev.inkReady = s.inkReady;
      if (s.inkReady) motion.pulse(R.ink);
    }
    // 分数滚动
    const diff = s.score - scoreDisp;
    if (!wasVis || diff < 0 || diff > 5e9) scoreDisp = s.score;
    else if (diff > 0) scoreDisp += Math.ceil(diff * (1 - Math.exp(-dt * 14)));
    scoreD.set(scoreDisp);
    const m = s.multiplier.toFixed(2);
    if (prev.multv !== m) { prev.multv = m; R.mult.innerHTML = `<small>×</small>${m}`; }
    const chain = s.chain ?? 0;
    setText('streak', chain ? `${chain} 连笔` : '得分');
    toggle('mult', R.mult, 'hot', chain >= 20);
    if (prev.chain !== chain) {
      if (chain >= 20 && Math.floor(chain / 20) > Math.floor(Number(prev.chain ?? 0) / 20)) motion.pulse(R.mult);
      prev.chain = chain;
      R.chainClock.hidden = !chain;
    }
    if (chain) {
      const left = s.chainLeft ?? 0;
      const value = left.toFixed(3);
      if (prev.chainLeft !== value) {
        prev.chainLeft = value;
        R.chainClock.style.setProperty('--left', value);
        toggle('chain', R.chainClock, 'fading', left < .27);
      }
    }
    const mission = MISSIONS[s.stage];
    const rescueKey = s.reply ? 'reply/'+s.reply : s.nine ? `nine/${s.nine.wave}/${s.nine.seals}/${s.nine.quota}/${s.nine.defeated}/${s.nine.countered}/${s.nine.gold}/${s.nine.order}/${s.nine.contact}/${s.passives?.length}` :
      s.race ? `race/${s.race.group}/${s.race.lit}/${s.race.previous}` :
      `${s.stage}/${s.rescued}/${s.returnGoal}/${s.fieldGoal}/${s.lane}/${s.riverSeals}/${!!s.boss}`;
    if (prev.rescueKey !== rescueKey) {
      prev.rescueKey = rescueKey;
      const path = pathRecord(s);
      R.rescue.innerHTML = s.reply ?
        '<div class="rescue-count">'+REPLIES[s.reply].name+'</div><div class="rescue-effect">'+REPLIES[s.reply].aim+'</div>'
        : s.nine ? nineGoal(s.nine, s.passives?.filter(t => t.gesture).length === 2)
        : s.race ?
        `<div class="rescue-count">花灯 <b>${s.race.lit} / 100</b></div><div class="rescue-effect">第 ${s.race.group} 阵 ${s.race.previous === undefined ? "" : "· 上局 " + s.race.previous + " 盏"}</div>`
        : !mission || s.rescued === undefined ? ''
        : s.fieldGoal !== undefined ?
        `<div class="rescue-count field-goal${s.fieldGoal.length > 4 ? ' long-goal' : ''}"><strong>${esc(s.fieldGoal)}</strong>
          <div class="field-record"><span>${mission.record}</span><b>${s.rescued}/${mission.max}</b>${lanterns(s.rescued, mission.max)}</div>
          ${path ? '<div class="path-record">' + path + '</div>' : ''}</div>`
        : `<div class="rescue-count">${mission.goal} <b>${s.rescued} / ${mission.max}</b></div>${lanterns(s.rescued, mission.max)}
        <div class="rescue-effect">${esc(s.returnGoal ?? mission.aid)}</div>`;
    }
    setText('stageNo', s.reply ? '接弹四式' : s.nine ? '第' + s.nine.wave + '阵' : s.returnGoal ? '回援' : s.race ? '竞渡' : `第${CN[s.stage] ?? s.stage}幕`);
    setText('stageName', s.stageName);
    iconRow('lives', s.lives, ICON_LIFE);
    iconRow('bombs', s.bombs, ICON_BOMB);
    if (prev.decoy !== s.paperDecoy) {
      prev.decoy = s.paperDecoy;
      R.decoy.hidden = !s.paperDecoy;
      if (s.paperDecoy) {
        R.decoy.dataset.state = s.paperDecoy;
        R.decoy.setAttribute('aria-label', {
          ready: '纸替身，首领战可挡一次致命伤', active: '纸替身已挡下攻击，下一招免墨', spent: '本战的纸替身已用过',
        }[s.paperDecoy]);
        if (s.paperDecoy !== 'active') setText('decoyLabel', s.paperDecoy === 'ready' ? '纸替身' : '替身已用');
      }
    }
    const cue = bombCue(s, device, !!pilotInput?.down('bomb'));
    const { color, key: bombKey, link, free, rescue, usable } = cue;
    toggle('hud', ik, 'casting', !!s.casting);
    toggle('hud', ik, 'rescuing', rescue);
    const accent = link?.color ?? color;
    if (prev.spell !== accent) {
      prev.spell = accent;
      R.mantra.dataset.spell = R.stockAction.dataset.spell = accent;
    }
    setText('stockLevel', (s.growth?.bomb ?? 1) + '级');
    setText('mantraKey', bombKey);
    setText('mantraName', cue.name);
    setText('mantraGrade', cue.detail);
    setText('stockAction', (bombKey ? bombKey + ' ' : '') + cue.compact);
    actionWindow(R.mantra, compact ? undefined : link?.remaining);
    actionWindow(R.stockAction, compact && device !== 'touch' ? link?.remaining : undefined);
    actionWindow(R.decoy, !rescue && s.paperDecoy === 'active' ? s.paperDecoyLeft : undefined);
    toggle('mantra', R.mantra, 'free', free);
    toggle('mantra', R.mantra, 'urgent', rescue);
    toggle('mantra', R.mantra, 'inactive', !usable && !s.casting);
    const rush = Math.max(0, Math.min(1, s.rush ?? 0));
    const charge = Math.max(0, Math.min(1, s.charge ?? 0));
    const arc = (100 * (1 - (rush || charge))).toFixed(1);
    if (arc !== prev.arc) { prev.arc = arc; R.arc.style.strokeDashoffset = arc; }
    toggle('ink', R.inkrow, 'rushing', rush > 0);
    toggle('ink', R.inkrow, 'ready', s.inkReady);
    const percent = Math.floor(Math.min(1, Math.max(0, s.ink)) * 100);
    if (prev.percent !== percent) {
      prev.percent = percent;
      R.inkTide.setAttribute('transform', 'translate(0 ' + (204 - 1.88 * percent) + ')');
      setText('inkValue', percent + '%');
    }
    setText('inkState', s.casting ? '泼墨中' : rush ? '返墨' : s.brushResult ?? (s.brushActive ? '运笔中' : s.inkReady ? '墨' : '回墨中'));
    setText('charge', rush ? `追击 ${(Math.ceil(rush * 50) / 10).toFixed(1)} 秒` : `蓄势 ${Math.round(charge * 12)} / 12`);
    // 直达战场时首帧绘制可能早于首次输入采样，不能把默认键盘当成实际设备。
    if (pilotInput && prev.flightDevice !== device) {
      const fly = device === 'gamepad' ? '左摇杆飞行' : 'WASD 飞行';
      const pause = device === 'gamepad' ? 'Start' : 'Esc';
      // 无侧栏的键鼠、手柄首局借用原通知位，保留整张画面的落笔范围。
      const previous = noticeL.querySelector('.flight-notice');
      if (previous) motion.remove(previous);
      if (compact && (!prev.flightDevice || previous) && device !== 'touch' && !noticeL.querySelector('.battle-notice')) {
        notice(fly + '　' + pause + ' 暂停', 3.5).classList.add('flight-notice');
      }
      prev.flightDevice = device;
      R.flightControls.hidden = device === 'touch';
      hostR.classList.toggle('touch-input', device === 'touch');
      setText('flyKey', fly);
      setText('pauseKey', pause);
    }
    const focusKey = device === 'touch' ? '集中' : device === 'gamepad' ? 'LT' : '空格';
    const cycleKey = device === 'touch' ? '' : device === 'gamepad' ? 'Y 换色' : CYCLE_KEY + ' 换色';
    setText('switchKey', s.grazeReady ? (s.focusing ? '松开再按' : focusKey) + ' ' + GRAZE_ART[s.weapon] : cycleKey);
    const feathers = s.feathers ?? 0;
    if (prev.feathers !== feathers || prev.weapon !== s.weapon) {
      prev.feathers = feathers;
      R.wseal.dataset.feathers = String(feathers);
      R.wseal.setAttribute('aria-label', GRAZE_ART[s.weapon] + ' · 擦弹金羽 ' + feathers + ' / 3');
    }
    toggle('feather', R.switchKey, 'lit', !!s.grazeReady);
    const brushHint = device === 'touch' ? '左手滑动飞行，在战场画墨' : device === 'gamepad' ? '推右摇杆画墨，按住 RT 描圈' : '鼠标拖画或 C + 方向键';
    const guard = s.activeMoves?.moves.find(m => m.id === 'guard');
    const guardKey = device === 'touch' ? '点按' : device === 'gamepad' ? 'X' : 'E';
    const hint = s.activeMoves?.guardPending ? '护身 · 等待普通弹' :
      s.guardInRange ? guardKey + (s.guardRefund ? ' 护身 · 反弹返墨' : ' 护身 · 反弹身边敌弹') :
      guard && guard.cooldown > 0 ? '护身冷却 ' + (Math.ceil(guard.cooldown * 10) / 10).toFixed(1) + ' 秒' :
      s.inkReady ? brushHint : '擦弹、击破可回墨';
    setText('brushKey', s.casting ? '' : s.brushActive ? '松开落笔' : hint);
    toggle('brush', R.brushKey, 'refund', !!s.guardRefund);
    if (prev.ripostes !== s.ripostes) {
      prev.ripostes = s.ripostes;
      setText('riposte', s.ripostes ? `反击 ${fmt(s.ripostes)} 枚` : '');
    }
    // 当前武器与火力
    if (prev.weapon !== s.weapon) {
      const first = prev.weapon === undefined;
      prev.weapon = s.weapon;
      const w: Record<WeaponColor, string> = { red: '朱', blue: '青', purple: '雷' };
      R.wseal.textContent = w[s.weapon];
      R.wseal.className = `wseal w-${s.weapon}`;
      R.lat.className = `lat w-${s.weapon}`;
      R.weaponName.textContent = weaponNames[s.weapon];
      if (!first) motion.stamp(R.wseal);
    }
    if (prev.power !== s.power) {
      prev.power = s.power;
      R.lat.setAttribute('aria-label', `火力 ${s.power} 级`);
      const dots = R.lat.children;
      for (let i = 0; i < 8; i++) dots[i].classList.toggle('on', i < s.power);
    }
    if (prev.missile !== s.missile) {
      prev.missile = s.missile;
      R.mis.hidden = !s.missile;
      R.missiles.textContent = `${s.missile} / 4`;
    }
    setText('fps', settings.showFps && s.fps > 0 ? `${Math.round(s.fps)} FPS` : '');
    const partners = (s.companions ?? []).filter((p) => (p.active ?? 0) > 0);
    const partnerKey = partners.map((p) => `${p.name}:${Math.ceil(p.active!)}:${p.count ?? 0}`).join('|');
    if (prev.partners !== partnerKey) {
      prev.partners = partnerKey;
      R.partners.innerHTML = partners.map((p) => `<div class="partner effect-on" data-companion="${esc(p.kind ?? '')}">${esc(p.name)} · ${esc(p.role ?? '')} ${Math.ceil(p.active!)}秒${p.role === '挡弹' ? ` · ${p.count ?? 0}/6` : ''}</div>`).join('');
    }
    // 只在天赋本身变化时重建图标。某一枚触发，不能让其他仍在计时的图标再闪一次。
    const passives = s.passives ?? [];
    const fish = s.nine && passives.find(p=>p.gesture==='收笔');
    const cueFish = fish ? (fish.timer>0 ? '鲤 '+Math.ceil(fish.timer) : '鲤') : '';
    if (cueFish!==prev.cueFish) {
      if (cueFish) R.ink.dataset.koi=cueFish;
      else delete R.ink.dataset.koi;
      prev.cueFish=cueFish;
    }
    for (let i = 0; i < passives.length; i++) {
      const p = passives[i], active = p.gesture ? p.timer<=0 : p.timer>0;
      let slot = passiveSlots[i];
      if (slot?.id !== p.id) {
        const el = h('div', 'passive-status', `<span class="passive-icon" aria-label="${esc(p.name)}">${passiveIcon(p.id, p.icon)}</span>`);
        el.dataset.passive = p.id;
        if(p.gesture) {
          el.dataset.gesture=p.gesture;
          h('span','',esc(p.name),el);
          h('small','','',el);
        }
        if (slot) slot.el.replaceWith(el);
        else R.passiveDock.appendChild(el);
        slot = passiveSlots[i] = { id: p.id, el, triggers: 0, active: false };
      }
      if (p.gesture) {
        const met=!!((s.nine?.contact??0) & (p.gesture==='换色'?1:2));
        if (slot.el.classList.contains('connected')!==met) {
          slot.el.classList.toggle('connected', met);
          slot.el.firstElementChild!.setAttribute('aria-label',p.name + (met?'，已命中':''));
          if(met) motion.pulse(slot.el);
        }
        const label=slot.el.lastElementChild!;
        const text=active ? p.gesture : Math.ceil(p.timer)+' 秒';
        if (label.textContent!==text) label.textContent=text;
      }
      if (active && (!slot.active || slot.triggers !== p.triggers)) motion.pulse(slot.el);
      if (slot.active !== active) slot.el.classList.toggle('triggered', active);
      slot.active = active;
      slot.triggers = p.triggers;
    }
    while (passiveSlots.length > passives.length) passiveSlots.pop()!.el.remove();

    // 五项主动技能与翻滚充能（增量 DOM 更新，仅在状态变化时写入）
    const skills = s.skills ?? [];
    if (R.skillDock) {
      for (let i = 0; i < skills.length; i++) {
        const sk = skills[i];
        let node = skillNodes[i];
        if (!node) {
          const el = h('div', 'skill-chip', `<kbd>${esc(sk.key)}</kbd><b></b><small></small>`, R.skillDock);
          node = skillNodes[i] = {
            el, name: el.querySelector('b')!, state: el.querySelector('small')!,
            key: sk.key, ready: false, active: false, text: '',
          };
        }
        const isActive = sk.active > 0;
        const label = isActive ? `${Math.ceil(sk.active)}s` : sk.value ?? (sk.cooldown > 0 ? `${Math.ceil(sk.cooldown)}s` : '就绪');
        const cap = device === 'keyboard' ? sk.key : device === 'gamepad' && sk.next ? 'R3' : '';
        if (node.key !== cap) { node.key = cap; const kbd = node.el.firstElementChild as HTMLElement; kbd.textContent = cap; kbd.hidden = !cap; }
        if (node.name.textContent !== sk.name) node.name.textContent = sk.name;
        if (node.text !== label) { node.text = label; node.state.textContent = label; }
        if (node.ready !== sk.ready) { node.ready = sk.ready; node.el.classList.toggle('ready', sk.ready); }
        if (node.active !== isActive) { node.active = isActive; node.el.classList.toggle('active', isActive); }
        node.el.hidden = !sk.visible;
      }
    }

    // 出招表保留在暂停页，实战只提示本次结果。
    const active = s.activeMoves;
    const directDash = !!active && !active.quickId && device === 'keyboard' && !s.bombBlocked && !s.casting;
    const quick = active?.moves.find(m => m.id === (directDash ? 'dash' : active.quickId));
    if (device === 'touch') (touchMoves ??= bindTouchMoves(ik))?.(s, cue, quick, guard);
    const key = device === 'gamepad' ? 'X' : device === 'touch' ? '招' : directDash ? 'Q' : 'F';
    if (s.paperDecoy === 'active') {
      const shortcut = s.guardInRange ? guardKey : quick?.available && quick.id !== 'guard' ? key : '';
      setText('decoyLabel', device !== 'touch' && shortcut ? shortcut + ' 免墨' : compact ? '一招免墨' : '下一招免墨');
    }
    const wait = quick && quick.cooldown > 0 ? ` · ${Math.ceil(quick.cooldown)}秒` : '';
    setText('quick', quick ? `${key}　${quick.name}${wait}` : '');
    toggle('quickReady', R.quick, 'ready', !!quick && quick.available && !wait && s.ink >= quick.cost);
    if (prev.movesHidden !== !active) { prev.movesHidden = !active; movesDock.hidden = !active; }
    // 单键成功已有机旁题字和按键冷却。仅让未标在按键上的指令招及失败原因占用消息位。
    let feedback = active?.feedback ?? '';
    if (feedback && (device === 'touch' || !compact)) {
      const keyMove = device === 'touch' && guard && feedback.startsWith(guard.name) ? guard : quick;
      if (keyMove && feedback === keyMove.name + '！') feedback = '';
      if (keyMove && feedback.startsWith(keyMove.name + ' · 冷却')) feedback = keyMove.name + ' · 冷却中';
    }
    if (prev.moveFeedback !== feedback) {
      prev.moveFeedback = feedback; motion.clear(moveFeedbackEl);
      if (feedback) { moveFeedbackEl.textContent = feedback; moveFeedbackEl.classList.add('on'); motion.enter(moveFeedbackEl, 'sweep'); }
      else if (moveFeedbackEl.classList.contains('on')) motion.exit(moveFeedbackEl, () => { moveFeedbackEl.classList.remove('on'); moveFeedbackEl.textContent = ''; });
    }

    const comboOn = !!s.combo && !s.challenge;
    if (prev.combo !== s.combo || prev.comboOn !== comboOn) {
      prev.combo = s.combo; prev.comboOn = comboOn;
      if (comboOn) comboEl.textContent = `被动连携 · ${s.combo}`;
      motion.clear(comboEl);
      if (comboOn) { comboEl.classList.add('on'); motion.enter(comboEl, 'sweep'); }
      else if (comboEl.classList.contains('on')) motion.exit(comboEl, () => { comboEl.classList.remove('on'); comboEl.textContent = ''; });
    }

    challengeState = rescue ? null : s.challenge;
    renderChallenge();

    // Boss 血条 + 平滑 JS 延迟扣血白条状态机
    const b = s.boss;
    if (b) {
      if (!prev.boss) {
        prev.boss = true;
        bossTrail = Math.min(1, Math.max(0, b.hp));
        bossTrailHold = 0;
        bossEl.classList.add('on'); ik.classList.add('bs'); motion.clear(bossEl); motion.enter(bossEl);
      }
      if (prev.bname !== b.name) {
        setText('bname', b.name);
        const [name, form] = b.name.split(' · ');
        setText('bshort', form && name==='衡天' ? form : name);
      }
      // 血条已有入场动画。招式切换时立即亮出指令，短预警也能从第一帧读到。
      if (prev.btarget !== (b.hint ?? '')) setText('btarget', b.hint ?? '');
      if (prev.bph !== b.phasesLeft) { prev.bph = b.phasesLeft; R.bph.innerHTML = '<i></i>'.repeat(Math.max(1, Math.min(9, b.phasesLeft))); }
      const seconds = Math.ceil(b.timer ?? 0);
      const clock = seconds <= 0 ? '' : b.timerKind === 'offer' ? `夺印 ${seconds}秒` : `撑过 ${seconds}秒`;
      if (prev.btm !== clock) { setText('btm', clock); R.btm.hidden = !clock; }
      const hpVal = Math.min(1, Math.max(0, b.hp));
      if (hpVal > bossTrail + 0.01) {
        bossTrail = hpVal;
        bossTrailHold = 0;
      } else if (hpVal < bossTrail) {
        if (bossTrail - hpVal > 0.002 && bossTrailHold <= 0 && prev.bhpNum === bossTrail) bossTrailHold = 0.22;
        if (bossTrailHold > 0) bossTrailHold -= dt;
        else bossTrail = Math.max(hpVal, bossTrail - Math.max(0.18, (bossTrail - hpVal) * 3.8) * dt);
      }
      prev.bhpNum = hpVal;
      const hpStr = `scaleX(${hpVal.toFixed(3)})`;
      if (prev.bhp !== hpStr) { prev.bhp = hpStr; R.bhp.style.transform = hpStr; }
      const trStr = `scaleX(${bossTrail.toFixed(3)})`;
      if (prev.btr !== trStr) { prev.btr = trStr; R.btr.style.transform = trStr; }
    } else if (prev.boss) {
      setText('btm', ''); setText('btarget', '');
      R.bhp.style.transform = R.btr.style.transform = prev.bhp = prev.btr = 'scaleX(0)';
      prev.boss = false; motion.clear(bossEl); motion.exit(bossEl, () => bossEl.classList.remove('on')); ik.classList.remove('bs');
    }
  }

  function renderChallenge() {
    const c = challengeState;
    const challengeOn = !!c && hudVis;
    if (prev.challengeOn !== challengeOn) {
      prev.challengeOn = challengeOn; motion.clear(challengeEl);
      challengeEl.ariaHidden = String(!challengeOn);
      ik.classList.toggle('challenging', challengeOn);
      if (challengeOn) { challengeEl.classList.add('on'); motion.enter(challengeEl); }
      else if (challengeEl.classList.contains('on')) motion.exit(challengeEl, () => challengeEl.classList.remove('on'));
    }
    if (!c || !hudVis) return;
    const g = device === 'gamepad';
    const key = c.action === 'focus' ? (g ? 'LT' : '空格') : (g ? 'B（东）' : BOMB_KEY);
    const press = (pilotInput?.down(c.action) ? '松开再' : '') + (device === 'touch' ? '点' : '按');
    const action = press + (device === 'touch' ? '' : ` ${key} `) + (c.action === 'focus' ? '集中' : '反制');
    const note = c.action === 'bomb' ? '本次不耗泼墨' : '保持移动与射击';
    setText('qteTitle', c.title);
    setText('qteAction', action);
    setText('qteHint', c.hint);
    setText('qteNote', note);
    const remaining = Math.max(0, c.remaining);
    setText('qteText', (Math.ceil(remaining * 10) / 10).toFixed(1));
    const offset = (100 * (1 - Math.min(1, remaining / Math.max(0.01, c.duration)))).toFixed(2);
    if (prev.qteOffset !== offset) { prev.qteOffset = offset; R.qteRing.style.strokeDashoffset = offset; }
    toggle('qte', challengeEl, 'urgent', remaining < 0.8);
  }

  // ------------------------------------------------ 布局
  function layout(rect: Rect, viewport: { w: number; h: number }) {
    pr = rect; vp = viewport;
    u = rect.w / 900;
    const sideL = rect.x, sideR = viewport.w - rect.x - rect.w;
    const side = Math.min(sideL, sideR);
    const hu = Math.min(u * 1.3, (side - 24) / 300 * 0.95);
    compact = hu < 0.62 * u * 1.3 || side < 150;
    ik.style.setProperty('--u', u.toFixed(4));
    ik.style.setProperty('--hu', (compact ? u * 0.9 : hu).toFixed(4));
    const set = (e: HTMLElement, x: number, y: number, w: number, hh: number) => {
      e.style.left = x + 'px'; e.style.top = y + 'px'; e.style.width = w + 'px'; e.style.height = hh + 'px';
    };
    set(play, rect.x, rect.y, rect.w, rect.h);
    ik.classList.toggle('compact', compact);
    const wings = ik.classList.contains('touch-wings');
    const colWidth = wings && viewport.h <= 600 ? side - 36 : Math.min(282 * hu, side - 56);
    const colInset = (sideL - colWidth) / 2;
    ik.style.setProperty('--column-width', `${Math.max(0, colWidth)}px`);
    ik.style.setProperty('--column-gutter', `${colInset}px`);
    ik.style.setProperty('--speech-x', `${Math.max(2, rect.x - 2)}px`);
    // 扣掉金边后，上下各留出至少 50px，就能把状态和对白移出战场。
    const margin = Math.min(rect.y, viewport.h - rect.y - rect.h) - Math.max(18, 44 * u);
    const banded = compact && margin >= 50;
    const type = Math.min(22, rect.w / 25, margin / 5.35); // 25 字宽，至少 5.35 行高。
    const roomForBoss = banded && margin >= type * 8;
    ik.classList.toggle('banded', banded);
    ik.classList.toggle('boss-room', roomForBoss);
    const bossParent = banded ? hostL : play;
    if (bossEl.parentElement !== bossParent) bossParent.insertBefore(bossEl, banded ? null : challengeEl);
    ik.style.setProperty('--speech-y', `${banded ? viewport.h - margin + 24 : compact ? 92 : viewport.h * .52 + 70}px`);
    if (banded) {
      const inset = type * .85;
      ik.style.setProperty('--band-font', type + 'px');
      const width = Math.min(viewport.w, Math.max(rect.w, 420));
      const left = (viewport.w - width) / 2;
      set(dock, left + inset, viewport.h - margin, width - 2 * inset, margin);
      set(movesDock, left + width * .55, viewport.h - type * 1.65, width * .45 - inset, type * 1.65);
    } else if (compact) {
      const x = rect.x + 222 * u, width = rect.w - 444 * u;
      set(dock, x, rect.y + 6 * u, width, 174 * u);
      // 上方预留给得分，下方为首领血条。
      set(movesDock, rect.x + 16 * u, rect.y + 152 * u, 186 * u, 40 * u);
    } else {
      const dockHeight = wings ? (viewport.h <= 600 ? 144 : 294) : Math.min(294, viewport.h * .48 - 8);
      const bottom = wings ? 116 : 0;
      set(dock, colInset, wings ? viewport.h - bottom - dockHeight : viewport.h * .52, colWidth, dockHeight);
      const keyHeight = ik.classList.contains('manual-wing') ? 148 : bottom;
      set(movesDock, rect.x + rect.w + (sideR - colWidth) / 2, viewport.h - keyHeight - (wings ? 36 : 86), colWidth, wings ? 36 : 64);
    }
    if (compact) {
      const top = banded ? 0 : rect.y, height = banded ? margin : rect.h;
      set(hostL, rect.x, top, rect.w, height);
      set(hostR, rect.x, top, rect.w, height);
    } else {
      set(hostL, 0, 0, sideL, viewport.h);
      set(hostR, rect.x + rect.w, 0, sideR, viewport.h);
    }
    hostL.classList.toggle('c', compact);
    hostR.classList.toggle('c', compact);
    bossEl.classList.toggle('c2', compact);
    document.getElementById('ik-dm')?.setAttribute('scale', String(Math.max(3, 5.5 * u)));
    document.getElementById('ik-dms')?.setAttribute('scale', String(Math.max(2, 4 * u)));
  }

  // ------------------------------------------------ popup 对象池
  const POOL = 48;
  const pool: HTMLElement[] = [];
  let poolI = 0;
  const mergedPopups = new Map<string,HTMLElement>();
  function popup(x: number, y: number, text: string, kind: PopupKind, mergeKey?:string) {
    const current=mergeKey?mergedPopups.get(mergeKey):undefined;
    if(current&&current.style.display!=='none'){current.textContent=text;return;}
    if (!pool.length) for (let i = 0; i < POOL; i++) { pool.push(h('div', 'pop', '', fx)); }
    const i = poolI; poolI = (poolI + 1) % POOL;
    const e = pool[i];
    for(const [key,value] of mergedPopups)if(value===e)mergedPopups.delete(key);
    if(mergeKey)mergedPopups.set(mergeKey,e);
    motion.clear(e);
    e.className = 'pop ' + kind;
    e.textContent = text;
    e.style.display = 'block';
    e.style.left = Math.min(92, Math.max(8, x / 9)) + '%';
    e.style.top = Math.min(96, Math.max(3, y / 12)) + '%';
    motion.popup(e, kind, () => { e.style.display = 'none';if(mergeKey&&mergedPopups.get(mergeKey)===e)mergedPopups.delete(mergeKey); });
  }

  // ------------------------------------------------ 演出
  function clearLayer(layer: HTMLElement) {
    motion.clear(layer); layer.replaceChildren();
  }
  function dismiss(layer: HTMLElement, seconds: number, style: 'panel' | 'sweep' | 'float' = 'panel') {
    const d = layer.firstElementChild!;
    motion.life(d, seconds, style, () => motion.remove(d));
  }
  function stageCard(stage: number, title: string, subtitle: string, duration = 4.2) {
    clearLayer(cardL); clearLayer(warnL);
    let no = `第${CN[stage] ?? stage}幕`;
    const m = title.split(/\s*[·・]\s*/);
    if (m.length === 2) { no = m[0]; title = m[1]; }
    const d = h('div', 'card', `<i class="ink-brush" aria-hidden="true"></i><span class="chapter-seal">${esc(CN[stage] ?? String(stage))}</span><div class="chapter-copy"><div class="c-no">${esc(no)}</div><div class="c-t">${esc(title)}</div><div class="c-s">${esc(subtitle)}</div></div>`, cardL);
    motion.brush(d.querySelector('.ink-brush')!);
    motion.letters(d.querySelector('.c-t')!, title);
    motion.stamp(d.querySelector('.chapter-seal')!);
    dismiss(cardL, Math.max(2, duration));
  }
  function warning(name: string, sub: string) {
    clearLayer(warnL);
    // 章节与 Boss 登场共用边签位，后来的事件优先。
    clearLayer(cardL);
    const d = h('div', 'warn', `<i class="ink-brush" aria-hidden="true"></i><span class="warning-seal">警</span><div class="warning-copy"><div class="w-en">强敌接近</div><div class="w-name">${esc(name)}</div><div class="w-sub">${esc(sub)}</div></div>`, warnL);
    motion.brush(d.querySelector('.ink-brush')!);
    motion.stamp(d.querySelector('.warning-seal')!);
    motion.letters(d.querySelector('.w-name')!, name);
    dismiss(warnL, 2.4, 'sweep');
  }
  /** 喊话横幅：一笔墨刷过战场，喊到哪个词，哪个词就整个砸上来。只占上半场一条，不停战斗。 */
  let shouted: HTMLElement[] = [];
  function shout(speaker: string, beats: readonly { text: string; at: number }[], duration = 1.8) {
    clearLayer(shoutL);
    const d = h('div', 'shout', `<i class="ink-brush" aria-hidden="true"></i><span class="shout-who">${esc(speaker)}</span><b class="shout-text">${beats.map(b => `<span class="motion-glyph">${esc(b.text)}</span>`).join('')}</b>`, shoutL);
    motion.brush(d.querySelector('.ink-brush')!);
    shouted = [...d.querySelectorAll<HTMLElement>('.motion-glyph')];
    beats.forEach(({ at }, i) => { if (at < Infinity) motion.slam(shouted[i], at); else shouted[i].style.opacity = '0'; });
    dismiss(shoutL, duration, 'float');
  }
  function shoutBeat(n: number) {
    const el = shouted[n];
    if (!el) return;
    el.style.opacity = '';
    motion.slam(el);
  }
  function notice(text: string, duration = 2.5) {
    const old = noticeL.querySelector('.battle-notice'); if (old) motion.remove(old);
    const d = h('div', 'battle-notice', esc(text), noticeL);
    motion.life(d, Math.max(1, duration), 'float', () => motion.remove(d));
    return d;
  }
  let capTimer = 0;
  let typeTimer = 0;
  /** 立绘没到之前不拿别的顶：换表情时留着这个人原来那张，头一回露面就空着，到了再淡入。没有立绘的人只显示名字。 */
  function showFace(d: HTMLElement, url: string | undefined, alt: string) {
    let face = d.querySelector<HTMLElement>('.portrait');
    if (!url) { face?.remove(); return; }
    face ??= h('div', 'portrait', '', d);
    if (face.dataset.face === url) return;
    face.dataset.face = url;
    const holder = face, img = new Image();
    img.alt = alt; img.decoding = 'sync'; img.src = url;
    const enter = () => {
      if (holder.dataset.face !== url) return;
      for (const old of holder.querySelectorAll('img')) motion.exit(old, () => old.remove());
      holder.appendChild(img); motion.enter(img, 'sweep');
    };
    if (img.complete && img.naturalWidth) enter();
    else img.decode().then(enter, () => { /* 缺图就只留名字 */ });
  }
  function say(actor: string | DialogueActor, expression: string, text: string, duration = 4) {
    clearTimeout(capTimer); clearInterval(typeTimer);
    const a = typeof actor === 'string' ? { name: actor } : actor;
    const path = a.expressions?.[expression] ?? a.portrait ?? facePath(a.name, expression);
    const signal = h('i', 'speech-signal', '', ik); motion.life(signal, .9, 'float', () => motion.remove(signal));
    let d = capL.querySelector<HTMLElement>('.communication');
    const sameActor = d?.dataset.actor === a.name;
    if (!sameActor) { clearLayer(capL); d = h('div', 'communication', '', capL); }
    motion.clear(d!);
    d!.dataset.actor = a.name; d!.dataset.expression = expression;
    showFace(d!, path && publicURL(path), `${a.name} · ${expression}`);
    let copy = d!.querySelector<HTMLElement>('.communication-copy');
    if (!copy) copy = h('div', 'communication-copy', '', d!);
    copy.innerHTML = `<div class="speaker"><b>${esc(a.name || '通讯')}</b><span>${esc(expression)}</span></div>`;
    if (!sameActor) motion.enter(d!);
    else motion.enter(copy, 'float');
    const tx = h('div', 'dialogue-text', '', copy);
    // 句读连前字、左引号与左括号连后字；换行和分页共用不可拆分的文字组。
    const closing = '、。，．！？：；％%…‥”’」』）》〉】〕］）)]}»';
    const opening = '“‘「『（([{《〈【〔［«';
    const units: string[] = [];
    for (const ch of Array.from(text)) {
      const last = units.at(-1);
      if (last && (closing.includes(ch) || opening.includes(Array.from(last).at(-1)!))) units[units.length - 1] += ch;
      else units.push(ch);
    }
    // 每页最多 24 字；边界上的文字组整体移到下一页，打完后至少留 2 秒阅读。
    const pages: string[][] = [];
    let count = 0;
    for (const unit of units) {
      const size = Array.from(unit).length;
      if (!pages.length || count + size > 24) { pages.push([]); count = 0; }
      pages[pages.length - 1].push(unit); count += size;
    }
    if (!pages.length) pages.push([]);
    const hold = Math.max(2, duration);
    let page = 0;
    const showPage = () => {
      motion.clear(tx); tx.textContent = '';
      const line = pages[page]; let i = 0;
      const reduced = motion.reduced;
      const finish = () => {
        clearInterval(typeTimer);
        capTimer = window.setTimeout(() => {
          if (++page < pages.length) showPage();
          else motion.exit(d!, () => motion.remove(d!));
        }, hold * 1000);
      };
      if (reduced || !line.length) { tx.textContent = line.join(''); finish(); }
      else {
        // 先排好整页，逐字显隐；打字过程中也保持标点与相邻字同一行。
        const glyphs = line.flatMap(unit => {
          const group = h('span', 'dialogue-unit', '', tx);
          return Array.from(unit).map(ch => {
            const glyph = h('span', 'motion-glyph', esc(ch), group);
            glyph.style.visibility = 'hidden'; return glyph;
          });
        });
        typeTimer = window.setInterval(() => {
          const glyph = glyphs[i++]; glyph.style.visibility = 'visible'; motion.glyph(glyph);
          if (i === glyphs.length) finish();
        }, MOTION.stagger);
      }
    };
    showPage();
  }
  function caption(speaker: string, text: string, duration: number) {
    if (!speaker || ['晓山', '灯河', '云垣'].includes(speaker)) { notice(text, duration); return; }
    const name = speaker === '朱雀' ? '小满' : speaker === '曜雀' ? '赤燕' : speaker;
    say(name, '平静', text, duration);
  }

  // ------------------------------------------------ 菜单与画面
  let cur: ScreenName | 'howto' | 'journey' = 'none';
  let base: ScreenName = 'none'; // settings / howto 的返回目标
  let rows: Row[] = [];
  let idx = 0;
  let horizontal = false;
  let onBack: (() => void) | null = null;
  let onConfirm: (() => void) | null = null;
  let lockUntil = 0;
  let awaitRelease = false;
  // 射击键不在内：开了自动射击它一直算按着，Z 和 A 键另有「确认」可查。
  const FLIGHT_KEYS: Action[] = ['up', 'down', 'left', 'right', 'bomb', 'brush', 'focus', 'weapon', 'move', 'guard', 'roll',
    'skill1', 'skill2', 'skill3', 'skill4', 'skill5', 'skill', 'confirm', 'back'];
  let opened = false;
  let timers: number[] = [];
  let raf = 0;
  let journal: ReturnType<typeof combatLogPanel> | undefined;
  let playImpact: ReturnType<typeof impactMap> | undefined;
  let cdMax = 0;
  const holdT: Record<string, number> = {};

  function later(fn: () => void, ms: number) { timers.push(window.setTimeout(fn, ms)); }
  function clearScreen() {
    if (scr.childElementCount && scr.classList.contains('on')) {
      const leaving = scr.cloneNode(true) as HTMLElement;
      leaving.style.pointerEvents = 'none'; leaving.setAttribute('aria-hidden', 'true');
      leaving.querySelectorAll('[id]').forEach(el => el.removeAttribute('id'));
      scr.after(leaving);
      motion.exit(leaving, () => motion.remove(leaving));
    }
    timers.forEach(clearTimeout); timers = [];
    cancelAnimationFrame(raf);
    journal = undefined;
    playImpact = undefined;
    motion.clear(scr);
    scr.textContent = '';
    scr.className = 'scr';
    if (scr.parentElement !== play) play.append(scr);
    rows = []; idx = 0; onBack = onConfirm = null; hint = null; horizontal = false;
    for (const key in holdT) delete holdT[key];
  }
  function focus(i: number, snd: boolean) {
    if (!rows.length) return;
    if (i === idx && rows[i].el.classList.contains('on')) return;
    rows[idx]?.el.classList.remove('on');
    idx = i;
    rows[i].el.classList.add('on');
    rows[i].el.scrollIntoView({ block: 'nearest' });
    if (snd) ev.onMenuSound('move');
  }
  function setMenu(rs: Row[], horiz = false) {
    rows = rs; horizontal = horiz;
    rs.forEach((r, i) => {
      // 面板入场时，静止的指针也会触发 pointerenter，覆盖键盘和手柄的默认选项。
      r.el.addEventListener('pointermove', () => focus(i, true));
      r.el.addEventListener('click', () => {
        if (cur === 'growth' && performance.now() < lockUntil) return;
        focus(i, false); activate();
      });
    });
    idx = 0; rs[0]?.el.classList.add('on');
  }
  function activate() {
    const r = rows[idx];
    if (r?.activate && !r.disabled) { ev.onMenuSound('ok'); r.activate(); }
  }
  function item(label: string, act?: () => void, sub = ''): Row {
    const el = h('div', 'mi', `<i class="mk"></i><span class="ml">${esc(label)}</span>${sub ? `<span class="ms">${esc(sub)}</span>` : ''}`);
    return { el, activate: act };
  }
  function setHint(kind: 'menu' | 'menuH' | 'confirm' | 'back' | 'skip', extra = '') {
    if (!hint) hint = h('div', 'hint', '', scr);
    hint.dataset.kind = kind + extra;
    renderHint();
  }
  function renderHint() {
    if (journal) { journal.device(device); return; }
    for (const input of scr.querySelectorAll('.mantra-input')) input.textContent = spellControls(device);
    const panel = scr.querySelector<HTMLElement>('.control-panel');
    if (panel) {
      renderControlPanel(panel);
      if (device === 'touch' && !panel.classList.contains('inventory-active')) return;
    }
    if (!hint) return;
    const g = device === 'gamepad';
    const k = hint.dataset.kind!;
    if (scr.querySelector('.inventory-active')) {
      hint.textContent = device === 'touch' ? '上下滑动翻阅　点「收起」返回' :
        g ? '十字键翻阅　B 收起' : '↑↓ 或滚轮翻阅　X / Esc 收起';
      return;
    }
    if (k === 'talent' || k === 'shop') {
      if (device === 'touch') {
        hint.textContent = k === 'shop' ? '点选补给购买，或保留券继续' : '点选一式，立即生效';
        return;
      }
      hint.innerHTML = '<b>← →</b> 选择　' + (g ? '<b>A</b> 确认' : '<b>Z / Enter</b> 确认') +
        (k === 'shop' ? (g ? '　<b>B</b> 保留券' : '　<b>X / Esc</b> 保留券') : '');
      return;
    }
    if (k === 'loss') {
      const back = cur === 'continue' ? '结算' : screenData.leaveLabel ?? '返回标题';
      hint.textContent = device === 'touch' ? '' : (rows.length > 1 ? '← → 选择　' : '') +
        (g ? 'A 确认　B ' : 'Z / Enter 确认　Esc ') + back;
      return;
    }
    if (k === 'ending') {
      hint.textContent = g ? '← → 选择　A 确认　B 返回标题' : '← → 选择　Z / Enter 确认　Esc 返回标题';
      return;
    }
    const move = '<b>↑↓</b> 选择';
    const ok = g ? '<b>A（南）</b> 确认' : '<b>Z / Enter</b> 确认';
    const bk = g ? '<b>B（东）</b> 返回' : '<b>X / Esc</b> 返回';
    hint.innerHTML = k.startsWith('menu') ? `${move}　${ok}${k === 'menuB' ? '　' + bk : ''}` : k === 'skip' ? ok : ok;
    if (k === 'menuX') hint.innerHTML = `<b>↑↓</b> 选择　<b>←→</b> 调整　${ok}　${bk}`;
    if (k === 'menuS') hint.innerHTML = `<b>↑↓</b> 选择　<b>←→</b> 调整　${bk}`;
    if (k === 'menuP') hint.innerHTML = device === 'touch' ? '点箭头选段　左下滑动飞行　战场拖画落墨' :
      `<b>↑↓</b> 选择　<b>←→</b> 选段　${ok}`;
    if (k === 'menuT') hint.innerHTML = device === 'touch' ? '左下滑动飞行　战场拖画落墨' : `<b>↑↓</b> 选择　<b>←→</b> 难度　${ok}`;
    const pk = scr.querySelector('.pkeys');
    if (pk) pk.innerHTML = keyRows(g);
    if (k === 'menuH') hint.innerHTML = `<b>←→</b> 选择　${ok}`;
  }

  function screen(name: ScreenName, data?: ScreenData) {
    if (data?.settings) settings = { ...data.settings };
    if (data?.difficulty) curDiff = data.difficulty;
    if (name === cur && name !== 'none' && name !== 'growth') { updateScreen(name, data); return; }
    // 同一帧内可以退回标题后立即开局。退出战斗时同步清掉旧演出，避免误删下一关的开场对白。
    if (name === 'reply' || name === 'title' || name === 'race' || name === 'nine' || name === 'results' || name === 'gameover' || name === 'ending') {
      setHudVisible(false);
      clearTimeout(capTimer);
      clearInterval(typeTimer);
      clearLayer(capL);
      clearLayer(cardL);
      clearLayer(warnL); clearLayer(shoutL);
      ik.querySelectorAll('.speech-signal,.battle-notice').forEach(el => motion.remove(el));
      motion.clear(fx);
      mergedPopups.clear();
      for (const el of pool) el.style.display = 'none';
    }
    ik.classList.toggle('presentation-hidden', name !== 'none');
    const from = cur;
    if (name === 'settings' && (from === 'title' || from === 'pause')) base = from;
    else if (name === 'settings') base = 'none';
    show(name, data);
    cur = name;
    // 换屏后短暂不收键，免得上一屏的确认带过来。刚打开网页时没有上一屏。
    // 选招和行商页会在激战中弹出，多等一会儿，还要等战斗时按着的键全部松开。
    lockUntil = opened ? performance.now() + (name === 'growth' ? 500 : 220) : 0;
    awaitRelease = name === 'growth';
    opened = true;
  }

  function show(name: ScreenName | 'howto', data?: ScreenData, noAnim = false) {
    clearScreen();
    if (data) screenData = data;
    else if (name === 'title') screenData = {};
    cur = name;
    if (name === 'none') return;
    scr.classList.add('on');
    switch (name) {
      case 'title': mastered.clear(); buildTitle(); ev.onBrowse?.('title'); break;
      case 'test': buildTest(); break;
      case 'reply': buildReplies(data?.reply); break;
      case 'nine': {
        ik.append(scr);
        if (!data?.nine) ev.onBrowse?.('nine');
        const difficulty = data?.difficulty ?? curDiff;
        function arrange(seed?:number) {
          scr.classList.remove('study-open');
          scr.scrollTop = 0;
          const panel = ninePanel(scr, difficulty, data?.nine, seed);
          for (const el of [panel.enter, panel.change, panel.back, panel.book]) bindMenuTap(el);
          onBack = data?.nine ? () => ev.onQuitToTitle() : () => show('title', screenData, true);
          const open = () => {
            const study = nineStudy(scr, difficulty, panel.seed, panel.study, motion.reduced);
            for (const el of [...study.cells, study.enter, study.change, study.back]) bindMenuTap(el);
            onBack = () => arrange(panel.seed);
            const grid = study.cells.map((el, i) => ({
              el, preview: () => study.select(i), activate: () => { study.select(i); focus(9, false); },
            }));
            setMenu([...grid, { el:study.enter, activate:() => ev.onNineStart?.(study.seed) },
              {el:study.change, activate:study.shuffle}, {el:study.back, activate:onBack}]);
            focus(study.initial, false);
          };
          setMenu([
            { el:panel.enter, activate:() => ev.onNineStart?.(panel.seed) },
            { el:panel.change, activate:() => {
              panel.shuffle();
              if (data?.nine) ev.onNineStart?.(panel.seed);
              else focus(0,false);
            }},
            { el:panel.back, activate:onBack },
            { el:panel.book, activate:open },
          ],true);
          if(seed!==undefined) focus(3,false);
        }
        arrange();
        break;
      }
      case 'race': {
        ik.append(scr);
        if (!data?.race) ev.onBrowse?.('race');
        const [enter, back] = racePanel(scr, data?.difficulty ?? curDiff, data?.race);
        onBack = data?.race ? () => ev.onQuitToTitle() : () => show('title', screenData, true);
        setMenu([{el:enter,activate:() => ev.onRaceStart?.()}, {el:back,activate:onBack}], true);
        break;
      }
      case 'pause': buildPause(); break;
      case 'growth': buildGrowth(); break;
      case 'settings': buildSettings(); break;
      case 'howto': buildHowto(); break;
      case 'continue': buildContinue(data); break;
      case 'gameover': buildGameover(data); break;
      case 'results': buildResults(data); break;
      case 'ending': buildEnding(data); break;
    }
    if (!noAnim) {
      scr.querySelectorAll<HTMLElement>('.panel,.big,.ld,.sub1,.hint').forEach(el => motion.enter(el));
      const lettering = scr.querySelector('.ttl .ch'); if (lettering) motion.brush(lettering);
      const titleSeal = scr.querySelector('.tseal'); if (titleSeal) motion.stamp(titleSeal);
      scr.querySelectorAll<HTMLElement>('.tsub,.title-menu').forEach((el, i) => motion.enter(el, 'panel', 220 + i * 80));
    }
  }
  function updateScreen(name: ScreenName, data?: ScreenData) {
    if (name === 'continue' && data?.countdown !== undefined) setCount(data.countdown);
  }

  // --- 标题
  // 整行确认进入选中的波次或阶段，两侧箭头只切换，不触发开局。
  const stepper = (row: Row, n: number, initial: number, paint: (i: number, changed: boolean) => string) => {
    let index = initial;
    const value = row.el.querySelector<HTMLElement>('.ms')!;
    const change = (d: number) => {
      index = (index + d + n) % n;
      value.textContent = paint(index, d !== 0);
      if (d) ev.onMenuSound('move');
    };
    for (const d of [-1, 1]) {
      const arrow = h('button', 'practice-step', d < 0 ? '‹' : '›');
      arrow.setAttribute('aria-label', d < 0 ? '上一项' : '下一项');
      arrow.onclick = e => { e.stopPropagation(); focus(rows.indexOf(row), false); change(d); };
      if (d < 0) value.before(arrow); else value.after(arrow);
    }
    row.adjust = change;
    change(0);
  };

  let dragonStage = 0;
  function buildTitle() {
    ik.append(scr);
    scr.classList.add('ttl-bg');
    const w = h('div', 'ttlwrap', '', scr);
    if (paperEdition) w.classList.add('dragon-title');
    w.innerHTML = `${titleArt(paperEdition)}<div class="title-brand">
      <h1 class="ttl"><img class="ch" src="${publicURL('art/opening/inksky.webp')}" alt="墨空" fetchpriority="high" draggable="false"></h1>
      <div class="tseal" aria-hidden="true"><div class="inkseal"><span>朱</span><span>雀</span></div></div>
      <div class="tsub">${paperEdition ? '纸龙破卷' : '一笔封天'}</div>
    </div>`;
    const menu = h('div', 'menu title-menu', '', w);

    const dEl = h('div', 'mi st', '<i class="mk"></i><span class="ml">难 度</span><span class="tg"></span>');
    const dTg = dEl.querySelector('.tg') as HTMLElement;
    let checkpoint: Journey | undefined;
    const start = item('开 始', () => checkpoint ? buildJourney(checkpoint) : ev.onStart());
    const stamp = h('span', 'resume-stamp', '', start.el);
    const best = h('span', 'local-best', '');
    const subtitle = w.querySelector<HTMLElement>('.tsub')!;
    const motto = h('span', 'motto', subtitle.textContent!);
    subtitle.replaceChildren(motto);
    const dPaint = () => {
      dTg.textContent = DIFFS[curDiff].name;
      dTg.dataset.d = curDiff;
      checkpoint = screenData.unranked ? undefined : readJourney(curDiff);
      start.el.querySelector('.ml')!.textContent = checkpoint ? '继 续' : '开 始';
      stamp.textContent = !checkpoint ? '' : checkpoint.next === 3 ? '尾声' : '第' + CN[checkpoint.next + 1] + '幕';
      if (paperEdition) return;
      const score = loadHiScore(curDiff);
      best.textContent = score > 0 ? '最高　' + fmt(score) : '';
      subtitle.classList.toggle('with-record', score > 0);
      subtitle.dataset.record = best.textContent;
    };
    dPaint();
    const dStep = (d: number) => {
      const i = DIFF_ORDER.indexOf(curDiff) + d;
      if (i < 0 || i >= DIFF_ORDER.length) return false;
      curDiff = DIFF_ORDER[i]; dPaint(); ev.onDifficultyChange(curDiff);
      return true;
    };
    start.adjust = d => { if (dStep(d)) ev.onMenuSound('move'); };
    const rs: Row[] = [];
    if (paperEdition) {
      const duel = () => ev.onTestStart?.({
        ...defaultTestOptions(), checkpoint: 'SERPENT', bossPhase: dragonStage + 1,
        power: 5, missile: 2, brushPower: 2, bombLevel: 3,
      });
      const enter = item('迎战纸龙', duel);
      const stage = item('选 段', duel, PAPER_PHASES[dragonStage]);
      stage.el.classList.add('duel-stage');
      stepper(stage, PAPER_PHASES.length, dragonStage, i => {
        dragonStage = i;
        return PAPER_PHASES[i];
      });
      enter.adjust = stage.adjust;
      rs.push(enter, stage);
    } else {
      if (direct) rs.push(item('直达 ' + direct.name, () => direct.flags ? ev.onFlagsStart?.() : ev.onTestStart?.(direct.options())));
      rs.push(start);
    }
    rs.push(
      { el: dEl, activate: () => { if (!dStep(1)) { curDiff = DIFF_ORDER[0]; dPaint(); ev.onDifficultyChange(curDiff); } }, adjust: start.adjust },
      item('设 置', () => { base = 'title'; baseData = screenData; show('settings'); cur = 'settings'; lockUntil = performance.now() + 150; }),
      item('操作说明', () => { base = 'title'; baseData = screenData; show('howto'); cur = 'howto'; lockUntil = performance.now() + 150; }),
      item('演 武', () => show('test')),
    );
    if (paperEdition) {
      rs.push(item('完整游戏', () => { paperEdition = false; show('title', screenData, true); }));
    } else {
      rs.push(item('九阵试锋', () => show('nine')), item('百灯竞渡', () => show('race')));
    }
    rs.forEach(r => {
      r.el.setAttribute('role', 'button');
      menu.appendChild(r.el);
    });
    start.el.appendChild(best);
    setMenu(rs);
    setHint('menu', paperEdition ? 'P' : 'T');
  }

  function buildJourney(checkpoint: Journey) {
    clearScreen();
    cur = 'journey';
    ik.append(scr);
    scr.classList.add('on');
    const [resume, fresh, back] = journeyPanel(scr, curDiff, checkpoint);
    onBack = () => show('title', screenData, true);
    setMenu([{el:resume,activate:() => ev.onStart(checkpoint)}, {el:fresh,activate:() => ev.onStart()},
      {el:back,activate:onBack}], true);
    motion.enter(scr.querySelector('.journey-sheet')!);
  }

  // 三幕中的实际遭遇可直接开练，行装只在本页的演武中保留。
  const mastered = new Set<ReplyId>();
  function buildReplies(result?: ReplyResult) {
    if (result?.passed) mastered.add(result.id);
    ik.append(scr);
    scr.classList.add('practice-screen');
    scr.scrollTop=0;
    const panel=h('section','practice-panel reply-book','',scr);
    const count=mastered.size;
    const ids=Object.keys(REPLIES) as ReplyId[];
    h('header','','<h1>接弹四式</h1><p>'+DIFFS[curDiff].name+' · 主炮暂歇</p><b>'+
      (count===ids.length ? '四式全成' : '本轮 '+count+' / '+ids.length)+'</b>',panel);
    const note=result ? REPLIES[result.id].name+'　'+result.note : '挑一式试试。画墨拦弹，或从金星身边擦过。';
    const line=h('p','reply-note',esc(note),panel);
    line.setAttribute('role','status');
    if (result) line.classList.add(result.passed ? 'passed' : 'missed');
    const list=h('div','reply-list','',panel);
    const rs: Row[]=ids.map((id,i)=>{
      const lesson=REPLIES[id];
      const el=h('div','reply-card',replyGuide(id)+
        '<h2><i>'+CN[i+1]+'</i>'+lesson.name+(mastered.has(id)?'<em>成</em>':'')+'</h2><p>'+lesson.aim+'</p>',list);
      el.dataset.reply=id;
      bindMenuTap(el);
      el.setAttribute('role','button');
      return {el,activate:()=>ev.onTestStart?.({...defaultTestOptions(),chapter:lesson.chapter,checkpoint:lesson.checkpoint,reply:id})};
    });
    onBack=()=>{
      show('test',{...screenData,reply:undefined},true);
      const back=rows.findIndex(row=>row.el.dataset.practice==='replies');
      if (back>=0) focus(back,false);
    };
    const back=item('返回演武',onBack);
    back.el.dataset.practice='reply-back';
    bindMenuTap(back.el);
    back.el.setAttribute('role','button');
    const footer=h('div','practice-actions','',panel);
    footer.append(back.el);
    hint=h('div','hint','',footer);
    setHint('menu','B');
    setMenu([...rs,back],true);
    const next=result && !result.passed ? result.id : ids.find(id=>!mastered.has(id));
    focus(next ? ids.indexOf(next) : ids.length,false);
  }

  let practice = defaultTestOptions();
  const weaponNames = { red: '火羽', blue: '光束', purple: '雷弧' };
  function buildTest(page: 'route' | 'gear' | 'talents' = 'route', draft?: typeof practice) {
    const testOptions = draft ?? practice;
    scr.scrollTop = 0;
    ik.append(scr);
    motion.clear(scr);
    scr.replaceChildren();
    scr.classList.add('practice-screen');
    const chapter = testOptions.chapter;
    const panel = h('section', 'practice-panel ' + page, '', scr);
    const title = page === 'route' ? '演武' : page === 'gear' ? draft ? '换装重试' : '演武准备' : '招式';
    const intro = page === 'route' ? '暂停可重试，演武不计入最高分。'
      : page === 'gear' ? draft ? '确认后从本段开头再战。' : '只在演武中生效。' : '演武可同时练二选一的招式。进阶需搭配基础招式。';
    h('header', '', '<h1>' + title + '</h1><p>' + intro + '</p>', panel);
    const main = h('div', 'practice-content', '', panel);
    const rs: Row[] = [];
    const add = (parent: HTMLElement, key: string, row: Row) => {
      row.el.dataset.practice = key;
      row.el.setAttribute('role', 'button');
      parent.append(row.el);
      rs.push(row);
      return row;
    };
    const toggle = (parent: HTMLElement, key: string, label: string, get: () => boolean, set: (v: boolean) => void) => {
      const row = add(parent, key, item(label, undefined, '关'));
      const paint = () => {
        row.el.setAttribute('aria-pressed', String(get()));
        row.el.querySelector('.ms')!.textContent = get() ? '开' : '关';
      };
      row.adjust = d => { set(d > 0); paint(); };
      row.activate = () => row.adjust!(get() ? -1 : 1);
      paint();
      return row;
    };
    const back = () => {
      if (!draft) { buildTest(); return; }
      show('pause', screenData, true);
      focus(rows.findIndex(row => row.el.dataset.action === 'edit-practice'), false);
      lockUntil = performance.now() + 150;
    };
    let initialFocus = 0;
    if (page === 'route') {
      const scenes = h('div', 'practice-scenes', '', main);
      const select = (n: number) => {
        testOptions.chapter = n;
        testOptions.checkpoint = 'start';
        testOptions.bossPhase = 1;
        buildTest();
      };
      for (const [i, name] of ['晓山返笔', '灯河还名', '云垣断律'].entries()) {
        const row = add(scenes, 'stage-' + (i + 1), item(name, () => select(i + 1), '第' + CN[i + 1] + '幕'));
        row.el.setAttribute('aria-pressed', String(i + 1 === Math.min(3, chapter)));
        row.adjust = d => select((i + d + 3) % 3 + 1);
      }
      const list = h('div', 'practice-list', '', main);
      initialFocus = rs.length;
      const selectPoint = (checkpoint: string, phase = 1) => {
        testOptions.checkpoint = checkpoint;
        testOptions.bossPhase = phase;
      };
      const start = (checkpoint: string, phase = 1) => {
        selectPoint(checkpoint, phase);
        ev.onTestStart?.({ ...testOptions });
      };
      const points = TEST_CHECKPOINTS[chapter];
      if (chapter !== 4) {
        h('h2', '', ['护桥', '救舟', '引雷'][chapter - 1], list);
        for (const m of PRACTICE_MISSIONS[chapter - 1]) {
          const row = add(list, m.id, item(m.title, () => start(m.id), m.hint));
          if (testOptions.checkpoint === m.id) initialFocus = rs.indexOf(row);
          row.adjust = d => select((chapter - 1 + d + 3) % 3 + 1);
        }
      }
      h('h2', '', chapter === 4 ? '鲲鹏终战' : '首领', list);
      for (const p of points.filter(p => p.phases)) {
        let phase = testOptions.checkpoint === p.id ? testOptions.bossPhase : 1;
        const row = add(list, p.id, item(p.label.split(' · ')[0], () => start(p.id, phase), '阶段'));
        if (testOptions.checkpoint === p.id) initialFocus = rs.indexOf(row);
        stepper(row, p.phases!, phase - 1, (i, changed) => {
          phase = i + 1;
          if (changed) selectPoint(p.id, phase);
          if (p.id === 'SERPENT') row.el.querySelector('.ml')!.textContent = '纸龙 · ' + PAPER_PHASES[i];
          return phase + ' / ' + p.phases + ' 阶段';
        });
      }
      if (chapter === 3) add(list, 'final', item('鲲鹏终战', () => select(4), '跳过幕间对白'));
      if (chapter !== 4) {
        h('h2', '', '全幕', list);
        const waves = points.filter(p => !p.alias && /^[WE]\d+$/.test(p.id));
        let wave = waves[0];
        const row = add(list, 'wave', item('自选波次', () => start(wave.id), '波次'));
        const index = waves.findIndex(p => p.id === testOptions.checkpoint);
        if (index >= 0 && !PRACTICE_MISSIONS[chapter - 1].some(m => m.id === testOptions.checkpoint)) initialFocus = rs.indexOf(row);
        stepper(row, waves.length, Math.max(0, index), (i, changed) => {
          wave = waves[i];
          if (changed) selectPoint(wave.id);
          row.el.dataset.checkpoint = wave.id;
          row.el.querySelector('.ml')!.textContent = practiceWaveName(chapter, i);
          return (i + 1) + ' / ' + waves.length + ' 波';
        });
        add(list, 'start', item('从头练起', () => start('start'), '本幕开场'));
      }
      const footer = h('div', 'practice-actions', '', panel);
      add(footer, 'gear', item('演武准备', () => buildTest('gear'),
        weaponNames[testOptions.weapon] + ' ' + testOptions.power + ' · 追踪矢 ' + testOptions.missile +
        ' · 笔 ' + testOptions.brushPower + ' · 泼 ' + testOptions.bombLevel));
      add(footer, 'flags', item('试旗', () => ev.onFlagsStart?.()));
      add(footer,'replies',item('接弹四式',()=>show('reply',screenData)));
      onBack = chapter === 4 ? () => select(3) : () => show('title', screenData, true);
      add(footer, 'back', item(chapter === 4 ? '返回第三幕' : '返回标题', onBack));
    } else if (page === 'gear') {
      const levels = h('div', 'practice-list levels', '<h2>行装</h2>', main);
      const pattern = h('section', 'firing-preview', '', main);
      pattern.setAttribute('aria-label', '集中前后射路示意');
      const book = h('section', 'mantra-book', '', main);
      const paintShots = () => { pattern.innerHTML = firingPreview(testOptions, motion.reduced); };
      const weapon = add(levels, 'weapon', item('主炮', undefined, '颜色'));
      stepper(weapon, WEAPON_CYCLE.length, WEAPON_CYCLE.indexOf(testOptions.weapon), (i, changed) => {
        testOptions.weapon = WEAPON_CYCLE[i];
        if (changed) paintShots();
        return weaponNames[testOptions.weapon];
      });
      weapon.activate = () => weapon.adjust!(1);
      for (const [key, label, base, n] of [
        ['power', '火力', 1, 8], ['missile', '追踪矢', 0, 5], ['brushPower', '笔力', 1, 5], ['bombLevel', '泼墨', 1, 5],
      ] as const) {
        const row = add(levels, key, item(label, undefined, '等级'));
        stepper(row, n, testOptions[key] - base, (i, changed) => {
          const level = testOptions[key] = i + base;
          if (key === 'bombLevel') book.innerHTML = mantraBook(level, device);
          else if (changed && key !== 'brushPower') paintShots();
          return level ? CN[level] + (key === 'missile' ? '阶' : '级') : '不带';
        });
        row.activate = () => row.adjust!(1);
      }
      paintShots();
      const assists = h('div', 'practice-list assists', '<h2>辅助</h2>', main);
      toggle(assists, 'paperDecoy', '纸替身', () => !!testOptions.paperDecoy, v => testOptions.paperDecoy = v);
      for (const [key, label] of [['god', '无敌'], ['fullInk', '墨量常满'], ['fullBombs', '泼墨常满']] as const) {
        toggle(assists, key, label, () => testOptions[key], v => testOptions[key] = v);
      }
      const right = h('div', 'practice-list mates', '<h2>伙伴</h2>', main);
      const note = h('p', 'practice-note', '最多携带两名伙伴', right);
      for (const [kind, label] of [['chiyan', '赤燕 · 追击'], ['laodun', '老盾 · 挡弹'], ['moyuan', '墨鸢 · 缚敌'], ['suanpan', '算盘 · 回墨']] as const) {
        toggle(right, kind, label, () => testOptions.companions.includes(kind), enabled => {
          const kept = testOptions.companions.filter(k => k !== kind);
          if (enabled && kept.length === 2) { note.textContent = '已满两名，请先撤下一名'; return; }
          testOptions.companions = enabled ? [...kept, kind] : kept;
          note.textContent = '最多携带两名伙伴';
        });
      }
      const footer = h('div', 'practice-actions', '', panel);
      add(footer, 'talents', item('选取招式', () => buildTest('talents', draft), '已学 ' + testOptions.passives.length + ' 式'));
      if (draft) {
        add(footer, 'apply', item('换装重试', () => {
          practice = draft;
          ev.onTestStart?.(practice);
        }));
      }
      add(footer, 'back', item(draft ? '返回暂停' : '返回演武', back));
      onBack = back;
    } else {
      for (const t of TALENTS) {
        const row = toggle(main, t.id, t.name, () => testOptions.passives.includes(t.id), enabled => {
          testOptions.passives = testOptions.passives.filter(id => id !== t.id);
          if (enabled) testOptions.passives.push(t.id);
        });
        row.el.querySelector('.mk')!.innerHTML = passiveIcon(t.id, t.icon);
        h('p', '', esc(t.description), row.el);
      }
      onBack = () => buildTest('gear', draft);
      add(panel, 'back', item('返回准备', onBack));
    }
    setMenu(rs);
    focus(initialFocus, false);
    hint = h('div', 'hint', '', panel);
    setHint('menu', 'X');
  }

  function backToBase() {
    if (base === 'title' || base === 'pause') { show(base, baseData, true); cur = base; }
    else { show('none'); cur = 'none'; ev.onResume(); }
    lockUntil = performance.now() + 150;
  }

  function quickHelp(): string {
    const m = selectedMove();
    if (device === 'touch') return m
      ? `点「${m.name.slice(-2)}」，${m.effect}。耗墨 ${Math.round(m.cost * 100)}%，冷却 ${m.cooldown} 秒。点此换招。`
      : '左手依次划出方向后点「招式」。点本行可改成单键出招。';
    const key = device === 'gamepad' ? 'X' : 'F / U';
    return m
      ? `${key} · ${m.effect} · ${Math.round(m.cost * 100)}% 墨 · ${m.cooldown} 秒`
      : device === 'keyboard' ? 'Q 或 5 沿方向追击，4 破阵，6 合击，7 反击。左右切换可将 F / U 固定为一招。'
      : `按 ${key} 出破阵，弹到身边时改为护身反弹。先输方向指令可出别的招。左右切换可固定一招。`;
  }

  // 暂停、设置、说明共用。切换输入设备时保留正在阅读的页和单键选择。
  function renderControlPanel(p: HTMLElement) {
    const touch = device === 'touch';
    const parent = touch ? ik : play;
    if (scr.parentElement !== parent) parent.append(scr);
    scr.classList.toggle('touch-sheet', touch);
    const head = p.querySelector<HTMLElement>('.ph1')!;
    const back = head.querySelector('.sheet-back');
    if (touch && !back) {
      const b = h('button', 'sheet-back', '返回', head);
      b.addEventListener('click', () => {
        const expanded = rows.find(r => r.el.getAttribute('aria-expanded') === 'true');
        ev.onMenuSound('back');
        (expanded?.activate ?? onBack)?.();
      });
    } else if (!touch) back?.remove();
    const info = p.querySelector('.quick-info');
    if (info) info.textContent = quickHelp();
    const current = p.querySelector('.quick-row .ms');
    if (current) current.textContent = selectedMove()?.name ?? '关';
    const legend = p.querySelector('.move-legend');
    if (legend) legend.textContent = moveLegend();
    for (const el of p.querySelectorAll<HTMLElement>('[data-command]')) {
      el.textContent = touch ? el.dataset.command!.replace(/ \+ F .*$/, '，点「招式」') : el.dataset.command!;
    }
    const how = p.querySelector<HTMLElement>('.how');
    if (how) {
      const fire = settings.autoFire ? '有敌人时自动射击' : '按住「射击」连续开火';
      const guide = [
        ['飞行', '左下滑动，战机跟着手指走'], ['闪避', '往刚才滑的方向冲，途中不会中弹'], ['射击', fire], ['一笔', '右手在战场拖画，松手落笔'],
        ['集中', '按住慢飞，满三羽时点按回击'], ['护身', '弹到身边时「招式」键变成护身，接到才耗墨'], ['绝技', '每点一次放一个，键上写着下一个'], ['换色', '主炮和泼墨一起切换'],
        ['泼墨', '耗一发清弹，中弹即点自救'], [selectedMove()?.name.slice(-2) ?? '招式', selectedMove() ? '轻点出招，在暂停页换招' : '按方向指令后点按出招'],
      ];
      how.innerHTML = touch
        ? guide.map(([a, k]) => `<div class="a">${a}</div><div class="k">${k}</div>`).join('')
        : '<div class="hh">动作</div><div class="hh">键鼠</div><div class="hh">手柄</div>' +
          KEYS.filter(([a]) => a !== '暂停').map(([a, k, g]) => `<div class="a">${a}</div><div class="k">${a === '一笔' ? '鼠标拖画 / C + 方向' : k}</div><div class="g">${a === '一笔' ? '右摇杆 / RT 描圈' : g}</div>`).join('') +
          (OPS.on ? '' : '<div class="a">招式</div><div class="k">Q 追击 / 4–7 / F 或 U</div><div class="g">X（暂停可选招）</div>');
      p.querySelector('.brush-lessons span')!.textContent = touch
        ? '划过补给可收回，松手留墙拦弹。带斜线的硬弹不能反弹。'
        : device === 'gamepad' ? '推右摇杆画，回中落笔。划过补给可收回，留下的墨墙能拦弹。带斜线的硬弹不能反弹。'
        : '按住执笔键，方向控笔。划过补给可收回，松手留墙拦弹。带斜线的硬弹不能反弹。';
      p.querySelector('.spell-advice')!.textContent = touch ? '击败首领或泼墨消弹，三色同升。'
        : '换色换大招。泼墨消弹伤敌，中弹立刻泼墨可自救。';
    }
    if (touch) {
      const pk = p.querySelector('.pkeys');
      if (pk) pk.textContent = '左下滑动飞行，右手在战场画墨。' + (settings.autoFire ? '遇敌自动射击。' : '按住「射击」开火。');
      if (hint) hint.textContent = pk ? '' : '拖动滑杆调整，点按选项切换。';
    }
  }

  function quickMoveRow(): Row {
    const choices = ACTIVE_MOVES.flatMap(m => m.id === 'guard' ? [] : [m.id]);
    const row = item('单键出招', undefined, '方向指令');
    row.el.classList.add('quick-row');
    const value = row.el.querySelector<HTMLElement>('.ms')!;
    const info = h('small', 'quick-info', '', row.el);
    const paint = () => {
      value.textContent = selectedMove()?.name ?? '关';
      info.textContent = quickHelp();
    };
    const cycle = (delta: number) => {
      const count = choices.length + 1;
      const current = selectedMove()?.id;
      const i = choices.findIndex(id => id === current);
      settings.quickMove = choices[(i + delta + count) % count];
      paint();
      const legend = scr.querySelector('.move-legend');
      if (legend) legend.textContent = moveLegend();
      ev.onSettingsChange({ ...settings });
    };
    row.adjust = cycle;
    row.activate = () => cycle(1);
    const picker = h('div', 'quick-picker');
    value.replaceWith(picker);
    const arrow = (direction: number) => {
      const button = h('button', 'quick-step', '', picker);
      button.setAttribute('aria-label', direction < 0 ? '上一招' : '下一招');
      button.addEventListener('click', e => {
        e.stopPropagation();
        focus(rows.indexOf(row), false);
        ev.onMenuSound('ok');
        cycle(direction);
      });
    };
    arrow(-1);
    picker.append(value);
    arrow(1);
    paint();
    return row;
  }

  // --- 暂停
  function journalRow(from: 'pause' | 'settings'): Row {
    const entry = item('战斗记录', () => {
      const saved = idx;
      clearScreen();
      ik.append(scr);
      scr.classList.add('on', 'log-screen');
      onBack = () => {
        show(from, screenData, true);
        focus(saved, false);
        lockUntil = performance.now() + 150;
      };
      journal = combatLogPanel(scr, kind => ev.onMenuSound(kind), onBack);
      journal.device(device);
      lockUntil = performance.now() + 150;
    });
    entry.el.dataset.action = 'combat-log';
    bindMenuTap(entry.el);
    return entry;
  }

  function buildPause() {
    // 会丢掉这一局的选项，两秒半内再按一次才生效。
    const confirmItem = (label: string, run: () => void) => {
      let armed = 0;
      const row = item(label, () => {
        const now = performance.now();
        if (now < armed) { run(); return; }
        armed = now + 2500;
        const text = row.el.querySelector('.ml')!;
        text.textContent = '再按一次确认';
        later(() => { text.textContent = label; }, 2500);
      });
      return row;
    };
    scr.classList.add('dim');
    const p = h('div', 'panel pause-panel control-panel', `<div class="ph1">暂 停</div><div class="pause-scene">${esc(R.stageNo.textContent ?? '')}　${esc(R.stageName.textContent ?? '')}</div><div class="pline"></div>`, scr);
    const menu = h('div', 'menu', '', p);
    const quit = confirmItem(screenData.leaveLabel ?? '回到标题', () => ev.onQuitToTitle());
    const rs = [
      item('继 续', () => ev.onResume()),
      item('设 置', () => { base = 'pause'; baseData = screenData; show('settings'); cur = 'settings'; lockUntil = performance.now() + 150; }),
      ...OPS.on ? [] : [moveToggle(p), quickMoveRow()],
      inventoryToggle(p),
      item('操作说明', () => { base = 'pause'; baseData = screenData; show('howto'); cur = 'howto'; lockUntil = performance.now() + 150; }),
      journalRow('pause'),
      quit,
    ];
    quit.el.dataset.action = 'quit';
    const hit = screenData.impact;
    if (hit) {
      const replay = item('失手回看', () => {
        const saved = idx;
        clearScreen();
        ik.append(scr);
        scr.classList.add('on','dim','impact-screen');
        const map = h('div','impact-closeup','',scr);
        playImpact = impactMap(map,hit,motion.reduced,() => device);
        const back = item('返回暂停', () => {
          show('pause',screenData,true);
          focus(saved,false);
          lockUntil = performance.now() + 150;
        });
        back.el.setAttribute('role','button');
        back.el.dataset.action = 'impact-back';
        h('div','menu h','',scr).append(back.el);
        setMenu([back]);
        onBack = back.activate!;
      });
      replay.el.dataset.action = 'impact';
      rs.splice(rs.length-1,0,replay);
    }
    if (screenData.stopTrip) {
      const stop = item('结束回援', screenData.stopTrip);
      stop.el.dataset.action = 'stop-trip';
      rs.splice(1, 0, stop);
    }
    if (screenData.retryPractice) {
      const retry = (screenData.retryConfirm ? confirmItem : item)(screenData.retryLabel ?? '重试本段', screenData.retryPractice);
      retry.el.dataset.action = 'retry-practice';
      rs.splice(1, 0, retry);
      const gear = screenData.practiceGear;
      if (gear) {
        const edit = item('换装重试', () => {
          clearScreen();
          scr.classList.add('on');
          buildTest('gear', structuredClone(gear));
        });
        edit.el.dataset.action = 'edit-practice';
        rs.splice(2, 0, edit);
      }
    }
    rs.forEach((r) => menu.appendChild(r.el));
    setMenu(rs);
    h('div', 'pkeys', '', p);
    onBack = () => ev.onResume();
    const f = h('div', 'pfoot', '', p); f.dataset.kind = 'menuB'; hint = f; f.className = 'pfoot'; renderHint();
  }

  // --- 设置
  function buildSettings() {
    scr.classList.add('dim');
    const p = h('div', 'panel control-panel settings-panel', '<div class="ph1">设 置</div><div class="pline"></div>', scr);
    const menu = h('div', 'menu', '', p);
    const emit = () => ev.onSettingsChange({ ...settings });
    const slider = (label: string, key: 'renderScale' | 'masterVol' | 'musicVol' | 'sfxVol', min: number, max: number, step: number, f: (v: number) => string): Row => {
      const el = h('div', 'mi st', `<i class="mk"></i><span class="ml">${label}</span><div class="sl"><div class="sl-f"></div><div class="sl-k"></div></div><span class="sv"></span>`);
      const sl = el.querySelector('.sl') as HTMLElement, fl = el.querySelector('.sl-f') as HTMLElement, kn = el.querySelector('.sl-k') as HTMLElement, sv = el.querySelector('.sv') as HTMLElement;
      const paint = () => { const t = (settings[key] - min) / (max - min); fl.style.width = t * 100 + '%'; kn.style.left = t * 100 + '%'; sv.textContent = f(settings[key]); };
      const setV = (v: number) => {
        v = Math.min(max, Math.max(min, Math.round(v / step) * step));
        v = Math.round(v * 1000) / 1000;
        if (v === settings[key]) return;
        settings[key] = v; paint(); emit();
      };
      paint();
      let lastBeep = 0;
      const fromX = (e: PointerEvent) => {
        const r = sl.getBoundingClientRect();
        const before = settings[key];
        setV(min + ((e.clientX - r.left) / r.width) * (max - min));
        if (settings[key] !== before && key !== 'renderScale' && performance.now() - lastBeep > 110) {
          lastBeep = performance.now();
          ev.onMenuSound('move');
        }
      };
      let startX = 0, startY = 0;
      sl.addEventListener('pointerdown', e => {
        sl.setPointerCapture(e.pointerId);
        startX = e.clientX; startY = e.clientY;
        if (e.pointerType !== 'touch') fromX(e);
        e.stopPropagation();
      });
      sl.addEventListener('pointermove', e => {
        if (!sl.hasPointerCapture(e.pointerId)) return;
        if (e.pointerType === 'touch' && Math.abs(e.clientX - startX) < Math.max(4, Math.abs(e.clientY - startY))) return;
        fromX(e);
      });
      sl.addEventListener('pointerup', e => { if (sl.hasPointerCapture(e.pointerId) && e.pointerType === 'touch') fromX(e); });
      sl.addEventListener('click', (e) => e.stopPropagation());
      return { el, adjust: (d) => { const b = settings[key]; setV(b + d * step); if (settings[key] !== b) ev.onMenuSound('move'); } };
    };
    const tog = (label: string, get: () => boolean, set: (v: boolean) => void, on: string, off: string): Row => {
      const el = h('div', 'mi st', `<i class="mk"></i><span class="ml">${label}</span><span class="tg"></span>`);
      const tg = el.querySelector('.tg') as HTMLElement;
      const paint = () => { tg.textContent = get() ? on : off; tg.classList.toggle('off', !get()); };
      paint();
      const flip = () => { set(!get()); paint(); emit(); };
      return { el, activate: flip, adjust: (d) => { if ((d > 0) !== get()) { flip(); ev.onMenuSound('move'); } } };
    };
    const rs: Row[] = [
      slider('渲染精度', 'renderScale', 0.5, 1.5, 0.05, (v) => `×${v.toFixed(2)}`),
      tog('特效品质', () => settings.quality === 'ultra', (v) => { settings.quality = v ? 'ultra' : 'high'; }, '极致', '高'),
      tog('自动射击', () => !!settings.autoFire, (v) => { settings.autoFire = v; }, '开', '关'),
      ...OPS.on ? [] : [quickMoveRow()],
      tog('屏幕震动', () => settings.screenShake, (v) => { settings.screenShake = v; }, '开', '关'),
      slider('主音量', 'masterVol', 0, 1, 0.05, (v) => Math.round(v * 100) + '%'),
      slider('音乐', 'musicVol', 0, 1, 0.05, (v) => Math.round(v * 100) + '%'),
      slider('音效', 'sfxVol', 0, 1, 0.05, (v) => Math.round(v * 100) + '%'),
      tog('配音', () => settings.voiceEnabled, (v) => { settings.voiceEnabled = v; }, '开', '关'),
      tog('显示帧率', () => settings.showFps, (v) => { settings.showFps = v; }, '开', '关'),
      journalRow('settings'),
      item('返 回', () => backToBase()),
    ];
    rs.forEach((r) => menu.appendChild(r.el));
    setMenu(rs);
    onBack = backToBase;
    const f = h('div', 'pfoot', '', p); f.dataset.kind = 'menuS'; hint = f; renderHint();
  }

  // --- 操作说明
  function buildHowto() {
    scr.classList.add('dim');
    const p = h('div', 'panel wide control-panel', '<div class="ph1">操作说明</div><div class="pline"></div>', scr);
    p.insertAdjacentHTML('beforeend', `<div class="how"></div>
<div class="brush-lessons">
  <div><b>斩</b><span></span></div>
  <div><b>返</b><span>首领刚出招时远拦只化金。等弹飞近再圈，近身算两枚。接满 12 枚回墨追击 5 秒。${OPS.on ? '' : '擦弹后护身反弹返半墨。'}</span></div>
  <div><b>渡</b><span>一笔连起两岸的灯，横划一笔拦火球。护送一人过桥得一万分。</span></div>
  <div><b>泼</b><span><span class="spell-advice"></span>
    <span class="spell-names">${(['red', 'blue', 'purple'] as const).map(color =>
      '<span data-spell="' + color + '">' + spellTitle(color) + '</span>').join('')}</span></span></div>
${OPS.on ? '' : `  <div><b>锋</b><span>擦过三发弹，点集中回击。朱羽横扫、青锋贯穿、紫电追四敌。换色可留住金羽。</span></div>
`}  <div><b>连</b><span>击破、擦弹、拦弹续连笔。金印加五笔，连笔越多得分越高。</span></div>
</div>`);
    const menu = h('div', 'menu', '', p);
    const r = item('返 回', () => backToBase());
    menu.appendChild(r.el);
    const moves = OPS.on ? [] : [moveToggle(p)];
    for (const m of moves) menu.insertBefore(m.el, r.el);
    const gallery = galleryToggle(p); menu.insertBefore(gallery.el, r.el);
    setMenu([...moves, gallery, r]);
    onBack = backToBase;
    renderHint();
  }

  function moveLegend() {
    const quick = selectedMove();
    if (device === 'touch') return (quick
      ? `点「${quick.name.slice(-2)}」使出${quick.name}。关闭单键出招后可用下方指令。`
      : '左手依次划向箭头方向，再点「招式」。连续同向先松手，也可在暂停页固定一招。') +
      '弹到身边时这个键变成「护身」。被动满足条件时自动触发。';
    return 'Q 或 5 沿方向追击。E（手柄 L3）随时护身。' + (quick
      ? `F / U（手柄 X）已固定为「${quick.name}」。关闭单键出招后可用下方指令。`
      : '方向指令后按 F / U（手柄 X）出招。连续同向需松开再按，也可在设置中固定一招。') + '被动按条件触发。';
  }

  function moveToggle(parent: HTMLElement): Row {
    const r = item('进阶出招表', () => {
      const open = !table.hidden;
      table.hidden = open;
      parent.classList.toggle('book-open', !open);
      if (device === 'touch') parent.scrollTop = 0;
      if (!open) { const gallery = parent.querySelector<HTMLElement>('.art-gallery'); if (gallery) gallery.hidden = true; parent.classList.remove('gallery-open'); for (const row of parent.querySelectorAll('.mi')) if (row.querySelector('.ml')?.textContent === '三垣图鉴') { row.setAttribute('aria-expanded', 'false'); row.querySelector('.ms')!.textContent = '展开'; } }
      r.el.setAttribute('aria-expanded', String(!open));
      r.el.querySelector('.ms')!.textContent = open ? '展开' : '收起';
    }, '展开');
    r.el.setAttribute('aria-expanded', 'false');
    const table = h('div', 'move-book', '', parent);
    table.hidden = true;
    const moves = screenData.moves ?? COMBO_MOVES.map(m => ({ name: m.name + (m.talent ? ' · 天赋' : ''), input: m.description.split('：')[0], effect: m.description.split('：')[1] ?? m.description, window: m.window, cost: m.cost }));
    h('div', 'move-legend', moveLegend(), table);
    const grid = h('div', 'move-grid', '', table);
    for (const m of moves) {
      const move = ACTIVE_MOVES.find(a => m.name === '主动 · ' + a.name);
      const direct = move ? '<kbd>' + MOVE_KEYS[move.id] + '</kbd>' : '';
      const condition = m.window === undefined || m.cost === undefined ? '' : `${m.window} 秒内 · ${m.cost ? `耗墨 ${Math.round(m.cost * 100)}%` : '不耗墨'}`;
      const command = m.input.replaceAll('换武', '换色').replaceAll('聚焦', '集中');
      h('div', 'move-entry', `<strong>${esc(m.name)}${direct}</strong><span data-command="${esc(command)}"></span>${condition ? `<small class="move-conditions">${esc(condition)}</small>` : ''}<small>${esc(m.effect)}</small>`, grid);
    }
    return r;
  }

  function galleryToggle(parent: HTMLElement): Row {
    const r = item('三垣图鉴', () => { gallery.hidden = !gallery.hidden; r.el.setAttribute('aria-expanded', String(!gallery.hidden)); if (device === 'touch') parent.scrollTop = 0; parent.classList.toggle('gallery-open', !gallery.hidden); if (!gallery.hidden) { const book = parent.querySelector<HTMLElement>('.move-book'); if (book) book.hidden = true; parent.classList.remove('book-open'); for (const row of parent.querySelectorAll('.mi')) if (row.querySelector('.ml')?.textContent === '进阶出招表') { row.querySelector('.ms')!.textContent = '展开'; row.setAttribute('aria-expanded', 'false'); } } r.el.querySelector('.ms')!.textContent = gallery.hidden ? '展开' : '收起'; }, '展开');
    const gallery = h('div', 'art-gallery', `<figure><img src="${publicURL('art/direction/three-enclosures-world.png')}" alt="晓山、灯河、云垣的未来武侠三垣场景"><figcaption>晓山返笔 · 灯河还名 · 云垣断律</figcaption></figure><figure><img src="${publicURL('art/direction/boss-transformations.png')}" alt="铜雀、蜃与鲲鹏的部件解构和变形分镜"><figcaption>破甲、开壳、鲲化鹏 · 看轮廓预告再寻弱点</figcaption></figure>`, parent);
    gallery.hidden = true;
    return r;
  }

  function inventoryToggle(parent: HTMLElement): Row {
    const bag = screenData.loadout;
    const learned = bag?.talents ?? [];
    const supply = bag?.carried ?? [];
    const book = h('section', 'inventory-book', '', parent);
    book.hidden = true;
    const equipped = bag ? { red: '朱 · 火羽', blue: '青 · 光束', purple: '雷 · 雷弧' }[bag.weapon] : '';
    h('div', 'inventory-title', '本局所学', book);
    if (bag) {
      h('div', 'inventory-stats', '<b>' + equipped + '　' + bag.power + ' 级</b><span>追踪弹 ' + bag.missile +
        ' 级</span><span>笔力 ' + bag.brush + ' 级</span>', book);
      h('section', 'mantra-book', mantraBook(bag.bomb, device, bag.weapon), book);
      const grid = h('div', 'inventory-grid', '', book);
      for (const t of learned) {
        const usage = t.triggers === undefined ? '' :
          '<small>' + (t.triggers ? '触发 ' + t.triggers + ' 次' : '尚未触发') + '</small>';
        h('article', '', '<i>' + passiveIcon(t.id, t.icon) + '</i><div><b>' + esc(t.name) + '</b>' + usage + '<p>' +
          esc(t.description) + '</p></div>', grid);
      }
      if (!learned.length) h('p', 'inventory-empty', '选取的招式会留在这里。', grid);
      h('div', 'inventory-supply', '<b>行囊　' + bag.credits + ' 券</b><span>' +
        (supply.length ? supply.map(esc).join('　') : '暂无待用补给') + '</span>', book);
    }
    const crew = bag?.companions ?? [];
    // 打开时再取头像。离线版首次读取会解码图片并生成 Blob URL。
    function showCrew() {
      if (!crew.length || book.querySelector('.inventory-crew')) return;
      const host = h('section', 'inventory-crew', '<h2>出战伙伴</h2><p>操控战机时，每次有效出手积一点经验。</p>', book);
      const list = h('div', 'crew-list', '', host);
      const actions: Record<string, string> = {
        chiyan: '追击命中', laodun: '开盾挡弹', moyuan: '缚住敌人', suanpan: '补墨生效',
      };
      for (const mate of crew) {
        const { kind, name, role, level, xp, upgrades } = mate;
        const max = level >= 3;
        const photo = publicURL('art/portraits/' + kind + '/calm.png');
        const row = h('article', 'crew-member', `<img src="${photo}" alt="" draggable="false">
          <div class="crew-name"><b>${esc(name)}</b><span>${esc(role)}</span><strong>${level} 级</strong></div>`, list);
        row.dataset.companion = kind;
        const progress = h('p', 'crew-progress', max ? '已满级' : esc(actions[kind] ?? role), row);
        if (!max) {
          const marks = h('span', 'crew-marks', '', progress);
          marks.setAttribute('aria-hidden', 'true');
          for (let i = 0; i < level + 1; i++) h('i', i < xp ? 'lit' : '', '', marks);
          h('span', '', `${xp} / ${level + 1} 次`, progress);
        }
        for (const [i, skill] of upgrades.entries()) {
          const unlocked = level >= i + 2;
          h('p', 'crew-skill' + (unlocked ? ' learned' : ''),
            `<b>${unlocked ? '已学' : CN[i + 2] + '级'}</b>${esc(skill)}`, row);
        }
      }
    }
    const label = [bag && '泼墨 ' + bag.bomb + '级', crew.length && crew.length + '人',
      learned.length && learned.length + '式', supply.length && supply.length + '件'].filter(Boolean).join('　') || '查看';
    const toggle = item('本局所学', () => {
      const expanded = !!book.hidden;
      if (expanded) rows.find(r => r.el.getAttribute('aria-expanded') === 'true')?.activate?.();
      book.hidden = !expanded;
      parent.classList.toggle('inventory-active', expanded);
      toggle.el.setAttribute('aria-expanded', String(expanded));
      toggle.el.querySelector('.ms')!.textContent = expanded ? '收起' : label;
      if (expanded) { showCrew(); book.scrollTop = 0; }
      renderHint();
    }, label);
    toggle.el.dataset.action = 'inventory';
    toggle.el.setAttribute('aria-expanded', 'false');
    return toggle;
  }

  function buildGrowth() {
    ik.append(scr);
    scr.classList.add('rest-screen');
    const d = screenData;
    const choices = d.choices ?? [];
    const shop = choices.some(c => c.cost !== undefined) || d.choiceTitle === '行囊补给';
    const credit = d.loadout?.credits ?? 0;
    const p = h('div', 'panel rest-panel', '', scr);
    const title = h('header', 'rest-title', '', p);
    h('div', 'rest-kicker', shop ? '渡口 · 补给' : esc(d.choiceTitle ?? '章间休整'), title);
    h('h1', '', shop ? '置办行装' : esc(d.choiceHeading ?? '研习新招'), title);
    h('p', '', esc(d.choiceHint ?? '选择一项，继续前行'), title);
    if (shop) h('div', 'credit', relic('credit') + '<b>' + credit + '</b> 券', title);
    const cards = h('div', 'choice-grid', '', p);
    const rs: Row[] = [];
    for (const [i, c] of choices.entries()) {
      const el = h('div', 'choice-card' + (c.disabled ? ' unavailable' : ''), '', cards);
      const route = c.detail?.split(' · ')[0];
      if (route) el.dataset.route = route;
      el.setAttribute('role', 'button');
      el.setAttribute('aria-disabled', String(!!c.disabled));
      const head = h('div', 'choice-head', '', el);
      h('span', 'choice-route', esc(c.detail ?? (shop ? '补给' : '修习')), head);
      if (c.cost !== undefined) h('span', 'choice-cost', c.cost + ' 券', head);
      else h('i', 'choice-sigil', passiveIcon(c.id, c.icon ?? '技'), head);
      h('strong', '', esc(c.name), el);
      if (c.preview) el.insertAdjacentHTML('beforeend', passivePreview(c.preview, c.icon ?? '技', motion.reduced));
      if (shop) h('div', 'supply-art', relic(c.id), el);
      const next = (d.loadout?.bomb ?? 0) + 1;
      const description = c.id === 'bomb-kit' && d.loadout
        ? '三色泼墨升到 ' + next + ' 级，等级增伤达 ' + ((next - 1) * 10) + '%。立即补 2 发。'
        : c.description;
      h('p', '', esc(description), el);
      const missing = (c.cost ?? 0) - credit;
      if (c.disabled || c.reason) h('div', 'choice-state', c.disabled ? '还差 ' + missing + ' 券' : esc(c.reason!), el);
      motion.enter(el, 'float', i * 55);
      rs.push({ el, disabled: c.disabled, activate: () => ev.onChoice?.(c.id) });
    }
    const menu = h('div', 'menu rest-menu', '', p);
    const inventory = inventoryToggle(p);
    menu.appendChild(inventory.el);
    rs.push(inventory);
    const replay = d.retryPractice ?? d.retryStage;
    if (replay) {
      const retry = item(d.retryPractice ? '重试演武' : '从开场重试', replay);
      retry.el.dataset.action = 'retry-bridge';
      menu.appendChild(retry.el);
      rs.push(retry);
    }
    if (shop) {
      const skip = item('保留券继续', () => ev.onChoice?.('skip'));
      skip.el.dataset.action = 'skip';
      menu.appendChild(skip.el);
      rs.push(skip);
    }
    const f = h('div', 'pfoot', '', p);
    f.dataset.kind = shop ? 'shop' : 'talent';
    hint = f;
    renderHint();
    setMenu(rs);
    onBack = shop ? () => ev.onChoice?.('skip') : null;
  }

  // --- 续关
  const RING = 2 * Math.PI * 118;
  function setCount(c: number) {
    const cn = scr.querySelector('.cn'), cnt = scr.querySelector('.cnt'), rg = scr.querySelector('.rg') as SVGElement | null;
    if (!cn || !cnt || !rg) return;
    cdMax = Math.max(cdMax, c);
    const count = String(Math.max(0, Math.ceil(c)));
    if (cn.textContent !== count) { cn.textContent = count; motion.clear(cn); motion.pulse(cn); }
    cnt.classList.toggle('low', c <= 3);
    rg.style.strokeDashoffset = String(RING * (1 - Math.min(1, Math.max(0, c / (cdMax || 1)))));
  }
  // 失手图与后续选择共用同一次战斗的底片，按战场原比例标出中弹位置。
  function lossReport(d: ScreenData, over: boolean) {
    const loss = d.loss;
    ik.append(scr);
    scr.classList.add('loss-screen');
    const scene = RESULT_SCENES[loss?.stage ?? 1]?.image ?? 'bridge';
    scr.style.setProperty('--loss-art', `url("${publicURL('art/results/' + scene + '-waiting.webp')}")`);
    const sheet = h('section', 'loss-sheet' + (over ? ' gov' : ''), '', scr);
    sheet.setAttribute('aria-label', '战场档案');
    const map = h('figure', 'loss-map', '', sheet);
    const field = h('div', 'loss-frame', '', map);
    if (loss?.frame) field.append(loss.frame);
    if (loss) {
      const x = Math.max(0, Math.min(1, loss.x / 900));
      const y = Math.max(0, Math.min(1, loss.y / 1200));
      const place = [['左上', '正上', '右上'], ['左侧', '中央', '右侧'], ['左下', '正下', '右下']]
        [Math.min(2, Math.floor(y * 3))][Math.min(2, Math.floor(x * 3))];
      field.style.setProperty('--hit-x', x * 100 + '%');
      field.style.setProperty('--hit-y', y * 100 + '%');
      if (d.impact) playImpact = impactMap(field,d.impact,motion.reduced);
      else h('i', 'loss-point', '', field).setAttribute('aria-hidden', 'true');
      h('figcaption', '', `${d.impact ? '失手回看' : '失手位置'} <b>${place}</b>`, map);
    } else h('figcaption', '', '战场回望', map);

    const mission = loss && MISSIONS[loss.stage];
    const stage = loss ? `第${CN[loss.stage] ?? loss.stage}幕 · ${esc(loss.stageName)}` : '墨空 · 一笔封天';
    const progress = mission && loss ? `${mission.goal} ${loss.rescued} / ${mission.max}` : '';
    const portrait = publicURL('art/portraits/xiaoman/' + (over ? 'calm' : 'alarmed') + '.png');
    const head = h('header', 'loss-head', `<img src="${portrait}" alt="" draggable="false">
      <p class="loss-stage">${stage}</p><div class="loss-title"><h1>${over ? '墨尽' : '再起一笔'}</h1></div>
      <p class="loss-progress">${progress}${loss?.encounter ? `<span>${esc(loss.encounter)}</span>` : ''}</p>`, sheet);
    if (over && d.newRecord && !d.retryPractice) {
      const s = h('span', 'inkseal rec', '新纪录', head.querySelector('.loss-title')!);
      motion.stamp(s);
    }
    const body = h('div', 'loss-body', '', sheet);
    const marks = h('div', 'loss-marks', `<div class="scoreb">${over ? '本局得分' : '当前得分'}
      <b id="ik-fs">${fmt(d.finalScore ?? 0)}</b></div>`, body);
    return { sheet, body, marks };
  }

  function lossActions(sheet: HTMLElement, actions: [string, string, () => void][]) {
    const menu = h('div', 'menu h loss-menu', '', sheet);
    const rs = actions.map(([action, label, run]) => {
      const r = item(label, run);
      r.el.dataset.action = action;
      r.el.setAttribute('role', 'button');
      menu.append(r.el);
      return r;
    });
    setMenu(rs, true);
    onBack = actions[actions.length - 1][2];
    hint = h('div', 'hint loss-hint', '', sheet);
    hint.dataset.kind = 'loss';
    renderHint();
  }

  function buildContinue(d: ScreenData = {}) {
    const { sheet, body, marks } = lossReport(d, false);
    cdMax = 10;
    h('div', 'loss-time', `<div class="cnt" role="timer">
      <svg viewBox="0 0 260 260" aria-hidden="true"><circle class="rb" cx="130" cy="130" r="118"/>
      <circle class="rg" cx="130" cy="130" r="118" stroke-dasharray="${RING}"/></svg><div class="cn">10</div>
      </div>秒后结算`, marks);
    h('div', 'loss-terms', `<p>保留当前进度和招式，<strong>得分清零</strong>。</p>
      <p>备用 2 命 <span aria-hidden="true">${ICON_LIFE}${ICON_LIFE}</span></p>`, body);
    lossActions(sheet, [
      ['continue', '原地续战', () => ev.onContinue(true)],
      ['finish', '结束本局', () => ev.onContinue(false)],
    ]);
    setCount(d.countdown ?? 10);
  }

  function buildGameover(d: ScreenData = {}) {
    const { sheet, body, marks } = lossReport(d, true);
    const actions: [string, string, () => void][] = [];
    if (d.retryPractice) {
      h('div', 'loss-terms', '演武不计入最高纪录。', body);
      actions.push(['retry-practice', '重试本段', d.retryPractice]);
    } else {
      h('div', 'loss-hi', `最高纪录<b>${fmt(d.hiScore ?? 0)}</b>`, marks);
      if (d.retryStage) {
        h('div', 'loss-terms', d.loss?.practice
          ? '演武保留装备，从这里练起，不计纪录。'
          : '用本幕开场时的装备和得分重试。', body);
        actions.push(['retry-stage', '重试本幕', d.retryStage]);
        if (d.loss?.practice) actions.push(['drill', '就地演武', d.loss.practice]);
      }
    }
    actions.push(['title', d.leaveLabel ?? '返回标题', () => ev.onQuitToTitle()]);
    lossActions(sheet, actions);
  }

  // --- 结算
  function buildResults(d?: ScreenData) {
    ik.append(scr);
    scr.classList.add('result-screen');
    const r: StageResult = d?.results ?? { stage: 1, stageName: '', score: 0, kills: 0, graze: 0, sealed: 0, maxChain: 0, noMiss: false, bonus: 0 };
    const scene = RESULT_SCENES[r.stage];
    scr.style.setProperty('--result-art', `url("${publicURL('art/results/' + (scene?.image ?? 'bridge') + '-waiting.webp')}")`);
    const p = h('section', 'panel res', '', scr);
    p.setAttribute('aria-label', '本幕战绩');
    p.innerHTML = `<div class="rh"><span class="t">第${CN[r.stage] ?? r.stage}幕</span><span class="n">${esc(r.stageName)}</span><span class="t">完</span></div>`;
    let scroll: HTMLElement | undefined;
    const mission = MISSIONS[r.stage];
    if (mission && r.rescued !== undefined) {
      const saved = r.rescued, full = saved >= mission.max;
      const title = full ? mission.full : saved ? scene.partial(saved === 2 ? '两' : CN[saved]) : scene.waiting;
      const note = d?.returnNote ?? d?.returnTrip?.hint ?? (saved ? `已得 ${fmt(saved * 10000)} 分` : scene.hint);
      const result = h('div', 'mission-result' + (full ? ' full' : ''), '', p);
      scroll = h('div', 'result-scroll', lanterns(saved, mission.max), result);
      scroll.setAttribute('aria-hidden', 'true');
      void revealResults(scroll, scene, saved, motion);
      h('b', '', title, result);
      h('p', '', `${mission.goal} ${saved} / ${mission.max}　·　${note}`, result);
    }
    type L = [string, number | null, string?];
    const lines: L[] = [['击破', r.kills], ['擦弹', r.graze], ['封印', r.sealed], ['最高连笔', r.maxChain], ['无失误', null], ['当前得分', r.score], ['结算加分', r.bonus, '+']];
    if (r.ripostes !== undefined) lines.splice(3, 0, ['反击弹数', r.ripostes]);
    const ledger = h('div', 'ledger', '', p);
    const els: { row: HTMLElement; v: HTMLElement; val: number | null; pre: string }[] = [];
    for (const [l, val, pre = ''] of lines) {
      const row = h('div', 'rr', `<span class="rl">${l}</span><span class="rv"></span>`, ledger);
      els.push({ row, v: row.querySelector('.rv') as HTMLElement, val, pre });
    }
    const tot = h('div', 'rr tot', '<span class="rl">总　计</span><span class="rv"></span>', ledger);
    els.push({ row: tot, v: tot.querySelector('.rv') as HTMLElement, val: r.score + r.bonus, pre: '' });
    const options = h('div', 'report-controls', '', p);
    const next = h('button', 'rnext', '跳过计分', options);
    let done = false;
    const t0 = performance.now();
    const STEP = 130, COUNT = 380;
    const finish = () => {
      done = true;
      if (scroll) { scroll.classList.add('settled'); motion.clear(scroll); }
      els.forEach((e) => { e.row.classList.add('on'); e.v.textContent = e.val === null ? '' : e.pre + fmt(e.val); paintNoMiss(e); });
      next.textContent = d?.returnTrip && d.journeySaved !== false ? (d.journeySaved && r.stage < 3 ? '已存 · 继续' : '查看尾声') :
        d?.journeySaved === undefined ? '继　续' :
        d.journeySaved ? '已存进度 · 继续' : '未能存档 · 继续';
      if (!d?.returnTrip) next.classList.add('on');
    };
    const paintNoMiss = (e: (typeof els)[number]) => {
      if (e.val === null) e.v.innerHTML = r.noMiss ? '<span class="stampx">无失误</span>' : '<span class="none">—</span>';
    };
    const tick = (now: number) => {
      const t = now - t0;
      let all = true;
      els.forEach((e, i) => {
        const st = 350 + i * STEP + (i === els.length - 1 ? 300 : 0);
        if (t < st) { all = false; return; }
        if (!e.row.classList.contains('on')) { e.row.classList.add('on'); motion.enter(e.row); }
        if (e.val === null) { paintNoMiss(e); return; }
        const k = Math.min(1, (t - st) / COUNT);
        if (k < 1) all = false;
        const v = e.val * CURVES.cubic(k);
        e.v.textContent = e.pre + fmt(v);
      });
      if (all && t > 350 + els.length * STEP) { finish(); return; }
      raf = requestAnimationFrame(tick);
    };
    if (d?.returnNote) finish();
    else raf = requestAnimationFrame(tick);
    const advance = () => { if (done) ev.onResultsDone(); else { cancelAnimationFrame(raf); finish(); } };
    if (d?.returnTrip) {
      options.classList.add('can-return');
      const again = h('button', 'rnext rejoin', '回援 · ' + esc(d.returnTrip.name), options);
      h('small', '', r.stage === 1 ? '重新护送三人，保留最好结果。回援不加分。' : '只重试遗漏的救援，保留行囊和得分。', options);
      setMenu([{el:next, activate:advance}, {el:again, activate:d.returnTrip.go}], true);
    } else {
      onConfirm = advance;
      next.addEventListener('click', advance);
    }
    onBack = advance;
  }

  // --- 尾声
  function buildEnding(data: ScreenData = {}) {
    const { savedByStage, finalScore, signatures } = data;
    // 尾声用整幅画布。离开时由 clearScreen 将菜单放回竖向战场。
    ik.append(scr);
    scr.classList.add('end-screen');
    const box = h('section', 'end', '', scr);
    const art = h('img', 'end-art', '', box) as HTMLImageElement;
    const home = '月照晓山，小满回望，乡亲们提着灯从桥上走来。';
    const copy = h('div', 'end-copy', '', box);
    const [crew = 0, boats = 0, thunder = 0] = savedByStage ?? [];
    const missing = unfinishedStage(savedByStage ?? []);
    const [title, quote, action, scene, alt] = !savedByStage
      ? ['月下归桥', '“小满，回来啦！”', '隔着一条江，她认出了师父的声音。', 'homecoming', home]
      : missing === 1
      ? ['提灯再渡', '“师父，左岸还有人。”', '小满接过灯，转身又上了桥。', 'bridge', '小满一手挽着绳索，一手提灯，望向雾中的吊桥。']
      : missing === 2
      ? ['循声寻舟', '“听，还有人在摇橹。”', '小满解开缆绳，迎着水声划去。', 'boat', '小满划着小船离开渡口，望向月光下的江面。']
      : missing === 3
      ? ['灯照下城', '“还有几条街，灯没亮。”', '小满把笔往耳后一别，提灯下山。', 'city', '小满手提灯笼，把笔别到耳后。石阶尽头的街巷仍是一片漆黑。']
      : ['万家灯火', '“小满，人齐了，开饭！”', '师父把灯举过头顶，朝她晃了两下。', 'homecoming', home];
    art.alt = alt;
    art.dataset.scene = scene;
    art.onerror = () => { art.hidden = true; };
    art.src = publicURL(EPILOGUE_ART[scene]);
    const head = h('header', 'end-heading', `<h1>${title}</h1><span class="inkseal">尾<br>声</span>`, copy);
    const story = h('p', 'end-story', `<b>${quote}</b>${action}`, copy);
    if (savedByStage) {
      const count = (n: number) => n === 2 ? '两' : CN[n];
      const scenes = [
        ['晓山', crew ? `${count(crew)}名桥工平安过桥` : '桥工退守左岸'],
        ['灯河', boats ? `${count(boats)}艘灯舟驶回渡口` : '灯舟还在岸边等'],
        ['云垣', thunder ? `${count(thunder)}道雷光送到下城` : '下城仍在等灯亮'],
      ];
      const record = h('ol', 'end-record', '', copy);
      scenes.forEach(([place, line], i) => {
        const amount = savedByStage[i] ?? 0, max = MISSIONS[i + 1].max;
        const row = h('li', '', `<b>${place}</b><span>${line}</span>${lanterns(amount, max)}`, record);
        row.setAttribute('aria-label', `${place}，${line}，${amount} / ${max}`);
        motion.enter(row, 'float', 480 + 130 * i);
      });
    }
    if (finalScore !== undefined) h('p', 'end-score', `最终得分 <b>${fmt(finalScore)}</b>`, copy);
    const actions = h('div', 'end-actions', '', copy);
    const go = h('button', 'go', '返回标题', actions);
    const menu: Row[] = [{ el: go, activate: () => ev.onQuitToTitle() }];
    if (signatures?.some(p => p.length >= 4)) {
      const view = h('button', 'view-scroll', '看画卷', actions);
      menu.push({el:view, activate: () => {
        const pane = h('section', 'keepsake', '<h2>一笔还乡</h2>', scr);
        pane.setAttribute('aria-label', '本局画卷');
        box.inert = true;
        const paper = h('div', 'paper', '', pane);
        const canvas = h('canvas', '', '', paper) as HTMLCanvasElement;
        canvas.setAttribute('aria-label', title + '，三幕落笔与救援记录');
        const hint = h('p', '', '正在展卷…', pane);
        const footer = h('footer', '', '', pane);
        const save = h('button', '', '保存画卷', footer) as HTMLButtonElement;
        const back = h('button', '', '回到尾声', footer);
        const close = () => {
          pane.remove();
          box.inert = false;
          rows = menu;
          idx = menu.findIndex(r => r.el === view);
          onBack = () => ev.onQuitToTitle();
          view.focus({preventScroll:true});
        };
        save.disabled = true;
        paintJourney(canvas, data, title).then(() => {
          save.disabled = false;
          hint.textContent = '卷上留下了你亲手画的笔迹';
        }).catch(() => {
          paper.remove();
          hint.textContent = '画卷未能载入，请返回尾声重试';
        });
        setMenu([{el:save,activate:() => { if (!save.disabled) downloadJourney(canvas,title); }}, {el:back,activate:close}], true);
        onBack = close;
      }});
    }
    const credits = h('div', 'end-credits', `<a href="${publicURL('audio/credits.html')}" target="_blank" rel="noopener noreferrer">配乐与音效署名 ↗</a>
      <p>Musopen · Czech National Symphony Orchestra · RafaelCaro · xserra</p>`, box);
    const link = credits.querySelector('a')!;
    link.addEventListener('click', e => e.stopPropagation());
    menu.push({ el: credits, activate: () => link.click() });
    setMenu(menu, true);
    onBack = () => ev.onQuitToTitle();
    hint = h('p', 'end-hint', '', copy);
    hint.dataset.kind = 'ending';
    renderHint();
    motion.brush(head);
    motion.enter(story, 'float', 230);
  }

  // ------------------------------------------------ 菜单输入
  function rep(inp: InputState, a: 'up' | 'down' | 'left' | 'right', now: number): boolean {
    if (!inp.down(a)) { delete holdT[a]; return false; }
    if (inp.pressed(a)) { holdT[a] = now + 380; return true; }
    // 只有在当前菜单里重新按下的方向才会连选，飞行中的长按不能带进选牌页。
    if (holdT[a] === undefined) return false;
    if (now >= holdT[a]) { holdT[a] = now + 90; return true; }
    return false;
  }
  function menuInput(inp: InputState) {
    pilotInput = inp;
    if (inp.device !== device) { device = inp.device; renderHint(); renderChallenge(); }
    if (cur === 'none' || cur === 'loading') return;
    const now = performance.now();
    playImpact?.(now);
    if (awaitRelease && !FLIGHT_KEYS.some(a => inp.down(a))) awaitRelease = false;
    if (now < lockUntil || awaitRelease) return;
    // 空格兼作集中，在选招和行商页不当确认。
    const conf = inp.pressed('confirm') && !(cur === 'growth' && inp.pressed('focus')), back = inp.pressed('back') || (cur === 'pause' && inp.pressed('pause'));
    const up = rep(inp, 'up', now), dn = rep(inp, 'down', now), lf = rep(inp, 'left', now), rt = rep(inp, 'right', now);
    if (journal) {
      if (back) { ev.onMenuSound('back'); onBack?.(); }
      else if (conf) journal.exportRun();
      else if (inp.pressed('weapon')) journal.filter();
      else if (lf || rt) journal.select(lf ? 1 : -1);
      else if (up || dn) journal.scroll(up ? -1 : 1);
      return;
    }
    const book = scr.querySelector<HTMLElement>('.inventory-active .inventory-book');
    if (book) {
      if (conf || back) {
        ev.onMenuSound('back');
        rows.find(r => r.el.dataset.action === 'inventory')?.activate?.();
      } else if (up || dn || lf || rt) book.scrollTop += (up || lf ? -1 : 1) * book.clientHeight * .65;
      return;
    }
    const n = rows.length;
    if (cur==='reply' && n) {
      const cols=rows[0].el.offsetTop===rows[2].el.offsetTop ? 4 : 2;
      if (lf || rt) focus((idx+n+(lf?-1:1))%n,true);
      else if (up) focus(idx<cols ? n-1 : idx-cols,true);
      else if (dn) focus(idx===n-1 ? 0 : Math.min(n-1,idx+cols),true);
    } else if (n && scr.classList.contains('study-open')) {
      if (up || dn || lf || rt) {
        const i = up || dn ? (idx + n + (up ? -3 : 3)) % n
          : idx - idx%3 + (idx%3 + (lf ? 2 : 1)) % 3;
        focus(i, true);
        rows[i].preview?.();
      }
    } else if (n) {
      const both = cur === 'continue' || cur === 'gameover' || cur === 'race' || cur === 'nine' || cur === 'journey' || cur === 'results';
      const prevK = horizontal ? lf || (both && up) : cur === 'growth' ? up || lf : up;
      const nextK = horizontal ? rt || (both && dn) : cur === 'growth' ? dn || rt : dn;
      if (prevK) focus((idx + n - 1) % n, true);
      else if (nextK) focus((idx + 1) % n, true);
      else if (!horizontal && (lf || rt) && rows[idx].adjust) rows[idx].adjust!(lf ? -1 : 1);
    }
    if (conf) { if (onConfirm) { ev.onMenuSound('ok'); onConfirm(); } else activate(); }
    else if (back) {
      const expanded = rows.find(r => r.el.getAttribute('aria-expanded') === 'true');
      const close = expanded?.activate ?? onBack;
      if (close) { ev.onMenuSound('back'); close(); }
    }
  }

  // ------------------------------------------------ mount
  function mount(root: HTMLElement, events: UIEvents) {
    ev = events;
    const st = document.createElement('style');
    // 保留指向内联滤镜的 url(#...)。字体和图案与游戏图集共用同一资源入口。
    st.textContent = (CSS + FLAGS_CSS + RACE_CSS + NINE_CSS + NINE_STUDY_CSS + JOURNEY_CSS + GUARDIAN_CSS + KEEPSAKE_CSS + COMBAT_LOG_CSS).replace(/url\(['"]?((?:art|fonts)\/[^'")]+)['"]?\)/g,
      (_, path) => `url("${publicURL(path)}")`);
    root.appendChild(st);
    ik = h('div', 'ik', DEFS, root);
    play = h('div', 'play', '', ik);
    fx = h('div', 'fx', '', play);
    shoutL = h('div', 'shoutl', '', play);
    bossEl = h('div', 'boss', '', play);
    challengeEl = h('div', 'qte', '', play);
    dock = h('div', 'presentation-dock', '', ik);
    guardians = h('div', 'guardian-reveal', '', ik);
    cardL = h('div', 'cardl', '', dock);
    warnL = h('div', 'warnl', '', dock);
    capL = h('div', 'capl', '', dock);
    noticeL = h('div', 'noticel', '', dock);
    comboEl = h('div', 'combo-banner', '', noticeL);
    scr = h('div', 'scr', '', play);
    storyDlg = createDialogue(play, () => ev.onDialogueSound?.(), () => ev.onDialogueStop?.());
    buildHud();
    hostL.classList.add('off'); hostR.classList.add('off');
    hudVis = false;
    layout(pr, vp);
  }

  /**
   * 血条、通讯、喊话这些头一回露面时，浏览器要现编画它们的着色器，整个画面跟着停一百多毫秒，正好卡在首领开打。
   * 载入时照样摆一份几乎全透明的，编好再撤。自成一层，浏览器才会按原样去画，只在合成时变淡。
   */
  function rehearse(): () => void {
    const set = h('div', 'rehearsal', '', ik);
    set.ariaHidden = 'true';
    const copy = (e: HTMLElement, parent: HTMLElement, deep = true) => {
      const c = parent.appendChild(e.cloneNode(deep) as HTMLElement);
      c.classList.remove('off');
      return c;
    };
    const fill = (e: HTMLElement, k: string, html: string) => { e.querySelector(`[data-k=${k}]`)!.innerHTML = html; };
    const left = copy(hostL, set), right = copy(hostR, set), field = copy(play, set, false);
    fill(left, 'stageName', '晓山'); fill(left, 'score', '<span class="d">0</span>');
    fill(right, 'lives', ICON_LIFE.repeat(3)); fill(right, 'inkValue', '60%'); fill(right, 'mantraName', '泼墨');
    const boss = copy(bossEl, field);
    boss.classList.add('on');
    fill(boss, 'bname', '首领'); fill(boss, 'bph', '<i></i><i></i>'); fill(boss, 'btm', '撑过 54秒');
    boss.querySelector<HTMLElement>('.hp')!.style.transform = 'scaleX(.613)';
    boss.querySelector<HTMLElement>('.tr')!.style.transform = 'scaleX(.787)';
    const brush = '<i class="ink-brush"></i>';
    h('div', 'shoutl', `<div class="shout">${brush}<span class="shout-who">小满</span><b class="shout-text"><span class="motion-glyph">破</span></b></div>`, field);
    for (const kind of ['score', 'info', 'chain', 'graze', 'extend', 'seal', 'sealCount'] satisfies PopupKind[]) h('div', 'pop ' + kind, '×12', field).style.cssText = 'display:block;left:50%;top:50%';
    const side = copy(dock, set, false);
    h('div', 'cardl', `<div class="card">${brush}<span class="chapter-seal">一</span><div class="chapter-copy"><div class="c-t">晓山</div></div></div>`, side);
    h('div', 'warnl', `<div class="warn">${brush}<span class="warning-seal">警</span><div class="warning-copy"><div class="w-name">首领</div></div></div>`, side);
    h('div', 'capl', '<div class="communication"><div class="communication-copy"><div class="speaker"><b>小满</b></div><div class="dialogue-text"><span class="motion-glyph">来</span></div></div></div>', side);
    h('div', 'noticel', '<div class="battle-notice">满墨</div>', side);
    h('i', 'speech-signal', '', set);
    return () => set.remove();
  }

  function dialogue(actor: DialogueActor, expression: string, text: string, lineId: string, memory: boolean, onDone: () => void, onSkip: () => void) {
    storyDlg?.show(actor, expression, text, lineId, memory, onDone, onSkip);
  }
  function dialogueClose() { storyDlg?.reset(); }
  function dialogueTick(dt: number, inp: InputState) { storyDlg?.tick(dt, inp); }
  function dialogueActive() { return storyDlg?.state().active ?? false; }

  return {
    mount, layout, hud, screen, menuInput, popup, caption, shout, shoutBeat,
    stageCard, warning, say, notice, rehearse,
    dialogue, dialogueClose, dialogueTick, dialogueActive,
  };
}

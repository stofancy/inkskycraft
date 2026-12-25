import { bombPath, SPELL_THEMES, type BombTex } from '../art/mantra';
import { BOMB_KEY, CYCLE_KEY } from '../core/ops';
import { publicURL } from '../core/assets';
import type { HudState, InputState, WeaponColor } from '../types';

const colors = ['red', 'blue', 'purple'] as const;
const switches = {red:'换朱', blue:'换青', purple:'换紫'};
const forms = {
  red: ['展翼散出六羽', '八羽破阵', '回身扑击', '回扑后落羽雨'],
  blue: ['破浪收宝', '折返回卷', '换道三冲', '三冲后盘成漩涡'],
  purple: ['两轮连锁雷', '三轮逐敌', '四轮跳雷', '追击后降雷柱'],
};

export const spellTitle = (color: WeaponColor) => SPELL_THEMES[colors.indexOf(color)].title;
export const spellAim = { red: '横扫', blue: '贯穿', purple: '追雷' } as const;
export const spellControls = (device: InputState['device']) => device === 'touch' ? '点「换色」选招，点「泼墨」出招'
  : device === 'gamepad' ? 'Y 换色　B 泼墨' : CYCLE_KEY + ' 换色　' + BOMB_KEY + ' 泼墨';

/** 同一按键也用于免费搭桥和限时反制。键帽和触屏要与实际动作一致。 */
export function bombAction(s: HudState) {
  if ((s.deathbomb ?? 0) > 0 && s.bombs > 0) return '自救';
  if (s.challenge?.action === 'bomb') return '反制';
  if (s.casting) return '泼墨中';
  if (s.freeBridge !== undefined) return s.brushActive ? '先松笔' : s.freeBridge ? '请老盾' : '先搭桥';
  if (s.bombLocked) return '松开稍候';
  if (s.bombBlocked) return '暂不可用';
  if (!s.bombs) return '已用尽';
  if (s.brushActive) return '先松笔';
  return '泼墨';
}

/** 普通泼墨才提示追打。键盘可直切，手柄和触屏依次轮换朱、青、紫。 */
export function bombCue(s: HudState, device: InputState['device'], held: boolean) {
  const action = bombAction(s);
  const color = s.casting ?? s.weapon;
  const rescue = action === '自救', free = action === '请老盾' || action === '反制';
  const locked = action === '松开稍候';
  const usable = action === '泼墨' || free || rescue;
  const link = action === '泼墨' && s.strokeLink && s.strokeLink.remaining > 0 ? s.strokeLink : undefined;
  const target = link?.color ?? color;
  const steps = link ? (colors.indexOf(target) - colors.indexOf(color) + colors.length) % colors.length : 0;
  const swap = steps > 0;
  const follow = link ? '接' + spellTitle(target).slice(-2) : '';
  const switchTo = swap ? switches[target] : '';
  let key = '';
  if (device !== 'touch' && (usable || locked)) {
    if (swap) key = device === 'keyboard' ? String(colors.indexOf(target) + 1) : steps > 1 ? 'Y×2' : 'Y';
    else key = device === 'gamepad' ? 'B' : BOMB_KEY;
  }
  const again = held && (free || rescue);
  let name: string = action, detail = '', compact: string = action;
  if (free || rescue) {
    if (rescue) name = '泼墨自救';
    detail = again ? '松开再按' : free ? '不耗泼墨' : '用 1 发';
    if (again) compact = '松开';
  } else if (locked) {
    compact = held ? '松开' : '稍候';
    if (!held) name = '稍候再按';
    detail = s.bombs ? '泼墨 · 1 发' : '已用尽';
  } else if (swap) {
    compact = name = switchTo;
    detail = follow;
  } else if (action === '泼墨' || action === '泼墨中') {
    name = follow || spellTitle(color);
    detail = s.casting ? '泼墨中' : spellAim[color] + ' · 1 发';
    if (follow) compact = follow;
  } else if (action === '暂不可用') compact = '不可用';
  return { action, color, free, rescue, usable, key, name, detail, compact, again, link, swap, steps, follow, switchTo };
}
export type BombCue = ReturnType<typeof bombCue>;

// 时间由实战提供。暂停、慢动作和提前出手时，细线随对应的操作一起停下或消失。
export function actionWindow(el: HTMLElement, left?: number) {
  if (left === undefined) {
    if (el.classList.contains('ink-window')) {
      el.classList.remove('ink-window');
      el.style.removeProperty('--remaining');
    }
    return;
  }
  const value = Math.max(0, Math.min(left, 1)).toFixed(3);
  if (el.style.getPropertyValue('--remaining') === value) return;
  el.style.setProperty('--remaining', value);
  if (!el.classList.contains('ink-window')) el.classList.add('ink-window');
}

/** 两处共用同一份墨谱。图取自实战分件，四级起形态不再变，五级继续增伤。 */
export function mantraBook(level: number, device: InputState['device'], current?: WeaponColor) {
  const grade = Math.min(level - 1, 3);
  const art = (id: BombTex) => '<img alt="" src="' + publicURL(bombPath(id)) + '">';
  const plumage = '<em style="background-image:url(' + publicURL(bombPath('phoenix')) + ')"></em>';
  const pictures = [plumage.repeat(3), art('azure'), art('purple-taiji') + art('drum') + art('purple-bolt')];
  const bonus = level === 1 ? '下一级伤害 +10%' : '等级增伤 +' + ((level - 1) * 10) + '%';
  return '<div class="mantra-top"><b>三色泼墨 · ' + level + ' 级</b><span>' + bonus + '</span><span class="mantra-input">' + spellControls(device) + '</span></div>' +
    '<div class="mantra-list">' + colors.map((color, i) => '<div class="incantation" data-spell="' + color + '"' +
      (current === color ? ' aria-current="true"' : '') + '><i>' + pictures[i] + '</i><b>' + spellTitle(color) +
      '</b><span>' + spellAim[color] + ' · ' + forms[color][grade] + '</span></div>').join('') + '</div>' +
    '<p>横划接朱、竖划接青、圈封接紫。按住集中可聚拢火羽。' +
    (level < 5 ? '击败首领或用泼墨破敌消弹，三色同升。' : '三色已满级。') + '</p>';
}

export const MANTRA_CSS = /* css */ `
[data-spell=red]{--spell:#ffac7e}
[data-spell=blue]{--spell:#92e6f4}
[data-spell=purple]{--spell:#d6b1ff}
.ik:is(.casting,.rescuing) :is(.fx,.boss-target,.combo-banner,.move-feedback-card){visibility:hidden}
.ik.rescuing :is(.qte,.brush-keys,.quick-status,.decoy){visibility:hidden}
.ik.rescuing .touch-keys button:not([data-touch=bomb],[data-touch=pause]){opacity:.48}
.ik.casting .brush-keys{min-height:1.6em}
.stock .mantra-cue{gap:.42em;color:var(--spell);white-space:nowrap}
.mantra-cue.free{color:#98f5d2}
.mantra-cue.urgent{color:#ffbe94}
.mantra-cue.urgent kbd{background:var(--red2);color:var(--paper)}
.mantra-cue kbd{font:600 1em/1.28 var(--font-number);min-width:1.5em;text-align:center;
  border:1px solid currentColor;border-radius:3px}
.mantra-cue kbd:empty,.host.c .mantra-cue,.touch-wings .host .mantra-cue,
.host.c .weapon small,.touch-wings .host .weapon small{display:none}
.mantra-cue b{font-size:1.12em;font-weight:500}
.mantra-cue small{color:var(--paper);font-size:.96em}
.mantra-cue.inactive{color:var(--paper2)}
.ink-window{position:relative}
.ink-window::after{content:"";position:absolute;pointer-events:none;inset:auto 0 -.15em;height:max(2px,.12em);
  background:currentColor;transform-origin:left;transform:scaleX(var(--remaining))}
.stock .mantra-cue.ink-window{justify-self:start}
.mantra-cue.ink-window kbd{background:var(--spell);color:#180d11;border-color:var(--spell)}
.touch-keys .ink-window::after{left:3px;right:3px;bottom:1px}
.touch-keys .ink-window[data-state=armed]::after{background:var(--spell)}
.weapon small{color:var(--paper2);letter-spacing:0;font-size:.78em;margin-left:.82em}
.spell-names{display:flex;gap:1em;flex-wrap:wrap;row-gap:0}
.spell-names span{color:var(--spell);white-space:nowrap}
.mantra-book{container-type:inline-size;letter-spacing:0;line-height:1.5;margin-top:1.1em;
  border-top:1px solid #d9ab5f66;padding:.9em 0 .25em;text-align:left}
.mantra-top{display:flex;gap:.28em 1em;align-items:center;flex-wrap:wrap;font-size:.97em;color:var(--paper)}
.mantra-top b{color:#f3d196;font-size:1.08em}
.mantra-input{margin-left:auto}
.mantra-list{display:grid;grid-template-columns:repeat(3,minmax(0,1fr));gap:.7em;margin:.58em 0}
.incantation{display:grid;gap:0 .38em;align-items:center;grid-template-columns:4.5em 1fr;padding:.4em 0;
  background:radial-gradient(ellipse at 8% 50%,color-mix(in srgb,var(--spell) 11%,transparent),transparent 76%)}
.incantation b{align-self:end;font:600 1.25em/1.3 var(--font-title);color:var(--spell);white-space:nowrap}
.incantation span{align-self:start;color:var(--paper);font-size:.93em;text-wrap:balance}
.incantation[aria-current=true]{box-shadow:inset 0 -1px var(--spell)}
.incantation i{position:relative;width:100%;height:4.2em;grid-row:span 2}
.incantation img{position:absolute;width:100%;height:100%;object-fit:contain}
.incantation[data-spell=red] em{position:absolute;background-size:200% 200%;background-position:100% 0;width:49%;height:80%;left:3%;top:9%}
.incantation[data-spell=red] em:nth-child(2){left:48%;transform:scaleX(-1)}
.incantation[data-spell=red] em:last-child{width:62%;height:100%;left:19%;top:0;background-position:0 0}
.incantation[data-spell=purple] img:last-child{transform:rotate(13deg) scale(1.15)}
.mantra-book p{color:#d6c6af;font-size:.95em}
@container (max-width:40em){
  .mantra-input{width:100%;margin-left:0}
  .mantra-list{grid-template-columns:1fr;gap:.32em}
  .incantation{grid-template-columns:3.2em 6em 1fr;padding:0;gap:0 .55em}
  .incantation i{height:3.08em;grid-row:auto}
  .incantation b,.incantation span{align-self:center;white-space:normal}
  .incantation b{font-size:1.14em}
}
@container (max-width:18em){
  .incantation{grid-template-columns:3em 1fr}
  .incantation i{grid-row:span 2}
}
`;

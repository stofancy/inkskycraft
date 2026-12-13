// 战斗字图共用入口：缓存 prefers-reduced-motion，修正短时长 offset 倒挂并用 publicURL 解析相对路径。
import { letterFor } from '../art/lettering';
import { publicURL } from '../core/assets';

export const missingBattleLetters = new Set<string>();
let reducedMotion = typeof matchMedia === 'function' ? matchMedia('(prefers-reduced-motion: reduce)').matches : false;
if (typeof matchMedia === 'function') {
  matchMedia('(prefers-reduced-motion: reduce)').addEventListener?.('change', (e) => { reducedMotion = e.matches; });
}

export function battleLetter(el: HTMLElement, text: string, seconds?: number, palette = 'paper'): boolean {
  const entry = letterFor(text, palette);
  if (!entry) { missingBattleLetters.add(text); return false; }
  if (el.dataset.lettering === entry.id) return true;
  el.dataset.lettering = entry.id;
  el.classList.add('battle-lettered');
  el.setAttribute('aria-label', text);
  const img = document.createElement('img');
  img.src = publicURL(entry.url);
  img.alt = text;
  img.className = 'battle-letter-image';
  el.replaceChildren(img);
  img.style.cssText = 'height:1em;width:auto;max-width:100%;object-fit:contain;vertical-align:middle;display:inline-block;transform-origin:center;';
  const reduced = reducedMotion;
  const dur = seconds && seconds > 0 ? seconds : 0.25;
  const inEnd = seconds ? Math.min(0.45, 0.25 / dur) : 1;
  const frames: Keyframe[] = [
    { clipPath: reduced ? 'inset(0)' : 'inset(0 100% 0 0)', transform: reduced ? 'none' : 'scale(1.08)', opacity: 1, offset: 0, easing: 'cubic-bezier(.16,1,.3,1)' },
    { clipPath: 'inset(0)', transform: 'scale(1)', opacity: 1, offset: inEnd },
  ];
  if (seconds) {
    const outStart = Math.max(inEnd + 0.01, Math.min(0.99, 1 - 0.3 / dur));
    frames.push(
      { clipPath: 'inset(0)', transform: 'scale(1)', opacity: 1, offset: outStart },
      { clipPath: 'inset(0)', transform: 'scale(1)', opacity: 0, offset: 1 },
    );
  }
  img.animate(frames, { duration: dur * 1000, fill: 'forwards' });
  return true;
}

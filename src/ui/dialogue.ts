// 暂停对白：预切分页字符、边沿脏检查免 60Hz DOM 覆写、降低回流并复用立绘节点。
import { publicURL } from '../core/assets';
import type { DialogueActor, InputState } from '../types';

export function createDialogue(parent: HTMLElement, onAdvance: () => void, onPage: () => void) {
  const layer = document.createElement('div');
  layer.className = 'story-dialogue';
  layer.hidden = true;
  parent.appendChild(layer);
  layer.innerHTML = '<div class="story-shade"></div><div class="story-faces"></div><div class="story-box"><div class="story-speaker"></div><div class="story-text"></div><div class="story-footer"><span class="story-page"></span><span class="story-next"></span><span class="story-skip"></span></div></div>';
  const faces = layer.querySelector<HTMLElement>('.story-faces')!;
  const speaker = layer.querySelector<HTMLElement>('.story-speaker')!;
  const textEl = layer.querySelector<HTMLElement>('.story-text')!;
  const pageEl = layer.querySelector<HTMLElement>('.story-page')!;
  const nextEl = layer.querySelector<HTMLElement>('.story-next')!;
  const skipEl = layer.querySelector<HTMLElement>('.story-skip')!;

  let pages: string[] = [], pageChars: string[][] = [], page = 0, typed = 0, elapsed = 0, skipHeld = 0;
  let done: () => void = () => {}, skip: () => void = () => {};
  let original = '', id = '', wasSkipping = false;
  let lastPageLabel = '', lastComplete: boolean | null = null, lastCheckedTyped = -1;
  let portraits: { name: string; url: string; side: number; el?: HTMLElement; img?: HTMLImageElement }[] = [];

  let device: InputState['device'] = 'keyboard';
  const skipHint = () => device === 'touch' ? '跳过本段' : device === 'gamepad' ? '按住 Start 跳过本段' : '按住 Esc 跳过本段';
  const curChars = () => pageChars[page] ?? [];
  const state = () => ({ active: !layer.hidden, id, page, pages: pages.length, complete: typed >= curChars().length });

  function paginate(value: string): string[] {
    const style = getComputedStyle(textEl), font = parseFloat(style.fontSize), lineHeight = parseFloat(style.lineHeight);
    const capacity = Math.max(12, Math.floor(textEl.clientWidth / font) * Math.max(1, Math.floor(textEl.clientHeight / lineHeight)));
    const sentences = value.match(/[^。？！…]*[。？！…]+[”’」』]?|[^。？！…]+$/gu) ?? [value];
    const result: string[] = [];
    let current = '';
    for (const sentence of sentences) {
      if (current && Array.from(current + sentence).length > capacity) { result.push(current); current = ''; }
      current += sentence;
    }
    if (current) result.push(current);
    return result.length ? result : [''];
  }

  function setPages(list: string[]) {
    pages = list;
    pageChars = list.map((s) => Array.from(s));
  }

  function paint(forceOverflow = false) {
    const chars = curChars();
    const isComplete = typed >= chars.length;
    textEl.textContent = isComplete ? (pages[page] ?? '') : chars.slice(0, typed).join('');
    // 仅在满页、换页或每 8 字检查一次 overflow，避免 30Hz 同步读 scrollHeight 强制回流
    if (forceOverflow || isComplete || Math.abs(typed - lastCheckedTyped) >= 8) {
      lastCheckedTyped = typed;
      const ov = textEl.scrollHeight > textEl.clientHeight + 1;
      textEl.classList.toggle('overflowing', ov);
      if (ov) textEl.scrollTop = textEl.scrollHeight;
    }
    const pageLabel = `${page + 1} / ${pages.length}`;
    if (pageLabel !== lastPageLabel) {
      lastPageLabel = pageLabel;
      pageEl.textContent = pageLabel;
      layer.dataset.page = String(page);
    }
    if (isComplete !== lastComplete) {
      lastComplete = isComplete;
      nextEl.textContent = isComplete ? '▼ ' + (device === 'touch' ? '点一下继续' : device === 'gamepad' ? '按 A' : '点击 / 回车') : device === 'gamepad' ? 'A 补全文字' : '点击补全文字';
      layer.dataset.complete = String(isComplete);
    }
  }

  function finish() { layer.hidden = true; const callback = done; done = () => {}; callback(); }
  function advance() {
    if (layer.hidden) return;
    onPage();
    const length = curChars().length;
    if (typed < length) { typed = length; paint(true); }
    else if (page + 1 < pages.length) { page++; typed = 0; elapsed = 0; lastCheckedTyped = -1; textEl.scrollTop = 0; paint(true); }
    else finish();
  }
  function manualAdvance() { if (layer.hidden) return; onAdvance(); advance(); }
  function skipSegment() {
    if (layer.hidden) return;
    onPage(); layer.hidden = true;
    for (const p of portraits) p.el?.remove();
    portraits = [];
    const callback = skip; done = skip = () => {}; callback();
  }

  layer.addEventListener('pointerdown', (e) => { if (e.button !== 0) return; e.preventDefault(); e.stopPropagation(); manualAdvance(); });
  skipEl.addEventListener('pointerdown', (e) => { if (device !== 'touch') return; e.preventDefault(); e.stopPropagation(); skipSegment(); });
  layer.addEventListener('contextmenu', (e) => e.preventDefault());

  const makeFallback = (holder: HTMLElement) => {
    holder.innerHTML = '<svg viewBox="0 0 96 128" aria-hidden="true"><path d="M22 126c-2-23 9-34 19-39v-9c-10-7-16-19-15-31 0-18 8-30 23-30s23 12 23 30c1 12-5 24-15 31v9c10 5 21 16 19 39Z" fill="#887e6a"/></svg>';
  };

  return {
    state, advance, skip: skipSegment,
    reset() {
      onPage(); layer.hidden = true;
      for (const p of portraits) p.el?.remove();
      portraits = []; pages = []; pageChars = []; done = skip = () => {};
    },
    show(actor: DialogueActor, expression: string, text: string, lineId: string, memory: boolean, onDone: () => void, onSkip: () => void) {
      const wasActive = !layer.hidden;
      if (wasActive) onPage();
      layer.hidden = false; id = lineId; original = text; done = onDone; skip = onSkip;
      page = typed = elapsed = skipHeld = 0; wasSkipping = false;
      lastPageLabel = ''; lastComplete = null; lastCheckedTyped = -1;
      layer.dataset.id = id; layer.classList.toggle('memory', memory);
      skipEl.textContent = skipHint();
      const path = actor.expressions?.[expression] ?? actor.portrait, url = path ? publicURL(path) : '';
      let face = portraits.find((p) => p.name === actor.name);
      if (!face) {
        const side = portraits.length === 1 ? 1 - portraits[0].side : 0;
        if (portraits.length >= 2) {
          const dropIdx = portraits.findIndex((p) => p.side === side);
          if (dropIdx >= 0) { portraits[dropIdx].el?.remove(); portraits.splice(dropIdx, 1); }
        }
        const holder = document.createElement('div');
        holder.setAttribute('aria-label', actor.name);
        let img: HTMLImageElement | undefined;
        if (url) {
          img = document.createElement('img'); img.src = url; img.alt = actor.name;
          img.onerror = () => makeFallback(holder);
          holder.appendChild(img);
        } else makeFallback(holder);
        faces.appendChild(holder);
        face = { name: actor.name, url, side, el: holder, img };
        portraits.push(face);
      } else if (face.url !== url) {
        face.url = url;
        if (face.img && url) face.img.src = url;
        else if (face.el) {
          face.el.replaceChildren();
          if (url) {
            const img = document.createElement('img'); img.src = url; img.alt = actor.name;
            img.onerror = () => makeFallback(face!.el!);
            face.el.appendChild(img); face.img = img;
          } else { face.img = undefined; makeFallback(face.el); }
        }
      }
      // 复用已有立绘 DOM，只切换 speaking/dimmed class，不销毁重建同屏角色
      for (const p of portraits) {
        if (p.el) p.el.className = `story-portrait side-${p.side}${p.name === actor.name ? ' speaking' : ' dimmed'}`;
      }
      speaker.textContent = actor.name;
      if (actor.identity) { const identity = document.createElement('small'); identity.textContent = actor.identity; speaker.appendChild(identity); }
      if (memory) { const badge = document.createElement('small'); badge.textContent = '回忆'; speaker.appendChild(badge); }
      if (!wasActive) { layer.classList.remove('entered'); void layer.offsetWidth; layer.classList.add('entered'); }
      setPages(paginate(text)); textEl.scrollTop = 0; paint(true);
    },
    resize() {
      if (layer.hidden) return;
      const read = pages.slice(0, page).join('').length;
      setPages(paginate(original));
      let count = 0; page = 0;
      while (page + 1 < pages.length && count + pages[page].length <= read) count += pages[page++].length;
      typed = Math.min(typed, curChars().length);
      lastPageLabel = ''; lastComplete = null;
      paint(true);
    },
    tick(dt: number, input: InputState) {
      if (layer.hidden) return;
      if (input.device !== device) { device = input.device; skipEl.textContent = skipHint(); lastComplete = null; paint(); }
      if (input.down('pause')) {
        if (skipHeld === 0) onPage();
        skipHeld += dt; wasSkipping = true;
        skipEl.textContent = `跳过本段 ${Math.min(100, Math.round(skipHeld * 100))}%`;
        if (skipHeld + 1e-8 >= 1) { skipSegment(); return; }
      } else if (wasSkipping) {
        skipHeld = 0; wasSkipping = false;
        skipEl.textContent = skipHint();
      }
      if (input.pressed('confirm')) { input.consume?.('confirm'); manualAdvance(); return; }
      elapsed += dt;
      const count = Math.floor(elapsed * 30);
      const maxLen = curChars().length;
      if (count > typed && typed < maxLen) { typed = Math.min(count, maxLen); paint(); }
    },
  };
}

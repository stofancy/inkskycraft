// 菜单题字直接复用已打包 manifest，采用“先批读、后批写”消除布局抖动，并用 publicURL 兼容相对路径部署。
import manifest from '../../public/art/lettering/manifest.json';
import { publicURL } from '../core/assets';

interface LetteringEntry {
  text: string;
  style: string;
  palette: string;
  status: string;
  url: string;
  pixelSize: number[];
  contentBox: number[];
}

const entries = (manifest as { entries: LetteringEntry[] }).entries;
const normalize = (text: string) => text.replace(/\s+/g, '');

export async function loadMenuLettering(): Promise<void> {
  return;
}

export function applyMenuLettering(root: HTMLElement): void {
  const nodes = root.querySelectorAll<HTMLElement>('.ttl,.ph1');
  if (!nodes.length) return;
  // 第一阶段：只读布局几何信息，避免读写交错触发 Layout Thrashing
  const work: { el: HTMLElement; text: string; logo: boolean; entry: LetteringEntry; minHeight: number }[] = [];
  for (let i = 0; i < nodes.length; i++) {
    const el = nodes[i];
    const text = el.dataset.lettering ?? el.textContent ?? '';
    const logo = el.classList.contains('ttl');
    const norm = normalize(text);
    const style = logo ? 'swift' : 'weibei';
    let entry: LetteringEntry | undefined;
    for (let j = entries.length - 1; j >= 0; j--) {
      const e = entries[j];
      if (e.status === 'ready' && e.palette === 'paper' && e.style === style && normalize(e.text) === norm) {
        entry = e; break;
      }
    }
    if (!entry || el.dataset.letteringUrl === entry.url) continue;
    const minHeight = logo ? 1.05 : el.getBoundingClientRect().height / (parseFloat(getComputedStyle(el).fontSize) || 16);
    work.push({ el, text, logo, entry, minHeight });
  }
  // 第二阶段：集中写入 DOM
  for (let i = 0; i < work.length; i++) {
    const { el, text, logo, entry, minHeight } = work[i];
    const fallback = [...el.childNodes].map((node) => node.cloneNode(true));
    const img = new Image();
    img.className = 'menu-lettering';
    img.alt = '';
    img.src = publicURL(entry.url);
    img.onerror = () => {
      el.classList.remove('lettered');
      el.style.removeProperty('min-height');
      el.replaceChildren(...fallback);
      delete el.dataset.letteringUrl;
    };
    img.style.width = `${entry.pixelSize[0] / entry.contentBox[3]}em`;
    img.style.height = `${entry.pixelSize[1] / entry.contentBox[3]}em`;
    el.style.minHeight = `${minHeight}em`;
    el.dataset.lettering = text;
    el.dataset.letteringUrl = entry.url;
    el.setAttribute('role', 'heading');
    el.setAttribute('aria-level', logo ? '1' : '2');
    el.setAttribute('aria-label', text.trim());
    el.classList.add('lettered');
    el.replaceChildren(img);
  }
}

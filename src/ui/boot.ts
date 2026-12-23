// 加载画面写在 index.html 里，脚本没到就已经显示。标题画一到就揭开，战场资源在菜单后面接着下。
// 玩家点得比下载快时，再盖回来显示剩下的进度。
import { MANTRA_ART } from '../art/mantra';
import { publicURL } from '../core/assets';

const STROKE = 'art/ui/ink-brush-v2.png';

function fetchImage(path: string, priority: 'high' | 'low' = 'high') {
  const image = new Image();
  image.fetchPriority = priority;
  image.src = publicURL(path);
  return image;
}

export function bootScreen(paper: boolean) {
  const el = document.getElementById('boot')!;
  const label = el.querySelector('p')!;
  // 单文件版的图片都包在网页里，要从那里取。
  if (import.meta.env.MODE === 'offline') {
    el.querySelector('img')!.src = publicURL('art/opening/inksky.webp');
    el.style.setProperty('--stroke', `url(${publicURL(STROKE)})`);
  }
  const title = fetchImage(paper ? 'art/opening/scroll-dragon.webp' : 'art/opening/dawn.webp');
  const titleReady = title.decode().then(() => {
    el.style.setProperty('--art', `url(${title.src})`);
    el.classList.add('art');
  }, () => {});
  let mantra: HTMLImageElement[] = [];
  let leaving = 0;
  const progress = (p: number) => {
    el.style.setProperty('--p', String(p));
    el.setAttribute('aria-valuenow', String(Math.round(p * 100)));
    label.textContent = Math.round(p * 100) + '%';
  };
  return {
    progress,
    titleReady: () => Promise.race([titleReady, new Promise(done => setTimeout(done, 3000))]),
    /** 泼墨贴图跟在图集后面下，不等图集烘完。 */
    fetchMantra() { mantra = MANTRA_ART.map(path => fetchImage(path, 'low')); },
    open() {
      mantra = [];
      el.classList.add('open');
      leaving = window.setTimeout(() => el.remove(), 850);
    },
    cover() {
      clearTimeout(leaving);
      if (!el.isConnected) document.body.append(el);
      void el.offsetWidth;
      el.classList.remove('open');
    },
    fail() { el.remove(); },
  };
}

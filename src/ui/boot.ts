// 加载画面写在 index.html 里，脚本没到就已经显示。这里只推进度，等标题画好再把它揭开。
import { MANTRA_ART } from '../art/mantra';
import { publicURL } from '../core/assets';

const STROKE = 'art/ui/ink-brush-v2.png';

export function bootScreen(paper: boolean) {
  const el = document.getElementById('boot');
  // 单文件版的图片都包在网页里，要从那里取。
  if (import.meta.env.MODE === 'offline' && el) {
    el.querySelector('img')!.src = publicURL('art/opening/inksky.webp');
    el.style.setProperty('--stroke', `url(${publicURL(STROKE)})`);
  }
  // 标题画先下。泼墨的贴图原来要等图集烘完才开始，现在一起下。
  const early = [paper ? 'art/opening/scroll-dragon.webp' : 'art/opening/dawn.webp', ...MANTRA_ART].map(path => {
    const image = new Image();
    image.fetchPriority = 'high';
    image.src = publicURL(path);
    return image;
  });
  const title = early[0];
  title.decode().then(() => {
    el?.style.setProperty('--art', `url(${title.src})`);
    el?.classList.add('art');
  }, () => {});
  let shown = 0;
  return {
    progress(p: number) {
      shown = Math.max(shown, Math.min(1, p));
      el?.style.setProperty('--p', String(shown));
      el?.setAttribute('aria-valuenow', String(Math.round(shown * 100)));
      const label = el?.querySelector('p');
      if (label) label.textContent = Math.round(shown * 100) + '%';
    },
    async open(skip: boolean) {
      if (!skip) await Promise.race([title.decode().catch(() => {}), new Promise(done => setTimeout(done, 3000))]);
      early.length = 0;
      if (!el) return;
      el.classList.add('open');
      setTimeout(() => el.remove(), skip ? 0 : 850);
    },
    fail() { el?.remove(); },
  };
}

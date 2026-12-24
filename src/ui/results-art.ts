import { publicURL } from '../core/assets';
import { EASING, type Motion } from './motion';

interface ResultScene {
  image: string;
  lights: [number, number][]; // 灯芯或街巷在原画里的百分比坐标
  waiting: string;
  hint: string;
  partial(count: string): string;
}

export const RESULT_SCENES: Record<number, ResultScene> = {
  1: {
    image: 'bridge', lights: [[24, 76], [58, 80], [80, 86]],
    waiting: '桥工退回了左岸', hint: '下次横划一笔，弹回火球',
    partial: n => `${n}名桥工平安过桥`,
  },
  2: {
    image: 'river', lights: [[7, 64], [33, 64], [68.5, 64], [94, 64]],
    waiting: '灯舟靠在岸边等你', hint: '下次划过紫色缆绳，松手放船',
    partial: n => `${n}艘灯舟驶回渡口`,
  },
  3: {
    image: 'city', lights: [[10, 57], [29, 43], [51, 41], [71, 50], [91, 55]],
    waiting: '下城还在等灯亮', hint: '下次飞进青线，变红就横移',
    partial: n => `下城亮了${n}条街`,
  },
};

export async function revealResults(host: HTMLElement, { image, lights }: ResultScene, saved: number, motion: Motion) {
  const waiting = new Image();
  waiting.src = publicURL(`art/results/${image}-waiting.webp`);
  const pictures = [waiting];
  if (saved > 0) {
    const lit = new Image();
    lit.src = publicURL(`art/results/${image}.webp`);
    pictures.push(lit);
  }
  try {
    await Promise.all(pictures.map(img => img.decode()));
  } catch {
    return; // 未完整加载时保留原先的灯笼计数。
  }
  if (!host.isConnected) return;
  host.replaceChildren(...pictures);
  const animate = !motion.reduced && !host.classList.contains('settled');
  const step = 210;
  if (saved > 0) {
    // 只让亮图覆盖已完成的区段。相接处略微晕开，避免在桥绳和水面留下硬边。
    const lit = pictures[1];
    const width = saved >= lights.length ? 109 : 100 * saved / lights.length + 4;
    lit.className = 'relit';
    lit.style.maskSize = `${width}% 100%`;
    if (animate) motion.play(lit, [{ maskSize: '0% 100%' }, { maskSize: lit.style.maskSize }],
      { duration: saved * step, delay: 220, easing: 'linear' });
  }
  lights.forEach(([x, y], index) => {
    const lamp = document.createElement('i');
    lamp.className = index < saved ? 'lantern lit' : 'lantern';
    lamp.style.left = x + '%';
    lamp.style.top = y + '%';
    host.append(lamp);
    if (animate && index < saved) motion.play(lamp,
      [{ opacity: 0 }, { opacity: 1, offset: .38 }, { opacity: .4 }],
      { duration: 620, delay: 220 + x / 100 * lights.length * step, easing: EASING.cubic }, true);
  });
}

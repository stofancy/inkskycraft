// 游戏加载器与离线包共用清单，只带入实际绘制的神兽分件和书法字。
export const BOMB_TEXTURES = [
  'zhu-wing-l', 'zhu-body', 'zhu-feathers', 'zhu-wall',
  'blue-head', 'blue-strip', 'purple-taiji', 'purple-gua', 'purple-bolt',
] as const;
export type BombTex = typeof BOMB_TEXTURES[number];
export const bombPath = (id: BombTex) => `art/vfx/bomb/${id}.webp`;
export const brushPath = (id: string) => `art/lettering/mantra/${id}.png`;
export const portraits = ['zhu', 'blue', 'purple'].map(id => `art/portraits/xiaoman/ult-${id}.webp`);

export const SPELL_THEMES = [
  {
    text: '朱雀离火敕',
    files: ['zhu', 'que', 'li', 'huo', 'chi'],
    title: '离火·朱雀',
    rim: [2.3, 0.38, 0.07],
    ink: [0.018, 0.013, 0.012],
    grad: ['#fff6d8', '#ffd067', '#ff7a2a'],
    edge: '#6a0f08',
  },
  {
    text: '青龙坎水敕',
    files: ['qing', 'long', 'kan', 'shui', 'chi'],
    title: '坎水·青龙',
    rim: [0.2, 1.5, 2.0],
    ink: [0.006, 0.02, 0.03],
    grad: ['#f0ffff', '#8fe8ff', '#2aa6d8'],
    edge: '#06324a',
  },
  {
    text: '紫微震雷敕',
    files: ['zi', 'wei', 'zhen', 'lei', 'chi'],
    title: '震雷·紫微',
    rim: [1.4, 0.5, 2.6],
    ink: [0.02, 0.01, 0.035],
    grad: ['#fbf4ff', '#d3a8ff', '#8a4de0'],
    edge: '#2a0f52',
  },
] as const;

export const MANTRA_ART = [
  ...BOMB_TEXTURES.map(bombPath), ...portraits, ...SPELL_THEMES.flatMap(t => t.files.map(brushPath)),
];

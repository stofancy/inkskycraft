// 网址加 ?go=名字，标题页第一项就是直达那一关或那位首领。行装按打到那里的大致水平给，走演武，不碰存档。
import { defaultTestOptions, type TestRunOptions } from './test-options';

const at = (name: string, chapter: number, checkpoint: string, power: number, missile: number, brushPower: number, bombLevel: number) =>
  ({ name, flags: false, options: (): TestRunOptions => ({ ...defaultTestOptions(), chapter, checkpoint, power, missile, brushPower, bombLevel }) });

const DIRECT: Record<string, ReturnType<typeof at>> = {
  mountain: at('第一幕 晓山', 1, 'start', 1, 0, 1, 1),
  dragon: at('纸龙', 1, 'SERPENT', 5, 2, 2, 3),
  sparrow: at('铜雀', 1, 'SPARROW', 5, 2, 2, 3),
  river: at('第二幕 灯河', 2, 'start', 4, 1, 2, 2),
  pagoda: at('锁名塔', 2, 'PAGODA', 5, 2, 2, 3),
  mirage: at('蜃', 2, 'MIRAGE', 5, 2, 2, 3),
  cloud: at('第三幕 云垣', 3, 'start', 5, 2, 3, 3),
  leigong: at('雷公', 3, 'LEIGONG', 5, 2, 3, 3),
  kun: at('鲲', 3, 'KUN', 6, 3, 3, 3),
  peng: at('鹏', 3, 'PENG', 6, 3, 3, 3),
  // 试旗用第一幕的底图和配乐，行程照第一幕备。
  flags: { ...at('试旗', 1, 'start', 4, 0, 1, 1), flags: true },
};

export const directEntry = (key: string | null) => key && Object.hasOwn(DIRECT, key) ? DIRECT[key] : undefined;

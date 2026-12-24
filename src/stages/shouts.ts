// 喊话。登场、放大招、换段、落败时喊一句短的，战场中央出大字，同时有配音。
// 台词要一口气喊得完，夸张都放在口气里。换台词要同时换 public/audio/voice/ 里的录音。
import type { World } from '../game/world';

type Shout = [who: string, text: string, seconds: number];
export const SHOUTS = {
  'long-1': ['纸龙', '想闯关？先打赢我！', 2.2],
  'long-fire': ['纸龙', '龙火！焚江！', 1.9],
  'long-bite': ['纸龙', '吞了你！', 1.4],
  'long-2': ['纸龙', '有点本事！', 1.5],
  'long-end': ['纸龙', '小满……原来是你啊……', 2.8],
  'que-1': ['铜雀', '此门，不开！', 1.8],
  'que-ray': ['铜雀', '看着我！烧成灰吧！', 2.2],
  'que-furnace': ['铜雀', '烧吧！全都烧起来！', 2.2],
  'que-2': ['铜雀', '别碰我的翅膀！', 1.7],
  'que-end': ['铜雀', '锁……开了……', 2.4],
  'ta-1': ['锁名塔', '名字，留下。', 2.2],
  'ta-sweep': ['锁名塔', '躲？往哪儿躲！', 2.2],
  'ta-hook': ['锁名塔', '三钩，锁船！', 2.1],
  'ta-ring': ['锁名塔', '一个，都别想走！', 2.3],
  'ta-end': ['锁名塔', '名册……散了……', 2.6],
  'shen-1': ['蜃', '谁，碰我的珠子？', 2.3],
  'shen-mine': ['蜃', '还给我！', 1.3],
  'shen-wave': ['蜃', '都沉下去吧。', 1.8],
  'shen-close': ['蜃', '你，醒不过来了。', 2.4],
  'shen-rage': ['蜃', '都怪你！', 1.3],
  'shen-end': ['蜃', '天……亮了？', 2.4],
  'lei-1': ['雷公', '谁！动我的鼓！', 2],
  'lei-chase': ['雷公', '雷，来！', 1.7],
  'lei-hammer': ['雷公', '给我趴下！', 1.5],
  'lei-kick': ['雷公', '接好了！', 1.4],
  'lei-rain': ['雷公', '万雷！听令！', 2],
  'lei-my': ['雷公', '我的锤子！', 1.5],
  'lei-2': ['雷公', '痛快！再来！', 1.8],
  'lei-end': ['雷公', '哈哈哈！打得好！', 2.4],
  'kun-1': ['鲲', '疼……别碰我……', 2.8],
  'kun-inhale': ['鲲', '全都……吞下去！', 2.6],
  'kun-end': ['鲲', '好轻啊……', 2.4],
  'peng-1': ['鹏', '快让开！我停不下来！', 2.4],
  'peng-dark': ['鹏', '天，黑了！', 2],
  'peng-rise': ['鹏', '扶摇！九万里！', 2.2],
  'peng-cut': ['鹏', '别管我！断了它！', 2.2],
  'peng-end': ['鹏', '我，自由了！', 2.2],
  'heng-0': ['衡天', '回去，拦住他们。', 2],
  'heng-1': ['衡天', '撞碎他们。', 1.6],
  'heng-2': ['衡天', '把它，打下来。', 1.9],
} satisfies Record<string, Shout>;
export type ShoutId = keyof typeof SHOUTS;

const heard = new WeakMap<World, Map<ShoutId, number>>();
/** 喊一句，返回这句话占多少秒。同一句隔 rest 秒才会再喊，反复放的招不会一直念。 */
export function shout(w: World, id: ShoutId, rest = 24): number {
  const said = heard.get(w) ?? new Map<ShoutId, number>(), last = said.get(id) ?? -Infinity;
  if (w.t >= last && w.t - last < rest) return 0;
  heard.set(w, said.set(id, w.t));
  const [who, text, seconds] = SHOUTS[id];
  w.sfx(`shout:${id}`);
  w.ui.shout?.(who, text, seconds);
  return seconds;
}

/** 普通字幕只出一声语气，内容留给文字。按句末标点挑口气。 */
const VOICES: Record<string, string> = { 小满: 'xiaoman', 朱雀: 'xiaoman', 赤燕: 'chiyan', 老盾: 'laodun', 墨鸢: 'moyuan', 算盘: 'suanpan', 掌门: 'zhangmen', 工头: 'gongtou' };
export function murmur(who: string, text: string): `grunt:${string}` | undefined {
  const id = VOICES[who];
  if (!id) return undefined;
  return `grunt:${id}-${/[？?]/.test(text) ? 'huh' : /[！!]/.test(text) ? 'hey' : 'hm'}`;
}

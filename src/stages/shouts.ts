// 喊话。登场、放大招、换段、落败时喊一句短的，战场中央出大字，同时有配音。
// 台词要一口气喊得完，夸张都放在口气里。
// 每个字哪秒出口记在旁边的 shout-timing.json，字幕、动作、音效都从那里读。
// 换录音只换 public/audio/voice/ 里的文件和表里同名的那一条。
import timing from './shout-timing.json';
import type { World } from '../game/world';

/** 标点处自然断成两拍，一口气里还要再分一拍的地方写竖线。 */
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
  'lei-chase': ['雷公', '雷！来！', 1.7],
  'lei-hammer': ['雷公', '给我|趴下！', 1.5],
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

/** 小满的大招和重炮。先一口气报完名号，最后一个「敕」是下令开火，和战场上落下的第五个墨字是同一个字。 */
const SPELLS = {
  'ult-red': '朱雀离火！敕！', 'ult-blue': '青龙坎水！敕！', 'ult-purple': '紫微震雷！敕！',
  'cannon-red': '南明离火！敕！', 'cannon-blue': '诛仙剑阵！敕！', 'cannon-purple': '五雷正法！敕！',
};
export type SpellId = keyof typeof SPELLS;

/** 重音落在哪个字上：锤砸下、雷劈下要对准的就是它出口那一刻。没写的算最后一拍的头一个字。 */
const STRESS: Partial<Record<ShoutId | SpellId, string>> = { 'lei-hammer': '下', 'lei-kick': '好', 'lei-rain': '令' };

/** 一拍：连着喊出来的几个字，从哪秒到哪秒。 */
export interface Beat { text: string; at: number; end: number }
interface Score { beats: Beat[]; letters: number[]; accent: number; end: number }
/** 表里的一条。words 和配音工具给的 timing 同一格式；starts 是另外量过的每个字的开口时刻，没有就在词里匀着分。 */
interface Timing { words: { word: string; start: number; end: number }[]; voiceEnd: number; starts?: number[] }

const LETTER = /[^，。！？…、|\s]/;
const scores = new Map<string, Score>();
/** 一句喊话的拍点。没量过的录音按字数估一个，字幕不至于错得离谱。 */
export function score(id: ShoutId | SpellId): Score {
  const known = scores.get(id);
  if (known) return known;
  const text = id in SPELLS ? SPELLS[id as SpellId] : SHOUTS[id as ShoutId][1];
  const said = (timing as Record<string, Timing>)[id];
  let letters: number[] = [];
  if (said) letters = said.starts ?? said.words.flatMap(({ word, start, end }) => [...word].map((_, i) => start + (end - start) * i / word.length));
  else {
    let t = .03;
    for (const c of text) if (LETTER.test(c)) { letters.push(t); t += .19; } else if (c !== '|') t += .16;
  }
  const end = said?.voiceEnd ?? letters[letters.length - 1] + .35;
  const beats: Beat[] = [];
  let n = 0;
  for (const part of text.match(/[^，。！？…、|]+[，。！？…、|]*/g)!) {
    const at = letters[n];
    n += [...part].filter(c => LETTER.test(c)).length;
    const last = letters[n - 1], word = said?.words.find(w => w.start <= last && w.end > last);
    beats.push({ text: part.replace('|', ''), at, end: Math.min(letters[n] ?? end, word?.end ?? last + .35) });
  }
  const stress = STRESS[id];
  const accent = stress ? letters[[...text].filter(c => LETTER.test(c)).lastIndexOf(stress)] : beats[beats.length - 1].at;
  const made = { beats, letters, accent, end };
  scores.set(id, made);
  return made;
}

const heard = new WeakMap<World, Map<ShoutId, number>>();
/** 喊一句，返回这句话占多少秒。同一句隔 rest 秒才会再喊，反复放的招不会一直念。 */
export function shout(w: World, id: ShoutId, rest = 24): number {
  const said = heard.get(w) ?? new Map<ShoutId, number>(), last = said.get(id) ?? -Infinity;
  if (w.t >= last && w.t - last < rest) return 0;
  heard.set(w, said.set(id, w.t));
  const [who, , seconds] = SHOUTS[id], { beats, end } = score(id), full = Math.max(seconds, end + .3);
  w.sfx(`shout:${id}`, { clip: { from: 0, said: end } });
  w.ui.shout?.(who, beats, full);
  return full;
}

/** 字头是爆破音，提前一点点切进去才不会咬掉。 */
const LEAD = .02;
/**
 * 按拍喊：每帧把招式自己的时钟交给它，走到哪一拍就喊哪一拍，字幕同时砸出来。
 * 执笔会把战场放慢，录音不会。整句一次放完的话，字和落雷就对不上了，所以每一拍都从录音里各自的位置接着放。
 * last 让最后一拍提前到这一刻喊：招式本来就快的，停顿跟着它缩短。
 */
export function chant(w: World, id: ShoutId | SpellId, last?: number): (t: number) => void {
  const { beats } = score(id), shown = id in SHOUTS ? SHOUTS[id as ShoutId] : undefined, end = beats.length - 1;
  let n = 0;
  return t => {
    // 早半帧放声，录音里的字就不会比画面晚。
    while (n <= end && t >= (n ? (n === end && last || beats[n].at) - LEAD : 0) - 1 / 120) {
      const beat = beats[n], next = beats[n + 1];
      w.sfx(`shout:${id}`, { clip: { from: n ? beat.at - LEAD : 0, to: next && next.at - LEAD, said: beat.end } });
      if (shown) {
        if (n) w.ui.shoutBeat?.(n);
        else w.ui.shout?.(shown[0], beats.map((b, i) => ({ text: b.text, at: i ? Infinity : b.at })), Math.max(shown[2], beats[end].at + 1.1));
      }
      n++;
    }
  };
}

/** 普通字幕只出一声语气，内容留给文字。按句末标点挑口气。 */
const VOICES: Record<string, string> = { 小满: 'xiaoman', 朱雀: 'xiaoman', 赤燕: 'chiyan', 老盾: 'laodun', 墨鸢: 'moyuan', 算盘: 'suanpan', 掌门: 'zhangmen', 工头: 'gongtou' };
export function murmur(who: string, text: string): `grunt:${string}` | undefined {
  const id = VOICES[who];
  if (!id) return undefined;
  return `grunt:${id}-${/[？?]/.test(text) ? 'huh' : /[！!]/.test(text) ? 'hey' : 'hm'}`;
}

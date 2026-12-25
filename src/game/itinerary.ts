// 行程：从某一关某一处开始玩，接下来依次要用到哪些配乐、立绘、底图和音效。
// 首领的段数、每段的曲子、每首曲子的环境声都从现有登记里取，这里只写谁在哪一站出场。
import { bossMusicAtPhase } from '../audio/music-cues';
import { AMBIENCE, SFX_MATERIALS, soundRank } from '../audio/materials';
import { HARBOR } from '../art/bosses/mirage';
import { MANTRA_ART } from '../art/mantra';
import { PANORAMAS } from '../bg/index';
import { TEST_CHECKPOINTS } from '../stages/checkpoints';
import type { MusicId } from '../types';
import { EPILOGUE_ART, EXPRESSIONS, facePath, PASSIVE_IMG_IDS } from '../ui/illustrations';
import { RESULT_SCENES } from '../ui/results-art';

interface Stop {
  /** 演武检查点。没写的是两位首领之间的路段。 */
  at?: string;
  /** 从第几场遭遇走到这里。 */
  from: number;
  /** 首领每段一项。 */
  songs: (MusicId | MusicId[])[];
  cast?: string[];
  pictures?: string[];
  /** 只在这一站用的音效和喊话。 */
  sounds?: RegExp;
}
export interface Route {
  /** 开局那一刻就要用的，开场前等它们到齐。 */
  head: string[];
  /** 按先后排的全部。 */
  all: string[];
}

const arena = (boss: string) => `art/bosses/${boss}/arena.webp`;
function boss(chapter: number, at: string, from: number, song: MusicId, sounds: RegExp, cast: string[], ...pictures: string[]): Stop {
  const phases = TEST_CHECKPOINTS[chapter].find(p => p.id === at)!.phases!;
  return { at, from, songs: Array.from({ length: phases }, (_, i) => bossMusicAtPhase(song, i + 1)), sounds, cast, pictures };
}

// 每一关四章、每章场数相同，中段首领在第几章之后就是第几场之后。
const encounters = (chapter: number) => TEST_CHECKPOINTS[chapter].filter(p => !p.alias && /^[WE]\d+$/.test(p.id)).map(p => p.id);
const after = (chapter: number, parts: number) => encounters(chapter).length * parts / 4;
const ROAD: Record<number, Stop[]> = {
  1: [
    { at: 'start', from: 0, songs: ['stage1'], cast: ['小满', '掌门'] },
    { at: 'RAID', from: 1, songs: ['raid'], cast: ['工头', '墨鸢', '赤燕', '算盘', '老盾'] },
    { from: 1, songs: ['stage1'] },
    { at: 'SERPENT', from: after(1, 3), songs: [['paper-sleep', 'paper'], 'paper-hook', 'paper-pillar', 'ashes'], cast: ['纸龙'], sounds: /^(long-|paper_)/ },
    { from: after(1, 3), songs: ['stage1b'] },
    boss(1, 'SPARROW', Infinity, 'boss', /^(que-|tongque_|cry_sparrow)/, ['掌门', '小满', '铜雀'], arena('ch1/tongque')),
  ],
  2: [
    { at: 'start', from: 0, songs: ['stage2'], cast: ['老盾', '青璃', '小满', '墨鸢'] },
    boss(2, 'PAGODA', after(2, 3), 'boss-ta', /^(ta-|ta_)/, ['小满', '老盾'], arena('ch2/pagoda')),
    { from: after(2, 3), songs: ['stage2'], cast: ['青璃'] },
    boss(2, 'MIRAGE', Infinity, 'boss-shen', /^(shen-|shen_|cry_shen)/, ['墨鸢', '小满', '蜃', '掌门'], arena('ch2/shen'), HARBOR),
  ],
  3: [
    { at: 'start', from: 0, songs: ['stage3'], cast: ['小满', '墨鸢'] },
    boss(3, 'LEIGONG', after(3, 2), 'boss-leigong', /^(lei-|leigong_|cry_leigong)/, ['雷公', '小满'], arena('ch3/leigong')),
    { from: after(3, 2), songs: ['stage4'] },
    boss(3, 'KUN', Infinity, 'boss-kun', /^(kun-|heng-|kun_|cry_kun|metamorph)/, ['小满', '衡天'], arena('ch3/kun'), arena('ch3/peng')),
    boss(3, 'PENG', Infinity, 'boss-peng', /^(peng-|heng-|cry_peng|cloud_tow)/, ['小满', '衡天', '掌门'], arena('ch3/peng')),
  ],
};

const songs = (ids: MusicId[]) => ids.map(id => `audio/music/${id}.ogg`);
const sounds = (pick: (id: string) => boolean) => SFX_MATERIALS.filter(m => pick(m.id)).map(m => m.url);
const faces = (cast: string[] = []) => cast.flatMap(name => EXPRESSIONS.map(e => facePath(name, e)!));
const around = (ids: MusicId[]) => sounds(id => ids.some(song => AMBIENCE[song] === id));
const bossOnly = (id: string) => Object.values(ROAD).flat().some(s => s.sounds?.test(id));

/** 2 和 3 是一开打就可能响的，首领专用的声音也有几条被小兵借用。 */
const basics = (rank: number) => sounds(id => !id.startsWith('amb_') && soundRank(id) === rank && (rank > 1 || !bossOnly(id)));
const ESSENTIAL = [...basics(3), ...basics(2)];
// 成长、补给和收场几页的插图。
const PAGES = ['art/ui/ink-brush-v1.png', ...[...PASSIVE_IMG_IDS].map(id => `art/icons/passives/${id}.png`),
  'art/rest/lake.webp', 'art/rest/relics.webp', 'art/panoramas/inheritance.webp'];

function route(head: string[], rest: string[]): Route {
  return { head, all: [...new Set([...head, ...rest])] };
}

/** 第四章是演武里单开的鲲鹏终战，走第三幕的站。 */
export function itinerary(chapter: number, checkpoint = 'start', phase = 1): Route {
  const act = Math.min(3, Math.max(1, chapter)), road = ROAD[act];
  let i = road.findIndex(s => s.at === checkpoint);
  if (i < 0) {
    const n = encounters(act).indexOf(checkpoint);
    i = Math.max(0, road.findLastIndex(s => n >= s.from && (!s.at || s.at === 'start')));
  }
  const here = road[i].songs.slice(phase - 1).flat();
  const pack = (s: Stop, list: MusicId[]) => [...songs(list.slice(0, 1)), ...(s.pictures ?? []), ...faces(s.cast),
    ...around(list), ...sounds(id => !!s.sounds?.test(id)), ...songs(list.slice(1))];
  const view = `art/panoramas/${PANORAMAS['stage' + act]}.webp`, scene = RESULT_SCENES[act].image;
  return route(
    [...songs(here.slice(0, 1)), ...(road[i].pictures ?? []), view, ...faces(road[i].cast), ...ESSENTIAL],
    [
      ...sounds(id => !!road[i].sounds?.test(id)), ...around(here), ...songs([...here.slice(1), ...road[i + 1]?.songs.flat() ?? []].slice(0, 1)),
      ...basics(1), ...MANTRA_ART, ...PAGES,
      ...pack(road[i], here), ...road.slice(i + 1).flatMap(s => pack(s, s.songs.flat())),
      ...songs(['clear', 'gameover']), `art/results/${scene}-waiting.webp`, `art/results/${scene}.webp`,
      ...act < 3 ? [...pack(ROAD[act + 1][0], ROAD[act + 1][0].songs.flat()), `art/panoramas/${PANORAMAS['stage' + (act + 1)]}.webp`]
        : [...songs(['ending']), ...Object.values(EPILOGUE_ART)],
      ...basics(0), ...songs(['title']),
    ],
  );
}

/** 百灯竞渡的灯阵按小节排，配乐一定要先到。 */
export const raceRoute = () => route(
  [...songs(['race']), `art/panoramas/${PANORAMAS.stage2}.webp`, ...ESSENTIAL, ...around(['race'])],
  [...basics(1), 'art/opening/festival.webp', ...songs(['clear', 'gameover', 'title']), ...MANTRA_ART]);

export const nineRoute = () => route(
  [...songs(['raid']), 'art/panoramas/nine.webp', ...ESSENTIAL],
  [...MANTRA_ART, ...songs(['stage2', 'stage3', 'clear', 'gameover', 'title']), ...around(['raid', 'stage2', 'stage3']), ...basics(1)]);

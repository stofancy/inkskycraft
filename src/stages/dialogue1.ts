// 晓山返笔。通讯跟随遭遇触发，救援中的手势提示交给场景。
import type { G } from '../game/api';
import type { DialogueActor } from '../types';
import { CH1_LINES } from './dialogue1_data';
import { CH2_LINES } from './dialogue2_data';
import { CH3_LINES } from './dialogue3_data';
import { BOSS_DIALOGUE_BY_ID } from './dialogue1_boss_data';
export { CH1_LINES, CH2_LINES, CH3_LINES, BOSS_DIALOGUE_BY_ID };

const LABEL = { calm: '平静', smug: '得意', alarmed: '着急' } as const;
type Expr = keyof typeof LABEL;
const ALL_EXPRS: Expr[] = ['calm', 'smug', 'alarmed'];
const NAMES: Record<string, string> = { xiaoman: '小满', chiyan: '赤燕', laodun: '老盾', moyuan: '墨鸢', suanpan: '算盘', zhangmen: '掌门', tongque: '铜雀', zhilong: '纸龙', leigong: '雷公' };
const SPEAKER_TO_ID: Record<string, string> = {
  小满: 'xiaoman', 朱雀: 'xiaoman', 赤燕: 'chiyan', 曜雀: 'chiyan', 老盾: 'laodun', 墨鸢: 'moyuan',
  算盘: 'suanpan', 掌门: 'zhangmen', 总镖头: 'zhangmen', 铜雀: 'tongque', 纸龙: 'zhilong',
  工头: 'gongtou', 屿长: 'gongtou', 蜃: 'mirage', 雷公: 'leigong',
};
export const STORY_LINES_BY_ID = new Map(
  [...CH1_LINES, ...CH2_LINES, ...CH3_LINES, ...Object.values(BOSS_DIALOGUE_BY_ID)].map(line => [line.id, line]),
);
export function storyActor(speaker: string, identity?: string): DialogueActor {
  const id = SPEAKER_TO_ID[speaker];
  return id ? {
    name: speaker,
    identity,
    portrait: `art/portraits/${id}/calm.png`,
    expressions: Object.fromEntries(ALL_EXPRS.map(e => [LABEL[e], `art/portraits/${id}/${e}.png`])),
  } : { name: speaker, identity };
}
const actors: Record<string, DialogueActor> = {};
for (const id of Object.keys(NAMES)) {
  actors[id] = {
    name: NAMES[id],
    portrait: `art/portraits/${id}/calm.png`,
    expressions: Object.fromEntries(ALL_EXPRS.map((e) => [LABEL[e], `art/portraits/${id}/${e}.png`])),
  };
}

export type Line = { id: string; trigger: string; speaker: string; emotion: 'calm' | 'smug' | 'alarmed'; text: string; memory: boolean; pause?: boolean; identity?: string };

// 台词 ID -> [说话人, 表情, 台词, 时长]
type QuickLine = [string, Expr, string, number];
const LINES: Record<string, QuickLine> = {
  'M1-0-00': ['xiaoman', 'alarmed', '桥塌了！左岸还有三个人！', 4],
  'M1-CLEAR': ['xiaoman', 'smug', '都过去了！车队交给我！', 2.5],
  'M1-BACK': ['xiaoman', 'alarmed', '左岸还有人！我把车队引开！', 2.5],
  'M1-0-02': ['zhangmen', 'calm', '纸龙在守着关呢。桥上今天没人。', 3.2],
  'M1-0-03': ['moyuan', 'alarmed', '可我拍到了他们举灯求救！', 2.8],
  'M1-0-05': ['chiyan', 'calm', '紫线连着供墨盘。盘一碎，两门炮都哑火。', 3.5],
  'M1-1-00': ['xiaoman', 'alarmed', '镇上又停电了。备用电池呢？', 3],
  'M1-1-02': ['suanpan', 'alarmed', '镇上的备用电池，都让炮车运走了！', 2.8],
  'M1-1-05': ['moyuan', 'calm', '货单上写着，下一车送往灯河码头。', 3],
  'M1-2-01': ['xiaoman', 'calm', '铜雀关的门要龙珠才开得了，咱们找纸龙借去。', 4.2],
  'M1-2-03': ['moyuan', 'calm', '查到了，纸龙还守着关，就在前面那幅长卷里。', 4],
  'M1-2-05': ['xiaoman', 'smug', '它是我老朋友，以前天天一起巡桥，肯定肯借。', 4],
  'M1-3-00': ['moyuan', 'calm', '龙珠拿到了！小满，前面就是铜雀关了。', 3.5],
  'M1-3-02': ['zhangmen', 'alarmed', '小满，把龙珠放下。铜雀关我不许你过。', 3.5],
  'M1-3-04': ['chiyan', 'calm', '铜雀的翅膀是我装的。拆翼根，能少挨几炮。', 3.5],
  'M1-3-05': ['xiaoman', 'calm', '师父教过我，守桥是为了让人过去。', 3],
  'PD-S1': ['xiaoman', 'calm', '墨鸢你看，画里这个就是纸龙，我的老伙伴。', 3.6],
  'PD-S2': ['moyuan', 'alarmed', '它怎么没有眼珠？两只眼睛都是空的。', 3.2],
  'PD-S3': ['xiaoman', 'smug', '点上眼睛它就醒了。过铜雀关，得找它借肚子里的龙珠。', 4.4],
  'PD-WAKE': ['zhilong', 'calm', '哪儿来的小飞机？想闯关，先打赢我。', 3.3],
  'PD-SHOCK': ['xiaoman', 'alarmed', '是我啊，小满！你不认得我了？', 2.6],
  'PD-MASTER': ['moyuan', 'alarmed', '掌门控制了它！先打赢它，它才能想起你。', 3.2],
  'PD-PILLAR': ['chiyan', 'alarmed', '石柱上有裂缝，划一笔就断，能甩过去砸它！', 3.8],
  'PD-FLING': ['chiyan', 'alarmed', '它用尾巴抽石柱砸你！躲开，或者一笔劈回去！', 3.8],
  'PD-BELLY': ['chiyan', 'alarmed', '它肚子里那团火往嘴边走了，快趁现在打爆它！', 4.2],
  'PD-PEARL': ['xiaoman', 'alarmed', '珠子掉出来了！我得抢在它前面接住！', 3.5],
  'PD-INFERNO': ['chiyan', 'alarmed', '它要喷大火了，别硬扛，快躲到石柱后面！', 3.5],
  'PD-HOOK': ['moyuan', 'alarmed', '它抓住云梭了，修桥的工人还坐在上面！', 3.7],
  'PD-WIN1': ['zhilong', 'calm', '小满？原来是你。对不起，刚才我认不出人。', 3.7],
  'PD-WIN2': ['xiaoman', 'calm', '认出来就好。你没伤得太重吧？', 3],
  'PD-WIN3': ['zhilong', 'calm', '珠子给你。这只小纸龙也带上，要命的时候它替你挡一下。', 4.8],
  'PD-OUT': ['zhilong', 'calm', '火烧完了，我想起你了，小满。珠子你拿去吧。', 3.8],
  'M1-TQ-IN': ['tongque', 'calm', '掌门有令，谁也不许过关。我的翅膀也让这道令锁住了。', 4.7],
  'M1-TQ-DIVE': ['chiyan', 'alarmed', '对准青桩，等红线一亮就往旁边闪！', 3],
  'M1-TQ-STRIP': ['chiyan', 'alarmed', '尾羽成剑了！打断剑柄！', 3],
  'M1-TQ-SHY': ['tongque', 'calm', '赤燕，帮我把胸前这两道锁解开。', 3],
  'M1-TQ-RETRY': ['moyuan', 'calm', '从一侧羽根划过金心，连到另一边。', 2],
  'M1-END': ['xiaoman', 'calm', '铜雀让路了。我去灯河查电池，回头再找师父问清楚。', 4.5],
};

let played = new Set<string>();
let lastAt = -99;
/** 新一局开始时清空「只播一次」记录。 */
export function resetDialogue(): void { played = new Set(); lastAt = -99; }

/** 这一句要说多久。排成一段对话时按它接下一句。 */
export const lineSeconds = (id: string) => LINES[id]?.[3] ?? 0;

/** 播放一条台词；同一条只播一次。返回是否播出。 */
export function sayLine(g: G, id: string, opts: { spaced?: boolean; after?: string; repeat?: boolean } = {}): boolean {
  const l = LINES[id];
  if (!l || (played.has(id) && !opts.repeat)) return false;
  if (opts.after && !played.has(opts.after)) return false;
  if (opts.spaced && g.t - lastAt < 4.5) return false;
  played.add(id); lastAt = g.t;
  if (id === 'M1-0-00') g.sfx('line:bridge');
  if (id === 'M1-CLEAR') g.sfx('line:clear');
  if (id === 'M1-BACK') g.sfx('line:return');
  g.say(actors[l[0]], LABEL[l[1]], l[2], l[3]);
  return true;
}

/** 普通遭遇对白：encounter 开始时按 chapter/round 查表。 */
export function sayEncounter(g: G, chapter: number, round: number): void {
  if (chapter === 0 && round === 5 && g.rescued) {
    g.sfx('line:tow');
    g.say('工头', '得意', '小满！左炮我来拖，你去打供墨盘！', 3.8);
    return;
  }
  const id = `M1-${chapter}-${String(round).padStart(2, '0')}`;
  if (LINES[id]) sayLine(g, id);
}

// 晓山返笔。通讯跟随遭遇触发，救援中的手势提示交给场景。
import type { G } from '../game/api';
import type { DialogueActor } from '../types';

const LABEL = { calm: '平静', smug: '得意', alarmed: '着急' } as const;
type Expr = keyof typeof LABEL;
const ALL_EXPRS: Expr[] = ['calm', 'smug', 'alarmed'];
const NAMES: Record<string, string> = { xiaoman: '小满', chiyan: '赤燕', laodun: '老盾', moyuan: '墨鸢', suanpan: '算盘', zhangmen: '掌门', tongque: '铜雀', zhilong: '纸龙' };
const actors: Record<string, DialogueActor> = {};
for (const id of Object.keys(NAMES)) {
  actors[id] = {
    name: NAMES[id],
    portrait: `art/portraits/${id}/calm.png`,
    expressions: Object.fromEntries(ALL_EXPRS.map((e) => [LABEL[e], `art/portraits/${id}/${e}.png`])),
  };
}

// 台词 ID -> [说话人, 表情, 台词, 时长]
type Line = [string, Expr, string, number];
const LINES: Record<string, Line> = {
  'M1-0-00': ['xiaoman', 'alarmed', '桥塌了！炮台后面还困着三个人！', 4],
  'M1-0-01': ['xiaoman', 'calm', '师父，断桥上有三个桥工！为什么没人来接？', 3.5],
  'M1-0-02': ['zhangmen', 'calm', '小满，纸龙刚报过平安。桥上早就没人了。', 3.5],
  'M1-0-03': ['moyuan', 'alarmed', '我拍到了断桥。广播里那座桥，连栏杆都没坏。', 3.5],
  'M1-0-05': ['chiyan', 'calm', '看两门炮之间的紫线。打掉供墨盘，两边就哑火。', 4],
  'M1-1-00': ['suanpan', 'alarmed', '镇上又停电了。连桥头的警示灯都灭了。', 3.5],
  'M1-1-01': ['xiaoman', 'calm', '仓库还有备用电池。算盘，查查还剩几箱。', 3],
  'M1-1-02': ['chiyan', 'calm', '两门炮共用一个盘。朝紫线交会处开火！', 3],
  'M1-1-03': ['suanpan', 'alarmed', '一箱都没剩。运货单上写着……灯河码头。', 3.5],
  'M1-1-05': ['moyuan', 'calm', '运电池的车走了铜道。跟紧它，前面有检查站。', 3.5],
  'M1-2-00': ['moyuan', 'calm', '上空那条纸龙负责巡桥。它每天飞三趟。', 3.5],
  'M1-2-01': ['xiaoman', 'alarmed', '三趟都没看见那三个人？把巡桥记录调出来。', 3.5],
  'M1-2-03': ['suanpan', 'alarmed', '三份记录，连拍照的时辰都一样。', 3],
  'M1-2-04': ['chiyan', 'calm', '先打掉中间的供墨盘，给墨鸢留条路。', 3],
  'M1-2-05': ['xiaoman', 'calm', '墨鸢，等我让纸龙停下来，你拿它今天拍的原片。', 3.5],
  'M1-3-00': ['moyuan', 'alarmed', '拿到了！原片里，工人正举着灯求救。', 3],
  'M1-3-01': ['xiaoman', 'calm', '把原片发给师父。我去追那批电池。', 3],
  'M1-3-02': ['laodun', 'calm', '铜雀封住了通往灯河的路。它还在等掌门的令。', 3.5],
  'M1-3-04': ['chiyan', 'calm', '铜雀那对翅膀是我装的。先拆翼根，能少挨几炮。', 3.5],
  'M1-3-05': ['xiaoman', 'calm', '师父教过我，守桥是为了让人过去。', 3],
  'M1-PD-IN': ['zhilong', 'calm', '桥没修好，修桥的人禁止通行。', 3],
  'M1-PD-ROLL': ['xiaoman', 'alarmed', '把桥工都拦住了，谁来修桥？', 3],
  'M1-TQ-IN': ['tongque', 'calm', '封桥令还在。连我也不能放你过去。', 3],
  'M1-TQ-DIVE': ['chiyan', 'alarmed', '对准青桩，等红线一亮就往旁边闪！', 3],
  'M1-TQ-STRIP': ['chiyan', 'alarmed', '尾羽成剑了！打断剑柄！', 3],
  'M1-TQ-SHY': ['tongque', 'calm', '赤燕，帮我把胸前这两道锁解开。', 3],
  'M1-TQ-RETRY': ['moyuan', 'calm', '绕齿轮画一圈，接回起点再松手。', 2],
  'M1-END': ['xiaoman', 'calm', '铜道开了！去灯河，把镇上的电池追回来。', 3],
};

let played = new Set<string>();
let lastAt = -99;
/** 新一局开始时清空「只播一次」记录。 */
export function resetDialogue(): void { played = new Set(); lastAt = -99; }

/** 播放一条台词；同一条只播一次。返回是否播出。 */
export function sayLine(g: G, id: string, opts: { spaced?: boolean; after?: string; repeat?: boolean } = {}): boolean {
  const l = LINES[id];
  if (!l || (played.has(id) && !opts.repeat)) return false;
  if (opts.after && !played.has(opts.after)) return false;
  if (opts.spaced && g.t - lastAt < 4.5) return false;
  played.add(id); lastAt = g.t;
  g.say(actors[l[0]], LABEL[l[1]], l[2], l[3]);
  return true;
}

/** 普通遭遇对白：encounter 开始时按 chapter/round 查表。 */
export function sayEncounter(g: G, chapter: number, round: number): void {
  const id = `M1-${chapter}-${String(round).padStart(2, '0')}`;
  if (LINES[id]) sayLine(g, id);
}

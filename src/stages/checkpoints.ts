// 开发菜单只展示每场遭遇的首个入口。第二个旧 ID 保留给链接和回归测试。
import { Serpent, Sparrow } from './stage1_boss';
import { Pagoda } from './boss-pagoda';
import { Mirage } from './boss-mirage';
import { Leigong } from './boss-leigong';
import { Kun } from './boss-kun';
import { Peng } from './stage3_boss';
export interface TestCheckpoint { id: string; label: string; phases?: number; scroll: number; alias?: boolean }
const firstAliases: Record<number,string> = { 0:'E01',4:'E02',8:'E03',12:'E04',16:'E05',20:'E06',24:'E07',36:'E08',40:'E09',44:'E10' };
export const stage1Checkpoint = (i:number) => firstAliases[i] ?? `W${String(i+1).padStart(2,'0')}`;
export const waveCheckpoint = (i:number) => `W${String(i+1).padStart(2,'0')}`;
const wave = (id:string,i:number):TestCheckpoint => {
  const n = Math.floor(i/2);
  return { id, label:`${id} · 遭遇${n+1}`, alias:i%2===1, scroll:n*8.2*60 };
};
export const TEST_CHECKPOINTS: Record<number,TestCheckpoint[]> = {
  1: [{id:'start',label:'关卡开场',scroll:0},{id:'RAID',label:'吞桥兽 · 护送桥工',scroll:640},{id:'BRUSH',label:'练习 · 斩封桥',scroll:640},{id:'BRIDGE',label:'练习 · 直接画桥',scroll:640},...Array.from({length:48},(_,i)=>wave(stage1Checkpoint(i),i)),
    {id:'SERPENT',label:'纸龙 · 中Boss',phases:Serpent.boss!.phases,scroll:18000},{id:'SPARROW',label:'铜雀 · Boss',phases:Sparrow.boss!.phases,scroll:25000}],
  2: [{id:'start',label:'关卡开场',scroll:0},...Array.from({length:64},(_,i)=>wave(waveCheckpoint(i),i)),
    {id:'PAGODA',label:'宝塔 · 中Boss',phases:Pagoda.boss!.phases,scroll:19000},{id:'MIRAGE',label:'蜃 · Boss',phases:Mirage.boss!.phases,scroll:30000}],
  3: [{id:'start',label:'关卡开场',scroll:0},...Array.from({length:48},(_,i)=>wave(waveCheckpoint(i),i)),
    {id:'LEIGONG',label:'雷公 · 中Boss',phases:Leigong.boss!.phases,scroll:13000},
    {id:'KUN',label:'鲲 · Boss',phases:Kun.boss!.phases,scroll:26000},{id:'PENG',label:'鹏 · Boss',phases:Peng.boss!.phases,scroll:26000}],
  4: [{id:'KUN',label:'鲲 · 现有终战',phases:Kun.boss!.phases,scroll:26000},{id:'PENG',label:'鹏 · 现有终战',phases:Peng.boss!.phases,scroll:26000}],
};
